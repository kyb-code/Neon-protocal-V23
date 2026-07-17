// telemetry.js — lightweight live-session beacons over the same public MQTT broker.
// Players publish "what I'm doing right now" to a shared topic; the admin console
// subscribes to watch every active game in real time. Fire-and-forget, best-effort.
const TOPIC = 'neonproto/telemetry/v1';
const BROKER = 'wss://broker.emqx.io:8084/mqtt';

// ---- publisher: runs while a player is in a game ----
export class TelemetryPublisher {
  constructor() {
    this.client = null;
    this.timer = null;
    this.getBeacon = null;
  }
  start(getBeacon) {
    if (typeof window.mqtt === 'undefined') return;
    this.getBeacon = getBeacon;
    if (this.client) { this._tick(); return; }
    try {
      this.client = window.mqtt.connect(BROKER, {
        clientId: 'nptel_' + Math.random().toString(36).slice(2, 10),
        clean: true, keepalive: 30, reconnectPeriod: 4000, connectTimeout: 8000,
      });
      this.client.on('connect', () => this._tick());
    } catch (e) { /* ignore */ }
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => this._tick(), 3000);
  }
  _tick() {
    if (!this.client || !this.getBeacon) return;
    const b = this.getBeacon();
    if (!b) return;
    try { this.client.publish(TOPIC, JSON.stringify(b), { qos: 0 }); } catch (e) { /* ignore */ }
  }
  stop() {
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
    this.getBeacon = null;
    // keep the connection warm briefly then drop
    const c = this.client; this.client = null;
    if (c) { try { setTimeout(() => c.end(true), 500); } catch (e) {} }
  }
}

// ---- subscriber: the admin console watches all beacons ----
export class TelemetryWatcher {
  constructor(onUpdate) {
    this.client = null;
    this.sessions = new Map(); // id -> {beacon, at}
    this.onUpdate = onUpdate;
    this.sweep = null;
  }
  start() {
    if (typeof window.mqtt === 'undefined') return;
    try {
      this.client = window.mqtt.connect(BROKER, {
        clientId: 'npwatch_' + Math.random().toString(36).slice(2, 10),
        clean: true, keepalive: 30, reconnectPeriod: 4000, connectTimeout: 8000,
      });
      this.client.on('connect', () => this.client.subscribe(TOPIC, { qos: 0 }));
      this.client.on('message', (topic, payload) => {
        let b; try { b = JSON.parse(payload.toString()); } catch (e) { return; }
        if (!b || !b.id) return;
        this.sessions.set(b.id, { beacon: b, at: performance.now() });
        this._emit();
      });
    } catch (e) { /* ignore */ }
    // expire sessions we haven't heard from in ~8s
    this.sweep = setInterval(() => {
      const now = performance.now();
      let changed = false;
      for (const [id, s] of this.sessions) {
        if (now - s.at > 8000) { this.sessions.delete(id); changed = true; }
      }
      if (changed) this._emit();
    }, 2000);
  }
  _emit() {
    if (this.onUpdate) this.onUpdate([...this.sessions.values()].map((s) => s.beacon));
  }
  stop() {
    if (this.sweep) { clearInterval(this.sweep); this.sweep = null; }
    const c = this.client; this.client = null;
    if (c) { try { c.end(true); } catch (e) {} }
  }
}

// ============================================================================
// LIVE SYNC — cross-device realtime data over MQTT retained messages.
//   · rank/v2/{id} : each player's best record (retained → new clients get all)
//   · reg/v2/{id}  : account registry {id, created, seen} (retained)
// Retained messages make the public broker act like a tiny shared database:
// publish once, and every subscriber — now or later — receives the latest copy.
// ============================================================================
const LIVE_PREFIX = 'neonproto/live/v2/';
const LIVE_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
let liveClient = null;
let liveBrokerIdx = 0;
let liveState = 'idle'; // idle | connecting | on | off
const liveSubs = new Set();   // active topic filters (re-subscribed on reconnect/failover)
const liveHandlers = new Set();

function liveConnect() {
  if (typeof window === 'undefined' || typeof window.mqtt === 'undefined') { liveState = 'off'; return null; }
  if (liveClient) return liveClient;
  liveState = 'connecting';
  const url = LIVE_BROKERS[liveBrokerIdx % LIVE_BROKERS.length];
  let opened = false;
  const failover = () => {
    if (opened) return;
    try { liveClient && liveClient.end(true); } catch (e) { /* */ }
    liveClient = null;
    liveBrokerIdx += 1;
    if (liveBrokerIdx < LIVE_BROKERS.length) liveConnect();
    else liveState = 'off';
  };
  try {
    liveClient = window.mqtt.connect(url, {
      clientId: 'nplive_' + Math.random().toString(36).slice(2, 10),
      clean: true, keepalive: 45, reconnectPeriod: 5000, connectTimeout: 7000,
    });
  } catch (e) { liveState = 'off'; liveClient = null; return null; }
  const failTimer = setTimeout(failover, 8000);
  liveClient.on('connect', () => {
    opened = true; clearTimeout(failTimer); liveState = 'on';
    for (const tf of liveSubs) { try { liveClient.subscribe(tf, { qos: 0 }); } catch (e) { /* */ } }
  });
  liveClient.on('message', (topic, payload) => {
    for (const h of [...liveHandlers]) { try { h(topic, payload); } catch (e) { /* */ } }
  });
  liveClient.on('error', () => { if (!opened) { clearTimeout(failTimer); failover(); } });
  liveClient.on('close', () => { if (opened) liveState = 'connecting'; });
  return liveClient;
}

export const LiveSync = {
  status() { return liveState; }, // 'on' → realtime active

  // publish (retained) — fire and forget; queued until the broker link opens
  publish(kind, id, obj) {
    const c = liveConnect();
    if (!c) return;
    const topic = LIVE_PREFIX + kind + '/' + encodeURIComponent(id);
    const doPub = () => { try { c.publish(topic, JSON.stringify(obj), { qos: 0, retain: true }); } catch (e) { /* */ } };
    if (c.connected) doPub(); else c.once('connect', doPub);
  },

  // subscribe to every record of a kind; onItem fires for each retained record
  // and again whenever anyone publishes an update — that IS the realtime feed.
  collect(kind, onItem) {
    const c = liveConnect();
    if (!c) return () => {};
    const filter = LIVE_PREFIX + kind + '/+';
    const handler = (topic, payload) => {
      if (!topic.startsWith(LIVE_PREFIX + kind + '/')) return;
      try { onItem(JSON.parse(payload.toString()), topic); } catch (e) { /* */ }
    };
    liveHandlers.add(handler);
    liveSubs.add(filter);
    if (c.connected) { try { c.subscribe(filter, { qos: 0 }); } catch (e) { /* */ } }
    return () => {
      liveHandlers.delete(handler);
      liveSubs.delete(filter);
      try { liveClient && liveClient.unsubscribe(filter); } catch (e) { /* */ }
    };
  },
};
