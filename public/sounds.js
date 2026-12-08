// The game's sounds. The knocks and breaks are recordings (CC0, OpenGameArt; sources in CREDITS.md), public/sfx/*.wav,
// loaded once on the first sound and played through the kit's effects bus; until they are loaded (or offline before the
// first load) the kit's notes and knocks stand in. The tunes (a bonus, a lost ball, the end) are the kit's notes.
// Bricks broken one after another without the paddle in between climb a scale, so a long run sings higher; the paddle
// starts it over. Soft and low (the owner, 2026-12-08: "too high, they cut"): the recordings go through a low-pass
// with a little more bottom, the bright ones (steel, lightning, a gift, a blast) are played lower and darker, the
// notes stay under about 1 kHz.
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
// the game's own tone: a low-pass at 3.2 kHz and a little more bottom, before the kit's effects bus
let tone = null, toneCtx = null;
function bus(ctx) {
  if (toneCtx !== ctx) {
    const lp = ctx.createBiquadFilter(), low = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 3200; lp.Q.value = 0.5;
    low.type = 'lowshelf'; low.frequency.value = 220; low.gain.value = 4;
    lp.connect(low); low.connect(fxBus());
    tone = lp; toneCtx = ctx;
  }
  return tone;
}
// a recording, if it is here: rate — its pitch (1 as recorded), vol — 0..1, lp — a darker low-pass of its own, Hz;
// false — not loaded yet (the caller stands in)
function play(id, { rate = 1, vol = 0.6, delay = 0, lp = 0 } = {}) {
  const ctx = live();
  if (!ctx) return true;   // no sound now (muted, hidden): nothing to stand in for
  if (!bufs[id]) { loadAll(ctx); return false; }
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = bufs[id]; src.playbackRate.value = rate;
  g.gain.value = vol;
  if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.4; src.connect(f); f.connect(g); } else src.connect(g);
  g.connect(bus(ctx));
  src.start(ctx.currentTime + delay);
  return true;
}
const GLASS = ['glass1', 'glass2', 'glass3', 'glass4'];

const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19];   // pentatonic, an octave and a half at most
let run = 0, hitAt = 0, wallAt = 0, shotAt = 0;
const now = () => performance.now() / 1000;
// many at once are one sound: thirty balls must not crackle
function gate(min) { const t = now(); if (t - hitAt < min) return false; hitAt = t; return true; }

