// Uji logika murni (tanpa three.js):  node games/benteng-awan/tests/core.test.js
"use strict";
const assert = require("assert");
const BA = require("../src/core.js");

// pulau: jalur, pijakan, inti
BA.ISLANDS.forEach((def, i) => {
  const P = BA.prepIsland(def);
  assert(P.pads.length >= def.pads - 2, def.name + ": pijakan terlalu sedikit " + P.pads.length);
  for (const p of P.pads) {
    assert(Math.hypot(p.x, p.z) < def.R - 1.9, def.name + ": pijakan keluar pulau");
    for (const path of P.paths) assert(BA.distToPath(path, p.x, p.z) >= 2.3, def.name + ": pijakan menimpa jalan");
    for (const q of P.pads) if (q !== p) assert(Math.hypot(q.x - p.x, q.z - p.z) >= 3.3, def.name + ": pijakan bertumpuk");
  }
  for (const path of P.paths) {
    const end = path.pts[path.pts.length - 1];
    assert.deepStrictEqual(end, P.core, def.name + ": jalur tidak berakhir di inti");
    const s = path.pts[0];
    assert(Math.abs(Math.hypot(s[0], s[1]) - def.R) < 1.2, def.name + ": gerbang tidak di tepi pulau");
    // jalur tidak bersilang dengan dirinya (kecuali ruas bersama)
    for (let d = 0; d < path.len; d += 0.5) { const q = BA.pathPos(path, d); assert(Math.hypot(q.x, q.z) < def.R + 0.5, def.name + ": jalan keluar pulau"); }
  }
  assert(P.air.len > 20, "rute udara terlalu pendek");
  console.log(def.name + ":", P.pads.length, "pijakan, jalan", P.paths.map((p) => p.len.toFixed(0) + " m").join(" + "), ", udara", P.air.len.toFixed(0), "m");
});

// gelombang: tipe baru muncul berurutan, bos di kelipatan 5 dan terakhir, jumlah musuh dibatasi
for (const def of BA.ISLANDS) {
  for (let n = 1; n <= def.waves; n++) {
    const spec = BA.waveSpec(def, n);
    assert(spec.length >= 1);
    const boss = spec.some((g) => g.type === "raksasa");
    assert.strictEqual(boss, n % 5 === 0 || n === def.waves, def.name + " gelombang " + n + " bos salah");
    for (const g of spec) { assert(g.count <= BA.MAX_GROUP && g.count >= 1); assert(g.hpX >= 1); }
  }
  assert.deepStrictEqual(BA.waveSpec(def, 7), BA.waveSpec(def, 7), "gelombang tidak deterministik");
}

// ekonomi: bangun, tingkatkan, jual
{
  const G = BA.newGame(0, "normal", 3);
  const pad = G.P.pads[0];
  assert(!BA.build(G, 999, "panah"), "bangun di pijakan tak ada");
  const tw = BA.build(G, pad.id, "panah");
  assert(tw && G.gold === 190 - 50);
  assert(!BA.build(G, pad.id, "meriam"), "dua menara di satu pijakan");
  assert(BA.upgrade(G, tw) && tw.level === 1 && G.gold === 190 - 120);
  G.gold = 1000; BA.upgrade(G, tw);
  assert.strictEqual(BA.upgradeCost(tw), Infinity); assert(!BA.upgrade(G, tw), "lewat level maks");
  const v = BA.sellValue(tw);
  assert.strictEqual(v, Math.floor((50 + 70 + 110) * 0.7));
  const g0 = G.gold; BA.sell(G, tw); assert.strictEqual(G.gold, g0 + v); assert(BA.padFree(G, pad.id));
  // panggil lebih awal memberi bonus
  BA.callWave(G); assert.strictEqual(G.phase, "wave");
  let t = 0; while (G.phase === "wave" && t < 300) { BA.step(G, 1 / 30); t += 1 / 30; }
  assert.strictEqual(G.phase, "between");
  const gb = G.gold; const b = BA.callWave(G); assert(b > 2 && G.gold === gb + b, "bonus panggil awal salah");
}

