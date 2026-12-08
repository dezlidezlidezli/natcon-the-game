/**
 * X8 Key AND Towel view: a 3D FedLiving room (the hub's pipeline, big-head characters, ink
 * outlines) with a thin 2D layer for the checklist, spot labels, reveals, the ghost hand and the
 * caption. Reads state; never mutates it. Rebuildable at any time from state.
 */
import * as THREE from 'three';
import { STEP_HZ } from '../../sim/minigame';
import { tone, noise } from '../../audio/index';
import {
  INK, PAL, centredText, drawSprite, drawText, fill, panel, sprite, textWidth, wrapText,
  type Ctx, type MinigameView, type Rect, type ViewHost,
} from '../../view/kit';
import { doorMarker, makeCharacter, pixelPanel, youRing, blobShadow, type Character, type DoorMarker } from '../../view/render';
import { disposeTree, roomShell, spotProp } from './props3d';
import {
  DOOR, LAYOUT, NONE, ROOMS, SWAP_SECONDS, timeLeftTicks,
  type KeytowelInput, type KeytowelState, type SpotId,
} from './sim';

// ---------------------------------------------------------------- 2D art

const KEY = sprite(
  ['.ooo.........', 'oyyyo........', 'oy.yoooooooo.', 'oy.yyyyyyyyyo', 'oyyyoooyoyoo.', '.ooo...o.o...', '.......ooo...'],
  { o: INK, y: PAL.marker[1] },
);
const TOWEL = sprite(
  ['oooooooooooo', 'owwwwwwwwwwo', 'obbbbbbbbbbo', 'owwwwwwwwwwo', 'owwwwwwwwwwo', 'obbbbbbbbbbo', 'owwwwwwwwwwo', 'oddddddddddo', 'oooooooooooo'],
  { o: INK, w: PAL.paper, b: PAL.flyer[2], d: PAL.path[1] },
);
const KEY_DIM = sprite(
  ['.ooo.........', 'o...o........', 'o...oooooooo.', 'o...........o', 'o...ooo.o.oo.', '.ooo...o.o...', '.......ooo...'],
  { o: PAL.ui.chipHi },
);
const TOWEL_DIM = sprite(
  ['oooooooooooo', 'o..........o', 'o..........o', 'o..........o', 'o..........o', 'o..........o', 'o..........o', 'o..........o', 'oooooooooooo'],
  { o: PAL.ui.chipHi },
);
const HAND = sprite(
  ['...oo....', '..owwo...', '..owwo...', '..owwooo.', '..owwwwwo', 'ooowwwwwo', 'owwwwwwwo', 'owwwwwwwo', '.owwwwwo.', '..owwwo..', '..ooooo..'],
  { o: INK, w: PAL.paper },
);

const LABELS: Record<SpotId, string> = {
  bed: 'BED',
  wardrobe: 'WARDROBE',
  desk: 'DESK',
  door: 'DOOR',
  bathroom: 'BATHROOM',
  couch: 'COUCH',
  kitchenette: 'KITCHEN',
  laundry: 'LAUNDRY',
  'policy-book': 'POLICY BOOK',
  bin: 'BIN',
  window: 'WINDOW',
  tote: 'BAGS',
};

/** Stepped corner brackets round a rect (the "touch me" outline). */
function brackets(ctx: Ctx, r: Rect, c: string, grow: number): void {
  const x0 = r.x - grow;
  const y0 = r.y - grow;
  const x1 = r.x + r.w + grow - 1;
  const y1 = r.y + r.h + grow - 1;
  const L = 8;
  for (const [x, y, dx, dy] of [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]] as const) {
    fill(ctx, dx > 0 ? x - 1 : x - L + 1, dy > 0 ? y - 1 : y - 2, L + 1, 3, INK);
    fill(ctx, dx > 0 ? x - 1 : x - 2, dy > 0 ? y - 1 : y - L + 1, 3, L + 1, INK);
    fill(ctx, dx > 0 ? x : x - L + 2, dy > 0 ? y : y - 1, L - 1, 1, c);
    fill(ctx, dx > 0 ? x : x - 1, dy > 0 ? y : y - L + 2, 1, L - 1, c);
  }
}

