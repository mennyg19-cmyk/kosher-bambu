/**
 * Vite dev middleware that mirrors /api/makerworld/*, /api/thingiverse/*, /api/pack-stl, /api/sources/* locally.
 */
import type { Plugin } from 'vite'
import { unzipSync } from 'fflate'
import { isBlockedModelId } from './api/_lib/blockedModels'
import { isBlockedText, isFlaggedMature } from './api/_lib/blocklist'
import { resolveSearchKeyword } from './api/_lib/categories'
import {
  assertAllowedGlbUrl,
  cleanDesignPayload,
  MW_UA,
  toCleanHit,
  type MwSearchHit,
} from './api/_lib/makerworld'
import { mwDesignFetch, mwSearchFetch, liveSourcesStatus } from './api/_lib/proxy'
import {
  matchesFilamentFilter,
  normalizeFilamentToken,
  thingiverseTermWithFilament,
} from './api/_lib/filaments'
import {
  assertAllowedTvDownloadUrl,
  contentTypeForFilename,
  getThingiverseToken,
  toCleanTvHit,
  tvAuthHeaders,
  TV_API,
  type TvSearchHit,
} from './api/_lib/thingiverse'
import {
  assertAllowedPackUrl,
  isStlUrl,
  isZipUrl,
  PACK_UA,
  safeFilename,
} from './api/_lib/packAllowlist'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  isCloudflareChallenge,
  isPinshapeMature,
  parseItemHtml,
  parseSearchHits,
  pinshapeCategoryQuery,
  psFetch,
  type CleanPsHit,
} from './api/_lib/pinshape'

function sendJson(res: import('http').ServerResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.end(JSON.stringify(body))
}

