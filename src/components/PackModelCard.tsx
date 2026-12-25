import type { PackModel } from '../lib/curatedPacks'
import { PACK_ATTRIBUTION } from '../lib/curatedPacks'
import { GifSafeImage } from './GifSafeImage'

interface Props {
  model: PackModel
  onOpen: (model: PackModel) => void
  parentUnlocked?: boolean
  onHide?: (model: PackModel) => void
}

export function PackModelCard({ model, onOpen, parentUnlocked, onHide }: Props) {
  const badge =
    model.source === 'nasa' ? 'NASA' : model.source === 'smithsonian' ? 'SI' : 'Pack'

  return (
    <article className="relative overflow-hidden rounded-3xl bg-white shadow-sm">
      <div className="aspect-[4/5] overflow-hidden bg-[#eef4f8]">
        {model.cover ? (
          <GifSafeImage
            src={model.cover}
            alt={model.title}
            className="h-full w-full object-cover"
            onActivate={() => onOpen(model)}
          />
        ) : (
          <button
            type="button"
            onClick={() => onOpen(model)}
            className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#d6e8f5] via-[#eef4f8] to-[#dde8df] px-3 text-center"
          >
            <span className="text-3xl" aria-hidden>
              {model.source === 'nasa' ? '🚀' : '🦴'}
            </span>
            <span className="text-[11px] font-semibold text-bambu-muted">
              Tap for 3D preview
            </span>
          </button>
        )}
        <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-bold text-bambu-ink shadow">
          {badge}
        </span>
      </div>
      <button
        type="button"
        onClick={() => onOpen(model)}
        className="block w-full space-y-1 px-3 py-2.5 text-left"
      >
        <p className="line-clamp-2 text-sm font-bold leading-snug text-bambu-ink">{model.title}</p>
        <p className="truncate text-[11px] text-bambu-muted">
          {model.category}
          {model.fileSizeLabel ? ` · ${model.fileSizeLabel}` : ''}
        </p>
        <p className="truncate text-[10px] text-bambu-muted/80">
          {model.attribution || PACK_ATTRIBUTION[model.source]}
        </p>
      </button>
      {parentUnlocked && onHide && (
        <button
          type="button"
          onClick={() => onHide(model)}
          className="absolute right-2 top-2 z-20 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-bold text-bambu-muted shadow"
        >
          Hide
        </button>
      )}
    </article>
  )
}
