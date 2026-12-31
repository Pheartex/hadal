import {
  HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry,
  RepeatWrapping, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, WebGLRenderTarget,
} from 'three'

// All material textures are baked on the GPU at start-up: nothing to download, no compression
// artefacts in the normals, and they tile perfectly because every noise below is periodic.

const PN = /* glsl */ `
precision highp float; varying vec2 vUv;
vec2 hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float gn(vec2 p,float per,float sd){ vec2 i=floor(p),f=fract(p); vec2 u=f*f*f*(f*(f*6.-15.)+10.);
  #define G(o) dot(normalize(hh(mod(i+o,per)+sd)*2.-1.+1e-4),f-o)
  return mix(mix(G(vec2(0,0)),G(vec2(1,0)),u.x),mix(G(vec2(0,1)),G(vec2(1,1)),u.x),u.y)*1.42; }
float fbm(vec2 p,float per,float sd,int o,float g){ float s=0.,a=1.,t=0.; for(int i=0;i<12;i++){ if(i>=o)break; s+=a*gn(p*per,per,sd+float(i)*17.); t+=a; a*=g; per*=2.; } return s/t; }
float ridge(vec2 p,float per,float sd,int o,float g){ float s=0.,a=1.,t=0.,w=1.; for(int i=0;i<12;i++){ if(i>=o)break; float n=1.-abs(gn(p*per,per,sd+float(i)*13.)); n*=n; s+=a*n*w; w=clamp(n*1.6,0.,1.); t+=a; a*=g; per*=2.; } return s/t; }
// F1, F2 of a periodic cell noise
vec3 cell(vec2 p,float per,float sd,float j){ p*=per; vec2 i=floor(p),f=fract(p); float a=9.,b=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 o=vec2(x,y); vec2 h=hh(mod(i+o,per)+sd); float d=length(o+mix(vec2(.5),h,j)-f); if(d<a){b=a;a=d;id=h.x;}else if(d<b)b=d; } return vec3(a,b,id); }
`

const HEIGHTS = {
  // weathered basalt: fractured blocks, ridges, grit
  rock: /* glsl */ `
    vec2 w=vUv+.045*vec2(fbm(vUv,4.,1.,4,.5),fbm(vUv,4.,9.,4,.5));
    float r=ridge(w,3.,3.,7,.52);
    vec3 c=cell(w+.02*fbm(vUv,8.,4.,3,.5),7.,21.,.95); float cr=smoothstep(.0,.09,c.y-c.x);
    vec3 c2=cell(w,19.,5.,1.); float cr2=smoothstep(0.,.12,c2.y-c2.x);
    float f=fbm(vUv,32.,8.,5,.6);
    float h=.44*r+.2*c.z*cr+.09*cr+.05*cr2+.05*c2.z+.16*f+.16*fbm(w,5.,31.,3,.5);
    gl_FragColor=vec4(h,cr*mix(.7,1.,cr2),r,1.);`,
  // cast concrete: air holes, sand grain, faint trowel waves
  concrete: /* glsl */ `
    float g=fbm(vUv,64.,2.,4,.65); float wv=fbm(vUv,5.,6.,5,.5);
    vec3 a=cell(vUv,22.,3.,1.),b=cell(vUv,61.,8.,1.);
    float pit=1.-step(.80,a.z)*(1.-smoothstep(.02,.03+.09*fract(a.z*37.),a.x)); float pit2=1.-step(.62,b.z)*(1.-smoothstep(.03,.05+.15*fract(b.z*53.),b.x));
    float cr=ridge(vUv+.02*wv,3.,41.,5,.55); cr=smoothstep(.90,.95,cr);
    float h=.55+.10*wv+.07*g-.12*(1.-pit)-.07*(1.-pit2)-.10*cr;
    gl_FragColor=vec4(h,pit*mix(.75,1.,pit2)*(1.-.6*cr),.5+.5*wv,1.);`,
  // deep-sea silt: soft hummocks, tiny burrows, pellets
  silt: /* glsl */ `
    float a=fbm(vUv,4.,2.,5,.48); float g=fbm(vUv,48.,3.,4,.7);
    vec2 w=vUv+.03*vec2(fbm(vUv,6.,7.,3,.5),fbm(vUv,6.,12.,3,.5));
    vec3 c=cell(w,14.,9.,1.); float mound=exp(-c.x*c.x*18.)*step(.55,c.z); float hole=smoothstep(.10,.03,c.x)*step(.8,c.z);
    vec3 p=cell(vUv,70.,31.,1.); float pel=smoothstep(.24,.05,p.x)*step(.7,p.z);
    float tr=smoothstep(.94,.985,ridge(w,3.,77.,3,.45));
    float h=.4+.24*a+.05*g+.20*mound-.24*hole+.05*pel-.07*tr;
    gl_FragColor=vec4(h,1.-.7*hole,pel,1.);`,
  // expanded polystyrene: packed beads
  foam: /* glsl */ `
    vec3 a=cell(vUv,34.,4.,.8); float d=clamp((a.y-a.x)*1.25,0.,1.); float h=pow(d,.45)*(.8+.2*a.z)+.05*fbm(vUv,60.,3.,3,.6);
    gl_FragColor=vec4(h,smoothstep(0.,.25,d),a.z,1.);`,
  // porous old bone
  bone: /* glsl */ `
    vec2 q=vUv*vec2(1.,1.); vec2 w=q+.03*vec2(fbm(q,5.,1.,4,.5),fbm(q,5.,8.,4,.5));
    vec3 a=cell(w,30.,4.,1.),b=cell(w,74.,14.,1.); float m=smoothstep(-.1,.35,fbm(q,4.,22.,4,.55));
    float p1=smoothstep(.02,.26,a.x-.12*a.z*m), p2=smoothstep(0.,.3,b.x);
    float cr=smoothstep(.9,.97,ridge(w*vec2(1.,1.),4.,51.,4,.5));
    float h=.5+.18*fbm(q,4.,5.,5,.5)-.22*(1.-p1)*m-.09*(1.-p2)-.14*cr;
    gl_FragColor=vec4(h,mix(1.,p1,m)*mix(.8,1.,p2)*(1.-.5*cr),m,1.);`,
}

