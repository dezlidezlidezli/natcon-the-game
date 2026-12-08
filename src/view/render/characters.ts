/**
 * Character builder (ported from concepts/retro/scene.js `person`). Blocky delegates with big
 * heads, flat pixel faces, per-faction colour blocks readable by silhouette at hub zoom, a blob
 * shadow and an outline id. Name tags are drawn separately (tags.ts) from `character.tag`.
 *
 * Faction looks (DECISIONS.md "Look"):
 *   unity      navy tee with a wide pale chest band (UNITY '26)
 *   left       cream shirt with a red pocket square (enlarged so it reads at hub zoom)
 *   salt       charcoal top with a bold black-and-white check keffiyeh (drawn plainly)
 *   grassroots green tee and a canvas tote
 *   regional   red-brown check flannel
 *   observer   grey tee with a big OBSERVER card on the lanyard
 *   media      purple jacket, press pass, cap, notepad (filming is banned)
 *   liberal    pale blue button shirt
 * Non-faction NPCs: secretariat (hi-vis "please be kind" vest), security (dark uniform, cap),
 * delegate (plain tee, no tag).
 */
import * as THREE from 'three';
import type { FactionId } from '../../sim/ids';
import type { Look } from '../../sim/save';
import { createRng } from '../../sim/rng';
import { INK, PAL } from './palette';
import { BODY, TINY, drawText, textWidth } from './font';
import { decalTex, px, rect } from './textures';
import { col, step } from './materials';
import { LowResPipeline, OUTLINE } from './pipeline';
import { blobShadow } from './props';

export type CharacterKind = FactionId | 'secretariat' | 'security' | 'delegate';
export type Pose = 'idle' | 'walk' | 'argue' | 'placard' | 'notepad' | 'papers' | 'wave' | 'cheer';
export type Mouth = 'smile' | 'flat' | 'shout' | 'o';

export interface TagSpec {
  text: string;
  bg: string;
  fg: string;
}

/** Default name tag per kind (pixel tags over heads). */
export const KIND_TAGS: Record<CharacterKind, TagSpec | null> = {
  unity: { text: 'UNITY', bg: PAL.unity[1], fg: PAL.paper },
  left: { text: 'LEFT', bg: PAL.left[2], fg: PAL.paper },
  salt: { text: 'SALT', bg: INK, fg: PAL.paper },
  grassroots: { text: 'INDIE', bg: PAL.grassroots[1], fg: PAL.paper },
  regional: { text: 'REGIONAL', bg: PAL.regional[1], fg: PAL.paper },
  observer: { text: 'OBSERVER', bg: PAL.observer[1], fg: INK },
  media: { text: 'MEDIA', bg: PAL.media[1], fg: PAL.paper },
  liberal: { text: 'LIBERAL', bg: PAL.liberal[0], fg: PAL.paper },
  secretariat: { text: 'SECRETARIAT', bg: PAL.vest[1], fg: INK },
  security: { text: 'SECURITY', bg: PAL.guard[1], fg: PAL.paper },
  delegate: null,
};

export interface CharacterOptions {
  kind: CharacterKind;
  /** Optional look; anything missing is rolled from `seed`. */
  look?: Partial<Look>;
  /** Seed for rolled looks (skin, hair) and idle phase. */
  seed?: number;
  /** Tag override: a TagSpec, a text (kind colours), or null for none. */
  tag?: TagSpec | string | null;
  pose?: Pose;
  mouth?: Mouth;
  /** Adds the cyan lanyard (the player). */
  player?: boolean;
  /** Overall scale (default 1.15 as in the reference scene). */
  scale?: number;
}

export interface Character {
  readonly kind: CharacterKind;
  readonly id: number;
  readonly root: THREE.Group;
  readonly body: THREE.Group;
  readonly head: THREE.Group;
  readonly armL: THREE.Group;
  readonly armR: THREE.Group;
  readonly legL: THREE.Group;
  readonly legR: THREE.Group;
  /** Name-tag anchor above the head (world position via getWorldPosition). */
  readonly anchor: THREE.Object3D;
  tag: TagSpec | null;
  pose: Pose;
  /** Advance idle/walk animation. `t` in seconds; `speed` 0..1 blends in the walk cycle. */
  update(t: number, speed?: number): void;
  /** Swap the face expression. */
  setMouth(m: Mouth): void;
  dispose(): void;
}

