import {
  findBlockedOnNormalized,
  isDefaultBlockedKeywords,
  normalizeForMatch,
} from './keywordFilter'
import { matchesFilamentFilter, resolveFilaments, type FilamentFilter } from './filaments'
import type { MwCatalogHit, MwDesignDetail } from './makerworldClient'
import { mwModelKey } from './makerworldClient'

export interface CuratedMwModel extends MwCatalogHit {
  summary: string
  photos: string[]
  category: string
  categories: string[]
  a1MiniCompatible: boolean
  a1Mini: MwDesignDetail['a1Mini']
  filaments?: string[]
  /** Local fallback mesh under /mw-meshes/ for top popular models */
  meshPath?: string | null
  /** Remote makerworld.bblmw.com GLB zip (proxied via /api/makerworld/glb) */
  glbZipUrl?: string | null
}

/** Per-model normalized blob cache (survives category/filament/search re-filters). */
const modelNormCache = new WeakMap<CuratedMwModel, string>()
const modelRawCache = new WeakMap<CuratedMwModel, string>()

function modelFilterBlobs(m: CuratedMwModel): { norm: string; raw: string } {
  let raw = modelRawCache.get(m)
  let norm = modelNormCache.get(m)
  if (raw === undefined || norm === undefined) {
    raw = [m.title, m.summary, ...(m.tags || []), m.creator].filter(Boolean).join(' \n ')
    norm = normalizeForMatch(raw)
    modelRawCache.set(m, raw)
    modelNormCache.set(m, norm)
  }
  return { norm, raw }
}

type CuratedFile = {
  generatedAt?: string
  count?: number
  cdn?: string
  glbIndex?: string
  models: Array<Partial<CuratedMwModel> & MwCatalogHit>
}

const DEFAULT_CDN = 'https://makerworld.bblmw.com'

function expandCdnUrl(url: string | null | undefined, cdn: string): string {
  if (!url) return ''
  if (url.startsWith('http://') || url.startsWith('https://')) return url
  return `${cdn}${url.startsWith('/') ? '' : '/'}${url}`
}

function hydrateModel(
  raw: Partial<CuratedMwModel> & MwCatalogHit,
  cdn: string,
): CuratedMwModel {
  const cover = expandCdnUrl(raw.cover, cdn)
  const photosRaw = Array.isArray(raw.photos) ? raw.photos : []
  const photos = photosRaw.length
    ? photosRaw.map((p) => expandCdnUrl(p, cdn)).filter(Boolean)
    : cover
      ? [cover]
      : []
  return {
    id: raw.id,
    title: raw.title || '',
    slug: raw.slug || '',
    cover,
    likeCount: raw.likeCount ?? 0,
    printCount: raw.printCount ?? 0,
    downloadCount: raw.downloadCount ?? 0,
    tags: raw.tags ?? [],
    creator: raw.creator || '',
    filaments: raw.filaments,
    summary: raw.summary || '',
    photos,
    category: raw.category || 'popular',
    categories: raw.categories?.length ? raw.categories : [raw.category || 'popular'],
    a1MiniCompatible: raw.a1MiniCompatible !== false,
    a1Mini: raw.a1Mini ?? null,
    meshPath: raw.meshPath || null,
    glbZipUrl: raw.glbZipUrl ? expandCdnUrl(raw.glbZipUrl, cdn) : null,
  }
}

let cache: CuratedMwModel[] | null = null
let byId: Map<number, CuratedMwModel> | null = null
let loadPromise: Promise<CuratedMwModel[]> | null = null
let catalogCdn = DEFAULT_CDN
let glbIndexPath = '/curated-makerworld-glb.json'
let glbMap: Map<number, string> | null = null
let glbLoadPromise: Promise<Map<number, string>> | null = null

export async function loadCuratedCatalog(): Promise<CuratedMwModel[]> {
  if (cache) return cache
  if (loadPromise) return loadPromise
  loadPromise = (async () => {
    try {
      const res = await fetch('/curated-makerworld.json', { cache: 'force-cache' })
      if (!res.ok) throw new Error(`curated catalog ${res.status}`)
      const data = (await res.json()) as CuratedFile
      catalogCdn = data.cdn || DEFAULT_CDN
      if (data.glbIndex) glbIndexPath = data.glbIndex
      const models = Array.isArray(data.models)
        ? data.models.map((m) => hydrateModel(m, catalogCdn))
        : []
      cache = models
      byId = new Map(models.map((m) => [m.id, m]))
      return cache
    } catch (err) {
      console.warn('Failed to load curated MakerWorld catalog', err)
      cache = []
      byId = new Map()
      return cache
    } finally {
      loadPromise = null
    }
  })()
  return loadPromise
}

