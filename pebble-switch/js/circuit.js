// 線路：月亮從桌面後方升起；一道琥珀色的電流沿著照片裡真正的導線走。
import { THREE, Pass, GLSL, clamp, lerp, smooth } from './core.js';
import { frame } from './photo.js';
const f = (x = 0) => ({ value: x }), v = (n, ...a) => ({ value: new THREE['Vector' + n](...a) }), T = () => ({ value: null });
const json = async n => (await fetch('img/' + n + '.json')).json();
const VIEW = `${GLSL.color}${GLSL.noise}
uniform vec4 uV, uShade; uniform vec2 uE, uP; uniform float uA, uLamp, uTime;
vec2 tx(vec2 q){ return vec2((q.x-uE.x)/(uE.y-uE.x), 1.-q.y); }
float shade(){ float s=1.-uShade.x*smoothstep(.55,0.,uv.x); s*=1.-uShade.y*smoothstep(.45,1.,uv.x); s*=1.-uShade.z*smoothstep(.5,1.,uv.y); return s*(1.-uShade.w*smoothstep(.5,0.,uv.y)); }`;
const base = () => ({ uV: v(4), uShade: v(4), uE: v(2, 0, 1), uP: v(2), uA: f(1), uLamp: f(1), uTime: f(0) });
const put = (u, w, def, s, asp) => { u.uV.value.set(w.x, w.y, w.sw, w.sh); u.uE.value.set(...w.ex); u.uA.value = def.asp; u.uTime.value = s.time; u.uLamp.value = s.light; u.uShade.value.set(...((asp < 1 && def.shadeT) || def.shade || [0, 0, 0, 0])); const k = s.calm ? 0 : .012; u.uP.value.set(-s.px * k / def.asp, s.py * k); };
const track = (keys, p) => { let i = 0; while (i < keys.length - 2 && p > keys[i + 1].p) i++; const a = keys[i], b = keys[i + 1], t = smooth(0, 1, clamp((p - a.p) / (b.p - a.p))); return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), span: lerp(a.span, b.span, t) }; };
// 直幅、橫幅各有一組圖；畫面轉向時換一組
const swap = (ctx, names, ext = ['-w', '-t']) => { let wide = null, tex = {}, busy; const use = async w => { if (w === wide) return; const m = busy = Promise.all(Object.values(names).map(n => ctx.load(n + ext[w ? 0 : 1] + '.webp'))), a = await m; if (busy !== m) return; Object.values(tex).forEach(t => t.dispose()); tex = Object.fromEntries(Object.keys(names).map((k, i) => [k, a[i]])); wide = w; a.forEach(t => ctx.renderer.initTexture(t)); }; return { use, get tex() { return tex; }, get wide() { return wide; }, free() { Object.values(tex).forEach(t => t.dispose()); } }; };

export async function moon(ctx) {
  const [M, disc] = await Promise.all([json('moon'), ctx.load('moon-disc.webp')]), set = swap(ctx, { m: 'moon' }), def = { asp: 2 / 3, ext: [-.8333, 1.8333], shade: [.35, 0, 0, .2], shadeT: [0, 0, 0, .3] }; await set.use(ctx.aspect >= 1); let asp = ctx.aspect, st, view;
  const u = { ...base(), tM: T(), tC: { value: disc }, uMoon: v(4, ...M.center, ...M.disc.half), uR: f(M.radius[1]), uRise: f(0), uGlow: f(1) };
  const pass = new Pass(`${VIEW} uniform sampler2D tM, tC; uniform vec4 uMoon; uniform float uRise, uGlow, uR;
void main(){ vec2 q=uV.xy+(uv-.5)*vec2(uV.z,-uV.w), a=vec2(uA,1.); q+=uP*(texture(tM,tx(q)).b-.5);
  vec3 m=texture(tM,tx(q)).rgb; vec2 e=q-uMoon.xy-vec2(0.,uRise)-uP*.9, h=e/uMoon.zw; float in_=step(max(abs(h.x),abs(h.y)),1.), disc=toLin(texture(tC,vec2(h.x,-h.y)*.5+.5).rrr).r*in_;
  float halo=exp(-max(length(e*a)/uR-1.,0.)*3.2)*.03*uGlow; float L=toLin(m.rrr).r*uGlow+(disc+halo)*toLin(m.ggg).r;
  o=vec4(L*vec3(1.,.985,.955)*mix(.16,1.,uLamp)*shade(),1.); }`, u);
  return { bloom: .2, vig: .25, def, resize(w, h) { asp = w / h; set.use(asp >= 1); },
    update(s) { st = s; const p = s.pp ?? s.p, c = track(asp < 1 ? [{ p: 0, x: .5, y: .5, span: .98 }, { p: 1, x: .5, y: .52, span: .9 }] : [{ p: 0, x: .37, y: .43, span: .88 }, { p: 1, x: .41, y: .44, span: .76 }], clamp(p)); view = frame(c, def, set.wide, asp); const up = smooth(0, 1, clamp((p + .1) / .66)); u.uRise.value = lerp(.42, 0, up); u.uGlow.value = smooth(.1, 1, up); },
    render(r, t) { put(u, view, def, st, asp); u.tM.value = set.tex.m; pass.render(r, t); }, dispose() { set.free(); disc.dispose(); pass.dispose(); } };
}