let nextCharacterId = 1;
/** Outline ids 1..999 are reserved for characters. */
const allocId = (): number => {
  const id = nextCharacterId;
  nextCharacterId = (nextCharacterId % 999) + 1;
  return id;
};

const SHIRT: Record<CharacterKind, { base: string; dark: string }> = {
  unity: { base: PAL.unity[1], dark: PAL.unity[0] },
  left: { base: PAL.left[1], dark: PAL.left[0] },
  salt: { base: PAL.salt[1], dark: PAL.salt[0] },
  grassroots: { base: PAL.grassroots[1], dark: PAL.grassroots[0] },
  regional: { base: PAL.regional[1], dark: PAL.regional[0] },
  observer: { base: PAL.observer[1], dark: PAL.observer[0] },
  media: { base: PAL.media[1], dark: PAL.media[0] },
  liberal: { base: PAL.liberal[1], dark: PAL.liberal[0] },
  secretariat: { base: PAL.vest[1], dark: PAL.vest[0] },
  security: { base: PAL.guard[1], dark: PAL.guard[0] },
  delegate: { base: PAL.flyer[2], dark: PAL.unity[0] },
};

const PANTS: Record<CharacterKind, string> = {
  unity: PAL.pants[0], left: PAL.pants[2], salt: PAL.pants[0], grassroots: PAL.pants[1],
  regional: PAL.pants[2], observer: PAL.pants[1], media: PAL.pants[0], liberal: PAL.wood[2],
  secretariat: PAL.pants[1], security: PAL.guard[0], delegate: PAL.pants[1],
};

interface FaceSpec {
  skin: string;
  hair: string;
  style: number;
  glasses: boolean;
  mouth: Mouth;
}

const texCache = new Map<string, THREE.CanvasTexture>();
function cached(key: string, make: () => THREE.CanvasTexture): THREE.CanvasTexture {
  let t = texCache.get(key);
  if (!t) {
    t = make();
    texCache.set(key, t);
  }
  return t;
}

function faceTex(f: FaceSpec): THREE.CanvasTexture {
  return cached(`face:${JSON.stringify(f)}`, () =>
    decalTex(8, 8, (g) => {
      rect(g, 0, 0, 8, 8, f.skin);
      rect(g, 0, 0, 8, f.style === 1 ? 3 : f.style === 2 ? 1 : 2, f.hair);
      if (f.glasses) {
        rect(g, 1, 3, 6, 2, INK);
        px(g, 2, 3, PAL.glass[2]);
        px(g, 5, 3, PAL.glass[2]);
      } else {
        px(g, 2, 3, PAL.paper);
        px(g, 5, 3, PAL.paper);
        px(g, 2, 4, INK);
        px(g, 5, 4, INK);
      }
      const lip = '#5a1418';
      if (f.mouth === 'shout') {
        rect(g, 3, 5, 2, 2, lip);
        px(g, 3, 5, PAL.paper);
      } else if (f.mouth === 'smile') {
        px(g, 2, 5, lip);
        rect(g, 3, 6, 2, 1, lip);
        px(g, 5, 5, lip);
      } else if (f.mouth === 'o') {
        rect(g, 3, 5, 2, 2, lip);
      } else rect(g, 3, 6, 2, 1, lip);
    }),
  );
}
const sideTex = (f: FaceSpec): THREE.CanvasTexture =>
  cached(`side:${f.skin}${f.hair}${f.style}`, () =>
    decalTex(8, 8, (g) => {
      rect(g, 0, 0, 8, 8, f.skin);
      rect(g, 0, 0, 8, f.style === 2 ? 1 : 3, f.hair);
      if (f.style !== 2) rect(g, 0, 0, 4, 5, f.hair);
      if (f.style === 1) rect(g, 0, 0, 3, 8, f.hair);
    }),
  );
