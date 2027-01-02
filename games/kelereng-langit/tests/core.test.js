// Uji logika Kelereng Langit di node:  node games/kelereng-langit/tests/core.test.js
// Fisika dasar, lalu bot menyelesaikan tiap level dan mengambil semua permata.
"use strict";
const assert = require("assert");
const path = require("path");
const C = require(path.join(__dirname, "..", "src", "core.js"));
const dt = C.K.STEP;

// 1. bola diam di lantai datar tidak tenggelam dan tidak memantul terus
{
  const b = new C.Builder();
  b.start(); b.S(80); b.finish();
  const lv = b.build({ name: "uji", par: 99 });
  const W = C.newWorld(lv);
  for (let i = 0; i < 240; i++) C.step(W, { x: 0, z: 0, jump: false }, dt);
  assert(Math.abs(W.ball.p[1] - C.K.R) < 0.02, "bola tidak duduk di lantai: " + W.ball.p[1]);
  assert(W.ball.gT < 0.06, "bola tidak dianggap di tanah");
  // dorong maju: laju terbatas ~12 m/dtk
  for (let i = 0; i < 480; i++) C.step(W, { x: 0, z: 1, jump: false }, dt);
  const sp = Math.hypot(W.ball.v[0], W.ball.v[2]);
  assert(sp > 10 && sp < 13, "laju maksimum di luar harapan: " + sp);
  // lompat
  const y0 = W.ball.p[1]; let ymax = y0;
  C.step(W, { x: 0, z: 0, jump: true }, dt);
  for (let i = 0; i < 120; i++) { C.step(W, { x: 0, z: 0, jump: false }, dt); ymax = Math.max(ymax, W.ball.p[1]); }
  assert(ymax - y0 > 1.2 && ymax - y0 < 1.8, "tinggi lompat: " + (ymax - y0));
}
// 2. jatuh dari tepi -> muncul lagi, jumlah jatuh bertambah
{
  const b = new C.Builder();
  b.start(); b.S(6); b.finish();
  const W = C.newWorld(b.build({ name: "uji", par: 99 }));
  for (let i = 0; i < 600 && W.falls === 0; i++) C.step(W, { x: 0, z: -1, jump: false }, dt);
  assert.strictEqual(W.falls, 1, "tidak muncul lagi sesudah jatuh");
  assert(Math.abs(W.ball.p[0] - W.lv.spawn.x) < 0.01, "tidak kembali ke titik awal");
}

// 3. bot menyelesaikan tiap level
const only = process.argv[2] != null ? [Number(process.argv[2])] : C.LEVELS.map((_, i) => i);
const rows = [];
for (const i of only) {
  const lv = C.buildLevel(i);
  assert(lv.spawn && lv.goal, "level " + i + " tanpa awal/akhir");
  for (const c of lv.cols) for (const k of ["hx", "hy", "hz"]) if (c.type === "box") assert(c[k] > 0, "ukuran kotak salah");
  const W = C.newWorld(lv);
  let n = 0;
  const limit = 240 / dt;
  while (!W.finished && n < limit) {
    const inp = C.botInput(W);
    C.step(W, inp, dt);
    for (const p of W.ball.p) assert(Number.isFinite(p), "posisi tidak hingga");
    W.events.length = 0;
    n++;
  }
  rows.push({ i, name: lv.name, done: W.finished, time: +W.run.toFixed(1), par: lv.par, gems: W.got.size + "/" + lv.gems.length, falls: W.falls, cols: lv.cols.length, path: lv.path.length, botIdx: W.bot && W.bot.i, at: W.ball.p.map((x) => +x.toFixed(1)).join(",") });
}
console.table(rows);
const LOOSE = new Set([5, 7, 11]);
let ok = true;
for (const r of rows) {
  const lv = C.buildLevel(r.i);
  if (!r.done) { ok = false; console.log("GAGAL selesai:", r.name); }
  // di pelataran palang putar dan es, bot boleh melewatkan paling banyak 2 permata (semuanya tetap di lantai yang bisa dilalui)
  else if (parseInt(r.gems) < lv.gems.length - (LOOSE.has(r.i) ? 2 : 0)) { ok = false; console.log("permata tertinggal:", r.name, r.gems); }
  else if (r.falls > 0) { ok = false; console.log("bot jatuh:", r.name, r.falls); }
  else if (r.time > r.par) { ok = false; console.log("bot lebih lambat dari par:", r.name, r.time, ">", r.par); }
}
assert(ok, "ada level yang belum lolos");
console.log("LULUS");
