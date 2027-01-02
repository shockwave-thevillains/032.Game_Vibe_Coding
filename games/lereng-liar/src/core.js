/* Lereng Liar: logika murni (lintasan, fisika papan, trik, skor, longsor, misi). Tanpa three.js, bisa diuji di node. */
(function (root) {
  "use strict";

  // ---------- acak & noise ----------
  function mulberry(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(seed, ix, iz) {
    let h = (Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  function vnoise(seed, x, z) {
    const ix = Math.floor(x), iz = Math.floor(z);
    let fx = x - ix, fz = z - iz;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = hash2(seed, ix, iz), b = hash2(seed, ix + 1, iz), c = hash2(seed, ix, iz + 1), d = hash2(seed, ix + 1, iz + 1);
    return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz; // 0..1
  }

  // ---------- konstanta ----------
  const K = {
    SLOPE: 0.3,        // kemiringan dasar lereng (naik 0,3 m tiap 1 m turun)
    PISTE: 24,         // setengah lebar lintasan yang rata
    WALL: 0.01,        // kecuraman dinding di luar lintasan
    CHUNK: 64,         // panjang satu potongan lintasan (m)
    AHEAD: 6,          // potongan di depan pemain
    G: 19,             // gravitasi game (lebih berat dari asli supaya lompatan terasa tajam)
    DRAG: 0.0042,
    VMAX: 38,
    TURN: 2.05,
    HEAD_MAX: 1.15,
    SPIN: 9.0,         // rad/dtk saat memutar di udara (sekitar 515 derajat)
    FLIP: 6.6,
    OLLIE: 6.4,
    R: 0.45,           // jari-jari pemain
    AV_GAP0: 70, AV_GAPMAX: 115,
    SPRINT: 90
  };

  // ---------- lintasan ----------
  function createCourse(seed) {
    const r = mulberry(seed * 7 + 3);
    return { seed: seed | 0, p1: r() * 6.283, p2: r() * 6.283, p3: r() * 6.283, nseed: (seed * 31 + 17) | 0 };
  }
  function centerX(c, s) {
    return 24 * Math.sin(s * 0.0058 + c.p1) + 11 * Math.sin(s * 0.0161 + c.p2) + 4 * Math.sin(s * 0.037 + c.p3);
  }
  // tinggi medan tanpa landasan lompat
  function terrainH(c, x, s) {
    const u = x - centerX(c, s);
    const au = Math.abs(u);
    let h = -s * K.SLOPE;
    const w = au - K.PISTE;
    if (w > 0) h += w * w * K.WALL + w * 0.12;
    // gundukan halus; di lintasan lebih pelan, di luar lebih kasar
    const off = Math.min(1, Math.max(0, (au - 14) / 20));
    h += (vnoise(c.nseed, x * 0.045, s * 0.04) - 0.5) * (1.6 + off * 2.2);
    h += (vnoise(c.nseed + 9, x * 0.12, s * 0.1) - 0.5) * (0.16 + off * 1.4);
    // zona gundukan mogul yang muncul sesekali
    const mz = vnoise(c.nseed + 21, 0.3, s * 0.006);
    if (mz > 0.62 && au < K.PISTE) {
      const amp = Math.min(1, (mz - 0.62) * 6) * 0.55;
      h += Math.sin(x * 0.55 + Math.sin(s * 0.2) * 2) * Math.sin(s * 0.42) * amp;
    }
    return h;
  }

  // landasan lompat: panjang len, tinggi hgt, lebar wid; naik dari s0 ke s0+len
  function rampLift(o, x, s) {
    const t = (s - o.s) / o.len;
    if (t < 0 || t > 1) return -1;
    const lx = Math.abs(x - o.x);
    if (lx > o.wid * 0.5) return -1;
    const edge = Math.min(1, (o.wid * 0.5 - lx) / 0.8);
    const prof = t * t * 0.35 + t * 0.65; // sedikit melengkung ke atas di bibir
    return prof * o.hgt * edge;
  }

  // ---------- potongan lintasan & benda ----------
  // jenis: tree, pine2 (pohon pendek), rock, ramp, flagL/flagR (gerbang), crystal, sign (papan batas)
  function genChunk(c, idx) {
    const r = mulberry((c.seed * 92821 + idx * 7919 + 13) >>> 0);
    const s0 = idx * K.CHUNK, s1 = s0 + K.CHUNK;
    const objs = [];
    const diff = Math.min(1, Math.max(0, (s0 - 150) / 4200));
    const clear = []; // area bebas rintangan di lintasan [sMin, sMax, uMin, uMax]
    const isFree = (u, s, pad) => {
      for (const z of clear) if (s > z[0] - pad && s < z[1] + pad && u > z[2] - pad && u < z[3] + pad) return false;
      for (const o of objs) if ((o.t === "tree" || o.t === "rock" || o.t === "pine2") && Math.hypot(o.u - u, o.s - s) < pad + o.r + 1.5) return false;
      return true;
    };
    const put = (t, u, s, extra) => {
      const o = Object.assign({ t, u, s, x: centerX(c, s) + u, id: idx * 1000 + objs.length }, extra);
      objs.push(o);
      return o;
    };
    if (s0 < 0) return { idx, s0, objs };
    const start = s0 < 120;

    // landasan lompat
    const nRamp = start ? (s0 >= 64 ? 1 : 0) : (r() < 0.55 + diff * 0.2 ? 1 : 0) + (r() < 0.18 + diff * 0.2 ? 1 : 0);
    for (let i = 0; i < nRamp; i++) {
      const s = s0 + 10 + r() * (K.CHUNK - 30);
      const u = (r() - 0.5) * 26;
      const big = r() < 0.35 + diff * 0.3;
      const len = big ? 9 : 7, hgt = big ? 2.6 : 1.7, wid = big ? 7 : 5.5;
      if (!isFree(u, s, 4)) continue;
      const o = put("ramp", u, s, { len, hgt, wid, r: wid * 0.5, big });
      o.x = centerX(c, s + len) + u; // garis lurus mengikuti bibir
      clear.push([s - 14, s + len + 34, u - wid, u + wid]);
      // kristal melengkung di udara setelah landasan
      const vz = 21, vy = (big ? 4.2 : 3.0) + 1.7 + vz * K.SLOPE;
      for (let k = 1; k <= 5; k++) {
        const tt = k * 0.17;
        put("crystal", u, s + len + vz * tt, { hy: hgt + vy * tt - 0.5 * K.G * tt * tt + 0.6, air: true, r: 0.6 });
      }
    }
    // gerbang bendera
    const nGate = start ? 1 : 1 + (r() < 0.6 ? 1 : 0);
    for (let i = 0; i < nGate; i++) {
      const s = s0 + 6 + r() * (K.CHUNK - 12);
      const u = (r() - 0.5) * 30;
      const w = 6.5 - diff * 1.5;
      if (!isFree(u, s, 3.5)) continue;
      const g = { gate: idx * 10 + i, done: false };
      put("flagL", u - w * 0.5, s, Object.assign({ r: 0.18, col: i % 2 }, g));
      put("flagR", u + w * 0.5, s, Object.assign({ r: 0.18, col: i % 2 }, g));
      clear.push([s - 3, s + 3, u - w * 0.5 - 1, u + w * 0.5 + 1]);
    }
    // deret kristal di salju
    if (!start || s0 >= 40) {
      const nLine = r() < 0.75 ? 1 : 2;
      for (let i = 0; i < nLine; i++) {
        let u = (r() - 0.5) * 30;
        const sA = s0 + r() * (K.CHUNK - 24);
        const bend = (r() - 0.5) * 0.9;
        for (let k = 0; k < 6; k++) {
          const s = sA + k * 4.2;
          u += bend * 1.8;
          if (Math.abs(u) > 20) break;
          if (!isFree(u, s, 0.6)) continue;
          put("crystal", u, s, { hy: 0.95, r: 0.6 });
        }
      }
    }
    // rintangan di lintasan
    if (!start) {
      const nTree = Math.round(1 + diff * 5 + r() * 2);
      for (let i = 0; i < nTree; i++) {
        for (let tries = 0; tries < 6; tries++) {
          const s = s0 + r() * K.CHUNK, u = (r() - 0.5) * 2 * (K.PISTE - 3);
          if (!isFree(u, s, 3.2)) continue;
          const big = r() < 0.6;
          put(big ? "tree" : "pine2", u, s, { r: big ? 0.75 : 0.6, h: big ? 7 + r() * 3 : 3.4 + r() * 1.4, rot: r() * 6.28, sc: 0.9 + r() * 0.3 });
          break;
        }
      }
      const nRock = Math.round(r() * (1.5 + diff * 2.5));
      for (let i = 0; i < nRock; i++) {
        for (let tries = 0; tries < 6; tries++) {
          const s = s0 + r() * K.CHUNK, u = (r() - 0.5) * 2 * (K.PISTE - 2);
          if (!isFree(u, s, 2.6)) continue;
          const sc = 0.8 + r() * 0.8;
          put("rock", u, s, { r: 0.85 * sc, h: 1.0 * sc, rot: r() * 6.28, sc });
          break;
        }
      }
    }
    // hutan di tepi
    const nForest = 34;
    for (let i = 0; i < nForest; i++) {
      const side = r() < 0.5 ? -1 : 1;
      const u = side * (K.PISTE - 2 + Math.pow(r(), 0.8) * 40);
      const s = s0 + r() * K.CHUNK;
      const big = r() < 0.7;
      put(big ? "tree" : "pine2", u, s, { r: big ? 0.75 : 0.6, h: big ? 7 + r() * 4 : 3.2 + r() * 1.6, rot: r() * 6.28, sc: 0.85 + r() * 0.45, edge: true });
    }
    // batu besar di tepi
    for (let i = 0; i < 3; i++) {
      const side = r() < 0.5 ? -1 : 1;
      const u = side * (K.PISTE + 3 + r() * 28);
      const sc = 1.2 + r() * 1.6;
      put("rock", u, s0 + r() * K.CHUNK, { r: 0.85 * sc, h: sc, rot: r() * 6.28, sc, edge: true });
    }
    // papan penanda jarak tiap 500 m
    const mark = Math.ceil(s0 / 500) * 500;
    if (mark >= 500 && mark < s1) put("sign", K.PISTE - 1, mark, { r: 0.2, dist: mark });
    return { idx, s0, objs };
  }

  // ---------- misi ----------
  const MISSIONS = [
    { id: "spin540", text: "Putar 540 dalam satu lompatan", need: 1 },
    { id: "flip", text: "Salto lalu mendarat mulus", need: 1 },
    { id: "gates", text: "Lewati 8 gerbang bendera", need: 8 },
    { id: "crystals", text: "Kumpulkan 30 kristal", need: 30 },
    { id: "combo", text: "Capai kombo x5", need: 5 },
    { id: "near", text: "Nyaris menabrak 6 kali", need: 6 },
    { id: "grab", text: "Pegang papan 1 detik dalam satu lompatan", need: 1 },
    { id: "dist", text: "Meluncur 1.500 m", need: 1500 },
    { id: "clean3", text: "Tiga trik mulus beruntun", need: 3 },
    { id: "speed", text: "Tembus 100 km/j", need: 1 }
  ];
  function pickMissions(seed) {
    const r = mulberry(seed * 13 + 5);
    const pool = MISSIONS.slice();
    const out = [];
    while (out.length < 3) {
      const i = Math.floor(r() * pool.length);
      out.push({ id: pool[i].id, text: pool[i].text, need: pool[i].need, have: 0, done: false });
      pool.splice(i, 1);
    }
    return out;
  }

  // ---------- dunia ----------
  function createWorld(seed, mode) {
    const course = createCourse(seed);
    const w = {
      seed, mode: mode || "endless", course, chunks: new Map(), time: 0,
      left: mode === "sprint" ? K.SPRINT : 0,
      player: null, aval: { s: -K.AV_GAP0, v: 0, on: mode !== "sprint" && mode !== "demo" },
      score: 0, distPts: 0, combo: 0, mult: 1, comboT: 0, comboBank: 0,
      stats: { tricks: 0, bestTrick: "", bestTrickPts: 0, maxMult: 1, gates: 0, crystals: 0, near: 0, crashes: 0, topSpeed: 0, cleanRun: 0 },
      missions: pickMissions(seed), over: false, overWhy: ""
    };
    const p = {
      x: centerX(course, 8), s: 8, y: 0, vy: 0, v: 9, head: 0, air: false, airT: 0,
      spin: 0, flip: 0, grabT: 0, crashT: 0, steer: 0, pitch: 0, tuck: false, grab: false,
      ramp: null, rampT: 0, lastJump: -9, lean: 0, carve: 0, gv: 0, land: 0, skipGa: 3
    };
    p.y = terrainH(course, p.x, p.s);
    w.player = p;
    ensureChunks(w);
    return w;
  }
  function ensureChunks(w) {
    const p = w.player;
    const a = Math.floor((p.s - 40) / K.CHUNK), b = Math.floor(p.s / K.CHUNK) + K.AHEAD;
    let changed = false;
    for (const [i] of w.chunks) if (i < a || i > b) { w.chunks.delete(i); changed = true; }
    for (let i = a; i <= b; i++) if (!w.chunks.has(i)) { w.chunks.set(i, genChunk(w.course, i)); changed = true; }
    if (changed) w.version = (w.version || 0) + 1;
    return changed;
  }
  function forNear(w, s, range, fn) {
    const a = Math.floor((s - range) / K.CHUNK), b = Math.floor((s + range) / K.CHUNK);
    for (let i = a; i <= b; i++) {
      const ch = w.chunks.get(i);
      if (ch) for (const o of ch.objs) if (Math.abs(o.s - s) <= range) fn(o);
    }
  }
  function groundAt(w, x, s) {
    const base = terrainH(w.course, x, s);
    let h = base, ramp = null, t = 0;
    forNear(w, s, 12, (o) => {
      if (o.t !== "ramp") return;
      const l = rampLift(o, x, s);
      if (l >= 0 && base + l >= h) { h = base + l; ramp = o; t = (s - o.s) / o.len; }
    });
    return { h, ramp, t };
  }
  function courseDir(c, s) {
    return Math.atan2(centerX(c, s + 3) - centerX(c, s - 3), 6);
  }

  // ---------- skor ----------
  const SPIN_PTS = { 180: 100, 360: 250, 540: 450, 720: 700, 900: 1000, 1080: 1400, 1260: 1800, 1440: 2300 };
  function addCombo(w, n, ev) {
    w.combo += n;
    w.mult = Math.min(10, 1 + Math.floor(w.combo / 3));
    w.comboT = 4.5;
    if (w.mult > w.stats.maxMult) w.stats.maxMult = w.mult;
    mission(w, "combo", w.mult, true, ev);
  }
  function award(w, pts, ev) {
    const got = Math.round(pts * w.mult);
    w.score += got;
    return got;
  }
  function mission(w, id, val, isMax, ev) {
    for (const m of w.missions) {
      if (m.id !== id || m.done) continue;
      m.have = isMax ? Math.max(m.have, val) : m.have + val;
      if (m.have >= m.need) {
        m.have = m.need; m.done = true;
        w.score += 500;
        if (ev) ev.push({ t: "mission", text: m.text, pts: 500 });
      }
    }
  }
  function describeTrick(spinDeg, flips, grabT, back) {
    const parts = [];
    if (spinDeg >= 180) parts.push("Putar " + spinDeg);
    if (flips > 0) parts.push((flips > 1 ? "Salto Ganda " : "Salto ") + (back ? "Belakang" : "Depan"));
    if (grabT >= 0.35) parts.push("Pegang");
    return parts.join(" + ");
  }

  // ---------- satu langkah ----------
  function crash(w, why, ev) {
    const p = w.player;
    if (p.crashT > 0) return;
    p.crashT = 1.35; p.air = false; p.spin = 0; p.flip = 0; p.grabT = 0;
    p.v = Math.min(p.v, 7) * 0.6;
    w.combo = 0; w.mult = 1; w.comboT = 0;
    w.stats.crashes++; w.stats.cleanRun = 0;
    ev.push({ t: "crash", why });
  }
  function land(w, ev) {
    const p = w.player;
    const spinA = Math.abs(p.spin), flipA = Math.abs(p.flip);
    const spinErr = Math.abs(spinA - Math.round(spinA / Math.PI) * Math.PI);
    const flipErr = Math.abs(flipA - Math.round(flipA / (2 * Math.PI)) * 2 * Math.PI);
    const airT = p.airT;
    const spinDeg = Math.round(spinA / Math.PI) * 180;
    const flips = Math.round(flipA / (2 * Math.PI));
    const back = p.flip < 0;
    const grabT = p.grabT;
    p.air = false;
    const impact = Math.max(0, -p.vy - Math.max(0, -p.gv));
    p.land = Math.min(1, 0.25 + impact / 14);
    const spun = spinA > 0.9 || flipA > 1.2;
    if (spun && (spinErr > 1.05 || flipErr > 1.2)) { crash(w, "landing", ev); return; }
    const sloppy = spun && (spinErr > 0.6 || flipErr > 0.75);
    let pts = 0;
    if (spinDeg >= 180) pts += SPIN_PTS[Math.min(1440, spinDeg)] || 2300;
    pts += flips * 450;
    if (grabT >= 0.35) pts += Math.min(600, Math.floor(grabT / 0.35) * 120);
    if (airT > 0.75) pts += Math.floor((airT - 0.75) / 0.25) * 30;
    if (pts > 0 && airT > 0.45) {
      if (sloppy) { pts *= 0.5; p.v *= 0.82; }
      const name = describeTrick(spinDeg, flips, grabT, back) || "Lompatan Tinggi";
      addCombo(w, spinDeg >= 180 || flips ? 3 : 1, ev);
      const got = award(w, pts, ev);
      w.stats.tricks++;
      if (got > w.stats.bestTrickPts) { w.stats.bestTrickPts = got; w.stats.bestTrick = name; }
      if (spinDeg >= 540) mission(w, "spin540", 1, false, ev);
      if (flips > 0 && !sloppy) mission(w, "flip", 1, false, ev);
      if (grabT >= 1) mission(w, "grab", 1, false, ev);
      if (!sloppy && (spinDeg >= 180 || flips)) { w.stats.cleanRun++; mission(w, "clean3", w.stats.cleanRun, true, ev); }
      else if (sloppy) w.stats.cleanRun = 0;
      ev.push({ t: "trick", name, pts: got, sloppy, mult: w.mult, airT });
    } else {
      ev.push({ t: "land", sloppy: false, airT });
    }
    p.spin = 0; p.flip = 0; p.grabT = 0;
  }

  function step(w, dt, inp, ev) {
    ev = ev || [];
    if (w.over) return ev;
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n && !w.over; i++) sub(w, h, inp, ev);
    return ev;
  }
  function sub(w, dt, inp, ev) {
    const p = w.player, c = w.course;
    w.time += dt;
    p.steer = inp.steer || 0; p.pitch = inp.pitch || 0; p.tuck = !!inp.tuck && !p.air; p.grab = !!inp.jump && p.air;
    if (inp.jumpPressed) p.lastJump = w.time;
    const prevS = p.s, prevX = p.x;
    const diffV = Math.min(1, p.s / 6000);

    if (p.crashT > 0) {
      p.crashT -= dt;
      p.v = Math.max(2.5, p.v - 10 * dt);
      p.head *= Math.max(0, 1 - 3 * dt);
      p.lean = 0; p.carve = 0;
    } else {
      const onGround = !p.air;
      if (onGround) {
        const turnK = K.TURN * (0.62 + 0.38 * 14 / (p.v + 14)) * (p.tuck ? 0.55 : 1);
        p.head += p.steer * turnK * dt;
        if (Math.abs(p.steer) < 0.1) {
          // tanpa masukan: papan pelan-pelan mengikuti kelokan lintasan
          const L = Math.max(14, p.v * 1.3);
          const tgt = Math.atan2(centerX(c, p.s + L) + (p.x - centerX(c, p.s)) * 0.7 - p.x, L);
          p.head += (tgt - p.head) * Math.min(1, 1.6 * dt);
        }
      }
      // dorong kembali ke lintasan di dinding
      const u = p.x - centerX(c, p.s);
      const over = Math.abs(u) - (K.PISTE + 10);
      if (over > 0) p.head -= Math.sign(u) * Math.min(1.5, over * 0.08) * dt * 3;
      p.head = Math.max(-K.HEAD_MAX, Math.min(K.HEAD_MAX, p.head));
      if (onGround) {
        const gAcc = K.G * 0.155 * Math.cos(p.head) * (p.tuck ? 1.28 : 1);
        let drag = K.DRAG * p.v * p.v + Math.abs(p.steer) * p.v * 0.075 + (p.tuck ? 0 : 0.12);
        if (over > -6) drag += (over + 6) * 0.12 * p.v * 0.1;
        p.v += (gAcc - drag) * dt;
        p.carve += (Math.abs(p.steer) - p.carve) * Math.min(1, 8 * dt);
        p.lean += (p.steer * Math.min(1, p.v / 10) - p.lean) * Math.min(1, 7 * dt);
      } else {
        p.v += (K.G * 0.155 * Math.cos(p.head) * 0.7 - K.DRAG * p.v * p.v) * dt;
        p.lean *= Math.max(0, 1 - 4 * dt);
      }
      p.v = Math.max(1.5, Math.min(K.VMAX, p.v));
    }
    p.x += Math.sin(p.head) * p.v * dt;
    p.s += Math.cos(p.head) * p.v * dt;
    if (p.s > prevS + 0) ensureChunks(w);

    const g = groundAt(w, p.x, p.s);
    if (!p.air) {
      const gv = (g.h - p.y) / dt;
      const ga = p.skipGa > 0 ? 0 : (gv - p.gv) / dt;
      if (p.skipGa > 0) p.skipGa--;
      if (p.ramp && !g.ramp && p.rampT > 0.8 && p.crashT <= 0) {
        // lepas dari bibir landasan
        const pop = w.time - p.lastJump < 0.3;
        p.vy = Math.max(p.gv, 0) + (p.ramp.big ? 4.2 : 3.0) + (pop ? 2.6 : 0) + p.v * 0.08;
        p.air = true; p.airT = 0; p.spin = 0; p.flip = 0; p.grabT = 0;
        ev.push({ t: "launch", pop, big: p.ramp.big });
        p.ramp = null;
      } else if (inp.jumpPressed && p.crashT <= 0 && !p.ramp) {
        p.vy = Math.max(p.gv, -p.v * K.SLOPE) + K.OLLIE;
        p.air = true; p.airT = 0; p.spin = 0; p.flip = 0; p.grabT = 0;
        ev.push({ t: "ollie" });
        p.ramp = null;
      } else if (ga < -K.G * 1.6 && p.crashT <= 0 && p.v > 16) {
        // puncak gundukan: papan lepas sendiri dari salju
        p.vy = p.gv; p.air = true; p.airT = 0; p.spin = 0; p.flip = 0; p.grabT = 0;
        p.ramp = null;
      } else {
        p.gv = gv; p.vy = gv; p.y = g.h;
        p.ramp = g.ramp; p.rampT = g.t;
      }
    }
    if (p.air) {
      p.vy -= K.G * dt;
      p.y += p.vy * dt;
      p.airT += dt;
      if (p.airT > 0.16 && p.crashT <= 0) {
        p.spin += p.steer * K.SPIN * dt;
        p.flip += p.pitch * K.FLIP * dt;
        if (p.grab) p.grabT += dt;
      }
      if (p.y <= g.h) {
        p.y = g.h;
        p.gv = 0; p.skipGa = 3;
        if (p.crashT <= 0) land(w, ev); else p.air = false;
        p.vy = (g.h - p.y) / dt;
        p.ramp = g.ramp; p.rampT = g.t;
      }
    }
    p.land = Math.max(0, p.land - dt * 2.2);

    // benda
    const above = p.y - terrainH(c, p.x, p.s);
    forNear(w, p.s, 4, (o) => {
      if (o.gone) return;
      const dx = o.x - p.x, ds = o.s - p.s;
      if (o.t === "crystal") {
        const dy = o.hy - above;
        if (dx * dx + ds * ds < 1.5 * 1.5 && Math.abs(dy) < 1.6) {
          o.gone = true; w.stats.crystals++;
          addCombo(w, 0.5, ev);
          const got = award(w, 25, ev);
          mission(w, "crystals", 1, false, ev);
          ev.push({ t: "crystal", pts: got, o });
        }
        return;
      }
      if (o.t === "tree" || o.t === "pine2" || o.t === "rock") {
        const d = Math.hypot(dx, ds);
        const hit = d < o.r + K.R;
        if (hit && p.crashT <= 0 && above < o.h * 0.85) { crash(w, o.t === "rock" ? "rock" : "tree", ev); o.hitT = w.time; return; }
        if (!o.nearDone && prevS < o.s && p.s >= o.s && d < o.r + K.R + 1.5 && p.crashT <= 0 && !o.edge) {
          o.nearDone = true; w.stats.near++;
          addCombo(w, 1, ev);
          const got = award(w, 50, ev);
          mission(w, "near", 1, false, ev);
          ev.push({ t: "near", pts: got });
        }
        return;
      }
      if (o.t === "flagL" && !o.done && prevS < o.s && p.s >= o.s) {
        let R = null;
        forNear(w, o.s, 0.01, (q) => { if (q.t === "flagR" && q.gate === o.gate) R = q; });
        if (R) {
          const t = (o.s - prevS) / Math.max(1e-6, p.s - prevS);
          const xc = prevX + (p.x - prevX) * t;
          if (xc > o.x && xc < R.x && p.crashT <= 0) {
            o.done = R.done = true; w.stats.gates++;
            addCombo(w, 1, ev);
            const got = award(w, 75, ev);
            mission(w, "gates", 1, false, ev);
            ev.push({ t: "gate", pts: got });
          }
        }
      }
    });

    // skor jarak, kombo, kecepatan
    const gained = Math.max(0, p.s - prevS);
    w.distPts += gained;
    if (w.distPts >= 1) { const k = Math.floor(w.distPts); w.score += k; w.distPts -= k; }
    if (w.comboT > 0) { w.comboT -= dt; if (w.comboT <= 0) { w.combo = 0; w.mult = 1; } }
    const kmh = p.v * 3.6 * 0.95;
    if (kmh > w.stats.topSpeed) w.stats.topSpeed = kmh;
    if (kmh >= 100) mission(w, "speed", 1, true, ev);
    mission(w, "dist", Math.floor(p.s), true, ev);

    // longsor / waktu
    if (w.mode === "sprint") {
      w.left -= dt;
      if (w.left <= 0) { w.left = 0; w.over = true; w.overWhy = "time"; ev.push({ t: "over", why: "time" }); }
    } else if (w.aval.on) {
      const a = w.aval;
      a.v = 14 + Math.min(9, p.s / 700) + (w.time < 4 ? -10 : 0);
      a.s += Math.max(0, a.v) * dt;
      if (p.s - a.s > K.AV_GAPMAX) a.s = p.s - K.AV_GAPMAX;
      if (p.s - a.s <= 0) { w.over = true; w.overWhy = "avalanche"; ev.push({ t: "over", why: "avalanche" }); }
    }
    void diffV;
  }

  // ---------- AI demo (juga dipakai uji) ----------
  function autoPilot(w, skill) {
    const p = w.player, c = w.course;
    skill = skill == null ? 1 : skill;
    // pilih arah: hindari pohon/batu, dekati kristal & landasan
    let best = 0, bestV = -1e9;
    for (let k = -6; k <= 6; k++) {
      const hd = k * 0.12;
      let val = -Math.abs(hd) * 2;
      for (let t = 0.2; t <= 1.6; t += 0.2) {
        const x = p.x + Math.sin(hd) * p.v * t, s = p.s + Math.cos(hd) * p.v * t;
        const u = x - centerX(c, s);
        if (Math.abs(u) > K.PISTE - 4) val -= (Math.abs(u) - K.PISTE + 4) * 6;
        forNear(w, s, 3, (o) => {
          const d = Math.hypot(o.x - x, o.s - s);
          if ((o.t === "tree" || o.t === "pine2" || o.t === "rock") && d < o.r + 2.2) val -= 90 / t;
          else if (o.t === "crystal" && !o.gone && !o.air && d < 2) val += 6;
          else if (o.t === "ramp" && Math.abs(o.x - x) < o.wid * 0.35 && d < 5) val += 12;
        });
      }
      if (val > bestV) { bestV = val; best = hd; }
    }
    const steer = Math.max(-1, Math.min(1, (best - p.head) * 3));
    const inp = { steer, pitch: 0, tuck: Math.abs(steer) < 0.3 && p.v < 30, jump: false, jumpPressed: false };
    if (p.air && skill > 0.5 && p.airT > 0.16) {
      // trik: putar sampai 360 bila waktu cukup
      const remain = timeToLand(w);
      inp.steer = remain > 0.45 && Math.abs(p.spin) < 2 * Math.PI - 0.3 ? 1 : (Math.abs(p.spin) % Math.PI > 0.4 && remain > 0.12 ? 1 : 0);
      inp.jump = remain > 0.3;
    }
    if (!p.air && p.ramp && p.rampT > 0.75) inp.jumpPressed = true;
    return inp;
  }
  function timeToLand(w) {
    const p = w.player;
    let y = p.y, vy = p.vy, x = p.x, s = p.s, t = 0;
    for (; t < 4; t += 1 / 30) {
      vy -= K.G / 30; y += vy / 30; x += Math.sin(p.head) * p.v / 30; s += Math.cos(p.head) * p.v / 30;
      if (y <= terrainH(w.course, x, s)) break;
    }
    return t;
  }

  root.LERENG = { K, mulberry, vnoise, hash2, createCourse, centerX, terrainH, rampLift, genChunk, createWorld, ensureChunks, forNear, groundAt, courseDir, step, autoPilot, timeToLand, MISSIONS, pickMissions, describeTrick };
})(typeof window !== "undefined" ? window : globalThis);
