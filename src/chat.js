// chat.js — global realtime lobby chat over MQTT.
//
// Completely independent of the coop/pvp Net layer: it keeps its OWN always-on MQTT
// connection to a shared public topic, so every player who has the game open is in the
// same room, whether they're sitting in the menu or mid-boss-fight. Messages arrive as
// toast notifications during gameplay and you can pop the panel open and type without
// leaving the run. Reuses the vendored window.mqtt client (no extra dependency).
import { t } from './i18n.js';

// Chat traffic is tiny and latency-insensitive, so we don't race brokers like the game
// relay does — we just try a short list in order and let mqtt.js auto-reconnect.
const CHAT_BROKERS = [
  'wss://broker-cn.emqx.io:8084/mqtt',      // East Asia (lowest RTT from KR)
  'wss://broker.emqx.io:8084/mqtt',         // global
  'wss://broker.hivemq.com:8884/mqtt',      // EU fallback
];
const TOPIC = 'neonproto2/chat/global';     // one shared world channel
const MAX_MSG = 200;                         // characters per message
const HISTORY = 120;                         // messages kept in memory / DOM
const BEACON_MS = 15000;                     // presence heartbeat
const PRESENCE_TTL = 45000;                  // drop a peer we haven't heard from in this long
const RATE_MS = 700;                         // min gap between our own sends

// stable per-name hue so each speaker keeps one readable colour
function nameHue(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  return h % 360;
}

export class Chat {
  constructor(game) {
    this.game = game;
    this.client = null;
    this.brokerIdx = 0;
    this.connected = false;
    this.destroyed = false;
    this.id = 'c_' + Math.random().toString(36).slice(2, 10);
    this.profile = { name: 'Player', title: '', admin: false };
    this.messages = [];             // world channel {id,u,ttl,m,ts,self,admin}
    this.clubMessages = [];         // club channel
    this.peers = new Map();         // world id -> {name, at}
    this.lastSeen = new Map();      // name -> last-seen ms (for the friends tab)
    this.clubPeers = new Map();     // club id -> {name, at}
    this.unread = 0; this.clubUnread = 0;
    this.open = false;
    this.channel = 'world';         // 'world' | 'club'
    this.lastSend = 0;
    this._beaconTimer = null;
    this._pruneTimer = null;
    this._toasts = [];
    this._built = false;
    // social state (device-level)
    try { this.friends = JSON.parse(localStorage.getItem('np_friends') || '[]'); } catch (e) { this.friends = []; }
    try { this.club = JSON.parse(localStorage.getItem('np_club') || 'null'); } catch (e) { this.club = null; }
  }

  _clubTopic() { return this.club ? 'neonproto2/club/' + this.club.code : null; }
  isFriend(n) { return this.friends.includes(n); }
  toggleFriend(n) {
    if (!n) return;
    const i = this.friends.indexOf(n);
    if (i >= 0) this.friends.splice(i, 1); else this.friends.unshift(n);
    this.friends = this.friends.slice(0, 40);
    try { localStorage.setItem('np_friends', JSON.stringify(this.friends)); } catch (e) {}
  }
  _saveClub() { try { localStorage.setItem('np_club', JSON.stringify(this.club)); } catch (e) {} }

  // ---- lifecycle ----------------------------------------------------------
  setProfile(name, title, admin) {
    this.profile = { name: (name || 'Player').slice(0, 16), title: title || '', admin: !!admin };
    if (this._built) this._syncOnline();
  }

  start() {
    if (this.destroyed || !this._mqttOk()) return;
    if (!this._built) this._build();
    if (this.client) return;        // already connecting/connected
    this._connect(0);
  }

  _mqttOk() { return typeof window.mqtt !== 'undefined'; }

  _connect(idx) {
    if (this.destroyed || idx >= CHAT_BROKERS.length) return;
    this.brokerIdx = idx;
    let opened = false;
    let client;
    try {
      client = window.mqtt.connect(CHAT_BROKERS[idx], {
        clientId: 'npc_' + this.id + '_' + Math.random().toString(36).slice(2, 6),
        clean: true, keepalive: 30, reconnectPeriod: 4000, connectTimeout: 8000,
        will: { topic: TOPIC, payload: JSON.stringify({ t: 'bye', i: this.id }), qos: 0 },
      });
    } catch (e) { this._connect(idx + 1); return; }
    this.client = client;

    // if this broker never opens, fall through to the next one
    const failTimer = setTimeout(() => {
      if (!opened && !this.destroyed) { try { client.end(true); } catch (e) {} this.client = null; this._connect(idx + 1); }
    }, 9000);

    client.on('connect', () => {
      if (this.destroyed) { try { client.end(true); } catch (e) {} return; }
      opened = true; clearTimeout(failTimer);
      this.connected = true;
      client.subscribe(TOPIC, { qos: 0 }, () => {
        this._beacon();                 // announce presence
        this._startTimers();
        this._setStatus(true);
      });
      const ct = this._clubTopic();
      if (ct) client.subscribe(ct, { qos: 0 }, () => this._beacon('club'));
    });
    client.on('reconnect', () => { this.connected = false; this._setStatus(false); });
    client.on('close', () => { this.connected = false; this._setStatus(false); });
    client.on('message', (topic, payload) => this._onWire(payload, topic));
    client.on('error', () => {
      if (opened || this.destroyed) return;
      clearTimeout(failTimer);
      try { client.end(true); } catch (e) {}
      this.client = null;
      this._connect(idx + 1);
    });
  }

