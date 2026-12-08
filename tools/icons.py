"""Draws the game's icons with the game's own bricks (view.js): pwpy tools/icons.py [game-kit checkout]

A few bricks with one just broken, the ball and the paddle on the game's background, full bleed (the icons are
maskable: the picture keeps inside the middle 80 %, which every launcher shape keeps). Writes public/icons/*.png.
"""
import base64
import pathlib
import sys

KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import serve  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
JS = '''async ([size, inner]) => {
  const { paintBrick } = await import('./view.js');
  const { PALETTE } = await import('./core.js');
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const ctx = cv.getContext('2d');
  const bg = ctx.createLinearGradient(0, 0, 0, size);
  bg.addColorStop(0, '#3a2a86'); bg.addColorStop(1, '#141238');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size);
  const glow = (x, y, r, col) => { const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); };
  glow(size * 0.15, size * 0.1, size * 0.7, 'rgba(255,80,170,.35)');
  const u = (size * inner) / 2, X = (x) => size / 2 + x * u, Y = (y) => size / 2 + y * u;
  // three rows of bricks, one missing
  const rows = [['p', 'r', 'o'], ['y', null, 'l'], ['c', 'b', 'v']];
  const bw = 0.62, bh = 0.3, gap = 0.06;
  rows.forEach((row, r) => row.forEach((k, c) => {
    if (!k) return;
    ctx.save(); ctx.translate(X(-0.99 + c * (bw + gap)), Y(-0.95 + r * (bh + gap)));
    ctx.fillStyle = 'rgba(0,0,10,.35)'; ctx.fillRect(u * 0.03, u * 0.05, bw * u, bh * u);
    paintBrick(ctx, bw * u, bh * u, { kind: 'plain', color: PALETTE[k], hp: 1, max: 1 });
    ctx.restore();
  }));
  // shards where the brick was
  const sh = [[-0.14, -0.52, 0.4, 'y'], [0.13, -0.47, -0.6, 'l'], [0.02, -0.38, 0.9, 'p'], [-0.2, -0.36, -0.2, 'c']];
  for (const [x, y, a, k] of sh) { ctx.save(); ctx.translate(X(x), Y(y + 0.05)); ctx.rotate(a); ctx.fillStyle = PALETTE[k]; ctx.fillRect(-u * 0.06, -u * 0.04, u * 0.12, u * 0.08); ctx.restore(); }
  // the ball with its trail, going up into the gap
  for (let i = 5; i >= 1; i--) { ctx.globalAlpha = 0.34 - i * 0.055; ctx.fillStyle = '#bfe4ff'; ctx.beginPath(); ctx.arc(X(0.05 * i), Y(0.42 + 0.06 * i), u * (0.14 - i * 0.015), 0, Math.PI * 2); ctx.fill(); }
  ctx.globalAlpha = 1;
  const bx = X(0.0), by = Y(0.4), br = u * 0.15;
  glow(bx, by, br * 3, 'rgba(140,210,255,.8)');
  const bg2 = ctx.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br);
  bg2.addColorStop(0, '#fff'); bg2.addColorStop(0.45, '#e8f6ff'); bg2.addColorStop(1, '#7cc8ff');
  ctx.fillStyle = bg2; ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
  // the paddle
  const px = X(-0.55), py = Y(0.78), pw = 1.1 * u, ph = 0.2 * u;
  glow(X(0), py + ph / 2, pw * 0.7, 'rgba(120,200,255,.45)');
  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  const body = ctx.createLinearGradient(0, py, 0, py + ph);
  body.addColorStop(0, '#e6f6ff'); body.addColorStop(0.35, '#6ec1ff'); body.addColorStop(1, '#2753c9');
  rr(px, py, pw, ph, ph / 2); ctx.fillStyle = body; ctx.fill();
  ctx.save(); rr(px, py, pw, ph, ph / 2); ctx.clip();
  const cg = ctx.createLinearGradient(0, py, 0, py + ph);
  cg.addColorStop(0, '#ffe3f0'); cg.addColorStop(0.4, '#ff6fb4'); cg.addColorStop(1, '#b8287a');
  ctx.fillStyle = cg; ctx.fillRect(px, py, pw * 0.2, ph); ctx.fillRect(px + pw * 0.8, py, pw * 0.2, ph);
  ctx.fillStyle = 'rgba(255,255,255,.55)'; rr(px + ph * 0.3, py + ph * 0.12, pw - ph * 0.6, ph * 0.28, ph * 0.14); ctx.fill();
  ctx.restore();
  return cv.toDataURL('image/png');
}'''

with sync_playwright() as p, serve(GAME) as base:
    page = p.chromium.launch().new_page()
    page.goto(base + '/manifest.webmanifest')   # a page of the origin at its root, for the modules
    for name, size, inner in [('icon-512.png', 512, 0.7), ('icon-192.png', 192, 0.7), ('apple-touch-icon.png', 180, 0.8), ('favicon-64.png', 64, 0.96)]:
        url = page.evaluate(JS, [size, inner])
        (GAME / 'public/icons' / name).write_bytes(base64.b64decode(url.split(',', 1)[1]))
        print(name)
