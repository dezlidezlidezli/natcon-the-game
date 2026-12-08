/**
 * Haptics where available (D7): navigator.vibrate on Android. iOS has no vibration API; there we
 * use the Safari 17.4+ switch-checkbox tick if present (unofficial, harmless if it does nothing).
 * Always pair haptics with a visual and audio cue; never rely on them.
 */
let enabled = true;
let iosSwitch: HTMLLabelElement | null = null;

export function setHapticsEnabled(on: boolean): void {
  enabled = on;
}

function iosTick(): void {
  try {
    if (!iosSwitch) {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.id = 'nc-haptic';
      input.style.cssText = 'position:fixed;left:-100px;top:-100px;opacity:0;pointer-events:none';
      const label = document.createElement('label');
      label.htmlFor = 'nc-haptic';
      label.style.cssText = 'position:fixed;left:-100px;top:-100px;opacity:0;pointer-events:none';
      document.body.append(input, label);
      iosSwitch = label;
    }
    iosSwitch.click();
  } catch {
    /* ignore */
  }
}

/** 'light' for taps, 'medium' for good/bad, 'heavy' for win/lose/shake. */
export function haptic(kind: 'light' | 'medium' | 'heavy' = 'light'): void {
  if (!enabled) return;
  const ms = kind === 'light' ? 8 : kind === 'medium' ? 18 : 35;
  if (typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
      return;
    } catch {
      /* fall through */
    }
  }
  if (kind !== 'light') iosTick();
}
