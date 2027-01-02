// Uji asap index.html di node: DOM, WebGL2, dan Web Audio tiruan.
//   node games/lereng-liar/tests/smoke.test.js
// Menjalankan menu (demo), kontrol keyboard dan sentuh, lompat dan trik, jeda, kualitas, suara, satu putaran
// Kejar Longsor dan satu Sprint penuh dengan pilot otomatis, mode aman, lalu menyimpan semua shader ke
// <tmp>/lereng-shaders.json untuk shader-check/compile.py.
"use strict";
const fs = require("fs");
const path = require("path");
const os = require("os");
const assert = require("assert");
const HX = require("./harness.js");
const { sandbox, H, elements, store, CAPTURE, audioStats, pending, winListeners } = HX;
const L = sandbox.LERENG;

let nowMs = 0;
const frameMs = [];
function run(seconds, until) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    nowMs += 1000 / 60;
    if (sandbox.__actx) sandbox.__actx.currentTime = nowMs / 1000;
    const t = process.hrtime.bigint();
    H.frame(nowMs);
    frameMs.push(Number(process.hrtime.bigint() - t) / 1e6);
    while (pending.length) pending.shift()();
    if (until && until()) return true;
  }
  return false;
}
const key = (type, code) => (winListeners[type] || []).forEach((fn) => fn({ code, repeat: false, preventDefault() {} }));
const tap = (code) => { key("keydown", code); key("keyup", code); };
const P = () => H.world.player;

// menu: pemain demo meluncur sendiri
const s0 = P().s;
run(4);
assert(P().s - s0 > 25, "demo di belakang menu tidak meluncur: " + (P().s - s0));
assert(HX.draws > 0, "tidak ada yang digambar");
assert(!H.safe, "masuk mode aman tanpa alasan");
assert(H.chunkMeshes.filter((m) => m.visible).length >= 6, "potongan medan tidak tampil");
assert(H.treeM.count > 100, "pohon tidak ditempatkan: " + H.treeM.count);

// geometri dan kamera masuk akal
function sane(where) {
  const cam = H.camera;
  for (const k of ["x", "y", "z"]) assert(Number.isFinite(cam.position[k]), where + ": kamera tidak hingga");
  const cs = -cam.position.z;
  assert(cam.position.y > L.terrainH(H.world.course, cam.position.x, cs) + 0.5, where + ": kamera di bawah salju");
  const p = P();
  const d = Math.hypot(cam.position.x - p.x, cam.position.z + p.s);
  assert(d > 2 && d < 30, where + ": kamera terlalu jauh/dekat dari pemain: " + d.toFixed(1));
  for (const m of H.chunkMeshes) if (m.visible) { const a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 97) assert(Number.isFinite(a[i]), where + ": medan NaN"); }
  for (const m of H.rampMeshes) if (m.visible) { const a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i++) assert(Number.isFinite(a[i]), where + ": landasan NaN"); }
  H.rider.traverse((o) => { for (const k of ["x", "y", "z"]) { assert(Number.isFinite(o.position[k]) && Number.isFinite(o.scale[k]), where + ": bagian pemain NaN"); } });
  const e = H.treeM.instanceMatrix.array; for (let i = 0; i < H.treeM.count * 16; i++) assert(Number.isFinite(e[i]), where + ": matriks pohon NaN");
}
sane("menu");

// mulai Kejar Longsor
elements.play.fire("click");
assert.strictEqual(H.state.mode, "play", "permainan tidak mulai");
assert(H.audio.ready, "audio tidak menyala saat mulai");
assert(elements.hud.classList.contains("on"), "HUD tidak tampil");
assert(elements.missions.innerHTML.includes("mrow"), "misi tidak tampil");
run(1.5);
sane("awal main");
const v1 = P().v;
assert(v1 > 9, "tidak menambah kecepatan menuruni lereng: " + v1);

// keyboard: D belok kanan, A belok kiri
key("keydown", "KeyD"); run(0.5); key("keyup", "KeyD");
assert(P().head > 0.25, "D tidak membelokkan ke kanan: " + P().head);
key("keydown", "KeyA"); run(0.9); key("keyup", "KeyA");
assert(P().head < -0.1, "A tidak membelokkan ke kiri: " + P().head);
run(1.2);

// lompat dengan spasi lalu putar di udara
const safeOn = () => !P().air && P().crashT <= 0;
run(3, safeOn);
key("keydown", "Space");
run(0.05);
assert(P().air, "spasi tidak membuat lompat");
key("keyup", "Space");
key("keydown", "KeyD");
let maxSpin = 0;
run(1.5, () => { maxSpin = Math.max(maxSpin, Math.abs(P().spin)); return !P().air; });
key("keyup", "KeyD");
assert(maxSpin > 1.2, "D di udara tidak memutar badan: " + maxSpin);
run(1.5);

// sentuh: tuas kiri dan tombol lompat
elements.stickZone.fire("pointerdown", { clientX: 200, clientY: 500 });
elements.stickZone.fire("pointermove", { clientX: 150, clientY: 500 });
assert(H.joy.on, "tuas tidak aktif");
H.readInput();
assert(H.input.steer < -0.5, "geser kiri tidak membelok kiri: " + H.input.steer);
elements.stickZone.fire("pointermove", { clientX: 200, clientY: 540 });
H.readInput();
assert(H.input.tuck, "geser ke bawah tidak merunduk");
elements.stickZone.fire("pointerup", {});
assert(!H.joy.on, "tuas tidak lepas");
run(3, safeOn);
elements.btnJump.fire("pointerdown", {});
run(0.05);
assert(P().air, "tombol Lompat tidak membuat lompat");
elements.btnJump.fire("pointerup", {});
run(2);

