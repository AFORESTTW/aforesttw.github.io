// 「構造」這一幕：一顆石頭退後，底下的零件從黑暗裡浮出來，拆開、合攏、點亮、剖開，最後鏡頭沉進電路盒的黑。
// 單位公分。組好時：柱底在 y=0，柱頂 7.5，底座頂面 0、底面 -1.2，電路盒在它下面。
import { THREE, Pass, clamp, smooth, lerp } from './core.js';
import { createStone, poseHandoff, HANDOFF } from './stone.js';
import { makeLight, Shadow } from './parts/light.js';
import { createColumn, createFilament, TALL } from './parts/column.js';
import { createFoil, createLeads } from './parts/foil.js';
import { createPlate } from './parts/plate.js';
import { createBox, BOX } from './parts/box.js';
import { createWall, createVeil } from './parts/wall.js';
import { createDims, DIMS, NAMES } from './parts/dims.js';

const COPY = `uniform sampler2D a; void main(){ o=vec4(texture(a,uv).rgb,1.); }`, V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), RAD = Math.PI / 180, TAN = Math.tan(12 * RAD);
// 拆開時每個零件離組好的位置多遠（公分，往上為正）
const APART = { stone: 5.6, foil: 4.3, fil: 4.35, col: .5, plate: -.7, box: -3.1 };
const TILT = -5 * RAD; // 石頭坐上去時微微斜著，跟照片一樣
const WARM = [1, .44, .085]; // 照到石頭上的燈色（照片量的）

