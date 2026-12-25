/**
 * Benchmark curated catalog blocklist filtering (mirrors filterCurated hot path).
 * Run: npx tsx scripts/bench-filter-curated.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_BLOCKED_KEYWORDS,
  findBlockedOnNormalized,
  getCompiledBlocklist,
  isDefaultBlockedKeywords,
  normalizeForMatch,
} from '../src/lib/keywordFilter.ts'
import { filterCurated } from '../src/lib/curatedMakerworld.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.join(__dirname, '..')
const jsonPath = path.join(root, 'public', 'curated-makerworld.json')
const rawBuf = fs.readFileSync(jsonPath)
const data = JSON.parse(rawBuf.toString('utf8'))
const models = data.models || []

getCompiledBlocklist(DEFAULT_BLOCKED_KEYWORDS)

function filterKidPath() {
  // Mirrors App.tsx curated path with default keywords (skip blocklist re-scan)
  return filterCurated({
    category: 'toys',
    query: '',
    filament: 'All',
    keywords: DEFAULT_BLOCKED_KEYWORDS,
    hiddenIds: [],
    models,
  }).length
}

function filterWithCustomKeywords() {
  const kw = [...DEFAULT_BLOCKED_KEYWORDS, 'dumpling']
  return filterCurated({
    category: undefined,
    query: '',
    filament: 'All',
    keywords: kw,
    hiddenIds: [],
    models,
  }).length
}

function filterFullRescan() {
  // Worst case: force blocklist on every model (custom keywords)
  let kept = 0
  for (const m of models) {
    const raw = [m.title, m.summary, ...(m.tags || []), m.creator].filter(Boolean).join(' \n ')
    const norm = normalizeForMatch(raw)
    if (findBlockedOnNormalized(norm, raw, DEFAULT_BLOCKED_KEYWORDS) !== null) continue
    kept++
  }
  return kept
}

function median(times) {
  times.sort((a, b) => a - b)
  return times[Math.floor(times.length / 2)]
}

function bench(fn, rounds = 7) {
  fn() // warmup
  const times = []
  let last = 0
  for (let i = 0; i < rounds; i++) {
    const t0 = performance.now()
    last = fn()
    times.push(performance.now() - t0)
  }
  return { medianMs: +median(times).toFixed(2), last }
}

const kid = bench(filterKidPath)
const custom = bench(filterWithCustomKeywords)
const full = bench(filterFullRescan)

const result = {
  models: models.length,
  jsonBytes: rawBuf.length,
  jsonMB: +(rawBuf.length / 1e6).toFixed(3),
  isDefaultKeywords: isDefaultBlockedKeywords(DEFAULT_BLOCKED_KEYWORDS),
  kidPathMedianMs: kid.medianMs,
  kidPathKept: kid.last,
  customKeywordsMedianMs: custom.medianMs,
  fullRescanMedianMs: full.medianMs,
  projected5kKidMs: +((kid.medianMs / models.length) * 5000).toFixed(1),
  projected5kCustomMs: +((custom.medianMs / models.length) * 5000).toFixed(1),
}

console.log(JSON.stringify(result, null, 2))

if (result.projected5kKidMs > 50) {
  console.error('WARN: kid-path 5k projection exceeds 50ms')
  process.exitCode = 2
}
