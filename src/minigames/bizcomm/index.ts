/** M2 Business committee. Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { bizcommSim } from './sim';
import { createBizcommView } from './view';

export default defineMinigame({
  meta,
  sim: bizcommSim,
  createView: createBizcommView,
  options: { gl: true, backdrop: PAL.wood[1] },
});
