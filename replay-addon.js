/* KINETIC replay (data: OpenF1, free historical sessions). Load AFTER ee-addon.js:
     <script src="/ee-addon.js"></script>
     <script src="/replay-addon.js"></script>                                      */
(() => {
  const API = 'https://api.openf1.org/v1/', CHUNK = 120000;
  const sleep = ms => new Promise(r => setTimeout(r, ms)), hits = [];
  let queue = Promise.resolve();
  function get(path){                       // one at a time, under 3/s and 30/min
    const job = async () => {
      for (let tries = 0; tries < 4; tries++){
        while (hits.length >= 28 && Date.now() - hits[0] < 60000) await sleep(1000);
        while (hits.length >= 28) hits.shift();
        await sleep(400); hits.push(Date.now());
        const r = await fetch(API + path);
        if (r.status === 404) return [];    // OpenF1: no rows
        if (r.ok) return r.json();
        if (r.status !== 429) throw new Error('OpenF1 ' + r.status);
        await sleep(15000);
      }
      throw new Error('OpenF1 rate limit');
    };
    const p = queue.then(job); queue = p.catch(() => {}); return p;
  }
  const ms = d => sessIso(d);
  const lapTxt = s => s ? Math.floor(s / 60) + ':' + (s % 60).toFixed(3).padStart(6, '0') : '—';

  // ---- UI ----
  document.body.insertAdjacentHTML('beforeend', `
  <style>#rpBtn,#rpBox{position:fixed;right:10px;z-index:50;font:12px 'JetBrains Mono',monospace;color:var(--text);background:var(--panel);border:1px solid var(--line);border-radius:10px}
  #rpBtn{bottom:calc(68px + var(--sat-b));padding:8px 12px;cursor:pointer}
  #rpBox{bottom:calc(110px + var(--sat-b));padding:10px;width:250px;display:none;flex-direction:column;gap:7px}
  #rpBox select,#rpBox input,#rpBox button{font:inherit;padding:6px;border-radius:6px;border:1px solid var(--line);background:#1c1c22;color:var(--text)}</style>
  <button id="rpBtn">⏵ REPLAY</button>
  <div id="rpBox">
    <select id="rpYear"><option>2026</option><option>2025</option></select>
    <select id="rpRace"><option>Loading races…</option></select>
    <label>From lap <input id="rpLap" type="number" min="1" value="1" style="width:70px"></label>
    <select id="rpSpeed"><option value="1">1×</option><option value="2">2×</option><option value="5" selected>5×</option><option value="10">10×</option></select>
    <button id="rpGo">Start</button><button id="rpPause" disabled>Pause</button><button id="rpExit">Back to live</button>
    <span id="rpMsg"></span>
  </div>`);
  const $ = id => document.getElementById(id), say = t => $('rpMsg').textContent = t;
  let sessions = [], paused = false, started = false;

  async function loadRaces(){
    try {
      sessions = (await get(`sessions?year=${$('rpYear').value}&session_type=Race`))
        .filter(s => !s.is_cancelled && Date.parse(s.date_end) < Date.now() - 36e5).reverse();
      $('rpRace').innerHTML = sessions.map((s, i) => `<option value="${i}">${esc(s.country_name)} · ${esc(s.circuit_short_name)} · ${esc(s.session_name)}</option>`).join('') || '<option>No races</option>';
      say('');
    } catch(e){ say(e.message); }
  }
  $('rpBtn').onclick = () => { const b = $('rpBox'), open = b.style.display !== 'flex'; b.style.display = open ? 'flex' : 'none'; if (open && !sessions.length) loadRaces(); };
  $('rpYear').onchange = loadRaces;
  $('rpPause').onclick = () => { paused = !paused; $('rpPause').textContent = paused ? 'Resume' : 'Pause'; };
  $('rpExit').onclick = () => location.reload();
  $('rpGo').onclick = () => {
    const s = sessions[+$('rpRace').value]; if (!s || started) return;
    started = true; $('rpGo').disabled = true;
    run(s).catch(e => { say(e.message + ' (press Back to live)'); console.error(e); });
  };

  function stopLive(){
    connectMain = connectK = connectRadio = () => {};
    for (const ws of [wsMain, sockK, wsRadio]) if (ws){ ws.onopen = ws.onmessage = ws.onclose = null; ws.close(); }
    getJSON = () => Promise.reject(new Error('replay'));    // stops the timing polls
    state = {}; radioSnap = null; radioDirty = true;
    ks = {TimingData:{Lines:{}}, DriverList:{}, WeatherData:{}, SessionInfo:{}, RaceControlMessages:{Messages:[]}, drivers: []};
    for (const k in telemetry) delete telemetry[k];
    KEE.reset();
    ['dotTiming','dotMain','dotRadio'].forEach(d => setDot(d, 'off'));
  }

  async function run(s){
    say('Loading race… about 10 s');
    const k = 'session_key=' + s.session_key, data = {};
    for (const n of ['drivers','laps','position','intervals','stints','pit','race_control','weather']) data[n] = await get(n + '?' + k);
    if (!data.laps.length) throw new Error('No lap data for this race');
    const from = Math.max(1, +$('rpLap').value || 1);
    const starts = data.laps.filter(l => l.lap_number >= from && l.date_start).map(l => ms(l.date_start));
    if (!starts.length) throw new Error('No such lap');
    let clock = Math.min(...starts);
    const t0 = clock, end = ms(s.date_end) + 6e5, totalLaps = Math.max(...data.laps.map(l => l.lap_number));
    for (const n of ['position','intervals','race_control','weather']) data[n].sort((a, b) => ms(a.date) - ms(b.date));

    stopLive();
    ks.sess = {info: {Meeting: {Name: s.country_name + ' (replay)', Location: s.location, Circuit: {ShortName: s.circuit_short_name}}, Name: s.session_name}};
    state.DriverList = {};
    data.drivers.forEach(d => state.DriverList[d.driver_number] = {Tla: d.name_acronym, TeamColour: d.team_colour, RacingNumber: d.driver_number});
    circuitKey = String(s.circuit_key); TM.ensureCircuit();
    renderClock = () => { $('wClock').textContent = fmtClock(clock - t0); $('clockLbl').textContent = 'Replay'; };
    renderLap = () => {
      const l = ks.lap || {}; $('wLap').textContent = l.CurrentLap ?? '—'; $('wLapTotal').textContent = '/' + totalLaps;
      $('wLapBar').style.width = Math.min(100, (l.CurrentLap || 0) / totalLaps * 100) + '%';
    };

    // streaming car data and positions, one chunk ahead
    const iso = t => new Date(t).toISOString();
    const chunk = async a => {
      const q = `?${k}&date>=${iso(a)}&date<${iso(a + CHUNK)}`;
      const car = await get('car_data' + q), loc = await get('location' + q);
      return {to: a + CHUNK,
        car: car.map(c => ({t: ms(c.date), n: String(c.driver_number), ch: {'0': c.rpm, '2': c.speed, '3': c.n_gear, '4': c.throttle, '5': c.brake}})).sort((x, y) => x.t - y.t),
        loc: loc.filter(p => p.x || p.y).map(p => ({t: ms(p.date), n: String(p.driver_number), x: p.x, y: p.y})).sort((x, y) => x.t - y.t)};
    };
    let cur = await chunk(clock), next = chunk(cur.to), ci = 0, li = 0;
    while (ci < cur.car.length && cur.car[ci].t < clock) ci++;

    const cursor = list => { let i = 0; return (t, apply) => { while (i < list.length && ms(list[i].date) <= t) apply(list[i++]); }; };
    const posC = cursor(data.position), intC = cursor(data.intervals), rcC = cursor(data.race_control), wxC = cursor(data.weather);
    const place = {}, gaps = {}, msgs = [];
    let status = '1';

    function timing(){
      posC(clock, p => place[p.driver_number] = p.position);
      intC(clock, g => gaps[g.driver_number] = g);
      rcC(clock, m => {
        msgs.push({Utc: m.date, Lap: m.lap_number, Category: m.category, Flag: m.flag, Scope: m.scope, Sector: m.sector, Message: m.message});
        const t = String(m.message).toUpperCase();
        if (/VIRTUAL SAFETY CAR DEPLOYED/.test(t)) status = '6';
        else if (/SAFETY CAR DEPLOYED/.test(t)) status = '4';
        else if (m.flag === 'RED') status = '5';
        else if (/VIRTUAL SAFETY CAR ENDING/.test(t) || (m.scope === 'Track' && /GREEN|CLEAR/.test(m.flag))) status = '1';
      });
      wxC(clock, w => ks.WeatherData = {AirTemp: w.air_temperature, TrackTemp: w.track_temperature, Humidity: w.humidity, WindSpeed: w.wind_speed, Rainfall: w.rainfall ? 1 : 0});
      ks.track = {Status: status}; state.TrackStatus = {Status: status};
      ks.rcList = msgs; state.RaceControlMessages = {Messages: msgs};

      const done = data.laps.filter(l => l.date_start && l.lap_duration && ms(l.date_start) + l.lap_duration * 1000 <= clock);
      const fastest = f => Math.min(...done.map(l => l[f] || Infinity));
      const best = {lap: fastest('lap_duration'), 1: fastest('duration_sector_1'), 2: fastest('duration_sector_2'), 3: fastest('duration_sector_3')};
      let lead = 0; state.TimingData = {Lines: {}};
      ks.drivers = data.drivers.map(d => {
        const n = d.driver_number, mine = done.filter(l => l.driver_number === n), last = mine[mine.length - 1];
        const begun = data.laps.filter(l => l.driver_number === n && l.date_start && ms(l.date_start) <= clock);
        const laps = begun.length ? begun[begun.length - 1].lap_number : 0; lead = Math.max(lead, laps);
        const stint = data.stints.filter(x => x.driver_number === n && x.lap_start <= Math.max(1, laps)).pop();
        const pits = data.pit.filter(x => x.driver_number === n && ms(x.date) - 2000 <= clock);
        const pit = pits.some(x => clock <= ms(x.date) + (x.lane_duration || x.pit_duration || 25) * 1000);
        const quiet = begun.length && status !== '5' && clock - ms(begun[begun.length - 1].date_start) > 240000;
        state.TimingData.Lines[n] = {InPit: pit, Retired: !!quiet};
        return {num: String(n), tla: d.name_acronym, name: d.full_name, team: d.team_name, colour: d.team_colour,
          position: place[n] ?? 999, laps, stops: pits.length, gapToLeader: gaps[n]?.gap_to_leader, interval: gaps[n]?.interval,
          lastLap: lapTxt(last?.lap_duration), bestLap: mine.length ? lapTxt(Math.min(...mine.map(l => l.lap_duration))) : '—',
          sectors: [1,2,3].map(i => { const v = last?.['duration_sector_' + i]; return {
            Value: v ? v.toFixed(3) : '', Segments: last?.['segments_sector_' + i] || [],
            OverallFastest: !!v && v === best[i], PersonalFastest: !!v && v === Math.min(...mine.map(l => l['duration_sector_' + i] || Infinity))}; }),
          tyre: stint?.compound, tyreAge: stint ? (stint.tyre_age_at_start || 0) + Math.max(0, laps - stint.lap_start) : '',
          inPit: pit, retired: !!quiet};
      });
      ks.lap = {CurrentLap: lead, TotalLaps: totalLaps};
      dirty = true;
    }

    $('rpPause').disabled = false;
    let prev = performance.now(), lastTiming = 0;
    while (clock < end){
      await sleep(250);
      const now = performance.now(), speed = +$('rpSpeed').value, real = Math.min(1000, now - prev); prev = now;
      if (paused) continue;
      if (clock >= cur.to){ say('Buffering…'); cur = await next; next = chunk(cur.to); ci = li = 0; prev = performance.now(); }
      clock = Math.min(cur.to, clock + real * speed);
      if (now - lastTiming > 500){ timing(); lastTiming = now; }

      const locs = [], cars = [];
      while (li < cur.loc.length && cur.loc[li].t <= clock) locs.push(cur.loc[li++]);
      while (ci < cur.car.length && cur.car[ci].t <= clock) cars.push(cur.car[ci++]);
      KEE.positions(locs);
      KEE.samples(cars);                      // real timestamps for the estimator
      // map gets wall-clock times so it stays smooth at any speed
      const wall = Date.now();
      TM.pushMain(locs.filter(p => p.t > clock - 3000 * speed).map(p => ({Timestamp: iso(wall - (clock - p.t) / speed), Entries: {[p.n]: {X: p.x, Y: p.y}}})));
      for (const c of cars) telemetry[c.n] = {rpm: c.ch['0'], speed: c.ch['2'], gear: c.ch['3'], throttle: c.ch['4'], brake: c.ch['5']};
      say(`Lap ${ks.lap?.CurrentLap ?? '—'}/${totalLaps} · ${speed}×`);
    }
    say('Replay finished');
  }
})();
