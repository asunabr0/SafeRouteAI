(function () {
const $ = id => document.getElementById(id);
const cv = $('cv'), ctx = cv.getContext('2d'), wrap = $('mapwrap');
const st = {pos: (2*S+15)*W+31, floor: 2, mode: 'evac', fires: [], route: null, steps: [], labels: true, placing: false, nav: null, ppo: null, stoch: false, attempt: 0, crowd: {n: 200, closed: [false,false,false,false], balance: false, speed: 30, sim: null, running: false, cmp: null}, hint: 'Нажмите на карту, чтобы указать, где вы'};
const views = {}; let dpr = 1, cw = 0, ch = 0, cssCache = null;
const SPEED = 1.2;

/* ---------- geometry ---------- */
function bbox(f) {
  let x0 = W, x1 = 0, y0 = S, y1 = 0;
  for (let r = 0; r < S; r++) for (let c = 0; c < W; c++) if (grid[(f*S+r)*W+c]) { x0 = Math.min(x0, c); x1 = Math.max(x1, c); y0 = Math.min(y0, r); y1 = Math.max(y1, r); }
  return {x0, x1, y0, y1};
}
function fit(f) {
  const b = bbox(f), bw = b.x1 - b.x0 + 3, bh = b.y1 - b.y0 + 3;
  const s = Math.min(cw / bw, ch / bh);
  views[f] = {s, tx: (cw - (b.x1 - b.x0 + 1) * s) / 2 - b.x0 * s, ty: (ch - (b.y1 - b.y0 + 1) * s) / 2 - (S - 1 - b.y1) * s};
}
const V = () => views[st.floor] || (fit(st.floor), views[st.floor]);
const cx = (c, v) => v.tx + c * v.s, cy = (r, v) => v.ty + (S - 1 - r) * v.s;
const rowIn = cell => ((cell / W) | 0) - floorOf(cell) * S;
function cellAt(x, y) { const v = V(); const c = Math.floor((x - v.tx) / v.s), r = S - 1 - Math.floor((y - v.ty) / v.s);
  if (c < 0 || c >= W || r < 0 || r >= S) return -1; return (st.floor * S + r) * W + c; }
function centerOn(cell, s) { const v = V(); if (s) v.s = s; v.tx = cw / 2 - (cell % W + .5) * v.s; v.ty = ch / 2 - (S - 1 - rowIn(cell) + .5) * v.s; }

/* ---------- drawing ---------- */
function css() { const cs = getComputedStyle(document.documentElement), g = n => cs.getPropertyValue(n).trim();
  return {bg: g('--map-bg'), floor: g('--map-floor'), wall: g('--map-wall'), furn: g('--map-furn'), door: g('--map-door'), text: g('--map-text'), route: g('--route'), edge: g('--route-edge'), user: g('--user'), stair: g('--stair'), brand: g('--brand')}; }
let hz = hazardMaps([]);
function rrect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
function draw() {
  if (!cw) return; const k = css(), v = V(), s = v.s, f = st.floor;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = k.bg; ctx.fillRect(0, 0, cw, ch);
  const pad = .5;
  for (let r = 0; r < S; r++) for (let c = 0; c < W; c++) { const t = grid[(f*S+r)*W+c]; if (!t || t === T.WALL) continue;
    const x = cx(c, v), y = cy(r, v); ctx.fillStyle = k.floor; ctx.fillRect(x - pad, y - pad, s + 2*pad, s + 2*pad);
    const sm = hz.smoke[(f*S+r)*W+c]; if (sm > 0.01) { ctx.fillStyle = 'rgba(105,112,125,' + (sm * .55).toFixed(2) + ')'; ctx.fillRect(x - pad, y - pad, s + 2*pad, s + 2*pad); }
    if (t === T.FURN) { ctx.fillStyle = k.furn; ctx.fillRect(x + s*.12, y + s*.12, s*.76, s*.76); }
    else if (t === T.DOOR) { ctx.fillStyle = k.door; ctx.fillRect(x + s*.05, y + s*.05, s*.9, s*.9); }
    else if (t === T.TURN) { ctx.fillStyle = '#e8a317'; ctx.fillRect(x + s*.2, y + s*.2, s*.6, s*.6); } }
  // walls as thin connected lines
  ctx.fillStyle = k.wall; const m = .22 * s, wl = s - 2 * m;
  const isW = (r, c) => r >= 0 && r < S && c >= 0 && c < W && grid[(f*S+r)*W+c] === T.WALL;
  for (let r = 0; r < S; r++) for (let c = 0; c < W; c++) if (isW(r, c)) { const x = cx(c, v), y = cy(r, v);
    ctx.fillRect(x + m, y + m, wl, wl); if (isW(r, c + 1)) ctx.fillRect(x + s - m - .5, y + m, 2*m + 1, wl); if (isW(r + 1, c)) ctx.fillRect(x + m, y - m - .5, wl, 2*m + 1); }
  // stairs + labels
  for (const [rf, name, x0, x1, z0, z1] of DATA.rooms) { if (rf !== f) continue; const mx = cx((x0 + x1 + 1) / 2, v), my = cy((z0 + z1 + 1) / 2 - 1 + 1, v) - s * .0;
    if (name.includes('лестница') && s >= 4) { const sz = Math.min(s * 2.4, 34); rrect(mx - sz/2, my - sz/2, sz, sz, sz*.22); ctx.fillStyle = k.stair; ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.2, sz*.07); ctx.lineJoin = 'round'; ctx.beginPath(); const u = sz*.2; ctx.moveTo(mx-u*1.5, my+u*1.4); ctx.lineTo(mx-u*.5, my+u*1.4); ctx.lineTo(mx-u*.5, my+u*.2); ctx.lineTo(mx+u*.5, my+u*.2); ctx.lineTo(mx+u*.5, my-u); ctx.lineTo(mx+u*1.5, my-u); ctx.stroke(); }
    else if (st.labels && s >= 9 && name !== 'Служебное' && name !== 'Лифт') { const num = /^\d+$/.test(name); if (!num && s < 13) continue;
      ctx.font = '600 ' + Math.min(13, s * .85) + 'px Inter, sans-serif'; const tw = ctx.measureText(name).width; if (tw > (x1 - x0 + 1) * s * 1.15 && !num) continue;
      ctx.fillStyle = k.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(name, mx, my); } }
  // exits (ground floor)
  if (f === 0) for (const e of exits) { const x = cx(e % W + .5, v), y = cy(rowIn(e) + .5, v), target = st.route && st.route.exit === e; const sz = Math.min(Math.max(s * (target ? 3 : 2.2), 16), 40);
    if (target) { ctx.fillStyle = 'rgba(18,176,79,.22)'; ctx.beginPath(); ctx.arc(x, y, sz * .95, 0, 7); ctx.fill(); }
    rrect(x - sz/2, y - sz/2, sz, sz, sz*.25); ctx.fillStyle = target ? k.route : '#7fcf9d'; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, sz*.08); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; const u = sz*.2; ctx.beginPath();
    ctx.moveTo(x - u*.4, y - u*1.5); ctx.lineTo(x + u*1.4, y - u*1.5); ctx.lineTo(x + u*1.4, y + u*1.5); ctx.lineTo(x - u*.4, y + u*1.5); ctx.moveTo(x - u*1.5, y); ctx.lineTo(x + u*.4, y); ctx.moveTo(x - u*.4, y - u*.8); ctx.lineTo(x + u*.5, y); ctx.lineTo(x - u*.4, y + u*.8); ctx.stroke(); }
  // route
  if (st.route) { const p = st.route.path; const lw = Math.max(4, s * .5); const prog = st.nav ? st.nav.i : 0;
    const segs = []; let cur = []; for (let i = 0; i < p.length; i++) { if (floorOf(p[i]) === f) cur.push(i); else if (cur.length) { segs.push(cur); cur = []; } } if (cur.length) segs.push(cur);
    for (const pass of [0, 1]) for (const seg of segs) { ctx.beginPath(); seg.forEach((i, j) => { const x = cx(p[i] % W + .5, v), y = cy(rowIn(p[i]) + .5, v); j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = pass ? lw : lw + 3; ctx.strokeStyle = pass ? (st.route.ok === false ? '#e8892b' : k.route) : k.edge; ctx.globalAlpha = (st.nav && seg[seg.length-1] < prog) ? .35 : 1; ctx.stroke(); ctx.globalAlpha = 1; }
    if (s >= 6) for (const seg of segs) for (let j = 3; j < seg.length - 1; j += 5) { const i = seg[j]; if (st.nav && i < prog) continue; const a = p[i], b = p[Math.min(i + 1, p.length - 1)]; if (floorOf(a) !== floorOf(b)) continue;
      const x = cx(a % W + .5, v), y = cy(rowIn(a) + .5, v), dx = (b % W) - (a % W), dy = -(rowIn(b) - rowIn(a)); const ang = Math.atan2(dy, dx), q = lw * .32;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.beginPath(); ctx.moveTo(-q, -q); ctx.lineTo(q*.7, 0); ctx.lineTo(-q, q); ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, lw*.2); ctx.stroke(); ctx.restore(); } }
  // fires
  for (const fc of st.fires) if (floorOf(fc) === f) { const x = cx(fc % W + .5, v), y = cy(rowIn(fc) + .5, v), rad = Math.max(10, s * 2.4);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad * 1.6); g.addColorStop(0, 'rgba(255,90,31,.95)'); g.addColorStop(.5, 'rgba(255,90,31,.45)'); g.addColorStop(1, 'rgba(255,90,31,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad * 1.6, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffd36b'; ctx.beginPath(); ctx.arc(x, y, rad * .35, 0, 7); ctx.fill(); }
  // crowd
  const CR = st.mode === 'crowd' && st.crowd.sim; if (CR) { const Z = CR; const base = f*S*W;
    for (let r = 0; r < S; r++) for (let c = 0; c < W; c++) { const i = base + r*W + c, h = Z.waitHeat[i]; if (h > 1) { ctx.fillStyle = 'rgba(232,60,40,' + Math.min(.62, .12 + h / 90).toFixed(2) + ')'; ctx.fillRect(cx(c, v) - pad, cy(r, v) - pad, s + 2*pad, s + 2*pad); } }
    const rad = Math.max(1.6, s * .2); for (let i = 0; i < Z.n; i++) { if (Z.state[i] !== 0) continue; const c = Z.cell[i]; if (floorOf(c) !== f) continue;
      const x = cx(c % W + .5 + (Z.rnd[2*i] - .5) * .8, v), y = cy(rowIn(c) + .5 + (Z.rnd[2*i+1] - .5) * .8, v); ctx.fillStyle = Z.blockedNow[i] ? '#e8892b' : k.user; ctx.beginPath(); ctx.arc(x, y, rad, 0, 7); ctx.fill(); } }
  // user
  const up = st.mode === 'crowd' ? null : st.nav ? navCell() : st.pos; if (up != null && up >= 0 && floorOf(up) === f) { const x = st.nav ? navX() : cx(up % W + .5, v), y = st.nav ? navY() : cy(rowIn(up) + .5, v), r = Math.max(6, s * .8);
    ctx.fillStyle = 'rgba(47,107,255,.22)'; ctx.beginPath(); ctx.arc(x, y, r * 2.4, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r * 1.15, 0, 7); ctx.fill(); ctx.fillStyle = k.user; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
}
function navCell() { return st.route.path[Math.min(Math.floor(st.nav.i), st.route.path.length - 1)]; }
function navPt() { const p = st.route.path, i = Math.min(Math.floor(st.nav.i), p.length - 1), j = Math.min(i + 1, p.length - 1), t = st.nav.i - i; const a = p[i], b = (floorOf(a) === floorOf(p[j])) ? p[j] : a;
  return [(a % W) * (1 - t) + (b % W) * t + .5, rowIn(a) * (1 - t) + rowIn(b) * t + .5]; }
function navX() { return cx(navPt()[0], V()); } function navY() { return cy(navPt()[1], V()); }

/* ---------- planning + UI ---------- */
const fmtTime = m => { const sec = m / SPEED; return sec < 60 ? Math.max(5, Math.round(sec / 5) * 5) + ' сек' : Math.round(sec / 60) + ' мин'; };
function setBanner(kind, title, sub) { $('banner').className = 'banner' + (kind ? ' ' + kind : ''); $('bTitle').textContent = title; $('bSub').textContent = sub; }
function setBadge(kind, text) { const b = $('sBadge'); b.className = 'badge' + (kind ? ' ' + kind : ''); b.textContent = text; b.hidden = !text; }
let ppoTok = 0, policy = null;
function getPolicy() { if (!policy) { const bin = atob(PPO_W), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); policy = new PPOPolicy(u.buffer, PPO_OFF); } return policy; }
function runPPO() {
  const tok = ppoTok; st.ppo = {busy: true, p: 0}; ui(); draw();
  setTimeout(() => {
    if (tok !== ppoTok) return;
    const ep = AG.episode(getPolicy(), st.pos, st.fires, {seed: 17 + st.attempt * 7919 + (st.pos % 9973), stochastic: st.stoch});
    (function step() { if (tok !== ppoTok) return; const done = ep.run(150); st.ppo.p = ep.S.t / 300;
      if (!done) { ui(); setTimeout(step, 0); return; } finishPPO(ep); })();
  }, 30);
}
function ppoSteps(route, R) { const p = route.path, out = [{kind: 'walk', text: 'Старт: ' + (floorOf(p[0]) + 1) + ' этаж' + (roomAt(p[0]) ? ', ' + roomAt(p[0]) : ''), meters: 0, cell: p[0], from: 0}];
  for (let i = 1; i < p.length; i++) if (floorOf(p[i]) !== floorOf(p[i - 1])) out.push({kind: 'stairs', text: 'Спуск по лестнице на ' + (floorOf(p[i]) + 1) + ' этаж', meters: 6, cell: p[i - 1], from: i - 1});
  out.push({kind: 'exit', text: route.ok ? 'Выход. Агент на улице' : (R.result === 'Fire' ? 'Агент попал в огонь' : 'Агент остановился: время вышло'), meters: Math.round(R.metres), cell: p[p.length - 1], from: p.length - 1}); return out; }
function finishPPO(ep) {
  const R = ep.R, path = []; for (const [x, z] of R.traj) { const c = AG.cellOf(x, z); if (c >= 0 && path[path.length - 1] !== c) path.push(c); }
  if (!path.length) path.push(st.pos);
  const dj = findRoute(st.pos, {fires: st.fires}); const route = {path, meters: Math.round(R.metres), stairs: R.stairs, maxSmoke: R.maxSmoke, exit: path[path.length - 1], ok: R.result === 'Success', seconds: R.seconds};
  st.route = route; st.steps = ppoSteps(route, R); st.ppo = {busy: false, R, dj}; hz = {smoke: ep.S.hz.smoke, fire: ep.S.hz.fire}; ui(); draw();
}
function recalc() {
  hz = hazardMaps(st.fires); st.route = null; st.steps = []; st.ppo = null; ppoTok++;
  if (st.mode === 'crowd') { cInit(); return; }
  if (st.pos == null) return ui();
  if (st.mode === 'ppo') return runPPO();
  st.route = findRoute(st.pos, {fires: st.fires, accessible: st.mode === 'access'});
  if (st.route) st.steps = steps(st.route); ui();
}
function exitName(e) { return roomAt(e) || 'Выход ' + (exits.indexOf(e) + 1); }
function ui() {
  const r = st.route, f = st.pos != null ? floorOf(st.pos) : null;
  $('floorTxt').textContent = (st.floor + 1) + ' этаж';
  $('chipEvac').setAttribute('aria-pressed', st.mode === 'evac'); $('chipAcc').setAttribute('aria-pressed', st.mode === 'access'); $('chipPpo').setAttribute('aria-pressed', st.mode === 'ppo'); $('chipCrowd').setAttribute('aria-pressed', st.mode === 'crowd');
  $('sheet').hidden = st.mode === 'crowd'; $('crowdSheet').hidden = st.mode !== 'crowd'; if (st.mode === 'crowd') { cUI(); }
  $('lbStochTxt').textContent = 'Нейросеть: ' + (st.stoch ? 'со случайностью' : 'без случайности'); $('lbRetry').disabled = st.mode !== 'ppo';
  $('lbLabelsTxt').textContent = 'Названия комнат: ' + (st.labels ? 'вкл' : 'выкл'); $('lbClearTxt').textContent = 'Убрать очаги' + (st.fires.length ? ' (' + st.fires.length + ')' : ''); $('lbClear').disabled = !st.fires.length;
  if (st.mode === 'crowd') { setBanner(st.fires.length ? 'warn' : '', 'Симуляция толпы', st.crowd.sim && st.crowd.sim.t > 0 ? 'Красным показаны места, где люди стоят в очереди' : 'Люди размещены случайно по всем этажам'); let h = st.placing ? 'Нажмите на карту, где горит' : ''; $('hint').hidden = !h; $('hintText').textContent = h; $('hintBtn').hidden = !st.placing; return; }
  const nav = st.nav; $('stepsBtn').disabled = !r || !!nav; $('goBtn').disabled = !r && !nav;
  $('goTxt').textContent = nav ? (nav.done ? 'Готово' : 'Остановить') : 'Начать навигацию';
  let hint = st.placing ? 'Нажмите на карту, где горит' : (st.pos == null ? st.hint : ''); $('hint').hidden = !hint; $('hintText').textContent = hint; $('hintBtn').hidden = !st.placing;
  if (nav && r) { const left = st.mode === 'ppo' ? Math.max(0, (r.path.length - 1 - nav.i)) : Math.max(0, r.meters - nav.walked), cur = [...st.steps].reverse().find(s => s.from <= Math.floor(nav.i)) || st.steps[0];
    if (nav.done && r.ok === false) { setBanner('bad', 'Агент остановился', 'Нейросеть не дошла до выхода'); $('sTitle').textContent = 'Выход не достигнут'; $('sSub').textContent = 'Здесь путь агента закончился'; setBadge('bad', 'Не дошла'); }
    else if (nav.done) { setBanner('', 'Вы вышли из здания', 'Эвакуация завершена'); $('sTitle').textContent = 'Выход достигнут'; $('sSub').textContent = exitName(r.exit); setBadge('', 'Вы в безопасности'); }
    else { setBanner(st.fires.length ? 'warn' : '', 'Идёт навигация', 'Следуйте по зелёной линии'); $('sTitle').textContent = cur.text; $('sTitle').style.fontSize = '19px'; $('sSub').textContent = st.mode === 'ppo' ? 'Путь агента: ' + Math.round(100 * nav.i / Math.max(1, r.path.length - 1)) + '%' : 'Осталось ' + Math.round(left) + ' м, около ' + fmtTime(left); setBadge('', ''); }
    return; }
  $('sTitle').style.fontSize = '';
  if (st.pos == null) { setBanner('', 'Укажите, где вы', 'Нажмите на карту: точку в коридоре или аудитории'); $('sTitle').textContent = '— · —'; $('sSub').textContent = 'Маршрут появится после выбора места'; setBadge('', ''); return; }
  if (st.mode === 'ppo' && st.ppo) {
    const P = st.ppo; $('sTitle').style.fontSize = '';
    if (P.busy) { setBanner('', 'Нейросеть ведёт агента', 'Считаю путь, пока не выйдет или не кончится время'); $('sTitle').textContent = 'Считаю… ' + Math.round(P.p * 100) + '%'; $('sSub').textContent = 'Модель SafeRouteENU7, шаг 0,1 с'; setBadge('', ''); $('goBtn').disabled = true; $('stepsBtn').disabled = true; return; }
    const R = P.R, dj = P.dj, cmp = dj ? 'Дейкстра: ' + fmtTime(dj.meters) + ' · ' + dj.meters + ' м' : 'Дейкстра: пути нет';
    const sec = Math.round(R.seconds);
    if (R.result === 'Success') { setBanner(st.fires.length ? 'warn' : '', 'Нейросеть нашла выход', 'Модель PPO прошла весь путь сама'); $('sTitle').textContent = sec + ' сек · ' + Math.round(R.metres) + ' м'; $('sSub').textContent = cmp; setBadge(R.maxSmoke > .02 ? 'warn' : '', R.maxSmoke > .02 ? 'Шла через дым' : 'Дошла до выхода'); }
    else { const why = R.result === 'Fire' ? 'Агент зашёл в огонь' : 'Время вышло: агент застрял или ходит по кругу'; setBanner('bad', 'Нейросеть не нашла выход', why); $('sTitle').textContent = 'Не дошла · ' + sec + ' сек'; $('sSub').textContent = 'Прошла ' + Math.round(R.metres) + ' м · ' + cmp; setBadge('bad', R.result === 'Fire' ? 'Огонь' : 'Застряла'); }
    $('goTxt').textContent = 'Показать путь'; return; }
  if (!r) { const acc = st.mode === 'access' && f > 0;
    setBanner('bad', acc ? 'Нужен лифт' : 'Безопасного пути нет', acc ? 'Лифты пока не заданы в данных здания' : 'Огонь перекрыл все выходы от этого места');
    $('sTitle').textContent = 'Нет маршрута'; $('sSub').textContent = acc ? 'Без лестниц можно выйти только с 1 этажа' : 'Выберите другое место или уберите очаг'; setBadge('bad', 'Пути нет'); return; }
  if (r.path.length === 1) { setBanner('', 'Вы у выхода', exitName(r.exit)); $('sTitle').textContent = '0 м'; $('sSub').textContent = 'Выход рядом'; setBadge('', 'Безопасно'); $('goBtn').disabled = true; $('stepsBtn').disabled = true; return; }
  const smoky = r.maxSmoke > .02;
  setBanner(st.fires.length ? 'warn' : '', smoky ? 'Путь идёт через дым' : (st.fires.length ? 'Маршрут обходит очаг огня' : 'Безопасный маршрут построен'), smoky ? 'Другого пути нет, двигайтесь быстро' : 'Маршрут к ближайшему выходу');
  $('sTitle').textContent = fmtTime(r.meters) + ' · ' + r.meters + ' м'; $('sSub').textContent = 'К выходу: ' + exitName(r.exit) + (r.stairs ? ' · лестниц: ' + r.stairs : '');
  setBadge(smoky ? 'warn' : '', smoky ? 'Есть дым' : 'Безопасный маршрут');
}
const CHECK = '';
function buildFloorPop() { const p = $('floorPop'); p.innerHTML = '';
  for (let f = NF - 1; f >= 0; f--) { const b = document.createElement('button'); b.setAttribute('role', 'option'); b.textContent = (f + 1) + ' этаж'; if (st.mode === 'crowd' && st.crowd.sim) { const q = document.createElement('em'); q.style.cssText = 'margin-left:auto;font-style:normal;color:var(--muted);font-size:12.5px'; q.textContent = cFloor()[f] + ' чел.'; b.appendChild(q); } if (f === st.floor) b.setAttribute('aria-current', 'true');
    if (st.mode !== 'crowd' && st.pos != null && floorOf(st.pos) === f) { const d = document.createElement('span'); d.className = 'dot'; d.title = 'Вы здесь'; b.appendChild(d); }
    b.onclick = () => { st.floor = f; p.hidden = true; buildFloorPop(); ui(); draw(); }; p.appendChild(b); } }
function showSteps() { const ol = $('stepsList'); ol.innerHTML = ''; st.steps.forEach((s, i) => { const li = document.createElement('li'); li.innerHTML = '<i>' + (s.kind === 'exit' ? '✓' : i + 1) + '</i><span></span><em></em>'; li.children[1].textContent = s.text; li.children[2].textContent = s.meters ? s.meters + ' м' : ''; ol.appendChild(li); }); $('stepsDrawer').hidden = false; }

/* ---------- navigation ---------- */
let last = 0;
function startNav() { if (!st.route || st.route.path.length < 2) return; st.nav = {i: 0, walked: 0, done: false, pause: 0}; st.floor = floorOf(st.route.path[0]); fit(st.floor); centerOn(st.route.path[0], Math.max(V().s, 13)); $('floorPop').hidden = $('layerPop').hidden = true; ui(); last = performance.now(); requestAnimationFrame(tick); }
function stopNav() { st.nav = null; ui(); draw(); }
function tick(now) { const n = st.nav; if (!n || n.done) return; const dt = Math.min(.05, (now - last) / 1000); last = now; const p = st.route.path;
  if (n.pause > 0) n.pause -= dt; else { const speed = st.mode === 'ppo' ? Math.max(5, Math.min(30, p.length / 20)) : 5; const i = Math.floor(n.i), cur = p[i], nxt = p[Math.min(i + 1, p.length - 1)];
    if (i >= p.length - 1) { n.done = true; n.i = p.length - 1; n.walked = st.route.meters; ui(); draw(); return; }
    if (floorOf(cur) !== floorOf(nxt)) { n.i = i + 1; n.walked += STAIR_COST; n.pause = .7; st.floor = floorOf(nxt); if (!views[st.floor]) fit(st.floor); centerOn(nxt, Math.max(V().s, 13)); ui(); }
    else { n.i += speed * dt; n.walked += speed * dt; const j = Math.floor(n.i); if (j > i && floorOf(p[Math.min(j, p.length-1)]) !== floorOf(cur)) n.i = i + 1; } }
  const [px, py] = navPt(), v = V(), tx = cw / 2 - px * v.s, ty = ch / 2 - (S - 1 - py + .0) * v.s - v.s * 0; v.tx += (tx - v.tx) * .12; v.ty += (ty - v.ty) * .12;
  if (Math.floor(n.i) !== n.lastI) { n.lastI = Math.floor(n.i); ui(); } draw(); requestAnimationFrame(tick); }

/* ---------- crowd ---------- */
const CT = st.crowd; let cRaf = 0, cLast = 0;
function cFloor() { const a = new Array(NF).fill(0), Z = CT.sim; if (Z) for (let i = 0; i < Z.n; i++) if (Z.state[i] === 0 || Z.state[i] === 2) a[floorOf(Z.cell[i])]++; return a; }
function cInit() { cStop(); CT.cmp = null; CT.bn = 0; CT.sim = CROWD.create(CT.n, {seed: 7, fires: st.fires, closed: CT.closed, balance: CT.balance}); $('crowdDrawer').hidden = true; ui(); buildFloorPop(); }
function cStop() { CT.running = false; cancelAnimationFrame(cRaf); }
function fmtMin(s) { s = Math.round(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function cUI() { const Z = CT.sim; if (!Z) return; const left = Z.n - Z.out - Z.stuck;
  $('cTitle').textContent = 'Эвакуировано ' + Z.out + ' из ' + Z.n; $('cSub').textContent = (Z.done ? 'Готово за ' : 'Прошло ') + fmtMin(Z.t) + (Z.done ? '' : ' · в здании ' + left + ' чел.') + (Z.stuck ? ' · отрезаны огнём: ' + Z.stuck : '');
  $('cBadge').textContent = Z.done ? (Z.stuck ? 'Не все вышли' : 'Все вышли') : (CT.running ? 'Идёт' : (Z.t > 0 ? 'Пауза' : 'Готово к запуску')); $('cBadge').className = 'badge' + (Z.done && Z.stuck ? ' bad' : '');
  $('cBar').style.width = (100 * Z.out / Z.n) + '%'; $('cN').textContent = CT.n; $('cRange').value = CT.n; $('cRange').disabled = Z.t > 0;
  $('cGo').textContent = Z.done ? 'Итоги' : (CT.running ? 'Пауза' : (Z.t > 0 ? 'Продолжить' : 'Запустить')); $('cSpeed').textContent = '×' + CT.speed; $('cBal').setAttribute('aria-pressed', CT.balance); $('cBal').disabled = Z.t > 0;
  const ex = $('cExits'); if (!ex.children.length) exits.forEach((e, k) => { const b = document.createElement('button'); b.className = 'exb'; b.onclick = () => { if (CT.sim.t > 0) return; CT.closed[k] = !CT.closed[k]; cInit(); draw(); }; ex.appendChild(b); });
  exits.forEach((e, k) => { const b = ex.children[k]; b.setAttribute('aria-pressed', CT.closed[k]); b.disabled = Z.t > 0; b.innerHTML = '<b>Выход ' + (k + 1) + '</b>' + (CT.closed[k] ? 'закрыт' : Z.exitCount[k] + ' чел.'); b.title = roomAt(e) || ''; }); }
function cLoop(now) { if (!CT.running) return; if (!CT.bn && CT.sim.t > 0) { CT.bn = 1; ui(); } const Z = CT.sim, dt = Math.min(.05, (now - cLast) / 1000); cLast = now; let sim = dt * CT.speed;
  while (sim > 0 && !Z.done) { const d = Math.min(.25, sim); Z.step(d); sim -= d; }
  cUI(); draw(); if (Z.done) { CT.running = false; cUI(); buildFloorPop(); showReport(); return; } cRaf = requestAnimationFrame(cLoop); }
function cGo() { const Z = CT.sim; if (Z.done) return showReport(); if (CT.running) { cStop(); cUI(); return; } CT.running = true; $('floorPop').hidden = $('layerPop').hidden = true; cLast = performance.now(); ui(); cRaf = requestAnimationFrame(cLoop); }
$('cGo').onclick = cGo; $('cReset').onclick = () => { cInit(); draw(); };
$('cRange').oninput = e => { CT.n = +e.target.value; $('cN').textContent = CT.n; }; $('cRange').onchange = () => { cInit(); draw(); };
$('cBal').onclick = () => { CT.balance = !CT.balance; cInit(); draw(); };
$('cSpeed').onclick = () => { CT.speed = CT.speed === 10 ? 30 : CT.speed === 30 ? 100 : 10; cUI(); };
function spotName(cell) { let best = null, bd = 99; const r = (cell / W) | 0, x = cell % W;
  for (const c of CROWD.controlled) { if (floorOf(c) !== floorOf(cell)) continue; const d = Math.abs(c % W - x) + Math.abs(((c / W) | 0) - r); if (d < bd) { bd = d; best = c; } }
  const room = roomAt(cell); let what = room || 'коридор';
  if (best != null && bd <= 4) { const t = grid[best]; what = t === T.EXIT ? 'выход ' + (exits.indexOf(best) + 1) : CROWD.stairDown.has(best) ? 'лестница' : t === T.TURN ? 'вертушки' : 'дверь' + (room ? ' · ' + room : ''); }
  return (floorOf(cell) + 1) + ' этаж, ' + what; }
function curve(series, T) { const w = 320, h = 110, p = 22, mx = Math.max(T, 1), n = series[series.length - 1][1] || 1;
  const pts = series.map(([t, o]) => [p + (w - p - 6) * t / mx, h - p + 6 - (h - p - 4) * o / n]); let s = '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Сколько людей вышло со временем"><path d="M' + p + ' ' + (h - p + 6) + 'H' + (w - 6) + '" stroke="var(--line)"/>';
  s += '<path d="M' + pts.map(q => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L') + '" fill="none" stroke="var(--brand)" stroke-width="2.4" stroke-linejoin="round"/>';
  s += '<text x="' + p + '" y="' + (h - 4) + '" font-size="10" fill="var(--muted)">0</text><text x="' + (w - 6) + '" y="' + (h - 4) + '" font-size="10" text-anchor="end" fill="var(--muted)">' + fmtMin(mx) + '</text><text x="' + p + '" y="10" font-size="10" fill="var(--muted)" text-anchor="end">' + n + '</text></svg>'; return s; }
function showReport() { const Z = CT.sim, R = Z.summary(), el = $('cReport'); const esc = s => String(s).replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[c]));
  let h = '<div class="rep">';
  h += '<table><tr><td>Половина вышла за</td><td>' + (R.t50 != null ? fmtMin(R.t50) : '—') + '</td></tr><tr><td>90% вышли за</td><td>' + (R.t90 != null ? fmtMin(R.t90) : '—') + '</td></tr><tr><td>Все вышли за</td><td>' + (R.t100 != null ? fmtMin(R.t100) : '—') + '</td></tr><tr><td>Среднее стояние в очередях</td><td>' + Math.round(R.avgWait) + ' с</td></tr><tr><td>Дольше всех стоял</td><td>' + Math.round(R.maxWait) + ' с</td></tr><tr><td>Шли через дым</td><td>' + R.exposed + ' чел.</td></tr>' + (R.stuck ? '<tr><td>Отрезаны огнём</td><td>' + R.stuck + ' чел.</td></tr>' : '') + '</table>';
  h += '<h4>Кто через какой выход вышел</h4><table>'; const mxc = Math.max(1, ...R.exitCount); exits.forEach((e, k) => { h += '<tr><td>Выход ' + (k + 1) + (roomAt(e) ? ' · ' + esc(roomAt(e)) : '') + (CT.closed[k] ? ' (закрыт)' : '') + '<div class="xb" style="width:' + (100 * R.exitCount[k] / mxc) + '%"></div></td><td>' + R.exitCount[k] + (CT.closed[k] ? '' : ' · очередь до ' + R.queuePeak[k]) + '</td></tr>'; }); h += '</table>';
  h += '<h4>Где образовались заторы</h4>'; if (R.spots.length) { h += '<table>'; R.spots.forEach(s => { h += '<tr><td>' + esc(spotName(s.cell)) + '</td><td>' + Math.round(s.seconds / 60) + ' чел.·мин</td></tr>'; }); h += '</table>'; } else h += '<p>Заметных заторов нет.</p>';
  h += '<h4>Сколько вышло со временем</h4>' + curve(Z.series, Z.t);
  h += '<h4>Сравнение</h4><div class="cmp" id="cCmp">Считаю…</div>';
  h += '<p class="note">Допущения: каждый выход, дверь и проход считаются шириной 1 м и пропускают 1,3 чел/с (вертушка 0,7, лестница 1,0). Скорость зависит от плотности. Дым постоянный, огонь не растёт, люди сразу начинают идти. Это сравнение сценариев, а не точный прогноз.</p></div>';
  el.innerHTML = h; $('crowdDrawer').hidden = false;
  setTimeout(() => { const alt = CROWD.create(CT.n, {seed: 7, fires: st.fires, closed: CT.closed, balance: !CT.balance}); while (!alt.done && alt.t < 2400) alt.step(.25); const A = alt.summary(), mine = R.t100, o = A.t100, nb = CT.balance ? R : A, nn = CT.balance ? A : R;
    const box = $('cCmp'); if (!box) return; if (mine == null || o == null) { box.textContent = 'Часть людей не вышла, сравнить время нельзя.'; return; }
    box.textContent = 'По ближайшему выходу: ' + fmtMin(nn.t100) + '. С распределением по выходам: ' + fmtMin(nb.t100) + (nn.t100 > nb.t100 ? ' (на ' + Math.round(100 * (nn.t100 - nb.t100) / nn.t100) + '% быстрее).' : '.'); }, 30); }

/* ---------- input ---------- */
const ptrs = new Map(); let moved = 0, tapStart = 0;
wrap.addEventListener('pointerdown', e => { if (e.target.closest('.fab,.floorpill,.pop,.hint')) return; wrap.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, {x: e.offsetX, y: e.offsetY}); moved = 0; tapStart = performance.now(); $('floorPop').hidden = $('layerPop').hidden = true; });
wrap.addEventListener('pointermove', e => { const p = ptrs.get(e.pointerId); if (!p) return; const v = V();
  if (ptrs.size === 1) { v.tx += e.offsetX - p.x; v.ty += e.offsetY - p.y; moved += Math.abs(e.offsetX - p.x) + Math.abs(e.offsetY - p.y); }
  else if (ptrs.size === 2) { const o = [...ptrs.entries()].find(([id]) => id !== e.pointerId)[1]; const d0 = Math.hypot(p.x - o.x, p.y - o.y), d1 = Math.hypot(e.offsetX - o.x, e.offsetY - o.y); zoomAt((e.offsetX + o.x) / 2, (e.offsetY + o.y) / 2, d1 / (d0 || 1)); moved = 99; }
  p.x = e.offsetX; p.y = e.offsetY; draw(); });
const endp = e => { const was = ptrs.has(e.pointerId); ptrs.delete(e.pointerId); if (was && e.type === 'pointerup' && ptrs.size === 0 && moved < 6 && performance.now() - tapStart < 600) tap(e.offsetX, e.offsetY); };
wrap.addEventListener('pointerup', endp); wrap.addEventListener('pointercancel', endp);
wrap.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, e.deltaY < 0 ? 1.15 : 1 / 1.15); draw(); }, {passive: false});
function zoomAt(x, y, k) { const v = V(), s2 = Math.min(40, Math.max(3, v.s * k)), q = s2 / v.s; v.tx = x - (x - v.tx) * q; v.ty = y - (y - v.ty) * q; v.s = s2; }
function tap(x, y) { if (st.nav) return; const cell = cellAt(x, y); if (cell < 0) return; const t = grid[cell];
  if (!walkable(cell)) { toast(t === T.FURN ? 'Здесь мебель. Выберите свободное место.' : 'Здесь стена. Выберите точку в коридоре или аудитории.'); return; }
  if (st.mode === 'crowd' && !st.placing) return;
  if (st.placing) { st.placing = false; if (!st.fires.includes(cell)) st.fires.push(cell); recalc(); draw(); return; }
  st.pos = cell; recalc(); buildFloorPop(); draw(); }
