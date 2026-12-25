import { unzipSync } from 'fflate'
import { corsHeaders, jsonResponse, optionsResponse } from './_lib/edgeHttp.js'
import {
  assertAllowedPackUrl,
  isStlUrl,
  isZipUrl,
  PACK_UA,
  safeFilename,
} from './_lib/packAllowlist.js'

export const config = { runtime: 'edge' }

const MAX_UPSTREAM_BYTES = 40 * 1024 * 1024
const MAX_EXTRACTED_STL_BYTES = 55 * 1024 * 1024

/**
 * GET /api/pack-stl?url=<encoded>&filename=model.stl
 *
 * NASA-only fallback proxy for rare cases where browser→GitHub raw fetch fails.
 * Primary path is client-side CORS fetch (avoids Vercel 4.5 MB Hobby response limit
 * on large NASA STLs). Smithsonian is never proxied (SI WAF blocks Vercel IPs).
 */
export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return optionsResponse()
  if (req.method !== 'GET') return jsonResponse(405, { error: 'Method not allowed' })

  try {
    const url = new URL(req.url)
    const urlParam = url.searchParams.get('url') || ''
    const filenameParam = safeFilename(url.searchParams.get('filename') || 'model.stl')
    const entryParam = (url.searchParams.get('entry') || '').trim()

    if (!urlParam) return jsonResponse(400, { error: 'Missing url' })

    let target: URL
    try {
      target = assertAllowedPackUrl(urlParam)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'URL host/path not allowed'
      return jsonResponse(403, { error: msg })
    }

    const upstream = await fetch(target.toString(), {
      headers: {
        'User-Agent': PACK_UA,
        Accept: 'application/octet-stream,application/zip,model/stl,*/*',
      },
      redirect: 'follow',
    })

    if (!upstream.ok) {
      return jsonResponse(502, { error: 'Upstream download failed', status: upstream.status })
    }

    // Reject redirects off the allowlist
    try {
      assertAllowedPackUrl(upstream.url)
    } catch {
      return jsonResponse(403, { error: 'Redirect host/path not allowed' })
    }

    const lenHeader = Number(upstream.headers.get('content-length') || 0)
    if (lenHeader > MAX_UPSTREAM_BYTES) {
      return jsonResponse(413, { error: 'File too large' })
    }

    const buf = new Uint8Array(await upstream.arrayBuffer())
    if (buf.byteLength > MAX_UPSTREAM_BYTES) {
      return jsonResponse(413, { error: 'File too large' })
    }

    const wantZip = isZipUrl(target.pathname, filenameParam) || looksLikeZip(buf)
    const wantStl = isStlUrl(target.pathname, filenameParam)

    if (wantZip) {
      let stlBytes: Uint8Array
      let stlName = filenameParam.toLowerCase().endsWith('.stl')
        ? filenameParam
        : `${filenameParam.replace(/\.[^.]+$/, '') || 'model'}.stl`
      try {
        const files = unzipSync(buf)
        const picked = pickStlEntry(files, entryParam)
        if (!picked) {
          return jsonResponse(422, { error: 'ZIP contained no .stl file' })
        }
        stlBytes = picked.data
        const base = picked.name.split('/').pop() || stlName
        stlName = safeFilename(base, stlName)
      } catch (err) {
        console.error('pack-stl zip extract error', err)
        return jsonResponse(422, { error: 'Could not extract STL from ZIP' })
      }

      if (!looksLikeStl(stlBytes)) {
        return jsonResponse(422, { error: 'Extracted file is not a valid STL' })
      }
      if (stlBytes.byteLength > MAX_EXTRACTED_STL_BYTES) {
        return jsonResponse(413, { error: 'Extracted STL too large for mobile share' })
      }

      return new Response(stlBytes, {
        status: 200,
        headers: {
          ...corsHeaders(),
          'Content-Type': 'model/stl',
          'Content-Disposition': `attachment; filename="${stlName}"`,
          'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
          'X-Pack-Source': 'zip-extracted',
        },
      })
    }

    if (wantStl || looksLikeStl(buf)) {
      const name = filenameParam.toLowerCase().endsWith('.stl')
        ? filenameParam
        : safeFilename(`${filenameParam}.stl`)
      if (!looksLikeStl(buf)) {
        return jsonResponse(422, { error: 'Upstream file is not a valid STL' })
      }
      return new Response(buf, {
        status: 200,
        headers: {
          ...corsHeaders(),
          'Content-Type': 'model/stl',
          'Content-Disposition': `attachment; filename="${name}"`,
          'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
          'X-Pack-Source': 'stl',
        },
      })
    }

    return jsonResponse(400, { error: 'Unsupported file type (need .stl or .zip)' })
  } catch (err) {
    console.error('pack-stl error', err)
    return jsonResponse(500, { error: 'Pack STL proxy error' })
  }
}

function looksLikeZip(buf: Uint8Array): boolean {
  return buf.byteLength >= 4 && buf[0] === 0x50 && buf[1] === 0x4b
}

function looksLikeStl(buf: Uint8Array): boolean {
  if (buf.byteLength < 15) return false
  const head = new TextDecoder('utf-8', { fatal: false }).decode(buf.slice(0, 80))
  if (/^\s*solid\s/i.test(head)) return true
  if (buf.byteLength >= 84) {
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
    const tris = view.getUint32(80, true)
    if (tris > 0 && tris < 50_000_000) {
      const expected = 84 + tris * 50
      if (expected === buf.byteLength || expected <= buf.byteLength) return true
    }
  }
  return false
}

function pickStlEntry(
  files: Record<string, Uint8Array>,
  preferredEntry: string,
): { name: string; data: Uint8Array } | null {
  const entries = Object.entries(files).filter(([name]) => {
    const lower = name.toLowerCase()
    if (!lower.endsWith('.stl')) return false
    if (name.startsWith('__MACOSX') || name.includes('/.')) return false
    return true
  })
  if (entries.length === 0) return null

  if (preferredEntry) {
    const norm = preferredEntry.replace(/^\/+/, '')
    const hit = entries.find(
      ([name]) => name === preferredEntry || name === norm || name.endsWith('/' + norm),
    )
    if (hit) return { name: hit[0], data: hit[1] }
  }

  entries.sort((a, b) => b[1].byteLength - a[1].byteLength)
  return { name: entries[0][0], data: entries[0][1] }
}
