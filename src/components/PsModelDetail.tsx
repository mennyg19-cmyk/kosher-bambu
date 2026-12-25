import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import {
  fetchPinshapeStl,
  getPinshapeItem,
  type PsCatalogHit,
  type PsItemDetail,
} from '../lib/pinshapeClient'
import { shareOrDownloadFile } from '../lib/shareFile'
import { A1_MINI_BED_MM, FILAMENT_COLORS } from '../types'
import { stripHtml } from '../lib/makerworldClient'
import { GifSafeImage } from './GifSafeImage'

const ModelViewer = lazy(() => import('./ModelViewer').then((m) => ({ default: m.ModelViewer })))

interface Props {
  hit: PsCatalogHit
  onBack: () => void
  parentUnlocked?: boolean
  onHide?: (id: number) => void
}

type MediaTab = 'photos' | '3d'

export function PsModelDetail({ hit, onBack, parentUnlocked, onHide }: Props) {
  const [detail, setDetail] = useState<PsItemDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [mediaTab, setMediaTab] = useState<MediaTab>('photos')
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

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    void getPinshapeItem(hit.id)
      .then((d) => {
        if (!alive) return
        if (d.error && !d.title) {
          setError('This model is not available.')
          return
        }
        setDetail(d)
      })
      .catch(() => {
        // Fall back to hit fields when item API is CF-blocked but curated hit has STL
        if (!alive) return
        if (hit.stlUrl) {
          setDetail({
            configured: true,
            id: hit.id,
            title: hit.title,
            summary: '',
            slug: hit.slug,
            creator: hit.creator,
            cover: hit.cover,
            photos: [hit.cover],
            likeCount: hit.likeCount,
            tags: hit.tags,
            filaments: hit.filaments,
            files: hit.stlUrl
              ? [
                  {
                    id: hit.stlFileId || 0,
                    name: hit.stlFileName || 'model.stl',
                    stlUrl: hit.stlUrl,
                  },
                ]
              : [],
            stlUrl: hit.stlUrl,
            stlFileId: hit.stlFileId,
            stlFileName: hit.stlFileName,
            publicUrl: hit.publicUrl,
            source: 'pinshape',
            curatedFallback: true,
          })
        } else {
          setError('This model is not available.')
        }
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [hit])

  const photos = useMemo(() => {
    const list = detail?.photos?.length ? detail.photos : hit.cover ? [hit.cover] : []
    return [...new Set(list)]
  }, [detail, hit.cover])

  const primaryFile =
    detail?.files?.find((f) => f.stlUrl) ||
    (detail?.stlUrl
      ? {
          id: detail.stlFileId || 0,
          name: detail.stlFileName || 'model.stl',
          stlUrl: detail.stlUrl,
        }
      : hit.stlUrl
        ? {
            id: hit.stlFileId || 0,
            name: hit.stlFileName || 'model.stl',
            stlUrl: hit.stlUrl,
          }
        : null)

  useEffect(() => {
    setStlUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    setMediaTab('photos')
    setPhotoIdx(0)
  }, [hit.id])

  useEffect(() => {
    if (mediaTab !== '3d' || stlUrl || !primaryFile?.stlUrl) return
    let alive = true
    setStlBusy(true)
    void (async () => {
      try {
        const blob = await fetchPinshapeStl(primaryFile.stlUrl)
        if (!alive) return
        setStlUrl(URL.createObjectURL(blob))
      } catch {
        if (alive) setTip('Could not load 3D preview (Pinshape may require a network retry).')
      } finally {
        if (alive) setStlBusy(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [mediaTab, primaryFile, stlUrl])

  async function handleSend() {
    if (!primaryFile?.stlUrl) return
    setSendBusy(true)
    setSendProgress('Downloading STL…')
    setTip(null)
    try {
      const blob = await fetchPinshapeStl(primaryFile.stlUrl)
      setSendProgress('Opening Share Sheet…')
      const result = await shareOrDownloadFile({
        blob,
        fileName: (primaryFile.name || 'model.stl').replace(/[^\w.\-()+ ]+/g, '_') || 'model.stl',
        title: detail?.title ?? hit.title,
        text: `Print “${detail?.title ?? hit.title}” on your Bambu Lab A1 mini`,
      })
      setTip(
        result === 'shared'
          ? 'In the Share Sheet, tap 3D Printer Companion or BamBuddy.'
          : 'File saved. Open it in 3D Printer Companion or BamBuddy.',
      )
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setTip('Could not download the STL. Try again on Wi‑Fi.')
      }
    } finally {
      setSendBusy(false)
      setSendProgress(null)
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
          <h1 className="truncate text-lg font-bold text-bambu-ink">{hit.title}</h1>
          <p className="truncate text-xs text-bambu-muted">
            {detail?.creator ? `by ${detail.creator}` : 'Kid-safe Pinshape'}
          </p>
        </div>
        {parentUnlocked && onHide && (
          <button
            type="button"
            onClick={() => onHide(hit.id)}
            className="rounded-full bg-white px-3 py-2 text-xs font-bold text-bambu-muted shadow-sm"
          >
            Hide
          </button>
        )}
      </header>

      {loading ? (
        <p className="py-20 text-center text-sm text-bambu-muted">Loading model…</p>
      ) : error ? (
        <p className="px-6 py-20 text-center text-sm text-bambu-muted">{error}</p>
      ) : (
        <>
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
              <div className="overflow-hidden rounded-3xl bg-[#f3f7f4] shadow-inner">
                {photos.length > 0 ? (
                  <>
                    <GifSafeImage
                      src={photos[photoIdx] ?? photos[0]}
                      alt={hit.title}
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
                  <div className="flex aspect-[4/5] items-center justify-center text-sm text-bambu-muted">
                    No photos
                  </div>
                )}
              </div>
            ) : stlBusy || !stlUrl ? (
              <div className="flex h-[52vh] min-h-[280px] items-center justify-center rounded-3xl bg-[#f3f7f4] text-sm text-bambu-muted">
                {primaryFile?.stlUrl ? 'Loading 3D preview…' : '3D preview needs an .stl file'}
              </div>
            ) : (
              <Suspense
                fallback={
                  <div className="flex h-[52vh] min-h-[280px] items-center justify-center rounded-3xl bg-[#f3f7f4] text-sm text-bambu-muted">
                    Loading 3D preview…
                  </div>
                }
              >
                <ModelViewer
                  url={stlUrl}
                  color={color.hex}
                  className="h-[52vh] min-h-[280px] w-full overflow-hidden rounded-3xl bg-[#f3f7f4] shadow-inner"
                />
              </Suspense>
            )}
          </div>

          {mediaTab === '3d' && (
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
              <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-900">
                Pinshape · free STL
              </span>
              <span className="text-xs text-bambu-muted">
                Check fit on {A1_MINI_BED_MM}×{A1_MINI_BED_MM} mm A1 mini bed
              </span>
            </div>

            {(detail?.summary || '').trim() && (
              <p className="whitespace-pre-line text-[15px] leading-relaxed text-bambu-ink/80">
                {stripHtml(detail!.summary).slice(0, 1200)}
              </p>
            )}

            {detail?.files?.length ? (
              <div className="rounded-2xl bg-white px-3 py-3 text-sm text-bambu-muted">
                <p className="text-xs font-semibold uppercase tracking-wide">Printable files</p>
                <ul className="mt-1 space-y-1">
                  {detail.files.slice(0, 6).map((f) => (
                    <li key={f.id || f.name} className="truncate font-medium text-bambu-ink">
                      {f.name}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {detail?.tags?.length ? (
              <div className="flex flex-wrap gap-1.5">
                {detail.tags.slice(0, 12).map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-white px-2.5 py-1 text-[11px] font-medium text-bambu-muted"
                  >
                    {t}
                  </span>
                ))}
              </div>
            ) : null}

            <p className="text-[11px] text-bambu-muted">
              {detail?.attribution || 'Pinshape (free model)'} · Models remain on Pinshape; Kosher
              Bambu only filters &amp; links free STLs.
            </p>
          </div>
        </>
      )}

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t border-bambu-line/60 bg-bambu-bg/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <button
          type="button"
          disabled={sendBusy || loading || !!error || !primaryFile?.stlUrl}
          onClick={() => void handleSend()}
          className="flex h-14 w-full items-center justify-center rounded-2xl bg-bambu-green text-base font-bold text-white shadow-[0_8px_24px_rgba(0,174,66,0.35)] transition active:scale-[0.98] disabled:opacity-60"
        >
          {sendBusy ? sendProgress ?? 'Preparing…' : 'Send to Printer'}
        </button>
        <p className="mt-2 text-center text-[12px] text-bambu-muted">
          {tip ?? 'Downloads the .stl (CORS) and opens the Share Sheet for Companion / BamBuddy.'}
        </p>
      </div>
    </div>
  )
}
