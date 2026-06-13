// Maze-integrity check: every row is 28 wide and every pellet is
// reachable from Pac-Man's start tile (i.e. the level is winnable).
// Run from the repo root: `node test/maze-check.js`
const fs = require('fs');
const src = fs.readFileSync('script.js', 'utf8');
const block = src.match(/var MAZE = \[([\s\S]*?)\];/)[1];
const rows = [...block.matchAll(/'([^']*)'/g)].map((x) => x[1]);

console.log('rows:', rows.length);
const bad = rows.map((r, i) => [i, r.length]).filter(([, l]) => l !== 28);
console.log('rows not 28 wide:', bad.length ? bad : 'none');

const ROWS = rows.length, COLS = 28;
const wall = (c, r) => {
  if (r < 0 || r >= ROWS) return true;
  c = ((c % COLS) + COLS) % COLS;
  const ch = rows[r][c];
  return ch === '#' || ch === '-';
};

const seen = new Set(['13,22']);
const q = [[13, 22]];
const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
while (q.length) {
  const [c, r] = q.pop();
  for (const [dx, dy] of dirs) {
    let nc = c + dx, nr = r + dy;
    if (wall(nc, nr)) continue;
    nc = ((nc % COLS) + COLS) % COLS;
    const k = nc + ',' + nr;
    if (!seen.has(k)) { seen.add(k); q.push([nc, nr]); }
  }
}

let total = 0, reach = 0;
const stranded = [];
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const ch = rows[r][c];
    if (ch === '.' || ch === 'o') {
      total++;
      if (seen.has(c + ',' + r)) reach++; else stranded.push([c, r]);
    }
  }
}
console.log('pellets total:', total, ' reachable:', reach);
console.log('stranded pellets:', stranded.length ? stranded : 'none');

const ok = bad.length === 0 && stranded.length === 0 && total > 0;
console.log(ok ? 'MAZE: PASS' : 'MAZE: FAIL');
if (!ok) process.exit(1);
