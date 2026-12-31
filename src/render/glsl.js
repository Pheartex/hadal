// Shared GLSL. Every material in the site is lit, shadowed and fogged by these functions, so the
// concrete, the machine, the bones and the animals all sit in the same water.

export const NOISE = /* glsl */ `
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float vn3(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
`

/** Uniform declarations of the shared environment (see render/env.js). */
export const ENV_U = /* glsl */ `
uniform float uTime;
uniform vec3 uSunDir, uSunCol, uSkyAmb, uSunAbs;
uniform vec3 uZenith, uHorizon;
uniform float uAirDen;
uniform vec3 uFogUp, uFogMid, uFogDn, uAbs;
uniform float uFogDen;
uniform vec3 uLampPos, uLampDir, uLampCol; uniform vec4 uLampP; // cosIn, cosOut, falloff, extinction
uniform vec3 uFillPos, uFillCol, uRimCol; uniform vec3 uRimDir;
uniform sampler2D uShadowTex; uniform mat4 uShadowMat; uniform vec4 uShadowP; // mode(0 off,1 lamp,2 sun), texel, bias, far
uniform sampler2D uTexNoise, uTexLace;
uniform float uBio;
uniform float uCaustic;
`

export const MEDIUM = /* glsl */ `
vec3 skyColor(vec3 d){
  float y=max(d.y,0.);
  vec3 c=mix(uHorizon,uZenith,pow(y,.42));
  float s=max(dot(d,uSunDir),0.);
  vec2 q=d.xz/(y+.12);
  float n=texture2D(uTexNoise,q*.035+uTime*.0006).r*.65+texture2D(uTexNoise,q*.11-uTime*.001).g*.35;
  float cl=smoothstep(.38,.72,n);
  c=mix(c,c*mix(vec3(.72,.76,.8),vec3(1.16,1.12,1.05),n),smoothstep(.0,.3,y)*.85);
  float halo=pow(s,6.)*.22+pow(s,40.)*.45+pow(s,420.)*1.6;
  c+=uSunCol*halo*(1.-.45*cl*smoothstep(0.,.2,y));
  return c;
}
vec3 inscatter(vec3 d){
  return d.y>0.?mix(uFogMid,uFogUp,pow(d.y,1.25)):mix(uFogMid,uFogDn,pow(-d.y,.55));
}
// light that travelled from the surface down to height y (metres, negative below water)
vec3 downwell(float y){ return exp(uSunAbs*min(y,0.)); }

vec3 airFog(vec3 col,vec3 d,float dist){
  float f=1.-exp(-uAirDen*dist);
  vec3 fd=normalize(vec3(d.x,max(d.y,0.)*.4,d.z));
  float s=max(dot(fd,uSunDir),0.);
  vec3 fc=uHorizon+uSunCol*(pow(s,6.)*.2+pow(s,40.)*.25);
  return mix(col,fc,f);
}
vec3 waterFog(vec3 col,vec3 d,float dist){
  vec3 ins=inscatter(d);
  return col*exp(-uAbs*dist)+ins*(1.-exp(-uFogDen*dist));
}
// fraction of the view segment that runs below the sea level
float underFrac(float yc,float yp){
  if(yc<0.&&yp<0.) return 1.;
  if(yc>=0.&&yp>=0.) return 0.;
  float t=yc/(yc-yp);
  return yc<0.?t:1.-t;
}
vec3 medium(vec3 col,vec3 P){
  vec3 v=P-cameraPosition; float dist=length(v); vec3 d=v/dist;
  float fu=underFrac(cameraPosition.y,P.y);
  if(fu>=1.) return waterFog(col,d,dist);
  if(fu<=0.) return airFog(col,d,dist);
  if(cameraPosition.y>=0.) return airFog(waterFog(col,d,dist*fu),d,dist*(1.-fu));
  return waterFog(airFog(col,d,dist*(1.-fu)),d,dist*fu);
}
`

