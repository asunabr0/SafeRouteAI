const W = DATA.W, S = DATA.S, NF = 7, H = S * NF;
const T = {VOID:0, FREE:1, WALL:2, DOOR:3, EXIT:4, FURN:5, TURN:6};
const grid = new Uint8Array(W * H);
(function () {
  const map = {' ':0, '.':1, '#':2, 'D':3, 'E':4, 'f':5, 'T':6};
  DATA.floors.forEach((rows, f) => rows.forEach((line, i) => {
    for (let c = 0; c < W; c++) grid[(f * S + i) * W + c] = map[line[c]] ?? 0;
  }));
})();
const floorOf = cell => Math.floor(cell / W / S);
const walkable = cell => { const t = grid[cell]; return t === 1 || t === 3 || t === 4 || t === 6; };
const exits = []; for (let i = 0; i < grid.length; i++) if (grid[i] === 4) exits.push(i);
const STAIR_COST = 8;
const stairAt = new Map(); // cell -> [other cells]
DATA.stairs.forEach(([ra, ca, rb, cb]) => {
  const a = ra * W + ca, b = rb * W + cb;
  if (!stairAt.has(a)) stairAt.set(a, []); if (!stairAt.has(b)) stairAt.set(b, []);
  stairAt.get(a).push(b); stairAt.get(b).push(a);
});
const DIRS = [[0,-1],[1,0],[0,1],[-1,0]]; // dr,dc : 0 = row-1, 1 = col+1, 2 = row+1, 3 = col-1

class Heap {
  constructor() { this.a = []; }
  push(k, v) { const a = this.a; a.push([k, v]); let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0;
      for (;;) { let l = 2*i+1, r = l+1, m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top; }
  get size() { return this.a.length; }
}

// hazards: fire blocks cells within 2 steps; smoke spreads up to 10 steps along walkable cells of the same floor
function hazardMaps(fires) {
  const smoke = new Float32Array(W * H), fire = new Uint8Array(W * H);
  for (const fc of fires) {
    const lvl = new Int16Array(W * H).fill(-1); const q = [fc]; lvl[fc] = 0;
    for (let h = 0; h < q.length; h++) {
      const cell = q[h], d = lvl[cell], r = (cell / W) | 0, c = cell % W;
      if (d <= 2) fire[cell] = 1;
      const s = Math.max(0, 1 - d / 10); if (s > smoke[cell]) smoke[cell] = s;
      if (d >= 10) continue;
      for (const [dr, dc] of DIRS) { const nr = r + dr, nc = c + dc; if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
        const n = nr * W + nc; if (lvl[n] !== -1 || floorOf(n) !== floorOf(fc) || !walkable(n)) continue; lvl[n] = d + 1; q.push(n); }
    }
  }
  return {smoke, fire};
}

function findRoute(start, opts = {}) {
  const fires = opts.fires || [], accessible = !!opts.accessible;
  const {smoke, fire} = hazardMaps(fires);
  if (!walkable(start) || fire[start]) return null;
  const N = W * H, dist = new Float64Array(N * 5).fill(Infinity), prev = new Int32Array(N * 5).fill(-1);
  const heap = new Heap(); const s0 = start * 5 + 4; dist[s0] = 0; heap.push(0, s0);
  while (heap.size) {
    const [d, st] = heap.pop(); if (d > dist[st]) continue;
    const cell = (st / 5) | 0, dir = st % 5;
    if (grid[cell] === 4) return finish(st, prev, smoke, dist[st]);
    const r = (cell / W) | 0, c = cell % W;
    for (let k = 0; k < 4; k++) {
      const nr = r + DIRS[k][0], nc = c + DIRS[k][1]; if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
      const n = nr * W + nc; if (!walkable(n) || fire[n]) continue; if (accessible && grid[n] === 6) continue;
      const cost = 1 + (dir !== 4 && dir !== k ? 0.45 : 0) + 8 * smoke[n];
      const ns = n * 5 + k; if (d + cost < dist[ns]) { dist[ns] = d + cost; prev[ns] = st; heap.push(d + cost, ns); }
    }
    if (!accessible && stairAt.has(cell)) for (const n of stairAt.get(cell)) {
      if (fire[n]) continue; const ns = n * 5 + 4, cost = STAIR_COST + 8 * smoke[n];
      if (d + cost < dist[ns]) { dist[ns] = d + cost; prev[ns] = st; heap.push(d + cost, ns); }
    }
  }
  return null;
}
function finish(st, prev, smoke) {
  const path = []; for (let s = st; s !== -1; s = prev[s]) path.push((s / 5) | 0); path.reverse();
  let meters = 0, maxSmoke = 0, stairs = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i-1], b = path[i];
    if (floorOf(a) !== floorOf(b)) { meters += STAIR_COST; stairs++; } else meters += 1;
    maxSmoke = Math.max(maxSmoke, smoke[b]);
  }
  return {path, meters, stairs, maxSmoke, exit: path[path.length-1]};
}
const COMPASS = ['север','восток','юг','запад'];
function roomAt(cell) {
  const f = floorOf(cell), r = ((cell / W) | 0) - f * S, c = cell % W;
  for (const [rf, name, x0, x1, z0, z1] of DATA.rooms) if (rf === f && c >= x0 && c <= x1 && r >= z0 && r <= z1) return name;
  return null;
}
// north is up on the map: row index grows to the south on screen? rows[0] is the south row (z=0), so row+1 = north.
function steps(route) {
  const p = route.path, raw = []; let i = 0, heading = null;
  const dirOf = (a, b) => { const dr = ((b/W)|0) - ((a/W)|0), dc = b%W - a%W; if (dr>0) return 0; if (dc>0) return 1; if (dr<0) return 2; return 3; }; // 0 north,1 east,2 south,3 west
  while (i < p.length - 1) {
    const a = p[i], b = p[i+1];
    if (floorOf(a) !== floorOf(b)) {
      const down = floorOf(b) < floorOf(a);
      raw.push({kind: 'stairs', pre: (down ? 'Спуститесь по лестнице на ' : 'Поднимитесь по лестнице на ') + (floorOf(b) + 1) + ' этаж', meters: STAIR_COST, cell: a, from: i});
      heading = null; i++; continue; }
    const d = dirOf(a, b); let j = i + 1;
    while (j < p.length - 1 && floorOf(p[j]) === floorOf(p[j+1]) && dirOf(p[j], p[j+1]) === d) j++;
    let pre;
    if (heading === null) pre = 'Идите на ' + COMPASS[d];
    else { const t = (d - heading + 4) % 4; pre = (t === 1 ? 'Поверните направо и пройдите' : t === 3 ? 'Поверните налево и пройдите' : 'Развернитесь и пройдите'); }
    raw.push({kind: 'walk', pre, meters: j - i, cell: a, from: i}); heading = d; i = j;
  }
  const out = [];
  for (const s of raw) {
    const prev = out[out.length - 1];
    if (s.kind === 'walk' && s.meters <= 1 && prev && prev.kind === 'walk') { prev.meters += s.meters; continue; }
    out.push(s);
  }
  out.forEach(s => { s.text = s.kind === 'walk' ? s.pre + ' ' + s.meters + ' м' : s.pre; });
  out.push({kind: 'exit', text: 'Выход. Вы на улице', meters: 0, cell: p[p.length-1], from: p.length - 1});
  return out;
}

