import { DEFAULT_BLOCKED_KEYWORDS } from '../data/defaultBlocklist'

const LEET_MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '8': 'b',
  '@': 'a',
  '$': 's',
  '!': 'i',
}

/** Normalize text for matching: lowercase, leetspeak → letters, collapse punctuation. */
export function normalizeForMatch(input: string): string {
  let s = input.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  s = [...s].map((ch) => LEET_MAP[ch] ?? ch).join('')
  // Join letter runs split by punctuation/symbols (f.u.c.k → fuck, s3x! → sex)
  // without gluing separate words (keeps spaces/underscores as breaks via later step)
  for (let i = 0; i < 8; i++) {
    const next = s.replace(/([a-z0-9])[.\-'*`~]+([a-z0-9])/g, '$1$2')
    if (next === s) break
    s = next
  }
  // Remaining non-letters become spaces so word boundaries still work
  s = s.replace(/[^a-z]+/g, ' ')
  s = s.replace(/\s+/g, ' ').trim()
  // Join runs of single-letter tokens (f u c k → fuck) without merging normal words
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
    if (tok.length === 1) {
      run += tok
    } else {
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

/**
 * Word-boundary aware match against a keyword.
 * Keywords ending with a partial stem (e.g. "masturbat") use prefix matching
 * inside a word token; full keywords require whole-token match.
 */
export function textMatchesKeyword(text: string, keyword: string): boolean {
  const normText = normalizeForMatch(text)
  const normKey = normalizeForMatch(keyword)
  if (!normText || !normKey) return false

  const tokens = normText.split(' ')
  const keyTokens = normKey.split(' ').filter(Boolean)
  if (keyTokens.length === 0) return false

  // Multi-word phrase: look for consecutive tokens
  if (keyTokens.length > 1) {
    const phrase = keyTokens.join(' ')
    return (` ${normText} `).includes(` ${phrase} `)
  }

  const key = keyTokens[0]
  // Short keys (< 3) are exact token only to avoid false positives
  if (key.length < 3) {
    return tokens.includes(key)
  }

  // Stem-style keywords (explicitly short stems ending without common suffixes)
  // match as prefix of a token when key length >= 6
  if (key.length >= 6 && !key.endsWith('s') && !key.endsWith('e') && !key.endsWith('y')) {
    return tokens.some((t) => t === key || t.startsWith(key))
  }

  // Exact token match, allowing simple plural/suffix on the keyword itself
  const re = new RegExp(`^${escapeRegex(key)}(s|es|ed|ing)?$`)
  return tokens.some((t) => re.test(t))
}

export function findBlockedKeyword(
  texts: Array<string | undefined | null>,
  keywords: string[],
): string | null {
  const combined = texts.filter(Boolean).join(' \n ')
  if (!combined.trim()) return null
  for (const kw of keywords) {
    if (textMatchesKeyword(combined, kw)) return kw
  }
  return null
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

export { DEFAULT_BLOCKED_KEYWORDS }
