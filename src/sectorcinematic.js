// sectorcinematic.js — the between-sector transition. After a guardian falls, VECTOR
// dives through the firewall into the next sector: a futuristic warp tunnel (rushing
// rings + light-speed streaks) that decelerates into an arrival stamp bearing the new
// sector's name, themed to that sector's palette. Rendered through the same CineFX film
// stack as the intro so it reads as a cutscene.
import { TAU, rand, clamp, lerp } from './utils.js';
import { glowSprite } from './effects.js';
import { L, t } from './i18n.js';
import { CineFX, drawStars } from './cinematic.js';

const DUR = 4.7;

function hexRgb(hex) {
  const h = (hex || '#00f0ff').replace('#', '');
  const s = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return { r: parseInt(s.slice(0, 2), 16) || 0, g: parseInt(s.slice(2, 4), 16) || 240, b: parseInt(s.slice(4, 6), 16) || 255 };
}

export class SectorTransition {
  constructor(game, onDone) {
    this.game = game;
    this.onDone = onDone;
    this.t = 0;
    this.phase = 0;         // accumulated warp distance (smooth, speed-integrated)
    this.done = false;
    this.cine = new CineFX();
    this.flashed = false;

    const wld = game.world;
    this.name = wld && wld.sectorDef ? L(wld.sectorDef.name) : 'SECTOR';
    this.num = wld ? wld.sector : 1;
    const pal = (wld && wld.palette) || {};
    this.accent = pal.accent || '#00f0ff';
    this.rgb = hexRgb(this.accent);
    this.bgInner = pal.bgInner || '#06101a';
    this.bgOuter = pal.bgOuter || '#02040a';
    try { game.audio.sfx('teleport'); } catch (e) {}
  }

  _rgba(a) { return `rgba(${this.rgb.r},${this.rgb.g},${this.rgb.b},${a})`; }

  _speed() {
    const t = this.t;
    if (t < 0.9) return lerp(0.15, 2.4, t / 0.9);              // punch to lightspeed
    if (t < 3.1) return 2.4 + Math.sin(t * 3) * 0.25;          // cruise
    return lerp(2.4, 0.25, clamp((t - 3.1) / 1.3, 0, 1));      // drop out of warp
  }

  end() {
    if (this.done) return;
    this.done = true;
    this.onDone && this.onDone();
  }

  update(dt, input) {
    if (this.done) return;
    this.t += dt;
    this.phase += this._speed() * dt;
    // the deceleration "boom" as we drop out of warp
    if (!this.flashed && this.t >= 3.1) { this.flashed = true; try { this.game.audio.sfx('bossPhase'); } catch (e) {} }
    if (input && (input.wasPressed('Escape') || input.consumeDash() || input.wasPressed('Enter'))) { this.end(); return; }
    if (this.t >= DUR) this.end();
  }

  draw(ctx, w, h) {
    if (this.done) return;
    const tt = this.t;
    const b = this.cine.begin(w, h);
    const cx = w / 2, cy = h * 0.5;
    const warp = clamp((tt - 0.5) / 0.7, 0, 1) * clamp((3.7 - tt) / 0.6, 0, 1); // warp intensity 0..1

    // background wash toward the new sector's colours
    const g = b.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.7);
    g.addColorStop(0, this.bgInner); g.addColorStop(1, this.bgOuter);
    b.fillStyle = g; b.fillRect(0, 0, w, h);

    drawStars(b, w, h, tt, { count: 60, drift: 4, color: this.accent, alpha: 0.5 });

    const maxR = Math.hypot(w, h) * 0.62;

    // 1) radial light-speed streaks
    b.save();
    b.globalCompositeOperation = 'lighter';
    b.translate(cx, cy);
    const streaks = 46;
    for (let i = 0; i < streaks; i++) {
      const a = (TAU * i) / streaks + Math.sin(i * 12.9) * 0.05;
      const p = ((this.phase * 0.7 + i * 0.137) % 1);
      const inner = p * maxR;
      const len = (60 + warp * 260) * (0.4 + p);
      const alpha = warp * (0.5) * (1 - p) * (0.5 + 0.5 * Math.sin(i * 7.1));
      if (alpha <= 0.01) continue;
      b.strokeStyle = this._rgba(alpha);
      b.lineWidth = 1 + p * 2.2;
      b.beginPath();
      b.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
      b.lineTo(Math.cos(a) * (inner + len), Math.sin(a) * (inner + len));
      b.stroke();
    }
    b.restore();

