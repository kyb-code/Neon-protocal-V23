// coredefense.js — CORE DEFENSE 2.0. A proper neon tower-defense: protect the central
// Core from waves pouring in from the edges. Between (and during) waves you spend salvaged
// coins on five turret types, three structures and four active abilities, upgrade or sell
// them, and dash in yourself to finish stragglers. Sleek DOM control bar + top HUD over a
// canvas battlefield. Self-contained (screen-space, no campaign world dependency).
import { TAU, rand, clamp } from './utils.js';
import { glowSprite } from './effects.js';
import { t, L } from './i18n.js';

const hyp = (a, b) => Math.hypot(a, b);
const CORE_MAX = 220;
const START_COINS = 180;

// ---- turret catalogue (unlock = min wave reached before it can be built) ----
const TURRETS = {
  gun:    { icon: '⌖', color: '#00f0ff', cost: 55,  range: 195, fireRate: 0.45, dmg: 9,  proj: 'bullet', unlock: 0 },
  cannon: { icon: '◎', color: '#ff7b00', cost: 120, range: 165, fireRate: 1.5,  dmg: 30, proj: 'shell', splash: 62, unlock: 2 },
  frost:  { icon: '❄', color: '#7dd8ff', cost: 95,  range: 155, fireRate: 0.7,  dmg: 4,  proj: 'frost', slow: 0.45, slowT: 1.4, unlock: 3 },
  tesla:  { icon: '⚡', color: '#c084fc', cost: 135, range: 175, fireRate: 0.85, dmg: 12, proj: 'chain', chain: 3, unlock: 4 },
  laser:  { icon: '☀', color: '#ff3b5c', cost: 160, range: 230, fireRate: 0,    dmg: 26, proj: 'beam', unlock: 6 },
};
const TURRET_ORDER = ['gun', 'cannon', 'frost', 'tesla', 'laser'];
// ---- structures ----
const STRUCTS = {
  wall:  { icon: '▮', color: '#8fb3d0', cost: 35, hp: 130 },
  spike: { icon: '✳', color: '#ffe94a', cost: 70, hp: 110, thorn: 24 },
  tar:   { icon: '◍', color: '#4ade80', cost: 60, field: true, r: 76, slow: 0.5 },
};
const STRUCT_ORDER = ['wall', 'spike', 'tar'];
// ---- active abilities (hotkeys Q W E R) ----
// hotkeys deliberately avoid WASD (movement): Q / E / R / F
const ABILITIES = {
  airstrike:  { icon: '✈', key: 'Q', color: '#ff7b00', cd: 11, cost: 40, targeted: true },
  freeze:     { icon: '❄', key: 'F', color: '#7dd8ff', cd: 18, cost: 55 },
  overcharge: { icon: '⚡', key: 'E', color: '#ffe94a', cd: 22, cost: 70 },
  repair:     { icon: '✚', key: 'R', color: '#4aff8f', cd: 14, cost: 50 },
};
const ABILITY_ORDER = ['airstrike', 'freeze', 'overcharge', 'repair'];

export class CoreDefense {
  constructor(game, onEnd) {
    this.game = game;
    this.onEnd = onEnd;
    this.w = game.vw; this.h = game.vh;
    this.core = { x: this.w / 2, y: this.h / 2, hp: CORE_MAX, max: CORE_MAX, r: 32, hit: 0 };
    this.player = { x: this.w / 2, y: this.h / 2 + 130, r: 13, speed: 350, dashT: 0, dashCd: 0, dx: 0, dy: 0 };
    this.enemies = []; this.bullets = []; this.beams = [];
    this.turrets = []; this.walls = []; this.fields = [];
    this.wave = 0; this.coins = START_COINS;
    this.phase = 'build'; this.toSpawn = 0; this.spawnTimer = 0;
    this.time = 0; this.msg = ''; this.msgT = 0; this.done = false;
    this.sel = { kind: 'turret', type: 'gun' };
    this.targeting = null;              // ability id awaiting a target click
    this.overchargeT = 0; this.freezeT = 0;
    this.cool = {}; for (const k in ABILITIES) this.cool[k] = 0;
    this.selectedTurret = null;         // for the upgrade/sell popover
    this._buildUI();
    this._flash('CORE DEFENSE', 2);
    try { game.audio.sfx('bossPhase'); game.audio.startMusic(4, 0.5); } catch (e) {}
  }

  _flash(m, tt = 1.6) { this.msg = m; this.msgT = tt; }
  resize(w, h) { this.w = w; this.h = h; this.core.x = w / 2; this.core.y = h / 2; }

