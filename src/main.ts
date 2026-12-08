/**
 * Boot. Order matters: save + settings first, then the app shell, then the PWA layer.
 *
 * Dev harness (also works in production builds):
 *   ?mg=<id>              open a minigame directly (tutorial card first)
 *   &seed=<n>             fixed seed            &faction=<f>  play as a faction
 *   &skip=1               skip the tutorial card
 *   &autoplay=<bot>       drive the round with a bot from the folder's bots.ts (e.g. win, fail)
 *   ?probe=1              frame / safe-area debug overlay
 */
import './style.css';
import { App } from './view/app';
import { installSaveTriggers, loadSave, flushSave } from './view/store';
import { applySettings } from './view/settings';
import { initAudio } from './audio/index';
import { installProbe } from './view/probe';
import { playMinigame } from './view/minigame-host';
import { isBuilt, loadBots, loadMinigame } from './minigames/registry';
import { isFactionId } from './sim/ids';
import { isMinigameId } from './sim/ids';
import { events } from './sim/events';
import { startHub } from './hub/index';
// ---- PWA hook (src/pwa is owned by the PWA agent) ----
import { initPwa, notifyGameReady, notifyMinigameCompleted, setInteractive } from './pwa/index';
// ---- end PWA hook ----

const root = document.getElementById('app') ?? document.body.appendChild(document.createElement('div'));
root.id = 'app';

const save = loadSave();
installSaveTriggers();
applySettings(save.settings);
initAudio({ muted: !save.settings.sound });

const app = new App(root);
app.start();

// ---- PWA hook ----
initPwa({ beforeReload: () => void flushSave(true) });
window.addEventListener('nc-ready', () => notifyGameReady(), { once: true });
events.on('minigame:start', () => setInteractive(true));
events.on('minigame:finish', () => {
  setInteractive(false);
  notifyMinigameCompleted();
});
events.on('minigame:exit', () => setInteractive(false));
// ---- end PWA hook ----

const q = new URLSearchParams(location.search);
if (q.get('probe') === '1') installProbe(root);

async function boot(): Promise<void> {
  const mg = q.get('mg');
  if (mg && isMinigameId(mg) && isBuilt(mg)) {
    const def = await loadMinigame(mg);
    const faction = q.get('faction');
    const seed = q.has('seed') ? Number(q.get('seed')) >>> 0 : undefined;
    const botName = q.get('autoplay');
    const bots = botName ? await loadBots(mg) : null;
    await playMinigame(app, def, {
      seed,
      faction: faction && isFactionId(faction) ? faction : undefined,
      skipTutorial: q.get('skip') === '1',
      autoplay: (botName && bots?.[botName]) || null,
    });
  }
  startHub(app);
}

void boot();
