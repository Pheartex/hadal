import {
  Color, DepthTexture, DoubleSide, FloatType, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, NoBlending,
  OrthographicCamera, PerspectiveCamera, PlaneGeometry, RedFormat, RGBAFormat, Scene, ShaderMaterial, UnsignedIntType,
  DepthFormat, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three'
import { LIB } from './material.js'
import { env } from './env.js'

export const CASTER = 1 // layer of everything that throws a shadow

const VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }'

export class Pipeline {
  constructor(renderer, scene, camera) {
    this.r = renderer
    this.scene = scene
    this.camera = camera
    this.scale = 1
    this.samples = 4
    this.volSteps = 30
    this.size = new Vector2(1, 1)

    this.fsScene = new Scene()
    this.fsCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.quad = new Mesh(new PlaneGeometry(2, 2))
    this.quad.frustumCulled = false
    this.fsScene.add(this.quad)

    // ── shadows: one map, thrown by the sun near the surface and by the lamp below
    this.shadowMode = 0
    this.casters = [] // scenes that bring their own depth material (the silt)
    this.lampCam = new PerspectiveCamera(104, 1, 0.3, 90)
    this.sunCam = new OrthographicCamera(-1, 1, 1, -1, 1, 420)
    for (const c of [this.lampCam, this.sunCam]) c.layers.set(CASTER)
    this.setShadowSize(2048)
    this.casterMat = new ShaderMaterial({
      side: DoubleSide,
      uniforms: { uLp: { value: new Vector3() }, uMode: { value: 1 }, uFar: { value: 100 } },
      vertexShader: `varying vec3 vP; varying float vZ; void main(){ vec4 p=vec4(position,1.);
        #ifdef USE_INSTANCING
          p=instanceMatrix*p;
        #endif
        vec4 w=modelMatrix*p; vP=w.xyz; vec4 c=projectionMatrix*viewMatrix*w; vZ=c.z/c.w*.5+.5; gl_Position=c; }`,
      fragmentShader: 'uniform vec3 uLp; uniform float uMode,uFar; varying vec3 vP; varying float vZ; void main(){ gl_FragColor=vec4(uMode<1.5?distance(vP,uLp):vZ*uFar,0.,0.,1.); }',
    })

    this.fog = this.pass(/* glsl */ `
      uniform vec3 uCamPos; uniform mat4 uInvVP;
      #define cameraPosition uCamPos
      ${LIB}
      uniform sampler2D tDepth; uniform float uSteps, uLampFog, uSunFog; varying vec2 vUv;
      void main(){
        float z=texture2D(tDepth,vUv).r;
        vec4 h=uInvVP*vec4(vUv*2.-1.,z*2.-1.,1.); vec3 P=h.xyz/h.w;
        vec4 hf=uInvVP*vec4(vUv*2.-1.,.5,1.); vec3 rd=normalize(hf.xyz/hf.w-uCamPos);
        float tm=z>=1.?400.:distance(P,uCamPos);
        float j=ign(gl_FragCoord.xy); vec3 acc=vec3(0.);
        if(uLampFog>0.&&uLampCol.g>.001){
          // only the stretch of the ray that can be near the beam
          vec3 oc=uCamPos-uLampPos; float b=dot(oc,rd); float R=52.; float D=b*b-dot(oc,oc)+R*R;
          if(D>0.){ float s=sqrt(D); float t0=max(0.,-b-s), t1=min(tm,-b+s);
            if(t1>t0){
              // equi-angular sampling: dense where the ray passes closest to the lamp
              float tc=-b; float Dd=length(oc+rd*tc)+.02; float a0=atan((t0-tc)/Dd),a1=atan((t1-tc)/Dd);
              float N=uSteps;
              for(float i=0.;i<40.;i+=1.){ if(i>=N)break;
                float a=mix(a0,a1,(i+j)/N); float t=tc+Dd*tan(a); vec3 q=uCamPos+rd*t;
                vec3 v=q-uLampPos; float d=length(v); vec3 l=v/d; float c=dot(l,uLampDir);
                float cone=smoothstep(uLampP.y,mix(uLampP.y,uLampP.x,1.6),c)+.05*smoothstep(.36,.92,c);
                if(cone<.002) continue;
                float pdf=(a1-a0)*(Dd*Dd+(t-tc)*(t-tc))/Dd;
                float haze=.55+.9*texture2D(uTexNoise,q.xz*.021+vec2(q.y*.017,uTime*.004)).r*texture2D(uTexNoise,q.xy*.05-uTime*.003).g*2.;
                float g=.62; float mu=dot(l,-rd); float ph=.25*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5)+.16;
                acc+=uLampCol*cone*shadowTap(q)*ph*haze*exp(-uAbs*(d*uLampP.w+t))/(1.+d*d*uLampP.z)*pdf/N;
              } } }
          acc*=uLampFog;
        }
        if(uSunFog>0.){
          float t0=0.,t1=min(tm,95.);
          if(uCamPos.y>0.){ if(rd.y<-.001) t0=min(uCamPos.y/-rd.y,t1); else t1=0.; }
          else if(rd.y>0.) t1=min(t1,uCamPos.y/-rd.y);
          vec3 s=vec3(0.); float N=floor(uSteps*.8); float dt=(t1-t0)/N;
          if(dt>0.){ for(float i=0.;i<40.;i+=1.){ if(i>=N)break;
            float t=t0+(i+j)*dt; vec3 q=uCamPos+rd*t;
            vec2 k=q.xz-uSunDir.xz/max(uSunDir.y,.25)*q.y*.55;
            float ray=texture2D(uTexNoise,k*.013+uTime*vec2(.0022,.0013)).r*texture2D(uTexNoise,k*.031-uTime*.003).g;
            ray=smoothstep(.17,.42,ray);
            s+=downwell(q.y)*ray*shadowTap(q)*exp(-uAbs*t)*dt; }
            float mu=max(dot(rd,normalize(uSunDir+vec3(0,.6,0))),0.);
            acc+=s*uSunCol*(.35+1.4*pow(mu,3.))*uSunFog; }
        }
        gl_FragColor=vec4(min(acc,vec3(30.)),min(tm,400.));
      }`, { ...env, uCamPos: { value: new Vector3() }, uInvVP: { value: new Matrix4() }, tDepth: { value: null }, uSteps: { value: 30 }, uLampFog: { value: 0 }, uSunFog: { value: 0 } })

    this.blur = this.pass(/* glsl */ `
      uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      void main(){ vec4 c=texture2D(t,vUv); vec3 s=vec3(0.); float w=0.;
        for(int y=-2;y<=1;y++)for(int x=-2;x<=1;x++){ vec4 q=texture2D(t,vUv+(vec2(x,y)+.5)*px); float k=exp(-abs(q.a-c.a)*(4./(.4+c.a))); s+=q.rgb*k; w+=k; }
        gl_FragColor=vec4(s/max(w,1e-3),c.a); }`, { t: { value: null }, px: { value: new Vector2() } })

    this.down = this.pass(/* glsl */ `
      uniform sampler2D t; uniform vec2 px; uniform float first; varying vec2 vUv;
      vec3 S(vec2 o){ vec3 c=texture2D(t,vUv+o*px).rgb;
        // a single broken pixel must never spread through the mips
        if(!(c.r+c.g+c.b<1e5)||!(c.r+c.g+c.b>-1.)) c=vec3(0.);
        if(first>.5){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.4,l); c/=1.+l*.06; } return max(c,0.); }
      void main(){ vec3 c=S(vec2(0))*.125;
        c+=(S(vec2(-1,-1))+S(vec2(1,-1))+S(vec2(-1,1))+S(vec2(1,1)))*.125;
        c+=(S(vec2(-2,0))+S(vec2(2,0))+S(vec2(0,-2))+S(vec2(0,2)))*.0625;
        c+=(S(vec2(-2,-2))+S(vec2(2,-2))+S(vec2(-2,2))+S(vec2(2,2)))*.03125;
        gl_FragColor=vec4(c,1.); }`, { t: { value: null }, px: { value: new Vector2() }, first: { value: 0 } })
    this.up = this.pass(/* glsl */ `
      uniform sampler2D t,tb; uniform vec2 px; uniform float k; varying vec2 vUv;
      void main(){ vec3 c=texture2D(t,vUv).rgb*4.;
        c+=(texture2D(t,vUv+px*vec2(1,0)).rgb+texture2D(t,vUv-px*vec2(1,0)).rgb+texture2D(t,vUv+px*vec2(0,1)).rgb+texture2D(t,vUv-px*vec2(0,1)).rgb)*2.;
        c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1,-1)).rgb+texture2D(t,vUv+px*vec2(-1,1)).rgb;
        gl_FragColor=vec4(texture2D(tb,vUv).rgb+c/16.*k,1.); }`, { t: { value: null }, tb: { value: null }, px: { value: new Vector2() }, k: { value: 0.8 } })

    this.final = this.pass(/* glsl */ `
      uniform sampler2D t,tV,tB,tN,tD; uniform vec2 uNF,vpx; uniform vec2 px; uniform float uTime,uExp,uSat,uVig,uGrain,uWash,uCA,uBloom,uFade,uAspect,uSharp,uContrast;
      uniform vec4 uShock; uniform float uMute; uniform vec2 uShade; uniform vec3 uTint,uFadeCol; varying vec2 vUv;
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      vec3 src(vec2 u){ vec3 c=texture2D(t,u).rgb; if(!(c.r+c.g+c.b<1e5)) c=vec3(0.); return c; }
      vec3 vol(vec2 u){ float z=texture2D(tD,u).r; float d=min(uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)),400.); vec2 g=u/vpx-.5; vec2 b=floor(g),f=g-b; vec4 s=vec4(0.); for(int i=0;i<4;i++){ vec2 o=vec2(float(i-(i/2)*2),float(i/2)); vec4 q=texture2D(tV,(b+o+.5)*vpx); vec2 m=mix(1.-f,f,o); float w=(m.x*m.y+.02)*exp(-abs(q.a-d)*(6./(.3+d))); s+=vec4(q.rgb*w,w); } return s.w>1e-5?s.rgb/s.w:texture2D(tV,u).rgb; }
      // AgX-like curve: long shoulder, colours roll to white instead of clipping
      vec3 tone(vec3 c){
        c=max(c,1e-5);
        mat3 a=mat3(.842479,.0423283,.0423757,.0784336,.878469,.0784336,.0792237,.0791661,.879143);
        c=a*c; c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.);
        vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;
        c=pow(max(c,0.),vec3(uContrast)); float l=dot(c,vec3(.2126,.7152,.0722)); c=l+(c-l)*uSat*1.22;
        mat3 b=mat3(1.19688,-.0528969,-.0529716,-.0980209,1.1519,-.0980435,-.0990297,-.0989612,1.15107);
        c=b*c; return clamp(c,0.,1.); }
      void main(){
        vec2 u=vUv, c=u-.5;
        // water running off the lens
        if(uWash>.001){ vec2 q=vec2(u.x*uAspect,u.y);
          float n=texture2D(tN,q*vec2(.35,.16)+vec2(0.,uTime*.10)).r, m=texture2D(tN,q*vec2(1.1,.35)+vec2(.3,uTime*.23)).g;
          float n2=texture2D(tN,(q+vec2(.01,0.))*vec2(.35,.16)+vec2(0.,uTime*.10)).r, m2=texture2D(tN,(q+vec2(0.,.01))*vec2(1.1,.35)+vec2(.3,uTime*.23)).g;
          u+=vec2(n2-n,m2-m)*vec2(1.6,1.1)*uWash; }
        // shock wave from the implosion
        if(uShock.w>.0001){ vec2 q=(u-uShock.xy)*vec2(uAspect,1.); float r=length(q); float e=(r-uShock.z)/.085; float s=exp(-e*e)*uShock.w; u-=normalize(q+1e-5)/vec2(uAspect,1.)*s*(.5-e*.7); }
        float r2=dot(c,c); vec2 ca=c*(r2*uCA+uShock.w*.05+uWash*.02);
        vec3 col=vec3(src(u+ca).r,0.,src(u-ca).b); vec3 mid=src(u); col.g=mid.g; if(uCA+uShock.w+uWash<1e-4) col=mid;
        if(uSharp>0.){ vec3 b=src(u+vec2(px.x,0.))+src(u-vec2(px.x,0.))+src(u+vec2(0.,px.y))+src(u-vec2(0.,px.y)); col=max(col+(col-b*.25)*uSharp,0.); }
        col+=vol(u)*(1.-uMute); col+=texture2D(tB,u).rgb*uBloom*(1.-uMute);
        col*=uExp*uTint; col*=mix(1.,1.-smoothstep(.12,.62,r2)*.85,uVig);
        // a cloud over the side the words are on
        col*=1.-uShade.y*smoothstep(.02,-.42,c.x*uShade.x);
        col=tone(col);
        col=mix(col,uFadeCol,uFade);
        float g=hash(gl_FragCoord.xy+fract(uTime*7.13)*431.)-.5; float l=dot(col,vec3(.3,.6,.1));
        col+=g*uGrain*(.35+1.3*(1.-l)*smoothstep(0.,.12,l+.03));
        col+=(hash(gl_FragCoord.xy*1.7+11.)-.5)/255.;
        gl_FragColor=vec4(col,1.); }`, {
      t: { value: null }, tV: { value: null }, tB: { value: null }, tD: { value: null }, uNF: { value: new Vector2(0.12, 2600) }, vpx: { value: new Vector2() }, tN: env.uTexNoise, px: { value: new Vector2() }, uTime: env.uTime,
      uExp: { value: 1 }, uSat: { value: 1 }, uVig: { value: 0.5 }, uGrain: { value: 0.022 }, uWash: { value: 0 }, uCA: { value: 0 }, uBloom: { value: 0.5 },
      uMute: { value: 0 }, uShade: { value: new Vector2(1, 0) }, uFade: { value: 0 }, uFadeCol: { value: new Color(0, 0, 0) }, uAspect: { value: 1 }, uSharp: { value: 0.12 }, uContrast: { value: 1.12 },
      uShock: { value: new Vector4(0.5, 0.5, 0, 0) }, uTint: { value: new Color(1, 1, 1) },
    })
    this.fx = this.final.uniforms
    this.sunBox = { center: new Vector3(), half: 95 }
  }

