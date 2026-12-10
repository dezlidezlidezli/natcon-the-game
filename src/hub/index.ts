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
import { INK, PAL } from '../view/render/palette';
import { makeCharacter, type Character } from '../view/render/characters';
import { decalTex, px } from '../view/render/textures';
import { drawText, textWidth } from '../view/render/font';
import { MASK_CLIP_SLOTS } from '../view/render/pipeline';
import { FADE_SLOTS } from './bake';
if (FADE_SLOTS !== MASK_CLIP_SLOTS) throw new Error('hub FADE_SLOTS must equal the pipeline mask clip slots');
import { chip, panel } from '../view/kit/draw';
import type { HitSpec } from '../view/kit/ui';
import { play, tone, noise } from '../audio/index';
import { haptic } from '../view/kit/haptics';
import { getBuildLabel, installEntryVisible, notifyGameReady, openInstallHelp, openSaveCode, setInteractive } from '../pwa/index';
import { DOORS, DOOR_ORDER, SPAWN, VISITS, guideRoute, kitSpot, resolve, type DoorDef } from '../data/hub';
import { DOOR_CARD, GUIDE_NAMES } from '../data/content/ui';
import { KIT_COPY } from '../data/content/collectibles';
import { buildWorld, type DoorHandle } from './world';
import { follow, texelSnap, stickSpeed } from './camfollow';
import { drawCrumbs, drawLabels, projectTo, type Label } from './labels';
import { DOOR_LOOK } from './doorlook';
import { guideChip, hudButtonRects, HUD_PROBE } from './hudlayout';
import { doorSignFor } from '../data/hubSigns';
import { PAD_DWELL, PAD_ON_R, disarmPad, newPad, stepPads, walkStep, type PadState } from '../data/hubPads';
import { HUB_SHADOW_Y, makeNpcs, makeVoices, pickBark, speakersFor, stepNpcs, type Npc, type Speaker } from './npcs';
import { installMeta, collectKit, kitComplete, onNotice, KIT_ON_MAP } from './meta';
import { screenExtraHits, bingoScreen, kitScreen, mapScreen, menuScreen, setupScreen, titleFor, titleScreen, type Screen, type SetupState } from './screens';
import { SETUP_ORDER } from '../data/content/factions';

const SPEED = 6.9; // m/s at full stick
const CAM_OFF = new THREE.Vector3(0, 17.5, 21.8);
/** Walking zoom (camera distance factor) and how far ahead (north) of the player the camera looks. */
const ZOOM = 1.22;
const LEAD = 1.2;
/** Dev/e2e only: `?hubslow=0.15` slows hub time so cutscenes can be captured frame by frame. */
/**
 * Dev/e2e only, for A/B runs (tests/e2e/smooth.cjs, flicker.cjs): `?hubcam=smooth` turns texel
 * snapping of the camera off; `?hubcam=lattice` is the old whole-texel camera (the world scrolled
 * in whole low-res texels: uneven 2-2-3 px steps per frame, the "jittery walking").
 */
const HUBCAM = new URLSearchParams(location.search).get('hubcam');
const CAM_STEPPED = HUBCAM !== 'smooth';
const CAM_LATTICE = HUBCAM === 'lattice';
const TIME_SCALE = Math.max(0.02, Math.min(1, Number(new URLSearchParams(location.search).get('hubslow')) || 1));

const HINT_KEY = 'natcon.hubHintSeen';
function hintSeen(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}
function markHintSeen(): void {
  try {
    localStorage.setItem(HINT_KEY, '1');
  } catch {
    /* cosmetic */
  }
}

