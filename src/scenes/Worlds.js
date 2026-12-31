import { AdditiveBlending, BufferAttribute, BufferGeometry, CustomBlending, CylinderGeometry, DoubleSide, Group, InstancedMesh, BoxGeometry, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LIB, surfaceMaterial } from '../render/material.js'
import { CASTER } from '../render/Pipeline.js'
import { env } from '../render/env.js'
import { AT, bump, clamp, damp, smooth } from '../data/timeline.js'

export const R = 4.6
export const WORLD_AT = [13.75, 14.75, 15.75]
export const WORLD_POS = [[0, -528, -100], [0, -548, -100], [0, -568, -100], [0, -588, -100]].map((p) => new Vector3(...p))

// ── three small worlds, ray-marched inside a unit sphere. Everything in them is a formula.
const COMMON = /* glsl */ `
uniform vec2 uPtr; uniform float uYaw,uShake; varying vec3 vP; uniform vec3 uC; uniform float uIn,uLive;
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float N2(vec2 p){ return texture2D(uTexNoise,p).r; }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float box(vec3 p,vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.); }
`
const STORM = /* glsl */ `
#define LP vec3(.10,.262,-.06)
float wv(vec2 p){ float h=0.,a=.075,f=3.4; mat2 m=mat2(1.6,1.2,-1.2,1.6); float t=uTime*.75; vec2 q=p; for(int i=0;i<4;i++){ vec2 w=q*f+t; w+=N2(q*.35*f/3.4+t*.01)*2.2; vec2 s=1.-abs(sin(w)),c=abs(cos(w)); s=mix(s,c,s); h+=a*(1.-pow(s.x*s.y,.62)); q=m*q*.62; a*=.44; t*=1.25; f*=1.05; } return h; }
float sea(vec2 p){ return -.36+wv(p)*1.25; }
float rock(vec3 p){ vec3 q=p-vec3(.10,-.30,-.06); float d=length(q*vec3(1.,1.25,1.1))-.20; return (d+.05*(N2(p.xz*1.1+p.y*.6)-.5)+.03*abs(sin(p.y*46.+p.x*9.))*.35)*.7; }
float tower(vec3 p){ vec3 q=p-vec3(.10,0.,-.06); float r=length(q.xz); float w=mix(.050,.034,clamp((q.y+.14)/.38,0.,1.)); float d=max(r-w,abs(q.y-.03)-.20); d=min(d,max(r-.050,abs(q.y-.232)-.006)); d=min(d,max(r-.026,abs(q.y-.268)-.032)); d=min(d,max(r-(.036-max(q.y-.302,0.)*1.1),abs(q.y-.316)-.016)); return d; }
vec3 world(vec3 ro,vec3 rd,float t0,float t1){
  float ang=uTime*.55+uPtr.x*2.6*uLive; vec3 B=vec3(cos(ang),-.045,sin(ang)); B=normalize(B);
  float fl=step(.984,h11(floor(uTime*5.)))*step(.3,fract(uTime*5.)); vec3 sky0=vec3(.050,.066,.080),sky1=vec3(.24,.29,.31);
  float t=t0; float hit=0.; vec3 p; float acc=0.;
  for(int i=0;i<70;i++){ p=ro+rd*t; float ds=(p.y-sea(p.xz))*.55; float d=min(ds,min(rock(p),tower(p))); if(d<.0015*(1.+t)){ hit=1.; break; } t+=max(d,.0025); if(t>t1){ t=t1; break; } }
  if(ro.y+rd.y*t0<sea((ro+rd*t0).xz)){ vec3 a=ro+rd*t0; float dp=sea(a.xz)-a.y; float cs=texture2D(uTexLace,a.xz*.8+uTime*.02).r; vec3 w=mix(vec3(.050,.140,.135),vec3(.004,.016,.024),smoothstep(0.,.42,dp)); w+=vec3(.10,.20,.18)*cs*exp(-dp*7.)+vec3(.6,.7,.7)*exp(-dp*90.)*.35; float bub=smoothstep(.93,1.,texture2D(uTexNoise,a.xy*1.4+vec2(0.,-uTime*.03)).b*1.45)*exp(-dp*6.); return w+bub*.12; }
  p=ro+rd*t; vec3 e=ro+rd*t1; float cl=N2(e.xz*.45+uTime*.012)*.6+N2(e.xz*1.2-uTime*.02+e.y*.3)*.4; vec3 sky=mix(sky1,sky0,smoothstep(-.1,.75,e.y)); sky*=.45+1.1*cl; sky+=fl*vec3(.65,.75,.95)*smoothstep(.45,.8,cl);
  vec3 col=sky; 
  if(hit>.5){ vec3 L=LP-p; float ld=length(L); vec3 l=L/ld; float a=max(dot(normalize(-L.xz+1e-4),normalize(B.xz)),0.); float bm=pow(a,70.)*1.7+pow(max(dot(normalize(-L.xz+1e-4),-normalize(B.xz)),0.),70.)*1.2; vec3 lampc=vec3(1.,.82,.52)*bm*1.6/(1.+ld*2.);
    if(tower(p)<rock(p)&&tower(p)<.004){ vec3 q=p-vec3(.10,0.,-.06); vec3 n=normalize(vec3(q.x,0.,q.z)); vec3 c=mix(vec3(.62,.60,.56),vec3(.42,.055,.035),step(.5,fract(q.y*7.6+.1))); if(q.y>.238) c=vec3(.07); float dif=.35+.65*max(dot(n,normalize(vec3(-.4,.2,.6))),0.); col=c*(sky1*dif*1.6+fl); if(q.y>.238&&q.y<.300) col=vec3(3.4,2.5,1.4); }
    else if(rock(p)<p.y-sea(p.xz)){ vec2 E=vec2(.004,0.); vec3 n=normalize(vec3(rock(p+E.xyy)-rock(p-E.xyy),rock(p+E.yxy)-rock(p-E.yxy),rock(p+E.yyx)-rock(p-E.yyx))); col=vec3(.055,.056,.055)*(sky1*3.*(.5+.5*n.y)+fl+lampc); float wt=smoothstep(.05,.0,p.y-sea(p.xz)); col+=wt*sky1*.5; }
    else { float E=.0035*(1.+t); float h=sea(p.xz); vec3 n=normalize(vec3(h-sea(p.xz+vec2(E,0.)),E,h-sea(p.xz+vec2(0.,E)))); float f=pow(1.-max(dot(n,-rd),0.),4.); vec3 r=reflect(rd,n); vec3 rs=mix(sky1*1.15,sky0,clamp(r.y,0.,1.)); col=mix(vec3(.012,.034,.036)+vec3(.02,.075,.065)*smoothstep(-.30,-.10,p.y),rs,f*.85+.05); 
      float fo=smoothstep(-.175,-.115,h+.035*N2(p.xz*3.))+smoothstep(.05,.0,rock(p))*.9; col=mix(col,vec3(.55,.60,.60)*(.75+fl),clamp(fo,0.,1.)*(.35+.65*texture2D(uTexLace,p.xz*1.7+uTime*.03).g)); col+=lampc*(.10+.9*f+.4*fo)*.55+fl*.12*f; }
    col=mix(col,sky1*.62,1.-exp(-t*t*.20)); }
  // the light itself, as two bars in the rain
  for(int k=0;k<2;k++){ vec3 b=k==0?B:-B; vec3 w=ro-LP; float bb=dot(rd,b),d1=dot(rd,w),e1=dot(b,w); float den=1.-bb*bb; float s=(e1-bb*d1)/max(den,.002); s=clamp(s,0.,1.25); float tt=clamp(dot(LP+b*s-ro,rd),t0,t); s=clamp(dot(ro+rd*tt-LP,b),0.,1.25); float dd=length(ro+rd*tt-LP-b*s); float w2=.010+.085*s; float I=exp(-dd*dd/(w2*w2))/(1.+s*4.5); I*=1.+3.*pow(max(dot(rd,-b),0.),12.); col+=vec3(1.,.83,.55)*I*(k==0?.85:.55); }
  float gl=length(cross(LP-ro,rd)); if(dot(LP-ro,rd)<t+.02) col+=vec3(1.,.75,.4)*.0009/(gl*gl+.0006);
  vec2 rn=vec2(atan(rd.x,rd.z)*36.,rd.y*5.+uTime*3.4); float rr=smoothstep(.965,1.,h21(floor(rn*vec2(2.4,1.)))*(.7+.3*fract(rn.y))); col+=rr*sky1*.20;
  return col; }
`
const NOON = /* glsl */ `
float dune(vec2 p){ vec2 q=p; q.x+=.13*sin(p.y*3.1+1.); float a=q.x*4.6+.8*N2(p*.22); float s=sin(a); float w=s>0.?1.-pow(1.-s,1.6):-pow(-s,1.3)*.6; return -.38+.070*w+.10*N2(p*.16+.3)+.015*sin(p.x*13.+p.y*5.); }
float hull(vec3 p){ p-=vec3(-.02,-.205,.02); p.xz=rot(.55)*p.xz; p.xy=rot(-.17)*p.xy; p.yz=rot(.20)*p.yz; float x=p.x; float w=.082*(1.-pow(abs(clamp(x/.36,-1.,1.)),2.6))*(.62+.38*smoothstep(-.09,.05,p.y))+.003; float top=.045+.085*pow(max(x/.34,0.),2.)+.02*pow(max(-x/.34,0.),2.); float d=max(abs(p.z)-w,max(p.y-top,-.095-p.y)); d=max(d,abs(x)-.335); d=max(d,-max(abs(p.z)-w+.007,-(p.y-top+.022)));
  float c=box(p-vec3(-.17,.105,0.),vec3(.060,.052,.045)); c=max(c,-box(p-vec3(-.13,.125,0.),vec3(.03,.014,.06))); c=min(c,box(p-vec3(-.175,.175,0.),vec3(.042,.026,.034))); d=min(d,c); d=min(d,max(length(p.xz-vec2(-.215,0.))-.013,abs(p.y-.20)-.06)); d=min(d,max(length(p.xz-vec2(.07,0.))-.0045,abs(p.y-.16)-.16)); 
  vec3 q=p-vec3(.07,.30,0.); q.xy=rot(.95)*q.xy; d=min(d,max(length(q.xz)-.0035,abs(q.y+.10)-.13)); return d*.75; }
float mapN(vec3 p){ return min((p.y-dune(p.xz))*.62,hull(p)); }
vec3 world(vec3 ro,vec3 rd,float t0,float t1){
  float az=2.45-uPtr.x*1.5*uLive+.12*sin(uTime*.1),el=clamp(.36+uPtr.y*.34*uLive,.06,.95); vec3 S=normalize(vec3(cos(az)*cos(el),sin(el),sin(az)*cos(el)));
  float lo=smoothstep(.5,.05,el); vec3 sunc=mix(vec3(1.9,1.65,1.30),vec3(2.1,.92,.36),lo); vec3 hz=mix(vec3(.80,.74,.62),vec3(.95,.52,.28),lo),zn=mix(vec3(.17,.36,.62),vec3(.20,.24,.42),lo);
  float t=t0,hit=0.; vec3 p; for(int i=0;i<80;i++){ p=ro+rd*t; float d=mapN(p); if(d<.0009*(1.+t)){ hit=1.; break; } t+=max(d,.0018); if(t>t1){ t=t1; break; } }
  { vec3 a=ro+rd*t0; float dp=dune(a.xz)-a.y; if(dp>0.){ float l=a.y*1.+.05*N2(a.xz*.5)+.02*N2(a.xz*2.1); float b=fract(l*15.); vec3 c=mix(vec3(.50,.27,.12),vec3(.70,.45,.22),smoothstep(.2,.8,h11(floor(l*15.)))); c*=.72+.28*smoothstep(0.,.14,b); c*=.85+.3*texture2D(uTexNoise,a.xy*3.).b; float st=smoothstep(.70,.76,texture2D(uTexNoise,a.xy*.9+.3).g); c=mix(c,vec3(.30,.27,.24),st*.7); return c*mix(.62,.10,smoothstep(0.,.6,dp))*(.6+.4*lo+.35); } }
  p=ro+rd*t; vec3 e=normalize(ro+rd*t1); vec3 sky=mix(hz,zn,smoothstep(-.12,.62,e.y)); float sd=max(dot(normalize(e+S*.0),S),0.); sky+=sunc*(pow(sd,900.)*9.+pow(sd,60.)*.35+pow(sd,7.)*.16); float ci=smoothstep(.50,.80,N2(e.xz*vec2(.28,.9)/(e.y+.5)+.2)); sky=mix(sky,hz*1.15,ci*.30*smoothstep(.1,.5,e.y)); vec3 col=sky;
  if(hit>.5){ float E=.0022*(1.+t); vec2 k=vec2(E,0.); vec3 n; vec3 alb; bool sh_=hull(p)<(p.y-dune(p.xz))*.62;
    if(sh_){ n=normalize(vec3(hull(p+k.xyy)-hull(p-k.xyy),hull(p+k.yxy)-hull(p-k.yxy),hull(p+k.yyx)-hull(p-k.yyx))); float r=N2(p.xy*2.2+p.z)*.6+N2(p.zy*5.)*.4; alb=mix(vec3(.30,.115,.050),vec3(.13,.21,.22),smoothstep(.47,.60,r)); alb=mix(alb,vec3(.52,.48,.42),smoothstep(.56,.66,N2(p.zy*3.1+.3))*step(-.10,p.y)); }
    else { float h=dune(p.xz); n=normalize(vec3(h-dune(p.xz+k),E,h-dune(p.xz+k.yx))); float rp=sin((p.x*.9+p.z*.28+.03*N2(p.xz*2.)*6.)*150.); float fd=smoothstep(1.4,.3,t); n=normalize(n+vec3(.16,0.,.05)*rp*fd*(1.-smoothstep(.75,1.,1.-n.y))); alb=mix(vec3(.62,.36,.17),vec3(.74,.50,.27),N2(p.xz*1.3)); }
    float s=1.,q=.012; for(int i=0;i<26;i++){ float d=mapN(p+n*.004+S*q); s=min(s,14.*d/q); q+=clamp(d,.008,.07); if(s<.01||q>1.2)break; } s=clamp(s,0.,1.); 
    float nl=max(dot(n,S),0.); float ao=clamp(mapN(p+n*.05)/.04,.25,1.); col=alb*(sunc*nl*s+mix(hz,zn,.55)*(.40+.25*n.y)*ao+sunc*.09*max(-dot(n,S),0.)); 
    float g=pow(max(dot(reflect(rd,n),S),0.),24.)*s; col+=sunc*g*(sh_?.10:.03); col=mix(col,sky*.55+hz*.5,1.-exp(-t*t*.12)); }
  float dst=N2(vec2(p.x*1.4-uTime*.05,p.z*.8)); col=mix(col,hz,.10*smoothstep(-.22,-.36,p.y)*dst*hit);
  return col; }
`
const WINTER = /* glsl */ `
float hill(vec2 p){ return -.40+.17*N2(p*.21+.55)+.045*sin(p.x*5.+1.5)*sin(p.y*4.)+.07*smoothstep(.35,.9,length(p)); }
float tree(vec3 p,float s){ p/=s; float r=length(p.xz); float d=max(r-.012,abs(p.y-.02)-.05); for(int i=0;i<4;i++){ float y=p.y-.055-float(i)*.052; float w=.080-.016*float(i); float ang=atan(p.z,p.x); float c=max(dot(vec2(r+.006*sin(ang*9.+float(i)*2.),y),vec2(.80,.60))-w*.80,-y); d=min(d,c); } return d*s*.8; }
float cab(vec3 p,out float w){ p-=vec3(.09,hill(vec2(.09,.10))+.055,.10); p.xz=rot(-.5)*p.xz; float b=box(p,vec3(.105,.060,.078)); vec3 q=p-vec3(0.,.060,0.); q.z=abs(q.z); float rf=max(dot(q.yz,vec2(.80,.60))-.052,-q.y); rf=max(rf,abs(p.x)-.120); float ch=box(p-vec3(.06,.13,.02),vec3(.014,.045,.014)); w=max(step(abs(abs(p.x-.0)-.045),.021)*step(abs(p.y+.002),.021)*step(.07,p.z),step(abs(p.z),.020)*step(abs(p.y),.022)*step(.098,abs(p.x))); w+=rf<b?10.:0.; return min(min(b,rf),ch); }
vec2 cid(vec2 p){ return floor(p/.19); }
// the way from the lens to the cabin door stays clear
bool glade(vec2 q){ vec2 a=vec2(.07,.10),b=rot(.35)*vec2(0.,.86)-a; float k=clamp(dot(q-a,b)/dot(b,b),0.,1.); return length(q-a-b*k)<mix(.13,.42,k); }
float trees(vec3 p){ vec2 c=cid(p.xz); float d=.09; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=c+vec2(x,y); vec2 h=h22(g+7.); vec2 q=(g+.25+.5*h)*.19; float r=length(q-vec2(.07,.10)); if(r<.25||length(q)>.86||h21(g+3.)<.30||glade(q)) continue; d=min(d,tree(p-vec3(q.x,hill(q),q.y),.62+.75*h.x)); } return d; }
vec3 world(vec3 ro,vec3 rd,float t0,float t1){
  float t=t0,hit=0.; vec3 p; float w; for(int i=0;i<74;i++){ p=ro+rd*t; float d=min((p.y-hill(p.xz))*.75,cab(p,w)); if(p.y<.12) d=min(d,trees(p)); if(d<.0011*(1.+t)){ hit=1.; break; } t+=max(d,.002); if(t>t1){ t=t1; break; } }
  { vec3 a=ro+rd*t0; float dp=hill(a.xz)-a.y; if(dp>0.){ vec3 c=mix(vec3(.105,.075,.055),vec3(.055,.045,.04),smoothstep(.05,.4,dp)); float n=texture2D(uTexNoise,a.xy*1.6).g; c*=.6+.9*n; float rk=smoothstep(.60,.66,texture2D(uTexNoise,a.xy*1.1+.5).r); c=mix(c,vec3(.13,.135,.14),rk); c=mix(vec3(.62,.72,.84)*.55,c,smoothstep(.030,.045,dp+.02*(n-.5))); return c*mix(1.,.25,smoothstep(0.,.5,dp)); } }
  p=ro+rd*t; vec3 e=normalize(ro+rd*t1); vec3 sky=mix(vec3(.050,.085,.135),vec3(.006,.012,.034),smoothstep(-.1,.6,e.y));
  vec2 sp=e.xz/(e.y+.35)*22.; float st=smoothstep(.988,1.,h21(floor(sp)))*smoothstep(.45,.1,length(fract(sp)-.5)); sky+=st*(.4+.6*sin(uTime*2.+h21(floor(sp))*90.))*.7*step(.05,e.y);
  // aurora: two folded curtains
  for(int k=0;k<2;k++){ float fk=float(k); float az=atan(e.x,e.z); vec2 cz=e.xz/max(length(e.xz),1e-4); float f=.42+.15*fk+.13*sin(az*2.+uTime*.13+fk*2.)+.10*(N2(cz*.11+vec2(fk*.4,uTime*.008))-.5)*2.; float d=e.y-f; float ray=.45+.75*texture2D(uTexNoise,cz*.62+vec2(uTime*.012+fk*.37,.3)).g; float I=(d>0.?exp(-d*5.2):exp(d*42.))*ray; sky+=I*mix(vec3(.07,.95,.42),vec3(.52,.16,.85),clamp(d*3.4,0.,1.))*.62*smoothstep(.0,.3,e.y); }
  vec3 col=sky; vec3 cw=vec3(.09,hill(vec2(.09,.10))+.055,.10);
  if(hit>.5){ vec2 E=vec2(.0025*(1.+t),0.); float cw_=cab(p,w); float th=trees(p),hh=(p.y-hill(p.xz))*.75; vec3 n,alb; float em=0.; vec3 M=normalize(vec3(-.5,.62,.35));
    if(cw_<th&&cw_<hh){ float ww; n=normalize(vec3(cab(p+E.xyy,ww)-cab(p-E.xyy,ww),cab(p+E.yxy,ww)-cab(p-E.yxy,ww),cab(p+E.yyx,ww)-cab(p-E.yyx,ww))); alb=w>5.?vec3(.78):vec3(.17,.085,.045)*(.7+.5*step(.5,fract(p.y*48.))); if(w<5.&&w>.5) em=1.; }
    else if(th<hh){ n=normalize(vec3(trees(p+E.xyy)-trees(p-E.xyy),trees(p+E.yxy)-trees(p-E.yxy),trees(p+E.yyx)-trees(p-E.yyx))); alb=mix(vec3(.018,.040,.030),vec3(.74,.78,.82),smoothstep(.35,.72,n.y+.25*(N2(p.xz*9.)-.5))); }
    else { float h=hill(p.xz); n=normalize(vec3(h-hill(p.xz+E),E.x,h-hill(p.xz+E.yx))); alb=vec3(.76,.80,.85); }
    float s=1.,q=.012; for(int i=0;i<16;i++){ float d=min(trees(p+n*.004+M*q),cab(p+n*.004+M*q,w)); s=min(s,10.*d/q); q+=clamp(d,.012,.08); if(s<.01||q>.7)break; } s=clamp(s,0.,1.);
    vec3 am=vec3(.050,.090,.135)*(.6+.4*n.y)+vec3(.02,.11,.06)*max(n.y,0.); col=alb*(am+vec3(.26,.34,.46)*max(dot(n,M),0.)*s*.75); vec3 wl=cw+vec3(-.02,.0,.16)-p; col+=alb*vec3(1.6,.72,.22)*.0060/(dot(wl,wl)+.006)*max(dot(n,normalize(wl))*.6+.4,0.); col+=em*vec3(3.0,1.55,.52);
    col=mix(col,vec3(.045,.08,.115),1.-exp(-t*t*.22)); }
  // snow in the air; it swirls when the globe is moved
  for(int i=0;i<7;i++){ float d=t0+.10+float(i)*.23; if(d>t)break; vec3 q=ro+rd*d; q.y+=uTime*(.05+.012*float(i)); q.xz+=uShake*.5*vec2(sin(q.y*9.+uTime*5.),cos(q.y*8.+uTime*4.)); q.y-=uShake*.35*sin(uTime*3.+q.x*6.); vec3 g=q*mix(17.,30.,float(i)/6.)+float(i)*7.; vec3 c=floor(g); vec3 h=h33(c); float r=length(g-c-.25-.5*h); col+=smoothstep(.13,.02,r)*step(.62-.35*uShake,h.x)*vec3(.55,.62,.70)*.75; }
  float sm=length(cross(cw+vec3(.045,.15,0.)-ro,rd)); 
  return col; }
`

