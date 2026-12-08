/** M4 Avoid student media. Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { mediaSim } from './sim';
import { createMediaView } from './view';

export default defineMinigame({
  meta,
  sim: mediaSim,
  createView: createMediaView,
  // the stick is the view's own (small and faint), not the host's
  options: { gl: true, backdrop: PAL.grass[2] },
});
