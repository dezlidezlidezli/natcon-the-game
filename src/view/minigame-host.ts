/**
 * Runs one minigame inside the app: tutorial card -> 3-2-1 -> fixed-step play with the shared
 * HUD -> result card (Play again / Back to campus). Owns pacing, input routing, pause (button
 * and auto-pause when backgrounded), fx -> sound/haptics, saving and the meta hooks (Numbers,
 * Deposit, moments, events). Views are rebuilt from state after a WebGL context restore.
 */
import { events } from '../sim/events';
import { createContext } from '../sim/headless';
import type { FactionId, MinigameId, MomentKey } from '../sim/ids';
import { GRADE_LABELS, STEP_DT, type Bot, type MinigameContext, type MinigameResult } from '../sim/minigame';
import { createRng, type Rng } from '../sim/rng';
import { FramePacer } from '../sim/pacer';
import { isCue, play } from '../audio/index';
import { App, type AppScene } from './app';
import { getFrame } from './frame';
import * as draw from './kit/draw';
import { drawHud } from './kit/ui';
import { GestureSource, STICK_RADIUS, type GestureEvent } from './kit/input';
import { haptic } from './kit/haptics';
import { INK, PAL } from './render/palette';
import { drawText, textWidth } from './render/font';
import type { MinigameDef, MinigameView, ViewHost, ViewKit } from './minigame-view';
import { applyResult, session } from './session';
import { changeSetting, getSettings } from './settings';
import { loadSave, updateSave } from './store';
import { clock } from './clock';
import { setPtProvider, type PtScreen } from './playtest';

export interface PlayOptions {
  seed?: number;
  faction?: FactionId;
  /** Skip the tutorial card (harness). */
  skipTutorial?: boolean;
  /** Drive the sim with a bot instead of the player (harness `&autoplay=`). */
  autoplay?: Bot<unknown, unknown> | null;
}

type Phase = 'tutorial' | 'countdown' | 'play' | 'paused' | 'result' | 'exit';

interface Popup {
  x: number;
  y: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
  t0: number;
}

