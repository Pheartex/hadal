import { BufferAttribute, BufferGeometry, DataTexture, DoubleSide, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, RedFormat, RepeatWrapping, RGBAFormat, FloatType, ShaderMaterial, SphereGeometry, BackSide, DataUtils, CustomBlending, OneFactor, OneMinusSrcAlphaFactor, Vector4 } from 'three'
import { LIB } from '../render/material.js'
import { env } from '../render/env.js'
import { letterSDF } from '../data/letters.js'

// direction (deg), wavelength, amplitude
const WAVES = [[112, 41, 0.42], [74, 26, 0.27], [138, 15.5, 0.17], [95, 9.2, 0.1], [40, 6.1, 0.062]]
const W = WAVES.map(([deg, L, A]) => {
  const a = (deg * Math.PI) / 180, k = (2 * Math.PI) / L
  return { x: Math.cos(a) * k, z: Math.sin(a) * k, w: Math.sqrt(9.81 * k), A }
})
const CALM = 0.55 // the blocks shelter the water between them

/** Swell height at x,z (matches the vertex shader; sideways motion ignored). */
export function seaHeight(x, z, t) {
  let h = 0
  for (const w of W) h += w.A * Math.sin(w.x * x + w.z * z - w.w * t)
  const c = Math.min(1, Math.max(0, letterSDF(x, z) / 14))
  return h * (CALM + (1 - CALM) * c)
}

const WAVE_GLSL = /* glsl */ `
uniform sampler2D uSdf; uniform vec4 uW[5]; uniform float uOmega[5];
float sdf(vec2 p){ return texture2D(uSdf,p/vec2(240.,112.)+.5).r; }
void waves(vec2 p,float fade,out vec3 off,out vec2 grad,out float j){
  off=vec3(0.); grad=vec2(0.); j=1.; float calm=mix(${CALM.toFixed(2)},1.,clamp(sdf(p)/14.,0.,1.))*fade;
  for(int i=0;i<5;i++){ vec2 k=uW[i].xy; float a=uW[i].z*calm; float ph=dot(k,p)-uOmega[i]*uTime; float s=sin(ph),c=cos(ph); float kl=length(k);
    off.y+=a*s; off.xz+=k/kl*a*c*.9; grad+=k*a*c; j-=a*kl*s*.9; }
}`

/** One tile of wind chop: slopes from a random JONSWAP-like spectrum, inverse FFT in JS. */
function chopTile(n = 256, L = 34) {
  const re = new Float32Array(n * n), im = new Float32Array(n * n)
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.2831853 * rnd())
  const hr = new Float32Array(n * n), hi = new Float32Array(n * n)
  const wind = [Math.cos(1.75), Math.sin(1.75)]
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const kx = ((x < n / 2 ? x : x - n) * 2 * Math.PI) / L, kz = ((y < n / 2 ? y : y - n) * 2 * Math.PI) / L
    const k = Math.hypot(kx, kz)
    if (k < 0.5) continue
    const c = (kx * wind[0] + kz * wind[1]) / k
    const p = Math.sqrt((Math.exp(-0.9 / (k * k)) / k ** 3.7) * (0.12 + c * c) * Math.exp(-k * k * 0.0011))
    hr[y * n + x] = gauss() * p
    hi[y * n + x] = gauss() * p
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    // hermitian field so both slopes come out real, packed as sx + i·sz
    const i = y * n + x, m = ((n - y) % n) * n + ((n - x) % n)
    const a = hr[i] + hr[m], b = hi[i] - hi[m]
    const kx = ((x < n / 2 ? x : x - n) * 2 * Math.PI) / L, kz = ((y < n / 2 ? y : y - n) * 2 * Math.PI) / L
    re[i] = -kx * b - kz * a
    im[i] = kx * a - kz * b
  }
  const fft = (r, q, o, st) => {
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1
      for (; j & bit; bit >>= 1) j ^= bit
      j ^= bit
      if (i < j) { const a = o + i * st, b = o + j * st; let t = r[a]; r[a] = r[b]; r[b] = t; t = q[a]; q[a] = q[b]; q[b] = t }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = (2 * Math.PI) / len
      for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(ang * k), s = Math.sin(ang * k), a = o + (i + k) * st, b = o + (i + k + len / 2) * st
        const tr = r[b] * c - q[b] * s, ti = r[b] * s + q[b] * c
        r[b] = r[a] - tr; q[b] = q[a] - ti; r[a] += tr; q[a] += ti
      }
    }
  }
  for (let y = 0; y < n; y++) fft(re, im, y * n, 1)
  for (let x = 0; x < n; x++) fft(re, im, x, n)
  let rms = 0
  for (let i = 0; i < n * n; i++) rms += re[i] ** 2 + im[i] ** 2
  rms = Math.sqrt(rms / (n * n))
  const d = new Uint16Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    d[i * 4] = DataUtils.toHalfFloat(re[i] / rms)
    d[i * 4 + 1] = DataUtils.toHalfFloat(im[i] / rms)
    d[i * 4 + 2] = DataUtils.toHalfFloat((re[i] ** 2 + im[i] ** 2) / (rms * rms))
    d[i * 4 + 3] = DataUtils.toHalfFloat(1)
  }
  const t = new DataTexture(d, n, n, RGBAFormat, HalfFloatType)
  t.wrapS = t.wrapT = RepeatWrapping
  t.minFilter = LinearMipmapLinearFilter
  t.magFilter = LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

