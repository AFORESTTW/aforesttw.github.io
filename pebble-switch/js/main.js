// 整頁就是一顆開關：捲動決定走到哪一幕，觸碰決定燈亮不亮。
import { THREE, Post, makeRenderer, target, loader, freshState, clamp, smooth, lerp, damp } from './core.js';
import { plate } from './photo.js';

const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], root = document.documentElement, body = document.body;
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches, coarse = matchMedia('(pointer:coarse)').matches; if (calm) root.classList.add('still');
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

// ── 開場照片的位置（原照片 0–1 座標）；由 tools/photo 量出
const HERO = { on: 'hero-on', off: 'hero-off', d: 'hero-d', wide: '-w', tall: '-t', asp: 2 / 3, ext: [-.8333, 1.8333], own: true, keep: true, par: 1.3,
  lamp: [.5068, .5232], stem: [.4985, .418, .5035, .617], shadeT: [0, 0, .5, .3], stoneC: [.507, .336], stoneR: [.268, .089, 8],
  cam: [{ p: 0, x: .5, y: .53, span: .8 }, { p: 1, x: .5, y: .56, span: 1 }], camT: [{ p: 0, x: .5, y: .5, span: 1 }, { p: 1, x: .5, y: .5, span: .94 }] };

// ── 幕次：每一節由幾個鏡頭接成（a–b 是在該節裡的進度，w 是與前一鏡頭溶接的半寬，單位：螢幕高）
const mod = (n, k = 'default') => async c => (await import(`./${n}.js`))[k](c), P = d => c => plate(c, d);
// 橫幅片 2000×1333、直幅片 1333×2000。鏡頭鍵值：p 進度、x y 中心、span 高度占比（超出就自動收到滿版）
const LAND = (n, o) => P({ on: n, off: n + '-off', d: n + '-d', wide: '-l', tall: '-l', asp: 1.5, ...o }), PORT = (n, o) => P({ on: n, off: n + '-off', d: n + '-d', wide: '-t', tall: '-t', asp: 2 / 3, ...o });
const ACTS = {
  hero: P(HERO), end: P({ ...HERO, cam: [{ p: 0, x: .5, y: .56, span: 1 }, { p: 1, x: .5, y: .53, span: .8 }], camT: [{ p: 0, x: .5, y: .5, span: .94 }, { p: 1, x: .5, y: .5, span: 1 }] }),
  shore: mod('shore'), product: mod('product'), moon: mod('circuit', 'moon'), board: mod('circuit', 'board'),
  p17: PORT('p17', { cam: [{ p: 0, x: .5, y: .44, span: 1 }, { p: 1, x: .5, y: .60, span: .36 }], camT: [{ p: 0, x: .45, y: .5, span: .98 }, { p: 1, x: .45, y: .56, span: .86 }], shade: [.72, 0, 0, 0], shadeT: [0, 0, .6, 0] }),
  p11: LAND('p11', { cam: [{ p: 0, x: .5, y: .42, span: .96 }, { p: 1, x: .5, y: .58, span: .9 }], camT: [{ p: 0, x: .50, y: .5, span: 1 }, { p: 1, x: .42, y: .5, span: 1 }], shade: [.7, 0, 0, 0], shadeT: [.35, 0, .25, .2] }),
  p12: LAND('p12', { cam: [{ p: 0, x: .5, y: .4, span: .94 }, { p: 1, x: .56, y: .6, span: .86 }], camT: [{ p: 0, x: .42, y: .5, span: .96 }, { p: 1, x: .56, y: .5, span: .96 }], shade: [.55, 0, 0, 0], shadeT: [0, 0, .3, .3] }),
  p3: LAND('p3', { cam: [{ p: 0, x: .54, y: .42, span: .82 }, { p: 1, x: .5, y: .5, span: .92 }], camT: [{ p: 0, x: .42, y: .5, span: .92 }, { p: 1, x: .54, y: .5, span: .92 }], shade: [0, .35, 0, .3], shadeT: [0, 0, .5, .4] }),
  p15: PORT('p15', { cam: [{ p: 0, x: .5, y: .44, span: .36 }, { p: 1, x: .5, y: .62, span: .36 }], camT: [{ p: 0, x: .5, y: .46, span: .9 }, { p: 1, x: .5, y: .54, span: .9 }], shade: [0, .3, 0, .35], shadeT: [0, 0, .2, .3] }),
  p18: PORT('p18', { cam: [{ p: 0, x: .5, y: .34, span: .36 }, { p: 1, x: .5, y: .62, span: .36 }], camT: [{ p: 0, x: .52, y: .46, span: .92 }, { p: 1, x: .52, y: .54, span: .96 }], shade: [.45, 0, 0, 0] }),
  p19: PORT('p19', { cam: [{ p: 0, x: .5, y: .60, span: .34 }, { p: 1, x: .5, y: .47, span: 1 }], camT: [{ p: 0, x: .46, y: .56, span: .84 }, { p: 1, x: .46, y: .5, span: .98 }], shade: [0, 0, 0, .55], shadeT: [0, 0, 0, .5] }),
  p13: LAND('p13', { cam: [{ p: 0, x: .5, y: .42, span: .94 }, { p: 1, x: .54, y: .5, span: .9 }], camT: [{ p: 0, x: .36, y: .5, span: .96 }, { p: 1, x: .5, y: .5, span: .96 }], shade: [0, .5, 0, 0], shadeT: [0, 0, .4, .3] }),
  p2: PORT('p2full', { off: null, d: null, warm: 0, cam: [{ p: 0, x: .5, y: .30, span: .33 }, { p: 1, x: .5, y: .44, span: .37 }], camT: [{ p: 0, x: .56, y: .40, span: .74 }, { p: 1, x: .52, y: .46, span: .80 }], shade: [.78, .5, 0, .2], shadeT: [.5, 0, .4, .2], bloom: .1 }),
  p6: PORT('p6', { off: null, d: null, cam: [{ p: 0, x: .5, y: .30, span: .36 }, { p: 1, x: .5, y: .42, span: .36 }], camT: [{ p: 0, x: .42, y: .42, span: .9 }, { p: 1, x: .5, y: .5, span: .9 }], gain: .62, warm: 0, shade: [.3, .2, .2, .5], shadeT: [0, .2, .3, .5], bloom: .05 }),
};
const SHOTS = {
  touch: [['hero', 0, 1]], origin: [['shore', 0, 1, .55]], build: [['product', 0, 1, .16]],
  wire: [['moon', 0, .30, .25, 'dip'], ['p2', .30, .44, .34, 'dip'], ['board', .44, 1, .34, 'dip']],
  light: [['p17', 0, .22, 1.05, 'glyph'], ['p11', .22, .33, .3], ['p12', .33, .43, .3], ['p3', .43, .56, .3], ['p15', .56, .70, .3], ['p18', .70, .79, .3], ['p13', .79, .87, .25], ['p19', .87, 1, .3]],
  spec: [['p6', 0, 1, .5]], rest: [['end', 0, 1, .6]],
};

