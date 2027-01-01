import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isBlockedModelId } from '../_lib/blockedModels.js'
import { isBlockedText } from '../_lib/blocklist.js'
import { jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import {
  isCloudflareChallenge,
  isPinshapeMature,
  parseItemHtml,
  psFetch,
  type CleanPsItem,
} from '../_lib/pinshape.js'

export const config = { runtime: 'nodejs' }

function loadCuratedItem(id: number): CleanPsItem | null {
  try {
    const candidates = [
      join(process.cwd(), 'public', 'curated-pinshape.json'),
      join(process.cwd(), 'curated-pinshape.json'),
      join(process.cwd(), '..', 'public', 'curated-pinshape.json'),
    ]
    let raw = ''
    for (const p of candidates) {
      try {
        raw = readFileSync(p, 'utf8')
        if (raw) break
      } catch {
        /* next */
      }
    }
    if (!raw) return null
    const data = JSON.parse(raw) as { models?: CleanPsItem[] }
    const m = (data.models || []).find((x) => Number(x.id) === id)
    return m || null
  } catch {
    return null
  }
}

/**
 * GET /api/pinshape/item?id=
 * Live item scrape with curated fallback. STL URLs are pinshape.com/stl/file/<id>.
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  const url = new URL(req.url)
  const id = parseInt(url.searchParams.get('id') || '', 10)
  if (!Number.isFinite(id) || id <= 0) {
    return jsonResponse(400, { error: 'Missing or invalid id', configured: true })
  }

  if (isBlockedModelId('pinshape', id)) {
    return jsonResponse(404, { error: 'Not available', configured: true })
  }

  const curated = loadCuratedItem(id)

  try {
    const slug = curated?.slug
    const path = slug ? `/items/${id}-${slug}` : `/items/${id}`
    const upstream = await psFetch(`https://pinshape.com${path}`)
    const html = await upstream.text()

    if (upstream.ok && !isCloudflareChallenge(html, upstream.status)) {
      if (isPinshapeMature(html)) {
        return jsonResponse(404, { error: 'Not available', configured: true })
      }
      const clean = parseItemHtml(html, {
        id,
        slug: curated?.slug,
        cover: curated?.cover,
        creator: curated?.creator,
        publicUrl: curated?.publicUrl,
      })
      if (clean) {
        return jsonResponse(
          200,
          { configured: true, live: true, ...clean },
          { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=1800' },
        )
      }
    }
  } catch (err) {
    console.error('pinshape item live error', err)
  }

  if (curated) {
    if (
      isBlockedText({
        title: curated.title,
        summary: curated.summary,
        tags: curated.tags,
        creator: curated.creator,
      })
    ) {
      return jsonResponse(404, { error: 'Not available', configured: true })
    }
    return jsonResponse(
      200,
      {
        configured: true,
        live: false,
        curatedFallback: true,
        ...curated,
        source: 'pinshape',
        attribution: curated.attribution || 'Pinshape (free model)',
      },
      { 'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=3600' },
    )
  }

  return jsonResponse(404, { error: 'Not found', configured: true })
}
