import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLibrary } from './hooks/useLibrary'
import { isBlockedContent } from './lib/keywordFilter'
import * as db from './lib/db'
import type { ModelRecord, ParentPinRecord } from './types'
import {
  BROWSE_CATEGORIES,
  mwModelKey,
  searchMakerWorld,
  type BrowseCategoryId,
  type MwCatalogHit,
} from './lib/makerworldClient'
import { filterCurated, mergeHits } from './lib/curatedMakerworld'
import { ModelCard } from './components/ModelCard'
import { ModelDetail } from './components/ModelDetail'
import { MwModelCard } from './components/MwModelCard'
import { MwModelDetail } from './components/MwModelDetail'
import { ParentPinGate } from './components/ParentPinGate'
import { ParentMode } from './components/ParentMode'

const PAGE_SIZE = 24

export default function App() {
  const lib = useLibrary()
  const [query, setQuery] = useState('')
  const [debouncedQuery, setDebouncedQuery] = useState('')
  const [category, setCategory] = useState<BrowseCategoryId>('popular')
  const [selectedLocal, setSelectedLocal] = useState<ModelRecord | null>(null)
  const [selectedMw, setSelectedMw] = useState<MwCatalogHit | null>(null)
  const [pinRecord, setPinRecord] = useState<ParentPinRecord | null>(null)
  const [pinGateOpen, setPinGateOpen] = useState(false)
  const [parentOpen, setParentOpen] = useState(false)
  /** Stays true after PIN until Parent Mode is locked — enables Hide on live cards. */
  const [parentUnlocked, setParentUnlocked] = useState(false)
  const [blockedSearch, setBlockedSearch] = useState(false)

  const [mwHits, setMwHits] = useState<MwCatalogHit[]>([])
  const [mwTotal, setMwTotal] = useState(0)
  const [mwOffset, setMwOffset] = useState(0)
  const [mwLoading, setMwLoading] = useState(false)
  const [mwLoadingMore, setMwLoadingMore] = useState(false)
  const [usingCurated, setUsingCurated] = useState(false)

  useEffect(() => {
    void db.getPinRecord().then(setPinRecord)
  }, [])

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim()), 320)
    return () => window.clearTimeout(t)
  }, [query])

  const offlineFiltered = useMemo(() => {
    const q = debouncedQuery
    if (q && isBlockedContent({ query: q }, lib.keywords)) {
      return { models: [] as ModelRecord[], blocked: true }
    }
    let list = lib.kidVisibleModels
    if (q) {
      const n = q.toLowerCase()
      list = list.filter(
        (m) =>
          m.title.toLowerCase().includes(n) ||
          m.description.toLowerCase().includes(n) ||
          m.tags.some((t) => t.toLowerCase().includes(n)) ||
          m.category.toLowerCase().includes(n),
      )
    }
    return { models: list, blocked: false }
  }, [lib.kidVisibleModels, lib.keywords, debouncedQuery])

  const filterHits = useCallback(
    (hits: MwCatalogHit[]) => {
      const hidden = new Set(lib.hiddenIds)
      return hits.filter((h) => {
        if (hidden.has(mwModelKey(h.id))) return false
        if (
          isBlockedContent(
            {
              title: h.title,
              tags: h.tags,
              query: h.creator,
            },
            lib.keywords,
          )
        ) {
          return false
        }
        return true
      })
    },
    [lib.hiddenIds, lib.keywords],
  )

  // Initial / category / search load (abort in-flight on change)
  useEffect(() => {
    if (category === 'offline') {
      setBlockedSearch(offlineFiltered.blocked)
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
      keywords: lib.keywords,
      hiddenIds: lib.hiddenIds,
    })

    void (async () => {
      try {
        const res = await searchMakerWorld({
          keyword: q || undefined,
          category: q ? undefined : category,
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
        const live = filterHits(res.hits)
        const merged = mergeHits(live, curatedPage)
        setMwHits(merged)
        setMwTotal(Math.max(res.total, merged.length))
        setMwOffset(res.hits.length)
        setUsingCurated(false)
      } catch (err) {
        if (ac.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return
        // Live MakerWorld blocked/offline — curated catalog with zero error banner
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
    debouncedQuery,
    lib.keywords,
    lib.hiddenIds,
    filterHits,
    offlineFiltered.blocked,
  ])

  const loadMore = useCallback(async () => {
    if (category === 'offline' || mwLoadingMore) return
    setMwLoadingMore(true)
    const q = debouncedQuery
    const curatedAll = filterCurated({
      category: q ? undefined : category,
      query: q,
      keywords: lib.keywords,
      hiddenIds: lib.hiddenIds,
    })
    try {
      if (usingCurated) {
        const next = curatedAll.slice(mwOffset, mwOffset + PAGE_SIZE)
        setMwHits((prev) => [...prev, ...next])
        setMwOffset(mwOffset + next.length)
        setMwTotal(curatedAll.length)
        return
      }
      const res = await searchMakerWorld({
        keyword: q || undefined,
        category: q ? undefined : category,
        limit: PAGE_SIZE,
        offset: mwOffset,
      })
      const live = filterHits(res.hits)
      setMwHits((prev) => mergeHits([...prev, ...live], curatedAll))
      setMwTotal(Math.max(res.total, curatedAll.length))
      setMwOffset(mwOffset + res.hits.length)
    } catch {
      const next = curatedAll.slice(mwHits.length, mwHits.length + PAGE_SIZE)
      setMwHits((prev) => mergeHits(prev, next))
      setMwTotal(curatedAll.length)
      setMwOffset(mwHits.length + next.length)
      setUsingCurated(true)
    } finally {
      setMwLoadingMore(false)
    }
  }, [
    category,
    debouncedQuery,
    filterHits,
    lib.hiddenIds,
    lib.keywords,
    mwHits.length,
    mwLoadingMore,
    mwOffset,
    usingCurated,
  ])

  const hideMw = useCallback(
    async (id: number) => {
      await lib.setHidden(mwModelKey(id), true)
      setMwHits((prev) => prev.filter((h) => h.id !== id))
      if (selectedMw?.id === id) setSelectedMw(null)
    },
    [lib, selectedMw],
  )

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

  const showOffline = category === 'offline'
  const hasMore = !showOffline && mwOffset < mwTotal && mwHits.length > 0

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

        <label className="mt-3 block">
          <span className="sr-only">Search models</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search kid-safe models"
            className="h-12 w-full rounded-2xl border border-bambu-line/80 bg-white px-4 text-[15px] text-bambu-ink outline-none placeholder:text-bambu-muted/70 focus:border-bambu-green"
          />
        </label>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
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
      </header>

      <main className="flex-1 px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {showOffline ? (
          !lib.ready ? (
            <p className="py-16 text-center text-sm text-bambu-muted">Loading library…</p>
          ) : offlineFiltered.models.length === 0 ? (
            <EmptyState blocked={blockedSearch} />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {offlineFiltered.models.map((m) => (
                <ModelCard key={m.id} model={m} onOpen={setSelectedLocal} />
              ))}
            </div>
          )
        ) : mwLoading && mwHits.length === 0 ? (
          <p className="py-16 text-center text-sm text-bambu-muted">Loading MakerWorld…</p>
        ) : mwHits.length === 0 ? (
          <EmptyState blocked={blockedSearch} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              {mwHits.map((h) => (
                <MwModelCard
                  key={h.id}
                  hit={h}
                  onOpen={setSelectedMw}
                  parentUnlocked={parentUnlocked}
                  onHide={(hit) => void hideMw(hit.id)}
                />
              ))}
            </div>
            {hasMore && (
              <button
                type="button"
                disabled={mwLoadingMore}
                onClick={() => void loadMore()}
                className="mt-5 flex h-12 w-full items-center justify-center rounded-2xl bg-white text-sm font-bold text-bambu-ink shadow-sm disabled:opacity-60"
              >
                {mwLoadingMore ? 'Loading…' : 'Load More'}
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
          hiddenMwIds={lib.hiddenIds.filter((id) => id.startsWith('mw-'))}
          unhideMw={(id) => void lib.setHidden(id, false)}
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
