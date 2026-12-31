import { BufferAttribute, BufferGeometry, DataTexture, DataUtils, DynamicDrawUsage, FloatType, HalfFloatType, InstancedMesh, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, Points, Quaternion, RGBAFormat, RedFormat, Scene, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget } from 'three'
import { VLIB, surfaceMaterial } from '../render/material.js'
import { CASTER } from '../render/Pipeline.js'
import { NOISE } from '../render/glsl.js'
import { env } from '../render/env.js'
import { BED, floorY } from './Trench.js'
import { bakeShells, radiolarian } from './shells.js'
import { clamp, damp, smooth } from '../data/timeline.js'

const FL = { x0: -2, z0: -120, w: 34, n: 128 } // the patch of seabed the grains can lie on
const pack = (r, g, b) => Math.round(clamp(r) * 255) * 65536 + Math.round(clamp(g) * 255) * 256 + Math.round(clamp(b) * 255)
const KIND = { cup: 0, shell: 1, snailfish: 2, dumbo: 3, text: 4 }

/** where a grain belongs in the present shape, and which way that surface faces: the bodies swim, flap and breathe */
const SHAPE = /* glsl */ `
  uniform vec4 uAnim; uniform float uSpin,uSc; // kind now, kind before, change 0..1, how much it swirls on the way
  void alive(float kind,inout vec3 p,inout vec3 n){
    if(kind>1.5&&kind<2.5){ float k=smoothstep(2.2,-4.6,p.z); float w=p.z*.92+uTime*2.1; p.x+=k*k*1.15*sin(w); p.y+=.10*sin(uTime*.9); n.z-=n.x*k*k*1.05*cos(w); }
    else if(kind>2.5&&kind<3.5){ float b=sin(uTime*1.7+p.y*.55); float skirt=smoothstep(.6,-2.6,p.y); p.xz*=1.+.13*skirt*b; float ear=smoothstep(1.25,2.7,abs(p.x))*smoothstep(-.4,.7,p.y); p.y+=ear*.75*sin(uTime*2.6-abs(p.x)*.8); p.y+=.16*sin(uTime*1.7+1.); }
    else if(kind>.5&&kind<1.5){ p*=1.+.022*sin(uTime*1.1); }
  }
  vec3 turn(vec3 p){ float c=cos(uSpin),s=sin(uSpin); return vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z); }
  // the change runs down the body from the top, a little ragged
  float turnOf(vec4 T,float sd){ return clamp(uAnim.z*1.7-.42*(1.-clamp(T.y*.17+.5,0.,1.))-.28*fract(sd*7.13),0.,1.); }
`

/**
 * The bottom of the page. The silt here is shells, and it takes the shape of whatever it is told.
 * Each grain is solid: lit by the machine's lamp, shadowed by its neighbours, throwing a shadow of its own.
 * Push it and it does what animals do down here when they are touched: it flashes.
 */
