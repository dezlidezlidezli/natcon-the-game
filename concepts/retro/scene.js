// Natcon hub sample scene, built on the retro engine (engine/*.js).
import * as THREE from '../node_modules/three/build/three.module.js';
import { PAL, INK, hex } from './engine/palette.js';
import { G, T, textWidth, drawText } from './engine/font.js';
import { worldTex, decalTex, px, rect, rnd, pick, boxWorldUV, planeWorldUV, TEXELS_PER_M } from './engine/textures.js';
import { step, flat } from './engine/materials.js';
import { LowResPipeline } from './engine/pipeline.js';

THREE.ColorManagement.enabled = false; // palette colours are used exactly as authored

const glCanvas = document.getElementById('gl');
const tagCanvas = document.getElementById('tags');
const hudCanvas = document.getElementById('hud');
const pipe = new LowResPipeline({ canvas: glCanvas, overlays: [tagCanvas], targetWidth: 260 });

// ======================= textures (palette-only, flat fills, 1-px lines) =======================
const grassTex = worldTex(32, 32, (g) => {
  rect(g, 0, 0, 32, 32, PAL.grass[2]);
  for (let i = 0; i < 9; i++) { const x = rnd() * 30 | 0, y = rnd() * 30 | 0; rect(g, x, y, 3, 2, PAL.grass[1]); }
  for (let i = 0; i < 16; i++) { const x = rnd() * 31 | 0, y = rnd() * 30 | 0; px(g, x, y, PAL.grass[3]); px(g, x, y + 1, PAL.grass[1]); }
  for (let i = 0; i < 5; i++) { const x = rnd() * 31 | 0, y = rnd() * 31 | 0; px(g, x, y, PAL.grass[0]); }
});
const pathTex = worldTex(16, 16, (g) => {
  rect(g, 0, 0, 16, 16, PAL.path[2]);
  rect(g, 0, 7, 16, 1, PAL.path[0]); rect(g, 0, 15, 16, 1, PAL.path[0]);
  rect(g, 7, 0, 1, 7, PAL.path[0]); rect(g, 15, 0, 1, 7, PAL.path[0]); rect(g, 3, 8, 1, 7, PAL.path[0]); rect(g, 11, 8, 1, 7, PAL.path[0]);
  for (const [x, y] of [[0, 0], [8, 0], [4, 8], [12, 8]]) { rect(g, x, y, 3, 1, PAL.path[3]); px(g, x, y + 1, PAL.path[3]); }
  px(g, 5, 4, PAL.path[1]); px(g, 13, 3, PAL.path[1]); px(g, 9, 12, PAL.path[1]);
});
const concreteTex = worldTex(16, 16, (g) => {
  rect(g, 0, 0, 16, 16, PAL.concrete[2]); rect(g, 0, 15, 16, 1, PAL.concrete[0]); rect(g, 15, 0, 1, 16, PAL.concrete[1]);
  px(g, 3, 4, PAL.concrete[3]); px(g, 10, 9, PAL.concrete[1]);
});
const brickTex = worldTex(16, 12, (g) => {
  rect(g, 0, 0, 16, 12, PAL.mortar);
  for (let row = 0; row < 4; row++) {
    const off = row % 2 ? 2 : 0;
    for (let b = -1; b < 4; b++) { const x0 = b * 4 + off; const c = pick([PAL.brick[1], PAL.brick[2], PAL.brick[2], PAL.brick[1], PAL.brick[3]]);
      for (let x = 0; x < 3; x++) { const xx = x0 + x; if (xx >= 0 && xx < 16) rect(g, xx, row * 3, 1, 2, c); } }
  }
});
const roofTex = worldTex(16, 16, (g) => { rect(g, 0, 0, 16, 16, PAL.roof[1]); for (let x = 0; x < 16; x += 4) { rect(g, x, 0, 1, 16, PAL.roof[0]); rect(g, x + 1, 0, 1, 16, PAL.roof[2]); } });
const barkTex = worldTex(8, 16, (g) => { rect(g, 0, 0, 8, 16, PAL.bark[2]); rect(g, 2, 0, 1, 16, PAL.bark[1]); rect(g, 6, 3, 1, 9, PAL.bark[1]); px(g, 4, 6, PAL.bark[0]); px(g, 1, 12, PAL.bark[0]); rect(g, 4, 0, 1, 4, PAL.bark[3]); });
barkTex.repeat.set(1, 2);
const leafTex = worldTex(16, 16, (g) => { rect(g, 0, 0, 16, 16, PAL.leaf[2]); for (let i = 0; i < 7; i++) rect(g, rnd() * 15 | 0, rnd() * 15 | 0, 2, 2, PAL.leaf[1]); for (let i = 0; i < 7; i++) rect(g, rnd() * 15 | 0, rnd() * 16 | 0, 2, 1, PAL.leaf[3]); });
const leafDarkTex = worldTex(16, 16, (g) => { rect(g, 0, 0, 16, 16, PAL.leafDark[1]); for (let i = 0; i < 7; i++) rect(g, rnd() * 15 | 0, rnd() * 15 | 0, 2, 2, PAL.leafDark[0]); for (let i = 0; i < 5; i++) rect(g, rnd() * 15 | 0, rnd() * 16 | 0, 2, 1, PAL.leafDark[2]); });
// water: the one deliberate coarse 2x2 dither pattern, in the darkest value band
const waterTex = worldTex(16, 16, (g) => {
  rect(g, 0, 0, 16, 16, PAL.water[1]);
  for (const [x, y, w] of [[1, 2, 4], [9, 4, 3], [4, 8, 5], [12, 11, 3], [0, 14, 3]]) { rect(g, x, y, w, 1, PAL.water[2]); rect(g, x + 1, y + 1, w - 1, 1, PAL.water[0]); }
  px(g, 13, 1, PAL.water[3]); px(g, 6, 12, PAL.water[3]);
});
const mudTex = worldTex(16, 16, (g) => { rect(g, 0, 0, 16, 16, PAL.mud[1]); for (let i = 0; i < 6; i++) px(g, rnd() * 16 | 0, rnd() * 16 | 0, PAL.mud[0]); px(g, 4, 9, PAL.mud[2]); });
const woodTex = worldTex(16, 8, (g) => { rect(g, 0, 0, 16, 8, PAL.wood[2]); rect(g, 0, 3, 16, 1, PAL.wood[1]); rect(g, 0, 7, 16, 1, PAL.wood[1]); rect(g, 3, 1, 4, 1, PAL.wood[3]); rect(g, 10, 5, 3, 1, PAL.wood[3]); });
const corkTex = decalTex(32, 24, (g) => {
  rect(g, 0, 0, 32, 24, PAL.wood[2]);
  const fly = [[PAL.flyer[0], 1, 1, 9, 11], [PAL.flyer[5], 11, 2, 8, 10], [PAL.flyer[1], 20, 1, 10, 8], [PAL.flyer[2], 2, 13, 8, 10], [PAL.flyer[3], 11, 13, 9, 9], [PAL.flyer[4], 21, 10, 9, 12]];
  for (const [c, x, y, w, h] of fly) { rect(g, x, y, w, h, c); for (let ly = y + 2; ly < y + h - 1; ly += 3) rect(g, x + 1, ly, w - 3, 1, INK); px(g, x + (w >> 1), y, PAL.metal[2]); }
});
const signTex = decalTex(64, 11, (g, w, h) => {
  rect(g, 0, 0, w, h, PAL.wood[0]); rect(g, 0, 0, w, 1, PAL.wood[1]); rect(g, 0, h - 1, w, 1, INK);
  drawText(g, 'AUDITORIUM', (w - textWidth('AUDITORIUM')) >> 1, 2, PAL.marker[2]);
});

