// Kelok Tenang — logika murni (tanpa three.js, tanpa DOM).
// Jalan, bioma, medan, palet langit, dan fisika mobil ada di sini supaya bisa diuji dengan node.
(function (root) {
  "use strict";

  // ---------- acak & noise ----------
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hash2(x, y, seed) {
    let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  function smoothstep(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function noise1(x, seed) {
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    return lerp(hash2(i, 7, seed), hash2(i + 1, 7, seed), u) * 2 - 1;
  }
  function noise2(x, y, seed) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed), b = hash2(ix + 1, iy, seed);
    const c = hash2(ix, iy + 1, seed), d = hash2(ix + 1, iy + 1, seed);
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uy) * 2 - 1;
  }
  function fbm2(x, y, seed, oct) {
    let s = 0, amp = 0.5, f = 1, norm = 0;
    for (let i = 0; i < (oct || 4); i++) {
      s += amp * noise2(x * f, y * f, seed + i * 101);
      norm += amp; amp *= 0.5; f *= 2.03;
    }
    return s / norm;
  }

  // ---------- bioma ----------
  const MEADOW = 0, COAST = 1, SNOW = 2;
  const BIOME_NAMES = ["Bukit Bunga", "Pesisir", "Padang Salju"];
  const BIOME_SEQ = [MEADOW, COAST, MEADOW, SNOW];
  const BLEND = 800; // panjang peralihan antarbioma (m)

  // ---------- jalan ----------
  const STEP = 2;          // jarak antarsampel jalan (m)
  const ROAD_HALF = 3.6;   // setengah lebar aspal
  const FLAT_ZONE = 7;     // medan rata di kiri-kanan jalan
  const LANE = -1.8;       // lajur kiri (lalu lintas kiri, seperti di Indonesia)
  const SEA_Y = 0;

  function Road(seed) {
    this.seed = seed >>> 0;
    const r = mulberry32(this.seed ^ 0x9e3779b9);
    this.p = [r() * 6.283, r() * 6.283, r() * 6.283, r() * 6.283];
    this.sections = []; // {start, len, biome}
    for (let i = 0; i < 4; i++) this._addSection();
    // sampel
    this.s0 = 0; this.s = []; this.x = []; this.y = []; this.z = []; this.th = [];
    const th0 = this.heading(0);
    this._push(0, 0, this.elev(0), 0, th0);
  }
  Road.prototype._addSection = function () {
    const n = this.sections.length;
    const start = n ? this.sections[n - 1].start + this.sections[n - 1].len : -300;
    const len = 1700 + 900 * hash2(n, 3, this.seed);
    this.sections.push({ start: start, len: len, biome: BIOME_SEQ[n % BIOME_SEQ.length] });
  };
  // bobot bioma pada jarak s → [meadow, coast, snow]
  Road.prototype.biome = function (s, out) {
    const w = out || [0, 0, 0];
    w[0] = w[1] = w[2] = 0;
    while (this.sections[this.sections.length - 1].start < s + 4000) this._addSection();
    const secs = this.sections;
    // cari bagian (bagian tidak pernah dihapus, tapi pencarian biner tetap murah)
    let lo = 0, hi = secs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (secs[mid].start <= s) lo = mid; else hi = mid - 1;
    }
    const cur = secs[lo], next = secs[lo + 1];
    const endBlend = cur.start + cur.len;
    const t = smoothstep(endBlend - BLEND, endBlend, s);
    w[cur.biome] += 1 - t;
    w[next.biome] += t;
    return w;
  };
  Road.prototype.biomeIndexAt = function (s) {
    const w = this.biome(s);
    return w[0] >= w[1] && w[0] >= w[2] ? 0 : w[1] >= w[2] ? 1 : 2;
  };
  // arah jalan (rad, 0 = +z, positif = belok ke kiri pengemudi / ke +x). Dibatasi ±1.08 rad.
  Road.prototype.heading = function (s) {
    const p = this.p;
    const h = 0.5 * Math.sin(s / 330 + p[0]) + 0.3 * Math.sin(s / 141 + p[1]) +
      0.16 * noise1(s / 95 + p[2], this.seed + 17) + 0.1 * Math.sin(s / 61 + p[3]);
    return clamp(h, -1.08, 1.08);
  };
  const BASE = [18, 6.5, 46], AMP = [9, 1.6, 13], SCALE = [330, 300, 380];
  Road.prototype.elev = function (s) {
    const w = this.biome(s);
    let y = 0;
    for (let b = 0; b < 3; b++) {
      if (w[b] <= 0) continue;
      y += w[b] * (BASE[b] + AMP[b] * noise1(s / SCALE[b], this.seed + 31 + b));
    }
    return y;
  };
  Road.prototype._push = function (s, x, y, z, th) {
    this.s.push(s); this.x.push(x); this.y.push(y); this.z.push(z); this.th.push(th);
  };
  Road.prototype.last = function () { return this.s[this.s.length - 1]; };
  Road.prototype.first = function () { return this.s[0]; };
  // pastikan sampel tersedia sampai jarak sEnd
  Road.prototype.ensure = function (sEnd) {
    let n = this.s.length - 1;
    while (this.s[n] < sEnd) {
      const s = this.s[n], th = this.th[n];
      const s1 = s + STEP;
      const th1 = this.heading(s1);
      const thm = (th + th1) * 0.5;
      this._push(s1, this.x[n] + Math.sin(thm) * STEP, this.elev(s1), this.z[n] + Math.cos(thm) * STEP, th1);
      n++;
    }
  };
  // buang sampel sebelum sStart (tetap simpan minimal 2)
  Road.prototype.trim = function (sStart) {
    let k = 0;
    while (k < this.s.length - 2 && this.s[k + 1] < sStart) k++;
    if (k > 200) {
      for (const a of [this.s, this.x, this.y, this.z, this.th]) a.splice(0, k);
    }
  };
  Road.prototype._idx = function (s) {
    const f = (s - this.s[0]) / STEP;
    const i = clamp(Math.floor(f), 0, this.s.length - 2);
    return [i, clamp(f - i, 0, 1)];
  };
  // titik pada jalan: {x,y,z,th,k}
  Road.prototype.at = function (s, out) {
    const o = out || {};
    const [i, t] = this._idx(s);
    o.x = lerp(this.x[i], this.x[i + 1], t);
    o.y = lerp(this.y[i], this.y[i + 1], t);
    o.z = lerp(this.z[i], this.z[i + 1], t);
    o.th = lerp(this.th[i], this.th[i + 1], t);
    o.k = (this.th[i + 1] - this.th[i]) / STEP; // kelengkungan, positif = belok kiri
    o.grade = (this.y[i + 1] - this.y[i]) / STEP;
    return o;
  };
  // untuk titik dunia (x,z): jarak s kaki tegak lurus, jarak lateral d (positif = kanan pengemudi), tinggi jalan
  Road.prototype.lateral = function (x, z, out) {
    const o = out || {};
    const Z = this.z;
    let lo = 0, hi = Z.length - 1;
    if (z <= Z[0]) hi = 0;
    else if (z >= Z[hi]) lo = hi;
    else {
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (Z[mid] <= z) lo = mid; else hi = mid;
      }
    }
    let i = Math.min(lo, Z.length - 2), t = 0;
    const dz = Z[i + 1] - Z[i];
    if (dz > 1e-6) t = clamp((z - Z[i]) / dz, 0, 1);
    if (z < Z[0]) t = 0; else if (z > Z[Z.length - 1]) t = 1;
    const th = lerp(this.th[i], this.th[i + 1], t);
    const rx = lerp(this.x[i], this.x[i + 1], t);
    const dx = x - rx;
    const c = Math.cos(th), sn = Math.sin(th);
    o.d = -dx * c;                              // kanan = -x saat heading 0
    o.s = lerp(this.s[i], this.s[i + 1], t) + dx * sn;
    const [j, u] = this._idx(o.s);
    o.y = lerp(this.y[j], this.y[j + 1], u);
    o.th = th;
    return o;
  };

  // ---------- medan ----------
  const _lat = {}, _w = [0, 0, 0];
  // tinggi medan di (x,z). info opsional diisi {d, s, w, roadY}
  function terrainHeight(road, x, z, info) {
    return terrainHeightL(road, x, z, road.lateral(x, z, _lat), info);
  }
  // sama, tetapi letak terhadap jalan (s, d, y, th) sudah diketahui, misalnya untuk rumput yang ditaruh per jarak s
  function terrainHeightL(road, x, z, L, info) {
    const w = road.biome(L.s, info ? (info.w || (info.w = [0, 0, 0])) : _w);
    const ad = Math.abs(L.d);
    const seed = road.seed;
    const base = L.y - 0.35;
    let h = 0;
    if (w[0] > 0) { // bukit bunga: bukit landai bergelombang
      const hill = 7 + 24 * (0.5 + 0.5 * fbm2(x / 170, z / 170, seed + 5, 4));
      const roll = 3.5 * fbm2(x / 55, z / 55, seed + 9, 3);
      h += w[0] * (smoothstep(FLAT_ZONE, 70, ad) * hill + smoothstep(FLAT_ZONE, 32, ad) * roll);
    }
    if (w[1] > 0) { // pesisir: kiri turun ke laut, kanan tebing berumput
      let v;
      if (L.d < 0) {
        const drop = L.y - SEA_Y + 7;
        v = -smoothstep(FLAT_ZONE + 2, 52, ad) * drop - smoothstep(60, 220, ad) * 10 +
          smoothstep(FLAT_ZONE, 30, ad) * 1.2 * fbm2(x / 30, z / 30, seed + 13, 2);
      } else {
        v = smoothstep(FLAT_ZONE, 80, ad) * (10 + 30 * (0.5 + 0.5 * fbm2(x / 120, z / 120, seed + 15, 4))) +
          smoothstep(FLAT_ZONE, 30, ad) * 2 * fbm2(x / 40, z / 40, seed + 19, 3);
      }
      h += w[1] * v;
    }
    if (w[2] > 0) { // salju: lereng gunung di kedua sisi
      const ridge = 1 - Math.abs(fbm2(x / 210, z / 210, seed + 23, 4));
      const mt = 8 + 48 * ridge * ridge;
      h += w[2] * (smoothstep(FLAT_ZONE + 8, 150, ad) * mt + smoothstep(FLAT_ZONE, 40, ad) * 2.5 * (0.6 + fbm2(x / 45, z / 45, seed + 29, 3)));
    }
    if (info) { info.d = L.d; info.s = L.s; info.roadY = L.y; info.th = L.th; }
    return base + h;
  }

  // warna medan (linear 0..1, ruang sRGB) untuk satu muka
  const C = {
    grassA: [0.47, 0.70, 0.33], grassB: [0.62, 0.78, 0.36], grassC: [0.35, 0.58, 0.30],
    meadowPink: [0.93, 0.62, 0.74], meadowGold: [0.96, 0.84, 0.42], meadowLilac: [0.72, 0.62, 0.92],
    shoulder: [0.63, 0.60, 0.50], sand: [0.91, 0.83, 0.62], wetSand: [0.74, 0.66, 0.50],
    seaFloor: [0.42, 0.55, 0.55], cliff: [0.52, 0.60, 0.40], rock: [0.55, 0.55, 0.58],
    snow: [0.94, 0.96, 1.0], snowShade: [0.82, 0.88, 0.98], snowShoulder: [0.86, 0.89, 0.94]
  };
  function mix3(o, a, b, t) { o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; o[2] = a[2] + (b[2] - a[2]) * t; return o; }
  const _c1 = [0, 0, 0], _c2 = [0, 0, 0], _c3 = [0, 0, 0];
  // steep: 0 datar .. 1 curam
  function terrainColor(road, x, z, h, steep, info, out) {
    const o = out || [0, 0, 0];
    const w = info.w, ad = Math.abs(info.d), seed = road.seed;
    const n = noise2(x / 23, z / 23, seed + 41), n2 = hash2(Math.floor(x * 0.9), Math.floor(z * 0.9), seed + 43);
    o[0] = o[1] = o[2] = 0;
    // bukit bunga
    if (w[0] > 0) {
      mix3(_c1, C.grassA, n > 0 ? C.grassB : C.grassC, Math.abs(n));
      const field = noise2(x / 60, z / 60, seed + 47);
      if (field > 0.35 && ad > 12) {
        const pick = n2 < 0.4 ? C.meadowPink : n2 < 0.75 ? C.meadowGold : C.meadowLilac;
        mix3(_c1, _c1, pick, smoothstep(0.35, 0.7, field) * 0.55);
      }
      if (ad < FLAT_ZONE + 1) mix3(_c1, _c1, C.shoulder, 0.75);
      o[0] += w[0] * _c1[0]; o[1] += w[0] * _c1[1]; o[2] += w[0] * _c1[2];
    }
    // pesisir
    if (w[1] > 0) {
      if (h < SEA_Y - 0.8) mix3(_c2, C.wetSand, C.seaFloor, smoothstep(-0.8, -5, h - SEA_Y));
      else if (h < SEA_Y + 2.6 && info.d < 0) mix3(_c2, C.sand, C.wetSand, smoothstep(1.5, -0.5, h - SEA_Y) * 0.7);
      else mix3(_c2, C.grassB, C.cliff, clamp(steep * 1.6, 0, 1) * 0.8 + 0.1 * n);
      if (steep > 0.6 && h > SEA_Y + 3) mix3(_c2, _c2, C.rock, smoothstep(0.6, 0.9, steep));
      if (ad < FLAT_ZONE + 1) mix3(_c2, _c2, C.shoulder, 0.7);
      o[0] += w[1] * _c2[0]; o[1] += w[1] * _c2[1]; o[2] += w[1] * _c2[2];
    }
    // salju
    if (w[2] > 0) {
      mix3(_c3, C.snow, C.snowShade, clamp(0.5 + 0.5 * n, 0, 1) * 0.6);
      if (steep > 0.6) mix3(_c3, _c3, C.rock, smoothstep(0.6, 0.9, steep) * 0.8);
      if (ad < FLAT_ZONE + 1) mix3(_c3, _c3, C.snowShoulder, 0.8);
      o[0] += w[2] * _c3[0]; o[1] += w[2] * _c3[1]; o[2] += w[2] * _c3[2];
    }
    // sedikit variasi per muka supaya tampak low-poly
    const j = 0.94 + 0.08 * n2;
    o[0] *= j; o[1] *= j; o[2] *= j;
    return o;
  }

  // ---------- langit & waktu ----------
  // t ∈ [0,1): siklus penuh. Dimulai sore keemasan, lewat senja, lalu malam, fajar, dan kembali.
  const SKY_KEYS = [
    { t: 0.00, top: "#5f9fdc", hor: "#ffe0ae", sun: "#ffe4bf", sI: 2.5, el: 24, hs: "#d4e6ff", hg: "#a99a78", hI: 1.15, night: 0, cloud: "#fff4e4", label: "Sore" },
    { t: 0.15, top: "#6c86c8", hor: "#ffb777", sun: "#ffb46f", sI: 2.2, el: 10, hs: "#e0d4ff", hg: "#a58868", hI: 1.0, night: 0, cloud: "#ffd4b2", label: "Sore" },
    { t: 0.25, top: "#4a4f99", hor: "#ff8c63", sun: "#ff7e4c", sI: 1.5, el: 2, hs: "#c9a6d8", hg: "#7a5c60", hI: 0.85, night: 0.12, cloud: "#ff9d8d", label: "Senja" },
    { t: 0.33, top: "#272b64", hor: "#b0637f", sun: "#c46a7c", sI: 0.45, el: -5, hs: "#7c6aa8", hg: "#3e3550", hI: 0.6, night: 0.55, cloud: "#8e6b9b", label: "Petang" },
    { t: 0.41, top: "#0a0e2c", hor: "#252e5d", sun: "#8ea0d8", sI: 0.42, el: -20, hs: "#4a5a9a", hg: "#1c1f33", hI: 0.42, night: 1, cloud: "#343b68", label: "Malam" },
    { t: 0.72, top: "#0a0e2c", hor: "#252e5d", sun: "#8ea0d8", sI: 0.42, el: -20, hs: "#4a5a9a", hg: "#1c1f33", hI: 0.42, night: 1, cloud: "#343b68", label: "Malam" },
    { t: 0.81, top: "#1e295d", hor: "#6a679f", sun: "#b6a2c8", sI: 0.5, el: -6, hs: "#6b75ad", hg: "#2e2d45", hI: 0.55, night: 0.65, cloud: "#6c6693", label: "Fajar" },
    { t: 0.88, top: "#4c6bb0", hor: "#f5b2a2", sun: "#ffc8a6", sI: 1.4, el: 4, hs: "#c6c4ec", hg: "#8a7a70", hI: 0.85, night: 0.15, cloud: "#ffd0c6", label: "Fajar" },
    { t: 0.95, top: "#5b97d4", hor: "#ffd9b0", sun: "#ffe0bc", sI: 2.3, el: 17, hs: "#d3e4ff", hg: "#a59878", hI: 1.1, night: 0, cloud: "#fff0de", label: "Pagi" },
    { t: 1.00, top: "#5f9fdc", hor: "#ffe0ae", sun: "#ffe4bf", sI: 2.5, el: 24, hs: "#d4e6ff", hg: "#a99a78", hI: 1.15, night: 0, cloud: "#fff4e4", label: "Sore" }
  ];
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
  const SKY_RGB = SKY_KEYS.map(k => ({ top: hexRgb(k.top), hor: hexRgb(k.hor), sun: hexRgb(k.sun), hs: hexRgb(k.hs), hg: hexRgb(k.hg), cloud: hexRgb(k.cloud) }));
  // hasil warna dalam sRGB 0..1
  function skyAt(t, out) {
    const o = out || { top: [0, 0, 0], hor: [0, 0, 0], sun: [0, 0, 0], hs: [0, 0, 0], hg: [0, 0, 0], cloud: [0, 0, 0] };
    t = ((t % 1) + 1) % 1;
    let i = 0;
    while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1].t <= t) i++;
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1];
    const u = smoothstep(0, 1, (t - a.t) / Math.max(1e-6, b.t - a.t));
    const A = SKY_RGB[i], B = SKY_RGB[i + 1];
    for (const key of ["top", "hor", "sun", "hs", "hg", "cloud"]) mix3(o[key], A[key], B[key], u);
    o.sI = lerp(a.sI, b.sI, u);
    o.hI = lerp(a.hI, b.hI, u);
    o.el = lerp(a.el, b.el, u);
    o.night = lerp(a.night, b.night, u);
    o.label = u < 0.5 ? a.label : b.label;
    return o;
  }

  // ---------- mobil ----------
  const WHEELBASE = 2.4;
  const V_MAX = 30;            // m/s (108 km/j)
  const CRUISE_DEFAULT = 16.7; // 60 km/j
  function newCar() {
    return { s: 30, lat: LANE, psi: 0, v: 0, delta: 0, cruise: false, cruiseV: CRUISE_DEFAULT, offroad: false, odo: 0, yawRate: 0, accel: 0 };
  }
  function maxSteer(v) { return 0.24 / (1 + v / 4.5); }
  const _p = {};
  // input: {steer:-1..1 (kanan +), throttle:0..1, brake:0..1}
  function stepCar(car, input, road, dt) {
    const P = road.at(car.s, _p);
    const k = P.k;
    const v = car.v;
    // kemudi
    const ff = Math.atan(WHEELBASE * k); // ikut lengkung jalan
    let target;
    if (car.cruise && Math.abs(input.steer) < 0.05) {
      const psiDes = clamp(0.11 * (car.lat - LANE), -0.16, 0.16);
      target = ff + clamp((1.6 / (1 + v / 14)) * (psiDes - car.psi), -0.3, 0.3);
    } else if (Math.abs(input.steer) < 0.05) {
      // tanpa input: mobil pelan-pelan lurus kembali searah jalan (tidak kembali ke lajur)
      target = ff - clamp(WHEELBASE / (1.6 * Math.max(v, 3)) * car.psi, -0.2, 0.2);
    } else {
      target = ff - input.steer * maxSteer(v);
    }
    const rate = car.cruise ? 1.2 : 0.9;
    car.delta += clamp(target - car.delta, -rate * dt, rate * dt);
    // kecepatan
    let a;
    if (car.cruise) {
      a = clamp(1.4 * (car.cruiseV - v), -4, 2.4);
      if (input.brake > 0) a = -7 * input.brake;
    } else {
      if (input.throttle > 0) a = 3.2 * input.throttle * (1 - v / V_MAX);
      else a = -0.18 - 0.0009 * v * v;
      if (input.brake > 0) a = -7 * input.brake;
    }
    car.offroad = Math.abs(car.lat) > ROAD_HALF + 1.1;
    if (car.offroad && v > 9) a -= 2.2;
    car.accel = a;
    car.v = clamp(v + a * dt, 0, V_MAX);
    // gerak
    const vv = (v + car.v) * 0.5;
    const ds = vv * Math.cos(car.psi) / Math.max(0.2, 1 + k * car.lat);
    const yaw = vv * Math.tan(car.delta) / WHEELBASE;
    car.yawRate = yaw;
    car.s += ds * dt;
    car.lat += -vv * Math.sin(car.psi) * dt;
    car.psi += (yaw - k * ds) * dt;
    car.odo += vv * dt;
    // pagar lembut: tidak bisa keluar terlalu jauh dari jalan
    const LIM = 10.5;
    if (Math.abs(car.lat) > LIM) {
      const sgn = Math.sign(car.lat);
      car.lat = sgn * LIM;
      // arahkan kembali sejajar jalan
      if (sgn * -Math.sin(car.psi) > 0) car.psi *= 0.5;
      car.v *= 0.985;
    }
    car.psi = clamp(car.psi, -0.9, 0.9);
    return car;
  }

  root.KelokCore = {
    mulberry32, hash2, noise1, noise2, fbm2, clamp, lerp, smoothstep,
    Road, STEP, ROAD_HALF, TILE: 128, TILE_RES: 32, TILE_RES_FAR: 16, FLAT_ZONE, LANE, SEA_Y, BIOME_NAMES, MEADOW, COAST, SNOW,
    terrainHeight, terrainHeightL, terrainColor, skyAt, SKY_KEYS, hexRgb,
    newCar, stepCar, maxSteer, V_MAX, CRUISE_DEFAULT, WHEELBASE
  };
})(typeof window !== "undefined" ? window : globalThis);
