import { BufferAttribute, BufferGeometry } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

/** Loads a GLB and returns its meshes by name, unpacked to plain metres. */
export async function loadModel(name, onProgress) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const packed = globalThis.__HADAL_MODELS?.[name] // the one-file build carries them inside the page
  const gltf = packed ? await loader.parseAsync(Uint8Array.from(atob(packed), (c) => c.charCodeAt(0)).buffer, '') : await loader.loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`, (e) => e.total && onProgress?.(e.loaded / e.total))
  gltf.scene.updateMatrixWorld(true)
  const out = {}
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return
    const src = o.geometry, g = new BufferGeometry()
    for (const [n, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 4]]) {
      const a = src.getAttribute(n)
      if (!a) continue
      const arr = new Float32Array(a.count * size).fill(1)
      const get = ['getX', 'getY', 'getZ', 'getW']
      for (let i = 0; i < a.count; i++) for (let k = 0; k < Math.min(size, a.itemSize); k++) arr[i * size + k] = a[get[k]](i)
      const b = new BufferAttribute(arr, size)
      if (n === 'position') b.applyMatrix4(o.matrixWorld)
      if (n === 'normal') b.transformDirection(o.matrixWorld)
      g.setAttribute(n, b)
    }
    if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
    g.setIndex(new BufferAttribute(new Uint32Array(src.index.array), 1))
    out[o.name] = g
  })
  return out
}
