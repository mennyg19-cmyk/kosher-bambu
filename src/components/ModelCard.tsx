import type { ModelRecord } from '../types'
import { ModelThumb } from './ModelThumb'
import { BedFitBadge } from './BedFitBadge'

interface Props {
  model: ModelRecord
  onOpen: (model: ModelRecord) => void
}

export function ModelCard({ model, onOpen }: Props) {
  return (
    <button
      type="button"
      onClick={() => onOpen(model)}
      className="group flex w-full flex-col overflow-hidden rounded-2xl bg-white text-left shadow-[0_1px_0_rgba(20,60,40,0.06),0_8px_24px_rgba(20,60,40,0.06)] transition active:scale-[0.98]"
    >
      <ModelThumb model={model} className="aspect-square w-full" />
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-bambu-muted">
          {model.category}
        </p>
        <h3 className="text-[15px] font-bold leading-snug text-bambu-ink">{model.title}</h3>
        <div className="mt-auto pt-1">
          <BedFitBadge dimensions={model.dimensions} />
        </div>
      </div>
    </button>
  )
}
