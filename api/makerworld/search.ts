import { isBlockedText } from '../_lib/blocklist.js'
import { resolveSearchKeyword } from '../_lib/categories.js'
import { jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import { matchesFilamentFilter, normalizeFilamentToken } from '../_lib/filaments.js'
import { toCleanHit, type MwSearchHit } from '../_lib/makerworld.js'
import { mwSearchFetch } from '../_lib/proxy.js'

export const config = { runtime: 'edge' }

/**
 * GET /api/makerworld/search?keyword=&q=&category=&filament=&limit=&offset=
 * Uses MAKERWORLD_PROXY_URL Cloudflare Worker when set; otherwise direct MakerWorld.
 * On upstream failure returns curatedFallback so the client can serve the local catalog.
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  try {
    const url = new URL(req.url)
    const keywordParam = (url.searchParams.get('keyword') || url.searchParams.get('q') || '').trim()
    const category = url.searchParams.get('category') || 'popular'
    const filament = normalizeFilamentToken(url.searchParams.get('filament') || '')
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '24', 10) || 24, 1), 40)
    const offset = Math.max(parseInt(url.searchParams.get('offset') || '0', 10) || 0, 0)

    if (keywordParam && isBlockedText({ query: keywordParam })) {
      return jsonResponse(200, { total: 0, hits: [], blockedQuery: true })
    }

    const keyword = resolveSearchKeyword(category, keywordParam)
    if (isBlockedText({ query: keyword })) {
      return jsonResponse(200, { total: 0, hits: [], blockedQuery: true })
    }

    const fetchLimit = Math.min(limit * 2, 48)
    const upstream = await mwSearchFetch(keyword, fetchLimit, offset)
    if (!upstream.ok) {
      return jsonResponse(
        200,
        {
          total: 0,
          hits: [],
          offset,
          limit,
          keyword,
          category,
          filament: filament || undefined,
          curatedFallback: true,
          upstreamStatus: upstream.status,
        },
        { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=120' },
      )
    }

    const data = (await upstream.json()) as { total?: number; hits?: MwSearchHit[] }
    const rawHits = Array.isArray(data.hits) ? data.hits : []
    let hits = rawHits
      .map(toCleanHit)
      .filter((h): h is NonNullable<typeof h> => h !== null)
    if (filament) {
      hits = hits.filter((h) => matchesFilamentFilter(h.filaments, filament))
    }
    hits = hits.slice(0, limit)

    return jsonResponse(
      200,
      {
        total: data.total ?? hits.length,
        hits,
        offset,
        limit,
        keyword,
        category,
        filament: filament || undefined,
      },
      { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' },
    )
  } catch (err) {
    console.error('makerworld search error', err)
    return jsonResponse(200, {
      total: 0,
      hits: [],
      curatedFallback: true,
      error: 'Search proxy error',
    })
  }
}
