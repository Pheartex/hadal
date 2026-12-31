import { AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, Quaternion, ShaderMaterial, Vector3 } from 'three'
import { LIB, VLIB, surfaceMaterial } from '../render/material.js'
import { CASTER } from '../render/Pipeline.js'
import { env } from '../render/env.js'
import { bump, clamp, smooth } from '../data/timeline.js'

const rand = (n, seed = 3) => { let s = seed; const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = (s = (s * 16807) % 2147483647) / 2147483647; return a }

// ───────────────────────────────────────────────────────────── the shoal, 200–1,000 m
export class Shoal {
  constructor({ scene, app }, model) {
    this.app = app
    const N = 1300, g = new InstancedBufferGeometry().copy(model.fish)
    g.instanceCount = N
    g.setAttribute('aR', new InstancedBufferAttribute(rand(N * 4), 4))
    this.u = { uC: { value: new Vector3() }, uRo: { value: new Vector3() }, uRd: { value: new Vector3(0, 0, -1) }, uK: { value: 0 } }
    this.mesh = new Mesh(g, surfaceMaterial({
      name: 'shoal', side: DoubleSide, uniforms: this.u, defines: { HAS_COLOR: '' },
      vhead: /* glsl */ `attribute vec4 aR; uniform vec3 uC,uRo,uRd; uniform float uK;
        vec3 path(float t){ float a=aR.x*6.2832+t*(.42+.16*aR.y); float R=5.2+aR.y*5.4+1.5*sin(a*2.+aR.z*4.+t*.21);
          vec3 q=vec3(cos(a)*R,(aR.z-.5)*(7.5-3.*aR.y)+1.5*sin(a+t*.17)+.8*sin(a*3.+aR.w*6.),sin(a)*R*.92);
          q+=.35*vec3(sin(t*.9+aR.w*30.),sin(t*.7+aR.x*30.),cos(t*.8+aR.y*30.)); vec3 P=uC+q*mix(2.6,1.,uK);
          vec3 w=P-uRo; vec3 pr=uRo+uRd*dot(w,uRd); vec3 o=P-pr; float d=length(o); P+=o/max(d,.01)*2.6*exp(-d*d*.16); return P; }`,
      vertex: /* glsl */ `float sz=mix(.34,.62,aR.w); vec3 A=path(uTime),B=path(uTime+.06); vec3 F=normalize(B-A); vec3 Rr=normalize(cross(vec3(0,1,0),F)); vec3 U=cross(F,Rr);
        float w=.5-p.z; p.x+=sin(w*5.5-uTime*(9.+aR.y*5.)+aR.x*50.)*.055*w*w*1.6; mat3 O=mat3(Rr,U,F); p=A+O*(p*sz); n=O*n; M=mat4(1.); vCol.g=aR.x;`,
      surface: /* glsl */ `float back=smoothstep(.15,.75,vN.y); if(vCol.b>.9){ s.alb=vec3(.01); s.rough=.1; } else { s.alb=mix(vec3(.80,.84,.86),vec3(.05,.085,.11),back*.95); s.metal=.75*(1.-back); s.rough=.20+.12*vCol.g; }
        if(vCol.b>.3&&vCol.b<.7){ s.alb=vec3(.30,.33,.35); s.metal=0.; } s.wrap=.2;`,
    }))
    this.mesh.frustumCulled = false
    scene.add(this.mesh)
  }

  update(s, cam) {
    const v = (this.mesh.visible = s > 4.7 && s < 7.3)
    if (!v) return
    const L = this.app.rig.lander.pos
    this.u.uC.value.copy(L)
    this.u.uC.value.y += 46 * (1 - smooth(4.7, 5.7, s)) * -1 + 60 * smooth(6.6, 7.3, s)
    this.u.uK.value = smooth(4.9, 5.7, s)
    this.u.uRo.value.copy(cam.position)
    this.u.uRd.value.set(this.app.input.x, this.app.input.y, 0.5).unproject(cam).sub(cam.position).normalize()
  }
}

