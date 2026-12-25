import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isBlockedText } from '../_lib/blocklist.js'
import { jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import {
  matchesFilamentFilter,
  normalizeFilamentToken,
} from '../_lib/filaments.js'
import {
  isCloudflareChallenge,
  parseSearchHits,
  pinshapeCategoryQuery,
  psFetch,
  type CleanPsHit,
} from '../_lib/pinshape.js'

export const config = { runtime: 'nodejs' }

type CuratedPs = {
  models?: Array<CleanPsHit & { summary?: string; filaments?: string[] }>
}

function loadCurated(): CleanPsHit[] {
  try {
    // public/ is served from project root on Vercel; also try cwd variants
    const candidates = [
      join(process.cwd(), 'public', 'curated-pinshape.json'),
      join(process.cwd(), 'curated-pinshape.json'),
      join(process.cwd(), '..', 'public', 'curated-pinshape.json'),
    ]
    let raw = ''
    for (const p of candidates) {
      try {
        raw = readFileSync(p, 'utf8')
        if (raw) break
      } catch {
        /* try next */
      }
    }
    if (!raw) return []
    const data = JSON.parse(raw) as CuratedPs
    return (data.models || [])
      .filter((m) => m && m.id && m.cover && m.stlUrl)
      .map((m) => ({
        id: Number(m.id),
        title: String(m.title || ''),
        slug: String(m.slug || ''),
        cover: String(m.cover || ''),
        creator: String(m.creator || ''),
        likeCount: Number(m.likeCount || 0),
        tags: Array.isArray(m.tags) ? m.tags.map(String) : [],
        filaments: (m.filaments?.length ? m.filaments : ['PLA', 'PETG']) as CleanPsHit['filaments'],
        stlUrl: String(m.stlUrl || ''),
        stlFileId: Number(m.stlFileId || 0),
        stlFileName: String(m.stlFileName || ''),
        publicUrl: String(m.publicUrl || `https://pinshape.com/items/${m.id}`),
        source: 'pinshape' as const,
      }))
  } catch {
    return []
  }
}

function filterCuratedLocal(
  models: CleanPsHit[],
  opts: { q: string; filament: string | null; offset: number; limit: number },
): { hits: CleanPsHit[]; total: number } {
  const q = opts.q.trim().toLowerCase()
  const tokens = q.split(/\s+/).filter(Boolean)
  let list = models.filter((m) => {
    if (
      isBlockedText({
        title: m.title,
        tags: m.tags,
        creator: m.creator,
      })
    ) {
      return false
    }
    if (opts.filament && !matchesFilamentFilter(m.filaments, opts.filament)) return false
    if (tokens.length) {
      const hay = `${m.title} ${m.tags.join(' ')} ${m.creator}`.toLowerCase()
      if (!tokens.every((t) => hay.includes(t))) return false
    }
    return true
  })
  const total = list.length
  list = list.slice(opts.offset, opts.offset + opts.limit)
  return { hits: list, total }
}

/**
 * GET /api/pinshape/search?q=&category=&filament=&page=1&per_page=24
 * Tries live Pinshape HTML search; on Cloudflare block / failure returns curatedFallback.
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  try {
    const url = new URL(req.url)
    const q = (url.searchParams.get('q') || url.searchParams.get('keyword') || '').trim()
    const category = (url.searchParams.get('category') || '').trim()
    const filamentRaw = (url.searchParams.get('filament') || '').trim()
    const filament = normalizeFilamentToken(filamentRaw)
    const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10) || 1, 1)
    const perPage = Math.min(
      Math.max(parseInt(url.searchParams.get('per_page') || '24', 10) || 24, 1),
      40,
    )
    const offset = (page - 1) * perPage

    const queryBlob = [q, category, filament || ''].filter(Boolean).join(' ')
    if (queryBlob && isBlockedText({ query: queryBlob })) {
      return jsonResponse(200, {
        configured: true,
        blockedQuery: true,
        hits: [],
        total: 0,
        live: false,
      })
    }

    const term = q || (category ? pinshapeCategoryQuery(category) : '') || 'fidget'
    if (isBlockedText({ query: term })) {
      return jsonResponse(200, {
        configured: true,
        blockedQuery: true,
        hits: [],
        total: 0,
        live: false,
      })
    }

    const curated = loadCurated()
    const curatedPage = filterCuratedLocal(curated, {
      q: q || (category && category !== 'popular' ? pinshapeCategoryQuery(category) : ''),
      filament,
      offset,
      limit: perPage,
    })

    // Attempt live search (often Cloudflare-blocked from Vercel / datacenter IPs)
    const searchUrl =
      `https://pinshape.com/items?search=${encodeURIComponent(term)}` +
      `&type=free&page=${page}`
    try {
      const upstream = await psFetch(searchUrl)
      const html = await upstream.text()
      if (!upstream.ok || isCloudflareChallenge(html, upstream.status)) {
        return jsonResponse(
          200,
          {
            configured: true,
            live: false,
            curatedFallback: true,
            upstreamStatus: upstream.status,
            total: curatedPage.total,
            hits: curatedPage.hits,
            page,
            per_page: perPage,
            q: term,
            filament: filament || undefined,
          },
          { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' },
        )
      }

      let hits = parseSearchHits(html)
      // Enrich covers already present; STL filled from curated map when available
      const byId = new Map(curated.map((m) => [m.id, m]))
      hits = hits.map((h) => {
        const c = byId.get(h.id)
        if (!c) return h
        return {
          ...h,
          stlUrl: c.stlUrl || h.stlUrl,
          stlFileId: c.stlFileId || h.stlFileId,
          stlFileName: c.stlFileName || h.stlFileName,
          tags: h.tags.length ? h.tags : c.tags,
          filaments: c.filaments?.length ? c.filaments : h.filaments,
          likeCount: h.likeCount || c.likeCount,
        }
      })
      // Prefer hits that already have verified STL (from curated) for Send-to-Printer
      if (filament) {
        hits = hits.filter((h) => matchesFilamentFilter(h.filaments, filament))
      }
      hits = hits.slice(0, perPage)

      // If live returned nothing useful, fall back
      if (hits.length === 0) {
        return jsonResponse(
          200,
          {
            configured: true,
            live: false,
            curatedFallback: true,
            total: curatedPage.total,
            hits: curatedPage.hits,
            page,
            per_page: perPage,
            q: term,
          },
          { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' },
        )
      }

      return jsonResponse(
        200,
        {
          configured: true,
          live: true,
          curatedFallback: false,
          total: Math.max(hits.length + offset, curatedPage.total),
          hits,
          page,
          per_page: perPage,
          q: term,
          filament: filament || undefined,
        },
        { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' },
      )
    } catch {
      return jsonResponse(
        200,
        {
          configured: true,
          live: false,
          curatedFallback: true,
          total: curatedPage.total,
          hits: curatedPage.hits,
          page,
          per_page: perPage,
          q: term,
        },
        { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' },
      )
    }
  } catch (err) {
    console.error('pinshape search error', err)
    return jsonResponse(200, {
      configured: true,
      hits: [],
      total: 0,
      curatedFallback: true,
      error: 'Search error',
    })
  }
}
