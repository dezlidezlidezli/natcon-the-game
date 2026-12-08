/** X2 Quorum Pull. Default export is the MinigameDef the registry loads. */
import { PAL, defineMinigame } from '../../view/kit';
import { meta } from './meta';
import { quorumSim } from './sim';
import { createQuorumView } from './view';

export default defineMinigame({
  meta,
  sim: quorumSim,
  createView: createQuorumView,
  options: { gl: true, stick: true, backdrop: PAL.brick[0] },
});
