// pvp.js — VERSUS PROTOCOL: 1v1 duel with QWER skill loadouts, host-authoritative over P2P.
// Movement: WASD/arrows, or hold Right Mouse Button to glide toward the cursor (MOBA-style).
// Q/W/E/R cast skills at the cursor. Space/LMB = dash. First to 3 kills.
import { TAU, rand, clamp, lerp, angleTo, dist, dist2, circleSegHit } from './utils.js';
import { Player } from './player.js';
import { glowSprite, resolveColor, Effects, Background } from './effects.js';
import { L, t } from './i18n.js';

export const PVP_PALETTE = {
  bgInner: '#0a0714', bgOuter: '#050308',
  grid: 'rgba(192,132,252,0.08)', mote: '#c084fc',
  player: '#00f0ff', wall: '#c084fc', accent: '#c084fc',
};

const ARENA = { x: -575, y: -360, w: 1150, h: 720 };
const WIN_SCORE = 3;

// ---- skill definitions: Q covers melee→close→mid→ranged; W/E/R each have 3 options ----
export const SKILLS = {
  // Q — primary weapon
  saber: { slot: 'q', icon: '⚔', cd: 0.85,
    name: { en: 'ARC SABER', ko: '아크 세이버' },
    desc: { en: 'MELEE slash arc. 26 dmg up close, fast cooldown.', ko: '근접 참격. 근거리 26 피해, 짧은 쿨.' } },
  scatter: { slot: 'q', icon: '⁘', cd: 1.5,
    name: { en: 'SCATTER', ko: '스캐터' },
    desc: { en: 'CLOSE-range 3-pellet spread. ~11 dmg each.', ko: '근거리 3발 산탄. 발당 약 11.' } },
  bolt: { slot: 'q', icon: '➹', cd: 1.1,
    name: { en: 'VOLT BOLT', ko: '볼트 탄' },
    desc: { en: 'RANGED fast skillshot. 16 dmg. Spammable poke.', ko: '원거리 빠른 스킬샷. 16. 부담 없는 견제.' } },
  lance: { slot: 'q', cd: 3.2, icon: '⇶',
    name: { en: 'SHARD LANCE', ko: '파편 랜스' },
    desc: { en: 'RANGED heavy slow shot. 30 dmg + knockback.', ko: '원거리 무겁고 느린 탄. 30 + 넉백.' } },
  // W — defense / utility
  ward: { slot: 'w', cd: 7, icon: '⛨',
    name: { en: 'NULL WARD', ko: '널 워드' },
    desc: { en: 'Block ALL damage for 1.2s.', ko: '1.2초간 모든 피해 차단.' } },
  mend: { slot: 'w', cd: 9, icon: '✚',
    name: { en: 'HOT PATCH', ko: '핫 패치' },
    desc: { en: 'Instantly restore 30 integrity.', ko: '무결성 30 즉시 회복.' } },
  sprint: { slot: 'w', cd: 8, icon: '»',
    name: { en: 'OVERCLOCK', ko: '오버클럭' },
    desc: { en: '+40% move speed for 2.5s & refill one dash.', ko: '2.5초 이동속도 +40%, 대시 1충전.' } },
  // E — mobility / trickery
  flicker: { slot: 'e', cd: 6, icon: '✧',
    name: { en: 'FLICKER', ko: '플리커' },
    desc: { en: 'Blink 240 units toward your cursor.', ko: '커서 방향 240 순간이동.' } },
  hook: { slot: 'e', cd: 8.5, icon: '⚓',
    name: { en: 'GRAVITY HOOK', ko: '그래비티 훅' },
    desc: { en: 'Skillshot that drags the enemy to you. 12 dmg.', ko: '적을 끌어옴. 12.' } },
  smoke: { slot: 'e', cd: 9, icon: '☁',
    name: { en: 'CLOAK SMOKE', ko: '클로크 스모크' },
    desc: { en: 'Vanish from the enemy for 2.6s.', ko: '2.6초간 상대 시야에서 사라짐.' } },
  // R — ultimate
  nova: { slot: 'r', cd: 13, icon: '❂',
    name: { en: 'OVERDRIVE NOVA', ko: '오버드라이브 노바' },
    desc: { en: 'ULT: 16 bolts burst around you. 14 dmg each.', ko: '궁: 사방 16발 폭사. 발당 14.' } },
  railstorm: { slot: 'r', cd: 15, icon: '☄',
    name: { en: 'RAILSTORM', ko: '레일스톰' },
    desc: { en: 'ULT: 3 rail beams chase your cursor. 22 dmg each.', ko: '궁: 커서 추적 레일 3연발. 발당 22.' } },
  quake: { slot: 'r', cd: 14, icon: '☲',
    name: { en: 'SEISMIC SLAM', ko: '사이스믹 슬램' },
    desc: { en: 'ULT: telegraphed shockwave at range. 40 dmg AoE.', ko: '궁: 원거리 예고 충격파. 광역 40.' } },
};
export const SLOT_OPTIONS = { q: ['saber', 'scatter', 'bolt', 'lance'], w: ['ward', 'mend', 'sprint'], e: ['flicker', 'hook', 'smoke'], r: ['nova', 'railstorm', 'quake'] };
export const DEFAULT_LOADOUT = { q: 'bolt', w: 'ward', e: 'flicker', r: 'nova' };

// ---- deterministic per-round arena layout (host & guest agree via the snapshot seed) ----
function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function buildObstacles(seed, A) {
  const r = mulberry32(seed || 1), walls = [], bushes = [];
  const clearSpawn = (x, y, w, h) =>
    !(x < A.x + 320 && y < 130 && y + h > -130) && !(x + w > A.x + A.w - 320 && y < 130 && y + h > -130);
  let tries = 0;
  while (walls.length < 4 && tries++ < 40) {
    const ww = 60 + r() * 130, hh = 22 + r() * 40;
    const x = A.x + 130 + r() * (A.w - 260 - ww), y = A.y + 70 + r() * (A.h - 140 - hh);
    if (clearSpawn(x, y, ww, hh)) walls.push({ x, y, w: ww, h: hh });
  }
  const nB = 2 + Math.floor(r() * 3);
  for (let i = 0; i < nB; i++) {
    const rr = 52 + r() * 42;
    bushes.push({ x: A.x + 150 + r() * (A.w - 300), y: A.y + 90 + r() * (A.h - 180), r: rr });
  }
  return { walls, bushes };
}
// push a circle (radius R) out of any wall it overlaps
function resolveWalls(o, R, walls) {
  if (!walls) return;
  for (const wl of walls) {
    const nx = Math.max(wl.x, Math.min(o.x, wl.x + wl.w)), ny = Math.max(wl.y, Math.min(o.y, wl.y + wl.h));
    const dx = o.x - nx, dy = o.y - ny, d2v = dx * dx + dy * dy;
    if (d2v < R * R) {
      if (d2v > 0.001) { const dd = Math.sqrt(d2v); o.x = nx + dx / dd * R; o.y = ny + dy / dd * R; }
      else {
        const l = o.x - wl.x, rr = wl.x + wl.w - o.x, tp = o.y - wl.y, bt = wl.y + wl.h - o.y, mn = Math.min(l, rr, tp, bt);
        if (mn === l) o.x = wl.x - R; else if (mn === rr) o.x = wl.x + wl.w + R; else if (mn === tp) o.y = wl.y - R; else o.y = wl.y + wl.h + R;
      }
    }
  }
}
function pointInWalls(x, y, pad, walls) { if (!walls) return false; for (const wl of walls) if (x > wl.x - pad && x < wl.x + wl.w + pad && y > wl.y - pad && y < wl.y + wl.h + pad) return true; return false; }
// is `opp` hidden from `viewer` (in a bush or smoke-cloaked, and not right next to the viewer)?
function isConcealed(opp, viewer, obstacles, stealth) {
  if (!viewer) return false;
  const near = dist2(opp.x, opp.y, viewer.x, viewer.y) < 150 * 150;
  if (near) return false;
  if (stealth) return true;
  if (obstacles) for (const b of obstacles.bushes) if (dist2(opp.x, opp.y, b.x, b.y) < b.r * b.r) return true;
  return false;
}

