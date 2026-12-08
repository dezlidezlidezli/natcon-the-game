/** Every character in player-facing content and minigame metas must have a BODY glyph. */
import { describe, expect, it } from 'vitest';
import { BODY } from '../src/view/render/font';
import * as content from '../src/data/content';
import { METAS } from '../src/minigames/registry';

function strings(v: unknown, out: string[], seen = new Set<unknown>()): string[] {
  if (typeof v === 'string') out.push(v);
  else if (v && typeof v === 'object' && !seen.has(v)) {
    seen.add(v);
    for (const x of Object.values(v)) strings(x, out, seen);
  }
  return out;
}

function missing(list: readonly string[]): string[] {
  const bad = new Map<string, string>();
  for (const raw of list) {
    const s = raw.replace(/\{\w+\}/g, ""); // {n} placeholders are filled at runtime
    for (const ch of s) {
      if (ch === '\n') continue;
      if (!(ch in BODY) && !(ch.toUpperCase() in BODY) && !bad.has(ch)) bad.set(ch, raw);
    }
  }
  return [...bad].map(([ch, s]) => `${JSON.stringify(ch)} U+${ch.codePointAt(0)?.toString(16)} in "${s}"`);
}

describe('pixel font coverage', () => {
  it('has $ in both fonts', () => {
    expect(BODY.$).toBeDefined();
  });
  it('covers every string in src/data/content', () => {
    const all = strings(content, []);
    expect(all.length).toBeGreaterThan(100);
    expect(missing(all)).toEqual([]);
  });
  it('covers every minigame meta', () => {
    expect(missing(strings([...METAS.values()], []))).toEqual([]);
  });
});
