// 半透明柱與燈絲。輪廓照尺寸圖量的點（公分）；+z 是切開時朝鏡頭的那一面。
// 光：視線折射進牆、穿出內腔，算它離燈絲多近（磨砂讓它越遠越糊），再加上牆裡漫開的光。
import { THREE } from '../core.js';
import { VERT_HEAD, LIGHT, depthMaterial, pchip } from './light.js';

const OUT = [[7.5, .65], [4.74, .65], [4.4, .657], [4.06, .664], [3.71, .672], [3.37, .693], [3.03, .722], [2.69, .764], [2.34, .822], [2, .893], [1.66, .986], [1.31, 1.1], [.97, 1.243], [.63, 1.415], [.29, 1.615], [.107, 1.75], [0, 1.75]];
const INN = [[7.5, .443], [6.24, .445], [4.03, .457], [3.3, .51], [2.55, .582], [1.91, .69], [1.26, .914], [.94, 1.046], [.73, 1.12], [.57, 1.146], [.41, 1.08], [.26, .9], [.2, .75], [0, .75]];
export const outer = pchip(OUT), inner = pchip(INN), TALL = 7.5;

// 著色器查半徑用的一維表（線性內插）
function profile() { const N = 512, d = new Uint16Array(N * 4), H = THREE.DataUtils.toHalfFloat; for (let i = 0; i < N; i++) { const y = i / (N - 1) * TALL; d[i * 4] = H(outer(y)); d[i * 4 + 1] = H(inner(y)); d[i * 4 + 3] = H(1); } const t = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
const PROF = `uniform sampler2D prof; vec2 rad(float y){ return texture(prof,vec2((clamp(y/7.5,0.,1.)*511.+.5)/512.,.5)).rg; } vec2 dRad(float y){ return (rad(y+.035)-rad(y-.035))/.07; }`;

// 繞一圈的網格：a＝(圓周 0–1, 半徑, 高, 種類)、nn＝(徑向, 高向) 法線。種類 0 外 1 內 2 頂緣 3 底緣 4 切面
function shell(U = 96) {
  const A = [], N = [], I = [], ring = (r, h, nr, nh, k, n = U) => { const o = A.length / 4; for (let i = 0; i <= n; i++) { A.push(i / n, r, h, k); N.push(nr, nh); } return o; }, join = (a, b, n = U) => { for (let i = 0; i < n; i++) I.push(a + i, b + i, a + i + 1, a + i + 1, b + i, b + i + 1); };
  const hs = (f, n, pw) => { const s = new Set(f.map(p => p[0])); for (let i = 0; i <= n; i++) s.add(TALL * (i / n) ** pw); return [...s].sort((a, b) => a - b); };
  const wall = (f, pts, k, sg) => { let p = -1; for (const h of hs(pts, 74, 1.7)) { const e = .004, s = (f(Math.min(TALL, h + e)) - f(Math.max(0, h - e))) / (Math.min(TALL, h + e) - Math.max(0, h - e)), l = Math.hypot(1, s), o = ring(f(h), h, sg / l, -s * sg / l, k); if (p >= 0) join(p, o); p = o; } };
  wall(outer, OUT, 0, 1); wall(inner, INN, 1, -1);
  { const e = .03, r0 = inner(TALL), r1 = outer(TALL); let p = ring(r0, TALL - .001, 0, 1, 2); for (const r of [r0 + e, (r0 + r1) / 2, r1 - e, r1]) { const o = ring(r, TALL, 0, 1, 2); join(p, o); p = o; } } join(ring(inner(0), 0, 0, -1, 3), ring(outer(0), 0, 0, -1, 3));
  for (const u of [0, 1]) { let p = -1; for (const h of hs([...OUT, ...INN], 60, 1.5)) { const o = A.length / 4; for (let i = 0; i <= 3; i++) { const r = inner(h) + (outer(h) - inner(h)) * i / 3; A.push(u, r, h, 4); N.push(0, 0); } if (p >= 0) for (let i = 0; i < 3; i++) I.push(p + i, o + i, p + i + 1, p + i + 1, o + i, o + i + 1); p = o; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(A.length / 4 * 3), 3)); g.setAttribute('a', new THREE.BufferAttribute(new Float32Array(A), 4)); g.setAttribute('nn', new THREE.BufferAttribute(new Float32Array(N), 2)); g.setIndex(I); return g;
}
const PLACE = `in vec4 a; in vec2 nn; uniform float cut; vec3 place(out vec3 n, out float th){ th=mix(cut,6.2831853-cut,a.x); vec3 e=vec3(sin(th),0.,cos(th)), t=vec3(e.z,0.,-e.x); n=vec3(e.x*nn.x,nn.y,e.z*nn.x); if(a.w>3.5) n=a.x<.5?-t:t; float r=a.y; if(a.w>3.5&&cut<.002) r=.6; return vec3(e.x*r,a.z,e.z*r); }`;
const VERT = `${VERT_HEAD}${PLACE} out vec3 vP, vN, vW; out float vT; flat out float vK; void main(){ vec3 n; float th; vec3 p=place(n,th); vP=p; vN=n; vT=th; vK=a.w; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;

const FRAG = `${LIGHT}${PROF}
in vec3 vP, vN, vW; in float vT; flat in float vK; out vec4 o; uniform vec3 fA, fB; uniform float spin, vis, hatch, cut;
const vec3 MILK=vec3(.66,.60,.505);
// 燈絲與它在管子裡被拉長的倒影：軸向的亮度（燈絲段是 1，兩端外慢慢暗）
float along(float u, float L){ return u<0.?exp(u/1.0):exp(-max(0.,u-L)/4.6); }
// 內壁高度 y 處受到的光，長直段約為 1
float wallE(float y){ float r=rad(y).y, a=fA.y-y, b=fB.y-y, r2=r*r; float E=.5*((b/(r2+b*b)+atan(b/r)/r)-(a/(r2+a*a)+atan(a/r)/r)); return E*r/1.5708*mix(1.,.45/r,.75)+.82*exp(-max(0.,-b)/5.)*exp(-max(0.,a)/1.9)*smoothstep(-1.5,1.5,-b+a*.0+1.5)*mix(.62,1.,smoothstep(0.,2.,-b)); }
// 視線 Q+t·d 與燈絲的最近距離 → 糊掉之後看到多少
float seen(vec3 Q, vec3 d, float s0, out float near){ vec3 f=fB-fA; float L=length(f); f/=L; vec3 w=Q-fA; float b=dot(d,f), d1=dot(d,w), e=dot(f,w), q=max(1e-3,1.-b*b), t=max(0.,(b*e-d1)/q), u=(e-b*d1)/q; near=length(w+d*t-f*u); float g=sqrt(.0125+pow(.19*t+.16*s0,2.)), x=near/g; return along(u,L)*(.80*exp(-.5*x*x)+.20/(1.+.35*x*x))*(.17/g); }
void main(){
  vec3 P=vP, N=normalize(vN), V=normalize(cameraPosition-vW), K=keyDir; mat3 M=mat3(modelMatrix); vec3 Vl=V*M; float px=max(length(dFdx(vP)),length(dFdy(vP))), ang=vT+spin, r=length(P.xz), e=wallE(P.y); int k=int(vK+.5);
  if(dot(N,Vl)<0.) N=-N; vec3 Nw=M*N; vec2 ly=layers(P.y,ang,px); float sh=shadow(vW,Nw), nl=dot(Nw,K), nv=sat(dot(N,Vl)), k0=keyAt(vW); vec3 c=vec3(0), KC=keyColor*k0;
  vec3 hot=mix(vec3(1.,.33,.055),vec3(1.,.585,.255),smoothstep(0.,.45,lamp)); // 微亮偏橘、全亮偏白
  float mott=n3(vec3(ang*2.6,P.y*7.,1.)).a, mott2=n3(vec3(ang*9.,P.y*13.,5.)).a*sat(1.6-px/.03);
  if(k==0){ // 外側
    vec3 d=refract(-Vl,N,.667); vec2 rd=d.xz; float A=dot(rd,rd), B=dot(P.xz,rd), y=P.y, s=0., D=1.; for(int i=0;i<4;i++){ float ri=rad(y).y; D=B*B-A*(dot(P.xz,P.xz)-ri*ri); s=(-B-sqrt(max(D,0.)))/A; y=clamp(P.y+s*d.y,.02,7.48); }
    vec3 Q=P+d*s; Q.y=y; vec2 dr=dRad(y); float qa=atan(Q.x,Q.z)+spin; vec3 wob=vec3(n3(vec3(qa*1.6,y*2.4,7.)).rgb)*.05*smoothstep(1.9,.5,y); vec3 Ni=normalize(vec3(normalize(Q.xz+1e-5),-dr.y).xzy+wob), d2=refract(d,Ni,1.5); float tir=step(dot(d2,d2),.5); if(tir>.5) d2=reflect(d,Ni);
    float near, inn=smoothstep(-.012,.02,D), core=seen(Q,d2,s,near)*inn*(1.-.45*tir), F=fres(nv,.045); vec3 thru=exp(-s*vec3(.35,.75,1.5));
    float grain=1.+.10*ly.y+.05*mott2+.035*mott; float flare=smoothstep(2.6,.7,P.y);
    c+=hot*thru*core*7.4*lamp*grain*(1.-F)*mix(1.,.62,flare);                                   // 直接看見的燈絲
    c+=amber(lamp*(.62+1.55*e+.30*smoothstep(.55,.0,P.y))*(.66+.34*nv)*(1.+.25*(1.-inn))*grain);         // 牆裡漫開的光
    // 沒亮的時候：乳白帶暖，燈絲是中間一道隱約的褐
    float w=sat((nl+.75)/1.75); vec3 m=MILK*mix(vec3(1.),vec3(.50,.33,.20),sat(core*1.15)*.62)*(.94+.06*mott); c+=m*(KC*(.72*w*w*mix(.45,1.,sh)+.05)+env(Nw)*1.9*(.55+.45*nv))*.5;
    // 層紋把反光拉成一道直的高光
    vec3 Nb=normalize(Nw+vec3(0,ly.x*.5,0)), R=reflect(-V,Nb); R.y=mix(R.y,K.y,.72); float hi=pow(sat(dot(normalize(R),K)),22.); c+=KC*(hi*(.10+.9*F)*.75*(1.+.8*ly.y)+softbox(reflect(-V,Nb))*F*.8)*sh+env(R)*F*1.6;
  } else if(k==1){ // 內壁（開口往下看、切開時看到的那一面）
    float open=max(exp(-(7.5-P.y)/.9),smoothstep(0.,1.2,cut)), g=1.+.09*ly.y+.05*mott2+.05*mott; vec3 R=reflect(-Vl,N); float near, sp=seen(P,R,.35,near);
    c+=amber(lamp*(3.4*e+.55)*g)*vec3(1.,1.05,1.16)+hot*sp*lamp*2.2; c+=MILK*(KC*sat(nl*.6+.4)*.22*sh+env(Nw)*1.3)*.5*open;
  } else if(k==4){ // 切面：光從內緣滲進牆裡，細斜線照尺寸圖的畫法
    vec2 rr=rad(P.y); float t=sat((r-rr.y)/max(.02,rr.x-rr.y)), x=(P.x+P.y)/.1414*.80, w=fwidth(x), ln=(1.-smoothstep(.45*w,1.45*w,abs(fract(x)-.5)))*sat(1.5-w*2.4);
    vec3 glow=amber(lamp*((2.3*e+.30)*exp(-(r-rr.y)/.34)+.95*e+.42))*vec3(1.,1.03,1.10); c+=glow*(1.+.05*mott); c+=MILK*(KC*.05+env(vec3(0,.4,1.))*1.2)*.5; float rim=smoothstep(1.7,.2,min(t,1.-t)*(rr.x-rr.y)/px); c=mix(c,c*vec3(.50,.40,.30),ln*hatch*.85); c+=glow*rim*.55;
  } else { // 上下緣
    float g=1.+.16*n3(vec3(P.xz*9.,2.)).a+.08*n3(vec3(P.xz*22.,4.)).a; c+=amber(lamp*(.9+.5*e)*g); vec3 R=reflect(-V,Nw); c+=MILK*g*(KC*(.60*sat(nl)*sh+.03)+env(Nw)*1.5)*.45+KC*softbox(R)*.05*sh+env(R)*fres(nv,.05)*1.4; }
  o=vec4(mix(haze,c,vis),1.); }`;

export function createColumn(L) {
  const u = { ...L, prof: { value: profile() }, fA: { value: new THREE.Vector3(0, 1.45, 0) }, fB: { value: new THREE.Vector3(0, 5.25, 0) }, cut: { value: 0 }, spin: { value: 0 }, vis: { value: 1 }, hatch: { value: 1 } };
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: u, side: THREE.DoubleSide }), mesh = new THREE.Mesh(shell(), mat); mesh.frustumCulled = false;
  mesh.userData.depth = depthMaterial(`${VERT_HEAD}${PLACE} void main(){ vec3 n; float th; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(place(n,th),1.); }`, { cut: u.cut });
  return { mesh, u, dispose() { mesh.geometry.dispose(); mat.dispose(); u.prof.value.dispose(); } };
}

// 燈絲：陶瓷基板外裹一層螢光膠，長 3.8、直徑 0.3，兩端各 0.5 的金屬腳。原點在中點
export function createFilament(L) {
  const P = [], N = [], C = [], I = [], add = (ps, ns, kind, idx) => { const o = P.length / 3; ps.forEach((p, i) => { P.push(...p); N.push(...ns[i]); C.push(kind); }); idx.forEach(i => I.push(o + i)); };
  { const S = 20, prof = []; for (const s of [-1, 1]) { const q = []; for (let i = 0; i <= 5; i++) { const t = i / 5 * Math.PI / 2; q.push([.15 - .07 * (1 - Math.cos(t)), 1.83 + .07 * Math.sin(t), Math.cos(t), Math.sin(t)]); } q.push([.001, 1.9, 0, 1]); (s < 0 ? q.reverse() : q).forEach(([r, y, a, b]) => prof.push([r, y * s, a, b * s])); if (s < 0) for (let i = 1; i < 12; i++) prof.push([.15, -1.83 + 3.66 * i / 12, 1, 0]); }
    const ps = [], ns = [], ix = []; prof.forEach(([r, y, a, b], j) => { for (let i = 0; i <= S; i++) { const t = i / S * Math.PI * 2, w = 1 + .02 * Math.sin(t * 3 + y * 1.7); ps.push([Math.sin(t) * r * w, y, Math.cos(t) * r * w * .86]); ns.push([Math.sin(t) * a, b, Math.cos(t) * a / .86]); if (j < prof.length - 1 && i < S) { const k = j * (S + 1) + i; ix.push(k, k + 1, k + S + 1, k + 1, k + S + 2, k + S + 1); } } }); add(ps, ns, 0, ix); }
  const box = (x, y, z, w, h, d, kind) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, ps = [], ns = []; for (let i = 0; i < p.count; i++) { ps.push([p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z]); ns.push([n.getX(i), n.getY(i), n.getZ(i)]); } add(ps, ns, kind, ps.map((_, i) => i)); };
  for (const s of [-1, 1]) { box(0, s * 1.80, .118, .10, .16, .035, 1); box(.005 * s, s * 2.14, 0, .085, .52, .026, 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(C), 1)); g.setIndex(I);
  const u = { ...L, vis: { value: 1 }, self: { value: 1 } };
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, side: THREE.DoubleSide, vertexShader: `${VERT_HEAD} in vec3 position, normal; in float kind; out vec3 vP, vN, vW; flat out float vK; void main(){ vP=position; vK=kind; vN=normalize(mat3(modelMatrix)*normal); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `${LIGHT} in vec3 vP, vN, vW; flat in float vK; out vec4 o; uniform float vis, self;
void main(){ vec3 N=normalize(vN), V=normalize(cameraPosition-vW); if(dot(N,V)<0.) N=-N; float nl=dot(N,keyDir), nv=sat(dot(N,V)), sh=shadow(vW,N); vec3 c;
  if(vK>.5){ vec3 R=reflect(-V,N); c=vec3(.62,.58,.53)*(env(R)*2.4+keyColor*(ggx(N,V,keyDir,.35)+softbox(R)*.12)*sh)+amber(lamp*.5*exp(-(abs(vP.y)-1.8)*4.)); }
  else { float die=.5+.5*cos(vP.y*6.2832/.17), seg=smoothstep(1.86,1.70,abs(vP.y)), w=sat((nl+.5)/1.5); c=vec3(.80,.56,.31)*(keyColor*w*sh+env(N)*1.9)*.5; // 沒亮時是杏黃的螢光膠
    float I=self*lamp, low=1.-smoothstep(.05,.5,lamp); vec3 hot=mix(vec3(1.,.30,.045),vec3(1.,.66,.36),smoothstep(0.,.5,lamp)); c+=hot*I*24.*seg*(.50+.50*nv)*mix(1.,.92+.17*die*die*nv*nv,low); }
  o=vec4(mix(haze,c,vis),1.); }` });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; return { mesh, u, dispose() { g.dispose(); mat.dispose(); } };
}
