import curatedFile from '../data/curated-makerworld.json'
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
  meshPath: string
}

const curated = curatedFile as { models: CuratedMwModel[] }

export function curatedModels(): CuratedMwModel[] {
  return curated.models ?? []
}

export function getCuratedModel(id: number): CuratedMwModel | undefined {
  return curatedModels().find((m) => m.id === id)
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
    glbZipUrl: null,
  }
}

export function filterCurated(opts: {
  category?: string
  query?: string
  keywords: string[]
  hiddenIds: string[]
}): CuratedMwModel[] {
  const hidden = new Set(opts.hiddenIds)
  const q = (opts.query ?? '').trim().toLowerCase()
  const cat = opts.category && opts.category !== 'popular' ? opts.category : null

  return curatedModels().filter((m) => {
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
  const seen = new Set(live.map((h) => h.id))
  const extra = curatedHits.filter((m) => !seen.has(m.id))
  return [...live, ...extra]
}
