// minigames.js — 10 bonus-stage minigames, each a different genre. Win → rubies.
import { TAU, rand, randInt, clamp, lerp, choice, dist2, sample } from './utils.js';
import { glowSprite } from './effects.js';
import { L, t } from './i18n.js';

// premium per-game accent palette (each bonus stage gets a curated hue)
const ACCENTS = ['#00f0ff', '#ffe94a', '#4aff8f', '#ff2fd6', '#c084fc', '#ff9a3c', '#5b8dff', '#ff5e8a'];
function _hash(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
// rounded-rect path
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function hexToRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

// ---------------------------------------------------------------- host
export class MinigameHost {
  constructor(game, def, onEnd) {
    this.game = game;
    this.def = def;
    this.onEnd = onEnd;
    this.audio = game.audio;
    this.phase = 'intro'; // intro | countdown | play | result
    this.time = 0;
    this.playTime = 0;
    this.countT = 0;
    this.timeMul = game.meta.bonuses().minigameTime || 1; // Time Dilator: >1 = more time
    this.result = null;
    this.resultT = 0;
    this.pf = { x: 0, y: 0, w: 0, h: 0 };
    // premium: each bonus stage gets a curated accent hue
    this.accent = def.color || ACCENTS[_hash((def.icon || '') + L(def.name)) % ACCENTS.length];
    this.accentRgb = hexToRgb(this.accent);
    // juice systems — every game gets these for free
    this.parts = [];   // particles
    this.pops = [];    // floating score popups
    this.confetti = []; // result celebration confetti
    this.shakeT = 0; this.shakeMag = 0;
    this.flashT = 0; this.flashCol = '#fff';
    this.impl = def.create(this);
  }

  limit(sec) { return sec * this.timeMul; }

  // ---- juice API (games call these) ----
  burst(x, y, color, n = 10, speed = 160) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), sp = rand(speed * 0.3, speed);
      this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.3, 0.7), maxLife: 0.7, color, r: rand(1.5, 3.5) });
    }
  }

  popup(x, y, text, color = '#fff', size = 15) {
    this.pops.push({ x, y, text, color, size, life: 0.9 });
  }

  shake(mag = 5) { this.shakeT = 0.25; this.shakeMag = mag; }

  flash(color = '#fff') { this.flashT = 0.18; this.flashCol = color; }

  finish(won) {
    if (this.phase === 'result') return;
    this.phase = 'result';
    this.result = won;
    this.resultT = 0;
    if (won) {
      // celebration shower + falling confetti ribbons from the top of the panel
      for (let i = 0; i < 5; i++) {
        setTimeout(() => this.burst(this.pf.x + rand(0.15, 0.85) * this.pf.w, this.pf.y + rand(0.15, 0.6) * this.pf.h,
          choice(['#4aff8f', '#ffe94a', '#00f0ff', '#ff2fd6']), 16, 220), i * 120);
      }
      for (let i = 0; i < 90; i++) {
        this.confetti.push({
          x: this.pf.x + rand(0, this.pf.w), y: this.pf.y - rand(0, 60),
          vx: rand(-40, 40), vy: rand(60, 190), rot: rand(0, TAU), vr: rand(-6, 6),
          w: rand(4, 9), h: rand(7, 14), color: choice(['#4aff8f', '#ffe94a', '#00f0ff', '#ff2fd6', '#ffffff']), life: rand(1.6, 2.8),
        });
      }
      this.flash('#4aff8f'); this.shake(5);
    } else {
      this.flash('#ff3b5c');
      this.shake(9);
    }
    this.audio.sfx(won ? 'victory' : 'defeat');
  }

  update(dt, input, w, h) {
    const pw = Math.min(w * 0.86, 860), ph = Math.min(h * 0.72, 540);
    this.pf = { x: (w - pw) / 2, y: (h - ph) / 2 + 14, w: pw, h: ph };
    this.time += dt;

    // juice systems tick in every phase
    for (const p of this.parts.slice()) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 1 - 2.4 * dt; p.vy *= 1 - 2.4 * dt;
      p.life -= dt;
      if (p.life <= 0) this.parts.splice(this.parts.indexOf(p), 1);
    }
    for (const p of this.pops.slice()) {
      p.y -= 34 * dt; p.life -= dt;
      if (p.life <= 0) this.pops.splice(this.pops.indexOf(p), 1);
    }
    this.shakeT = Math.max(0, this.shakeT - dt);
    this.flashT = Math.max(0, this.flashT - dt);
    // confetti (result celebration) — gravity + tumble
    for (const c of this.confetti.slice()) {
      c.x += c.vx * dt; c.y += c.vy * dt; c.vy += 240 * dt; c.rot += c.vr * dt; c.life -= dt;
      if (c.life <= 0 || c.y > this.pf.y + this.pf.h + 30) this.confetti.splice(this.confetti.indexOf(c), 1);
    }

    if (this.phase === 'intro') {
      if (input.consumeDash() || input.wasPressed('Enter')) {
        this.phase = 'countdown';
        this.countT = 0;
        this.audio.sfx('uiClick');
      }
    } else if (this.phase === 'countdown') {
      const prev = Math.ceil(3 - this.countT);
      this.countT += dt;
      const now = Math.ceil(3 - this.countT);
      if (now !== prev && now > 0) this.audio.sfx('uiClick');
      if (this.countT >= 3) {
        this.phase = 'play';
        this.audio.sfx('unlock');
        this.flash('#00f0ff');
        if (this.impl.start) this.impl.start(this);
      }
    } else if (this.phase === 'play') {
      this.playTime += dt;
      if (input.wasPressed('Escape')) { this.finish(false); return; }
      this.impl.update(dt, input, this);
    } else {
      this.resultT += dt;
      if (this.resultT > 1.2 && (input.consumeDash() || input.wasPressed('Enter'))) {
        this.onEnd(this.result);
      }
    }
  }

  draw(ctx, w, h) {
    const pf = this.pf, acc = this.accent, [ar, ag, ab] = this.accentRgb, tm = this.time;
    const rgba = (a) => `rgba(${ar},${ag},${ab},${a})`;

    // ================= PREMIUM BACKDROP =================
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0b1022'); bg.addColorStop(0.55, '#070a15'); bg.addColorStop(1, '#03040a');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // aurora: two soft drifting colour clouds (additive)
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const a1 = ctx.createRadialGradient(w * (0.32 + Math.sin(tm * 0.2) * 0.06), h * 0.34, 10, w * 0.32, h * 0.34, Math.max(w, h) * 0.5);
    a1.addColorStop(0, rgba(0.10)); a1.addColorStop(1, rgba(0)); ctx.fillStyle = a1; ctx.fillRect(0, 0, w, h);
    const a2 = ctx.createRadialGradient(w * (0.7 - Math.sin(tm * 0.17) * 0.05), h * 0.66, 10, w * 0.7, h * 0.66, Math.max(w, h) * 0.5);
    a2.addColorStop(0, 'rgba(255,47,214,0.05)'); a2.addColorStop(1, 'rgba(255,47,214,0)'); ctx.fillStyle = a2; ctx.fillRect(0, 0, w, h);
    ctx.restore();
    // faint perspective floor
    ctx.save(); ctx.strokeStyle = rgba(0.05); ctx.lineWidth = 1;
    const scroll = (tm * 0.4) % 1;
    for (let i = 0; i < 12; i++) { const p = Math.pow((i + scroll) / 12, 2); const y = h * 0.52 + p * h * 0.55; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    // parallax motes
    for (let i = 0; i < 40; i++) { const mx = ((i * 149 + tm * (7 + i % 5 * 5)) % (w + 20)) - 10; const my = (i * 83.7) % h; ctx.globalAlpha = 0.06 + 0.1 * Math.sin(tm + i); ctx.fillStyle = i % 3 ? 'rgba(150,200,255,1)' : rgba(1); ctx.fillRect(mx, my, i % 4 ? 2 : 3, i % 4 ? 2 : 3); }
    ctx.globalAlpha = 1; ctx.restore();
    // vignette
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);

    // screen shake wraps the panel + content
    ctx.save();
    if (this.shakeT > 0) { const m = this.shakeMag * (this.shakeT / 0.25); ctx.translate(rand(-m, m), rand(-m, m)); }

    // ================= GLASS PANEL =================
    const R = 18;
    ctx.save();
    ctx.shadowColor = acc; ctx.shadowBlur = 30 + Math.sin(tm * 2) * 6;
    rr(ctx, pf.x, pf.y, pf.w, pf.h, R);
    const pg = ctx.createLinearGradient(0, pf.y, 0, pf.y + pf.h);
    pg.addColorStop(0, 'rgba(24,30,50,0.78)'); pg.addColorStop(1, 'rgba(8,11,20,0.86)');
    ctx.fillStyle = pg; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
    // clip everything panel-related to the rounded card
    ctx.save();
    rr(ctx, pf.x, pf.y, pf.w, pf.h, R); ctx.clip();
    // top sheen highlight
    const sh = ctx.createLinearGradient(0, pf.y, 0, pf.y + pf.h * 0.4);
    sh.addColorStop(0, 'rgba(255,255,255,0.07)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh; ctx.fillRect(pf.x, pf.y, pf.w, pf.h * 0.4);
    // faint inner grid
    ctx.strokeStyle = rgba(0.04); ctx.lineWidth = 1;
    for (let gx = pf.x + 44; gx < pf.x + pf.w; gx += 44) { ctx.beginPath(); ctx.moveTo(gx, pf.y); ctx.lineTo(gx, pf.y + pf.h); ctx.stroke(); }
    for (let gy = pf.y + 44; gy < pf.y + pf.h; gy += 44) { ctx.beginPath(); ctx.moveTo(pf.x, gy); ctx.lineTo(pf.x + pf.w, gy); ctx.stroke(); }
    // accent title strip across the very top
    const ts = ctx.createLinearGradient(pf.x, 0, pf.x + pf.w, 0);
    ts.addColorStop(0, rgba(0)); ts.addColorStop(0.5, rgba(0.7)); ts.addColorStop(1, rgba(0));
    ctx.fillStyle = ts; ctx.fillRect(pf.x, pf.y, pf.w, 3);
    ctx.restore();
    // borders (rounded): inner light + accent
    ctx.save();
    rr(ctx, pf.x + 0.5, pf.y + 0.5, pf.w - 1, pf.h - 1, R); ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = 1; ctx.stroke();
    rr(ctx, pf.x + 2, pf.y + 2, pf.w - 4, pf.h - 4, R - 2); ctx.strokeStyle = rgba(0.45); ctx.lineWidth = 1.5; ctx.stroke();
    // short corner accents
    ctx.strokeStyle = acc; ctx.lineWidth = 2.5; ctx.shadowColor = acc; ctx.shadowBlur = 12; const cl = 20;
    const corner = (cx, cy, sx, sy) => { ctx.beginPath(); ctx.moveTo(cx + sx * cl, cy); ctx.lineTo(cx + sx * 4, cy + sy * 4); ctx.moveTo(cx, cy + sy * cl); ctx.lineTo(cx + sx * 4, cy + sy * 4); ctx.stroke(); };
    corner(pf.x + 3, pf.y + 3, 1, 1); corner(pf.x + pf.w - 3, pf.y + 3, -1, 1);
    corner(pf.x + 3, pf.y + pf.h - 3, 1, -1); corner(pf.x + pf.w - 3, pf.y + pf.h - 3, -1, -1);
    ctx.restore();

    // ================= HEADER CHIP (above panel) =================
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '900 12px "Rajdhani", Consolas, sans-serif';
    ctx.fillStyle = rgba(0.75); ctx.fillText('◆ ' + t('mg.bonus') + ' ◆', w / 2, pf.y - 34);
    ctx.font = 'bold 24px "Audiowide", Consolas, monospace';
    ctx.fillStyle = '#fff'; ctx.shadowColor = acc; ctx.shadowBlur = 16;
    ctx.fillText((this.def.icon ? this.def.icon + '  ' : '') + L(this.def.name), w / 2, pf.y - 12);
    ctx.restore();

    if (this.phase === 'intro') this._drawIntro(ctx, w, pf);
    else if (this.phase === 'countdown') this._drawCountdown(ctx, w, pf);
    else if (this.phase === 'play') this._drawPlay(ctx, w, pf);
    else this._drawResult(ctx, w, pf);

    // ---- particles / popups / confetti over everything ----
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) { ctx.globalAlpha = Math.max(0, p.life / p.maxLife); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); }
    ctx.restore();
    for (const c of this.confetti) {
      ctx.save(); ctx.globalAlpha = Math.min(1, c.life); ctx.translate(c.x, c.y); ctx.rotate(c.rot);
      ctx.fillStyle = c.color; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h * (0.5 + 0.5 * Math.abs(Math.cos(c.rot * 2)))); ctx.restore();
    }
    ctx.save(); ctx.textAlign = 'center';
    for (const p of this.pops) {
      ctx.globalAlpha = Math.min(1, p.life / 0.4);
      ctx.font = `bold ${p.size}px "Rajdhani", Consolas, monospace`;
      ctx.fillStyle = p.color; ctx.shadowColor = p.color; ctx.shadowBlur = 10;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.restore();
    if (this.flashT > 0) { ctx.globalAlpha = (this.flashT / 0.18) * 0.22; ctx.fillStyle = this.flashCol; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
    ctx.restore(); // shake
  }

  _accentRgba(a) { const [r, g, b] = this.accentRgb; return `rgba(${r},${g},${b},${a})`; }

  _drawIntro(ctx, w, pf) {
    const acc = this.accent, tm = this.time, cx = w / 2;
    ctx.save(); ctx.textAlign = 'center';
    // rotating hex medallion with the icon
    const my = pf.y + pf.h * 0.30, pulse = 1 + Math.sin(tm * 3) * 0.06;
    ctx.save(); ctx.translate(cx, my); ctx.scale(pulse, pulse);
    ctx.strokeStyle = this._accentRgba(0.5); ctx.lineWidth = 2; ctx.shadowColor = acc; ctx.shadowBlur = 20;
    for (let ring = 0; ring < 2; ring++) {
      ctx.save(); ctx.rotate(tm * (ring ? -0.4 : 0.6) + ring); ctx.beginPath();
      const rad = ring ? 54 : 44;
      for (let i = 0; i <= 6; i++) { const a = (TAU * i) / 6; const x = Math.cos(a) * rad, y = Math.sin(a) * rad; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.closePath(); ctx.globalAlpha = ring ? 0.4 : 0.85; ctx.stroke(); ctx.restore();
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.font = '42px Consolas, monospace'; ctx.fillStyle = '#fff'; ctx.fillText(this.def.icon, 0, 15);
    ctx.restore();
    // difficulty dots
    const diff = 1 + (_hash(L(this.def.name)) % 3);
    ctx.font = '900 11px "Rajdhani", sans-serif'; ctx.fillStyle = 'rgba(150,170,200,0.7)';
    ctx.fillText(t('mg.difficulty') || 'DIFFICULTY', cx, my + 66);
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(cx - 16 + i * 16, my + 80, 4, 0, TAU); ctx.fillStyle = i < diff ? acc : 'rgba(255,255,255,0.15)'; if (i < diff) { ctx.shadowColor = acc; ctx.shadowBlur = 8; } ctx.fill(); ctx.shadowBlur = 0; }
    // objective box
    const lines = L(this.def.desc).split('\n');
    const boxY = pf.y + pf.h * 0.55, boxW = Math.min(pf.w * 0.72, 460), boxH = 28 + lines.length * 22;
    ctx.save(); rr(ctx, cx - boxW / 2, boxY, boxW, boxH, 10); ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill(); ctx.strokeStyle = this._accentRgba(0.25); ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    ctx.font = '15px "IBM Plex Sans KR", Consolas, sans-serif'; ctx.fillStyle = '#dbe8f5';
    lines.forEach((ln, i) => ctx.fillText(ln, cx, boxY + 24 + i * 22));
    // reward pill
    const rw = t('mg.reward', { n: this.game.minigameReward() }), pw = ctx.measureText(rw).width + 40, py = boxY + boxH + 26;
    ctx.save(); rr(ctx, cx - pw / 2, py - 15, pw, 26, 13); const pg = ctx.createLinearGradient(cx - pw / 2, 0, cx + pw / 2, 0); pg.addColorStop(0, 'rgba(255,215,94,0.15)'); pg.addColorStop(1, 'rgba(255,94,138,0.15)'); ctx.fillStyle = pg; ctx.fill(); ctx.strokeStyle = 'rgba(255,215,94,0.5)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    ctx.font = 'bold 14px Consolas, monospace'; ctx.fillStyle = '#ffe94a'; ctx.shadowColor = '#ffe94a'; ctx.shadowBlur = 8; ctx.fillText(rw, cx, py + 4); ctx.shadowBlur = 0;
    // pulsing start button
    const bp = 0.6 + 0.4 * Math.abs(Math.sin(tm * 3)), by = pf.y + pf.h - 20, bw = 220;
    ctx.save(); rr(ctx, cx - bw / 2, by - 17, bw, 30, 15); ctx.fillStyle = this._accentRgba(0.12 * bp + 0.05); ctx.fill(); ctx.strokeStyle = this._accentRgba(0.4 + 0.4 * bp); ctx.lineWidth = 1.5; ctx.shadowColor = acc; ctx.shadowBlur = 10 * bp; ctx.stroke(); ctx.restore();
    ctx.font = 'bold 13px Consolas, monospace'; ctx.fillStyle = '#fff'; ctx.globalAlpha = bp; ctx.fillText(t('mg.start_hint'), cx, by + 3); ctx.globalAlpha = 1;
    ctx.restore();
  }

  _drawCountdown(ctx, w, pf) {
    const remain = 3 - this.countT, n = Math.ceil(remain), frac = 1 - (remain - Math.floor(remain));
    const cx = w / 2, cy = pf.y + pf.h * 0.5;
    ctx.save(); ctx.textAlign = 'center';
    const cols = { 3: '#ff5e8a', 2: '#ffe94a', 1: '#4aff8f' }, col = cols[n] || this.accent;
    // depleting ring for this beat
    ctx.save(); ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(0, 0, 70, 0, TAU); ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.shadowColor = col; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(0, 0, 70, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - frac)); ctx.stroke();
    ctx.restore();
    // number pops
    const scale = 1 + (1 - frac) * 1.3;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.globalAlpha = Math.min(1, frac * 3);
    ctx.font = 'bold 60px "Audiowide", Consolas, monospace'; ctx.fillStyle = n > 0 ? col : this.accent;
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 30; ctx.textBaseline = 'middle';
    ctx.fillText(n > 0 ? String(n) : 'GO!', 0, 0);
    ctx.restore();
  }

  _drawPlay(ctx, w, pf) {
    ctx.save(); rr(ctx, pf.x, pf.y, pf.w, pf.h, 18); ctx.clip();
    this.impl.draw(ctx, this);
    ctx.restore();
    // premium timer bar (rounded, glowing, pulses when low)
    if (this.impl.timer01) {
      const t01 = clamp(this.impl.timer01(this), 0, 1);
      const bw = pf.w * 0.62, bx = pf.x + (pf.w - bw) / 2, by = pf.y - 9, bh = 6;
      ctx.save();
      rr(ctx, bx, by, bw, bh, 3); ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fill();
      const col = t01 > 0.5 ? '#4aff8f' : t01 > 0.25 ? '#ffe94a' : '#ff3b5c';
      rr(ctx, bx, by, Math.max(bh, bw * t01), bh, 3); ctx.fillStyle = col;
      ctx.shadowColor = col; ctx.shadowBlur = t01 < 0.25 && Math.sin(this.time * 12) > 0 ? 16 : 6; ctx.fill();
      ctx.restore();
    }
    // hud line
    ctx.save(); ctx.textAlign = 'center';
    ctx.font = '13px "Share Tech Mono", Consolas, monospace'; ctx.fillStyle = '#8aa8c0';
    ctx.fillText((this.impl.hud ? this.impl.hud(this) : '') + '   ·   [ESC] ' + t('mg.giveup'), pf.x + pf.w / 2, pf.y + pf.h + 26);
    ctx.restore();
  }

  _drawResult(ctx, w, pf) {
    const won = this.result, cx = w / 2, cy = pf.y + pf.h * 0.34, tm = this.time, rt = this.resultT;
    ctx.save(); ctx.textAlign = 'center';
    // radiating rays
    ctx.save(); ctx.translate(cx, cy); ctx.globalCompositeOperation = 'lighter';
    const rayCol = won ? this.accentRgb.join(',') : '255,59,92';
    const spin = tm * (won ? 0.5 : 0.12);
    for (let i = 0; i < 20; i++) {
      const a = spin + (TAU * i) / 20, len = 130 + Math.sin(tm * 3 + i) * 22;
      ctx.globalAlpha = 0.11 * Math.min(1, rt * 2); ctx.fillStyle = `rgba(${rayCol},1)`;
      ctx.save(); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(0, -4); ctx.lineTo(len, 0); ctx.lineTo(0, 4); ctx.closePath(); ctx.fill(); ctx.restore();
    }
    ctx.restore();
    // banner
    const k = Math.min(1, rt / 0.45), spring = 1 + Math.sin(k * Math.PI) * 0.3;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(spring, spring);
    ctx.font = 'bold 46px "Audiowide", Consolas, monospace'; ctx.fillStyle = won ? '#4aff8f' : '#ff3b5c';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 32; ctx.fillText(won ? t('mg.win') : t('mg.lose'), 0, 0);
    ctx.restore();
    // stars earned (pop in one by one on a win; dim on loss)
    const starY = pf.y + pf.h * 0.5;
    for (let i = 0; i < 3; i++) {
      const at = 0.35 + i * 0.18, lit = won && rt >= at;
      const sk = lit ? Math.min(1, (rt - at) / 0.25) : 1;
      ctx.save(); ctx.translate(cx - 34 + i * 34, starY); ctx.scale(0.6 + sk * (lit ? 0.55 + Math.sin(sk * Math.PI) * 0.25 : 0.4), 0.6 + sk * 0.4);
      ctx.beginPath();
      for (let p = 0; p < 10; p++) { const a = -Math.PI / 2 + (Math.PI * p) / 5, r = p % 2 ? 6 : 14; const x = Math.cos(a) * r, y = Math.sin(a) * r; p ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.closePath();
      ctx.fillStyle = lit ? '#ffe94a' : 'rgba(255,255,255,0.12)'; if (lit) { ctx.shadowColor = '#ffe94a'; ctx.shadowBlur = 14; }
      ctx.fill(); ctx.restore();
    }
    // reward pills slide in
    const rewards = won ? [[`+${this.game.minigameReward()} ◆`, '#ff5e8a'], ['+30 ⬡', '#ffe94a']] : [['+1 ◆', '#ff5e8a'], ['+10 ⬡', '#ffe94a']];
    rewards.forEach(([txt, col], i) => {
      const at = 0.9 + i * 0.22; if (rt < at) return;
      const rk = Math.min(1, (rt - at) / 0.3), py = pf.y + pf.h * 0.66 + i * 30;
      ctx.save(); ctx.globalAlpha = rk;
      const pw = 130; rr(ctx, cx - pw / 2 + (1 - rk) * 30, py - 15, pw, 26, 13); ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.stroke();
      ctx.font = 'bold 17px Consolas, monospace'; ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 8; ctx.textBaseline = 'middle'; ctx.fillText(txt, cx + (1 - rk) * 30, py - 1);
      ctx.restore();
    });
    if (rt > 1.2 && Math.sin(tm * 5) > 0) {
      ctx.font = '13px Consolas, monospace'; ctx.fillStyle = '#6d8aa5'; ctx.textBaseline = 'alphabetic';
      ctx.fillText(t('mg.continue_hint'), cx, pf.y + pf.h - 18);
    }
    ctx.restore();
  }
}

// helpers ------------------------------------------------------------
function mouseIn(input, host) {
  const pf = host.pf;
  return { x: clamp(input.mouseX, pf.x, pf.x + pf.w), y: clamp(input.mouseY, pf.y, pf.y + pf.h) };
}
function glowRect(ctx, x, y, w, h, color) {
  ctx.save();
  ctx.shadowColor = color; ctx.shadowBlur = 12;
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = color + '22';
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}
function glowDot(ctx, x, y, r, color) {
  const spr = glowSprite(color);
  ctx.drawImage(spr, x - r * 2.4, y - r * 2.4, r * 4.8, r * 4.8);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(x, y, r * 0.6, 0, TAU); ctx.fill();
}

// ---------------------------------------------------------------- 1. rhythm
class RhythmGame {
  constructor(host) {
    this.lanes = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
    this.labels = ['D', 'F', 'J', 'K'];
    this.colors = ['#00f0ff', '#4aff8f', '#ff2fd6', '#ffe94a'];
    this.notes = [];
    this.hits = 0; this.misses = 0; this.total = 0;
    this.flash = [0, 0, 0, 0];
    this.lastBeat = -1;
  }
  start(host) {
    const bpm = 112, iv = 60 / bpm;
    let n = 0;
    for (let beat = 4; beat < 60 && n < 44; beat++) {
      if (beat % 8 === 7) continue;               // breathing rests
      const cnt = (beat % 16 === 12) ? 2 : 1;     // occasional chords
      const ls = sample([0, 1, 2, 3], cnt);
      for (const lane of ls) { this.notes.push({ t: beat * iv, lane, state: 'wait' }); n++; }
    }
    this.total = this.notes.length;
    this.iv = iv;
  }
  update(dt, input, host) {
    const now = host.playTime;
    // metronome
    const beat = Math.floor(now / this.iv);
    if (beat !== this.lastBeat) { this.lastBeat = beat; host.audio.sfx('telegraph'); }
    for (let i = 0; i < 4; i++) this.flash[i] = Math.max(0, this.flash[i] - dt * 6);
    // key hits
    for (let i = 0; i < 4; i++) {
      if (input.wasPressed(this.lanes[i])) {
        this.flash[i] = 1;
        let best = null, bestD = 0.18;
        for (const nt of this.notes) {
          if (nt.state !== 'wait' || nt.lane !== i) continue;
          const d = Math.abs(nt.t - now);
          if (d < bestD) { bestD = d; best = nt; }
        }
        if (best) {
          const perfect = bestD < 0.07;
          best.state = perfect ? 'perfect' : 'hit';
          this.hits++;
          this.combo = (this.combo || 0) + 1;
          this.bestCombo = Math.max(this.bestCombo || 0, this.combo);
          host.audio.sfx('chain');
          // judgment feedback at the hit line
          const laneW = Math.min(90, host.pf.w / 6);
          const hx = host.pf.x + host.pf.w / 2 - laneW * 2 + i * laneW + laneW / 2;
          const hy = host.pf.y + host.pf.h - 64;
          host.burst(hx, hy, this.colors[i], perfect ? 14 : 7, perfect ? 220 : 140);
          host.popup(hx, hy - 20, perfect ? 'PERFECT' : 'GOOD', perfect ? '#ffe94a' : '#4aff8f', perfect ? 16 : 13);
          if (this.combo > 0 && this.combo % 10 === 0) {
            host.popup(host.pf.x + host.pf.w / 2, host.pf.y + 60, this.combo + ' COMBO!', '#ff2fd6', 20);
            host.flash('#ff2fd6');
          }
        } else {
          this.combo = 0;
          host.audio.sfx('denied');
        }
      }
    }
    // misses
    for (const nt of this.notes) {
      if (nt.state === 'wait' && now > nt.t + 0.18) {
        nt.state = 'miss'; this.misses++; this.combo = 0;
        host.audio.sfx('hit'); host.shake(2);
      }
    }
    // end
    if (now > this.notes[this.notes.length - 1].t + 1.0) {
      host.finish(this.hits / this.total >= 0.65);
    }
  }
  hud(host) { return `HIT ${this.hits}/${this.total}  ·  COMBO ${this.combo || 0} (BEST ${this.bestCombo || 0})  ·  (≥65%)`; }
  timer01(host) { const last = this.notes.length ? this.notes[this.notes.length - 1].t + 1 : 1; return 1 - host.playTime / last; }
  draw(ctx, host) {
    const pf = host.pf, now = host.playTime;
    const laneW = Math.min(90, pf.w / 6);
    const x0 = pf.x + pf.w / 2 - laneW * 2;
    const hitY = pf.y + pf.h - 70;
    const speed = (pf.h - 100) / 1.5; // px per sec, 1.5s approach
    for (let i = 0; i < 4; i++) {
      const lx = x0 + i * laneW;
      ctx.fillStyle = `rgba(255,255,255,${0.03 + this.flash[i] * 0.1})`;
      ctx.fillRect(lx + 3, pf.y, laneW - 6, pf.h);
      // receptor
      ctx.save();
      ctx.strokeStyle = this.colors[i];
      ctx.lineWidth = this.flash[i] > 0.5 ? 5 : 2.5;
      ctx.shadowColor = this.colors[i];
      ctx.shadowBlur = 10 + this.flash[i] * 20;
      ctx.strokeRect(lx + 8, hitY - 10, laneW - 16, 20);
      ctx.restore();
      ctx.fillStyle = '#6d8aa5';
      ctx.font = 'bold 15px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(this.labels[i], lx + laneW / 2, hitY + 42);
    }
    // notes
    for (const nt of this.notes) {
      if (nt.state !== 'wait') continue;
      const y = hitY - (nt.t - now) * speed;
      if (y < pf.y - 20 || y > pf.y + pf.h + 20) continue;
      const lx = x0 + nt.lane * laneW;
      ctx.save();
      ctx.shadowColor = this.colors[nt.lane];
      ctx.shadowBlur = 14;
      ctx.fillStyle = this.colors[nt.lane];
      ctx.fillRect(lx + 10, y - 7, laneW - 20, 14);
      ctx.restore();
    }
    // accuracy bar
    ctx.fillStyle = '#6d8aa5'; ctx.font = '12px Consolas'; ctx.textAlign = 'left';
  }
}

// ---------------------------------------------------------------- 2. catcher
class CatcherGame {
  constructor(host) { this.items = []; this.caught = 0; this.virus = 0; this.spawnT = 0; }
  update(dt, input, host) {
    const pf = host.pf;
    this.px = mouseIn(input, host).x;
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = rand(0.35, 0.7);
      this.items.push({ x: rand(pf.x + 30, pf.x + pf.w - 30), y: pf.y - 10, v: rand(150, 240) + host.playTime * 4, virus: Math.random() < 0.32 });
    }
    const py = pf.y + pf.h - 34;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.y += it.v * dt;
      if (it.y > py - 8 && it.y < py + 20 && Math.abs(it.x - this.px) < 46) {
        this.items.splice(i, 1);
        if (it.virus) {
          this.virus++; this.streak = 0;
          host.audio.sfx('playerHit');
          host.burst(it.x, py, '#ff3b5c', 14, 200);
          host.popup(it.x, py - 24, 'VIRUS!', '#ff3b5c', 15);
          host.shake(5); host.flash('#ff3b5c');
        } else {
          this.caught++; this.streak = (this.streak || 0) + 1;
          host.audio.sfx('pickup');
          host.burst(it.x, py, '#4aff8f', 8, 160);
          host.popup(it.x, py - 22, this.streak >= 5 ? `+1 ×${this.streak}` : '+1', this.streak >= 5 ? '#ffe94a' : '#4aff8f', this.streak >= 5 ? 15 : 12);
        }
        continue;
      }
      if (it.y > pf.y + pf.h + 16) this.items.splice(i, 1);
    }
    if (this.caught >= 15) host.finish(true);
    if (this.virus >= 3 || host.playTime > host.limit(40)) host.finish(this.caught >= 15);
  }
  hud(host) { return `DATA ${this.caught}/15   VIRUS ${this.virus}/3`; }
  timer01(host) { return 1 - host.playTime / host.limit(40); }
  draw(ctx, host) {
    const pf = host.pf;
    const py = pf.y + pf.h - 34;
    // paddle motion trail
    this._trail = this._trail || [];
    this._trail.push(this.px);
    if (this._trail.length > 6) this._trail.shift();
    this._trail.forEach((tx, i) => {
      ctx.globalAlpha = (i / this._trail.length) * 0.25;
      glowRect(ctx, tx - 46, py, 92, 12, '#00f0ff');
    });
    ctx.globalAlpha = 1;
    glowRect(ctx, this.px - 46, py, 92, 12, '#00f0ff');
    // falling item trails
    ctx.save();
    ctx.globalAlpha = 0.3;
    for (const it of this.items) {
      ctx.strokeStyle = it.virus ? '#ff3b5c' : '#4aff8f';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(it.x, it.y - 18); ctx.lineTo(it.x, it.y - 4); ctx.stroke();
    }
    ctx.restore();
    for (const it of this.items) {
      if (it.virus) {
        ctx.save();
        ctx.translate(it.x, it.y);
        ctx.rotate(host.time * 3);
        ctx.strokeStyle = '#ff3b5c'; ctx.lineWidth = 2;
        ctx.shadowColor = '#ff3b5c'; ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(0, -10); ctx.lineTo(9, 7); ctx.lineTo(-9, 7); ctx.closePath();
        ctx.stroke();
        ctx.restore();
      } else {
        glowDot(ctx, it.x, it.y, 6, '#4aff8f');
      }
    }
  }
}

