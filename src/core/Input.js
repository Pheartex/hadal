/** Pointer, press-and-hold and keyboard, normalised. */
export class Input {
  constructor() {
    this.x = 0; this.y = 0 // -1..1, y up
    this.px = innerWidth / 2; this.py = innerHeight / 2
    this.down = false
    this.speed = 0
    this.moved = false
    this.taps = new Set()
    const set = (e) => {
      const x = (e.clientX / innerWidth) * 2 - 1, y = -((e.clientY / innerHeight) * 2 - 1)
      this.speed = Math.min(1, this.speed + Math.hypot(x - this.x, y - this.y) * 1.4)
      this.x = x; this.y = y; this.px = e.clientX; this.py = e.clientY; this.moved = true
    }
    addEventListener('pointermove', set, { passive: true })
    addEventListener('pointerdown', (e) => {
      set(e)
      if (e.button || e.target.closest?.('button,a,input,textarea,[data-ui]')) return
      this.down = true; this.at = performance.now(); this.sx = e.clientX; this.sy = e.clientY
    })
    const up = (e) => {
      if (this.down && performance.now() - this.at < 260 && Math.hypot(e.clientX - this.sx, e.clientY - this.sy) < 8) for (const f of this.taps) f(e)
      this.down = false
    }
    addEventListener('pointerup', up)
    addEventListener('pointercancel', () => (this.down = false))
    addEventListener('blur', () => (this.down = this.key = false))
    addEventListener('keydown', (e) => { if (e.code === 'KeyL' && !/input|textarea/i.test(e.target.tagName)) this.key = true })
    addEventListener('keyup', (e) => { if (e.code === 'KeyL') this.key = false })
  }

  get hold() { return this.key || (this.down && performance.now() - this.at > 180) }
  onTap(f) { this.taps.add(f) }
  update(dt) { this.speed *= Math.exp(-dt * 3) }
}
