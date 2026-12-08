"""The game in Chromium: pwpy e2e/play.py [game-kit checkout]

- the home screen with the bot's demo behind it; play starts the first level with the ball on the paddle;
- a finger moves the paddle by its sideways movement from wherever it is put down, a tap sends the ball;
- a bonus caught shows on the field; the levels sheet shows every picture, the locked ones locked;
- the bot (?bot) passes a level with no errors: the card with the stars, the next level opens;
- the field fits phones upright and on their side, a tablet and a desktop.
The shell itself (offline, update, iPhone window, languages) is checked by game-kit's e2e/shell.py.
Screenshots: ~/tmp/e2e/bounce/.
"""
import pathlib
import sys

KIT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2] / 'game-kit')
sys.path.insert(0, str(KIT / 'e2e'))
from common import Check, serve, shots, watch_errors  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

GAME = pathlib.Path(__file__).resolve().parents[1]
OUT = shots(GAME)
AT = '''([x, y]) => { const L = __bounce.L; return [L.fx + x * L.u, L.fy + y * L.u]; }'''


def main():
    c = Check('bounce: play')
    with sync_playwright() as p, serve(GAME) as base:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True)
        page = ctx.new_page()
        errors = watch_errors(page)
        page.goto(base + '/?lang=ru')
        page.wait_for_selector('#home:not([hidden])')
        page.wait_for_timeout(1500)
        page.screenshot(path=str(OUT / 'home.png'))
        page.click('#btnPlay')
        page.wait_for_function('__bounce.mode === "play"')
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / 'serve.png'))
        c.ok(page.evaluate('__bounce.game.level') == 0 and page.evaluate('__bounce.game.state') == 'serve', 'play: level 1, the ball on the paddle')
        bad = page.evaluate('''async () => { const ctx = new AudioContext(), bad = [];
          for (const id of ['glass1', 'glass2', 'glass3', 'glass4', 'crack', 'steel', 'paddle', 'wall', 'boom', 'take', 'zap', 'launch', 'shatter'])
            try { const b = await ctx.decodeAudioData(await (await fetch(`sfx/${id}.wav`)).arrayBuffer()); if (b.duration < 0.01) bad.push(id); } catch (e) { bad.push(id); }
          return bad; }''')
        c.ok(not bad, 'the recordings load and decode: ' + ', '.join(bad))

        cdp = ctx.new_cdp_session(page)
        touch = lambda kind, px, py: cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': [] if kind == 'touchEnd' else [{'x': px, 'y': py}]})
        u = page.evaluate('__bounce.L.u')
        x0 = page.evaluate('__bounce.game.paddle.x')
        px, py = page.evaluate(AT, [3, 19])
        touch('touchStart', px, py)
        for i in range(1, 6):
            touch('touchMove', px + i * u * 0.5, py)
        touch('touchEnd', 0, 0)
        page.wait_for_timeout(100)
        moved = page.evaluate('__bounce.game.paddle.x') - x0
        c.ok(abs(moved - 2.5 * 1.2) < 0.15, f'a finger moves the paddle by its movement ({moved:.2f})')
        c.ok(page.evaluate('__bounce.game.state') == 'serve', 'a drag does not send the ball')
        touch('touchStart', px, py)
        touch('touchEnd', 0, 0)
        page.wait_for_timeout(100)
        c.ok(page.evaluate('__bounce.game.state') == 'play', 'a tap sends the ball')
        page.wait_for_timeout(1200)
        page.evaluate("__bounce.game.take('multi'); __bounce.game.take('wide'); __bounce.game.take('fire'); __bounce.game.take('shield'); __bounce.game.take('laser')")
        page.evaluate("for (const k of ['life','zap','slow']) __bounce.game.drops.push({ x: 3 + Math.random() * 7, y: 12 + Math.random() * 3, kind: k, t: 0 })")
        page.wait_for_timeout(500)
        page.screenshot(path=str(OUT / 'bonuses.png'))
        c.ok(page.evaluate('__bounce.game.balls.length') >= 3, 'three balls')
        page.wait_for_timeout(3000)
        page.screenshot(path=str(OUT / 'later.png'))

        page.click('#btnPause')
        c.ok(not page.is_hidden('#pause'), 'the pause card')
        page.click('#btnHome')
        page.click('#btnLevels')
        page.wait_for_timeout(300)
        page.screenshot(path=str(OUT / 'levels.png'))
        c.ok(page.locator('.levels button[disabled]').count() == 29, 'the levels sheet: only the first is open')
        page.click('#levels .ob')

        # the bot passes level 1
        page.goto(base + '/?lang=ru&bot&seed=3')
        page.wait_for_selector('#home:not([hidden])')
        page.click('#btnPlay')
        page.wait_for_function('__bounce.mode === "won" || __bounce.mode === "failed"', timeout=300000)
        page.wait_for_selector('#won:not([hidden]), #failed:not([hidden])')
        page.wait_for_timeout(1200)
        page.screenshot(path=str(OUT / 'won.png'))
        c.ok(page.evaluate('__bounce.mode') == 'won', 'the bot passes level 1')
        c.ok(page.evaluate('__bounce.progress.stars[0]') >= 1 and page.evaluate('__bounce.progress.at') == 1, 'the stars are kept, the next level is next')
        page.click('#btnNext')
        c.ok(page.evaluate('__bounce.game.level') == 1, 'the next level')

        # sizes
        for name, w, h in [('phone-side', 844, 390), ('tablet', 820, 1180), ('desktop', 1440, 900), ('small', 360, 640)]:
            pg = b.new_page(viewport={'width': w, 'height': h})
            more = watch_errors(pg)
            pg.goto(base + '/?lang=ru')
            pg.wait_for_selector('#home:not([hidden])')
            pg.evaluate('__bounce.startLevel(12)')
            pg.wait_for_timeout(1500)
            L = pg.evaluate('__bounce.L')
            fits = L['fx'] >= 0 and L['fx'] + 13 * L['u'] <= w and L['fy'] + 18.2 * L['u'] <= h
            c.ok(fits, f'{name}: the field and the paddle fit')
            pg.screenshot(path=str(OUT / f'{name}.png'))
            errors.extend(more)
            pg.close()
        c.ok(not errors, 'no errors on the page: ' + '; '.join(errors[:3]))
        b.close()
    c.done()


main()
