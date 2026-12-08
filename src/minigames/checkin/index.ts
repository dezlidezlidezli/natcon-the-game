/** M5 Check-in: the reference minigame. Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { checkinSim } from './sim';
import { createCheckinView } from './view';

export default defineMinigame({
  meta,
  sim: checkinSim,
  createView: createCheckinView,
  options: { gl: true, backdrop: PAL.sky },
});
