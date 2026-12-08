import type { BingoSquareId, FactionId, KitItemId, MinigameId, MomentKey } from './ids';
import type { MinigameResult } from './minigame';

/**
 * Typed game-wide event bus. Pure (no DOM): usable from the hub, the minigame runner, meta systems
 * (bingo, kit, Numbers, Deposit) and tests. Minigame sims never touch it directly: they report
 * moments, Numbers and Deposit docks in their MinigameResult and the runner publishes them.
 */
export interface GameEvents {
  /** A minigame round started (after the countdown). */
  'minigame:start': { id: MinigameId; seed: number; faction: FactionId };
  /** A minigame round finished with a result (before the result card shows). */
  'minigame:finish': { id: MinigameId; result: MinigameResult; best: number; newBest: boolean };
  /** The player left a minigame back to campus. */
  'minigame:exit': { id: MinigameId };
  /** Something happened; bingo squares listen for these. */
  moment: { key: MomentKey };
  /** Numbers tally went up (R5; saved; only goes up). */
  'numbers:add': { amount: number; total: number; source: string };
  /** Per-visit Deposit was docked (R6; never saved). */
  'deposit:dock': { amount: number; reason: string; remaining: number };
  /** A Lanyard Kit item was clipped on (H6). */
  'kit:collect': { item: KitItemId; count: number };
  /** All twelve kit items collected. */
  'kit:complete': Record<string, never>;
  /** A bingo square ticked (H8). */
  'bingo:tick': { square: BingoSquareId };
  /** A bingo line completed. */
  'bingo:line': { squares: BingoSquareId[] };
  /** A full card: pin awarded and a fresh card dealt. */
  'bingo:full': { cards: number };
  /** An NPC said a line near the player. */
  bark: { barkId: string; text: string };
  /** A settings value changed. */
  'settings:change': { key: string; value: unknown };
  /** The player entered/left a door ring (hub). */
  'door:enter': { minigame: MinigameId };
}

export type GameEventName = keyof GameEvents;
type Handler<K extends GameEventName> = (payload: GameEvents[K]) => void;

export class EventBus {
  private handlers = new Map<GameEventName, Set<Handler<never>>>();

  /** Subscribe; returns an unsubscribe function. */
  on<K extends GameEventName>(name: K, fn: Handler<K>): () => void {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    set.add(fn as Handler<never>);
    return () => set.delete(fn as Handler<never>);
  }

  emit<K extends GameEventName>(name: K, payload: GameEvents[K]): void {
    const set = this.handlers.get(name);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        (fn as Handler<K>)(payload);
      } catch (err) {
        // A broken listener must never break the game loop.
        console.error(`[events] ${name} handler failed`, err);
      }
    }
  }

  clear(): void {
    this.handlers.clear();
  }
}

/** The app-wide bus instance. */
export const events = new EventBus();
