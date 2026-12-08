import { describe, expect, it } from 'vitest';
import { defaultSave, normalizeSave, parseSave, recordRound, serializeSave, SAVE_VERSION } from '../src/sim/save';

describe('save', () => {
  it('round-trips', () => {
    const s = defaultSave(5);
    s.best.checkin = 900;
    expect(parseSave(serializeSave(s))).toEqual(s);
  });
  it('never throws on garbage', () => {
    for (const raw of ['', 'null', '{', '[]', '42', '"x"', '{"version":99}', '{"settings":"no","best":{"checkin":"x"}}', 'x'.repeat(10000)]) {
      const s = parseSave(raw);
      expect(s.version).toBe(SAVE_VERSION);
      expect(typeof s.settings.sound).toBe('boolean');
    }
    expect(normalizeSave(undefined).version).toBe(SAVE_VERSION);
  });
  it('migrates a version-0 save', () => {
    const s = parseSave(JSON.stringify({ best: { checkin: 300 } }));
    expect(s.version).toBe(SAVE_VERSION);
  });
  it('records personal bests', () => {
    const s = defaultSave(1);
    expect(recordRound(s, 'checkin', 500, 50).newBest).toBe(true);
    expect(recordRound(s, 'checkin', 400, 40).newBest).toBe(false);
    expect(s.best.checkin).toBe(500);
  });
});
