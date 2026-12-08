// The floating install guide: picture-in-picture of a pre-rendered, silent walkthrough video.
//
// PiP must be requested inside a user gesture, on a video that already has its metadata. So the
// guide videos for this platform are preloaded into a hidden-but-rendered holder at startup
// (prepareGuideVideos), and floatGuide() is synchronous: the install sheet calls it in the same tap
// that opens it. If there was no gesture, the sheet re-tries on the first pointerdown/pointerup.
//
// The video never sits inline: on iOS an inline video in PiP turns into a large black panel
// ("This video is playing in picture in picture"), so the element lives in a 1 px holder instead.
// The files have no audio track (scripts/render-guide-videos.mjs uses -an) and the element is muted.

type WebkitVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
};
type Kind = 'webkit' | 'standard';

const videos = new Map<string, WebkitVideo>();
let holder: HTMLDivElement | null = null;
let kind: Kind | null | undefined;
let active: WebkitVideo | null = null;
let refused = false;
let requesting: WebkitVideo | null = null; // standard API: a request in flight
const listeners = new Set<(floating: boolean, closedByUser: boolean) => void>();

/** Feature detection (once). Callers must also exclude Android: there PiP shrinks the whole browser. */
export function pipKind(): Kind | null {
  if (kind !== undefined) return kind;
  kind = null;
  try {
    const v = document.createElement('video') as WebkitVideo;
    if (typeof v.webkitSetPresentationMode === 'function' && v.webkitSupportsPresentationMode?.('picture-in-picture')) kind = 'webkit';
    else if (document.pictureInPictureEnabled && typeof v.requestPictureInPicture === 'function') kind = 'standard';
  } catch {
    kind = null;
  }
  return kind;
}

/** Whether a float attempt can be made now (supported, not refused before). */
export function canFloat(): boolean {
  return !!pipKind() && !refused;
}

export function isFloating(): boolean {
  return !!active && inPip(active);
}

export function floatingKey(): string | null {
  return active && inPip(active) ? (active.dataset.key ?? null) : null;
}

/** closedByUser: the floating window was closed from outside (its own close button, or Stop). */
export function onFloatingChange(cb: (floating: boolean, closedByUser: boolean) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function inPip(v: WebkitVideo): boolean {
  return document.pictureInPictureElement === v || v.webkitPresentationMode === 'picture-in-picture';
}

function notify(closedByUser = false): void {
  const f = isFloating();
  for (const cb of listeners) cb(f, closedByUser);
}


function getHolder(): HTMLDivElement {
  if (holder && holder.isConnected) return holder;
  holder = document.createElement('div');
  holder.className = 'ncp-pip-holder';
  holder.setAttribute('aria-hidden', 'true');
  document.body.appendChild(holder);
  return holder;
}

function makeVideo(key: string): WebkitVideo {
  const v = document.createElement('video') as WebkitVideo;
  v.dataset.key = key;
  v.muted = true;
  v.defaultMuted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.disableRemotePlayback = true;
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.setAttribute('webkit-playsinline', '');
  v.setAttribute('x-webkit-airplay', 'deny');
  for (const [ext, type] of [
    ['mp4', 'video/mp4'],
    ['webm', 'video/webm'],
  ] as const) {
    const s = document.createElement('source');
    s.src = `./guide/${key}.${ext}`;
    s.type = type;
    v.append(s);
  }
  const sync = (): void => {
    let closed = false;
    if (active === v && !inPip(v)) {
      // The active video left PiP without us switching to another one: closed from outside.
      v.pause();
      active = null;
      closed = true;
    } else if (active !== v && !inPip(v)) {
      v.pause();
    }
    notify(closed);
  };
  v.addEventListener('enterpictureinpicture', sync);
  v.addEventListener('leavepictureinpicture', sync);
  v.addEventListener('webkitpresentationmodechanged', sync);
  getHolder().append(v);
  v.load();
  return v;
}

/** Start loading the guide videos this platform may float. Cheap (~50 KB each, pixel art). */
export function prepareGuideVideos(keys: string[]): void {
  if (!pipKind()) return;
  for (const k of keys) if (!videos.has(k)) videos.set(k, makeVideo(k));
}

/**
 * Float the guide for `key`. Synchronous so it can run inside the opening tap.
 * 'started': request sent (the floating state arrives via onFloatingChange).
 * 'pending': video not loaded yet, retry on the next gesture. 'unsupported': give up quietly.
 */
export function floatGuide(key: string): 'started' | 'pending' | 'unsupported' {
  const k = pipKind();
  if (!k || refused) return 'unsupported';
  let v = videos.get(key);
  if (!v) {
    v = makeVideo(key);
    videos.set(key, v);
  }
  if (active === v && inPip(v)) return 'started';
  if (v.error) return 'unsupported';
  // The standard API rejects before metadata (and that rejection is not a "no gesture" one), so
  // wait for the next tap there. WebKit's presentation mode is tried anyway: play() also kicks
  // loading on iOS, which may ignore preload.
  if (v.readyState < 1 && k === 'standard') {
    void v.play().catch(() => undefined);
    return 'pending';
  }
  const prev = active;
  if (prev !== v) {
    try {
      v.currentTime = 0; // a fresh float starts at step 1
    } catch {
      /* ignore */
    }
  }
  active = v;
  void v.play().catch(() => undefined);
  const fail = (): void => {
    if (active === v) active = prev;
    // NotAllowed (no gesture) is retried on the next tap; anything else: stop offering.
  };
  try {
    if (k === 'webkit') {
      v.webkitSetPresentationMode?.('picture-in-picture');
    } else {
      if (requesting === v) return 'started'; // pointerdown, pointerup and click of one tap
      requesting = v;
      v.requestPictureInPicture().then(
        () => {
          if (requesting === v) requesting = null;
        },
        (e: unknown) => {
          if (requesting === v) requesting = null;
          fail();
          if (!(e instanceof DOMException && e.name === 'NotAllowedError')) refused = true;
          notify();
        },
      );
    }
  } catch {
    fail();
    if (v.readyState < 1) return 'pending'; // not loaded yet: try again on the next tap
    refused = true;
    return 'unsupported';
  }
  if (prev && prev !== v) prev.pause();
  return 'started';
}

export function stopFloating(): void {
  const v = active;
  if (!v) return;
  try {
    if (document.pictureInPictureElement === v) void document.exitPictureInPicture();
    else if (v.webkitPresentationMode === 'picture-in-picture') v.webkitSetPresentationMode?.('inline');
  } catch {
    /* ignore */
  }
  v.pause();
  active = null;
  notify(true);
}
