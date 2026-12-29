// 「來處」：天亮前的花蓮礫石灘，正上方往下看。單位公分；世界 x 向右、z 向下（畫面）、y 朝鏡頭。
// 石頭不用圖檔：載入時 CPU 把幾千顆石頭一顆顆落到高度圖上排好，GPU 拍一次顏色／法線＋高度／天光遮蔽，之後每幀只要一道滿版著色。
// 浪沒有累積狀態：岸線、水深、泡沫的老化全由 p 決定，時間只負責呼吸。
import { THREE, Pass, GLSL, target, clamp, smooth, lerp } from './core.js';
import { createStone, poseHandoff, HANDOFF, NOISE3, MATERIAL, noiseTexture, warmStone, rng } from './stone.js';

// 準備工作寫成 generator，每做 5 毫秒就把時間還給畫面，開場不會卡
const nap = (ms = 0) => new Promise(r => setTimeout(r, ms));
const run = async g => { let t = performance.now(), r; while (!(r = g.next()).done) if (performance.now() - t > 5) { await nap(); t = performance.now(); } return r.value; };

// ── 落石：每顆在幾個隨機位置裡挑最低的地方躺下，順著底下的坡微微傾斜
const HW = 37, HH = 26, G = .125, NX = Math.ceil(HW * 2 / G), NZ = Math.ceil(HH * 2 / G);
function* lay(seed) {
  const r = rng(seed), H = new Float32Array(NX * NZ), out = [], q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), m = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3();
  const gx = x => (x + HW) / G, gz = z => (z + HH) / G, hero = { x: 0, z: 0, a: 3.75, c: 2.85, on: false };
  // 橢球在 (dx,dz) 的下緣／上緣高度：解二次式
  const quad = (a, b, c, Q) => { m.makeRotationFromQuaternion(Q); const e = m.elements, A = 1 / a / a, B = 1 / b / b, C = 1 / c / c, M = (i, j) => e[i] * e[j] * A + e[4 + i] * e[4 + j] * B + e[8 + i] * e[8 + j] * C; return [M(0, 0), M(1, 1), M(2, 2), M(0, 1), M(1, 2), M(0, 2)]; };
  const foot = (x, z, R, K, f) => { const x0 = Math.max(0, Math.ceil(gx(x - R))), x1 = Math.min(NX - 1, Math.floor(gx(x + R))), z0 = Math.max(0, Math.ceil(gz(z - R))), z1 = Math.min(NZ - 1, Math.floor(gz(z + R)));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const dx = i * G - HW - x, dz = j * G - HH - z, B = K[3] * dx + K[4] * dz, C = K[0] * dx * dx + 2 * K[5] * dx * dz + K[2] * dz * dz - 1, D = B * B - K[1] * C; if (D > 0) { const s = Math.sqrt(D) / K[1], c = -B / K[1]; f(j * NX + i, c - s, c + s, dx, dz); } } };
  const rest = (x, z, R, K) => { let y = -1e9; foot(x, z, R, K, (i, lo) => { const v = H[i] - lo; if (v > y) y = v; }); return y; };
  function* drop(n, a0, a1, tries, avoid = 0) {
    for (let k = 0; k < n; k++) { yield; const t = r(), a = lerp(a0, a1, t * t) / 2, c = a * (.62 + r() * .33), b = a * (.34 + r() * .30), yaw = r() * Math.PI * 2; q.setFromAxisAngle(up, yaw); const K = quad(a, b, c, q); let best = null;
      for (let j = 0; j < tries; j++) { const x = (r() * 2 - 1) * (HW - .5), z = (r() * 2 - 1) * (HH - .5); if (hero.on) { const hx = x / (hero.a + a * avoid), hz = z / (hero.c + a * avoid); if (hx * hx + hz * hz < 1) continue; } const y = rest(x, z, a, K); if (!best || y < best.y) best = { x, y, z }; }
      if (!best) continue; let sx = 0, sz = 0, w = 0; foot(best.x, best.z, a, K, (i, lo, hi, dx, dz) => { const h = H[i]; sx += h * dx; sz += h * dz; w += dx * dx + dz * dz; }); w = Math.max(w, 1e-6) / 2; sx = clamp(sx / w * .75, -.55, .55); sz = clamp(sz / w * .75, -.55, .55); // 底下的坡
      nv.set(-sx, 1, -sz).normalize(); q2.setFromUnitVectors(up, nv).multiply(q); const K2 = quad(a, b, c, q2); let y = rest(best.x, best.z, a, K2) - b * .10; foot(best.x, best.z, a, K2, (i, lo, hi) => { if (y + hi > H[i]) H[i] = y + hi; });
      out.push({ p: [best.x, y, best.z], q: q2.toArray(), h: [a, b, c], s: r(), t: r(), e: r(), g: r() }); } }
  yield* drop(520, 2.2, 5.2, 3); // 底層
  const Kh = quad(hero.a, 1.55, hero.c, q.setFromAxisAngle(up, 0)), hy = rest(0, 0, hero.a, Kh) - .25, bed = H.slice(); foot(0, 0, hero.a, Kh, (i, lo, hi) => { H[i] = Math.max(H[i], hy + hi); }); hero.on = true; // 主角先躺好，別的石頭只能靠著它
  yield* drop(58, 3.9, 6.2, 4, .92); yield* drop(450, 2.1, 4.1, 5, .80); yield* drop(1450, .95, 2.2, 6, .62); yield* drop(3000, .40, 1.0, 5, .45);
  let mean = 0; for (const v of H) mean += v; return { out, heroY: hy, mean: mean / H.length };
}

