/**
 * Pinshape (pinshape.com) helpers — free kid-safe models with CORS STL viewer URLs.
 * Live HTML scrape may hit Cloudflare from datacenter IPs; curated JSON is the fallback.
 */
import { isBlockedModelId } from './blockedModels.js'
import { isBlockedText, isFlaggedMature, isUnreadableTitle } from './blocklist.js'
import { resolveFilaments, type FilamentType } from './filaments.js'

export const PS_ORIGIN = 'https://pinshape.com'
export const PS_ASSET_HOST = 'assets.pinshape.com'

export const PS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

export interface PsFile {
  id: number
  name: string
  sizeLabel?: string
  stlUrl: string
}

export interface CleanPsHit {
  id: number
  title: string
  slug: string
  cover: string
  creator: string
  likeCount: number
  tags: string[]
  filaments: FilamentType[]
  stlUrl: string
  stlFileId: number
  stlFileName: string
  publicUrl: string
  source: 'pinshape'
}

export interface CleanPsItem extends CleanPsHit {
  summary: string
  photos: string[]
  files: PsFile[]
  attribution: string
}

function absUrl(url: string): string {
  const u = (url || '').trim()
  if (u.startsWith('//')) return `https:${u}`
  if (u.startsWith('/')) return `${PS_ORIGIN}${u}`
  return u
}

function stripTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

export function isCloudflareChallenge(html: string, status: number): boolean {
  if (status === 403 || status === 503) return true
  const head = html.slice(0, 1200).toLowerCase()
  return (
    head.includes('just a moment') ||
    head.includes('cf-mitigated') ||
    head.includes('challenge-platform')
  )
}

/** Pinshape marks mature items with a badge, and prints the raw flag in the page. */
export function isPinshapeMature(html: string): boolean {
  // Match the class, not the "<!-- NSFW Badge -->" comment that every card carries
  return /class="[^"]*nsfw-badge[^"]*"/i.test(html) || /item\.nsfw_flag\s*=\s*True/i.test(html)
}

export function pinshapeStlUrl(fileId: number): string {
  return `${PS_ORIGIN}/stl/file/${fileId}`
}

export function assertAllowedPsStlUrl(url: string): URL {
  const u = new URL(url)
  if (u.protocol !== 'https:' || u.hostname !== 'pinshape.com') {
    throw new Error('Host not allowlisted')
  }
  // Preferred: /stl/file/<id>  (CORS model/stl)
  // Legacy path mentioned in docs: /stl/<name>.stl
  if (!/^\/stl\/file\/\d+\/?$/.test(u.pathname) && !/^\/stl\/[^/]+\.stl$/i.test(u.pathname)) {
    throw new Error('Not a Pinshape STL viewer URL')
  }
  return u
}

