import { DEFAULT_BLOCKED_KEYWORDS } from '../data/defaultBlocklist'

/**
 * Ambiguous weapon tokens: blocked alone, allowed with kid-toy context when no
 * other blocked keyword is present. Keep in sync with api/_lib/blocklist.ts.
 */
export const TOY_AMBIGUOUS_WEAPON_KEYWORDS: string[] = [
  'gun',
  'guns',
  'pistol',
  'shoot',
  'shooter',
]

export const TOY_GUN_CONTEXT_TOKENS: string[] = [
  'toy',
  'nerf',
  'blaster',
  'rubberband',
  'water',
  'squirt',
  'foam',
  'dart',
  'disc',
  'bubble',
  'cap',
  'mini',
  'kids',
  'play',
  'fidget',
  'elastic',
  'marshmallow',
  'lego',
  'spring',
  'pop',
]

export const TOY_GUN_CONTEXT_PHRASES: string[] = ['rubber band', 'laser tag']

/** Digit-safe firearm codes (leet-map would mangle ar15 → aris). */
export const FIREARM_MODEL_CODES: string[] = ['ar15', 'ak47', '9mm']

const TOY_AMBIGUOUS_SET = new Set(
  TOY_AMBIGUOUS_WEAPON_KEYWORDS.map((k) => k.toLowerCase()),
)

const LEET_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  $: 's',
  '!': 'i',
}

const PUNCT_JOIN = new Set(['.', '-', "'", '*', '`', '~'])

/**
 * Normalize text for matching: lowercase, leetspeak → letters, collapse punctuation.
 * Single-pass (no repeated regex) for iPhone Safari bulk catalog filtering.
 */
export function normalizeForMatch(input: string): string {
  if (!input) return ''
  let s = input.toLowerCase()
  // NFKD only when non-ASCII present (accented titles)
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 127) {
      s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      break
    }
  }

  // One pass: leet map, join letter-punct-letter, non-letters → space
  const chars: string[] = []
  for (let i = 0; i < s.length; i++) {
    let ch = s[i]
    const mapped = LEET_MAP[ch]
    if (mapped !== undefined) ch = mapped
    const code = ch.charCodeAt(0)
    const isLetter = code >= 97 && code <= 122
    if (isLetter) {
      chars.push(ch)
      continue
    }
    if (PUNCT_JOIN.has(ch)) {
      // Skip punct between letters (f.u.c.k → fuck)
      const prev = chars.length ? chars[chars.length - 1] : ''
      const prevLetter = prev >= 'a' && prev <= 'z'
      let j = i + 1
      while (j < s.length && PUNCT_JOIN.has(s[j])) j++
      let next = j < s.length ? s[j] : ''
      const nextMapped = LEET_MAP[next]
      if (nextMapped !== undefined) next = nextMapped
      const nextCode = next.charCodeAt(0)
      const nextLetter = nextCode >= 97 && nextCode <= 122
      if (prevLetter && nextLetter) continue
    }
    // digit or other → space (digits already leet-mapped when applicable)
    if (chars.length && chars[chars.length - 1] !== ' ') chars.push(' ')
  }

  // Split tokens + join runs of single-letter tokens (f u c k → fuck)
  const parts = chars.join('').split(' ')
  const out: string[] = []
  let run = ''
  for (const tok of parts) {
    if (!tok) continue
    if (tok.length === 1) {
      run += tok
    } else {
      if (run) {
        out.push(run)
        run = ''
      }
      out.push(tok)
    }
  }
  if (run) out.push(run)
  return out.join(' ')
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function compactAlnum(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '')
}

export function findFirearmModelCode(text: string): string | null {
  const compact = compactAlnum(text)
  if (!compact) return null
  for (const code of FIREARM_MODEL_CODES) {
    if (compact.includes(code)) return code
  }
  return null
}

/** Precompiled blocklist for O(tokens) matching — normalize keywords once. */
export interface CompiledBlocklist {
  /** Exact tokens (incl. simple plural/suffix variants) → original keyword */
  hardExact: Map<string, string>
  /** Stem prefixes (len>=6) → original keyword */
  hardStems: Array<{ stem: string; original: string }>
  /** Multi-word phrases → original keyword */
  hardPhrases: Array<{ phrase: string; original: string }>
  ambiguousExact: Map<string, string>
  ambiguousStems: Array<{ stem: string; original: string }>
  ambiguousPhrases: Array<{ phrase: string; original: string }>
  toyContextTokens: Set<string>
  toyContextPhrases: string[]
  firearmCodes: Set<string>
}

function addExactVariants(map: Map<string, string>, key: string, original: string): void {
  if (!map.has(key)) map.set(key, original)
  if (key.length < 3) return
  for (const suf of ['s', 'es', 'ed', 'ing'] as const) {
    const v = key + suf
    if (!map.has(v)) map.set(v, original)
  }
}

