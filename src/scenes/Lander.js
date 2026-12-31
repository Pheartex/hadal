import { BoxGeometry, CylinderGeometry, Euler, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { surfaceMaterial } from '../render/material.js'
import { CASTER } from '../render/Pipeline.js'
import { SLOT_X } from '../data/letters.js'
import { TOP } from './Monolith.js'
import { clamp, damp, smooth } from '../data/timeline.js'

const PARTS = ['frame', 'ti', 'hat', 'black', 'cable', 'lens', 'flag', 'pvc', 'board', 'ink', 'white', 'wire', 'bait']

/** The machine: one mesh, one program, the material picked per vertex. */
export class Lander {
  constructor({ scene, tex, app }, model) {
    this.app = app
    this.root = new Group()
    scene.add(this.root)
    const tag = (g, id) => { const c = g.attributes.color; for (let i = 0; i < c.count; i++) c.setW(i, id / 20); return g }
    const u = { uOn: { value: 0 }, uBlink: { value: 0 }, tC: { value: tex.concrete }, tR: { value: tex.rock } }
    this.u = u
    const mat = surfaceMaterial({
      name: 'machine', defines: { HAS_COLOR: '' }, uniforms: u, head: 'uniform sampler2D tC,tR; uniform float uOn,uBlink;',
      surface: /* glsl */ `
        int id=int(vCol.a*20.+.5); float ao=vCol.r, sd=vCol.g; s.ao=ao*ao*.8+ao*.2;
        vec3 n1; vec4 gr=tri(tC,vO,normalize(vO+.01),1.9,.0,n1); float g1=texture2D(uTexNoise,vO.xy*.9+vO.z*.7+sd).g, g2=texture2D(uTexNoise,vO.zy*2.7+vO.x+sd).r;
        float grime=smoothstep(.75,.25,ao+.35*(g1-.5)); float scuff=smoothstep(.60,.74,g2)*smoothstep(.35,.6,g1);
        if(id==0){ s.alb=mix(vec3(.60,.61,.60),vec3(.30,.31,.31),scuff*.8); s.rough=mix(.38,.6,g1); s.metal=0.; }
        else if(id==1){ s.alb=vec3(.60,.575,.54)*mix(.75,1.05,g1); s.metal=1.; s.rough=mix(.22,.42,g2); }
        else if(id==2){ vec3 y=mix(vec3(.86,.235,.012),vec3(.92,.32,.016),sd); s.alb=mix(y,y*vec3(.62,.5,.6)+.02,scuff*.5); s.rough=mix(.30,.5,g1); s.wrap=.12; s.trans=y*.05; }
        else if(id==3){ s.alb=vec3(.018)+.02*scuff; s.rough=mix(.42,.7,g1); }
        else if(id==4){ s.alb=fract(sd*7.31)>.55?vec3(.75,.42,.02):vec3(.02); s.rough=.48; }
        else if(id==5){ s.alb=vec3(.05); s.rough=.06; s.metal=.2;
          if(vCol.b>.5){ vec2 q=fract(vO.xy*46.)-.5; s.emit=vec3(1.,.95,.86)*uOn*(9.+34.*smoothstep(.42,.12,length(q))); }
          else if(vO.y>1.7){ s.alb=vec3(.5,.1,.04); s.emit=vec3(1.,.30,.09)*uBlink*18.; } }
        else if(id==6){ s.alb=vec3(.86,.17,.02); s.rough=.8; s.trans=vec3(.5,.09,.01); }
        else if(id==7){ s.alb=vec3(.27,.29,.30); s.rough=.42; }
        else if(id==8||id==10){ s.alb=vec3(.74,.74,.71)*mix(.8,1.,g1); s.rough=.45; }
        else if(id==9){ s.alb=vec3(.022); s.rough=.5; }
        else if(id==11){ s.alb=vec3(.6); s.metal=1.; s.rough=.3; }
        else if(id==12){ s.alb=vec3(.42,.19,.15)*mix(.6,1.1,g2); s.rough=.35; s.trans=vec3(.2,.04,.02); }
        else { s.alb=mix(vec3(.20,.09,.045),vec3(.10,.10,.105),smoothstep(.4,.6,g1)); s.metal=.35; s.rough=mix(.5,.85,g2); }
        s.alb=mix(s.alb,s.alb*.35+vec3(.012,.010,.007),grime*.7); s.rough=mix(s.rough,.85,grime*.5);
        s.N=normalize(s.N+(vec3(gr.x,gr.y,gr.x)-.5)*(id==1?.05:.03));
      `,
    })
    this.mat = mat
    this.body = new Mesh(mergeGeometries(PARTS.map((p, i) => tag(model[p], i))), mat)
    this.ballast = new Mesh(tag(model.ballast, 13), mat)
    for (const m of [this.body, this.ballast]) { m.layers.enable(CASTER); m.frustumCulled = false; this.root.add(m) }
    this.drop = 0

    this.crane(scene)
  }

  /** A travelling gantry over the slot, and the wire the machine hangs on. */
  crane(scene) {
    const g = (this.gantry = new Group()), box = [], q = new Quaternion(), up = new Vector3(0, 1, 0), d = new Vector3()
    const bar = (a, b, w, h = w) => {
      const A = new Vector3(...a), B = new Vector3(...b)
      d.subVectors(B, A); const L = d.length()
      q.setFromUnitVectors(up, d.normalize())
      box.push(new Matrix4().compose(A.add(B).multiplyScalar(0.5), q.clone(), new Vector3(w, L, h)))
    }
    const H = 9.2, X = 5.6
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        bar([sx * X, 0.5, sz * 2.3], [sx * (X - 0.5), H, sz * 0.62], 0.24)
        bar([sx * X, 0, sz * 2.3 - 0.5], [sx * X, 0, sz * 2.3 + 0.5], 0.36, 0.5)
      }
      for (let i = 0; i < 4; i++) {
        const t0 = i / 4, t1 = (i + 1) / 4, z = (t) => 2.3 + (0.62 - 2.3) * t, y = (t) => 0.5 + (H - 0.5) * t, x = (t) => sx * (X - 0.5 * t)
        bar([x(t0), y(t0), z(t0)], [x(t1), y(t1), -z(t1)], 0.1)
        bar([x(t1), y(t1), z(t1)], [x(t1), y(t1), -z(t1)], 0.1)
      }
    }
    for (const z of [-0.62, 0.62]) for (const y of [H, H + 1.1]) bar([-X - 0.9, y, z], [X + 0.9, y, z], 0.2)
    const n = 10
    for (let i = 0; i < n; i++) {
      const x0 = -X - 0.9 + ((2 * X + 1.8) * i) / n, x1 = -X - 0.9 + ((2 * X + 1.8) * (i + 1)) / n
      for (const z of [-0.62, 0.62]) { bar([x0, i % 2 ? H : H + 1.1, z], [x1, i % 2 ? H + 1.1 : H, z], 0.09); bar([x1, H, z], [x1, H + 1.1, z], 0.08) }
      bar([x0, H + 1.1, -0.62], [x1, H + 1.1, 0.62], 0.07)
    }
    bar([-0.8, H + 1.35, 0], [0.8, H + 1.35, 0], 0.5, 1.1)
    const steel = surfaceMaterial({ name: 'crane', surface: 'float n=texture2D(uTexNoise,vP.zy*.35+vP.x*.2).g; vec3 y=vec3(.80,.24,.015); s.alb=mix(y,vec3(.17,.075,.035),smoothstep(.56,.66,n)); s.rough=.5; s.ao=.85;' })
    const im = new InstancedMesh(new BoxGeometry(1, 1, 1), steel, box.length)
    box.forEach((m, i) => im.setMatrixAt(i, m))
    im.frustumCulled = false
    im.layers.enable(CASTER)
    g.add(im)
    const dark = surfaceMaterial({ name: 'wire', surface: 's.alb=vec3(.05); s.metal=.6; s.rough=.4;' })
    const drum = new Mesh(new CylinderGeometry(0.42, 0.42, 1.0, 28).rotateZ(Math.PI / 2).translate(0, H + 0.45, 0), dark)
    this.wire = new Mesh(new CylinderGeometry(0.022, 0.022, 1, 8).translate(0, -0.5, 0), dark)
    this.wire.position.y = H + 0.2
    this.hook = new Mesh(mergeGeometries([new CylinderGeometry(0.1, 0.13, 0.42, 16).translate(0, 0.36, 0), new CylinderGeometry(0.16, 0.16, 0.12, 16).translate(0, 0.12, 0)]), steel)
    for (const m of [drum, this.wire, this.hook]) { m.layers.enable(CASTER); g.add(m) }
    g.position.set(SLOT_X, TOP, 3)
    scene.add(g)
  }

  update(s, cam, dt, t) {
    const L = this.app.rig.lander
    this.root.position.copy(L.pos)
    this.root.quaternion.copy(L.quat)
    this.u.uOn.value = this.app.mood.lampK
    this.u.uBlink.value = (t % 1.9 < 0.07 ? 1 : 0) * (s < 7 || this.app.ascent ? 1 : 0.35) * (1 - this.app.mood.dark)
    this.ballast.position.y = -this.drop
    this.ballast.visible = this.drop < 60

    this.gantry.visible = s < 3.2
    if (this.gantry.visible) {
      // the wire lets go once the sea has the weight
      const rel = smooth(2.28, 2.6, s)
      const top = L.pos.y + 1.95 - TOP
      const y = rel > 0 ? top * (1 - rel) + 6 * rel : top
      this.hook.position.y = Math.max(y, -4.4 + 10 * rel)
      this.wire.scale.y = Math.max(0.1, 9.4 - this.hook.position.y - 0.5)
    }
  }
}
void clamp; void damp; void Euler
