/**
 * THE HUB: a miniature, walkable Mt Helen (src/data/hub.ts) with ten doors.
 *
 * Contract: startHub(app) makes the campus the active AppScene. It is called at boot and every
 * time a minigame resolves. Flow: title -> one-screen set-up (first visit) -> walk. Walking at a
 * door's glowing marker plays a short entry cutscene (door slides open, you walk in, retro
 * wipe) and opens the minigame's tutorial card through the host; coming back plays it in reverse.
 * Doors whose minigame is not built show a friendly "Opening soon" card instead (no cutscene).
 *
 * Everything happens by movement: a drag-anywhere stick, NPCs who bark as you pass, kit items you
 * pick up by walking over them, and an always-on guide to the nearest door you have not played.
 */
import * as THREE from 'three';
import type { App, AppScene } from '../view/app';
import { GestureSource, STICK_RADIUS, STICK_DEAD, type GestureEvent } from '../view/kit/input';
import { drawStick, playMinigame } from '../view/minigame-host';
import { isBuilt, loadBots, loadMinigame } from '../minigames/registry';
import { events } from '../sim/events';
import { MINIGAME_IDS, type FactionId, type MinigameId, type MomentKey } from '../sim/ids';
import { createRng } from '../sim/rng';
import { loadSave, updateSave, flushSave } from '../view/store';
import { getSettings, changeSetting } from '../view/settings';
import { session } from '../view/session';
import { INK, PAL } from '../view/render/palette';
import { makeCharacter, type Character } from '../view/render/characters';
import { decalTex, px } from '../view/render/textures';
import { drawText, textWidth } from '../view/render/font';
import { chip, fill, panel, centredText, type Rect } from '../view/kit/draw';
import type { HitSpec } from '../view/kit/ui';
import { play, tone, noise } from '../audio/index';
import { haptic } from '../view/kit/haptics';
import { installEntryVisible, notifyGameReady, openInstallHelp, openSaveCode, setInteractive } from '../pwa/index';
import { DOORS, REARM_R, TRIGGER_R, DOOR_R, SPAWN, VISITS, findPath, kitSpot, moveBody, resolve, type DoorDef } from '../data/hub';
import { DOOR_CARD } from '../data/content/ui';
import { KIT_COPY } from '../data/content/collectibles';
import { buildWorld, type DoorHandle } from './world';
import { drawCrumbs, drawLabels, projectTo, type Label } from './labels';
import { makeNpcs, makeVoices, pickBark, speakersFor, stepNpcs, type Npc, type Speaker } from './npcs';
import { installMeta, collectKit, kitComplete, onNotice, bestGrade, KIT_ON_MAP } from './meta';
import { screenExtraHits, bingoScreen, kitScreen, mapScreen, menuScreen, setupScreen, titleFor, titleScreen, type Screen, type SetupState } from './screens';

const SPEED = 5.5; // m/s at full stick
const CAM_OFF = new THREE.Vector3(0, 17.5, 21.8);
/** Walking zoom (camera distance factor) and how far ahead (north) of the player the camera looks. */
const ZOOM = 1.22;
const LEAD = 1.2;
/** Dev/e2e only: `?hubslow=0.15` slows hub time so cutscenes can be captured frame by frame. */
const TIME_SCALE = Math.max(0.02, Math.min(1, Number(new URLSearchParams(location.search).get('hubslow')) || 1));

/** Per-visit hub memory (survives scene rebuilds, never saved). */
const visit = {
  titleShown: false,
  walked: false,
  walkedDist: 0,
  returnDoor: null as MinigameId | null,
  guide: null as MinigameId | null,
  heard: new Set<string>(),
  visited: new Set<string>(),
  playedAllSent: false,
  clock: 1,
  pos: null as { x: number; z: number; h: number } | null,
};

type Mode = 'title' | 'setup' | 'walk' | 'enter' | 'exit' | 'busy';

interface Cut {
  door: DoorHandle;
  t0: number;
  x0: number;
  z0: number;
  /** door plane point, inside point, exit point */
  D: { x: number; z: number };
  I: { x: number; z: number };
  E: { x: number; z: number };
  T1: number;
  total: number;
  fade: boolean;
  sounds: Set<string>;
}

const label = (id: MinigameId): string => titleFor(id);

