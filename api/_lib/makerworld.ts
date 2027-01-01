import { isBlockedModelId } from './blockedModels.js'
import { isBlockedText, isFlaggedMature, isUnreadableTitle } from './blocklist.js'
import { resolveFilaments, type FilamentType } from './filaments.js'

export const MW_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'

export const MW_SEARCH =
  'https://makerworld.com/api/v1/search-service/select/design2'
export const MW_DESIGN = 'https://makerworld.com/api/v1/design-service/design'

export const A1_MINI_DEV = 'N1'
export const A1_MINI_PRODUCT = 'A1 mini'
export const GLB_HOST_ALLOWLIST = new Set(['makerworld.bblmw.com'])

export interface MwSearchHit {
  id: number
  title: string
  slug: string
  cover?: string
  coverLandscape?: string
  coverPortrait?: string
  likeCount?: number
  printCount?: number
  downloadCount?: number
  tags?: string[]
  nsfw?: boolean
  titleTranslated?: string
  designCreator?: { name?: string }
}

export interface CleanSearchHit {
  id: number
  title: string
  slug: string
  cover: string
  likeCount: number
  printCount: number
  downloadCount: number
  tags: string[]
  creator: string
  /** Normalized filament types for catalog filtering (PLA / PETG / TPU). */
  filaments: FilamentType[]
}

export function pickCover(hit: MwSearchHit): string {
  return (
    hit.coverPortrait ||
    hit.cover ||
    hit.coverLandscape ||
    ''
  )
}

export function isSafeSearchHit(hit: MwSearchHit): boolean {
  if (isBlockedModelId('makerworld', hit.id) || isFlaggedMature(hit)) return false
  if (isUnreadableTitle(hit.title)) return false
  const tags = Array.isArray(hit.tags) ? hit.tags.map(String) : []
  return !isBlockedText({
    title: hit.title,
    summary: hit.titleTranslated,
    slug: hit.slug,
    tags,
    creator: hit.designCreator?.name,
  })
}

export function toCleanHit(hit: MwSearchHit): CleanSearchHit | null {
  if (!isSafeSearchHit(hit)) return null
  const cover = pickCover(hit)
  if (!cover) return null
  const tags = Array.isArray(hit.tags) ? hit.tags.map(String) : []
  return {
    id: hit.id,
    title: hit.title,
    slug: hit.slug,
    cover,
    likeCount: hit.likeCount ?? 0,
    printCount: hit.printCount ?? 0,
    downloadCount: hit.downloadCount ?? 0,
    tags,
    creator: hit.designCreator?.name ?? '',
    filaments: resolveFilaments({ title: hit.title, tags }),
  }
}

type Compat = { devModelName?: string; devProductName?: string; nozzleDiameter?: number }

function isA1MiniCompat(c: Compat | null | undefined): boolean {
  if (!c) return false
  return c.devModelName === A1_MINI_DEV || c.devProductName === A1_MINI_PRODUCT
}

function collectCompat(mi: Record<string, unknown>): Compat[] {
  const out: Compat[] = []
  const primary = mi.compatibility as Compat | undefined
  if (primary) out.push(primary)
  const other = mi.otherCompatibility
  if (Array.isArray(other)) out.push(...(other as Compat[]))
  return out
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—'
  const h = Math.floor(seconds / 3600)
  const m = Math.round((seconds % 3600) / 60)
  if (h <= 0) return `~${m}m`
  return `~${h}h ${m}m`
}

interface GlbFile {
  compressType?: string
  modelFile?: string
}

function pickGlbZipUrl(files: GlbFile[]): string | null {
  if (!Array.isArray(files) || files.length === 0) return null
  const low = files.find((f) => f.compressType === 'low_compression_glb' && f.modelFile)
  if (low?.modelFile) return low.modelFile
  const high = files.find((f) => f.compressType === 'high_compression_glb' && f.modelFile)
  if (high?.modelFile) return high.modelFile
  const any = files.find((f) => f.modelFile)
  return any?.modelFile ?? null
}

function isAllowedGlbUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && GLB_HOST_ALLOWLIST.has(u.hostname)
  } catch {
    return false
  }
}

export interface CleanDesign {
  id: number
  title: string
  summary: string
  slug: string
  creator: string
  photos: string[]
  likeCount: number
  printCount: number
  downloadCount: number
  tags: string[]
  a1MiniCompatible: boolean
  a1Mini: {
    printTime: string
    printTimeSeconds: number
    weightGrams: number
    filament: string
    filamentColors: string[]
    plateCount: number
  } | null
  /** Normalized filament types for catalog filtering (PLA / PETG / TPU). */
  filaments: FilamentType[]
  glbZipUrl: string | null
}

