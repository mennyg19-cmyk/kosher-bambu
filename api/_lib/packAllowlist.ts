/**
 * Strict allowlist for /api/pack-stl — NASA-only fallback proxy.
 * Smithsonian STLs/ZIPs are fetched client-side (3d-api.si.edu CORS + fflate)
 * because Vercel datacenter IPs get WAF 403 and Hobby responses cap at 4.5 MB.
 */

export const PACK_UA = 'KosherBambu/1.0 (+https://github.com/mennyg19-cmyk/kosher-bambu)'

const NASA_HOST = 'raw.githubusercontent.com'
const NASA_PREFIX = '/nasa/NASA-3D-Resources/'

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
    // Proxy is STL-only (images/ZIPs are not proxied server-side)
    if (!lower.endsWith('.stl')) {
      throw new Error('NASA file type not allowlisted (STL only)')
    }
    return u
  }

  // Explicitly reject Smithsonian — client must fetch 3d-api.si.edu directly
  if (
    u.hostname === '3d-api.si.edu' ||
    u.hostname === 'cdn.3d-api.si.edu' ||
    u.hostname === 'ids.si.edu'
  ) {
    throw new Error('Smithsonian must be fetched client-side (CORS); proxy disabled')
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
