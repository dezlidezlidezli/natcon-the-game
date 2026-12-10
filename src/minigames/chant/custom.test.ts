import { describe, expect, it } from 'vitest';
import { CUSTOM_PREFIX, encodeCustomChant, fitSteps, parseCustomChant } from './custom';

const EXAMPLE = { t: 'Point of or-der!', c: ['Point', 'of', 'or-', '-der!'], s: [0, 2, 3, 4], b: 110 };

describe('custom chant codes (NCC1)', () => {
  it('round-trips the example', () => {
    const code = encodeCustomChant(EXAMPLE);
    expect(code.startsWith(CUSTOM_PREFIX)).toBe(true);
    expect(code).not.toMatch(/[=+/]/);
    expect(parseCustomChant(code)).toEqual({ text: EXAMPLE.t, chunks: EXAMPLE.c, steps: EXAMPLE.s, bpm: 110 });
  });

  it('rejects malformed input without throwing', () => {
    const bad: unknown[] = [
      null, 42, '', 'NCC1.', 'NCC2.' + encodeCustomChant(EXAMPLE).slice(5), 'NCC1.!!!', 'NCC1.a',
      CUSTOM_PREFIX + 'bm90IGpzb24', 'x'.repeat(5000),
      encodeCustomChant({ ...EXAMPLE, v: 2 }),
      encodeCustomChant({ ...EXAMPLE, b: 69 }),
      encodeCustomChant({ ...EXAMPLE, b: 171 }),
      encodeCustomChant({ ...EXAMPLE, s: [1, 2, 3, 4] }),
      encodeCustomChant({ ...EXAMPLE, s: [0, 2, 2, 4] }),
      encodeCustomChant({ ...EXAMPLE, s: [0, 9, 10, 11] }),
      encodeCustomChant({ ...EXAMPLE, s: [0, 1, 2] }),
      encodeCustomChant({ ...EXAMPLE, c: [] , s: [] }),
      encodeCustomChant({ t: 'x', c: Array(9).fill('a'), s: [0, 1, 2, 3, 4, 5, 6, 7, 8], b: 100 }),
      encodeCustomChant({ ...EXAMPLE, c: ['Point', '\u0000', 'or-', '-der!'] }),
      encodeCustomChant({ ...EXAMPLE, t: '\u0007​' }),
    ];
    for (const b of bad) expect(parseCustomChant(b)).toBeNull();
  });

  it('strips control characters and clamps lengths', () => {
    const c = parseCustomChant(encodeCustomChant({ t: 'A\u0000B‮' + 'x'.repeat(80), c: ['Abcdefghijklmnopq\u0007'], s: [0], b: 90 }));
    expect(c).not.toBeNull();
    expect(c!.text.startsWith('AB')).toBe(true);
    expect([...c!.text].length).toBe(40);
    expect(c!.chunks[0]).toBe('Abcdefghijkl');
  });

  it("accepts the owner's real 'Student Unity Forever' code", () => {
    const code =
      'NCC1.eyJ2IjoxLCJ0Ijoic3R1ZGVudCB1bml0eSBmb3JldmVyIiwiYyI6WyJzdHUtIiwiLWRlbnQiLCJ1LSIsIi1uaS0iLCItdHkiLCJmb3ItIiwiLWV2LSIsIi1lciJdLCJzIjpbMCw0LDUsNyw4LDEwLDExLDE2XSwiYiI6MTY0fQ';
    expect(parseCustomChant(code)).toEqual({
      text: 'student unity forever',
      chunks: ['stu-', '-dent', 'u-', '-ni-', '-ty', 'for-', '-ev-', '-er'],
      steps: [0, 4, 5, 7, 8, 10, 11, 16],
      bpm: 164,
    });
  });

  it('fits long rhythms into two bars', () => {
    expect(fitSteps([0, 2, 3, 4])).toEqual({ offsets: [0, 2, 3, 4], bars: 1 });
    expect(fitSteps([0, 8, 12]).bars).toBe(2);
    const f = fitSteps([0, 8, 16, 24, 32, 40, 48, 56]);
    expect(f.bars).toBe(2);
    expect(f.offsets[f.offsets.length - 1]!).toBeLessThan(16);
    for (let i = 1; i < f.offsets.length; i++) expect(f.offsets[i]!).toBeGreaterThan(f.offsets[i - 1]!);
  });
});
