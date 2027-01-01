// Pembuat 100 level parkir. Ukuran tiap level dihitung dari ukuran mobil yang dipilih
// (panjang, lebar, radius putar), jadi level tetap bisa diselesaikan dengan mobil apa pun.
// Kesulitan d naik dari 0 (level 1) ke 1 (level 100): celah makin sempit, rintangan makin banyak.

export const LEVEL_COUNT = 100;

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const TEMPLATES = {
  bayNose: { name: "Parkir maju", base: 35 },
  bayTail: { name: "Parkir mundur", base: 40 },
  parallel: { name: "Parkir paralel", base: 55 },
  angled: { name: "Parkir serong", base: 30 },
  garage: { name: "Masuk garasi", base: 40 },
  slalom: { name: "Slalom kerucut", base: 45 },
  corner: { name: "Lorong sempit", base: 60 },
  basement: { name: "Basement", base: 45 },
};

const CYCLE = ["bayNose", "parallel", "angled", "bayTail", "garage", "slalom", "bayNose", "basement", "parallel"];

export function levelPlan(n) {
  const d = clamp(Math.pow((n - 1) / (LEVEL_COUNT - 1), 0.92), 0, 1);
  let template;
  if (n <= 5) template = ["bayNose", "bayNose", "bayTail", "parallel", "garage"][n - 1];
  else if (n % 10 === 0) template = n % 20 === 0 ? "corner" : "basement";
  else template = CYCLE[(n - 6) % CYCLE.length];
  if (n >= 15 && n % 10 === 5) template = "corner";
  let env = "day";
  if (template === "basement") env = "basement";
  else if (n >= 80) env = n % 3 === 0 ? "dusk" : "night";
  else if (n >= 55) env = n % 2 === 0 ? "night" : "dusk";
  else if (n >= 30) env = n % 3 === 0 ? "dusk" : "day";
  return { n, d, template, env, exam: n % 10 === 0 };
}

export function carGeom(spec) {
  const L = spec.length, W = spec.width, wb = spec.wheelbase;
  const R = wb / Math.tan((spec.maxSteerDeg * Math.PI) / 180);
  const Rout = Math.hypot(R + W / 2, wb + spec.frontOverhang);
  const Rin = R - W / 2;
  return { L, W, wb, R, Rout, Rin, swept: Rout - Rin, ro: spec.rearOverhang };
}

// ---------- pembangun ----------
class Builder {
  constructor(n, spec, plan) {
    this.r = rng(n * 7919 + 13);
    this.plan = plan;
    this.g = carGeom(spec);
    this.obstacles = [];
    this.lines = [];
    this.decor = [];
    this.target = null;
    this.start = null;
  }
  rand(a = 0, b = 1) { return a + (b - a) * this.r(); }
  box(x, z, hx, hz, rot, h, kind, extra) {
    this.obstacles.push(Object.assign({ shape: "box", x, z, hx, hz, rot, h, kind }, extra || {}));
  }
  // dinding dari titik ke titik
  wall(x1, z1, x2, z2, t = 0.3, h = 1.2, kind = "wall") {
    const dx = x2 - x1, dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    this.box((x1 + x2) / 2, (z1 + z2) / 2, t / 2, len / 2 + t / 2, Math.atan2(dx, dz), h, kind);
  }
  line(x1, z1, x2, z2, w = 0.12, color = "#f4f4f4") { this.lines.push({ x1, z1, x2, z2, w, color }); }
  cone(x, z) { this.obstacles.push({ shape: "circle", x, z, r: 0.2, h: 0.7, kind: "cone" }); }
  pillar(x, z, s = 0.7) { this.box(x, z, s / 2, s / 2, 0, 3.2, "pillar"); }
  parked(x, z, rot, maxLen, maxWid) {
    const len = Math.min(this.rand(3.8, 4.95), maxLen);
    const wid = Math.min(this.rand(1.66, 1.9), maxWid);
    const bodies = ["hatch", "mpv", "suv", "sedan", "mpv", "pickup"];
    const colors = ["#c9ccd1", "#2b2f36", "#f2f2f2", "#8a1c2b", "#1f4fa8", "#5f7d3a", "#b0813a", "#6b6f76"];
    const body = bodies[Math.floor(this.r() * bodies.length)];
    const color = colors[Math.floor(this.r() * colors.length)];
    this.box(x, z, wid / 2, len / 2, rot, body === "suv" || body === "mpv" ? 1.75 : 1.45, "car", { body, color, len, wid });
  }
  setTarget(x, z, hx, hz, rot, dir) { this.target = { x, z, hx, hz, rot, dir }; }
}

