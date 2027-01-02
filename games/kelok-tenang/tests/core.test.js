// Uji logika murni (jalan, bioma, medan, langit, mobil) tanpa browser.
//   node games/kelok-tenang/tests/core.test.js
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src", "core.js"), "utf8"), ctx);
const K = ctx.KelokCore;

for (const seed of [1, 2, 3, 4242, 987654321]) {
  const road = new K.Road(seed);
  road.ensure(40000);
  // jalan selalu maju (z naik), belokan dan tanjakan wajar
  let maxK = 0, maxGrade = 0;
  for (let i = 1; i < road.z.length; i++) assert(road.z[i] > road.z[i - 1], "z jalan tidak naik");
  const seen = new Set();
  for (let s = 0; s < 39990; s += 2) {
    const p = road.at(s);
    maxK = Math.max(maxK, Math.abs(p.k));
    maxGrade = Math.max(maxGrade, Math.abs(p.grade));
    assert(p.y > K.SEA_Y + 3, "jalan terlalu rendah, bisa di bawah laut: " + p.y);
    seen.add(road.biomeIndexAt(s));
  }
  assert(1 / maxK > 90, "tikungan terlalu tajam, radius " + (1 / maxK).toFixed(0));
  assert(maxGrade < 0.14, "tanjakan terlalu curam " + (maxGrade * 100).toFixed(1) + "%");
  assert.strictEqual(seen.size, 3, "tidak semua bioma muncul dalam 40 km");

  // medan tidak menutupi jalan: di zona datar selalu di bawah permukaan aspal
  const r = K.mulberry32(seed);
  const info = { w: [0, 0, 0] };
  for (let i = 0; i < 20000; i++) {
    const s = 200 + r() * 39000;
    const p = road.at(s);
    const lat = (r() * 2 - 1) * K.FLAT_ZONE;
    const x = p.x - Math.cos(p.th) * lat, z = p.z + Math.sin(p.th) * lat;
    const h = K.terrainHeight(road, x, z, info);
    assert(Math.abs(info.d - lat) < 0.3, "lateral salah: " + info.d + " vs " + lat);
    assert(h < p.y - 0.1, "medan menembus jalan di s=" + s.toFixed(0) + " lat=" + lat.toFixed(1) + " (" + (h - p.y).toFixed(2) + ")");
    const c = K.terrainColor(road, x, z, h, 0.1, info);
    for (const v of c) assert(v >= 0 && v <= 1.05, "warna medan di luar rentang");
  }
  // medan seperti yang digambar (segitiga grid ubin) juga tidak menembus bahu jalan
  for (const res of [K.TILE_RES, K.TILE_RES_FAR]) {
    const st = K.TILE / res;
    const Hg = (gx, gz) => K.terrainHeight(road, gx * st, gz * st);
    for (let i = 0; i < 6000; i++) {
      const s = 200 + r() * 39000;
      const p = road.at(s);
      const lat = (r() * 2 - 1) * 4.8;
      const x = p.x - Math.cos(p.th) * lat, z = p.z + Math.sin(p.th) * lat;
      const gi = Math.floor(x / st), gj = Math.floor(z / st);
      const fx = x / st - gi, fz = z / st - gj;
      const ha = Hg(gi, gj), hb = Hg(gi + 1, gj), hc = Hg(gi, gj + 1), hd = Hg(gi + 1, gj + 1);
      let h;
      if ((gi + gj) & 1) h = fx + fz <= 1 ? ha + (hb - ha) * fx + (hc - ha) * fz : hd + (hc - hd) * (1 - fx) + (hb - hd) * (1 - fz);
      else h = fz >= fx ? ha + (hc - ha) * fz + (hd - hc) * fx : ha + (hb - ha) * fx + (hd - hb) * fz;
      assert(h < p.y - 0.05, "segitiga medan menembus jalan di s=" + s.toFixed(0) + " lat=" + lat.toFixed(1) + " (" + (h - p.y).toFixed(2) + ")");
    }
  }
  // jalan bisa dipangkas tanpa merusak kueri di depan
  road.trim(20000);
  assert(road.first() <= 20000 && road.last() >= 39990);
  road.ensure(45000);

  // cruise: 20 km tanpa keluar lajur
  const car = K.newCar();
  car.s = 20100; car.cruise = true;
  let maxErr = 0;
  for (let i = 0; i < 60 * 60 * 20 && car.s < 44000; i++) {
    K.stepCar(car, { steer: 0, throttle: 0, brake: 0 }, road, 1 / 60);
    if (i > 300) maxErr = Math.max(maxErr, Math.abs(car.lat - K.LANE));
    assert(!car.offroad, "cruise keluar jalan");
  }
  assert(maxErr < 0.5, "cruise melenceng dari lajur " + maxErr);
  assert(Math.abs(car.v - K.CRUISE_DEFAULT) < 0.2, "cruise tidak menjaga kecepatan");
}

// mobil kembali ke lajur setelah disetir jauh, dan pagar lembut menahan
{
  const road = new K.Road(11); road.ensure(6000);
  const car = K.newCar(); car.v = 20;
  for (let i = 0; i < 60 * 4; i++) K.stepCar(car, { steer: 1, throttle: 1, brake: 0 }, road, 1 / 60);
  assert(car.lat <= 10.5 + 1e-9, "mobil lolos pagar lembut");
  car.cruise = true;
  for (let i = 0; i < 60 * 20; i++) K.stepCar(car, { steer: 0, throttle: 0, brake: 0 }, road, 1 / 60);
  assert(Math.abs(car.lat - K.LANE) < 0.3, "cruise tidak kembali ke lajur: " + car.lat);
  // rem berhenti
  car.cruise = false;
  for (let i = 0; i < 60 * 8; i++) K.stepCar(car, { steer: 0, throttle: 0, brake: 1 }, road, 1 / 60);
  assert.strictEqual(car.v, 0, "rem tidak menghentikan mobil");
}

// langit: semua waktu menghasilkan warna sah, malam benar-benar gelap, siang terang
for (let t = 0; t <= 1; t += 0.005) {
  const S = K.skyAt(t);
  for (const k of ["top", "hor", "sun", "hs", "hg", "cloud"]) for (const v of S[k]) assert(v >= 0 && v <= 1, "warna langit salah di t=" + t);
  assert(S.night >= 0 && S.night <= 1);
}
assert(K.skyAt(0.55).night === 1 && K.skyAt(0.55).label === "Malam");
assert(K.skyAt(0.02).night === 0);
assert.strictEqual(K.skyAt(0.27).label, "Senja");
console.log("OK uji inti");
