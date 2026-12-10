/**
 * Which door's name sign is up: one sign per door, and at most one door at a time (the nearest
 * within SIGN_R). Pure, so tests can sweep the whole campus.
 *
 * Hysteresis: the sign that is up stays up until the player is SIGN_HYST past SIGN_R, and another
 * door takes over only when it is SIGN_HYST nearer. Without it a walker on the line between two
 * doors (or on the 12 m ring) flipped the sign every frame (play-test: Check-in / Chant-off blink).
 */
import { DOORS } from './hub';
import type { MinigameId } from '../sim/ids';

export const SIGN_R = 12;
export const SIGN_HYST = 1.5;

/** Nearest door within maxD; with `prev`, the sign that was up keeps it inside the hysteresis band. */
export function doorSignFor(px: number, pz: number, maxD = SIGN_R, prev: MinigameId | null | undefined = lastSign): MinigameId | null {
  let best: MinigameId | null = null;
  let bd = maxD;
  for (const d of DOORS) {
    const dd = Math.hypot(d.x - px, d.z - pz);
    if (dd < bd) {
      bd = dd;
      best = d.minigame;
    }
  }
  if (prev && prev !== best) {
    const p = DOORS.find((d) => d.minigame === prev);
    const pd = p ? Math.hypot(p.x - px, p.z - pz) : Infinity;
    if (pd < maxD + SIGN_HYST && (best === null || pd < bd + SIGN_HYST)) best = prev;
  }
  lastSign = best;
  return best;
}

/** The sign that was up at the last call (the hub calls once per frame). */
let lastSign: MinigameId | null = null;
export function resetDoorSign(): void {
  lastSign = null;
}
