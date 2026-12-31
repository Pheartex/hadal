import { CanvasTexture, DoubleSide, ExtrudeGeometry, Group, InstancedMesh, BoxGeometry, CylinderGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, Path, PlaneGeometry, Shape, Vector3, Quaternion, Euler } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surfaceMaterial } from '../render/material.js'
import { CASTER } from '../render/Pipeline.js'
import { CAP, LETTERS, SLOT_X } from '../data/letters.js'

export const TOP = 5
export const FOOT = -152

/** HADAL, cast in concrete: 5 m above the swell, 152 m below it. */
export class Monolith {
  constructor({ scene, tex }) {
    this.group = new Group()
    scene.add(this.group)
    const geos = LETTERS.map((l) => {
      const s = new Shape()
      l.outline.forEach(([a, b], i) => (i ? s.lineTo(a, -b) : s.moveTo(a, -b)))
      for (const h of l.holes) {
        const p = new Path()
        h.forEach(([a, b], i) => (i ? p.lineTo(a, -b) : p.moveTo(a, -b)))
        s.holes.push(p)
      }
      const g = new ExtrudeGeometry(s, { depth: TOP - FOOT, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.22, bevelOffset: -0.22, bevelSegments: 2, steps: 1 })
      g.rotateX(-Math.PI / 2)
      g.translate(l.x, FOOT, -CAP / 2)
      return g
    })
    const mat = surfaceMaterial({
      name: 'concrete',
      uniforms: { tC: { value: tex.concrete }, tR: { value: tex.rock } },
      head: 'uniform sampler2D tC,tR;',
      surface: /* glsl */ `
        vec3 N1,N2; vec4 a=tri(tC,P,Ng,.115,.8,N1); vec4 b=tri(tC,P,Ng,.62,.75,N2);
        vec3 aw=abs(Ng); bool top=Ng.y>.6; float side=1.-smoothstep(.5,.7,Ng.y);
        float u=aw.x>aw.z?P.z:P.x;
        float dist=distance(cameraPosition,P);
        float nearD=1.-smoothstep(12.,60.,dist);
        s.N=normalize(mix(N1,N1+N2-Ng,nearD));
        // shuttering: 3 m lifts, 2.4 m boards, tie holes
        float ly=P.y/3.; float lift=abs(fract(ly)-.5)*2.; float bx=u/2.4+.5*step(.5,fract(ly*.5)); float brd=abs(fract(bx)-.5)*2.;
        float gap=side*max(smoothstep(.975,.992,lift),smoothstep(.985,.996,brd)*.7);
        vec2 th=vec2((fract(bx*2.)-.5)*1.2,(fract(ly*1.5)-.5)*2.); float tie=side*smoothstep(.085,.06,length(th));
        float panel=h21(floor(vec2(bx,ly))+3.);
        // rain and rust run down, algae climbs up
        float st=texture2D(uTexNoise,vec2(u*.11,P.y*.006)).r*.6+texture2D(uTexNoise,vec2(u*.43,P.y*.017)).g*.4;
        float big=texture2D(uTexNoise,vec2(u*.013,P.y*.011)).r;
        vec3 conc=mix(vec3(.36,.355,.335),vec3(.56,.55,.52),a.b*.6+b.b*.4*nearD+.2*(1.-nearD));
        conc*=mix(.86,1.08,panel)*mix(1.,.62,side*smoothstep(.46,.72,st));
        conc*=mix(.8,1.1,big);
        float rust=side*smoothstep(.60,.80,st)*smoothstep(-6.,4.5,P.y)*smoothstep(.4,.7,big);
        conc=mix(conc,vec3(.34,.17,.075),rust*.75);
        float rough=mix(.92,.72,b.b), wn=texture2D(uTexNoise,vec2(u*.05,uTime*.01)).r;
        float wetL=1.05+1.5*(st-.5)+.55*sin(uTime*.9+u*.35);
        float wet=side*(1.-smoothstep(wetL-.5,wetL+.35,P.y))*step(0.,P.y+3.);
        // tidal band: barnacles, then weed
        float tide=1.-smoothstep(.2,1.5,P.y+1.6*(st-.5)); float weed=tide*smoothstep(-38.,-1.,P.y+14.*(big-.5));
        float cel=texture2D(tR,vec2(u,P.y)*.45).g; float barn=smoothstep(.55,.8,texture2D(uTexNoise,vec2(u,P.y)*.35).g+.35*exp(-abs(P.y-.1)*1.3)-.12)*exp(-abs(P.y+.3)*.55);
        vec3 weedC=mix(vec3(.035,.05,.026),vec3(.13,.13,.055),texture2D(uTexNoise,vec2(u*.21,P.y*.05)).g);
        conc=mix(conc,weedC*mix(.6,1.3,b.b),weed*mix(.6,.96,smoothstep(.35,.6,st+.2)));
        conc=mix(conc,vec3(.55,.52,.45)*cel,barn*side*.85);
        // tops: road-worn white paint, so the word reads from the air
        if(top){
          float worn=texture2D(uTexNoise,P.xz*.031).r*.55+texture2D(uTexNoise,P.xz*.14).g*.45;
          float paint=smoothstep(.63,.50,worn+.10*(1.-b.b));
          vec3 slab=conc*mix(.8,1.,a.a); vec2 e=abs(fract(P.xz/vec2(6.5,8.))-.5)*2.; float jt=max(smoothstep(.975,.99,e.x),smoothstep(.98,.992,e.y));
          conc=mix(slab*.7,vec3(.80,.79,.755)*mix(.8,1.,a.b),paint); conc*=1.-.6*jt;
          float pud=smoothstep(.60,.70,texture2D(uTexNoise,P.xz*.022+.4).r+.06*(.5-a.b)); conc*=mix(1.,.45,pud); rough=mix(rough,.05,pud); s.N=normalize(mix(s.N,Ng,pud*.97));
        }
        conc*=1.-.75*gap-.7*tie;
        s.alb=conc*mix(1.,.42,wet); s.rough=mix(rough,.24,wet*.85);
        s.ao=a.a*mix(1.,b.a,nearD)*(1.-.6*gap);
      `,
    })
    // merged by hand so the shadow pass is one draw
    this.mesh = new Mesh(mergeGeometries(geos), mat)
    this.mesh.layers.enable(CASTER)
    this.group.add(this.mesh)
    this.furniture()
    this.draftMarks()
  }