export default async function create({ renderer }) {
  const L = makeLight(), scene = new THREE.Scene(), rig = new THREE.Group(), cam = new THREE.PerspectiveCamera(24, 1.6, 1, 200); scene.add(rig);
  const shadow = new Shadow(L), copy = new Pass(COPY, { a: { value: null } }), look = HANDOFF.look;
  const st = createStone({ THREE, kind: 0, seed: 7 }), col = createColumn(L), fil = createFilament(L), foil = createFoil(L), plate = createPlate(L), box = createBox(L), wall = createWall(L), dims = createDims(), veil = createVeil(L, col.u.prof.value);
  const leads = createLeads(L, [{ r: .021, color: [.60, .33, .17], path: t => [-.27 + .05 * Math.sin(t * 9) * (1 - t) * t * 3 + .27 * smooth(.985, 1, t), -.06 + .06 * Math.sin(t * 7 + 1) * t * (1 - t) * 2] }, { r: .021, color: [.55, .52, .47], path: t => [-.043 + .20 * Math.sin(t * 5) * (1 - t) ** 1.5, .12 * Math.sin(t * 6 + 2) * (1 - t) ** 1.5] }]);
  scene.add(wall.mesh, dims.mesh, veil.mesh); rig.add(st.mesh, col.mesh, fil.mesh, foil.mesh, plate.mesh, box.group, leads.mesh);
  for (const m of [col.mesh, foil.mesh, plate.mesh, box.parts, box.back, leads.mesh]) shadow.add(m, m.userData.depth);
  let ms, W = 1, H = 1, dpr = 1, D0 = 40, asp = 1.6, seatY = 9, key = '', swap = 1, was = null, now = null; const act = { bloom: .5, vig: .35 }, T = V3(), tmp = V3(), kc = V3(), ks = V3(), kg = V3(), S = {}, C = {};

  // 石頭斜斜坐在柱口上：底面在世界座標 (x,z) 的高度（相對石頭中心）；再取柱口一圈裡最先碰到的點
  const under = (x, z) => { let h = st.halfHeight(x, z), l = x; for (let i = 0; i < 2; i++) { l = (x - h * Math.sin(TILT)) / Math.cos(TILT); h = st.halfHeight(l, z); } return l * Math.sin(TILT) - h * Math.cos(TILT); };
  function seat() { let m = 9, avg = 0; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, h = under(Math.cos(a) * .56, Math.sin(a) * .56); m = Math.min(m, h); avg += h / 16; } seatY = TALL - lerp(m, avg, .75) + .006; // 讓石頭微微吃進柱口，看起來是貼合的
    foil.fit((x, z) => seatY - TALL + under(x, z)); }

  // 換石頭：舊的微微抬起、沉進暗處，換好之後新的亮起、落回原位（0.9 秒）。這是唯一跟時間有關的動作，做完就回到只由 p 決定的樣子
  function exchange(s) {
    const k = s.stone + '/' + s.seed, load = () => { key = k; st.set({ kind: s.stone, seed: s.seed, ...look }); D0 = poseHandoff(cam, st.mesh, W, H); seat(); shots(); };
    if (!key || s.calm && k !== key) { load(); swap = 1; } else if (k !== key && swap >= 1) swap = 0; if (swap < 1) { swap = Math.min(1, swap + s.dt / .9); if (swap >= .46 && k !== key) load(); }
    S.hide = swap < 1 ? smooth(0, .42, swap) * (1 - smooth(.52, .98, swap)) : 0;
  }

  // ── 分鏡：全部只由 p 決定
  function story(s) {
    const p = S.p = s.p, m = (a, b) => smooth(a, b, p);
    S.open = m(.08, .40); S.join = m(.60, .686); S.lit = m(.683, .712); S.near = m(.735, .80) * (1 - m(.915, .95)); S.cut = m(.745, .80) * (1 - m(.895, .93));
    const base = .035, full = lerp(1, .2, m(.735, .80)) * (1 - m(.93, .985)); S.boost = lerp(base, full, S.lit); S.lamp = lerp(base, S.boost, s.light) * m(.10, .22);
    S.turn = (lerp(0, -13, m(.10, .42)) + 26 * m(.40, .62) - 27 * m(.62, .72) + 14 * m(.72, .80)) * RAD + s.px * .10 * m(.3, .42) * (1 - .6 * S.near);
  }
  // 鏡頭：每個定點給（看向的高度、距離、俯角、畫面平移），中間用平滑曲線接
  function shots() {
    const wide = clamp((asp - .62) / .5), yTop = seatY + APART.stone + 1.7, yBot = -1.2 - BOX.h + APART.box, tall = yTop - yBot, fit = (hh, fv, hw, fh) => Math.max(hh / (fv * TAN), hw / (fh * TAN * asp)), sx = lerp(0, clamp(.20 + asp * .075, 0, .33), wide), sx0 = lerp(0, clamp(.16 + asp * .06, 0, .28), wide), sx1 = lerp(.12, sx, wide);
    C.list = [
      { p: .08, y: seatY + APART.stone * 0, D: D0, e: 12, sx: 0, sy: 0 },
      { p: .40, y: (yTop + yBot) / 2 - .1, D: fit(tall / 2, lerp(.70, .825, wide), 6.7, lerp(.90, .60, wide)), e: 19, sx: sx0, sy: lerp(-.085, 0, wide) },
      { p: .60, y: (yTop + yBot) / 2 - .1, D: fit(tall / 2, lerp(.70, .825, wide), 6.7, lerp(.90, .60, wide)) * .99, e: 17, sx: sx0, sy: lerp(-.085, 0, wide) },
      { p: .70, y: 3.5, D: fit(7.6, lerp(.50, .82, wide), 6.4, lerp(.92, .62, wide)), e: 9.5, sx, sy: lerp(-.20, 0, wide) },
      { p: .73, y: 3.5, D: fit(7.6, lerp(.50, .82, wide), 6.4, lerp(.92, .62, wide)) * .97, e: 9, sx, sy: lerp(-.20, 0, wide) },
      { p: .80, y: 3.75, D: fit(3.75, lerp(.44, .64, wide), 3.5, lerp(.70, .5, wide)), e: 4.5, sx: sx1, sy: lerp(-.17, -.02, wide) },
      { p: .915, y: 3.7, D: fit(3.75, lerp(.44, .64, wide), 3.5, lerp(.70, .5, wide)) * .985, e: 4, sx: sx1, sy: lerp(-.17, -.02, wide) },
      { p: 1.0, y: -2.9, D: 5.2, e: 6, sx: 0, sy: 0 }];
  }
  function camera(p) {
    const l = C.list; let i = 0; while (i < l.length - 1 && p > l[i + 1].p) i++; const a = l[i], b = l[Math.min(i + 1, l.length - 1)], t = p <= a.p ? 0 : smooth(a.p, b.p, p), k = n => lerp(a[n], b[n], t);
    const e = k('e') * RAD, dist = Math.exp(lerp(Math.log(a.D), Math.log(b.D), t)); T.set(0, k('y'), 0); cam.fov = HANDOFF.fov; cam.aspect = asp; cam.near = Math.max(.25, dist * .10); cam.far = dist * 4 + 60; cam.position.set(0, Math.sin(e) * dist, Math.cos(e) * dist).add(T); cam.up.set(0, 1, 0); cam.lookAt(T); cam.updateProjectionMatrix();
    cam.projectionMatrix.elements[8] = -k('sx'); cam.projectionMatrix.elements[9] = -k('sy'); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
  }
  // 世界座標 → CSS 像素
  const at = (x, y, z = 0) => { const v = tmp.set(x, y, z).project(cam); return { x: (v.x * .5 + .5) * W, y: (.5 - v.y * .5) * H }; };
  const left = (x, z, y) => { const c = Math.cos(S.turn), q = Math.sin(S.turn), a = at(-x * c + z * q, y, x * q + z * c), b = at(-x * c - z * q, y, x * q - z * c); return a.x < b.x ? a : b; }; // 兩個左角取比較靠外的那個
  function anchors() { // 石頭、柱的字在右邊，銅箔、燈絲、底座、盒子在左邊（跟網頁的排法一致）；直幅空間窄，改成一次一個
    const p = S.p, narrow = asp < .8, out = {}, k = H / 2 / (TAN * Math.hypot(cam.position.x - 0, cam.position.y - 5, cam.position.z)), wide = [['stone', .425, h => at(st.half.x * .97, st.mesh.position.y)], ['foil', .443, () => at(-.62, foil.mesh.position.y)], ['column', .479, () => at(.68, col.mesh.position.y + 3.9)], ['filament', .461, () => at(-.17, fil.mesh.position.y + 1.25)], ['base', .497, () => left(6.15, 3.65, plate.mesh.position.y - .45)], ['box', .515, () => left(5.55, 3.15, box.group.position.y + 1.25)]];
    const thin = { stone: () => { const v = at(.2, st.mesh.position.y - st.half.y); v.y += 20; return v; }, foil: () => { const v = at(-.1, foil.mesh.position.y); v.x = Math.max(v.x, 196); return v; }, base: () => { const v = at(-.1, plate.mesh.position.y + .1); v.y += 6; v.x = Math.max(v.x, 198); return v; }, box: () => { const v = at(-.2, box.group.position.y, 3.2); v.y += 26; v.x = Math.max(v.x, 188); return v; } };
    wide.forEach(([n, t, f], i) => { const v = (narrow && thin[n] || f)(); if (narrow) { const a = .415 + i * .031, b = a + .031; v.a = smooth(a, a + .008, p) * (1 - (i < 5 ? smooth(b - .006, b + .002, p) : smooth(.598, .612, p))); } else v.a = smooth(t, t + .022, p) * (1 - smooth(.590, .612, p)); out[n] = v; }); { const d = 96 - (out.box.y - out.base.y); if (!narrow && d > 0) { out.base.y -= d / 2; out.box.y += d / 2; } }
    NAMES.forEach((n, i) => { const D = DIMS[n], v = at(...D.at); v.x += D.off[0]; v.y += D.off[1]; v.a = smooth(.35, 1, [S.d0, S.d1, S.d2, S.d3][i] || 0); out[n] = v; }); return out;
  }
  const tmp4 = new THREE.Matrix4(), mix3 = (v, a, b, t) => v.set(lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t));
  return Object.assign(act, {
    dbg: { L, col, fil, foil, plate, box, wall, st, cam, rig, leads, S, APART, C },
    resize(w, h, d) { W = w; H = h; dpr = d * (d > 1.25 ? .88 : 1); asp = w / h; ms?.dispose(); // 高解析螢幕少算兩成三的像素再放大：畫面本來就柔，看不出來，換來一幀省兩毫秒
      ms = new THREE.WebGLRenderTarget(Math.round(w * dpr), Math.round(h * dpr), { samples: 4, type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); D0 = poseHandoff(cam, st.mesh, w, h); shots(); },
    update(s) {
      exchange(s);
      story(s); const p = s.p, a = S.open * (1 - S.join), up = 1 - S.open, m = (x, y) => smooth(x, y, p);
      // 零件：從石頭底下的黑暗裡依序浮現，落到各自的位置
      const rise = (x, y, from) => ({ v: m(x, y), dy: from * (1 - m(x - .05, y)) }), rF = rise(.15, .23, 2.2), rC = rise(.19, .29, 3.2), rP = rise(.25, .35, 5), rB = rise(.31, .41, 7);
      const land = s.press * -.05; rig.rotation.y = S.turn; st.mesh.position.set(0, seatY + APART.stone * a + land + S.hide * .55, 0); st.mesh.rotation.set(0, S.hide * (swap < .5 ? -.22 : .22), TILT * S.join);
      foil.mesh.position.y = TALL + APART.foil * a + rF.dy * up; foil.u.press.value = 1 - a * S.open; foil.u.vis.value = rF.v; col.mesh.position.y = APART.col * a + rC.dy * up; col.mesh.rotation.y = -S.turn; col.u.spin.value = S.turn; col.u.vis.value = rC.v; col.u.cut.value = S.cut * Math.PI / 2;
      fil.mesh.position.set(0, 3.35 + APART.fil * a + rC.dy * up, 0); fil.mesh.rotation.z = -.018; fil.u.vis.value = rC.v; plate.mesh.position.y = APART.plate * a + rP.dy * up; plate.u.vis.value = rP.v; box.group.position.y = -1.2 - BOX.h + APART.box * a + rB.dy * up; box.u.y0.value = box.group.position.y; box.u.vis.value = rB.v;
      const y0 = fil.mesh.position.y - col.mesh.position.y; col.u.fA.value.set(-.034, y0 - 1.85, 0); col.u.fB.value.set(.034, y0 + 1.85, 0);
      leads.u.span.value[0].set(box.group.position.y + .75, foil.mesh.position.y); leads.u.span.value[1].set(box.group.position.y + .75, fil.mesh.position.y - 2.3); leads.u.vis.value = Math.min(rC.v, rB.v * .5 + .5); for (const [o, v] of [[foil.mesh, rF.v], [col.mesh, rC.v], [fil.mesh, rC.v], [plate.mesh, rP.v], [box.group, rB.v], [leads.mesh, rC.v]]) o.visible = v > .002;
      // 光
      const lamp = S.lamp, glow = lamp * S.lit, deep = 1 - m(.95, .994); L.haze.value.set(...HANDOFF.bg).multiplyScalar(deep); L.lamp.value = lamp; L.body.value.set(col.mesh.position.y + .3, col.mesh.position.y + 7.3, .62, lerp(.25, 1, S.join)); plate.u.flow.value = S.lit * 1.1; plate.u.sit.value = S.join;
      const day = lerp(1, 1.5, S.open) * lerp(1, .8, S.lit) * lerp(.12, 1, deep); mix3(L.keyColor.value, [0, 0, 0], look.keyColor, day); mix3(L.sky.value, look.sky, [look.sky[0] + .10 * glow, look.sky[1] + .046 * glow, look.sky[2] + .010 * glow], 1); mix3(L.ground.value, look.ground, [look.ground[0] + .22 * glow, look.ground[1] + .092 * glow, look.ground[2] + .016 * glow], 1);
      const lit = 1 - S.hide * .985; st.set({ keyColor: kc.copy(L.keyColor.value).multiplyScalar(lit), sky: ks.copy(L.sky.value).multiplyScalar(lit), ground: kg.copy(L.ground.value).multiplyScalar(lit), wet: lerp(look.wet, .12, S.open), lamp: lamp * lerp(.4, 5.2, S.join) * (1 - S.hide), lampPos: [0, st.mesh.position.y - lerp(4.5, 3.1, S.join), 0], lampColor: WARM });
      wall.u.stC.value.copy(st.mesh.position); wall.u.spread.value = S.lit * 1.15; wall.u.amb.value = S.open * lerp(1, .45, S.lit); wall.u.gain.value = lerp(lerp(1, .59, S.lit), 1.45, S.near); veil.u.k.value = glow * (1 - .45 * S.cut); veil.u.base.value = col.mesh.position.y; veil.mesh.visible = veil.u.k.value > .002; act.bloom = lerp(lerp(.5, .30, S.open), .13, S.lit * (1 - S.near)); act.vig = lerp(.25, .35, S.open); box.u.smoke.value = lerp(.10, .62, S.join); box.u.leak.value = lerp(1, .8, S.join); box.u.dim.value = lerp(1, .30, S.near) * (1 - m(.93, .985)); box.u.ceil.value = S.join; [S.d0, S.d1, S.d2, S.d3] = [m(.795, .835), m(.812, .845), m(.826, .858), m(.838, .87)].map(v => v * (1 - m(.893, .915))); dims.u.grow.value.set(S.d0, S.d1, S.d2, S.d3); dims.mesh.visible = S.d0 > .002; dims.u.res.value.set(W * dpr, H * dpr); dims.u.px.value = Math.max(1, 1.15 * dpr); camera(p);
    },
    render(r, out) {
      if (S.p >= .9995) { r.setRenderTarget(out); r.clear(); return; } // 已經全黑
      scene.updateMatrixWorld(); if (S.p > .14) shadow.render(r, tmp.set(0, lerp(2.4, 3, S.join), 0), 15); else L.shOn.value = 0; wall.u.iVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
      r.setRenderTarget(ms); r.clear(); r.render(scene, cam); copy.u.a.value = ms.texture; copy.render(r, out);
    },
    anchors,
    hit(x, y) { // 把視線轉進石頭的座標，跟橢球相交
      const m = tmp4.copy(st.mesh.matrixWorld).invert(), o = tmp.copy(cam.position).applyMatrix4(m), d = T.set(x / W * 2 - 1, 1 - y / H * 2, .5).applyMatrix4(cam.projectionMatrixInverse).applyMatrix4(cam.matrixWorld).applyMatrix4(m).sub(o), h = st.half; o.set(o.x / h.x, o.y / h.y, o.z / h.z).divideScalar(1.06); d.set(d.x / h.x, d.y / h.y, d.z / h.z).divideScalar(1.06); const A = d.dot(d), B = o.dot(d), C2 = o.dot(o) - 1; return B * B - A * C2 >= 0 && B < 0; },
    dispose() { ms?.dispose(); shadow.dispose(); copy.dispose(); for (const o of [st, col, fil, foil, plate, box, wall, leads, dims, veil]) o.dispose(); },
  });
}
