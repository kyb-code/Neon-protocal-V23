// ui.js — DOM screens: title, menu, meta, cores, codex, settings, pause, levelup, path, results + HUD
import { t, L, setLang, getLang } from './i18n.js';
import { META_UPGRADES, DASH_CORES, SPECIAL_ITEMS, SHIP_COLORS, SHIP_SHAPES, KILL_FX, DASH_FX, PILOTS } from './meta.js';
import { Player } from './player.js';
import { ENEMY_TYPES } from './enemies.js';
import { BOSSES } from './bosses.js';
import { UPGRADES, CATEGORIES } from './upgrades.js';
import { SKILLS, SLOT_OPTIONS } from './pvp.js';
import { SKILL_NODES, SKILL_BRANCHES, nodeState } from './skilltree.js';
import { formatTime } from './utils.js';
import { SECTORS, SECTOR_STORIES } from './world.js';
import { LiveSync } from './telemetry.js';
import { PETS, rollCapsule, drawPet, HARD_PITY, petShardCost } from './pets.js';
import { LOGIN_REWARDS } from './quests.js';
import { MUTATORS, CONTRACTS, ASCENSION_MAX, prestigeReq, prestigeMult, MUSIC_THEMES, GRADE_COLOR } from './extras.js';
import { PROTO_VER } from './net.js';

const NODE_ICONS = { combat: '▣', elite: '★', cache: '⬡', repair: '✚', boss: '☠', bonus: '◆', event: '❓' };

export class UI {
  constructor(game) {
    this.game = game;
    this.root = document.getElementById('ui-root');
    this.hud = document.getElementById('hud');
    this.currentScreen = null;
    this.announceTimeout = null;
    this.resetArmed = false;
    // every interactive control whispers on hover (audio.sfx('uiHover') self rate-limits)
    document.addEventListener('mouseover', (e) => {
      if (e.target && e.target.closest && e.target.closest('.btn, .cat-tile, .casino-tile, .chip, .toggle-btn, .card'))
        this.game.audio.sfx('uiHover');
    });

    // cached HUD elements
    this.el = {
      shield: document.querySelector('#bar-shield .bar-fill'),
      shieldGhost: document.querySelector('#bar-shield .bar-ghost'),
      shieldVal: document.querySelector('#bar-shield .bar-value'),
      hp: document.querySelector('#bar-hp .bar-fill'),
      hpGhost: document.querySelector('#bar-hp .bar-ghost'),
      hpVal: document.querySelector('#bar-hp .bar-value'),
      xp: document.querySelector('#bar-xp .bar-fill'),
      level: document.getElementById('level-num'),
      pips: document.getElementById('dash-pips'),
      sector: document.getElementById('hud-sector'),
      wave: document.getElementById('hud-wave'),
      credits: document.getElementById('hud-credits'),
      bossWrap: document.getElementById('boss-bar-wrap'),
      bossName: document.getElementById('boss-name'),
      bossBar: document.querySelector('#boss-bar .bar-fill'),
      combo: document.getElementById('combo-display'),
      hint: document.getElementById('hud-hint'),
      announce: document.getElementById('announce'),
      damageFlash: document.getElementById('damage-flash'),
    };
  }

  // ---------- helpers ----------
  clear() {
    this.root.innerHTML = '';
    this.currentScreen = null;
    this.resetArmed = false;
  }

  screen(id, inner) {
    this.clear();
    const div = document.createElement('div');
    div.className = 'screen';
    div.id = id;
    div.innerHTML = inner;
    this.root.appendChild(div);
    this.currentScreen = id;
    // hover sfx on buttons/cards
    div.querySelectorAll('.btn, .card, .meta-node, .core-card').forEach((b) => {
      b.addEventListener('mouseenter', () => this.game.audio.sfx('uiHover'));
    });
    return div;
  }

  bind(el, selector, fn) {
    el.querySelectorAll(selector).forEach((node) => {
      node.addEventListener('click', (ev) => { this.game.audio.sfx('uiClick'); fn(node, ev); });
    });
  }

  showHUD(show) { this.hud.classList.toggle('hidden', !show); }

  // ---------- TITLE ----------
  // first-boot language picker — before the title, before anything
  showLangSelect() {
    const s = this.screen('screen-lang', `
      <h1 class="logo" style="font-size:clamp(26px,4.2vw,48px)">NE<span class="flicker">O</span>N<span class="accent">_</span>PROTOCOL</h1>
      <div class="tagline">LANGUAGE · 언어</div>
      <div style="display:flex;gap:18px;justify-content:center;margin-top:10px">
        <div class="cat-tile" data-lang="ko" style="--cat:var(--neon-cyan);min-width:170px">
          <div class="cat-icon">한</div>
          <div class="cat-name">한국어</div>
          <div class="cat-desc">모든 스토리·과제·UI를 한국어로</div>
        </div>
        <div class="cat-tile" data-lang="en" style="--cat:var(--neon-magenta);min-width:170px">
          <div class="cat-icon">A</div>
          <div class="cat-name">ENGLISH</div>
          <div class="cat-desc">Full story, quests and UI in English</div>
        </div>
      </div>
      <div class="hint mono" style="margin-top:26px">${t('lang.pick')}</div>
    `);
    s.querySelectorAll('[data-lang]').forEach((el) => el.addEventListener('click', () => {
      const lg = el.dataset.lang;
      const st = this.game.meta.data.settings;
      st.lang = lg; st.langChosen = true;
      this.game.meta.save();
      setLang(lg);
      this.game.audio.ensure();
      this.game.audio.sfx('uiClick');
      this.showTitle();
    }));
  }

  showTitle() {
    const s = this.screen('screen-title', `
      <h1 class="logo">NE<span class="flicker">O</span>N<span class="accent">_</span>PROT<span class="flicker" style="animation-delay:2.7s">O</span>COL</h1>
      <div class="tagline">${t('tagline')}</div>
      <div class="hint mono" style="animation: pulse 1.6s infinite; letter-spacing:0.35em">${t('menu.press_any')}</div>
      <div class="mono" style="position:fixed;bottom:calc(10px + env(safe-area-inset-bottom));right:14px;font-size:10px;color:#3d5a72">BUILD v${PROTO_VER}</div>
      <style>@keyframes pulse { 0%,100%{opacity:0.4} 50%{opacity:1} }</style>
    `);
    const go = () => {
      window.removeEventListener('keydown', go);
      s.removeEventListener('click', go);
      this.game.audio.ensure();
      this.game.audio.sfx('uiClick');
      this.game.afterTitle();
    };
    window.addEventListener('keydown', go, { once: true });
    s.addEventListener('click', go, { once: true });
  }

