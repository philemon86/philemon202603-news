(() => {
  const canvas = document.getElementById('oceanCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const lightCanvas = document.getElementById('oceanCaustics');
  const light = lightCanvas?.getContext('2d');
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
  let lastLight = -Infinity;
  let lightEdges = [];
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

  // Clip a light cell against the perpendicular bisector between two neighboring sites.
  function clipCell(cell, site, neighbor) {
    const dx = neighbor.x - site.x;
    const dy = neighbor.y - site.y;
    const middle = (dx * (site.x + neighbor.x) + dy * (site.y + neighbor.y)) * .5;
    const clipped = [];
    for (let i = 0; i < cell.length; i++) {
      const a = cell[i];
      const b = cell[(i + 1) % cell.length];
      const sideA = dx * a.x + dy * a.y - middle;
      const sideB = dx * b.x + dy * b.y - middle;
      if (sideA <= 0) clipped.push(a);
      if ((sideA < 0 && sideB > 0) || (sideA > 0 && sideB < 0)) {
        const fraction = sideA / (sideA - sideB);
        clipped.push({ x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction });
      }
    }
    return clipped;
  }

  function makeLightEdges() {
    const spacing = Math.max(104, Math.min(184, Math.max(width, height) * .19));
    const stepY = spacing * .82;
    const cols = Math.ceil(width / spacing) + 4;
    const rows = Math.ceil(height / stepY) + 4;
    const sites = Array.from({ length: rows }, (_, row) =>
      Array.from({ length: cols }, (_, col) => {
        const seed = Math.sin(row * 9.34 + col * 18.71) * 14287.36;
        const jitter = (seed - Math.floor(seed)) - .5;
        return {
          x: (col - 1.5 + jitter * .82 + (row % 2) * .28) * spacing,
          y: (row - 1.5 + Math.sin(col * 3.7 + row * 1.6) * .34) * stepY
        };
      }));
    const edges = new Map();
    for (let row = 1; row < rows - 1; row++) {
      for (let col = 1; col < cols - 1; col++) {
        const site = sites[row][col];
        let cell = [
          { x: site.x - spacing, y: site.y - spacing },
          { x: site.x + spacing, y: site.y - spacing },
          { x: site.x + spacing, y: site.y + spacing },
          { x: site.x - spacing, y: site.y + spacing }
        ];
        for (let r = Math.max(0, row - 2); r <= Math.min(rows - 1, row + 2); r++) {
          for (let c = Math.max(0, col - 2); c <= Math.min(cols - 1, col + 2); c++) {
            if (r !== row || c !== col) cell = clipCell(cell, site, sites[r][c]);
          }
        }
        for (let i = 0; i < cell.length; i++) {
          const a = cell[i];
          const b = cell[(i + 1) % cell.length];
          const mx = (a.x + b.x) / 2;
          const my = (a.y + b.y) / 2;
          if (mx < -45 || my < -45 || mx > width + 45 || my > height + 45) continue;
          if (Math.hypot(a.x - b.x, a.y - b.y) < 2) continue;
          const key = [a, b].map(point => `${Math.round(point.x)},${Math.round(point.y)}`).sort().join(':');
          edges.set(key, { a, b, phase: mx * .037 + my * .061 });
        }
      }
    }
    return [...edges.values()];
  }

  function refract(x, y, t) {
    return {
      x: x + 18 * Math.sin(y * .026 + x * .007 + t * .86)
        + 11 * Math.cos((x + y) * .018 - t * 1.32),
      y: y + 16 * Math.sin(x * .021 - y * .009 - t * .92)
        + 10 * Math.cos((x - y) * .023 + t * 1.10)
    };
  }

  function paintLight(t) {
    if (!light || t - lastLight < .017) return;
    lastLight = t;
    light.clearRect(0, 0, width, height);
    const threads = new Path2D();
    const glints = new Path2D();
    for (const { a, b, phase } of lightEdges) {
      const start = refract(a.x, a.y, t);
      const end = refract(b.x, b.y, t);
      const center = refract((a.x + b.x) / 2, (a.y + b.y) / 2, t);
      const controlX = 2 * center.x - (start.x + end.x) / 2;
      const controlY = 2 * center.y - (start.y + end.y) / 2;
      threads.moveTo(start.x, start.y);
      threads.quadraticCurveTo(controlX, controlY, end.x, end.y);
      if (Math.sin(phase) > .14) {
        // The strongest reflection moves along part of an edge as the water shifts.
        const position = .22 + .13 * Math.sin(phase + t * 1.16);
        const span = .55;
        const finish = position + span;
        const ax = 1 - position;
        const bx = 1 - finish;
        const x = ax * ax * start.x + 2 * ax * position * controlX + position * position * end.x;
        const y = ax * ax * start.y + 2 * ax * position * controlY + position * position * end.y;
        glints.moveTo(x, y);
        glints.quadraticCurveTo(
          x + span * (ax * (controlX - start.x) + position * (end.x - controlX)),
          y + span * (ax * (controlY - start.y) + position * (end.y - controlY)),
          bx * bx * start.x + 2 * bx * finish * controlX + finish * finish * end.x,
          bx * bx * start.y + 2 * bx * finish * controlY + finish * finish * end.y);
      }
    }
    light.lineCap = 'round';
    light.lineWidth = 8;
    light.strokeStyle = 'rgba(141, 224, 240, .074)';
    light.stroke(threads);
    light.lineWidth = 3.3;
    light.strokeStyle = 'rgba(165, 235, 242, .09)';
    light.stroke(threads);
    light.lineWidth = 1.55;
    light.strokeStyle = 'rgba(204, 243, 246, .105)';
    light.stroke(threads);
    light.strokeStyle = `rgba(236, 251, 246, ${.09 + (.5 + .5 * Math.sin(t * 1.8)) * .13})`;
    light.stroke(glints);
  }

  function resize() {
    // A diffuse background can be rendered at half resolution on small screens.
    width = window.innerWidth;
    height = window.innerHeight;
    const dpr = width <= 640 ? .75 : 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (light) {
      const lightScale = Math.min(.82, 430 / Math.max(1, Math.min(width, height)));
      lightCanvas.width = Math.round(width * lightScale);
      lightCanvas.height = Math.round(height * lightScale);
      light.setTransform(lightScale, 0, 0, lightScale, 0, 0);
      lightEdges = makeLightEdges();
      lastLight = -Infinity;
    }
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
    paintLight(t);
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