// ── 狀態
const s = Object.assign(freshState(), { calm, lamp: { I: 0, front: 0, dim: .05, fil: 1 }, rip: [0, 0, 0, 0] });
const L = { lit: false, touched: false, level: 0, front: 0, near: 0, t: 0 };
const ptr = { x: 0, y: 0, cx: innerWidth / 2, cy: innerHeight / 2, down: 0, seen: false };
const canvas = $('#gl'); let renderer, post; try { renderer = makeRenderer(canvas); post = new Post(renderer); } catch (e) { root.classList.remove('js'); throw e; } const fetchTex = loader('img/'), kept = {}, load = (n, o) => n.startsWith('hero') ? (kept[n] ??= fetchTex(n, o)) : fetchTex(n, o); // 開頭與結尾共用同一組照片
let W = 1, H = 1, dpr = 1, quality = 1, A, B, y = 0, list = [], secs = {}, fade = 0, fadeTo = 0, ready = false;

// ── 版面量測
function measure() {
  const vh = canvas.clientHeight || innerHeight; W = innerWidth; H = vh; list = [];
  const S = $$('main>section'), end = Math.max(1, root.scrollHeight - innerHeight);
  for (const [i, e] of S.entries()) { const top = e.offsetTop, last = i === S.length - 1, len = Math.max(1, (last ? end : S[i + 1].offsetTop) - top); secs[e.id] = { e, top, len, id: e.id }; for (const [act, a, b, w = .35, how] of SHOTS[e.id] || []) list.push({ act, sec: e.id, y: top + len * a, len: len * (b - a), w: w * vh, how }); }
}
function resize() {
  measure(); const px = W * H, want = Math.min(devicePixelRatio || 1, 1.6, Math.sqrt(2.4e6 / px)) * quality; dpr = Math.max(.6, want);
  renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); const w = Math.round(W * dpr), h = Math.round(H * dpr); A?.dispose(); B?.dispose(); A = target(w, h); B = target(w, h); post.resize(w, h);
  Object.assign(s, { w: W, h: H, dpr }); ctx.aspect = W / H; for (const a of Object.values(live)) a.act?.resize(W, H, dpr);
}