export function pvpRewards(won) { return won ? { rubies: 3, credits: 60 } : { rubies: 1, credits: 20 }; }

// ---------------------------------------------------------------- duelist
class Duelist {
  constructor(loadout, color, shape, name) {
    this.loadout = Object.assign({}, DEFAULT_LOADOUT, loadout || {});
    this.color = color; this.shape = shape; this.name = name;
    this.maxHp = 180; this.maxShield = 50;
    this.reset(0, 0);
    this.cds = { q: 0, w: 0, e: 0, r: 0 };
    this.score = 0;
  }
  reset(x, y) {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0;
    this.hp = this.maxHp; this.shield = this.maxShield;
    this.shieldTimer = 0;
    this.aim = 0;
    this.dashCharges = 3; this.dashing = false; this.dashT = 0; this.dashDir = 0;
    this.blockT = 0; this.hitFlash = 0; this.slowT = 0; this.hasteT = 0; this.stealthT = 0;
    this.alive = true;
  }
}

// ---------------------------------------------------------------- host world
export class PvpWorld {
  constructor(game, net, loadouts, roster) {
    this.game = game;
    this.net = net;
    this.audio = game.audio;
    this.effects = game.effects;
    this.arena = ARENA;
    this.time = 0;
    this.duelists = [
      new Duelist(loadouts[0], roster[0].color, roster[0].shape, roster[0].name),
      new Duelist(loadouts[1], roster[1].color, roster[1].shape, roster[1].name),
    ];
    this.remote = { vx: 0, vy: 0, ax: 0, ay: 0, d: false, q: false, w: false, e: false, r: false };
    this.projectiles = [];
    this.beams = [];
    this.strikes = [];
    this.obsSeed = 1; this.obstacles = { walls: [], bushes: [] };
    this.phase = 'count'; // count | fight | pause | over
    this.phaseT = 3.0;
    this.round = 1;
    this.snapTimer = 0;
    this.camX = 0; this.camY = 0;
    this.mouseWX = 0; this.mouseWY = 0;
    this.resetRound();
  }

  resetRound() {
    this.duelists[0].reset(this.arena.x + 180, 0);
    this.duelists[1].reset(this.arena.x + this.arena.w - 180, 0);
    this.projectiles.length = 0;
    this.beams.length = 0;
    this.strikes.length = 0;
    // fresh random walls + stealth bushes each round
    this.obsSeed = 1 + Math.floor(rand(0, 2147483000));
    this.obstacles = buildObstacles(this.obsSeed, this.arena);
    this.phase = 'count';
    this.phaseT = 3.0;
    this.audio.sfx('telegraph');
  }

  onRemoteInput(msg) {
    this.onGuestAck(msg.aq);
    this.remote.vx = clamp(msg.vx || 0, -1, 1);
    this.remote.vy = clamp(msg.vy || 0, -1, 1);
    this.remote.ax = msg.ax || 0; this.remote.ay = msg.ay || 0;
    if (msg.d) this.remote.d = true;
    for (const k of ['q', 'w', 'e', 'r']) if (msg[k]) this.remote[k] = true;
  }

  localMove(input, w, h) {
    // RMB glides toward cursor; otherwise WASD/arrows
    if (input.rightDown) {
      const dx = this.mouseWX - this.duelists[0].x, dy = this.mouseWY - this.duelists[0].y;
      const m = Math.hypot(dx, dy);
      if (m > 24) return { x: dx / m, y: dy / m };
      return { x: 0, y: 0 };
    }
    return input.moveVector();
  }