  // =============================================================== DOM UI
  _buildUI() {
    const root = document.getElementById('ui-root');
    const wrap = document.createElement('div');
    wrap.id = 'cd-ui';
    const tbtn = (id, d, kind) => `<button class="cd-btn" data-build="${kind}:${id}" title="${t('cd.' + id)}">
      <span class="cd-ic" style="color:${d.color}">${d.icon}</span><span class="cd-nm">${t('cd.' + id)}</span><span class="cd-cost">⬡${d.cost}</span></button>`;
    const abtn = (id, d) => `<button class="cd-ab" data-ability="${id}" title="${t('cd.' + id)}">
      <span class="cd-ab-key">${d.key}</span><span class="cd-ic" style="color:${d.color}">${d.icon}</span>
      <span class="cd-nm">${t('cd.' + id)}</span><span class="cd-cost">⬡${d.cost}</span><span class="cd-cool" data-cool="${id}"></span></button>`;
    wrap.innerHTML = `
      <div id="cd-top">
        <div class="cd-stat"><span class="cd-lbl">⬡</span><b id="cd-coins">0</b></div>
        <div class="cd-corewrap"><div class="cd-lbl">${t('cd.core')}</div><div class="cd-corebar"><div id="cd-corefill"></div><span id="cd-coretxt"></span></div></div>
        <div class="cd-stat"><span class="cd-lbl">${t('cd.wave')}</span><b id="cd-wave">0</b></div>
        <button class="cd-quit" data-quit="1" title="ESC">✕</button>
      </div>
      <div id="cd-bottom">
        <div id="cd-build">
          <div class="cd-grp">${TURRET_ORDER.map((id) => tbtn(id, TURRETS[id], 'turret')).join('')}</div>
          <div class="cd-grp">${STRUCT_ORDER.map((id) => tbtn(id, STRUCTS[id], 'struct')).join('')}</div>
        </div>
        <div id="cd-abilities">${ABILITY_ORDER.map((id) => abtn(id, ABILITIES[id])).join('')}</div>
        <button id="cd-start" data-start="1">▶ ${t('cd.start')}</button>
      </div>`;
    root.appendChild(wrap);
    this.ui = wrap;
    // stop clicks on the bar from reaching the canvas (no accidental dash/placement)
    ['pointerdown', 'mousedown', 'touchstart'].forEach((ev) => wrap.addEventListener(ev, (e) => e.stopPropagation()));
    wrap.querySelectorAll('[data-build]').forEach((b) => b.addEventListener('click', () => {
      const [kind, type] = b.dataset.build.split(':');
      if (kind === 'turret' && !this._unlocked(type)) { this.game.audio.sfx('denied'); this._flash(this.game.t('cd.locked_at') + ' ' + TURRETS[type].unlock, 1.4); return; }
      this.sel = { kind, type }; this.targeting = null; this.selectedTurret = null;
      this._syncSel(); this.game.audio.sfx('uiClick');
    }));
    wrap.querySelectorAll('[data-ability]').forEach((b) => b.addEventListener('click', () => this._useAbility(b.dataset.ability)));
    wrap.querySelector('[data-start]').addEventListener('click', () => this._startWave());
    wrap.querySelector('[data-quit]').addEventListener('click', () => { this.game.coredef = null; this.destroyUI(); this.game.toMenu(); });
    this._syncSel();
  }

  _syncSel() {
    if (!this.ui) return;
    this.ui.querySelectorAll('[data-build]').forEach((b) => {
      const on = b.dataset.build === this.sel.kind + ':' + this.sel.type;
      b.classList.toggle('on', on);
    });
  }

  _syncUI() {
    if (!this.ui) return;
    const admin = this.game.meta.adminMode;
    this.ui.querySelector('#cd-coins').textContent = admin ? '∞' : this.coins;
    this.ui.querySelector('#cd-wave').textContent = this.wave;
    const frac = clamp(this.core.hp / this.core.max, 0, 1);
    const fill = this.ui.querySelector('#cd-corefill');
    fill.style.width = (frac * 100) + '%';
    fill.style.background = frac > 0.4 ? 'linear-gradient(90deg,#00f0ff,#4aff8f)' : 'linear-gradient(90deg,#ff3b5c,#ff7b00)';
    this.ui.querySelector('#cd-coretxt').textContent = Math.ceil(this.core.hp) + '/' + this.core.max;
    // ability cooldowns
    for (const id of ABILITY_ORDER) {
      const el = this.ui.querySelector(`[data-cool="${id}"]`);
      if (!el) continue;
      const c = this.cool[id], cd = ABILITIES[id].cd;
      el.style.height = c > 0 ? (clamp(c / cd, 0, 1) * 100) + '%' : '0%';
    }
    // turret unlock gating — locked buttons dim and show the unlock wave
    this.ui.querySelectorAll('[data-build^="turret:"]').forEach((b) => {
      const type = b.dataset.build.split(':')[1];
      const locked = !this._unlocked(type);
      b.classList.toggle('locked', locked);
      let lk = b.querySelector('.cd-lock');
      if (locked) { if (!lk) { lk = document.createElement('span'); lk.className = 'cd-lock'; b.appendChild(lk); } lk.textContent = '🔒 W' + TURRETS[type].unlock; }
      else if (lk) lk.remove();
    });
    // build bar only in build phase; abilities always; start only in build
    this.ui.querySelector('#cd-build').style.display = this.phase === 'build' ? 'flex' : 'none';
    this.ui.querySelector('#cd-start').style.display = this.phase === 'build' ? 'block' : 'none';
  }

  destroyUI() { if (this.ui) { this.ui.remove(); this.ui = null; } }

  end(victory) {
    if (this.done) return;
    this.done = true; this.destroyUI();
    this.onEnd && this.onEnd(this.wave, this.coins);
  }

