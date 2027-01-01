import { detailFields, isBlockedContent } from './keywordFilter'

export interface MwCatalogHit {
  id: number
  title: string
  slug: string
  cover: string
  likeCount: number
  printCount: number
  downloadCount: number
  tags: string[]
  creator: string
  /** Normalized filament types (PLA / PETG / TPU) when known. */
  filaments?: string[]
}

export interface MwSearchResponse {
  total: number
  hits: MwCatalogHit[]
  offset: number
  limit: number
  keyword: string
  category: string
  blockedQuery?: boolean
  curatedFallback?: boolean
}

export interface MwDesignDetail {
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
  filaments?: string[]
  glbZipUrl: string | null
}

export const BROWSE_CATEGORIES = [
  { id: 'popular', label: 'Popular' },
  { id: 'toys', label: 'Toys & Fidgets' },
  { id: 'games', label: 'Games & Puzzles' },
  { id: 'animals', label: 'Animals & Dinos' },
  { id: 'vehicles', label: 'Vehicles' },
  { id: 'desk', label: 'Desk & Organizers' },
  { id: 'clips', label: 'Clips & Holders' },
  { id: 'sports', label: 'Sports' },
  { id: 'edu', label: 'Educational / STEM' },
  { id: 'space', label: 'Space & Robots' },
  { id: 'offline', label: 'Offline Starter Pack' },
] as const

export type CatalogSource =
  | 'all'
  | 'makerworld'
  | 'thingiverse'
  | 'pinshape'
  | 'nasa'
  | 'smithsonian'

export const CATALOG_SOURCES: { id: CatalogSource; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'makerworld', label: 'MakerWorld' },
  { id: 'thingiverse', label: 'Thingiverse' },
  { id: 'pinshape', label: 'Pinshape' },
  { id: 'nasa', label: 'NASA & Space' },
  { id: 'smithsonian', label: 'Smithsonian' },
]

export type BrowseCategoryId = (typeof BROWSE_CATEGORIES)[number]['id']

export function mwModelKey(id: number | string): string {
  return `mw-${id}`
}

/** Strip MakerWorld HTML summaries to plain text for the kid UI. */
export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

export async function searchMakerWorld(opts: {
  keyword?: string
  category?: string
  filament?: string
  limit?: number
  offset?: number
  signal?: AbortSignal
}): Promise<MwSearchResponse> {
  const params = new URLSearchParams()
  if (opts.keyword) {
    params.set('keyword', opts.keyword)
    params.set('q', opts.keyword)
  }
  if (opts.category) params.set('category', opts.category)
  if (opts.filament && opts.filament !== 'All') params.set('filament', opts.filament)
  params.set('limit', String(opts.limit ?? 24))
  params.set('offset', String(opts.offset ?? 0))
  const res = await fetch(`/api/makerworld/search?${params}`, { signal: opts.signal })
  if (!res.ok) throw new Error(`Search failed (${res.status})`)
  return (await res.json()) as MwSearchResponse
}

export async function getMakerWorldDesign(
  id: number,
  signal?: AbortSignal,
): Promise<MwDesignDetail> {
  const res = await fetch(`/api/makerworld/design?id=${id}`, { signal })
  if (res.status === 404) throw new Error('Not available')
  if (!res.ok) throw new Error(`Design failed (${res.status})`)
  const detail = (await res.json()) as MwDesignDetail
  if (isBlockedContent(detailFields(detail))) throw new Error('Not available')
  return detail
}

export async function fetchGlbZip(glbZipUrl: string, signal?: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(`/api/makerworld/glb?url=${encodeURIComponent(glbZipUrl)}`, {
    signal,
  })
  if (!res.ok) throw new Error(`GLB download failed (${res.status})`)
  return res.arrayBuffer()
}
