#!/usr/bin/env node
/**
 * Curate kid-safe NASA + Smithsonian 3D packs into public JSON (runtime-fetched, not bundled).
 *
 * Usage: node scripts/fetch-nasa-smithsonian.mjs
 * Optional: --skip-verify  (skip HTTP/STL validation — faster, not for release)
 */
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzipSync } from 'fflate'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = join(__dirname, '..')
const SKIP_VERIFY = process.argv.includes('--skip-verify')

const NASA_TREE =
  'https://api.github.com/repos/nasa/NASA-3D-Resources/git/trees/master?recursive=1'
const NASA_RAW = 'https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/'
const SI_FILE_SEARCH = 'https://3d-api.si.edu/api/v1.0/content/file/search'

const MAX_NASA_STL_BYTES = 15 * 1024 * 1024
const MAX_SI_FILE_BYTES = 28 * 1024 * 1024
/**
 * Uncompressed STL after ZIP extract. Smithsonian watertight ZIPs (~20–28 MB)
 * often expand to ~45–50 MB binary STLs; we still prefer smaller ones first.
 */
const MAX_EXTRACTED_STL_BYTES = 52 * 1024 * 1024
const NASA_TARGET_MIN = 35
const NASA_TARGET_MAX = 60
const SI_TARGET_MIN = 20
const SI_TARGET_MAX = 35

/** Extra kid-safety terms beyond the app blocklist (Smithsonian anatomical / human remains). */
const SI_EXTRA_BLOCK = [
  'mummy',
  'mummies',
  'human remains',
  'cremated',
  'cadaver',
  'corpse',
  'mandible',
  'maxilla',
  'cranium',
  'femur',
  'tibia',
  'humerus',
  'pelvis',
  'torso',
  'nude',
  'naked',
  'anatomical',
  'anatomy',
  'dissection',
  'autopsy',
  'venus',
  'crucifix',
  'crucifixion',
  'buddha',
  'jesus',
  'madonna',
  'skating', // "Girl Skating" statue
  'girl skating',
]

// --- keyword filter (mirrors src/lib/keywordFilter.ts + defaultBlocklist) ---

