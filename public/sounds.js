// The game's sounds. The knocks and breaks are recordings (CC0, OpenGameArt; sources in CREDITS.md), public/sfx/*.wav,
// loaded once on the first sound and played through the kit's effects bus; until they are loaded (or offline before the
// first load) the kit's notes and knocks stand in. The tunes (a bonus, a lost ball, the end) are the kit's notes.
// Bricks broken one after another without the paddle in between climb a scale, so a long run sings higher; the paddle
// starts it over.
import { note, burst, knock, semi, vary, haptic, live, fxBus } from './kit/audio.js';

const FILES = ['glass1', 'glass2', 'glass3', 'glass4', 'crack', 'steel', 'paddle', 'wall', 'boom', 'take', 'zap', 'launch', 'shatter'];
const bufs = {};
let loading = false, failedAt = -1e9;
function loadAll(ctx) {
  if (loading || performance.now() - failedAt < 30000) return;
  loading = true;
  const decode = (ab) => new Promise((ok, no) => { const p = ctx.decodeAudioData(ab, ok, no); if (p && p.catch) p.catch(no); });   // old Safari: callbacks only
  Promise.all(FILES.map((id) => fetch(`sfx/${id}.wav`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then(decode).then((b) => { bufs[id] = b; })))
    .catch(() => { failedAt = performance.now(); loading = false; });
}
// a recording, if it is here: rate — its pitch (1 as recorded), vol — 0..1; false — not loaded yet (the caller stands in)
function play(id, { rate = 1, vol = 0.6, delay = 0 } = {}) {
  const ctx = live();
  if (!ctx) return true;   // no sound now (muted, hidden): nothing to stand in for
  if (!bufs[id]) { loadAll(ctx); return false; }
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = bufs[id]; src.playbackRate.value = rate;
  g.gain.value = vol;
  src.connect(g); g.connect(fxBus());
  src.start(ctx.currentTime + delay);
  return true;
}
const GLASS = ['glass1', 'glass2', 'glass3', 'glass4'];

const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];   // pentatonic
let run = 0, hitAt = 0, wallAt = 0, shotAt = 0;
const now = () => performance.now() / 1000;
// many at once are one sound: thirty balls must not crackle
function gate(min) { const t = now(); if (t - hitAt < min) return false; hitAt = t; return true; }

export const sfx = {
  tap() { note(660, { type: 'triangle', vol: 0.12, dur: 0.1, lp: 2400 }); },
  launch() { if (!play('launch', { vol: 0.5 })) note(440, { type: 'sine', vol: 0.12, dur: 0.14, to: 880 }); },
  paddle(k) {
    run = 0;
    if (!play('paddle', { rate: (1 + k * 0.08) * vary(0.02), vol: 0.75 })) { note(220 * (1 + k * 0.12), { type: 'triangle', vol: 0.16, dur: 0.12, lp: 1400 }); knock(0.35, { f: 180 }); }
  },
  wall() { const t = now(); if (t - wallAt < 0.06) return; wallAt = t; if (!play('wall', { rate: vary(0.05), vol: 0.35 })) knock(0.18, { f: 520 }); },
  brick(kind) {
    if (kind === 'gift') play('shatter', { vol: 0.4, rate: 1.1 });   // (not under the gate: a gift is always heard)
    if (!gate(0.035)) return;
    const step = LADDER[Math.min(LADDER.length - 1, run++)];
    // the recorded clink tuned up the scale, a soft note of the same pitch under it
    const ok = play(GLASS[Math.floor(Math.random() * GLASS.length)], { rate: semi(1, Math.min(step, 21) - 9) * vary(0.01), vol: 0.55 });
    const f = semi(523, step);
    note(f, { type: 'triangle', vol: ok ? 0.06 : 0.14, dur: 0.16, lp: 3600 });
    if (kind === 'tough') play('crack', { rate: vary(0.05), vol: 0.5 });
    if (kind === 'gift') { for (const [i, n] of [7, 12].entries()) note(semi(f, n), { type: 'sine', vol: 0.06, dur: 0.15, delay: 0.06 + i * 0.05 }); }
  },
  crack() { if (!gate(0.03)) return; if (!play('crack', { rate: vary(0.06), vol: 0.7 })) { knock(0.5, { f: 340 }); burst({ type: 'bandpass', f0: 1800, q: 1.5, vol: 0.07, dur: 0.07 }); } },
  steel() { if (!gate(0.03)) return; if (!play('steel', { rate: vary(0.04), vol: 0.45 })) note(1568 * vary(0.01), { type: 'sine', vol: 0.06, dur: 0.25, detune: 12 }); },
  boom() {
    if (!play('boom', { rate: vary(0.05), vol: 0.9 })) burst({ type: 'lowpass', f0: 900, f1: 80, q: 0.8, vol: 0.4, dur: 0.5 });
    note(110, { type: 'sine', vol: 0.22, dur: 0.35, to: 40 });
    haptic(30);
  },
  shot() { const t = now(); if (t - shotAt < 0.1) return; shotAt = t; note(1400, { type: 'square', vol: 0.025, dur: 0.07, to: 500, lp: 3000 }); },
  zap() {
    if (!play('zap', { vol: 0.7 })) burst({ type: 'highpass', f0: 1500, q: 0.6, vol: 0.22, dur: 0.35 });
    note(1200, { type: 'sawtooth', vol: 0.05, dur: 0.3, to: 120, lp: 4000 });
    haptic([15, 30, 15]);
  },
  // a run of five, ten, fifteen bricks: a short climb, higher each time
  combo(n) {
    const base = semi(659, Math.min(12, (n / 5 - 1) * 2));
    for (const [i, s] of [0, 7, 12].entries()) note(semi(base, s), { type: 'triangle', vol: 0.07, dur: 0.12, delay: 0.05 + i * 0.06, lp: 3600 });
  },
  // a brick lets a bonus go by itself
  release() { for (const [i, s] of [12, 19].entries()) note(semi(784, s - 12), { type: 'sine', vol: 0.06, dur: 0.18, delay: i * 0.07 }); },
  take(kind) {
    const base = kind === 'life' ? 659 : 523;
    play('take', { vol: 0.5 });
    for (const [i, n] of [0, 4, 7, 12].entries()) note(semi(base, n), { type: 'triangle', vol: 0.09, dur: 0.16, delay: i * 0.05, lp: 3000 });
    haptic(14);
  },
  lost() {
    for (const [i, n] of [5, 2, -2].entries()) note(semi(392, n), { type: 'triangle', vol: 0.15, dur: 0.22, delay: i * 0.12, lp: 1800 });
    haptic(40);
  },
  failed() {
    for (const [i, n] of [7, 4, 0, -5].entries()) note(semi(330, n), { type: 'triangle', vol: 0.15, a: 0.01, dur: 0.3, delay: i * 0.14, lp: 1800 });
    haptic(60);
  },
  won() {
    for (const [i, n] of [0, 4, 7, 12, 16, 19, 24].entries()) note(semi(523, n), { type: 'triangle', vol: 0.13, dur: 0.26, delay: i * 0.07, lp: 3400 });
    burst({ type: 'highpass', f0: 3500, q: 0.5, vol: 0.1, dur: 0.6, delay: 0.3 });
    haptic([20, 40, 20, 40, 30]);
  },
  star(i) { note(semi(784, i * 4), { type: 'triangle', vol: 0.14, dur: 0.2, lp: 3200 }); note(semi(1568, i * 4), { type: 'sine', vol: 0.05, dur: 0.25 }); },
};
