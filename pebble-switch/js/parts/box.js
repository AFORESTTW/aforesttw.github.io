// 電路盒：11.2 × 6.4 × 2.8 公分的深色半透明盒，上方敞開，看得到裡面的電路。盒底 y=0。
import { THREE } from '../core.js';
import { VERT_HEAD, LIGHT, PLAIN_DEPTH, depthMaterial } from './light.js';
import { buildCircuit } from './circuit.js';
export const BOX = { x: 5.6, z: 3.2, h: 2.8, r: .5, t: .16 };

function tray() { // 外壁 → 口緣 → 內壁 → 內底，圓角
  const { x, z, h, r, t } = BOX, P = [], N = [], K = [], I = [], cs = 9, n = 4 * (cs + 1), sx = [1, -1, -1, 1], sz = [1, 1, -1, -1];
  const ring = (inset, y, nr, ny, k) => { const o = P.length / 3, R = Math.max(.02, r - inset), X = x - inset - R, Z = z - inset - R; for (let i = 0; i <= n; i++) { const q = Math.floor((i % n) / (cs + 1)), a = (q + (i % n % (cs + 1)) / cs) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); P.push(sx[q] * X + c * R, y, sz[q] * Z + s * R); N.push(c * nr, ny, s * nr); K.push(k); } return o; };
  const L = [[.10, 0, .74, -.56, 0], [.03, .04, .9, -.35, 0], [0, .12, 1, 0, 0], [0, h - .05, 1, 0, 0], [.015, h - .015, .7, .7, 1], [.05, h, 0, 1, 1], [t - .05, h, 0, 1, 1], [t - .015, h - .015, -.7, .7, 1], [t, h - .05, -1, 0, 2], [t, .30, -1, 0, 2], [t + .05, .2, -.7, .7, 2], [t + .14, .16, 0, 1, 3]];
  let p = -1; for (const a of L) { const o = ring(...a); if (p >= 0) for (let i = 0; i < n; i++) I.push(p + i, o + i, p + i + 1, p + i + 1, o + i, o + i + 1); p = o; } const lid = (o, y, ny) => { const c = P.length / 3; P.push(0, y, 0); N.push(0, ny, 0); K.push(3); for (let i = 0; i < n; i++) ny > 0 ? I.push(o + i, c, o + i + 1) : I.push(o + i, o + i + 1, c); }; lid(p, .16, 1); lid(ring(.10, .002, 0, -1, 3), .002, -1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(K), 1)); g.setIndex(I); return g;
}

