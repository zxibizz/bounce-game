// The rules: the levels' pictures, the ball against walls, bricks and the paddle, the bonuses, lives, and the bot
// passing every level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game, W, H, PY, DT, ROWS, BALL_R, PADDLE_W, WIDE_W, KINDS, TIMES, MAX_BALLS, START_LIVES, MAX_LIVES, DROP_GAP, DROP_IDLE, DROP_AIR, COMBO, GUEST_R, parse } from '../public/core.js';
import { LEVELS } from '../public/levels.js';
import { botMove } from '../public/bot.js';

const run = (g, seconds, f = () => {}) => { for (let i = 0; i < seconds / DT && !g.over; i++) { f(g); g.step(); } };

test('levels: 13 wide, at most 14 tall, known bricks, every one has something to break and unique names', () => {
  const ids = new Set();
  for (const lv of LEVELS) {
    assert.ok(!ids.has(lv.id), lv.id); ids.add(lv.id);
    assert.ok(lv.rows.length <= ROWS, lv.id);
    for (const r of lv.rows) assert.equal(r.length, W, `${lv.id}: "${r}"`);
    const b = parse(lv.rows);
    assert.ok(b.filter((k) => k.kind !== 'steel').length > 20, lv.id);
  }
  assert.ok(LEVELS.length >= 30);
});

test('a ball stays inside the walls and bounces off the paddle upwards, steeper towards the paddle\'s ends', () => {
  const g = new Game(0, 1);
  g.launch();
  const b = g.balls[0];
  for (const [off, side] of [[0, 0], [1, 1], [-1, -1]]) {
    b.x = g.paddle.x + off; b.y = PY - BALL_R - 0.01; b.dx = 0; b.dy = 1;
    g.step();
    assert.ok(b.dy < 0);
    assert.equal(Math.sign(Math.round(b.dx * 10)), side);
  }
  for (let i = 0; i < 2000; i++) {
    g.step();
    for (const k of g.balls) assert.ok(k.x >= k.r - 1e-9 && k.x <= W - k.r + 1e-9 && k.y >= k.r - 1e-9);
  }
});

test('bricks: a plain one breaks at once, a two-hit one cracks first, steel never, a bomb takes its neighbours', () => {
  const g = new Game(0, 1);
  const [plain] = g.bricks;
  g.damage(plain, 1);
  assert.equal(plain.hp, 0); assert.equal(g.left, g.total - 1);
  const t = { ...parse(['T'])[0] }, s = parse(['#'])[0];
  g.damage(t, 1); assert.equal(t.hp, 1);
  g.damage(s, 5); assert.equal(s.hp, Infinity);
  const h = new Game(0, 1);
  h.bricks = parse(['ro*cg', '.e#y.']); h.grid.fill(null);
  for (const k of h.bricks) h.grid[k.r * W + k.c] = k;
  h.bricks.forEach((k, i) => { k.isle = i; });   // (each its own island: nothing falls here)
  h.left = 6;
  h.damage(h.bricks[2], 1);
  run(h, 0.3);
  const alive = h.bricks.filter((k) => k.hp > 0).map((k) => k.color || k.kind);
  assert.equal(h.bricks.filter((k) => k.hp > 0 && k.kind !== 'steel').length, 2);   // r and g are two away
  assert.ok(alive.length === 3);
});

test('a ball does not pass through a row of bricks', () => {
  const g = new Game(0, 1);
  g.launch();
  const b = g.balls[0];
  const top = Math.max(...g.bricks.map((k) => k.y)) + 0.5;
  b.x = 6.5; b.y = top + 3; b.dx = 0; b.dy = -1;
  const before = g.left;
  run(g, 1);
  assert.ok(g.left < before);
  assert.ok(b.dy > 0 || b.y > top);
});

