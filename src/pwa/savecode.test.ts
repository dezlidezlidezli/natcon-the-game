import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { crc32, decodeSave, encodeSave, localStorageAdapter } from './savecode';

class MemStorage {
  private m = new Map<string, string>();
  get length(): number {
    return this.m.size;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string): void {
    this.m.set(k, String(v));
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  clear(): void {
    this.m.clear();
  }
}

const SAVE = JSON.stringify({
  v: 1,
  profile: { name: 'Delegate 42', faction: 'observer' },
  best: { checkin: 1234, cog: 88 },
  bingo: Array.from({ length: 25 }, (_, i) => i % 3 === 0),
  note: 'unicode ok: “quorum” — ✓',
});

describe('save code', () => {
  it('round-trips and is compact', async () => {
    const code = await encodeSave(SAVE);
    expect(code).toMatch(/^NC[01]\.[A-Za-z0-9_-]+\.[0-9a-f]{8}$/);
    expect(code.length).toBeLessThan(SAVE.length * 1.4);
    const back = await decodeSave(code);
    expect(back).toEqual({ ok: true, save: SAVE });
  });

  it('survives whitespace and line breaks from copy/paste', async () => {
    const code = await encodeSave(SAVE);
    const mangled = '  ' + code.slice(0, 10) + '\n' + code.slice(10, 30) + ' \r\n' + code.slice(30) + '\n';
    expect(await decodeSave(mangled)).toEqual({ ok: true, save: SAVE });
  });

  it('rejects truncated, edited and foreign codes', async () => {
    const code = await encodeSave(SAVE);
    expect((await decodeSave(code.slice(0, -12) + code.slice(-9))).ok).toBe(false);
    const body = code.split('.')[1];
    const flipped = body.slice(0, 5) + (body[5] === 'A' ? 'B' : 'A') + body.slice(6);
    expect((await decodeSave(code.replace(body, flipped))).ok).toBe(false);
    expect((await decodeSave('hello')).ok).toBe(false);
    expect((await decodeSave('')).ok).toBe(false);
  });

  it('reads the uncompressed fallback format', async () => {
    const bytes = new TextEncoder().encode(SAVE);
    let bin = '';
    bytes.forEach((b) => (bin += String.fromCharCode(b)));
    const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const code = `NC0.${b64}.${crc32(bytes).toString(16).padStart(8, '0')}`;
    expect(await decodeSave(code)).toEqual({ ok: true, save: SAVE });
  });

  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789')).toString(16)).toBe('cbf43926');
  });
});

describe('default localStorage adapter', () => {
  let saved: unknown;
  beforeEach(() => {
    saved = (globalThis as { localStorage?: unknown }).localStorage;
    (globalThis as { localStorage?: unknown }).localStorage = new MemStorage();
  });
  afterEach(() => {
    (globalThis as { localStorage?: unknown }).localStorage = saved;
  });

  it('bundles natcon keys, skips PWA bookkeeping and other sites', async () => {
    localStorage.setItem('natcon.save', SAVE);
    localStorage.setItem('natcon.settings', '{"sound":true}');
    localStorage.setItem('natcon.pwa.install.v1', '{"asks":2}');
    localStorage.setItem('other', 'x');
    const a = localStorageAdapter();
    const s = a.getSave();
    expect(JSON.parse(s)).toEqual({ ls: { 'natcon.save': SAVE, 'natcon.settings': '{"sound":true}' } });

    // Restore into a fresh device.
    const code = await encodeSave(s);
    (globalThis as { localStorage?: unknown }).localStorage = new MemStorage();
    const r = await decodeSave(code);
    expect(r.ok).toBe(true);
    expect(r.ok && a.setSave(r.save)).toBe(true);
    expect(localStorage.getItem('natcon.save')).toBe(SAVE);
    expect(localStorage.getItem('natcon.pwa.install.v1')).toBeNull();
  });

  it('reports no progress on an empty device and refuses junk', () => {
    const a = localStorageAdapter();
    expect(a.getSave()).toBe('');
    expect(a.setSave('not json')).toBe(false);
    expect(a.setSave('{"ls":{}}')).toBe(false);
    expect(a.setSave('{"ls":{"evil":"x"}}')).toBe(false);
  });

  it('never throws when storage is blocked', () => {
    (globalThis as { localStorage?: unknown }).localStorage = {
      get length(): number {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
    };
    const a = localStorageAdapter();
    expect(a.getSave()).toBe('');
    expect(a.setSave('{"ls":{"natcon.save":"{}"}}')).toBe(false);
  });
});
