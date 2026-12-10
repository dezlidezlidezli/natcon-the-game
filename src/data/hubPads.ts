/**
 * Door pads: a pad opens its game only when the player has walked onto it AND stood still for
 * PAD_DWELL seconds. After it fires (or after "Not now", or a return from the game) it stays
 * disarmed until the player has fully left it (PAD_LEAVE_R). Pure and deterministic, so tests can
 * walk across every pad.
 */
import { BODY_R, DOORS, DOOR_R, PAD_RING_R, moveBody, type DoorDef } from './hub';
import type { MinigameId } from '../sim/ids';

/** The drawn pad (the marker ring's walk-on area). */
export const PAD_R = DOOR_R;
export { PAD_RING_R };
/**
 * The player is ON a pad while their feet are on the drawn ring: body centre within the ring's
 * outer edge plus most of a body radius. (Play-test: a tester stood with the character's feet on
 * the ring for 4.5 s and nothing opened: only a body centre inside PAD_R used to count, and a
 * walk-up stops 1.6-1.7 m out.)
 */
export const PAD_ON_R = PAD_RING_R + BODY_R * 0.6;
/** A disarmed pad re-arms once the player has stepped clearly off it. */
export const PAD_LEAVE_R = PAD_ON_R + 0.5;
export const PAD_DWELL = 0.4;
/** Below this speed (0..1 of full walking speed) the player counts as standing still. */
export const PAD_STILL = 0.15;
/** Speed factor while on a pad: small steps onto a pad are easy to stop. */
export const PAD_SLOW = 0.6;

export interface PadState {
  armed: boolean;
  still: number;
}

export const newPad = (): PadState => ({ armed: true, still: 0 });

/** Disarm a pad (it fired, or the player declined / came back from the game). */
export function disarmPad(st: PadState): void {
  st.armed = false;
  st.still = 0;
}

/** Advance one pad by dt; true when it fires this step. */
export function stepPad(st: PadState, dist: number, speed: number, dt: number): boolean {
  if (dist > PAD_LEAVE_R) {
    st.armed = true;
    st.still = 0;
    return false;
  }
  if (!st.armed || dist > PAD_ON_R) {
    st.still = 0;
    return false;
  }
  st.still = speed < PAD_STILL ? st.still + dt : 0;
  if (st.still < PAD_DWELL) return false;
  disarmPad(st);
  return true;
}

/**
 * Advance every door's pad for one walking frame (the hub calls this only in walk mode with no
 * card or panel up). Returns the door that fires, or null. At most one fires per frame.
 */
export function stepPads(states: ReadonlyMap<MinigameId, PadState>, x: number, z: number, speed: number, dt: number): DoorDef | null {
  for (const d of DOORS) {
    const st = states.get(d.minigame);
    if (st && stepPad(st, Math.hypot(d.x - x, d.z - z), speed, dt)) return d;
  }
  return null;
}

/**
 * Is (x, z) inside any door pad's inner area (PAD_R)? The walking slow-down applies there only;
 * the trigger (PAD_ON_R) reaches further out, to the drawn ring under the feet.
 */
export function onAnyPad(x: number, z: number): boolean {
  for (const d of DOORS) if (Math.hypot(d.x - x, d.z - z) < PAD_R) return true;
  return false;
}

export interface WalkStep {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Ground distance actually covered this step (m). */
  moved: number;
  /** Speed actually covered, 0..1 of `fullSpeed` (what the pads read). */
  speed: number;
}

/**
 * One player walking step (the hub's, pure): stick (sx, sy) already shaped 0..1, slower on a pad,
 * sub-stepped (<= 3 cm a step) so sliding along walls follows the same path at 30, 60 and 120 Hz.
 */
export function walkStep(x: number, z: number, sx: number, sy: number, dt: number, fullSpeed: number): WalkStep {
  const m = Math.hypot(sx, sy);
  if (!(m > 0) || !(dt > 0)) return { x, z, vx: 0, vz: 0, moved: 0, speed: 0 };
  const sp = Math.min(1, m) * fullSpeed * (onAnyPad(x, z) ? PAD_SLOW : 1);
  const vx = (sx / m) * sp;
  const vz = (sy / m) * sp;
  const subs = Math.max(1, Math.ceil((sp * dt) / 0.03));
  let n = { x, z };
  for (let i = 0; i < subs; i++) n = moveBody(n.x, n.z, (vx * dt) / subs, (vz * dt) / subs);
  const moved = Math.hypot(n.x - x, n.z - z);
  return { x: n.x, z: n.z, vx: (n.x - x) / dt, vz: (n.z - z) / dt, moved, speed: Math.min(1, moved / dt / fullSpeed) };
}
