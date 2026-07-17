// cinematic.js — a small film-grade post-processing pipeline shared by the intro story
// and the between-sector transitions. Scenes render into an offscreen buffer; present()
// composites it back with bloom, chromatic aberration, grain, scanlines, a vignette and
// letterbox bars — the stack that turns flat canvas art into something that reads as a
// rendered cutscene rather than a UI screen.
import { TAU, clamp, lerp } from './utils.js';

const CAN_FILTER = (() => {
  try { const c = document.createElement('canvas').getContext('2d'); c.filter = 'blur(2px)'; return c.filter === 'blur(2px)'; }
  catch (e) { return false; }
})();

export class CineFX {
  constructor() {
    this.buf = document.createElement('canvas');   // scene render target
    this.tmp = document.createElement('canvas');    // channel-isolation scratch (aberration)
    this._grain = null;
    this._scan = null;
  }

  // (re)size the buffers to the viewport and hand back a fresh 2d context to draw into
  begin(w, h) {
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    if (this.buf.width !== w || this.buf.height !== h) {
      this.buf.width = this.tmp.width = w;
      this.buf.height = this.tmp.height = h;
    }
    const b = this.buf.getContext('2d');
    b.setTransform(1, 0, 0, 1, 0, 0);
    b.globalAlpha = 1; b.globalCompositeOperation = 'source-over'; b.filter = 'none';
    return b;
  }

  _grainTile() {
    if (this._grain) return this._grain;
    const g = document.createElement('canvas'); g.width = g.height = 96;
    const gc = g.getContext('2d');
    const img = gc.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = (Math.random() * 255) | 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    gc.putImageData(img, 0, 0);
    this._grain = g;
    return g;
  }

  _scanTile() {
    if (this._scan) return this._scan;
    const s = document.createElement('canvas'); s.width = 1; s.height = 4;
    const sc = s.getContext('2d');
    sc.fillStyle = 'rgba(0,0,0,0.0)'; sc.fillRect(0, 0, 1, 4);
    sc.fillStyle = 'rgba(0,0,0,0.22)'; sc.fillRect(0, 0, 1, 1);
    this._scan = s;
    return s;
  }

  // composite the scene buffer onto ctx with the full FX stack.
  //   aberration: px of RGB channel split · bloom: 0..1 glow · grain/scan/vignette: 0..1
  //   fade: 0..1 black dissolve · letterbox: 0..1 bar height fraction · time: seconds (grain jitter)
  present(ctx, w, h, opt = {}) {
    const ab = opt.aberration || 0;
    const bloom = opt.bloom == null ? 0.5 : opt.bloom;
    const grain = opt.grain == null ? 0.06 : opt.grain;
    const scan = opt.scan == null ? 0.35 : opt.scan;
    const vig = opt.vignette == null ? 0.9 : opt.vignette;
    const fade = opt.fade == null ? 1 : opt.fade;   // 1 = fully visible
    const box = opt.letterbox == null ? 0.11 : opt.letterbox;
    const t = opt.time || 0;

    ctx.save();
    // NOTE: do NOT reset the transform here — the caller draws with a devicePixelRatio
    // scale applied, and the scene buffer / overlays must share it or the cinematic
    // renders into only part of the canvas (the classic "not fullscreen" bug).
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    // 1) base image, with optional chromatic aberration (channel-split reconstruction)
    if (ab > 0.35) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'lighter';
      const chans = [['#ff0000', ab], ['#00ff00', 0], ['#0000ff', -ab]];
      const tc = this.tmp.getContext('2d');
      for (const [tint, dx] of chans) {
        tc.setTransform(1, 0, 0, 1, 0, 0);
        tc.globalCompositeOperation = 'source-over';
        tc.clearRect(0, 0, w, h);
        tc.drawImage(this.buf, 0, 0);
        tc.globalCompositeOperation = 'multiply';
        tc.fillStyle = tint; tc.fillRect(0, 0, w, h);
        tc.globalCompositeOperation = 'source-over';
        ctx.drawImage(this.tmp, dx, 0);
      }
      ctx.globalCompositeOperation = 'source-over';
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.drawImage(this.buf, 0, 0);
    }

    // 2) bloom — a blurred, brightened copy added back for that neon glow
    if (bloom > 0.01) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = bloom;
      if (CAN_FILTER) {
        ctx.filter = `blur(${Math.round(Math.min(w, h) * 0.012)}px)`;
        ctx.drawImage(this.buf, 0, 0);
        ctx.filter = 'none';
      } else {
        // no canvas filter: fake bloom by upscaling a downscaled copy
        ctx.drawImage(this.buf, 0, 0, w, h, -4, -4, w + 8, h + 8);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // 3) film grain — a noise tile stamped at a jittered offset every frame
    if (grain > 0.005) {
      const g = this._grainTile();
      const ox = ((t * 800) % 96) | 0, oy = ((t * 1310) % 96) | 0;
      ctx.globalAlpha = grain;
      ctx.globalCompositeOperation = 'overlay';
      const pat = ctx.createPattern(g, 'repeat');
      ctx.save();
      ctx.translate(-ox, -oy);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w + 96, h + 96);
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    // 4) CRT scanlines — very subtle horizontal darkening
    if (scan > 0.01) {
      const s = this._scanTile();
      ctx.globalAlpha = scan;
      const pat = ctx.createPattern(s, 'repeat');
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    // 5) vignette — darken the edges toward the frame
    if (vig > 0.01) {
      const grad = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.72);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${0.62 * vig})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // 6) dissolve to/from black
    if (fade < 1) {
      ctx.fillStyle = `rgba(0,0,0,${1 - clamp(fade, 0, 1)})`;
      ctx.fillRect(0, 0, w, h);
    }

    // 7) letterbox bars
    if (box > 0.001) {
      const bh = Math.round(h * box);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, bh);
      ctx.fillRect(0, h - bh, w, bh);
      // thin accent line on the inner edge of each bar
      ctx.fillStyle = 'rgba(0,240,255,0.10)';
      ctx.fillRect(0, bh, w, 1);
      ctx.fillRect(0, h - bh - 1, w, 1);
    }

    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
}

