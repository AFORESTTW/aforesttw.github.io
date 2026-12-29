// 相片幕：滿版底片、開關燈、觸碰漣漪、視差。座標一律用原照片範圍 0–1（x 右、y 下），延展出去的部分會超出 0–1。
import { THREE, Pass, GLSL, clamp, lerp, smooth } from './core.js';
const v2 = (x = 0, y = 0) => ({ value: new THREE.Vector2(x, y) }), v4 = () => ({ value: new THREE.Vector4() }), f = (x = 0) => ({ value: x }), T = () => ({ value: null });

const FRAG = `${GLSL.color}${GLSL.noise}
uniform sampler2D tOn, tOff, tD; uniform vec4 uV, uStem, uRip, uShade; uniform vec2 uE, uF, uP, uLamp; uniform float uA, uI, uFront, uDim, uFil, uGain, uTime, uWarm;
vec2 tx(vec2 q){ return vec2((q.x-uE.x)/(uE.y-uE.x), 1.-q.y); }
float dep(vec2 q){ return texture(tD, vec2((q.x-uF.x)/(uF.y-uF.x), 1.-q.y)).r; }
void main(){
  vec2 q=uV.xy+(uv-.5)*vec2(uV.z,-uV.w), a=vec2(uA,1.);
  float d=dep(q); q+=uP*(dep(q+uP*(d-.5))-.5); d=dep(q);              // 視差：近的動得多
  // 觸碰：一圈很淺的波，只在石頭上走
  vec2 r=(q-uRip.xy)*a; float rd=length(r), on=smoothstep(.62,.8,d), w=rd-uRip.z, ring=exp(-w*w*5200.)*uRip.w;
  q-=normalize(r+1e-5)/a*ring*on*.0055;
  vec2 t=tx(q); vec3 off=toLin(texture(tOff,t).rgb), lit=toLin(texture(tOn,t).rgb);
  // 光從燈絲往外走；弱的時候偏紅，強的時候才白
  float ld=length((q-uLamp)*a), n=vnoise(q*a*5.+uTime*.05)-.5;
  float reach=smoothstep(0.,.5,uFront-ld+n*.12), k=clamp(uI*reach,0.,1.); k=max(k,uDim*exp(-ld*ld*22.));
  vec3 warm=mix(vec3(1.,.40,.11),vec3(1.),pow(smoothstep(0.,1.,k),.85));
  lit*=1.+2.*smoothstep(.38,1.,luma(lit))*(1.-k)*smoothstep(.02,.35,k);                                     // 最亮的柱心先到白，不會經過灰
  vec3 c=mix(off,lit*warm,k)*uGain;
  c+=vec3(.55,.62,.6)*ring*on*.05;
  // 燈絲：待命時的一條暗橘色細線
  vec2 s0=uStem.xy*a, s1=uStem.zw*a, sd=s1-s0; float h=clamp(dot(q*a-s0,sd)/max(dot(sd,sd),1e-6),0.,1.), sl=length(q*a-s0-sd*h);
  float chip=.82+.18*sin(h*150.)*smoothstep(.0009,.0004,uV.w/900.), body=(.72+.28*sin(h*3.1416))*smoothstep(0.,.07,h)*smoothstep(1.,.9,h);
  c+=(vec3(1.,.40,.09)*exp(-sl*sl*170000.)*chip*.95+vec3(1.,.30,.05)*(exp(-sl*sl*21000.)*.17+exp(-sl*sl*1500.)*.055))*uFil*(1.-k)*body;
  // 給文字留的暗處：左、右、上、下
  float sh=1.-uShade.x*smoothstep(.55,.0,uv.x); sh*=1.-uShade.y*smoothstep(.45,1.,uv.x); sh*=1.-uShade.z*smoothstep(.5,1.,uv.y); sh*=1.-uShade.w*smoothstep(.5,.0,uv.y);
  o=vec4(c*mix(vec3(sh),vec3(pow(sh,.62),pow(sh,1.05),pow(sh,1.75)),uWarm*smoothstep(.02,.5,k)),1.); // 暖光裡的暗處往琥珀走，不往灰走
}`;

// 取景：span＝畫面高度占原照片高度的比例；不會超出底片
export function frame(cam, def, wide, asp) {
  const A = def.asp, ex = wide && def.ext ? def.ext : [0, 1]; let sh = cam.span, sw = sh * asp / A; const mw = ex[1] - ex[0], k = Math.min(1, mw / sw, 1 / sh); sh *= k; sw *= k;
  return { x: clamp(cam.x, ex[0] + sw / 2, ex[1] - sw / 2), y: clamp(cam.y, sh / 2, 1 - sh / 2), sw, sh, ex };
}
const path = (keys, p) => { if (keys.length === 1) return keys[0]; let i = 0; while (i < keys.length - 2 && p > keys[i + 1].p) i++; const a = keys[i], b = keys[i + 1], t = clamp((p - a.p) / (b.p - a.p), -.35, 1.35), e = keys.length > 2 ? smooth(0, 1, clamp(t)) : t; return { x: lerp(a.x, b.x, e), y: lerp(a.y, b.y, e), span: a.span * (b.span / a.span) ** e }; };

