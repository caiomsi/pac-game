# CLAUDE.md

This file provides guidance to Claude Code when working in this repository.

## What this is

Pac-Game — a faithful Pac-Man clone: canvas rendering, vanilla JS, real ghost AI.
**Not a marketing site** — a side-project game, and the only project in `../` with a
test suite.

## Structure

`index.html`, `style.css`, `script.js` at root (same flat layout as `Caiomsi-Main`).
`test/engine-smoke.js` and `test/maze-check.js` are zero-dependency Node tests.
`.nojekyll` disables Jekyll processing on GitHub Pages (needed for files/paths
starting with `_` or similar Jekyll-reserved patterns).

## Testing & CI

Run tests with plain `node`, e.g. `node test/engine-smoke.js` and
`node test/maze-check.js` — no test runner/framework installed. `.github/workflows/ci.yml`
runs these on push/PR. Unlike the marketing sites in this workspace, changes here
should pass these tests before pushing.

## Design

`--accent: #ffd900` (Pac-Man yellow) drives the palette; see `style.css` tokens.

No custom domain configured yet (`caiomsi.github.io/pac-game`).
