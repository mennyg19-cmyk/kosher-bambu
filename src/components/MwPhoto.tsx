/** MakerWorld CDN photos — load directly with no-referrer (no image proxy needed). */
export function MwPhoto({
  src,
  alt,
  className,
  loading = 'lazy',
}: {
  src: string
  alt: string
  className?: string
  loading?: 'lazy' | 'eager'
}) {
  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      className={className}
      draggable={false}
    />
  )
}
