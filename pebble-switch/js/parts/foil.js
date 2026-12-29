// 銅箔電極：手剪的小方片，揉皺過又攤平；組好時夾在石頭與柱口之間，順著石頭底面彎。另有從柱心往下穿的細導線。
import { THREE } from '../core.js';
import { rng } from '../stone.js';
import { VERT_HEAD, LIGHT, depthMaterial } from './light.js';

const PLACE = `in vec3 position, nor, sNor; in vec2 seat; uniform float press; vec3 place(out vec3 n){ n=normalize(mix(nor,sNor,press*.8)); return vec3(position.x,mix(position.y,seat.x+position.y*.10,press),position.z); }`;
export function createFoil(L, seed = 5) {
  const N = 46, r = rng(seed * 131 + 9), g = new THREE.BufferGeometry(), P = new Float32Array((N + 1) ** 2 * 3), Q = new Float32Array((N + 1) ** 2 * 2), I = [], folds = [];
  for (let i = 0; i < 20; i++) { const a = r() * 6.283; folds.push([Math.cos(a), Math.sin(a), (r() - .5) * 1.0, (r() - .5) * (i < 5 ? .34 : .15), .006 + r() * .016]); }
  const rag = Array.from({ length: 4 }, () => Array.from({ length: 6 }, () => (r() - .5))), edge = (k, t) => { let v = 0; rag[k].forEach((a, i) => { v += a * Math.sin((i + 1) * 1.7 * t + a * 20) / (1 + i * .7); }); return v * .036; }; // 四邊剪得不齊
  const H = (x, z) => { let y = 0; for (const [a, b, c, s, w] of folds) { const d = a * x + b * z - c; y += s * Math.sqrt(d * d + w * w); } return y; }; let mean = 0;
  for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k++) { const u = i / N * 2 - 1, v = j / N * 2 - 1, a = .6 + (u > 0 ? edge(0, v * 3) : edge(1, v * 3)), b = .6 + (v > 0 ? edge(2, u * 3) : edge(3, u * 3)), x = u * a + v * .018, z = v * b - u * .024; P[k * 3] = x; P[k * 3 + 2] = z; P[k * 3 + 1] = H(x, z); mean += P[k * 3 + 1]; if (i < N && j < N) I.push(k, k + N + 1, k + 1, k + 1, k + N + 1, k + N + 2); }
  mean /= (N + 1) ** 2; for (let k = 0; k < P.length / 3; k++) P[k * 3 + 1] -= mean;
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); g.setAttribute('nor', g.attributes.normal); g.deleteAttribute('normal'); const S = new Float32Array(P.length).fill(0); for (let k = 1; k < S.length; k += 3) S[k] = 1; g.setAttribute('sNor', new THREE.BufferAttribute(S, 3)); g.setAttribute('seat', new THREE.BufferAttribute(Q, 2));
  const u = { ...L, vis: { value: 1 }, press: { value: 0 } };
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, side: THREE.DoubleSide, vertexShader: `${VERT_HEAD}${PLACE} out vec3 vN, vW, vP; void main(){ vec3 n, p=place(n); vP=position; vN=mat3(modelMatrix)*n; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${LIGHT} in vec3 vN, vW, vP; out vec4 o; uniform float vis;
void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N; vec4 a=n3(vP*7.+3.), b=n3(vP*22.); N=normalize(N+(a.rgb*.030+b.rgb*.011)*.55); vec3 R=reflect(-V,N); float sh=shadow(vW,N), nv=sat(dot(N,V));
  vec3 f0=mix(vec3(.74,.285,.125),vec3(.52,.165,.065),sat(.4+a.a*.6)); f0+=(1.-f0)*pow(1.-nv,5.)*.6;
  vec3 KC=keyColor*keyAt(vW), c=f0*(env(R)*3.2+KC*(ggx(N,V,keyDir,.30)*.30+softbox(R)*.26)*sh+KC*.12*pow(sat(dot(R,normalize(vec3(-.45,.72,.53)))),3.));
  c+=f0*bodyLight(vW,N)*.5+f0*amber(lamp)*pow(sat(dot(R,normalize(vec3(0.,min(body.y,vW.y)-1.6,0.)-vW))),2.)*2.2; o=vec4(mix(haze,c,vis),1.); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.userData.depth = depthMaterial(`${VERT_HEAD}${PLACE} void main(){ vec3 n; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(place(n),1.); }`, { press: u.press });
  return { mesh, u,
    // 換石頭時重算貼合：fn(x,z)＝石頭底面相對於柱口的高度。粗取 7×7 再內插
    fit(fn) { const M = 7, h = [], at = (x, z) => { const a = Math.min(M - 1.001, Math.max(0, (x + .72) / 1.44 * (M - 1))), b = Math.min(M - 1.001, Math.max(0, (z + .72) / 1.44 * (M - 1))), i = a | 0, j = b | 0, s = a - i, t = b - j, q = (I, J) => h[J * M + I]; return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; };
      for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) h.push(fn(i / (M - 1) * 1.44 - .72, j / (M - 1) * 1.44 - .72)); const e = .12;
      for (let k = 0; k < Q.length / 2; k++) { const x = P[k * 3], z = P[k * 3 + 2]; Q[k * 2] = at(x, z) - .006; const dx = (at(x + e, z) - at(x - e, z)) / (2 * e), dz = (at(x, z + e) - at(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz); S[k * 3] = -dx / l; S[k * 3 + 1] = 1 / l; S[k * 3 + 2] = -dz / l; } g.attributes.seat.needsUpdate = g.attributes.sNor.needsUpdate = true; },
    dispose() { g.dispose(); mat.dispose(); } };
}

// 導線：path(t) 給 x、z 的鬆弛（公分），高度由 y0（下）→ y1（上）拉開，所以拆開時線會跟著變長
export function createLeads(L, defs) {
  const A = [], B = [], C = [], I = [], S = 8, M = 90; defs.forEach((d, k) => { for (let j = 0; j <= M; j++) { const t = j / M, [x, z] = d.path(t); for (let i = 0; i <= S; i++) { const a = i / S * Math.PI * 2, o = A.length / 3; A.push(x, t, z); B.push(Math.cos(a), Math.sin(a), d.r); C.push(k); if (j < M && i < S) I.push(o, o + S + 1, o + 1, o + 1, o + S + 1, o + S + 2); } } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(A), 3)); g.setAttribute('ring', new THREE.BufferAttribute(new Float32Array(B), 3)); g.setAttribute('which', new THREE.BufferAttribute(new Float32Array(C), 1)); g.setIndex(I);
  const n = defs.length, u = { ...L, span: { value: defs.map(() => new THREE.Vector2()) }, tint: { value: defs.map(d => new THREE.Vector3(...d.color)) }, vis: { value: 1 } }, P = `in vec3 position, ring; in float which; uniform vec2 span[${n}]; vec3 place(){ vec2 s=span[int(which+.5)]; return vec3(position.x+ring.x*ring.z,mix(s.x,s.y,position.y),position.z+ring.y*ring.z); }`;
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: `${VERT_HEAD}${P} uniform vec3 tint[${n}]; out vec3 vN, vW, vC; void main(){ vec3 p=place(); vN=mat3(modelMatrix)*vec3(ring.x,0.,ring.y); vC=tint[int(which+.5)]; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${LIGHT} in vec3 vN, vW, vC; out vec4 o; uniform float vis; vec3 near(vec3 P, vec3 N){ return amber(1.)*lamp*lineE(P,N,body.x+1.2,body.x+5.,.10)*2.2; } void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vW); float sh=shadow(vW,N); vec3 c=vC*(keyColor*sat(dot(N,keyDir)*.8+.2)*sh+env(N)*1.57+bodyLight(vW,N)*1.3+near(vW,N))*.5+keyColor*ggx(N,V,keyDir,.4)*.05*sh; o=vec4(mix(haze,c,vis),1.); }`, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.userData.depth = depthMaterial(`${VERT_HEAD}${P} void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(place(),1.); }`, { span: u.span }); return { mesh, u, dispose() { g.dispose(); mat.dispose(); } };
}
