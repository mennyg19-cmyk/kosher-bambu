import { fitsA1Mini, formatDims } from '../lib/stlBounds'
import type { ModelDimensions } from '../types'
import { A1_MINI_BED_MM } from '../types'

export function BedFitBadge({ dimensions }: { dimensions: ModelDimensions }) {
  const fits = fitsA1Mini(dimensions, A1_MINI_BED_MM)
  if (fits) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
        <span aria-hidden>✓</span>
        Fits A1 mini · {formatDims(dimensions)}
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
      <span aria-hidden>!</span>
      Exceeds 180 mm · {formatDims(dimensions)}
    </span>
  )
}
