import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleOptions, json, methodNotAllowed, setCors } from '../_lib/http.js'
import { assertAllowedGlbUrl, MW_UA } from '../_lib/makerworld.js'

/**
 * GET /api/makerworld/glb?url=<signed makerworld.bblmw.com .zip url>
 * Strict hostname allowlist — not an open proxy.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleOptions(req, res)) return
  if (req.method !== 'GET') return methodNotAllowed(res)

  try {
    const urlParam = typeof req.query.url === 'string' ? req.query.url : ''
    if (!urlParam) return json(res, 400, { error: 'Missing url' })

    let target: URL
    try {
      target = assertAllowedGlbUrl(urlParam)
    } catch {
      return json(res, 400, { error: 'URL host not allowed' })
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
      return json(res, 502, { error: 'GLB zip fetch failed', status: upstream.status })
    }

    const buf = Buffer.from(await upstream.arrayBuffer())
    // Soft size cap (~25 MB) for Hobby functions
    if (buf.byteLength > 25 * 1024 * 1024) {
      return json(res, 413, { error: 'File too large' })
    }

    setCors(res)
    res.setHeader('Content-Type', 'application/zip')
    res.setHeader('Cache-Control', 'private, max-age=300')
    res.setHeader('Content-Disposition', 'attachment; filename="model.glb.zip"')
    res.status(200).send(buf)
  } catch (err) {
    console.error('makerworld glb error', err)
    return json(res, 500, { error: 'GLB proxy error' })
  }
}