const NORMAL = /* glsl */ `
precision highp float; varying vec2 vUv; uniform sampler2D tH; uniform float px,k;
void main(){ vec4 c=texture2D(tH,vUv);
  float x=texture2D(tH,vUv+vec2(px,0.)).r-texture2D(tH,vUv-vec2(px,0.)).r, y=texture2D(tH,vUv+vec2(0.,px)).r-texture2D(tH,vUv-vec2(0.,px)).r;
  vec2 n=clamp(-vec2(x,y)*k,-1.,1.); gl_FragColor=vec4(n*.5+.5,c.r,c.g); }`

export class TextureLab {
  constructor(renderer, { size = 1024 } = {}) {
    this.r = renderer
    this.size = size
    this.scene = new Scene()
    this.cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.quad = new Mesh(new PlaneGeometry(2, 2))
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  }

  target(size, type, mip) {
    const t = new WebGLRenderTarget(size, size, {
      type, format: RGBAFormat, depthBuffer: false, generateMipmaps: mip,
      minFilter: mip ? LinearMipmapLinearFilter : NearestFilter, magFilter: mip ? LinearFilter : NearestFilter,
      wrapS: RepeatWrapping, wrapT: RepeatWrapping,
    })
    t.texture.anisotropy = mip ? this.aniso : 1
    return t
  }

  draw(frag, uniforms, target) {
    const m = new ShaderMaterial({
      uniforms, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: frag,
    })
    this.quad.material = m
    this.r.setRenderTarget(target)
    this.r.render(this.scene, this.cam)
    this.r.setRenderTarget(null)
    m.dispose()
  }

  material(kind, k = 14) {
    const h = this.target(this.size, HalfFloatType, false)
    const out = this.target(this.size, UnsignedByteType, true)
    this.draw(`${PN} void main(){ ${HEIGHTS[kind]} }`, {}, h)
    this.draw(NORMAL, { tH: { value: h.texture }, px: { value: 1 / this.size }, k: { value: k } }, out)
    h.dispose()
    return out.texture
  }

  noise() {
    const t = this.target(512, UnsignedByteType, true)
    this.draw(`${PN} void main(){ gl_FragColor=vec4(.5+.5*fbm(vUv,4.,1.,6,.55),.5+.5*fbm(vUv,8.,50.,6,.6),.5+.5*fbm(vUv,3.,90.,3,.5),hh(gl_FragCoord.xy).x); }`, {}, t)
    return t.texture
  }

  /** r: caustic web · g: sea-foam lace · b: fine grain · a: broad mask */
  lace() {
    const t = this.target(1024, UnsignedByteType, true)
    this.draw(`${PN} void main(){
      vec2 w=vUv+.05*vec2(fbm(vUv,4.,3.,3,.5),fbm(vUv,4.,11.,3,.5));
      vec3 c=cell(w,6.,2.,.9); vec3 c2=cell(w+.31,9.,7.,.9);
      float web=pow(clamp(1.-(c.y-c.x)*1.5,0.,1.),5.)*.75+pow(clamp(1.-(c2.y-c2.x)*1.5,0.,1.),6.)*.45;
      vec2 v=vUv+.035*vec2(fbm(vUv,9.,3.,4,.6),fbm(vUv,9.,19.,4,.6));
      vec3 f1=cell(v,16.,4.,1.),f2=cell(v,37.,9.,1.),f3=cell(v,83.,13.,1.);
      float l=max(smoothstep(.34,.02,f1.y-f1.x),max(smoothstep(.36,.03,f2.y-f2.x)*.8,smoothstep(.4,.05,f3.y-f3.x)*.55));
      l*=smoothstep(-.35,.45,fbm(vUv,5.,61.,5,.6));
      gl_FragColor=vec4(web,l,.5+.5*fbm(vUv,90.,5.,3,.7),.5+.5*fbm(vUv,3.,33.,5,.5)); }`, {}, t)
    return t.texture
  }
}