test('bonuses: wider paddle, three balls, timed ones add up, a life, lightning breaks seven', () => {
  const g = new Game(1, 3);
  g.launch();
  g.take('wide'); run(g, 0.5);
  assert.ok(Math.abs(g.paddle.w - WIDE_W) < 1e-6);
  g.take('wide'); assert.ok(g.fx.wide > TIMES.wide);
  g.take('multi'); assert.equal(g.balls.length, 3);
  for (let i = 0; i < 20; i++) g.take('multi');
  assert.ok(g.balls.length <= MAX_BALLS);
  const lives = g.lives; g.take('life'); assert.equal(g.lives, lives + 1);
  const left = g.left; g.take('zap'); assert.equal(g.left, left - 7);
  for (const k of KINDS) assert.doesNotThrow(() => g.take(k));
  g.fx.wide = 0.01; run(g, 1);
  assert.ok(Math.abs(g.paddle.w - PADDLE_W) < 1e-6);
});

test('the paddle catches a falling bonus, a missed one is gone', () => {
  const g = new Game(0, 1);
  g.drops.push({ x: g.paddle.x, y: PY - 2, kind: 'slow', t: 0 }, { x: 0.5, y: PY - 2, kind: 'fire', t: 0 });
  g.setPaddle(W - 2);
  g.drops[0].x = W - 2;
  run(g, 2);
  assert.ok(g.fx.slow > 0); assert.equal(g.fx.fire, 0); assert.equal(g.drops.length, 0);
});

test('lives: a lost ball costs one and serves again, the last one ends the level; the ball goes by itself', () => {
  const g = new Game(0, 1);
  run(g, 3);
  assert.equal(g.state, 'play');
  for (let i = START_LIVES; i > 0; i--) {
    if (g.state === 'serve') g.launch();
    for (const b of g.balls) { b.x = 0.5; b.y = H - 0.5; b.dx = 0; b.dy = 1; }
    g.setPaddle(W - 1);
    run(g, 0.5, (x) => x.setPaddle(W - 1));
  }
  assert.equal(g.state, 'failed'); assert.equal(g.lives, 0); assert.equal(g.lost, START_LIVES);
});

test('stars: three without a lost ball, two with one, one otherwise', () => {
  const g = new Game(0, 1);
  assert.equal(g.stars, 3); g.lost = 1; assert.equal(g.stars, 2); g.lost = 2; assert.equal(g.stars, 1);
});

test('the bot passes every level with a paddle no faster than a finger, the same seed plays the same', () => {
  for (let i = 0; i < LEVELS.length; i++) {
    const g = new Game(i, 7, { endless: true });
    run(g, 900, (x) => x.setPaddle(botMove(x, 18 * DT)));
    assert.equal(g.state, 'won', `${LEVELS[i].id}: ${g.left} left`);
  }
  const a = new Game(4, 9), b = new Game(4, 9);
  run(a, 30, (x) => x.setPaddle(botMove(x, 18 * DT))); run(b, 30, (x) => x.setPaddle(botMove(x, 18 * DT)));
  assert.equal(a.left, b.left); assert.equal(a.balls[0]?.x, b.balls[0]?.x);
});

test('a bomb that is the last brick still goes off before the level is won', () => {
  const g = new Game(0, 1);
  g.bricks = parse(['*']); g.grid.fill(null);
  for (const k of g.bricks) g.grid[k.r * W + k.c] = k;
  g.left = 1;
  g.damage(g.bricks[0], 1);
  const seen = [];
  for (let i = 0; i < 0.3 / DT && !g.over; i++) { g.step(); for (const e of g.events) seen.push(e.type); g.events.length = 0; }
  assert.equal(g.state, 'won');
  assert.ok(seen.indexOf('boom') >= 0 && seen.indexOf('boom') < seen.indexOf('won'), seen.join());
});