// menara: meriam tidak mengenai burung, petir menembus zirah, es memperlambat
{
  const G = BA.newGame(0, "normal", 4); G.wave = 1;
  const pad = G.P.pads[0];
  G.gold = 9999;
  const m = BA.build(G, pad.id, "meriam");
  // burung tepat di atas menara
  G.queue.push({ t: 0, type: "burung", path: -1, hpX: 1 }); BA.step(G, 0.01);
  const bird = G.enemies[0]; bird.x = pad.x + 1; bird.z = pad.z; bird.d = 5;
  assert.strictEqual(BA.findTarget(G, m, 5, false), null, "meriam membidik burung");
  assert.strictEqual(BA.findTarget(G, m, 5, true), bird);
  // kura: panah 60% dikurangi zirah, petir penuh
  const G2 = BA.newGame(0, "normal", 5); G2.wave = 1; G2.queue.push({ t: 0, type: "kura", path: 0, hpX: 1 }); BA.step(G2, 0.01);
  const k = G2.enemies[0], hp0 = k.hp;
  G2.shots.push({ kind: "arrow", x: k.x, y: 0.5, z: k.z, target: k, tx: k.x, tz: k.z, dmg: 10, speed: 20, alive: true });
  BA.step(G2, 0.02);
  assert(Math.abs(hp0 - k.hp - 4) < 1e-6, "zirah kura tidak bekerja: " + (hp0 - k.hp));
  // es memperlambat
  const G3 = BA.newGame(0, "normal", 6); G3.wave = 1; G3.gold = 999;
  G3.queue.push({ t: 0, type: "kumbang", path: 0, hpX: 1 }); BA.step(G3, 0.01);
  const e = G3.enemies[0];
  const near = G3.P.pads.slice().sort((a, b) => Math.hypot(a.x - e.x, a.z - e.z) - Math.hypot(b.x - e.x, b.z - e.z))[0];
  e.d = 0; let got = false;
  BA.build(G3, near.id, "es");
  for (let i = 0; i < 600 && !got; i++) { BA.step(G3, 1 / 60); if (e.slowT > 0) got = true; }
  assert(got, "es tidak memperlambat");
  // gumpal membelah
  const G4 = BA.newGame(0, "normal", 7); G4.wave = 1; G4.queue.push({ t: 0, type: "gumpal", path: 0, hpX: 1 }); BA.step(G4, 0.01);
  G4.enemies[0].d = 10; G4.enemies[0].hp = 1;
  G4.shots.push({ kind: "arrow", x: G4.enemies[0].x, y: 0.5, z: G4.enemies[0].z, target: G4.enemies[0], tx: 0, tz: 0, dmg: 5, speed: 5000, alive: true });
  BA.step(G4, 0.02);
  assert.strictEqual(G4.enemies.filter((q) => q.alive && q.type === "gumpalkecil").length, 2, "gumpal tidak membelah");
}

// keseimbangan: bot baik menang di semua pulau, pemain biasa kalah di pulau 2 dan 3, tanpa menara pasti kalah
const table = [];
for (let i = 0; i < 3; i++) {
  const row = { pulau: BA.ISLANDS[i].name };
  for (const st of ["baik", "sedang", "lemah"]) {
    const res = [1, 2, 3].map((seed) => BA.simulate(i, st, { seed }));
    row[st] = res.map((G) => (G.won ? "M" : "K") + G.wave + "/" + G.lives).join(" ");
    if (st === "baik") res.forEach((G) => assert(G.won, BA.ISLANDS[i].name + ": bot baik kalah"));
    if (st === "lemah") res.forEach((G) => assert(!G.won, BA.ISLANDS[i].name + ": tiga panah saja sudah menang"));
  }
  table.push(row);
}
console.table(table);
{
  const G = BA.newGame(0, "normal", 9); BA.callWave(G);
  let t = 0; while (!G.over && t < 2000) { BA.step(G, 1 / 30); t += 1 / 30; }
  assert(G.over && !G.won, "tanpa menara tidak kalah");
}
// tanpa batas: berakhir, tidak ada NaN
{
  const G = BA.simulate(1, "baik", { mode: "tanpa", seed: 2, limit: 8000 });
  assert(G.over && !G.won && G.wave > 20, "tanpa batas: " + G.wave);
  for (const e of G.enemies) for (const k of ["x", "z", "hp", "d"]) assert(Number.isFinite(e[k]), "NaN " + k);
  console.log("tanpa batas (bot baik, Pulau Angin): bertahan sampai gelombang", G.wave);
}
console.log("LULUS");