let tt; function toast(m) { const h = $('hint'); $('hintText').textContent = m; h.hidden = false; $('hintBtn').hidden = true; clearTimeout(tt); tt = setTimeout(ui, 2200); }

/* ---------- wiring ---------- */
$('chipEvac').onclick = () => { cStop(); st.mode = 'evac'; recalc(); draw(); }; $('chipAcc').onclick = () => { cStop(); st.mode = 'access'; recalc(); draw(); }; $('chipPpo').onclick = () => { cStop(); st.mode = 'ppo'; recalc(); draw(); };
$('chipCrowd').onclick = () => { cStop(); st.mode = 'crowd'; if (st.nav) stopNav(); recalc(); draw(); };
$('lbStoch').onclick = () => { st.stoch = !st.stoch; ui(); if (st.mode === 'ppo') { recalc(); draw(); } }; $('lbRetry').onclick = () => { st.attempt++; $('layerPop').hidden = true; recalc(); draw(); };
$('floorBtn').onclick = () => { buildFloorPop(); $('layerPop').hidden = true; $('floorPop').hidden = !$('floorPop').hidden; };
$('layersBtn').onclick = () => { $('floorPop').hidden = true; $('layerPop').hidden = !$('layerPop').hidden; };
$('lbLabels').onclick = () => { st.labels = !st.labels; ui(); draw(); };
$('lbFire').onclick = () => { st.placing = true; $('layerPop').hidden = true; ui(); }; $('hintBtn').onclick = () => { st.placing = false; ui(); };
$('lbClear').onclick = () => { st.fires = []; $('layerPop').hidden = true; recalc(); draw(); };
$('locBtn').onclick = () => { if (st.pos == null) { fit(st.floor); draw(); return; } st.floor = floorOf(st.pos); if (!views[st.floor]) fit(st.floor); centerOn(st.pos, Math.max(V().s, 13)); buildFloorPop(); ui(); draw(); };
$('goBtn').onclick = () => { if (st.nav) stopNav(); else startNav(); };
const QR = qrPoints();
function applyHash() { const m = /^#qr-(\d+)-(\d+)-(\d+)$/.exec(location.hash); if (!m) return; const f = +m[1] - 1, r = +m[2], c = +m[3]; if (f < 0 || f >= NF || r < 0 || r >= S || c < 0 || c >= W) return;
  const cell = (f * S + r) * W + c; if (!walkable(cell)) return; if (st.nav) stopNav(); const p = QR.find(q => q.cell === cell);
  st.pos = cell; st.floor = f; if (!views[f]) fit(f); recalc(); buildFloorPop(); centerOn(cell, Math.max(V().s, 13)); draw();
  $('stepsDrawer').hidden = $('qrDrawer').hidden = $('aboutDrawer').hidden = true; toast('Метка считана: ' + (f + 1) + ' этаж' + (p ? ', ' + p.label : '')); }
