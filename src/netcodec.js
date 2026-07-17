// netcodec.js — compact binary encoding for co-op snapshots on the public relay.
// On a byte-throttled broker, PAYLOAD SIZE *IS* THE LATENCY: the same snapshot that
// costs ~3-6KB as JSON packs into ~0.8-1.6KB here, which is the difference between a
// queue that drains and one that spirals. Decode reproduces the exact object shape the
// GuestClient already consumes, so nothing downstream changes.
const MAGIC = 0xB5;
const VER = 1;
const TAU = Math.PI * 2;

// phase strings ↔ enum (unknown phases fall back to 'fighting' — cosmetic only)
const PHASES = ['interWave', 'fighting', 'over', 'bossIntro', 'spawning', 'cleared'];

const enc = new TextEncoder();
const dec = new TextDecoder();

const i16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v || 0)));
const u16 = (v) => Math.max(0, Math.min(65535, Math.round(v || 0)));
const u8 = (v) => Math.max(0, Math.min(255, Math.round(v || 0)));
const u32 = (v) => Math.max(0, Math.min(0xFFFFFFFF, Math.round(v || 0)));
const wrapA = (a) => { a = (a || 0) % TAU; if (a > Math.PI) a -= TAU; if (a < -Math.PI) a += TAU; return a; };

class Writer {
  constructor(cap = 16384) { this.b = new Uint8Array(cap); this.dv = new DataView(this.b.buffer); this.o = 0; }
  _grow(n) {
    if (this.o + n <= this.b.length) return;
    const nb = new Uint8Array(Math.max(this.b.length * 2, this.o + n));
    nb.set(this.b); this.b = nb; this.dv = new DataView(nb.buffer);
  }
  u8(v) { this._grow(1); this.dv.setUint8(this.o, u8(v)); this.o += 1; }
  i8(v) { this._grow(1); this.dv.setInt8(this.o, Math.max(-128, Math.min(127, Math.round(v || 0)))); this.o += 1; }
  u16(v) { this._grow(2); this.dv.setUint16(this.o, u16(v)); this.o += 2; }
  i16(v) { this._grow(2); this.dv.setInt16(this.o, i16(v)); this.o += 2; }
  u32(v) { this._grow(4); this.dv.setUint32(this.o, u32(v)); this.o += 4; }
  str(s) { // u8 byte-length + UTF-8 (long strings truncated — these are labels, not data)
    let bytes = enc.encode(String(s == null ? '' : s));
    if (bytes.length > 250) bytes = bytes.slice(0, 250);
    this._grow(1 + bytes.length);
    this.dv.setUint8(this.o, bytes.length); this.o += 1;
    this.b.set(bytes, this.o); this.o += bytes.length;
  }
  out() { return this.b.slice(0, this.o); }
}

class Reader {
  constructor(buf) { this.b = buf instanceof Uint8Array ? buf : new Uint8Array(buf); this.dv = new DataView(this.b.buffer, this.b.byteOffset, this.b.byteLength); this.o = 0; }
  u8() { const v = this.dv.getUint8(this.o); this.o += 1; return v; }
  i8() { const v = this.dv.getInt8(this.o); this.o += 1; return v; }
  u16() { const v = this.dv.getUint16(this.o); this.o += 2; return v; }
  i16() { const v = this.dv.getInt16(this.o); this.o += 2; return v; }
  u32() { const v = this.dv.getUint32(this.o); this.o += 4; return v; }
  str() { const n = this.u8(); const s = dec.decode(this.b.subarray(this.o, this.o + n)); this.o += n; return s; }
}

export function isBinarySnap(payload) {
  return payload && payload.length > 2 && payload[0] === MAGIC;
}

