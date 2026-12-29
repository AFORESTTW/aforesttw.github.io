// 舞台核心：算圖目標、滿版著色、光暈、顆粒、段落轉場。所有畫面共用同一台「相機」的質感。
import * as THREE from '../vendor/three.module.min.js';
export { THREE };

const TRI = new THREE.BufferGeometry();
TRI.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const CAM = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const VERT = `in vec3 position; out vec2 uv; void main(){ uv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }`;
export const GLSL = {
  // sRGB ↔ 線性、亮度、雜訊
  color: `
vec3 toLin(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045, c)); }
vec3 toSRGB(vec3 c){ c=clamp(c,0.,1.); return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-.055, step(.0031308, c)); }
float luma(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }`,
  noise: `
float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=.5, s=0.; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.1; a*=.5; } return s; }`,
};

// 滿版著色一次
export class Pass {
  constructor(fragment, uniforms = {}, opts = {}) {
    this.u = uniforms;
    this.material = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: `precision highp float; precision highp sampler2D; in vec2 uv; out vec4 o;\n${fragment}`, uniforms, depthTest: false, depthWrite: false, ...opts });
    this.mesh = new THREE.Mesh(TRI, this.material); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh);
  }
  render(renderer, target = null) { renderer.setRenderTarget(target); renderer.render(this.scene, CAM); }
  dispose() { this.material.dispose(); }
}
export const target = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o });

export function makeRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false });
  renderer.autoClear = false; renderer.setClearColor(0x000000, 1);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // 顏色由最後一道自己編碼
  renderer.toneMapping = THREE.NoToneMapping;
  return renderer;
}

// 貼圖：sRGB 由著色器解碼；uv 原點在左下
export function loader(base = 'img/') {
  return (name, { mip = true, onload } = {}) => new Promise((ok, no) => {
    const im = new Image(); im.decoding = 'async';
    im.onload = async () => { try { await im.decode?.(); } catch {} const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true; onload?.(t); ok(t); };
    im.onerror = () => no(new Error('讀不到圖片 ' + name)); im.src = base + name;
  });
}