const backTex = (f: FaceSpec): THREE.CanvasTexture =>
  cached(`back:${f.skin}${f.hair}${f.style}`, () =>
    decalTex(8, 8, (g) => {
      rect(g, 0, 0, 8, f.style === 1 ? 8 : f.style === 2 ? 2 : 6, f.hair);
      if (f.style !== 1) rect(g, 0, f.style === 2 ? 2 : 6, 8, f.style === 2 ? 6 : 2, f.skin);
    }),
  );

const tinyFont = TINY;

/** Shirt front decal: where each faction's colour block lives. */
function shirtFront(kind: CharacterKind): THREE.CanvasTexture {
  return cached(`shirt:${kind}`, () =>
    decalTex(24, 24, (g) => {
      const { base, dark } = SHIRT[kind];
      rect(g, 0, 0, 24, 24, base);
      rect(g, 9, 0, 6, 2, dark);
      rect(g, 10, 2, 4, 1, dark);
      switch (kind) {
        case 'unity':
          // wide pale chest band carrying the big lettering
          rect(g, 0, 6, 24, 13, PAL.unity[2]);
          drawText(g, 'UNITY', (24 - textWidth('UNITY', tinyFont)) >> 1, 7, PAL.unity[0], { font: tinyFont });
          drawText(g, "'26", (24 - textWidth("'26", tinyFont)) >> 1, 13, PAL.unity[0], { font: tinyFont });
          break;
        case 'left':
          // button placket and a bigger red pocket square (reads at hub zoom)
          rect(g, 11, 3, 1, 21, dark);
          for (let y = 5; y < 24; y += 5) px(g, 12, y, dark);
          rect(g, 13, 5, 10, 10, PAL.left[2]);
          rect(g, 13, 5, 10, 1, '#8e1219');
          drawText(g, 'SL', 15, 8, PAL.left[1], { font: tinyFont });
          break;
        case 'regional':
          for (let i = 0; i < 24; i += 4) {
            rect(g, i, 0, 2, 24, PAL.regional[0]);
            rect(g, 0, i, 24, 2, PAL.regional[0]);
          }
          rect(g, 11, 3, 2, 21, PAL.regional[2]);
          break;
        case 'observer':
          rect(g, 9, 0, 1, 8, PAL.you[0]);
          rect(g, 14, 0, 1, 8, PAL.you[0]);
          rect(g, 5, 8, 14, 11, PAL.paper);
          rect(g, 5, 8, 14, 2, PAL.flyer[2]);
          drawText(g, 'OBS', 7, 12, INK, { font: tinyFont });
          break;
        case 'media':
          rect(g, 3, 7, 8, 9, PAL.paper);
          rect(g, 3, 7, 8, 2, PAL.flyer[0]);
          rect(g, 4, 11, 6, 1, INK);
          rect(g, 4, 13, 4, 1, INK);
          rect(g, 6, 0, 1, 7, PAL.paper);
          rect(g, 13, 0, 1, 24, dark);
          break;
        case 'liberal':
          rect(g, 11, 3, 1, 21, PAL.liberal[0]);
          for (let y = 5; y < 24; y += 5) px(g, 12, y, PAL.liberal[0]);
          rect(g, 0, 0, 24, 1, PAL.liberal[2]);
          rect(g, 8, 0, 8, 3, PAL.liberal[2]);
          break;
        case 'secretariat':
          rect(g, 0, 10, 24, 3, PAL.paper);
          drawText(g, 'BE KIND', 0, 16, INK, { font: tinyFont });
          break;
        case 'security':
          rect(g, 3, 6, 6, 4, PAL.marker[1]);
          rect(g, 0, 20, 24, 2, INK);
          break;
        case 'grassroots':
          rect(g, 4, 7, 16, 9, PAL.grassroots[2]);
          drawText(g, 'GRASS', 3, 9, PAL.grassroots[0], { font: tinyFont });
          break;
        default:
          break;
      }
    }),
  );
}

