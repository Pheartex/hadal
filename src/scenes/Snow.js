import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three'
import { VLIB } from '../render/material.js'
import { env } from '../render/env.js'

/** Marine snow. Dead plankton, mostly. It is only there where light finds it. */
export class Snow {
  constructor({ scene, app }) {
    this.app = app
    const N = (this.count = 9000), a = new Float32Array(N * 3)
    for (let i = 0; i < N * 3; i++) a[i] = Math.random()
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(a, 3))
    this.u = { ...env, uPx: { value: 800 }, uDrift: { value: new Vector3() } }
    this.points = new Points(g, new ShaderMaterial({
      name: 'snow', uniforms: this.u, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `${VLIB} uniform float uPx; uniform vec3 uDrift; varying vec3 vC; varying float vS; varying float vK;
        void main(){ vec3 B=vec3(34.,26.,34.);
          vec3 h=h33(position*917.3); vec3 q=position*B+uDrift; q+=.35*vec3(sin(uTime*.31+h.x*40.),sin(uTime*.23+h.y*40.),cos(uTime*.27+h.z*40.));
          vec3 P=cameraPosition+mod(q-cameraPosition,B)-B*.5;
          vec4 mv=viewMatrix*vec4(P,1.); float z=-mv.z; float sz=mix(.006,.022,h.x*h.x*h.x)*(h.y>.985?2.4:1.);
          vec3 v=P-uLampPos; float d=length(v); float cone=lampProfile(dot(v/d,uLampDir));
          float sh=cone>.01?(uShadowP.x>1.5?1.:shadowTap(P)):0.;
          vec3 c=uLampCol*cone*sh/(1.+d*d*.012)*.34;
          vec3 fv=uFillPos-P; c+=uFillCol*.25/(1.+.03*dot(fv,fv));
          c+=(uSunCol*.5+uSkyAmb*.6)*downwell(P.y)*(P.y<0.?1.:0.)*.42;
          // disturbed plankton answers in blue
          float tw=smoothstep(.93,1.,sin(uTime*(.6+h.z*1.6)+h.y*80.)); c+=vec3(.05,.38,1.)*uBio*tw*step(.72,h.x)*2.2;
          float fade=smoothstep(.25,1.3,z)*(1.-smoothstep(12.,17.,length(P-cameraPosition))); 
          float px=sz*uPx/max(z,.1); float k=min(1.,px/1.5); vK=k*k; px=max(px,1.5);
          vS=smoothstep(3.,16.,px); vC=c*fade*vK*mix(1.,.30,vS)*exp(-uAbs*z)*step(P.y,-.35);
          gl_PointSize=min(px,46.); gl_Position=projectionMatrix*mv; if(max(vC.r,max(vC.g,vC.b))<.0006) gl_Position=vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: `varying vec3 vC; varying float vS; void main(){ vec2 p=gl_PointCoord*2.-1.; float r=length(p); float a=mix(exp(-r*r*3.),smoothstep(1.,.72,r)*(.7+.3*r),vS)*step(r,1.); gl_FragColor=vec4(vC*a,1.); }`,
    }))
    this.points.frustumCulled = false
    this.points.renderOrder = 40
    scene.add(this.points)
  }

  update(s, cam, dt) {
    this.points.visible = s > 2.2
    this.u.uPx.value = (this.app.pipe.main?.height ?? 800) / (2 * Math.tan((cam.fov * Math.PI) / 360))
    this.u.uDrift.value.y -= dt * 0.12
    this.u.uDrift.value.x += dt * 0.05
  }
}
