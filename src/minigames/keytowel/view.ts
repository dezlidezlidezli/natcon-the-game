/**
 * X8 Key AND Towel view: a 3D FedLiving room (the hub's pipeline, big-head characters, ink
 * outlines) with a thin 2D layer for the checklist, spot labels, reveals, the ghost hand and the
 * caption. Reads state; never mutates it. Rebuildable at any time from state.
 */
import * as THREE from 'three';
import { STEP_HZ } from '../../sim/minigame';
import { tone } from '../../audio/index';
import {
  INK, PAL, centredText, drawSprite, drawText, fill, fitText, panel, sprite, textWidth, wrapText,
  type Ctx, type MinigameView, type Rect, type ViewHost,
} from '../../view/kit';
import { makeCharacter, pixelPanel, placeLabel, youRing, blobShadow, type Character, type TagRect } from '../../view/render';
import { disposeTree, roomShell, spotProp } from './props3d';
import {
  DOOR, LAYOUT, NONE, ROOMS,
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
/** Greyed pictures: shown in the guide until each is found (never an empty box). */
const KEY_DIM = sprite(
  ['.ooo.........', 'oyyyo........', 'oy.yoooooooo.', 'oy.yyyyyyyyyo', 'oyyyoooyoyoo.', '.ooo...o.o...', '.......ooo...'],
  { o: PAL.metal[0], y: PAL.metal[2] },
);
const TOWEL_DIM = sprite(
  ['oooooooooooo', 'owwwwwwwwwwo', 'obbbbbbbbbbo', 'owwwwwwwwwwo', 'owwwwwwwwwwo', 'obbbbbbbbbbo', 'owwwwwwwwwwo', 'oddddddddddo', 'oooooooooooo'],
  { o: PAL.metal[0], w: PAL.metal[2], b: PAL.metal[1], d: PAL.metal[1] },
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

const STAGE_BOUNDS = { x: 1, y: 42, w: 178, h: 214 };

/** A pixel tag placed so it never covers another (hidden when there is no free spot). */
function tag(ctx: Ctx, text: string, cx: number, y: number, bg: string, fg: string, placed: TagRect[]): void {
  const t = fitText(text, 76);
  const w = textWidth(t) + 6;
  const r = placeLabel(Math.round(cx - w / 2), y, w, 11, placed, STAGE_BOUNDS);
  if (!r) return;
  placed.push(r);
  pixelPanel(ctx, r.x, r.y, w, 11, bg);
  drawText(ctx, t, r.x + 3, r.y + 2, fg);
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

  let props = new Map<number, THREE.Group>();
  let builtKey = '';
  let fitRev = -1;
  let lastMe = { x: LAYOUT.start.x, y: LAYOUT.start.y };
  let facing = Math.PI;
  /** Where the guide line draws the key and towel pictures (the reveal flies there). */
  const icon = { keyX: 100, towelX: 140, y: 4 };
  let youTag: TagRect = { x: 0, y: 0, w: 0, h: 11 };
  const tmp = new THREE.Vector3();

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

  /** World object -> stage point. */
  function worldToStage(o: THREE.Object3D): { x: number; y: number } {
    const f = frameNow();
    o.getWorldPosition(tmp);
    tmp.project(camera);
    return { x: Math.round(((tmp.x * 0.5 + 0.5) * f.cssW) / f.ui.css - f.stage.x), y: Math.round(((-tmp.y * 0.5 + 0.5) * f.cssH) / f.ui.css - f.stage.y) };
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
    builtKey = ''; // re-place props
  }

  function buildProps(s: Readonly<KeytowelState>): void {
    const key = `${s.room}:${s.spots.map((p) => p.id).join(',')}:${fitRev}`;
    if (key === builtKey) return;
    builtKey = key;
    for (const p of props.values()) {
      disposeTree(p);
      p.removeFromParent();
    }
    props = new Map();
    for (const sp of s.spots) {
      const g = spotProp(sp.id);
      const r = LAYOUT.slots[sp.slot] as Rect;
      g.position.copy(stageToFloor(r.x + r.w / 2, r.y + r.h - 12));
      // face the room's centre a little
      g.rotation.y = sp.slot === 4 ? 0 : sp.slot % 2 === 0 ? 0.25 : -0.25;
      scene.add(g);
      props.set(sp.slot, g);
    }
  }

  // ------------------------------------------------------------ 2D helpers

  /** The pinned one-line guide with a small picture of the targets. Static. */
  function guide(ctx: Ctx, s: Readonly<KeytowelState>): void {
    const ready = s.hasKey && s.hasTowel;
    panel(ctx, { x: 1, y: 1, w: 178, h: 15 }, PAL.paper, { hi: PAL.path[3] });
    if (ready) {
      centredText(ctx, 'Tap the door to hand in.', 90, 5, INK);
      return;
    }
    const lead = 'Tap spots. Find';
    const w = textWidth(lead) + 4 + 17 + textWidth('AND') + 4 + 12;
    let x = 90 - Math.floor(w / 2);
    drawText(ctx, lead, x, 5, INK);
    x += textWidth(lead) + 4;
    icon.keyX = x;
    drawSprite(ctx, s.hasKey ? KEY : KEY_DIM, x, 5, { scale: 1 });
    x += 17;
    drawText(ctx, 'AND', x, 5, INK);
    x += textWidth('AND') + 4;
    icon.towelX = x;
    drawSprite(ctx, s.hasTowel ? TOWEL : TOWEL_DIM, x, 4, { scale: 1 });
  }

  /** The one progress counter. */
  function counter(ctx: Ctx, s: Readonly<KeytowelState>): void {
    const roomN = Math.max(1, Math.min(ROOMS, s.roomsDone + (s.phase === 'play' || s.phase === 'swap' ? 1 : 0)));
    const txt = `Room ${roomN} of ${ROOMS}`;
    panel(ctx, { x: 2, y: 19, w: textWidth(txt) + 8, h: 13 }, PAL.ui.chip);
    drawText(ctx, txt, 6, 22, PAL.paper);
  }

  function captionBox(ctx: Ctx, s: Readonly<KeytowelState>): void {
    let who = '';
    let text = '';
    if (s.sayTicks > 0 && s.say) {
      who = 'FedLiving: ';
      text = s.say;
    } else if (s.msgTicks > 0 && s.msg) text = s.msg;
    if (!text) return;
    const lines = wrapText(who + text, 164);
    const h = lines.length * 10 + 5;
    const y = 288 - h - 3;
    panel(ctx, { x: 4, y, w: 172, h }, PAL.paper, { hi: PAL.path[3] });
    lines.forEach((l, i) => drawText(ctx, l, 8, y + 3 + i * 10, INK));
  }

  /** The one thing that moves for attention: at the start, and again after 5 s stuck. */
  function cueTarget(s: Readonly<KeytowelState>): Rect | null {
    if (s.phase !== 'play' || s.target !== NONE) return null;
    const opening = s.taps === 0 && s.tick >= 60;
    const stuck = s.taps > 0 && s.tick - s.lastGoodTick >= 5 * STEP_HZ;
    if (!opening && !stuck) return null;
    if (s.hasKey && s.hasTowel) return { x: 70, y: 52, w: 40, h: 30 };
    const near = s.spots.find((sp) => sp.slot === 4 && !sp.searched) ?? s.spots.find((sp) => !sp.searched);
    return near ? (LAYOUT.slots[near.slot] as Rect) : null;
  }

  function ghostHand(ctx: Ctx, r: Rect, t: number): void {
    // beside the object, never over its label: fingertip on the right edge, upper half
    const tx = Math.min(166, r.x + r.w - 8);
    const ty = r.y + 12;
    const k = (t % 2) / 2; // slow: one press every two seconds
    let x = tx + 24;
    let y = ty + 26;
    if (k < 0.5) {
      const e = Math.round((k / 0.5) * 4) / 4;
      x = tx + 24 * (1 - e);
      y = ty + 26 * (1 - e);
    } else {
      x = tx;
      y = ty + (k < 0.75 ? 2 : 0);
    }
    if (host.settings.reduceMotion) {
      x = tx;
      y = ty;
    }
    drawSprite(ctx, HAND, Math.round(x - 7), Math.round(y), { scale: 2 });
  }

  function banner(ctx: Ctx, text: string, colour: string, scale: number): void {
    const w = textWidth(text) * scale;
    const x = 90 - Math.floor(w / 2);
    const y = 120;
    panel(ctx, { x: x - 6, y: y - 4, w: w + 12, h: 7 * scale + 8 }, PAL.ui.chip);
    drawText(ctx, text, x, y, colour, { scale });
  }

  // ------------------------------------------------------------ render

  return {
    input(e) {
      if (e.type !== 'down') return null;
      return { t: 'tap', x: e.x, y: e.y };
    },

    render(s, _alpha, t) {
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
      meShadow.position.set(at.x, meShadow.position.y, at.z);

      // --- FedLiving
      const refused = s.sayTicks > 0 && s.refusals > 0 && !s.say.startsWith('Lovely') && !s.say.startsWith('Every');
      staff.pose = refused ? 'argue' : s.phase === 'outro' && !s.horn ? 'wave' : 'idle';
      staff.setMouth(refused ? 'shout' : 'smile');
      staff.update(t, 0);
      const ready = s.hasKey && s.hasTowel && s.phase === 'play';

      // --- one small hop when a spot is searched
      for (const sp of s.spots) {
        const g = props.get(sp.slot);
        if (!g) continue;
        const base = stageToFloor((LAYOUT.slots[sp.slot] as Rect).x + (LAYOUT.slots[sp.slot] as Rect).w / 2, (LAYOUT.slots[sp.slot] as Rect).y + (LAYOUT.slots[sp.slot] as Rect).h - 12);
        g.position.copy(base);
        const age = sp.searchedTick >= 0 ? (s.tick - sp.searchedTick) / STEP_HZ : 9;
        if (!reduce && age < 0.3) g.position.y = [0.12, 0.2, 0.12, 0.05][Math.min(3, Math.floor(age / 0.075))] as number;
      }

      host.gl().render(scene, camera);

      // --- 2D layer
      const ctx = host.ctx;
      const cue = cueTarget(s);
      const placed: TagRect[] = [];
      // YOU tag above the delegate's head (placed first: always shown)
      const head = worldToStage(me.anchor);
      {
        const w = textWidth('YOU') + 6;
        const r = placeLabel(head.x - Math.round(w / 2), head.y - 13, w, 11, placed, STAGE_BOUNDS) ?? { x: head.x - 12, y: head.y - 13, w, h: 11 };
        placed.push(r);
        youTag = r;
      }
      // spot labels, outlines, badges
      if (s.phase === 'play') for (const sp of s.spots) {
        const r = LAYOUT.slots[sp.slot] as Rect;
        const cx = r.x + r.w / 2;
        if (cue === r) brackets(ctx, r, PAL.marker[2], 0);
        const label = LABELS[sp.id];
        if (sp.searched) {
          const found = sp.holds !== 'none';
          tag(ctx, found ? `✓ ${sp.holds === 'key' ? 'KEY' : 'TOWEL'}` : `✗ ${label}`, cx, r.y + r.h - 6, found ? PAL.ui.good : PAL.metal[1], found ? PAL.paper : PAL.ui.ink, placed);
        } else tag(ctx, label, cx, r.y + r.h - 6, PAL.paper, INK, placed);
      }
      // the door
      const d = LAYOUT.door;
      if (ready) {
        brackets(ctx, { x: d.x, y: d.y + 4, w: d.w, h: d.h - 4 }, PAL.marker[2], 0);
        tag(ctx, 'HAND IN', 90, d.y + d.h - 14, PAL.marker[2], INK, placed);
      }

      guide(ctx, s);
      counter(ctx, s);
      if (cue) ghostHand(ctx, cue, t);

      // YOU tag, always on top of the world layer
      pixelPanel(ctx, youTag.x, youTag.y, youTag.w, 11, PAL.you[1]);
      drawText(ctx, 'YOU', youTag.x + 3, youTag.y + 2, INK);
      fill(ctx, youTag.x + Math.floor(youTag.w / 2) - 1, youTag.y + 11, 3, 2, PAL.you[1]);

      // banners
      if (s.phase === 'swap') {
        banner(ctx, `Room ${Math.min(ROOMS, s.room + 1)}`, PAL.paper, 2);
      } else if (s.phase === 'outro' || s.phase === 'done') {
        if (s.horn) banner(ctx, 'HONK.', PAL.paper, 2);
        else banner(ctx, 'All handed in', PAL.paper, 2);
      }
      captionBox(ctx, s);
    },

    fx(name, data, s) {
      // Calm feedback: one small popup per event, no shake, few sounds.
      const k = host.kit;
      const x = typeof data?.x === 'number' ? data.x : s.ptr.x;
      const y = typeof data?.y === 'number' ? data.y : s.ptr.y;
      if (name === 'good') k.popup(x, y - 4, data?.item === 'key' ? 'Key!' : 'Towel!', 'good');
      else if (name === 'checked') k.popup(s.ptr.x, s.ptr.y - 6, 'Checked that', 'info');
      else if (name === 'stray') k.popup(x, y - 6, 'Tap a spot', 'info');
      else if (name === 'score') k.popup(90, 100, 'Handed in!', 'good');
      else if (name === 'horn') tone({ freq: 196, dur: 0.45, type: 'triangle', gain: 0.16 });
    },

    dispose() {
      for (const p of props.values()) disposeTree(p);
      props = new Map();
      me.dispose();
      staff.dispose();
      disposeTree(scene);
      scene.clear();
    },
  };
}