export const sfx = {
  tap() { note(440, { type: 'triangle', vol: 0.12, dur: 0.1, lp: 1800 }); },
  launch() { if (!play('launch', { vol: 0.45, rate: 0.85, lp: 2400 })) note(330, { type: 'sine', vol: 0.12, dur: 0.14, to: 523 }); },
  paddle(k) {
    run = 0;
    if (!play('paddle', { rate: (1 + k * 0.08) * vary(0.02), vol: 0.75 })) { note(220 * (1 + k * 0.12), { type: 'triangle', vol: 0.16, dur: 0.12, lp: 1400 }); knock(0.35, { f: 180 }); }
  },
  wall() { const t = now(); if (t - wallAt < 0.06) return; wallAt = t; if (!play('wall', { rate: 0.8 * vary(0.05), vol: 0.3, lp: 1800 })) knock(0.18, { f: 330 }); },
  brick(kind) {
    if (kind === 'gift') play('shatter', { vol: 0.32, rate: 0.75, lp: 2200 });   // (not under the gate: a gift is always heard)
    if (!gate(0.035)) return;
    const step = LADDER[Math.min(LADDER.length - 1, run++)];
    // the recorded clink tuned up the scale, a soft note of the same pitch under it
    // the clink lower than recorded, warm; a soft marimba-like note of the scale under it (262..785 Hz)
    const ok = play(GLASS[Math.floor(Math.random() * GLASS.length)], { rate: semi(1, step * 0.6 - 7) * vary(0.01), vol: 0.5, lp: 2600 });
    const f = semi(262, step);
    note(f, { type: 'sine', vol: ok ? 0.1 : 0.18, a: 0.002, dur: 0.22 });
    note(f * 2, { type: 'sine', vol: ok ? 0.025 : 0.05, a: 0.002, dur: 0.08 });
    if (kind === 'tough') play('crack', { rate: 0.85 * vary(0.05), vol: 0.45, lp: 2200 });
    if (kind === 'gift') { for (const [i, n] of [7, 12].entries()) note(semi(f, n), { type: 'sine', vol: 0.07, dur: 0.18, delay: 0.06 + i * 0.06 }); }
  },
  crack() { if (!gate(0.03)) return; if (!play('crack', { rate: 0.85 * vary(0.06), vol: 0.6, lp: 2200 })) { knock(0.5, { f: 260 }); burst({ type: 'bandpass', f0: 1100, q: 1.5, vol: 0.07, dur: 0.07 }); } },
  steel() {
    if (!gate(0.03)) return;
    if (!play('steel', { rate: 0.7 * vary(0.04), vol: 0.35, lp: 1800 })) note(523 * vary(0.01), { type: 'sine', vol: 0.07, dur: 0.25, detune: 12 });
    note(392 * vary(0.01), { type: 'sine', vol: 0.04, dur: 0.3 });   // a dull "dong" under the ring
  },
  boom() {
    if (!play('boom', { rate: 0.8 * vary(0.05), vol: 0.85, lp: 1400 })) burst({ type: 'lowpass', f0: 900, f1: 80, q: 0.8, vol: 0.4, dur: 0.5 });
    note(110, { type: 'sine', vol: 0.22, dur: 0.35, to: 40 });
    haptic(30);
  },
  shot() { const t = now(); if (t - shotAt < 0.1) return; shotAt = t; note(660, { type: 'sine', vol: 0.05, dur: 0.08, to: 300 }); },
  zap() {
    if (!play('zap', { vol: 0.6, rate: 0.8, lp: 2000 })) burst({ type: 'bandpass', f0: 900, q: 0.6, vol: 0.22, dur: 0.35 });
    note(700, { type: 'sawtooth', vol: 0.04, dur: 0.3, to: 90, lp: 1400 });
    haptic([15, 30, 15]);
  },
  // a run of five, ten, fifteen bricks: a short climb, higher each time
  combo(n) {
    const base = semi(392, Math.min(7, (n / 5 - 1) * 2));
    for (const [i, s] of [0, 4, 7].entries()) note(semi(base, s), { type: 'triangle', vol: 0.08, dur: 0.14, delay: 0.05 + i * 0.06, lp: 1600 });
  },
  // a brick lets a bonus go by itself
  release() { for (const [i, s] of [0, 7].entries()) note(semi(523, s), { type: 'sine', vol: 0.07, dur: 0.2, delay: i * 0.08 }); },
  // a piece of the picture comes off, and lands with a thud — the bigger, the deeper
  cut(n) { play('crack', { rate: 0.6, vol: 0.5, lp: 1400 }); note(196, { type: 'sine', vol: 0.06, dur: 0.15, to: 160 }); },
  crash(n) {
    const k = Math.min(1, 0.35 + n * 0.05);
    if (!play('boom', { rate: 0.75 - k * 0.2, vol: 0.4 + k * 0.4, lp: 900 })) burst({ type: 'lowpass', f0: 600, f1: 70, q: 0.8, vol: 0.3 * k, dur: 0.4 });
    knock(0.5 + k * 0.5, { f: 110 });
    for (let i = 0; i < Math.min(5, 1 + n / 4); i++) { const id = GLASS[i % GLASS.length]; play(id, { rate: semi(1, -9 + i * 2) * vary(0.03), vol: 0.25, lp: 2000, delay: 0.03 + i * 0.045 }); }
    haptic(n > 8 ? [25, 20, 25] : 20);
  },
  // the guest: a soft chirp when it comes; caught — a happy little tune
  guest() { for (const [i, d] of [0, 0.12].entries()) note(620, { type: 'sine', vol: 0.045, dur: 0.09, to: 880, delay: d + i * 0.01 }); },
  guestHit() {
    for (const [i, n] of [0, 4, 7, 12, 7, 12].entries()) note(semi(392, n), { type: 'triangle', vol: 0.08, dur: 0.14, delay: i * 0.06, lp: 1800 });
    note(700, { type: 'sine', vol: 0.05, dur: 0.1, to: 1000, delay: 0.04 });
    haptic(18);
  },
  take(kind) {
    const base = kind === 'life' ? 440 : 392;
    play('take', { vol: 0.5 });
    for (const [i, n] of [0, 4, 7, 12].entries()) note(semi(base, n), { type: 'triangle', vol: 0.09, dur: 0.16, delay: i * 0.05, lp: 2000 });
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
    for (const [i, n] of [0, 4, 7, 12, 16, 19, 24].entries()) note(semi(262, n), { type: 'triangle', vol: 0.13, dur: 0.28, delay: i * 0.07, lp: 2200 });
    haptic([20, 40, 20, 40, 30]);
  },
  star(i) { note(semi(523, i * 4), { type: 'triangle', vol: 0.14, dur: 0.22, lp: 2000 }); note(semi(262, i * 4), { type: 'sine', vol: 0.06, dur: 0.3 }); },
};
