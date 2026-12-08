// The game's sounds, made of the kit's notes, noise and knocks (kit/audio.js). Bricks broken one after another
// without the paddle in between climb a scale, so a long run sings higher; the paddle starts it over.
import { note, burst, knock, semi, vary, haptic } from './kit/audio.js';

const LADDER = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];   // pentatonic
let run = 0, hitAt = 0, wallAt = 0, shotAt = 0;
const now = () => performance.now() / 1000;
// many at once are one sound: thirty balls must not crackle
function gate(min) { const t = now(); if (t - hitAt < min) return false; hitAt = t; return true; }

export const sfx = {
  tap() { note(660, { type: 'triangle', vol: 0.12, dur: 0.1, lp: 2400 }); },
  launch() { note(440, { type: 'sine', vol: 0.12, dur: 0.14, to: 880 }); },
  paddle(k) { run = 0; note(220 * (1 + k * 0.12), { type: 'triangle', vol: 0.16, dur: 0.12, lp: 1400 }); knock(0.35, { f: 180 }); },
  wall() { const t = now(); if (t - wallAt < 0.06) return; wallAt = t; knock(0.18, { f: 520 }); },
  brick(kind) {
    if (!gate(0.035)) return;
    const f = semi(523, LADDER[Math.min(LADDER.length - 1, run++)]);
    note(f * vary(0.005), { type: 'triangle', vol: 0.14, dur: 0.16, lp: 3600 });
    note(f * 2, { type: 'sine', vol: 0.04, dur: 0.2, delay: 0.01 });
    burst({ type: 'highpass', f0: 2800, q: 0.7, vol: kind === 'tough' ? 0.1 : 0.06, dur: 0.06 });
    if (kind === 'gift') for (const [i, n] of [7, 12].entries()) note(semi(f, n), { type: 'sine', vol: 0.06, dur: 0.15, delay: 0.06 + i * 0.05 });
  },
  crack() { if (!gate(0.03)) return; knock(0.5, { f: 340 }); burst({ type: 'bandpass', f0: 1800, q: 1.5, vol: 0.07, dur: 0.07 }); },
  steel() { if (!gate(0.03)) return; note(1568 * vary(0.01), { type: 'sine', vol: 0.06, dur: 0.25, detune: 12 }); note(2350, { type: 'sine', vol: 0.03, dur: 0.18 }); },
  boom() {
    burst({ type: 'lowpass', f0: 900, f1: 80, q: 0.8, vol: 0.4, dur: 0.5 });
    note(110, { type: 'sine', vol: 0.25, dur: 0.35, to: 40 });
    haptic(30);
  },
  shot() { const t = now(); if (t - shotAt < 0.1) return; shotAt = t; note(1400, { type: 'square', vol: 0.025, dur: 0.07, to: 500, lp: 3000 }); },
  zap() {
    burst({ type: 'highpass', f0: 1500, q: 0.6, vol: 0.22, dur: 0.35 });
    note(1200, { type: 'sawtooth', vol: 0.05, dur: 0.3, to: 120, lp: 4000 });
    haptic([15, 30, 15]);
  },
  take(kind) {
    const base = kind === 'life' ? 659 : 523;
    for (const [i, n] of [0, 4, 7, 12].entries()) note(semi(base, n), { type: 'triangle', vol: 0.12, dur: 0.16, delay: i * 0.05, lp: 3000 });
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