export class Silt {
  constructor({ scene, app }, models, size = 236) {
    this.app = app
    this.n = size
    this.center = new Vector3(16.6, BED + 3.9, -102.5)
    this.rad = radiolarian()
    this.shapes = {
      cup: this.sampleCup(),
      shell: this.sampleBars(this.rad.bars, 3.05),
      snailfish: this.sampleMesh([models.animals.snailfish], 8.4, (p) => [0, p[1] * 0.2, p[2]], (b, sd, n) => (b > 0.8 ? [0.01, 0.01, 0.015] : b > 0.3 ? [0.62, 0.50, 0.52] : [0.74 - 0.06 * sd, 0.56 + 0.05 * n[1], 0.55 + 0.05 * n[1]])),
      dumbo: this.sampleMesh([models.animals.dumbo], 6.3, (p) => [0, p[1], 0], (b, sd) => (b > 0.8 ? [0.01, 0.01, 0.015] : b > 0.3 ? [0.70, 0.40, 0.26] : [0.72, 0.36 + 0.1 * sd, 0.20 + 0.08 * sd])),
    }
    this.order = ['cup', 'shell', 'snailfish', 'dumbo']
    this.text = ''
    const mk = () => new WebGLRenderTarget(size, size, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, generateMipmaps: false })
    this.a = [mk(), mk()]; this.v = [mk(), mk()]; this.i = 0
    const N = size * size, seed = new Float32Array(N * 4)
    for (let k = 0; k < N; k++) { const r = 0.6 + Math.sqrt(Math.random()) * 9.6, a = Math.random() * 6.283; seed.set([Math.cos(a) * r, -3.8, Math.sin(a) * r * 0.8, Math.random()], k * 4) }
    this.seed = this.tex(seed)
    this.current = this.prev = 'cup'
    this.sc = new Scene(); this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.q = new Mesh(new PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.sc.add(this.q)

    const fh = new Uint16Array(FL.n * FL.n)
    for (let j = 0; j < FL.n; j++) for (let i = 0; i < FL.n; i++) fh[j * FL.n + i] = DataUtils.toHalfFloat(floorY(FL.x0 + ((i + 0.5) / FL.n) * FL.w, FL.z0 + ((j + 0.5) / FL.n) * FL.w) - BED)
    this.floor = new DataTexture(fh, FL.n, FL.n, RedFormat, HalfFloatType); this.floor.minFilter = this.floor.magFilter = LinearFilter; this.floor.needsUpdate = true

    const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }'
    this.copy = new ShaderMaterial({ vertexShader: VS, fragmentShader: 'uniform sampler2D t; uniform float z; varying vec2 vUv; void main(){ gl_FragColor=texture2D(t,vUv)*z; }', uniforms: { t: { value: null }, z: { value: 1 } }, depthTest: false, blending: NoBlending })
    this.waves = [0, 1, 2, 3, 4].map(() => new Vector4(0, 0, 0, -100)); this.wi = 0; this.lastWave = -100
    const T = (this.T = { tT: { value: this.shapes.cup.p }, tT0: { value: this.shapes.cup.p }, tN: { value: this.shapes.cup.n }, tN0: { value: this.shapes.cup.n }, uAnim: { value: new Vector4(0, 0, 1, 0) }, uSpin: { value: 0 }, uSc: { value: 1 }, uTime: env.uTime })
    this.U = { ...T, tP: { value: null }, tV: { value: null }, tS: { value: this.seed }, tF: { value: this.floor }, uDt: { value: 0.016 }, uK: { value: 0 }, uC: { value: this.center }, uRo: { value: new Vector3() }, uRd: { value: new Vector3() }, uMv: { value: new Vector3() }, uUp: { value: 0 }, uPuff: { value: 0 }, uFoot: { value: new Vector3() }, uHand: { value: 0 }, uWave: { value: this.waves } }
    const FLOOR = `uniform sampler2D tF; uniform vec3 uC; float floorAt(vec3 p){ return texture2D(tF,(p.xz+uC.xz-vec2(${FL.x0}.,${FL.z0}.))/${FL.w}.).r+${BED.toFixed(3)}-uC.y; }`
    this.velM = new ShaderMaterial({
      vertexShader: VS, uniforms: this.U, depthTest: false, blending: NoBlending,
      fragmentShader: /* glsl */ `${NOISE} uniform float uTime; ${SHAPE} ${FLOOR}
        uniform sampler2D tP,tV,tT,tT0,tN,tN0,tS; uniform float uDt,uK,uUp,uPuff,uHand; uniform vec3 uRo,uRd,uMv,uFoot; uniform vec4 uWave[5]; varying vec2 vUv;
        vec3 fl(vec3 p){ return vec3(sin(p.y*1.7+uTime*.31)+cos(p.z*1.3-uTime*.22),sin(p.z*1.9+uTime*.27)+cos(p.x*1.4+uTime*.19),sin(p.x*1.6-uTime*.24)+cos(p.y*1.5+uTime*.33)); }
        void main(){ vec4 P=texture2D(tP,vUv); vec3 p=P.xyz; vec4 V=texture2D(tV,vUv); vec3 v=V.xyz; float sd=P.w,glow=V.w; vec4 S=texture2D(tS,vUv);
          vec4 T1=texture2D(tT,vUv),T0=texture2D(tT0,vUv); float ch=turnOf(T0,sd); vec4 T=ch>.5?T1:T0; float kind=ch>.5?uAnim.x:uAnim.y; vec3 n=vec3(0.);
          vec3 t=T.xyz; alive(kind,t,n); t=turn(t*uSc);
          float gy=floorAt(S.xyz)+.02;
          float rest=step(.925,sd); // some of it never gets up
          // and some of it keeps falling off, and climbing back
          float loose=step(.80,sd)*(1.-rest); if(loose>.5){ float ph=fract(uTime*.052+sd*57.); float dn=smoothstep(.10,.46,ph),up=smoothstep(.66,1.,ph); vec3 b=t; b.xz*=1.+.55*dn; b.y=mix(t.y,gy,dn*dn); float w=(1.-up)*2.4; vec3 b2=vec3(b.x*cos(w)-b.z*sin(w),mix(gy,t.y,up*up),b.x*sin(w)+b.z*cos(w)); b2.xz*=mix(1.,1.15,sin(up*3.14159)); t=ph<.66?b:b2; }
          float k=clamp(uK*1.5-.5*fract(sd*7.),0.,1.)*(1.-rest); k=k*k*(3.-2.*k);
          vec3 g=mix(vec3(S.x,gy,S.z),t,smoothstep(.12,1.,k)); vec3 d=g-p; vec3 a=d*mix(2.2,loose>.5?9.:19.,k)*(1.-uUp);
          // on the way up it winds itself into a rope
          float wind=k*(1.-k)*4.; a+=(vec3(-p.z,0.,p.x)*1.9-vec3(p.x,0.,p.z)*1.1)*wind*(1.-uUp);
          float turning=(1.-abs(ch*2.-1.))*uAnim.w; a+=vec3(-p.z,1.2,p.x)*turning*4.2*k;
          a+=fl(p*.8+sd*3.)*mix(.10,.42,max(loose,wind))*(1.-rest)*(1.+2.*uUp);
          // the hand opens it: a push off the ray, a swirl round it
          vec3 w=p-uRo; vec3 q=uRo+uRd*dot(w,uRd); vec3 o=p-q; float r=length(o)+1e-4; float f=exp(-r*r*.95)*uHand; float sp=length(uMv);
          a+=o/r*f*(17.+sp*34.); a+=cross(uRd,o/r)*f*(6.+sp*12.); a+=uMv*f*42.; a-=uRd*f*3.;
          a+=vec3((h11(sd*91.)-.5)*2.,.8+h11(sd*37.),(h11(sd*53.)-.5)*2.)*uPuff*exp(-dot(p-uFoot,p-uFoot)*.05)*16.;
          a.y+=uUp*(10.+26.*fract(sd*13.))*(1.-rest); a.xz-=p.xz*uUp*(1.4+1.6*fract(sd*5.))*(1.-rest);
          v+=a*uDt; v*=exp(-uDt*mix(2.8,5.2,k)*(1.-.75*uUp)); float m=length(v); if(m>28.) v*=28./m;
          // burglar alarm: a touch sends a ring of light through everything it reaches
          float hit=f*smoothstep(.02,.35,sp)*1.1; for(int i=0;i<5;i++){ float age=uTime-uWave[i].w; if(age<0.||age>3.2) continue; float z=(distance(p,uWave[i].xyz)-age*3.4)/.34; hit=max(hit,exp(-z*z)*exp(-age*.85)*(.35+.65*fract(sd*23.7))); }
          hit=max(hit,uUp*(1.-rest)*.7*step(.35,fract(sd*41.)));
          glow=max(glow*exp(-uDt*(1.1+1.9*fract(sd*17.))),hit); gl_FragColor=vec4(v,glow); }`,
    })
    this.posM = new ShaderMaterial({
      vertexShader: VS, uniforms: this.U, depthTest: false, blending: NoBlending,
      fragmentShader: `${FLOOR} uniform sampler2D tP,tV; uniform float uDt; varying vec2 vUv; void main(){ vec4 P=texture2D(tP,vUv); P.xyz+=texture2D(tV,vUv).xyz*uDt; P.y=clamp(P.y,floorAt(P.xyz)-.02+.05*fract(P.w*9.),60.); gl_FragColor=P; }`,
    })

