import { Color, Vector3 } from 'three'
import { env } from '../render/env.js'
import { track } from '../core/Rig.js'
import { bump, clamp, damp, lerp, smooth } from '../data/timeline.js'

// y, up(rgb), mid(rgb), down(rgb), extinction rgb, inscatter density
const WATER = [
  [8, 0.050, 0.090, 0.088, 0.016, 0.040, 0.043, 0.004, 0.014, 0.017, 0.09, 0.045, 0.042, 0.045],
  [-1, 0.200, 0.340, 0.320, 0.045, 0.110, 0.116, 0.008, 0.030, 0.036, 0.10, 0.036, 0.032, 0.038],
  [-16, 0.110, 0.270, 0.290, 0.018, 0.074, 0.092, 0.003, 0.018, 0.027, 0.11, 0.032, 0.026, 0.033],
  [-52, 0.020, 0.120, 0.185, 0.004, 0.030, 0.056, 0.000, 0.006, 0.014, 0.12, 0.030, 0.022, 0.027],
  [-105, 0.005, 0.054, 0.100, 0.001, 0.014, 0.028, 0.000, 0.002, 0.006, 0.11, 0.030, 0.020, 0.023],
  [-165, 0.002, 0.025, 0.054, 0.0005, 0.0068, 0.0150, 0.000, 0.0015, 0.0033, 0.09, 0.029, 0.020, 0.020],
  [-225, 0.0005, 0.0062, 0.0150, 0.0002, 0.0018, 0.0044, 0.000, 0.0003, 0.0010, 0.07, 0.028, 0.020, 0.019],
  [-300, 0.0002, 0.0007, 0.0020, 0.0001, 0.0004, 0.0011, 0.0000, 0.0001, 0.0004, 0.040, 0.023, 0.020, 0.019],
  [-900, 0.0002, 0.0006, 0.0014, 0.0001, 0.0003, 0.0008, 0.0000, 0.0001, 0.0003, 0.038, 0.023, 0.020, 0.019],
].map((r) => [-r[0], ...r.slice(1)])
const EXP = [[0, 1.02], [2.2, 1.0], [2.4, 1.12], [3.7, 1.75], [5.2, 3.8], [6.2, 5.4], [7.0, 2.4], [7.6, 2.0], [9.8, 1.9], [13, 1.7], [17, 1.7], [21, 1.6], [22.2, 1.6]]

/** Decides, for every point of the dive, what light there is. */
export class Mood {
  constructor(app) {
    this.app = app
    this.dark = 0 // visitor holds the lamp off
    this.lampK = 0
    this.flick = 1
    this.aim = new Vector3(0, -1, 0)
    this._v = new Vector3()
  }

