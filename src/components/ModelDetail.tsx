import { lazy, Suspense, useEffect, useState } from 'react'
import type { ModelRecord } from '../types'
import { FILAMENT_COLORS } from '../types'
import { BedFitBadge } from './BedFitBadge'
import { fetchModelBlob, shareOrDownloadFile } from '../lib/shareFile'
import * as db from '../lib/db'

const ModelViewer = lazy(() =>
  import('./ModelViewer').then((m) => ({ default: m.ModelViewer })),
)

interface Props {
  model: ModelRecord
  onBack: () => void
}

export function ModelDetail({ model, onBack }: Props) {
  const [colorId, setColorId] = useState<(typeof FILAMENT_COLORS)[number]['id']>(
    FILAMENT_COLORS[0].id,
  )
  const [busy, setBusy] = useState(false)
  const [tip, setTip] = useState<string | null>(null)
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const color = FILAMENT_COLORS.find((c) => c.id === colorId) ?? FILAMENT_COLORS[0]

  useEffect(() => {
    let revoked: string | null = null
    let alive = true
    if (model.source === 'custom' && model.fileType === 'stl') {
      void db.getFileBlob(model.id).then((row) => {
        if (!alive || !row) return
        const u = URL.createObjectURL(row.blob)
        revoked = u
        setBlobUrl(u)
      })
    } else {
      setBlobUrl(null)
    }
    return () => {
      alive = false
      if (revoked) URL.revokeObjectURL(revoked)
    }
  }, [model.id, model.source, model.fileType])

  const previewUrl =
    blobUrl ?? (model.source === 'starter' && model.fileType === 'stl' ? model.filePath : null)

  async function handleSend() {
    setBusy(true)
    setTip(null)
    try {
      let blob: Blob
      let fileName = model.filename
      if (model.source === 'custom') {
        const row = await db.getFileBlob(model.id)
        if (!row) throw new Error('File not found on this device')
        blob = row.blob
        fileName = row.fileName
      } else {
        blob = await fetchModelBlob(model.filePath)
      }
      const result = await shareOrDownloadFile({
        blob,
        fileName,
        title: model.title,
        text: `Print “${model.title}” on your Bambu Lab A1 mini`,
      })
      if (result === 'shared') {
        setTip('In the Share Sheet, tap 3D Printer Companion or BamBuddy.')
      } else {
        setTip('File saved. Open it in 3D Printer Companion or BamBuddy.')
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // cancelled
      } else {
        setTip('Could not share the file. Try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col bg-bambu-bg">
      <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-bambu-line/60 bg-bambu-bg/95 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur">
        <button
          type="button"
          onClick={onBack}
          className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-bambu-ink shadow-sm"
          aria-label="Back to library"
        >
          ←
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-bold text-bambu-ink">{model.title}</h1>
          <p className="truncate text-xs text-bambu-muted">{model.category}</p>
        </div>
      </header>

      <div className="px-4 pt-4">
        {previewUrl ? (
          <Suspense
            fallback={
              <div className="flex h-[52vh] min-h-[280px] items-center justify-center rounded-3xl bg-[#f3f7f4] text-sm text-bambu-muted">
                Loading 3D preview…
              </div>
            }
          >
            <ModelViewer
              url={previewUrl}
              color={color.hex}
              className="h-[52vh] min-h-[280px] w-full overflow-hidden rounded-3xl bg-[#f3f7f4] shadow-inner"
            />
          </Suspense>
        ) : (
          <div className="flex h-[40vh] min-h-[220px] items-center justify-center rounded-3xl bg-[#f3f7f4] px-6 text-center text-sm text-bambu-muted">
            3D preview works with STL files. You can still send this file to your printer.
          </div>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto px-4 py-3 scrollbar-none">
        {FILAMENT_COLORS.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setColorId(c.id)}
            className={`flex shrink-0 items-center gap-2 rounded-full border px-3 py-2 text-xs font-semibold ${
              colorId === c.id
                ? 'border-bambu-green bg-white text-bambu-ink'
                : 'border-transparent bg-white/70 text-bambu-muted'
            }`}
          >
            <span
              className="h-4 w-4 rounded-full border border-black/10"
              style={{ background: c.hex }}
            />
            {c.name}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 px-4 pb-36">
        <BedFitBadge dimensions={model.dimensions} />
        <p className="text-[15px] leading-relaxed text-bambu-ink/80">{model.description}</p>
        <div className="grid grid-cols-3 gap-2 text-center">
          <Meta label="Filament" value={model.filament} />
          <Meta label="Print time" value={model.printTime} />
          <Meta label="Weight" value={model.filamentWeight} />
        </div>
        {model.tags?.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {model.tags.map((t) => (
              <span
                key={t}
                className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-bambu-muted"
              >
                {t}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t border-bambu-line/60 bg-bambu-bg/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleSend()}
          className="flex h-14 w-full items-center justify-center rounded-2xl bg-bambu-green text-base font-bold text-white shadow-[0_8px_24px_rgba(0,174,66,0.35)] transition active:scale-[0.98] disabled:opacity-60"
        >
          {busy ? 'Preparing…' : 'Send to Printer'}
        </button>
        <p className="mt-2 text-center text-[12px] text-bambu-muted">
          {tip ?? 'Opens the Share Sheet — pick 3D Printer Companion or BamBuddy.'}
        </p>
      </div>
    </div>
  )
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white px-2 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-bambu-muted">{label}</p>
      <p className="mt-0.5 text-sm font-bold text-bambu-ink">{value}</p>
    </div>
  )
}