const keffiyehTex = (): THREE.CanvasTexture =>
  cached('keffiyeh', () =>
    decalTex(9, 9, (g) => {
      rect(g, 0, 0, 9, 9, PAL.paper);
      for (let i = 0; i < 9; i += 3) {
        rect(g, i, 0, 1, 9, INK);
        rect(g, 0, i, 9, 1, INK);
      }
      rect(g, 0, 8, 9, 1, INK);
    }),
  );

function box(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z: number, parent: THREE.Object3D): THREE.Mesh {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y, z);
  parent.add(b);
  return b;
}

/** Build a character. Add `character.root` to your scene; call `update(t)` every frame. */
export function makeCharacter(o: CharacterOptions): Character {
  const kind = o.kind;
  const rng = createRng(o.seed ?? 1);
  const look: Look = {
    skin: o.look?.skin ?? rng.int(0, PAL.skin.length - 1),
    hair: o.look?.hair ?? rng.int(0, 3),
    hairStyle: o.look?.hairStyle ?? rng.int(0, 2),
    glasses: o.look?.glasses ?? rng.chance(0.25),
    tote: o.look?.tote ?? (kind === 'grassroots' || rng.chance(0.15)),
  };
  const skinC = PAL.skin[look.skin % PAL.skin.length] as string;
  const hairC = PAL.hair[look.hair % PAL.hair.length] as string;
  const face: FaceSpec = { skin: skinC, hair: hairC, style: look.hairStyle % 4, glasses: look.glasses, mouth: o.mouth ?? 'smile' };

  const root = new THREE.Group();
  root.scale.setScalar(o.scale ?? 1.15);
  const body = new THREE.Group();
  root.add(body);
  const skin = col(skinC);
  const pants = col(PANTS[kind]);
  const shoe = col(INK);
  const leg = (sx: number): THREE.Group => {
    const p = new THREE.Group();
    p.position.set(sx * 0.15, 0.8, 0);
    body.add(p);
    box(0.26, 0.72, 0.28, pants, 0, -0.36, 0, p);
    box(0.3, 0.12, 0.38, shoe, 0, -0.74, 0.04, p);
    return p;
  };
  const legL = leg(-1);
  const legR = leg(1);
  const { base } = SHIRT[kind];
  const shirt = col(base);
  const front = step({ map: shirtFront(kind) });
  box(0.72, 0.72, 0.4, [shirt, shirt, shirt, shirt, front, shirt], 0, 1.16, 0, body);
  const arm = (sx: number): THREE.Group => {
    const p = new THREE.Group();
    p.position.set(sx * 0.46, 1.46, 0);
    body.add(p);
    box(0.22, 0.36, 0.24, kind === 'secretariat' ? col(PAL.flyer[2]) : shirt, 0, -0.16, 0, p);
    box(0.19, 0.36, 0.21, skin, 0, -0.5, 0, p);
    return p;
  };
  const armL = arm(-1);
  const armR = arm(1);
  box(0.24, 0.1, 0.24, skin, 0, 1.55, 0, body);
  const head = new THREE.Group();
  head.position.y = 1.9;
  body.add(head);
  const hairM = col(hairC);
  const faceM = step({ map: faceTex(face) });
  const sideM = step({ map: sideTex(face) });
  const headMesh = box(0.66, 0.62, 0.6, [sideM, sideM, hairM, skin, faceM, step({ map: backTex(face) })], 0, 0, 0, head);
  if (face.style !== 2) box(0.7, 0.14, 0.64, hairM, 0, 0.34, -0.02, head);
  if (face.style === 1) box(0.7, 0.56, 0.12, hairM, 0, -0.08, -0.29, head);
  if (face.style === 3) box(0.28, 0.24, 0.24, hairM, 0, 0.5, -0.12, head);

  // ---- faction props
  if (kind === 'salt') {
    const kM = step({ map: keffiyehTex() });
    box(0.9, 0.26, 0.52, kM, 0, 1.53, 0, body);
    box(0.42, 0.5, 0.08, kM, -0.14, 1.22, 0.22, body).rotation.z = 0.16;
    box(0.34, 0.4, 0.08, kM, 0.18, 1.28, -0.22, body);
    for (let i = 0; i < 4; i++) box(0.04, 0.1, 0.04, col(INK), -0.28 + i * 0.08, 0.93, 0.25, body);
  }
  if (kind === 'media' || kind === 'security') {
    const capM = col(kind === 'media' ? PAL.media[0] : PAL.guard[0]);
    box(0.72, 0.14, 0.68, capM, 0, 0.36, 0, head);
    box(0.56, 0.06, 0.32, capM, 0, 0.3, 0.44, head);
  }
  if (kind === 'media') {
    armL.rotation.x = -0.8;
    box(0.28, 0.36, 0.05, col(PAL.paper), 0, -0.64, 0.14, armL).rotation.x = 0.6;
    box(0.28, 0.07, 0.06, col(PAL.media[0]), 0, -0.49, 0.2, armL).rotation.x = 0.6;
  }
  if (look.tote) {
    const tote = box(0.36, 0.42, 0.1, col(PAL.concrete[3]), 0.5, 0.95, 0.02, body);
    box(0.05, 0.4, 0.05, col(PAL.concrete[1]), 0.48, 1.3, 0.02, body);
    tote.rotation.z = 0.05;
  }
  if (o.player) {
    const ly = col(PAL.you[1]);
    box(0.07, 0.44, 0.05, ly, -0.13, 1.33, 0.21, body).rotation.z = -0.35;
    box(0.07, 0.44, 0.05, ly, 0.13, 1.33, 0.21, body).rotation.z = 0.35;
    box(0.22, 0.28, 0.05, col(PAL.paper), 0, 1.05, 0.22, body);
    box(0.22, 0.08, 0.06, ly, 0, 1.16, 0.225, body);
  }
  if (o.pose === 'placard') {
    const plTex = cached('placard', () =>
      decalTex(40, 24, (g) => {
        rect(g, 0, 0, 40, 24, PAL.paper);
        rect(g, 0, 0, 40, 3, PAL.flyer[0]);
        rect(g, 0, 21, 40, 3, PAL.flyer[0]);
        ['FREE', 'EDUCATION'].forEach((t, i) => drawText(g, t, (40 - textWidth(t, TINY)) >> 1, 6 + i * 7, INK, { font: TINY }));
      }),
    );
    armR.rotation.x = -0.35;
    armR.rotation.z = 0.12;
    const pl = new THREE.Group();
    pl.position.set(0, -0.62, 0.05);
    armR.add(pl);
    box(0.07, 1.7, 0.07, col(PAL.wood[2]), 0, 0.7, 0, pl);
    const bm = col(PAL.concrete[3]);
    box(1.05, 0.63, 0.05, [bm, bm, bm, bm, step({ map: plTex }), bm], 0, 1.55, 0.05, pl);
    armL.rotation.x = -0.6;
    const bundle = new THREE.Group();
    bundle.position.set(0, -0.58, 0.14);
    armL.add(bundle);
    for (let i = 0; i < 4; i++) box(0.3, 0.07, 0.4, col(i === 3 ? PAL.flyer[0] : PAL.paper), 0, i * 0.07, 0, bundle);
  }
  if (o.pose === 'papers') {
    armL.rotation.x = -1.0;
    armR.rotation.x = -1.0;
    const papers = new THREE.Group();
    papers.position.set(0, 0.98, 0.45);
    body.add(papers);
    for (let i = 0; i < 4; i++) box(0.5, 0.06, 0.38, col(i % 2 ? PAL.paper : PAL.concrete[3]), 0, i * 0.065, 0, papers).rotation.y = (i - 1.5) * 0.06;
    box(0.5, 0.06, 0.38, col(PAL.flyer[1]), 0.03, 0.27, 0, papers).rotation.y = 0.2;
  }

  const anchor = new THREE.Object3D();
  anchor.position.y = 2.55;
  root.add(anchor);
  const shadow = blobShadow(0.55, 0.45);
  root.add(shadow);

  const id = allocId();
  LowResPipeline.mark(root, id, OUTLINE.character);

  const tagIn = o.tag;
  const kindTag = KIND_TAGS[kind];
  const tag: TagSpec | null =
    tagIn === null ? null : typeof tagIn === 'string' ? { text: tagIn, bg: kindTag?.bg ?? PAL.ui.chip, fg: kindTag?.fg ?? PAL.paper } : tagIn ?? kindTag;
  const ph = rng.range(0, 6);
  const swap = rng.chance(0.5);

  const c: Character = {
    kind,
    id,
    root,
    body,
    head,
    armL,
    armR,
    legL,
    legR,
    anchor,
    tag,
    pose: o.pose ?? 'idle',
    update(t, speed = 0) {
      const s = t * 2.4 + ph;
      body.position.y = Math.abs(Math.sin(s)) * 0.06 * (1 - speed);
      head.rotation.z = Math.sin(s * 0.5) * 0.05;
      if (speed > 0.05) {
        const w = Math.sin(t * 11) * 0.7 * speed;
        legL.rotation.x = w;
        legR.rotation.x = -w;
        if (c.pose !== 'papers' && c.pose !== 'placard') {
          armL.rotation.x = -w * 0.8;
          armR.rotation.x = w * 0.8;
        }
        body.position.y = Math.abs(Math.sin(t * 11)) * 0.08 * speed;
        return;
      }
      legL.rotation.x = 0;
      legR.rotation.x = 0;
      switch (c.pose) {
        case 'argue': {
          const A = swap ? armL : armR;
          const B = swap ? armR : armL;
          A.rotation.x = -1.9 + Math.sin(t * 5 + ph) * 0.55;
          A.rotation.z = swap ? -0.2 : 0.2;
          B.rotation.x = -0.5 + Math.sin(t * 3.3 + ph) * 0.35;
          B.rotation.z = swap ? 0.25 : -0.25;
          body.rotation.x = 0.08 + Math.sin(t * 5 + ph) * 0.04;
          head.rotation.y = Math.sin(t * 3 + ph) * 0.12;
          break;
        }
        case 'placard':
          armR.rotation.x = -0.35 + Math.sin(t * 1.8 + ph) * 0.12;
          head.rotation.y = Math.sin(t * 0.9) * 0.2;
          break;
        case 'notepad':
          armR.rotation.x = -1.2 + Math.sin(t * 6 + ph) * 0.1;
          head.rotation.y = Math.sin(t * 0.8) * 0.25;
          break;
        case 'wave':
          armR.rotation.z = 2.6 + Math.sin(t * 8 + ph) * 0.35;
          break;
        case 'cheer':
          armL.rotation.z = -2.7 + Math.sin(t * 7 + ph) * 0.2;
          armR.rotation.z = 2.7 - Math.sin(t * 7 + ph) * 0.2;
          body.position.y = Math.abs(Math.sin(t * 7 + ph)) * 0.12;
          break;
        case 'papers':
          break;
        default:
          if (kind !== 'media') {
            armL.rotation.x = 0;
            armR.rotation.x = 0;
          }
          head.rotation.y = Math.sin(t * 0.7 + ph) * 0.15;
      }
    },
    setMouth(m) {
      face.mouth = m;
      const mats = headMesh.material as THREE.Material[];
      mats[4] = step({ map: faceTex(face) });
    },
    dispose() {
      root.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) mesh.geometry.dispose();
      });
      root.removeFromParent();
    },
  };
  return c;
}

/** The character kind for a player faction (identity today, kept as a seam). */
export const kindForFaction = (f: FactionId): CharacterKind => f;

/** Pixel width of a name tag for layout (tags.ts draws it). */
export const tagWidth = (t: TagSpec): number => textWidth(t.text, BODY) + 6;
