import { BLOCKS, COPY, MAIL } from './copy.js'
import { STOPS, clamp, damp, lerp, pressureAt, smooth } from '../data/timeline.js'
import { WIDTH, wordmarkPath } from '../data/letters.js'

const $ = (t, a = {}, ...kids) => { const e = document.createElement(t); for (const [k, v] of Object.entries(a)) k === 'html' ? (e.innerHTML = v) : k.startsWith('on') ? e.addEventListener(k.slice(2), v) : v != null && e.setAttribute(k, v); e.append(...kids.filter((x) => x != null)); return e }
const ATM = Math.round(pressureAt(10935))
const INK = ['#16181a', '#dc4a14', '#1d56a5', '#2f7d3b']
const LOGO = `<svg viewBox="0 0 ${WIDTH} 32" aria-hidden="true"><path d="${wordmarkPath()}"/></svg>`

/** a heading set letter by letter, so every letter can take the pressure on its own */
const squeeze = (text) => {
  let i = 0
  return `<span class="sr">${text.replace('|', ' ')}</span><span aria-hidden="true">${text.split('|').map((l) => `<span class="ln">${[...l].map((c) => `<span class="c" style="--i:${i++}">${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</span>`).join('')}</span>`
}

export class UI {
  constructor(app) {
    this.app = app
    let l = null
    try { l = localStorage.getItem('hadal.lang') } catch { /* fine */ }
    this.lang = l === 'tr' || l === 'en' ? l : 'en'
    this.w = 150
    this.build()
    this.setLang(this.lang)
    this.events()
  }

  get t() { return COPY[this.lang] }

  build() {
    const el = (this.el = {})
    el.root = $('div', { id: 'ui' })
    el.brand = $('a', { id: 'brand', href: '#', 'aria-label': 'HADAL', 'data-ui': '', html: LOGO, onclick: (e) => { e.preventDefault(); this.go(0) } })
    el.lang = $('button', { class: 'txt', onclick: () => this.setLang(this.lang === 'en' ? 'tr' : 'en') })
    el.sound = $('button', { class: 'txt', 'aria-pressed': 'false', onclick: () => { this.app.sound.toggle(); this.soundLabel() } })
    el.top = $('div', { id: 'top', 'data-ui': '' }, el.sound, el.lang)

    el.depth = $('div', { id: 'depth', 'aria-hidden': 'true' }, (el.num = $('div', { class: 'num' })), (el.atm = $('div', { class: 'atm' })))
    el.stops = $('nav', { id: 'stops', 'data-ui': '' }, ...STOPS.map((s, i) => $('button', { onclick: () => this.go(i === 0 ? 0 : s.at) }, $('span'), $('i'))))
    el.cup = $('button', { id: 'cupbtn', onclick: () => this.openCup() }, (el.cupHint = $('span', { class: 'hint' })))

    el.blocks = BLOCKS.map((b) => {
      const h = b.id === 'surface' ? null : b.form ? null : $('h2'), p = $('p')
      const box = $('section', { class: `blk ${b.pos} b-${b.id}` }, h, null)
      let act = null, extra = null
      if (b.id === 'surface') { extra = $('div', { class: 'scroll' }); box.append($('h1', { class: 'sr' }, 'HADAL')) }
      if (b.act) act = $('button', { class: 'btn', onclick: () => (b.act === 'cup' ? this.openCup() : this.enter()) }, $('b'))
      if (b.form) {
        el.say = $('input', { id: 'say', type: 'text', maxlength: '42', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'send' })
        el.send = $('button', { class: 'btn', type: 'submit' }, $('b')); el.drop = $('button', { class: 'btn alt', type: 'button', onclick: () => this.app.ascend() }, $('b'))
        el.note = $('div', { class: 'note', role: 'status' })
        const f = $('form', { onsubmit: (e) => { e.preventDefault(); this.send() } }, el.say, p, $('div', { class: 'row' }, el.send, el.drop), el.note)
        box.append(f)
      } else box.append(p)
      if (extra) box.append(extra)
      if (act) box.append(act)
      box.inert = true
      return { ...b, box, h, p, act, extra, on: false }
    })

    // the desk
    el.colors = $('div', { class: 'pens', role: 'radiogroup' }, ...INK.map((c, i) => $('button', { role: 'radio', style: `--c:${c}`, 'aria-checked': String(i === 0), onclick: (e) => { this.app.cup.color = c; el.colors.querySelectorAll('button').forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget))) } }, $('i'))))
    el.undo = $('button', { class: 'txt', onclick: () => this.app.cup.undo() }); el.clean = $('button', { class: 'txt', onclick: () => this.app.cup.clean() }); el.done = $('button', { class: 'btn', onclick: () => this.closeCup() }, $('b'))
    el.desk = $('section', { class: 'sheet', id: 'desk', role: 'dialog', 'data-ui': '' }, (el.deskH = $('h2')), (el.deskP = $('p')), $('div', { class: 'row' }, el.colors, el.undo, el.clean), el.done)
    el.saveCard = $('button', { class: 'btn', onclick: () => this.card() }, $('b')); el.again = $('button', { class: 'btn alt', onclick: () => this.app.again() }, $('b'))
    el.end = $('section', { class: 'sheet', id: 'end', 'data-ui': '' }, (el.endH = $('h2')), (el.endP = $('p')), $('div', { class: 'row' }, el.saveCard, el.again))
    el.leave = $('button', { class: 'btn', id: 'leave', onclick: () => this.leave() }, $('b'))
    el.desk.inert = el.end.inert = el.leave.inert = true
    el.root.append(el.brand, el.top, ...el.blocks.map((b) => b.box), el.depth, el.stops, el.cup, el.desk, el.end, el.leave)
    document.body.append(el.root)
  }

  setLang(l) {
    this.lang = l
    const { el, t } = this
    document.documentElement.lang = l; document.title = t.title
    try { localStorage.setItem('hadal.lang', l) } catch { /* fine */ }
    el.lang.textContent = t.lang; el.lang.setAttribute('aria-label', t.langLabel)
    this.soundLabel()
    el.stops.querySelectorAll('button').forEach((b, i) => { b.firstChild.textContent = t.stops[i]; b.setAttribute('aria-label', t.stops[i]) })
    el.cup.setAttribute('aria-label', t.cup); el.cupHint.textContent = t.cupHint
    for (const b of el.blocks) {
      const [h, p, a] = t.s[b.id]
      if (b.h) b.h.innerHTML = squeeze(h)
      b.p.textContent = p
      if (b.act) b.act.firstChild.textContent = a
      if (b.extra) b.extra.textContent = a
    }
    el.say.placeholder = t.say; el.say.setAttribute('aria-label', t.say)
    el.send.firstChild.textContent = t.send; el.drop.firstChild.textContent = t.drop; el.note.textContent = ''
    el.deskH.innerHTML = squeeze(t.cupT); el.deskP.textContent = t.cupP; el.undo.textContent = t.undo; el.clean.textContent = t.clean; el.done.firstChild.textContent = t.done
    el.colors.querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-label', t.colors[i]))
    el.endH.innerHTML = squeeze(t.endT); el.endP.textContent = t.endP(this.fmt(ATM)); el.saveCard.firstChild.textContent = t.saveCard; el.again.firstChild.textContent = t.again
    el.leave.firstChild.textContent = t.leave
    this.nf = new Intl.NumberFormat(l === 'tr' ? 'tr-TR' : 'en-US')
    this.lastM = this.lastP = -1
    if (this.app.cup?.untouched) this.app.cup.redraw()
  }

  fmt(n) { return new Intl.NumberFormat(this.lang === 'tr' ? 'tr-TR' : 'en-US').format(n) }
  soundLabel() { const on = this.app.sound.on; this.el.sound.textContent = on ? this.t.soundOn : this.t.soundOff; this.el.sound.setAttribute('aria-pressed', String(on)) }

  go(s) {
    if (this.app.modal || this.app.ascent) return
    const d = Math.abs(s - this.app.s)
    this.app.lenis.scrollTo(s * this.app.unit, { duration: this.app.calm ? 0 : clamp(d * 0.55, 1.4, 6), easing: (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2) })
  }

  events() {
    const { app, el } = this, cup = () => app.cup
    let mode = null, lx = 0
    addEventListener('pointerdown', (e) => {
      if (app.modal !== 'cup' && app.modal !== 'end') return
      if (e.target.closest?.('button,a,input')) return
      if (app.modal === 'cup' && cup().begin(e.clientX, e.clientY)) mode = 'ink'
      else { mode = 'turn'; cup().dragging = true; cup().turned = true }
      lx = e.clientX
    })
    addEventListener('pointermove', (e) => {
      if (mode === 'ink') { const all = e.getCoalescedEvents?.() ?? []; for (const c of all.length ? all : [e]) cup().move(c.clientX, c.clientY) }
      else if (mode === 'turn') { const d = (e.clientX - lx) * 0.009; cup().spin += d; cup().spinV = d * 60; lx = e.clientX }
    })
    const up = () => { if (mode === 'ink') cup().end(); mode = null; if (cup()) cup().dragging = false }
    addEventListener('pointerup', up); addEventListener('pointercancel', up)
    addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (app.modal === 'cup') this.closeCup(); else if (app.modal === 'world') this.leave() })
    app.input.onTap(() => {
      if (app.modal === 'world') return
      if (!app.modal && !app.ascent && app.s > 17.2 && app.s < 20.9) { app.trench.ping(1); return }
      if (app.modal || app.ascent || app.s < 12.9 || app.s > 16.3) return
      const w = app.worlds.facing(app.s)
      if (w >= 0 && this.overBall(w)) { this.enter(); return }
      // a sphere that is in view but not yet at its stop: go to it, then in
      const near = [0, 1, 2].filter((i) => this.overBall(i)).sort((a, b) => Math.abs(13.75 + a - app.s) - Math.abs(13.75 + b - app.s))[0]
      if (near !== undefined) app.lenis.scrollTo((13.75 + near) * app.unit, { duration: app.calm ? 0 : 1.1, onComplete: () => this.enter() })
    })
    el.say.addEventListener('input', () => { app.silt.say(el.say.value); el.note.textContent = ''; el.say.style.setProperty('--n', Math.max(9, el.say.value.length)) })
    el.say.style.setProperty('--n', 13)
  }

  overBall(i) { const b = this.app.worlds.balls[i], c = this.app.rig.camera, v = b.position.clone().project(c), d = c.position.distanceTo(b.position), r = 4.6 / d / Math.tan((c.fov * Math.PI) / 360); return v.z < 1 && Math.hypot((v.x - this.app.input.x) * c.aspect, v.y - this.app.input.y) < r }

  sheet(k, on) { const e = this.el[k]; e.classList.toggle('on', on); e.inert = !on; this.el.root.classList.toggle('sheeted', on); document.documentElement.classList.toggle('held', on) }
  openCup() { const { app } = this; if (app.modal || app.ascent) return; app.modal = 'cup'; app.cup.turned = false; app.lenis.stop(); this.sheet('desk', true); app.sound.tick(); this.el.done.focus({ preventScroll: true }) }
  closeCup() { this.app.modal = null; this.app.lenis.start(); this.sheet('desk', false); this.app.sound.tick(); this.el.cup.focus({ preventScroll: true }) }
  enter() { const { app } = this, i = app.worlds.facing(app.s); if (i < 0 || app.modal) return; app.modal = 'world'; app.worlds.inside = i; app.lenis.stop(); this.el.leave.inert = false; this.el.leave.classList.add('on'); this.el.root.classList.add('sheeted'); this.el.leave.focus({ preventScroll: true }) }
  leave() { const { app } = this; if (app.modal !== 'world') return; app.modal = null; app.worlds.inside = -1; app.lenis.start(); this.el.leave.inert = true; this.el.leave.classList.remove('on'); this.el.root.classList.remove('sheeted') }
  end(on) { this.el.endP.textContent = this.t.endP(this.fmt(ATM)); this.sheet('end', on); if (on) this.el.saveCard.focus({ preventScroll: true }) }

  /** the words leave the way sound would */
  send() {
    const { el, t, app } = this, msg = el.say.value.trim()
    if (!msg) { el.note.textContent = t.empty; el.say.focus(); return }
    if (this.sendT) return
    app.silt.launch = true; app.sound.ping(1.2)
    const t0 = performance.now(), T = 7.3
    this.sendT = setInterval(() => {
      const r = Math.max(0, T - (performance.now() - t0) / 1000)
      el.note.textContent = t.sending((this.lang === 'tr' ? r.toFixed(1).replace('.', ',') : r.toFixed(1)))
      if (r > 0) return
      clearInterval(this.sendT); this.sendT = null
      app.silt.launch = false; el.note.textContent = t.sent
      location.href = `mailto:${MAIL}?subject=${encodeURIComponent(t.subject)}&body=${encodeURIComponent(msg)}`
    }, 80)
  }

  /** the end picture: what is on screen, framed, with the depth it went to */
  picture() {
    const { app, t } = this, src = app.canvas, W = 1200, H = 1500, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d')
    app.frame(0)
    const f = src.width / innerWidth, wide = innerWidth > innerHeight * 1.05, cx = innerWidth * (wide ? 0.66 : 0.5) * f, cy = innerHeight * (wide ? 0.5 : 0.36) * f, h = Math.min(innerWidth * 0.8, innerHeight) * 0.74 * f, w = h * 0.94
    g.fillStyle = '#07090a'; g.fillRect(0, 0, W, H)
    g.imageSmoothingQuality = 'high'; g.drawImage(src, cx - w / 2, cy - h / 2, w, h, 0, 120, W, W / 0.94)
    const gr = (y0, y1, a, b) => { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, a); q.addColorStop(1, b); g.fillStyle = q; g.fillRect(0, Math.min(y0, y1), W, Math.abs(y1 - y0)) }
    gr(120, 300, '#07090a', 'rgba(7,9,10,0)'); gr(1180, 1400, 'rgba(7,9,10,0)', '#07090a'); g.fillStyle = '#07090a'; g.fillRect(0, 1399, W, 101)
    g.save(); g.fillStyle = '#efeee6'; g.translate(80, 80); g.scale(300 / WIDTH, 300 / WIDTH); g.fill(new Path2D(wordmarkPath())); g.restore()
    g.fillStyle = '#efeee6'; g.textBaseline = 'alphabetic'; let fs = 210; const line = t.card
    const set = () => { g.font = `ultra-condensed 800 ${fs}px "Anybody Variable"` }
    set(); while (g.measureText(line).width > W - 160 && fs > 30) { fs -= 4; set() }
    g.fillText(line, 80, H - 90)
    return c
  }

  card() {
    this.picture().toBlob((b) => { const a = $('a', { href: URL.createObjectURL(b), download: 'hadal-10935m.png' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }, 'image/png')
  }

  update(s, dt) {
    const { el, app, t } = this, root = document.documentElement.style
    const m = Math.round(app.depth), p = Math.round(app.pressure)
    if (m !== this.lastM) { this.lastM = m; el.num.textContent = `${this.nf.format(m)} m` }
    if (p !== this.lastP) { this.lastP = p; el.atm.textContent = p <= 1 ? t.press1 : t.press(this.nf.format(p)) }
    // pressure is the only thing that styles the type
    const w = lerp(150, 50, smooth(0, 1, Math.pow(clamp((app.pressure - 1) / (ATM - 1)), 0.5)))
    this.w = damp(this.w, w, 6, dt)
    const q = Math.round(this.w)
    if (q !== this.qw) { this.qw = q; root.setProperty('--w', q); root.setProperty('--k', ((150 - q) / 100).toFixed(3)) }
    // the orange of the page dies in the water with the orange of the machine
    const r = Math.round(app.redLoss * 50)
    if (r !== this.qr) { this.qr = r; const k = r / 50; root.setProperty('--hot', `rgb(${lerp(255, 122, k) | 0} ${lerp(98, 132, k) | 0} ${lerp(22, 74, k) | 0})`) }
    const free = !app.modal && !app.ascent && !app.loading
    for (const b of el.blocks) { const on = free && s > b.at[0] && s < b.at[1]; if (on !== b.on) { b.on = on; b.box.classList.toggle('on', on); b.box.inert = !on; if (b.form && !on && document.activeElement === el.say) el.say.blur() } }
    // make room: sideways on a wide screen, upwards on a tall one
    const b = free ? el.blocks.find((x) => x.on) : null, tall = innerWidth < innerHeight, sh = app.rig.shift
    const tx = b && !tall ? b.shift ?? (b.pos === 'right' ? -0.26 : 0.26) : 0, ty = tall && b && b.id !== 'surface' ? 0.34 : 0
    sh.x = damp(sh.x, tx * Math.min(1, innerWidth / innerHeight / 1.6), 2.4, dt); sh.y = damp(sh.y, ty, 2.4, dt)
    const sd = app.pipe.fx.uShade.value
    sd.y = damp(sd.y, b && !tall ? (b.id === 'deck' ? 0.62 : b.id === 'surface' ? 0 : 0.28) : 0, 3, dt)
    if (b) sd.x = b.pos === 'right' ? -1 : 1
    let near = 0; STOPS.forEach((x, i) => { if (s >= x.at - 0.75) near = i })
    if (near !== this.near) { this.near = near; el.stops.querySelectorAll('button').forEach((b, i) => { b.classList.toggle('on', i === near); i === near ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current') }) }
    const past = s > 0.55
    if (past !== this.past) { this.past = past; el.root.classList.toggle('past', past) }
    const hint = s > 0.7 && s < 2.6
    if (hint !== this.hint) { this.hint = hint; el.cup.classList.toggle('hinting', hint) }
    app.cup.show = damp(app.cup.show ?? 0, past && !app.loading && app.modal !== 'world' ? 1 : 0, 5, dt)
    if (!this.rectAt || performance.now() - this.rectAt > 500) { this.rectAt = performance.now(); const o = el.cup.getBoundingClientRect(); Object.assign(app.cup.rect, { x: o.x, y: o.y, w: o.width, h: o.height }) }
    const cur = app.modal === 'cup' ? (app.cup.hover ? 'none' : 'grab') : app.modal === 'world' ? 'default' : s > 17.2 && s < 20.9 ? 'crosshair' : ''
    if (cur !== this.cur) { this.cur = cur; document.body.style.cursor = cur }
  }
}

/** The word fills with water while the sea is being built. */
export class Loader {
  constructor() {
    this.el = $('div', { id: 'load', role: 'status', html: `<svg viewBox="0 0 ${WIDTH} 32" aria-hidden="true"><defs><clipPath id="wm"><path d="${wordmarkPath()}"/></clipPath></defs><path d="${wordmarkPath()}" class="a"/><g clip-path="url(#wm)"><path class="b" d="M${-40} 0 ${Array.from({ length: 24 }, (_, i) => `q ${WIDTH / 40} ${i % 2 ? 1.6 : -1.6} ${WIDTH / 20} 0`).join(' ')} V80 H-40Z"/></g></svg>` })
    document.body.append(this.el)
    this.w = this.el.querySelector('.b')
    this.set(0.04)
  }
  set(k) { this.w.style.transform = `translateY(${33 - 35 * k}px)` }
  done() { this.set(1); this.el.classList.add('out'); setTimeout(() => this.el.remove(), 1600) }
  fail(msg) { this.el.append($('p', {}, msg)) }
}