/** Play a minigame; resolves when the player goes back to campus (or chose "Not now"). */
export function playMinigame(app: App, def: MinigameDef, opts: PlayOptions = {}): Promise<'campus' | 'later'> {
  return new Promise((resolve) => {
    const id = def.meta.id as MinigameId;
    const save = loadSave();
    const faction: FactionId = opts.faction ?? save.profile.faction ?? 'unity';
    let seed = opts.seed ?? ((Date.now() ^ 0x9e37) >>> 0) % 1_000_000;
    let phase: Phase = 'tutorial';
    let ctx!: MinigameContext;
    let state: unknown;
    let view: MinigameView<unknown, unknown> | null = null;
    let queue: unknown[] = [];
    let fxLog: [string, Record<string, number | string | boolean> | undefined][] = [];
    let tick = 0;
    let botRng: Rng = createRng(1);
    const pacer = new FramePacer(STEP_DT);
    const popups: Popup[] = [];
    let shakeUntil = 0;
    let shakeK = 0;
    let nowS = 0;

    const kit: ViewKit = {
      draw,
      toast: (text, tone) => app.ui.toast(text, tone ?? 'info'),
      popup: (x, y, text, tone = 'info') => {
        popups.push({ x, y, text, tone, t0: nowS });
        if (popups.length > 8) popups.shift();
      },
      shake: (k = 1) => {
        haptic(k >= 2 ? 'heavy' : 'medium');
        if (getSettings().reduceMotion) return;
        shakeUntil = nowS + 0.25;
        shakeK = Math.min(3, Math.max(1, Math.round(k)));
      },
      cue: (name) => play(name),
      haptic: (k) => haptic(k ?? 'light'),
    };

    const source = new GestureSource(app.root, (e) => onGesture(e), { space: 'stage', stick: def.options?.stick ?? false });

    const host: ViewHost = {
      meta: def.meta,
      get seed() {
        return seed;
      },
      faction,
      look: save.profile.look,
      name: save.profile.name,
      get settings() {
        return getSettings();
      },
      frame: getFrame,
      ctx: app.uiLayer.ctx,
      gl: () => ({ pipeline: app.pipeline, render: (sc, cam) => app.pipeline.render(sc, cam) }),
      stick: source.stick,
      kit,
    };

    function onGesture(e: GestureEvent): void {
      if (phase !== 'play' || !view || app.ui.modalOpen || opts.autoplay) return;
      const out = view.input(e, state as never);
      if (out === null || out === undefined) return;
      if (Array.isArray(out)) queue.push(...out);
      else queue.push(out);
    }

    function newRound(): void {
      view?.dispose();
      ctx = createContext(seed, faction, {
        extraTime: getSettings().extraTime,
        onFx: (name, data) => fxLog.push([name, data]),
      });
      state = def.sim.init(ctx);
      view = def.createView(host);
      queue = [];
      tick = 0;
      botRng = createRng(seed + 1);
      pacer.reset();
    }

    async function startRound(): Promise<void> {
      newRound();
      phase = 'countdown';
      await app.ui.countdown();
      if (phase !== 'countdown') return;
      phase = 'play';
      pacer.reset();
      // A thumb already held through the 3-2-1 must steer at once (play-test finding).
      if (def.options?.stick && source.stick.active) {
        onGesture({ type: 'stick', x: source.stick.x, y: source.stick.y, active: true } as GestureEvent);
      }
      events.emit('minigame:start', { id, seed, faction });
    }

    async function begin(): Promise<void> {
      newRound();
      if (!opts.skipTutorial) {
        const choice = await app.ui.tutorialCard(def.meta);
        updateSave((s) => {
          s.tutorialSeen[id] = true;
        });
        if (choice === 'later') return exit('later');
      }
      await startRound();
    }

    async function pause(): Promise<void> {
      if (phase !== 'play') return;
      phase = 'paused';
      source.releaseAll();
      const choice = await app.ui.pauseSheet({ title: def.meta.title, settings: getSettings, change: (k, v) => changeSetting(k, v) });
      if (phase !== 'paused') return;
      if (choice === 'resume') {
        phase = 'play';
        pacer.reset();
      } else if (choice === 'restart') await startRound();
      else exit('campus');
    }

    async function finish(): Promise<void> {
      phase = 'result';
      app.ui.setExtraHits([]);
      const result: MinigameResult = def.sim.result(state as never);
      const depositBefore = session.deposit;
      const rec = applyResult(id, result);
      const choice = await app.ui.resultCard({
        title: def.meta.title,
        result,
        best: rec.best,
        newBest: rec.newBest,
        numbers: rec.numbers,
        deposit: session.deposit,
        depositBefore,
      });
      if (choice === 'again') {
        seed = (seed + 1) % 1_000_000;
        await startRound();
      } else exit('campus');
    }

    function exit(why: 'campus' | 'later'): void {
      if (phase === 'exit') return;
      phase = 'exit';
      if (clock.stepped) setPtProvider(null);
      events.emit('minigame:exit', { id });
      resolve(why);
    }

    function stepOnce(): void {
      let inputs: unknown[];
      if (opts.autoplay) inputs = opts.autoplay(state as never, botRng, tick);
      else {
        inputs = queue;
        queue = [];
      }
      fxLog = [];
      def.sim.step(state as never, inputs as never, ctx);
      tick++;
      for (const [name, data] of fxLog) {
        if (name === 'moment' && typeof data?.key === 'string') events.emit('moment', { key: data.key as MomentKey });
        if (isCue(name)) {
          play(name);
          if (name === 'bad' || name === 'good') haptic('medium');
          if (name === 'win' || name === 'lose') haptic('heavy');
        }
        view?.fx?.(name, data, state as never);
      }
    }

    const scene: AppScene = {
      usesGl: def.options?.gl ?? false,
      tick(now) {
        nowS = now / 1000;
        source.update(now);
        if (phase === 'play' && !app.ui.modalOpen) {
          const steps = pacer.frame(nowS);
          for (let i = 0; i < steps && phase === 'play'; i++) {
            stepOnce();
            if (def.sim.done(state as never)) {
              void finish();
              break;
            }
          }
        }
        const f = getFrame();
        const c = app.uiLayer.ctx;
        // backdrop
        if (!scene.usesGl) {
          c.fillStyle = def.options?.backdrop ?? PAL.ui.chip;
          c.fillRect(0, 0, app.uiLayer.W, app.uiLayer.H);
        }
        // stage
        let sx = 0;
        let sy = 0;
        if (nowS < shakeUntil) {
          // a chunky 8 Hz shake: at 40 Hz it beat against the display refresh and read as a strobe
          sx = (Math.floor(nowS * 16) % 2 ? 1 : -1) * shakeK;
          sy = (Math.floor(nowS * 12) % 2 ? 1 : -1) * Math.max(0, shakeK - 1);
        }
        c.save();
        c.setTransform(1, 0, 0, 1, f.stage.x + sx, f.stage.y + sy);
        if (view && state !== undefined) view.render(state as never, phase === 'play' ? pacer.alpha : 1, nowS);
        // Behind the tutorial and result cards only the scene shows: the minigame's own 2D layer
        // (pinned instruction, counter, ghost hand, tags) would repeat the card's words, so it is
        // wiped here (the 3D layer is a separate canvas and stays). Views paint 3D and 2D in one
        // render() call, so wiping afterwards needs no change in any minigame.
        const cardUp = phase === 'tutorial' || phase === 'result';
        if (cardUp) {
          c.setTransform(1, 0, 0, 1, 0, 0);
          if (scene.usesGl) c.clearRect(0, 0, app.uiLayer.W, app.uiLayer.H);
          else {
            c.fillStyle = def.options?.backdrop ?? PAL.ui.chip;
            c.fillRect(0, 0, app.uiLayer.W, app.uiLayer.H);
          }
          c.setTransform(1, 0, 0, 1, f.stage.x + sx, f.stage.y + sy);
          popups.length = 0;
        }
        // popups (stepped rise)
        for (let i = popups.length - 1; i >= 0; i--) {
          const p = popups[i] as Popup;
          const age = nowS - p.t0;
          if (age > 0.9) {
            popups.splice(i, 1);
            continue;
          }
          const dy = Math.floor(age * 8) * 2;
          const col = p.tone === 'good' ? PAL.flyer[4] : p.tone === 'bad' ? PAL.flyer[0] : PAL.paper;
          // keep the whole popup on the stage (popups near an edge used to run off screen)
          const pw = textWidth(p.text);
          const px = Math.max(2, Math.min(f.stage.w - pw - 2, Math.round(p.x - pw / 2)));
          const py = Math.max(2, Math.min(f.stage.h - 9, Math.round(p.y - 10 - dy)));
          drawText(c, p.text, px, py, col, { outline: INK });
        }
        c.restore();
        // virtual stick
        if (def.options?.stick && source.stick.active && !cardUp) drawStick(c, source.stick.cx, source.stick.cy, source.stick.kx, source.stick.ky);
        // HUD
        if (phase === 'play' || phase === 'paused' || phase === 'countdown') {
          const pauseHit = drawHud(c, f, def.sim.hud(state as never), {
            leftHand: getSettings().leftHand,
            onPause: () => void pause(),
          });
          app.ui.setExtraHits(phase === 'play' ? [pauseHit] : []);
          app.ui.paintHit(c, pauseHit);
        } else app.ui.setExtraHits([]);
      },
      pause() {
        source.releaseAll();
        if (phase === 'play') void pause();
      },
      resume() {
        pacer.reset();
      },
      contextRestored() {
        // GPU resources are gone: rebuild the view from state.
        view?.dispose();
        view = def.createView(host);
      },
      dispose() {
        source.dispose();
        view?.dispose();
        view = null;
        app.ui.setExtraHits([]);
      },
    };
    app.setScene(scene);
    // Play-test harness (`?step=1` only): report what the host knows to window.__ncState().
    if (clock.stepped) {
      const screens: Record<Phase, PtScreen> = { tutorial: 'intro', countdown: 'intro', play: 'playing', paused: 'paused', result: 'result', exit: 'hub' };
      setPtProvider(() => {
        const hud = state !== undefined ? def.sim.hud(state as never) : null;
        const out = { screen: screens[phase], minigame: id as string, phase, timeLeft: hud?.timeLeft == null ? null : Math.round(hud.timeLeft * 1000) / 1000, score: hud?.score ?? null, status: hud?.status };
        if (phase !== 'result') return out;
        const r = def.sim.result(state as never);
        const order = ['lapsed', 'amended', 'carried', 'unanimous'];
        return { ...out, result: { stars: Math.max(0, order.indexOf(r.grade)), grade: r.grade, label: r.gradeLabel ?? GRADE_LABELS[r.grade], score: r.score, quip: r.quip } };
      });
    }
    void begin();
  });
}

