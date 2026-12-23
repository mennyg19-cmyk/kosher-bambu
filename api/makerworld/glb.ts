import { corsHeaders, jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import { assertAllowedGlbUrl, MW_UA } from '../_lib/makerworld.js'

export const config = { runtime: 'edge' }

/**
 * GET /api/makerworld/glb?url=<signed makerworld.bblmw.com .zip url>
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  try {
    const url = new URL(req.url)
    const urlParam = url.searchParams.get('url') || ''
    if (!urlParam) return jsonResponse(400, { error: 'Missing url' })

    let target: URL
    try {
      target = assertAllowedGlbUrl(urlParam)
    } catch {
      return jsonResponse(400, { error: 'URL host not allowed' })
    }

    const upstream = await fetch(target.toString(), {
      headers: {
        'User-Agent': MW_UA,
        Accept: 'application/zip,application/octet-stream,*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: 'https://makerworld.com/en',
      },
    })

    if (!upstream.ok) {
      return jsonResponse(502, { error: 'GLB zip fetch failed', status: upstream.status })
    }

    const buf = await upstream.arrayBuffer()
    if (buf.byteLength > 25 * 1024 * 1024) {
      return jsonResponse(413, { error: 'File too large' })
    }

    return new Response(buf, {
      status: 200,
      headers: {
        ...corsHeaders(),
        'Content-Type': 'application/zip',
        'Cache-Control': 'private, max-age=300',
        'Content-Disposition': 'attachment; filename="model.glb.zip"',
      },
    })
  } catch (err) {
    console.error('makerworld glb error', err)
    return jsonResponse(500, { error: 'GLB proxy error' })
  }
}
