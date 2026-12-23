import type { ModelDimensions } from '../types'

export interface BoundsResult {
  dimensions: ModelDimensions
  triangleCount: number
  format: 'binary' | 'ascii'
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function parseStlBounds(buffer: ArrayBuffer): BoundsResult {
  const bytes = new Uint8Array(buffer)
  // Heuristic: if bytes 84.. look like binary and size matches, treat as binary
  if (bytes.length >= 84) {
    const view = new DataView(buffer)
    const triCount = view.getUint32(80, true)
    const expected = 84 + triCount * 50
    if (triCount > 0 && expected === bytes.length) {
      return parseBinaryStl(view, triCount)
    }
  }
  // Fallback ASCII
  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  if (/solid\s/i.test(text) && /facet\s+normal/i.test(text)) {
    return parseAsciiStl(text)
  }
  // Last resort: try binary even if size mismatched (some writers pad)
  if (bytes.length >= 84) {
    const view = new DataView(buffer)
    const triCount = view.getUint32(80, true)
    if (triCount > 0 && 84 + triCount * 50 <= bytes.length) {
      return parseBinaryStl(view, triCount)
    }
  }
  throw new Error('Unrecognized STL format')
}

function parseBinaryStl(view: DataView, triCount: number): BoundsResult {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity

  for (let i = 0; i < triCount; i++) {
    const base = 84 + i * 50 + 12 // skip normal
    for (let v = 0; v < 3; v++) {
      const o = base + v * 12
      const x = view.getFloat32(o, true)
      const y = view.getFloat32(o + 4, true)
      const z = view.getFloat32(o + 8, true)
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (z < minZ) minZ = z
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
      if (z > maxZ) maxZ = z
    }
  }

  return {
    format: 'binary',
    triangleCount: triCount,
    dimensions: {
      width: round2(maxX - minX),
      depth: round2(maxY - minY),
      height: round2(maxZ - minZ),
    },
  }
}

function parseAsciiStl(text: string): BoundsResult {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity
  let triangles = 0
  const re = /vertex\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)\s+([-+eE0-9.]+)/g
  let m: RegExpExecArray | null
  let vertexInFacet = 0
  while ((m = re.exec(text))) {
    const x = parseFloat(m[1])
    const y = parseFloat(m[2])
    const z = parseFloat(m[3])
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (z < minZ) minZ = z
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
    if (z > maxZ) maxZ = z
    vertexInFacet++
    if (vertexInFacet === 3) {
      triangles++
      vertexInFacet = 0
    }
  }
  if (!Number.isFinite(minX)) throw new Error('No vertices found in ASCII STL')
  return {
    format: 'ascii',
    triangleCount: triangles,
    dimensions: {
      width: round2(maxX - minX),
      depth: round2(maxY - minY),
      height: round2(maxZ - minZ),
    },
  }
}

export function fitsA1Mini(dims: ModelDimensions, bed = 180): boolean {
  return dims.width <= bed && dims.depth <= bed && dims.height <= bed
}

export function formatDims(dims: ModelDimensions): string {
  return `${dims.width}×${dims.depth}×${dims.height} mm`
}
