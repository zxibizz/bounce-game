// The rules, with no browser: the field, the bricks of a level, the balls, the paddle, the bonuses that fall out of
// bricks, lives and the end of a level. Fixed steps of 1/240 s: a ball moves less than a third of its radius in one,
// so it never jumps through a brick.
//
// Units: a brick is 1 wide and BH tall; the field is W × H, y down. The paddle's top is at PY; a ball below H is lost.
// Every bonus is good (no shrinking or speeding ones: the game is for a small child too). A bonus taken again while
// it lasts adds its time.
import { LEVELS } from './levels.js';

export const W = 13, H = 20, BH = 0.6, TOPY = 2, ROWS = 14;
export const PY = 17.6, PH = 0.42, BALL_R = 0.2;
export const PADDLE_W = 2.6, WIDE_W = 3.9;
export const DT = 1 / 240;
export const MAX_ANGLE = 60 * Math.PI / 180;
export const AUTO_SERVE = 2.5;   // seconds on the paddle before the ball goes by itself
export const START_LIVES = 3, MAX_LIVES = 6, MAX_BALLS = 30;
export const DROP_SPEED = 3.4, DROP_W = 1.15, DROP_H = 0.52;
export const SHIELD_Y = H - 0.55;
export const SHOT_SPEED = 24, SHOT_EVERY = 0.32;
export const LIGHTNING = 7;      // bricks one lightning breaks
// Bonuses come at an even pace, not hidden in bricks (the owner, 2026-12-08: "either dull, or suddenly a pile of
// bonuses that ends fast"). A charge fills with every broken brick and with play time; full, and DROP_GAP after the
// last one, the next broken brick drops a bonus. After DROP_IDLE without one, a brick at the bottom of the picture lets
// one go by itself. Never more than DROP_AIR in the air; gift bricks always drop theirs. Near the end of a level
// (the last tenth of the bricks) it all goes twice as fast and favours the bonuses that finish a level.
export const DROP_NEED = 6, DROP_PER_SEC = 0.3, DROP_GAP = 3.5, DROP_IDLE = 11, DROP_AIR = 2;
export const COMBO = 5;          // every fifth brick without the paddle in between: a "×5" and a push to the charge
// A piece cut off its picture falls and shatters at the bottom (cut the duck's neck — its head falls): every part of a
// picture's island but the biggest. Falling pieces pass through balls and the paddle; they count as broken.
export const GRAVITY = 26;
// A guest — a little bird — flies across under the picture now and then; a ball or a laser that hits it gets two bonuses.
export const GUEST_R = 0.45, GUEST_FIRST = 12, GUEST_EVERY = 22;
// how long a bonus lasts, s
export const TIMES = { wide: 16, fire: 12, laser: 12, slow: 12, shield: 16 };
export const KINDS = ['multi', 'wide', 'fire', 'laser', 'slow', 'shield', 'zap', 'life'];
const WEIGHTS = { multi: 20, wide: 18, fire: 10, laser: 12, slow: 9, shield: 12, zap: 11, life: 4 };

// the colours of the pictures: a letter in levels.js; the same letter capitalised is a brick that takes two hits
export const PALETTE = {
  r: '#ff4b5c', o: '#ff9638', y: '#ffd23f', l: '#a5e04a', g: '#35c86b', t: '#22c3b5', c: '#55c8ff', b: '#3f7bff',
  v: '#8f5cff', p: '#ff6fb4', w: '#f6f2ea', n: '#a8673b', k: '#39324f', e: '#a3a9bf', s: '#ffc59e', m: '#c8327a',
};

// a small seeded random (the same level and seed play the same)
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// a level's bricks from its picture: '.' nothing, a letter — a colour, a capital — two hits, '#' — steel (does not
// break), '*' — a bomb (breaks its neighbours), '+' — a gift (always drops a bonus)
export function parse(rows) {
  const out = [];
  const top = Math.max(0, Math.floor((ROWS - rows.length) / 3));   // short pictures stand a little lower
  rows.forEach((line, r) => {
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === '.') continue;
      const b = { c, r: r + top, x: c, y: TOPY + (r + top) * BH, hp: 1, max: 1, kind: 'plain', color: '', hitAt: -9 };
      if (ch === '#') { b.kind = 'steel'; b.hp = b.max = Infinity; b.color = '#9aa3b8'; }
      else if (ch === '*') { b.kind = 'bomb'; b.color = '#e2433f'; }
      else if (ch === '+') { b.kind = 'gift'; b.color = '#ffc93c'; }
      else {
        const low = ch.toLowerCase();
        if (!PALETTE[low]) throw new Error(`level: unknown brick "${ch}"`);
        b.color = PALETTE[low];
        if (ch !== low) { b.kind = 'tough'; b.hp = b.max = 2; }
      }
      out.push(b);
    }
  });
  return out;
}

