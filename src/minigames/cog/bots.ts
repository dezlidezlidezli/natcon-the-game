/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * Human-paced: one drag every PACE steps, spread over a few ticks so autoplay looks plausible.
 */
import type { Bot } from '../../sim/minigame';
import type { Pt, Rect } from '../../sim/geom';
import { LAYOUT, wanted, type CogInput, type CogState } from './sim';

type B = Bot<CogState, CogInput>;
const PACE = 90;
const centre = (r: Rect): Pt => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** A whole drag from a to b, all in one tick (keeps bots simple). */
function drag(a: Pt, b: Pt, n = 5): CogInput[] {
  const out: CogInput[] = [{ t: 'down', x: a.x, y: a.y }];
  for (let i = 1; i <= n; i++) out.push({ t: 'move', x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
  out.push({ t: 'up', x: b.x, y: b.y });
  return out;
}
const cog: Pt = { x: LAYOUT.cog.x, y: LAYOUT.cog.y };

/** Plays well: merges duplicates first, then drags wanted sheets into the cog. */
export const win: B = (s, _rng, tick) => {
  if (tick % PACE !== 0 || s.phase !== 'play') return [];
  for (let i = 0; i < 3; i++) {
    const a = s.tray[i];
    if (!a) continue;
    for (let j = 0; j < 3; j++) {
      const b = s.tray[j];
      if (j !== i && b && b.motion === a.motion) return drag(centre(LAYOUT.tray[i]!), centre(LAYOUT.tray[j]!));
    }
  }
  const i = s.tray.findIndex((sh) => sh !== null && wanted(s, sh));
  return i >= 0 ? drag(centre(LAYOUT.tray[i]!), cog) : [];
};

/** Plays badly: drags only the sheets nobody wants into the cog. Lapses. */
export const fail: B = (s, _rng, tick) => {
  if (tick % PACE !== 0 || s.phase !== 'play') return [];
  const i = s.tray.findIndex((sh) => sh !== null && !wanted(s, sh));
  return i >= 0 ? drag(centre(LAYOUT.tray[i]!), cog) : [];
};

/** Does nothing at all. */
export const idle: B = () => [];

/** Random flailing: drags anywhere. Used to check the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 7 !== 0) return [];
  const a = { x: rng.range(0, 180), y: rng.range(0, 288) };
  return drag(a, { x: rng.range(0, 180), y: rng.range(0, 288) }, 3);
};

export const bots = { win, fail, idle, chaos };
