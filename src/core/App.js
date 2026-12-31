import { Scene, WebGLRenderer } from 'three'
import Lenis from 'lenis'
import { env } from '../render/env.js'
import { Pipeline } from '../render/Pipeline.js'
import { TextureLab } from '../render/TextureLab.js'
import { Rig } from './Rig.js'
import { Input } from './Input.js'
import { Mood } from '../scenes/Mood.js'
import { Sea, seaHeight } from '../scenes/Sea.js'
import { Monolith } from '../scenes/Monolith.js'
import { Lander } from '../scenes/Lander.js'
import { WhaleFall } from '../scenes/WhaleFall.js'
import { Animals, Shoal, Siphonophore } from '../scenes/Life.js'
import { Worlds } from '../scenes/Worlds.js'
import { Trench } from '../scenes/Trench.js'
import { Silt } from '../scenes/Silt.js'
import { Snow } from '../scenes/Snow.js'
import { Cup } from '../scenes/Cup.js'
import { Sound } from './Sound.js'
import { Ascent } from './Ascent.js'
import { loadModel } from './Assets.js'
import { TOTAL, bump, clamp, damp, depthAt, pressureAt, smooth } from '../data/timeline.js'

// render scale, MSAA samples, fog steps
const LEVELS = [[1, 4, 30], [0.85, 4, 24], [0.75, 2, 20], [0.62, 2, 16], [0.5, 0, 12]]

