/**
 * Strict allowlist for /api/pack-stl — no open proxy.
 * Allowed: NASA raw GitHub STLs + Smithsonian 3D / IDS hosts.
 */

export const PACK_UA = 'KosherBambu/1.0 (+https://github.com/mennyg19-cmyk/kosher-bambu)'

const NASA_HOST = 'raw.githubusercontent.com'
const NASA_PREFIX = '/nasa/NASA-3D-Resources/'

const SI_HOSTS = new Set(['3d-api.si.edu', 'cdn.3d-api.si.edu', 'ids.si.edu'])

export function assertAllowedPackUrl(raw: string): URL {
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    throw new Error('Invalid URL')
  }
  if (u.protocol !== 'https:') throw new Error('Only https URLs allowed')

  if (u.hostname === NASA_HOST) {
    if (!u.pathname.startsWith(NASA_PREFIX)) {
      throw new Error('NASA path not allowlisted')
    }
    const lower = u.pathname.toLowerCase()
    if (
      !lower.endsWith('.stl') &&
      !lower.endsWith('.jpg') &&
      !lower.endsWith('.jpeg') &&
      !lower.endsWith('.png') &&
      !lower.endsWith('.webp') &&
      !lower.endsWith('.gif')
    ) {
      throw new Error('NASA file type not allowlisted')
    }
    return u
  }

  if (SI_HOSTS.has(u.hostname)) {
    // 3d-api document downloads + IDS delivery thumbnails
    if (u.hostname === 'ids.si.edu') {
      if (!u.pathname.startsWith('/ids/')) throw new Error('IDS path not allowlisted')
      return u
    }
    // 3d-api.si.edu / cdn.3d-api.si.edu
    if (!u.pathname.startsWith('/content/')) {
      throw new Error('Smithsonian path not allowlisted')
    }
    return u
  }

  throw new Error('Host not allowlisted')
}

export function safeFilename(name: string, fallback = 'model.stl'): string {
  const cleaned = (name || fallback).replace(/[^\w.\-()+ ]+/g, '_').trim()
  return cleaned || fallback
}

export function isZipUrl(url: string, filenameHint?: string): boolean {
  const lower = `${url} ${filenameHint || ''}`.toLowerCase()
  return lower.includes('.zip')
}

export function isStlUrl(url: string, filenameHint?: string): boolean {
  const lower = `${url} ${filenameHint || ''}`.toLowerCase()
  return lower.endsWith('.stl') || lower.includes('.stl?')
}