test('bonuses come at an even pace: none for long, never a pile, at most two in the air', () => {
  for (const level of [0, 7, 19, 24]) {
    const g = new Game(level, 3, { endless: true });
    const spawned = [];
    let seen = 0, maxAir = 0;
    run(g, 400, (x) => {
      x.setPaddle(botMove(x, 18 * DT));
      maxAir = Math.max(maxAir, x.drops.length);
      for (const d of x.drops) if (!d.seen) { d.seen = ++seen; spawned.push(x.t); }
    });
    assert.ok(g.over, `level ${level + 1} not finished`);
    assert.ok(maxAir <= DROP_AIR + 1, `level ${level + 1}: ${maxAir} in the air`);   // (+1: a gift drops its own)
    assert.ok(spawned.length >= 4, `level ${level + 1}: ${spawned.length} bonuses`);
    const gaps = spawned.slice(1).map((t, i) => t - spawned[i]);
    assert.ok(Math.max(...gaps) < DROP_IDLE + 6, `level ${level + 1}: a gap of ${Math.max(...gaps).toFixed(1)} s`);
    let pile = 0;
    for (const t of spawned) pile = Math.max(pile, spawned.filter((u) => u >= t && u < t + DROP_GAP).length);
    assert.ok(pile <= 3, `level ${level + 1}: ${pile} within ${DROP_GAP} s`);
  }
});

test('the next bonus is one that helps now: no more balls when there are many, no life when they are full', () => {
  const g = new Game(0, 5);
  g.launch();
  while (g.balls.length < 4) g.balls.push({ ...g.balls[0] });
  g.lives = MAX_LIVES;
  const got = new Set();
  for (let i = 0; i < 300; i++) got.add(g.pick());
  assert.ok(!got.has('multi') && !got.has('life'));
  let same = 0, last = '';
  for (let i = 0; i < 300; i++) { const k = g.pick(); if (k === last) same++; last = k; }
  assert.ok(same < 30, `${same} repeats`);
});

test('a run of bricks without the paddle is a combo; the paddle starts it again', () => {
  const g = new Game(0, 1);
  g.launch();
  const b = g.balls[0], live = g.bricks.filter((k) => k.kind === 'plain');
  for (let i = 0; i < COMBO; i++) g.damage(live[i], Infinity, b);
  assert.deepEqual(g.events.filter((e) => e.type === 'combo').map((e) => e.n), [COMBO]);
  b.x = g.paddle.x; b.y = PY - BALL_R; b.dx = 0; b.dy = 1; g.step();
  assert.equal(g.combo, 0);
});

test('a piece cut off its picture falls, shatters at the bottom and counts as broken; separate islands stay', () => {
  const g = new Game(0, 1);
  // a bar of five with a brick on top of its end: break the joint, and the short end falls
  g.bricks = parse(['ooooo', '....o', '....o', '.....', 'yy...']); g.grid.fill(null);
  for (const k of g.bricks) g.grid[k.r * W + k.c] = k;
  let isle = 0;
  for (const b of g.bricks) if (b.isle === undefined) { isle++; for (const k of g.part(b, () => true)) k.isle = isle; }
  g.left = g.total = g.bricks.length; g.launch();
  const joint = g.bricks.find((k) => k.c === 4 && k.r === g.bricks[0].r);
  g.damage(joint, Infinity);
  g.step();
  const ev = [];
  assert.equal(g.falls.length, 1); assert.equal(g.falls[0].bricks.length, 2);
  assert.equal(g.left, 6);   // 9 - the joint - the two that fall; the yy island stays
  for (let i = 0; i < 2 / DT && g.falls.length; i++) { g.step(); ev.push(...g.events); g.events.length = 0; }
  assert.equal(g.falls.length, 0);
  assert.ok(ev.some((e) => e.type === 'crash' && e.n === 2));
  assert.equal(g.bricks.filter((k) => k.hp > 0).length, 6);
});

test('the guest comes, flies across, and a ball that hits it gets two bonuses', () => {
  const g = new Game(0, 2);
  g.launch();
  g.guestT = 0; g.step();
  assert.ok(g.guest);
  g.guest.x = W / 2;
  const b = g.balls[0];
  b.x = g.guest.x + g.guest.vx * DT; b.y = g.guest.y + GUEST_R; b.dx = 0; b.dy = -1;
  const before = g.drops.length;
  g.step();
  assert.equal(g.guest, null);
  assert.equal(g.drops.length, before + 2);
  assert.ok(g.events.some((e) => e.type === 'guestHit'));
});
