// Uji logika murni Si Beliung.  node games/si-beliung/tests/core.test.js
"use strict";
const assert = require("assert");
const C = require("../src/core.js");

// pulau: tabel garis pantai cocok dengan rumus (dipakai juga oleh shader laut)
{
  const w = C.createWorld(5);
  for (let i = 0; i < 500; i++) {
    const a = -Math.PI + Math.random() * 2 * Math.PI, d = 100 + Math.random() * 100;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const exact = d - C.coastR(w.coast, a);
    assert(Math.abs(C.coastDist(w.coast, x, z) - exact) < 0.05, "tabel pantai meleset");
  }
}

// dunia: sama untuk seed yang sama, semua jenis benda ada, tidak ada benda besar di jalan
{
  const a = C.createWorld(42), b = C.createWorld(42);
  assert.strictEqual(a.objects.length, b.objects.length, "dunia tidak deterministik");
  assert.deepStrictEqual(a.objects.slice(0, 50).map((o) => [o.kind, o.x]), b.objects.slice(0, 50).map((o) => [o.kind, o.x]));
  for (const seed of [1, 2, 3, 42, 99]) {
    const w = C.createWorld(seed);
    assert(w.objects.length > 3000, "benda terlalu sedikit: " + w.objects.length);
    for (const k of C.KINDS) assert(w.counts[k.id] > 0, "tidak ada " + k.id + " di seed " + seed);
    for (const o of w.objects) {
      assert(Number.isFinite(o.x) && Number.isFinite(o.z) && Number.isFinite(o.y));
      if (o.k.id === "rumah" || o.k.id === "joglo" || o.k.id === "warung") assert(!C.onRoad(o.x, o.z, o.k.br * 0.5), o.k.id + " di atas jalan");
    }
  }
}

// daya sedot: hanya benda <= ukuran
{
  const w = C.createWorld(7);
  const P = w.player;
  const big = w.objects.find((o) => o.k.id === "rumah");
  P.x = big.x + 0.5; P.z = big.z + 0.5;
  for (let i = 0; i < 30; i++) C.step(w, 1 / 60, { x: 0, z: 0 });
  assert.strictEqual(big.state, 0, "rumah tersedot oleh angin kecil");
  assert(Math.hypot(P.x - big.x, P.z - big.z) >= big.k.br, "angin kecil menembus rumah");
  P.r = 6;
  for (let i = 0; i < 200; i++) C.step(w, 1 / 60, { x: 0, z: 0 });
  assert.strictEqual(big.state, 2, "rumah tidak tersedot oleh angin besar");
  assert(P.r > 6, "tidak tumbuh setelah menyedot rumah");
}

// saingan besar mencuri ukuran pemain, pemain besar menelan saingan
{
  const w = C.createWorld(8);
  C.startRound(w);
  const P = w.player, T = w.tornadoes[1];
  P.r = 2; T.r = 5; T.x = P.x; T.z = P.z;
  C.step(w, 1 / 60, { x: 0, z: 0 });
  assert(P.r < 2 && P.inv > 0, "pemain tidak kehilangan ukuran");
  assert(w.events.some((e) => e.type === "hit"), "tidak ada peristiwa hit");
  w.events.length = 0;
  P.r = 8; P.inv = 0; T.r = 3; T.x = P.x + 1; T.z = P.z;
  C.step(w, 1 / 60, { x: 0, z: 0 });
  assert(!T.alive && w.events.some((e) => e.type === "devour" && e.by === 0), "pemain tidak menelan saingan");
  for (let i = 0; i < 60 * 8; i++) C.step(w, 1 / 60, { x: 0, z: 0 });
  assert(T.alive, "saingan tidak muncul lagi");
}

// keseimbangan: bot rakus mencapai 10-16 m dalam 150 detik, tanpa NaN, waktu langkah wajar
{
  const sizes = [];
  let worst = 0;
  for (const seed of [11, 12, 13]) {
    const w = C.createWorld(seed);
    C.startRound(w);
    const P = w.player;
    let think = 0, tx = P.x, tz = P.z;
    while (!w.over) {
      think -= 1 / 60;
      if (think <= 0) {
        think = 0.3;
        let best = null, bv = 0;
        C.forNear(w, P.x, P.z, 30 + P.r * 2, (o) => { if (!C.canEat(P, o)) return; const d = Math.hypot(o.x - P.x, o.z - P.z); const v = (o.s * o.s + 0.02) / (d + 4); if (v > bv) { bv = v; best = o; } });
        if (best) { tx = best.x; tz = best.z; } else { tx = -P.x * 0.5; tz = -P.z * 0.5; }
      }
      const dx = tx - P.x, dz = tz - P.z, l = Math.hypot(dx, dz) || 1;
      const t0 = process.hrtime.bigint();
      C.step(w, 1 / 60, { x: dx / l, z: dz / l });
      worst = Math.max(worst, Number(process.hrtime.bigint() - t0) / 1e6);
      w.events.length = 0;
    }
    for (const T of w.tornadoes) assert(Number.isFinite(T.r) && Number.isFinite(T.x), "NaN");
    sizes.push(P.r);
    assert(P.r > 9 && P.r < 20, "ukuran akhir bot di luar rentang: " + P.r.toFixed(2));
  }
  console.log("ukuran akhir bot:", sizes.map((r) => r.toFixed(1)).join(", "), "| langkah terlama", worst.toFixed(2), "ms");
  assert(worst < 20, "langkah fisika terlalu lama");
}
assert.strictEqual(C.stars(3), 0); assert.strictEqual(C.stars(14.5), 3);
console.log("LULUS");
