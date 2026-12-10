import { describe, expect, it } from 'vitest';
import { coerceFaction, defaultSave, normalizeSave, parseSave, recordRound, serializeSave, SAVE_VERSION } from '../src/sim/save';
import { isFactionId } from '../src/sim/ids';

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
  it('moves a saved Small & Regional delegate to Grassroots and keeps their progress (v1 -> v2)', () => {
    const v1 = {
      version: 1,
      settings: { sound: false, haptics: true, reduceMotion: true, leftHand: false, extraTime: true },
      profile: { faction: 'regional', name: 'Kez', look: { skin: 2, hair: 3, hairStyle: 1, glasses: true, tote: false }, setupDone: true },
      best: { checkin: 812, quorum: 410 },
      plays: { checkin: 4, quorum: 2 },
      tutorialSeen: { checkin: true },
      numbers: 1234,
      kit: ['kit-a', 'kit-b'],
      bingo: { seed: 77, ticked: ['sq-where-sorry'], cards: 1, pins: 3 },
    };
    const s = parseSave(JSON.stringify(v1));
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(2);
    expect(s.version).toBe(SAVE_VERSION);
    expect(s.profile).toEqual({ ...v1.profile, faction: 'grassroots' });
    expect(s.settings).toEqual(v1.settings);
    expect(s.best).toEqual(v1.best);
    expect(s.plays).toEqual(v1.plays);
    expect(s.tutorialSeen).toEqual(v1.tutorialSeen);
    expect(s.numbers).toBe(1234);
    expect(s.kit).toEqual(v1.kit);
    expect(s.bingo).toEqual(v1.bingo);
    // and it stays put on the next load
    expect(parseSave(serializeSave(s))).toEqual(s);
  });
  it('coerces any unknown saved faction to a valid one', () => {
    for (const f of ['regional', 'nope', 'REGIONAL', 'toString', '__proto__']) {
      const s = normalizeSave({ version: SAVE_VERSION, profile: { faction: f, setupDone: true } });
      expect(isFactionId(s.profile.faction), f).toBe(true);
    }
    expect(normalizeSave({ version: SAVE_VERSION, profile: { faction: 'regional' } }).profile.faction).toBe('grassroots');
    expect(coerceFaction(null)).toBe(null);
    expect(coerceFaction(42)).toBe(null);
    expect(coerceFaction('salt')).toBe('salt');
  });
});
