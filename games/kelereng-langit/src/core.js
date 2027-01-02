/* Kelereng Langit: logika murni (fisika bola, lintasan, level, bot). Tanpa DOM dan tanpa three.js. */
(function (root) {
  "use strict";

  const K = {
    R: 0.5,          // jari-jari kelereng (m)
    G: 22,           // gravitasi
    ACC: 21,         // percepatan dari masukan di tanah
    DRAG: 1.75,      // gesek relatif terhadap permukaan (batas laju ~12 m/dtk)
    AIR: 0.34,       // porsi kendali di udara
    JUMP: 7.8,       // laju lompat
    COYOTE: 0.13,    // waktu tenggang lompat sesudah lepas dari tepi
    STEP: 1 / 120,
    BOOST: 18,       // laju papan dorong
    PAD: 14.5,       // laju naik papan pegas
    BUMP: 8.5,       // tendangan jamur pantul
    MAXV: 34,
    SLAB: 1.0,       // tebal lempeng lintasan
    RAIL_H: 0.62,
    RAIL_T: 0.34
  };

  // ---------- util ----------
  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const fwd = (h) => [Math.sin(h), 0, Math.cos(h)];
  const leftv = (h) => [Math.cos(h), 0, -Math.sin(h)];
  // matriks 3x3 kolom: sumbu lokal x (kiri), y (atas), z (depan) dalam dunia
  function basis(h, pitch, roll) {
    const sh = Math.sin(h), ch = Math.cos(h), sa = Math.sin(pitch || 0), ca = Math.cos(pitch || 0);
    let X = [ch, 0, -sh], Y = [-sh * sa, ca, -ch * sa], Z = [sh * ca, sa, ch * ca];
    if (roll) {
      const sr = Math.sin(roll), cr = Math.cos(roll);
      const X2 = [X[0] * cr + Y[0] * sr, X[1] * cr + Y[1] * sr, X[2] * cr + Y[2] * sr];
      const Y2 = [Y[0] * cr - X[0] * sr, Y[1] * cr - X[1] * sr, Y[2] * cr - X[2] * sr];
      X = X2; Y = Y2;
    }
    return [X[0], X[1], X[2], Y[0], Y[1], Y[2], Z[0], Z[1], Z[2]];
  }
  function yawBasis(y) { return basis(y, 0, 0); }

  // ---------- pembangun lintasan ----------
  // Penyu berjalan di permukaan atas lintasan. h = arah hadap (0 = +z). Belok kanan = h berkurang.
  function Builder(opts) {
    this.x = 0; this.y = 0; this.z = 0; this.h = 0;
    this.W = (opts && opts.W) || 4.6;
    this.cols = []; this.path = []; this.gems = []; this.cps = []; this.marks = [];
    this.dist = 0; this.nid = 0;
    this.rand = mulberry((opts && opts.seed) || 1);
    this.spawn = null; this.goal = null;
  }
  const B = Builder.prototype;
  B.addCol = function (c) {
    c.id = this.nid++;
    if (!c.R) c.R = yawBasis(0);
    c.c0 = c.c.slice(); c.R0 = c.R.slice();
    c.cur = { c: c.c.slice(), R: c.R.slice(), v: [0, 0, 0], w: 0 };
    c.br = c.type === "cyl" ? Math.hypot(c.r, c.hh) : Math.hypot(c.hx, c.hy, c.hz);
    if (c.motion && c.motion.type === "lerp") c.br += Math.hypot(c.motion.b[0] - c.motion.a[0], c.motion.b[1] - c.motion.a[1], c.motion.b[2] - c.motion.a[2]);
    c.dyn = !!c.motion || c.role === "crumble";
    this.cols.push(c);
    return c;
  };
  B.pt = function (extra) {
    const p = Object.assign({ x: this.x, y: this.y, z: this.z, h: this.h, w: this.W, speed: 9.5, d: this.dist }, extra || {});
    this.path.push(p);
    return p;
  };
  // lempeng datar/miring dari posisi penyu sepanjang L, naik rise
  B.slab = function (L, W, rise, o) {
    o = o || {};
    const h = this.h, f = fwd(h), pitch = Math.atan2(rise || 0, L);
    const R = basis(h, pitch, 0);
    const mx = this.x + f[0] * L / 2, my = this.y + (rise || 0) / 2, mz = this.z + f[2] * L / 2;
    const hy = K.SLAB / 2, len = Math.hypot(L, rise || 0);
    const c = [mx - R[3] * hy, my - R[4] * hy, mz - R[5] * hy];
    return this.addCol({ type: "box", role: o.role || "floor", hx: W / 2, hy, hz: len / 2 + (o.ext == null ? 0.03 : o.ext), c, R, d0: this.dist, skin: o.skin });
  };
  B.rails = function (L, W, rise, side, o) {
    o = o || {};
    const h = this.h, f = fwd(h), l = leftv(h), pitch = Math.atan2(rise || 0, L);
    const R = basis(h, pitch, 0);
    const len = Math.hypot(L, rise || 0);
    const off = W / 2 - K.RAIL_T / 2;
    for (const s of side === "both" || !side ? [1, -1] : side === "left" ? [1] : [-1]) {
      const mx = this.x + f[0] * L / 2 + l[0] * off * s, mz = this.z + f[2] * L / 2 + l[2] * off * s, my = this.y + (rise || 0) / 2;
      const c = [mx + R[3] * K.RAIL_H / 2, my + R[4] * K.RAIL_H / 2, mz + R[5] * K.RAIL_H / 2];
      this.addCol({ type: "box", role: "rail", hx: K.RAIL_T / 2, hy: K.RAIL_H / 2, hz: len / 2 + (o.ext || 0.02), c, R });
    }
  };
  B.advance = function (L, rise) {
    const f = fwd(this.h);
    this.x += f[0] * L; this.z += f[2] * L; this.y += rise || 0; this.dist += Math.hypot(L, rise || 0);
  };
  // permata di sepanjang L ke depan (belum maju)
  B.gemsAlong = function (L, n, pattern, rise, lift) {
    const f = fwd(this.h), l = leftv(this.h);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      let lat = 0;
      if (pattern === "zig") lat = (i % 2 ? -1 : 1) * Math.min(1.3, this.W / 2 - 1);
      else if (pattern === "wave") lat = Math.sin(t * Math.PI * 2) * Math.min(1.4, this.W / 2 - 1);
      else if (typeof pattern === "number") lat = pattern;
      const x = this.x + f[0] * L * t + l[0] * lat, z = this.z + f[2] * L * t + l[2] * lat, y = this.y + (rise || 0) * t + 0.75 + (lift || 0);
      this.gems.push({ x, y, z, id: this.gems.length });
      this.path.push({ x, y: y - 0.75, z, h: this.h, w: this.W, speed: this.gemSpeed || 9.5, d: this.dist + L * t, gem: true });
    }
  };
  B.start = function (L) {
    L = L || 7;
    this.slab(L, this.W + 1, 0, { skin: "start" });
    this.rails(L, this.W + 1, 0, "both");
    const f = fwd(this.h);
    this.spawn = { x: this.x + f[0] * 2, y: this.y + K.R + 0.02, z: this.z + f[2] * 2, h: this.h };
    this.marks.push({ type: "start", x: this.x + f[0] * 2, y: this.y, z: this.z + f[2] * 2, h: this.h });
    this.advance(L);
    this.pt();
    return this;
  };
  B.S = function (L, o) {
    o = o || {};
    const W = o.W || this.W;
    const prevW = this.W; this.W = W;
    this.slab(L, W, o.rise || 0, { role: o.role, skin: o.skin });
    if (o.rails) this.rails(L, W, o.rise || 0, o.rails === true ? "both" : o.rails);
    this.gemSpeed = o.speed; if (o.gems) this.gemsAlong(L, o.gems, o.gp, o.rise || 0); this.gemSpeed = 0;
    // titik jalur tiap ~5 m
    const n = Math.max(1, Math.round(L / 5));
    for (let i = 1; i <= n; i++) {
      const f = fwd(this.h);
      const t = i / n;
      this.path.push({ x: this.x + f[0] * L * t, y: this.y + (o.rise || 0) * t, z: this.z + f[2] * L * t, h: this.h, w: W, speed: o.speed || 9.5, d: this.dist + L * t });
    }
    this.advance(L, o.rise || 0);
    this.path.sort((a, b) => a.d - b.d);
    if (o.keepW === false) this.W = prevW;
    return this;
  };
  B.ramp = function (L, rise, o) { return this.S(L, Object.assign({}, o, { rise })); };
  // belokan: deg > 0 = ke kanan
  B.curve = function (deg, Rad, o) {
    o = o || {};
    const W = o.W || this.W; this.W = W;
    const n = Math.max(2, Math.ceil(Math.abs(deg) / 9));
    const da = (Math.abs(deg) * Math.PI / 180) / n, s = deg > 0 ? 1 : -1;
    const rise = (o.rise || 0) / n;
    const gemEvery = o.gems ? Math.max(1, Math.floor(n / o.gems)) : 0;
    let g = 0;
    for (let k = 0; k < n; k++) {
      const hm = this.h - s * da / 2;
      const ch = 2 * Rad * Math.sin(da / 2);
      const outer = 2 * (Rad + W / 2) * Math.sin(da / 2);
      const h0 = this.h; this.h = hm;
      const pitch = Math.atan2(rise, ch);
      const R = basis(hm, pitch, 0);
      const f = fwd(hm), l = leftv(hm);
      const mx = this.x + f[0] * ch / 2, mz = this.z + f[2] * ch / 2, my = this.y + rise / 2;
      const hy = K.SLAB / 2;
      this.addCol({ type: "box", role: o.role || "floor", hx: W / 2, hy, hz: outer / 2 + 0.06, c: [mx - R[3] * hy, my - R[4] * hy, mz - R[5] * hy], R, d0: this.dist, skin: o.skin });
      if (o.rails) {
        for (const side of [1, -1]) {
          if (o.rails === "outer" && side !== s) continue;
          const off = W / 2 - K.RAIL_T / 2;
          const rho = Rad + side * s * off; // sisi kiri (side=1) saat belok kanan = luar
          const rl = 2 * Math.abs(rho) * Math.sin(da / 2) + 0.05;
          const lat = off * Math.cos(da / 2) * side;
          const c = [mx + l[0] * lat + R[3] * K.RAIL_H / 2, my + R[4] * K.RAIL_H / 2, mz + l[2] * lat + R[5] * K.RAIL_H / 2];
          this.addCol({ type: "box", role: "rail", hx: K.RAIL_T / 2, hy: K.RAIL_H / 2, hz: rl / 2, c, R });
        }
      }
      if (gemEvery && k % gemEvery === Math.floor(gemEvery / 2) && g < o.gems) {
        g++;
        this.gems.push({ x: mx, y: my + 0.75, z: mz, id: this.gems.length });
      }
      this.x += f[0] * ch; this.z += f[2] * ch; this.y += rise; this.dist += Math.hypot(ch, rise);
      this.h = h0 - s * da;
      this.pt({ speed: o.speed || 8.5, gem: false });
    }
    return this;
  };
  // sudut tajam 90 derajat (dir 1 = kanan, -1 = kiri)
  B.corner = function (dir, o) {
    o = o || {};
    const W = this.W, sh = this.h, f = fwd(sh);
    this.slab(W, W, 0, {});
    if (o.rails !== false) {
      this.rails(W, W, 0, dir > 0 ? "left" : "right");
      const c = [this.x + f[0] * (W - K.RAIL_T / 2), this.y + K.RAIL_H / 2, this.z + f[2] * (W - K.RAIL_T / 2)];
      this.addCol({ type: "box", role: "rail", hx: W / 2, hy: K.RAIL_H / 2, hz: K.RAIL_T / 2, c, R: yawBasis(sh) });
    }
    this.advance(W / 2);
    this.pt({ speed: 6.5 });
    this.h = sh - dir * Math.PI / 2;
    this.advance(W / 2);
    this.pt({ speed: 7.5 });
    return this;
  };
  // titik tunggu 1 m sebelum tepi
  B.ptBack = function (back, extra) {
    const f = fwd(this.h);
    return this.pt(Object.assign({ x: this.x - f[0] * back, z: this.z - f[2] * back }, extra));
  };
  B.gap = function (L, dy, o) {
    o = o || {};
    this.pt({ jump: true, speed: o.speed || 10.5 });
    this.advance(L, dy || 0);
    this.pt({ speed: 9, land: true });
    return this;
  };
  B.checkpoint = function () {
    const f = fwd(this.h);
    const cp = { x: this.x - f[0] * 1.2, y: this.y, z: this.z - f[2] * 1.2, h: this.h, w: this.W, id: this.cps.length };
    this.cps.push(cp);
    this.marks.push({ type: "cp", x: cp.x, y: cp.y, z: cp.z, h: cp.h, w: this.W, id: cp.id });
    return this;
  };
  B.finish = function (L) {
    L = L || 8;
    const W = this.W + 1.4;
    this.slab(L, W, 0, { skin: "goal" });
    this.rails(L, W, 0, "both");
    const f = fwd(this.h);
    this.goal = { x: this.x + f[0] * L * 0.6, y: this.y, z: this.z + f[2] * L * 0.6, h: this.h };
    this.path.push({ x: this.goal.x, y: this.y, z: this.goal.z, h: this.h, w: W, speed: 6, d: this.dist + L * 0.6 });
    this.advance(L);
    return this;
  };
  // platform bolak-balik menyeberangi celah L
  B.shuttle = function (L, size, T, o) {
    o = o || {};
    const f = fwd(this.h);
    const a = [this.x + f[0] * size / 2, this.y - K.SLAB / 2, this.z + f[2] * size / 2];
    const b = [this.x + f[0] * (L - size / 2), this.y - K.SLAB / 2, this.z + f[2] * (L - size / 2)];
    const col = this.addCol({ type: "box", role: "mover", hx: (o.w || size) / 2, hy: K.SLAB / 2, hz: size / 2, c: a.slice(), R: yawBasis(this.h), motion: { type: "lerp", a, b, T, p: o.p || 0 }, skin: "wood" });
    this.ptBack(1.0, { wait: { col: col.id, lo: 0, hi: 0.04 }, speed: 0 });
    this.path.push({ ride: { col: col.id, until: 0.96 }, x: 0, y: this.y, z: 0, h: this.h, w: size, speed: 3, d: this.dist + 0.1 });
    this.advance(L);
    this.pt({ speed: 7 });
    return this;
  };
  // lift naik turun setinggi H
  B.lift = function (H, size, T, o) {
    o = o || {};
    const f = fwd(this.h);
    const a = [this.x + f[0] * size / 2, this.y - K.SLAB / 2, this.z + f[2] * size / 2];
    const b = [a[0], a[1] + H, a[2]];
    const col = this.addCol({ type: "box", role: "mover", hx: size / 2, hy: K.SLAB / 2, hz: size / 2, c: a.slice(), R: yawBasis(this.h), motion: { type: "lerp", a, b, T, p: o.p || 0 }, skin: "wood" });
    this.ptBack(1.0, { wait: { col: col.id, lo: 0, hi: 0.03 }, speed: 0 });
    this.path.push({ ride: { col: col.id, until: 0.985 }, x: 0, y: this.y, z: 0, h: this.h, w: size, speed: 2, d: this.dist + 0.1 });
    this.advance(size);
    this.y += H;
    this.pt({ speed: 6 });
    return this;
  };
  // jembatan yang bergeser ke kiri-kanan di atas celah L
  B.slider = function (L, Wp, A, T, o) {
    o = o || {};
    const f = fwd(this.h), l = leftv(this.h);
    const mid = [this.x + f[0] * L / 2, this.y - K.SLAB / 2, this.z + f[2] * L / 2];
    const a = [mid[0] + l[0] * A, mid[1], mid[2] + l[2] * A], b = [mid[0] - l[0] * A, mid[1], mid[2] - l[2] * A];
    const col = this.addCol({ type: "box", role: "mover", hx: Wp / 2, hy: K.SLAB / 2, hz: L / 2 - 0.15, c: a.slice(), R: yawBasis(this.h), motion: { type: "lerp", a, b, T, p: o.p || 0 }, skin: "wood" });
    this.ptBack(1.2, { wait: { col: col.id, lo: 0.42, hi: 0.58 }, speed: 0 });
    this.path.push({ ride: { col: col.id, along: true }, x: 0, y: this.y, z: 0, h: this.h, w: Wp, speed: 10, d: this.dist + 0.2 });
    this.advance(L);
    this.pt({ speed: 8 });
    return this;
  };
  // pendorong dari samping di lintasan lurus
  B.pistons = function (n, gapL, T, o) {
    o = o || {};
    const W = this.W, depth = 1.6;
    const L = n * (depth + gapL) + gapL;
    this.slab(L, W, 0, {});
    const f = fwd(this.h), l = leftv(this.h);
    const x0 = this.x, z0 = this.z, d0 = this.dist;
    for (let i = 0; i < n; i++) {
      const along = gapL + i * (depth + gapL) + depth / 2;
      const side = i % 2 ? -1 : 1;
      const cx = x0 + f[0] * along, cz = z0 + f[2] * along;
      const yC = this.y + 0.65;
      const out = W / 2 + W / 2 + 0.2; // sembunyi di luar tepi
      const a = [cx + l[0] * out * side, yC, cz + l[2] * out * side];
      const b = [cx + l[0] * (W / 2 - 0.2) * side * 0.0, yC, cz + l[2] * (W / 2 - 0.2) * side * 0.0];
      const col = this.addCol({ type: "box", role: "piston", hx: W / 2, hy: 0.65, hz: depth / 2, c: a.slice(), R: yawBasis(this.h), motion: { type: "pulse", a, b, T, p: (o.p || 0) + i * (o.dp == null ? 0.37 : o.dp) }, skin: "piston", side });
      // rumah pendorong di luar lintasan (hiasan)
      this.marks.push({ type: "pistonHouse", x: cx + l[0] * (W + 0.2) * side, y: this.y, z: cz + l[2] * (W + 0.2) * side, h: this.h, w: W });
      const wx = x0 + f[0] * (along - depth / 2 - 0.95), wz = z0 + f[2] * (along - depth / 2 - 0.95);
      this.path.push({ x: wx, y: this.y, z: wz, h: this.h, w: W, speed: 0, d: d0 + along - depth / 2 - 0.95, waitPiston: { col: col.id, dist: depth + 2.0 } });
    }
    this.advance(L);
    this.pt({ speed: 9 });
    this.path.sort((a, b) => a.d - b.d);
    return this;
  };
  // pelataran lebar dengan palang putar di tengah
  B.sweeper = function (size, w, o) {
    o = o || {};
    const W = size;
    this.slab(size, W, 0, { skin: "plaza" });
    this.rails(size, W, 0, "both");
    const f = fwd(this.h), l = leftv(this.h);
    const pc = [this.x + f[0] * size / 2, this.y, this.z + f[2] * size / 2];
    this.addCol({ type: "cyl", role: "post", r: 0.55, hh: 0.8, c: [pc[0], this.y + 0.8, pc[2]] });
    const arm = size / 2 - K.RAIL_T - 0.15;
    const col = this.addCol({ type: "box", role: "sweeper", hx: arm, hy: 0.22, hz: 0.22, c: [pc[0], this.y + 0.42, pc[2]], R: yawBasis(0), motion: { type: "spin", pivot: [pc[0], this.y + 0.42, pc[2]], w, yaw0: o.yaw0 || 0 }, skin: "sweeper", arm });
    const lat = o.lane == null ? 2.2 : o.lane;
    const s0 = this.W;
    this.W = W;
    const pts = [[size * 0.18, lat * 0.6], [size / 2, lat], [size * 0.82, lat * 0.6]];
    for (const [al, la] of pts) {
      const x = this.x + f[0] * al + l[0] * la, z = this.z + f[2] * al + l[2] * la;
      this.path.push({ x, y: this.y, z, h: this.h, w: 2, speed: 6.5, d: this.dist + al, sweep: col.id, gem: !!o.gems });
      if (o.gems) this.gems.push({ x, y: this.y + 0.75, z, id: this.gems.length });
    }
    this.advance(size);
    this.W = s0;
    this.pt({ speed: 8 });
    return this;
  };
  // pelataran jamur pantul
  B.bumpers = function (L, W, spots, o) {
    o = o || {};
    this.slab(L, W, 0, { skin: "plaza" });
    this.rails(L, W, 0, "both");
    const f = fwd(this.h), l = leftv(this.h);
    for (const [al, la] of spots) {
      this.addCol({ type: "cyl", role: "bumper", r: 0.62, hh: 0.55, c: [this.x + f[0] * al + l[0] * la, this.y + 0.55, this.z + f[2] * al + l[2] * la] });
    }
    const gs = new Set((o.gemSpots || []).map((g) => g.join(",")));
    for (const [al, la] of (o.route || [])) {
      const x = this.x + f[0] * al + l[0] * la, z = this.z + f[2] * al + l[2] * la, gem = gs.has(al + "," + la);
      this.path.push({ x, y: this.y, z, h: this.h, w: 1.6, speed: 6, d: this.dist + al, gem });
      if (gem) this.gems.push({ x, y: this.y + 0.75, z, id: this.gems.length });
    }
    const s0 = this.W; this.W = W;
    this.advance(L);
    this.W = s0;
    this.pt({ speed: 8 });
    this.path.sort((a, b) => a.d - b.d);
    return this;
  };
  // papan pegas: lontarkan ke lempeng yang lebih tinggi
  B.springTo = function (L, dy, o) {
    o = o || {};
    const f = fwd(this.h);
    const pc = [this.x + f[0] * 1.6, this.y, this.z + f[2] * 1.6];
    this.slab(3.2, this.W, 0, {});
    const tf = (K.PAD + Math.sqrt(Math.max(0, K.PAD * K.PAD - 2 * K.G * (dy || 0)))) / K.G;
    this.addCol({ type: "cyl", role: "pad", r: 1.05, hh: 0.06, c: [pc[0], this.y + 0.02, pc[2]], dir: f, hv: (2.65 + L + 2.0) / tf });
    this.path.push({ x: pc[0], y: this.y, z: pc[2], h: this.h, w: 1.5, speed: o.speed || 6.5, d: this.dist + 1.6, pad: true });
    this.advance(3.2);
    this.advance(L, dy);
    this.pt({ speed: 8, land: true });
    return this;
  };
  // papan dorong di lintasan lurus lalu celah panjang
  B.boostGap = function (runL, gapL, dy, o) {
    o = o || {};
    this.S(runL, { rails: o.rails });
    const f = fwd(this.h);
    const pc = [this.x - f[0] * 1.8, this.y, this.z - f[2] * 1.8];
    this.addCol({ type: "box", role: "boost", hx: 1.0, hy: 0.04, hz: 1.2, c: [pc[0], this.y - 0.035, pc[2]], R: yawBasis(this.h), dir: f });
    this.pt({ jump: true, speed: 12, late: true });
    this.advance(gapL, dy || 0);
    this.pt({ speed: 9, land: true });
    return this;
  };
  B.crumbles = function (n, len, o) {
    o = o || {};
    for (let i = 0; i < n; i++) {
      const c = this.slab(len, this.W, 0, { role: "crumble", ext: -0.06 });
      c.delay = o.delay || 0.55;
      if (o.gems && i % 2 === 1) this.gemsAlong(len, 1, 0, 0);
      this.advance(len);
      this.pt({ speed: 9.5 });
    }
    return this;
  };
  B.ice = function (L, o) {
    return this.S(L, Object.assign({ role: "ice", speed: 7.5, rails: true }, o));
  };
  B.build = function (meta) {
    const lv = Object.assign({ cols: this.cols, path: this.path, gems: this.gems, cps: this.cps, marks: this.marks, spawn: this.spawn, goal: this.goal }, meta);
    let minY = Infinity;
    for (const c of this.cols) minY = Math.min(minY, c.c[1]);
    lv.minY = minY;
    return lv;
  };

  // ---------- daftar level ----------
  const LEVELS = [
    { name: "Langkah Pertama", theme: 0, par: 16, make(b) {
      b.start().S(14, { gems: 3 }).curve(70, 9, { rails: true, gems: 2 }).S(10, { gems: 2, gp: "zig" })
        .curve(-90, 8, { rails: true, gems: 2 }).checkpoint().S(8).gap(2.6).S(12, { gems: 3 }).ramp(8, 1.6, { rails: true }).S(6).finish();
    } },
    { name: "Lompat Celah", theme: 0, par: 15, make(b) {
      b.start().S(10, { gems: 2 }).gap(3.2).S(6, { gems: 1 }).gap(3.6, 0.5).S(8).curve(60, 10, { rails: true, gems: 2 }).checkpoint()
        .S(6).ramp(7, -1.5).gap(4.2, -0.6).S(6, { gems: 2, gp: "zig" }).gap(3.5).S(5, { W: 3.2 }).gap(3.5).S(8, { W: 4.6, gems: 2 }).finish();
    } },
    { name: "Titian Sempit", theme: 0, par: 18, make(b) {
      b.start().S(8).S(12, { W: 2.4, gems: 3, speed: 8 }).S(4, { W: 4.6 }).curve(-80, 7, { rails: true, gems: 2 }).checkpoint()
        .S(10, { W: 1.8, gems: 2, speed: 7 }).S(3, { W: 4.6 }).corner(1).S(3).S(14, { W: 2.2, gems: 4, gp: "wave", speed: 7.5 }).checkpoint()
        .S(4, { W: 4.6 }).curve(120, 6, { W: 3, speed: 7, gems: 3 }).S(4, { W: 4.6 }).finish();
    } },
    { name: "Papan Melayang", theme: 0, par: 38, make(b) {
      b.start().S(8, { gems: 2 }).shuttle(9, 3.2, 4.2).S(6, { gems: 2 }).checkpoint().S(4).lift(3.2, 3.4, 5).S(6, { gems: 2, rails: true })
        .curve(90, 8, { rails: true, gems: 2 }).checkpoint().S(4).slider(7, 3.6, 2.3, 6).S(6, { gems: 2 }).shuttle(10, 3, 4.6, { p: 0.3 }).S(6).finish();
    } },
    { name: "Lereng Angin", theme: 1, par: 15, make(b) {
      b.start().ramp(14, -3.2, { rails: true, gems: 3, speed: 11 }).S(6).boostGap(6, 9, -0.8).S(8, { gems: 2 }).curve(-70, 10, { rails: true, gems: 2 })
        .checkpoint().ramp(10, 2.4, { gems: 2 }).S(4).gap(4.5, -1).ramp(10, -2.5, { gems: 2, gp: "zig", speed: 11 }).boostGap(5, 9.5, 0.6).S(6, { gems: 2 }).finish();
    } },
    { name: "Palang Putar", theme: 1, par: 17, make(b) {
      b.start().S(6, { gems: 1 }).sweeper(11, 1.6, { gems: 4 }).S(8, { gems: 2 }).curve(80, 8, { rails: true, gems: 2 }).checkpoint()
        .S(5).sweeper(12, -2.0, { lane: -2.4, gems: 4, yaw0: 1 }).S(6, { W: 2.6, gems: 2 }).gap(3).S(4, { W: 4.6 }).sweeper(12, 2.4, { lane: 2.5, gems: 4 }).S(4).finish();
    } },
    { name: "Taman Pantul", theme: 1, par: 19, make(b) {
      b.start().S(6).bumpers(16, 8, [[4, 1.5], [4, -2.2], [8, 0], [12, 2.2], [12, -1.4]], { route: [[2, 0], [6, -0.2], [8, 2.6], [10, 0.4], [14, 0]], gemSpots: [[6, -0.2], [8, 2.6], [14, 0]] })
        .S(5).springTo(7, 2.6).S(6, { gems: 2 }).checkpoint().curve(-90, 7, { rails: true, gems: 2 })
        .bumpers(18, 8, [[3, -1.8], [6, 1.8], [9, -0.6], [12, 2.3], [15, -2]], { route: [[2, 0.6], [5, -1], [7.5, 0.4], [10.5, 1], [13.5, -0.4], [16, 0]], gemSpots: [[5, -1], [10.5, 1], [13.5, -0.4]] })
        .S(4).springTo(7.5, 3).S(5, { gems: 2 }).finish();
    } },
    { name: "Titian Rapuh", theme: 1, par: 22, make(b) {
      b.start().S(6).crumbles(6, 3, { gems: true }).S(5).checkpoint().ice(12, { gems: 3, gp: "zig" }).curve(90, 8, { role: "ice", rails: true, speed: 7 })
        .S(6).checkpoint().S(4).crumbles(4, 2.6, { delay: 0.45 }).gap(3).crumbles(4, 2.6, { delay: 0.45, gems: true }).S(4).checkpoint()
        .ice(8, { W: 3, rails: false, gems: 2, speed: 6.5 }).S(4, { W: 4.6 }).finish();
    } },
    { name: "Spiral Lentera", theme: 2, par: 30, make(b) {
      b.start().S(8, { gems: 2 }).curve(180, 7, { rise: 3, rails: "outer", gems: 4, speed: 8 }).S(4).checkpoint()
        .curve(-180, 7, { rise: 3, rails: "outer", gems: 4, speed: 8 }).S(4).gap(3.4, 0.6).S(4).checkpoint()
        .curve(270, 6.5, { rise: 4.5, W: 3.6, gems: 5, speed: 7.5 }).S(4, { W: 4.6 }).lift(3, 3.4, 5).S(4).finish();
    } },
    { name: "Lorong Pendorong", theme: 2, par: 35, make(b) {
      b.start().S(6, { gems: 1 }).pistons(3, 2.8, 2.8).S(6, { gems: 2 }).checkpoint().slider(8, 3.4, 2.6, 5.5).S(4)
        .corner(-1).pistons(4, 2.6, 2.5, { dp: 0.27 }).checkpoint().S(4, { gems: 2 }).slider(9, 3.2, 2.8, 5.2, { p: 0.5 }).S(4).pistons(2, 2.8, 2.3).S(4).finish();
    } },
    { name: "Lompatan Bintang", theme: 2, par: 18, make(b) {
      b.start().S(6).springTo(7, 3).S(4, { gems: 1 }).springTo(7, 3).S(6, { gems: 2 }).checkpoint().boostGap(6, 10, -1).S(5)
        .curve(90, 8, { rails: true, gems: 2 }).checkpoint().ramp(9, -2, { gems: 2 }).gap(4, -0.5).S(4, { W: 3 }).gap(4, -0.5).S(4, { W: 3, gems: 1 }).gap(4.2, 0.4)
        .S(6, { W: 4.6 }).springTo(8, 3.5).S(6, { gems: 2 }).finish();
    } },
    { name: "Puncak Langit", theme: 2, par: 43, make(b) {
      b.start().S(6, { gems: 2 }).gap(3.2).S(5).curve(-90, 7, { rails: true, gems: 2 }).shuttle(9, 3.2, 4).S(5).checkpoint()
        .sweeper(11, 1.8, { gems: 4 }).S(4).ramp(8, 2).crumbles(4, 2.8, { gems: true }).S(4).checkpoint()
        .pistons(3, 2.8, 2.6).S(5, { gems: 2 }).springTo(7, 2.8).curve(120, 7, { rise: 2, W: 3.4, rails: "outer", gems: 3 }).S(4, { W: 4.6 }).checkpoint()
        .boostGap(5, 10, -1).S(4).slider(8, 3.4, 2.4, 5.6).S(3, { W: 4.6 }).S(5, { W: 2.4, gems: 2 }).S(3, { W: 4.6 }).lift(3, 3.4, 5).S(4).finish(10);
    } }
  ];

  function buildLevel(i) {
    const def = LEVELS[i];
    const b = new Builder({ seed: 1000 + i * 17 });
    def.make(b);
    const lv = b.build({ index: i, name: def.name, theme: def.theme, par: def.par });
    return lv;
  }

  // ---------- dunia ----------
  function newWorld(lv) {
    const W = {
      lv, t: 0, run: 0, started: false, finished: false, falls: 0,
      ball: { p: [lv.spawn.x, lv.spawn.y, lv.spawn.z], v: [0, 0, 0], gT: 1, gN: [0, 1, 0], gV: [0, 0, 0], gRole: null, jumpCd: 0, lastJump: -9, air: 0 },
      cp: -1, got: new Set(), events: [], pi: 0, ghost: [], ghostT: 0,
      crumb: new Map()
    };
    for (const c of lv.cols) posCol(c, 0, W);
    return W;
  }
  function phaseOf(c, t) {
    const m = c.motion;
    return ((t / m.T + m.p) % 1 + 1) % 1;
  }
  function moverS(c, t) {
    const m = c.motion, ph = phaseOf(c, t);
    if (m.type === "lerp") return { s: (1 - Math.cos(2 * Math.PI * ph)) / 2, ds: Math.PI / m.T * Math.sin(2 * Math.PI * ph) };
    if (m.type === "pulse") {
      // keluar cepat, tahan, masuk, diam
      let s, ds;
      const e = 0.18;
      if (ph < e) { const x = ph / e; s = smooth(x); ds = 6 * x * (1 - x) / (e * m.T); }
      else if (ph < 0.36) { s = 1; ds = 0; }
      else if (ph < 0.36 + e) { const x = (ph - 0.36) / e; s = 1 - smooth(x); ds = -6 * x * (1 - x) / (e * m.T); }
      else { s = 0; ds = 0; }
      return { s, ds };
    }
    return { s: 0, ds: 0 };
  }
  function posCol(c, t, W) {
    const m = c.motion, cur = c.cur;
    if (m) {
      if (m.type === "lerp" || m.type === "pulse") {
        const { s, ds } = moverS(c, t);
        for (let k = 0; k < 3; k++) { cur.c[k] = m.a[k] + (m.b[k] - m.a[k]) * s; cur.v[k] = (m.b[k] - m.a[k]) * ds; }
      } else if (m.type === "spin") {
        const y = m.yaw0 + m.w * t;
        cur.R = yawBasis(y);
        cur.c[0] = m.pivot[0]; cur.c[1] = m.pivot[1]; cur.c[2] = m.pivot[2];
        cur.w = m.w;
        cur.yaw = y;
      }
    } else if (c.role === "crumble" && W) {
      const st = W.crumb.get(c.id);
      if (st && st.fallAt != null && W.t > st.fallAt) {
        const dt = W.t - st.fallAt;
        cur.c[1] = c.c0[1] - 0.5 * K.G * 0.6 * dt * dt;
        cur.v[1] = -K.G * 0.6 * dt;
        cur.gone = dt > 0.35;
      } else { cur.c[1] = c.c0[1]; cur.v[1] = 0; cur.gone = false; }
    }
  }
  // kecepatan permukaan di titik q
  function surfVel(c, q, out) {
    const cur = c.cur;
    out[0] = cur.v[0]; out[1] = cur.v[1]; out[2] = cur.v[2];
    if (cur.w) { const rx = q[0] - cur.c[0], rz = q[2] - cur.c[2]; out[0] += cur.w * rz; out[2] += -cur.w * rx; }
    return out;
  }
  const _n = [0, 0, 0], _q = [0, 0, 0];
  // kembalikan penetrasi (>0 bila bersentuhan), isi _n (normal menjauh dari benda) dan _q (titik kontak)
  function contact(c, p, r) {
    const cur = c.cur, C = cur.c;
    const dx = p[0] - C[0], dy = p[1] - C[1], dz = p[2] - C[2];
    if (dx * dx + dy * dy + dz * dz > (c.br + r) * (c.br + r)) return 0;
    if (c.type === "cyl") {
      const ly = clamp(dy, -c.hh, c.hh);
      const rad = Math.hypot(dx, dz);
      if (rad > c.r || Math.abs(dy) > c.hh) {
        const k = rad > c.r ? c.r / rad : 1;
        const qx = dx * k, qz = dz * k;
        const ex = dx - qx, ey = dy - ly, ez = dz - qz;
        const d = Math.hypot(ex, ey, ez);
        if (d >= r || d < 1e-9) return 0;
        _n[0] = ex / d; _n[1] = ey / d; _n[2] = ez / d;
        _q[0] = C[0] + qx; _q[1] = C[1] + ly; _q[2] = C[2] + qz;
        return r - d;
      }
      // di dalam
      const side = c.r - rad, top = c.hh - Math.abs(dy);
      if (top < side) { _n[0] = 0; _n[1] = Math.sign(dy) || 1; _n[2] = 0; _q[0] = p[0]; _q[1] = C[1] + _n[1] * c.hh; _q[2] = p[2]; return r + top; }
      const k = rad > 1e-6 ? 1 / rad : 0;
      _n[0] = dx * k || 1; _n[1] = 0; _n[2] = dz * k;
      _q[0] = C[0] + _n[0] * c.r; _q[1] = p[1]; _q[2] = C[2] + _n[2] * c.r;
      return r + side;
    }
    const R = cur.R;
    const lx = dx * R[0] + dy * R[1] + dz * R[2];
    const ly = dx * R[3] + dy * R[4] + dz * R[5];
    const lz = dx * R[6] + dy * R[7] + dz * R[8];
    const qx = clamp(lx, -c.hx, c.hx), qy = clamp(ly, -c.hy, c.hy), qz = clamp(lz, -c.hz, c.hz);
    let nx, ny, nz, pen;
    if (qx === lx && qy === ly && qz === lz) {
      const ax = c.hx - Math.abs(lx), ay = c.hy - Math.abs(ly), az = c.hz - Math.abs(lz);
      nx = ny = nz = 0;
      if (ay <= ax && ay <= az) { ny = Math.sign(ly) || 1; pen = r + ay; }
      else if (ax <= az) { nx = Math.sign(lx) || 1; pen = r + ax; }
      else { nz = Math.sign(lz) || 1; pen = r + az; }
    } else {
      const ex = lx - qx, ey = ly - qy, ez = lz - qz;
      const d = Math.sqrt(ex * ex + ey * ey + ez * ez);
      if (d >= r) return 0;
      nx = ex / d; ny = ey / d; nz = ez / d; pen = r - d;
    }
    _n[0] = R[0] * nx + R[3] * ny + R[6] * nz;
    _n[1] = R[1] * nx + R[4] * ny + R[7] * nz;
    _n[2] = R[2] * nx + R[5] * ny + R[8] * nz;
    _q[0] = C[0] + R[0] * qx + R[3] * qy + R[6] * qz;
    _q[1] = C[1] + R[1] * qx + R[4] * qy + R[7] * qz;
    _q[2] = C[2] + R[2] * qx + R[5] * qy + R[8] * qz;
    return pen;
  }

  function inBoost(c, p) {
    const C = c.cur.c, R = c.cur.R;
    const dx = p[0] - C[0], dy = p[1] - C[1], dz = p[2] - C[2];
    const lx = dx * R[0] + dy * R[1] + dz * R[2], ly = dx * R[3] + dy * R[4] + dz * R[5], lz = dx * R[6] + dy * R[7] + dz * R[8];
    return Math.abs(lx) < c.hx + 0.2 && Math.abs(lz) < c.hz + 0.2 && ly > 0 && ly < K.R + 0.35;
  }
  const _sv = [0, 0, 0];
  function step(W, inp, dt) {
    const lv = W.lv, b = W.ball, p = b.p, v = b.v;
    W.t += dt;
    if (W.started && !W.finished) W.run += dt;
    for (const c of lv.cols) if (c.dyn) posCol(c, W.t, W);
    const mag = Math.hypot(inp.x, inp.z);
    const ix = mag > 1 ? inp.x / mag : inp.x, iz = mag > 1 ? inp.z / mag : inp.z;
    if (!W.started && (mag > 0.15 || inp.jump)) W.started = true;
    const grounded = b.gT < 0.06;
    b.gT += dt;
    b.jumpCd -= dt;
    if (b.noG > 0) b.noG -= dt;
    // gravitasi
    v[1] -= K.G * dt;
    const ice = grounded && b.gRole === "ice";
    if (grounded) {
      const acc = K.ACC * (ice ? 0.32 : 1);
      // masukan diproyeksikan ke bidang tanah
      const n = b.gN;
      let ax = ix * acc, az = iz * acc, ay = 0;
      const dn = ax * n[0] + az * n[2];
      ax -= dn * n[0]; ay -= dn * n[1]; az -= dn * n[2];
      v[0] += ax * dt; v[1] += ay * dt; v[2] += az * dt;
      const drag = K.DRAG * (ice ? 0.12 : 1) * (mag < 0.1 ? 0.75 : 1) * (b.gRole === "mover" ? 2.4 : 1);
      const rx = v[0] - b.gV[0], rz = v[2] - b.gV[2];
      v[0] -= rx * drag * dt; v[2] -= rz * drag * dt;
    } else {
      v[0] += ix * K.ACC * K.AIR * dt; v[2] += iz * K.ACC * K.AIR * dt;
      v[0] *= 1 - 0.12 * dt; v[2] *= 1 - 0.12 * dt;
    }
    // lompat
    if (inp.jump && b.gT < K.COYOTE && b.jumpCd <= 0) {
      const n = b.gN;
      const vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
      if (vn < 0) { v[0] -= vn * n[0]; v[1] -= vn * n[1]; v[2] -= vn * n[2]; }
      const gvy = Math.max(0, b.gV[1]);
      v[0] += n[0] * K.JUMP * 0.3; v[2] += n[2] * K.JUMP * 0.3;
      v[1] = Math.max(v[1], 0) * 0.3 + K.JUMP * (0.7 + 0.3 * n[1]) + gvy;
      b.jumpCd = 0.3; b.gT = 1; b.lastJump = W.t; b.noG = 0.08;
      W.events.push({ type: "jump" });
    }
    const sp = Math.hypot(v[0], v[1], v[2]);
    if (sp > K.MAXV) { const k = K.MAXV / sp; v[0] *= k; v[1] *= k; v[2] *= k; }
    p[0] += v[0] * dt; p[1] += v[1] * dt; p[2] += v[2] * dt;
    // tabrakan
    let best = -1;
    for (let it = 0; it < 3; it++) {
      let any = false;
      for (const c of lv.cols) {
        if (c.cur.gone) continue;
        if (c.role === "boost") {
          if (it === 0 && inBoost(c, p)) {
            const d = c.dir, along = v[0] * d[0] + v[2] * d[2];
            if (along < K.BOOST) { v[0] += d[0] * (K.BOOST - along); v[2] += d[2] * (K.BOOST - along); W.events.push({ type: "boost", id: c.id }); }
          }
          continue;
        }
        const pen = contact(c, p, K.R);
        if (pen <= 0) continue;
        any = true;
        p[0] += _n[0] * pen; p[1] += _n[1] * pen; p[2] += _n[2] * pen;
        surfVel(c, _q, _sv);
        const rvx = v[0] - _sv[0], rvy = v[1] - _sv[1], rvz = v[2] - _sv[2];
        const vn = rvx * _n[0] + rvy * _n[1] + rvz * _n[2];
        const role = c.role;
        if (vn < 0) {
          let e = 0;
          if (role === "rail" || role === "post") e = 0.42;
          else if (role === "bumper") e = 0.7;
          else if (role === "sweeper" || role === "piston") e = 0.3;
          else if (vn < -7) e = 0.22;
          v[0] -= (1 + e) * vn * _n[0]; v[1] -= (1 + e) * vn * _n[1]; v[2] -= (1 + e) * vn * _n[2];
          if (vn < -3.5) W.events.push({ type: "hit", role, s: -vn });
        }
        if (role === "bumper") {
          const hx = _n[0], hz = _n[2], hl = Math.hypot(hx, hz) || 1;
          v[0] += hx / hl * K.BUMP; v[2] += hz / hl * K.BUMP; v[1] = Math.max(v[1], 2.5);
          W.events.push({ type: "bump", id: c.id });
        }
        if (_n[1] > 0.55 && !(b.noG > 0)) {
          if (best < 0 || _n[1] > b.gN[1] || it === 0) { b.gN[0] = _n[0]; b.gN[1] = _n[1]; b.gN[2] = _n[2]; }
          b.gT = 0; b.gV[0] = _sv[0]; b.gV[1] = _sv[1]; b.gV[2] = _sv[2]; b.gRole = role;
          best = c.id;
          if (role === "pad" && v[1] < K.PAD - 1 && !(b.noG > 0)) {
            v[1] = K.PAD; b.gT = 1; b.jumpCd = 0.3; b.noG = 0.18;
            if (c.dir) {
              const d = c.dir, al = v[0] * d[0] + v[2] * d[2];
              const lx = v[0] - d[0] * al, lz = v[2] - d[2] * al;
              v[0] = d[0] * c.hv + lx * 0.4; v[2] = d[2] * c.hv + lz * 0.4;
            }
            W.events.push({ type: "pad", id: c.id });
          } else if (role === "crumble") {
            let st = W.crumb.get(c.id);
            if (!st) { st = { fallAt: W.t + (c.delay || 0.55) }; W.crumb.set(c.id, st); W.events.push({ type: "crack", id: c.id }); }
          }
        }
        if (it === 0 && role === "piston" && Math.abs(_n[1]) < 0.5) W.events.push({ type: "push" });
      }
      if (!any) break;
    }
    // pemicu
    for (const g of lv.gems) {
      if (W.got.has(g.id)) continue;
      const dx = p[0] - g.x, dy = p[1] - g.y, dz = p[2] - g.z;
      if (dx * dx + dy * dy + dz * dz < 1.56) { W.got.add(g.id); W.events.push({ type: "gem", id: g.id, n: W.got.size }); }
    }
    for (const cp of lv.cps) {
      if (cp.id <= W.cp) continue;
      const f = fwd(cp.h);
      const dx = p[0] - cp.x, dz = p[2] - cp.z;
      const along = dx * f[0] + dz * f[2], lat = Math.abs(dx * f[2] - dz * f[0]);
      if (along > -0.6 && along < 2.5 && lat < cp.w / 2 + 0.6 && Math.abs(p[1] - cp.y - K.R) < 2.5) { W.cp = cp.id; W.events.push({ type: "cp", id: cp.id }); }
    }
    const G = lv.goal;
    if (!W.finished && G && Math.hypot(p[0] - G.x, p[2] - G.z) < 1.7 && Math.abs(p[1] - G.y - K.R) < 2.2) {
      W.finished = true; W.events.push({ type: "goal" });
    }
    // jatuh
    if (p[1] < lv.minY - 11) respawn(W);
    // rekam bayangan 10 Hz
    if (W.started && !W.finished) {
      W.ghostT += dt;
      while (W.ghostT >= 0.1) { W.ghostT -= 0.1; W.ghost.push(Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, Math.round(p[2] * 100) / 100); }
    }
  }
  function respawnPoint(W) {
    const lv = W.lv;
    if (W.cp >= 0) { const c = lv.cps[W.cp]; const f = fwd(c.h); return { x: c.x + f[0] * 1.2, y: c.y + K.R + 0.05, z: c.z + f[2] * 1.2, h: c.h }; }
    return { x: lv.spawn.x, y: lv.spawn.y, z: lv.spawn.z, h: lv.spawn.h };
  }
  function respawn(W) {
    const r = respawnPoint(W), b = W.ball;
    b.p[0] = r.x; b.p[1] = r.y + 0.3; b.p[2] = r.z;
    b.v[0] = b.v[1] = b.v[2] = 0; b.gT = 1;
    W.falls++;
    W.crumb.clear();
    W.events.push({ type: "fall", h: r.h });
    // indeks jalur ke titik terdekat dengan titik muncul
    W.pi = nearestPath(W, W.pi, true);
    W.bot = null;
  }

  // indeks titik jalur terdekat (pencarian di sekitar indeks lama)
  function nearestPath(W, i0, wide) {
    const path = W.lv.path, p = W.ball.p;
    let best = i0, bd = Infinity;
    const a = wide ? 0 : Math.max(0, i0 - 4), z = wide ? path.length - 1 : Math.min(path.length - 1, i0 + 8);
    for (let i = a; i <= z; i++) {
      const q = path[i];
      if (q.ride) continue;
      const d = (q.x - p[0]) ** 2 + ((q.y - p[1]) * 2) ** 2 + (q.z - p[2]) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  // arah kamera yang disarankan (dihaluskan di game.js)
  function pathHeading(W) {
    W.pi = nearestPath(W, W.pi, false);
    const path = W.lv.path;
    let q = path[W.pi];
    if (q.ride) q = path[Math.max(0, W.pi - 1)];
    // lihat sedikit ke depan
    let nx = path[Math.min(path.length - 1, W.pi + 1)];
    if (nx.ride) nx = path[Math.min(path.length - 1, W.pi + 2)];
    return { h: q.h, h2: nx.h };
  }

  // ---------- bot (untuk demo menu dan uji) ----------
  function colById(lv, id) { return lv.cols[id]; }
  function botInput(W) {
    const lv = W.lv, path = lv.path, b = W.ball, p = b.p, v = b.v;
    if (!W.bot) {
      // mulai dari titik jalur terdekat di depan
      let i = nearestPath(W, 0, true);
      W.bot = { i, hold: 0, stuck: 0, lastD: 0 };
    }
    const B = W.bot;
    const out = { x: 0, z: 0, jump: false };
    let wp = path[B.i];
    if (!wp) return out;
    const grounded = b.gT < 0.06;
    // titik istimewa
    let tx = wp.x, tz = wp.z, speed = wp.speed;
    if (wp.wait) {
      const c = colById(lv, wp.wait.col);
      const ph = moverS(c, W.t).s;
      let ok = ph >= wp.wait.lo && ph <= wp.wait.hi;
      if (wp.wait.lo > 0.2) { const ds = moverS(c, W.t).ds; ok = ok && ds > 0; }
      const d = Math.hypot(p[0] - wp.x, p[2] - wp.z);
      if (ok && d < 1.6) { B.i++; return botInput(W); }
      speed = d > 0.4 ? Math.min(4, d * 3) : 0;
    } else if (wp.ride) {
      const c = colById(lv, wp.ride.col);
      const m = c.motion;
      const s = moverS(c, W.t).s;
      if (wp.ride.along) {
        // jembatan geser: lurus menyeberang sambil ikut bergeser
        const f = fwd(wp.h);
        tx = c.cur.c[0] + f[0] * (c.hz + 1.5); tz = c.cur.c[2] + f[2] * (c.hz + 1.5);
        const pass = (p[0] - c.cur.c[0]) * f[0] + (p[2] - c.cur.c[2]) * f[2];
        speed = 8;
        if (pass > c.hz - 0.3) { B.i++; return botInput(W); }
      } else {
        tx = c.cur.c[0]; tz = c.cur.c[2]; speed = 3;
        const onIt = Math.hypot(p[0] - tx, p[2] - tz) < 0.7;
        if (s >= wp.ride.until && onIt) { B.i++; return botInput(W); }
        if (s >= wp.ride.until && !onIt && b.p[1] < c.cur.c[1]) { /* tertinggal: tunggu putaran berikutnya */ }
        void m;
      }
    } else if (wp.waitPiston) {
      const c = colById(lv, wp.waitPiston.col);
      const d = Math.hypot(p[0] - wp.x, p[2] - wp.z);
      // perkirakan waktu melintas dan cek pendorong tetap masuk selama itu
      const ta0 = (d + 0.5) / 8, ta1 = ta0 + wp.waitPiston.dist / 8 + 0.15;
      let clear = true;
      for (let tt = ta0; tt <= ta1; tt += 0.05) if (moverS(c, W.t + tt).s > 0.02) { clear = false; break; }
      if (clear && d < 2.5) { B.i++; return botInput(W); }
      speed = clear ? 8 : (d > 0.25 ? Math.min(8, d * 4) : 0);
    }
    // maju ke titik berikut bila sudah lewat
    if (!wp.wait && !wp.ride && !wp.waitPiston) {
      const f = fwd(wp.h);
      const dx = p[0] - wp.x, dz = p[2] - wp.z;
      const along = dx * f[0] + dz * f[2];
      const reach = wp.gem ? 0.6 : 1.1;
      const lat = Math.abs(dx * f[2] - dz * f[0]);
      const passed = wp.gem ? (W.got.size > (B.g || 0) ? true : along > 0 && lat < 0.9) || along > 2.5 : along > (wp.jump ? -0.35 : 0);
      if (Math.hypot(dx, dz) < reach || passed) {
        B.g = W.got.size;
        if (wp.jump && b.gT < K.COYOTE) out.jump = true;
        if (wp.jump && !grounded && b.gT > 0.3) { /* sudah di udara */ }
        B.i++;
        if (B.i >= path.length) B.i = path.length - 1;
        wp = path[B.i];
        if (!wp.wait && !wp.ride && !wp.waitPiston) { tx = wp.x; tz = wp.z; speed = wp.speed; }
      }
    }
    if (wp.pad && speed) speed = Math.max(wp.speed, Math.hypot(v[0], v[2]));
    if (!grounded && speed > 0) speed = Math.max(speed, Math.hypot(v[0], v[2]));
    // arahkan: kecepatan yang diinginkan menuju sasaran
    let dx = tx - p[0], dz = tz - p[2];
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl; dz /= dl;
    const wantX = dx * speed, wantZ = dz * speed;
    let ex = wantX - (v[0] - (grounded ? b.gV[0] : 0)), ez = wantZ - (v[2] - (grounded ? b.gV[2] : 0));
    const k = 0.55;
    out.x = ex * k; out.z = ez * k;
    const ol = Math.hypot(out.x, out.z);
    if (ol > 1) { out.x /= ol; out.z /= ol; }
    // palang putar: lompati bila akan tertabrak
    if (grounded) {
      for (const c of lv.cols) {
        if (c.role !== "sweeper") continue;
        const P = c.cur.c;
        if (Math.hypot(P[0] - p[0], P[2] - p[2]) > c.hx + 2) continue;
        for (const tt of [0.12, 0.22, 0.32]) {
          const y = c.motion.yaw0 + c.motion.w * (W.t + tt);
          const ax = Math.cos(y), az = -Math.sin(y);
          const px = p[0] + v[0] * tt - P[0], pz = p[2] + v[2] * tt - P[2];
          const along = clamp(px * ax + pz * az, -c.hx, c.hx);
          const d = Math.hypot(px - ax * along, pz - az * along);
          if (d < 0.95) { out.jump = true; break; }
        }
      }
    }
    // macet: coba lompat kecil
    const prog = B.i + (W.t % 1000) * 0;
    if (Math.hypot(v[0], v[2]) < 0.3 && speed > 2) { B.stuck += 1 / 60; if (B.stuck > 1.2) { out.jump = true; B.stuck = 0; } } else B.stuck = 0;
    void prog;
    return out;
  }

  function stars(lv, res) {
    let s = 1;
    if (res.gems >= lv.gems.length) s++;
    if (res.time <= lv.par) s++;
    return s;
  }

  const api = { K, LEVELS, Builder, buildLevel, newWorld, step, respawn, respawnPoint, pathHeading, nearestPath, botInput, moverS, posCol, contact, stars, mulberry, fwd, leftv, basis, yawBasis, clamp, smooth };
  root.KELERENG = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
