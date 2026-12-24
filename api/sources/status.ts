import { jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import { liveSourcesStatus } from '../_lib/proxy.js'

export const config = { runtime: 'edge' }

/**
 * GET /api/sources/status — Parent Mode live-source indicators (no secrets).
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  return jsonResponse(
    200,
    {
      ...liveSourcesStatus(),
      makerworldProxyUrlSet: Boolean((process.env.MAKERWORLD_PROXY_URL || '').trim()),
      makerworldProxySecretSet: Boolean((process.env.MAKERWORLD_PROXY_SECRET || '').trim()),
      thingiverseTokenSet: Boolean((process.env.THINGIVERSE_API_TOKEN || '').trim()),
    },
    { 'Cache-Control': 'no-store' },
  )
}
