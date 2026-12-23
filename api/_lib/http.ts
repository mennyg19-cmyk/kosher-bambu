import type { VercelRequest, VercelResponse } from '@vercel/node'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

export function setCors(res: VercelResponse) {
  for (const [k, v] of Object.entries(CORS)) res.setHeader(k, v)
}

export function handleOptions(req: VercelRequest, res: VercelResponse): boolean {
  if (req.method === 'OPTIONS') {
    setCors(res)
    res.status(204).end()
    return true
  }
  return false
}

export function methodNotAllowed(res: VercelResponse) {
  setCors(res)
  res.status(405).json({ error: 'Method not allowed' })
}

export function json(res: VercelResponse, status: number, body: unknown) {
  setCors(res)
  res.status(status).json(body)
}
