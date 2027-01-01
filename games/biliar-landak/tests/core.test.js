// Uji logika Biliar Landak di node (tanpa browser):
//   node games/biliar-landak/tests/core.test.js
// Mengambil <script id="core"> dari index.html lalu menjalankannya di sandbox vm.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const m = html.match(/<script id="core">([\s\S]*?)<\/script>/);
assert(m, "script core tidak ditemukan");
const sandbox = { Math, console };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(m[1], sandbox);
const C = sandbox.BiliarCore;

let passed = 0;
function test(name, fn) {
  const t0 = Date.now();
  fn();
  passed++;
  console.log("ok  " + name + " (" + (Date.now() - t0) + " ms)");
}
function ball(id, kind, type, x, y, vx, vy) { return { id, kind, type, x, y, vx: vx || 0, vy: vy || 0, alive: true, rot: 0 }; }
function finite(balls) { return balls.every(b => Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.vx) && Number.isFinite(b.vy)); }

test("rak awal: 10 beri (6 merah, 3 biru, 1 hitam), tidak saling tumpang", () => {
  const g = C.newGame({ seed: 1 });
  const berries = g.balls.filter(b => b.kind === "berry");
  assert.strictEqual(berries.length, 10);
  const count = t => berries.filter(b => b.type === t).length;
  assert.deepStrictEqual([count("red"), count("blue"), count("black")], [6, 3, 1]);
  for (let i = 0; i < g.balls.length; i++) for (let j = i + 1; j < g.balls.length; j++) {
    const a = g.balls[i], b = g.balls[j];
    assert(Math.hypot(a.x - b.x, a.y - b.y) >= 2 * C.R - 0.01, "tumpang " + a.id + " " + b.id);
  }
  assert(g.gold >= 0 && g.gold < 6);
});

test("bola melambat lalu berhenti", () => {
  const w = { balls: [ball("hog", "hog", "hog", 240, 600, 0, -600)] };
  const ev = C.simulate(w, 30);
  assert(C.allStopped(w));
  assert(ev.time < 10, "terlalu lama: " + ev.time);
  assert(w.balls[0].alive);
});

test("tumbukan lurus: landak berhenti hampir total, beri melaju", () => {
  const w = { balls: [ball("hog", "hog", "hog", 240, 600, 0, -800), ball("b0", "berry", "red", 240, 450)] };
  let ev = C.newEvents();
  for (let i = 0; i < 240 && ev.contacts === 0; i++) C.stepWorld(w, C.SUB, ev);
  assert.strictEqual(ev.firstHit, "b0");
  const h = w.balls[0], b = w.balls[1];
  assert(Math.abs(h.vy) < 0.1 * Math.abs(b.vy), "hog " + h.vy + " beri " + b.vy);
  assert(b.vy < 0);
});

test("bantalan memantulkan bola, tidak tembus", () => {
  const w = { balls: [ball("hog", "hog", "hog", 240, 300, 0, -1700)] };
  const ev = C.simulate(w, 30);
  assert(ev.rails >= 1);
  const h = w.balls[0];
  assert(h.alive, "tidak boleh masuk liang");
  assert(h.y >= C.R - 0.01 && h.y <= C.H - C.R + 0.01);
});

test("bola ke liang sudut dan liang samping masuk", () => {
  let w = { balls: [ball("b0", "berry", "red", 200, 200, -600, -600)] };
  let ev = C.simulate(w, 30);
  assert.strictEqual(ev.pocketed.length, 1); assert.strictEqual(ev.pocketed[0].pocket, 0);
  w = { balls: [ball("b0", "berry", "blue", 200, C.H / 2, 900, 0)] };
  ev = C.simulate(w, 30);
  assert.strictEqual(ev.pocketed.length, 1); assert.strictEqual(ev.pocketed[0].pocket, 3);
});

