/**
 * Server-side first-line kid-safe blocklist for MakerWorld proxy routes.
 * Keep in sync with src/data/defaultBlocklist.ts (Parent Mode edits apply client-side only).
 *
 * Intentionally NOT blocked (toy/dummy phone searches must work):
 * dummy, fake, toy, replica, prop, phone, iphone, mockup — matching is token-based,
 * not substring, so these also must not appear as blocked stems that would match them.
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
  // Violence / weapons
  'gun',
  'guns',
  'pistol',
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
  'shoot',
  'shooter',
  'stab',
  'stabbing',
  'warhead',
  'missile',
  'tank-gun',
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

export function normalizeForMatch(input: string): string {
  let s = input.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  s = [...s].map((ch) => LEET_MAP[ch] ?? ch).join('')
  for (let i = 0; i < 8; i++) {
    const next = s.replace(/([a-z0-9])[.\-'*`~]+([a-z0-9])/g, '$1$2')
    if (next === s) break
    s = next
  }
  s = s.replace(/[^a-z]+/g, ' ').replace(/\s+/g, ' ').trim()
  const parts = s.split(' ')
  const out: string[] = []
  let run = ''
  const flush = () => {
    if (run) {
      out.push(run)
      run = ''
    }
  }
  for (const tok of parts) {
    if (tok.length === 1) run += tok
    else {
      flush()
      out.push(tok)
    }
  }
  flush()
  return out.join(' ')
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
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

export function findBlockedKeyword(
  texts: Array<string | undefined | null>,
  keywords: string[] = SERVER_BLOCKED_KEYWORDS,
): string | null {
  const combined = texts.filter(Boolean).join(' \n ')
  if (!combined.trim()) return null
  for (const kw of keywords) {
    if (textMatchesKeyword(combined, kw)) return kw
  }
  return null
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
