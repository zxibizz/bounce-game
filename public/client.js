// The page: screens and input; the rules are in core.js, the drawing in view.js. The shell (window, canvas, sound,
// saving, updates, languages, settings) comes from kit/.
//
// The paddle follows the finger's sideways movement from wherever the finger is put down (a little faster than the
// finger), so the finger never has to cover the field; a mouse moves it directly; arrows too. A tap sends the ball
// from the paddle (it also goes by itself after a moment). A level is short: leaving the page pauses it, and the
// stars of every level are saved.
import { IN_HUB } from './lang.js';   // first: it puts the words into the page
import { initNav, toHub } from './hubnav.js';
import { VERSION } from './version.js';
import { t } from './kit/i18n.js';
import { initShell, makeCanvas, loop, Quality, view as win } from './kit/shell.js';
import { initAudio } from './kit/audio.js';
import { load, save, loadSettings } from './kit/store.js';
import { initUpdate, home as updateHome } from './kit/update.js';
import { addIcons } from './kit/icons.js';
import { $, on, sheet, langSheet, settingsSheet, anySheetOpen, closeTopSheet, versionLabel } from './kit/ui.js';
import { perfStrip } from './kit/perf.js';
import { Game, W, parse } from './core.js';
import { LEVELS } from './levels.js';
import { botMove } from './bot.js';
import { createView, paintThumb } from './view.js';
import { sfx } from './sounds.js';

addIcons({
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  heartbreak: 'M7.5 3C4.42 3 2 5.42 2 8.5c0 3.78 3.4 6.86 8.55 11.54l.7.64 1.2-4.18-2.7-2.5 2.6-3.5-1.9-2.7L12 5.1A6 6 0 0 0 7.5 3zm9 0c-1.4 0-2.73.55-3.75 1.42l1.55 2.62-2.6 3.46 2.8 2.6-1.25 5.95C18.6 14.9 22 11.98 22 8.5 22 5.42 19.58 3 16.5 3z',
});
const SET_KEY = 'bounce.settings', SAVE_KEY = 'bounce.save';
const settings = loadSettings(SET_KEY, { vol: 0.6, music: 0.4, haptic: true });
// stars: the best of every level (0 — not passed); at: the level the play button starts
const progress = { stars: [], at: 0, ...load(SAVE_KEY, 1, {}) };
const saveSettings = () => save(SET_KEY, settings);
const saveProgress = () => save(SAVE_KEY, progress);
initAudio(settings);
const query = new URLSearchParams(location.search);
const WON_CARD = 1.6, FAILED_CARD = 1.1;   // seconds from the end to the card
const GAIN = 1.2;                         // the paddle moves this much faster than the finger
const KEY_SPEED = 15;                     // units a second with the arrows
const bot = query.has('bot');
const starsOf = (i) => progress.stars[i] || 0;
const unlocked = (i) => i === 0 || starsOf(i - 1) > 0 || starsOf(i) > 0;
const totalStars = () => progress.stars.reduce((a, b) => a + (b || 0), 0);
const newSeed = () => (query.has('seed') ? Number(query.get('seed')) : Math.floor(Math.random() * 4294967296)) >>> 0;
if (query.has('level')) progress.at = Math.max(0, Math.min(LEVELS.length - 1, Number(query.get('level')) - 1));

// ---------- the game ----------
// home; play; pause; won and failed: the end, the card is coming or shown
let mode = 'home', game = null, demo = null, time = 0, endAt = 0, keys = 0;
let drag = null;   // { id, x0, p0, t0, moved }