// ---------------------------------------------------------------- 3. memory
class MemoryGame {
  constructor(host) {
    this.round = 0; this.lens = [3, 4, 5, 6, 7];
    this.seq = []; this.showIdx = -1; this.showT = 0;
    this.inputIdx = 0; this.mode = 'show'; this.lives = 2;
    this.cellFlash = new Array(9).fill(0);
    this.clickedCell = -1;
  }
  start(host) { this.newRound(host); }
  newRound(host) {
    const len = this.lens[this.round];
    this.seq = [];
    for (let i = 0; i < len; i++) this.seq.push(randInt(0, 8));
    this.mode = 'show'; this.showIdx = -1; this.showT = 0.8; this.inputIdx = 0;
  }
  cellRect(i, host) {
    const pf = host.pf;
    const size = Math.min(pf.h - 90, 330);
    const cs = size / 3;
    const x0 = pf.x + pf.w / 2 - size / 2, y0 = pf.y + (pf.h - size) / 2;
    return { x: x0 + (i % 3) * cs + 6, y: y0 + Math.floor(i / 3) * cs + 6, w: cs - 12, h: cs - 12 };
  }
  update(dt, input, host) {
    for (let i = 0; i < 9; i++) this.cellFlash[i] = Math.max(0, this.cellFlash[i] - dt * 3);
    if (this.mode === 'show') {
      this.showT -= dt;
      if (this.showT <= 0) {
        this.showIdx++;
        if (this.showIdx >= this.seq.length) { this.mode = 'input'; }
        else {
          this.cellFlash[this.seq[this.showIdx]] = 1;
          host.audio.sfx('telegraph');
          this.showT = 0.55;
        }
      }
    } else if (this.mode === 'input') {
      if (input.consumeDash()) {
        for (let i = 0; i < 9; i++) {
          const r = this.cellRect(i, host);
          if (input.mouseX >= r.x && input.mouseX <= r.x + r.w && input.mouseY >= r.y && input.mouseY <= r.y + r.h) {
            this.cellFlash[i] = 1;
            if (i === this.seq[this.inputIdx]) {
              this.inputIdx++;
              host.audio.sfx('pickup');
              if (this.inputIdx >= this.seq.length) {
                this.round++;
                host.audio.sfx('waveClear');
                if (this.round >= this.lens.length) { host.finish(true); return; }
                this.newRound(host);
              }
            } else {
              this.lives--;
              host.audio.sfx('denied');
              if (this.lives < 0) { host.finish(false); return; }
              this.newRound(host);
            }
            break;
          }
        }
      }
    }
  }
  hud(host) { return `ROUND ${this.round + 1}/5   LIVES ${Math.max(0, this.lives + 1)}`; }
  draw(ctx, host) {
    for (let i = 0; i < 9; i++) {
      const r = this.cellRect(i, host);
      const f = this.cellFlash[i];
      ctx.save();
      ctx.strokeStyle = f > 0 ? '#ffffff' : '#00f0ff';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#00f0ff';
      ctx.shadowBlur = 8 + f * 24;
      ctx.fillStyle = `rgba(0,240,255,${0.05 + f * 0.5})`;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.restore();
    }
    ctx.textAlign = 'center';
    ctx.font = '14px Consolas, monospace';
    ctx.fillStyle = this.mode === 'show' ? '#ffe94a' : '#4aff8f';
    ctx.fillText(this.mode === 'show' ? t('mg.memory_watch') : t('mg.memory_repeat'), host.pf.x + host.pf.w / 2, host.pf.y + 28);
  }
}

