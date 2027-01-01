/**
 * Kid-safe blocklist and matcher: the single source of truth for the server routes (api/*),
 * the browser (src/lib/keywordFilter.ts re-exports it) and the catalog scripts.
 *
 * Product rule: the child must never see crude, anatomical, suggestive, violent, gory, profane
 * or adult content. When in doubt, block.
 *
 * Intentionally NOT blocked (toy/dummy phone searches must work):
 * dummy, fake, toy, replica, prop, phone, iphone, mockup.
 *
 * Toy-gun exception (see TOY_AMBIGUOUS_WEAPON_KEYWORDS): gun/guns/pistol/shoot/shooter
 * are allowed only with clear kid-toy context and no other blocked keyword.
 *
 * The Python scripts read this array with a regex: keep it one literal list of quoted strings,
 * with no apostrophes or quotes inside its comments.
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
  // Body parts / buttocks (plus fused forms, see SHORT_STEMS)
  'butt',
  'buttock',
  'booty',
  'booties',
  'butthole',
  'buttcheek',
  'buttplug',
  'dickbutt',
  'bum',
  'bumhole',
  'ass',
  'arse',
  'jackass',
  'dumbass',
  'badass',
  'smartass',
  'fatass',
  'hardass',
  'asshat',
  'asswipe',
  'anus',
  'anal',
  'rectum',
  'rectal',
  'proctologist',
  'tush',
  'tushy',
  'tushie',
  'tuchus',
  'tuches',
  'tochus',
  'fanny',
  'rump',
  'glutes',
  'gluteus',
  'moobs',
  'booby',
  'titty',
  'titties',
  'tit',
  'tits',
  'bosom',
  'areola',
  'cleavage',
  'crotch',
  'groin',
  'pubic',
  'phallic',
  'phallus',
  'schlong',
  'pecker',
  'testicle',
  'scrotum',
  'ballsack',
  'nutsack',
  'deez nuts',
  'boner',
  'erection',
  'vaginal',
  'vulvar',
  'vulvormen',
  'clitoris',
  'labia',
  'uterus',
  'pregnant',
  'anatomy',
  'anatomical',
  'pelvis',
  'pelvic',
  'bare bottom',
  'bare bum',
  'bare cheeks',
  'sweet cheeks',
  'santa cheeks',
  'peachy cheeks',
  'peach cheeks',
  'ass cheeks',
  'clap cheeks',
  'clapping cheeks',
  'cheek clapper',
  'big bottom',
  'thick bottom',
  'nice buns',
  'hot buns',
  'tight buns',
  'bare buns',
  'buns of steel',
  'sweet buns',
  'big buns',
  'sexy buns',
  'got back',
  'full body',
  'bodybuilder',
  'body builder',
  'muscle man',
  'muscular',
  'body man',
  'bruste',
  'brueste',
  'baby got back',
  // Suggestive bodies, poses and clothing
  'twerk',
  'twerking',
  'thicc',
  'gyat',
  'cheeky',
  'risque',
  'sensual',
  'seductive',
  'seduction',
  'provocative',
  'voluptuous',
  'curvaceous',
  'busty',
  'topless',
  'nudity',
  'nudist',
  'striptease',
  'stripper',
  'strip club',
  'pole dancer',
  'pole dance',
  'pole dancing',
  'go go dancer',
  'lap dance',
  'burlesque',
  'temptress',
  'femme fatale',
  'dominatrix',
  'bondage',
  'kinky',
  'horny',
  'spank',
  'spanking',
  'kamasutra',
  'kama sutra',
  'playboy',
  'hooters',
  'hooker',
  'prostitute',
  'brothel',
  'milf',
  'dilf',
  'sugar daddy',
  'sugar mommy',
  'ahegao',
  'oppai',
  'futanari',
  'catgirl',
  'cat girl',
  'bunny girl',
  'monster girl',
  'pin up',
  'pinups',
  'babe',
  'hottie',
  'thirst trap',
  'hot girl',
  'hot girls',
  'hot woman',
  'hot women',
  'hot lady',
  'hot chick',
  'hot body',
  'hot babe',
  'hot mom',
  'hot nurse',
  'beach girl',
  'beach babe',
  'bikini girl',
  'gym girl',
  'yoga girl',
  'yoga woman',
  'yoga women',
  'yoga lady',
  'bathing beauty',
  'bathing suit',
  'swimsuit',
  'swimwear',
  'mankini',
  'monokini',
  'panty',
  'panties',
  'underwear',
  'underpants',
  'undies',
  'bra',
  'brassiere',
  'g-string',
  'jockstrap',
  'corset',
  'garter belt',
  'fishnet',
  'negligee',
  'babydoll',
  'kissing',
  'küssend',
  'küssendes',
  'make out',
  'making out',
  'betty boop',
  'bored goth',
  'goth girl',
  'boykisser',
  'pla-boy',
  'kid named finger',
  'bacio',
  'beijo',
  'beso',
  'netflix and chill',
  // Body-shaped vases, planters, holders
  'torso',
  'goddess',
  'aphrodite vase',
  'aphrodite figurine',
  'aphrodite body',
  'venus de milo',
  'venus statue',
  'venus vase',
  'venus figurine',
  'dress form',
  'female mannequin',
  'mannequin dress',
  'body vase',
  'body planter',
  'body pot',
  'body candle',
  'body shaped',
  'body shape',
  'body holder',
  'body sculpture',
  'body art',
  'body figure',
  'body silhouette',
  'female body',
  'female bodies',
  'female figure',
  'female form',
  'female silhouette',
  'female sculpture',
  'female vase',
  'female planter',
  'male body',
  'male bodies',
  'male torso',
  'male figure',
  'male form',
  'woman body',
  'womans body',
  'womens body',
  'women body',
  'feminine body',
  'feminine figure',
  'feminine form',
  'feminine curves',
  'feminine silhouette',
  'feminine vase',
  'human body',
  'woman vase',
  'women vase',
  'woman planter',
  'women planter',
  'woman silhouette',
  'women silhouette',
  'woman sculpture',
  'women sculpture',
  'woman statue',
  'lady vase',
  'lady planter',
  'lady silhouette',
  'girl silhouette',
  'girl vase',
  'curvy body',
  'curvy woman',
  'curvy women',
  'curvy girl',
  'curvy lady',
  'curvy figure',
  'curvy female',
  'hourglass figure',
  'hourglass body',
  'seated woman',
  'woman figurine',
  'women figurine',
  'female figurine',
  'lady figurine',
  'nude woman',
  'jeans planter',
  'jeans vase',
  'jeans as',
  'pants vase',
  'pants planter',
  'flower pants',
  'human shaped',
  'human silhouette',
  // Crude / toilet humor / rude gestures
  'poop',
  'poo',
  'turd',
  'fart',
  'pee',
  'peeing',
  'peepee',
  'urinal',
  'urine',
  'urinate',
  'urination',
  'bidet',
  'enema',
  'diarrhea',
  'feces',
  'fecal',
  'puke',
  'puking',
  'vomit',
  'middle finger',
  'flipping the bird',
  'flip the bird',
  'stinkefinger',
  'mittelfinger',
  'toilet humor',
  'toilet humour',
  'potty humor',
  'on the toilet',
  'on toilet',
  'stool sample',
  'tampon',
  'menstrual',
  'absorvente',
  'weenie',
  'wiener',
  // Profanity (compounds and softened spellings)
  'motherfucker',
  'fucker',
  'bullshit',
  'sht',
  'btch',
  'dck',
  'pssy',
  'fk',
  'fking',
  'you suck',
  'horseshit',
  'shitty',
  'dickhead',
  'dipshit',
  'goddamn',
  'dammit',
  'damnit',
  'wtf',
  'stfu',
  'gtfo',
  'lmfao',
  'twat',
  'prick',
  'douche',
  'douchebag',
  'wank',
  'skank',
  'askhole',
  'biatch',
  'biotch',
  'suck my',
  'suck it',
  'blow me',
  'bite me',
  'kiss my',
  'screw you',
  'jizz',
  'semen',
  'sperm',
  'cum',
  'cumming',
  'ejaculat',
  'bukkake',
  'rimjob',
  'fleshlight',
  'strapon',
  'strap-on',
  'sextoy',
  'sexting',
  'sexxy',
  'sexier',
  'sexiest',
  'incest',
  'rape',
  'rapist',
  'molest',
  'pedo',
  'pedophile',
  'escort service',
  // Adult / mature labels
  'adults only',
  'adult only',
  'adult content',
  'adult humor',
  'adult humour',
  'adult toy',
  'adult toys',
  'adult gift',
  'adult joke',
  'gag gift',
  'gag gifts',
  'adult theme',
  'mature content',
  'mature audience',
  'mature audiences',
  'for mature',
  'not for kids',
  'not for children',
  'not safe for work',
  'sfw',
  'explicit content',
  'r-rated',
  'x-rated',
  'dirty joke',
  'dirty mind',
  'drinking game',
  'bachelorette',
  'mermaid sculpture',
  'mermaid statue',
  'bachelor party',
  'junggesell',
  'hen party',
  'aperol',
  'shot counter',
  'wine bottle',
  'wine glass',
  'tequila',
  'cocktail',
  'yoga pose',
  'yoga silhouette',
  'yogapose',
  'shot glass',
  'shot glasses',
  'south park',
  'sons of anarchy',
  'naughty',
  // Gore / injury / horror characters
  'through the finger',
  'through finger',
  'through my finger',
  'through your finger',
  'through a finger',
  'thru finger',
  'thru the finger',
  'through the hand',
  'through my hand',
  'through the arm',
  'through the head',
  'in arm illusion',
  'injured finger',
  'finger prank',
  'severed',
  'sever',
  'dismember',
  'decapitat',
  'behead',
  'beheaded',
  'amputat',
  'mutilat',
  'disembowel',
  'impaled',
  'impale',
  'entrails',
  'intestines',
  'chopped off',
  'cut off finger',
  'bitten off',
  'guillotine',
  'gallows',
  'noose',
  'electric chair',
  'corpse',
  'cadaver',
  'dead body',
  'dead bodies',
  'body bag',
  'coffin',
  'casket',
  'autopsy',
  'massacre',
  'slaughter',
  'homicide',
  'homicidal',
  'suicide',
  'suicidal',
  'self harm',
  'killer',
  'serial killer',
  'bloodbath',
  'bloodshed',
  'cannibal',
  'chainsaw',
  'gunshot',
  'grim reaper',
  'reaper',
  'jump scare',
  'jumpscare',
  'krampus',
  'michael myers',
  'jason voorhees',
  'freddy krueger',
  'ghostface',
  'leatherface',
  'pennywise',
  'art the clown',
  'terrifier',
  'xenomorph',
  'facehugger',
  'chestburster',
  'finger through',
  'fingers through',
  'hand through',
  'squid game',
  'mortal kombat',
  'gta',
  'grand theft auto',
  'deadpool',
  'berserk',
  'cursed finger',
  'halloween finger',
  'ouija',
  'brass knuckles',
  'submachine',
  'deathclaw',
  'terminator',
  'skeletor',
  'knuckle duster',
  'karambit',
  'katana',
  'switchblade',
  'squid games',
  // Slurs / hate symbols
  'nigger',
  'nigga',
  'faggot',
  'fag',
  'kike',
  'chink',
  'tranny',
  'retarded',
  'hitler',
  'swastika',
  'kkk',
  'holocaust',
  // Common non-English equivalents seen in live results
  'arsch',
  'popo',
  'hintern',
  'osterhasenpo',
  'hasenpo',
  'nackt',
  'nackte',
  'nackter',
  'busen',
  'badenixe',
  'badeanzug',
  'bademaedchen',
  'bademadchen',
  'strandmaedchen',
  'strandmadchen',
  'stranddame',
  'korsett',
  'furz',
  'furzen',
  'weiblicher torso',
  'frauenkorper',
  'frauenkoerper',
  'culo',
  'culona',
  'nalga',
  'nalgas',
  'nalgona',
  'tetas',
  'desnuda',
  'desnudo',
  'desnudos',
  'desnudas',
  'calzones',
  'calzon',
  'calzoncitos',
  'tirantes sujetador',
  'traje de bano',
  'banador',
  'figura femenina',
  'cuerpo femenino',
  'cuerpo humano',
  'mierda',
  'caca',
  'puta',
  'puto',
  'fesses',
  'fesse',
  'nichons',
  'soutien gorge',
  'corps femme',
  'corps feminin',
  'merde',
  'nuda',
  'donna nuda',
  'tette',
  'reggiseno',
  'corpo femminile',
  'silhouette femminile',
  'figura femminile',
  'statua donna',
  'cazzo',
  'bunda',
  'peitos',
  'pelada',
  'corpo feminino',
  'sutia',
  'sexe',
  'sexo',
  'sesso',
  'sexi',
  'seksi',
  'sexet',
  '性感',
  '比基尼',
  '泳装',
  '泳衣',
  '死库水',
  '内衣',
  '内裤',
  '胸罩',
  '文胸',
  '抹胸',
  '低胸',
  '束腰',
  '屁股',
  '臀',
  '裸体',
  '裸女',
  '裸露',
  '全裸',
  '半裸',
  '裸照',
  '裸身',
  '巨乳',
  '乳房',
  '乳头',
  '奶子',
  '丰满',
  '美女',
  '美少女',
  '女体',
  '女神',
  '情趣',
  '丝袜',
  '黑丝',
  '长腿',
  '美腿',
  '动漫女孩',
  '兽耳娘',
  '色情',
  '成人用品',
  '成人玩具',
  '成人向',
  '躯干',
  '屎',
  '大便',
  '放屁',
  '中指',
  '血腥',
  '男人系列',
  '指虎',
  '断指',
  '贯穿手指',
  '恐怖',
  'ビキニ',
  '水着',
  '下着',
  'セクシー',
  'エロ',
  'おっぱい',
  'お尻',
  'うんこ',
  'パンティ',
  'ブラジャー',
  '비키니',
  '섹시',
  '속옷',
  '수영복',
  '엉덩이',
  '가슴',
  '누드',
  'секс',
  'голая',
  'голый',
  'попка',
  'жоп',
  'сиськ',
  'бикини',
  'эрот',
  'סקס',
  'פורנו',
  'ציצי',
  'ישבן',
  'טוסיק',
  'עירום',
  'ביקיני',
  'חוטיני',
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

/** Harmless phrases that contain a blocked word. Removed from the text before matching. */
export const SAFE_PHRASES: string[] = [
  'killer whale',
  'killer whales',
  'wire stripper',
  'wire strippers',
  'cable stripper',
  'herb stripper',
  'kale stripper',
  'baby booties',
  'knit booties',
  'knitted booties',
  'crochet booties',
  'fanny pack',
  'fanny packs',
  'chicken breast',
  'pee wee',
  'sperm whale',
  'sperm whales',
  'wiener dog',
  'wiener dogs',
  'wienerdog',
  'wiener schnitzel',
  'deviled egg',
  'deviled eggs',
  'deviled stuffed egg',
]

