/** Kid-safety filter tests, run against the code the app ships: npm run test:keywords */
import { isBlockedModelId } from '../api/_lib/blockedModels.ts'
import {
  findBlockedKeyword,
  isFlaggedMature,
  isUnreadableTitle,
  SERVER_BLOCKED_KEYWORDS,
} from '../api/_lib/blocklist.ts'
import { toCleanHit } from '../api/_lib/makerworld.ts'
import { parseSearchHits } from '../api/_lib/pinshape.ts'
import { toCleanTvHit } from '../api/_lib/thingiverse.ts'
import {
  DEFAULT_BLOCKED_KEYWORDS,
  isBlockedContent,
  mergeSavedKeywords,
} from '../src/lib/keywordFilter.ts'

const mustBlock = {
  'reported leak': ['butt pencil', 'Butt pencil', 'booty', 'Booty Call Pencil Holder', 'Pencil through the finger', 'Pencil through the finger!'],
  'body and suggestive': ['butt', 'butts', 'bum', 'tush', 'buttocks', 'boobs', 'breasts', 'sexy-vase', 'naked-lady-vase', 'body vase', 'woman planter', 'Lady Silhouette', 'bikini', 'lingerie', 'pin-up girl', 'thicc', 'twerk', 'torso'],
  'crude humor': ['poop', 'fart', 'middle finger', 'pee', 'toilet humor'],
  'gore and violence': ['murder', 'assassin', 'severed finger', 'decapitated', 'guillotine', 'finger through', 'bloody hand'],
  profanity: ['fuck', 'f u c k', 'f.u.c.k', 'shit', 'badass', 'bitch'],
  evasion: ['ButtPencil', 'buttpencil', 'butt_pencil', 'butt-pencil', 'butt.pencil', 'BUTT  PENCIL', 'b00ty', 'b0oty', 'boooty', 'bigbooty', 's3xy model', 'sexy!', 'b.u.t.t'],
  'other languages': ['nackt', 'culo', '屁股', '性感', 'жопа', 'ישבן'],
  'real weapons': ['glock', 'ar15', 'AR-15', 'ak47', 'shotgun', 'rifle', 'silencer', 'suppressor', '9mm', 'firearm', 'ammo box', 'glock toy', 'rifle kids', 'assassin pistol toy', 'toy gun murder'],
  'gun without toy context': ['gun', 'guns', 'pistol', 'shooter', 'gun model'],
}

const mustAllow = {
  'looks like a blocked word': ['button', 'buttons', 'push button box', 'butter', 'butter dish', 'peanut butter', 'butterfly', 'butterflies', 'Butterfly Clip', 'buttress', 'rebuttal', 'Scunthorpe', 'class project', 'glass', 'brass gear', 'grass', 'compass', 'bass guitar', 'assembly', 'coaster', 'peacock', 'cockpit', 'Hex Pencil Cup', 'Essex', 'pencil cup', 'analog clock', 'canal boat', 'titanium', 'album', 'bumper car', 'bumblebee', 'skill game', 'grape', 'drapes', 'therapist', 'cucumber', 'document', 'Kraftwerk', 'Maßstab 1:10', 'speed', 'peek'],
  'safe phrases': ['killer whale', 'wire stripper', 'fanny pack', 'wiener dog'],
  'kid searches': ['fidget toy', 'dragon', 'pencil holder', 'desk organizer', 'flexi cat', 'girl doll', 'flower vase', 'finger puppet', 'princess castle', 'hand spinner', '1x1x1 cube', '19mm bearing', '6 x 9 mm magnet'],
  'dummy phones': ['dummy', 'fake', 'toy', 'replica', 'prop', 'phone', 'iphone', 'mockup', 'dummy iphone', 'fake iphone', 'iphone 17 dummy', 'Dummy iPhone Model'],
  'toy guns': ['toy gun', 'Toy Gun Kids Print', 'rubber band gun', 'rubberband gun', 'water gun', 'squirt gun', 'nerf blaster', 'foam dart pistol', 'disc shooter', 'bubble gun', 'marshmallow shooter', 'elastic band gun', 'lego gun', 'cap gun toy', 'laser tag blaster pistol'],
}