    const g = new BufferGeometry(), uv = new Float32Array(N * 3)
    for (let k = 0; k < N; k++) { uv[k * 3] = ((k % size) + 0.5) / size; uv[k * 3 + 1] = (Math.floor(k / size) + 0.5) / size }
    g.setAttribute('position', new BufferAttribute(uv, 3))
    this.ru = { ...env, ...T, tP: { value: null }, tV: { value: null }, tA: { value: bakeShells(app.renderer) }, uC: { value: this.center }, uPx: { value: 800 }, uShow: { value: 0 }, uUp: this.U.uUp, uK: this.U.uK, uFine: { value: 1 }, uLive: { value: 1 }, uHandL: { value: new Vector4() } }
    const GRAIN = /* glsl */ `uniform sampler2D tP; uniform vec3 uC; uniform float uShow,uFine,uK;
      float grain(float sd){ float h=fract(sd*31.7),b=fract(sd*177.3); float s=mix(.066,.128,h*h); s=mix(s,mix(.17,.40,h*h),step(.980,b)); float rest=step(.925,sd); return s*mix(uFine,1.,rest)*mix(1.,uSc,.7)*uShow; }`
    this.points = new Points(g, new ShaderMaterial({
      name: 'silt', uniforms: this.ru, alphaToCoverage: true,
      vertexShader: /* glsl */ `${VLIB} ${SHAPE} ${GRAIN} uniform sampler2D tV,tT,tT0,tN,tN0; uniform float uPx,uUp,uLive; uniform vec4 uHandL;
        varying vec2 vCell,vRot; varying vec3 vL,vLc,vM,vF,vFc,vE,vAlb; varying vec4 vX;
        vec3 unpack(float c){ return vec3(floor(c/65536.),floor(mod(c,65536.)/256.),mod(c,256.))/255.; }
        void main(){ vec4 p=texture2D(tP,position.xy); vec4 V=texture2D(tV,position.xy); vec3 P=uC+p.xyz; float sd=p.w; float glow=V.w;
          vec4 T1=texture2D(tT,position.xy),T0=texture2D(tT0,position.xy); float ch=turnOf(T0,sd); bool now=ch>.5; vec4 T=now?T1:T0; vec4 M=now?texture2D(tN,position.xy):texture2D(tN0,position.xy); float kind=now?uAnim.x:uAnim.y;
          vec3 t=T.xyz,n=M.xyz; alive(kind,t,n); n=normalize(turn(n)); t=turn(t*uSc); float rest=step(.80,sd);
          float home=smoothstep(1.5,.25,distance(t,p.xyz))*(1.-rest); n=normalize(mix(vec3(0.,.55,0.)+(vec3(h11(sd*71.),h11(sd*33.),h11(sd*19.))-.5)*1.6,n,home));
          // what it is made of
          float c=fract(sd*613.1); vec3 alb=vec3(.70,.655,.57); float gls=.25;
          if(c<.26){ alb=vec3(.34,.41,.43); gls=1.; } else if(c<.38){ alb=vec3(.075,.075,.085); gls=.55; } else if(c<.40){ alb=vec3(.34,.15,.06); } alb*=(.72+.55*fract(sd*97.))*mix(1.,.55,rest);
          vec3 ink=unpack(M.w); float has=step(.5,M.w); alb=mix(alb,ink*ink*(.62+.7*fract(sd*97.)),has*home*.94);
          float core=step(.9,T.w)*home;
          // light: the machine's lamp through the crowd, the fill, the water
          vec3 l=uLampPos-P; float d=length(l); l/=d; float cone=lampProfile(dot(-l,uLampDir)); float sh=0.; vec3 e1=normalize(cross(l,vec3(0.,1.,.01))),e2=cross(l,e1);
          for(int i=0;i<5;i++){ float a=float(i)*2.4+sd*40.; sh+=shadowTap(P+l*(.17+.05*float(i))+(e1*cos(a)+e2*sin(a))*.055*sqrt(float(i))); } sh*=.2;
          vec4 mv=viewMatrix*vec4(P,1.); float z=-mv.z; vec3 tr=exp(-uAbs*z);
          float occ=mix(1.,.42,clamp(T.w*home,0.,1.));
          vLc=uLampCol*cone*sh*occ/(1.+d*d*uLampP.z)*exp(-uAbs*d*uLampP.w)*tr*.66;
          vec3 f=uFillPos-P; vFc=(uFillCol*.34/(1.+.012*dot(f,f))+uRimCol*.5+uFogMid*1.2)*occ*tr;
          vL=mat3(viewMatrix)*l; vF=mat3(viewMatrix)*normalize(f); vM=mat3(viewMatrix)*n;
          // living light
          float beat=pow(.5+.5*sin(uTime*1.35-length(T.xyz)*.9),3.); vec3 lo=vec3(.010,.17,.95),hi=vec3(.12,.85,1.);
          vec3 e=mix(lo,hi,glow*glow)*glow*glow*3.4*(.35+.65*fract(sd*5.7)); e+=lo*core*uLive*uK*(1.1+3.6*beat)*step(.35,fract(sd*11.3)); e+=mix(vec3(1.,.42,.10),hi,.35)*uUp*.5*step(.7,fract(sd*41.));
          vec3 hd=uHandL.xyz-P; float hl=uHandL.w/(1.+dot(hd,hd)*1.7); vFc+=lo*hl*2.6*tr; vE=e*tr; vAlb=alb;
          vec4 far=vec4(0.); vX=vec4(gls,inscatter(normalize(P-cameraPosition))*(1.-exp(-uFogDen*z))+far.xyz);
          float kk=fract(sd*271.9),ty=kk<.36?0.:kk<.56?1.:kk<.70?2.:3.; vCell=vec2(floor(fract(sd*829.3)*4.),ty); if(has*home>.5&&uFine<.8) vCell.y=3.;
          float a=sd*431.+dot(V.xyz,vec3(.7,.4,.5))*.12+uTime*.10*(fract(sd*3.3)-.5)*(1.-rest); vRot=vec2(cos(a),sin(a));
          gl_Position=projectionMatrix*mv; gl_PointSize=max(grain(sd)*1.12*uPx/max(z,.1),1.6); if(uShow<.01||z<.6) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: /* glsl */ `uniform sampler2D tA; varying vec2 vCell,vRot; varying vec3 vL,vLc,vM,vF,vFc,vE,vAlb; varying vec4 vX;
        void main(){ vec2 q=gl_PointCoord*2.-1.; q.y=-q.y; vec2 r=vec2(vRot.x*q.x-vRot.y*q.y,vRot.y*q.x+vRot.x*q.y); if(max(abs(r.x),abs(r.y))>.99) discard;
          vec4 a=texture2D(tA,(vCell+r*.5+.5)*.25); float al=smoothstep(.28,.62,a.a); if(al<.04) discard;
          vec2 m=a.xy*2.-1.; vec3 N=vec3(vRot.x*m.x+vRot.y*m.y,-vRot.y*m.x+vRot.x*m.y,0.); N.z=sqrt(max(1.-dot(N.xy,N.xy),.02));
          vec3 G=normalize(N+normalize(vM)*1.05); float ao=a.z*a.z;
          float nl=dot(G,vL); float df=max(nl*.94+.06,0.); df*=mix(.55,1.,df); vec3 H=normalize(vL+vec3(0.,0.,1.)); float sp=pow(max(dot(normalize(N+vM*.35),H),0.),mix(12.,46.,vX.x))*mix(.05,.42,vX.x);
          float back=pow(max(-vL.z*.5+.5,0.),2.)*(1.-abs(N.z))*vX.x*.6;
          vec3 c=vLc*(vAlb*df*ao+sp*step(0.,dot(N,vL))*ao+back*vAlb); c+=vFc*vAlb*(.30+.70*max(dot(G,vF),0.))*ao+vFc*pow(1.-N.z,3.)*.25*vX.x;
          c+=vE*(.45+.75*N.z)*mix(.6,1.,ao); gl_FragColor=vec4(c+vX.yzw,al); }`,
    }))
    this.points.frustumCulled = false
    scene.add(this.points)

    // the same crowd, seen from the lamp
    this.shade = new Scene()
    this.su = { tP: this.ru.tP, uC: this.ru.uC, uShow: this.ru.uShow, uFine: this.ru.uFine, uSc: this.ru.uSc, uK: this.ru.uK, uLp: env.uLampPos }
    const sp = new Points(g, new ShaderMaterial({ uniforms: this.su, blending: NoBlending,
      vertexShader: `uniform float uSc; ${GRAIN} varying vec3 vP; void main(){ vec4 p=texture2D(tP,position.xy); vP=uC+p.xyz; vec4 mv=viewMatrix*vec4(vP,1.); gl_Position=projectionMatrix*mv; gl_PointSize=max(grain(p.w)*.92*projectionMatrix[1][1]*1024./max(-mv.z,.1),1.); if(uShow<.01) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: 'uniform vec3 uLp; varying vec3 vP; void main(){ vec2 q=gl_PointCoord*2.-1.; if(dot(q,q)>1.) discard; gl_FragColor=vec4(distance(vP,uLp),0.,0.,1.); }' }))
    sp.frustumCulled = false; this.shade.add(sp); this.shade.visible = false
    app.pipe.casters.push(this.shade)

    this.drifters(scene)
    this.ready = false
    this.hold = 0
    this._r = new Vector3(); this._m = new Vector3(); this._l = new Vector3()
  }

