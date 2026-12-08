/** X8 Key AND Towel. Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { keytowelSim } from './sim';
import { createKeytowelView } from './view';

export default defineMinigame({
  meta,
  sim: keytowelSim,
  createView: createKeytowelView,
  options: { gl: true, backdrop: PAL.concrete[1] },
});