  _startTimers() {
    clearInterval(this._beaconTimer);
    clearInterval(this._pruneTimer);
    this._beaconTimer = setInterval(() => this._beacon(), BEACON_MS);
    this._pruneTimer = setInterval(() => this._prune(), 6000);
  }

  destroy() {
    this.destroyed = true;
    clearInterval(this._beaconTimer);
    clearInterval(this._pruneTimer);
    try { this._pub({ t: 'bye', i: this.id }); } catch (e) {}
    try { this.client && this.client.end(true); } catch (e) {}
  }

  // ---- wire protocol ------------------------------------------------------
  _now() { try { return performance.now(); } catch (e) { return 0; } }
  _pub(obj, ch) { try { const topic = ch === 'club' ? this._clubTopic() : TOPIC; if (topic && this.client) this.client.publish(topic, JSON.stringify(obj), { qos: 0 }); } catch (e) { /* dropped */ } }

  _beacon(ch) {
    const b = { t: 'hi', i: this.id, u: this.profile.name, T: this.profile.title, a: this.profile.admin ? 1 : 0 };
    if (ch) { this._pub(b, ch); return; }
    this._pub(b, 'world');
    if (this.club) this._pub(b, 'club');
  }

  _onWire(payload, topic) {
    if (this.destroyed) return;
    let m;
    try { m = JSON.parse(payload.toString()); } catch (e) { return; }
    if (!m || m.i === this.id) return;   // ignore our own echoes
    const ch = (topic && this._clubTopic() && topic === this._clubTopic()) ? 'club' : 'world';
    const peers = ch === 'club' ? this.clubPeers : this.peers;
    if (m.t === 'hi') {
      const known = peers.has(m.i);
      peers.set(m.i, { name: m.u, at: this._now() });
      if (!known) this._beacon(ch);      // reply so the newcomer sees us too
      this._syncOnline();
      return;
    }
    if (m.t === 'bye') { const pr = peers.get(m.i); if (pr) this.lastSeen.set(pr.name, this._now()); if (peers.delete(m.i)) this._syncOnline(); return; }
    if (m.t === 'inv' && m.to === this.id) { this._showInvite(m); return; }   // friend play-invite
    if (m.t === 'fx' && m.fx && ch === 'world') { this._playFx(m.fx, (m.u || '?').slice(0, 16)); return; }
    if (m.t === 'm') {
      peers.set(m.i, { name: m.u, at: this._now() });
      this._accept({ id: m.i, u: (m.u || '?').slice(0, 16), ttl: (m.T || '').slice(0, 24), m: (m.m || '').slice(0, MAX_MSG), ts: Date.now(), self: false, admin: !!m.a }, ch);
      this._syncOnline();
    }
  }

  _prune() {
    const now = this._now();
    let changed = false;
    for (const map of [this.peers, this.clubPeers]) for (const [id, p] of map) if (now - p.at > PRESENCE_TTL) { this.lastSeen.set(p.name, p.at); map.delete(id); changed = true; }
    if (changed) this._syncOnline();
  }

  // ---- sending ------------------------------------------------------------
  send(text) {
    const raw = (text || '').split('').filter((c) => c.charCodeAt(0) >= 32 && c.charCodeAt(0) !== 127).join('').replace(/\s+/g, ' ').trim().slice(0, MAX_MSG);
    if (!raw) return false;
    // slash-command easter eggs — intercepted, never rate-limited like normal chat
    if (raw[0] === '/') { this._cmd(raw.slice(1).toLowerCase()); return true; }
    const ch = this.channel;
    if (ch === 'club' && !this.club) { this._sysLine(t('club.join_first')); return false; }
    const now = this._now();
    if (now - this.lastSend < RATE_MS) return false; // simple flood guard
    this.lastSend = now;
    const msg = { id: this.id, u: this.profile.name, ttl: this.profile.title, m: raw, ts: Date.now(), self: true, admin: this.profile.admin };
    this._accept(msg, ch);                           // optimistic local echo
    this._pub({ t: 'm', i: this.id, u: this.profile.name, T: this.profile.title, m: raw, a: this.profile.admin ? 1 : 0 }, ch);
    return true;
  }

