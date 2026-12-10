#!/usr/bin/env node
/* Self-test for the stepped clock + pt.cjs, against a running dev/preview server:
 *   node tools/playtest/selftest.cjs [--url http://localhost:5173/] [--mg punch]
 * (a) with ?step=1 the round timer does not move across 3 s of wall time
 * (b) `wait 1000` moves it by exactly 1.0 s
 * (c) the same command sequence with the same seed, twice, gives identical __ncState
 * (d) mark / restore replays the input log back to the marked state
 * (e) a long film splits into sheets of <= 12 tiles; `up` with no finger down is a no-op
 * (f) thinking time: look -> tap charges >= 500 ms before the tap lands; a --blind tap followed
 *     by another tap charges none; --precise charges nothing */
'use strict';
const { execFileSync } = require('child_process');
const path = require('path');
const os = require('os');

const args = process.argv.slice(2);
const arg = (k, d) => (args.includes('--' + k) ? args[args.indexOf('--' + k) + 1] : d);
const URL = arg('url', process.env.NATCON_URL || 'http://localhost:5173/');
const MG = arg('mg', 'punch');
const PT = path.join(__dirname, 'pt.cjs');
const env = { ...process.env, PT_SESSION: 'selftest-' + process.pid, PT_DIR: path.join(os.tmpdir(), 'natcon-pt-selftest-' + process.pid) };
const pt = (...a) => {
  const line = execFileSync(process.execPath, [PT, ...a], { env, encoding: 'utf8' }).trim().split('\n').pop();
  const r = JSON.parse(line);
  if (!r.ok) throw new Error(`pt ${a.join(' ')}: ${r.error}`);
  return r;
};
let fails = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!ok) fails++;
};
const strip = (s) => JSON.stringify(s);

function sequence() {
  pt('start', '--url', URL, '--query', `mg=${MG}&seed=7&skip=1`);
  pt('wait', '3000'); // through the 3-2-1
  const states = [];
  for (const ms of [1400, 1700, 2000, 900]) {
    states.push(pt('hold', '200', '600', '--for', String(ms), '--think', ms > 1500 ? 'hard' : 'easy').state);
    states.push(pt('wait', '1200').state);
  }
  states.push(pt('tap', '195', '420', '--blind').state);
  states.push(pt('drag', '100', '600', '300', '600', '--over', '400').state);
  const w = pt('wait', '70000'); // to the result card
  states.push(w.state, { thought: w.thoughtTotalMs, counts: w.thinkCounts });
  pt('stop');
  return states;
}

try {
  // (a) + (b)
  pt('start', '--url', URL, '--query', `mg=${MG}&seed=3&skip=1`);
  const s0 = pt('wait', '3000').state;
  check('round is playing after 3 s game time', s0.screen === 'playing', strip(s0));
  execFileSync('sleep', ['3']);
  const s1 = pt('state').state;
  check('(a) timer frozen across 3 s wall time', s1.timeLeft === s0.timeLeft && s1.t === s0.t, `${s0.timeLeft} -> ${s1.timeLeft}`);
  const s2 = pt('wait', '1000').state;
  const noTimer = s1.timeLeft == null; // some builds' HUD reports no timer: check game time only
  check('(b) wait 1000 moves the timer by exactly 1.0 s' + (noTimer ? ' (HUD reports no timeLeft; game t only)' : ''), (noTimer || Math.abs(s1.timeLeft - s2.timeLeft - 1) < 1e-9) && Math.abs(s2.t - s1.t - 1000) < 1e-6, `${s1.timeLeft} -> ${s2.timeLeft}, t ${s1.t} -> ${s2.t}`);
  // (d) rewind
  pt('mark', 'a');
  const sm = pt('state').state;
  pt('hold', '200', '600', '--for', '1500');
  pt('wait', '2000');
  const r = pt('restore', 'a');
  check('(d) restore returns to the marked state', strip(r.state) === strip(sm), `${strip(sm)} vs ${strip(r.state)}`);
  // (e) long film -> several sheets of <= 12 tiles; `up` without a finger is a harmless no-op
  const f = pt('film', '--for', '4000', '--every', '100');
  check('(e) long film splits into sheets of <= 12 tiles', f.sheets.length >= 2 && f.perSheet.every((k) => k <= 12) && f.perSheet.reduce((a, b) => a + b, 0) === f.frames.length, `${f.frames.length} frames -> ${JSON.stringify(f.perSheet)}`);
  const u = pt('up');
  check('(e) up with no finger down is a no-op', !!u.note && u.t === Math.round(f.frames[f.frames.length - 1].t * 10) / 10, u.note);
  pt('stop');
  // (f) thinking time
  pt('start', '--url', URL, '--query', `mg=${MG}&seed=5&skip=1`);
  const t0 = pt('wait', '3000').t;
  pt('look');
  const k1 = pt('tap', '195', '700', '--blind');
  check('(f) look -> tap: >= 500 ms game time before the tap lands', k1.input.pressedAt - t0 >= 500 && k1.thinkMs >= 500, `look at ${t0}, pressed ${k1.input.pressedAt}, thinkMs ${k1.thinkMs}`);
  const k2 = pt('tap', '195', '700');
  check('(f) tap, no look, tap: no thinking charged', k2.thinkMs === 0 && k2.input.pressedAt - k1.t < 1 && k2.thoughtTotalMs === k1.thoughtTotalMs, `prev ended ${k1.t}, pressed ${k2.input.pressedAt}, thinkMs ${k2.thinkMs}`);
  const k3 = pt('tap', '195', '700', '--think', 'hard');
  check('(f) after the auto-look, --think hard charges >= 1200 ms', k3.thinkMs >= 1200, `thinkMs ${k3.thinkMs}, total ${k3.thoughtTotalMs}`);
  const st = pt('state');
  check('(f) state reports gameTimeMs and thoughtTotalMs', st.gameTimeMs === k3.t && st.thoughtTotalMs === k3.thoughtTotalMs, `${st.gameTimeMs} ${st.thoughtTotalMs}`);
  pt('stop');
  pt('start', '--url', URL, '--query', `mg=${MG}&seed=5&skip=1`, '--precise');
  const p0 = pt('wait', '3000').t;
  pt('look');
  const p1 = pt('tap', '195', '700', '--think', 'hard');
  check('(f) --precise charges no thinking', p1.thinkMs === 0 && p1.thoughtTotalMs === 0 && Math.abs(p1.input.pressedAt - p0) < 1e-6, `pressed ${p1.input.pressedAt} vs ${p0}`);
  pt('stop');
  // (c) determinism
  const A = sequence();
  const B = sequence();
  const same = A.every((s, i) => strip(s) === strip(B[i]));
  check('(c) same seed + same commands -> identical __ncState', same, same ? strip(A[A.length - 1]) : A.map((s, i) => (strip(s) === strip(B[i]) ? '=' : `${strip(s)} != ${strip(B[i])}`)).join('\n'));
  check('(c) round reached its result', A[A.length - 2].screen === 'result', strip(A[A.length - 2]));
} catch (e) {
  console.log('FAIL ' + (e.stack || e));
  fails++;
  try {
    pt('stop');
  } catch {
    /* ignore */
  }
}
console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
