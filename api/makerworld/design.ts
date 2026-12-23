import type { VercelRequest, VercelResponse } from '@vercel/node'
import { handleOptions, json, methodNotAllowed, setCors } from '../_lib/http.js'
import { cleanDesignPayload, MW_DESIGN, mwFetch } from '../_lib/makerworld.js'

/**
 * GET /api/makerworld/design?id=<designId>
 * Proxies MakerWorld design detail, re-checks safety, returns clean payload.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleOptions(req, res)) return
  if (req.method !== 'GET') return methodNotAllowed(res)

  try {
    const idRaw = typeof req.query.id === 'string' ? req.query.id : ''
    const id = parseInt(idRaw, 10)
    if (!Number.isFinite(id) || id <= 0) {
      return json(res, 400, { error: 'Missing or invalid id' })
    }

    const upstream = await mwFetch(`${MW_DESIGN}/${id}`)
    if (upstream.status === 404) {
      return json(res, 404, { error: 'Not found' })
    }
    if (!upstream.ok) {
      return json(res, 502, { error: 'MakerWorld design failed', status: upstream.status })
    }

    const raw = (await upstream.json()) as Record<string, unknown>
    const clean = cleanDesignPayload(raw)
    if (!clean) {
      return json(res, 404, { error: 'Not available' })
    }

    setCors(res)
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900')
    return json(res, 200, clean)
  } catch (err) {
    console.error('makerworld design error', err)
    return json(res, 500, { error: 'Design proxy error' })
  }
}
