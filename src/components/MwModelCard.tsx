import type { MwCatalogHit } from '../lib/makerworldClient'
import { getCuratedModel } from '../lib/curatedMakerworld'
import { MwPhoto } from './MwPhoto'

interface Props {
  hit: MwCatalogHit
  a1Hint?: boolean
  onOpen: (hit: MwCatalogHit) => void
  onHide?: (hit: MwCatalogHit) => void
  parentUnlocked?: boolean
}

function formatCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

export function MwModelCard({ hit, onOpen, onHide, parentUnlocked }: Props) {
  const curated = getCuratedModel(hit.id)
  const posterCandidates = curated?.photos?.length
    ? curated.photos
    : 'photos' in hit && Array.isArray((hit as { photos?: string[] }).photos)
      ? (hit as { photos?: string[] }).photos
      : null

  return (
    <div className="group relative flex w-full flex-col overflow-hidden rounded-2xl bg-white text-left shadow-[0_1px_0_rgba(20,60,40,0.06),0_8px_24px_rgba(20,60,40,0.06)]">
      <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#e8f0ea]">
        <MwPhoto
          src={hit.cover}
          alt={hit.title}
          className="h-full w-full object-cover"
          posterCandidates={posterCandidates}
          onActivate={() => onOpen(hit)}
        >
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-1 bg-gradient-to-t from-black/55 to-transparent px-2 pb-2 pr-12 pt-8">
            <span className="rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-bambu-ink">
              ♥ {formatCount(hit.likeCount)}
            </span>
            <span className="rounded-full bg-bambu-green px-2 py-0.5 text-[10px] font-bold text-white">
              A1 mini
            </span>
          </div>
        </MwPhoto>
      </div>
      <button
        type="button"
        onClick={() => onOpen(hit)}
        className="flex w-full flex-1 flex-col gap-1 p-3 text-left transition active:scale-[0.98]"
      >
        <h3 className="line-clamp-2 text-[14px] font-bold leading-snug text-bambu-ink">
          {hit.title}
        </h3>
        <p className="text-[11px] text-bambu-muted">
          {formatCount(hit.printCount)} prints · {formatCount(hit.downloadCount)} downloads
        </p>
      </button>
      {parentUnlocked && onHide && (
        <button
          type="button"
          onClick={() => onHide(hit)}
          className="absolute right-2 top-2 z-20 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur"
        >
          Hide
        </button>
      )}
    </div>
  )
}
