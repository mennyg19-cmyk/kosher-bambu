/** Detect animated GIF URLs (path or nested `url=` / `src=` query values). */
const GIF_EXT = /\.gif(?:$|[?#])/i

/**
 * MakerWorld / Aliyun OSS: resize + JPEG for catalog thumbs (GIF and static).
 * Verified: `?x-oss-process=image/resize,w_480/format,jpeg` → Content-Type: image/jpeg
 * Prefer `format,jpeg` over `format,jpg` (jpg may return webp).
 */
const MW_THUMB_PROCESS = 'image/resize,w_480/format,jpeg'

export function isGifUrl(url: string | null | undefined): boolean {
  if (!url) return false
  try {
    const u = new URL(url, 'https://example.invalid')
    if (GIF_EXT.test(u.pathname)) return true
    for (const key of ['url', 'src', 'image', 'image_url']) {
      const nested = u.searchParams.get(key)
      if (nested && isGifUrl(decodeURIComponent(nested))) return true
    }
    return false
  } catch {
    return GIF_EXT.test(url)
  }
}

export function firstStaticUrl(
  urls: Array<string | null | undefined> | null | undefined,
): string | null {
  if (!urls) return null
  for (const u of urls) {
    if (u && !isGifUrl(u)) return u
  }
  return null
}

export function isMakerworldCdnUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return /(^|\.)bblmw\.com$/i.test(u.hostname) || /makerworld/i.test(u.hostname)
  } catch {
    return false
  }
}

/**
 * Apply OSS resize to ANY makerworld.bblmw.com image (covers, gallery, GIFs).
 * Full-res MakerWorld PNGs/JPEGs are multi-MB and choke iPhone Safari scrolling.
 */
export function makerworldCatalogThumbUrl(url: string): string {
  try {
    const u = new URL(url)
    if (!isMakerworldCdnUrl(url)) return url
    u.searchParams.delete('x-oss-process')
    u.searchParams.set('x-oss-process', MW_THUMB_PROCESS)
    return u.toString()
  } catch {
    return url
  }
}

/** @deprecated Prefer makerworldCatalogThumbUrl — same OSS process for all MW images. */
export function makerworldStaticPosterUrl(gifUrl: string): string | null {
  if (!isMakerworldCdnUrl(gifUrl)) return null
  return makerworldCatalogThumbUrl(gifUrl)
}

/**
 * Best static poster for a media URL while stopped:
 * 1) first non-GIF from posterCandidates
 * 2) MakerWorld OSS JPEG transform of the GIF itself
 * 3) null → caller should use a CSS placeholder (never mount the raw GIF)
 *
 * Non-GIF MakerWorld URLs are always returned with OSS resize applied.
 */
export function resolveStaticPoster(
  src: string,
  posterCandidates?: Array<string | null | undefined> | null,
): string | null {
  if (!isGifUrl(src)) {
    return isMakerworldCdnUrl(src) ? makerworldCatalogThumbUrl(src) : src
  }
  const fromGallery = firstStaticUrl(posterCandidates)
  if (fromGallery) {
    return isMakerworldCdnUrl(fromGallery)
      ? makerworldCatalogThumbUrl(fromGallery)
      : fromGallery
  }
  return makerworldCatalogThumbUrl(src)
}

/** Simple bus so only one GIF plays at a time across the page. */
type GifPlayListener = (playingId: string | null) => void
const listeners = new Set<GifPlayListener>()
let currentPlayingId: string | null = null

export function subscribeGifPlayback(listener: GifPlayListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function notifyGifPlaying(id: string | null): void {
  currentPlayingId = id
  for (const l of listeners) l(id)
}

export function getCurrentPlayingGifId(): string | null {
  return currentPlayingId
}
