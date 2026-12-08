/** M6 Mix the punch. Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { punchSim } from './sim';
import { createPunchView } from './view';

export default defineMinigame({
  meta,
  sim: punchSim,
  createView: createPunchView,
  options: { gl: true, backdrop: PAL.glass[0] },
});