// ───────────────────────────────────────────────────────────── the siphonophore, 1,000 m
const SPIRAL = /* glsl */ `
uniform vec3 uO; uniform float uSpin;
vec3 stem(float t){ float a=t*6.2832*3.35+uSpin; float r=mix(3.6,24.,pow(t,.86)); float y=2.4*sin(a*.73+uTime*.16)+1.3*sin(a*1.9-uTime*.23+1.)-5.5*(1.-t)+r*.16*sin(a);
  return uO+vec3(cos(a)*r,y,sin(a)*r); }
void frame(float t,out vec3 P,out vec3 T,out vec3 U,out vec3 W){ P=stem(t); T=normalize(stem(t+.0006)-P); W=normalize(cross(T,vec3(0.,1.,0.)));U=cross(W,T); }
// light running along the colony
float pulse(float t,float sd){ float a=pow(.5+.5*sin(t*95.-uTime*3.1),9.),b=pow(.5+.5*sin(t*37.+uTime*1.7+2.),14.); float tw=smoothstep(.2,1.,sin(uTime*(1.4+sd*2.)+sd*60.)); return a*1.1+b*.9+.10+.35*tw*step(.6,sd); }
`
const GLASS_FS = /* glsl */ `
  vec3 lit(vec3 P,vec3 N,vec3 V){ vec3 v=P-uLampPos; float d=length(v); float cone=lampProfile(dot(v/d,uLampDir)); vec3 fv=uFillPos-P;
    return uLampCol*cone/(1.+d*d*uLampP.z)*.17+uFillCol*1.1/(1.+.006*dot(fv,fv))+vec3(.0008,.0022,.004); }`

