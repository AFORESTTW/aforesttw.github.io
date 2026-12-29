// 一顆會被海磨圓的石頭。單位公分；局部座標 x＝長軸、y＝厚（上）、z＝寬。
// 形狀：把「平面」用 p 次方疊起來  Σ max(0, n·x/d)^p = 1。p 大是有稜角的塊，p 小就圓；角先圓、面後圓，跟海磨的順序一樣。
// 紋理：全部由局部座標的 3D 函數算出來，磨掉一層就露出裡面的紋理。
//   const st = createStone({ THREE, kind: 1, seed: 7 }); scene.add(st.mesh); st.set({ erosion: 1, wet: .3, lamp: 1, lampPos: [0,-3,0] });
//   燈：照度 = lampColor*lamp*9/(距離²+1.5)，所以 lamp=1、離 1.5 公分時約 2.4（會亮到長光暈）
import { clamp, lerp } from './core.js';
const NP = 13, VN = 64, VS = 6 / 64; // 平面數、雜訊體積邊長、雜訊座標換成貼圖座標（週期 10.67）

// 兩幕交棒的定格：海岸結束＝構造開始
export const HANDOFF = {
  fov: 24, pitch: 12, width: .42, bg: [.0046, .0060, .0078],
  look: { erosion: 1, wet: .35, keyDir: [-.60, .50, -.52], keyColor: [1.05, 1.32, 1.66], sky: [.030, .040, .052], ground: [.007, .0085, .0105], lamp: 0 },
};
export function poseHandoff(camera, mesh, w, h) { // 石頭在正中央，寬 0.42×min(w,1.2h)
  const f = HANDOFF, k = mesh.userData.half || { x: 3.65, y: 1.45, z: 2.3 }, a = f.pitch * Math.PI / 180, fp = h / 2 / Math.tan(f.fov * Math.PI / 360), half = f.width * Math.min(w, 1.2 * h) / 2;
  const c = Math.hypot(k.z * Math.cos(a), k.y * Math.sin(a)), D = Math.hypot(fp * k.x / half, c);
  mesh.position.set(0, 0, 0); mesh.rotation.set(0, 0, 0); mesh.scale.setScalar(1);
  camera.fov = f.fov; camera.aspect = w / h; camera.near = D * .2; camera.far = D * 4; camera.up.set(0, 1, 0); camera.position.set(0, D * Math.sin(a), D * Math.cos(a)); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); return D;
}

export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// ── 雜訊體積：帶通的高斯雜訊（各方向一致，沒有格子感），rgb＝梯度、a＝值；可循環
let vol = null, volTex = new WeakMap();
function* volumeSteps() {
  const n = VN, N = n * n * n, r = rng(20251228), src = new Float32Array(N); for (let i = 0; i < N; i++) src[i] = r() + r() + r() - 1.5;
  const blur = function* (s) { let a = src; const R = Math.ceil(s * 2.6), k = []; let t = 0; for (let i = -R; i <= R; i++) t += k[i + R] = Math.exp(-i * i / 2 / s / s);
    for (const st of [1, n, n * n]) { yield; const b = new Float32Array(N), L = st * n; for (let o = 0; o < N; o += L) for (let u = 0; u < st; u++) for (let i = 0; i < n; i++) { let v = 0; for (let j = -R; j <= R; j++) v += k[j + R] * a[o + u + ((i + j + n) % n) * st]; b[o + u + i * st] = v / t; } a = b; } return a; };
  const A = yield* blur(1.55), B = yield* blur(2.9); let s2 = 0; for (let i = 0; i < N; i++) { A[i] -= B[i]; s2 += A[i] * A[i]; } const k = .36 / Math.sqrt(s2 / N); for (let i = 0; i < N; i++) A[i] *= k;
  return A;
}
const volume = () => { if (!vol) { const g = volumeSteps(); let r; while (!(r = g.next()).done); vol = r.value; } return vol; };
function* textureSteps(THREE) {
  const a = volume(), n = VN, d = new Uint16Array(n * n * n * 4), H = THREE.DataUtils.toHalfFloat, W = i => (i + n) % n, g = .5 * VS * n; // 每單位座標的斜率
  for (let z = 0, i = 0; z < n; z++) { if (z % 8 === 0) yield; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const o = i * 4, f = (X, Y, Z) => a[W(X) + n * (W(Y) + n * W(Z))]; d[o] = H((f(x + 1, y, z) - f(x - 1, y, z)) * g); d[o + 1] = H((f(x, y + 1, z) - f(x, y - 1, z)) * g); d[o + 2] = H((f(x, y, z + 1) - f(x, y, z - 1)) * g); d[o + 3] = H(a[i]); } }
  const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