// ---------- screen ----------
let c = null, back = null, fresh = true;   // back: the background's canvas, under the game's; fresh: a new canvas, drawn once even when nothing moves
const view = createView(), L = view.L;
// Full density on phones (an iPhone is 3×): at the kit's default of 2× the bricks' edges came out soft next to the
// page's own text (the owner, 2026-12-08: "the picture is blurry"; Fruit had the same at 2.5×). Up to 4 Mpx — an
// iPhone Pro Max upright at 3× is 3.6; the frame is two copies of cached layers plus small sprites. A phone too slow
// for that steps the resolution down for the rest of the visit (Quality, kit/shell.js).
const quality = new Quality();
function resize() {
  const density = { maxDpr: 3, maxPx: 4e6, quality: quality.value };
  c = makeCanvas(document.body, c, density);
  back = makeCanvas(document.body, back, { ...density, id: 'back' });   // (the first time it goes first in the page: under)
  view.layout(c, win, back);
  fresh = true;
}
initShell({ resize });
const perf = perfStrip();

function hud() {
  const lv = String(game.level + 1), li = String(game.lives);
  if ($('hudLevel').textContent !== lv) $('hudLevel').textContent = lv;
  if ($('hudLives').textContent !== li) $('hudLives').textContent = li;
}
const word = (kind) => t('bonus.' + kind);
function events(g, sound) {
  view.onEvents(g, g.events, time, word);
  if (sound) for (const e of g.events) {
    switch (e.type) {
      case 'break': sfx.brick(e.kind); break;
      case 'crack': sfx.crack(); break;
      case 'steel': sfx.steel(); break;
      case 'boom': sfx.boom(); break;
      case 'paddle': sfx.paddle(e.k); break;
      case 'wall': case 'shield': sfx.wall(); break;
      case 'launch': sfx.launch(); break;
      case 'shot': sfx.shot(); break;
      case 'zap': sfx.zap(); break;
      case 'take': sfx.take(e.kind); break;
      case 'combo': sfx.combo(e.n); break;
      case 'release': sfx.release(); break;
      case 'cut': sfx.cut(e.n); break;
      case 'crash': sfx.crash(e.n); break;
      case 'guest': sfx.guest(); break;
      case 'guestHit': sfx.guestHit(); break;
      case 'lost': sfx.lost(); break;
      case 'failed': mode = 'failed'; endAt = time; drag = null; sfx.failed(); break;
      case 'won': mode = 'won'; endAt = time; drag = null; sfx.won(); finish(); break;
    }
  }
  g.events.length = 0;
}
// the menu's demo: the bot plays the level the play button starts, round and round
function demoGame() {
  if (!demo || demo.over || demo.level !== progress.at) demo = new Game(progress.at, 5 + Math.floor(time), { endless: true });
  return demo;
}

loop((dt, now) => {
  const t0 = performance.now();
  time += dt;
  if (mode === 'play' || mode === 'won' || mode === 'failed') {
    if (mode === 'play') {
      if (bot) game.setPaddle(botMove(game, 16 * dt));
      else if (keys) game.setPaddle(game.paddle.x + keys * KEY_SPEED * dt);
      if (bot && game.state === 'serve' && game.serveT > 0.6) game.launch();
    }
    game.advance(dt);
    events(game, true);
    hud();
    if (mode === 'won' && time - endAt > WON_CARD && $('won').hidden) showWon();
    if (mode === 'failed' && time - endAt > FAILED_CARD && $('failed').hidden) showFailed();
  } else if (mode === 'home') {
    const d = demoGame();
    d.setPaddle(botMove(d, 14 * dt));
    if (d.state === 'serve' && d.serveT > 0.8) d.launch();
    d.advance(dt);
    events(d, false);
  }
  if (mode === 'pause' && !view.busy(time) && !perf && !fresh) return;   // nothing moves
  const g = mode === 'home' ? demo : game;
  if (!g) return;
  fresh = false;
  view.draw(c, g, { time, hint: mode === 'play' && game.level === 0 && totalStars() === 0, dim: mode === 'home' ? 0.42 : 0 });
  if (perf) perf.draw(c.ctx, c.W, c.H, c.dpr, `v${VERSION} ${c.dpr.toFixed(2)}x`);   // (the density: Quality may have lowered it)
  const work = performance.now() - t0;
  if (perf) perf.frame(now, work);
  if (mode === 'play' && quality.watch(now - (loop.prev ?? now), work)) resize();
  loop.prev = now;
});

