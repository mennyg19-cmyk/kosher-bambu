import { corsHeaders, jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import {
  assertAllowedTvDownloadUrl,
  contentTypeForFilename,
  getThingiverseToken,
  tvAuthHeaders,
} from '../_lib/thingiverse.js'

export const config = { runtime: 'edge' }

/**
 * GET /api/thingiverse/download?url=<encoded_cdn_url>&filename=<name>
 * Allowlists cdn.thingiverse.com + api.thingiverse.com; streams .stl/.3mf.
 * Never exposes THINGIVERSE_API_TOKEN to the client.
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  const token = getThingiverseToken()
  if (!token) {
    return jsonResponse(200, { configured: false, error: 'Thingiverse not configured' })
  }

  try {
    const url = new URL(req.url)
    const urlParam = url.searchParams.get('url') || ''
    const filenameParam = (url.searchParams.get('filename') || 'model.stl').replace(
      /[^\w.\-()+ ]+/g,
      '_',
    )
    if (!urlParam) return jsonResponse(400, { error: 'Missing url', configured: true })

    let target: URL
    try {
      target = assertAllowedTvDownloadUrl(urlParam)
    } catch {
      return jsonResponse(400, { error: 'URL host not allowed', configured: true })
    }

    const upstream = await fetch(target.toString(), {
      headers: {
        ...tvAuthHeaders(token),
        Accept: 'application/octet-stream,*/*',
      },
      redirect: 'follow',
    })

    if (!upstream.ok) {
      return jsonResponse(502, {
        error: 'Download failed',
        status: upstream.status,
        configured: true,
      })
    }

    // After redirects, final URL must still be allowlisted
    try {
      assertAllowedTvDownloadUrl(upstream.url)
    } catch {
      return jsonResponse(400, { error: 'Redirect host not allowed', configured: true })
    }

    const buf = await upstream.arrayBuffer()
    if (buf.byteLength > 40 * 1024 * 1024) {
      return jsonResponse(413, { error: 'File too large', configured: true })
    }

    const filename = filenameParam || 'model.stl'
    const contentType = contentTypeForFilename(filename)

    return new Response(buf, {
      status: 200,
      headers: {
        ...corsHeaders(),
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, max-age=300',
      },
    })
  } catch (err) {
    console.error('thingiverse download error', err)
    return jsonResponse(500, { error: 'Download proxy error', configured: true })
  }
}
