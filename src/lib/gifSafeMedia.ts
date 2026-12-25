/** Detect animated GIF URLs (path or nested `url=` / `src=` query values). */
const GIF_EXT = /\.gif(?:$|[?#])/i

/**
 * MakerWorld / Aliyun OSS: convert an animated GIF to a static JPEG poster.
 * Verified: `?x-oss-process=image/resize,w_480/format,jpeg` → Content-Type: image/jpeg
 * (not image/gif). Prefer `format,jpeg` over `format,jpg` (jpg may return webp).
 */
const MW_STATIC_PROCESS = 'image/resize,w_480/format,jpeg'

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

/** Append or replace OSS image process for makerworld.bblmw.com GIF URLs. */
export function makerworldStaticPosterUrl(gifUrl: string): string | null {
  try {
    const u = new URL(gifUrl)
    if (!/(^|\.)bblmw\.com$/i.test(u.hostname) && !/makerworld/i.test(u.hostname)) {
      return null
    }
    u.searchParams.delete('x-oss-process')
    u.searchParams.set('x-oss-process', MW_STATIC_PROCESS)
    return u.toString()
  } catch {
    return null
  }
}

/**
 * Best static poster for a media URL while stopped:
 * 1) first non-GIF from posterCandidates
 * 2) MakerWorld OSS JPEG transform of the GIF itself
 * 3) null → caller should use a CSS placeholder (never mount the raw GIF)
 */
export function resolveStaticPoster(
  src: string,
  posterCandidates?: Array<string | null | undefined> | null,
): string | null {
  if (!isGifUrl(src)) return src
  const fromGallery = firstStaticUrl(posterCandidates)
  if (fromGallery) return fromGallery
  return makerworldStaticPosterUrl(src)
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