// 泡沫的底紋：大中小圓孔互相擠著塞滿一片可循環的方磚（邊長 FS 公分）；孔與孔之間的縫就是泡沫，所以線是圓弧、粗細均勻
const FS = 26, FN = 1024;
function* pack(seed) { // 回傳每一點 [離孔緣幾公分（負的在孔裡）, 那個孔的半徑]
  const r = rng(seed), X = [], Y = [], R = [], wrap = d => { d = Math.abs(d); return d > FS / 2 ? FS - d : d; };
  for (const [n, lo, hi] of [[260, 1.0, 2.4], [1600, .50, 1.4], [5000, .24, .75], [9000, .12, .36]]) for (let k = 0; k < n; k++) { if (k % 40 === 0) yield; const x = r() * FS, y = r() * FS; let g = hi * (.45 + .55 * r()); for (let i = 0; i < X.length && g >= lo; i++) { const dx = wrap(x - X[i]), dy = wrap(y - Y[i]), m = g + R[i]; if (dx < m && dy < m) { const d = Math.sqrt(dx * dx + dy * dy) - R[i]; if (d < g) g = d; } } if (g >= lo) { X.push(x); Y.push(y); R.push(g); } }
  const f = new Float32Array(FN * FN * 2), q = FN / FS; for (let i = 0; i < f.length; i += 2) f[i] = .3; for (let i = 0; i < X.length; i++) { if (i % 12 === 0) yield; const e = (R[i] + .3) * q, cx = X[i] * q, cy = Y[i] * q, rr = R[i]; for (let b = Math.ceil(cy - e); b <= cy + e; b++) { const o = ((b % FN) + FN) % FN * FN, dy = b - cy; for (let a = Math.ceil(cx - e); a <= cx + e; a++) { const dx = a - cx, v = Math.sqrt(dx * dx + dy * dy) / q - rr, j = (o + ((a % FN) + FN) % FN) * 2; if (v < f[j]) { f[j] = v; f[j + 1] = rr; } } } }
  return f;
}

const cubeGrid = N => { const V = [], I = []; for (let f = 0; f < 6; f++) { const a = f >> 1, s = f & 1 ? 1 : -1, o = V.length / 3; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const q = [0, 0, 0]; q[a] = s; q[(a + 1) % 3] = Math.tan((i / N * 2 - 1) * Math.PI / 4); q[(a + 2) % 3] = Math.tan((j / N * 2 - 1) * Math.PI / 4); const l = Math.hypot(...q); V.push(q[0] / l, q[1] / l, q[2] / l); if (i < N && j < N) { const x = o + j * (N + 1) + i, y = x + N + 1; s > 0 ? I.push(x, x + 1, y, y, x + 1, y + 1) : I.push(x, y, x + 1, y, y + 1, x + 1); } } } return [new Float32Array(V), new Uint16Array(I)]; };