  // ---- slash-command easter eggs -----------------------------------------
  _cmd(cmd) {
    const c = (cmd.split(' ')[0] || '');
    const BROADCAST = ['party', 'rain', 'love', 'snow', 'fireworks', 'fw', 'matrix', 'gg', 'boom', 'stars'];
    const LOCAL = ['glitch', 'rgb', 'flip', 'zoom'];
    try { this.game._syncChatProfile && this.game._syncChatProfile(); } catch (e) {}
    if (c === '' || c === 'help') {
      this._sysLine('✦ ' + t('chat.cmds') + ': /party /rain /love /snow /fireworks /matrix /stars /gg /boom /glitch /rgb /flip /zoom /casino');
      return;
    }
    if (c === 'casino' || c === '777') {   // hidden entry to the casino chapter
      this.close();
      try { this.game.ui.showCasino(); } catch (e) {}
      this._sysLine('🎲 ' + t('cas.title'));
      return;
    }
    const name = c === 'fw' ? 'fireworks' : c;
    if (BROADCAST.includes(c)) {
      this._playFx(name, this.profile.name);
      this._pub({ t: 'fx', i: this.id, u: this.profile.name, fx: name });
      this._sysLine('✦ ' + this.profile.name + ' → /' + name);
      try { this.game.audio.sfx('unlock'); } catch (e) {}
    } else if (LOCAL.includes(c)) {
      this._playFx(name, this.profile.name);
      this._sysLine('✦ /' + name);
    } else {
      this._sysLine('? /' + c + ' — /help');
    }
  }

  _sysLine(text) {
    if (!this._built) return;
    const row = document.createElement('div');
    row.className = 'chat-msg';
    row.innerHTML = '';
    const s = document.createElement('span');
    s.style.cssText = 'color:#ffd75e;font-family:var(--font-mono);font-size:12px';
    s.textContent = text;
    row.appendChild(s);
    this.dom.log.appendChild(row);
    while (this.dom.log.children.length > HISTORY) this.dom.log.removeChild(this.dom.log.firstChild);
    this._scrollBottom();
  }