const fwd = (rot) => [Math.sin(rot), Math.cos(rot)];
const left = (rot) => [Math.cos(rot), -Math.sin(rot)];

// Deret petak tegak lurus di sisi kiri lorong (x positif). Dipakai bayNose, bayTail, basement.
function buildBays(b, dir, basement) {
  const { L, W, Rout } = b.g;
  const d = b.plan.d;
  const bayW = W + lerp(1.35, 0.55, d);
  const bayD = L + lerp(1.6, 0.6, d);
  let aisle = clamp(Rout * (dir === "nose" ? lerp(1.45, 1.18, d) : lerp(1.3, 1.0, d)), 5.8, 12.5);
  if (basement) aisle += 0.9; // pilar memakan tepi lorong
  const n = 7;
  const k = 2 + Math.floor(b.r() * 3);
  const z0 = 10;
  const xIn = aisle / 2, xBack = aisle / 2 + bayD;
  const pOcc = b.plan.n === 1 ? 0 : lerp(0.2, 1, d);
  for (let i = 0; i <= n; i++) {
    const z = z0 + (i - 0.5) * bayW;
    b.line(xIn, z, xBack, z);
  }
  b.line(xBack, z0 - 0.5 * bayW, xBack, z0 + (n - 0.5) * bayW);
  for (let i = 0; i < n; i++) {
    const z = z0 + i * bayW;
    const cx = (xIn + xBack) / 2;
    if (i === k) {
      b.setTarget(cx, z, bayW / 2 - 0.08, bayD / 2 - 0.08, Math.PI / 2, dir);
      continue;
    }
    const adj = Math.abs(i - k) === 1;
    const occ = b.plan.n === 2 ? i === k + 1 : (adj && d > 0.2) || b.r() < pOcc;
    if (occ) {
      const skew = adj ? (d > 0.5 ? (i < k ? 1 : -1) * b.rand(0, 0.12) : 0) : b.rand(-0.15, 0.15);
      b.parked(cx + b.rand(-0.2, 0.15), z + skew, Math.PI / 2 + b.rand(-0.03, 0.03), bayD - 0.45, bayW - 0.3);
    }
  }
  const zMin = -8, zMax = z0 + (n - 0.5) * bayW + 8;
  b.wall(xBack + 0.35, zMin, xBack + 0.35, zMax, 0.3, 1.0);
  // sisi seberang lorong
  const xOpp = -aisle / 2;
  if (d > 0.45 || basement) {
    for (let i = 0; i < n + 1; i++) {
      const z = z0 - bayW + i * bayW * 1.02;
      if (b.r() < lerp(0.6, 1, d)) b.parked(xOpp - 2.3, z, -Math.PI / 2, 4.6, bayW - 0.3);
      b.line(xOpp, z - bayW / 2, xOpp - 4.9, z - bayW / 2);
    }
    b.wall(xOpp - 5.2, zMin, xOpp - 5.2, zMax, 0.3, 1.0);
  } else {
    b.box(xOpp - 0.6, (zMin + zMax) / 2, 0.15, (zMax - zMin) / 2, 0, 0.18, "curb");
    b.decor.push({ type: "grass", x: xOpp - 3.5, z: (zMin + zMax) / 2, hx: 2.8, hz: (zMax - zMin) / 2 });
    b.wall(xOpp - 6.5, zMin, xOpp - 6.5, zMax, 0.3, 1.0);
  }
  b.wall(xOpp - 6.6, zMin, xBack + 0.5, zMin, 0.3, 1.0);
  b.wall(xOpp - 6.6, zMax, xBack + 0.5, zMax, 0.3, 1.0);
  if (basement) {
    // pilar di ujung garis petak, tepat di tepi lorong
    for (let i = 0; i <= n; i++) {
      const tb = i === k || i === k + 1; // garis batas petak target
      if (tb ? !(d > 0.55 && i === k + (b.plan.n % 2)) : i % 2 !== k % 2) continue;
      const z = z0 + (i - 0.5) * bayW;
      b.pillar(xIn - 0.42, z, 0.6);
    }
    b.decor.push({ type: "ceiling" });
  }
  b.start = { x: -aisle * 0.12, z: -3, heading: 0 };
  // panah arah di lantai
  b.decor.push({ type: "arrow", x: -aisle * 0.15, z: 4, rot: 0 });
}