// jeda
elements.btnPause.fire("click");
assert(H.state.paused && elements.pause.classList.contains("on"), "jeda tidak tampil");
const tp = H.world.time, av = H.world.aval.s; run(2);
assert.strictEqual(H.world.time, tp, "waktu berjalan saat jeda");
assert.strictEqual(H.world.aval.s, av, "longsor bergerak saat jeda");
tap("Escape");
assert(!H.state.paused, "Esc tidak melanjutkan");

// kualitas: putar semua pilihan
for (let i = 0; i < 4; i++) { elements.quality.fire("click"); run(0.3); }
assert(/Otomatis/.test(elements.quality.textContent), "putaran kualitas tidak kembali ke Otomatis: " + elements.quality.textContent);
tap("KeyG"); assert.strictEqual(H.quality, 0, "G tidak memilih Hemat");
run(2);
assert(H.chunkMeshes.filter((m) => m.visible).length >= 6, "medan hilang setelah ganti kualitas");
tap("KeyG"); tap("KeyG"); assert.strictEqual(H.quality, 2, "G tidak memilih Tinggi");
run(1);
// suara & musik
tap("KeyM"); assert(H.audio.muted, "M tidak mematikan suara");
elements.btnSound.fire("click"); assert(!H.audio.muted, "tombol suara tidak menyalakan");

// pilot otomatis sampai tersusul longsor
const evCount = {};
sandbox.__LERENG_TEST__.drive = (w) => L.autoPilot(w, 1);
const ended = run(600, () => H.state.mode === "result");
assert(ended, "Kejar Longsor tidak berakhir dalam 10 menit (jarak " + P().s.toFixed(0) + ")");
assert(elements.result.classList.contains("on"), "layar hasil tidak tampil");
assert(/longsor/i.test(elements.resTitle.textContent), "judul hasil salah: " + elements.resTitle.textContent);
const W1 = H.world;
console.log("Kejar Longsor (pilot otomatis):", W1.player.s.toFixed(0), "m,", W1.time.toFixed(0), "dtk, skor", W1.score, "| trik", W1.stats.tricks, "| kombo maks x" + W1.stats.maxMult, "| jatuh", W1.stats.crashes, "| tercepat", W1.stats.topSpeed.toFixed(0), "km/j | terbaik:", W1.stats.bestTrick);
assert(W1.score > 1000, "skor terlalu kecil: " + W1.score);
assert(W1.stats.tricks > 0, "tidak ada trik tercatat");
assert(store.lerengBest_endless, "rekor tidak tersimpan");
assert(store.lerengTotal, "total poin tidak tersimpan");
for (const k of ["x", "s", "y", "v", "head"]) assert(Number.isFinite(W1.player[k]), "nilai tidak hingga " + k);
assert(H.trail.length > 50, "jejak papan tidak terbentuk");
sane("akhir Kejar Longsor");

// main lagi, lalu ke menu, lalu Sprint 90 detik
elements.again.fire("click");
assert.strictEqual(H.state.mode, "play");
assert(H.world.player.s < 20 && H.world.score === 0, "main lagi tidak mengulang dunia");
run(2);
elements.btnPause.fire("click"); elements.toMenu.fire("click");
assert.strictEqual(H.state.mode, "menu"); run(1);
elements.playSprint.fire("click");
assert.strictEqual(H.world.mode, "sprint", "Sprint tidak mulai");
run(95, () => H.state.mode === "result");
assert.strictEqual(H.state.mode, "result", "Sprint tidak berakhir setelah 90 detik");
assert(/Waktu habis/.test(elements.resTitle.textContent), "judul hasil Sprint salah");
console.log("Sprint 90 dtk (pilot otomatis):", H.world.player.s.toFixed(0), "m, skor", H.world.score, "| misi", H.world.missions.map((m) => (m.done ? "✓ " : "○ ") + m.text).join("; "));
assert(store.lerengBest_sprint, "rekor sprint tidak tersimpan");
delete sandbox.__LERENG_TEST__.drive;

// jaket
elements.resMenu.fire("click");
run(0.5);
assert(elements.suits.children.length === H.SUITS.length, "pilihan jaket tidak tampil");
elements.suits.children[1].fire("click");
assert.strictEqual(H.suit, 1, "jaket tidak berganti");
const total = parseInt(store.lerengTotal, 10) || 0;
const locked = H.SUITS.findIndex((su) => su.need > total);
if (locked >= 0) { elements.suits.children[locked].fire("click"); assert.strictEqual(H.suit, 1, "jaket terkunci bisa dipilih"); }

// mode aman
H.enterSafe(); run(2);
assert(H.safe, "mode aman tidak aktif");
elements.play.fire("click"); run(2);
assert.strictEqual(H.state.mode, "play");

const sorted = frameMs.slice(60).sort((x, y) => x - y);
console.log("waktu CPU per bingkai (node, renderer tiruan): median", sorted[sorted.length >> 1].toFixed(2), "ms | p99", sorted[Math.floor(sorted.length * 0.99)].toFixed(1), "ms | maks", sorted[sorted.length - 1].toFixed(1), "ms");
console.log("osilator dibuat:", audioStats.osc, "| draw call total", HX.draws);

const uniq = new Map();
for (let i = 0; i + 1 < CAPTURE.length; i += 2) {
  const v = CAPTURE[i], f = CAPTURE[i + 1];
  if (v.type !== "vertex" || f.type !== "fragment") { i--; continue; }
  uniq.set(v.code + "\n@@\n" + f.code, { v: v.code, f: f.code });
}
const out = path.join(os.tmpdir(), "lereng-shaders.json");
fs.writeFileSync(out, JSON.stringify([...uniq.values()]));
console.log("program shader unik:", uniq.size, "->", out);
void evCount;
console.log("LULUS");