// pixel faces (8x8, flat)
function faceTex(o) {
  return decalTex(8, 8, (g) => {
    rect(g, 0, 0, 8, 8, o.skin); rect(g, 0, 0, 8, o.fringe ?? 2, o.hair);
    if (o.glasses) { rect(g, 1, 3, 6, 2, INK); px(g, 2, 3, PAL.glass[2]); px(g, 5, 3, PAL.glass[2]); }
    else { px(g, 2, 3, PAL.paper); px(g, 5, 3, PAL.paper); px(g, 2, 4, INK); px(g, 5, 4, INK); }
    if (o.angry) { px(g, 1, 2, o.hair); px(g, 2, 2, o.hair); px(g, 5, 2, o.hair); px(g, 6, 2, o.hair); }
    if (o.mouth === 'shout') { rect(g, 3, 5, 2, 2, '#5a1418'); px(g, 3, 5, PAL.paper); }
    else if (o.mouth === 'smile') { px(g, 2, 5, '#5a1418'); rect(g, 3, 6, 2, 1, '#5a1418'); px(g, 5, 5, '#5a1418'); }
    else rect(g, 3, 6, 2, 1, '#5a1418');
    if (o.beard) { rect(g, 1, 6, 6, 2, o.hair); rect(g, 0, 5, 1, 2, o.hair); rect(g, 7, 5, 1, 2, o.hair); rect(g, 3, 6, 2, 1, '#5a1418'); }
  });
}
const sideTex = (o) => decalTex(8, 8, (g) => { rect(g, 0, 0, 8, 8, o.skin); rect(g, 0, 0, 8, 3, o.hair); rect(g, 0, 0, 4, 5, o.hair); if (o.long) rect(g, 0, 0, 3, 8, o.hair); });
const backTex = (o) => decalTex(8, 8, (g) => { rect(g, 0, 0, 8, o.long ? 8 : 6, o.hair); if (!o.long) rect(g, 0, 6, 8, 2, o.skin); });
function shirtFront(base, dark, motif) {
  return decalTex(24, 24, (g) => {
    rect(g, 0, 0, 24, 24, base); rect(g, 9, 0, 6, 2, dark); rect(g, 10, 2, 4, 1, dark);
    if (motif === 'unity') { // wide pale chest band carrying the big lettering
      rect(g, 0, 6, 24, 13, PAL.unity[2]);
      drawText(g, 'UNITY', (24 - textWidth('UNITY', T)) >> 1, 7, PAL.unity[0], { font: T });
      drawText(g, "'26", (24 - textWidth("'26", T)) >> 1, 13, PAL.unity[0], { font: T });
    }
    if (motif === 'left') { // cream shirt, button placket, red pocket square with small lettering
      rect(g, 11, 3, 1, 21, dark); for (let y = 5; y < 24; y += 5) px(g, 12, y, dark);
      rect(g, 14, 6, 8, 8, PAL.left[2]); drawText(g, 'SL', 15, 8, PAL.left[1], { font: { S: T.S, L: T.L, ' ': T[' '] } });
    }
    if (motif === 'press') { rect(g, 3, 7, 8, 9, PAL.paper); rect(g, 3, 7, 8, 2, PAL.flyer[0]); rect(g, 4, 11, 6, 1, INK); rect(g, 4, 13, 4, 1, INK); rect(g, 6, 0, 1, 7, PAL.paper); }
  });
}

// ======================= scene =======================
const scene = new THREE.Scene();
scene.background = new THREE.Color(hex(PAL.sky));
scene.fog = new THREE.Fog(hex(PAL.sky), 42, 95);
// three.js lights are physical (Lambert divides by PI); these give bands of about .74 / .84 / .95 / 1.02 x albedo
scene.add(new THREE.AmbientLight(0xffffff, .68 * Math.PI));
const sun = new THREE.DirectionalLight(0xffffff, .34 * Math.PI); sun.position.set(-6, 12, 8); scene.add(sun);

