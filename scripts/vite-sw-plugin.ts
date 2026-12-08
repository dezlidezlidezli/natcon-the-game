// Generates dist/sw.js after the build: a precache list of every emitted file plus a version derived
// from the content of all of them (so any change ships a new worker).
//
// Hand-rolled instead of vite-plugin-pwa: no workbox dependency tree, nothing that can break with
// Vite/Rolldown upgrades, relative base ('./') needs no special handling, and we need full control
// of when an update is applied (never mid-minigame). Same design as the shipped Whiteout game.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import type { Plugin, ResolvedConfig } from 'vite';

const here = fileURLToPath(new URL('.', import.meta.url));

/** Files under dist/ that the worker must NOT precache (only needed online, or worker-internal). */
export const precacheExclude = (rel: string): boolean =>
  rel === 'sw.js' ||
  rel === 'version.json' ||
  rel === '.nojekyll' ||
  rel === 'og.png' || // link-preview image: only fetched by crawlers
  rel.endsWith('.map') ||
  rel.startsWith('guide/') || // install walkthrough videos: only used before installing
  rel.startsWith('screenshots/'); // manifest screenshots: only used by the browser's install UI

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

/** Build stamp shown in the Menu and ?probe=1: short commit hash + build time (UTC). */
function buildStamp(): { id: string; time: string } {
  let id = process.env.NC_BUILD_ID || '';
  if (!id) {
    try {
      id = execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    } catch {
      id = 'nogit';
    }
  }
  return { id, time: new Date().toISOString().slice(0, 16).replace('T', ' ') + 'Z' };
}

export function natconServiceWorker(): Plugin {
  let config: ResolvedConfig;
  const stamp = buildStamp();
  return {
    name: 'natcon-sw',
    apply: 'build',
    config() {
      // Read in src/pwa/build.ts (guarded with typeof: undefined in dev).
      return { define: { __NC_BUILD__: JSON.stringify(stamp) } };
    },
    configResolved(c) {
      config = c;
    },
    closeBundle() {
      const outDir = resolve(config.root, config.build.outDir);
      if (!existsSync(join(outDir, 'index.html'))) return;
      const files = walk(outDir)
        .map((f) => relative(outDir, f).split(sep).join('/'))
        .filter((f) => !precacheExclude(f))
        .sort();
      const hash = createHash('sha256');
      for (const f of files) {
        hash.update(f);
        hash.update(readFileSync(join(outDir, f)));
      }
      const version = hash.digest('hex').slice(0, 12);
      const template = readFileSync(resolve(here, 'sw-template.js'), 'utf8');
      const sw = template
        .replace("'__NC_VERSION__'", JSON.stringify(version))
        .replace('__NC_FILES__', JSON.stringify(files));
      writeFileSync(join(outDir, 'sw.js'), sw);
      writeFileSync(join(outDir, 'version.json'), JSON.stringify({ version, build: stamp, files: files.length }) + '\n');
      // GitHub Pages: serve files starting with _ and skip Jekyll processing.
      writeFileSync(join(outDir, '.nojekyll'), '');
      config.logger.info(`natcon-sw: sw.js version ${version}, ${files.length} files precached`);
    },
  };
}
