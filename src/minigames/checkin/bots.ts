/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's inputs. Keep them human-paced (an action every
 * few steps) so autoplay looks plausible on screen.
 */
import type { Bot } from '../../sim/minigame';
import type { Pt } from '../../sim/geom';
import { LAYOUT, shadeRect, topItemAt, type BagItem, type CheckinInput, type CheckinState } from './sim';

type B = Bot<CheckinState, CheckinInput>;
const center = (r: { x: number; y: number; w: number; h: number }): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const PACE = 12; // steps between actions

/** Drag from a to b in a few move steps, all in one tick (keeps bots simple). */
function drag(a: Pt, b: Pt, n = 6): CheckinInput[] {
  const out: CheckinInput[] = [{ t: 'down', x: a.x, y: a.y }];
  for (let i = 1; i <= n; i++) out.push({ t: 'move', x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
  out.push({ t: 'up', x: b.x, y: b.y });
  return out;
}
const tap = (p: Pt): CheckinInput[] => [{ t: 'down', x: p.x, y: p.y }, { t: 'up', x: p.x, y: p.y }];

/** Uncover `target` (drag whatever is on top of its centre away), then tap it. */
function dig(s: Readonly<CheckinState>, target: BagItem): CheckinInput[] {
  const c = center(target);
  const top = topItemAt(s, c);
  if (!top || top.id === target.id) return tap(c);
  // Drop the covering item on the far side of the bag from the target.
  const bag = LAYOUT.bag;
  const to = { x: c.x < bag.x + bag.w / 2 ? bag.x + bag.w - top.w / 2 + 4 : bag.x + top.w / 2 - 4, y: c.y < bag.y + bag.h / 2 ? bag.y + bag.h - 6 : bag.y + 6 };
  const grab = { x: c.x, y: c.y };
  return drag(grab, { x: to.x + (grab.x - center(top).x), y: to.y + (grab.y - center(top).y) });
}

function handover(s: Readonly<CheckinState>): CheckinInput[] {
  if (s.step === 'sleeve') return drag(center(s.idCard), center(LAYOUT.sleeve));
  if (s.step === 'cash') return drag(center(s.cash), center(LAYOUT.tray));
  // Trace the signature along its path.
  const path = s.signPath;
  const out: CheckinInput[] = [{ t: 'down', x: path[0]!.x, y: path[0]!.y }];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    for (let k = 1; k <= 4; k++) out.push({ t: 'move', x: a.x + ((b.x - a.x) * k) / 4, y: a.y + ((b.y - a.y) * k) / 4 });
  }
  const last = path[path.length - 1]!;
  out.push({ t: 'up', x: last.x, y: last.y });
  return out;
}

/** Plays well: stays in the shade, drinks the OJ, digs out the real $50, signs neatly. */
export const win: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  if (s.phase === 'wait') {
    if (s.ojState === 'offered') return tap(center(LAYOUT.oj));
    const shade = shadeRect(s);
    const x = shade.x + shade.w * 0.4;
    return [{ t: 'down', x, y: LAYOUT.queueY }, { t: 'up', x, y: LAYOUT.queueY }];
  }
  if (s.phase === 'bag') {
    const real = s.items.find((i) => i.kind === 'n50' && !i.taken);
    return real ? dig(s, real) : [];
  }
  if (s.phase === 'handover') return handover(s);
  return [];
};

/** Pays with three twenties: finishes, with the joke grade. */
export const twenties: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  if (s.phase === 'bag') {
    const t = s.items.find((i) => i.kind === 'n20' && !i.taken);
    return t ? dig(s, t) : [];
  }
  if (s.phase === 'handover') return handover(s);
  return [];
};

/** Plays badly: stands in the sun, grabs every decoy, then gives up. Lapses. */
export const fail: B = (s, _rng, tick) => {
  if (tick % PACE !== 0) return [];
  if (s.phase === 'bag') {
    const decoy = s.items.find((i) => (i.kind === 'n5' || i.kind === 'fake50' || i.kind === 'corner') && !i.rejected);
    return decoy ? dig(s, decoy) : [];
  }
  return [];
};

/** Random flailing: taps and drags anywhere. Used to check the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 5 !== 0) return [];
  const a = { x: rng.range(0, 180), y: rng.range(0, 288) };
  return rng.chance(0.5) ? tap(a) : drag(a, { x: rng.range(0, 180), y: rng.range(0, 288) }, 3);
};

export const bots = { win, fail, twenties, chaos };