export const speedOf = (level) => 7.4 + 0.11 * Math.min(level, 26);

export class Game {
  constructor(level = 0, seed = 1, { lives = START_LIVES, endless = false } = {}) {
    this.level = level; this.seed = seed >>> 0; this.rand = rng(seed ^ (level * 7919));
    this.endless = endless;   // the bot's tests and the menu's demo: no life is ever lost for good
    this.bricks = parse(LEVELS[level % LEVELS.length].rows);
    this.grid = new Array(W * (ROWS + 2)).fill(null);
    for (const b of this.bricks) this.grid[b.r * W + b.c] = b;
    // the islands of the picture as it starts (a part never falls off a picture it was never joined to)
    let isle = 0;
    for (const b of this.bricks) if (b.isle === undefined) { isle++; for (const k of this.part(b, () => true)) k.isle = isle; }
    this.left = this.bricks.filter((b) => b.kind !== 'steel').length;
    this.total = this.left;
    this.balls = []; this.drops = []; this.shots = []; this.booms = []; this.falls = []; this.cut = false; this.fallId = 0;
    this.guest = null; this.guestT = GUEST_FIRST + this.rand() * 6;
    this.paddle = { x: W / 2, w: PADDLE_W };
    this.fx = { wide: 0, fire: 0, laser: 0, slow: 0, shield: 0 };
    this.lives = lives; this.lost = 0;
    this.state = 'serve';   // serve (the ball on the paddle), play, won, failed
    this.t = 0; this.serveT = 0; this.ramp = 0; this.shotT = 0; this.acc = 0; this.quiet = 0;
    this.charge = DROP_NEED / 2; this.dropT = 0; this.lastKind = ''; this.combo = 0;
    this.events = [];
    this.serve();
  }

  // the next bonus: what helps now, and not the same one twice
  pick() {
    const w = { ...WEIGHTS }, end = this.ending;
    if (this.balls.length >= 4) w.multi = 0;
    if (this.lives >= MAX_LIVES) w.life = 0; else if (this.lives === 1 && !this.endless) w.life *= 4;
    for (const k in this.fx) if (this.fx[k] > 4) w[k] *= 0.3;
    if (end) { w.zap *= 3; w.laser *= 2; w.fire *= 1.5; w.multi *= 1.5; w.slow = 0; w.wide *= 0.5; w.shield *= 0.5; }
    if (this.lastKind) w[this.lastKind] *= 0.15;
    let sum = 0;
    for (const k of KINDS) sum += w[k];
    let x = this.rand() * sum, kind = 'wide';
    for (const k of KINDS) { x -= w[k]; if (x < 0) { kind = k; break; } }
    this.lastKind = kind;
    return kind;
  }
  // the last tenth of a level (at least 4 bricks)
  get ending() { return this.left <= Math.max(4, Math.ceil(this.total * 0.1)); }
  // a bonus falls from a brick
  release(k, kind = this.pick()) {
    this.drops.push({ x: k.x + 0.5, y: k.y + BH / 2, kind, t: 0 });
    this.dropT = 0;
  }
  // the even pace of bonuses: k — a brick just broken, or none (time only)
  pace(k) {
    if (this.drops.length >= DROP_AIR) return;
    if (k && this.charge >= DROP_NEED && this.dropT >= DROP_GAP) { this.charge -= DROP_NEED; this.release(k); return; }
    if (!k && this.dropT >= DROP_IDLE * (this.ending ? 0.6 : 1)) {
      // the lowest brick of a random column still standing: it shines and lets a bonus go
      const live = this.bricks.filter((b) => b.hp > 0 && b.kind !== 'steel');
      if (!live.length) return;
      const pick = live[Math.floor(this.rand() * live.length)];
      let low = pick;
      for (const b of live) if (b.c === pick.c && b.r > low.r) low = b;
      this.charge = Math.max(0, this.charge - DROP_NEED / 2);
      this.release(low);
      this.events.push({ type: 'release', x: low.x + 0.5, y: low.y + BH / 2 });
    }
  }