test("skor: liang emas ×2, landak masuk −3 (tidak di bawah 0), giliran pindah", () => {
  const g = C.newGame({ seed: 7 });
  g.gold = 2;
  const blue = g.balls.find(b => b.type === "blue");
  blue.alive = false;
  let res = C.resolveShot(g, { pocketed: [{ id: blue.id, kind: "berry", type: "blue", pocket: 2, x: 0, y: 0 }], firstHit: blue.id, sounds: [] });
  assert.strictEqual(res.gained, 4); assert.strictEqual(g.players[0].score, 4);
  assert.strictEqual(res.keep, true); assert.strictEqual(g.turn, 0);
  assert.notStrictEqual(g.gold, 2, "tikus tanah harus memindah liang emas");
  const h = C.hogOf(g); h.alive = false;
  res = C.resolveShot(g, { pocketed: [{ id: "hog", kind: "hog", type: "hog", pocket: 0, x: 0, y: 0 }], firstHit: null, sounds: [] });
  assert.strictEqual(res.scratch, true); assert.strictEqual(g.players[0].score, 1);
  assert.strictEqual(g.turn, 1); assert(h.alive, "landak kembali ke meja");
  h.alive = false;
  C.resolveShot(g, { pocketed: [{ id: "hog", kind: "hog", type: "hog", pocket: 1, x: 0, y: 0 }], firstHit: null, sounds: [] });
  assert.strictEqual(g.players[1].score, 0, "skor tidak negatif");
  assert.strictEqual(g.turn, 0);
  const miss = C.resolveShot(g, { pocketed: [], firstHit: null, sounds: [] });
  assert.strictEqual(miss.keep, false); assert.strictEqual(g.turn, 1);
});

test("tembak lagi paling banyak tiga kali berturut-turut, lalu giliran pindah", () => {
  const g = C.newGame({ seed: 21 });
  const reds = g.balls.filter(b => b.type === "red");
  const pot = b => { b.alive = false; return C.resolveShot(g, { pocketed: [{ id: b.id, kind: "berry", type: "red", pocket: (g.gold + 1) % 6, x: 0, y: 0 }], firstHit: b.id, sounds: [] }); };
  let r = pot(reds[0]); assert(r.keep && r.bonus === 1 && g.turn === 0);
  r = pot(reds[1]); assert(r.keep && r.bonus === 2 && g.turn === 0);
  r = pot(reds[2]); assert(r.keep && r.bonus === 3 && g.turn === 0);
  r = pot(reds[3]); assert(!r.keep && r.streakEnd && g.turn === 1 && g.bonus === 0, "tembakan keempat yang masuk harus mengakhiri giliran");
  assert.strictEqual(g.players[0].score, 4, "poin tembakan keempat tetap dihitung");
  r = pot(reds[4]); assert(r.keep && r.bonus === 1 && g.turn === 1, "pemain 2 mulai hitungan baru");
  C.resolveShot(g, { pocketed: [], firstHit: null, sounds: [] });
  assert(g.turn === 0 && g.bonus === 0, "meleset mengatur ulang hitungan");
});

test("tikus tanah selalu memindah ke liang lain, semua liang terpakai", () => {
  const g = C.newGame({ seed: 3 });
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const before = g.gold;
    C.resolveShot(g, { pocketed: [], firstHit: null, sounds: [] });
    assert.notStrictEqual(g.gold, before);
    seen.add(g.gold);
  }
  assert.strictEqual(seen.size, 6);
});

test("3000 tembakan acak: tidak ada NaN, bola tidak keluar meja, semua berhenti", () => {
  const rng = C.mulberry32(99);
  for (let n = 0; n < 3000; n++) {
    const g = C.newGame({ seed: n });
    // Acak posisi supaya banyak situasi dekat liang dan bantalan.
    if (n % 2) g.balls.forEach(b => { if (b.kind === "berry") { b.x = 20 + rng() * (C.W - 40); b.y = 20 + rng() * (C.H - 40); } });
    C.strike(g, rng() * Math.PI * 2, 0.2 + rng() * 0.8);
    const ev = C.simulate(g, 30);
    assert(C.allStopped(g), "tidak berhenti pada tembakan " + n);
    assert(finite(g.balls), "NaN pada tembakan " + n);
    for (const b of g.balls) if (b.alive) {
      assert(b.x > -C.R && b.x < C.W + C.R && b.y > -C.R && b.y < C.H + C.R, "keluar meja " + n + " " + b.id);
    }
    const ids = ev.pocketed.map(e => e.id);
    assert.strictEqual(new Set(ids).size, ids.length, "bola masuk dua kali");
  }
});