  /** a few of the shells have not landed yet. They hang between the lens and the figure and give the dark a size. */
  drifters(scene) {
    const spec = [[11.9, 5.9, -96.4, 0.62], [21.3, 6.3, -98.4, 0.30], [19.4, 0.9, -97.2, 0.26], [9.3, 7.9, -104, 0.34], [23.9, 3.0, -103.5, 0.40], [13.4, 8.6, -108, 0.44], [25.4, 8.4, -110, 0.95], [5.4, 5.4, -109, 0.50], [13.1, 1.0, -97.8, 0.17], [9.9, 3.1, -100.6, 0.13], [16.9, 5.6, -91.6, 0.07], [21.0, 3.9, -95.0, 0.09]]
    const mat = surfaceMaterial({ name: 'shells', uniforms: { uLit: (this.uLit = { value: new Vector4() }) }, head: 'uniform vec4 uLit;', surface: 'float rm=pow(1.-abs(dot(Ng,normalize(cameraPosition-P))),2.); s.alb=mix(vec3(.50,.55,.55),vec3(.70,.74,.72),rm); s.rough=.16; s.trans=vec3(.20,.27,.29); s.wrap=.25; vec3 h_=uLit.xyz-P; s.emit=vec3(.02,.30,1.)*uLit.w*(.10+.5*rm)/(1.+dot(h_,h_)*.7); s.ao=mix(.45,1.,smoothstep(.2,.62,length(vO)));' })
    this.group = new InstancedMesh(this.rad.geometry, mat, spec.length)
    this.group.instanceMatrix.setUsage(DynamicDrawUsage); this.group.frustumCulled = false; this.group.layers.enable(CASTER); this.group.visible = false
    this.d = spec.map(([x, y, z, r], i) => ({ home: new Vector3(x, BED + y, z), p: new Vector3(x, BED + y, z), v: new Vector3(), r, q: new Quaternion().setFromAxisAngle(new Vector3(Math.sin(i), 1, Math.cos(i * 2)).normalize(), i * 1.7), ax: new Vector3(Math.sin(i * 3.1), 0.8, Math.cos(i * 1.3)).normalize(), w: 0.10 + 0.13 * ((i * 7) % 5) / 5 }))
    scene.add(this.group)
  }