  castSkill(d, other, key) {
    const skillId = d.loadout[key];
    const sk = SKILLS[skillId];
    if (!sk || d.cds[key] > 0 || !d.alive) return;
    d.cds[key] = sk.cd;
    const a = d.aim;
    this.audio.sfx('uiClick');
    switch (skillId) {
      case 'bolt':
        this.projectiles.push({ x: d.x, y: d.y, vx: Math.cos(a) * 520, vy: Math.sin(a) * 520, r: 6, dmg: 16, kind: 'bolt', owner: d, life: 2 });
        this.audio.sfx('shoot');
        break;
      case 'lance':
        this.projectiles.push({ x: d.x, y: d.y, vx: Math.cos(a) * 380, vy: Math.sin(a) * 380, r: 10, dmg: 30, kind: 'lance', owner: d, life: 2.4, knock: 340 });
        this.audio.sfx('laser');
        break;
      case 'ward':
        d.blockT = 1.2;
        this.audio.sfx('shieldUp');
        break;
      case 'mend':
        d.hp = Math.min(d.maxHp, d.hp + 30);
        this.effects.burst(d.x, d.y, '#4aff8f', 12, 160);
        this.audio.sfx('heal');
        break;
      case 'flicker': {
        this.effects.burst(d.x, d.y, d.color === 'rainbow' ? '#fff' : d.color, 12, 200);
        d.x = clamp(d.x + Math.cos(a) * 240, this.arena.x + 14, this.arena.x + this.arena.w - 14);
        d.y = clamp(d.y + Math.sin(a) * 240, this.arena.y + 14, this.arena.y + this.arena.h - 14);
        this.effects.burst(d.x, d.y, d.color === 'rainbow' ? '#fff' : d.color, 12, 200);
        this.audio.sfx('teleport');
        break;
      }
      case 'hook':
        this.projectiles.push({ x: d.x, y: d.y, vx: Math.cos(a) * 460, vy: Math.sin(a) * 460, r: 7, dmg: 12, kind: 'hook', owner: d, life: 1.4 });
        this.audio.sfx('dash');
        break;
      case 'nova':
        for (let i = 0; i < 16; i++) {
          const na = (TAU * i) / 16;
          this.projectiles.push({ x: d.x, y: d.y, vx: Math.cos(na) * 300, vy: Math.sin(na) * 300, r: 6, dmg: 14, kind: 'nova', owner: d, life: 1.6 });
        }
        this.effects.shockwave(d.x, d.y, '#ff2fd6', 120, 6);
        this.audio.sfx('bigExplode');
        break;
      case 'railstorm':
        for (let i = 0; i < 3; i++) {
          this.beams.push({ owner: d, t: 0.45 + i * 0.45, tele: 0.45, dmg: 22, len: 900, a, fired: false });
        }
        this.audio.sfx('bossWarn');
        break;
      case 'saber': {
        // melee slash arc in front — instant hit if the foe is close and within the cone
        const col = resolveColor(d.color, this.time);
        this.effects.slash ? this.effects.slash(d.x, d.y, a, col) : this.effects.burst(d.x + Math.cos(a) * 44, d.y + Math.sin(a) * 44, col, 14, 240);
        this.effects.shockwave(d.x + Math.cos(a) * 40, d.y + Math.sin(a) * 40, col, 60, 4);
        if (other.alive) {
          const dd = dist(d.x, d.y, other.x, other.y);
          const rel = ((angleTo(d.x, d.y, other.x, other.y) - a + Math.PI * 3) % TAU) - Math.PI;
          if (dd < 82 && Math.abs(rel) < 1.0) this.damage(other, 26, d);
        }
        this.audio.sfx('laser');
        break;
      }
      case 'scatter':
        for (let i = -1; i <= 1; i++) {
          const sa = a + i * 0.22;
          this.projectiles.push({ x: d.x, y: d.y, vx: Math.cos(sa) * 500, vy: Math.sin(sa) * 500, r: 5, dmg: 11, kind: 'bolt', owner: d, life: 0.42 });
        }
        this.audio.sfx('shoot');
        break;
      case 'sprint':
        d.hasteT = 2.5; d.slowT = 0; d.dashCharges = Math.min(3, d.dashCharges + 1);
        this.effects.burst(d.x, d.y, '#67e8f9', 16, 220);
        this.audio.sfx('dash');
        break;
      case 'smoke':
        d.stealthT = 2.6;
        this.effects.burst(d.x, d.y, '#c084fc', 26, 200);
        this.effects.shockwave(d.x, d.y, '#c084fc', 70, 5);
        this.audio.sfx('teleport');
        break;
      case 'quake': {
        // telegraphed shockwave landing at range along the aim (clamped to arena)
        const A = this.arena, qx = clamp(d.x + Math.cos(a) * 260, A.x + 30, A.x + A.w - 30), qy = clamp(d.y + Math.sin(a) * 260, A.y + 30, A.y + A.h - 30);
        this.strikes.push({ owner: d, x: qx, y: qy, t: 0.85, tele: 0.85, dmg: 40, r: 92, fired: false });
        this.audio.sfx('bossWarn');
        break;
      }
    }
  }

  damage(d, dmg, from) {
    if (!d.alive || d.blockT > 0) {
      if (d.blockT > 0) { this.effects.shockwave(d.x, d.y, '#ffffff', 34, 3); this.audio.sfx('hit'); }
      return;
    }
    if (d.dashing) return; // dash i-frames
    d.shieldTimer = 0;
    d.hitFlash = 1;
    if (d.shield > 0) {
      const abs = Math.min(d.shield, dmg);
      d.shield -= abs; dmg -= abs;
      if (d.shield <= 0) this.audio.sfx('shieldBreak');
    }
    if (dmg > 0) d.hp -= dmg;
    this.audio.sfx('playerHit');
    this.effects.burst(d.x, d.y, '#ff3b5c', 10, 200);
    if (d === this.duelists[0]) this.game.flashDamage();
    if (d.hp <= 0) {
      d.alive = false;
      d.hp = 0;
      const killer = this.duelists[0] === d ? this.duelists[1] : this.duelists[0];
      killer.score += 1;
      this.effects.text(killer.x, killer.y - 44, '+1', '#ffd75e', 24);
      this.effects.burst(d.x, d.y, resolveColor(d.color, this.time), 40, 380);
      this.effects.shockwave(d.x, d.y, '#ffffff', 200, 8);
      this.audio.sfx('bigExplode');
      this.effects.shake(12);
      if (killer.score >= WIN_SCORE) {
        this.phase = 'over';
        this.phaseT = 2.0;
        this.net.broadcast({ t: 'over', v: killer === this.duelists[1], pvp: true }); // guest is index 1
        this.game.pvpOver(killer === this.duelists[0]);
      } else {
        this.phase = 'pause';
        this.phaseT = 2.2;
        this.round += 1;
      }
    }
  }

  updateDuelist(d, mv, aimX, aimY, wantDash, keys, other, dt) {
    d.hitFlash = Math.max(0, d.hitFlash - dt * 5);
    d.blockT = Math.max(0, d.blockT - dt);
    d.slowT = Math.max(0, d.slowT - dt);
    d.hasteT = Math.max(0, d.hasteT - dt);
    d.stealthT = Math.max(0, d.stealthT - dt);
    for (const k of ['q', 'w', 'e', 'r']) d.cds[k] = Math.max(0, d.cds[k] - dt);
    // shield regen
    d.shieldTimer += dt;
    if (d.shieldTimer > 2.5 && d.shield < d.maxShield) d.shield = Math.min(d.maxShield, d.shield + 9 * dt);
    // dash recharge
    if (d.dashCharges < 3) d.dashCharges = Math.min(3, d.dashCharges + dt / 1.5);
    d.aim = angleTo(d.x, d.y, aimX, aimY);
    if (this.phase !== 'fight') { d.vx *= 0.85; d.vy *= 0.85; return; }

    if (d.dashing) {
      d.x += Math.cos(d.dashDir) * 1400 * dt;
      d.y += Math.sin(d.dashDir) * 1400 * dt;
      d.dashT -= dt;
      this.effects.trail(d.x, d.y, resolveColor(d.color, this.time));
      // dash through the opponent: 25 dmg once
      if (!d.dashHit && other.alive && dist2(d.x, d.y, other.x, other.y) < 30 * 30) {
        d.dashHit = true;
        this.damage(other, 25, d);
      }
      if (d.dashT <= 0) d.dashing = false;
    } else {
      const spd = 285 * (d.slowT > 0 ? 0.55 : 1) * (d.hasteT > 0 ? 1.4 : 1);
      d.vx = lerp(d.vx, mv.x * spd, 1 - Math.exp(-14 * dt));
      d.vy = lerp(d.vy, mv.y * spd, 1 - Math.exp(-14 * dt));
      d.x += d.vx * dt; d.y += d.vy * dt;
      if (wantDash && d.dashCharges >= 1) {
        d.dashCharges -= 1;
        d.dashing = true; d.dashT = 0.16; d.dashDir = d.aim; d.dashHit = false;
        this.audio.sfx('dash');
      }
      for (const k of ['q', 'w', 'e', 'r']) if (keys[k]) this.castSkill(d, other, k);
    }
    d.x = clamp(d.x, this.arena.x + 12, this.arena.x + this.arena.w - 12);
    d.y = clamp(d.y, this.arena.y + 12, this.arena.y + this.arena.h - 12);
    resolveWalls(d, 14, this.obstacles.walls); // can't walk/dash through walls
  }

