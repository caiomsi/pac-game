# Pac-Game

A faithful **Pac-Man clone** built with plain HTML, CSS and vanilla JavaScript —
no framework, no build step. Canvas-rendered, tile-based maze with four ghosts
that use real chase / scatter / frightened behaviour.

**▶ Play:** https://caiomsi.github.io/pac-game/

## How to play

- **Move:** Arrow keys or `W A S D` (on mobile: on-screen d-pad or swipe)
- **Pause:** `P`
- Eat every pellet to clear the board. Avoid the ghosts — touching one costs a life.
- Grab a **power pellet** (the big glowing dots in the corners) to turn the ghosts
  blue and edible for a few seconds. Eating them in a chain scores 200 → 400 →
  800 → 1600.
- You start with 3 lives. High score is saved in your browser.

## The ghosts

Each ghost chases a different target tile, like the original arcade game:

| Ghost  | Colour | Behaviour |
|--------|--------|-----------|
| Blinky | red    | Targets Pac-Man directly. |
| Pinky  | pink   | Targets 4 tiles ahead of Pac-Man. |
| Inky   | cyan   | Uses Blinky's position to flank from the far side. |
| Clyde  | orange | Chases when far, retreats to his corner when close. |

They alternate between **scatter** (heading to their home corners) and **chase**
on a timer, reversing direction on every switch.

## Running locally

It's static — open `index.html` directly, or serve the folder:

```bash
python3 -m http.server
# then visit http://localhost:8000
```

## Tests

Zero-dependency Node checks, run automatically in CI on every push:

```bash
node test/maze-check.js     # verifies maze dimensions + that every pellet is reachable (winnable)
node test/engine-smoke.js   # drives the game loop headlessly for thousands of frames, checks for errors
```

## Tech

Plain `index.html` + `style.css` + `script.js`. The game logic lives in a single
IIFE in `script.js`: a fixed-timestep loop, grid-aligned movement (entities decide
direction only at tile centres), and per-ghost targeting strategies.