/** Per-visit hub memory (survives scene rebuilds, never saved). */
const visit = {
  titleShown: false,
  walked: false,
  walkedDist: 0,
  returnDoor: null as MinigameId | null,
  /** plays of the door just entered, before the round (unchanged on return = declined). */
  playsBefore: 0,
  /** doors entered and played this visit (the guide moves on from them). */
  tried: new Set<MinigameId>(),
  guide: null as MinigameId | null,
  heard: new Set<string>(),
  visited: new Set<string>(),
  playedAllSent: false,
  auto: null as MinigameId | null,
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
  let me: Character = makeCharacter({ kind: faction, look: save.profile.look, player: true, tag: null, shadowY: HUB_SHADOW_Y });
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
  ring.position.y = 0.125;
  ring.userData.noMask = true;
  scene.add(ring);
  const P = { x: visit.pos?.x ?? SPAWN.x, z: visit.pos?.z ?? SPAWN.z, h: visit.pos?.h ?? 0, vx: 0, vz: 0, speed: 0 };
  const rebuildPlayer = (kind: FactionId, look = loadSave().profile.look, lanyard = true): void => {
    scene.remove(me.root);
    me.dispose();
    // the set-up preview leaves the lanyard off so the shirt print reads
    me = makeCharacter({ kind, look, player: lanyard, tag: null, shadowY: HUB_SHADOW_Y });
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
  const camera = new THREE.PerspectiveCamera(44, 1, 1, 110);
  const cam = { x: P.x, z: P.z - LEAD, zoom: ZOOM };
  const CAM_LEN = CAM_OFF.length();
  /** Whole-pixel camera offset from the player, and where the player is drawn (on the pixel lattice). */
  const camStep = { x: 1e9, z: 1e9 };
  const cell = { x: 1e9, z: 1e9 };
  const noSnap: THREE.Object3D[] = [];
  const drawn = { x: P.x, z: P.z };
  /** This frame's sub-texel scroll of the picture (render texels, x right, y down). */
  const shift = { x: 0, y: 0 };
  const snapped = texelSnap(0, 0, 1, 1);
  const placeCamera = (tx: number, tz: number, zoom: number, dt: number, snap = false): void => {
    cam.x = snap ? tx : follow(cam.x, tx, dt, 3);
    cam.z = snap ? tz : follow(cam.z, tz, dt, 3);
    cam.zoom = snap ? zoom : follow(cam.zoom, zoom, dt, 2);
    // Texel-stepped camera. A camera that glides by fractions of a low-res pixel makes every
    // texture line and thin edge shimmer as it is resampled each frame. Once the zoom is steady the
    // player is drawn on a lattice of one world-grid pixel (at the focus depth) and the camera keeps
    // a whole number of pixels from them, so the picture moves in whole pixels and is otherwise
    // still. The offset has hysteresis so frame-time noise cannot make it hop back and forth.
    let fx = cam.x;
    let fz = cam.z;
    let px = P.x;
    let pz = P.z;
    shift.x = shift.y = 0;
    if (CAM_STEPPED && !CAM_LATTICE && Math.abs(zoom - cam.zoom) < 0.004 && !snap) {
      // Texel-snapped camera + sub-texel scroll: the scene is rendered from the camera rounded to
      // the nearest whole texel (in the camera's screen plane, at the focus depth), so every
      // texel of the world keeps its exact look from frame to frame (no shimmer), and the
      // leftover fraction moves the upscaled picture by whole DEVICE pixels (pipeline.setShift).
      // The world then scrolls as smoothly as the camera glides.
      const qx = (CAM_LEN * cam.zoom * Math.tan((camera.fov * Math.PI) / 360)) / (app.pipeline.H / 2);
      const qz = (qx * CAM_LEN) / CAM_OFF.y;
      const sn = texelSnap(cam.x, cam.z, qx, qz, snapped);
      fx = sn.x;
      fz = sn.z;
      shift.x = sn.sx;
      shift.y = sn.sy;
      // (the player and walking NPCs are drawn without the vertex snap: pipeline.noSnap)
      camStep.x = camStep.z = 1e9;
      cell.x = cell.z = 1e9;
    } else if (CAM_LATTICE && Math.abs(zoom - cam.zoom) < 0.004 && !snap) {
      const qx = (CAM_LEN * cam.zoom * Math.tan((camera.fov * Math.PI) / 360)) / (app.pipeline.H / 2);
      const qz = (qx * CAM_LEN) / CAM_OFF.y;
      // (the player's own lattice cell has hysteresis too: rubbing along a wall must not hop the world)
      const movedX = Math.abs(P.x / qx - cell.x) > 0.62;
      const movedZ = Math.abs(P.z / qz - cell.z) > 0.62;
      if (movedX) cell.x = Math.round(P.x / qx);
      if (movedZ) cell.z = Math.round(P.z / qz);
      px = cell.x * qx;
      pz = cell.z * qz;
      // The offset changes together with a player step where it can (the two then cancel instead
      // of the world stepping forward and straight back), or alone once it is well over a pixel out.
      const vx = (cam.x - P.x) / qx;
      const vz = (cam.z - P.z) / qz;
      if (Math.abs(vx - camStep.x) > (movedX ? 0.5 : 1.25)) camStep.x = Math.round(vx);
      if (Math.abs(vz - camStep.z) > (movedZ ? 0.5 : 1.25)) camStep.z = Math.round(vz);
      fx = px + camStep.x * qx;
      fz = pz + camStep.z * qz;
    } else {
      camStep.x = camStep.z = 1e9;
      cell.x = cell.z = 1e9;
    }
    drawn.x = px;
    drawn.z = pz;
    camera.position.set(fx + CAM_OFF.x * cam.zoom, CAM_OFF.y * cam.zoom, fz + CAM_OFF.z * cam.zoom);
    camera.lookAt(fx, 0, fz);
    // Depth precision goes with 1 / near: keep near as far out as the zoom allows (nothing on
    // screen is closer than about a third of the camera distance) and far just past the fog.
    const near = Math.max(1, Math.round(cam.zoom * 8) / 2);
    // fog and far plane follow the zoom: nothing past the top of the screen is drawn
    const far = Math.round(cam.zoom * 60);
    if (near !== camera.near || far !== camera.far) {
      camera.near = near;
      camera.far = far;
      camera.updateProjectionMatrix();
      const fog = scene.fog as THREE.Fog;
      fog.near = far * 0.55;
      fog.far = far - 2;
    }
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
    const k = stickSpeed(mm, STICK_DEAD) / (mm || 1);
    stick.x = vx * k;
    stick.y = vy * k;
  };
  const onGesture = (e: GestureEvent): void => {
    if (e.type === 'down') {
      if (screen?.closed) screen = null;
      // a drag begun during the walk-out after a game carries on into walking (play-test: the
      // first drag after "Campus" was ignored for about a second)
      if ((mode !== 'walk' && mode !== 'exit') || app.ui.modalOpen || screen) return;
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
  const pads = new Map<MinigameId, PadState>(DOORS.map((d) => [d.minigame, newPad()]));
  const disarm = (id: MinigameId): void => disarmPad(pads.get(id)!);
  const warmed = new Set<MinigameId>();
  let bubble: { text: string; anchor: THREE.Object3D; until: number; key: string } | null = null;
  let barkCool = 1.2;
  let lastSpeaker = '';
  let guidePath: { x: number; z: number }[] = [];
  let guideT = 0;
  let autoGuide: MinigameId | null = null;
  /** A door's name sign is on screen this frame (NPC bubbles wait). */
  let doorSignOn = false;
  let disposed = false;
  let hudHits: HitSpec[] = [];

  function say(anchor: THREE.Object3D, text: string, key: string): void {
    bubble = { text, anchor, until: nowS + Math.min(3, 1.8 + text.length * 0.03), key };
    tone({ freq: 420 + (key.length % 5) * 60, to: 520 + (key.length % 3) * 80, dur: 0.06, type: 'square', gain: 0.04 });
  }

  // calm: one small toast at a time, rarely; a soft tick sound instead of fanfare
  let lastToast = -99;
  const calmToast = (text: string, tone2: 'good' | 'info' = 'info', force = false): void => {
    const now = performance.now() / 1000;
    if (!force && now - lastToast < 5) return;
    lastToast = now;
    app.ui.toast(text, tone2, 1.6);
  };
  const softTick = (): void => tone({ freq: 880, to: 990, dur: 0.05, type: 'sine', gain: 0.03 });
  const unNotice = onNotice((n) => {
    softTick();
    if (n.kind === 'line' || n.kind === 'full') calmToast(n.text, 'good');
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
    disarm(h.def.minigame);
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
    disarm(h.def.minigame);
    wipe = 1;
    h.setOpen(1);
    placeCamera(pts.D.x, pts.D.z, 1.05, 0, true);
  }

  function openingSoon(h: DoorHandle): void {
    releaseStick();
    disarm(h.def.minigame);
    play('tap');
    void app.ui.infoCard(label(h.def.minigame), DOOR_CARD.openingSoon.body, 'OK');
  }

  async function launch(id: MinigameId): Promise<void> {
    mode = 'busy';
    // (the guide target is kept through "Not now"; it is cleared on the way back once played)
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
      visit.playsBefore = loadSave().plays[id] ?? 0;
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
  function openSetup(detailed = false): void {
    mode = 'setup';
    releaseStick();
    const st0 = setupState();
    let shownKind = st0.faction ?? faction;
    let shownLook = JSON.stringify(st0.look);
    rebuildPlayer(st0.faction ?? faction, st0.look, false);
    screen = setupScreen(
      app,
      st0,
      detailed,
      (st) => {
        const k = st.faction ?? faction;
        const lk = JSON.stringify(st.look);
        if (k !== shownKind || lk !== shownLook) {
          shownKind = k;
          shownLook = lk;
          rebuildPlayer(k, st.look, false);
        }
      },
      (st) => applySetup(st),
    );
  }
  /** Save a delegate (chosen or random) and walk. */
  function applySetup(st: SetupState): void {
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
  }
  function openTitle(): void {
    mode = 'title';
    screen = titleScreen(app, (choose) => {
      screen = null;
      visit.titleShown = true;
      if (choose) openSetup(true);
      else if (!loadSave().profile.setupDone) {
        // one tap: a random delegate straight onto the campus (change it later in Menu)
        const all = [...SETUP_ORDER.main, ...SETUP_ORDER.other];
        const st = setupState();
        st.faction = all[(Date.now() >>> 3) % all.length] as FactionId;
        applySetup(st);
      } else mode = 'walk';
    });
    notifyGameReady();
  }
  function openMenu(): void {
    releaseStick();
    screen = menuScreen(app, {
      // Done on a sub-screen goes back to the Menu (play-test), not straight to the campus
      kit: () => (screen = kitScreen(app, () => openMenu())),
      bingo: () => (screen = bingoScreen(app, () => openMenu())),
      settings: () => {
        screen = null;
        void app.ui.settingsSheet({ settings: getSettings, change: (k, v) => changeSetting(k, v) }).then(() => {
          if (!disposed && mode === 'walk' && !screen) openMenu();
        });
      },
      setup: () => {
        screen = null;
        openSetup(true);
      },
      install: installEntryVisible() ? () => void openInstallHelp() : null,
      build: getBuildLabel(),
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
          calmToast(`${label(id)}: opening soon.`, 'info', true);
          return;
        }
        visit.guide = id;
        guideT = 0;
        // no "Guide: ..." toast: it sat under Games / Menu over the chip, which already says it
      },
      () => (screen = null),
    );
  }

  // ---------------------------------------------------------------- boot mode
  if (visit.returnDoor && world.doors.get(visit.returnDoor)) {
    const h = world.doors.get(visit.returnDoor)!;
    const id = visit.returnDoor;
    visit.returnDoor = null;
    visit.titleShown = true;
    if ((save.plays[id] ?? 0) === visit.playsBefore) {
      // declined ("Not now"): straight back on the path outside the ring, HUD at once, no
      // re-prompt until the player has walked out of the ring and back
      const pts = doorPts(h.def);
      P.x = pts.E.x;
      P.z = pts.E.z;
      P.h = Math.atan2(h.def.nx, h.def.nz);
      disarm(id);
      mode = 'walk';
      placeCamera(P.x, P.z - LEAD, ZOOM, 0, true);
    } else {
      visit.tried.add(id);
      if (visit.guide === id) visit.guide = null;
      startExit(h);
    }
  } else if (!visit.titleShown) mode = 'title';
  if (!visit.playedAllSent && MINIGAME_IDS.every((id) => (save.plays[id] ?? 0) > 0)) {
    visit.playedAllSent = true;
    events.emit('moment', { key: 'hub:played-all' });
  }

  // ---------------------------------------------------------------- per-frame helpers
  const headV = new THREE.Vector3();
  const camV = new THREE.Vector3();
  const tmpV = new THREE.Vector3();
  let fadeDt = 1 / 60;
  function updateFaders(): void {
    camV.copy(camera.position);
    for (const f of world.faders) {
      const cx = (f.x0 + f.x1) / 2;
      const cz = (f.z0 + f.z1) / 2;
      if (cz < P.z - 3 || Math.abs(cx - P.x) > 16 || cz > P.z + 22 || mode === 'title' || mode === 'setup' || mode === 'enter' || mode === 'exit' || mode === 'busy') {
        f.set(false, fadeDt);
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
      // ... a building or tree south of the player whose top edge reaches above the bottom quarter
      if (!hide && f.z0 > P.z + 0.5) {
        tmpV.set(Math.max(f.x0, Math.min(f.x1, P.x)), f.y1, f.z0).project(camera);
        // (a faded one stays faded a little past the line: no flip-flop as the camera steps)
        if (tmpV.y > (f.faded ? -0.6 : -0.5) && Math.abs(tmpV.x) < (f.faded ? 1.2 : 1.1)) hide = true;
      }
      // ... and anything covering a door that is in view
      for (const d of DOORS) {
        if (hide) break;
        if (Math.abs(d.x - P.x) > 14 || d.z < P.z - 22 || d.z > P.z + 12) continue;
        if (Math.abs(d.x - cx) > (f.x1 - f.x0) / 2 + 2 || cz < d.z - 3) continue;
        headV.set(d.x - d.nx * 1.7, 1.8, d.z - d.nz * 1.7 + 0.2);
        const dcam = tmpV.copy(camV).sub(headV);
        for (let i = 2; i <= 14 && !hide; i++) {
          const k = i * 0.045;
          const x = headV.x + dcam.x * k;
          const y = headV.y + dcam.y * k;
          const z = headV.z + dcam.z * k;
          if (x > f.x0 && x < f.x1 && z > f.z0 && z < f.z1 && y < f.y1) hide = true;
        }
      }
      f.set(hide, fadeDt);
    }
  }

  /** Calm door rings: no spinning gem, no running chevrons, no pulsing; a soft static beam on the target only. */
  function calmMarker(h: DoorHandle, target: boolean): void {
    for (const o of h.marker.root.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh) continue;
      const g = m.geometry.type;
      // ring only: no gem, chevrons or fill disc (one draw call per door on the ground)
      if (g === 'OctahedronGeometry' || g === 'ShapeGeometry' || g === 'CircleGeometry') m.visible = false;
      else if (g === 'CylinderGeometry') {
        m.visible = target;
        (m.material as THREE.MeshBasicMaterial).opacity = 0.16;
      } else if (g === 'PlaneGeometry') m.scale.setScalar(1);
    }
  }

  /**
   * The guide target stays fixed until that game has been played (or the player picks another on
   * the map); only then is the nearest unplayed door chosen. Never re-picked while walking.
   */
  function chooseAutoGuide(): MinigameId {
    const s = loadSave();
    const cur = visit.auto;
    if (cur && isBuilt(cur) && !(s.plays[cur] ?? 0) && !visit.tried.has(cur)) return cur;
    visit.auto = pickNearestGuide(s);
    return visit.auto;
  }
  function pickNearestGuide(s: ReturnType<typeof loadSave>): MinigameId {
    const open = DOORS.filter((d) => isBuilt(d.minigame));
    const pool = open.length ? open : DOORS;
    const unplayed = pool.filter((d) => !(s.plays[d.minigame] ?? 0) && !visit.tried.has(d.minigame));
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
      barkCool = 8;
    }
    if (bubble || mode !== 'walk' || app.ui.modalOpen || screen) return;
    if (barkCool > 0 || doorSignOn) return; // a door sign on screen: no chatter as well
    let best: Speaker | null = null;
    let bd = Infinity;
    for (const sp of speakersFor(npcs, voices)) {
      if (sp.npc && !sp.npc.ch.root.visible) continue; // only NPCs that are drawn speak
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
    if (!b || b.text.length > 64) {
      barkCool = 2;
      return;
    }
    visit.heard.add(b.id);
    say(best.anchor, b.text, key);
    events.emit('bark', { barkId: b.id, text: b.text });
    if (b.moment) events.emit('moment', { key: b.moment as MomentKey });
  }

  // ---------------------------------------------------------------- HUD
  function hudButtons(): void {
    const s = app.frame.uiSafe;
    const left = getSettings().leftHand;
    const { games: mapR, menu: menuR } = hudButtonRects(s, left);
    hudHits = [
      { id: 'hub-map', rect: mapR, label: 'Games', variant: 'secondary', onPress: () => openMap() },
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
    // the guide chip as last drawn (it grows with the name and distance), the edge arrow, the door card
    const chipR = HUD_PROBE.chip ?? { x: s.x, y: s.y, w: 120, h: 20 };
    const out = [R(chipR.x, chipR.y - 2, chipR.w, chipR.h + 4), R(s.x + s.w - 86, s.y, 86, 26)];
    for (const r of [HUD_PROBE.arrow, HUD_PROBE.door]) if (r) out.push(R(r.x - 2, r.y - 2, r.w + 4, r.h + 4));
    out.push(R(s.x + (s.w - 176) / 2, s.y + s.h - (visit.walked ? 40 : 128), 176, visit.walked ? 40 : 128));
    const sr = STICK_RADIUS + 4;
    if (stick.active) out.push(R(stick.cx - sr, stick.cy - sr, sr * 2, sr * 2));
    return out;
  }

  /** The guide arrow at the screen edge: chunky, ink-outlined, the one thing on the HUD that moves. */
  function drawArrow(c: CanvasRenderingContext2D, x: number, y: number, ang: number, bob: number): void {
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const tipX = x + dx * (bob - 2);
    const tipY = y + dy * (bob - 2);
    // head (a wide triangle) and a short shaft, ink first then marker yellow inside
    for (let k = 0; k < 2; k++) {
      const inset = k ? 2 : 0;
      c.fillStyle = k === 0 ? INK : PAL.marker[1];
      for (let i = inset; i <= 14 - inset; i++) {
        const half = Math.round(i * 0.75) - inset;
        for (let j = -half; j <= half; j++) c.fillRect(Math.round(tipX - dx * i - dy * j), Math.round(tipY - dy * i + dx * j), 2, 2);
      }
      for (let i = 14; i <= 24 - inset; i++) {
        for (let j = -4 + inset; j <= 4 - inset; j++) c.fillRect(Math.round(tipX - dx * i - dy * j), Math.round(tipY - dy * i + dx * j), 2, 2);
      }
    }
  }

  function drawHud(c: CanvasRenderingContext2D, _t: number): void {
    const f = app.frame;
    const s = f.uiSafe;
    HUD_PROBE.arrow = null;
    HUD_PROBE.door = null;
    for (const h of hudHits) app.ui.paintHit(c, h);
    // the always-on guide chip
    const gid = visit.guide ?? autoGuide;
    if (gid) {
      const d = DOORS.find((x) => x.minigame === gid)!;
      // the route's real length (its points are not evenly spaced: counting them froze the number)
      let route = 0;
      for (let i = 0; i < guidePath.length; i++) {
        const a = i ? guidePath[i - 1]! : P;
        route += Math.hypot(guidePath[i]!.x - a.x, guidePath[i]!.z - a.z);
      }
      const metres = Math.max(1, Math.round(route || Math.hypot(d.x - P.x, d.z - P.z)));
      // standing in the target's ring: no distance, just what to do
      // never under the Games / Menu buttons; hidden while a panel is open
      const gc = guideChip(s, GUIDE_NAMES[gid] ?? label(gid), Math.hypot(d.x - P.x, d.z - P.z) < PAD_ON_R ? 'Stand still' : `${metres} m`);
      if (!app.ui.modalOpen && !screen) chip(c, gc.rect.x, gc.rect.y, gc.text, { fill: PAL.marker[1], hi: PAL.marker[2], fg: INK });
      tmpV.set(d.x, 1, d.z);
      const pt = projectTo(tmpV, camera, f.ui.W, f.ui.H);
      // past the far plane the door does not project: aim at a point 12 m along the way instead
      const dd = Math.hypot(d.x - P.x, d.z - P.z) || 1;
      const kk = Math.min(1, 12 / dd);
      tmpV.set(P.x + (d.x - P.x) * kk, 1, P.z + (d.z - P.z) * kk);
      const p = pt ?? projectTo(tmpV, camera, f.ui.W, f.ui.H);
      if (p && (!pt || p[0] < s.x + 4 || p[0] > s.x + s.w - 4 || p[1] < s.y + 30 || p[1] > s.y + s.h - 4)) {
        const cx = s.x + s.w / 2;
        const cy = s.y + s.h / 2;
        const ang = Math.atan2(p[1] - cy, p[0] - cx);
        const kx = Math.abs(Math.cos(ang)) > 1e-3 ? (s.w / 2 - 8) / Math.abs(Math.cos(ang)) : 1e9;
        // (top: clear of the Games / Menu buttons and the door card under them)
        const ky = Math.abs(Math.sin(ang)) > 1e-3 ? (s.h / 2 - (Math.sin(ang) < 0 ? 62 : 34)) / Math.abs(Math.sin(ang)) : 1e9;
        const k = Math.min(kx, ky);
        const bob = getSettings().reduceMotion ? 0 : Math.round(Math.sin(_t * 4) * 2 + 2);
        const ax = Math.round(cx + Math.cos(ang) * k);
        const ay = Math.round(cy + Math.sin(ang) * k);
        drawArrow(c, ax, ay, ang, bob);
        HUD_PROBE.arrow = { x: ax - 12, y: ay - 12, w: 24, h: 24 };
      }
    }
    // door card near a door
    // only as the enter prompt, standing in a door's ring (the sign carries the name otherwise)
    let near: DoorDef | null = null;
    // only while actually ON a pad (the play-test hint showed 2.3 m out, and players waited there)
    let nd = PAD_ON_R;
    for (const d of DOORS) {
      const dd = Math.hypot(d.x - P.x, d.z - P.z);
      if (dd < nd) {
        nd = dd;
        near = d;
      }
    }
    const hintOn = !visit.walked && !hintSeen();
    if (near && mode === 'walk') {
      const id = near.minigame;
      const built = isBuilt(id);
      // small and quiet: one line, only right by the door
      // a disarmed pad (just declined, or back from the game) must not say "stand still"
      const armed = pads.get(id)?.armed !== false;
      const txt = !built ? `${label(id)} · opening soon` : armed ? `${label(id)} · stand still to play` : 'Step off and back on to play';
      const w = Math.min(s.w, textWidth(txt) + 12);
      // under the chip and buttons, clear of the thumb, the stick and the awnings at the bottom edge
      const r = { x: Math.floor(s.x + (s.w - w) / 2), y: s.y + 30, w, h: 16 };
      panel(c, r, PAL.paper, { hi: PAL.path[3], lo: PAL.path[1] });
      drawText(c, txt, r.x + 6, r.y + 4, INK);
      HUD_PROBE.door = r;
    }
    // toasts ("Clipped on: ...") sit below the chip and the Games / Menu buttons (24 px), and below
    // the door card while it is up (play-test: the toast was drawn over both at 320 and 390)
    app.ui.toastTop = HUD_PROBE.door ? HUD_PROBE.door.y + HUD_PROBE.door.h + 3 - s.y : 28;
    // the first-walk hint, near the thumb; stays until the player has walked
    if (hintOn && mode === 'walk' && !stick.active && !app.ui.modalOpen && !screen) {
      const cx = Math.round(s.x + s.w / 2);
      const cy = s.y + s.h - 40;
      drawStick(c, cx, cy, cx, cy - 10);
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
    // a plain quick fade (no bars, no flashing)
    c.save();
    c.globalAlpha = Math.max(0, Math.min(1, k));
    c.fillStyle = INK;
    c.fillRect(0, 0, W, H);
    c.restore();
  }

  // ---------------------------------------------------------------- NPC budget
  /** At most NPC_MAX characters drawn, only within NPC_NEAR m; they switch only while off screen. */
  const NPC_MAX = 6;
  const NPC_NEAR = 18;
  const npcMoved = new Map<Npc, number>();
  const npcV = new THREE.Vector3();
  const npcLast = { x: 1e9, z: 1e9 };
  const offScreen = (n: Npc): boolean => {
    npcV.set(n.x, 1, n.z).project(camera);
    return Math.abs(npcV.x) > 1.15 || npcV.y > 1.25 || npcV.y < -1.15;
  };
  function cullNpcs(): void {
    const jump = Math.hypot(P.x - npcLast.x, P.z - npcLast.z) > 6;
    npcLast.x = P.x;
    npcLast.z = P.z;
    if (jump) {
      // a fresh view (start, teleport, back from a game): the nearest few, no fading needed
      let k = 0;
      const order = [...npcs].sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z));
      for (const n of order) {
        const on = k < NPC_MAX && Math.hypot(n.x - P.x, n.z - P.z) < NPC_NEAR;
        n.ch.root.visible = on;
        if (on) {
          k++;
          n.ch.update(clock + n.def.seed * 0.37, 0);
        }
      }
      return;
    }
    let shown = 0;
    for (const n of npcs) if (n.ch.root.visible) shown++;
    for (const n of npcs) {
      const want = Math.hypot(n.x - P.x, n.z - P.z) < NPC_NEAR;
      if (want === n.ch.root.visible || (want && shown >= NPC_MAX) || !offScreen(n)) continue;
      n.ch.root.visible = want;
      shown += want ? 1 : -1;
      if (want) n.ch.update(clock + n.def.seed * 0.37, n.speed);
    }
  }

  // ---------------------------------------------------------------- ?probe=1 perf readout (dev)
  const perf = { calls: 0, tris: 0, ms: 16.7, maxCalls: 0, maxTris: 0 };
  const probeEl = new URLSearchParams(location.search).get('probe') === '1' ? document.createElement('div') : null;
  if (probeEl) {
    probeEl.style.cssText = 'position:fixed;left:4px;bottom:4px;z-index:60;font:11px monospace;color:#fff;background:rgba(0,0,0,.7);padding:2px 4px;pointer-events:none';
    document.body.appendChild(probeEl);
  }
  let probeT = 0;

  // ---------------------------------------------------------------- the scene
  const hub: AppScene = {
    usesGl: true,
    tick(now) {
      const real = now / 1000;
      const dt = last ? Math.min(0.05, real - last) * TIME_SCALE : 0;
      if (last) perf.ms += ((real - last) * 1000 - perf.ms) * 0.05;
      last = real;
      clock += dt;
      const t = clock;
      nowS = t;
      source.update(now);
      world.update(t);
      // a screen that closed itself (Menu -> Resume, a list pick) must not keep the hub modal
      if (screen?.closed) screen = null;
      const modal = app.ui.modalOpen || screen !== null;
      if (barkCool > 0) barkCool -= dt;

      // ---- player movement
      P.speed = 0;
      if (mode === 'walk' && !modal && stick.active) {
        const m = Math.hypot(stick.x, stick.y);
        if (m > 0) {
          // gently slower on a door pad (easy to stop on it); sub-stepped along walls (walkStep)
          const w = walkStep(P.x, P.z, stick.x, stick.y, dt, SPEED);
          const moved = w.moved;
          P.vx = w.vx;
          P.vz = w.vz;
          P.x = w.x;
          P.z = w.z;
          P.h = Math.atan2(stick.x, stick.y);
          P.speed = w.speed;
          visit.walkedDist += moved;
          if (visit.walkedDist > 2 && !visit.walked) {
            visit.walked = true;
            markHintSeen();
          }
        }
      }

      // ---- cutscenes
      let hidden = false;
      let camTX = P.x;
      let camTZ = P.z - LEAD;
      let zoom = mode === 'setup' ? 0.42 : ZOOM;
      if (cut && (mode === 'enter' || mode === 'exit')) {
        const ct = t - cut.t0;
        const h = cut.door;
        const cu = cut;
        zoom = cu.fade ? ZOOM : 1.05;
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
      const push = stepNpcs(npcs, dt, rng, P, mode === 'title', mode !== 'walk');
      if (mode === 'walk' && (push.x || push.z)) {
        const r = resolve(P.x + push.x, P.z + push.z);
        P.x = r.x;
        P.z = r.z;
      }

      // ---- door triggers: walk-in cutscene, or "Opening soon"
      if (mode === 'walk' && !modal) {
        for (const [id, h] of world.doors) {
          // fetch the game's code while the player walks up, so the black gap after the door is short
          if (isBuilt(id) && !warmed.has(id) && Math.hypot(h.def.x - P.x, h.def.z - P.z) < 4) {
            warmed.add(id);
            void loadMinigame(id).catch(() => warmed.delete(id));
          }
        }
        // walk onto the pad and stand (effectively) still 0.4 s; crossing it never opens anything
        const fired = stepPads(pads, P.x, P.z, P.speed, dt);
        const h = fired && world.doors.get(fired.minigame);
        if (h) {
          if (isBuilt(h.def.minigame)) startEnter(h);
          else openingSoon(h);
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
              softTick();
              haptic('light');
              calmToast(kitComplete() ? KIT_COPY.fullSetToast : KIT_COPY.pickupToast.replace('{name}', k.def.name), 'good', true);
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
      const showH = Math.cos(P.h) > -0.3 ? Math.atan2(Math.sin(P.h), Math.cos(P.h) + 0.55) : P.h;
      me.root.rotation.y = Math.round(showH / (Math.PI / 4)) * (Math.PI / 4);
      me.root.visible = !hidden && mode !== 'busy';
      me.update(t, P.speed);
      cullNpcs();
      for (const n of npcs) {
        // only walking characters animate: a standing NPC settles for half a second, then holds still
        if (!n.ch.root.visible) continue;
        if (n.speed > 0.05) npcMoved.set(n, t);
        if (t - (npcMoved.get(n) ?? -9) < 0.5) n.ch.update(t + n.def.seed * 0.37, n.speed); // out of step
      }
      ring.visible = me.root.visible && mode !== 'title' && mode !== 'setup';
      ring.position.set(P.x, 0.125, P.z);
      if (mode === 'walk') visit.pos = { x: P.x, z: P.z, h: P.h };

      // ---- door markers, beacons and boards
      const doorSave = loadSave();
      for (const [id, h] of world.doors) {
        const d = Math.hypot(h.def.x - P.x, h.def.z - P.z);
        const target = id === (visit.guide ?? autoGuide) && mode === 'walk';
        // the ring fills while the player stands on it (0.4 s), full as the door opens
        const pad = pads.get(id)!;
        h.marker.update(t, mode === 'enter' && cut?.door === h ? 1 : pad.armed && d < PAD_ON_R && mode === 'walk' ? Math.max(0.05, Math.min(1, pad.still / PAD_DWELL)) : 0);
        calmMarker(h, target);
        // a beacon of a door behind the player would loom over the bottom of the screen
        h.setBeacon(h.def.z < P.z + 2);
        h.setState(!isBuilt(id) ? 'soon' : (doorSave.plays[id] ?? 0) > 0 ? 'played' : 'open', t, target, getSettings().reduceMotion);
      }

      // ---- camera
      if (mode === 'title') {
        const a = t * 0.05;
        camTX = -2 + 8 * Math.sin(a);
        camTZ = -6 + 8 * Math.sin(a * 0.7);
        zoom = 1.9;
      } else if (mode === 'setup') {
        camTX = P.x;
        camTZ = P.z + (app.frame.ui.H / app.frame.ui.W > 2 ? 2.6 : 1.7);
      }
      placeCamera(camTX, camTZ, zoom, dt);
      me.root.position.set(drawn.x, 0, drawn.z);
      ring.position.set(drawn.x, 0.125, drawn.z);
      fadeDt = dt;
      updateFaders();
      if (CAM_STEPPED && !CAM_LATTICE) app.pipeline.setShift(shift.x, shift.y);
      noSnap.length = 0;
      noSnap.push(me.root);
      for (const n of npcs) noSnap.push(n.ch.root);
      app.pipeline.noSnap = noSnap;
      // the player's ellipse on the render target: faded occluders are cut away there (bake.ts)
      {
        const hole = world.fade.hole.value;
        const pl = app.pipeline;
        if (me.root.visible) {
          camera.updateMatrixWorld();
          let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
          for (const [ox, oy] of [[-0.55, 0], [0.55, 0], [-0.55, 2.7], [0.55, 2.7]] as const) {
            tmpV.set(me.root.position.x + ox, oy, me.root.position.z).project(camera);
            const px = (tmpV.x * 0.5 + 0.5) * pl.renderW;
            const py = (tmpV.y * 0.5 + 0.5) * pl.renderH;
            x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
          }
          hole.set((x0 + x1) / 2, (y0 + y1) / 2, Math.max(2, (x1 - x0) / 2 + 2) * 1.15, Math.max(2, (y1 - y0) / 2 + 2) * 1.15);
        } else hole.set(-1e4, -1e4, 1, 1);
      }
      const mc = app.pipeline.maskClip;
      mc.boxes.value = world.fade.boxes.value;
      mc.tops.value = world.fade.tops.value;
      mc.alphas.value = world.fade.alphas.value;
      app.pipeline.render(scene, camera);
      perf.calls = app.pipeline.perf.calls;
      perf.tris = app.pipeline.perf.tris;
      if (mode === 'walk') {
        perf.maxCalls = Math.max(perf.maxCalls, perf.calls);
        perf.maxTris = Math.max(perf.maxTris, perf.tris);
      }
      if (probeEl && real - probeT > 0.25) {
        probeT = real;
        probeEl.textContent = `calls ${perf.calls} tris ${perf.tris} ${perf.ms.toFixed(1)}ms`;
      }

      // ---- guide (always on)
      if (mode === 'walk') {
        guideT -= dt;
        if (guideT <= 0) {
          guideT = 0.4;
          autoGuide = chooseAutoGuide();
          const gid = visit.guide ?? autoGuide;
          const d = DOORS.find((x) => x.minigame === gid)!;
          guidePath = guideRoute(P.x, P.z, d.x, d.z, 600);
        }
      }

      // ---- labels on the world grid
      const labels: Label[] = [];
      if (mode !== 'setup' && mode !== 'title') {
        // area names live on the map only; the one exception is a small scenery post right beside
        // the player (at most one in view)
        let post: { s: (typeof world.signs)[number]; d: number } | null = null;
        for (const s of world.signs) {
          if (s.style !== 'post') continue;
          s.anchor.getWorldPosition(tmpV);
          const dd = Math.hypot(tmpV.x - P.x, tmpV.z - P.z);
          if (dd < 4.5 && (!post || dd < post.d)) post = { s, d: dd };
        }
        if (post && !bubble) labels.push({ kind: 'post', anchor: post.s.anchor, text: post.s.text, prio: 8 });
        const sv = loadSave();
        // only the nearest door within ~12 m shows its name on its board; within the door card's
        // range (4 m) the card says it instead
        const nearest = doorSignFor(P.x, P.z);
        doorSignOn = nearest !== null;
        for (const [id, h] of world.doors) {
          if (id !== nearest) continue;
          const played = (sv.plays[id] ?? 0) > 0;
          const soon = !isBuilt(id);
          // fixed priority (door order), so labels never swap places from frame to frame
          const order = DOOR_ORDER.indexOf(id);
          labels.push({ kind: 'door', anchor: h.tagAnchor, text: soon ? `${label(id)} · SOON` : played ? `${label(id)} ✓` : label(id), prio: 70 - order, dim: soon, look: DOOR_LOOK[id] });
        }
        // no NPC faction tags: the one bubble sits on its speaker
        if (bubble) labels.push({ kind: 'bubble', anchor: bubble.anchor, text: bubble.text, prio: 100 });
      }
      if (mode === 'walk' && guidePath.length) {
        const crumbs: { x: number; z: number }[] = [];
        for (let i = 4; i < guidePath.length && i < 60; i += 4) crumbs.push(guidePath[i]!);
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
      app.pipeline.noSnap = [];
      app.pipeline.maskClip.tops.value = new Array<number>(MASK_CLIP_SLOTS).fill(-1);
      me.dispose();
      for (const n of npcs) n.ch.dispose();
      world.dispose();
      probeEl?.remove();
      app.ui.setExtraHits([]);
    },
  };
  app.setScene(hub);
  // toasts sit below the guide chip and the Games / Menu buttons (drawHud moves them under the door card)
  app.ui.toastTop = 28;
  (window as unknown as { __natconHub?: unknown }).__natconHub = {
    perf: () => ({ ...perf }),
    state: () => ({ camX: camera.position.x, camZ: camera.position.z, followX: cam.x, followZ: cam.z, drawnX: drawn.x, drawnZ: drawn.z, x: P.x, z: P.z, mode, screen: !!screen, modal: app.ui.modalOpen, walked: visit.walked, guide: visit.guide ?? autoGuide, clock }),
    tp: (x: number, z: number) => {
      const r = resolve(x, z);
      P.x = r.x;
      P.z = r.z;
      placeCamera(P.x, P.z - LEAD, ZOOM, 0, true);
    },
    door: (id: MinigameId) => DOORS.find((d) => d.minigame === id) ?? null,
    /** tests/e2e/smooth.cjs: hold the stick at (x, y) (-1..1, y = south), or release it (null). */
    stick: (x: number | null, y = 0) => {
      if (x === null) {
        stick.active = false;
        stick.x = stick.y = 0;
      } else Object.assign(stick, { active: true, x, y });
    },
    /**
     * tests/e2e/smooth.cjs: where a world point is SHOWN, in device px of the canvas: projected
     * with this frame's camera, snapped to the render target's texel as the vertex snap does, then
     * scaled and moved by the pipeline's sub-texel shift. `player` = the player's drawn chest.
     */
    screen: (x: number | 'player', y = 1, z = 0, ideal = false) => {
      if (x === 'player') {
        tmpV.copy(ideal ? new THREE.Vector3(P.x, 0, P.z) : me.root.position);
        tmpV.y += y;
      } else tmpV.set(x, y, z);
      if (!ideal) return app.pipeline.shownAt(tmpV, camera);
      // where it would be with an unsnapped camera at the true follow position, unsnapped
      const ic = camera.clone();
      ic.position.set(cam.x + CAM_OFF.x * cam.zoom, CAM_OFF.y * cam.zoom, cam.z + CAM_OFF.z * cam.zoom);
      ic.lookAt(cam.x, 0, cam.z);
      ic.updateMatrixWorld();
      const v = tmpV.clone().project(ic);
      const pl = app.pipeline;
      return [(v.x * 0.5 + 0.5) * pl.renderW * pl.grid.s, (-v.y * 0.5 + 0.5) * pl.renderH * pl.grid.s];
    },
  };
  // setScene clears overlays: open the title after it.
  if (mode === 'title') openTitle();
}

/** For the e2e scripts: where the player is and what the hub is doing. */
export function hubDebug(): { pos: typeof visit.pos; walked: boolean } {
  return { pos: visit.pos, walked: visit.walked };
}