  update(dt, input, w, h) {
    this.time += dt;
    this.mouseWX = input.mouseX + this.camX;
    this.mouseWY = input.mouseY + this.camY;
    const [me, foe] = this.duelists;

    // phase machine
    this.phaseT -= dt;
    if (this.phase === 'count' && this.phaseT <= 0) {
      this.phase = 'fight'; this.audio.sfx('waveClear');
      this.effects.text((me.x + foe.x) / 2, (me.y + foe.y) / 2 - 40, 'FIGHT!', '#ffffff', 30);
    }
    else if (this.phase === 'pause' && this.phaseT <= 0) this.resetRound();

    // local player keys
    const keys = {
      q: input.wasPressed('KeyQ'), w: input.wasPressed('KeyW'),
      e: input.wasPressed('KeyE'), r: input.wasPressed('KeyR'),
    };
    // in PVP, W is a skill — vertical movement comes from arrows or RMB glide
    const mv = this.localMove(input, w, h);
    if (!input.rightDown) { // strip W from WASD movement to avoid firing+moving conflicts
      mv.y = (input.keys.has('ArrowUp') ? -1 : 0) + (input.keys.has('ArrowDown') || input.keys.has('KeyS') ? 1 : 0);
      mv.x = (input.keys.has('ArrowLeft') || input.keys.has('KeyA') ? -1 : 0) + (input.keys.has('ArrowRight') || input.keys.has('KeyD') ? 1 : 0);
      const m = Math.hypot(mv.x, mv.y);
      if (m > 1) { mv.x /= m; mv.y /= m; }
    }
    this.updateDuelist(me, mv, this.mouseWX, this.mouseWY, input.consumeDash(), keys, foe, dt);

    // remote player
    const rkeys = { q: this.remote.q, w: this.remote.w, e: this.remote.e, r: this.remote.r };
    this.updateDuelist(foe, { x: this.remote.vx, y: this.remote.vy }, this.remote.ax, this.remote.ay, this.remote.d, rkeys, me, dt);
    this.remote.d = false;
    for (const k of ['q', 'w', 'e', 'r']) this.remote[k] = false;

    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.life -= dt;
      const a = this.arena;
      if (p.life <= 0 || p.x < a.x - 20 || p.x > a.x + a.w + 20 || p.y < a.y - 20 || p.y > a.y + a.h + 20) {
        this.projectiles.splice(i, 1); continue;
      }
      if (p.kind !== 'hook' && pointInWalls(p.x, p.y, p.r, this.obstacles.walls)) { // walls block shots (hook flies over)
        this.effects.burst(p.x, p.y, '#c084fc', 6, 130); this.projectiles.splice(i, 1); continue;
      }
      const target = p.owner === me ? foe : me;
      if (target.alive && !target.dashing && dist2(p.x, p.y, target.x, target.y) < (p.r + 12) ** 2) {
        this.projectiles.splice(i, 1);
        this.damage(target, p.dmg, p.owner);
        if (p.kind === 'hook' && target.alive) {
          // drag the target to the caster
          const pull = angleTo(target.x, target.y, p.owner.x, p.owner.y);
          const d3 = dist(target.x, target.y, p.owner.x, p.owner.y);
          const move = Math.max(0, d3 - 60);
          target.x += Math.cos(pull) * move;
          target.y += Math.sin(pull) * move;
          target.slowT = 0.8;
          this.audio.sfx('teleport');
        }
        if (p.knock && target.alive) {
          const ka = Math.atan2(p.vy, p.vx);
          target.vx += Math.cos(ka) * p.knock;
          target.vy += Math.sin(ka) * p.knock;
        }
      }
    }