  // fullscreen, pointer-through visual effects driven by the Web Animations API
  _playFx(name, byName) {
    const fx = this._built && this.dom.fx;
    if (!fx) return;
    const W = window.innerWidth, H = window.innerHeight;
    const spawn = (html, css, frames, dur, delay = 0) => {
      const el = document.createElement('div'); el.innerHTML = html; el.style.cssText = 'position:absolute;pointer-events:none;will-change:transform,opacity;' + css;
      fx.appendChild(el);
      const anim = el.animate(frames, { duration: dur, delay, easing: 'linear', fill: 'forwards' });
      anim.onfinish = () => el.remove();
      return el;
    };
    const rnd = (a, b) => a + Math.random() * (b - a);
    const label = () => { if (byName) this._fxLabel(byName + ' ✦ /' + name); };
    switch (name) {
      case 'party': label(); for (let i = 0; i < 70; i++) { const x = rnd(0, W), c = ['#00f0ff', '#ff2fd6', '#ffe94a', '#4aff8f', '#ff7b00'][i % 5]; spawn('', `left:${x}px;top:-20px;width:9px;height:14px;background:${c};box-shadow:0 0 8px ${c}`, [{ transform: 'translateY(0) rotate(0deg)', opacity: 1 }, { transform: `translateY(${H + 40}px) rotate(${rnd(360, 1080)}deg)`, opacity: 0.7 }], rnd(1600, 3000)); } break;
      case 'rain': label(); for (let i = 0; i < 34; i++) { spawn(Math.random() < 0.5 ? '◆' : '⬡', `left:${rnd(0, W)}px;top:-30px;font-size:${rnd(14, 26)}px;color:${Math.random() < 0.5 ? '#ff5e8a' : '#ffe94a'}`, [{ transform: 'translateY(0)', opacity: 1 }, { transform: `translateY(${H + 50}px)`, opacity: 0.8 }], rnd(1400, 2600)); } break;
      case 'love': label(); for (let i = 0; i < 26; i++) { spawn('❤', `left:${rnd(0, W)}px;top:${H}px;font-size:${rnd(16, 34)}px;color:#ff5e8a;text-shadow:0 0 10px #ff2fd6`, [{ transform: 'translateY(0) scale(0.6)', opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: `translate(${rnd(-40, 40)}px,${-H - 40}px) scale(1.2)`, opacity: 0 }], rnd(2000, 3400)); } break;
      case 'snow': label(); for (let i = 0; i < 44; i++) { const x = rnd(0, W); spawn('❄', `left:${x}px;top:-24px;font-size:${rnd(10, 22)}px;color:#bae6fd;text-shadow:0 0 6px #7dd8ff`, [{ transform: 'translate(0,0)', opacity: 0.9 }, { transform: `translate(${rnd(-50, 50)}px,${H + 40}px)`, opacity: 0.5 }], rnd(3000, 5200)); } break;
      case 'stars': label(); for (let i = 0; i < 40; i++) { const x = rnd(0, W), y = rnd(0, H); spawn('✦', `left:${x}px;top:${y}px;font-size:${rnd(10, 26)}px;color:#eafcff;text-shadow:0 0 8px #00f0ff`, [{ transform: 'scale(0) rotate(0deg)', opacity: 0 }, { transform: 'scale(1.3) rotate(90deg)', opacity: 1, offset: 0.4 }, { transform: 'scale(0) rotate(180deg)', opacity: 0 }], rnd(900, 1800), rnd(0, 500)); } break;
      case 'fireworks': label(); for (let b = 0; b < 6; b++) { const cx = rnd(W * 0.15, W * 0.85), cy = rnd(H * 0.15, H * 0.6), col = ['#00f0ff', '#ff2fd6', '#ffe94a', '#4aff8f'][b % 4]; for (let i = 0; i < 20; i++) { const a = (Math.PI * 2 * i) / 20, d = rnd(60, 150); spawn('', `left:${cx}px;top:${cy}px;width:5px;height:5px;border-radius:50%;background:${col};box-shadow:0 0 8px ${col}`, [{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px)`, opacity: 0 }], rnd(700, 1200), b * 160); } } break;
      case 'matrix': label(); for (let i = 0; i < 26; i++) { const x = (i / 26) * W; let s = ''; for (let k = 0; k < 18; k++) s += String.fromCharCode(0x30a0 + Math.floor(Math.random() * 90)) + '<br>'; spawn(s, `left:${x}px;top:-${rnd(200, 500)}px;font-family:monospace;font-size:16px;line-height:1.05;color:#4aff8f;text-shadow:0 0 6px #4aff8f;opacity:0.85`, [{ transform: 'translateY(0)', opacity: 0.9 }, { transform: `translateY(${H + 500}px)`, opacity: 0.4 }], rnd(1800, 3200)); } break;
      case 'gg': label(); spawn('GG', `left:50%;top:42%;transform:translate(-50%,-50%);font-family:Audiowide,sans-serif;font-size:120px;color:#fff;text-shadow:0 0 30px #00f0ff,0 0 60px #ff2fd6`, [{ transform: 'translate(-50%,-50%) scale(0.2)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.1)', opacity: 1, offset: 0.3 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,-50%) scale(1.4)', opacity: 0 }], 1800); break;
      case 'boom': { label(); const flash = spawn('', 'inset:0;width:100%;height:100%;background:#fff', [{ opacity: 0.7 }, { opacity: 0 }], 500); try { this.game.canvas.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-8px,6px)' }, { transform: 'translate(7px,-5px)' }, { transform: 'translate(-4px,3px)' }, { transform: 'translate(0,0)' }], { duration: 500 }); this.game.audio.sfx('bigExplode'); } catch (e) {} break; }
      case 'glitch': try { document.body.animate([{ transform: 'translate(0,0)', filter: 'none' }, { transform: 'translate(-6px,3px)', filter: 'hue-rotate(40deg)' }, { transform: 'translate(5px,-4px)', filter: 'invert(0.1)' }, { transform: 'translate(-3px,2px)' }, { transform: 'translate(0,0)', filter: 'none' }], { duration: 500, iterations: 2 }); } catch (e) {} break;
      case 'rgb': try { document.body.animate([{ filter: 'hue-rotate(0deg) saturate(1.6)' }, { filter: 'hue-rotate(360deg) saturate(1.6)' }], { duration: 2400, iterations: 1 }); } catch (e) {} break;
      case 'flip': try { document.body.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(180deg)', offset: 0.15 }, { transform: 'rotate(180deg)', offset: 0.85 }, { transform: 'rotate(360deg)' }], { duration: 3000 }); } catch (e) {} break;
      case 'zoom': try { document.body.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.5)', offset: 0.4 }, { transform: 'scale(1.5)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 2200 }); } catch (e) {} break;
      default: break;
    }
  }

  _fxLabel(text) {
    if (!this._built) return;
    const el = document.createElement('div');
    el.style.cssText = 'position:absolute;left:50%;top:16%;transform:translateX(-50%);pointer-events:none;font-family:var(--font-mono);font-size:14px;color:#ffe94a;text-shadow:0 0 10px #000;white-space:nowrap';
    el.textContent = text;
    this.dom.fx.appendChild(el);
    el.animate([{ opacity: 0, transform: 'translate(-50%,-8px)' }, { opacity: 1, transform: 'translate(-50%,0)', offset: 0.2 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 2200 }).onfinish = () => el.remove();
  }

  // a message (local or remote) enters the given channel's log
  _accept(msg, ch = 'world') {
    const list = ch === 'club' ? this.clubMessages : this.messages;
    list.push(msg);
    if (list.length > HISTORY) list.shift();
    if (ch === this.channel) this._renderMsg(msg);
    if (!msg.self) {
      try { this.game.audio && this.game.audio.sfx('uiHover'); } catch (e) {}
      if (!this.open || ch !== this.channel) {
        if (ch === 'club') this.clubUnread++; else this.unread++;
        this._syncBadge();
        if (!this.open) this._toast(msg);
      }
    }
  }

  // =========================================================================
  //  DOM — a persistent overlay that lives on <body>, so it survives ui-root
  //  screen swaps and stays reachable in menus AND during a live run.
  // =========================================================================
  _build() {
    this._built = true;
    const wrap = document.createElement('div');
    wrap.id = 'chat-overlay';
    wrap.innerHTML = `
      <div id="chat-fx"></div>
      <div id="chat-toasts"></div>
      <button id="chat-fab" title="Chat" aria-label="Chat">
        <span class="chat-fab-ico">▣</span>
        <span id="chat-unread" class="hidden">0</span>
      </button>
      <div id="chat-panel" class="hidden">
        <div id="chat-head">
          <div class="chat-tabs">
            <button class="chat-tab on" data-ch="world">🌐 ${t('chat.world')}</button>
            <button class="chat-tab" data-ch="club">🛡 ${t('chat.club')}</button>
            <button class="chat-tab" data-ch="friends">👥 ${t('chat.friends')}</button>
          </div>
          <span id="chat-online" class="chat-online">● 1</span>
          <button id="chat-close" aria-label="close">✕</button>
        </div>
        <div id="chat-clubbar"></div>
        <div id="chat-log"></div>
        <div id="chat-emoji">${['😀', '😂', '🔥', '❤️', '👍', '😱', '🎉', '💀', '⚔️', '🎰'].map((e) => `<button data-emo="${e}">${e}</button>`).join('')}</div>
        <div id="chat-inrow">
          <input id="chat-input" maxlength="${MAX_MSG}" placeholder="${t('chat.placeholder')}" autocomplete="off">
          <button id="chat-send">${t('chat.send')}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    this.dom = {
      wrap,
      fab: wrap.querySelector('#chat-fab'),
      unread: wrap.querySelector('#chat-unread'),
      panel: wrap.querySelector('#chat-panel'),
      log: wrap.querySelector('#chat-log'),
      input: wrap.querySelector('#chat-input'),
      send: wrap.querySelector('#chat-send'),
      online: wrap.querySelector('#chat-online'),
      close: wrap.querySelector('#chat-close'),
      toasts: wrap.querySelector('#chat-toasts'),
      fx: wrap.querySelector('#chat-fx'),
      clubbar: wrap.querySelector('#chat-clubbar'),
    };

    this.dom.fab.addEventListener('click', () => this.toggle());
    this.dom.close.addEventListener('click', () => this.close());
    this.dom.send.addEventListener('click', () => this._submit());
    // emoji quick bar → append to the input (kept focused so you can keep typing)
    wrap.querySelectorAll('[data-emo]').forEach((b) => b.addEventListener('click', () => {
      if (this.dom.input.value.length < MAX_MSG - 2) this.dom.input.value += b.dataset.emo;
      this.dom.input.focus();
      try { this.game.audio.sfx('uiHover'); } catch (e) {}
    }));
    wrap.querySelectorAll('.chat-tab').forEach((tb) => tb.addEventListener('click', () => this.switchChannel(tb.dataset.ch)));
    // clicks inside the overlay must never reach the game canvas (no accidental dash)
    ['pointerdown', 'mousedown', 'touchstart'].forEach((ev) =>
      wrap.addEventListener(ev, (e) => e.stopPropagation()));
    // typing must never leak to the global game key handlers (dash / screenshot / pause)
    ['keydown', 'keyup', 'keypress'].forEach((ev) =>
      this.dom.input.addEventListener(ev, (e) => {
        e.stopPropagation();
        if (ev === 'keydown') {
          if (e.code === 'Enter') { this._submit(); }
          else if (e.code === 'Escape') { this.close(); }
        }
      }));
    this._syncOnline();
    this._syncBadge();
    this._syncClubBar();
  }

  // ---- channels + club -----------------------------------------------------
  switchChannel(ch) {
    if (!this._built || this.channel === ch) return;
    this.channel = ch;
    this.dom.wrap.querySelectorAll('.chat-tab').forEach((tb) => tb.classList.toggle('on', tb.dataset.ch === ch));
    const inrow = this.dom.wrap.querySelector('#chat-inrow');
    if (inrow) inrow.style.display = ch === 'friends' ? 'none' : 'flex';
    const emo = this.dom.wrap.querySelector('#chat-emoji');
    if (emo) emo.style.display = ch === 'friends' ? 'none' : 'flex';
    try { this.game.audio.sfx('uiClick'); } catch (e) {}
    if (ch === 'friends') { this.dom.clubbar.style.display = 'none'; this._renderFriends(); this._syncOnline(); return; }
    if (ch === 'club') this.clubUnread = 0; else this.unread = 0;
    this._renderChannel(); this._syncClubBar(); this._syncOnline(); this._syncBadge();
    setTimeout(() => this.dom.input && this.dom.input.focus(), 20);
  }

  _renderChannel() {
    if (!this._built) return;
    this.dom.log.innerHTML = '';
    const list = this.channel === 'club' ? this.clubMessages : this.messages;
    for (const m of list) this._renderMsg(m);
    requestAnimationFrame(() => { this.dom.log.scrollTop = this.dom.log.scrollHeight; });
  }

  _syncClubBar() {
    if (!this._built) return;
    const bar = this.dom.clubbar;
    if (this.channel !== 'club') { bar.style.display = 'none'; return; }
    bar.style.display = 'flex';
    if (this.club) {
      const n = this.clubPeers.size + 1;
      // live member roll-call: me + everyone the club presence has seen
      const members = [(this.profile && this.profile.name) || 'me', ...[...this.clubPeers.values()].map((p) => p.name)]
        .slice(0, 8).map((nm) => String(nm).replace(/[<>&]/g, '')).join(', ');
      bar.innerHTML = `<span class="club-tag">🛡 ${this.club.tag}</span><span class="club-code">${t('club.code')} ${this.club.code}</span><span class="club-on" title="${members}">● ${n}</span><button class="club-btn" data-club="leave">${t('club.leave')}</button>
        <span class="club-members" style="flex-basis:100%;font-size:10px;color:var(--text-dim);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">👥 ${members}</span>`;
      bar.style.flexWrap = 'wrap';
      bar.querySelector('[data-club="leave"]').addEventListener('click', () => this.leaveClub());
    } else {
      bar.innerHTML = `<input id="club-tag" maxlength="10" placeholder="${t('club.tag_ph')}"><button class="club-btn" data-club="create">${t('club.create')}</button>
        <input id="club-code" maxlength="5" placeholder="${t('club.code_ph')}" style="text-transform:uppercase"><button class="club-btn" data-club="join">${t('club.join')}</button>`;
      bar.querySelectorAll('input').forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
      bar.querySelector('[data-club="create"]').addEventListener('click', () => this.createClub(bar.querySelector('#club-tag').value));
      bar.querySelector('[data-club="join"]').addEventListener('click', () => this.joinClub(bar.querySelector('#club-code').value, bar.querySelector('#club-tag').value));
    }
  }

  _clubCode() { let s = ''; const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }

  // ---- friends + play invites ---------------------------------------------
  // resolve a friend name → currently-online world peer id (or null)
  _peerIdByName(name) { for (const [id, p] of this.peers) if (p.name === name) return id; return null; }
  onlineFriends() { return this.friends.filter((n) => this._peerIdByName(n)); }

  sendInvite(peerId, code, mode) {
    this._pub({ t: 'inv', i: this.id, u: this.profile.name, to: peerId, code, mode: mode || 'raid' }, 'world');
  }

  _showInvite(m) {
    if (!this._built) return;
    const el = document.createElement('div');
    el.className = 'chat-invite';
    const who = (m.u || 'Player').slice(0, 16);
    el.innerHTML = `<span>📨 <b>${who}</b> ${t('friend.invite_you')}</span>`;
    const acc = document.createElement('button'); acc.className = 'inv-yes'; acc.textContent = t('friend.accept');
    const no = document.createElement('button'); no.className = 'inv-no'; no.textContent = '✕';
    acc.addEventListener('click', () => { el.remove(); try { this.game.acceptInvite(m.code); } catch (e) {} });
    no.addEventListener('click', () => el.remove());
    el.appendChild(acc); el.appendChild(no);
    this.dom.toasts.appendChild(el);
    try { this.game.audio.sfx('unlock'); } catch (e) {}
    setTimeout(() => { if (el.parentNode) el.remove(); }, 20000);
  }

  _renderFriends() {
    if (!this._built) return;
    const log = this.dom.log;
    const list = this.friends.slice();
    if (!list.length) { log.innerHTML = `<div class="chat-msg"><span style="color:var(--text-dim);font-size:12px">${t('friend.none')}</span></div>`; return; }
    log.innerHTML = list.map((n) => {
      const online = !!this._peerIdByName(n);
      const seen = this.lastSeen.get(n);
      const ago = !online && seen ? t('friend.ago', { n: Math.max(1, Math.round((this._now() - seen) / 60000)) }) : '';
      return `<div class="friend-row"><span class="fr-dot" style="color:${online ? '#4aff8f' : '#4a6a85'}">●</span><span class="fr-name">${n.replace(/[<>&]/g, '')}</span>`
        + (online ? `<button class="fr-inv" data-inv="${n.replace(/"/g, '')}">${t('friend.invite')}</button>` : `<span class="fr-off">${t('friend.offline')}${ago ? ' · ' + ago : ''}</span>`)
        + `<button class="fr-rm" data-rm="${n.replace(/"/g, '')}">✕</button></div>`;
    }).join('');
    log.querySelectorAll('[data-inv]').forEach((b) => b.addEventListener('click', () => {
      const name = b.dataset.inv, pid = this._peerIdByName(name);
      if (!pid) { this._sysLine(t('friend.offline')); this._renderFriends(); return; }
      this.close();
      try { this.game.inviteFriend(pid, name, 'raid'); } catch (e) {}
    }));
    log.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { this.toggleFriend(b.dataset.rm); this._renderFriends(); }));
  }