function showQr() { const ol = $('qrList'); ol.innerHTML = ''; let lf = -1;
  QR.forEach(q => { if (q.f !== lf) { lf = q.f; const h = document.createElement('li'); h.style.cssText = 'font-weight:700;padding:14px 0 6px;border:0'; h.textContent = (q.f + 1) + ' этаж'; ol.appendChild(h); }
    const li = document.createElement('li'); li.innerHTML = '<span></span><button class="close">Считать</button>'; li.children[0].textContent = q.label; li.children[1].onclick = () => { if (location.hash === '#' + q.id) applyHash(); else location.hash = q.id; }; ol.appendChild(li); });
  $('qrDrawer').hidden = false; $('layerPop').hidden = true; }
window.addEventListener('hashchange', applyHash); $('lbQr').onclick = showQr;
$('stepsBtn').onclick = showSteps; $('infoBtn').onclick = () => { $('aboutDrawer').hidden = false; };
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => { $('crowdDrawer').hidden = $('stepsDrawer').hidden = $('aboutDrawer').hidden = $('qrDrawer').hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('stepsDrawer').hidden = $('aboutDrawer').hidden = $('floorPop').hidden = $('layerPop').hidden = true; st.placing = false; ui(); } });
function resize() { const r = wrap.getBoundingClientRect(); const first = !cw; dpr = window.devicePixelRatio || 1; cw = Math.round(r.width); ch = Math.round(r.height); cv.width = cw * dpr; cv.height = ch * dpr;
  if (first) { for (let f = 0; f < NF; f++) fit(f); } else for (const f in views) if (+f !== st.floor) delete views[f]; draw(); }
new ResizeObserver(resize).observe(wrap);
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', draw);
recalc(); buildFloorPop(); resize(); applyHash();
})();