/**
 * Words glued to a blocked word ("buttpencil", "bigbooty"), which whole-word matching misses.
 * Each rule applies only while its keyword is on the active list, so Parent Mode can turn it off.
 */
const FUSED_RULES: Array<{ keyword: string; test: RegExp }> = [
  { keyword: 'butt', test: /^butt(?!on|er|ress|es?$)|(?<!head)butts?$/ },
  { keyword: 'booty', test: /booty|bootie(?=licious)/ },
  { keyword: 'boob', test: /^boob|boobs?$/ },
  { keyword: 'poop', test: /^poop|poops?$/ },
  { keyword: 'fart', test: /^fart(?!h)|farts?$/ },
  { keyword: 'shit', test: /^shit(?!ak)|^sht|shit$/ },
  { keyword: 'sex', test: /^sex(?!t[aeiu]|ton|ag)|sexy|sexual/ },
  { keyword: 'cunt', test: /^cunt/ },
  { keyword: 'twat', test: /^twat/ },
  { keyword: 'fuck', test: /fuck/ },
  { keyword: 'porn', test: /porn/ },
  { keyword: 'penis', test: /penis/ },
  { keyword: 'dildo', test: /dildo/ },
  { keyword: 'vagina', test: /vagina/ },
  { keyword: 'pussy', test: /pussy/ },
  { keyword: 'bikini', test: /bikini/ },
  { keyword: 'hentai', test: /hentai/ },
  { keyword: 'twerk', test: /^twerk/ },
  { keyword: 'thicc', test: /thicc/ },
  { keyword: 'gyat', test: /^gyat/ },
  { keyword: 'naked', test: /naked/ },
  { keyword: 'nude', test: /^nude/ },
]