export class Siphonophore {
  constructor({ scene }) {
    this.u = { ...env, uO: { value: new Vector3(1, -352, -5) }, uSpin: { value: 0 } }
    const blend = { transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, side: DoubleSide }

    // stem
    const S = 2600, sg = new BufferGeometry(), sp = new Float32Array((S + 1) * 6 * 3), si = []
    for (let i = 0; i <= S; i++) for (let k = 0; k < 6; k++) { const o = (i * 6 + k) * 3; sp[o] = i / S; sp[o + 1] = (k / 6) * 6.28318; if (i < S) { const a = i * 6 + k, b = i * 6 + ((k + 1) % 6); si.push(a, b, a + 6, b, b + 6, a + 6) } }
    sg.setAttribute('position', new BufferAttribute(sp, 3)); sg.setIndex(si)
    this.stem = new Mesh(sg, new ShaderMaterial({
      name: 'stem', uniforms: this.u, ...blend,
      vertexShader: `${VLIB}${SPIRAL} varying vec3 vP,vN; varying float vT; void main(){ vec3 P,T,U,W; frame(position.x,P,T,U,W); vN=U*cos(position.y)+W*sin(position.y); P+=vN*.055*(1.+.4*sin(position.x*1400.)); vP=P; vT=position.x; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`,
      fragmentShader: `${LIB}${SPIRAL}${GLASS_FS} varying vec3 vP,vN; varying float vT; void main(){ vec3 V=normalize(cameraPosition-vP); float f=pow(1.-abs(dot(normalize(vN),V)),1.5); vec3 c=lit(vP,vN,V)*vec3(1.,.62,.45)*(.5+f); c+=vec3(.03,.42,1.)*uBio*pulse(vT,.5)*1.6; float d=distance(cameraPosition,vP); gl_FragColor=vec4(c*exp(-uAbs*d),.35); }`,
    }))

    // swimming bells and bracts: small glass leaves in whorls
    const bell = new BufferGeometry(), bp = [], bn = [], bi = [], n = 7, m = 9
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const t = i / (n - 1), a = (j / m) * 6.28318, r = Math.sin(Math.min(1, t * 1.12 + 0.03) * Math.PI * 0.62) * 0.42 * (1 + 0.14 * Math.cos(a * 3)), y = 1 - t * 1.05 + 0.1 * Math.cos(a * 2) * t; bp.push(Math.cos(a) * r, y, Math.sin(a) * r * 0.72); bn.push(Math.cos(a) * 0.8, 0.5 - t * 0.4, Math.sin(a) * 0.8) }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m); bi.push(a, b, a + m, b, b + m, a + m) }
    const B = 7600, bg = new InstancedBufferGeometry()
    bg.setAttribute('position', new BufferAttribute(new Float32Array(bp), 3)); bg.setAttribute('normal', new BufferAttribute(new Float32Array(bn), 3)); bg.setIndex(bi); bg.instanceCount = B
    const br = rand(B * 4, 9)
    for (let i = 0; i < B; i++) br[i * 4] = (i + br[i * 4]) / B
    bg.setAttribute('aR', new InstancedBufferAttribute(br, 4))
    this.bells = new Mesh(bg, new ShaderMaterial({
      name: 'bells', uniforms: this.u, ...blend,
      vertexShader: `${VLIB}${SPIRAL} attribute vec4 aR; varying vec3 vP,vN; varying float vT,vS,vY; void main(){ vec3 P,T,U,W; frame(aR.x,P,T,U,W); float zone=step(.5,fract(aR.x*23.)); float a=aR.y*6.2832; vec3 O=U*cos(a)+W*sin(a);
        float sz=mix(.42,.95,aR.z)*mix(.55,1.,zone); vec3 ax=normalize(O+T*mix(-.7,.5,aR.w)); vec3 rx=normalize(cross(ax,T)),rz=cross(rx,ax); float br=1.+.10*sin(uTime*2.2+aR.x*300.); vec3 p=position; p.xz*=br; vec3 n=normalize(rx*normal.x+ax*normal.y+rz*normal.z);
        P+=O*.05+(rx*p.x+ax*p.y+rz*p.z)*sz; vP=P; vN=n; vT=aR.x; vS=aR.w; vY=position.y; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`,
      fragmentShader: `${LIB}${SPIRAL}${GLASS_FS} varying vec3 vP,vN; varying float vT,vS,vY; void main(){ vec3 V=normalize(cameraPosition-vP); vec3 N=normalize(vN); float f=pow(1.-abs(dot(N,V)),2.2); vec3 l=lit(vP,N,V);
        vec3 c=l*(vec3(.75,.86,.92)*(.05+.85*f)+vec3(1.,.28,.10)*smoothstep(.30,.0,vY)*.50); float p=pulse(vT,vS); c+=mix(vec3(.015,.26,1.),vec3(.05,.85,.95),vS*vS)*uBio*p*(.18+1.3*f+1.4*smoothstep(.35,.0,vY)); float d=distance(cameraPosition,vP);
        float fd=smoothstep(.6,2.5,d); gl_FragColor=vec4(c*exp(-uAbs*d)*fd,(.03+.22*f)*fd*(1.-uBio*.7)); }`,
    }))

    // fishing lines
    const Q = 1500, K = 14, tg = new InstancedBufferGeometry(), tp = [], ti = []
    for (let i = 0; i <= K; i++) { tp.push(-1, i / K, 0, 1, i / K, 0); if (i < K) { const a = i * 2; ti.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) } }
    tg.setAttribute('position', new BufferAttribute(new Float32Array(tp), 3)); tg.setIndex(ti); tg.instanceCount = Q
    const tr = rand(Q * 4, 21)
    for (let i = 0; i < Q; i++) tr[i * 4] = (i + tr[i * 4]) / Q
    tg.setAttribute('aR', new InstancedBufferAttribute(tr, 4))
    this.lines = new Mesh(tg, new ShaderMaterial({
      name: 'lines', uniforms: this.u, ...blend,
      vertexShader: `${VLIB}${SPIRAL} attribute vec4 aR; varying vec3 vP; varying float vT,vS,vY,vW; void main(){ vec3 P0=stem(aR.x); float L=mix(1.2,6.5,aR.y*aR.y); float t=position.y; vec3 P=P0;
        P.y-=t*L; P.x+=sin(t*3.+uTime*.5+aR.z*30.)*.35*t*L*.35; P.z+=cos(t*2.4+uTime*.42+aR.w*30.)*.35*t*L*.35; vec3 V=normalize(cameraPosition-P); vec3 S=normalize(cross(V,vec3(0,1,0))); float d=distance(cameraPosition,P); float w=max(.009,d*.00055); vW=min(1.,.012/w); P+=S*position.x*w; vP=P; vT=aR.x; vS=aR.z; vY=t; gl_Position=projectionMatrix*viewMatrix*vec4(P,1.); }`,
      fragmentShader: `${LIB}${SPIRAL}${GLASS_FS} varying vec3 vP; varying float vT,vS,vY,vW; void main(){ vec3 V=normalize(cameraPosition-vP); vec3 c=lit(vP,V,V)*vec3(.9,.72,.62)*.8; float bead=smoothstep(.72,1.,sin(vY*140.+vS*9.)); c*=.5+1.3*bead; float run=pow(.5+.5*sin(vY*7.-uTime*2.6+vS*40.),10.); c+=vec3(.02,.36,1.)*uBio*(run*1.5+bead*.30)*pulse(vT,vS); float d=distance(cameraPosition,vP); float fd=smoothstep(.5,2.,d)*(1.-.7*vY); gl_FragColor=vec4(c*exp(-uAbs*d)*vW*fd,.10*vW*fd); }`,
    }))
    this.all = [this.stem, this.bells, this.lines]
    for (const m of this.all) { m.frustumCulled = false; m.renderOrder = 30; scene.add(m) }
  }

  update(s, cam, dt) {
    const v = s > 7.2 && s < 9.9
    for (const m of this.all) m.visible = v
    this.u.uSpin.value += dt * 0.022
  }
}