export function makerworldApiPlugin(): Plugin {
  return {
    name: 'kosher-bambu-makerworld-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        try {
          const rawUrl = req.url ?? ''
          if (!rawUrl.startsWith('/api/')) return next()

          if (req.method === 'OPTIONS') {
            res.statusCode = 204
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
            res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
            res.end()
            return
          }

          if (req.method !== 'GET') {
            sendJson(res, 405, { error: 'Method not allowed' })
            return
          }

          const url = new URL(rawUrl, 'http://localhost')

          if (url.pathname === '/api/sources/status') {
            sendJson(res, 200, {
              ...liveSourcesStatus(),
              makerworldProxyUrlSet: Boolean((process.env.MAKERWORLD_PROXY_URL || '').trim()),
              makerworldProxySecretSet: Boolean((process.env.MAKERWORLD_PROXY_SECRET || '').trim()),
              thingiverseTokenSet: Boolean((process.env.THINGIVERSE_API_TOKEN || '').trim()),
            })
            return
          }

          if (url.pathname === '/api/makerworld/search') {
            const keywordParam =
              url.searchParams.get('keyword') || url.searchParams.get('q') || ''
            const category = url.searchParams.get('category') ?? 'popular'
            const limit = Math.min(
              Math.max(parseInt(url.searchParams.get('limit') ?? '24', 10) || 24, 1),
              40,
            )
            const offset = Math.max(parseInt(url.searchParams.get('offset') ?? '0', 10) || 0, 0)

            if (keywordParam.trim() && isBlockedText({ query: keywordParam })) {
              sendJson(res, 200, { total: 0, hits: [], blockedQuery: true })
              return
            }

            const keyword = resolveSearchKeyword(category, keywordParam)
            if (isBlockedText({ query: keyword })) {
              sendJson(res, 200, { total: 0, hits: [], blockedQuery: true })
              return
            }

            const fetchLimit = Math.min(limit * 2, 48)
            const upstream = await mwSearchFetch(keyword, fetchLimit, offset)
            if (!upstream.ok) {
              sendJson(res, 200, {
                total: 0,
                hits: [],
                offset,
                limit,
                keyword,
                category,
                curatedFallback: true,
                upstreamStatus: upstream.status,
              })
              return
            }
            const data = (await upstream.json()) as { total?: number; hits?: MwSearchHit[] }
            const hits = (data.hits ?? [])
              .map(toCleanHit)
              .filter((h): h is NonNullable<typeof h> => h !== null)
              .slice(0, limit)
            sendJson(res, 200, {
              total: data.total ?? hits.length,
              hits,
              offset,
              limit,
              keyword,
              category,
            })
            return
          }

          if (url.pathname === '/api/makerworld/design') {
            const id = parseInt(url.searchParams.get('id') ?? '', 10)
            if (!Number.isFinite(id) || id <= 0) {
              sendJson(res, 400, { error: 'Missing or invalid id' })
              return
            }
            const upstream = await mwDesignFetch(id)
            if (upstream.status === 404) {
              sendJson(res, 404, { error: 'Not found', curatedFallback: true })
              return
            }
            if (!upstream.ok) {
              sendJson(res, 502, {
                error: 'MakerWorld design failed',
                status: upstream.status,
                curatedFallback: true,
              })
              return
            }
            const raw = (await upstream.json()) as Record<string, unknown>
            const clean = cleanDesignPayload(raw)
            if (!clean) {
              sendJson(res, 404, { error: 'Not available' })
              return
            }
            sendJson(res, 200, clean)
            return
          }

          if (url.pathname === '/api/makerworld/glb') {
            const urlParam = url.searchParams.get('url') ?? ''
            if (!urlParam) {
              sendJson(res, 400, { error: 'Missing url' })
              return
            }
            let target: URL
            try {
              target = assertAllowedGlbUrl(urlParam)
            } catch {
              sendJson(res, 400, { error: 'URL host not allowed' })
              return
            }
            const upstream = await fetch(target.toString(), {
              headers: {
                'User-Agent': MW_UA,
                Accept: 'application/zip,application/octet-stream,*/*',
                Referer: 'https://makerworld.com/',
                Origin: 'https://makerworld.com',
              },
            })
            if (!upstream.ok) {
              sendJson(res, 502, { error: 'GLB zip fetch failed', status: upstream.status })
              return
            }
            const buf = Buffer.from(await upstream.arrayBuffer())
            if (buf.byteLength > 25 * 1024 * 1024) {
              sendJson(res, 413, { error: 'File too large' })
              return
            }
            res.statusCode = 200
            res.setHeader('Content-Type', 'application/zip')
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.setHeader('Cache-Control', 'private, max-age=300')
            res.end(buf)
            return
          }

          if (url.pathname === '/api/thingiverse/search') {
            const token = getThingiverseToken()
            if (!token) {
              sendJson(res, 200, { configured: false, hits: [], total: 0 })
              return
            }
            const q = (url.searchParams.get('q') || url.searchParams.get('keyword') || '').trim()
            const category = (url.searchParams.get('category') || '').trim()
            const filament = normalizeFilamentToken(url.searchParams.get('filament') || '')
            const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10) || 1, 1)
            const perPage = Math.min(
              Math.max(parseInt(url.searchParams.get('per_page') || '24', 10) || 24, 1),
              40,
            )
            const baseTerm = q || category || 'kids toy'
            const term = thingiverseTermWithFilament(baseTerm, filament)
            if (isBlockedText({ query: [q, category, term].filter(Boolean).join(' ') })) {
              sendJson(res, 200, { configured: true, blockedQuery: true, hits: [], total: 0 })
              return
            }
            const upstreamUrl = new URL(`${TV_API}/search/${encodeURIComponent(term)}`)
            upstreamUrl.searchParams.set('type', 'things')
            upstreamUrl.searchParams.set('page', String(page))
            upstreamUrl.searchParams.set('per_page', String(Math.min(perPage * 2, 48)))
            const upstream = await fetch(upstreamUrl.toString(), { headers: tvAuthHeaders(token) })
            if (!upstream.ok) {
              sendJson(res, 200, {
                configured: true,
                hits: [],
                total: 0,
                upstreamStatus: upstream.status,
              })
              return
            }
            const data = (await upstream.json()) as {
              total?: number
              hits?: TvSearchHit[]
              things?: TvSearchHit[]
            }
            const raw = Array.isArray(data.hits)
              ? data.hits
              : Array.isArray(data.things)
                ? data.things
                : Array.isArray(data)
                  ? (data as unknown as TvSearchHit[])
                  : []
            let hits = raw
              .map(toCleanTvHit)
              .filter((h): h is NonNullable<typeof h> => h !== null)
            if (filament) {
              hits = hits.filter((h) => matchesFilamentFilter(h.filaments, filament))
            }
            hits = hits.slice(0, perPage)
            sendJson(res, 200, {
              configured: true,
              total: data.total ?? hits.length,
              hits,
              page,
              per_page: perPage,
              filament: filament || undefined,
            })
            return
          }

          if (url.pathname === '/api/thingiverse/thing') {
            const token = getThingiverseToken()
            if (!token) {
              sendJson(res, 200, { configured: false })
              return
            }
            const id = parseInt(url.searchParams.get('id') || '', 10)
            if (!Number.isFinite(id) || id <= 0) {
              sendJson(res, 400, { error: 'Missing or invalid id', configured: true })
              return
            }
            const [thingRes, filesRes, imagesRes] = await Promise.all([
              fetch(`${TV_API}/things/${id}`, { headers: tvAuthHeaders(token) }),
              fetch(`${TV_API}/things/${id}/files`, { headers: tvAuthHeaders(token) }),
              fetch(`${TV_API}/things/${id}/images`, { headers: tvAuthHeaders(token) }),
            ])
            if (thingRes.status === 404) {
              sendJson(res, 404, { error: 'Not found', configured: true })
              return
            }
            if (!thingRes.ok) {
              sendJson(res, 200, { configured: true, error: 'Thingiverse thing failed' })
              return
            }
            const thing = (await thingRes.json()) as Record<string, unknown>
            if (isFlaggedMature(thing)) {
              sendJson(res, 404, { error: 'Not available', configured: true })
              return
            }
            const title = String(thing.name ?? '')
            const description = String(thing.description ?? '')
            const creator = String((thing.creator as { name?: string } | undefined)?.name ?? '')
            const tagsRaw = Array.isArray(thing.tags) ? thing.tags : []
            const tags = tagsRaw
              .map((t) => {
                if (typeof t === 'string') return t
                const o = t as { name?: string; tag?: string }
                return String(o?.name || o?.tag || '')
              })
              .filter(Boolean)
            if (isBlockedText({ title, summary: description, tags, creator })) {
              sendJson(res, 404, { error: 'Not available', configured: true })
              return
            }
            const photos: string[] = []
            const thumb = String(thing.thumbnail ?? '')
            if (thumb) photos.push(thumb)
            if (imagesRes.ok) {
              const images = (await imagesRes.json()) as Array<{
                url?: string
                sizes?: Array<{ url?: string; type?: string }>
              }>
              for (const img of images || []) {
                const display =
                  img.sizes?.find((s) => s.type === 'display')?.url ||
                  img.sizes?.find((s) => s.type === 'large')?.url ||
                  img.url ||
                  ''
                if (display && !photos.includes(display)) photos.push(display)
              }
            }
            const files: Array<{
              id: number
              name: string
              size: number
              downloadUrl: string
              kind: 'stl' | '3mf' | 'other'
            }> = []
            if (filesRes.ok) {
              const rawFiles = (await filesRes.json()) as Array<{
                id?: number
                name?: string
                size?: number
                download_url?: string
                public_url?: string
                soft_deleted?: boolean
              }>
              for (const f of rawFiles || []) {
                if (f.soft_deleted) continue
                const name = String(f.name || '')
                const lower = name.toLowerCase()
                const kind: 'stl' | '3mf' | 'other' = lower.endsWith('.stl')
                  ? 'stl'
                  : lower.endsWith('.3mf')
                    ? '3mf'
                    : 'other'
                if (kind === 'other' || isBlockedText({ filename: name })) continue
                const downloadUrl = String(f.public_url || f.download_url || '')
                if (!downloadUrl) continue
                files.push({
                  id: Number(f.id) || 0,
                  name,
                  size: Number(f.size) || 0,
                  downloadUrl,
                  kind,
                })
              }
            }
            files.sort((a, b) => {
              if (a.kind === b.kind) return a.name.localeCompare(b.name)
              if (a.kind === 'stl') return -1
              if (b.kind === 'stl') return 1
              return 0
            })
            sendJson(res, 200, {
              configured: true,
              id,
              title,
              summary: description,
              creator,
              cover: photos[0] || thumb,
              photos: photos.slice(0, 16),
              likeCount: Number(thing.like_count ?? 0) || 0,
              tags,
              files,
              source: 'thingiverse',
            })
            return
          }

          if (url.pathname === '/api/thingiverse/download') {
            const token = getThingiverseToken()
            if (!token) {
              sendJson(res, 200, { configured: false, error: 'Thingiverse not configured' })
              return
            }
            const urlParam = url.searchParams.get('url') || ''
            const filenameParam = (url.searchParams.get('filename') || 'model.stl').replace(
              /[^\w.\-()+ ]+/g,
              '_',
            )
            if (!urlParam) {
              sendJson(res, 400, { error: 'Missing url', configured: true })
              return
            }
            let target: URL
            try {
              target = assertAllowedTvDownloadUrl(urlParam)
            } catch {
              sendJson(res, 400, { error: 'URL host not allowed', configured: true })
              return
            }
            const upstream = await fetch(target.toString(), {
              headers: { ...tvAuthHeaders(token), Accept: 'application/octet-stream,*/*' },
              redirect: 'follow',
            })
            if (!upstream.ok) {
              sendJson(res, 502, {
                error: 'Download failed',
                status: upstream.status,
                configured: true,
              })
              return
            }
            try {
              assertAllowedTvDownloadUrl(upstream.url)
            } catch {
              sendJson(res, 400, { error: 'Redirect host not allowed', configured: true })
              return
            }
            const buf = Buffer.from(await upstream.arrayBuffer())
            res.statusCode = 200
            res.setHeader('Content-Type', contentTypeForFilename(filenameParam))
            res.setHeader('Content-Disposition', `attachment; filename="${filenameParam}"`)
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.end(buf)
            return
          }

          if (url.pathname === '/api/pinshape/search') {
            const q = (url.searchParams.get('q') || url.searchParams.get('keyword') || '').trim()
            const category = (url.searchParams.get('category') || '').trim()
            const filament = normalizeFilamentToken(url.searchParams.get('filament') || '')
            const page = Math.max(parseInt(url.searchParams.get('page') || '1', 10) || 1, 1)
            const perPage = Math.min(
              Math.max(parseInt(url.searchParams.get('per_page') || '24', 10) || 24, 1),
              40,
            )
            const term = q || (category ? pinshapeCategoryQuery(category) : '') || 'fidget'
            if (isBlockedText({ query: [q, category, term].filter(Boolean).join(' ') })) {
              sendJson(res, 200, { configured: true, blockedQuery: true, hits: [], total: 0 })
              return
            }
            let curated: CleanPsHit[] = []
            try {
              const raw = readFileSync(
                join(server.config.root, 'public', 'curated-pinshape.json'),
                'utf8',
              )
              const data = JSON.parse(raw) as { models?: CleanPsHit[] }
              curated = (data.models || []).filter((m) => m?.id && m.cover && m.stlUrl)
            } catch {
              curated = []
            }
            const tokens = (q || '').toLowerCase().split(/\s+/).filter(Boolean)
            let curatedHits = curated.filter((m) => {
              if (isBlockedText({ title: m.title, tags: m.tags, creator: m.creator })) return false
              if (filament && !matchesFilamentFilter(m.filaments, filament)) return false
              if (tokens.length) {
                const hay = `${m.title} ${m.tags.join(' ')} ${m.creator}`.toLowerCase()
                if (!tokens.every((t) => hay.includes(t))) return false
              }
              return true
            })
            const offset = (page - 1) * perPage
            const curatedPage = curatedHits.slice(offset, offset + perPage)
            try {
              const searchUrl =
                `https://pinshape.com/items?search=${encodeURIComponent(term)}` +
                `&type=free&page=${page}`
              const upstream = await psFetch(searchUrl)
              const html = await upstream.text()
              if (!upstream.ok || isCloudflareChallenge(html, upstream.status)) {
                sendJson(res, 200, {
                  configured: true,
                  live: false,
                  curatedFallback: true,
                  total: curatedHits.length,
                  hits: curatedPage,
                  page,
                  per_page: perPage,
                })
                return
              }
              const byId = new Map(curated.map((m) => [m.id, m]))
              let hits = parseSearchHits(html).map((h) => {
                const c = byId.get(h.id)
                return c
                  ? {
                      ...h,
                      stlUrl: c.stlUrl,
                      stlFileId: c.stlFileId,
                      stlFileName: c.stlFileName,
                      tags: h.tags.length ? h.tags : c.tags,
                      filaments: c.filaments?.length ? c.filaments : h.filaments,
                    }
                  : h
              })
              if (filament) {
                hits = hits.filter((h) => matchesFilamentFilter(h.filaments, filament))
              }
              hits = hits.slice(0, perPage)
              if (!hits.length) {
                sendJson(res, 200, {
                  configured: true,
                  live: false,
                  curatedFallback: true,
                  total: curatedHits.length,
                  hits: curatedPage,
                  page,
                  per_page: perPage,
                })
                return
              }
              sendJson(res, 200, {
                configured: true,
                live: true,
                total: Math.max(hits.length + offset, curatedHits.length),
                hits,
                page,
                per_page: perPage,
              })
            } catch {
              sendJson(res, 200, {
                configured: true,
                live: false,
                curatedFallback: true,
                total: curatedHits.length,
                hits: curatedPage,
                page,
                per_page: perPage,
              })
            }
            return
          }

          if (url.pathname === '/api/pinshape/item') {
            const id = parseInt(url.searchParams.get('id') || '', 10)
            if (!Number.isFinite(id) || id <= 0) {
              sendJson(res, 400, { error: 'Missing or invalid id', configured: true })
              return
            }
            if (isBlockedModelId('pinshape', id)) {
              sendJson(res, 404, { error: 'Not available', configured: true })
              return
            }
            let curated: (CleanPsHit & { summary?: string; photos?: string[]; files?: unknown[] }) | null =
              null
            try {
              const raw = readFileSync(
                join(server.config.root, 'public', 'curated-pinshape.json'),
                'utf8',
              )
              const data = JSON.parse(raw) as { models?: Array<CleanPsHit & { summary?: string }> }
              curated = (data.models || []).find((m) => Number(m.id) === id) || null
            } catch {
              curated = null
            }
            try {
              const slug = curated?.slug
              const path = slug ? `/items/${id}-${slug}` : `/items/${id}`
              const upstream = await psFetch(`https://pinshape.com${path}`)
              const html = await upstream.text()
              if (upstream.ok && !isCloudflareChallenge(html, upstream.status)) {
                if (isPinshapeMature(html)) {
                  sendJson(res, 404, { error: 'Not available', configured: true })
                  return
                }
                const clean = parseItemHtml(html, {
                  id,
                  slug: curated?.slug,
                  cover: curated?.cover,
                  creator: curated?.creator,
                  publicUrl: curated?.publicUrl,
                })
                if (clean) {
                  sendJson(res, 200, { configured: true, live: true, ...clean })
                  return
                }
              }
            } catch {
              /* curated fallback */
            }
            if (curated) {
              sendJson(res, 200, {
                configured: true,
                live: false,
                curatedFallback: true,
                ...curated,
                source: 'pinshape',
              })
              return
            }
            sendJson(res, 404, { error: 'Not found', configured: true })
            return
          }

          if (url.pathname === '/api/pack-stl') {
            const urlParam = url.searchParams.get('url') || ''
            const filenameParam = safeFilename(url.searchParams.get('filename') || 'model.stl')
            const entryParam = (url.searchParams.get('entry') || '').trim()
            if (!urlParam) {
              sendJson(res, 400, { error: 'Missing url' })
              return
            }
            let target: URL
            try {
              target = assertAllowedPackUrl(urlParam)
            } catch {
              sendJson(res, 403, { error: 'URL host/path not allowed' })
              return
            }
            const upstream = await fetch(target.toString(), {
              headers: {
                'User-Agent': PACK_UA,
                Accept: 'application/octet-stream,application/zip,model/stl,*/*',
              },
              redirect: 'follow',
            })
            if (!upstream.ok) {
              sendJson(res, 502, { error: 'Upstream download failed', status: upstream.status })
              return
            }
            try {
              assertAllowedPackUrl(upstream.url)
            } catch {
              sendJson(res, 403, { error: 'Redirect host/path not allowed' })
              return
            }
            const buf = new Uint8Array(await upstream.arrayBuffer())
            if (buf.byteLength > 40 * 1024 * 1024) {
              sendJson(res, 413, { error: 'File too large' })
              return
            }
            const wantZip =
              isZipUrl(target.pathname, filenameParam) ||
              (buf.byteLength >= 4 && buf[0] === 0x50 && buf[1] === 0x4b)
            if (wantZip) {
              try {
                const files = unzipSync(buf)
                const entries = Object.entries(files).filter(([name]) => {
                  const lower = name.toLowerCase()
                  return (
                    lower.endsWith('.stl') &&
                    !name.startsWith('__MACOSX') &&
                    !name.includes('/.')
                  )
                })
                if (entries.length === 0) {
                  sendJson(res, 422, { error: 'ZIP contained no .stl file' })
                  return
                }
                entries.sort((a, b) => b[1].byteLength - a[1].byteLength)
                let picked = entries[0]
                if (entryParam) {
                  const hit = entries.find(
                    ([name]) =>
                      name === entryParam ||
                      name.endsWith('/' + entryParam.replace(/^\/+/, '')),
                  )
                  if (hit) picked = hit
                }
                const stlName = safeFilename(
                  picked[0].split('/').pop() || filenameParam,
                  'model.stl',
                )
                res.statusCode = 200
                res.setHeader('Content-Type', 'model/stl')
                res.setHeader('Content-Disposition', `attachment; filename="${stlName}"`)
                res.setHeader('Access-Control-Allow-Origin', '*')
                res.end(Buffer.from(picked[1]))
                return
              } catch (err) {
                console.error('[api-dev] pack-stl zip', err)
                sendJson(res, 422, { error: 'Could not extract STL from ZIP' })
                return
              }
            }
            if (isStlUrl(target.pathname, filenameParam)) {
              res.statusCode = 200
              res.setHeader('Content-Type', 'model/stl')
              res.setHeader(
                'Content-Disposition',
                `attachment; filename="${filenameParam.toLowerCase().endsWith('.stl') ? filenameParam : safeFilename(filenameParam + '.stl')}"`,
              )
              res.setHeader('Access-Control-Allow-Origin', '*')
              res.end(Buffer.from(buf))
              return
            }
            sendJson(res, 400, { error: 'Unsupported file type (need .stl or .zip)' })
            return
          }

          if (rawUrl.startsWith('/api/')) {
            sendJson(res, 404, { error: 'Not found' })
            return
          }
          return next()
        } catch (err) {
          console.error('[api-dev]', err)
          sendJson(res, 500, { error: 'Proxy error' })
        }
      })
    },
  }
}