// ---------- input ----------
document.addEventListener('pointerdown', (e) => {
  if (mode !== 'play' || drag || e.target !== c.cv || (e.pointerType === 'mouse' && e.button !== 0)) return;
  drag = { id: e.pointerId, x0: e.clientX, p0: game.paddle.x, t0: performance.now(), moved: 0 };
});
document.addEventListener('pointermove', (e) => {
  if (mode !== 'play') return;
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x0;
    drag.moved = Math.max(drag.moved, Math.abs(dx));
    if (e.pointerType === 'mouse') game.setPaddle(view.worldX(e.clientX));
    else game.setPaddle(drag.p0 + dx / L.u * GAIN);
  } else if (!drag && e.pointerType === 'mouse' && e.target === c.cv) game.setPaddle(view.worldX(e.clientX));
});
function up(e) {
  if (!drag || drag.id !== e.pointerId) return;
  const tap = drag.moved < 10 && performance.now() - drag.t0 < 400;
  drag = null;
  if (mode === 'play' && tap) game.launch();
}
document.addEventListener('pointerup', up);
document.addEventListener('pointercancel', (e) => { if (drag && drag.id === e.pointerId) drag = null; });
const LEFT = new Set(['ArrowLeft', 'KeyA']), RIGHT = new Set(['ArrowRight', 'KeyD']);
let held = new Set();
function keySum() { keys = 0; for (const k of held) keys += LEFT.has(k) ? -1 : RIGHT.has(k) ? 1 : 0; keys = Math.sign(keys); }
document.addEventListener('keyup', (e) => { held.delete(e.code); keySum(); });
addEventListener('blur', () => { held.clear(); keySum(); });
document.addEventListener('keydown', (e) => {
  if (anySheetOpen()) return;
  if (LEFT.has(e.code) || RIGHT.has(e.code)) { held.add(e.code); keySum(); return; }
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { if (mode === 'play') pause(); else if (mode === 'pause') resume(); }
  else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowUp') {
    if (document.activeElement?.tagName === 'BUTTON') return;   // the button takes it
    if (mode === 'play') game.launch();
    else if (mode === 'home') startLevel(progress.at);
    else if (mode === 'pause') resume();
    else if (mode === 'won' && !$('won').hidden) next();
    else if (mode === 'failed' && !$('failed').hidden) startLevel(game.level);
  }
});

// ---------- screens ----------
const screens = ['home', 'pause', 'won', 'failed'];
function show(id) { for (const s of screens) $(s).hidden = s !== id; $('hud').hidden = id === 'home'; }
function showHome() {
  mode = 'home'; drag = null;
  show('home');
  $('starsN').textContent = String(totalStars());
  view.clear();
  updateHome();
}
function startLevel(i) {
  levels.close();
  mode = 'play'; drag = null;
  game = new Game(i, newSeed());
  progress.at = i; saveProgress();
  view.clear();
  hud();
  show(null);
}
// a level passed: its stars are kept (the best), the next one opens
function finish() {
  const i = game.level, s = game.stars;
  if (s > starsOf(i)) { while (progress.stars.length <= i) progress.stars.push(0); progress.stars[i] = s; }
  // the play button: the first level not passed yet (a replay of an early level does not send it back)
  const open = LEVELS.findIndex((_, k) => starsOf(k) === 0);
  progress.at = open < 0 ? Math.min(LEVELS.length - 1, i + 1) : open;
  saveProgress();
}
function showWon() {
  $('wonLevel').textContent = String(game.level + 1);
  const st = $('wonStars').children;
  for (let k = 0; k < 3; k++) st[k].classList.toggle('on', k < game.stars);
  for (let k = 0; k < game.stars; k++) setTimeout(() => { if (!$('won').hidden) sfx.star(k); }, 250 * k + 120);
  show('won');
}
function showFailed() { $('failedLevel').textContent = String(game.level + 1); show('failed'); }
function next() { startLevel(game.level + 1 < LEVELS.length ? game.level + 1 : 0); }
function pause() {
  if (mode !== 'play') return;
  mode = 'pause'; drag = null; show('pause');
}
function resume() { mode = 'play'; show(null); }

