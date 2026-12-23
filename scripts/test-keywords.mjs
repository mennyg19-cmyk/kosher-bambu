/** Quick checks mirroring src/lib/keywordFilter.ts — run: node scripts/test-keywords.mjs */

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
if (failed) {
  console.error(`\n${failed} failed`)
  process.exit(1)
}
console.log('\nAll keyword checks passed.')
