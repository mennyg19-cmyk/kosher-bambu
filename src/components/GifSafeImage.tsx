import {
  useEffect,
  useId,
  useRef,
  useState,
  type HTMLAttributeReferrerPolicy,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'
import {
  getCurrentPlayingGifId,
  isGifUrl,
  notifyGifPlaying,
  resolveStaticPoster,
  subscribeGifPlayback,
} from '../lib/gifSafeMedia'

interface Props {
  src: string
  alt: string
  className?: string
  /** Applied to the outer relative wrapper (defaults to filling parent). */
  wrapperClassName?: string
  loading?: 'lazy' | 'eager'
  /** Extra non-GIF URLs to prefer as the stopped poster (e.g. model gallery). */
  posterCandidates?: Array<string | null | undefined> | null
  /**
   * When false (e.g. gallery thumbs), never mount the animated GIF — static poster only.
   * Still shows a small GIF badge when the source is a GIF.
   */
  interactive?: boolean
  /** Optional: tap on the image (not the play control) — e.g. open the card. */
  onActivate?: () => void
  referrerPolicy?: HTMLAttributeReferrerPolicy
  /** Overlay content under the play control (e.g. card badges). */
  children?: ReactNode
}

/**
 * Catalog / gallery image that never auto-loads animated GIFs.
 * Stopped = static JPEG/PNG poster only (raw .gif URL is not in the DOM).
 * Play mounts the GIF; Pause or scroll-out unmounts it again.
 */
export function GifSafeImage({
  src,
  alt,
  className,
  wrapperClassName = 'relative h-full w-full',
  loading = 'lazy',
  posterCandidates,
  interactive = true,
  onActivate,
  referrerPolicy = 'no-referrer',
  children,
}: Props) {
  const reactId = useId()
  const instanceId = useRef(`gif-${reactId}`).current
  const rootRef = useRef<HTMLDivElement>(null)
  const gif = isGifUrl(src)
  const poster = resolveStaticPoster(src, posterCandidates)
  const [playing, setPlaying] = useState(false)

  // New source → always stop (never carry play across gallery slides)
  useEffect(() => {
    setPlaying(false)
  }, [src])

  // Another GIF started → stop this one
  useEffect(() => {
    if (!gif || !interactive) return
    return subscribeGifPlayback((id) => {
      if (id !== instanceId) setPlaying(false)
    })
  }, [gif, interactive, instanceId])

  // Scroll out of view → unmount GIF immediately (Safari memory)
  useEffect(() => {
    if (!gif || !interactive || !playing) return
    const el = rootRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) return
        setPlaying(false)
        if (getCurrentPlayingGifId() === instanceId) notifyGifPlaying(null)
      },
      { threshold: 0.05 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [gif, interactive, playing, instanceId])

  useEffect(() => {
    return () => {
      if (getCurrentPlayingGifId() === instanceId) notifyGifPlaying(null)
    }
  }, [instanceId])

  function stop(): void {
    setPlaying(false)
    if (getCurrentPlayingGifId() === instanceId) notifyGifPlaying(null)
  }

  function toggle(e: MouseEvent | PointerEvent): void {
    e.preventDefault()
    e.stopPropagation()
    if (playing) {
      stop()
      return
    }
    notifyGifPlaying(instanceId)
    setPlaying(true)
  }

  const showGif = Boolean(gif && interactive && playing)
  const displaySrc = showGif ? src : poster

  return (
    <div
      ref={rootRef}
      className={wrapperClassName}
      onClick={
        onActivate
          ? (e) => {
              if ((e.target as HTMLElement).closest('[data-gif-control]')) return
              onActivate()
            }
          : undefined
      }
      onKeyDown={
        onActivate
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onActivate()
              }
            }
          : undefined
      }
      role={onActivate ? 'button' : undefined}
      tabIndex={onActivate ? 0 : undefined}
    >
      {displaySrc ? (
        <img
          key={showGif ? `gif-${src}` : `poster-${displaySrc}`}
          src={displaySrc}
          alt={alt}
          loading={loading}
          decoding="async"
          referrerPolicy={referrerPolicy}
          className={className}
          draggable={false}
        />
      ) : (
        <div
          className={`${className ?? ''} flex items-center justify-center bg-[#d8e4dc]`}
          aria-hidden
        >
          <span className="rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-bold text-white">
            GIF
          </span>
        </div>
      )}

      {children}

      {gif && interactive && (
        <button
          type="button"
          data-gif-control
          aria-label={playing ? 'Stop GIF' : 'Play GIF'}
          onClick={toggle}
          onPointerDown={(e) => {
            e.stopPropagation()
          }}
          className="absolute bottom-2 right-2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/55 text-sm text-white shadow-md backdrop-blur-sm transition active:scale-95"
        >
          {playing ? '■' : '▶'}
        </button>
      )}

      {gif && !interactive && (
        <span
          className="pointer-events-none absolute bottom-1 right-1 z-10 rounded bg-black/50 px-1 py-0.5 text-[9px] font-bold tracking-wide text-white"
          aria-hidden
        >
          GIF
        </span>
      )}
    </div>
  )
}
