import { CanvasTexture, LatheGeometry, Matrix3, Mesh, PlaneGeometry, RepeatWrapping, SRGBColorSpace, ShaderMaterial, Vector2, Vector3, Quaternion, Euler } from 'three'
import { LIB, surfaceMaterial } from '../render/material.js'
import { env } from '../render/env.js'
import { wordmarkPath } from '../data/letters.js'
import { clamp, damp, lerp, smooth } from '../data/timeline.js'

const H = 2.1, R0 = 0.62, R1 = 0.9 // the outer wall
const W = 1536, HT = 640
const KEY = 'hadal.cup.v2'

// foam cells let go of their air a few at a time, so the wall buckles while it shrinks
const CRUSH = /* glsl */ `
uniform float uCrush;
vec3 crush(vec3 p){ float h=p.y/${H.toFixed(2)}; float a=atan(p.z,p.x); float k=uCrush;
  float n=sin(a*3.+h*4.+1.)*.5+sin(a*5.-h*7.)*.32+sin(a*2.+h*11.)*.22+sin(a*9.+h*5.)*.12;
  p.xz*=1.+k*(.060*n-.085*sin(h*3.1416)); p.x+=k*.09*sin(h*2.2+.4); p.z+=k*.05*sin(h*5.); p.y*=1.-k*.05; return p; }
vec3 crushN(vec3 p,vec3 n){ vec3 t=normalize(cross(n,abs(n.y)<.9?vec3(0.,1.,0.):vec3(1.,0.,0.))),b=cross(n,t); vec3 q=crush(p); return normalize(cross(crush(p+t*.02)-q,crush(p+b*.02)-q)); }
`

