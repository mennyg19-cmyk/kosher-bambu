/**
 * Server-side first-line kid-safe blocklist for MakerWorld proxy routes.
 * Keep in sync with src/data/defaultBlocklist.ts (Parent Mode edits apply client-side only).
 *
 * Intentionally NOT blocked (toy/dummy phone searches must work):
 * dummy, fake, toy, replica, prop, phone, iphone, mockup — matching is token-based,
 * not substring, so these also must not appear as blocked stems that would match them.
 *
 * Toy-gun exception (see TOY_AMBIGUOUS_WEAPON_KEYWORDS): gun/guns/pistol/shoot/shooter
 * are allowed only with clear kid-toy context and no other blocked keyword.
 */
export const SERVER_BLOCKED_KEYWORDS: string[] = [
  // Profanity / crude
  'fuck',
  'fck',
  'fuk',
  'shit',
  'sh1t',
  'asshole',
  'a$$',
  'bastard',
  'bitch',
  'damn',
  'crap',
  'piss',
  'dick',
  'cock',
  'pussy',
  'cunt',
  'whore',
  'slut',
  'bollocks',
  'bugger',
  'wanker',
  'tosser',
  'arsehole',
  // Anatomical / suggestive / adult / NSFW
  'nude',
  'nudes',
  'naked',
  'porn',
  'porno',
  'xxx',
  'nsfw',
  'sexy',
  'sex',
  'sexual',
  'erotic',
  'erotica',
  'boob',
  'boobs',
  'breast',
  'breasts',
  'nipple',
  'nipples',
  'penis',
  'vagina',
  'vulva',
  'genital',
  'genitals',
  'buttocks',
  'thong',
  'lingerie',
  'bikini',
  'onlyfans',
  'hentai',
  'fetish',
  'bdsm',
  'orgasm',
  'masturbat',
  'intercourse',
  'blowjob',
  'handjob',
  'dildo',
  'vibrator',
  'condom',
  'pinup',
  'pin-up',
  'waifu',
  'anime',
  'anime girl',
  'ecchi',
  'lewd',
  'nsfl',
  // Figure / statue / bust (adult-leaning MakerWorld categories)
  'statue',
  'bust',
  'figurine nude',
  'female torso',
  // Violence / weapons (hard — always blocked)
  'rifle',
  'shotgun',
  'firearm',
  'ammo',
  'ammunition',
  'bullet',
  'bullets',
  'knife',
  'knives',
  'dagger',
  'sword',
  'machete',
  'grenade',
  'bomb',
  'bombs',
  'explosive',
  'explosives',
  'weapon',
  'weapons',
  'kill',
  'killing',
  'murder',
  'assassin',
  'blood',
  'bloody',
  'gore',
  'gory',
  'torture',
  'violence',
  'violent',
  'stab',
  'stabbing',
  'warhead',
  'missile',
  'tank-gun',
  // Real firearms / accessories (always blocked)
  'glock',
  'ar15',
  'ak47',
  'silencer',
  'suppressor',
  '9mm',
  // Toy-ambiguous (blocked unless kid-toy context — see findBlockedKeyword)
  'gun',
  'guns',
  'pistol',
  'shoot',
  'shooter',
  // Scary / horror
  'horror',
  'scary',
  'creepy',
  'zombie',
  'skull',
  'skeleton',
  'demon',
  'devil',
  'satan',
  'ghost',
  'haunt',
  // Drugs / alcohol
  'drug',
  'drugs',
  'cocaine',
  'heroin',
  'meth',
  'methamphetamine',
  'cannabis',
  'marijuana',
  'weed',
  'vape',
  'vaping',
  'cigarette',
  'cigarettes',
  'tobacco',
  // Note: bare "alcohol" omitted — MakerWorld print notes often say "isopropyl alcohol"
  'alcoholic',
  'drinking alcohol',
  'beer',
  'vodka',
  'whiskey',
  'whisky',
  'drunk',
  'high-af',
  'bong',
  'joint-weed',
  // Hate / harassment
  'nazi',
  'racist',
  'racism',
  'hate',
  'slur',
]

/** Ambiguous tokens: blocked alone, allowed with kid-toy context (no other hard blocks). */
export const TOY_AMBIGUOUS_WEAPON_KEYWORDS: string[] = [
  'gun',
  'guns',
  'pistol',
  'shoot',
  'shooter',
]

/** Single-token kid-toy context for the toy-gun exception. */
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

/** Multi-word kid-toy context phrases (matched after normalizeForMatch). */
export const TOY_GUN_CONTEXT_PHRASES: string[] = ['rubber band', 'laser tag']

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