// ---------------------------------------------------------------- 4. maze
class MazeGame {
  constructor(host) {
    this.stage = 0; this.lives = 3; this.started = false;
    // corridors in unit coords (x,y,w,h), start in first rect, goal = last rect
    this.layouts = [
      [[0.02, 0.42, 0.2, 0.16], [0.18, 0.42, 0.1, 0.5], [0.18, 0.82, 0.5, 0.12], [0.6, 0.3, 0.1, 0.64], [0.6, 0.3, 0.38, 0.14]],
      [[0.02, 0.08, 0.14, 0.16], [0.06, 0.08, 0.09, 0.8], [0.06, 0.76, 0.4, 0.13], [0.38, 0.3, 0.1, 0.6], [0.38, 0.3, 0.36, 0.12], [0.66, 0.3, 0.09, 0.6], [0.66, 0.78, 0.32, 0.14]],
      [[0.02, 0.8, 0.16, 0.14], [0.1, 0.5, 0.08, 0.44], [0.1, 0.5, 0.34, 0.1], [0.36, 0.16, 0.08, 0.44], [0.36, 0.16, 0.34, 0.09], [0.62, 0.16, 0.08, 0.5], [0.62, 0.56, 0.24, 0.1], [0.78, 0.56, 0.08, 0.34], [0.78, 0.84, 0.2, 0.12]],
    ];
  }
  rects(host) {
    const pf = host.pf;
    return this.layouts[this.stage].map((r) => ({ x: pf.x + r[0] * pf.w, y: pf.y + r[1] * pf.h, w: r[2] * pf.w, h: r[3] * pf.h }));
  }
  update(dt, input, host) {
    if (host.playTime > host.limit(45)) { host.finish(false); return; }
    const rs = this.rects(host);
    const mx = input.mouseX, my = input.mouseY;
    const inside = rs.some((r) => mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h);
    const startR = rs[0], goalR = rs[rs.length - 1];
    const inStart = mx >= startR.x && mx <= startR.x + startR.w && my >= startR.y && my <= startR.y + startR.h;
    const inGoal = mx >= goalR.x && mx <= goalR.x + goalR.w && my >= goalR.y && my <= goalR.y + goalR.h;
    if (!this.started) {
      if (inStart) { this.started = true; host.audio.sfx('uiClick'); }
      return;
    }
    if (!inside) {
      this.lives--;
      this.started = false;
      host.audio.sfx('playerHit');
      if (this.lives <= 0) host.finish(false);
      return;
    }
    if (inGoal) {
      this.stage++;
      this.started = false;
      host.audio.sfx('waveClear');
      if (this.stage >= this.layouts.length) host.finish(true);
    }
  }
  hud(host) { return `STAGE ${this.stage + 1}
  timer01(host) { return 1 - host.playTime / host.limit(45); }/3   LIVES ${this.lives}   ${Math.max(0, host.limit(45) - host.playTime).toFixed(0)}s`; }
  draw(ctx, host) {
    const rs = this.rects(host);
    rs.forEach((r, i) => {
      const col = i === 0 ? '#4aff8f' : i === rs.length - 1 ? '#ffe94a' : '#00f0ff';
      glowRect(ctx, r.x, r.y, r.w, r.h, col);
    });
    ctx.textAlign = 'center';
    ctx.font = '12px Consolas, monospace';
    const s = rs[0], g = rs[rs.length - 1];
    ctx.fillStyle = '#4aff8f'; ctx.fillText('START', s.x + s.w / 2, s.y + s.h / 2 + 4);
    ctx.fillStyle = '#ffe94a'; ctx.fillText('GOAL', g.x + g.w / 2, g.y + g.h / 2 + 4);
    if (!this.started) {
      ctx.fillStyle = '#6d8aa5';
      ctx.font = '13px Consolas, monospace';
      ctx.fillText(t('mg.maze_hint'), host.pf.x + host.pf.w / 2, host.pf.y + 24);
    }
    // cursor
    glowDot(ctx, mouseIn({ mouseX: host.game.input.mouseX, mouseY: host.game.input.mouseY }, host).x, mouseIn({ mouseX: host.game.input.mouseX, mouseY: host.game.input.mouseY }, host).y, 5, this.started ? '#00f0ff' : '#6d8aa5');
  }
}