  createClub(tag) {
    tag = (tag || '').trim().slice(0, 10) || 'CLUB';
    this._setClub({ tag, code: this._clubCode() });
    this._sysLine('🛡 ' + t('club.created') + ' ' + this.club.code);
  }
  joinClub(code, tag) {
    code = (code || '').trim().toUpperCase().slice(0, 5);
    if (code.length < 4) { this._sysLine('? ' + t('club.code_ph')); return; }
    this._setClub({ tag: (tag || '').trim().slice(0, 10) || 'CLUB', code });
    this._sysLine('🛡 ' + t('club.joined') + ' ' + code);
  }
  _setClub(club) {
    const old = this._clubTopic();
    if (old && this.client) try { this.client.unsubscribe(old); } catch (e) {}
    this.club = club; this._saveClub();
    this.clubMessages = []; this.clubPeers.clear();
    const nt = this._clubTopic();
    if (nt && this.client) try { this.client.subscribe(nt, { qos: 0 }, () => this._beacon('club')); } catch (e) {}
    this._syncClubBar(); this._renderChannel(); this._syncOnline();
    try { this.game.audio.sfx('unlock'); } catch (e) {}
  }
  leaveClub() {
    const old = this._clubTopic();
    if (old && this.client) try { this._pub({ t: 'bye', i: this.id }, 'club'); this.client.unsubscribe(old); } catch (e) {}
    this.club = null; this._saveClub(); this.clubMessages = []; this.clubPeers.clear();
    this._syncClubBar(); this._renderChannel(); this._syncOnline();
    this._sysLine(t('club.left'));
  }