    // 2) rushing tunnel rings (hex gates flying past the camera)
    b.save();
    b.translate(cx, cy);
    const rings = 14;
    for (let i = 0; i < rings; i++) {
      const p = ((this.phase * 0.5 + i / rings) % 1);
      const r = Math.pow(p, 2.1) * maxR;
      if (r < 8) continue;
      const alpha = clamp((1 - p) * 0.9, 0, 0.9) * (0.4 + 0.6 * warp);
      b.save();
      b.rotate(this.phase * 0.15 + i * 0.3);
      b.strokeStyle = this._rgba(alpha);
      b.lineWidth = 1.5 + (1 - p) * 3;
      b.shadowColor = this.accent; b.shadowBlur = 16 * (1 - p);
      b.beginPath();
      for (let k = 0; k <= 6; k++) { const a = (TAU * k) / 6; k ? b.lineTo(Math.cos(a) * r, Math.sin(a) * r) : b.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      b.closePath(); b.stroke();
      b.restore();
    }
    b.restore();

    // 3) the core / destination glow ahead
    const core = glowSprite(this.accent);
    const cs = 120 + Math.sin(tt * 5) * 14 + warp * 60;
    b.globalAlpha = 0.5 + 0.4 * warp;
    b.drawImage(core, cx - cs / 2, cy - cs / 2, cs, cs);
    b.globalAlpha = 1;

    // 4) VECTOR riding the tunnel (small, shaking with the speed)
    const sh = warp * 3;
    const sx = cx + Math.sin(tt * 40) * sh, sy = cy + h * 0.16 + Math.cos(tt * 33) * sh;
    b.save();
    b.translate(sx, sy); b.rotate(-Math.PI / 2);
    b.beginPath();
    b.moveTo(16, 0); b.lineTo(-11, 10); b.lineTo(-5, 0); b.lineTo(-11, -10);
    b.closePath();
    b.fillStyle = '#0a1020'; b.fill();
    b.strokeStyle = '#00f0ff'; b.lineWidth = 2.4; b.shadowColor = '#00f0ff'; b.shadowBlur = 16; b.stroke();
    // engine trail
    const tg = b.createLinearGradient(-8, 0, -8 - (30 + warp * 90), 0);
    tg.addColorStop(0, 'rgba(0,240,255,0.8)'); tg.addColorStop(1, 'rgba(0,240,255,0)');
    b.fillStyle = tg;
    b.beginPath(); b.moveTo(-8, -5); b.lineTo(-8 - (30 + warp * 90), 0); b.lineTo(-8, 5); b.closePath(); b.fill();
    b.restore();

    // white boom on drop-out of warp
    if (tt >= 3.05 && tt < 3.4) {
      b.fillStyle = `rgba(255,255,255,${clamp(1 - (tt - 3.05) / 0.35, 0, 1) * 0.85})`;
      b.fillRect(0, 0, w, h);
    }

    // present through the film stack — heavy aberration/bloom at warp peak
    const fade = Math.min(clamp(tt / 0.5, 0, 1), clamp((DUR - tt) / 0.6, 0, 1));
    this.cine.present(ctx, w, h, {
      aberration: 0.6 + warp * 3.5,
      bloom: 0.5 + warp * 0.4,
      vignette: 0.95, grain: 0.06, scan: 0.28,
      fade, letterbox: 0.12, time: tt,
    });

    // ---- crisp overlay text ----
    ctx.save();
    ctx.textAlign = 'center';
    // top label
    const topA = clamp(tt / 0.6, 0, 1) * clamp((3.0 - tt) / 0.5, 0, 1);
    if (topA > 0.01) {
      ctx.globalAlpha = topA;
      ctx.font = '13px "Share Tech Mono", Consolas, monospace';
      ctx.fillStyle = this.accent;
      ctx.fillText(L({ en: '// FIREWALL BREACHED — REROUTING', ko: '// 방화벽 돌파 — 경로 재설정 중' }), w / 2, h * 0.5 - Math.min(120, h * 0.16));
      ctx.globalAlpha = 1;
    }
    // arrival stamp
    const arr = clamp((tt - 3.25) / 0.5, 0, 1);
    if (arr > 0.01) {
      const slam = 1 + (1 - arr) * 0.8;
      ctx.globalAlpha = arr;
      ctx.save();
      ctx.translate(w / 2, h * 0.46);
      ctx.scale(slam, slam);
      ctx.font = `${Math.min(40, w * 0.05)}px Audiowide, Consolas, monospace`;
      ctx.fillStyle = '#eafcff';
      ctx.shadowColor = this.accent; ctx.shadowBlur = 26;
      ctx.fillText(this.name, 0, 0);
      ctx.restore();
      ctx.globalAlpha = arr;
      ctx.font = '12px "Share Tech Mono", Consolas, monospace';
      ctx.fillStyle = this.accent;
      ctx.fillText(L({ en: 'ENTERING SECTOR', ko: '섹터 진입' }), w / 2, h * 0.46 - Math.min(46, w * 0.06));
      ctx.globalAlpha = 1;
    }
    // skip hint
    ctx.font = '11px "Share Tech Mono", Consolas, monospace';
    ctx.fillStyle = '#3d5a72'; ctx.textAlign = 'right';
    ctx.fillText(t('story.skip'), w - 24, h - 18);
    ctx.restore();
  }
}
