// Port of BuildingEvacuationAgent (ENU, 41 observations) + the physics it runs in: Speed 2 m/s, fixed step 0.02 s,
// one decision every 5 steps, walls with radius 0.22, stairs take 6 s, smoke diffusion, fire = loss.
const AG = (function () {
  const SPEED = 2, DT = .02, DECISION = 5, RADIUS = .22, STAIR_SECONDS = 6, STAIR_COST_PATH = 6, EP_SECONDS = 300;
  const NN4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // +x, -x, +z, -z like FloorGrid.Neighbor
  const stairDown = new Map(), stairUp = new Map();
  DATA.stairs.forEach(([ra, ca, rb, cb]) => { const up = ra * W + ca, lo = rb * W + cb; stairDown.set(up, lo); stairUp.set(lo, up); });
  const hazardPassable = i => { const t = grid[i]; return t === 1 || t === 3 || t === 4 || t === 5 || t === 6; };
  const exitDist = (function () {
    const N = W * H, dist = new Float64Array(N).fill(Infinity), heap = new Heap();
    for (const e of exits) { dist[e] = 0; heap.push(0, e); }
    while (heap.size) { const [d, c] = heap.pop(); if (d > dist[c]) continue; const r = (c / W) | 0, x = c % W;
      for (const [dx, dz] of NN4) { const nx = x + dx, nr = r + dz; if (nx < 0 || nx >= W || nr < 0 || nr >= H) continue; const p = nr * W + nx; if (!walkable(p)) continue; if (d + 1 < dist[p]) { dist[p] = d + 1; heap.push(d + 1, p); } }
      if (stairUp.has(c)) { const p = stairUp.get(c); if (walkable(p) && d + STAIR_COST_PATH < dist[p]) { dist[p] = d + STAIR_COST_PATH; heap.push(d + STAIR_COST_PATH, p); } } }
    return dist; })();
  const cellOf = (x, z) => { const cx = Math.floor(x), cz = Math.floor(z); return cx < 0 || cz < 0 || cx >= W || cz >= H ? -1 : cz * W + cx; };
  const walk = c => c >= 0 && walkable(c);
  function canOccupy(x, z, r) {
    for (let cz = Math.floor(z - r); cz <= Math.floor(z + r); cz++) for (let cx = Math.floor(x - r); cx <= Math.floor(x + r); cx++) { if (cx < 0 || cz < 0 || cx >= W || cz >= H || !walkable(cz * W + cx)) return false; }
    return true; }
  function signTarget(cell) { let c = cell;
    for (let s = 0; s < 3 && c >= 0 && !stairDown.has(c); s++) { let best = -1, bd = exitDist[c]; const r = (c / W) | 0, x = c % W;
      for (const [dx, dz] of NN4) { const nx = x + dx, nr = r + dz; if (nx < 0 || nx >= W || nr < 0 || nr >= H) continue; const n = nr * W + nx; if (walkable(n) && exitDist[n] < bd) { bd = exitDist[n]; best = n; } }
      if (best < 0) break; c = best; }
    return c >= 0 ? [c % W + .5, ((c / W) | 0) + .5] : null; }
  function makeHazards(fireCells, rate) {
    const smoke = new Float32Array(W * H), fire = new Float32Array(W * H), nxt = new Float32Array(W * H);
    for (const c of fireCells) { fire[c] = 1; smoke[c] = .5; }
    const cells = []; for (let i = 0; i < W * H; i++) if (hazardPassable(i)) cells.push(i);
    const nb = cells.map(i => { const r = (i / W) | 0, x = i % W, o = []; for (const [dx, dz] of NN4) { const nx = x + dx, nr = r + dz; if (nx < 0 || nx >= W || nr < 0 || nr >= H) continue; const j = nr * W + nx; if (hazardPassable(j)) o.push(j); } return o; });
    const ups = cells.map(i => stairUp.has(i) && hazardPassable(stairUp.get(i)) ? stairUp.get(i) : -1);
    return {smoke, fire, step(dt) { const tr = .18 * dt / .25, inc = rate * dt; nxt.set(smoke);
      for (let k = 0; k < cells.length; k++) { const i = cells[k], sm = smoke[i], n = nb[k]; let v = nxt[i]; for (let q = 0; q < n.length; q++) v += tr * (smoke[n[q]] - sm); nxt[i] = v;
        if (ups[k] >= 0) { const a = ups[k], flux = tr * (sm - smoke[a]) + .5 * tr * sm; nxt[i] -= flux; nxt[a] += flux; }
        nxt[i] += inc * fire[i]; }
      for (let k = 0; k < cells.length; k++) { const i = cells[k]; smoke[i] = Math.min(1, Math.max(0, nxt[i])); } }};
  }
  function observe(o, S) {
    const cell = cellOf(S.x, S.z), level = cell >= 0 ? floorOf(cell) : 0, HZ = S.hz; let k = 0;
    o[k++] = S.x / W; o[k++] = (S.z - level * 27) / 27; o[k++] = level / 6; o[k++] = S.fx; o[k++] = S.fz;
    const t = cell >= 0 ? signTarget(cell) : null; let sx = 0, sz = 0;
    if (t) { const dx = t[0] - S.x, dz = t[1] - S.z, m = dx*dx + dz*dz; if (m > 1e-6) { const l = Math.sqrt(m); sx = dx / l; sz = dz / l; } }
    o[k++] = sx; o[k++] = sz;
    const gd = cell >= 0 ? exitDist[cell] : Infinity; o[k++] = Math.max(0, Math.min(1, (isFinite(gd) ? gd : 400) / 150));
    o[k++] = S.touch ? 1 : 0; o[k++] = Math.max(0, Math.min(1, 1 - S.t / EP_SECONDS)); o[k++] = 1; o[k++] = 1; o[k++] = 1; o[k++] = 1;
    const cr = cell >> 0, cx = cell % W, cz = (cell / W) | 0;
    for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) { const nx = cx + x, nz = cz + z, n = (nx < 0 || nz < 0 || nx >= W || nz >= H || cell < 0) ? -1 : nz * W + nx;
      o[k++] = walk(n) ? 0 : 1; o[k++] = n < 0 ? 0 : HZ.smoke[n]; o[k++] = n < 0 ? 0 : HZ.fire[n]; }
  }
  function randn(rng) { let u = 0, v = 0; while (!u) u = rng(); v = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  // Creates an episode; run(budget) advances by `budget` decisions and returns true when finished.
  function episode(policy, start, fireCells, opts = {}) {
    const rng = mulberry(opts.seed || 1), rate = .12 + rng() * .15, HZ = makeHazards(fireCells, rate), st = policy.reset();
    const ang = rng() * Math.PI * 2;
    const S = {x: start % W + .5, z: ((start / W) | 0) + .5, fx: Math.sin(ang), fz: Math.cos(ang), t: 0, touch: false, stair: 0, hz: HZ};
    const obs = new Float32Array(41), traj = [[S.x, S.z, 0]], R = {result: null, metres: 0, seconds: 0, traj, stairs: 0, maxSmoke: 0}; let ax = 0, az = 0;
    function physics() {
      S.t += DT; if (R.result) return;
      if (S.stair > 0) { S.stair -= DT; if (S.t >= EP_SECONDS) R.result = 'Timeout'; return; }
      let mx = Math.max(-1, Math.min(1, ax)), mz = Math.max(-1, Math.min(1, az)); const m2 = mx*mx + mz*mz; if (m2 > 1) { const l = Math.sqrt(m2); mx /= l; mz /= l; }
      if (m2 > .01) { const l = Math.sqrt(Math.min(m2, 1e9)); S.fx = mx / Math.sqrt(mx*mx+mz*mz); S.fz = mz / Math.sqrt(mx*mx+mz*mz); }
      const bx = S.x, bz = S.z, tx = mx * SPEED * DT, tz = mz * SPEED * DT, n = Math.max(1, Math.ceil(Math.hypot(tx, tz) / .15)); let blocked = false;
      for (let i = 1; i <= n; i++) { const px = bx + tx * i / n, pz = bz + tz * i / n; if (!canOccupy(px, pz, RADIUS)) { blocked = true; break; } S.x = px; S.z = pz; const c = cellOf(px, pz); if (c >= 0 && HZ.fire[c] > .01) break; }
      S.touch = blocked; R.metres += Math.hypot(S.x - bx, S.z - bz);
      let cell = cellOf(S.x, S.z);
      if (cell >= 0 && stairDown.has(cell)) { const lo = stairDown.get(cell); S.x = lo % W + .5; S.z = ((lo / W) | 0) + .5; S.stair = STAIR_SECONDS; R.stairs++; cell = lo; traj.push([S.x, S.z, S.t, 1]); }
      if (cell >= 0) { R.maxSmoke = Math.max(R.maxSmoke, HZ.smoke[cell]); if (HZ.fire[cell] > .01) { R.result = 'Fire'; return; } if (grid[cell] === 4) { R.result = 'Success'; return; } }
      if (S.t >= EP_SECONDS) R.result = 'Timeout';
    }
    return {S, R, run(budget) {
      for (let d = 0; d < budget && !R.result; d++) {
        observe(obs, S); const mu = policy.forward(obs, st);
        if (opts.stochastic) { ax = Math.max(-3, Math.min(3, mu[0] + randn(rng) * policy.sigma[0])) / 3; az = Math.max(-3, Math.min(3, mu[1] + randn(rng) * policy.sigma[1])) / 3; }
        else { ax = Math.max(-3, Math.min(3, mu[0])) / 3; az = Math.max(-3, Math.min(3, mu[1])) / 3; }
        for (let k = 0; k < DECISION && !R.result; k++) physics();
        HZ.step(DECISION * DT); traj.push([S.x, S.z, S.t]);
      }
      if (R.result) R.seconds = S.t; return !!R.result; }};
  }
  return {episode, exitDist, stairDown, cellOf};
})();
if (typeof module !== 'undefined') module.exports = AG;
