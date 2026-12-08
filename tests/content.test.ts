import { describe, expect, it } from 'vitest';
import {
  BAG_CLUTTER,
  BAG_FACTION_EXTRAS,
  BARKS,
  BINGO_SQUARES,
  BIZCOMM_TITLE_POOL,
  COG_MOTION_POOL,
  ENBLOC_DUPLICATE_POOL,
  ENBLOC_LINES,
  HEADLINE_NAME_RULE,
  NAME_SYLLABLES,
  POLICY_MOTIONS,
  PROCEDURAL_MOTIONS,
  SHARE_CARD,
  CHANT_LEAD,
  CHANT_LINES,
  CHAPTERS,
  COG_CLUES,
  CONTENT,
  DEPOSIT_REASONS,
  DINING_PUZZLES,
  FACTIONS,
  FREE_SQUARE,
  HEADLINES,
  HUB_MOMENTS,
  KEYTOWEL_SPOTS,
  KIT_ITEMS,
  KIT_COPY,
  MASTHEADS,
  MINIGAME_MOMENTS,
  MINIGAMES,
  MOTIONS,
  PUNCH_RECIPES,
} from '../src/data/content';
import * as ALL from '../src/data/content';

const MINIGAME_IDS = ['checkin', 'cog', 'bizcomm', 'dining', 'media', 'punch', 'quorum', 'enbloc', 'chant', 'keytowel'] as const;
const FACTION_IDS = FACTIONS.map((f) => f.id);
const LOCATIONS = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10', 'L11', 'L12', 'L13', 'L14'];

/** Profanity and names that must never appear (real student papers, brands, honouring names, respect-zone topics). */
const BANNED = [
  // profanity
  'fuck', 'shit', 'cunt', 'bitch', 'piss', 'bastard', 'wanker', 'dick', 'arse', 'bloody hell', 'damn',
  // real student papers and the SAlt paper
  'honi', 'woroni', 'farrago', "lot's wife", 'lots wife', 'tharunka', 'pelican', 'vertigo', 'catalyst',
  'tertangala', 'grapeshot', 'on dit', 'semper', 'togatus', 'anu observer', 'qut glass', 'red flag',
  // brands and named memes
  'subway surfers', 'minecraft', 'chungus', 'barocca', 'panadol', 'instagram',
  // buildings named after real people (DECISIONS: letter plus function)
  'blainey', 'coates', 'guerin', 'lalor', 'jardine', 'barker',
  // respect-zone topics (T3, T9)
  'gaza', 'palestin', 'israel',
  // the keffiyeh is never a joke: it never appears in any line of copy
  'keffiyeh', 'kufiya',
];