const C = (c) => step({ color: hex(c) });
const M = (map) => step({ map });
function box(w, h, d, m, x = 0, y = 0, z = 0, parent = scene) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mats = Array.isArray(m) ? m : [m];
  if (mats.some((mm) => mm.map && mm.map.wrapS === THREE.RepeatWrapping)) boxWorldUV(geo, w, h, d);
  const b = new THREE.Mesh(geo, m); b.position.set(x, y, z); parent.add(b); return b;
}
function ground(geo, mat, y, id, prio) { const m = new THREE.Mesh(geo, mat); m.rotation.x = -Math.PI / 2; m.position.y = y; scene.add(m); if (id) LowResPipeline.mark(m, id, prio); return m; }

// grass
ground(planeWorldUV(new THREE.PlaneGeometry(140, 140), 140, 140), M(grassTex), 0).position.z = -10;

// flat blob shadows (one shade per surface)
const shadowTex = decalTex(16, 16, (g) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { const dx = (x - 7.5) / 7.5, dy = (y - 7.5) / 7.5; if (dx * dx + dy * dy < 1) px(g, x, y, INK); } });
const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: .28, depthWrite: false });
function blob(x, z, rx, rz = rx, parent = scene) { const p = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2), shadowMat); p.rotation.x = -Math.PI / 2; p.position.set(x, .035, z); p.userData.noMask = true; parent.add(p); return p; }

// ---------- AUDITORIUM ----------
const bld = new THREE.Group(); bld.position.set(0, 0, -9); scene.add(bld);
const brick = M(brickTex), roof = M(roofTex), conc = M(concreteTex);
const BW = 18, BH = 5.6, BD = 9;
box(BW, BH, BD, [brick, brick, roof, brick, brick, brick], 0, BH / 2, 0, bld);
box(BW + .4, .7, BD + .4, conc, 0, BH + .1, 0, bld);
box(BW + .2, .12, BD + .2, roof, 0, BH + .5, 0, bld);
box(9, 2.2, 6, [brick, brick, roof, brick, brick, brick], -2, BH + 1.5, -1, bld);
box(9.3, .35, 6.3, conc, -2, BH + 2.7, -1, bld);
box(2, .9, 1.4, C(PAL.metal[2]), 5.5, BH + .9, -2, bld);
const glass = C(PAL.glass[1]), frameM = C(PAL.concrete[3]);
for (const sx of [-1, 1]) {
  const cx = sx * 5.6;
  box(5.4, 1.5, .2, frameM, cx, 3.5, BD / 2 + .02, bld);
  box(5.1, 1.2, .25, glass, cx, 3.5, BD / 2 + .03, bld);
  for (let i = -2; i <= 2; i++) box(.14, 1.2, .3, frameM, cx + i * 1.05, 3.5, BD / 2 + .04, bld);
  box(5.6, .18, .45, conc, cx, 2.68, BD / 2 + .12, bld);
}
box(.8, 4.2, .8, brick, -2.4, 2.1, BD / 2 + .3, bld); box(.8, 4.2, .8, brick, 2.4, 2.1, BD / 2 + .3, bld);
box(6.4, .35, 2.2, conc, 0, 4.3, BD / 2 + .9, bld);
box(3.6, 3.0, .15, frameM, 0, 1.5, BD / 2 + .03, bld);
const doorGlass = C(PAL.glass[2]);
box(1.6, 2.75, .2, doorGlass, -.85, 1.4, BD / 2 + .06, bld); box(1.6, 2.75, .2, doorGlass, .85, 1.4, BD / 2 + .06, bld);
const glow = flat({ color: hex(PAL.marker[2]) });
box(1.3, .2, .22, glow, -.85, 2.4, BD / 2 + .07, bld); box(1.3, .2, .22, glow, .85, 2.4, BD / 2 + .07, bld);
const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 6.4 * 11 / 64), flat({ map: signTex })); sign.position.set(0, 4.32, BD / 2 + 2.02); bld.add(sign);
const apron = ground(planeWorldUV(new THREE.PlaneGeometry(7, 3), 7, 3), conc, .02, 103, .12); apron.position.set(0, .02, -9 + BD / 2 + 1.5);
box(4.4, .14, .6, conc, 0, .07, BD / 2 + .4, bld);
// side wings in the background
const wing = new THREE.Group(); wing.position.set(13, 0, -15); scene.add(wing);
box(10, 8, 8, [brick, brick, roof, brick, brick, brick], 0, 4, 0, wing); box(10.4, .6, 8.4, conc, 0, 8.1, 0, wing);
for (let r = 0; r < 3; r++) box(8.6, .9, .2, glass, 0, 2 + r * 2.3, 4.02, wing);
const wing2 = new THREE.Group(); wing2.position.set(-14, 0, -14); scene.add(wing2);
box(9, 4, 7, [brick, brick, roof, brick, brick, brick], 0, 2, 0, wing2); box(9.4, .5, 7.4, conc, 0, 4.1, 0, wing2); box(7, .9, .2, glass, 0, 2.6, 3.52, wing2);