const SPHERE_FS = (w) => /* glsl */ `${LIB}${COMMON}${w}
void main(){
  vec3 C=uC; vec3 ro=(cameraPosition-C)/${R.toFixed(1)}; vec3 rd=normalize(vP-cameraPosition); float b=dot(ro,rd),c=dot(ro,ro)-1.; float D=b*b-c; if(D<0.) discard; float sq=sqrt(D); float t0=max(-b-sq,0.),t1=-b+sq;
  if(!gl_FrontFacing&&uIn<.5) discard; if(gl_FrontFacing&&uIn>.5) discard;
  vec3 n=normalize(ro+rd*t0); float ndv=uIn>.5?1.:max(dot(n,-rd),0.);
  // thick glass bends the edge of the view
  vec3 r2=uIn>.5?rd:normalize(rd-n*.10*pow(1.-ndv,2.)); vec3 o2=ro+rd*t0; if(uIn>.5) o2=ro; float b2=dot(o2,r2); float t2=-b2+sqrt(max(b2*b2-dot(o2,o2)+.985,0.));
  o2.xz=rot(uYaw)*o2.xz; vec3 r3=r2; r3.xz=rot(uYaw)*r3.xz;
  vec3 col=world(o2,r3,.002,max(t2,.01));
  if(uIn<.5){ float f=.04+.96*pow(1.-ndv,5.); float rim=smoothstep(.42,.0,ndv); col*=mix(1.,.30,rim*rim); vec3 P=C+n*${R.toFixed(1)}; vec3 V=-rd; vec3 R_=reflect(rd,n); col+=envSpec(R_,.05,P)*f*1.6; col+=vec3(.05,.10,.10)*pow(1.-ndv,3.); 
    vec3 v=P-uLampPos; float d=length(v); vec3 H=normalize(V-v/d); col+=uLampCol*lampProfile(dot(v/d,uLampDir))/(1.+d*d*uLampP.z)*pow(max(dot(n,H),0.),700.)*2.; col=medium(col,P)*1.; }
  gl_FragColor=vec4(col*mix(.55,1.,uLive),1.); }`

