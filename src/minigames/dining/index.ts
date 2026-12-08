/** M3 Dining hall rush. Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { diningSim } from './sim';
import { createDiningView } from './view';

export default defineMinigame({
  meta,
  sim: diningSim,
  createView: createDiningView,
  options: { gl: true, backdrop: PAL.wood[0] },
});
