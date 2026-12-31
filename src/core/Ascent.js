import { track } from './Rig.js'
import { smooth } from '../data/timeline.js'

// seconds → scroll units: the whole dive again, backwards, in fourteen seconds
const RIDE = [[0, 22.2], [1.6, 21.9], [2.8, 20.9], [4.2, 19.2], [5.8, 16.4], [7.4, 12.6], [9.2, 8.2], [10.8, 5.0], [12.2, 2.75], [13.2, 2.1], [14.8, 1.62]]
export const RIDE_END = RIDE[RIDE.length - 1][0]

/** Drop the weights and go home. */
export class Ascent {
  constructor(app) {
    this.app = app; this.t = 0; this.done = false
    app.lenis.stop(); app.silt.launch = true
    this.from = app.s
    app.sound.thud()
  }

  update(dt) {
    const { app } = this
    if (this.done) return
    this.t += dt
    const s = Math.min(this.from, track(RIDE, this.t, 1, true))
    app.target = s
    app.s += (s - app.s) * Math.min(1, dt * 14)
    // the weights stay where they fell
    app.lander.drop = Math.max(0, app.rig.lander.pos.y + 838.25)
    app.rig.shake = Math.max(app.rig.shake, 0.02 * smooth(1.2, 3, this.t) * (1 - smooth(9, 12, this.t)))
    if (!this.out && app.s < 2.45) { this.out = true; app.sound.splash() }
    if (this.t > RIDE_END) {
      this.done = true; app.silt.launch = false
      app.lenis.start(); app.lenis.scrollTo(s * app.unit, { immediate: true, force: true }); app.lenis.stop()
      app.finish()
    }
  }
}
