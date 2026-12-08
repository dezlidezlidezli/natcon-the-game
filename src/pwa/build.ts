// The build stamp (short commit hash + build time), defined at build time by
// scripts/vite-sw-plugin.ts. Shown at the bottom of the Menu and in ?probe=1.

declare const __NC_BUILD__: { id: string; time: string } | undefined;

export function buildInfo(): { id: string; time: string } {
  return typeof __NC_BUILD__ !== 'undefined' && __NC_BUILD__ ? __NC_BUILD__ : { id: 'dev', time: '' };
}

/** e.g. "Build a1b2c3d · 2026-12-08 14:05Z". */
export function getBuildLabel(): string {
  const b = buildInfo();
  return 'Build ' + b.id + (b.time ? ' · ' + b.time : '');
}
