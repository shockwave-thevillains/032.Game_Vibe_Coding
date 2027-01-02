/* Si Beliung: logika murni (tanpa three.js, tanpa DOM). Bisa diuji di node.
 * Dunia: pulau desa pesisir. Puting beliung menyedot benda yang lebih kecil darinya dan tumbuh.
 * Satuan meter dan detik. Sumbu x ke timur, z ke selatan, y ke atas. */
(function (root) {
  "use strict";

  const hyp = (a, b) => Math.sqrt(a * a + b * b);
  const ROUND_TIME = 150;
  const EAT = 1.0;          // benda bisa disedot bila s <= r * EAT
  const GROW = 0.11;        // r^2 bertambah GROW * s^2 tiap benda
  const GROW_TORNADO = 0.55;
  const START_R = 0.38;
  const WATER_Y = -0.32;

  // id, nama, s (jari-jari tapak), h (tinggi), poin, br (jari-jari penghalang, 0 = tidak menghalangi)
  const KINDS = [
    ["daun", "Daun kering", 0.22, 0.15, 1, 0],
    ["ember", "Ember", 0.28, 0.35, 1, 0],
    ["ayam", "Ayam", 0.3, 0.45, 2, 0],
    ["bebek", "Bebek", 0.32, 0.4, 2, 0],
    ["pot", "Pot bunga", 0.36, 0.6, 2, 0],
    ["kursi", "Kursi plastik", 0.42, 0.8, 2, 0],
    ["orangan", "Orang-orangan sawah", 0.5, 1.7, 3, 0],
    ["kambing", "Kambing", 0.6, 0.9, 4, 0],
    ["sepeda", "Sepeda", 0.78, 1.0, 5, 0],
    ["motor", "Motor", 0.98, 1.1, 7, 0],
    ["gerobak", "Gerobak bakso", 1.1, 1.7, 8, 0.7],
    ["sapi", "Sapi", 1.25, 1.5, 9, 0.75],
    ["pisang", "Pohon pisang", 1.4, 3.2, 10, 0.3],
    ["mobil", "Mobil", 2.05, 1.5, 16, 1.5],
    ["kelapa", "Pohon kelapa", 2.3, 8, 18, 0.4],
    ["pondok", "Pondok bambu", 2.6, 3, 20, 2.0],
    ["angkot", "Angkot", 2.8, 2.2, 24, 2.0],
    ["warung", "Warung", 3.0, 3.2, 26, 2.3],
    ["perahu", "Perahu nelayan", 3.4, 2.4, 30, 1.8],
    ["truk", "Truk", 3.7, 3.2, 34, 2.6],
    ["lumbung", "Lumbung padi", 4.0, 5.5, 40, 2.6],
    ["rumah", "Rumah", 4.8, 5, 50, 4.0],
    ["menara", "Menara air", 5.4, 12, 60, 3.2],
    ["beringin", "Pohon beringin", 6.2, 11, 70, 1.6],
    ["joglo", "Rumah joglo", 7.2, 7, 90, 6.0],
    ["mercusuar", "Mercusuar", 8.0, 24, 120, 3.4],
    ["pasar", "Pasar", 9.5, 8, 150, 8.5],
    ["feri", "Kapal feri", 12, 9, 220, 9.5]
  ].map((a, i) => ({ id: a[0], name: a[1], s: a[2], h: a[3], pts: a[4], br: a[5], index: i }));
  const KIND = {};
  for (const k of KINDS) KIND[k.id] = k;

  const NAMES = ["Kamu", "Si Lesus", "Puyuh", "Bayu"];

  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- pulau ----------
  const ISLAND_R = 165;
  const CT = 2048;
  function makeCoast(rand) {
    const c = {
      R: ISLAND_R,
      a: [9 + rand() * 3, 5 + rand() * 3, 3 + rand() * 2],
      p: [rand() * 6.283, rand() * 6.283, rand() * 6.283],
      t: new Float32Array(CT + 1)
    };
    for (let i = 0; i <= CT; i++) c.t[i] = coastR(c, -Math.PI + i / CT * 2 * Math.PI);
    return c;
  }
  function coastR(c, theta) {
    return c.R + c.a[0] * Math.sin(3 * theta + c.p[0]) + c.a[1] * Math.sin(5 * theta + c.p[1]) + c.a[2] * Math.sin(8 * theta + c.p[2]);
  }
  // jarak bertanda ke garis pantai: negatif = di darat
  function coastDist(c, x, z) {
    const f = (Math.atan2(z, x) + Math.PI) / (2 * Math.PI) * CT;
    const i = f | 0, u = f - i, t = c.t;
    return Math.sqrt(x * x + z * z) - (t[i] + (t[i + 1 < CT ? i + 1 : CT] - t[i]) * u);
  }
  function heightFromDD(dd) {
    if (dd < -12) return 0;
    if (dd < 0) return -0.25 * (dd + 12) / 12;
    return Math.max(-4, -0.25 - dd * 0.07);
  }
  function groundHeight(w, x, z) { return heightFromDD(coastDist(w.coast, x, z)); }

  // ---------- jalan ----------
  const ROAD_W = 7;
  const RING_R = 95;
  function roadDist(x, z) {
    // jalan lurus x=0, z=0 (di dalam lingkar), x=±50, z=±50 (di dalam lingkar), dan jalan lingkar r=95
    const d = hyp(x, z);
    let best = Math.abs(d - RING_R);
    if (d < RING_R + 2) {
      best = Math.min(best, Math.abs(x), Math.abs(z));
      if (Math.abs(z) < 88) best = Math.min(best, Math.abs(Math.abs(x) - 50));
      if (Math.abs(x) < 88) best = Math.min(best, Math.abs(Math.abs(z) - 50));
    }
    return best;
  }
  function onRoad(x, z, margin) { return roadDist(x, z) < ROAD_W / 2 + (margin || 0); }
  function inSawah(x, z) {
    const d = hyp(x, z);
    return x > 8 && z < -8 && d < RING_R - 6;
  }
  function inPlaza(x, z) { return hyp(x, z) < 18; }

  // ---------- grid ----------
  const CELL = 8, GOFF = 32, GW = 64;
  function cellKey(x, z) {
    const ix = Math.max(0, Math.min(GW - 1, Math.floor(x / CELL) + GOFF));
    const iz = Math.max(0, Math.min(GW - 1, Math.floor(z / CELL) + GOFF));
    return iz * GW + ix;
  }
  function forNear(w, x, z, rad, fn) {
    const x0 = Math.max(0, Math.floor((x - rad) / CELL) + GOFF), x1 = Math.min(GW - 1, Math.floor((x + rad) / CELL) + GOFF);
    const z0 = Math.max(0, Math.floor((z - rad) / CELL) + GOFF), z1 = Math.min(GW - 1, Math.floor((z + rad) / CELL) + GOFF);
    for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
      const cell = w.grid[iz * GW + ix];
      for (let i = 0; i < cell.length; i++) {
        const o = w.objects[cell[i]];
        if (o.state === 0) fn(o);
      }
    }
  }

  // ---------- pembuatan dunia ----------
  function createWorld(seed) {
    const rand = mulberry(seed || 1);
    const w = {
      seed: seed || 1, rand, coast: makeCoast(rand), objects: [], grid: [], blockers: [], lifting: [],
      tornadoes: [], events: [], time: 0, left: ROUND_TIME, mode: "demo", over: false,
      yards: [], counts: {}
    };
    for (let i = 0; i < GW * GW; i++) w.grid.push([]);
    const occ = []; // lingkaran terpakai untuk benda besar, sama dengan grid tapi jarak
    for (let i = 0; i < GW * GW; i++) occ.push([]);

    function free(x, z, r) {
      const rad = r + 12;
      const x0 = Math.max(0, Math.floor((x - rad) / CELL) + GOFF), x1 = Math.min(GW - 1, Math.floor((x + rad) / CELL) + GOFF);
      const z0 = Math.max(0, Math.floor((z - rad) / CELL) + GOFF), z1 = Math.min(GW - 1, Math.floor((z + rad) / CELL) + GOFF);
      for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
        for (const o of occ[iz * GW + ix]) if (hyp(o[0] - x, o[1] - z) < o[2] + r) return false;
      }
      return true;
    }
    function add(kindId, x, z, rot, opts) {
      const k = KIND[kindId];
      opts = opts || {};
      const r = k.s * (opts.pad == null ? 0.85 : opts.pad);
      if (!opts.force) {
        if (!free(x, z, r)) return null;
        const dd = coastDist(w.coast, x, z);
        if (!opts.water && dd > (opts.beach ? -1.5 : -10)) return null;
        if (!opts.road && k.s > 0.5 && onRoad(x, z, r * 0.7)) return null;
        if (!opts.road && onRoad(x, z, 0)) return null;
      }
      const o = {
        i: w.objects.length, kind: k.index, k, x, z, y: 0, rot: rot == null ? rand() * 6.283 : rot,
        s: k.s, state: 0, by: -1, t: 0, tint: Math.floor(rand() * 4),
        lx: x, ly: 0, lz: z, ls: 1, lrx: 0, lrz: 0, ang: 0, rad: 0, dur: 1, rise: 0
      };
      o.y = Math.max(WATER_Y + 0.02, groundHeight(w, x, z));
      if (opts.water) o.y = WATER_Y - 0.05;
      o.ly = o.y;
      w.objects.push(o);
      w.grid[cellKey(x, z)].push(o.i);
      occ[cellKey(x, z)].push([x, z, r]);
      if (k.br > 0) w.blockers.push(o);
      w.counts[kindId] = (w.counts[kindId] || 0) + 1;
      return o;
    }
    w._add = add;
    const rr = (a, b) => a + rand() * (b - a);
    const pick = (arr) => arr[Math.floor(rand() * arr.length)];
    function scatter(kindId, n, cx, cz, rad, opts) {
      let placed = 0;
      for (let t = 0; t < n * 8 && placed < n; t++) {
        const a = rand() * 6.283, d = Math.sqrt(rand()) * rad;
        if (add(kindId, cx + Math.cos(a) * d, cz + Math.sin(a) * d, null, opts)) placed++;
      }
      return placed;
    }

    // 1. pasar di tengah + warung melingkar
    add("pasar", 0, 0, 0, { force: true });
    for (let i = 0; i < 10; i++) {
      const a = (i + 0.5) / 10 * 6.283;
      add("warung", Math.cos(a) * 24, Math.sin(a) * 24, -a + Math.PI / 2, {});
    }
    scatter("gerobak", 8, 0, 0, 32, {});
    scatter("kursi", 40, 0, 0, 32, {});
    scatter("ember", 14, 0, 0, 30, {});
    scatter("motor", 14, 0, 0, 34, {});

    // 1b. penanda: menara air dan beringin
    for (const [x, z] of [[62, -104], [-106, 30], [30, 106]]) for (let t = 0; t < 12; t++) if (add("menara", x + rr(-6, 6), z + rr(-6, 6))) break;
    const trees = [[-62, -62], [62, 62], [-62, 62], [-18, 64], [64, -18], [-64, -14], [16, -64], [-112, -60], [112, 40]];
    for (const [x, z] of trees) for (let t = 0; t < 12; t++) if (add("beringin", x + rr(-9, 9), z + rr(-9, 9))) break;

    // 2. kendaraan di jalan
    const roadSpots = [];
    for (let t = 0; t < 3000; t++) {
      const x = rr(-100, 100), z = rr(-100, 100);
      const d = roadDist(x, z);
      if (d > 1.2 && d < 2.4 && !inPlaza(x, z)) roadSpots.push([x, z]);
    }
    function roadRot(x, z) {
      const d = hyp(x, z);
      if (Math.abs(d - RING_R) < 5) return Math.atan2(z, x) + Math.PI / 2;
      const ax = Math.min(Math.abs(x), Math.abs(Math.abs(x) - 50));
      const az = Math.min(Math.abs(z), Math.abs(Math.abs(z) - 50));
      return ax < az ? Math.PI / 2 : 0; // sejajar jalan
    }
    const vehicles = [["mobil", 46], ["angkot", 16], ["truk", 10], ["motor", 40], ["sepeda", 24], ["gerobak", 10]];
    for (const [id, n] of vehicles) {
      let placed = 0;
      for (let t = 0; t < n * 12 && placed < n && roadSpots.length; t++) {
        const p = pick(roadSpots);
        const rot = roadRot(p[0], p[1]) + (rand() < 0.5 ? 0 : Math.PI);
        if (add(id, p[0], p[1], rot, { road: true, pad: 0.75 })) placed++;
      }
    }

    // 3. rumah di tepi jalan (di luar sawah), dengan pekarangan
    let joglo = 0;
    for (let t = 0; t < 3400; t++) {
      const x = rr(-150, 150), z = rr(-150, 150);
      const big = joglo < 5;
      const d = roadDist(x, z);
      if (d < (big ? 11 : 8) || d > (big ? 15 : 13)) continue;
      if (inSawah(x, z) || inPlaza(x, z) || hyp(x, z) < 34) continue;
      const id = big ? "joglo" : "rumah";
      // menghadap jalan: cari arah gradien jarak jalan
      const e = 0.5;
      const gx = roadDist(x + e, z) - roadDist(x - e, z), gz = roadDist(x, z + e) - roadDist(x, z - e);
      const rot = Math.atan2(-gz, -gx);
      const o = add(id, x, z, -rot, { pad: 0.95 });
      if (o) { w.yards.push([x, z, o.s, rot]); if (big) joglo++; }
    }
    // isi pekarangan
    for (const [x, z, s, rot] of w.yards) {
      const yx = x - Math.cos(rot) * 0, yz = z;
      scatter("ayam", 2 + Math.floor(rand() * 4), yx, yz, s + 6, {});
      scatter("pot", 1 + Math.floor(rand() * 3), yx, yz, s + 4, {});
      scatter("ember", Math.floor(rand() * 2), yx, yz, s + 5, {});
      scatter("kursi", Math.floor(rand() * 2), yx, yz, s + 5, {});
      if (rand() < 0.55) scatter("motor", 1, yx, yz, s + 5, {});
      if (rand() < 0.45) scatter("sepeda", 1, yx, yz, s + 6, {});
      if (rand() < 0.6) scatter("pisang", 1 + Math.floor(rand() * 2), yx, yz, s + 8, {});
      if (rand() < 0.25) scatter("mobil", 1, yx, yz, s + 7, {});
      if (rand() < 0.35) scatter("kambing", 1 + Math.floor(rand() * 2), yx, yz, s + 9, {});
      scatter("daun", 3 + Math.floor(rand() * 4), yx, yz, s + 9, {});
    }

    // 4. sawah: lumbung di tepi, lalu pondok, bebek, orang-orangan
    for (let i = 0; i < 6; i++) for (let t = 0; t < 10; t++) if (add("lumbung", 22 + i * 11 + rr(-3, 3), -15 - (i % 2) * 3 + rr(-2, 2), 0, {})) break;
    for (let t = 0; t < 2600; t++) {
      const x = rr(8, 95), z = rr(-95, -8);
      if (!inSawah(x, z)) continue;
      const r = rand();
      if (r < 0.03) add("pondok", x, z);
      else if (r < 0.1) add("orangan", x, z);
      else if (r < 0.5) add("bebek", x, z);
      else if (r < 0.58) add("kambing", x, z);
      else if (r < 0.62) add("sapi", x, z);
    }

    // 6. kebun di luar jalan lingkar: kelapa, pisang, sapi, kambing, pondok
    for (let t = 0; t < 5000; t++) {
      const a = rand() * 6.283, d = rr(RING_R + 6, ISLAND_R + 10);
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const dd = coastDist(w.coast, x, z);
      if (dd > -4) continue;
      const r = rand();
      if (dd > -16) {
        // pantai
        if (r < 0.28) add("kelapa", x, z, null, { beach: true });
        else if (r < 0.31) add("perahu", x, z, a + rr(-0.3, 0.3), { beach: true });
        else if (r < 0.34) add("pondok", x, z, null, { beach: true });
        else if (r < 0.5) add("kursi", x, z, null, { beach: true });
        else if (r < 0.58) add("ember", x, z, null, { beach: true });
        else if (r < 0.7) add("daun", x, z, null, { beach: true });
      } else {
        if (r < 0.16) add("kelapa", x, z);
        else if (r < 0.3) add("pisang", x, z);
        else if (r < 0.36) add("sapi", x, z);
        else if (r < 0.45) add("kambing", x, z);
        else if (r < 0.47) add("pondok", x, z);
        else if (r < 0.5) add("rumah", x, z);
        else if (r < 0.62) add("ayam", x, z);
        else if (r < 0.8) add("daun", x, z);
      }
    }
    // perahu di air dangkal
    for (let t = 0; t < 400; t++) {
      const a = rand() * 6.283;
      const c = coastR(w.coast, a) + rr(3, 10);
      if (add("perahu", Math.cos(a) * c, Math.sin(a) * c, a + Math.PI / 2 + rr(-0.4, 0.4), { water: true }) && w.counts.perahu > 24) break;
    }

    // 7. mercusuar di ujung selatan, feri di dermaga barat
    {
      const a = Math.PI / 2;
      const c = coastR(w.coast, a) - 9;
      w.light = add("mercusuar", Math.cos(a) * c, Math.sin(a) * c, 0, { force: true });
      const b = Math.PI;
      const cb = coastR(w.coast, b) + 14;
      w.ferry = add("feri", Math.cos(b) * cb, Math.sin(b) * cb, Math.PI / 2, { force: true, water: true });
      w.pier = { x: Math.cos(b) * (cb - 14), z: 0, len: 18 };
    }

    // 8. daun kering & ayam di mana-mana (makanan awal)
    for (let t = 0; t < 4000 && (w.counts.daun || 0) < 520; t++) {
      const x = rr(-160, 160), z = rr(-160, 160);
      if (coastDist(w.coast, x, z) > -3) continue;
      add("daun", x, z, null, { road: rand() < 0.3 });
    }
    for (let t = 0; t < 3000 && (w.counts.ayam || 0) < 240; t++) {
      const x = rr(-150, 150), z = rr(-150, 150);
      if (coastDist(w.coast, x, z) > -12 || inSawah(x, z)) continue;
      add("ayam", x, z);
    }
    for (let t = 0; t < 3000 && (w.counts.ember || 0) < 120; t++) add("ember", rr(-150, 150), rr(-150, 150));
    for (let t = 0; t < 3000 && (w.counts.kambing || 0) < 90; t++) add("kambing", rr(-150, 150), rr(-150, 150));
    for (let t = 0; t < 3000 && (w.counts.motor || 0) < 120; t++) add("motor", rr(-140, 140), rr(-140, 140));

    // 9. puting beliung: pemain + tiga saingan
    const starts = [[-38, 44], [58, 40], [-52, -50], [40, -20]];
    for (let i = 0; i < 4; i++) {
      w.tornadoes.push({
        id: i, name: NAMES[i], player: i === 0, x: starts[i][0], z: starts[i][1], vx: 0, vz: 0,
        r: START_R * (i === 0 ? 1 : 0.9 + rand() * 0.2), alive: true, respawn: 0, inv: 0, eaten: 0, pts: 0,
        biggest: -1, ai: { tx: 0, tz: 0, think: rand() * 0.4, skill: [1, 0.86, 0.8, 0.74][i], wander: rand() * 6.283, mode: "eat" },
        combo: 0, comboT: 0, spin: rand() * 10, lean: [0, 0], hitFlash: 0
      });
    }
    w.player = w.tornadoes[0];
    return w;
  }

  // ---------- aturan ----------
  function speedFor(r) { return 4.6 * Math.pow(1 + r, 0.55); }
  function heightFor(r) { return r * 3.8 + 2.5; }
  function canEat(T, o) { return o.s <= T.r * EAT; }
  function captureDist(T, o) { return T.r * 0.85 + o.s * 0.55 + 0.3; }

  // tingkat: benda berikutnya yang bisa disedot
  function nextKind(r) {
    for (const k of KINDS) if (k.s > r * EAT) return k;
    return null;
  }
  function lastKind(r) {
    let last = null;
    for (const k of KINDS) if (k.s <= r * EAT) last = k;
    return last;
  }

  function aiThink(w, T) {
    const A = T.ai;
    // ancaman dan mangsa: puting beliung lain
    let threat = null, prey = null, tD = 1e9, pD = 1e9;
    for (const U of w.tornadoes) {
      if (U === T || !U.alive) continue;
      const d = hyp(U.x - T.x, U.z - T.z);
      if (U.r > T.r * 1.2 && d < U.r * 2.5 + 10 && d < tD) { threat = U; tD = d; }
      if (T.r > U.r * 1.25 && d < 26 + T.r && d < pD && !(U.player && U.inv > 0)) { prey = U; pD = d; }
    }
    if (threat) {
      A.mode = "flee";
      const dx = T.x - threat.x, dz = T.z - threat.z, l = hyp(dx, dz) || 1;
      A.tx = T.x + dx / l * 30; A.tz = T.z + dz / l * 30;
      // jangan kabur ke laut: tarik sedikit ke tengah
      A.tx -= T.x * 0.15; A.tz -= T.z * 0.15;
      return;
    }
    if (prey && w.rand() < 0.7) { A.mode = "hunt"; A.tx = prey.x; A.tz = prey.z; return; }
    A.mode = "eat";
    let best = null, bestV = 0;
    const rad = 30 + T.r * 2;
    forNear(w, T.x, T.z, rad, (o) => {
      if (!canEat(T, o)) return;
      const d = hyp(o.x - T.x, o.z - T.z);
      const v = (o.s * o.s + 0.02) / (d + 4);
      if (v > bestV) { bestV = v; best = o; }
    });
    if (best && w.rand() < 0.92) {
      A.tx = best.x; A.tz = best.z;
    } else {
      A.wander += (w.rand() - 0.5) * 1.6;
      A.tx = T.x + Math.cos(A.wander) * 40 - T.x * 0.2;
      A.tz = T.z + Math.sin(A.wander) * 40 - T.z * 0.2;
    }
  }

  function moveTornado(w, T, dirx, dirz, dt) {
    const l = hyp(dirx, dirz);
    if (l > 1) { dirx /= l; dirz /= l; }
    const spd = speedFor(T.r) * (T.player ? 1 : T.ai.skill);
    const k = Math.min(1, dt * 4.5);
    T.vx += (dirx * spd - T.vx) * k;
    T.vz += (dirz * spd - T.vz) * k;
    T.x += T.vx * dt; T.z += T.vz * dt;
    T.lean[0] += (T.vx / (spd + 1) - T.lean[0]) * Math.min(1, dt * 3);
    T.lean[1] += (T.vz / (spd + 1) - T.lean[1]) * Math.min(1, dt * 3);
    // batas: laut dangkal
    const dd = coastDist(w.coast, T.x, T.z);
    const lim = 22;
    if (dd > lim) {
      const d = hyp(T.x, T.z) || 1;
      const push = dd - lim;
      T.x -= T.x / d * push; T.z -= T.z / d * push;
    }
    // benda besar menghalangi
    const core = T.r * 0.35 + 0.15;
    for (let i = 0; i < w.blockers.length; i++) {
      const o = w.blockers[i];
      if (o.state !== 0 || canEat(T, o)) continue;
      const dx = T.x - o.x, dz = T.z - o.z;
      const min = o.k.br + core;
      if (Math.abs(dx) > min || Math.abs(dz) > min) continue;
      const d = hyp(dx, dz);
      if (d < min) {
        const n = d > 1e-4 ? d : 1;
        const nx = d > 1e-4 ? dx / n : 1, nz = d > 1e-4 ? dz / n : 0;
        T.x = o.x + nx * min; T.z = o.z + nz * min;
        const vn = T.vx * nx + T.vz * nz;
        if (vn < 0) { T.vx -= vn * nx; T.vz -= vn * nz; }
      }
    }
  }

  function capture(w, T) {
    const rad = T.r * 0.85 + 0.3 + Math.min(T.r, 12) * 0.55 + 0.5;
    forNear(w, T.x, T.z, rad, (o) => {
      if (!canEat(T, o)) return;
      const d = hyp(o.x - T.x, o.z - T.z);
      if (d < captureDist(T, o)) {
        o.state = 1; o.by = T.id; o.t = 0;
        o.ang = Math.atan2(o.z - T.z, o.x - T.x); o.rad = Math.max(0.2, d);
        const rel = o.s / Math.max(0.2, T.r);
        o.dur = 0.55 + rel * 0.9 + w.rand() * 0.25;
        o.rise = 0.45 + w.rand() * 0.35;
        w.lifting.push(o);
        w.events.push({ type: "lift", by: T.id, o });
      }
    });
  }

  // benda kecil lebih berarti saat masih kecil, supaya awal permainan tidak lambat
  function gain(r, s) { return GROW * s * s * (1 + 2.2 * Math.exp(-r * 0.9)) / (1 + 0.025 * r); }

  function absorb(w, T, o) {
    const before = T.r;
    T.r = Math.sqrt(T.r * T.r + gain(T.r, o.s));
    T.eaten++;
    T.pts += o.k.pts;
    if (T.biggest < o.kind) T.biggest = o.kind;
    if (T.comboT > 0) T.combo++; else T.combo = 1;
    T.comboT = 1.4;
    const nb = lastKind(before), na = lastKind(T.r);
    w.events.push({ type: "eat", by: T.id, o, combo: T.combo });
    if (na && (!nb || na.index > nb.index)) w.events.push({ type: "unlock", by: T.id, kind: na });
  }

  function stepLifting(w, dt) {
    let j = 0;
    for (let i = 0; i < w.lifting.length; i++) {
      const o = w.lifting[i];
      const T = w.tornadoes[o.by];
      o.t += dt / o.dur;
      if (o.t >= 1 || !T) {
        o.state = 2; o.ls = 0;
        if (T && T.alive) absorb(w, T, o);
        continue;
      }
      const t = o.t;
      const e = t * t * (3 - 2 * t);
      o.ang += dt * (3.2 + 6 * t) / Math.max(0.6, Math.sqrt(T.r));
      const target = T.r * (0.35 + 0.5 * t);
      const rad = o.rad + (target - o.rad) * Math.min(1, e * 1.6);
      o.lx = T.x + Math.cos(o.ang) * rad;
      o.lz = T.z + Math.sin(o.ang) * rad;
      o.ly = o.y + Math.pow(t, 1.35) * heightFor(T.r) * o.rise;
      o.ls = 1 - Math.max(0, (t - 0.6) / 0.4) ** 1.5;
      o.lrx = t * 7; o.lrz = t * 5;
      w.lifting[j++] = o;
    }
    w.lifting.length = j;
  }

  function tornadoContacts(w) {
    const Ts = w.tornadoes;
    for (let i = 0; i < Ts.length; i++) for (let j = 0; j < Ts.length; j++) {
      const A = Ts[i], B = Ts[j];
      if (i === j || !A.alive || !B.alive) continue;
      if (A.r <= B.r * 1.2) continue;
      const d = hyp(A.x - B.x, A.z - B.z);
      if (d > A.r * 0.8 + B.r * 0.3) continue;
      if (B.player) {
        if (B.inv > 0) continue;
        const lost = B.r * B.r * 0.3;
        B.r = Math.max(START_R, Math.sqrt(B.r * B.r - lost));
        A.r = Math.sqrt(A.r * A.r + lost * 0.5);
        const nx = (B.x - A.x) / (d || 1), nz = (B.z - A.z) / (d || 1);
        B.vx = nx * 22; B.vz = nz * 22;
        B.inv = 2.5; B.hitFlash = 1;
        w.events.push({ type: "hit", by: A.id, victim: B.id });
      } else {
        A.r = Math.sqrt(A.r * A.r + GROW_TORNADO * B.r * B.r);
        A.eaten++; A.pts += Math.round(B.r * 20);
        B.alive = false; B.respawn = 7;
        w.events.push({ type: "devour", by: A.id, victim: B.id, r: B.r });
      }
    }
  }

  function respawn(w, T) {
    // jauh dari pemain
    const P = w.player;
    let bx = 0, bz = 0, bd = -1;
    for (let t = 0; t < 30; t++) {
      const a = w.rand() * 6.283, d = 30 + w.rand() * 100;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      const dp = hyp(x - P.x, z - P.z);
      if (dp > bd) { bd = dp; bx = x; bz = z; }
    }
    T.x = bx; T.z = bz; T.vx = 0; T.vz = 0;
    // saingan kembali tidak terlalu kecil supaya tetap seru
    T.r = Math.max(START_R, P.r * (0.35 + w.rand() * 0.2));
    T.alive = true;
    w.events.push({ type: "respawn", by: T.id });
  }

  // input: { x, z } arah dunia untuk pemain (panjang 0..1), atau null bila pemain dikendalikan AI (demo)
  function step(w, dt, input) {
    w.time += dt;
    if (w.mode === "play" && !w.over) {
      w.left -= dt;
      if (w.left <= 0) { w.left = 0; w.over = true; w.events.push({ type: "over" }); }
    }
    const frozen = w.over;
    for (const T of w.tornadoes) {
      if (!T.alive) {
        T.respawn -= dt;
        if (T.respawn <= 0 && !frozen) respawn(w, T);
        continue;
      }
      T.spin += dt * (5 / Math.sqrt(1 + T.r));
      if (T.inv > 0) T.inv -= dt;
      if (T.hitFlash > 0) T.hitFlash = Math.max(0, T.hitFlash - dt * 1.5);
      if (T.comboT > 0) { T.comboT -= dt; if (T.comboT <= 0) T.combo = 0; }
      let dx = 0, dz = 0;
      if (T.player && input && !frozen) { dx = input.x; dz = input.z; }
      else if (!frozen) {
        T.ai.think -= dt;
        if (T.ai.think <= 0) { aiThink(w, T); T.ai.think = 0.35 + w.rand() * 0.2; }
        const ex = T.ai.tx - T.x, ez = T.ai.tz - T.z, l = hyp(ex, ez);
        if (l > 0.5) { dx = ex / l; dz = ez / l; }
        // demo: pemain AI sedikit lebih santai
        if (T.player) { dx *= 0.85; dz *= 0.85; }
      }
      moveTornado(w, T, dx, dz, dt);
      if (!frozen) capture(w, T);
    }
    stepLifting(w, dt);
    if (!frozen) tornadoContacts(w);
  }

  function startRound(w) {
    w.mode = "play"; w.left = ROUND_TIME; w.over = false; w.time = 0;
  }

  function ranking(w) {
    return w.tornadoes.slice().sort((a, b) => b.r - a.r);
  }
  function stars(r) { return r >= 13 ? 3 : r >= 8 ? 2 : r >= 4 ? 1 : 0; }

  const api = {
    ROUND_TIME, EAT, GROW, START_R, WATER_Y, KINDS, KIND, ISLAND_R, RING_R, ROAD_W, NAMES,
    mulberry, gain, createWorld, step, startRound, ranking, stars, speedFor, heightFor, canEat, nextKind, lastKind,
    coastR, coastDist, groundHeight, heightFromDD, roadDist, onRoad, inSawah, inPlaza, forNear
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.BELIUNG = api;
})(typeof window !== "undefined" ? window : globalThis);