/** Spherical Voronoi cells, extruded: a glass shell that already knows how it will break. */
function shardGeometry(n, rad, th) {
  const g = (1 + Math.sqrt(5)) / 2, S = []
  let s = 77
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < n; i++) { const z = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - z * z), a = (2 * Math.PI * i) / g; S.push(new Vector3(r * Math.cos(a), z, r * Math.sin(a)).add(new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(2.6 / Math.sqrt(n))).normalize()) }
  const pos = [], nor = [], cen = [], dat = []
  const u = new Vector3(), v = new Vector3(), m = new Vector3()
  S.forEach((c, id) => {
    u.set(0, 1, 0).cross(c); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize(); v.crossVectors(c, u)
    let poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new Vector3().copy(c).addScaledVector(u, x * 0.9).addScaledVector(v, y * 0.9))
    for (let k = 0; k < n; k++) {
      if (k === id || S[k].dot(c) < 0.3) continue
      m.subVectors(S[k], c) // keep the side nearer to c: p·m <= 0 (both unit seeds)
      const out = []
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], da = a.dot(m), db = b.dot(m)
        if (da <= 0) out.push(a)
        if (da * db < 0) out.push(a.clone().lerp(b, da / (da - db)))
      }
      poly = out
      if (poly.length < 3) return
    }
    // round every edge onto the sphere
    const ring = []
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; for (let k = 0; k < 3; k++) ring.push(a.clone().lerp(b, k / 3).normalize()) }
    const seed = rnd(), cc = c.clone()
    const tri = (a, b, d, na, nb, nd, ea, eb, ed) => { for (const p of [a, b, d]) pos.push(p.x, p.y, p.z); for (const p of [na, nb, nd]) nor.push(p.x, p.y, p.z); for (const e of [ea, eb, ed]) { cen.push(cc.x * rad, cc.y * rad, cc.z * rad); dat.push(seed, e) } }
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], O = rad, I = rad - th
      const ao = a.clone().multiplyScalar(O), bo = b.clone().multiplyScalar(O), ai = a.clone().multiplyScalar(I), bi = b.clone().multiplyScalar(I), co = c.clone().multiplyScalar(O), ci = c.clone().multiplyScalar(I)
      const na = a.clone().negate(), nb = b.clone().negate(), nc = c.clone().negate()
      tri(co, ao, bo, c, a, b, 1, 0, 0); tri(ci, bi, ai, nc, nb, na, 1, 0, 0)
      const sn = new Vector3().crossVectors(a, b).normalize().negate()
      tri(ao, ai, bo, sn, sn, sn, -1, -1, -1); tri(bo, ai, bi, sn, sn, sn, -1, -1, -1)
    }
  })
  const G = new BufferGeometry()
  G.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); G.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); G.setAttribute('aC', new BufferAttribute(new Float32Array(cen), 3)); G.setAttribute('aD', new BufferAttribute(new Float32Array(dat), 2))
  return G
}

