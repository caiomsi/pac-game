// Headless smoke test: stub DOM/canvas, load script.js, drive the loop.
const fs = require('fs');
const vm = require('vm');

// ---- no-op canvas 2D context (any method = no-op, props settable) ----
const ctxStub = new Proxy({}, {
  get(t, p) {
    if (p in t) return t[p];
    return () => {};                 // every drawing call is a no-op fn
  },
  set(t, p, v) { t[p] = v; return true; }
});

const listeners = {};               // key -> [handlers]   (target-tagged)
function rec(tag) {
  return {
    addEventListener: (ev, fn) => {
      (listeners[tag + ':' + ev] = listeners[tag + ':' + ev] || []).push(fn);
    },
    removeEventListener: () => {}
  };
}

function makeEl(tag) {
  const el = Object.assign(rec(tag), {
    classList: { toggle: () => {}, add: () => {}, remove: () => {} },
    textContent: '',
    getAttribute: () => 'up',
    closest: () => null,
    width: 448, height: 480,
    getContext: () => ctxStub
  });
  return el;
}

const els = {
  game: makeEl('canvas'),
  score: makeEl('score'),
  'high-score': makeEl('high'),
  lives: makeEl('lives'),
  'overlay-start': makeEl('os'),
  'overlay-end': makeEl('oe'),
  'overlay-pause': makeEl('op'),
  'end-title': makeEl('et'),
  'end-text': makeEl('ex'),
  'btn-start': makeEl('start'),
  'btn-restart': makeEl('restart'),
  dpad: makeEl('dpad')
};

let rafCb = null;
const sandbox = {
  document: {
    getElementById: (id) => els[id] || null,
    addEventListener: (ev, fn) => {
      (listeners['doc:' + ev] = listeners['doc:' + ev] || []).push(fn);
    }
  },
  window: {
    addEventListener: (ev, fn) => {
      (listeners['win:' + ev] = listeners['win:' + ev] || []).push(fn);
    },
    requestAnimationFrame: (cb) => { rafCb = cb; return 1; },
    localStorage: {
      _m: {},
      getItem(k) { return k in this._m ? this._m[k] : null; },
      setItem(k, v) { this._m[k] = String(v); }
    }
  },
  Math: Math,
  console: console
};
sandbox.window.requestAnimationFrame = sandbox.window.requestAnimationFrame;
sandbox.requestAnimationFrame = sandbox.window.requestAnimationFrame;
sandbox.localStorage = sandbox.window.localStorage;

const code = fs.readFileSync('script.js', 'utf8');
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: 'script.js' });

function fire(key, ...args) {
  (listeners[key] || []).forEach((fn) => fn(...args));
}

// 1) Start the game (click Start).
fire('start:click');

// 2) Drive the loop. Feed a roaming input pattern so Pac eats pellets,
//    grabs power pellets, and bumps ghosts (death/respawn) over time.
const keys = ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'];
let t = 0;
let maxScore = 0, errors = 0, sawFright = false, sawDeathOrWin = false;
const FRAMES = 8000;                 // ~133s of game time at 60fps
for (let i = 0; i < FRAMES; i++) {
  if (i % 25 === 0) {
    fire('win:keydown', { key: keys[(i / 25) % 4 | 0], preventDefault() {} });
  }
  t += 16.7;
  try {
    if (rafCb) rafCb(t);
  } catch (e) {
    errors++;
    if (errors <= 3) console.error('FRAME', i, 'ERROR:', e.message);
  }
  const sc = parseInt(els.score.textContent, 10) || 0;
  if (sc > maxScore) maxScore = sc;
  if (els.lives.textContent.length < 3) sawDeathOrWin = true;
}

console.log('frames run :', FRAMES);
console.log('errors     :', errors);
console.log('max score  :', maxScore);
console.log('lives now  :', JSON.stringify(els.lives.textContent));
console.log('death/win? :', sawDeathOrWin);
const ok = errors === 0 && maxScore > 0;
console.log(ok ? 'SMOKE: PASS' : 'SMOKE: FAIL');
if (!ok) process.exit(1);