/** Collect every string in a value, with a path for error messages. */
function strings(v: unknown, path: string, out: [string, string][] = []): [string, string][] {
  if (typeof v === 'string') out.push([path, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) strings(x, `${path}.${k}`, out);
  return out;
}

const ASCII = /^[\x20-\x7e]*$/;
const MOMENT = /^(checkin|cog|bizcomm|dining|media|punch|quorum|enbloc|chant|keytowel|hub):[a-z0-9]+(-[a-z0-9]+)*$/;

function unique(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  return ids.filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
}

describe('content: global rules', () => {
  // Look keys and palette tokens are code identifiers, not copy: skip them in the copy checks.
  const copy = strings(ALL, 'content').filter(([p]) => !/\.look\./.test(p));

  it('is plain printable ASCII', () => {
    expect(copy.filter(([, s]) => !ASCII.test(s))).toEqual([]);
  });

  it('contains no banned token', () => {
    // Whole-word match, so "hoarse" is not "arse"; stems like "palestin" match as prefixes.
    const re = (b: string) => new RegExp(`\\b${b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    const hits = copy.filter(([, s]) => BANNED.some((b) => re(b).test(s)));
    expect(hits).toEqual([]);
  });
});

describe('factions', () => {
  it('has the eight factions with short name tags', () => {
    expect(FACTIONS.map((f) => f.id).sort()).toEqual(
      ['grassroots', 'left', 'liberal', 'media', 'observer', 'regional', 'salt', 'unity'],
    );
    expect(unique(FACTIONS.map((f) => f.nameTag))).toEqual([]);
    for (const f of FACTIONS) {
      expect(f.nameTag.length, f.id).toBeLessThanOrEqual(6);
      expect(f.nameTag).toBe(f.nameTag.toUpperCase());
      expect(f.short.length, f.id).toBeLessThanOrEqual(10);
      expect(f.tagline.length, f.id).toBeLessThanOrEqual(60);
    }
  });
});

describe('barks', () => {
  it('has at least 160 lines with unique ids, each at most 60 characters', () => {
    expect(BARKS.length).toBeGreaterThanOrEqual(160);
    expect(unique(BARKS.map((b) => b.id))).toEqual([]);
    expect(BARKS.filter((b) => b.text.length > 60).map((b) => b.id)).toEqual([]);
  });

  it('teases every faction equally (counts within 15%)', () => {
    const counts = FACTION_IDS.map((f) => BARKS.filter((b) => b.speaker === f).length);
    const max = Math.max(...counts);
    const min = Math.min(...counts);
    expect(min).toBeGreaterThan(0);
    expect((max - min) / max).toBeLessThanOrEqual(0.15);
  });

  it('gives every faction lines for each context', () => {
    for (const f of FACTION_IDS) {
      const ctx = new Set(BARKS.filter((b) => b.speaker === f).map((b) => b.context));
      for (const c of ['idle', 'sameFaction', 'rivalFaction', 'afterWin', 'afterLose']) {
        expect(ctx.has(c as never), `${f} ${c}`).toBe(true);
      }
      if (f !== 'media') expect(ctx.has('toMedia'), `${f} toMedia`).toBe(true);
      if (f !== 'observer') expect(ctx.has('toObserver'), `${f} toObserver`).toBe(true);
    }
  });

  it('has a location joke at every one of the 14 locations', () => {
    for (const l of LOCATIONS) {
      expect(BARKS.some((b) => 'location' in b && b.location === l), l).toBe(true);
    }
    for (const b of BARKS) {
      if (b.context === 'location') expect('location' in b && b.location, b.id).toBeTruthy();
    }
  });

  it('only emits declared hub moments', () => {
    for (const b of BARKS) {
      if (!('moment' in b) || !b.moment) continue;
      expect(b.moment, b.id).toMatch(MOMENT);
      expect(b.moment.slice(4) in HUB_MOMENTS, b.id).toBe(true);
    }
  });

  it('has the bingo, full-kit and line reactions', () => {
    for (const c of ['bingoLine', 'bingoFull', 'fullKit']) {
      expect(BARKS.some((b) => b.context === c), c).toBe(true);
    }
  });
});

describe('bingo', () => {
  const all = [FREE_SQUARE, ...BINGO_SQUARES];
  const declared = new Set<string>([
    ...Object.keys(HUB_MOMENTS).map((s) => `hub:${s}`),
    ...Object.entries(MINIGAME_MOMENTS).flatMap(([id, m]) => Object.keys(m).map((s) => `${id}:${s}`)),
  ]);

  it('has at least 40 squares plus the free centre', () => {
    expect(BINGO_SQUARES.length).toBeGreaterThanOrEqual(40);
    expect(FREE_SQUARE.label).toBe('Nothing ever happens');
    expect(unique(all.map((s) => s.id))).toEqual([]);
  });

  it('keeps labels to 22 characters', () => {
    expect(all.filter((s) => s.label.length > 22).map((s) => s.id)).toEqual([]);
  });

  it('uses well-formed, declared event keys', () => {
    for (const s of BINGO_SQUARES) {
      expect(s.moments.length, s.id).toBeGreaterThan(0);
      expect(s.moments, s.id).toContain(s.key);
      for (const m of s.moments) {
        expect(m, s.id).toMatch(MOMENT);
        expect(declared.has(m), `${s.id} ${m}`).toBe(true);
      }
    }
    for (const k of declared) expect(k).toMatch(MOMENT);
  });

  it('covers every minigame and the hub', () => {
    for (const id of [...MINIGAME_IDS, 'hub']) {
      expect(BINGO_SQUARES.some((s) => s.moments.some((m) => m.startsWith(`${id}:`))), id).toBe(true);
    }
  });

  it('only uses heard-moments some bark actually emits, to anyone', () => {
    const heard = new Set(
      BARKS.filter((b) => 'moment' in b && b.moment && !('toFactions' in b)).map((b) => (b as { moment: string }).moment),
    );
    for (const s of BINGO_SQUARES) {
      if (s.key.startsWith('hub:heard-')) expect(heard.has(s.key), s.id).toBe(true);
    }
  });
});

describe('collectibles', () => {
  it('has twelve items with short names, captions and real locations', () => {
    expect(KIT_ITEMS.length).toBe(12);
    expect(unique(KIT_ITEMS.map((k) => k.id))).toEqual([]);
    expect(KIT_ITEMS.map((k) => k.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    for (const k of KIT_ITEMS) {
      expect(k.name.length, k.id).toBeLessThanOrEqual(18);
      expect(k.caption.length, k.id).toBeLessThanOrEqual(80);
      expect(LOCATIONS).toContain(k.location);
    }
    expect(KIT_COPY.fullSetBark).toBe('Nice lanyard.');
  });
});

describe('minigames', () => {
  it('has full copy for all ten', () => {
    expect(Object.keys(MINIGAMES).sort()).toEqual([...MINIGAME_IDS].sort());
    for (const id of MINIGAME_IDS) {
      const m = MINIGAMES[id];
      expect(m.id).toBe(id);
      expect(m.title.length, id).toBeGreaterThan(0);
      expect(m.doorSign.length, id).toBeLessThanOrEqual(16);
      expect(m.tutorial.length, id).toBe(2);
      for (const t of m.tutorial) expect(t.length, `${id}: ${t}`).toBeLessThanOrEqual(70);
      expect(m.win.length, id).toBe(8);
      expect(m.lose.length, id).toBe(8);
      expect(unique([...m.win, ...m.lose]), id).toEqual([]);
      for (const q of [...m.win, ...m.lose]) expect(q.length, `${id}: ${q}`).toBeLessThanOrEqual(80);
      for (const f of FACTION_IDS) {
        const line = m.flavour[f];
        expect(line, `${id} ${f}`).toBeTruthy();
        expect(line.length, `${id} ${f}`).toBeLessThanOrEqual(80);
      }
    }
  });

  it('has 40+ policy motions across twelve chapters and 16+ procedural ones', () => {
    expect(POLICY_MOTIONS.length).toBeGreaterThanOrEqual(40);
    expect(PROCEDURAL_MOTIONS.length).toBeGreaterThanOrEqual(16);
    expect(MOTIONS.length).toBe(POLICY_MOTIONS.length + PROCEDURAL_MOTIONS.length);
    expect(CHAPTERS.length).toBe(13);
    expect(unique(MOTIONS.map((m) => m.id))).toEqual([]);
    for (const c of CHAPTERS) {
      expect(MOTIONS.filter((m) => m.chapter === c.id).length, c.id).toBeGreaterThanOrEqual(3);
      expect(c.tray.length).toBeLessThanOrEqual(14);
    }
    for (const m of MOTIONS) {
      expect(m.title.length, m.id).toBeLessThanOrEqual(52);
      expect(m.short.length, m.id).toBeLessThanOrEqual(18);
    }
  });

  it('has well-formed lists for each game', () => {
    expect(BAG_CLUTTER.length).toBeGreaterThanOrEqual(15);
    for (const s of BAG_CLUTTER) expect(s.length, s).toBeLessThanOrEqual(22);
    for (const f of FACTION_IDS) expect(BAG_FACTION_EXTRAS[f].length, f).toBeGreaterThan(0);

    for (const p of DINING_PUZZLES) {
      expect(p.prompt.length, p.id).toBeLessThanOrEqual(40);
      expect(p.options.length, p.id).toBe(3);
      for (const o of p.options) expect(o.length, p.id).toBeLessThanOrEqual(14);
      expect(new Set(p.options).size, p.id).toBe(3);
    }
    for (const kind of ['lanyard', 'change', 'tray', 'chant']) {
      expect(DINING_PUZZLES.filter((p) => p.kind === kind).length, kind).toBeGreaterThanOrEqual(4);
    }
    expect(unique(DINING_PUZZLES.map((p) => p.id))).toEqual([]);

    const slots = /\{([A-Z]+)\}/g;
    const cogKinds = ['backs', 'rejects', 'together', 'apart'] as const;
    for (const k of cogKinds) {
      for (const t of [...COG_CLUES[k], ...COG_CLUES.shorthand[k]]) {
        const used = [...t.matchAll(slots)].map((x) => x[1]);
        const want = k === 'backs' || k === 'rejects' ? ['A', 'M'] : ['A', 'B'];
        expect([...new Set(used)].sort(), t).toEqual(want);
      }
    }

    for (const h of HEADLINES) {
      expect([...h.matchAll(slots)].every((x) => x[1] === 'NAME' || x[1] === 'FACTION'), h).toBe(true);
      expect(h.length, h).toBeLessThanOrEqual(60);
    }
    expect(MASTHEADS.length).toBeGreaterThanOrEqual(4);

    expect(PUNCH_RECIPES.length).toBeGreaterThanOrEqual(8);
    for (const r of PUNCH_RECIPES) expect(r.ratio.every((n) => n > 0), r.id).toBe(true);

    for (const c of CHANT_LINES) expect(c.beats, c.id).toBeGreaterThan(0);
    for (const f of FACTION_IDS) expect(CHANT_LINES.some((c) => c.id === CHANT_LEAD[f]), f).toBe(true);

    expect(KEYTOWEL_SPOTS.length).toBeGreaterThanOrEqual(8);
    expect(unique(KEYTOWEL_SPOTS.map((s) => s.id))).toEqual([]);
  });
});

describe('ui and core bundle', () => {
  it('has deposit reasons with positive whole amounts', () => {
    for (const d of DEPOSIT_REASONS) {
      expect(Number.isInteger(d.amount) && d.amount > 0 && d.amount <= 50, d.id).toBe(true);
      expect(d.reason.length, d.id).toBeLessThanOrEqual(32);
    }
  });

  it('builds the core CONTENT bundle', () => {
    expect(CONTENT.factions.length).toBe(8);
    expect(CONTENT.barks.length).toBe(BARKS.length);
    expect(CONTENT.kit.length).toBe(12);
    expect(CONTENT.bingo.filter((s) => s.free).length).toBe(1);
    const rival = CONTENT.barks.find((b) => b.id === 'B50');
    expect(rival?.toFactions).not.toContain('unity');
  });
});

describe('political substance (DECISIONS: Motions and political substance)', () => {
  const IDENTITY = ["women's", 'queer', 'first nations', 'disability', 'international', 'ethnocultural'];

  it('makes only procedural motions destructible', () => {
    for (const m of POLICY_MOTIONS) {
      expect(m.chapter, m.id).not.toBe('procedural');
      expect(m.destructible, m.id).toBe(false);
    }
    for (const m of PROCEDURAL_MOTIONS) {
      expect(m.chapter, m.id).toBe('procedural');
      expect(m.destructible, m.id).toBe(true);
    }
    for (const m of MOTIONS) expect(m.destructible, m.id).toBe(m.chapter === 'procedural');
  });

  it('keeps policy titles plain: no conference references or gag words', () => {
    const gag = /\b(conference|policy book|bizcomm|business committee|quorum|chapter|en bloc|motion|lunch|orange juice|kettle|duck|towel|punch|secretariat|re-accreditation|accreditation|friday|8am|midnight|eaten)\b/i;
    expect(POLICY_MOTIONS.filter((m) => gag.test(m.title) || gag.test(m.short)).map((m) => m.id)).toEqual([]);
  });

  it('feeds cog clues, BizComm titles and En Bloc duplicates from procedural motions only', () => {
    for (const pool of [COG_MOTION_POOL, BIZCOMM_TITLE_POOL, ENBLOC_DUPLICATE_POOL]) {
      expect(pool.length).toBeGreaterThanOrEqual(16);
      for (const m of pool) expect(m.destructible, m.id).toBe(true);
    }
    // Every template x motion combination is procedural and none of them threatens to eat it.
    const templates = [
      ...COG_CLUES.backs, ...COG_CLUES.rejects,
      ...COG_CLUES.shorthand.backs, ...COG_CLUES.shorthand.rejects,
    ];
    for (const t of templates) {
      expect(/\beat/i.test(t), t).toBe(false);
      for (const m of COG_MOTION_POOL) {
        const filled = t.replace('{A}', 'Unity').replace('{M}', m.short);
        expect(POLICY_MOTIONS.some((p) => filled.includes(p.short)), filled).toBe(false);
      }
    }
  });

  it('never names an identity chapter outside CHAPTERS and MOTIONS', () => {
    const { CHAPTERS: _c, MOTIONS: _m, POLICY_MOTIONS: _p, PROCEDURAL_MOTIONS: _r, COG_MOTION_POOL: _a,
      BIZCOMM_TITLE_POOL: _b, ENBLOC_DUPLICATE_POOL: _d, CONTENT: _x, ...rest } = ALL;
    const hits = strings(rest, 'content').filter(([, s]) => IDENTITY.some((w) => s.toLowerCase().includes(w)));
    expect(hits).toEqual([]);
  });

  it('never says "bin" in En Bloc copy', () => {
    const lines = strings({ copy: MINIGAMES.enbloc, lines: ENBLOC_LINES, trays: CHAPTERS.map((c) => c.tray) }, 'enbloc');
    expect(lines.filter(([, s]) => /\bbins?\b/i.test(s))).toEqual([]);
  });

  it('never uses a typed name on headlines or share cards', () => {
    expect(HEADLINE_NAME_RULE.allowTypedName).toBe(false);
    expect(SHARE_CARD.allowTypedName).toBe(false);
  });
});

describe('tone evenness', () => {
  it('keeps exclusion-type lines to four per faction', () => {
    for (const f of FACTION_IDS) {
      const n = BARKS.filter((b) => 'target' in b && b.target === 'exclusion'
        && ('about' in b && b.about ? b.about : b.speaker) === f).length;
      expect(n, f).toBeLessThanOrEqual(4);
    }
  });

  it('does not pin punch and drinking jokes on one faction', () => {
    const drink = /\b(punch|tub|red cups?|drinks?|drinking|bar)\b/i;
    const per: Record<string, number> = {};
    for (const b of BARKS) if (FACTION_IDS.includes(b.speaker as never) && drink.test(b.text)) per[b.speaker] = (per[b.speaker] ?? 0) + 1;
    for (const id of MINIGAME_IDS) {
      if (id === 'punch') continue; // every faction gets one punch flavour line there
      for (const f of FACTION_IDS) if (drink.test(MINIGAMES[id].flavour[f])) per[f] = (per[f] ?? 0) + 1;
    }
    for (const f of FACTION_IDS) expect(per[f] ?? 0, f).toBeLessThanOrEqual(1);
  });

  it('rolls only clean names', () => {
    const BLOCK = ['abo', 'mabo', 'coon', 'boong', 'gin', 'poo', 'poof', 'homo', 'nazi', 'dick', 'cock', 'slut',
      'porn', 'piss', 'wank', 'nig', 'jap', 'chink', 'spic', 'fag', 'lezz', 'tit', 'cum', 'sex', 'kill', 'rape'];
    const names = NAME_SYLLABLES.start.flatMap((a) => NAME_SYLLABLES.end.map((b) => (a + b).toLowerCase()));
    expect(names.filter((n) => BLOCK.some((w) => n.includes(w)))).toEqual([]);
    expect(NAME_SYLLABLES.start as readonly string[]).not.toContain('Mab');
  });
});