export function cleanDesignPayload(raw: Record<string, unknown>): CleanDesign | null {
  const id = Number(raw.id)
  const title = String(raw.title ?? '')
  const summary = String(raw.summary ?? '')
  const slug = String(raw.slug ?? '')
  const tags = Array.isArray(raw.tags) ? raw.tags.map(String) : []
  const creatorObj = raw.designCreator as { name?: string } | undefined
  const creator = creatorObj?.name ?? ''

  if (
    isBlockedModelId('makerworld', id) ||
    isFlaggedMature(raw) ||
    isBlockedText({ title, summary, slug, tags, creator })
  ) {
    return null
  }

  const photos: string[] = []
  const seen = new Set<string>()
  const pushPhoto = (url: string) => {
    if (!url || seen.has(url)) return
    seen.add(url)
    photos.push(url)
  }
  pushPhoto(String(raw.coverUrl ?? ''))
  const ext = (raw.designExtension as { design_pictures?: Array<{ url?: string }> }) ?? {}
  for (const pic of ext.design_pictures ?? []) {
    if (pic?.url) pushPhoto(pic.url)
  }

  const instances = Array.isArray(raw.instances) ? (raw.instances as Record<string, unknown>[]) : []

  type Scored = {
    a1: boolean
    glbZipUrl: string | null
    printTimeSeconds: number
    weightGrams: number
    filament: string
    filamentColors: string[]
    plateCount: number
  }

  const scored: Scored[] = []
  for (const inst of instances) {
    const extension = (inst.extention as Record<string, unknown>) ?? {}
    const mi = (extension.modelInfo as Record<string, unknown>) ?? {}
    const compat = collectCompat(mi)
    const a1 = compat.some(isA1MiniCompat)
    const files = (extension.extensionModelFileList as GlbFile[]) ?? []
    const glbZipUrl = pickGlbZipUrl(files)
    if (glbZipUrl && !isAllowedGlbUrl(glbZipUrl)) continue

    const plates = Array.isArray(mi.plates) ? (mi.plates as Record<string, unknown>[]) : []
    let printTimeSeconds = 0
    let weightGrams = 0
    const filamentTypes = new Set<string>()
    const filamentColors: string[] = []
    for (const plate of plates) {
      printTimeSeconds += Number(plate.prediction ?? 0) || 0
      weightGrams += Number(plate.weight ?? 0) || 0
      const fils = Array.isArray(plate.filaments) ? (plate.filaments as Record<string, unknown>[]) : []
      for (const f of fils) {
        if (f.type) filamentTypes.add(String(f.type))
        if (f.color && filamentColors.length < 6) filamentColors.push(String(f.color))
      }
    }

    scored.push({
      a1,
      glbZipUrl: glbZipUrl ?? null,
      printTimeSeconds,
      weightGrams,
      filament: filamentTypes.size ? [...filamentTypes].join(' / ') : 'PLA',
      filamentColors,
      plateCount: plates.length || 1,
    })
  }

  // Prefer A1 mini profile with a GLB; else any profile with a GLB; else A1 metadata only
  const preferred =
    scored.find((s) => s.a1 && s.glbZipUrl) ??
    scored.find((s) => s.glbZipUrl) ??
    scored.find((s) => s.a1) ??
    scored[0] ??
    null

  const a1MiniCompatible = scored.some((s) => s.a1)
  const filaments = resolveFilaments({
    explicit: preferred?.filament,
    title,
    summary,
    tags,
  })

  return {
    id,
    title,
    summary,
    slug,
    creator,
    photos,
    likeCount: Number(raw.likeCount ?? 0) || 0,
    printCount: Number(raw.printCount ?? 0) || 0,
    downloadCount: Number(raw.downloadCount ?? 0) || 0,
    tags,
    a1MiniCompatible,
    a1Mini: preferred
      ? {
          printTime: formatDuration(preferred.printTimeSeconds),
          printTimeSeconds: preferred.printTimeSeconds,
          weightGrams: preferred.weightGrams,
          filament: preferred.filament,
          filamentColors: preferred.filamentColors,
          plateCount: preferred.plateCount,
        }
      : null,
    filaments,
    glbZipUrl: preferred?.glbZipUrl ?? null,
  }
}

export function assertAllowedGlbUrl(url: string): URL {
  const u = new URL(url)
  if (u.protocol !== 'https:' || !GLB_HOST_ALLOWLIST.has(u.hostname)) {
    throw new Error('Host not allowlisted')
  }
  if (!u.pathname.toLowerCase().endsWith('.zip')) {
    throw new Error('Only .zip model files are allowed')
  }
  return u
}

export async function mwFetch(url: string, attempts = 3): Promise<Response> {
  let last: Response | null = null
  for (let i = 0; i < attempts; i++) {
    last = await fetch(url, {
      headers: {
        'User-Agent': MW_UA,
        Accept: 'application/json,application/octet-stream,*/*',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: 'https://makerworld.com/en',
        Origin: 'https://makerworld.com',
      },
    })
    if (last.ok || (last.status !== 403 && last.status !== 429 && last.status < 500)) {
      return last
    }
    await new Promise((r) => setTimeout(r, 250 * (i + 1)))
  }
  return last!
}
