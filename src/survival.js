// survival.js — ONSLAUGHT. An endless arena horde mode: enemies pour in and chase YOU,
// you dash through them to shred them, survive as long as you can. Escalating intensity,
// combo scoring, health orbs, periodic elite surges. Score → rubies/coins on death.
// Self-contained (screen-space) like Core Defense; canvas HUD.
import { TAU, rand, clamp } from './utils.js';
import { glowSprite } from './effects.js';

const hyp = (a, b) => Math.hypot(a, b);

export class Survival {
  constructor(game, onEnd) {
    this.game = game;
    this.onEnd = onEnd;
    this.w = game.vw; this.h = game.vh;
    this.player = { x: this.w / 2, y: this.h / 2, r: 13, hp: 100, maxHp: 100, speed: 340, dashT: 0, dashCd: 0, dx: 1, dy: 0, inv: 0 };
    this.enemies = []; this.orbs = [];
    this.time = 0; this.score = 0; this.kills = 0; this.combo = 0; this.comboT = 0;
    this.spawnTimer = 0; this.surgeTimer = 18;
    this.done = false; this.dead = false;
    this.msg = ''; this.msgT = 0;
    this.nextScoreMilestone = 2000;
    this._flash('ONSLAUGHT', 1.8);
    try { game.audio.sfx('bossWarn'); game.audio.startMusic(3, 0.6); } catch (e) {}
  }

  _flash(m, tt = 1.4) { this.msg = m; this.msgT = tt; }
  resize(w, h) { this.w = w; this.h = h; }
  get intensity() { return 1 + this.time / 22; } // ramps forever

  end() {
    if (this.done) return;
    this.done = true;
    this.onEnd && this.onEnd(Math.floor(this.score), Math.floor(this.time));
  }

  _spawn(elite) {
    const w = this.w, h = this.h, e = Math.floor(rand(0, 4));
    let x, y;
    if (e === 0) { x = rand(0, w); y = -20; } else if (e === 1) { x = w + 20; y = rand(0, h); }
    else if (e === 2) { x = rand(0, w); y = h + 20; } else { x = -20; y = rand(0, h); }
    const it = this.intensity;
    const fast = !elite && Math.random() < 0.32;
    const hp = Math.round((10 + it * 7) * (elite ? 3.4 : 1));
    this.enemies.push({ x, y, r: elite ? 18 : fast ? 9 : 12, hp, max: hp,
      speed: (fast ? 128 : 74) * (elite ? 0.7 : 1) + it * 3, dmg: elite ? 34 : 16,
      color: elite ? '#ffd75e' : fast ? '#f43f5e' : '#c084fc', sides: elite ? 8 : fast ? 3 : 5,
      spin: rand(-2, 2), ang: 0, elite });
  }

  update(dt, input, w, h) {
    if (this.done) return;
    if (w !== this.w || h !== this.h) this.resize(w, h);
    if (this.dead) { this.game.effects.update(dt); return; }
    this.time += dt;
    if (this.msgT > 0) this.msgT -= dt;
    this.score += dt * 2 * this.intensity * (this.multT > 0 ? 2 : 1); // survival tick (×2 orb doubles it)
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }
    // music tension ramps with survival time
    try { this.game.audio.setIntensity(Math.min(1, 0.55 + this.time / 90)); } catch (e) {}
    // score milestones — a little fanfare every 2000
    if (this.score >= this.nextScoreMilestone) { this.nextScoreMilestone += 2000; this._flash('◆ ' + Math.floor(this.score / 1000) + 'K', 1.1); try { this.game.audio.sfx('unlock'); } catch (e) {} }
    this.game.effects.update(dt);

    const pl = this.player;
    const mv = input.moveVector();
    pl.x = clamp(pl.x + mv.x * pl.speed * dt, 12, w - 12);
    pl.y = clamp(pl.y + mv.y * pl.speed * dt, 12, h - 12);
    if (pl.dashCd > 0) pl.dashCd -= dt;
    if (pl.dashT > 0) pl.dashT -= dt;
    if (pl.inv > 0) pl.inv -= dt;
    if (input.consumeDash() && pl.dashCd <= 0) {
      const a = Math.atan2(input.mouseY - pl.y, input.mouseX - pl.x);
      pl.dx = Math.cos(a); pl.dy = Math.sin(a); pl.dashT = 0.19; pl.dashCd = 0.34; pl.inv = 0.25;
      this.game.audio.sfx('dash'); this.game.effects.shockwave(pl.x, pl.y, '#00f0ff', 60, 6);
    }
    if (pl.dashT > 0) { const ds = 940; pl.x = clamp(pl.x + pl.dx * ds * dt, 12, w - 12); pl.y = clamp(pl.y + pl.dy * ds * dt, 12, h - 12); }

