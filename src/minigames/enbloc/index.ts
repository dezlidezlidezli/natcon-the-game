/** X15 En Bloc Rush. Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { enblocSim } from './sim';
import { createEnblocView } from './view';

export default defineMinigame({
  meta,
  sim: enblocSim,
  createView: createEnblocView,
  options: { gl: true, backdrop: PAL.concrete[1] },
});
