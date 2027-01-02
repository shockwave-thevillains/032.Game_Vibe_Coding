/* Benteng Awan: logika murni (tanpa three.js, tanpa DOM).
 * Pulau, jalur, pijakan bangunan, menara, musuh, gelombang, ekonomi, dan bot.
 * Dipakai oleh game.js untuk tampilan dan oleh tes di node. */
(function (root) {
  "use strict";
  const BA = {};

  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  BA.mulberry = mulberry;
  const hyp = (x, z) => Math.sqrt(x * x + z * z);

  // ---------- jalur ----------
  function makePath(pts, fly) {
    const seg = [], cum = [0];
    let len = 0;
    for (let i = 0; i + 1 < pts.length; i++) {
      const l = hyp(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      seg.push(l); len += l; cum.push(len);
    }
    return { pts, seg, cum, len, fly: !!fly };
  }
  // posisi pada jarak d; out = {x, z, dx, dz}
  function pathPos(p, d, out) {
    out = out || {};
    if (d <= 0) d = 0;
    if (d >= p.len) d = p.len - 1e-6;
    let lo = 0, hi = p.seg.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (p.cum[m] <= d) lo = m; else hi = m - 1; }
    const a = p.pts[lo], b = p.pts[lo + 1], l = p.seg[lo] || 1;
    const t = (d - p.cum[lo]) / l;
    out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t;
    out.dx = (b[0] - a[0]) / l; out.dz = (b[1] - a[1]) / l;
    return out;
  }
  function distToPath(p, x, z) {
    let best = 1e9;
    for (let i = 0; i + 1 < p.pts.length; i++) {
      const a = p.pts[i], b = p.pts[i + 1];
      const vx = b[0] - a[0], vz = b[1] - a[1], l2 = vx * vx + vz * vz || 1;
      let t = ((x - a[0]) * vx + (z - a[1]) * vz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const d = hyp(x - a[0] - vx * t, z - a[1] - vz * t);
      if (d < best) best = d;
    }
    return best;
  }
  BA.makePath = makePath; BA.pathPos = pathPos; BA.distToPath = distToPath;

  // ---------- pulau ----------
  // Koordinat dunia dalam meter, pusat pulau di (0,0). Setiap jalur darat berakhir di inti.
  const ISLANDS = [
    {
      id: "embun", name: "Pulau Embun", tag: "Satu jalan berkelok. Cocok untuk belajar.",
      R: 17, waves: 12, diff: 1.08, gold: 190, pads: 14, seed: 11,
      paths: [[[-15.6, -3], [-10, -3], [-10, 6], [-3, 6], [-3, -6], [4, -6], [4, 5], [9.5, 5], [9.5, -1], [12.6, -1]]],
      air: [-26, 13], sky: 0
    },
    {
      id: "angin", name: "Pulau Angin", tag: "Jalan memutar ke tengah. Burung datang lebih awal.",
      R: 18, waves: 15, diff: 1.2, gold: 210, pads: 16, seed: 23,
      paths: [[[-6, -17.2], [-6, -11], [10.5, -11], [10.5, 10.5], [-10.5, 10.5], [-10.5, -4], [4, -4], [4, 3.2], [-2.5, 3.2]]],
      air: [24, 20], sky: 1
    },
    {
      id: "petir", name: "Pulau Petir", tag: "Dua gerbang badai. Musuh datang dari dua arah.",
      R: 18, waves: 18, diff: 1.3, gold: 300, pads: 18, seed: 37,
      paths: [
        [[-17.4, -5], [-8, -5], [-8, 3], [0, 3], [0, 10.5], [8.5, 10.5], [8.5, -2], [13.4, -2]],
        [[4, -17.4], [4, -10], [-4, -10], [-4, 3], [0, 3], [0, 10.5], [8.5, 10.5], [8.5, -2], [13.4, -2]]
      ],
      air: [-22, 22], sky: 2
    }
  ];

  function prepIsland(def) {
    if (def._prep) return def._prep;
    const paths = def.paths.map((p) => makePath(p, false));
    const core = def.paths[0][def.paths[0].length - 1];
    const a = def.air, mx = (a[0] + core[0]) / 2, mz = (a[1] + core[1]) / 2;
    const ax = core[0] - a[0], az = core[1] - a[1], al = hyp(ax, az);
    const air = makePath([a, [mx - az / al * 4, mz + ax / al * 4], core], true);
    const portals = paths.map((p) => p.pts[0]);
    const pads = genPads(def, paths, air, core, portals);
    def._prep = { paths, air, core, portals, pads };
    return def._prep;
  }
  BA.ISLANDS = ISLANDS;
  BA.prepIsland = prepIsland;
  BA.PATH_HALF = 1.15;

  // pijakan menara: dekat jalan, tidak di atasnya, tersebar
  function coverage(paths, air, x, z, range) {
    let g = 0, f = 0;
    const st = 0.5;
    const seen = new Set();
    for (const p of paths) {
      for (let d = 0; d < p.len; d += st) {
        const q = pathPos(p, d);
        const key = Math.round(q.x * 2) + ":" + Math.round(q.z * 2);
        if (seen.has(key)) continue; // jalur bersama dihitung sekali
        seen.add(key);
        if (hyp(q.x - x, q.z - z) <= range) g += st;
      }
    }
    for (let d = 0; d < air.len; d += st) { const q = pathPos(air, d); if (hyp(q.x - x, q.z - z) <= range) f += st; }
    return { g, f };
  }
  BA.coverage = coverage;

  function genPads(def, paths, air, core, portals) {
    const cand = [];
    for (let x = -def.R; x <= def.R; x += 0.5) {
      for (let z = -def.R; z <= def.R; z += 0.5) {
        if (hyp(x, z) > def.R - 2) continue;
        let dp = 1e9;
        for (const p of paths) dp = Math.min(dp, distToPath(p, x, z));
        if (dp < 2.35 || dp > 3.6) continue;
        if (hyp(x - core[0], z - core[1]) < 3.2) continue;
        if (portals.some((q) => hyp(x - q[0], z - q[1]) < 3.6)) continue;
        const c = coverage(paths, air, x, z, 4.6);
        cand.push({ x, z, g: c.g, f: c.f, s: c.g + 0.35 * c.f - dp * 0.3 });
      }
    }
    cand.sort((a, b) => b.s - a.s || a.x - b.x || a.z - b.z);
    const pads = [];
    for (const c of cand) {
      if (pads.length >= def.pads) break;
      if (pads.some((p) => hyp(p.x - c.x, p.z - c.z) < 3.3)) continue;
      pads.push({ id: pads.length, x: c.x, z: c.z, g: c.g, f: c.f });
    }
    return pads;
  }

  // tempat hiasan (pohon, batu) yang tidak menghalangi jalan dan pijakan
  BA.decorSpots = function (def, n, seed) {
    const P = prepIsland(def), rnd = mulberry(seed || def.seed);
    const out = [];
    for (let t = 0; t < n * 30 && out.length < n; t++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * (def.R - 0.8);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      let dp = 1e9;
      for (const p of P.paths) dp = Math.min(dp, distToPath(p, x, z));
      if (dp < 2.0) continue;
      if (P.pads.some((p) => hyp(p.x - x, p.z - z) < 1.9)) continue;
      if (hyp(x - P.core[0], z - P.core[1]) < 3) continue;
      if (P.portals.some((q) => hyp(x - q[0], z - q[1]) < 2.6)) continue;
      if (out.some((o) => hyp(o.x - x, o.z - z) < 1.1)) continue;
      out.push({ x, z, r: rnd(), dp });
    }
    return out;
  };

  // ---------- menara ----------
  // nilai per level: [level 1, level 2, level 3]
  const TOWERS = {
    panah: {
      name: "Menara Panah", short: "Panah", icon: "🏹", desc: "Cepat, satu sasaran, kena musuh terbang.",
      cost: [50, 70, 110], dmg: [8, 13, 21], rate: [0.62, 0.52, 0.42], range: [4.4, 4.8, 5.2], air: true, kind: "fisik"
    },
    meriam: {
      name: "Meriam Batu", short: "Meriam", icon: "💣", desc: "Ledakan kena banyak musuh darat. Tidak kena yang terbang.",
      cost: [90, 120, 170], dmg: [22, 38, 60], rate: [1.7, 1.6, 1.5], range: [4.6, 5.0, 5.5], splash: [1.5, 1.7, 2.0], air: false, kind: "fisik"
    },
    es: {
      name: "Kristal Beku", short: "Es", icon: "❄️", desc: "Memperlambat semua musuh di sekitarnya.",
      cost: [70, 90, 130], dmg: [3, 5, 8], rate: [0.9, 0.85, 0.8], range: [3.7, 4.1, 4.5], slow: [0.35, 0.45, 0.55], slowT: 1.6, air: true, kind: "sihir"
    },
    petir: {
      name: "Menara Petir", short: "Petir", icon: "⚡", desc: "Petir melompat ke beberapa musuh. Tembus zirah.",
      cost: [130, 150, 210], dmg: [28, 44, 66], rate: [1.4, 1.3, 1.15], range: [4.3, 4.7, 5.1], chain: [3, 4, 5], air: true, kind: "sihir"
    }
  };
  BA.TOWERS = TOWERS;
  BA.TOWER_ORDER = ["panah", "meriam", "es", "petir"];
  BA.SELL = 0.7;

  // ---------- musuh ----------
  const ENEMIES = {
    kumbang: { name: "Kumbang Batu", hp: 30, speed: 2.0, reward: 4, size: 0.55, armor: 0, lives: 1, cost: 1 },
    kepik: { name: "Kepik Lari", hp: 17, speed: 3.4, reward: 3, size: 0.42, armor: 0, lives: 1, cost: 0.8 },
    gumpal: { name: "Gumpal Lendir", hp: 66, speed: 1.5, reward: 5, size: 0.7, armor: 0, lives: 1, cost: 2.5, split: "gumpalkecil" },
    gumpalkecil: { name: "Gumpal Kecil", hp: 20, speed: 2.2, reward: 2, size: 0.4, armor: 0, lives: 1, cost: 0 },
    burung: { name: "Burung Badai", hp: 26, speed: 2.5, reward: 5, size: 0.55, armor: 0, lives: 1, cost: 1.4, fly: true },
    kura: { name: "Kura Besi", hp: 90, speed: 1.3, reward: 8, size: 0.75, armor: 0.6, lives: 1, cost: 3 },
    raksasa: { name: "Raksasa Lumut", hp: 640, speed: 0.85, reward: 60, size: 1.35, armor: 0.25, lives: 5, cost: 0, boss: true }
  };
  BA.ENEMIES = ENEMIES;
  const INTERVAL = { kumbang: 0.9, kepik: 0.55, gumpal: 1.5, burung: 1.1, kura: 1.9, raksasa: 0 };
  // gelombang mulai memunculkan jenis ini (pulau berikutnya lebih awal)
  const UNLOCK = { kumbang: 1, kepik: 2, gumpal: 4, burung: 6, kura: 8 };

  BA.hpMul = function (def, n) { const k = n - 1; return def.diff * (1 + 0.11 * k + 0.0065 * k * k); };

  // Susunan gelombang n: daftar kelompok {type, count, gap, path, delay}
  BA.MAX_GROUP = 30;
  BA.waveSpec = function (def, n) {
    const P = prepIsland(def);
    const idx = ISLANDS.indexOf(def);
    const u = n + (idx ? 1 : 0);
    const rnd = mulberry(def.seed * 1000 + n * 7919);
    const avail = Object.keys(UNLOCK).filter((t) => u >= UNLOCK[t]);
    const budget = (9 + 4.8 * n + 0.24 * n * n) * (1 + idx * 0.06);
    const groups = [];
    const final = def.waves && n === def.waves;
    const boss = n % 5 === 0 || final;
    let left = budget;
    if (boss) left *= 0.55;
    // jenis baru tampil sendiri dulu supaya pemain sempat mengenalnya
    const fresh = avail.find((t) => UNLOCK[t] === u && t !== "kumbang");
    const nGroups = Math.min(4, 1 + Math.floor(n / 3));
    const picks = [];
    if (fresh) picks.push(fresh);
    while (picks.length < nGroups) picks.push(avail[Math.floor(rnd() * avail.length)]);
    const share = left / picks.length;
    let pathI = Math.floor(rnd() * P.paths.length);
    for (const t of picks) {
      const e = ENEMIES[t];
      let count = Math.max(2, Math.round(share / e.cost)), hpX = 1;
      // batasi jumlah musuh di layar: sisanya jadi darah tambahan
      if (count > BA.MAX_GROUP) { hpX = count / BA.MAX_GROUP; count = BA.MAX_GROUP; }
      groups.push({ type: t, count, hpX, gap: INTERVAL[t] * (0.85 + rnd() * 0.3), path: e.fly ? -1 : pathI, delay: groups.length ? 1.6 : 0 });
      if (!e.fly) pathI = (pathI + 1) % P.paths.length;
    }
    if (boss) groups.push({ type: "raksasa", hpX: 1, count: final && n >= 15 ? 2 : 1, gap: 6, path: Math.floor(rnd() * P.paths.length), delay: 2.5 });
    return groups;
  };

  // ---------- permainan ----------
  BA.newGame = function (islandIdx, mode, seed) {
    const def = ISLANDS[islandIdx];
    const P = prepIsland(def);
    const G = {
      def, islandIdx, P, mode: mode || "normal", rnd: mulberry(seed || 1),
      gold: def.gold, lives: 20, maxLives: 20, wave: 0, totalWaves: mode === "tanpa" ? Infinity : def.waves,
      phase: "ready", countdown: 0, between: 14, time: 0, over: false, won: false,
      towers: [], enemies: [], shots: [], queue: [], ev: [], nextId: 1,
      kills: 0, leaks: 0, spent: 0, earned: 0, seenTypes: {}
    };
    return G;
  };

  function spawnWave(G) {
    G.wave++;
    const spec = BA.waveSpec(G.def, G.wave);
    let t = 0;
    for (const g of spec) {
      t += g.delay;
      for (let i = 0; i < g.count; i++) { G.queue.push({ t: G.time + t, type: g.type, path: g.path, hpX: g.hpX }); t += g.gap; }
    }
    G.queue.sort((a, b) => a.t - b.t);
    G.phase = "wave";
    G.ev.push({ t: "wave", n: G.wave, types: spec.map((g) => g.type) });
  }

  // panggil gelombang berikut; bonus koin bila dipanggil lebih awal
  BA.callWave = function (G) {
    if (G.over) return 0;
    if (G.wave >= G.totalWaves) return 0;
    let bonus = 0;
    if (G.phase === "between") { bonus = Math.ceil(G.countdown) * 2; G.gold += bonus; G.earned += bonus; }
    else if (G.phase !== "ready") return 0;
    spawnWave(G);
    if (bonus) G.ev.push({ t: "bonus", v: bonus });
    return bonus || 1;
  };

  function makeEnemy(G, type, pathI, d, lat, hpX) {
    const e = ENEMIES[type];
    const mul = BA.hpMul(G.def, Math.max(1, G.wave));
    const bossMul = (e.boss ? 1 + Math.max(0, G.wave - 5) * 0.025 : 1) * (hpX || 1);
    const path = pathI < 0 ? G.P.air : G.P.paths[pathI];
    const en = {
      id: G.nextId++, type, path, pathI, d: d || 0, hp: e.hp * mul * bossMul, maxHp: e.hp * mul * bossMul,
      speed: e.speed * (0.94 + G.rnd() * 0.12), armor: e.armor, fly: !!e.fly, reward: e.reward, lives: e.lives,
      slowK: 0, slowT: 0, lat: lat != null ? lat : (G.rnd() - 0.5) * (e.fly ? 2.2 : 0.9) * (e.boss ? 0.2 : 1),
      x: 0, z: 0, dx: 1, dz: 0, alive: true, phase: G.rnd() * 10, hitT: 0
    };
    placeEnemy(en);
    G.enemies.push(en);
    if (!G.seenTypes[type]) { G.seenTypes[type] = true; G.ev.push({ t: "newType", type }); }
    return en;
  }
  const _q = {};
  function placeEnemy(en) {
    pathPos(en.path, en.d, _q);
    en.dx = _q.dx; en.dz = _q.dz;
    en.x = _q.x - _q.dz * en.lat; en.z = _q.z + _q.dx * en.lat;
  }
  BA.remaining = (en) => en.path.len - en.d;

  function damage(G, en, amount, kind) {
    if (!en.alive) return 0;
    const dmg = kind === "fisik" ? amount * (1 - en.armor) : amount;
    en.hp -= dmg; en.hitT = 0.12;
    if (en.hp <= 0) kill(G, en);
    return dmg;
  }
  function kill(G, en) {
    en.alive = false;
    G.gold += en.reward; G.earned += en.reward; G.kills++;
    G.ev.push({ t: "kill", type: en.type, x: en.x, z: en.z, fly: en.fly, reward: en.reward });
    const sp = ENEMIES[en.type].split;
    if (sp) {
      for (const s of [-0.35, 0.35]) {
        makeEnemy(G, sp, en.pathI, Math.max(0, en.d + s), en.lat + s);
      }
    }
  }

  function findTarget(G, tw, range, allowAir, exclude) {
    let best = null, bv = -Infinity;
    for (const en of G.enemies) {
      if (!en.alive || (en.fly && !allowAir) || (exclude && exclude.has(en.id))) continue;
      const d = hyp(en.x - tw.x, en.z - tw.z);
      if (d > range) continue;
      let v;
      if (tw.mode === "kuat") v = en.hp;
      else if (tw.mode === "dekat") v = -d;
      else v = -BA.remaining(en);
      if (v > bv) { bv = v; best = en; }
    }
    return best;
  }
  BA.findTarget = findTarget;

  function fire(G, tw, T, lv, target) {
    tw.aim = Math.atan2(target.x - tw.x, target.z - tw.z);
    tw.fireT = 0; tw.shots++;
    if (tw.type === "panah") {
      G.shots.push({ kind: "arrow", x: tw.x, y: 2.6 + lv * 0.5, z: tw.z, target, tx: target.x, tz: target.z, dmg: T.dmg[lv], speed: 26, alive: true, tw });
      G.ev.push({ t: "fire", type: "panah", tw });
    } else if (tw.type === "meriam") {
      const dist = hyp(target.x - tw.x, target.z - tw.z);
      const flight = 0.5 + dist * 0.035;
      // ramal posisi sasaran saat peluru tiba
      const sp = target.speed * (target.slowT > 0 ? 1 - target.slowK : 1);
      const en2 = { path: target.path, d: target.d + sp * flight, lat: target.lat };
      placeEnemy(en2);
      G.shots.push({ kind: "ball", sx: tw.x, sy: 2.2 + lv * 0.4, sz: tw.z, tx: en2.x, tz: en2.z, t: 0, T: flight, dmg: T.dmg[lv], splash: T.splash[lv], alive: true, tw, x: tw.x, y: 2, z: tw.z });
      G.ev.push({ t: "fire", type: "meriam", tw });
    } else if (tw.type === "es") {
      const r = T.range[lv];
      let n = 0;
      for (const en of G.enemies) {
        if (!en.alive || hyp(en.x - tw.x, en.z - tw.z) > r) continue;
        const k = T.slow[lv] * (ENEMIES[en.type].boss ? 0.5 : 1);
        if (k >= en.slowK || en.slowT <= 0) en.slowK = k;
        en.slowT = T.slowT;
        damage(G, en, T.dmg[lv], T.kind); n++;
      }
      G.ev.push({ t: "pulse", tw, r, n });
    } else if (tw.type === "petir") {
      const hit = new Set();
      const pts = [[tw.x, 3.2 + lv * 0.4, tw.z]];
      let cur = target, dmg = T.dmg[lv];
      for (let i = 0; i < T.chain[lv] && cur; i++) {
        hit.add(cur.id);
        pts.push([cur.x, cur.fly ? 3.4 : 0.6, cur.z]);
        const cx = cur.x, cz = cur.z;
        damage(G, cur, dmg, T.kind);
        dmg *= 0.75;
        let nb = null, nd = 2.8;
        for (const en of G.enemies) {
          if (!en.alive || hit.has(en.id)) continue;
          const d = hyp(en.x - cx, en.z - cz);
          if (d < nd) { nd = d; nb = en; }
        }
        cur = nb;
      }
      G.ev.push({ t: "zap", tw, pts });
    }
  }

  function stepShots(G, dt) {
    for (const s of G.shots) {
      if (!s.alive) continue;
      if (s.kind === "arrow") {
        const tg = s.target;
        if (tg.alive) { s.tx = tg.x; s.tz = tg.z; s.ty = tg.fly ? 3.4 : 0.55; }
        const ty = s.ty != null ? s.ty : 0.5;
        const dx = s.tx - s.x, dy = ty - s.y, dz = s.tz - s.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const step = s.speed * dt;
        s.vx = dx / (l || 1); s.vy = dy / (l || 1); s.vz = dz / (l || 1);
        if (l <= step + 0.15) {
          s.alive = false;
          if (tg.alive) { damage(G, tg, s.dmg, "fisik"); G.ev.push({ t: "hit", kind: "arrow", x: s.tx, y: ty, z: s.tz }); }
        } else { s.x += s.vx * step; s.y += s.vy * step; s.z += s.vz * step; }
      } else if (s.kind === "ball") {
        s.t += dt;
        const k = Math.min(1, s.t / s.T);
        s.x = s.sx + (s.tx - s.sx) * k; s.z = s.sz + (s.tz - s.sz) * k;
        s.y = s.sy * (1 - k) + 0.2 * k + (2.2 + s.T * 3.2) * 4 * k * (1 - k);
        if (k >= 1) {
          s.alive = false;
          let n = 0;
          for (const en of G.enemies) {
            if (!en.alive || en.fly) continue;
            const d = hyp(en.x - s.tx, en.z - s.tz);
            if (d > s.splash) continue;
            damage(G, en, s.dmg * (1 - 0.5 * d / s.splash), "fisik"); n++;
          }
          G.ev.push({ t: "boom", x: s.tx, z: s.tz, r: s.splash, n });
        }
      }
    }
    if (G.shots.length > 64) G.shots = G.shots.filter((s) => s.alive);
  }

  BA.step = function (G, dt) {
    if (G.over) return;
    G.time += dt;
    // munculkan musuh
    while (G.queue.length && G.queue[0].t <= G.time) {
      const q = G.queue.shift();
      makeEnemy(G, q.type, q.path, 0, null, q.hpX);
    }
    // gerak musuh
    for (const en of G.enemies) {
      if (!en.alive) continue;
      if (en.slowT > 0) { en.slowT -= dt; if (en.slowT <= 0) en.slowK = 0; }
      if (en.hitT > 0) en.hitT -= dt;
      en.d += en.speed * (en.slowT > 0 ? 1 - en.slowK : 1) * dt;
      if (en.d >= en.path.len) {
        en.alive = false;
        G.lives = Math.max(0, G.lives - en.lives); G.leaks++;
        G.ev.push({ t: "leak", type: en.type, lives: en.lives });
        if (G.lives <= 0) { G.over = true; G.won = false; G.ev.push({ t: "lose" }); return; }
        continue;
      }
      placeEnemy(en);
    }
    // menara
    for (const tw of G.towers) {
      const T = TOWERS[tw.type], lv = tw.level;
      tw.cd -= dt; tw.fireT += dt;
      if (tw.cd > 0) continue;
      const tg = findTarget(G, tw, T.range[lv], T.air);
      if (!tg) { tw.cd = 0; continue; }
      fire(G, tw, T, lv, tg);
      tw.cd = T.rate[lv];
    }
    stepShots(G, dt);
    if (G.enemies.length > 80 || (G.time * 60 | 0) % 120 === 0) G.enemies = G.enemies.filter((e) => e.alive);
    // fase gelombang
    if (G.phase === "wave" && !G.queue.length) {
      if (G.wave >= G.totalWaves) {
        if (!G.enemies.some((e) => e.alive)) { G.over = true; G.won = true; G.ev.push({ t: "win", stars: BA.stars(G) }); }
      } else { G.phase = "between"; G.countdown = G.between; }
    } else if (G.phase === "between") {
      G.countdown -= dt;
      if (G.countdown <= 0) spawnWave(G);
    }
  };

  BA.stars = (G) => (G.lives >= 18 ? 3 : G.lives >= 10 ? 2 : 1);
  BA.aliveCount = (G) => G.enemies.reduce((n, e) => n + (e.alive ? 1 : 0), 0);

  // ---------- bangun / tingkatkan / jual ----------
  BA.padFree = (G, padId) => !G.towers.some((t) => t.pad === padId);
  BA.build = function (G, padId, type) {
    const pad = G.P.pads[padId], T = TOWERS[type];
    if (!pad || !T || G.over || !BA.padFree(G, padId) || G.gold < T.cost[0]) return null;
    G.gold -= T.cost[0]; G.spent += T.cost[0];
    const tw = { id: G.nextId++, pad: padId, type, level: 0, x: pad.x, z: pad.z, cd: 0.2, aim: 0, fireT: 9, mode: "depan", invested: T.cost[0], shots: 0 };
    G.towers.push(tw);
    G.ev.push({ t: "build", tw });
    return tw;
  };
  BA.upgradeCost = (tw) => (tw.level >= 2 ? Infinity : TOWERS[tw.type].cost[tw.level + 1]);
  BA.upgrade = function (G, tw) {
    const c = BA.upgradeCost(tw);
    if (G.over || G.gold < c) return false;
    G.gold -= c; G.spent += c; tw.invested += c; tw.level++;
    G.ev.push({ t: "upgrade", tw });
    return true;
  };
  BA.sellValue = (tw) => Math.floor(tw.invested * BA.SELL);
  BA.sell = function (G, tw) {
    const i = G.towers.indexOf(tw);
    if (i < 0) return 0;
    const v = BA.sellValue(tw);
    G.towers.splice(i, 1); G.gold += v;
    G.ev.push({ t: "sell", tw, v });
    return v;
  };
  BA.MODES = ["depan", "kuat", "dekat"];
  BA.cycleMode = function (tw) { tw.mode = BA.MODES[(BA.MODES.indexOf(tw.mode) + 1) % BA.MODES.length]; return tw.mode; };

  // ---------- bot (untuk demo di menu dan uji keseimbangan) ----------
  const PLAN = ["panah", "meriam", "panah", "es", "petir", "meriam", "panah", "petir", "es", "meriam", "petir", "panah", "meriam", "petir", "es", "panah", "meriam", "petir"];
  BA.bot = function (G, style) {
    if (G.over) return;
    const pads = G.P.pads.slice().sort((a, b) => (b.g + b.f * 0.5) - (a.g + a.f * 0.5));
    if (style === "sedang") {
      // pemain biasa: pijakan acak, hanya panah dan meriam, tingkatkan sampai level 2
      if (!G._order) { const r = mulberry(G.islandIdx * 31 + 7); G._order = G.P.pads.map((p) => p.id).sort(() => r() - 0.5); }
      const free = G._order.find((id) => BA.padFree(G, id));
      const type = G.towers.length % 2 ? "meriam" : "panah";
      const low = G.towers.find((t) => t.level < 1);
      if (free != null && G.towers.length < 10 && G.gold >= TOWERS[type].cost[0]) BA.build(G, free, type);
      else if (low && G.gold >= BA.upgradeCost(low)) BA.upgrade(G, low);
      else if (free != null && G.gold >= TOWERS[type].cost[0]) BA.build(G, free, type);
      if (G.phase === "ready") BA.callWave(G);
      return;
    }
    if (style === "lemah") {
      const free = pads.slice(0, 3).find((p) => BA.padFree(G, p.id));
      if (free && G.gold >= 50) BA.build(G, free.id, "panah");
      if (G.phase === "ready") BA.callWave(G);
      return;
    }
    for (let guard = 0; guard < 4; guard++) {
      const free = pads.find((p) => BA.padFree(G, p.id));
      let buildType = PLAN[G.towers.length % PLAN.length];
      // musuh terbang akan datang: pastikan ada penembak udara di dekat rute udara
      if (free && buildType === "meriam" && free.f > free.g * 0.6) buildType = "petir";
      const bc = free ? TOWERS[buildType].cost[0] : Infinity;
      let up = null;
      for (const tw of G.towers) {
        const pad = G.P.pads[tw.pad];
        const v = (pad.g + pad.f * 0.5 + 4) / BA.upgradeCost(tw);
        if (BA.upgradeCost(tw) < Infinity && (!up || v > up.v)) up = { tw, v };
      }
      const uc = up ? BA.upgradeCost(up.tw) : Infinity;
      const preferBuild = G.towers.length < 5 || bc * 0.9 <= uc;
      if (preferBuild && G.gold >= bc) BA.build(G, free.id, buildType);
      else if (!preferBuild && G.gold >= uc) BA.upgrade(G, up.tw);
      else break;
    }
    if (G.phase === "ready" && G.towers.length >= 2) BA.callWave(G);
    if (style === "berani" && G.phase === "between" && G.countdown < 10 && BA.aliveCount(G) < 4) BA.callWave(G);
  };

  // jalankan satu permainan penuh dengan bot (uji)
  BA.simulate = function (islandIdx, style, opts) {
    opts = opts || {};
    const G = BA.newGame(islandIdx, opts.mode || "normal", opts.seed || 5);
    const dt = 1 / 30;
    let t = 0, think = 0;
    const limit = opts.limit || 3600;
    while (!G.over && t < limit) {
      if ((think -= dt) <= 0) { BA.bot(G, style); think = 0.5; }
      BA.step(G, dt); G.ev.length = 0; t += dt;
      if (opts.maxWave && G.wave > opts.maxWave) break;
    }
    return G;
  };

  root.BA = BA;
  if (typeof module !== "undefined" && module.exports) module.exports = BA;
})(typeof window !== "undefined" ? window : globalThis);