// ── 幕的載入：先開場，再依序在背景準備
const live = {}, ctx = { THREE, renderer, load, quality: 'high', aspect: innerWidth / innerHeight };
const need = n => live[n] ??= (() => { const o = { act: null, err: null }; o.p = ACTS[n](ctx).then(async a => { await a.resize(W, H, dpr); o.act = a; }).catch(e => { o.err = e; console.error('幕載入失敗', n, e); }); return o; })();

// 背景準備：先請顯示晶片平行編譯著色器（不擋畫面），好了再各畫幾格到小畫布。訪客正在觸碰時先讓路
const tiny = target(64, 40), nap = ms => new Promise(r => setTimeout(r, ms)), quiet = async () => { while (performance.now() - (press.t || -9e9) < 1500 || (L.lit && L.t < 2.8 && y < H)) await nap(120); };
async function warm(n, ps) {
  await quiet(); const o = need(n); await o.p; if (!o.act) return; const at = p => ({ ...s, p, pp: p, light: 1, dt: .016 }), real = renderer.render, mats = new Set();
  // 只編譯不畫的時候給一個不會出現的指標位置：幕裡「光沒變就沿用」的快取才不會誤以為已經畫過
  for (const p of [...ps, .3]) { await quiet(); renderer.render = (sc, cam) => { try { renderer.compile(sc, cam).forEach(m => mats.add(m)); } catch {} }; try { o.act.update({ ...at(p), px: .93, py: .87 }); o.act.render(renderer, tiny); } finally { renderer.render = real; } await nap(0); }
  const t = performance.now(); while (mats.size && performance.now() - t < 9000) { for (const m of mats) if (renderer.properties.get(m).currentProgram?.isReady?.() ?? true) mats.delete(m); await nap(30); }
  for (const p of ps) { await quiet(); o.act.update(at(p)); o.act.render(renderer, tiny); await nap(40); } o.warm = true;
}
async function prepare() { await nap(700); await warm('shore', [0, .3, .5, .8, 1]); await warm('product', [0, .3, .5, .7, .8, .95]); for (const l of list) if (!live[l.act]) { await nap(260); if (!coarse) await need(l.act).p; } }
// 手機記憶體小：離目前太遠的照片先放掉，回來再讀
function tidy(i) { if (!coarse || i === tidy.i) return; tidy.i = i; for (const n in live) { const k = list.findIndex(l => l.act === n); if (/^p\d/.test(n) && Math.abs(k - i) > 3 && live[n].act) { live[n].act.dispose(); delete live[n]; } } }
const glyph = { tex: null, piv: [.5, .7] }; load('glyph.png', { mip: false }).then(t => { glyph.tex = t; }).catch(() => {});

// ── 燈
function light(on, at) {
  if (on === L.lit) return; L.lit = on; L.t = 0; if (on) L.front = 0; else L.offAt = L.level;
  $('#stone').setAttribute('aria-pressed', on); $('#stone').setAttribute('aria-label', on ? '輕觸石面，關燈' : '輕觸石面，開燈');
  $('#stone2').setAttribute('aria-pressed', on); $('#switch').setAttribute('aria-pressed', on); $('#switch').setAttribute('aria-label', on ? '關燈' : '開燈'); body.classList.toggle('lit', on);
}
// 觸碰：先有漣漪，燈才回應。手指只是從石頭上滑過（捲頁）也有漣漪，但不算觸碰
function touch(e) { const on = !L.lit; press(e); L.touched = true; setTimeout(() => light(on), calm ? 0 : 240); }
function press(e) { if (performance.now() - (press.t || -1e4) < 900 && e?.type === 'click') return; press.t = performance.now(); press.s = s.time; press.on = !L.lit; const c = current()?.act, q = c?.from && e?.clientX ? c.from(e.clientX, e.clientY) : c?.def?.stoneC; if (q) s.rip = [q[0], q[1], 0, 1]; }
const words = $$('#node b'), node = $('#node'); let said = 0, told = 0, beat = 0, still = 9; // said：該說到第幾個詞；told：畫面上說到第幾個；still：詞退場多久了
const current = () => { const i = index(y); return list[i] && live[list[i].act]; };
const index = v => { let i = 0; while (i < list.length - 1 && v >= list[i + 1].y) i++; return i; };