export class Worlds {
  constructor({ scene, app }) {
    this.app = app
    this.group = new Group()
    scene.add(this.group)
    this.balls = [STORM, NOON, WINTER].map((w, i) => {
      const u = { ...env, uC: { value: WORLD_POS[i] }, uPtr: { value: new Vector2() }, uYaw: { value: [0.3, -0.2, 0.35][i] }, uShake: { value: 0 }, uIn: { value: 0 }, uLive: { value: 0 } }
      const m = new Mesh(new SphereGeometry(R, 72, 48), new ShaderMaterial({
        name: ['storm', 'noon', 'winter'][i], uniforms: u, side: DoubleSide,
        vertexShader: 'varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: SPHERE_FS(w),
      }))
      m.position.copy(WORLD_POS[i])
      m.userData = { u, yaw: u.uYaw.value, vel: 0 }
      this.group.add(m)
      return m
    })
    this.mooring(scene)
    this.shards()
    this.inside = -1
    this.k = 0
  }

  /** The line the spheres hang on, and the clamp that holds each pair of hemispheres. */
  mooring() {
    const metal = surfaceMaterial({ name: 'belt', surface: 'float n=texture2D(uTexNoise,vO.xy*.6+vO.z*.3).g; s.alb=vec3(.52,.50,.47)*mix(.7,1.05,n); s.metal=1.; s.rough=mix(.22,.45,n);' })
    const ring = mergeGeometries([
      new CylinderGeometry(R + 0.10, R + 0.10, 0.34, 120, 1, true), new CylinderGeometry(R + 0.02, R + 0.02, 0.34, 120, 1, true), new TorusGeometry(R + 0.09, 0.045, 10, 120).rotateX(Math.PI / 2).translate(0, 0.17, 0), new TorusGeometry(R + 0.09, 0.045, 10, 120).rotateX(Math.PI / 2).translate(0, -0.17, 0),
    ].map((g) => g.toNonIndexed())).rotateX(Math.PI / 2)
    const caps = mergeGeometries([new CylinderGeometry(0.34, 0.52, 0.36, 32).translate(0, R + 0.08, 0), new CylinderGeometry(0.16, 0.16, 0.7, 20).translate(0, R + 0.5, 0), new CylinderGeometry(0.52, 0.34, 0.36, 32).translate(0, -R - 0.08, 0), new CylinderGeometry(0.16, 0.16, 0.7, 20).translate(0, -R - 0.5, 0)])
    const N = 26, bolts = new InstancedMesh(new BoxGeometry(0.16, 0.36, 0.16), metal, N * 4), m = new Matrix4(), q = new Quaternion()
    this.hard = []
    WORLD_POS.forEach((p, i) => {
      const g = new Group(); g.position.copy(p)
      for (const geo of [ring, caps]) { const o = new Mesh(geo, metal); o.layers.enable(CASTER); g.add(o) }
      this.group.add(g); this.hard.push(g)
      for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2; q.setFromAxisAngle(new Vector3(0, 0, 1), a); m.compose(new Vector3(p.x + Math.cos(a) * (R + 0.18), p.y + Math.sin(a) * (R + 0.18), p.z), q, new Vector3(0.9, 1, 3.0)); bolts.setMatrixAt(i * N + k, m) }
    })
    bolts.frustumCulled = false
    this.group.add(bolts)
    const rope = surfaceMaterial({ name: 'rope', surface: 'float t=sin((vO.y*22.+atan(vO.z,vO.x)*1.)*2.); s.alb=mix(vec3(.10,.09,.075),vec3(.34,.30,.23),t*.5+.5); s.rough=.9; s.N=normalize(s.N+vec3(0.,t*.4,0.));' })
    for (const [a, b] of [[-490, WORLD_POS[0].y + R + 0.8], [WORLD_POS[0].y - R - 0.8, WORLD_POS[1].y + R + 0.8], [WORLD_POS[1].y - R - 0.8, WORLD_POS[2].y + R + 0.8], [WORLD_POS[2].y - R - 0.8, WORLD_POS[3].y + R + 0.8]]) {
      const L = a - b, o = new Mesh(new CylinderGeometry(0.075, 0.075, L, 10, 1), rope); o.position.set(0, (a + b) / 2, -100); this.group.add(o)
    }
  }

  shards() {
    const u = (this.su = { ...env, uK: { value: 0 }, uCr: { value: 0 }, uBulb: { value: 1 } })
    const m = (this.glass = new Mesh(shardGeometry(260, R, 0.2), new ShaderMaterial({
      name: 'shards', uniforms: u, side: DoubleSide, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `uniform float uK; attribute vec3 aC; attribute vec2 aD; varying vec3 vP,vN,vO; varying vec2 vD; varying float vF;
        mat3 ax(vec3 a,float t){ float c=cos(t),s=sin(t),o=1.-c; return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.z*a.x-a.y*s,o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s,o*a.z*a.x+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c); }
        void main(){ vec3 d=normalize(aC); float sd=aD.x; vec3 h=normalize(fract(sd*vec3(17.3,91.7,43.1))-.5);
          // in first: the sea arrives from every side at once. Then the rebound.
          float t=max(uK-.05*sd,0.); float in_=smoothstep(0.,.20,t); float out_=max(t-.17,0.); float r=mix(1.,.10+.16*sd,in_)+pow(out_,.62)*(3.8+5.2*sd*sd)*smoothstep(0.,.05,out_);
          mat3 M=ax(h,(in_*1.6+out_*7.)*(sd-.35)*2.6); vec3 p=M*(position-aC)*mix(1.,.62+.3*sd,in_)+aC*r+h*out_*4.2; p.y-=out_*out_*3.; vF=in_; vO=position; vD=aD; vN=mat3(modelMatrix)*M*normal; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: /* glsl */ `${LIB} varying vec3 vP,vN,vO; varying vec2 vD; varying float vF; uniform float uCr,uK,uBulb;
        void main(){ vec3 V=normalize(cameraPosition-vP); vec3 N=normalize(vN); if(dot(N,V)<0.) N=-N; float nv=max(dot(N,V),0.); float f=.04+.96*pow(1.-nv,5.); vec3 R_=reflect(-V,N); vec3 c=envSpec(R_,.06,vP)*f*1.5; float whole=1.-smoothstep(0.,.02,vF);
          bool edge=vD.y<-.5; vec3 b=${`vec3(${WORLD_POS[3].x.toFixed(1)},${WORLD_POS[3].y.toFixed(1)},${WORLD_POS[3].z.toFixed(1)})`}; vec3 L=normalize(b-vP); vec3 warm=vec3(1.,.55,.20)*uBulb; 
          vec3 v=vP-uLampPos; float d=length(v); vec3 H=normalize(V-v/d); float lp=lampProfile(dot(v/d,uLampDir))/(1.+d*d*uLampP.z); c+=uLampCol*lp*(pow(max(dot(N,H),0.),mix(240.,1400.,whole))*3.+(edge?.10:.006*(1.-whole))); vec3 fv=normalize(uFillPos-vP); c+=uFillCol*(pow(max(dot(N,normalize(fv+V)),0.),mix(90.,900.,whole))*1.8+(edge?.25:0.));
          c+=warm*(f*mix(.6,.16,whole)+(edge?.10:.012*(1.-whole)))*(.3+.7*(1.-vF));
          // cracks run out from the point facing the lens
          vec3 I_=normalize(vec3(.30,.24,.92)); vec3 o_=normalize(vO); float a=acos(clamp(dot(o_,I_),-1.,1.)); float on=smoothstep(a-.05,a+.10,uCr*3.6-.25*vD.x);
          if(vF<.01){ // whole: glass with a wound in it
            if(edge) discard; vec3 u_=normalize(cross(vec3(0.,1.,0.),I_)),v_=cross(I_,u_); float ph=atan(dot(o_,v_),dot(o_,u_)); float cr=0.;
            for(int i=0;i<3;i++){ float fi=float(i); float n_=9.+fi*8.; float j=(texture2D(uTexNoise,vec2(ph*.12+fi*.3,a*.16+fi*.2)).r-.5)*(.9+fi*.8); float x=ph/6.28318*n_+j; float id=mod(floor(x),n_); float len=(.25+2.3*pow(h11(id+fi*31.),2.2))*uCr*(1.2-.25*fi); float w_=(.0045+.005*h11(id*3.+fi))/max(sin(a),.03)*n_/6.28318*(1.-a/max(len,.01)); cr+=smoothstep(w_,w_*.2,abs(fract(x)-.5))*step(a,len)*(1.-.25*fi); }
            float rg_=a*9.+1.6*(texture2D(uTexNoise,vec2(ph*.35,a*.2)).g-.5); float sg=h11(floor(rg_)*7.+floor(ph*3.3+floor(rg_)*1.7)); cr+=smoothstep(.055,.01,abs(fract(rg_)-.5))*step(.66,sg)*step(a,uCr*1.15)*.7; cr+=smoothstep(.10,.0,a)*uCr*1.4;
            c+=(vec3(.60,.80,.86)*.30+warm*.9)*cr; float al0=clamp(f*.7+cr*.5+.02,0.,1.); float d0=distance(cameraPosition,vP); gl_FragColor=vec4(c*exp(-uAbs*d0),al0); return; } float e=edge?1.:smoothstep(.045,.0,vD.y)*.5; c+=(vec3(.40,.62,.68)*.10+warm*.30)*e*on*(1.-vF*.6)*(.35+.65*fract(vD.x*7.));
          if(edge&&on<.02&&vF<.01) c*=0.;
          float ds=distance(cameraPosition,vP); float fade=smoothstep(.1,.7,ds); float al=clamp(f*.8+(edge?.35*max(on,vF):.03),0.,1.)*fade; gl_FragColor=vec4(c*exp(-uAbs*ds)*fade,al); }`,
    })))
    m.position.copy(WORLD_POS[3])
    m.renderOrder = 32
    m.frustumCulled = false
    this.group.add(m)
    // one ordinary light bulb
    this.bulb = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      uniforms: { ...env, uI: { value: 1 }, uFl: { value: 0 } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv*2.-1.; vec4 c=viewMatrix*modelMatrix*vec4(0.,0.,0.,1.); c.xy+=position.xy*17.; gl_Position=projectionMatrix*c; }',
      fragmentShader: `uniform float uI,uFl,uTime; varying vec2 vUv; void main(){ vec2 p=vUv*8.5; float r=length(p); float e=1.-smoothstep(.75,1.,length(vUv)); 
        float bl=length(p*vec2(1.,.86)+vec2(0.,-.05)); float shell=smoothstep(.46,.43,bl)*smoothstep(.33,.44,bl)*.16; float fx=p.x*9.; float fil=exp(-pow((p.y-.10*sin(fx*2.2)*step(abs(p.x),.17))*30.,2.))*step(abs(p.x),.18); float post=exp(-pow((abs(p.x)-.18)*70.,2.))*step(p.y,.03)*step(-.36,p.y)*.5; float base=step(abs(p.x),.14)*step(p.y,-.40)*step(-.62,p.y)*(.5+.5*sin(p.y*85.))*.05;
        vec3 c=vec3(1.,.48,.14)*(fil*16.+post*.35+shell*1.2+.045/(r*r+.10)*1.7+.10*exp(-r*.75))+vec3(.5)*base; c*=uI*e; 
        c+=vec3(.55,.80,1.)*uFl*(2.2/(r*r*3.+.05)+.10*exp(-r*.6))*e; gl_FragColor=vec4(c,1.); }`,
    }))
    this.bulb.position.copy(WORLD_POS[3])
    this.bulb.renderOrder = 31
    this.bulb.frustumCulled = false
    this.group.add(this.bulb)
  }

  /** index of the world the lens is in front of, or -1 */
  facing(s) { for (let i = 0; i < 3; i++) if (Math.abs(s - WORLD_AT[i]) < 0.36) return i; return -1 }

  update(s, cam, dt, t) {
    this.group.visible = s > 12.7 && s < 18.2
    if (!this.group.visible) { this.app.pipe.fx.uShock.value.w = 0; return }
    const { input, pipe, rig } = this.app, f = this.facing(s)
    this.balls.forEach((m, i) => {
      const u = m.userData.u
      m.visible = Math.abs(s - WORLD_AT[i]) < 1.5
      u.uLive.value = damp(u.uLive.value, i === f ? 1 : 0, 4, dt)
      u.uPtr.value.x = damp(u.uPtr.value.x, input.x, 4, dt); u.uPtr.value.y = damp(u.uPtr.value.y, input.y, 4, dt)
      u.uShake.value = damp(u.uShake.value, i === f ? clamp(input.speed * 1.6) : 0, 1.6, dt)
      // hangs on a cable: it swings a little, it does not spin, so the cabin door keeps facing the lens
      u.uYaw.value = m.userData.yaw + 0.1 * Math.sin(t * 0.21 + i * 2) + u.uPtr.value.x * 0.14
      u.uIn.value = cam.position.distanceTo(m.position) < R - 0.02 ? 1 : 0
    })
    // implosion, driven by the scroll so it can be held, and undone
    const k = this.app.ascent ? 1 : clamp((s - 16.62) / 0.62)
    this.su.uK.value = k
    this.su.uCr.value = smooth(16.05, 16.62, s)
    const lit = k > 0 ? 0 : 1 - 0.5 * (this.su.uCr.value > 0.3 && Math.sin(t * 37) * Math.sin(t * 23) > 0.55 ? 1 : 0)
    this.su.uBulb.value = lit
    this.bulb.material.uniforms.uI.value = lit
    this.bulb.material.uniforms.uFl.value = bump(k, 0.10, 0.17, 0.19, 0.34) * 2.2
    this.bulb.visible = k < 0.4
    this.glass.visible = s > 15 && k < 1
    this.hard[3].visible = true
    const fx = pipe.fx.uShock.value, v = (this._v ??= new Vector3()).copy(WORLD_POS[3]).project(cam)
    fx.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, smooth(0.15, 0.62, k) * 1.5, bump(k, 0.13, 0.2, 0.35, 0.62) * 0.11)
    if (k > 0.15 && (this.pk ?? 0) <= 0.15 && this.app.running) { rig.shake = 0.5; this.app.onImplode?.() }
    this.pk = k
  }
}
void AT
