// rooms.js — QUICK MATCH: a public room board over the shared MQTT broker. A host that
// opts in broadcasts a small "here's my open room" beacon; anyone browsing sees the live
// list and joins with one tap — no code to type or share. Same fire-and-forget pattern as
// telemetry: beacons expire on their own, so a crashed host just fades from the list.
const TOPIC = 'neonproto2/rooms/v1';
const BROKERS = [
  'wss://broker-cn.emqx.io:8084/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
];

// ---- host side: advertise an open room ----
export class RoomAdvertiser {
  constructor() { this.client = null; this.timer = null; this.getBeacon = null; }
  start(getBeacon) {
    if (typeof window.mqtt === 'undefined') return;
    this.getBeacon = getBeacon;
    try {
      this.client = window.mqtt.connect(BROKERS[0], { clientId: 'npradv_' + Math.random().toString(36).slice(2, 9), clean: true, keepalive: 30, reconnectPeriod: 4000, connectTimeout: 8000 });
      this.client.on('connect', () => this._tick());
    } catch (e) { /* ignore */ }
    clearInterval(this.timer);
    this.timer = setInterval(() => this._tick(), 3000);
  }
  _tick() {
    if (!this.client || !this.getBeacon) return;
    const b = this.getBeacon();
    if (!b) return;
    try { this.client.publish(TOPIC, JSON.stringify(b), { qos: 0 }); } catch (e) { /* */ }
  }
  stop() {
    clearInterval(this.timer); this.timer = null;
    // final "closed" beacon so browsers drop us instantly
    const gb = this.getBeacon; this.getBeacon = null;
    try { if (this.client && gb) { const b = gb(); if (b) this.client.publish(TOPIC, JSON.stringify({ id: b.id, closed: 1 }), { qos: 0 }); } } catch (e) { /* */ }
    const c = this.client; this.client = null;
    if (c) { try { setTimeout(() => c.end(true), 400); } catch (e) {} }
  }
}

// ---- browser side: live list of open rooms ----
export class RoomBrowser {
  constructor(onUpdate) { this.client = null; this.rooms = new Map(); this.onUpdate = onUpdate; this.sweep = null; }
  start() {
    if (typeof window.mqtt === 'undefined') return;
    try {
      this.client = window.mqtt.connect(BROKERS[0], { clientId: 'nprbrw_' + Math.random().toString(36).slice(2, 9), clean: true, keepalive: 30, reconnectPeriod: 4000, connectTimeout: 8000 });
      this.client.on('connect', () => this.client.subscribe(TOPIC, { qos: 0 }));
      this.client.on('message', (topic, payload) => {
        let b; try { b = JSON.parse(payload.toString()); } catch (e) { return; }
        if (!b || !b.id) return;
        if (b.closed) { if (this.rooms.delete(b.id)) this._emit(); return; }
        this.rooms.set(b.id, { beacon: b, at: performance.now() });
        this._emit();
      });
    } catch (e) { /* ignore */ }
    this.sweep = setInterval(() => {
      const now = performance.now(); let changed = false;
      for (const [id, r] of this.rooms) if (now - r.at > 9000) { this.rooms.delete(id); changed = true; }
      if (changed) this._emit();
    }, 2500);
  }
  _emit() { if (this.onUpdate) this.onUpdate([...this.rooms.values()].map((r) => r.beacon).sort((a, b) => (b.at || 0) - (a.at || 0))); }
  stop() {
    clearInterval(this.sweep); this.sweep = null;
    const c = this.client; this.client = null;
    if (c) { try { c.end(true); } catch (e) {} }
  }
}
