/**
 * X8 Key AND Towel view: a 3D FedLiving room (the hub's pipeline, big-head characters, ink
 * outlines). Items are crisp 2D sprites on the floor; covers are 3D props that drop, get shoved
 * along arcs (positions from the sim's coverPos) and lift when tapped. Reads state; never mutates it.
 */
import * as THREE from 'three';
import { STEP_HZ } from '../../sim/minigame';
import { tone } from '../../audio/index';
import {
  INK, PAL, centredText, drawSprite, fill, panel, sprite, textWidth, drawText,
  type Ctx, type MinigameView, type ViewHost,
} from '../../view/kit';
import { makeCharacter, pixelPanel, placeLabel, youRing, blobShadow, type Character, type TagRect } from '../../view/render';
import { coverProp, disposeTree, roomShell } from './props3d';
import { COVER_DROP_PX, HOP_METRES, fitRoomCamera, stageToFloorAt, worldToStageAt } from './camera';
import {
  DROP_FALL_SECONDS, FIND_POINTS, GAG_TEXT, LAYOUT, MATE_BACK_SECONDS, ROOM_POINTS, ROOMS, coverPos, dropDelayTicks, matePos, slotCentre,
  type Item, type KeytowelInput, type KeytowelState, type Spot,
} from './sim';

// ---------------------------------------------------------------- 2D art

const KEY_ROWS = ['.ooo.........', 'oyyyo........', 'oy.yoooooooo.', 'oy.yyyyyyyyyo', 'oyyyoooyoyoo.', '.ooo...o.o...', '.......ooo...'];
const TOWEL_ROWS = ['oooooooooooo', 'owwwwwwwwwwo', 'obbbbbbbbbbo', 'owwwwwwwwwwo', 'owwwwwwwwwwo', 'obbbbbbbbbbo', 'owwwwwwwwwwo', 'oddddddddddo', 'oooooooooooo'];
const KEY = sprite(KEY_ROWS, { o: INK, y: PAL.marker[1] });
const TOWEL = sprite(TOWEL_ROWS, { o: INK, w: PAL.paper, b: PAL.flyer[2], d: PAL.path[1] });
/** A tick stamped on a guide picture once that thing is found (the picture keeps its colours). */
const TICK = sprite(['......oo', '.....ogo', 'oo..ogo.', 'ogooogo.', '.ogogo..', '..ogo...', '...o....'], { o: INK, g: PAL.ui.good });
const ITEM_ART: Record<Item, HTMLCanvasElement> = {
  key: KEY,
  towel: TOWEL,
  htv: sprite(
    ['oooooooooo', 'oppppppppo', 'owwwwwwwwo', 'owkkwkkkwo', 'owwwwwwwwo', 'owkkkwkkwo', 'owwwwwwwwo', 'oooooooooo'],
    { o: INK, p: PAL.flyer[4], w: PAL.paper, k: PAL.metal[0] },
  ),
  lanyards: sprite(
    ['.oooo..oooo.', 'oyyyyooyyyyo', 'oy..yooy..yo', 'oy..yooy..yo', '.oyyo..oyyo.', '..oo....oo..', '.owwo..owwo.', '.oooo..oooo.'],
    { o: INK, y: PAL.you[1], w: PAL.paper },
  ),
  sock: sprite(['.ooo....', '.oro....', '.owo....', '.oro....', '.orroo..', '.orrrro.', '..oooo..'], { o: INK, r: PAL.flyer[0], w: PAL.paper }),
  cup: sprite(['oooooo', 'orrrro', 'owwwwo', '.orro.', '.orro.', '.oooo.'], { o: INK, r: PAL.ui.cupRed, w: PAL.paper }),
  book: sprite(
    ['oooooooooo', 'orrrrrrrro', 'orwwwwwwro', 'orrrrrrrro', 'orryyyyrro', 'orrrrrrrro', 'oooooooooo'],
    { o: INK, r: PAL.flyer[0], w: PAL.paper, y: PAL.marker[1] },
  ),
  flyers: sprite(
    ['...oooooo', '..obbbbbo', 'oooooobbo', 'oyyyyyobo', 'oywwwyoo.', 'oyyyyyo..', 'ooooooo..'],
    { o: INK, b: PAL.flyer[3], y: PAL.flyer[1], w: PAL.paper },
  ),
  // the room-5 decoy: towel colours, but a rounded pillowcase with a frilled end
  pillow: sprite(
    ['.oooooooooo.o', 'owwwwwwwwwwoo', 'obbbbbbbbbbo.', 'owwwwwwwwwwoo', 'obbbbbbbbbbo.', 'owwwwwwwwwwoo', '.oooooooooo.o'],
    { o: INK, w: PAL.paper, b: PAL.flyer[2] },
  ),
};