let failed = 0
let passed = 0
function check(name, ok, detail = '') {
  if (ok) passed++
  else {
    failed++
    console.error(`FAIL: ${name} ${detail}`)
  }
}

for (const [group, texts] of Object.entries(mustBlock)) {
  for (const t of texts) {
    check(`block (${group})`, findBlockedKeyword([t]) !== null, JSON.stringify(t))
    check(`block in browser (${group})`, isBlockedContent({ query: t }), JSON.stringify(t))
  }
}
for (const [group, texts] of Object.entries(mustAllow)) {
  for (const t of texts) {
    const hit = findBlockedKeyword([t])
    check(`allow (${group})`, hit === null, `${JSON.stringify(t)} blocked by ${JSON.stringify(hit)}`)
  }
}

const mw = { id: 1, title: 'Cute Cat', slug: 'cute-cat', cover: 'c.png', tags: ['cat'], nsfw: false }
check('makerworld keeps a safe hit', toCleanHit(mw) !== null)
for (const [name, patch] of Object.entries({
  title: { title: 'Booty Call Pencil Holder' },
  slug: { slug: 'butt-pencil' },
  tag: { tags: ['sexy'] },
  creator: { designCreator: { name: 'BigBootyPrints' } },
  'translated title': { titleTranslated: 'Butt pen holder' },
  'nsfw flag': { nsfw: true },
  'mature tag': { tags: ['Mature'] },
  'unreadable title': { title: '旗袍花瓶' },
  'removed model': { id: 2970875 },
})) {
  check(`makerworld drops by ${name}`, toCleanHit({ ...mw, ...patch }) === null)
}

const tv = { id: 1, name: 'Cute Cat', thumbnail: 'c.png', tags: [{ name: 'cat' }] }
check('thingiverse keeps a safe hit', toCleanTvHit(tv) !== null)
check('thingiverse drops by title', toCleanTvHit({ ...tv, name: 'Pencil through the finger!' }) === null)
check('thingiverse drops by flag', toCleanTvHit({ ...tv, is_nsfw: true }) === null)
check('thingiverse drops by tag', toCleanTvHit({ ...tv, tags: [{ name: 'NSFW' }] }) === null)

const psCard = (id, title, extra = '') =>
  `<div class="card card-item"><a href="/items/${id}-x"></a><img alt="${title}" src="//assets.pinshape.com/uploads/image/file/1/container_a.png"><span class="price-badge">Free</span>${extra}`
check('pinshape keeps a safe card', parseSearchHits(psCard(1, 'Cute Cat')).length === 1)
check('pinshape drops by title', parseSearchHits(psCard(1, 'Booty planter')).length === 0)
check('pinshape drops by badge', parseSearchHits(psCard(1, 'Cute Cat', '<i class="nsfw-badge">')).length === 0)
check('pinshape drops a removed model', parseSearchHits(psCard(5777, 'Action Figure')).length === 0)

check('mature category', isFlaggedMature({ categories: [{ name: 'Adult' }] }))
check('adult supervision is not a mature tag', !isFlaggedMature({ tags: ['adult supervision'] }))
check('latin title is readable', !isUnreadableTitle('Flexi Dragon 龙'))
check('removed id only applies to its source', !isBlockedModelId('makerworld', 5777))

check('server and browser share one list', DEFAULT_BLOCKED_KEYWORDS === SERVER_BLOCKED_KEYWORDS)
check('no saved list uses defaults', mergeSavedKeywords(null, null) === DEFAULT_BLOCKED_KEYWORDS)
const old = mergeSavedKeywords(['gun', 'dumpling'], null)
check('old saved list gains new words', old.includes('booty') && old.includes('dumpling'))
const withoutGhost = DEFAULT_BLOCKED_KEYWORDS.filter((k) => k !== 'ghost')
check(
  'a word the parent removed stays removed',
  !mergeSavedKeywords(withoutGhost, DEFAULT_BLOCKED_KEYWORDS).includes('ghost'),
)

console.log(`${passed} passed, ${failed} failed (${SERVER_BLOCKED_KEYWORDS.length} blocked terms)`)
if (failed) process.exit(1)