// ── 文字
const T = $$('.t[data-w]').map(e => { const [a, b] = e.dataset.w.split(' ').map(Number); return { e, a, b, sec: e.closest('section').id }; });
const reveal = (e, a, z) => { const on = a > .001 && z < .999; if (on !== e._on) { e._on = on; e.classList.toggle('on', on); } if (on) { e.style.setProperty('--a', a.toFixed(3)); e.style.setProperty('--z', z.toFixed(3)); } };
const show = (e, on, dt, inn = 1.5, out = .9) => { e._v = clamp((e._v || 0) + (on ? dt / inn : -dt / out)); reveal(e, smooth(0, 1, e._v), 0); };
const E = Object.fromEntries(['title', 'say', 'bye', 'night', 'again2', 'credit'].map(k => [k, $('#' + k)])), gone = (...a) => a.every(e => !(e._v > .03)); // 這幾段會輪流用同一塊地方
const prog = id => { const c = secs[id]; return (y - c.top) / c.len; };
function text(dt) {
  for (const t of T) { const p = prog(t.sec), w = Math.min(.05, (t.b - t.a) * .3); reveal(t.e, smooth(t.a, t.a + w, p), smooth(t.b - w, t.b, p)); }
  // 開場
  // 該說到第幾個詞：靠近或開始捲是「意圖」，按下是「行動」，燈亮了是「結果」
  const p = prog('touch'), c = live.hero?.act, lit = L.lit, slim = W < H, asking = press.on && s.time - press.s < .9;
  const want = lit ? (L.t > .55 ? 3 : 2) : asking || (!L.touched && p > .2) ? 2 : !L.touched && (L.near > .5 || p > .05 || (!ptr.seen && s.time - born > 3)) ? 1 : 0;
  said = ready ? want || (said && !L.touched ? 1 : 0) : 0; if (ready && !lit && !L.touched && p > .3) light(true);
  // 直幅只有底下一塊放字：書名 → 意圖、行動、結果 → 句子，前一段走完，下一段才來
  const bye = (lit && L.t > 3.4) || p > .5 || (L.touched && !lit && !asking); node.classList.toggle('bye', bye); beat -= dt;
  const n = !slim ? said : said < 2 ? 0 : told < said && !bye && beat <= 0 && gone(E.title, E.say) ? told + 1 : Math.min(told, said); if (n !== told) { told = n; beat = .32; words.forEach((b, i) => b.classList.toggle('go', i < n)); } still = bye || !told ? still + dt : 0;
  show(E.title, ready && p < .3 && (slim ? !lit && said < 2 && still > .9 && gone(E.say) : !(lit && L.t > 3.2)), dt, slim ? 1.6 : 2.2, slim ? .45 : 1.2); show($('#cue'), ready && !lit && said < 2 && p < .25, dt, 1.4, .6); $('#more').classList.toggle('on', lit && L.t > 6.5 && p < .5);
  show(E.say, lit && (L.t > 3.6 || p > .52) && p < .88 && (!slim || (still > .8 && gone(E.title))), dt, 1.8, .8);
  if (c && p < 1.1) spot($('#stone'), c, $('#cue')); $('#stone').classList.toggle('on', ready && p < .8);
  // 收尾
  const q = prog('rest'), d = live.end?.act; show(E.bye, q > .62 && lit && gone(E.night, E.again2, E.credit), dt, 1.6, .9); show($('#cue2'), q > .72 && lit, dt, 1.4, .5); const off = q > .5 && !lit, rest = off && L.t > 3.6 && E.night._v > .8; show(E.night, off && L.t > 1.5 && gone(E.bye), dt, 1.8, .6); show(E.again2, rest, dt, 1.4, .6); show(E.credit, rest, dt, 1.4, .6); L.dusk = damp(L.dusk || 0, off ? 1 : 0, off ? .5 : 3, dt); $('#stone2').classList.toggle('on', q > .6); if (d && q > 0) spot($('#stone2'), d, $('#cue2'));
  const b = prog('build'), g = prog('spec'), busy = (slim && b > .05 && b < .94) || (Math.min(W, H) < 500 && g > 0 && g < .92); $('#switch').classList.toggle('on', ready && p > .9 && q < .45 && !busy && gone(E.say)); labels(); flow(dt);
}
// 構造的標籤跟著 3D 零件走；左右交錯，直幅貼近零件
const parts = $$('#parts>div').map(e => ({ e, k: e.dataset.k })), dims = $$('#dims li').map(e => ({ e, k: e.dataset.k })), RIGHT = { stone: 1, column: 1 };
const put = (o, x, y, a, tf) => { const on = a > .01; if (on !== o.on) { o.on = on; if (!on) o.e.style.opacity = 0; } if (on) { o.e.style.opacity = a.toFixed(3); o.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)${tf || ''}`; } };
function labels() {
  const o = live.product?.act, q = prog('build'), m = o?.anchors && q > -.05 && q < 1.05 ? o.anchors() : null; if (!m) { if (labels.on) { labels.on = 0; for (const d of [...parts, ...dims]) put(d, 0, 0, 0); } return; } labels.on = 1;
  const l = W > H ? Math.min(120, W * .11) : 26, g = l > 60 ? 14 : 8; for (const d of parts) { const n = m[d.k], r = !!RIGHT[d.k]; d.e.className = r ? 'r' : 'f'; if (!n) { put(d, 0, 0, 0); continue; } if (d.W !== W) { d.W = W; d.w = d.e.offsetWidth; d.h = d.e.offsetHeight; } const k = clamp(r ? W - 14 - d.w - g - n.x : n.x - g - d.w - 10, 0, l); if (k !== d.l) d.e.style.setProperty('--l', (d.l = k) + 'px'); // 靠邊時引線自動縮短，也不會掉出畫面
    d.r = r; d.x = r ? Math.min(n.x + k + g, W - 14 - d.w) : Math.max(n.x - k - g, d.w + 10); d.y = Math.min(n.y - d.e.firstElementChild.offsetHeight / 2, innerHeight - d.h - 16); d.a = n.a; }
  // 同一側的說明太近時，上下各讓一半
  for (const r of [true, false]) { const v = parts.filter(d => m[d.k] && d.r === r && d.a > .01).sort((a, b) => a.y - b.y); for (let i = 1; i < v.length; i++) { const o = (v[i - 1].y + v[i - 1].h + 6 - v[i].y) * smooth(0, .3, Math.min(v[i].a, v[i - 1].a)); if (o > 0) { v[i - 1].y -= o / 2; v[i].y += o / 2; } } }
  for (const d of parts) if (m[d.k]) put(d, d.x, d.y, d.a, d.r ? '' : ' translateX(-100%)');
  for (const d of dims) { const n = m[d.k]; put(d, n?.x || 0, n?.y || 0, n?.a || 0, ' translate(-50%,-50%)'); }
}
const steps = $$('#flow li'); function flow(dt) { const o = live.board?.act, c = list.find(l => l.act === 'board'), p = c ? (y - c.y) / c.len : -1, i = o && p > .02 && p < .86 ? o.step : -1; steps.forEach((e, k) => show(e, k === i && steps.every(o => o === e || gone(o)), dt, 1, .45)); } // 前一步退場，下一步才來
function spot(btn, act, cue) { const D = act.def, m = act.at(...D.stoneC); if (!m) return; const w = D.stoneR[0] * D.asp * m.k * 2, h = D.stoneR[1] * m.k * 2; for (const [k, v] of [['--x', m.x - w / 2], ['--y', m.y - h / 2], ['--w', w], ['--h', h]]) btn.style.setProperty(k, v.toFixed(1) + 'px'); btn.style.setProperty('--r', D.stoneR[2] + 'deg'); cue.style.setProperty('--x', m.x.toFixed(1) + 'px'); cue.style.setProperty('--y', Math.max(47, m.y - h / 2 - (H < 500 ? -6 : Math.max(18, H * .035))).toFixed(1) + 'px'); }

// ── 每一幀
let last = 0, born = 0, avg = 16, calmFor = 0;
// 跟不上就自動降解析度（只降不升，避免來回跳）
function govern(ms) { if (!ready || s.time - born < 5 || ms > 120) return; avg += (ms - avg) * .03; calmFor++; if (avg > 23 && calmFor > 120 && quality > .56) { quality = Math.max(.55, quality * .84); calmFor = 0; avg = 17; resize(); } }
function step(now) {
  requestAnimationFrame(step); if (window.__hold) return; govern(now - last); const dt = Math.min(.05, (now - last) / 1e3 || .016); last = now; if (ready || live.hero?.act) frame(dt);
}
function frame(dt) {
  const goal = scrollY; y = calm ? goal : damp(y, goal, 7.5, dt); if (Math.abs(y - goal) < .3) y = goal;
  s.dt = dt; s.time += dt; s.px = damp(s.px, ptr.x, 3, dt); s.py = damp(s.py, ptr.y, 3, dt); s.press = damp(s.press, ptr.down, 12, dt);
  // 燈：亮得有個起步，暗得慢一點
  L.t += dt; L.level = L.lit ? damp(L.level, 1, 1.9, dt) : damp(L.level, 0, 2.9, dt); if (L.lit) L.front = Math.max(L.front, calm ? 9 : .14 + .40 * L.t + .46 * L.t ** 2.2); else if (L.level < .004) L.front = 0;
  s.light = L.level; const breath = calm ? .5 : .5 + .5 * Math.sin(s.time * 1.35); s.lamp.I = L.level; s.lamp.front = L.front; s.lamp.dim = (.028 + .02 * breath + .06 * L.near + .05 * s.press) * smooth(0, 1, ready ? 1 : 0); s.lamp.fil = .62 + .22 * breath + .5 * L.near;
  if (s.rip[3] > .001) { s.rip[2] += dt * .55; s.rip[3] *= Math.exp(-dt * 2.6); }
  const h = live.hero?.act, m = h && ptr.seen && h.at(...HERO.stoneC); L.near = damp(L.near, m && prog('touch') < .9 ? smooth(H * .42, H * .1, Math.hypot(ptr.cx - m.x, ptr.cy - m.y)) : 0, 4, dt);
  root.style.setProperty('--lamp', L.level.toFixed(2)); root.style.setProperty('--walk', clamp(y / Math.max(1, root.scrollHeight - H)).toFixed(4));
  fade = calm ? fadeTo : damp(fade, fadeTo, 6, dt); draw(); text(dt); chapter();
}
function draw() {
  const i = index(y), cur = list[i], nx = list[i + 1], pv = list[i - 1]; let a = cur, b = null, t = 0;
  if (nx && y > nx.y - nx.w) { b = nx; t = (y - nx.y + nx.w) / (2 * nx.w); } else if (pv && y < cur.y + cur.w) { a = pv; b = cur; t = (y - cur.y + cur.w) / (2 * cur.w); }
  for (const n of [nx, list[i + 2], pv]) if (n && ready && (i || y > H * .8)) need(n.act);
  const one = (sh, rt) => { const n = need(sh.act), o = n.act; if (!o) { if (n.err) { renderer.setRenderTarget(rt); renderer.clear(); return VOID; } return null; } s.pp = (y - sh.y) / sh.len; s.p = clamp(s.pp); o.update(s); o.render(renderer, rt); return o; };
  tidy(i); const oa = one(a, A), ob = b && t > .001 ? one(b, B) : null, g = b?.how === 'glyph' && glyph.tex ? glyph : null, k = ob ? (g || b.how === 'dip' ? t : smooth(0, 1, t)) : 0; if (!oa && !ob) return;
  const src = ob ? (oa ? post.blend(A, B, k, g, b.how === 'dip') : B) : A, u = oa || ob, v = ob || oa;
  post.render(src, s, { bloom: lerp(u.bloom ?? .3, v.bloom ?? .3, k), vig: lerp(u.vig ?? .3, v.vig ?? .3, k), dim: fade * (1 - .42 * (L.dusk || 0)) });
}
const VOID = { bloom: 0, vig: 0 }; let chap = ''; const links = $$('nav a'); function chapter() { const v = y + H * .4; let id = 'touch'; for (const k in secs) if (v >= secs[k].top) id = k; if (id !== chap) { chap = id; links.forEach(a => a.hash === '#' + id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')); body.classList.toggle('past', id !== 'touch' && id !== 'spec'); } }

// ── 互動
addEventListener('pointermove', e => { ptr.seen = e.pointerType !== 'touch'; ptr.cx = e.clientX; ptr.cy = e.clientY; ptr.x = e.clientX / W * 2 - 1; ptr.y = 1 - e.clientY / H * 2; }, { passive: true });
addEventListener('pointerdown', e => { ptr.down = 1; }, { passive: true }); for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, () => { ptr.down = 0; });
// 換石頭：三種材質，或再撿一顆
$('#pick').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.id === 'again') s.seed = 1 + Math.floor(Math.random() * 9973); else { s.stone = +b.dataset.s; $$('#pick [role=radio]').forEach(n => n.setAttribute('aria-checked', n === b)); } };
canvas.addEventListener('click', e => { if (current()?.act?.hit?.(e.clientX, e.clientY)) { L.touched = true; light(!L.lit); } });
for (const b of [$('#stone'), $('#stone2')]) { b.onpointerdown = press; b.onpointercancel = () => { press.on = false; }; b.onclick = touch; } $('#switch').onclick = () => { L.touched = true; light(!L.lit); };
async function go(id) { const c = secs[id]; if (!c) return; fadeTo = 0; await new Promise(r => setTimeout(r, calm ? 0 : 520)); if (id === 'touch') { L.touched = false; light(false); L.level = L.front = said = 0; press.on = false; born = s.time; } scrollTo(0, id === 'touch' ? 0 : id === 'rest' ? c.top + c.len : c.top + H * ({ wire: .75, light: -.25, spec: .55 }[id] ?? .5)); y = scrollY; fadeTo = 1; if (id !== 'touch' && !L.touched) { light(true); L.front = 9; L.level = 1; } }
$$('nav a,#name,#back').forEach(a => a.addEventListener('click', e => { e.preventDefault(); try { history.replaceState(null, '', a.hash); } catch {} go(a.hash.slice(1)); }));
let rz, rw = innerWidth; addEventListener('resize', () => { if (coarse && innerWidth === rw) return; rw = innerWidth; clearTimeout(rz); rz = setTimeout(() => { const k = y / Math.max(1, root.scrollHeight - H); resize(); if (innerWidth !== s.w) y = k * (root.scrollHeight - H); }, 120); });

if (window.ResizeObserver) new ResizeObserver(() => { if (ready) measure(); }).observe($('#spec')); // 規格的長度跟著字級走，變了就重量一次

// ── 開場
async function boot() {
  resize(); const bar = $('#wait i'); let n = .08; const tick = v => bar.style.setProperty('--n', n = Math.max(n, v)); tick(.12);
  const font = document.fonts.load('700 40px "Noto Serif TC"', '鵝卵石觸控開關').then(() => tick(.4)); need('hero'); live.hero.p.then(() => tick(.85)); requestAnimationFrame(step);
  await Promise.all([live.hero.p, font]); measure();  const a = live.hero.act; if (a) { a.update(s); const p0 = a.at(HERO.stem[0], HERO.stem[1]), p1 = a.at(HERO.stem[2], HERO.stem[3]); bar.style.setProperty('--x', p0.x + 'px'); bar.style.setProperty('--y', p0.y + 'px'); bar.style.setProperty('--h', p1.y - p0.y + 'px'); }
  tick(1); await new Promise(r => setTimeout(r, calm ? 0 : 700)); const id = location.hash.slice(1); if (secs[id] && id !== 'touch') { ready = true; await go(id); } ready = true; born = s.time; body.classList.add('ready'); fadeTo = 1; window.__ready = true; prepare().catch(e => console.warn(e)).then(() => { window.__warm = true; });
}
boot(); window.__site = { renderer, s, L, live, list, secs, go, light, touch, frame, need, skip(sec, dt = 1 / 30) { for (let i = 0; i < sec / dt; i++) frame(dt); }, async at(id, p, sec = 1.6) { window.__hold = 1; this.jump(id, p); const i = index(y); await Promise.all([i - 1, i, i + 1].filter(k => list[k]).map(k => need(list[k].act).p)); this.skip(sec); await new Promise(r => setTimeout(r, 60)); this.skip(.1); }, jump(id, p) { const c = secs[id]; scrollTo(0, c.top + c.len * p); y = scrollY; }, get y() { return y; }, get q() { return { quality, dpr, avg }; } };
