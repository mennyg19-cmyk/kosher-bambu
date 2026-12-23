import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { normalizeToMillimeters } from '../lib/glbToStl'
import { A1_MINI_BED_MM } from '../types'

const DRACO_DECODER_PATH = '/draco/'

interface Props {
  /** Object URL or ArrayBuffer already loaded — pass blob URL of .glb */
  url: string
  color?: string
  className?: string
  onMeasured?: (dims: { width: number; depth: number; height: number }) => void
}

export function GlbModelViewer({ url, color = '#00AE42', className, onMeasured }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)
  const onMeasuredRef = useRef(onMeasured)
  onMeasuredRef.current = onMeasured

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) return

    const width = mount.clientWidth || 320
    const height = mount.clientHeight || 320

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xf3f7f4)

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 2000)
    camera.position.set(120, 100, 140)

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(width, height)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    mount.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.dampingFactor = 0.08
    controls.enablePan = false
    controls.minDistance = 40
    controls.maxDistance = 400
    controls.target.set(0, 10, 0)

    scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c4b0, 1.05))
    const dir = new THREE.DirectionalLight(0xffffff, 0.85)
    dir.position.set(80, 120, 60)
    scene.add(dir)

    const bed = A1_MINI_BED_MM
    const grid = new THREE.GridHelper(bed, 18, 0x9bb8a4, 0xd5e4db)
    scene.add(grid)
    const plateGeom = new THREE.PlaneGeometry(bed, bed)
    const plateMat = new THREE.MeshBasicMaterial({
      color: 0xe8f0ea,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    })
    const plate = new THREE.Mesh(plateGeom, plateMat)
    plate.rotation.x = -Math.PI / 2
    plate.position.y = -0.05
    scene.add(plate)

    let root: THREE.Object3D | null = null
    let raf = 0
    let cancelled = false

    const loader = new GLTFLoader()
    const draco = new DRACOLoader()
    draco.setDecoderPath(DRACO_DECODER_PATH)
    loader.setDRACOLoader(draco)
    loader.load(
      url,
      (gltf) => {
        if (cancelled) return
        root = gltf.scene
        normalizeToMillimeters(root)
        // Recolor meshes lightly if they lack materials
        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh
          if (!mesh.isMesh) return
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => {
              const c = (m as THREE.MeshStandardMaterial).clone()
              if ('color' in c) c.color = new THREE.Color(color)
              return c
            })
          } else if (mesh.material) {
            const c = (mesh.material as THREE.MeshStandardMaterial).clone()
            if ('color' in c) c.color = new THREE.Color(color)
            mesh.material = c
          }
        })

        const box = new THREE.Box3().setFromObject(root)
        const size = new THREE.Vector3()
        const center = new THREE.Vector3()
        box.getSize(size)
        box.getCenter(center)
        root.position.sub(center)
        root.position.y += size.y / 2
        scene.add(root)

        onMeasuredRef.current?.({
          width: Math.round(size.x * 10) / 10,
          height: Math.round(size.y * 10) / 10,
          depth: Math.round(size.z * 10) / 10,
        })

        const maxDim = Math.max(size.x, size.y, size.z, 20)
        const dist = maxDim * 2.2
        camera.position.set(dist * 0.85, dist * 0.65, dist * 0.95)
        controls.target.set(0, size.y * 0.35, 0)
        controls.update()
      },
      undefined,
      () => {
        /* leave empty bed */
      },
    )

    const onResize = () => {
      const w = mount.clientWidth
      const h = mount.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    const ro = new ResizeObserver(onResize)
    ro.observe(mount)

    const tick = () => {
      raf = requestAnimationFrame(tick)
      controls.update()
      renderer.render(scene, camera)
    }
    tick()

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      ro.disconnect()
      controls.dispose()
      draco.dispose()
      plateGeom.dispose()
      plateMat.dispose()
      renderer.dispose()
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement)
      }
    }
  }, [url, color])

  return (
    <div
      ref={mountRef}
      className={className}
      style={{ touchAction: 'none', WebkitUserSelect: 'none', userSelect: 'none' }}
      aria-label="Interactive 3D model preview"
    />
  )
}