// 最後一道：轉場 → 光暈 → 收肩 → 暗角 → 顆粒 → sRGB
export class Post {
  constructor(renderer) {
    this.r = renderer; this.levels = 5; this.rt = [];
    const T = () => ({ value: null }), V = () => ({ value: new THREE.Vector2() });
    this.mix = new Pass(`${GLSL.color}${GLSL.noise}
uniform sampler2D a, b, g; uniform float t, asp, glyph; uniform vec3 piv;
void main(){ vec3 A=texture(a,uv).rgb, B=texture(b,uv).rgb; float k;
  if(glyph>1.5){ o=vec4(A*pow(1.-smoothstep(0.,.62,t),1.6)+B*pow(smoothstep(.34,1.,t),1.4),1.); return; } // 先沉入黑，再浮出來
  if(glyph<.5){ // 亮的地方先到，暗的地方後到，像光慢慢走進來
    float l=smoothstep(0.,.55,luma(B)), n=fbm(uv*vec2(asp,1.)*2.6)-.5; k=smoothstep(0.,1., t*1.7-.7*(1.-l)*(1.-t)+n*.7*t*(1.-t)); o=vec4(mix(A,B,k),1.); return; }
  // 穿過一個字：先從筆畫裡透出光，再走進筆畫
  float in_=smoothstep(.02,.30,t), z=smoothstep(.34,1.,t), sc=mix(1.,46.,pow(z,3.))*(1.+.05*t), size=.74*min(1.,asp*1.05);
  vec2 c=(uv-.5)*vec2(asp,1.), pv=(piv.xy-.5)*size; vec2 gu=((c-mix(pv,vec2(0),z))/sc+pv)/size+.5;
  float sd=(texture(g,gu).r-.5)*.15, box=max(abs(gu.x-.5),abs(gu.y-.5)); if(box>.5) sd=-.075;
  float w=.0012/sc+.00022, m=smoothstep(-w,w,sd), sweep=smoothstep(0.,.34,in_*1.36-(1.-gu.y)); m*=mix(sweep,1.,z);
  float lk=mix(60.,34.,in_), leak=max(0.,exp(sd*lk)-exp(-.074*lk))*(1.-m)*in_*mix(sweep,1.,z)*(1.-z);
  vec3 dark=A*(1.-in_)*(1.-in_); o=vec4(mix(dark,B*mix(1.2,1.,z)+vec3(1.,.52,.15)*.34*(1.-z)*(.55+.45*gu.y),m)+vec3(1.,.46,.13)*leak*.22,1.); }`, { a: T(), b: T(), g: T(), t: { value: 0 }, asp: { value: 1.6 }, glyph: { value: 0 }, piv: { value: new THREE.Vector3(.5, .7, 0) } });
    this.down = new Pass(`uniform sampler2D a; uniform vec2 px; uniform float first;
vec3 s(vec2 d){ return min(texture(a,uv+d*px).rgb, vec3(24.)); }
void main(){ vec3 c=s(vec2(0))*.125+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625+(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125;
  if(first>.5){ float m=max(c.r,max(c.g,c.b)); c*=smoothstep(.55,1.6,m); } o=vec4(c,1.); }`, { a: T(), px: V(), first: { value: 0 } });
    this.up = new Pass(`uniform sampler2D a; uniform vec2 px; uniform float k;
vec3 s(vec2 d){ return texture(a,uv+d*px).rgb; }
void main(){ vec3 c=s(vec2(0))*4.+(s(vec2(-1,0))+s(vec2(1,0))+s(vec2(0,-1))+s(vec2(0,1)))*2.+s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); o=vec4(c/16.*k,1.); }`, { a: T(), px: V(), k: { value: 1 } }, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
    this.out = new Pass(`${GLSL.color}${GLSL.noise}
uniform sampler2D a, g; uniform float bloom, time, grain, vig, asp, dim; uniform vec2 res;
vec3 shoulder(vec3 x){ const float s=.78; vec3 y=s+(1.-s)*(1.-exp(-(x-s)/(1.-s))); return mix(x,y,step(s,x)); }
void main(){ vec3 c=texture(a,uv).rgb+texture(g,uv).rgb*bloom;
  vec2 q=(uv-.5)*vec2(min(asp,1.8)/1.6,1.); c*=1.-vig*smoothstep(.25,1.05,length(q)*1.25); c*=dim;
  vec3 s=toSRGB(shoulder(c)); float f=floor(time*14.), L=luma(s);
  float n=hash(uv*res+fract(f*.6180339)*vec2(911.,577.))+hash(uv*res*.5+fract(f*.754877)*vec2(353.,811.))-1.;
  s+=n*grain*(.35+.65*smoothstep(0.,.35,L)*(1.-smoothstep(.75,1.,L)));
  o=vec4(s,1.); }`, { a: T(), g: T(), bloom: { value: .5 }, time: { value: 0 }, grain: { value: .035 }, vig: { value: .35 }, asp: { value: 1.6 }, dim: { value: 1 }, res: V() });
  }
  resize(W, H) {
    this.rt.forEach(t => t.dispose()); this.rt = []; this.W = W; this.H = H; let w = W, h = H;
    for (let i = 0; i < this.levels; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); if (i === 0 && w > 900) { h = Math.round(h * 900 / w); w = 900; } this.rt.push(target(w, h)); }
    this.tmp?.dispose(); this.tmp = target(W, H);
  }
  blend(a, b, t, glyph, dip) { const u = this.mix.u; u.glyph.value = dip ? 2 : glyph ? 1 : 0; if (glyph) { u.g.value = glyph.tex; u.piv.value.set(...glyph.piv, 0); } u.a.value = a.texture; u.b.value = b.texture; u.t.value = t; u.asp.value = this.W / this.H; this.mix.render(this.r, this.tmp); return this.tmp; }
  render(src, s, { bloom = .5, vig = .35, grain = .035, dim = 1 } = {}) {
    const r = this.r, d = this.down.u, u = this.up.u, f = this.out.u;
    if (bloom > .001) { let from = src;
      this.rt.forEach((t, i) => { d.a.value = from.texture; d.px.value.set(1 / from.width, 1 / from.height); d.first.value = i ? 0 : 1; this.down.render(r, t); from = t; });
      for (let i = this.rt.length - 1; i > 0; i--) { const t = this.rt[i]; u.a.value = t.texture; u.px.value.set(1 / t.width, 1 / t.height); u.k.value = .85; this.up.render(r, this.rt[i - 1]); } }
    f.a.value = src.texture; f.g.value = this.rt[0].texture; f.bloom.value = bloom; f.vig.value = vig; f.grain.value = grain; f.dim.value = dim; f.time.value = s.time; f.asp.value = this.W / this.H; f.res.value.set(this.W, this.H); this.out.render(r, null);
  }
}

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const freshState = () => ({ time: 0, dt: 1 / 60, p: 0, light: 0, px: 0, py: 0, press: 0, w: 1, h: 1, dpr: 1, stone: 1, seed: 7, calm: false });