export const TAP = /* glsl */ `
float lampProfile(float c){ return smoothstep(uLampP.y,uLampP.x,c)+.17*smoothstep(.36,.90,c); }
float shadowTap(vec3 P){
  if(uShadowP.x<.5) return 1.;
  vec4 q=uShadowMat*vec4(P,1.); vec3 c=q.xyz/q.w*.5+.5;
  if(q.w<=0.||c.x<.002||c.y<.002||c.x>.998||c.y>.998||c.z>1.) return 1.;
  float dref=uShadowP.x<1.5?distance(P,uLampPos):c.z*uShadowP.w;
  return step(dref-uShadowP.z,texture2D(uShadowTex,c.xy).r);
}
`

export const LIGHT = TAP + /* glsl */ `
float shadow(vec3 P,vec3 N,vec3 L){
  if(uShadowP.x<.5) return 1.;
  float d0=uShadowP.x<1.5?distance(P,uLampPos):40.;
  P+=N*(.012+.0022*d0)*(uShadowP.x<1.5?1.:3.);
  vec4 q=uShadowMat*vec4(P,1.); vec3 c=q.xyz/q.w*.5+.5;
  if(q.w<=0.||c.x<.002||c.y<.002||c.x>.998||c.y>.998||c.z>1.) return 1.;
  float dref=uShadowP.x<1.5?distance(P,uLampPos):c.z*uShadowP.w;
  float a=ign(gl_FragCoord.xy)*6.2831, s=0.;
  mat2 r=mat2(cos(a),sin(a),-sin(a),cos(a));
  for(int i=0;i<8;i++){
    float fi=float(i); float rr=sqrt((fi+.5)/8.); float th=fi*2.39996;
    vec2 o=r*vec2(cos(th),sin(th))*rr*uShadowP.y*1.9;
    s+=step(dref-uShadowP.z,texture2D(uShadowTex,c.xy+o).r);
  }
  return s/8.;
}
float caustic(vec3 P){
  vec2 q=P.xz-uSunDir.xz/max(uSunDir.y,.25)*P.y;
  float a=texture2D(uTexLace,q*.085+uTime*vec2(.011,.007)).r;
  float b=texture2D(uTexLace,q*.067-uTime*vec2(.009,.012)+.37).r;
  return min(a,b);
}
float ggx(float nh,float r){ float a=r*r,a2=a*a; float d=nh*nh*(a2-1.)+1.; return a2/(3.14159*d*d); }
float vis(float nv,float nl,float r){ float k=(r+1.)*(r+1.)*.125; return .25/((nv*(1.-k)+k)*(nl*(1.-k)+k)); }
vec3 fres(vec3 f0,float x){ return f0+(1.-f0)*pow(clamp(1.-x,0.,1.),5.); }

struct Surf{ vec3 alb; vec3 N; float rough; float metal; float ao; vec3 emit; float wrap; vec3 trans; };

vec3 brdf(Surf s,vec3 V,vec3 L,vec3 rad,float sh){
  float nlr=dot(s.N,L); float nl=max(nlr,0.);
  float dl=max((nlr+s.wrap)/(1.+s.wrap),0.);
  vec3 H=normalize(L+V); float nv=max(dot(s.N,V),.02),nh=max(dot(s.N,H),0.);
  vec3 f0=mix(vec3(.04),s.alb,s.metal);
  vec3 F=fres(f0,max(dot(H,V),0.));
  float r=clamp(s.rough,.06,1.);
  vec3 sp=F*ggx(nh,r)*vis(nv,max(nl,.001),r)*nl;
  vec3 di=s.alb*(1.-s.metal)*(1.-F)*.31831*dl;
  // light coming through thin, wet tissue
  float tr=pow(max(dot(V,-normalize(L+s.N*.35)),0.),2.5);
  return rad*sh*(di+min(sp,vec3(12.))+s.trans*(tr*.9+.12*max(-nlr,0.)));
}
// what a glossy surface mirrors at P: water or sky, Snell's window, and two studio-like cards
vec3 envSpec(vec3 R,float r,vec3 P){
  vec3 c;
  if(P.y>0.){ c=mix(skyColor(R.y<0.?vec3(R.x,.02,R.z):R),mix(uHorizon,uZenith,.5),r*.8); if(R.y<0.) c*=mix(.22,1.,smoothstep(-.35-r,.1+r,R.y)); }
  else{
    c=inscatter(R);
    c+=(uZenith+uHorizon)*.6*downwell(P.y)*smoothstep(.62-r*.6,.74+r*.5,R.y);
  }
  vec3 Lf=normalize(uFillPos-P);
  float df=1./(1.+.012*dot(uFillPos-P,uFillPos-P));
  float e0=mix(.93,.2,r);
  c+=uFillCol*df*smoothstep(e0,mix(.965,1.,r),dot(R,Lf))*mix(1.5,.35,r);
  c+=uRimCol*smoothstep(e0-.08,mix(.95,1.,r),dot(R,uRimDir))*mix(1.2,.35,r);
  return c;
}
vec3 shade(Surf s,vec3 P){
  vec3 V=normalize(cameraPosition-P);
  vec3 f0=mix(vec3(.04),s.alb,s.metal);
  vec3 col=vec3(0.);
  vec3 dw=downwell(P.y);
  // sun and sky, filtered by the water above
  if(dw.b>.002){
    float sh=uShadowP.x>1.5?shadow(P,s.N,uSunDir):1.;
    vec3 sun=uSunCol*dw;
    vec3 L=uSunDir;
    if(P.y<0.){ L=normalize(uSunDir+vec3(0.,1.1,0.)); sun*=mix(1.,.35+caustic(P)*3.2,uCaustic*exp(P.y*.028)); }
    col+=brdf(s,V,L,sun*3.14159,sh);
    float up=s.N.y*.5+.5;
    vec3 amb=mix(uSkyAmb*.28*(P.y<0.?vec3(.7,1.,1.1):vec3(.75,.85,.9)),uSkyAmb,up)*dw;
    col+=amb*s.alb*(1.-s.metal)*s.ao+s.trans*amb*.35;
  }
  // lamp
  vec3 v=P-uLampPos; float d=length(v); vec3 L=-v/d;
  float cone=lampProfile(dot(-L,uLampDir));
  if(cone>.0005&&uLampCol.g>.0005){
    float at=cone/(1.+d*d*uLampP.z);
    col+=brdf(s,V,L,uLampCol*at*exp(-uAbs*d*uLampP.w),uShadowP.x>.5&&uShadowP.x<1.5?shadow(P,s.N,L):1.);
  }
  // soft fill that rides with the camera, and a rim card
  vec3 fv=uFillPos-P; float fd2=dot(fv,fv);
  Surf q=s; q.wrap=max(s.wrap,.35); q.rough=max(s.rough,.42);
  col+=brdf(q,V,normalize(fv),uFillCol*2.2/(1.+.012*fd2),mix(.35,1.,s.ao));
  col+=brdf(q,V,uRimDir,uRimCol*1.6,s.ao);
  // ambient water
  col+=(inscatter(s.N)*.55)*s.alb*(1.-s.metal)*s.ao*(P.y<0.?1.:0.);
  vec3 R=reflect(-V,s.N);
  float nv=max(dot(s.N,V),0.);
  vec3 F=f0+(max(vec3(1.-s.rough),f0)-f0)*pow(1.-nv,5.);
  col+=envSpec(R,s.rough,P)*F*mix(s.ao,1.,.25)*mix(1.,.55,s.rough);
  return col+s.emit;
}
`

/** Triplanar sampling of the baked (nx, ny, height, extra) material textures. */
export const TRIPLANAR = /* glsl */ `
vec4 triW(vec3 n){ vec3 w=pow(abs(n),vec3(5.)); return vec4(w/(w.x+w.y+w.z),0.); }
vec4 tri(sampler2D t,vec3 p,vec3 n,float s,float k,out vec3 N){
  vec3 w=triW(n).xyz;
  vec4 a=texture2D(t,p.zy*s),b=texture2D(t,p.xz*s),c=texture2D(t,p.xy*s);
  vec2 ta=(a.xy*2.-1.)*k,tb=(b.xy*2.-1.)*k,tc=(c.xy*2.-1.)*k;
  N=normalize(n+vec3(0.,ta.y,ta.x)*w.x+vec3(tb.x,0.,tb.y)*w.y+vec3(tc.x,tc.y,0.)*w.z);
  return a*w.x+b*w.y+c*w.z;
}
`
