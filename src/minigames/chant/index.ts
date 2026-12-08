/** X4 Chant-off. Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { chantSim } from './sim';
import { createChantView } from './view';

export default defineMinigame({
  meta,
  sim: chantSim,
  createView: createChantView,
  options: { gl: true, backdrop: PAL.grass[1] },
});