export function compileBlocklist(keywords: string[]): CompiledBlocklist {
  const hardExact = new Map<string, string>()
  const hardStems: Array<{ stem: string; original: string }> = []
  const hardPhrases: Array<{ phrase: string; original: string }> = []
  const ambiguousExact = new Map<string, string>()
  const ambiguousStems: Array<{ stem: string; original: string }> = []
  const ambiguousPhrases: Array<{ phrase: string; original: string }> = []

  for (const original of keywords) {
    const lower = original.toLowerCase().trim()
    if (!lower) continue
    if (FIREARM_MODEL_CODES.includes(lower)) continue // handled via compact alnum

    const normKey = normalizeForMatch(original)
    const keyTokens = normKey.split(' ').filter(Boolean)
    if (keyTokens.length === 0) continue

    const ambiguous = keyTokens.length === 1 && TOY_AMBIGUOUS_SET.has(keyTokens[0])

    if (keyTokens.length > 1) {
      const phrase = keyTokens.join(' ')
      if (ambiguous) ambiguousPhrases.push({ phrase, original })
      else hardPhrases.push({ phrase, original })
      continue
    }

    const key = keyTokens[0]
    const isStem =
      key.length >= 6 && !key.endsWith('s') && !key.endsWith('e') && !key.endsWith('y')

    if (ambiguous) {
      if (isStem) ambiguousStems.push({ stem: key, original })
      addExactVariants(ambiguousExact, key, original)
    } else if (isStem) {
      hardStems.push({ stem: key, original })
      // also allow exact stem token
      if (!hardExact.has(key)) hardExact.set(key, original)
    } else {
      addExactVariants(hardExact, key, original)
    }
  }

  return {
    hardExact,
    hardStems,
    hardPhrases,
    ambiguousExact,
    ambiguousStems,
    ambiguousPhrases,
    toyContextTokens: new Set(TOY_GUN_CONTEXT_TOKENS),
    toyContextPhrases: TOY_GUN_CONTEXT_PHRASES.map((p) => normalizeForMatch(p)),
    firearmCodes: new Set(FIREARM_MODEL_CODES),
  }
}

const compiledCache = new Map<string, CompiledBlocklist>()
let defaultCompiled: CompiledBlocklist | null = null

function cacheKeyFor(keywords: string[]): string {
  // Fast path: default list identity
  if (keywords === DEFAULT_BLOCKED_KEYWORDS) return '__default__'
  return keywords.join('\n')
}

export function getCompiledBlocklist(keywords: string[]): CompiledBlocklist {
  if (keywords === DEFAULT_BLOCKED_KEYWORDS) {
    if (!defaultCompiled) defaultCompiled = compileBlocklist(DEFAULT_BLOCKED_KEYWORDS)
    return defaultCompiled
  }
  const key = cacheKeyFor(keywords)
  let compiled = compiledCache.get(key)
  if (!compiled) {
    compiled = compileBlocklist(keywords)
    if (compiledCache.size > 24) compiledCache.clear()
    compiledCache.set(key, compiled)
  }
  return compiled
}

function hasToyGunContextNorm(norm: string, tokenSet: Set<string>, compiled: CompiledBlocklist): boolean {
  if (!norm) return false
  const padded = ` ${norm} `
  for (const phrase of compiled.toyContextPhrases) {
    if (phrase && padded.includes(` ${phrase} `)) return true
  }
  if (tokenSet.has('rubber') && tokenSet.has('band')) return true
  if (tokenSet.has('laser') && tokenSet.has('tag')) return true
  for (const tok of compiled.toyContextTokens) {
    if (tokenSet.has(tok)) return true
  }
  return false
}

function matchExactOrStem(
  tokens: string[],
  tokenSet: Set<string>,
  exact: Map<string, string>,
  stems: Array<{ stem: string; original: string }>,
): string | null {
  for (const t of tokens) {
    const hit = exact.get(t)
    if (hit) return hit
  }
  if (stems.length) {
    for (const t of tokens) {
      for (const { stem, original } of stems) {
        if (t === stem || t.startsWith(stem)) return original
      }
    }
  }
  // silence unused for short-key path that only used tokenSet
  void tokenSet
  return null
}

/**
 * Word-boundary aware match against a keyword (kept for unit tests / Parent Mode).
 * Prefer findBlockedKeyword / isBlockedContent for bulk filtering (compiled path).
 */
