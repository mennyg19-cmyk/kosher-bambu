import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import {
  fetchPackStlBlob,
  PACK_ATTRIBUTION,
  type PackModel,
} from '../lib/curatedPacks'
import { shareOrDownloadFile } from '../lib/shareFile'
import { A1_MINI_BED_MM, FILAMENT_COLORS } from '../types'
import { GifSafeImage } from './GifSafeImage'

const ModelViewer = lazy(() => import('./ModelViewer').then((m) => ({ default: m.ModelViewer })))
const GlbModelViewer = lazy(() =>
  import('./GlbModelViewer').then((m) => ({ default: m.GlbModelViewer })),
)

interface Props {
  model: PackModel
  onBack: () => void
  parentUnlocked?: boolean
  onHide?: (id: string) => void
}

type MediaTab = 'photos' | '3d'

export function PackModelDetail({ model, onBack, parentUnlocked, onHide }: Props) {
  const [mediaTab, setMediaTab] = useState<MediaTab>(model.cover ? 'photos' : '3d')
  const [photoIdx, setPhotoIdx] = useState(0)
  const [colorId, setColorId] = useState<(typeof FILAMENT_COLORS)[number]['id']>(
    FILAMENT_COLORS[0].id,
  )
  const [stlUrl, setStlUrl] = useState<string | null>(null)
  const [stlBusy, setStlBusy] = useState(false)
  const [sendBusy, setSendBusy] = useState(false)
  const [sendProgress, setSendProgress] = useState<string | null>(null)
  const [tip, setTip] = useState<string | null>(null)

  const color = FILAMENT_COLORS.find((c) => c.id === colorId) ?? FILAMENT_COLORS[0]
  const photos = useMemo(() => {
    const list = model.photos?.length ? model.photos : model.cover ? [model.cover] : []
    return [...new Set(list.filter(Boolean))]
  }, [model.cover, model.photos])

  const useGlbPreview = Boolean(model.previewGlbUrl) && model.source === 'smithsonian'

  useEffect(() => {
    setStlUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    setMediaTab(model.cover ? 'photos' : '3d')
    setPhotoIdx(0)
    setTip(null)
  }, [model.id, model.cover])

  useEffect(() => {
    if (mediaTab !== '3d' || stlUrl || useGlbPreview) return
    let alive = true
    setStlBusy(true)
    void (async () => {
      try {
        const blob = await fetchPackStlBlob(model)
        if (!alive) return
        setStlUrl(URL.createObjectURL(blob))
      } catch {
        if (alive) setTip('Could not load 3D preview.')
      } finally {
        if (alive) setStlBusy(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [mediaTab, model, stlUrl, useGlbPreview])

  async function handleSend() {
    setSendBusy(true)
    setSendProgress(
      model.stlKind === 'zip' ? 'Unpacking STL from museum package…' : 'Downloading STL…',
    )
    setTip(null)
    try {
      const blob = await fetchPackStlBlob(model)
      setSendProgress('Opening Share Sheet…')
      const fileName = `${model.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48) || 'model'}.stl`
      const result = await shareOrDownloadFile({
        blob,
        fileName,
        title: model.title,
        text: `Print “${model.title}” on your Bambu Lab A1 mini`,
      })
      setTip(
        result === 'shared'
          ? 'In the Share Sheet, tap 3D Printer Companion or BamBuddy.'
          : 'File saved. Open it in 3D Printer Companion or BamBuddy.',
      )
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setTip('Could not download the STL. Try again.')
      }
    } finally {
      setSendBusy(false)
      setSendProgress(null)
    }
  }

  const attribution = model.attribution || PACK_ATTRIBUTION[model.source]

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
        {parentUnlocked && onHide && (
          <button
            type="button"
            onClick={() => onHide(model.id)}
            className="rounded-full bg-white px-3 py-2 text-xs font-bold text-bambu-muted shadow-sm"
          >
            Hide
          </button>
        )}
      </header>

      <div className="flex gap-2 px-4 pt-3">
        {(
          [
            ['photos', 'Photos'],
            ['3d', 'Interactive 3D'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMediaTab(id)}
            className={`rounded-full px-3.5 py-2 text-xs font-semibold ${
              mediaTab === id ? 'bg-bambu-ink text-white' : 'bg-white text-bambu-muted'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="px-4 pt-3">
        {mediaTab === 'photos' ? (
          <div className="overflow-hidden rounded-3xl bg-[#eef4f8] shadow-inner">
            {photos.length > 0 ? (
              <>
                <GifSafeImage
                  src={photos[photoIdx] ?? photos[0]}
                  alt={model.title}
                  loading="eager"
                  className="aspect-[4/5] w-full object-cover"
                  posterCandidates={photos}
                />
                {photos.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto px-3 py-3 scrollbar-none">
                    {photos.map((p, i) => (
                      <button
                        key={`${i}-${p}`}
                        type="button"
                        onClick={() => setPhotoIdx(i)}
                        className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2 ${
                          i === photoIdx ? 'border-bambu-green' : 'border-transparent'
                        }`}
                      >
                        <GifSafeImage
                          src={p}
                          alt=""
                          className="h-full w-full object-cover"
                          posterCandidates={photos}
                          interactive={false}
                        />
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => setMediaTab('3d')}
                className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#d6e8f5] to-[#dde8df] text-sm font-semibold text-bambu-muted"
              >
                <span className="text-4xl" aria-hidden>
                  {model.source === 'nasa' ? '🚀' : '🏛️'}
                </span>
                No preview photo — open Interactive 3D
              </button>
            )}
          </div>
        ) : useGlbPreview && model.previewGlbUrl ? (
          <Suspense
            fallback={
              <div className="flex h-[52vh] min-h-[280px] items-center justify-center rounded-3xl bg-[#eef4f8] text-sm text-bambu-muted">
                Loading 3D preview…
              </div>
            }
          >
            <GlbModelViewer
              url={model.previewGlbUrl}
              className="h-[52vh] min-h-[280px] w-full overflow-hidden rounded-3xl bg-[#eef4f8] shadow-inner"
            />
          </Suspense>
        ) : stlBusy || !stlUrl ? (
          <div className="flex h-[52vh] min-h-[280px] items-center justify-center rounded-3xl bg-[#eef4f8] text-sm text-bambu-muted">
            Loading 3D preview…
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="flex h-[52vh] min-h-[280px] items-center justify-center rounded-3xl bg-[#eef4f8] text-sm text-bambu-muted">
                Loading 3D preview…
              </div>
            }
          >
            <ModelViewer
              url={stlUrl}
              color={color.hex}
              className="h-[52vh] min-h-[280px] w-full overflow-hidden rounded-3xl bg-[#eef4f8] shadow-inner"
            />
          </Suspense>
        )}
      </div>

      {mediaTab === '3d' && !useGlbPreview && (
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
      )}

      <div className="flex flex-col gap-3 px-4 pb-36 pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-900">
            {attribution}
          </span>
          {model.fileSizeLabel && (
            <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-bambu-muted">
              {model.fileSizeLabel}
              {model.stlKind === 'zip' ? ' package' : ''}
            </span>
          )}
          <span className="text-xs text-bambu-muted">
            A1 mini bed {A1_MINI_BED_MM}×{A1_MINI_BED_MM} mm
          </span>
        </div>

        <p className="text-[15px] leading-relaxed text-bambu-ink/80">{model.summary}</p>
        <p className="text-xs leading-relaxed text-bambu-muted">{model.bedFitNote}</p>

        <div className="flex flex-wrap gap-1.5">
          {(model.filaments ?? ['PLA', 'PETG']).map((f) => (
            <span
              key={f}
              className="rounded-full bg-bambu-green/10 px-2.5 py-1 text-[11px] font-bold text-bambu-green"
            >
              {f}
            </span>
          ))}
          {model.tags?.slice(0, 8).map((t) => (
            <span
              key={t}
              className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-bambu-muted"
            >
              {t}
            </span>
          ))}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t border-bambu-line/60 bg-bambu-bg/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <button
          type="button"
          disabled={sendBusy}
          onClick={() => void handleSend()}
          className="flex h-14 w-full items-center justify-center rounded-2xl bg-bambu-green text-base font-bold text-white shadow-[0_8px_24px_rgba(0,174,66,0.35)] transition active:scale-[0.98] disabled:opacity-60"
        >
          {sendBusy ? sendProgress ?? 'Preparing…' : 'Send to Printer'}
        </button>
        <p className="mt-2 text-center text-[12px] text-bambu-muted">
          {tip ??
            (model.stlKind === 'zip'
              ? 'Downloads the museum package in your browser, unpacks a real .stl, then opens the Share Sheet.'
              : 'Downloads the .stl in your browser and opens the Share Sheet for Companion / BamBuddy.')}
        </p>
      </div>
    </div>
  )
}
