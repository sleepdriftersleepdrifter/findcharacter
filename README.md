# Find the Character

**Play it here: https://sleepdriftersleepdrifter.github.io/findcharacter/**

A single-page browser game. 200 faces bounce around the screen, and one
special face hides among them, always drawn behind the others.

The current version is the bouncing simulation. Finding the special face comes
later. The faces are placeholders drawn in code until real art is added.

## Run it locally

Open `index.html` in a browser. There is no build step and nothing to install.

## Files

- `index.html`, `game.js`: the game
- `assets/music.m4a`: background music loop
- `tests/smoke.js`: smoke test run by CI on every pull request
- `PLAN.md`: design and build plan
- `CLAUDE.md`: notes and workflow for Claude Code

The site is served by GitHub Pages from the `main` branch, so every merged
pull request goes live automatically.
