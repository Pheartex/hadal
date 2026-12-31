import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { AT, clamp, damp, smooth } from '../data/timeline.js'
import { SLOT_X } from '../data/letters.js'

const X = SLOT_X
// Where the machine is. [units, x, y, z, yaw°]
const LANDER = [
  [0, X, 8.2, 3, 20], [1.75, X, 8.2, 3, 26], [2.25, X, 0.6, 3, 34], [2.7, X, -9, 2.5, 48], [3.7, X, -52, 1, 80], [5.2, X, -140, 0, 120],
  [6.1, 14, -205, 0, 150], [7.0, 8, -262, 0, 176], [8.4, 2, -326, 0, 196], [8.9, 1.5, -346, 0, 192], [9.8, 0, -400, 12, 184],
  [10.5, 0, -449, 10, 180], [11.4, 0, -452.5, -20, 180], [12.2, 0, -450.4, -50, 182], [12.62, 0, -449.8, -74, 181], [13.0, 0, -458, -91, 180], [13.3, -2.4, -480, -99, 150],
  [13.75, -8.5, -509.5, -109, 60], [14.75, -8.5, -529.5, -109, 62], [15.75, -8.5, -549.5, -109, 60], [16.7, -8.5, -570, -109, 60], [17.4, 0, -622, -100, 200],
  [18.6, 0, -700, -100, 335], [19.35, 0, -745, -100, 378], [20.6, 0, -829, -100, 384], [21.05, 0, -838.25, -100, 386], [22.3, 0, -838.25, -100, 386],
]

