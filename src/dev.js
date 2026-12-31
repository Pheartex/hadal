// dev only: draws a face on the cup with synthetic pointer events
export function doodle(app) {
  const f = (t, x, y, el = window) => el.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: y, bubbles: true }))
  const cx = innerWidth * (innerWidth > innerHeight * 1.05 ? 0.66 : 0.5), cy = innerHeight * (innerWidth > innerHeight * 1.05 ? 0.5 : 0.36), k = innerHeight / 810
  const line = (p) => { f('pointerdown', p[0][0], p[0][1], document.body); for (let i = 1; i < p.length; i++) for (let j = 1; j <= 6; j++) f('pointermove', p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * j) / 6, p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * j) / 6); f('pointerup', ...p.at(-1)) }
  const circ = (x, y, r) => Array.from({ length: 25 }, (_, i) => [cx + (x + Math.cos((i / 24) * 6.283) * r) * k, cy + (y + Math.sin((i / 24) * 6.283) * r) * k])
  const pen = (i) => document.querySelectorAll('.pens button')[i].click()
  pen(1); line(circ(0, 0, 80)); pen(2); line(circ(-28, -18, 9)); line(circ(28, -18, 9)); pen(0); line([[-42, 22], [-18, 44], [18, 44], [42, 22]].map(([a, b]) => [cx + a * k, cy + b * k]))
  return app.cup.strokes.map((s) => s[2].length)
}
export async function card(app) { const b = await new Promise((r) => app.ui.picture().toBlob(r, 'image/jpeg', 0.92)); await fetch('/__shot?name=card', { method: 'POST', body: b }); return b.size }
export async function finale(app) { app.cup.crush = app.cup.u.uCrush.value = 1; window.__go(1.62); app.lenis.stop(); app.ascent = { update() {} }; app.finish() }
/** scroll the whole dive at a steady pace and list every slow frame */
export async function ride(app, px = 30) {
  const rec = [], of = app.frame.bind(app); let cpu = 0
  app.frame = (d) => { const t = performance.now(); of(d); cpu = performance.now() - t }
  let l = performance.now()
  await new Promise((r) => { const k = () => { const n = performance.now(); rec.push([Math.round(n - l), +cpu.toFixed(1), +app.s.toFixed(2), app.q?.lv, +(app.ms ?? 0).toFixed(1)]); l = n; scrollBy(0, px); app.s < 22.1 && rec.length < 4000 ? requestAnimationFrame(k) : r() }; requestAnimationFrame(k) })
  app.frame = of
  const gpu = {}; for (const x of rec) (gpu[Math.floor(x[2])] ??= []).push(x[4])
  const iv = rec.map((x) => x[0]).sort((a, b) => a - b)
  return { n: rec.length, slow: rec.filter((x) => x[0] > 34).slice(0, 30), p50: iv[iv.length >> 1], p95: iv[(iv.length * 0.95) | 0], p99: iv[(iv.length * 0.99) | 0], cpu: +(rec.reduce((a, x) => a + x[1], 0) / rec.length).toFixed(2), gpu: Object.fromEntries(Object.entries(gpu).map(([k, v]) => [k, Math.max(...v)])) }
}
/** walk the rail and measure how much room the lens has: nearest rock, which side of it, and whether the machine can be seen */
export async function room(app, from = 8.8, to = 22.3, step = 0.025) {
  const { Raycaster, Vector3 } = await import('three')
  const ms = [...app.fall.group.children.filter((m) => !m.isInstancedMesh && m.geometry), ...app.trench.meshes], keep = [app.input.x, app.input.y]
  const range = [[9.0, 13.3], [9.0, 13.3], [16.9, 99], [16.9, 99], [16.9, 99]]
  const tri = ms.map((m) => { m.updateMatrixWorld(true); const p = m.geometry.attributes.position, n = m.geometry.attributes.normal, o = m.getWorldPosition(new Vector3()); return { p: p.array, n: n.array, o, c: p.count } })
  app.rig.intro = 0; app.introT = 9
  const rc = new Raycaster(), d = new Vector3(), out = []
  for (let s = from; s <= to; s += step) for (const [x, y] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    app.input.x = x; app.input.y = y; app.rig.par.x = x; app.rig.par.y = y
    app.rig.update(s, 0, 0)
    const c = app.rig.camera.position, r = { s: +s.toFixed(3), x, y, near: 99, side: 1, m: -1, cam: c.toArray().map((v) => +v.toFixed(1)) }
    tri.forEach((t, i) => {
      if (s < range[i][0] || s > range[i][1]) return
      let b = 1e9, bi = 0
      for (let k = 0; k < t.c; k++) { const dx = t.p[k * 3] + t.o.x - c.x, dy = t.p[k * 3 + 1] + t.o.y - c.y, dz = t.p[k * 3 + 2] + t.o.z - c.z, q = dx * dx + dy * dy + dz * dz; if (q < b) { b = q; bi = k } }
      b = Math.sqrt(b)
      if (b < r.near) { r.near = +b.toFixed(2); r.m = i; const k = bi * 3; r.side = Math.sign(-(t.p[k] + t.o.x - c.x) * t.n[k] - (t.p[k + 1] + t.o.y - c.y) * t.n[k + 1] - (t.p[k + 2] + t.o.z - c.z) * t.n[k + 2]) }
    })
    d.copy(app.rig.lander.pos).sub(c); const L = d.length(); rc.set(c, d.normalize()); rc.far = L - 1.5; rc.near = 0
    r.hid = ms.filter((m, i) => s >= range[i][0] && s <= range[i][1] && i !== 1).some((m) => { m.raycast.call(m, rc, (m._h = [])); return m._h.length > 0 })
    out.push(r)
  }
  ;[app.input.x, app.input.y] = keep
  const runs = []
  for (const r of out) { const bad = r.near < 1.6 || r.hid || r.side < 0; if (!bad) continue; const l = runs.at(-1); if (l && r.s - l.to < step * 1.5) { l.to = r.s; l.near = Math.min(l.near, r.near); l.hid ||= r.hid; l.behind ||= r.side < 0; l.centre ||= !r.x } else runs.push({ from: r.s, to: r.s, near: r.near, m: r.m, hid: r.hid, behind: r.side < 0, centre: !r.x, cam: r.cam }) }
  return { runs, line: out.filter((r) => !r.x && Math.abs((r.s * 10) % 1) < 0.02).map((r) => [r.s, r.near, r.m, r.hid ? 'HID' : '', ...r.cam].join(' ')) }
}

