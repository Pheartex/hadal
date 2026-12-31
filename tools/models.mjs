// npm run models [name…]: Blender (headless) → raw GLB → pruned, meshopt-compressed GLB in public/models
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt, prune, weld } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pf = 'C:/Program Files/Blender Foundation'
const exe = process.env.BLENDER_PATH || (fs.existsSync(pf) && fs.readdirSync(pf).sort().reverse().map((d) => path.join(pf, d, 'blender.exe')).find((p) => fs.existsSync(p))) || 'blender'
const ALL = ['lander', 'whalefall', 'animals']
const names = process.argv.slice(2).length ? process.argv.slice(2) : ALL
await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
fs.mkdirSync(path.join(root, 'blender/.out'), { recursive: true })
for (const n of names) {
  const raw = path.join(root, 'blender/.out', `${n}.glb`)
  const t = Date.now()
  // two threads and low priority: this runs on a laptop somebody is using
  const r = spawnSync(exe, ['--background', '--factory-startup', '--threads', '2', '--python-exit-code', '3', '--python', path.join(root, 'blender', `${n}.py`), '--', raw], { encoding: 'utf8', maxBuffer: 1e8 })
  const out = `${r.stdout}\n${r.stderr}`
  if (r.status !== 0) { console.error(out.split('\n').filter((l) => !/^\s*$/.test(l)).slice(-25).join('\n')); process.exit(1) }
  console.log(out.split('\n').filter((l) => /EXPORTED|INFO:/.test(l)).join('\n'))
  const doc = await io.read(raw)
  await doc.transform(weld(), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, quantizeTexcoord: 12 }))
  const dst = path.join(root, 'public/models', `${n}.glb`)
  await io.write(dst, doc)
  const tris = doc.getRoot().listMeshes().map((m) => `${m.getName()}:${Math.round(m.listPrimitives().reduce((a, p) => a + p.getIndices().getCount() / 3, 0))}`)
  console.log(`${n}: ${(fs.statSync(dst).size / 1024) | 0} KB, ${((Date.now() - t) / 1000).toFixed(1)} s\n  ${tris.join(' ')}`)
}