function buildParallel(b) {
  const { L, W, swept } = b.g;
  const d = b.plan.d;
  const curbX = 0;
  const gap = L + lerp(3.0, 1.5, d) + Math.max(0, b.g.ro - 1.0) * 0.5;
  const laneW = W + lerp(1.0, 0.55, d);
  const streetW = clamp(lerp(9.5, 6.8, d), swept + laneW + 1.2, 12.5);
  const zGap0 = 18;
  // mobil depan dan belakang celah + deret mobil lain
  const spacing = () => b.rand(0.8, 1.6);
  let z = zGap0;
  for (let i = 0; i < 3; i++) {
    const len = b.rand(4.0, 4.8);
    const wid = b.rand(1.7, 1.88);
    z -= len / 2;
    b.box(curbX - 0.3 - wid / 2, z, wid / 2, len / 2, 0, 1.5, "car", { body: ["sedan", "mpv", "hatch"][i % 3], color: ["#2b2f36", "#c9ccd1", "#1f4fa8"][i], len, wid });
    z -= len / 2 + spacing();
  }
  z = zGap0 + gap;
  for (let i = 0; i < 3; i++) {
    const len = b.rand(4.0, 4.8);
    const wid = b.rand(1.7, 1.88);
    z += len / 2;
    b.box(curbX - 0.3 - wid / 2, z, wid / 2, len / 2, 0, 1.5, "car", { body: ["suv", "hatch", "sedan"][i % 3], color: ["#8a1c2b", "#f2f2f2", "#5f7d3a"][i], len, wid });
    z += len / 2 + spacing();
  }
  b.setTarget(curbX - 0.12 - laneW / 2, zGap0 + gap / 2, laneW / 2, gap / 2 - 0.12, 0, "along");
  const zMin = -14, zMax = zGap0 + gap + 24;
  b.box(curbX + 0.15, (zMin + zMax) / 2, 0.15, (zMax - zMin) / 2, 0, 0.18, "curb");
  b.decor.push({ type: "sidewalk", x: curbX + 2.0, z: (zMin + zMax) / 2, hx: 1.7, hz: (zMax - zMin) / 2 });
  b.wall(curbX + 3.9, zMin, curbX + 3.9, zMax, 0.3, 1.6);
  const xOpp = curbX - streetW;
  // garis tengah jalan putus-putus
  for (let zz = zMin; zz < zMax; zz += 6) b.line(xOpp / 2 - 0.9, zz, xOpp / 2 - 0.9, zz + 3, 0.12, "#f2d33b");
  if (d > 0.6) {
    for (let zz = zMin + 4; zz < zMax - 4; zz += b.rand(5.2, 6.5)) b.box(xOpp - 0.35 - 0.9, zz, 0.9, 2.2, 0, 1.5, "car", { body: "sedan", color: "#6b6f76", len: 4.4, wid: 1.8 });
    b.box(xOpp - 2.3, (zMin + zMax) / 2, 0.15, (zMax - zMin) / 2, 0, 0.18, "curb");
  } else {
    b.box(xOpp - 0.15, (zMin + zMax) / 2, 0.15, (zMax - zMin) / 2, 0, 0.18, "curb");
  }
  b.wall(xOpp - 3, zMin, curbX + 4, zMin, 0.3, 1.6);
  b.wall(xOpp - 3, zMax, curbX + 4, zMax, 0.3, 1.6);
  b.start = { x: curbX - laneW - 0.6 - W / 2 - 0.4, z: zMin + 5, heading: 0 };
}