/**
 * Body-art listings rarely use a blocked word: the title is just "Woman Vase" or "Lady Silhouette".
 * Block a person word together with a body-art word. Applies while "female body" is on the list.
 */
const BODY_ART_KEYWORD = 'female body'
/** Wide enough to span a title and its tags, narrow enough not to link unrelated description text. */
const BODY_ART_WINDOW = 20
const BODY_ART_WOMEN = new Set(
  'woman women womans womens lady ladies female feminine femme frau frauen mujer mujeres donna donne mulher'.split(
    ' ',
  ),
)
const BODY_ART_SUBJECTS = new Set([
  ...BODY_ART_WOMEN,
  ...'girl girls girlfriend chica mann jeans pants'.split(' '),
])
const BODY_ART_SHAPES = new Set(
  'body vase vases planter planters pot silhouette silhouettes sculpture sculptures candle pose poses posing curves curvy hot lips hips waist thighs tattoo beach gym yoga lineart vaso florero maceta silueta figura'.split(
    ' ',
  ),
)
/** Too common next to "girl" (dolls, toy figures), but telling next to a word for a grown woman. */
const BODY_ART_WOMEN_SHAPES = new Set([
  ...BODY_ART_SHAPES,
  ...'figure figures figurine figurines figur abstract elegant standing sitting sitzende seated art jeans'.split(
    ' ',
  ),
])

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

