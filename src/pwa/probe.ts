// ?probe=1 readout for the PWA layer: which build is running (JS bundle, service worker, server)
// and the last picture-in-picture attempt, so a tester can read it back from a real phone.

import { lastPipAttempt, onPipAttempt } from './guide/pip';
import { swStatus } from './sw-client';
import { getBuildLabel } from './build';

/** The running JS bundle's own file name (content-hashed in a build: a stale tab shows the old one). */
export function jsBuildId(): string {
  try {
    return new URL(import.meta.url).pathname.split('/').pop() || '?';
  } catch {
    return '?';
  }
}

export function installPwaProbe(): void {
  let server = '…';
  const box = document.createElement('div');
  box.id = 'ncp-probe';
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText =
    'position:fixed;left:max(env(safe-area-inset-left),4px);bottom:max(env(safe-area-inset-bottom),4px);z-index:2147483000;' +
    'max-width:70vw;padding:4px 6px;background:rgba(0,0,0,.78);color:#ffc83a;font:10px/1.3 ui-monospace,Menlo,monospace;' +
    'white-space:pre-wrap;pointer-events:none';
  const draw = (): void => {
    const sw = swStatus();
    const a = lastPipAttempt();
    const lines = [
      getBuildLabel(),
      `js ${jsBuildId()}`,
      `sw ${sw.version ?? '-'}${sw.controlled ? '' : ' (not controlling)'}${sw.updateReady ? ' UPDATE WAITING' : ''}`,
      `server ${server}${sw.version && server !== '…' && !server.startsWith(sw.version) ? ' (STALE: reload)' : ''}`,
    ];
    if (a) {
      lines.push(
        `pip ${a.trigger} ${a.api} supports=${a.supports}`,
        `  ready=${a.readyState} paused=${a.paused} err=${a.error ?? '-'}`,
        `  mode=${a.mode ?? '…'} key=${a.key ?? '-'}`,
      );
    } else {
      lines.push('pip (no attempt yet)');
    }
    box.textContent = lines.join('\n');
  };
  void fetch('./version.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { version?: string; build?: { id: string } } | null) => {
      server = j?.version ? j.version + (j.build ? ' (' + j.build.id + ')' : '') : 'n/a (dev)';
      draw();
    })
    .catch(() => {
      server = 'offline';
      draw();
    });
  onPipAttempt(draw);
  setInterval(draw, 2000);
  document.body.appendChild(box);
  draw();
}