let pass; const shared = () => pass ??= new Pass(FRAG, { tOn: T(), tOff: T(), tD: T(), uV: v4(), uStem: v4(), uRip: v4(), uShade: v4(), uE: v2(0, 1), uF: v2(0, 1), uP: v2(), uLamp: v2(.5, .5), uA: f(1), uI: f(1), uFront: f(9), uDim: f(0), uFil: f(0), uGain: f(1), uTime: f(0), uWarm: f(1) });
const gray = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); gray.needsUpdate = true;

// def：{ on, off, d, asp（寬/高）, ext（寬幅時原照片外的範圍）, wide:'-w', tall:'-t', cam, camT（直幅）, lamp, stem, shade, shadeT, bloom, own（自己控制燈） }
export async function plate(ctx, def) {
  const { load, renderer } = ctx, S = shared(), u = S.u; let tex = {}, wide = null, asp = 1.6, view = null, st = null, busy = null;
  const fetchAll = async w => { const v = w ? def.wide ?? '' : def.tall ?? '', get = (n, o) => n ? load(n + (n.endsWith('-d') ? '' : v) + '.webp', o) : Promise.resolve(null); const [on, off, d] = await Promise.all([get(def.on), get(def.off).catch(() => null), get(def.d, { mip: false }).catch(() => null)]); return { on, off, d }; };
  const use = async w => { if (wide === w) return; const m = busy = fetchAll(w), n = await m; if (busy !== m) return; if (!def.keep) Object.values(tex).forEach(t => t?.dispose()); tex = n; wide = w; for (const t of Object.values(tex)) if (t) renderer.initTexture(t); };
  await use(ctx.aspect >= 1);
  return {
    def, bloom: def.bloom ?? .14, vig: def.vig ?? .3,
    resize(w, h) { asp = w / h; use(asp >= 1); },
    update(s) { st = s; const pp = s.pp ?? s.p, cam = path((asp < 1 && def.camT) || def.cam, pp), b = s.calm ? 0 : 1; view = frame({ x: cam.x + Math.sin(s.time * .11) * .003 * b, y: cam.y + Math.cos(s.time * .083) * .003 * b, span: cam.span * (def.own ? 1 + .045 * smooth(0, 1, s.lamp.I) : 1) }, def, wide, asp); },
    render(r, target) {
      const s = st, L = def.own ? s.lamp : { I: s.light, front: 9, dim: .05, fil: 0 };
      u.tOn.value = tex.on; u.tOff.value = tex.off || tex.on; u.tD.value = tex.d || gray; u.uV.value.set(view.x, view.y, view.sw, view.sh); u.uE.value.set(...view.ex); u.uF.value.set(...(def.ext || [0, 1])); u.uA.value = def.asp;
      const pk = (def.par ?? 1) * .011 * Math.min(1, view.sh * 1.05) * (s.calm ? 0 : 1); u.uP.value.set(-s.px * pk / def.asp, s.py * pk); u.uLamp.value.set(...(def.lamp || [.5, .5])); u.uStem.value.set(...(def.stem || [0, 0, 0, 0]));
      u.uI.value = L.I; u.uFront.value = L.front; u.uDim.value = L.dim; u.uFil.value = L.fil; u.uGain.value = (def.gain ?? 1) * (tex.off ? 1 : lerp(.3, 1, s.light)); u.uTime.value = s.time; u.uWarm.value = def.warm ?? 1; u.uRip.value.set(...(s.rip || [0, 0, 0, 0])); u.uShade.value.set(...((asp < 1 && def.shadeT) || def.shade || [0, 0, 0, 0])); S.render(r, target);
    },
    // 原照片座標 → 畫面 CSS 像素，與反算
    at(x, y) { return view && { x: ((x - view.x) / view.sw + .5) * st.w, y: ((y - view.y) / view.sh + .5) * st.h, k: st.h / view.sh }; },
    from(X, Y) { return view && [view.x + (X / st.w - .5) * view.sw, view.y + (Y / st.h - .5) * view.sh]; },
    dispose() { if (!def.keep) Object.values(tex).forEach(t => t?.dispose()); },
  };
}