  pass(fragmentShader, uniforms) {
    return new ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false })
  }

  setShadowSize(n) {
    this.shadowRT?.dispose()
    this.shadowRT = new WebGLRenderTarget(n, n, { type: FloatType, format: RedFormat, minFilter: NearestFilter, magFilter: NearestFilter, generateMipmaps: false })
    env.uShadowTex.value = this.shadowRT.texture
    env.uShadowP.value.y = 1 / n
  }

  rt(w, h, opt = {}) {
    return new WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false, depthBuffer: false, ...opt })
  }

  setSize(w, h) {
    this.size.set(w, h)
    this.alloc()
  }

  alloc() {
    for (const t of [this.main, this.volA, this.volB, ...(this.mips ?? []), ...(this.ups ?? [])]) t?.dispose()
    this.main?.depthTexture?.dispose()
    const w = Math.round(this.size.x * this.scale), h = Math.round(this.size.y * this.scale)
    this.main = this.rt(w, h, { depthBuffer: true, samples: this.samples })
    this.main.depthTexture = new DepthTexture(w, h, UnsignedIntType)
    this.main.depthTexture.format = DepthFormat
    this.volA = this.rt(w / 2, h / 2)
    this.volB = this.rt(w / 2, h / 2)
    this.mips = []
    this.ups = []
    let mw = w / 2, mh = h / 2
    for (let i = 0; i < 6; i++) {
      this.mips.push(this.rt(mw, mh))
      if (i < 5) this.ups.push(this.rt(mw, mh))
      mw /= 2
      mh /= 2
    }
  }

  full(mat, target) {
    this.quad.material = mat
    this.r.setRenderTarget(target)
    this.r.render(this.fsScene, this.fsCam)
  }

  renderShadow() {
    const P = env.uShadowP.value
    P.x = this.shadowMode
    if (!this.shadowMode) return
    const c = this.casterMat.uniforms
    c.uMode.value = this.shadowMode
    let cam
    if (this.shadowMode === 1) {
      cam = this.lampCam
      cam.position.copy(env.uLampPos.value)
      cam.up.set(0, 1, 0.01)
      cam.lookAt(env.uLampPos.value.clone().add(env.uLampDir.value))
      c.uLp.value.copy(env.uLampPos.value)
      P.z = 0.07
    } else {
      cam = this.sunCam
      const b = this.sunBox
      cam.left = -b.half; cam.right = b.half; cam.top = b.half; cam.bottom = -b.half
      cam.position.copy(b.center).addScaledVector(env.uSunDir.value, 200)
      cam.up.set(0, 1, 0)
      cam.lookAt(b.center)
      cam.updateProjectionMatrix()
      c.uFar.value = P.w = cam.far
      P.z = 0.5
    }
    cam.updateMatrixWorld()
    env.uShadowMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    const tex = env.uShadowTex.value
    env.uShadowTex.value = null
    this.scene.overrideMaterial = this.casterMat
    this.r.setRenderTarget(this.shadowRT)
    this.r.setClearColor(0xffffff, 1)
    const col = this._cc ??= new Color(1e5, 1e5, 1e5)
    this.r.setClearColor(col, 1)
    this.r.clear()
    this.r.render(this.scene, cam)
    this.scene.overrideMaterial = null
    if (this.shadowMode === 1) for (const x of this.casters) if (x.visible) this.r.render(x, cam)
    env.uShadowTex.value = tex
  }

  render(toTarget = null) {
    const { r, camera } = this
    r.autoClear = false
    this.renderShadow()

    r.setRenderTarget(this.main)
    r.setClearColor(0x000000, 1)
    r.clear()
    r.render(this.scene, camera)

    const f = this.fog.uniforms
    const vol = f.uLampFog.value > 0 || f.uSunFog.value > 0
    r.setRenderTarget(this.volB)
    if (vol) {
      f.tDepth.value = this.main.depthTexture
      f.uSteps.value = this.volSteps
      f.uCamPos.value.setFromMatrixPosition(camera.matrixWorld)
      f.uInvVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert()
      this.full(this.fog, this.volA)
      this.blur.uniforms.t.value = this.volA.texture
      this.blur.uniforms.px.value.set(1 / this.volA.width, 1 / this.volA.height)
      this.full(this.blur, this.volB)
    } else r.clear()

    const d = this.down.uniforms
    let src = this.main
    for (let i = 0; i < 6; i++) {
      d.t.value = src.texture
      d.px.value.set(1 / src.width, 1 / src.height)
      d.first.value = i === 0 ? 1 : 0
      this.full(this.down, this.mips[i])
      src = this.mips[i]
    }
    const u = this.up.uniforms
    for (let i = 4; i >= 0; i--) {
      u.t.value = src.texture
      u.tb.value = this.mips[i].texture
      u.px.value.set(1 / src.width, 1 / src.height)
      u.k.value = 0.72
      this.full(this.up, this.ups[i])
      src = this.ups[i]
    }

    const x = this.fx
    x.t.value = this.main.texture
    x.tV.value = this.volB.texture
    x.tB.value = this.ups[0].texture
    x.tD.value = this.main.depthTexture
    x.uNF.value.set(camera.near, camera.far)
    x.vpx.value.set(1 / this.volB.width, 1 / this.volB.height)
    x.px.value.set(1 / this.main.width, 1 / this.main.height)
    x.uAspect.value = this.size.x / this.size.y
    this.full(this.final, toTarget)
    r.setRenderTarget(null)
  }
}