// ---------------------------------------------------------------- 5. typing
const TYPE_WORDS = ['FIREWALL', 'KERNEL', 'DAEMON', 'PACKET', 'CIPHER', 'BUFFER', 'SOCKET', 'VECTOR', 'PROXY', 'CACHE', 'MALWARE', 'BINARY', 'ROUTER', 'SYNTAX', 'THREAD', 'MUTEX', 'STACK', 'ARRAY', 'TOKEN', 'SHELL'];
class TypingGame {
  constructor(host) { this.words = []; this.killed = 0; this.leaked = 0; this.spawnT = 0.5; this.target = null; }
  update(dt, input, host) {
    const pf = host.pf;
    this.spawnT -= dt;
    if (this.spawnT <= 0 && this.words.length < 5) {
      this.spawnT = rand(1.4, 2.4) - Math.min(0.9, host.playTime * 0.02);
      const w = choice(TYPE_WORDS.filter((x) => !this.words.some((yw) => yw.text === x)));
      if (w) this.words.push({ text: w, done: 0, x: rand(pf.x + 80, pf.x + pf.w - 80), y: pf.y - 10, v: rand(26, 40) + host.playTime * 0.6 });
    }
    // typed letters
    for (const code of input.pressedQueue) {
      if (!code.startsWith('Key')) continue;
      const ch = code.slice(3);
      if (this.target && this.target.done < this.target.text.length && this.target.text[this.target.done] === ch) {
        this.target.done++;
        host.audio.sfx('pickup');
      } else {
        // switch target: pick the lowest word starting with ch; old target's progress resets
        const cand = this.words
          .filter((w2) => w2 !== this.target && w2.text[0] === ch)
          .sort((a, b) => b.y - a.y)[0];
        if (cand) {
          if (this.target) this.target.done = 0;
          this.target = cand;
          cand.done = 1;
          host.audio.sfx('pickup');
        } else {
          host.audio.sfx('denied'); // wrong key: current progress is kept, just no advance
        }
      }
      if (this.target && this.target.done >= this.target.text.length) {
        this.killed++;
        host.audio.sfx('kill');
        this.words.splice(this.words.indexOf(this.target), 1);
        this.target = null;
      }
    }
    for (let i = this.words.length - 1; i >= 0; i--) {
      const w2 = this.words[i];
      w2.y += w2.v * dt;
      if (w2.y > pf.y + pf.h - 14) {
        this.words.splice(i, 1);
        if (this.target === w2) this.target = null;
        this.leaked++;
        host.audio.sfx('playerHit');
      }
    }
    if (this.killed >= 12) host.finish(true);
    if (this.leaked >= 3) host.finish(false);
  }
  hud() { return `PURGED ${this.killed}/12   LEAKED ${this.leaked}/3`; }
  draw(ctx, host) {
    ctx.textAlign = 'center';
    for (const w2 of this.words) {
      ctx.font = 'bold 17px Consolas, monospace';
      const full = w2.text;
      const doneStr = full.slice(0, w2.done);
      const restStr = full.slice(w2.done);
      const tw = ctx.measureText(full).width;
      ctx.save();
      if (this.target === w2) { ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 12; }
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffe94a';
      ctx.fillText(doneStr, w2.x - tw / 2, w2.y);
      ctx.fillStyle = this.target === w2 ? '#ffffff' : '#8aa8c0';
      ctx.fillText(restStr, w2.x - tw / 2 + ctx.measureText(doneStr).width, w2.y);
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- 6. breakout
class BreakoutGame {
  constructor(host) { this.bricks = []; this.balls = 3; this.destroyed = 0; this.needed = 20; this.ballLive = false; }
  start(host) {
    const pf = host.pf;
    const cols = 8, rows = 4;
    const bw = (pf.w - 60) / cols, bh = 22;
    const colors = ['#ff2fd6', '#ffe94a', '#4aff8f', '#00f0ff'];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      this.bricks.push({ x: pf.x + 30 + c * bw, y: pf.y + 40 + r * (bh + 8), w: bw - 6, h: bh, color: colors[r], alive: true });
    }
    this.resetBall(host);
  }
  resetBall(host) {
    const pf = host.pf;
    this.bx = pf.x + pf.w / 2; this.by = pf.y + pf.h - 90;
    const a = -Math.PI / 2 + rand(-0.5, 0.5);
    const sp = 430;
    this.bvx = Math.cos(a) * sp; this.bvy = Math.sin(a) * sp;
    this.ballLive = true;
  }
  update(dt, input, host) {
    const pf = host.pf;
    this.px = mouseIn(input, host).x;
    const py = pf.y + pf.h - 26;
    if (host.playTime > host.limit(50)) { host.finish(this.destroyed >= this.needed); return; }
    // ball
    this.bx += this.bvx * dt; this.by += this.bvy * dt;
    if (this.bx < pf.x + 8) { this.bx = pf.x + 8; this.bvx = Math.abs(this.bvx); }
    if (this.bx > pf.x + pf.w - 8) { this.bx = pf.x + pf.w - 8; this.bvx = -Math.abs(this.bvx); }
    if (this.by < pf.y + 8) { this.by = pf.y + 8; this.bvy = Math.abs(this.bvy); }
    // paddle
    if (this.by > py - 10 && this.by < py + 12 && Math.abs(this.bx - this.px) < 58 && this.bvy > 0) {
      this.bvy = -Math.abs(this.bvy) * 1.03;
      this.bvx += (this.bx - this.px) * 4;
      host.audio.sfx('uiClick');
    }
    // bricks
    for (const b of this.bricks) {
      if (!b.alive) continue;
      if (this.bx > b.x - 7 && this.bx < b.x + b.w + 7 && this.by > b.y - 7 && this.by < b.y + b.h + 7) {
        b.alive = false;
        this.destroyed++;
        host.audio.sfx('kill');
          host.burst(b.x + b.w / 2, b.y + b.h / 2, b.color, 10, 190);
          host.popup(b.x + b.w / 2, b.y, '+1', b.color, 12);
          if (this.destroyed === this.needed - 3) host.popup(host.pf.x + host.pf.w / 2, host.pf.y + 100, '3 MORE!', '#ffe94a', 18);
        // reflect on dominant axis
        const cx = clamp(this.bx, b.x, b.x + b.w), cy = clamp(this.by, b.y, b.y + b.h);
        if (Math.abs(this.bx - cx) > Math.abs(this.by - cy)) this.bvx = -this.bvx; else this.bvy = -this.bvy;
        break;
      }
    }
    // drop
    if (this.by > pf.y + pf.h + 12) {
      this.balls--;
      host.audio.sfx('playerHit');
      if (this.balls <= 0) { host.finish(this.destroyed >= this.needed); return; }
      this.resetBall(host);
    }
    if (this.destroyed >= this.needed) host.finish(true);
  }
  hud(host) { return `BLOCKS ${this.destroyed}/${this.needed}   BALLS ${this.balls}   ${Math.max(0, host.limit(50) - host.playTime).toFixed(0)}s`; }
  draw(ctx, host) {
    const pf = host.pf;
    for (const b of this.bricks) if (b.alive) glowRect(ctx, b.x, b.y, b.w, b.h, b.color);
    glowRect(ctx, this.px - 58, pf.y + pf.h - 26, 116, 10, '#00f0ff');
    glowDot(ctx, this.bx, this.by, 7, '#ffffff');
  }
}

// ---------------------------------------------------------------- 7. flappy
class FlappyGame {
  constructor(host) { this.y = 0; this.vy = 0; this.gates = []; this.passed = 0; this.lives = 2; this.spawnT = 0; this.inv = 0; }
  start(host) { this.y = host.pf.y + host.pf.h / 2; }
  update(dt, input, host) {
    const pf = host.pf;
    if (input.consumeDash()) { this.vy = -300; host.audio.sfx('dash'); }
    this.vy += 780 * dt;
    this.y += this.vy * dt;
    this.inv = Math.max(0, this.inv - dt);
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 2.0;
      const gap = 170, gy = rand(pf.y + 70, pf.y + pf.h - 70 - gap);
      this.gates.push({ x: pf.x + pf.w + 30, gy, gap, passed: false });
    }
    const px = pf.x + 140;
    for (let i = this.gates.length - 1; i >= 0; i--) {
      const g = this.gates[i];
      g.x -= 190 * dt;
      if (!g.passed && g.x + 24 < px) { g.passed = true; this.passed++; host.audio.sfx('pickup'); }
      if (g.x < pf.x - 60) this.gates.splice(i, 1);
      // collision
      if (this.inv <= 0 && px + 10 > g.x && px - 10 < g.x + 24) {
        if (this.y - 9 < g.gy || this.y + 9 > g.gy + g.gap) this.hit(host);
      }
    }
    if (this.inv <= 0 && (this.y < pf.y + 8 || this.y > pf.y + pf.h - 8)) this.hit(host);
    if (this.passed >= 10) host.finish(true);
  }
  hit(host) {
    this.lives--;
    this.inv = 1.2;
    this.vy = -180;
    this.y = clamp(this.y, host.pf.y + 30, host.pf.y + host.pf.h - 30);
    host.audio.sfx('playerHit');
    if (this.lives < 0) host.finish(false);
  }
  hud() { return `GATES ${this.passed}/10   LIVES ${Math.max(0, this.lives + 1)}`; }
  draw(ctx, host) {
    const pf = host.pf;
    for (const g of this.gates) {
      glowRect(ctx, g.x, pf.y, 24, g.gy - pf.y, '#ff2fd6');
      glowRect(ctx, g.x, g.gy + g.gap, 24, pf.y + pf.h - g.gy - g.gap, '#ff2fd6');
    }
    const px = pf.x + 140;
    if (this.inv <= 0 || Math.floor(host.time * 10) % 2 === 0) {
      ctx.save();
      ctx.translate(px, this.y);
      ctx.rotate(clamp(this.vy / 600, -0.5, 0.6));
      ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 2;
      ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(12, 0); ctx.lineTo(-9, 8); ctx.lineTo(-4, 0); ctx.lineTo(-9, -8);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
  }
}

// ---------------------------------------------------------------- 8. dodge
class DodgeGame {
  constructor(host) { this.bullets = []; this.spawnT = 0.4; this.lives = 3; this.inv = 0; this.goal = 30; }
  update(dt, input, host) {
    const pf = host.pf;
    const m = mouseIn(input, host);
    this.px = m.x; this.py = m.y;
    this.inv = Math.max(0, this.inv - dt);
    this.spawnT -= dt;
    const rate = Math.max(0.16, 0.65 - host.playTime * 0.015);
    if (this.spawnT <= 0) {
      this.spawnT = rate;
      const side = randInt(0, 3);
      let x, y;
      if (side === 0) { x = pf.x - 10; y = rand(pf.y, pf.y + pf.h); }
      else if (side === 1) { x = pf.x + pf.w + 10; y = rand(pf.y, pf.y + pf.h); }
      else if (side === 2) { x = rand(pf.x, pf.x + pf.w); y = pf.y - 10; }
      else { x = rand(pf.x, pf.x + pf.w); y = pf.y + pf.h + 10; }
      const a = Math.atan2(this.py - y, this.px - x) + rand(-0.25, 0.25);
      const sp = rand(140, 220) + host.playTime * 3;
      this.bullets.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp });
    }
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.x < pf.x - 40 || b.x > pf.x + pf.w + 40 || b.y < pf.y - 40 || b.y > pf.y + pf.h + 40) { this.bullets.splice(i, 1); continue; }
      if (this.inv <= 0 && dist2(b.x, b.y, this.px, this.py) < 15 * 15) {
        this.bullets.splice(i, 1);
        this.lives--;
        this.inv = 1.0;
        host.audio.sfx('playerHit');
        if (this.lives <= 0) { host.finish(false); return; }
      }
    }
    if (host.playTime >= this.goal) host.finish(true);
  }
  hud(host) { return `SURVIVE ${Math.max(0, this.goal - host.playTime).toFixed(1)}
  timer01(host) { return 1 - host.playTime / host.limit(25); }s   LIVES ${this.lives}`; }
  draw(ctx, host) {
    for (const b of this.bullets) glowDot(ctx, b.x, b.y, 5, '#ff3b5c');
    if (this.inv <= 0 || Math.floor(host.time * 10) % 2 === 0) glowDot(ctx, this.px, this.py, 8, '#00f0ff');
  }
}