  _submit() {
    const v = this.dom.input.value;
    if (this.send(v)) { this.dom.input.value = ''; try { this.game.audio.sfx('uiClick'); } catch (e) {} }
    else { try { this.game.audio.sfx('denied'); } catch (e) {} }
    this.dom.input.focus();
  }

  toggle() { this.open ? this.close() : this.openPanel(); }

  openPanel() {
    if (!this._built) return;
    try { this.game._syncChatProfile && this.game._syncChatProfile(); } catch (e) {}
    this.open = true;
    this.dom.panel.classList.remove('hidden');
    this.dom.fab.classList.add('active');
    if (this.channel === 'club') this.clubUnread = 0; else this.unread = 0;
    this._syncBadge();
    if (this.channel === 'friends') this._renderFriends();
    this._scrollBottom();
    setTimeout(() => this.dom.input && this.dom.input.focus(), 30);
    try { this.game.audio.sfx('uiClick'); } catch (e) {}
  }

  close() {
    if (!this._built) return;
    this.open = false;
    this.dom.panel.classList.add('hidden');
    this.dom.fab.classList.remove('active');
    if (this.dom.input) this.dom.input.blur();
  }

  // hide the launcher during touch gameplay (thumb zones are taken by the sticks);
  // toasts still pop so mobile players are notified. Desktop keeps it always visible.
  setGameplay(active) {
    if (!this._built) return;
    const touch = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
    const hide = active && touch;
    this.dom.fab.style.display = hide ? 'none' : '';
    if (hide && this.open) this.close();
  }