// ---------- footpaths (metre UVs) ----------
function strip(points, width, mat, y, id, prio) {
  const pos = [], uv = [], idx = []; let v = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i], q = points[Math.min(i + 1, points.length - 1)], o = points[Math.max(i - 1, 0)];
    const dx = q.x - o.x, dz = q.z - o.z, L = Math.hypot(dx, dz) || 1, nx = -dz / L, nz = dx / L;
    if (i > 0) v += Math.hypot(p.x - points[i - 1].x, p.z - points[i - 1].z);
    pos.push(p.x + nx * width / 2, y, p.z + nz * width / 2, p.x - nx * width / 2, y, p.z - nz * width / 2); uv.push(0, v, width, v);
    if (i < points.length - 1) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); scene.add(m); LowResPipeline.mark(m, id, prio); return m;
}
const pathM = M(pathTex);
const V = (x, z) => new THREE.Vector3(x, 0, z);
strip(new THREE.CatmullRomCurve3([V(0, -1.6), V(.2, 2), V(-.6, 6), V(-1.8, 10), V(-2.4, 16)]).getPoints(28), 2.4, pathM, .02, 100, .1);
strip(new THREE.CatmullRomCurve3([V(.1, 4.2), V(1.6, 6.2), V(2.0, 7.6)]).getPoints(12), 1.8, pathM, .021, 100, .1);
strip([V(-14, -2.9), V(14, -2.9)], 1.6, pathM, .019, 100, .1);

// ---------- lake + footbridge ----------
const lakePts = [[1, 9.6], [2.8, 8.2], [5.3, 7.8], [7.8, 8.6], [9.8, 10.6], [9.8, 18.6], [.8, 18.6], [0, 13.6], [.2, 11.1]];
const shapeOf = (pts, k, cx, cz) => { const s = new THREE.Shape(); pts.forEach(([x, z], i) => { const X = cx + (x - cx) * k, Z = cz + (z - cz) * k; i ? s.lineTo(X, -Z) : s.moveTo(X, -Z); }); return s; };
ground(new THREE.ShapeGeometry(shapeOf(lakePts, 1.12, 4.8, 12.6)), M(mudTex), .025, 102, .2);
ground(new THREE.ShapeGeometry(shapeOf(lakePts, 1, 0, 0)), M(waterTex), .05, 101, .3);
const reedM = C(PAL.leaf[1]);
for (let i = 0; i < 22; i++) { const [x, z] = pick(lakePts); const r = box(.1, .5 + rnd() * .5, .1, reedM, x + (rnd() - .5) * 1.2, .3, z + (rnd() - .5) * 1.2); r.rotation.z = (rnd() - .5) * .4; }
const deck = new THREE.Group(); deck.position.set(2.0, 0, 7.4); deck.rotation.y = -0.35; scene.add(deck);
const plank = M(woodTex), railM = C(PAL.wood[1]);
box(1.7, .22, 12, plank, 0, .35, 6, deck);
for (let i = 0; i < 12; i++) box(1.75, .06, .12, C(PAL.wood[0]), 0, .47, i + .5, deck);
for (const sx of [-1, 1]) { box(.12, .12, 12, railM, sx * .8, 1.25, 6, deck); for (let i = 0; i <= 12; i += 2) box(.16, 1.1, .16, railM, sx * .8, .8, i, deck); }
LowResPipeline.mark(deck, 12, .7);

// ---------- gum trees ----------
const bark = M(barkTex), leaf = M(leafTex), leafDark = M(leafDarkTex);
const trees = [];
function gum(x, z, s = 1, dark = false, id = 0) {
  const t = new THREE.Group(); t.position.set(x, 0, z); t.scale.setScalar(s); scene.add(t);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.18, .32, 4.2, 5), bark); trunk.position.y = 2.1; trunk.rotation.z = (rnd() - .5) * .15; t.add(trunk);
  const crown = new THREE.Group(); crown.position.y = 3.8; t.add(crown);
  for (let i = 0; i < 2; i++) { const br = new THREE.Mesh(new THREE.CylinderGeometry(.07, .13, 2, 4), bark); const a = (i ? 1 : -1) * (.55 + rnd() * .3); br.position.set(Math.sin(a) * .6, .6, 0); br.rotation.z = -a; crown.add(br); }
  const n = 5 + (rnd() * 3 | 0);
  for (let i = 0; i < n; i++) {
    const geo = new THREE.IcosahedronGeometry(.8 + rnd() * .7, 0); geo.computeVertexNormals();
    const c = new THREE.Mesh(geo, dark ? leafDark : (rnd() < .3 ? leafDark : leaf));
    const a = rnd() * Math.PI * 2, d = rnd() * 1.5;
    c.position.set(Math.cos(a) * d, 1 + rnd() * 1.6, Math.sin(a) * d * .8); c.scale.y = .62; c.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); crown.add(c);
  }
  if (id) LowResPipeline.mark(t, id, .6);
  if (!dark) blob(x, z, 2.2 * s, 1.8 * s);
  trees.push({ crown, ph: rnd() * 6 });
  return t;
}
gum(-5.0, -2.6, 1.15, false, 20); gum(6.1, -.6, 1.05, false, 21); gum(-5.3, 12.8, 1.15, false, 22);
for (let i = 0; i < 34; i++) gum(-26 + i * 1.6 + (rnd() - .5) * 1.2, -20 - rnd() * 5, .9 + rnd() * .6, true);
for (let i = 0; i < 10; i++) { gum(-10.5 - rnd() * 5, -6 + i * 2.6, .9 + rnd() * .5, true); gum(10.5 + rnd() * 5, -8 + i * 2.4, .9 + rnd() * .5, true); }
for (let i = 0; i < 10; i++) { const x = (i < 5 ? -8.2 + i * 1.1 : 3.8 + (i - 5) * 1.1); const geo = new THREE.IcosahedronGeometry(.55, 0); geo.computeVertexNormals(); const b = new THREE.Mesh(geo, leaf); b.scale.y = .7; b.position.set(x, .35, -4.1 + (rnd() - .5) * .3); scene.add(b); }