// ---------------------------------------------------------------- 9. reaction
class ReactionGame {
  constructor(host) { this.round = 0; this.success = 0; this.fails = 0; this.state = 'idle'; this.t = 0; this.msg = ''; this.rt = 0; }
  start(host) { this.nextRound(host); }
  nextRound(host) {
    this.round++;
    if (this.round > 5) { host.finish(this.success >= 3); return; }
    this.state = 'wait';
    this.t = rand(1.0, 2.6);
  }
  update(dt, input, host) {
    if (this.state === 'wait') {
      this.t -= dt;
      if (input.consumeDash()) {
        this.fails++; this.state = 'shame'; this.t = 1.0;
        host.audio.sfx('denied');
        host.shake(6); host.flash('#ff3b5c');
        host.popup(host.pf.x + host.pf.w / 2, host.pf.y + host.pf.h / 2 - 60, t('mg.too_early'), '#ff3b5c', 16);
        return;
      }
      if (this.t <= 0) { this.state = 'go'; this.t = 0; host.audio.sfx('bossPhase'); }
    } else if (this.state === 'go') {
      this.t += dt;
      if (input.consumeDash()) {
        this.rt = this.t;
        const cx = host.pf.x + host.pf.w / 2, cy = host.pf.y + host.pf.h / 2;
        if (this.t <= 0.45 * host.timeMul) {
          this.success++;
          host.audio.sfx('waveClear');
          host.burst(cx, cy, '#4aff8f', 18, 260);
          host.popup(cx, cy - 60, Math.round(this.rt * 1000) + 'ms', this.rt < 0.2 ? '#ffe94a' : '#4aff8f', this.rt < 0.2 ? 20 : 16);
          if (this.rt < 0.2) { host.popup(cx, cy - 90, '⚡ LIGHTNING!', '#ffe94a', 15); host.flash('#4aff8f'); }
        } else {
          host.audio.sfx('denied');
          host.popup(cx, cy - 60, Math.round(this.rt * 1000) + 'ms — ' + t('mg.too_slow'), '#ff5e8a', 14);
          host.shake(3);
        }
        this.state = 'shame'; this.t = 1.0;
        return;
      }
      if (this.t > 0.9) { this.state = 'shame'; this.t = 1.0; this.rt = -1; host.audio.sfx('denied'); }
    } else if (this.state === 'shame') {
      this.t -= dt;
      if (this.t <= 0) this.nextRound(host);
    }
    if (this.fails >= 2) host.finish(false);
  }
  hud() { return `ROUND ${Math.min(5, this.round)}/5   OK ${this.success} (need 3)`; }
  draw(ctx, host) {
    const pf = host.pf;
    const cx = pf.x + pf.w / 2, cy = pf.y + pf.h / 2;
    ctx.save();
    ctx.textAlign = 'center';
    if (this.state === 'wait') {
      ctx.strokeStyle = '#6d8aa5'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 70, 0, TAU); ctx.stroke();
      ctx.font = '18px Consolas, monospace';
      ctx.fillStyle = '#6d8aa5';
      ctx.fillText(t('mg.react_wait'), cx, cy + 6);
    } else if (this.state === 'go') {
      const spr = glowSprite('#4aff8f');
      ctx.drawImage(spr, cx - 130, cy - 130, 260, 260);
      ctx.strokeStyle = '#4aff8f'; ctx.lineWidth = 5;
      ctx.shadowColor = '#4aff8f'; ctx.shadowBlur = 30;
      ctx.beginPath(); ctx.arc(cx, cy, 74, 0, TAU); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.font = 'bold 26px Consolas, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(t('mg.react_now'), cx, cy + 9);
    } else {
      ctx.font = '20px Consolas, monospace';
      if (this.rt === -1) { ctx.fillStyle = '#ff3b5c'; ctx.fillText(t('mg.react_slow'), cx, cy); }
      else if (this.rt > 0) {
        const ok = this.rt <= 0.45 * host.timeMul;
        ctx.fillStyle = ok ? '#4aff8f' : '#ff3b5c';
        ctx.fillText(Math.round(this.rt * 1000) + 'ms' + (ok ? ' ✓' : ' ✗'), cx, cy);
      } else { ctx.fillStyle = '#ff3b5c'; ctx.fillText(t('mg.react_early'), cx, cy); }
    }
    ctx.restore();
  }
}

