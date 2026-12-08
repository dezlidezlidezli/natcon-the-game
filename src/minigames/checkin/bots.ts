/**
 * Scripted players for headless tests and the `&autoplay=<name>` harness flag.
 * A bot sees the state and returns this step's inputs. Drags are spread over several steps
 * (down, a dozen moves, up) so autoplay looks like a real thumb on screen.
 */
import type { Bot } from '../../sim/minigame';
import type { Pt } from '../../sim/geom';
import { LAYOUT, centre, isClutter, isCorrect, target, type CheckinInput, type CheckinState, type Item } from './sim';

type B = Bot<CheckinState, CheckinInput>;

const PACE = 54; // steps per drag
const MOVES = 30;

/** Where the held item goes: the desk if `offer` says so, else flung out over the nearer side. */
function dragger(choose: (s: Readonly<CheckinState>) => Item | undefined, offer: (s: Readonly<CheckinState>, it: Item) => boolean): B {
  return (s, _rng, tick) => {
    const k = tick % PACE;
    if (k === 0) {
      if (s.beat > 0 || s.phase !== 'dig') return [];
      // Press on the wanted thing's centre: that grabs it, or whatever lies on top of it.
      const it = choose(s);
      const p = it && centre(it);
      return p ? [{ t: 'down', x: p.x, y: p.y }] : [];
    }
    if (s.held < 0 || k > MOVES + 1) return [];
    const it = s.items.find((i) => i.id === s.held);
    if (!it) return [];
    const a: Pt = { x: s.ptr.x0, y: s.ptr.y0 };
    const dc = centre(LAYOUT.desk);
    const b: Pt = offer(s, it) ? { x: dc.x - it.w / 2 + s.grabDx, y: dc.y - it.h / 2 + s.grabDy } : { x: a.x < 90 ? -12 : 192, y: a.y };
    const f = Math.min(1, k / MOVES);
    const p = { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    return k <= MOVES ? [{ t: 'move', ...p }] : [{ t: 'up', ...p }];
  };
}

/** Plays well: digs straight to the right thing and hands it over. */
export const win: B = dragger((s) => target(s), (s, it) => isCorrect(s, it));

/** Pays with three twenties: finishes, with the joke grade. */
export const twenties: B = dragger(
  (s) => s.items.find((i) => i.kind === 'n20x3' && i.state === 'ready') ?? target(s),
  (s, it) => it.kind === 'n20x3' || isCorrect(s, it),
);

/** Plays badly: digs out every wrong note and offers it, then gives up. Lapses. */
export const fail: B = dragger(
  (s) => s.items.find((i) => i.state === 'ready' && !i.rejected && !isClutter(i.kind) && i.kind !== 'n20x3' && !isCorrect(s, i)),
  (_s, it) => !isClutter(it.kind),
);

/** Offers the empty lanyard sleeve once (instead of the ID), then plays well. */
export const sleeve: B = dragger(
  (s) => s.items.find((i) => i.kind === 'sleeve' && i.state === 'ready' && !i.rejected) ?? target(s),
  (s, it) => it.kind === 'sleeve' || isCorrect(s, it),
);

/** Random flailing: taps, drags and flicks anywhere. Checks the sim never throws or hangs. */
export const chaos: B = (_s, rng, tick) => {
  if (tick % 5 !== 0) return [];
  const a = { x: rng.range(0, 180), y: rng.range(0, 288) };
  const b = { x: rng.range(-20, 200), y: rng.range(0, 300) };
  return rng.chance(0.3)
    ? [{ t: 'down', ...a }, { t: 'up', ...a }]
    : [{ t: 'down', ...a }, { t: 'move', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, { t: 'move', ...b }, { t: 'up', ...b }];
};

export const bots = { win, fail, twenties, sleeve, chaos };