function buildAngled(b) {
  const { L, W, Rout } = b.g;
  const d = b.plan.d;
  const alpha = ((d < 0.5 ? 60 : 45) * Math.PI) / 180; // sudut terhadap lorong
  const bayW = W + lerp(1.3, 0.42, d);
  const bayD = L + lerp(1.3, 0.45, d);
  const aisle = clamp(Rout * lerp(0.95, 0.72, d), 4.6, 8.5);
  const pitch = bayW / Math.sin(alpha);
  const n = 7, k = 2 + Math.floor(b.r() * 3);
  const xIn = aisle / 2;
  const rot = alpha; // arah sumbu petak: ke +x dan sedikit ke +z
  const [fx, fz] = fwd(rot), [lx, lz] = left(rot);
  const z0 = 10;
  for (let i = 0; i < n; i++) {
    const ez = z0 + i * pitch; // titik tengah mulut petak di tepi lorong
    const cx = xIn + fx * (bayD / 2), cz = ez + fz * (bayD / 2);
    for (const sd of [-1, 1]) {
      const ox = lx * (bayW / 2) * sd, oz = lz * (bayW / 2) * sd;
      b.line(cx - fx * (bayD / 2) + ox, cz - fz * (bayD / 2) + oz, cx + fx * (bayD / 2) + ox, cz + fz * (bayD / 2) + oz);
    }
    if (i === k) { b.setTarget(cx, cz, bayW / 2 - 0.08, bayD / 2 - 0.08, rot, "nose"); continue; }
    const adj = Math.abs(i - k) === 1;
    if ((adj && d > 0.15) || b.r() < lerp(0.3, 1, d)) b.parked(cx, cz, rot + b.rand(-0.03, 0.03), bayD - 0.45, bayW - 0.3);
  }
  const xBack = xIn + fx * bayD + 1.0;
  const zMin = -8, zMax = z0 + n * pitch + 12;
  b.wall(xBack + 2.2, zMin, xBack + 2.2, zMax, 0.3, 1.0);
  b.box(-aisle / 2 - 0.2, (zMin + zMax) / 2, 0.15, (zMax - zMin) / 2, 0, 0.18, "curb");
  b.decor.push({ type: "grass", x: -aisle / 2 - 3, z: (zMin + zMax) / 2, hx: 2.6, hz: (zMax - zMin) / 2 });
  b.wall(-aisle / 2 - 5.8, zMin, -aisle / 2 - 5.8, zMax, 0.3, 1.0);
  b.wall(-aisle / 2 - 6, zMin, xBack + 2.4, zMin, 0.3, 1.0);
  b.wall(-aisle / 2 - 6, zMax, xBack + 2.4, zMax, 0.3, 1.0);
  for (let zz = 0; zz < zMax - 6; zz += 9) b.decor.push({ type: "arrow", x: -0.4, z: zz, rot: 0 });
  b.start = { x: -0.5, z: -4, heading: 0 };
}

