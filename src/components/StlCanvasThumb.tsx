import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'

const cache = new Map<string, string>()

/** Offscreen Three.js render → crisp PNG data-URL thumbnail for starter STLs. */
export function StlCanvasThumb({
  url,
  color = '#00AE42',
  className,
}: {
  url: string
  color?: string
  className?: string
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [src, setSrc] = useState<string | null>(() => cache.get(url) ?? null)

  useEffect(() => {
    if (src) return
    const host = hostRef.current
    if (!host) return

    let cancelled = false
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        io.disconnect()
        void renderThumb(url, color).then((dataUrl) => {
          if (cancelled || !dataUrl) return
          cache.set(url, dataUrl)
          setSrc(dataUrl)
        })
      },
      { rootMargin: '120px' },
    )
    io.observe(host)
    return () => {
      cancelled = true
      io.disconnect()
    }
  }, [url, color, src])

  if (src) {
    return (
      <img src={src} alt="" className={className} loading="lazy" decoding="async" draggable={false} />
    )
  }
  return (
    <div
      ref={hostRef}
      className={`${className ?? ''} bg-gradient-to-br from-[#eef6f0] to-[#d8e8de]`}
      aria-hidden
    />
  )
}

async function renderThumb(url: string, color: string): Promise<string | null> {
  const size = 256
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  })
  renderer.setSize(size, size)
  renderer.setPixelRatio(1)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.setClearColor(0x000000, 0)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xeef6f0)
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 2000)
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c4b0, 1.1))
  const dir = new THREE.DirectionalLight(0xffffff, 0.85)
  dir.position.set(60, 90, 40)
  scene.add(dir)

  try {
    const geometry = await new Promise<THREE.BufferGeometry>((resolve, reject) => {
      new STLLoader().load(url, resolve, undefined, reject)
    })
    geometry.computeVertexNormals()
    geometry.center()
    geometry.rotateX(-Math.PI / 2)
    geometry.computeBoundingBox()
    const bb = geometry.boundingBox!
    geometry.translate(0, -bb.min.y, 0)

    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      metalness: 0.08,
      roughness: 0.42,
    })
    const mesh = new THREE.Mesh(geometry, mat)
    scene.add(mesh)

    const size3 = new THREE.Vector3()
    geometry.boundingBox!.getSize(size3)
    const maxDim = Math.max(size3.x, size3.y, size3.z, 10)
    const dist = maxDim * 2.35
    camera.position.set(dist * 0.9, dist * 0.7, dist)
    camera.lookAt(0, size3.y * 0.35, 0)
    renderer.render(scene, camera)

    const dataUrl = renderer.domElement.toDataURL('image/png')
    geometry.dispose()
    mat.dispose()
    renderer.dispose()
    return dataUrl
  } catch {
    renderer.dispose()
    return null
  }
}
