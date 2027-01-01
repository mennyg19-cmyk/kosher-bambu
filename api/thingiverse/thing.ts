import { isBlockedText, isFlaggedMature } from '../_lib/blocklist.js'
import { jsonResponse, optionsResponse } from '../_lib/edgeHttp.js'
import { getThingiverseToken, tvAuthHeaders, TV_API } from '../_lib/thingiverse.js'

export const config = { runtime: 'edge' }

interface TvFile {
  id?: number
  name?: string
  size?: number
  download_url?: string
  public_url?: string
  thumbnail?: string
  soft_deleted?: boolean
}

/**
 * GET /api/thingiverse/thing?id=<id>
 * Returns kid-safe details, gallery images, and printable .stl/.3mf file list.
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  const token = getThingiverseToken()
  if (!token) {
    return jsonResponse(200, { configured: false })
  }

  try {
    const url = new URL(req.url)
    const id = parseInt(url.searchParams.get('id') || '', 10)
    if (!Number.isFinite(id) || id <= 0) {
      return jsonResponse(400, { error: 'Missing or invalid id', configured: true })
    }

    const [thingRes, filesRes, imagesRes] = await Promise.all([
      fetch(`${TV_API}/things/${id}`, { headers: tvAuthHeaders(token) }),
      fetch(`${TV_API}/things/${id}/files`, { headers: tvAuthHeaders(token) }),
      fetch(`${TV_API}/things/${id}/images`, { headers: tvAuthHeaders(token) }),
    ])

    if (thingRes.status === 404) {
      return jsonResponse(404, { error: 'Not found', configured: true })
    }
    if (!thingRes.ok) {
      return jsonResponse(200, {
        configured: true,
        error: 'Thingiverse thing failed',
        status: thingRes.status,
      })
    }

    const thing = (await thingRes.json()) as Record<string, unknown>
    if (isFlaggedMature(thing)) {
      return jsonResponse(404, { error: 'Not available', configured: true })
    }

    const title = String(thing.name ?? '')
    const description = String(thing.description ?? '')
    const creatorObj = thing.creator as { name?: string } | undefined
    const creator = creatorObj?.name ?? ''
    const tagsRaw = Array.isArray(thing.tags) ? thing.tags : []
    const tags = tagsRaw
      .map((t) => {
        if (typeof t === 'string') return t
        const o = t as { name?: string; tag?: string }
        return String(o?.name || o?.tag || '')
      })
      .filter(Boolean)

    if (isBlockedText({ title, summary: description, tags, creator })) {
      return jsonResponse(404, { error: 'Not available', configured: true })
    }

    const photos: string[] = []
    const push = (u: string) => {
      if (u && !photos.includes(u)) photos.push(u)
    }
    const thumb = String(thing.thumbnail ?? '')
    if (thumb) push(thumb)

    if (imagesRes.ok) {
      const images = (await imagesRes.json()) as Array<{
        url?: string
        sizes?: Array<{ url?: string; type?: string }>
      }>
      if (Array.isArray(images)) {
        for (const img of images) {
          const display =
            img.sizes?.find((s) => s.type === 'display')?.url ||
            img.sizes?.find((s) => s.type === 'large')?.url ||
            img.url ||
            ''
          if (display) push(display)
        }
      }
    }

    const files: Array<{
      id: number
      name: string
      size: number
      downloadUrl: string
      kind: 'stl' | '3mf' | 'other'
    }> = []

    if (filesRes.ok) {
      const rawFiles = (await filesRes.json()) as TvFile[]
      if (Array.isArray(rawFiles)) {
        for (const f of rawFiles) {
          if (f.soft_deleted) continue
          const name = String(f.name || '')
          const lower = name.toLowerCase()
          const kind: 'stl' | '3mf' | 'other' = lower.endsWith('.stl')
            ? 'stl'
            : lower.endsWith('.3mf')
              ? '3mf'
              : 'other'
          if (kind === 'other' || isBlockedText({ filename: name })) continue
          const downloadUrl = String(f.public_url || f.download_url || '')
          if (!downloadUrl) continue
          files.push({
            id: Number(f.id) || 0,
            name,
            size: Number(f.size) || 0,
            downloadUrl,
            kind,
          })
        }
      }
    }

    // Prefer STL for direct print; keep 3mf as secondary
    files.sort((a, b) => {
      if (a.kind === b.kind) return a.name.localeCompare(b.name)
      if (a.kind === 'stl') return -1
      if (b.kind === 'stl') return 1
      return 0
    })

    return jsonResponse(
      200,
      {
        configured: true,
        id,
        title,
        summary: description,
        creator,
        cover: photos[0] || thumb,
        photos: photos.slice(0, 16),
        likeCount: Number(thing.like_count ?? 0) || 0,
        tags,
        isNsfw: false,
        files,
        source: 'thingiverse',
        publicUrl: String(thing.public_url ?? `https://www.thingiverse.com/thing:${id}`),
      },
      { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=900' },
    )
  } catch (err) {
    console.error('thingiverse thing error', err)
    return jsonResponse(200, { configured: true, error: 'Thing proxy error' })
  }
}