  drift(dt, t) {
    const M = (this._M ??= new Matrix4()), q = (this._q ??= new Quaternion()), s = (this._s ??= new Vector3()), o = (this._o ??= new Vector3()), U = this.U, tall = this.U.uSc.value < 1
    this.d.forEach((b, i) => {
      o.copy(b.home).sub(b.p).multiplyScalar(0.55)
      o.x += 0.10 * Math.sin(t * 0.21 + i * 2.1); o.y += 0.12 * Math.sin(t * 0.17 + i * 1.3); o.z += 0.08 * Math.cos(t * 0.19 + i)
      // the bow wave of the hand
      const w = s.copy(b.p).sub(this.center).sub(U.uRo.value), along = w.dot(U.uRd.value); w.addScaledVector(U.uRd.value, -along); const r = w.length() + 1e-3
      const f = Math.exp(-r * r * 0.8) * U.uHand.value; o.addScaledVector(w, (f * 5) / r).addScaledVector(U.uMv.value, f * 14)
      b.v.addScaledVector(o, dt).multiplyScalar(Math.exp(-dt * 0.9)); b.p.addScaledVector(b.v, dt)
      b.q.premultiply(q.setFromAxisAngle(b.ax, dt * (b.w + b.v.length() * 0.7)))
      M.compose(b.p, b.q, s.setScalar(b.r * (tall ? 0.7 : 1) * this.ru.uShow.value)); this.group.setMatrixAt(i, M)
    })
    this.group.instanceMatrix.needsUpdate = true
  }

