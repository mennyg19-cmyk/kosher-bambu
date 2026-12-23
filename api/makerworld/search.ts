import { isBlockedText } from '../_lib/blocklist.js'
import { resolveSearchKeyword } from '../_lib/categories.js'
import { jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import { MW_SEARCH, mwFetch, toCleanHit, type MwSearchHit } from '../_lib/makerworld.js'

export const config = { runtime: 'edge' }

/**
 * GET /api/makerworld/search?keyword=&q=&category=&limit=&offset=
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  try {
    const url = new URL(req.url)
    const keywordParam = (url.searchParams.get('keyword') || url.searchParams.get('q') || '').trim()
    const category = url.searchParams.get('category') || 'popular'
    const limit = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '24', 10) || 24, 1), 40)
    const offset = Math.max(parseInt(url.searchParams.get('offset') || '0', 10) || 0, 0)

    // Blocked terms never leave this function
    if (keywordParam && isBlockedText({ query: keywordParam })) {
      return jsonResponse(200, { total: 0, hits: [], blockedQuery: true })
    }

    const keyword = resolveSearchKeyword(category, keywordParam)
    if (isBlockedText({ query: keyword })) {
      return jsonResponse(200, { total: 0, hits: [], blockedQuery: true })
    }

    const fetchLimit = Math.min(limit * 2, 48)
    const mw = new URL(MW_SEARCH)
    mw.searchParams.set('keyword', keyword)
    mw.searchParams.set('limit', String(fetchLimit))
    mw.searchParams.set('offset', String(offset))

    const upstream = await mwFetch(mw.toString())
    if (!upstream.ok) {
      return jsonResponse(502, { error: 'MakerWorld search failed', status: upstream.status })
    }

    const data = (await upstream.json()) as { total?: number; hits?: MwSearchHit[] }
    const rawHits = Array.isArray(data.hits) ? data.hits : []
    const hits = rawHits
      .map(toCleanHit)
      .filter((h): h is NonNullable<typeof h> => h !== null)
      .slice(0, limit)

    return jsonResponse(
      200,
      { total: data.total ?? hits.length, hits, offset, limit, keyword, category },
      { 'Cache-Control': 'public, s-maxage=120, stale-while-revalidate=600' },
    )
  } catch (err) {
    console.error('makerworld search error', err)
    return jsonResponse(500, { error: 'Search proxy error' })
  }
}