export function parseSearchHits(html: string): CleanPsHit[] {
  const cards = html.split(/<div class="card card-item/).slice(1)
  const out: CleanPsHit[] = []
  for (const card of cards) {
    const link = card.match(/href="(\/items\/(\d+)-([^"#?]+))"/)
    if (!link) continue
    const path = link[1]
    const id = parseInt(link[2], 10)
    const slug = link[3]
    if (!Number.isFinite(id) || id <= 0) continue

    const free =
      /price-badge[^>]*>\s*Free\s*</i.test(card) || />\s*Free\s*</.test(card)
    if (!free) continue
    if (isBlockedModelId('pinshape', id) || isPinshapeMature(card)) continue

    const img =
      card.match(/src="\/\/(assets\.pinshape\.com\/uploads\/image\/file\/\d+\/[^"]+)"/) ||
      card.match(/srcset="\/\/(assets\.pinshape\.com\/uploads\/image\/file\/\d+\/[^"\s]+)/)
    if (!img) continue

    const alt = card.match(/alt="([^"]*)"/)
    const title = stripTags(alt?.[1] || slug.replace(/-/g, ' '))
    const creatorM = card.match(/\/users\/([^"/]+)/)
    const creator = creatorM?.[1] || ''
    if (isUnreadableTitle(title) || isBlockedText({ title, slug, creator })) continue

    let cover = absUrl(`//${img[1]}`)
    cover = cover.replace(/\/container_/, '/small_')

    out.push({
      id,
      title,
      slug,
      cover,
      creator,
      likeCount: 0,
      tags: [],
      filaments: resolveFilaments({ title, tags: [] }),
      stlUrl: '', // filled on item detail / curated
      stlFileId: 0,
      stlFileName: '',
      publicUrl: `${PS_ORIGIN}${path}`,
      source: 'pinshape',
    })
  }
  return out
}

export function parseItemHtml(
  html: string,
  seed: { id: number; slug?: string; cover?: string; creator?: string; publicUrl?: string },
): CleanPsItem | null {
  const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)
  const title = stripTags(h1?.[1] || seed.slug?.replace(/-/g, ' ') || '')
  if (!title) return null

  if (isPinshapeMature(html)) return null
  const hasFree = /price-badge[^>]*>\s*Free\s*</i.test(html)
  const hasPaid = /\$\s*\d/.test(html) && !hasFree
  if (hasPaid) return null

  const desc =
    html.match(/class="[^"]*item-description[^"]*"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
    html.match(/id="description"[^>]*>([\s\S]*?)<\/div>/i)?.[1] ||
    ''
  const summary = stripTags(desc).slice(0, 1200)

  const tags = [...html.matchAll(/\/tags\/([^"/]+)/g)]
    .map((m) => decodeURIComponent(m[1]).replace(/-/g, ' '))
    .filter(Boolean)
    .slice(0, 24)

  const creatorM = html.match(/\/users\/([^"/]+)/)
  const creator = creatorM?.[1] || seed.creator || ''

  if (isFlaggedMature({ tags })) return null
  if (isBlockedText({ title, summary, slug: seed.slug, tags, creator })) return null

  const photos: string[] = []
  const seen = new Set<string>()
  for (const m of html.matchAll(
    /\/\/(assets\.pinshape\.com\/uploads\/image\/file\/\d+\/(?:large_|container_|small_)[^"\s]+)/g,
  )) {
    const url = absUrl(`//${m[1]}`)
    if (!seen.has(url)) {
      photos.push(url)
      seen.add(url)
    }
  }
  if (!photos.length && seed.cover) photos.push(seed.cover)
  if (!photos.length) return null

  let cover = seed.cover || photos[0]
  cover = cover.replace(/\/(large_|container_)/, '/small_')

  const files: PsFile[] = []
  const re =
    /data-stl-url="[^"]*"\s*data-file-id="(\d+)"\s*data-file-name="([^"]+)"(?:\s*data-file-size="([^"]*)")?/gi
  let match: RegExpExecArray | null
  while ((match = re.exec(html))) {
    const name = match[2]
    if (!name.toLowerCase().endsWith('.stl')) continue
    const id = parseInt(match[1], 10)
    files.push({
      id,
      name,
      sizeLabel: (match[3] || '').trim() || undefined,
      stlUrl: pinshapeStlUrl(id),
    })
  }
  if (!files.length) {
    const ids = [...html.matchAll(/data-file-id="(\d+)"/g)].map((m) => parseInt(m[1], 10))
    const names = [...html.matchAll(/data-file-name="([^"]+\.stl)"/gi)].map((m) => m[1])
    for (let i = 0; i < Math.min(ids.length, names.length); i++) {
      files.push({ id: ids[i], name: names[i], stlUrl: pinshapeStlUrl(ids[i]) })
    }
  }
  if (!files.length) return null

  const likeM = html.match(/(\d+)\s*(?:likes?|hearts?)/i)
  const likeCount = likeM ? parseInt(likeM[1], 10) || 0 : 0
  const slug = seed.slug || ''
  const filaments = resolveFilaments({ title, summary, tags })
  // Default PLA/PETG when nothing inferred (A1 mini friendly)
  const fils = filaments.length ? filaments : (['PLA', 'PETG'] as FilamentType[])

  return {
    id: seed.id,
    title,
    slug,
    summary,
    cover,
    photos: photos.slice(0, 12),
    creator,
    likeCount,
    tags,
    filaments: fils,
    files: files.slice(0, 12),
    stlUrl: files[0].stlUrl,
    stlFileId: files[0].id,
    stlFileName: files[0].name,
    publicUrl: seed.publicUrl || `${PS_ORIGIN}/items/${seed.id}${slug ? `-${slug}` : ''}`,
    source: 'pinshape',
    attribution: 'Pinshape (free model)',
  }
}

export async function psFetch(url: string): Promise<Response> {
  return fetch(url, {
    headers: {
      'User-Agent': PS_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: `${PS_ORIGIN}/`,
    },
    redirect: 'follow',
  })
}

export function pinshapeCategoryQuery(category: string): string {
  const map: Record<string, string> = {
    popular: 'fidget toy',
    toys: 'fidget',
    games: 'puzzle',
    animals: 'dinosaur',
    vehicles: 'car',
    desk: 'organizer',
    clips: 'clip holder',
    sports: 'ball',
    edu: 'stem',
    space: 'robot rocket',
  }
  return map[category] || 'toy'
}
