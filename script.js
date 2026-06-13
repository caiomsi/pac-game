/* ============================================================
   PAC-GAME — a faithful Pac-Man clone in vanilla JavaScript
   ------------------------------------------------------------
   Tile-based maze, fixed-timestep loop, 4 ghosts with real
   chase / scatter / frightened AI. No build step, no modules.
   ============================================================ */
(function () {
  'use strict';

  // ---- Constants -------------------------------------------------
  var TS = 16;                 // tile size in px
  var COLS = 28;
  var ROWS = 30;
  var SPEED_PAC = 2;           // px per logic tick (must divide TS)
  var SPEED_GHOST = 2;
  var SPEED_FRIGHT = 1;
  var SPEED_EYES = 4;
  var TICK_MS = 1000 / 60;     // fixed logic timestep

  var UP = { x: 0, y: -1 };
  var DOWN = { x: 0, y: 1 };
  var LEFT = { x: -1, y: 0 };
  var RIGHT = { x: 1, y: 0 };
  var NONE = { x: 0, y: 0 };
  // Classic tie-break order when distances tie: up, left, down, right.
  var GHOST_DIRS = [UP, LEFT, DOWN, RIGHT];

  // Maze legend: # wall · . pellet · o power pellet · - ghost door
  // (space) = empty walkable (tunnel / pen surroundings)
  var MAZE = [
    '############################',
    '#............##............#',
    '#.####.#####.##.#####.####.#',
    '#o####.#####.##.#####.####o#',
    '#.####.#####.##.#####.####.#',
    '#..........................#',
    '#.####.##.########.##.####.#',
    '#.####.##.########.##.####.#',
    '#......##....##....##......#',
    '######.##### ## #####.######',
    '     #.##### ## #####.#     ',
    '     #.##          ##.#     ',
    '     #.## ###--### ##.#     ',
    '######.## #      # ##.######',
    '      .   #      #   .      ',
    '######.## #      # ##.######',
    '     #.## ######## ##.#     ',
    '     #.##          ##.#     ',
    '     #.## ######## ##.#     ',
    '######.## ######## ##.######',
    '#............##............#',
    '#.####.#####.##.#####.####.#',
    '#o..##................##..o#',
    '###.##.##.########.##.##.###',
    '###.##.##.########.##.##.###',
    '#......##....##....##......#',
    '#.##########.##.##########.#',
    '#.##########.##.##########.#',
    '#..........................#',
    '############################'
  ];

  // ---- Canvas ----------------------------------------------------
  var canvas = document.getElementById('game');
  if (!canvas) { return; }
  var ctx = canvas.getContext('2d');

  // ---- DOM refs (all guarded) -----------------------------------
  var elScore = document.getElementById('score');
  var elHigh = document.getElementById('high-score');
  var elLives = document.getElementById('lives');
  var overlayStart = document.getElementById('overlay-start');
  var overlayEnd = document.getElementById('overlay-end');
  var overlayPause = document.getElementById('overlay-pause');
  var endTitle = document.getElementById('end-title');
  var endText = document.getElementById('end-text');
  var btnStart = document.getElementById('btn-start');
  var btnRestart = document.getElementById('btn-restart');
  var dpad = document.getElementById('dpad');

  // ---- Game state ------------------------------------------------
  var HS_KEY = 'pacgame.highscore';
  var grid;                 // mutable copy of MAZE (pellets get cleared)
  var pelletsLeft;
  var score, lives, highScore;
  var state;                // 'menu' | 'ready' | 'playing' | 'dying' | 'win' | 'gameover'
  var paused = false;
  var stateTimer = 0;       // ticks remaining in timed states
  var pac, ghosts;
  var frightTicks = 0;      // remaining frightened ticks (0 = not frightened)
  var eatChain = 0;         // consecutive ghosts eaten on one power pellet
  var modeIndex, modeTimer, globalMode; // scatter/chase scheduler
  var mouthPhase = 0;       // pac mouth animation
  var animClock = 0;        // generic animation counter

  // scatter(7) chase(20) ... then permanent chase, in ticks
  var MODE_SCHEDULE = [
    { mode: 'scatter', t: 7 * 60 },
    { mode: 'chase', t: 20 * 60 },
    { mode: 'scatter', t: 7 * 60 },
    { mode: 'chase', t: 20 * 60 },
    { mode: 'scatter', t: 5 * 60 },
    { mode: 'chase', t: 20 * 60 },
    { mode: 'scatter', t: 5 * 60 },
    { mode: 'chase', t: Infinity }
  ];

  highScore = parseInt(window.localStorage.getItem(HS_KEY), 10) || 0;
  score = 0;
  lives = 3;

  // ---- Maze helpers ---------------------------------------------
  function tileChar(c, r) {
    if (r < 0 || r >= ROWS) { return '#'; }
    c = ((c % COLS) + COLS) % COLS;     // horizontal wrap (tunnel)
    return grid[r].charAt(c);
  }

  // Is this tile solid for a normal mover? Door is solid for pac & out-ghosts.
  function isWall(c, r) {
    var ch = tileChar(c, r);
    return ch === '#' || ch === '-';
  }

  function centerOf(tileIndex) { return tileIndex * TS + TS / 2; }
  function tileOf(px) { return Math.round((px - TS / 2) / TS); }

  function atCenter(e) {
    return ((e.x - TS / 2) % TS === 0) && ((e.y - TS / 2) % TS === 0);
  }

  function wrapX(e) {
    var w = COLS * TS;
    if (e.x < 0) { e.x += w; }
    else if (e.x >= w) { e.x -= w; }
  }

  function opposite(d) { return { x: -d.x, y: -d.y }; }
  function sameDir(a, b) { return a.x === b.x && a.y === b.y; }

  // ---- Entity factory -------------------------------------------
  function makeEntity(col, row, dir) {
    return {
      x: centerOf(col),
      y: centerOf(row),
      dir: dir || NONE,
      nextDir: dir || NONE,
      startCol: col,
      startRow: row
    };
  }

  function resetActors() {
    pac = makeEntity(13, 22, LEFT);
    pac.dir = LEFT; pac.nextDir = LEFT;

    // Blinky starts just above the pen door (already "out").
    var blinky = makeEntity(13, 11, LEFT);
    blinky.name = 'blinky'; blinky.color = '#ff0000';
    blinky.mode = 'out'; blinky.scatter = { c: 25, r: 0 };
    blinky.release = 0;

    var pinky = makeEntity(13, 14, UP);
    pinky.name = 'pinky'; pinky.color = '#ffb8ff';
    pinky.mode = 'house'; pinky.scatter = { c: 2, r: 0 };
    pinky.release = 60;       // ~1s

    var inky = makeEntity(11, 14, UP);
    inky.name = 'inky'; inky.color = '#00ffff';
    inky.mode = 'house'; inky.scatter = { c: 25, r: 30 };
    inky.release = 5 * 60;

    var clyde = makeEntity(15, 14, UP);
    clyde.name = 'clyde'; clyde.color = '#ffb852';
    clyde.mode = 'house'; clyde.scatter = { c: 2, r: 30 };
    clyde.release = 9 * 60;

    ghosts = [blinky, pinky, inky, clyde];
    ghosts.forEach(function (g) {
      g.homeX = g.x; g.homeY = g.y;
      g.bob = 0;
    });

    frightTicks = 0;
    eatChain = 0;
    modeIndex = 0;
    modeTimer = MODE_SCHEDULE[0].t;
    globalMode = MODE_SCHEDULE[0].mode;
  }

  function newGame() {
    grid = MAZE.slice();
    pelletsLeft = 0;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var ch = grid[r].charAt(c);
        if (ch === '.' || ch === 'o') { pelletsLeft++; }
      }
    }
    // Clear pac's starting tile so the game doesn't begin mid-pellet.
    clearPellet(13, 22);
    score = 0;
    lives = 3;
    resetActors();
    enterState('ready', 2 * 60);
    updateHud();
  }

  function clearPellet(c, r) {
    var row = grid[r];
    grid[r] = row.substring(0, c) + ' ' + row.substring(c + 1);
  }

  // ---- State management -----------------------------------------
  function enterState(s, ticks) {
    state = s;
    stateTimer = ticks || 0;
    if (overlayStart) { overlayStart.classList.toggle('hidden', s !== 'menu'); }
    if (overlayEnd) {
      var show = (s === 'gameover' || s === 'win');
      overlayEnd.classList.toggle('hidden', !show);
      if (show && endTitle && endText) {
        endTitle.textContent = (s === 'win') ? 'You Win!' : 'Game Over';
        endText.textContent = 'Final score: ' + score +
          (score >= highScore ? '  ★ best!' : '');
      }
    }
  }

  function updateHud() {
    if (elScore) { elScore.textContent = String(score); }
    if (elHigh) { elHigh.textContent = String(highScore); }
    if (elLives) { elLives.textContent = '●'.repeat(Math.max(0, lives)); }
  }

  // ---- Movement core --------------------------------------------
  // Move an entity `speed` whole pixels, deciding direction at tile
  // centers. Stepping 1px at a time keeps center alignment exact.
  function advance(e, speed, decide) {
    for (var i = 0; i < speed; i++) {
      wrapX(e);
      if (atCenter(e)) { decide(e); }
      if (e.dir.x || e.dir.y) {
        e.x += e.dir.x;
        e.y += e.dir.y;
      }
    }
    wrapX(e);
  }

  function pacDecide(e) {
    var c = tileOf(e.x), r = tileOf(e.y);
    // Apply buffered turn the moment it becomes legal (cornering feel).
    if ((e.nextDir.x || e.nextDir.y) &&
        !isWall(c + e.nextDir.x, r + e.nextDir.y)) {
      e.dir = e.nextDir;
    }
    // Stop if running into a wall.
    if ((e.dir.x || e.dir.y) && isWall(c + e.dir.x, r + e.dir.y)) {
      e.dir = NONE;
    }
  }

  // ---- Ghost AI --------------------------------------------------
  function ghostTarget(g) {
    if (g.mode === 'eaten') { return { c: 13, r: 11 }; }   // door, to re-enter
    if (frightTicks > 0) { return null; }                  // handled as random
    if (globalMode === 'scatter') { return g.scatter; }

    var pc = tileOf(pac.x), pr = tileOf(pac.y);
    if (g.name === 'blinky') {
      return { c: pc, r: pr };
    }
    if (g.name === 'pinky') {
      return { c: pc + pac.dir.x * 4, r: pr + pac.dir.y * 4 };
    }
    if (g.name === 'inky') {
      var ac = pc + pac.dir.x * 2, ar = pr + pac.dir.y * 2;
      var b = ghosts[0]; // blinky
      var bc = tileOf(b.x), br = tileOf(b.y);
      return { c: ac + (ac - bc), r: ar + (ar - br) };
    }
    // clyde: chase when far, flee to corner when within 8 tiles
    var dc = pc - tileOf(g.x), dr = pr - tileOf(g.y);
    if (dc * dc + dr * dr > 64) { return { c: pc, r: pr }; }
    return g.scatter;
  }

  function ghostDecide(g) {
    var c = tileOf(g.x), r = tileOf(g.y);
    var back = opposite(g.dir);

    // Candidate directions: walkable, not a reversal.
    var opts = [];
    for (var i = 0; i < GHOST_DIRS.length; i++) {
      var d = GHOST_DIRS[i];
      if (sameDir(d, back)) { continue; }
      var nc = c + d.x, nr = r + d.y;
      var ch = tileChar(nc, nr);
      var blocked = (ch === '#');
      // Door is passable only for eyes heading home.
      if (ch === '-' && g.mode !== 'eaten') { blocked = true; }
      if (!blocked) { opts.push(d); }
    }
    if (opts.length === 0) { opts = [back]; } // dead-end: allow reversal

    var chosen;
    if (frightTicks > 0 && g.mode !== 'eaten') {
      chosen = opts[Math.floor(Math.random() * opts.length)];
    } else {
      var t = ghostTarget(g);
      var best = Infinity;
      chosen = opts[0];
      for (var j = 0; j < opts.length; j++) {
        var oc = c + opts[j].x, orr = r + opts[j].y;
        var dist = (oc - t.c) * (oc - t.c) + (orr - t.r) * (orr - t.r);
        if (dist < best) { best = dist; chosen = opts[j]; }
      }
    }
    g.dir = chosen;
  }

  // House ghosts bob, then run a scripted exit up through the door.
  function houseStep(g) {
    if (g.mode === 'house') {
      g.bob += 1;
      g.y = g.homeY + Math.sin(g.bob / 20) * 4;
      return;
    }
    if (g.mode === 'leaving') {
      var doorX = centerOf(13);
      if (Math.abs(g.x - doorX) > 0) {
        g.x += (g.x < doorX) ? 1 : -1;
      } else if (g.y > centerOf(11)) {
        g.y -= 1;
      } else {
        g.y = centerOf(11);
        g.mode = 'out';
        g.dir = LEFT;
      }
      return;
    }
    if (g.mode === 'entering') {
      // eyes arrived above door → descend to home spot, then revive
      if (g.y < g.homeY) {
        g.y += SPEED_EYES;
      } else {
        g.y = g.homeY;
        g.mode = 'leaving';     // head back out
      }
    }
  }

  function updateGhost(g) {
    if (g.mode === 'house' || g.mode === 'leaving' || g.mode === 'entering') {
      houseStep(g);
      return;
    }
    // 'out' or 'eaten' → grid navigation
    var speed = SPEED_GHOST;
    if (g.mode === 'eaten') { speed = SPEED_EYES; }
    else if (frightTicks > 0) { speed = SPEED_FRIGHT; }

    advance(g, speed, ghostDecide);

    // Eyes reached the door tile → switch to entering the pen.
    if (g.mode === 'eaten') {
      var c = tileOf(g.x), r = tileOf(g.y);
      if (c === 13 && r === 11) {
        g.x = centerOf(13);
        g.y = centerOf(11);
        g.mode = 'entering';
      }
    }
  }

  // ---- Mode / fright scheduling ---------------------------------
  function reverseGhosts() {
    ghosts.forEach(function (g) {
      if (g.mode === 'out') { g.dir = opposite(g.dir); }
    });
  }

  function updateModes() {
    if (frightTicks > 0) {
      frightTicks--;
      if (frightTicks === 0) { eatChain = 0; }
      return; // scatter/chase clock pauses while frightened
    }
    if (modeTimer !== Infinity) {
      modeTimer--;
      if (modeTimer <= 0) {
        modeIndex = Math.min(modeIndex + 1, MODE_SCHEDULE.length - 1);
        globalMode = MODE_SCHEDULE[modeIndex].mode;
        modeTimer = MODE_SCHEDULE[modeIndex].t;
        reverseGhosts();
      }
    }
  }

  function triggerFright() {
    frightTicks = 7 * 60;
    eatChain = 0;
    reverseGhosts();
  }

  // ---- Collisions / pellets -------------------------------------
  function eatPellets() {
    if (!atCenter(pac)) { return; }
    var c = tileOf(pac.x), r = tileOf(pac.y);
    var ch = tileChar(c, r);
    if (ch === '.') {
      clearPellet(c, r); pelletsLeft--; score += 10;
    } else if (ch === 'o') {
      clearPellet(c, r); pelletsLeft--; score += 50;
      triggerFright();
    }
    if (pelletsLeft <= 0) { win(); }
  }

  function checkGhostCollisions() {
    for (var i = 0; i < ghosts.length; i++) {
      var g = ghosts[i];
      if (g.mode === 'eaten' || g.mode === 'house' ||
          g.mode === 'leaving' || g.mode === 'entering') { continue; }
      var dx = g.x - pac.x, dy = g.y - pac.y;
      if (dx * dx + dy * dy < (TS * 0.6) * (TS * 0.6)) {
        if (frightTicks > 0) {
          g.mode = 'eaten';
          eatChain++;
          score += 200 * Math.pow(2, Math.min(eatChain - 1, 3));
        } else {
          die();
          return;
        }
      }
    }
  }

  function die() {
    lives--;
    updateHud();
    enterState('dying', 90);
  }

  function win() {
    if (score > highScore) {
      highScore = score;
      window.localStorage.setItem(HS_KEY, String(highScore));
    }
    updateHud();
    enterState('win', 0);
  }

  function gameOver() {
    if (score > highScore) {
      highScore = score;
      window.localStorage.setItem(HS_KEY, String(highScore));
    }
    updateHud();
    enterState('gameover', 0);
  }

  // ---- Per-tick simulation --------------------------------------
  function tick() {
    animClock++;
    if (state === 'ready') {
      stateTimer--;
      if (stateTimer <= 0) { enterState('playing', 0); }
      return;
    }
    if (state === 'dying') {
      stateTimer--;
      if (stateTimer <= 0) {
        if (lives > 0) { resetActors(); enterState('ready', 90); }
        else { gameOver(); }
      }
      return;
    }
    if (state !== 'playing') { return; }

    // Pac moves; mouth animates only while moving.
    advance(pac, SPEED_PAC, pacDecide);
    if (pac.dir.x || pac.dir.y) { mouthPhase += 0.25; }

    eatPellets();

    // Release ghosts from the pen on schedule.
    ghosts.forEach(function (g) {
      if (g.mode === 'house' && animClock >= g.release) { g.mode = 'leaving'; }
    });
    ghosts.forEach(updateGhost);

    updateModes();
    checkGhostCollisions();
    updateHud();
  }

  // ---- Rendering -------------------------------------------------
  function roundRect(x, y, w, h, rad) {
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawMaze() {
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        var ch = grid[r].charAt(c);
        var px = c * TS, py = r * TS;
        if (ch === '#') {
          ctx.fillStyle = '#2a3df5';
          ctx.shadowColor = 'rgba(74,92,255,0.7)';
          ctx.shadowBlur = 6;
          roundRect(px + 1.5, py + 1.5, TS - 3, TS - 3, 4);
          ctx.fill();
          ctx.shadowBlur = 0;
        } else if (ch === '-') {
          ctx.fillStyle = 'rgba(255,184,255,0.7)';
          ctx.fillRect(px + 1, py + TS / 2 - 1, TS - 2, 3);
        } else if (ch === '.') {
          ctx.fillStyle = '#ffd9a0';
          ctx.beginPath();
          ctx.arc(px + TS / 2, py + TS / 2, 2, 0, Math.PI * 2);
          ctx.fill();
        } else if (ch === 'o') {
          var pulse = 3.5 + Math.sin(animClock / 8) * 1.5;
          ctx.fillStyle = '#ffe2b3';
          ctx.shadowColor = 'rgba(255,217,160,0.9)';
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(px + TS / 2, py + TS / 2, pulse, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
        }
      }
    }
  }

  function drawPac() {
    var dying = (state === 'dying');
    var open;
    if (dying) {
      // mouth opens wide until pac vanishes
      open = Math.min(1, (90 - stateTimer) / 90) * Math.PI;
    } else {
      open = (Math.abs(Math.sin(mouthPhase)) * 0.28 + 0.04) * Math.PI;
    }
    var ang = 0;
    if (sameDir(pac.dir, LEFT)) { ang = Math.PI; }
    else if (sameDir(pac.dir, UP)) { ang = -Math.PI / 2; }
    else if (sameDir(pac.dir, DOWN)) { ang = Math.PI / 2; }

    ctx.save();
    ctx.translate(pac.x, pac.y);
    ctx.rotate(ang);
    ctx.fillStyle = '#ffe600';
    ctx.shadowColor = 'rgba(255,230,0,0.8)';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, TS / 2 - 1, open, Math.PI * 2 - open);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    ctx.shadowBlur = 0;
  }

  function drawGhost(g) {
    var rad = TS / 2 - 1;
    var x = g.x, y = g.y;
    var body;
    var frightened = (frightTicks > 0 && g.mode !== 'eaten');
    if (frightened) {
      var flashing = frightTicks < 2 * 60 && Math.floor(frightTicks / 15) % 2 === 0;
      body = flashing ? '#ffffff' : '#2121de';
    } else {
      body = g.color;
    }

    if (g.mode !== 'eaten') {
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(x, y - 1, rad, Math.PI, 0);          // domed head
      ctx.lineTo(x + rad, y + rad - 1);
      // wavy skirt
      var feet = 3, step = (rad * 2) / feet;
      for (var i = 0; i < feet; i++) {
        var fx = x + rad - step * i;
        ctx.lineTo(fx - step / 2, y + rad - 4);
        ctx.lineTo(fx - step, y + rad - 1);
      }
      ctx.closePath();
      ctx.fill();
    }

    // Eyes (always, including eaten = eyes only)
    var ex = 2.4, eyOff = -1.5;
    var look = g.dir;
    if (frightened) {
      // scared face: two dots + frown, no directional pupils
      ctx.fillStyle = '#ffffff';
      circle(x - ex, y + eyOff, 2);
      circle(x + ex, y + eyOff, 2);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 4, y + 4);
      ctx.lineTo(x - 1.5, y + 2);
      ctx.lineTo(x + 1.5, y + 4);
      ctx.lineTo(x + 4, y + 2);
      ctx.stroke();
      return;
    }
    ctx.fillStyle = '#ffffff';
    circle(x - ex, y + eyOff, 3);
    circle(x + ex, y + eyOff, 3);
    ctx.fillStyle = '#1f2a78';
    circle(x - ex + look.x * 1.4, y + eyOff + look.y * 1.4, 1.5);
    circle(x + ex + look.x * 1.4, y + eyOff + look.y * 1.4, 1.5);
  }

  function circle(x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCenterText(line1, line2, color) {
    ctx.fillStyle = color || '#ffe600';
    ctx.textAlign = 'center';
    ctx.font = '16px "Press Start 2P", monospace';
    ctx.shadowColor = 'rgba(0,0,0,0.8)';
    ctx.shadowBlur = 8;
    ctx.fillText(line1, canvas.width / 2, canvas.height / 2 + 4);
    if (line2) {
      ctx.font = '8px "Press Start 2P", monospace';
      ctx.fillText(line2, canvas.width / 2, canvas.height / 2 + 24);
    }
    ctx.shadowBlur = 0;
  }

  function render() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!grid) { return; }
    drawMaze();
    if (state === 'playing' || state === 'ready' || state === 'dying') {
      ghosts.forEach(drawGhost);
      if (state !== 'dying' || stateTimer > 0) { drawPac(); }
    }
    if (state === 'ready') {
      drawCenterText('READY!', null, '#ffe600');
    }
  }

  // ---- Main loop (fixed timestep) -------------------------------
  var last = 0, acc = 0;
  function loop(ts) {
    if (!last) { last = ts; }
    var delta = ts - last;
    last = ts;
    if (delta > 250) { delta = 250; }   // avoid spiral after tab blur
    if (!paused && state !== 'menu' && state !== 'gameover' && state !== 'win') {
      acc += delta;
      while (acc >= TICK_MS) { tick(); acc -= TICK_MS; }
    }
    render();
    window.requestAnimationFrame(loop);
  }

  // ---- Input -----------------------------------------------------
  function setDir(d) {
    if (state === 'menu' || state === 'gameover' || state === 'win') { return; }
    pac.nextDir = d;
  }

  var KEYMAP = {
    ArrowUp: UP, ArrowDown: DOWN, ArrowLeft: LEFT, ArrowRight: RIGHT,
    w: UP, s: DOWN, a: LEFT, d: RIGHT, W: UP, S: DOWN, A: LEFT, D: RIGHT
  };

  window.addEventListener('keydown', function (e) {
    if (KEYMAP[e.key]) {
      e.preventDefault();
      setDir(KEYMAP[e.key]);
    } else if (e.key === 'p' || e.key === 'P') {
      togglePause();
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (state === 'menu') { newGame(); }
      else if (state === 'gameover' || state === 'win') { newGame(); }
    }
  });

  function togglePause() {
    if (state !== 'playing') { return; }
    paused = !paused;
    if (overlayPause) { overlayPause.classList.toggle('hidden', !paused); }
  }

  if (btnStart) { btnStart.addEventListener('click', newGame); }
  if (btnRestart) { btnRestart.addEventListener('click', newGame); }

  // D-pad (touch / click)
  if (dpad) {
    dpad.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-dir]');
      if (!btn) { return; }
      var map = { up: UP, down: DOWN, left: LEFT, right: RIGHT };
      setDir(map[btn.getAttribute('data-dir')]);
    });
  }

  // Swipe on the canvas
  var touchStart = null;
  canvas.addEventListener('touchstart', function (e) {
    var t = e.changedTouches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  }, { passive: true });
  canvas.addEventListener('touchend', function (e) {
    if (!touchStart) { return; }
    var t = e.changedTouches[0];
    var dx = t.clientX - touchStart.x, dy = t.clientY - touchStart.y;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) { return; }
    if (Math.abs(dx) > Math.abs(dy)) { setDir(dx > 0 ? RIGHT : LEFT); }
    else { setDir(dy > 0 ? DOWN : UP); }
    touchStart = null;
  }, { passive: true });

  // ---- Boot ------------------------------------------------------
  enterState('menu', 0);
  updateHud();
  window.requestAnimationFrame(loop);
})();
