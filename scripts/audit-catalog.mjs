/**
 * Check every saved model against the blocklist and the reviewed-id list.
 *   npx tsx scripts/audit-catalog.mjs           fail if anything unsafe is shipped
 *   npx tsx scripts/audit-catalog.mjs --write   remove it (catalogs, GLB index, local meshes)
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BLOCKED_MODELS } from '../api/_lib/blockedModels.ts'
import { findBlockedKeyword, isFlaggedMature } from '../api/_lib/blocklist.ts'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const pub = (name) => path.join(root, 'public', name)
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const write = process.argv.includes('--write')

function reasonToRemove(source, m) {
  const reviewed = BLOCKED_MODELS[source]?.[m.id]
  if (reviewed) return reviewed
  if (isFlaggedMature(m)) return 'flagged mature by source'
  const word = findBlockedKeyword([
    m.title,
    m.summary ?? m.description,
    m.slug,
    m.creator,
    m.category,
    m.filename ?? m.stlFileName,
    ...(m.files ?? []).map((f) => f.name),
    ...(m.tags ?? []),
  ])
  return word && `blocked word: ${word}`
}

const removed = []
for (const source of ['makerworld', 'pinshape', 'nasa', 'smithsonian']) {
  const file = pub(`curated-${source}.json`)
  const data = readJson(file)
  const kept = data.models.filter((m) => {
    const reason = reasonToRemove(source, m)
    if (reason) removed.push({ source, id: m.id, title: m.title, reason, meshPath: m.meshPath })
    return !reason
  })
  if (!write || kept.length === data.models.length) continue
  data.models = kept
  data.count = kept.length
  if ('localMeshCount' in data) data.localMeshCount = kept.filter((m) => m.meshPath).length
  fs.writeFileSync(file, JSON.stringify(data))
}

const starter = readJson(path.join(root, 'src/data/starterCatalog.json'))
const unsafeStarter = starter.filter((m) => reasonToRemove('starter', m))

const shippedMw = new Set(readJson(pub('curated-makerworld.json')).models.map((m) => String(m.id)))
const glbFile = pub('curated-makerworld-glb.json')
const glb = readJson(glbFile)
const orphanGlbs = Object.keys(glb.u).filter((id) => !shippedMw.has(id))
const orphanMeshes = fs
  .readdirSync(pub('mw-meshes'))
  .filter((f) => f.endsWith('.glb') && !shippedMw.has(path.basename(f, '.glb')))

if (write) {
  for (const id of orphanGlbs) delete glb.u[id]
  glb.count = Object.keys(glb.u).length
  if (orphanGlbs.length) fs.writeFileSync(glbFile, JSON.stringify(glb))
  for (const f of orphanMeshes) fs.unlinkSync(pub(`mw-meshes/${f}`))

  const listFile = path.join(root, 'api/_lib/blockedModels.ts')
  let list = fs.readFileSync(listFile, 'utf8')
  for (const source of Object.keys(BLOCKED_MODELS)) {
    const entries = { ...BLOCKED_MODELS[source] }
    for (const r of removed) if (r.source === source) entries[r.id] = r.reason
    const body = Object.entries(entries)
      .map(([id, reason]) => `  ${id}: '${reason.replace(/'/g, '')}',\n`)
      .join('')
    const block = new RegExp(`(const ${source.toUpperCase()}: Record<number, string> = \\{\\n)[^}]*`)
    list = list.replace(block, (_, head) => head + body)
  }
  fs.writeFileSync(listFile, list)
}

for (const r of removed) console.log(`${r.source}\t${r.id}\t${r.reason}\t${r.title}`)
for (const m of unsafeStarter) console.log(`starter\t${m.id}\t${m.title}`)
console.log(
  `${write ? 'Removed' : 'Unsafe'}: ${removed.length} models, ${orphanGlbs.length} GLB links, ${orphanMeshes.length} local meshes. Starter pack: ${unsafeStarter.length} unsafe.`,
)
if (unsafeStarter.length || (!write && removed.length + orphanGlbs.length + orphanMeshes.length)) {
  process.exitCode = 1
}
