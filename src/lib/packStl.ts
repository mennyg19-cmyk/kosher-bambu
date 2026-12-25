/**
 * Client-side NASA / Smithsonian STL loader.
 * Both raw.githubusercontent.com and 3d-api.si.edu send Access-Control-Allow-Origin: *,
 * so we fetch in the browser (avoids Vercel datacenter WAF 403 + 4.5 MB response limit).
 * Smithsonian watertight packages are often .zip — extract .stl with fflate here.
 */
import { unzipSync } from 'fflate'
import { DEFAULT_BLOCKED_KEYWORDS, isBlockedContent } from './keywordFilter'
import type { PackModel } from './curatedPacks'

/** Extra kid-safety terms for ZIP entry filenames (anatomical / remains). */
const UNSAFE_ENTRY_KEYWORDS = [
  ...DEFAULT_BLOCKED_KEYWORDS,
  'mummy',
  'mandible',
  'maxilla',
  'cranium',
  'skull',
  'skeleton',
  'nude',
  'naked',
  'anatomical',
  'torso',
]

const MAX_DOWNLOAD_BYTES = 60 * 1024 * 1024

export function looksLikeZip(bytes: Uint8Array): boolean {
  return bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b
}

export function looksLikeStl(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 15) return false
  const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 80))
  if (/^\s*solid\s/i.test(head)) return true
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

function isUnsafeStlEntryName(name: string): boolean {
  return isBlockedContent({ title: name, filename: name, tags: [] }, UNSAFE_ENTRY_KEYWORDS)
}

/**
 * Prefer curated `stlEntry`, else largest safe .stl under the size cap.
 */
export function pickStlFromZip(
  zipBytes: Uint8Array,
  preferredEntry?: string | null,
): { name: string; data: Uint8Array } {
  const files = unzipSync(zipBytes)
  const entries = Object.entries(files).filter(([name]) => {
    const lower = name.toLowerCase()
    if (!lower.endsWith('.stl')) return false
    if (name.startsWith('__MACOSX') || name.includes('/.')) return false
    if (isUnsafeStlEntryName(name)) return false
    return true
  })
  if (entries.length === 0) {
    throw new Error('ZIP contained no kid-safe .stl file')
  }

  if (preferredEntry) {
    const norm = preferredEntry.replace(/^\/+/, '')
    const hit = entries.find(
      ([name]) => name === preferredEntry || name === norm || name.endsWith('/' + norm),
    )
    if (hit && looksLikeStl(hit[1])) {
      return { name: hit[0], data: hit[1] }
    }
  }

  entries.sort((a, b) => b[1].byteLength - a[1].byteLength)
  for (const [name, data] of entries) {
    if (looksLikeStl(data)) return { name, data }
  }
  throw new Error('ZIP contained no valid STL data')
}

function slugFile(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'model'
  )
}

export function packStlFileName(model: PackModel, entryName?: string): string {
  const fromEntry = entryName?.split('/').pop()
  if (fromEntry && fromEntry.toLowerCase().endsWith('.stl')) {
    return fromEntry.replace(/[^\w.\-()+ ]+/g, '_')
  }
  return `${slugFile(model.title)}.stl`
}

async function fetchDirectBytes(url: string, signal?: AbortSignal): Promise<Uint8Array> {
  const res = await fetch(url, {
    signal,
    mode: 'cors',
    credentials: 'omit',
    cache: 'force-cache',
  })
  if (!res.ok) throw new Error(`Direct download failed (${res.status})`)
  const len = Number(res.headers.get('content-length') || 0)
  if (len > MAX_DOWNLOAD_BYTES) throw new Error('File too large')
  const buf = new Uint8Array(await res.arrayBuffer())
  if (buf.byteLength > MAX_DOWNLOAD_BYTES) throw new Error('File too large')
  return buf
}

/**
 * Resolve pack model to STL bytes in the browser.
 * - Direct CORS fetch from NASA / Smithsonian CDNs
 * - ZIP → STL via fflate when needed
 * - NASA-only: fall back to /api/pack-stl if direct fetch fails
 * - Never proxies Smithsonian through Vercel (WAF 403 + payload limits)
 */
export async function resolvePackStlBytes(
  model: PackModel,
  signal?: AbortSignal,
): Promise<{ bytes: Uint8Array; fileName: string; via: 'direct' | 'proxy' }> {
  const wantZip =
    model.stlKind === 'zip' || /\.zip(\?|$)/i.test(model.stlUrl)

  try {
    const raw = await fetchDirectBytes(model.stlUrl, signal)
    if (wantZip || looksLikeZip(raw)) {
      const picked = pickStlFromZip(raw, model.stlEntry)
      return {
        bytes: picked.data,
        fileName: packStlFileName(model, picked.name),
        via: 'direct',
      }
    }
    if (!looksLikeStl(raw)) throw new Error('Downloaded file is not a valid STL')
    return {
      bytes: raw,
      fileName: packStlFileName(model),
      via: 'direct',
    }
  } catch (directErr) {
    // Smithsonian must stay client-side — Vercel IP is blocked by SI WAF
    if (model.source === 'smithsonian') throw directErr

    // NASA fallback only (e.g. transient GitHub CDN glitch). Large STLs may
    // still fail on Hobby 4.5 MB response limit — prefer direct path.
    const params = new URLSearchParams({
      url: model.stlUrl,
      filename: packStlFileName(model),
    })
    if (model.stlKind === 'zip' && model.stlEntry) {
      params.set('entry', model.stlEntry)
    }
    const res = await fetch(`/api/pack-stl?${params}`, { signal })
    if (!res.ok) {
      throw new Error(
        `NASA STL failed (direct: ${(directErr as Error).message}; proxy: ${res.status})`,
      )
    }
    const buf = new Uint8Array(await res.arrayBuffer())
    if (!looksLikeStl(buf)) throw new Error('Proxy returned invalid STL')
    return { bytes: buf, fileName: packStlFileName(model), via: 'proxy' }
  }
}

export async function fetchPackStlBlob(
  model: PackModel,
  signal?: AbortSignal,
): Promise<Blob> {
  const { bytes } = await resolvePackStlBytes(model, signal)
  // Copy into a fresh ArrayBuffer-backed view for Blob/File compatibility
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return new Blob([copy], { type: 'model/stl' })
}

export { slugFile as packSlugFile }