  get speed() { return (speedOf(this.level) + this.ramp) * (this.fx.slow > 0 ? 0.68 : 1); }
  get over() { return this.state === 'won' || this.state === 'failed'; }
  // 3 stars without a lost ball, 2 with one, 1 otherwise
  get stars() { return this.lost === 0 ? 3 : this.lost === 1 ? 2 : 1; }

  serve() {
    this.state = 'serve'; this.serveT = 0; this.ramp = 0; this.combo = 0;
    this.balls = [{ x: this.paddle.x, y: PY - BALL_R, dx: 0, dy: -1, r: BALL_R, off: 0.35 }];
  }
  launch() {
    if (this.state !== 'serve') return false;
    const b = this.balls[0];
    const a = (this.rand() < 0.5 ? -1 : 1) * (0.2 + this.rand() * 0.25);
    b.dx = Math.sin(a); b.dy = -Math.cos(a);
    this.state = 'play';
    this.events.push({ type: 'launch' });
    return true;
  }
  // the paddle goes where the player puts it, kept inside the walls
  setPaddle(x) { this.paddle.x = clamp(x, this.paddle.w / 2, W - this.paddle.w / 2); }

  advance(dt) {
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= DT) { this.acc -= DT; this.step(); }
  }

  step() {
    if (this.over) { this.guest = null; if (this.falls.length) this.stepFalls(); return; }   // (pieces in the air still land)
    this.t += DT;
    const p = this.paddle;
    // the paddle grows and shrinks over a fifth of a second
    const want = this.fx.wide > 0 ? WIDE_W : PADDLE_W;
    if (p.w !== want) { p.w += clamp(want - p.w, -DT * 7, DT * 7); this.setPaddle(p.x); }
    for (const k in this.fx) if (this.fx[k] > 0) { this.fx[k] = Math.max(0, this.fx[k] - DT); if (this.fx[k] === 0) this.events.push({ type: 'off', kind: k }); }
    if (this.state === 'serve') {
      const b = this.balls[0];
      b.x = clamp(p.x + b.off, BALL_R, W - BALL_R); b.y = PY - BALL_R;
      this.serveT += DT;
      if (this.serveT >= AUTO_SERVE) this.launch();
    } else {
      this.ramp = Math.min(this.ramp + DT * 0.05, speedOf(this.level) * 0.3);
      this.quiet += DT;
      this.dropT += DT; this.charge += DROP_PER_SEC * DT * (this.ending ? 2 : 1);
      this.pace(null);
      const s = this.speed * DT;
      for (let i = this.balls.length - 1; i >= 0; i--) {
        const b = this.balls[i];
        this.moveBall(b, s);
        if (b.y - b.r > H) {
          this.balls.splice(i, 1);
          this.events.push({ type: 'fall', x: b.x });
        }
      }
      if (this.balls.length === 0) this.ballLost();
    }
    this.stepShots();
    this.stepDrops();
    this.stepBooms();
    if (this.cut) this.checkCut();
    this.stepFalls();
    this.stepGuest();
    if (this.left === 0 && !this.booms.length && !this.over) {   // (a last bomb still goes off)
      this.state = 'won';
      this.events.push({ type: 'won', stars: this.stars });
    }
  }

  ballLost() {
    this.shots.length = 0;   // (bonuses on their way keep falling: a life just above the paddle is still caught)
    for (const k in this.fx) this.fx[k] = 0;
    if (!this.endless) { this.lost++; this.lives--; }
    if (this.lives <= 0) { this.state = 'failed'; this.events.push({ type: 'failed' }); return; }
    this.events.push({ type: 'lost', lives: this.lives });
    this.serve();
  }

  moveBall(b, s) {
    b.x += b.dx * s; b.y += b.dy * s;
    // the walls: left, right, top
    let wall = false;
    if (b.x < b.r) { b.x = b.r; b.dx = Math.abs(b.dx); wall = true; }
    else if (b.x > W - b.r) { b.x = W - b.r; b.dx = -Math.abs(b.dx); wall = true; }
    if (b.y < b.r) { b.y = b.r; b.dy = Math.abs(b.dy); wall = true; }
    if (wall) {
      // a ball that has broken nothing for a long while gets a small turn at a wall or the paddle, so it never loops for ever
      if (this.quiet > 10) { this.turn(b, (this.rand() - 0.5) * 0.35); this.quiet = 6; }
      this.events.push({ type: 'wall', x: b.x, y: b.y });
    }
    // the paddle: the further from its middle, the steeper the ball goes away
    const p = this.paddle;
    if (b.dy > 0 && b.y + b.r >= PY && b.y - b.r <= PY + PH && Math.abs(b.x - p.x) <= p.w / 2 + b.r * 0.9) {
      const k = clamp((b.x - p.x) / (p.w / 2 + b.r * 0.5), -1, 1);
      const a = k * MAX_ANGLE;
      b.dx = Math.sin(a); b.dy = -Math.cos(a); b.y = PY - b.r;
      this.combo = 0;
      if (this.quiet > 10) { this.turn(b, (this.rand() - 0.5) * 0.35); this.quiet = 6; }   // a paddle-and-steel loop
      this.events.push({ type: 'paddle', x: b.x, k });
    }
    // the shield along the bottom
    if (this.fx.shield > 0 && b.dy > 0 && b.y + b.r >= SHIELD_Y) {
      b.y = SHIELD_Y - b.r; b.dy = -Math.abs(b.dy);
      if (Math.abs(b.dy) < 0.45) this.turn(b, 0);
      this.events.push({ type: 'shield', x: b.x });
    }
    this.hitBricks(b);
  }

  // keeps a ball from going too flat (it would take for ever to come back); a = an extra turn, radians
  turn(b, a) {
    let ang = Math.atan2(b.dx, -b.dy) + a;   // 0 = straight up
    const up = Math.cos(ang) >= 0;
    let off = up ? ang : (ang > 0 ? Math.PI - ang : -Math.PI - ang);   // the angle from the vertical
    off = clamp(off, -1.2, 1.2);
    b.dx = Math.sin(off); b.dy = up ? -Math.cos(off) : Math.cos(off);
  }

  hitBricks(b) {
    const c0 = Math.max(0, Math.floor(b.x - b.r)), c1 = Math.min(W - 1, Math.floor(b.x + b.r));
    const r0 = Math.max(0, Math.floor((b.y - b.r - TOPY) / BH)), r1 = Math.min(ROWS + 1, Math.floor((b.y + b.r - TOPY) / BH));
    if (r1 < 0 || r0 > ROWS + 1) return;
    let nx = 0, ny = 0, push = 0, hits = 0;
    const fire = this.fx.fire > 0;
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const k = this.grid[r * W + c];
      if (!k) continue;
      const cx = clamp(b.x, k.x, k.x + 1), cy = clamp(b.y, k.y, k.y + BH);
      const ddx = b.x - cx, ddy = b.y - cy, d2 = ddx * ddx + ddy * ddy;
      if (d2 >= b.r * b.r) continue;
      const d = Math.sqrt(d2);
      let ux, uy;
      if (d > 1e-6) { ux = ddx / d; uy = ddy / d; } else { ux = -b.dx; uy = -b.dy; }
      if (fire && k.kind !== 'steel') { this.damage(k, Infinity, b); continue; }
      if (ux * b.dx + uy * b.dy >= 0) continue;   // moving away already
      nx += ux; ny += uy; push = Math.max(push, b.r - d); hits++;
      this.damage(k, 1, b);
    }
    if (!hits) return;
    const n = Math.hypot(nx, ny);
    if (n < 1e-9) { b.dx = -b.dx; b.dy = -b.dy; return; }
    nx /= n; ny /= n;
    const dot = b.dx * nx + b.dy * ny;
    if (dot < 0) { b.dx -= 2 * dot * nx; b.dy -= 2 * dot * ny; }
    b.x += nx * push; b.y += ny * push;
    if (Math.abs(b.dy) < 0.3) this.turn(b, 0);
  }

  // a hit: steel only rings, the rest lose hp and break at zero
  damage(k, n, by = null) {
    if (k.hp <= 0) return;
    k.hitAt = this.t;
    if (k.kind === 'steel') { this.events.push({ type: 'steel', x: k.x + 0.5, y: k.y + BH / 2 }); return; }
    k.hp -= n;
    this.quiet = 0;
    if (k.hp > 0) { this.events.push({ type: 'crack', x: k.x + 0.5, y: k.y + BH / 2, color: k.color }); return; }
    this.grid[k.r * W + k.c] = null;
    this.left--;
    this.cut = true;
    this.events.push({ type: 'break', x: k.x + 0.5, y: k.y + BH / 2, color: k.color, kind: k.kind, fire: !!(by && this.fx.fire > 0) });
    this.charge += this.ending ? 2 : 1;
    if (by) {   // a run of bricks by the balls, not lasers or bombs
      this.combo++;
      if (this.combo % COMBO === 0) { this.charge += 2; this.events.push({ type: 'combo', n: this.combo, x: k.x + 0.5, y: k.y + BH / 2 }); }
    }
    if (this.left > 0) {   // (the last brick drops nothing: the level is won)
      if (k.kind === 'gift') { this.charge = Math.max(0, this.charge - DROP_NEED / 2); this.release(k); } else this.pace(k);
    }
    if (k.kind === 'bomb') this.booms.push({ c: k.c, r: k.r, at: this.t + 0.12 });
  }

  // the bricks still standing joined to b (side by side or one above the other) that pass ok
  part(b, ok) {
    const seen = new Set([b]), list = [b];
    for (let i = 0; i < list.length; i++) {
      const k = list[i];
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const c = k.c + dc, r = k.r + dr;
        if (c < 0 || c >= W || r < 0 || r > ROWS + 1) continue;
        const n = this.grid[r * W + c];
        if (n && n.hp > 0 && !seen.has(n) && ok(n)) { seen.add(n); list.push(n); }
      }
    }
    return list;
  }
  // after a break: of each island, all the parts but the biggest fall
  checkCut() {
    this.cut = false;
    const done = new Set(), parts = new Map();
    for (const b of this.bricks) {
      if (b.hp <= 0 || done.has(b)) continue;
      const p = this.part(b, (n) => n.isle === b.isle);
      for (const k of p) done.add(k);
      if (!parts.has(b.isle)) parts.set(b.isle, []);
      parts.get(b.isle).push(p);
    }
    for (const list of parts.values()) {
      if (list.length < 2) continue;
      list.sort((a, b) => b.length - a.length);
      for (const p of list.slice(1)) this.fall(p);
    }
  }
  fall(p) {
    let cx = 0, cy = 0, bottom = 0;
    for (const b of p) {
      this.grid[b.r * W + b.c] = null; b.fellHp = b.hp; b.hp = 0;
      if (b.kind !== 'steel') this.left--;
      cx += b.x + 0.5; cy += b.y + BH / 2; bottom = Math.max(bottom, b.y + BH);
    }
    const f = { id: ++this.fallId, bricks: p, cx: cx / p.length, cy: cy / p.length, bottom, y: 0, vy: -2, rot: 0, vr: (this.rand() - 0.5) * 1.6 };
    this.falls.push(f);
    this.events.push({ type: 'cut', id: f.id, n: p.length, x: f.cx, y: f.cy });
  }
  stepFalls() {
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const f = this.falls[i];
      f.vy += GRAVITY * DT; f.y += f.vy * DT; f.rot += f.vr * DT;
      if (f.bottom + f.y < PY + 0.4) continue;
      this.falls.splice(i, 1);
      const x = f.cx, y = PY;
      const real = f.bricks.filter((b) => b.kind !== 'steel');
      this.charge += real.length;
      this.events.push({ type: 'crash', id: f.id, x, y, n: f.bricks.length, dy: f.y, bricks: f.bricks });
      if (this.left === 0 || this.over) continue;
      const gifts = real.filter((b) => b.kind === 'gift');
      gifts.forEach((g, j) => this.release({ x: x - 0.5 + (j - (gifts.length - 1) / 2) * 1.2, y: y - 1.5 }));
      if (!gifts.length) this.pace({ x: x - 0.5, y: y - 1.5 });
    }
  }

  // the guest: comes after a while, flies across on a wave, leaves at the other side
  stepGuest() {
    if (this.state !== 'play') return;
    const g = this.guest;
    if (!g) {
      this.guestT -= DT;
      if (this.guestT <= 0 && this.left > 3) {
        let low = TOPY;
        for (const b of this.bricks) if (b.hp > 0) low = Math.max(low, b.y + BH);
        const y0 = clamp(low + 1.6 + this.rand() * Math.max(0, PY - 4 - low - 1.6), low + 1, PY - 2.5);
        const dir = this.rand() < 0.5 ? 1 : -1;
        this.guest = { x: dir > 0 ? -0.8 : W + 0.8, y: y0, y0, vx: dir * (1.7 + this.rand() * 0.6), t: 0 };
        this.events.push({ type: 'guest', x: this.guest.x, y: y0 });
      }
      return;
    }
    g.t += DT; g.x += g.vx * DT; g.y = g.y0 + Math.sin(g.t * 2.4) * 0.6;
    if (g.x < -1 || g.x > W + 1) { this.guest = null; this.guestT = GUEST_EVERY + this.rand() * 10; return; }
    for (const b of this.balls) {
      const dx = b.x - g.x, dy = b.y - g.y, d = Math.hypot(dx, dy);
      if (d >= b.r + GUEST_R) continue;
      const nx = d > 1e-6 ? dx / d : 0, ny = d > 1e-6 ? dy / d : -1, dot = b.dx * nx + b.dy * ny;
      if (dot < 0) { b.dx -= 2 * dot * nx; b.dy -= 2 * dot * ny; this.turn(b, 0); }
      return this.guestHit();
    }
    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i];
      if (Math.abs(s.x - g.x) < GUEST_R && s.y > g.y - GUEST_R && s.y < g.y + GUEST_R + 0.5) { this.shots.splice(i, 1); return this.guestHit(); }
    }
  }
  guestHit() {
    const g = this.guest;
    this.guest = null; this.guestT = GUEST_EVERY + this.rand() * 10;
    this.events.push({ type: 'guestHit', x: g.x, y: g.y });
    const x = clamp(g.x, 1.3, W - 1.3);   // (both inside the walls)
    for (const dx of [-0.7, 0.7]) this.release({ x: x - 0.5 + dx, y: g.y - BH / 2 });
  }

  stepBooms() {
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const e = this.booms[i];
      if (this.t < e.at) continue;
      this.booms.splice(i, 1);
      this.events.push({ type: 'boom', x: e.c + 0.5, y: TOPY + e.r * BH + BH / 2 });
      for (let r = e.r - 1; r <= e.r + 1; r++) for (let c = e.c - 1; c <= e.c + 1; c++) {
        if (c < 0 || c >= W || r < 0 || r > ROWS + 1) continue;
        const k = this.grid[r * W + c];
        if (k && k.kind !== 'steel') this.damage(k, Infinity);
      }
    }
  }

  stepShots() {
    if (this.fx.laser > 0 && this.state === 'play') {
      this.shotT -= DT;
      if (this.shotT <= 0) {
        this.shotT = SHOT_EVERY;
        const p = this.paddle, e = p.w / 2 - 0.25;
        this.shots.push({ x: p.x - e, y: PY - 0.1 }, { x: p.x + e, y: PY - 0.1 });
        this.events.push({ type: 'shot' });
      }
    }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.y -= SHOT_SPEED * DT;
      const r = Math.floor((s.y - TOPY) / BH), c = Math.floor(s.x);
      const k = r >= 0 && r <= ROWS + 1 && c >= 0 && c < W ? this.grid[r * W + c] : null;
      if (k) { this.damage(k, 1); this.shots.splice(i, 1); }
      else if (s.y < 0) this.shots.splice(i, 1);
    }
  }

  stepDrops() {
    const p = this.paddle;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.y += DROP_SPEED * DT; d.t += DT;
      if (d.y + DROP_H / 2 >= PY && d.y - DROP_H / 2 <= PY + PH && Math.abs(d.x - p.x) <= p.w / 2 + DROP_W / 2) {
        this.drops.splice(i, 1);
        this.take(d.kind, d.x);
      } else if (d.y - DROP_H > H) this.drops.splice(i, 1);
    }
  }

  // a bonus caught by the paddle
  take(kind, x = this.paddle.x) {
    if (kind in TIMES) this.fx[kind] += TIMES[kind];
    if (kind === 'multi') {
      const src = this.state === 'serve' ? [] : this.balls.slice(0, 4);
      if (this.state === 'serve') this.launch();
      for (const b of src.length ? src : this.balls.slice(0, 1)) {
        for (const a of [-0.45, 0.45]) {
          if (this.balls.length >= MAX_BALLS) break;
          const nb = { ...b };
          this.balls.push(nb);
          this.turn(nb, a);
        }
      }
    } else if (kind === 'zap') {
      const live = this.bricks.filter((k) => k.hp > 0 && k.kind !== 'steel');
      const hit = [];
      for (let i = 0; i < LIGHTNING && live.length; i++) {
        const k = live.splice(Math.floor(this.rand() * live.length), 1)[0];
        hit.push({ x: k.x + 0.5, y: k.y + BH / 2 });
        this.damage(k, Infinity);
      }
      this.events.push({ type: 'zap', hits: hit });
    } else if (kind === 'life') this.lives = Math.min(MAX_LIVES, this.lives + 1);
    this.events.push({ type: 'take', kind, x });
  }
}
