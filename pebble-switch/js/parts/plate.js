// 底座：3D 列印的半透明薄殼，12.4 × 7.4 × 1.2 公分，圓角、邊緣微弧，正中央一圈矮口緣接柱底。頂面在 y=0。
import { THREE, lerp, smooth } from '../core.js';
import { VERT_HEAD, LIGHT, PLAIN_DEPTH, depthMaterial } from './light.js';
export const PLATE = { x: 6.2, z: 3.7, h: 1.2, r: .6, lip: 1.785, hole: 1.46 };

function shape() {
  const { x: X, z: Z, h: H, r: RC } = PLATE, B = [], P = [], I = [], C = 12, sx = 40, sz = 28, PI = Math.PI;
  // 外框一圈的參數：內矩形上的位置（-1～1）與朝外的方向；每一環共用，網格才不會扭
  const corner = (a, b, t0) => { for (let i = 0; i < C; i++) { const t = t0 + i / C * PI / 2; B.push([a, b, Math.cos(t), Math.sin(t)]); } }, side = (n, f) => { for (let i = 0; i < n; i++) B.push(f(1 - 2 * i / n)); };
  corner(1, 1, 0); side(sx, t => [t, 1, 0, 1]); corner(-1, 1, PI / 2); side(sz, t => [-1, t, -1, 0]); corner(-1, -1, PI); side(sx, t => [-t, -1, 0, -1]); corner(1, -1, PI * 1.5); side(sz, t => [1, -t, 1, 0]);
  const n = B.length, rect = (k, d) => { const [a, b, u, v] = B[k % n], R = lerp(RC, 1.0, smooth(0, 1.3, d)), bow = (.055 * (1 - a * a) * Math.abs(v) + .035 * (1 - b * b) * Math.abs(u)) * (1 - smooth(0, 2, d)); return [a * (X - d - R) + u * (R + bow), b * (Z - d - R) + v * (R + bow)]; };
  const disc = (k, R) => { const [x, z] = rect(k, .9), t = Math.atan2(z / Z, x / X); return [Math.cos(t) * R, Math.sin(t) * R]; };
  let prev = -1; const ring = (f, y, flip) => { const o = P.length / 3; for (let k = 0; k <= n; k++) { const [x, z] = f(k); P.push(x, y, z); if (prev >= 0 && k < n) { const a = prev + k, b = o + k; I.push(a, a + 1, b, a + 1, b + 1, b); } } prev = o; return o; };
  const rows = [], add = (f, y) => rows.push(ring(f, y)); for (const y of [-H, -1.02, -.84, -.68]) add(k => rect(k, 0), y); for (let i = 1; i <= 9; i++) { const a = i / 9 * PI / 2; add(k => rect(k, .92 * (1 - Math.cos(a))), -.68 + .66 * Math.sin(a)); }
  for (let i = 1; i <= 13; i++) { const t = i / 13; add(k => { const [x, z] = rect(k, .92 + t * .9), [u, v] = disc(k, 2.09), q = smooth(0, 1, t) * .4 + t * .6; return [lerp(x, u, q), lerp(z, v, q)]; }, -.02 + .035 * Math.sin(t * PI / 2)); }
  for (const [R, y] of [[2.055, .020], [2.02, .040], [1.995, .078], [1.965, .102], [1.93, .108], [1.85, .108], [1.812, .100], [1.79, .078], [1.785, .04], [1.785, .0], [1.76, -.014], [1.52, -.014], [1.48, -.026], [1.46, -.055], [1.46, -.13], [1.46, -.24]]) add(k => disc(k, R), y);
  prev = -1; const u0 = rows.length; for (const [f, y] of [[k => rect(k, .2), -H], [k => rect(k, .2), -.75], [k => rect(k, .5), -.34], [k => rect(k, 1.1), -.22]]) add(f, y); add(k => disc(k, 1.62), -.22); add(k => disc(k, 1.46), -.24); // 薄殼的裡面
  for (let k = 0; k < n; k++) { const a = rows[0] + k, b = rows[u0] + k; I.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3(); for (const o of rows) { v.fromBufferAttribute(N, o).add(w.fromBufferAttribute(N, o + n)).normalize(); N.setXYZ(o, v.x, v.y, v.z); N.setXYZ(o + n, v.x, v.y, v.z); } return g; // 接縫的法線取平均
}

export function createPlate(L) {
  const g = shape(), u = { ...L, vis: { value: 1 }, flow: { value: 0 }, sit: { value: 0 } };
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, side: THREE.DoubleSide, vertexShader: `${VERT_HEAD} in vec3 position, normal; out vec3 vP, vN, vW; void main(){ vP=position; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${LIGHT} in vec3 vP, vN, vW; out vec4 o; uniform float vis, flow, sit;
void main(){ vec3 P=vP, N=normalize(vN), V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N; float px=max(length(dFdx(vP)),length(dFdy(vP))), r=length(P.xz), top=smoothstep(.45,.9,N.y), nv=sat(dot(N,V)), sh=shadow(vW,N), nl=dot(N,keyDir), k0=keyAt(vW);
  vec2 q2=abs(P.xz)-vec2(5.6,3.1); float in_=-(length(max(q2,0.))+min(max(q2.x,q2.y),0.)-.6); // 離外緣多遠
  // 殼厚：外圈看進去是側壁、中央是口緣，都比頂面厚，所以更乳、更亮
  float wall_=smoothstep(.62,.16,in_)*top, lip=smoothstep(2.14,2.0,r)*top, thick=sat(.30+.62*wall_+.75*lip+.55*(1.-top)); 
  // 頂面是噴頭來回的斜線，側面是層紋
  vec2 e=vec2(.7071), ly=layers(P.y,atan(P.z,P.x)*3.,px); float q=dot(P.xz,e)/.045, i=floor(q), f=q-i-.5, k=sat(1.5-px/.026), rnd=fract(sin(i*78.233)*43758.5453), ras=f*(.6+.8*rnd)*k*top, cloud=n3(vec3(P.x*.42,1.,P.z*.42)).a, fine=n3(vec3(P.xz*3.2,2.)).a, wavy=n3(vec3(dot(P.xz,e)*4.6,dot(P.xz,vec2(-e.y,e.x))*.30,6.)).a;
  vec3 Nb=normalize(N+mat3(modelMatrix)*vec3(e.x,0.,e.y)*(ras*.30+wavy*.012*top)+vec3(0.,ly.x*.4*(1.-top),0.)), R=reflect(-V,Nb), milk=vec3(.62,.575,.49)*(1.+.05*cloud+.04*fine+.025*wavy*top);
  float w=sat((nl+.45)/1.45), F=fres(nv,.045), foot=mix(1.,smoothstep(1.5,3.1,r)*.6+.4,sit*top); vec3 c=milk*thick*(keyColor*k0*(.50*w*w*mix(.30,1.,sh)+.03)+env(N)*1.5*foot)*.5;
  c+=keyColor*k0*softbox(R)*(.030+.75*F)*mix(.35,1.,sh)*(1.+.08*wavy*top)+env(R)*F*1.7;
  // 燈光：從中央的口緣滲進薄殼，往外一路變弱、變深；柱身從空中也照下來一份
  float reach=smoothstep(flow*8.4+.2,flow*6.2-1.8,r), a=max(0.,r-1.8), I=.74*exp(-a/3.1)+.52*exp(-a/.8)+.12*exp(-a/9.); I*=mix(.58,1.,top)*(1.-.10*cloud)*(1.+.03*wavy*top)*mix(1.,1.30,wall_)*mix(1.,1.7,smoothstep(2.05,1.99,r)*top); I*=mix(1.,smoothstep(-1.25,-.45,P.y)*.6+.4,1.-top);
  c+=amber(lamp*reach*I)+milk*bodyLight(vW,Nb)*reach*.95*mix(.5,1.,smoothstep(1.8,2.8,r));
  o=vec4(mix(haze,c,vis),1.); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.userData.depth = depthMaterial(PLAIN_DEPTH); return { mesh, u, dispose() { g.dispose(); mat.dispose(); } };
}