/** A foam cup. People have sent them down on wires for decades, with drawings on. They come back small. */
export class Cup {
  constructor({ scene, tex, app }) {
    this.app = app
    this.strokes = []
    this.untouched = true
    this.crush = 0
    this.color = '#16181a'
    this.width = 13
    this.canvas = Object.assign(document.createElement('canvas'), { width: W, height: HT })
    this.g = this.canvas.getContext('2d')
    this.map = new CanvasTexture(this.canvas)
    Object.assign(this.map, { colorSpace: SRGBColorSpace, wrapS: RepeatWrapping, anisotropy: 8, premultiplyAlpha: true })
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.length) { this.strokes = s; this.untouched = false } } catch { /* storage may be blocked */ }

    const pts = []
    for (let i = 0; i <= 44; i++) pts.push(new Vector2(R0 + (R1 - R0) * (i / 44), (H * i) / 44))
    for (let i = 0; i <= 14; i++) { const a = -Math.PI / 2 + (i / 14) * Math.PI * 1.25; pts.push(new Vector2(R1 + 0.022 + Math.cos(a) * 0.058, H + 0.035 + Math.sin(a) * 0.058)) }
    for (let i = 0; i <= 24; i++) pts.push(new Vector2(lerp(R1 - 0.055, R0 - 0.05, i / 24), lerp(H - 0.01, 0.09, i / 24)))
    pts.push(new Vector2(0.001, 0.085))
    const geo = new LatheGeometry(pts, 132)
    const under = [new Vector2(0.001, 0.03), new Vector2(R0 - 0.06, 0.03), new Vector2(R0 - 0.03, 0), new Vector2(R0, 0)]
    const base = new LatheGeometry(under, 96)

    this.u = {
      ...env, uCrush: { value: 0 }, tF: { value: tex.foam }, tI: { value: this.map }, uExp: app.pipe.fx.uExp, uGainC: { value: 1 }, uRed: { value: 1 }, uAmbT: { value: new Vector3(1, 1, 1) }, uN: { value: new Matrix3() }, uPen: { value: new Vector3(0, 0, 0) },
    }
    const mat = new ShaderMaterial({
      name: 'cup', uniforms: this.u, transparent: true,
      vertexShader: /* glsl */ `${CRUSH} varying vec3 vO,vN,vV,vNo; varying vec2 vUv;
        void main(){ vUv=uv; vO=position; vNo=normal; vec3 q=crush(position); vec3 n=crushN(position,normal); vec4 m=modelViewMatrix*vec4(q,1.); vV=-m.xyz; vN=normalize(normalMatrix*n); gl_Position=projectionMatrix*m; }`,
      fragmentShader: /* glsl */ `${LIB} uniform sampler2D tF,tI; uniform float uExp,uGainC,uRed,uCrush; uniform vec3 uAmbT,uPen; uniform mat3 uN; varying vec3 vO,vN,vV,vNo; varying vec2 vUv;
        void main(){ vec3 V=normalize(vV); vec3 N=normalize(vN); vec3 no=normalize(vNo); float outer=step(.2,dot(no.xz,normalize(vO.xz+1e-5)))*step(vO.y,${(H - 0.01).toFixed(2)});
          vec3 bn; float sc=mix(1.05,1.5,uCrush); vec4 f=tri(tF,vO+3.,no,sc,1.,bn); N=normalize(N+uN*(bn-no)*mix(.24,.34,uCrush));
          vec3 alb=vec3(.86,.855,.83)*mix(1.,.74+.26*f.a,mix(.45,.75,uCrush)); alb=mix(alb,alb*vec3(.93,.90,.82),uCrush*.7);
          if(outer>.5){ vec4 ink=texture2D(tI,vec2(vUv.x,vO.y/${H.toFixed(2)})); float a=ink.a*mix(1.,.88,smoothstep(.55,.2,f.a)); alb=alb*(1.-a)+ink.rgb*(a/max(ink.a,.001));
            if(uPen.z>0.){ vec2 d=vec2(fract(vUv.x-uPen.x+.5)-.5,vO.y/${H.toFixed(2)}-uPen.y)*vec2(${W}.,${HT}.); float r=length(d); alb=mix(alb,vec3(.08),smoothstep(1.6,.4,abs(r-uPen.z))*.7); } }
          else alb*=mix(.35,.9,smoothstep(0.,${H.toFixed(2)},vO.y));
          alb.r*=uRed; 
          vec3 L=normalize(vec3(-.55,.62,.62)); float nl=dot(N,L); float d=max(nl*.82+.18,0.); vec3 R=normalize(vec3(.85,.15,-.55)); float rim=pow(max(dot(N,R),0.),2.);
          vec3 c=alb*(vec3(1.02,.99,.94)*d*1.05+uAmbT*(.17+.13*N.y)+uAmbT*rim*.55); vec3 Hh=normalize(L+V); c+=pow(max(dot(N,Hh),0.),28.)*.05*f.a;
          gl_FragColor=vec4(c*uGainC/uExp,1.); }`,
    })
    this.mesh = new Mesh(geo, mat); this.base = new Mesh(base, mat)
    this.mesh.add(this.base)
    // the size it left with
    this.ghost = new Mesh(new LatheGeometry(pts.slice(0, 58), 96), new ShaderMaterial({
      name: 'ghost', transparent: true, depthWrite: false, uniforms: { uK: { value: 0 }, uExp: app.pipe.fx.uExp },
      vertexShader: 'varying vec3 vN,vV,vO; void main(){ vO=position; vec4 m=modelViewMatrix*vec4(position,1.); vV=-m.xyz; vN=normalize(normalMatrix*normal); gl_Position=projectionMatrix*m; }',
      fragmentShader: 'uniform float uK,uExp; varying vec3 vN,vV,vO; void main(){ float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),3.2); float rim=smoothstep(2.02,2.10,vO.y)*.35+smoothstep(.05,.0,vO.y)*.3; gl_FragColor=vec4(vec3(.95,.94,.90)*1.2/uExp,(f*.85+rim)*uK); }',
    }))
    this.veil = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { uK: { value: 0 } }, vertexShader: 'void main(){ gl_Position=vec4(position.xy*2.,0.,1.); }', fragmentShader: 'uniform float uK; void main(){ gl_FragColor=vec4(.0004,.0008,.001,uK); }' }))
    this.veil.renderOrder = 90; this.ghost.renderOrder = 95; this.mesh.renderOrder = 100; this.base.renderOrder = 101
    for (const m of [this.veil, this.ghost, this.mesh, this.base]) { m.frustumCulled = false; if (m !== this.base) scene.add(m) }
    this.ghost.visible = this.veil.visible = false

    // and the same cup, really in the cage
    this.deepU = { uCrush: this.u.uCrush, tF: { value: tex.foam }, tI: { value: this.map } }
    const dm = surfaceMaterial({
      name: 'cup-deep', uniforms: this.deepU, vhead: CRUSH, vertex: 'n=crushN(p,n); p=crush(p);', head: 'uniform sampler2D tF,tI;',
      surface: `vec4 f=texture2D(tF,vUv*vec2(5.,2.)); s.alb=vec3(.84)*(.6+.4*f.a); vec4 k=texture2D(tI,vec2(vUv.x,vO.y/${H.toFixed(2)})); if(vO.y<${(H - 0.01).toFixed(2)}&&dot(Ng,normalize(vP-uCupC))>-9.) s.alb=s.alb*(1.-k.a)+k.rgb; s.rough=.7; s.wrap=.2;`.replace('&&dot(Ng,normalize(vP-uCupC))>-9.', ''),
    })
    this.deep = new Mesh(new LatheGeometry(pts, 48), dm)
    this.deep.position.set(0.56, -0.28, 1.12)
    this.deep.scale.setScalar(0.12)

    this.open = 0
    this.spin = 0; this.spinV = 0; this.tilt = 0.12
    this.rect = { x: 0, y: 0, w: 80, h: 100 }
    this.cur = { x: innerWidth - 90, y: innerHeight - 100, h: 80 }
    this._q = new Quaternion(); this._e = new Euler(); this._v = new Vector3(); this._d = new Vector3(); this._o = new Vector3()
    this.redraw()
  }

  // ── ink ──────────────────────────────────────────────────────────────────
  printed(g) {
    const tr = document.documentElement.lang === 'tr'
    g.fillStyle = '#17191b'
    const p = new Path2D(wordmarkPath())
    for (const x of [W * 0.25, W * 0.75]) {
      g.save(); g.translate(x - 215, 188); g.scale(430 / this.markW, 430 / this.markW); g.fill(p); g.restore()
      g.save(); g.translate(x, 392); g.rotate(-0.03); g.font = '58px "Caveat Brush"'; g.textAlign = 'center'; g.fillStyle = '#d5451a'
      g.fillText(tr ? 'dibe kadar ve geri' : 'to the bottom and back', 0, 0); g.restore()
    }
    // a quick fish between the two
    g.strokeStyle = '#1c4d8c'; g.lineWidth = 9; g.lineCap = g.lineJoin = 'round'
    for (const x of [W * 0.5, W]) for (const o of [0, -W]) {
      g.save(); g.translate(x + o, 300); g.beginPath(); g.moveTo(-92, 8); g.bezierCurveTo(-46, -62, 34, -52, 66, 2); g.bezierCurveTo(30, 52, -44, 56, -92, 8); g.moveTo(64, 2); g.lineTo(108, -34); g.moveTo(64, 4); g.lineTo(106, 42); g.lineTo(108, -34); g.moveTo(-56, -8); g.lineTo(-54, -7); g.moveTo(-88, 14); g.quadraticCurveTo(-66, 24, -50, 14); g.moveTo(-66, -34); g.bezierCurveTo(-84, -96, -128, -92, -126, -52); g.stroke(); g.fillStyle = '#d5451a'; g.beginPath(); g.arc(-126, -40, 10, 0, 7); g.fill(); g.restore()
    }
  }

  get markW() { return (this._mw ??= (() => { const n = wordmarkPath().match(/-?[\d.]+/g).map(Number); let m = 0; for (let i = 0; i < n.length; i += 2) m = Math.max(m, n[i]); return m })()) }

  stroke(g, st, from = 0) {
    const [c, w, p] = st
    g.strokeStyle = g.fillStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'
    for (const o of [0, -W, W]) {
      g.beginPath()
      if (p.length <= 2) { g.arc(p[0] + o, p[1], w / 2, 0, 7); g.fill(); continue }
      const s = Math.max(0, from - 4)
      g.moveTo(p[s] + o, p[s + 1])
      for (let i = s + 2; i < p.length - 2; i += 2) g.quadraticCurveTo(p[i] + o, p[i + 1], (p[i] + p[i + 2]) / 2 + o, (p[i + 1] + p[i + 3]) / 2)
      g.lineTo(p[p.length - 2] + o, p[p.length - 1])
      g.stroke()
    }
  }

  redraw() {
    this.g.clearRect(0, 0, W, HT)
    if (this.untouched) this.printed(this.g)
    for (const s of this.strokes) this.stroke(this.g, s)
    this.map.needsUpdate = true
  }

  save() { try { localStorage.setItem(KEY, JSON.stringify(this.strokes)) } catch { /* not essential */ } this.app.silt?.setCup(this.canvas) }
  undo() { this.strokes.pop(); this.redraw(); this.save() }
  clean() { this.strokes = []; this.untouched = false; this.redraw(); this.save() }
  fresh() { this.crush = 0 }

  /** pixel → point on the wall, by intersecting the untouched cone */
  pick(px, py) {
    const cam = this.app.rig.camera, m = this.mesh
    const o = this._o.copy(cam.position), d = this._d.set((px / innerWidth) * 2 - 1, -(py / innerHeight) * 2 + 1, 0.5).unproject(cam).sub(cam.position).normalize()
    m.worldToLocal(o); d.applyQuaternion(this._q.copy(m.quaternion).invert())
    const k = (R1 - R0) / H, a = d.x * d.x + d.z * d.z - k * k * d.y * d.y, r = R0 + k * o.y, b = o.x * d.x + o.z * d.z - k * r * d.y, c = o.x * o.x + o.z * o.z - r * r, D = b * b - a * c
    if (D < 0) return null
    const t = (-b - Math.sqrt(D)) / a, y = o.y + d.y * t
    if (t < 0 || y < 0 || y > H) return null
    // lathe: x = sin(phi) r, z = cos(phi) r, u = phi / 2π
    let u = Math.atan2(o.x + d.x * t, o.z + d.z * t) / (Math.PI * 2)
    if (u < 0) u += 1
    return { u, v: y / H }
  }

  begin(px, py) {
    const h = this.pick(px, py)
    if (!h) return false
    if (this.untouched) { this.untouched = false; this.redraw() }
    this.active = [this.color, this.width, [Math.round(h.u * W), Math.round((1 - h.v) * HT)]]
    this.strokes.push(this.active); this.stroke(this.g, this.active); this.map.needsUpdate = true
    return true
  }

  move(px, py) {
    if (!this.active) return
    const h = this.pick(px, py)
    if (!h) return
    const p = this.active[2]; let x = h.u * W; const lx = p[p.length - 2], ly = p[p.length - 1], y = (1 - h.v) * HT
    while (x - lx > W / 2) x -= W
    while (x - lx < -W / 2) x += W
    if (Math.hypot(x - lx, y - ly) < 4) return
    const from = p.length
    p.push(Math.round(x), Math.round(y)); this.stroke(this.g, this.active, from); this.map.needsUpdate = true
  }

  end() { if (this.active) { this.active = null; this.save() } }

  update(s, cam, dt, t) {
    const { app } = this, big = app.modal === 'cup' || app.modal === 'end'
    const target = smooth(-250, 1106, app.pressure) * smooth(1, 60, app.pressure)
    if (target > this.crush && !app.freshCup) this.crush = target
    this.u.uCrush.value = damp(this.u.uCrush.value, this.crush, 5, dt)
    const size = lerp(1, 0.44, this.u.uCrush.value)
    this.open = damp(this.open, big ? 1 : 0, 5.5, dt)
    if (this.open < 0.001) this.open = 0
    const k = this.open, r = this.rect
    // where it should sit, in pixels
    const min = Math.min(innerWidth * 0.8, innerHeight), bh = app.modal === 'end' || this.wasEnd ? min * 0.5 : min * 0.6
    if (big) this.wasEnd = app.modal === 'end'
    const wide = innerWidth > innerHeight * 1.05
    const bx = innerWidth * (wide ? 0.66 : 0.5), by = innerHeight * (wide ? 0.5 : 0.36)
    const e = k * k * (3 - 2 * k)
    const px = lerp(r.x + r.w / 2, bx, e), py = lerp(r.y + r.h / 2, by, e), ph = lerp(r.h, bh, e)
    const d = 1, th = Math.tan((cam.fov * Math.PI) / 360) * d, unit = (2 * th) / innerHeight
    const c = this._v.set((px - innerWidth / 2) * unit - app.rig.shift.x * th * cam.aspect, -(py - innerHeight / 2) * unit - app.rig.shift.y * th, -d)
    const sc = (ph * unit * lerp(0.86, 1, e)) / (H + 0.1)
    if (!this.dragging) { this.spinV *= Math.exp(-dt * 2.4); this.spin += this.spinV * dt; if (!big) this.spin += dt * 0.35; else this.spin = damp(this.spin, Math.round((this.spin - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2, Math.abs(this.spinV) < 0.3 && !this.turned ? 3 : 0, dt) }
    this._e.set(lerp(0.30, this.tilt, e) + (big ? app.input.y * -0.06 : 0), this.spin + (big ? app.input.x * 0.12 + (app.modal === 'end' ? Math.sin(t * 0.6) * 0.45 : 0) : app.input.x * 0.4), lerp(0.10, 0, e))
    this._q.copy(cam.quaternion).multiply(new Quaternion().setFromEuler(this._e))
    const place = (m, sz) => { m.quaternion.copy(this._q); m.scale.setScalar(sc * sz); m.position.set(0, -(H / 2) * sc * sz, 0).applyQuaternion(this._q).add(this._w ??= new Vector3()) }
    ;(this._w ??= new Vector3()).copy(c).applyMatrix4(cam.matrixWorld)
    const endK = app.modal === 'end' ? e : 0
    place(this.mesh, size * lerp(1, app.modal === 'cup' ? 1 / size : 1, e)) // on the desk you see it close up, whatever its size
    place(this.ghost, 1)
    this.mesh.visible = (this.show ?? 0) > 0.01 || k > 0
    if (k === 0) this.mesh.scale.multiplyScalar(clamp(this.show ?? 0))
    this.ghost.visible = endK > 0.01; this.ghost.material.uniforms.uK.value = endK
    this.veil.visible = k > 0.001; this.veil.material.uniforms.uK.value = e * 0.86
    app.pipe.fx.uMute.value = e * 0.86
    // undo the vignette where the cup sits, and let it lose its reds with everything else
    const vx = px / innerWidth - 0.5, vy = py / innerHeight - 0.5, vg = clamp((vx * vx + vy * vy - 0.12) / 0.5), vs = vg * vg * (3 - 2 * vg)
    this.u.uGainC.value = 0.62 / (1 - vs * 0.85 * app.pipe.fx.uVig.value)
    this.u.uRed.value = lerp(1, 0.42, app.redLoss * (1 - e))
    const f = env.uFogUp.value, mx = Math.max(f.r, f.g, f.b, 1e-4); this.u.uAmbT.value.set(lerp(1, f.r / mx, 0.6), lerp(1, f.g / mx, 0.6), lerp(1, f.b / mx, 0.6)).lerp(new Vector3(1, 1, 1), e)
    this.mesh.updateMatrixWorld(); this.u.uN.value.getNormalMatrix(this.mesh.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, this.mesh.matrixWorld))
    const h = app.modal === 'cup' && k > 0.9 ? this.pick(app.input.px, app.input.py) : null
    this.hover = !!h
    this.u.uPen.value.set(h?.u ?? 0, h?.v ?? 0, h ? this.width / 2 + 2 : 0)
    if (!this.deep.parent && app.lander) app.lander.root.add(this.deep)
    this.deep.scale.setScalar(0.12 * size)
  }
}
