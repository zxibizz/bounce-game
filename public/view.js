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
export const BONUS = {
  multi: { color: '#9a5cff' }, wide: { color: '#3f7bff' }, fire: { color: '#ff7a1a' }, laser: { color: '#e2433f' },
  slow: { color: '#1fb8a9' }, shield: { color: '#3db8f5' }, zap: { color: '#f5b800' }, life: { color: '#ff4f86' },
};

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
  } else if (kind === 'slow') {
    ctx.lineWidth = u * 0.2;
    ctx.arc(0, 0, u * 0.78, 0, Math.PI * 2);
    ctx.moveTo(0, -u * 0.45); ctx.lineTo(0, 0); ctx.lineTo(u * 0.35, u * 0.22);
    ctx.stroke();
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
export function paintBrick(ctx, w, h, b, hp = b.hp) {
  const r = h * 0.26, col = b.color;
  if (b.kind === 'steel') {
    const g = ctx.createLinearGradient(0, 0, w * 0.3, h);
    g.addColorStop(0, '#f2f5fb'); g.addColorStop(0.45, '#a9b2c6'); g.addColorStop(0.55, '#8c96ad'); g.addColorStop(1, '#cfd6e3');
    rr(ctx, 0, 0, w, h, r); ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = Math.max(1, h * 0.06); ctx.strokeStyle = 'rgba(40,46,70,.55)'; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath(); ctx.moveTo(w * 0.52, 0); ctx.lineTo(w * 0.66, 0); ctx.lineTo(w * 0.46, h); ctx.lineTo(w * 0.32, h); ctx.fill();
    ctx.fillStyle = 'rgba(60,66,90,.6)';
    for (const x of [0.16, 0.84]) { ctx.beginPath(); ctx.arc(w * x, h * 0.5, h * 0.09, 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, shade(col, 0.2)); g.addColorStop(0.35, col); g.addColorStop(1, shade(col, -0.32));
  rr(ctx, 0, 0, w, h, r); ctx.fillStyle = g; ctx.fill();
  // a narrow gloss along the top and a dark lip at the bottom
  ctx.save(); rr(ctx, 0, 0, w, h, r); ctx.clip();
  const gl = ctx.createLinearGradient(0, h * 0.08, 0, h * 0.38);
  gl.addColorStop(0, 'rgba(255,255,255,.5)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gl; rr(ctx, w * 0.08, h * 0.1, w * 0.84, h * 0.28, r * 0.6); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(0, h * 0.82, w, h * 0.18);
  if (b.kind === 'tough') {
    // a raised inner panel: two hits
    ctx.lineWidth = Math.max(1, h * 0.09);
    ctx.strokeStyle = shade(col, 0.55); rr(ctx, w * 0.1, h * 0.2, w * 0.8, h * 0.58, r * 0.5); ctx.stroke();
    ctx.strokeStyle = shade(col, -0.35); ctx.lineWidth = Math.max(1, h * 0.05);
    rr(ctx, w * 0.1 + 1, h * 0.2 + 1, w * 0.8, h * 0.58, r * 0.5); ctx.stroke();
    if (hp < b.max) {
      ctx.strokeStyle = 'rgba(25,15,30,.7)'; ctx.lineWidth = Math.max(1, h * 0.07);
      ctx.beginPath(); ctx.moveTo(w * 0.3, 0); ctx.lineTo(w * 0.4, h * 0.4); ctx.lineTo(w * 0.33, h * 0.62); ctx.lineTo(w * 0.45, h);
      ctx.moveTo(w * 0.4, h * 0.4); ctx.lineTo(w * 0.58, h * 0.5); ctx.lineTo(w * 0.72, h * 0.3); ctx.lineTo(w * 0.8, h * 0.42);
      ctx.stroke();
    }
  } else if (b.kind === 'bomb') {
    ctx.fillStyle = '#2a2236';
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.56, h * 0.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.beginPath(); ctx.arc(w * 0.44, h * 0.47, h * 0.09, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = Math.max(1, h * 0.07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(w * 0.58, h * 0.3); ctx.quadraticCurveTo(w * 0.66, h * 0.1, w * 0.74, h * 0.2); ctx.stroke();
  } else if (b.kind === 'gift') {
    ctx.fillStyle = '#e8364f'; ctx.fillRect(w * 0.44, 0, w * 0.12, h);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(w * 0.44, 0, w * 0.04, h);
    ctx.fillStyle = '#e8364f';
    ctx.beginPath(); ctx.ellipse(w * 0.4, h * 0.3, w * 0.09, h * 0.16, -0.5, 0, Math.PI * 2); ctx.ellipse(w * 0.6, h * 0.3, w * 0.09, h * 0.16, 0.5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  ctx.lineWidth = Math.max(1, h * 0.05); ctx.strokeStyle = shade(col, -0.5);
  rr(ctx, 0.5, 0.5, w - 1, h - 1, r); ctx.globalAlpha = 0.85; ctx.stroke(); ctx.globalAlpha = 1;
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
    paintBrick(ctx, u * 0.92, BH * u * 0.88, b);
    ctx.restore();
  }
}

export function createView() {
  // u: px per unit; (fx, fy): the field's top-left; the field goes down to the bottom of the screen
  const L = { w: 0, h: 0, u: 28, fx: 0, fy: 0 };
  let layer = null, layerDirty = true, key = '', dpr = 1, builtOn = null;
  let ballSprite = null, fireSprite = null, dropSprites = {}, glowSprite = null;
  const parts = [], trails = new WeakMap(), texts = [], bolts = [];
  let flashRed = -9, flashWhite = -9, wonAt = -9, lastGame = null;

  const snap = (v) => Math.round(v * dpr) / dpr;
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
    if (k !== key || back.cv !== builtOn) { key = k; builtOn = back.cv; build(); }
  }

  function build() {
    const u = L.u;
    // the background and the field's frame
    const g = bgc.ctx;
    g.setTransform(bgc.dpr, 0, 0, bgc.dpr, 0, 0);
    const base = g.createLinearGradient(0, 0, 0, L.h);
    base.addColorStop(0, '#2a1f66'); base.addColorStop(0.55, '#1a1648'); base.addColorStop(1, '#0d0f2c');
    g.fillStyle = base; g.fillRect(0, 0, L.w, L.h);
    const blob = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2); };
    blob(L.w * 0.1, L.h * 0.12, Math.max(L.w, L.h) * 0.55, 'rgba(255,80,170,.16)');
    blob(L.w * 0.95, L.h * 0.7, Math.max(L.w, L.h) * 0.6, 'rgba(40,190,255,.12)');
    blob(L.w * 0.5, L.h * 1.05, L.w * 0.7, 'rgba(120,90,255,.14)');
    const fx = L.fx, fy = L.fy, fw = W * u;
    // the field: a darker glass, open at the bottom
    const fg = g.createLinearGradient(0, fy, 0, L.h);
    fg.addColorStop(0, 'rgba(6,4,24,.62)'); fg.addColorStop(1, 'rgba(6,4,24,.3)');
    g.fillStyle = fg; g.fillRect(fx, fy, fw, L.h - fy);
    // the rails: left, right and the top
    const rail = Math.max(4, u * 0.2);
    const metal = (x0, y0, x1, y1) => { const m = g.createLinearGradient(x0, y0, x1, y1); m.addColorStop(0, '#9fb0ff'); m.addColorStop(0.35, '#f4f6ff'); m.addColorStop(0.6, '#7b86d8'); m.addColorStop(1, '#3d3f8f'); return m; };
    g.shadowColor = 'rgba(120,160,255,.45)'; g.shadowBlur = u * 0.25;
    g.fillStyle = metal(fx - rail, 0, fx, 0); rr(g, fx - rail, fy - rail, rail, L.h - fy + rail * 2, rail / 2); g.fill();
    g.fillStyle = metal(fx + fw + rail, 0, fx + fw, 0); rr(g, fx + fw, fy - rail, rail, L.h - fy + rail * 2, rail / 2); g.fill();
    g.fillStyle = metal(0, fy - rail, 0, fy); rr(g, fx - rail, fy - rail, fw + rail * 2, rail, rail / 2); g.fill();
    g.shadowBlur = 0;
    // a faint line where the paddle lives
    g.fillStyle = 'rgba(140,170,255,.07)'; g.fillRect(fx, fy + (PY + PH) * u, fw, 2);
    // sprites
    const R = 0.2 * u;
    ballSprite = sphere(R, ['#ffffff', '#d9efff', '#4fa8f0'], 'rgba(140,210,255,.45)');
    fireSprite = sphere(R, ['#fffbe0', '#ffc21f', '#f0480f'], 'rgba(255,120,30,.6)');
    glowSprite = (() => { const s = off(u * 2, u * 2); const rg = s.ctx.createRadialGradient(u, u, 0, u, u, u); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.25, 'rgba(255,255,255,.5)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); s.ctx.fillStyle = rg; s.ctx.fillRect(0, 0, u * 2, u * 2); return s; })();
    dropSprites = {};
    for (const k in BONUS) dropSprites[k] = pill(k);
    layerDirty = true;
  }

  function sphere(R, cols, glow) {
    const P = R * 2.3, s = off(P * 2, P * 2), g = s.ctx;
    const halo = g.createRadialGradient(P, P, R * 0.5, P, P, P);
    halo.addColorStop(0, glow); halo.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = halo; g.fillRect(0, 0, P * 2, P * 2);
    const body = g.createRadialGradient(P - R * 0.35, P - R * 0.4, R * 0.1, P, P, R);
    body.addColorStop(0, cols[0]); body.addColorStop(0.45, cols[1]); body.addColorStop(1, cols[2]);
    g.fillStyle = body; g.beginPath(); g.arc(P, P, R, 0, Math.PI * 2); g.fill();
    return { ...s, half: P };
  }

  function pill(kind) {
    const u = L.u, w = DROP_W * u, h = DROP_H * u, pad = u * 0.5, s = off(w + pad * 2, h + pad * 2), g = s.ctx, col = BONUS[kind].color;
    g.translate(pad, pad);
    g.shadowColor = col; g.shadowBlur = u * 0.22;
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, shade(col, 0.45)); gr.addColorStop(0.5, col); gr.addColorStop(1, shade(col, -0.35));
    rr(g, 0, 0, w, h, h / 2); g.fillStyle = gr; g.fill();
    g.shadowBlur = 0;
    g.lineWidth = Math.max(1, u * 0.05); g.strokeStyle = 'rgba(255,255,255,.85)'; g.stroke();
    g.fillStyle = 'rgba(255,255,255,.35)'; rr(g, h * 0.3, h * 0.1, w - h * 0.6, h * 0.3, h * 0.15); g.fill();
    g.save(); g.translate(w / 2, h / 2);
    bonusIcon(g, kind, h * 0.72, kind === 'zap' ? '#5a3a00' : '#fff');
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
    g.fillStyle = 'rgba(0,0,10,.4)';
    for (const b of game.bricks) if (b.hp > 0) { rr(g, L.fx + b.x * u + u * 0.04, L.fy + b.y * u + u * 0.09, u * 0.92, BH * u * 0.86, u * 0.1); g.fill(); }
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
          sparks(e.x, e.y, '#ffb347', 22, 1.8); flashWhite = time;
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

  function clear() { parts.length = 0; texts.length = 0; bolts.length = 0; flashRed = flashWhite = wonAt = -9; layerDirty = true; }
  const busy = (time) => parts.length > 0 || texts.length > 0 || bolts.length > 0 || time - flashRed < 0.6 || time - flashWhite < 0.3;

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
    ctx.drawImage(layer.cv, Math.round(box.x * c.dpr), Math.round(box.y * c.dpr));
    ctx.setTransform(c.dpr, 0, 0, c.dpr, 0, 0);

    // bricks just hit flash and swell; gifts shine; bombs glow
    for (const b of game.bricks) {
      if (b.hp <= 0) continue;
      const since = game.t - b.hitAt;
      if (since < 0.16) {
        const k = 1 - since / 0.16;
        ctx.globalAlpha = 0.75 * k; ctx.fillStyle = '#fff';
        const grow = u * 0.06 * k;
        rr(ctx, X(b.x) + u * 0.04 - grow, Y(b.y) + u * 0.035 - grow, u * 0.92 + grow * 2, BH * u * 0.86 + grow * 2, u * 0.13); ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (b.kind === 'gift') {
        const ph = ((time * 0.6 + b.c * 0.13 + b.r * 0.07) % 1.6) - 0.3;
        if (ph >= 0 && ph <= 1) {
          ctx.save(); rr(ctx, X(b.x) + u * 0.04, Y(b.y) + u * 0.035, u * 0.92, BH * u * 0.86, u * 0.13); ctx.clip();
          const sx = X(b.x) + ph * u * 1.4 - u * 0.2;
          ctx.fillStyle = 'rgba(255,255,255,.7)';
          ctx.beginPath(); ctx.moveTo(sx, Y(b.y)); ctx.lineTo(sx + u * 0.14, Y(b.y)); ctx.lineTo(sx - u * 0.06, Y(b.y + BH)); ctx.lineTo(sx - u * 0.2, Y(b.y + BH)); ctx.fill();
          ctx.restore();
        }
      } else if (b.kind === 'bomb') {
        const k = 0.5 + 0.5 * Math.sin(time * 6 + b.c);
        ctx.globalAlpha = 0.5 + 0.5 * k;
        ctx.drawImage(glowSprite.cv, X(b.x + 0.74) - u * 0.25, Y(b.y + 0.1) - u * 0.25, u * 0.5, u * 0.5);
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

    // the shield
    if (game.fx.shield > 0) {
      const left = game.fx.shield, blink = left < 2.5 && Math.sin(time * 18) < 0;
      if (!blink) {
        const y = Y(SHIELD_Y);
        ctx.save();
        ctx.shadowColor = '#5fd8ff'; ctx.shadowBlur = u * 0.6;
        ctx.fillStyle = `rgba(110,220,255,${0.75 + 0.2 * Math.sin(time * 5)})`;
        rr(ctx, X(0.05), y, W * u - u * 0.1, u * 0.16, u * 0.08); ctx.fill();
        ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.fillRect(X(0.2), y + u * 0.04, W * u - u * 0.4, Math.max(1, u * 0.04));
        ctx.restore();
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
      for (let j = 0; j < tr.n; j++) {
        const at = (tr.head - tr.n + j + TRAIL) % TRAIL, k = (j + 1) / (tr.n + 1);
        ctx.globalAlpha = k * k * (fire ? 0.45 : 0.22);
        ctx.fillStyle = fire ? (j % 2 ? '#ffb347' : '#ff5a1f') : '#bfe4ff';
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

  function drawPaddle(ctx, game, time, X, Y) {
    const u = L.u, p = game.paddle, x = X(p.x - p.w / 2), y = Y(PY), w = p.w * u, h = PH * u;
    // a soft light under it
    ctx.globalAlpha = 0.25; ctx.drawImage(glowSprite.cv, X(p.x) - w * 0.6, y - h * 0.5, w * 1.2, h * 2); ctx.globalAlpha = 1;
    // laser cannons on its ends
    if (game.fx.laser > 0) {
      ctx.fillStyle = '#c92f45';
      for (const s of [-1, 1]) { const cx = X(p.x + s * (p.w / 2 - 0.25)); rr(ctx, cx - u * 0.09, y - u * 0.28, u * 0.18, u * 0.4, u * 0.06); ctx.fill(); }
      ctx.fillStyle = '#ffd1d8';
      for (const s of [-1, 1]) { const cx = X(p.x + s * (p.w / 2 - 0.25)); ctx.fillRect(cx - u * 0.04, y - u * 0.26, u * 0.08, u * 0.08); }
    }
    const body = ctx.createLinearGradient(0, y, 0, y + h);
    body.addColorStop(0, '#e6f6ff'); body.addColorStop(0.35, '#6ec1ff'); body.addColorStop(1, '#2753c9');
    rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = body; ctx.fill();
    // the caps
    const cap = Math.min(u * 0.55, w * 0.22);
    const cg = ctx.createLinearGradient(0, y, 0, y + h);
    cg.addColorStop(0, '#ffe3f0'); cg.addColorStop(0.4, '#ff6fb4'); cg.addColorStop(1, '#b8287a');
    ctx.save(); rr(ctx, x, y, w, h, h / 2); ctx.clip();
    ctx.fillStyle = cg; ctx.fillRect(x, y, cap, h); ctx.fillRect(x + w - cap, y, cap, h);
    ctx.fillStyle = 'rgba(255,255,255,.55)'; rr(ctx, x + h * 0.3, y + h * 0.12, w - h * 0.6, h * 0.28, h * 0.14); ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(20,30,90,.6)'; rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, h / 2); ctx.stroke();
  }

  // the bonuses that last: an icon each, with the time left as a ring, along the top of the field
  function drawEffects(ctx, game, time, X, Y) {
    const u = L.u, on = [];
    for (const k in TIMES) if (game.fx[k] > 0) on.push(k);
    if (!on.length) return;
    const r = u * 0.42, gap = u * 1.05, y = Y(0.9);
    let x = X(W / 2) - (on.length - 1) * gap / 2;
    for (const k of on) {
      const left = game.fx[k], frac = clamp01(left / TIMES[k]), col = BONUS[k].color;
      const blink = left < 2.5 && Math.sin(time * 16) < 0;
      ctx.globalAlpha = blink ? 0.45 : 1;
      ctx.fillStyle = shade(col, -0.25); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = shade(col, 0.5); ctx.lineWidth = u * 0.1; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, frac)); ctx.stroke();
      ctx.save(); ctx.translate(x, y); bonusIcon(ctx, k, r * 1.05, k === 'zap' ? '#5a3a00' : '#fff'); ctx.restore();
      ctx.globalAlpha = 1;
      x += gap;
    }
  }

  // the page's x in field units
  const worldX = (px) => (px - L.fx) / L.u;
  return { L, layout, draw, onEvents, clear, busy, worldX, get wonAt() { return wonAt; } };
}