    // rail beams (track the caster's current aim while telegraphing)
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.t -= dt;
      if (!b.fired && b.t <= b.tele) b.a = b.owner.aim; // lock at fire moment approach
      if (!b.fired && b.t <= 0) {
        b.fired = true;
        const target = b.owner === me ? foe : me;
        const ex = b.owner.x + Math.cos(b.a) * b.len, ey = b.owner.y + Math.sin(b.a) * b.len;
        if (target.alive && !target.dashing && circleSegHit(target.x, target.y, 16, b.owner.x, b.owner.y, ex, ey)) {
          this.damage(target, b.dmg, b.owner);
        }
        this.audio.sfx('laser');
        b.flash = 0.15;
      }
      if (b.fired) {
        b.flash -= dt;
        if (b.flash <= 0) this.beams.splice(i, 1);
      }
    }

    // seismic strikes (quake ult) — telegraph then AoE boom
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const st = this.strikes[i];
      st.t -= dt;
      if (!st.fired && st.t <= 0) {
        st.fired = true; st.flash = 0.25;
        this.effects.shockwave(st.x, st.y, '#ff9a3c', st.r, 8);
        this.effects.burst(st.x, st.y, '#ff9a3c', 30, 320);
        this.effects.shake(10);
        this.audio.sfx('bigExplode');
        const target = st.owner === me ? foe : me;
        if (target.alive && dist2(st.x, st.y, target.x, target.y) < st.r * st.r) this.damage(target, st.dmg, st.owner);
      }
      if (st.fired) { st.flash -= dt; if (st.flash <= 0) this.strikes.splice(i, 1); }
    }

    this.effects.update(dt);
    // camera: centered arena (fits), slight follow of local player
    const tx = me.x * 0.25 - w / 2, ty = me.y * 0.25 - h / 2;
    this.camX = lerp(this.camX, tx, 1 - Math.exp(-5 * dt)) + this.effects.shakeX;
    this.camY = lerp(this.camY, ty, 1 - Math.exp(-5 * dt)) + this.effects.shakeY;

    // snapshot @30Hz (pvp is latency-sensitive)
    this.snapTimer -= dt;
    if (this.snapTimer <= 0) {
      const direct = this.net && this.net.isDirect && this.net.isDirect();
      this.snapTimer = direct ? 1 / 40 : 1 / 22; // 40Hz duel state on WebRTC
      // end-to-end flow control (see coop.js): unacked snapshots are piling up
      // SOMEWHERE (broker queue / guest downlink) — sending more deepens the lag.
      this._sq = (this._sq || 0) + 1;
      const inflight = this._sq - (this._maxAck || 0);
      const stalled = !direct && this._maxAck && inflight > 5;
      const backed = !direct && this.net.relayBackedUp && this.net.relayBackedUp();
      const mustSend = this.time - (this._lastSent || 0) > 0.8;
      if ((stalled || backed) && !mustSend) { this.snapTimer = 0.05; this._sq -= 1; return; }
      this._lastSent = this.time;
      const snap = this.snapshot();
      snap.sq = this._sq;
      this.net.broadcast(snap);
    }
  }

  onGuestAck(aq) {
    if (typeof aq === 'number' && aq > (this._maxAck || 0)) this._maxAck = aq;
  }

  snapshot() {
    return {
      t: 's', mode: 'pvp',
      ph: this.phase, pt: +this.phaseT.toFixed(2), rd: this.round, sd: this.obsSeed,
      sc: [this.duelists[0].score, this.duelists[1].score],
      pl: this.duelists.map((d) => [
        Math.round(d.x), Math.round(d.y), +d.aim.toFixed(2),
        +(d.hp / d.maxHp).toFixed(3), +(d.shield / d.maxShield).toFixed(3),
        d.dashing ? 1 : 0, +d.blockT.toFixed(2), d.alive ? 1 : 0,
        +d.cds.q.toFixed(1), +d.cds.w.toFixed(1), +d.cds.e.toFixed(1), +d.cds.r.toFixed(1),
        +d.dashCharges.toFixed(1), d.stealthT > 0 ? 1 : 0,
      ]),
      pr: this.projectiles.map((p) => [Math.round(p.x), Math.round(p.y), p.kind === 'hook' ? 1 : p.kind === 'lance' ? 2 : 0, p.owner === this.duelists[0] ? 0 : 1, Math.round(p.vx || 0), Math.round(p.vy || 0)]),
      bm: this.beams.filter((b) => !b.fired || b.flash > 0).map((b) => [Math.round(b.owner.x), Math.round(b.owner.y), +b.a.toFixed(2), b.fired ? 1 : 0]),
      st: this.strikes.map((k) => [Math.round(k.x), Math.round(k.y), k.fired ? 1 : 0, Math.round(k.r), +Math.max(0, k.t / k.tele).toFixed(2)]),
    };
  }

  // ---------- draw (host view; guest uses PvpView with the same helpers) ----------
  draw(ctx, w, h) {
    const viewer = this.duelists[0], opp = this.duelists[1];
    const conceal = [false, isConcealed(opp, viewer, this.obstacles, opp.stealthT > 0)];
    drawDuelScene(ctx, w, h, this.camX, this.camY, {
      arena: this.arena, time: this.time, obstacles: this.obstacles, conceal,
      duelists: this.duelists.map((d) => ({
        x: d.x, y: d.y, aim: d.aim, color: d.color, shape: d.shape, name: d.name,
        dashing: d.dashing, blockT: d.blockT, alive: d.alive, hitFlash: d.hitFlash, stealth: d.stealthT > 0,
      })),
      projectiles: this.projectiles.map((p) => ({ x: p.x, y: p.y, kind: p.kind, side: p.owner === this.duelists[0] ? 0 : 1 })),
      beams: this.beams.map((b) => ({ x: b.owner.x, y: b.owner.y, a: b.a, fired: b.fired })),
      strikes: this.strikes.map((k) => ({ x: k.x, y: k.y, fired: k.fired, r: k.r, tele: Math.max(0, k.t / k.tele) })),
    });
    this.effects.draw(ctx, this.camX, this.camY);
    drawDuelHud(ctx, w, h, {
      me: this.duelists[0], foe: this.duelists[1],
      score: [this.duelists[0].score, this.duelists[1].score],
      phase: this.phase, phaseT: this.phaseT, round: this.round,
      loadout: this.duelists[0].loadout, cds: this.duelists[0].cds,
      dashCharges: this.duelists[0].dashCharges,
      hp01: this.duelists[0].hp / this.duelists[0].maxHp,
      sh01: this.duelists[0].shield / this.duelists[0].maxShield,
      foeHp01: this.duelists[1].hp / this.duelists[1].maxHp,
      time: this.time,
    });
  }
}