    // spawns — interval shrinks with intensity
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) { this._spawn(false); this.spawnTimer = Math.max(0.18, 1.1 - this.time * 0.012); }
    this.surgeTimer -= dt;
    // 2-second warning before each surge — time to reposition
    if (this.surgeTimer < 2 && !this._surgeWarned) { this._surgeWarned = true; this._flash('⚠ SURGE INCOMING…', 1.6); try { this.game.audio.sfx('telegraph'); } catch (e) {} }
    if (this.surgeTimer <= 0) { this.surgeTimer = 20; this._surgeWarned = false; const n = 3 + Math.floor(this.time / 30); for (let i = 0; i < n; i++) this._spawn(true); this._flash('⚠ SURGE', 1.4); this.game.audio.sfx('bossPhase'); }
    if (this.multT > 0) this.multT -= dt; // ×2 score window ticks down

    // enemies chase player
    for (const en of this.enemies) {
      let ax = pl.x - en.x, ay = pl.y - en.y; const d = hyp(ax, ay) || 1;
      en.x += (ax / d) * en.speed * dt; en.y += (ay / d) * en.speed * dt; en.ang += en.spin * dt;
      if (pl.dashT > 0 && hyp(en.x - pl.x, en.y - pl.y) < en.r + pl.r + 6) { en.hp -= 50; if (en.hp <= 0) this._kill(en); }
      else if (pl.inv <= 0 && hyp(en.x - pl.x, en.y - pl.y) < en.r + pl.r) {
        pl.hp -= en.dmg; pl.inv = 0.6; this.combo = 0;
        this.game.effects.shake(7); this.game.effects.burst(pl.x, pl.y, '#ff3b5c', 12, 240, { size: 4 }); this.game.audio.sfx('playerHit');
        // knock the attacker back
        en.x -= (ax / d) * 40; en.y -= (ay / d) * 40;
        if (pl.hp <= 0) { pl.hp = 0; this._die(); return; }
      }
    }
    this.enemies = this.enemies.filter((e) => !e.dead);

    // orbs (green = heal, purple = ×2 score for 8s)
    for (const o of this.orbs) {
      if (hyp(o.x - pl.x, o.y - pl.y) < 22) {
        o.dead = true;
        if (o.mult) { this.multT = 8; this._flash('×2 SCORE!', 1.1); this.game.audio.sfx('unlock'); this.game.effects.burst(o.x, o.y, '#c084fc', 16, 220, { size: 4 }); }
        else { pl.hp = Math.min(pl.maxHp, pl.hp + 20); this.game.audio.sfx('heal'); this.game.effects.burst(o.x, o.y, '#4aff8f', 10, 160, { size: 3 }); }
      }
    }
    this.orbs = this.orbs.filter((o) => !o.dead);
  }

  _kill(en) {
    en.dead = true; this.kills += 1; this.combo += 1; this.comboT = 2.4;
    this.score += (en.elite ? 60 : 10) * (1 + this.combo * 0.05) * (this.multT > 0 ? 2 : 1);
    this.game.effects.burst(en.x, en.y, en.color, en.elite ? 30 : 14, en.elite ? 420 : 300, { size: en.elite ? 6 : 4 });
    if (en.elite) { this.game.effects.shockwave(en.x, en.y, en.color, 150, 8); this.game.effects.shake(8); }
    this.game.audio.sfx(en.elite ? 'bigExplode' : 'kill');
    if (Math.random() < (en.elite ? 0.8 : 0.06)) this.orbs.push({ x: en.x, y: en.y });
    if (en.elite && Math.random() < 0.35) this.orbs.push({ x: en.x + 14, y: en.y - 8, mult: true }); // ×2 score orb
    // combo milestones — escalating call-out + rising pitch chime
    if (this.combo > 0 && this.combo % 10 === 0) {
      this._flash('COMBO ×' + this.combo + '!', 1.0);
      this.game.effects.shake(4);
      try { this.game.audio.tone({ freq: 660 + Math.min(this.combo, 60) * 12, type: 'triangle', dur: 0.18, vol: 0.16, rev: 0.3 }); } catch (e) {}
    }
  }

  _die() {
    this.dead = true;
    this.game.effects.shake(22);
    this.game.effects.burst(this.player.x, this.player.y, '#00f0ff', 60, 500, { size: 8 });
    this.game.effects.shockwave(this.player.x, this.player.y, '#00f0ff', 300, 12);
    this.game.audio.sfx('defeat');
    setTimeout(() => this.end(), 1600);
  }

  draw(ctx, w, h) {
    const pl = this.player;
    const g = ctx.createRadialGradient(pl.x, pl.y, 30, pl.x, pl.y, Math.max(w, h) * 0.75);
    g.addColorStop(0, '#0a0f1e'); g.addColorStop(1, '#03040a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(192,132,252,0.05)'; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }

    // orbs
    for (const o of this.orbs) { const oc = o.mult ? '#c084fc' : '#4aff8f'; const s = glowSprite(oc); ctx.drawImage(s, o.x - 16, o.y - 16, 32, 32); ctx.fillStyle = oc; ctx.beginPath(); ctx.arc(o.x, o.y, o.mult ? 5 : 4, 0, TAU); ctx.fill(); if (o.mult) { ctx.fillStyle = '#fff'; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center'; ctx.fillText('×2', o.x, o.y - 10); } }

    // enemies
    for (const en of this.enemies) {
      const s = glowSprite(en.color); ctx.globalAlpha = 0.5; ctx.drawImage(s, en.x - en.r * 2, en.y - en.r * 2, en.r * 4, en.r * 4); ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(en.x, en.y); ctx.rotate(en.ang);
      ctx.fillStyle = 'rgba(5,8,18,0.85)'; ctx.strokeStyle = en.color; ctx.lineWidth = 2;
      ctx.beginPath(); for (let i = 0; i < en.sides; i++) { const a = (TAU * i) / en.sides; i ? ctx.lineTo(Math.cos(a) * en.r, Math.sin(a) * en.r) : ctx.moveTo(Math.cos(a) * en.r, Math.sin(a) * en.r); } ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    this.game.effects.draw(ctx, 0, 0);

    // player
    if (!this.dead) {
      ctx.save(); ctx.translate(pl.x, pl.y);
      const aim = Math.atan2(this.game.input.mouseY - pl.y, this.game.input.mouseX - pl.x); ctx.rotate(aim);
      const s = glowSprite('#00f0ff'); ctx.globalAlpha = pl.inv > 0 && Math.sin(this.time * 40) > 0 ? 0.4 : (pl.dashT > 0 ? 1 : 0.75); ctx.drawImage(s, -pl.r * 2, -pl.r * 2, pl.r * 4, pl.r * 4); ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.moveTo(pl.r, 0); ctx.lineTo(-pl.r * 0.7, pl.r * 0.62); ctx.lineTo(-pl.r * 0.3, 0); ctx.lineTo(-pl.r * 0.7, -pl.r * 0.62); ctx.closePath();
      ctx.fillStyle = '#0a1020'; ctx.fill(); ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 2.5; ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 12; ctx.stroke();
      ctx.restore();
    }

    // HUD
    ctx.save(); ctx.textAlign = 'left';
    // hp bar
    const bw = 220, bx = 20, by = 22;
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(bx, by, bw, 14);
    const hpf = clamp(pl.hp / pl.maxHp, 0, 1);
    ctx.fillStyle = hpf > 0.35 ? '#4aff8f' : '#ff3b5c'; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 10; ctx.fillRect(bx, by, bw * hpf, 14); ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.strokeRect(bx, by, bw, 14);
    ctx.fillStyle = '#cfe8ff'; ctx.font = '11px "Share Tech Mono", monospace'; ctx.fillText('HP ' + Math.ceil(pl.hp), bx + 4, by + 11);
    // score + time
    ctx.textAlign = 'right'; ctx.font = '700 26px Audiowide, sans-serif'; ctx.fillStyle = '#fff'; ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 12;
    ctx.fillText(String(Math.floor(this.score)), w - 20, 40); ctx.shadowBlur = 0;
    ctx.font = '12px "Share Tech Mono", monospace'; ctx.fillStyle = 'var(--text-dim)'; ctx.fillStyle = '#8aa8c0';
    const tm = Math.floor(this.time); ctx.fillText(('0' + Math.floor(tm / 60)).slice(-2) + ':' + ('0' + (tm % 60)).slice(-2) + '  ·  ' + this.kills + ' KILLS', w - 20, 58);
    const bestS = (this.game.meta.data.stats && this.game.meta.data.stats.bestOnslaught) || 0;
    if (bestS) ctx.fillText('BEST ' + bestS, w - 20, 74);
    if (this.multT > 0) { ctx.fillStyle = '#c084fc'; ctx.font = 'bold 14px "Share Tech Mono", monospace'; ctx.fillText('×2 SCORE ' + this.multT.toFixed(1) + 's', w - 20, this.multT && bestS ? 92 : 74); }
    // combo
    if (this.combo >= 3) { ctx.textAlign = 'center'; ctx.font = '700 22px Audiowide, sans-serif'; ctx.fillStyle = '#ffe94a'; ctx.shadowColor = '#ff7b00'; ctx.shadowBlur = 12; ctx.globalAlpha = clamp(this.comboT / 2.4, 0.3, 1); ctx.fillText('x' + this.combo + ' COMBO', w / 2, 40); ctx.globalAlpha = 1; ctx.shadowBlur = 0; }
    // flash msg
    if (this.msgT > 0) { ctx.textAlign = 'center'; ctx.globalAlpha = clamp(this.msgT, 0, 1); ctx.font = '700 42px Audiowide, sans-serif'; ctx.fillStyle = '#fff'; ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 22; ctx.fillText(this.msg, w / 2, h * 0.3); ctx.globalAlpha = 1; ctx.shadowBlur = 0; }
    // hint
    ctx.textAlign = 'center'; ctx.font = '11px "Share Tech Mono", monospace'; ctx.fillStyle = '#4a6a85';
    ctx.fillText('[WASD] MOVE · [SPACE/CLICK] DASH TO KILL · [ESC] QUIT', w / 2, h - 16);
    ctx.restore();
  }
}
