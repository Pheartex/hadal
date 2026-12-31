import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { surfaceMaterial } from '../render/material.js'
import { CASTER } from '../render/Pipeline.js'
import { fbm, noise3, ridged } from '../core/noise.js'

export const FALL_Y = -455

export const SILT = /* glsl */ `
  vec3 n1,n2; vec4 a=tri(tS,P,Ng,.16,.75,n1),b=tri(tS,P,Ng,.9,.6,n2); float dist=distance(cameraPosition,P); float nr=1.-smoothstep(8.,34.,dist);
  s.N=normalize(n1+(n2-Ng)*nr); float big=texture2D(uTexNoise,P.xz*.02).r;
  s.alb=mix(vec3(.255,.215,.165),vec3(.42,.37,.295),a.b*.7+b.b*.3*nr)*mix(.75,1.12,big); s.alb=mix(s.alb,s.alb*.42,(1.-a.a)*.8);
  s.rough=.95; s.ao=mix(1.,a.a*b.a,.7);
`

export class WhaleFall {
  constructor({ scene, tex }, model) {
    this.group = new Group()
    this.group.position.y = FALL_Y
    scene.add(this.group)

    // the plain, and where it stops
    const NX = 190, NZ = 250, pos = new Float32Array(NX * NZ * 3), idx = []
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const u = (i / (NX - 1)) * 2 - 1, v = j / (NZ - 1)
      let x = Math.sign(u) * (Math.abs(u) * 26 + Math.abs(u) ** 3 * 74), y, z
      // the rim, with a gully where the machine leaves the plain
      const gully = Math.exp(-((x / 13) ** 2))
      const edge = (-71 + 9 * noise3(x * 0.045, 3.1, 0) + 3 * noise3(x * 0.16, 8.1, 0)) * (1 - gully) + (-59 + 1.5 * noise3(x * 0.3, 8.1, 0)) * gully
      if (v < 0.74) {
        z = 62 + (edge - 62) * (v / 0.74)
        y = 0.55 * fbm(x * 0.07, z * 0.07, 2.2, 4) + 0.10 * noise3(x * 0.5, z * 0.5, 7)
        // scour round the bones
        y -= 0.22 * Math.exp(-((Math.abs(x) - 3.2) ** 2) / 3) * (z < 16 && z > -26 ? 1 : 0)
        const e = Math.max(0, 1 - (z - edge) / 9)
        y -= e * e * 1.6 - 0.9 * e * ridged(x * 0.14, z * 0.14, 1, 3)
      } else {
        const t = (v - 0.74) / 0.26, k = t * 74
        const r = ridged(x * 0.05, k * 0.04, 5.5, 5)
        y = -0.7 - k; z = edge - 1.5 - k * 0.08 - 7 * r * Math.min(1, t * 6) - 1.4 * ridged(x * 0.22, k * 0.2, 9, 3) * Math.min(1, t * 9)
      }
      const o = (j * NX + i) * 3
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z
      if (i < NX - 1 && j < NZ - 1) { const a = j * NX + i; idx.push(a, a + 1, a + NX, a + 1, a + NX + 1, a + NX) }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(NX * NZ * 2), 2)); g.setIndex(idx); g.computeVertexNormals()
    const floor = new Mesh(g, surfaceMaterial({
      name: 'plain', side: DoubleSide, uniforms: { tS: { value: tex.silt }, tR: { value: tex.rock } }, head: 'uniform sampler2D tS,tR;',
      surface: `${SILT}
        float rk=smoothstep(.80,.55,Ng.y+.25*(big-.5)); if(rk>.01){ vec3 r1,r2; vec4 ra=tri(tR,P,Ng,.075,1.1,r1),rb=tri(tR,P,Ng,.42,.9,r2); s.N=normalize(mix(s.N,normalize(r1+(r2-Ng)*nr),rk));
          s.alb=mix(s.alb,mix(vec3(.05,.052,.055),vec3(.20,.19,.175),ra.b*.6+rb.b*.4)*(ra.a*.6+.4),rk); s.rough=mix(s.rough,.72,rk); }
        // mats of bacteria spread from the bones
        float dm=length(max(abs(P.xz-vec2(0.,-2.))-vec2(2.4,17.),0.)); float mat_=smoothstep(.55,.72,texture2D(uTexNoise,P.xz*.06).g+.42*exp(-dm*.28)-.10)*smoothstep(9.,2.,dm);
        s.alb=mix(s.alb,vec3(.62,.58,.50),mat_*.55*smoothstep(.3,.6,b.b)); s.emit+=vec3(.02,.42,.85)*uBio*mat_*.28*smoothstep(.35,.75,b.b);`,
    }))
    floor.layers.enable(CASTER)
    this.group.add(floor)

    const bones = model.bones
    const mb = surfaceMaterial({
      name: 'bone', defines: { HAS_COLOR: '' }, uniforms: { tB: { value: tex.bone } }, head: 'uniform sampler2D tB;',
      surface: /* glsl */ `
        vec3 n1,n2; vec3 q=P+vCol.g*7.; vec4 a=tri(tB,q,Ng,.42,.9,n1),b=tri(tB,q,Ng,1.9,.7,n2); float dist=distance(cameraPosition,P); float nr=1.-smoothstep(5.,24.,dist);
        s.N=normalize(n1+(n2-Ng)*nr); float ao=vCol.r; s.ao=ao*a.a*mix(1.,b.a,nr);
        float h=P.y-(${FALL_Y.toFixed(1)}); float n=texture2D(uTexNoise,q.xz*.11+q.y*.07).r, n2_=texture2D(uTexNoise,q.zy*.31+q.x*.2).g;
        vec3 c=mix(vec3(.40,.315,.205),vec3(.70,.63,.50),a.b*.5+b.b*.3+.2*n); c=mix(c,vec3(.17,.105,.06),smoothstep(.45,.75,n2_)*.65);
        c=mix(c,vec3(.10,.085,.06),smoothstep(.9,.1,h)*.55);
        float mt=smoothstep(.48,.62,n+.34*exp(-h*.55)-.08); c=mix(c,vec3(.72,.68,.60),mt*.38);
        float dust=smoothstep(.55,.95,Ng.y+.2*(n-.5)); c=mix(c,vec3(.36,.315,.25),dust*.8); s.rough=mix(.62,.95,dust);
        s.alb=c; s.wrap=.08; s.trans=vec3(.05,.03,.015);
        float vein=smoothstep(.60,.78,texture2D(uTexNoise,q.xz*.5+q.y*.33+uTime*.004).g)*mt; float pul=.55+.45*sin(uTime*.9-h*1.1-P.z*.35);
        s.emit=uBio*(vec3(.015,.55,1.)*(vein*1.5+mt*.18)*pul)*(.4+.6*b.b);`,
    })
    const bm = new Mesh(bones, mb)
    bm.layers.enable(CASTER)
    this.group.add(bm)

    // Osedax, the worms that eat bone: red plumes, thousands of them
    const plume = () => {
      const p = [], n = [], uv = [], ix = [], R = 6
      for (let k = 0; k < R; k++) {
        const a = (k / R) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), o = p.length / 3
        for (let i = 0; i <= 4; i++) {
          const t = i / 4, r = 0.012 + t * t * 0.42, y = 0.42 + t * 0.58 - t * t * 0.12, w = 0.085 * Math.sin(Math.min(1, t * 1.05 + 0.12) * Math.PI)
          for (const sd of [-1, 1]) { p.push(ca * r - sa * w * sd, y, sa * r + ca * w * sd); n.push(ca * 0.3, 0.9, sa * 0.3); uv.push(sd, 0.42 + t * 0.58) }
          if (i < 4) { const b = o + i * 2; ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2) }
        }
      }
      const o = p.length / 3
      for (let i = 0; i <= 1; i++) for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2; p.push(Math.cos(a) * 0.03, i * 0.45, Math.sin(a) * 0.03); n.push(Math.cos(a), 0, Math.sin(a)); uv.push(0, i * 0.4) }
      for (let k = 0; k < 4; k++) { const l = (k + 1) % 4; ix.push(o + k, o + l, o + 4 + k, o + l, o + 4 + l, o + 4 + k) }
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(ix)
      return g
    }
    const N = 5200, im = (this.worms = new InstancedMesh(plume(), surfaceMaterial({
      name: 'osedax', side: DoubleSide, vertex: 'float sd=h11(float(gl_InstanceID)*.37); p.xz+=vUv.y*vUv.y*.16*vec2(sin(uTime*.8+sd*40.),cos(uTime*.63+sd*31.)); vCol.g=sd;',
      surface: 'float t=vUv.y; s.alb=mix(vec3(.55,.42,.36),mix(vec3(.62,.045,.03),vec3(.75,.12,.05),vCol.g),smoothstep(.38,.5,t)); s.rough=.55; s.wrap=.5; s.trans=vec3(.5,.04,.02)*smoothstep(.38,.6,t); s.emit=vec3(.04,.6,1.)*uBio*smoothstep(.5,1.,t)*.45*(.4+.6*sin(uTime*1.7+vCol.g*50.));',
    }), N))
    const P = bones.attributes.position, Nn = bones.attributes.normal, m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), v = new Vector3(), nn = new Vector3(), sc = new Vector3()
    let c = 0, seed = 5
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    while (c < N) {
      const i = Math.floor(rnd() * P.count); v.fromBufferAttribute(P, i); nn.fromBufferAttribute(Nn, i)
      if (nn.y < -0.35 || v.y < 0.05 || noise3(v.x * 0.55, v.y * 0.55, v.z * 0.55) < 0.16 + v.y * 0.03) continue
      nn.lerp(up, 0.35).normalize(); q.setFromUnitVectors(up, nn)
      const k = 0.05 + rnd() * rnd() * 0.13
      v.x += (rnd() - 0.5) * 0.12; v.z += (rnd() - 0.5) * 0.12
      im.setMatrixAt(c++, m.compose(v, q, sc.set(k * 0.75, k, k * 0.75)))
    }
    im.frustumCulled = false
    this.group.add(im)
  }

  update(s) {
    this.group.visible = s > 9.0 && s < 13.3
    this.worms.visible = s > 9.9 && s < 12.4
  }
}
void InstancedBufferAttribute; void mergeGeometries; void mergeVertices
