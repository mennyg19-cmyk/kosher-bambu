import { detailFields, isBlockedContent, isDefaultBlockedKeywords } from './keywordFilter'
import { catalogUrl } from './catalogUrl'
import { matchesFilamentFilter, resolveFilaments, type FilamentFilter } from './filaments'

export interface PsCatalogHit {
  id: number
  title: string
  slug: string
  cover: string
  creator: string
  likeCount: number
  tags: string[]
  filaments?: string[]
  stlUrl: string
  stlFileId?: number
  stlFileName?: string
  publicUrl?: string
  source: 'pinshape'
}

export interface PsSearchResponse {
  configured: boolean
  blockedQuery?: boolean
  live?: boolean
  curatedFallback?: boolean
  total: number
  hits: PsCatalogHit[]
  page?: number
  per_page?: number
  error?: string
}

export interface PsPrintFile {
  id: number
  name: string
  sizeLabel?: string
  stlUrl: string
}

export interface PsItemDetail {
  configured: boolean
  id: number
  title: string
  summary: string
  slug: string
  creator: string
  cover: string
  photos: string[]
  likeCount: number
  tags: string[]
  filaments?: string[]
  files: PsPrintFile[]
  stlUrl: string
  stlFileId?: number
  stlFileName?: string
  publicUrl?: string
  attribution?: string
  source: 'pinshape'
  live?: boolean
  curatedFallback?: boolean
  error?: string
}

export type CuratedPsModel = PsCatalogHit & {
  summary: string
  photos: string[]
  category: string
  categories: string[]
  files?: PsPrintFile[]
  attribution?: string
}

type CuratedFile = {
  generatedAt?: string
  count?: number
  models: CuratedPsModel[]
}

let cache: CuratedPsModel[] | null = null
let loadPromise: Promise<CuratedPsModel[]> | null = null

export function psModelKey(id: number | string): string {
  return `ps-${id}`
}

export async function loadCuratedPinshape(): Promise<CuratedPsModel[]> {
  if (cache) return cache
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    try {
      const res = await fetch(catalogUrl('/curated-pinshape.json'), { cache: 'force-cache' })
      if (!res.ok) throw new Error(`curated pinshape ${res.status}`)
      const data = (await res.json()) as CuratedFile
      cache = Array.isArray(data.models) ? data.models : []
      return cache
    } catch (err) {
      console.warn('Failed to load curated Pinshape catalog', err)
      cache = []
      return cache
    } finally {
      loadPromise = null
    }
  })()
  return loadPromise
}

export function filterCuratedPinshape(opts: {
  category?: string
  query?: string
  filament?: FilamentFilter | string
  keywords: string[]
  hiddenIds: string[]
  models?: CuratedPsModel[]
}): CuratedPsModel[] {
  const hidden = new Set(opts.hiddenIds)
  const q = (opts.query ?? '').trim().toLowerCase()
  const cat = opts.category && opts.category !== 'popular' ? opts.category : null
  const list = opts.models ?? cache ?? []

  const mustRescan = !isDefaultBlockedKeywords(opts.keywords)
  return list.filter((m) => {
    if (hidden.has(psModelKey(m.id))) return false
    if (
      mustRescan &&
      isBlockedContent(
        { title: m.title, summary: m.summary, slug: m.slug, tags: m.tags, creator: m.creator },
        opts.keywords,
      )
    ) {
      return false
    }
    if (cat) {
      const cats = m.categories?.length ? m.categories : [m.category]
      if (!cats.includes(cat) && m.category !== cat) return false
    }
    const fils =
      m.filaments?.length
        ? m.filaments
        : resolveFilaments({ title: m.title, summary: m.summary, tags: m.tags })
    if (!matchesFilamentFilter(fils, opts.filament)) return false
    if (q) {
      const hay = `${m.title} ${m.summary} ${m.tags.join(' ')} ${m.creator}`.toLowerCase()
      const tokens = q.split(/\s+/).filter(Boolean)
      if (!tokens.every((t) => hay.includes(t))) return false
    }
    return true
  })
}

export async function searchPinshape(opts: {
  q?: string
  category?: string
  filament?: string
  page?: number
  per_page?: number
  signal?: AbortSignal
}): Promise<PsSearchResponse> {
  const params = new URLSearchParams()
  if (opts.q) params.set('q', opts.q)
  if (opts.category) params.set('category', opts.category)
  if (opts.filament && opts.filament !== 'All') params.set('filament', opts.filament)
  params.set('page', String(opts.page ?? 1))
  params.set('per_page', String(opts.per_page ?? 24))
  const res = await fetch(`/api/pinshape/search?${params}`, { signal: opts.signal })
  if (!res.ok) throw new Error(`Pinshape search failed (${res.status})`)
  return (await res.json()) as PsSearchResponse
}

export async function getPinshapeItem(id: number, signal?: AbortSignal): Promise<PsItemDetail> {
  const res = await fetch(`/api/pinshape/item?id=${id}`, { signal })
  if (res.status === 404) throw new Error('Not available')
  if (!res.ok) throw new Error(`Pinshape item failed (${res.status})`)
  const detail = (await res.json()) as PsItemDetail
  if (isBlockedContent(detailFields(detail))) throw new Error('Not available')
  return detail
}

/**
 * Fetch Pinshape viewer STL. Prefer direct CORS (Access-Control-Allow-Origin: *)
 * so iPhone Safari can preview + Web Share without a Vercel proxy (CF often blocks
 * datacenter IPs on pinshape.com).
 */
export async function fetchPinshapeStl(
  stlUrl: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const res = await fetch(stlUrl, {
    signal,
    mode: 'cors',
    credentials: 'omit',
    headers: { Accept: 'model/stl,application/octet-stream,*/*' },
  })
  if (!res.ok) throw new Error(`STL download failed (${res.status})`)
  const buf = await res.arrayBuffer()
  if (buf.byteLength < 80) throw new Error('STL too small')
  // Guard against HTML challenge pages
  const head = new TextDecoder().decode(buf.slice(0, 80)).toLowerCase()
  if (head.includes('<!doctype') || head.includes('<html') || head.includes('just a moment')) {
    throw new Error('STL blocked by Cloudflare challenge')
  }
  return new Blob([buf], { type: 'model/stl' })
}

export function pinshapeCategoryQuery(category: string): string {
  const map: Record<string, string> = {
    popular: 'fidget toy',
    toys: 'fidget',
    games: 'puzzle',
    animals: 'dinosaur',
    vehicles: 'car',
    desk: 'organizer',
    clips: 'clip',
    sports: 'ball',
    edu: 'stem',
    space: 'robot',
  }
  return map[category] || 'toy'
}
