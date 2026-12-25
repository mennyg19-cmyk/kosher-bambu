/** Keyword + toy-gun exception checks — run: node scripts/test-keywords.mjs */

const LEET_MAP = {
  0: 'o',
  1: 'i',
  3: 'e',
  4: 'a',
  5: 's',
  7: 't',
  8: 'b',
  '@': 'a',
  $: 's',
  '!': 'i',
}

const TOY_AMBIGUOUS = new Set(['gun', 'guns', 'pistol', 'shoot', 'shooter'])
const TOY_CONTEXT_TOKENS = new Set([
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
])
const TOY_CONTEXT_PHRASES = ['rubber band', 'laser tag']

function normalizeForMatch(input) {
  let s = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
  s = [...s].map((ch) => LEET_MAP[ch] ?? ch).join('')
  for (let i = 0; i < 8; i++) {
    const next = s.replace(/([a-z0-9])[.\-'*`~]+([a-z0-9])/g, '$1$2')
    if (next === s) break
    s = next
  }
  s = s.replace(/[^a-z]+/g, ' ')
  s = s.replace(/\s+/g, ' ').trim()
  const parts = s.split(' ')
  const out = []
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

const FIREARM_MODEL_CODES = ['ar15', 'ak47', '9mm']

function findFirearmModelCode(text) {
  const compact = text.toLowerCase().replace(/[^a-z0-9]+/g, '')
  for (const code of FIREARM_MODEL_CODES) {
    if (compact.includes(code)) return code
  }
  return null
}

function textMatchesKeyword(text, keyword) {
  const normText = normalizeForMatch(text)
  const normKey = normalizeForMatch(keyword)
  if (!normText || !normKey) return false
  const tokens = normText.split(' ')
  const keyTokens = normKey.split(' ').filter(Boolean)
  if (keyTokens.length > 1) {
    return (` ${normText} `).includes(` ${keyTokens.join(' ')} `)
  }
  const key = keyTokens[0]
  if (key.length < 3) return tokens.includes(key)
  if (key.length >= 6 && !key.endsWith('s') && !key.endsWith('e') && !key.endsWith('y')) {
    return tokens.some((t) => t === key || t.startsWith(key))
  }
  const re = new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(s|es|ed|ing)?$`)
  return tokens.some((t) => re.test(t))
}

function hasToyGunContext(text) {
  const norm = normalizeForMatch(text)
  if (!norm) return false
  const padded = ` ${norm} `
  for (const phrase of TOY_CONTEXT_PHRASES) {
    const p = normalizeForMatch(phrase)
    if (p && padded.includes(` ${p} `)) return true
  }
  const tokens = new Set(norm.split(' ').filter(Boolean))
  if (tokens.has('rubber') && tokens.has('band')) return true
  if (tokens.has('laser') && tokens.has('tag')) return true
  for (const tok of TOY_CONTEXT_TOKENS) {
    if (tokens.has(tok)) return true
  }
  return false
}

function findBlockedKeyword(text, keywords) {
  const combined = text
  if (!combined.trim()) return null
  const modelHit = findFirearmModelCode(combined)
  if (modelHit && keywords.some((k) => k.toLowerCase() === modelHit)) {
    return modelHit
  }
  let ambiguousHit = null
  for (const kw of keywords) {
    if (FIREARM_MODEL_CODES.includes(kw.toLowerCase())) continue
    if (!textMatchesKeyword(combined, kw)) continue
    const key = normalizeForMatch(kw).split(' ').filter(Boolean)
    if (key.length === 1 && TOY_AMBIGUOUS.has(key[0])) {
      if (!ambiguousHit) ambiguousHit = kw
      continue
    }
    return kw
  }
  if (!ambiguousHit) return null
  if (hasToyGunContext(combined)) return null
  return ambiguousHit
}

function isBlocked(text, keywords) {
  return findBlockedKeyword(text, keywords) !== null
}

const fs = await import('fs')
const blocklistTs = fs.readFileSync(new URL('../api/_lib/blocklist.ts', import.meta.url), 'utf8')
const start = blocklistTs.indexOf('export const SERVER_BLOCKED_KEYWORDS')
const assign = blocklistTs.indexOf('=', start)
const bracket = blocklistTs.indexOf('[', assign)
let depth = 0
let end = -1
for (let i = bracket; i < blocklistTs.length; i++) {
  const ch = blocklistTs[i]
  if (ch === '[') depth++
  else if (ch === ']') {
    depth--
    if (depth === 0) {
      end = i
      break
    }
  }
}
const chunk = blocklistTs.slice(bracket, end + 1)
const SERVER_KEYWORDS = [...chunk.matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] || m[2])
if (SERVER_KEYWORDS.length < 40) {
  console.error('FAIL: could not parse SERVER_BLOCKED_KEYWORDS (got', SERVER_KEYWORDS.length, ')')
  process.exit(1)
}

const cases = [
  ['pencil cup', 'pen', false],
  ['pencil', 'pen', false],
  ['class project', 'ass', false],
  ['coaster', 'cock', false],
  ['gun model', 'gun', true],
  ['shotgun shell toy', 'gun', false],
  ['a pistol', 'pistol', true],
  ['f u c k', 'fuck', true],
  ['f.u.c.k', 'fuck', true],
  ['Hex Pencil Cup', 'sex', false],
  ['s3xy model', 'sexy', true],
]

/** Queries that must never be blocked (toy / dummy phone catalog). */
const allowQueries = [
  'dummy',
  'fake',
  'toy',
  'replica',
  'prop',
  'phone',
  'iphone',
  'mockup',
  'dummy iphone',
  'fake iphone',
  'toy iphone',
  'iphone 16 dummy',
  'iphone 15 dummy',
  'iphone 17 dummy',
  'iphone mockup',
  'Dummy iPhone Model',
]

/** Toy-gun titles/queries — must be ALLOWED (ambiguous + toy context, no hard block). */
const allowToyGuns = [
  'toy gun',
  'Toy Gun Kids Print',
  'rubber band gun',
  'rubberband gun',
  'water gun',
  'squirt gun',
  'nerf blaster',
  'foam dart pistol',
  'disc shooter',
  'bubble gun',
  'marshmallow shooter',
  'elastic band gun',
  'lego gun',
  'mini foam pistol',
  'kids play gun',
  'cap gun toy',
  'spring shooter fidget',
  'laser tag blaster pistol',
]

/** Murder / real firearms / bare gun — must be BLOCKED. */
const blockHard = [
  'murder',
  'assassin',
  'glock',
  'ar15',
  'ak47',
  'shotgun',
  'rifle',
  'silencer',
  'suppressor',
  '9mm',
  'gun',
  'guns',
  'pistol',
  'shooter',
  'toy gun murder',
  'assassin pistol toy',
  'glock toy',
  'rifle kids',
  'firearm',
  'ammo box',
]

let failed = 0
for (const [text, kw, expect] of cases) {
  const got = textMatchesKeyword(text, kw)
  if (got !== expect) {
    failed++
    console.error(`FAIL: "${text}" ~ "${kw}" expected ${expect} got ${got}`)
  } else {
    console.log(`OK: "${text}" ~ "${kw}" => ${got}`)
  }
}
for (const q of allowQueries) {
  const hit = findBlockedKeyword(q, SERVER_KEYWORDS)
  if (hit) {
    failed++
    console.error(`FAIL: allow-query ${JSON.stringify(q)} blocked by ${JSON.stringify(hit)}`)
  } else {
    console.log(`OK: allow-query ${JSON.stringify(q)} not blocked`)
  }
}

for (const q of allowToyGuns) {
  const hit = findBlockedKeyword(q, SERVER_KEYWORDS)
  if (hit) {
    failed++
    console.error(`FAIL: allow-toy-gun ${JSON.stringify(q)} blocked by ${JSON.stringify(hit)}`)
  } else {
    console.log(`OK: allow-toy-gun ${JSON.stringify(q)}`)
  }
}

for (const q of blockHard) {
  const hit = findBlockedKeyword(q, SERVER_KEYWORDS)
  if (!hit) {
    failed++
    console.error(`FAIL: block-hard ${JSON.stringify(q)} was allowed`)
  } else {
    console.log(`OK: block-hard ${JSON.stringify(q)} blocked by ${JSON.stringify(hit)}`)
  }
}

// Sanity: isBlocked helpers
if (isBlocked('toy gun', SERVER_KEYWORDS)) {
  failed++
  console.error('FAIL: isBlocked("toy gun") should be false')
}
if (!isBlocked('gun', SERVER_KEYWORDS)) {
  failed++
  console.error('FAIL: isBlocked("gun") should be true')
}

// Required hard terms must exist in SERVER_KEYWORDS
for (const must of [
  'murder',
  'assassin',
  'glock',
  'ar15',
  'ak47',
  'silencer',
  'suppressor',
  '9mm',
  'rifle',
  'shotgun',
  'firearm',
]) {
  if (!SERVER_KEYWORDS.includes(must)) {
    failed++
    console.error(`FAIL: SERVER_BLOCKED_KEYWORDS missing ${must}`)
  }
}

if (failed) {
  console.error(`\n${failed} failed`)
  process.exit(1)
}
console.log('\nAll keyword checks passed.')