  // =============================================================== update
  update(dt, input, w, h) {
    if (this.done) return;
    if (w !== this.w || h !== this.h) this.resize(w, h);
    this.time += dt;
    if (this.msgT > 0) this.msgT -= dt;
    if (this.overchargeT > 0) this.overchargeT -= dt;
    if (this.freezeT > 0) this.freezeT -= dt;
    for (const k in this.cool) if (this.cool[k] > 0) this.cool[k] -= dt;
    this.game.effects.update(dt);

    // movement
    const mv = input.moveVector();
    this.player.x = clamp(this.player.x + mv.x * this.player.speed * dt, 12, w - 12);
    this.player.y = clamp(this.player.y + mv.y * this.player.speed * dt, 12, h - 130);
    if (this.player.dashCd > 0) this.player.dashCd -= dt;
    if (this.player.dashT > 0) this.player.dashT -= dt;
    if (this.core.hit > 0) this.core.hit -= dt;

    // ability hotkeys
    for (const id of ABILITY_ORDER) if (input.wasPressed('Key' + ABILITIES[id].key)) this._useAbility(id);

    const clicked = input.consumeDash();
    if (this.phase === 'build') this._updateBuild(dt, input, clicked);
    else if (this.phase === 'wave') this._updateWave(dt, input, clicked);
    this._syncUI();
  }

  _canvasClick(input) {
    return { x: input.mouseX, y: input.mouseY };
  }

  _updateBuild(dt, input, clicked) {
    if (input.wasPressed('Space') || input.wasPressed('Enter')) { this._startWave(); return; }
    if (!clicked) return;
    const { x, y } = this._canvasClick(input);
    if (y > this.h - 96) return;            // clicks over the bottom bar are DOM's
    if (this.targeting) { this._resolveTarget(x, y); return; }
    // click an existing turret → open upgrade/sell
    const hit = this.turrets.find((tr) => hyp(tr.x - x, tr.y - y) < tr.r + 8);
    if (hit) { this._upgradeTurret(hit); return; }
    this._place(x, y);
  }

  _unlocked(type) { return this.game.meta.adminMode || this.wave >= (TURRETS[type] ? TURRETS[type].unlock : 0); }

  _place(x, y) {
    const admin = this.game.meta.adminMode;
    const isT = this.sel.kind === 'turret';
    const d = isT ? TURRETS[this.sel.type] : STRUCTS[this.sel.type];
    if (!d) return;
    if (isT && !this._unlocked(this.sel.type)) { this.game.audio.sfx('denied'); this._flash(this.game.t('cd.locked_at') + ' ' + TURRETS[this.sel.type].unlock, 1.4); return; }
    if (!admin && this.coins < d.cost) { this._deny(); return; }
    if (hyp(x - this.core.x, y - this.core.y) < this.core.r + 30) { this._deny(); return; }
    const all = [...this.turrets, ...this.walls, ...this.fields];
    if (all.some((o) => hyp(o.x - x, o.y - y) < 32)) { this._deny(); return; }
    if (!admin) this.coins -= d.cost;
    if (isT) this.turrets.push({ x, y, r: 15, cd: 0, level: 1, type: this.sel.type, beamT: 0, target: null });
    else if (this.sel.type === 'tar') this.fields.push({ x, y, r: STRUCTS.tar.r, slow: STRUCTS.tar.slow });
    else this.walls.push({ x, y, r: 20, hp: d.hp, max: d.hp, type: this.sel.type });
    this.game.audio.sfx('purchase');
    this.game.effects.shockwave(x, y, d.color, 44, 6);
  }

  _deny() { this.game.audio.sfx('denied'); this._flash(this.game.t('cd.no_coins')); }

  _upgradeTurret(tr) {
    const lvl = tr.level || 1;
    if (lvl >= 4) { this.game.audio.sfx('denied'); this._flash(this.game.t('cd.max_lvl')); return; }
    const cost = 40 + lvl * 35;
    const admin = this.game.meta.adminMode;
    if (!admin && this.coins < cost) { this._deny(); return; }
    if (!admin) this.coins -= cost;
    tr.level = lvl + 1;
    this.game.audio.sfx('purchase');
    this.game.effects.shockwave(tr.x, tr.y, '#ffe94a', 50, 6);
  }

  // ------------- abilities -------------
  _useAbility(id) {
    const d = ABILITIES[id];
    if (!d || this.cool[id] > 0) { this.game.audio.sfx('denied'); return; }
    const admin = this.game.meta.adminMode;
    if (!admin && this.coins < d.cost) { this._deny(); return; }
    if (d.targeted) { this.targeting = id; this._flash(this.game.t('cd.aim'), 1.2); this.game.audio.sfx('uiClick'); return; }
    if (!admin) this.coins -= d.cost;
    this.cool[id] = d.cd;
    if (id === 'freeze') { this.freezeT = 3; this.game.effects.shockwave(this.core.x, this.core.y, '#7dd8ff', 400, 10); this.game.audio.sfx('shieldUp'); }
    else if (id === 'overcharge') { this.overchargeT = 6; this.game.audio.sfx('levelup'); }
    else if (id === 'repair') { this.core.hp = Math.min(this.core.max, this.core.hp + 80); this.game.effects.shockwave(this.core.x, this.core.y, '#4aff8f', 90, 6); this.game.audio.sfx('heal'); }
  }

