import { isBlockedContent } from './keywordFilter'
import { matchesFilamentFilter, type FilamentFilter } from './filaments'

export type PackSource = 'nasa' | 'smithsonian'

export interface PackModel {
  id: string
  title: string
  summary: string
  category: string
  categories: string[]
  tags: string[]
  cover: string | null
  photos: string[]
  filaments: string[]
  stlUrl: string
  stlKind: 'stl' | 'zip'
  stlEntry?: string | null
  fileSizeBytes: number
  fileSizeLabel?: string
  attribution: string
  license: string
  source: PackSource
  bedFitNote: string
  previewGlbUrl?: string | null
  creator?: string
  modelUrl?: string
}

type PackFile = {
  generatedAt?: string
  count?: number
  attribution?: string
  models: PackModel[]
}

const caches: Record<PackSource, PackModel[] | null> = {
  nasa: null,
  smithsonian: null,
}
const loadPromises: Record<PackSource, Promise<PackModel[]> | null> = {
  nasa: null,
  smithsonian: null,
}

const PACK_PATH: Record<PackSource, string> = {
  nasa: '/curated-nasa.json',
  smithsonian: '/curated-smithsonian.json',
}

export function packModelKey(id: string): string {
  if (id.startsWith('nasa-') || id.startsWith('si-')) return id
  return id
}

export async function loadPackCatalog(source: PackSource): Promise<PackModel[]> {
  if (caches[source]) return caches[source]!
  if (loadPromises[source]) return loadPromises[source]!
  loadPromises[source] = (async () => {
    try {
      const res = await fetch(PACK_PATH[source], { cache: 'force-cache' })
      if (!res.ok) throw new Error(`${source} catalog ${res.status}`)
      const data = (await res.json()) as PackFile
      caches[source] = Array.isArray(data.models) ? data.models : []
      return caches[source]!
    } catch (err) {
      console.warn(`Failed to load ${source} catalog`, err)
      caches[source] = []
      return caches[source]!
    } finally {
      loadPromises[source] = null
    }
  })()
  return loadPromises[source]!
}

export function packModelsSync(source: PackSource): PackModel[] {
  return caches[source] ?? []
}

export function filterPackModels(opts: {
  source: PackSource
  category?: string | null
  query?: string
  filament?: FilamentFilter | string
  keywords: string[]
  hiddenIds: string[]
  models?: PackModel[]
}): PackModel[] {
  const hidden = new Set(opts.hiddenIds)
  const q = (opts.query ?? '').trim().toLowerCase()
  const cat =
    opts.category && opts.category !== 'popular' && opts.category !== 'all'
      ? opts.category
      : null
  const list = opts.models ?? packModelsSync(opts.source)

  return list.filter((m) => {
    if (hidden.has(packModelKey(m.id))) return false
    if (
      isBlockedContent(
        {
          title: m.title,
          description: m.summary,
          tags: m.tags,
          category: m.category,
        },
        opts.keywords,
      )
    ) {
      return false
    }
    if (cat) {
      const cats = m.categories?.length ? m.categories : [m.category]
      // Match pack category labels, or browse-category aliases
      const aliases = browseAliasCategories(cat)
      const hit =
        cats.includes(cat) ||
        m.category === cat ||
        aliases.some((a) => cats.includes(a) || m.category === a)
      if (!hit) return false
    }
    if (!matchesFilamentFilter(m.filaments?.length ? m.filaments : ['PLA', 'PETG'], opts.filament)) {
      return false
    }
    if (q) {
      const hay = `${m.title} ${m.summary} ${m.tags.join(' ')} ${m.category} ${m.creator ?? ''}`.toLowerCase()
      const tokens = q.split(/\s+/).filter(Boolean)
      if (!tokens.every((t) => hay.includes(t))) return false
    }
    return true
  })
}

/** Map MakerWorld browse category ids → pack category labels when filtering packs. */
function browseAliasCategories(browseId: string): string[] {
  switch (browseId) {
    case 'space':
      return ['Space & Rockets', 'Rovers & Satellites', 'Planets & Terrain', 'Space & Science']
    case 'animals':
      return ['Animals & Nature', 'Ocean & Coral', 'Fossils & Dinosaurs']
    case 'edu':
      return [
        'Space & Rockets',
        'Rovers & Satellites',
        'Planets & Terrain',
        'Space & Science',
        'Fossils & Dinosaurs',
        'Museum Artifacts',
        'Ocean & Coral',
        'Animals & Nature',
      ]
    case 'toys':
    case 'games':
    case 'vehicles':
    case 'desk':
    case 'clips':
    case 'sports':
      return []
    default:
      return [browseId]
  }
}

export function packCategories(source: PackSource, models?: PackModel[]): string[] {
  const list = models ?? packModelsSync(source)
  const set = new Set<string>()
  for (const m of list) {
    if (m.category) set.add(m.category)
  }
  return [...set].sort()
}

export function packProxyUrl(model: PackModel): string {
  const params = new URLSearchParams({
    url: model.stlUrl,
    filename: `${slugFile(model.title)}.stl`,
  })
  if (model.stlKind === 'zip' && model.stlEntry) {
    params.set('entry', model.stlEntry)
  }
  return `/api/pack-stl?${params}`
}

export async function fetchPackStlBlob(
  model: PackModel,
  signal?: AbortSignal,
): Promise<Blob> {
  const res = await fetch(packProxyUrl(model), { signal })
  if (!res.ok) throw new Error(`Pack STL download failed (${res.status})`)
  return res.blob()
}

function slugFile(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'model'
  )
}

export const PACK_ATTRIBUTION: Record<PackSource, string> = {
  nasa: 'NASA 3D Resources (Public Domain)',
  smithsonian: 'Smithsonian Open Access (CC0)',
}