export function noiseTexture(THREE) { if (!volTex.has(THREE)) { const g = textureSteps(THREE); let r; while (!(r = g.next()).done); volTex.set(THREE, r.value); } return volTex.get(THREE); }
// 選用：createStone 之前先 await warmStone(THREE, run)，把 80 毫秒的雜訊計算切成小段；run(generator) 由呼叫端決定怎麼讓出時間
export async function warmStone(THREE, run) { if (!vol) { const v = await run(volumeSteps()); vol ??= v; } if (!volTex.has(THREE)) { const t = await run(textureSteps(THREE)); if (!volTex.has(THREE)) volTex.set(THREE, t); } }
const cpuNoise = (x, y, z) => { const a = volume(), n = VN, u = x * VS * n - .5, v = y * VS * n - .5, w = z * VS * n - .5, X = Math.floor(u), Y = Math.floor(v), Z = Math.floor(w), W = i => ((i % n) + n) % n, f = (i, j, k) => a[W(X + i) + n * (W(Y + j) + n * W(Z + k))], p = u - X, q = v - Y, r = w - Z; return lerp(lerp(lerp(f(0, 0, 0), f(1, 0, 0), p), lerp(f(0, 1, 0), f(1, 1, 0), p), q), lerp(lerp(f(0, 0, 1), f(1, 0, 1), p), lerp(f(0, 1, 1), f(1, 1, 1), p), q), r); };

