# CLAUDE.md

## Project

"Find the Character": a single-page browser game. 200 regular faces and 1
special face bounce around a full-screen canvas; the special one is always
drawn behind the others. `PLAN.md` is the design document. Read it before
making changes, and update it when a decision changes.

## Submitting code

`main` is protected: direct pushes are blocked and every change goes through a
pull request. For any change, code or docs:

1. Start a branch from the latest `origin/main`.
2. Commit there and push the branch.
3. Open a pull request against `main`.
4. Enable auto-merge on it, squash method:
   `gh api -X PUT repos/sleepdriftersleepdrifter/findcharacter/pulls/<n>/ccr/auto_merge -f merge_method=squash`
   Enable it right after opening the PR, while the `smoke` CI check is still
   running. The branch rules require that check, so auto-merge waits for it
   and merges once it passes.
5. If the check fails, fix it on the same branch and push again. If
   auto-merge can't be enabled, or the PR doesn't merge, tell the user why
   instead of merging it another way.
6. After it merges, start the next piece of work from the new `main`.

Never push to `main`, force-push to it, or bypass the branch rules.

## Tech constraints

- Plain HTML, CSS and JavaScript. No framework, build step or dependencies.
  Opening `index.html` (or serving the folder statically) must be enough.
- Canvas 2D rendering. The game has to run smoothly on cheap hardware, so
  follow the performance rules in `PLAN.md` section 2. In short: pre-scaled
  sprites, integer coordinates, no per-frame allocations, devicePixelRatio
  capped at 2.
- Fixed-timestep simulation (60 ticks/s) separate from `requestAnimationFrame`
  rendering.

## Files

- `index.html`, `game.js`: the game (version 1: bouncing simulation).
- `assets/`: art and audio. `assets/music.m4a` is the background loop. `assets/special.png`
  is the special face; `assets/regular-1.png`, `regular-2.png` and
  `regular-3.png` are the three regular faces. Code-drawn placeholder faces
  are only a fallback if an image fails to load.
- `PLAN.md`: design and build steps.
- `README.md`: link to the live site.
- `tests/smoke.js`, `.github/workflows/test.yml`: the `smoke` CI check.

## Hosting

GitHub Pages serves `main` at
https://sleepdriftersleepdrifter.github.io/findcharacter/. Every merge to
`main` goes live, so keep `main` playable. Use paths relative to
`index.html` (the site lives under `/findcharacter/`).

## Checking changes

Run `node tests/smoke.js` before pushing; CI runs the same test. For visual
changes, also load the page in headless Chromium with Playwright (pre-installed; don't run
`playwright install`). Check there are no console errors and take a
screenshot. For performance work, profile with CPU throttling as described in
`PLAN.md` section 11.
