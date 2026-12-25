/** Primary filament filters (A1 mini–friendly). Keep in sync with src/lib/filaments.ts */
export type FilamentType = 'PLA' | 'PETG' | 'TPU'

const CANON: Array<{ match: RegExp; type: FilamentType }> = [
  { match: /\btpu\b|thermoplastic\s*polyurethane|\bflex(ible)?\b/i, type: 'TPU' },
  { match: /\bpetg\b/i, type: 'PETG' },
  { match: /\bpla\b/i, type: 'PLA' },
]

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

export function inferFilamentsFromText(
  ...texts: Array<string | null | undefined>
): FilamentType[] {
  const blob = texts.filter(Boolean).join(' \n ')
  return normalizeFilamentList(
    CANON.filter(({ match }) => match.test(blob)).map(({ type }) => type),
  )
}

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
    if (inferred.includes('TPU')) return inferred
    const set = new Set<FilamentType>([...inferred, 'PLA', 'PETG'])
    return (['PLA', 'PETG', 'TPU'] as FilamentType[]).filter((t) => set.has(t))
  }
  return ['PLA', 'PETG']
}

export function matchesFilamentFilter(
  filaments: FilamentType[] | string[] | null | undefined,
  filter: string | null | undefined,
): boolean {
  if (!filter || filter === 'All') return true
  const want = normalizeFilamentToken(String(filter))
  if (!want) return true
  const list = normalizeFilamentList(filaments)
  if (!list.length) return want === 'PLA' || want === 'PETG'
  return list.includes(want)
}

/** Thingiverse: fold filament into the upstream search term when useful. */
export function thingiverseTermWithFilament(term: string, filament?: string | null): string {
  const f = normalizeFilamentToken(filament || '')
  if (!f) return term
  const lower = term.toLowerCase()
  if (lower.includes(f.toLowerCase())) return term
  return `${term} ${f}`.trim()
}
