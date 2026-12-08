/**
 * Which door's name sign is up: one sign per door, and at most one door at a time (the nearest
 * within SIGN_R). Pure, so tests can sweep the whole campus.
 */
import { DOORS } from './hub';
import type { MinigameId } from '../sim/ids';

export const SIGN_R = 12;

export function doorSignFor(px: number, pz: number, maxD = SIGN_R): MinigameId | null {
  let best: MinigameId | null = null;
  let bd = maxD;
  for (const d of DOORS) {
    const dd = Math.hypot(d.x - px, d.z - pz);
    if (dd < bd) {
      bd = dd;
      best = d.minigame;
    }
  }
  return best;
}