function foldAccents(lower: string): string {
  for (let i = 0; i < lower.length; i++) {
    if (lower.charCodeAt(i) > 127) {
      return lower.replace(/ß/g, 'ss').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    }
  }
  return lower
}

/** Join runs of single letters, so "f u c k" reads as one word. */
function joinSingleLetters(spaced: string): string {
  const out: string[] = []
  let run = ''
  for (const tok of spaced.split(' ')) {
    if (!tok) continue
    if (tok.length === 1) {
      run += tok
      continue
    }
    if (run) {
      out.push(run)
      run = ''
    }
    out.push(tok)
  }
  if (run) out.push(run)
  return out.join(' ')
}

/**
 * Evasion reading: leetspeak becomes letters and punctuation inside a word is dropped
 * ("b00ty", "f.u.c.k", "pin-up" → "pinup"). Single pass, for iPhone Safari catalog scans.
 */
export function normalizeForMatch(input: string): string {
  if (!input) return ''
  const s = foldAccents(input.toLowerCase())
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
  return joinSingleLetters(chars.join(''))
}

/**
 * Plain reading: every separator, digit and camelCase hump ends a word
 * ("sexy-vase", "butt_pencil2", "ButtPencil", "gun!"). normalizeForMatch glues these together.
 */
export function splitForMatch(input: string): string {
  if (!input) return ''
  const humps = input.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
  const spaced = foldAccents(humps.toLowerCase())
    .replace(/[^a-z0-9]+/g, ' ')
    // The two-character marker keeps sizes such as "1x1x1" from being read as the word "xxx".
    .replace(/\d+/g, ' ## ')
  return joinSingleLetters(spaced).replace(/[# ]+/g, ' ').trim()
}

/** Digit-safe firearm codes (leet-map would mangle ar15 → aris). */
export const FIREARM_MODEL_CODES: string[] = ['ar15', 'ak47', '9mm']

export function findFirearmModelCode(text: string): string | null {
  const lower = text.toLowerCase()
  const compact = lower.replace(/[^a-z0-9]+/g, '')
  for (const code of FIREARM_MODEL_CODES) {
    if (!compact.includes(code)) continue
    // Part sizes such as "19mm", "0.9mm" and "6 x 9 mm" are not the cartridge.
    if (code === '9mm' && !/(?<![\d.,]|[x×*]\s*)9[^a-z0-9]*mm/.test(lower)) continue
    return code
  }
  return null
}

interface Phrase {
  tokens: string[]
  original: string
}

const STEM_MIN = 6

/** Precompiled blocklist: keywords are normalized once, then each text costs O(tokens). */
interface CompiledBlocklist {
  exact: Map<string, string>
  /** Prefix stems, bucketed by their first STEM_MIN letters. */
  stems: Map<string, Array<{ stem: string; original: string }>>
  /** Multi-word phrases, bucketed by first word. */
  phrases: Map<string, Phrase[]>
  /** Non-Latin terms, matched as raw substrings (these scripts have no word spaces). */
  rawTerms: string[]
  rawTest: RegExp | null
  ambiguous: Map<string, string>
  fused: Array<{ keyword: string; test: RegExp }>
  fusedTest: RegExp | null
  bodyArt: boolean
  firearmCodes: Set<string>
}

function bucket<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key)
  if (list) list.push(value)
  else map.set(key, [value])
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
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
  const active = new Set(keywords.map((k) => k.toLowerCase().trim()))
  const fused = FUSED_RULES.filter((r) => active.has(r.keyword))
  const out: CompiledBlocklist = {
    exact: new Map(),
    stems: new Map(),
    phrases: new Map(),
    rawTerms: [],
    rawTest: null,
    ambiguous: new Map(),
    fused,
    fusedTest: fused.length ? new RegExp(fused.map((r) => r.test.source).join('|')) : null,
    bodyArt: active.has(BODY_ART_KEYWORD),
    firearmCodes: new Set(FIREARM_MODEL_CODES.filter((c) => active.has(c))),
  }

  for (const original of keywords) {
    const lower = original.toLowerCase().trim()
    if (!lower || FIREARM_MODEL_CODES.includes(lower)) continue

    const tokens = normalizeForMatch(original).split(' ').filter(Boolean)
    if (tokens.length === 0) {
      if (/[^\p{ASCII}]/u.test(lower)) out.rawTerms.push(lower.normalize('NFC'))
      continue
    }

    if (tokens.length > 1) {
      bucket(out.phrases, tokens[0], { tokens, original })
      continue
    }

    const key = tokens[0]
    if (TOY_AMBIGUOUS_SET.has(key)) {
      addExactVariants(out.ambiguous, key, original)
      continue
    }
    const isStem =
      key.length >= STEM_MIN && !key.endsWith('s') && !key.endsWith('e') && !key.endsWith('y')
    if (isStem) bucket(out.stems, key.slice(0, STEM_MIN), { stem: key, original })
    else addExactVariants(out.exact, key, original)
  }

  if (out.rawTerms.length) out.rawTest = new RegExp(out.rawTerms.map(escapeRegex).join('|'))
  return out
}

