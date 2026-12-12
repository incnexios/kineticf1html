/* KINETIC estimator add-on. All values are ESTIMATES unless feed channels 46/47 exist.
   INSTALL: add this one line just before </body>, after your main <script>:
     <script src="/ee-addon.js"></script>                                             */
(() => {
  // Tunable assumptions
  const MASS = 808, CDA = {corner: 1.35, straight: 1.00}, ICE_WHEEL = 370, CRR = 0.015, RHO = 1.18;
  const ES = 4.0, RECHARGE = 8.5;   // MJ
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const stdCap = v => v < 340 ? Math.min(350, 1800 - 5 * v) : v < 345 ? 6900 - 20 * v : 0;
  const cars = {}, pos = {};
  const car = n => cars[n] || (cars[n] = {w: [], soc: ES / 2, harv: 0, net: 0, bias: 0, lap: null, lapT: 0,
    dirty: true, elig: false, gap: null, prevGap: null, usual: {}, zone: new Set(), run: [], runStart: 0,
    hits: 0, out: {mode: '—', ot: false, sm: false, dP: 0, soc: null}});
  const neutralised = () => ['4','5','6','7'].includes(String((ks.track || {}).Status ?? (state.TrackStatus || {}).Status ?? ''));

  function cellAt(n, t){            // ~100 m square the car was in
    let best = null, d = 1000;
    for (const p of pos[n] || []){ const x = Math.abs(p.t - t); if (x < d){ d = x; best = p; } }
    return best ? Math.round(best.x / 1000) + ',' + Math.round(best.y / 1000) : null;
  }
  function slope(w){                // least-squares acceleration, m/s²
    const mt = w.reduce((s, p) => s + p.t, 0) / w.length, mv = w.reduce((s, p) => s + p.v, 0) / w.length;
    let a = 0, b = 0;
    for (const p of w){ a += (p.t - mt) * (p.v - mv); b += (p.t - mt) ** 2; }
    return b ? a / b / 3.6 * 1000 : 0;
  }
  function newLap(c, t, lap, gap){
    const secs = (t - c.lapT) / 1000;
    // Energy balance: over a clean race lap, deploy and recovery roughly cancel. Correct the model's bias.
    if (!c.dirty && secs > 50 && secs < 180) c.bias = clamp(c.bias + 0.25 * c.net * 1000 / secs, -150, 150);
    c.lap = lap; c.lapT = t; c.net = 0; c.harv = 0; c.dirty = false;
    c.elig = gap <= 1;              // approximation: real detection point differs by circuit
    c.prevGap = c.gap; c.gap = gap;
  }
  function step(n, t, ch, r){
    const c = car(n), prev = c.w[c.w.length - 1];
    if (prev && t <= prev.t) return;
    const g = r && r.pos > 1 ? bGap(r.interval) : NaN, gap = isNaN(g) ? 99 : g;
    const s = {t, v: ch['2'] || 0, thr: ch['4'] || 0, brk: ch['5'] > 0, gear: ch['3']};
    const dt = prev ? (t - prev.t) / 1000 : 0;
    if (dt > 2){ c.w = []; c.dirty = true; }
    c.w.push(s); while (c.w.length > 2 && t - c.w[0].t > 900) c.w.shift();
    if (r && r.laps != null && r.laps !== c.lap) newLap(c, t, r.laps, gap);
    const sc = neutralised(); if (sc || (r && r.pit)) c.dirty = true;

    const cell = cellAt(n, t), full = s.thr >= 98 && !s.brk;
    if (full){ if (!c.runStart) c.runStart = t; if (cell && t - c.runStart > 500) c.run.push(cell); }
    else { if (!sc && c.runStart && t - c.runStart >= 4000) c.run.forEach(k => c.zone.add(k)); c.run = []; c.runStart = 0; }
    const sm = ch['46'] != null ? ch['46'] === 1 : !sc && full && c.zone.has(cell);

    if (c.w.length < 3 || dt <= 0 || dt > 2 || s.v < 100) return;
    const v = s.v / 3.6, inertial = MASS * slope(c.w) * v / 1000;
    const drag = 0.5 * RHO * (sm ? CDA.straight : CDA.corner) * (gap < 1.5 ? 0.92 : 1) * v ** 3 / 1000;
    let ers = 0, mode = sm ? 'STRAIGHT' : '—';

    if (full && !c.w.some(p => p.gear !== s.gear)){
      ers = clamp(inertial + drag + CRR * MASS * 9.81 * v / 1000 - ICE_WHEEL - c.bias, -350, 350);
      const usual = cell ? c.usual[cell] : undefined;
      c.hits = !sc && c.elig && s.v >= 305 && ers > stdCap(s.v) + 60 ? c.hits + 1 : 0;
      if (c.hits >= 3) mode = 'OVERTAKE';
      else if (!sc && usual !== undefined && ers - usual > 120 && ers > 200) mode = 'BOOST';
      else if (ers < -80) mode = 'CLIP';
      if (cell && gap > 2 && !sc) c.usual[cell] = usual === undefined ? ers : 0.8 * usual + 0.2 * ers;
    } else if (s.brk){
      ers = -clamp(-inertial - drag, 0, 350);
    }
    if (ch['47'] === 1) mode = 'OVERTAKE';

    let e = ers * dt / 1000;        // MJ, positive = deploying
    if (e < 0){ e = -Math.min(-e, Math.max(0, RECHARGE + (c.elig ? 0.5 : 0) - c.harv)); c.harv -= e; }
    c.net += e;
    c.soc = clamp(c.soc - e, 0, ES);
    c.out = {mode, ot: mode === 'OVERTAKE', sm, dP: ers, soc: Math.round(c.soc / ES * 100)};
  }

  // ---- direct input for replay ----
  window.KEE = {
    positions(list){ for (const p of list){ const h = pos[p.n] || (pos[p.n] = []); h.push(p); if (h.length > 100) h.shift(); } },
    samples(list){ const rows = new Map(buildRows().map(r => [String(r.num), r])); for (const s of list) step(s.n, s.t, s.ch, rows.get(s.n)); },
    reset(){ for (const k in cars) delete cars[k]; for (const k in pos) delete pos[k]; }
  };

  // ---- hook into the page ----
  const get = n => car(String(n)).out;
  OTM.feed = n => get(n);                       // HUD badge now uses this estimator

  const oldPos = decodePositionBlob;
  decodePositionBlob = b64 => {
    oldPos(b64);
    try { for (const f of inflateBlob(b64).Position){ const t = sessIso(f.Timestamp);
      for (const n in f.Entries){ const h = pos[n] || (pos[n] = []); h.push({t, x: f.Entries[n].X, y: f.Entries[n].Y}); if (h.length > 100) h.shift(); } } } catch(e){}
  };
  const oldCar = decodeCarDataBlob;
  decodeCarDataBlob = b64 => {
    oldCar(b64);
    try {
      const rows = new Map(buildRows().map(r => [String(r.num), r]));
      for (const f of inflateBlob(b64).Entries){ const t = sessIso(f.Utc);   // every sample, own timestamp
        for (const n in f.Cars) step(n, t, f.Cars[n].Channels || {}, rows.get(n)); }
    } catch(e){ console.warn('estimator', e); }
  };

  // Timing tower: the dead DRS pill becomes mode + battery
  const SHORT = {OVERTAKE: 'OT', BOOST: 'BST', STRAIGHT: 'SM', CLIP: 'CLIP'};
  const oldTiming = renderTiming;
  renderTiming = () => {
    oldTiming();
    document.querySelectorAll('#timingList .trow').forEach(row => {
      const p = row.querySelector('.drspill'), o = get(row.dataset.num); if (!p) return;
      p.textContent = o.soc == null ? '—' : (SHORT[o.mode] ? SHORT[o.mode] + ' ' : '') + '~' + o.soc + '%';
      p.classList.toggle('open', o.ot || o.mode === 'BOOST');
      p.title = 'Estimated mode and battery';
    });
  };

  // Battles: battery comparison and pass rating (simple heuristic, not a probability)
  const oldBattles = renderBattles;
  renderBattles = () => {
    oldBattles();
    const body = document.querySelector('#bBody tbody'), cur = findBattles().find(b => b.position === BT.sel);
    if (!body || !cur) return;
    const a = car(String(cur.ahead.num)), b = car(String(cur.behind.num));
    const closing = b.prevGap < 30 && b.gap < 30 && b.prevGap != null ? b.prevGap - b.gap : 0;
    const edge = a.out.soc == null || b.out.soc == null ? 0 : b.out.soc - a.out.soc;
    const score = (cur.gap <= 1 ? 2 : cur.gap <= 1.5 ? 1 : 0) + (closing > 0.2 ? 2 : closing > 0.05 ? 1 : 0) + (edge > 15 ? 1 : edge < -15 ? -1 : 0);
    const rating = neutralised() ? '—' : score >= 4 ? 'HIGH' : score >= 2 ? 'MEDIUM' : 'LOW';
    const pct = o => o.soc == null ? '-' : '~' + o.soc + '%';
    body.insertAdjacentHTML('beforeend', `<tr><td class="ml">Battery est.</td><td>${pct(a.out)}</td><td class="diff">${edge > 0 ? '+' : ''}${edge}</td><td>${pct(b.out)}</td></tr><tr><td class="ml">Pass chance</td><td colspan="3"><b>${rating}</b> · closing ${closing.toFixed(2)} s/lap</td></tr>`);
  };

  // HUD battery box (re-added whenever the HUD redraws)
  const hud = document.getElementById('tvHud');
  new MutationObserver(() => {
    const grp = hud.querySelector('.hud-grp'); if (!grp || grp.querySelector('.kee-bat')) return;
    const lead = buildRows().filter(r => r.pos < 999).sort((x, y) => x.pos - y.pos)[0];
    const o = get(selectedDriver || (lead && lead.num));
    grp.insertAdjacentHTML('beforeend', `<span class="hud-brk kee-bat" title="Estimated battery"><b>${o.soc == null ? '—' : o.soc + '%'}</b><em>BATT est.</em></span>`);
  }).observe(hud, {childList: true});
})();