export function createBox(L) {
  const kit = buildCircuit(), [map, mask] = kit.atlas(), group = new THREE.Group(), u = { ...L, map: { value: map }, mask: { value: mask }, vis: { value: 1 }, y0: { value: 0 }, leak: { value: 1 }, dim: { value: 1 }, smoke: { value: 0 }, ceil: { value: 0 } };
  const LEAK = `uniform float vis, y0, leak, dim, smoke, ceil; // 光從柱底的開口直直落下一束，另有一層透過底座薄殼、從上面漫下來
  vec3 inside(vec3 W, vec3 N){ vec3 d=vec3(0.,y0+3.5,0.)-W; float q=dot(d,d), r=length(W.xz); return amber(1.)*lamp*(leak*9./(q+2.)*sat(dot(N,d)/sqrt(q)*.85+.15)+ceil*1.5*exp(-r/5.5)*(.22+.78*sat(N.y))*smoothstep(-.4,2.6,W.y-y0)); }`;
  const parts = new THREE.Mesh(kit.geometry, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, side: THREE.DoubleSide, vertexShader: `${VERT_HEAD} in vec3 position, normal, color; in vec2 mat, uv; out vec3 vP, vN, vW, vC; out vec2 vM, vT; void main(){ vP=position; vC=color; vM=mat; vT=uv; vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${LIGHT}${LEAK} uniform sampler2D map, mask; in vec3 vP, vN, vW, vC; in vec2 vM, vT; out vec4 o;
void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N; vec3 t=texture(map,vT).rgb; t=mix(t/12.92,pow((t+.055)/1.055,vec3(2.4)),step(.04045,t)); float me=max(vM.y,texture(mask,vT).r), ro=mix(vM.x,.30,me*step(.5,texture(mask,vT).r)); vec3 a=vC*t; a=mix(vec3(dot(a,vec3(.3,.55,.15)))*vec3(1.02,1.,.95),a,.42);
  vec4 g=n3(vP*4.3), h=n3(vP*15.); a*=1.+.10*g.a+.06*h.a; ro=clamp(ro*(1.+.18*g.a),.16,1.); N=normalize(N+(g.rgb*.014+h.rgb*.006)*(.6+me)); float sh=shadow(vW,N), nl=sat(dot(N,keyDir)), nv=sat(dot(N,V)), ao=mix(.30,1.,smoothstep(.05,2.7,vP.y))*mix(.65,1.,sat(N.y*.5+.6)); vec3 R=reflect(-V,N), f0=mix(vec3(.04),a,me), F=f0+(1.-f0)*pow(1.-nv,5.)*(1.-ro*.7);
  sh=mix(mix(.42,.14,ceil),1.,sh); vec3 E=inside(vW,N), KC=keyColor*keyAt(vW), fd=normalize(vec3(-.45,.80,.42)); float fl=sat(dot(N,fd)*.75+.25)*ao; vec3 c=a*(1.-me)*(KC*(nl*sh+.34*fl)+env(N)*1.7*ao+E)*.62; c+=KC*F*(ggx(N,V,keyDir,max(ro,.22))*sh*1.2+softbox(R)*.30*sh+pow(sat(dot(R,fd)),mix(10.,3.,ro))*.42*ao)+env(R)*F*3.4*ao;
  vec3 d=vec3(0.,y0+3.4,0.)-vW; c+=amber(1.)*lamp*leak*F*ggx(N,V,normalize(d),max(ro,.3))*9./(dot(d,d)+2.); o=vec4(mix(haze,c*dim,vis),1.); }` })); parts.frustumCulled = false; parts.userData.depth = depthMaterial(PLAIN_DEPTH);
  const geo = tray(), shellMat = side => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, side, transparent: true, depthWrite: false, vertexShader: `${VERT_HEAD} in vec3 position, normal; in float kind; out vec3 vP, vN, vW; out float vK; void main(){ vP=position; vK=kind; vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${LIGHT}${LEAK} in vec3 vP, vN, vW; in float vK; out vec4 o;
void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N; float nv=sat(dot(N,V)), F=fres(nv,.05), px=max(length(dFdx(vP)),length(dFdy(vP))), sh=shadow(vW,N), rim=1.-min(abs(vK-1.),1.), fl=smoothstep(2.4,3.,vK); vec2 ly=layers(vP.y,atan(vP.z,vP.x)*3.,px); vec3 Nb=normalize(N+vec3(0.,ly.x*.3*(1.-fl),0.)), R=reflect(-V,Nb), tint=vec3(.060,.052,.046);
  float ks=mix(mix(.5,.12,ceil),1.,sh); vec3 c=tint*(keyColor*sat(dot(N,keyDir)*.6+.4)*ks+env(N)*mix(2.,1.,ceil)+inside(vW,N)*mix(.8,1.5,ceil))*.5*(1.+.12*ly.y); c+=keyColor*keyAt(vW)*(softbox(R)*(.02+.8*F)+rim*.06)*mix(mix(.4,.05,ceil),1.,sh)+env(R)*F*2.*smoothstep(-.8,-.1,N.y)+rim*amber(lamp*leak*.10); float a=mix(mix(.20,.80,smoke),.92,F*1.5+(1.-nv)*.35); a=mix(a,.5,rim); a=mix(a,.93,fl); o=vec4(c*dim/max(a,.2)*mix(.8,1.,a),a*vis); }` });
  const back = new THREE.Mesh(geo, shellMat(THREE.BackSide)), front = new THREE.Mesh(geo, shellMat(THREE.FrontSide)); back.renderOrder = 60; front.renderOrder = 61; for (const m of [back, front]) m.frustumCulled = false; back.userData.depth = depthMaterial(PLAIN_DEPTH); group.add(parts, back, front);
  return { group, parts, back, front, u, dispose() { kit.geometry.dispose(); geo.dispose(); map.dispose(); mask.dispose(); for (const m of [parts, back, front]) m.material.dispose(); } };
}
