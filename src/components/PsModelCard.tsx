import type { PsCatalogHit } from '../lib/pinshapeClient'
import { GifSafeImage } from './GifSafeImage'

interface Props {
  hit: PsCatalogHit
  onOpen: (hit: PsCatalogHit) => void
  parentUnlocked?: boolean
  onHide?: (hit: PsCatalogHit) => void
}

export function PsModelCard({ hit, onOpen, parentUnlocked, onHide }: Props) {
  return (
    <article className="relative overflow-hidden rounded-3xl bg-white shadow-sm">
      <div className="aspect-[4/5] overflow-hidden bg-[#f3f7f4]">
        <GifSafeImage
          src={hit.cover}
          alt={hit.title}
          className="h-full w-full object-cover"
          onActivate={() => onOpen(hit)}
        />
      </div>
      <button type="button" onClick={() => onOpen(hit)} className="block w-full space-y-1 px-3 py-2.5 text-left">
        <p className="line-clamp-2 text-sm font-bold leading-snug text-bambu-ink">{hit.title}</p>
        <p className="truncate text-[11px] text-bambu-muted">
          {hit.creator ? `by ${hit.creator}` : 'Pinshape'}
          {hit.likeCount ? ` · ♥ ${hit.likeCount}` : ''}
        </p>
      </button>
      {parentUnlocked && onHide && (
        <button
          type="button"
          onClick={() => onHide(hit)}
          className="absolute right-2 top-2 z-20 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold text-bambu-muted shadow"
        >
          Hide
        </button>
      )}
    </article>
  )
}
