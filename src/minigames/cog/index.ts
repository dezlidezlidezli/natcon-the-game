/** M1 Cog the motions (L8 Library). Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { cogSim } from './sim';
import { createCogView } from './view';

export default defineMinigame({
  meta,
  sim: cogSim,
  createView: createCogView,
  options: { gl: true, backdrop: PAL.brick[0] },
});
