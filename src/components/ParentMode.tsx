import { useEffect, useMemo, useState } from 'react'
import type { ModelRecord, ParentPinRecord } from '../types'
import { CATEGORIES } from '../types'
import { findBlockedKeyword, isBlockedContent } from '../lib/keywordFilter'
import { parseStlBounds } from '../lib/stlBounds'
import { parse3mfBounds } from '../lib/parse3mf'
import { createPinRecord, isValidPinFormat, verifyPin } from '../lib/pin'
import * as db from '../lib/db'
import { BedFitBadge } from './BedFitBadge'
import { HowToPrint } from './HowToPrint'

type Tab = 'library' | 'upload' | 'keywords' | 'printer' | 'pin' | 'hidden' | 'sources'

interface Props {
  models: ModelRecord[]
  keywords: string[]
  pinRecord: ParentPinRecord
  onClose: () => void
  onLock: () => void
  onPinChanged: (record: ParentPinRecord) => void
  setHidden: (id: string, hidden: boolean) => Promise<void>
  updateModelMeta: (id: string, patch: Partial<ModelRecord>) => Promise<void>
  addCustomModel: (model: ModelRecord, file: Blob, fileName: string) => Promise<void>
  removeCustomModel: (id: string) => Promise<void>
  saveKeywords: (next: string[]) => Promise<void>
  resetKeywords: () => Promise<void>
  hiddenMwIds: string[]
  unhideMw: (id: string) => void
  curatedCount?: number
}

