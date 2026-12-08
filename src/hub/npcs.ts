/**
 * Wandering big-head NPCs and bodiless voices, with soft collision (nobody overlaps the player or
 * each other, nobody loiters in a door lane) and location-aware barks from the content bank.
 */
import * as THREE from 'three';
import { BARKS, type Bark } from '../data/content/barks';
import { CONTENT } from '../data/content/index';
import { DOORS, NPCS, VOICES, BODY_R, moveBody, resolve, isBlocked, type NpcDef, type VoiceDef } from '../data/hub';
import type { FactionId } from '../sim/ids';
import { createRng, type Rng } from '../sim/rng';
import { makeCharacter, type Character } from '../view/render/characters';
import { PAL } from '../view/render/palette';
import type { TagSpec } from '../view/render/looks';
import { lastRound } from './meta';

export interface Npc {
  def: NpcDef;
  ch: Character;
  x: number;
  z: number;
  tx: number;
  tz: number;
  wait: number;
  speed: number;
  heading: number;
  saidLanyard: boolean;
}

export interface Voice {
  def: VoiceDef;
  anchor: THREE.Object3D;
}

export interface Speaker {
  speaker: string;
  loc: string;
  x: number;
  z: number;
  anchor: THREE.Object3D;
  npc?: Npc;
}

const FACTION_KINDS = new Set(['left', 'unity', 'salt', 'grassroots', 'regional', 'observer', 'media', 'liberal']);

/** "Do. You. Fight?" is a Chant-off line only (owner ruling); the hub never says it. */
const banned = (text: string): boolean => /do\.? you\.? fight/i.test(text);

const AUDIENCE = new Map(CONTENT.barks.map((b) => [b.id, b.toFactions]));

/** Lanes in front of doors where NPCs may not stand (marker and exit point). */
const LANES = DOORS.flatMap((d) => [
  { x: d.x, z: d.z, r: 2.3 },
  { x: (d.x + d.exitX) / 2, z: (d.z + d.exitZ) / 2, r: 1.8 },
  { x: d.exitX, z: d.exitZ, r: 1.4 },
]);

function outOfLanes(x: number, z: number): { x: number; z: number } {
  for (const l of LANES) {
    const dx = x - l.x;
    const dz = z - l.z;
    const d = Math.hypot(dx, dz);
    if (d < l.r) {
      if (d < 1e-4) return { x: l.x + l.r, z };
      x = l.x + (dx / d) * l.r;
      z = l.z + (dz / d) * l.r;
    }
  }
  return { x, z };
}
const inLane = (x: number, z: number): boolean => LANES.some((l) => Math.hypot(x - l.x, z - l.z) < l.r);

export function speakerOf(n: NpcDef): string {
  if (n.speaker) return n.speaker;
  if (FACTION_KINDS.has(n.kind)) return n.kind;
  if (n.kind === 'guard') return 'security';
  return n.kind;
}

/** Character shadows sit above the hub's tallest ground layer (apron, 0.07 m): at the default
 * height they vanished under paths and aprons and popped back on grass. */
export const HUB_SHADOW_Y = 0.075;

export function makeNpcs(scene: THREE.Scene, seed: number): Npc[] {
  return NPCS.map((def) => {
    const tag: TagSpec | string | undefined = def.tag ? { text: def.tag, bg: def.kind === 'delegate' ? PAL.ui.chip : PAL.ui.chip, fg: PAL.paper } : undefined;
    const ch = makeCharacter({ kind: def.kind, seed: def.seed + seed, pose: def.pose ?? 'idle', tag, shadowY: HUB_SHADOW_Y });
    const p = outOfLanes(def.x, def.z);
    ch.root.position.set(p.x, 0, p.z);
    scene.add(ch.root);
    return { def, ch, x: p.x, z: p.z, tx: p.x, tz: p.z, wait: 1 + (def.seed % 4), speed: 0, heading: (def.seed % 6) - 3, saidLanyard: false };
  });
}

export function makeVoices(scene: THREE.Scene): Voice[] {
  return VOICES.map((def) => {
    const a = new THREE.Object3D();
    a.position.set(def.x, def.y, def.z);
    scene.add(a);
    return { def, anchor: a };
  });
}

const NPC_R = 0.42;

