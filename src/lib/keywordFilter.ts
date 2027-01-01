import { DEFAULT_BLOCKED_KEYWORDS } from '../data/defaultBlocklist'
import { findBlockedKeyword, isBlockedText, type FilterFields } from '../../api/_lib/blocklist'

/** The browser runs the exact matcher the server routes use (api/_lib/blocklist.ts). */
export { findBlockedPrepared, prepareText, type PreparedText } from '../../api/_lib/blocklist'
export { DEFAULT_BLOCKED_KEYWORDS, findBlockedKeyword }

export function isBlockedContent(
  fields: FilterFields & { description?: string },
  keywords: string[] = DEFAULT_BLOCKED_KEYWORDS,
): boolean {
  return isBlockedText(fields, keywords)
}

/** The text fields of a model detail response (it also carries URLs, which must not be matched). */
export function detailFields({ title, summary, slug, tags, creator }: FilterFields): FilterFields {
  return { title, summary, slug, tags, creator }
}

let defaultKeywordsFingerprint = ''

/** True when `keywords` is the built-in default list (by reference or content). */
export function isDefaultBlockedKeywords(keywords: string[]): boolean {
  if (keywords === DEFAULT_BLOCKED_KEYWORDS) return true
  if (keywords.length !== DEFAULT_BLOCKED_KEYWORDS.length) return false
  if (!defaultKeywordsFingerprint) {
    defaultKeywordsFingerprint = DEFAULT_BLOCKED_KEYWORDS.join('\0')
  }
  // Parent Mode persists a copy — compare contents without sorting (stable order)
  return keywords.join('\0') === defaultKeywordsFingerprint
}

/**
 * Keywords for a family that saved its own list: their list plus every built-in word added since
 * they saved it. `seenDefaults` is the built-in list at that time (null for saves made before it was
 * recorded), so a built-in word the parent removed stays removed.
 */
export function mergeSavedKeywords(saved: string[] | null, seenDefaults: string[] | null): string[] {
  if (!saved) return DEFAULT_BLOCKED_KEYWORDS
  const known = new Set([...saved, ...(seenDefaults ?? [])])
  const added = DEFAULT_BLOCKED_KEYWORDS.filter((k) => !known.has(k))
  const merged = [...saved, ...added]
  const mergedSet = new Set(merged)
  const sameAsDefault =
    mergedSet.size === DEFAULT_BLOCKED_KEYWORDS.length &&
    DEFAULT_BLOCKED_KEYWORDS.every((k) => mergedSet.has(k))
  return sameAsDefault ? DEFAULT_BLOCKED_KEYWORDS : merged
}