test("badger cerdik memasukkan beri yang mudah", () => {
  const g = C.newGame({ seed: 5 });
  g.balls = [ball("hog", "hog", "hog", 240, 600), ball("b0", "berry", "red", 240, 300), ball("b1", "berry", "blue", 100, 750)];
  g.gold = 4;
  let pots = 0;
  for (let k = 0; k < 10; k++) {
    const sim = { balls: C.cloneBalls(g.balls) };
    const plan = C.planSync({ balls: sim.balls, gold: g.gold }, "cerdik", C.mulberry32(k));
    C.strike(sim, plan.angle, plan.power);
    const ev = C.simulate(sim, 30);
    const sc = C.scoreEvents(ev, g.gold);
    if (sc.gained > 0 && !sc.scratch) pots++;
  }
  assert(pots >= 8, "cuma masuk " + pots + " dari 10");
});

test("pertandingan penuh badger vs badger selesai dan skor konsisten", () => {
  for (const level of ["juara", "cerdik", "santai"]) {
    const g = C.newGame({ seed: 11, mode: "ai", level });
    const rng = C.mulberry32(42);
    let shots = 0, scratches = 0;
    const t0 = Date.now();
    while (!g.over && shots < 200) {
      const plan = C.planSync(g, level, rng);
      C.strike(g, plan.angle, plan.power);
      const ev = C.simulate(g, 30);
      const res = C.resolveShot(g, ev);
      if (res.scratch) scratches++;
      shots++;
      assert(finite(g.balls));
    }
    assert(g.over, level + ": tidak selesai dalam 200 tembakan");
    const [a, b] = g.players.map(p => p.score);
    console.log("    " + level + ": " + shots + " tembakan, skor " + a + "-" + b + ", landak masuk " + scratches + "x, rata-rata " +
      Math.round((Date.now() - t0) / shots) + " ms per keputusan");
    assert(a + b <= 15 * 2, "skor melebihi batas");
  }
});

test("cerdik mengalahkan santai lebih sering", () => {
  let wins = 0, games = 0;
  for (let s = 0; s < 8; s++) {
    const g = C.newGame({ seed: 100 + s, mode: "ai" });
    const rng = C.mulberry32(s);
    let shots = 0;
    // Pemain 0 = cerdik, pemain 1 = santai. Bergantian siapa mulai.
    g.turn = s % 2;
    while (!g.over && shots < 200) {
      const plan = C.planSync(g, g.turn === 0 ? "cerdik" : "santai", rng);
      C.strike(g, plan.angle, plan.power);
      C.resolveShot(g, C.simulate(g, 30));
      shots++;
    }
    games++;
    if (g.winner === 0) wins++;
  }
  console.log("    cerdik menang " + wins + " dari " + games);
  assert(wins >= 5, "cerdik hanya menang " + wins + "/" + games);
});

test("juara mengalahkan cerdik lebih sering", () => {
  let wins = 0, games = 0;
  const t0 = Date.now();
  for (let s = 0; s < 10; s++) {
    const g = C.newGame({ seed: 300 + s, mode: "ai" });
    const rng = C.mulberry32(50 + s);
    let shots = 0;
    g.turn = s % 2;
    while (!g.over && shots < 200) {
      const plan = C.planSync(g, g.turn === 0 ? "juara" : "cerdik", rng);
      C.strike(g, plan.angle, plan.power);
      C.resolveShot(g, C.simulate(g, 30));
      shots++;
    }
    games++;
    if (g.winner === 0) wins++;
  }
  console.log("    juara menang " + wins + " dari " + games + " (" + Math.round((Date.now() - t0) / 1000) + " s)");
  assert(wins >= 6, "juara hanya menang " + wins + "/" + games);
});

test("pratinjau bidik mengenai beri di depan", () => {
  const balls = [ball("hog", "hog", "hog", 240, 600), ball("b0", "berry", "red", 240, 300)];
  const pv = C.aimPreview(balls, -Math.PI / 2);
  assert.strictEqual(pv.kind, "ball"); assert.strictEqual(pv.target.id, "b0");
  assert(Math.abs(pv.y - (300 + 2 * C.R)) < 0.01);
  const pv2 = C.aimPreview(balls, 0);
  assert.strictEqual(pv2.kind, "wall");
});

console.log("\n" + passed + " uji lolos");
