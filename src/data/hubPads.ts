/**
 * Door pads: a pad opens its game only when the player has walked onto it AND stood still for
 * PAD_DWELL seconds. After it fires (or after "Not now", or a return from the game) it stays
 * disarmed until the player has fully left it (PAD_LEAVE_R). Pure and deterministic, so tests can
 * walk across every pad.
 */
import { DOOR_R } from './hub';

export const PAD_R = DOOR_R;
export const PAD_LEAVE_R = PAD_R + 0.6;
export const PAD_DWELL = 0.4;
/** Below this speed (0..1 stick-normalised) the player counts as standing still. */
export const PAD_STILL = 0.15;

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
  if (!st.armed || dist > PAD_R) {
    st.still = 0;
    return false;
  }
  st.still = speed < PAD_STILL ? st.still + dt : 0;
  if (st.still < PAD_DWELL) return false;
  disarmPad(st);
  return true;
}