export function textMatchesKeyword(text: string, keyword: string): boolean {
  const normText = normalizeForMatch(text)
  const normKey = normalizeForMatch(keyword)
  if (!normText || !normKey) return false

  const tokens = normText.split(' ')
  const keyTokens = normKey.split(' ').filter(Boolean)
  if (keyTokens.length === 0) return false

  if (keyTokens.length > 1) {
    const phrase = keyTokens.join(' ')
    return (` ${normText} `).includes(` ${phrase} `)
  }

  const key = keyTokens[0]
  if (key.length < 3) {
    return tokens.includes(key)
  }

  if (key.length >= 6 && !key.endsWith('s') && !key.endsWith('e') && !key.endsWith('y')) {
    return tokens.some((t) => t === key || t.startsWith(key))
  }

  const re = new RegExp(`^${escapeRegex(key)}(s|es|ed|ing)?$`)
  return tokens.some((t) => re.test(t))
}

export function isToyAmbiguousWeaponKeyword(keyword: string): boolean {
  const keyTokens = normalizeForMatch(keyword).split(' ').filter(Boolean)
  return keyTokens.length === 1 && TOY_AMBIGUOUS_SET.has(keyTokens[0])
}

export function hasToyGunContext(text: string): boolean {
  const compiled = getCompiledBlocklist(DEFAULT_BLOCKED_KEYWORDS)
  const norm = normalizeForMatch(text)
  const tokenSet = new Set(norm.split(' ').filter(Boolean))
  return hasToyGunContextNorm(norm, tokenSet, compiled)
}

/**
 * Hot path: match against an already-normalized blob (+ raw text for firearm codes).
 * Used by catalog filters so each model is normalized at most once (then cached).
 */
export function findBlockedOnNormalized(
  norm: string,
  rawForFirearm: string,
  keywords: string[],
): string | null {
  if (!norm && !rawForFirearm.trim()) return null
  const compiled = getCompiledBlocklist(keywords)

  const modelHit = findFirearmModelCode(rawForFirearm)
  if (modelHit && compiled.firearmCodes.has(modelHit)) {
    if (keywords.some((k) => k.toLowerCase() === modelHit)) return modelHit
  }

  if (!norm) return null
  const tokens = norm.split(' ')
  // norm has no empty tokens if produced by normalizeForMatch
  const tokenSet = new Set(tokens)
  const padded = ` ${norm} `

  for (const { phrase, original } of compiled.hardPhrases) {
    if (padded.includes(` ${phrase} `)) return original
  }

  const hard = matchExactOrStem(tokens, tokenSet, compiled.hardExact, compiled.hardStems)
  if (hard) return hard

  let ambiguousHit: string | null = null
  for (const { phrase, original } of compiled.ambiguousPhrases) {
    if (padded.includes(` ${phrase} `)) {
      ambiguousHit = original
      break
    }
  }
  if (!ambiguousHit) {
    ambiguousHit = matchExactOrStem(
      tokens,
      tokenSet,
      compiled.ambiguousExact,
      compiled.ambiguousStems,
    )
  }

  if (!ambiguousHit) return null
  if (hasToyGunContextNorm(norm, tokenSet, compiled)) return null
  return ambiguousHit
}

/**
 * Returns the first blocking keyword, or null if allowed.
 * Toy-ambiguous weapons (gun/guns/pistol/shoot/shooter) are allowed when the
 * text has clear kid-toy context and no hard-blocked keyword is present.
 *
 * Performance: normalizes `combined` once; keywords are compiled/cached.
 */
export function findBlockedKeyword(
  texts: Array<string | undefined | null>,
  keywords: string[],
): string | null {
  const combined = texts.filter(Boolean).join(' \n ')
  if (!combined.trim()) return null
  return findBlockedOnNormalized(normalizeForMatch(combined), combined, keywords)
}

export function isBlockedContent(
  fields: {
    title?: string
    description?: string
    tags?: string[]
    category?: string
    filename?: string
    query?: string
  },
  keywords: string[] = DEFAULT_BLOCKED_KEYWORDS,
): boolean {
  return (
    findBlockedKeyword(
      [
        fields.title,
        fields.description,
        fields.category,
        fields.filename,
        fields.query,
        ...(fields.tags ?? []),
      ],
      keywords,
    ) !== null
  )
}

let defaultKeywordsFingerprint = ''

/** True when `keywords` is the built-in default list (by reference or content). */
export function isDefaultBlockedKeywords(keywords: string[]): boolean {
  if (keywords === DEFAULT_BLOCKED_KEYWORDS) return true
  if (keywords.length !== DEFAULT_BLOCKED_KEYWORDS.length) return false
  if (!defaultKeywordsFingerprint) {
    defaultKeywordsFingerprint = DEFAULT_BLOCKED_KEYWORDS.join('\0')
  }
  // Parent Mode persists a copy — compare contents without sorting (stable order)
  return keywords.join('\0') === defaultKeywordsFingerprint
}

export { DEFAULT_BLOCKED_KEYWORDS }