// ---------- bench ----------
const bench = new THREE.Group(); bench.position.set(-3.5, 0, 4.3); bench.rotation.y = Math.PI / 2 - .3; scene.add(bench);
for (let i = 0; i < 3; i++) box(2.2, .08, .18, plank, 0, .62, -.2 + i * .2, bench);
for (let i = 0; i < 2; i++) box(2.2, .18, .06, plank, 0, .95 + i * .24, -.36, bench);
for (const sx of [-.9, .9]) { box(.1, .62, .5, C(PAL.metal[0]), sx, .31, 0, bench); box(.1, .7, .08, C(PAL.metal[0]), sx, .95, -.38, bench); }
LowResPipeline.mark(bench, 10, .7); blob(-3.5, 4.3, 1.2, .8);

// ---------- noticeboard ----------
const nb = new THREE.Group(); nb.position.set(3.5, 0, 4.4); nb.rotation.y = -.38; scene.add(nb);
const postM = C(PAL.wood[1]);
box(.16, 2.6, .16, postM, -1.05, 1.3, 0, nb); box(.16, 2.6, .16, postM, 1.05, 1.3, 0, nb);
box(2.3, 1.5, .12, C(PAL.wood[0]), 0, 1.65, 0, nb);
const cork = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.3), step({ map: corkTex })); cork.position.set(0, 1.62, .065); nb.add(cork);
box(2.6, .12, .5, C(PAL.wood[1]), 0, 2.62, .05, nb).rotation.x = -.25;
LowResPipeline.mark(nb, 11, .7); blob(3.5, 4.4, 1.3, .7);
const stray = new THREE.Mesh(new THREE.PlaneGeometry(.35, .45), C(PAL.flyer[1])); stray.rotation.set(-Math.PI / 2, 0, .6); stray.position.set(2.4, .04, 5.6); scene.add(stray);

// ======================= characters =======================
const chars = [];
let nextId = 1;
function person(o) {
  const g = new THREE.Group(); g.position.set(o.x, 0, o.z); g.rotation.y = o.ry || 0; g.scale.setScalar(1.15); scene.add(g);
  const body = new THREE.Group(); g.add(body);
  const skin = C(o.skin), pants = C(o.pants), shoe = C(INK);
  box(.26, .72, .28, pants, -.15, .44, 0, body); box(.26, .72, .28, pants, .15, .44, 0, body);
  box(.3, .12, .38, shoe, -.15, .06, .04, body); box(.3, .12, .38, shoe, .15, .06, .04, body);
  const shirt = C(o.shirt);
  const front = o.motif ? step({ map: shirtFront(o.shirt, o.dark, o.motif) }) : shirt;
  box(.72, .72, .4, [shirt, shirt, shirt, shirt, front, shirt], 0, 1.16, 0, body);
  const arm = (sx) => { const p = new THREE.Group(); p.position.set(sx * .46, 1.46, 0); body.add(p); box(.22, .36, .24, shirt, 0, -.16, 0, p); box(.19, .36, .21, skin, 0, -.5, 0, p); return p; };
  const aL = arm(-1), aR = arm(1);
  box(.24, .1, .24, skin, 0, 1.55, 0, body);
  const head = new THREE.Group(); head.position.y = 1.9; body.add(head);
  const hairM = C(o.face.hair);
  box(.66, .62, .6, [step({ map: sideTex(o.face) }), step({ map: sideTex(o.face) }), hairM, skin, step({ map: faceTex(o.face) }), step({ map: backTex(o.face) })], 0, 0, 0, head);
  box(.7, .14, .64, hairM, 0, .34, -.02, head);
  if (o.face.long) box(.7, .56, .12, hairM, 0, -.08, -.29, head);
  const anchor = new THREE.Object3D(); anchor.position.y = 2.55; g.add(anchor);
  blob(0, 0, .55, .45, g);
  const c = { g, body, aL, aR, head, anchor, ph: o.ph || 0, kind: o.kind, id: nextId++, tag: o.tag };
  LowResPipeline.mark(g, c.id, 1);
  chars.push(c); return c;
}

// player: bright orange tee, cyan lanyard, stack of papers, cyan ring underfoot
const player = person({ x: .45, z: 3.9, ry: -.3, kind: 'player', shirt: PAL.player[1], dark: PAL.player[0], pants: PAL.pants[1], skin: PAL.skin[1],
  face: { skin: PAL.skin[1], hair: PAL.hair[1], mouth: 'smile', fringe: 2 } });
{ const b = player.body, ly = C(PAL.you[1]);
  box(.07, .44, .05, ly, -.13, 1.33, .21, b).rotation.z = -.35; box(.07, .44, .05, ly, .13, 1.33, .21, b).rotation.z = .35;
  box(.22, .28, .05, C(PAL.paper), 0, 1.05, .22, b); box(.22, .08, .06, ly, 0, 1.16, .225, b);
  player.aL.rotation.x = -1.0; player.aR.rotation.x = -1.0;
  const papers = new THREE.Group(); papers.position.set(0, .98, .45); b.add(papers);
  for (let i = 0; i < 4; i++) box(.5, .06, .38, C(i % 2 ? PAL.paper : PAL.concrete[3]), (rnd() - .5) * .05, i * .065, 0, papers).rotation.y = (rnd() - .5) * .25;
  box(.5, .06, .38, C(PAL.flyer[1]), .03, .27, 0, papers).rotation.y = .2;
}
const youRingTex = decalTex(24, 24, (g) => { for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) { const d = Math.hypot(x - 11.5, y - 11.5); if (d > 9 && d < 11.6) px(g, x, y, d < 10.3 ? PAL.you[2] : PAL.you[1]); } });
const youRing = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: youRingTex, alphaTest: .5, fog: false }));
youRing.rotation.x = -Math.PI / 2; youRing.position.y = .045; youRing.userData.noMask = true; scene.add(youRing);