async function loadGlbIndex(): Promise<Map<number, string>> {
  if (glbMap) return glbMap
  if (glbLoadPromise) return glbLoadPromise
  glbLoadPromise = (async () => {
    try {
      const res = await fetch(glbIndexPath, { cache: 'force-cache' })
      if (!res.ok) throw new Error(`glb index ${res.status}`)
      const data = (await res.json()) as {
        cdn?: string
        u?: Record<string, string>
      }
      const cdn = data.cdn || catalogCdn
      const map = new Map<number, string>()
      for (const [id, path] of Object.entries(data.u || {})) {
        const n = Number(id)
        if (!Number.isFinite(n) || !path) continue
        map.set(n, expandCdnUrl(path, cdn))
      }
      glbMap = map
      return map
    } catch (err) {
      console.warn('Failed to load curated MakerWorld GLB index', err)
      glbMap = new Map()
      return glbMap
    } finally {
      glbLoadPromise = null
    }
  })()
  return glbLoadPromise
}

/** Resolve printable GLB zip URL (catalog sidecar, then in-memory field). */
export async function resolveCuratedGlbZipUrl(id: number): Promise<string | null> {
  const fromModel = getCuratedModel(id)?.glbZipUrl
  if (fromModel) return fromModel
  const map = await loadGlbIndex()
  return map.get(id) ?? null
}

export function curatedModelsSync(): CuratedMwModel[] {
  return cache ?? []
}

export function curatedModels(): CuratedMwModel[] {
  return curatedModelsSync()
}

export function getCuratedModel(id: number): CuratedMwModel | undefined {
  if (byId) return byId.get(id)
  return curatedModelsSync().find((m) => m.id === id)
}

export function modelFilaments(model: {
  filaments?: string[]
  a1Mini?: { filament?: string } | null
  title?: string
  summary?: string
  tags?: string[]
}): string[] {
  if (model.filaments?.length) return model.filaments
  return resolveFilaments({
    explicit: model.a1Mini?.filament,
    title: model.title,
    summary: model.summary,
    tags: model.tags,
  })
}

export function curatedToDetail(model: CuratedMwModel): MwDesignDetail {
  const filaments = modelFilaments(model)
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
    filaments,
    glbZipUrl: model.glbZipUrl ?? null,
  }
}

export function filterCurated(opts: {
  category?: string
  query?: string
  filament?: FilamentFilter | string
  keywords: string[]
  hiddenIds: string[]
  models?: CuratedMwModel[]
}): CuratedMwModel[] {
  const hidden = new Set(opts.hiddenIds)
  const q = (opts.query ?? '').trim().toLowerCase()
  const qTokens = q ? q.split(/\s+/).filter(Boolean) : null
  const cat = opts.category && opts.category !== 'popular' ? opts.category : null
  const list = opts.models ?? curatedModelsSync()
  const keywords = opts.keywords
  const filament = opts.filament

  // Curated JSON is already blocklist-filtered at build time. Skip O(N) re-scan
  // when Parent Mode still uses the built-in defaults (common kid path).
  const mustRescanBlocklist = !isDefaultBlockedKeywords(keywords)

  const out: CuratedMwModel[] = []
  for (const m of list) {
    if (hidden.has(mwModelKey(m.id))) continue
    if (mustRescanBlocklist) {
      const { norm, raw } = modelFilterBlobs(m)
      if (findBlockedOnNormalized(norm, raw, keywords) !== null) continue
    }
    if (cat) {
      const cats = m.categories?.length ? m.categories : [m.category]
      if (!cats.includes(cat) && m.category !== cat) continue
    }
    if (!matchesFilamentFilter(modelFilaments(m), filament)) continue
    if (qTokens) {
      const hay =
        `${m.title} ${m.summary || ''} ${(m.tags || []).join(' ')} ${m.creator || ''}`.toLowerCase()
      if (!qTokens.every((t) => hay.includes(t))) continue
    }
    out.push(m)
  }
  return out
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