/** put the silt in one shape, optionally with a hand moving over it, and take its picture */
export async function silt(app, name, shape, hand, frames = 200) {
  if (app.s < 22) window.__go(22.2)
  app.input.moved = !!hand; app.input.x = -0.9; app.input.y = 0.5
  if (shape.startsWith('"')) app.silt.say(shape.slice(1)); else { app.silt.text = ''; if (app.silt.current !== shape) app.silt.form(shape) }
  for (let i = 0; i < frames; i++) { app.silt.hold = 0; app.frame(1 / 60) }
  if (hand) for (let i = 0; i < hand[4]; i++) { const k = i / hand[4]; app.input.x = hand[0] + (hand[2] - hand[0]) * k; app.input.y = hand[1] + (hand[3] - hand[1]) * k; app.silt.hold = 0; app.frame(1 / 60) }
  const b = await new Promise((r) => { app.frame(0); app.canvas.toBlob(r, 'image/jpeg', 0.92) })
  await fetch('/__shot?name=' + name, { method: 'POST', body: b })
}
/** cost of every part of the dive, one frame at a time, waiting for the GPU; works in a hidden tab too */
export async function cost(app, step = 0.1) {
  const gl = app.renderer.getContext(), px = new Uint8Array(4), out = [], by = {}
  const one = () => { const t = performance.now(); app.frame(1 / 60); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t }
  app.running = false
  for (let s = 0; s <= 22.2; s += step) { app.target = app.s = s; const a = [one(), one(), one()].sort((x, y) => x - y); out.push(a[1]); (by[Math.floor(s)] ??= []).push(a[1]) }
  app.running = true
  const q = [...out].sort((a, b) => a - b)
  return { p50: +q[q.length >> 1].toFixed(1), p95: +q[(q.length * 0.95) | 0].toFixed(1), max: +q.at(-1).toFixed(1), by: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, +Math.max(...v).toFixed(1)])), size: [app.pipe.main.width, app.pipe.main.height] }
}
