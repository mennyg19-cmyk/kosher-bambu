import type { ModelRecord } from '../types'

const CATEGORY_HUE: Record<string, string> = {
  'Toys & Fidgets': '#00AE42',
  'Desk & Organizers': '#1E90FF',
  'Puzzles & Games': '#F4C430',
  'Miniatures & Vehicles': '#FF7A18',
  'Clips & Holders': '#5B8C7A',
  Custom: '#6B7C93',
}

/** Lightweight isometric SVG thumbnail — smooth scrolling on iPhone Safari. */
export function ModelThumb({ model, className }: { model: ModelRecord; className?: string }) {
  const color = CATEGORY_HUE[model.category] ?? '#00AE42'
  const { width: w, depth: d, height: h } = model.dimensions
  const max = Math.max(w, d, h, 1)
  const sx = (w / max) * 36
  const sy = (d / max) * 36
  const sz = (h / max) * 40

  // Simple isometric box representing relative proportions
  const cx = 50
  const cy = 62
  const top = [
    [cx, cy - sz],
    [cx + sx, cy - sz + sy * 0.5],
    [cx + sx - sy, cy - sz + sy],
    [cx - sy, cy - sz + sy * 0.5],
  ]
  const left = [
    [cx - sy, cy - sz + sy * 0.5],
    [cx + sx - sy, cy - sz + sy],
    [cx + sx - sy, cy + sy],
    [cx - sy, cy + sy * 0.5],
  ]
  const right = [
    [cx + sx - sy, cy - sz + sy],
    [cx + sx, cy - sz + sy * 0.5],
    [cx + sx, cy + sy * 0.5],
    [cx + sx - sy, cy + sy],
  ]

  const poly = (pts: number[][]) => pts.map((p) => p.join(',')).join(' ')

  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      aria-hidden
      role="img"
    >
      <defs>
        <linearGradient id={`g-${model.id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#eef6f0" />
          <stop offset="100%" stopColor="#d8e8de" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" rx="18" fill={`url(#g-${model.id})`} />
      {/* bed hint */}
      <polygon
        points="20,72 50,88 80,72 50,56"
        fill="#cfe0d5"
        opacity="0.7"
      />
      <polygon points={poly(top)} fill={color} opacity="0.95" />
      <polygon points={poly(left)} fill={color} opacity="0.7" />
      <polygon points={poly(right)} fill={color} opacity="0.55" />
    </svg>
  )
}