// ---------------------------------------------------------------- shared drawing
export function drawDuelScene(ctx, w, h, camX, camY, s) {
  // arena
  ctx.save();
  ctx.strokeStyle = PVP_PALETTE.wall;
  ctx.lineWidth = 2.5;
  ctx.shadowColor = PVP_PALETTE.wall;
  ctx.shadowBlur = 18;
  ctx.strokeRect(s.arena.x - camX, s.arena.y - camY, s.arena.w, s.arena.h);
  ctx.shadowBlur = 0;
  // center line
  ctx.globalAlpha = 0.15;
  ctx.setLineDash([14, 12]);
  ctx.beginPath();
  ctx.moveTo(-camX, s.arena.y - camY);
  ctx.lineTo(-camX, s.arena.y + s.arena.h - camY);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // ---- cover walls (block movement + shots) ----
  if (s.obstacles) {
    for (const wl of s.obstacles.walls) {
      const x = wl.x - camX, y = wl.y - camY;
      ctx.save();
      const g = ctx.createLinearGradient(x, y, x, y + wl.h); g.addColorStop(0, 'rgba(60,42,96,0.95)'); g.addColorStop(1, 'rgba(30,20,54,0.95)');
      ctx.fillStyle = g; ctx.fillRect(x, y, wl.w, wl.h);
      ctx.strokeStyle = '#c084fc'; ctx.lineWidth = 2; ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 12; ctx.strokeRect(x, y, wl.w, wl.h);
      ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
      for (let hx = x + 10; hx < x + wl.w; hx += 14) { ctx.beginPath(); ctx.moveTo(hx, y + 2); ctx.lineTo(hx, y + wl.h - 2); ctx.stroke(); }
      ctx.restore();
    }
    // ---- stealth bushes ----
    for (const b of s.obstacles.bushes) {
      const x = b.x - camX, y = b.y - camY;
      ctx.save();
      const rg = ctx.createRadialGradient(x, y, b.r * 0.2, x, y, b.r);
      rg.addColorStop(0, 'rgba(74,255,143,0.28)'); rg.addColorStop(0.7, 'rgba(40,180,110,0.22)'); rg.addColorStop(1, 'rgba(20,90,60,0.05)');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(x, y, b.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(74,255,143,0.35)'; ctx.lineWidth = 1.5;
      // leafy scalloped ring
      ctx.beginPath();
      for (let a = 0; a <= TAU + 0.01; a += TAU / 18) { const rr = b.r * (0.9 + 0.1 * Math.sin(a * 6 + b.x)); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr; a === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py); }
      ctx.stroke();
      ctx.restore();
    }
  }

  // ---- seismic strikes (quake) ----
  if (s.strikes) for (const k of s.strikes) {
    const x = k.x - camX, y = k.y - camY;
    ctx.save();
    if (!k.fired) {
      const grow = 1 - k.tele; // 0→1 as it approaches boom
      ctx.globalAlpha = 0.35 + 0.35 * Math.sin(s.time * 20);
      ctx.strokeStyle = '#ff9a3c'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
      ctx.beginPath(); ctx.arc(x, y, k.r, 0, TAU); ctx.stroke();
      ctx.setLineDash([]); ctx.globalAlpha = 0.25;
      ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.arc(x, y, k.r * grow, 0, TAU); ctx.fill();
    } else {
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.8;
      ctx.fillStyle = '#ffd08a'; ctx.beginPath(); ctx.arc(x, y, k.r, 0, TAU); ctx.fill();
    }
    ctx.restore();
  }

  // beams
  for (const b of s.beams) {
    const x1 = b.x - camX, y1 = b.y - camY;
    const x2 = x1 + Math.cos(b.a) * 900, y2 = y1 + Math.sin(b.a) * 900;
    ctx.save();
    if (!b.fired) {
      ctx.globalAlpha = 0.4;
      ctx.strokeStyle = '#f87171';
      ctx.setLineDash([8, 8]);
      ctx.lineWidth = 2;
    } else {
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10;
      ctx.shadowColor = '#f87171';
      ctx.shadowBlur = 24;
    }
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    ctx.restore();
  }
  // projectiles
  const PK = ['#67e8f9', '#4aff8f']; // by side
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of s.projectiles) {
    const col = p.kind === 1 ? '#ffe94a' : p.kind === 2 ? '#f87171' : PK[p.side] || '#67e8f9';
    const spr = glowSprite(typeof p.kind === 'string'
      ? (p.kind === 'hook' ? '#ffe94a' : p.kind === 'lance' ? '#f87171' : PK[p.side])
      : col);
    const r = (p.kind === 2 || p.kind === 'lance') ? 10 : 6;
    ctx.drawImage(spr, p.x - camX - r * 2.4, p.y - camY - r * 2.4, r * 4.8, r * 4.8);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(p.x - camX, p.y - camY, r * 0.5, 0, TAU); ctx.fill();
  }
  ctx.restore();

  // duelists
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '12px Consolas, monospace';
  s.duelists.forEach((d, di) => {
    if (!d.alive) return;
    const x = d.x - camX, y = d.y - camY;
    // concealed opponent (in a bush / cloaked) → invisible, just a faint rustle
    if (s.conceal && s.conceal[di]) {
      ctx.save(); ctx.globalAlpha = 0.16 + 0.06 * Math.sin(s.time * 9 + x);
      ctx.fillStyle = '#4aff8f';
      for (let i = 0; i < 4; i++) { const a = s.time * 2 + i * 1.6; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 10, y + Math.sin(a) * 10, 3, 0, TAU); ctx.fill(); }
      ctx.restore(); return;
    }
    const col = resolveColor(d.color, s.time);
    const spr = glowSprite(col);
    ctx.drawImage(spr, x - 30, y - 30, 60, 60);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(d.aim);
    ctx.beginPath();
    Player.tracePath(ctx, 17, d.shape);
    ctx.fillStyle = d.hitFlash > 0.4 ? '#fff' : '#0a1020';
    if (d.stealth) ctx.globalAlpha = 0.5; // your own cloak — semi-transparent so you know it's active
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.5;
    if (d.dashing) { ctx.shadowColor = col; ctx.shadowBlur = 20; }
    ctx.stroke();
    ctx.restore();
    if (d.blockT > 0) {
      ctx.strokeStyle = '#ffffff';
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(s.time * 18);
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, 26, 0, TAU); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = col;
    ctx.fillText(d.name, x, y - 32);
  });
  ctx.restore();
}

export function drawDuelHud(ctx, w, h, s) {
  ctx.save();
  // score
  ctx.textAlign = 'center';
  ctx.font = 'bold 30px Consolas, monospace';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = '#c084fc';
  ctx.shadowBlur = 14;
  ctx.fillText(`${s.score[0]}  :  ${s.score[1]}`, w / 2, 46);
  ctx.shadowBlur = 0;
  ctx.font = '12px Consolas, monospace';
  ctx.fillStyle = '#8aa8c0';
  ctx.fillText(`ROUND ${s.round} — FIRST TO ${WIN_SCORE}`, w / 2, 66);
  // countdown / KO
  if (s.phase === 'count') {
    ctx.font = 'bold 64px Consolas, monospace';
    ctx.fillStyle = '#fff';
    ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 26;
    ctx.fillText(Math.ceil(s.phaseT), w / 2, h * 0.4);
    ctx.shadowBlur = 0;
  } else if (s.phase === 'pause') {
    ctx.font = 'bold 40px Consolas, monospace';
    ctx.fillStyle = '#ff3b5c';
    ctx.fillText('K.O.', w / 2, h * 0.4);
  }
  // own bars
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(0,168,255,0.25)'; ctx.fillRect(18, h - 96, 220, 9);
  ctx.fillStyle = '#00a8ff'; ctx.fillRect(18, h - 96, 220 * clamp(s.sh01, 0, 1), 9);
  ctx.fillStyle = 'rgba(255,59,92,0.25)'; ctx.fillRect(18, h - 82, 220, 9);
  ctx.fillStyle = '#ff3b5c'; ctx.fillRect(18, h - 82, 220 * clamp(s.hp01, 0, 1), 9);
  // foe bar top-right
  ctx.fillStyle = 'rgba(255,59,92,0.25)'; ctx.fillRect(w - 238, 30, 220, 9);
  ctx.fillStyle = '#ff3b5c'; ctx.fillRect(w - 238, 30, 220 * clamp(s.foeHp01, 0, 1), 9);
  // dash pips
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = s.dashCharges >= i + 1 ? '#00f0ff' : 'rgba(0,240,255,0.15)';
    ctx.fillRect(18 + i * 28, h - 66, 22, 6);
  }
  // skill bar
  const keys = ['q', 'w', 'e', 'r'];
  keys.forEach((k, i) => {
    const sk = SKILLS[s.loadout[k]];
    const x = w / 2 - 130 + i * 66, y = h - 84;
    const cd = s.cds[k];
    ctx.save();
    ctx.strokeStyle = cd > 0 ? 'rgba(255,255,255,0.25)' : '#c084fc';
    ctx.lineWidth = 2;
    if (cd <= 0) { ctx.shadowColor = '#c084fc'; ctx.shadowBlur = 10; }
    ctx.fillStyle = 'rgba(8,12,28,0.85)';
    ctx.fillRect(x, y, 54, 54);
    ctx.strokeRect(x, y, 54, 54);
    ctx.shadowBlur = 0;
    ctx.textAlign = 'center';
    ctx.font = '24px Consolas, monospace';
    ctx.globalAlpha = cd > 0 ? 0.35 : 1;
    ctx.fillStyle = '#fff';
    ctx.fillText(sk.icon, x + 27, y + 34);
    ctx.globalAlpha = 1;
    if (cd > 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x, y, 54, 54 * clamp(cd / sk.cd, 0, 1));
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px Consolas, monospace';
      ctx.fillText(cd.toFixed(cd < 3 ? 1 : 0), x + 27, y + 34);
    }
    ctx.font = 'bold 11px Consolas, monospace';
    ctx.fillStyle = '#c084fc';
    ctx.fillText(k.toUpperCase(), x + 27, y + 66);
    ctx.restore();
  });
  ctx.restore();
}