export function startHub(app: App): void {
  installMeta();
  setInteractive(false);
  const save = loadSave();
  const world = buildWorld();
  const scene = world.scene;
  const rng = createRng((save.bingo.seed ^ 0x51ed) >>> 0);

  // ---------------------------------------------------------------- player
  let faction: FactionId = save.profile.faction ?? 'unity';
  let me: Character = makeCharacter({ kind: faction, look: save.profile.look, player: true, tag: null });
  scene.add(me.root);
  const ring = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: decalTex(24, 24, (g) => {
        for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
          const d = Math.hypot(x - 11.5, y - 11.5);
          if (d > 9 && d < 11.6) px(g, x, y, d < 10.3 ? PAL.you[2] : PAL.you[1]);
        }
      }),
      alphaTest: 0.5,
      fog: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.09;
  ring.userData.noMask = true;
  scene.add(ring);
  const P = { x: visit.pos?.x ?? SPAWN.x, z: visit.pos?.z ?? SPAWN.z, h: visit.pos?.h ?? 0, vx: 0, vz: 0, speed: 0 };
  const rebuildPlayer = (kind: FactionId, look = loadSave().profile.look): void => {
    scene.remove(me.root);
    me.dispose();
    me = makeCharacter({ kind, look, player: true, tag: null });
    scene.add(me.root);
  };

  // dust puffs
  const puffTex = decalTex(8, 8, (g) => {
    for (const [x, y] of [[3, 1], [4, 1], [1, 3], [2, 3], [5, 3], [6, 3], [2, 5], [3, 5], [4, 6], [5, 5]] as const) px(g, x, y, PAL.path[3]);
    for (const [x, y] of [[3, 3], [4, 4]] as const) px(g, x, y, PAL.path[1]);
  });
  const puffs = [...Array(6)].map(() => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: puffTex, alphaTest: 0.5 }));
    m.rotation.x = -Math.PI / 3;
    m.visible = false;
    m.userData.noMask = true;
    m.userData.t0 = -9;
    scene.add(m);
    return m;
  });
  let puffI = 0;
  let stepT = 0;

  // ---------------------------------------------------------------- NPCs, voices, kit
  const npcs: Npc[] = makeNpcs(scene, save.bingo.seed % 1000);
  const voices = makeVoices(scene);
  const kits = KIT_ON_MAP.filter((k) => !save.kit.includes(k.id)).map((k) => {
    const s = kitSpot(k.id, k.location);
    return { def: k, pick: world.addKit(k.id, s.x, s.z) };
  });

  // ---------------------------------------------------------------- camera
  const camera = new THREE.PerspectiveCamera(44, 1, 1, 170);
  const cam = { x: P.x, z: P.z - LEAD, zoom: ZOOM };
  const placeCamera = (tx: number, tz: number, zoom: number, dt: number, snap = false): void => {
    const k = snap ? 1 : 1 - Math.exp(-dt * 6);
    cam.x += (tx - cam.x) * k;
    cam.z += (tz - cam.z) * k;
    cam.zoom += (zoom - cam.zoom) * (snap ? 1 : 1 - Math.exp(-dt * 4));
    camera.position.set(cam.x + CAM_OFF.x * cam.zoom, CAM_OFF.y * cam.zoom, cam.z + CAM_OFF.z * cam.zoom);
    camera.lookAt(cam.x, 0, cam.z);
  };
  placeCamera(P.x, P.z - LEAD, ZOOM, 0, true);

  // ---------------------------------------------------------------- input: our own floating stick
  const stick = { active: false, cx: 0, cy: 0, kx: 0, ky: 0, x: 0, y: 0 };
  const clampCentre = (x: number, y: number): { x: number; y: number } => {
    const s = app.frame.uiSafe;
    const R = STICK_RADIUS + 3;
    return { x: Math.max(s.x + R, Math.min(s.x + s.w - R, x)), y: Math.max(s.y + 52 + R, Math.min(s.y + s.h - R, y)) };
  };
  const updateStick = (x: number, y: number): void => {
    let vx = (x - stick.cx) / STICK_RADIUS;
    let vy = (y - stick.cy) / STICK_RADIUS;
    const m = Math.hypot(vx, vy);
    if (m > 1) {
      vx /= m;
      vy /= m;
    }
    stick.kx = Math.round(stick.cx + vx * STICK_RADIUS);
    stick.ky = Math.round(stick.cy + vy * STICK_RADIUS);
    const mm = Math.min(1, m);
    const k = mm < STICK_DEAD ? 0 : (mm - STICK_DEAD) / (1 - STICK_DEAD) / (mm || 1);
    stick.x = vx * k;
    stick.y = vy * k;
  };
  const onGesture = (e: GestureEvent): void => {
    if (e.type === 'down') {
      if (mode !== 'walk' || app.ui.modalOpen || screen) return;
      const c = clampCentre(e.x, e.y);
      Object.assign(stick, { active: true, cx: Math.round(c.x), cy: Math.round(c.y), kx: Math.round(e.x), ky: Math.round(e.y), x: 0, y: 0 });
      updateStick(e.x, e.y);
    } else if (e.type === 'move') {
      if (stick.active) updateStick(e.x, e.y);
    } else if (e.type === 'up') {
      stick.active = false;
      stick.x = stick.y = 0;
    }
  };
  const source = new GestureSource(app.root, onGesture, { space: 'ui' });
  const releaseStick = (): void => {
    source.releaseAll();
    stick.active = false;
    stick.x = stick.y = 0;
  };

  // ---------------------------------------------------------------- state
  let mode: Mode = 'walk';
  let screen: Screen | null = null;
  let cut: Cut | null = null;
  let wipe = 0; // 0 open .. 1 closed
  let last = 0;
  let clock = visit.clock;
  let nowS = clock;
  const armed = new Map<MinigameId, boolean>(DOORS.map((d) => [d.minigame, true]));
  let bubble: { text: string; anchor: THREE.Object3D; until: number; key: string } | null = null;
  let barkCool = 1.2;
  let lastSpeaker = '';
  let guidePath: { x: number; z: number }[] = [];
  let guideT = 0;
  let autoGuide: MinigameId | null = null;
  let disposed = false;
  let hudHits: HitSpec[] = [];

  function nearestNpc(r: number): Npc | null {
    let best: Npc | null = null;
    let bd = r;
    for (const n of npcs) {
      const d = Math.hypot(n.x - P.x, n.z - P.z);
      if (d < bd) {
        bd = d;
        best = n;
      }
    }
    return best;
  }

  function say(anchor: THREE.Object3D, text: string, key: string): void {
    bubble = { text, anchor, until: nowS + Math.min(4.2, 2.2 + text.length * 0.045), key };
    tone({ freq: 420 + (key.length % 5) * 60, to: 520 + (key.length % 3) * 80, dur: 0.06, type: 'square', gain: 0.04 });
  }

  const unNotice = onNotice((n) => {
    if (n.kind === 'line') {
      play('gavel');
      const near = nearestNpc(9);
      if (near) say(near.ch.anchor, 'Carried!', 'bingo-line');
      app.ui.toast(n.text, 'good');
    } else if (n.kind === 'full') {
      play('crowd');
      app.ui.toast(n.text, 'good', 3);
    } else app.ui.toast(n.text, 'info', 1.8);
  });

  // ---------------------------------------------------------------- doors
  const doorPts = (d: DoorDef): { D: { x: number; z: number }; I: { x: number; z: number }; E: { x: number; z: number } } => ({
    D: { x: d.x - d.nx * 1.7, z: d.z - d.nz * 1.7 },
    I: { x: d.x - d.nx * 3.0, z: d.z - d.nz * 3.0 },
    E: { x: d.exitX, z: d.exitZ },
  });

  function startEnter(h: DoorHandle): void {
    releaseStick();
    const pts = doorPts(h.def);
    const dist = Math.hypot(pts.D.x - P.x, pts.D.z - P.z);
    const fade = getSettings().reduceMotion;
    const T1 = fade ? 0 : Math.max(0.38, dist / 4.8);
    cut = { door: h, t0: nowS, x0: P.x, z0: P.z, ...pts, T1, total: fade ? 0.35 : T1 + 0.7, fade, sounds: new Set() };
    mode = 'enter';
    armed.set(h.def.minigame, false);
    events.emit('door:enter', { minigame: h.def.minigame });
    play('whoosh');
    haptic('light');
  }

  function startExit(h: DoorHandle): void {
    const pts = doorPts(h.def);
    const fade = getSettings().reduceMotion;
    cut = { door: h, t0: nowS, x0: pts.I.x, z0: pts.I.z, ...pts, T1: 0.5, total: fade ? 0.35 : 1.35, fade, sounds: new Set() };
    mode = 'exit';
    P.x = fade ? pts.E.x : pts.I.x;
    P.z = fade ? pts.E.z : pts.I.z;
    P.h = Math.atan2(h.def.nx, h.def.nz);
    armed.set(h.def.minigame, false);
    wipe = 1;
    h.setOpen(1);
    placeCamera(pts.D.x, pts.D.z, 0.85, 0, true);
  }

  function openingSoon(h: DoorHandle): void {
    releaseStick();
    armed.set(h.def.minigame, false);
    play('tap');
    void app.ui.infoCard(label(h.def.minigame), DOOR_CARD.openingSoon.body, 'OK');
  }

  async function launch(id: MinigameId): Promise<void> {
    mode = 'busy';
    if (visit.guide === id) visit.guide = null;
    if (!isBuilt(id)) {
      await app.ui.infoCard(label(id), DOOR_CARD.openingSoon.body, 'OK');
      if (disposed) return;
      startExit(world.doors.get(id)!);
      return;
    }
    try {
      const def = await loadMinigame(id);
      if (disposed) return;
      visit.returnDoor = id;
      visit.pos = null;
      flushSave();
      // playMinigame replaces (and disposes) this scene; the hub is rebuilt on return and
      // plays the walk-out (also after "Not now" on the tutorial card).
      // dev/e2e only: `?hubautoplay=<bot>` drives rounds opened from the hub with that bot
      const botName = new URLSearchParams(location.search).get('hubautoplay');
      const bots = botName ? await loadBots(id) : null;
      await playMinigame(app, def, { autoplay: (botName && bots?.[botName]) || null });
      startHub(app);
    } catch (err) {
      console.error('[hub] could not open minigame', err);
      if (disposed) return;
      app.ui.toast('That door is stuck. Try again.', 'bad');
      startExit(world.doors.get(id)!);
    }
  }

  // ---------------------------------------------------------------- screens
  const setupState = (): SetupState => {
    const p = loadSave().profile;
    return { faction: p.faction, name: p.name, look: { ...p.look } };
  };
  function openSetup(): void {
    mode = 'setup';
    releaseStick();
    const st0 = setupState();
    let shownKind = st0.faction ?? faction;
    let shownLook = JSON.stringify(st0.look);
    if (st0.faction) rebuildPlayer(st0.faction, st0.look);
    screen = setupScreen(
      app,
      st0,
      (st) => {
        const k = st.faction ?? faction;
        const lk = JSON.stringify(st.look);
        if (k !== shownKind || lk !== shownLook) {
          shownKind = k;
          shownLook = lk;
          rebuildPlayer(k, st.look);
        }
      },
      (st) => {
        screen = null;
        faction = st.faction ?? 'unity';
        updateSave((s) => {
          s.profile.faction = faction;
          s.profile.name = st.name.trim().slice(0, 16);
          s.profile.look = { ...st.look };
          s.profile.setupDone = true;
        });
        flushSave();
        rebuildPlayer(faction, st.look);
        mode = 'walk';
        play('good');
      },
    );
  }
  function openTitle(): void {
    mode = 'title';
    screen = titleScreen(app, () => {
      screen = null;
      visit.titleShown = true;
      if (!loadSave().profile.setupDone) openSetup();
      else mode = 'walk';
    });
    notifyGameReady();
  }
  function openMenu(): void {
    releaseStick();
    screen = menuScreen(app, {
      kit: () => (screen = kitScreen(app, () => (screen = null))),
      bingo: () => (screen = bingoScreen(app, () => (screen = null))),
      settings: () => {
        screen = null;
        void app.ui.settingsSheet({ settings: getSettings, change: (k, v) => changeSetting(k, v) });
      },
      setup: () => {
        screen = null;
        openSetup();
      },
      install: installEntryVisible() ? () => void openInstallHelp() : null,
      saveCode: () => {
        screen = null;
        openSaveCode();
      },
    });
  }
  function openMap(): void {
    releaseStick();
    screen = mapScreen(
      app,
      visit.guide ?? autoGuide,
      (id) => {
        screen = null;
        if (!isBuilt(id)) {
          app.ui.toast(`${label(id)}: opening soon.`, 'info');
          return;
        }
        visit.guide = id;
        guideT = 0;
        app.ui.toast(`Follow the arrows to ${label(id)}.`, 'info');
      },
      () => (screen = null),
    );
  }

  // ---------------------------------------------------------------- boot mode
  if (visit.returnDoor && world.doors.get(visit.returnDoor)) {
    const h = world.doors.get(visit.returnDoor)!;
    visit.returnDoor = null;
    visit.titleShown = true;
    startExit(h);
  } else if (!visit.titleShown) mode = 'title';
  if (!visit.playedAllSent && MINIGAME_IDS.every((id) => (save.plays[id] ?? 0) > 0)) {
    visit.playedAllSent = true;
    events.emit('moment', { key: 'hub:played-all' });
  }

  // ---------------------------------------------------------------- per-frame helpers
  const headV = new THREE.Vector3();
  const camV = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  function updateFaders(): void {
    camV.copy(camera.position);
    for (const f of world.faders) {
      const cx = (f.x0 + f.x1) / 2;
      const cz = (f.z0 + f.z1) / 2;
      if (cz < P.z - 3 || Math.abs(cx - P.x) > 16 || cz > P.z + 22 || mode === 'title' || mode === 'setup' || mode === 'enter' || mode === 'exit' || mode === 'busy') {
        f.set(false);
        continue;
      }
      // only things actually between the camera and the player (feet to head, a soft 0.5 m around)
      let hide = false;
      for (const [ox, hy] of [[0, 0.6], [0, 2.6], [-0.5, 1.6], [0.5, 1.6]] as const) {
        headV.set(P.x + ox, hy, P.z);
        for (let i = 1; i <= 12 && !hide; i++) {
          tmpV.copy(headV).lerp(camV, i * 0.045);
          if (tmpV.x > f.x0 && tmpV.x < f.x1 && tmpV.z > f.z0 && tmpV.z < f.z1 && tmpV.y < f.y1) hide = true;
        }
      }
      f.set(hide);
    }
  }

  function chooseAutoGuide(): MinigameId {
    const s = loadSave();
    const open = DOORS.filter((d) => isBuilt(d.minigame));
    const pool = open.length ? open : DOORS;
    const unplayed = pool.filter((d) => !(s.plays[d.minigame] ?? 0));
    let best: DoorDef | null = null;
    let bd = Infinity;
    for (const d of unplayed.length ? unplayed : pool) {
      const dd = Math.hypot(d.x - P.x, d.z - P.z);
      if (dd < bd) {
        bd = dd;
        best = d;
      }
    }
    return (best ?? DOORS[0]!).minigame;
  }

  function barkTick(): void {
    if (bubble && nowS > bubble.until) {
      bubble = null;
      barkCool = 2.6;
    }
    if (bubble || mode !== 'walk' || app.ui.modalOpen || screen) return;
    if (barkCool > 0) return;
    let best: Speaker | null = null;
    let bd = Infinity;
    for (const sp of speakersFor(npcs, voices)) {
      const d = Math.hypot(sp.x - P.x, sp.z - P.z);
      const range = sp.npc ? 4.4 : voices.find((v) => v.anchor === sp.anchor)?.def.near ?? 3;
      if (d > range) continue;
      const key = sp.npc ? sp.npc.def.id : sp.speaker + sp.loc;
      if (key === lastSpeaker && d > 1.5) continue;
      if (d < bd) {
        bd = d;
        best = sp;
      }
    }
    if (!best) return;
    const key = best.npc ? best.npc.def.id : best.speaker + best.loc;
    lastSpeaker = key;
    if (best.npc && kitComplete() && !best.npc.saidLanyard) {
      best.npc.saidLanyard = true;
      say(best.anchor, KIT_COPY.fullSetBark, key);
      return;
    }
    const b = pickBark(best, { faction, heard: visit.heard, npcs, now: performance.now() / 1000, rng });
    if (!b) {
      barkCool = 1.5;
      return;
    }
    visit.heard.add(b.id);
    say(best.anchor, b.text, key);
    events.emit('bark', { barkId: b.id, text: b.text });
    if (b.moment) events.emit('moment', { key: b.moment as MomentKey });
  }

  // ---------------------------------------------------------------- HUD
  const fmt = (n: number): string => n.toLocaleString('en-AU');
  function hudButtons(): void {
    const s = app.frame.uiSafe;
    const left = getSettings().leftHand;
    const bw = 36;
    const r1: Rect = { x: s.x + s.w - bw * 2 - 3, y: s.y, w: bw, h: 24 };
    const r2: Rect = { x: s.x + s.w - bw, y: s.y, w: bw, h: 24 };
    const [mapR, menuR] = left ? [r2, r1] : [r1, r2];
    hudHits = [
      { id: 'hub-map', rect: mapR, label: 'Map', variant: 'secondary', onPress: () => openMap() },
      { id: 'hub-menu', rect: menuR, label: 'Menu', variant: 'ghost', onPress: () => openMenu() },
    ];
  }

  /** HUD areas (chips, buttons, door card, hint, stick) in tag-layer pixels: labels keep out of them. */
  function hudObstacles(): { x: number; y: number; w: number; h: number }[] {
    if (mode !== 'walk') return [];
    const f = app.frame;
    const s = f.uiSafe;
    const k = app.tags.W / f.ui.W;
    const R = (x: number, y: number, w: number, h: number): { x: number; y: number; w: number; h: number } => ({ x: Math.floor(x * k), y: Math.floor(y * k), w: Math.ceil(w * k), h: Math.ceil(h * k) });
    const out = [R(s.x, s.y, 112, 44), R(s.x + s.w - 76, s.y, 76, 26)];
    out.push(R(s.x + (s.w - 176) / 2, s.y + s.h - (visit.walked ? 40 : 128), 176, visit.walked ? 40 : 128));
    const sr = STICK_RADIUS + 4;
    if (stick.active) out.push(R(stick.cx - sr, stick.cy - sr, sr * 2, sr * 2));
    return out;
  }

  function drawArrow(c: CanvasRenderingContext2D, x: number, y: number, ang: number, bob: number): void {
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const tipX = x + dx * (6 + bob);
    const tipY = y + dy * (6 + bob);
    for (let k = 0; k < 2; k++) {
      const s = k === 0 ? 10 : 7;
      c.fillStyle = k === 0 ? INK : PAL.marker[2];
      for (let i = 0; i <= s; i++) {
        const bx = tipX - dx * (i + (k ? 1.5 : 0));
        const by = tipY - dy * (i + (k ? 1.5 : 0));
        const half = Math.round(i * 0.6);
        for (let j = -half; j <= half; j++) c.fillRect(Math.round(bx - dy * j), Math.round(by + dx * j), 1, 1);
      }
    }
  }

  function drawHud(c: CanvasRenderingContext2D, t: number): void {
    const f = app.frame;
    const s = f.uiSafe;
    const sv = loadSave();
    chip(c, s.x, s.y, `Numbers ${fmt(sv.numbers)}`, { fill: PAL.ui.numbers, hi: PAL.ui.numbersHi });
    chip(c, s.x, s.y + 14, `Deposit $${session.deposit}`, { fill: session.deposit < 50 ? PAL.ui.badDark : PAL.ui.chip });
    for (const h of hudHits) app.ui.paintHit(c, h);
    // the always-on guide chip
    const gid = visit.guide ?? autoGuide;
    if (gid) {
      const d = DOORS.find((x) => x.minigame === gid)!;
      const metres = Math.max(1, Math.round(guidePath.length * 0.5 || Math.hypot(d.x - P.x, d.z - P.z)));
      const txt = `${label(gid)} ▶ ${metres} m`;
      chip(c, s.x, s.y + 30, txt, { fill: PAL.marker[1], hi: PAL.marker[2], fg: INK });
      tmpV.set(d.x, 1, d.z);
      const p = projectTo(tmpV, camera, f.ui.W, f.ui.H);
      if (p && (p[0] < s.x + 4 || p[0] > s.x + s.w - 4 || p[1] < s.y + 50 || p[1] > s.y + s.h - 4)) {
        const cx = s.x + s.w / 2;
        const cy = s.y + s.h / 2;
        const ang = Math.atan2(p[1] - cy, p[0] - cx);
        const kx = Math.abs(Math.cos(ang)) > 1e-3 ? (s.w / 2 - 12) / Math.abs(Math.cos(ang)) : 1e9;
        const ky = Math.abs(Math.sin(ang)) > 1e-3 ? (s.h / 2 - 30) / Math.abs(Math.sin(ang)) : 1e9;
        const k = Math.min(kx, ky);
        drawArrow(c, Math.round(cx + Math.cos(ang) * k), Math.round(cy + Math.sin(ang) * k), ang, Math.floor(t * 3) % 2);
      }
    }
    // door card near a door
    let near: DoorDef | null = null;
    let nd = 6;
    for (const d of DOORS) {
      const dd = Math.hypot(d.x - P.x, d.z - P.z);
      if (dd < nd) {
        nd = dd;
        near = d;
      }
    }
    const hintOn = !visit.walked;
    if (near && mode === 'walk') {
      const id = near.minigame;
      const built = isBuilt(id);
      const best = sv.best[id];
      const g = bestGrade(id);
      const gl = g ? (g === 'amended' ? 'Amended' : g[0]!.toUpperCase() + g.slice(1)) : '';
      const line2 = !built ? 'Opening soon' : best !== undefined ? `Best ${best}${gl ? ` · ${gl}` : ''}` : DOOR_CARD.noBest;
      const w = Math.min(s.w, 176);
      const r = { x: Math.floor(s.x + (s.w - w) / 2), y: s.y + s.h - (hintOn ? 126 : 38), w, h: 34 };
      panel(c, r, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1], shadow: true });
      fill(c, r.x + 1, r.y + 1, 4, r.h - 2, built ? PAL.marker[1] : PAL.metal[1]);
      drawText(c, label(id), r.x + 9, r.y + 5, INK);
      drawText(c, line2, r.x + 9, r.y + 18, PAL.metal[0]);
      if (built) {
        const go = 'Walk in';
        chip(c, r.x + r.w - textWidth(go) - 14, r.y + 10, go, { fill: PAL.ui.accent, hi: PAL.marker[2], fg: INK });
      }
      if ((sv.plays[id] ?? 0) > 0) drawText(c, '✓', r.x + 9 + textWidth(label(id)) + 4, r.y + 5, PAL.ui.goodDark);
    }
    // the first-walk hint, near the thumb; stays until the player has walked
    if (hintOn && mode === 'walk' && !stick.active && !app.ui.modalOpen && !screen) {
      const cx = Math.round(s.x + s.w / 2);
      const cy = s.y + s.h - 40;
      const a = t * 2.2;
      drawStick(c, cx, cy, Math.round(cx + Math.cos(a) * 12), Math.round(cy + Math.sin(a) * 9));
      const msg = 'Drag anywhere to walk';
      const w = textWidth(msg) + 10;
      panel(c, { x: cx - (w >> 1), y: cy - 44, w, h: 14 }, PAL.ui.chip, { hi: PAL.ui.chipHi });
      drawText(c, msg, cx - (w >> 1) + 5, cy - 41, PAL.paper);
    }
    if (stick.active) drawStick(c, stick.cx, stick.cy, stick.kx, stick.ky);
  }

  function drawWipe(c: CanvasRenderingContext2D, k: number): void {
    if (k <= 0) return;
    const f = app.frame;
    const W = f.ui.W;
    const H = f.ui.H;
    const bands = 12;
    const bh = Math.ceil(H / bands);
    const st = Math.ceil(k * 8) / 8;
    c.fillStyle = INK;
    for (let i = 0; i < bands; i++) {
      const h = Math.ceil(bh * st);
      c.fillRect(0, i * bh + (i % 2 === 0 ? 0 : bh - h), W, h);
    }
    if (st >= 1) centredText(c, 'NatCon', Math.floor(W / 2), Math.floor(H / 2) - 4, PAL.ui.chipHi);
  }

  // ---------------------------------------------------------------- the scene
  const hub: AppScene = {
    usesGl: true,
    tick(now) {
      const real = now / 1000;
      const dt = last ? Math.min(0.05, real - last) * TIME_SCALE : 0;
      last = real;
      clock += dt;
      const t = clock;
      nowS = t;
      source.update(now);
      world.update(t);
      const modal = app.ui.modalOpen || screen !== null;
      if (barkCool > 0) barkCool -= dt;

      // ---- player movement
      P.speed = 0;
      if (mode === 'walk' && !modal && stick.active) {
        const m = Math.hypot(stick.x, stick.y);
        if (m > 0) {
          const sp = Math.min(1, m) * SPEED;
          const vx = (stick.x / m) * sp;
          const vz = (stick.y / m) * sp;
          const n = moveBody(P.x, P.z, vx * dt, vz * dt);
          const moved = Math.hypot(n.x - P.x, n.z - P.z);
          P.vx = (n.x - P.x) / Math.max(dt, 1e-3);
          P.vz = (n.z - P.z) / Math.max(dt, 1e-3);
          P.x = n.x;
          P.z = n.z;
          P.h = Math.atan2(vx, vz);
          P.speed = Math.min(1, moved / Math.max(dt, 1e-3) / SPEED);
          visit.walkedDist += moved;
          if (visit.walkedDist > 2) visit.walked = true;
        }
      }

      // ---- cutscenes
      let hidden = false;
      let camTX = P.x;
      let camTZ = P.z - LEAD;
      let zoom = mode === 'setup' ? 0.34 : ZOOM;
      if (cut && (mode === 'enter' || mode === 'exit')) {
        const ct = t - cut.t0;
        const h = cut.door;
        const cu = cut;
        zoom = cu.fade ? ZOOM : 0.85;
        camTX = (P.x + cu.D.x) / 2;
        camTZ = (P.z + cu.D.z) / 2;
        const once = (k: string, fn: () => void): void => {
          if (!cu.sounds.has(k)) {
            cu.sounds.add(k);
            fn();
          }
        };
        const lerp = (a: { x: number; z: number }, b: { x: number; z: number }, k: number): void => {
          const e = Math.max(0, Math.min(1, k));
          const nx = a.x + (b.x - a.x) * e;
          const nz = a.z + (b.z - a.z) * e;
          const mv = Math.hypot(nx - P.x, nz - P.z);
          if (mv > 1e-4) P.h = Math.atan2(nx - P.x, nz - P.z);
          P.speed = Math.min(1, mv / Math.max(dt, 1e-3) / 3.5);
          P.x = nx;
          P.z = nz;
        };
        if (mode === 'enter') {
          if (cu.fade) {
            h.setOpen(1);
            wipe = Math.min(1, ct / cu.total);
          } else {
            once('open', () => tone({ freq: 520, to: 780, dur: 0.12, type: 'square', gain: 0.05 }));
            h.setOpen(Math.min(1, ct / 0.3));
            if (ct < cu.T1) lerp({ x: cu.x0, z: cu.z0 }, cu.D, ct / cu.T1);
            else lerp(cu.D, cu.I, (ct - cu.T1) / 0.4);
            hidden = h.def.building !== '' && ct > cu.T1 + 0.22;
            if (ct > cu.T1 + 0.35) {
              h.setOpen(1 - (ct - cu.T1 - 0.35) / 0.25);
              once('close', () => tone({ freq: 330, to: 220, dur: 0.08, type: 'square', gain: 0.04 }));
            }
            wipe = Math.max(0, Math.min(1, (ct - (cu.total - 0.36)) / 0.32));
          }
          if (ct >= cu.total + 0.05) {
            const id = h.def.minigame;
            cut = null;
            wipe = 1;
            void launch(id);
          }
        } else {
          if (cu.fade) {
            wipe = Math.max(0, 1 - ct / cu.total);
            h.setOpen(0);
          } else {
            wipe = Math.max(0, 1 - ct / 0.3);
            once('open', () => tone({ freq: 520, to: 780, dur: 0.12, type: 'square', gain: 0.05 }));
            if (ct >= 0.25 && ct < 0.62) lerp(cu.I, cu.D, (ct - 0.25) / 0.37);
            else if (ct >= 0.62) lerp(cu.D, cu.E, (ct - 0.62) / 0.45);
            hidden = h.def.building !== '' && ct < 0.36;
            h.setOpen(ct < 0.9 ? 1 : 1 - (ct - 0.9) / 0.3);
            if (ct > 0.9) once('close', () => tone({ freq: 330, to: 220, dur: 0.08, type: 'square', gain: 0.04 }));
          }
          if (ct >= cu.total) {
            P.x = cu.E.x;
            P.z = cu.E.z;
            P.h = Math.atan2(h.def.nx, h.def.nz);
            h.setOpen(0);
            cut = null;
            wipe = 0;
            mode = 'walk';
          }
        }
      }
      if (mode === 'busy') wipe = 1;

      // ---- NPCs (and their push on the player)
      const push = stepNpcs(npcs, dt, rng, P, mode === 'title');
      if (mode === 'walk' && (push.x || push.z)) {
        const r = resolve(P.x + push.x, P.z + push.z);
        P.x = r.x;
        P.z = r.z;
      }

      // ---- door triggers: walk-in cutscene, or "Opening soon"
      if (mode === 'walk' && !modal) {
        for (const [id, h] of world.doors) {
          const d = h.def;
          const dx = d.x - P.x;
          const dz = d.z - P.z;
          const dist = Math.hypot(dx, dz);
          if (dist > REARM_R) armed.set(id, true);
          if (!armed.get(id)) continue;
          const heading = P.speed > 0.15 ? (P.vx * dx + P.vz * dz) / (Math.hypot(P.vx, P.vz) * dist + 1e-6) : 0;
          if (dist < DOOR_R || (dist < TRIGGER_R && heading > 0.35)) {
            if (isBuilt(id)) startEnter(h);
            else openingSoon(h);
            break;
          }
        }
      }

      // ---- kit pickups and visits
      if (mode === 'walk') {
        for (let i = kits.length - 1; i >= 0; i--) {
          const k = kits[i]!;
          if (Math.hypot(k.pick.x - P.x, k.pick.z - P.z) < 1.15) {
            scene.remove(k.pick.root);
            kits.splice(i, 1);
            if (collectKit(k.def.id)) {
              play('pickup');
              haptic('medium');
              app.ui.toast(`${KIT_COPY.pickupToast.replace('{name}', k.def.name)}. ${k.def.caption}`, 'good', 3);
              if (kitComplete()) app.ui.toast(KIT_COPY.fullSetToast, 'good', 3.2);
            }
          }
        }
        for (const v of VISITS) {
          if (visit.visited.has(v.key)) continue;
          if (Math.hypot(v.x - P.x, v.z - P.z) < v.r) {
            visit.visited.add(v.key);
            events.emit('moment', { key: v.key as MomentKey });
          }
        }
      }
      barkTick();

      // ---- footsteps and puffs (sparse, soft)
      if (P.speed > 0.25 && !hidden) {
        stepT -= dt * (0.6 + P.speed);
        if (stepT <= 0) {
          stepT = 0.42;
          noise({ dur: 0.035, freq: 700 + rng.range(0, 500), q: 1.2, gain: 0.035 });
          const m = puffs[puffI++ % puffs.length]!;
          m.position.set(P.x - Math.sin(P.h) * 0.3, 0.25, P.z - Math.cos(P.h) * 0.3);
          m.userData.t0 = t;
          m.visible = !getSettings().reduceMotion;
        }
      } else stepT = 0;
      for (const m of puffs) {
        const age = t - (m.userData.t0 as number);
        if (age > 0.45) m.visible = false;
        else m.scale.setScalar(0.5 + Math.floor(age * 10) * 0.12);
      }

      // ---- player pose
      if (mode === 'setup') P.h = 0;
      me.root.position.set(P.x, 0, P.z);
      me.root.rotation.y = Math.round(P.h / (Math.PI / 4)) * (Math.PI / 4);
      me.root.visible = !hidden && mode !== 'busy';
      me.update(t, P.speed);
      for (const n of npcs) n.ch.update(t, n.speed);
      ring.visible = me.root.visible && mode !== 'title' && mode !== 'setup';
      ring.position.set(P.x, 0.09, P.z);
      ring.scale.setScalar(1 + (Math.floor(t * 3) % 2) * 0.06);
      if (mode === 'walk') visit.pos = { x: P.x, z: P.z, h: P.h };

      // ---- door markers
      for (const [id, h] of world.doors) {
        const d = Math.hypot(h.def.x - P.x, h.def.z - P.z);
        h.marker.update(t, mode === 'enter' && cut?.door === h ? 1 : armed.get(id) && d < TRIGGER_R ? 0.5 : 0);
      }

      // ---- camera
      if (mode === 'title') {
        const a = t * 0.05;
        camTX = -2 + 8 * Math.sin(a);
        camTZ = -6 + 8 * Math.sin(a * 0.7);
        zoom = 1.9;
      } else if (mode === 'setup') {
        camTX = P.x;
        camTZ = P.z + (app.frame.ui.H / app.frame.ui.W > 2 ? 2.9 : 1.6);
      }
      placeCamera(camTX, camTZ, zoom, dt);
      updateFaders();
      app.pipeline.render(scene, camera);

      // ---- guide (always on)
      if (mode === 'walk') {
        guideT -= dt;
        if (guideT <= 0) {
          guideT = 0.4;
          autoGuide = chooseAutoGuide();
          const gid = visit.guide ?? autoGuide;
          const d = DOORS.find((x) => x.minigame === gid)!;
          guidePath = findPath(P.x, P.z, d.x, d.z, 600);
        }
      }

      // ---- labels on the world grid
      const labels: Label[] = [];
      if (mode !== 'setup' && mode !== 'title') {
        for (const s of world.signs) {
          s.anchor.getWorldPosition(tmpV);
          if (Math.abs(tmpV.x - cam.x) > 22 || tmpV.z < cam.z - 40 || tmpV.z > cam.z + 14) continue;
          labels.push({ kind: s.style === 'post' ? 'post' : 'sign', anchor: s.anchor, text: s.text, prio: s.style === 'post' ? 8 : 10 });
        }
        const sv = loadSave();
        for (const [id, h] of world.doors) {
          const d = Math.hypot(h.def.x - P.x, h.def.z - P.z);
          if (d > 26) continue;
          const played = (sv.plays[id] ?? 0) > 0;
          const sub = d < 9 ? (!isBuilt(id) ? 'Opening soon' : played ? `✓ Best ${sv.best[id] ?? 0}` : 'Walk in to play') : undefined;
          labels.push({ kind: 'door', anchor: h.tagAnchor, text: label(id), sub, prio: 50 - d * 0.1 });
        }
        const byDist = npcs.map((n) => ({ n, d: Math.hypot(n.x - P.x, n.z - P.z) })).filter((e) => e.d < 12).sort((a, b) => a.d - b.d).slice(0, 7);
        for (const { n, d } of byDist) if (n.ch.tag) labels.push({ kind: 'name', anchor: n.ch.anchor, text: n.ch.tag.text, tag: n.ch.tag, prio: 30 - d });
        if (bubble) labels.push({ kind: 'bubble', anchor: bubble.anchor, text: bubble.text, prio: 100 });
      }
      if (mode === 'walk' && guidePath.length) {
        const crumbs: { x: number; z: number }[] = [];
        for (let i = 3; i < guidePath.length && i < 60; i += 3) crumbs.push(guidePath[i]!);
        drawCrumbs(app.tags, camera, crumbs, t);
      }
      drawLabels(app.tags, camera, labels, t, mode === 'walk' || mode === 'exit' || mode === 'enter' ? { feet: me.root, head: me.anchor, hidden } : null, hudObstacles());

      // ---- UI layer: HUD, hint, stick, wipe
      const c = app.uiLayer.ctx;
      if (mode === 'walk') {
        hudButtons();
        app.ui.setExtraHits(modal ? [] : hudHits);
        drawHud(c, t);
      } else app.ui.setExtraHits(app.ui.modalOpen ? [] : screenExtraHits(app.frame));
      drawWipe(c, wipe);
    },
    pause() {
      releaseStick();
    },
    resume() {
      last = 0;
    },
    dispose() {
      disposed = true;
      visit.clock = clock;
      app.ui.toastTop = 26;
      screen?.close();
      unNotice();
      source.dispose();
      me.dispose();
      for (const n of npcs) n.ch.dispose();
      world.dispose();
      app.ui.setExtraHits([]);
    },
  };
  app.setScene(hub);
  // toasts sit below the Numbers / Deposit / guide chips
  app.ui.toastTop = 46;
  (window as unknown as { __natconHub?: unknown }).__natconHub = {
    state: () => ({ x: P.x, z: P.z, mode, screen: !!screen, modal: app.ui.modalOpen, walked: visit.walked, guide: visit.guide ?? autoGuide, clock }),
    tp: (x: number, z: number) => {
      const r = resolve(x, z);
      P.x = r.x;
      P.z = r.z;
      placeCamera(P.x, P.z - LEAD, ZOOM, 0, true);
    },
  };
  // setScene clears overlays: open the title after it.
  if (mode === 'title') openTitle();
}

/** For the e2e scripts: where the player is and what the hub is doing. */
export function hubDebug(): { pos: typeof visit.pos; walked: boolean } {
  return { pos: visit.pos, walked: visit.walked };
}