  _renderMsg(msg) {
    if (!this._built) return;
    const row = document.createElement('div');
    row.className = 'chat-msg' + (msg.self ? ' self' : '');
    row.title = new Date(msg.at || Date.now()).toLocaleTimeString(); // hover → sent-at time
    const hue = nameHue(msg.u);
    const nameEl = document.createElement('span');
    nameEl.className = 'chat-name';
    nameEl.style.color = msg.admin ? 'var(--neon-gold)' : `hsl(${hue} 85% 68%)`;
    const star = () => (this.isFriend(msg.u) ? '⭐ ' : '');
    nameEl.textContent = (msg.admin ? '★ ' : '') + star() + msg.u + (msg.ttl ? ` ⟨${msg.ttl}⟩` : '') + ' ';
    // click a name to add/remove a friend (self excluded)
    if (!msg.self) {
      nameEl.style.cursor = 'pointer';
      nameEl.title = t('chat.friend_hint');
      nameEl.addEventListener('click', () => {
        this.toggleFriend(msg.u);
        this._sysLine((this.isFriend(msg.u) ? '⭐ ' : '☆ ') + msg.u);
        this._renderChannel();
      });
    }
    const textEl = document.createElement('span');
    textEl.className = 'chat-text';
    textEl.textContent = msg.m;               // textContent = XSS-safe
    // someone said MY name → highlight the line and ping me
    const myName = (this.profile && this.profile.name) || '';
    if (!msg.self && myName && String(msg.m || '').toLowerCase().includes(myName.toLowerCase())) {
      row.classList.add('mention');
      try { this.game.audio.sfx('unlock'); } catch (e) {}
    }
    row.appendChild(nameEl);
    row.appendChild(textEl);
    this.dom.log.appendChild(row);
    while (this.dom.log.children.length > HISTORY) this.dom.log.removeChild(this.dom.log.firstChild);
    this._scrollBottom();
  }