function sdfTexture() {
  const w = 480, h = 224, d = new Uint16Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = DataUtils.toHalfFloat(letterSDF(((x + 0.5) / w - 0.5) * 240, ((y + 0.5) / h - 0.5) * 112))
  const t = new DataTexture(d, w, h, RedFormat, HalfFloatType)
  t.minFilter = t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}

export class Sea {
  constructor({ scene }) {
    const u = {
      ...env,
      uSdf: { value: sdfTexture() },
      uChop: { value: chopTile() },
      uW: { value: W.map((w) => new Vector4(w.x, w.z, w.A, 0)) },
      uOmega: { value: W.map((w) => w.w) },
    }
    this.uniforms = u

    // everything behind everything: sky above, open water below
    this.back = new Mesh(new SphereGeometry(1, 32, 24), new ShaderMaterial({
      side: BackSide, depthTest: false, depthWrite: false, uniforms: env,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position*10.,1.); gl_Position=p.xyww; }',
      fragmentShader: `${LIB} varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 c;
        if(cameraPosition.y>=0.) c=d.y>=0.?airFog(skyColor(d),d,1200.*exp(-d.y*9.)):airFog(inscatter(d),d,cameraPosition.y/max(-d.y,1e-4));
        else c=inscatter(d);
        gl_FragColor=vec4(c,1.); }`,
    }))
    this.back.frustumCulled = false
    this.back.renderOrder = -100
    scene.add(this.back)

    // polar grid that follows the camera: centimetres near the lens, tens of metres at the horizon
    const R = 210, S = 288, pos = new Float32Array((R + 1) * S * 3), idx = new Uint32Array(R * S * 6)
    let o = 0
    for (let r = 0; r <= R; r++) {
      const rad = r === 0 ? 0 : 0.25 * Math.pow(9000, r / R)
      for (let s = 0; s < S; s++) {
        const a = (s / S) * Math.PI * 2 + (r % 2) * (Math.PI / S)
        pos[o++] = Math.cos(a) * rad; pos[o++] = 0; pos[o++] = Math.sin(a) * rad
      }
    }
    o = 0
    for (let r = 0; r < R; r++) for (let s = 0; s < S; s++) {
      const a = r * S + s, b = r * S + ((s + 1) % S), c = a + S, d = b + S
      idx[o++] = a; idx[o++] = b; idx[o++] = c; idx[o++] = b; idx[o++] = d; idx[o++] = c
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setIndex(new BufferAttribute(idx, 1))
    this.mesh = new Mesh(g, new ShaderMaterial({
      name: 'sea', side: DoubleSide, uniforms: u, transparent: true, depthWrite: true,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, premultipliedAlpha: true,
      vertexShader: `uniform float uTime; varying vec3 vP; varying vec2 vG; varying float vJ,vH; ${WAVE_GLSL}
        void main(){ vec2 p=position.xz+cameraPosition.xz; float d=length(position.xz); vec3 o; vec2 g; float j;
          waves(p,1.-smoothstep(180.,900.,d),o,g,j); vP=vec3(p.x+o.x*.6,o.y,p.y+o.z*.6); vG=g; vJ=j; vH=o.y;
          gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: `${LIB} varying vec3 vP; varying vec2 vG; varying float vJ,vH; uniform sampler2D uChop; ${WAVE_GLSL}
        void main(){
          vec3 v=vP-cameraPosition; float dist=length(v); vec3 I=v/dist; vec3 V=-I; vec2 q=vP.xz;
          float sd=sdf(q); if(sd<-.4&&abs(q.x)<118.&&abs(q.y)<54.) discard;
          float near=1.-smoothstep(20.,260.,dist);
          vec2 ch=texture2D(uChop,q/34.+uTime*vec2(.010,.016)).xy*.105
                 +texture2D(uChop,mat2(.8,.6,-.6,.8)*q/11.3-uTime*vec2(.031,.022)).xy*.085*mix(.45,1.,near)
                 +texture2D(uChop,mat2(.6,-.8,.8,.6)*q/3.1+uTime*vec2(.05,-.07)).xy*.06*near;
          float gust=texture2D(uTexNoise,q*.0021+uTime*.002).r; ch*=mix(.55,1.35,smoothstep(.3,.7,gust));
          vec3 N=normalize(vec3(-vG.x-ch.x,1.,-vG.y-ch.y));
          if(cameraPosition.y<0.){
            // from below: the bright disc of Snell's window, total reflection outside it
            vec3 Nd=-normalize(vec3(-vG.x-ch.x*.8,1.,-vG.y-ch.y*.8)); vec3 T=refract(I,Nd,1.333); vec3 c;
            float cosi=max(dot(-I,Nd),0.); vec3 refl=inscatter(reflect(I,Nd))*1.15;
            if(dot(T,T)<.01) c=refl; else { float F=.02+.98*pow(1.-max(dot(T,-Nd),0.),5.); c=mix(skyColor(normalize(T))*1.25,refl,F); }
            c+=uSunCol*.12*texture2D(uTexLace,q*.05).g*exp(-max(sd,0.)*.25);
            gl_FragColor=vec4(waterFog(c,I,dist),1.); return; }
          float nv=max(dot(N,V),.001); float rough=mix(.10,.34,smoothstep(10.,400.,dist));
          float F=.02+.98*pow(1.-nv,5.)/(1.+rough*3.);
          vec3 R=reflect(I,N); R.y=abs(R.y)+.015; R=normalize(R);
          vec3 refl=skyColor(R);
          // the blocks mirrored in the water
          float hit=0.; float t=1.2; for(int i=0;i<6;i++){ vec2 s=q+R.xz*t; if(R.y*t<4.6) hit=max(hit,smoothstep(.6,-.6,sdf(s))); t*=1.8; }
          refl=mix(refl,vec3(.060,.062,.062)+uHorizon*.05,hit);
          float sh=shadow(vec3(q.x,max(vP.y,.05),q.y),vec3(0,1,0),uSunDir);
          vec3 H=normalize(V+uSunDir); float sp=ggx(max(dot(N,H),0.),rough)*.25*F*8.;
          vec3 c=refl*F+uSunCol*min(sp,14.)*sh;
          // light that went into the wave and came out again
          float thin=smoothstep(-.4,1.1,vH)*pow(1.-nv,1.5)*max(dot(I,uSunDir)*.5+.5,0.);
          c+=vec3(.016,.060,.056)*uSkyAmb*(.55+2.8*thin);
          // foam: whitecaps, and the wash against the concrete
          float l1=texture2D(uTexLace,q*.055+vG*.35+uTime*.004).g,l2=texture2D(uTexLace,q*.017-uTime*.003).g;
          float lace=max(l1,l2*.8);
          float cap=smoothstep(.80,.62,vJ+.10*(gust-.5))*.9;
          float n=texture2D(uTexNoise,q*.03+uTime*.006).g;
          float edge=exp(-max(sd,0.)*.55)*1.15+exp(-max(sd,0.)*.13)*.62*smoothstep(-.1,.9,sin(sd*.95-uTime*1.15+n*9.));
          edge*=mix(.55,1.25,n);
          float m=clamp(cap+edge,0.,1.4); float foam=smoothstep(1.-m*.82,1.25-m*.5,lace*.8+.2*n);
          foam=max(foam,smoothstep(.9,.0,sd+.35*sin(uTime*1.3+n*12.))*.75*l1+.25*smoothstep(.5,0.,sd));
          vec3 fc=vec3(.78,.8,.79)*(uSkyAmb*.95+uSunCol*uSunDir.y*1.5*sh)*mix(.65,1.,l1);
          c=mix(c,fc,foam);
          float a=mix(clamp(F*1.0+.30,0.,1.),1.,foam);
          float f=1.-exp(-uAirDen*dist); c=c*(1.-f)+airFog(vec3(0.),I,dist)*a;
          gl_FragColor=vec4(max(c,0.),a);
        }`,
    }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 20
    scene.add(this.mesh)
  }

  update(s, cam) {
    this.mesh.visible = cam.position.y > -70
    this.mesh.position.set(0, 0, 0)
  }
}