// ---------------------------------------------------------------- guest view
export class PvpGuestView {
  constructor(game, net, roster, loadouts) {
    this.game = game;
    this.net = net;
    this.roster = roster; // [{name,color,shape}] index 0 = host, 1 = me
    this.loadout = Object.assign({}, DEFAULT_LOADOUT, loadouts[1] || {});
    this.snap = null;
    this.effects = new Effects();
    this.background = new Background();
    this.camX = 0; this.camY = 0;
    this.sendTimer = 0;
    this.pend = { d: false, q: false, w: false, e: false, r: false };
    this.prevSelf = null;
    this.time = 0;
    this.arena = ARENA;
    this.plView = []; // interpolated duelist positions
  }

  // buffered interpolation: render ~2 snapshot intervals in the past between two REAL
  // snapshots — the opponent's movement is butter-smooth regardless of relay jitter.
  // (your own ship is client-side predicted, so the delay is invisible to you)
  _interpolate(dt) {
    const s = this.snap; if (!s) return;
    const buf = this.snapBuf;
    const now = performance.now() / 1000;
    const gap = this.snapGap || 0.05;
    const D = Math.min(0.28, Math.max(0.07, gap * 2.1));
    const rt = now - D;
    let a = null, b = null;
    if (buf && buf.length >= 2) {
      for (let i = buf.length - 1; i >= 1; i--) {
        if (buf[i - 1].at <= rt && rt <= buf[i].at) { a = buf[i - 1]; b = buf[i]; break; }
      }
    }
    const f = 1 - Math.exp(-34 * dt);
    if (a && b) {
      const al = Math.min(1, Math.max(0, (rt - a.at) / Math.max(0.001, b.at - a.at)));
      (b.s.pl || []).forEach((pd, i) => {
        const p0 = (a.s.pl || [])[i] || pd;
        // blink/teleport between the two snaps → snap to the new spot, don't slide
        const jump = Math.hypot(pd[0] - p0[0], pd[1] - p0[1]) > 180;
        const tx = jump ? pd[0] : p0[0] + (pd[0] - p0[0]) * al;
        const ty = jump ? pd[1] : p0[1] + (pd[1] - p0[1]) * al;
        let v = this.plView[i];
        if (!v) { v = { x: tx, y: ty, aim: pd[2] }; this.plView[i] = v; }
        v.x = lerp(v.x, tx, f); v.y = lerp(v.y, ty, f);
        const da0 = ((pd[2] - p0[2] + Math.PI * 3) % TAU) - Math.PI;
        const taim = p0[2] + da0 * al;
        const da = ((taim - v.aim + Math.PI * 3) % TAU) - Math.PI;
        v.aim += da * f;
      });
      return;
    }
    // underrun → dead-reckon from newest (previous behavior)
    const age = Math.min(0.25, this._lastSnapAt ? (performance.now() - this._lastSnapAt) / 1000 : 0);
    s.pl.forEach((pd, i) => {
      let v = this.plView[i];
      if (!v) { v = { x: pd[0], y: pd[1], aim: pd[2] }; this.plView[i] = v; }
      const vel = (this.plVel && this.plVel[i]) || { vx: 0, vy: 0 };
      v.x = lerp(v.x, pd[0] + vel.vx * age, f); v.y = lerp(v.y, pd[1] + vel.vy * age, f);
      let da = ((pd[2] - v.aim + Math.PI * 3) % TAU) - Math.PI;
      v.aim += da * f;
    });
  }

  onSnapshot(s) {
    const now = performance.now();
    if (this._lastSnapAt) {
      const gap = Math.min(1.2, (now - this._lastSnapAt) / 1000);
      this.snapGap = this.snapGap ? this.snapGap * 0.8 + gap * 0.2 : gap;
    }
    this._lastSnapAt = now;
    if (typeof s.sq === 'number') this._lastSq = s.sq;
    // dead reckoning: derive the opponent's velocity so they render where they
    // ARE, not where they were a round-trip ago — makes duels dodge-able on relay
    if (this.snap && this.snap.pl) {
      const gap = this.snapGap || 0.05;
      this.plVel = this.plVel || [];
      s.pl.forEach((pd, i) => {
        const prev = this.snap.pl[i];
        if (prev) {
          const vx = (pd[0] - prev[0]) / gap, vy = (pd[1] - prev[1]) / gap;
          this.plVel[i] = Math.hypot(vx, vy) < 1600 ? { vx, vy } : { vx: 0, vy: 0 }; // ignore blink teleports
        }
      });
    }
    this.snap = s;
    // rebuild the round's walls/bushes from the shared seed
    if (s.sd !== this._obsSeed) { this._obsSeed = s.sd; this.obstacles = buildObstacles(s.sd, this.arena); }
    // snapshot buffer for jitter-free interpolation (see _interpolate)
    if (!this.snapBuf) this.snapBuf = [];
    this.snapBuf.push({ at: now / 1000, s });
    if (this.snapBuf.length > 6) this.snapBuf.shift();
    const me = s.pl[1];
    if (me && this.prevSelf) {
      const hpNow = me[3] + me[4], prev = this.prevSelf[3] + this.prevSelf[4];
      if (hpNow < prev - 0.001) { this.game.flashDamage(); this.game.audio.sfx('playerHit'); this.effects.shake(6); }
    }
    this.prevSelf = me ? me.slice() : null;
  }