  // ---------- MAIN MENU ----------
  // ---------- MAIN MENU — category hub (4 tiles, each opens its own submenu) ----------
  showMenu() {
    const acc = this.game.accounts;
    const user = acc.current();
    const claimable = this.game.quests ? this.game.quests.claimable() : 0;
    const accountLine = user
      ? `<span style="color:${acc.isAdmin() ? 'var(--neon-gold)' : 'var(--neon-cyan)'}">${acc.isAdmin() ? '👑 ' : '▣ '}${user}</span>
         &nbsp;<a href="#" data-acc="logout" class="mono" style="color:var(--text-dim);font-size:11px">[${t('login.logout')}]</a>`
      : `<a href="#" data-acc="login" class="mono" style="color:var(--neon-cyan);font-size:13px;letter-spacing:0.1em">▶ ${t('login.title')}</a>`;
    const ann = acc.announcement && acc.announcement();
    const tiles = [
      { id: 'play', icon: '▶', color: 'var(--neon-cyan)', name: t('cat.play'), desc: t('cat.play_desc') },
      { id: 'hangar', icon: '◈', color: 'var(--neon-magenta)', name: t('cat.hangar'), desc: t('cat.hangar_desc') },
      { id: 'records', icon: '◆', color: 'var(--neon-yellow)', name: t('cat.records'), desc: t('cat.records_desc'), badge: claimable },
      { id: 'system', icon: '⚙', color: 'var(--neon-green)', name: t('cat.system'), desc: t('cat.system_desc') },
    ];
    const s = this.screen('screen-menu', `
      <h1 class="logo" style="font-size:clamp(28px,4.6vw,54px)">NE<span class="flicker">O</span>N<span class="accent">_</span>PROTOCOL</h1>
      <div class="tagline">${t('tagline')}</div>
      ${ann && ann.text ? `<div class="announce-banner">📢 ${ann.text.replace(/</g, '&lt;')}</div>` : ''}
      <div class="mono" style="margin-bottom:20px;font-size:13px">${accountLine}</div>
      <div class="cat-grid">
        ${tiles.map((c, i) => `
          <div class="cat-tile" data-cat="${c.id}" style="--cat:${c.color};animation-delay:${0.05 + i * 0.06}s">
            ${c.badge ? `<span class="cat-badge">${c.badge}</span>` : ''}
            <div class="cat-icon">${c.icon}</div>
            <div class="cat-name">${c.name}</div>
            <div class="cat-desc">${c.desc}</div>
          </div>`).join('')}
      </div>
      ${acc.isAdmin() ? `<button class="btn small" data-cat="admin" style="border-color:rgba(255,215,94,0.55);color:var(--neon-gold);margin-top:20px">👑 ${t('admin.title')}</button>` : ''}
      <div class="hint mono" style="margin-top:${acc.isAdmin() ? '10' : '22'}px">
        ⬡ ${this.game.meta.displayCredits()} &nbsp;|&nbsp; <span style="color:#ff5e8a">◆ ${this.game.meta.displayRubies()}</span>
      </div>
    `);
    s.querySelectorAll('[data-acc]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      this.game.audio.sfx('uiClick');
      if (a.dataset.acc === 'login') this.showLogin();
      else this.game.doLogout();
    }));
    s.querySelectorAll('[data-cat]').forEach((el) => el.addEventListener('click', () => {
      this.game.audio.sfx('uiClick');
      if (el.dataset.cat === 'admin') this.showAdmin();
      else this.showCategory(el.dataset.cat);
    }));
    // once per session: nudge that today's login reward is waiting
    if (!this._loginToast && this.game.quests && this.game.quests.loginClaimable()) {
      this._loginToast = true;
      this.game.announce(t('quest.login_ready'), '#4aff8f');
    }
  }

  // one category = one focused submenu panel — no more everything-in-one-window
  showCategory(cat) {
    const st = this.game.meta.data.stats;
    const claimable = this.game.quests ? this.game.quests.claimable() : 0;
    const CATS = {
      play: { name: t('cat.play'), color: 'var(--neon-cyan)', icon: '▶', items: [
        ['start', '▶ ' + t('menu.start'), ''],
        ['bossrush', '☠ ' + t('mode.bossrush'), 'border-color:rgba(255,59,92,0.5)'],
        ['coredef', '🛡 ' + t('mode.coredef'), 'border-color:rgba(74,255,143,0.5)'],
        ['onslaught', '💀 ' + t('mode.onslaught'), 'border-color:rgba(192,132,252,0.5)'],
        ['casino', '🎲 ' + t('cas.chapter'), 'border-color:rgba(255,215,94,0.6);color:#ffd75e;box-shadow:0 0 12px rgba(255,215,94,0.25)'],
        ['challenges', '⚡ ' + t('ch.title'), 'border-color:rgba(0,240,255,0.5)'],
        ['coop', '⚔ ' + t('menu.coop'), 'border-color:rgba(255,94,138,0.45)'],
        ['pilots', '▲ ' + t('pilot.menu'), ''],
      ] },
      hangar: { name: t('cat.hangar'), color: 'var(--neon-magenta)', icon: '◈', items: [
        ['meta', t('menu.meta'), ''],
        ['skills', t('skill.title'), ''],
        ['cores', t('menu.cores'), ''],
        ['shop', '◆ ' + t('menu.shop'), ''],
        ['customize', t('menu.customize'), ''],
      ] },
      records: { name: t('cat.records'), color: 'var(--neon-yellow)', icon: '◆', items: [
        ['profile', '🪪 ' + t('profile.title'), ''],
        ['quests', '☑ ' + t('quest.title') + (claimable ? ` <span class="cat-badge" style="position:static;display:inline-flex;margin-left:6px">${claimable}</span>` : ''), ''],
        ['ranking', '🏆 ' + t('rank.title'), ''],
        ['stats', '📊 ' + t('stats2.title'), ''],
        ['codex', t('menu.codex'), ''],
        ['archive', t('menu.archive'), ''],
      ] },
      system: { name: t('cat.system'), color: 'var(--neon-green)', icon: '⚙', items: [
        ['story', t('menu.story'), ''],
        ['settings', t('menu.settings'), ''],
      ] },
    };
    const c = CATS[cat];
    if (!c) { this.showMenu(); return; }
    const statLine = cat === 'records'
      ? `<div class="hint mono" style="margin-top:14px">${t('stats.runs')}: ${st.runs} &nbsp;|&nbsp; ${t('stats.bestSector')}: ${st.bestSector || '—'} &nbsp;|&nbsp; ${t('stats.victories')}: ${st.victories}</div>`
      : '';
    const s = this.screen('screen-category', `
      <div class="panel" style="text-align:center;min-width:min(430px,92vw);border-color:${c.color.startsWith('var') ? 'rgba(255,255,255,0.18)' : c.color}">
        <div class="cat-icon" style="--cat:${c.color};font-size:34px;margin-bottom:2px">${c.icon}</div>
        <h2 style="color:${c.color};text-shadow:0 0 14px ${c.color}">${c.name}</h2>
        <div style="margin-top:16px">
          ${c.items.map(([act, label, style]) => `<button class="btn" data-act="${act}" style="${style}">${label}</button>`).join('')}
        </div>
        ${statLine}
        <button class="btn small" data-act="back" style="margin-top:18px">${t('menu.back')}</button>
      </div>
    `);
    this.bind(s, '.btn', (b) => {
      const act = b.dataset.act;
      if (act === 'start') this.game.requestStartRun();
      else if (act === 'coredef') this.game.startCoreDefense();
      else if (act === 'onslaught') this.game.startOnslaught();
      else if (act === 'casino') this.showCasino();
      else if (act === 'challenges') this.showChallenges();
      else if (act === 'stats') this.showStats();
      else if (act === 'coop') this.showCoopMenu();
      else if (act === 'pilots') this.showPilots();
      else if (act === 'quests') this.showQuests();
      else if (act === 'bossrush') this.game.startBossRush();
      else if (act === 'profile') this.showProfile();
      else if (act === 'ranking') this.showRanking();
      else if (act === 'meta') this.showMeta();
      else if (act === 'skills') this.showSkillTree();
      else if (act === 'shop') this.showShop();
      else if (act === 'cores') this.showCores();
      else if (act === 'customize') this.showCustomize();
      else if (act === 'archive') this.showArchive();
      else if (act === 'codex') this.showCodex();
      else if (act === 'story') this.game.startStory(true);
      else if (act === 'settings') this.showSettings('menu');
      else this.showMenu();
    });
  }

  // ---------- QUESTS — daily rotations + lifetime achievements ----------
  showQuests() {
    const q = this.game.quests;
    const bar = (prog, goal, color) => `
      <div class="qbar"><div class="qbar-fill" style="width:${Math.min(100, (prog / goal) * 100)}%;background:${color}"></div></div>`;
    const row = (item, color) => {
      let action;
      if (item.claimed) action = `<span class="mono" style="color:var(--text-dim);font-size:11px">✓ ${t('quest.claimed')}</span>`;
      else if (item.done) action = `<button class="toggle-btn qclaim" data-claim="${item.id}" style="border-color:${color};color:${color}">${t('quest.claim')}</button>`;
      else action = `<span class="mono" style="color:var(--text-dim);font-size:11px">${item.prog} / ${item.goal}</span>`;
      return `<div class="qrow ${item.claimed ? 'qdone' : ''}">
        <div style="flex:1;text-align:left">
          <div style="font-weight:600;font-size:14px;${item.claimed ? 'color:var(--text-dim)' : ''}">${L(item.name)}</div>
          ${bar(item.prog, item.goal, color)}
        </div>
        <div class="qreward mono">⬡${item.credits}${item.rubies ? ` <span style="color:#ff5e8a">◆${item.rubies}</span>` : ''}</div>
        <div style="min-width:74px;text-align:right">${action}</div>
      </div>`;
    };
    const lst = q.loginState();
    const canLogin = q.loginClaimable();
    const nextDay = (lst.day % 7) + 1;
    const loginStrip = LOGIN_REWARDS.map((r) => {
      const claimed = r.day <= lst.day && !(lst.day === 7 && canLogin && r.day > 0 && nextDay === 1 && r.day !== 0);
      const isNext = canLogin && r.day === nextDay;
      const done = r.day <= lst.day && !isNext;
      return `<div style="width:58px;padding:8px 4px;text-align:center;border:1px solid ${isNext ? '#4aff8f' : done ? 'rgba(74,255,143,0.35)' : 'rgba(255,255,255,0.12)'};
        background:${done ? 'rgba(74,255,143,0.07)' : 'rgba(0,0,0,0.3)'};${isNext ? 'box-shadow:0 0 12px rgba(74,255,143,0.4);animation:pulse 1.8s infinite' : ''}${done ? 'opacity:0.55' : ''}">
        <div class="mono" style="font-size:8px;color:var(--text-dim)">DAY ${r.day}</div>
        <div style="font-size:15px;margin:3px 0">${done ? '✓' : r.icon}</div>
        <div class="mono" style="font-size:8.5px;color:${r.rubies ? '#ff5e8a' : 'var(--neon-yellow)'}">${r.rubies ? '◆' + r.rubies : '⬡' + r.credits}${r.day === 7 && r.credits ? '+⬡' : ''}</div>
      </div>`;
    }).join('');
    const loginBtn = canLogin
      ? `<button class="toggle-btn" id="login-claim" style="border-color:#4aff8f;color:#4aff8f;animation:pulse 1.8s infinite">🎁 ${t('login.claim')} — DAY ${nextDay}</button>`
      : `<span class="mono" style="font-size:11px;color:var(--text-dim)">✓ ${t('login.done')}</span>`;
    const trials = q.trials().map((tr) => {
      let action;
      if (tr.claimed) action = `<span class="mono" style="color:#ffd75e;font-size:11px">👑 ${t('quest.claimed')}</span>`;
      else if (tr.done) action = `<button class="toggle-btn qclaim" data-trial="${tr.id}" style="border-color:#ffd75e;color:#ffd75e">${t('quest.claim')}</button>`;
      else action = `<span class="mono" style="color:var(--text-dim);font-size:11px">${tr.prog} / ${tr.goal}</span>`;
      return `<div class="qrow" style="border-color:rgba(255,94,138,0.25);background:rgba(255,94,138,0.03);${tr.claimed ? 'opacity:0.65' : ''}">
        <div style="flex:1;text-align:left">
          <div style="font-weight:700;font-size:14px;letter-spacing:0.06em;color:${tr.claimed ? 'var(--text-dim)' : '#ff5e8a'}">${L(tr.name)}</div>
          <div style="font-size:11.5px;color:var(--text-dim);margin-top:3px">${L(tr.desc)}</div>
        </div>
        <div class="qreward mono" style="color:#ffd75e">⟨${L(tr.title)}⟩${tr.skin ? ' + 🎨' : ''}</div>
        <div style="min-width:74px;text-align:right">${action}</div>
      </div>`;
    }).join('');
    const dailies = q.dailies().map((d) => row(d, 'var(--neon-cyan)')).join('');
    const achieves = q.achievements().map((a) => row(a, 'var(--neon-yellow)')).join('');
    const s = this.screen('screen-quests', `
      <div class="panel" style="min-width:min(640px,94vw);text-align:center">
        <h2 style="color:var(--neon-yellow);text-shadow:0 0 12px rgba(255,233,74,0.5)">☑ ${t('quest.title')}</h2>
        <div class="mono" style="color:#4aff8f;font-size:12px;letter-spacing:0.25em;margin:2px 0 6px;text-align:left">▸ ${t('login.title')}</div>
        <div style="display:flex;gap:6px;justify-content:center;margin-bottom:6px;flex-wrap:wrap">${loginStrip}</div>
        <div style="text-align:center;margin-bottom:14px">${loginBtn}</div>
        <div class="mono" style="color:#ff5e8a;font-size:12px;letter-spacing:0.25em;margin:14px 0 6px;text-align:left">▸ ${t('quest.trials')}</div>
        <div class="mono" style="color:var(--text-dim);font-size:10px;text-align:left;margin-bottom:8px">${t('quest.trials_hint')}</div>
        ${trials}
        <div class="mono" style="color:var(--neon-cyan);font-size:12px;letter-spacing:0.25em;margin:20px 0 6px;text-align:left">▸ ${t('quest.daily')}</div>
        <div class="mono" style="color:var(--text-dim);font-size:10px;text-align:left;margin-bottom:8px">${t('quest.daily_hint')}</div>
        ${dailies}
        <div class="mono" style="color:var(--neon-yellow);font-size:12px;letter-spacing:0.25em;margin:20px 0 8px;text-align:left">▸ ${t('quest.achieve')}</div>
        ${achieves}
        <div class="hint mono" style="margin-top:14px">⬡ ${this.game.meta.displayCredits()} &nbsp;|&nbsp; <span style="color:#ff5e8a">◆ ${this.game.meta.displayRubies()}</span></div>
        <button class="btn small" data-act="back" style="margin-top:12px">${t('menu.back')}</button>
      </div>
    `);
    s.querySelectorAll('[data-claim]').forEach((b) => b.addEventListener('click', () => {
      const r = q.claim(b.dataset.claim);
      if (r) { this.game.audio.sfx('purchase'); this._coinShower(16); this.showQuests(); } // claiming should feel like getting paid
      else this.game.audio.sfx('denied');
    }));
    const lc = s.querySelector('#login-claim');
    if (lc) lc.addEventListener('click', () => {
      const r = q.claimLogin();
      if (r) {
        this.game.audio.sfx('unlock');
        this.game.announce(`🎁 DAY ${r.day} — ${r.rubies ? '◆' + r.rubies + ' ' : ''}${r.credits ? '⬡' + r.credits : ''}`, '#4aff8f');
        this.showQuests();
      } else this.game.audio.sfx('denied');
    });
    s.querySelectorAll('[data-trial]').forEach((b) => b.addEventListener('click', () => {
      const tr = q.claimTrial(b.dataset.trial);
      if (!tr) { this.game.audio.sfx('denied'); return; }
      // crown the player: special title + special hull skin
      this.game.accounts.earnTitle(L(tr.title));
      this.game.audio.sfx('unlock');
      window.alert(`👑 ${L(tr.title)}\n${t('quest.trial_won')}`);
      this.showQuests();
    }));
    this.bind(s, '[data-act="back"]', () => this.showCategory('records'));
  }

  // ---------- RUBY SHOP ----------
  // ---------- SHOP — tabbed like a proper game store ----------
  showShop(tab = 'special') {
    const meta = this.game.meta;
    const RARITY_COL = { common: '#8ca5be', rare: 'var(--neon-cyan)', epic: 'var(--neon-magenta)', mythic: '#ffd75e', legendary: '#ff3b5c', admin: '#ffd75e' };
    const tabs = [
      ['special', '◆ ' + t('shop.tab_special')],
      ['capsule', '🎁 ' + t('shop.tab_capsule')],
      ['pets', '🐾 ' + t('shop.tab_pets')],
    ];
    const tabBtns = tabs.map(([id, label]) => `
      <button class="toggle-btn ${tab === id ? 'active' : ''}" data-tab="${id}"
        style="min-width:auto;padding:8px 16px;${tab === id ? 'border-color:var(--neon-cyan);color:var(--neon-cyan);box-shadow:0 0 12px rgba(0,240,255,0.25)' : ''}">${label}</button>`).join('');

    let body = '';
    if (tab === 'special') {
      // ---- daily deal (rotating coin sink) ----
      const DEALS = [
        { give: 'rubies', amt: 20, cost: 2500, ic: '◆', col: '#ff5e8a' },
        { give: 'shards', amt: 60, cost: 1800, ic: '◈', col: '#c4b5fd' },
        { give: 'rubies', amt: 8, cost: 700, ic: '◆', col: '#ff5e8a' },
        { give: 'shards', amt: 120, cost: 3000, ic: '◈', col: '#c4b5fd' },
      ];
      const dayN = Math.floor(Date.now() / 86400000);
      const deal = DEALS[dayN % DEALS.length];
      let dealClaimed = false; try { dealClaimed = localStorage.getItem('np_deal') === String(dayN); } catch (e) {}
      const canDeal = !dealClaimed && (meta.adminMode || meta.data.credits >= deal.cost);
      const dealHtml = `<div class="daily-deal ${dealClaimed ? 'done' : ''}" ${!dealClaimed ? 'data-deal="1"' : ''}>
        <div><div class="dd-tag">🎁 ${t('shop.daily')}</div><div class="dd-body" style="color:${deal.col}">${deal.ic} ${deal.amt} ${deal.give === 'rubies' ? t('shop.rubies') : t('gacha.shards')}</div></div>
        <div class="dd-buy" style="${canDeal ? '' : 'opacity:0.5'}">${dealClaimed ? '✓ ' + t('shop.owned') : '⬡ ' + deal.cost}</div></div>`;
      body = `${dealHtml}<div class="hint" style="margin:6px 0 14px">${t('shop.hint')}</div>
        <div class="meta-grid">${SPECIAL_ITEMS.map((item) => {
          const owned = meta.hasItem(item.id);
          const afford = meta.data.rubies >= item.cost;
          return `<div class="meta-node ${owned ? 'maxed' : ''} ${!owned && !afford ? 'locked' : ''}" data-id="${item.id}">
            <div class="mn-name">${item.icon} ${L(item.name)}</div>
            <div class="mn-desc">${L(item.desc)}</div>
            <div class="mn-cost" style="color:#ff5e8a">${owned ? '✓ ' + t('shop.owned') : '◆ ' + item.cost}</div>
          </div>`;
        }).join('')}</div>`;
    } else if (tab === 'capsule') {
      const petCount = (meta.data.pets || []).filter((id) => { const p = PETS.find((x) => x.id === id); return p && !p.adminOnly; }).length;
      const freeReady = meta.freePullReady();
      const pity = meta.data.pullPity || 0;
      body = `
        <div style="text-align:center;padding:6px 0 4px">
          <div style="font-size:52px;line-height:1;animation:neonHum 3s ease-in-out infinite">🎁</div>
          <div class="mono" style="color:var(--text-dim);font-size:12px;margin:10px 0 2px">${t('gacha.desc')}</div>
          <div class="mono" style="font-size:11px;margin-bottom:6px">
            <span style="color:#8ca5be">● COMMON</span> &nbsp;
            <span style="color:var(--neon-cyan)">● RARE</span> &nbsp;
            <span style="color:var(--neon-magenta)">● EPIC</span> &nbsp;
            <span style="color:#ffd75e">● MYTHIC</span> &nbsp;
            <span style="color:#ff3b5c">● LEGENDARY</span>
          </div>
          <div id="gacha-info" class="mono" style="font-size:11px;margin-bottom:14px;color:#c4b5fd">◈ ${meta.data.petShards || 0} ${t('gacha.shards')} &nbsp;·&nbsp; ${t('gacha.pity_ctr', { n: HARD_PITY - (pity % HARD_PITY) })}</div>
          <div style="display:flex;flex-direction:column;gap:8px;align-items:center">
            <button class="btn small ${freeReady ? 'qclaim' : ''}" data-free="1" ${freeReady ? '' : 'disabled style="opacity:0.4"'} style="min-width:230px;border-color:${freeReady ? '#4aff8f' : 'var(--panel-border)'};color:${freeReady ? '#4aff8f' : 'var(--text-dim)'}">🎉 ${freeReady ? t('gacha.free') : t('gacha.free_done')}</button>
            <button class="btn small" data-pull="1" style="min-width:230px">${t('gacha.pull1')} — ◆ 4</button>
            <button class="btn small" data-pull="10" style="min-width:230px;border-color:rgba(255,47,214,0.5)">${t('gacha.pull10')} — ◆ 36</button>
            <button class="btn small" data-gold="10" style="min-width:230px;border-color:#ffd75e;color:#ffd75e;box-shadow:0 0 14px rgba(255,215,94,0.25)">⭐ ${t('gacha.gold')} — ◆ 90</button>
          </div>
          <div class="mono" style="color:var(--text-dim);font-size:10px;margin-top:8px">${t('gacha.pity')} · ${t('gacha.dup')}</div>
          <div class="mono" style="color:var(--text-dim);font-size:10px;margin-top:2px">${t('gacha.collected')}: ${petCount} / ${PETS.filter((p) => !p.adminOnly).length}</div>
          <div id="gacha-result" class="card-row" style="margin-top:16px;min-height:0"></div>
        </div>`;
    } else {
      const cur = meta.currentPet();
      const isAdmin = this.game.accounts.isAdmin();
      // rarity-first ordering: legendary at the top of the case, commons at the back;
      // within a rarity, owned pets come before unowned so your collection reads first
      const RAR_ORDER = { legendary: 0, mythic: 1, epic: 2, rare: 3, common: 4 };
      const sortedPets = PETS.slice().sort((a, b2) => {
        const ra = (RAR_ORDER[a.rarity] ?? 9) - (RAR_ORDER[b2.rarity] ?? 9);
        if (ra !== 0) return ra;
        const oa = (a.adminOnly ? isAdmin : meta.hasPet(a.id)) ? 0 : 1;
        const ob = (b2.adminOnly ? isAdmin : meta.hasPet(b2.id)) ? 0 : 1;
        return oa - ob;
      });
      body = `<div class="hint" style="margin:0 0 14px">${t('pets.hint')}</div>
        <div class="card-row">
          ${sortedPets.map((p) => {
            const owned = p.adminOnly ? isAdmin : meta.hasPet(p.id);
            const active = cur === p.id;
            return `<div class="card r-${p.rarity}" data-pet="${p.id}" style="width:130px;min-height:150px;padding:12px 8px;${owned ? '' : 'opacity:0.45'}">
              <div class="rarity"><span class="r-gem r-gem-${p.rarity}"></span>${p.adminOnly ? '👑 ADMIN' : p.rarity}</div>
              <canvas data-petprev="${p.id}" width="60" height="46" style="display:block;margin:2px auto"></canvas>
              <div class="name" style="min-height:0;color:${RARITY_COL[p.rarity]}">${L(p.name)}</div>
              <div class="desc" style="font-size:9.5px">${owned ? L(p.desc) : '???'}</div>
              <div style="text-align:center;margin-top:6px">${active
                ? `<span class="mono" style="color:var(--neon-green);font-size:10px">✓ ${t('pets.equipped')}</span>`
                : owned ? `<button class="toggle-btn" style="min-width:auto;padding:4px 12px;font-size:10px">${t('pets.equip')}</button>`
                : p.adminOnly ? `<span class="mono" style="font-size:10px;color:var(--text-dim)">👑 ${t('pets.admin_only')}</span>`
                : `<button class="toggle-btn" data-exch="${p.id}" style="min-width:auto;padding:4px 8px;font-size:10px;border-color:rgba(196,181,253,0.5);color:#c4b5fd" title="${t('gacha.exchange')}">◈ ${petShardCost(p.rarity)}</button>`}</div>
            </div>`;
          }).join('')}
          <div class="card" data-pet="" style="width:130px;min-height:150px;padding:12px 8px">
            <div class="rarity">—</div>
            <div class="icon" style="font-size:26px">∅</div>
            <div class="name" style="min-height:0">${t('pets.none')}</div>
            <div style="text-align:center;margin-top:6px">${!cur ? `<span class="mono" style="color:var(--neon-green);font-size:10px">✓ ${t('pets.equipped')}</span>` : `<button class="toggle-btn" style="min-width:auto;padding:4px 12px;font-size:10px">${t('pets.equip')}</button>`}</div>
          </div>
        </div>`;
    }

    const s = this.screen('screen-shop', `
      <div class="panel" style="width:min(900px,94vw)">
        <h2 style="color:#ff5e8a;text-shadow:0 0 10px rgba(255,94,138,0.6)">${t('shop.title')}</h2>
        <div class="mono" style="text-align:center;margin-bottom:12px;letter-spacing:0.12em">
          <span style="color:var(--neon-yellow)">⬡ ${meta.displayCredits()}</span> &nbsp;|&nbsp; <span style="color:#ff5e8a">◆ ${meta.displayRubies()}</span>
        </div>
        <div style="text-align:center;margin-bottom:16px">${tabBtns}</div>
        ${body}
        <div style="text-align:center;margin-top:20px">
          <button class="btn small" data-act="back">${t('menu.back')}</button>
        </div>
      </div>
    `);
    s.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { this.game.audio.sfx('uiClick'); if (b.dataset.tab === 'slot') this.showSlot(); else this.showShop(b.dataset.tab); }));
    if (tab === 'special') {
      const dealEl = s.querySelector('[data-deal]');
      if (dealEl) dealEl.addEventListener('click', () => {
        const dayN = Math.floor(Date.now() / 86400000);
        const DEALS = [{ give: 'rubies', amt: 20, cost: 2500 }, { give: 'shards', amt: 60, cost: 1800 }, { give: 'rubies', amt: 8, cost: 700 }, { give: 'shards', amt: 120, cost: 3000 }];
        const deal = DEALS[dayN % DEALS.length];
        if (!meta.adminMode && meta.data.credits < deal.cost) { this.game.audio.sfx('denied'); return; }
        if (!meta.adminMode) meta.data.credits -= deal.cost;
        if (deal.give === 'rubies') meta.addRubies(deal.amt); else meta.data.petShards = (meta.data.petShards || 0) + deal.amt;
        meta._topUp && meta._topUp(); meta.save();
        try { localStorage.setItem('np_deal', String(dayN)); } catch (e) {}
        this.game.audio.sfx('purchase'); this.game.announce('🎁 +' + deal.amt + (deal.give === 'rubies' ? ' ◆' : ' ◈'), '#4aff8f');
        this.showShop('special');
      });
      this.bind(s, '.meta-node', (node) => {
        const item = SPECIAL_ITEMS.find((d) => d.id === node.dataset.id);
        if (meta.buyItem(item)) { this.game.audio.sfx('purchase'); this._casSpark(node, '#ffd75e'); this._keepScroll(() => this.showShop('special')); }
        else this.game.audio.sfx('denied');
      });
    } else if (tab === 'capsule') {
      const RGLOW = { epic: '0 0 16px rgba(255,47,214,0.5)', mythic: '0 0 20px rgba(255,215,94,0.6)', legendary: '0 0 26px rgba(255,59,92,0.7)' };
      const doPulls = (n, opts2 = {}) => {
        const banner = opts2.banner || 'standard';
        const free = !!opts2.free;
        const cost = free ? 0 : (banner === 'gold' ? 90 : (n === 10 ? 36 : 4));
        if (free) { if (!meta.freePullReady()) { this.game.audio.sfx('denied'); return; } meta.markFreePull(); }
        else if (!meta.adminMode) {
          if (meta.data.rubies < cost) { this.game.audio.sfx('denied'); return; }
          meta.data.rubies -= cost;
        }
        const results = [];
        for (let i = 0; i < n; i++) {
          meta.data.pullPity = (meta.data.pullPity || 0) + 1;
          const o = { banner };
          if (n === 10 && i === n - 1 && !results.some((r) => r.item.rarity !== 'common')) o.forceRareUp = true;
          if (meta.data.pullPity >= HARD_PITY) o.forceLegend = true;
          const r = rollCapsule(meta.data.pets || [], o);
          if (r.item && r.item.rarity === 'legendary') meta.data.pullPity = 0; // pity resets on a legend
          if (r.kind === 'pet' && !r.dup) meta.addPet(r.item.id);
          else if (r.kind === 'pet' && r.dup) { meta.data.credits += r.refund; meta.data.petShards = (meta.data.petShards || 0) + (r.shards || 0); }
          else if (r.kind === 'credits') meta.data.credits += r.item.amount;
          else if (r.kind === 'rubies') meta.data.rubies += r.item.amount;
          results.push(r);
        }
        meta._topUp(); meta.save();
        // capsule-opening drama first (skippable) — the beam color spoils the best pull
        const rarOrder = { legendary: 5, mythic: 4, epic: 3, rare: 2, common: 1 };
        const best = results.reduce((b, r) => (rarOrder[r.item.rarity] || 0) > (rarOrder[b] || 0) ? r.item.rarity : b, 'common');
        this._gachaReveal(best, () => {
        if (!document.body.contains(s)) return; // player navigated away mid-reveal
        this.game.audio.sfx('unlock');
        const box = s.querySelector('#gacha-result');
        box.innerHTML = results.map((r, i) => {
          const rar = r.item.rarity;
          const label = r.kind === 'pet'
            ? `${L(r.item.name)}${r.dup ? `<br><span style="font-size:9px;color:#c4b5fd">${t('gacha.dup_short')} +◈${r.shards || 0}</span>` : ''}`
            : L(r.item.name);
          return `<div class="card r-${rar}" style="width:104px;min-height:110px;padding:10px 6px;animation:tubeOn 0.4s ease-out backwards;animation-delay:${i * 0.1}s;${RGLOW[rar] ? 'box-shadow:' + RGLOW[rar] : ''}">
            <div class="rarity"><span class="r-gem r-gem-${rar}"></span>${rar}</div>
            ${r.kind === 'pet' ? `<canvas data-petprev="${r.item.id}" width="54" height="40" style="display:block;margin:2px auto"></canvas>` : `<div class="icon" style="font-size:24px;margin:4px 0">${r.item.icon}</div>`}
            <div class="name" style="min-height:0;font-size:10.5px;color:${RARITY_COL[rar]}">${label}</div>
          </div>`;
        }).join('');
        this._paintPetPreviews(box);
        const hdr = s.querySelector('.mono');
        if (hdr) hdr.innerHTML = `<span style="color:var(--neon-yellow)">⬡ ${meta.displayCredits()}</span> &nbsp;|&nbsp; <span style="color:#ff5e8a">◆ ${meta.displayRubies()}</span>`;
        // update shard/pity readout + lock the daily button, without wiping the reveal
        const info = s.querySelector('#gacha-info');
        if (info) info.innerHTML = `◈ ${meta.data.petShards || 0} ${t('gacha.shards')} &nbsp;·&nbsp; ${t('gacha.pity_ctr', { n: HARD_PITY - ((meta.data.pullPity || 0) % HARD_PITY) })}`;
        if (free) s.querySelectorAll('[data-free]').forEach((b) => { b.disabled = true; b.style.opacity = '0.4'; b.classList.remove('qclaim'); });
        }); // end _gachaReveal
      };
      s.querySelectorAll('[data-pull]').forEach((b) => b.addEventListener('click', () => doPulls(+b.dataset.pull)));
      s.querySelectorAll('[data-gold]').forEach((b) => b.addEventListener('click', () => doPulls(+b.dataset.gold, { banner: 'gold' })));
      s.querySelectorAll('[data-free]').forEach((b) => b.addEventListener('click', () => doPulls(1, { free: true })));
    } else {
      // shard exchange: trade ◈ for a specific unowned pet (pity-proof collecting)
      s.querySelectorAll('[data-exch]').forEach((b) => b.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const p = PETS.find((x) => x.id === b.dataset.exch);
        if (!p) return;
        const cost = petShardCost(p.rarity);
        if (meta.adminMode) { meta.addPet(p.id); this.game.audio.sfx('unlock'); this._keepScroll(() => this.showShop('pets')); return; }
        if (!meta.spendShards(cost)) { this.game.audio.sfx('denied'); this.game.announce(t('gacha.no_shards'), '#ff5e8a'); return; }
        meta.addPet(p.id);
        this.game.audio.sfx('unlock');
        this._casSpark(b, '#c4b5fd');
        this.game.announce(`◈ → ${L(p.name)}`, '#c4b5fd');
        this._keepScroll(() => this.showShop('pets'));
      }));
      s.querySelectorAll('[data-pet]').forEach((el) => el.addEventListener('click', () => {
        const id = el.dataset.pet || null;
        const pdef = id && PETS.find((x) => x.id === id);
        const ok = !id || (pdef && pdef.adminOnly ? this.game.accounts.isAdmin() : meta.hasPet(id));
        if (!ok) { this.game.audio.sfx('denied'); return; }
        meta.selectPet(id);
        this.game.audio.sfx('uiClick');
        this._keepScroll(() => this.showShop('pets'));
      }));
    }
    this._paintPetPreviews(s);
    this.bind(s, '[data-act="back"]', () => this.showCategory('hangar'));
  }

  // animate pet preview canvases (shop cards + gacha reveals)
  _paintPetPreviews(root) {
    const canvases = [...root.querySelectorAll('[data-petprev]')];
    if (!canvases.length) return;
    const tick = () => {
      if (!canvases[0] || !document.body.contains(canvases[0])) return;
      const now = performance.now() / 1000;
      for (const c of canvases) {
        const pet = PETS.find((p) => p.id === c.dataset.petprev);
        if (!pet) continue;
        const g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        drawPet(g, pet, c.width / 2, c.height / 2, now, 0);
      }
      requestAnimationFrame(tick);
    };
    tick();
  }

  // ================= 🎰 JACKPOT — 777 slot machine (coin sink) =================
  // Feed coins, pull the lever, watch the reels blaze. The bet tier scales the whole
  // spectacle: bigger bet = longer spin, harder shake, more confetti, better jackpot odds.
  _rollSlot(bet) {
    const tier = bet >= 2000 ? 3 : bet >= 500 ? 2 : 1;
    const N = 6, SEVEN = 5;                 // symbol index 5 = 7️⃣
    // deliberately house-favored: jackpot is RARE and most spins lose (expected return < bet)
    const jackO = [0, 0.0015, 0.003, 0.006][tier];   // 0.15% / 0.3% / 0.6%
    const tripO = [0, 0.028, 0.036, 0.05][tier];
    const pairO = [0, 0.17, 0.19, 0.22][tier];
    const r = Math.random();
    let outcome, symbols, coins = 0, rubies = 0, shards = 0;
    const diff = (a) => { let b; do { b = Math.floor(Math.random() * N); } while (b === a); return b; };
    if (r < jackO) { outcome = 'jackpot'; symbols = [SEVEN, SEVEN, SEVEN]; coins = bet * 12; rubies = tier * 2; shards = tier * 6; }
    else if (r < jackO + tripO) { const sy = Math.floor(Math.random() * (N - 1)); outcome = 'triple'; symbols = [sy, sy, sy]; coins = Math.round(bet * (1.8 + sy * 0.5)); if (sy >= 4) shards = tier; }
    else if (r < jackO + tripO + pairO) { const sy = Math.floor(Math.random() * N), o = diff(sy); outcome = 'pair'; symbols = [sy, sy, o].sort(() => Math.random() - 0.5); coins = Math.round(bet * 0.4); }
    else { const a = Math.floor(Math.random() * N), b = diff(a); let c = diff(a); if (c === b) c = diff(b); outcome = 'miss'; symbols = [a, b, c]; }
    return { tier, outcome, symbols, coins, rubies, shards };
  }

  showSlot() {
    const meta = this.game.meta;
    const SYM = ['🍒', '🔔', '⭐', '💎', '⚡', '7️⃣'];
    const CELL = 74, BASE = 30;
    const strip = () => `<div class="reel-strip">${Array.from({ length: 18 }).map(() => SYM.map((sm) => `<div class="reel-cell">${sm}</div>`).join('')).join('')}</div>`;
    const s = this.screen('screen-slot', `
      <div class="panel slot-panel">
        <h2 style="color:#ffd75e;text-shadow:0 0 16px rgba(255,215,94,0.6)">🎰 ${t('slot.title')}</h2>
        ${this._casinoNav('slot')}
        <div class="mono slot-wallet">⬡ <b id="slot-coins">${meta.displayCredits()}</b> &nbsp;·&nbsp; ◆ <span id="slot-ru">${meta.displayRubies()}</span> &nbsp;·&nbsp; ◈ <span id="slot-sh">${meta.data.petShards || 0}</span></div>
        <button class="cas-info-btn" data-act="info">ℹ ${t('cas.how')}</button><div class="cas-info-box" hidden>${t('cas.desc_slot')}</div>
        <div class="hint" style="margin:-4px 0 10px;color:#ff9a6a">${t('cas.edge')}</div>
        <div class="slot-machine" id="slot-machine">
          <div class="slot-window">
            <div class="slot-reel">${strip()}</div>
            <div class="slot-reel">${strip()}</div>
            <div class="slot-reel">${strip()}</div>
            <div class="slot-line"></div>
          </div>
          <div class="slot-lever" id="slot-lever"><div class="lever-track"></div><div class="lever-arm"></div><div class="lever-ball"></div></div>
          <div class="slot-burst" id="slot-burst"></div>
        </div>
        <div class="slot-result" id="slot-result">${t('slot.pull')}</div>
        ${this._chipTray()}
        <button class="btn cas-action slot-spin">🎰 ${t('slot.spin')}</button>
        <div class="hint">${t('slot.hint')}</div>
        <button class="btn small" data-act="back" style="margin-top:8px">${t('menu.back')}</button>
      </div>`);
    const reels = [...s.querySelectorAll('.reel-strip')];
    const machine = s.querySelector('#slot-machine');
    const resultEl = s.querySelector('#slot-result');
    const lever = s.querySelector('#slot-lever');
    const burst = s.querySelector('#slot-burst');
    // rest each reel on a random symbol
    reels.forEach((rl) => { const p = BASE + Math.floor(Math.random() * 6); rl.style.transform = `translateY(${-(p * CELL - CELL)}px)`; });
    let spinning = false, lastBet = 100;

    const spin = (bet) => {
      if (spinning) return;
      lastBet = bet;
      const admin = meta.adminMode;
      if (!admin && meta.data.credits < bet) { this.game.audio.sfx('denied'); resultEl.textContent = t('slot.no_coins'); resultEl.style.color = '#ff5e6a'; return; }
      if (!admin) { meta.data.credits -= bet; s.querySelector('#slot-coins').textContent = meta.displayCredits(); }
      spinning = true;
      machine.classList.remove('win', 'jackpot');
      resultEl.textContent = '';
      const out = this._rollSlot(bet);
      const tier = out.tier;
      // lever yank
      lever.classList.add('pulled'); setTimeout(() => lever.classList.remove('pulled'), 450);
      this.game.audio.sfx('telegraph');
      // machine rumble, scaled by bet tier
      const dur = [0, 1250, 1750, 2350][tier];
      const mag = [0, 2, 4, 7][tier];
      machine.animate(Array.from({ length: 9 }).map((_, i) => ({ transform: `translate(${(i % 2 ? 1 : -1) * (i < 8 ? mag : 0)}px, ${(i % 3 - 1) * mag * 0.5}px)` })), { duration: dur, easing: 'linear' });
      // spin reels, staggered stop (anticipation on the last reel at high tiers)
      reels.forEach((rl, r) => {
        const sym = out.symbols[r];
        const finalY = -((BASE + sym) * CELL - CELL);
        const loops = 4 + tier + r;               // more scroll on later reels
        const startY = finalY - loops * SYM.length * CELL;
        const stopDur = dur * (0.55 + r * 0.22);
        rl.animate([{ transform: `translateY(${startY}px)` }, { transform: `translateY(${finalY}px)` }],
          { duration: stopDur, easing: 'cubic-bezier(0.16,0.84,0.28,1)', fill: 'forwards' });
        setTimeout(() => { try { this.game.audio.sfx('uiClick'); } catch (e) {} }, stopDur);
      });
      setTimeout(() => { this._slotFinish(out, meta, s, machine, resultEl, burst, bet); spinning = false; }, dur + 120);
    };

    const tray = this._wireChipTray(s, { min: 100 });
    const doSpin = () => {
      const bet = tray.get();
      if (bet < 100) { resultEl.textContent = t('cas.min_bet'); resultEl.style.color = '#ffb15e'; return; }
      spin(bet);
    };
    s.querySelector('.slot-spin').addEventListener('click', doSpin);
    lever.addEventListener('click', doSpin);
    const box = s.querySelector('.cas-info-box');
    if (box) this.bind(s, '[data-act="info"]', () => { box.hidden = !box.hidden; this.game.audio.sfx('uiClick'); });
    this._bindCasinoNav(s);
    this.bind(s, '[data-act="back"]', () => { this._clearCasFx(); this.showCasino(); });
  }

  // back to the casino lobby (used atop every game screen)
  _casinoNav(active) {
    return `<div class="casino-nav"><button class="toggle-btn cas-lobby" style="min-width:auto;padding:6px 16px;border-color:#ffd75e;color:#ffd75e">← ${t('cas.lobby')}</button></div>`;
  }
  _bindCasinoNav(s) {
    s.querySelectorAll('.cas-lobby').forEach((b) => b.addEventListener('click', () => { this.game.audio.sfx('uiClick'); this.showCasino(); }));
  }

  // net casino profit tracking + leaderboard broadcast
  _casinoRecord(net) {
    const st = this.game.meta.data.stats;
    st.casinoNet = (st.casinoNet || 0) + net;
    if (net > 0) st.casinoBestWin = Math.max(st.casinoBestWin || 0, net);
    this.game.meta.save();
    const id = this.game.accounts.current();
    if (id && st.casinoNet) {
      try { LiveSync.publish('casino', id, { id, title: this.game.displayTitle() || '', net: st.casinoNet, best: st.casinoBestWin || 0, ts: Date.now() }); } catch (e) {}
    }
  }
  // deduct a bet; false if broke
  _casinoBet(bet, coinEl) {
    const meta = this.game.meta;
    const q = this.game.quests;
    if (meta.adminMode) { if (q) q.addProgress('casino', 1); return true; }
    if (meta.data.credits < bet) { this.game.audio.sfx('denied'); return false; }
    meta.data.credits -= bet; this._casinoRecord(-bet);
    if (q) q.addProgress('casino', 1);
    if (coinEl) coinEl.textContent = meta.displayCredits();
    return true;
  }
  // pay winnings; net already excludes the bet. `bet` drives the win-celebration tier.
  _casinoPay(coins, coinEl, bet) {
    const meta = this.game.meta;
    if (coins > 0) {
      meta.data.credits += coins; this._casinoRecord(coins); meta._topUp && meta._topUp(); meta.save();
      if (coins > (bet || 0)) this._casWin(coins, bet || coins, coinEl);
      else this._casLose(); // sub-bet "return" is still a net loss — no celebration
    }
    if (coinEl) coinEl.textContent = meta.displayCredits();
  }

  // ---- CASINO JUICE: the whole point of a casino is the spectacle ----
  _casFx() {
    let el = document.getElementById('cas-fx');
    if (!el) { el = document.createElement('div'); el.id = 'cas-fx'; document.body.appendChild(el); }
    return el;
  }
  _clearCasFx() { const el = document.getElementById('cas-fx'); if (el) el.remove(); }
  _casShake(mag = 8) {
    const p = document.querySelector('#screen-casgame .panel, #screen-slot .panel, #screen-wheel .panel, #screen-casino .panel');
    if (!p) return;
    p.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${-mag}px,${mag * 0.6}px)` }, { transform: `translate(${mag}px,${-mag * 0.5}px)` }, { transform: `translate(${-mag * 0.6}px,${mag * 0.4}px)` }, { transform: 'translate(0,0)' }], { duration: 420 });
  }
  _casFlash(color, alpha) {
    const fx = this._casFx();
    const f = document.createElement('div');
    f.style.cssText = `position:fixed;inset:0;pointer-events:none;background:${color};`;
    fx.appendChild(f);
    f.animate([{ opacity: alpha }, { opacity: 0 }], { duration: 520, easing: 'ease-out' }).onfinish = () => f.remove();
  }
  _coinShower(n, big) {
    const fx = this._casFx(); const W = window.innerWidth, H = window.innerHeight;
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      el.textContent = Math.random() < 0.5 ? '🪙' : '💰';
      const sx = W / 2 + (Math.random() - 0.5) * (big ? 200 : 120);
      el.style.cssText = `position:fixed;left:${sx}px;top:${H * 0.42}px;font-size:${18 + Math.random() * 22}px;pointer-events:none;will-change:transform,opacity;filter:drop-shadow(0 0 6px #ffd75e)`;
      fx.appendChild(el);
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * (big ? 2.4 : 1.6);
      const spd = (big ? 420 : 300) + Math.random() * 300;
      const vx = Math.cos(ang) * spd, vy = Math.sin(ang) * spd;
      el.animate([
        { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${vx * 0.4}px,${vy * 0.4}px) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.4 },
        { transform: `translate(${vx * 0.5 + (Math.random() - 0.5) * 80}px,${H * 0.7}px) rotate(${Math.random() * 900}deg)`, opacity: 0 },
      ], { duration: 1200 + Math.random() * 900, easing: 'cubic-bezier(0.2,0.6,0.35,1)', fill: 'forwards' }).onfinish = () => el.remove();
    }
  }
  _casWin(coins, bet, coinEl) {
    const ratio = coins / Math.max(1, bet);
    const tier = ratio >= 10 ? 3 : ratio >= 4 ? 2 : ratio >= 1.6 ? 1 : 0;
    const LABEL = ['WIN', 'BIG WIN', 'MEGA WIN', '★ JACKPOT ★'];
    const COL = ['#4aff8f', '#00f0ff', '#ff2fd6', '#ffd75e'];
    this._coinShower([14, 26, 50, 90][tier], tier >= 2);
    this._casFlash(COL[tier], [0.1, 0.16, 0.24, 0.4][tier]);
    this._casShake([4, 6, 10, 16][tier]);
    try { this.game.audio.sfx(tier >= 2 ? 'bigExplode' : tier === 1 ? 'victory' : 'purchase'); } catch (e) {}
    // a true jackpot is broadcast to every player online (everyone loves a winner)
    if (tier >= 3) {
      const id = this.game.accounts.current();
      if (id) { try { LiveSync.publish('jackpot', id, { id, amt: coins, ts: Date.now() }); } catch (e) {} }
    }
    // banner with a count-up of the winnings
    const fx = this._casFx();
    const b = document.createElement('div');
    b.className = 'cas-win-banner';
    b.style.color = COL[tier];
    b.innerHTML = `<div class="cwb-label">${LABEL[tier]}</div><div class="cwb-amt">+0</div>`;
    fx.appendChild(b);
    b.animate([{ transform: 'translate(-50%,-50%) scale(0.3)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.12)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%,-50%) scale(1.3)', opacity: 0 }], { duration: 1900 + tier * 250, easing: 'cubic-bezier(0.2,1,0.3,1)', fill: 'forwards' }).onfinish = () => b.remove();
    const amtEl = b.querySelector('.cwb-amt'); const t0 = performance.now(); const dur = 700 + tier * 200;
    const up = () => { const k = Math.min(1, (performance.now() - t0) / dur); const v = Math.round(coins * (1 - Math.pow(1 - k, 3))); amtEl.textContent = '+⬡' + v; if (coinEl) coinEl.textContent = this.game.meta.displayCredits(); if (k < 1 && b.parentNode) requestAnimationFrame(up); };
    requestAnimationFrame(up);
  }
  _casLose() {
    this._casFlash('#ff2b45', 0.14);
    this._casShake(5);
    try { this.game.audio.sfx('shieldBreak'); } catch (e) { try { this.game.audio.sfx('uiBack'); } catch (e2) {} }
  }
  // generic centered neon banner (no count-up) for slot/wheel wins
  _casBigBanner(label, sub, color, tier) {
    const fx = this._casFx();
    const b = document.createElement('div'); b.className = 'cas-win-banner'; b.style.color = color;
    b.innerHTML = `<div class="cwb-label">${label}</div>` + (sub ? `<div class="cwb-amt">${sub}</div>` : '');
    fx.appendChild(b);
    b.animate([{ transform: 'translate(-50%,-50%) scale(0.3)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.12)', opacity: 1, offset: 0.25 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.8 }, { transform: 'translate(-50%,-50%) scale(1.3)', opacity: 0 }], { duration: 1900 + (tier || 0) * 250, easing: 'cubic-bezier(0.2,1,0.3,1)', fill: 'forwards' }).onfinish = () => b.remove();
  }
  // small localized spark burst anchored on a DOM element (progress juice)
  _casSpark(anchor, color) {
    if (!anchor || !anchor.getBoundingClientRect) return;
    const r = anchor.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const fx = this._casFx();
    for (let i = 0; i < 10; i++) {
      const p = document.createElement('div');
      p.style.cssText = `position:fixed;left:${cx}px;top:${cy}px;width:5px;height:5px;border-radius:50%;background:${color};box-shadow:0 0 8px ${color};pointer-events:none;`;
      fx.appendChild(p);
      const a = (i / 10) * Math.PI * 2, d = 26 + Math.random() * 26;
      p.animate([{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d - 50}%,${Math.sin(a) * d - 50}%) scale(0)`, opacity: 0 }], { duration: 480, easing: 'ease-out', fill: 'forwards' }).onfinish = () => p.remove();
    }
  }
  // one-time entry bonus + big neon welcome banner
  _casWelcome() {
    const meta = this.game.meta;
    let bonus = 0;
    if (!meta.data.stats) meta.data.stats = {};
    if (!meta.data.stats.casinoWelcomed) {
      meta.data.stats.casinoWelcomed = true;
      if (!meta.adminMode) { meta.data.credits += 5000; bonus = 5000; }
      meta.save();
    }
    // refresh any visible wallet readouts so the header isn't stale
    const wallet = document.getElementById('cas-wallet'); if (wallet) wallet.textContent = meta.displayCredits();
    const w = document.createElement('div');
    w.className = 'cas-welcome';
    w.style.animation = 'casNeonPulse 0.9s ease-in-out infinite';
    w.innerHTML = t('cas.welcome') + (bonus ? `<div style="font-size:20px;color:#4aff8f;margin-top:8px">+⬡${bonus} 🎁</div>` : '');
    document.body.appendChild(w);
    w.animate([{ transform: 'translate(-50%,-50%) scale(0.6)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.05)', opacity: 1, offset: 0.2 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.82 }, { transform: 'translate(-50%,-50%) scale(0.95)', opacity: 0 }], { duration: 3200, easing: 'ease-out', fill: 'forwards' }).onfinish = () => w.remove();
    if (bonus) { this._coinShower(40, true); try { this.game.audio.sfx('purchase'); } catch (e) {} }
  }

  // ---------- 🎲 CASINO LOBBY (hidden — opened via /casino chat command) ----------
  showCasino() {
    const meta = this.game.meta, st = meta.data.stats;
    const games = [
      ['slot', '🎰', t('cas.slot')], ['wheel', '🎡', t('cas.wheel')], ['plinko', '⚪', t('cas.plinko')],
      ['coinflip', '🪙', t('cas.coinflip')], ['dice', '🎲', t('cas.dice')], ['hilo', '🃏', t('cas.hilo')],
      ['crash', '🚀', t('cas.crash')], ['roulette', '🎯', t('cas.roulette')], ['mines', '💣', t('cas.mines')],
      ['scratch', '🎫', t('cas.scratch')],
    ];
    const net = st.casinoNet || 0;
    const s = this.screen('screen-casino', `
      <div class="panel" style="min-width:min(640px,94vw);text-align:center">
        <h2 style="color:#ffd75e;text-shadow:0 0 18px rgba(255,215,94,0.6)">🎲 ${t('cas.title')}</h2>
        <div class="hint" style="margin:0 0 4px;color:#ff9a6a">${t('cas.warn')}</div>
        <div class="mono" style="margin:4px 0 14px">⬡ <b id="cas-wallet" style="color:var(--neon-yellow)">${meta.displayCredits()}</b>
          &nbsp;·&nbsp; ${t('cas.net')}: <b style="color:${net >= 0 ? '#4aff8f' : '#ff5e6a'}">${net >= 0 ? '+' : ''}${net}</b></div>
        <div class="casino-grid">
          ${games.map(([id, ic, nm]) => `<div class="casino-tile" data-game="${id}"><div class="ct-ic">${ic}</div><div class="ct-nm">${nm}</div></div>`).join('')}
        </div>
        <div style="margin-top:16px">
          <button class="btn small" data-act="rank" style="border-color:#ffd75e;color:#ffd75e">🏆 ${t('cas.rank')}</button>
          <button class="btn small" data-act="back">${t('menu.back')}</button>
        </div>
      </div>`);
    s.querySelectorAll('.casino-tile').forEach((tile) => tile.addEventListener('click', () => {
      this.game.audio.sfx('uiClick');
      const g = tile.dataset.game;
      const fn = { slot: 'showSlot', wheel: 'showWheel', plinko: 'showPlinko', coinflip: 'showCoinflip', dice: 'showDice', hilo: 'showHilo', crash: 'showCrash', roulette: 'showRoulette', mines: 'showMines', scratch: 'showScratch' }[g];
      if (fn && this[fn]) this[fn]();
    }));
    this.bind(s, '[data-act="rank"]', () => this.showCasinoRank());
    this.bind(s, '[data-act="back"]', () => { this._clearCasFx(); this.game.toMenu(); });
    this._casWelcome();
  }

  showCasinoRank() {
    const s = this.screen('screen-casrank', `
      <div class="panel" style="min-width:min(520px,92vw);text-align:center">
        <h2 style="color:#ffd75e">🏆 ${t('cas.rank')}</h2>
        <div class="hint" style="margin:0 0 10px">${t('cas.rank_hint')}</div>
        <div id="casrank-list" class="stats-table" style="min-width:auto;text-align:left">${t('admin.live_wait')}</div>
        <button class="btn small" data-act="back" style="margin-top:16px">${t('menu.back')}</button>
      </div>`);
    const listEl = s.querySelector('#casrank-list');
    const board = new Map();
    const meId = this.game.accounts.current();
    if (meId) board.set(meId, { id: meId, net: this.game.meta.data.stats.casinoNet || 0, best: this.game.meta.data.stats.casinoBestWin || 0 });
    const render = () => {
      if (!document.body.contains(listEl)) return;
      const rows = [...board.values()].sort((a, b) => (b.net || 0) - (a.net || 0)).slice(0, 30);
      const you = t('coop.you');
      listEl.innerHTML = rows.length ? rows.map((r, i) => `<div class="srow"><span class="k">${i + 1}. ${r.id}${r.id === meId ? ' <span style="color:#4aff8f">(' + you + ')</span>' : ''}</span><span class="v" style="color:${(r.net || 0) >= 0 ? '#4aff8f' : '#ff5e6a'}">${(r.net || 0) >= 0 ? '+' : ''}${r.net || 0} ⬡</span></div>`).join('') : t('cas.rank_empty');
    };
    render();
    if (this._casRankStop) this._casRankStop();
    this._casRankStop = LiveSync.collect('casino', (rec) => { if (rec && rec.id) { board.set(rec.id, rec); render(); } });
    this.bind(s, '[data-act="back"]', () => { if (this._casRankStop) { this._casRankStop(); this._casRankStop = null; } this.showCasino(); });
  }

  // shared shell for the compact casino games
  _casShell(title, icon, inner, descKey) {
    const meta = this.game.meta;
    const s = this.screen('screen-casgame', `
      <div class="panel slot-panel">
        <h2 style="color:#ffd75e;text-shadow:0 0 14px rgba(255,215,94,0.5)">${icon} ${title}</h2>
        ${this._casinoNav()}
        <div class="mono slot-wallet">⬡ <b class="cas-coins">${meta.displayCredits()}</b></div>
        ${descKey ? `<button class="cas-info-btn" data-act="info">ℹ ${t('cas.how')}</button><div class="cas-info-box" hidden>${t(descKey)}</div>` : ''}
        ${inner}
        <button class="btn small" data-act="back" style="margin-top:12px">${t('menu.back')}</button>
      </div>`);
    this._bindCasinoNav(s);
    this.bind(s, '[data-act="back"]', () => { this._clearCasFx(); this.showCasino(); });
    const box = s.querySelector('.cas-info-box');
    if (box) this.bind(s, '[data-act="info"]', () => { box.hidden = !box.hidden; this.game.audio.sfx('uiClick'); });
    return { s, coinEl: s.querySelector('.cas-coins') };
  }
  // poker-chip bet tray — build a custom stake by stacking chips (min 100)
  _chipTray() {
    const C = [['100', 'c100', '100'], ['500', 'c500', '500'], ['1000', 'c1k', '1K'], ['5000', 'c5k', '5K'], ['25000', 'c25k', '25K']];
    return `<div class="chip-tray">
      <div class="chip-stake"><span class="cs-label">${t('cas.bet')}</span><b class="cs-val">0</b><span class="cs-chips"></span></div>
      <div class="chip-row">
        ${C.map(([v, cls, lbl]) => `<button class="chip ${cls}" data-chip="${v}"><span class="cv">${lbl}</span></button>`).join('')}
        <button class="chip-clear" title="clear">✕</button>
      </div></div>`;
  }
  _wireChipTray(s, opts = {}) {
    const meta = this.game.meta, min = opts.min || 100;
    const root = s.querySelector('.chip-tray');
    if (!root) return { get: () => 0, ok: () => false, clear: () => {}, min };
    const valEl = root.querySelector('.cs-val'), stackEl = root.querySelector('.cs-chips');
    const COL = { 100: '#62d986', 500: '#ff5170', 1000: '#5b8dff', 5000: '#ffd75e', 25000: '#c98bff' };
    let bet = 0;
    const walletMax = () => meta.adminMode ? 1e12 : meta.data.credits;
    const render = () => {
      valEl.textContent = bet;
      const denoms = [25000, 5000, 1000, 500, 100]; let rem = bet; const chips = [];
      for (const d of denoms) while (rem >= d && chips.length < 12) { chips.push(d); rem -= d; }
      stackEl.innerHTML = chips.map((d) => `<span class="mini" style="--mc:${COL[d]}"></span>`).join('');
    };
    render();
    root.querySelectorAll('.chip[data-chip]').forEach((c) => c.addEventListener('click', () => {
      const add = +c.dataset.chip;
      if (bet + add > walletMax()) { this.game.audio.sfx('denied'); return; }
      bet += add; this.game.audio.sfx('uiClick'); render();
      c.animate([{ transform: 'translateY(-4px) scale(1.18)' }, { transform: 'scale(1)' }], { duration: 160 });
    }));
    const clr = root.querySelector('.chip-clear');
    if (clr) clr.addEventListener('click', () => { bet = 0; this.game.audio.sfx('uiBack'); render(); });
    return { get: () => bet, ok: () => bet >= min, clear: () => { bet = 0; render(); }, min };
  }

  // 🪙 COIN FLIP — ~47% win, 2× payout. 3D coin with distinct 앞(heads)/뒤(tails) faces.
  showCoinflip() {
    const inner = `<div class="coin3d-wrap"><div class="coin3d" id="coin3d">
        <div class="coin-side heads"><span class="cs-ic">👑</span><span class="cs-tx">${t('cas.heads')}</span></div>
        <div class="coin-side tails"><span class="cs-ic">⚡</span><span class="cs-tx">${t('cas.tails')}</span></div>
      </div></div>
      <div class="slot-result cas-res">${t('cas.pick_side')}</div>
      <div class="dice-modes">
        <button class="btn small cf-side active" data-side="H">👑 ${t('cas.heads')}</button>
        <button class="btn small cf-side" data-side="T">⚡ ${t('cas.tails')}</button></div>
      ${this._chipTray()}
      <button class="btn cas-action" data-act="flip">${t('cas.flip')}</button>`;
    const { s, coinEl } = this._casShell(t('cas.coinflip'), '🪙', inner, 'cas.desc_coinflip');
    const res = s.querySelector('.cas-res'), coin = s.querySelector('#coin3d');
    const tray = this._wireChipTray(s, { min: 100 });
    let side = 'H', busy = false, rot = 0;
    s.querySelectorAll('.cf-side').forEach((b) => b.addEventListener('click', () => { side = b.dataset.side; s.querySelectorAll('.cf-side').forEach((x) => x.classList.toggle('active', x === b)); this.game.audio.sfx('uiClick'); }));
    this.bind(s, '[data-act="flip"]', () => {
      if (busy) return; const bet = tray.get();
      if (!tray.ok()) { res.textContent = t('cas.min_bet'); res.style.color = '#ffb15e'; return; }
      if (!this._casinoBet(bet, coinEl)) { res.textContent = t('slot.no_coins'); res.style.color = '#ff5e6a'; return; }
      busy = true; res.textContent = ''; this.game.audio.sfx('telegraph');
      const win = Math.random() < 0.47; const landed = win ? side : (side === 'H' ? 'T' : 'H');
      const base = rot - (rot % 360);
      rot = base + 360 * 6 + (landed === 'T' ? 180 : 0);
      coin.animate([{ transform: `rotateY(${base}deg)` }, { transform: `rotateY(${rot}deg)` }], { duration: 1150, easing: 'cubic-bezier(0.15,0.62,0.2,1)', fill: 'forwards' });
      setTimeout(() => { busy = false;
        if (win) { const p = bet * 2; this._casinoPay(p, coinEl, bet); res.textContent = '✦ +⬡' + p; res.style.color = '#4aff8f'; }
        else { res.textContent = t('cas.lose'); res.style.color = 'var(--text-dim)'; this._casLose(); }
      }, 1200);
    });
  }

  // 🎲 DICE — two modes: band (1-3/4-6, 1.9×) or exact number (1/6, 5.7× = 3× the band reward)
  showDice() {
    const FACE = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    const inner = `<div class="dice3d" id="dice-face">🎲</div>
      <div class="slot-result cas-res">${t('cas.dice_hint')}</div>
      <div class="dice-modes">
        <button class="btn small dc-mode active" data-m="band">${t('cas.dice_band')} · 1.9×</button>
        <button class="btn small dc-mode" data-m="exact">${t('cas.dice_exact')} · 5.7×</button></div>
      <div class="dice-modes" id="dice-band">
        <button class="btn small dc-side active" data-p="lo">▼ 1-3</button>
        <button class="btn small dc-side" data-p="hi">▲ 4-6</button></div>
      <div class="dice-nums" id="dice-nums" hidden>
        ${[1, 2, 3, 4, 5, 6].map((n, i) => `<button class="dn${i === 0 ? ' active' : ''}" data-n="${n}">${FACE[i]}</button>`).join('')}</div>
      ${this._chipTray()}
      <button class="btn cas-action" data-act="roll">${t('cas.roll')}</button>`;
    const { s, coinEl } = this._casShell(t('cas.dice'), '🎲', inner, 'cas.desc_dice');
    const res = s.querySelector('.cas-res'), fe = s.querySelector('#dice-face');
    const bandEl = s.querySelector('#dice-band'), numsEl = s.querySelector('#dice-nums');
    const tray = this._wireChipTray(s, { min: 100 });
    let mode = 'band', band = 'lo', num = 1, busy = false;
    s.querySelectorAll('.dc-mode').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.m; s.querySelectorAll('.dc-mode').forEach((x) => x.classList.toggle('active', x === b)); bandEl.hidden = mode !== 'band'; numsEl.hidden = mode !== 'exact'; this.game.audio.sfx('uiClick'); }));
    s.querySelectorAll('.dc-side').forEach((b) => b.addEventListener('click', () => { band = b.dataset.p; s.querySelectorAll('.dc-side').forEach((x) => x.classList.toggle('active', x === b)); }));
    s.querySelectorAll('.dn').forEach((b) => b.addEventListener('click', () => { num = +b.dataset.n; s.querySelectorAll('.dn').forEach((x) => x.classList.toggle('active', x === b)); }));
    this.bind(s, '[data-act="roll"]', () => {
      if (busy) return; const bet = tray.get();
      if (!tray.ok()) { res.textContent = t('cas.min_bet'); res.style.color = '#ffb15e'; return; }
      if (!this._casinoBet(bet, coinEl)) { res.textContent = t('slot.no_coins'); res.style.color = '#ff5e6a'; return; }
      busy = true; res.textContent = ''; fe.classList.add('rolling'); this.game.audio.sfx('telegraph');
      let flick = 0; const iv = setInterval(() => { fe.textContent = FACE[Math.floor(Math.random() * 6)]; if (++flick > 12) clearInterval(iv); }, 70);
      const roll = 1 + Math.floor(Math.random() * 6);
      const win = mode === 'band' ? (band === 'lo' ? roll <= 3 : roll >= 4) : (roll === num);
      setTimeout(() => { busy = false; fe.classList.remove('rolling'); fe.textContent = FACE[roll - 1];
        if (win) { const p = Math.round(bet * (mode === 'exact' ? 5.7 : 1.9)); this._casinoPay(p, coinEl, bet); res.textContent = roll + ' · +⬡' + p; res.style.color = '#4aff8f'; }
        else { res.textContent = roll + ' · ' + t('cas.lose'); res.style.color = 'var(--text-dim)'; this._casLose(); }
      }, 950);
    });
  }

  // 🃏 HI-LO — card 1-13, guess next; payout scales with odds, house edge baked in
  showHilo() {
    const inner = `<div class="hilo-card" id="hilo-card">?</div>
      <div class="slot-result cas-res">${t('cas.hilo_hint')}</div>
      ${this._chipTray()}
      <div class="dice-modes">
        <button class="btn small" data-g="hi">▲ ${t('cas.higher')}</button>
        <button class="btn small" data-g="lo">▼ ${t('cas.lower')}</button></div>`;
    const { s, coinEl } = this._casShell(t('cas.hilo'), '🃏', inner, 'cas.desc_hilo');
    const res = s.querySelector('.cas-res'), card = s.querySelector('#hilo-card');
    const tray = this._wireChipTray(s, { min: 100 });
    let cur = 1 + Math.floor(Math.random() * 13), busy = false;
    const NAMES = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }; const show = (v) => (NAMES[v] || v);
    card.textContent = show(cur);
    s.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => {
      if (busy) return; const bet = tray.get();
      if (!tray.ok()) { res.textContent = t('cas.min_bet'); res.style.color = '#ffb15e'; return; }
      if (!this._casinoBet(bet, coinEl)) { res.textContent = t('slot.no_coins'); res.style.color = '#ff5e6a'; return; }
      busy = true; this.game.audio.sfx('telegraph');
      const next = 1 + Math.floor(Math.random() * 13); const guess = b.dataset.g;
      const win = (guess === 'hi' && next > cur) || (guess === 'lo' && next < cur);
      // fair-ish odds minus house cut: payout ~ 13/favorable * 0.9
      const fav = guess === 'hi' ? (13 - cur) : (cur - 1); const mult = fav > 0 ? Math.max(1.1, (13 / fav) * 0.85) : 1.1;
      setTimeout(() => { busy = false; card.textContent = show(next);
        if (win) { const p = Math.round(bet * mult); this._casinoPay(p, coinEl, bet); res.textContent = '✦ +⬡' + p; res.style.color = '#4aff8f'; }
        else { res.textContent = t('cas.lose'); res.style.color = 'var(--text-dim)'; this._casLose(); }
        cur = next;
      }, 600);
    }));
  }

  // 🚀 CRASH — multiplier climbs, cash out before it busts (house edge in the bust curve)
  showCrash() {
    const inner = `<div class="crash-mult" id="crash-mult">1.00×</div>
      <div class="slot-result cas-res">${t('cas.crash_hint')}</div>
      ${this._chipTray()}
      <div class="dice-modes">
        <button class="btn small cas-action" id="crash-start" style="margin-top:0">${t('cas.start')}</button>
        <button class="btn small" id="crash-cash" disabled style="min-width:auto;padding:11px 22px;border-color:#4aff8f;color:#4aff8f">${t('cas.cashout')}</button></div>`;
    const { s, coinEl } = this._casShell(t('cas.crash'), '🚀', inner, 'cas.desc_crash');
    const res = s.querySelector('.cas-res'), mEl = s.querySelector('#crash-mult'), cash = s.querySelector('#crash-cash'), startBtn = s.querySelector('#crash-start');
    const tray = this._wireChipTray(s, { min: 100 });
    let running = false, mult = 1, bet = 0, raf = 0, bustAt = 2, t0 = 0;
    const stop = () => { running = false; cancelAnimationFrame(raf); cash.disabled = true; startBtn.disabled = false; };
    startBtn.addEventListener('click', () => {
      if (running) return; bet = tray.get();
      if (!tray.ok()) { res.textContent = t('cas.min_bet'); res.style.color = '#ffb15e'; return; }
      if (!this._casinoBet(bet, coinEl)) { res.textContent = t('slot.no_coins'); res.style.color = '#ff5e6a'; return; }
      running = true; mult = 1; res.textContent = ''; cash.disabled = false; startBtn.disabled = true; this.game.audio.sfx('telegraph');
      // house-favored bust distribution (median ~1.4×, ~4% instant bust)
      const u = Math.random(); bustAt = u < 0.05 ? 1.0 : Math.max(1.01, 0.92 / (1 - u));
      t0 = performance.now();
      const tick = () => {
        if (!running) return;
        const el = (performance.now() - t0) / 1000; mult = Math.pow(1.0 + el, 1.35);
        mEl.textContent = mult.toFixed(2) + '×'; mEl.style.color = '#4aff8f';
        if (mult >= bustAt) { stop(); mEl.textContent = '💥 ' + bustAt.toFixed(2) + '×'; mEl.style.color = '#ff5e6a'; res.textContent = t('cas.busted'); res.style.color = '#ff5e6a'; this._casLose(); return; }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    cash.addEventListener('click', () => {
      if (!running) return; stop(); const cashMult = mult, p = Math.round(bet * cashMult); this._casinoPay(p, coinEl, bet);
      mEl.style.color = '#ffd75e'; mEl.textContent = cashMult.toFixed(2) + '×';
      // reveal where it WOULD have crashed, so the player sees how close they cut it
      res.innerHTML = '✦ ' + cashMult.toFixed(2) + '× · +⬡' + p + ' <span style="color:#ff9a6a">(' + t('cas.would_crash') + ' ' + bustAt.toFixed(2) + '×)</span>'; res.style.color = '#4aff8f';
    });
  }

  // 🎯 ROULETTE — bet red/black (near-even, 0 = house) or a rare 35× number
  showRoulette() {
    const inner = `<canvas id="roul-cv" class="cas-canvas" width="320" height="320"></canvas>
      <div class="slot-result cas-res">${t('cas.pick_side')}</div>
      <div class="dice-modes" style="flex-wrap:wrap">
        <button class="btn small rl-side active" data-p="red" style="border-color:#ff3b5c;color:#ff5e6a">🔴 ${t('cas.red')} ·2×</button>
        <button class="btn small rl-side" data-p="black">⚫ ${t('cas.black')} ·2×</button>
        <button class="btn small rl-side" data-p="lucky7" style="border-color:#ffd75e;color:#ffd75e">7️⃣ ·35×</button></div>
      ${this._chipTray()}
      <button class="btn cas-action" data-act="spin">${t('cas.spin_btn')}</button>`;
    const { s, coinEl } = this._casShell(t('cas.roulette'), '🎯', inner, 'cas.desc_roulette');
    const res = s.querySelector('.cas-res'), cv = s.querySelector('#roul-cv'), ctx = cv.getContext('2d');
    const tray = this._wireChipTray(s, { min: 100 });
    const N = 37, W = 320, cx = W / 2, cy = W / 2, R = 146, TAU = Math.PI * 2, TOP = -Math.PI / 2;
    const colorOf = (n) => n === 0 ? '#12b36a' : n === 7 ? '#ffd75e' : (n % 2 === 1 ? '#d8283d' : '#161a24');
    let pick = 'red', busy = false, wheelRot = 0, ballAng = TOP, ballR = R - 16, raf = 0;
    const draw = () => {
      ctx.clearRect(0, 0, W, W);
      ctx.save(); ctx.translate(cx, cy);
      // gold rim + felt
      ctx.beginPath(); ctx.arc(0, 0, R + 12, 0, TAU); ctx.fillStyle = '#0a0d18'; ctx.fill();
      const rim = ctx.createLinearGradient(-R, -R, R, R); rim.addColorStop(0, '#ffe98a'); rim.addColorStop(0.5, '#8a6a10'); rim.addColorStop(1, '#ffd75e');
      ctx.lineWidth = 6; ctx.strokeStyle = rim; ctx.beginPath(); ctx.arc(0, 0, R + 9, 0, TAU); ctx.stroke();
      ctx.rotate(wheelRot);
      for (let i = 0; i < N; i++) {
        const a0 = i / N * TAU, a1 = (i + 1) / N * TAU;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, a0, a1); ctx.closePath();
        ctx.fillStyle = colorOf(i); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.save(); ctx.rotate((a0 + a1) / 2); ctx.translate(R - 15, 0); ctx.rotate(Math.PI / 2);
        ctx.fillStyle = i === 7 ? '#3a2a02' : '#fff'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(i, 0, 0);
        ctx.restore();
      }
      // hub
      const hub = ctx.createRadialGradient(-6, -6, 4, 0, 0, 36); hub.addColorStop(0, '#5a4718'); hub.addColorStop(1, '#181206');
      ctx.beginPath(); ctx.arc(0, 0, 34, 0, TAU); ctx.fillStyle = hub; ctx.fill(); ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 8, 0, TAU); ctx.fillStyle = '#ffd75e'; ctx.fill();
      ctx.restore();
      // ball
      const bx = cx + Math.cos(ballAng) * ballR, by = cy + Math.sin(ballAng) * ballR;
      const g = ctx.createRadialGradient(bx - 2, by - 2, 1, bx, by, 8); g.addColorStop(0, '#fff'); g.addColorStop(1, '#b8c2d0');
      ctx.beginPath(); ctx.arc(bx, by, 7, 0, TAU); ctx.fillStyle = g; ctx.shadowColor = 'rgba(255,255,255,0.8)'; ctx.shadowBlur = 12; ctx.fill(); ctx.shadowBlur = 0;
      // top pointer
      ctx.beginPath(); ctx.moveTo(cx - 11, 2); ctx.lineTo(cx + 11, 2); ctx.lineTo(cx, 24); ctx.closePath(); ctx.fillStyle = '#ffd75e'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.fill(); ctx.stroke();
    };
    draw();
    s.querySelectorAll('.rl-side').forEach((b) => b.addEventListener('click', () => { pick = b.dataset.p; s.querySelectorAll('.rl-side').forEach((x) => x.classList.toggle('active', x === b)); this.game.audio.sfx('uiClick'); }));
    this.bind(s, '[data-act="spin"]', () => {
      if (busy) return; const bet = tray.get();
      if (!tray.ok()) { res.textContent = t('cas.min_bet'); res.style.color = '#ffb15e'; return; }
      if (!this._casinoBet(bet, coinEl)) { res.textContent = t('slot.no_coins'); res.style.color = '#ff5e6a'; return; }
      busy = true; res.textContent = ''; this.game.audio.sfx('telegraph');
      const n = Math.floor(Math.random() * N), isRed = n !== 0 && n % 2 === 1;
      // land pocket n under the top pointer: wheelRot so that (n+0.5)/N*TAU + wheelRot ≡ TOP
      const startRot = wheelRot % TAU;
      const targetRot = startRot + TAU * 6 + (TOP - (n + 0.5) / N * TAU - startRot);
      const dur = 4200, t0 = performance.now(), ballTurns = 9;
      const ease = (x) => 1 - Math.pow(1 - x, 3);
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / dur), e = ease(k);
        wheelRot = startRot + (targetRot - startRot) * e;
        // ball spins opposite, spirals inward, and converges onto the pointer
        ballAng = TOP - (1 - e) * ballTurns * TAU;
        ballR = (R - 16) - e * 22;
        draw();
        if (k < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      setTimeout(() => {
        cancelAnimationFrame(raf); busy = false;
        wheelRot = targetRot; ballAng = TOP; ballR = R - 38; draw();
        let win = false, p = 0;
        if (pick === 'lucky7') { win = n === 7; p = bet * 35; }
        else if (pick === 'red') { win = isRed; p = bet * 2; }
        else { win = n !== 0 && !isRed; p = bet * 2; }
        if (win) { this._casinoPay(p, coinEl, bet); res.textContent = '🎯 ' + n + ' · +⬡' + p; res.style.color = '#4aff8f'; }
        else { res.textContent = '🎯 ' + n + ' · ' + t('cas.lose'); res.style.color = 'var(--text-dim)'; this._casLose(); }
      }, dur + 80);
    });
  }

  // 💣 MINES — reveal safe tiles for a rising multiplier, cash out before a mine
  showMines() {
    const inner = `<div class="mines-grid" id="mines-grid"></div>
      <div class="slot-result cas-res">${t('cas.mines_hint')}</div>
      ${this._chipTray()}
      <div class="dice-modes">
        <button class="btn small cas-action" id="mines-start" style="margin-top:0">${t('cas.start')}</button>
        <button class="btn small" id="mines-cash" disabled style="min-width:auto;padding:11px 22px;border-color:#4aff8f;color:#4aff8f">${t('cas.cashout')}</button></div>`;
    const { s, coinEl } = this._casShell(t('cas.mines'), '💣', inner, 'cas.desc_mines');
    const grid = s.querySelector('#mines-grid'), res = s.querySelector('.cas-res'), cash = s.querySelector('#mines-cash'), startBtn = s.querySelector('#mines-start');
    const tray = this._wireChipTray(s, { min: 100 });
    const SIZE = 16, MINES = 4; let mines = new Set(), found = 0, bet = 0, active = false, mult = 1;
    const build = () => { grid.innerHTML = ''; for (let i = 0; i < SIZE; i++) { const c = document.createElement('button'); c.className = 'mine-cell'; c.dataset.i = i; grid.appendChild(c); } };
    build();
    const start = () => {
      bet = tray.get();
      if (!tray.ok()) { res.textContent = t('cas.min_bet'); res.style.color = '#ffb15e'; return; }
      if (!this._casinoBet(bet, coinEl)) { res.textContent = t('slot.no_coins'); res.style.color = '#ff5e6a'; return; }
      mines = new Set(); while (mines.size < MINES) mines.add(Math.floor(Math.random() * SIZE));
      found = 0; mult = 1; active = true; cash.disabled = true; build();
      res.textContent = t('cas.mines_go'); res.style.color = '#ffe94a';
      grid.querySelectorAll('.mine-cell').forEach((c) => c.addEventListener('click', () => reveal(c)));
    };
    const reveal = (c) => {
      if (!active || c.classList.contains('open')) return;
      const i = +c.dataset.i; c.classList.add('open');
      if (mines.has(i)) { c.textContent = '💥'; c.classList.add('boom'); active = false; cash.disabled = true;
        grid.querySelectorAll('.mine-cell').forEach((x) => { if (mines.has(+x.dataset.i)) x.textContent = '💣'; });
        res.textContent = t('cas.busted'); res.style.color = '#ff5e6a'; this._casLose(); return; }
      c.textContent = '💎'; found += 1; mult = +(1 + found * 0.55 + found * found * 0.06).toFixed(2);
      cash.disabled = false; res.textContent = mult + '× (' + found + ')'; res.style.color = '#4aff8f'; this.game.audio.sfx('pickup');
      this._casSpark(c, '#4aff8f'); // gem-reveal spark
      if (found >= SIZE - MINES) doCash();
    };
    const doCash = () => { if (!active && found === 0) return; if (!active) return; active = false; cash.disabled = true; const p = Math.round(bet * mult); this._casinoPay(p, coinEl, bet); res.textContent = '✦ ' + mult + '× · +⬡' + p; res.style.color = '#ffd75e'; };
    startBtn.addEventListener('click', () => { if (!active) start(); });
    cash.addEventListener('click', doCash);
  }

  // 🎫 SCRATCH — reveal 3 cells, all-match = prize (rare), house-favored
  showScratch() {
    const inner = `<div class="scratch-row" id="scratch-row"></div>
      <div class="slot-result cas-res">${t('cas.scratch_hint')}</div>
      ${this._chipTray()}
      <button class="btn cas-action" data-act="buy">${t('cas.buy_ticket')}</button>`;
    const { s, coinEl } = this._casShell(t('cas.scratch'), '🎫', inner, 'cas.desc_scratch');
    const row = s.querySelector('#scratch-row'), res = s.querySelector('.cas-res');
    const SYM = ['🍒', '🔔', '⭐', '💎', '7️⃣']; let bet = 0, cells = [], revealed = 0, target = [];
    const build = () => { row.innerHTML = ''; cells = []; for (let i = 0; i < 3; i++) { const c = document.createElement('button'); c.className = 'scratch-cell'; c.textContent = '❔'; c.dataset.i = i; row.appendChild(c); cells.push(c); c.addEventListener('click', () => scratch(c)); } };
    build();
    const scratch = (c) => {
      if (!bet || c.classList.contains('open')) return;
      const i = +c.dataset.i; c.classList.add('open'); c.textContent = SYM[target[i]]; revealed += 1;
      this.game.audio.sfx('uiClick');
      if (revealed >= 3) {
        const all = target[0] === target[1] && target[1] === target[2];
        const two = target[0] === target[1] || target[1] === target[2] || target[0] === target[2];
        if (all) { const p = bet * (target[0] === 4 ? 30 : 8); this._casinoPay(p, coinEl, bet); res.textContent = '★ +⬡' + p; res.style.color = '#ffd75e'; }
        else if (two) { const p = Math.round(bet * 0.5); this._casinoPay(p, coinEl, bet); res.textContent = '+⬡' + p; res.style.color = '#cfe8ff'; }
        else { res.textContent = t('cas.lose'); res.style.color = 'var(--text-dim)'; this._casLose(); }
        bet = 0;
      }
    };
    const tray = this._wireChipTray(s, { min: 100 });
    this.bind(s, '[data-act="buy"]', () => {
      if (bet) return; const v = tray.get();
      if (!tray.ok()) { res.textContent = t('cas.min_bet'); res.style.color = '#ffb15e'; return; }
      if (!this._casinoBet(v, coinEl)) { res.textContent = t('slot.no_coins'); res.style.color = '#ff5e6a'; return; }
      bet = v; revealed = 0;
      // house-favored: mostly non-matching triples
      const rr = Math.random();
      if (rr < 0.015) { const sy = Math.floor(Math.random() * 5); target = [sy, sy, sy]; }
      else if (rr < 0.16) { const sy = Math.floor(Math.random() * 5); let o; do { o = Math.floor(Math.random() * 5); } while (o === sy); target = [sy, sy, o].sort(() => Math.random() - 0.5); }
      else { target = [0, 1, 2].map(() => Math.floor(Math.random() * 5)); if (target[0] === target[1] && target[1] === target[2]) target[2] = (target[2] + 1) % 5; }
      build(); res.textContent = t('cas.scratch_go'); res.style.color = '#ffe94a';
    });
  }

  // ⚪ PLINKO — drop balls through pegs; 13 slots, 20× on the far edges. Multiple balls at once.
  showPlinko() {
    const inner = `<canvas id="plinko-cv" class="cas-canvas" width="360" height="360"></canvas>
      <div class="slot-result cas-res">${t('cas.plinko_hint')}</div>
      ${this._chipTray()}
      <button class="btn cas-action" data-act="drop">${t('cas.drop')}</button>`;
    const { s, coinEl } = this._casShell(t('cas.plinko'), '⚪', inner, 'cas.desc_plinko');
    const cv = s.querySelector('#plinko-cv'), ctx = cv.getContext('2d'), res = s.querySelector('.cas-res');
    const tray = this._wireChipTray(s, { min: 100 });
    const ROWS = 12, W = 360, H = 360, TOP = 42, slotY = H - 34, GAP = 26, rowH = (slotY - TOP) / ROWS;
    const MULT = [20, 8, 4, 2, 1, 0.5, 0.3, 0.5, 1, 2, 4, 8, 20];
    const colOf = (m) => m >= 20 ? '#ff2fd6' : m >= 8 ? '#ffd75e' : m >= 2 ? '#4aff8f' : m >= 1 ? '#00f0ff' : '#ff5e6a';
    const pegX = (row, i) => W / 2 + (i - row / 2) * GAP;
    let balls = [], raf = 0, running = false;
    const drawBoard = () => {
      ctx.clearRect(0, 0, W, H);
      for (let r = 0; r < ROWS; r++) for (let i = 0; i <= r; i++) {
        const x = pegX(r, i), y = TOP + r * rowH;
        ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fillStyle = 'rgba(185,215,255,0.9)'; ctx.shadowColor = '#6aa8ff'; ctx.shadowBlur = 6; ctx.fill(); ctx.shadowBlur = 0;
      }
      const sw = W / MULT.length;
      for (let i = 0; i < MULT.length; i++) {
        const c = colOf(MULT[i]);
        ctx.fillStyle = c; ctx.globalAlpha = 0.18; ctx.fillRect(i * sw + 1, slotY, sw - 2, H - slotY); ctx.globalAlpha = 1;
        ctx.strokeStyle = c; ctx.lineWidth = 1; ctx.strokeRect(i * sw + 1, slotY, sw - 2, H - slotY);
        ctx.fillStyle = c; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center'; ctx.fillText(MULT[i] + '×', i * sw + sw / 2, slotY + 17);
      }
      for (const b of balls) {
        const g = ctx.createRadialGradient(b.x - 2, b.y - 2, 1, b.x, b.y, 7); g.addColorStop(0, '#fff'); g.addColorStop(1, b.col);
        ctx.beginPath(); ctx.arc(b.x, b.y, 6, 0, 7); ctx.fillStyle = g; ctx.shadowColor = b.col; ctx.shadowBlur = 10; ctx.fill(); ctx.shadowBlur = 0;
      }
    };
    drawBoard();
    const loop = () => {
      let any = false;
      for (const b of balls) {
        if (b.settled) continue;
        any = true;
        b.y = Math.min(b.y + 4.4, slotY - 6);
        const r = Math.floor((b.y - TOP) / rowH);
        if (r >= 0 && r < ROWS && r !== b.lastRow) { b.lastRow = r; b.x += (b.path[r] ? 1 : -1) * (GAP / 2); }
      }
      drawBoard();
      if (any) raf = requestAnimationFrame(loop); else running = false;
    };
    const drop = () => {
      const bet = tray.get();
      if (!tray.ok()) { res.textContent = t('cas.min_bet'); res.style.color = '#ffb15e'; return; }
      if (!this._casinoBet(bet, coinEl)) { res.textContent = t('slot.no_coins'); res.style.color = '#ff5e6a'; return; }
      this.game.audio.sfx('uiClick');
      let rights = 0; const path = [];
      for (let r = 0; r < ROWS; r++) { const go = Math.random() < 0.5 ? 0 : 1; rights += go; path.push(go); }
      const slot = rights;
      const ball = { x: W / 2, y: TOP - 12, path, lastRow: -1, settled: false, col: colOf(MULT[slot]) };
      balls.push(ball);
      if (!running) { running = true; raf = requestAnimationFrame(loop); }
      // guaranteed settle so a throttled tab never eats the bet
      setTimeout(() => {
        const sw = W / MULT.length; ball.x = slot * sw + sw / 2; ball.y = slotY - 6; ball.settled = true; drawBoard();
        const m = MULT[slot], p = Math.round(bet * m);
        this._casinoPay(p, coinEl, bet);
        if (m >= 8) { res.textContent = '★ ' + m + '× · +⬡' + p; res.style.color = '#ffd75e'; }
        else if (m >= 1) { res.textContent = m + '× · +⬡' + p; res.style.color = '#4aff8f'; }
        else { res.textContent = m + '× · +⬡' + p; res.style.color = 'var(--text-dim)'; }
        setTimeout(() => { balls = balls.filter((x) => x !== ball); drawBoard(); }, 550);
      }, 2100);
    };
    this.bind(s, '[data-act="drop"]', drop);
    cv.addEventListener('click', drop);
  }

  // ================= 🎡 WHEEL OF FORTUNE (돌림판) — canvas, smooth spin, house-favored =========
  showWheel() {
    const SEG = [
      { m: 0, c: '#2a3550', t: '0×' }, { m: 1.5, c: '#00f0ff', t: '1.5×' }, { m: 0, c: '#2a3550', t: '0×' },
      { m: 0.5, c: '#4aff8f', t: '0.5×' }, { m: 3, c: '#ff2fd6', t: '3×' }, { m: 0, c: '#2a3550', t: '0×' },
      { m: 1.5, c: '#00f0ff', t: '1.5×' }, { m: 0.5, c: '#4aff8f', t: '0.5×' }, { m: 0, c: '#2a3550', t: '0×' },
      { m: 10, c: '#ffd75e', t: '10×' }, { m: 0, c: '#2a3550', t: '0×' }, { m: 0.5, c: '#4aff8f', t: '0.5×' },
    ];
    const WT = [10, 5, 10, 8, 2.5, 10, 5, 8, 10, 0.6, 10, 8];
    const inner = `<canvas id="wheel-cv" class="cas-canvas" width="320" height="320"></canvas>
      <div class="slot-result cas-res">${t('cas.spin_hint')}</div>
      ${this._chipTray()}
      <button class="btn cas-action" data-act="spin">${t('cas.spin_btn')}</button>`;
    const { s, coinEl } = this._casShell(t('cas.wheel'), '🎡', inner, 'cas.desc_wheel');
    const res = s.querySelector('.cas-res'), cv = s.querySelector('#wheel-cv'), ctx = cv.getContext('2d');
    const tray = this._wireChipTray(s, { min: 100 });
    const N = SEG.length, W = 320, cx = W / 2, cy = W / 2, R = 146, TAU = Math.PI * 2, TOP = -Math.PI / 2;
    let rot = 0, busy = false, raf = 0;
    const draw = () => {
      ctx.clearRect(0, 0, W, W); ctx.save(); ctx.translate(cx, cy);
      const rim = ctx.createLinearGradient(-R, -R, R, R); rim.addColorStop(0, '#ffe98a'); rim.addColorStop(0.5, '#8a6a10'); rim.addColorStop(1, '#ffd75e');
      ctx.lineWidth = 8; ctx.strokeStyle = rim; ctx.beginPath(); ctx.arc(0, 0, R + 8, 0, TAU); ctx.stroke();
      ctx.rotate(rot);
      for (let i = 0; i < N; i++) {
        const a0 = i / N * TAU, a1 = (i + 1) / N * TAU;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, R, a0, a1); ctx.closePath(); ctx.fillStyle = SEG[i].c; ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.save(); ctx.rotate((a0 + a1) / 2); ctx.translate(R * 0.64, 0); ctx.rotate(Math.PI / 2);
        ctx.fillStyle = SEG[i].m >= 10 ? '#3a2a02' : '#fff'; ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(SEG[i].t, 0, 0);
        ctx.restore();
      }
      const hub = ctx.createRadialGradient(-6, -6, 4, 0, 0, 30); hub.addColorStop(0, '#5a4718'); hub.addColorStop(1, '#181206');
      ctx.beginPath(); ctx.arc(0, 0, 28, 0, TAU); ctx.fillStyle = hub; ctx.fill(); ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '20px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🎡', 0, 1);
      ctx.restore();
      ctx.beginPath(); ctx.moveTo(cx - 12, 2); ctx.lineTo(cx + 12, 2); ctx.lineTo(cx, 26); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#ffd75e'; ctx.lineWidth = 2; ctx.fill(); ctx.stroke();
    };
    draw();
    this.bind(s, '[data-act="spin"]', () => {
      if (busy) return; const bet = tray.get();
      if (!tray.ok()) { res.textContent = t('cas.min_bet'); res.style.color = '#ffb15e'; return; }
      if (!this._casinoBet(bet, coinEl)) { res.textContent = t('slot.no_coins'); res.style.color = '#ff5e6a'; return; }
      busy = true; res.textContent = ''; this.game.audio.sfx('telegraph');
      let tot = WT.reduce((a, b) => a + b, 0), rr = Math.random() * tot, idx = 0;
      for (let i = 0; i < WT.length; i++) { rr -= WT[i]; if (rr <= 0) { idx = i; break; } }
      const start = rot % TAU;
      const target = start + TAU * 6 + (TOP - (idx + 0.5) / N * TAU - start);
      const dur = 3900, t0 = performance.now(), ease = (x) => 1 - Math.pow(1 - x, 3);
      const tick = () => { const k = Math.min(1, (performance.now() - t0) / dur); rot = start + (target - start) * ease(k); draw(); if (k < 1) raf = requestAnimationFrame(tick); };
      raf = requestAnimationFrame(tick);
      setTimeout(() => {
        cancelAnimationFrame(raf); busy = false; rot = target; draw();
        const seg = SEG[idx], pay = Math.round(bet * seg.m);
        if (seg.m >= 10) { this._casinoPay(pay, coinEl, bet); res.textContent = '★ ' + seg.t + ' ★ +⬡' + pay; res.style.color = '#ffd75e'; }
        else if (seg.m >= 1.5) { this._casinoPay(pay, coinEl, bet); res.textContent = seg.t + ' · +⬡' + pay; res.style.color = '#4aff8f'; }
        else if (seg.m > 0) { this._casinoPay(pay, coinEl, bet); res.textContent = seg.t + ' · +⬡' + pay; res.style.color = '#cfe8ff'; }
        else { res.textContent = t('slot.miss'); res.style.color = 'var(--text-dim)'; this._casLose(); }
      }, dur + 80);
    });
  }

  _slotFinish(out, meta, s, machine, resultEl, burst, bet) {
    // award
    if (out.coins) meta.data.credits += out.coins;
    if (out.rubies) meta.addRubies(out.rubies);
    if (out.shards) meta.data.petShards = (meta.data.petShards || 0) + out.shards;
    meta._topUp && meta._topUp(); meta.save();
    s.querySelector('#slot-coins').textContent = meta.displayCredits();
    s.querySelector('#slot-ru').textContent = meta.displayRubies();
    s.querySelector('#slot-sh').textContent = meta.data.petShards || 0;
    // result text + payout string
    const parts = [];
    if (out.coins) parts.push('⬡' + out.coins);
    if (out.rubies) parts.push('◆' + out.rubies);
    if (out.shards) parts.push('◈' + out.shards);
    const win = out.outcome !== 'miss';
    if (out.outcome === 'jackpot') {
      resultEl.textContent = '★ JACKPOT ★  ' + parts.join(' ');
      resultEl.style.color = '#ffd75e';
      machine.classList.add('jackpot');
      this.game.audio.sfx('bigExplode');
      this._slotBurst(burst, 60, ['#ffd75e', '#fff', '#ff2fd6', '#00f0ff']);
      // fullscreen jackpot spectacle
      this._casFlash('#ffd75e', 0.42); this._casShake(16); this._coinShower(90, true);
      this._casBigBanner('★ JACKPOT ★', out.coins ? '+⬡' + out.coins : parts.join(' '), '#ffd75e', 3);
    } else if (win) {
      resultEl.textContent = (out.outcome === 'triple' ? '✦ ' + t('slot.triple') : t('slot.pair')) + '  ' + (parts.join(' ') || '—');
      resultEl.style.color = out.outcome === 'triple' ? '#4aff8f' : '#cfe8ff';
      machine.classList.add('win');
      this.game.audio.sfx(out.outcome === 'triple' ? 'victory' : 'purchase');
      this._slotBurst(burst, out.outcome === 'triple' ? 26 : 10, out.outcome === 'triple' ? ['#4aff8f', '#ffe94a'] : ['#8aa8c0']);
      if (out.outcome === 'triple') { this._casFlash('#4aff8f', 0.18); this._casShake(8); this._coinShower(42, true); this._casBigBanner('BIG WIN', out.coins ? '+⬡' + out.coins : '', '#00f0ff', 2); }
      else { this._coinShower(16); }
    } else {
      // NEAR MISS — two 7s showing: the classic "so close" sting that pulls one more spin
      const sevens = out.symbols.filter((sy) => sy === 5).length;
      if (sevens >= 2) {
        resultEl.textContent = t('slot.nearmiss');
        resultEl.style.color = '#ffb15e';
        this._casShake(9);
        try { this.game.audio.tone({ freq: 520, endFreq: 180, type: 'sawtooth', dur: 0.5, vol: 0.16 }); } catch (e) {}
      } else {
        resultEl.textContent = t('slot.miss');
        resultEl.style.color = 'var(--text-dim)';
      }
      this._casLose();
    }
  }

  _slotBurst(container, n, colors) {
    if (!container) return;
    const W = container.clientWidth || 300, H = container.clientHeight || 200;
    for (let i = 0; i < n; i++) {
      const el = document.createElement('div');
      const c = colors[i % colors.length];
      el.style.cssText = `position:absolute;left:${W / 2}px;top:${H / 2}px;width:8px;height:12px;background:${c};box-shadow:0 0 8px ${c};pointer-events:none;border-radius:2px`;
      container.appendChild(el);
      const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 140;
      el.animate([{ transform: 'translate(0,0) rotate(0deg)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d + 60}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }],
        { duration: 900 + Math.random() * 700, easing: 'cubic-bezier(0.2,0.7,0.3,1)', fill: 'forwards' }).onfinish = () => el.remove();
    }
  }

  // ---------- PROTOCOL ARCHIVE (card compendium) ----------
  showArchive() {
    // full ladder: 전설(legendary) > 신화(mythic) > epic > rare > common
    const rarOrder = { legendary: 0, mythic: 1, epic: 2, rare: 3, common: 4 };
    const RAR_STYLE = {
      legendary: { col: '#ff3b5c', border: 'rgba(255,59,92,0.75)', label: t('rar.legendary'), extra: 'box-shadow:0 0 18px rgba(255,59,92,0.25);background:linear-gradient(160deg,rgba(40,6,14,0.5),rgba(0,0,0,0.2))' },
      mythic: { col: '#ffd75e', border: 'rgba(255,215,94,0.7)', label: t('rar.mythic'), extra: 'box-shadow:0 0 14px rgba(255,215,94,0.2);background:linear-gradient(160deg,rgba(40,32,4,0.45),rgba(0,0,0,0.2))' },
      epic: { col: 'var(--neon-magenta)', border: 'rgba(255,47,214,0.5)', label: 'EPIC', extra: '' },
      rare: { col: 'var(--neon-cyan)', border: 'rgba(0,240,255,0.5)', label: 'RARE', extra: '' },
      common: { col: 'var(--text-dim)', border: 'var(--panel-border)', label: 'COMMON', extra: '' },
    };
    const sections = Object.keys(CATEGORIES).map((catKey) => {
      const cat = CATEGORIES[catKey];
      const cards = UPGRADES.filter((u) => u.cat === catKey)
        .sort((a, b) => rarOrder[a.rarity] - rarOrder[b.rarity])
        .map((u) => {
          const rs = RAR_STYLE[u.rarity] || RAR_STYLE.common;
          return `
          <div class="meta-node" style="cursor:default;border-color:${rs.border};${rs.extra}">
            <div class="mn-name">${u.icon} ${L(u.name)}
              <span class="mn-level" style="color:${rs.col};${u.rarity === 'legendary' ? 'text-shadow:0 0 8px rgba(255,59,92,0.8)' : u.rarity === 'mythic' ? 'text-shadow:0 0 8px rgba(255,215,94,0.7)' : ''}">${rs.label}</span>
            </div>
            <div class="mn-desc">${L(u.desc)}</div>
            <div class="mn-cost" style="color:${cat.color}">${L(cat.name)} · ${t('archive.max')} ${u.max}</div>
          </div>`;
        }).join('');
      return `<div class="mono" style="color:${cat.color};font-size:13px;letter-spacing:0.25em;margin:18px 0 10px;text-shadow:0 0 8px ${cat.color}">
          ■ ${L(cat.name)}</div>
        <div class="meta-grid">${cards}</div>`;
    }).join('');
    const s = this.screen('screen-archive', `
      <div class="panel" style="width:min(920px,94vw)">
        <h2>${t('archive.title')}</h2>
        <div class="hint" style="margin:0 0 4px">${t('archive.hint')} (${UPGRADES.length})</div>
        ${sections}
        <div style="text-align:center;margin-top:20px">
          <button class="btn small" data-act="back">${t('menu.back')}</button>
        </div>
      </div>
    `);
    this.bind(s, '.btn', () => this.showMenu());
  }

  // ---------- ACCOUNT: login / ranking / admin ----------
  showLogin(errorKey) {
    const s = this.screen('screen-login', `
      <div class="panel" style="text-align:center;min-width:min(460px,92vw)">
        <h2>${t('login.title')}</h2>
        ${errorKey ? `<div class="mono" style="color:var(--neon-red);font-size:13px;margin-bottom:12px">${t(errorKey)}</div>` : ''}
        <div style="display:flex;flex-direction:column;gap:10px;max-width:300px;margin:0 auto 16px">
          <input id="login-id" class="mono" maxlength="16" placeholder="${t('login.id')}"
            style="background:rgba(0,240,255,0.05);border:1px solid var(--panel-border);color:#fff;padding:12px;font-size:15px;outline:none;text-align:center">
          <input id="login-pw" class="mono" type="password" maxlength="32" placeholder="${t('login.pw')}"
            style="background:rgba(0,240,255,0.05);border:1px solid var(--panel-border);color:#fff;padding:12px;font-size:15px;outline:none;text-align:center">
        </div>
        <button class="btn" data-act="login">${t('login.login')}</button>
        <button class="btn" data-act="register">${t('login.register')}</button>
        <div class="hint" style="margin-top:14px">${t('login.note')}</div>
        <button class="btn small" style="margin-top:10px" data-act="back">${t('menu.back')}</button>
      </div>
    `);
    const idI = s.querySelector('#login-id'), pwI = s.querySelector('#login-pw');
    [idI, pwI].forEach((inp) => inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') s.querySelector('[data-act="login"]').click();
    }));
    this.bind(s, '.btn', async (b) => {
      const act = b.dataset.act;
      if (act === 'back') { this.showMenu(); return; }
      const res = await this.game.doLogin(idI.value, pwI.value, act === 'register');
      if (!res.ok) this.showLogin('login.err_' + res.err);
    });
  }

  // ---------- PROFILE CARD — who you are, at a glance ----------
  showProfile() {
    const meta = this.game.meta;
    const acc = this.game.accounts;
    const me = acc.current();
    const info = meta.accountXpInfo();
    const st = meta.data.stats;
    const title = me ? (acc.titleOf(me) || '') : '';
    const petId = meta.currentPet();
    const pet = petId && PETS.find((p) => p.id === petId);
    const stat = (label, v) => `<div class="srow"><span class="k">${label}</span><span class="v mono">${v}</span></div>`;
    const s = this.screen('screen-profile', `
      <div class="panel" style="width:min(560px,94vw)">
        <h2>🪪 ${t('profile.title')}</h2>
        <div style="display:flex;align-items:center;gap:18px;margin:14px 0;padding:16px;border:1px solid rgba(0,240,255,0.2);background:rgba(0,0,0,0.3)">
          <div style="text-align:center">
            <canvas id="pf-pet" width="72" height="60"></canvas>
            <div class="mono" style="font-size:9px;color:var(--text-dim)">${pet ? L(pet.name) : t('pets.none')}</div>
          </div>
          <div style="flex:1;text-align:left">
            <div style="font-size:22px;font-weight:700;letter-spacing:0.06em;color:#fff">${me || t('profile.guest')}
              ${title ? `<span style="color:#ffd75e;font-size:12px;margin-left:8px">⟨ ${title} ⟩</span>` : ''}
              ${acc.isAdmin() ? '<span style="margin-left:6px">👑</span>' : ''}</div>
            <div class="mono" style="color:var(--neon-cyan);font-size:13px;margin-top:6px">LV ${info.lv}</div>
            <div style="height:8px;background:rgba(255,255,255,0.08);margin-top:6px;position:relative">
              <div style="position:absolute;inset:0;width:${Math.round(info.frac * 100)}%;background:linear-gradient(90deg,var(--neon-cyan),#4aff8f);box-shadow:0 0 10px rgba(0,240,255,0.5)"></div>
            </div>
            <div class="mono" style="font-size:9px;color:var(--text-dim);margin-top:4px">${info.xp - info.cur} / ${info.next - info.cur} XP</div>
          </div>
        </div>
        <div class="stats-table">
          ${stat(t('profile.best_sector'), 'S' + (st.bestSector || 0))}
          ${stat(t('profile.victories'), st.victories || 0)}
          ${stat(t('profile.kills'), (st.kills || 0).toLocaleString())}
          ${stat(t('profile.dashes'), (st.dashes || 0).toLocaleString())}
          ${stat(t('profile.pets'), (meta.data.pets || []).length + ' / ' + PETS.filter((p) => !p.adminOnly).length)}
          ${stat(t('profile.trials'), (meta.data.trials || []).length + ' / 3')}
        </div>
        <button class="btn small" data-act="back" style="margin-top:16px">${t('menu.back')}</button>
      </div>
    `);
    if (pet) {
      const c = s.querySelector('#pf-pet');
      const tick = () => {
        if (!document.body.contains(c)) return;
        const g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        drawPet(g, pet, c.width / 2, c.height / 2, performance.now() / 1000, 0);
        requestAnimationFrame(tick);
      };
      tick();
    }
    this.bind(s, '[data-act="back"]', () => this.showCategory('records'));
  }

  // '?' event — a stranger's offer, rendered as a choice card
  showEventChoice(ev, onPick) {
    const s = this.screen('screen-event', `
      <div class="panel" style="max-width:min(480px,94vw);text-align:center">
        <div style="font-size:44px;margin:6px 0;animation:neonHum 2.6s ease-in-out infinite">${ev.icon}</div>
        <h2 style="color:#c084fc;text-shadow:0 0 12px rgba(192,132,252,0.6)">${ev.name}</h2>
        <div style="color:var(--text-dim);font-size:13px;line-height:1.6;margin:10px 0 18px">${ev.desc}</div>
        ${ev.choices.map((c, i) => `<button class="btn small" data-ev="${i}" style="min-width:240px;${i === 0 ? 'border-color:#c084fc;color:#c084fc' : ''}">${c.label}</button>`).join('')}
      </div>
    `);
    s.querySelectorAll('[data-ev]').forEach((b) => b.addEventListener('click', () => {
      this.game.audio.sfx('uiClick');
      onPick(ev.choices[+b.dataset.ev]);
    }));
  }

  showRanking() {
    const acc = this.game.accounts;
    const me = acc.current();
    // live global board: local + imported entries, then realtime records from the
    // broker merge in as they arrive (retained → full board within a second or two)
    this._rankLive = new Map();
    const buildRows = () => {
      const byId = new Map();
      for (const e of acc.leaderboard()) byId.set(e.id, e);
      for (const [id, e] of this._rankLive) {
        const prev = byId.get(id);
        if (!prev || (e.score || 0) > (prev.score || 0)) byId.set(id, { ...e, source: 'live' });
      }
      const board = [...byId.values()].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 100);
      return board.length ? board.map((e, i) => {
        const isAdminRow = e.id === 'admin';
        if (isAdminRow) {
          // the Administrator's row is a shrine — crowned, golden, shimmering
          return `<div class="srow admin-rank-row">
            <span class="k" style="color:#ffd75e;text-shadow:0 0 10px rgba(255,215,94,0.8)">
              <span style="display:inline-block;animation:neonHum 2s ease-in-out infinite">👑</span>
              ${i + 1}. ${e.id.toUpperCase()} <span style="color:#fff6d5;font-size:9px;letter-spacing:0.2em">«${t('rank.administrator')}»</span>${e.id === me ? ' ★' : ''}</span>
            <span class="v mono" style="font-size:12px;color:#ffd75e">${(e.score || 0).toLocaleString()} · S${e.bestSector || 0} · ${e.kills || 0}K ✦</span>
          </div>`;
        }
        return `
      <div class="srow" style="${e.id === me ? 'background:rgba(0,240,255,0.07)' : ''}">
        <span class="k" style="color:${i < 3 ? ['#ffd700', '#e2e8f0', '#cd7f32'][i] : 'var(--text)'}">
          ${i + 1}. ${e.id}${e.title ? ` <span style="color:#ffd700;font-size:9px">«${e.title}»</span>` : ''}${e.id === me ? ' ★' : ''}${e.source === 'imported' ? ' ⇣' : ''}${e.source === 'live' ? ' <span style="color:#4aff8f;font-size:9px">●</span>' : ''}</span>
        <span class="v mono" style="font-size:12px">${(e.score || 0).toLocaleString()} · S${e.bestSector || 0} · ${e.kills || 0}K</span>
      </div>`;
      }).join('') : `<div class="hint">${t('rank.empty')}</div>`;
    };
    const rows = buildRows();
    const s = this.screen('screen-ranking', `
      <div class="panel" style="min-width:min(560px,94vw)">
        <h2>${t('rank.title')}</h2>
        <div class="mono" style="font-size:10px;letter-spacing:0.2em;margin-top:4px"><span id="rank-live-dot">●</span> <span id="rank-live-txt"></span></div>
        <div class="stats-table" style="min-width:auto">${rows}</div>
        <div style="text-align:center;margin-top:18px">
          <button class="btn small" data-act="export">⇡ ${t('rank.export')}</button>
          <button class="btn small" data-act="import">⇣ ${t('rank.import')}</button>
          <button class="btn small" data-act="back">${t('menu.back')}</button>
        </div>
        <div class="hint" style="margin-top:10px">${t('rank.note')}</div>
        <input type="file" id="rank-file" accept=".txt" style="display:none">
      </div>
    `);
    // realtime updates — whenever anyone anywhere finishes a run, the board refreshes
    const tableEl = s.querySelector('.stats-table');
    if (this._rankStop) this._rankStop();
    let rankRedraw = null;
    const liveDot = s.querySelector('#rank-live-dot');
    const liveTxt = s.querySelector('#rank-live-txt');
    const paintLive = () => {
      if (!document.body.contains(liveDot)) return;
      const on = LiveSync.status() === 'on';
      liveDot.style.color = on ? '#4aff8f' : '#ff5555';
      liveDot.style.textShadow = on ? '0 0 8px #4aff8f' : 'none';
      liveTxt.textContent = on ? t('live.on') : t('live.off');
      liveTxt.style.color = on ? '#4aff8f' : 'var(--text-dim)';
      setTimeout(paintLive, 1500);
    };
    paintLive();
    this._rankStop = LiveSync.collect('rank', (rec) => {
      if (!rec || !rec.id || !(rec.score > 0)) return;
      const prev = this._rankLive.get(rec.id);
      if (!prev || (rec.score || 0) >= (prev.score || 0)) this._rankLive.set(rec.id, rec);
      if (!rankRedraw) rankRedraw = setTimeout(() => {
        rankRedraw = null;
        if (document.body.contains(tableEl)) tableEl.innerHTML = buildRows();
      }, 300);
    });
    const fileInput = s.querySelector('#rank-file');
    fileInput.addEventListener('change', () => {
      const f = fileInput.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        const n = acc.importRankingsText(reader.result);
        this.game.audio.sfx(n > 0 ? 'purchase' : 'denied');
        this.showRanking();
      };
      reader.readAsText(f);
    });
    this.bind(s, '.btn', (b) => {
      const act = b.dataset.act;
      if (act === 'back') { if (this._rankStop) { this._rankStop(); this._rankStop = null; } this.showCategory('records'); return; }
      else if (act === 'export') {
        const blob = new Blob([acc.exportRankingsText()], { type: 'text/plain' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'neon-protocol-rankings.txt';
        a.click();
        URL.revokeObjectURL(a.href);
      } else if (act === 'import') fileInput.click();
    });
  }

  // generic post-mode results screen (Core Defense, future modes)
  showModeResult(title, lines, onBack) {
    const s = this.screen('screen-result', `
      <div class="panel" style="min-width:min(420px,90vw);text-align:center">
        <h2 style="color:#00f0ff;text-shadow:0 0 12px rgba(0,240,255,0.5)">${title}</h2>
        <div class="stats-table" style="margin:16px auto;min-width:auto">
          ${lines.map(([k, v]) => `<div class="srow"><span class="k">${k}</span><span class="v" style="color:#ffe94a">${v}</span></div>`).join('')}
        </div>
        <button class="btn" data-act="back">${t('menu.back')}</button>
      </div>`);
    this.bind(s, '[data-act="back"]', () => { if (onBack) onBack(); else this.showMenu(); });
  }

  showAdmin() {
    const acc = this.game.accounts;
    if (!acc.isAdmin()) { this.showMenu(); return; }
    const st = acc.adminStats();
    const fmt = (iso) => iso ? iso.slice(0, 10) : '—';
    const rows = st.users.length ? st.users.map((u) => `
      <div class="srow" style="align-items:center;flex-wrap:wrap;gap:4px 0">
        <span class="k" style="flex:1;min-width:180px">${u.id}${u.stats && u.stats.title ? ` <span style="color:#ffd700;font-size:9px">«${u.stats.title}»</span>` : ''}${u.source === 'imported' ? ' <span style="color:#c084fc;font-size:9px">(가져옴)</span>' : ''}<br><span style="font-size:10px;color:var(--text-dim)">${t('admin.joined')} ${fmt(u.created)} · ${t('admin.logins')} ${u.logins} · S${u.stats.bestSector || 0}/${u.stats.kills || 0}K</span></span>
        <span class="v" style="display:flex;gap:5px;flex-wrap:wrap">
          <button class="toggle-btn" data-grant="${u.id}" ${u.source === 'imported' ? 'disabled style="opacity:0.3;min-width:auto;padding:4px 7px;font-size:10px"' : 'style="min-width:auto;padding:4px 7px;font-size:10px"'}>${t('admin.reward')}</button>
          <button class="toggle-btn" data-title="${u.id}" ${u.source === 'imported' ? 'disabled style="opacity:0.3;min-width:auto;padding:4px 7px;font-size:10px"' : 'style="min-width:auto;padding:4px 7px;font-size:10px;border-color:rgba(255,215,0,0.5)"'}>${t('admin.title_btn')}</button>
          <button class="toggle-btn" data-pw="${u.id}" ${u.source === 'imported' ? 'disabled style="opacity:0.3;min-width:auto;padding:4px 7px;font-size:10px"' : 'style="min-width:auto;padding:4px 7px;font-size:10px;border-color:rgba(0,240,255,0.5)"'}>🔑</button>
          <button class="toggle-btn" data-max="${u.id}" ${u.source === 'imported' ? 'disabled style="opacity:0.3;min-width:auto;padding:4px 7px;font-size:10px"' : 'style="min-width:auto;padding:4px 7px;font-size:10px;border-color:rgba(255,215,94,0.6)"'}>★</button>
          <button class="toggle-btn" data-del="${u.id}" ${u.source === 'imported' ? 'disabled style="opacity:0.3;min-width:auto;padding:4px 7px;font-size:10px"' : 'style="min-width:auto;padding:4px 7px;font-size:10px;border-color:rgba(255,59,92,0.5)"'}>✕</button>
        </span>
      </div>`).join('') : `<div class="hint">${t('admin.nousers')}</div>`;
    const s = this.screen('screen-admin', `
      <div class="panel" style="min-width:min(680px,94vw)">
        <h2 style="color:#ffd700;text-shadow:0 0 12px rgba(255,215,0,0.5)">⚙ ${t('admin.title')}</h2>
        <div class="mono" style="display:flex;gap:20px;justify-content:center;margin-bottom:8px;font-size:13px;flex-wrap:wrap">
          <span>${t('admin.total')}: <b id="admin-total-b" style="color:#fff">${st.total}</b></span>
          <span>${t('admin.week')}: <b style="color:#4aff8f">+${st.recentSignups}</b></span>
          <span>${t('admin.logins')}: <b style="color:#00f0ff">${st.totalLogins}</b></span>
          <span>${t('admin.online_now')}: <b id="admin-online-b" style="color:#ffd75e">–</b></span>
          ${st.imported ? `<span>가져온 계정: <b style="color:#c084fc">${st.imported}</b></span>` : ''}
        </div>
        <div class="mono" style="color:#c084fc;font-size:12px;letter-spacing:0.2em;margin:2px 0 6px">▸ ${t('admin.recent_reg')}</div>
        <div id="admin-recent" class="mono" style="text-align:left;font-size:11px;color:#8aa8c0;background:rgba(0,0,0,0.35);border:1px solid rgba(192,132,252,0.2);padding:6px 10px;min-height:22px;max-height:74px;overflow-y:auto;line-height:1.7">–</div>
        <div class="mono" style="color:#4aff8f;font-size:12px;letter-spacing:0.2em;margin:4px 0 6px">▸ ${t('admin.live')}</div>
        <div id="admin-live" class="mono" style="text-align:left;font-size:11px;color:#8aa8c0;background:rgba(0,0,0,0.35);border:1px solid rgba(0,240,255,0.15);padding:8px 10px;min-height:40px;max-height:150px;overflow-y:auto;line-height:1.7">${t('admin.live_wait')}</div>
        <div class="mono" style="color:#ffd75e;font-size:12px;letter-spacing:0.2em;margin:14px 0 6px">▸ ${t('admin.dm_title')}</div>
        <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap">
          <input id="dm-target" class="mono" placeholder="${t('admin.dm_target')}" style="flex:0 0 130px;background:rgba(0,0,0,0.4);border:1px solid rgba(255,215,94,0.3);color:#fff;padding:8px 10px;font-size:12px">
          <input id="dm-text" class="mono" maxlength="140" placeholder="${t('admin.dm_ph')}" style="flex:1;min-width:180px;background:rgba(0,0,0,0.4);border:1px solid rgba(255,215,94,0.3);color:#fff;padding:8px 10px;font-size:12px">
          <button class="toggle-btn" id="dm-send" style="border-color:#ffd75e;color:#ffd75e;min-width:auto;padding:8px 16px">📩 ${t('admin.dm_send')}</button>
        </div>
        <div class="mono" style="color:#ffd75e;font-size:12px;letter-spacing:0.2em;margin:14px 0 6px">▸ ${t('admin.regfeed')} <span id="admin-reg-count" style="color:#fff"></span></div>
        <div id="admin-reg" class="mono" style="text-align:left;font-size:11px;color:#8aa8c0;background:rgba(0,0,0,0.35);border:1px solid rgba(255,215,94,0.18);padding:8px 10px;min-height:34px;max-height:130px;overflow-y:auto;line-height:1.7">${t('admin.live_wait')}</div>
        <div class="mono" style="color:#4aff8f;font-size:12px;letter-spacing:0.2em;margin:14px 0 6px">▸ ${t('admin.accounts')}</div>
        <div class="hint" style="margin:0 0 10px">${t('admin.note')}</div>
        <div class="stats-table" style="min-width:auto">${rows}</div>
        <div style="text-align:center;margin-top:18px">
          <button class="btn small" data-act="grantall" style="border-color:rgba(255,215,94,0.6)">⬡ ${t('admin.grant_all')}</button>
          <button class="btn small" data-act="announce" style="border-color:rgba(255,215,94,0.6)">📢 ${t('admin.announce')}</button>
          <button class="btn small" data-act="selfgrant">👑 ${t('admin.selfgrant')}</button>
          <button class="btn small" data-act="import">⇣ ${t('rank.import')}</button>
          <button class="btn small" data-act="back">${t('menu.back')}</button>
        </div>
        <input type="file" id="admin-file" accept=".txt" style="display:none">
      </div>
    `);
    // ---- realtime signup / presence feed (retained records + live events) ----
    const regEl = s.querySelector('#admin-reg');
    const regCountEl = s.querySelector('#admin-reg-count');
    const regMap = new Map();
    // seed with local accounts so the list is never empty
    for (const u of st.users) if (u.source !== 'imported') regMap.set(u.id, { id: u.id, created: u.created, seen: u.lastLogin ? Date.parse(u.lastLogin) : 0, ev: 'local' });
    const ago = (ts) => {
      if (!ts) return '—';
      const m = Math.floor((Date.now() - ts) / 60000);
      if (m < 1) return t('admin.justnow');
      if (m < 60) return m + t('admin.minago');
      if (m < 1440) return Math.floor(m / 60) + t('admin.hrago');
      return Math.floor(m / 1440) + t('admin.dayago');
    };
    const totalB = s.querySelector('#admin-total-b');
    const renderReg = () => {
      if (!document.body.contains(regEl)) return;
      const list = [...regMap.values()].sort((a, b) => (b.seen || 0) - (a.seen || 0));
      regCountEl.textContent = `(${list.length})`;
      // the headline "total" now reflects the GLOBAL registry (every device), not just this browser
      if (totalB) totalB.textContent = String(list.length);
      regEl.innerHTML = list.slice(0, 60).map((r) => {
        const evCol = r.ev === 'signup' ? '#4aff8f' : r.ev === 'login' ? '#00f0ff' : 'var(--text-dim)';
        const evTxt = r.ev === 'signup' ? t('admin.ev_signup') : r.ev === 'login' ? t('admin.ev_login') : '';
        const btn = (d, label, col) => `<button class="reg-act" data-${d}="${r.id}" style="min-width:auto;padding:1px 6px;font-size:10px;margin-left:4px;background:rgba(0,0,0,0.4);border:1px solid ${col};color:${col};cursor:pointer">${label}</button>`;
        return `<div style="display:flex;align-items:center;flex-wrap:wrap;gap:2px">● <b style="color:#fff">${r.id}</b> ${evTxt ? `<span style="color:${evCol}">${evTxt}</span>` : ''} <span style="color:var(--text-dim)">· ${ago(r.seen)} · ${(r.created || '').slice(0, 10) || '—'}</span>${btn('rgrant', '💰', '#ffd75e')}${btn('rtitle', '🏷', 'rgba(255,215,0,0.7)')}${btn('rdm', '📩', '#00f0ff')}</div>`;
      }).join('') || t('admin.live_none');
    };
    renderReg();
    // remote actions: reach ANY globally-registered user cross-device via LiveSync cmd
    regEl.addEventListener('click', (e) => {
      const gEl = e.target.closest('[data-rgrant]');
      const tEl = e.target.closest('[data-rtitle]');
      const dEl = e.target.closest('[data-rdm]');
      if (gEl) {
        const id = gEl.dataset.rgrant;
        const r = +window.prompt(`◆ Rubies → ${id}`, '20'); if (Number.isNaN(r)) return;
        const c = +window.prompt(`⬡ Credits → ${id}`, '500'); if (Number.isNaN(c)) return;
        acc.adminGrant(id, r || 0, c || 0);
        this.game.audio.sfx('unlock'); this.game.announce(`💰 → ${id}`, '#ffd75e');
      } else if (tEl) {
        const id = tEl.dataset.rtitle;
        const val = window.prompt(t('admin.title_prompt') + ' (' + id + ')', acc.titleOf(id));
        if (val !== null) { acc.adminSetTitle(id, val); this.game.audio.sfx('purchase'); this.game.announce(`🏷 → ${id}`, '#ffd75e'); }
      } else if (dEl) {
        const id = dEl.dataset.rdm;
        const txt = window.prompt(`📩 → ${id}`, '');
        if (txt) { acc.adminSendDm(id, txt); this.game.audio.sfx('unlock'); this.game.announce(`📩 → ${id}`, '#ffd75e'); }
      }
    });
    const dmSend = s.querySelector('#dm-send');
    if (dmSend) dmSend.addEventListener('click', () => {
      const target = (s.querySelector('#dm-target').value || '').trim().toLowerCase() || 'all';
      const text = s.querySelector('#dm-text').value || '';
      if (this.game.accounts.adminSendDm(target, text)) {
        this.game.audio.sfx('unlock');
        s.querySelector('#dm-text').value = '';
        this.game.announce(`📩 → ${target}`, '#ffd75e');
      } else this.game.audio.sfx('denied');
    });
    // live "online now" — reuse the always-on world-chat presence (no extra network)
    const onlineB = s.querySelector('#admin-online-b');
    const syncOnline = () => { if (document.body.contains(onlineB)) { onlineB.textContent = ((this.game.chat && this.game.chat.peers.size) || 0) + 1; setTimeout(syncOnline, 3000); } };
    syncOnline();
    // recent-signup feed with time-ago, newest first
    const recentEl = s.querySelector('#admin-recent');
    const renderRecent = () => {
      if (!document.body.contains(recentEl)) return;
      const rows = [...regMap.values()].filter((r) => r.seen).sort((a, b) => (b.seen || 0) - (a.seen || 0)).slice(0, 6);
      if (!rows.length) { recentEl.textContent = '–'; return; }
      const ago = (ts) => { const m = Math.round((Date.now() - ts) / 60000); return m < 1 ? 'now' : m < 60 ? m + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd'; };
      recentEl.innerHTML = rows.map((r) => `<div>▸ <b style="color:#fff">${String(r.id).replace(/[<>&]/g, '')}</b> <span style="color:var(--text-dim)">· ${ago(r.seen)}</span></div>`).join('');
    };
    if (this._regStop) this._regStop();
    this._regStop = LiveSync.collect('reg', (rec) => {
      if (!rec || !rec.id) return;
      const prev = regMap.get(rec.id);
      if (!prev || (rec.seen || 0) >= (prev.seen || 0)) regMap.set(rec.id, rec);
      renderReg();
      renderRecent();
    });
    renderRecent();

    // ---- live game monitor (subscribes while this screen is open) ----
    const liveEl = s.querySelector('#admin-live');
    this.game.startAdminWatch((beacons) => {
      if (!document.body.contains(liveEl)) return;
      if (!beacons.length) { liveEl.innerHTML = t('admin.live_none'); return; }
      liveEl.innerHTML = beacons.map((b) => {
        let detail;
        if (b.mode === 'SOLO') detail = `S${b.sector} W${b.wave} · Lv${b.level} · ${b.kills}K · HP${b.hp}`;
        else if (b.mode === 'CO-OP') detail = `room ${b.room} · W${b.wave} · ${b.alive}/${b.players} alive · Lv${b.lvl}`;
        else if (b.mode === 'PVP') detail = `room ${b.room} · R${b.round} · ${b.score}`;
        else detail = `W${b.wave || 0}`;
        return `<div>● <b style="color:#fff">${b.name}</b> <span style="color:#ff5e8a">[${b.mode}]</span> ${detail}</div>`;
      }).join('');
    });
    const fileInput = s.querySelector('#admin-file');
    fileInput.addEventListener('change', () => {
      const f = fileInput.files[0]; if (!f) return;
      const reader = new FileReader();
      reader.onload = () => { acc.importRankingsText(reader.result); this.game.audio.sfx('purchase'); this.showAdmin(); };
      reader.readAsText(f);
    });
    s.querySelectorAll('[data-grant]').forEach((b) => b.addEventListener('click', () => {
      this.showAdminGrant(b.dataset.grant);
    }));
    s.querySelectorAll('[data-title]').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.title;
      const cur = acc.titleOf(id);
      const val = window.prompt(t('admin.title_prompt') + ' (' + id + ')', cur);
      if (val !== null) { acc.adminSetTitle(id, val); this.game.audio.sfx('purchase'); this.showAdmin(); }
    }));
    s.querySelectorAll('[data-pw]').forEach((b) => b.addEventListener('click', async () => {
      const id = b.dataset.pw;
      const val = window.prompt(t('admin.pw_prompt') + ' (' + id + ')');
      if (val === null) return;
      const ok = await acc.adminSetPassword(id, val);
      this.game.audio.sfx(ok ? 'purchase' : 'denied');
      if (!ok) window.alert(t('admin.pw_bad'));
    }));
    s.querySelectorAll('[data-max]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.armed) { acc.adminMaxUser(b.dataset.max); this.game.audio.sfx('unlock'); this.showAdmin(); }
      else { b.dataset.armed = '1'; b.textContent = '★?'; }
    }));
    s.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.armed) { acc.adminDeleteUser(b.dataset.del); this.game.audio.sfx('denied'); this.showAdmin(); }
      else { b.dataset.armed = '1'; b.textContent = '⚠'; }
    }));
    this.bind(s, '.btn', (b) => {
      if (b.dataset.act === 'selfgrant') {
        this.game.adminUnlockAll();
        this.game.audio.sfx('unlock');
        this.showAdmin();
      } else if (b.dataset.act === 'grantall') {
        const r = +window.prompt('◆ Rubies (전체 지급)', '10');
        if (Number.isNaN(r)) return;
        const c = +window.prompt('⬡ Credits (전체 지급)', '200');
        if (Number.isNaN(c)) return;
        const n = acc.adminGrantAll(r || 0, c || 0);
        this.game.audio.sfx('unlock');
        window.alert(`${n}명에게 지급 완료 — ◆${r || 0} / ⬡${c || 0}`);
        this.showAdmin();
      } else if (b.dataset.act === 'announce') {
        const cur = (acc.announcement() && acc.announcement().text) || '';
        const val = window.prompt(t('admin.announce_hint'), cur);
        if (val === null) return;
        acc.adminSetAnnouncement(val);
        this.game.audio.sfx('purchase');
        this.showAdmin();
      } else if (b.dataset.act === 'import') { fileInput.click(); }
      else { this.game.stopAdminWatch(); if (this._regStop) { this._regStop(); this._regStop = null; } this.showMenu(); }
    });
  }

  // admin: choose a custom reward amount for a user
  showAdminGrant(id) {
    const acc = this.game.accounts;
    const s = this.screen('screen-admingrant', `
      <div class="panel" style="text-align:center;min-width:min(420px,90vw)">
        <h2 style="color:#ffd700">${t('admin.reward_title')}</h2>
        <div class="mono" style="color:#fff;margin-bottom:14px">${id}</div>
        <div style="display:flex;flex-direction:column;gap:8px;max-width:260px;margin:0 auto">
          <label class="mono" style="font-size:12px;text-align:left;color:#ff5e8a">◆ Rubies
            <input id="gr-rubies" type="number" value="10" style="width:100%;background:rgba(255,94,138,0.08);border:1px solid var(--panel-border);color:#fff;padding:8px;margin-top:3px"></label>
          <label class="mono" style="font-size:12px;text-align:left;color:var(--neon-yellow)">⬡ Coins
            <input id="gr-coins" type="number" value="500" style="width:100%;background:rgba(255,233,74,0.08);border:1px solid var(--panel-border);color:#fff;padding:8px;margin-top:3px"></label>
        </div>
        <div style="margin-top:16px">
          <button class="btn small" data-act="give">${t('admin.reward_give')}</button>
          <button class="btn small" data-act="back">${t('menu.back')}</button>
        </div>
        <div id="gr-status" class="mono" style="font-size:11px;color:var(--neon-green);margin-top:8px"></div>
      </div>
    `);
    s.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
    this.bind(s, '.btn', (b) => {
      if (b.dataset.act === 'give') {
        const r = parseInt(s.querySelector('#gr-rubies').value, 10) || 0;
        const c = parseInt(s.querySelector('#gr-coins').value, 10) || 0;
        const ok = acc.adminGrant(id, r, c);
        this.game.audio.sfx(ok ? 'purchase' : 'denied');
        s.querySelector('#gr-status').textContent = ok ? t('admin.reward_done') : t('admin.reward_fail');
      } else this.showAdmin();
    });
  }

  // ---------- CO-OP: menu / lobby / offer / result ----------
  diagBlock(diag) {
    if (!diag || !diag.length) return '';
    return `<div class="mono" id="coop-diag" style="text-align:left;font-size:10.5px;color:#6d8aa5;background:rgba(0,0,0,0.35);
      border:1px solid rgba(0,240,255,0.15);padding:8px 10px;margin:12px auto 0;max-width:440px;max-height:120px;overflow-y:auto;line-height:1.6">
      ${diag.map((l) => `<div>› ${l}</div>`).join('')}</div>`;
  }

  showCoopMenu(errorMsg, diag) {
    const s = this.screen('screen-coopmenu', `
      <div class="panel" style="text-align:center;min-width:min(560px,92vw)">
        <h2 style="color:#ff5e8a;text-shadow:0 0 12px rgba(255,94,138,0.6)">${t('coop.title')}</h2>
        <div class="hint" style="margin:0 0 12px">${t('coop.subtitle')}</div>
        ${errorMsg ? `<div class="mono" style="color:var(--neon-red);font-size:13px;margin-bottom:14px">${errorMsg}</div>` : ''}
        <div style="display:flex;gap:8px;justify-content:center;align-items:center;margin:0 auto 14px;max-width:320px">
          <span class="mono" style="font-size:12px;color:var(--text-dim)">${t('coop.nick')}</span>
          <input id="coop-nick" class="mono" maxlength="14" placeholder="${t('coop.nick_ph')}" ${this.game.accounts.current() ? 'disabled' : ''}
            style="flex:1;background:rgba(0,240,255,0.05);border:1px solid var(--panel-border);color:#fff;padding:9px;font-size:14px;text-align:center;outline:none">
        </div>
        <!-- PRIMARY: one-button auto matchmaking -->
        <button class="btn" data-act="quick" style="border-color:#4aff8f;color:#4aff8f;box-shadow:0 0 16px rgba(74,255,143,0.2)">⚡ ${t('mm.quick')}</button>
        <button class="btn small" data-act="quickpvp" style="border-color:rgba(192,132,252,0.5);color:#c084fc">⚔ ${t('mm.quick_pvp')}</button>
        <div class="hint" style="margin:6px 0 4px">${t('mm.hint')}</div>
        <div class="hint" style="margin:0 0 12px;color:#4aff8f">👥 ${t('friend.menu_hint')}</div>
        <!-- SECONDARY: private room by code -->
        <div style="display:flex;gap:8px;justify-content:center;align-items:center;margin:0 auto 8px;max-width:320px">
          <input id="coop-code-input" class="mono" maxlength="6" placeholder="${t('coop.enter_code')}"
            style="flex:1;background:rgba(0,240,255,0.05);border:1px solid var(--panel-border);color:#fff;
            padding:11px;font-size:15px;letter-spacing:0.35em;text-align:center;text-transform:uppercase;outline:none">
          <button class="btn small" style="min-width:auto;margin:0" data-act="join">${t('coop.join')}</button>
        </div>
        <button class="btn small" data-act="host">⚑ ${t('coop.host')}</button>
        <div id="coop-recent" style="margin:2px auto 0;max-width:440px"></div>
        <!-- ADVANCED: collapsed by default -->
        <details style="margin:14px auto 0;max-width:440px;text-align:left">
          <summary class="mono" style="cursor:pointer;color:var(--text-dim);font-size:12px;text-align:center;list-style:none">⚙ ${t('coop.advanced')}</summary>
          <div style="padding-top:12px">
            <label class="mono" style="display:flex;gap:7px;align-items:center;font-size:12px;color:var(--text-dim);cursor:pointer;margin:0 0 10px">
              <input type="checkbox" id="coop-public" ${this.game.roomPublic ? 'checked' : ''} style="accent-color:#4aff8f;width:15px;height:15px"> ${t('coop.public')}
            </label>
            <div class="mono" style="color:#4aff8f;font-size:12px;letter-spacing:0.2em;margin-bottom:8px">⚡ ${t('coop.quickmatch')}</div>
            <div id="coop-rooms" class="mono" style="font-size:12px;color:#8aa8c0;min-height:30px;max-height:130px;overflow-y:auto;text-align:left;margin-bottom:12px">${t('coop.rooms_wait')}</div>
            <button class="btn small" data-act="hostpvp" style="border-color:rgba(192,132,252,0.5)">⚔ ${t('pvp.host')}</button>
            <button class="btn small" data-act="manualhost">🔗 ${t('coop.manual_host')}</button>
            <button class="btn small" data-act="manualjoin">🔗 ${t('coop.manual_join')}</button>
            <div class="hint" style="margin-top:8px">${t('coop.relay_note')}</div>
          </div>
        </details>
        ${this.diagBlock(diag)}
        <button class="btn small" style="margin-top:14px" data-act="back">${t('menu.back')}</button>
      </div>
    `);
    const inp = s.querySelector('#coop-code-input');
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') this.game.joinCoop(inp.value);
    });
    const nick = s.querySelector('#coop-nick');
    if (nick) {
      nick.value = this.game.accounts.current() || this.game.meta.data.nickname || '';
      nick.addEventListener('keydown', (e) => e.stopPropagation());
      nick.addEventListener('input', () => { this.game.meta.data.nickname = nick.value.trim(); this.game.meta.save(); });
    }
    const pub = s.querySelector('#coop-public');
    if (pub) pub.addEventListener('change', () => { this.game.roomPublic = pub.checked; });

    // recent rooms — one-tap rejoin chips
    const recent = this.game.recentRooms();
    const recentEl = s.querySelector('#coop-recent');
    if (recentEl && recent.length) {
      recentEl.innerHTML = `<div class="mono" style="font-size:10px;color:var(--text-dim);letter-spacing:0.2em;margin:8px 0 4px">${t('coop.recent')}</div>`
        + recent.map((r) => `<button class="toggle-btn coop-recent-chip" data-code="${r.code}" style="min-width:auto;padding:5px 12px;margin:3px;font-size:12px;letter-spacing:0.15em;border-color:rgba(0,240,255,0.4)">${r.mode === 'pvp' ? '⚔' : '⚑'} ${r.code}</button>`).join('');
      recentEl.querySelectorAll('.coop-recent-chip').forEach((c) => c.addEventListener('click', () => { this.game.stopRoomBrowse(); this.game.audio.sfx('uiClick'); this.game.joinCoop(c.dataset.code); }));
    }

    // QUICK MATCH — live public room list
    const roomsEl = s.querySelector('#coop-rooms');
    const renderRooms = (rooms) => {
      if (!document.body.contains(roomsEl)) return;
      if (!rooms.length) { roomsEl.innerHTML = `<span style="color:var(--text-dim)">${t('coop.no_rooms')}</span>`; return; }
      roomsEl.innerHTML = rooms.slice(0, 12).map((r) => {
        const full = (r.players || 1) >= (r.max || 4);
        return `<div class="coop-room-row" data-code="${full ? '' : r.code}" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 10px;margin:3px 0;border:1px solid rgba(0,240,255,0.18);background:rgba(0,240,255,0.03);cursor:${full ? 'default' : 'pointer'};${full ? 'opacity:0.45' : ''}">
          <span>${r.mode === 'pvp' ? '⚔' : '⚑'} <b style="color:#fff">${(r.name || 'Player').slice(0, 14)}</b> <span style="color:var(--text-dim)">· ${r.mode === 'pvp' ? 'PVP' : 'RAID'} · ${r.code}</span></span>
          <span style="color:${full ? 'var(--neon-red)' : '#4aff8f'}">${r.players || 1}/${r.max || 4} ${full ? '' : '▶'}</span>
        </div>`;
      }).join('');
      roomsEl.querySelectorAll('.coop-room-row').forEach((row) => {
        if (!row.dataset.code) return;
        row.addEventListener('click', () => { this.game.stopRoomBrowse(); this.game.audio.sfx('uiClick'); this.game.joinCoop(row.dataset.code); });
      });
    };
    this.game.startRoomBrowse(renderRooms);

    this.bind(s, '.btn', (b) => {
      const act = b.dataset.act;
      this.game.stopRoomBrowse(); // leaving the menu — stop the live browser
      if (act === 'quick') this.game.startQuickMatch('raid');
      else if (act === 'quickpvp') this.game.startQuickMatch('pvp');
      else if (act === 'host') this.game.hostCoop('raid');
      else if (act === 'hostpvp') this.game.hostCoop('pvp');
      else if (act === 'join') this.game.joinCoop(inp.value);
      else if (act === 'manualhost') this.game.hostCoopManual('raid');
      else if (act === 'manualjoin') this.game.joinCoopManual();
      else this.game.toMenu();
    });
  }

  // ---------- QUICK MATCH — "searching…" screen ----------
  showMatching(mode, onCancel) {
    const s = this.screen('screen-matching', `
      <div class="panel" style="text-align:center;min-width:min(420px,90vw)">
        <div style="font-size:56px;line-height:1;animation:pulse 1.1s ease-in-out infinite">⚡</div>
        <h2 style="color:#4aff8f;text-shadow:0 0 14px rgba(74,255,143,0.5)">${t('mm.searching')}</h2>
        <div class="mono" id="mm-count" style="color:var(--text-dim);margin:10px 0 6px">${t('mm.waiting')}</div>
        <div class="mono" style="color:var(--text-dim);font-size:11px;letter-spacing:0.2em;margin-bottom:20px">${mode === 'pvp' ? '⚔ PVP' : '⚑ CO-OP'}</div>
        <button class="btn small danger" data-act="cancel">${t('mm.cancel')}</button>
      </div>`);
    this.bind(s, '[data-act="cancel"]', () => onCancel && onCancel());
  }
  updateMatching(n) {
    const el = document.getElementById('mm-count');
    if (el) el.textContent = n > 1 ? t('mm.found', { n }) : t('mm.waiting');
  }

  // ---------- MANUAL (serverless) CONNECT: copy/paste codes ----------
  showManualConnect(role, opts) {
    opts = opts || {};
    const codeBox = (label, code) => `
      <div class="mono" style="color:var(--text-dim);font-size:11px;letter-spacing:0.15em;margin:12px 0 5px">${label}</div>
      <textarea id="mc-out" readonly style="width:100%;height:70px;background:rgba(0,240,255,0.05);border:1px solid var(--panel-border);
        color:#7dffea;font-family:Consolas,monospace;font-size:10px;padding:8px;resize:none;outline:none">${code}</textarea>
      <button class="btn small" style="margin-top:6px" data-act="copy">📋 ${t('coop.copy')}</button>`;
    const inBox = (label, ph, actId) => `
      <div class="mono" style="color:var(--text-dim);font-size:11px;letter-spacing:0.15em;margin:14px 0 5px">${label}</div>
      <textarea id="mc-in" placeholder="${ph}" style="width:100%;height:70px;background:rgba(255,255,255,0.04);border:1px solid var(--panel-border);
        color:#fff;font-family:Consolas,monospace;font-size:10px;padding:8px;resize:none;outline:none"></textarea>
      <button class="btn small" style="margin-top:6px" data-act="${actId}">▶ ${t('coop.submit')}</button>`;

    let body;
    if (role === 'host') {
      body = `<div class="mono" style="color:#ff5e8a;font-size:12px;margin-bottom:8px">${t('coop.manual_host_steps')}</div>`
        + (opts.offerCode
            ? codeBox('① ' + t('coop.your_code'), opts.offerCode)
            : `<div class="mono" style="color:var(--text-dim);padding:20px">${t('coop.generating')}</div>`)
        + (opts.waiting
            ? `<div class="mono" style="color:var(--neon-cyan);margin-top:14px">${t('coop.connecting')}</div>`
            : inBox('② ' + t('coop.their_answer'), t('coop.paste_answer'), 'answer'));
    } else {
      body = `<div class="mono" style="color:#ff5e8a;font-size:12px;margin-bottom:8px">${t('coop.manual_join_steps')}</div>`
        + (opts.answerCode
            ? codeBox('② ' + t('coop.your_answer'), opts.answerCode) + `<div class="mono" style="color:var(--neon-cyan);margin-top:12px">${t('coop.answer_wait')}</div>`
            : inBox('① ' + t('coop.host_code'), t('coop.paste_offer'), 'offer'));
    }
    const s = this.screen('screen-manual', `
      <div class="panel" style="min-width:min(480px,92vw);text-align:center">
        <h2 style="color:#ff5e8a">${t('coop.manual_title')}</h2>
        ${opts.error ? `<div class="mono" style="color:var(--neon-red);font-size:12px;margin-bottom:10px">${opts.error}</div>` : ''}
        ${body}
        ${this.diagBlock(this.game.netDiag)}
        <button class="btn small danger" style="margin-top:14px" data-act="back">${t('menu.back')}</button>
      </div>
    `);
    this.bind(s, '.btn', (b) => {
      const act = b.dataset.act;
      if (act === 'copy') {
        const out = s.querySelector('#mc-out');
        if (out) { out.select(); try { document.execCommand('copy'); } catch (e) {} if (navigator.clipboard) navigator.clipboard.writeText(out.value).catch(() => {}); }
      } else if (act === 'answer') {
        this.game.submitManualAnswer(s.querySelector('#mc-in').value);
      } else if (act === 'offer') {
        this.game.submitManualOffer(s.querySelector('#mc-in').value);
      } else if (act === 'back') this.game.leaveCoop();
    });
    // keep textareas from triggering game hotkeys
    s.querySelectorAll('textarea').forEach((ta) => ta.addEventListener('keydown', (e) => e.stopPropagation()));
  }

  showLobby(opts) {
    this._lobbyVer = `<div class="mono" style="font-size:9px;color:#3d5a72;margin-top:4px">BUILD v${PROTO_VER} — ${t('coop.ver_hint')}</div>`;
    // opts: {code, roster: [{name,color,shape}], isHost, youIndex, mode}
    const isPvp = opts.mode === 'pvp';
    const maxP = isPvp ? 2 : 4;
    const rows = opts.roster.map((r, i) => `
      <div class="srow"><span class="k" style="color:${r.color === 'rainbow' ? '#ffd700' : r.color}">▶ ${r.name}${i === 0 ? ' — ' + t('coop.hostTag') : ''}${opts.youIndex === i ? ' (' + t('coop.you') + ')' : ''}</span>
      <span class="v" style="color:${r.color === 'rainbow' ? '#ffd700' : r.color}">${r.shape.toUpperCase()}</span></div>`).join('');
    // PVP: QWER loadout picker
    let loadoutHtml = '';
    if (isPvp) {
      const lo = this.game.myLoadout();
      loadoutHtml = `<div class="mono" style="color:#c084fc;font-size:11px;letter-spacing:0.25em;margin:16px 0 8px">▸ ${t('pvp.loadout')}</div>`
        + Object.entries(SLOT_OPTIONS).map(([slot, ids]) => `
          <div style="display:flex;gap:8px;justify-content:center;align-items:center;margin-bottom:8px;flex-wrap:wrap">
            <span class="mono" style="color:#c084fc;font-weight:bold;width:20px">${slot.toUpperCase()}</span>
            ${ids.map((id) => {
              const sk = SKILLS[id];
              const sel = lo[slot] === id;
              return `<div data-skill="${slot}:${id}" class="mono" title="${L(sk.desc)}" style="cursor:pointer;padding:8px 12px;min-width:150px;font-size:11px;text-align:left;
                border:1px solid ${sel ? '#c084fc' : 'rgba(255,255,255,0.14)'};background:${sel ? 'rgba(192,132,252,0.12)' : 'rgba(0,0,0,0.3)'};
                ${sel ? 'box-shadow:0 0 10px rgba(192,132,252,0.4);' : ''}">
                <span style="font-size:14px">${sk.icon}</span> <b style="color:${sel ? '#fff' : 'var(--text-dim)'}">${L(sk.name)}</b>
                <div style="color:var(--text-dim);font-size:9.5px;margin-top:3px;line-height:1.4">${L(sk.desc)}</div>
              </div>`;
            }).join('')}
          </div>`).join('')
        + `<div class="hint" style="margin-top:6px">${t('pvp.controls')}</div>`;
    }
    const s = this.screen('screen-lobby', `
      <div class="panel" style="text-align:center;min-width:min(620px,94vw)">
        <h2 style="color:${isPvp ? '#c084fc' : '#ff5e8a'}">${isPvp ? t('pvp.title') : t('coop.title')}</h2>
        ${opts.code ? `
          <div class="mono" style="color:var(--text-dim);font-size:11px;letter-spacing:0.3em">${t('coop.code_label')}</div>
          ${this._lobbyVer || ''}
          <div style="display:flex;align-items:center;justify-content:center;gap:10px;margin:6px 0 8px">
            <span class="mono" style="color:#fff;font-size:44px;letter-spacing:0.35em;text-shadow:0 0 18px ${isPvp ? '#c084fc' : '#ff5e8a'}">${opts.code}</span>
            <button class="btn small" data-act="copy" style="min-width:auto;margin:0;padding:8px 12px" title="${t('coop.copy_code')}">📋</button>
          </div>
          ${opts.isHost && this.game.roomPublic ? `<div class="mono" style="color:#4aff8f;font-size:11px;margin-bottom:10px">⚡ ${t('coop.public_on')}</div>` : `<div style="margin-bottom:10px"></div>`}
        ` : `<div class="mono" style="color:var(--text-dim);margin:10px 0 14px">${t('coop.waiting')}</div>`}
        <div class="mono" style="color:var(--text-dim);font-size:11px;letter-spacing:0.25em;margin-bottom:6px">${t('coop.players')} (${opts.roster.length}/${maxP})</div>
        <div class="stats-table">${rows}</div>
        ${loadoutHtml}
        ${opts.isHost ? `<button class="btn" data-act="start" ${opts.roster.length < 2 ? 'disabled' : ''}>⚔ ${isPvp ? t('pvp.start') : t('coop.start')}</button>
          ${opts.roster.length < 2 ? `<div class="hint">${t('coop.need2')}</div>` : ''}` : `<div class="hint">${t('coop.waiting')}</div>`}
        ${this.diagBlock(this.game.netDiag)}
        <button class="btn small danger" style="margin-top:10px" data-act="back">${t('menu.back')}</button>
      </div>
    `);
    s.querySelectorAll('[data-skill]').forEach((node) => node.addEventListener('click', () => {
      const [slot, id] = node.dataset.skill.split(':');
      this.game.audio.sfx('uiClick');
      this.game.setLoadout(slot, id);
      this.showLobby(opts); // re-render with new selection
    }));
    this.bind(s, '.btn', (b) => {
      if (b.dataset.act === 'start') {
        if (isPvp) this.game.startPvpDuel();
        else this.game.startCoopRaid();
      } else if (b.dataset.act === 'copy') {
        const code = opts.code || '';
        try { if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {}); } catch (e) { /* */ }
        b.textContent = '✓';
        this.game.announce(t('coop.copied') + ' ' + code, '#4aff8f');
        setTimeout(() => { if (b) b.textContent = '📋'; }, 1400);
      } else this.game.leaveCoop();
    });
  }

  // non-blocking upgrade offer during co-op (game keeps running behind it)
  showCoopOffer(cards, cb) {
    this.hideCoopOffer();
    const div = document.createElement('div');
    div.id = 'coop-offer';
    div.style.cssText = 'position:absolute;bottom:26px;left:50%;transform:translateX(-50%);z-index:20;display:flex;gap:10px;pointer-events:auto';
    div.innerHTML = cards.map((u, i) => this.upgradeCardHtml(u, i, null, { style: 'width:172px;min-height:150px;padding:12px 10px' })).join('');
    document.getElementById('ui-root').appendChild(div);
    div.querySelectorAll('.card').forEach((c) => {
      c.addEventListener('click', () => {
        this.game.audio.sfx('uiClick');
        const u = cards[+c.dataset.i];
        this.hideCoopOffer();
        cb(u);
      });
    });
  }

  hideCoopOffer() {
    const el = document.getElementById('coop-offer');
    if (el) el.remove();
  }

  showCoopResult(victory, rewards, trophy, onDone, isPvp = false) {
    const trophyHtml = trophy ? `
      <div class="mono" style="border:1px solid rgba(255,215,0,0.5);background:rgba(255,215,0,0.06);padding:14px 18px;margin:0 auto 20px;max-width:380px">
        <div style="color:#ffd700;font-size:11px;letter-spacing:0.3em;margin-bottom:8px">★ ${t('coop.trophy')} ★</div>
        <div style="font-size:16px;color:#fff;margin-bottom:6px">${trophy.icon} ${L(trophy.name)}</div>
        <div style="font-size:12px;color:var(--text-dim);line-height:1.6">${L(trophy.desc)}</div>
      </div>` : '';
    const s = this.screen('screen-coopover', `
      <div class="panel" style="text-align:center;min-width:min(480px,92vw)">
        <div class="big-result ${victory ? 'victory' : 'defeat'}">${victory ? t(isPvp ? 'pvp.win' : 'coop.victory') : t(isPvp ? 'pvp.lose' : 'coop.defeat')}</div>
        <div class="mono" style="font-size:18px;margin-bottom:18px">
          <span style="color:#ff5e8a">+${rewards.rubies} ◆</span> &nbsp;
          <span style="color:var(--neon-yellow)">+${rewards.credits} ⬡</span>
        </div>
        ${trophyHtml}
        <button class="btn" data-act="menu">${t('menu.mainmenu')}</button>
      </div>
    `);
    this.bind(s, '.btn', () => onDone());
  }

  // ---------- CUSTOMIZE ----------
  drawShipPreview(canvas, colorHex, shapeId) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const cx = canvas.width / 2, cy = canvas.height / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-Math.PI / 2);
    ctx.beginPath();
    Player.tracePath(ctx, 26, shapeId);
    ctx.fillStyle = '#0a1020';
    ctx.fill();
    ctx.strokeStyle = colorHex;
    ctx.lineWidth = 3;
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = 18;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(26 * 0.15, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  showCustomize() {
    const meta = this.game.meta;
    const cu = meta.data.custom;
    const SWATCH = { // CSS previews for animated trial hulls
      aurora: 'linear-gradient(135deg,#00f0ff,#c084fc,#ff2fd6)',
      terminus: 'linear-gradient(135deg,#fff6d5,#ffd75e,#ffb200)',
    };
    const colorBtns = SHIP_COLORS.map((col, i) => {
      const isTrial = !!col.trial;
      const unlocked = isTrial ? meta.hasTrial(col.trial) : meta.data.unlockedColors.includes(i);
      const sel = cu.color === i;
      const lockLabel = isTrial ? '🏆' : col.raid ? t('custom.raid_only') : '◆' + col.cost;
      const swatch = SWATCH[col.c] || col.c;
      const glowC = SWATCH[col.c] ? '#fff' : col.c;
      return `<div data-ci="${i}" title="${isTrial ? t('custom.trial_only') : ''}" style="width:54px;height:54px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
        border:1px solid ${sel ? glowC : 'rgba(255,255,255,0.15)'};box-shadow:${sel ? '0 0 14px ' + glowC : 'none'};background:rgba(0,0,0,0.3)">
        <div style="width:22px;height:22px;background:${swatch};box-shadow:0 0 10px ${glowC};${unlocked ? '' : 'opacity:0.35'}"></div>
        <div class="mono" style="font-size:8px;color:${unlocked ? 'var(--text-dim)' : isTrial ? '#ffd75e' : col.raid ? '#ffd700' : '#ff5e8a'};white-space:nowrap">${unlocked ? (sel ? '✓' : '&nbsp;') : lockLabel}</div>
      </div>`;
    }).join('') + (this.game.accounts.isAdmin() ? `
      <div data-ci="rainbow" style="width:54px;height:54px;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;
        border:1px solid ${cu.color === 'rainbow' ? '#fff' : 'rgba(255,255,255,0.15)'};box-shadow:${cu.color === 'rainbow' ? '0 0 14px #fff' : 'none'};background:rgba(0,0,0,0.3)">
        <div style="width:22px;height:22px;background:conic-gradient(red,yellow,lime,cyan,blue,magenta,red);box-shadow:0 0 10px #fff"></div>
        <div class="mono" style="font-size:8px;color:#ffd700">👑</div>
      </div>` : '');
    const shapeBtns = SHIP_SHAPES.map((sh, i) => `
      <div data-si="${i}" class="mono" style="cursor:pointer;padding:14px 10px;text-align:center;min-width:110px;
        border:1px solid ${cu.shape === i ? 'var(--neon-cyan)' : 'rgba(255,255,255,0.15)'};
        box-shadow:${cu.shape === i ? '0 0 14px rgba(0,240,255,0.4)' : 'none'};background:rgba(0,0,0,0.3)">
        <canvas width="80" height="64" data-shape-preview="${i}"></canvas>
        <div style="font-size:11px;letter-spacing:0.15em;color:${cu.shape === i ? '#fff' : 'var(--text-dim)'}">${L(sh.name)}</div>
      </div>`).join('');
    const isAdmin = this.game.accounts.isAdmin();
    const fxChip = (fx, kind) => {
      const owned = meta.ownsFx(fx.id) || (fx.admin && isAdmin);
      const sel = (cu[kind] || (kind === 'killFx' ? 'k_default' : 'd_default')) === fx.id;
      const locked = !owned;
      const label = fx.admin ? '👑' : (owned ? (sel ? '✓' : '&nbsp;') : '⬡' + fx.cost);
      const swatch = fx.color || 'conic-gradient(red,yellow,lime,cyan,blue,magenta,red)';
      const border = sel ? (fx.color || '#fff') : (fx.admin ? '#ffd700' : 'rgba(255,255,255,0.15)');
      return `<div data-fx="${kind}:${fx.id}" title="${L(fx.name)}" style="width:64px;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:3px;padding:6px 2px;
        border:1px solid ${border};box-shadow:${sel ? '0 0 12px ' + (fx.color || '#fff') : 'none'};background:rgba(0,0,0,0.3);${locked && !fx.admin ? 'opacity:0.7' : ''}">
        <div style="width:20px;height:20px;border-radius:50%;background:${swatch};box-shadow:0 0 8px ${fx.color || '#fff'}"></div>
        <div class="mono" style="font-size:7.5px;color:#d8f4ff;text-align:center;line-height:1.2;height:18px;overflow:hidden">${L(fx.name)}</div>
        <div class="mono" style="font-size:8px;color:${owned ? 'var(--neon-green)' : fx.admin ? '#ffd700' : 'var(--neon-yellow)'}">${label}</div>
      </div>`;
    };
    const killChips = KILL_FX.filter((f) => !f.admin || isAdmin).map((f) => fxChip(f, 'killFx')).join('');
    const dashChips = DASH_FX.filter((f) => !f.admin || isAdmin).map((f) => fxChip(f, 'dashFx')).join('');
    const s = this.screen('screen-custom', `
      <div class="panel" style="text-align:center;width:min(720px,94vw)">
        <h2>${t('custom.title')}</h2>
        <canvas id="custom-preview" width="180" height="120" style="margin:2px auto 10px;display:block"></canvas>
        <div class="mono" style="color:var(--text-dim);font-size:11px;letter-spacing:0.25em;margin:10px 0 8px">${t('custom.color')}</div>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">${colorBtns}</div>
        <div class="mono" style="color:var(--text-dim);font-size:11px;letter-spacing:0.25em;margin:18px 0 8px">${t('custom.shape')}</div>
        <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap">${shapeBtns}</div>
        <div class="mono" style="color:var(--text-dim);font-size:11px;letter-spacing:0.25em;margin:18px 0 8px">${t('custom.killfx')}</div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">${killChips}</div>
        <div class="mono" style="color:var(--text-dim);font-size:11px;letter-spacing:0.25em;margin:18px 0 8px">${t('custom.dashfx')}</div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">${dashChips}</div>
        <div class="mono" style="margin-top:14px"><span style="color:var(--neon-yellow)">⬡ ${meta.displayCredits()}</span> &nbsp; <span style="color:#ff5e8a">◆ ${meta.displayRubies()}</span></div>
        <button class="btn small" style="margin-top:14px" data-act="back">${t('menu.back')}</button>
      </div>
    `);
    s.querySelectorAll('[data-fx]').forEach((node) => node.addEventListener('click', () => {
      const [kind, id] = node.dataset.fx.split(':');
      const list = kind === 'killFx' ? KILL_FX : DASH_FX;
      const fx = list.find((f) => f.id === id);
      if (fx.admin && !isAdmin) { this.game.audio.sfx('denied'); return; }
      if (!meta.ownsFx(id) && !fx.admin) {
        if (!meta.buyFx(fx)) { this.game.audio.sfx('denied'); return; }
        this.game.audio.sfx('purchase');
      }
      meta.selectFx(kind, id);
      this.showCustomize();
    }));
    // previews (rainbow renders as gold in the static preview)
    const previewHex = cu.color === 'rainbow' ? '#ffd700' : (SHIP_COLORS[cu.color] || SHIP_COLORS[0]).c;
    this.drawShipPreview(s.querySelector('#custom-preview'), previewHex, SHIP_SHAPES[cu.shape].id);
    s.querySelectorAll('[data-shape-preview]').forEach((c) => {
      this.drawShipPreview(c, previewHex, SHIP_SHAPES[+c.dataset.shapePreview].id);
    });
    this.bind(s, '[data-ci]', (node) => {
      if (node.dataset.ci === 'rainbow') {
        cu.color = 'rainbow';
        meta.save();
        this.showCustomize();
        return;
      }
      const i = +node.dataset.ci;
      if (!this.game.meta.data.unlockedColors.includes(i)) {
        const col = SHIP_COLORS[i];
        if (col.trial) { // legendary trial reward — can't be bought, only earned
          if (!meta.hasTrial(col.trial)) { this.game.audio.sfx('denied'); return; }
          cu.color = i; meta.save(); this.showCustomize(); return;
        }
        if (col.raid) { this.game.audio.sfx('denied'); return; } // raid trophy only
        if (meta.data.rubies >= col.cost) {
          meta.data.rubies -= col.cost;
          meta.data.unlockedColors.push(i);
          this.game.audio.sfx('purchase');
        } else { this.game.audio.sfx('denied'); return; }
      }
      cu.color = i;
      meta.save();
      this.showCustomize();
    });
    this.bind(s, '[data-si]', (node) => {
      cu.shape = +node.dataset.si;
      meta.save();
      this.showCustomize();
    });
    this.bind(s, '.btn', () => this.showMenu());
  }

  // ---------- PILOT SELECT ----------
  showPilots() {
    const meta = this.game.meta;
    const isAdmin = this.game.accounts.isAdmin();
    const currentId = meta.currentPilot().id;
    const cards = PILOTS.filter((p) => !p.admin || isAdmin).map((p) => {
      const owned = p.admin ? isAdmin : meta.hasPilot(p.id);
      const active = p.id === currentId;
      const afford = meta.data.credits >= p.cost;
      const gold = p.admin;
      const border = active ? (gold ? 'var(--neon-gold)' : p.color) : (gold ? 'rgba(255,215,94,0.45)' : 'rgba(0,240,255,0.22)');
      let action;
      if (active) action = `<span style="color:${gold ? 'var(--neon-gold)' : p.color};letter-spacing:0.2em">◈ ${t('pilot.selected')}</span>`;
      else if (owned) action = `<button class="btn small" data-pilot="${p.id}" style="min-width:120px;margin-top:4px">${t('pilot.select')}</button>`;
      else action = `<button class="btn small" data-pilot="${p.id}" style="min-width:120px;margin-top:4px;${afford ? '' : 'opacity:0.4'}">⬡ ${p.cost}</button>`;
      return `<div class="card" style="width:min(210px,44vw);min-height:230px;border-color:${border};${active ? `box-shadow:0 0 26px ${gold ? 'rgba(255,215,94,0.35)' : p.color + '44'};` : ''}">
        <canvas data-pilot-preview="${p.id}" width="150" height="72" style="display:block;margin:0 auto 6px"></canvas>
        <div class="name" style="min-height:0;color:${gold ? 'var(--neon-gold)' : p.color};text-shadow:0 0 10px ${gold ? 'rgba(255,215,94,0.6)' : p.color + '88'}">${gold ? '👑 ' : ''}${L(p.name)}</div>
        <div class="rarity" style="color:var(--text-dim)">${L(p.title)}</div>
        <div class="desc">${L(p.desc)}</div>
        <div class="mono" style="font-size:10px;color:${gold ? 'var(--neon-gold)' : 'var(--neon-yellow)'};text-align:center;margin:8px 0 4px;letter-spacing:0.06em">${p.stats ? L(p.stats) : t('pilot.balanced')}</div>
        <div style="text-align:center">${action}</div>
      </div>`;
    }).join('');
    const s = this.screen('screen-pilots', `
      <div class="panel" style="text-align:center;max-width:min(980px,94vw)">
        <h2>${t('pilot.title')}</h2>
        <div class="mono" style="color:var(--text-dim);font-size:12px;margin:4px 0 18px">${t('pilot.hint')}</div>
        <div class="card-row">${cards}</div>
        <div class="mono" style="margin-top:16px"><span style="color:var(--neon-yellow)">⬡ ${meta.displayCredits()}</span></div>
        <button class="btn small" style="margin-top:14px" data-act="back">${t('menu.back')}</button>
      </div>
    `);
    s.querySelectorAll('[data-pilot-preview]').forEach((c) => {
      const p = PILOTS.find((x) => x.id === c.dataset.pilotPreview);
      this.drawShipPreview(c, p.color, p.shape);
    });
    s.querySelectorAll('[data-pilot]').forEach((b) => b.addEventListener('click', () => {
      const p = PILOTS.find((x) => x.id === b.dataset.pilot);
      const owned = p.admin ? isAdmin : meta.hasPilot(p.id);
      if (!owned) {
        if (!meta.buyPilot(p)) { this.game.audio.sfx('denied'); return; }
        this.game.audio.sfx('purchase');
      } else this.game.audio.sfx('uiClick');
      meta.selectPilot(p.id);
      this.showPilots();
    }));
    this.bind(s, '[data-act="back"]', () => this.showMenu());
  }

  // re-render a screen but keep every scroll position — buying things must not yank the view
  _keepScroll(rerender) {
    const old = this.currentScreen;
    const marks = [];
    if (old) old.querySelectorAll('*').forEach((el) => { if (el.scrollTop > 0 || el.scrollLeft > 0) marks.push([el.scrollTop, el.scrollLeft]); });
    rerender();
    const neu = this.currentScreen;
    if (!neu || !marks.length) return;
    // restore in document order onto the new screen's scrollable elements
    const scrollables = [...neu.querySelectorAll('*')].filter((el) => el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2);
    marks.forEach(([top, left], i) => { if (scrollables[i]) { scrollables[i].scrollTop = top; scrollables[i].scrollLeft = left; } });
  }

  // ---------- GACHA REVEAL — full-screen capsule-opening drama, scaled by rarity ----------
  _gachaReveal(rarity, onDone) {
    const COL = { common: '#8aa8c0', rare: '#00f0ff', epic: '#ff2fd6', mythic: '#ffd75e', legendary: '#ff3b5c' };
    const TIER = { common: 0, rare: 1, epic: 2, mythic: 3, legendary: 3 };
    const col = COL[rarity] || '#8aa8c0', tier = TIER[rarity] || 0;
    const ov = document.createElement('div');
    ov.style.cssText = 'position:fixed;inset:0;z-index:9550;background:rgba(2,3,8,0);display:flex;align-items:center;justify-content:center;cursor:pointer;';
    const cap = document.createElement('div');
    cap.textContent = '🎁';
    cap.style.cssText = `font-size:90px;filter:drop-shadow(0 0 20px ${col});will-change:transform;`;
    ov.appendChild(cap);
    document.body.appendChild(ov);
    ov.animate([{ background: 'rgba(2,3,8,0)' }, { background: 'rgba(2,3,8,0.9)' }], { duration: 240, fill: 'forwards' });
    // the capsule rattles harder and harder — higher rarity shakes longer (the "wait for it…")
    const dur = 1150 + tier * 450, steps = 16 + tier * 6, frames = [];
    for (let i = 0; i <= steps; i++) {
      const m = Math.pow(i / steps, 2) * (6 + tier * 5);
      frames.push({ transform: `translate(${(i % 2 ? 1 : -1) * m}px, ${((i % 3) - 1) * m * 0.6}px) rotate(${(i % 2 ? 1 : -1) * m * 0.8}deg) scale(${1 + (i / steps) * 0.3})` });
    }
    cap.animate(frames, { duration: dur, easing: 'linear', fill: 'forwards' });
    try { this.game.audio.sfx('telegraph'); } catch (e) {}
    let done = false; const timers = [];
    const nTicks = 4 + tier * 2;
    for (let i = 1; i <= nTicks; i++) timers.push(setTimeout(() => { try { this.game.audio.tone({ freq: 360 + i * 95, type: 'triangle', dur: 0.05, vol: 0.09 }); } catch (e) {} }, (dur / (nTicks + 1)) * i));
    const finish = () => {
      if (done) return; done = true;
      timers.forEach(clearTimeout);
      cap.style.opacity = '0';
      const beam = document.createElement('div');
      beam.style.cssText = `position:fixed;left:50%;top:50%;width:8px;height:150vmax;transform:translate(-50%,-50%);background:linear-gradient(180deg,transparent,${col},transparent);box-shadow:0 0 60px ${col};pointer-events:none;`;
      ov.appendChild(beam);
      beam.animate([
        { opacity: 0, transform: 'translate(-50%,-50%) scaleX(0.2)' },
        { opacity: 1, transform: `translate(-50%,-50%) scaleX(${3 + tier * 3})` },
        { opacity: 0, transform: `translate(-50%,-50%) scaleX(${8 + tier * 6})` },
      ], { duration: 520, easing: 'ease-out' });
      this._casFlash(col, tier >= 2 ? 0.5 : 0.25);
      try {
        this.game.audio.sfx(tier >= 2 ? 'bigExplode' : 'purchase');
        if (tier >= 3) this.game.audio.sfx('victory');
      } catch (e) {}
      if (tier >= 2) this._coinShower(tier >= 3 ? 50 : 24, tier >= 3);
      setTimeout(() => {
        ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, fill: 'forwards' }).onfinish = () => ov.remove();
        onDone && onDone();
      }, 430);
    };
    const auto = setTimeout(finish, dur);
    ov.addEventListener('click', () => { clearTimeout(auto); finish(); }); // impatient? skip to the payoff
  }

  // ---------- CHALLENGES hub (ascension / daily / hardcore / abyss / custom / contracts) ----------
  showChallenges() {
    const meta = this.game.meta, s = meta.data.stats || {};
    const best = meta.data.ascBest || 0;
    let tier = Math.min(meta.data.ascTier || 0, best + 1);
    meta.data.ascTier = tier;
    const scr = this.screen('screen-challenges', `
      <div class="panel" style="text-align:center;min-width:min(560px,94vw)">
        <h2 style="color:var(--neon-cyan)">⚡ ${t('ch.title')}</h2>
        <div class="hint" style="margin:-4px 0 14px">${t('ch.hint')}</div>
        <div class="stats-table" style="min-width:auto;text-align:left;margin-bottom:10px">
          <div class="srow"><span class="k">🌀 ${t('ch.asc')} <span style="color:var(--text-dim);font-size:11px">(${t('ch.asc_best')} ${best})</span></span>
            <span class="v"><button class="btn small" data-asc="-1" style="min-width:auto;padding:3px 11px">−</button>
            <b id="asc-val" style="color:#ff5e6a;margin:0 8px">${tier}</b>
            <button class="btn small" data-asc="1" style="min-width:auto;padding:3px 11px">+</button></span></div>
        </div>
        <button class="btn" data-act="ascrun" style="border-color:#ff5e6a;color:#ff5e6a">▶ ${t('ch.asc_start')}</button>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:14px">
          <button class="btn small" data-act="daily" style="border-color:#ffd75e;color:#ffd75e">📅 ${t('ch.daily')}</button>
          <button class="btn small" data-act="hardcore" style="border-color:#ff3b5c;color:#ff5e6a">💀 ${t('ch.hardcore')}</button>
          <button class="btn small" data-act="abyss" style="border-color:#c084fc;color:#c084fc">🕳 ${t('ch.abyss')}</button>
          <button class="btn small" data-act="custom" style="border-color:#4aff8f;color:#4aff8f">🎛 ${t('ch.custom')}</button>
        </div>
        <div class="mono" style="margin-top:12px;font-size:11px;color:var(--text-dim)">${t('ch.best')}: 📅 ${s.dailyBest || 0} · 💀 S${s.hardcoreBest || 0} · 🕳 S${s.abyssBest || 0}</div>
        <div class="mono" style="margin:16px 0 6px;color:#ffd75e;font-size:12px;letter-spacing:0.2em">▸ ${t('ch.contracts')}</div>
        <div style="display:flex;flex-direction:column;gap:6px;max-width:440px;margin:0 auto">
          ${CONTRACTS.map((c) => `<button class="btn small ch-contract" data-c="${c.id}" style="text-align:left;padding:9px 14px">
            <b style="color:#cfe8ff">${L(c.name)}</b> — <span style="color:var(--text-dim);font-size:11px">${L(c.cond)}</span>
            <span style="float:right;color:#ff5e8a">◆${c.rubies}${(meta.data.contractsDone && meta.data.contractsDone[c.id]) ? ' ✓' : ''}</span></button>`).join('')}
        </div>
        <button class="btn small" data-act="back" style="margin-top:16px">${t('menu.back')}</button>
      </div>`);
    const valEl = scr.querySelector('#asc-val');
    scr.querySelectorAll('[data-asc]').forEach((b) => b.addEventListener('click', () => {
      tier = Math.max(0, Math.min(best + 1, ASCENSION_MAX, tier + (+b.dataset.asc)));
      meta.data.ascTier = tier; meta.save(); valEl.textContent = tier; this.game.audio.sfx('uiClick');
    }));
    scr.querySelectorAll('.ch-contract').forEach((b) => b.addEventListener('click', () => {
      const c = CONTRACTS.find((x) => x.id === b.dataset.c);
      this.game.audio.sfx('uiClick');
      this.game._campaign = true; this.game._runConfig = { asc: meta.data.ascTier || 0, contract: c };
      this.game.startRun(1);
    }));
    this.bind(scr, '[data-act]', (b) => {
      const a = b.dataset.act; this.game.audio.sfx('uiClick');
      if (a === 'ascrun') this.game.requestStartRun();
      else if (a === 'daily') this.game.startDaily();
      else if (a === 'hardcore') this.game.startHardcore();
      else if (a === 'abyss') this.game.startEndlessAbyss();
      else if (a === 'custom') this.showCustomRun();
      else if (a === 'back') this.showCategory('play');
    });
  }

  // ---------- CUSTOM RUN (mutator toggles) ----------
  showCustomRun() {
    const picked = new Set();
    const scr = this.screen('screen-custom', `
      <div class="panel" style="text-align:center;min-width:min(520px,94vw)">
        <h2 style="color:#4aff8f">🎛 ${t('ch.custom')}</h2>
        <div class="hint" style="margin:-4px 0 14px">${t('ch.custom_hint')}</div>
        <div style="display:flex;flex-direction:column;gap:8px;max-width:420px;margin:0 auto">
          ${MUTATORS.map((m) => `<button class="btn small mut" data-m="${m.id}" style="text-align:left;padding:10px 14px">
            <span style="font-size:16px">${m.icon}</span> <b>${L(m.name)}</b>
            <div style="color:var(--text-dim);font-size:11px;margin-top:2px">${L(m.desc)}</div></button>`).join('')}
        </div>
        <button class="btn" data-act="go" style="margin-top:16px;border-color:#4aff8f;color:#4aff8f">▶ ${t('ch.custom_start')}</button>
        <button class="btn small" data-act="back" style="margin-top:8px">${t('menu.back')}</button>
      </div>`);
    scr.querySelectorAll('.mut').forEach((b) => b.addEventListener('click', () => {
      const id = b.dataset.m;
      if (picked.has(id)) { picked.delete(id); b.style.borderColor = ''; b.style.color = ''; b.style.background = ''; }
      else { picked.add(id); b.style.borderColor = '#4aff8f'; b.style.color = '#4aff8f'; b.style.background = 'rgba(74,255,143,0.08)'; }
      this.game.audio.sfx('uiClick');
    }));
    this.bind(scr, '[data-act="go"]', () => this.game.startCustomRun([...picked]));
    this.bind(scr, '[data-act="back"]', () => this.showChallenges());
  }

  // ---------- DEEP STATS (전적) + prestige ----------
  showStats() {
    const meta = this.game.meta, s = meta.data.stats || {};
    const lvl = meta.data.prestige || 0, req = prestigeReq(lvl), vics = s.victories || 0;
    const canPrestige = vics >= req;
    const row = (k, v) => `<div class="srow"><span class="k">${k}</span><span class="v">${v}</span></div>`;
    const scr = this.screen('screen-stats', `
      <div class="panel" style="text-align:center;min-width:min(520px,94vw)">
        <h2 style="color:var(--neon-yellow)">📊 ${t('stats2.title')}</h2>
        <div class="stats-table" style="min-width:auto;text-align:left;margin:10px 0">
          ${row(t('stats.runs'), s.runs || 0)}
          ${row(t('stats.victories'), vics)}
          ${row(t('stats.bestSector'), s.bestSector || 1)}
          ${row(t('stats2.kills'), s.kills || 0)}
          ${row(t('stats2.dashkills'), s.dashKills || 0)}
          ${row(t('stats2.grade'), s.bestGrade ? `<b style="color:${GRADE_COLOR[s.bestGrade] || '#fff'}">${s.bestGrade}</b>` : '—')}
          ${row('💀 ' + t('ch.hardcore'), 'S' + (s.hardcoreBest || 0))}
          ${row('🕳 ' + t('ch.abyss'), 'S' + (s.abyssBest || 0))}
          ${row('📅 ' + t('ch.daily'), s.dailyBest || 0)}
          ${row('🌀 ' + t('ch.asc_best'), meta.data.ascBest || 0)}
        </div>
        <div class="stats-table" style="min-width:auto;text-align:left;margin:10px 0;border-color:rgba(255,215,94,0.3)">
          ${row('✦ ' + t('ps.title'), t('ps.level') + ' ' + lvl + ' (×' + prestigeMult(lvl).toFixed(2) + ')')}
        </div>
        <button class="btn" data-act="prestige" ${canPrestige ? '' : 'disabled'} style="border-color:#ffd75e;color:#ffd75e">✦ ${t('ps.reboot')}${canPrestige ? '' : ' (' + t('ps.need').replace('%n', req) + ')'}</button>
        <button class="btn small" data-act="back" style="margin-top:12px">${t('menu.back')}</button>
      </div>`);
    this.bind(scr, '[data-act="prestige"]', () => {
      const nl = this.game.doPrestige();
      if (nl != null) { this.game.audio.sfx('unlock'); this.game.announce && this.game.announce('✦ ' + t('ps.title') + ' Lv' + nl, '#ffd75e'); this.showStats(); }
    });
    this.bind(scr, '[data-act="back"]', () => this.showCategory('records'));
  }

  // ---------- STORY BEAT (cinematic dialogue + branching choices) ----------
  showStoryBeat(beat, onDone) {
    const lang = this.game.meta.data.settings.lang;
    const Ln = (o) => (o && (o[lang] || o.en)) || '';
    try {
      const a = this.game.audio; const inten = beat.music && beat.music.inten != null ? beat.music.inten : 0.3;
      if (beat.music) { a.startMusic(beat.music.root || 0, inten); a.setRoot(beat.music.root || 0); a.setIntensity(inten); }
      if (beat.cue) a.sfx(beat.cue);
    } catch (e) {}
    const old = document.getElementById('story-overlay'); if (old) old.remove();
    const ov = document.createElement('div'); ov.id = 'story-overlay';
    ov.innerHTML = `<div class="story-inner"><div class="story-lines" id="story-lines"></div><div class="story-choices" id="story-choices"></div>
      <div class="story-hint" id="story-hint">▸ ${Ln({ ko: '클릭 / 스페이스로 계속', en: 'click / space to continue' })}</div></div>`;
    document.body.appendChild(ov);
    // setTimeout (not rAF) so the fade-in still fires if rAF is throttled in a hidden tab
    setTimeout(() => ov.classList.add('on'), 20);
    const linesEl = ov.querySelector('#story-lines'), choicesEl = ov.querySelector('#story-choices'), hintEl = ov.querySelector('#story-hint');
    let seq = beat.lines.slice(), idx = 0, typing = false, typeTimer = null, curEl = null, curFull = '', choiceShown = false, done = false;
    const close = () => {
      if (done) return; done = true;
      document.removeEventListener('keydown', onKey);
      ov.classList.remove('on'); setTimeout(() => { if (ov.parentNode) ov.remove(); }, 480);
      onDone && onDone();
    };
    const typeLine = (lo) => {
      const el = document.createElement('div'); el.className = 'story-line ' + (lo.v ? 'voice' : 'nar');
      linesEl.appendChild(el);
      while (linesEl.children.length > 7) linesEl.removeChild(linesEl.firstChild);
      curEl = el; curFull = Ln(lo.t); let pos = 0; typing = true; hintEl.style.opacity = 0;
      const tick = () => {
        if (pos <= curFull.length) {
          el.textContent = curFull.slice(0, pos);
          if (pos % 3 === 0) { try { this.game.audio.tone({ freq: lo.v ? 540 : 340, type: 'sine', dur: 0.015, vol: 0.025 }); } catch (e) {} }
          pos++; typeTimer = setTimeout(tick, 24);
        } else { typing = false; hintEl.style.opacity = 0.55; if (lo.shock) this._storyShock(ov); }
      };
      tick();
    };
    const showChoice = (choice) => {
      hintEl.style.opacity = 0;
      if (choice.prompt) { const p = document.createElement('div'); p.className = 'story-prompt'; p.textContent = Ln(choice.prompt); linesEl.appendChild(p); }
      choice.options.forEach((opt) => {
        const b = document.createElement('button'); b.className = 'story-opt'; b.textContent = Ln(opt.label);
        b.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.game.audio.sfx('uiClick');
          this.game.applyStoryFlags(opt.set);
          if (opt.cue) { try { this.game.audio.sfx(opt.cue); } catch (e) {} }
          choicesEl.innerHTML = '';
          const pr = ov.querySelector('.story-prompt'); if (pr) pr.remove();
          seq = (opt.reply || []).slice(); idx = 0;
          if (!seq.length) { close(); return; }
          advance();
        });
        choicesEl.appendChild(b);
      });
    };
    const advance = () => {
      if (done) return;
      if (typing) { clearTimeout(typeTimer); curEl.textContent = curFull; typing = false; hintEl.style.opacity = 0.55; return; }
      if (idx < seq.length) { typeLine(seq[idx]); idx++; return; }
      if (beat.choice && !choiceShown) { choiceShown = true; showChoice(beat.choice); return; }
      close();
    };
    const onKey = (e) => { if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); advance(); } };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('click', (e) => { if (e.target.closest('.story-opt')) return; advance(); });
    advance();
  }

  // a gut-punch beat for the big reveals: white flash + music spike + shake
  _storyShock(ov) {
    try { const a = this.game.audio; a.sfx('storyReveal'); a.setIntensity(0.9); setTimeout(() => a.setIntensity(0.25), 1000); } catch (e) {}
    const f = document.createElement('div');
    f.style.cssText = 'position:absolute;inset:0;background:#fff;pointer-events:none;z-index:5;';
    ov.appendChild(f);
    f.animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: 650, easing: 'ease-out' }).onfinish = () => f.remove();
    ov.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-7px,3px)' }, { transform: 'translate(6px,-2px)' }, { transform: 'translate(-3px,2px)' }, { transform: 'translate(0,0)' }], { duration: 340 });
  }

  // ---------- SECTOR INTRO (story bridge between sectors) ----------
  showSectorIntro(sectorDef, onContinue) {
    const acc = sectorDef.palette.accent;
    const story = L(SECTOR_STORIES[sectorDef.id] || { en: '', ko: '' });
    const total = SECTORS.length;
    const s = this.screen('screen-sectorintro', `
      <div class="bar" style="top:0"></div>
      <div class="bar" style="bottom:0"></div>
      <div class="cine-stage">
        <div class="sector-stamp">— EPISODE ${String(sectorDef.id).padStart(2, '0')} / ${total} —</div>
        <div class="sector-title" style="color:${acc};text-shadow:0 0 6px rgba(255,255,255,0.5), 0 0 18px ${acc}, 0 0 56px ${acc}66">${L(sectorDef.name)}</div>
        <div class="story-text" id="cine-text"></div>
        <div class="objective" id="cine-obj" style="border-color:${acc}55;background:${acc}0c">
          <span style="color:${acc};letter-spacing:0.25em;font-size:11px">▸ ${t('intro.objective')}</span><br>
          <span style="line-height:1.8">${L(sectorDef.objective)}</span>
        </div>
        <div><button class="btn" id="cine-go" style="margin-top:24px;opacity:0;transition:opacity 0.5s;border-color:${acc}66">${t('intro.continue')}</button></div>
      </div>
      <div class="cine-hint mono">${t('story.next')}</div>
    `);
    s.classList.add('cinema');
    // letterbox bars slide in like a film starting
    const bars = s.querySelectorAll('.bar');
    bars.forEach((b) => { b.style.transition = 'height 0.8s cubic-bezier(0.3,1,0.4,1)'; b.style.height = '0px'; });
    requestAnimationFrame(() => bars.forEach((b) => { b.style.height = 'max(64px, 9vh)'; }));

    // typewriter narration — click/enter completes the text, then continues
    const textEl = s.querySelector('#cine-text');
    const objEl = s.querySelector('#cine-obj');
    const goBtn = s.querySelector('#cine-go');
    let i = 0, finished = false, dead = false;
    const revealRest = () => {
      finished = true;
      textEl.textContent = story;
      objEl.style.opacity = '1';
      goBtn.style.opacity = '1';
    };
    const tick = () => {
      if (dead || finished) return;
      i += 1;
      textEl.innerHTML = `${story.slice(0, i).replace(/\n/g, '<br>')}<span class="cursor">▌</span>`;
      if (i >= story.length) { revealRest(); return; }
      this._cineTimer = setTimeout(tick, story[i - 1] === '\n' ? 340 : 26);
    };
    tick();
    const done = () => {
      if (dead) return;
      dead = true;
      clearTimeout(this._cineTimer);
      window.removeEventListener('keydown', onKey);
      this.game.audio.sfx('uiClick');
      onContinue();
    };
    const advance = () => {
      if (this.currentScreen !== 'screen-sectorintro') { dead = true; window.removeEventListener('keydown', onKey); return; }
      if (!finished) { clearTimeout(this._cineTimer); revealRest(); } else done();
    };
    const onKey = (e) => { if (e.key === 'Enter' || e.key === ' ') advance(); };
    window.addEventListener('keydown', onKey);
    s.addEventListener('click', (e) => { if (e.target !== goBtn) advance(); });
    goBtn.addEventListener('click', (e) => { e.stopPropagation(); done(); });
  }

  // ---------- SECTOR START CHOICE (Sector Key owners) ----------
  showSectorStart() {
    const s = this.screen('screen-sectorstart', `
      <div class="panel" style="text-align:center">
        <h2>${t('sector_start.title')}</h2>
        <button class="btn" data-s="1">${t('sector_start.s1')}</button>
        <button class="btn" data-s="2">⌘ ${t('sector_start.s2')}</button>
        <button class="btn small" data-s="back">${t('menu.back')}</button>
      </div>
    `);
    this.bind(s, '.btn', (b) => {
      if (b.dataset.s === 'back') this.showMenu();
      else this.game.startRun(+b.dataset.s);
    });
  }

  // ---------- SKILL TREE ----------
  // ---------- SKILL TREE — six-arm snowflake mind-map ----------
  showSkillTree() {
    const meta = this.game.meta;
    const SIZE = 800, C = SIZE / 2;
    const branches = Object.keys(SKILL_BRANCHES);
    const branchAngle = {};
    branches.forEach((b, i) => { branchAngle[b] = -Math.PI / 2 + (i * Math.PI * 2) / branches.length; });
    const RADII = [88, 152, 218, 288, 362];

    // position every node radially; siblings on the same tier fan out ±
    const pos = {};
    for (const br of branches) {
      const byTier = {};
      for (const nd of SKILL_NODES.filter((n) => n.branch === br)) {
        (byTier[nd.tier] = byTier[nd.tier] || []).push(nd);
      }
      for (const tier in byTier) {
        const list = byTier[tier];
        list.forEach((nd, k) => {
          const spread = list.length > 1 ? (k - (list.length - 1) / 2) * 0.30 : 0;
          const a = branchAngle[br] + spread;
          const r = RADII[Math.min(+tier, RADII.length - 1)];
          pos[nd.id] = { x: C + Math.cos(a) * r, y: C + Math.sin(a) * r };
        });
      }
    }

    // SVG: decorative snowflake spokes + prerequisite links
    let svg = '';
    for (const br of branches) {
      const a = branchAngle[br];
      svg += `<line x1="${C}" y1="${C}" x2="${C + Math.cos(a) * 320}" y2="${C + Math.sin(a) * 320}" stroke="rgba(0,240,255,0.06)" stroke-width="1"/>`;
    }
    for (const rr of RADII) svg += `<circle cx="${C}" cy="${C}" r="${rr}" fill="none" stroke="rgba(0,240,255,0.05)" stroke-width="1" stroke-dasharray="3 7"/>`;
    for (const nd of SKILL_NODES) {
      const p = pos[nd.id];
      const owned = meta.hasSkill(nd.id);
      const from = nd.requires.length ? pos[nd.requires[0]] : { x: C, y: C };
      const col = SKILL_BRANCHES[nd.branch].color;
      svg += `<line x1="${from.x}" y1="${from.y}" x2="${p.x}" y2="${p.y}" stroke="${owned ? col : 'rgba(255,255,255,0.12)'}" stroke-width="${owned ? 2 : 1}" ${owned ? `style="filter:drop-shadow(0 0 4px ${col})"` : ''}/>`;
      if (nd.requires.length > 1) {
        const f2 = pos[nd.requires[1]];
        svg += `<line x1="${f2.x}" y1="${f2.y}" x2="${p.x}" y2="${p.y}" stroke="${owned ? col : 'rgba(255,255,255,0.09)'}" stroke-width="1" stroke-dasharray="4 4"/>`;
      }
    }

    // node buttons
    const nodesHtml = SKILL_NODES.map((nd) => {
      const p = pos[nd.id];
      const st = nodeState(meta, nd);
      const col = SKILL_BRANCHES[nd.branch].color;
      const styles = {
        owned: `border-color:${col};color:${col};box-shadow:0 0 16px ${col}66, inset 0 0 12px ${col}22;background:rgba(0,0,0,0.55)`,
        available: `border-color:${col};color:#fff;background:rgba(0,0,0,0.6);box-shadow:0 0 10px ${col}44;animation:pulse 2s infinite`,
        poor: `border-color:rgba(255,255,255,0.25);color:var(--text-dim);background:rgba(0,0,0,0.55)`,
        locked: `border-color:rgba(255,255,255,0.1);color:rgba(120,140,160,0.4);background:rgba(0,0,0,0.5)`,
      }[st];
      return `<div class="sk-node" data-sk="${nd.id}" style="left:${p.x - 23}px;top:${p.y - 23}px;${styles}">${st === 'locked' ? '🔒' : nd.icon}</div>`;
    }).join('');

    // center core
    const coreHtml = `<div class="sk-node" style="left:${C - 27}px;top:${C - 27}px;width:54px;height:54px;border-color:#fff;color:#fff;box-shadow:0 0 22px rgba(255,255,255,0.4);font-size:20px;cursor:default">❄</div>`;

    const legend = branches.map((b) => `<span style="color:${SKILL_BRANCHES[b].color};margin:0 7px;font-size:10px;letter-spacing:0.15em">● ${L(SKILL_BRANCHES[b].name)}</span>`).join('');
    const s = this.screen('screen-skilltree', `
      <div class="panel" style="text-align:center;max-width:min(760px,96vw);max-height:92vh">
        <h2>❄ ${t('skill.title')}</h2>
        <div class="mono" style="margin:2px 0 6px">${legend}</div>
        <div style="overflow:auto;max-height:58vh;border:1px solid rgba(0,240,255,0.1)">
          <div style="position:relative;width:${SIZE}px;height:${SIZE}px;margin:0 auto">
            <svg width="${SIZE}" height="${SIZE}" style="position:absolute;inset:0">${svg}</svg>
            ${coreHtml}${nodesHtml}
          </div>
        </div>
        <div id="sk-info" class="mono" style="min-height:64px;padding:10px 14px;margin-top:10px;border:1px solid rgba(0,240,255,0.15);background:rgba(0,0,0,0.35);font-size:12px;text-align:left;color:var(--text-dim)">${t('skill.hint')}</div>
        <div class="hint mono" style="margin-top:8px">⬡ ${meta.displayCredits()}</div>
        <button class="btn small" data-act="back" style="margin-top:10px">${t('menu.back')}</button>
      </div>
    `);
    // inspect on hover/first tap; buy on click when available
    const info = s.querySelector('#sk-info');
    const describe = (nd) => {
      const st = nodeState(meta, nd);
      const col = SKILL_BRANCHES[nd.branch].color;
      const stTxt = st === 'owned' ? `✓ ${t('skill.owned')}` : st === 'locked' ? `🔒 ${t('skill.locked')}` : `⬡ ${nd.cost}`;
      info.innerHTML = `<b style="color:${col}">${nd.icon} ${L(nd.name)}</b> <span style="float:right;color:${st === 'available' ? '#fff' : 'var(--text-dim)'}">${stTxt}</span><br><span style="color:var(--text)">${L(nd.desc)}</span>`;
    };
    s.querySelectorAll('[data-sk]').forEach((el) => {
      const nd = SKILL_NODES.find((n) => n.id === el.dataset.sk);
      el.addEventListener('mouseenter', () => describe(nd));
      el.addEventListener('click', () => {
        describe(nd);
        const st = nodeState(meta, nd);
        if (st === 'available') {
          if (meta.buySkill(nd)) {
            this.game.audio.sfx('unlock');
            this._casSpark(el, SKILL_BRANCHES[nd.branch].color); // purchase pop at the node
            this._keepScroll(() => this.showSkillTree());        // re-render without the view jumping
          }
        } else if (st !== 'owned') this.game.audio.sfx('denied');
      });
    });
    this.bind(s, '[data-act="back"]', () => this.showCategory('hangar'));
  }

  // ---------- META (permanent augments) ----------
  showMeta() {
    const meta = this.game.meta;
    const nodes = META_UPGRADES.map((def) => {
      const lv = meta.metaLevel(def.id);
      const maxed = lv >= def.max;
      const cost = meta.metaCost(def);
      const afford = meta.data.credits >= cost;
      return `<div class="meta-node ${maxed ? 'maxed' : ''} ${!maxed && !afford ? 'locked' : ''}" data-id="${def.id}">
        <div class="mn-name">${def.icon} ${L(def.name)} <span class="mn-level">${t('meta.level')} ${lv}/${def.max}</span></div>
        <div class="mn-desc">${L(def.desc)}</div>
        <div class="mn-cost">${maxed ? t('meta.maxed') : '⬡ ' + cost}</div>
      </div>`;
    }).join('');
    const s = this.screen('screen-meta', `
      <div class="panel" style="width:min(880px,94vw)">
        <h2>${t('meta.title')}</h2>
        <div class="mono" style="text-align:center;color:var(--neon-yellow);margin-bottom:16px;letter-spacing:0.15em">
          ${t('meta.credits')}: ⬡ ${meta.displayCredits()}
        </div>
        <div class="meta-grid">${nodes}</div>
        <div style="text-align:center;margin-top:20px">
          <button class="btn small" data-act="back">${t('menu.back')}</button>
          <button class="btn small danger" data-act="reset">${t('meta.reset')}</button>
        </div>
      </div>
    `);
    this.bind(s, '.meta-node', (node) => {
      const def = META_UPGRADES.find((d) => d.id === node.dataset.id);
      if (meta.buy(def)) { this.game.audio.sfx('purchase'); this._casSpark(node, '#4aff8f'); this._keepScroll(() => this.showMeta()); }
      else this.game.audio.sfx('denied');
    });
    this.bind(s, '.btn', (b) => {
      if (b.dataset.act === 'back') this.showMenu();
      else if (b.dataset.act === 'reset') {
        if (!this.resetArmed) {
          this.resetArmed = true;
          b.textContent = t('meta.reset_confirm');
        } else {
          meta.reset();
          this.game.applySettings();
          this.game.audio.sfx('denied');
          this.showMenu();
        }
      }
    });
  }

  // ---------- CORES ----------
  showCores() {
    const meta = this.game.meta;
    const cards = DASH_CORES.map((core) => {
      const unlocked = meta.data.unlockedCores.includes(core.id);
      const selected = meta.data.core === core.id;
      return `<div class="core-card ${selected ? 'selected' : ''} ${!unlocked ? 'locked' : ''}" data-id="${core.id}">
        <div class="cc-icon">${core.icon}</div>
        <div class="cc-name">${L(core.name)}</div>
        <div class="cc-desc">${L(core.desc)}</div>
        ${!unlocked ? `<div class="cc-lock">🔒 ${L(core.unlock.text)}</div>` : selected ? `<div class="cc-lock" style="color:var(--neon-green)">✓ ${t('cores.equipped')}</div>` : ''}
      </div>`;
    }).join('');
    const s = this.screen('screen-cores', `
      <div class="panel" style="width:min(880px,94vw)">
        <h2>${t('cores.title')}</h2>
        <div class="hint" style="margin:0 0 18px">${t('cores.select')}</div>
        <div class="cores-row">${cards}</div>
        <div style="text-align:center;margin-top:20px">
          <button class="btn small" data-act="back">${t('menu.back')}</button>
        </div>
      </div>
    `);
    this.bind(s, '.core-card', (card) => {
      const id = card.dataset.id;
      if (!meta.data.unlockedCores.includes(id)) { this.game.audio.sfx('denied'); return; }
      meta.data.core = id;
      meta.save();
      this.showCores();
    });
    this.bind(s, '.btn', () => this.showMenu());
  }

  // ---------- CODEX ----------
  showCodex() {
    const meta = this.game.meta;
    const enemyRows = Object.entries(ENEMY_TYPES).map(([id, e]) => {
      const seen = meta.data.seenEnemies.includes(id);
      return `<div class="srow"><span class="k" style="color:${seen ? e.color : 'var(--text-dim)'}">${seen ? '◆' : '◇'} ${seen ? L(e.name) : '???'}</span>
        <span class="v" style="font-size:11px;color:var(--text-dim)">${seen ? 'HP ' + e.hp + ' · DMG ' + e.dmg : t('codex.locked')}</span></div>`;
    }).join('');
    const bossRows = Object.entries(BOSSES).map(([id, b]) => {
      const seen = meta.data.seenBosses.includes(id);
      return `<div class="srow"><span class="k" style="color:${seen ? b.color : 'var(--text-dim)'}">${seen ? '★' : '☆'} ${seen ? L(b.name) : '???'}</span>
        <span class="v" style="font-size:11px;color:var(--text-dim)">${seen ? 'HP ' + b.hp : t('codex.locked')}</span></div>`;
    }).join('');
    const s = this.screen('screen-codex', `
      <div class="panel" style="width:min(720px,94vw)">
        <h2>${t('codex.title')}</h2>
        <div class="mono" style="color:var(--neon-cyan);font-size:12px;letter-spacing:0.2em;margin:8px 0">${t('codex.enemies')}</div>
        <div class="stats-table">${enemyRows}</div>
        <div class="mono" style="color:var(--neon-red);font-size:12px;letter-spacing:0.2em;margin:16px 0 8px">${t('codex.bosses')}</div>
        <div class="stats-table">${bossRows}</div>
        <div style="text-align:center;margin-top:14px">
          <button class="btn small" data-act="back">${t('menu.back')}</button>
        </div>
      </div>
    `);
    this.bind(s, '.btn', () => this.showMenu());
  }

  // ---------- SETTINGS ----------
  showSettings(returnTo) {
    const st = this.game.meta.data.settings;
    const s = this.screen('screen-settings', `
      <div class="panel">
        <h2>${t('settings.title')}</h2>
        <div class="settings-row"><label>${t('settings.master')}</label>
          <span style="display:flex;align-items:center;gap:10px"><input type="range" min="0" max="100" value="${st.master * 100}" data-vol="master"><span class="set-val mono" data-val="master" style="color:var(--neon-cyan);min-width:42px;text-align:right">${Math.round(st.master * 100)}%</span></span></div>
        <div class="settings-row"><label>${t('settings.sfx')}</label>
          <span style="display:flex;align-items:center;gap:10px"><input type="range" min="0" max="100" value="${st.sfx * 100}" data-vol="sfx"><span class="set-val mono" data-val="sfx" style="color:var(--neon-cyan);min-width:42px;text-align:right">${Math.round(st.sfx * 100)}%</span></span></div>
        <div class="settings-row"><label>${t('settings.music')}</label>
          <span style="display:flex;align-items:center;gap:10px"><input type="range" min="0" max="100" value="${st.music * 100}" data-vol="music"><span class="set-val mono" data-val="music" style="color:var(--neon-cyan);min-width:42px;text-align:right">${Math.round(st.music * 100)}%</span></span></div>
        <div class="settings-row"><label>🎵 ${t('settings.jukebox')}</label>
          <select id="jukebox-select">
            ${MUSIC_THEMES.map((m) => `<option value="${m.id}" ${(st.musicTheme == null ? -1 : st.musicTheme) === m.id ? 'selected' : ''}>${L(m.name)}</option>`).join('')}
          </select></div>
        <div class="settings-row"><label>${t('settings.lang')}</label>
          <select id="lang-select">
            <option value="en" ${st.lang === 'en' ? 'selected' : ''}>English</option>
            <option value="ko" ${st.lang === 'ko' ? 'selected' : ''}>한국어</option>
          </select></div>
        <div class="settings-row"><label>${t('settings.shake')}</label>
          <button class="toggle-btn ${st.shake ? 'on' : ''}" data-tgl="shake">${st.shake ? t('settings.on') : t('settings.off')}</button></div>
        <div class="settings-row"><label>${t('settings.quality')}</label>
          <button class="toggle-btn ${st.quality === 'high' ? 'on' : ''}" data-tgl="quality">${st.quality === 'high' ? t('settings.high') : t('settings.low')}</button></div>
        <div class="settings-row"><label>${t('settings.fullscreen')}</label>
          <button class="toggle-btn" data-tgl="fs">⛶</button></div>
        <div style="border-top:1px solid rgba(0,240,255,0.15);margin-top:14px;padding-top:12px">
          <div class="mono" style="color:var(--neon-cyan);font-size:12px;letter-spacing:0.15em;margin-bottom:4px">${t('settings.turn')}</div>
          <div class="hint" style="margin:0 0 8px;text-align:left;line-height:1.6">${t('settings.turn_help')}</div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <input id="turn-url" class="mono" placeholder="turn:… (URL)" style="background:rgba(0,240,255,0.05);border:1px solid var(--panel-border);color:#fff;padding:9px;font-size:12px;outline:none">
            <div style="display:flex;gap:6px">
              <input id="turn-user" class="mono" placeholder="username" style="flex:1;background:rgba(0,240,255,0.05);border:1px solid var(--panel-border);color:#fff;padding:9px;font-size:12px;outline:none">
              <input id="turn-cred" class="mono" placeholder="credential" style="flex:1;background:rgba(0,240,255,0.05);border:1px solid var(--panel-border);color:#fff;padding:9px;font-size:12px;outline:none">
            </div>
            <div><button class="btn small" style="min-width:auto" data-act="turnsave">${t('settings.turn_save')}</button>
              <button class="btn small" style="min-width:auto" data-act="turnclear">${t('settings.turn_clear')}</button>
              <span id="turn-status" class="mono" style="font-size:11px;color:var(--neon-green);margin-left:8px"></span></div>
          </div>
        </div>
        <div style="text-align:center;margin-top:18px">
          <button class="btn small" data-act="back">${t('menu.back')}</button>
        </div>
        <div class="hint mono" style="text-align:center;margin-top:12px;opacity:0.45;font-size:10px">NEON PROTOCOL · v1.0 · 2026</div>
      </div>
    `);
    // load saved TURN into the fields
    try {
      const saved = JSON.parse(localStorage.getItem('np_turn') || 'null');
      if (saved) {
        s.querySelector('#turn-url').value = saved.urls || '';
        s.querySelector('#turn-user').value = saved.username || '';
        s.querySelector('#turn-cred').value = saved.credential || '';
        s.querySelector('#turn-status').textContent = '● ' + t('settings.turn_on');
      }
    } catch (e) { /* ignore */ }
    s.querySelectorAll('#turn-url,#turn-user,#turn-cred').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
    s.querySelectorAll('input[type=range]').forEach((r) => {
      r.addEventListener('input', () => {
        const kind = r.dataset.vol;
        st[kind] = r.value / 100;
        this.game.audio.setVolume(kind, st[kind]);
        this.game.meta.save();
        const valEl = s.querySelector(`[data-val="${kind}"]`);
        if (valEl) valEl.textContent = Math.round(r.value) + '%';
        if (kind !== 'music') this.game.audio.sfx('uiHover');
      });
    });
    const jb = s.querySelector('#jukebox-select');
    if (jb) jb.addEventListener('change', (e) => {
      const v = +e.target.value; st.musicTheme = v;
      this.game.audio.forceRoot = v >= 0 ? v : null;
      if (v >= 0) this.game.audio.setRoot(v);
      this.game.meta.save(); this.game.audio.sfx('uiClick');
    });
    s.querySelector('#lang-select').addEventListener('change', (e) => {
      st.lang = e.target.value;
      setLang(st.lang);
      this.game.meta.save();
      this.game.refreshStaticText();
      this.showSettings(returnTo);
    });
    this.bind(s, '.toggle-btn', (b) => {
      const k = b.dataset.tgl;
      if (k === 'shake') { st.shake = !st.shake; this.game.effects.shakeEnabled = st.shake; }
      else if (k === 'quality') { st.quality = st.quality === 'high' ? 'low' : 'high'; this.game.effects.quality = st.quality === 'high' ? 1 : 0.45; }
      else if (k === 'fs') {
        if (document.fullscreenElement) document.exitFullscreen();
        else document.documentElement.requestFullscreen().catch(() => {});
        return;
      }
      this.game.meta.save();
      this.showSettings(returnTo);
    });
    this.bind(s, '.btn', (b) => {
      const act = b.dataset.act;
      if (act === 'turnsave') {
        const url = s.querySelector('#turn-url').value.trim();
        if (!url) { s.querySelector('#turn-status').textContent = '✕ URL?'; this.game.audio.sfx('denied'); return; }
        localStorage.setItem('np_turn', JSON.stringify({ urls: url, username: s.querySelector('#turn-user').value.trim(), credential: s.querySelector('#turn-cred').value.trim() }));
        s.querySelector('#turn-status').textContent = '● ' + t('settings.turn_on');
        this.game.audio.sfx('purchase');
        return;
      }
      if (act === 'turnclear') {
        localStorage.removeItem('np_turn');
        s.querySelector('#turn-url').value = ''; s.querySelector('#turn-user').value = ''; s.querySelector('#turn-cred').value = '';
        s.querySelector('#turn-status').textContent = '';
        this.game.audio.sfx('uiBack');
        return;
      }
      if (returnTo === 'pause') this.showPause();
      else this.showMenu();
    });
  }

  // ---------- PAUSE ----------
  showPause() {
    const s = this.screen('screen-pause', `
      <div class="panel" style="text-align:center">
        <h2>${t('pause.title')}</h2>
        <button class="btn" data-act="resume">${t('menu.resume')}</button>
        <button class="btn" data-act="settings">${t('menu.settings')}</button>
        <button class="btn danger" data-act="quit">${t('menu.quit')}</button>
      </div>
    `);
    this.bind(s, '.btn', (b) => {
      const act = b.dataset.act;
      if (act === 'resume') this.game.togglePause();
      else if (act === 'settings') this.showSettings('pause');
      else if (act === 'quit') this.game.abortRun();
    });
  }

  // ---------- LEVEL UP ----------
  // one card template for every upgrade offer — the effect is readable at a glance:
  // category-colored icon badge, rarity frame, and the key number pulled out big.
  upgradeCardHtml(u, i, count, opts = {}) {
    const cat = CATEGORIES[u.cat];
    const desc = L(u.desc);
    // pull the first magnitude out of the description ("+25%", "-15%", "+1", "×2"…)
    const m = desc.match(/[+\-−×]\s?\d+(?:\.\d+)?%?/);
    const chip = m ? m[0].replace(' ', '') : '';
    const stacks = count != null
      ? (count > 0 ? `${t('archive.max')} ${count}/${u.max} · [${i + 1}]` : `${t('archive.max')} ${u.max} · [${i + 1}]`)
      : '';
    return `<div class="card r-${u.rarity}" data-i="${i}" style="${opts.style || ''}">
      <div class="rarity"><span class="r-gem r-gem-${u.rarity}"></span>${u.rarity} · <span style="color:${cat.color}">${L(cat.name)}</span></div>
      <div class="icon-badge" style="--cat:${cat.color}"><span class="icon" style="margin:0">${u.icon}</span></div>
      ${chip ? `<div class="fx-chip" style="color:${cat.color};text-shadow:0 0 10px ${cat.color}88">${chip}</div>` : '<div class="fx-chip" style="opacity:0.25">◆</div>'}
      <div class="name">${L(u.name)}</div>
      <div class="desc">${desc}</div>
      ${stacks ? `<div class="stacks">${stacks}</div>` : ''}
    </div>`;
  }

  showLevelUp(choices, rerollsLeft) {
    const cards = choices.map((u, i) => this.upgradeCardHtml(u, i, this.game.player.upgradeCounts[u.id] || 0)).join('');
    const s = this.screen('screen-levelup', `
      <div style="text-align:center">
        <h2 class="mono" style="color:var(--neon-magenta);letter-spacing:0.3em;font-size:18px;text-shadow:0 0 12px rgba(255,47,214,0.7);margin-bottom:24px">
          ${t('levelup.title')}</h2>
        <div class="card-row">${cards}</div>
        <div style="margin-top:20px">
          <button class="btn small" data-act="reroll" ${rerollsLeft <= 0 ? 'disabled' : ''}>⟳ ${t('levelup.reroll', { n: rerollsLeft })}</button>
        </div>
      </div>
    `);
    // brief input guard so a stray click can't instantly pick a card
    const openedAt = performance.now();
    this.bind(s, '.card', (card) => {
      if (performance.now() - openedAt < 450) return;
      this.game.pickUpgrade(choices[+card.dataset.i]);
    });
    this.bind(s, '.btn', () => this.game.rerollUpgrades());
  }

  // ---------- EPIC REWARD (elite node) ----------
  showEpicReward(u) {
    const s = this.screen('screen-epic', `
      <div style="text-align:center">
        <h2 class="mono" style="color:var(--neon-yellow);letter-spacing:0.3em;font-size:18px;text-shadow:0 0 12px rgba(255,233,74,0.7);margin-bottom:24px">
          ★ ELITE REWARD ★</h2>
        <div class="card-row">
          <div class="card r-${u.rarity}" data-i="0">
            <div class="rarity">${u.rarity}</div>
            <div class="icon">${u.icon}</div>
            <div class="name">${L(u.name)}</div>
            <div class="desc">${L(u.desc)}</div>
            <div class="stacks">✓</div>
          </div>
        </div>
      </div>
    `);
    this.bind(s, '.card', () => this.game.takeEpicReward(u));
  }

  // ---------- PATH SELECT ----------
  showPath(options) {
    const descKey = { combat: 'path.combat_desc', elite: 'path.elite_desc', cache: 'path.cache_desc', repair: 'path.repair_desc', boss: 'path.boss_desc', bonus: 'path.bonus_desc', event: 'path.event_desc' };
    const nameKey = { combat: 'path.combat', elite: 'path.elite', cache: 'path.cache', repair: 'path.repair', boss: 'path.boss', bonus: 'path.bonus', event: 'path.event' };
    const colors = { combat: 'var(--neon-cyan)', elite: 'var(--neon-yellow)', cache: 'var(--neon-green)', repair: 'var(--neon-green)', boss: 'var(--neon-red)', bonus: '#ff5e8a', event: '#c084fc' };
    // each branch has a different difficulty — shown as a danger rating
    const danger = { repair: 1, combat: 2, cache: 3, elite: 4, boss: 5 };
    const dangerBar = (n) => {
      let s2 = '';
      for (let i = 0; i < 5; i++) s2 += i < n ? '◆' : '◇';
      return s2;
    };
    const dangerColor = ['', '#4aff8f', '#00f0ff', '#ffe94a', '#ff7b00', '#ff3b5c'];
    const cards = options.map((o, i) => `
      <div class="card" data-t="${o}" style="min-height:210px">
        <div class="icon" style="color:${colors[o]}">${NODE_ICONS[o]}</div>
        <div class="name" style="color:${colors[o]}">${t(nameKey[o])}</div>
        <div class="desc">${t(descKey[o])}</div>
        <div class="mono" style="font-size:10px;letter-spacing:0.2em;color:${dangerColor[danger[o]]};margin-top:6px;text-align:center">
          ${t('path.danger')} ${dangerBar(danger[o])}</div>
        <div class="stacks">[${i + 1}]</div>
      </div>`).join('');
    const s = this.screen('screen-path', `
      <div style="text-align:center">
        <h2 class="mono" style="color:var(--neon-cyan);letter-spacing:0.3em;font-size:18px;text-shadow:0 0 12px rgba(0,240,255,0.7);margin-bottom:24px">
          ${t('path.title')}</h2>
        <div class="card-row">${cards}</div>
      </div>
    `);
    this.bind(s, '.card', (card) => this.game.choosePath(card.dataset.t));
  }

  // ---------- GAME OVER / VICTORY ----------
  showResults(victory, data) {
    const rows = [
      [t('over.sector'), data.sector],
      [t('over.wave'), data.waves],
      [t('over.kills'), data.kills],
      [t('over.dashes'), data.dashes],
      [t('over.level'), data.level],
      [t('over.time'), formatTime(data.time)],
      [t('over.kpm'), data.time > 20 ? (data.kills / (data.time / 60)).toFixed(1) + '/min' : '—'],
      [t('over.credits'), '⬡ ' + data.credits],
      [t('over.rubies'), '◆ ' + (data.rubies || 0)],
    ].map(([k, v]) => `<div class="srow"><span class="k">${k}</span><span class="v">${v}</span></div>`).join('');
    const unlocks = (data.unlocks || []).map((c) =>
      `<div class="unlock-banner">✦ ${t('unlock.banner', { name: L(c.name) })}</div>`).join('');
    const s = this.screen('screen-over', `
      <div class="panel" style="text-align:center;min-width:min(520px,92vw)">
        <div class="big-result ${victory ? 'victory' : 'defeat'}">${victory ? t('over.victory') : t('over.defeat')}</div>
        ${data.grade ? `<div style="margin:6px 0 10px"><span style="font-family:var(--font-display);font-size:44px;font-weight:900;color:${GRADE_COLOR[data.grade.grade] || '#fff'};text-shadow:0 0 20px ${GRADE_COLOR[data.grade.grade] || '#fff'}">${data.grade.grade}</span>
          <span class="mono" style="color:var(--text-dim);font-size:12px;margin-left:8px">${t('over.grade')} · ${data.grade.score}</span></div>` : ''}
        ${data.contract ? `<div class="unlock-banner" style="border-color:${data.contract.ok ? '#4aff8f' : '#ff5e6a'}">${data.contract.ok ? '✓ ' + t('ch.contract_ok') + ' ◆' + data.contract.rubies : '✗ ' + t('ch.contract_fail')}</div>` : ''}
        ${data.newBest ? `<div class="unlock-banner">◆ ${t('over.newbest')} ◆</div>` : ''}
        ${unlocks}
        <div class="stats-table">${rows}</div>
        <button class="btn" data-act="retry">${t('menu.retry')}</button>
        <button class="btn" data-act="menu">${t('menu.mainmenu')}</button>
      </div>
    `);
    this.bind(s, '.btn', (b) => {
      if (b.dataset.act === 'retry') this.game.startRun();
      else this.game.toMenu();
    });
  }

  // ---------- HUD ----------
  buildPips(n) {
    this.el.pips.innerHTML = '';
    for (let i = 0; i < n; i++) {
      const d = document.createElement('div');
      d.className = 'pip';
      this.el.pips.appendChild(d);
    }
  }

  updateHUD(world) {
    const p = world.player;
    const sh01 = Math.max(0, p.shield / p.maxShield);
    const hp01 = Math.max(0, p.hp / p.maxHp);
    this.el.shield.style.transform = `scaleX(${sh01})`;
    this.el.hp.style.transform = `scaleX(${hp01})`;
    // ghost bars trail behind on damage, snap forward on heal
    this.el.shieldGhost.style.transform = `scaleX(${sh01})`;
    this.el.hpGhost.style.transform = `scaleX(${hp01})`;
    this.el.shieldVal.textContent = `${Math.ceil(p.shield)}/${p.maxShield}`;
    this.el.hpVal.textContent = `${Math.ceil(p.hp)}/${p.maxHp}`;
    this.el.xp.style.transform = `scaleX(${world.isCoop ? Math.min(1, world.teamXp / world.teamXpNeed) : Math.min(1, p.xp / p.xpNeed)})`;
    this.el.level.textContent = `LV ${world.isCoop ? world.teamLevel : p.level}`;
    // pips
    const pips = this.el.pips.children;
    if (pips.length !== p.maxDashCharges) this.buildPips(p.maxDashCharges);
    for (let i = 0; i < pips.length; i++) {
      const full = p.dashCharges >= i + 1;
      const charging = !full && p.dashCharges > i;
      pips[i].className = 'pip' + (full ? ' full' : charging ? ' charging' : '');
    }
    if (world.isCoop) {
      this.el.sector.textContent = 'OVERCLOCK PROTOCOL';
      this.el.wave.textContent = `${t('coop.wave')} ${world.wave}/12 · LV ${world.teamLevel}`;
    } else {
      this.el.sector.textContent = L(world.sectorDef.name);
      this.el.wave.textContent = world.nodeType === 'boss'
        ? 'BOSS'
        : `${t('hud.wave')} ${world.wave}/${world.wavesInNode} · ${NODE_ICONS[world.nodeType]} ${world.nodeIndex + 1}/4`;
    }
    this.el.credits.innerHTML = `⬡ ${world.creditsEarned} &nbsp;<span style="color:#ff5e8a">◆ ${this.game.meta.displayRubies()}</span>`;
    // boss bar
    const boss = world.boss && world.enemies.includes(world.boss) ? world.boss : null;
    this.el.bossWrap.classList.toggle('visible', !!boss);
    if (boss) {
      this.el.bossName.textContent = L(boss.def.name);
      this.el.bossBar.style.transform = `scaleX(${Math.max(0, boss.hp / boss.maxHp)})`;
    }
    // combo
    if (p.combo >= 3) {
      this.el.combo.classList.add('visible');
      this.el.combo.textContent = `${t('combo.label')} ×${p.combo}`;
    } else {
      this.el.combo.classList.remove('visible');
    }
  }

  setHint(text) { this.el.hint.textContent = text; }

  announce(text, color = '#ffffff') {
    const el = this.el.announce;
    el.textContent = text;
    el.style.color = color;
    el.style.textShadow = `0 0 20px ${color}, 0 0 60px ${color}`;
    el.style.transition = 'none';
    el.style.opacity = '1';
    if (this.announceTimeout) clearTimeout(this.announceTimeout);
    this.announceTimeout = setTimeout(() => {
      el.style.transition = 'opacity 0.8s';
      el.style.opacity = '0';
    }, 1300);
  }

  flashDamage() {
    const el = this.el.damageFlash;
    el.style.transition = 'none';
    el.style.opacity = '1';
    requestAnimationFrame(() => {
      el.style.transition = 'opacity 0.4s';
      el.style.opacity = '0';
    });
  }
}