function buildGarage(b) {
  const { L, W, Rout } = b.g;
  const d = b.plan.d;
  const gw = W + lerp(1.55, 0.5, d);
  const gd = L + lerp(1.4, 0.45, d);
  const aisle = clamp(Rout * lerp(1.35, 1.0, d), 6.2, 11.5);
  const t = 0.25;
  const dir = d < 0.3 ? "any" : b.plan.n % 2 === 0 ? "tail" : "nose";
  const xIn = aisle / 2, xBack = xIn + gd;
  const zc = 14;
  // dinding garasi (kiri, kanan, belakang) + atap datar
  b.box((xIn + xBack) / 2, zc - gw / 2 - t / 2, gd / 2 + t, t / 2, 0, 2.5, "garage");
  b.box((xIn + xBack) / 2, zc + gw / 2 + t / 2, gd / 2 + t, t / 2, 0, 2.5, "garage");
  b.box(xBack + t / 2, zc, t / 2, gw / 2 + t, 0, 2.5, "garage");
  b.decor.push({ type: "garageRoof", x: (xIn + xBack) / 2 + t / 2, z: zc, hx: gd / 2 + t, hz: gw / 2 + t, y: 2.5 });
  b.setTarget((xIn + xBack) / 2 - 0.02, zc, gw / 2 - 0.1, gd / 2 - 0.1, Math.PI / 2, dir);
  // garasi tetangga (tertutup) dan pilar
  const nb = d > 0.35;
  if (nb) {
    for (const s of [-1, 1]) {
      const zz = zc + s * (gw + 2 * t);
      b.box((xIn + xBack) / 2, zz, gd / 2 + t, gw / 2, 0, 2.5, "garageClosed");
    }
  }
  if (d > 0.65) {
    b.cone(xIn - 0.6, zc - gw / 2 - 0.9);
    b.cone(xIn - 0.6, zc + gw / 2 + 0.9);
  }
  const zMin = -8, zMax = zc + 22;
  const xOpp = -aisle / 2;
  b.wall(xOpp - 0.2, zMin, xOpp - 0.2, zMax, 0.3, 1.1);
  b.wall(xOpp - 0.3, zMin, xBack + 1, zMin, 0.3, 1.1);
  b.wall(xOpp - 0.3, zMax, xBack + 1, zMax, 0.3, 1.1);
  b.wall(xIn, zc - gw * 1.5 - 3 * t - 0.3, xIn, zMin, 0.3, 1.1);
  b.wall(xIn, zc + gw * 1.5 + 3 * t + 0.3, xIn, zMax, 0.3, 1.1);
  b.start = { x: xOpp + 1.0 + W / 2, z: -3, heading: 0 };
}

function buildSlalom(b) {
  const { L, W, R } = b.g;
  const d = b.plan.d;
  const pass = W + lerp(1.6, 0.75, d);
  const cw = 2 * pass + 0.4;
  const s = Math.max(lerp(11, 7.6, d), 2.3 * Math.sqrt(R * (pass + 0.4)));
  const nCones = 3 + Math.floor(d * 4);
  const z0 = 10;
  for (let i = 0; i < nCones; i++) b.cone(0, z0 + i * s);
  const zEnd = z0 + (nCones - 1) * s + s * 0.9 + L;
  const bayL = L + lerp(1.5, 0.5, d);
  const bayWid = W + lerp(1.4, 0.5, d);
  const zB = zEnd + bayL / 2;
  b.setTarget(0, zB, bayWid / 2, bayL / 2 - 0.05, 0, "nose");
  // kerucut pembatas kotak akhir
  for (let zz = zB - bayL / 2; zz <= zB + bayL / 2 + 0.01; zz += bayL / 3) {
    b.cone(-bayWid / 2 - 0.3, zz);
    b.cone(bayWid / 2 + 0.3, zz);
  }
  const zMin = -8, zMax = zB + bayL / 2 + 0.6;
  b.wall(-cw / 2 - 0.2, zMin, -cw / 2 - 0.2, zMax, 0.3, 0.9, "barrier");
  b.wall(cw / 2 + 0.2, zMin, cw / 2 + 0.2, zMax, 0.3, 0.9, "barrier");
  b.wall(-cw / 2 - 0.35, zMin, cw / 2 + 0.35, zMin, 0.3, 0.9, "barrier");
  b.wall(-cw / 2 - 0.35, zMax + 0.15, cw / 2 + 0.35, zMax + 0.15, 0.3, 0.9, "barrier");
  b.start = { x: -pass / 2 - 0.2, z: -3, heading: 0 };
}

