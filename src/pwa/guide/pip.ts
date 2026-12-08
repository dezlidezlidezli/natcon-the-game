// Picture-in-picture for the install guide's inline video, plus a record of the last attempt for
// the ?probe=1 readout.
//
// What works on a real iPhone (owner's recording, build before 6643e7b): an INLINE, VISIBLE,
// already-PLAYING muted video, and webkitSetPresentationMode('picture-in-picture') called
// synchronously inside a tap. Floating a paused, hidden video was refused. So the sheet shows the
// video inline and requests PiP from the tap handler itself, with nothing awaited before the call.

export type WebkitVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
};

export interface PipAttempt {
  at: number;
  trigger: string;
  key: string | null;
  api: 'webkit' | 'standard' | 'none';
  readyState: number;
  paused: boolean;
  supports: boolean;
  error: string | null;
  /** Presentation mode 400 ms after the call ('picture-in-picture' = it worked). */
  mode: string | null;
}

let last: PipAttempt | null = null;
const watchers = new Set<() => void>();

export function lastPipAttempt(): PipAttempt | null {
  return last;
}

export function onPipAttempt(cb: () => void): () => void {
  watchers.add(cb);
  return () => watchers.delete(cb);
}

function changed(): void {
  for (const cb of watchers) cb();
}

/** PiP is possible for plain video here at all (WebKit presentation mode or the standard API). */
export function pipSupported(): boolean {
  try {
    const v = document.createElement('video') as WebkitVideo;
    if (typeof v.webkitSetPresentationMode === 'function' && v.webkitSupportsPresentationMode?.('picture-in-picture')) return true;
    return !!document.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function';
  } catch {
    return false;
  }
}

export function inPip(v: WebkitVideo): boolean {
  return document.pictureInPictureElement === v || v.webkitPresentationMode === 'picture-in-picture';
}

export function modeOf(v: WebkitVideo): string {
  return v.webkitPresentationMode ?? (document.pictureInPictureElement === v ? 'picture-in-picture' : 'inline');
}

/**
 * Ask for PiP. MUST be called synchronously inside an activation-granting event handler (click,
 * touchend, pointerup). `done(ok)` reports 400 ms later whether the video is floating.
 */
export function requestPip(v: WebkitVideo, trigger: string, done: (ok: boolean) => void): void {
  const supports = typeof v.webkitSetPresentationMode === 'function' && !!v.webkitSupportsPresentationMode?.('picture-in-picture');
  const a: PipAttempt = {
    at: Date.now(),
    trigger,
    key: v.dataset.key ?? null,
    api: supports ? 'webkit' : typeof v.requestPictureInPicture === 'function' ? 'standard' : 'none',
    readyState: v.readyState,
    paused: v.paused,
    supports,
    error: null,
    mode: null,
  };
  last = a;
  try {
    if (supports) {
      v.webkitSetPresentationMode!('picture-in-picture');
    } else if (a.api === 'standard') {
      v.requestPictureInPicture().catch((e: unknown) => {
        a.error = e instanceof Error ? e.name : String(e);
        changed();
      });
    } else {
      a.error = 'unsupported';
    }
  } catch (e) {
    a.error = e instanceof Error ? e.name : String(e);
  }
  changed();
  setTimeout(() => {
    a.mode = modeOf(v);
    changed();
    done(inPip(v));
  }, 400);
}

export function exitPip(v: WebkitVideo): void {
  try {
    if (document.pictureInPictureElement === v) void document.exitPictureInPicture();
    else if (v.webkitPresentationMode === 'picture-in-picture') v.webkitSetPresentationMode?.('inline');
  } catch {
    /* ignore */
  }
}
