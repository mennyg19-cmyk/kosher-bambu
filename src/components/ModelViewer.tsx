import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { A1_MINI_BED_MM } from '../types'

interface Props {
  url: string
  color: string
  className?: string
}

export function ModelViewer({ url, color, className }: Props) {
  const mountRef = useRef<HTMLDivElement>(null)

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

    const hemi = new THREE.HemisphereLight(0xffffff, 0xb8c4b0, 1.05)
    scene.add(hemi)
    const dir = new THREE.DirectionalLight(0xffffff, 0.85)
    dir.position.set(80, 120, 60)
    scene.add(dir)

    // A1 mini build plate grid (180×180 mm)
    const bed = A1_MINI_BED_MM
    const grid = new THREE.GridHelper(bed, 18, 0x9bb8a4, 0xd5e4db)
    grid.position.y = 0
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

    const bedEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(bed, bed)),
      new THREE.LineBasicMaterial({ color: 0x6a9a7a }),
    )
    bedEdge.rotation.x = -Math.PI / 2
    bedEdge.position.y = 0.02
    scene.add(bedEdge)

    let mesh: THREE.Mesh | null = null
    let raf = 0
    let cancelled = false

    const loader = new STLLoader()
    loader.load(
      url,
      (geometry) => {
        if (cancelled) {
          geometry.dispose()
          return
        }
        geometry.computeVertexNormals()
        geometry.center()
        // Sit flat on bed: shift so min Y = 0 after centering & rotating
        geometry.computeBoundingBox()
        const bb = geometry.boundingBox!
        // STLLoader loads Z-up typically; rotate to Y-up for Three.js
        geometry.rotateX(-Math.PI / 2)
        geometry.computeBoundingBox()
        const bb2 = geometry.boundingBox!
        geometry.translate(0, -bb2.min.y, 0)

        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(color),
          metalness: 0.08,
          roughness: 0.45,
        })
        mesh = new THREE.Mesh(geometry, mat)
        scene.add(mesh)

        const size = new THREE.Vector3()
        geometry.boundingBox!.getSize(size)
        const maxDim = Math.max(size.x, size.y, size.z, 20)
        const dist = maxDim * 2.2
        camera.position.set(dist * 0.85, dist * 0.65, dist * 0.95)
        controls.target.set(0, size.y * 0.35, 0)
        controls.update()
        void bb
      },
      undefined,
      () => {
        // load error — leave empty bed
      },
    )

    const onResize = () => {
      if (!mount) return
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
      if (mesh) {
        mesh.geometry.dispose()
        ;(mesh.material as THREE.Material).dispose()
      }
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
