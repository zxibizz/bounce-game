// A player for the tests and for ?bot in the browser (and the menu's demo): it puts the paddle under the ball that
// comes down first, a little to one side so the ball goes towards the bricks left, and catches bonuses when no ball
// is near.
import { W, PY } from './core.js';

// where a ball will cross the paddle's line, folding the walls in
function landing(g, b) {
  if (b.dy <= 0) return null;
  const t = (PY - b.r - b.y) / b.dy;   // in lengths of the path
  if (t < 0) return null;
  let x = b.x + b.dx * t;
  const lo = b.r, span = W - 2 * b.r;
  x = ((x - lo) % (2 * span) + 2 * span) % (2 * span);
  if (x > span) x = 2 * span - x;
  return { x: x + lo, t };
}

// the paddle's x for this moment; speed — how far the paddle may go in one call (Infinity: at once)
export function botMove(g, speed = Infinity) {
  const p = g.paddle;
  let best = null;
  for (const b of g.balls) {
    const l = landing(g, b);
    if (l && (!best || l.t < best.t)) best = l;
  }
  let want = p.x;
  if (best && best.t < 9) {
    // aim: the side of the paddle that sends the ball towards the middle of the bricks left
    let sx = 0, n = 0;
    for (const k of g.bricks) if (k.hp > 0 && k.kind !== 'steel') { sx += k.x + 0.5; n++; }
    const goal = n ? sx / n : W / 2;
    const k = Math.max(-0.7, Math.min(0.7, (goal - best.x) / 6));
    want = best.x - k * p.w / 2 * 0.9;
  } else if (g.drops.length) {
    let d = g.drops[0];
    for (const e of g.drops) if (e.y > d.y) d = e;
    want = d.x;
  } else if (g.state === 'serve') want = W / 2 + Math.sin(g.t * 1.3) * 2;
  const dx = Math.max(-speed, Math.min(speed, want - p.x));
  return p.x + dx;
}
