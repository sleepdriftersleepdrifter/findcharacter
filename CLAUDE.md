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
5. If auto-merge can't be enabled, or the PR doesn't merge, tell the user why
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

- `index.html`, `game.js`: the game (not written yet).
- `assets/`: art and audio. `assets/music.m4a` is the background loop. There
  is no face art yet; faces are drawn in code as placeholders.
- `PLAN.md`: design and build steps.

## Checking changes

Load the page in headless Chromium with Playwright (pre-installed; don't run
`playwright install`). Check there are no console errors and take a
screenshot. For performance work, profile with CPU throttling as described in
`PLAN.md` section 11.