// ---------------------------------------------------------------- 10. stacker
class StackerGame {
  constructor(host) { this.layers = []; this.cur = null; this.goal = 8; this.dir = 1; }
  start(host) {
    const pf = host.pf;
    this.baseW = Math.min(240, pf.w * 0.4);
    this.layers.push({ x: pf.x + pf.w / 2 - this.baseW / 2, w: this.baseW });
    this.newBlock(host);
  }
  newBlock(host) {
    const prev = this.layers[this.layers.length - 1];
    this.cur = { x: host.pf.x + 10, w: prev.w, speed: 240 + this.layers.length * 34 };
    this.dir = 1;
  }
  update(dt, input, host) {
    const pf = host.pf;
    if (!this.cur) return;
    this.cur.x += this.cur.speed * this.dir * dt;
    if (this.cur.x + this.cur.w > pf.x + pf.w - 10) this.dir = -1;
    if (this.cur.x < pf.x + 10) this.dir = 1;
    if (input.consumeDash()) {
      const prev = this.layers[this.layers.length - 1];
      const left = Math.max(this.cur.x, prev.x);
      const right = Math.min(this.cur.x + this.cur.w, prev.x + prev.w);
      const w = right - left;
      if (w <= 6) { host.audio.sfx('playerHit'); host.finish(false); return; }
      this.layers.push({ x: left, w });
      host.audio.sfx(w > prev.w - 8 ? 'waveClear' : 'uiClick');
      if (this.layers.length - 1 >= this.goal) { host.finish(true); return; }
      this.newBlock(host);
    }
  }
  hud() { return `LAYERS ${this.layers.length - 1}/${this.goal}`; }
  draw(ctx, host) {
    const pf = host.pf;
    const bh = 30;
    const baseY = pf.y + pf.h - 30;
    this.layers.forEach((l, i) => {
      glowRect(ctx, l.x, baseY - i * (bh + 4) - bh, l.w, bh, i === 0 ? '#6d8aa5' : '#00f0ff');
    });
    if (this.cur) {
      const y = baseY - this.layers.length * (bh + 4) - bh;
      glowRect(ctx, this.cur.x, y, this.cur.w, bh, '#ffe94a');
    }
  }
}