const STAGE_BOUNDS = { x: 1, y: 36, w: 178, h: 220 };
/** How long a reveal label stays over its cover (s). */
const REVEAL_SECONDS = 1.2;
/** The "Find them!" beat when the shuffle stops and taps open covers (s). */
const FIND_BEAT_SECONDS = 0.9;
const FOV = 40;
const ease = (k: number): number => k * k * (3 - 2 * k);
const clamp01 = (k: number): number => Math.max(0, Math.min(1, k));

export function createKeytowelView(host: ViewHost): MinigameView<KeytowelState, KeytowelInput> {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(parseInt(PAL.concrete[1].slice(1), 16));
  scene.add(new THREE.AmbientLight(0xffffff, 0.68 * Math.PI));
  const sun = new THREE.DirectionalLight(0xffffff, 0.34 * Math.PI);
  sun.position.set(-6, 12, 8);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 120);

  const shell = roomShell();
  scene.add(shell.root);
  const me: Character = makeCharacter({ kind: host.faction, look: host.look, player: true, tag: null });
  scene.add(me.root);
  const ring = youRing();
  scene.add(ring);
  const meShadow = blobShadow(0.6);
  scene.add(meShadow);
  const mate = makeCharacter({ kind: 'local', seed: 47, tag: null, pose: 'idle' });
  scene.add(mate.root);
  const mateShadow = blobShadow(0.6);
  scene.add(mateShadow);

  /** Covers by spot item (an item's cover travels with it). */
  let covers = new Map<Item, THREE.Group>();
  let builtRoom = -1;
  let fitRev = -1;
  /** Time the characters' idle pose is frozen at while the covers are still or moving (Calm). */
  let stillT = -1;
  /** View-level check: frames in the shuffle where the roommate's drawn box met a cover's. */
  const occlusion = { frames: 0, hits: 0 };
  (globalThis as { __keytowelOcclusion?: typeof occlusion }).__keytowelOcclusion = occlusion;
  const box = new THREE.Box3();
  const corner = new THREE.Vector3();
  let youTag: TagRect = { x: 0, y: 0, w: 0, h: 11 };
  const tmp = new THREE.Vector3();

  const frameNow = (): ReturnType<ViewHost['frame']> => host.frame();

  /** Stage point -> floor point (y = 0). */
  const stageToFloor = (x: number, y: number, out = new THREE.Vector3()): THREE.Vector3 => stageToFloorAt(camera, frameNow(), x, y, out);

  /** World object -> stage point. */
  function worldToStage(o: THREE.Object3D): { x: number; y: number } {
    o.getWorldPosition(tmp);
    const p = worldToStageAt(camera, frameNow(), tmp);
    return { x: Math.round(p.x), y: Math.round(p.y) };
  }

  function fit(): void {
    const f = frameNow();
    if (f.rev === fitRev) return;
    fitRev = f.rev;
    fitRoomCamera(camera, f);
    shell.place(stageToFloor(90, LAYOUT.wallY).z, stageToFloor(-3, 150).x, stageToFloor(183, 150).x, stageToFloor(90, 300).z);
  }

  function buildCovers(s: Readonly<KeytowelState>): void {
    if (s.room === builtRoom && covers.size === s.spots.length) return;
    builtRoom = s.room;
    for (const g of covers.values()) {
      disposeTree(g);
      g.removeFromParent();
    }
    covers = new Map();
    for (const sp of s.spots) {
      const g = coverProp(sp.cover, sp.variant);
      g.scale.setScalar(1.45); // a cover hides its whole spot
      g.visible = false;
      scene.add(g);
      covers.set(sp.item, g);
    }
  }

  /** Screen box (stage px) of a 3D object's drawn bounds. */
  function stageBox(o: THREE.Object3D): { x0: number; y0: number; x1: number; y1: number } {
    const f = frameNow();
    box.setFromObject(o);
    const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      const x = ((corner.x * 0.5 + 0.5) * f.cssW) / f.ui.css - f.stage.x;
      const y = ((-corner.y * 0.5 + 0.5) * f.cssH) / f.ui.css - f.stage.y;
      r.x0 = Math.min(r.x0, x);
      r.x1 = Math.max(r.x1, x);
      r.y0 = Math.min(r.y0, y);
      r.y1 = Math.max(r.y1, y);
    }
    return r;
  }

  // ------------------------------------------------------------ timing helpers

  /** Height of a dropping cover (m) and how far down it is (0..1), by its order in the room. */
  function dropOf(s: Readonly<KeytowelState>, sp: Readonly<Spot>): { h: number; k: number } {
    const k = clamp01((s.phaseTick - dropDelayTicks(s, sp)) / STEP_HZ / DROP_FALL_SECONDS);
    return { h: 3 * (1 - k * k), k };
  }

  /** "Find them!": the covers settle with two small bounces as the shuffle ends (m). */
  function settle(s: Readonly<KeytowelState>): number {
    const k = s.phaseTick / STEP_HZ / FIND_BEAT_SECONDS;
    if (k >= 1 || host.settings.reduceMotion) return 0;
    return 0.28 * Math.abs(Math.sin(k * Math.PI * 2)) * (1 - k);
  }

  /** Lift of a cover that is being taken off (m), or null when gone. */
  function liftOf(ageTicks: number): number | null {
    const k = ageTicks / STEP_HZ / 0.3;
    return k >= 1 ? null : ease(clamp01(k)) * 2.2;
  }

  // ------------------------------------------------------------ 2D helpers

  /**
   * The pinned one-line instruction, with small pictures of the two things (always in their own
   * colours; a tick once found). Room 1's find step, until the first tap: the banner pulses.
   */
  function guide(ctx: Ctx, s: Readonly<KeytowelState>, t: number): void {
    const pulse = s.room === 0 && s.phase === 'fetch' && s.taps === 0 && s.phaseTick >= 0.6 * STEP_HZ;
    const on = pulse && (host.settings.reduceMotion || Math.floor(t * 2.5) % 2 === 0);
    panel(ctx, { x: 1, y: 1, w: 178, h: 15 }, on ? PAL.marker[2] : PAL.paper, { hi: on ? PAL.marker[1] : PAL.path[3] });
    if (s.phase === 'drop' || s.phase === 'swap') {
      centredText(ctx, 'Watch the covers.', 90, 5, INK);
      return;
    }
    if (s.phase === 'clear') {
      centredText(ctx, 'Both found. Next room.', 90, 5, INK);
      return;
    }
    const look = s.phase === 'look';
    const lead = look ? 'Remember' : 'Tap to find';
    const w = textWidth(lead) + 4 + 17 + textWidth('AND') + 4 + 12;
    let x = 90 - Math.floor(w / 2);
    drawText(ctx, lead, x, 5, INK);
    x += textWidth(lead) + 4;
    drawSprite(ctx, KEY, x, 5, { scale: 1 });
    if (!look && s.hasKey) drawSprite(ctx, TICK, x + 4, 2, { scale: 1 });
    x += 17;
    drawText(ctx, 'AND', x, 5, INK);
    x += textWidth('AND') + 4;
    drawSprite(ctx, TOWEL, x, 4, { scale: 1 });
    if (!look && s.hasTowel) drawSprite(ctx, TICK, x + 3, 2, { scale: 1 });
  }

  /** The one progress counter. */
  function counter(ctx: Ctx, s: Readonly<KeytowelState>): void {
    const txt = `Room ${Math.min(ROOMS, s.room + 1)} of ${ROOMS}`;
    panel(ctx, { x: 2, y: 19, w: textWidth(txt) + 8, h: 13 }, PAL.ui.chip);
    drawText(ctx, txt, 6, 22, PAL.paper);
  }

  function item(ctx: Ctx, it: Item, x: number, y: number): void {
    const art = ITEM_ART[it];
    const w = art.width * 2;
    const h = art.height * 2;
    fill(ctx, Math.round(x - w / 2 + 2), Math.round(y + h / 2 - 1), w - 4, 3, PAL.roofGreen[1]); // a soft floor shadow
    drawSprite(ctx, art, Math.round(x - w / 2), Math.round(y - h / 2), { scale: 2 });
  }

  /** The roommate's speech bubble while they burst in and cover everything (who they are, why). */
  function mateBubble(ctx: Ctx): void {
    const head = worldToStage(mate.anchor);
    const txt = 'Roomie: tidy-up time!';
    const w = textWidth(txt) + 6;
    const x = Math.max(2, Math.min(178 - w, head.x - Math.round(w / 2)));
    const y = Math.max(34, head.y - 15);
    pixelPanel(ctx, x, y, w, 11, PAL.paper);
    drawText(ctx, txt, x + 3, y + 2, INK);
    fill(ctx, head.x - 1, y + 11, 3, 2, PAL.paper);
  }

  // ------------------------------------------------------------ render

  return {
    input(e) {
      if (e.type !== 'down') return null;
      return { t: 'tap', x: e.x, y: e.y };
    },

    render(s, _alpha, t) {
      fit();
      buildCovers(s);
      const reduce = host.settings.reduceMotion;

      // --- covers (3D)
      s.spots.forEach((sp: Spot) => {
        const g = covers.get(sp.item);
        if (!g) return;
        const p = coverPos(s, sp);
        g.position.copy(stageToFloor(p.x, p.y + COVER_DROP_PX));
        g.rotation.set(0, 0, 0);
        let h: number | null = 0;
        if (s.phase === 'look') h = null;
        else if (s.phase === 'drop') h = dropOf(s, sp).h;
        // the shoved pair: one hops over (never a merged shape), the other slides on the floor
        else if (s.phase === 'swap') h = p.moving >= 0 ? p.hop * HOP_METRES : 0;
        else if (s.phase === 'fetch' || s.phase === 'outro' || s.phase === 'done') h = sp.open ? liftOf(s.tick - sp.openTick) : s.phase === 'fetch' ? settle(s) : 0;
        else if (s.phase === 'clear') h = sp.open ? null : liftOf(s.phaseTick);
        g.visible = h !== null;
        if (h !== null) g.position.y = h;
      });

      // --- you: a quick slide (<= 0.2 s) to reach under a cover
      const k = reduce ? 1 : ease(clamp01((s.tick - s.meTick) / STEP_HZ / 0.2));
      const mx = s.meFrom.x + (s.me.x - s.meFrom.x) * k;
      const my = s.meFrom.y + (s.me.y - s.meFrom.y) * k;
      const at = stageToFloor(mx, my);
      me.root.position.copy(at);
      const reaching = s.phase === 'fetch' && s.tick - s.meTick < 0.35 * STEP_HZ && s.taps > 0;
      me.root.rotation.y = Math.PI;
      me.pose = reaching ? 'argue' : s.phase === 'outro' && s.allDone ? 'cheer' : 'idle';
      // Calm: from the moment the roommate is back in the doorway until you may tap, nothing but
      // the covers moves. Both characters hold one frozen pose.
      const hush = s.phase === 'swap' || (s.phase === 'drop' && s.phaseTick >= MATE_BACK_SECONDS * STEP_HZ);
      if (hush) {
        if (stillT < 0) stillT = t;
      } else stillT = -1;
      me.update(hush ? stillT : t, hush ? 0 : k < 1 ? 1 : 0);
      ring.position.set(at.x, ring.position.y, at.z);
      meShadow.position.set(at.x, meShadow.position.y, at.z);

      // --- the roommate: bursts in on the drop, throws the covers and steps back out of the door
      // before the still beat. The covers slide on their own; nobody stands over them.
      const mp = matePos(s);
      mate.root.visible = mp !== null;
      mateShadow.visible = mp !== null;
      if (mp) {
        const pos = stageToFloor(mp.x, mp.y);
        const ahead = matePos({ phase: s.phase, phaseTick: s.phaseTick + 1 });
        const moving = ahead !== null && Math.hypot(ahead.x - mp.x, ahead.y - mp.y) > 0.05;
        if (moving && ahead) {
          const to = stageToFloor(ahead.x, ahead.y);
          // stepping back: keep facing the room (a backwards shuffle), never show the back
          mate.root.rotation.y = to.z < pos.z ? 0 : Math.atan2(to.x - pos.x, to.z - pos.z);
        } else mate.root.rotation.y = 0;
        mate.root.position.copy(pos);
        mateShadow.position.set(pos.x, mateShadow.position.y, pos.z);
        mate.pose = s.phase === 'drop' && s.phaseTick < MATE_BACK_SECONDS * STEP_HZ ? 'wave' : 'idle';
        mate.update(hush ? stillT : t, hush || reduce ? 0 : moving ? 1 : 0);
      }

      // View-level check: during the shuffle the roommate's drawn box never meets a cover's.
      if (s.phase === 'swap') occlusion.frames++;
      if (s.phase === 'swap' && mp && mate.root.visible) {
        mate.root.updateMatrixWorld(true);
        const m = stageBox(mate.root);
        let hit = false;
        for (const g of covers.values()) {
          if (!g.visible) continue;
          g.updateMatrixWorld(true);
          const c = stageBox(g);
          if (m.x0 < c.x1 && c.x0 < m.x1 && m.y0 < c.y1 && c.y0 < m.y1) hit = true;
        }
        if (hit) occlusion.hits++;
      }

      host.gl().render(scene, camera);

      // --- 2D layer: nothing behind the intro card or the result card
      if (s.tick === 0 || s.phase === 'outro' || s.phase === 'done') return;
      const ctx = host.ctx;

      // items on the floor (while a cover drops onto one, only the part below the cover's bottom
      // edge shows, and none once it has landed: nothing pokes through a cover)
      s.spots.forEach((sp) => {
        const c = slotCentre(sp.slot);
        let show = false;
        let lift = 0;
        let clipY = -Infinity;
        if (s.phase === 'look') show = true;
        else if (s.phase === 'drop') {
          const g = covers.get(sp.item);
          const d = dropOf(s, sp);
          show = d.k < 1;
          if (show && g && g.visible && d.k > 0) {
            g.updateMatrixWorld(true);
            clipY = Math.ceil(stageBox(g).y1);
          }
        } else if (sp.open) {
          const age = (s.tick - sp.openTick) / STEP_HZ;
          if (sp.item === 'key' || sp.item === 'towel') {
            // into your hand: a short rise, then gone (the guide picture lights up)
            show = age < 0.45;
            lift = reduce ? 0 : Math.round(Math.min(1, age / 0.3) * 8);
          } else show = s.phase !== 'clear' || s.phaseTick < 0.4 * STEP_HZ;
        }
        if (!show) return;
        if (clipY > -Infinity) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, clipY, 200, 400);
          ctx.clip();
          item(ctx, sp.item, c.x, c.y - lift);
          ctx.restore();
        } else item(ctx, sp.item, c.x, c.y - lift);
      });

      // What each lifted cover hid: a label right above its own cover, with a pointer down to it.
      const labels = revealLabels(s);
      // YOU tag above your head (not while the covers drop and slide: nothing over a cover then);
      // beside your feet while a label is up, so it never sits on one.
      if (s.phase !== 'drop' && s.phase !== 'swap') youTagDraw(ctx, labels);
      for (const l of labels) drawLabel(ctx, l);
      guide(ctx, s, t);
      counter(ctx, s);
      if (mp && s.phase === 'drop') mateBubble(ctx);
      if (s.phase === 'fetch' && s.phaseTick < FIND_BEAT_SECONDS * STEP_HZ) findBanner(ctx, s, t);
    },
    fx(name, data, s) {
      fxImpl(name, data, s);
    },
    dispose() {
      disposeAll();
    },
  };

  interface Reveal {
    text: string;
    tone: 'good' | 'bad';
    /** The pointer's tip (just above the item, on its own cover's spot). */
    tipX: number;
    tipY: number;
    box: TagRect;
    /** Bottom of the revealed item (the YOU tag keeps off the label and the item under it). */
    itemBottom: number;
  }

  /** Labels for covers lifted in the last REVEAL_SECONDS, each anchored over its own spot. */
  function revealLabels(s: Readonly<KeytowelState>): Reveal[] {
    if (s.phase !== 'fetch' && s.phase !== 'clear') return [];
    const out: Reveal[] = [];
    const both = s.hasKey && s.hasTowel;
    const lastFind = Math.max(...s.spots.filter((p) => p.open && (p.item === 'key' || p.item === 'towel')).map((p) => p.openTick), -1);
    for (const sp of s.spots) {
      if (!sp.open || s.tick - sp.openTick >= REVEAL_SECONDS * STEP_HZ) continue;
      const found = sp.item === 'key' || sp.item === 'towel';
      const text = found
        ? both && sp.openTick === lastFind
          ? `Both! +${FIND_POINTS + ROOM_POINTS}`
          : `${sp.item === 'key' ? 'Key!' : 'Towel!'} +${FIND_POINTS}`
        : GAG_TEXT[sp.item];
      const c = slotCentre(sp.slot);
      const tipY = Math.round(c.y - 11);
      const w = textWidth(text) + 6;
      const x = Math.max(STAGE_BOUNDS.x + 1, Math.min(STAGE_BOUNDS.x + STAGE_BOUNDS.w - w - 1, Math.round(c.x - w / 2)));
      const y = Math.max(STAGE_BOUNDS.y, tipY - 3 - 11);
      out.push({ text, tone: found ? 'good' : 'bad', tipX: Math.round(c.x), tipY, box: { x, y, w, h: 11 }, itemBottom: Math.round(c.y + 10) });
    }
    return out;
  }

  function drawLabel(ctx: Ctx, l: Reveal): void {
    const bg = l.tone === 'good' ? PAL.ui.good : PAL.paper;
    const fg = l.tone === 'good' ? PAL.paper : PAL.ui.bad;
    pixelPanel(ctx, l.box.x, l.box.y, l.box.w, l.box.h, bg);
    drawText(ctx, l.text, l.box.x + 3, l.box.y + 2, fg);
    // the pointer: down from the label to its own cover's spot
    const px = Math.max(l.box.x + 3, Math.min(l.box.x + l.box.w - 4, l.tipX));
    fill(ctx, px - 2, l.box.y + 11, 5, 1, INK);
    fill(ctx, px - 1, l.box.y + 11, 3, 1, bg);
    fill(ctx, px - 1, l.box.y + 12, 3, 1, INK);
    fill(ctx, px, l.box.y + 12, 1, 1, bg);
    fill(ctx, px, l.box.y + 13, 1, Math.max(0, l.tipY - l.box.y - 13), INK);
  }

  /** The shuffle has stopped: an unmistakable beat that says taps open covers now. */
  function findBanner(ctx: Ctx, s: Readonly<KeytowelState>, t: number): void {
    const txt = 'Find them!';
    const w = textWidth(txt) * 2 + 16;
    const x = 90 - Math.round(w / 2);
    const y = 42;
    const k = s.phaseTick / STEP_HZ / FIND_BEAT_SECONDS;
    const on = host.settings.reduceMotion || Math.floor(t * 8) % 2 === 0;
    // pops in over the first tenth of a second
    const grow = host.settings.reduceMotion ? 0 : Math.max(0, Math.round(3 * (1 - k * 10)));
    pixelPanel(ctx, x - grow, y - grow, w + grow * 2, 22 + grow * 2, on ? PAL.marker[1] : PAL.marker[2]);
    drawText(ctx, txt, x + 8, y + 4, INK, { scale: 2 });
  }

  function youTagDraw(ctx: Ctx, labels: readonly Reveal[] = []): void {
    const placed: TagRect[] = labels.map((l) => ({ x: Math.min(l.box.x, l.tipX - 14), y: l.box.y, w: Math.max(l.box.w, 28), h: l.itemBottom - l.box.y }));
    const head = worldToStage(me.anchor);
    const w = textWidth('YOU') + 6;
    const hit = (r: TagRect): boolean => placed.some((q) => r.x < q.x + q.w + 2 && r.x + r.w + 2 > q.x && r.y < q.y + q.h + 2 && r.y + r.h + 2 > q.y);
    const above = { x: Math.max(2, Math.min(178 - w, head.x - Math.round(w / 2))), y: head.y - 13, w, h: 11 };
    if (!hit(above)) {
      youTag = placeLabel(above.x, above.y, w, 11, [], STAGE_BOUNDS) ?? above;
      pixelPanel(ctx, youTag.x, youTag.y, youTag.w, 11, PAL.you[1]);
      drawText(ctx, 'YOU', youTag.x + 3, youTag.y + 2, INK);
      fill(ctx, youTag.x + Math.floor(youTag.w / 2) - 1, youTag.y + 11, 3, 2, PAL.you[1]);
      return;
    }
    // moved aside: just under your feet, pointing up at you
    const feet = worldToStage(me.root);
    youTag = { x: Math.max(2, Math.min(178 - w, feet.x - Math.round(w / 2))), y: Math.min(STAGE_BOUNDS.y + STAGE_BOUNDS.h + 20, feet.y + 4), w, h: 11 };
    pixelPanel(ctx, youTag.x, youTag.y, youTag.w, 11, PAL.you[1]);
    drawText(ctx, 'YOU', youTag.x + 3, youTag.y + 2, INK);
    fill(ctx, youTag.x + Math.floor(youTag.w / 2) - 1, youTag.y - 2, 3, 2, PAL.you[1]);
  }

  function fxImpl(name: string, data: Record<string, unknown> | undefined, s: Readonly<KeytowelState>): void {
    // Calm feedback: one small popup per event, no shake, few sounds.
    const k = host.kit;
    const x = typeof data?.x === 'number' ? data.x : s.ptr.x;
    const y = typeof data?.y === 'number' ? data.y : s.ptr.y;
    // Finds and misses are labelled in render, anchored over their own cover (revealLabels; the
    // second find also finishes the room: one label for both, +50 find and +100 room).
    if (name === 'good') k.haptic('light');
    else if (name === 'wait') k.popup(x, y - 8, 'Wait', 'info');
    else if (name === 'checked') k.popup(s.ptr.x, s.ptr.y - 8, 'Checked that', 'info');
    else if (name === 'burst') tone({ freq: 150, dur: 0.12, type: 'triangle', gain: 0.12 });
    else if (name === 'horn') tone({ freq: 196, dur: 0.45, type: 'triangle', gain: 0.16 });
  }

  function disposeAll(): void {
    for (const g of covers.values()) disposeTree(g);
    covers = new Map();
    me.dispose();
    mate.dispose();
    disposeTree(scene);
    scene.clear();
  }
}