  /** The small things that say how big it is: ladders, rails, bollards. */
  furniture() {
    const m = new Matrix4(), q = new Quaternion(), rungs = [], bars = []
    const add = (list, x, y, z, sx, sy, sz, ry = 0) => list.push(m.compose(new Vector3(x, y, z), q.setFromEuler(new Euler(0, ry, 0)), new Vector3(sx, sy, sz)).clone())
    const ladder = (x, z, nx) => {
      for (let i = 0; i < 150; i++) add(rungs, x + nx * 0.16, TOP - 0.2 - i * 0.32, z, 0.035, 0.035, 0.52)
      for (const o of [-0.27, 0.27]) add(bars, x + nx * 0.16, TOP - 24, z + o, 0.05, 50, 0.05)
    }
    ladder(SLOT_X - 4, 6.4, 1)
    ladder(SLOT_X + 4, -9.2, -1)
    const rail = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 1.6), a = Math.atan2(x1 - x0, z1 - z0)
      for (let i = 0; i <= n; i++) add(bars, x0 + ((x1 - x0) * i) / n, TOP + 0.55, z0 + ((z1 - z0) * i) / n, 0.045, 1.1, 0.045)
      for (const h of [0.55, 1.08]) add(bars, (x0 + x1) / 2, TOP + h, (z0 + z1) / 2, 0.04, 0.04, L, a)
    }
    rail(SLOT_X - 4.3, -7.2, SLOT_X - 4.3, 7.2)
    rail(SLOT_X + 4.3, -15.4, SLOT_X + 4.3, 15.4)
    rail(SLOT_X - 5, 8.8, SLOT_X - 11.4, 15.2)
    const steel = surfaceMaterial({ name: 'galv', surface: 'float n=texture2D(uTexNoise,P.zy*.7).g; s.alb=mix(vec3(.42,.44,.45),vec3(.30,.15,.07),smoothstep(.56,.7,n)); s.metal=.55; s.rough=.5;' })
    const box = new InstancedMesh(new BoxGeometry(1, 1, 1), steel, rungs.length + bars.length)
    ;[...rungs, ...bars].forEach((k, i) => box.setMatrixAt(i, k))
    box.frustumCulled = false
    box.layers.enable(CASTER)
    this.group.add(box)
    const bol = new InstancedMesh(mergeGeometries([new CylinderGeometry(0.3, 0.36, 0.8, 20).translate(0, 0.4, 0), new CylinderGeometry(0.46, 0.4, 0.2, 20).translate(0, 0.82, 0)]), surfaceMaterial({ name: 'bollard', surface: 's.alb=vec3(.045,.046,.05); s.rough=.55;' }), 10)
    ;[[-1.2, 11], [-1.2, -11], [6, 14], [6, -14]].forEach(([a, z], i) => { m.makeTranslation(SLOT_X + (a < 0 ? -5.8 : 5.8), TOP, z); bol.setMatrixAt(i, m) })
    ;[[-60, 13], [-86, 13], [-24, 13], [-50, 13], [84, 13], [62, -14]].forEach(([x, z], i) => { m.makeTranslation(x * 0.93, TOP, z); bol.setMatrixAt(i + 4, m) })
    bol.layers.enable(CASTER)
    this.group.add(bol)
  }

  /** Ship-style draft marks. The numerals are the site's own typeface, already giving way to the pressure. */
  draftMarks() {
    const H = 4096, W = 512, span = 150, c = document.createElement('canvas')
    c.width = W; c.height = H
    const g = c.getContext('2d')
    const st = ['ultra-expanded', 'extra-expanded', 'expanded', 'semi-expanded', 'normal', 'semi-condensed', 'condensed', 'extra-condensed', 'ultra-condensed']
    const draw = () => {
      g.clearRect(0, 0, W, H)
      g.fillStyle = '#fff'
      g.textAlign = 'right'
      g.textBaseline = 'middle'
      const px = H / span
      for (let d = 1; d < span; d++) {
        const y = d * px
        const big = d % 10 === 0, mid = d % 5 === 0
        g.fillRect(W - (big ? 170 : mid ? 96 : 52), y - 2.4, big ? 170 : mid ? 96 : 52, big ? 6 : 4)
        if (big) {
          g.fontStretch = st[Math.min(8, 1 + Math.round((d / span) * 7.5))]
          g.font = `800 ${d < 100 ? 118 : 128}px "Anybody Variable"`
          g.fillText(String(d), W - 190, y + 4)
        }
      }
      t.needsUpdate = true
    }
    const t = new CanvasTexture(c)
    t.minFilter = LinearMipmapLinearFilter
    t.magFilter = LinearFilter
    t.anisotropy = 16
    draw()
    this.redraw = draw
    const mat = surfaceMaterial({
      name: 'paint', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: DoubleSide,
      uniforms: { tM: { value: t } }, head: 'uniform sampler2D tM;',
      surface: /* glsl */ `float m=texture2D(tM,vUv).a; if(m<.02) discard; float u=P.z;
        float w=texture2D(uTexNoise,vec2(u,P.y)*.16).g*.6+texture2D(uTexNoise,vec2(u,P.y)*.05).r*.4;
        alpha=m*smoothstep(.70,.52,w)*.93; s.alb=mix(vec3(.80,.79,.74),vec3(.30,.33,.25),smoothstep(.42,.6,w)*.6); s.rough=.7;`,
    })
    const w = (span * W) / H
    for (const [x, z, ry] of [[SLOT_X + 3.985, -3.5, -Math.PI / 2], [SLOT_X - 3.985, -1.5, Math.PI / 2]]) {
      const p = new Mesh(new PlaneGeometry(w, span), mat)
      p.position.set(x, -span / 2, z)
      p.rotation.y = ry
      p.renderOrder = 2
      this.group.add(p)
    }
  }

  update(s) {
    this.group.visible = s < 6.6
  }
}
