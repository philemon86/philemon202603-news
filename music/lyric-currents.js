/* Curve modulation inspired by GlyphFlow (MIT), licenses/GlyphFlow-MIT.txt.
 * Height-field advection and refraction adapted from Text Ripple (MIT),
 * licenses/Text-Ripple-MIT.md. The field runs on a small CPU grid for Canvas 2D.
 */
window.LyricCurrents = (() => {
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const wrap = (value, period) => ((value % period) + period) % period;
  const FRAME_STEP = 1000 / 36;
  const RIPPLE_LIFETIME = 850;
  const DEPTH = [
    { scale: .88, opacity: .48, speed: 10, gap: 150 },
    { scale: .98, opacity: .66, speed: 18, gap: 112 },
    { scale: 1.08, opacity: .84, speed: 27, gap: 88 }
  ];

  // Reuse rasterized type across frames and keep a small texture per atlas page.
  class GlyphAtlas {
    constructor(fontSize, family, pixelRatio, color, weight = 400) {
      this.font = `${weight} ${fontSize * pixelRatio}px ${family}`;
      this.pixelRatio = pixelRatio;
      this.color = color;
      this.pageSize = 512;
      this.glyphs = new Map();
      this.nextPage();
    }

    nextPage() {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = this.pageSize;
      this.ctx = canvas.getContext('2d');
      this.ctx.font = this.font;
      this.ctx.fillStyle = this.color;
      this.ctx.textAlign = 'center';
      this.ctx.textBaseline = 'middle';
      this.x = this.y = this.shelfHeight = 0;
    }

    measure(char) {
      const existing = this.glyphs.get(char);
      if (existing) return existing;

      const metrics = this.ctx.measureText(char);
      const ratio = this.pixelRatio;
      const left = Math.ceil(metrics.actualBoundingBoxLeft) + 2;
      const top = Math.ceil(metrics.actualBoundingBoxAscent) + 2;
      const width = left + Math.ceil(metrics.actualBoundingBoxRight) + 2;
      const height = top + Math.ceil(metrics.actualBoundingBoxDescent) + 2;
      const glyph = {
        char, width, height, left: left / ratio, top: top / ratio,
        cssWidth: width / ratio, cssHeight: height / ratio,
        advance: Math.max(3, metrics.width / ratio) + .35
      };
      this.glyphs.set(char, glyph);
      return glyph;
    }

    rasterize(glyph) {
      if (glyph.bitmap) return glyph;
      const { char, width, height } = glyph;
      if (this.x + width > this.pageSize) {
        this.x = 0;
        this.y += this.shelfHeight;
        this.shelfHeight = 0;
      }
      if (this.y + height > this.pageSize) this.nextPage();
      this.ctx.fillText(char, this.x + glyph.left * this.pixelRatio, this.y + glyph.top * this.pixelRatio);
      Object.assign(glyph, { bitmap: this.ctx.canvas, x: this.x, y: this.y });
      this.x += width;
      this.shelfHeight = Math.max(this.shelfHeight, height);
      return glyph;
    }
  }

  class RippleField {
    resize(width, height) {
      this.cell = Math.max(12, Math.ceil(Math.max(width, height) / 105));
      this.cols = Math.ceil(width / this.cell) + 3;
      this.rows = Math.ceil(height / this.cell) + 3;
      this.surface = new Float32Array(this.cols * this.rows);
      this.previous = new Float32Array(this.surface.length);
      this.until = 0;
      this.tickedAt = 0;
    }

    clear() {
      this.surface.fill(0);
      this.previous.fill(0);
      this.until = 0;
    }

    disturb(x, y, strength, now) {
      if (!this.until) this.tickedAt = now - FRAME_STEP;
      this.until = now + RIPPLE_LIFETIME;
      const cx = x / this.cell + 1;
      const cy = y / this.cell + 1;
      const radius = 30 / this.cell + .8;
      for (let iy = Math.max(1, Math.floor(cy - radius)); iy <= Math.min(this.rows - 2, Math.ceil(cy + radius)); iy++) {
        for (let ix = Math.max(1, Math.floor(cx - radius)); ix <= Math.min(this.cols - 2, Math.ceil(cx + radius)); ix++) {
          const dx = (ix - cx) / radius;
          const dy = (iy - cy) / radius;
          const weight = Math.max(0, 1 - dx * dx - dy * dy);
          this.surface[iy * this.cols + ix] += strength * weight * weight;
        }
      }
    }

    update(now) {
      if (!this.until) return;
      if (now >= this.until) {
        this.clear();
        return;
      }
      let steps = Math.min(2, Math.floor((now - this.tickedAt) / FRAME_STEP));
      if (!steps) return;
      this.tickedAt = now - (now - this.tickedAt) % FRAME_STEP;
      while (steps-- > 0) {
        const field = this.surface;
        const next = this.previous;
        const width = this.cols;
        for (let y = 1; y < this.rows - 1; y++) {
          const start = y * width + 1;
          const end = start + width - 2;
          for (let i = start; i < end; i++) {
            const laplacian = field[i - 1] + field[i + 1] + field[i - width] + field[i + width] - 4 * field[i];
            next[i] = (2 * field[i] - next[i] + .28 * laplacian) * .93;
          }
        }
        this.surface = next;
        this.previous = field;
      }
    }

    displace(x, y, sample) {
      sample.x = sample.y = 0;
      if (!this.until || x < 0 || y < 0) return;
      const u = x / this.cell + 1;
      const v = y / this.cell + 1;
      const ix = Math.floor(u);
      const iy = Math.floor(v);
      if (ix >= this.cols - 2 || iy >= this.rows - 2) return;
      const tx = u - ix;
      const ty = v - iy;
      const i = iy * this.cols + ix;
      const field = this.surface;
      const left = field[i];
      const right = field[i + 1];
      const downLeft = field[i + this.cols];
      const downRight = field[i + this.cols + 1];
      // The slope of the water bends the sampling coordinates, without scaling the glyph.
      const dx = (right - left) * (1 - ty) + (downRight - downLeft) * ty;
      const dy = (downLeft - left) * (1 - tx) + (downRight - right) * tx;
      sample.x = clamp(dx * 1.35, -5, 5);
      sample.y = clamp(dy * 1.8, -7, 7);
    }
  }

  function createCurrent(index, width) {
    const seed = wrap(Math.sin(index * 127.1 + 5) * 43758.5453, 1);
    const second = wrap(seed * 37.71, 1);
    const depth = DEPTH[Math.floor(second * DEPTH.length)];
    const step = width < 640 ? 20 : 24;
    const count = Math.ceil((width + 80) / step) + 1;
    return {
      ...depth,
      step,
      phase: seed * 2 * Math.PI,
      center: (seed - .5) * 9,
      bend: 3 + second * 3.5,
      slope: (seed - .5) * 16,
      spacing: .96 + second * .18,
      speed: (depth.speed + seed * 7) * (wrap(seed * 13.03, 1) < .29 ? -1 : 1),
      offset: seed * 180,
      arc: new Float32Array(count),
      x: new Float32Array(count),
      y: new Float32Array(count)
    };
  }

  function contourY(current, x, width, base, worldY, time) {
    const u = x / Math.max(500, width);
    const band = worldY / 228;
    const swell = Math.sin(u * 4.2 + band + time * .18) * 24;
    const crossCurrent = Math.sin(u * 8.5 - band * 1.16 - time * .25) * 10;
    const bend = Math.sin(u * 7.4 + current.phase + time * .21) * current.bend;
    return base + current.center + swell + crossCurrent + bend + current.slope * (u - .5);
  }

  function traceCurrent(current, width, base, worldY, time, ripple) {
    const { arc, x, y, step } = current;
    const sample = { x: 0, y: 0 };
    let previousY = 0;
    for (let i = 0; i < arc.length; i++) {
      const px = i * step - 40;
      const py = contourY(current, px, width, base, worldY, time);
      arc[i] = i ? arc[i - 1] + Math.hypot(step, py - previousY) : 0;
      if (ripple.until) ripple.displace(px, py, sample);
      x[i] = px + sample.x;
      y[i] = py + sample.y;
      previousY = py;
    }
  }

  return { clamp, wrap, GlyphAtlas, RippleField, createCurrent, contourY, traceCurrent };
})();
