import { isBlockedText, isFlaggedMature, isUnreadableTitle } from './blocklist.js'
import { resolveFilaments, type FilamentType } from './filaments.js'

export const TV_API = 'https://api.thingiverse.com'
export const TV_HOST_ALLOWLIST = new Set(['cdn.thingiverse.com', 'api.thingiverse.com'])

export function getThingiverseToken(): string | null {
  const t = (process.env.THINGIVERSE_API_TOKEN || '').trim()
  return t || null
}

export function tvAuthHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  }
}

export interface TvSearchHit {
  id: number
  name: string
  thumbnail?: string
  preview_image?: string
  creator?: { name?: string }
  like_count?: number
  collect_count?: number
  comment_count?: number
  is_nsfw?: boolean
  tags?: Array<string | { name?: string; tag?: string }>
  description?: string
}

export interface CleanTvHit {
  id: number
  title: string
  cover: string
  creator: string
  likeCount: number
  tags: string[]
  filaments: FilamentType[]
  source: 'thingiverse'
}

function tagNames(tags: TvSearchHit['tags']): string[] {
  if (!Array.isArray(tags)) return []
  return tags
    .map((t) => {
      if (typeof t === 'string') return t
      return String(t?.name || t?.tag || '')
    })
    .filter(Boolean)
}

export function isSafeTvHit(hit: TvSearchHit): boolean {
  if (isFlaggedMature(hit) || isUnreadableTitle(hit.name)) return false
  const tags = tagNames(hit.tags)
  return !isBlockedText({
    title: hit.name,
    summary: hit.description,
    tags,
    creator: hit.creator?.name,
  })
}

export function toCleanTvHit(hit: TvSearchHit): CleanTvHit | null {
  if (!isSafeTvHit(hit)) return null
  const cover = hit.preview_image || hit.thumbnail || ''
  if (!cover) return null
  const tags = tagNames(hit.tags)
  return {
    id: hit.id,
    title: hit.name,
    cover,
    creator: hit.creator?.name ?? '',
    likeCount: hit.like_count ?? 0,
    tags,
    filaments: resolveFilaments({
      title: hit.name,
      summary: hit.description,
      tags,
    }),
    source: 'thingiverse',
  }
}

export function assertAllowedTvDownloadUrl(url: string): URL {
  const u = new URL(url)
  if (u.protocol !== 'https:' || !TV_HOST_ALLOWLIST.has(u.hostname)) {
    throw new Error('Host not allowlisted')
  }
  const path = u.pathname.toLowerCase()
  if (!path.endsWith('.stl') && !path.endsWith('.3mf') && !path.includes('/download/')) {
    // Thingiverse API download paths often redirect; allow /download/ and file extensions
    if (!path.includes('thingiverse')) {
      throw new Error('Not a printable file URL')
    }
  }
  return u
}

export function contentTypeForFilename(name: string): string {
  const lower = name.toLowerCase()
  if (lower.endsWith('.3mf')) return 'model/3mf'
  if (lower.endsWith('.stl')) return 'model/stl'
  return 'application/octet-stream'
}