/** Single-pass normalize (keep in sync with src/lib/keywordFilter.ts). */
export function normalizeForMatch(input: string): string {
  if (!input) return ''
  let s = input.toLowerCase()
  for (let i = 0; i < s.length; i++) {
    if (s.charCodeAt(i) > 127) {
      s = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      break
    }
  }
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
    if (chars.length && chars[chars.length - 1] !== ' ') chars.push(' ')
  }
  const parts = chars.join('').split(' ')
  const out: string[] = []
  let run = ''
  for (const tok of parts) {
    if (!tok) continue
    if (tok.length === 1) run += tok
    else {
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

/** Digit-safe firearm codes (leet-map would mangle ar15 → aris). */
export const FIREARM_MODEL_CODES: string[] = ['ar15', 'ak47', '9mm']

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

/** Precompiled blocklist — normalize keywords once for O(tokens) matching. */
interface CompiledBlocklist {
  hardExact: Map<string, string>
  hardStems: Array<{ stem: string; original: string }>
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

function compileBlocklist(keywords: string[]): CompiledBlocklist {
  const hardExact = new Map<string, string>()
  const hardStems: Array<{ stem: string; original: string }> = []
  const hardPhrases: Array<{ phrase: string; original: string }> = []
  const ambiguousExact = new Map<string, string>()
  const ambiguousStems: Array<{ stem: string; original: string }> = []
  const ambiguousPhrases: Array<{ phrase: string; original: string }> = []

  for (const original of keywords) {
    const lower = original.toLowerCase().trim()
    if (!lower) continue
    if (FIREARM_MODEL_CODES.includes(lower)) continue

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

function getCompiledBlocklist(keywords: string[]): CompiledBlocklist {
  if (keywords === SERVER_BLOCKED_KEYWORDS) {
    if (!defaultCompiled) defaultCompiled = compileBlocklist(SERVER_BLOCKED_KEYWORDS)
    return defaultCompiled
  }
  const key = keywords.join('\n')
  let compiled = compiledCache.get(key)
  if (!compiled) {
    compiled = compileBlocklist(keywords)
    if (compiledCache.size > 24) compiledCache.clear()
    compiledCache.set(key, compiled)
  }
  return compiled
}

function hasToyGunContextNorm(
  norm: string,
  tokenSet: Set<string>,
  compiled: CompiledBlocklist,
): boolean {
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
  exact: Map<string, string>,
  stems: Array<{ stem: string; original: string }>,
): string | null {
  for (const t of tokens) {
    const hit = exact.get(t)
    if (hit) return hit
  }
  for (const t of tokens) {
    for (const { stem, original } of stems) {
      if (t === stem || t.startsWith(stem)) return original
    }
  }
  return null
}

export function textMatchesKeyword(text: string, keyword: string): boolean {
  const normText = normalizeForMatch(text)
  const normKey = normalizeForMatch(keyword)
  if (!normText || !normKey) return false
  const tokens = normText.split(' ')
  const keyTokens = normKey.split(' ').filter(Boolean)
  if (keyTokens.length === 0) return false
  if (keyTokens.length > 1) {
    return (` ${normText} `).includes(` ${keyTokens.join(' ')} `)
  }
  const key = keyTokens[0]
  if (key.length < 3) return tokens.includes(key)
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
  const compiled = getCompiledBlocklist(SERVER_BLOCKED_KEYWORDS)
  const norm = normalizeForMatch(text)
  const tokenSet = new Set(norm.split(' ').filter(Boolean))
  return hasToyGunContextNorm(norm, tokenSet, compiled)
}

/**
 * Returns the first blocking keyword, or null if allowed.
 * Normalizes combined text once; keywords are compiled/cached.
 */
export function findBlockedKeyword(
  texts: Array<string | undefined | null>,
  keywords: string[] = SERVER_BLOCKED_KEYWORDS,
): string | null {
  const combined = texts.filter(Boolean).join(' \n ')
  if (!combined.trim()) return null

  const compiled = getCompiledBlocklist(keywords)

  const modelHit = findFirearmModelCode(combined)
  if (modelHit && compiled.firearmCodes.has(modelHit)) {
    if (keywords.some((k) => k.toLowerCase() === modelHit)) return modelHit
  }

  const norm = normalizeForMatch(combined)
  if (!norm) return null
  const tokens = norm.split(' ').filter(Boolean)
  const tokenSet = new Set(tokens)
  const padded = ` ${norm} `

  for (const { phrase, original } of compiled.hardPhrases) {
    if (padded.includes(` ${phrase} `)) return original
  }

  const hard = matchExactOrStem(tokens, compiled.hardExact, compiled.hardStems)
  if (hard) return hard

  let ambiguousHit: string | null = null
  for (const { phrase, original } of compiled.ambiguousPhrases) {
    if (padded.includes(` ${phrase} `)) {
      ambiguousHit = original
      break
    }
  }
  if (!ambiguousHit) {
    ambiguousHit = matchExactOrStem(tokens, compiled.ambiguousExact, compiled.ambiguousStems)
  }

  if (!ambiguousHit) return null
  if (hasToyGunContextNorm(norm, tokenSet, compiled)) return null
  return ambiguousHit
}

export function isBlockedText(
  fields: {
    title?: string
    summary?: string
    slug?: string
    tags?: string[]
    creator?: string
    query?: string
  },
  keywords: string[] = SERVER_BLOCKED_KEYWORDS,
): boolean {
  return (
    findBlockedKeyword(
      [
        fields.title,
        fields.summary,
        fields.slug,
        fields.creator,
        fields.query,
        ...(fields.tags ?? []),
      ],
      keywords,
    ) !== null
  )
}
