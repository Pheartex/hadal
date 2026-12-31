import { ClampToEdgeWrapping, IcosahedronGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, UnsignedByteType, Vector3, WebGLRenderTarget, BufferGeometry, BufferAttribute } from 'three'
import { NOISE } from '../render/glsl.js'

/**
 * Deep-sea silt is not sand. It is the shells of things that lived in the light and sank: foraminifera,
 * radiolaria, diatoms, and little pellets. Sixteen of them are marched once into an atlas
 * (normal.xy, shade, coverage) that every grain on the seabed is drawn with.
 *
 * One program per kind, one ray per pixel at three times the size, then a 3x3 average. As a single program with
 * the nine rays inside, Direct3D's compiler unrolled everything and a first visit waited 15 seconds for it.
 * uZero (always 0) keeps the loops loops.
 */
export function bakeShells(renderer, cell = 160) {
  const target = (n, mip) => new WebGLRenderTarget(n, n, { type: UnsignedByteType, format: RGBAFormat, minFilter: mip ? LinearMipmapLinearFilter : NearestFilter, magFilter: mip ? LinearFilter : NearestFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, generateMipmaps: mip, depthBuffer: false })
  const big = target(cell * 12, false), rt = target(cell * 4, true)
  const vertexShader = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }'
  const march = (KIND) => new ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader, defines: { KIND }, uniforms: { uZero: { value: 0 } },
    fragmentShader: /* glsl */ `${NOISE} varying vec2 vUv; uniform int uZero;
      float sd;
      mat3 rx(float a){ float c=cos(a),s=sin(a); return mat3(1,0,0,0,c,-s,0,s,c); } mat3 ry(float a){ float c=cos(a),s=sin(a); return mat3(c,0,s,0,1,0,-s,0,c); } mat3 rz(float a){ float c=cos(a),s=sin(a); return mat3(c,-s,0,s,c,0,0,0,1); }
      float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
      float cap(vec3 p,vec3 a,vec3 b,float r0,float r1){ vec3 q=p-a,d=b-a; float h=clamp(dot(q,d)/dot(d,d),0.,1.); return length(q-d*h)-mix(r0,r1,h); }
      vec3 fib(float i,float n){ float y=1.-2.*(i+.5)/n; float a=i*2.399963; float r=sqrt(1.-y*y); return vec3(cos(a)*r,y,sin(a)*r); }
      float map(vec3 p){
#if KIND==0
        { // foraminifer: chambers wound in a spiral, each bigger than the last
          float d=9.; float n=6.+floor(sd*2.5); for(float i=0.;i<9.;i++){ if(i>=n) break; float k=i-n+1.; float r=.47*exp(k*.17); float a=k*(1.18+.2*sd); vec3 c=vec3(cos(a),sin(a),0.)*r*.92; c.z=(.5-sd)*.10*k; d=smin(d,length(p-c)-r,.035); }
          vec3 q=p*17.; return d+.010*smoothstep(.3,.9,vn3(q)); }
#elif KIND==1
        { // radiolarian: a glass lattice with spines and a second ball inside
          vec3 n=normalize(p); float b=-1.; float N=62.+40.*sd; for(float i=0.;i<104.;i++){ if(i>=N) break; b=max(b,dot(n,fib(i,N))); }
          float hole=acos(min(b,1.))-(1.38/sqrt(N)); float L=length(p); float R=.60; float d=max(abs(L-R)-.034,-hole*R*.9);
          d=min(d,abs(L-.26)-.02+.03*step(b,.985)); for(float i=0.;i<11.;i++){ vec3 f=fib(i,11.); d=min(d,cap(p,f*.24,f*(.92+.06*sin(i*7.)),.030,.004)); } return d; }
#elif KIND==2
        { // centric diatom: a pillbox with rows of pores
          float r=length(p.xy); float a=atan(p.y,p.x); vec2 q=abs(vec2(r,p.z))-vec2(.84,.10); float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.035;
          float rays=.5+.5*cos(a*(26.+floor(sd*3.)*8.)); float rings=.5+.5*cos(r*52.); d+=.020*rays*rings*smoothstep(.12,.2,r)*smoothstep(.80,.7,r); d+=.03*smoothstep(.17,.10,r); return d; }
#else
        // pellets, splinters and broken plates
        if(sd<.25){ vec3 q=p/vec3(.80,.52,.52); return (length(q)-1.)*.5+.05*(vn3(p*5.)-.5); }
        if(sd<.5){ float d=9.; for(float i=0.;i<4.;i++){ vec3 f=fib(i,4.); d=min(d,cap(p,-f*.12,f*.92,.085,.012)); } return d; }
        if(sd<.75){ float L=length(p-vec3(0.,0.,-.35)); float d=abs(L-.86)-.045; d=max(d,.34-p.z+.16*vn3(p*6.)); d=max(d,length(p.xy)-.80+.22*vn3(p*4.+3.)); return d+.012*smoothstep(.4,.8,vn3(p*20.)); }
        return (length(p/vec3(.70,.78,.62))-1.)*.55+.12*(vn3(p*3.1+4.)-.5)+.03*(vn3(p*11.)-.5);
#endif
      }
      void main(){ vec2 g=vUv*4.; vec2 c=floor(g); vec2 q=(fract(g)*2.-1.)*1.06; sd=c.x*.25+.12;
        mat3 M=KIND==2?rx(.35+c.x*.31)*ry(.2*c.x):rx(.6+c.x*1.3)*ry(c.x*2.1+.4)*rz(c.x);
        vec3 o=M*vec3(q,1.6),d=M*vec3(0.,0.,-1.); float t=0.; bool hit=false;
        for(int i=uZero;i<110;i++){ float h=map(o+d*t); if(h<.0025){ hit=true; break; } t+=h*.7; if(t>3.2) break; }
        gl_FragColor=vec4(0.);
        if(hit){ vec3 p=o+d*t,n=vec3(0.);
          for(int i=uZero;i<6;i++){ vec3 e=vec3(float(i/2==0),float(i/2==1),float(i/2==2))*(i-(i/2)*2==0?1.:-1.); n+=e*map(p+e*.004); }
          n=normalize(n); float ao=0.; for(int i=uZero+1;i<5;i++){ float r=float(i)*.05; ao+=max(0.,r-map(p+n*r))/r; }
          ao=clamp(1.-ao*.28,.12,1.); if(KIND==1) ao*=mix(.30,1.,smoothstep(1.55,.95,t));
          n=n*M; gl_FragColor=vec4(n.xy*.5+.5,ao,1.); } }`,
  })
  const shrink = new ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader, uniforms: { t: { value: big.texture } },
    fragmentShader: /* glsl */ `varying vec2 vUv; uniform sampler2D t;
      void main(){ ivec2 b=ivec2(gl_FragCoord.xy)*3; vec4 s=vec4(0.); for(int y=0;y<3;y++) for(int x=0;x<3;x++){ vec4 c=texelFetch(t,b+ivec2(x,y),0); s+=vec4(c.xyz*c.a,c.a); }
        vec2 q=(fract(vUv*4.)*2.-1.)*1.06; vec2 rim=q/max(length(q),.001)*min(length(q),.95);
        gl_FragColor=vec4(s.a>0.?s.xyz/s.a:vec3(rim*.5+.5,.6),s.a/9.); }`,
  })
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1), rows = new Scene(), last = new Scene()
  for (let k = 0; k < 4; k++) { const m = new Mesh(new PlaneGeometry(2, 0.5).translate(0, -0.75 + k * 0.5, 0), march(k)); m.frustumCulled = false; rows.add(m) }
  const all = new Mesh(new PlaneGeometry(2, 2), shrink); all.frustumCulled = false; last.add(all)
  renderer.compile(rows, cam) // four programs handed over together: the driver builds them side by side
  renderer.setRenderTarget(big); renderer.render(rows, cam)
  renderer.setRenderTarget(rt); renderer.render(last, cam); renderer.setRenderTarget(null)
  big.dispose(); shrink.dispose(); for (const m of rows.children) m.material.dispose()
  return rt.texture
}

