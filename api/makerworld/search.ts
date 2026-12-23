import type { VercelRequest, VercelResponse } from '@vercel/node'
import { isBlockedText } from '../_lib/blocklist.js'
import { resolveSearchKeyword } from '../_lib/categories.js'
import { handleOptions, json, methodNotAllowed, setCors } from '../_lib/http.js'
import {
  MW_SEARCH,
  mwFetch,
  toCleanHit,
  type MwSearchHit,
} from '../_lib/makerworld.js'

/**
 * GET /api/makerworld/search?keyword=&category=&limit=&offset=
 * Proxies MakerWorld search with server-side NSFW + keyword filtering.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleOptions(req, res)) return
  if (req.method !== 'GET') return methodNotAllowed(res)

  try {
    const keywordParam = typeof req.query.keyword === 'string' ? req.query.keyword : ''
    const category = typeof req.query.category === 'string' ? req.query.category : 'popular'
    const limit = Math.min(Math.max(parseInt(String(req.query.limit ?? '24'), 10) || 24, 1), 40)
    const offset = Math.max(parseInt(String(req.query.offset ?? '0'), 10) || 0, 0)

    // Reject blocked search queries entirely
    if (keywordParam.trim() && isBlockedText({ query: keywordParam })) {
      return json(res, 200, { total: 0, hits: [], blockedQuery: true })
    }

    const keyword = resolveSearchKeyword(category, keywordParam)
    if (isBlockedText({ query: keyword })) {
      return json(res, 200, { total: 0, hits: [], blockedQuery: true })
    }

    // Over-fetch slightly so filtering still yields a full page
    const fetchLimit = Math.min(limit * 2, 48)
    const url = new URL(MW_SEARCH)
    url.searchParams.set('keyword', keyword)
    url.searchParams.set('limit', String(fetchLimit))
    url.searchParams.set('offset', String(offset))

    const upstream = await mwFetch(url.toString())
    if (!upstream.ok) {
      return json(res, 502, { error: 'MakerWorld search failed', status: upstream.status })
    }

    const data = (await upstream.json()) as { total?: number; hits?: MwSearchHit[] }
    const rawHits = Array.isArray(data.hits) ? data.hits : []
    const hits = rawHits
      .map(toCleanHit)
      .filter((h): h is NonNullable<typeof h> => h !== null)
      .slice(0, limit)

    setCors(res)
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600')
    return json(res, 200, {
      total: data.total ?? hits.length,
      hits,
      offset,
      limit,
      keyword,
      category,
    })
  } catch (err) {
    console.error('makerworld search error', err)
    return json(res, 500, { error: 'Search proxy error' })
  }
}
