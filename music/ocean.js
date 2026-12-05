(() => {
  const canvas = document.getElementById('oceanCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const dialogs = [...document.querySelectorAll('dialog')];

  let width = 0;
  let height = 0;
  let glowX = 0.5;
  let glowY = 0.45;
  let targetGlowX = 0.5;
  let targetGlowY = 0.45;
  let frame = 0;
  let lastDraw = 0;
  let pausedForTouch = false;
  let time = 0;
  const ripples = [];

  window.__oceanEnergy = 0;
  window.__setOceanGlow = (nx, ny) => {
    targetGlowX = nx;
    targetGlowY = ny;
  };
  window.__pauseOceanBackground = paused => {
    pausedForTouch = paused;
    if (paused) {
      cancelAnimationFrame(frame);
      frame = 0;
      lastDraw = 0;
    } else schedule();
  };
  window.__injectOceanRipple = (x, y, strength = 1) => {
    if (reducedMotion.matches) return;
    ripples.push({
      x,
      y,
      r: 14,
      maxR: Math.max(width, height) * (0.28 + strength * 0.14),
      alpha: Math.min(0.68, 0.36 + strength * 0.22)
    });
    if (ripples.length > 14) ripples.shift();
  };

  function resize() {
    // A diffuse background can be rendered at half resolution on small screens.
    width = window.innerWidth;
    height = window.innerHeight;
    const dpr = width <= 640 ? .75 : 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    paint(time, 0);
    schedule();
  }

  window.addEventListener('resize', resize, { passive: true });

  function schedule() {
    if (!frame && !pausedForTouch && !document.hidden && !reducedMotion.matches) frame = requestAnimationFrame(draw);
  }

  function draw(now) {
    frame = 0;
    if (document.hidden || reducedMotion.matches || dialogs.some(dialog => dialog.open)) {
      lastDraw = 0;
      return;
    }
    const interval = 1000 / (width <= 640 ? 24 : 30);
    if (lastDraw && now - lastDraw < interval - 1) {
      schedule();
      return;
    }
    const elapsed = lastDraw ? Math.min(.09, (now - lastDraw) / 1000) : 0;
    lastDraw = now;
    const energy = window.__oceanEnergy || 0;
    time += elapsed * .24 * (1 + energy * .32);
    paint(time, elapsed);
    schedule();
  }

  function paint(t, elapsed) {
    glowX += (targetGlowX - glowX) * 0.045;
    glowY += (targetGlowY - glowY) * 0.045;

    const base = ctx.createLinearGradient(0, 0, width * 0.3, height);
    base.addColorStop(0, '#061a29');
    base.addColorStop(0.36, '#0b2d44');
    base.addColorStop(0.72, '#124461');
    base.addColorStop(1, '#061a29');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);

    const maxDim = Math.max(width, height);
    const blobs = [
      { x: 0.22 + Math.sin(t * 0.92) * 0.16, y: 0.20 + Math.cos(t * 0.72) * 0.12, r: 0.56, c: 'rgba(28, 91, 124, 0.65)' },
      { x: 0.76 + Math.cos(t * 0.78) * 0.16, y: 0.45 + Math.sin(t * 0.68) * 0.15, r: 0.60, c: 'rgba(62, 152, 178, 0.42)' },
      { x: 0.46 + Math.sin(t * 1.04 + 1.4) * 0.22, y: 0.80 + Math.cos(t * 0.82) * 0.12, r: 0.58, c: 'rgba(144, 213, 230, 0.24)' },
      { x: 0.82 + Math.sin(t * 0.56) * 0.10, y: 0.14 + Math.cos(t * 0.84) * 0.08, r: 0.42, c: 'rgba(248, 236, 213, 0.13)' }
    ];

    for (const b of blobs) {
      const cx = b.x * width;
      const cy = b.y * height;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, b.r * maxDim);
      grad.addColorStop(0, b.c);
      grad.addColorStop(1, 'rgba(6, 26, 41, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    const gx = glowX * width;
    const gy = glowY * height;
    const pGrad = ctx.createRadialGradient(gx, gy, 0, gx, gy, maxDim * 0.28);
    pGrad.addColorStop(0, 'rgba(144, 213, 230, 0.22)');
    pGrad.addColorStop(0.5, 'rgba(248, 236, 213, 0.07)');
    pGrad.addColorStop(1, 'rgba(6, 26, 41, 0)');
    ctx.fillStyle = pGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    for (let i = 0; i < 6; i++) {
      const yBase = height * (0.10 + i * 0.165);
      ctx.beginPath();
      for (let x = 0; x <= width; x += 36) {
        const wave = Math.sin(x * 0.0028 - t * (1.7 + i * 0.22) + i * 1.3) * 32
                   + Math.cos(x * 0.0016 + t * 1.1 + i) * 16;
        if (x === 0) ctx.moveTo(x, yBase + wave);
        else ctx.lineTo(x, yBase + wave);
      }
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(144, 213, 230, 0.15)' : 'rgba(248, 236, 213, 0.07)';
      ctx.lineWidth = 26 + i * 5;
      ctx.stroke();
    }
    ctx.restore();

    for (let i = ripples.length - 1; i >= 0; i--) {
      const rp = ripples[i];
      rp.r += elapsed * 300;
      rp.alpha *= Math.exp(-2.32 * elapsed);
      if (rp.alpha < 0.008 || rp.r > rp.maxR) {
        ripples.splice(i, 1);
        continue;
      }
      const rg = ctx.createRadialGradient(rp.x, rp.y, rp.r * 0.64, rp.x, rp.y, rp.r);
      rg.addColorStop(0, 'rgba(248, 236, 213, 0)');
      rg.addColorStop(0.84, `rgba(248, 236, 213, ${(rp.alpha * 0.56).toFixed(3)})`);
      rg.addColorStop(0.94, `rgba(144, 213, 230, ${(rp.alpha * 0.42).toFixed(3)})`);
      rg.addColorStop(1, 'rgba(6, 26, 41, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.fill();
    }

  }

  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) {
      ripples.length = 0;
      paint(time, 0);
    } else schedule();
  });
  for (const dialog of dialogs) dialog.addEventListener('close', schedule);
  document.addEventListener('visibilitychange', schedule);
  resize();
})();