// Student Unity: saturated navy tee, wide pale chest band with UNITY '26
const unity = person({ x: -3.15, z: .4, ry: .95, kind: 'argue', ph: 0, shirt: PAL.unity[1], dark: PAL.unity[0], motif: 'unity', pants: PAL.pants[0], skin: PAL.skin[1],
  tag: { text: 'UNITY', bg: PAL.unity[1], fg: PAL.paper },
  face: { skin: PAL.skin[1], hair: PAL.hair[0], angry: true, mouth: 'shout', beard: true } });
// Student Left: cream shirt with a red pocket square
const left = person({ x: -1.95, z: -.35, ry: -.95, kind: 'argue', ph: 1.7, shirt: PAL.left[1], dark: PAL.left[0], motif: 'left', pants: PAL.pants[2], skin: PAL.skin[0],
  tag: { text: 'LEFT', bg: PAL.left[2], fg: PAL.paper },
  face: { skin: PAL.skin[0], hair: PAL.hair[2], angry: true, mouth: 'shout', long: true, fringe: 3 } });
left.swap = true;
// Socialist Alternative: charcoal top, big black-and-white check keffiyeh, placard and papers, by the noticeboard
const salt = person({ x: 2.35, z: 5.2, ry: -.45, kind: 'salt', ph: 2.6, shirt: PAL.salt[1], dark: PAL.salt[0], pants: PAL.pants[0], skin: PAL.skin[2],
  tag: { text: 'SALT', bg: INK, fg: PAL.paper },
  face: { skin: PAL.skin[2], hair: PAL.hair[0], mouth: 'smile', fringe: 2 } });
{ const kTex = decalTex(9, 9, (g) => { rect(g, 0, 0, 9, 9, PAL.paper); for (let i = 0; i < 9; i += 3) { rect(g, i, 0, 1, 9, INK); rect(g, 0, i, 9, 1, INK); } rect(g, 0, 8, 9, 1, INK); });
  const kM = step({ map: kTex });
  box(.9, .26, .52, kM, 0, 1.53, 0, salt.body);
  box(.42, .5, .08, kM, -.14, 1.22, .22, salt.body).rotation.z = .16;
  box(.34, .4, .08, kM, .18, 1.28, -.22, salt.body);
  for (let i = 0; i < 4; i++) box(.04, .1, .04, C(INK), -.28 + i * .08, .93, .25, salt.body);
  const plTex = decalTex(40, 24, (g) => { rect(g, 0, 0, 40, 24, PAL.paper); rect(g, 0, 0, 40, 3, PAL.flyer[0]); rect(g, 0, 21, 40, 3, PAL.flyer[0]);
    ['FREE', 'EDUCATION'].forEach((t, i) => drawText(g, t, (40 - textWidth(t, T)) >> 1, 6 + i * 7, INK, { font: T })); });
  salt.aR.rotation.x = -.35; salt.aR.rotation.z = .12;
  const pl = new THREE.Group(); pl.position.set(0, -.62, .05); salt.aR.add(pl);
  box(.07, 1.7, .07, C(PAL.wood[2]), 0, .7, 0, pl);
  const bm = C(PAL.concrete[3]); box(1.05, .63, .05, [bm, bm, bm, bm, step({ map: plTex }), bm], 0, 1.55, .05, pl);
  salt.aL.rotation.x = -.6;
  const bundle = new THREE.Group(); bundle.position.set(0, -.58, .14); salt.aL.add(bundle);
  for (let i = 0; i < 4; i++) box(.3, .07, .4, C(i === 3 ? PAL.flyer[0] : PAL.paper), 0, i * .07, 0, bundle);
}
// student media: purple jacket, press pass, cap, microphone and notepad
const media = person({ x: 2.55, z: .2, ry: -1.35, kind: 'rep', ph: .8, shirt: PAL.media[1], dark: PAL.media[0], motif: 'press', pants: PAL.pants[0], skin: PAL.skin[3],
  tag: { text: 'MEDIA', bg: PAL.media[1], fg: PAL.paper },
  face: { skin: PAL.skin[3], hair: PAL.hair[0], glasses: true, mouth: 'o' } });
{ const capM = C(PAL.media[0]); box(.72, .14, .68, capM, 0, .36, 0, media.head); box(.56, .06, .32, capM, 0, .3, .44, media.head);
  media.aR.rotation.x = -1.35; media.aR.rotation.z = .15;
  const mic = new THREE.Group(); mic.position.set(0, -.68, .04); media.aR.add(mic);
  box(.09, .09, .38, C(INK), 0, 0, .12, mic); box(.18, .18, .18, C(PAL.metal[1]), 0, 0, .36, mic); box(.18, .11, .05, C(PAL.flyer[0]), 0, 0, .2, mic);
  media.aL.rotation.x = -.8;
  box(.28, .36, .05, C(PAL.paper), 0, -.64, .14, media.aL).rotation.x = .6; box(.28, .07, .06, C(PAL.media[0]), 0, -.49, .2, media.aL).rotation.x = .6;
}