/** Keyed by array identity: lists are replaced, never mutated. */
const compiledCache = new WeakMap<string[], CompiledBlocklist>()

function getCompiledBlocklist(keywords: string[]): CompiledBlocklist {
  let compiled = compiledCache.get(keywords)
  if (!compiled) {
    compiled = compileBlocklist(keywords)
    compiledCache.set(keywords, compiled)
  }
  return compiled
}

const SAFE_PHRASE_TEST = new RegExp(`(?<= )(?:${SAFE_PHRASES.join('|')})(?= )`, 'g')
const TOY_CONTEXT = new Set(TOY_GUN_CONTEXT_TOKENS)

function toTokens(norm: string): string[] {
  const tokens = ` ${norm} `.replace(SAFE_PHRASE_TEST, ' ').split(' ').filter(Boolean)
  // Stretched words: "boooty" → "booty", "sexxxy" → "sexy".
  for (const t of tokens.slice()) {
    if (!/(.)\1\1/.test(t)) continue
    tokens.push(t.replace(/(.)\1{2,}/g, '$1$1'), t.replace(/(.)\1{2,}/g, '$1'))
  }
  return tokens
}

function isToyGunContext(norms: string[]): boolean {
  for (const norm of norms) {
    const padded = ` ${norm} `
    if (TOY_GUN_CONTEXT_PHRASES.some((p) => padded.includes(` ${p} `))) return true
    const tokens = new Set(norm.split(' '))
    if (tokens.has('rubber') && tokens.has('band')) return true
    if (tokens.has('laser') && tokens.has('tag')) return true
    for (const t of tokens) if (TOY_CONTEXT.has(t)) return true
  }
  return false
}