function loadDefaultBlocklist() {
  const path = join(ROOT, 'src/data/defaultBlocklist.ts')
  const src = readFileSync(path, 'utf8')
  const m = src.match(/DEFAULT_BLOCKED_KEYWORDS:\s*string\[\]\s*=\s*\[([\s\S]*?)\]/)
  if (!m) throw new Error('Could not parse DEFAULT_BLOCKED_KEYWORDS')
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1])
}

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
  let s = String(input || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
  s = [...s].map((ch) => LEET_MAP[ch] ?? ch).join('')
  for (let i = 0; i < 8; i++) {
    const next = s.replace(/([a-z0-9])[.\-'*`~]+([a-z0-9])/g, '$1$2')
    if (next === s) break
    s = next
  }
  s = s.replace(/[^a-z]+/g, ' ').replace(/\s+/g, ' ').trim()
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

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function textMatchesKeyword(text, keyword) {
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

function isBlockedFields(fields, keywords) {
  const combined = [
    fields.title,
    fields.description,
    fields.category,
    fields.filename,
    ...(fields.tags || []),
  ]
    .filter(Boolean)
    .join(' \n ')
  for (const kw of keywords) {
    if (textMatchesKeyword(combined, kw)) return kw
  }
  return null
}

// --- HTTP helpers ---

async function fetchJson(url, init) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: 'application/json',
      'User-Agent': 'kosher-bambu-curator/1.0',
      ...(init?.headers || {}),
    },
  })
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`)
  return res.json()
}

async function headOk(url) {
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      headers: { 'User-Agent': 'kosher-bambu-curator/1.0' },
    })
    if (res.ok) return { ok: true, status: res.status, size: Number(res.headers.get('content-length') || 0) }
    // Some CDNs reject HEAD — try ranged GET
  } catch {
    /* fall through */
  }
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'kosher-bambu-curator/1.0',
        Range: 'bytes=0-0',
      },
      redirect: 'follow',
    })
    return { ok: res.ok || res.status === 206, status: res.status, size: 0 }
  } catch {
    return { ok: false, status: 0, size: 0 }
  }
}

function looksLikeStl(buf) {
  if (!buf || buf.byteLength < 15) return false
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  // ASCII STL
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 80))
  if (/^\s*solid\s/i.test(head) && bytes.byteLength > 80) return true
  // Binary STL: 80-byte header + uint32 tri count
  if (bytes.byteLength >= 84) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const tris = view.getUint32(80, true)
    if (tris > 0 && tris < 50_000_000) {
      const expected = 84 + tris * 50
      if (expected === bytes.byteLength || expected <= bytes.byteLength) return true
    }
  }
  return false
}

async function fetchBytes(url, maxBytes) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'kosher-bambu-curator/1.0', Accept: '*/*' },
    redirect: 'follow',
  })
  if (!res.ok) throw new Error(`download ${res.status}`)
  const len = Number(res.headers.get('content-length') || 0)
  if (len && maxBytes && len > maxBytes) throw new Error(`too large (${len})`)
  const buf = new Uint8Array(await res.arrayBuffer())
  if (maxBytes && buf.byteLength > maxBytes) throw new Error(`too large (${buf.byteLength})`)
  return buf
}

function isUnsafeStlEntryName(name) {
  return isBlockedFields(
    { title: name, filename: name, tags: [] },
    [...loadDefaultBlocklistCached(), ...SI_EXTRA_BLOCK],
  )
}

let _blocklistCache = null
function loadDefaultBlocklistCached() {
  if (!_blocklistCache) _blocklistCache = loadDefaultBlocklist()
  return _blocklistCache
}

function pickLargestStlFromZip(zipBytes) {
  const files = unzipSync(zipBytes)
  let best = null
  for (const [name, data] of Object.entries(files)) {
    if (!name.toLowerCase().endsWith('.stl')) continue
    if (name.startsWith('__MACOSX') || name.includes('/.')) continue
    if (isUnsafeStlEntryName(name)) continue
    if (data.byteLength > MAX_EXTRACTED_STL_BYTES) continue
    // Prefer mid-size printable meshes (skip tiny fixtures if a real model exists)
    if (!best || data.byteLength > best.data.byteLength) {
      best = { name, data }
    }
  }
  return best
}

function slugify(s) {
  return String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

function formatBytes(n) {
  if (!n) return '0 B'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

function bedFitNote(fileSizeBytes) {
  if (fileSizeBytes > 8 * 1024 * 1024) {
    return 'May be large for the 180×180 mm A1 mini — scale down in the slicer so all axes fit ≤180 mm.'
  }
  return 'Scale in the slicer if needed so width, depth, and height each fit ≤180 mm on the A1 mini.'
}

// --- NASA ---

/** Hand-picked showpiece STLs (folder-relative path → title overrides / category). */
const NASA_PREFERRED = [
  {
    path: '3D Printing/James Webb Space Telescope/All pieces (without supports).stl',
    title: 'James Webb Space Telescope',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Hubble Space Telescope/All pieces.stl',
    title: 'Hubble Space Telescope',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Orion Capsule/Orion Capsule (no fbc).stl',
    title: 'Orion Capsule',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Space Launch System (SLS) Block 1/Space Launch System (SLS) Block 1.stl',
    title: 'Space Launch System (SLS)',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Landsat 9/Landsat 9.stl',
    title: 'Landsat 9 Satellite',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Galileo/Galileo.stl',
    title: 'Galileo Spacecraft',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Voyager/bus.stl',
    title: 'Voyager Bus',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Voyager/dish.stl',
    title: 'Voyager High-Gain Antenna',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Curiosity Rover (Detailed)/1-body.stl',
    title: 'Curiosity Rover Body',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Mars 2020 5 inch wheel/Mars 2020 5 inch wheel.stl',
    title: 'Mars 2020 Perseverance Wheel',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Apollo 11 - Landing Site/Apollo 11 - Landing Site.stl',
    title: 'Apollo 11 Landing Site',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Apollo 14 - Landing Site/Apollo 14 - Landing Site.stl',
    title: 'Apollo 14 Landing Site',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Apollo 15 - Landing Site/Apollo 15 - Landing Site.stl',
    title: 'Apollo 15 Landing Site',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Apollo 16 - Landing Site/Apollo 16 - Landing Site.stl',
    title: 'Apollo 16 Landing Site',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Curiosity Landing Site/Curiosity Landing Site.stl',
    title: 'Curiosity Landing Site',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Opportunity Landing Site/Opportunity Landing Site.stl',
    title: 'Opportunity Landing Site',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Moon - Aristarchus Region/Moon - Aristarchus Region.stl',
    title: 'Moon — Aristarchus Region',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Moon/Moon (far side).stl',
    title: 'Moon (Far Side)',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Mars - Valles Marineris (C)/Mars - Valles Marineris (C).stl',
    title: 'Mars — Valles Marineris',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Asteroid 101955 Bennu/Asteroid 101955 Bennu.stl',
    title: 'Asteroid Bennu',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Asteroid 433 Eros/Asteroid 433 Eros.stl',
    title: 'Asteroid Eros',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Asteroid 25143 Itokawa/Asteroid 25143 Itokawa.stl',
    title: 'Asteroid Itokawa',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Asteroid 216 Kleopatra/Asteroid 216 Kleopatra.stl',
    title: 'Asteroid Kleopatra',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Block Island/Block Island.stl',
    title: 'Block Island Meteorite',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Europa Orbiter/europa-203a.stl',
    title: 'Europa Orbiter Concept',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Solar and Heliospheric Observatory (SOHO)/All parts.stl',
    title: 'SOHO Observatory',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Chandra X-ray Observatory/Chandra base.stl',
    title: 'Chandra X-ray Observatory Base',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/CubeSat/CubeSat middle.stl',
    title: 'CubeSat',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Explorer 1/01_side_a.stl',
    title: 'Explorer 1 (Side A)',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Saturn V Rocket/S-IC bottom.stl',
    title: 'Saturn V — First Stage',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Saturn V Rocket/command moduel.stl',
    title: 'Saturn V — Command Module',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Saturn V Rocket/service module.stl',
    title: 'Saturn V — Service Module',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/NASA Insignia/NASA Insignia (front).stl',
    title: 'NASA Meatball Insignia',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Hubble 25th Anniversary Medallion/Hubble 25th medallion (no back).stl',
    title: 'Hubble 25th Anniversary Medallion',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Pillars of Creation/Pillars of Creation (pillar 1B).stl',
    title: 'Pillars of Creation',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Crab Nebula/Crab Nebula (disc).stl',
    title: 'Crab Nebula',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/Eta Carinae Homunculus Nebula/Eta Carinae Homunculus Nebula.stl',
    title: 'Eta Carinae Nebula',
    category: 'Planets & Terrain',
  },
  {
    path: '3D Printing/International Space Station Tools/wrench.stl',
    title: 'ISS Crew Wrench',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/International Space Station Tools/009 - ISS Crew.stl',
    title: 'ISS Crew Tool',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Cyclone Global Navigation Satellite System (CYGNSS)/Cyclone Global Navigation Satellite System (CYGNSS).stl',
    title: 'CYGNSS Satellite',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/New Horizons/7399_05_rp_body.stl',
    title: 'New Horizons Body',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/New Horizons/7399_05_rp_antenna.stl',
    title: 'New Horizons Antenna',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Viking Lander/Top.stl',
    title: 'Viking Lander Top',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Viking 40th Anniversary Emblem/Viking 40th Anniversary Emblem.stl',
    title: 'Viking 40th Anniversary Emblem',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Mars Reconnaissance Orbiter/bus_02.stl',
    title: 'Mars Reconnaissance Orbiter Bus',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Hubble 25th Anniversary Model/Main body.stl',
    title: 'Hubble Anniversary Model Body',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Mars 2020 sample tube/Mars 2020 sample tube.stl',
    title: 'Mars 2020 Sample Tube',
    category: 'Rovers & Satellites',
  },
  {
    path: '3D Printing/Wrench/Wrench.stl',
    title: 'NASA Multi-Purpose Wrench',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/NIAC Titan Sub/NIAC Titan Sub (aft cone upright).stl',
    title: 'Titan Sub Concept',
    category: 'Space & Rockets',
  },
  {
    path: '3D Printing/Kepler 1-33 scale/base.stl',
    title: 'Kepler Telescope Base',
    category: 'Rovers & Satellites',
  },
]

const NASA_IMG_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif']

function nasaCategoryForPath(path) {
  const p = path.toLowerCase()
  if (/landing|moon|mars|asteroid|nebula|terrain|region|meteor|bennu|eros|vesta|pillar|crab|eta/.test(p)) {
    return 'Planets & Terrain'
  }
  if (/rover|satellite|orbiter|hubble|webb|voyager|galileo|landsat|chandra|soho|cygnss|kepler|new horizons|mro|recon/.test(p)) {
    return 'Rovers & Satellites'
  }
  return 'Space & Rockets'
}

function findPreviewInFolder(byDir, folder) {
  const files = byDir.get(folder) || []
  const imgs = files.filter((f) => NASA_IMG_EXT.some((e) => f.path.toLowerCase().endsWith(e)))
  // Prefer a folder-named image, then png/jpg
  imgs.sort((a, b) => {
    const an = a.path.toLowerCase()
    const bn = b.path.toLowerCase()
    const folderName = folder.split('/').pop()?.toLowerCase() || ''
    const as = an.includes(folderName) ? 0 : an.endsWith('.png') ? 1 : 2
    const bs = bn.includes(folderName) ? 0 : bn.endsWith('.png') ? 1 : 2
    return as - bs || a.size - b.size
  })
  return imgs[0] || null
}

async function curateNasa(keywords) {
  console.log('Fetching NASA-3D-Resources git tree…')
  const treeJson = await fetchJson(NASA_TREE, {
    headers: { Accept: 'application/vnd.github+json' },
  })
  const tree = treeJson.tree || []
  const byPath = new Map(tree.map((t) => [t.path, t]))
  const byDir = new Map()
  for (const t of tree) {
    const folder = t.path.split('/').slice(0, -1).join('/')
    if (!byDir.has(folder)) byDir.set(folder, [])
    byDir.get(folder).push(t)
  }

  const selected = []
  const usedPaths = new Set()

  async function tryAdd(entry) {
    const node = byPath.get(entry.path)
    if (!node || usedPaths.has(entry.path)) return false
    if (!entry.path.toLowerCase().endsWith('.stl')) return false
    const size = Number(node.size || 0)
    if (size <= 0 || size > MAX_NASA_STL_BYTES) {
      console.warn(`  skip size ${formatBytes(size)}: ${entry.path}`)
      return false
    }

    const folder = entry.path.split('/').slice(0, -1).join('/')
    const title = entry.title || folder.split('/').pop() || entry.path
    const category = entry.category || nasaCategoryForPath(entry.path)
    const filename = entry.path.split('/').pop()
    const blocked = isBlockedFields(
      { title, description: folder, filename, tags: [category, 'nasa', 'space'] },
      keywords,
    )
    if (blocked) {
      console.warn(`  blocked (${blocked}): ${title}`)
      return false
    }

    const stlUrl = NASA_RAW + entry.path.split('/').map(encodeURIComponent).join('/')
    const previewNode = findPreviewInFolder(byDir, folder)
    let cover = null
    if (previewNode) {
      cover = NASA_RAW + previewNode.path.split('/').map(encodeURIComponent).join('/')
    }

    if (!SKIP_VERIFY) {
      const stlCheck = await headOk(stlUrl)
      if (!stlCheck.ok) {
        console.warn(`  STL not 200: ${stlUrl}`)
        return false
      }
      // Validate real STL bytes (first 256KB is enough for header; full for small files)
      try {
        const sample = await fetchBytes(stlUrl, MAX_NASA_STL_BYTES)
        if (!looksLikeStl(sample)) {
          console.warn(`  invalid STL: ${entry.path}`)
          return false
        }
      } catch (err) {
        console.warn(`  STL fetch fail: ${entry.path} — ${err.message}`)
        return false
      }
      if (cover) {
        const imgCheck = await headOk(cover)
        if (!imgCheck.ok) {
          console.warn(`  preview not 200, clearing: ${cover}`)
          cover = null
        }
      }
    }

    const id = `nasa-${slugify(title)}`
    selected.push({
      id,
      title,
      summary: `NASA 3D Resources — printable model from the public NASA-3D-Resources collection. ${bedFitNote(size)}`,
      category,
      categories: [category],
      tags: ['nasa', 'space', 'public-domain', category.toLowerCase()],
      cover,
      photos: cover ? [cover] : [],
      filaments: ['PLA', 'PETG'],
      stlUrl,
      stlKind: 'stl',
      fileSizeBytes: size,
      fileSizeLabel: formatBytes(size),
      attribution: 'NASA 3D Resources (Public Domain)',
      license: 'Public Domain',
      source: 'nasa',
      bedFitNote: bedFitNote(size),
      creator: 'NASA',
    })
    usedPaths.add(entry.path)
    console.log(`  + ${title} (${formatBytes(size)})`)
    return true
  }

  console.log('Selecting preferred NASA models…')
  for (const pref of NASA_PREFERRED) {
    if (selected.length >= NASA_TARGET_MAX) break
    await tryAdd(pref)
  }

  // Fill remaining with high-scoring unique folders
  if (selected.length < NASA_TARGET_MIN) {
    console.log('Filling NASA pack with additional kid-friendly STLs…')
    const prefs =
      /apollo|rover|shuttle|hubble|webb|voyager|iss|satellite|rocket|mars|moon|astronaut|planet|curiosity|perseverance|opportunity|orion|artemis|telescope|spacecraft|capsule|lander|orbiter|asteroid|nebula|saturn|explorer|cubesat|galileo|kepler|chandra|soho|viking|terrain|landing|insignia|meteor/i
    const scored = []
    for (const t of tree) {
      if (!t.path.toLowerCase().endsWith('.stl')) continue
      if (usedPaths.has(t.path)) continue
      if (!t.path.startsWith('3D Printing/')) continue
      const size = Number(t.size || 0)
      if (size < 20_000 || size > MAX_NASA_STL_BYTES) continue
      if (!prefs.test(t.path)) continue
      let score = 0
      if (/All pieces|without supports|\.stl$/i.test(t.path.split('/').pop())) score += 2
      if (size < 8_000_000) score += 1
      scored.push({ score, size, path: t.path })
    }
    scored.sort((a, b) => b.score - a.score || a.size - b.size)
    const foldersUsed = new Set([...usedPaths].map((p) => p.split('/').slice(0, -1).join('/')))
    for (const s of scored) {
      if (selected.length >= NASA_TARGET_MIN) break
      const folder = s.path.split('/').slice(0, -1).join('/')
      if (foldersUsed.has(folder)) continue
      const title = folder.split('/').pop()
      const ok = await tryAdd({ path: s.path, title, category: nasaCategoryForPath(s.path) })
      if (ok) foldersUsed.add(folder)
    }
  }

  return selected
}

// --- Smithsonian ---

const SI_FRIENDLY_QUERIES = [
  // Broad watertight STL harvest
  { params: { model_type: 'stl', rows: '200' } },
]

/** Prefer these titles when present (kid-wow museum pieces). */
const SI_TITLE_PRIORITY = [
  /mammuthus|mammoth/i,
  /archaeopteryx/i,
  /eubrontes|track/i,
  /apollo/i,
  /chandra/i,
  /crab nebula/i,
  /wright/i,
  /mantis shrimp/i,
  /geochelone|turtle|tortoise/i,
  /carcharhinus|shark/i,
  /diodon|porcupine/i,
  /linckia|starfish/i,
  /phyllopteryx|seahorse|dragon/i,
  /elephas|elephant/i,
  /stegomastodon/i,
  /climactichnites/i,
  /coral|acropora|pocillopora|porites|meandrina|diploria|favia/i,
  /supernova|tycho|scorpii|dg tau/i,
  /jefferson|declaration/i,
  /potamon|crab/i,
  /panulirus|lobster/i,
  /cypraecassis|shell/i,
]

function siCategory(title) {
  const t = title.toLowerCase()
  if (/apollo|chandra|nebula|supernova|scorpii|dg tau|tycho|observatory/.test(t)) return 'Space & Science'
  if (/mammuth|archaeopteryx|eubrontes|climactichnites|stegomastodon|fossil|track/.test(t)) {
    return 'Fossils & Dinosaurs'
  }
  if (/coral|acropora|pocillopora|porites|meandrina|madrepora|stylaster|favia|diploria|serp|heliopora|tubipora|goni|lepto|pavon|montipora|millepora|psammo|pseudo|seriat|sider|diploast|gemmi|crypt|distich|leiopathes|manopora|astraea|herpet|echinopora|scolymia/.test(t)) {
    return 'Ocean & Coral'
  }
  if (/shrimp|shark|turtle|geochelone|fish|diodon|linckia|phyllopteryx|elephant|elephas|deer|crab|potamon|lobster|panulirus|shell|cypraecassis|lactophrys/.test(t)) {
    return 'Animals & Nature'
  }
  return 'Museum Artifacts'
}

function humanizeSiTitle(title) {
  let t = String(title || '').replace(/<[^>]+>/g, '').trim()
  // Drop authorship noise in parentheses when scientific
  if (/mammuthus/i.test(t)) return 'Woolly Mammoth Fossil'
  if (/archaeopteryx/i.test(t)) return 'Archaeopteryx Fossil'
  if (/eubrontes/i.test(t)) return 'Dinosaur Footprint (Eubrontes)'
  if (/elephas maximus/i.test(t)) return 'Asian Elephant'
  if (/geochelone carbonaria/i.test(t)) return 'Red-footed Tortoise'
  if (/carcharhinus altimus/i.test(t)) return 'Bignose Shark'
  if (/diodon hystrix/i.test(t)) return 'Porcupinefish'
  if (/linckia laevigata/i.test(t)) return 'Blue Starfish'
  if (/phyllopteryx/i.test(t)) return 'Weedy Seadragon'
  if (/mantis shrimp/i.test(t)) return 'Mantis Shrimp'
  if (/hatch,\s*crew,\s*apollo/i.test(t)) return 'Apollo 11 Crew Hatch'
  if (/chandra/i.test(t)) return 'Chandra X-ray Observatory'
  if (/crab nebula/i.test(t)) return 'Crab Nebula'
  if (/climactichnites/i.test(t)) return 'Climactichnites Trace Fossil'
  if (/panulirus/i.test(t)) return 'Spiny Lobster'
  if (/cypraecassis/i.test(t)) return 'Cameo Shell'
  if (/lactophrys/i.test(t)) return 'Spotted Trunkfish'
  if (/potamon/i.test(t)) return 'Nile River Crab'
  if (/white-tailed deer:\s*forelimb/i.test(t)) return 'White-tailed Deer Forelimb'
  if (/jefferson/i.test(t)) return "Jefferson's Portable Desk"
  // Coral: keep genus, drop "Detail View"
  t = t.replace(/:\s*Detail View/i, '').trim()
  return t
}

async function siSearch(params) {
  const u = new URL(SI_FILE_SEARCH)
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v)
  return fetchJson(u.toString())
}

async function curateSmithsonian(keywords) {
  console.log('Querying Smithsonian 3D API…')
  /** @type {Map<string, { title: string, files: any[] }>} */
  const packages = new Map()

  for (const q of SI_FRIENDLY_QUERIES) {
    const data = await siSearch(q.params)
    for (const row of data.rows || []) {
      const c = row.content || {}
      const mid = c.model_url || row.url
      if (!mid) continue
      if (!packages.has(mid)) packages.set(mid, { title: row.title || '', files: [] })
      const pkg = packages.get(mid)
      if (row.title && (!pkg.title || row.title.length > pkg.title.length)) pkg.title = row.title
      pkg.files.push(c)
    }
  }

  // Enrich each package with jpg thumbs + watertight/print files via model_url lookup
  console.log(`Found ${packages.size} SI packages with STL — enriching metadata…`)
  const enriched = []
  for (const [mid, pkg] of packages) {
    try {
      const data = await siSearch({ model_url: mid.replace(/^3d_package:/, ''), rows: '100' })
      for (const row of data.rows || []) {
        const c = row.content || {}
        pkg.files.push(c)
        if (row.title) pkg.title = row.title
      }
    } catch (err) {
      console.warn(`  enrich fail ${mid}: ${err.message}`)
    }

    const title = pkg.title || mid
    const displayTitle = humanizeSiTitle(title)
    const category = siCategory(title)
    const tags = ['smithsonian', 'museum', 'cc0', category.toLowerCase()]

    // Kid-safety
    const allKw = [...keywords, ...SI_EXTRA_BLOCK]
    const blocked = isBlockedFields(
      { title: displayTitle, description: title, tags, filename: title },
      allKw,
    )
    if (blocked) {
      console.warn(`  blocked (${blocked}): ${title}`)
      continue
    }
    // Skip "Detail View" duplicates and empty/garbage titles
    if (/detail view/i.test(title)) continue
    if (!title.trim() || title.trim() === ': Detail View') continue
    // Skip skull / mandible leftovers that slipped past
    if (/\bskull\b|\bmandible\b|\bcranium\b/i.test(title)) continue
    // Skip low-kid-interest / vague catalog entries
    if (/carnegie mansion|genus indet|girl skating/i.test(title)) continue
    if (/forelimb|hindlimb/i.test(title) && /deer|whale|pilot/i.test(title)) continue

    // Printable: prefer Water_tight / Watertight zip or direct stl
    const printCandidates = pkg.files.filter((f) => {
      const ft = String(f.file_type || '').toLowerCase()
      const mt = String(f.model_type || '').toLowerCase()
      const q = String(f.quality || '')
      const uri = String(f.uri || '')
      if (!uri) return false
      const isPrint =
        /water\s*_?tight/i.test(q) ||
        mt.includes('stl') ||
        (ft === 'stl' && /resources\//.test(uri)) ||
        (ft === 'zip' && /water/i.test(q))
      return isPrint
    })

    // Also accept download zips that look like print packages
    const zipPrints = pkg.files.filter((f) => {
      const uri = String(f.uri || '')
      const ft = String(f.file_type || '').toLowerCase()
      const q = String(f.quality || '')
      return (
        ft === 'zip' &&
        /water/i.test(q) &&
        uri.includes('/resources/') &&
        Number(f.file_size || 0) > 0
      )
    })

    const directStl = pkg.files.filter((f) => {
      const uri = String(f.uri || '')
      return (
        String(f.file_type || '').toLowerCase() === 'stl' &&
        uri.includes('/resources/') &&
        Number(f.file_size || 0) > 0 &&
        Number(f.file_size) <= MAX_SI_FILE_BYTES
      )
    })

    let printFile =
      directStl.sort((a, b) => (a.file_size || 0) - (b.file_size || 0))[0] ||
      [...printCandidates, ...zipPrints]
        .filter((f) => Number(f.file_size || 0) > 0 && Number(f.file_size) <= MAX_SI_FILE_BYTES)
        .sort((a, b) => (a.file_size || 0) - (b.file_size || 0))[0]

    // Allow slightly larger for priority fossils if under 32MB
    if (!printFile) {
      printFile = [...printCandidates, ...zipPrints, ...directStl]
        .filter((f) => Number(f.file_size || 0) > 0 && Number(f.file_size) <= 32 * 1024 * 1024)
        .sort((a, b) => (a.file_size || 0) - (b.file_size || 0))[0]
    }
    if (!printFile) continue

    const stlUrl = printFile.uri
    const stlKind = String(printFile.file_type || '').toLowerCase() === 'stl' ? 'stl' : 'zip'
    const fileSizeBytes = Number(printFile.file_size || 0)

    // Thumbnail
    const thumbs = pkg.files.filter((f) => {
      const uri = String(f.uri || '')
      return (
        String(f.file_type || '').toLowerCase() === 'jpg' &&
        /scene-image-(thumb|medium|low)\.jpg/i.test(uri)
      )
    })
    thumbs.sort((a, b) => {
      const order = (u) =>
        /thumb/i.test(u) ? 0 : /medium/i.test(u) ? 1 : /low/i.test(u) ? 2 : 3
      return order(a.uri) - order(b.uri)
    })
    let cover = thumbs[0]?.uri || null
    // Prefer medium for cards when available
    const medium = thumbs.find((t) => /scene-image-medium\.jpg/i.test(t.uri))
    if (medium) cover = medium.uri

    // Many packages omit jpg rows in search — try the conventional scene-image path
    if (!cover && mid) {
      cover = `https://3d-api.si.edu/content/document/${mid}/scene-image-medium.jpg`
    }

    // Optional lightweight GLB preview
    const glb = pkg.files.find((f) => {
      const q = String(f.quality || '')
      const ft = String(f.file_type || '').toLowerCase()
      return (q === 'Low' || q === 'Thumb' || q === 'AR') && ft === 'glb' && f.uri
    })

    let priority = 0
    for (let i = 0; i < SI_TITLE_PRIORITY.length; i++) {
      if (SI_TITLE_PRIORITY[i].test(title) || SI_TITLE_PRIORITY[i].test(displayTitle)) {
        priority = SI_TITLE_PRIORITY.length - i
        break
      }
    }
    // Prefer smaller files
    if (fileSizeBytes && fileSizeBytes < 15 * 1024 * 1024) priority += 2
    else if (fileSizeBytes && fileSizeBytes < 22 * 1024 * 1024) priority += 1
    // Prefer fossils/animals over endless coral duplicates
    if (category !== 'Ocean & Coral') priority += 3

    enriched.push({
      mid,
      title: displayTitle,
      rawTitle: title,
      category,
      tags,
      cover,
      photos: cover ? [cover] : [],
      stlUrl,
      stlKind,
      fileSizeBytes,
      previewGlbUrl: glb?.uri || null,
      priority,
      attribution: 'Smithsonian Open Access (CC0)',
      license: 'CC0',
    })
  }

  // Deduplicate by humanized title, keep highest priority
  enriched.sort((a, b) => b.priority - a.priority || a.fileSizeBytes - b.fileSizeBytes)
  const byTitle = new Map()
  for (const e of enriched) {
    const key = e.title.toLowerCase()
    if (!byTitle.has(key)) byTitle.set(key, e)
  }
  let picks = [...byTitle.values()]

  // Diversity: cap coral so pack isn't 90% coral
  const coral = picks.filter((p) => p.category === 'Ocean & Coral')
  const other = picks.filter((p) => p.category !== 'Ocean & Coral')
  const coralKeep = coral.slice(0, 10)
  picks = [...other, ...coralKeep].sort((a, b) => b.priority - a.priority)
  picks = picks.slice(0, SI_TARGET_MAX)

  const selected = []
  for (const e of picks) {
    if (selected.length >= SI_TARGET_MAX) break

    let stlEntry = null
    if (!SKIP_VERIFY) {
      if (e.cover) {
        const img = await headOk(e.cover)
        if (!img.ok) {
          console.warn(`  thumb fail, clearing: ${e.title}`)
          e.cover = null
          e.photos = []
        }
      }
      try {
        const maxBytes = Math.max(e.fileSizeBytes || 0, MAX_SI_FILE_BYTES) + 1024 * 1024
        const buf = await fetchBytes(e.stlUrl, maxBytes)
        if (e.stlKind === 'stl') {
          if (!looksLikeStl(buf)) {
            console.warn(`  invalid STL: ${e.title}`)
            continue
          }
        } else {
          const picked = pickLargestStlFromZip(buf)
          if (!picked || !looksLikeStl(picked.data)) {
            console.warn(`  ZIP has no valid kid-safe STL ≤ size cap: ${e.title}`)
            continue
          }
          if (picked.data.byteLength > MAX_EXTRACTED_STL_BYTES) {
            console.warn(
              `  extracted STL too large (${formatBytes(picked.data.byteLength)}): ${e.title}`,
            )
            continue
          }
          stlEntry = picked.name
          console.log(`    zip→stl ${picked.name} (${formatBytes(picked.data.byteLength)})`)
        }
      } catch (err) {
        console.warn(`  download fail ${e.title}: ${err.message}`)
        continue
      }
    }

    const id = `si-${slugify(e.title)}`
    selected.push({
      id,
      title: e.title,
      summary: `Smithsonian Open Access 3D — ${e.rawTitle}. ${bedFitNote(e.fileSizeBytes)}`,
      category: e.category,
      categories: [e.category],
      tags: e.tags,
      cover: e.cover,
      photos: e.photos,
      filaments: ['PLA', 'PETG'],
      stlUrl: e.stlUrl,
      stlKind: e.stlKind,
      stlEntry,
      fileSizeBytes: e.fileSizeBytes,
      fileSizeLabel: formatBytes(e.fileSizeBytes),
      attribution: e.attribution,
      license: e.license,
      source: 'smithsonian',
      bedFitNote: bedFitNote(e.fileSizeBytes),
      previewGlbUrl: e.previewGlbUrl,
      creator: 'Smithsonian Institution',
      modelUrl: e.mid,
    })
    console.log(`  + ${e.title} (${formatBytes(e.fileSizeBytes)}, ${e.stlKind})`)
  }

  if (selected.length < SI_TARGET_MIN) {
    console.warn(
      `Warning: only ${selected.length} Smithsonian models (wanted ≥${SI_TARGET_MIN}).`,
    )
  }
  return selected
}

