/* Holiday effects: <script src="holiday-effects.js" defer></script>
   Until 31 Dec 2026: snow. 1-31 Jan 2027: New Year fireworks. Then nothing.
   Preview with ?holiday=snow or ?holiday=newyear */
(() => {
  const now = new Date();
  const mode = new URLSearchParams(location.search).get('holiday') ||
    (now < new Date(2027, 0, 1) ? 'snow' : now < new Date(2027, 1, 1) ? 'newyear' : null);
  if (!['snow', 'newyear'].includes(mode)) return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9999';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  let w, h;

  function resize() {
    w = canvas.width = innerWidth;
    h = canvas.height = innerHeight;
  }
  addEventListener('resize', resize);
  resize();

  const STEP = 6, MAX = 14;
  const piles = new Map(); // element -> snow heights along its top edge
  const ball = { x: 0, y: 0, vy: 0, r: 11, held: false, ready: false };

  // Finds rounded boxes with a background or border, so no HTML edits are needed
  let targets = [];
  function scan() {
    const found = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (found.length >= 30) break;
      if (el === canvas || found.some(f => f.contains(el))) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 150 || r.height < 40 || r.width > innerWidth * 0.95) continue;
      const css = getComputedStyle(el);
      if (css.visibility === 'hidden' || css.opacity === '0') continue;
      const painted = css.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(css.borderTopWidth) > 0;
      if (painted && parseFloat(css.borderTopLeftRadius) > 0) found.push(el);
    }
    targets = found;
  }
  scan();
  setInterval(scan, 1000); // picks up content loaded later

  function surfaces() {
    return targets.filter(el => el.isConnected).map(el => {
      const box = el.getBoundingClientRect();
      const n = Math.max(2, Math.ceil(box.width / STEP) + 1);
      let pile = piles.get(el);
      if (!pile || pile.length !== n) {
        pile = Array.from({ length: n }, () => 4 + Math.random() * 2);
        piles.set(el, pile);
      }
      return { box, pile };
    }).filter(s => s.box.width > 0);
  }

  // Sweep snow off with the pointer; drag the snowball around
  addEventListener('pointerdown', e => {
    if (Math.hypot(e.clientX - ball.x, e.clientY - ball.y) < ball.r + 8) {
      ball.held = true;
      e.preventDefault();
    }
  });
  addEventListener('pointerup', () => ball.held = false);
  addEventListener('pointercancel', () => ball.held = false);
  addEventListener('pointermove', e => {
    if (ball.held) { ball.x = e.clientX; ball.y = e.clientY; ball.vy = 0; return; }
    for (const { box, pile } of surfaces()) {
      if (Math.abs(e.clientY - box.top) > 25) continue;
      const c = Math.round((e.clientX - box.left) / STEP);
      for (let i = c - 3; i <= c + 3; i++) if (i >= 0 && i < pile.length) pile[i] = 0;
    }
  });

  const flakes = Array.from({ length: Math.min(100, innerWidth / 12) }, () => ({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight,
    r: 0.8 + Math.random() * 1.7, p: Math.random() * 6
  }));
  let sparks = [], nextBurst = 0, last = 0;

  function snow(dt, t) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#e8eef5';
    const list = surfaces();

    for (const f of flakes) {
      const before = f.y;
      f.y += f.r * 0.5 * dt;
      f.x += Math.sin(t / 1000 + f.p) * 0.3 * dt;
      let landed = f.y > h;
      for (const { box, pile } of list) {
        const i = Math.round((f.x - box.left) / STEP);
        if (i < 0 || i >= pile.length) continue;
        const top = box.top - pile[i];
        if (before < top && f.y >= top) {
          for (let k = i - 2; k <= i + 2; k++)
            if (k >= 0 && k < pile.length) pile[k] = Math.min(MAX, pile[k] + 0.5);
          landed = true;
        }
      }
      if (landed) { f.y = -5; f.x = Math.random() * w; }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill();
    }

    for (const { box, pile } of list) {
      ctx.beginPath();
      ctx.moveTo(box.left, box.top + 4);
      pile.forEach((v, i) => ctx.lineTo(box.left + Math.min(box.width, i * STEP), box.top - v));
      ctx.lineTo(box.right, box.top + 4);
      ctx.fill();
    }

    if (!list.length) return;
    const first = list[0].box;
    if (!ball.ready) Object.assign(ball, { x: first.left + first.width * 0.15, y: first.top - 20, ready: true });
    if (!ball.held) {
      const before = ball.y + ball.r;
      ball.vy += 0.4 * dt;
      ball.y += ball.vy * dt;
      for (const { box } of list) {
        const floor = box.top - 3;
        if (ball.x > box.left && ball.x < box.right && before <= floor + 1 && ball.y + ball.r >= floor) {
          ball.y = floor - ball.r; ball.vy = 0;
        }
      }
      if (ball.y > h + 40) ball.ready = false; // fell off: bring it back
    }
    ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, 7); ctx.fill();
  }

  function fireworks(dt, t) {
    ctx.clearRect(0, 0, w, h);
    if (t > nextBurst) {
      const x = w * (0.1 + Math.random() * 0.8), y = h * (0.1 + Math.random() * 0.4);
      const color = `hsl(${Math.random() * 360} 90% 60%)`;
      for (let i = 0; i < 50; i++) {
        const a = Math.random() * 6.28, s = 1 + Math.random() * 3;
        sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, color });
      }
      nextBurst = t + 1200 + Math.random() * 1800;
    }
    sparks = sparks.filter(s => s.life > 0);
    for (const s of sparks) {
      s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 0.03 * dt; s.life -= 0.012 * dt;
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x, s.y, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  requestAnimationFrame(function loop(t) {
    const dt = Math.min(3, (t - last) / 16.7); // same speed on any screen
    last = t;
    (mode === 'snow' ? snow : fireworks)(dt, t);
    requestAnimationFrame(loop);
  });
})();