  _resolveTarget(x, y) {
    const id = this.targeting; this.targeting = null;
    const d = ABILITIES[id]; const admin = this.game.meta.adminMode;
    if (!admin && this.coins < d.cost) { this._deny(); return; }
    if (!admin) this.coins -= d.cost;
    this.cool[id] = d.cd;
    if (id === 'airstrike') {
      const r = 140;
      // telegraph, then boom
      this.game.effects.shockwave(x, y, '#ff7b00', r, 3);
      setTimeout(() => {
        if (this.done) return;
        this.game.effects.burst(x, y, '#ff7b00', 40, 460, { size: 6 });
        this.game.effects.shockwave(x, y, '#ffe94a', r * 1.4, 10);
        this.game.effects.shake(12);
        this.game.audio.sfx('bigExplode');
        for (const e of this.enemies) if (!e.dead && hyp(e.x - x, e.y - y) < r + e.r) { e.hp -= 120; if (e.hp <= 0) this._kill(e); }
      }, 700);
    }
  }

  // ------------- waves -------------
  _startWave() {
    if (this.phase !== 'build') return;
    this.wave += 1;
    this.phase = 'wave';
    this.bossWave = this.wave % 5 === 0;
    this.bossSpawned = false;
    this.toSpawn = this.bossWave ? 8 + this.wave : 6 + this.wave * 3;
    this.spawnTimer = 0;
    this.selectedTurret = null;
    this.game.audio.sfx(this.bossWave ? 'bossPhase' : 'bossWarn');
    this._flash((this.bossWave ? '☠ ' : '') + this.game.t('cd.wave') + ' ' + this.wave, 1.8);
    // tension climbs with the wave; boss waves punch harder
    try { this.game.audio.setIntensity(Math.min(1, 0.5 + this.wave * 0.03 + (this.bossWave ? 0.2 : 0))); } catch (e) {}
    if (this.bossWave) { this.game.effects.shockwave(this.core.x, this.core.y, '#ff3b5c', 160, 8); this.game.effects.shake(10); }
  }

  _edgePos() {
    const w = this.w, h = this.h, e = Math.floor(rand(0, 4));
    if (e === 0) return { x: rand(0, w), y: -24 };
    if (e === 1) return { x: w + 24, y: rand(0, h - 100) };
    if (e === 2) return { x: rand(0, w), y: h - 100 };
    return { x: -24, y: rand(0, h - 100) };
  }

  _spawnEnemy() {
    const wv = this.wave, p = this._edgePos();
    const roll = Math.random();
    const tanky = roll < Math.min(0.35, 0.08 + wv * 0.02);
    const fast = !tanky && roll < 0.45;
    const hp = Math.round((13 + wv * 6) * (tanky ? 2.5 : 1));
    this.enemies.push({ x: p.x, y: p.y, r: tanky ? 16 : fast ? 9 : 12, hp, max: hp,
      speed: (fast ? 120 : tanky ? 50 : 78) + wv * 2, baseSpeed: (fast ? 120 : tanky ? 50 : 78) + wv * 2,
      dmg: tanky ? 26 : 12, color: tanky ? '#ff7b00' : fast ? '#f43f5e' : '#c084fc',
      sides: tanky ? 6 : fast ? 3 : 5, spin: rand(-2, 2), slowT: 0, ang: 0 });
  }

  _spawnBoss() {
    const p = this._edgePos(), hp = 340 + this.wave * 70;
    this.enemies.push({ x: p.x, y: p.y, r: 34, hp, max: hp, speed: 44 + this.wave, baseSpeed: 44 + this.wave,
      dmg: 80, color: '#ffd75e', sides: 8, spin: 0.6, boss: true, slowT: 0, ang: 0 });
  }

  _updateWave(dt, input, clicked) {
    const w = this.w, h = this.h, core = this.core, pl = this.player;
    if (this.toSpawn > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        if (this.bossWave && !this.bossSpawned) { this._spawnBoss(); this.bossSpawned = true; }
        else this._spawnEnemy();
        this.toSpawn -= 1;
        this.spawnTimer = Math.max(0.24, 0.85 - this.wave * 0.025);
      }
    }
    // player dash / ability target click
    if (clicked) {
      if (this.targeting) { this._resolveTarget(input.mouseX, input.mouseY); }
      else if (pl.dashCd <= 0) {
        const a = Math.atan2(input.mouseY - pl.y, input.mouseX - pl.x);
        pl.dx = Math.cos(a); pl.dy = Math.sin(a); pl.dashT = 0.18; pl.dashCd = 0.45;
        this.game.audio.sfx('dash'); this.game.effects.shockwave(pl.x, pl.y, '#00f0ff', 60, 6);
      }
    }
    if (pl.dashT > 0) { const ds = 920; pl.x = clamp(pl.x + pl.dx * ds * dt, 12, w - 12); pl.y = clamp(pl.y + pl.dy * ds * dt, 12, h - 130); }