  update(s, dt, t) {
    const { rig, pipe, input } = this.app
    const cam = rig.camera, L = rig.lander, fx = pipe.fx
    const y = -cam.position.y
    const w = (k) => track(WATER, y, k, true)
    env.uFogUp.value.setRGB(w(1), w(2), w(3))
    env.uFogMid.value.setRGB(w(4), w(5), w(6))
    env.uFogDn.value.setRGB(w(7), w(8), w(9))
    env.uAbs.value.set(w(10), w(11), w(12))
    env.uFogDen.value = w(13)
    env.uAirDen.value = 0.00055 / (1 + clamp(1.55 / cam.aspect - 1, 0, 2.5))

    // lights out
    const can = s > 6.9 && s < 20.4
    const want = can && input.hold && !this.app.modal ? 1 : 0
    if (want !== this._want) { this._want = want; this.app.onDark?.(want) }
    this.dark = damp(this.dark, want, want ? 9 : 5, dt)
    env.uBio.value = damp(env.uBio.value, want, want ? 1.7 : 5, dt)

    // the lamp strikes at the last of the daylight
    const on = smooth(6.35, 6.62, s)
    this.flick = on > 0.02 && on < 0.98 ? (Math.sin(t * 47) * Math.sin(t * 31) > -0.25 ? 1 : 0.12) : 1
    const seabed = smooth(20.6, 21.2, s)
    this.lampK = on * this.flick * (1 - this.dark) * lerp(1, 0.55, seabed)
    const world = bump(s, 13.1, 13.5, 16.0, 16.4)
    const k = this.lampK
    const face = Math.max(bump(s, 18.7, 19.0, 19.8, 20.1), smooth(20.7, 21.1, s))
    env.uLampCol.value.setRGB(1.0, 0.93, 0.8).multiplyScalar(k * lerp(46, 10, world) * lerp(1, lerp(0.34, 0.62, seabed), face))
    // beam: leaves the lamp bar, ends where the visitor points
    env.uLampPos.value.set(0, 1.05, 1.35).applyQuaternion(L.quat).add(L.pos)
    this.lampAnchor?.(env.uLampPos.value)
    const ray = this._v.set(input.x, input.y, 0.5).unproject(cam).sub(cam.position).normalize()
    const dl = cam.position.distanceTo(L.pos)
    const reach = dl + track(REACH, s, 1)
    const target = ray.multiplyScalar(reach).add(cam.position)
    if (world > 0) target.lerp((this._x ??= new Vector3()).set(0, -588 + 20 * Math.max(0, Math.round((16.6 - s) / 1.0)), -100), world)
    // when the machine faces the lens it lights what is in front of it, not the lens
    if (face > 0) target.lerp((this._w ??= new Vector3()).set(input.x * 1.6 + 0.3, -1.7 + input.y * 1.1, 3.1).applyQuaternion(L.quat).add(L.pos), face)
    // on the bottom it turns to whatever the silt is saying
    const tell = smooth(21.3, 21.8, s)
    if (tell > 0 && this.app.silt) target.lerp((this._y ??= new Vector3()).copy(this.app.silt.center).add(this._z ??= new Vector3(0, -0.8, 0)), tell)
    const dir = target.sub(env.uLampPos.value).normalize()
    this.aim.lerp(dir, 1 - Math.exp(-dt * 5)).normalize()
    env.uLampDir.value.copy(this.aim)
    env.uLampP.value.set(Math.cos(0.16), Math.cos(lerp(0.5, 0.6, seabed)), 0.0035, 0.5)

    // the camera's own soft light, so the machine always has a shape
    const right = this._v.set(1, 0, 0).applyQuaternion(cam.quaternion)
    env.uFillPos.value.copy(cam.position).addScaledVector(right, -5.5).add(this._u ??= new Vector3(0, 4.5, 0))
    const deep = smooth(2.6, 6.8, s)
    const f = (0.03 * smooth(2.4, 3, s) + 0.09 * bump(s, 4.4, 5.6, 6.35, 6.6) + 0.42 * on) * (1 - this.dark) * (1 - 0.35 * world) * lerp(1, 0.5, bump(s, 17.2, 17.8, 20.3, 20.8))
    env.uFillCol.value.setRGB(0.98, 1.0, 1.04).multiplyScalar(f)
    env.uRimCol.value.setRGB(0.25, 0.5, 0.9).multiplyScalar(0.05 * deep * (1 - this.dark * 0.7))
    env.uRimDir.value.set(0.55, 0.45, -0.7).applyQuaternion(cam.quaternion).normalize()
    env.uCaustic.value = 1 - smooth(3.2, 4.4, s)

    // shadow source
    pipe.shadowMode = s < 6.3 ? 2 : k > 0.01 ? 1 : 0
    if (pipe.shadowMode === 2) {
      if (s < 1.9) { pipe.sunBox.center.set(0, 0, 0); pipe.sunBox.half = 96 }
      else { pipe.sunBox.center.set(L.pos.x, Math.max(-150, L.pos.y - 6), 0); pipe.sunBox.half = lerp(60, 48, smooth(1.9, 2.6, s)) }
    }
    const vf = pipe.fog.uniforms
    vf.uSunFog.value = cam.position.y < 0 && s < 6.6 ? 0.05 * smooth(0, -3, cam.position.y) : 0
    vf.uLampFog.value = k > 0.001 ? 0.012 * lerp(1, 0.55, face) * lerp(1, 0.22, world) * lerp(1, 0.42, bump(s, 17.1, 17.7, 20.2, 20.7)) * lerp(1, 0.4, smooth(21.3, 21.8, s)) : 0

    fx.uExp.value = track(EXP, s, 1) * lerp(1, 1.5, env.uBio.value)
    fx.uSat.value = lerp(1.14, 0.86, smooth(2.2, 3, s)) * lerp(1, 0.72, bump(s, 4.6, 5.6, 6.3, 6.7))
    fx.uVig.value = lerp(0.35, 0.8, smooth(2.2, 6, s))
    fx.uBloom.value = lerp(0.35, 0.5, smooth(6, 7, s)) + 0.35 * env.uBio.value
    fx.uCA.value = 0.0011
    fx.uContrast.value = lerp(lerp(1.62, 1.42, smooth(0.6, 1.5, s)), 1.2, smooth(2.0, 3, s))
  }
}
// how far past the machine the beam is aimed
const REACH = [[0, 10], [7, 12], [9.8, 9], [10.5, 6], [12.4, 14], [13.4, 8], [17, 12], [18.6, 20], [19.0, -1.5], [19.7, -1.5], [20.2, 10], [21, -1], [22.2, 1]]