// QR labels on walls: corridor points and stair rooms on every floor, plus the main lobby on floor 1
function nearestWalkable(f, r, c) {
  const start = (f * S + r) * W + c; if (walkable(start) && grid[start] !== 6) return start;
  const seen = new Set([start]), q = [start];
  for (let h = 0; h < q.length; h++) { const cell = q[h], rr = (cell / W) | 0, cc = cell % W;
    for (const [dr, dc] of DIRS) { const n = (rr + dr) * W + cc + dc; if (n < 0 || n >= W * H || seen.has(n) || floorOf(n) !== f) continue; seen.add(n); if (walkable(n) && grid[n] !== 6) return n; q.push(n); } }
  return start;
}
function qrPoints() {
  const pts = [];
  for (let f = 0; f < NF; f++) {
    const nums = DATA.rooms.filter(x => x[0] === f && /^\d+$/.test(x[1]));
    const add = (cell, label) => { const r = ((cell / W) | 0) - f * S, c = cell % W; pts.push({f, r, c, cell, label, id: 'qr-' + (f + 1) + '-' + r + '-' + c}); };
    for (const col of [5, 15, 25, 35]) {
      const cell = nearestWalkable(f, 15, col); let best = null, bd = 1e9;
      for (const x of nums) { const d = Math.abs((x[2] + x[3]) / 2 - col); if (d < bd) { bd = d; best = x[1]; } }
      add(cell, 'Коридор' + (best ? ', рядом с ауд. ' + best : ''));
    }
    add(nearestWalkable(f, 18, 11), 'Западная лестница'); add(nearestWalkable(f, 18, 39), 'Восточная лестница');
    if (f === 0) for (const x of DATA.rooms) if (x[0] === 0 && x[1] === 'Главный холл') add(nearestWalkable(0, Math.round((x[4] + x[5]) / 2), Math.round((x[2] + x[3]) / 2)), x[1]);
  }
  return pts;
}
if (typeof module !== 'undefined') module.exports = {findRoute, steps, grid, W, H, S, walkable, exits, floorOf, roomAt, qrPoints};
