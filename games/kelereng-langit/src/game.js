/* Kelereng Langit: tampilan three.js, masukan, kamera, suara, menu. */
(function () {
  "use strict";
  const C = window.KELERENG;
  const THREE = window.THREE;
  const TEST = window.__KELERENG_TEST__ || null;
  const K = C.K;
  const $ = (id) => document.getElementById(id);
  const clamp = C.clamp;
  const qs = (typeof location !== "undefined" && location.search) || "";
  const EMBED = /[?&]embed=1\b/.test(qs);
  if (EMBED) document.body.classList.add("embed");
  const TOUCH = (navigator.maxTouchPoints || 0) > 0;
  if (TOUCH) document.body.classList.add("touch");
  const fmtT = (t) => t.toFixed(1).replace(".", ",");

  // ---------- simpanan ----------
  const SAVE_KEY = "kelerengLangit";
  function defSave() { return { unlocked: 1, best: {}, skin: 0, ghost: true, music: true, muted: false, q: "auto", last: 0 }; }
  let save = defSave();
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null"); if (s && typeof s === "object") save = Object.assign(defSave(), s); } catch (e) { /* abaikan */ }
  if (!save.best || typeof save.best !== "object") save.best = {};
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) { /* abaikan */ } }
  function loadGhost(i) {
    try { const s = localStorage.getItem("kelerengGhost" + i); if (!s) return null; const a = s.split(",").map(Number); return a.length >= 6 && a.every(Number.isFinite) ? a : null; } catch (e) { return null; }
  }
  function saveGhost(i, arr) { try { localStorage.setItem("kelerengGhost" + i, arr.join(",")); } catch (e) { /* abaikan */ } }
  function totalStars() { let s = 0; for (const k in save.best) s += (save.best[k] && save.best[k].stars) || 0; return s; }

  // ---------- kualitas ----------
  const QUAL = [
    { name: "Hemat", dpr: 1, shadow: 0, post: false, clouds: 36, decor: 0.45, tufts: 0 },
    { name: "Sedang", dpr: 1.5, shadow: 1024, post: true, clouds: 70, decor: 1, tufts: 1 },
    { name: "Tinggi", dpr: 2, shadow: 2048, post: true, clouds: 120, decor: 1, tufts: 1 }
  ];
  let qPref = save.q === 0 || save.q === 1 || save.q === 2 ? save.q : "auto";
  let qLevel = qPref === "auto" ? (TOUCH ? 1 : 2) : qPref;
  if (TEST && TEST.quality != null) qLevel = TEST.quality;
  const Q = () => QUAL[qLevel];

  // ---------- renderer ----------
  const canvas = $("scene");
  let renderer;
  try {
    renderer = TEST ? TEST.renderer(canvas) : new THREE.WebGLRenderer({ canvas, antialias: qLevel > 0, powerPreference: "high-performance" });
  } catch (e) {
    $("noGL").style.display = "flex";
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const TONE = THREE.ACESFilmicToneMapping;
  let safeMode = false;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd5e6f4, 60, 340);
  scene.background = new THREE.Color(0xd5e6f4);
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.2, 1800);
  camera.position.set(0, 6, -8);

  // ---------- tema dunia ----------
  const THEMES = [
    { name: "Taman Pagi", skyTop: 0x3f82dc, skyHor: 0xcfe4f8, skyLow: 0x9ec0e4, sun: [0.45, 0.6, 0.38], sunCol: 0xfff0d2, sunI: 2.7, hemiSky: 0xd2e6ff, hemiGround: 0x6e8560, hemiI: 0.95,
      fog: 0xcadff3, fogNear: 70, fogFar: 380, cloud: 0xffffff, cloudShade: 0xadc2dc, stone: 0xeee3cc, plaza: 0xf3e2c2, goal: 0xfff0c8, start: 0xe7eed8, body: 0xa89878, rock: 0x9a8a72,
      grass: 0x7cc25a, trim: 0xfff4cf, glow: 0, accent: 0x5cc9a4, leaf: [0x6cbf55, 0x8ed36a, 0x4ea849], flower: [0xffc7da, 0xfff0a0, 0xffffff], wood: 0xc08a58, exposure: 1.0, night: 0, bloom: 0.22 },
    { name: "Kebun Senja", skyTop: 0x4d55b0, skyHor: 0xffb487, skyLow: 0xe0908e, sun: [-0.62, 0.2, 0.55], sunCol: 0xffbe86, sunI: 2.5, hemiSky: 0xffd3b5, hemiGround: 0x76505c, hemiI: 0.95,
      fog: 0xf0b49a, fogNear: 60, fogFar: 330, cloud: 0xffdcc8, cloudShade: 0xc07486, stone: 0xecc39c, plaza: 0xf0cfa4, goal: 0xffe2b0, start: 0xe8d0b0, body: 0xa0705c, rock: 0x946a5a,
      grass: 0xb5a448, trim: 0xffe2b4, glow: 0.35, accent: 0xff8c5c, leaf: [0xe0783a, 0xf0a244, 0xc65836], flower: [0xffe08a, 0xff9a7a, 0xfff0d0], wood: 0xb0744a, exposure: 1.0, night: 0.25, bloom: 0.3 },
    { name: "Lentera Malam", skyTop: 0x080c28, skyHor: 0x3a3a7a, skyLow: 0x1c2048, sun: [0.32, 0.5, -0.6], sunCol: 0xc4d4ff, sunI: 1.15, hemiSky: 0x6070b0, hemiGround: 0x1c1c34, hemiI: 0.75,
      fog: 0x2c2f60, fogNear: 45, fogFar: 270, cloud: 0x6066a2, cloudShade: 0x262a54, stone: 0x97a0c4, plaza: 0xa3a6cc, goal: 0xc7c0ff, start: 0x9ab4c8, body: 0x4a5278, rock: 0x414a72,
      grass: 0x4c8a86, trim: 0x8eeaff, glow: 0.95, accent: 0x8c7eff, leaf: [0x3e8c8c, 0x5aa2b2, 0x2e7078], flower: [0xa0f0ff, 0xffb4f0, 0xfff0a4], wood: 0x8a6a5a, exposure: 1.08, night: 1, bloom: 0.55 }
  ];

  // ---------- tekstur buatan kode ----------
  function rnd(seed) { return C.mulberry(seed); }
  function dataTex(w, h, fill, srgb, repeat) {
    const data = new Uint8Array(w * h * 4);
    fill(data, w, h);
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    t.wrapS = t.wrapT = repeat === false ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }
  // derau nilai yang berulang (periode p)
  function makeNoise(seed, p) {
    const r = rnd(seed), g = new Float32Array(p * p);
    for (let i = 0; i < g.length; i++) g[i] = r();
    return function (x, y) {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const a = ((xi % p) + p) % p, b = ((yi % p) + p) % p, a1 = (a + 1) % p, b1 = (b + 1) % p;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const top = g[b * p + a] * (1 - u) + g[b * p + a1] * u, bot = g[b1 * p + a] * (1 - u) + g[b1 * p + a1] * u;
      return top * (1 - v) + bot * v;
    };
  }
  function normalFromHeight(H, w, h, strength) {
    return function (data) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const l = H[y * w + ((x - 1 + w) % w)], r = H[y * w + ((x + 1) % w)], u = H[((y - 1 + h) % h) * w + x], d = H[((y + 1) % h) * w + x];
        let nx = (l - r) * strength, ny = (u - d) * strength, nz = 1;
        const ln = Math.hypot(nx, ny, nz); nx /= ln; ny /= ln; nz /= ln;
        const i = (y * w + x) * 4;
        data[i] = (nx * 0.5 + 0.5) * 255; data[i + 1] = (ny * 0.5 + 0.5) * 255; data[i + 2] = (nz * 0.5 + 0.5) * 255; data[i + 3] = 255;
      }
    };
  }
  // batu lempeng tak beraturan (voronoi berulang): albedo abu hangat + normal
  function flagstoneTex(seed, S) {
    const r = rnd(seed), N = 22, pts = [];
    for (let i = 0; i < N; i++) pts.push([r(), r(), 0.78 + r() * 0.3, r()]);
    const nz = makeNoise(seed + 7, 32), nz2 = makeNoise(seed + 9, 64);
    const H = new Float32Array(S * S), A = new Float32Array(S * S * 3);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      let d1 = 9, d2 = 9, k = 0;
      for (let i = 0; i < N; i++) {
        let dx = Math.abs(u - pts[i][0]), dy = Math.abs(v - pts[i][1]);
        if (dx > 0.5) dx = 1 - dx; if (dy > 0.5) dy = 1 - dy;
        const d = dx * dx + dy * dy;
        if (d < d1) { d2 = d1; d1 = d; k = i; } else if (d < d2) d2 = d;
      }
      const edge = Math.sqrt(d2) - Math.sqrt(d1);
      const n = nz(u * 32, v * 32), n2 = nz2(u * 64, v * 64);
      const bevel = C.smooth((edge - 0.006) / 0.05);
      const h = bevel * (0.75 + 0.25 * pts[k][3]) + n * 0.08 + n2 * 0.04;
      H[y * S + x] = h;
      const tone = (0.7 + 0.3 * bevel) * pts[k][2] * (0.9 + 0.2 * n) * (0.93 + 0.1 * n2);
      const warm = pts[k][3] * 0.06;
      A[(y * S + x) * 3] = tone * (1 + warm); A[(y * S + x) * 3 + 1] = tone; A[(y * S + x) * 3 + 2] = tone * (1 - warm * 1.5);
    }
    const map = dataTex(S, S, (d) => { for (let i = 0; i < S * S; i++) { d[i * 4] = clamp(A[i * 3] * 235, 0, 255); d[i * 4 + 1] = clamp(A[i * 3 + 1] * 235, 0, 255); d[i * 4 + 2] = clamp(A[i * 3 + 2] * 235, 0, 255); d[i * 4 + 3] = 255; } }, true);
    const nmap = dataTex(S, S, normalFromHeight(H, S, S, 4), false);
    const rough = dataTex(S, S, (d) => { for (let i = 0; i < S * S; i++) { const g = 150 + (1 - H[i]) * 90; d[i * 4] = 255; d[i * 4 + 1] = clamp(g, 0, 255); d[i * 4 + 2] = 0; d[i * 4 + 3] = 255; } }, false);
    return { map, nmap, rough };
  }
  // batu kasar berlapis untuk bagian bawah pulau
  function rockTex(seed, S) {
    const nz = makeNoise(seed, 16), nz2 = makeNoise(seed + 3, 64);
    const H = new Float32Array(S * S);
    const map = dataTex(S, S, (d) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const strata = 0.5 + 0.5 * Math.sin((v * 5 + nz(u * 16, v * 4) * 2.4) * Math.PI * 2) * 0.5 + nz(u * 16 + 3, v * 16) * 0.5;
        const n = nz2(u * 64, v * 64);
        const h = strata * 0.6 + n * 0.4;
        H[y * S + x] = h;
        const t = (0.62 + 0.3 * h) * 240;
        const i = (y * S + x) * 4;
        d[i] = t; d[i + 1] = t * 0.97; d[i + 2] = t * 0.93; d[i + 3] = 255;
      }
    }, true);
    const nmap = dataTex(S, S, normalFromHeight(H, S, S, 2.2), false);
    return { map, nmap };
  }
  function woodTex(seed) {
    const S = 128, nz = makeNoise(seed, 16), nz2 = makeNoise(seed + 5, 64);
    const H = new Float32Array(S * S);
    const map = dataTex(S, S, (d) => {
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x / S, v = y / S;
        const plank = Math.floor(u * 4), pu = u * 4 - plank;
        const seam = C.smooth(Math.min(pu, 1 - pu) / 0.05);
        const grain = 0.5 + 0.5 * Math.sin((v * 18 + nz(u * 16 + plank * 3, v * 2) * 3 + plank * 1.7) * Math.PI * 2);
        const n = nz2(u * 64, v * 64);
        const h = seam * (0.8 + 0.2 * grain);
        H[y * S + x] = h;
        const t = (0.55 + 0.25 * grain + 0.1 * n) * (0.55 + 0.45 * seam) * (0.92 + 0.16 * ((plank * 37) % 5) / 5);
        const i = (y * S + x) * 4;
        d[i] = t * 255; d[i + 1] = t * 225; d[i + 2] = t * 190; d[i + 3] = 255;
      }
    }, true);
    const nmap = dataTex(S, S, normalFromHeight(H, S, S, 4), false);
    return { map, nmap };
  }
  function haloTex() {
    return dataTex(64, 64, (d, w, h) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const dx = (x + 0.5) / w - 0.5, dy = (y + 0.5) / h - 0.5, r = Math.sqrt(dx * dx + dy * dy) * 2;
        const a = Math.pow(Math.max(0, 1 - r), 2.2);
        const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = a * 255;
      }
    }, false, false);
  }
  function cloudTex() {
    const nz = makeNoise(41, 16), nz2 = makeNoise(43, 32);
    return dataTex(128, 128, (d, w, h) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const u = x / w, v = y / h, dx = u - 0.5, dy = (v - 0.55) * 1.35;
        const r = Math.sqrt(dx * dx + dy * dy) * 2;
        const f = nz(u * 8, v * 8) * 0.6 + nz2(u * 16, v * 16) * 0.4;
        const a = C.smooth((1 - r) * 1.6 + (f - 0.5) * 1.3) * C.smooth(v * 3);
        const i = (y * w + x) * 4; const shade = 0.7 + 0.3 * (1 - v) + 0.1 * f;
        d[i] = d[i + 1] = d[i + 2] = clamp(shade * 255, 0, 255); d[i + 3] = a * 255;
      }
    }, false, false);
  }
  // kulit kelereng: tekstur equirect
  const SKINS = [
    { name: "Embun", need: 0, base: [0.78, 0.9, 1.0], bands: [[0.25, 0.55, 1.0], [0.4, 0.95, 0.9], [1.0, 1.0, 1.0]], kind: "swirl" },
    { name: "Pelangi", need: 5, base: [1, 1, 1], bands: [[1, 0.35, 0.4], [1, 0.75, 0.25], [0.35, 0.85, 0.45], [0.3, 0.55, 1], [0.7, 0.4, 1]], kind: "swirl" },
    { name: "Bara", need: 10, base: [0.25, 0.05, 0.02], bands: [[1, 0.45, 0.1], [1, 0.82, 0.3], [0.8, 0.15, 0.08]], kind: "lava" },
    { name: "Giok", need: 16, base: [0.2, 0.55, 0.38], bands: [[0.55, 0.9, 0.7], [0.1, 0.35, 0.25], [0.85, 1, 0.9]], kind: "cloud" },
    { name: "Galaksi", need: 22, base: [0.05, 0.04, 0.16], bands: [[0.55, 0.35, 1], [0.2, 0.75, 1], [1, 0.5, 0.85]], kind: "galaxy" },
    { name: "Emas", need: 30, base: [0.95, 0.72, 0.3], bands: [[1, 0.9, 0.55], [0.75, 0.5, 0.15], [1, 1, 0.85]], kind: "gold" }
  ];
  const skinCache = {};
  function skinTex(i) {
    if (skinCache[i]) return skinCache[i];
    const s = SKINS[i], W = 256, Hh = 128, nz = makeNoise(100 + i, 16), nz2 = makeNoise(200 + i, 32), r = rnd(300 + i);
    const stars = [];
    if (s.kind === "galaxy") for (let k = 0; k < 90; k++) stars.push([r() * W, r() * Hh, r()]);
    const t = dataTex(W, Hh, (d) => {
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
        const u = x / W, v = y / Hh;
        const f = nz(u * 16, v * 8) * 0.65 + nz2(u * 32, v * 16) * 0.35;
        let c = s.base.slice();
        if (s.kind === "swirl") {
          const band = (u * 3 + v * 1.5 + f * 1.2) % 1;
          const bi = Math.floor(((u * 3 + v * 1.5 + f * 1.2) % s.bands.length + s.bands.length) % s.bands.length);
          const w = C.smooth(1 - Math.abs(band - 0.5) * 4.5);
          const b = s.bands[bi];
          c = [c[0] * (1 - w) + b[0] * w, c[1] * (1 - w) + b[1] * w, c[2] * (1 - w) + b[2] * w];
        } else if (s.kind === "lava") {
          const k = C.smooth((f - 0.42) * 6);
          const b = s.bands[Math.floor(f * 3) % 3];
          c = [c[0] * (1 - k) + b[0] * k, c[1] * (1 - k) + b[1] * k, c[2] * (1 - k) + b[2] * k];
        } else if (s.kind === "cloud") {
          const k = f;
          c = [s.bands[1][0] * (1 - k) + s.bands[0][0] * k, s.bands[1][1] * (1 - k) + s.bands[0][1] * k, s.bands[1][2] * (1 - k) + s.bands[0][2] * k];
          const vein = C.smooth(1 - Math.abs(Math.sin((u * 6 + f * 3) * Math.PI)) * 12);
          c = [c[0] + vein * 0.25, c[1] + vein * 0.2, c[2] + vein * 0.22];
        } else if (s.kind === "galaxy") {
          const arm = C.smooth(1 - Math.abs(((u * 2 + v + f * 0.8) % 1) - 0.5) * 3);
          const b = s.bands[Math.floor(u * 3 + f * 2) % 3];
          c = [c[0] + b[0] * arm * 0.6, c[1] + b[1] * arm * 0.6, c[2] + b[2] * arm * 0.6];
        } else if (s.kind === "gold") {
          const k = 0.5 + 0.5 * Math.sin((v * 6 + f * 2) * Math.PI);
          c = [c[0] * (0.8 + 0.3 * k), c[1] * (0.8 + 0.3 * k), c[2] * (0.75 + 0.3 * k)];
        }
        const i = (y * W + x) * 4;
        d[i] = clamp(c[0] * 255, 0, 255); d[i + 1] = clamp(c[1] * 255, 0, 255); d[i + 2] = clamp(c[2] * 255, 0, 255); d[i + 3] = 255;
      }
      for (const [sx, sy, b] of stars) { const i = (Math.floor(sy) * W + Math.floor(sx)) * 4; d[i] = d[i + 1] = d[i + 2] = 180 + b * 75; }
    }, true);
    skinCache[i] = t;
    return t;
  }
  function skinCss(i) {
    const s = SKINS[i], b = s.bands, c = (a) => "rgb(" + a.map((x) => Math.round(x * 255)).join(",") + ")";
    return "radial-gradient(circle at 35% 30%, #fff 0 8%, transparent 9%), conic-gradient(" + [s.base, ...b, s.base].map(c).join(",") + ")";
  }

  const TS = qLevel >= 2 ? 512 : 256;
  const texStone = flagstoneTex(11, TS);
  const texRock = rockTex(21, 256);
  const texWood = woodTex(31);
  const texHalo = haloTex();
  const texCloud = cloudTex();

  // ---------- langit ----------
  const skyU = {
    uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uLow: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(0.4, 0.6, 0.3) }, uSunCol: { value: new THREE.Color() }, uNight: { value: 0 }, uTime: { value: 0 }
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.9999; }",
    fragmentShader: [
      "uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uNight; uniform float uTime; varying vec3 vDir;",
      "float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }",
      "void main(){ vec3 d = normalize(vDir); float y = d.y;",
      "  vec3 c = y > 0.0 ? mix(uHor, uTop, pow(clamp(y, 0.0, 1.0), 0.6)) : mix(uHor, uLow, clamp(-y * 3.0, 0.0, 1.0));",
      "  float s = max(dot(d, normalize(uSun)), 0.0);",
      "  float disc = smoothstep(0.9993, 0.9997, s);",
      "  c += uSunCol * (disc * (3.0 - uNight * 1.5) + pow(s, 12.0) * 0.32 * (1.0 - uNight * 0.6) + pow(s, 3.0) * 0.1);",
      "  if (uNight > 0.5 && y > 0.02) {",
      "    vec2 g = vec2(atan(d.z, d.x) * 90.0, asin(clamp(y, -1.0, 1.0)) * 90.0);",
      "    vec2 cell = floor(g); vec2 f = fract(g) - 0.5;",
      "    float r = h21(cell);",
      "    float st = step(0.93, r) * smoothstep(0.16, 0.0, length(f + (vec2(h21(cell + 7.0), h21(cell + 3.0)) - 0.5) * 0.6));",
      "    float tw = 0.6 + 0.4 * sin(uTime * (1.0 + r * 3.0) + r * 40.0);",
      "    c += vec3(0.85, 0.9, 1.0) * st * tw * smoothstep(0.02, 0.3, y) * 1.4;",
      "  }",
      "  gl_FragColor = vec4(c, 1.0);",
      "  #include <tonemapping_fragment>",
      "  #include <colorspace_fragment>",
      "}"
    ].join("\n")
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  // lingkungan (pantulan) dari langit
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null;
  function buildEnv() {
    const envScene = new THREE.Scene();
    const m = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat);
    envScene.add(m);
    // bidang terang "awan" di bawah untuk pantulan
    const low = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: new THREE.Color(theme.cloud).multiplyScalar(0.8), side: THREE.DoubleSide }));
    low.rotation.x = -Math.PI / 2; low.position.y = -20;
    envScene.add(low);
    const old = envRT;
    envRT = pmrem.fromScene(envScene, 0.03);
    scene.environment = safeMode ? null : envRT.texture;
    if (old) old.dispose();
    m.geometry.dispose(); low.geometry.dispose(); low.material.dispose();
  }

  // ---------- cahaya ----------
  const hemi = new THREE.HemisphereLight(0xffffff, 0x556655, 1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.5);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  const SH = 22;
  Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 120 });
  scene.add(sun); scene.add(sun.target);
  function applyShadow() {
    const s = Q().shadow;
    renderer.shadowMap.enabled = s > 0 && !safeMode;
    sun.castShadow = s > 0 && !safeMode;
    if (s > 0) { sun.shadow.mapSize.set(s, s); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  }

  // ---------- material ----------
  const hookMats = [];
  function stdMat(o) { const m = new THREE.MeshStandardMaterial(o); hookMats.push(m); return m; }
  let theme = THEMES[0];
  const M = {};
  function makeMaterials() {
    const t = theme;
    const stone = (col) => stdMat({ color: col, map: texStone.map, normalMap: texStone.nmap, normalScale: new THREE.Vector2(0.9, 0.9), roughnessMap: texStone.rough, roughness: 1, metalness: 0 });
    M.cap = stone(t.stone); M.plaza = stone(t.plaza); M.goal = stone(t.goal); M.start = stone(t.start);
    M.crumble = stone(new THREE.Color(t.stone).multiplyScalar(0.78).lerp(new THREE.Color(0xc0703a), 0.25));
    M.ice = stdMat({ color: 0xcdeeff, roughness: 0.06, metalness: 0.0, normalMap: texStone.nmap, normalScale: new THREE.Vector2(0.15, 0.15), envMapIntensity: 1.6, transparent: true, opacity: 0.86 });
    M.body = stdMat({ color: t.body, map: texRock.map, normalMap: texRock.nmap, roughness: 0.95, vertexColors: true });
    M.rock = stdMat({ color: t.rock, map: texRock.map, normalMap: texRock.nmap, roughness: 0.95, vertexColors: true, flatShading: true });
    M.rail = stdMat({ color: new THREE.Color(t.stone).multiplyScalar(0.92), map: texStone.map, normalMap: texStone.nmap, roughness: 0.9 });
    M.trim = stdMat({ color: t.trim, emissive: t.trim, emissiveIntensity: t.glow, roughness: 0.4, metalness: 0.1 });
    M.wood = stdMat({ color: t.wood, map: texWood.map, normalMap: texWood.nmap, roughness: 0.8 });
    M.metal = stdMat({ color: 0xd6dce6, roughness: 0.32, metalness: 0.6 });
    M.dark = stdMat({ color: 0x3a3f4a, roughness: 0.6, metalness: 0.4 });
    M.piston = stdMat({ color: new THREE.Color(t.stone).lerp(new THREE.Color(0xd06050), 0.55), map: texStone.map, normalMap: texStone.nmap, roughness: 0.75 });
    M.pistonFace = stdMat({ color: 0xffe0a0, emissive: 0xff9a40, emissiveIntensity: 0.9 + t.glow * 0.5, roughness: 0.5 });
    M.sweep = stdMat({ color: 0xf0e6d8, roughness: 0.5, metalness: 0.2, map: stripes || (stripes = stripeTex()) });
    M.leaf = stdMat({ color: 0xffffff, roughness: 0.85, vertexColors: true, flatShading: true });
    M.trunk = stdMat({ color: 0x7a5a40, roughness: 0.9 });
    M.grass = stdMat({ color: t.grass, roughness: 1, vertexColors: true, side: THREE.DoubleSide });
    M.bumper = stdMat({ color: 0xff6f8e, roughness: 0.35, metalness: 0.05, emissive: 0xff2050, emissiveIntensity: 0.0 });
    M.bumpStem = stdMat({ color: 0xfff2e0, roughness: 0.6 });
    M.lantern = stdMat({ color: 0xffe6b0, emissive: 0xffb050, emissiveIntensity: 0.4 + t.glow, roughness: 0.5 });
    M.gem = stdMat({ color: 0x8ff5ff, emissive: 0x30d8ff, emissiveIntensity: 0.6 + t.glow * 0.3, roughness: 0.08, metalness: 0.3, flatShading: true, envMapIntensity: 2 });
  }
  let stripes = null;
  function stripeTex() {
    return dataTex(64, 16, (d, w, h) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const s = ((x + y) >> 3) & 1;
        const i = (y * w + x) * 4;
        if (s) { d[i] = 222; d[i + 1] = 70; d[i + 2] = 64; } else { d[i] = 250; d[i + 1] = 240; d[i + 2] = 225; }
        d[i + 3] = 255;
      }
    }, true);
  }

  // ---------- pembantu geometri ----------
  const tmpM = new THREE.Matrix4(), tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpColor = new THREE.Color();
  function colMatrix(R, c, out) {
    out = out || new THREE.Matrix4();
    out.set(R[0], R[3], R[6], c[0], R[1], R[4], R[7], c[1], R[2], R[5], R[8], c[2], 0, 0, 0, 1);
    return out;
  }
  // gabungkan banyak geometri (semua diubah ke non-indexed) dengan atribut position, normal, uv, color
  function merge(parts) {
    let n = 0;
    const prepared = parts.map((p) => { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo; n += g.attributes.position.count; return { g, p }; });
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
    let o = 0;
    const nm = new THREE.Matrix3();
    for (const { g, p } of prepared) {
      const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, Cc = g.attributes.color;
      nm.getNormalMatrix(p.m);
      for (let i = 0; i < P.count; i++) {
        tmpV.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(p.m);
        pos[(o + i) * 3] = tmpV.x; pos[(o + i) * 3 + 1] = tmpV.y; pos[(o + i) * 3 + 2] = tmpV.z;
        const wx = tmpV.x, wy = tmpV.y, wz = tmpV.z;
        tmpV.set(N.getX(i), N.getY(i), N.getZ(i)).applyMatrix3(nm).normalize();
        nor[(o + i) * 3] = tmpV.x; nor[(o + i) * 3 + 1] = tmpV.y; nor[(o + i) * 3 + 2] = tmpV.z;
        if (p.worldUV) {
          const ax = Math.abs(tmpV.x), ay = Math.abs(tmpV.y), az = Math.abs(tmpV.z), s = p.worldUV;
          let u, v;
          if (ay >= ax && ay >= az) { u = wx * s; v = wz * s; } else if (ax >= az) { u = wz * s; v = wy * s; } else { u = wx * s; v = wy * s; }
          uv[(o + i) * 2] = u; uv[(o + i) * 2 + 1] = v;
        } else if (U) { uv[(o + i) * 2] = U.getX(i) * (p.uvs || 1); uv[(o + i) * 2 + 1] = U.getY(i) * (p.uvs || 1); }
        let r = 1, gg = 1, b = 1;
        if (Cc) { r = Cc.getX(i); gg = Cc.getY(i); b = Cc.getZ(i); }
        if (p.tint) { r *= p.tint[0]; gg *= p.tint[1]; b *= p.tint[2]; }
        if (p.shadeY) { const k = clamp((wy - p.shadeY[0]) / (p.shadeY[1] - p.shadeY[0]), 0, 1); const f = 0.55 + 0.45 * k; r *= f; gg *= f; b *= f; }
        col[(o + i) * 3] = r; col[(o + i) * 3 + 1] = gg; col[(o + i) * 3 + 2] = b;
      }
      o += P.count;
      if (g !== p.geo) g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }
  // tutup batu bersudut tumpul: lebar 2hx, panjang 2hz, tebal t, puncak di y=0
  const capCache = new Map();
  function capGeo(hx, hz, t) {
    const key = hx.toFixed(2) + "|" + hz.toFixed(2) + "|" + t.toFixed(2);
    if (capCache.has(key)) return capCache.get(key);
    const b = Math.min(0.07, hx * 0.3, hz * 0.3), r = Math.min(0.14, hx * 0.4, hz * 0.4);
    const w = hx - b, d = hz - b;
    const s = new THREE.Shape();
    s.moveTo(-w + r, -d); s.lineTo(w - r, -d); s.quadraticCurveTo(w, -d, w, -d + r); s.lineTo(w, d - r); s.quadraticCurveTo(w, d, w - r, d);
    s.lineTo(-w + r, d); s.quadraticCurveTo(-w, d, -w, d - r); s.lineTo(-w, -d + r); s.quadraticCurveTo(-w, -d, -w + r, -d);
    const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.02, t - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 2 });
    g.rotateX(-Math.PI / 2);
    g.translate(0, -(t - 2 * b) - b, 0);
    g.computeVertexNormals();
    capCache.set(key, g);
    return g;
  }
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  function boxPart(m, sx, sy, sz, ox, oy, oz) {
    const mm = new THREE.Matrix4().makeTranslation(ox || 0, oy || 0, oz || 0).multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
    return new THREE.Matrix4().multiplyMatrices(m, mm);
  }
  // batu gantung (bagian bawah pulau) — ikosahedron acak memanjang ke bawah
  function rockGeo(seed, detail) {
    const g = new THREE.IcosahedronGeometry(1, detail == null ? 1 : detail);
    const P = g.attributes.position, nz = makeNoise(seed, 8);
    for (let i = 0; i < P.count; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      const n = nz(x * 2 + 4, z * 2 + y * 1.7 + 4);
      const k = 0.82 + 0.36 * n;
      x *= k; z *= k; y *= k;
      if (y > 0) y *= 0.08; else { const tpr = 1 + y * 0.55; x *= tpr; z *= tpr; y *= 1.0; }
      P.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  }
  const rockGeos = [rockGeo(3), rockGeo(5), rockGeo(8)];
  function treeParts(m, s, rng, leafCols) {
    const parts = [];
    const trunk = new THREE.CylinderGeometry(0.09 * s, 0.14 * s, 1.1 * s, 6);
    parts.push({ geo: trunk, m: new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(0, 0.55 * s, 0)), mat: "trunk" });
    const n = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      const g = new THREE.IcosahedronGeometry((0.55 - i * 0.1) * s, 0);
      const c = new THREE.Color(leafCols[Math.floor(rng() * leafCols.length)]);
      const cols = new Float32Array(g.attributes.position.count * 3);
      for (let k = 0; k < g.attributes.position.count; k++) { const sh = 0.85 + 0.3 * (g.attributes.position.getY(k) / s + 0.5); cols[k * 3] = c.r * sh; cols[k * 3 + 1] = c.g * sh; cols[k * 3 + 2] = c.b * sh; }
      g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      parts.push({ geo: g, m: new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation((rng() - 0.5) * 0.3 * s, (1.15 + i * 0.42) * s, (rng() - 0.5) * 0.3 * s)), mat: "leaf" });
    }
    return parts;
  }

  // ---------- dunia level (mesh) ----------
  const levelGroup = new THREE.Group();
  scene.add(levelGroup);
  let LV = null, W = null;        // level aktif dan dunia fisika
  let vis = null;                 // objek tampilan level aktif
  const disposables = [];
  function track(o) { disposables.push(o); return o; }
  function clearLevel() {
    while (levelGroup.children.length) levelGroup.remove(levelGroup.children[0]);
    for (const d of disposables) if (d && d.dispose) d.dispose();
    disposables.length = 0;
    capCache.forEach((g) => g.dispose()); capCache.clear();
    for (const k in M) if (M[k] && M[k].dispose) M[k].dispose();
    hookMats.length = 0;
  }
  function addMesh(geo, mat, opts) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = !!(opts && opts.cast);
    m.receiveShadow = opts && opts.recv === false ? false : true;
    if (opts && opts.matrix) { m.matrixAutoUpdate = false; m.matrix.copy(opts.matrix); }
    levelGroup.add(m);
    track(geo);
    return m;
  }

  function buildLevelVisual(lv) {
    clearLevel();
    theme = THEMES[lv.theme];
    makeMaterials();
    applyTheme();
    const rng = rnd(500 + lv.index * 13);
    const groups = { cap: [], plaza: [], goal: [], start: [], ice: [], body: [], rail: [], trim: [], rock: [], leaf: [], trunk: [], grass: [] };
    const dyn = [];
    const capT = 0.34;
    vis = { dyn, crumbs: new Map(), bumpers: [], pads: [], boosts: [], gems: null, gemList: lv.gems, cps: [], goal: null, lanterns: [] };
    let minY = Infinity, maxY = -Infinity;
    for (const c of lv.cols) { minY = Math.min(minY, c.c[1]); maxY = Math.max(maxY, c.c[1]); }
    vis.minY = minY; vis.maxY = maxY;
    const decorK = Q().decor;
    for (const c of lv.cols) {
      const m = colMatrix(c.R, c.c);
      if (c.type === "box" && (c.role === "floor" || c.role === "ice")) {
        const top = new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(0, c.hy, 0));
        const skin = c.role === "ice" ? "ice" : (c.skin === "plaza" || c.skin === "goal" || c.skin === "start" ? c.skin : "cap");
        groups[skin].push({ geo: capGeo(c.hx, c.hz, capT), m: top, worldUV: 0.42 });
        // badan batu di bawah tutup
        const bh = c.hy * 2 - capT + 0.05;
        groups.body.push({ geo: boxGeo, m: boxPart(m, c.hx * 2 - 0.2, bh, c.hz * 2 - 0.2, 0, c.hy - capT - bh / 2 + 0.03, 0), worldUV: 0.3, shadeY: [c.c[1] - c.hy - 0.2, c.c[1] + c.hy] });
        // batu gantung di bawah lempeng
        if (rng() < 0.85 * decorK || c.skin) {
          const span = Math.min(c.hx, c.hz);
          const depth = 1.2 + rng() * 2.6 + span * 0.5;
          const rm = new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().compose(tmpV.set((rng() - 0.5) * 0.4, -c.hy + 0.15 - 0.1 * depth, (rng() - 0.5) * 0.4), tmpQ.setFromAxisAngle(tmpS.set(0, 1, 0), rng() * 6.28), new THREE.Vector3(c.hx * 0.92, depth, c.hz * 0.92)));
          groups.rock.push({ geo: rockGeos[Math.floor(rng() * 3)], m: rm, worldUV: 0.35, shadeY: [c.c[1] - depth - 1, c.c[1]] });
        }
        // rumput dan bunga di tepi lempeng tanpa pagar
        if (Q().tufts && (c.skin === "start" || c.skin === "goal" || rng() < 0.35)) addTufts(groups, c, m, rng);
      } else if (c.type === "box" && c.role === "rail") {
        // pagar berpilar: alas, pegangan atas, dan tiang-tiang kecil (tabrakannya tetap satu kotak)
        const H2 = c.hy * 2, long = c.hz >= c.hx, L2 = (long ? c.hz : c.hx) * 2;
        groups.rail.push({ geo: boxGeo, m: boxPart(m, long ? c.hx * 2 + 0.04 : L2, 0.18, long ? L2 : c.hz * 2 + 0.04, 0, -c.hy + 0.09, 0), worldUV: 0.45 });
        groups.rail.push({ geo: boxGeo, m: boxPart(m, long ? c.hx * 2 + 0.02 : L2, 0.16, long ? L2 : c.hz * 2 + 0.02, 0, c.hy - 0.17, 0), worldUV: 0.45 });
        const np = Math.max(2, Math.round(L2 / 0.9) + 1);
        for (let k = 0; k < np; k++) {
          const a = -L2 / 2 + 0.1 + (L2 - 0.2) * k / (np - 1);
          groups.rail.push({ geo: boxGeo, m: boxPart(m, long ? c.hx * 1.3 : 0.16, H2 - 0.3, long ? 0.16 : c.hz * 1.3, long ? 0 : a, -0.06, long ? a : 0), worldUV: 0.45 });
        }
        groups.trim.push({ geo: boxGeo, m: boxPart(m, long ? c.hx * 2 + 0.06 : L2 + 0.02, 0.08, long ? L2 + 0.02 : c.hz * 2 + 0.06, 0, c.hy - 0.04, 0) });
      } else if (c.role === "crumble") {
        const g = new THREE.Group();
        const cap = new THREE.Mesh(capGeo(c.hx, c.hz, capT), M.crumble); cap.position.y = c.hy; cap.castShadow = false; cap.receiveShadow = true;
        const bodyH = 0.42;
        const body = new THREE.Mesh(boxGeo, M.body); body.scale.set(c.hx * 2 - 0.3, bodyH, c.hz * 2 - 0.3); body.position.y = c.hy - capT - bodyH / 2 + 0.03;
        g.add(cap); g.add(body);
        // garis retak: tiga balok tipis gelap
        for (let k = 0; k < 3; k++) {
          const cr = new THREE.Mesh(boxGeo, M.dark); cr.scale.set(0.05, 0.02, c.hz * (0.6 + rng() * 0.6)); cr.rotation.y = (rng() - 0.5) * 1.6; cr.position.set((rng() - 0.5) * c.hx, c.hy + 0.005, (rng() - 0.5) * c.hz * 0.5); g.add(cr);
        }
        g.matrixAutoUpdate = false; g.matrix.copy(m);
        levelGroup.add(g);
        vis.crumbs.set(c.id, { g, c, base: m.clone() });
      } else if (c.role === "mover") {
        const g = new THREE.Group();
        const top = new THREE.Mesh(boxGeo, M.wood); top.scale.set(c.hx * 2, 0.26, c.hz * 2); top.position.y = c.hy - 0.13; top.castShadow = true; top.receiveShadow = true;
        const frame = new THREE.Mesh(boxGeo, M.metal); frame.scale.set(c.hx * 2 + 0.08, 0.16, c.hz * 2 + 0.08); frame.position.y = c.hy - 0.33; frame.castShadow = true;
        const under = new THREE.Mesh(rockGeos[1], M.rock); under.scale.set(c.hx * 0.75, 0.9, c.hz * 0.75); under.position.y = c.hy - 0.4;
        g.add(top); g.add(frame); g.add(under);
        // lampu kecil di sudut
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = new THREE.Mesh(boxGeo, M.trim); l.scale.set(0.16, 0.1, 0.16); l.position.set(sx * (c.hx - 0.12), c.hy + 0.02, sz * (c.hz - 0.12)); g.add(l); }
        g.matrixAutoUpdate = false;
        levelGroup.add(g);
        dyn.push({ c, g });
      } else if (c.role === "piston") {
        const g = new THREE.Group();
        const b = new THREE.Mesh(capGeo(c.hx, c.hz, c.hy * 2), M.piston); b.position.y = c.hy; b.castShadow = true; b.receiveShadow = true;
        const face = new THREE.Mesh(boxGeo, M.pistonFace); face.scale.set(0.06, c.hy * 1.1, c.hz * 1.2);
        const side = c.side || 1;
        face.position.set(-side * (c.hx + 0.02), 0, 0);
        g.add(b); g.add(face);
        g.matrixAutoUpdate = false;
        levelGroup.add(g);
        dyn.push({ c, g });
      } else if (c.role === "sweeper") {
        const g = new THREE.Group();
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, c.hx * 2, 12, 1), M.sweep); arm.rotation.z = Math.PI / 2; arm.castShadow = true;
        track(arm.geometry);
        const caps = [-1, 1].map((s) => { const k = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), M.metal); k.position.x = s * c.hx; track(k.geometry); return k; });
        g.add(arm); caps.forEach((k) => g.add(k));
        g.matrixAutoUpdate = false;
        levelGroup.add(g);
        dyn.push({ c, g });
      } else if (c.type === "cyl" && c.role === "post") {
        const post = addMesh(new THREE.CylinderGeometry(c.r, c.r * 1.15, c.hh * 2, 16), M.metal, { cast: true });
        post.position.set(c.c[0], c.c[1], c.c[2]);
        const top = addMesh(new THREE.SphereGeometry(c.r * 0.9, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M.lantern, {});
        top.position.set(c.c[0], c.c[1] + c.hh, c.c[2]);
      } else if (c.role === "bumper") {
        const g = new THREE.Group();
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(c.r * 0.55, c.r * 0.7, c.hh * 1.6, 14), M.bumpStem); stem.position.y = -c.hh * 0.2; stem.castShadow = true; track(stem.geometry);
        const capm = new THREE.Mesh(new THREE.SphereGeometry(c.r * 1.08, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), M.bumper); capm.position.y = c.hh * 0.05; capm.scale.y = 0.95; capm.castShadow = true; track(capm.geometry);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(c.r * 1.02, 0.07, 8, 24), M.trim); ring.rotation.x = Math.PI / 2; ring.position.y = c.hh * 0.08; track(ring.geometry);
        g.add(stem); g.add(capm); g.add(ring);
        g.position.set(c.c[0], c.c[1], c.c[2]);
        levelGroup.add(g);
        vis.bumpers.push({ c, g, capm, t: 9 });
      } else if (c.role === "pad") {
        const u = { uTime: { value: 0 }, uCol: { value: new THREE.Color(0x6ff7c8) }, uHit: { value: 0 } };
        const mat = new THREE.ShaderMaterial({
          uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
          vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
          fragmentShader: "uniform float uTime; uniform vec3 uCol; uniform float uHit; varying vec2 vUv; void main(){ vec2 p = vUv - 0.5; float r = length(p) * 2.0; float rings = smoothstep(0.35, 0.0, abs(fract(r * 2.5 - uTime * 1.6) - 0.5)) * (1.0 - r); float edge = smoothstep(0.08, 0.0, abs(r - 0.92)); float a = clamp(rings * 0.8 + edge + uHit, 0.0, 1.0) * step(r, 1.0); gl_FragColor = vec4(uCol * a * 1.6, a); }"
        });
        track(mat);
        const disk = addMesh(new THREE.CircleGeometry(c.r, 32), mat, { recv: false });
        disk.rotation.x = -Math.PI / 2; disk.position.set(c.c[0], c.c[1] + c.hh + 0.012, c.c[2]);
        const base = addMesh(new THREE.CylinderGeometry(c.r, c.r * 1.05, c.hh * 2, 28), M.metal, {});
        base.position.set(c.c[0], c.c[1], c.c[2]);
        vis.pads.push({ c, u });
      } else if (c.role === "boost") {
        const u = { uTime: { value: 0 }, uCol: { value: new THREE.Color(0xffc65a) } };
        const mat = new THREE.ShaderMaterial({
          uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
          vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
          fragmentShader: "uniform float uTime; uniform vec3 uCol; varying vec2 vUv; void main(){ float y = vUv.y * 3.0 - uTime * 2.2; float chev = fract(y + abs(vUv.x - 0.5) * 1.6); float a = smoothstep(0.55, 0.35, chev) * smoothstep(0.2, 0.32, chev); float edge = smoothstep(0.46, 0.5, abs(vUv.x - 0.5)); a = max(a, edge) * 0.95; gl_FragColor = vec4(uCol * a * 1.7, a); }"
        });
        track(mat);
        const pl = addMesh(new THREE.PlaneGeometry(c.hx * 2, c.hz * 2), mat, { recv: false });
        const mm = colMatrix(c.R, [c.c[0], c.c[1] + c.hy + 0.015, c.c[2]]).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2));
        pl.matrixAutoUpdate = false; pl.matrix.copy(mm);
        vis.boosts.push({ c, u });
      }
    }
    // pulau hiasan di sekitar lintasan
    addIslands(groups, lv, rng);
    const mats = { cap: M.cap, plaza: M.plaza, goal: M.goal, start: M.start, ice: M.ice, body: M.body, rail: M.rail, trim: M.trim, rock: M.rock, leaf: M.leaf, trunk: M.trunk, grass: M.grass };
    for (const k in groups) {
      if (!groups[k].length) continue;
      const geo = merge(groups[k]);
      const mesh = addMesh(geo, mats[k], { cast: k !== "grass" && k !== "rock" && k !== "ice", recv: true });
      if (k === "rock" || k === "leaf") mesh.castShadow = k === "leaf";
    }
    buildGems(lv);
    buildMarks(lv);
    buildClouds(lv);
    buildBall();
  }
  function addTufts(groups, c, m, rng) {
    const n = Math.round(4 + rng() * 6);
    for (let i = 0; i < n; i++) {
      const side = rng() < 0.5 ? -1 : 1;
      const lx = side * (c.hx - 0.12 - rng() * 0.25), lz = (rng() * 2 - 1) * (c.hz - 0.2);
      const g = new THREE.ConeGeometry(0.1 + rng() * 0.08, 0.28 + rng() * 0.25, 4, 1);
      const col = new THREE.Color(rng() < 0.22 ? theme.flower[Math.floor(rng() * theme.flower.length)] : theme.grass).multiplyScalar(0.85 + rng() * 0.3);
      const cols = new Float32Array(g.attributes.position.count * 3);
      for (let k = 0; k < g.attributes.position.count; k++) { const sh = 0.6 + 0.4 * (g.attributes.position.getY(k) + 0.25); cols[k * 3] = col.r * sh; cols[k * 3 + 1] = col.g * sh; cols[k * 3 + 2] = col.b * sh; }
      g.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      groups.grass.push({ geo: g, m: new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().makeTranslation(lx, c.hy + 0.14, lz)) });
    }
  }
  function addIslands(groups, lv, rng) {
    const path = lv.path.filter((p) => !p.ride);
    const n = Math.round((10 + path.length * 0.35) * Q().decor);
    const lc = theme.leaf;
    for (let i = 0; i < n; i++) {
      const p = path[Math.floor(rng() * path.length)];
      const side = rng() < 0.5 ? -1 : 1;
      const dist = 16 + rng() * 40;
      const l = C.leftv(p.h);
      const x = p.x + l[0] * dist * side + (rng() - 0.5) * 8, z = p.z + l[2] * dist * side + (rng() - 0.5) * 8;
      // jangan menimpa lintasan
      let near = false;
      for (const q of path) if (Math.hypot(q.x - x, q.z - z) < 12) { near = true; break; }
      if (near) continue;
      const y = p.y - 4 - rng() * 14 + (rng() < 0.3 ? 8 : 0);
      const s = 2.2 + rng() * 4.5;
      const sy = s * (1.4 + rng());
      const m = new THREE.Matrix4().compose(tmpV.set(x, y, z), tmpQ.setFromAxisAngle(tmpS.set(0, 1, 0), rng() * 6.28), new THREE.Vector3(s, sy, s));
      groups.rock.push({ geo: rockGeos[Math.floor(rng() * 3)], m, worldUV: 0.25, shadeY: [y - s * 2.2, y] });
      // rumput di atas
      const top = y + sy * 0.1 + 0.05;
      const gm = new THREE.Matrix4().compose(tmpV.set(x, top, z), tmpQ.identity(), new THREE.Vector3(s * 1.02, 0.3, s * 1.02));
      const disc = new THREE.CylinderGeometry(1, 0.92, 1, 9, 1);
      const gc = new THREE.Color(theme.grass);
      const cols = new Float32Array(disc.attributes.position.count * 3);
      for (let k = 0; k < cols.length / 3; k++) { cols[k * 3] = gc.r; cols[k * 3 + 1] = gc.g; cols[k * 3 + 2] = gc.b; }
      disc.setAttribute("color", new THREE.BufferAttribute(cols, 3));
      groups.grass.push({ geo: disc, m: gm });
      const trees = Math.floor(rng() * 3.2 * Math.min(1.4, s / 3));
      for (let k = 0; k < trees; k++) {
        const a = rng() * 6.28, rr = rng() * s * 0.6;
        const tm = new THREE.Matrix4().makeTranslation(x + Math.cos(a) * rr, top + 0.12, z + Math.sin(a) * rr);
        for (const part of treeParts(tm, 1.1 + rng() * 1.4, rng, lc)) groups[part.mat].push({ geo: part.geo, m: part.m });
      }
    }
  }

  // ---------- permata ----------
  function buildGems(lv) {
    const n = lv.gems.length;
    if (!n) { vis.gems = null; return; }
    const g = new THREE.OctahedronGeometry(0.3, 0); g.scale(1, 1.35, 1); track(g);
    const im = new THREE.InstancedMesh(g, M.gem, n);
    im.castShadow = true;
    const hm = new THREE.SpriteMaterial({ map: texHalo, color: 0x7ff0ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
    track(hm);
    const halos = [];
    for (let i = 0; i < n; i++) { const s = new THREE.Sprite(hm); s.scale.set(1.5, 1.5, 1); s.position.set(lv.gems[i].x, lv.gems[i].y, lv.gems[i].z); levelGroup.add(s); halos.push(s); }
    levelGroup.add(im);
    vis.gems = { im, halos, pop: new Float32Array(n) };
  }
  // ---------- tanda: awal, titik simpan, gerbang ----------
  function buildMarks(lv) {
    for (const mk of lv.marks) {
      if (mk.type === "cp") {
        const l = C.leftv(mk.h);
        const posts = [];
        for (const s of [1, -1]) {
          const x = mk.x + l[0] * (mk.w / 2 + 0.35) * s, z = mk.z + l[2] * (mk.w / 2 + 0.35) * s;
          const p = addMesh(new THREE.CylinderGeometry(0.09, 0.12, 2.1, 8), M.metal, { cast: true }); p.position.set(x, mk.y + 1.05, z);
          const lantern = addMesh(new THREE.OctahedronGeometry(0.22, 0), M.lantern.clone(), {}); lantern.position.set(x, mk.y + 2.25, z);
          track(lantern.material);
          lantern.material.emissive.set(0x556070); lantern.material.emissiveIntensity = 0.4;
          posts.push(lantern);
        }
        vis.cps[mk.id] = { posts, on: false };
      } else if (mk.type === "pistonHouse") {
        const f = C.fwd(mk.h);
        const m = colMatrix(C.yawBasis(mk.h), [mk.x, mk.y, mk.z]);
        addMesh(boxGeo, M.rail, { cast: true, matrix: boxPart(m, (mk.w || 4.6) + 0.5, 1.75, 2.3, 0, 0.62, 0) });
        addMesh(boxGeo, M.trim, { matrix: boxPart(m, (mk.w || 4.6) + 0.56, 0.08, 0.12, 0, 1.5, 1.12) });
        addMesh(boxGeo, M.trim, { matrix: boxPart(m, (mk.w || 4.6) + 0.56, 0.08, 0.12, 0, 1.5, -1.12) });
        addMesh(rockGeos[2], M.rock, { matrix: new THREE.Matrix4().multiplyMatrices(m, new THREE.Matrix4().compose(tmpV.set(0, -0.2, 0), tmpQ.identity(), new THREE.Vector3(((mk.w || 4.6) + 0.5) * 0.55, 2.4, 1.3))) });
        void f;
      }
    }
    // gerbang akhir: cincin + pusaran + pilar cahaya
    const G = lv.goal;
    const gg = new THREE.Group();
    gg.position.set(G.x, G.y, G.z);
    gg.rotation.y = G.h;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.75, 0.16, 12, 48), M.trim); ring.position.y = 1.95; ring.castShadow = true; track(ring.geometry);
    const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.95, 0.05, 8, 48), M.metal); ring2.position.y = 1.95; track(ring2.geometry);
    const u = { uTime: { value: 0 }, uA: { value: new THREE.Color(theme.accent) }, uB: { value: new THREE.Color(0xffffff) } };
    const swirl = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform float uTime; uniform vec3 uA; uniform vec3 uB; varying vec2 vUv; void main(){ vec2 p = vUv - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x); float s = 0.5 + 0.5 * sin(a * 5.0 + r * 9.0 - uTime * 3.0); float m = smoothstep(1.0, 0.6, r) * (0.35 + 0.65 * s) * (0.4 + 0.6 * r); vec3 c = mix(uA, uB, s * (1.0 - r)); gl_FragColor = vec4(c * m * 1.3, m); }"
    });
    track(swirl);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.68, 48), swirl); disc.position.y = 1.95; track(disc.geometry);
    const beamU = { uTime: { value: 0 }, uCol: { value: new THREE.Color(theme.accent).lerp(new THREE.Color(0xffffff), 0.4) } };
    const beamM = new THREE.ShaderMaterial({
      uniforms: beamU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform float uTime; uniform vec3 uCol; varying vec2 vUv; void main(){ float a = pow(1.0 - vUv.y, 1.6) * (0.55 + 0.45 * sin(vUv.y * 20.0 - uTime * 4.0)) * 0.45; gl_FragColor = vec4(uCol * a, a); }"
    });
    track(beamM);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 28, 24, 1, true), beamM); beam.position.y = 14; track(beam.geometry);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, 0.16, 32), M.trim); base.position.y = 0.06; track(base.geometry);
    for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.0, 10), M.metal); p.position.set(s * 1.75, 0.95, 0); p.castShadow = true; track(p.geometry); gg.add(p); }
    gg.add(ring); gg.add(ring2); gg.add(disc); gg.add(beam); gg.add(base);
    levelGroup.add(gg);
    vis.goal = { g: gg, u, beamU, ring };
    // cincin penanda awal
    const S = lv.spawn;
    const sr = addMesh(new THREE.TorusGeometry(1.0, 0.06, 8, 36), M.trim, {}); sr.rotation.x = Math.PI / 2; sr.position.set(S.x, S.y - K.R + 0.03, S.z);
    // lentera melayang (senja dan malam)
    if (theme.glow > 0.2) {
      const lm = new THREE.SpriteMaterial({ map: texHalo, color: 0xffc070, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 });
      track(lm);
      const r = rnd(900 + lv.index);
      const path = lv.path.filter((p) => !p.ride);
      const n = Math.round(18 * Q().decor * theme.glow);
      const lanternGeo = new THREE.CylinderGeometry(0.16, 0.2, 0.38, 8); track(lanternGeo);
      for (let i = 0; i < n; i++) {
        const p = path[Math.floor(r() * path.length)], l = C.leftv(p.h), s = r() < 0.5 ? 1 : -1;
        const d = 4 + r() * 10;
        const x = p.x + l[0] * d * s, z = p.z + l[2] * d * s, y = p.y + 1.5 + r() * 5;
        const body = new THREE.Mesh(lanternGeo, M.lantern); body.position.set(x, y, z);
        const h = new THREE.Sprite(lm); h.scale.set(1.6, 1.6, 1); h.position.set(x, y, z);
        levelGroup.add(body); levelGroup.add(h);
        vis.lanterns.push({ body, h, y0: y, ph: r() * 6.28 });
      }
    }
  }
  // ---------- awan dan lautan awan ----------
  function buildClouds(lv) {
    const n = Q().clouds;
    const geo = new THREE.PlaneGeometry(1, 1); track(geo);
    const u = { uTex: { value: texCloud }, uCol: { value: new THREE.Color(theme.cloud) }, uShade: { value: new THREE.Color(theme.cloudShade) }, fogColor: { value: scene.fog.color }, fogNear: { value: scene.fog.near }, fogFar: { value: scene.fog.far } };
    const mat = new THREE.ShaderMaterial({
      uniforms: u, transparent: true, depthWrite: false,
      vertexShader: [
        "attribute vec4 aCloud; varying vec2 vUv; varying float vFog; varying float vA;",
        "void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(aCloud.xyz, 1.0);",
        "  mv.xy += position.xy * vec2(aCloud.w * 1.8, aCloud.w);",
        "  vFog = -mv.z; vA = 1.0; gl_Position = projectionMatrix * mv; }"
      ].join("\n"),
      fragmentShader: [
        "uniform sampler2D uTex; uniform vec3 uCol; uniform vec3 uShade; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying vec2 vUv; varying float vFog; varying float vA;",
        "void main(){ vec4 t = texture2D(uTex, vUv); vec3 c = mix(uShade, uCol, t.r); float f = smoothstep(fogNear, fogFar, vFog); c = mix(c, fogColor, f * 0.85);",
        "  float near = smoothstep(10.0, 34.0, vFog);",
        "  gl_FragColor = vec4(c, t.a * 0.92 * near * vA);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}"
      ].join("\n")
    });
    track(mat);
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = geo.index; ig.setAttribute("position", geo.attributes.position); ig.setAttribute("uv", geo.attributes.uv);
    const arr = new Float32Array(n * 4);
    const r = rnd(700 + lv.index);
    const path = lv.path.filter((p) => !p.ride);
    let cx = 0, cz = 0;
    for (const p of path) { cx += p.x; cz += p.z; }
    cx /= path.length; cz /= path.length;
    for (let i = 0; i < n; i++) {
      const p = path[Math.floor(r() * path.length)];
      const a = r() * 6.28, d = 26 + r() * 130;
      const below = r() < 0.75;
      arr[i * 4] = p.x + Math.cos(a) * d; arr[i * 4 + 2] = p.z + Math.sin(a) * d;
      arr[i * 4 + 1] = below ? vis.minY - 8 - r() * 22 : vis.maxY + 8 + r() * 26;
      arr[i * 4 + 3] = 10 + r() * 22;
    }
    ig.setAttribute("aCloud", new THREE.InstancedBufferAttribute(arr, 4));
    ig.instanceCount = n;
    track(ig);
    const mesh = new THREE.Mesh(ig, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    levelGroup.add(mesh);
    // lautan awan jauh di bawah
    const seaU = { uTime: { value: 0 }, uCol: { value: new THREE.Color(theme.cloud) }, uShade: { value: new THREE.Color(theme.cloudShade) }, fogColor: { value: scene.fog.color }, uSun: { value: new THREE.Vector3() }, uSunCol: { value: new THREE.Color(theme.sunCol) } };
    const seaM = new THREE.ShaderMaterial({
      uniforms: seaU, fog: false, depthWrite: false,
      vertexShader: "varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: [
        "uniform float uTime; uniform vec3 uCol; uniform vec3 uShade; uniform vec3 fogColor; uniform vec3 uSun; uniform vec3 uSunCol; varying vec3 vW;",
        "float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }",
        "float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }",
        "float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }",
        "void main(){ vec2 p = vW.xz * 0.012 + vec2(uTime * 0.004, uTime * 0.002);",
        "  float f = fbm(p) * 0.7 + fbm(p * 2.7 - uTime * 0.01) * 0.3;",
        "  float dist = length(vW.xz - cameraPosition.xz);",
        "  vec3 c = mix(uShade, uCol, smoothstep(0.32, 0.75, f));",
        "  c += uSunCol * pow(max(0.0, f - 0.55), 2.0) * 0.6 * max(0.0, uSun.y);",
        "  c = mix(c, fogColor, smoothstep(60.0, 520.0, dist) * 0.92);",
        "  gl_FragColor = vec4(c, 1.0);",
        "  #include <tonemapping_fragment>",
        "  #include <colorspace_fragment>",
        "}"
      ].join("\n")
    });
    track(seaM);
    const seaG = new THREE.PlaneGeometry(2400, 2400, 1, 1); track(seaG);
    const sea = new THREE.Mesh(seaG, seaM);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(cx, vis.minY - 34, cz);
    sea.renderOrder = -5;
    levelGroup.add(sea);
    vis.sea = { mesh: sea, u: seaU };
    vis.clouds = { mesh, u };
  }

  // ---------- kelereng ----------
  let ball = null, ballShadow = null, ghost = null;
  const ballQ = new THREE.Quaternion();
  function buildBall() {
    const geo = new THREE.SphereGeometry(K.R, 48, 32); track(geo);
    const mat = new THREE.MeshPhysicalMaterial({ map: skinTex(save.skin || 0), roughness: 0.14, metalness: SKINS[save.skin || 0].kind === "gold" ? 0.75 : 0.0, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.35 });
    if (SKINS[save.skin || 0].kind === "lava") { mat.emissive = new THREE.Color(0xff5a1a); mat.emissiveMap = mat.map; mat.emissiveIntensity = 0.55; }
    track(mat);
    hookMats.push(mat);
    ball = new THREE.Mesh(geo, mat);
    ball.castShadow = true;
    levelGroup.add(ball);
    // cahaya titik kecil dari kelereng di malam hari
    const gm = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.32, clearcoat: 1, depthWrite: false });
    track(gm);
    ghost = new THREE.Mesh(geo, gm);
    ghost.visible = false;
    levelGroup.add(ghost);
    const sm = new THREE.MeshBasicMaterial({ map: texHalo, color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });
    track(sm);
    const sg = new THREE.PlaneGeometry(1.6, 1.6); track(sg);
    ballShadow = new THREE.Mesh(sg, sm);
    ballShadow.rotation.x = -Math.PI / 2;
    ballShadow.renderOrder = 1;
    levelGroup.add(ballShadow);
  }

  // ---------- partikel ----------
  const PN = 260;
  const partGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3), pSize = new Float32Array(PN);
  partGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  partGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
  partGeo.setAttribute("size", new THREE.BufferAttribute(pSize, 1));
  const partMat = new THREE.ShaderMaterial({
    uniforms: { uTex: { value: texHalo }, uScale: { value: 400 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: "attribute float size; varying vec3 vC; uniform float uScale; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * uScale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }",
    fragmentShader: "uniform sampler2D uTex; varying vec3 vC; void main(){ float a = texture2D(uTex, gl_PointCoord).a; gl_FragColor = vec4(vC * a, a); }"
  });
  const parts = new THREE.Points(partGeo, partMat);
  parts.frustumCulled = false;
  parts.renderOrder = 3;
  scene.add(parts);
  const P = [];
  for (let i = 0; i < PN; i++) P.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1, s: 0.2, grav: 0 });
  let pNext = 0;
  function emit(x, y, z, vx, vy, vz, col, s, life, grav) {
    const p = P[pNext]; pNext = (pNext + 1) % PN;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.r = col.r; p.g = col.g; p.b = col.b; p.s = s; p.life = p.max = life; p.grav = grav || 0;
  }
  function burst(x, y, z, n, col, speed, s, life, grav) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, b = Math.random() * 2 - 1, q = Math.sqrt(1 - b * b), v = speed * (0.4 + Math.random() * 0.6);
      emit(x, y, z, Math.cos(a) * q * v, b * v + speed * 0.3, Math.sin(a) * q * v, col, s * (0.6 + Math.random() * 0.6), life * (0.6 + Math.random() * 0.6), grav);
    }
  }
  function updateParts(dt) {
    for (let i = 0; i < PN; i++) {
      const p = P[i];
      if (p.life > 0) {
        p.life -= dt; p.vy -= p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const k = Math.max(0, p.life / p.max);
        pPos[i * 3] = p.x; pPos[i * 3 + 1] = p.y; pPos[i * 3 + 2] = p.z;
        pCol[i * 3] = p.r * k; pCol[i * 3 + 1] = p.g * k; pCol[i * 3 + 2] = p.b * k;
        pSize[i] = p.s * (0.5 + 0.5 * k);
      } else pSize[i] = 0;
    }
    partGeo.attributes.position.needsUpdate = true; partGeo.attributes.color.needsUpdate = true; partGeo.attributes.size.needsUpdate = true;
  }

  // ---------- pasca-proses ----------
  const post = (function () {
    const quadGeo = new THREE.BufferGeometry();
    quadGeo.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadScene = new THREE.Scene();
    const quad = new THREE.Mesh(quadGeo, null);
    quad.frustumCulled = false;
    quadScene.add(quad);
    const VS = "varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }";
    const opts = { type: THREE.HalfFloatType, depthBuffer: false };
    let rtScene = null, rtA = null, rtB = null;
    const bright = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 0.9 } }, vertexShader: VS, depthTest: false, depthWrite: false,
      fragmentShader: "uniform sampler2D tMap; uniform vec2 texel; uniform float threshold; varying vec2 vUv; void main(){ vec3 c = texture2D(tMap, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tMap, vUv + texel * vec2(1.0, -1.0)).rgb + texture2D(tMap, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tMap, vUv + texel * vec2(1.0, 1.0)).rgb; c *= 0.25; float l = max(c.r, max(c.g, c.b)); float k = clamp((l - threshold) / max(l, 0.0001), 0.0, 1.0); gl_FragColor = vec4(min(c * k, vec3(8.0)), 1.0); }"
    });
    const blur = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
      fragmentShader: "uniform sampler2D tMap; uniform vec2 dir; varying vec2 vUv; void main(){ vec3 c = texture2D(tMap, vUv).rgb * 0.227; c += (texture2D(tMap, vUv + dir * 1.384).rgb + texture2D(tMap, vUv - dir * 1.384).rgb) * 0.316; c += (texture2D(tMap, vUv + dir * 3.230).rgb + texture2D(tMap, vUv - dir * 3.230).rgb) * 0.070; gl_FragColor = vec4(c, 1.0); }"
    });
    const comp = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: null }, tBloom: { value: null }, bloom: { value: 0.3 }, exposure: { value: 1.0 }, vignette: { value: 0.28 }, aspect: { value: 1 } }, vertexShader: VS, depthTest: false, depthWrite: false,
      fragmentShader: [
        "uniform sampler2D tScene; uniform sampler2D tBloom; uniform float bloom; uniform float exposure; uniform float vignette; uniform float aspect; varying vec2 vUv;",
        "vec3 aces(vec3 x){ x *= 0.6; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }",
        "vec3 toSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }",
        "float hash12(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }",
        "void main(){ vec3 c = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * bloom; c = aces(max(c * exposure * 1.6, vec3(0.0)));",
        "  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, 1.1);",
        "  vec2 q = (vUv - 0.5) * vec2(aspect, 1.0); c *= 1.0 - vignette * smoothstep(0.38, 1.05, length(q));",
        "  vec3 o = toSRGB(c); o += (hash12(gl_FragCoord.xy) - 0.5) / 255.0; gl_FragColor = vec4(o, 1.0); }"
      ].join("\n")
    });
    function pass(material, target) { quad.material = material; renderer.setRenderTarget(target); renderer.render(quadScene, quadCam); }
    function resize(w, h) {
      const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2);
      if (!rtScene) {
        rtScene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
        rtA = new THREE.WebGLRenderTarget(bw, bh, opts); rtB = new THREE.WebGLRenderTarget(bw, bh, opts);
      } else { rtScene.setSize(w, h); rtA.setSize(bw, bh); rtB.setSize(bw, bh); }
      comp.uniforms.aspect.value = w / Math.max(1, h);
    }
    function render(sc, cam, w, h) {
      if (!rtScene || rtScene.width !== w || rtScene.height !== h) resize(w, h);
      renderer.setRenderTarget(rtScene); renderer.render(sc, cam);
      const bw = rtA.width, bh = rtA.height;
      bright.uniforms.tMap.value = rtScene.texture; bright.uniforms.texel.value.set(1 / w, 1 / h); pass(bright, rtA);
      for (const s of [1, 2]) {
        blur.uniforms.tMap.value = rtA.texture; blur.uniforms.dir.value.set(s / bw, 0); pass(blur, rtB);
        blur.uniforms.tMap.value = rtB.texture; blur.uniforms.dir.value.set(0, s / bh); pass(blur, rtA);
      }
      comp.uniforms.tScene.value = rtScene.texture; comp.uniforms.tBloom.value = rtA.texture;
      pass(comp, null);
    }
    function dispose() { for (const r of [rtScene, rtA, rtB]) if (r) r.dispose(); rtScene = rtA = rtB = null; }
    return { render, dispose, comp };
  })();
  function usePost() { return Q().post && !safeMode && !(TEST && TEST.noPost); }
  function applyTone() { renderer.toneMapping = usePost() ? THREE.NoToneMapping : TONE; renderer.toneMappingExposure = theme.exposure; for (const m of hookMats) m.needsUpdate = true; skyMat.needsUpdate = true; }

  function applyTheme() {
    const t = theme;
    skyU.uTop.value.set(t.skyTop); skyU.uHor.value.set(t.skyHor); skyU.uLow.value.set(t.skyLow);
    skyU.uSun.value.set(t.sun[0], t.sun[1], t.sun[2]).normalize(); skyU.uSunCol.value.set(t.sunCol); skyU.uNight.value = t.night;
    scene.fog.color.set(t.fog); scene.fog.near = t.fogNear; scene.fog.far = t.fogFar;
    scene.background.set(t.fog);
    hemi.color.set(t.hemiSky); hemi.groundColor.set(t.hemiGround); hemi.intensity = t.hemiI;
    sun.color.set(t.sunCol); sun.intensity = t.sunI;
    post.comp.uniforms.bloom.value = t.bloom;
    post.comp.uniforms.exposure.value = t.exposure;
    applyTone();
    buildEnv();
  }

  function enterSafe() {
    if (safeMode) return;
    safeMode = true;
    scene.environment = null;
    post.dispose();
    applyShadow();
    applyTone();
    toast("Grafis disederhanakan supaya tetap jalan");
  }
  if (renderer.debug) renderer.debug.onShaderError = function () { if (!safeMode) setTimeout(enterSafe, 0); };

  // ---------- ukuran layar ----------
  const drawSize = new THREE.Vector2();
  let vw = 1, vh = 1;
  function resize() {
    vw = Math.max(1, window.innerWidth || 1); vh = Math.max(1, window.innerHeight || 1);
    const dpr = Math.min(window.devicePixelRatio || 1, Q().dpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(vw, vh, false);
    camera.aspect = vw / vh;
    camera.fov = vw / vh < 0.8 ? 66 : 55;
    camera.updateProjectionMatrix();
    renderer.getDrawingBufferSize(drawSize);
    partMat.uniforms.uScale.value = drawSize.y * 0.55;
  }
  window.addEventListener("resize", resize);

  // ---------- suara (Web Audio, semua dibuat kode) ----------
  const audio = (function () {
    let ctx = null, master, sfx, musicBus, noise, rollSrc, rollBP, rollG, humO, humG;
    const A = { ready: false, muted: !!save.muted, music: save.music !== false };
    function init() {
      if (ctx) { if (ctx.state === "suspended" && ctx.resume) ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = A.muted ? 0 : 0.8;
      const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
      sfx = ctx.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
      musicBus = ctx.createGain(); musicBus.gain.value = A.music ? 0.32 : 0; musicBus.connect(master);
      const len = Math.floor(ctx.sampleRate * 1.5);
      noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      rollSrc = ctx.createBufferSource(); rollSrc.buffer = noise; rollSrc.loop = true;
      rollBP = ctx.createBiquadFilter(); rollBP.type = "bandpass"; rollBP.frequency.value = 300; rollBP.Q.value = 0.8;
      rollG = ctx.createGain(); rollG.gain.value = 0;
      rollSrc.connect(rollBP); rollBP.connect(rollG); rollG.connect(sfx); rollSrc.start(0);
      humO = ctx.createOscillator(); humO.type = "sine"; humO.frequency.value = 55;
      humG = ctx.createGain(); humG.gain.value = 0; humO.connect(humG); humG.connect(sfx); humO.start(0);
      A.ready = true;
    }
    function now() { return ctx ? ctx.currentTime : 0; }
    function tone(type, f0, f1, dur, vol, when, dest) {
      if (!ctx) return;
      const t = now() + (when || 0);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(dest || sfx); o.start(t); o.stop(t + dur + 0.05);
    }
    function hiss(f0, f1, dur, vol, q, when) {
      if (!ctx) return;
      const t = now() + (when || 0);
      const s = ctx.createBufferSource(); s.buffer = noise;
      const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.Q.value = q || 1.2;
      f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(sfx); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
    }
    const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
    const S = {
      jump() { tone("sine", 260, 520, 0.16, 0.18); hiss(1800, 600, 0.14, 0.05, 0.8); },
      land(s) { const v = clamp(s / 14, 0.05, 0.5); tone("sine", 120, 60, 0.18, v * 0.6); hiss(500, 120, 0.12, v * 0.35, 0.7); },
      wall(s) { const v = clamp(s / 14, 0.04, 0.35); tone("triangle", 340, 220, 0.09, v * 0.5); },
      gem(n) { const k = PENTA[Math.min(PENTA.length - 1, n % 11)]; const f = 660 * Math.pow(2, k / 12); tone("sine", f, f, 0.5, 0.16); tone("sine", f * 2.01, f * 2.01, 0.35, 0.05); tone("triangle", f * 1.5, f * 1.5, 0.25, 0.04, 0.05); },
      boost() { hiss(400, 3200, 0.35, 0.16, 1.5); tone("sawtooth", 180, 700, 0.3, 0.05); },
      pad() { tone("sine", 220, 880, 0.35, 0.2); tone("triangle", 330, 1320, 0.3, 0.06, 0.03); },
      bump() { tone("triangle", 520, 300, 0.18, 0.2); tone("sine", 900, 600, 0.12, 0.06); },
      crack() { for (let i = 0; i < 3; i++) hiss(2400 - i * 500, 800, 0.06, 0.08, 3, i * 0.05); },
      cp() { tone("sine", 784, 784, 0.4, 0.12); tone("sine", 1175, 1175, 0.6, 0.1, 0.12); },
      fall() { tone("sine", 700, 140, 0.9, 0.12); hiss(1500, 200, 0.8, 0.06, 0.6); },
      push() { hiss(300, 120, 0.2, 0.15, 0.8); tone("square", 90, 60, 0.12, 0.04); },
      goal() { const base = [523, 659, 784, 1047, 1319]; base.forEach((f, i) => { tone("triangle", f, f, 0.5, 0.11, i * 0.08); tone("sine", f * 2, f * 2, 0.4, 0.03, i * 0.08); }); hiss(6000, 2000, 1.2, 0.05, 0.5, 0.2); },
      star(i) { const f = [880, 1109, 1319][i] || 880; tone("sine", f, f, 0.5, 0.14); tone("triangle", f * 1.5, f * 1.5, 0.35, 0.05, 0.03); },
      click() { tone("sine", 900, 700, 0.06, 0.06); }
    };
    // musik generatif lembut
    const KEYS = [{ root: 60, prog: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]], bpm: 84 }, { root: 57, prog: [[0, 3, 7, 10], [5, 8, 12, 15], [3, 7, 10, 14], [7, 10, 14, 17]], bpm: 76 }, { root: 62, prog: [[0, 3, 7, 10], [8, 12, 15, 19], [5, 8, 12, 15], [10, 14, 17, 20]], bpm: 66 }];
    let nextBar = 0, bar = 0, mKey = KEYS[0], melRng = C.mulberry(77);
    function midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }
    function musicTick() {
      if (!ctx || !A.music || A.muted) return;
      const t = now();
      if (nextBar < t) nextBar = t + 0.1;
      if (nextBar - t > 0.5) return;
      const beat = 60 / mKey.bpm, barLen = beat * 4, ch = mKey.prog[bar % mKey.prog.length];
      for (const n of ch) {
        const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
        o.type = "triangle"; o.frequency.value = midi(mKey.root + n - 12);
        f.type = "lowpass"; f.frequency.value = 900;
        g.gain.setValueAtTime(0.0001, nextBar); g.gain.exponentialRampToValueAtTime(0.045, nextBar + 0.6); g.gain.exponentialRampToValueAtTime(0.0001, nextBar + barLen + 0.4);
        o.connect(f); f.connect(g); g.connect(musicBus); o.start(nextBar); o.stop(nextBar + barLen + 0.5);
      }
      const bass = ctx.createOscillator(), bg = ctx.createGain();
      bass.type = "sine"; bass.frequency.value = midi(mKey.root + ch[0] - 24);
      bg.gain.setValueAtTime(0.0001, nextBar); bg.gain.exponentialRampToValueAtTime(0.09, nextBar + 0.05); bg.gain.exponentialRampToValueAtTime(0.0001, nextBar + barLen);
      bass.connect(bg); bg.connect(musicBus); bass.start(nextBar); bass.stop(nextBar + barLen + 0.1);
      for (let i = 0; i < 8; i++) {
        if (melRng() < 0.45) continue;
        const when = nextBar + i * beat / 2;
        const n = mKey.root + 12 + PENTA[Math.floor(melRng() * 7)];
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = "sine"; o.frequency.value = midi(n);
        g.gain.setValueAtTime(0.0001, when); g.gain.exponentialRampToValueAtTime(0.05, when + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, when + beat * 0.9);
        o.connect(g); g.connect(musicBus); o.start(when); o.stop(when + beat);
      }
      nextBar += barLen; bar++;
    }
    function setKey(i) { mKey = KEYS[i % KEYS.length]; bar = 0; }
    function roll(speed, grounded, role) {
      if (!ctx) return;
      const t = now();
      const k = grounded ? clamp(speed / 12, 0, 1) : 0;
      rollG.gain.setTargetAtTime(k * (role === "ice" ? 0.05 : role === "mover" ? 0.16 : 0.12), t, 0.06);
      rollBP.frequency.setTargetAtTime((role === "mover" ? 180 : role === "ice" ? 1800 : 260) + speed * 38, t, 0.08);
      humG.gain.setTargetAtTime(k * 0.06, t, 0.08);
      humO.frequency.setTargetAtTime(48 + speed * 5, t, 0.1);
    }
    function setMuted(m) { A.muted = m; save.muted = m; persist(); if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, now(), 0.05); }
    function setMusic(m) { A.music = m; save.music = m; persist(); if (musicBus) musicBus.gain.setTargetAtTime(m ? 0.32 : 0, now(), 0.2); }
    A.init = init; A.play = (name, a) => { if (ctx && !A.muted && S[name]) S[name](a); }; A.roll = roll; A.tick = musicTick; A.setKey = setKey; A.setMuted = setMuted; A.setMusic = setMusic;
    return A;
  })();

  // ---------- tampilan teks ----------
  let toastT = 0;
  function toast(msg, secs) { const el = $("toast"); el.textContent = msg; el.classList.add("on"); toastT = secs || 2.2; }
  let bigT = 0;
  function big(msg, secs) { const el = $("big"); el.textContent = msg; el.classList.add("on"); bigT = secs || 1.2; }
  function setHint(msg) { const el = $("hint"); if (!msg) { el.style.opacity = 0; return; } el.textContent = msg; el.style.opacity = 1; }
  const floats = [];
  function floatText(txt, x, y, z, color) {
    const el = document.createElement("div");
    el.className = "float"; el.textContent = txt; if (color) el.style.color = color;
    $("floats").appendChild(el);
    floats.push({ el, x, y, z, t: 0 });
  }
  const proj = new THREE.Vector3();
  function updateFloats(dt) {
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt;
      proj.set(f.x, f.y + f.t * 1.2, f.z).project(camera);
      const sx = (proj.x * 0.5 + 0.5) * vw, sy = (-proj.y * 0.5 + 0.5) * vh;
      f.el.style.transform = "translate(" + sx.toFixed(1) + "px," + sy.toFixed(1) + "px) translate(-50%,-50%)";
      f.el.style.opacity = String(Math.max(0, 1 - f.t / 0.9));
      if (f.t > 0.9 || proj.z > 1) { if (f.el.remove) f.el.remove(); else if (f.el.parentNode) f.el.parentNode.removeChild(f.el); floats.splice(i, 1); }
    }
  }

  // ---------- masukan ----------
  const keys = new Set();
  const joy = { on: false, id: -1, x0: 0, y0: 0, x: 0, y: 0 };
  let jumpHeld = false, jumpQueued = 0;
  const KEYMAP = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
  window.addEventListener("keydown", (e) => {
    const c = e.code;
    if (KEYMAP[c] || c === "Space") { if (e.preventDefault) e.preventDefault(); }
    if (e.repeat) return;
    audio.init();
    if (c === "Space") { jumpHeld = true; jumpQueued = 0.15; }
    if (KEYMAP[c]) keys.add(c);
    if (c === "Escape" || c === "KeyP") { if (state.mode === "play") togglePause(); else if (state.mode === "result") toMenu(); }
    if (c === "KeyM") toggleSound();
    if (c === "KeyG") { cycleQuality(); toast($("quality").textContent); }
    if (c === "KeyR" && state.mode === "play") restartLevel();
    if ((c === "Enter" || c === "Space") && state.mode === "menu" && !menuTyping) startLevel(state.sel);
    if (c === "Enter" && state.mode === "result") { if (LVI + 1 < C.LEVELS.length) startLevel(LVI + 1); else startLevel(LVI); }
  });
  window.addEventListener("keyup", (e) => { if (e.code === "Space") jumpHeld = false; keys.delete(e.code); });
  window.addEventListener("blur", () => { keys.clear(); joy.on = false; jumpHeld = false; $("joy").classList.remove("on"); });
  const menuTyping = false;
  const pad = $("pad");
  pad.addEventListener("pointerdown", (e) => {
    audio.init();
    if (state.mode !== "play" || joy.on) return;
    joy.on = true; joy.id = e.pointerId; joy.x0 = joy.x = e.clientX; joy.y0 = joy.y = e.clientY;
    if (pad.setPointerCapture) try { pad.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
    const j = $("joy"); j.style.left = e.clientX + "px"; j.style.top = e.clientY + "px"; j.classList.add("on");
    if (e.preventDefault) e.preventDefault();
  });
  pad.addEventListener("pointermove", (e) => { if (!joy.on || e.pointerId !== joy.id) return; joy.x = e.clientX; joy.y = e.clientY; });
  function joyEnd(e) { if (!joy.on || (e && e.pointerId !== joy.id && e.pointerId != null)) return; joy.on = false; $("joy").classList.remove("on"); }
  pad.addEventListener("pointerup", joyEnd); pad.addEventListener("pointercancel", joyEnd);
  const jb = $("jumpBtn");
  jb.addEventListener("pointerdown", (e) => { audio.init(); jumpHeld = true; jumpQueued = 0.15; jb.classList.add("down"); if (e.preventDefault) e.preventDefault(); });
  const jbUp = () => { jumpHeld = false; jb.classList.remove("down"); };
  jb.addEventListener("pointerup", jbUp); jb.addEventListener("pointercancel", jbUp); jb.addEventListener("pointerleave", jbUp);
  function readInput() {
    let ix = 0, iy = 0;
    for (const k of keys) { ix += KEYMAP[k][0]; iy += KEYMAP[k][1]; }
    if (joy.on) {
      const dx = joy.x - joy.x0, dy = joy.y - joy.y0, R = 56;
      const l = Math.hypot(dx, dy);
      const k = l > R ? R / l : 1;
      const kx = dx * k, ky = dy * k;
      $("knob").style.transform = "translate(" + kx.toFixed(1) + "px," + ky.toFixed(1) + "px)";
      if (l > 6) { ix += kx / R; iy -= ky / R; }
    }
    const l = Math.hypot(ix, iy);
    if (l > 1) { ix /= l; iy /= l; }
    // ubah ke arah dunia menurut kamera
    const f = C.fwd(cam.yaw), r = [-f[2], 0, f[0]];
    return { x: r[0] * ix + f[0] * iy, z: r[2] * ix + f[2] * iy, jump: jumpHeld || jumpQueued > 0, mag: Math.min(1, l) };
  }

  // ---------- kamera ----------
  const cam = { yaw: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), intro: 0, shake: 0 };
  const camLook = new THREE.Vector3();
  function angDiff(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
  function placeCamera(dt, snap) {
    const b = W.ball.p;
    const ph = C.pathHeading(W);
    let target = ph.h + angDiff(ph.h, ph.h2) * 0.35;
    // ikut arah gerak bila melaju kencang searah lintasan
    const vx = W.ball.v[0], vz = W.ball.v[2], sp = Math.hypot(vx, vz);
    if (sp > 3) {
      const vh = Math.atan2(vx, vz);
      const d = angDiff(target, vh);
      if (Math.abs(d) < 1.2) target += d * clamp((sp - 3) / 10, 0, 0.5);
    }
    if (snap) cam.yaw = target; else cam.yaw += angDiff(cam.yaw, target) * (1 - Math.exp(-dt * 2.4));
    const portrait = vw / vh < 0.8;
    const dist = portrait ? 8.6 : 7.4, height = portrait ? 4.1 : 3.5;
    const f = C.fwd(cam.yaw);
    const falling = b[1] < vis.minY - 2;
    const bx = b[0], bz = b[2];
    const by = falling ? Math.max(b[1], cam.look.y - 0.5) : b[1];
    const want = tmpV.set(bx - f[0] * dist, by + height, bz - f[2] * dist);
    const lookW = camLook.set(bx + f[0] * 2.4, by + 0.55, bz + f[2] * 2.4);
    if (cam.intro > 0) {
      const k = C.smooth(cam.intro / 1.4);
      want.y += k * 9; want.x -= f[0] * k * 10; want.z -= f[2] * k * 10;
    }
    if (snap) { cam.pos.copy(want); cam.look.copy(lookW); }
    else {
      const kp = 1 - Math.exp(-dt * (falling ? 1.5 : 7)), kl = 1 - Math.exp(-dt * 10);
      cam.pos.lerp(want, kp);
      cam.look.lerp(lookW, kl);
    }
    camera.position.copy(cam.pos);
    if (cam.shake > 0) { cam.shake -= dt; camera.position.x += (Math.random() - 0.5) * cam.shake * 0.5; camera.position.y += (Math.random() - 0.5) * cam.shake * 0.5; }
    camera.lookAt(cam.look);
  }

  // ---------- keadaan permainan ----------
  const state = { mode: "menu", paused: false, sel: Math.min(save.last || 0, save.unlocked - 1), demo: true };
  let LVI = 0, acc = 0, ghostData = null, finishT = 0, resultShown = false;
  function loadLevel(i, demo) {
    LVI = i;
    LV = C.buildLevel(i);
    buildLevelVisual(LV);
    W = C.newWorld(LV);
    ghostData = !demo && save.ghost ? loadGhost(i) : null;
    ghost.visible = !!ghostData;
    acc = 0;
    cam.yaw = LV.spawn.h;
    placeCamera(0, true);
    resultShown = false; finishT = 0;
    audio.setKey(LV.theme);
    $("lvName").textContent = (i + 1) + " · " + LV.name;
    $("par").textContent = "Target waktu " + LV.par + " dtk";
    updateHud();
    if (ball) ball.position.set(W.ball.p[0], W.ball.p[1], W.ball.p[2]);
  }
  function resetLevel() {
    W = C.newWorld(LV);
    ghostData = save.ghost ? loadGhost(LVI) : null;
    ghost.visible = !!ghostData;
    acc = 0; resultShown = false; finishT = 0;
    for (const cp of vis.cps) if (cp) { cp.on = false; for (const l of cp.posts) { l.material.emissive.set(0x556070); l.material.emissiveIntensity = 0.4; } }
    if (vis.gems) vis.gems.pop.fill(0);
    cam.yaw = LV.spawn.h; placeCamera(0, true);
    updateHud();
  }
  function startLevel(i) {
    audio.init();
    i = clamp(i | 0, 0, C.LEVELS.length - 1);
    if (i >= save.unlocked) return;
    state.sel = i; save.last = i; persist();
    if (LV && LVI === i && vis) resetLevel(); else loadLevel(i, false);
    state.mode = "play"; state.paused = false; state.demo = false;
    showOverlay(null);
    $("hud").classList.add("on");
    cam.intro = 1.4;
    big(LV.name, 1.3);
    setHint(TOUCH ? "Geser di mana saja untuk menggelinding · tombol bulat untuk lompat" : "WASD / panah untuk menggelinding · Spasi lompat · R ulang");
    hintT = 6;
  }
  let hintT = 0;
  function restartLevel() { if (state.mode === "play" || state.mode === "result") startLevel(LVI); }
  function toMenu() {
    state.mode = "menu"; state.paused = false; state.demo = true;
    $("hud").classList.remove("on");
    loadLevel(state.sel, true);
    renderMenu();
    showOverlay("menu");
  }
  function togglePause() {
    if (state.mode !== "play") return;
    state.paused = !state.paused;
    showOverlay(state.paused ? "pause" : null);
    if (state.paused) { $("pauseInfo").textContent = (LVI + 1) + " · " + LV.name + " · " + fmtT(W.run) + " dtk · permata " + W.got.size + "/" + LV.gems.length; keys.clear(); joy.on = false; }
  }
  function showOverlay(id) { for (const o of ["menu", "pause", "result"]) $(o).classList.toggle("on", o === id); }
  function toggleSound() { audio.init(); audio.setMuted(!audio.muted); $("btnSound").textContent = audio.muted ? "🔇" : "🔊"; }

  function finishLevel() {
    const res = { time: W.run, gems: W.got.size, falls: W.falls };
    const stars = C.stars(LV, res);
    const key = String(LVI);
    const prev = save.best[key];
    let note = "";
    const rec = !prev || res.time < prev.t;
    if (!prev) save.best[key] = { t: res.time, gems: res.gems, stars };
    else { save.best[key] = { t: Math.min(prev.t, res.time), gems: Math.max(prev.gems, res.gems), stars: Math.max(prev.stars, stars) }; }
    if (rec) { if (prev) note = "Rekor baru! " + fmtT(prev.t) + " → " + fmtT(res.time) + " dtk"; saveGhost(LVI, W.ghost); }
    const before = save.unlocked;
    save.unlocked = Math.max(save.unlocked, Math.min(C.LEVELS.length, LVI + 2));
    const ts = totalStars();
    const newSkin = SKINS.findIndex((s) => s.need > ts - (stars - (prev ? prev.stars : 0)) && s.need <= ts);
    if (newSkin > 0) note = (note ? note + " · " : "") + "Kelereng baru: " + SKINS[newSkin].name;
    persist();
    $("resTitle").textContent = stars === 3 ? "Sempurna!" : "Selesai!";
    $("resTime").textContent = fmtT(res.time);
    $("resGems").textContent = res.gems + "/" + LV.gems.length;
    $("resFalls").textContent = String(res.falls);
    $("resNote").textContent = note || (before < save.unlocked && LVI + 1 < C.LEVELS.length ? "Level " + (LVI + 2) + " terbuka" : "");
    const g = [];
    g.push("★ Selesai");
    g.push((res.gems >= LV.gems.length ? "★" : "☆") + " Semua permata (" + res.gems + "/" + LV.gems.length + ")");
    g.push((res.time <= LV.par ? "★" : "☆") + " Di bawah " + LV.par + " dtk");
    $("resGoals").textContent = g.join("  ·  ");
    const st = $("resStars");
    st.innerHTML = "";
    for (let i = 0; i < 3; i++) { const s = document.createElement("span"); s.textContent = "★"; s.className = i < stars ? "" : "off"; st.appendChild(s); }
    for (let i = 0; i < stars; i++) setTimeout(() => audio.play("star", i), 450 + i * 260);
    $("next").style.display = LVI + 1 < C.LEVELS.length ? "" : "none";
    state.mode = "result";
    $("hud").classList.remove("on");
    showOverlay("result");
    resultShown = true;
  }

  // ---------- menu ----------
  function renderMenu() {
    const grid = $("lvGrid");
    grid.innerHTML = "";
    for (let i = 0; i < C.LEVELS.length; i++) {
      const L = C.LEVELS[i], b = save.best[String(i)], lock = i >= save.unlocked;
      const el = document.createElement("button");
      el.className = "lv w" + L.theme + (lock ? " lock" : "") + (i === state.sel ? " sel" : "");
      const s = b ? b.stars : 0;
      el.innerHTML = "";
      const n = document.createElement("b"); n.textContent = lock ? "🔒" : String(i + 1);
      const nm = document.createElement("span"); nm.textContent = L.name;
      const stx = document.createElement("span"); stx.className = "st"; stx.textContent = "★".repeat(s) + "☆".repeat(3 - s);
      const tm = document.createElement("span"); tm.className = "tm"; tm.textContent = b ? fmtT(b.t) + " dtk" : "";
      el.appendChild(n); el.appendChild(nm); el.appendChild(stx); el.appendChild(tm);
      el.addEventListener("click", () => {
        audio.init();
        if (lock) { toast("Selesaikan level " + i + " dulu"); return; }
        if (state.sel === i) { startLevel(i); return; }
        state.sel = i; audio.play("click"); loadLevel(i, true); renderMenu();
      });
      grid.appendChild(el);
    }
    const ts = totalStars();
    $("play").textContent = "Main level " + (state.sel + 1);
    const sk = $("skins");
    sk.innerHTML = "";
    SKINS.forEach((s, i) => {
      const el = document.createElement("button");
      const lock = ts < s.need;
      el.className = "skin" + (i === save.skin ? " sel" : "") + (lock ? " lock" : "");
      el.style.background = skinCss(i);
      el.title = s.name;
      el.addEventListener("click", () => {
        audio.init();
        if (lock) { $("skinName").textContent = s.name + ": kumpulkan " + s.need + " bintang (sekarang " + ts + ")"; return; }
        save.skin = i; persist(); audio.play("click");
        if (ball) { ball.material.map = skinTex(i); ball.material.metalness = s.kind === "gold" ? 0.75 : 0; ball.material.emissive = new THREE.Color(s.kind === "lava" ? 0xff5a1a : 0x000000); ball.material.emissiveMap = s.kind === "lava" ? ball.material.map : null; ball.material.emissiveIntensity = s.kind === "lava" ? 0.55 : 1; ball.material.needsUpdate = true; }
        renderMenu();
        $("skinName").textContent = "Kelereng " + s.name;
      });
      sk.appendChild(el);
    });
    $("skinName").textContent = "Kelereng " + SKINS[save.skin].name + " · " + ts + "/" + (C.LEVELS.length * 3) + " bintang";
    updateQualityLabel();
    $("music").textContent = "Musik: " + (audio.music ? "Nyala" : "Mati");
    $("ghostBtn").textContent = "Bayangan rekor: " + (save.ghost ? "Nyala" : "Mati");
  }
  function updateQualityLabel() {
    const t = "Grafis: " + (qPref === "auto" ? "Otomatis (" + Q().name + ")" : Q().name);
    $("quality").textContent = t; $("qualityP").textContent = t;
  }
  function applyQuality(l, msg) {
    qLevel = clamp(l, 0, 2);
    applyShadow();
    resize();
    applyTone();
    if (!usePost()) post.dispose();
    updateQualityLabel();
    if (msg) toast(msg);
    if (LV) {
      // bangun ulang hiasan sesuai tingkat grafis (awan, pulau)
      const keep = { p: W.ball.p.slice(), v: W.ball.v.slice() };
      buildLevelVisual(LV);
      W.ball.p = keep.p; W.ball.v = keep.v;
      ghost.visible = !!ghostData;
    }
  }
  function cycleQuality() {
    const order = ["auto", 0, 1, 2];
    qPref = order[(order.indexOf(qPref) + 1) % order.length];
    save.q = qPref; persist();
    applyQuality(qPref === "auto" ? (TOUCH ? 1 : 2) : qPref);
  }
  let perfAcc = 0, perfN = 0;
  function autoQuality(dt) {
    if (qPref !== "auto" || qLevel === 0 || state.mode !== "play" || state.paused) { perfAcc = 0; perfN = 0; return; }
    perfAcc += dt; perfN++;
    if (perfAcc > 3) {
      const avg = perfAcc / perfN;
      perfAcc = 0; perfN = 0;
      if (avg > 0.034) applyQuality(qLevel - 1, "Grafis diturunkan ke " + QUAL[qLevel - 1].name + " supaya lancar");
    }
  }

  function on(id, fn) { $(id).addEventListener("click", (e) => { audio.init(); fn(e); }); }
  on("play", () => startLevel(state.sel));
  on("quality", cycleQuality);
  on("qualityP", cycleQuality);
  on("music", () => { audio.setMusic(!audio.music); renderMenu(); });
  on("ghostBtn", () => { save.ghost = !save.ghost; persist(); renderMenu(); });
  on("btnPause", togglePause);
  on("btnSound", toggleSound);
  on("resume", togglePause);
  on("restart", () => { state.paused = false; restartLevel(); });
  on("toMenu", toMenu);
  on("next", () => startLevel(Math.min(C.LEVELS.length - 1, LVI + 1)));
  on("again", () => startLevel(LVI));
  on("resMenu", toMenu);
  document.addEventListener("visibilitychange", () => { if (document.hidden && state.mode === "play" && !state.paused) togglePause(); });

  // ---------- peristiwa fisika -> efek ----------
  const gemCol = new THREE.Color(0x8ff7ff), goldCol = new THREE.Color(0xffd56e), dustCol = new THREE.Color(0xfff2dd), boostCol = new THREE.Color(0xffb84a), padCol = new THREE.Color(0x7ff7c8);
  let lastLandT = 0;
  function handleEvents() {
    const b = W.ball;
    for (const e of W.events) {
      if (state.demo && e.type !== "gem" && e.type !== "goal") continue;
      switch (e.type) {
        case "jump": audio.play("jump"); burst(b.p[0], b.p[1] - 0.4, b.p[2], 6, dustCol, 1.5, 0.25, 0.4, 2); break;
        case "hit":
          if (e.role === "rail" || e.role === "post" || e.role === "sweeper" || e.role === "piston") audio.play("wall", e.s);
          else if (W.t - lastLandT > 0.15) { lastLandT = W.t; audio.play("land", e.s); if (e.s > 6) { burst(b.p[0], b.p[1] - 0.45, b.p[2], 10, dustCol, 2.2, 0.3, 0.5, 3); cam.shake = Math.min(0.5, e.s * 0.03); } }
          break;
        case "gem": {
          const g = LV.gems[e.id];
          if (!state.demo) { audio.play("gem", e.n - 1); floatText("◆ " + e.n + "/" + LV.gems.length, g.x, g.y + 0.5, g.z, "#8ff7ff"); }
          burst(g.x, g.y, g.z, 18, gemCol, 4, 0.35, 0.6, 4);
          if (vis.gems) vis.gems.pop[e.id] = 1;
          break;
        }
        case "boost": audio.play("boost"); burst(b.p[0], b.p[1], b.p[2], 12, boostCol, 3, 0.35, 0.5, 0); break;
        case "pad": { audio.play("pad"); const pd = vis.pads.find((q) => q.c.id === e.id); if (pd) pd.u.uHit.value = 1; burst(b.p[0], b.p[1] - 0.4, b.p[2], 16, padCol, 3.5, 0.35, 0.6, 2); break; }
        case "bump": { audio.play("bump"); const bm = vis.bumpers.find((q) => q.c.id === e.id); if (bm) bm.t = 0; break; }
        case "crack": audio.play("crack"); break;
        case "push": audio.play("push"); cam.shake = 0.25; break;
        case "cp": {
          audio.play("cp");
          const cp = vis.cps[e.id];
          if (cp && !cp.on) { cp.on = true; for (const l of cp.posts) { l.material.emissive.set(0x7ff7c8); l.material.emissiveIntensity = 2.2; burst(l.position.x, l.position.y, l.position.z, 10, padCol, 2, 0.3, 0.6, 1); } }
          toast("Titik simpan");
          break;
        }
        case "fall": audio.play("fall"); if (!state.demo) toast("Jatuh! Kembali ke titik simpan", 1.4); cam.yaw = e.h; placeCamera(0, true); cam.intro = 0.5; break;
        case "goal":
          if (state.demo) { W = C.newWorld(LV); break; }
          audio.play("goal");
          finishT = 1.5;
          $("flash").style.opacity = 0.9; setTimeout(() => { $("flash").style.opacity = 0; }, 160);
          for (let i = 0; i < 4; i++) burst(LV.goal.x, LV.goal.y + 2, LV.goal.z, 30, new THREE.Color().setHSL(Math.random(), 0.8, 0.65), 7, 0.4, 1.4, 6);
          big(C.stars(LV, { time: W.run, gems: W.got.size }) === 3 ? "Sempurna!" : "Sampai!", 1.4);
          break;
      }
    }
    W.events.length = 0;
  }

  // ---------- HUD ----------
  function updateHud() {
    if (!W) return;
    $("time").textContent = fmtT(W.run);
    $("time").classList.toggle("over", W.run > LV.par);
    $("gems").textContent = "◆ " + W.got.size + "/" + LV.gems.length;
  }

  // ---------- pembaruan tampilan per bingkai ----------
  const upV = new THREE.Vector3(0, 1, 0), axis = new THREE.Vector3(), dq = new THREE.Quaternion();
  let clock = 0;
  function updateVisual(dt) {
    clock += dt;
    const b = W.ball;
    // kelereng: posisi dan putaran menggelinding
    ball.position.set(b.p[0], b.p[1], b.p[2]);
    const rvx = b.v[0] - (b.gT < 0.1 ? b.gV[0] : 0), rvz = b.v[2] - (b.gT < 0.1 ? b.gV[2] : 0);
    const sp = Math.hypot(rvx, rvz);
    if (sp > 0.01) {
      axis.set(rvz, 0, -rvx).normalize();
      dq.setFromAxisAngle(axis, sp * dt / K.R);
      ballQ.premultiply(dq);
      ball.quaternion.copy(ballQ);
    }
    // bayangan bulat di bawah kelereng (cari lantai terdekat di bawah)
    let gy = -1e9;
    if (b.gT < 0.06) gy = b.p[1] - K.R;
    else {
      for (const c of LV.cols) {
        if (c.role !== "floor" && c.role !== "ice" && c.role !== "mover" && c.role !== "crumble") continue;
        if (c.cur.gone) continue;
        const C0 = c.cur.c, R = c.cur.R;
        const dx = b.p[0] - C0[0], dz = b.p[2] - C0[2];
        const lx = dx * R[0] + dz * R[2], lz = dx * R[6] + dz * R[8];
        if (Math.abs(lx) < c.hx && Math.abs(lz) < c.hz) { const top = C0[1] + c.hy * R[4] + (lz * R[7]); if (top < b.p[1] && top > gy) gy = top; }
      }
    }
    if (gy > -1e8) {
      const h = b.p[1] - K.R - gy;
      ballShadow.visible = true;
      ballShadow.position.set(b.p[0], gy + 0.03, b.p[2]);
      const s = 1 + h * 0.15; ballShadow.scale.set(s, s, 1);
      ballShadow.material.opacity = clamp(0.4 - h * 0.05, 0.06, 0.4) * (Q().shadow ? 0.55 : 1);
    } else ballShadow.visible = false;
    // jejak saat kencang
    const full = Math.hypot(b.v[0], b.v[1], b.v[2]);
    if (full > 12 && Math.random() < 0.7) emit(b.p[0] + (Math.random() - 0.5) * 0.4, b.p[1] + (Math.random() - 0.5) * 0.4, b.p[2] + (Math.random() - 0.5) * 0.4, 0, 0.2, 0, full > 16 ? boostCol : dustCol, 0.22, 0.35, 0);
    // benda bergerak
    for (const d of vis.dyn) { colMatrix(d.c.cur.R, d.c.cur.c, d.g.matrix); d.g.matrixWorldNeedsUpdate = true; }
    for (const [id, cr] of vis.crumbs) {
      const st = W.crumb.get(id), c = cr.c;
      cr.g.visible = !c.cur.gone;
      const mm = cr.g.matrix;
      if (st && st.fallAt != null) {
        const until = st.fallAt - W.t;
        colMatrix(c.cur.R, c.cur.c, mm);
        if (until > 0) { const a = (1 - until / (c.delay || 0.55)) * 0.05; mm.multiply(tmpM.makeTranslation((Math.random() - 0.5) * a, 0, (Math.random() - 0.5) * a)); }
        else mm.multiply(tmpM.makeRotationX((W.t - st.fallAt) * 0.6));
      } else mm.copy(cr.base);
      cr.g.matrixWorldNeedsUpdate = true;
    }
    for (const bm of vis.bumpers) {
      bm.t += dt;
      const k = Math.max(0, 1 - bm.t / 0.3);
      bm.capm.scale.set(1 + k * 0.25, 0.95 - k * 0.25, 1 + k * 0.25);
      bm.capm.material.emissiveIntensity = k * 1.5;
    }
    for (const p of vis.pads) { p.u.uTime.value = clock; p.u.uHit.value = Math.max(0, p.u.uHit.value - dt * 2.5); }
    for (const p of vis.boosts) p.u.uTime.value = clock;
    if (vis.goal) { vis.goal.u.uTime.value = clock; vis.goal.beamU.uTime.value = clock; vis.goal.ring.rotation.z = clock * 0.5; }
    for (const l of vis.lanterns) { const y = l.y0 + Math.sin(clock * 0.8 + l.ph) * 0.4; l.body.position.y = y; l.h.position.y = y; }
    // permata berputar
    if (vis.gems) {
      const gm = vis.gems;
      for (let i = 0; i < LV.gems.length; i++) {
        const g = LV.gems[i];
        const got = W.got.has(g.id);
        if (got) gm.pop[i] = Math.max(0, gm.pop[i] - dt * 3.5);
        const s = got ? gm.pop[i] * 1.8 : 1;
        tmpQ.setFromAxisAngle(upV, clock * 2 + i);
        tmpM.compose(tmpV.set(g.x, g.y + Math.sin(clock * 2.4 + i) * 0.12 + (got ? (1 - gm.pop[i]) * 1.2 : 0), g.z), tmpQ, tmpS.set(s, s, s));
        gm.im.setMatrixAt(i, tmpM);
        gm.halos[i].visible = !got;
      }
      gm.im.instanceMatrix.needsUpdate = true;
    }
    // bayangan rekor
    if (ghostData && ghost.visible) {
      const t = W.run / 0.1, i = Math.floor(t), f = t - i, n = ghostData.length / 3;
      if (!W.started) ghost.position.set(ghostData[0], ghostData[1], ghostData[2]);
      else if (i + 1 < n) ghost.position.set(ghostData[i * 3] + (ghostData[i * 3 + 3] - ghostData[i * 3]) * f, ghostData[i * 3 + 1] + (ghostData[i * 3 + 4] - ghostData[i * 3 + 1]) * f, ghostData[i * 3 + 2] + (ghostData[i * 3 + 5] - ghostData[i * 3 + 2]) * f);
      else ghost.position.set(ghostData[(n - 1) * 3], ghostData[(n - 1) * 3 + 1], ghostData[(n - 1) * 3 + 2]);
    }
    // langit, awan, matahari dan bayangan mengikuti kelereng
    skyU.uTime.value = clock;
    sky.position.copy(camera.position);
    if (vis.sea) { vis.sea.u.uTime.value = clock; vis.sea.u.uSun.value.copy(skyU.uSun.value); }
    const sd = skyU.uSun.value;
    sun.position.set(b.p[0] + sd.x * 60, b.p[1] + sd.y * 60, b.p[2] + sd.z * 60);
    sun.target.position.set(b.p[0], b.p[1], b.p[2]);
    updateParts(dt);
    updateFloats(dt);
  }

  // ---------- putaran utama ----------
  let last = -1;
  function frame(nowMs) {
    if (last < 0) last = nowMs;
    let dt = (nowMs - last) / 1000;
    last = nowMs;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.1);
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $("toast").classList.remove("on"); }
    if (bigT > 0) { bigT -= dt; if (bigT <= 0) $("big").classList.remove("on"); }
    if (hintT > 0) { hintT -= dt; if (hintT <= 0 || (W && W.run > 4)) { setHint(""); hintT = 0; } }
    if (cam.intro > 0) cam.intro = Math.max(0, cam.intro - dt);
    if (jumpQueued > 0) jumpQueued -= dt;
    const running = state.mode === "menu" || (state.mode === "play" && !state.paused) || state.mode === "result";
    if (running && W) {
      acc += dt;
      let n = 0;
      let inp;
      if (state.mode === "play" && !W.finished) {
        inp = cam.intro > 0.4 ? { x: 0, z: 0, jump: false } : readInput();
      }
      while (acc >= K.STEP && n < 12) {
        let i2 = inp;
        if (state.mode !== "play" || W.finished) i2 = state.mode === "menu" ? C.botInput(W) : { x: 0, z: 0, jump: false };
        if (state.mode === "play" && W.finished) { // pelan-pelan berhenti di gerbang
          const G = LV.goal; i2 = { x: (G.x - W.ball.p[0]) * 0.3, z: (G.z - W.ball.p[2]) * 0.3, jump: false };
        }
        C.step(W, i2, K.STEP);
        if (i2 && i2.jump) jumpQueued = 0;
        acc -= K.STEP; n++;
      }
      if (n >= 12) acc = 0;
      handleEvents();
      if (state.mode === "play") {
        updateHud();
        if (finishT > 0) { finishT -= dt; if (finishT <= 0 && !resultShown) finishLevel(); }
        const gr = W.ball.gT < 0.06;
        audio.roll(Math.hypot(W.ball.v[0] - W.ball.gV[0], W.ball.v[2] - W.ball.gV[2]), gr, W.ball.gRole);
      } else audio.roll(0, false, null);
    }
    if (W) {
      placeCamera(dt, false);
      updateVisual(dt);
    }
    audio.tick();
    autoQuality(dt);
    if (usePost()) post.render(scene, camera, drawSize.x, drawSize.y);
    else { renderer.setRenderTarget(null); renderer.render(scene, camera); }
  }
  function loop(t) { frame(t); requestAnimationFrame(loop); }

  // ---------- mulai ----------
  resize();
  applyShadow();
  loadLevel(state.sel, true);
  renderMenu();
  showOverlay("menu");
  $("btnSound").textContent = audio.muted ? "🔇" : "🔊";
  if (TEST) TEST.hooks = { frame, state, get W() { return W; }, get LV() { return LV; }, get vis() { return vis; }, joy, keys, audio, startLevel, toMenu, togglePause, restartLevel, cycleQuality, applyQuality, enterSafe, get safe() { return safeMode; }, get quality() { return qLevel; }, save: () => save, scene, camera, cam };
  else requestAnimationFrame(loop);
})();
