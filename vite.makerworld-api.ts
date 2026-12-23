/**
 * Vite dev middleware that mirrors /api/makerworld/* Vercel functions locally.
 */
import type { Plugin } from 'vite'
import { isBlockedText } from './api/_lib/blocklist'
import { resolveSearchKeyword } from './api/_lib/categories'
import {
  assertAllowedGlbUrl,
  cleanDesignPayload,
  MW_DESIGN,
  MW_SEARCH,
  MW_UA,
  mwFetch,
  toCleanHit,
  type MwSearchHit,
} from './api/_lib/makerworld'

function sendJson(res: import('http').ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.end(JSON.stringify(body))
}

export function makerworldApiPlugin(): Plugin {
  return {
    name: 'kosher-bambu-makerworld-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        try {
          const rawUrl = req.url ?? ''
          if (!rawUrl.startsWith('/api/makerworld/')) return next()

          if (req.method === 'OPTIONS') {
            res.statusCode = 204
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
            res.end()
            return
          }

          if (req.method !== 'GET') {
            sendJson(res, 405, { error: 'Method not allowed' })
            return
          }

          const url = new URL(rawUrl, 'http://localhost')

          if (url.pathname === '/api/makerworld/search') {
            const keywordParam =
              url.searchParams.get('keyword') || url.searchParams.get('q') || ''
            const category = url.searchParams.get('category') ?? 'popular'
            const limit = Math.min(
              Math.max(parseInt(url.searchParams.get('limit') ?? '24', 10) || 24, 1),
              40,
            )
            const offset = Math.max(parseInt(url.searchParams.get('offset') ?? '0', 10) || 0, 0)

            if (keywordParam.trim() && isBlockedText({ query: keywordParam })) {
              sendJson(res, 200, { total: 0, hits: [], blockedQuery: true })
              return
            }

            const keyword = resolveSearchKeyword(category, keywordParam)
            if (isBlockedText({ query: keyword })) {
              sendJson(res, 200, { total: 0, hits: [], blockedQuery: true })
              return
            }

            const fetchLimit = Math.min(limit * 2, 48)
            const mw = new URL(MW_SEARCH)
            mw.searchParams.set('keyword', keyword)
            mw.searchParams.set('limit', String(fetchLimit))
            mw.searchParams.set('offset', String(offset))

            const upstream = await mwFetch(mw.toString())
            if (!upstream.ok) {
              sendJson(res, 502, { error: 'MakerWorld search failed', status: upstream.status })
              return
            }
            const data = (await upstream.json()) as { total?: number; hits?: MwSearchHit[] }
            const hits = (data.hits ?? [])
              .map(toCleanHit)
              .filter((h): h is NonNullable<typeof h> => h !== null)
              .slice(0, limit)
            sendJson(res, 200, {
              total: data.total ?? hits.length,
              hits,
              offset,
              limit,
              keyword,
              category,
            })
            return
          }

          if (url.pathname === '/api/makerworld/design') {
            const id = parseInt(url.searchParams.get('id') ?? '', 10)
            if (!Number.isFinite(id) || id <= 0) {
              sendJson(res, 400, { error: 'Missing or invalid id' })
              return
            }
            const upstream = await mwFetch(`${MW_DESIGN}/${id}`)
            if (upstream.status === 404) {
              sendJson(res, 404, { error: 'Not found' })
              return
            }
            if (!upstream.ok) {
              sendJson(res, 502, { error: 'MakerWorld design failed', status: upstream.status })
              return
            }
            const raw = (await upstream.json()) as Record<string, unknown>
            const clean = cleanDesignPayload(raw)
            if (!clean) {
              sendJson(res, 404, { error: 'Not available' })
              return
            }
            sendJson(res, 200, clean)
            return
          }

          if (url.pathname === '/api/makerworld/glb') {
            const urlParam = url.searchParams.get('url') ?? ''
            if (!urlParam) {
              sendJson(res, 400, { error: 'Missing url' })
              return
            }
            let target: URL
            try {
              target = assertAllowedGlbUrl(urlParam)
            } catch {
              sendJson(res, 400, { error: 'URL host not allowed' })
              return
            }
            const upstream = await fetch(target.toString(), {
              headers: {
                'User-Agent': MW_UA,
                Accept: 'application/zip,application/octet-stream,*/*',
                Referer: 'https://makerworld.com/',
                Origin: 'https://makerworld.com',
              },
            })
            if (!upstream.ok) {
              sendJson(res, 502, { error: 'GLB zip fetch failed', status: upstream.status })
              return
            }
            const buf = Buffer.from(await upstream.arrayBuffer())
            if (buf.byteLength > 25 * 1024 * 1024) {
              sendJson(res, 413, { error: 'File too large' })
              return
            }
            res.statusCode = 200
            res.setHeader('Content-Type', 'application/zip')
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('Cache-Control', 'private, max-age=300')
            res.end(buf)
            return
          }

          sendJson(res, 404, { error: 'Not found' })
        } catch (err) {
          console.error('[makerworld-api]', err)
          sendJson(res, 500, { error: 'Proxy error' })
        }
      })
    },
  }
}
