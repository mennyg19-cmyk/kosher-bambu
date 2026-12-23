import JSZip from 'jszip'
import type { ModelDimensions } from '../types'

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Best-effort 3MF bounds from model XML vertices.
 * Returns null when geometry cannot be parsed (caller can use manual dims).
 */
export async function parse3mfBounds(buffer: ArrayBuffer): Promise<ModelDimensions | null> {
  try {
    const zip = await JSZip.loadAsync(buffer)
    const modelFiles = Object.keys(zip.files).filter(
      (n) => /3d\/.*\.model$/i.test(n) || n.toLowerCase().endsWith('.model'),
    )
    if (modelFiles.length === 0) return null

    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity
    let maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity
    let found = false

    for (const name of modelFiles) {
      const xml = await zip.files[name].async('text')
      const re = /<vertex\b[^>]*\bx\s*=\s*"([^"]+)"[^>]*\by\s*=\s*"([^"]+)"[^>]*\bz\s*=\s*"([^"]+)"/gi
      let m: RegExpExecArray | null
      while ((m = re.exec(xml))) {
        const x = parseFloat(m[1])
        const y = parseFloat(m[2])
        const z = parseFloat(m[3])
        if (![x, y, z].every(Number.isFinite)) continue
        found = true
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (z < minZ) minZ = z
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
        if (z > maxZ) maxZ = z
      }
    }

    if (!found) return null
    return {
      width: round2(maxX - minX),
      depth: round2(maxY - minY),
      height: round2(maxZ - minZ),
    }
  } catch {
    return null
  }
}
