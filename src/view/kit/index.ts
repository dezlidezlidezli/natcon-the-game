/**
 * THE KIT BARREL for minigame views and the hub. Import view-side helpers from here:
 *   import { PAL, INK, draw, delegateSprite, ... } from '../../view/kit';
 * Audio comes only from 'src/audio/index.ts'. Sims never import this (no DOM in sims).
 */
export * as draw from './draw';
export { sprite, drawSprite, panel, card, button, chip, meter, fill, dottedPath, line, outlinedText, centredText } from './draw';
export type { Ctx, Rect, SpriteRows, SpritePalette, ButtonVariant } from './draw';
export { GestureSource, TraceRecorder, STICK_RADIUS, type GestureEvent, type StickState } from './input';
export { haptic } from './haptics';
export { Ui, drawHud, type HitSpec, type Overlay } from './ui';
export { PAL, INK, hex } from '../render/palette';
export { BODY, TINY, LINE_H, CAP_H, drawText, drawTextBlock, textWidth, wrapText, textFits, fitText } from '../render/font';
export { LOOKS, KIND_TAGS, delegateSprite, type CharacterKind, type KindLook, type TagSpec } from '../render/looks';
export { getFrame, onFrameChange, type Frame } from '../frame';
export { defineMinigame, type MinigameDef, type MinigameView, type ViewHost, type ViewKit, type GlHost } from '../minigame-view';