/** One radiolarian as real geometry, for the few that drift close to the lens. Returns the bars too, so the silt can build it large. */
export function radiolarian() {
  const pos = [], nor = [], idx = [], bars = []
  const tube = (a, b, r0, r1, sides = 5) => {
    bars.push([a.clone(), b.clone(), r0, r1])
    const d = b.clone().sub(a).normalize(), u = new Vector3(0, 1, 0).cross(d); if (u.lengthSq() < 0.01) u.set(1, 0, 0).cross(d); u.normalize(); const v = d.clone().cross(u), o = pos.length / 3
    for (const [c, r] of [[a, r0], [b, r1]]) for (let i = 0; i < sides; i++) { const t = (i / sides) * 6.28318, x = Math.cos(t), y = Math.sin(t), n = u.clone().multiplyScalar(x).addScaledVector(v, y); pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r); nor.push(n.x, n.y, n.z) }
    for (let i = 0; i < sides; i++) { const j = (i + 1) % sides; idx.push(o + i, o + sides + i, o + j, o + j, o + sides + i, o + sides + j) }
  }
  // the lattice is the dual of a subdivided icosahedron: hexagons, and the twelve pentagons nature cannot avoid
  const cage = (detail, R, w) => {
    const g = new IcosahedronGeometry(1, detail).attributes.position, E = new Map(), key = (i) => [0, 1, 2].map((k) => Math.round(g.getComponent(i, k) * 1e3)).join()
    for (let f = 0; f < g.count; f += 3) {
      const c = new Vector3(); for (let k = 0; k < 3; k++) c.add(new Vector3().fromBufferAttribute(g, f + k)); c.normalize()
      for (let k = 0; k < 3; k++) { const a = key(f + k), b = key(f + ((k + 1) % 3)), e = a < b ? a + '|' + b : b + '|' + a; if (E.has(e)) tube(E.get(e).multiplyScalar(R), c.clone().multiplyScalar(R), w, w); else E.set(e, c.clone()) }
    }
  }
  cage(3, 0.62, 0.017); cage(1, 0.27, 0.013)
  // six main spines on three axes, the way Hexacontium carries them, and a fur of short ones
  ;[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach((a, i) => { const v = new Vector3(...a); tube(v.clone().multiplyScalar(0.26), v.clone().multiplyScalar(0.62), 0.014, 0.034); tube(v.clone().multiplyScalar(0.61), v.clone().multiplyScalar(0.80), 0.052, 0.034); tube(v.clone().multiplyScalar(0.80), v.clone().multiplyScalar(i === 3 ? 2.05 : 1.35 + 0.12 * i), 0.034, 0.002) })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2)); g.setIndex(idx)
  return { geometry: g, bars }
}
