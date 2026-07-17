// main.js — bootstrap, game state machine, main loop
import { Input } from './input.js';
import { AudioSys } from './audio.js';
import { Effects, Background } from './effects.js';
import { Meta, SHIP_COLORS, SHIP_SHAPES, KILL_FX, DASH_FX, SPECIAL_ITEMS, RAID_ITEMS, PILOTS } from './meta.js';
import { PETS } from './pets.js';
import { SKILL_NODES } from './skilltree.js';
import { Player } from './player.js';
import { World, SECTORS } from './world.js';
import { UI } from './ui.js';
import { rollUpgrades, rollEpic } from './upgrades.js';
import { MinigameHost, pickMinigame } from './minigames.js';
import { Story } from './story.js';
import { SectorTransition } from './sectorcinematic.js';
import { CoreDefense } from './coredefense.js';
import { Survival } from './survival.js';
import { Matchmaker } from './matchmaking.js';
import { Chat } from './chat.js';
import { RoomAdvertiser, RoomBrowser } from './rooms.js';
import { Net, PROTO_VER, acquireTurn } from './net.js';
import { CoopWorld, GuestClient, RemoteInput, coopRewards } from './coop.js';
import { Accounts } from './accounts.js';
import { Quests } from './quests.js';
import { BEATS, ENDINGS, pickEnding } from './narrative.js';
import { ascFactor, MUTATORS, CONTRACTS, contractMet, gradeRun, prestigeMult, prestigeReq, dailyConfig } from './extras.js';
import { Tutorial } from './tutorial.js';
import { PvpWorld, PvpGuestView, DEFAULT_LOADOUT, pvpRewards, PVP_PALETTE } from './pvp.js';
import { TelemetryPublisher, TelemetryWatcher, LiveSync } from './telemetry.js';
import { UPGRADES } from './upgrades.js';
import { t, setLang } from './i18n.js';
import { clamp } from './utils.js';

const MENU_PALETTE = SECTORS[0].palette;

class Game {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.input = new Input(this.canvas);
    this.audio = new AudioSys();
    this.effects = new Effects();
    this.background = new Background();
    this.accounts = new Accounts();
    this.meta = new Meta();
    if (this.accounts.current()) { this.meta.setUser(this.accounts.current()); if (this.accounts.isAdmin()) this.adminUnlockAll(); }
    this.quests = new Quests(this.meta);
    this.telemetry = new TelemetryPublisher();
    this.chat = new Chat(this);
    this.ui = new UI(this);

