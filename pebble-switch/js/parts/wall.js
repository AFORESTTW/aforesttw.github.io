// 後方那面看不出邊界的暗牆：接住燈光，石頭在上面留下一大片柔的影子。
import { THREE } from '../core.js';
import { LIGHT, VERT_HEAD } from './light.js';

export function createWall(L) {
  const u = { ...L, iVP: { value: new THREE.Matrix4() }, back: { value: 10 }, stC: { value: new THREE.Vector3() }, stR: { value: new THREE.Vector3(3.6, 1.45, 2.3) }, spread: { value: 0 }, gain: { value: 1 }, amb: { value: 0 } };
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, depthWrite: false, depthFunc: THREE.LessEqualDepth, vertexShader: `precision highp float; in vec3 position; out vec2 q; void main(){ q=position.xy; gl_Position=vec4(position.xy,1.,1.); }`,
    fragmentShader: `${LIGHT} in vec2 q; out vec4 o; uniform mat4 iVP; uniform float back, spread, gain, amb; uniform vec3 stC, stR;
void main(){ vec4 h=iVP*vec4(q,1.,1.); vec3 d=normalize(h.xyz/h.w-cameraPosition); float t=(-back-cameraPosition.z)/min(d.z,-.02); vec3 W=cameraPosition+d*t; W.xy=clamp(W.xy,-90.,90.);
  float I=0., rho=length(W.xz);
  for(int i=0;i<6;i++){ float f=(float(i)+.5)/6., y=mix(body.x,body.y,f); vec3 S=vec3(0,y,0), r=W-S; float d2=dot(r,r), e=back*rho/(d2*d2);
    vec3 a=(S-stC)/stR, b=r/stR; float k=clamp(-dot(a,b)/dot(b,b),0.,1.), m=length(a+b*k); e*=mix(1.,smoothstep(.72,1.22,m),step(.001,k)); // 石頭擋住往上的光
    float yy=S.y+.4, s0=yy/max(.01,yy-W.y); if(W.y<0.&&s0<1.){ vec2 c=abs(vec2(W.x,back)*s0)-vec2(6.,3.7); e*=mix(.35,1.,smoothstep(-.6,.9,max(c.x,c.y))); } // 底座擋住往下的光
    I+=e; }
  I*=body.w*lamp*gain*(body.y-body.x)/6.*24.; float reach=smoothstep(spread*34.+.5,spread*22.-9.,length(W.xy-vec2(0,4.))); I*=reach;
  // 布幔：直直垂下的大皺褶，朝光的一側亮、背光的一側暗
  vec4 f1=n3(vec3(W.x*.115+W.y*.012,W.y*.020,4.)), f2=n3(vec3(W.x*.31-W.y*.02,W.y*.045,9.)); vec2 sl=f1.xy*vec2(.115,.020)*2.6+f2.xy*vec2(.31,.045)*.42, l=(vec2(0.,4.)-W.xy)/back; float fold=f1.a, lit=1.-dot(sl,l)*.34-.05*f1.a; I*=max(.2,lit); I*=smoothstep(-15.,1.,W.y)*.9+.1; I*=.30+.70*exp(-dot(W.xy-vec2(0,4.5),W.xy-vec2(0,4.5))/260.);
  vec3 c=haze*(1.+.35*fold*amb)+keyColor*.014*amb*exp(-dot(W.xy-vec2(-16.,18.),W.xy-vec2(-16.,18.))/420.)*(1.-dot(sl,vec2(-.9,.6))*.8);
  o=vec4(c+amber(I),1.); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 50; return { mesh, u, dispose() { g.dispose(); mat.dispose(); } };
}

// 柱身的光暈：照片用了柔焦鏡，亮的柱子會漫上石頭底面與旁邊約半公分。貼在柱軸那個立面上，直接加上去。
export function createVeil(L, prof) {
  const u = { ...L, prof: { value: prof }, base: { value: 0 }, k: { value: 0 } }, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-6, -4, 0, 6, -4, 0, 6, 12.5, 0, -6, 12.5, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: `${VERT_HEAD} in vec3 position; uniform float base; out vec2 q; void main(){ q=position.xy; gl_Position=projectionMatrix*viewMatrix*vec4(position.x,position.y+base,0.,1.); }`,
    fragmentShader: `${LIGHT} in vec2 q; out vec4 o; uniform sampler2D prof; uniform float k; void main(){ float y=clamp(q.y,-.35,7.42), r=texture(prof,vec2((clamp(y/7.5,0.,1.)*511.+.5)/512.,.5)).r, d=length(vec2(max(abs(q.x)-r,0.)*.96,q.y-y)); vec2 e=smoothstep(vec2(6.,8.2),vec2(3.,5.5),vec2(abs(q.x),abs(q.y-4.25)));
  float v=(1.05*exp(-d/.33)+.20*exp(-d/1.05))*e.x*e.y; o=vec4(amber(v)*k,1.); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 80; return { mesh, u, dispose() { g.dispose(); mat.dispose(); } };
}
