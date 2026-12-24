import { jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import { cleanDesignPayload } from '../_lib/makerworld.js'
import { mwDesignFetch } from '../_lib/proxy.js'

export const config = { runtime: 'edge' }

/**
 * GET /api/makerworld/design?id=<designId>
 * Uses MAKERWORLD_PROXY_URL when set; on failure returns curatedFallback for client catalog.
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  try {
    const url = new URL(req.url)
    const id = parseInt(url.searchParams.get('id') || '', 10)
    if (!Number.isFinite(id) || id <= 0) {
      return jsonResponse(400, { error: 'Missing or invalid id' })
    }

    const upstream = await mwDesignFetch(id)
    if (upstream.status === 404) {
      return jsonResponse(404, { error: 'Not found', curatedFallback: true })
    }
    if (!upstream.ok) {
      return jsonResponse(502, {
        error: 'MakerWorld design failed',
        status: upstream.status,
        curatedFallback: true,
      })
    }

    const raw = (await upstream.json()) as Record<string, unknown>
    const clean = cleanDesignPayload(raw)
    if (!clean) {
      return jsonResponse(404, { error: 'Not available' })
    }

    return jsonResponse(200, clean, {
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900',
    })
  } catch (err) {
    console.error('makerworld design error', err)
    return jsonResponse(502, { error: 'Design proxy error', curatedFallback: true })
  }
}