    // ---- mobile landscape fullscreen ----
    // Rotating to landscape on a phone leaves browser chrome eating the screen.
    // Show a fullscreen toggle on touch devices; entering fullscreen also tries to
    // lock landscape so the game always gets the whole display.
    this._fsBtn = document.getElementById('fs-btn');
    if (this._fsBtn) {
      const isTouch = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
      if (isTouch) this._fsBtn.classList.add('on');
      this._fsBtn.addEventListener('click', () => {
        this.audio.ensure();
        if (!document.fullscreenElement) {
          const el = document.documentElement;
          const req = el.requestFullscreen || el.webkitRequestFullscreen;
          if (req) req.call(el).then(() => {
            // best effort — most Android browsers honor this, iOS ignores it
            if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
          }).catch(() => {});
        } else {
          (document.exitFullscreen || document.webkitExitFullscreen).call(document).catch(() => {});
        }
      });
      document.addEventListener('fullscreenchange', () => {
        this._fsBtn.textContent = document.fullscreenElement ? '✕' : '⛶';
        this.resize();
      });
      // rotating the device (or the browser bar collapsing) must refit the canvas
      window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 250));
      if (window.visualViewport) window.visualViewport.addEventListener('resize', () => this.resize());
    }

    // ---- realtime command listener — admin actions reach THIS computer live ----
    // Rewards / titles / announcements published by the admin are retained on the
    // broker; every client applies each command exactly once (nonce-deduplicated),
    // whether it was online at the time or logs in a week later.
    this._startLiveCommands();

    this.state = 'title'; // title | menu | story | run | pause | levelup | epic | path | minigame | over
    this.world = null;
    this.player = null;
    this.story = null;
    this.minigame = null;
    this.minigameReturn = null; // what to do after a minigame ends
    this.net = null;
    this.guest = null;
    this.pvp = null;
    this.coopMode = 'raid';
    this.coopRoster = null;
    this.coopCode = null;
    this.rerollsLeft = 0;
    this.levelUpQueue = 0;
    this.pendingFlow = null;
    this.lastTime = 0;

    this.applySettings();

    this.resize();
    window.addEventListener('resize', () => this.resize());

    // global keys
    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyP' && (this.state === 'run' || this.state === 'coop' || this.state === 'pvp')) {
        this.takeScreenshot();
      }
      if (e.code === 'Escape') {
        if (this.state === 'run' || this.state === 'pause') this.togglePause();
        else if (this.state === 'coop' || this.state === 'pvp') this.abortCoop();
        else if (this.state === 'coopLobby') this.leaveCoop();
        else if (this.state === 'coredef') { if (this.coredef) this.coredef.destroyUI(); this.coredef = null; this.toMenu(); }
        else if (this.state === 'onslaught') { this.survival = null; this.toMenu(); }
      }
      // number-key shortcuts on card screens
      if (['Digit1', 'Digit2', 'Digit3'].includes(e.code)) {
        const idx = +e.code.slice(5) - 1;
        const cards = document.querySelectorAll('#screen-levelup .card, #screen-path .card, #screen-epic .card, #coop-offer .card');
        if (cards[idx]) cards[idx].click();
      }
    });
    // auto-pause on focus loss during a run
    window.addEventListener('blur', () => {
      if (this.state === 'run') this.togglePause();
    });
    // hidden tab → duck the audio to silence (no droning in a background tab), restore on return
    document.addEventListener('visibilitychange', () => {
      if (!this.audio.ctx || !this.audio.master) return;
      this.audio.master.gain.value = document.hidden ? 0 : this.audio.volumes.master;
    });
    // ↑↑↓↓←→←→BA — the classic. Rain coins on the believer.
    this._konami = [];
    const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'KeyB', 'KeyA'];
    window.addEventListener('keydown', (e) => {
      this._konami.push(e.code); if (this._konami.length > 10) this._konami.shift();
      if (KONAMI.every((k, i) => this._konami[i] === k)) {
        this._konami = [];
        this.audio.ensure(); this.audio.sfx('unlock');
        this.ui._coinShower && this.ui._coinShower(60, true);
        this.announce('✨ NEON PROTOCOL ✨', '#ffd75e');
      }
    });
    // someone somewhere hit a casino jackpot → everyone hears about it (사행성 전파)
    this._jackpotSeen = new Set();
    try {
      LiveSync.collect('jackpot', (rec) => {
        if (!rec || !rec.id || this._jackpotSeen.has(rec.id + rec.ts)) return;
        this._jackpotSeen.add(rec.id + rec.ts);
        if (Date.now() - (rec.ts || 0) > 180000) return;              // stale record
        if (rec.id === this.accounts.current()) return;               // my own win already celebrated
        this.announce(`🎰 ${rec.id} JACKPOT +⬡${(rec.amt || 0).toLocaleString('en-US')}!`, '#ffd75e');
      });
    } catch (e) { /* offline → no global jackpots */ }

    // first boot ever → pick a language before anything else
    if (this.meta.data.settings.langChosen) this.ui.showTitle();
    else this.ui.showLangSelect();

    // global world chat — always-on, independent of any coop room
    this._syncChatProfile();
    try { this.chat.start(); } catch (e) { /* mqtt missing → chat silently disabled */ }

    requestAnimationFrame((ts) => this.frame(ts));
  }

  t(key, params) { return t(key, params); }

  // push the player's current identity into the chat client (name/title/admin)
  _syncChatProfile() {
    if (!this.chat) return;
    this.chat.setProfile(this.displayName(), this.displayTitle(), this.accounts.isAdmin());
  }

  applyCustomization(player) {
    const cu = this.meta.data.custom || { color: 0, shape: 0 };
    const pilot = this.meta.currentPilot();
    player.color = cu.color === 'rainbow' && this.accounts.isAdmin()
      ? 'rainbow'
      : (SHIP_COLORS[cu.color] || SHIP_COLORS[0]).c;
    // the pilot defines the chassis; the classic shape picker still applies to VECTOR
    player.shape = pilot.id === 'vector' ? (SHIP_SHAPES[cu.shape] || SHIP_SHAPES[0]).id : pilot.shape;
    player.pilotId = pilot.id;
    player.isRoot = this.accounts.isAdmin(); // unlocks the legendary landing / arc-strike effects
    player.dashFxStyle = this.meta.dashFxStyle().style;
  }

  currentColorHex() {
    const cu = this.meta.data.custom || { color: 0, shape: 0 };
    return cu.color === 'rainbow' && this.accounts.isAdmin() ? 'rainbow' : (SHIP_COLORS[cu.color] || SHIP_COLORS[0]).c;
  }

  // the chassis id everyone (incl. multiplayer peers) should render for this player
  currentShapeId() {
    const pilot = this.meta.currentPilot();
    if (pilot.id !== 'vector') return pilot.shape;
    const cu = this.meta.data.custom || { color: 0, shape: 0 };
    return (SHIP_SHAPES[cu.shape] || SHIP_SHAPES[0]).id;
  }

  // the name shown above your ship in multiplayer: account name, else saved nickname, else Player
  displayName() {
    const acc = this.accounts.current();
    if (acc) return acc;
    const n = (this.meta.data.nickname || '').trim();
    return n || 'Player';
  }

  // display title/칭호 an admin granted this account (shown as a tag in multiplayer)
  displayTitle() {
    const acc = this.accounts.current();
    if (!acc) return '';
    return (this.accounts.titleOf && this.accounts.titleOf(acc)) || '';
  }

  // live snapshot of what this player is doing, for the admin monitor
  telemetryBeacon() {
    const name = this.displayName();
    if (this.state === 'run' && this.world && this.player) {
      return { id: 'run_' + name, name, mode: 'SOLO', sector: this.world.sector, wave: this.world.wave,
        kills: this.player.stats.kills, level: this.player.level, hp: Math.round(this.player.hp), at: Date.now() };
    }
    if (this.state === 'coop' && this.world && this.world.isCoop) {
      return { id: 'coop_' + this.coopCode, name, mode: 'CO-OP', room: this.coopCode,
        wave: this.world.wave, players: this.world.players.length, alive: this.world.alivePlayers().length,
        lvl: this.world.teamLevel, at: Date.now() };
    }
    if (this.state === 'coopGuest' && this.guest) {
      const s = this.guest.snap;
      return { id: 'guest_' + name, name, mode: 'CO-OP(join)', wave: s ? s.w : 0, at: Date.now() };
    }
    if (this.state === 'pvp' && this.pvp) {
      return { id: 'pvp_' + this.coopCode, name, mode: 'PVP', room: this.coopCode,
        score: this.pvp.duelists.map((d) => d.score).join(':'), round: this.pvp.round, at: Date.now() };
    }
    return null;
  }

  startTelemetry() { if (this.telemetry) this.telemetry.start(() => this.telemetryBeacon()); }
  stopTelemetry() { if (this.telemetry) this.telemetry.stop(); }

  // admin live monitor: watch all players' telemetry beacons
  _startLiveCommands() {
    const appliedKey = 'np_cmd_applied_v1';
    const applied = new Set(JSON.parse(localStorage.getItem(appliedKey) || '[]'));
    const remember = (nonce) => {
      applied.add(nonce);
      try { localStorage.setItem(appliedKey, JSON.stringify([...applied].slice(-300))); } catch (e) { /* */ }
    };
    LiveSync.collect('cmd', (cmd) => {
      if (!cmd || !cmd.nonce || applied.has(cmd.nonce)) return;
      const me = this.accounts.current();
      if (!me) return;
      if (cmd.to !== 'all' && cmd.to !== me) return;
      if (this.accounts.isAdmin()) { remember(cmd.nonce); return; } // admin issued it locally already
      if (cmd.kind === 'grant') {
        remember(cmd.nonce);
        this.meta.data.credits += (cmd.credits || 0);
        if (cmd.rubies) this.meta.addRubies(cmd.rubies);
        this.meta.save();
        this.announce(`👑 ${this.t('admin.gift')} — ⬡${cmd.credits || 0}${cmd.rubies ? ' ◆' + cmd.rubies : ''}`, '#ffd75e');
        this.audio.sfx('unlock');
        if (this.state === 'menu') this.ui.showMenu();
      } else if (cmd.kind === 'dm') {
        remember(cmd.nonce);
        this.showAdminDm(cmd.text);
      } else if (cmd.kind === 'title') {
        remember(cmd.nonce);
        const u = this.accounts.data.users[me];
        if (u) { u.title = cmd.title || ''; this.accounts.save(); }
        if (cmd.title) this.announce(`👑 ${this.t('admin.titled')} ⟨${cmd.title}⟩`, '#ffd75e');
        this.audio.sfx('unlock');
      }
    });
    // global announcement — realtime banner on every computer
    LiveSync.collect('announce', (rec) => {
      if (!rec) return;
      try {
        if (!rec.text) localStorage.removeItem('np_announce_v1');
        else localStorage.setItem('np_announce_v1', JSON.stringify(rec));
      } catch (e) { /* */ }
      if (this.state === 'menu') this.ui.showMenu();
    });
  }

  // golden telegram from the Administrator — slides in over ANY screen, even mid-run
  showAdminDm(text) {
    try {
      const prev = document.getElementById('admin-dm');
      if (prev) prev.remove();
      const el = document.createElement('div');
      el.id = 'admin-dm';
      el.innerHTML = `<div class="dm-head">👑 ${this.t('admin.dm_from')}</div><div class="dm-body"></div>`;
      el.querySelector('.dm-body').textContent = text;
      document.body.appendChild(el);
      this.audio.sfx('unlock');
      setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 600); }, 9000);
      el.addEventListener('click', () => { el.classList.add('out'); setTimeout(() => el.remove(), 600); });
    } catch (e) { this.announce('📩 ' + text, '#ffd75e'); }
  }

  startAdminWatch(onUpdate) {
    this.stopAdminWatch();
    this.adminWatcher = new TelemetryWatcher(onUpdate);
    this.adminWatcher.start();
  }
  stopAdminWatch() { if (this.adminWatcher) { this.adminWatcher.stop(); this.adminWatcher = null; } }

  applySettings() {
    const st = this.meta.data.settings;
    setLang(st.lang);
    this.audio.volumes = { master: st.master, sfx: st.sfx, music: st.music };
    this.audio.applyVolumes();
    this.audio.forceRoot = (st.musicTheme != null && st.musicTheme >= 0) ? st.musicTheme : null; // jukebox

    this.effects.shakeEnabled = st.shake;
    this.effects.quality = st.quality === 'high' ? 1 : 0.45;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.round(window.innerWidth * dpr);
    this.canvas.height = Math.round(window.innerHeight * dpr);
    this.dpr = dpr;
    this.vw = window.innerWidth;
    this.vh = window.innerHeight;
  }

  refreshStaticText() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    if (this.state === 'run') this.ui.setHint(t('hud.hint_move'));
  }

  // ---------- state transitions ----------
  toMenu() {
    this.stopTelemetry();
    document.title = 'NEON PROTOCOL';
    this.state = 'menu';
    this.world = null;
    this.pvp = null;
    this.player = null;
    this.story = null;
    this.minigame = null;
    this.pendingFlow = null;
    this.effects.clear();
    this.ui.showHUD(false);
    this.audio.startMusic(0, 0.3);
    this.audio.setIntensity(0.3);
    this.ui.showMenu();
  }

  // first title dismissal → story once, then menu
  afterTitle() {
    if (!this.meta.data.storySeen) this.startStory(false);
    else this.toMenu();
  }

  startStory(isReplay) {
    this.audio.ensure();
    this.audio.startMusic(0, 0.35);
    this.state = 'story';
    this.ui.clear();
    this.ui.showHUD(false);
    this.story = new Story(this, () => {
      this.meta.data.storySeen = true;
      this.meta.save();
      this.story = null;
      this.toMenu();
    });
  }

  // ---------- accounts ----------
  async doLogin(id, pw, isRegister) {
    const res = isRegister ? await this.accounts.register(id, pw) : await this.accounts.login(id, pw);
    if (res.ok) {
      this.meta.setUser(this.accounts.current());
      this._applyAdminState();
      this.applySettings();
      this._syncChatProfile();
      this.audio.sfx('unlock');
      this.toMenu();
    }
    return res;
  }

  doLogout() {
    this.accounts.logout();
    this.meta.setUser(null);
    this._applyAdminState();
    this.applySettings();
    this._syncChatProfile();
    this.audio.sfx('uiBack');
    this.toMenu();
  }

  // reconcile root omnipotence with the current login (called on login/logout/boot)
  _applyAdminState() {
    if (this.accounts.isAdmin()) this.adminUnlockAll();
    else this.meta.setAdmin(false);
  }

  // ROOT AUTHORITY: infinite currency + literally everything in the game unlocked.
  // Applied automatically on admin login and re-affirmed by the panel's 👑 button.
  adminUnlockAll() {
    const m = this.meta;
    m.setAdmin(true);                                  // ∞ currency, every purchase free
    m.data.unlockedCores = ['standard', 'blink', 'phantom', 'surge', 'ricochet', 'gemini', 'vortex'];
    m.data.unlockedColors = SHIP_COLORS.map((_, i) => i);
    m.data.ownedFx = [...KILL_FX.map((f) => f.id), ...DASH_FX.map((f) => f.id)];
    m.data.items = SPECIAL_ITEMS.map((it) => it.id).concat(RAID_ITEMS.map((it) => it.id));
    m.data.unlockedPilots = PILOTS.map((p) => p.id);
    m.data.pets = PETS.map((p) => p.id);               // every companion incl. admin regalia
    m.data.skills = SKILL_NODES.map((n) => n.id);      // full skill tree
    m.data.storySeen = true;
    m.save();
  }

  // menu start button: sector key owners pick a start sector first
  requestStartRun() {
    this._campaign = true; // enables the story beats (single-player campaign only)
    this._runConfig = { asc: this.meta.data.ascTier || 0 }; // campaign honors the chosen ascension tier
    if (this.meta.bonuses().sectorKey) this.ui.showSectorStart();
    else this.startRun(1);
  }

  // ---------- NEW MODES & RUN MODIFIERS (extras) ----------
  startDaily() {
    const cfg = dailyConfig(this._todayKey());
    this._campaign = false;
    this._runConfig = { asc: cfg.asc, mutators: cfg.mutators, daily: true };
    this.startRun(1);
  }
  startCustomRun(mutators) {
    this._campaign = false;
    this._runConfig = { asc: 0, mutators: (mutators || []).slice(), custom: true };
    this.startRun(1);
  }
  startHardcore() {
    this._campaign = false;
    this._runConfig = { asc: this.meta.data.ascTier || 0, hardcore: true };
    this.startRun(1);
  }
  startEndlessAbyss() {
    this._campaign = false;
    this._runConfig = { asc: 0, endless: true, abyss: true };
    this.startRun(1);
  }
  _todayKey() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

  _buildRunMods() {
    const cfg = this._runConfig || {};
    const asc = ascFactor(cfg.asc || 0);
    const muts = cfg.mutators || [];
    const has = (m) => muts.includes(m);
    this._runConfig = null; // consume — a plain future run must reset to identity
    return {
      tier: asc.tier, mutators: muts,
      hpMul: asc.hp * (has('fortified') ? 1.6 : 1),
      dmgMul: asc.dmg * (has('berserk') ? 1.4 : 1),
      giant: has('giant'), frenzy: has('frenzy'), glass: has('glass'),
      coinMul: has('rich') ? 2 : 1, rewardMul: asc.reward,
      endless: !!cfg.endless, hardcore: !!cfg.hardcore, daily: !!cfg.daily, abyss: !!cfg.abyss,
      contract: cfg.contract || null,
    };
  }

  // prestige: after a victory, reboot for a permanent reward multiplier + a title
  doPrestige() {
    const lvl = this.meta.data.prestige || 0;
    if ((this.meta.data.stats.victories || 0) < prestigeReq(lvl)) return null;
    this.meta.data.prestige = lvl + 1;
    this.meta.save();
    return this.meta.data.prestige;
  }

  // ---------- STORY (THE LAST ANCHOR) ----------
  ensureStory() {
    if (!this.meta.data.story) this.meta.data.story = { flags: {}, seen: [] };
    if (!this.meta.data.story.flags) this.meta.data.story.flags = {};
    if (!Array.isArray(this.meta.data.story.seen)) this.meta.data.story.seen = [];
    return this.meta.data.story;
  }
  // show the story beat for a sector (once), then continue. No-op outside the campaign.
  playStoryFor(sector, done) {
    // _campaign is set true only by requestStartRun (single-player). coopMode is NOT a valid
    // signal here — it defaults to 'raid' in the constructor and stays set between sessions.
    const campaign = this._campaign && !this.net && this.world && !this.world.bossRush && !this.world.endless;
    const beat = BEATS[sector];
    if (!campaign || !beat) { done(); return; }
    const st = this.ensureStory();
    if (st.seen.includes(sector)) { done(); return; }
    st.seen.push(sector); this.meta.save();
    this.ui.showStoryBeat(beat, done);
  }
  playEnding(done) {
    const st = this.ensureStory();
    const beat = ENDINGS[pickEnding(st.flags)];
    if (!beat) { done(); return; }
    // fold a mercy-based coda line in if the player was merciful
    const b = beat.mercyCoda && (st.flags.mercy || 0) >= 2 ? Object.assign({}, beat, { lines: beat.lines.concat([beat.mercyCoda]) }) : beat;
    this.ui.showStoryBeat(b, done);
  }
  // apply a choice's flag deltas
  applyStoryFlags(set) {
    if (!set) return;
    const f = this.ensureStory().flags;
    for (const k in set) f[k] = (typeof f[k] === 'number' && typeof set[k] === 'number') ? f[k] + set[k] : set[k];
    this.meta.save();
  }

  startRun(startSector = 1) {
    this.audio.ensure();
    // fresh campaign from the top → retell the story with fresh choices (replayable narrative)
    if (this._campaign && startSector === 1) this.meta.data.story = { flags: {}, seen: [] };
    this.runMods = this._buildRunMods(); // ascension / mutators / mode flags for this run
    const bonuses = this.meta.bonuses();
    this.player = new Player(this.meta.data.core, bonuses);
    this.applyCustomization(this.player);
    if (this.runMods.glass) { // mutator: halve survivability
      this.player.maxHp = Math.round(this.player.maxHp * 0.5); this.player.hp = this.player.maxHp;
      this.player.maxShield = Math.round(this.player.maxShield * 0.5); this.player.shield = this.player.maxShield;
    }
    this.rerollsLeft = bonuses.rerolls;
    this.levelUpQueue = 0;
    this.pendingFlow = null;
    this._pendingLevelUp = false;
    this.rubiesThisRun = 0;
    this.effects.clear();
    this.world = new World(this);
    this.world.killFxStyle = this.meta.killFxStyle().style;
    if (this.runMods.endless) this.world.endless = true; // Endless Abyss: never "wins"
    if (startSector > 1) {
      this.world.sector = startSector;
      this.world.nodeIndex = 0;
      this.audio.setRoot(startSector - 1);
      this.world.startNode('combat');
    }
    this.ui.showHUD(true);
    this.ui.setHint(t('hud.hint_move'));
    this.ui.buildPips(this.player.maxDashCharges);
    // very first run ever → guided tutorial prologue before Sector 1's waves
    // (created after the default hint so the tutorial's own hint stays visible)
    if (!this.meta.data.settings.tutorialDone && startSector === 1) {
      this.world.enemies.length = 0;
      this.world.spawnQueue.length = 0;
      this.world.tutorial = new Tutorial(this.world, this);
    }
    this.audio.startMusic(0, 0.5);
    if (startSector === 1) this.audio.setRoot(0);
    this.meta.data.stats.runs += 1;
    this.meta.save();
    // Boot Loader: start at level 3, pick upgrades right after the briefing
    if (bonuses.startLevel > 1) {
      this.player.level = bonuses.startLevel;
      this.player.xpNeed = Math.round(6 + this.player.level * 3.2 + Math.pow(this.player.level, 1.45));
      this.levelUpQueue = bonuses.startLevel - 1;
    }
    // mission briefing before the fight starts
    this.startTelemetry();
    this.state = 'sectorintro';
    this.playStoryFor(this.world.sector, () => this.ui.showSectorIntro(this.world.sectorDef, () => {
      this.announce(this.worldSectorName(), '#00f0ff');
      document.title = 'NEON PROTOCOL — ' + this.worldSectorName();
      if (this.levelUpQueue > 0) { this.openLevelUp(); return; }
      this.state = 'run';
      this.ui.clear();
    }));
  }

  // ---- BOSS RUSH — every boss in the network, back to back, no mercy ----
  startBossRush() {
    if (!this.meta.data.settings.tutorialDone) { this.requestStartRun(); return; }
    this._campaign = false; // boss rush has no story
    this._runConfig = {}; // identity modifiers (no ascension/mutators)
    this.startRun(1);
    const w = this.world;
    w.bossRush = true;
    w.nodeIndex = 99; // no path choices in this mode
    // replace the sector-intro flow: dive straight into the first boss
    this.ui.clear();
    this.state = 'run';
    this.announce('☠ ' + this.t('mode.bossrush'), '#ff3b5c');
    w.startNode('boss');
  }

  // ---- CORE DEFENSE — protect the central core, build turrets, survive waves ----
  startCoreDefense() {
    this.audio.ensure();
    this.audio.startMusic(0, 0.4);
    this.ui.clear();
    this.ui.showHUD(false);
    this.world = null; this.player = null; this.pvp = null; this.guest = null;
    this.state = 'coredef';
    this.coredef = new CoreDefense(this, (wave) => {
      this.coredef = null;
      this._endCoreDefense(wave);
    });
  }

  // ---- ONSLAUGHT — endless survival arena ----
  startOnslaught() {
    this.audio.ensure();
    this.audio.startMusic(0, 0.45);
    this.ui.clear();
    this.ui.showHUD(false);
    this.world = null; this.player = null; this.pvp = null; this.guest = null; this.coredef = null;
    this.state = 'onslaught';
    this.survival = new Survival(this, (score, secs) => {
      this.survival = null;
      this._endOnslaught(score, secs);
    });
  }

  _endOnslaught(score, secs) {
    const rubies = Math.max(1, Math.floor(score / 400));
    const credits = Math.floor(score / 4);
    this.meta.addRubies(rubies);
    this.meta.data.credits += credits;
    this.meta.addAccountXp(Math.floor(score / 6));
    const s = this.meta.data.stats;
    if (score > (s.bestOnslaught || 0)) s.bestOnslaught = Math.floor(score);
    this.meta.save();
    this.state = 'menu';
    this.ui.showModeResult(this.t('mode.onslaught'), [
      [this.t('onslaught.score'), Math.floor(score)],
      [this.t('onslaught.best'), s.bestOnslaught || 0],
      ['⬡', '+' + credits], ['◆', '+' + rubies],
    ], () => this.toMenu());
  }

  _endCoreDefense(wave) {
    const rubies = Math.max(1, Math.floor(wave * 1.5));
    const credits = wave * 60;
    this.meta.addRubies(rubies);
    this.meta.data.credits += credits;
    const gained = this.meta.addAccountXp(wave * 40);
    this.meta.save();
    const s = this.meta.data.stats;
    if (wave > (s.bestCdWave || 0)) s.bestCdWave = wave;
    this.meta.save();
    this.state = 'menu';
    this.ui.showModeResult(this.t('cd.title'), [
      [this.t('cd.wave'), wave],
      ['⬡', '+' + credits],
      ['◆', '+' + rubies],
    ], () => this.toMenu());
  }

  // ---------- co-op / versus multiplayer ----------
  // live connection diagnostics — shown in the lobby so failures are visible
  pushDiag(text) {
    if (!this.netDiag) this.netDiag = [];
    this.netDiag.push(text);
    if (this.netDiag.length > 30) this.netDiag.shift();
    const el = document.getElementById('coop-diag');
    if (el) {
      el.innerHTML = this.netDiag.map((l) => `<div>› ${l}</div>`).join('');
      el.scrollTop = el.scrollHeight;
    }
  }

  wireNetCommon() {
    this.netDiag = [];
    this.net.onDiag = (text) => this.pushDiag(text);
  }

  myLoadout() {
    return Object.assign({}, DEFAULT_LOADOUT, this.meta.data.pvpLoadout || {});
  }

  setLoadout(slot, skillId) {
    this.meta.data.pvpLoadout = this.myLoadout();
    this.meta.data.pvpLoadout[slot] = skillId;
    this.meta.save();
    // guests tell the host about loadout changes
    if (this.net && !this.net.isHost) this.net.send({ t: 'loadout', loadout: this.meta.data.pvpLoadout });
  }

  hostCoop(mode = 'raid') {
    this.audio.ensure();
    if (this.net) this.net.destroy();
    this.net = new Net();
    acquireTurn(); // fetch short-lived Cloudflare TURN creds (silent no-op on failure)
    if (!this.net.mqttAvailable()) { this.ui.showCoopMenu(t('coop.error')); return; }
    this.wireNetCommon();
    this.coopMode = mode;
    this.state = 'coopLobby';
    const cu = this.meta.data.custom || { color: 0, shape: 0 };
    this.coopRoster = [{
      name: this.displayName(),
      title: this.displayTitle(),
      color: this.currentColorHex(),
      shape: this.currentShapeId(),
      bonuses: this.meta.bonuses(),
      core: this.meta.data.core,
      conn: null,
    }];
    this.ui.showLobby({ code: '…', roster: this.coopRoster, isHost: true, youIndex: 0, mode });
    this.net.onStatus = (key) => { if (this.state === 'coopLobby' && !this.coopCode) this.ui.showLobby({ code: t(key), roster: this.coopRoster, isHost: true, youIndex: 0, mode: this.coopMode }); };
    this.net.onError = (e) => { if (this.state === 'coopLobby') this.ui.showCoopMenu(t(e === 'signal' ? 'coop.error_signal' : 'coop.error'), this.netDiag); };
    this.net.onPeerJoin = () => { /* waits for hello */ };
    this.net.onPeerLeave = (conn) => {
      const i = this.coopRoster.findIndex((r) => r.conn === conn);
      if (i > 0) {
        this.coopRoster.splice(i, 1);
        if (this.state === 'coopLobby') this.refreshLobby();
        else if (this.world && this.world.isCoop) {
          const ei = this.world.entries.findIndex((en) => en.conn === conn);
          if (ei > 0) {
            this.world.entries[ei].player.out = true;
            this.world.entries.splice(ei, 1);
            this.world.players.splice(ei, 1);
          }
        }
      }
    };
    this.net.onMessage = (msg, conn) => this.hostHandleMessage(msg, conn);
    this.net.hostAuto((code) => {
      this.coopCode = code;
      this.addRecentRoom(code, mode);
      if (this.state === 'coopLobby') this.refreshLobby();
      // QUICK MATCH: advertise the open room publicly if the host opted in
      if (this.roomPublic) this._startAdvertise();
      // quick-match / friend-invite: hand the fresh code to whatever is waiting for it
      if (this._onCoopCode) { const fn = this._onCoopCode; this._onCoopCode = null; fn(code); }
    });
  }

  // ================= QUICK MATCH (one-button auto matchmaking) =================
  startQuickMatch(mode = 'raid') {
    this.audio.ensure();
    this.coopMode = mode;
    this._quickMatchAuto = true;
    this.ui.showMatching(mode, () => this.stopQuickMatch());
    this.matchmaker = new Matchmaker();
    this.matchmaker.start(mode, {
      name: () => this.displayName(),
      onStatus: (n) => this.ui.updateMatching && this.ui.updateMatching(n),
      onHost: (sendCode) => { this._onCoopCode = (code) => sendCode(code); this.hostCoop(mode); },
      onJoin: (code) => { this._matchStop(); this.joinCoop(code); },
      onFail: () => { this._matchStop(); this.ui.showCoopMenu(t('coop.error')); },
    });
  }
  _matchStop() { if (this.matchmaker) { this.matchmaker.cancel(); this.matchmaker = null; } }
  stopQuickMatch() { this._matchStop(); this._quickMatchAuto = false; this.showCoopMenuSafe(); }
  showCoopMenuSafe() { this.state = 'menu'; this.ui.showCoopMenu(); }

  // send an online friend a play invite through world chat; host a room for them
  inviteFriend(peerId, name, mode = 'raid') {
    this.coopMode = mode;
    this._quickMatchAuto = true;               // auto-start when they arrive
    this._onCoopCode = (code) => {
      try { this.chat && this.chat.sendInvite(peerId, code, mode); } catch (e) {}
      this.announce('📨 ' + t('friend.invited') + ' ' + name, '#4aff8f');
    };
    this.hostCoop(mode);
  }
  // a friend accepted / we accept an incoming invite
  acceptInvite(code) { this._quickMatchAuto = true; this.joinCoop(code); }

  // ---------- QUICK MATCH: public room board ----------
  _startAdvertise() {
    this._stopAdvertise();
    this._advertiser = new RoomAdvertiser();
    this._advId = 'r_' + Math.random().toString(36).slice(2, 9);
    this._advertiser.start(() => {
      if (this.state !== 'coopLobby' || !this.coopCode) return null;
      return { id: this._advId, code: this.coopCode, name: this.displayName(), mode: this.coopMode,
        players: (this.coopRoster || []).length, max: this.coopMode === 'pvp' ? 2 : 4, at: Date.now() };
    });
  }
  _stopAdvertise() { if (this._advertiser) { this._advertiser.stop(); this._advertiser = null; } }

  startRoomBrowse(onUpdate) {
    this.stopRoomBrowse();
    this._browser = new RoomBrowser(onUpdate);
    this._browser.start();
  }
  stopRoomBrowse() { if (this._browser) { this._browser.stop(); this._browser = null; } }

  // ---------- recent rooms (device-level convenience) ----------
  recentRooms() {
    try { return JSON.parse(localStorage.getItem('np_recent_rooms') || '[]'); } catch (e) { return []; }
  }
  addRecentRoom(code, mode) {
    if (!code) return;
    try {
      let list = this.recentRooms().filter((r) => r.code !== code);
      list.unshift({ code, mode: mode || 'raid', at: Date.now() });
      list = list.slice(0, 5);
      localStorage.setItem('np_recent_rooms', JSON.stringify(list));
    } catch (e) { /* storage full */ }
  }

  // ---- manual (serverless) connection: host ----
  hostCoopManual(mode = 'raid') {
    this.audio.ensure();
    if (this.net) this.net.destroy();
    this.net = new Net();
    this.wireNetCommon();
    this.coopMode = mode;
    this.state = 'coopLobby';
    const cu = this.meta.data.custom || { color: 0, shape: 0 };
    this.coopRoster = [{
      name: this.displayName(),
      title: this.displayTitle(),
      color: this.currentColorHex(),
      shape: this.currentShapeId(),
      bonuses: this.meta.bonuses(),
      core: this.meta.data.core,
      conn: null,
    }];
    this._offerCode = '';
    this.net.onError = () => this.ui.showManualConnect('host', { mode, offerCode: this._offerCode, error: t('coop.error') });
    this.net.onPeerJoin = () => {};
    this.net.onPeerLeave = (conn) => {
      const i = this.coopRoster.findIndex((r) => r.conn === conn);
      if (i > 0) { this.coopRoster.splice(i, 1); if (this.state === 'coopLobby') this.refreshLobby(); }
    };
    this.net.onMessage = (msg, conn) => this.hostHandleMessage(msg, conn);
    this.net.hostManual((offerCode) => {
      this._offerCode = offerCode;
      if (this.state === 'coopLobby' && this.coopRoster.length < 2) this.ui.showManualConnect('host', { mode, offerCode });
    });
  }

  submitManualAnswer(answerCode) {
    if (!this.net || !answerCode) return;
    this.net.finishManual(answerCode, () => { /* guest 'hello' drives the lobby */ });
    this.ui.showManualConnect('host', { mode: this.coopMode, offerCode: this._offerCode, waiting: true });
  }

  // ---- manual connection: guest ----
  joinCoopManual() {
    this.state = 'coopLobby';
    this.ui.showManualConnect('guest', {});
  }

  submitManualOffer(offerCode) {
    if (!offerCode) return;
    this.audio.ensure();
    if (this.net) this.net.destroy();
    this.net = new Net();
    this.wireNetCommon();
    this.net.onError = () => this.ui.showManualConnect('guest', { error: t('coop.error') });
    this.net.onPeerLeave = () => this.leaveCoop(t('coop.host_left'));
    this.net.onMessage = (msg) => this.guestHandleMessage(msg);
    this.net.acceptManual(offerCode,
      (answerCode) => this.ui.showManualConnect('guest', { answerCode }),
      () => {
        const cu = this.meta.data.custom || { color: 0, shape: 0 };
        this.net.send({
          t: 'hello', v: PROTO_VER, name: this.accounts.current() || null,
          color: this.currentColorHex(), shape: this.currentShapeId(),
          bonuses: this.meta.bonuses(), core: this.meta.data.core,
        });
      });
  }

  refreshLobby() {
    this.ui.showLobby({ code: this.coopCode, roster: this.coopRoster, isHost: true, youIndex: 0, mode: this.coopMode });
    this.net.broadcast({ t: 'lobby', mode: this.coopMode, roster: this.coopRoster.map((r) => ({ name: r.name, title: r.title || '', color: r.color, shape: r.shape })) });
  }

  hostHandleMessage(msg, conn) {
    if (msg.t === 'hello' && this.state === 'coopLobby') {
      // build mismatch = silent incompatibility. Tell the guest exactly what to do.
      if (msg.v !== PROTO_VER) { this.net.send({ t: 'ver', need: PROTO_VER, got: msg.v || 0 }, conn); return; }
      // duplicate hello (guest retrying) → just re-send the lobby, don't add again
      if (this.coopRoster.some((r) => r.conn === conn)) { this.refreshLobby(); return; }
      const cap = this.coopMode === 'pvp' ? 2 : 4;
      if (this.coopRoster.length >= cap) return;
      this.coopRoster.push({
        name: (msg.name && /^[\w가-힣 ]{1,16}$/.test(msg.name) ? msg.name : 'P' + (this.coopRoster.length + 1)),
        title: (typeof msg.title === 'string' ? msg.title.slice(0, 20) : ''),
        color: msg.color || '#4aff8f',
        shape: msg.shape || 'vector',
        bonuses: msg.bonuses || this.meta.bonuses(),
        core: msg.core || 'standard',
        conn,
      });
      this.refreshLobby();
      this.audio.sfx('unlock');
      // quick match / friend invite → auto-start the moment the other player arrives
      if (this._quickMatchAuto && this.coopRoster.length >= 2) {
        setTimeout(() => {
          if (this.state === 'coopLobby' && this.coopRoster.length >= 2 && this._quickMatchAuto) {
            this._quickMatchAuto = false;
            if (this.coopMode === 'pvp') this.startPvpDuel(); else this.startCoopRaid();
          }
        }, 1000);
      }
    } else if (msg.t === 'loadout') {
      const r = this.coopRoster && this.coopRoster.find((x) => x.conn === conn);
      if (r) r.loadout = msg.loadout;
    } else if (msg.t === 'ping') {
      this.net.send({ t: 'pong' }, conn); // latency probe — echo straight back
    } else if (msg.t === 'i' && this.state === 'pvp' && this.pvp) {
      this.pvp.onRemoteInput(msg);
    } else if (msg.t === 'i' && this.world && this.world.isCoop) {
      const entry = this.world.entries.find((e) => e.conn === conn);
      if (entry) entry.input.set(msg);
      if (this.world.onGuestAck) this.world.onGuestAck(msg.q);
    } else if (msg.t === 'pick' && this.world && this.world.isCoop) {
      const entry = this.world.entries.find((e) => e.conn === conn);
      if (entry) this.world.applyPick(entry, msg.id);
    }
  }

  // ---------- 1v1 duel ----------
  startPvpDuel() {
    if (!this.coopRoster || this.coopRoster.length !== 2) return;
    this._stopAdvertise();
    const roster = this.coopRoster.map((r) => ({ name: r.name, title: r.title || '', color: r.color, shape: r.shape }));
    const loadouts = [this.myLoadout(), Object.assign({}, DEFAULT_LOADOUT, this.coopRoster[1].loadout || {})];
    this.net.send({ t: 'start', mode: 'pvp', roster, you: 1, loadouts }, this.coopRoster[1].conn);
    this.effects.clear();
    this.pvp = new PvpWorld(this, this.net, loadouts, roster);
    this.startTelemetry();
    this.state = 'pvp';
    this.ui.clear();
    this.ui.showHUD(false);
    this.audio.startMusic(2, 0.7);
    this.audio.setRoot(2);
  }

  pvpOver(won) {
    if (this.state === 'coopOver') return;
    const rewards = pvpRewards(won);
    this.meta.addRubies(rewards.rubies);
    this.meta.data.credits += rewards.credits;
    this.meta.save();
    this.accounts.snapshot(this.meta.data.stats);
    this.state = 'coopOver';
    this.pvp = null;
    this.guest = null;
    this.ui.showHUD(false);
    this.audio.sfx(won ? 'victory' : 'defeat');
    this.ui.showCoopResult(won, rewards, null, () => this.leaveCoop(), true);
  }

  startCoopRaid() {
    if (!this.coopRoster || this.coopRoster.length < 2) return;
    this._stopAdvertise();
    const entries = this.coopRoster.map((r, i) => {
      const player = new Player(r.core, r.bonuses);
      player.color = r.color;
      player.shape = r.shape;
      return {
        player,
        input: i === 0 ? this.input : new RemoteInput(),
        conn: r.conn,
        remote: i !== 0,
        name: r.name,
        title: r.title || '',
        colorHex: r.color,
      };
    });
    // per-guest start message with their own index — sent a few times to survive packet loss
    const roster = this.coopRoster.map((r) => ({ name: r.name, title: r.title || '', color: r.color, shape: r.shape }));
    const sendStarts = () => this.coopRoster.forEach((r, i) => { if (r.conn) this.net.send({ t: 'start', roster, you: i }, r.conn); });
    sendStarts();
    let reps = 0;
    const rt = setInterval(() => { if (++reps >= 4 || !this.net) { clearInterval(rt); return; } sendStarts(); }, 400);
    this.player = entries[0].player;
    this.effects.clear();
    this.world = new CoopWorld(this, entries, this.net);
    this.startTelemetry();
    this.state = 'coop';
    this.ui.clear();
    this.ui.showHUD(true);
    this.ui.setHint(t('hud.hint_move'));
    this.ui.buildPips(this.player.maxDashCharges);
    this.audio.startMusic(4, 0.6);
    this.audio.setRoot(4);
  }

  joinCoop(code) {
    if (!code || code.trim().length < 4) return;
    this.audio.ensure();
    if (this.net) this.net.destroy();
    this.net = new Net();
    if (!this.net.mqttAvailable()) { this.ui.showCoopMenu(t('coop.error')); return; }
    this.wireNetCommon();
    this.state = 'coopLobby';
    this.ui.showLobby({ code: null, roster: [], isHost: false, joining: true });
    this.net.onError = (e) => this.ui.showCoopMenu(t(e === 'signal' ? 'coop.error_signal' : e === 'timeout' ? 'coop.error_timeout' : 'coop.error'), this.netDiag);
    this.net.onPeerLeave = () => this.leaveCoop(t('coop.host_left'));
    this.net.onMessage = (msg) => this.guestHandleMessage(msg);
    const sendHello = () => {
      const cu = this.meta.data.custom || { color: 0, shape: 0 };
      this.net.send({
        t: 'hello', v: PROTO_VER,
        name: this.displayName(), title: this.displayTitle(),
        color: this.currentColorHex(),
        shape: this.currentShapeId(),
        bonuses: this.meta.bonuses(),
        core: this.meta.data.core,
      });
    };
    this.net.joinAuto(code, () => {
      sendHello();
      // keep announcing until the host acknowledges — survives dropped packets / late host subscribe
      this.clearHelloRetry();
      this.helloRetry = setInterval(() => {
        if (this.state !== 'coopLobby') { this.clearHelloRetry(); return; }
        sendHello();
      }, 1500);
    });
  }

  clearHelloRetry() { if (this.helloRetry) { clearInterval(this.helloRetry); this.helloRetry = null; } }

  guestHandleMessage(msg) {
    if (msg.t === 'ver') {
      this.leaveCoop(t('coop.ver_mismatch'));
      return;
    }
    if (msg.t === 'pong') {
      if (this.guest && this.guest.onPong) this.guest.onPong();
      return;
    }
    if (msg.t === 'lobby' && this.state === 'coopLobby') {
      const you = msg.roster.length - 1; // best effort: we are the newest? host sends explicit index at start
      this.coopMode = msg.mode || 'raid';
      this.ui.showLobby({ code: null, roster: msg.roster, isHost: false, youIndex: you, mode: this.coopMode });
      // make sure the host has our current loadout for duels
      if (this.coopMode === 'pvp') this.net.send({ t: 'loadout', loadout: this.myLoadout() });
    } else if (msg.t === 'start') {
      this.clearHelloRetry();
      if (this.state === 'coopGuest' && this.guest) return; // duplicate start (host re-sent) — ignore
      this.guest = msg.mode === 'pvp'
        ? new PvpGuestView(this, this.net, msg.roster, msg.loadouts || [])
        : new GuestClient(this, this.net, msg.you, msg.roster);
      // guest renderer honors the player's quality setting (and the render governor)
      if (this.guest.effects) {
        this.guest.effects.quality = this._degraded ? 0.45 : (this.meta.data.settings.quality === 'high' ? 1 : 0.45);
        this.guest.effects.shakeEnabled = this.meta.data.settings.shake;
      }
      this.startTelemetry();
      this.state = 'coopGuest';
      this.ui.clear();
      this.ui.showHUD(false);
      this.audio.startMusic(msg.mode === 'pvp' ? 2 : 4, 0.65);
      this.audio.setRoot(msg.mode === 'pvp' ? 2 : 4);
    } else if (msg.t === 's' && this.guest) {
      this.guest.onSnapshot(msg);
    } else if (msg.t === 'offer' && this.guest) {
      const cards = msg.cards.map((id) => UPGRADES.find((u) => u.id === id)).filter(Boolean);
      this.ui.showCoopOffer(cards, (u) => this.net.send({ t: 'pick', id: u.id }));
    } else if (msg.t === 'over') {
      if (msg.pvp) this.pvpOver(msg.v);
      else this.coopOver(msg.v);
    }
  }

  coopOver(victory) {
    const rewards = coopRewards(victory);
    this.meta.addRubies(rewards.rubies);
    this.meta.data.credits += rewards.credits;
    if (victory) this.meta.data.stats.victories += 1;
    // raid trophies drop only from raid victories
    let trophy = null;
    if (victory) {
      trophy = this.meta.grantRaidTrophy();
      if (!trophy) { this.meta.addRubies(5); rewards.rubies += 5; } // full collection → bonus rubies
    }
    this.meta.save();
    this.accounts.snapshot(this.meta.data.stats);
    this.state = 'coopOver';
    this.guest = null;
    this.ui.hideCoopOffer();
    this.ui.showHUD(false);
    this.audio.sfx(victory ? 'victory' : 'defeat');
    this.audio.setIntensity(victory ? 0.6 : 0.2);
    this.ui.showCoopResult(victory, rewards, trophy, () => this.leaveCoop());
  }

  leaveCoop(reason) {
    this.clearHelloRetry();
    this._matchStop();
    this._quickMatchAuto = false;
    this._onCoopCode = null;
    this._stopAdvertise();
    this.stopRoomBrowse();
    if (this.net) { this.net.destroy(); this.net = null; }
    this.guest = null;
    this.pvp = null;
    this.coopRoster = null;
    this.ui.hideCoopOffer();
    this.toMenu();
    if (reason) this.ui.showCoopMenu(reason);
  }

  abortCoop() {
    // host bails: end the raid for everyone
    if (this.net && this.net.isHost) this.net.broadcast({ t: 'over', v: false });
    this.leaveCoop();
  }

  // ---------- minigames (bonus stages) ----------
  minigameReward() {
    return 3 + (this.meta.bonuses().minigameRubyBonus || 0);
  }

  startMinigame(returnTo) {
    this.minigameReturn = returnTo; // 'path' | 'sector'
    const def = pickMinigame(this.meta);
    this.state = 'minigame';
    this.ui.clear();
    this.audio.setIntensity(0.35);
    this.minigame = new MinigameHost(this, def, (won) => this.endMinigame(won, def));
  }

  endMinigame(won, def) {
    this.minigame = null;
    if (!this.meta.data.playedMinigames.includes(def.id)) this.meta.data.playedMinigames.push(def.id);
    if (won) {
      let r = this.minigameReward();
      // Node Whisperer — minigame rewards boosted
      r = Math.round(r * (1 + (this.meta.bonuses().miniBonus0 || 0)));
      this.meta.addRubies(r);
      this.rubiesThisRun += r;
      this.meta.data.stats.minigameWins += 1;
      this.quests.addProgress('minigame', 1);
      if (this.world) this.world.creditsEarned += 30;
      this.announce(`+${r} ◆  +30 ⬡`, '#ff5e8a');
    } else {
      // consolation: still 1 ruby + some coins
      this.meta.addRubies(1);
      this.rubiesThisRun += 1;
      if (this.world) this.world.creditsEarned += 10;
      this.announce('+1 ◆  +10 ⬡', '#6d8aa5');
    }
    this.meta.save();
    if (this.minigameReturn === 'sector') {
      // after a sector boss: story briefing for the next sector, then its path choice
      this.state = 'sectorintro';
      this.playStoryFor(this.world.sector, () => this.ui.showSectorIntro(this.world.sectorDef, () => {
        this.state = 'path';
        this.ui.showPath(this.world.pathOptions());
      }));
    } else {
      this.showPathScreen();
    }
  }

  worldSectorName() {
    const { L } = { L: (o) => o[this.meta.data.settings.lang] || o.en };
    return L(this.world.sectorDef.name);
  }

  // 📸 screenshot — saves the current frame as PNG
  takeScreenshot() {
    try {
      const a = document.createElement('a');
      a.download = `neon-protocol-${Date.now()}.png`;
      a.href = this.canvas.toDataURL('image/png');
      a.click();
      this.announce('📸 ' + this.t('shot.saved'), '#c0f0ff');
      this.audio.sfx('uiClick');
    } catch (e) { /* canvas tainted or blocked */ }
  }

  togglePause() {
    if (this.state === 'run') {
      this.state = 'pause';
      this.audio.setIntensity(0.15);
      this.ui.showPause();
    } else if (this.state === 'pause') {
      this.state = 'run';
      this.audio.setIntensity(0.5);
      this.ui.clear();
    }
  }

  abortRun() {
    // bank credits even when aborting
    this.finalizeRun(false, true);
    this.toMenu();
  }

  announce(text, color) {
    if (this.state === 'coopLobby') return; // suppress construction noise
    this.ui.announce(text, color);
  }
  flashDamage() { this.ui.flashDamage(); }
  // freeze the world for a beat so a big kill physically "lands" (max wins, no stacking runaway)
  hitStop(sec) { this._hitStopT = Math.max(this._hitStopT || 0, sec); }

  // ---------- world callbacks ----------
  onLevelUp() {
    this.levelUpQueue += 1;
    this.audio.sfx('levelup');
    this.effects.shockwave(this.player.x, this.player.y, '#ff2fd6', 90, 4);
    // Don't freeze the world instantly — that "eats" the level-up nova / damage abilities
    // before they visibly resolve. Keep playing for a short beat, THEN open the cards.
    if (this.state === 'run') { this._pendingLevelUp = true; this._levelUpDelay = 0.5; }
  }

  openLevelUp() {
    if (this.levelUpQueue <= 0) return;
    this.state = 'levelup';
    this.currentChoices = rollUpgrades(this.player, 3);
    this.ui.showLevelUp(this.currentChoices, this.rerollsLeft);
  }

  pickUpgrade(u) {
    u.apply(this.player);
    this.player.upgradeCounts[u.id] = (this.player.upgradeCounts[u.id] || 0) + 1;
    this.audio.sfx('purchase');
    this.levelUpQueue -= 1;
    if (this.levelUpQueue > 0) { this.openLevelUp(); return; }
    // a node-clear / boss-clear flow may have arrived while the card screen was open —
    // run it now instead of letting it clobber the cards (fixes "cards vanish on boss spawn")
    if (this.pendingFlow) {
      const f = this.pendingFlow;
      this.pendingFlow = null;
      f();
      return;
    }
    this.state = 'run';
    this.ui.clear();
  }

  // run `flow` now, or defer it if the player is busy picking cards
  runOrDefer(flow) {
    if (this.state === 'levelup' || this.state === 'epic') this.pendingFlow = flow;
    else flow();
  }

  rerollUpgrades() {
    if (this.rerollsLeft <= 0) return;
    this.rerollsLeft -= 1;
    this.currentChoices = rollUpgrades(this.player, 3);
    this.ui.showLevelUp(this.currentChoices, this.rerollsLeft);
  }

  onNodeCleared() {
    // brief delay so the clear moment breathes, then reward/path
    setTimeout(() => {
      if (!this.world || this.state === 'over') return;
      this.runOrDefer(() => {
        if (!this.world || this.state === 'over') return;
        if (this.world.pendingReward === 'epic') {
          this.world.pendingReward = null;
          const epic = rollEpic(this.player);
          if (epic) {
            this.state = 'epic';
            this.ui.showEpicReward(epic);
            return;
          }
        }
        this.showPathScreen();
      });
    }, 900);
  }

  takeEpicReward(u) {
    u.apply(this.player);
    this.player.upgradeCounts[u.id] = (this.player.upgradeCounts[u.id] || 0) + 1;
    this.audio.sfx('unlock');
    this.showPathScreen();
  }

  // ---- '?' EVENT NODE — a stranger in the dark offers you a choice ----
  startEventNode() {
    const EVENTS = [
      { id: 'gamble', icon: '🎲', name: this.t('ev.gamble'), desc: this.t('ev.gamble_d'),
        choices: [
          { label: this.t('ev.gamble_yes'), run: () => {
            const win = Math.random() < 0.5;
            const c = this.world.creditsEarned;
            if (win) { this.world.creditsEarned = Math.round(c * 2); this.announce('🎲 ×2! +⬡' + Math.round(c), '#4aff8f'); }
            else { this.world.creditsEarned = Math.round(c / 2); this.announce('🎲 ' + this.t('ev.lost'), '#ff5e8a'); }
          } },
          { label: this.t('ev.walk_away'), run: () => {} },
        ] },
      { id: 'blood', icon: '🩸', name: this.t('ev.blood'), desc: this.t('ev.blood_d'),
        choices: [
          { label: this.t('ev.blood_yes'), run: () => {
            this.player.hp = Math.max(1, this.player.hp - 30);
            this.world.creditsEarned += 220;
            this.announce('🩸 -30 HP · +⬡220', '#ff5e8a');
          } },
          { label: this.t('ev.walk_away'), run: () => {} },
        ] },
      { id: 'box', icon: '📦', name: this.t('ev.box'), desc: this.t('ev.box_d'),
        choices: [
          { label: this.t('ev.box_yes'), run: () => {
            if (Math.random() < 0.6) { this.state = 'epic'; this.ui.showEpicReward(rollEpic(this.player)); return 'handled'; }
            this.player.takeDamage(18, this.world, 'trap');
            this.announce('💥 ' + this.t('ev.trap'), '#ff3b5c');
          } },
          { label: this.t('ev.walk_away'), run: () => {} },
        ] },
      { id: 'dealer', icon: '🕶', name: this.t('ev.dealer'), desc: this.t('ev.dealer_d'),
        choices: [
          { label: this.t('ev.dealer_yes'), run: () => {
            if (this.meta.data.rubies < 1) { this.announce(this.t('ev.no_ruby'), '#ff5e8a'); return; }
            this.meta.addRubies(-1);
            this.world.creditsEarned += 320;
            this.announce('🕶 -◆1 · +⬡320', '#c084fc');
          } },
          { label: this.t('ev.walk_away'), run: () => {} },
        ] },
    ];
    const ev = EVENTS[Math.floor(Math.random() * EVENTS.length)];
    this.state = 'event';
    this.ui.showEventChoice(ev, (choice) => {
      const r = choice.run();
      this.meta.save();
      if (r !== 'handled') this.showPathScreen();
    });
  }

  showPathScreen() {
    if (!this.world) return;
    this.world.nodeIndex += 1;
    this.state = 'path';
    this.ui.showPath(this.world.pathOptions());
  }

  choosePath(type) {
    if (type === 'event') { this.startEventNode(); return; }
    if (type === 'bonus') {
      this.ui.clear();
      this.startMinigame('path');
      return;
    }
    this.state = 'run';
    this.ui.clear();
    this.world.advanceToNode(type);
  }

  onBossSpawn(boss) {
    // boss fight = musical climax: slam the sequencer to full tension + a warning sting
    this.audio.setIntensity(0.95);
    this.audio.sfx('bossWarn');
  }

  onBossDefeated() {
    this.announce(t('announce.sector_clear'), '#4aff8f');
    this.audio.sfx('victory');
    this.audio.setIntensity(0.45); // release the musical tension after the kill
    this._slowMoT = 0.9; // savor the moment — brief cinematic slow-motion
    const isFinal = this.world.sector >= SECTORS.length && !this.world.endless;
    setTimeout(() => {
      if (!this.world || this.state === 'over') return;
      this.runOrDefer(() => {
        if (!this.world || this.state === 'over') return;
        if (this.world.bossRush) {
          // chain: next sector, next boss, tiny breather, no shops, no paths
          this.world.endless = true; // rush never "wins" — it only ends when you fall
          this.world.nextSector();
          this.world.nodeIndex = 99;
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + Math.round(this.player.maxHp * 0.25));
          this.player.shield = this.player.maxShield;
          this.announce(`☠ ${this.worldSectorName()}`, '#ff3b5c');
          this.world.startNode('boss');
        } else if (isFinal && !this.world.endless) {
          this.gameOver(true);
        } else {
          // advance, play a cinematic "dive into the next sector", THEN the reward stage
          this.world.nextSector();
          this.world.nodeIndex = 0;
          this.playSectorTransition(() => {
            this.announce(this.worldSectorName(), this.world.palette.accent);
            document.title = 'NEON PROTOCOL — ' + this.worldSectorName();
            this.startMinigame('sector');
          });
        }
      });
    }, 1600);
  }

  // full-screen cinematic warp between sectors (after a boss falls)
  playSectorTransition(onDone) {
    if (!this.world) { onDone && onDone(); return; }
    this.state = 'sectorcine';
    this.ui.clear();
    this.ui.showHUD(false);
    this.audio.setIntensity(0.3);
    this.sectorCine = new SectorTransition(this, () => {
      this.sectorCine = null;
      onDone && onDone();
    });
  }

  onPlayerDeath() {
    this.audio.sfx('defeat');
    this.effects.shake(20);
    this.effects.burst(this.player.x, this.player.y, '#00f0ff', 60, 500, { size: 8 });
    this.effects.shockwave(this.player.x, this.player.y, '#00f0ff', 300, 10);
    setTimeout(() => this.gameOver(false), 1400);
  }

  finalizeRun(victory, silent = false) {
    if (!this.world) return null;
    const w = this.world, p = this.player, s = this.meta.data.stats;
    // reward multiplier: mutator coin bonus × ascension × prestige
    const rmul = (this.runMods ? this.runMods.coinMul * this.runMods.rewardMul : 1) * prestigeMult(this.meta.data.prestige || 0);
    const credits = Math.round(w.creditsEarned * rmul);
    this.meta.data.credits += credits;
    s.kills += p.stats.kills;
    s.dashes += p.stats.dashes;
    s.dashKills = (s.dashKills || 0) + (p.stats.dashKills || 0);
    const newBest = w.sector > s.bestSector;
    if (newBest) s.bestSector = w.sector;
    if (w.wavesCleared > s.bestWaves) s.bestWaves = w.wavesCleared;
    if (p.stats.kills > s.bestKillsRun) s.bestKillsRun = p.stats.kills;
    if (victory) s.victories += 1;
    // Vault Interest — bank a % of run coins as bonus
    const interest = (this.meta.bonuses().interest0 || 0);
    if (interest > 0 && credits > 0) {
      const bonus = Math.round(credits * interest);
      this.meta.data.credits += bonus;
    }
    // account XP — every run levels the pilot, levels shower rewards
    const accXp = Math.round(credits / 4) + p.stats.kills + w.sector * 15 + (victory ? 150 : 0);
    const ups = this.meta.addAccountXp(accXp);
    for (const up of ups) {
      this.announce(`⬆ ${this.t('acc.levelup')} ${up.lv} — ⬡${up.credits}${up.rubies ? ' ◆' + up.rubies : ''}`, '#4aff8f');
      this.audio.sfx('unlock');
    }
    // quest progress — dailies read these events; achievements read the stats above
    this.quests.addProgress('kills', p.stats.kills);
    this.quests.addProgress('dashes', p.stats.dashes);
    this.quests.addProgress('credits', credits);
    this.quests.addProgress('sector', w.sector);
    this.quests.addProgress('runs', 1);
    this.quests.addProgress('boss', p.stats.bossKills || 0);
    this.quests.addProgress('victory', victory ? 1 : 0);
    this.quests.addProgress('elite', p.stats.eliteKills || 0);
    this.quests.addProgress('dashkill', p.stats.dashKills || 0);
    // ---- combat grade (전투 등급) — a letter rank from how the run went ----
    const run = { sector: w.sector, kills: p.stats.kills, bossKills: p.stats.bossKills || 0, dashKills: p.stats.dashKills || 0, time: w.runTime, noHit: (p.stats.dmgTaken || 0) === 0, victory };
    const grade = gradeRun(run);
    const gradeRubies = Math.max(0, Math.round((grade.mult - 1) * 6));
    if (gradeRubies) { this.meta.addRubies(gradeRubies); this.rubiesThisRun += gradeRubies; }
    if (grade.score > (s.bestGradeScore || 0)) { s.bestGrade = grade.grade; s.bestGradeScore = grade.score; }
    // ---- contract (계약) ----
    let contract = null;
    const rc = this.runMods && this.runMods.contract;
    if (rc) {
      const ok = contractMet(rc, run);
      if (ok) { this.meta.data.credits += rc.credits; this.meta.addRubies(rc.rubies); this.rubiesThisRun += rc.rubies;
        if (!this.meta.data.contractsDone) this.meta.data.contractsDone = {}; this.meta.data.contractsDone[rc.id] = true; }
      contract = { id: rc.id, ok, rubies: rc.rubies, credits: rc.credits };
    }
    // ---- mode bests + leaderboards ----
    if (this.runMods) {
      if (this.runMods.daily) { if (grade.score > (s.dailyBest || 0)) s.dailyBest = grade.score; this._publishBoard('daily', grade.score); }
      if (this.runMods.hardcore) { if (w.sector > (s.hardcoreBest || 0)) s.hardcoreBest = w.sector; this._publishBoard('hardcore', w.sector); }
      if (this.runMods.abyss) { if (w.sector > (s.abyssBest || 0)) s.abyssBest = w.sector; this._publishBoard('abyss', w.sector); }
      if (this._campaign && victory && this.runMods.tier > (this.meta.data.ascBest || 0)) this.meta.data.ascBest = this.runMods.tier;
    }
    const unlocks = this.meta.checkUnlocks();
    this.meta.save();
    this.accounts.snapshot(this.meta.data.stats);
    if (unlocks.length && !silent) this.audio.sfx('unlock');
    return {
      sector: w.sector, waves: w.wavesCleared, kills: p.stats.kills,
      dashes: p.stats.dashes, level: p.level, time: w.runTime,
      credits, rubies: this.rubiesThisRun, newBest, unlocks,
      grade, contract, mods: this.runMods,
    };
  }

  _publishBoard(kind, score) {
    const id = this.accounts.current(); if (!id) return;
    try { LiveSync.publish(kind, id, { id, title: (this.displayTitle && this.displayTitle()) || '', score, ts: Date.now() }); } catch (e) {}
  }

  gameOver(victory) {
    if (this.state === 'over') return;
    const data = this.finalizeRun(victory);
    this.state = 'over';
    this.audio.setIntensity(victory ? 0.6 : 0.2);
    if (victory) this.audio.sfx('victory');
    this.ui.showHUD(false);
    // campaign victory → play the branching ending before the results screen
    if (victory && this._campaign && data && data.sector >= SECTORS.length) {
      this.playEnding(() => this.ui.showResults(victory, data));
    } else {
      this.ui.showResults(victory, data);
    }
  }

  // ---------- main loop ----------
  frame(ts) {
    try {
      this._frameBody(ts);
    } catch (e) {
      // A single bad frame must NEVER kill the render loop (a dead loop = permanent
      // black screen + no input). Log it, surface it once, and keep running.
      console.error('[frame]', e);
      if (!this._frameErrShown) {
        this._frameErrShown = true;
        try { this.announce('⚠ ' + (e && e.message ? e.message : 'render error'), '#ff3b5c'); } catch (e2) { /* ignore */ }
      }
    }
    requestAnimationFrame((t2) => this.frame(t2));
  }

  _frameBody(ts) {
    const dt = clamp((ts - this.lastTime) / 1000, 0, 0.05);
    this.lastTime = ts;
    const ctx = this.ctx;

    // ---- RENDER GOVERNOR (guest-side frame lag) ----
    // A slower guest device (phone/laptop) can't hold 60fps at full res + effects, and
    // that read as "the guest lags". Watch the real frame time; if we sit above ~28ms
    // during multiplayer, permanently step down resolution + particle quality.
    this._ftEma = this._ftEma === undefined ? dt : this._ftEma * 0.95 + dt * 0.05;
    if (['coopGuest', 'coop', 'pvp'].includes(this.state)) {
      if (this._ftEma > 0.028) this._slowFrames = (this._slowFrames || 0) + dt;
      else this._slowFrames = Math.max(0, (this._slowFrames || 0) - dt * 0.5);
      if (this._slowFrames > 1.5 && !this._degraded) {
        this._degraded = true;
        this.effects.quality = 0.45;
        if (this.guest && this.guest.effects) this.guest.effects.quality = 0.45;
        if (this.dpr > 1) { this.dpr = 1; this.canvas.width = this.vw; this.canvas.height = this.vh; }
        this._slowFrames = 0;
      } else if (this._slowFrames > 1.5 && this._degraded && !this._degraded2) {
        this._degraded2 = true; // second step: drop internal resolution below 1:1
        this.dpr = 0.75;
        this.canvas.width = Math.round(this.vw * 0.75);
        this.canvas.height = Math.round(this.vh * 0.75);
      }
    }

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.background.update(dt);

    // touch: aim stick feeds the mouse-aim; QWER buttons only shown in PVP
    this.input.showSkills = (this.state === 'pvp' || this.state === 'coopGuest') && this.coopMode === 'pvp';
    const playing = ['run', 'coop', 'pvp', 'coopGuest', 'minigame', 'coredef', 'onslaught'].includes(this.state);
    if (playing) this.input.syncTouchAim();
    // hide the chat launcher during touch gameplay (thumb zones); toasts still notify
    if (this._chatPlaying !== playing) { this._chatPlaying = playing; try { this.chat.setGameplay(playing); } catch (e) {} }

    if (this.state === 'story' && this.story) {
      this.story.update(dt, this.input);
      if (this.story && !this.story.done) this.story.draw(ctx, this.vw, this.vh);
    } else if (this.state === 'sectorcine' && this.sectorCine) {
      this.sectorCine.update(dt, this.input);
      if (this.sectorCine) this.sectorCine.draw(ctx, this.vw, this.vh);
    } else if (this.state === 'coredef' && this.coredef) {
      this.coredef.update(dt, this.input, this.vw, this.vh);
      if (this.coredef) this.coredef.draw(ctx, this.vw, this.vh);
      this.effects.drawFlash(ctx, this.vw, this.vh);
    } else if (this.state === 'onslaught' && this.survival) {
      this.survival.update(dt, this.input, this.vw, this.vh);
      if (this.survival) this.survival.draw(ctx, this.vw, this.vh);
      this.effects.drawFlash(ctx, this.vw, this.vh);
    } else if (this.state === 'coopGuest' && this.guest) {
      this.guest.update(dt, this.input, this.vw, this.vh);
      if (this.guest) this.guest.draw(ctx, this.vw, this.vh);
      this.effects.drawFlash(ctx, this.vw, this.vh);
    } else if (this.state === 'pvp' && this.pvp) {
      this.pvp.update(dt, this.input, this.vw, this.vh);
      if (this.pvp) {
        this.background.draw(ctx, this.vw, this.vh, this.pvp.camX, this.pvp.camY, PVP_PALETTE);
        this.pvp.draw(ctx, this.vw, this.vh);
        this.effects.drawFlash(ctx, this.vw, this.vh);
      }
    } else if (this.world) {
      if (this.state === 'run' || this.state === 'coop') {
        // HIT-STOP: a big kill freezes the world for a few frames — the hit "lands"
        if (this._hitStopT > 0) {
          this._hitStopT -= dt;
          this.effects.update(dt * 0.2); // sparks crawl in slow-motion during the freeze
        } else {
          // SLOW-MO: after a boss falls, the world runs at 35% for a beat (cinematic exhale)
          let wdt = dt;
          if (this._slowMoT > 0) { this._slowMoT -= dt; wdt = dt * 0.35; }
          this.world.update(wdt, this.input, this.vw, this.vh);
        }
        if (this.ui.hud.classList.contains('hidden')) this.ui.showHUD(true); // guarantee HUD during live play (fixes it vanishing after a sector transition)
        this.ui.updateHUD(this.world);
        // deferred level-up: let the world (and the level-up nova) keep running a beat,
        // then open the card screen so the damage ability isn't swallowed on the freeze
        if (this._pendingLevelUp && this.state === 'run') {
          this._levelUpDelay -= dt;
          if (this._levelUpDelay <= 0) { this._pendingLevelUp = false; this.openLevelUp(); }
        }
      } else if (['pause', 'levelup', 'epic', 'path', 'minigame', 'sectorintro', 'coopOver', 'over'].includes(this.state)) {
        // frozen world; still tick ambient effects lightly
        this.effects.update(dt * 0.3);
      }
      this.background.draw(ctx, this.vw, this.vh, this.world.camX, this.world.camY, this.world.palette);
      this.world.draw(ctx, this.vw, this.vh);
      if (this.state === 'minigame' && this.minigame) {
        this.minigame.update(dt, this.input, this.vw, this.vh);
        if (this.minigame) this.minigame.draw(ctx, this.vw, this.vh);
      }
      this.effects.drawFlash(ctx, this.vw, this.vh);
      // DANGER STATE — below 32% HP the screen edges pulse red with a heartbeat
      if ((this.state === 'run' || this.state === 'coop') && this.player && this.player.hp > 0
          && this.player.hp / this.player.maxHp < 0.32) {
        this._hbT = (this._hbT || 0) + dt;
        const beat = this._hbT % 1.1; // ~55bpm double-thump
        const pulse = beat < 0.14 ? 1 - beat / 0.14 : beat < 0.34 && beat > 0.2 ? 1 - (beat - 0.2) / 0.14 : 0;
        const base = 0.16 + pulse * 0.16;
        const vg = ctx.createRadialGradient(this.vw / 2, this.vh / 2, Math.min(this.vw, this.vh) * 0.32, this.vw / 2, this.vh / 2, Math.max(this.vw, this.vh) * 0.62);
        vg.addColorStop(0, 'rgba(255,30,60,0)'); vg.addColorStop(1, `rgba(255,30,60,${base.toFixed(3)})`);
        ctx.fillStyle = vg; ctx.fillRect(0, 0, this.vw, this.vh);
        if (beat < dt || (beat > 0.2 && beat < 0.2 + dt)) { // lub-dub at each pulse edge
          try { this.audio.tone({ freq: 62, endFreq: 34, type: 'sine', dur: 0.12, vol: 0.22 }); } catch (e) {}
        }
      } else this._hbT = 0;
    } else {
      // menu/title ambient background
      this.effects.update(dt);
      this.background.draw(ctx, this.vw, this.vh, ts * 0.02, ts * 0.012, MENU_PALETTE);
      this.effects.draw(ctx, 0, 0);
      // menu music breathes gently instead of sitting on one static level
      if (this.state === 'menu' && this.audio.musicOn) this.audio.setIntensity(0.3 + Math.sin(ts * 0.0001) * 0.07);
    }

    // on-screen touch controls over live gameplay
    if (playing) this.input.drawOverlay(ctx, this.vw, this.vh);

    this.input.endFrame();
  }
}

window.game = new Game();