// ───────────────────────────────────────────────────────────── dumbo, snailfish, amphipods
const SWIM = 'float ph=h11(float(gl_InstanceID)+2.)*20.;'
export class Animals {
  constructor({ scene, app }, model) {
    this.app = app
    this.dumbo = new Mesh(model.dumbo, surfaceMaterial({
      name: 'dumbo', side: DoubleSide, defines: { HAS_COLOR: '' }, uniforms: { uF: (this.uF = { value: 0 }) }, vhead: 'uniform float uF;',
      vertex: /* glsl */ `float b=vCol.b; float t=uTime*1.9;
        if(b>.7&&b<.8){ float k=vUv.x; float fl=sin(t-k*1.5); p.y+=fl*k*k*.15; p.z+=(cos(t-k*1.4)*.16+.03)*k*k; p.x*=1.-.12*k*abs(fl); }
        else if(b<.4){ float k=smoothstep(.40,1.,vUv.x); float pu=sin(t*.5-k*1.7); p.xz*=1.+k*(.16*pu-.04); p.y+=k*(.10*pu)-.05*k*k; p.y+=.02*k*sin(vUv.y*50.265+t); }`,
      surface: /* glsl */ `float b=vCol.b; float n=texture2D(uTexNoise,vUv*vec2(1.,2.)).g; if(b>.9){ s.alb=vec3(.008); s.rough=.06; }
        else { s.alb=mix(vec3(.80,.22,.10),vec3(.90,.42,.26),n)*mix(.7,1.,vCol.r); s.trans=vec3(.62,.16,.07)*mix(.4,1.,smoothstep(.4,1.,vUv.x)); s.wrap=.45; s.rough=.34; s.ao=vCol.r;
          float sp=smoothstep(.16,.05,length(fract(vUv*vec2(9.,48.))-.5))*step(.45,vUv.x)*step(b,.3); s.alb=mix(s.alb,vec3(.95,.75,.62),sp*.6); if(b>.2&&b<.3) s.alb*=vec3(.85,.7,.72);
          s.emit=vec3(.05,.45,1.)*uBio*sp*1.4; }`,
    }))
    this.dumbo.scale.setScalar(2.5)
    this.dumbo.frustumCulled = false
    scene.add(this.dumbo)

    this.nSnail = 5
    this.snail = new InstancedMesh(model.snailfish, surfaceMaterial({
      name: 'snailfish', side: DoubleSide, transparent: true, defines: { HAS_COLOR: '' },
      vertex: /* glsl */ `${SWIM} float t=vUv.x; float w=uTime*2.5+ph; p.x+=sin(t*6.-w)*.085*t*t+.012*sin(w*.5); if(vCol.b>.3&&vCol.b<.7&&abs(position.x)>.05){ float k=clamp((abs(position.x)-.09)*7.,0.,1.); p.y+=sin(w*.8+vUv.y*5.-k*2.)*.022*k; }`,
      surface: /* glsl */ `float b=vCol.b,t=vUv.x; float n=texture2D(uTexNoise,vec2(t*1.4,vUv.y)).g;
        if(b>.9){ s.alb=vec3(.006,.006,.010); s.rough=.05; }
        else if(b>.3){ float ray=.5+.5*cos(vUv.y*163.); if(abs(vO.x)<.02) ray=.5+.5*cos(t*260.); s.alb=mix(vec3(.62,.40,.38),vec3(.85,.66,.62),ray); s.trans=vec3(.55,.24,.20); s.wrap=.6; s.rough=.32; alpha=mix(.34,.68,ray)*mix(1.,.55,smoothstep(.5,1.,vUv.x)); }
        else { float belly=smoothstep(.0,-.6,vN.y); s.alb=mix(vec3(.78,.52,.48),vec3(.88,.70,.66),n); s.alb=mix(s.alb,vec3(.52,.17,.15),smoothstep(.10,.20,t)*smoothstep(.40,.26,t)*belly*.65); s.alb=mix(s.alb,vec3(.74,.36,.33),smoothstep(.0,.03,t)*smoothstep(.12,.05,t)*.4);
          s.trans=vec3(.60,.22,.17)*(.5+t); s.wrap=.5; s.rough=.25; s.ao=mix(.55,1.,vCol.r); alpha=mix(1.,.72,smoothstep(.5,1.,t)); }`,
    }), this.nSnail)
    this.nAmph = 46
    this.amph = new InstancedMesh(model.amphipod, surfaceMaterial({
      name: 'amphipod', side: DoubleSide, defines: { HAS_COLOR: '' },
      vertex: `${SWIM} if(vCol.b>.3&&vCol.b<.7) p.z+=sin(uTime*13.+ph+position.z*20.)*.030*smoothstep(-.05,-.25,position.y);`,
      surface: 'float b=vCol.b; if(b>.9){ s.alb=vec3(.35,.05,.02); s.rough=.15; } else { s.alb=mix(vec3(.78,.62,.50),vec3(.86,.50,.36),.5+.5*sin(vCol.g*16.)); s.trans=vec3(.45,.20,.11); s.wrap=.4; s.rough=.26; s.ao=vCol.r; }',
    }), this.nAmph)
    for (const m of [this.snail, this.amph]) { m.frustumCulled = false; m.layers.enable(CASTER); scene.add(m) }
    this._m = new Matrix4(); this._q = new Quaternion(); this._p = new Vector3(); this._n = new Vector3(); this._s = new Vector3(); this._z = new Vector3(0, 0, 1); this._l = new Matrix4()
  }

