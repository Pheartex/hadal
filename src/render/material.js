import { FrontSide, ShaderMaterial } from 'three'
import { ENV_U, LIGHT, MEDIUM, NOISE, TAP, TRIPLANAR } from './glsl.js'
import { env } from './env.js'

export const LIB = NOISE + ENV_U + MEDIUM + LIGHT + TRIPLANAR
/** the part that is legal in a vertex shader */
export const VLIB = NOISE + ENV_U + MEDIUM + TAP

/**
 * The site's surface material.
 *  vertex:   GLSL that may edit `vec3 p` (object space) and `vec3 n`
 *  surface:  GLSL that fills `Surf s` from vP (world), vN, vUv, vCol, vO (object space)
 */
export function surfaceMaterial({ name = 'surface', head = '', vhead = '', vertex = '', surface = '', after = '', uniforms = {}, defines = {}, side = FrontSide, ...rest }) {
  const m = new ShaderMaterial({
    name,
    side,
    defines,
    uniforms: { ...env, ...uniforms },
    vertexShader: /* glsl */ `
      ${NOISE}
      uniform float uTime;
      varying vec3 vP, vN, vO; varying vec2 vUv; varying vec4 vCol;
      ${defines.HAS_COLOR !== undefined ? 'attribute vec4 color;' : ''}
      ${vhead}
      void main(){
        vec3 p=position, n=normal; vUv=uv; vO=position;
        vCol=vec4(1.);
        ${defines.HAS_COLOR !== undefined ? 'vCol=color;' : ''}
        #ifdef USE_INSTANCING
          mat4 M=modelMatrix*instanceMatrix;
        #else
          mat4 M=modelMatrix;
        #endif
        ${vertex}
        vec4 wPos_=M*vec4(p,1.);
        vP=wPos_.xyz; vN=normalize(mat3(M)*n);
        gl_Position=projectionMatrix*viewMatrix*wPos_;
      }`,
    fragmentShader: /* glsl */ `
      ${LIB}
      varying vec3 vP, vN, vO; varying vec2 vUv; varying vec4 vCol;
      ${head}
      void main(){
        vec3 P=vP; vec3 Ng=normalize(vN)*(gl_FrontFacing?1.:-1.);
        Surf s; s.alb=vec3(.5); s.N=Ng; s.rough=.7; s.metal=0.; s.ao=1.; s.emit=vec3(0.); s.wrap=0.; s.trans=vec3(0.);
        float alpha=1.;
        ${surface}
        vec3 col=shade(s,P);
        ${after}
        gl_FragColor=vec4(medium(col,P),alpha);
      }`,
    ...rest,
  })
  return m
}