/** Stick base and knob sprites, painted once per radius (the per-pixel circles cost thousands of
 * fillRects a frame). */
const stickSprites = new Map<string, HTMLCanvasElement>();
function stickSprite(kind: 'base' | 'knob', R: number): HTMLCanvasElement {
  const key = `${kind}${R}`;
  let c = stickSprites.get(key);
  if (c) return c;
  const r = kind === 'base' ? R + 3 : 10;
  c = document.createElement('canvas');
  c.width = c.height = r * 2 + 1;
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  if (kind === 'base') paintStickBase(g, r, r, R);
  else paintStickKnob(g, r, r);
  stickSprites.set(key, c);
  return c;
}

/** The floating stick, drawn in the house style (from the reference HUD). */
export function drawStick(c: CanvasRenderingContext2D, cx: number, cy: number, kx: number, ky: number): void {
  const R = STICK_RADIUS;
  const b = stickSprite('base', R);
  const k = stickSprite('knob', R);
  if (c.imageSmoothingEnabled) c.imageSmoothingEnabled = false;
  c.drawImage(b, Math.round(cx) - (b.width >> 1), Math.round(cy) - (b.height >> 1));
  c.drawImage(k, Math.round(kx) - (k.width >> 1), Math.round(ky) - (k.height >> 1));
}