  place(im, i, p, next, sc) {
    this._l.lookAt(next, p, this._s.set(0, 1, 0))
    this._q.setFromRotationMatrix(this._l)
    im.setMatrixAt(i, this._m.compose(p, this._q, this._s.setScalar(sc)))
  }

  update(s, cam, dt, t) {
    const L = this.app.rig.lander, bait = this._b ??= new Vector3()
    bait.set(0, -1.55, 2.3).applyQuaternion(L.quat).add(L.pos)

    const d = this.dumbo
    if ((d.visible = s > 6.5 && s < 8.3)) {
      const k = smooth(7.35, 8.3, s), e = 1 - smooth(6.5, 6.9, s)
      d.position.set(L.pos.x - 2.45 - k * 6 + 0.5 * Math.sin(t * 0.3) - e * 2, L.pos.y + 1.0 + 0.3 * Math.sin(t * 0.95) + k * 9 + e * 4, L.pos.z + 1.6 + 0.4 * Math.cos(t * 0.24))
      d.rotation.set(0.16 + 0.06 * Math.sin(t * 0.7), 0.55 + 0.25 * Math.sin(t * 0.21), 0.12 * Math.sin(t * 0.33))
    }

    // the last fish: they stay above 8,400 m
    const here = bump(s, 18.55, 19.0, 19.75, 20.25)
    if ((this.snail.visible = s > 18.4 && s < 20.4)) {
      const f = (i, tt, o) => {
        const sd = i * 2.4, a = tt * (0.16 + 0.03 * i) * (i % 2 ? -1 : 1) + sd, r = [0.95, 1.7, 2.5, 3.6, 4.6][i]
        return o.set(bait.x + Math.cos(a) * r, bait.y + [0.28, 0.75, -0.1, 1.6, 2.7][i] + 0.22 * Math.sin(tt * 0.5 + sd), bait.z + Math.sin(a) * r * 0.75).addScaledVector(this._z, 0)
      }
      for (let i = 0; i < this.nSnail; i++) {
        f(i, t, this._p); f(i, t + 0.25, this._n)
        const lift = (1 - here) * (s < 19.4 ? -7 : 9)
        this._p.y += lift; this._n.y += lift
        this.place(this.snail, i, this._p, this._n, [1.25, 1.05, 1.15, 0.95, 1.1][i])
      }
      this.snail.instanceMatrix.needsUpdate = true
    }
    if ((this.amph.visible = s > 17.5)) {
      const f = (i, tt, o) => {
        const h = Math.sin(i * 91.7) * 0.5 + 0.5, h2 = Math.sin(i * 47.3) * 0.5 + 0.5, a = tt * (0.5 + h * 0.9) * (i % 3 ? 1 : -1) + i * 1.7, r = 0.22 + h2 * h2 * 2.6
        return o.set(bait.x + Math.cos(a) * r, bait.y + 0.1 + (h - 0.3) * r * 0.9 + 0.12 * Math.sin(tt * 2.1 + i), bait.z + Math.sin(a * 1.1) * r)
      }
      for (let i = 0; i < this.nAmph; i++) {
        f(i, t, this._p); f(i, t + 0.08, this._n)
        this.place(this.amph, i, this._p, this._n, 0.13 + 0.13 * (Math.sin(i * 12.3) * 0.5 + 0.5))
      }
      this.amph.instanceMatrix.needsUpdate = true
    }
  }
}
void clamp
