import { useEffect, useMemo, useState } from 'react'
import { useLibrary } from './hooks/useLibrary'
import { isBlockedContent } from './lib/keywordFilter'
import * as db from './lib/db'
import type { ModelRecord, ParentPinRecord } from './types'
import { ModelCard } from './components/ModelCard'
import { ModelDetail } from './components/ModelDetail'
import { ParentPinGate } from './components/ParentPinGate'
import { ParentMode } from './components/ParentMode'

const CATEGORY_FILTERS = [
  'All',
  'Toys & Fidgets',
  'Desk & Organizers',
  'Puzzles & Games',
  'Miniatures & Vehicles',
  'Clips & Holders',
  'Custom',
] as const

export default function App() {
  const lib = useLibrary()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<(typeof CATEGORY_FILTERS)[number]>('All')
  const [selected, setSelected] = useState<ModelRecord | null>(null)
  const [pinRecord, setPinRecord] = useState<ParentPinRecord | null>(null)
  const [pinGateOpen, setPinGateOpen] = useState(false)
  const [parentOpen, setParentOpen] = useState(false)
  const [blockedSearch, setBlockedSearch] = useState(false)

  useEffect(() => {
    void db.getPinRecord().then(setPinRecord)
  }, [])

  const filtered = useMemo(() => {
    const q = query.trim()
    if (q && isBlockedContent({ query: q }, lib.keywords)) {
      return { models: [] as ModelRecord[], blocked: true }
    }
    let list = lib.kidVisibleModels
    if (category !== 'All') {
      list = list.filter((m) => m.category === category)
    }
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
  }, [lib.kidVisibleModels, lib.keywords, query, category])

  useEffect(() => {
    setBlockedSearch(filtered.blocked)
  }, [filtered.blocked])

  if (selected) {
    return <ModelDetail model={selected} onBack={() => setSelected(null)} />
  }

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
            placeholder="Search models"
            className="h-12 w-full rounded-2xl border border-bambu-line/80 bg-white px-4 text-[15px] text-bambu-ink outline-none placeholder:text-bambu-muted/70 focus:border-bambu-green"
          />
        </label>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {CATEGORY_FILTERS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-semibold ${
                category === c
                  ? 'bg-bambu-ink text-white'
                  : 'bg-white text-bambu-muted'
              }`}
            >
              {c}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {!lib.ready ? (
          <p className="py-16 text-center text-sm text-bambu-muted">Loading library…</p>
        ) : filtered.models.length === 0 ? (
          <EmptyState blocked={blockedSearch} />
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filtered.models.map((m) => (
              <ModelCard key={m.id} model={m} onOpen={setSelected} />
            ))}
          </div>
        )}
      </main>

      {pinGateOpen && !parentOpen && (
        <ParentPinGate
          pinRecord={pinRecord}
          onCancel={() => setPinGateOpen(false)}
          onUnlocked={(record) => {
            setPinRecord(record)
            setPinGateOpen(false)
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
          onPinChanged={setPinRecord}
          setHidden={lib.setHidden}
          updateModelMeta={lib.updateModelMeta}
          addCustomModel={lib.addCustomModel}
          removeCustomModel={lib.removeCustomModel}
          saveKeywords={lib.saveKeywords}
          resetKeywords={lib.resetKeywords}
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
