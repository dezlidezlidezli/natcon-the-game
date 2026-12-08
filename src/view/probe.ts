/**
 * `?probe=1` debug overlay (docs/IOS_LESSONS.md): getFrame() values, standalone flag, safe-area
 * insets, and coloured edge markers at the true canvas edges (magenta) and the safe-area edges
 * (cyan), plus the UI-grid uiSafe rect (yellow) and stage rect (green). Drawn in device pixels on
 * its own canvas so it shows exactly what the hardware sees.
 */
import { getFrame, onFrameChange, type Frame } from './frame';

export function installProbe(root: HTMLElement): void {
  const c = document.createElement('canvas');
  c.id = 'nc-probe';
  c.className = 'nc-layer';
  c.style.pointerEvents = 'none';
  c.style.zIndex = '50';
  root.appendChild(c);
  const g = c.getContext('2d') as CanvasRenderingContext2D;
  const draw = (f: Frame): void => {
    c.width = f.DW;
    c.height = f.DH;
    const k = f.dpr;
    const lw = Math.max(2, Math.round(k * 2));
    g.clearRect(0, 0, f.DW, f.DH);
    // true canvas edges
    g.fillStyle = '#ff00ff';
    g.fillRect(0, 0, f.DW, lw);
    g.fillRect(0, f.DH - lw, f.DW, lw);
    g.fillRect(0, 0, lw, f.DH);
    g.fillRect(f.DW - lw, 0, lw, f.DH);
    // safe-area edges
    const s = f.safeCss;
    g.strokeStyle = '#00e5ff';
    g.lineWidth = lw;
    g.strokeRect(s.left * k, s.top * k, f.DW - (s.left + s.right) * k, f.DH - (s.top + s.bottom) * k);
    // UI grid rects
    const u = f.ui.s;
    g.strokeStyle = '#ffd400';
    g.strokeRect(f.uiSafe.x * u, f.uiSafe.y * u, f.uiSafe.w * u, f.uiSafe.h * u);
    g.strokeStyle = '#33dd66';
    g.strokeRect(f.stage.x * u, f.stage.y * u, f.stage.w * u, f.stage.h * u);
    const lines = [
      `css ${f.cssW}x${f.cssH} dpr ${f.dpr}`,
      `device ${f.DW}x${f.DH}`,
      `world ${f.world.W}x${f.world.H} x${f.world.s}`,
      `  bleed ${f.world.W * f.world.s - f.DW},${f.world.H * f.world.s - f.DH}`,
      `ui ${f.ui.W}x${f.ui.H} x${f.ui.s}`,
      `safe t${s.top} r${s.right} b${s.bottom} l${s.left}`,
      `uiSafe ${f.uiSafe.x},${f.uiSafe.y} ${f.uiSafe.w}x${f.uiSafe.h}`,
      `stage ${f.stage.x},${f.stage.y}`,
      `standalone ${f.standalone} rev ${f.rev}`,
    ];
    const fs = Math.round(11 * k);
    g.font = `${fs}px monospace`;
    const x0 = (s.left + 12) * k;
    const y0 = (s.top + 40) * k;
    g.fillStyle = 'rgba(0,0,0,.72)';
    g.fillRect(x0 - 6 * k, y0 - fs, 230 * k, lines.length * fs * 1.25 + 8 * k);
    g.fillStyle = '#fff';
    lines.forEach((l, i) => g.fillText(l, x0, y0 + i * fs * 1.25));
  };
  draw(getFrame());
  onFrameChange(draw);
}