function disc(c: CanvasRenderingContext2D, x0: number, y0: number, r: number, col: string): void {
  c.fillStyle = col;
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * 0.8) c.fillRect(x0 + x, y0 + y, 1, 1);
}
function circle(c: CanvasRenderingContext2D, x0: number, y0: number, r: number, col: string, th = 1): void {
  c.fillStyle = col;
  for (let y = -r - 1; y <= r + 1; y++) {
    for (let x = -r - 1; x <= r + 1; x++) {
      const d = Math.hypot(x, y);
      if (d <= r + 0.5 && d > r + 0.5 - th) c.fillRect(x0 + x, y0 + y, 1, 1);
    }
  }
}
function paintStickBase(c: CanvasRenderingContext2D, cx: number, cy: number, R: number): void {
  disc(c, cx, cy, R, 'rgba(23,18,14,.35)');
  circle(c, cx, cy, R + 1, INK, 1);
  circle(c, cx, cy, R, PAL.paper, 2);
  circle(c, cx, cy, R - 2, INK, 1);
}
function paintStickKnob(c: CanvasRenderingContext2D, kx: number, ky: number): void {
  disc(c, kx, ky, 9, INK);
  disc(c, kx, ky, 8, PAL.concrete[2]);
  disc(c, kx - 1, ky - 1, 6, PAL.path[3]);
}