export class App {
  constructor(canvas) {
    this.canvas = canvas
    this.track = document.getElementById('track')
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' })
    this.renderer.info.autoReset = false
    this.scene = new Scene()
    this.input = new Input()
    this.rig = new Rig(this.input)
    this.pipe = new Pipeline(this.renderer, this.scene, this.rig.camera)
    this.mood = new Mood(this)
    this.rig.wave = (x, z) => seaHeight(x, z, this.time)
    this.time = 0
    this.s = 0
    this.target = 0
    this.modal = null
    this.parts = []
    this.sound = new Sound()
    this.loading = true
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.depth = 0; this.pressure = 1; this.redLoss = 0; this.wash = 0
    this.tick = this.tick.bind(this)
    addEventListener('resize', () => {
      const s = this.target
      this.resize()
      if (this.lenis && !this.ascent) { this.lenis.resize(); this.lenis.scrollTo(s * this.unit, { immediate: true, force: true }) }
    })
    document.addEventListener('visibilitychange', () => { if (this.sound.c) document.hidden ? this.sound.c.suspend() : this.sound.c.resume() })
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 800) })
  }

  async load(onProgress = () => {}) {
    const models = Promise.all(['lander', 'whalefall', 'animals'].map((n) => loadModel(n))) // on their way while the textures bake
    const lab = new TextureLab(this.renderer, { size: 1024 })
    env.uTexNoise.value = lab.noise()
    env.uTexLace.value = lab.lace()
    const tex = (this.tex = { rock: lab.material('rock', 11), concrete: lab.material('concrete', 9), silt: lab.material('silt', 8), bone: lab.material('bone', 9), foam: lab.material('foam', 6) })
    onProgress(0.3)
    const ctx = { scene: this.scene, tex, app: this }
    const [lander, fall, animals] = await models
    this.parts = [
      (this.sea = new Sea(ctx)), (this.monolith = new Monolith(ctx)), (this.lander = new Lander(ctx, lander)), (this.shoal = new Shoal(ctx, animals)),
      (this.siph = new Siphonophore(ctx)), (this.fall = new WhaleFall(ctx, fall)), (this.animals = new Animals(ctx, animals)), (this.worlds = new Worlds(ctx)), (this.trench = new Trench(ctx)), (this.silt = new Silt(ctx, { lander, animals })), (this.snow = new Snow(ctx)), (this.cup = new Cup(ctx)),
    ]
    this.resize()
    this.silt.setCup(this.cup.canvas)
    onProgress(0.55)
    await this.warm(onProgress)
    onProgress(1)
  }

  /** compile and draw everything once behind the loader, so nothing stutters on the way down */
  async warm(onProgress) {
    const vis = this.parts.flatMap((p) => [p.group, p.points, p.mesh]).filter(Boolean)
    const was = vis.map((v) => v.visible)
    vis.forEach((v) => (v.visible = true))
    this.renderer.setRenderTarget(this.pipe.main)
    await this.renderer.compileAsync(this.scene, this.rig.camera).catch(() => {})
    this.renderer.setRenderTarget(null)
    vis.forEach((v, i) => (v.visible = was[i]))
    const at = [0, 1.8, 3.2, 5.6, 7, 8.4, 10.6, 12, 13.75, 14.75, 15.75, 16.4, 16.9, 18.3, 19.3, 21.9]
    for (let i = 0; i < at.length; i++) {
      this.s = this.target = at[i]
      this.frame(1 / 60)
      onProgress(0.6 + (0.4 * (i + 1)) / at.length)
      await new Promise((r) => setTimeout(r))
    }
    this.s = this.target = 0
    this.cup.crush = this.cup.u.uCrush.value = 0
    this.cup.show = 0
    this.time = 0; this.wash = 0; this.cy = undefined; this.rig.shake = 0
    for (const p of this.trench.uPing.value) p.w = -100
    this.trench.last = undefined
  }

  start() {
    this.running = true
    this.loading = false
    this.rig.intro = this.calm ? 0 : 1
    this.lenis = new Lenis({ lerp: this.calm ? 1 : 0.085, wheelMultiplier: 0.9, touchMultiplier: 1.4, autoRaf: false })
    this.last = performance.now()
    requestAnimationFrame(this.tick)
  }

  /** pixels of scroll per unit of the dive; taken from the page, so a phone's sliding address bar does not move the sea */
  get unit() { return this.track.offsetHeight / (TOTAL + 1) }

  resize() {
    const w = innerWidth, h = innerHeight
    if (!w || !h) return
    const dpr = Math.min(devicePixelRatio || 1, 1.5)
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(Math.round(w * dpr), Math.round(h * dpr), false)
    this.pipe.setSize(Math.round(w * dpr), Math.round(h * dpr))
    this.rig.camera.aspect = w / h
  }

  frame(dt) {
    this.time += dt
    env.uTime.value = this.time
    this.input.update(dt)
    this.ascent?.update(dt)
    // the camera has mass: it never quite keeps up with the wheel
    this.s += (this.target - this.s) * (1 - Math.exp(-dt * 5.2))
    const s = this.s
    this.depth = depthAt(s); this.pressure = pressureAt(this.depth)
    this.redLoss = bump(s, 2.8, 4.2, 6.36, 6.5) + 0
    if (this.rig.intro > 0) { this.introT = (this.introT ?? 0) + dt; const k = clamp(1 - this.introT / 4.2); this.rig.intro = k * k * k }
    this.pipe.fx.uFade.value = clamp(1 - (this.introT ?? 9) / 1.4)
    this.viewpoint(dt)
    this.rig.update(s, dt, this.time)
    this.mood.update(s, dt, this.time)
    for (const p of this.parts) p.update?.(s, this.rig.camera, dt, this.time)
    // the lens goes through the surface
    const cy = this.rig.camera.position.y
    if ((this.cy ?? cy) > 0 !== cy > 0 && Math.abs(cy - this.cy) < 40) { this.wash = 1; if (!this.ascent && this.running) this.sound.splash() }
    this.cy = cy
    this.wash = damp(this.wash, 0, cy > 0 ? 0.9 : 2.2, dt)
    this.pipe.fx.uWash.value = this.wash * (this.calm ? 0.2 : 1)
    if (this.running) this.cues(s)
    this.renderer.info.reset()
    this.pipe.render()
    this.ui?.update(s, dt)
  }

  /** glass worlds: the camera leaves the rail and steps through the wall */
  viewpoint(dt) {
    const o = this.rig.override, i = this.worlds.inside
    o.k0 = damp(o.k0 ?? 0, i >= 0 ? 1 : 0, 2.6, dt)
    if (o.k0 < 0.0005) o.k0 = 0
    o.k = smooth(0, 1, o.k0)
    if (i >= 0) this.lastWorld = i
    if (o.k <= 0) return
    const c = this.worlds.balls[this.lastWorld].position, R = 4.6
    o.p.set(c.x + this.input.x * 0.6, c.y + R * [0.10, 0.02, -0.06][this.lastWorld] + this.input.y * 0.35, c.z + R * 0.80)
    o.l.set(c.x - this.input.x * 0.8, c.y + R * [-0.02, -0.04, 0.02][this.lastWorld], c.z - R * 0.2)
    o.fov = 62; o.par = 0.1
  }

  cues(s) {
    const p = this.ps ?? s
    if (p <= 6.4 !== s <= 6.4) this.sound.lamp(s > 6.4)
    this.sound.update(s, this.rig.camera.position.y, Math.min(2, Math.abs(s - p) * 60), 1 / 60)
    this.ps = s
  }

  onDark(v) { this.sound.lamp(!v) }
  onPing(l) { this.sound.ping(l) }
  onImplode() { this.sound.implode() }
  onTouchdown() { this.sound.thud() }

  ascend() { if (!this.ascent && !this.modal) { document.activeElement?.blur?.(); this.ascent = new Ascent(this) } }
  finish() { this.modal = 'end'; this.cup.turned = false; this.ui.end(true) }
  /** a new cup, a new dive */
  again() {
    this.ui.end(false)
    this.modal = null; this.ascent = null; this.lander.drop = 0
    this.cup.crush = 0
    this.lenis.start(); this.lenis.scrollTo(0, { duration: 2.6, force: true })
  }

  /** hold the frame rate by giving up pixels first, then samples. Judged on GPU time, not on how often the tab is woken. */
  pace(ms) {
    const gl = this.renderer.getContext(), q = (this.q ??= { ext: gl.getExtension('EXT_disjoint_timer_query_webgl2'), lv: 0, sum: 0, n: 0, floor: 0, wait: 0 })
    if (document.hidden) return
    if (q.ext) {
      if (q.busy && gl.getQueryParameter(q.busy, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(q.ext.GPU_DISJOINT_EXT)) { q.sum += gl.getQueryParameter(q.busy, gl.QUERY_RESULT) / 1e6; q.n++ }
        gl.deleteQuery(q.busy); q.busy = null
      }
    } else if (ms < 120) { q.sum += ms * 0.75; q.n++ }
    if (q.n < (q.ext ? 14 : 50)) return
    const avg = (this.ms = q.sum / q.n); q.sum = q.n = 0
    if (q.wait-- > 0) return
    let lv = q.lv
    if (avg > 13.5 && lv < LEVELS.length - 1) { lv++; if (avg > 20 && lv < LEVELS.length - 1) lv++; q.hits = (q.hits ?? 0) + 1; if (q.hits > 2) q.floor = Math.max(q.floor, lv - 1) } else if (avg < 5.5 && lv > q.floor) lv--
    if (lv !== q.lv) { q.lv = lv; [this.pipe.scale, this.pipe.samples, this.pipe.volSteps] = LEVELS[lv]; this.pipe.alloc(); q.wait = 2 }
  }

  tick(now) {
    requestAnimationFrame(this.tick)
    const ms = now - this.last, dt = Math.min(0.05, ms / 1000)
    this.last = now
    this.pace(ms)
    this.lenis.raf(now)
    if (!this.ascent) this.target = clamp(this.lenis.scroll / this.unit, 0, TOTAL)
    const q = this.q, gl = this.renderer.getContext()
    const probe = q?.ext && !q.busy
    if (probe) { q.busy = gl.createQuery(); gl.beginQuery(q.ext.TIME_ELAPSED_EXT, q.busy) }
    this.frame(dt)
    if (probe) gl.endQuery(q.ext.TIME_ELAPSED_EXT)
  }

  /** dev: render scroll position s after n settling frames */
  jump(s, n = 40) {
    this.target = this.s = s
    this.lenis?.scrollTo(s * this.unit, { immediate: true, force: true })
    for (let i = 0; i < n; i++) this.frame(1 / 60)
  }
}
