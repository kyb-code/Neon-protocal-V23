// matchmaking.js — QUICK MATCH. One button, no codes: publish a "looking for a game"
// beacon on a shared MQTT topic; anyone else looking gets paired automatically. A simple
// deterministic host-election (lowest id hosts and offers the next id a room code) avoids
// double-hosting with no server. Serverless, same broker family as the rest of the game.
const TOPIC = 'neonproto2/mm/v2';
const BROKERS = [
  'wss://broker-cn.emqx.io:8084/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];
const SETTLE = 2200;   // gather everyone's beacons before pairing
const STALE = 5000;

export class Matchmaker {
  constructor() {
    this.client = null; this.seekers = new Map(); this.id = null;
    this.mode = 'raid'; this.matched = false; this.cb = null;
    this.beatT = null; this.tickT = null; this.startAt = 0; this.brokerIdx = 0;
  }

  start(mode, cb) {
    if (typeof window === 'undefined' || typeof window.mqtt === 'undefined') { cb.onFail && cb.onFail(); return; }
    this.mode = mode; this.cb = cb; this.matched = false;
    this.id = 'mm_' + Math.random().toString(36).slice(2, 11);
    this.startAt = performance.now();
    this._connect(0);
    this.beatT = setInterval(() => this._beacon(), 1200);
    this.tickT = setInterval(() => this._tick(), 850);
  }

  _connect(idx) {
    this.brokerIdx = idx;
    let opened = false;
    try {
      this.client = window.mqtt.connect(BROKERS[idx % BROKERS.length], {
        clientId: 'npmm_' + Math.random().toString(36).slice(2, 9), clean: true, keepalive: 30,
        reconnectPeriod: 4000, connectTimeout: 8000,
        will: { topic: TOPIC, payload: JSON.stringify({ t: 'bye', i: this.id }), qos: 0 },
      });
    } catch (e) { if (idx + 1 < BROKERS.length) this._connect(idx + 1); else this.cb.onFail && this.cb.onFail(); return; }
    const failT = setTimeout(() => { if (!opened) { try { this.client.end(true); } catch (e) {} if (idx + 1 < BROKERS.length) this._connect(idx + 1); else this.cb.onFail && this.cb.onFail(); } }, 9000);
    this.client.on('connect', () => { opened = true; clearTimeout(failT); this.client.subscribe(TOPIC, { qos: 0 }, () => this._beacon()); });
    this.client.on('message', (tp, pl) => this._onMsg(pl));
    this.client.on('error', () => { if (!opened) { clearTimeout(failT); try { this.client.end(true); } catch (e) {} if (idx + 1 < BROKERS.length) this._connect(idx + 1); } });
  }

  _pub(o) { try { this.client && this.client.publish(TOPIC, JSON.stringify(o), { qos: 0 }); } catch (e) { /* */ } }
  _beacon() { if (this.matched) return; this._pub({ t: 'seek', i: this.id, u: (this.cb.name && this.cb.name()) || '', mode: this.mode }); }

  _onMsg(pl) {
    let m; try { m = JSON.parse(pl.toString()); } catch (e) { return; }
    if (!m || m.i === this.id) return;
    if (m.t === 'seek') { if (m.mode === this.mode) this.seekers.set(m.i, { u: m.u, at: performance.now() }); }
    else if (m.t === 'bye') { this.seekers.delete(m.i); }
    else if (m.t === 'offer' && m.to === this.id && !this.matched) {
      this.matched = true; this._stopBeacon();
      this.cb.onJoin && this.cb.onJoin(m.code);
    }
  }

  _tick() {
    if (this.matched) return;
    const now = performance.now();
    for (const [id, s] of this.seekers) if (now - s.at > STALE) this.seekers.delete(id);
    this.cb.onStatus && this.cb.onStatus(this.seekers.size + 1);
    if (now - this.startAt < SETTLE) return;      // let beacons propagate first
    const ids = [this.id, ...this.seekers.keys()].sort();
    if (ids.length < 2) return;
    if (ids[0] === this.id) {                      // lowest id → I host, offer the next
      this.matched = true; this._stopBeacon();
      const target = ids[1];
      this.cb.onHost && this.cb.onHost((code) => { for (let k = 0; k < 3; k++) setTimeout(() => this._pub({ t: 'offer', i: this.id, to: target, code, mode: this.mode }), k * 500); });
    }
  }

  _stopBeacon() { if (this.beatT) { clearInterval(this.beatT); this.beatT = null; } }

  cancel() {
    this.matched = true; this._stopBeacon();
    if (this.tickT) { clearInterval(this.tickT); this.tickT = null; }
    try { this._pub({ t: 'bye', i: this.id }); } catch (e) {}
    const c = this.client; this.client = null;
    if (c) { try { setTimeout(() => c.end(true), 300); } catch (e) {} }
  }
}
