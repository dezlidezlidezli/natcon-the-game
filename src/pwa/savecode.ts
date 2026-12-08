// "Save code": a compact copy/paste string of the player's save. It bridges storage that the
// platform keeps apart (Safari tab vs iOS Home Screen app, in-app browsers vs the real browser).
//
// Format: NC1.<base64url(deflate-raw(utf8))>.<crc32 hex>   (or NC0.<base64url(utf8)>.<crc> when
// CompressionStream is unavailable). Whitespace and line breaks are ignored on import.

export interface SaveAdapter {
  /** Serialised save. Empty string means "no progress yet". */
  getSave(): string;
  /** Replace the save with `s`. Return false if it is not a valid save. */
  setSave(s: string): boolean;
}

/**
 * Default adapter: every localStorage key that starts with `prefix` (except PWA bookkeeping),
 * bundled into one JSON object. Lets the feature work before the game supplies a real adapter.
 */
export function localStorageAdapter(prefix = 'natcon'): SaveAdapter {
  const skip = (k: string): boolean => !k.startsWith(prefix) || k.startsWith('natcon.pwa.');
  return {
    getSave() {
      try {
        const out: Record<string, string> = {};
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && !skip(k)) out[k] = localStorage.getItem(k) ?? '';
        }
        return Object.keys(out).length ? JSON.stringify({ ls: out }) : '';
      } catch {
        return '';
      }
    },
    setSave(s) {
      try {
        const data = JSON.parse(s) as { ls?: Record<string, unknown> };
        if (!data || typeof data.ls !== 'object' || !data.ls) return false;
        const entries = Object.entries(data.ls).filter(([k, v]) => !skip(k) && typeof v === 'string');
        if (!entries.length) return false;
        for (const [k, v] of entries) localStorage.setItem(k, v as string);
        return true;
      } catch {
        return false;
      }
    },
  };
}

// ---------- encoding ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function toB64url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const body = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

const hasCompression = (): boolean =>
  typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';

export async function encodeSave(save: string): Promise<string> {
  const raw = new TextEncoder().encode(save);
  const crc = crc32(raw).toString(16).padStart(8, '0');
  if (hasCompression()) {
    try {
      const z = await pipe(raw, new CompressionStream('deflate-raw'));
      if (z.length < raw.length) return `NC1.${toB64url(z)}.${crc}`;
    } catch {
      /* fall back to uncompressed */
    }
  }
  return `NC0.${toB64url(raw)}.${crc}`;
}

export type DecodeResult = { ok: true; save: string } | { ok: false; reason: string };

export async function decodeSave(code: string): Promise<DecodeResult> {
  const clean = code.replace(/\s+/g, '');
  const m = /^NC([01])\.([A-Za-z0-9_-]+)\.([0-9a-f]{8})$/i.exec(clean);
  if (!m) return { ok: false, reason: "That doesn't look like a save code." };
  try {
    let bytes = fromB64url(m[2]);
    if (m[1] === '1') {
      if (!hasCompression()) return { ok: false, reason: 'This browser is too old to read that code.' };
      bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    }
    if (crc32(bytes).toString(16).padStart(8, '0') !== m[3].toLowerCase()) {
      return { ok: false, reason: 'The code is incomplete. Copy all of it.' };
    }
    return { ok: true, save: new TextDecoder().decode(bytes) };
  } catch {
    return { ok: false, reason: 'The code is incomplete. Copy all of it.' };
  }
}