function tag(ctx: Ctx, text: string, cx: number, y: number, bg: string, fg: string): Rect {
  const w = textWidth(text) + 6;
  const x = Math.round(cx - w / 2);
  pixelPanel(ctx, x, y, w, 11, bg);
  drawText(ctx, text, x + 3, y + 2, fg);
  return { x, y, w, h: 11 };
}

// ---------------------------------------------------------------- the view

const STAGE_METRES = 10.5; // floor metres across the stage width at its centre
const ELEVATION = (58 * Math.PI) / 180;
const FOV = 40;

export function createKeytowelView(host: ViewHost): MinigameView<KeytowelState, KeytowelInput> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(parseInt(PAL.concrete[1].slice(1), 16));
  scene.add(new THREE.AmbientLight(0xffffff, 0.68 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 120);
  const ray = new THREE.Raycaster();
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();

  const shell = roomShell();
  scene.add(shell.root);
  const me: Character = makeCharacter({ kind: host.faction, look: host.look, player: true, tag: null });
  scene.add(me.root);
  const ring = youRing();
  scene.add(ring);
  const meShadow = blobShadow(0.6);
  scene.add(meShadow);
  const staff = makeCharacter({ kind: 'local', seed: 31, tag: null, pose: 'idle' });
  shell.staffSpot.add(staff.root);
  const queue = (['left', 'unity', 'salt'] as const).map((kind, i) => {
    const c = makeCharacter({ kind, seed: 40 + i, tag: null, pose: 'idle' });
    shell.queueSpots[i]!.add(c.root);
    c.root.rotation.y = i === 2 ? -0.5 : 0.4;
    return c;
  });
  const marker: DoorMarker = doorMarker();
  scene.add(marker.root);

  let props: THREE.Group[] = [];
  let builtKey = '';
  let fitRev = -1;
  let lastMe = { x: LAYOUT.start.x, y: LAYOUT.start.y };
  let facing = Math.PI;
  const ripples: { x: number; y: number; t0: number }[] = [];
  let nowT = 0;

  const frameNow = (): ReturnType<ViewHost['frame']> => host.frame();

  /** Stage point -> floor point (y = 0). */
  function stageToFloor(x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 {
    const f = frameNow();
    const cssX = (f.stage.x + x) * f.ui.css;
    const cssY = (f.stage.y + y) * f.ui.css;
    ndc.set((cssX / f.cssW) * 2 - 1, -((cssY / f.cssH) * 2 - 1));
    ray.setFromCamera(ndc, camera);
    if (!ray.ray.intersectPlane(floor, out)) out.set(0, 0, 0);
    return out;
  }

  function fit(): void {
    const f = frameNow();
    if (f.rev === fitRev) return;
    fitRev = f.rev;
    camera.aspect = f.cssW / f.cssH;
    const frac = (180 * f.ui.css) / f.cssW;
    const d = STAGE_METRES / (frac * 2 * Math.tan(((FOV / 2) * Math.PI) / 180) * camera.aspect);
    camera.position.set(0, Math.sin(ELEVATION) * d, Math.cos(ELEVATION) * d);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const c = stageToFloor(90, 150);
    camera.position.x -= c.x;
    camera.position.z -= c.z;
    camera.updateMatrixWorld(true);
    const back = stageToFloor(90, LAYOUT.wallY);
    const left = stageToFloor(-3, 150);
    const right = stageToFloor(183, 150);
    const front = stageToFloor(90, 300);
    shell.place(back.z, left.x, right.x, front.z);
    marker.root.position.copy(stageToFloor(LAYOUT.doorStand.x, LAYOUT.doorStand.y + 4));
    marker.root.position.y = 0;
    builtKey = ''; // re-place props
  }

  function buildProps(s: Readonly<KeytowelState>): void {
    const key = `${s.room}:${s.spots.map((p) => p.id).join(',')}:${fitRev}`;
    if (key === builtKey) return;
    builtKey = key;
    for (const p of props) {
      disposeTree(p);
      p.removeFromParent();
    }
    props = s.spots.map((sp) => {
      const g = spotProp(sp.id);
      const r = LAYOUT.slots[sp.slot] as Rect;
      g.position.copy(stageToFloor(r.x + r.w / 2, r.y + r.h - 12));
      // face the room's centre a little
      g.rotation.y = sp.slot === 4 ? 0 : sp.slot % 2 === 0 ? 0.25 : -0.25;
      scene.add(g);
      return g;
    });
  }

  // ------------------------------------------------------------ 2D helpers

  /** The pinned one-line guide (rule 8a): always on, never dismissed. */
  function guide(ctx: Ctx, s: Readonly<KeytowelState>): void {
    const ready = s.hasKey && s.hasTowel;
    const text = ready ? 'Tap the door to hand in.' : 'Tap spots to find key AND towel.';
    panel(ctx, { x: 1, y: 1, w: 178, h: 14 }, ready ? PAL.marker[2] : PAL.paper, { hi: ready ? PAL.marker[3] : PAL.path[3] });
    centredText(ctx, text, 90, 4, INK);
  }

  function checklist(ctx: Ctx, s: Readonly<KeytowelState>): void {
    const Y = 18;
    // goal counter
    const roomN = Math.min(ROOMS, s.roomsDone + (s.phase === 'play' || s.phase === 'swap' ? 1 : 0));
    panel(ctx, { x: 2, y: Y, w: 70, h: 22 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
    drawText(ctx, 'ROOM', 6, Y + 7, PAL.paper);
    drawText(ctx, `${Math.max(1, roomN)}/${ROOMS}`, 34, Y + 3, PAL.marker[2], { scale: 2 });
    // key AND towel
    const slot = (x: number, have: boolean, spr: HTMLCanvasElement, dim: HTMLCanvasElement, w: number): void => {
      panel(ctx, { x, y: Y, w: 30, h: 22 }, have ? PAL.ui.good : PAL.ui.chip, { hi: have ? PAL.flyer[4] : PAL.ui.chipHi });
      drawSprite(ctx, have ? spr : dim, x + Math.floor((30 - w * 2) / 2), Y + (spr === KEY ? 4 : 2), { scale: 2 });
    };
    slot(96, s.hasKey, KEY, KEY_DIM, 13);
    drawText(ctx, 'AND', 129, Y + 7, PAL.paper, { outline: INK });
    slot(148, s.hasTowel, TOWEL, TOWEL_DIM, 12);
    if (s.combo >= 2 && s.phase === 'play') {
      const txt = `STREAK x${s.combo}`;
      const w = textWidth(txt) + 8;
      panel(ctx, { x: 2, y: Y + 25, w, h: 13 }, PAL.ui.accent, { hi: PAL.marker[2], lo: PAL.ui.accentDark });
      drawText(ctx, txt, 6, Y + 28, INK);
    }
  }

  function captionBox(ctx: Ctx, s: Readonly<KeytowelState>): void {
    let who = '';
    let text = '';
    if (s.sayTicks > 0 && s.say) {
      who = 'FEDLIVING';
      text = s.say;
    } else if (s.msgTicks > 0 && s.msg) text = s.msg;
    if (!text) return;
    const lines = wrapText(text, 160);
    const h = lines.length * 10 + 6 + (who ? 10 : 0);
    const y = 288 - h - 2;
    panel(ctx, { x: 4, y, w: 172, h }, who ? PAL.paper : PAL.ui.chip, { hi: who ? PAL.path[3] : PAL.ui.chipHi });
    if (who) drawText(ctx, who, 9, y + 4, PAL.ui.good);
    lines.forEach((l, i) => drawText(ctx, l, 9, y + 4 + (who ? 10 : 0) + i * 10, who ? INK : PAL.paper));
  }

  function revealSprite(ctx: Ctx, s: Readonly<KeytowelState>): void {
    for (const sp of s.spots) {
      if (sp.holds === 'none' || sp.searchedTick < 0) continue;
      const age = (s.tick - sp.searchedTick) / STEP_HZ;
      if (age > 0.85) continue;
      const r = LAYOUT.slots[sp.slot] as Rect;
      const spr = sp.holds === 'key' ? KEY : TOWEL;
      const sx = r.x + r.w / 2 - 13;
      const sy = r.y - 4;
      const tx = sp.holds === 'key' ? 98 : 151;
      const ty = 20;
      let x = sx;
      let y = sy;
      if (age < 0.35) y = sy - Math.round(Math.min(1, age / 0.15) * 12);
      else {
        const k = Math.min(1, (age - 0.35) / 0.5);
        const e = Math.round(k * 6) / 6; // stepped flight
        x = sx + (tx - sx) * e;
        y = sy - 12 + (ty - (sy - 12)) * e;
      }
      drawSprite(ctx, spr, Math.round(x), Math.round(y), { scale: 2 });
    }
  }

  function ghostHand(ctx: Ctx, s: Readonly<KeytowelState>, t: number): void {
    if (s.phase !== 'play' || s.target !== NONE || s.tick < 20) return;
    if (s.searches > 0 && s.tick - s.lastGoodTick < 4 * STEP_HZ) return;
    let r: Rect = LAYOUT.slots[4] as Rect;
    if (s.hasKey && s.hasTowel) r = { x: 70, y: 52, w: 40, h: 30 };
    else if (s.spots[4]?.searched) {
      const next = s.spots.find((sp) => !sp.searched);
      if (next) r = LAYOUT.slots[next.slot] as Rect;
    }
    const tx = r.x + r.w / 2;
    const ty = r.y + r.h / 2;
    const k = (t % 1.5) / 1.5;
    let x = tx + 30;
    let y = ty + 34;
    let press = false;
    if (k < 0.4) {
      const e = Math.round((k / 0.4) * 5) / 5;
      x = tx + 30 * (1 - e);
      y = ty + 34 * (1 - e);
    } else if (k < 0.7) {
      x = tx;
      y = ty;
      press = true;
    } else {
      x = tx;
      y = ty + 2;
    }
    if (press) {
      const rr = 4 + Math.floor((k - 0.4) * 30);
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        fill(ctx, Math.round(tx + Math.cos(ang) * rr), Math.round(ty + Math.sin(ang) * rr * 0.7), 2, 2, PAL.paper);
      }
    }
    drawSprite(ctx, HAND, Math.round(x - 7), Math.round(y + (press ? 2 : 0)), { scale: 2 });
  }

  function banner(ctx: Ctx, text: string, colour: string, scale: number): void {
    const w = textWidth(text) * scale;
    const x = 90 - Math.floor(w / 2);
    const y = 120;
    panel(ctx, { x: x - 8, y: y - 6, w: w + 16, h: 7 * scale + 12 }, PAL.ui.chip, { hi: PAL.ui.chipHi, shadow: true });
    drawText(ctx, text, x, y, colour, { scale });
  }

  // ------------------------------------------------------------ render

  return {
    input(e) {
      if (e.type !== 'down') return null;
      ripples.push({ x: e.x, y: e.y, t0: nowT });
      if (ripples.length > 4) ripples.shift();
      return { t: 'tap', x: e.x, y: e.y };
    },

    render(s, _alpha, t) {
      nowT = t;
      fit();
      buildProps(s);
      const reduce = host.settings.reduceMotion;

      // --- the delegate
      const at = stageToFloor(s.me.x, s.me.y);
      const moved = Math.hypot(s.me.x - lastMe.x, s.me.y - lastMe.y);
      if (moved > 0.01) {
        const prev = stageToFloor(lastMe.x, lastMe.y);
        facing = Math.atan2(at.x - prev.x, at.z - prev.z);
      } else if (s.target !== NONE && s.target !== DOOR) {
        const r = LAYOUT.slots[s.target] as Rect;
        const pt = stageToFloor(r.x + r.w / 2, r.y + r.h - 12);
        facing = Math.atan2(pt.x - at.x, pt.z - at.z);
      } else if (s.phase !== 'play') facing = Math.PI;
      lastMe = { x: s.me.x, y: s.me.y };
      me.root.position.copy(at);
      me.root.rotation.y = facing;
      const rummaging = s.target !== NONE && s.target !== DOOR && s.rummage > 0;
      me.pose = rummaging ? 'argue' : s.phase === 'outro' && !s.horn ? 'cheer' : 'idle';
      me.update(t, moved > 0.01 ? 1 : 0);
      ring.position.set(at.x, ring.position.y, at.z);
      ring.scale.setScalar(1 + (reduce ? 0 : (Math.floor(t * 3) % 2) * 0.06));
      meShadow.position.set(at.x, meShadow.position.y, at.z);

      // --- FedLiving
      const refused = s.sayTicks > 0 && s.refusals > 0 && !s.say.startsWith('Lovely') && !s.say.startsWith('Every');
      staff.pose = refused ? 'argue' : s.phase === 'swap' || (s.phase === 'outro' && !s.horn) ? 'wave' : 'idle';
      staff.setMouth(refused ? 'shout' : 'smile');
      staff.update(t, 0);
      for (const c of queue) c.update(t, 0);
      const ready = s.hasKey && s.hasTowel && s.phase === 'play';
      marker.setVisible(ready);
      marker.update(t, s.target === DOOR ? 1 : 0);

      // --- prop jiggle (rummage) and hop (reveal)
      for (const sp of s.spots) {
        const g = props[sp.slot];
        if (!g) continue;
        const base = stageToFloor((LAYOUT.slots[sp.slot] as Rect).x + (LAYOUT.slots[sp.slot] as Rect).w / 2, (LAYOUT.slots[sp.slot] as Rect).y + (LAYOUT.slots[sp.slot] as Rect).h - 12);
        g.position.copy(base);
        if (!reduce && s.target === sp.slot && s.rummage > 0) g.position.x += (Math.floor(t * 20) % 2 ? 0.06 : -0.06);
        const age = sp.searchedTick >= 0 ? (s.tick - sp.searchedTick) / STEP_HZ : 9;
        if (!reduce && age < 0.3) g.position.y = [0.25, 0.4, 0.25, 0.1][Math.min(3, Math.floor(age / 0.075))] as number;
      }

      host.gl().render(scene, camera);

      // --- 2D layer
      const ctx = host.ctx;
      const pulse = reduce ? 1 : Math.floor(t * 3) % 2;
      // spot labels, outlines, badges
      for (const sp of s.spots) {
        const r = LAYOUT.slots[sp.slot] as Rect;
        const cx = r.x + r.w / 2;
        if (s.phase === 'play' && !sp.searched && !ready) brackets(ctx, r, s.target === sp.slot ? PAL.you[2] : PAL.marker[2], pulse);
        const label = LABELS[sp.id];
        if (sp.searched) {
          const found = sp.holds !== 'none';
          tag(ctx, found ? `✓ ${sp.holds === 'key' ? 'KEY' : 'TOWEL'}` : `✗ ${label}`, cx, r.y + r.h - 6, found ? PAL.ui.good : PAL.metal[1], found ? PAL.paper : PAL.ui.ink);
        } else tag(ctx, label, cx, r.y + r.h - 6, PAL.paper, INK);
      }
      // the door
      const d = LAYOUT.door;
      if (ready) {
        brackets(ctx, d, PAL.marker[2], pulse);
        const bob = reduce ? 0 : Math.floor(t * 4) % 2;
        const ay = 46 + bob;
        fill(ctx, 84, ay, 13, 3, INK);
        fill(ctx, 86, ay + 3, 9, 2, INK);
        fill(ctx, 88, ay + 5, 5, 2, INK);
        fill(ctx, 85, ay, 11, 2, PAL.marker[2]);
        fill(ctx, 87, ay + 2, 7, 2, PAL.marker[2]);
        fill(ctx, 89, ay + 4, 3, 2, PAL.marker[2]);
        tag(ctx, 'HAND IN', 90, d.y + d.h - 14, PAL.marker[2], INK);
      } else tag(ctx, 'DOOR', 90, d.y + d.h - 14, PAL.ui.chip, PAL.paper);

      guide(ctx, s);
      checklist(ctx, s);
      revealSprite(ctx, s);
      ghostHand(ctx, s, t);

      // finger ripples (feedback on every touch)
      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i]!;
        const age = t - rp.t0;
        if (age > 0.3 || age < 0) {
          ripples.splice(i, 1);
          continue;
        }
        const rr = 3 + Math.floor(age * 30);
        for (let a = 0; a < 12; a++) {
          const ang = (a / 12) * Math.PI * 2;
          fill(ctx, Math.round(rp.x + Math.cos(ang) * rr), Math.round(rp.y + Math.sin(ang) * rr), 1, 1, PAL.paper);
        }
      }

      // banners
      if (s.phase === 'swap') {
        const next = s.phaseTick < (SWAP_SECONDS * STEP_HZ) / 2 ? s.room + 2 : s.room + 1;
        banner(ctx, `ROOM ${Math.min(ROOMS, next)}`, PAL.marker[2], 3);
      } else if (s.phase === 'outro' || s.phase === 'done') {
        if (s.horn) banner(ctx, 'HONK.', PAL.flyer[0], 3);
        else banner(ctx, 'ALL HANDED IN', PAL.flyer[4], 2);
      }
      captionBox(ctx, s);
      if (s.phase === 'play' && timeLeftTicks(s) < 10 * STEP_HZ && (reduce || Math.floor(t * 2) % 2 === 0)) {
        centredText(ctx, 'BUS SOON!', 148, 46, PAL.flyer[0], { outline: INK });
      }
    },

    fx(name, data, s) {
      const k = host.kit;
      const x = typeof data?.x === 'number' ? data.x : s.ptr.x;
      const y = typeof data?.y === 'number' ? data.y : s.ptr.y;
      if (name === 'good') {
        k.popup(x, y - 8, data?.item === 'key' ? 'KEY!' : 'TOWEL!', 'good');
        k.popup(x, y + 6, `+${data?.pts ?? 50}`, 'good');
        if (data?.item === 'key') {
          tone({ freq: 1760, dur: 0.06, type: 'square', gain: 0.12 });
          tone({ freq: 2349, dur: 0.08, type: 'square', gain: 0.1, at: 0.07 });
        }
      } else if (name === 'nope') {
        k.popup(x, y, 'Nope', 'info');
      } else if (name === 'checked') {
        k.popup(s.ptr.x, s.ptr.y - 6, 'Checked that', 'bad');
        k.shake(1);
        k.cue('tick');
      } else if (name === 'bad' && data?.door) {
        k.popup(90, 60, String(data.why ?? 'Need both!'), 'bad');
        k.popup(90, 74, `-${data.penalty ?? 2}s`, 'bad');
        k.shake(1);
      } else if (name === 'score') {
        k.popup(90, 60, 'Handed in!', 'good');
        k.popup(90, 74, `+${data?.pts ?? 150}`, 'good');
      } else if (name === 'rummage') {
        noise({ dur: 0.35, freq: 1800, q: 0.8, gain: 0.12 });
      } else if (name === 'horn') {
        tone({ freq: 196, dur: 0.5, type: 'sawtooth', gain: 0.22 });
        tone({ freq: 233, dur: 0.5, type: 'sawtooth', gain: 0.18 });
        k.shake(2);
      }
    },

    dispose() {
      for (const p of props) disposeTree(p);
      props = [];
      me.dispose();
      staff.dispose();
      for (const c of queue) c.dispose();
      disposeTree(scene);
      scene.clear();
    },
  };
}

