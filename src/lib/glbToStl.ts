import JSZip from 'jszip'
import * as THREE from 'three'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js'
import { A1_MINI_BED_MM } from '../types'

/** Local Draco decoders (copied from three/examples/jsm/libs/draco/gltf). */
const DRACO_DECODER_PATH = '/draco/'

function createGltfLoader(): GLTFLoader {
  const loader = new GLTFLoader()
  const draco = new DRACOLoader()
  draco.setDecoderPath(DRACO_DECODER_PATH)
  loader.setDRACOLoader(draco)
  return loader
}

export interface GlbMeshResult {
  stlBlob: Blob
  dimensions: { width: number; depth: number; height: number }
  fitsBed: boolean
}

function collectMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = []
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh)
  })
  return meshes
}

/** Merge all meshes into one BufferGeometry in world space (mm assumed). */
function mergeToGeometry(meshes: THREE.Mesh[]): THREE.BufferGeometry {
  const geometries: THREE.BufferGeometry[] = []
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false)
    const geom = mesh.geometry.clone()
    geom.applyMatrix4(mesh.matrixWorld)
    geometries.push(geom)
  }
  if (geometries.length === 0) {
    throw new Error('No mesh found in GLB')
  }
  // Merge manually to avoid BufferGeometryUtils dependency churn
  const positions: number[] = []
  for (const g of geometries) {
    const pos = g.getAttribute('position')
    if (!pos) continue
    const index = g.getIndex()
    if (index) {
      for (let i = 0; i < index.count; i++) {
        const vi = index.getX(i)
        positions.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi))
      }
    } else {
      for (let i = 0; i < pos.count; i++) {
        positions.push(pos.getX(i), pos.getY(i), pos.getZ(i))
      }
    }
    g.dispose()
  }
  const merged = new THREE.BufferGeometry()
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  merged.computeVertexNormals()
  return merged
}

export async function unzipGlb(zipBuffer: ArrayBuffer): Promise<ArrayBuffer> {
  const zip = await JSZip.loadAsync(zipBuffer)
  const names = Object.keys(zip.files).filter((n) => n.toLowerCase().endsWith('.glb'))
  const prefer =
    names.find((n) => n.toLowerCase().includes('input_plate_1')) ??
    names.find((n) => !n.includes('/')) ??
    names[0]
  if (!prefer) throw new Error('No .glb found in zip')
  const file = zip.files[prefer]
  return file.async('arraybuffer')
}

export async function loadGlbScene(glbBuffer: ArrayBuffer): Promise<THREE.Group> {
  const loader = createGltfLoader()
  const gltf = await loader.parseAsync(glbBuffer, '')
  normalizeToMillimeters(gltf.scene)
  return gltf.scene
}

/**
 * MakerWorld GLBs are often authored in meters. If the bounding box is tiny
 * (< ~5 units on the longest axis), treat units as meters and scale to mm.
 */
export function normalizeToMillimeters(scene: THREE.Object3D): number {
  const box = new THREE.Box3().setFromObject(scene)
  const size = new THREE.Vector3()
  box.getSize(size)
  const maxDim = Math.max(size.x, size.y, size.z)
  if (maxDim > 0 && maxDim < 5) {
    scene.scale.multiplyScalar(1000)
    scene.updateMatrixWorld(true)
    return 1000
  }
  return 1
}

export function measureScene(scene: THREE.Object3D): {
  width: number
  depth: number
  height: number
  fitsBed: boolean
} {
  const box = new THREE.Box3().setFromObject(scene)
  const size = new THREE.Vector3()
  box.getSize(size)
  const width = Math.round(size.x * 10) / 10
  const height = Math.round(size.y * 10) / 10
  const depth = Math.round(size.z * 10) / 10
  const fitsBed =
    width <= A1_MINI_BED_MM && depth <= A1_MINI_BED_MM && height <= A1_MINI_BED_MM
  return { width, depth, height, fitsBed }
}

export async function glbBufferToStl(glb: ArrayBuffer): Promise<GlbMeshResult> {
  const scene = await loadGlbScene(glb)
  const dims = measureScene(scene)
  const meshes = collectMeshes(scene)
  const geometry = mergeToGeometry(meshes)
  // Export binary STL in millimeters
  const mesh = new THREE.Mesh(geometry)
  const exporter = new STLExporter()
  const result = exporter.parse(mesh, { binary: true }) as DataView
  geometry.dispose()
  const bytes = new Uint8Array(
    result.buffer,
    result.byteOffset,
    result.byteLength,
  ).slice()
  const stlBlob = new Blob([bytes], { type: 'model/stl' })
  return { stlBlob, dimensions: dims, fitsBed: dims.fitsBed }
}

export async function glbZipToStl(zipBuffer: ArrayBuffer): Promise<GlbMeshResult> {
  const glb = await unzipGlb(zipBuffer)
  return glbBufferToStl(glb)
}

export function slugToStlName(slug: string, title: string): string {
  const base = (slug || title || 'model')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64)
  return `${base || 'model'}.stl`
}
