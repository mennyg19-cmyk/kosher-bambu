import type { ReactNode } from 'react'
import { GifSafeImage } from './GifSafeImage'

/** MakerWorld CDN photos — GIF-safe, lazy, no-referrer (no image proxy needed). */
export function MwPhoto({
  src,
  alt,
  className,
  loading = 'lazy',
  posterCandidates,
  interactive = true,
  onActivate,
  children,
}: {
  src: string
  alt: string
  className?: string
  loading?: 'lazy' | 'eager'
  posterCandidates?: Array<string | null | undefined> | null
  interactive?: boolean
  onActivate?: () => void
  children?: ReactNode
}) {
  return (
    <GifSafeImage
      src={src}
      alt={alt}
      className={className}
      loading={loading}
      posterCandidates={posterCandidates}
      interactive={interactive}
      onActivate={onActivate}
    >
      {children}
    </GifSafeImage>
  )
}