  tex(d) { const t = new DataTexture(d, this.n, this.n, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; return t }

  /** {p: xyz + depth inside the body, n: normal + packed colour}, in random order so that a change of shape crosses the whole form */
  pair(p, n) {
    const N = p.length / 4
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); for (const o of [p, n]) for (let k = 0; k < 4; k++) { const t = o[i * 4 + k]; o[i * 4 + k] = o[j * 4 + k]; o[j * 4 + k] = t } }
    return { p: this.tex(p), n: this.tex(n) }
  }

  /** most grains make the skin, some thicken it, some fill the middle, where the light is */
  sink(o, i, axis, thin = false) {
    const u = Math.random()
    if (thin || u < 0.70) { o[i * 4 + 3] = 0; return }
    const c = axis([o[i * 4], o[i * 4 + 1], o[i * 4 + 2]]), k = u < 0.86 ? 0.05 + 0.13 * Math.random() : 0.35 + 0.55 * Math.random()
    for (let a = 0; a < 3; a++) o[i * 4 + a] += (c[a] - o[i * 4 + a]) * k
    o[i * 4 + 3] = u < 0.86 ? 0.3 + k * 2 : 1
  }

  sampleMesh(gs, size, axis, paint) {
    const tr = []; let tot = 0
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
    for (const g of gs) {
      const p = g.attributes.position.array, ix = g.index.array
      for (let i = 0; i < p.length; i++) { const k = i % 3; lo[k] = Math.min(lo[k], p[i]); hi[k] = Math.max(hi[k], p[i]) }
      for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2]; tot += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); tr.push([g, a, b, c, tot]) }
    }
    const N = this.n * this.n, o = new Float32Array(N * 4), m = new Float32Array(N * 4), sc = size / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), mid = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2)
    for (let i = 0, j = 0; i < N; i++) {
      const w = ((i + Math.random()) / N) * tot
      while (j < tr.length - 1 && tr[j][4] < w) j++
      const [g, a, b, c] = tr[j], p = g.attributes.position.array, n = g.attributes.normal.array, col = g.attributes.color; let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v }
      const nn = []
      for (let k = 0; k < 3; k++) { o[i * 4 + k] = (p[a + k] * (1 - u - v) + p[b + k] * u + p[c + k] * v - mid[k]) * sc; m[i * 4 + k] = nn[k] = n[a + k] * (1 - u - v) + n[b + k] * u + n[c + k] * v }
      const tissue = col ? col.getZ(a / 3) : 0
      m[i * 4 + 3] = pack(...paint(tissue, Math.random(), nn).map((x) => Math.sqrt(x)))
      this.sink(o, i, axis, tissue > 0.3)
    }
    return this.pair(o, m)
  }

  /** one of the grains, forty thousand times larger, made of the others */
  sampleBars(bars, sc) {
    let tot = 0
    const cum = bars.map(([a, b, r0, r1]) => (tot += a.distanceTo(b) * (0.03 + r0 + r1))), N = this.n * this.n, o = new Float32Array(N * 4), m = new Float32Array(N * 4), d = new Vector3(), u = new Vector3(), v = new Vector3()
    for (let i = 0, j = 0; i < N; i++) {
      const w = ((i + Math.random()) / N) * tot
      while (j < bars.length - 1 && cum[j] < w) j++
      const [a, b, r0, r1] = bars[j], h = Math.random(), t = Math.random() * 6.28318
      d.copy(b).sub(a).normalize(); u.set(0, 1, 0).cross(d); if (u.lengthSq() < 0.01) u.set(1, 0, 0).cross(d); u.normalize(); v.copy(d).cross(u)
      u.multiplyScalar(Math.cos(t)).addScaledVector(v, Math.sin(t)); const r = (r0 + (r1 - r0) * h) * 1.35
      const inner = a.length() < 0.4 && b.length() < 0.4
      for (let k = 0; k < 3; k++) { o[i * 4 + k] = (a.getComponent(k) + (b.getComponent(k) - a.getComponent(k)) * h + u.getComponent(k) * r) * sc; m[i * 4 + k] = u.getComponent(k) }
      o[i * 4 + 3] = inner ? 1 : 0
    }
    return this.pair(o, m)
  }

  /** the visitor's own cup, drawing and all */
  sampleCup(canvas) {
    const N = this.n * this.n, o = new Float32Array(N * 4), m = new Float32Array(N * 4), H = 5.4, R0 = 1.62, R1 = 2.32; let px, W, HH
    if (canvas) { W = 512; HH = 214; const c = document.createElement('canvas'); c.width = W; c.height = HH; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(canvas, 0, 0, W, HH); px = g.getImageData(0, 0, W, HH).data }
    const slope = (R1 - R0) / H, nl = Math.hypot(1, slope)
    for (let i = 0; i < N; i++) {
      const part = Math.random(), u = Math.random(), a = u * 6.28318, t = Math.random(), sa = Math.sin(a), ca = Math.cos(a)
      let r = R0 + (R1 - R0) * t, y = H * (t - 0.5), n = [sa / nl, -slope / nl, ca / nl], w = 0, ink = 0
      if (part < 0.62) { // outside
        if (px) { const k = (Math.min(HH - 1, Math.floor((1 - t) * HH)) * W + Math.floor(u * W)) * 4; if (px[k + 3] > 90) ink = pack(px[k] / 255 + 0.02, px[k + 1] / 255 + 0.02, px[k + 2] / 255 + 0.02) }
        r -= Math.random() < 0.2 ? 0.1 * Math.random() : 0
      } else if (part < 0.72) { const q = Math.random() * 6.28318; r = R1 + 0.06 + Math.cos(q) * 0.15; y = H / 2 + 0.08 + Math.sin(q) * 0.15; n = [sa * Math.cos(q), Math.sin(q), ca * Math.cos(q)] }
      else if (part < 0.86) { r -= 0.17; n = n.map((x) => -x); w = 0.5 }
      else if (part < 0.90) { r = R0 * Math.sqrt(Math.random()); y = -H / 2; n = [0, -1, 0] }
      else { r *= 0.75 * Math.sqrt(Math.random()); y = H * (Math.random() * 0.8 - 0.46); w = 1 }
      o.set([sa * r, y, ca * r, w], i * 4); m.set([...n, ink], i * 4)
    }
    return this.pair(o, m)
  }

  sampleText(str) {
    const W = 1024, H = 330, c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d', { willReadFrequently: true })
    const words = str.trim().split(/\s+/), lines = ['']
    const max = str.length > 26 ? 18 : 13
    for (const w of words) { const l = lines[lines.length - 1]; if (l && (l + ' ' + w).length > max && lines.length < 3) lines.push(w); else lines[lines.length - 1] = l ? l + ' ' + w : w }
    let fs = (H / lines.length) * 0.9
    const set = () => (g.font = `condensed 800 ${fs}px "Anybody Variable", sans-serif`)
    set()
    while (Math.max(...lines.map((l) => g.measureText(l).width)) > W * 0.96 && fs > 20) { fs *= 0.95; set() }
    const draw = () => { g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; lines.forEach((l, i) => g.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * fs * 0.98)) }
    draw()
    // column by column, so that a grain keeps its place in the line while the visitor is still typing
    const d = g.getImageData(0, 0, W, H).data, px = []
    for (let x = 0; x < W; x++) for (let y = 0; y < H; y++) if (d[(y * W + x) * 4 + 3] > 120) px.push(y * W + x)
    if (!px.length) return null
    // the blurred letters tell how far a point is from the edge, so the strokes come out round
    g.clearRect(0, 0, W, H); g.filter = `blur(${Math.max(3, fs * 0.045)}px)`; draw(); g.filter = 'none'
    const b = g.getImageData(0, 0, W, H).data, at = (x, y) => b[(clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)) * 4 + 3] / 255
    const N = this.n * this.n, o = new Float32Array(N * 4), m = new Float32Array(N * 4), sc = 10.2 / W, deep = Math.min(0.42, fs * sc * 0.14)
    if (!this.rank) { this.rank = new Float32Array(N); for (let i = 0; i < N; i++) this.rank[i] = Math.random() }
    for (let i = 0; i < N; i++) {
      const k = px[Math.floor(this.rank[i] * px.length)], x = k % W, y = Math.floor(k / W), h = Math.sqrt(clamp(at(x, y) * 2 - 0.9)), gx = at(x - 3, y) - at(x + 3, y), gy = at(x, y + 3) - at(x, y - 3), side = Math.random() < 0.8 ? 1 : -1, u = Math.random(), core = u > 0.92
      const nz = 0.25 + h, l = Math.hypot(gx * 3, gy * 3, nz)
      o.set([(x + Math.random() - W / 2) * sc, (H / 2 - y - Math.random()) * sc, side * deep * h * (core ? Math.random() * 0.5 : 1), core ? 1 : 0], i * 4)
      m.set([(gx * 3) / l, (gy * 3) / l, (side * nz) / l, 0], i * 4)
    }
    return { p: this.tex(o), n: this.tex(m) }
  }

  form(name) { if (name !== this.current) this.become(name, this.shapes[name]) }
  become(name, d) {
    const T = this.T, old = this.typed
    T.tT0.value = T.tT.value; T.tN0.value = T.tN.value; T.uAnim.value.y = KIND[this.current] ?? 0
    T.tT.value = d.p; T.tN.value = d.n; T.uAnim.value.x = KIND[name]; T.uAnim.value.z = 0; T.uAnim.value.w = name === 'text' && this.current === 'text' ? 0 : 1
    this.typed = name === 'text' ? d : null
    this.gone?.p.dispose(); this.gone?.n.dispose(); this.gone = old
    this.prev = this.current; this.current = name
  }

  say(str) {
    this.text = str
    const d = str.trim() ? this.sampleText(str) : null
    if (d) this.become('text', d)
    else if (this.current === 'text') this.form('cup')
    this.hold = 0
  }

  setCup(canvas) {
    const old = this.shapes.cup, d = (this.shapes.cup = this.sampleCup(canvas)), T = this.T
    for (const [k, f] of [['tT', 'p'], ['tT0', 'p'], ['tN', 'n'], ['tN0', 'n']]) if (T[k].value === old[f]) T[k].value = d[f]
    old.p.dispose(); old.n.dispose()
  }

  pass(mat, target) { const r = this.app.renderer; this.q.material = mat; r.setRenderTarget(target); r.render(this.sc, this.cam); r.setRenderTarget(null) }

  update(s, cam, dt, t) {
    const tall = innerWidth < innerHeight
    this.center.x = tall ? 12.1 : 16.6; this.center.y = BED + (tall ? 3.3 : 3.9); this.T.uSc.value = tall ? 0.66 : 1
    const show = smooth(20.75, 21.2, s)
    this.points.visible = this.group.visible = this.shade.visible = show > 0.001
    const glowOn = this.app.trench.uGlow.value
    if (!this.points.visible) { this.ready = false; glowOn.w = 0; return }
    const U = this.U, T = this.T, { input } = this.app
    if (!this.ready) {
      this.copy.uniforms.t.value = this.seed; this.copy.uniforms.z.value = 1
      for (const a of this.a) this.pass(this.copy, a)
      this.copy.uniforms.z.value = 0
      for (const v of this.v) this.pass(this.copy, v)
      this.ready = true
    }
    // nobody typing: it goes through what it has seen
    this.hold += dt
    if (this.current !== 'text' && this.hold > 11 && U.uK.value > 0.9) { this.hold = 0; this.form(this.order[(this.order.indexOf(this.current) + 1) % this.order.length]) }
    const text = this.current === 'text'
    T.uAnim.value.z = Math.min(1, T.uAnim.value.z + dt * (T.uAnim.value.w ? (text ? 1.1 : 0.48) : 4))
    this.ru.uFine.value = damp(this.ru.uFine.value, text ? 0.54 : this.current === 'shell' ? 0.86 : this.current === 'cup' ? 0.84 : 1, 3, dt)
    U.uK.value = damp(U.uK.value, smooth(21.3, 21.75, s), 1.9, dt)
    U.uUp.value = damp(U.uUp.value, this.launch ? 1 : 0, this.launch ? 2.5 : 1.2, dt)
    U.uPuff.value = damp(U.uPuff.value, 0, 2.2, dt)
    U.uFoot.value.copy(this.app.rig.lander.pos).sub(this.center); U.uFoot.value.y = BED - this.center.y
    if (s > 21.02 && (this.ps ?? 0) <= 21.02) { U.uPuff.value = 1; this.app.onTouchdown?.() }
    this.ps = s
    this.spin = (this.spin ?? 0) + dt * 0.2
    const want = text ? 0.08 * Math.sin(t * 0.4) + input.x * 0.10 : this.current === 'snailfish' ? -1.22 + 0.24 * Math.sin(t * 0.22) : this.current === 'cup' ? 0.15 + Math.sin(t * 0.27) * 0.5 : this.spin
    // always the short way round
    const gap = Math.atan2(Math.sin(want - T.uSpin.value), Math.cos(want - T.uSpin.value))
    T.uSpin.value += gap * (1 - Math.exp(-dt * 2.4))
    const ray = this._r.set(input.x, input.y, 0.5).unproject(cam).sub(cam.position).normalize()
    const hit = this._m.copy(cam.position).addScaledVector(ray, cam.position.distanceTo(this.center) - 1.2)
    U.uRo.value.copy(cam.position).sub(this.center); U.uRd.value.copy(ray)
    U.uMv.value.subVectors(hit, this._l).multiplyScalar(clamp(1 / Math.max(dt, 0.004), 0, 120) * 0.05).clampLength(0, 1)
    if (!input.moved) U.uMv.value.set(0, 0, 0)
    this._l.copy(hit)
    // the hand rests on it only while it is there
    U.uHand.value = damp(U.uHand.value, input.moved && !this.app.modal ? 1 : 0, 5, dt)
    const p = this._p ??= new Vector3(); p.copy(hit).sub(this.center)
    const inside = Math.abs(p.x) < (text ? 5.4 : 3.6) && Math.abs(p.y) < 3.4, sp = U.uMv.value.length()
    if (inside && sp > 0.10 && U.uK.value > 0.6 && t - this.lastWave > 0.55) { this.lastWave = t; this.waves[this.wi++ % 5].set(p.x, p.y, p.z, t) }
    this.charge = damp(this.charge ?? 0, inside && U.uK.value > 0.6 ? 0.25 + Math.min(1, sp * 3) : 0, 3.2, dt)
    this.ru.uHandL.value.set(hit.x, hit.y, hit.z, this.charge)
    this.uLit.value.set(hit.x, hit.y, hit.z, this.charge * 1.4)
    glowOn.set(this.center.x, BED + 1.9, this.center.z, (0.12 + 0.10 * Math.sin(t * 1.35)) * U.uK.value + this.charge * 0.7 + U.uUp.value * 1.5)
    U.uDt.value = Math.min(dt, 0.033)
    U.tP.value = this.a[this.i].texture; U.tV.value = this.v[this.i].texture
    const j = 1 - this.i
    this.pass(this.velM, this.v[j]); U.tV.value = this.v[j].texture; this.pass(this.posM, this.a[j]); this.i = j
    this.ru.tP.value = this.a[j].texture; this.ru.tV.value = this.v[j].texture; this.ru.uShow.value = show
    this.ru.uPx.value = (this.app.pipe.main?.height ?? 800) / (2 * Math.tan((cam.fov * Math.PI) / 360))
    this.drift(dt, t)
  }
}
