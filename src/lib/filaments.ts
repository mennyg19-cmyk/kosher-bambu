/** Primary filament filters shown in the kid UI (A1 mini–friendly). */
export const FILAMENT_FILTERS = ['All', 'PLA', 'PETG', 'TPU'] as const
export type FilamentFilter = (typeof FILAMENT_FILTERS)[number]
export type FilamentType = Exclude<FilamentFilter, 'All'>

const CANON: Array<{ match: RegExp; type: FilamentType }> = [
  { match: /\btpu\b|thermoplastic\s*polyurethane|\bflex(ible)?\b/i, type: 'TPU' },
  { match: /\bpetg\b/i, type: 'PETG' },
  { match: /\bpla\b/i, type: 'PLA' },
]

/** Normalize MakerWorld / free-text filament labels to PLA | PETG | TPU. */
export function normalizeFilamentToken(raw: string): FilamentType | null {
  const s = String(raw || '').trim()
  if (!s) return null
  for (const { match, type } of CANON) {
    if (match.test(s)) return type
  }
  return null
}

export function normalizeFilamentList(
  values: Array<string | null | undefined> | string | null | undefined,
): FilamentType[] {
  const parts = Array.isArray(values)
    ? values
    : String(values || '')
        .split(/[/|,+]+/)
        .map((x) => x.trim())
  const out: FilamentType[] = []
  const seen = new Set<FilamentType>()
  for (const p of parts) {
    const n = normalizeFilamentToken(p || '')
    if (n && !seen.has(n)) {
      seen.add(n)
      out.push(n)
    }
  }
  return out
}

/** Infer filaments from title/tags/summary when MakerWorld omitted plate filament types. */
export function inferFilamentsFromText(
  ...texts: Array<string | null | undefined>
): FilamentType[] {
  const blob = texts.filter(Boolean).join(' \n ')
  return normalizeFilamentList(
    CANON.filter(({ match }) => match.test(blob)).map(({ type }) => type),
  )
}

/**
 * Resolve filaments for a model:
 * 1) explicit plate / metadata types
 * 2) infer from title/tags/summary
 * 3) default rigid A1 mini prints → PLA + PETG (unless TPU was inferred)
 */
export function resolveFilaments(opts: {
  explicit?: Array<string | null | undefined> | string | null
  title?: string
  summary?: string
  tags?: string[]
}): FilamentType[] {
  const fromMeta = normalizeFilamentList(opts.explicit)
  if (fromMeta.length) return fromMeta
  const inferred = inferFilamentsFromText(
    opts.title,
    opts.summary,
    ...(opts.tags ?? []),
  )
  if (inferred.includes('TPU') && inferred.length === 1) return ['TPU']
  if (inferred.length) {
    // If text mentions TPU plus something else, keep the set; else ensure PLA/PETG defaults
    if (inferred.includes('TPU')) return inferred
    const set = new Set<FilamentType>([...inferred, 'PLA', 'PETG'])
    return (['PLA', 'PETG', 'TPU'] as FilamentType[]).filter((t) => set.has(t))
  }
  return ['PLA', 'PETG']
}

export function matchesFilamentFilter(
  filaments: FilamentType[] | string[] | null | undefined,
  filter: FilamentFilter | string | null | undefined,
): boolean {
  if (!filter || filter === 'All') return true
  const want = normalizeFilamentToken(String(filter))
  if (!want) return true
  const list = normalizeFilamentList(filaments)
  if (!list.length) {
    // Unknown → treat as PLA+PETG compatible
    return want === 'PLA' || want === 'PETG'
  }
  return list.includes(want)
}
