/**
 * Kosher Bambu — MakerWorld Cloudflare Worker proxy
 *
 * Paste this entire file into the Cloudflare Dashboard → Workers → Quick edit.
 * Optional env binding: PROXY_SECRET (Dashboard → Settings → Variables)
 *
 * Routes:
 *   GET /health          → probes MakerWorld search (live 200/403 status)
 *   GET /search?...      → makerworld.com search-service/select/design2
 *   GET /design/:id      → makerworld.com design-service/design/:id
 *
 * Vercel: set MAKERWORLD_PROXY_URL to this Worker URL and optional
 * MAKERWORLD_PROXY_SECRET to the same value as PROXY_SECRET.
 */

const MW_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

const MW_SEARCH = 'https://makerworld.com/api/v1/search-service/select/design2'
const MW_DESIGN = 'https://makerworld.com/api/v1/design-service/design'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Proxy-Secret',
}

function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...extra },
  })
}

function unauthorized() {
  return json(401, { error: 'Unauthorized' })
}

function checkSecret(request, env) {
  const expected = (env.PROXY_SECRET || '').trim()
  if (!expected) return true
  return request.headers.get('X-Proxy-Secret') === expected
}

async function mwFetch(url) {
  return fetch(url, {
    headers: {
      'User-Agent': MW_UA,
      Accept: 'application/json',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: 'https://makerworld.com/en',
      Origin: 'https://makerworld.com',
    },
  })
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS })
    }
    if (request.method !== 'GET') {
      return json(405, { error: 'Method not allowed' })
    }

    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'

    if (path === '/health') {
      const probe = await mwFetch(`${MW_SEARCH}?keyword=fidget&limit=1&offset=0`)
      return json(200, {
        ok: probe.ok,
        makerworldStatus: probe.status,
        proxySecretRequired: Boolean((env.PROXY_SECRET || '').trim()),
        ts: new Date().toISOString(),
      })
    }

    if (!checkSecret(request, env)) return unauthorized()

    if (path === '/search') {
      const upstream = new URL(MW_SEARCH)
      for (const key of ['keyword', 'q', 'limit', 'offset']) {
        const v = url.searchParams.get(key)
        if (v != null && v !== '') upstream.searchParams.set(key === 'q' ? 'keyword' : key, v)
      }
      if (!upstream.searchParams.has('keyword')) upstream.searchParams.set('keyword', 'kids toy')
      if (!upstream.searchParams.has('limit')) upstream.searchParams.set('limit', '24')
      if (!upstream.searchParams.has('offset')) upstream.searchParams.set('offset', '0')

      const res = await mwFetch(upstream.toString())
      const text = await res.text()
      return new Response(text, {
        status: res.status,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...CORS,
          'Cache-Control': 'public, max-age=60',
        },
      })
    }

    const designMatch = path.match(/^\/design\/(\d+)$/)
    if (designMatch) {
      const res = await mwFetch(`${MW_DESIGN}/${designMatch[1]}`)
      const text = await res.text()
      return new Response(text, {
        status: res.status,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...CORS,
          'Cache-Control': 'public, max-age=120',
        },
      })
    }

    return json(404, {
      error: 'Not found',
      routes: ['GET /health', 'GET /search?...', 'GET /design/:id'],
    })
  },
}
