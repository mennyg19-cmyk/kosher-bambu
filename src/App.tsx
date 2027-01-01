import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLibrary } from './hooks/useLibrary'
import { isBlockedModelId } from '../api/_lib/blockedModels'
import { isBlockedContent } from './lib/keywordFilter'
import * as db from './lib/db'
import type { ModelRecord, ParentPinRecord } from './types'
import {
  BROWSE_CATEGORIES,
  CATALOG_SOURCES,
  mwModelKey,
  searchMakerWorld,
  type BrowseCategoryId,
  type CatalogSource,
  type MwCatalogHit,
} from './lib/makerworldClient'
import {
  dedupeHits,
  filterCurated,
  loadCuratedCatalog,
  mergeHits,
  modelFilaments,
  type CuratedMwModel,
} from './lib/curatedMakerworld'
import {
  FILAMENT_FILTERS,
  matchesFilamentFilter,
  resolveFilaments,
  type FilamentFilter,
} from './lib/filaments'
import {
  searchThingiverse,
  thingiverseCategoryQuery,
  tvModelKey,
  type TvCatalogHit,
} from './lib/thingiverseClient'
import {
  filterCuratedPinshape,
  loadCuratedPinshape,
  pinshapeCategoryQuery,
  psModelKey,
  searchPinshape,
  type CuratedPsModel,
  type PsCatalogHit,
} from './lib/pinshapeClient'
import {
  filterPackModels,
  loadPackCatalog,
  packCategories,
  packModelKey,
  type PackModel,
} from './lib/curatedPacks'
import { ModelCard } from './components/ModelCard'
import { ModelDetail } from './components/ModelDetail'
import { MwModelCard } from './components/MwModelCard'
import { MwModelDetail } from './components/MwModelDetail'
import { TvModelCard } from './components/TvModelCard'
import { TvModelDetail } from './components/TvModelDetail'
import { PsModelCard } from './components/PsModelCard'
import { PsModelDetail } from './components/PsModelDetail'
import { PackModelCard } from './components/PackModelCard'
import { PackModelDetail } from './components/PackModelDetail'
import { ParentPinGate } from './components/ParentPinGate'
import { ParentMode } from './components/ParentMode'
import { HowToPrint } from './components/HowToPrint'

const PAGE_SIZE = 24