// ---------- the levels sheet: every picture, its stars, locks ----------
const levels = (() => {
  const s = sheet('levels', { label: t('a11y.levels'), cls: 'levels-sheet' });
  const grid = document.createElement('div');
  grid.className = 'levels';
  const done = document.createElement('button');
  done.className = 'ob'; done.setAttribute('aria-label', t('kit.done'));
  done.innerHTML = '<svg aria-hidden="true"><use href="#i-done"/></svg>';
  done.addEventListener('click', () => s.close());
  s.card.append(grid, done);
  const buttons = LEVELS.map((lv, i) => {
    const b = document.createElement('button');
    b.dataset.i = String(i);
    b.setAttribute('aria-label', `${t('a11y.level')} ${i + 1}`);
    const cv = document.createElement('canvas');
    b.append(cv);
    b.insertAdjacentHTML('beforeend', `<span class="n num">${i + 1}</span><span class="st"></span><span class="lk" hidden><svg aria-hidden="true"><use href="#i-lock"/></svg></span>`);
    grid.append(b);
    return { b, cv, painted: false };
  });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (!b || b.disabled) return;
    sfx.tap();
    startLevel(Number(b.dataset.i));
  });
  const star = (on) => `<svg class="${on ? 'on' : ''}" aria-hidden="true"><use href="#i-star"/></svg>`;
  return {
    open() {
      const cur = mode === 'home' ? progress.at : game ? game.level : progress.at;
      buttons.forEach((o, i) => {
        if (!o.painted) { paintThumb(o.cv, parse(LEVELS[i].rows), 52, 40, Math.min(2, devicePixelRatio || 1)); o.painted = true; }
        const open = unlocked(i), n = starsOf(i);
        o.b.disabled = !open;
        o.b.classList.toggle('cur', i === cur);
        o.b.querySelector('.lk').hidden = open;
        o.b.querySelector('.st').innerHTML = star(n > 0) + star(n > 1) + star(n > 2);
      });
      s.show();
      buttons[cur]?.b.scrollIntoView({ block: 'nearest' });
    },
    close: () => s.close(),
  };
})();

on('btnPlay', () => startLevel(unlocked(progress.at) ? progress.at : 0));
on('btnLevels', () => levels.open());
on('btnPause', pause);
on('btnResume', resume);
on('btnHome', showHome);
on('btnAgain', () => startLevel(game.level));
on('btnNext', next);
on('btnWonHome', showHome);
on('btnWonAgain', () => startLevel(game.level));
on('btnWonLevels', () => levels.open());
on('btnRetry', () => startLevel(game.level));
on('btnFailedHome', showHome);
on('btnFailedLevels', () => levels.open());
const langs = langSheet({ beforeReload: () => saveProgress() });
const sets = settingsSheet(settings, { save: saveSettings, preview: sfx.tap });
on('btnLang', () => langs.open());
$('btnHub').hidden = !IN_HUB;   // a button back to the hub when opened inside it
$('btnHub').addEventListener('click', (e) => { e.preventDefault(); toHub(); });
// the phone's "back": in a level — the pause, on the home screen — out to the hub (hubnav.js)
// (an open sheet — levels, settings, language — is closed first, on the home screen too)
initNav({ inside: () => mode !== 'home' || anySheetOpen(), back: () => { if (!closeTopSheet()) pause(); } });
on('btnSet', () => sets.open());
on('btnPauseSet', () => sets.open());
// leaving the page pauses the level
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play' && !bot) pause(); });
addEventListener('pagehide', () => saveProgress());
initUpdate({ button: $('btnUpdate'), idle: () => mode === 'home' && !anySheetOpen() });
versionLabel($('home'), VERSION);
document.title = t('app.name');
showHome();
window.__bounce = { get mode() { return mode; }, get game() { return game; }, progress, L, view, W, startLevel };   // for the browser checks
