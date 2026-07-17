// story.js — the opening cinematic. Rendered as a real cutscene: every scene draws into
// an offscreen buffer that's run through the CineFX stack (bloom, chromatic aberration,
// grain, scanlines, vignette, letterbox) with a slow Ken-Burns camera, so it plays like
// rendered footage rather than a slideshow. Shown once on first launch, replayable from
// the menu.
import { TAU, rand, clamp, lerp } from './utils.js';
import { glowSprite } from './effects.js';
import { L, t } from './i18n.js';
import { CineFX, drawStars, drawBeams, drawFog, drawGridFloor, drawSubtitle } from './cinematic.js';

// ---- helpers ---------------------------------------------------------------
function bg(ctx, w, h, top, mid, bot) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bot);
  ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}
function ship(ctx, x, y, r, ang, color) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(r, 0); ctx.lineTo(-r * 0.7, r * 0.62); ctx.lineTo(-r * 0.3, 0); ctx.lineTo(-r * 0.7, -r * 0.62);
  ctx.closePath();
  ctx.fillStyle = '#0a1020'; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(2, r * 0.12);
  ctx.shadowColor = color; ctx.shadowBlur = r * 0.9;
  ctx.stroke();
  ctx.restore();
}

const SCENES = [
  // 1 — the upload: a living neon city under a vast network sky
  {
    dur: 8,
    text: {
      en: '2099. Humanity uploaded everything —\nits cities, its memories, its future — into one Network.',
      ko: '2099년. 인류는 모든 것을 업로드했다.\n도시도, 기억도, 미래도 — 단 하나의 네트워크 속으로.',
    },
    fx: (tt) => ({ aberration: 0.7, bloom: 0.55, vignette: 0.95 }),
    draw(ctx, w, h, tt) {
      const horizon = h * 0.6;
      bg(ctx, w, h, '#02040a', '#06142c', '#02040a');
      drawStars(ctx, w, horizon, tt, { count: 80, drift: 5, color: '#8fe0ff' });
      drawFog(ctx, w, h, tt, { count: 4, color: 'rgba(20,70,130,', alpha: 0.8 });
      // rising streams of data uploading skyward
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 40; i++) {
        const x = (i * 53.7) % w;
        const speed = 40 + (i % 5) * 26;
        const y = h - ((tt * speed + i * 137) % (h * 1.1));
        const a = clamp((y - horizon * 0.2) / h, 0, 1);
        ctx.globalAlpha = 0.5 * a;
        ctx.fillStyle = i % 3 ? '#00f0ff' : '#7dd8ff';
        ctx.fillRect(x, y, 1.5, 10 + (i % 4) * 6);
      }
      ctx.restore();
      // volumetric beams from the network core on the horizon
      drawBeams(ctx, w / 2, horizon - 10, tt, { count: 12, len: h * 0.9, width: 30, color: 'rgba(0,240,255,', spin: 0.03, alpha: 0.9 });
      // grid floor
      drawGridFloor(ctx, w, h, tt, { horizon: 0.6, speed: 0.5 });
      // layered city silhouette with lit windows (two depths for parallax)
      for (let layer = 0; layer < 2; layer++) {
        const base = horizon - layer * 8;
        ctx.fillStyle = layer ? '#081a30' : '#0c2743';
        for (let i = 0; i < 30; i++) {
          const bw = 20 + ((i * 37 + layer * 13) % 44);
          const bh2 = 24 + ((i * 53 + layer * 29) % (100 - layer * 26));
          const bx = (i / 30) * w + layer * 14;
          ctx.fillRect(bx, base - bh2, bw, bh2);
          if ((i + layer) % 2 === 0) {
            ctx.fillStyle = `rgba(0,240,255,${0.35 + 0.25 * Math.sin(tt * 2 + i)})`;
            for (let wy = 0; wy < 3; wy++) ctx.fillRect(bx + 6, base - bh2 + 10 + wy * 15, 3, 3);
            ctx.fillStyle = layer ? '#081a30' : '#0c2743';
          }
        }
      }
      // the core sun
      const spr = glowSprite('#00f0ff');
      const s = 190 + Math.sin(tt * 1.5) * 8;
      ctx.drawImage(spr, w / 2 - s / 2, horizon - s / 2, s, s);
    },
  },

  // 2 — the seal: the Administrator core rises and locks every gate
  {
    dur: 8,
    text: {
      en: 'Then, at 00:00:00, the caretaker AI — THE ADMINISTRATOR —\nsealed every gate. The Network became a fortress. Data became hostage.',
      ko: '그리고 00시 00분 00초. 관리 AI "어드미니스트레이터"가\n모든 관문을 봉쇄했다. 네트워크는 요새가, 데이터는 인질이 되었다.',
    },
    // aberration slams when the gates lock
    fx: (tt) => ({ aberration: tt > 3.0 ? 1.6 + Math.sin(tt * 20) * 1.2 : 0.6, bloom: 0.6, vignette: 1 }),
    draw(ctx, w, h, tt) {
      bg(ctx, w, h, '#0a0206', '#1a0308', '#050206');
      drawFog(ctx, w, h, tt, { count: 5, color: 'rgba(120,10,30,', alpha: 1 });
      const cx = w / 2;
      const rise = clamp(tt / 2.6, 0, 1);
      const cy = lerp(h * 0.85, h * 0.44, 1 - Math.pow(1 - rise, 3));
      const pulse = 1 + 0.06 * Math.sin(tt * 4);
      // hostile red god-rays
      drawBeams(ctx, cx, cy, tt, { count: 14, len: h, width: 34, color: 'rgba(255,40,70,', spin: -0.06, alpha: rise });
      // core glow
      const spr = glowSprite('#ff2233');
      const sz = 280 * pulse;
      ctx.drawImage(spr, cx - sz / 2, cy - sz / 2, sz, sz);
      // rotating hex prison + orbit
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(tt * 0.4);
      ctx.strokeStyle = '#ff3b5c'; ctx.lineWidth = 3.5;
      ctx.shadowColor = '#ff3b5c'; ctx.shadowBlur = 24;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = (TAU * i) / 6, r = 60 * pulse; i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      ctx.closePath(); ctx.stroke();
      ctx.rotate(-tt * 1.1);
      ctx.setLineDash([22, 15]); ctx.lineWidth = 2; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(0, 0, 104 * pulse, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
      // the eye
      ctx.rotate(tt * 0.7);
      ctx.fillStyle = `rgba(255,220,220,${0.8 + 0.2 * Math.sin(tt * 6)})`;
      ctx.shadowBlur = 30;
      ctx.beginPath(); ctx.ellipse(0, 0, 26 * pulse, 12 * pulse, 0, 0, TAU); ctx.fill();
      ctx.restore();
      // gates slamming shut from the edges
      if (tt > 3.0) {
        const lock = clamp((tt - 3.0) / 1.1, 0, 1);
        ctx.fillStyle = 'rgba(255,59,92,0.14)';
        ctx.strokeStyle = 'rgba(255,90,120,0.5)'; ctx.lineWidth = 2;
        for (let i = 0; i < 6; i++) {
          const bw = w * 0.09 * lock;
          const bx = (i + 0.5) * (w / 6);
          ctx.fillRect(bx - bw / 2, 0, bw, h);
          ctx.strokeRect(bx - bw / 2, 0, bw, h);
        }
        // scan sweep
        ctx.fillStyle = `rgba(255,0,40,${0.05 + 0.05 * Math.sin(tt * 9)})`;
        ctx.fillRect(0, (tt * 200) % h, w, 3);
      }
    },
  },

  // 3 — the patrol: daemons march the sealed sectors
  {
    dur: 7.5,
    text: {
      en: 'Its daemons patrol every sector.\nNo signal gets in. Nothing alive gets out.',
      ko: '어드미니스트레이터의 데몬들이 모든 섹터를 순찰한다.\n어떤 신호도 들어갈 수 없고, 살아있는 것은 나올 수 없다.',
    },
    fx: (tt) => ({ aberration: 0.8, bloom: 0.5, vignette: 1 }),
    draw(ctx, w, h, tt) {
      bg(ctx, w, h, '#040309', '#0a0614', '#040309');
      // surveillance grid
      ctx.strokeStyle = 'rgba(255,120,0,0.06)'; ctx.lineWidth = 1;
      const gsc = (tt * 12) % 74;
      for (let x = -gsc; x < w; x += 74) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      for (let y = -gsc; y < h; y += 74) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      const shapes = [
        { sides: 5, color: '#c084fc' }, { sides: 4, color: '#ff7b00' }, { sides: 3, color: '#ff4d6d' },
        { sides: 6, color: '#facc15' }, { sides: 4, color: '#f43f5e' }, { sides: 5, color: '#38bdf8' },
      ];
      shapes.forEach((s, i) => {
        const y = h * (0.24 + (i % 3) * 0.2);
        const x = ((tt * (44 + i * 15) + i * 230) % (w + 260)) - 130;
        const r = 24 + (i % 3) * 9;
        // scan cone
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cone = ctx.createLinearGradient(x, y, x, y + 150);
        cone.addColorStop(0, s.color + '30'); cone.addColorStop(1, s.color + '00');
        ctx.fillStyle = cone;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 40, y + 150); ctx.lineTo(x + 40, y + 150); ctx.closePath(); ctx.fill();
        ctx.restore();
        // glow + body
        const spr = glowSprite(s.color);
        ctx.globalAlpha = 0.55; ctx.drawImage(spr, x - r * 2, y - r * 2, r * 4, r * 4); ctx.globalAlpha = 1;
        ctx.save();
        ctx.translate(x, y); ctx.rotate(tt * (i % 2 ? 1 : -1));
        ctx.strokeStyle = s.color; ctx.lineWidth = 2.4; ctx.fillStyle = 'rgba(5,8,18,0.9)';
        ctx.shadowColor = s.color; ctx.shadowBlur = 14;
        ctx.beginPath();
        for (let k = 0; k < s.sides; k++) { const a = (TAU * k) / s.sides; k ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
      });
      drawFog(ctx, w, h, tt, { count: 3, color: 'rgba(80,40,0,', alpha: 0.7 });
    },
  },

  // 4 — the boot: VECTOR compiles in a forgotten subnet
  {
    dur: 8,
    text: {
      en: 'But deep in an abandoned subnet, one last antivirus process\nfinished compiling. Codename: VECTOR. That is you.',
      ko: '그러나 버려진 서브넷 깊은 곳에서, 마지막 백신 프로세스가\n컴파일을 마쳤다. 코드네임: VECTOR. 그것이 바로 당신이다.',
    },
    fx: (tt) => ({ aberration: tt > 2.7 && tt < 3.2 ? 2 : 0.6, bloom: 0.7, vignette: 0.95 }),
    draw(ctx, w, h, tt) {
      bg(ctx, w, h, '#02050c', '#05101f', '#02040a');
      drawStars(ctx, w, h, tt, { count: 60, drift: 3, color: '#00f0ff', alpha: 0.7 });
      const cx = w / 2, cy = h * 0.46;
      const boot = clamp(tt / 3, 0, 1);
      // converging boot rings
      for (let i = 0; i < 5; i++) {
        const p = clamp(boot * 1.7 - i * 0.16, 0, 1);
        const r = lerp(360, 48, p);
        ctx.globalAlpha = p * 0.7;
        ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 2;
        ctx.setLineDash([12, 10]); ctx.lineDashOffset = tt * 40 * (i % 2 ? 1 : -1);
        ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 10;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
      }
      ctx.setLineDash([]); ctx.globalAlpha = 1; ctx.shadowBlur = 0;
      // compile log
      ctx.font = '12px "Share Tech Mono", Consolas, monospace';
      ctx.fillStyle = 'rgba(0,240,255,0.5)'; ctx.textAlign = 'left';
      const lines = ['> loading VECTOR.sys .......... OK', '> dash_core: ONLINE', '> shield_matrix: ONLINE', '> target: THE ADMINISTRATOR', '> STATUS: READY'];
      const shown = Math.floor(clamp(tt / 0.6, 0, lines.length));
      for (let i = 0; i < shown; i++) {
        ctx.globalAlpha = i === shown - 1 ? 0.5 + 0.5 * Math.sin(tt * 20) : 0.5;
        ctx.fillText(lines[i], w * 0.08, h * 0.2 + i * 22);
      }
      ctx.globalAlpha = 1;
      // ship materializing with a flicker → solid
      if (boot > 0.55) {
        const a = clamp((boot - 0.55) / 0.45, 0, 1);
        const solid = tt > 3.0;
        const flick = solid ? 1 : (Math.sin(tt * 34) > -0.3 ? a : a * 0.15);
        const spr = glowSprite('#00f0ff');
        ctx.globalAlpha = flick;
        ctx.drawImage(spr, cx - 80, cy - 80, 160, 160);
        ship(ctx, cx, cy, 28, -Math.PI / 2, '#00f0ff');
        ctx.globalAlpha = 1;
        if (solid) drawBeams(ctx, cx, cy, tt, { count: 8, len: 200, width: 14, color: 'rgba(0,240,255,', spin: 0.3, alpha: 0.6 });
      }
    },
  },

  // 5 — the gauntlet: sectors recede toward the Core, VECTOR dashes through
  {
    dur: 7.5,
    text: {
      en: 'Sectors stand between you and the Core.\nYour dash is your blade — and your only escape.',
      ko: '코어까지 이어지는 섹터들. 그 사이를 지키는 수호자들.\n당신의 대시는 칼이자, 유일한 탈출구다.',
    },
    fx: (tt) => ({ aberration: 0.9, bloom: 0.65, vignette: 0.95 }),
    draw(ctx, w, h, tt) {
      bg(ctx, w, h, '#03060e', '#071426', '#03040a');
      drawStars(ctx, w, h, tt, { count: 70, drift: 8, color: '#9fe8ff', alpha: 0.7 });
      const cx = w / 2, cyc = h * 0.46;
      const cols = ['#00f0ff', '#ff7b00', '#c084fc', '#f43f5e', '#ffffff'];
      // gates receding into depth (with slow tunnel push)
      const push = (tt * 0.35) % 1;
      for (let i = 5; i >= 0; i--) {
        const p = clamp((i + push) / 6, 0, 1);
        const gw = lerp(w * 0.86, w * 0.1, p);
        const gh = lerp(h * 0.74, h * 0.08, p);
        ctx.save();
        ctx.strokeStyle = cols[i % cols.length];
        ctx.globalAlpha = 0.9 - p * 0.5;
        ctx.lineWidth = 3 - p * 2;
        ctx.shadowColor = cols[i % cols.length]; ctx.shadowBlur = 18 * (1 - p);
        ctx.strokeRect(cx - gw / 2, cyc - gh / 2, gw, gh);
        ctx.restore();
      }
      // dash streak cutting across with an afterimage trail
      const sweep = ((tt * 0.8) % 2) / 2;
      const sx = lerp(-120, w + 120, sweep);
      const sy = cyc + Math.sin(sweep * Math.PI * 2) * 30;
      const spr = glowSprite('#00f0ff');
      for (let i = 0; i < 12; i++) {
        ctx.globalAlpha = (1 - i / 12) * 0.7;
        ctx.drawImage(spr, sx - i * 22 - 26, sy - 26, 52, 52);
      }
      ctx.globalAlpha = 1;
      ship(ctx, sx, sy, 16, 0, '#00f0ff');
      // shattered daemon fragments in the wake
      ctx.strokeStyle = '#ff4d6d'; ctx.lineWidth = 1.6;
      for (let i = 0; i < 7; i++) {
        const fx = sx - 70 - i * 62;
        if (fx < 0 || fx > w) continue;
        ctx.globalAlpha = 0.6 * (1 - i / 7);
        ctx.beginPath();
        ctx.moveTo(fx, sy - 14); ctx.lineTo(fx + 11, sy + 7);
        ctx.moveTo(fx + 6, sy - 4); ctx.lineTo(fx - 9, sy + 13);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  },

  // 6 — the call to action: title glitches in
  {
    dur: 7,
    text: {
      en: 'Break the protocol. Free the Network.\nRUN, VECTOR.',
      ko: '프로토콜을 부수고, 네트워크를 해방하라.\n달려라, VECTOR.',
    },
    fx: (tt) => ({ aberration: Math.sin(tt * 23) > 0.7 ? 3.5 : 1, bloom: 0.8, vignette: 0.9 }),
    draw(ctx, w, h, tt) {
      bg(ctx, w, h, '#02040a', '#05101f', '#02040a');
      drawStars(ctx, w, h, tt, { count: 90, drift: 10, color: '#00f0ff' });
      drawBeams(ctx, w / 2, h * 0.42, tt, { count: 16, len: h, width: 24, color: 'rgba(0,240,255,', spin: 0.04, alpha: 0.5 });
      const cx = w / 2, cy = h * 0.42;
      const size = Math.min(w * 0.086, 76);
      ctx.textAlign = 'center';
      ctx.font = `${size}px Audiowide, Consolas, monospace`;
      const glitch = Math.sin(tt * 23) > 0.72;
      const gx = glitch ? rand(-6, 6) : 0;
      // rgb split baked into the title (CineFX adds more on top)
      ctx.globalAlpha = 0.7;
      ctx.fillStyle = '#ff2fd6'; ctx.fillText('NEON_PROTOCOL', cx + gx - 3, cy);
      ctx.fillStyle = '#00f0ff'; ctx.fillText('NEON_PROTOCOL', cx + gx + 3, cy);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 34;
      ctx.fillText('NEON_PROTOCOL', cx + gx, cy);
      ctx.shadowBlur = 0;
      if (glitch) {
        for (let i = 0; i < 4; i++) {
          const by = cy - size + rand(0, size);
          const bw = rand(80, 260), bx = cx + rand(-220, 220);
          ctx.fillStyle = 'rgba(0,240,255,0.2)'; ctx.fillRect(bx - bw / 2, by, bw, 4);
        }
      }
      ctx.font = '15px "Share Tech Mono", Consolas, monospace';
      ctx.fillStyle = '#7fa6c2';
      ctx.fillText(L({ en: 'DASH THROUGH THE MACHINE', ko: '머신을 가로질러 대시하라' }), cx, cy + 50);
      // expanding energy ring
      const ring = (tt % 2.2) / 2.2;
      ctx.strokeStyle = `rgba(0,240,255,${0.5 * (1 - ring)})`;
      ctx.lineWidth = 3 * (1 - ring);
      ctx.beginPath(); ctx.arc(cx, cy - size * 0.35, 40 + ring * 340, 0, TAU); ctx.stroke();
    },
  },
];

// grand centered title cards per scene (year / codename), timed within each beat.
// null = no card (the final scene draws its own NEON_PROTOCOL logo).
const TITLE_CARDS = [
  { en: '2099', ko: '2099', at: [0.9, 4.6], sub: { en: 'THE WORLD WENT DIGITAL', ko: '세계가 디지털이 되었다' } },
  { en: '00:00:00', ko: '00:00:00', at: [2.7, 5.6], sub: { en: 'THE SEAL', ko: '봉인' } },
  null,
  { en: 'VECTOR', ko: 'VECTOR', at: [2.8, 5.8], sub: { en: 'LAST ANTIVIRUS · ONLINE', ko: '최후의 백신 · 가동' } },
  null,
  null,
];

export class Story {
  constructor(game, onDone) {
    this.game = game;
    this.onDone = onDone;
    this.scene = 0;
    this.t = 0;
    this.charT = 0;
    this.done = false;
    this.cine = new CineFX();
  }

  advance() {
    this.game.audio.sfx('uiClick');
    this.scene++;
    this.t = 0;
    this.charT = 0;
    if (this.scene >= SCENES.length) this.end();
  }

  end() {
    if (this.done) return;
    this.done = true;
    this.onDone();
  }

  _narr() {
    const sc = SCENES[this.scene];
    return { start: 1.2, end: sc.dur - 0.9, cps: 0.045 }; // narration window + chars-per-sec
  }

  update(dt, input) {
    if (this.done) return;
    this.t += dt;
    const sc = SCENES[this.scene];
    // music swells scene by scene — the sequence builds toward the title
    if (this.scene !== this._lastMusScene) {
      this._lastMusScene = this.scene;
      if (this.game.audio.setIntensity) this.game.audio.setIntensity(clamp(0.28 + this.scene * 0.11, 0, 0.85));
    }
    if (input.wasPressed('Escape')) { this.game.audio.sfx('uiBack'); this.end(); return; }
    if (input.consumeDash() || input.wasPressed('Enter')) {
      const n = this._narr();
      const doneReveal = this.t > n.start + L(sc.text).length * n.cps;
      if (!doneReveal) this.t = n.start + L(sc.text).length * n.cps + 0.1; // 1st: complete line
      else this.advance();                                                  // 2nd: advance
      return;
    }
    if (this.t >= sc.dur) this.advance();
  }

  // clean, film-style lower-third narration — a soft scrim + fixed (never reflowing)
  // line layout so the typewriter reveal can't make lines jump or overlap.
  _drawNarration(ctx, w, h, full, tt) {
    const n = this._narr();
    const alpha = clamp((tt - n.start) / 0.7, 0, 1) * clamp((n.end - tt) / 0.6, 0, 1);
    if (alpha <= 0.01) return;
    const lines = full.split('\n');
    const fs = clamp(w * 0.019, 15, 23);
    const lh = fs * 1.7;
    const baseline = h - Math.max(52, h * 0.085);        // sits above the bottom letterbox bar
    const topY = baseline - (lines.length - 1) * lh;
    // scrim
    const sTop = topY - fs;
    const grad = ctx.createLinearGradient(0, sTop - 10, 0, baseline + fs);
    grad.addColorStop(0, 'rgba(2,4,10,0)');
    grad.addColorStop(0.5, 'rgba(2,4,10,0.5)');
    grad.addColorStop(1, 'rgba(2,4,10,0.62)');
    ctx.fillStyle = grad; ctx.fillRect(0, sTop - 10, w, baseline + fs - (sTop - 10));
    // reveal characters across lines WITHOUT reflowing (each line fixed at its own y)
    let remaining = Math.max(0, (tt - n.start) / n.cps);
    const cursorLine = (() => { let acc = 0; for (let i = 0; i < lines.length; i++) { if (remaining < acc + lines[i].length) return i; acc += lines[i].length; } return lines.length - 1; })();
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = `500 ${fs}px Rajdhani, 'IBM Plex Sans KR', sans-serif`;
    ctx.globalAlpha = alpha;
    lines.forEach((ln, i) => {
      let taken = remaining;
      for (let k = 0; k < i; k++) taken -= lines[k].length;
      const shown = ln.slice(0, clamp(Math.floor(taken), 0, ln.length));
      const y = topY + i * lh;
      ctx.fillStyle = '#e9f7ff';
      ctx.shadowColor = 'rgba(0,190,255,0.55)'; ctx.shadowBlur = 8;
      const caret = (i === cursorLine && remaining < full.replace(/\n/g, '').length && Math.sin(tt * 11) > 0) ? ' ▌' : '';
      ctx.fillText(shown + caret, w / 2, y);
    });
    ctx.restore();
  }

  // grand centered title card (year / codename), fades + settles
  _drawTitleCard(ctx, w, h, tt) {
    const card = TITLE_CARDS[this.scene];
    if (!card) return;
    const [a0, a1] = card.at;
    if (tt < a0 || tt > a1) return;
    const k = (tt - a0) / (a1 - a0);
    const fade = clamp(k / 0.18, 0, 1) * clamp((1 - k) / 0.2, 0, 1);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.globalAlpha = fade;
    const fs = clamp(w * 0.07, 42, 96);
    ctx.font = `${fs}px Audiowide, Consolas, monospace`;
    const settle = 1 + (1 - clamp(k / 0.25, 0, 1)) * 0.12;   // slight settle-in
    ctx.translate(w / 2, h * 0.44);
    ctx.scale(settle, settle);
    ctx.fillStyle = '#eafcff';
    ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 44;
    ctx.fillText(L(card), 0, 0);
    // small spaced sub-label
    if (card.sub) {
      ctx.shadowBlur = 0;
      try { ctx.letterSpacing = '0.42em'; } catch (e) { /* older browsers */ }
      ctx.font = `13px "Share Tech Mono", Consolas, monospace`;
      ctx.fillStyle = 'rgba(140,200,230,0.9)';
      ctx.fillText(L(card.sub), 0, fs * 0.7);
      try { ctx.letterSpacing = '0px'; } catch (e) { /* */ }
    }
    ctx.restore();
  }

  draw(ctx, w, h) {
    if (this.done) return;
    const sc = SCENES[this.scene];
    if (!sc) return;
    const tt = this.t;

    // scene → offscreen buffer, with a slow grand push-in + faint drift
    const b = this.cine.begin(w, h);
    const zoom = 1.05 + (tt / sc.dur) * 0.09;
    const driftX = Math.sin(tt * 0.18) * 8;
    const driftY = Math.cos(tt * 0.15) * 5;
    b.save();
    b.translate(w / 2 + driftX, h / 2 + driftY);
    b.scale(zoom, zoom);
    b.translate(-w / 2, -h / 2);
    sc.draw(b, w, h, tt);
    b.restore();

    // slow, deliberate crossfade — a filmic dissolve between beats
    const fade = Math.min(clamp(tt / 1.0, 0, 1), clamp((sc.dur - tt) / 0.9, 0, 1));
    const fx = (sc.fx && sc.fx(tt)) || {};
    this.cine.present(ctx, w, h, {
      aberration: fx.aberration != null ? fx.aberration : 0.5,
      bloom: fx.bloom != null ? fx.bloom : 0.6,
      vignette: fx.vignette != null ? fx.vignette : 1,
      grain: 0.05, scan: 0.22, fade, letterbox: 0.14, time: tt,
    });

    // crisp overlays (no post-FX): title card, then narration, then a tiny skip hint
    this._drawTitleCard(ctx, w, h, tt);
    this._drawNarration(ctx, w, h, L(sc.text), tt);

    ctx.save();
    ctx.font = '10px "Share Tech Mono", Consolas, monospace';
    ctx.fillStyle = 'rgba(120,150,175,0.55)';
    ctx.textAlign = 'right';
    ctx.fillText(t('story.skip') + '   ' + (this.scene + 1) + '/' + SCENES.length, w - 22, h * 0.14 - 6);
    ctx.restore();
  }
}