// ======================= entry marker (brightest thing on screen) =======================
const marker = new THREE.Group(); marker.position.set(0, 0, -3.3); scene.add(marker);
const ringTex = decalTex(32, 32, (g) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const d = Math.hypot(x - 15.5, y - 15.5); if (d > 11.5 && d < 15.5) px(g, x, y, d < 12.8 ? PAL.marker[3] : d < 14.2 ? PAL.marker[2] : PAL.marker[1]); else if (d < 9.5 && d > 8.2) px(g, x, y, PAL.marker[2]); } });
const ring = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), new THREE.MeshBasicMaterial({ map: ringTex, alphaTest: .5, fog: false }));
ring.rotation.x = -Math.PI / 2; ring.position.y = .06; ring.userData.noMask = true; marker.add(ring);
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.2, 2.6, 8, 1, true), new THREE.MeshBasicMaterial({ color: hex(PAL.marker[1]), transparent: true, opacity: .2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
beam.position.y = 1.3; marker.add(beam);
const gem = new THREE.Mesh(new THREE.OctahedronGeometry(.5, 0), flat({ color: hex(PAL.marker[2]) }));
const gemCore = new THREE.Mesh(new THREE.OctahedronGeometry(.5, 0), step({ color: hex(PAL.marker[1]), emissive: hex(PAL.marker[0]), emissiveIntensity: .6 }));
gem.position.y = 2.6; marker.add(gem); gem.add(gemCore); gemCore.scale.set(1.02, .98, 1.02); gemCore.visible = false; // single flat pixel shape reads best
LowResPipeline.mark(gem, 13, .8);
const doorAnchor = new THREE.Object3D(); doorAnchor.position.set(0, 0, 2.05); marker.add(doorAnchor); // floor label in front of the ring
const chev = [];
for (let i = 0; i < 3; i++) { const s = new THREE.Shape(); s.moveTo(-.4, 0); s.lineTo(0, -.34); s.lineTo(.4, 0); s.lineTo(.4, .16); s.lineTo(0, -.18); s.lineTo(-.4, .16); s.lineTo(-.4, 0);
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: hex(PAL.marker[2]), fog: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, .05, -.95 + i * .55); m.userData.noMask = true; scene.add(m); chev.push(m); }

// ======================= cameras =======================
const close = new URLSearchParams(location.search).get('cam') === 'close';
const camera = new THREE.PerspectiveCamera(close ? 50 : 44, 1, .5, 160);
if (close) { camera.position.set(.1, 9.5, 16.5); camera.lookAt(.1, .6, 2.3); }
else { camera.position.set(-.1, 17.5, 23); camera.lookAt(-.1, 0, 1.2); }

// ======================= name tags (game pixel grid) =======================
const tctx = tagCanvas.getContext('2d');
const v3 = new THREE.Vector3();
function project(obj) { obj.getWorldPosition(v3); v3.project(camera); if (Math.abs(v3.x) > 1.02 || Math.abs(v3.y) > 1.02) return [NaN, NaN]; return [Math.round((v3.x * .5 + .5) * pipe.W), Math.round((-v3.y * .5 + .5) * pipe.H)]; }
function panel(ctx, x, y, w, h, fill, hi, lo) {
  ctx.fillStyle = INK; ctx.fillRect(x + 1, y, w - 2, h); ctx.fillRect(x, y + 1, w, h - 2);
  ctx.fillStyle = fill; ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
  if (hi) { ctx.fillStyle = hi; ctx.fillRect(x + 2, y + 1, w - 4, 1); }
  if (lo) { ctx.fillStyle = lo; ctx.fillRect(x + 2, y + h - 2, w - 4, 1); }
}
function drawTags(t) {
  tctx.clearRect(0, 0, pipe.W, pipe.H);
  const items = [];
  for (const c of chars) if (c.tag) { const [x, y] = project(c.anchor); if (!isNaN(x)) items.push({ x, y, ...c.tag, argue: c.kind === 'argue', ph: c.ph }); }
  const [dx, dy] = project(doorAnchor);
  items.push({ x: dx, y: dy, text: 'AUDITORIUM · ENTER', bg: PAL.marker[2], fg: INK, door: true });
  const placed = [];
  items.sort((a, b) => b.y - a.y);
  for (const it of items) {
    const w = textWidth(it.text) + 6 + (it.argue ? 4 : 0), h = 11;
    let x = it.x - (w >> 1), y = it.door ? it.y - (h >> 1) : it.y - h - 2;
    x = Math.max(2, Math.min(pipe.W - w - 2, x));
    for (let k = 0; k < 6; k++) { const hit = placed.find((p) => x < p.x + p.w + 1 && x + w + 1 > p.x && y < p.y + p.h + 1 && y + h + 1 > p.y); if (!hit) break; y = hit.y - h - 2; }
    placed.push({ x, y, w, h });
    // stalk to the anchor
    if (!it.door) { tctx.fillStyle = INK; } const sx = Math.max(x + 2, Math.min(x + w - 3, it.x)); if (!it.door) tctx.fillRect(sx, y + h, 1, Math.max(1, it.y - (y + h)));
    panel(tctx, x, y, w, h, it.bg, null, null);
    drawText(tctx, it.text, x + 3, y + 2, it.fg);
    if (it.argue && Math.floor(t * 3 + it.ph) % 2 === 0) drawText(tctx, '!', x + w - 4, y + 2, it.fg === PAL.paper ? PAL.marker[2] : PAL.flyer[0]);
  }
  // "you" arrow above the player
  const [ax, ay] = project(player.anchor); const bob = Math.floor(t * 3) % 2;
  const arrow = ['#######', '.#####.', '..###..', '...#...'];
  for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) if (arrow[r][k] === '#') { tctx.fillStyle = INK; tctx.fillRect(ax - 3 + k, ay - 6 + r + bob - 1, 1, 1); }
  for (let r = 0; r < 3; r++) for (let k = 0; k < 7; k++) if (arrow[r][k] === '#' && k > r && k < 6 - r) { tctx.fillStyle = PAL.you[2]; tctx.fillRect(ax - 3 + k, ay - 6 + r + bob, 1, 1); }
}

