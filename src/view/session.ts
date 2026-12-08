/**
 * Per-visit session state and the meta hooks a finished round feeds (R5 Numbers, R6 Deposit,
 * moments for bingo). The Deposit lives in memory only and is never saved.
 */
import { events } from '../sim/events';
import type { MinigameId } from '../sim/ids';
import { numbersForScore, type MinigameResult } from '../sim/minigame';
import { recordRound } from '../sim/save';
import { flushSave, updateSave } from './store';

export const DEPOSIT_START = 50;

export const session = {
  /** R6: dollars left of this visit's $50 deposit. */
  deposit: DEPOSIT_START,
  docks: [] as { amount: number; reason: string }[],
  /** Rounds finished this visit. */
  rounds: 0,
};

/** Dock the Deposit (never below $0) and publish it. */
export function dockDeposit(amount: number, reason: string): void {
  const a = Math.max(0, Math.round(amount));
  session.deposit = Math.max(0, session.deposit - a);
  session.docks.push({ amount: a, reason });
  events.emit('deposit:dock', { amount: a, reason, remaining: session.deposit });
}

/** Add to the Numbers tally (saved; only goes up) and publish it. */
export function addNumbers(amount: number, source: string): void {
  const a = Math.max(0, Math.round(amount));
  if (!a) return;
  const s = updateSave((sv) => {
    sv.numbers += a;
  });
  events.emit('numbers:add', { amount: a, total: s.numbers, source });
}

/**
 * Apply a finished round: personal best, plays, Numbers, Deposit docks, moments, events.
 * Returns the best and whether this was a new best.
 */
export function applyResult(id: MinigameId, result: MinigameResult): { best: number; newBest: boolean; numbers: number } {
  const numbers = result.numbers ?? numbersForScore(result.score);
  let rec = { best: result.score, newBest: true };
  const s = updateSave((sv) => {
    rec = recordRound(sv, id, result.score, numbers);
  });
  session.rounds++;
  events.emit('numbers:add', { amount: numbers, total: s.numbers, source: id });
  for (const d of result.depositDocks ?? []) dockDeposit(d.amount, d.reason);
  for (const m of result.moments ?? []) events.emit('moment', { key: m });
  events.emit('minigame:finish', { id, result, best: rec.best, newBest: rec.newBest });
  flushSave();
  return { ...rec, numbers };
}
