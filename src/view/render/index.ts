/**
 * THE 3D KIT BARREL (three.js): pipeline, stepped materials, palette textures, characters, props
 * and tags. Used by the hub and by minigames that set `options.gl`.
 */
export { LowResPipeline, OUTLINE } from './pipeline';
export { step, flat, col, tex, proud, withSnap, snapUniform } from './materials';
export { worldTex, decalTex, boxWorldUV, planeWorldUV, px, rect, TEXELS_PER_M, reseedTextures } from './textures';
export { makeCharacter, kindForFaction, tagWidth, type Character, type CharacterOptions, type Pose, type Mouth } from './characters';
export { LOOKS, KIND_TAGS, delegateSprite, type CharacterKind, type TagSpec } from './looks';
export {
  TEX, GROUND, propId, animateWater, box, groundPlane, groundStrip, groundShape, blobShadow, youRing, doorMarker,
  gumTree, bench, noticeboard, signBoard, building, type DoorMarker, type GumTree, type BuildingOptions,
} from './props';
export { drawTags, speechBubble, pixelPanel, placeLabel, doorTag, type TagItem, type TagRect } from './tags';
export { PixelLayer } from './layer';
export { PAL, INK, hex } from './palette';
export { BODY, TINY, drawText, textWidth, wrapText, drawTextBlock } from './font';
