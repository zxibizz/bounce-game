# Bounce (bounce-game)

Break the pictures with a bouncing ball: no ads, works offline.

A brick breaker for the family. A paddle along the bottom sends a ball up into a picture made of bricks (a heart, a
fish, a rocket… 30 levels); the level is passed when every brick that can break is gone. The paddle follows the
finger's sideways movement from wherever the finger is put down; a tap (or a moment's wait) sends the ball. Three lives
a level; stars for the level: 3 with no ball lost, 2 with one, 1 otherwise; the next level opens when one is passed.

Bricks: plain; two-hit (a raised panel, cracks first); steel (never breaks); a bomb (breaks its eight neighbours, in a
chain); a gift (always drops a bonus). A tenth of the other bricks also hide one. Every bonus is good — the game is
for a small child too:

| Bonus | What it does |
|---|---|
| three balls | every ball (up to four) splits into three, at most 30 |
| wider | the paddle 1.5 times wider, 16 s |
| fireball | balls go through bricks, two-hit ones included, 9 s |
| lasers | the paddle fires from both ends, 10 s |
| slower | balls at two thirds of their speed, 11 s |
| shield | a bar along the bottom sends balls back, 16 s |
| lightning | breaks seven bricks at once |
| a life | +1, at most 6 |

A bonus taken again while it lasts adds its time; the ones that last show along the top with the time left.

## Layout

- `public/` — the game, served as it is (no build step):
  - `core.js` — the rules, with no browser: the field, the ball in fixed steps, bricks, bonuses, lives, stars;
    `levels.js` — the pictures; `bot.js` — a player for the tests, the menu's demo and `?bot` (`?seed=N` fixes a run);
  - `view.js` — the layout and the drawing (cached background and brick layers, sprites, sparks);
    `sounds.js` — recorded knocks (`sfx/`, CC0, see `CREDITS.md`) and the kit's notes; `client.js` — screens and input;
  - `hubnav.js` — the phone's "back" inside the games hub; `lang.js` and `lang/<code>.js` — the game's words in 13 languages;
  - `version.js`, `sw.js` — the version and the offline cache (`tools/release.mjs` writes both);
  - `kit/` — the shell from [game-kit](https://github.com/zxibizz/game-kit): screen and canvas, sound, saving,
    updates, languages, settings. **Not edited here**: change it in game-kit and run `tools/kit-sync.mjs`.
- `server/` — Node 22 without dependencies: static files and `/healthz`.
- `test/` — `node --test test/*.test.js`: `core.test.js` (the rules, every level passed by the bot), `kit.test.js`
  comes from game-kit.
- `e2e/play.py` — the game in Chromium (`pwpy e2e/play.py`), screenshots in `~/tmp/e2e/bounce/`.
- `tools/icons.py` — draws the icons with the game's own bricks.

## Develop

```sh
npm start                      # http://localhost:8080
node --test test/*.test.js
node tools/release.mjs --assets   # after adding or removing a file in public/
```

## Release

Every change in `public/` needs a new version, or devices stay on the old one:

```sh
node tools/release.mjs X.Y.Z   # version.js, sw.js, package.json and the offline file list
git commit -am "release: X.Y.Z" && git tag vX.Y.Z && git push origin main vX.Y.Z
```

The tag builds `ghcr.io/zxibizz/bounce-game:X.Y.Z` (GitHub Actions, after the tests).

## game-kit

`kit.lock.json` records the version of game-kit and the hashes of its files. To move to another version:

```sh
node tools/kit-sync.mjs ../game-kit --ref vX.Y.Z
node --test test/*.test.js && node tools/release.mjs <next version>
```