// ── 著色器共用段：雜訊、形狀、三種石材（礫石灘也用同一份材質）
export const NOISE3 = `
uniform highp sampler3D N3;
vec4 n3(vec3 p){ return texture(N3, p*${VS}); }
uvec3 pcg(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
vec3 h3(ivec3 i){ return vec3(pcg(uvec3(i+4096)))*2.3283064e-10; }
float sat(float x){ return clamp(x,0.,1.); }
// 每格一顆大小不一的球：x＝到球面距離（負的在裡面，單位是格）、y＝半徑、zw＝亂數
vec4 ball(vec3 p, float prob, float r0, float r1){ ivec3 i=ivec3(floor(p)); vec3 a=h3(i), c=h3(i.yzx+ivec3(71,13,37)); if(c.y>prob) return vec4(1.,0.,c.xz); float r=mix(r0,r1,c.x*c.x); return vec4(length(p-vec3(i)-mix(vec3(r),vec3(1.-r),a))-r, r, c.z, a.x); }
// 碎石切面：x＝到邊界距離、yz＝亂數、w＝到核心距離
vec4 vor(vec3 p){ ivec3 ip=ivec3(floor(p)); vec3 f=p-vec3(ip), id=vec3(0), r1=vec3(0), r2=vec3(1); float d1=9., d2=9.;
  for(int z=-1;z<2;z++) for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ ivec3 g=ivec3(x,y,z); vec3 o=h3(ip+g), r=vec3(g)+.08+o*.84-f; float d=dot(r,r); if(d<d1){ d2=d1; r2=r1; d1=d; r1=r; id=o; } else if(d<d2){ d2=d; r2=r; } }
  d2=dot(.5*(r1+r2), normalize(r2-r1)); for(int z=-1;z<2;z++) for(int y=-1;y<2;y++) for(int x=-1;x<2;x++){ ivec3 g=ivec3(x,y,z); vec3 r=vec3(g)+.08+h3(ip+g)*.84-f, e=r-r1; float l=dot(e,e); if(l>1e-5) d2=min(d2,dot(.5*(r1+r),e/sqrt(l))); }
  return vec4(d2, id.xy, sqrt(d1)); }
`;
const SHAPE = `
uniform vec4 pl[${NP}]; uniform vec3 S, off; uniform float P, ero; uniform int kind;
// 徑向形狀：q＝P/S。fr＝斷裂面的比重、ed＝靠近稜角的程度、g＝法線方向（未正規化）
float face(vec3 q, out float fr, out float ed, out vec3 g){ float t[${NP}], M=1e-5, s=0., f=0., m=0.; for(int i=0;i<${NP};i++){ t[i]=max(0.,dot(pl[i].xyz,q)); M=max(M,t[i]); } g=vec3(0);
  for(int i=0;i<${NP};i++){ float w=pow(t[i]/M,P); s+=w; f+=w*pl[i].w; m=max(m,w); g+=pl[i].xyz*w/max(t[i],1e-4); } fr=f/s; ed=1.-m/s; return 1./(M*pow(s,1./P)); }
// 大起伏：自然的不平、斷裂面的粗糙、稜上的缺口（後兩者隨磨蝕淡去）
float macro(vec3 b, float fr, float ed){ float k=1.-ero, k2=k*k; float h=.052*n3(b*.36+off).a+.020*n3(b*1.0+off.yzx).a;
  if(k2>.002){ h+=k2*fr*(n3(b*1.25+off.zxy).a*.13+n3(b*2.9+off).a*.065+n3(b*6.5+off.yzx).a*.028); h-=k*ed*(.05+.30*sat(n3(b*.95-off).a*1.4-.1)+.12*sat(n3(b*2.6-off.zxy).a)); }
  return h; }
`;
export const MATERIAL = `
struct Mat { vec3 col; float por; float gloss; float cav; }; // 顏色、吸水、乾的時候的光滑、凹處
mat3 R1=mat3(.36,.48,-.8,-.8,.6,0.,.48,.64,.6), R2=mat3(.6,0.,.8,.64,.6,-.48,-.48,.8,.36);

// 0 鵝卵石：灰綠變質砂岩。層理面斜斜切過長軸；硬的層是淺色細線，軟的層被淘成短凹痕
vec3 bed(vec3 P, vec3 o){ vec3 nl=normalize(vec3(.13,.68,-.72)), t=normalize(cross(nl,vec3(0,1,.6))); vec3 q=vec3(dot(P,t),dot(P,nl),dot(P,cross(nl,t))); q.y+=.10*n3(P*.20+o).a+.022*n3(P*.8+o.zxy).a; return q; }
// 一條一條的層：每層位置、粗細、濃淡都隨機。wide＝比較寬的淺色帶
float seams(float y, float o, float sp, float thin, out float wide){ float L=y/sp+o*7., s=0.; wide=0.; float i0=floor(L); for(int k=-1;k<2;k++){ float i=i0+float(k); vec3 h=h3(ivec3(int(i),17,5)); float c=i+.5+(h.x-.5)*.75, w=thin*mix(.6,2.6,h.y*h.y*h.y), d=abs(L-c)*sp; s=max(s,(h.z*h.z*.92+.08)*(1.-smoothstep(w*.35,w*1.5,d))); wide=max(wide,(1.-smoothstep(.06*sp,.55*sp,d))*step(.66,fract(h.z*7.3))); } return s; }
float scar(vec3 q, vec3 o){ return smoothstep(.40,.78,n3(vec3(q.x*.30,q.y*.75,q.z*.40)+o.zxy*2.).a+.07*n3(q*1.7+o).a); } // 剝落一片留下的淺階
float groove(vec3 q, vec3 o, float f){ return smoothstep(.62,1.15,n3(vec3(q.x*1.0,q.y*6.5,q.z*1.1)+o.yzx*3.).a+.25*f); }
float hPebble(vec3 P, vec3 o){ vec3 q=bed(P,o); float f=n3(vec3(q.x*.8,q.y*6.5,q.z*1.2)+o).a, z=sat(.45+n3(P*.33+o.zxy).a*1.5), w;
  return .0052*f*(.3+.9*z)+.0013*n3(P*9.+o).a+.0013*n3(P*21.).a+.0009*n3(P*41.).a+.004*seams(q.y,o.x,.33,.030,w)-.020*groove(q,o,f)*z-.045*scar(q,o); }
Mat mPebble(vec3 P, vec3 o, float tone){ vec3 q=bed(P,o); float w, w2, ln=seams(q.y,o.x,.33,.030,w), l2=seams(q.y,o.y,.115,.014,w2), brk=sat(.80+.75*n3(vec3(q.x*.55,q.y*1.7,q.z*.55)+o).a), z=sat(.45+n3(P*.33+o.zxy).a*1.5);
  float f=n3(vec3(q.x*.8,q.y*6.5,q.z*1.2)+o).a, f2=n3(vec3(q.x*2.1,q.y*13.,q.z*3.)+o.zxy).a, band=n3(vec3(o.y,q.y*.55,o.z)).a, gr=n3(P*14.+o).a, gr2=n3(P*31.+o.yzx).a, blot=n3(P*.7+o).a;
  vec3 c=mix(vec3(.118,.134,.108),vec3(.232,.240,.196),sat(.48+.60*band+.20*blot+.10*f2)); c*=1.+.20*f+.13*f2; c=mix(c,vec3(.200,.222,.218),sat(f*1.3+.1)*z*.45); // 帶藍的細片
  c=mix(c,vec3(.300,.285,.222),w*.38*brk); c=mix(c,vec3(.445,.395,.300),ln*brk*.80); c=mix(c,vec3(.33,.31,.245),l2*.22); c*=1.+.17*gr+.17*gr2; c=mix(c,vec3(.44,.42,.36),smoothstep(.55,.95,gr2)*.25); c*=1.-.40*smoothstep(.50,.95,-gr2-.25*gr);
  float pit=groove(q,o,f)*z; c*=1.-.55*pit; c*=1.-.12*scar(q,o); return Mat(c*tone,.35,.15,pit); }

// 1 紅磚：燒過的土。磚紅偏褐、細孔、淺色砂粒、鐵斑；裡面本來就有深淺
float hBrick(vec3 P, vec3 o, float fw, float raw){ vec3 w=P*vec3(.72,1.,1.); vec4 wa=n3(P*7.+o), wb=n3(P*17.-o); vec4 a=ball(R1*w*3.6+o,.26,.05,.36), b=ball(R2*w*8.+o,.42,.08,.38), c=ball(R1*w*17.-o,.5,.12,.40), s=ball(R2*P*5.-o,.36,.05,.32); a.x+=.17*wa.a+.07*wb.a; b.x+=.17*wb.a+.06*wa.a; s.x+=.15*wa.a+.10*wb.a;
  float h=-.050*smoothstep(.03,-.16,a.x)-.022*smoothstep(.04,-.16,b.x)-.008*smoothstep(.06,-.2,c.x)+.007*smoothstep(.05,-.08,s.x); return h+.0022*n3(P*6.+o).a+.0024*n3(P*14.+o).a+.0020*n3(P*29.).a+.0011*n3(P*52.).a+raw*(.024*n3(P*4.6-o).a+.012*n3(P*10.-o).a+.005*n3(P*22.-o).a); }
Mat mBrick(vec3 P, vec3 o, float fw, float raw, float ed){ vec3 w=P*vec3(.72,1.,1.); vec4 wa=n3(P*7.+o), wb=n3(P*17.-o); float A=n3(P*.28+o).a, B=n3(P*1.0+o.yzx).a, C=n3(P*3.4+o).a, D=n3(P*10.+o.zxy).a, E=n3(P*24.+o).a, G=n3(P*47.+o).a;
  vec3 c=mix(vec3(.215,.070,.044),vec3(.365,.132,.080),sat(.50+.60*A+.32*B+.14*C)); c=mix(c,vec3(.115,.045,.036),smoothstep(.35,1.1,-A*.9+.55*B+.25*C)*.75); // 燒過頭的暗褐
  c=mix(c,vec3(.46,.235,.155),smoothstep(.30,1.05,B*.5+C*.55+A*.2)*.34); c*=1.+.12*C+.15*D+.20*E+.16*G;
  vec4 a=ball(R1*w*3.6+o,.26,.05,.36), b=ball(R2*w*8.+o,.42,.08,.38), p3=ball(R1*w*17.-o,.5,.12,.40), s=ball(R2*P*5.-o,.36,.05,.32), t=ball(R1*P*10.5-o,.55,.08,.38), v=ball(R2*P*21.+o,.60,.12,.40), i=ball(R2*w*2.2+o*2.,.22,.08,.32); float aa=fw*3.; a.x+=.17*wa.a+.07*wb.a; b.x+=.17*wb.a+.06*wa.a; s.x+=.15*wa.a+.10*wb.a; t.x+=.20*wb.a+.05*wa.a;
  #define SPK(b,f,k) { float m=smoothstep(.06+aa*f*.3,-.06-aa*f*.2,b.x); vec3 q=b.z<.34?vec3(.45,.33,.24):b.z<.60?vec3(.42,.215,.14):b.z<.67?vec3(.56,.53,.48):vec3(.085,.042,.036); c=mix(c,q*(1.+.3*D),m*k*(.55+.45*b.w)); }
  SPK(v,2.1,.50) SPK(t,1.05,.62) SPK(s,.5,.72)
  float k=smoothstep(.14,-.16,i.x+.16*C); c=mix(c,vec3(.050,.030,.028),k*.62); // 鐵斑
  float pit=max(smoothstep(.03,-.16,a.x),max(.8*smoothstep(.04,-.16,b.x),.5*smoothstep(.06,-.2,p3.x))); c*=1.-.62*pit; c=mix(c,c*vec3(1.16,1.22,1.27)+.010,.45*(1.-raw)*(.5+.5*ed)); return Mat(c,.85,.02,pit); } // 磨過的表面粉粉的

// 2 水泥塊：灰水泥嵌著大小不一的碎石，磨平後齊平；新斷面時碎石凸出來或整顆掉了留下窩。x＝到碎石邊的距離（正的在石頭裡）
vec4 agg(vec3 P, vec3 o){ vec3 w=P+.05*n3(P*1.2+o).rgb+.010*n3(P*4.5).rgb; vec4 a=vor(R1*w*.98+o), b=vor(R2*w*2.3-o); float ea=min(a.x-mix(.06,.30,a.z), mix(.30,.62,a.z*a.y)-a.w)/.98, eb=min(b.x-mix(.08,.34,b.z), mix(.26,.58,b.y)-b.w)/2.3; if(a.y>.70) ea=-.5; if(b.y>.86) eb=-.2;
  if(ea>0.) return vec4(ea,a.y/.70,a.z,1.); eb=min(eb,-ea-.015); return ea>eb ? vec4(ea,a.y/.70,a.z,1.) : vec4(eb,b.y/.86,b.z,0.); }
float hCement(vec3 P, vec3 o, float fw, float raw){ vec4 g=agg(P,o); vec3 w=P+.010*n3(P*4.).rgb; vec4 a=ball(R1*w*3.+o,.30,.06,.34), b=ball(R2*w*7.5+o,.42,.10,.36), s=ball(R1*P*9.+o,.45,.12,.40); float in1=smoothstep(-.02,.05,g.x);
  return in1*(raw*mix(-.10,.15,step(.35,g.z))+.010+.004*n3(P*2.6+o).a)+(1.-in1)*(-.05*smoothstep(.03,-.16,a.x)-.022*smoothstep(.04,-.16,b.x)+.005*smoothstep(.06,-.08,s.x)+.003*n3(P*7.+o).a+.0030*n3(P*16.).a+.0018*n3(P*34.).a)+.0008*n3(P*24.+o).a+raw*(.022*n3(P*4.6-o).a+.010*n3(P*11.-o).a); }
Mat mCement(vec3 P, vec3 o, float fw, float raw){ vec4 g=agg(P,o); float A=n3(P*.45+o).a, C=n3(P*3.+o).a, D=n3(P*10.+o.zxy).a, E=n3(P*24.+o).a, G=n3(P*45.+o).a; float aa=fw*.7, in1=smoothstep(-.012-aa,.012+aa,g.x);
  vec3 m=mix(vec3(.225,.218,.196),vec3(.335,.325,.292),sat(.5+.55*A+.25*C)); m*=1.+.10*C+.14*D+.18*E+.12*G; vec4 s=ball(R1*P*9.+o,.45,.12,.40), s2=ball(R2*P*19.-o,.55,.12,.40); m=mix(m,s.z<.45?vec3(.13,.13,.122):s.z<.8?vec3(.42,.40,.35):vec3(.30,.235,.17),smoothstep(.06+aa*3.,-.06,s.x)*.62); m=mix(m,s2.z<.5?vec3(.13,.13,.122):vec3(.46,.44,.39),smoothstep(.08+aa*6.,-.06,s2.x)*.45);
  float u=g.y; vec3 c=u<.26?vec3(.46,.452,.42):u<.50?vec3(.205,.222,.194):u<.66?vec3(.088,.094,.098):u<.76?vec3(.30,.245,.185):vec3(.275,.278,.268); vec3 dr=normalize(vec3(u-.5,g.z-.4,.35)); float vn=n3(P*1.1+dr*dot(P,dr)*3.4+g.z*9.).a; c*=(.82+.4*g.z)*(1.+.22*vn+.12*D+.14*E+.08*G); c=mix(c,vec3(.50,.49,.45),smoothstep(.50,.85,vn)*step(u,.66)*step(.45,g.z)*.45);
  vec3 w=P+.010*n3(P*4.).rgb; vec4 a=ball(R1*w*3.+o,.30,.06,.34), b=ball(R2*w*7.5+o,.42,.10,.36); float pit=(1.-in1)*max(smoothstep(.03,-.16,a.x),.8*smoothstep(.04,-.16,b.x)); m*=1.-.6*pit; m*=1.-.16*smoothstep(-.05,0.,g.x); return Mat(mix(m,c,in1),mix(.75,.25,in1),mix(.02,.14,in1),pit); }
`;
const LIGHT = `
uniform vec3 keyDir, keyColor, sky, ground, lampPos, lampColor; uniform float lamp, wet;
float ggx(vec3 N, vec3 V, vec3 L, float r){ vec3 H=normalize(V+L); float a=r*r, nh=sat(dot(N,H)), nl=sat(dot(N,L)), nv=max(.05,dot(N,V)), d=nh*nh*(a*a-1.)+1., k=a*.5; return a*a/(3.14159*d*d)*(.04+.96*pow(1.-sat(dot(V,H)),5.))/(4.*mix(nl,1.,k)*mix(nv,1.,k))*nl; }
vec3 env(vec3 d){ return mix(ground,sky,smoothstep(-.35,.75,d.y)); }
`;
const VERT = `precision highp float; precision highp int; in vec3 position; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec3 vB, vL, vW;${NOISE3}${SHAPE}
void main(){ float fr, ed; vec3 g; float r=face(position,fr,ed,g); vec3 b=position*r*S, n=normalize(g/S); vB=b; vL=b+n*macro(b,fr,ed); vec4 w=modelMatrix*vec4(vL,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const FRAG = `precision highp float; precision highp int; in vec3 vB, vL, vW; out vec4 o; uniform mat4 modelMatrix; uniform vec3 cameraPosition; uniform float clipY, tone;${NOISE3}${SHAPE}${MATERIAL}${LIGHT}
float micro(vec3 P, float fw, float raw){ if(kind==0) return hPebble(P,off); if(kind==1) return hBrick(P,off,fw,raw); return hCement(P,off,fw,raw); }
void main(){ if(vL.y<clipY) discard;
  float fr, ed; vec3 g; face(vB/S,fr,ed,g); vec3 n=normalize(g/S); float fw=max(length(dFdx(vL)),length(dFdy(vL))), raw=fr*(1.-ero)*(1.-ero), e=max(.010,fw*.9);
  vec3 T=normalize(cross(n,abs(n.y)<.9?vec3(0,1,0):vec3(1,0,0))), B=cross(n,T), pt=vB+T*e, pb=vB+B*e; // 高度的斜率 → 法線
  float a0=macro(vB,fr,ed), a1=macro(pt,fr,ed), a2=macro(pb,fr,ed), m0=micro(vL,fw,raw), m1=micro(vL+T*e,fw,raw), m2=micro(vL+B*e,fw,raw);
  vec3 dM=(T*(a1-a0)+B*(a2-a0))/e, dm=(T*(m1-m0)+B*(m2-m0))/e; mat3 W=mat3(modelMatrix); vec3 Ng=normalize(W*(n-dM)), N=normalize(W*(n-dM-dm)), Ns=normalize(W*(n-dM-dm*mix(1.,.45,wet)));
  Mat m; if(kind==0) m=mPebble(vL,off,tone); else if(kind==1) m=mBrick(vL,off,fw,raw,ed); else m=mCement(vL,off,fw,raw);
  // 濕：顏色變深變飽和，表面一層水膜把細凹凸填平、變亮
  vec3 c=m.col; float l=dot(c,vec3(.3,.6,.1)); c=mix(c,max(vec3(0),mix(vec3(l),c,1.25))*mix(.72,.46,m.por),wet); float ro=mix(mix(.82,.55,m.gloss*3.),mix(.34,.24,sat(m.gloss*4.)),smoothstep(0.,.9,wet)), ao=1.-.55*m.cav;
  vec3 V=normalize(cameraPosition-vW), L=normalize(keyDir), R=reflect(-V,Ns); float nl=dot(N,L), gl=dot(Ng,L), self=smoothstep(-.06,.22,gl), F=.04+.5*pow(1.-sat(dot(Ns,V)),5.)*(1.-ro*.6);
  vec3 dif=keyColor*sat(nl)*self, spc=keyColor*ggx(Ns,V,L,max(ro,.2))*self; dif+=env(N)*3.1416*.5*ao; spc+=env(R)*3.1416*F*mix(.5,1.6,wet)*ao;
  if(lamp>.0001){ vec3 d=lampPos-vW; float d2=dot(d,d); vec3 l2=d/sqrt(d2), E=lampColor*lamp*9./(d2+1.5); dif+=E*sat((dot(N,l2)+.12)/1.12)*smoothstep(-.15,.2,dot(Ng,l2)); spc+=E*ggx(Ns,V,l2,max(ro,.35)); }
  o=vec4(c*dif*.3183*3.1416*.5+spc,1.); }`;

// ── 每個種子一顆：平面（xyz＝法線/距離，w＝斷裂面程度）、尺寸、紋理位置
function design(kind, seed) {
  const r = rng(seed * 7919 + kind * 104729 + 11), j = k => (r() * 2 - 1) * k, P = []; const add = (x, y, z, d, f, cut = 0) => { const l = Math.hypot(x, y, z) * d; P.push([x / l, y / l, z / l, f, cut]); };
  const t = [1, .8, 1.1][kind], s = r() < .5 ? -1 : 1, s2 = r() < .5 ? -1 : 1, b = kind === 1; // 六個大面：紅磚留兩面平整的原面，其餘是斷面
  add(1, j(.12) * t, j(.16) * t + (b ? .26 * s2 : 0), .97 + j(.03), b ? 1 : .8); add(-1, j(.12) * t, j(.2) * t, .97 + j(.03), b ? .55 : .8);
  add(j(.20) * t, 1, j(.14) * t, .97 + j(.02), b ? .12 : .5); add(j(.20) * t, -1, j(.14) * t, .97 + j(.02), b ? .12 : .5);
  add(j(.18) * t, j(.12) * t, 1, .97 + j(.03), b ? (s > 0 ? 1 : .15) : .8); add(j(.18) * t, j(.12) * t, -1, .97 + j(.03), b ? (s > 0 ? .15 : 1) : .8);
  for (const [x, y, z] of [[1, .15, 1], [-1, .2, 1], [1, .3, -1], [-1, .25, -1], [.6, 1, .8], [-.7, 1, -.6], [j(1), -1, j(1)]]) add(x * (.75 + r() * .5), y * (.4 + r() * .9) * (r() < .5 ? -1 : 1), z * (.55 + r() * .6), 1.02 + r() * .30, .75 + r() * .25, .22 + r() * .16); // 斜切的缺角，越磨越看不出來
  const dim = [[7.3, 2.9, 4.6], [6.7, 3.1, 4.8], [6.9, 3.3, 5.1]][kind].map((v, i) => v / 2 * (1 + j([.05, .08, .07][i]))), p1 = [2.55, 2.85, 2.65][kind] + r() * .25, p0 = [26, 34, 22][kind];
  const D = { P, p0, p1, S: [1, 1, 1], off: [r() * 10, r() * 10, r() * 10], tone: .92 + r() * .2, seed, kind }, e = extents(D, 1); D.S = dim.map((v, i) => v / e[i]); return D; // 磨圓後正好是目標尺寸
}
const expo = (D, e) => 1 / lerp(1 / D.p0, 1 / D.p1, clamp(e)), planes = (D, e) => D.P.map(a => { const k = 1 - a[4] * clamp(e); return [a[0] * k, a[1] * k, a[2] * k, a[3]]; });
const radial = (L, p, x, y, z) => { let M = 1e-6, s = 0; const t = L.map(a => { const v = Math.max(0, a[0] * x + a[1] * y + a[2] * z); if (v > M) M = v; return v; }); for (const v of t) if (v > 0) s += Math.pow(v / M, p); return 1 / (M * Math.pow(s, 1 / p)); };
function extents(D, e) { const p = expo(D, e), L = planes(D, e), m = [0, 0, 0], n = 900; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, q = Math.sqrt(1 - y * y), a = i * 2.399963, d = [Math.cos(a) * q, y, Math.sin(a) * q], r = radial(L, p, ...d); for (let k = 0; k < 3; k++) m[k] = Math.max(m[k], Math.abs(d[k]) * r); } return m.map((v, i) => v * D.S[i]); }

const grids = new WeakMap();
function grid(THREE, N) { // 立方體網格，往稜邊加密
  const m = grids.get(THREE) || new Map(); grids.set(THREE, m); if (m.has(N)) return m.get(N); const V = [], I = [], k = Array.from({ length: N + 1 }, (_, i) => { const t = i / N * 2 - 1; return .45 * t + .55 * Math.sin(t * Math.PI / 2); });
  for (let f = 0; f < 6; f++) { const a = f >> 1, s = f & 1 ? 1 : -1, o = V.length / 3; for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const q = [0, 0, 0]; q[a] = s; q[(a + 1) % 3] = k[i]; q[(a + 2) % 3] = k[j]; V.push(...q); if (i < N && j < N) { const x = o + j * (N + 1) + i, y = x + N + 1; s > 0 ? I.push(x, x + 1, y, y, x + 1, y + 1) : I.push(x, y, x + 1, y, y + 1, x + 1); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(V), 3)); g.setIndex(V.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(I), 1) : new THREE.BufferAttribute(new Uint16Array(I), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 8); m.set(N, g); return g;
}

export function createStone({ THREE, kind = 0, seed = 1, detail = 1 }) {
  const v3 = (x, y, z) => ({ value: new THREE.Vector3(x, y, z) }), u = { N3: { value: noiseTexture(THREE) }, pl: { value: Array.from({ length: NP }, () => new THREE.Vector4()) }, S: v3(1, 1, 1), off: v3(0, 0, 0), P: { value: 2.4 }, ero: { value: 1 }, kind: { value: kind }, tone: { value: 1 }, clipY: { value: -1e3 }, wet: { value: .2 },
    keyDir: v3(-.5, .7, -.4), keyColor: v3(1, 1, 1), sky: v3(.1, .1, .1), ground: v3(.03, .03, .03), lampPos: v3(0, -3, 0), lampColor: v3(1, .62, .26), lamp: { value: 0 } };
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: u }), mesh = new THREE.Mesh(grid(THREE, Math.round(72 * detail)), mat); mesh.frustumCulled = false; mesh.name = 'stone';
  let D, st = { kind, seed, erosion: 1 }; const half = mesh.userData.half = { x: 1, y: 1, z: 1 };
  const shape = () => { u.S.value.set(...D.S); u.off.value.set(...D.off); u.tone.value = D.tone; u.kind.value = D.kind; };
  const erode = () => { planes(D, st.erosion).forEach((a, i) => u.pl.value[i].set(...a)); u.ero.value = st.erosion; u.P.value = expo(D, st.erosion); [half.x, half.y, half.z] = extents(D, st.erosion); };
  const put = (k, v) => { const t = u[k].value; if (t?.isVector3) v.isColor ? t.set(v.r, v.g, v.b) : v.isVector3 ? t.copy(v) : t.set(...v); else u[k].value = v; };
  const api = { mesh, half, uniforms: u,
    set(o = {}) { const k = o.kind ?? st.kind, s = o.seed ?? st.seed, e = clamp(o.erosion ?? st.erosion), re = !D || k !== st.kind || s !== st.seed; if (re) D = design(k, s); if (re || e !== st.erosion) { st = { kind: k, seed: s, erosion: e }; if (re) shape(); erode(); } for (const n in o) if (u[n] && !['kind', 'seed', 'pl', 'S', 'off', 'P', 'N3'].includes(n)) put(n, o[n]); return api; },
    halfHeight(x, z) { // 底面到中心的高度（正數）；超出輪廓回傳 0
      const p = expo(D, st.erosion), L = planes(D, st.erosion), X = x / D.S[0], Z = z / D.S[2], inside = Y => radial(L, p, X, Y, Z) > 1; if (!inside(-1e-3)) return 0; let a = 0, b = 2; for (let i = 0; i < 22; i++) { const c = (a + b) / 2; inside(-c) ? a = c : b = c; } const y = a * D.S[1], o = D.off, n = cpuNoise; return y + .052 * n(x * .36 + o[0], -y * .36 + o[1], z * .36 + o[2]) + .02 * n(x + o[1], -y + o[2], z + o[0]); },
    dispose() { mat.dispose(); } };
  return api.set({ kind, seed, erosion: 1 });
}