export function ParentMode(props: Props) {
  const [tab, setTab] = useState<Tab>('library')

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-bambu-bg">
      <header className="flex items-center gap-3 border-b border-bambu-line/60 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={props.onClose}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-bambu-ink shadow-sm"
          aria-label="Done — keep unlocked to hide models"
          title="Done"
        >
          ✕
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="text-lg font-bold text-bambu-ink">Parent Mode</h1>
          <p className="text-xs text-bambu-muted">On-device only · nothing leaves this iPhone</p>
        </div>
        <button
          type="button"
          onClick={props.onLock}
          className="rounded-full bg-bambu-ink px-3 py-2 text-xs font-bold text-white"
        >
          Lock
        </button>
      </header>

      <nav className="flex gap-1 overflow-x-auto border-b border-bambu-line/40 px-3 py-2 scrollbar-none">
        {(
          [
            ['library', 'Library'],
            ['hidden', 'Hidden'],
            ['upload', 'Upload'],
            ['keywords', 'Keywords'],
            ['sources', 'Live Sources'],
            ['printer', 'How to Print'],
            ['pin', 'PIN'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold ${
              tab === id ? 'bg-bambu-green text-white' : 'bg-white text-bambu-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="flex-1 overflow-y-auto px-4 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        {tab === 'library' && <LibraryTab {...props} />}
        {tab === 'hidden' && <HiddenMwTab {...props} />}
        {tab === 'upload' && <UploadTab {...props} />}
        {tab === 'keywords' && <KeywordsTab {...props} />}
        {tab === 'sources' && <LiveSourcesTab curatedCount={props.curatedCount ?? 0} />}
        {tab === 'printer' && <HowToPrint embedded />}
        {tab === 'pin' && (
          <ChangePinTab pinRecord={props.pinRecord} onPinChanged={props.onPinChanged} />
        )}
      </div>
    </div>
  )
}

function LiveSourcesTab({ curatedCount }: { curatedCount: number }) {
  const [status, setStatus] = useState<{
    thingiverseConfigured?: boolean
    makerworldProxyConfigured?: boolean
    thingiverseTokenSet?: boolean
    makerworldProxyUrlSet?: boolean
    makerworldProxySecretSet?: boolean
  } | null>(null)

  useEffect(() => {
    void fetch('/api/sources/status')
      .then((r) => r.json())
      .then((j) => setStatus(j as typeof status))
      .catch(() => setStatus({}))
  }, [])

  const tvOn = Boolean(status?.thingiverseConfigured ?? status?.thingiverseTokenSet)
  const mwProxyOn = Boolean(status?.makerworldProxyConfigured ?? status?.makerworldProxyUrlSet)

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-base font-bold text-bambu-ink">Live Sources Status</h2>
      <p className="text-sm text-bambu-muted">
        These are Vercel environment variables. Kids never see broken tabs — Thingiverse only appears
        in the catalog when the token is set.
      </p>

      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold text-bambu-ink">Thingiverse</p>
          <StatusPill on={tvOn} />
        </div>
        <p className="mt-1 text-sm text-bambu-muted">
          Env: <code className="text-xs">THINGIVERSE_API_TOKEN</code>
        </p>
        <p className="mt-2 text-xs leading-relaxed text-bambu-muted">
          Create a token at thingiverse.com → Apps / Developer, then add it in Vercel → Settings →
          Environment Variables and redeploy.
        </p>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold text-bambu-ink">Live MakerWorld Proxy</p>
          <StatusPill on={mwProxyOn} />
        </div>
        <p className="mt-1 text-sm text-bambu-muted">
          Env: <code className="text-xs">MAKERWORLD_PROXY_URL</code>
          {status?.makerworldProxySecretSet ? ' + PROXY_SECRET' : ''}
        </p>
        <p className="mt-2 text-xs leading-relaxed text-bambu-muted">
          Paste <code className="text-xs">cloudflare-worker/worker.js</code> into a Cloudflare Worker,
          then set the Worker URL here. If unset or blocked, the app uses the curated offline catalog.
        </p>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold text-bambu-ink">Pinshape</p>
          <StatusPill on={true} />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-bambu-muted">
          Curated free STLs from pinshape.com (no API token). Live HTML search is attempted via{' '}
          <code className="text-xs">/api/pinshape/search</code>; Cloudflare often blocks datacenter
          IPs, so the curated pack is the reliable browse path. Viewer STLs use{' '}
          <code className="text-xs">pinshape.com/stl/file/&lt;id&gt;</code> (CORS *) for iPhone
          preview and Share Sheet.
        </p>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <p className="font-bold text-bambu-ink">Curated catalogs</p>
        <p className="mt-1 text-sm text-bambu-muted">
          {curatedCount > 0
            ? `${curatedCount.toLocaleString()} kid-safe MakerWorld models (+ NASA, Smithsonian, Pinshape packs)`
            : 'Catalog still loading…'}
        </p>
      </div>
    </div>
  )
}

function StatusPill({ on }: { on: boolean }) {
  return (
    <span
      className={`rounded-full px-3 py-1 text-xs font-bold ${
        on ? 'bg-bambu-green/15 text-bambu-green' : 'bg-amber-100 text-amber-800'
      }`}
    >
      {on ? 'Active' : 'Not configured'}
    </span>
  )
}

function HiddenMwTab({ hiddenMwIds, unhideMw }: Props) {
  if (hiddenMwIds.length === 0) {
    return (
      <div className="rounded-2xl bg-white px-4 py-8 text-center text-sm text-bambu-muted">
        No hidden catalog models. While unlocked, tap <strong>Hide</strong> on any live card.
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2">
      <p className="mb-1 text-sm text-bambu-muted">
        Hidden MakerWorld / Thingiverse models stay out of the kid catalog on this device.
      </p>
      {hiddenMwIds.map((id) => (
        <div
          key={id}
          className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3"
        >
          <span className="font-mono text-sm text-bambu-ink">{id}</span>
          <button
            type="button"
            onClick={() => unhideMw(id)}
            className="rounded-full bg-bambu-green/15 px-3 py-1.5 text-xs font-bold text-bambu-green"
          >
            Unhide
          </button>
        </div>
      ))}
    </div>
  )
}

function LibraryTab({
  models,
  setHidden,
  updateModelMeta,
  removeCustomModel,
  keywords,
}: Props) {
  const [editing, setEditing] = useState<ModelRecord | null>(null)
  const [kwError, setKwError] = useState<string | null>(null)

  async function saveEdit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!editing) return
    const fd = new FormData(e.currentTarget)
    const filaments = fd.getAll('filaments').map(String).filter(Boolean)
    const filament = filaments[0] || String(fd.get('filament') || 'PLA').trim() || 'PLA'
    const patch = {
      title: String(fd.get('title') || '').trim(),
      category: String(fd.get('category') || '').trim(),
      description: String(fd.get('description') || '').trim(),
      filament,
      filaments: filaments.length ? filaments : [filament],
      tags: String(fd.get('tags') || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    }
    if (
      isBlockedContent(
        {
          title: patch.title,
          description: patch.description,
          tags: patch.tags,
          category: patch.category,
          filename: editing.filename,
        },
        keywords,
      )
    ) {
      setKwError('That text includes a blocked word. Please choose kid-safe wording.')
      return
    }
    setKwError(null)
    await updateModelMeta(editing.id, patch)
    setEditing(null)
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-bambu-muted">
        Hide models from the kid view, edit details, or delete custom uploads.
      </p>
      {models.map((m) => (
        <div key={m.id} className="rounded-2xl bg-white p-3 shadow-sm">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-bold text-bambu-ink">{m.title}</p>
              <p className="text-xs text-bambu-muted">
                {m.category} · {m.source}
                {m.hidden ? ' · hidden' : ''}
              </p>
              <div className="mt-1">
                <BedFitBadge dimensions={m.dimensions} />
              </div>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-full bg-bambu-bg px-3 py-2 text-xs font-semibold"
              onClick={() => void setHidden(m.id, !m.hidden)}
            >
              {m.hidden ? 'Show' : 'Hide'}
            </button>
            <button
              type="button"
              className="rounded-full bg-bambu-bg px-3 py-2 text-xs font-semibold"
              onClick={() => {
                setKwError(null)
                setEditing(m)
              }}
            >
              Edit
            </button>
            {m.source === 'custom' && (
              <button
                type="button"
                className="rounded-full bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800"
                onClick={() => {
                  if (confirm(`Delete “${m.title}” from this device?`)) {
                    void removeCustomModel(m.id)
                  }
                }}
              >
                Delete
              </button>
            )}
          </div>
        </div>
      ))}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={(e) => void saveEdit(e)}
            className="max-h-[85vh] w-full overflow-y-auto rounded-3xl bg-white p-4"
          >
            <h3 className="text-lg font-bold">Edit model</h3>
            <Field name="title" label="Title" defaultValue={editing.title} />
            <label className="mt-3 block text-xs font-semibold uppercase text-bambu-muted">
              Category
              <select
                name="category"
                defaultValue={editing.category}
                className="mt-1 h-11 w-full rounded-xl border border-bambu-line bg-bambu-bg px-3"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="mt-3 block text-xs font-semibold uppercase text-bambu-muted">
              Description
              <textarea
                name="description"
                defaultValue={editing.description}
                rows={3}
                className="mt-1 w-full rounded-xl border border-bambu-line bg-bambu-bg px-3 py-2"
              />
            </label>
            <fieldset className="mt-3">
              <legend className="text-xs font-semibold uppercase text-bambu-muted">
                Recommended filament
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(['PLA', 'PETG', 'TPU'] as const).map((f) => {
                  const selected = new Set(
                    editing.filaments?.length
                      ? editing.filaments
                      : [editing.filament || 'PLA'],
                  )
                  return (
                    <label
                      key={f}
                      className="flex items-center gap-1.5 rounded-full bg-bambu-bg px-3 py-2 text-sm font-semibold text-bambu-ink"
                    >
                      <input
                        type="checkbox"
                        name="filaments"
                        value={f}
                        defaultChecked={selected.has(f)}
                      />
                      {f}
                    </label>
                  )
                })}
              </div>
            </fieldset>
            <Field
              name="tags"
              label="Tags (comma-separated)"
              defaultValue={editing.tags.join(', ')}
            />
            {kwError && <p className="mt-2 text-sm text-amber-700">{kwError}</p>}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                className="h-12 flex-1 rounded-xl bg-bambu-bg font-semibold"
                onClick={() => setEditing(null)}
              >
                Cancel
              </button>
              <button type="submit" className="h-12 flex-1 rounded-xl bg-bambu-green font-bold text-white">
                Save
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function UploadTab({ addCustomModel, keywords }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [dims, setDims] = useState({ width: 0, depth: 0, height: 0 })
  const [manualDims, setManualDims] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  async function onFile(f: File | null) {
    setError(null)
    setOkMsg(null)
    setFile(f)
    setManualDims(false)
    if (!f) return
    const lower = f.name.toLowerCase()
    const buf = await f.arrayBuffer()
    try {
      if (lower.endsWith('.stl')) {
        const r = parseStlBounds(buf)
        setDims(r.dimensions)
      } else if (lower.endsWith('.3mf')) {
        const r = await parse3mfBounds(buf)
        if (r) setDims(r)
        else {
          setManualDims(true)
          setDims({ width: 50, depth: 50, height: 20 })
          setError('Could not read 3MF size automatically — enter dimensions below.')
        }
      } else {
        setError('Please choose a .stl or .3mf file.')
        setFile(null)
      }
    } catch {
      setError('Could not parse that file.')
      setFile(null)
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!file) {
      setError('Choose a file first.')
      return
    }
    const fd = new FormData(e.currentTarget)
    const title = String(fd.get('title') || '').trim()
    const category = String(fd.get('category') || 'Custom').trim()
    const description = String(fd.get('description') || '').trim()
    const filaments = fd.getAll('filaments').map(String).filter(Boolean)
    const filament = filaments[0] || 'PLA'
    const tags = String(fd.get('tags') || '')
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
    const width = Number(fd.get('width') || dims.width)
    const depth = Number(fd.get('depth') || dims.depth)
    const height = Number(fd.get('height') || dims.height)

    const hit = findBlockedKeyword(
      [title, description, category, file.name, ...tags],
      keywords,
    )
    if (hit) {
      setError('That name or description includes a blocked word. Please choose kid-safe wording.')
      return
    }

    const lower = file.name.toLowerCase()
    const fileType = lower.endsWith('.3mf') ? '3mf' : 'stl'
    const id = `custom-${crypto.randomUUID()}`
    const model: ModelRecord = {
      id,
      filename: file.name,
      title: title || file.name.replace(/\.(stl|3mf)$/i, ''),
      category,
      description: description || 'Custom model added in Parent Mode.',
      tags,
      filament,
      filaments: filaments.length ? filaments : ['PLA', 'PETG'],
      dimensions: { width, depth, height },
      printTime: '~estimate after slicing',
      filamentWeight: '~see slicer',
      filePath: `idb://${id}`,
      fileType,
      source: 'custom',
    }

    setBusy(true)
    try {
      await addCustomModel(model, file, file.name)
      setOkMsg(`Saved “${model.title}” on this device.`)
      setFile(null)
      e.currentTarget.reset()
    } catch {
      setError('Could not save the file.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-3">
      <p className="text-sm text-bambu-muted">
        Upload a kid-safe .stl or .3mf from the Files app. Files stay in IndexedDB on this device.
      </p>
      <label className="flex h-28 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-bambu-green/40 bg-white text-sm font-semibold text-bambu-ink">
        <span>{file ? file.name : 'Tap to choose .stl or .3mf'}</span>
        <input
          type="file"
          accept=".stl,.3mf,model/stl,model/3mf,application/sla"
          className="hidden"
          onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
        />
      </label>
      {file && (
        <div key={file.name + dims.width + dims.depth + dims.height} className="flex flex-col gap-3">
          <Field name="title" label="Title" defaultValue={file.name.replace(/\.(stl|3mf)$/i, '')} />
          <label className="block text-xs font-semibold uppercase text-bambu-muted">
            Category
            <select
              name="category"
              defaultValue="Custom"
              className="mt-1 h-11 w-full rounded-xl border border-bambu-line bg-white px-3"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs font-semibold uppercase text-bambu-muted">
            Description
            <textarea
              name="description"
              rows={2}
              className="mt-1 w-full rounded-xl border border-bambu-line bg-white px-3 py-2"
            />
          </label>
          <fieldset>
            <legend className="text-xs font-semibold uppercase text-bambu-muted">
              Recommended filament
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {(['PLA', 'PETG', 'TPU'] as const).map((f) => (
                <label
                  key={f}
                  className="flex items-center gap-1.5 rounded-full bg-bambu-bg px-3 py-2 text-sm font-semibold text-bambu-ink"
                >
                  <input
                    type="checkbox"
                    name="filaments"
                    value={f}
                    defaultChecked={f === 'PLA' || f === 'PETG'}
                  />
                  {f}
                </label>
              ))}
            </div>
          </fieldset>
          <Field name="tags" label="Tags (comma-separated)" defaultValue="" />
          <div className="grid grid-cols-3 gap-2">
            <Field
              name="width"
              label="Width mm"
              defaultValue={String(dims.width)}
              inputMode="decimal"
            />
            <Field
              name="depth"
              label="Depth mm"
              defaultValue={String(dims.depth)}
              inputMode="decimal"
            />
            <Field
              name="height"
              label="Height mm"
              defaultValue={String(dims.height)}
              inputMode="decimal"
            />
          </div>
          {manualDims && (
            <p className="text-xs text-bambu-muted">Enter measured dimensions if auto-detect failed.</p>
          )}
          <BedFitBadge dimensions={dims} />
        </div>
      )}
      {error && <p className="text-sm font-medium text-amber-700">{error}</p>}
      {okMsg && <p className="text-sm font-medium text-emerald-700">{okMsg}</p>}
      <button
        type="submit"
        disabled={!file || busy}
        className="h-12 rounded-xl bg-bambu-green font-bold text-white disabled:opacity-50"
      >
        {busy ? 'Saving…' : 'Save to Library'}
      </button>
    </form>
  )
}

function KeywordsTab({ keywords, saveKeywords, resetKeywords }: Props) {
  const [q, setQ] = useState('')
  const [newKw, setNewKw] = useState('')
  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase()
    if (!n) return keywords
    return keywords.filter((k) => k.toLowerCase().includes(n))
  }, [keywords, q])

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-bambu-muted">
        Blocked words hide matching models and block unsafe uploads. Matching is word-boundary aware.
      </p>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search keywords"
        className="h-11 rounded-xl border border-bambu-line bg-white px-3"
      />
      <div className="flex gap-2">
        <input
          value={newKw}
          onChange={(e) => setNewKw(e.target.value)}
          placeholder="Add keyword"
          className="h-11 flex-1 rounded-xl border border-bambu-line bg-white px-3"
        />
        <button
          type="button"
          className="h-11 rounded-xl bg-bambu-green px-4 font-bold text-white"
          onClick={() => {
            const k = newKw.trim().toLowerCase()
            if (!k) return
            if (keywords.some((x) => x.toLowerCase() === k)) {
              setNewKw('')
              return
            }
            void saveKeywords([...keywords, k].sort((a, b) => a.localeCompare(b)))
            setNewKw('')
          }}
        >
          Add
        </button>
      </div>
      <button
        type="button"
        className="self-start rounded-full bg-white px-3 py-2 text-xs font-semibold text-bambu-muted"
        onClick={() => {
          if (confirm('Reset blocked keywords to the built-in defaults?')) {
            void resetKeywords()
          }
        }}
      >
        Reset to defaults
      </button>
      <ul className="flex flex-col gap-1">
        {filtered.map((k) => (
          <li
            key={k}
            className="flex items-center justify-between rounded-xl bg-white px-3 py-2 text-sm"
          >
            <span>{k}</span>
            <button
              type="button"
              className="text-xs font-semibold text-amber-700"
              onClick={() => void saveKeywords(keywords.filter((x) => x !== k))}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ChangePinTab({
  pinRecord,
  onPinChanged,
}: {
  pinRecord: ParentPinRecord
  onPinChanged: (r: ParentPinRecord) => void
}) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setErr(null)
    setMsg(null)
    if (!(await verifyPin(current, pinRecord))) {
      setErr('Current PIN is incorrect.')
      return
    }
    if (!isValidPinFormat(next)) {
      setErr('New PIN must be 4–8 digits.')
      return
    }
    if (next !== confirm) {
      setErr('New PINs do not match.')
      return
    }
    const { salt, hash } = await createPinRecord(next)
    const record: ParentPinRecord = { salt, hash, createdAt: new Date().toISOString() }
    await db.setPinRecord(record)
    onPinChanged(record)
    setCurrent('')
    setNext('')
    setConfirm('')
    setMsg('PIN updated on this device.')
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
      <p className="text-sm text-bambu-muted">Change the Parent PIN stored on this device.</p>
      <PinInput label="Current PIN" value={current} onChange={setCurrent} />
      <PinInput label="New PIN" value={next} onChange={setNext} />
      <PinInput label="Confirm new PIN" value={confirm} onChange={setConfirm} />
      {err && <p className="text-sm text-amber-700">{err}</p>}
      {msg && <p className="text-sm text-emerald-700">{msg}</p>}
      <button type="submit" className="h-12 rounded-xl bg-bambu-green font-bold text-white">
        Update PIN
      </button>
    </form>
  )
}

function PinInput({
  label,
  value,
  onChange,
}: {
  label: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <label className="block text-xs font-semibold uppercase text-bambu-muted">
      {label}
      <input
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={8}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 8))}
        className="mt-1 h-12 w-full rounded-xl border border-bambu-line bg-white px-3 text-center text-xl tracking-[0.3em]"
      />
    </label>
  )
}

function Field({
  name,
  label,
  defaultValue,
  inputMode,
}: {
  name: string
  label: string
  defaultValue?: string
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
}) {
  return (
    <label className="block text-xs font-semibold uppercase text-bambu-muted">
      {label}
      <input
        name={name}
        defaultValue={defaultValue}
        inputMode={inputMode}
        className="mt-1 h-11 w-full rounded-xl border border-bambu-line bg-white px-3 text-sm font-medium normal-case tracking-normal text-bambu-ink"
      />
    </label>
  )
}
