// The picture: where the field is on the screen, and the drawing.
//
// Lengths are CSS px; the canvas transform carries the density. The background is drawn once per size on a canvas of
// its own under the game's (the page composes them: no copy of it in a frame); the bricks are a cached layer over the
// top of the field only, painted again only when a brick cracks or breaks. A frame stays cheap, so a phone keeps its
// full density (kit Quality would lower it for a slow frame, and the picture goes soft). Balls, bonuses and sparks are small sprites painted once
// per size. No shaking of the picture (on a phone it reads as a lag): hits show as flashes, shards and rings.
import { W, H, BH, PY, PH, SHIELD_Y, DROP_W, DROP_H, TIMES, PALETTE, TOPY, ROWS } from './core.js';

const TRAIL = 6;
const FONT = '800 {s}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const ease = (k) => 1 - (1 - k) * (1 - k);

// ---------- colours ----------
const rgbCache = new Map();
function rgb(hex) {
  let v = rgbCache.get(hex);
  if (!v) { v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); rgbCache.set(hex, v); }
  return v;
}
// k > 0 towards white, k < 0 towards black
export function shade(hex, k) {
  const [r, g, b] = rgb(hex), t = k > 0 ? 255 : 0, a = Math.abs(k);
  return `rgb(${Math.round(r + (t - r) * a)},${Math.round(g + (t - g) * a)},${Math.round(b + (t - b) * a)})`;
}
const rgba = (hex, a) => { const [r, g, b] = rgb(hex); return `rgba(${r},${g},${b},${a})`; };

// the bonuses: colour and icon
// (each one its own colour and its own outline, so a small child tells them apart: the art review, 2026-12-08)
export const BONUS = {
  multi: { color: '#9a3cf0' }, wide: { color: '#1f6fe6' }, fire: { color: '#ff7417' }, laser: { color: '#e51e4c' },
  slow: { color: '#2fbf57' }, shield: { color: '#12a7a0' }, zap: { color: '#f2b705' }, life: { color: '#f0287e' },
};
// the outline of a falling bonus in a box w × h at (0, 0)
export function bonusShape(ctx, kind, w, h) {
  const r = h * 0.3;
  ctx.beginPath();
  if (kind === 'multi') {   // a pillow: wavy top and bottom
    ctx.moveTo(r, 0); ctx.quadraticCurveTo(w / 2, h * 0.16, w - r, 0); ctx.quadraticCurveTo(w, 0, w, r);
    ctx.lineTo(w, h - r); ctx.quadraticCurveTo(w, h, w - r, h); ctx.quadraticCurveTo(w / 2, h * 0.84, r, h);
    ctx.quadraticCurveTo(0, h, 0, h - r); ctx.lineTo(0, r); ctx.quadraticCurveTo(0, 0, r, 0);
  } else if (kind === 'fire') {   // a drop lying on its side, the point to the right
    ctx.moveTo(h * 0.5, 0); ctx.bezierCurveTo(w * 0.62, 0, w * 0.86, h * 0.2, w, h * 0.55);
    ctx.bezierCurveTo(w * 0.82, h * 0.92, w * 0.62, h, h * 0.5, h); ctx.arc(h * 0.5, h * 0.5, h * 0.5, Math.PI / 2, Math.PI * 1.5);
  } else if (kind === 'laser') {   // a hexagon, pointed at the sides
    const c = h * 0.32;
    ctx.moveTo(c, 0); ctx.lineTo(w - c, 0); ctx.lineTo(w, h / 2); ctx.lineTo(w - c, h); ctx.lineTo(c, h); ctx.lineTo(0, h / 2);
  } else if (kind === 'slow') {   // a dome
    ctx.moveTo(0, h); ctx.lineTo(0, h * 0.62); ctx.bezierCurveTo(0, h * 0.05, w * 0.22, 0, w / 2, 0);
    ctx.bezierCurveTo(w * 0.78, 0, w, h * 0.05, w, h * 0.62); ctx.lineTo(w, h);
  } else if (kind === 'shield') {   // a badge, pointed at the bottom
    ctx.moveTo(r, 0); ctx.lineTo(w - r, 0); ctx.quadraticCurveTo(w, 0, w, r); ctx.lineTo(w, h * 0.7);
    ctx.lineTo(w / 2, h); ctx.lineTo(0, h * 0.7); ctx.lineTo(0, r); ctx.quadraticCurveTo(0, 0, r, 0);
  } else if (kind === 'zap') {   // a slanted box
    const k = h * 0.28;
    ctx.moveTo(k + r * 0.4, 0); ctx.lineTo(w, 0); ctx.lineTo(w - k - r * 0.4, h); ctx.lineTo(0, h);
  } else if (kind === 'life') {   // a box with a heart's two humps on top
    ctx.moveTo(0, h * 0.32); ctx.bezierCurveTo(0, -h * 0.08, w * 0.46, -h * 0.08, w / 2, h * 0.2);
    ctx.bezierCurveTo(w * 0.54, -h * 0.08, w, -h * 0.08, w, h * 0.32); ctx.lineTo(w, h - r); ctx.quadraticCurveTo(w, h, w - r, h);
    ctx.lineTo(r, h); ctx.quadraticCurveTo(0, h, 0, h - r);
  } else {   // wide: a rounded box
    ctx.moveTo(r, 0); ctx.lineTo(w - r, 0); ctx.quadraticCurveTo(w, 0, w, r); ctx.lineTo(w, h - r); ctx.quadraticCurveTo(w, h, w - r, h);
    ctx.lineTo(r, h); ctx.quadraticCurveTo(0, h, 0, h - r); ctx.lineTo(0, r); ctx.quadraticCurveTo(0, 0, r, 0);
  }
  ctx.closePath();
}

function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// an icon of a bonus in a box of size s centred at (0, 0), in the current fill
export function bonusIcon(ctx, kind, s, fill = '#fff') {
  ctx.save();
  ctx.fillStyle = fill; ctx.strokeStyle = fill;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const u = s / 2;
  ctx.beginPath();
  if (kind === 'multi') {
    for (const [x, y] of [[0, -0.42], [-0.5, 0.38], [0.5, 0.38]]) { ctx.moveTo(x * u + u * 0.34, y * u); ctx.arc(x * u, y * u, u * 0.34, 0, Math.PI * 2); }
    ctx.fill();
  } else if (kind === 'wide') {
    ctx.lineWidth = u * 0.26;
    ctx.moveTo(-u * 0.75, 0); ctx.lineTo(u * 0.75, 0);
    ctx.moveTo(-u * 0.4, -u * 0.38); ctx.lineTo(-u * 0.8, 0); ctx.lineTo(-u * 0.4, u * 0.38);
    ctx.moveTo(u * 0.4, -u * 0.38); ctx.lineTo(u * 0.8, 0); ctx.lineTo(u * 0.4, u * 0.38);
    ctx.stroke();
  } else if (kind === 'fire') {
    ctx.moveTo(0, -u * 0.95);
    ctx.bezierCurveTo(u * 0.25, -u * 0.5, u * 0.8, -u * 0.2, u * 0.65, u * 0.35);
    ctx.bezierCurveTo(u * 0.55, u * 0.8, -u * 0.55, u * 0.8, -u * 0.65, u * 0.35);
    ctx.bezierCurveTo(-u * 0.75, -u * 0.05, -u * 0.35, -u * 0.2, -u * 0.25, -u * 0.55);
    ctx.bezierCurveTo(-u * 0.05, -u * 0.35, 0, -u * 0.6, 0, -u * 0.95);
    ctx.fill();
  } else if (kind === 'laser') {
    for (const x of [-0.42, 0.42]) {
      ctx.moveTo(x * u - u * 0.16, u * 0.8); ctx.lineTo(x * u - u * 0.16, -u * 0.35);
      ctx.lineTo(x * u, -u * 0.85); ctx.lineTo(x * u + u * 0.16, -u * 0.35); ctx.lineTo(x * u + u * 0.16, u * 0.8); ctx.closePath();
    }
    ctx.fill();
  } else if (kind === 'slow') {   // a turtle
    ctx.moveTo(-u * 0.78, u * 0.3); ctx.bezierCurveTo(-u * 0.72, -u * 0.62, u * 0.5, -u * 0.62, u * 0.56, u * 0.3); ctx.closePath();
    ctx.moveTo(u * 0.92, -u * 0.02); ctx.arc(u * 0.72, -u * 0.02, u * 0.22, 0, Math.PI * 2);
    for (const x of [-0.55, -0.05, 0.35]) ctx.rect(u * x, u * 0.26, u * 0.2, u * 0.32);
    ctx.fill();
  } else if (kind === 'shield') {
    ctx.moveTo(0, -u * 0.9);
    ctx.quadraticCurveTo(u * 0.45, -u * 0.62, u * 0.8, -u * 0.62);
    ctx.quadraticCurveTo(u * 0.8, u * 0.55, 0, u * 0.95);
    ctx.quadraticCurveTo(-u * 0.8, u * 0.55, -u * 0.8, -u * 0.62);
    ctx.quadraticCurveTo(-u * 0.45, -u * 0.62, 0, -u * 0.9);
    ctx.fill();
  } else if (kind === 'zap') {
    ctx.moveTo(u * 0.2, -u * 0.95); ctx.lineTo(-u * 0.55, u * 0.12); ctx.lineTo(-u * 0.02, u * 0.12);
    ctx.lineTo(-u * 0.22, u * 0.95); ctx.lineTo(u * 0.55, -u * 0.15); ctx.lineTo(u * 0.04, -u * 0.15); ctx.closePath();
    ctx.fill();
  } else if (kind === 'life') {
    ctx.moveTo(0, u * 0.85);
    ctx.bezierCurveTo(-u * 1.1, u * 0.05, -u * 0.6, -u * 0.95, 0, -u * 0.38);
    ctx.bezierCurveTo(u * 0.6, -u * 0.95, u * 1.1, u * 0.05, 0, u * 0.85);
    ctx.fill();
  }
  ctx.restore();
}