// ---------------------------------------------------------------- registry
export const MINIGAMES = [
  { id: 'rhythm', icon: '♫', create: (h) => new RhythmGame(h),
    name: { en: 'PULSE SYNC', ko: '펄스 싱크' },
    desc: { en: 'Rhythm game — hit D F J K when notes reach the line.\nHit 75% or more to win.', ko: '리듬게임 — 노트가 라인에 닿는 순간 D F J K.\n75% 이상 적중 시 승리.' } },
  { id: 'catcher', icon: '⛁', create: (h) => new CatcherGame(h),
    name: { en: 'PACKET RAIN', ko: '패킷 레인' },
    desc: { en: 'Move the tray with your mouse. Catch 15 data packets.\nCatch 3 viruses (red) and you fail.', ko: '마우스로 트레이를 움직여 데이터 15개를 받으세요.\n바이러스(빨강) 3개를 받으면 실패.' } },
  { id: 'memory', icon: '▦', create: (h) => new MemoryGame(h),
    name: { en: 'ECHO GRID', ko: '에코 그리드' },
    desc: { en: 'Watch the flashing sequence, then click it back.\nClear all 5 rounds. 3 mistakes allowed total.', ko: '빛나는 순서를 기억했다가 그대로 클릭하세요.\n5라운드 클리어. 실수는 총 3번까지.' } },
  { id: 'maze', icon: '⌘', create: (h) => new MazeGame(h),
    name: { en: 'CIRCUIT TRACE', ko: '서킷 트레이스' },
    desc: { en: 'Guide your cursor through the circuit without leaving it.\nClear 3 circuits in 45s. 3 lives.', ko: '커서가 회로 밖으로 나가지 않게 GOAL까지 이동.\n45초 안에 회로 3개 통과. 기회 3번.' } },
  { id: 'typing', icon: '⌨', create: (h) => new TypingGame(h),
    name: { en: 'WORD STORM', ko: '워드 스톰' },
    desc: { en: 'Type the falling words to purge them.\nPurge 12 before 3 reach the bottom.', ko: '떨어지는 단어를 타이핑해 파괴하세요.\n3개가 바닥에 닿기 전에 12개 정화.' } },
  { id: 'breakout', icon: '▤', create: (h) => new BreakoutGame(h),
    name: { en: 'BRICK.EXE', ko: '브릭.EXE' },
    desc: { en: 'Mouse paddle. Break 24 blocks within 50s.\n3 balls.', ko: '마우스 패들로 공을 튕겨 50초 안에 블록 24개 파괴.\n공은 3개.' } },
  { id: 'flappy', icon: '⇞', create: (h) => new FlappyGame(h),
    name: { en: 'SIGNAL DRIFT', ko: '시그널 드리프트' },
    desc: { en: 'Click / Space to hop. Pass 10 gates.\nYou can take 3 hits.', ko: '클릭/스페이스로 상승. 게이트 10개 통과.\n3번까지 부딪혀도 됩니다.' } },
  { id: 'dodge', icon: '❋', create: (h) => new DodgeGame(h),
    name: { en: 'METEOR FIELD', ko: '메테오 필드' },
    desc: { en: 'Your cursor is the ship. Dodge everything for 30s.\n3 lives.', ko: '커서가 곧 기체입니다. 30초간 모든 탄을 회피.\n기회 3번.' } },
  { id: 'reaction', icon: '⚡', create: (h) => new ReactionGame(h),
    name: { en: 'SPIKE TEST', ko: '스파이크 테스트' },
    desc: { en: 'Wait for green — then click as fast as you can.\nUnder 450ms, 4 of 5 rounds. Early clicks fail.', ko: '초록 신호가 뜨면 최대한 빨리 클릭.\n450ms 이내로 5라운드 중 4번. 미리 누르면 실패.' } },
  { id: 'stacker', icon: '☰', create: (h) => new StackerGame(h),
    name: { en: 'STACK PROTOCOL', ko: '스택 프로토콜' },
    desc: { en: 'Click to drop the sliding block on the stack.\nOverhang is cut off. Stack 8 layers.', ko: '움직이는 블록을 클릭해 쌓으세요. 삐져나온 부분은\n잘려나갑니다. 8층을 쌓으면 승리.' } },
];

// prefer minigames the player hasn't seen this profile yet
export function pickMinigame(meta) {
  const played = meta.data.playedMinigames || [];
  const fresh = MINIGAMES.filter((m) => !played.includes(m.id));
  return choice(fresh.length ? fresh : MINIGAMES);
}
