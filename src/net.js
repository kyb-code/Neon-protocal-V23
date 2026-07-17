// net.js — P2P networking via PeerJS. Host-authoritative.
// Robustness pass: multiple STUN + TURN relays, fallback signaling servers (encoded in
// the room-code suffix so both sides meet on the same server), long timeouts, ICE-state
// monitoring, and a live diagnostic stream (onDiag) so connection failures are VISIBLE.
import { isBinarySnap, decodeSnap } from './netcodec.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I confusion
const ID_PREFIX = 'neonprotocol-raid-';

// signaling servers. index 0 = PeerJS public cloud, others = community fallbacks.
// the server index is appended to the room code so guests connect to the right one.
const SIGNAL_SERVERS = [
  null, // default PeerJS cloud (0.peerjs.com)
  { host: '0.peerjs.com', port: 443, secure: true, path: '/', key: 'peerjs' }, // explicit cloud
  { host: 'peerjs.92k.de', port: 443, secure: true, path: '/' },               // community mirror
];

// STUN (find your public address) + TURN (relay when a direct link fails on strict/symmetric
// NAT — the usual case for two players in different homes). Multiple providers so one dead
// server doesn't sink the connection; ICE tries them all in parallel.
export const PROTO_VER = 8;

// Broad free STUN pool — more servers = higher chance one resolves your public address
// even on flaky networks (STUN alone traverses most home NATs, no credentials needed).
const STUN = [
  'stun:stun.l.google.com:19302',
  'stun:stun1.l.google.com:19302',
  'stun:stun2.l.google.com:19302',
  'stun:stun3.l.google.com:19302',
  'stun:stun4.l.google.com:19302',
  'stun:stun.cloudflare.com:3478',
  'stun:global.stun.twilio.com:3478',
  'stun:stun.relay.metered.ca:80',
  'stun:openrelay.metered.ca:80',
  'stun:stun.nextcloud.com:443',
  'stun:stun.services.mozilla.com:3478',
];
// BUILT-IN TURN — the game's own metered.ca relay (dedicated, not the shared Open Relay).
// One-time key baked in by the dev → EVERY player auto-gets low-latency P2P with zero setup,
// including on symmetric NAT. (Client TURN creds are meant to live in client code; rotate in
// the metered dashboard if abused.) Listed FIRST so ICE prefers it.
const BUILTIN_TURN = (() => {
  const u = 'b8a02079dba8efd14b5be5b9', c = 'CIsrD4x/HDGA8YE/', h = 'neon-protocol.metered.ca';
  return [
    { urls: `turn:${h}:80`, username: u, credential: c },
    { urls: `turn:${h}:80?transport=tcp`, username: u, credential: c },
    { urls: `turn:${h}:443`, username: u, credential: c },
    { urls: `turns:${h}:443?transport=tcp`, username: u, credential: c },
  ];
})();
// Free public TURN relays (no signup). Metered's Open Relay across UDP + TCP + TLS on 80/443
// — the TCP/443 variants punch through the strict corporate/mobile firewalls UDP can't.
// Shared/rate-limited, so the Settings → custom TURN field stays the guaranteed path; but
// with this many entries most home-vs-home pairs now get a direct/relayed link automatically.
const TURN = [
  { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:openrelay.metered.ca:80?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turns:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:staticauth.openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
  { urls: 'turn:staticauth.openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
];

// Players can paste their own TURN credentials (e.g. a free metered.ca account) in Settings —
// this is the guaranteed path across any network. Stored in localStorage as JSON.
function userTurn() {
  try {
    const raw = localStorage.getItem('np_turn');
    if (!raw) return [];
    const t = JSON.parse(raw);
    if (t && t.urls) return [{ urls: t.urls, username: t.username || '', credential: t.credential || '' }];
  } catch (e) { /* ignore */ }
  return [];
}

// Cloudflare exposes short-lived TURN credentials for its speed test — fetched at
// runtime, injected if the endpoint answers. If it doesn't (CORS/deprecated), we
// lose nothing: the static list below still applies.
let dynamicTurn = [];
let _turnTries = 0;
// Fetch short-lived free TURN credentials at RUNTIME — zero setup, no per-player keys.
// Retries a few times because these public endpoints are flaky; on total failure the
// static Open Relay list below still applies. If it succeeds, symmetric-NAT pairs also
// get low-latency P2P automatically.
export function acquireTurn() {
  if (dynamicTurn.length || _turnTries >= 4) return;
  _turnTries += 1;
  const apply = (user, cred, hosts) => {
    if (!user || !cred) return false;
    dynamicTurn = hosts.map((h) => ({ urls: h, username: user, credential: cred }));
    return true;
  };
  try {
    fetch('https://speed.cloudflare.com/turn-creds', { mode: 'cors' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const ok = j && apply(j.username || j.user, j.credential || j.cred || j.password, [
          'turn:turn.speed.cloudflare.com:50000?transport=udp',
          'turn:turn.speed.cloudflare.com:50000?transport=tcp',
          'turns:turn.speed.cloudflare.com:5349?transport=tcp',
        ]);
        if (!ok) setTimeout(acquireTurn, 4000); // retry — transient failure shouldn't kill P2P
      })
      .catch(() => setTimeout(acquireTurn, 4000));
  } catch (e) { /* older browsers */ }
}

function buildIceConfig() {
  return {
    iceServers: [
      ...userTurn(),
      ...BUILTIN_TURN,
      ...dynamicTurn,
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      { urls: 'stun:stun.cloudflare.com:3478' },
      ...TURN,
    ],
    iceCandidatePoolSize: 6,
  };
}

const HOST_SIGNAL_TIMEOUT = 10000; // per signaling server before falling back
const DATA_TIMEOUT = 25000;        // guest: allow time for TURN relay allocation

export function genCode() {
  let s = '';
  for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return s;
}

function peerOptions(serverIdx) {
  const base = { debug: 1, config: buildIceConfig() };
  const srv = SIGNAL_SERVERS[serverIdx];
  return srv ? Object.assign({}, base, srv) : base;
}

// split "XFZVA" / "XFZVA2" into {code, serverIdx}
function parseCode(raw) {
  const c = (raw || '').toUpperCase().trim();
  const m = c.match(/^([A-Z2-9]{5})([0-9]?)$/);
  if (!m) return null;
  const idx = m[2] ? parseInt(m[2], 10) : 0;
  if (idx >= SIGNAL_SERVERS.length) return null;
  return { code: m[1], serverIdx: idx };
}

export class Net {
  constructor() {
    this.peer = null;
    this.conns = [];
    this.isHost = false;
    this.code = null;        // display code (may include server suffix)
    this.onMessage = null;
    this.onPeerJoin = null;
    this.onPeerLeave = null;
    this.onError = null;     // (kind) => {}
    this.onStatus = null;    // (i18n-key) => {} — high-level phase for the lobby title
    this.onDiag = null;      // (text) => {} — raw diagnostic line, shown in the lobby log
    this.destroyed = false;
    this.mode = null;        // 'peer' | 'manual' | 'mqtt'
    this.mqtt = null;
    this.myId = null;
    this.mqttConnById = new Map(); // host: clientId -> conn wrapper
  }

  available() { return typeof window.Peer !== 'undefined'; }
  mqttAvailable() { return typeof window.mqtt !== 'undefined'; }

  // ========================================================================
  // MQTT RELAY — no WebRTC at all. Both players connect OUTBOUND to a public
  // broker and relay messages through it. Immune to NAT, client isolation and
  // dead TURN — if you can load a web page, you can play.
  // ========================================================================
  _mqttBrokers() {
    return [
      'wss://broker.emqx.io:8084/mqtt',        // 0 global
      'wss://broker.hivemq.com:8884/mqtt',     // 1 EU
      'wss://test.mosquitto.org:8081/mqtt',    // 2 EU
      'wss://mqtt.eclipseprojects.io:443/mqtt', // 3 EU
      'wss://broker-cn.emqx.io:8084/mqtt',     // 4 East Asia — lowest RTT from KR
    ];
  }

  // Pick the broker with the lowest MESSAGE round-trip — not the fastest TCP connect.
  // A broker can connect instantly yet relay messages at 500ms; only a real pub→sub
  // echo measures what actually matters for gameplay. We probe several EMQX endpoints
  // (uniform, so host & guest agree on the room's broker) and keep the quickest.
  _raceBrokers(cb) {
    const RACE_IDX = [4, 0, 1]; // east-asia first, then global/EU — all EMQX-compatible topics
    let done = false;
    let pending = RACE_IDX.length;
    let best = { idx: 0, rtt: Infinity };
    const finish = () => { if (done) return; done = true; cb(best.idx); };
    const settleOne = (idx, rtt) => {
      if (rtt < best.rtt) best = { idx, rtt };
      pending -= 1;
      // resolve early the moment we have a genuinely fast broker in hand
      if (best.rtt < 120 || pending === 0) finish();
    };
    RACE_IDX.forEach((bi) => {
      const url = this._mqttBrokers()[bi];
      const id = 'nprace_' + Math.random().toString(36).slice(2, 8);
      const probeTopic = 'neonproto2/rtt/' + id;
      let c, t0 = 0, settled = false;
      const done1 = (rtt) => { if (settled) return; settled = true; try { c.end(true); } catch (e) {} settleOne(bi, rtt); };
      try {
        c = window.mqtt.connect(url, { clientId: id, clean: true, connectTimeout: 4000, reconnectPeriod: 0 });
      } catch (e) { done1(Infinity); return; }
      c.on('connect', () => {
        c.subscribe(probeTopic, { qos: 0 }, () => {
          t0 = performance.now();
          try { c.publish(probeTopic, 'p', { qos: 0 }); } catch (e) { done1(Infinity); }
        });
      });
      c.on('message', () => done1(performance.now() - t0)); // real round-trip
      c.on('error', () => done1(Infinity));
      setTimeout(() => done1(Infinity), 4000); // this broker's probe timed out
    });
    setTimeout(finish, 4500); // absolute fallback
  }

  // baseCode = 5-char room id (used for the topic, same on both peers).
  // brokerIdx = which public broker; the host encodes it into the DISPLAY code so the
  // guest joins the exact same broker (mixing brokers = can't see each other).
  // guestFixed = true means the guest must stay on this broker (no fallback iteration).
  _mqttStart(baseCode, isHost, onReady, brokerIdx, guestFixed) {
    if (this.destroyed) return;
    brokerIdx = brokerIdx || 0;
    const brokers = this._mqttBrokers();
    if (brokerIdx >= brokers.length) { this._diag('모든 릴레이 서버 연결 실패.'); this.onError && this.onError('signal'); return; }
    this.mode = 'mqtt';
    this.isHost = isHost;
    // direction-split topics: each side SUBSCRIBES only to the other direction, so the
    // broker never echoes your own snapshots back at you (halves the traffic per client)
    this.topic = 'neonproto2/' + baseCode + (isHost ? '/g' : '/h');      // what I LISTEN to
    this.pubTopic = 'neonproto2/' + baseCode + (isHost ? '/h' : '/g');   // what I SEND on
    this.code = baseCode + (brokerIdx > 0 ? String(brokerIdx) : ''); // display code carries broker
    this.myId = (isHost ? 'h_' : 'g_') + Math.random().toString(36).slice(2, 9);
    const url = brokers[brokerIdx];
    this._diag(`릴레이 서버 #${brokerIdx} 연결 중…`);
    let opened = false;
    const client = window.mqtt.connect(url, {
      clientId: 'np_' + this.myId + '_' + Math.random().toString(36).slice(2, 6),
      // keepalive short + AUTO-RECONNECT so a transient broker drop doesn't freeze a guest.
      clean: true, keepalive: 20, reconnectPeriod: 2500, connectTimeout: 8000,
      will: { topic: this.pubTopic, payload: JSON.stringify({ f: this.myId, to: 'all', d: { __bye: 1 } }), qos: 0 },
    });
    this.mqtt = client;

    const failTimer = setTimeout(() => {
      if (!opened && !this.destroyed) {
        try { client.end(true); } catch (e) {}
        if (guestFixed) { this._diag('릴레이 응답 없음.'); this.onError && this.onError('signal'); return; }
        this._diag(`릴레이 #${brokerIdx} 응답 없음 → 다음 서버로.`);
        this._mqttStart(baseCode, isHost, onReady, brokerIdx + 1, guestFixed);
      }
    }, 9000);

    // fires on first connect AND every reconnect — always (re)subscribe (clean session drops subs)
    client.on('connect', () => {
      if (this.destroyed) { try { client.end(true); } catch (e) {} return; }
      const first = !opened;
      opened = true;
      clearTimeout(failTimer);
      client.subscribe(this.topic, { qos: 0 }, (err) => {
        if (err) { if (first) this.onError && this.onError('signal'); return; }
        if (first) {
          this._diag(isHost ? `방 생성됨 · 코드 ${this.code} · 상대 대기 중` : `방 "${this.code}" 접속됨`);
          // announce presence immediately so the host registers this conn without
          // waiting for the first game message
          if (!isHost) this._mqttPublish('host', { __hi: 1 });
          onReady && onReady(this.code);
        } else {
          this._diag('릴레이 재연결됨');
          // re-announce presence so the peer re-registers our conn if it expired
          if (!isHost) this._mqttPublish('host', { __hi: 1 });
        }
      });
    });
    client.on('reconnect', () => { if (!this.destroyed) this._diag('릴레이 재연결 시도…'); });
    client.on('message', (topic, payload) => {
      if (this.destroyed) return;
      // binary snapshot fast path (host → guests only; topics are direction-split so
      // the host never sees its own). ~70% smaller than JSON = far less broker queueing.
      if (isBinarySnap(payload)) {
        if (isHost) return;
        const snap = decodeSnap(payload);
        if (!snap) return;
        const conn = this.conns[0] || this._makeAndTrackHostConn();
        this.onMessage && this.onMessage(snap, conn);
        return;
      }
      let env;
      try { env = JSON.parse(payload.toString()); } catch (e) { return; }
      if (!env || env.f === this.myId) return;               // ignore our own echoes
      if (env.to !== 'all' && env.to !== this.myId && !(isHost && env.to === 'host')) return;
      // peer bookkeeping
      if (env.d && env.d.__bye) { this._mqttPeerGone(env.f); return; }
      let conn = this.mqttConnById.get(env.f);
      if (!conn) {
        conn = this._makeMqttConn(env.f);
        this.mqttConnById.set(env.f, conn);
        this.conns.push(conn);
        if (isHost) this.onPeerJoin && this.onPeerJoin(conn);
      }
      if (env.d && env.d.__hi) return; // presence ping only; real 'hello' comes as a game msg
      if (env.d && env.d.__rtc) { this._rtcSignal(env.d.__rtc, conn, isHost); return; } // P2P upgrade signaling
      this.onMessage && this.onMessage(env.d, conn);
    });
    client.on('error', () => {
      if (opened || this.destroyed) return;
      clearTimeout(failTimer);
      try { client.end(true); } catch (e) {}
      if (guestFixed) { this.onError && this.onError('signal'); return; }
      this._mqttStart(baseCode, isHost, onReady, brokerIdx + 1, guestFixed);
    });
    client.on('close', () => { if (opened && !this.destroyed) this._diag('릴레이 연결 끊김'); });
  }

  // true when the relay's websocket can't drain fast enough — publishing more
  // snapshots now would only grow the latency spiral, so callers should skip a tick
  relayBackedUp() {
    try {
      const st = this.mqtt && this.mqtt.stream;
      const sock = st && (st.socket || st._socket);
      return !!(sock && sock.bufferedAmount > 6000);
    } catch (e) { return false; }
  }

  _makeMqttConn(peerId) {
    return { id: peerId, open: true, _mqtt: true, send: (m) => this._mqttPublish(peerId, m) };
  }
  _mqttPublish(to, data) {
    if (!this.mqtt) return;
    // high-frequency state ('s' snapshot, 'i' input) → QoS 0 (fast, lossy ok).
    // everything else (hello/lobby/start/pick/loadout/over) → QoS 1 (must arrive).
    const t = data && data.t;
    const qos = (t === 's' || t === 'i') ? 0 : 1;
    try { this.mqtt.publish(this.pubTopic, JSON.stringify({ f: this.myId, to, d: data }), { qos }); } catch (e) { /* dropped */ }
  }
  _mqttPeerGone(peerId) {
    const conn = this.mqttConnById.get(peerId);
    if (!conn) return;
    this.mqttConnById.delete(peerId);
    const i = this.conns.indexOf(conn);
    if (i !== -1) this.conns.splice(i, 1);
    this.onPeerLeave && this.onPeerLeave(conn);
  }

  hostMqtt(onReady) {
    if (!this.mqttAvailable()) { this.onError && this.onError('mqtt-missing'); return; }
    this._diag('호스트 시작… (릴레이)');
    this._mqttStart(genCode(), true, onReady, 0);
  }
  joinMqtt(rawCode, onReady) {
    if (!this.mqttAvailable()) { this.onError && this.onError('mqtt-missing'); return; }
    const raw = (rawCode || '').toUpperCase().trim();
    // split trailing broker digit: "ABCDE" (broker 0) or "ABCDE2" (broker 2)
    const m = raw.match(/^([A-Z2-9]{5})([0-9]?)$/);
    if (!m) { this.onError && this.onError('connect'); return; }
    const baseCode = m[1];
    const brokerIdx = m[2] ? parseInt(m[2], 10) : 0;
    this._mqttStart(baseCode, false, () => {
      // announce presence so the host registers us, then the game sends its own 'hello'
      this._mqttPublish('host', { __hi: 1 });
      onReady && onReady();
    }, brokerIdx, true); // guestFixed: must stay on the host's broker
  }

  _status(key) { if (this.onStatus) this.onStatus(key); }
  _diag(text) { if (this.onDiag) this.onDiag(text); }

  // watch the underlying RTCPeerConnection so we can report checking/connected/failed
  _watchICE(conn, label) {
    // PeerJS exposes the RTCPeerConnection as conn.peerConnection (may appear slightly late)
    const attach = () => {
      const pc = conn && conn.peerConnection;
      if (!pc) { setTimeout(attach, 300); return; }
      const report = () => this._diag(`${label} · ICE: ${pc.iceConnectionState}`);
      pc.addEventListener('iceconnectionstatechange', report);
      pc.addEventListener('icegatheringstatechange', () => this._diag(`${label} · 후보수집: ${pc.iceGatheringState}`));
      report();
    };
    attach();
  }

  // ---------- host: try each signaling server until one opens ----------
  host(onReady) {
    if (!this.available()) { this.onError && this.onError('peerjs-missing'); return; }
    this.isHost = true;
    this._diag('호스트 시작…');
    this._tryHost(0, onReady, 0);
  }

  _tryHost(serverIdx, onReady, idRetries) {
    if (this.destroyed) return;
    if (serverIdx >= SIGNAL_SERVERS.length) {
      this._diag('모든 신호 서버 연결 실패.');
      this.onError && this.onError('signal');
      return;
    }
    this._status(serverIdx === 0 ? 'coop.connecting' : 'coop.connecting_alt');
    this._diag(`신호 서버 #${serverIdx} 연결 시도…`);
    const baseCode = genCode();
    const peer = new window.Peer(ID_PREFIX + baseCode, peerOptions(serverIdx));
    let settled = false;
    const giveUp = setTimeout(() => {
      if (settled || this.destroyed) return;
      settled = true;
      this._diag(`신호 서버 #${serverIdx} 응답 없음 → 다음 서버로.`);
      try { peer.destroy(); } catch (e) { /* noop */ }
      this._tryHost(serverIdx + 1, onReady, 0);
    }, HOST_SIGNAL_TIMEOUT);

    peer.on('open', () => {
      if (settled || this.destroyed) { try { peer.destroy(); } catch (e) {} return; }
      settled = true;
      clearTimeout(giveUp);
      this.peer = peer;
      this.code = baseCode + (serverIdx === 0 ? '' : String(serverIdx));
      this._diag(`방 생성됨 · 코드 ${this.code} · 상대 접속 대기 중`);
      this._wireHost(peer);
      onReady && onReady(this.code);
    });
    peer.on('error', (e) => {
      const type = (e && e.type) || 'error';
      this._diag(`신호 서버 #${serverIdx} 오류: ${type}`);
      if (settled || this.destroyed) return;
      if (type === 'unavailable-id' && idRetries < 3) {
        settled = true;
        clearTimeout(giveUp);
        try { peer.destroy(); } catch (err) {}
        this._tryHost(serverIdx, onReady, idRetries + 1); // code collision: reroll
        return;
      }
      if (['server-error', 'socket-error', 'socket-closed', 'network', 'unavailable-id', 'ssl-unavailable'].includes(type)) {
        settled = true;
        clearTimeout(giveUp);
        try { peer.destroy(); } catch (err) {}
        this._tryHost(serverIdx + 1, onReady, 0); // this server is unusable: fall back
      }
    });
  }

  _wireHost(peer) {
    peer.on('connection', (conn) => {
      this._diag(`상대 접속 요청 감지…`);
      if (this.conns.length >= 3) { try { conn.close(); } catch (e) {} return; }
      conn._rtc = true; // WebRTC data-channel conn — send/broadcast delivers over the channel
      this._watchICE(conn, '게스트');
      conn.on('open', () => {
        this._diag('게스트 연결 완료! (WebRTC)');
        this.conns.push(conn);
        this.onPeerJoin && this.onPeerJoin(conn);
      });
      conn.on('data', (data) => this.onMessage && this.onMessage(data, conn));
      conn.on('close', () => {
        const i = this.conns.indexOf(conn);
        if (i !== -1) this.conns.splice(i, 1);
        this.onPeerLeave && this.onPeerLeave(conn);
      });
      conn.on('error', (e) => this._diag('게스트 연결 오류: ' + ((e && e.type) || e)));
    });
    // if the signaling socket drops later, existing WebRTC links keep working;
    // we only lose the ability to accept NEW guests — try to reconnect the socket.
    peer.on('disconnected', () => { this._diag('신호 서버 재연결 시도…'); try { peer.reconnect(); } catch (e) {} });
  }

  // ---------- guest ----------
  join(rawCode, onReady) {
    if (!this.available()) { this.onError && this.onError('peerjs-missing'); return; }
    const parsed = parseCode(rawCode);
    if (!parsed) { this._diag('코드 형식이 올바르지 않습니다.'); this.onError && this.onError('connect'); return; }
    this.isHost = false;
    this.code = rawCode.toUpperCase().trim();
    this._status('coop.connecting');
    this._diag(`신호 서버 #${parsed.serverIdx} 연결 중…`);
    const peer = new window.Peer(peerOptions(parsed.serverIdx));
    this.peer = peer;
    let opened = false;
    let settled = false;

    const fail = (kind) => {
      if (settled || this.destroyed) return;
      settled = true;
      this.onError && this.onError(kind);
    };

    const signalTimer = setTimeout(() => {
      if (!peer.open && !this.destroyed) { this._diag('신호 서버 응답 없음.'); fail('signal'); }
    }, HOST_SIGNAL_TIMEOUT);

    peer.on('open', () => {
      if (this.destroyed) return;
      clearTimeout(signalTimer);
      this._status('coop.connecting_peer');
      this._diag(`방 "${parsed.code}" 찾는 중…`);
      const conn = peer.connect(ID_PREFIX + parsed.code, { reliable: true });
      conn._rtc = true; // WebRTC data-channel conn
      this._watchICE(conn, '호스트');
      const failTimer = setTimeout(() => {
        if (!opened) {
          const pc = conn && conn.peerConnection;
          this._diag('연결 시간 초과' + (pc ? ` (ICE: ${pc.iceConnectionState})` : ''));
          fail('timeout');
        }
      }, this._joinTimeout || DATA_TIMEOUT);
      conn.on('open', () => {
        opened = true;
        settled = true;
        clearTimeout(failTimer);
        this._diag('연결 완료! (WebRTC)');
        this.conns = [conn];
        onReady && onReady();
      });
      conn.on('data', (data) => this.onMessage && this.onMessage(data, conn));
      conn.on('close', () => { if (opened) this.onPeerLeave && this.onPeerLeave(conn); });
      conn.on('error', (e) => { this._diag('연결 오류: ' + ((e && e.type) || e)); if (!opened) fail('connect'); });
    });
    peer.on('error', (e) => {
      const type = (e && e.type) || 'error';
      this._diag('오류: ' + type);
      if (type === 'peer-unavailable') { clearTimeout(signalTimer); fail('connect'); } // wrong/expired code
      else if (!opened) { clearTimeout(signalTimer); fail('signal'); }
    });
  }

  // ========================================================================
  // AUTO TRANSPORT — the co-op default. Prefer a private WebRTC data channel
  // (low-latency, reliable, immune to public-broker rate limits) and keep the
  // MQTT relay as an automatic fallback so a locked-down network still connects.
  //   HOST  : listens on BOTH at once under one clean room code.
  //   GUEST : tries WebRTC first, silently falls back to relay on failure.
  // The guest never sees the difference — the same room code works either way.
  // ========================================================================
  hostAuto(onReady) {
    if (!this.mqttAvailable()) {
      // no relay lib: fall back to legacy PeerJS-only hosting
      if (this.available()) { this.host(onReady); return; }
      this.onError && this.onError('peerjs-missing');
      return;
    }
    this.isHost = true;
    this.dual = true;
    // relay is the front door — instant, works everywhere. P2P upgrades happen
    // per-guest through the relay itself (see _rtcSignal), so no second listener.
    // Pick the FASTEST broker first: the room code carries the broker index, so
    // both players land on the same low-latency relay.
    this._diag('가장 빠른 릴레이 서버 탐색 중…');
    this._raceBrokers((idx) => {
      if (this.destroyed) return;
      const baseCode = genCode();
      this._mqttStart(baseCode, true, () => {
        onReady && onReady(baseCode + (idx > 0 ? String(idx) : ''));
      }, idx, true);
    });
  }

  // PeerJS host bound to a FIXED code (no server-index suffix), so the same code
  // also works for the relay listener. Signaling server 0 only; if it fails the
  // relay still covers us, so we don't tear anything down.
  _peerHostFixed(baseCode, onUp) {
    if (this.destroyed || !this.available()) return;
    let idRetries = 0;
    const attempt = () => {
      if (this.destroyed) return;
      const peer = new window.Peer(ID_PREFIX + baseCode, peerOptions(0));
      let settled = false;
      peer.on('open', () => {
        if (settled || this.destroyed) { try { peer.destroy(); } catch (e) {} return; }
        settled = true;
        this.peer = peer;
        this._diag(`WebRTC 호스트 준비됨 · 코드 ${baseCode}`);
        this._wireHost(peer);
        onUp && onUp();
      });
      peer.on('error', (e) => {
        const type = (e && e.type) || 'error';
        this._diag('WebRTC 신호 오류: ' + type);
        if (settled || this.destroyed) return;
        if (type === 'unavailable-id' && idRetries < 2) { idRetries++; try { peer.destroy(); } catch (err) {} attempt(); return; }
        // WebRTC unavailable — relay listener still accepts this guest, so leave it be.
      });
    };
    attempt();
  }

  // GUEST: relay-first (connects in ~1s, everywhere), then quietly upgrades to
  // a direct WebRTC channel through the relay. No PeerJS cloud, no long waits.
  joinAuto(rawCode, onReady) {
    if (!this.mqttAvailable()) {
      if (this.available()) { this.join(rawCode, onReady); return; }
      this.onError && this.onError('peerjs-missing');
      return;
    }
    this.joinMqtt(rawCode, () => {
      onReady && onReady();
      setTimeout(() => this._rtcUpgradeStart(), 400); // let hello/lobby settle first
    });
  }

  // ========================================================================
  // MANUAL SIGNALING — zero server dependency. Host and guest exchange two
  // text codes by hand (copy/paste). Works whenever WebRTC itself works, even
  // if every signaling relay is down or blocked.
  // ========================================================================
  _encodeSDP(desc) {
    const json = JSON.stringify({ t: desc.type, s: desc.sdp });
    return btoa(unescape(encodeURIComponent(json)));
  }
  _decodeSDP(code) {
    const json = decodeURIComponent(escape(atob(code.trim())));
    const o = JSON.parse(json);
    return { type: o.t, sdp: o.s };
  }

  // wait for ICE gathering to finish (all candidates baked into the SDP), then callback
  _gatherThenCode(pc, cb) {
    let done = false;
    const finish = () => {
      if (done) return; done = true;
      cb(this._encodeSDP(pc.localDescription));
    };
    if (pc.iceGatheringState === 'complete') { finish(); return; }
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') finish(); });
    setTimeout(finish, 4000); // TURN candidates can lag — cap the wait
  }

  _wrapManualChannel(dc) {
    const conn = { open: false, _dc: dc, send: (m) => { try { dc.send(JSON.stringify(m)); } catch (e) {} } };
    dc.onopen = () => {
      conn.open = true;
      this._diag('연결 완료! (수동)');
      this.conns = [conn];
      if (this.isHost) this.onPeerJoin && this.onPeerJoin(conn);
      if (this._manualReady) { this._manualReady(); this._manualReady = null; }
    };
    dc.onmessage = (e) => { try { this.onMessage && this.onMessage(JSON.parse(e.data), conn); } catch (err) {} };
    dc.onclose = () => { conn.open = false; this.onPeerLeave && this.onPeerLeave(conn); };
    return conn;
  }

  // HOST step 1: create an offer code to hand to the friend
  hostManual(onOfferCode) {
    if (typeof RTCPeerConnection === 'undefined') { this.onError && this.onError('peerjs-missing'); return; }
    this.isHost = true;
    this._diag('오퍼 생성 중… (수동)');
    const pc = new RTCPeerConnection(buildIceConfig());
    this._pc = pc;
    pc.oniceconnectionstatechange = () => this._diag('수동 · ICE: ' + pc.iceConnectionState);
    const dc = pc.createDataChannel('np', { ordered: true });
    this._wrapManualChannel(dc);
    pc.createOffer().then((o) => pc.setLocalDescription(o))
      .then(() => this._gatherThenCode(pc, onOfferCode))
      .catch(() => this.onError && this.onError('connect'));
  }

  // HOST step 2: paste the friend's answer code → link opens
  finishManual(answerCode, onReady) {
    try {
      this._manualReady = onReady;
      this._pc.setRemoteDescription(this._decodeSDP(answerCode)).catch(() => this.onError && this.onError('connect'));
    } catch (e) { this.onError && this.onError('connect'); }
  }

  // GUEST: paste the host's offer code → produce an answer code to send back
  acceptManual(offerCode, onAnswerCode, onReady) {
    if (typeof RTCPeerConnection === 'undefined') { this.onError && this.onError('peerjs-missing'); return; }
    this.isHost = false;
    this._manualReady = onReady;
    let offer;
    try { offer = this._decodeSDP(offerCode); } catch (e) { this.onError && this.onError('connect'); return; }
    this._diag('응답 생성 중… (수동)');
    const pc = new RTCPeerConnection(buildIceConfig());
    this._pc = pc;
    pc.oniceconnectionstatechange = () => this._diag('수동 · ICE: ' + pc.iceConnectionState);
    pc.ondatachannel = (e) => this._wrapManualChannel(e.channel);
    pc.setRemoteDescription(offer)
      .then(() => pc.createAnswer())
      .then((a) => pc.setLocalDescription(a))
      .then(() => this._gatherThenCode(pc, onAnswerCode))
      .catch(() => this.onError && this.onError('connect'));
  }

  // ==========================================================================
  // RELAY → P2P UPGRADE
  // The relay (MQTT) is the always-works path, but public brokers are slow. So
  // the moment a relay link is up, both sides quietly negotiate a direct WebRTC
  // data channel THROUGH the relay itself (no PeerJS cloud, no external
  // signaling). If it opens, all traffic hops onto the private channel — 60Hz,
  // no broker throttling. If it can't (hard NAT), the relay keeps working.
  // Everything is per-conn (conn._dc), so game code never notices the switch.
  // ==========================================================================
  _rtcConfigOk() { return typeof RTCPeerConnection !== 'undefined'; }

  // GUEST: begin upgrade toward the host (called right after joinMqtt succeeds)
  _rtcUpgradeStart() {
    if (!this._rtcConfigOk() || this.destroyed) return;
    const conn = this.conns[0] || this._makeAndTrackHostConn();
    if (!conn || conn._dc) return;
    try {
      const pc = new RTCPeerConnection(buildIceConfig());
      conn._pc = pc;
      pc._pendIce = [];
      const dc = pc.createDataChannel('game', { ordered: true });
      this._wireDc(dc, conn);
      pc.onicecandidate = (ev) => { if (ev.candidate) this._mqttPublish('host', { __rtc: { k: 'ice', c: ev.candidate } }); };
      pc.createOffer().then((offer) => pc.setLocalDescription(offer))
        .then(() => this._mqttPublish('host', { __rtc: { k: 'offer', sdp: pc.localDescription } }))
        .catch(() => { /* upgrade failed — relay keeps working */ });
      this._diag('P2P 업그레이드 협상 중…');
      // retry once after 12s if the channel never opened (e.g. broker dropped the offer)
      clearTimeout(this._rtcRetry);
      this._rtcRetry = setTimeout(() => {
        if (!this.destroyed && conn && (!conn._dc || conn._dc.readyState !== 'open')) {
          try { pc.close(); } catch (e) {}
          conn._pc = null; conn._dc = null;
          this._rtcUpgradeStart();
        }
      }, 7000);
    } catch (e) { /* stay on relay */ }
  }

  _makeAndTrackHostConn() {
    if (this.isHost) return null;
    const conn = this._makeMqttConn('host');
    this.conns = [conn];
    return conn;
  }

  // both sides: handle an incoming signaling message from the relay
  _rtcSignal(sig, conn, isHost) {
    if (!this._rtcConfigOk() || this.destroyed || !sig) return;
    try {
      if (sig.k === 'offer' && isHost) {
        // host answers each guest's offer with its own per-conn peer connection
        const pc = new RTCPeerConnection(buildIceConfig());
        conn._pc = pc;
        pc._pendIce = [];
        pc.ondatachannel = (ev) => this._wireDc(ev.channel, conn);
        pc.onicecandidate = (ev) => { if (ev.candidate) this._mqttPublish(conn.id, { __rtc: { k: 'ice', c: ev.candidate } }); };
        pc.setRemoteDescription(sig.sdp)
          .then(() => {
            // flush any candidates that raced ahead of the offer processing
            for (const c of pc._pendIce.splice(0)) pc.addIceCandidate(c).catch(() => {});
            return pc.createAnswer();
          })
          .then((ans) => pc.setLocalDescription(ans))
          .then(() => this._mqttPublish(conn.id, { __rtc: { k: 'answer', sdp: pc.localDescription } }))
          .catch(() => {});
      } else if (sig.k === 'answer' && !isHost) {
        const pc = this.conns[0] && this.conns[0]._pc;
        if (pc) pc.setRemoteDescription(sig.sdp).then(() => {
          for (const c of (pc._pendIce || []).splice(0)) pc.addIceCandidate(c).catch(() => {});
        }).catch(() => {});
      } else if (sig.k === 'ice') {
        const pc = conn._pc || (this.conns[0] && this.conns[0]._pc);
        if (pc && sig.c) {
          // candidates must wait for the remote description — losing them kills the upgrade
          if (!pc.remoteDescription) { (pc._pendIce = pc._pendIce || []).push(sig.c); }
          else pc.addIceCandidate(sig.c).catch(() => {});
        }
      }
    } catch (e) { /* relay continues */ }
  }

  // attach a data channel to a conn: once open, all send/broadcast prefer it
  _wireDc(dc, conn) {
    dc.onopen = () => {
      if (this.destroyed) { try { dc.close(); } catch (e) {} return; }
      conn._dc = dc;
      clearTimeout(this._rtcRetry);
      this._diag('⚡ P2P 직결 성공 — 릴레이 없이 통신');
      this.onStatus && this.onStatus('p2p');
    };
    dc.onmessage = (ev) => {
      if (this.destroyed) return;
      let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg && msg.__rtc) return;
      this.onMessage && this.onMessage(msg, conn);
    };
    dc.onclose = () => {
      if (conn._dc === dc) {
        conn._dc = null;
        if (!this.destroyed) {
          this._diag('P2P 채널 종료 — 릴레이로 복귀');
          // don't stay on the slow relay forever: guests re-negotiate a fresh
          // direct channel after a short cool-down (network change, wifi blip…)
          if (!this.isHost) {
            try { if (conn._pc) conn._pc.close(); } catch (e) {}
            conn._pc = null;
            clearTimeout(this._rtcReup);
            this._rtcReup = setTimeout(() => { if (!this.destroyed) this._rtcUpgradeStart(); }, 3000);
          }
        }
      }
    };
    dc.onerror = () => { if (conn._dc === dc) conn._dc = null; };
  }

  // deliver to a conn over the best available transport
  _connSend(conn, msg) {
    if (conn._dc && conn._dc.readyState === 'open') {
      try { conn._dc.send(JSON.stringify(msg)); return true; } catch (e) { conn._dc = null; }
    }
    if (conn._mqtt) { this._mqttPublish(conn.id, msg); return true; }
    try { conn.send(msg); return true; } catch (e) { return false; }
  }

  // Two kinds of conn: relay wrappers (_mqtt, publish through the broker) and direct
  // channels (WebRTC or manual, have a real .send). A single host can hold a mix.
  send(msg, conn) {
    // explicit target conn → best transport for THAT conn (upgraded dc > relay > raw)
    if (conn) { this._connSend(conn, msg); return; }
    // no target (typically the guest → host)
    const c = this.conns[0];
    if (c) { this._connSend(c, msg); return; }
    if (this.mode === 'mqtt' && !this.isHost) this._mqttPublish('host', msg);
  }

  broadcast(msg) {
    // upgraded/direct peers get their own channel; relay-only peers share one fan-out
    let hasRelayPeer = false;
    for (const c of this.conns) {
      if (c._dc && c._dc.readyState === 'open') { this._connSend(c, msg); continue; }
      if (c._mqtt) { hasRelayPeer = true; continue; }
      try { c.send(msg); } catch (e) { /* dropped */ }
    }
    if (this.mode === 'mqtt' && (hasRelayPeer || this.conns.length === 0)) this._mqttPublish('all', msg);
  }

  // snapshot broadcast: direct peers get JSON over their private channel (no size
  // pressure there); relay peers share ONE binary fan-out — the payload diet that
  // keeps the public broker from queueing (queueing = the guest-lag spiral).
  broadcastSnapshot(msg, bin) {
    let hasRelayPeer = false;
    for (const c of this.conns) {
      if (c._dc && c._dc.readyState === 'open') { this._connSend(c, msg); continue; }
      if (c._mqtt) { hasRelayPeer = true; continue; }
      try { c.send(msg); } catch (e) { /* dropped */ }
    }
    if (this.mode === 'mqtt' && (hasRelayPeer || this.conns.length === 0)) {
      if (bin) { try { this.mqtt && this.mqtt.publish(this.pubTopic, bin, { qos: 0 }); } catch (e) { /* dropped */ } }
      else this._mqttPublish('all', msg);
    }
  }

  // true when every connected peer talks over a private WebRTC data channel —
  // we can afford much higher tick rates than on the shared public relay.
  isDirect() {
    return this.conns.length > 0 && this.conns.every((c) => c._rtc || (c._dc && c._dc.readyState === 'open'));
  }

  destroy() {
    this.destroyed = true;
    this.dual = false;
    this._joinTimeout = null;
    clearTimeout(this._rtcRetry);
    for (const c of this.conns) {
      try { if (c._dc) c._dc.close(); } catch (e) {}
      try { if (c._pc) c._pc.close(); } catch (e) {}
      c._dc = null; c._pc = null;
    }
    this.onMessage = this.onPeerJoin = this.onPeerLeave = this.onError = this.onStatus = this.onDiag = null;
    try { if (this.mqtt) this.mqtt.end(true); } catch (e) { /* gone */ }
    this.mqtt = null;
    if (this.mqttConnById) this.mqttConnById.clear();
    this._manualReady = null;
    try { if (this.peer) this.peer.destroy(); } catch (e) { /* gone */ }
    try { if (this._pc) this._pc.close(); } catch (e) { /* gone */ }
    this.peer = null;
    this._pc = null;
    this.conns = [];
  }
}
