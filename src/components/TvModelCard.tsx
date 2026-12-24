import type { TvCatalogHit } from '../lib/thingiverseClient'

interface Props {
  hit: TvCatalogHit
  onOpen: (hit: TvCatalogHit) => void
  parentUnlocked?: boolean
  onHide?: (hit: TvCatalogHit) => void
}

export function TvModelCard({ hit, onOpen, parentUnlocked, onHide }: Props) {
  return (
    <article className="relative overflow-hidden rounded-3xl bg-white shadow-sm">
      <button type="button" onClick={() => onOpen(hit)} className="block w-full text-left">
        <div className="aspect-[4/5] overflow-hidden bg-[#f3f7f4]">
          <img
            src={hit.cover}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover"
            referrerPolicy="no-referrer"
          />
        </div>
        <div className="space-y-1 px-3 py-2.5">
          <p className="line-clamp-2 text-sm font-bold leading-snug text-bambu-ink">{hit.title}</p>
          <p className="truncate text-[11px] text-bambu-muted">
            {hit.creator ? `by ${hit.creator}` : 'Thingiverse'} · ♥ {hit.likeCount}
          </p>
        </div>
      </button>
      {parentUnlocked && onHide && (
        <button
          type="button"
          onClick={() => onHide(hit)}
          className="absolute right-2 top-2 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold text-bambu-muted shadow"
        >
          Hide
        </button>
      )}
    </article>
  )
}