// --- main ---

async function main() {
  const keywords = loadDefaultBlocklist()
  console.log(`Loaded ${keywords.length} blocked keywords`)

  const nasa = await curateNasa(keywords)
  const smithsonian = await curateSmithsonian(keywords)

  const outDir = join(ROOT, 'public')
  mkdirSync(outDir, { recursive: true })

  const nasaOut = {
    generatedAt: new Date().toISOString(),
    source: 'nasa/NASA-3D-Resources',
    attribution: 'NASA 3D Resources (Public Domain)',
    count: nasa.length,
    models: nasa,
  }
  const siOut = {
    generatedAt: new Date().toISOString(),
    source: 'Smithsonian 3D API',
    attribution: 'Smithsonian Open Access (CC0)',
    count: smithsonian.length,
    models: smithsonian,
  }

  writeFileSync(join(outDir, 'curated-nasa.json'), JSON.stringify(nasaOut, null, 0) + '\n')
  writeFileSync(
    join(outDir, 'curated-smithsonian.json'),
    JSON.stringify(siOut, null, 0) + '\n',
  )

  console.log('\n=== Summary ===')
  console.log(`NASA: ${nasa.length} models → public/curated-nasa.json`)
  console.log(`Smithsonian: ${smithsonian.length} models → public/curated-smithsonian.json`)
  if (nasa.length < NASA_TARGET_MIN) {
    console.error(`ERROR: NASA count ${nasa.length} < ${NASA_TARGET_MIN}`)
    process.exitCode = 1
  }
  if (smithsonian.length < SI_TARGET_MIN) {
    console.error(`ERROR: Smithsonian count ${smithsonian.length} < ${SI_TARGET_MIN}`)
    process.exitCode = 1
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