/** Non-uniform Catmull–Rom through keyed values. */
export function track(keys, s, k, clampMono = false) {
  const n = keys.length
  if (s <= keys[0][0]) return keys[0][k]
  if (s >= keys[n - 1][0]) return keys[n - 1][k]
  let i = 1
  while (keys[i][0] < s) i++
  const a = keys[Math.max(0, i - 2)], b = keys[i - 1], c = keys[i], d = keys[Math.min(n - 1, i + 1)]
  const h = c[0] - b[0], t = (s - b[0]) / h
  const slope = (c[k] - b[k]) / h
  let m1 = a === b ? slope : (c[k] - a[k]) / (c[0] - a[0]), m2 = d === c ? slope : (d[k] - b[k]) / (d[0] - b[0])
  if (clampMono) {
    const l = (m, x) => (x === 0 || m * x <= 0 ? 0 : Math.sign(x) * Math.min(Math.abs(m), 3 * Math.abs(x)))
    m1 = l(m1, slope); m2 = l(m2, slope)
    if (a === b) m1 = 0
    if (d === c) m2 = 0
  }
  const t2 = t * t, t3 = t2 * t
  return (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * h * m1 + (-2 * t3 + 3 * t2) * c[k] + (t3 - t2) * h * m2
}

/**
 * Camera keys. `rel` keys are offsets from the machine, so the framing holds while it falls;
 * world keys are fixed points. The spline runs through the live positions of both kinds.
 * wide: how much further back a narrow screen needs to stand.
 */
const CAM = [
  { s: 0, p: [0, 112, 134], l: [0, 0, 5], fov: 34, wide: 1.2 },
  { s: 0.55, p: [3, 86, 104], l: [6, 1, 3], fov: 36, wide: 0.8 },
  { s: 1.25, p: [X + 7, 22, 40], l: [X, 7, 3], fov: 34, wide: 0.3 },
  { s: 1.8, rel: true, p: [3.0, 1.0, 12.4], l: [-0.6, -0.1, 0], fov: 34, wide: 0.25 },
  { s: 2.25, rel: true, p: [2.1, 1.1, 10.2], l: [-0.2, 0.3, 0], fov: 38, wide: 0.25 },
  { s: 2.75, rel: true, p: [1.2, 3.4, 10.5], l: [-0.7, 0.4, 0], fov: 46, wide: 0.2 },
  { s: 3.7, rel: true, p: [-1.9, 5.6, 9.4], l: [0.9, -0.4, 0], fov: 46, wide: 0.2 },
  { s: 4.6, rel: true, p: [-2.4, -6.4, 8.2], l: [0.6, 3.2, 0], fov: 52, wide: 0.2 },
  { s: 5.4, rel: true, p: [1.5, 2.0, 13.5], l: [-1.8, 0.2, 0], fov: 44, wide: 0.25 },
  { s: 6.2, rel: true, p: [8.0, 3.4, 13.5], l: [-2.6, 0, 0], fov: 42, wide: 0.3 },
  { s: 7.0, rel: true, p: [3.6, 1.4, 8.6], l: [-1.2, 0, 0], fov: 38, wide: 0.3 },
  { s: 7.9, rel: true, p: [-2.5, 12.0, 20], l: [0.6, -17, -3.5], fov: 58, wide: 0.2 },
  { s: 8.8, rel: true, p: [-7.5, 13.0, 20], l: [1.0, -9, -4], fov: 54, wide: 0.2 },
  { s: 9.8, rel: true, p: [-1.0, 7.0, 15], l: [0, -4, -4], fov: 48, wide: 0.1 },
  { s: 10.5, p: [3.4, -446.8, 27], l: [0, -451.6, -6], fov: 48, wide: 0 },
  { s: 11.3, p: [-0.9, -451.2, -2], l: [0.4, -451.0, -26], fov: 54, wide: 0 },
  { s: 12.0, p: [2.4, -448.4, -34], l: [-0.6, -451.4, -54], fov: 46, wide: 0 },
  // over the rim: the floor ends under the lens and it looks down into nothing
  { s: 12.45, p: [2.2, -445.8, -47], l: [0, -451.0, -70], fov: 48, wide: 0 },
  { s: 12.8, p: [1.4, -444.2, -67], l: [0, -458, -86], fov: 54, wide: 0 },
  { s: 13.12, p: [0.4, -450.5, -79.5], l: [-0.8, -484, -98], fov: 56, wide: 0 },
  { s: 13.34, p: [-1.4, -486, -81], l: [-2.6, -506, -99.5], fov: 48, wide: 0.1 },
  { s: 13.55, p: [-2.0, -523.0, -80.5], l: [-3.0, -528.4, -100], fov: 40, wide: 0.45 },
  { s: 13.95, p: [-1.3, -523.8, -80.5], l: [-3.0, -528.6, -100], fov: 40, wide: 0.45 },
  { s: 14.55, p: [2.0, -543.0, -80.5], l: [3.0, -548.4, -100], fov: 40, wide: 0.45 },
  { s: 14.95, p: [1.3, -543.8, -80.5], l: [3.0, -548.6, -100], fov: 40, wide: 0.45 },
  { s: 15.55, p: [-2.0, -563.0, -80.5], l: [-3.0, -568.4, -100], fov: 40, wide: 0.45 },
  { s: 15.95, p: [-1.3, -563.8, -80.5], l: [-3.0, -568.6, -100], fov: 40, wide: 0.45 },
  { s: 16.5, p: [0.6, -587.6, -80.5], l: [0, -588, -100], fov: 40, wide: 0.3 },
  { s: 17.0, p: [0, -588.6, -84], l: [0, -588.6, -100], fov: 46, wide: 0.2 },
  { s: 17.5, rel: true, p: [2.5, 6.5, 12], l: [0, -4, 0], fov: 58, wide: 0.1 },
  { s: 18.6, rel: true, p: [-6.5, 9.5, 15], l: [1.5, -5, 0], fov: 56, wide: 0.1 },
  { s: 19.3, rel: true, p: [1.8, 0.4, 7.2], l: [-0.9, -0.5, 0], fov: 42, wide: 0.3 },
  { s: 19.9, rel: true, p: [5.0, 6.5, 12], l: [0, -3, 0], fov: 54, wide: 0.1 },
  { s: 20.6, rel: true, p: [4.4, 3.6, 13], l: [0.5, -1.4, 0], fov: 46, wide: 0.2 },
  { s: 21.2, rel: true, p: [6.5, 0.9, 13.5], l: [5.0, 0.5, -2], fov: 40, wide: 0.2 },
  { s: 22.3, rel: true, p: [12.2, 1.15, 14.5], l: [11.8, 1.75, -4], fov: 40, wide: 0.2 },
]
const FOVK = CAM.map((c) => [c.s, c.fov])

export class Rig {
  constructor(input) {
    this.input = input
    this.camera = new PerspectiveCamera(34, 1, 0.12, 2600)
    this.lander = { pos: new Vector3(), quat: new Quaternion(), yaw: 0 }
    this.look = new Vector3()
    this.par = { x: 0, y: 0 }
    this.shift = { x: 0, y: 0 }
    this.intro = 0
    this.shake = 0
    this.wave = () => 0
    /** a second viewpoint (cup desk, glass worlds) the camera can be drawn into */
    this.override = { k: 0, p: new Vector3(), l: new Vector3(), fov: 30, par: 0.2 }
    this._v = [0, 1, 2, 3].map(() => new Vector3())
    this._a = new Vector3(); this._b = new Vector3()
  }

  landerAt(s, out) {
    return out.set(track(LANDER, s, 1), track(LANDER, s, 2, true), track(LANDER, s, 3))
  }

  spline(s, field, out) {
    let i = 1
    while (i < CAM.length - 1 && CAM[i].s < s) i++
    const ids = [Math.max(0, i - 2), i - 1, i, Math.min(CAM.length - 1, i + 1)]
    const back = clamp(1.55 / this.camera.aspect - 1, 0, 2.5)
    ids.forEach((id, k) => {
      const c = CAM[id], v = this._v[k].fromArray(c[field])
      if (field === 'p' && back > 0) {
        const l = this._a.fromArray(c.l)
        v.sub(l).multiplyScalar(1 + back * c.wide).add(l)
      }
      if (c.rel) v.add(this.lander.pos)
    })
    const [a, b, c, d] = this._v, [ka, kb, kc, kd] = ids.map((id) => CAM[id].s)
    const h = kc - kb, t = clamp((s - kb) / h), t2 = t * t, t3 = t2 * t
    for (const x of ['x', 'y', 'z']) {
      const sl = (c[x] - b[x]) / h
      const m1 = ka === kb ? 0 : (c[x] - a[x]) / (kc - ka), m2 = kd === kc ? 0 : (d[x] - b[x]) / (kd - kb)
      void sl
      out[x] = (2 * t3 - 3 * t2 + 1) * b[x] + (t3 - 2 * t2 + t) * h * m1 + (-2 * t3 + 3 * t2) * c[x] + (t3 - t2) * h * m2
    }
    return out
  }

  update(s, dt, time) {
    const { camera, lander, par } = this
    this.landerAt(s, lander.pos)
    lander.yaw = MathUtils.degToRad(track(LANDER, s, 4))
    // hanging, then floating, then gliding
    const air = 1 - smooth(2.05, 2.3, s), surf = smooth(1.95, 2.2, s) * (1 - smooth(2.45, 2.9, s)), deep = smooth(2.7, 3.4, s) * (1 - smooth(20.9, 21.05, s))
    const sw = 0.055 * air + 0.05 * surf + 0.028 * deep
    if (surf > 0) lander.pos.y += this.wave(lander.pos.x, lander.pos.z) * surf
    lander.quat.setFromAxisAngle(this._a.set(0, 1, 0), lander.yaw)
    this._q ??= new Quaternion()
    lander.quat.multiply(this._q.setFromAxisAngle(this._a.set(1, 0, 0), Math.sin(time * 0.83) * sw)).multiply(this._q.setFromAxisAngle(this._a.set(0, 0, 1), Math.sin(time * 0.61 + 1.3) * sw))
    if (deep > 0) lander.pos.y += Math.sin(time * 0.5) * 0.12 * deep

    const p = this.spline(s, 'p', camera.position)
    const l = this.spline(s, 'l', this.look)
    let fov = track(FOVK, s, 1)
    if (this.intro > 0) {
      const k = this.intro
      p.y += 60 * k; p.z -= 70 * k; l.z += 0
    }
    // the visitor's hand on the camera
    par.x = damp(par.x, this.input.x, 2.6, dt)
    par.y = damp(par.y, this.input.y, 2.6, dt)
    const o = this.override
    if (o.k > 0) { p.lerp(o.p, o.k); l.lerp(o.l, o.k); fov = MathUtils.lerp(fov, o.fov, o.k) }
    const d = this._a.subVectors(l, p), dist = d.length()
    d.normalize()
    const right = this._b.set(-d.z, 0, d.x).normalize()
    const ribs = smooth(10.6, 10.9, s) * (1 - smooth(11.8, 12.1, s)) // no room to lean between the bones
    const pk = Math.min(dist, 26) * 0.045 * MathUtils.lerp(1, o.par, o.k) * (1 - 0.82 * ribs)
    p.addScaledVector(right, par.x * pk)
    p.y += par.y * pk * 0.7
    const ht = time * 0.35
    p.x += Math.sin(ht * 1.7) * 0.02 * Math.min(1, dist / 10); p.y += Math.sin(ht * 1.3 + 2) * 0.025 * Math.min(1, dist / 10)
    if (this.shake > 0.001) { p.x += Math.sin(time * 71) * this.shake; p.y += Math.sin(time * 83 + 1) * this.shake; this.shake *= Math.exp(-dt * 3.4) }
    camera.up.set(0, 1, 0)
    camera.lookAt(l)
    camera.rotateZ(-par.x * 0.012)
    if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov }
    camera.updateProjectionMatrix()
    // lens shift: the picture slides aside for the words without the camera turning
    camera.projectionMatrix.elements[8] = -this.shift.x
    camera.projectionMatrix.elements[9] = -this.shift.y
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    camera.updateMatrixWorld()
  }
}
export { AT }