export async function board(ctx) {
  const C = await json('circuit'), set = swap(ctx, { b: 'board', f: 'flow' }, ['-l', '-t']); await set.use(ctx.aspect >= 1); let asp = ctx.aspect, st, view, head = 0; const S = C.stops;
  const dW = { asp: 16 / 9, shade: [0, 0, 0, .55] }, dT = { asp: 2 / 3, shade: [0, 0, .1, .86] }, def = () => set.wide ? dW : dT, stop = [S.touch, S.transistor, S.relay, S.exit];
  const u = { ...base(), tB: T(), tF: T(), uHead: f(0), uOn: f(0), uHit: v(4) };
  const pass = new Pass(`${VIEW} uniform sampler2D tB, tF; uniform float uHead, uOn; uniform vec4 uHit;
void main(){ vec2 q=uV.xy+(uv-.5)*vec2(uV.z,-uV.w), a=vec2(uA,1.); vec2 t=tx(q); float b=toLin(texture(tB,t).rrr).r; vec3 F=texture(tF,t).rgb;
  float d=uHead-F.r, back=step(0.,d), pulse=back*exp(-d*13.)+smoothstep(.022,0.,abs(d)), trail=back*(.52+.10*sin(F.r*90.-uTime*4.));
  float core=smoothstep(.08,.7,F.g), halo=F.b*F.b; vec3 amber=vec3(1.,.44,.10), hot=vec3(1.,.80,.46);
  float hit=uHit.w*exp(-dot((q-uHit.xy)*a,(q-uHit.xy)*a)/(uHit.z*uHit.z));
  vec3 c=vec3(b)*vec3(1.,.985,.96)*1.3*(1.+hit*1.6); c+=b*amber*(halo*(pulse*5.+trail*1.6)+hit*1.4)*uOn;
  c+=(mix(amber,hot,clamp(pulse,0.,1.))*core*(pulse*4.2+trail)+amber*halo*(pulse*.6+trail*.10))*uOn;
  o=vec4(c*mix(.3,1.,uLamp)*shade(),1.); }`, u);
  return { bloom: .55, vig: .4, get def() { return def(); }, resize(w, h) { asp = w / h; set.use(asp >= 1); },
    update(s) { st = s; const p = s.pp ?? s.p, z = clamp((p - .07) / .60), n = stop.length - 1, x = z * n, i = Math.min(n - 1, x | 0), k = smooth(0, 1, clamp((x - i - .16) / .84)); // 每一站停一下再走
      head = lerp(i ? stop[i] : 0, stop[i + 1], z <= 0 ? 0 : k); if (z >= 1) head = 1.2; this.step = z <= .005 ? -1 : Math.min(n, i + (k > .93 ? 1 : 0)); this.t = z; u.uOn.value = smooth(.02, .1, p); u.uHead.value = head;
      const R = C.parts?.[set.wide ? 'l' : 't']?.relay, hit = Math.exp(-(((head - S.relay) / .035) ** 2)); u.uHit.value.set(R?.[0] ?? .5, R?.[1] ?? .5, .16, R ? hit : 0);
      view = frame(track(set.wide ? [{ p: 0, x: .46, y: .5, span: .96 }, { p: 1, x: .54, y: .5, span: .9 }] : [{ p: 0, x: .30, y: .40, span: .78 }, { p: .42, x: .31, y: .56, span: .78 }, { p: .66, x: .42, y: .66, span: .76 }, { p: 1, x: .68, y: .68, span: .74 }], clamp(p)), def(), false, asp); },
    render(r, t) { put(u, view, def(), st, asp); u.tB.value = set.tex.b; u.tF.value = set.tex.f; pass.render(r, t); }, dispose() { set.free(); pass.dispose(); } };
}
