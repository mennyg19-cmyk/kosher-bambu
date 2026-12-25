import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { MwCatalogHit, MwDesignDetail } from '../lib/makerworldClient'
import { fetchGlbZip, getMakerWorldDesign, stripHtml } from '../lib/makerworldClient'
import {
  curatedToDetail,
  getCuratedModel,
  resolveCuratedGlbZipUrl,
} from '../lib/curatedMakerworld'
import { glbBufferToStl, glbZipToStl, unzipGlb, slugToStlName } from '../lib/glbToStl'
import { shareOrDownloadFile } from '../lib/shareFile'
import { A1_MINI_BED_MM, FILAMENT_COLORS } from '../types'
import { MwPhoto } from './MwPhoto'
import { BedFitBadge } from './BedFitBadge'

const GlbModelViewer = lazy(() =>
  import('./GlbModelViewer').then((m) => ({ default: m.GlbModelViewer })),
)

interface Props {
  hit: MwCatalogHit
  onBack: () => void
  parentUnlocked?: boolean
  onHide?: (id: number) => void
}

type MediaTab = 'photos' | '3d'

export function MwModelDetail({ hit, onBack, parentUnlocked, onHide }: Props) {
  const [detail, setDetail] = useState<MwDesignDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [mediaTab, setMediaTab] = useState<MediaTab>('photos')
  const [photoIdx, setPhotoIdx] = useState(0)
  const [colorId, setColorId] = useState<(typeof FILAMENT_COLORS)[number]['id']>(
    FILAMENT_COLORS[0].id,
  )
  const [glbUrl, setGlbUrl] = useState<string | null>(null)
  const [glbBusy, setGlbBusy] = useState(false)
  const [dims, setDims] = useState<{ width: number; depth: number; height: number } | null>(null)
  const [sendBusy, setSendBusy] = useState(false)
  const [sendProgress, setSendProgress] = useState<string | null>(null)
  const [tip, setTip] = useState<string | null>(null)

  const color = FILAMENT_COLORS.find((c) => c.id === colorId) ?? FILAMENT_COLORS[0]

  const curated = getCuratedModel(hit.id)
  /** Only use a local path when the curated catalog explicitly ships a mesh (avoid SPA HTML fallback). */
  const localMesh = curated?.meshPath || null
  const [sidecarGlb, setSidecarGlb] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    setSidecarGlb(null)
    const fallback = getCuratedModel(hit.id)
    void getMakerWorldDesign(hit.id)
      .then((d) => {
        if (!alive) return
        setDetail(d)
      })
      .catch(() => {
        if (!alive) return
        if (fallback) {
          setDetail(curatedToDetail(fallback))
          setError(null)
        } else {
          setError('This model is not available.')
        }
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    // Lazy GLB sidecar (kept out of main catalog JSON for iPhone first paint)
    if (fallback && !fallback.glbZipUrl) {
      void resolveCuratedGlbZipUrl(hit.id).then((url) => {
        if (alive && url) setSidecarGlb(url)
      })
    }
    return () => {
      alive = false
    }
  }, [hit.id])

  const printableGlb =
    detail?.glbZipUrl || curated?.glbZipUrl || sidecarGlb || null
  // Curated catalog entries always have a GLB in the sidecar index (or local mesh).
  const canPrint = !!(printableGlb || localMesh || curated)

  const photos = useMemo(() => {
    const list = detail?.photos?.length ? detail.photos : hit.cover ? [hit.cover] : []
    return [...new Set(list)]
  }, [detail, hit.cover])

  const glbLoadingRef = useRef(false)

  // Reset GLB state when switching models
  useEffect(() => {
    glbLoadingRef.current = false
    setGlbBusy(false)
    setGlbUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
    setDims(null)
    setMediaTab('photos')
    setPhotoIdx(0)
  }, [hit.id])

  // Lazy-load GLB when switching to 3D tab (once per design)
  useEffect(() => {
    if (mediaTab !== '3d' || glbUrl || glbLoadingRef.current) return
    glbLoadingRef.current = true
    let alive = true
    setGlbBusy(true)
    setTip(null)
    void (async () => {
      try {
        let glbBuf: ArrayBuffer | null = null
        if (localMesh) {
          const local = await fetch(localMesh)
          const ct = local.headers.get('content-type') || ''
          if (local.ok && !ct.includes('text/html')) {
            glbBuf = await local.arrayBuffer()
          }
        }
        if (!glbBuf) {
          const zipUrl = printableGlb || (await resolveCuratedGlbZipUrl(hit.id))
          if (zipUrl) {
            const zipBuf = await fetchGlbZip(zipUrl)
            glbBuf = await unzipGlb(zipBuf)
          }
        }
        if (!glbBuf) throw new Error('No mesh')
        if (!alive) return
        const blob = new Blob([glbBuf], { type: 'model/gltf-binary' })
        setGlbUrl(URL.createObjectURL(blob))
      } catch {
        if (alive) {
          setTip('Could not load 3D preview.')
          glbLoadingRef.current = false
        }
      } finally {
        if (alive) setGlbBusy(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [mediaTab, printableGlb, glbUrl, hit.id, localMesh])

  async function handleSend() {
    setSendBusy(true)
    setSendProgress('Preparing 3D file for printer…')
    setTip(null)
    try {
      setSendProgress('Downloading model…')
      let resultMesh: Awaited<ReturnType<typeof glbBufferToStl>> | null = null
      if (localMesh) {
        const local = await fetch(localMesh)
        const ct = local.headers.get('content-type') || ''
        if (local.ok && !ct.includes('text/html')) {
          const glbBuf = await local.arrayBuffer()
          setSendProgress('Converting to STL…')
          resultMesh = await glbBufferToStl(glbBuf)
        }
      }
      if (!resultMesh) {
        const zipUrl = printableGlb || (await resolveCuratedGlbZipUrl(hit.id))
        if (!zipUrl) throw new Error('No printable file available for this model.')
        const zipBuf = await fetchGlbZip(zipUrl)
        setSendProgress('Converting to STL…')
        resultMesh = await glbZipToStl(zipBuf)
      }
      const { stlBlob, dimensions, fitsBed } = resultMesh
      setDims(dimensions)
      const fileName = slugToStlName(detail?.slug ?? hit.slug, detail?.title ?? hit.title)
      setSendProgress('Opening Share Sheet…')
      const result = await shareOrDownloadFile({
        blob: stlBlob,
        fileName,
        title: detail?.title ?? hit.title,
        text: `Print “${detail?.title ?? hit.title}” on your Bambu Lab A1 mini`,
      })
      if (result === 'shared') {
        setTip(
          fitsBed
            ? 'In the Share Sheet, tap 3D Printer Companion or BamBuddy.'
            : `Shared. Note: model is ~${dimensions.width}×${dimensions.depth}×${dimensions.height} mm — check bed fit.`,
        )
      } else {
        setTip('File saved. Open it in 3D Printer Companion or BamBuddy.')
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // cancelled
      } else {
        setTip('Could not prepare the STL. Try again.')
      }
    } finally {
      setSendBusy(false)
      setSendProgress(null)
    }
  }

  const a1 = detail?.a1Mini
  const filamentLabel = a1?.filament ?? 'PLA'
  const printTime = a1?.printTime ?? '—'
  const weight =
    a1 && a1.weightGrams > 0 ? `~${Math.round(a1.weightGrams)} g` : '—'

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
            {detail?.creator ? `by ${detail.creator}` : 'Kid-safe MakerWorld'}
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
                    <MwPhoto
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
                            <MwPhoto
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
            ) : glbBusy || !glbUrl ? (
              <div className="flex h-[52vh] min-h-[280px] items-center justify-center rounded-3xl bg-[#f3f7f4] text-sm text-bambu-muted">
                {canPrint ? 'Loading 3D preview…' : '3D preview not available'}
              </div>
            ) : (
              <Suspense
                fallback={
                  <div className="flex h-[52vh] min-h-[280px] items-center justify-center rounded-3xl bg-[#f3f7f4] text-sm text-bambu-muted">
                    Loading 3D preview…
                  </div>
                }
              >
                <GlbModelViewer
                  url={glbUrl}
                  color={color.hex}
                  className="h-[52vh] min-h-[280px] w-full overflow-hidden rounded-3xl bg-[#f3f7f4] shadow-inner"
                  onMeasured={setDims}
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
              {detail?.a1MiniCompatible ? (
                <span className="rounded-full bg-bambu-green/15 px-3 py-1 text-xs font-bold text-bambu-green">
                  A1 mini compatible
                </span>
              ) : (
                <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">
                  Check bed fit
                </span>
              )}
              {dims && (
                <BedFitBadge
                  dimensions={{
                    width: dims.width,
                    depth: dims.depth,
                    height: dims.height,
                  }}
                />
              )}
              {!dims && (
                <span className="text-xs text-bambu-muted">
                  Bed {A1_MINI_BED_MM}×{A1_MINI_BED_MM}×{A1_MINI_BED_MM} mm
                </span>
              )}
            </div>

            {detail?.summary && (
              <p className="whitespace-pre-line text-[15px] leading-relaxed text-bambu-ink/80">
                {stripHtml(detail.summary)}
              </p>
            )}

            <div className="grid grid-cols-3 gap-2 text-center">
              <Meta label="Filament" value={filamentLabel} />
              <Meta label="Print time" value={printTime} />
              <Meta label="Weight" value={weight} />
            </div>

            {a1?.filamentColors?.length ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-bambu-muted">Colors</span>
                <div className="flex gap-1.5">
                  {a1.filamentColors.map((hex, i) => (
                    <span
                      key={`${hex}-${i}`}
                      className="h-5 w-5 rounded-full border border-black/10"
                      style={{ background: hex }}
                      title={hex}
                    />
                  ))}
                </div>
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
          </div>
        </>
      )}

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-lg border-t border-bambu-line/60 bg-bambu-bg/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <button
          type="button"
          disabled={sendBusy || loading || !!error || !canPrint}
          onClick={() => void handleSend()}
          className="flex h-14 w-full items-center justify-center rounded-2xl bg-bambu-green text-base font-bold text-white shadow-[0_8px_24px_rgba(0,174,66,0.35)] transition active:scale-[0.98] disabled:opacity-60"
        >
          {sendBusy ? sendProgress ?? 'Preparing…' : 'Send to Printer'}
        </button>
        <p className="mt-2 text-center text-[12px] text-bambu-muted">
          {tip ?? 'Converts to .stl and opens the Share Sheet for Companion / BamBuddy.'}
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