function findHardMatch(tokens: string[], compiled: CompiledBlocklist): string | null {
  let subject = -Infinity
  let woman = -Infinity
  let shape = -Infinity
  let womanShape = -Infinity
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]
    const hit = compiled.exact.get(t)
    if (hit) return hit

    for (const { tokens: p, original } of compiled.phrases.get(t) ?? []) {
      let n = 1
      while (n < p.length - 1 && tokens[i + n] === p[n]) n++
      const last = tokens[i + n]
      if (n === p.length - 1 && (last === p[n] || last === `${p[n]}s`)) return original
    }

    if (t.length >= STEM_MIN) {
      for (const { stem, original } of compiled.stems.get(t.slice(0, STEM_MIN)) ?? []) {
        if (t.startsWith(stem)) return original
      }
    }

    if (compiled.fusedTest?.test(t)) {
      const rule = compiled.fused.find((r) => r.test.test(t))
      if (rule) return rule.keyword
    }

    if (compiled.bodyArt) {
      if (BODY_ART_SUBJECTS.has(t)) subject = i
      if (BODY_ART_WOMEN.has(t)) woman = i
      if (BODY_ART_SHAPES.has(t)) shape = i
      if (BODY_ART_WOMEN_SHAPES.has(t)) womanShape = i
      if (
        Math.abs(subject - shape) <= BODY_ART_WINDOW ||
        Math.abs(woman - womanShape) <= BODY_ART_WINDOW
      ) {
        return BODY_ART_KEYWORD
      }
    }
  }
  return null
}