function buildCorner(b) {
  const { L, W, swept } = b.g;
  const d = b.plan.d;
  const w = swept + lerp(2.4, 1.05, d);
  const t = 0.3;
  const Z1 = 16;
  const bayW = W + lerp(1.5, 0.75, d);
  const bayD = L + lerp(1.3, 0.5, d);
  const dir = b.plan.exam || d > 0.5 ? "tail" : "nose";
  const bayX = w / 2 + 9 + bayW / 2; // pusat mulut petak di lorong kedua
  const X2 = bayX + bayW / 2 + (dir === "tail" ? L + 2.5 : 3.5);
  // Lorong 1 (naik di sumbu z), belok kiri ke lorong 2 (ke +x), petak di dinding atas lorong 2.
  const w2 = Math.max(w, b.g.Rout * lerp(1.1, 1.0, d) + 0.6); // lorong 2 cukup lebar untuk berbelok masuk petak
  const zTop = Z1 + w2; // dinding luar lorong 2
  b.wall(-w / 2 - t / 2, -6, -w / 2 - t / 2, zTop + t, t, 1.4);
  b.wall(w / 2 + t / 2, -6, w / 2 + t / 2, Z1 - t / 2, t, 1.4);
  b.wall(w / 2, Z1 - t / 2, X2 + t, Z1 - t / 2, t, 1.4);
  b.wall(-w / 2 - t, zTop + t / 2, bayX - bayW / 2 - t / 2, zTop + t / 2, t, 1.4);
  b.wall(bayX + bayW / 2 + t / 2, zTop + t / 2, X2 + t, zTop + t / 2, t, 1.4);
  b.wall(X2 + t / 2, Z1, X2 + t / 2, zTop, t, 1.4);
  b.wall(-w / 2 - t, -6 - t / 2, w / 2 + t, -6 - t / 2, t, 1.4);
  // petak
  b.wall(bayX - bayW / 2 - t / 2, zTop + t / 2, bayX - bayW / 2 - t / 2, zTop + bayD + t * 1.5, t, 1.4);
  b.wall(bayX + bayW / 2 + t / 2, zTop + t / 2, bayX + bayW / 2 + t / 2, zTop + bayD + t * 1.5, t, 1.4);
  b.wall(bayX - bayW / 2 - t / 2, zTop + bayD + t * 1.5, bayX + bayW / 2 + t / 2, zTop + bayD + t * 1.5, t, 1.4);
  b.setTarget(bayX, zTop + t + bayD / 2, bayW / 2 - 0.08, bayD / 2 - 0.08, 0, dir);
  b.decor.push({ type: "arrow", x: 0, z: 2, rot: 0 });
  b.decor.push({ type: "arrow", x: w, z: Z1 + w2 / 2, rot: Math.PI / 2 });
  b.start = { x: 0, z: -2.5, heading: 0 };
}

function mirrorX(level) {
  const mx = (o) => { o.x = -o.x; if (o.rot !== undefined) o.rot = -o.rot; };
  level.obstacles.forEach(mx);
  level.decor.forEach(mx);
  mx(level.target);
  level.start.x = -level.start.x;
  level.start.heading = -level.start.heading;
  level.lines.forEach((l) => { l.x1 = -l.x1; l.x2 = -l.x2; });
}

export function buildLevel(n, spec) {
  const plan = levelPlan(n);
  const b = new Builder(n, spec, plan);
  switch (plan.template) {
    case "bayNose": buildBays(b, "nose", false); break;
    case "bayTail": buildBays(b, "tail", false); break;
    case "basement": buildBays(b, plan.d > 0.3 ? "tail" : "any", true); break;
    case "parallel": buildParallel(b); break;
    case "angled": buildAngled(b); break;
    case "garage": buildGarage(b); break;
    case "slalom": buildSlalom(b); break;
    case "corner": buildCorner(b); break;
  }
  const tpl = TEMPLATES[plan.template];
  const level = {
    n, plan, name: tpl.name, exam: plan.exam,
    obstacles: b.obstacles, lines: b.lines, decor: b.decor, target: b.target, start: b.start,
    par: Math.round(tpl.base * (1 + 0.35 * plan.d) + (spec.trans === "MT" ? 10 : 0)),
  };
  // Indonesia berkendara di kiri: parkir paralel di kiri jalan (x positif = kiri mobil).
  // Untuk variasi, sebagian level dicerminkan.
  const mirror = plan.template !== "parallel" && n > 3 && b.r() < 0.5;
  if (mirror) mirrorX(level);
  else b.r();
  level.objective = objectiveText(level);
  return level;
}

