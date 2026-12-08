// The save-code sheet: copy a compact code of the save, or paste one to restore it.
// The game supplies the adapter (configurePwa({ save })); by default it bundles localStorage keys
// starting with "natcon" so the feature works before the game wires it up.

import { decodeSave, encodeSave, localStorageAdapter, type SaveAdapter } from './savecode';
import { button, copyText, el, openSheet, relabel, text, title } from './ui';

let adapter: SaveAdapter = localStorageAdapter();
let afterImport: () => void = () => location.reload();

export function setSaveAdapter(a: SaveAdapter, onImported?: () => void): void {
  adapter = a;
  if (onImported) afterImport = onImported;
}

export function hasProgress(): boolean {
  try {
    return adapter.getSave().length > 0;
  } catch {
    return false;
  }
}

/** Export: make the code. Import: decode + hand to the adapter. Exposed for tests. */
export async function exportCode(): Promise<string> {
  return encodeSave(adapter.getSave());
}

export async function importCode(code: string): Promise<{ ok: boolean; message: string }> {
  const r = await decodeSave(code);
  if (!r.ok) return { ok: false, message: r.reason };
  let ok = false;
  try {
    ok = adapter.setSave(r.save);
  } catch {
    ok = false;
  }
  return ok
    ? { ok: true, message: 'Restored. Reloading.' }
    : { ok: false, message: "That code is from something else. Nothing changed." };
}

export function openSaveCodeSheet(mode: 'both' | 'import' = 'both'): void {
  openSheet('savecode', (close) => {
    const parts: Node[] = [title('Save code')];
    if (mode === 'both') {
      const progress = hasProgress();
      parts.push(
        text(
          progress
            ? 'Copy this code. Paste it in the installed app, or in another browser, to carry your progress over.'
            : 'No progress yet. Play a round and come back.',
          { color: '#d8c584' },
        ),
      );
      if (progress) {
        const out = el('textarea', 'ncp-code ncp-selectable');
        out.readOnly = true;
        out.rows = 3;
        out.setAttribute('aria-label', 'Your save code');
        out.dataset.ncp = 'code-out';
        out.value = '…';
        void exportCode().then((c) => (out.value = c));
        const copy = button('Copy code', 'go', () => {
          void copyText(out.value).then((ok) => {
            if (!ok) {
              out.focus();
              out.select();
            }
            relabel(copy, ok ? 'Copied' : 'Select and copy');
          });
        }, 'code-copy');
        parts.push(out, el('div', 'ncp-row ncp-end', copy));
      }
      parts.push(el('div', 'ncp-rule'));
    }
    parts.push(text('Got a code? Paste it here.', { color: '#d8c584' }));
    const inp = el('textarea', 'ncp-code ncp-selectable');
    inp.rows = 3;
    inp.placeholder = 'NC1.…';
    inp.autocapitalize = 'off';
    inp.spellcheck = false;
    inp.setAttribute('autocomplete', 'off');
    inp.setAttribute('autocorrect', 'off');
    inp.setAttribute('aria-label', 'Paste a save code');
    inp.dataset.ncp = 'code-in';
    const status = el('div', 'ncp-status');
    status.setAttribute('role', 'status');
    const setStatus = (s: string, good: boolean): void => {
      status.replaceChildren(text(s, { color: good ? '#9fd39a' : '#f0a08a' }));
    };
    let armed = false;
    const restore = button('Restore', 'go', () => {
      if (!inp.value.trim()) {
        setStatus('Paste a code first.', false);
        return;
      }
      if (hasProgress() && !armed) {
        armed = true; // restoring replaces the current save: ask for a second tap
        relabel(restore, 'Tap again to replace');
        setStatus('This replaces the progress on this device.', false);
        return;
      }
      void importCode(inp.value).then((r) => {
        setStatus(r.message, r.ok);
        if (r.ok) {
          inp.blur();
          setTimeout(() => {
            close();
            afterImport();
          }, 900);
        }
      });
    }, 'code-restore');
    parts.push(inp, status, el('div', 'ncp-row ncp-end', button('Close', 'plain', close, 'code-close'), restore));
    return [el('div', 'ncp-col', ...parts)];
  });
}
