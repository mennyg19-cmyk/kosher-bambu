import { detailFields, isBlockedContent } from './keywordFilter'

export interface TvCatalogHit {
  id: number
  title: string
  cover: string
  creator: string
  likeCount: number
  tags: string[]
  filaments?: string[]
  source: 'thingiverse'
}

export interface TvSearchResponse {
  configured: boolean
  blockedQuery?: boolean
  total: number
  hits: TvCatalogHit[]
  page?: number
  per_page?: number
  error?: string
}

export interface TvPrintFile {
  id: number
  name: string
  size: number
  downloadUrl: string
  kind: 'stl' | '3mf' | 'other'
}

export interface TvThingDetail {
  configured: boolean
  id: number
  title: string
  summary: string
  creator: string
  cover: string
  photos: string[]
  likeCount: number
  tags: string[]
  files: TvPrintFile[]
  source: 'thingiverse'
  publicUrl?: string
  error?: string
}

export function tvModelKey(id: number | string): string {
  return `tv-${id}`
}

export async function searchThingiverse(opts: {
  q?: string
  category?: string
  filament?: string
  sort?: string
  page?: number
  per_page?: number
  signal?: AbortSignal
}): Promise<TvSearchResponse> {
  const params = new URLSearchParams()
  if (opts.q) params.set('q', opts.q)
  if (opts.category) params.set('category', opts.category)
  if (opts.filament && opts.filament !== 'All') params.set('filament', opts.filament)
  params.set('sort', opts.sort ?? 'popular')
  params.set('page', String(opts.page ?? 1))
  params.set('per_page', String(opts.per_page ?? 24))
  const res = await fetch(`/api/thingiverse/search?${params}`, { signal: opts.signal })
  if (!res.ok) throw new Error(`Thingiverse search failed (${res.status})`)
  return (await res.json()) as TvSearchResponse
}

export async function getThingiverseThing(
  id: number,
  signal?: AbortSignal,
): Promise<TvThingDetail> {
  const res = await fetch(`/api/thingiverse/thing?id=${id}`, { signal })
  if (res.status === 404) throw new Error('Not available')
  if (!res.ok) throw new Error(`Thing failed (${res.status})`)
  const detail = (await res.json()) as TvThingDetail
  if (isBlockedContent(detailFields(detail))) throw new Error('Not available')
  return detail
}

export async function fetchThingiverseFile(
  downloadUrl: string,
  filename: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const params = new URLSearchParams({
    url: downloadUrl,
    filename,
  })
  const res = await fetch(`/api/thingiverse/download?${params}`, { signal })
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  return res.blob()
}

/** Map browse category ids to Thingiverse-friendly search terms. */
export function thingiverseCategoryQuery(category: string): string {
  const map: Record<string, string> = {
    popular: 'kids toy fidget',
    toys: 'fidget toy',
    games: 'puzzle game',
    animals: 'animal dinosaur toy',
    vehicles: 'car train plane',
    desk: 'desk organizer',
    clips: 'clip holder hook',
    sports: 'sports ball',
    edu: 'educational stem',
    space: 'space robot rocket',
  }
  return map[category] || 'kids toy'
}