    const frozen = this.freezeT > 0;
    // enemies
    for (const e of this.enemies) {
      if (e.slowT > 0) e.slowT -= dt;
      const slowMul = e._fieldSlow || (e.slowT > 0 ? 0.5 : 1);
      e._fieldSlow = 0;
      // tar fields slow
      for (const f of this.fields) if (hyp(e.x - f.x, e.y - f.y) < f.r) e._fieldSlow = 1 - f.slow;
      const eff = frozen ? 0 : Math.min(slowMul, e._fieldSlow || 1);
      let ax = core.x - e.x, ay = core.y - e.y; const d = hyp(ax, ay) || 1; ax /= d; ay /= d;
      for (const wl of this.walls) { const wx = e.x - wl.x, wy = e.y - wl.y, wd = hyp(wx, wy); if (wd < wl.r + e.r + 24 && wd > 0) { const fr = (wl.r + e.r + 24 - wd) / 38; ax += (wx / wd) * fr * 1.7; ay += (wy / wd) * fr * 1.7; } }
      const m = hyp(ax, ay) || 1;
      e.x += (ax / m) * e.speed * eff * dt; e.y += (ay / m) * e.speed * eff * dt;
      e.ang += e.spin * dt * eff;
      if (hyp(e.x - core.x, e.y - core.y) < core.r + e.r) {
        core.hp -= e.dmg; e.dead = true; core.hit = 0.3;
        this.game.effects.burst(e.x, e.y, '#ff3b5c', 12, 260, { size: 4 }); this.game.effects.shake(6); this.game.audio.sfx('playerHit');
        const frac = core.hp / core.max; // critical-core tension callout
        if (frac < 0.22 && !this._crit) { this._crit = true; this._flash('⚠ CORE CRITICAL', 1.4); this.game.effects.shake(14); this.game.effects.shockwave(core.x, core.y, '#ff3b5c', 120, 7); this.game.audio.sfx('bossWarn'); }
        else if (frac > 0.45) this._crit = false;
        if (core.hp <= 0) { core.hp = 0; this._lose(); return; }
      }
      if (pl.dashT > 0 && hyp(e.x - pl.x, e.y - pl.y) < e.r + pl.r + 6) { e.hp -= 45; if (e.hp <= 0) this._kill(e); }
      for (const wl of this.walls) { if (hyp(e.x - wl.x, e.y - wl.y) < wl.r + e.r) { wl.hp -= e.dmg * dt * 2; if (wl.type === 'spike') { e.hp -= STRUCTS.spike.thorn * dt; if (e.hp <= 0) this._kill(e); } if (wl.hp <= 0) wl.dead = true; } }
    }

    // turrets
    const ocDmg = this.overchargeT > 0 ? 1.5 : 1, ocRate = this.overchargeT > 0 ? 0.5 : 1;
    for (const tr of this.turrets) {
      const d = TURRETS[tr.type]; const lvl = tr.level || 1;
      const range = d.range + (lvl - 1) * 30;
      const dmg = d.dmg * (1 + (lvl - 1) * 0.5) * ocDmg;
      // acquire nearest
      let best = null, bd = range;
      for (const e of this.enemies) { if (e.dead) continue; const dd = hyp(e.x - tr.x, e.y - tr.y); if (dd < bd) { bd = dd; best = e; } }
      tr.target = best;
      if (d.proj === 'beam') {
        // laser: continuous beam, damage while locked
        if (best) { best.hp -= dmg * dt; tr.beamT = 0.05; best.slowT = Math.max(best.slowT, 0); if (best.hp <= 0) this._kill(best); }
        continue;
      }
      tr.cd -= dt;
      if (tr.cd <= 0 && best) {
        tr.cd = d.fireRate * ocRate;
        tr.muzzle = 0.08;
        const a = Math.atan2(best.y - tr.y, best.x - tr.x);
        if (d.proj === 'chain') this._chainZap(tr, best, dmg, d.chain);
        else this.bullets.push({ x: tr.x, y: tr.y, vx: Math.cos(a) * 600, vy: Math.sin(a) * 600, dmg, life: 1.1, proj: d.proj, color: d.color, splash: d.splash || 0, slow: d.slow || 0, slowT: d.slowT || 0 });
      }
      if (tr.muzzle > 0) tr.muzzle -= dt;
    }

    // bullets
    for (const b of this.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      if (b.life <= 0) { b.dead = true; continue; }
      for (const e of this.enemies) {
        if (e.dead) continue;
        if (hyp(e.x - b.x, e.y - b.y) < e.r + 4) {
          b.dead = true;
          if (b.splash) { this.game.effects.shockwave(b.x, b.y, b.color, b.splash, 5); for (const o of this.enemies) if (!o.dead && hyp(o.x - b.x, o.y - b.y) < b.splash) { o.hp -= b.dmg; if (o.hp <= 0) this._kill(o); } }
          else { e.hp -= b.dmg; if (b.slow) { e.slowT = Math.max(e.slowT, b.slowT); } if (e.hp <= 0) this._kill(e); }
          this.game.effects.burst(b.x, b.y, b.color, 3, 140, { size: 2 });
          break;
        }
      }
    }

    this.enemies = this.enemies.filter((e) => !e.dead);
    this.bullets = this.bullets.filter((b) => !b.dead);
    this.walls = this.walls.filter((wl) => !wl.dead);

