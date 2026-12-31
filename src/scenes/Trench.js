import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, Points, ShaderMaterial, Vector4 } from 'three'
import { VLIB, surfaceMaterial } from '../render/material.js'
import { CASTER } from '../render/Pipeline.js'
import { env } from '../render/env.js'
import { fbm, noise3, ridged } from '../core/noise.js'
import { SILT } from './WhaleFall.js'
import { clamp, smooth } from '../data/timeline.js'

const TOPY = -598, Z0 = -196, Z1 = -34
export const BED = -839.92 // where the feet come to rest

/** height of the plain at the bottom, in metres */
export const floorY = (x, z) => {
  const flat = smooth(3, 14, Math.hypot(x, z + 100))
  return BED + (0.5 * fbm(x * 0.09, z * 0.09, 4.4, 4) + 0.35 * fbm(x * 0.03, z * 0.03, 9, 3)) * flat + 0.05 * noise3(x * 0.8, z * 0.8, 2) + Math.max(0, Math.abs(x) - 24) ** 1.5 * 0.04
}

/** Mariana: two walls that close in, and the flat bottom between them. */
export class Trench {
  constructor({ scene, tex, app }) {
    this.app = app
    this.group = new Group()
    scene.add(this.group)
    const NK = 230, NZ = 190
    const half = (k) => 17 + 25 * Math.pow(k, 1.25) + 34 * Math.exp(-((k / 0.11) ** 2)) // a bell at the bottom: the plain needs room
    const wall = (sd) => {
      const pos = new Float32Array(NK * NZ * 3), idx = []
      for (let i = 0; i < NK; i++) for (let j = 0; j < NZ; j++) {
        const k = i / (NK - 1), z = Z0 + (Z1 - Z0) * (j / (NZ - 1)), y = -842 + 246 * k
        const q = sd * 40
        // ledges: the sediment settles on steps
        const st = y / 15 + 1.6 * noise3(q, y * 0.02, z * 0.02), fr = st - Math.floor(st), ledge = Math.pow(fr, 2.4)
        const big = ridged(q + 3, y * 0.013, z * 0.019, 5), mid = ridged(q + 9, y * 0.055, z * 0.06, 4), sm = fbm(q, y * 0.32, z * 0.32, 3)
        const gate = 10 * Math.exp(-(((z + 172) / 20) ** 2)) * smooth(0.06, 0.2, k)
        const x = half(k) - 13 * big - 4.2 * mid - 1.1 * sm + 4.2 * (1 - ledge) - 2 - gate
        const o = (i * NZ + j) * 3
        pos[o] = sd * Math.max(6.5, x); pos[o + 1] = y + 1.6 * noise3(q + 5, y * 0.09, z * 0.09); pos[o + 2] = z + 2.2 * noise3(q + 7, y * 0.08, z * 0.08)
        if (i < NK - 1 && j < NZ - 1) { const a = i * NZ + j; sd > 0 ? idx.push(a, a + NZ, a + 1, a + 1, a + NZ, a + NZ + 1) : idx.push(a, a + 1, a + NZ, a + 1, a + NZ + 1, a + NZ) }
      }
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(NK * NZ * 2), 2)); g.setIndex(idx); g.computeVertexNormals()
      return g
    }
    const FN = 200, fp = new Float32Array(FN * FN * 3), fi = []
    for (let i = 0; i < FN; i++) for (let j = 0; j < FN; j++) {
      const u = (i / (FN - 1)) * 2 - 1, v = (j / (FN - 1)) * 2 - 1, x = Math.sign(u) * (Math.abs(u) * 14 + Math.abs(u) ** 3 * 46), z = -100 + Math.sign(v) * (Math.abs(v) * 18 + Math.abs(v) ** 3 * 80)
      const y = floorY(x, z)
      // craters under the feet, a ridge pushed up around them
      const o = (i * FN + j) * 3
      fp[o] = x; fp[o + 1] = y; fp[o + 2] = z
      if (i < FN - 1 && j < FN - 1) { const a = i * FN + j; fi.push(a, a + 1, a + FN, a + 1, a + FN + 1, a + FN) }
    }
    const fg = new BufferGeometry()
    fg.setAttribute('position', new BufferAttribute(fp, 3)); fg.setAttribute('uv', new BufferAttribute(new Float32Array(FN * FN * 2), 2)); fg.setIndex(fi); fg.computeVertexNormals()

    this.uPing = { value: [0, 1, 2, 3].map(() => new Vector4(0, 0, 0, -100)) }
    this.uGain = { value: 1 }
    this.uGlow = { value: new Vector4(0, 0, 0, 0) } // the living light above the silt: where it is, how strong
    const mat = surfaceMaterial({
      name: 'trench', side: DoubleSide, uniforms: { tS: { value: tex.silt }, tR: { value: tex.rock }, uPing: this.uPing, uGain: this.uGain, uGlow: this.uGlow }, head: 'uniform sampler2D tS,tR; uniform vec4 uPing[4],uGlow; uniform float uGain;',
      after: /* glsl */ `if(uGlow.w>.002){ vec3 g_=uGlow.xyz-P; float d_=dot(g_,g_); col+=s.alb*vec3(.02,.30,1.)*uGlow.w*max(dot(s.N,g_/sqrt(d_))*.8+.2,0.)*s.ao/(1.+d_*.16); }
      if(uGain>.001){
        // the echo: contour lines that light up as the wavefront crosses the rock, then fade
        float a_=0.,f_=0.; for(int i=0;i<4;i++){ float age=uTime-uPing[i].w; if(age>9.||age<0.) continue; float d=distance(P,uPing[i].xyz); float k=age*36.-d; float g=exp(-d*.010)*(1.-smoothstep(4.5,9.,age)); f_+=exp(-k*k*.16)*g; a_+=step(0.,k)*exp(-k*.016)*g; }
        if(a_+f_>.002){ float flat_=smoothstep(.82,.97,Ng.y)*smoothstep(-832.,-836.,P.y); float dep=clamp((P.y+842.)/240.,0.,1.);
          float cy=mix(P.y/1.1,P.y/.16,flat_); float w_=max(fwidth(cy),1e-4); float ln=1.-smoothstep(.5,1.6,abs(fract(cy)-.5)/w_); ln=mix(ln,.16,smoothstep(.30,.62,w_)); float mj=step(.5,1.-abs(sign(floor(mod(floor(cy)+.5,5.))))); 
          float dz=P.z*3.1+P.x*.6; float dw=fwidth(dz); float dot_=mix(smoothstep(.62,.38,abs(fract(dz)-.5)*2.),.55,smoothstep(.25,.6,dw));
          vec3 lo=vec3(1.,.20,.018),hi=vec3(1.,.56,.22); vec3 e=mix(lo,hi,dep)*ln*(mj>.5?2.1:.75*dot_+.1)*a_*1.05+vec3(1.,.66,.36)*f_*(ln*3.2+.20); col+=e*uGain*mix(1.,.45,flat_); } }`,
      surface: `${SILT}
        vec3 q1; vec4 rg=tri(tR,P,Ng,.047,1.2,q1); float up=Ng.y+.30*(big-.5)-.55*(rg.b-.45)+.12*(b.b-.5); float rk=smoothstep(.86,.66,up)*smoothstep(${(BED + 0.2).toFixed(1)},${(BED + 2.4).toFixed(1)},P.y+2.*big-1.);
        if(rk>.01){ vec3 r1,r2,r3; vec4 ra=tri(tR,P,Ng,.047,1.2,r1),rb=tri(tR,P,Ng,.21,1.,r2),rc=tri(tR,P,Ng,.95,.7,r3); s.N=normalize(mix(s.N,normalize(r1+(r2-Ng)+(r3-Ng)*nr),rk));
          vec3 rock=mix(vec3(.060,.060,.063),vec3(.30,.275,.245),ra.b*.45+rb.b*.35+rc.b*.2*nr); rock*=mix(1.,ra.a*rb.a,.6); float bed_=texture2D(uTexNoise,vec2(P.y*.055+.02*big,.37)).g; rock*=mix(.55,1.25,smoothstep(.35,.62,bed_)); rock=mix(rock,vec3(.20,.105,.05),smoothstep(.62,.78,texture2D(uTexNoise,P.zy*.03).g)*.45);
          s.alb=mix(s.alb,rock,rk); s.rough=mix(s.rough,mix(.55,.8,rb.b),rk); s.ao=mix(s.ao,ra.a*rb.a,rk); }`,
    })
    const gs = [wall(1), wall(-1), fg]
    this.meshes = gs.map((g) => { const m = new Mesh(g, mat); m.layers.enable(CASTER); this.group.add(m); return m })
    this.cloud(gs)
    this.pings = []
    this.next = 0
  }

  /** Everything the sonar can hear, as points that stay dark until a wavefront reaches them. */
  cloud(gs) {
    const N = 110000, share = [0.44, 0.44, 0.12], P = new Float32Array(N * 3), A = new Uint8Array(N * 2)
    let o = 0, s = 99
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
    gs.forEach((g, gi) => {
      const p = g.attributes.position.array, n = g.attributes.normal.array, ix = g.index.array, T = ix.length / 3, c = Math.floor(N * share[gi])
      for (let i = 0; i < c; i++) {
        const t = Math.floor(rnd() * T) * 3, a = ix[t] * 3, b = ix[t + 1] * 3, d = ix[t + 2] * 3
        let u = rnd(), v = rnd()
        if (u + v > 1) { u = 1 - u; v = 1 - v }
        const w = 1 - u - v
        const sg = gi === 0 ? -1 : 1
        for (let k = 0; k < 3; k++) P[o * 3 + k] = p[a + k] * w + p[b + k] * u + p[d + k] * v + (k === 0 && gi < 2 ? (gi === 0 ? -0.22 : 0.22) : k === 1 && gi === 2 ? 0.05 : 0)
        void sg
        A[o * 2] = clamp(n[a + 1] * 0.5 + 0.5) * 255; A[o * 2 + 1] = rnd() * 255
        o++
      }
    })
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(P.subarray(0, o * 3), 3)); g.setAttribute('aA', new BufferAttribute(A.subarray(0, o * 2), 2, true))
    this.u = { ...env, uPing: this.uPing, uPx: { value: 800 }, uGain: this.uGain }
    this.points = new Points(g, new ShaderMaterial({
      name: 'sonar', uniforms: this.u, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: /* glsl */ `${VLIB} uniform vec4 uPing[4]; uniform float uPx,uGain; attribute vec2 aA; varying vec3 vC;
        void main(){ vec3 P=position; float a=0.,f=0.; for(int i=0;i<4;i++){ float age=uTime-uPing[i].w; if(age>9.||age<0.) continue; float d=distance(P,uPing[i].xyz)+aA.y*1.2; float r=age*36.; float k=r-d; float g=exp(-d*.011)*(1.-smoothstep(5.5,9.,age)); f+=exp(-k*k*.55)*g; a+=step(0.,k)*exp(-k*.022)*g*.55; }
          float shp=.35+.9*aA.x; float dep=clamp((P.y+842.)/150.,0.,1.); vec3 lo=vec3(1.,.27,.035),hi=vec3(.95,.66,.38); vec3 c=mix(lo,hi,dep)*a*shp*.9+vec3(1.,.80,.56)*f*4.;
          vec4 mv=viewMatrix*vec4(P,1.); float z=-mv.z; float ct=step(.985,fract(P.y/6.)+.0); c*=1.+ct*1.6; vC=c*uGain*exp(-z*.008)*smoothstep(1.,4.,z);
          float px=.075*uPx/max(z,.1); gl_PointSize=clamp(px,1.8,6.); vC*=min(1.,.6+px*.5); gl_Position=projectionMatrix*mv; if(vC.r<.002) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: 'varying vec3 vC; void main(){ float r=length(gl_PointCoord*2.-1.); gl_FragColor=vec4(vC*smoothstep(1.,.55,r),1.); }',
    }))
    this.points.frustumCulled = false
    this.points.renderOrder = 28
    this.group.add(this.points)
  }

  ping(loud = 1) {
    const L = this.app.rig.lander.pos, p = this.u.uPing.value[this.next++ % 4]
    p.set(L.x, L.y, L.z, this.app.time)
    this.last = this.app.time
    this.app.onPing?.(loud)
  }

  update(s, cam, dt, t) {
    this.group.visible = s > 16.9
    if (!this.group.visible) return
    this.points.visible = s > 17.1 && s < 21.6
    this.u.uPx.value = (this.app.pipe.main?.height ?? 800) / (2 * Math.tan((cam.fov * Math.PI) / 360))
    const near = smooth(18.75, 19.1, s) * (1 - smooth(19.75, 20.1, s))
    this.u.uGain.value = smooth(17.1, 17.5, s) * (1 - smooth(20.9, 21.5, s)) * (1 - 0.75 * near)
    if (s > 17.25 && s < 20.8 && (this.last === undefined || t - this.last > 4.6)) this.ping(0.45)
  }
}
