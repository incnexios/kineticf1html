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
  let w, h, pile;

  function resize() {
    w = canvas.width = innerWidth;
    h = canvas.height = innerHeight;
    pile = new Array(Math.ceil(w / 6)).fill(0);
  }
  addEventListener('resize', resize);
  resize();

  // Move the mouse or finger along the bottom to clear the snow
  addEventListener('pointermove', e => {
    if (e.clientY < h - 60) return;
    const c = Math.floor(e.clientX / 6);
    for (let i = c - 6; i <= c + 6; i++) if (i >= 0 && i < pile.length) pile[i] = 0;
  });

  const flakes = Array.from({ length: Math.min(150, innerWidth / 8) }, () => ({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight,
    r: 1 + Math.random() * 2.5, p: Math.random() * 6
  }));
  let sparks = [], nextBurst = 0, last = 0;

  function snow(dt, t) {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(200,225,255,.9)'; // pale blue shows on light and dark
    for (const f of flakes) {
      f.y += f.r * 0.5 * dt;
      f.x += Math.sin(t / 1000 + f.p) * 0.4 * dt;
      const c = Math.floor(f.x / 6);
      if (f.y >= h - (pile[c] || 0)) {
        if (c >= 0 && c < pile.length) pile[c] = Math.min(30, pile[c] + f.r * 0.6);
        f.y = -5; f.x = Math.random() * w;
      }
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 7); ctx.fill();
    }
    ctx.beginPath(); ctx.moveTo(0, h);
    pile.forEach((v, i) => ctx.lineTo(i * 6, h - v));
    ctx.lineTo(w, h); ctx.fill();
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