    if (this.toSpawn === 0 && this.enemies.length === 0) {
      const bonus = 45 + this.wave * 14;
      // INTEREST — banked coins earn 5% per cleared wave (rewards saving between waves)
      const interest = Math.floor(this.coins * 0.05);
      this.coins += bonus + interest; this.phase = 'build';
      this.game.audio.sfx('victory');
      // announce any turret that just became available
      const unlocked = TURRET_ORDER.find((k) => TURRETS[k].unlock === this.wave);
      if (unlocked) { this._flash('🔓 ' + this.game.t('cd.new_turret') + ': ' + this.game.t('cd.' + unlocked), 2.6); this.game.audio.sfx('unlock'); }
      else this._flash(this.game.t('cd.cleared') + ' +⬡' + bonus + (interest ? ' (+⬡' + interest + ' 💰)' : ''), 2.2);
      // forecast: warn if the NEXT wave is a boss wave
      const startBtn = this.ui && this.ui.querySelector('#cd-start');
      if (startBtn) startBtn.innerHTML = ((this.wave + 1) % 5 === 0 ? '☠ ' : '▶ ') + this.game.t('cd.start') + ((this.wave + 1) % 5 === 0 ? ' — BOSS!' : '');
    }
  }

  _chainZap(tr, first, dmg, jumps) {
    let cur = first; const hitSet = new Set(); const pts = [{ x: tr.x, y: tr.y }];
    for (let j = 0; j <= jumps && cur; j++) {
      hitSet.add(cur); cur.hp -= dmg; pts.push({ x: cur.x, y: cur.y });
      if (cur.hp <= 0) this._kill(cur);
      let nx = null, nd = 130;
      for (const e of this.enemies) { if (e.dead || hitSet.has(e)) continue; const dd = hyp(e.x - cur.x, e.y - cur.y); if (dd < nd) { nd = dd; nx = e; } }
      cur = nx;
    }
    this.beams.push({ pts, life: 0.14, color: '#c084fc' });
  }

  _kill(e) {
    e.dead = true;
    this.coins += e.boss ? 130 : 8;
    this.game.effects.burst(e.x, e.y, e.color, e.boss ? 42 : 14, e.boss ? 520 : 300, { size: e.boss ? 7 : 4 });
    if (e.boss) { this.game.effects.shockwave(e.x, e.y, e.color, 190, 9); this.game.effects.shake(11); }
    this.game.audio.sfx(e.boss ? 'bigExplode' : 'kill');
  }

  _lose() {
    this.phase = 'over';
    this.game.effects.shake(26);
    this.game.effects.burst(this.core.x, this.core.y, '#ff3b5c', 70, 520, { size: 8 });
    this.game.effects.shockwave(this.core.x, this.core.y, '#ff3b5c', 340, 13);
    this.game.audio.sfx('defeat');
    setTimeout(() => this.end(false), 1500);
  }

  // detailed animated turret: rotating base, level rings, aim-tracking head
  _drawTurret(ctx, tr) {
    const d = TURRETS[tr.type]; const lvl = tr.level || 1; const col = d.color;
    const ta = tr.target ? Math.atan2(tr.target.y - tr.y, tr.target.x - tr.x) : (tr._idle = (tr._idle || 0) + 0.004, tr._idle);
    if (tr.aim === undefined) tr.aim = ta;
    const da = ((ta - tr.aim + Math.PI * 3) % TAU) - Math.PI; tr.aim += da * 0.25;
    const R = tr.r + (lvl - 1) * 1.5;
    ctx.save(); ctx.translate(tr.x, tr.y);
    ctx.shadowColor = col; ctx.shadowBlur = 10 + lvl * 3;
    // rotating dashed halo (+ a ring per level)
    ctx.strokeStyle = col; ctx.lineWidth = 1.5;
    ctx.save(); ctx.rotate(this.time * 0.5 * (tr.type === 'tesla' ? 2.2 : 1));
    ctx.globalAlpha = 0.6; ctx.setLineDash([4, 5]); ctx.beginPath(); ctx.arc(0, 0, R + 6, 0, TAU); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
    for (let i = 1; i < lvl; i++) { ctx.globalAlpha = 0.22; ctx.beginPath(); ctx.arc(0, 0, R + 6 + i * 4, 0, TAU); ctx.stroke(); }
    ctx.globalAlpha = 1;
    // hex platform (slow spin)
    ctx.fillStyle = '#0a1626'; ctx.lineWidth = 2;
    ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = this.time * 0.2 + (TAU * i) / 6; i ? ctx.lineTo(Math.cos(a) * R, Math.sin(a) * R) : ctx.moveTo(Math.cos(a) * R, Math.sin(a) * R); } ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 2.5 + lvl, 0, TAU); ctx.fill();
    // aim-tracking head
    ctx.rotate(tr.aim);
    this._drawHead(ctx, tr.type, lvl, col, tr.muzzle > 0);
    ctx.restore();
    // laser sustained beam
    if (d.proj === 'beam' && tr.target && this.phase === 'wave') {
      ctx.save(); ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 14;
      ctx.globalAlpha = 0.9; ctx.lineWidth = 3 + lvl; ctx.beginPath(); ctx.moveTo(tr.x, tr.y); ctx.lineTo(tr.target.x, tr.target.y); ctx.stroke();
      ctx.globalAlpha = 0.5; ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.restore();
    }
    // level gems
    ctx.shadowColor = '#ffe94a'; ctx.shadowBlur = 6; ctx.fillStyle = '#ffe94a';
    for (let i = 0; i < lvl - 1; i++) { const gx = tr.x - (lvl - 2) * 4 + i * 8, gy = tr.y - R - 9; ctx.save(); ctx.translate(gx, gy); ctx.rotate(Math.PI / 4); ctx.fillRect(-2, -2, 4, 4); ctx.restore(); }
    ctx.shadowBlur = 0;
  }

  // per-type turret head, drawn pointing +X (already rotated to aim)
  _drawHead(ctx, type, lvl, col, firing) {
    ctx.fillStyle = firing ? '#fff' : col; ctx.strokeStyle = col; ctx.shadowColor = col; ctx.shadowBlur = firing ? 16 : 8;
    if (type === 'gun') {
      const bars = Math.min(1 + Math.floor(lvl / 2), 3);
      for (let i = 0; i < bars; i++) { const off = (i - (bars - 1) / 2) * 5; ctx.fillRect(4, off - 1.5, 16 + lvl * 2, 3); }
      ctx.beginPath(); ctx.arc(3, 0, 6, 0, TAU); ctx.fill();
    } else if (type === 'cannon') {
      ctx.fillRect(2, -5, 14 + lvl * 2, 10);
      ctx.beginPath(); ctx.moveTo(16 + lvl * 2, -7); ctx.lineTo(24 + lvl * 2, -5); ctx.lineTo(24 + lvl * 2, 5); ctx.lineTo(16 + lvl * 2, 7); ctx.closePath(); ctx.fill();
    } else if (type === 'frost') {
      for (let i = -1; i <= 1; i++) { ctx.save(); ctx.rotate(i * 0.4); ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(14 + lvl, -3); ctx.lineTo(20 + lvl * 2, 0); ctx.lineTo(14 + lvl, 3); ctx.closePath(); ctx.fill(); ctx.restore(); }
    } else if (type === 'tesla') {
      ctx.lineWidth = 2;
      for (let i = 0; i < 2 + lvl; i++) { ctx.globalAlpha = 0.8 - i * 0.15; ctx.beginPath(); ctx.arc(6, 0, 4 + i * 3, -1, 1); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.beginPath(); ctx.arc(6, 0, 3, 0, TAU); ctx.fill();
      if (firing) { ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(6, 0); for (let k = 0; k < 4; k++) ctx.lineTo(10 + k * 4, (k % 2 ? 4 : -4)); ctx.stroke(); }
    } else if (type === 'laser') {
      ctx.fillRect(2, -3, 10, 6);
      ctx.beginPath(); ctx.moveTo(12, -6); ctx.lineTo(20 + lvl, 0); ctx.lineTo(12, 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(20 + lvl, 0, 2.5, 0, TAU); ctx.fill();
    }
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }

  // =============================================================== draw
  draw(ctx, w, h) {
    const core = this.core, pl = this.player;
    // backdrop
    const g = ctx.createRadialGradient(core.x, core.y, 20, core.x, core.y, Math.max(w, h) * 0.72);
    g.addColorStop(0, '#0a1424'); g.addColorStop(1, '#03050c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(0,240,255,0.05)'; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 46) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 46) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    if (this.freezeT > 0) { ctx.fillStyle = `rgba(125,216,255,${0.06 + 0.04 * Math.sin(this.time * 6)})`; ctx.fillRect(0, 0, w, h); }

    // tar fields
    for (const f of this.fields) {
      const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
      grad.addColorStop(0, 'rgba(74,222,128,0.18)'); grad.addColorStop(1, 'rgba(74,222,128,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(74,222,128,0.3)'; ctx.setLineDash([6, 6]); ctx.stroke(); ctx.setLineDash([]);
    }

    // core
    const frac = core.hp / core.max;
    const spr = glowSprite(frac > 0.4 ? '#00f0ff' : '#ff3b5c');
    const cs = 128 + Math.sin(this.time * 3) * 8 + (core.hit > 0 ? 20 : 0);
    ctx.drawImage(spr, core.x - cs / 2, core.y - cs / 2, cs, cs);
    ctx.save(); ctx.translate(core.x, core.y); ctx.rotate(this.time * 0.6);
    ctx.strokeStyle = frac > 0.4 ? '#00f0ff' : '#ff3b5c'; ctx.lineWidth = 4; ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 16;
    ctx.beginPath(); for (let i = 0; i < 6; i++) { const a = (TAU * i) / 6; i ? ctx.lineTo(Math.cos(a) * core.r, Math.sin(a) * core.r) : ctx.moveTo(Math.cos(a) * core.r, Math.sin(a) * core.r); } ctx.closePath(); ctx.stroke();
    ctx.rotate(-this.time * 1.1); ctx.beginPath(); for (let i = 0; i < 3; i++) { const a = (TAU * i) / 3; i ? ctx.lineTo(Math.cos(a) * core.r * 0.5, Math.sin(a) * core.r * 0.5) : ctx.moveTo(Math.cos(a) * core.r * 0.5, Math.sin(a) * core.r * 0.5); } ctx.closePath(); ctx.stroke();
    ctx.restore();

    // walls
    for (const wl of this.walls) {
      const wf = wl.hp / wl.max; const col = wl.type === 'spike' ? '#ffe94a' : '#8fb3d0';
      ctx.fillStyle = `rgba(120,160,200,${0.22 + wf * 0.3})`; ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.rect(wl.x - wl.r, wl.y - wl.r, wl.r * 2, wl.r * 2); ctx.fill(); ctx.stroke();
      if (wl.type === 'spike') { ctx.strokeStyle = '#ffe94a'; ctx.lineWidth = 1.5; for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; ctx.beginPath(); ctx.moveTo(wl.x, wl.y); ctx.lineTo(wl.x + Math.cos(a) * (wl.r + 6), wl.y + Math.sin(a) * (wl.r + 6)); ctx.stroke(); } }
    }

    // turrets — detailed, animated, per-type
    for (const tr of this.turrets) this._drawTurret(ctx, tr);

    // chain beams
    for (const bm of this.beams) { ctx.globalAlpha = clamp(bm.life / 0.14, 0, 1); ctx.strokeStyle = bm.color; ctx.lineWidth = 2.5; ctx.shadowColor = bm.color; ctx.shadowBlur = 12; ctx.beginPath(); bm.pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); ctx.shadowBlur = 0; ctx.globalAlpha = 1; bm.life -= 1 / 60; }
    this.beams = this.beams.filter((b) => b.life > 0);

    // bullets
    for (const b of this.bullets) { ctx.fillStyle = b.color || '#8ff0ff'; ctx.beginPath(); ctx.arc(b.x, b.y, b.proj === 'shell' ? 5 : 3, 0, TAU); ctx.fill(); }

    // enemies
    for (const e of this.enemies) {
      const es = glowSprite(e.color);
      ctx.globalAlpha = 0.5; ctx.drawImage(es, e.x - e.r * 2, e.y - e.r * 2, e.r * 4, e.r * 4); ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(e.x, e.y); ctx.rotate(e.ang || 0);
      ctx.fillStyle = 'rgba(5,8,18,0.85)'; ctx.strokeStyle = (e.slowT > 0 || this.freezeT > 0) ? '#7dd8ff' : e.color; ctx.lineWidth = 2;
      ctx.beginPath(); for (let i = 0; i < e.sides; i++) { const a = (TAU * i) / e.sides; i ? ctx.lineTo(Math.cos(a) * e.r, Math.sin(a) * e.r) : ctx.moveTo(Math.cos(a) * e.r, Math.sin(a) * e.r); } ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
      if (e.hp < e.max) { ctx.fillStyle = '#301018'; ctx.fillRect(e.x - e.r, e.y - e.r - 6, e.r * 2, 3); ctx.fillStyle = e.boss ? '#ffd75e' : '#ff5e8a'; ctx.fillRect(e.x - e.r, e.y - e.r - 6, e.r * 2 * (e.hp / e.max), 3); }
    }

    this.game.effects.draw(ctx, 0, 0);

    // player ship
    ctx.save(); ctx.translate(pl.x, pl.y);
    const aim = Math.atan2(this.game.input.mouseY - pl.y, this.game.input.mouseX - pl.x); ctx.rotate(aim);
    const sspr = glowSprite('#00f0ff'); ctx.globalAlpha = pl.dashT > 0 ? 1 : 0.7; ctx.drawImage(sspr, -pl.r * 2, -pl.r * 2, pl.r * 4, pl.r * 4); ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.moveTo(pl.r, 0); ctx.lineTo(-pl.r * 0.7, pl.r * 0.62); ctx.lineTo(-pl.r * 0.3, 0); ctx.lineTo(-pl.r * 0.7, -pl.r * 0.62); ctx.closePath();
    ctx.fillStyle = '#0a1020'; ctx.fill(); ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 2.5; ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 12; ctx.stroke();
    ctx.restore();

    // build ghost + range ring
    if (this.phase === 'build' && !this.targeting) {
      const mx = this.game.input.mouseX, my = this.game.input.mouseY;
      if (my < h - 96) {
        const isT = this.sel.kind === 'turret'; const d = isT ? TURRETS[this.sel.type] : STRUCTS[this.sel.type];
        ctx.globalAlpha = 0.5; ctx.strokeStyle = d.color;
        if (isT) { ctx.beginPath(); ctx.arc(mx, my, 15, 0, TAU); ctx.stroke(); ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.arc(mx, my, d.range, 0, TAU); ctx.stroke(); ctx.setLineDash([]); }
        else if (this.sel.type === 'tar') { ctx.beginPath(); ctx.arc(mx, my, STRUCTS.tar.r, 0, TAU); ctx.stroke(); }
        else ctx.strokeRect(mx - 20, my - 20, 40, 40);
        ctx.globalAlpha = 1;
      }
    }
    // airstrike target reticle
    if (this.targeting === 'airstrike') { const mx = this.game.input.mouseX, my = this.game.input.mouseY; ctx.strokeStyle = '#ff7b00'; ctx.lineWidth = 2; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(mx, my, 140, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(mx - 20, my); ctx.lineTo(mx + 20, my); ctx.moveTo(mx, my - 20); ctx.lineTo(mx, my + 20); ctx.stroke(); ctx.globalAlpha = 1; }

    // center flash message
    if (this.msgT > 0) { ctx.save(); ctx.textAlign = 'center'; ctx.globalAlpha = clamp(this.msgT, 0, 1); ctx.font = '700 40px Audiowide, sans-serif'; ctx.fillStyle = '#fff'; ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 20; ctx.fillText(this.msg, w / 2, h * 0.3); ctx.restore(); }
  }
}
