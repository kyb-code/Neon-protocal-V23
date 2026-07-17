// tutorial.js — guided prologue for the very first run.
// While active, the world spawns no waves; the tutorial walks the pilot through
// move → aim → dash → charged dash → XP pickup using live training targets,
// then hands control back and Sector 1 begins normally.
import { t } from './i18n.js';
import { Enemy } from './enemies.js';

const STEPS = ['move', 'aim', 'dash', 'charge', 'xp', 'done'];

export class Tutorial {
  constructor(world, game) {
    this.world = world;
    this.game = game;
    this.step = 0;
    this.moved = 0;
    this.aimSwept = 0;
    this.lastAim = null;
    this.baseKills = 0;
    this.doneTimer = 0;
    this.flash = 0;
    world.tutorialActive = true;
    game.ui.setHint(t('tut.move'));
  }

  _spawnTargets(n) {
    const w = this.world;
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n;
      const e = new Enemy('chaser', Math.cos(a) * 260, Math.sin(a) * 260, 0.4, 0);
      e.speed = 0; e.vx = 0; e.vy = 0; e.tutorialDummy = true;
      w.enemies.push(e);
    }
  }

  update(dt, input) {
    const w = this.world;
    const p = w.player;
    this.flash += dt;
    const name = STEPS[this.step];

    if (name === 'move') {
      this.moved += Math.hypot(p.vx, p.vy) * dt;
      if (this.moved > 320) this._next(t('tut.aim'));
    } else if (name === 'aim') {
      if (this.lastAim != null) {
        let d = Math.abs(p.aim - this.lastAim);
        if (d > Math.PI) d = Math.PI * 2 - d;
        this.aimSwept += d;
      }
      this.lastAim = p.aim;
      if (this.aimSwept > Math.PI * 1.5) {
        this._next(t('tut.dash'));
        this._spawnTargets(4);
        this.baseKills = p.stats.kills;
      }
    } else if (name === 'dash') {
      if (p.stats.kills >= this.baseKills + 2) {
        this._next(t('tut.charge'));
        this.baseDashes = p.stats.dashes;
        // touch devices have no hold-to-charge — magnet lesson comes next instead
        if (this.game.input && this.game.input.touch) { p.lastDashCharge = 1; }
      }
    } else if (name === 'charge') {
      // a charged dash counts — or 3 more plain dashes (don't strand anyone here)
      if (p.stats.dashes >= (this.baseDashes || 0) + 3) p.lastDashCharge = Math.max(p.lastDashCharge || 0, 0.5);
      if (p.lastDashCharge > 0.4) {
        this._next(t('tut.xp'));
        // burst the remaining dummies properly — their XP shards become the lesson
        for (const e of w.enemies.slice()) if (e.tutorialDummy && e.hp > 0) w.killEnemy(e);
      }
    } else if (name === 'xp') {
      this.xpTimer = (this.xpTimer || 0) + dt;
      // strong magnet assist — shards visibly rush to the ship
      for (const k of w.pickups) {
        const dx = p.x - k.x, dy = p.y - k.y;
        const d = Math.hypot(dx, dy) || 1;
        if (d < 420) { k.x += (dx / d) * 240 * dt; k.y += (dy / d) * 240 * dt; }
      }
      // safety net: after 12s, whatever is left flies straight in
      if (this.xpTimer > 12) for (const k of w.pickups) { k.x = p.x; k.y = p.y; }
      if (w.pickups.length === 0) {
        this._next(t('tut.done'));
        this.doneTimer = 2.0;
      }
    } else if (name === 'done') {
      this.doneTimer -= dt;
      if (this.doneTimer <= 0) this.finish();
    }

    // Enter skips the whole thing (Esc is the pause key)
    if (input.wasPressed && input.wasPressed('Enter')) this.finish();
  }

  _next(hint) {
    this.step += 1;
    this.game.audio.sfx('unlock');
    this.game.ui.setHint(hint);
    this.game.announce('✓', '#4aff8f');
  }

  finish() {
    if (!this.world.tutorialActive) return;
    this.world.tutorialActive = false;
    this.world.tutorial = null;
    // clean any leftovers, mark done, and let Sector 1 begin for real
    this.world.enemies = this.world.enemies.filter((e) => !e.tutorialDummy);
    this.game.meta.data.settings.tutorialDone = true;
    this.game.meta.save();
    this.game.ui.setHint(t('hud.hint_move'));
    this.world.startNode('combat');
  }

  draw(ctx, w, h) {
    // step banner — top center, under the boss bar zone
    const name = STEPS[this.step];
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 15px Rajdhani, "IBM Plex Sans KR", sans-serif';
    ctx.fillStyle = `rgba(0,240,255,${0.75 + 0.25 * Math.sin(this.flash * 4)})`;
    ctx.shadowColor = '#00f0ff'; ctx.shadowBlur = 12;
    ctx.fillText(`— ${t('tut.title')} ${this.step + 1}/5 —`, w / 2, 96);
    ctx.shadowBlur = 0;
    ctx.font = '11px "Share Tech Mono", monospace';
    ctx.fillStyle = '#4a6a85';
    ctx.fillText(t('tut.skip'), w / 2, h - 44);
    ctx.restore();
  }
}