export default function App() {
  const lib = useLibrary()
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [category, setCategory] = useState<BrowseCategoryId>('popular')
  const [filament, setFilament] = useState<FilamentFilter>('All')
  const [source, setSource] = useState<CatalogSource>('all')
  const [selectedLocal, setSelectedLocal] = useState<ModelRecord | null>(null)
  const [selectedMw, setSelectedMw] = useState<MwCatalogHit | null>(null)
  const [selectedTv, setSelectedTv] = useState<TvCatalogHit | null>(null)
  const [selectedPs, setSelectedPs] = useState<PsCatalogHit | null>(null)
  const [selectedPack, setSelectedPack] = useState<PackModel | null>(null)
  const [pinRecord, setPinRecord] = useState<ParentPinRecord | null>(null)
  const [pinGateOpen, setPinGateOpen] = useState(false)
  const [parentOpen, setParentOpen] = useState(false)
  /** Stays true after PIN until Parent Mode is locked — enables Hide on live cards. */
  const [parentUnlocked, setParentUnlocked] = useState(false)
  const [howToPrintOpen, setHowToPrintOpen] = useState(false)
  const [blockedSearch, setBlockedSearch] = useState(false)

  const [curatedReady, setCuratedReady] = useState(false)
  const [curatedAll, setCuratedAll] = useState<CuratedMwModel[]>([])

  const [mwHits, setMwHits] = useState<MwCatalogHit[]>([])
  const [mwTotal, setMwTotal] = useState(0)
  const [mwOffset, setMwOffset] = useState(0)
  const [mwLoading, setMwLoading] = useState(false)
  const [mwLoadingMore, setMwLoadingMore] = useState(false)
  const [usingCurated, setUsingCurated] = useState(false)

  const [tvHits, setTvHits] = useState<TvCatalogHit[]>([])
  const [tvTotal, setTvTotal] = useState(0)
  const [tvPage, setTvPage] = useState(1)
  const [tvLoading, setTvLoading] = useState(false)
  const [tvLoadingMore, setTvLoadingMore] = useState(false)
  const [tvConfigured, setTvConfigured] = useState<boolean | null>(null)

  const [psHits, setPsHits] = useState<PsCatalogHit[]>([])
  const [psTotal, setPsTotal] = useState(0)
  const [psPage, setPsPage] = useState(1)
  const [psLoading, setPsLoading] = useState(false)
  const [psLoadingMore, setPsLoadingMore] = useState(false)
  const [psCuratedAll, setPsCuratedAll] = useState<CuratedPsModel[]>([])
  const [psCuratedReady, setPsCuratedReady] = useState(false)
  const [usingPsCurated, setUsingPsCurated] = useState(true)

  const [nasaModels, setNasaModels] = useState<PackModel[]>([])
  const [siModels, setSiModels] = useState<PackModel[]>([])
  const [packsReady, setPacksReady] = useState(false)
  const [packCategory, setPackCategory] = useState<string>('all')

  useEffect(() => {
    void db.getPinRecord().then(setPinRecord)
  }, [])

  useEffect(() => {
    void loadCuratedCatalog().then((models) => {
      setCuratedAll(models)
      setCuratedReady(true)
    })
  }, [])

  useEffect(() => {
    void loadCuratedPinshape().then((models) => {
      setPsCuratedAll(models)
      setPsCuratedReady(true)
    })
  }, [])

  useEffect(() => {
    void Promise.all([loadPackCatalog('nasa'), loadPackCatalog('smithsonian')]).then(
      ([nasa, si]) => {
        setNasaModels(nasa)
        setSiModels(si)
        setPacksReady(true)
      },
    )
  }, [])

  useEffect(() => {
    setPackCategory('all')
  }, [source])

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 320)
    return () => window.clearTimeout(t)
  }, [query])

  // Derived from the query itself, so a slow response from one source cannot clear the message.
  const queryBlocked = useMemo(
    () => Boolean(debouncedQuery && isBlockedContent({ query: debouncedQuery }, lib.keywords)),
    [debouncedQuery, lib.keywords],
  )

  const offlineFiltered = useMemo(() => {
    const q = debouncedQuery
    if (q && isBlockedContent({ query: q }, lib.keywords)) {
      return { models: [] as ModelRecord[], blocked: true }
    }
    let list = lib.kidVisibleModels
    if (q) {
      const tokens = q.toLowerCase().split(/\s+/).filter(Boolean)
      list = list.filter((m) => {
        const hay =
          `${m.title} ${m.description} ${m.tags.join(' ')} ${m.category}`.toLowerCase()
        return tokens.every((t) => hay.includes(t))
      })
    }
    list = list.filter((m) =>
      matchesFilamentFilter(
        m.filaments?.length
          ? m.filaments
          : resolveFilaments({ explicit: m.filament, title: m.title, tags: m.tags }),
        filament,
      ),
    )
    return { models: list, blocked: false }
  }, [lib.kidVisibleModels, lib.keywords, debouncedQuery, filament])

  const filterHits = useCallback(
    (hits: MwCatalogHit[]) => {
      const hidden = new Set(lib.hiddenIds)
      return hits.filter((h) => {
        if (hidden.has(mwModelKey(h.id)) || isBlockedModelId('makerworld', h.id)) return false
        if (
          isBlockedContent(
            {
              title: h.title,
              slug: h.slug,
              tags: h.tags,
              creator: h.creator,
            },
            lib.keywords,
          )
        ) {
          return false
        }
        const curated = curatedAll.find((c) => c.id === h.id)
        const fils =
          h.filaments?.length
            ? h.filaments
            : curated
              ? modelFilaments(curated)
              : resolveFilaments({ title: h.title, tags: h.tags })
        if (!matchesFilamentFilter(fils, filament)) return false
        return true
      })
    },
    [lib.hiddenIds, lib.keywords, filament, curatedAll],
  )

  const filterTvHits = useCallback(
    (hits: TvCatalogHit[]) => {
      const hidden = new Set(lib.hiddenIds)
      return hits.filter((h) => {
        if (hidden.has(tvModelKey(h.id))) return false
        if (
          isBlockedContent(
            { title: h.title, tags: h.tags, creator: h.creator },
            lib.keywords,
          )
        ) {
          return false
        }
        const fils =
          h.filaments?.length
            ? h.filaments
            : resolveFilaments({ title: h.title, tags: h.tags })
        if (!matchesFilamentFilter(fils, filament)) return false
        return true
      })
    },
    [lib.hiddenIds, lib.keywords, filament],
  )

  const showMakerWorld = source === 'all' || source === 'makerworld'
  const showThingiverse = source === 'thingiverse' || (source === 'all' && tvConfigured === true)
  const showPinshape = source === 'pinshape'
  const showNasa = source === 'nasa'
  const showSmithsonian = source === 'smithsonian'
  const showPackSource = showNasa || showSmithsonian
  // Kid UI: never show a broken Thingiverse tab — only when configured (or parent exploring "Live" after status known)
  const showSourceSwitcher = true

  const filterPsHits = useCallback(
    (hits: PsCatalogHit[]) => {
      const hidden = new Set(lib.hiddenIds)
      return hits.filter((h) => {
        if (hidden.has(psModelKey(h.id)) || isBlockedModelId('pinshape', h.id)) return false
        if (
          isBlockedContent(
            { title: h.title, slug: h.slug, tags: h.tags, creator: h.creator },
            lib.keywords,
          )
        ) {
          return false
        }
        const fils =
          h.filaments?.length
            ? h.filaments
            : resolveFilaments({ title: h.title, tags: h.tags })
        if (!matchesFilamentFilter(fils, filament)) return false
        // Prefer models with a known viewer STL (curated) for Send-to-Printer
        return Boolean(h.stlUrl) || showPinshape
      })
    },
    [lib.hiddenIds, lib.keywords, filament, showPinshape],
  )

  const activePackModels = showNasa ? nasaModels : showSmithsonian ? siModels : []
  const packFiltered = useMemo(() => {
    if (!showPackSource) return [] as PackModel[]
    const q = debouncedQuery
    if (q && isBlockedContent({ query: q }, lib.keywords)) {
      return [] as PackModel[]
    }
    return filterPackModels({
      source: showNasa ? 'nasa' : 'smithsonian',
      category: packCategory === 'all' ? null : packCategory,
      query: debouncedQuery,
      filament,
      keywords: lib.keywords,
      hiddenIds: lib.hiddenIds,
      models: activePackModels,
    })
  }, [
    showPackSource,
    showNasa,
    activePackModels,
    packCategory,
    debouncedQuery,
    filament,
    lib.keywords,
    lib.hiddenIds,
  ])

  const packCategoryOptions = useMemo(() => {
    if (!showPackSource) return [] as string[]
    return packCategories(showNasa ? 'nasa' : 'smithsonian', activePackModels)
  }, [showPackSource, showNasa, activePackModels])

  // Probe Thingiverse config once (silent for kids when false)
  useEffect(() => {
    const ac = new AbortController()
    void searchThingiverse({ q: 'fidget', per_page: 1, signal: ac.signal })
      .then((res) => {
        if (!ac.signal.aborted) setTvConfigured(Boolean(res.configured))
      })
      .catch(() => {
        if (!ac.signal.aborted) setTvConfigured(false)
      })
    return () => ac.abort()
  }, [])

  // When Thingiverse isn't configured, snap off that source (keep kid UI clean)
  useEffect(() => {
    if (tvConfigured === false && source === 'thingiverse') {
      setSource('makerworld')
    }
  }, [tvConfigured, source])

  // MakerWorld / curated load
  useEffect(() => {
    if (category === 'offline') {
      setBlockedSearch(offlineFiltered.blocked)
      return
    }
    if (!showMakerWorld) return
    if (!curatedReady) {
      setMwLoading(true)
      return
    }

    const q = debouncedQuery
    if (q && isBlockedContent({ query: q }, lib.keywords)) {
      setBlockedSearch(true)
      setMwHits([])
      setMwTotal(0)
      setMwOffset(0)
      setMwLoading(false)
      return
    }

    const ac = new AbortController()
    setBlockedSearch(false)
    setMwLoading(true)

    const curatedPage = filterCurated({
      category: q ? undefined : category,
      query: q,
      filament,
      keywords: lib.keywords,
      hiddenIds: lib.hiddenIds,
      models: curatedAll,
    })

    void (async () => {
      try {
        const res = await searchMakerWorld({
          keyword: q || undefined,
          category: q ? undefined : category,
          filament,
          limit: PAGE_SIZE,
          offset: 0,
          signal: ac.signal,
        })
        if (ac.signal.aborted) return
        if (res.blockedQuery) {
          setBlockedSearch(true)
          setMwHits([])
          setMwTotal(0)
          setMwOffset(0)
          setUsingCurated(false)
          return
        }
        if (res.curatedFallback || res.hits.length === 0) {
          const page = curatedPage.slice(0, PAGE_SIZE)
          setMwHits(page)
          setMwTotal(curatedPage.length)
          setMwOffset(page.length)
          setUsingCurated(true)
          return
        }
        const live = filterHits(res.hits)
        // Prefer live + curated merge only for "all"/makerworld first page enrichment
        const merged =
          source === 'makerworld' ? live : mergeHits(live, curatedPage.slice(0, PAGE_SIZE))
        // For pagination clarity when using curated catalog primarily:
        if (live.length === 0) {
          const page = curatedPage.slice(0, PAGE_SIZE)
          setMwHits(page)
          setMwTotal(curatedPage.length)
          setMwOffset(page.length)
          setUsingCurated(true)
          return
        }
        setMwHits(dedupeHits(merged))
        setMwTotal(Math.max(res.total, curatedPage.length))
        setMwOffset(res.hits.length)
        setUsingCurated(false)
      } catch (err) {
        if (ac.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return
        const page = curatedPage.slice(0, PAGE_SIZE)
        setMwHits(page)
        setMwTotal(curatedPage.length)
        setMwOffset(page.length)
        setUsingCurated(true)
      } finally {
        if (!ac.signal.aborted) setMwLoading(false)
      }
    })()

    return () => ac.abort()
  }, [
    category,
    filament,
    debouncedQuery,
    lib.keywords,
    lib.hiddenIds,
    filterHits,
    offlineFiltered.blocked,
    curatedReady,
    curatedAll,
    showMakerWorld,
    source,
  ])

  // Thingiverse live search
  useEffect(() => {
    if (category === 'offline') return
    if (!showThingiverse || tvConfigured !== true) {
      if (source !== 'thingiverse') {
        setTvHits([])
        setTvTotal(0)
        setTvPage(1)
      }
      return
    }

    const q = debouncedQuery
    if (q && isBlockedContent({ query: q }, lib.keywords)) {
      setBlockedSearch(true)
      setTvHits([])
      setTvTotal(0)
      setTvPage(1)
      setTvLoading(false)
      return
    }

    const ac = new AbortController()
    setTvLoading(true)
    void (async () => {
      try {
        const res = await searchThingiverse({
          q: q || undefined,
          category: q ? undefined : thingiverseCategoryQuery(category),
          filament,
          page: 1,
          per_page: PAGE_SIZE,
          signal: ac.signal,
        })
        if (ac.signal.aborted) return
        setTvConfigured(Boolean(res.configured))
        if (!res.configured) {
          setTvHits([])
          setTvTotal(0)
          return
        }
        if (res.blockedQuery) {
          setBlockedSearch(true)
          setTvHits([])
          setTvTotal(0)
          return
        }
        setBlockedSearch(false)
        const hits = filterTvHits(res.hits)
        setTvHits(hits)
        setTvTotal(res.total || hits.length)
        setTvPage(1)
      } catch {
        if (!ac.signal.aborted) {
          setTvHits([])
          setTvTotal(0)
        }
      } finally {
        if (!ac.signal.aborted) setTvLoading(false)
      }
    })()
    return () => ac.abort()
  }, [
    category,
    filament,
    debouncedQuery,
    lib.keywords,
    showThingiverse,
    tvConfigured,
    filterTvHits,
    source,
  ])

  const loadMoreMw = useCallback(async () => {
    if (category === 'offline' || mwLoadingMore || !showMakerWorld) return
    setMwLoadingMore(true)
    const q = debouncedQuery
    const curatedFiltered = filterCurated({
      category: q ? undefined : category,
      query: q,
      filament,
      keywords: lib.keywords,
      hiddenIds: lib.hiddenIds,
      models: curatedAll,
    })
    try {
      if (usingCurated) {
        const next = curatedFiltered.slice(mwOffset, mwOffset + PAGE_SIZE)
        setMwHits((prev) => dedupeHits([...prev, ...next]))
        setMwOffset(mwOffset + next.length)
        setMwTotal(curatedFiltered.length)
        return
      }
      const res = await searchMakerWorld({
        keyword: q || undefined,
        category: q ? undefined : category,
        filament,
        limit: PAGE_SIZE,
        offset: mwOffset,
      })
      if (res.curatedFallback) {
        const next = curatedFiltered.slice(mwHits.length, mwHits.length + PAGE_SIZE)
        setMwHits((prev) => mergeHits(prev, next))
        setMwTotal(curatedFiltered.length)
        setMwOffset(mwHits.length + next.length)
        setUsingCurated(true)
        return
      }
      const live = filterHits(res.hits)
      setMwHits((prev) => dedupeHits(mergeHits([...prev, ...live], [])))
      setMwTotal(Math.max(res.total, curatedFiltered.length))
      setMwOffset(mwOffset + res.hits.length)
    } catch {
      const next = curatedFiltered.slice(mwHits.length, mwHits.length + PAGE_SIZE)
      setMwHits((prev) => mergeHits(prev, next))
      setMwTotal(curatedFiltered.length)
      setMwOffset(mwHits.length + next.length)
      setUsingCurated(true)
    } finally {
      setMwLoadingMore(false)
    }
  }, [
    category,
    filament,
    debouncedQuery,
    filterHits,
    lib.hiddenIds,
    lib.keywords,
    mwHits.length,
    mwLoadingMore,
    mwOffset,
    usingCurated,
    curatedAll,
    showMakerWorld,
  ])

  const loadMoreTv = useCallback(async () => {
    if (category === 'offline' || tvLoadingMore || tvConfigured !== true) return
    setTvLoadingMore(true)
    const q = debouncedQuery
    const nextPage = tvPage + 1
    try {
      const res = await searchThingiverse({
        q: q || undefined,
        category: q ? undefined : thingiverseCategoryQuery(category),
        filament,
        page: nextPage,
        per_page: PAGE_SIZE,
      })
      const hits = filterTvHits(res.hits)
      setTvHits((prev) => {
        const seen = new Set(prev.map((h) => h.id))
        return [...prev, ...hits.filter((h) => !seen.has(h.id))]
      })
      setTvTotal(res.total || tvTotal)
      setTvPage(nextPage)
    } catch {
      // keep existing
    } finally {
      setTvLoadingMore(false)
    }
  }, [
    category,
    filament,
    debouncedQuery,
    filterTvHits,
    tvConfigured,
    tvLoadingMore,
    tvPage,
    tvTotal,
  ])

  // Pinshape: curated-first browse + optional live search
  useEffect(() => {
    if (category === 'offline') return
    if (!showPinshape) {
      setPsHits([])
      setPsTotal(0)
      setPsPage(1)
      return
    }
    if (!psCuratedReady) {
      setPsLoading(true)
      return
    }

    const q = debouncedQuery
    if (q && isBlockedContent({ query: q }, lib.keywords)) {
      setBlockedSearch(true)
      setPsHits([])
      setPsTotal(0)
      setPsPage(1)
      setPsLoading(false)
      return
    }

    const curatedPage = filterCuratedPinshape({
      category: q ? undefined : category,
      query: q,
      filament,
      keywords: lib.keywords,
      hiddenIds: lib.hiddenIds,
      models: psCuratedAll,
    })

    const ac = new AbortController()
    setBlockedSearch(false)
    setPsLoading(true)

    void (async () => {
      try {
        // Instant curated first paint
        const first = curatedPage.slice(0, PAGE_SIZE)
        setPsHits(first)
        setPsTotal(curatedPage.length)
        setPsPage(1)
        setUsingPsCurated(true)

        const res = await searchPinshape({
          q: q || undefined,
          category: q ? undefined : pinshapeCategoryQuery(category),
          filament,
          page: 1,
          per_page: PAGE_SIZE,
          signal: ac.signal,
        })
        if (ac.signal.aborted) return
        if (res.blockedQuery) {
          setBlockedSearch(true)
          setPsHits([])
          setPsTotal(0)
          return
        }
        if (res.curatedFallback || !res.live || res.hits.length === 0) {
          return
        }
        const live = filterPsHits(res.hits).filter((h) => h.stlUrl)
        if (live.length === 0) return
        // Merge live over curated for first page
        const seen = new Set<number>()
        const merged: PsCatalogHit[] = []
        for (const h of [...live, ...first]) {
          if (seen.has(h.id)) continue
          seen.add(h.id)
          merged.push(h)
        }
        setPsHits(merged.slice(0, PAGE_SIZE))
        setPsTotal(Math.max(res.total, curatedPage.length))
        setUsingPsCurated(false)
      } catch {
        // curated already shown
      } finally {
        if (!ac.signal.aborted) setPsLoading(false)
      }
    })()

    return () => ac.abort()
  }, [
    category,
    filament,
    debouncedQuery,
    lib.keywords,
    lib.hiddenIds,
    showPinshape,
    psCuratedReady,
    psCuratedAll,
    filterPsHits,
  ])

  const loadMorePs = useCallback(async () => {
    if (category === 'offline' || psLoadingMore || !showPinshape) return
    setPsLoadingMore(true)
    const q = debouncedQuery
    const curatedFiltered = filterCuratedPinshape({
      category: q ? undefined : category,
      query: q,
      filament,
      keywords: lib.keywords,
      hiddenIds: lib.hiddenIds,
      models: psCuratedAll,
    })
    try {
      if (usingPsCurated) {
        const next = curatedFiltered.slice(psHits.length, psHits.length + PAGE_SIZE)
        setPsHits((prev) => {
          const seen = new Set(prev.map((h) => h.id))
          return [...prev, ...next.filter((h) => !seen.has(h.id))]
        })
        setPsTotal(curatedFiltered.length)
        return
      }
      const nextPage = psPage + 1
      const res = await searchPinshape({
        q: q || undefined,
        category: q ? undefined : pinshapeCategoryQuery(category),
        filament,
        page: nextPage,
        per_page: PAGE_SIZE,
      })
      if (res.curatedFallback || !res.live) {
        const next = curatedFiltered.slice(psHits.length, psHits.length + PAGE_SIZE)
        setPsHits((prev) => {
          const seen = new Set(prev.map((h) => h.id))
          return [...prev, ...next.filter((h) => !seen.has(h.id))]
        })
        setPsTotal(curatedFiltered.length)
        setUsingPsCurated(true)
        return
      }
      const hits = filterPsHits(res.hits)
      setPsHits((prev) => {
        const seen = new Set(prev.map((h) => h.id))
        return [...prev, ...hits.filter((h) => !seen.has(h.id))]
      })
      setPsTotal(Math.max(res.total, curatedFiltered.length))
      setPsPage(nextPage)
    } catch {
      const next = curatedFiltered.slice(psHits.length, psHits.length + PAGE_SIZE)
      setPsHits((prev) => {
        const seen = new Set(prev.map((h) => h.id))
        return [...prev, ...next.filter((h) => !seen.has(h.id))]
      })
      setPsTotal(curatedFiltered.length)
      setUsingPsCurated(true)
    } finally {
      setPsLoadingMore(false)
    }
  }, [
    category,
    filament,
    debouncedQuery,
    filterPsHits,
    lib.hiddenIds,
    lib.keywords,
    psHits.length,
    psLoadingMore,
    psPage,
    psCuratedAll,
    showPinshape,
    usingPsCurated,
  ])

  const hideMw = useCallback(
    async (id: number) => {
      await lib.setHidden(mwModelKey(id), true)
      setMwHits((prev) => prev.filter((h) => h.id !== id))
      if (selectedMw?.id === id) setSelectedMw(null)
    },
    [lib, selectedMw],
  )

  const hideTv = useCallback(
    async (id: number) => {
      await lib.setHidden(tvModelKey(id), true)
      setTvHits((prev) => prev.filter((h) => h.id !== id))
      if (selectedTv?.id === id) setSelectedTv(null)
    },
    [lib, selectedTv],
  )

  const hidePs = useCallback(
    async (id: number) => {
      await lib.setHidden(psModelKey(id), true)
      setPsHits((prev) => prev.filter((h) => h.id !== id))
      if (selectedPs?.id === id) setSelectedPs(null)
    },
    [lib, selectedPs],
  )

  const hidePack = useCallback(
    async (id: string) => {
      await lib.setHidden(packModelKey(id), true)
      if (selectedPack?.id === id) setSelectedPack(null)
    },
    [lib, selectedPack],
  )

  if (howToPrintOpen) {
    return <HowToPrint onClose={() => setHowToPrintOpen(false)} />
  }

  if (selectedLocal) {
    return <ModelDetail model={selectedLocal} onBack={() => setSelectedLocal(null)} />
  }

  if (selectedMw) {
    return (
      <MwModelDetail
        hit={selectedMw}
        onBack={() => setSelectedMw(null)}
        parentUnlocked={parentUnlocked}
        onHide={(id) => void hideMw(id)}
      />
    )
  }

  if (selectedTv) {
    return (
      <TvModelDetail
        hit={selectedTv}
        onBack={() => setSelectedTv(null)}
        parentUnlocked={parentUnlocked}
        onHide={(id) => void hideTv(id)}
      />
    )
  }

  if (selectedPs) {
    return (
      <PsModelDetail
        hit={selectedPs}
        onBack={() => setSelectedPs(null)}
        parentUnlocked={parentUnlocked}
        onHide={(id) => void hidePs(id)}
      />
    )
  }

  if (selectedPack) {
    return (
      <PackModelDetail
        model={selectedPack}
        onBack={() => setSelectedPack(null)}
        parentUnlocked={parentUnlocked}
        onHide={(id) => void hidePack(id)}
      />
    )
  }

  const showOffline = category === 'offline' && !showPackSource && !showPinshape
  const mwHasMore = !showOffline && showMakerWorld && mwOffset < mwTotal && mwHits.length > 0
  const tvHasMore =
    !showOffline && showThingiverse && tvConfigured === true && tvHits.length < tvTotal
  const psHasMore = !showOffline && showPinshape && psHits.length < psTotal

  const sourceOptions = CATALOG_SOURCES.filter((s) => {
    if (s.id === 'thingiverse') return tvConfigured === true || parentUnlocked
    return true
  })

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col bg-bambu-bg">
      <header className="sticky top-0 z-20 border-b border-bambu-line/50 bg-bambu-bg/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-[1.65rem] leading-none font-bold tracking-tight text-bambu-green">
              Kosher Bambu
            </p>
            <p className="mt-1 text-sm text-bambu-muted">Kid-safe prints for the A1 mini</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setHowToPrintOpen(true)}
              className="rounded-full bg-white px-3 py-2 text-xs font-bold text-bambu-green shadow-sm"
              aria-label="How to Print"
              title="How to Print"
            >
              How to Print
            </button>
            <button
              type="button"
              onClick={() => setPinGateOpen(true)}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-lg text-bambu-muted shadow-sm"
              aria-label="Parent Mode"
              title="Parent Mode"
            >
              🔒
            </button>
          </div>
        </div>

        <label className="mt-3 block">
          <span className="sr-only">Search models</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search kid-safe models"
            className="h-12 w-full rounded-2xl border border-bambu-line/80 bg-white px-4 text-[15px] text-bambu-ink outline-none placeholder:text-bambu-muted/70 focus:border-bambu-green"
          />
        </label>

        {showSourceSwitcher && (
          <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {sourceOptions.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSource(s.id)}
                className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                  source === s.id ? 'bg-bambu-green text-white' : 'bg-white text-bambu-muted'
                }`}
              >
                {s.label}
                {s.id === 'thingiverse' && tvConfigured !== true && parentUnlocked ? ' · off' : ''}
              </button>
            ))}
          </div>
        )}

        {showPackSource ? (
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <button
              type="button"
              onClick={() => setPackCategory('all')}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                packCategory === 'all' ? 'bg-bambu-ink text-white' : 'bg-white text-bambu-muted'
              }`}
            >
              All
            </button>
            {packCategoryOptions.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setPackCategory(c)}
                className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                  packCategory === c ? 'bg-bambu-ink text-white' : 'bg-white text-bambu-muted'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {BROWSE_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                  category === c.id ? 'bg-bambu-ink text-white' : 'bg-white text-bambu-muted'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        )}

        <div
          className="mt-2 flex gap-1 overflow-x-auto pb-0.5 scrollbar-none"
          role="group"
          aria-label="Filament filter"
        >
          {FILAMENT_FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilament(f)}
              className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold tracking-wide ${
                filament === f
                  ? 'bg-bambu-green/15 text-bambu-green ring-1 ring-bambu-green/40'
                  : 'bg-white text-bambu-muted'
              }`}
            >
              {f === 'All' ? 'All filament' : f}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {showOffline ? (
          !lib.ready ? (
            <p className="py-16 text-center text-sm text-bambu-muted">Loading library…</p>
          ) : offlineFiltered.models.length === 0 ? (
            <EmptyState blocked={blockedSearch || queryBlocked} />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {offlineFiltered.models.map((m) => (
                <ModelCard key={m.id} model={m} onOpen={setSelectedLocal} />
              ))}
            </div>
          )
        ) : showPackSource ? (
          !packsReady ? (
            <p className="py-16 text-center text-sm text-bambu-muted">
              Loading {showNasa ? 'NASA' : 'Smithsonian'} pack…
            </p>
          ) : packFiltered.length === 0 ? (
            <EmptyState blocked={queryBlocked} />
          ) : (
            <>
              <p className="mb-3 text-center text-[11px] font-semibold text-bambu-muted">
                {showNasa
                  ? 'NASA 3D Resources (Public Domain)'
                  : 'Smithsonian Open Access (CC0)'}
                {' · '}
                {packFiltered.length} models
              </p>
              <div className="grid grid-cols-2 gap-3">
                {packFiltered.map((m) => (
                  <PackModelCard
                    key={m.id}
                    model={m}
                    onOpen={setSelectedPack}
                    parentUnlocked={parentUnlocked}
                    onHide={(model) => void hidePack(model.id)}
                  />
                ))}
              </div>
            </>
          )
        ) : source === 'thingiverse' && tvConfigured !== true && parentUnlocked ? (
          <div className="rounded-2xl bg-white px-4 py-10 text-center text-sm text-bambu-muted">
            Thingiverse live search is off. Add <code className="text-xs">THINGIVERSE_API_TOKEN</code>{' '}
            in Vercel (see Parent Mode → Live Sources).
          </div>
        ) : source === 'thingiverse' ? (
          tvLoading && tvHits.length === 0 ? (
            <p className="py-16 text-center text-sm text-bambu-muted">Loading Thingiverse…</p>
          ) : tvHits.length === 0 ? (
            <EmptyState blocked={blockedSearch || queryBlocked} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                {tvHits.map((h) => (
                  <TvModelCard
                    key={`tv-${h.id}`}
                    hit={h}
                    onOpen={setSelectedTv}
                    parentUnlocked={parentUnlocked}
                    onHide={(hit) => void hideTv(hit.id)}
                  />
                ))}
              </div>
              {tvHasMore && (
                <button
                  type="button"
                  disabled={tvLoadingMore}
                  onClick={() => void loadMoreTv()}
                  className="mt-5 flex h-12 w-full items-center justify-center rounded-2xl bg-white text-sm font-bold text-bambu-ink shadow-sm disabled:opacity-60"
                >
                  {tvLoadingMore ? 'Loading…' : 'Load More'}
                </button>
              )}
            </>
          )
        ) : source === 'pinshape' ? (
          (psLoading || !psCuratedReady) && psHits.length === 0 ? (
            <p className="py-16 text-center text-sm text-bambu-muted">Loading Pinshape…</p>
          ) : psHits.length === 0 ? (
            <EmptyState blocked={blockedSearch || queryBlocked} />
          ) : (
            <>
              <p className="mb-3 text-center text-[11px] font-semibold text-bambu-muted">
                Pinshape · free kid-safe STLs
                {' · '}
                {psTotal.toLocaleString()} models
                {usingPsCurated ? ' · curated' : ' · live'}
              </p>
              <div className="grid grid-cols-2 gap-3">
                {psHits.map((h) => (
                  <PsModelCard
                    key={`ps-${h.id}`}
                    hit={h}
                    onOpen={setSelectedPs}
                    parentUnlocked={parentUnlocked}
                    onHide={(hit) => void hidePs(hit.id)}
                  />
                ))}
              </div>
              {psHasMore && (
                <button
                  type="button"
                  disabled={psLoadingMore}
                  onClick={() => void loadMorePs()}
                  className="mt-5 flex h-12 w-full items-center justify-center rounded-2xl bg-white text-sm font-bold text-bambu-ink shadow-sm disabled:opacity-60"
                >
                  {psLoadingMore ? 'Loading…' : 'Load More'}
                </button>
              )}
            </>
          )
        ) : (mwLoading || !curatedReady) && mwHits.length === 0 ? (
          <p className="py-16 text-center text-sm text-bambu-muted">Loading catalog…</p>
        ) : mwHits.length === 0 && !(source === 'all' && tvHits.length > 0) ? (
          <EmptyState blocked={blockedSearch || queryBlocked} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {mwHits.map((h) => (
                <MwModelCard
                  key={`mw-${h.id}`}
                  hit={h}
                  onOpen={setSelectedMw}
                  parentUnlocked={parentUnlocked}
                  onHide={(hit) => void hideMw(hit.id)}
                />
              ))}
              {source === 'all' &&
                tvConfigured === true &&
                tvHits.map((h) => (
                  <TvModelCard
                    key={`tv-${h.id}`}
                    hit={h}
                    onOpen={setSelectedTv}
                    parentUnlocked={parentUnlocked}
                    onHide={(hit) => void hideTv(hit.id)}
                  />
                ))}
            </div>
            {(mwHasMore || (source === 'all' && tvHasMore)) && (
              <button
                type="button"
                disabled={mwLoadingMore || tvLoadingMore}
                onClick={() => {
                  if (mwHasMore) void loadMoreMw()
                  if (source === 'all' && tvHasMore) void loadMoreTv()
                }}
                className="mt-5 flex h-12 w-full items-center justify-center rounded-2xl bg-white text-sm font-bold text-bambu-ink shadow-sm disabled:opacity-60"
              >
                {mwLoadingMore || tvLoadingMore ? 'Loading…' : 'Load More'}
              </button>
            )}
          </>
        )}
      </main>

      {pinGateOpen && !parentOpen && (
        <ParentPinGate
          pinRecord={pinRecord}
          onCancel={() => setPinGateOpen(false)}
          onUnlocked={(record) => {
            setPinRecord(record)
            setPinGateOpen(false)
            setParentUnlocked(true)
            setParentOpen(true)
          }}
        />
      )}

      {parentOpen && pinRecord && (
        <ParentMode
          models={lib.allModels}
          keywords={lib.keywords}
          pinRecord={pinRecord}
          onClose={() => setParentOpen(false)}
          onLock={() => {
            setParentOpen(false)
            setParentUnlocked(false)
          }}
          onPinChanged={setPinRecord}
          setHidden={lib.setHidden}
          updateModelMeta={lib.updateModelMeta}
          addCustomModel={lib.addCustomModel}
          removeCustomModel={lib.removeCustomModel}
          saveKeywords={lib.saveKeywords}
          resetKeywords={lib.resetKeywords}
          hiddenMwIds={lib.hiddenIds.filter(
            (id) =>
              id.startsWith('mw-') ||
              id.startsWith('tv-') ||
              id.startsWith('ps-') ||
              id.startsWith('nasa-') ||
              id.startsWith('si-'),
          )}
          unhideMw={(id) => void lib.setHidden(id, false)}
          curatedCount={
            curatedAll.length + psCuratedAll.length + nasaModels.length + siModels.length
          }
        />
      )}
    </div>
  )
}

function EmptyState({ blocked }: { blocked: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-white text-2xl shadow-sm">
        ⌕
      </div>
      <h2 className="text-lg font-bold text-bambu-ink">No models found</h2>
      <p className="mt-2 max-w-xs text-sm text-bambu-muted">
        {blocked
          ? 'Try a different search for something fun to print.'
          : 'Try another category or clear your search.'}
      </p>
    </div>
  )
}