  update(dt, input, w, h) {
    this.time += dt;
    this.background.update(dt);
    this.effects.update(dt);
    if (input.consumeDash()) this.pend.d = true;
    for (const k of ['q', 'w', 'e', 'r']) {
      if (input.wasPressed('Key' + k.toUpperCase())) {
        this.pend[k] = true;
        // instant local cast feedback — the press must FEEL like it did something
        // even before the host's authoritative cast arrives
        if (this.pred && !this._castFlashAt || this.time - (this._castFlashAt || -9) > 0.1) {
          this._castFlashAt = this.time;
          const px = this.pred ? this.pred.x : (this.plView[1] && this.plView[1].x) || 0;
          const py = this.pred ? this.pred.y : (this.plView[1] && this.plView[1].y) || 0;
          this.effects.burst(px, py, '#c0f0ff', 8, 160);
          this.game.audio.sfx('uiClick');
        }
      }
    }
    if (input.wasPressed('Escape')) { this.game.leaveCoop(t('coop.disconnected')); return; }
    this._interpolate(dt);

    // movement intent — computed every frame (drives BOTH prediction and the send loop)
    const meAuth = this.snap && this.snap.pl[1];
    let mvx = 0, mvy = 0;
    if (meAuth) {
      const refX = (this.pred ? this.pred.x : meAuth[0]);
      const refY = (this.pred ? this.pred.y : meAuth[1]);
      if (input.rightDown) {
        const dx = input.mouseX + this.camX - refX, dy = input.mouseY + this.camY - refY;
        const m = Math.hypot(dx, dy);
        if (m > 24) { mvx = dx / m; mvy = dy / m; }
      } else {
        mvx = (input.keys.has('ArrowLeft') || input.keys.has('KeyA') ? -1 : 0) + (input.keys.has('ArrowRight') || input.keys.has('KeyD') ? 1 : 0);
        mvy = (input.keys.has('ArrowUp') ? -1 : 0) + (input.keys.has('ArrowDown') || input.keys.has('KeyS') ? 1 : 0);
        const m = Math.hypot(mvx, mvy);
        if (m > 1) { mvx /= m; mvy /= m; }
      }
    }

    // ---- CLIENT-SIDE PREDICTION for my duelist — instant response on any link ----
    if (meAuth) {
      if (!this.pred) this.pred = { x: meAuth[0], y: meAuth[1] };
      const p = this.pred;
      p.x += mvx * 285 * dt;
      p.y += mvy * 285 * dt;
      const A = this.arena;
      if (A) {
        p.x = Math.max(A.x + 16, Math.min(A.x + A.w - 16, p.x));
        p.y = Math.max(A.y + 16, Math.min(A.y + A.h - 16, p.y));
      }
      if (this.obstacles) resolveWalls(p, 14, this.obstacles.walls); // match host wall collision
      const errX = meAuth[0] - p.x, errY = meAuth[1] - p.y;
      if (Math.hypot(errX, errY) > 220) { p.x = meAuth[0]; p.y = meAuth[1]; } // blink/knockback → snap
      else { const k = 1 - Math.exp(-2.8 * dt); p.x += errX * k; p.y += errY * k; }
      const v = this.plView[1];
      if (v) {
        v.x = p.x; v.y = p.y;
        v.aim = Math.atan2(input.mouseY + this.camY - p.y, input.mouseX + this.camX - p.x);
      }
    }

    const mv0 = this.plView[1];
    if (mv0) {
      const tx = mv0.x * 0.25 - w / 2, ty = mv0.y * 0.25 - h / 2;
      this.camX = lerp(this.camX, tx, 1 - Math.exp(-6 * dt)) + this.effects.shakeX;
      this.camY = lerp(this.camY, ty, 1 - Math.exp(-6 * dt)) + this.effects.shakeY;
    }
    this.sendTimer -= dt;
    if (this.sendTimer <= 0) {
      this.sendTimer = (this.net && this.net.isDirect && this.net.isDirect()) ? 1 / 60 : 1 / 22; // 60Hz input over WebRTC
      this.net.send({
        t: 'i', vx: mvx, vy: mvy,
        ax: input.mouseX + this.camX, ay: input.mouseY + this.camY,
        d: this.pend.d, q: this.pend.q, w: this.pend.w, e: this.pend.e, r: this.pend.r,
        aq: this._lastSq || 0,
      });
      this.pend = { d: false, q: false, w: false, e: false, r: false };
    }
    // latency probe
    this.pingTimer = (this.pingTimer || 0) - dt;
    if (this.pingTimer <= 0) {
      this.pingTimer = 2;
      this._pingSent = performance.now();
      this.net.send({ t: 'ping' });
    }
  }

  onPong() {
    if (this._pingSent) { this.ping = Math.round(performance.now() - this._pingSent); this._pingSent = null; }
  }

  draw(ctx, w, h) {
    this.background.draw(ctx, w, h, this.camX, this.camY, PVP_PALETTE);
    const s = this.snap;
    if (!s) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.font = '16px Consolas, monospace';
      ctx.fillStyle = '#8aa8c0';
      ctx.fillText(t('coop.connecting'), w / 2, h / 2);
      ctx.restore();
      return;
    }
    const selfV = this.plView[1] || { x: (s.pl[1] || [0, 0])[0], y: (s.pl[1] || [0, 0])[1] };
    const hostV = this.plView[0] || { x: (s.pl[0] || [0, 0])[0], y: (s.pl[0] || [0, 0])[1] };
    const hostStealth = !!(s.pl[0] && s.pl[0][13] === 1);
    const conceal = [isConcealed(hostV, selfV, this.obstacles, hostStealth), false];
    drawDuelScene(ctx, w, h, this.camX, this.camY, {
      arena: this.arena, time: this.time, obstacles: this.obstacles, conceal,
      duelists: s.pl.map((pd, i) => {
        const v = this.plView[i] || { x: pd[0], y: pd[1], aim: pd[2] };
        return { x: v.x, y: v.y, aim: v.aim, color: (this.roster[i] || {}).color || '#00f0ff',
          shape: (this.roster[i] || {}).shape || 'vector', name: (this.roster[i] || {}).name || 'P' + (i + 1),
          dashing: pd[5] === 1, blockT: pd[6], alive: pd[7] === 1, hitFlash: 0, stealth: pd[13] === 1 };
      }),
      projectiles: (() => {
        const a2 = Math.min(0.25, this._lastSnapAt ? (performance.now() - this._lastSnapAt) / 1000 : 0);
        return s.pr.map(([x, y, kind, side, vx, vy]) => ({ x: x + (vx || 0) * a2, y: y + (vy || 0) * a2, kind, side }));
      })(),
      beams: s.bm.map(([x, y, a, fired]) => ({ x, y, a, fired: fired === 1 })),
      strikes: (s.st || []).map(([x, y, fired, r, tele]) => ({ x, y, fired: fired === 1, r, tele })),
    });
    this.effects.draw(ctx, this.camX, this.camY);
    const me = s.pl[1];
    drawDuelHud(ctx, w, h, {
      score: [s.sc[0], s.sc[1]],
      phase: s.ph, phaseT: s.pt, round: s.rd,
      loadout: this.loadout,
      cds: { q: me[8], w: me[9], e: me[10], r: me[11] },
      dashCharges: me[12],
      hp01: me[3], sh01: me[4], foeHp01: s.pl[0][3],
      time: this.time,
    });
  }
}