  _scrollBottom() {
    if (!this._built) return;
    // only autoscroll if the user is already near the bottom (don't yank them up-scroll)
    const l = this.dom.log;
    const near = l.scrollHeight - l.scrollTop - l.clientHeight < 80;
    if (near || this.open) requestAnimationFrame(() => { l.scrollTop = l.scrollHeight; });
  }

  _syncBadge() {
    if (!this._built) return;
    const n = this.unread + this.clubUnread;
    const el = this.dom.unread;
    el.textContent = n > 99 ? '99+' : String(n);
    el.classList.toggle('hidden', n <= 0);
    this.dom.fab.classList.toggle('alert', n > 0);
  }

  _syncOnline() {
    if (!this._built) return;
    const n = (this.channel === 'club' ? this.clubPeers.size : this.peers.size) + 1; // include self
    this.dom.online.textContent = '● ' + n;
    this.dom.online.title = t('chat.online', { n });
    if (this.channel === 'friends') this._renderFriends();   // keep online dots live
  }

  _setStatus(ok) {
    if (!this._built) return;
    this.dom.fab.classList.toggle('offline', !ok);
  }

  _toast(msg) {
    if (!this._built) return;
    const el = document.createElement('div');
    el.className = 'chat-toast';
    const hue = nameHue(msg.u);
    const nm = document.createElement('b');
    nm.style.color = msg.admin ? 'var(--neon-gold)' : `hsl(${hue} 85% 70%)`;
    nm.textContent = (msg.admin ? '★ ' : '') + msg.u;
    const tx = document.createElement('span');
    tx.textContent = ': ' + msg.m;
    el.appendChild(nm); el.appendChild(tx);
    el.addEventListener('click', () => this.openPanel());
    this.dom.toasts.appendChild(el);
    this._toasts.push(el);
    // cap to 3 stacked toasts
    while (this._toasts.length > 3) { const old = this._toasts.shift(); old.remove(); }
    // auto-dismiss
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => { el.remove(); const i = this._toasts.indexOf(el); if (i !== -1) this._toasts.splice(i, 1); }, 400);
    }, 5200);
  }
}