// ======================= HUD (its own integer-scaled bitmap grid) =======================
const hud = hudCanvas.getContext('2d');
let HW = 195, HH = 422;
function resizeHud() {
  const dpr = window.devicePixelRatio || 1, devW = Math.round(innerWidth * dpr), devH = Math.round(innerHeight * dpr);
  const f = Math.max(1, Math.round(devW / 195)); HW = Math.ceil(devW / f); HH = Math.ceil(devH / f);
  hudCanvas.width = HW; hudCanvas.height = HH; hudCanvas.style.width = HW * f / dpr + 'px'; hudCanvas.style.height = HH * f / dpr + 'px';
}
function hcircle(cx, cy, r, c, th = 1) { hud.fillStyle = c; for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) { const d = Math.hypot(x, y); if (d <= r + .5 && d > r + .5 - th) hud.fillRect(cx + x, cy + y, 1, 1); } }
function hdisc(cx, cy, r, c) { hud.fillStyle = c; for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * .8) hud.fillRect(cx + x, cy + y, 1, 1); }
function drawHud(t) {
  hud.clearRect(0, 0, HW, HH);
  const chip = 'NATCON · MON 1:00pm', cw = textWidth(chip) + 14;
  panel(hud, 4, 8, cw, 13, '#2a2218', '#4a3d2c', null);
  hdisc(10, 14, 2, PAL.flyer[0]); if (Math.floor(t * 2) % 2 === 0) { hud.fillStyle = PAL.paper; hud.fillRect(9, 13, 1, 1); }
  drawText(hud, chip, 15, 11, PAL.paper);
  const n = 'Numbers 12', nw = textWidth(n) + 17;
  panel(hud, HW - nw - 4, 8, nw, 13, '#1e3a2a', '#33604a', null);
  const ix = HW - nw + 1, iy = 11; hud.fillStyle = PAL.leaf[3];
  [[1,0],[3,0],[1,1],[3,1],[5,1],[1,2],[2,2],[3,2],[4,2],[5,2],[0,3],[1,3],[2,3],[3,3],[4,3],[5,3],[1,4],[2,4],[3,4],[4,4],[5,4],[2,5],[3,5],[4,5],[2,6],[3,6],[4,6]].forEach(([a, b]) => hud.fillRect(ix + a, iy + b, 1, 1));
  drawText(hud, n, HW - nw + 9, 11, PAL.paper);
  const jx = 34, jy = HH - 38, R = 22;
  hdisc(jx, jy, R, 'rgba(23,18,14,.35)'); hcircle(jx, jy, R + 1, INK, 1); hcircle(jx, jy, R, PAL.paper, 2); hcircle(jx, jy, R - 2, INK, 1);
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const ax = jx + dx * (R - 7), ay = jy + dy * (R - 7); hud.fillStyle = PAL.paper;
    for (let k = 0; k < 3; k++) { const w = 3 - k; for (let j = -w + 1; j < w; j++) hud.fillRect(ax + (dy ? j : dx * k), ay + (dx ? j : dy * k), 1, 1); } }
  const kx = jx + Math.round(Math.sin(t * .9) * 3), ky = jy + Math.round(Math.cos(t * .7) * 2);
  hdisc(kx, ky, 9, INK); hdisc(kx, ky, 8, PAL.concrete[2]); hdisc(kx - 1, ky - 1, 6, PAL.path[3]);
  hud.fillStyle = '#ffffff'; hud.fillRect(kx - 4, ky - 4, 2, 1); hud.fillRect(kx - 4, ky - 3, 1, 1);
}

function resize() { pipe.resize(); resizeHud(); }
addEventListener('resize', resize); resize();
window.__pipe = pipe;

// ======================= animate =======================
const clock = new THREE.Clock(); let frames = 0;
function frame() {
  const t = clock.getElapsedTime();
  for (const c of chars) {
    const s = t * 2.4 + c.ph;
    c.body.position.y = Math.abs(Math.sin(s)) * .06;
    c.head.rotation.z = Math.sin(s * .5) * .05;
    if (c.kind === 'argue') {
      const A = c.swap ? c.aL : c.aR, B = c.swap ? c.aR : c.aL;
      A.rotation.x = -1.9 + Math.sin(t * 5 + c.ph) * .55; A.rotation.z = c.swap ? -.2 : .2;
      B.rotation.x = -.5 + Math.sin(t * 3.3 + c.ph) * .35; B.rotation.z = c.swap ? .25 : -.25;
      c.body.rotation.x = .08 + Math.sin(t * 5 + c.ph) * .04; c.head.rotation.y = Math.sin(t * 3 + c.ph) * .12;
    } else if (c.kind === 'salt') { c.aR.rotation.x = -.35 + Math.sin(t * 1.8 + c.ph) * .12; c.head.rotation.y = Math.sin(t * .9) * .2; }
    else if (c.kind === 'rep') { c.aR.rotation.x = -1.35 + Math.sin(t * 1.6) * .12; c.head.rotation.y = Math.sin(t * .8) * .25; }
    else c.head.rotation.y = Math.sin(t * .7) * .15;
  }
  youRing.position.x = player.g.position.x; youRing.position.z = player.g.position.z;
  youRing.scale.setScalar(Math.floor(t * 3) % 2 ? 1 : 1.08);
  for (const tr of trees) { tr.crown.rotation.z = Math.sin(t * .9 + tr.ph) * .035; tr.crown.rotation.x = Math.sin(t * .7 + tr.ph * 1.3) * .025; }
  const pulse = Math.floor(t * 4) % 4; // stepped pulse, no smooth blend
  ring.scale.setScalar(1 + pulse * .04); beam.material.opacity = .14 + pulse * .04;
  gem.position.y = 2.6 + Math.round(Math.sin(t * 2) * 3) * .05; gem.rotation.y = Math.floor(t * 6) * (Math.PI / 12);
  chev.forEach((m, i) => { m.visible = (Math.floor(t * 4) % 4) !== (2 - i) ; });
  waterTex.offset.set(Math.floor(t * 2) / 16, Math.floor(t * 1.3) / 16);
  pipe.render(scene, camera);
  drawTags(t); drawHud(t);
  if (++frames === 20) window.__ready = true;
  requestAnimationFrame(frame);
}
frame();
