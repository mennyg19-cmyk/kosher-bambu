import { isBlockedText } from '../_lib/blocklist.js'
import { jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import {
  matchesFilamentFilter,
  normalizeFilamentToken,
  thingiverseTermWithFilament,
} from '../_lib/filaments.js'
import {
  getThingiverseToken,
  toCleanTvHit,
  tvAuthHeaders,
  TV_API,
  type TvSearchHit,
} from '../_lib/thingiverse.js'

export const config = { runtime: 'edge' }

/**
 * GET /api/thingiverse/search?q=&category=&filament=&sort=popular&page=1&per_page=24
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  const token = getThingiverseToken()
  if (!token) {
    return jsonResponse(200, { configured: false, hits: [], total: 0 })
  }

  try {
    const url = new URL(req.url)
    const q = (url.searchParams.get('q') || url.searchParams.get('keyword') || '').trim()
    const category = (url.searchParams.get('category') || '').trim()
    const filamentRaw = (url.searchParams.get('filament') || '').trim()
    const filament = normalizeFilamentToken(filamentRaw)
    const sort = (url.searchParams.get('sort') || 'popular').trim()
    const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10) || 1, 1)
    const perPage = Math.min(
      Math.max(parseInt(url.searchParams.get('per_page') || '24', 10) || 24, 1),
      40,
    )

    const queryBlob = [q, category, filament || ''].filter(Boolean).join(' ')
    if (queryBlob && isBlockedText({ query: queryBlob })) {
      return jsonResponse(200, { configured: true, blockedQuery: true, hits: [], total: 0 })
    }

    // Thingiverse search: /search/{term} or /things when empty
    const baseTerm = q || category || 'kids toy'
    const term = thingiverseTermWithFilament(baseTerm, filament)
    if (isBlockedText({ query: term })) {
      return jsonResponse(200, { configured: true, blockedQuery: true, hits: [], total: 0 })
    }

    const upstreamUrl = new URL(`${TV_API}/search/${encodeURIComponent(term)}`)
    upstreamUrl.searchParams.set('type', 'things')
    upstreamUrl.searchParams.set('page', String(page))
    upstreamUrl.searchParams.set('per_page', String(Math.min(perPage * 2, 48)))
    if (sort === 'popular' || sort === 'relevant' || sort === 'newest') {
      upstreamUrl.searchParams.set('sort', sort === 'newest' ? 'newest' : 'relevant')
    }

    const upstream = await fetch(upstreamUrl.toString(), {
      headers: tvAuthHeaders(token),
    })

    if (!upstream.ok) {
      return jsonResponse(200, {
        configured: true,
        hits: [],
        total: 0,
        upstreamStatus: upstream.status,
      })
    }

    const data = (await upstream.json()) as {
      total?: number
      hits?: TvSearchHit[]
      things?: TvSearchHit[]
    }
    const raw = Array.isArray(data.hits)
      ? data.hits
      : Array.isArray(data.things)
        ? data.things
        : Array.isArray(data)
          ? (data as unknown as TvSearchHit[])
          : []

    let hits = raw
      .map(toCleanTvHit)
      .filter((h): h is NonNullable<typeof h> => h !== null)

    if (filament) {
      hits = hits.filter((h) => matchesFilamentFilter(h.filaments, filament))
    }
    hits = hits.slice(0, perPage)

    return jsonResponse(
      200,
      {
        configured: true,
        total: data.total ?? hits.length,
        hits,
        page,
        per_page: perPage,
        q: term,
        category,
        filament: filament || undefined,
        sort,
      },
      { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' },
    )
  } catch (err) {
    console.error('thingiverse search error', err)
    return jsonResponse(200, { configured: true, hits: [], total: 0, error: 'Search error' })
  }
}
