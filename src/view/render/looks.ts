/**
 * Faction and role looks as colour blocks (no three.js): shared by the 3D character builder and
 * by 2D minigame art, so a faction reads the same everywhere.
 */
import type { FactionId } from '../../sim/ids';
import type { Look } from '../../sim/save';
import { INK, PAL } from './palette';
import { sprite } from '../kit/draw';

export type CharacterKind = FactionId | 'secretariat' | 'guard' | 'security' | 'reporter' | 'local' | 'delegate';

export interface TagSpec {
  text: string;
  bg: string;
  fg: string;
}

export interface KindLook {
  /** Main shirt colour block. */
  shirt: string;
  /** Darker shade (collar, hem, shading). */
  dark: string;
  /** The signature detail: Unity's pale chest band, Left's red pocket square, SAlt's check. */
  accent: string;
  pants: string;
  tag: TagSpec | null;
}

export const LOOKS: Record<CharacterKind, KindLook> = {
  unity: { shirt: PAL.unity[1], dark: PAL.unity[0], accent: PAL.unity[2], pants: PAL.pants[0], tag: { text: 'UNITY', bg: PAL.unity[1], fg: PAL.paper } },
  left: { shirt: PAL.left[1], dark: PAL.left[0], accent: PAL.left[2], pants: PAL.pants[2], tag: { text: 'LEFT', bg: PAL.left[2], fg: PAL.paper } },
  salt: { shirt: PAL.salt[1], dark: PAL.salt[0], accent: PAL.paper, pants: PAL.pants[0], tag: { text: 'SALT', bg: INK, fg: PAL.paper } },
  grassroots: { shirt: PAL.grassroots[1], dark: PAL.grassroots[0], accent: PAL.grassroots[2], pants: PAL.pants[1], tag: { text: 'INDIE', bg: PAL.grassroots[1], fg: PAL.paper } },
  regional: { shirt: PAL.regional[1], dark: PAL.regional[0], accent: PAL.regional[2], pants: PAL.pants[2], tag: { text: 'REGIONAL', bg: PAL.regional[1], fg: PAL.paper } },
  observer: { shirt: PAL.observer[1], dark: PAL.observer[0], accent: PAL.paper, pants: PAL.pants[1], tag: { text: 'OBSERVER', bg: PAL.observer[1], fg: INK } },
  media: { shirt: PAL.media[1], dark: PAL.media[0], accent: PAL.paper, pants: PAL.pants[0], tag: { text: 'MEDIA', bg: PAL.media[1], fg: PAL.paper } },
  liberal: { shirt: PAL.liberal[1], dark: PAL.liberal[0], accent: PAL.liberal[2], pants: PAL.wood[2], tag: { text: 'LIBERAL', bg: PAL.liberal[0], fg: PAL.paper } },
  secretariat: { shirt: PAL.vest[1], dark: PAL.vest[0], accent: PAL.paper, pants: PAL.pants[1], tag: { text: 'SECRETARIAT', bg: PAL.vest[1], fg: INK } },
  security: { shirt: PAL.guard[1], dark: PAL.guard[0], accent: PAL.marker[1], pants: PAL.guard[0], tag: { text: 'SECURITY', bg: PAL.guard[1], fg: PAL.paper } },
  guard: { shirt: PAL.guard[1], dark: PAL.guard[0], accent: PAL.marker[1], pants: PAL.guard[0], tag: { text: 'SECURITY', bg: PAL.guard[1], fg: PAL.paper } },
  reporter: { shirt: PAL.media[1], dark: PAL.media[0], accent: PAL.paper, pants: PAL.pants[0], tag: { text: 'PRESS', bg: PAL.media[0], fg: PAL.paper } },
  local: { shirt: PAL.flyer[4], dark: PAL.leaf[1], accent: PAL.paper, pants: PAL.pants[1], tag: null },
  delegate: { shirt: PAL.flyer[2], dark: PAL.unity[0], accent: PAL.paper, pants: PAL.pants[1], tag: null },
};

/** Default name tag per kind. */
export const KIND_TAGS: Record<CharacterKind, TagSpec | null> = Object.fromEntries(
  Object.entries(LOOKS).map(([k, v]) => [k, v.tag]),
) as Record<CharacterKind, TagSpec | null>;

/**
 * A 2D front-facing delegate sprite (14 x 24 px) in the same colour blocks as the 3D builder:
 * big head, faction shirt with its signature detail, 1 px ink outline. For minigame art.
 */
export function delegateSprite(kind: CharacterKind, look: Partial<Look> = {}, o: { lanyard?: boolean; arms?: 'down' | 'up' } = {}): HTMLCanvasElement {
  const L = LOOKS[kind];
  const skin = PAL.skin[(look.skin ?? 1) % PAL.skin.length] as string;
  const hair = PAL.hair[(look.hair ?? 1) % PAL.hair.length] as string;
  const longHair = (look.hairStyle ?? 0) === 1;
  // o outline, h hair, s skin, e eye, m mouth, t shirt, d dark, a accent, p pants, k ink shoe, y lanyard, g glasses
  const side = longHair ? 'h' : 's';
  const row = (inner: string): string => `..o${inner}o..`;
  const head = [
    '...oooooooo...',
    row('hhhhhhhh'),
    row('hhhhhhhh'),
    row(`h${'ssssss'}h`),
    row(look.glasses ? 'gegssgeg' : 'sesssses'),
    row(`${side}ssssss${side}`),
    row(`${side}ssmmsss`),
    '...ossssssо...'.replace('о', 'o'),
  ];
  const arms = o.arms === 'up';
  let torso: string[];
  switch (kind) {
    case 'unity':
      torso = ['..oddttttddo..', '.ottaaaaaaatto', '.otaaaaaaaaato', '.ottaaaaaaatto', '.otttttttttto.', '.osotttttttoso', '..odddddddddo.'];
      break;
    case 'left':
      torso = ['..oddttttddo..', '.otttdtaaattto', '.otttdtaaattto', '.otttdtaaattto', '.otttdtttttto.', '.osotdttttttoso', '..odddddddddo.'];
      break;
    case 'salt':
      torso = ['..oaoaoaoaoa..', '.oaoaoaoaoaoao', '.otaoaoaoaoato', '.ottaoaoaoatto', '.otttttttttto.', '.osotttttttoso', '..odddddddddo.'];
      break;
    default:
      torso = ['..oddttttddo..', '.otttttttttto.', '.otttttttttto.', '.otttaaatttto.', '.otttttttttto.', '.osotttttttoso', '..odddddddddo.'];
  }
  if (o.lanyard) torso[1] = (torso[1] as string).slice(0, 5) + 'yy' + (torso[1] as string).slice(7);
  const legs = ['..oppppopppo..', '..oppppopppo..', '..oppppopppo..', '..okkkkokkko..'];
  const rows = [...head, ...torso.map((r) => r.slice(0, 14).padEnd(14, '.')), ...legs];
  if (arms) {
    rows[8] = 'os' + (rows[8] as string).slice(2, 12) + 'so';
  }
  return sprite(rows, {
    o: INK, h: hair, s: skin, e: INK, m: '#5a1418', g: INK,
    t: L.shirt, d: L.dark, a: L.accent, p: L.pants, k: INK, y: PAL.you[1],
  });
}