function objectiveText(level) {
  const t = level.target.dir;
  const how =
    t === "nose" ? "Masuk dengan moncong lebih dulu (maju)." :
    t === "tail" ? "Masuk dengan mundur (bagian belakang lebih dulu)." :
    t === "along" ? "Parkir sejajar trotoar, menghadap arah jalan." :
    "Arah bebas.";
  return `${how} Berhenti di kotak hijau, lalu tarik rem tangan (Spasi)${""}.`;
}

// ---------- geometri ----------
function obbAxes(rot) {
  return [fwd(rot), left(rot)];
}
function project(pts, ax) {
  let mn = Infinity, mx = -Infinity;
  for (const p of pts) {
    const d = p[0] * ax[0] + p[1] * ax[1];
    if (d < mn) mn = d;
    if (d > mx) mx = d;
  }
  return [mn, mx];
}
export function boxCorners(o) {
  const [fx, fz] = fwd(o.rot), [lx, lz] = left(o.rot);
  const pts = [];
  for (const [a, c] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
    pts.push([o.x + fx * o.hz * a + lx * o.hx * c, o.z + fz * o.hz * a + lz * o.hx * c]);
  }
  return pts;
}

// carPts: 4 sudut mobil, carRot: heading mobil
export function hits(carPts, carRot, o) {
  if (o.shape === "circle") {
    // titik terdekat pada persegi panjang mobil ke pusat lingkaran
    const cx = (carPts[0][0] + carPts[2][0]) / 2, cz = (carPts[0][1] + carPts[2][1]) / 2;
    const [fx, fz] = fwd(carRot), [lx, lz] = left(carRot);
    const hl = Math.hypot(carPts[0][0] - carPts[3][0], carPts[0][1] - carPts[3][1]) / 2;
    const hw = Math.hypot(carPts[0][0] - carPts[1][0], carPts[0][1] - carPts[1][1]) / 2;
    const dx = o.x - cx, dz = o.z - cz;
    const a = clamp(dx * fx + dz * fz, -hl, hl);
    const bb = clamp(dx * lx + dz * lz, -hw, hw);
    const px = cx + fx * a + lx * bb, pz = cz + fz * a + lz * bb;
    return Math.hypot(o.x - px, o.z - pz) < o.r;
  }
  const op = boxCorners(o);
  for (const ax of [...obbAxes(carRot), ...obbAxes(o.rot)]) {
    const [a0, a1] = project(carPts, ax);
    const [b0, b1] = project(op, ax);
    if (a1 < b0 || b1 < a0) return false;
  }
  return true;
}

export function pointInBox(p, o) {
  const [fx, fz] = fwd(o.rot), [lx, lz] = left(o.rot);
  const dx = p[0] - o.x, dz = p[1] - o.z;
  return Math.abs(dx * fx + dz * fz) <= o.hz && Math.abs(dx * lx + dz * lz) <= o.hx;
}

// Jarak terdekat dari titik ke rintangan (untuk sensor parkir).
export function distToObstacle(p, o) {
  if (o.shape === "circle") return Math.max(0, Math.hypot(p[0] - o.x, p[1] - o.z) - o.r);
  const [fx, fz] = fwd(o.rot), [lx, lz] = left(o.rot);
  const dx = p[0] - o.x, dz = p[1] - o.z;
  const a = Math.abs(dx * fx + dz * fz) - o.hz;
  const c = Math.abs(dx * lx + dz * lz) - o.hx;
  return Math.hypot(Math.max(a, 0), Math.max(c, 0));
}

export function parkCheck(level, carPts, heading) {
  const t = level.target;
  let inside = 0;
  for (const p of carPts) if (pointInBox(p, t)) inside++;
  const dot = Math.sin(heading) * Math.sin(t.rot) + Math.cos(heading) * Math.cos(t.rot);
  let dirOk = true;
  const tol = Math.cos((18 * Math.PI) / 180);
  if (t.dir === "nose" || t.dir === "along") dirOk = dot > tol;
  else if (t.dir === "tail") dirOk = dot < -tol;
  else dirOk = Math.abs(dot) > tol;
  return { inside, dirOk, ok: inside === 4 && dirOk };
}
