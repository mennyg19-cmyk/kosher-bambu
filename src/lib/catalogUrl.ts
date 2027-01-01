declare const __CATALOG_VERSION__: string

/**
 * Saved catalogs are cached for weeks by the browser and the service worker. The content hash in the
 * URL makes devices drop an old copy as soon as the app updates, so removed models disappear at once.
 */
export function catalogUrl(path: string): string {
  return `${path}?v=${__CATALOG_VERSION__}`
}