// ---- shared scene primitives ------------------------------------------------

// a deep parallax starfield / data-mote drift. seed keeps it stable frame-to-frame.
export function drawStars(ctx, w, h, t, opt = {}) {
  const n = opt.count || 90;
  const color = opt.color || '#7dd8ff';
  const drift = opt.drift || 6;
  ctx.fillStyle = color;
  for (let i = 0; i < n; i++) {
    const depth = 0.3 + ((i * 7) % 10) / 10 * 0.7;       // 0.3..1
    const sx = ((i * 137.5 + t * drift * depth) % (w + 40)) - 20;
    const sy = (i * 91.7) % h;
    const tw = 0.35 + 0.65 * Math.sin(t * 1.6 + i * 0.7);
    ctx.globalAlpha = (0.12 + 0.4 * tw) * depth * (opt.alpha || 1);
    const s = depth * 2.1;
    ctx.fillRect(sx, sy, s, s);
  }
  ctx.globalAlpha = 1;
}

// soft volumetric light beams radiating from a point (god-rays)
export function drawBeams(ctx, cx, cy, t, opt = {}) {
  const n = opt.count || 10;
  const len = opt.len || 700;
  const color = opt.color || 'rgba(0,240,255,';
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * (opt.spin || 0.05));
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const a = (TAU * i) / n + Math.sin(t * 0.4 + i) * 0.04;
    const wob = 0.5 + 0.5 * Math.sin(t * 1.3 + i * 1.7);
    ctx.save();
    ctx.rotate(a);
    const gw = (opt.width || 26) * (0.6 + wob * 0.7);
    const grad = ctx.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0, color + (0.16 * wob * (opt.alpha || 1)) + ')');
    grad.addColorStop(1, color + '0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -gw * 0.15);
    ctx.lineTo(len, -gw);
    ctx.lineTo(len, gw);
    ctx.lineTo(0, gw * 0.15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';
}

// drifting fog clouds for atmosphere / depth
export function drawFog(ctx, w, h, t, opt = {}) {
  const n = opt.count || 5;
  const color = opt.color || 'rgba(20,60,110,';
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (let i = 0; i < n; i++) {
    const px = ((i * 320 + t * (10 + i * 4)) % (w + 500)) - 250;
    const py = h * (0.2 + ((i * 0.37) % 1) * 0.6) + Math.sin(t * 0.3 + i) * 30;
    const r = 180 + (i % 3) * 90;
    const grad = ctx.createRadialGradient(px, py, 0, px, py, r);
    grad.addColorStop(0, color + (0.10 * (opt.alpha || 1)) + ')');
    grad.addColorStop(1, color + '0)');
    ctx.fillStyle = grad;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }
  ctx.restore();
}

// a receding perspective grid floor (classic synthwave horizon)
export function drawGridFloor(ctx, w, h, t, opt = {}) {
  const horizon = h * (opt.horizon || 0.56);
  const cx = w / 2;
  const color = opt.color || 'rgba(0,240,255,';
  ctx.strokeStyle = color + '0.32)';
  ctx.lineWidth = 1;
  for (let i = -14; i <= 14; i++) {
    ctx.globalAlpha = 1 - Math.abs(i) / 18;
    ctx.beginPath();
    ctx.moveTo(cx, horizon);
    ctx.lineTo(cx + i * w * 0.16, h + 40);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  const scroll = (t * (opt.speed || 0.6)) % 1;
  for (let r = 0; r < 16; r++) {
    const p = Math.pow((r + scroll) / 16, 2.3);
    const y = horizon + p * (h - horizon);
    ctx.globalAlpha = 0.1 + p * 0.55;
    ctx.beginPath();
    ctx.moveTo(0, y); ctx.lineTo(w, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// cinematic subtitle: soft-glow, per-character reveal, with a caret. Returns nothing.
export function drawSubtitle(ctx, w, h, text, reveal, opt = {}) {
  const chars = Math.min(text.length, Math.floor(reveal));
  const shown = text.slice(0, chars);
  const bottom = opt.bottom || h * 0.86;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const fs = Math.min(opt.size || 21, w * 0.021);
  ctx.font = `600 ${fs}px Rajdhani, 'IBM Plex Sans KR', sans-serif`;
  const lines = shown.split('\n');
  const lh = fs * 1.5;
  const blink = chars < text.length && Math.sin((opt.time || 0) * 12) > 0;
  lines.forEach((ln, i) => {
    const y = bottom - (lines.length - 1 - i) * lh;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.shadowColor = 'transparent';
    ctx.fillText(ln, w / 2 + 1, y + 1);
    ctx.fillStyle = opt.color || '#e6f8ff';
    ctx.shadowColor = opt.glow || 'rgba(0,240,255,0.7)';
    ctx.shadowBlur = 12;
    const tail = (i === lines.length - 1 && blink) ? ' ▌' : '';
    ctx.fillText(ln + tail, w / 2, y);
  });
  ctx.restore();
}

export { clamp, lerp, TAU };
