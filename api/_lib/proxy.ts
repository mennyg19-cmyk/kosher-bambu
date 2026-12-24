/**
 * Optional Cloudflare Worker proxy for MakerWorld (datacenter IP bypass).
 * Set MAKERWORLD_PROXY_URL (e.g. https://kosher-bambu-mw.example.workers.dev)
 * and optional MAKERWORLD_PROXY_SECRET (sent as X-Proxy-Secret).
 */
import { MW_UA } from './makerworld.js'

export function getMakerWorldProxyBase(): string | null {
  const raw = (process.env.MAKERWORLD_PROXY_URL || '').trim().replace(/\/$/, '')
  return raw || null
}

export function proxySecretHeaders(): Record<string, string> {
  const secret = (process.env.MAKERWORLD_PROXY_SECRET || '').trim()
  return secret ? { 'X-Proxy-Secret': secret } : {}
}

/** Fetch MakerWorld search JSON via Worker `/search?...` or direct URL. */
export async function mwSearchFetch(
  keyword: string,
  limit: number,
  offset: number,
): Promise<Response> {
  const proxy = getMakerWorldProxyBase()
  if (proxy) {
    const u = new URL(`${proxy}/search`)
    u.searchParams.set('keyword', keyword)
    u.searchParams.set('limit', String(limit))
    u.searchParams.set('offset', String(offset))
    const res = await fetch(u.toString(), {
      headers: {
        Accept: 'application/json',
        'User-Agent': MW_UA,
        ...proxySecretHeaders(),
      },
    })
    if (res.ok) return res
    // fall through to direct if proxy non-200
  }

  const mw = new URL('https://makerworld.com/api/v1/search-service/select/design2')
  mw.searchParams.set('keyword', keyword)
  mw.searchParams.set('limit', String(limit))
  mw.searchParams.set('offset', String(offset))
  return fetch(mw.toString(), {
    headers: {
      'User-Agent': MW_UA,
      Accept: 'application/json,application/octet-stream,*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: 'https://makerworld.com/en',
      Origin: 'https://makerworld.com',
    },
  })
}

/** Fetch MakerWorld design JSON via Worker `/design/:id` or direct URL. */
export async function mwDesignFetch(id: number): Promise<Response> {
  const proxy = getMakerWorldProxyBase()
  if (proxy) {
    const res = await fetch(`${proxy}/design/${id}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': MW_UA,
        ...proxySecretHeaders(),
      },
    })
    if (res.ok) return res
  }

  return fetch(`https://makerworld.com/api/v1/design-service/design/${id}`, {
    headers: {
      'User-Agent': MW_UA,
      Accept: 'application/json,application/octet-stream,*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: 'https://makerworld.com/en',
      Origin: 'https://makerworld.com',
    },
  })
}

export function liveSourcesStatus() {
  return {
    thingiverseConfigured: Boolean((process.env.THINGIVERSE_API_TOKEN || '').trim()),
    makerworldProxyConfigured: Boolean(getMakerWorldProxyBase()),
  }
}
