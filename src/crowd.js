// Crowd evacuation: N people follow the distance field to the nearest open exit.
// Doors, turnstiles, exits and stair links pass a limited number of people per second; walking speed falls with density.
const CROWD = (function () {
  const CAP = 5, V0 = 1.2, RHO_MAX = 5.4, STAIR_SEC = 6, FLUX = {E: 1.3, D: 1.3, T: .7, S: 1.0};
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const stairDown = new Map(), stairUp = new Map();
  DATA.stairs.forEach(([ra, ca, rb, cb]) => { const up = ra * W + ca, lo = rb * W + cb; stairDown.set(up, lo); stairUp.set(lo, up); });
  const rate = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) { const t = grid[i]; if (t === T.EXIT) rate[i] = FLUX.E; else if (t === T.DOOR) rate[i] = FLUX.D; else if (t === T.TURN) rate[i] = FLUX.T; }
  stairDown.forEach((lo, up) => { rate[up] = FLUX.S; });
  const controlled = []; for (let i = 0; i < W * H; i++) if (rate[i]) controlled.push(i);
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function field(closed, hzd, only) {
    const N = W * H, dist = new Float64Array(N).fill(Infinity), heap = new Heap(), blocked = new Uint8Array(N);
    exits.forEach((e, k) => { if (closed[k]) blocked[e] = 1; });
    const ok = p => walkable(p) && !hzd.fire[p] && !blocked[p];
    exits.forEach((e, k) => { if (!closed[k] && (only === undefined || only === k)) { dist[e] = 0; heap.push(0, e); } });
    while (heap.size) { const [d, c] = heap.pop(); if (d > dist[c]) continue; const r = (c / W) | 0, x = c % W;
      for (const [dx, dz] of NB) { const nx = x + dx, nr = r + dz; if (nx < 0 || nx >= W || nr < 0 || nr >= H) continue; const p = nr * W + nx; if (!ok(p)) continue; const nd = d + 1 + 6 * hzd.smoke[p]; if (nd < dist[p]) { dist[p] = nd; heap.push(nd, p); } }
      if (stairUp.has(c)) { const p = stairUp.get(c); if (ok(p)) { const nd = d + 6 + 6 * hzd.smoke[p]; if (nd < dist[p]) { dist[p] = nd; heap.push(nd, p); } } } }
    return {dist, blocked};
  }
  function create(n, opts = {}) {
    const rng = mulberry(opts.seed || 1), fires = opts.fires || [], closed = opts.closed || exits.map(() => false);
    const hzd = hazardMaps(fires), N = W * H, fields = exits.map((e, k) => closed[k] ? null : field(closed, hzd, k)), F = field(closed, hzd), dist = F.dist, balance = !!opts.balance;
    const cand = []; for (let i = 0; i < N; i++) if (grid[i] === T.FREE && !hzd.fire[i] && isFinite(dist[i]) && !stairDown.has(i)) cand.push(i);
    const stuckCand = []; for (let i = 0; i < N; i++) if (grid[i] === T.FREE && !hzd.fire[i] && !isFinite(dist[i])) stuckCand.push(i);
    const assign = new Int8Array(n), cell = new Int32Array(n), prog = new Float32Array(n), wait = new Float32Array(n), state = new Uint8Array(n), timer = new Float32Array(n), target = new Int32Array(n).fill(-1), exitUsed = new Int8Array(n).fill(-1), tOut = new Float32Array(n).fill(-1), blockedNow = new Uint8Array(n), expo = new Uint8Array(n), rnd = new Float32Array(n * 2);
    const occ = new Int16Array(N), tokens = new Float32Array(N), waitHeat = new Float32Array(N), peakOcc = new Int16Array(N);
    const nearest = c => { let bk = -1, bd = Infinity; fields.forEach((f, k) => { if (f && f.dist[c] < bd) { bd = f.dist[c]; bk = k; } }); return bk; };
    for (let i = 0; i < n; i++) { const c = cand[Math.floor(rng() * cand.length)]; cell[i] = c; assign[i] = nearest(c); occ[c]++; prog[i] = rng(); rnd[2*i] = rng(); rnd[2*i+1] = rng(); }
    controlled.forEach(c => { tokens[c] = 1; });
    const S = {n, assign, cell, state, blockedNow, rnd, occ, waitHeat, t: 0, out: 0, stuck: 0, exitCount: exits.map(() => 0), queuePeak: exits.map(() => 0), series: [[0, 0]], hzd, closed, dist, wait, tOut, exitUsed, expo, peakOcc, done: false, lastSample: 0};
    const order = Array.from({length: n}, (_, i) => i);
    S.step = function (dt) {
      S.t += dt; for (const c of controlled) tokens[c] = Math.min(1.5, tokens[c] + rate[c] * dt);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const q = order[i]; order[i] = order[j]; order[j] = q; }
      if (balance && S.t - (S.lastAssign || 0) >= 10) { S.lastAssign = S.t; const cnt = exits.map(() => 0); for (let i = 0; i < n; i++) if (state[i] === 0 || state[i] === 2) cnt[assign[i]]++;
        for (const i of order) { if (state[i] !== 0 && state[i] !== 2) continue; const c = state[i] === 2 ? target[i] : cell[i]; let bk = assign[i], bv = Infinity; cnt[bk]--;
          fields.forEach((f, k) => { if (!f || !isFinite(f.dist[c])) return; const v = f.dist[c] + cnt[k] / 1.3 * V0; if (v < bv) { bv = v; bk = k; } }); assign[i] = bk; cnt[bk]++; } }
      let active = 0;
      for (const i of order) { const st = state[i]; if (st === 1 || st === 3) continue;
        if (st === 2) { timer[i] -= dt; if (timer[i] <= 0) { cell[i] = target[i]; occ[cell[i]]++; state[i] = 0; prog[i] = 0; } active++; continue; }
        active++; const c = cell[i];
        const dist = fields[assign[i]] ? fields[assign[i]].dist : F.dist;
        if (!isFinite(dist[c]) && !isFinite(F.dist[c])) { state[i] = 3; S.stuck++; occ[c]--; continue; }
        if (!isFinite(dist[c])) { assign[i] = nearest(c); continue; }
        if (hzd.smoke[c] > .05) expo[i] = 1;
        const rho = occ[c], v = rho <= 1 ? V0 : V0 * Math.max(.08, 1 - Math.exp(-1.913 * (1 / rho - 1 / RHO_MAX)));
        prog[i] = Math.min(1.5, prog[i] + v * dt); if (prog[i] < 1) { continue; }
        // options: 4-neighbours with a smaller distance, plus the stairs down
        const r = (c / W) | 0, x = c % W; let bn = -1, bd = dist[c] - 1e-9, bo = 1e9, via = 0;
        const opts2 = [];
        for (const [dx, dz] of NB) { const nx = x + dx, nr = r + dz; if (nx < 0 || nx >= W || nr < 0 || nr >= H) continue; const p = nr * W + nx; if (!walkable(p) || hzd.fire[p] || F.blocked[p] || !(dist[p] < dist[c] - 1e-9)) continue; opts2.push([dist[p], occ[p], p, 0]); }
        if (stairDown.has(c)) { const lo = stairDown.get(c); if (walkable(lo) && dist[lo] + 6 < dist[c] + 1e-6) opts2.push([dist[lo] + 6, 0, lo, 1]); }
        opts2.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        let moved = false;
        for (const [, , p, viaStairs] of opts2) {
          if (viaStairs) { if (tokens[c] >= 1) { tokens[c] -= 1; occ[c]--; state[i] = 2; timer[i] = STAIR_SEC; target[i] = p; prog[i] = 0; moved = true; break; } continue; }
          if (occ[p] >= CAP && grid[p] !== T.EXIT) continue; if (rate[p] && tokens[p] < 1) continue;
          if (rate[p]) tokens[p] -= 1; occ[c]--; cell[i] = p; prog[i] -= 1; if (prog[i] < 0) prog[i] = 0;
          if (grid[p] === T.EXIT) { state[i] = 1; tOut[i] = S.t; const k = exits.indexOf(p); exitUsed[i] = k; S.exitCount[k]++; S.out++; } else { occ[p]++; if (occ[p] > peakOcc[p]) peakOcc[p] = occ[p]; }
          moved = true; break; }
        blockedNow[i] = moved ? 0 : 1; if (!moved) { wait[i] += dt; waitHeat[c] += dt; prog[i] = Math.min(prog[i], 1); }
      }
      // queue size near each exit
      exits.forEach((e, k) => { if (closed[k]) return; const ex = e % W, er = (e / W) | 0; let q = 0; for (let i = 0; i < n; i++) if (state[i] === 0) { const c = cell[i]; if (Math.abs(c % W - ex) + Math.abs(((c / W) | 0) - er) <= 6 && floorOf(c) === 0) q++; } if (q > S.queuePeak[k]) S.queuePeak[k] = q; });
      if (S.t - S.lastSample >= 5) { S.lastSample = S.t; S.series.push([S.t, S.out]); }
      S.done = S.out + S.stuck >= n; if (S.done) S.series.push([S.t, S.out]);
      S.active = active;
    };
    S.summary = function () {
      const times = []; /* per-exit load */ for (let i = 0; i < n; i++) if (tOut[i] >= 0) times.push(tOut[i]); times.sort((a, b) => a - b);
      const q = f => times.length ? times[Math.min(times.length - 1, Math.floor(f * n) - 1 < 0 ? 0 : Math.floor(f * n) - 1)] : null;
      let waitSum = 0, expN = 0, maxWait = 0; for (let i = 0; i < n; i++) { waitSum += wait[i]; maxWait = Math.max(maxWait, wait[i]); if (expo[i]) expN++; }
      // bottlenecks: heaviest clusters of waiting time
      const heat = waitHeat.slice(), spots = [];
      for (let k = 0; k < 4; k++) { let bi = -1, bv = 0; for (let i = 0; i < N; i++) if (heat[i] > bv) { bv = heat[i]; bi = i; } if (bi < 0 || bv < 5) break;
        const r = (bi / W) | 0, x = bi % W; let sum = 0; for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) { const nr = r + dz, nx = x + dx; if (nr < 0 || nr >= H || nx < 0 || nx >= W || floorOf(nr * W + nx) !== floorOf(bi)) continue; sum += heat[nr * W + nx]; heat[nr * W + nx] = 0; }
        spots.push({cell: bi, seconds: sum}); }
      return {n, out: S.out, stuck: S.stuck, t50: q(.5), t90: q(.9), t100: S.done && S.out ? times[times.length - 1] : null, avgWait: waitSum / n, maxWait, exposed: expN, exitCount: S.exitCount.slice(), balance, queuePeak: S.queuePeak.slice(), spots, time: S.t};
    };
    return S;
  }
  return {create, controlled, stairDown};
})();
if (typeof module !== 'undefined') module.exports = CROWD;
