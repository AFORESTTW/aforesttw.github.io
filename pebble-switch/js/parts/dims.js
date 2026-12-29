// 尺寸線：畫在柱軸那個立面上的細線，由短到長長出來。粗細固定用螢幕像素算，遠近都一樣細。
import { THREE } from '../core.js';
import { VERT_HEAD } from './light.js';
import { TALL } from './column.js';

// 每條尺寸：線段 [x0,y0,x1,y1,淡度]；數字放哪由 at 給（公分）加 off（像素）
export const DIMS = {
  d75: { seg: [[-2.75, 0, -2.75, TALL, 1], [-2.92, 0, -2.58, 0, 1], [-2.92, TALL, -2.58, TALL, 1], [-2.45, TALL, -.80, TALL, .32], [-2.45, 0, -2.10, 0, .32]], at: [-2.75, TALL / 2], off: [-24, 0] },
  d13: { seg: [[.65, 6.72, 1.90, 6.72, 1], [-.65, 6.72, -1.55, 6.72, 1], [.65, 6.60, .65, 6.84, 1], [-.65, 6.60, -.65, 6.84, 1]], at: [1.90, 6.72], off: [44, 0] },
  d15: { seg: [[-.75, -.62, .75, -.62, 1], [-.75, -.75, -.75, -.49, 1], [.75, -.75, .75, -.49, 1], [-.75, -.40, -.75, -.06, .32], [.75, -.40, .75, -.06, .32]], at: [.75, -.62], off: [46, -4] },
  d35: { seg: [[-1.75, -1.18, 1.75, -1.18, 1], [-1.75, -1.31, -1.75, -1.05, 1], [1.75, -1.31, 1.75, -1.05, 1], [-1.75, -.96, -1.75, -.06, .32], [1.75, -.96, 1.75, -.06, .32]], at: [1.75, -1.18], off: [46, 4] },
};
export const NAMES = Object.keys(DIMS);

export function createDims() {
  const A = [], B = [], C = [], I = []; NAMES.forEach((n, k) => DIMS[n].seg.forEach(([x0, y0, x1, y1, a], j) => { const o = C.length / 4; for (const [e, s] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { A.push(x0, y0, 0); B.push(x1, y1, a); C.push(e, s, k, j); } I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(A), 3)); g.setAttribute('b', new THREE.BufferAttribute(new Float32Array(B), 3)); g.setAttribute('c', new THREE.BufferAttribute(new Float32Array(C), 4)); g.setIndex(I);
  const u = { grow: { value: new THREE.Vector4() }, res: { value: new THREE.Vector2(1, 1) }, px: { value: 1 }, col: { value: new THREE.Vector3(1.0, .84, .64) } };
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: `${VERT_HEAD} in vec3 position, b; in vec4 c; uniform vec4 grow; uniform vec2 res; uniform float px; out float vD, vA; void main(){ float g=grow[int(c.z+.5)], main_=step(c.w,.5), t=main_>.5?smoothstep(.10,.90,g):smoothstep(.0,.30,g); vec3 p0=position, p1=vec3(b.xy,0.); vec3 m=main_>.5?p0:(p0+p1)*.5; vec3 P=mix(m+(p0-m)*t, m+(p1-m)*t, c.x);
  vec4 q=projectionMatrix*viewMatrix*modelMatrix*vec4(P,1.), a0=projectionMatrix*viewMatrix*modelMatrix*vec4(p0,1.), a1=projectionMatrix*viewMatrix*modelMatrix*vec4(p1,1.); vec2 d=normalize((a1.xy/a1.w-a0.xy/a0.w)*res), n=vec2(-d.y,d.x); float w=px*.5+1.; q.xy+=n*c.y*w*2./res*q.w; vD=c.y*w; vA=b.z*step(.002,g)*smoothstep(0.,.2,g); gl_Position=q; }`,
    fragmentShader: `precision highp float; in float vD, vA; out vec4 o; uniform float px; uniform vec3 col; void main(){ float a=clamp(px*.5+.5-abs(vD),0.,1.)*min(px,1.); o=vec4(col*.86,a*vA*.80); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 90; return { mesh, u, dispose() { g.dispose(); mat.dispose(); } };
}
