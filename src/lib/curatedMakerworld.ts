import { isBlockedContent } from './keywordFilter'
import type { MwCatalogHit, MwDesignDetail } from './makerworldClient'
import { mwModelKey } from './makerworldClient'

export interface CuratedMwModel extends MwCatalogHit {
  summary: string
  photos: string[]
  category: string
  categories: string[]
  a1MiniCompatible: boolean
  a1Mini: MwDesignDetail['a1Mini']
  /** Local fallback mesh under /mw-meshes/ for top popular models */
  meshPath?: string | null
  /** Remote makerworld.bblmw.com GLB zip (proxied via /api/makerworld/glb) */
  glbZipUrl?: string | null
}

type CuratedFile = {
  generatedAt?: string
  count?: number
  models: CuratedMwModel[]
}

let cache: CuratedMwModel[] | null = null
let loadPromise: Promise<CuratedMwModel[]> | null = null

export async function loadCuratedCatalog(): Promise<CuratedMwModel[]> {
  if (cache) return cache
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    try {
      const res = await fetch('/curated-makerworld.json', { cache: 'force-cache' })
      if (!res.ok) throw new Error(`curated catalog ${res.status}`)
      const data = (await res.json()) as CuratedFile
      cache = Array.isArray(data.models) ? data.models : []
      return cache
    } catch (err) {
      console.warn('Failed to load curated MakerWorld catalog', err)
      cache = []
      return cache
    } finally {
      loadPromise = null
    }
  })()
  return loadPromise
}

export function curatedModelsSync(): CuratedMwModel[] {
  return cache ?? []
}

export function curatedModels(): CuratedMwModel[] {
  return curatedModelsSync()
}

export function getCuratedModel(id: number): CuratedMwModel | undefined {
  return curatedModelsSync().find((m) => m.id === id)
}

export function curatedToDetail(model: CuratedMwModel): MwDesignDetail {
  return {
    id: model.id,
    title: model.title,
    summary: model.summary,
    slug: model.slug,
    creator: model.creator,
    photos: model.photos?.length ? model.photos : [model.cover],
    likeCount: model.likeCount,
    printCount: model.printCount,
    downloadCount: model.downloadCount,
    tags: model.tags,
    a1MiniCompatible: model.a1MiniCompatible,
    a1Mini: model.a1Mini,
    glbZipUrl: model.glbZipUrl ?? null,
  }
}

export function filterCurated(opts: {
  category?: string
  query?: string
  keywords: string[]
  hiddenIds: string[]
  models?: CuratedMwModel[]
}): CuratedMwModel[] {
  const hidden = new Set(opts.hiddenIds)
  const q = (opts.query ?? '').trim().toLowerCase()
  const cat = opts.category && opts.category !== 'popular' ? opts.category : null
  const list = opts.models ?? curatedModelsSync()

  return list.filter((m) => {
    if (hidden.has(mwModelKey(m.id))) return false
    if (
      isBlockedContent(
        { title: m.title, description: m.summary, tags: m.tags, query: m.creator },
        opts.keywords,
      )
    ) {
      return false
    }
    if (cat) {
      const cats = m.categories?.length ? m.categories : [m.category]
      if (!cats.includes(cat) && m.category !== cat) return false
    }
    if (q) {
      const hay = `${m.title} ${m.summary} ${m.tags.join(' ')} ${m.creator}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
}

export function mergeHits(live: MwCatalogHit[], curatedHits: CuratedMwModel[]): MwCatalogHit[] {
  const seen = new Set<number>()
  const out: MwCatalogHit[] = []
  for (const h of [...live, ...curatedHits]) {
    if (seen.has(h.id)) continue
    seen.add(h.id)
    out.push(h)
  }
  return out
}

export function dedupeHits<T extends { id: number }>(hits: T[]): T[] {
  const seen = new Set<number>()
  const out: T[] = []
  for (const h of hits) {
    if (seen.has(h.id)) continue
    seen.add(h.id)
    out.push(h)
  }
  return out
}