const GV = `precision highp float; precision highp int; in vec3 position; in vec4 ip, iq, ih, is; uniform mat4 projectionMatrix, viewMatrix; out vec3 vL, vN; out float vY; flat out vec4 vS; flat out vec3 vH;${NOISE3}
vec3 rot(vec4 q, vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
// 天然卵石：超橢球＋蛋形＋三角圓＋不規則起伏，沒有兩顆一樣
vec3 shp(vec3 u){ float p=ih.w; vec3 a=abs(u); float r=pow(pow(a.x,p)+pow(a.y,p)+pow(a.z,p),-1./p), th=atan(u.z,u.x+1e-5), eq=1.-u.y*u.y; r*=1.+eq*(.055*is.z*cos(3.*th+is.x*21.)+.045*cos(2.*th+is.x*37.)+.016*cos(5.*th+is.x*57.)*is.z); vec3 o=vec3(is.x*9.7,is.y*8.3,is.x*5.1+is.w*3.); r*=1.+.060*n3(u*.80+o).a+.018*n3(u*2.1+o.yzx).a; vec3 q=u*r; q.z*=1.+.20*(is.w-.5)*q.x; q.y*=1.+.24*(is.y-.5)*q.x; return q*ih.xyz; }
void main(){ vec3 u=position, t=normalize(cross(u,abs(u.y)<.9?vec3(0,1,0):vec3(1,0,0))), b=cross(u,t), p0=shp(u), p1=shp(normalize(u+t*.06)), p2=shp(normalize(u+b*.06)); vL=p0; vN=rot(iq,normalize(cross(p1-p0,p2-p0))); if(dot(vN,rot(iq,u/ih.xyz))<0.) vN=-vN; vec3 w=ip.xyz+rot(iq,p0); vY=w.y; vS=vec4(ip.w,is.xyz); vH=ih.xyz; gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
const GF = `precision highp float; precision highp int; in vec3 vL, vN; in float vY; flat in vec4 vS; flat in vec3 vH; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;${NOISE3}${MATERIAL}
// 花蓮的石頭：灰綠片岩、灰白大理石、帶石英脈的深灰板岩、灰砂岩、少許褐、蛇紋石、片麻岩
float vein(vec3 P, vec3 o, float f, float w){ float n=n3(P*f+o).a+.35*n3(P*f*2.3+o.zxy).a, g=max(length(vec2(dFdx(n),dFdy(n))),.0001); return 1.-smoothstep(w,w+max(g*1.4,.05),abs(n)); }
float cut(vec3 P, vec3 h, float w){ vec3 n=normalize(h-.5); float d=dot(P,n)-(h.y-.5)*1.2+.10*n3(P*.9+h*9.).a+.02*n3(P*3.5).a, g=fwidth(d); return 1.-smoothstep(w,w+max(g,.012),abs(d)); }
void main(){ int k=int(vS.x+.5); vec3 P=vL, o=vec3(vS.y*31.,vS.z*17.,vS.y*13.+vS.w*7.), h=h3(ivec3(o*997.)); float tone=.80+.45*h.x, gl=.3; vec3 c; vec4 g=n3(P*2.2+o), f=n3(P*9.+o); float gr=n3(P*17.+o).a, gr2=n3(P*36.).a, cl=n3(P*.55+o).a;
  if(k==0){ Mat m=mPebble(P,o,1.); c=m.col*vec3(.86,.93,.94); gl=.25; }
  else if(k==1){ c=mix(vec3(.38,.385,.375),vec3(.56,.555,.53),sat(.5+.7*cl)); float v=vein(P*vec3(1.,1.,.5),o,.42,.015)*smoothstep(-.1,.5,n3(P*.7-o).a); c=mix(c,vec3(.23,.24,.245),v*.5); c*=1.+.12*g.a+.07*gr+.05*gr2; c=mix(c,vec3(.46,.41,.33),sat(h.y*1.6-1.1)*.5); gl=.5; }
  else if(k==2){ c=vec3(.056,.061,.067)*(1.+.40*cl+.25*g.a+.20*gr+.12*gr2); float q=h.z<.42?cut(P,h,.008+.055*h.x*h.x*h.x):0.; q=max(q,h.y>.80?cut(P,h.zxy,.006+.012*h.x):0.); c=mix(c,vec3(.50,.49,.46)*(1.+.12*gr),q*sat(.75+.8*g.a)); gl=.45; }
  else if(k==3){ c=mix(vec3(.112,.116,.115),vec3(.205,.206,.198),sat(.5+.55*cl+.2*g.a)); c*=1.+.18*gr+.20*gr2; if(h.z>.80) c=mix(c,vec3(.34,.335,.31),cut(P,h,.012)*sat(.6+g.a)); gl=.2; }
  else if(k==4){ c=mix(vec3(.100,.070,.053),vec3(.190,.140,.105),sat(.5+.6*cl+.25*g.a)); c*=1.+.18*gr+.12*gr2; gl=.2; }
  else if(k==5){ c=mix(vec3(.038,.050,.043),vec3(.100,.122,.102),sat(.45+.7*g.a+.4*cl)); c=mix(c,vec3(.22,.25,.21),vein(P,o.zxy,.8,.01)*.25*smoothstep(0.,.5,n3(P*.6-o).a)); gl=.6; }
  else { vec3 n=normalize(vec3(.2,.8,.5)); float b=dot(P,n)*3.2+1.1*n3(P*.5+o).a; float s=n3(vec3(b,o.xy)).a+.35*n3(vec3(b*2.7,o.yz)).a; c=mix(vec3(.085,.088,.088),vec3(.36,.355,.335),smoothstep(-.25,.45,s+.35*gr)); c*=1.+.2*gr2; gl=.3; }
  c*=tone; c=mix(vec3(dot(c,vec3(.3,.6,.1))),c,.80);
  vec3 N=normalize(vN); vec3 d=(g.xyz*.026+f.xyz*.028+n3(P*21.+o).xyz*.030+n3(P*47.).xyz*.024)*(.55+.9*h.y*h.y)*(k==1||k==5?.6:1.); N=normalize(N-(d-dot(d,N)*N)); // 細凹凸（雜訊自帶梯度）
  o0=vec4(sqrt(max(c,0.)),gl); o1=vec4(N.x,N.z,vY,h.y); }`;

// 底下的粗砂：石縫裡看得到一點
const SV = `precision highp float; in vec3 position; uniform mat4 projectionMatrix, viewMatrix; out vec3 vP; void main(){ vP=vec3(position.x,0.,position.y); gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const SF = `precision highp float; precision highp int; in vec3 vP; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;${NOISE3}
void main(){ vec3 P=vP; vec4 a=ball(vec3(P.xz*3.1,1.3),.95,.25,.48), b=ball(vec3(P.zx*6.3+7.,2.4),.95,.25,.48); float h=max(sqrt(max(0.,a.y*a.y-(a.x+a.y)*(a.x+a.y)))/3.1,sqrt(max(0.,b.y*b.y-(b.x+b.y)*(b.x+b.y)))/6.3); vec3 c=mix(vec3(.10,.10,.095),vec3(.24,.235,.22),a.z*.6+b.z*.4)*(1.+.3*n3(P*8.).a); vec3 N=normalize(vec3(-dFdx(h)*6.,1.,dFdy(h)*6.)); o0=vec4(sqrt(c),.2); o1=vec4(N.x,N.z,h-.4,.5); }`;

export default async function create({ THREE: T, renderer, quality = 'high' }) {
  await warmStone(T, run); const N3 = noiseTexture(T), bed = await run(lay(20250816)), holes = await run(pack(5)), any = new T.Camera(), built = p => renderer.compileAsync ? renderer.compileAsync(p.scene || p, any).catch(() => {}) : 0; // built：請顯示晶片在旁邊編譯，不擋畫面
  // 種類的比例（大理石少一點、褐色零星）
  const pick = v => { let i = 0; for (const w of [.18, .13, .27, .29, .03, .04, .06]) { if ((v -= w) < 0) return i; i++; } return 3; };
  const scene = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 100); cam.up.set(0, 0, -1); cam.position.set(0, 60, 0); cam.lookAt(0, 0, 0);
  const gm = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: GV, fragmentShader: GF, uniforms: { N3: { value: N3 } } }), sm = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: SV, fragmentShader: SF, uniforms: { N3: { value: N3 } } });
  const plane = new T.Mesh(new T.PlaneGeometry(HW * 2 + 4, HH * 2 + 4), sm); plane.frustumCulled = false; sm.side = T.DoubleSide; scene.add(plane);
  const groups = [[2.6, 22], [1.2, 14], [.5, 9], [0, 6]].map(([min, N], gi, all) => { const max = gi ? all[gi - 1][0] : 99, L = bed.out.filter(o => o.h[0] * 2 >= min && o.h[0] * 2 < max).sort((a, b) => b.p[1] - a.p[1]), [V, I] = cubeGrid(N), g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(V, 3)); g.setIndex(new T.BufferAttribute(I, 1));
    const A = ['ip', 'iq', 'ih', 'is'].map(k => { const a = new T.InstancedBufferAttribute(new Float32Array(L.length * 4), 4); g.setAttribute(k, a); return a; }), m = new T.Mesh(g, gm); m.frustumCulled = false; scene.add(m);
    return { mesh: m, fill(x, z) { let n = 0; for (const o of L) if (Math.abs(o.p[0]) < x + o.h[0] * 1.3 && Math.abs(o.p[2]) < z + o.h[0] * 1.3) { A[0].array.set([...o.p, pick(o.t)], n * 4); A[1].array.set(o.q, n * 4); A[2].array.set([...o.h, 2.05 + o.e * .75], n * 4); A[3].array.set([o.s, o.t * 13 % 1, o.g, o.e], n * 4); n++; } g.instanceCount = n; for (const a of A) a.needsUpdate = true; } }; });

  let W = 1, Hh = 1, vw = 45, vh = 28, gw = 1, gh = 1, gb = null, ao = null;
  // 天光遮蔽：高度圖就是正上方看得到的一切，往 16 個方向找地平線
  const aoPass = new Pass(`uniform sampler2D g1; uniform vec2 gs;
void main(){ float h=texture(g1,uv).z, s=0., c=0.; for(int i=0;i<16;i++){ float a=(float(i)+.5)*.392699, m=0., t=.10; vec2 d=vec2(cos(a),sin(a)); for(int j=0;j<11;j++){ float q=texture(g1,uv+d*t/gs).z-h; m=max(m,q/t); t*=1.42; } float sn=m/sqrt(1.+m*m); s+=1.-sn*sn; c+=1.-sn; } o=vec4(s/16.,c/16.,0.,1.); }`, { g1: { value: null }, gs: { value: new T.Vector2() } });
  const copy = new Pass('uniform sampler2D a; void main(){ o=texture(a,uv); }', { a: { value: null } }); let job = 0, timer = 0, sdw = null; const lastL = [9, 9, 9], done = { w: 0, h: 0, vw: 0 };
  async function bake(w, h, cw, ch) { // w h 像素、cw ch 涵蓋公分
    const me = ++job, bw = cw * 1.08, bh = ch * 1.08, ms = new T.WebGLRenderTarget(w, h, { count: 2, samples: 4, type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false, depthBuffer: true }); ms.textures[0].type = T.UnsignedByteType; groups.forEach(g => g.fill(bw / 2, bh / 2));
    const parts = [plane, ...groups.map(g => g.mesh)]; for (const [i, part] of parts.entries()) { if (me !== job) { ms.dispose(); return; }
      for (const q of parts) q.visible = q === part; Object.assign(cam, { left: -bw / 2, right: bw / 2, top: bh / 2, bottom: -bh / 2 }); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); renderer.setRenderTarget(ms); if (!i) { renderer.setClearColor(0, 1); renderer.clear(); } renderer.render(scene, cam); renderer.setRenderTarget(null); await nap(20); }
    if (me !== job) { ms.dispose(); return; } const keep = type => target(w, h, { type, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true }), G0 = keep(T.UnsignedByteType), G1 = keep(T.HalfFloatType), nao = target(w >> 1, h >> 1, { type: T.UnsignedByteType });
    [G0, G1].forEach((t, i) => { copy.u.a.value = ms.textures[i]; copy.render(renderer, t); }); ms.dispose(); aoPass.u.g1.value = G1.texture; aoPass.u.gs.value.set(bw, bh); aoPass.render(renderer, nao); renderer.setRenderTarget(null);
    gb?.dispose(); ao?.dispose(); sdw?.dispose(); gb = { textures: [G0.texture, G1.texture], dispose() { G0.dispose(); G1.dispose(); } }; ao = nao; sdw = target(w >> 1, h >> 1, { minFilter: T.NearestFilter, magFilter: T.NearestFilter }); lastL[0] = 9; gw = bw; gh = bh; Object.assign(done, { w, h, vw: cw }); }

  // 泡沫花紋（可無縫重複，一片 26 公分）：r＝離孔緣幾公分（負的在孔裡）、g＝那個孔多大、b＝一顆顆氣泡、a＝斷續
  const foamTex = target(1024, 1024, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, anisotropy: 4 });
  { const half = new Uint16Array(holes.length); await run((function* () { for (let i = 0; i < half.length; i++) { half[i] = T.DataUtils.toHalfFloat(holes[i]); if (i % 40000 === 0) yield; } })()); const pk = new T.DataTexture(half, FN, FN, T.RGFormat, T.HalfFloatType); pk.minFilter = pk.magFilter = T.LinearFilter; pk.needsUpdate = true; const f = new Pass(`${GLSL.noise}
float tn(vec2 p, float n){ vec2 i=floor(p), f=p-i; f=f*f*f*(f*(f*6.-15.)+10.); 
  #define Q(a) hash(mod(i+a,n)+n*1.7)
  return mix(mix(Q(vec2(0)),Q(vec2(1,0)),f.x),mix(Q(vec2(0,1)),Q(vec2(1)),f.x),f.y); }
float tf(vec2 u, float n){ return tn(u*n,n)*.5+tn(u*n*2.,n*2.)*.27+tn(u*n*4.,n*4.)*.15+tn(u*n*8.,n*8.)*.08; }
float bub(vec2 u, float n, float s){ vec2 p=u*n+(vec2(tn(u*n*.25,n*.25),tn(u*n*.25+7.,n*.25))-.5)*1.6, i=floor(p), f=p-i, c=vec2(0); float a=9., b=9.; for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ vec2 g=vec2(x,y), k=mod(i+g,n)+s; vec2 d=g+.5+(vec2(hash(k),hash(k+31.7))-.5)*.9-f; float l=length(d)-.34*hash(k+77.)*hash(k+9.); if(l<a){ b=a; a=l; c=d; } else b=min(b,l); }
  float w=1.-smoothstep(.02,.30,b-a); return .36+.40*w+.50*exp(-dot(c-vec2(.17,-.15),c-vec2(.17,-.15))*50.)+.12*smoothstep(0.,.5,a); } // 氣泡壁亮、左上一點月光
uniform sampler2D pk; void main(){ o=vec4(texture(pk,uv).rg,mix(mix(bub(uv,72.,5.),bub(uv,128.,40.),smoothstep(.36,.50,tf(uv,8.))),bub(uv,232.,90.),smoothstep(.45,.62,tf(uv+.4,8.))),tf(uv,12.)); }`, { pk: { value: pk } }); await built(f); f.render(renderer, foamTex); renderer.setRenderTarget(null); f.dispose(); pk.dispose(); }

  const st = createStone({ THREE: T, kind: 1, seed: 7 }), hs = new T.Scene(), hc = new T.PerspectiveCamera(24, 1, 1, 400); hs.add(st.mesh); let hrt = null, hr = 1; // 主角自己一張小圖
  const v = (...a) => ({ value: new (a.length === 2 ? T.Vector2 : a.length === 3 ? T.Vector3 : T.Vector4)(...a) }), n = x => ({ value: x });
  // 月光的影子：沿著光往回走，看高度圖有沒有石頭擋住。半解析度（連同天光遮蔽與高度存成一張），光的方向沒變就沿用上一張
  const shPass = new Pass(`uniform sampler2D g1, ga; uniform vec2 gs; uniform vec3 L; void main(){ vec2 d=vec2(L.x,-L.z)/length(L.xz)/gs; float tn=L.y/length(L.xz), h=texture(g1,uv).z+.03, t=.12, s=1.; for(int i=0;i<13;i++){ float z=texture(g1,uv+d*t).z; s=min(s,1.-smoothstep(0.,.10+t*.16,z-h-t*tn+.05*t)); t*=1.36; } o=vec4(s,texture(ga,uv).xy,h-.03); }`, { g1: n(null), ga: n(null), gs: v(1, 1), L: v(0, 1, 0) });

  // 每幀一道滿版著色：石灘 → 主角 → 水 → 泡沫 → 光。貼圖一律指定層級，才能「有水的地方才算水」
  const main = new Pass(`${NOISE3.replace(/texture\(N3, (p\*[\d.]+)\)/, 'textureLod(N3, $1, 0.)')}
uniform sampler2D g0, g1, gd, fm, h0, hd; uniform vec2 view, gs, D, px; uniform vec3 L, Lc, sky, gnd, bg; uniform vec4 sw, fo, reach, hero, hcam, pool, shad, rip; uniform float expo, time, lift, idx, pxcm, boil, tall;
const float BED=3.7, MID=5.3; // 石縫底、石面平均高
// 主角會把水分開：圓柱繞流的勢函數。x＝沿著浪的方向、y＝橫向
vec2 flow(vec2 X, float k){ vec2 q=vec2(dot(X,D),dot(X,vec2(-D.y,D.x))); float r2=max(1.,dot(q,q)/(hero.z*hero.z)); return vec2(q.x*(1.+k/r2),q.y*(1.-k/r2)); }
// 浪緣：一連串往前拱的弧，弧與弧之間收成尖角（雜訊用平滑內插，免得折線）
float n1(float v, float r){ float x=v*6.-.5, i=floor(x), f=x-i; return textureLod(N3,vec3((i+f*f*(3.-2.*f)+.5)/64.,r*.37,r*.61),0.).a; }
float lobes(float v, float s){ return 11.*abs(n1(v*.052,s))+4.4*abs(n1(v*.15,s+3.))+1.0*abs(n1(v*.40,s+5.))-4.; }
vec4 ft(vec2 u, float k){ return textureLod(fm,u,max(0.,log2(39.4*k/pxcm))); }
// 泡沫是平的一層：T＝老化（小孔先併掉、線變細、斷開）、bd＝前緣成片（小孔填滿，只剩圓洞）。x＝遮蔽，最厚六成；y＝氣泡的細明暗
vec2 foam(vec2 q, float T, float bd){ vec2 u=q/26.+vec2(.37,.18); u+=(vec2(ft(u*.29,.29).a,ft(u*.29+.5,.29).a)-.5)*.17; vec4 a=ft(u,1.), b=ft(u.yx*vec2(1.9,-1.9)+.37,1.9); float bb=ft(q*.113+.61,2.9).b, gr=bb-.6, br=T+(ft(u*.55+.2,.55).a-.5)*1.5;
  float w=mix(.072,.030,smoothstep(0.,.7,T))+bd*.36, rm=mix(0.,.62,smoothstep(.15,.85,T)), L1=smoothstep(-w-.028,-w+.016,a.r+gr*.05)*(1.-(1.-smoothstep(rm*.7,rm*1.2+.01,a.g))*step(a.r,.02))*(1.-smoothstep(.62,.92,br));
  float w2=.032+bd*.16, L2=smoothstep(-w2-.050,-w2+.030,b.r+gr*.06)*(1.-smoothstep(.10,.34,br-bd*.25)), rim=1.-smoothstep(0.,.075,abs(a.r+w-.03)); return vec2(min(.60,max(L1*(.48+.12*bd),L2*(.24+.32*bd)))*(.86+.14*sat(1.+gr*2.)),.60+.40*gr+.10*rim); }
float spec(float nh, float vh, float ro){ float a=ro*ro, d=nh*nh*(a*a-1.)+1.; return a*a/(3.1416*d*d)*(.04+.96*pow(1.-vh,5.))*.25; }
// 半解析度的影子與遮蔽放大回來：高度差太多的不混，石頭邊才不會鋸齒
vec3 shade(vec2 g, float H){ ivec2 r=textureSize(gd,0); vec2 x=g*vec2(r)-.5, f=fract(x); ivec2 i=ivec2(floor(x)); vec3 s=vec3(0); float w=0.; for(int k=0;k<4;k++){ ivec2 d=ivec2(k&1,k>>1); vec4 t=texelFetch(gd,clamp(i+d,ivec2(0),r-1),0); float q=(d.x==1?f.x:1.-f.x)*(d.y==1?f.y:1.-f.y)*exp(-abs(t.a-H)*7.)+1e-5; s+=t.rgb*q; w+=q; } return s/w; }
void main(){
  vec2 X=(uv-.5)*view; X.y=-X.y; vec2 g=vec2(X.x,-X.y)/gs+.5, hu=(uv*px-hero.xy)*hcam.x, Ld=normalize(L.xz); float lod=lift*2.4, tn=L.y/length(L.xz); vec3 V=vec3(0,1,0), Hv=normalize(L+V); float vh=dot(V,Hv);
  // 主角的高度（由深度換算），邊緣往石心借一點避免鋸齒
  bool in0=all(greaterThan(hu,vec2(.002)))&&all(lessThan(hu,vec2(.998))); float hh=-9.; if(in0){ vec2 k=normalize(vec2(.5)-hu)*hcam.x*1.5; float z=min(textureLod(hd,hu,0.).r,min(textureLod(hd,hu+k,0.).r,textureLod(hd,hu+k*2.,0.).r)); hh=textureLod(h0,hu,0.).a>.04?hero.w+shad.x+hcam.y-hcam.z*hcam.w/(hcam.w-z*(hcam.w-hcam.z)):-9.; }
  if(lift>.997){ vec4 ho=in0?textureLod(h0,hu,0.):vec4(0); o=vec4(bg*(1.-ho.a)+ho.rgb,1.); return; } // 交棒：只剩石頭
  float H0=max(textureLod(g1,g,lod).z,hh), hb=textureLod(g1,g,5.5).z;
  // ── 水在哪裡、多深
  float under=smoothstep(-.6,1.2,sw.y-6.4); vec2 q=flow(X,.85*(1.-under)), q0=flow(X,.55), P=vec2(q.x-fo.x,q.y); float R=sw.x+lobes(q.y,idx)*(.55+.45*sw.w), xi=R-q.x-.60*(hb-MID), rz=reach.x+lobes(q0.y,reach.y)-q0.x-.60*(hb-MID), lv=xi>0.?BED+(sw.y-BED)*(1.-exp(-xi/sw.z)):BED+xi*1.5, dep=lv-H0, cov=0., wd=0., caus=0.; vec2 rw=vec2(0); bool wat=xi>-.4;
  if(wat){ cov=smoothstep(-.03,.10,dep); wd=clamp(dep,0.,4.)*cov; float tb=fo.w*exp(-max(xi,0.)/7.); // 水面細波、折射、焦散
    vec2 rp=n3(vec3(P*vec2(.55,.75),time*.16)).xy*(.045+.10*tb)+n3(vec3(P*vec2(1.7,2.2),time*.33)).xy*(.035+.07*tb)+n3(vec3(P*vec2(3.7,4.3),time*.6)).xy*(.012+.03*tb); rp*=1.+boil*2.2*exp(-dot(X,X)*.05);
    rw=rp.x*D+rp.y*vec2(-D.y,D.x); if(rip.w>.004){ vec2 e=X-rip.xy; float d=length(e), k=d-rip.z; rw+=e/max(d,.05)*sin(k*4.4)*exp(-k*k*1.4)*rip.w; } vec2 rf=rw*wd*.32; g+=vec2(rf.x,-rf.y)/gs; hu+=vec2(rf.x,-rf.y)*pxcm*hcam.x; caus=1.15*pow(max(1.-abs(n3(vec3(P*vec2(.62,.85)+rp*1.5,time*.13)).a)*1.5,0.),5.)-.28; }
  // ── 石灘
  vec4 a=textureLod(g0,g,lod), b=textureLod(g1,g,lod); float H=b.z; vec3 S=shade(g,H); vec2 A=S.yz; float sh=S.x; vec3 c=a.rgb*a.rgb, N=vec3(b.x,sqrt(max(.02,1.-dot(b.xy,b.xy))),b.y);
  { mat2 M=mat2(cos(shad.z),sin(shad.z),-sin(shad.z),cos(shad.z)); vec2 k=M*(X+Ld*(hero.w+shad.x-H)/tn)/vec2(3.6,2.6), u=M*X/vec2(3.6,2.6); float so=.10+shad.x*.07; sh*=1.-shad.y*(1.-smoothstep(1.-so*1.2,1.+so,length(k))); A*=1.-.72*shad.y*exp(-pow(max(0.,length(u)-.86)*2.6,1.4)); } // 主角的影子與接觸陰影
  float past=smoothstep(-.5,.5,rz), wet=max(past*reach.z,smoothstep(-.2,.3,dep)*float(wat)), film=max(past*reach.w,cov), l=dot(c,vec3(.3,.6,.1)); c=mix(c,max(vec3(0),mix(vec3(l),c,1.25))*mix(.42,.60,a.a),wet);
  float ro=mix(.78,mix(.30,.13,film)+.08*b.w,wet), nl=max(0.,dot(N,L)), nh=max(0.,dot(N,Hv)), fr=.04+.96*pow(1.-N.y,5.); vec3 Rr=reflect(-V,N), amb=sky+Lc*.055*exp(-abs(R-q.x-1.5)*.30)*fo.w; // 泡沫本身很亮，會照到旁邊的石頭
  vec3 col=c*(Lc*nl*sh+mix(gnd,amb,.5+.5*N.y)*1.5708*A.x)*.5*(1.+cov*min(1.,wd)*caus); col+=Lc*nl/max(.2,N.y)*sh*min(.42,spec(nh,vh,ro)*mix(.25,.50,wet)+spec(nh,vh,.36)*.30*wet); col+=mix(gnd,amb,smoothstep(-.2,.7,Rr.y))*3.1416*fr*mix(.25,1.5,wet)*A.y;
  vec4 ho=in0?textureLod(h0,hu,0.):vec4(0); ho*=smoothstep(-.12,.12,hh-H); if(lift<=0.) col=col*(1.-ho.a)+ho.rgb; // 還躺著：先畫石頭，水和泡沫蓋在上面
  vec2 f1=vec2(0); float nz=0., st=0.;
  if(wat){ // ── 水的顏色、月光碎閃、乳白的細氣泡
    col=mix(col,col*exp(-vec3(.30,.17,.14)*wd)+vec3(.0016,.0030,.0038)*wd,cov); vec2 gl=rw*2.4+n3(vec3(P*vec2(2.3,1.2),time*.55)).x*.16*D; float ws=spec(max(0.,dot(normalize(vec3(gl.x,1.,gl.y)),Hv)),vh,.135), sheen=smoothstep(.02,.34,dot(rw,Ld)); col+=cov*(Lc*min(ws,2.2)*.75+amb*(.10+1.1*sheen*sheen));
    vec2 fq=vec2(P.x/fo.y,P.y); float x0=max(xi,0.), top=lv+1.2*exp(-x0/2.6)*fo.w, bw=mix(1.1,4.4,sat(.45+n1(q.y*.17,idx+9.)*1.4)); st=n3(vec3(fq*vec2(.20,.42),time*.08)).a; nz=n3(vec3(P*vec2(.11,.13),2.+time*.02)).a;
    float T=fo.z+.06+smoothstep(bw*.8,bw+8.5,x0)*mix(.62,1.05,fo.w)+.26*nz-.75*smoothstep(.46,.70,n3(vec3(P*vec2(.17,.19),7.)).a)*smoothstep(4.,9.,x0); // 越後面越破，只剩零星幾小片
    col=mix(col,Lc*vec3(.075,.092,.100),cov*exp(-max(T,0.)*2.7)*.75*(.18+.80*sat(.45+st*1.5))*smoothstep(0.,1.2,xi));
    float bd=sw.w*smoothstep(-.02,.45,xi)*(1.-smoothstep(bw*.45,bw*1.25,xi))*smoothstep(-.50,-.10,n1(q.y*.24,idx+14.)); // 前緣成片的泡沫：寬窄不一、有斷開
    if(boil>.001){ float rb=length(vec2(q.x*.52-1.2,q.y))/hero.z*(1.+.60*st+.40*n3(vec3(fq*vec2(.16,.5),3.)).a); col=mix(col,Lc*vec3(.040,.050,.055)*(1.+.55*st+.35*n3(vec3(fq*vec2(.7,1.5),time*.12)).a),boil*cov*(1.-smoothstep(.55,1.75,rb))*.66); bd=max(bd,boil*(1.-smoothstep(.5,1.55,rb))*.85); T-=boil*(1.-smoothstep(.8,2.2,rb))*.5; } // 主角上方翻混的濁水：磨圓藏在這裡面
    f1=foam(fq,T,bd); f1.x*=smoothstep(-.25,.40,top-H0)*smoothstep(-.02,.20,xi); f1.x=max(f1.x,exp(-pow((xi-.10)/.085,2.))*mix(.16,.50,sw.w)*smoothstep(-.10,.10,lv+mix(.0,.9,sw.w)-H0)*(.6+.6*f1.y)); // 水緣一條細線
    if(sw.w<.99){ float tr=n1(q.y*.42,idx+21.)+.55*n3(vec3(q.y*.30,P.x*.12,4.)).a+.10*n3(vec3(fq*.9,4.)).a; f1.x=max(f1.x,.15*smoothstep(.48,.72,f1.y)*(1.-smoothstep(.0,.12,abs(tr-.20)))*smoothstep(1.5,5.,xi)*(1.-smoothstep(9.,19.,xi))*(1.-sw.w)*smoothstep(-.1,.4,n3(vec3(P.x*.16,q.y*.5,8.)).a)*cov); } } // 退水的拖痕
  if(sw.w<.5&&rz>-.6&&reach.w>.01){ vec2 r1=foam(X.yx*1.13+3.,.42+(1.-reach.w)*.75+max(rz,0.)*.10,0.); float k=smoothstep(-.3,.2,rz)*reach.w*.8*(1.-cov); if(r1.x*k>f1.x) f1=r1*vec2(k,1.); } // 退潮後留在最高處的細沫
  col=mix(col,vec3(.272,.330,.376)*(f1.y*1.5)*(1.+.28*nz+.18*st)+sky*.6,f1.x);
  // ── 月光只照亮一池，字的那一側沉進暗裡；被拾起時沙灘整個暗掉，只剩石頭
  vec2 pz=(uv-pool.xy)/pool.zw; float pm=mix(.14,1.,exp(-pow(dot(pz,pz),1.25)))*expo*mix(1.,.55,tall>.5?smoothstep(.60,.78,uv.y):smoothstep(.40,.16,uv.x)); col*=pm*(1.-lift)*(1.-lift); if(lift>0.) col=(col+bg*lift)*(1.-ho.a)+ho.rgb*mix(pm,1.,lift);
  o=vec4(col,1.); }`, { g0: n(null), g1: n(null), gd: n(null), fm: n(foamTex.texture), h0: n(null), hd: n(null), N3: n(N3), view: v(1, 1), gs: v(1, 1), D: v(-.8, .6), L: v(0, 1, 0), Lc: v(1.5, 1.85, 2.3), sky: v(.045, .060, .080), gnd: v(.008, .010, .012), bg: v(0, 0, 0), sw: v(0, 0, 0, 0), fo: v(0, 0, 0, 0), reach: v(0, 0, 0, 0), hero: v(0, 0, 3.4, 0), hcam: v(0, 0, 0, 0), pool: v(0, 0, 0, 0), shad: v(0, 0, 0, 0), rip: v(0, 0, 0, 0), px: v(1, 1), expo: n(1), time: n(0), lift: n(0), idx: n(0), pxcm: n(40), boil: n(0), tall: n(0) });

  // ── 浪的時間表：起、頂、退盡（p）、衝過中央幾公分
  const WV = [[-.014, .126, .262, 9.5], [.285, .362, .470, 12], [.440, .512, .615, 10.5], [.586, .660, .880, 15]]; let S0 = -26;
  const at = (i, p) => { const [a, b, c, Rm] = WV[i], z = i ? at(i - 1, a) : { R: S0 - 3, Lm: 6.4, w: 3, T: 0, A: S0 - 3, sg: 1 }, x = clamp((p - a) / (b - a)), y = clamp((p - b) / (c - b)), e = 1 - (1 - x) ** 2, out = y ** 1.55; if (p < b) return { i, x, y, R: lerp(z.R, Rm, e), Lm: lerp(z.Lm, 7.9, smooth(0, .3, x)), w: lerp(z.w, 1.8, smooth(0, .22, x)), T: lerp(z.T, 0, smooth(0, .25, x)), A: lerp(z.A, Rm, e), sg: lerp(z.sg, 1, smooth(0, .4, x)), fr: smooth(0, .2, x) };
    const R = lerp(Rm, S0 - 7, out); return { i, x: 1, y, R, Lm: lerp(7.9, 3.9, smooth(0, .85, y)), w: lerp(1.8, 12, smooth(0, .6, y)), T: 1.05 * y ** .75, A: Rm - .8 * (Rm - R), sg: lerp(1, 2.6, y), fr: 1 - smooth(0, .45, y) }; };
  const swash = p => { let i = 0; while (i < 3 && p >= WV[i + 1][0]) i++; const w = at(i, p); let m = -1; for (let j = 0; j <= i; j++) if (p >= WV[j][1] && (m < 0 || WV[j][3] >= WV[m][3])) m = j; w.reach = m < 0 ? [-99, 0, 0, 0] : [WV[m][3], m, 1, 0]; const last = i > 0 && p < WV[i][1] ? i - 1 : i; w.reach[3] = p < WV[0][1] ? 0 : 1 - smooth(0, 1, (p - WV[last][1]) / .21); return w; };
  // 磨圓只發生在主角整顆被白沫蓋住的時候
  const hide = [1, 2, 3].map(i => [lerp(WV[i][0], WV[i][1], .58), lerp(WV[i][1], WV[i][2], .07)]), wearing = p => .35 * smooth(...hide[0], p) + .35 * smooth(...hide[1], p) + .30 * smooth(...hide[2], p);

  let w = 1, h = 1, dpr = 1, portrait = false, held = false; const rip = { x: 0, y: 0, age: 9 }; const YAW = -.32, col = new T.Color(), DEG = Math.PI / 180;
  const api = { bloom: .5, vig: .25,
    resize(nw, nh, d) { w = nw; h = nh; dpr = d; portrait = w < h; vh = h / (.215 * Math.min(w * 1.62, 1.2 * h) / 6.9); vw = vh * w / h; W = Math.round(w * d); Hh = Math.round(h * d); clearTimeout(timer); let p; if (W !== done.w || Hh !== done.h || Math.abs(vw - done.vw) > .01) { if (gb) timer = setTimeout(() => bake(W, Hh, vw, vh), 220); else p = bake(W, Hh, vw, vh); }
      const D = portrait ? [-.50, .866] : [-.80, .60]; main.u.D.value.set(...D); main.u.tall.value = +portrait; S0 = -(vw * Math.abs(D[0]) + vh * Math.abs(D[1])) / 2;
      const nr = 2 * Math.ceil(1.17 * d * Math.max(HANDOFF.width * Math.min(w, 1.2 * h) / 2, h / vh * 4.1)); if (nr !== hr || !hrt) { hr = nr; hrt?.dispose(); hrt = new T.WebGLRenderTarget(hr, hr, { type: T.HalfFloatType, samples: 4, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthTexture: new T.DepthTexture(hr, hr, T.UnsignedIntType) }); } return p; },
    update(s) { const u = main.u, p = clamp(s.p), k = smooth(.885, 1, p), e = wearing(p), m = swash(p), t = s.calm ? 0 : s.time, look = HANDOFF.look, br = (s.calm ? 0 : 1) * (1 - k);
      const zoom = lerp(1.05, .985, smooth(0, .88, p)), az = s.px * .22 * br, el = s.py * .10 * br, [lx, ly, lz] = look.keyDir, L = [lx * Math.cos(az) - lz * Math.sin(az), ly + el, lx * Math.sin(az) + lz * Math.cos(az)];
      const wetC = Math.max(smooth(.085, .10, p), 0) * lerp(1, .35, smooth(.80, 1, p)) + .12 * (1 - smooth(.085, .10, p)), dawn = smooth(.0, .9, p);
      st.set({ kind: s.stone, seed: s.seed, erosion: e, wet: wetC, keyDir: L, keyColor: look.keyColor.map((v, i) => lerp([1.5, 1.85, 2.3][i], v, k)), sky: look.sky.map((v, i) => lerp([.045, .060, .080][i], v, k)), ground: look.ground });
      // 相機：從正上方轉到側面，石頭同時靠近
      const Dh = poseHandoff(hc, st.mesh, w, h), fp = h / 2 / Math.tan(12 * DEG), Dt = fp * vh * zoom / h, a = lerp(90, HANDOFF.pitch, k) * DEG, Dc = 1 / lerp(1 / Dt, 1 / Dh, k); hc.up.set(0, Math.cos(a), -Math.sin(a)); hc.position.set(0, Dc * Math.sin(a), Dc * Math.cos(a)); hc.lookAt(0, 0, 0); st.mesh.rotation.y = YAW * (1 - k); const S = [W, Hh]; hc.near = Dc * .5; hc.far = Dc * 1.6; hc.setViewOffset(S[0], S[1], (S[0] - hr) / 2, (S[1] - hr) / 2, hr, hr); hc.updateMatrixWorld();
      u.g0.value = gb.textures[0]; u.g1.value = gb.textures[1]; u.gd.value = sdw.texture; u.h0.value = hrt.texture; u.hd.value = hrt.depthTexture; u.view.value.set(vw * zoom, vh * zoom); u.gs.value.set(gw, gh); u.L.value.set(...L).normalize();
      u.hero.value.set((S[0] - hr) / 2, (S[1] - hr) / 2, 3.4, bed.heroY); u.hcam.value.set(1 / hr, Dc, hc.near, hc.far); u.lift.value = k; u.shad.value.set(k * 16, 1 / (1 + k * 3), YAW, 0);
      u.sw.value.set(m.R + (.30 * Math.sin(t * .7) + .16 * Math.sin(t * 1.3 + 1)) * br, m.Lm, m.w, p < WV[m.i][1] ? 1 : 1 - smooth(0, .15, m.y)); u.fo.value.set(m.A + .25 * Math.sin(t * .33) * br, m.sg, m.T, m.fr); u.reach.value.set(...m.reach); u.idx.value = m.i * 1.37 + .4; u.pxcm.value = W / (vw * zoom); u.boil.value = m.i ? smooth(.40, .55, m.x) * (1 - smooth(.10, .34, m.y)) : 0; u.reach.value.y = m.reach[1] * 1.37 + .4;
      u.sky.value.set(.034, .046, .062).multiplyScalar(lerp(.9, 1.5, dawn)); u.pool.value.set(...(portrait ? [.52, .40, .78, .46] : [.60, .52, .50, .74])); u.time.value = t; u.px.value.set(W, Hh); if (s.press > .35 && !held) { held = true; rip.x = s.px * vw * zoom / 2; rip.y = -s.py * vh * zoom / 2; rip.age = 0; } else if (s.press < .1) held = false; rip.age += s.dt; u.rip.value.set(rip.x, rip.y, rip.age * 17, s.calm ? 0 : .6 * Math.exp(-rip.age * 2.3)); // 點一下，薄水盪開一圈
      u.expo.value = lerp(.05, 1, smooth(-.01, .11, p)); u.bg.value.set(...HANDOFF.bg); api.vig = lerp(.25, .35, k); },
    render(r, t) { col.setRGB(0, 0, 0); r.setRenderTarget(hrt); r.setClearColor(col, 0); r.clear(); r.render(hs, hc); { const q = main.u.L.value, d = Math.abs(q.x - lastL[0]) + Math.abs(q.y - lastL[1]) + Math.abs(q.z - lastL[2]); if (d > .0015 && main.u.lift.value < .997) { lastL[0] = q.x; lastL[1] = q.y; lastL[2] = q.z; const z = shPass.u; z.g1.value = gb.textures[1]; z.ga.value = ao.texture; z.gs.value.copy(main.u.gs.value); z.L.value.copy(q); shPass.render(r, sdw); } } main.render(r, t); r.setClearColor(0, 1); },
    anchors: () => ({ stone: { x: w / 2, y: h / 2, a: 1 } }), hit: (x, y) => Math.hypot((x - w / 2) / (h / vh * 3.6), (y - h / 2) / (h / vh * 2.7)) < 1,
    dispose() { job++; clearTimeout(timer); gb.dispose(); ao.dispose(); hrt.dispose(); sdw.dispose(); shPass.dispose(); copy.dispose(); aoPass.dispose(); foamTex.dispose(); main.dispose(); st.dispose(); groups.forEach(g => g.mesh.geometry.dispose()); plane.geometry.dispose(); gm.dispose(); sm.dispose(); } };
  for (const p of [scene, aoPass, copy, shPass, main, hs]) await built(p); const z = renderer.getSize(new T.Vector2()); await api.resize(z.x, z.y, renderer.getPixelRatio()); return api; // 先照現在的視窗烘好，交出去就能直接畫
}