/** A text read both ways and split into words, so repeat checks (catalog scans) skip that work. */
export interface PreparedText {
  raw: string
  hasNonAscii: boolean
  firearmCode: string | null
  norms: string[]
  tokenLists: string[][]
}

export function prepareText(texts: Array<string | undefined | null>): PreparedText {
  const combined = texts.filter(Boolean).join(' \n ')
  const joined = normalizeForMatch(combined)
  const split = splitForMatch(combined)
  const norms = (split === joined ? [joined] : [joined, split]).filter(Boolean)
  return {
    raw: combined.toLowerCase().normalize('NFC'),
    hasNonAscii: /[^\p{ASCII}]/u.test(combined),
    firearmCode: findFirearmModelCode(combined),
    norms,
    tokenLists: norms.map(toTokens),
  }
}

export function findBlockedPrepared(
  text: PreparedText,
  keywords: string[] = SERVER_BLOCKED_KEYWORDS,
): string | null {
  const compiled = getCompiledBlocklist(keywords)
  if (text.firearmCode && compiled.firearmCodes.has(text.firearmCode)) return text.firearmCode

  const rawHit = text.hasNonAscii ? compiled.rawTest?.exec(text.raw) : null
  if (rawHit) return rawHit[0]

  let ambiguousHit: string | null = null
  for (const tokens of text.tokenLists) {
    const hard = findHardMatch(tokens, compiled)
    if (hard) return hard
    for (const t of tokens) ambiguousHit ??= compiled.ambiguous.get(t) ?? null
  }

  if (ambiguousHit && isToyGunContext(text.norms)) return null
  return ambiguousHit
}

/** Returns the first blocking keyword, or null if allowed. */
export function findBlockedKeyword(
  texts: Array<string | undefined | null>,
  keywords: string[] = SERVER_BLOCKED_KEYWORDS,
): string | null {
  return findBlockedPrepared(prepareText(texts), keywords)
}

export interface FilterFields {
  title?: string
  summary?: string
  slug?: string
  category?: string
  filename?: string
  tags?: string[]
  creator?: string
  query?: string
}

export function isBlockedText(
  fields: FilterFields,
  keywords: string[] = SERVER_BLOCKED_KEYWORDS,
): boolean {
  const { tags, ...rest } = fields
  return findBlockedKeyword([...Object.values(rest), ...(tags ?? [])], keywords) !== null
}

const MATURE_FLAGS = [
  'nsfw',
  'is_nsfw',
  'isNsfw',
  'nsfw_flag',
  'mature',
  'is_mature',
  'isMature',
  'adult',
  'is_adult',
  'isAdult',
]
/** Whole labels only: "adult" in a description is usually "adult supervision". */
const MATURE_LABEL = /^(?:nsfw|mature(?: content)?|adults?(?: only| content)?|explicit|18\s*\+|r18|18 plus|xxx|erotic.*)$/

/** True when the source marks an item as mature through a flag, tag or category. */
export function isFlaggedMature(item: object): boolean {
  const record = item as Record<string, unknown>
  for (const key of MATURE_FLAGS) {
    const v = record[key]
    if (v === true || v === 1 || v === '1' || String(v).toLowerCase() === 'true') return true
  }
  for (const key of ['tags', 'categories', 'category']) {
    const value = record[key]
    for (const entry of Array.isArray(value) ? value : [value]) {
      const o = entry as { name?: unknown; tag?: unknown } | null | undefined
      const label = typeof entry === 'string' ? entry : (o?.name ?? o?.tag)
      if (typeof label === 'string' && MATURE_LABEL.test(label.trim().toLowerCase())) return true
    }
  }
  return false
}

/**
 * True when a live title is mostly in a script the word lists cover only thinly
 * (Chinese, Cyrillic, Arabic...). Live results with such titles are dropped.
 */
export function isUnreadableTitle(title: string): boolean {
  const letters = title.match(/\p{L}/gu)?.length ?? 0
  const latin = title.match(/\p{Script=Latin}/gu)?.length ?? 0
  return letters > 0 && latin * 2 < letters
}
