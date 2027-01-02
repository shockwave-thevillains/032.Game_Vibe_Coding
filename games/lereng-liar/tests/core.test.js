// Uji logika murni Lereng Liar (tanpa three.js):  node games/lereng-liar/tests/core.test.js
"use strict";
const assert = require("assert");
require("../src/core.js");
const L = globalThis.LERENG;
const K = L.K;

// medan kontinu dan terus menurun
const c = L.createCourse(42);
for (let s = 0; s < 3000; s += 7.3) {
  const a = L.terrainH(c, L.centerX(c, s), s), b = L.terrainH(c, L.centerX(c, s + 0.05), s + 0.05);
  assert(Math.abs(a - b) < 0.2, "medan patah di s=" + s);
}
assert(L.terrainH(c, L.centerX(c, 2000), 2000) < L.terrainH(c, L.centerX(c, 0), 0) - 450, "lereng tidak turun");
// dinding di luar lintasan lebih tinggi dari tengah
assert(L.terrainH(c, L.centerX(c, 500) + 60, 500) > L.terrainH(c, L.centerX(c, 500), 500) + 8, "dinding lembah terlalu rendah");

// potongan lintasan: deterministik, awal bebas rintangan, rintangan bertambah
const g1 = L.genChunk(c, 5), g2 = L.genChunk(c, 5);
assert.deepStrictEqual(g1.objs.map((o) => o.t + o.s.toFixed(2)), g2.objs.map((o) => o.t + o.s.toFixed(2)), "potongan tidak deterministik");
const startHaz = L.genChunk(c, 0).objs.filter((o) => (o.t === "tree" || o.t === "rock" || o.t === "pine2") && !o.edge);
assert.strictEqual(startHaz.length, 0, "ada rintangan di garis start");
const count = (a, b) => { let n = 0; for (let i = a; i < b; i++) n += L.genChunk(c, i).objs.filter((o) => (o.t === "tree" || o.t === "rock" || o.t === "pine2") && !o.edge).length; return n; };
assert(count(60, 80) > count(3, 23), "rintangan tidak bertambah seiring jarak");
// tidak ada pohon di landasan
for (let i = 1; i < 60; i++) {
  const objs = L.genChunk(c, i).objs;
  for (const r of objs.filter((o) => o.t === "ramp")) for (const o of objs) if ((o.t === "tree" || o.t === "rock" || o.t === "pine2") && !o.edge)
    assert(!(o.s > r.s - 8 && o.s < r.s + r.len + 25 && Math.abs(o.u - r.u) < r.wid), "rintangan menghalangi landasan di potongan " + i);
}

// lompat biasa (ollie): naik, mendarat, tidak jatuh
let w = L.createWorld(7, "sprint");
for (const [, ch] of w.chunks) ch.objs = [];
const clearAll = () => { for (const [, ch] of w.chunks) ch.objs = ch.objs.filter((o) => o.t === "ramp"); };
const step = (inp, secs) => { const ev = []; for (let i = 0; i < Math.round(secs * 60); i++) { clearAll(); L.step(w, 1 / 60, inp, ev); } return ev; };
step({}, 3);
let ev = step({ jumpPressed: true }, 1 / 60);
assert(w.player.air && ev.some((e) => e.t === "ollie"), "ollie tidak terjadi");
ev = step({}, 1.5);
assert(!w.player.air && !ev.some((e) => e.t === "crash"), "ollie tidak mendarat mulus");

// putaran 360 mendarat mulus memberi poin, 270 membuat jatuh
function airTrick(spinTarget) {
  w = L.createWorld(9, "sprint");
  step({}, 4);
  // pasang landasan tepat di depan pemain
  const p = w.player;
  const r = { t: "ramp", s: p.s + 3, u: p.x - L.centerX(w.course, p.s + 3), len: 9, hgt: 2.6, wid: 7, r: 3.5, big: true };
  r.x = p.x;
  w.chunks.get(Math.floor(r.s / K.CHUNK)).objs.push(r);
  const evs = [];
  for (let i = 0; i < 60 * 5; i++) {
    for (const [, ch] of w.chunks) ch.objs = ch.objs.filter((o) => o.t === "ramp");
    const inp = { steer: 0 };
    if (p.air && p.airT > 0.16 && Math.abs(p.spin) < spinTarget) inp.steer = 1;
    if (p.air) { p.head = 0; }
    L.step(w, 1 / 60, inp, evs);
    if (!p.air && evs.some((e) => e.t === "trick" || e.t === "crash")) break;
    if (p.air === false && i > 30 && evs.some((e) => e.t === "launch") && evs.some((e) => e.t === "land")) break;
  }
  return evs;
}
ev = airTrick(2 * Math.PI - 0.05);
assert(ev.some((e) => e.t === "launch"), "landasan tidak melontarkan pemain");
const tr = ev.find((e) => e.t === "trick");
assert(tr && /360/.test(tr.name) && !tr.sloppy, "360 tidak tercatat mulus: " + JSON.stringify(ev.filter((e) => e.t !== "land")));
ev = airTrick(1.5 * Math.PI);
assert(ev.some((e) => e.t === "crash"), "mendarat menyamping (270) tidak membuat jatuh");

// kombo naik dengan gerbang/kristal dan hilang saat jatuh
w = L.createWorld(3, "endless");
const ev2 = [];
for (let i = 0; i < 60 * 40 && !w.over; i++) L.step(w, 1 / 60, L.autoPilot(w, 1), ev2);
assert(ev2.some((e) => e.t === "crystal"), "tidak ada kristal terambil");
assert(w.stats.maxMult >= 2, "pengali kombo tidak naik");

// longsor menyusul pemain yang diam
w = L.createWorld(4, "endless");
let t = 0;
while (!w.over && t < 60) { w.player.v = 2; L.step(w, 1 / 30, {}, []); t += 1 / 30; }
assert(w.over && w.overWhy === "avalanche", "longsor tidak menyusul pemain lambat");

// sprint berakhir tepat 90 detik
w = L.createWorld(5, "sprint");
t = 0;
while (!w.over && t < 100) { L.step(w, 1 / 30, L.autoPilot(w, 1), []); t += 1 / 30; }
assert(w.over && w.overWhy === "time" && Math.abs(w.time - 90) < 0.1, "sprint tidak berakhir di 90 detik: " + w.time);

// misi: tiga berbeda
const ms = L.pickMissions(11);
assert.strictEqual(new Set(ms.map((m) => m.id)).size, 3, "misi kembar");
console.log("LULUS");