/** Step NPCs: wander, avoid each other and the player, keep door lanes clear. Returns the player push. */
export function stepNpcs(npcs: Npc[], dt: number, rng: Rng, player: { x: number; z: number }, frozen: boolean): { x: number; z: number } {
  let pushX = 0;
  let pushZ = 0;
  for (const n of npcs) {
    let vx = 0;
    let vz = 0;
    if (!frozen && n.def.roam > 0) {
      const dx = n.tx - n.x;
      const dz = n.tz - n.z;
      const d = Math.hypot(dx, dz);
      if (n.wait > 0) n.wait -= dt;
      else if (d < 0.2) {
        n.wait = rng.range(4, 10); // calm: mostly standing
        for (let k = 0; k < 6; k++) {
          const a = rng.range(0, Math.PI * 2);
          const r = rng.range(0.5, n.def.roam);
          const tx = n.def.x + Math.cos(a) * r;
          const tz = n.def.z + Math.sin(a) * r;
          if (!isBlocked(tx, tz, NPC_R + 0.1) && !inLane(tx, tz)) {
            n.tx = tx;
            n.tz = tz;
            break;
          }
        }
      } else {
        const sp = 0.7; // a slow stroll
        vx = (dx / d) * sp;
        vz = (dz / d) * sp;
      }
    }
    // stop and face the player when they are close
    const pd = Math.hypot(player.x - n.x, player.z - n.z);
    if (pd < 2.6) {
      vx = 0;
      vz = 0;
      n.heading = Math.atan2(player.x - n.x, player.z - n.z);
    } else if (vx || vz) n.heading = Math.atan2(vx, vz);
    let p = moveBody(n.x, n.z, vx * dt, vz * dt, NPC_R);
    // soft separation from other NPCs
    for (const o of npcs) {
      if (o === n) continue;
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      const d = Math.hypot(dx, dz);
      const min = NPC_R * 2 + 0.1;
      if (d < min && d > 1e-4) {
        const k = ((min - d) / d) * 0.5;
        p = { x: p.x + dx * k, z: p.z + dz * k };
      }
    }
    // the player pushes NPCs aside and is held back a little
    {
      const dx = p.x - player.x;
      const dz = p.z - player.z;
      const d = Math.hypot(dx, dz);
      const min = NPC_R + BODY_R + 0.05;
      if (d < min) {
        const ux = d > 1e-4 ? dx / d : 1;
        const uz = d > 1e-4 ? dz / d : 0;
        const over = min - d;
        p = { x: p.x + ux * over * 0.6, z: p.z + uz * over * 0.6 };
        pushX -= ux * over * 0.4;
        pushZ -= uz * over * 0.4;
      }
    }
    p = outOfLanes(p.x, p.z);
    p = resolve(p.x, p.z, NPC_R);
    n.speed = Math.min(1, Math.hypot(p.x - n.x, p.z - n.z) / Math.max(dt, 1e-3) / 2.2);
    n.x = p.x;
    n.z = p.z;
    n.ch.root.position.set(n.x, 0, n.z);
    // stepped turning (8 directions)
    n.ch.root.rotation.y = Math.round(n.heading / (Math.PI / 4)) * (Math.PI / 4);
  }
  return { x: pushX, z: pushZ };
}

// ------------------------------------------------------------------ barks

export interface BarkPick {
  bark: Bark;
  speaker: Speaker;
}

/**
 * Pick a line for a speaker near the player, or null. Prefers lines not heard this visit and
 * lines tied to this place or this player.
 */
export function pickBark(sp: Speaker, ctx: { faction: FactionId; heard: Set<string>; npcs: Npc[]; now: number; rng: Rng }): Bark | null {
  const recent = lastRound.id !== null && ctx.now - lastRound.at < 30;
  const cands: { b: Bark; w: number }[] = [];
  for (const b of BARKS as readonly Bark[]) {
    if (b.speaker !== sp.speaker || banned(b.text)) continue;
    let w = 1;
    switch (b.context) {
      case 'idle':
        break;
      case 'location':
        if (b.location !== sp.loc) continue;
        w = 3;
        break;
      case 'sameFaction':
      case 'rivalFaction':
      case 'toMedia':
      case 'toObserver': {
        const to = AUDIENCE.get(b.id);
        if (!to || !to.includes(ctx.faction)) continue;
        w = 2;
        break;
      }
      case 'afterWin':
        if (!recent || !lastRound.won) continue;
        w = 5;
        break;
      case 'afterLose':
        if (!recent || lastRound.won) continue;
        w = 5;
        break;
      default:
        continue;
    }
    if (b.near && !ctx.npcs.some((n) => n.def.kind === b.near && Math.hypot(n.x - sp.x, n.z - sp.z) < 9)) continue;
    if (ctx.heard.has(b.id)) w *= 0.08;
    cands.push({ b, w });
  }
  if (!cands.length) return null;
  const total = cands.reduce((s, c) => s + c.w, 0);
  let r = ctx.rng.range(0, total);
  for (const c of cands) {
    r -= c.w;
    if (r <= 0) return c.b;
  }
  return (cands[cands.length - 1] as { b: Bark }).b;
}

export function speakersFor(npcs: Npc[], voices: Voice[]): Speaker[] {
  return [
    ...npcs.map((n) => ({ speaker: speakerOf(n.def), loc: n.def.loc, x: n.x, z: n.z, anchor: n.ch.anchor, npc: n })),
    ...voices.map((v) => ({ speaker: v.def.speaker, loc: v.def.loc, x: v.def.x, z: v.def.z, anchor: v.anchor })),
  ];
}

export { createRng };