// ---------- one brick, w × h px at (0, 0) ----------
// Enamel tiles with cut corners (the look from the art review, 2026-12-08): a dark outline, four bevels lit from the
// top left, a flat face with a short gloss stroke and a soft diagonal band. Colours come from the brick's one colour;
// dark, steel and bomb bricks have their own sets.
const SETS = {
  '#39324f': { out: '#090d20', light: '#8274b3', f: ['#554875', '#392f58', '#25213f'], low: '#17162e', gloss: '#d2bdff', ga: 0.54 },
  steel: { out: '#192938', light: '#effbff', f: ['#dae8f1', '#a8bacb', '#73889c'], low: '#43586b' },
  bomb: { out: '#471526', light: '#ff9e80', f: ['#ff7153', '#ef483a', '#c72a37'], low: '#751c2c' },
  gift: { out: '#4b230b', light: '#ffe18b', f: ['#ffcf42', '#ffb51b', '#eb780e'], low: '#923908' },
};
const setCache = new Map();
function setOf(b) {
  const k = b.kind === 'steel' || b.kind === 'bomb' || b.kind === 'gift' ? b.kind : b.color;
  let s = setCache.get(k);
  if (!s) {
    s = SETS[k] || { out: shade(k, -0.74), light: shade(k, 0.55), f: [shade(k, 0.22), k, shade(k, -0.2)], low: shade(k, -0.48) };
    s.gloss = s.gloss || '#fff4dc'; s.ga = s.ga || 0.62;
    setCache.set(k, s);
  }
  return s;
}
// an octagon: the box (x0, y0)–(x1, y1) with corners cut by a
function oct(ctx, x0, y0, x1, y1, a) {
  ctx.beginPath();
  ctx.moveTo(x0 + a, y0); ctx.lineTo(x1 - a, y0); ctx.lineTo(x1, y0 + a); ctx.lineTo(x1, y1 - a);
  ctx.lineTo(x1 - a, y1); ctx.lineTo(x0 + a, y1); ctx.lineTo(x0, y1 - a); ctx.lineTo(x0, y0 + a); ctx.closePath();
}
const octPts = (x0, y0, x1, y1, a) => [[x0 + a, y0], [x1 - a, y0], [x1, y0 + a], [x1, y1 - a], [x1 - a, y1], [x0 + a, y1], [x0, y1 - a], [x0, y0 + a]];
function poly(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }

export function paintBrick(ctx, w, h, b, hp = b.hp) {
  const S = setOf(b), a = h * 0.16, lw = Math.max(1, h * 0.06);
  // the outline is the whole silhouette in the dark colour; the body sits inside it
  oct(ctx, 0, 0, w, h, a); ctx.fillStyle = S.out; ctx.fill();
  const O = octPts(lw, lw, w - lw, h - lw, a - lw * 0.4);
  const fx0 = h * 0.15, fy0 = h * 0.15, fx1 = w - h * 0.15, fy1 = h - h * 0.22, fa = h * 0.08;
  const F = octPts(fx0, fy0, fx1, fy1, fa);
  poly(ctx, O); ctx.fillStyle = S.f[1]; ctx.fill();
  // bevels: top (light), left (light, softer), right and bottom (dark)
  let g = ctx.createLinearGradient(0, lw, 0, fy0);
  g.addColorStop(0, S.light); g.addColorStop(1, S.f[0]);
  poly(ctx, [O[7], O[0], O[1], O[2], F[2], F[1], F[0], F[7]]); ctx.fillStyle = g; ctx.fill();
  poly(ctx, [O[6], O[7], F[7], F[6]]); ctx.fillStyle = S.light; ctx.globalAlpha = 0.55; ctx.fill(); ctx.globalAlpha = 1;
  g = ctx.createLinearGradient(0, fy1, 0, h - lw);
  g.addColorStop(0, S.f[2]); g.addColorStop(1, S.low);
  poly(ctx, [O[3], O[4], O[5], O[6], F[6], F[5], F[4], F[3]]); ctx.fillStyle = g; ctx.fill();
  poly(ctx, [O[2], O[3], F[3], F[2]]); ctx.fillStyle = S.low; ctx.globalAlpha = 0.75; ctx.fill(); ctx.globalAlpha = 1;
  // the face
  g = ctx.createLinearGradient(0, fy0, 0, fy1);
  g.addColorStop(0, S.f[0]); g.addColorStop(0.45, S.f[1]); g.addColorStop(1, S.f[2]);
  poly(ctx, F); ctx.fillStyle = g; ctx.fill();
  ctx.save(); poly(ctx, F); ctx.clip();
  // a soft diagonal band and a short reflection on the face
  ctx.fillStyle = 'rgba(219,246,255,.1)';
  poly(ctx, [[w * 0.62, 0], [w * 0.86, 0], [w * 0.44, h], [w * 0.2, h]]); ctx.fill();
  g = ctx.createLinearGradient(0, h * 0.19, 0, h * 0.34);
  g.addColorStop(0, 'rgba(255,255,255,.32)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  poly(ctx, [[w * 0.14, h * 0.19], [w * 0.36, h * 0.19], [w * 0.31, h * 0.34], [w * 0.12, h * 0.34]]); ctx.fillStyle = g; ctx.fill();
  if (b.kind === 'tough') {
    // a raised frame inside the tile: two hits
    const rx0 = w * 0.17, ry0 = h * 0.27, rx1 = w * 0.83, ry1 = h * 0.7, rw = Math.max(1, h * 0.06);
    ctx.lineJoin = 'round';
    oct(ctx, rx0, ry0 + rw * 0.5, rx1, ry1 + rw * 0.5, h * 0.07); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = rw * 1.2; ctx.stroke();
    g = ctx.createLinearGradient(0, ry0, 0, ry1);
    g.addColorStop(0, shade(S.f[1], 0.75)); g.addColorStop(0.5, shade(S.f[1], 0.45)); g.addColorStop(0.62, S.out); g.addColorStop(1, S.out);
    oct(ctx, rx0, ry0, rx1, ry1, h * 0.07); ctx.strokeStyle = g; ctx.lineWidth = rw; ctx.stroke();
    if (hp < b.max) {
      const crack = (dx, dy, col, k) => {
        ctx.strokeStyle = col; ctx.lineJoin = 'bevel'; ctx.lineCap = 'round';
        ctx.lineWidth = h * 0.07 * k; ctx.beginPath();
        ctx.moveTo(w * 0.52 + dx, h * 0.08 + dy); ctx.lineTo(w * 0.45 + dx, h * 0.37 + dy); ctx.lineTo(w * 0.58 + dx, h * 0.47 + dy); ctx.lineTo(w * 0.47 + dx, h * 0.67 + dy); ctx.lineTo(w * 0.52 + dx, h * 0.92 + dy);
        ctx.moveTo(w * 0.58 + dx, h * 0.47 + dy); ctx.lineTo(w * 0.69 + dx, h * 0.39 + dy); ctx.lineTo(w * 0.76 + dx, h * 0.48 + dy);
        ctx.stroke();
      };
      crack(h * 0.03, h * 0.035, shade(S.f[1], 0.6), 1.15);
      crack(0, 0, shade(S.out, -0.2), 1);
    }
  } else if (b.kind === 'steel') {
    g = ctx.createLinearGradient(w * 0.22, 0, w * 0.56, 0);
    g.addColorStop(0, 'rgba(246,253,255,.13)'); g.addColorStop(0.35, 'rgba(246,253,255,.7)'); g.addColorStop(0.6, 'rgba(246,253,255,.7)'); g.addColorStop(1, 'rgba(246,253,255,.12)');
    poly(ctx, [[w * 0.36, h * 0.1], [w * 0.56, h * 0.1], [w * 0.42, h * 0.88], [w * 0.22, h * 0.88]]); ctx.fillStyle = g; ctx.fill();
    for (const x of [0.17, 0.83]) {
      ctx.fillStyle = '#344f60'; ctx.beginPath(); ctx.arc(w * x, h * 0.52, h * 0.085, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(244,253,255,.74)'; ctx.beginPath(); ctx.arc(w * x - h * 0.022, h * 0.5, h * 0.03, 0, Math.PI * 2); ctx.fill();
    }
  } else if (b.kind === 'bomb') {
    const cx = w * 0.48, cy = h * 0.5, R = h * 0.22;   // inside the face (fy0 .15h, fy1 .78h), fuse spark included
    ctx.fillStyle = 'rgba(68,18,34,.5)'; ctx.beginPath(); ctx.arc(cx, cy + h * 0.035, R, 0, Math.PI * 2); ctx.fill();
    g = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.4, 0, cx, cy, R);
    g.addColorStop(0, '#51354d'); g.addColorStop(0.4, '#2b2032'); g.addColorStop(1, '#140e1d');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(251,230,242,.45)'; ctx.beginPath(); ctx.ellipse(cx - R * 0.22, cy - R * 0.36, R * 0.3, R * 0.15, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#33212a'; ctx.lineWidth = h * 0.05; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(w * 0.54, h * 0.35); ctx.quadraticCurveTo(w * 0.57, h * 0.2, w * 0.66, h * 0.25); ctx.stroke();
    ctx.strokeStyle = '#ffd360'; ctx.lineWidth = h * 0.04; const sx = w * 0.68, sy = h * 0.24, sr = h * 0.075;
    ctx.beginPath(); ctx.moveTo(sx - sr, sy - sr); ctx.lineTo(sx + sr, sy + sr); ctx.moveTo(sx + sr, sy - sr); ctx.lineTo(sx - sr, sy + sr); ctx.stroke();
  } else if (b.kind === 'gift') {
    g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ff7f9f'); g.addColorStop(0.43, '#f02c62'); g.addColorStop(1, '#a81b48');
    ctx.fillStyle = 'rgba(141,37,28,.48)'; ctx.fillRect(w * 0.55, 0, w * 0.025, h);
    ctx.fillStyle = g; ctx.fillRect(w * 0.455, 0, w * 0.09, h);
    const bx = w * 0.5, by = h * 0.31;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(bx, by + h * 0.04);
      ctx.bezierCurveTo(bx + s * w * 0.16, by + h * 0.06, bx + s * w * 0.15, by - h * 0.15, bx + s * w * 0.08, by - h * 0.12);
      ctx.bezierCurveTo(bx + s * w * 0.03, by - h * 0.11, bx + s * w * 0.02, by - h * 0.03, bx, by + h * 0.04);
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(140,32,66,.63)'; ctx.lineWidth = Math.max(1, h * 0.025); ctx.stroke();
    }
    ctx.fillStyle = '#f02c62'; ctx.beginPath(); ctx.arc(bx, by + h * 0.02, h * 0.08, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  // the gloss stroke along the top bevel and a faint reflection at the bottom of the face
  ctx.lineCap = 'round';
  ctx.strokeStyle = S.gloss; ctx.globalAlpha = S.ga; ctx.lineWidth = Math.max(1, h * 0.035);
  ctx.beginPath(); ctx.moveTo(w * 0.16, h * 0.105); ctx.lineTo(w * 0.67, h * 0.105); ctx.stroke();
  ctx.strokeStyle = S.f[0]; ctx.globalAlpha = 0.45; ctx.lineWidth = Math.max(1, h * 0.025);
  ctx.beginPath(); ctx.moveTo(w * 0.25, h * 0.83); ctx.lineTo(w * 0.78, h * 0.83); ctx.stroke();
  ctx.globalAlpha = 1;
}
// a level's picture, small (the levels sheet): into a canvas of w × h CSS px
export function paintThumb(cv, bricks, w, h, dpr) {
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  let r0 = Infinity, r1 = 0;
  for (const b of bricks) { r0 = Math.min(r0, b.r); r1 = Math.max(r1, b.r); }
  const rows = r1 - r0 + 1, u = Math.min(w / W, h / (rows * BH));
  const ox = (w - W * u) / 2, oy = (h - rows * BH * u) / 2;
  for (const b of bricks) {
    ctx.save(); ctx.translate(ox + b.c * u + u * 0.04, oy + (b.r - r0) * BH * u + u * 0.03);
    // a few pixels a brick: the outline and bevels of paintBrick would bury the colour, so a flat face with a light top
    const bw = u * 0.92, bh = BH * u * 0.88, S = setOf(b);
    if (bh * dpr < 14) {
      ctx.fillStyle = S.f[1]; ctx.fillRect(0, 0, bw, bh);
      ctx.fillStyle = S.f[0]; ctx.fillRect(0, 0, bw, bh * 0.35);
    } else paintBrick(ctx, bw, bh, b);
    ctx.restore();
  }
}

export function createView() {
  // u: px per unit; (fx, fy): the field's top-left; the field goes down to the bottom of the screen
  const L = { w: 0, h: 0, u: 28, fx: 0, fy: 0 };
  let layer = null, layerDirty = true, key = '', dpr = 1, builtOn = null;
  let ballSprite = null, fireSprite = null, tailSprite = null, dropSprites = {}, glowSprite = null;
  const parts = [], trails = new WeakMap(), texts = [], bolts = [];
  let flashRed = -9, flashWhite = -9, wonAt = -9, lastGame = null, shakeAt = -9, shakeK = 0;
  const fallSprites = new Map();   // a falling piece of the picture, painted once

  const snap = (v) => Math.round(v * dpr) / dpr;
  const octPath = (g, x, y, w, h) => oct(g, x, y, x + w, y + h, h * 0.16);
  const off = (w, h) => { const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.ceil(w * dpr)); cv.height = Math.max(1, Math.ceil(h * dpr)); const ctx = cv.getContext('2d'); ctx.scale(dpr, dpr); return { cv, ctx }; };

  let bgc = null;
  function layout(c, win, back) {
    dpr = c.dpr; bgc = back;
    const top = win.top + 58 * win.ui, bottom = win.h - win.insets.b;
    const availW = win.w - win.insets.l - win.insets.r - 20, availH = bottom - top - 12;
    L.w = win.w; L.h = win.h;
    L.u = Math.min(availW / W, availH / H, 64);
    L.fx = Math.round((win.w - W * L.u) / 2);
    // a tall screen: the spare room goes a little above the field, the rest stays under the paddle for the finger
    L.fy = Math.round(top + Math.max(0, (availH - H * L.u) * 0.3));
    const k = [L.u.toFixed(3), c.dpr, c.W, c.H, L.fx, L.fy].join();
    if (k !== key || back.cv !== builtOn) { key = k; builtOn = back.cv; fallSprites.clear(); build(); }
  }

  function build() {
    const u = L.u;
    // the background and the field's frame
    const g = bgc.ctx;
    g.setTransform(bgc.dpr, 0, 0, bgc.dpr, 0, 0);
    const base = g.createLinearGradient(0, 0, 0, L.h);
    base.addColorStop(0, '#132832'); base.addColorStop(0.3, '#0e2029'); base.addColorStop(0.7, '#091621'); base.addColorStop(1, '#080e1c');
    g.fillStyle = base; g.fillRect(0, 0, L.w, L.h);
    // one soft teal light, an ellipse up and to the left
    g.save(); g.translate(L.w * 0.27, L.h * 0.34); g.scale(0.95 * L.w, 0.55 * L.h);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    rg.addColorStop(0, 'rgba(33,86,91,.23)'); rg.addColorStop(0.55, 'rgba(33,86,91,.08)'); rg.addColorStop(1, 'rgba(33,86,91,0)');
    g.fillStyle = rg; g.fillRect(-1, -1, 2, 2); g.restore();
    const fx = L.fx, fy = L.fy, fw = W * u;
    // the field: a darker glass, open at the bottom
    const fg = g.createLinearGradient(0, fy, 0, L.h);
    fg.addColorStop(0, 'rgba(2,8,14,.42)'); fg.addColorStop(1, 'rgba(2,8,14,.18)');
    g.fillStyle = fg; g.fillRect(fx, fy, fw, L.h - fy);
    // the rails: left, right and the top
    // copper rails, lit across, with a dark shadow cast into the field; the top one over the sides
    const rail = Math.max(5, Math.round(u * 0.2));
    const copper = (x0, y0, x1, y1) => { const m = g.createLinearGradient(x0, y0, x1, y1); m.addColorStop(0, '#4d2d30'); m.addColorStop(0.19, '#986252'); m.addColorStop(0.32, '#eac096'); m.addColorStop(0.46, '#c18a68'); m.addColorStop(0.7, '#734737'); m.addColorStop(1, '#332631'); return m; };
    g.fillStyle = 'rgba(6,10,25,.65)';
    g.fillRect(fx, fy, rail * 0.45, L.h - fy); g.fillRect(fx + fw - rail * 0.45, fy, rail * 0.45, L.h - fy); g.fillRect(fx, fy, fw, rail * 0.45);
    const side = (x) => { g.fillStyle = copper(x, 0, x + rail, 0); rr(g, x, fy - rail, rail, L.h - fy + rail * 2, rail / 2); g.fill(); g.lineWidth = Math.max(1, rail * 0.11); g.strokeStyle = '#332631'; g.stroke(); g.fillStyle = 'rgba(255,227,191,.45)'; g.fillRect(x + rail * 0.32, fy, Math.max(1, rail * 0.1), L.h - fy); };
    side(fx - rail); side(fx + fw);
    g.fillStyle = copper(0, fy - rail, 0, fy); rr(g, fx - rail, fy - rail, fw + rail * 2, rail, rail / 2); g.fill(); g.lineWidth = Math.max(1, rail * 0.11); g.strokeStyle = '#332631'; g.stroke();
    g.fillStyle = 'rgba(255,227,191,.48)'; g.fillRect(fx, fy - rail + rail * 0.3, fw, Math.max(1, rail * 0.1));
    // a faint line where the paddle lives
    g.fillStyle = 'rgba(110,220,230,.06)'; g.fillRect(fx, fy + (PY + PH) * u, fw, 2);
    // sprites
    const R = 0.2 * u;
    ballSprite = sphere(R, [[0, '#ffffff'], [0.28, '#d7fff9'], [0.59, '#83f6ec'], [0.83, '#24cbda'], [1, '#11719f']], '#5cf3f1', [35, 223, 234], 0.91);
    fireSprite = sphere(R, [[0, '#fff6af'], [0.22, '#ffd33f'], [0.52, '#ff8a11'], [0.78, '#fe5019'], [1, '#a62217']], '#ff8f30', [255, 89, 25], 1.12);
    tailSprite = fireTail(R);
    glowSprite = (() => { const s = off(u * 2, u * 2); const rg = s.ctx.createRadialGradient(u, u, 0, u, u, u); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.25, 'rgba(255,255,255,.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); s.ctx.fillStyle = rg; s.ctx.fillRect(0, 0, u * 2, u * 2); return s; })();
    dropSprites = {};
    for (const k in BONUS) dropSprites[k] = pill(k);
    layerDirty = true;
  }

  // a glass ball: a halo, a body lit from the top left, a thin rim, an oval highlight
  function sphere(R, stops, rim, [gr, gg, gb], reach) {
    const D = R * 2, P = Math.ceil(D * reach + 2), s = off(P * 2, P * 2), g = s.ctx;
    const halo = g.createRadialGradient(P, P, 0, P, P, D * reach);
    halo.addColorStop(0, `rgba(${gr},${gg},${gb},.4)`); halo.addColorStop(0.45, `rgba(${gr},${gg},${gb},.3)`); halo.addColorStop(0.68, `rgba(${gr},${gg},${gb},.12)`); halo.addColorStop(1, `rgba(${gr},${gg},${gb},0)`);
    g.fillStyle = halo; g.fillRect(0, 0, P * 2, P * 2);
    const x0 = P - R, y0 = P - R;
    const body = g.createRadialGradient(x0 + D * 0.36, y0 + D * 0.32, 0, x0 + D * 0.52, y0 + D * 0.53, D * 0.53);
    for (const [k, c] of stops) body.addColorStop(k, c);
    g.fillStyle = body; g.beginPath(); g.arc(P, P, R, 0, Math.PI * 2); g.fill();
    g.strokeStyle = rim; g.lineWidth = Math.max(1, D * 0.035); g.stroke();
    g.fillStyle = 'rgba(255,255,255,.9)'; g.beginPath(); g.ellipse(x0 + D * 0.35, y0 + D * 0.31, D * 0.115, D * 0.07, -0.58, 0, Math.PI * 2); g.fill();
    return { ...s, half: P };
  }
  // the fireball's flame, pointing left (the ball moves right); drawn turned along the ball's way
  function fireTail(R) {
    const D = R * 2, Wd = D * 1.7, Hd = D * 0.6, s = off(Wd, Hd * 2), g = s.ctx, cx = D * 1.5, cy = Hd;
    const gr = g.createLinearGradient(cx - D * 1.45, 0, cx + D * 0.1, 0);
    gr.addColorStop(0, 'rgba(216,55,40,0)'); gr.addColorStop(0.35, 'rgba(247,75,35,.56)'); gr.addColorStop(0.74, 'rgba(255,147,27,.84)'); gr.addColorStop(1, 'rgba(255,218,85,.95)');
    g.beginPath(); g.moveTo(cx + D * 0.12, cy - D * 0.34);
    g.bezierCurveTo(cx - D * 0.42, cy - D * 0.56, cx - D * 0.76, cy - D * 0.16, cx - D * 1.45, cy - D * 0.05);
    g.bezierCurveTo(cx - D * 0.77, cy + D * 0.36, cx - D * 0.28, cy + D * 0.5, cx + D * 0.13, cy + D * 0.33);
    g.closePath(); g.fillStyle = gr; g.fill();
    return { ...s, cx, cy };
  }

  // a falling bonus: its own outline, a dark edge, a lower step, a glossy face and a white glyph
  function pill(kind) {
    const u = L.u, w = DROP_W * u * 1.08, h = DROP_H * u * 1.35, pad = u * 0.3, s = off(w + pad * 2, h + pad * 2), g = s.ctx, col = BONUS[kind].color;
    g.translate(pad, pad);
    const lw = Math.max(1.5, h * 0.07), step = h * 0.1;
    g.lineJoin = 'round';
    // shadow, then the dark edge with the lower step
    g.save(); g.translate(0, step * 0.9); bonusShape(g, kind, w, h); g.fillStyle = 'rgba(7,9,26,.55)'; g.fill(); g.restore();
    bonusShape(g, kind, w, h); g.fillStyle = shade(col, -0.62); g.lineWidth = lw * 2; g.strokeStyle = shade(col, -0.62); g.stroke(); g.fill();
    g.save(); g.translate(0, step * 0.35); bonusShape(g, kind, w, h); g.fillStyle = shade(col, -0.3); g.fill(); g.restore();
    // the face
    g.save(); g.translate(0, -step * 0.15); bonusShape(g, kind, w, h); g.clip();
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, shade(col, 0.35)); gr.addColorStop(0.45, col); gr.addColorStop(1, shade(col, -0.18));
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const gl = g.createLinearGradient(0, 0, 0, h * 0.42);
    gl.addColorStop(0, 'rgba(255,255,255,.6)'); gl.addColorStop(0.55, 'rgba(255,255,255,.18)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gl; rr(g, w * 0.12, h * 0.1, w * 0.62, h * 0.24, h * 0.12); g.fill();
    g.restore();
    g.save(); g.translate(w / 2, h * 0.5);
    g.shadowColor = shade(col, -0.65); g.shadowOffsetY = h * 0.06 * dpr; g.shadowBlur = 0;
    bonusIcon(g, kind, h * 0.78, '#fff');
    g.restore();
    return { ...s, ox: pad, oy: pad, w, h };
  }

  // the layer covers the field from its top to under the lowest row of bricks
  const layerBox = () => ({ x: L.fx, y: L.fy, w: W * L.u, h: Math.ceil((TOPY + (ROWS + 1) * BH) * L.u) });
  function paintLayer(game) {
    const box = layerBox();
    if (!layer || layer.cv.width !== Math.ceil(box.w * dpr) || layer.cv.height !== Math.ceil(box.h * dpr)) layer = off(box.w, box.h);
    const g = layer.ctx, u = L.u;
    g.setTransform(dpr, 0, 0, dpr, -box.x * dpr, -box.y * dpr);
    g.clearRect(box.x, box.y, box.w, box.h);
    // a tight shadow just under each brick
    g.fillStyle = 'rgba(5,7,20,.62)';
    for (const b of game.bricks) if (b.hp > 0) { const bh = BH * u * 0.86; octPath(g, L.fx + b.x * u + u * 0.04, L.fy + b.y * u + u * 0.035 + bh * 0.1, u * 0.92, bh); g.fill(); }
    // each brick on whole device pixels: an edge between two pixels is a soft line
    for (const b of game.bricks) if (b.hp > 0) {
      const x0 = snap(L.fx + b.x * u + u * 0.04), y0 = snap(L.fy + b.y * u + u * 0.035);
      const x1 = snap(L.fx + b.x * u + u * 0.96), y1 = snap(L.fy + b.y * u + u * 0.035 + BH * u * 0.86);
      g.save(); g.translate(x0, y0);
      paintBrick(g, x1 - x0, y1 - y0, b);
      g.restore();
    }
    layerDirty = false;
  }

  // ---------- sparks and shards ----------
  const MAX_PARTS = 700;   // thirty fireballs must not bury a phone in sparks
  function spawn(p) { if (parts.length < MAX_PARTS) parts.push(p); return p; }
  function shards(x, y, col, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (2 + Math.random() * 5) * power;
      spawn({ k: 'shard', x: x + (Math.random() - 0.5) * 0.8, y: y + (Math.random() - 0.5) * 0.3, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2.5, life: 0, max: 0.55 + Math.random() * 0.4, size: 0.12 + Math.random() * 0.16, col, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 18 });
    }
  }
  function sparks(x, y, col, n, power = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = (1.5 + Math.random() * 4) * power;
      spawn({ k: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0, max: 0.3 + Math.random() * 0.3, size: 0.08 + Math.random() * 0.08, col });
    }
  }
  const ring = (x, y, col, r = 1.2, max = 0.35) => spawn({ k: 'ring', x, y, vx: 0, vy: 0, life: 0, max, size: r, col });

  function confetti() {
    const cols = Object.values(PALETTE);
    for (let i = 0; i < 90; i++) spawn({ k: 'shard', x: Math.random() * W, y: -0.5 - Math.random() * 3, vx: (Math.random() - 0.5) * 3, vy: 2 + Math.random() * 4, life: 0, max: 2.2 + Math.random(), size: 0.14 + Math.random() * 0.14, col: cols[i % cols.length], rot: Math.random() * 6, vr: (Math.random() - 0.5) * 12, g: 3 });
  }

  // a piece cut off the picture, as one picture, its middle at (f.cx, f.cy)
  function fallSprite(f) {
    const u = L.u;
    let c0 = W, c1 = 0, y0 = 1e9, y1 = -1e9;
    for (const b of f.bricks) { c0 = Math.min(c0, b.x); c1 = Math.max(c1, b.x + 1); y0 = Math.min(y0, b.y); y1 = Math.max(y1, b.y + BH); }
    const pad = u * 0.2, w = (c1 - c0) * u + pad * 2, h = (y1 - y0) * u + pad * 2, sp = off(w, h), g = sp.ctx;
    g.fillStyle = 'rgba(5,7,20,.62)';
    for (const b of f.bricks) { const bh = BH * u * 0.86; octPath(g, pad + (b.x - c0) * u + u * 0.04, pad + (b.y - y0) * u + u * 0.035 + bh * 0.1, u * 0.92, bh); g.fill(); }
    for (const b of f.bricks) {
      g.save(); g.translate(pad + (b.x - c0) * u + u * 0.04, pad + (b.y - y0) * u + u * 0.035);
      paintBrick(g, u * 0.92, BH * u * 0.86, b, b.fellHp ?? b.max);
      g.restore();
    }
    return { ...sp, w, h, ox: (f.cx - c0) * u + pad, oy: (f.cy - y0) * u + pad };
  }
  const shake = (time, k) => { if (time - shakeAt > 0.1 || k > shakeK) { shakeAt = time; shakeK = k; } };

  // the game's events (the page passes them before clearing)
  function onEvents(game, events, time, label = () => '') {
    for (const e of events) {
      switch (e.type) {
        case 'break':
          layerDirty = true;
          shards(e.x, e.y, e.color, e.kind === 'tough' ? 9 : 7);
          ring(e.x, e.y, e.fire ? '#ffb347' : '#ffffff', 0.9, 0.28);
          if (e.kind === 'gift') sparks(e.x, e.y, '#ffe27a', 14, 1.3);
          if (e.fire) sparks(e.x, e.y, '#ff9a3c', 6);
          break;
        case 'crack': layerDirty = true; sparks(e.x, e.y, '#ffffff', 4); break;
        case 'steel': sparks(e.x, e.y, '#dfe7ff', 4, 0.8); break;
        case 'boom':
          ring(e.x, e.y, '#ffcf5a', 2.4, 0.45); ring(e.x, e.y, '#ff5a3c', 1.7, 0.35);
          sparks(e.x, e.y, '#ffb347', 22, 1.8); flashWhite = time; shake(time, 0.6);
          break;
        case 'paddle': sparks(e.x, PY, '#bfe8ff', 4, 0.7); break;
        case 'shield': ring(e.x, SHIELD_Y, '#7fe0ff', 0.8, 0.3); break;
        case 'take': {
          const col = BONUS[e.kind].color;
          ring(e.x, PY, col, 1.8, 0.4); sparks(e.x, PY, shade(col, 0.4), 14, 1.2);
          let busyRow = 0;
          for (const x of texts) if (time - x.at < 0.5) busyRow++;
          texts.push({ text: label(e.kind), col, x: game.paddle.x, y: PY - 0.8 - busyRow * 0.9, at: time });
          break;
        }
        case 'cut': {
          layerDirty = true;
          const f = game.falls.find((x) => x.id === e.id);
          if (f) fallSprites.set(e.id, fallSprite(f));
          ring(e.x, e.y, '#ffffff', 0.8 + Math.min(1.5, e.n * 0.1), 0.3);
          break;
        }
        case 'crash': {
          fallSprites.delete(e.id);
          const many = e.bricks.length > 12;
          for (const b of e.bricks) {
            const x = b.x + 0.5, y = Math.min(PY + 0.3, b.y + BH / 2 + e.dy);
            shards(x, y, b.kind === 'steel' ? '#c9d6e2' : b.kind === 'gift' ? '#ffc93c' : b.kind === 'bomb' ? '#ef483a' : b.color, many ? 3 : 6, 1.2);
          }
          ring(e.x, PY, '#ffe8c0', 1.4 + Math.min(2.5, e.n * 0.12), 0.4);
          shake(time, Math.min(1, 0.25 + e.n * 0.05));
          break;
        }
        case 'guest': break;
        case 'guestHit': {
          ring(e.x, e.y, '#ffe27a', 2, 0.45); sparks(e.x, e.y, '#ffe27a', 18, 1.4); sparks(e.x, e.y, '#ffffff', 10, 1);
          for (let i = 0; i < 6; i++) spawn({ k: 'shard', x: e.x, y: e.y, vx: (Math.random() - 0.5) * 4, vy: -2 - Math.random() * 3, life: 0, max: 1.2, size: 0.16, col: '#fff3c4', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8 });
          texts.push({ text: '♥', col: '#ff6f9c', x: e.x, y: e.y - 0.4, at: time });
          break;
        }
        case 'release': ring(e.x, e.y, '#ffe27a', 1.3, 0.4); sparks(e.x, e.y, '#fff3b0', 10, 1); break;
        case 'combo': {
          const col = e.n >= 15 ? '#ff7ad9' : e.n >= 10 ? '#7ff0ff' : '#ffe27a';
          texts.push({ text: `×${e.n}`, col, x: e.x, y: e.y + 0.6, at: time });
          sparks(e.x, e.y, col, 8, 1);
          break;
        }
        case 'zap':
          for (const h of e.hits) bolts.push({ x: h.x, y: h.y, at: time, seed: Math.random() * 1000 });
          flashWhite = time;
          break;
        case 'lost': case 'failed': flashRed = time; break;
        case 'won': wonAt = time; confetti(); for (const b of game.balls) sparks(b.x, b.y, '#ffffff', 8); break;
      }
    }
  }

  function stepParts(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life += dt;
      if (p.life >= p.max) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      if (p.k === 'shard') { p.vy += (p.g ?? 16) * dt; p.rot += p.vr * dt; }
      else if (p.k === 'spark') { p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
  }

  function drawGuest(ctx, g, x, y, u, time) {
    const r = u * 0.45, dir = g.vx > 0 ? 1 : -1, flap = Math.sin(time * 18);
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
    ctx.fillStyle = 'rgba(5,7,20,.35)'; ctx.beginPath(); ctx.ellipse(0, r * 1.25, r * 0.8, r * 0.18, 0, 0, Math.PI * 2); ctx.fill();
    // the far wing, the body, the near wing
    const wing = (side, a) => {
      ctx.save(); ctx.translate(-r * 0.15, -r * 0.1); ctx.rotate(a);
      ctx.fillStyle = side ? '#ffb31f' : '#e8930f'; ctx.strokeStyle = '#7a4206'; ctx.lineWidth = Math.max(1, r * 0.09);
      ctx.beginPath(); ctx.ellipse(-r * 0.45, 0, r * 0.55, r * 0.26, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); ctx.restore();
    };
    wing(false, -0.5 - flap * 0.6);
    const bg = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    bg.addColorStop(0, '#fff6b0'); bg.addColorStop(0.55, '#ffd23f'); bg.addColorStop(1, '#f0a20f');
    ctx.fillStyle = bg; ctx.strokeStyle = '#7a4206'; ctx.lineWidth = Math.max(1.2, r * 0.1);
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.moveTo(r * 0.85, -r * 0.1); ctx.lineTo(r * 1.3, r * 0.05); ctx.lineTo(r * 0.85, r * 0.22); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2a1a10'; ctx.beginPath(); ctx.arc(r * 0.42, -r * 0.25, r * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(r * 0.46, -r * 0.3, r * 0.05, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,140,.55)'; ctx.beginPath(); ctx.ellipse(r * 0.3, r * 0.15, r * 0.14, r * 0.09, 0, 0, Math.PI * 2); ctx.fill();
    wing(true, 0.3 + flap * 0.7);
    ctx.restore();
  }

  function clear() { parts.length = 0; texts.length = 0; bolts.length = 0; fallSprites.clear(); flashRed = flashWhite = wonAt = shakeAt = -9; layerDirty = true; }
  const busy = (time) => parts.length > 0 || texts.length > 0 || bolts.length > 0 || time - flashRed < 0.6 || time - flashWhite < 0.3 || time - shakeAt < 0.3;

  // ---------- a frame ----------
  let lastT = 0;
  function draw(c, game, { time = 0, hint = false, dim = 0 } = {}) {
    const ctx = c.ctx, u = L.u, X = (x) => L.fx + x * u, Y = (y) => L.fy + y * u;
    const dt = Math.min(0.05, Math.max(0, time - lastT)); lastT = time;
    if (game !== lastGame) { lastGame = game; layerDirty = true; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.W, c.H);   // the background is the canvas under this one
    if (layerDirty) paintLayer(game);
    const box = layerBox();
    // a shake for a blast or a piece that lands: the whole game layer, a few pixels, for a quarter of a second
    const sk = Math.max(0, 1 - (time - shakeAt) / 0.28) * shakeK * u * 0.12;
    const sx = sk ? Math.round((Math.random() - 0.5) * 2 * sk * c.dpr) / c.dpr : 0, sy = sk ? Math.round((Math.random() - 0.5) * 2 * sk * c.dpr) / c.dpr : 0;
    ctx.drawImage(layer.cv, Math.round((box.x + sx) * c.dpr), Math.round((box.y + sy) * c.dpr));
    ctx.setTransform(c.dpr, 0, 0, c.dpr, sx * c.dpr, sy * c.dpr);

    // pieces of the picture falling
    for (const f of game.falls) {
      let sp = fallSprites.get(f.id);
      if (!sp) { sp = fallSprite(f); fallSprites.set(f.id, sp); }
      ctx.save(); ctx.translate(X(f.cx), Y(f.cy + f.y)); ctx.rotate(f.rot);
      ctx.drawImage(sp.cv, -sp.ox, -sp.oy, sp.w, sp.h);
      ctx.restore();
    }

    // bricks just hit flash and swell; gifts shine; bombs glow; the last few bricks of a level pulse, to be found
    const few = game.state === 'play' && game.left <= 5;
    for (const b of game.bricks) {
      if (b.hp <= 0) continue;
      if (few && b.kind !== 'steel') {
        const k = 0.5 + 0.5 * Math.sin(time * 7 + b.c * 0.7);
        ctx.globalAlpha = 0.35 + 0.55 * k; ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = Math.max(2, u * 0.08);
        const grow = u * (0.06 + 0.08 * k);
        octPath(ctx, X(b.x) + u * 0.04 - grow, Y(b.y) + u * 0.035 - grow, u * 0.92 + grow * 2, BH * u * 0.86 + grow * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const since = game.t - b.hitAt;
      if (since < 0.16) {
        const k = 1 - since / 0.16;
        ctx.globalAlpha = 0.75 * k; ctx.fillStyle = '#fff';
        const grow = u * 0.06 * k;
        octPath(ctx, X(b.x) + u * 0.04 - grow, Y(b.y) + u * 0.035 - grow, u * 0.92 + grow * 2, BH * u * 0.86 + grow * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (b.kind === 'gift') {
        const ph = ((time * 0.6 + b.c * 0.13 + b.r * 0.07) % 1.6) - 0.3;
        if (ph >= 0 && ph <= 1) {
          ctx.save(); octPath(ctx, X(b.x) + u * 0.04, Y(b.y) + u * 0.035, u * 0.92, BH * u * 0.86); ctx.clip();
          const sx = X(b.x) + ph * u * 1.4 - u * 0.2;
          ctx.fillStyle = 'rgba(255,255,255,.7)';
          ctx.beginPath(); ctx.moveTo(sx, Y(b.y)); ctx.lineTo(sx + u * 0.14, Y(b.y)); ctx.lineTo(sx - u * 0.06, Y(b.y + BH)); ctx.lineTo(sx - u * 0.2, Y(b.y + BH)); ctx.fill();
          ctx.restore();
        }
      } else if (b.kind === 'bomb') {
        const k = 0.5 + 0.5 * Math.sin(time * 6 + b.c);
        ctx.globalAlpha = 0.5 + 0.5 * k;
        ctx.drawImage(glowSprite.cv, X(b.x + 0.67) - u * 0.22, Y(b.y + 0.14) - u * 0.22, u * 0.44, u * 0.44);
        ctx.globalAlpha = 1;
      }
    }

    // laser shots
    if (game.shots.length) {
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,90,110,.45)'; ctx.lineWidth = u * 0.22;
      ctx.beginPath(); for (const s of game.shots) { ctx.moveTo(X(s.x), Y(s.y)); ctx.lineTo(X(s.x), Y(s.y + 0.55)); } ctx.stroke();
      ctx.strokeStyle = '#fff2f4'; ctx.lineWidth = u * 0.08;
      ctx.beginPath(); for (const s of game.shots) { ctx.moveTo(X(s.x), Y(s.y)); ctx.lineTo(X(s.x), Y(s.y + 0.5)); } ctx.stroke();
    }

    // falling bonuses: a pill that sways a little
    for (const d of game.drops) {
      const sp = dropSprites[d.kind];
      ctx.save(); ctx.translate(X(d.x), Y(d.y)); ctx.rotate(Math.sin(d.t * 5) * 0.12);
      ctx.drawImage(sp.cv, -sp.w / 2 - sp.ox, -sp.h / 2 - sp.oy, sp.cv.width / dpr, sp.cv.height / dpr);
      ctx.restore();
    }

    // the guest: a round chick that flaps
    if (game.guest) drawGuest(ctx, game.guest, X(game.guest.x), Y(game.guest.y), u, time);

    // the shield
    if (game.fx.shield > 0) {
      const left = game.fx.shield, blink = left < 2.5 && Math.sin(time * 18) < 0;
      if (!blink) {
        const y = Y(SHIELD_Y);
        const bh = u * 0.16, glow = u * 0.45;
        ctx.globalAlpha = 0.75 + 0.25 * Math.sin(time * 5);
        let g = ctx.createLinearGradient(0, y + bh / 2 - glow / 2, 0, y + bh / 2 + glow / 2);
        g.addColorStop(0, 'rgba(69,218,255,0)'); g.addColorStop(0.5, 'rgba(69,218,255,.2)'); g.addColorStop(1, 'rgba(69,218,255,0)');
        ctx.fillStyle = g; ctx.fillRect(X(0), y + bh / 2 - glow / 2, W * u, glow);
        g = ctx.createLinearGradient(0, y, 0, y + bh);
        g.addColorStop(0, '#155269'); g.addColorStop(0.4, '#44c9e5'); g.addColorStop(0.53, '#e1fcff'); g.addColorStop(0.7, '#7de7f7'); g.addColorStop(1, '#1b718c');
        ctx.fillStyle = g; rr(ctx, X(0.05), y, W * u - u * 0.1, bh, bh / 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    drawPaddle(ctx, game, time, X, Y);

    // balls with their trails
    const fire = game.fx.fire > 0, spr = fire ? fireSprite : ballSprite;
    for (const b of game.balls) {
      // the trail: the last TRAIL places in a ring, oldest first
      let tr = trails.get(b);
      if (!tr) { tr = { xy: new Float32Array(TRAIL * 2), head: 0, n: 0 }; trails.set(b, tr); }
      if (game.state !== 'serve') { tr.xy[tr.head * 2] = b.x; tr.xy[tr.head * 2 + 1] = b.y; tr.head = (tr.head + 1) % TRAIL; tr.n = Math.min(TRAIL, tr.n + 1); } else tr.n = 0;
      if (fire && game.state !== 'serve') {
        const sp = Math.hypot(b.dx, b.dy) || 1;
        ctx.save(); ctx.translate(X(b.x), Y(b.y)); ctx.rotate(Math.atan2(b.dy / sp, b.dx / sp));
        ctx.drawImage(tailSprite.cv, -tailSprite.cx, -tailSprite.cy, tailSprite.cv.width / dpr, tailSprite.cv.height / dpr);
        ctx.restore();
      } else for (let j = 0; j < tr.n; j++) {
        const at = (tr.head - tr.n + j + TRAIL) % TRAIL, k = (j + 1) / (tr.n + 1);
        ctx.globalAlpha = k * k * (fire ? 0.45 : 0.22);
        ctx.fillStyle = '#8ff5ee';
        ctx.beginPath(); ctx.arc(X(tr.xy[at * 2]), Y(tr.xy[at * 2 + 1]), b.r * u * (0.45 + 0.55 * k), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.drawImage(spr.cv, X(b.x) - spr.half, Y(b.y) - spr.half, spr.cv.width / dpr, spr.cv.height / dpr);
      if (fire && Math.random() < 0.35) spawn({ k: 'spark', x: b.x, y: b.y, vx: (Math.random() - 0.5) * 1.5, vy: (Math.random() - 0.5) * 1.5, life: 0, max: 0.35, size: 0.08, col: Math.random() < 0.5 ? '#ffd23f' : '#ff7a1a' });
    }
    // a pulsing ring around the ball on the paddle: tap to send it
    if (hint && game.state === 'serve') {
      const b = game.balls[0], k = (time * 1.4) % 1;
      ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - k)})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(X(b.x), Y(b.y), (0.3 + k * 0.9) * u, 0, Math.PI * 2); ctx.stroke();
    }

    // lightning: a jagged line from the top rail to each brick it broke
    for (let i = bolts.length - 1; i >= 0; i--) {
      const z = bolts[i], k = (time - z.at) / 0.35;
      if (k >= 1) { bolts.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#fff6c2'; ctx.shadowColor = '#ffd23f'; ctx.shadowBlur = u * 0.5; ctx.lineWidth = u * 0.1; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(X(z.x + Math.sin(z.seed) * 1.5), Y(0));
      const n = 6;
      for (let j = 1; j <= n; j++) {
        const f = j / n, jx = j === n ? 0 : Math.sin(z.seed * 3.7 + j * 2.3) * 0.45;
        ctx.lineTo(X(z.x + Math.sin(z.seed) * 1.5 * (1 - f) + jx), Y(z.y * f));
      }
      ctx.stroke(); ctx.restore();
    }

    // shards, sparks, rings
    stepParts(dt);
    for (const p of parts) {
      const k = p.life / p.max;
      if (p.k === 'shard') {
        ctx.save(); ctx.globalAlpha = 1 - k * k; ctx.translate(X(p.x), Y(p.y)); ctx.rotate(p.rot);
        const s = p.size * u;
        ctx.fillStyle = p.col; ctx.fillRect(-s / 2, -s / 3, s, s * 0.66);
        ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-s / 2, -s / 3, s, s * 0.2);
        ctx.restore();
      } else if (p.k === 'spark') {
        ctx.globalAlpha = 1 - k; ctx.fillStyle = p.col;
        ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), p.size * u * (1 - k * 0.5), 0, Math.PI * 2); ctx.fill();
      } else if (p.k === 'ring') {
        ctx.globalAlpha = (1 - k) * 0.8; ctx.strokeStyle = p.col; ctx.lineWidth = Math.max(1.5, u * 0.12 * (1 - k));
        ctx.beginPath(); ctx.arc(X(p.x), Y(p.y), p.size * u * ease(k), 0, Math.PI * 2); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // the words of a bonus caught, rising over the paddle
    for (let i = texts.length - 1; i >= 0; i--) {
      const tx = texts[i], k = (time - tx.at) / 1.3;
      if (k >= 1) { texts.splice(i, 1); continue; }
      const s = Math.round(u * 0.75 * (k < 0.15 ? 0.6 + 0.4 * ease(k / 0.15) : 1));
      ctx.font = FONT.replace('{s}', s); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const x = Math.min(Math.max(X(tx.x), L.fx + u * 2.5), L.fx + W * u - u * 2.5), y = Y(tx.y - k * 1.6);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      ctx.lineWidth = Math.max(3, u * 0.18); ctx.strokeStyle = 'rgba(20,12,50,.85)'; ctx.strokeText(tx.text, x, y);
      ctx.fillStyle = shade(tx.col, 0.35); ctx.fillText(tx.text, x, y);
      ctx.globalAlpha = 1;
    }

    ctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);   // (the shake is for the field only)
    drawEffects(ctx, game, time, X, Y);

    // flashes: white for a blast, red for a lost ball
    if (time - flashWhite < 0.25) { ctx.fillStyle = `rgba(255,250,230,${0.22 * (1 - (time - flashWhite) / 0.25)})`; ctx.fillRect(L.fx, L.fy, W * u, L.h - L.fy); }
    if (time - flashRed < 0.6) {
      const k = 1 - (time - flashRed) / 0.6, gy = Y(PY - 3);
      const gr = ctx.createLinearGradient(0, gy, 0, L.h);
      gr.addColorStop(0, 'rgba(255,40,80,0)'); gr.addColorStop(1, `rgba(255,40,80,${0.45 * k})`);
      ctx.fillStyle = gr; ctx.fillRect(L.fx, gy, W * u, L.h - gy);
    }
    if (dim > 0) { ctx.fillStyle = `rgba(14,10,40,${dim})`; ctx.fillRect(0, 0, L.w, L.h); }
  }

  // the paddle: a copper-rimmed enamel bar with cut corners, a teal middle and pink ends
  function drawPaddle(ctx, game, time, X, Y) {
    const u = L.u, p = game.paddle, x = X(p.x - p.w / 2), y = Y(PY), w = p.w * u, h = PH * u;
    // laser cannons on its ends
    if (game.fx.laser > 0) {
      for (const s of [-1, 1]) {
        const cx = X(p.x + s * (p.w / 2 - 0.25));
        ctx.fillStyle = '#121526'; rr(ctx, cx - u * 0.12, y - u * 0.3, u * 0.24, u * 0.42, u * 0.07); ctx.fill();
        const cg = ctx.createLinearGradient(cx - u * 0.09, 0, cx + u * 0.09, 0);
        cg.addColorStop(0, '#9d1b42'); cg.addColorStop(0.4, '#ff5f91'); cg.addColorStop(1, '#9d1b42');
        ctx.fillStyle = cg; rr(ctx, cx - u * 0.08, y - u * 0.27, u * 0.16, u * 0.36, u * 0.05); ctx.fill();
        ctx.fillStyle = '#ffe3bf'; ctx.fillRect(cx - u * 0.04, y - u * 0.25, u * 0.08, u * 0.06);
      }
    }
    const lw = Math.max(1, h * 0.08), a = h * 0.3;
    ctx.fillStyle = 'rgba(6,8,21,.68)'; oct(ctx, x, y + h * 0.14, x + w, y + h * 1.14, a); ctx.fill();
    oct(ctx, x, y, x + w, y + h, a); ctx.fillStyle = '#121526'; ctx.fill();
    // the copper rim
    let g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#ffe1b0'); g.addColorStop(0.24, '#bd8364'); g.addColorStop(0.55, '#7e4b47'); g.addColorStop(1, '#4d2935');
    oct(ctx, x + lw, y + lw, x + w - lw, y + h - lw, a - lw * 0.4); ctx.fillStyle = g; ctx.fill();
    // the face: teal middle, pink ends
    const ix = x + h * 0.17, iy = y + h * 0.17, iw = w - h * 0.34, ih = h - h * 0.34;
    ctx.save(); rr(ctx, ix, iy, iw, ih, ih * 0.3); ctx.clip();
    g = ctx.createLinearGradient(0, iy, 0, iy + ih);
    g.addColorStop(0, '#9efff9'); g.addColorStop(0.25, '#38ebe8'); g.addColorStop(0.63, '#0bb5d6'); g.addColorStop(1, '#075d8f');
    ctx.fillStyle = g; ctx.fillRect(ix, iy, iw, ih);
    g = ctx.createLinearGradient(0, iy, 0, iy + ih);
    g.addColorStop(0, '#ffb9c8'); g.addColorStop(0.25, '#ff5f91'); g.addColorStop(0.65, '#ed2c69'); g.addColorStop(1, '#9d1b42');
    const end = Math.min(iw * 0.21, u * 0.6);
    ctx.fillStyle = g; ctx.fillRect(ix, iy, end, ih); ctx.fillRect(ix + iw - end, iy, end, ih);
    ctx.fillStyle = 'rgba(18,21,38,.55)'; ctx.fillRect(ix + end, iy, Math.max(1, h * 0.04), ih); ctx.fillRect(ix + iw - end - Math.max(1, h * 0.04), iy, Math.max(1, h * 0.04), ih);
    g = ctx.createLinearGradient(0, iy, 0, iy + ih * 0.45);
    g.addColorStop(0, 'rgba(255,255,255,.64)'); g.addColorStop(0.5, 'rgba(255,255,255,.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; rr(ctx, ix + iw * 0.06, iy + ih * 0.06, iw * 0.82, ih * 0.36, ih * 0.15); ctx.fill();
    ctx.strokeStyle = 'rgba(128,244,253,.55)'; ctx.lineWidth = Math.max(1, h * 0.05); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ix + iw * 0.3, iy + ih * 0.84); ctx.lineTo(ix + iw * 0.7, iy + ih * 0.84); ctx.stroke();
    ctx.restore();
  }

  // the bonuses that last: an icon each, with the time left as a ring, along the top of the field
  function drawEffects(ctx, game, time, X, Y) {
    const u = L.u, on = [];
    for (const k in TIMES) if (game.fx[k] > 0) on.push(k);
    if (!on.length) return;
    const r = u * 0.46, gap = u * 1.12, y = Y(0.9);
    let x = X(W / 2) - (on.length - 1) * gap / 2;
    for (const k of on) {
      const left = game.fx[k], frac = clamp01(left / TIMES[k]), col = BONUS[k].color;
      const blink = left < 2.5 && Math.sin(time * 16) < 0;
      ctx.globalAlpha = blink ? 0.45 : 1;
      // a round badge: shadow, dark edge, glossy disc, the time left as a light ring inside, the glyph
      ctx.fillStyle = 'rgba(7,9,26,.57)'; ctx.beginPath(); ctx.arc(x, y + r * 0.13, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = shade(col, -0.62); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      const dg = ctx.createLinearGradient(0, y - r, 0, y + r);
      dg.addColorStop(0, shade(col, 0.35)); dg.addColorStop(0.45, col); dg.addColorStop(1, shade(col, -0.3));
      ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(x, y, r * 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.lineCap = 'round'; ctx.lineWidth = r * 0.15;
      ctx.strokeStyle = 'rgba(7,20,34,.37)'; ctx.beginPath(); ctx.arc(x, y, r * 0.7, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = shade(col, 0.7); ctx.beginPath(); ctx.arc(x, y, r * 0.7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, frac)); ctx.stroke();
      ctx.save(); ctx.translate(x, y); ctx.shadowColor = shade(col, -0.65); ctx.shadowOffsetY = r * 0.08 * dpr; bonusIcon(ctx, k, r * 0.95, '#fff'); ctx.restore();
      ctx.globalAlpha = 1;
      x += gap;
    }
  }

  // the page's x in field units
  const worldX = (px) => (px - L.fx) / L.u;
  return { L, layout, draw, onEvents, clear, busy, worldX, get wonAt() { return wonAt; } };
}