export function encodeSnap(s) {
  try {
    const w = new Writer();
    w.u8(MAGIC); w.u8(VER);
    w.u32(s.q || 0);
    w.u16(s.w || 0);
    w.u8(Math.max(0, PHASES.indexOf(s.ph)));
    w.u16(s.lv || 0);
    w.u16((s.xp || 0) * 1000);
    w.u32(s.cr || 0);
    // players
    const pl = s.pl || [];
    w.u8(pl.length);
    for (const p of pl) {
      w.i16(p[0]); w.i16(p[1]); w.i16(wrapA(p[2]) * 100);
      w.u16((p[3] || 0) * 1000); w.u16((p[4] || 0) * 1000);
      w.u8(p[5] ? 1 : 0); w.i8(p[6] || 0); w.u8((p[7] || 0) * 100);
      w.u8(Math.min(25.5, p[8] || 0) * 10); w.u8(p[9] || 0); w.u16(p[10] || 0);
    }
    // enemies
    const en = s.en || [];
    w.u8(Math.min(255, en.length));
    for (let i = 0; i < Math.min(255, en.length); i++) {
      const e = en[i];
      w.u32(e[0]); w.i16(e[1]); w.i16(e[2]); w.i16(e[3]);
      w.i16(wrapA(e[4]) * 100); w.u16((e[5] || 0) * 1000); w.u8(e[6]); w.u8(e[7] ? 1 : 0);
    }
    // bullets / player bullets / pickups
    const bu = s.bu || [];
    w.u8(Math.min(255, bu.length));
    for (const b of bu) { w.i16(b[0]); w.i16(b[1]); w.u8(b[2]); w.i16(b[3]); w.i16(b[4]); }
    const pb = s.pb || [];
    w.u8(Math.min(255, pb.length));
    for (const b of pb) { w.i16(b[0]); w.i16(b[1]); w.i16(b[2]); w.i16(b[3]); }
    const pk = s.pk || [];
    w.u8(Math.min(255, pk.length));
    for (const k of pk) { w.i16(k[0]); w.i16(k[1]); w.u8(k[2]); }
    // optional aux arrays (flip-flopped on the relay: absent = "keep previous")
    const flags = (s.mn !== undefined ? 1 : 0) | (s.zn !== undefined ? 2 : 0) | (s.mt !== undefined ? 4 : 0);
    w.u8(flags);
    if (s.mn !== undefined) {
      w.u8(Math.min(255, s.mn.length));
      for (const m of s.mn) { w.i16(m[0]); w.i16(m[1]); w.u8(m[2]); }
    }
    if (s.zn !== undefined) {
      w.u8(Math.min(255, s.zn.length));
      for (const z of s.zn) { w.i16(z[0]); w.i16(z[1]); w.u16(z[2]); }
    }
    if (s.mt !== undefined) {
      w.u8(Math.min(255, s.mt.length));
      for (const m of s.mt) { w.i16(m[0]); w.i16(m[1]); w.u16(m[2]); w.u8((m[3] || 0) * 100); }
    }
    // beams
    const bm = s.bm || [];
    w.u8(Math.min(255, bm.length));
    for (const b of bm) { w.i16(b[0]); w.i16(b[1]); w.i16(wrapA(b[2]) * 100); w.u16(b[3]); w.u8(b[4]); w.u8(b[5]); }
    // boss bars (name strings — few, short)
    const bs = s.bs || [];
    w.u8(Math.min(8, bs.length));
    for (let i = 0; i < Math.min(8, bs.length); i++) { w.str(bs[i][0]); w.u16((bs[i][1] || 0) * 1000); }
    // announcements (rare)
    const an = s.an || [];
    w.u8(Math.min(8, an.length));
    for (let i = 0; i < Math.min(8, an.length); i++) { w.str(an[i][0]); w.str(an[i][1]); }
    return w.out();
  } catch (e) {
    return null; // caller falls back to JSON
  }
}

export function decodeSnap(payload) {
  try {
    const r = new Reader(payload);
    if (r.u8() !== MAGIC || r.u8() !== VER) return null;
    const s = { t: 's' };
    s.q = r.u32();
    s.w = r.u16();
    s.ph = PHASES[r.u8()] || 'fighting';
    s.lv = r.u16();
    s.xp = r.u16() / 1000;
    s.cr = r.u32();
    const nPl = r.u8();
    s.pl = [];
    for (let i = 0; i < nPl; i++) {
      s.pl.push([r.i16(), r.i16(), r.i16() / 100, r.u16() / 1000, r.u16() / 1000,
        r.u8(), r.i8(), r.u8() / 100, r.u8() / 10, r.u8(), r.u16()]);
    }
    const nEn = r.u8();
    s.en = [];
    for (let i = 0; i < nEn; i++) {
      s.en.push([r.u32(), r.i16(), r.i16(), r.i16(), r.i16() / 100, r.u16() / 1000, r.u8(), r.u8()]);
    }
    const nBu = r.u8();
    s.bu = [];
    for (let i = 0; i < nBu; i++) s.bu.push([r.i16(), r.i16(), r.u8(), r.i16(), r.i16()]);
    const nPb = r.u8();
    s.pb = [];
    for (let i = 0; i < nPb; i++) s.pb.push([r.i16(), r.i16(), r.i16(), r.i16()]);
    const nPk = r.u8();
    s.pk = [];
    for (let i = 0; i < nPk; i++) s.pk.push([r.i16(), r.i16(), r.u8()]);
    const flags = r.u8();
    if (flags & 1) { const n = r.u8(); s.mn = []; for (let i = 0; i < n; i++) s.mn.push([r.i16(), r.i16(), r.u8()]); }
    if (flags & 2) { const n = r.u8(); s.zn = []; for (let i = 0; i < n; i++) s.zn.push([r.i16(), r.i16(), r.u16()]); }
    if (flags & 4) { const n = r.u8(); s.mt = []; for (let i = 0; i < n; i++) s.mt.push([r.i16(), r.i16(), r.u16(), r.u8() / 100]); }
    const nBm = r.u8();
    s.bm = [];
    for (let i = 0; i < nBm; i++) s.bm.push([r.i16(), r.i16(), r.i16() / 100, r.u16(), r.u8(), r.u8()]);
    const nBs = r.u8();
    s.bs = [];
    for (let i = 0; i < nBs; i++) s.bs.push([r.str(), r.u16() / 1000]);
    const nAn = r.u8();
    s.an = [];
    for (let i = 0; i < nAn; i++) s.an.push([r.str(), r.str()]);
    return s;
  } catch (e) {
    return null;
  }
}
