// DOM building blocks for PWA overlays: chunky pixel panels, buttons, bottom sheets, toasts.
// Everything lives in one fixed layer above the game canvas.

import { pixelText, type PixelTextOptions } from './pixelfont';

let layer: HTMLDivElement | null = null;

export function getLayer(): HTMLDivElement {
  if (layer && layer.isConnected) return layer;
  layer = document.createElement('div');
  layer.id = 'ncp-layer';
  document.body.appendChild(layer);
  return layer;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  ...children: Array<Node | string | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const c of children) if (c) e.append(c);
  return e;
}

export const text = (s: string, o?: PixelTextOptions): HTMLSpanElement => pixelText(s, o);
export const title = (s: string): HTMLSpanElement =>
  pixelText(s, { scale: 3, color: '#ffc83a', align: 'left' });

export type ButtonKind = 'go' | 'plain' | 'link';

export function button(label: string, kind: ButtonKind, onTap: () => void, id?: string): HTMLButtonElement {
  const b = el('button', 'ncp-btn ncp-btn-' + kind);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  if (id) b.dataset.ncp = id;
  b.append(pixelText(label, { scale: 2, wrap: false, color: kind === 'link' ? '#d8c584' : '#f6f0dc' }));
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onTap();
  });
  return b;
}

/** A row: [left icon] [text], used for instruction steps. */
export function step(n: number, icons: Node[], body: Node[]): HTMLDivElement {
  const num = el('span', 'ncp-step-n', text(String(n), { scale: 2, wrap: false, color: '#17120e', shadow: null }));
  const iconBox = el('span', 'ncp-step-icons', ...icons);
  return el('div', 'ncp-step', num, el('div', 'ncp-step-body', ...body), iconBox);
}

export interface Sheet {
  root: HTMLDivElement;
  panel: HTMLDivElement;
  close: () => void;
}

const openSheets = new Map<string, Sheet>();

/** Modal bottom sheet with a scrim. Tapping the scrim or Close dismisses. */
export function openSheet(id: string, build: (close: () => void) => Node[], onClose?: () => void): Sheet {
  openSheets.get(id)?.close();
  const root = el('div', 'ncp-scrim');
  root.dataset.ncp = id;
  const panel = el('div', 'ncp-panel ncp-sheet ncp-scroll');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  let closed = false;
  const close = (): void => {
    if (closed) return;
    closed = true;
    openSheets.delete(id);
    root.classList.add('ncp-out');
    setTimeout(() => root.remove(), 160);
    document.removeEventListener('keydown', onKey);
    onClose?.();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  root.addEventListener('click', (e) => {
    if (e.target === root) close();
  });
  panel.append(...build(close));
  root.append(panel);
  getLayer().append(root);
  const sheet = { root, panel, close };
  openSheets.set(id, sheet);
  // Move focus into the dialog (not onto a button, which would look preselected).
  panel.tabIndex = -1;
  requestAnimationFrame(() => panel.focus({ preventScroll: true }));
  return sheet;
}

export function isSheetOpen(id?: string): boolean {
  return id ? openSheets.has(id) : openSheets.size > 0;
}

export function closeAllSheets(): void {
  for (const s of [...openSheets.values()]) s.close();
}

/** Non-modal card anchored at the bottom (install offer, import offer, update). */
export function card(id: string, where: 'top' | 'bottom', children: Node[]): { root: HTMLDivElement; close: () => void } {
  getLayer().querySelector(`[data-ncp="${id}"]`)?.remove();
  const root = el('div', `ncp-panel ncp-card ncp-card-${where}`);
  root.dataset.ncp = id;
  root.setAttribute('role', 'region');
  root.append(...children);
  getLayer().append(root);
  let closed = false;
  return {
    root,
    close: () => {
      if (closed) return;
      closed = true;
      root.classList.add('ncp-out');
      setTimeout(() => root.remove(), 160);
    },
  };
}

export function toast(id: string, message: string, ms = 2600): void {
  const c = card(id, 'bottom', [text(message, { scale: 2, align: 'center' })]);
  c.root.classList.add('ncp-toast');
  c.root.setAttribute('role', 'status');
  setTimeout(c.close, ms);
}

export async function copyText(s: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(s);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = s;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, s.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/** Replace the bitmap label of a button (e.g. "Copy" -> "Copied"). */
export function relabel(b: HTMLButtonElement, label: string): void {
  b.setAttribute('aria-label', label);
  const kind = b.classList.contains('ncp-btn-link') ? '#d8c584' : '#f6f0dc';
  b.replaceChildren(pixelText(label, { scale: 2, wrap: false, color: kind }));
}
