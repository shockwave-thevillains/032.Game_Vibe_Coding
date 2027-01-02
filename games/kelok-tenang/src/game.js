// Kelok Tenang — dunia 3D, mobil, langit, radio, dan antarmuka (grafis tahap 1).
// Bergantung pada window.THREE (three.js r188, disisipkan oleh build.mjs) dan window.KelokCore.
(function () {
  "use strict";
  const THREE = window.THREE;
  const K = window.KelokCore;
  const TEST = window.__KELOK_TEST__ || null;
  const $ = (id) => document.getElementById(id);
  const clamp = K.clamp, lerp = K.lerp, smoothstep = K.smoothstep;

  const isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0;

  // ---------- simpanan ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem("kelok-tenang-" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("kelok-tenang-" + k, JSON.stringify(v)); } catch (e) { /* abaikan */ } }
  };

  const PAINTS = [
    { name: "Krem Vanila", hex: "#efe0c2" },
    { name: "Biru Laut", hex: "#3d7cc0" },
    { name: "Merah Ceri", hex: "#c8323d" },
    { name: "Hijau Pandan", hex: "#4f9a62" },
    { name: "Kuning Mentega", hex: "#f2c447" },
    { name: "Ungu Lilac", hex: "#9b85d8" },
    { name: "Jingga Senja", hex: "#ef8646" }
  ];
  const CAM_NAMES = ["Belakang", "Dekat", "Sinematik"];

  // ---------- kualitas ----------
  // 0 Hemat, 1 Sedang, 2 Tinggi. "auto" mulai dari Sedang di HP, Tinggi di komputer, lalu turun sendiri bila tersendat.
  const QUALITY = [
    { name: "Hemat", post: false, dpr: 1, shadow: 0, grass: 0.35, near: 170, far: 380, env: false },
    { name: "Sedang", post: true, dpr: 1.35, shadow: 1024, grass: 0.65, near: 220, far: 470, env: true },
    { name: "Tinggi", post: true, dpr: 2, shadow: 2048, grass: 1, near: 290, far: 560, env: true }
  ];
  let qualityPref = store.get("quality", "auto");
  if (!(qualityPref === "auto" || qualityPref === 0 || qualityPref === 1 || qualityPref === 2)) qualityPref = "auto";
  let qLevel = qualityPref === "auto" ? (isTouch ? 1 : 2) : qualityPref;
  if (TEST && TEST.quality != null) qLevel = TEST.quality;
  let Q = QUALITY[qLevel];
  let safeShaders = false; // true bila ada shader yang gagal dikompilasi → pakai material polos

  const state = {
    started: false,
    paused: false,
    paint: clamp(store.get("paint", 1) | 0, 0, PAINTS.length - 1),
    camMode: clamp(store.get("cam", 0) | 0, 0, 2),
    hud: true,
    t: 0.035,
    dayLength: 600,
    biome: -1,
    time: 0
  };

  // ---------- renderer & adegan ----------
  const canvas = $("scene");
  let renderer;
  try {
    renderer = TEST ? TEST.renderer(canvas) : new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch (err) {
    const m = $("menu");
    if (m) m.querySelector(".tag").textContent = "Browser ini tidak bisa menjalankan grafis 3D (WebGL2). Coba Chrome, Edge, Firefox, atau Safari versi terbaru, dan pastikan akselerasi perangkat keras menyala.";
    const b = $("start"); if (b) b.disabled = true;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // r188: PCFSoft sudah dilebur ke PCF
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffe0ae, 60, Q.far * 0.92);
  const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.25, 1800);

  const seed = (TEST && TEST.seed) || ((Math.random() * 1e9) | 0);
  const road = new K.Road(seed);
  const car = K.newCar();
  road.ensure(car.s + 1600);

  // ---------- util warna & geometri ----------
  const tmpColor = new THREE.Color();
  function colorArr(hex) { tmpColor.set(hex); return [tmpColor.r, tmpColor.g, tmpColor.b]; }
  const lin = (c) => Math.pow(c, 2.2);

  // gabungkan beberapa geometri berwarna → satu geometri tanpa indeks (untuk material flatShading)
  function mergeColored(parts) {
    const pos = [], nor = [], col = [];
    for (const part of parts) {
      let g = part.geo;
      g = g.index ? g.toNonIndexed() : g.clone();
      if (part.m) g.applyMatrix4(part.m);
      g.computeVertexNormals();
      const p = g.attributes.position.array, n = g.attributes.normal.array;
      const c = colorArr(part.color);
      for (let i = 0; i < p.length; i += 3) {
        pos.push(p[i], p[i + 1], p[i + 2]);
        nor.push(n[i], n[i + 1], n[i + 2]);
        col.push(c[0], c[1], c[2]);
      }
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    return geo;
  }
  // geser titik sedikit secara acak (titik yang sama bergeser sama supaya tidak robek)
  function jitterGeo(g, amount, sd) {
    const r = K.mulberry32(sd);
    const p = g.attributes.position;
    const seen = new Map();
    for (let i = 0; i < p.count; i++) {
      const key = p.getX(i).toFixed(3) + "," + p.getY(i).toFixed(3) + "," + p.getZ(i).toFixed(3);
      let d = seen.get(key);
      if (!d) { d = [(r() - 0.5) * amount, (r() - 0.5) * amount, (r() - 0.5) * amount]; seen.set(key, d); }
      p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]);
    }
    g.computeVertexNormals();
    return g;
  }
  // geometri halus (normal tidak dipecah), warna per titik boleh dari fungsi
  function mergeSmooth(parts) {
    const pos = [], nor = [], col = [], idx = [];
    for (const part of parts) {
      const g = part.geo;
      if (part.jitter) jitterGeo(g, part.jitter, part.seed || 1);
      if (part.m) g.applyMatrix4(part.m);
      g.computeVertexNormals();
      const base = pos.length / 3;
      const p = g.attributes.position.array, n = g.attributes.normal.array;
      const c = part.colors ? null : colorArr(part.color);
      for (let i = 0; i < p.length; i += 3) {
        pos.push(p[i], p[i + 1], p[i + 2]); nor.push(n[i], n[i + 1], n[i + 2]);
        if (c) col.push(c[0], c[1], c[2]); else { const cc = part.colors(p[i], p[i + 1], p[i + 2]); col.push(cc[0], cc[1], cc[2]); }
      }
      if (g.index) for (const i of g.index.array) idx.push(base + i);
      else for (let i = 0; i < p.length / 3; i++) idx.push(base + i);
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return geo;
  }
  const Qt = new THREE.Quaternion(), Eu = new THREE.Euler(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), S1 = new THREE.Vector3();
  function mat(x, y, z, rx, ry, rz, sx, sy, sz) {
    Eu.set(rx || 0, ry || 0, rz || 0);
    Qt.setFromEuler(Eu);
    return new THREE.Matrix4().compose(V1.set(x, y, z), Qt, S1.set(sx || 1, sy == null ? (sx || 1) : sy, sz == null ? (sx || 1) : sz));
  }

  // ---------- shader tambahan (angin, bintik halus) ----------
  const globalU = { uTime: { value: 0 } };
  const NOISE_GLSL = [
    "float ktHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }",
    "float ktNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);",
    "  return mix(mix(ktHash(i), ktHash(i + vec2(1.0, 0.0)), u.x), mix(ktHash(i + vec2(0.0, 1.0)), ktHash(i + vec2(1.0, 1.0)), u.x), u.y); }"
  ].join("\n");
  const hooked = [];
  function hook(material, fn, key) {
    material.onBeforeCompile = fn;
    material.customProgramCacheKey = () => key;
    hooked.push(material);
    return material;
  }
  // bintik halus di medan & aspal supaya permukaan tidak tampak polos
  function detailHook(scaleA, ampA, scaleB, ampB) {
    return (sh) => {
      sh.vertexShader = "varying vec3 vKtW;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\nvKtW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = "varying vec3 vKtW;\n" + NOISE_GLSL + "\n" + sh.fragmentShader.replace("#include <color_fragment>", [
        "#include <color_fragment>",
        "{ float ktDist = length(vKtW - cameraPosition);",
        "  float ktA = ktNoise(vKtW.xz * " + scaleA.toFixed(3) + ") * 0.6 + ktNoise(vKtW.xz * " + (scaleA * 2.7).toFixed(3) + ") * 0.4;",
        "  float ktB = ktNoise(vKtW.xz * " + scaleB.toFixed(3) + ");",
        "  float ktFade = 1.0 - smoothstep(25.0, 90.0, ktDist);",
        "  diffuseColor.rgb *= 1.0 + (ktA - 0.5) * " + ampA.toFixed(3) + " + (ktB - 0.5) * " + ampB.toFixed(3) + " * ktFade; }"
      ].join("\n"));
    };
  }
  // rumput & bunga bergoyang pelan tertiup angin
  function windHook(strength) {
    return (sh) => {
      sh.uniforms.uTime = globalU.uTime;
      sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>", [
        "#include <begin_vertex>",
        "{ vec4 ktP = vec4(0.0, 0.0, 0.0, 1.0);",
        "#ifdef USE_INSTANCING",
        "  ktP = instanceMatrix * ktP;",
        "#endif",
        "  float ktH = max(position.y, 0.0);",
        "  float ktW = sin(uTime * 1.6 + ktP.x * 0.31 + ktP.z * 0.23) * 0.6 + sin(uTime * 2.7 + ktP.x * 0.9) * 0.25;",
        "  transformed.x += ktW * " + strength.toFixed(3) + " * ktH * ktH;",
        "  transformed.z += ktW * " + (strength * 0.5).toFixed(3) + " * ktH * ktH; }"
      ].join("\n"));
    };
  }

  // ---------- material bersama ----------
  const terrainMat = hook(new THREE.MeshLambertMaterial({ vertexColors: true }), detailHook(0.045, 0.16, 0.8, 0.14), "kt-terrain");
  const propFlat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const propSmooth = new THREE.MeshLambertMaterial({ vertexColors: true });
  const roadMat = hook(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), detailHook(0.25, 0.1, 2.2, 0.12), "kt-road");
  const lineMat = new THREE.MeshLambertMaterial({ color: 0xf1eee4, emissive: 0x1a1a16, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const postMat = new THREE.MeshLambertMaterial({ color: 0xf2f2ee });
  const reflectorMat = new THREE.MeshLambertMaterial({ color: 0xff9a3c, emissive: 0xff8a2a, emissiveIntensity: 0.1 });
  const railPostMat = new THREE.MeshLambertMaterial({ color: 0x8d9198 });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x8a6446, flatShading: true });
  const grassMat = hook(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), windHook(0.16), "kt-grass");
  const petalMat = hook(new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), windHook(0.12), "kt-petal");
  const stemMat = hook(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), windHook(0.12), "kt-stem");
  const windowMat = new THREE.MeshLambertMaterial({ color: 0x3a4660, emissive: 0xffc36b, emissiveIntensity: 0 });
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x2b2a30 });

  // ---------- geometri properti ----------
  const G = {};
  const leafCols = (base, tip, y0, y1) => {
    const a = colorArr(base), b = colorArr(tip);
    return (x, y) => { const t = clamp((y - y0) / (y1 - y0), 0, 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  };
  G.roundTree = mergeSmooth([
    { geo: new THREE.CylinderGeometry(0.16, 0.28, 2.2, 7), m: mat(0, 1.1, 0), color: "#6f5137" },
    { geo: new THREE.IcosahedronGeometry(1.5, 1), jitter: 0.35, seed: 3, m: mat(0, 3.0, 0, 0, 0, 0, 1.1, 0.9, 1.1), colors: leafCols("#3f7f3c", "#7dbb55", 1.8, 4.2) },
    { geo: new THREE.IcosahedronGeometry(1.05, 1), jitter: 0.3, seed: 5, m: mat(0.75, 3.5, 0.35), colors: leafCols("#467f3d", "#86c35c", 2.4, 4.5) },
    { geo: new THREE.IcosahedronGeometry(0.95, 1), jitter: 0.3, seed: 7, m: mat(-0.7, 3.3, -0.35), colors: leafCols("#467f3d", "#7ab653", 2.3, 4.3) }
  ]);
  G.bigTree = mergeSmooth([
    { geo: new THREE.CylinderGeometry(0.22, 0.38, 3.2, 7), m: mat(0, 1.6, 0), color: "#5f442e" },
    { geo: new THREE.CylinderGeometry(0.08, 0.14, 1.6, 5), m: mat(0.5, 3.2, 0, 0, 0, -0.7), color: "#5f442e" },
    { geo: new THREE.IcosahedronGeometry(2.3, 1), jitter: 0.5, seed: 11, m: mat(0, 4.6, 0, 0, 0, 0, 1.35, 0.7, 1.2), colors: leafCols("#305f33", "#5e9a48", 3.2, 6.2) },
    { geo: new THREE.IcosahedronGeometry(1.5, 1), jitter: 0.4, seed: 13, m: mat(1.3, 4.5, 0.6, 0, 0, 0, 1.2, 0.75, 1), colors: leafCols("#35663a", "#6aa44e", 3.4, 5.8) }
  ]);
  G.blossomTree = mergeSmooth([
    { geo: new THREE.CylinderGeometry(0.15, 0.25, 2.0, 7), m: mat(0, 1.0, 0), color: "#6f5137" },
    { geo: new THREE.IcosahedronGeometry(1.35, 1), jitter: 0.3, seed: 17, m: mat(0, 2.8, 0, 0, 0, 0, 1.1, 0.85, 1.1), colors: leafCols("#e58fb0", "#fcd3e2", 1.8, 4.0) },
    { geo: new THREE.IcosahedronGeometry(0.9, 1), jitter: 0.25, seed: 19, m: mat(-0.6, 3.3, 0.2), colors: leafCols("#ec9dbc", "#fde0ea", 2.5, 4.2) }
  ]);
  function pineGeo(snowy) {
    const parts = [{ geo: new THREE.CylinderGeometry(0.14, 0.22, 1.4, 7), m: mat(0, 0.7, 0), color: "#5f442e" }];
    const tiers = [[1.5, 2.4, 2.0], [1.15, 2.0, 3.15], [0.8, 1.7, 4.2], [0.45, 1.2, 5.1]];
    tiers.forEach(([r, h, y], i) => {
      const dark = colorArr(i % 2 ? "#2f6b4c" : "#2a6046"), white = colorArr("#f3f6fb");
      parts.push({
        geo: new THREE.ConeGeometry(r, h, 9), jitter: 0.12, seed: 23 + i, m: mat(0, y, 0, 0, i * 0.4, 0),
        colors: (x, yy) => {
          const t = clamp((yy - (y - h / 2)) / h, 0, 1);
          if (snowy && t > 0.6) return white;
          return [dark[0] * (0.8 + 0.4 * t), dark[1] * (0.8 + 0.4 * t), dark[2] * (0.8 + 0.4 * t)];
        }
      });
    });
    return mergeSmooth(parts);
  }
  G.pine = pineGeo(false);
  G.snowPine = pineGeo(true);
  G.bush = mergeSmooth([
    { geo: new THREE.IcosahedronGeometry(0.9, 1), jitter: 0.25, seed: 29, m: mat(0, 0.5, 0, 0, 0, 0, 1.3, 0.75, 1.1), colors: leafCols("#3f7a3a", "#73ad52", 0, 1.1) },
    { geo: new THREE.IcosahedronGeometry(0.6, 1), jitter: 0.2, seed: 31, m: mat(0.7, 0.45, 0.3), colors: leafCols("#467f3d", "#7cb858", 0, 1.0) }
  ]);
  G.rock = mergeColored([{ geo: jitterGeo(new THREE.DodecahedronGeometry(1, 1), 0.35, 37), m: mat(0, 0.3, 0, 0, 0, 0, 1, 0.7, 1), color: "#8e9198" }]);
  G.hay = mergeSmooth([{ geo: new THREE.CylinderGeometry(0.75, 0.75, 1.2, 16), m: mat(0, 0.75, 0, Math.PI / 2, 0, 0), color: "#d8b765" }]);
  G.snowman = mergeSmooth([
    { geo: new THREE.SphereGeometry(0.75, 16, 12), m: mat(0, 0.65, 0), color: "#f7f9fd" },
    { geo: new THREE.SphereGeometry(0.52, 16, 12), m: mat(0, 1.6, 0), color: "#f7f9fd" },
    { geo: new THREE.SphereGeometry(0.36, 16, 12), m: mat(0, 2.3, 0), color: "#f7f9fd" },
    { geo: new THREE.ConeGeometry(0.07, 0.4, 8), m: mat(0.38, 2.3, 0, 0, 0, -Math.PI / 2), color: "#f08a3a" },
    { geo: new THREE.CylinderGeometry(0.24, 0.24, 0.3, 12), m: mat(0, 2.72, 0), color: "#2c2c34" },
    { geo: new THREE.CylinderGeometry(0.36, 0.36, 0.04, 12), m: mat(0, 2.58, 0), color: "#2c2c34" },
    { geo: new THREE.TorusGeometry(0.42, 0.08, 6, 14), m: mat(0, 1.98, 0, Math.PI / 2, 0, 0), color: "#d8433f" }
  ]);
  function rawGeo(pos, nor, col) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    if (col) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
    return g;
  }
  // rumput: 7 helai melengkung, gelap di pangkal dan terang di ujung. Normal menghadap ke atas supaya terang merata.
  G.tuft = (function () {
    const r = K.mulberry32(41), pos = [], nor = [], col = [];
    const base = colorArr("#3a6b2e"), tip = colorArr("#b7d66e");
    for (let b = 0; b < 7; b++) {
      const a = r() * Math.PI * 2, lean = 0.15 + r() * 0.35, h = 0.45 + r() * 0.5, w = 0.05 + r() * 0.04;
      const ox = (r() - 0.5) * 0.35, oz = (r() - 0.5) * 0.35;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
      const pts = [[-w, 0, 0], [w, 0, 0], [-w * 0.6, h * 0.55, lean * 0.4], [w * 0.6, h * 0.55, lean * 0.4], [0, h, lean]];
      const Pt = pts.map(([u, y, l]) => [ox + px * u + dx * l, y, oz + pz * u + dz * l]);
      for (const t of [[0, 1, 2], [1, 3, 2], [2, 3, 4]]) for (const k of t) {
        pos.push(Pt[k][0], Pt[k][1], Pt[k][2]); nor.push(0, 1, 0);
        const tt = Pt[k][1] / h;
        col.push(base[0] + (tip[0] - base[0]) * tt, base[1] + (tip[1] - base[1]) * tt, base[2] + (tip[2] - base[2]) * tt);
      }
    }
    return rawGeo(pos, nor, col);
  })();
  // bunga: tangkai + daun + pusat (warna tetap) dan kelopak (warna per bunga)
  G.stem = (function () {
    const pos = [], nor = [], col = [];
    const green = colorArr("#4d8a3a"), yellow = colorArr("#f6c445");
    const quad = (pts, c) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(pts[k][0], pts[k][1], pts[k][2]); nor.push(0, 1, 0); col.push(c[0], c[1], c[2]); } };
    quad([[-0.015, 0, 0], [0.015, 0, 0], [0.015, 0.5, 0], [-0.015, 0.5, 0]], green);
    quad([[0, 0, -0.015], [0, 0, 0.015], [0, 0.5, 0.015], [0, 0.5, -0.015]], green);
    quad([[-0.12, 0.12, 0], [0, 0.2, 0.02], [0.02, 0.24, 0], [-0.1, 0.18, 0]], green);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      pos.push(0, 0.515, 0, Math.cos(a0) * 0.05, 0.51, Math.sin(a0) * 0.05, Math.cos(a1) * 0.05, 0.51, Math.sin(a1) * 0.05);
      for (let k = 0; k < 3; k++) { nor.push(0, 1, 0); col.push(yellow[0], yellow[1], yellow[2]); }
    }
    return rawGeo(pos, nor, col);
  })();
  G.petals = (function () {
    const pos = [], nor = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), pc = -s, ps = c;
      const p0 = [0, 0.5, 0], p1 = [c * 0.07 + pc * 0.05, 0.52, s * 0.07 + ps * 0.05], p2 = [c * 0.16, 0.55, s * 0.16], p3 = [c * 0.07 - pc * 0.05, 0.52, s * 0.07 - ps * 0.05];
      for (const p of [p0, p1, p2, p0, p2, p3]) { pos.push(p[0], p[1], p[2]); nor.push(0, 1, 0); }
    }
    return rawGeo(pos, nor, null);
  })();
  G.post = new THREE.BoxGeometry(0.12, 1.0, 0.12); G.post.translate(0, 0.5, 0);
  G.reflector = new THREE.BoxGeometry(0.13, 0.16, 0.13); G.reflector.translate(0, 0.85, 0);
  G.railPost = new THREE.BoxGeometry(0.1, 0.8, 0.1); G.railPost.translate(0, 0.4, 0);
  G.fencePost = new THREE.BoxGeometry(0.16, 1.25, 0.16); G.fencePost.translate(0, 0.62, 0);
  G.pole = mergeColored([
    { geo: new THREE.CylinderGeometry(0.11, 0.16, 8, 8), m: mat(0, 4, 0), color: "#7a5f48" },
    { geo: new THREE.BoxGeometry(2.0, 0.12, 0.12), m: mat(0, 7.5, 0), color: "#6b523e" },
    { geo: new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), m: mat(-0.85, 7.66, 0), color: "#d9dde2" },
    { geo: new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), m: mat(0, 7.66, 0), color: "#d9dde2" },
    { geo: new THREE.CylinderGeometry(0.05, 0.05, 0.2, 6), m: mat(0.85, 7.66, 0), color: "#d9dde2" }
  ]);
  function houseGeo(wall, roof, door, barn) {
    const W = barn ? 6.5 : 5, D = barn ? 9 : 7, Hh = barn ? 3.6 : 3;
    const parts = [
      { geo: new THREE.BoxGeometry(W, Hh, D), m: mat(0, Hh / 2, 0), color: wall },
      { geo: new THREE.CylinderGeometry(W * 0.68, W * 0.68, D + 0.8, 3), m: mat(0, Hh + W * 0.17, 0, -Math.PI / 2, 0, 0, 1, 1, 0.5), color: roof },
      { geo: new THREE.BoxGeometry(0.12, barn ? 2.8 : 1.9, barn ? 2.4 : 1.1), m: mat(W / 2 + 0.02, barn ? 1.4 : 0.95, barn ? 0 : 0.8), color: door },
      { geo: new THREE.BoxGeometry(W + 0.3, 0.2, D + 0.3), m: mat(0, 0.08, 0), color: "#a8a08e" }
    ];
    if (!barn) parts.push({ geo: new THREE.BoxGeometry(0.6, 1.6, 0.6), m: mat(-1, Hh + 1.6, -2), color: "#9a7b68" });
    if (barn) {
      parts.push({ geo: new THREE.BoxGeometry(0.14, 0.18, 2.6), m: mat(W / 2 + 0.05, 2.85, 0), color: "#f4efe6" });
      parts.push({ geo: new THREE.BoxGeometry(0.14, 2.8, 0.18), m: mat(W / 2 + 0.05, 1.4, 1.25), color: "#f4efe6" });
      parts.push({ geo: new THREE.BoxGeometry(0.14, 2.8, 0.18), m: mat(W / 2 + 0.05, 1.4, -1.25), color: "#f4efe6" });
    }
    return mergeColored(parts);
  }
  G.houses = [houseGeo("#f6ecd9", "#c8574a", "#6b4b36"), houseGeo("#e7f0f4", "#4f7fa8", "#59606e"), houseGeo("#f7e3b9", "#8e6a4f", "#5f4331"), houseGeo("#b8443b", "#5b4a44", "#7d2f2a", true)];
  G.houseWindows = (function () {
    const parts = [];
    for (const z of [-2, 2.6]) parts.push({ geo: new THREE.BoxGeometry(0.1, 0.9, 1.0), m: mat(2.52, 1.8, z), color: "#ffffff" });
    parts.push({ geo: new THREE.BoxGeometry(0.1, 0.9, 1.0), m: mat(-2.52, 1.8, 0), color: "#ffffff" });
    parts.push({ geo: new THREE.BoxGeometry(1.0, 0.9, 0.1), m: mat(0, 1.8, 3.52), color: "#ffffff" });
    parts.push({ geo: new THREE.BoxGeometry(1.0, 0.9, 0.1), m: mat(0, 1.8, -3.52), color: "#ffffff" });
    return mergeColored(parts);
  })();
  G.lighthouse = mergeColored([
    { geo: new THREE.CylinderGeometry(1.9, 2.4, 3, 14), m: mat(0, 1.5, 0), color: "#f4f1ea" },
    { geo: new THREE.CylinderGeometry(1.55, 1.9, 3, 14), m: mat(0, 4.5, 0), color: "#d4483f" },
    { geo: new THREE.CylinderGeometry(1.25, 1.55, 3, 14), m: mat(0, 7.5, 0), color: "#f4f1ea" },
    { geo: new THREE.CylinderGeometry(1.0, 1.25, 2.6, 14), m: mat(0, 10.3, 0), color: "#d4483f" },
    { geo: new THREE.CylinderGeometry(1.6, 1.6, 0.25, 14), m: mat(0, 11.7, 0), color: "#3b3f48" },
    { geo: new THREE.ConeGeometry(1.2, 1.2, 14), m: mat(0, 13.6, 0), color: "#3b3f48" },
    { geo: new THREE.BoxGeometry(3, 2.2, 2.6), m: mat(2.6, 1.1, 0), color: "#f4f1ea" },
    { geo: new THREE.CylinderGeometry(2.2, 2.2, 0.1, 4), m: mat(2.6, 2.6, 0, 0, Math.PI / 4, 0, 1.1, 1, 0.95), color: "#d4483f" }
  ]);
  G.lamp = new THREE.CylinderGeometry(0.9, 0.9, 1.2, 12); G.lamp.translate(0, 12.6, 0);
  G.beam = new THREE.ConeGeometry(4.5, 60, 16, 1, true); G.beam.translate(0, -30, 0); G.beam.rotateZ(Math.PI / 2);

  // ---------- langit ----------
  const sky = new THREE.Group();
  scene.add(sky);
  const skyUniforms = {
    top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 0.2, 1) }, sunVis: { value: 1 }, moonDir: { value: new THREE.Vector3() }, night: { value: 0 }
  };
  const SKY_VS = "varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }";
  const SKY_FS = [
    "uniform vec3 top; uniform vec3 hor; uniform vec3 sunCol; uniform vec3 sunDir; uniform vec3 moonDir; uniform float sunVis; uniform float night;",
    "varying vec3 vDir;",
    "void main(){",
    "  vec3 d = normalize(vDir);",
    "  float h = d.y;",
    "  vec3 c = mix(hor, top, pow(clamp(h, 0.0, 1.0), 0.5));",
    "  c = mix(c, hor * 0.82, clamp(-h * 6.0, 0.0, 1.0));",
    "  float sd = max(dot(d, sunDir), 0.0);",
    "  c += sunCol * (pow(sd, 5.0) * 0.38 + pow(sd, 40.0) * 0.6 + pow(sd, 400.0) * 1.2) * sunVis;",
    "  c = mix(c, sunCol * 4.0 + vec3(0.6), smoothstep(0.99935, 0.99965, sd) * sunVis);",
    "  float md = max(dot(d, moonDir), 0.0);",
    "  c += vec3(0.55, 0.62, 0.85) * pow(md, 28.0) * 0.2 * night;",
    "  gl_FragColor = vec4(c, 1.0);",
    "  #include <colorspace_fragment>",
    "}"
  ].join("\n");
  const skyMat = new THREE.ShaderMaterial({ uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: SKY_VS, fragmentShader: SKY_FS });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1100, 32, 16), skyMat);
  skyDome.renderOrder = -10;
  skyDome.frustumCulled = false;
  sky.add(skyDome);

  const starGeo = new THREE.BufferGeometry();
  (function () {
    const r = K.mulberry32(seed ^ 0x51a7), p = [], c = [];
    for (let i = 0; i < 1600; i++) {
      const u = r() * 2 * Math.PI, v = Math.acos(1 - r() * 0.95);
      p.push(Math.sin(v) * Math.cos(u) * 1050, Math.cos(v) * 1050 + 20, Math.sin(v) * Math.sin(u) * 1050);
      const b = 0.55 + r() * 0.45, warm = r();
      c.push(b * (warm > 0.8 ? 1 : 0.85), b * 0.9, b * (warm < 0.2 ? 1 : 0.92));
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    starGeo.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  })();
  const starMat = new THREE.PointsMaterial({ size: 1.8, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  sky.add(stars);

  function softTexture(draw, size) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = size || 128;
    draw(cv.getContext("2d"), cv.width);
    const tx = new THREE.CanvasTexture(cv);
    tx.colorSpace = THREE.SRGBColorSpace;
    return tx;
  }
  const glowTex = softTexture((g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.25, "rgba(255,255,255,0.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  const cloudTex = softTexture((g, s) => {
    const r = K.mulberry32(77);
    for (let i = 0; i < 18; i++) {
      const x = s * (0.18 + r() * 0.64), y = s * (0.42 + r() * 0.22), rad = s * (0.1 + r() * 0.16);
      const gr = g.createRadialGradient(x, y - rad * 0.2, 0, x, y, rad);
      gr.addColorStop(0, "rgba(255,255,255,0.6)"); gr.addColorStop(0.6, "rgba(245,245,250,0.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
  }, 256);
  const moonTex = softTexture((g, s) => {
    g.fillStyle = "#f6f1dc"; g.beginPath(); g.arc(s / 2, s / 2, s * 0.46, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(170,165,150,0.35)";
    for (const [x, y, r] of [[0.38, 0.4, 0.09], [0.6, 0.58, 0.12], [0.45, 0.68, 0.06], [0.64, 0.33, 0.05]]) { g.beginPath(); g.arc(s * x, s * y, s * r, 0, Math.PI * 2); g.fill(); }
  });
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  moon.scale.set(48, 48, 1);
  moon.renderOrder = -8;
  sky.add(moon);
  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xaebde8, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  moonHalo.scale.set(180, 180, 1);
  moonHalo.renderOrder = -8;
  sky.add(moonHalo);
  const clouds = [];
  (function () {
    const r = K.mulberry32(seed ^ 0xc10d);
    for (let i = 0; i < 26; i++) {
      const m = new THREE.SpriteMaterial({ map: cloudTex, color: 0xffffff, transparent: true, opacity: 0.8, fog: false, depthWrite: false });
      const sp = new THREE.Sprite(m);
      const a = r() * Math.PI * 2, d = 560 + r() * 420;
      sp.position.set(Math.sin(a) * d, 120 + r() * 190, Math.cos(a) * d);
      const sc = 200 + r() * 260;
      sp.scale.set(sc, sc * 0.4, 1);
      sp.renderOrder = -7;
      sp.userData = { a, d, speed: 0.004 + r() * 0.006 };
      clouds.push(sp); sky.add(sp);
    }
  })();

  // ---------- pegunungan jauh berkabut (3 lapis, ikut kamera) ----------
  const mtUniforms = {
    colA: { value: new THREE.Color() }, colB: { value: new THREE.Color() }, colC: { value: new THREE.Color() },
    haze: { value: new THREE.Color() }, snowCap: { value: 0 }, coast: { value: 0 }, seaDir: { value: new THREE.Vector2(1, 0) }, night: { value: 0 }
  };
  const mtMat = new THREE.ShaderMaterial({
    uniforms: mtUniforms, fog: false, side: THREE.DoubleSide,
    vertexShader: [
      "attribute float aTop; attribute float aLayer;",
      "uniform float coast; uniform vec2 seaDir;",
      "varying float vLayer; varying float vY;",
      "void main(){",
      "  vec3 p = position;",
      "  vec2 dir = normalize(p.xz);",
      "  float side = max(dot(dir, seaDir), 0.0);",
      "  float k = aTop > 0.5 ? 1.0 - coast * smoothstep(0.05, 0.55, side) * 0.96 : 1.0;",
      "  p.y = mix(-60.0, p.y, k);",
      "  vLayer = aLayer; vY = p.y;",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform vec3 colA; uniform vec3 colB; uniform vec3 colC; uniform vec3 haze; uniform float snowCap; uniform float night;",
      "varying float vLayer; varying float vY;",
      "void main(){",
      "  vec3 c = vLayer < 0.5 ? colA : (vLayer < 1.5 ? colB : colC);",
      "  float cap = smoothstep(95.0, 125.0, vY) * snowCap;",
      "  c = mix(c, mix(vec3(0.92, 0.94, 1.0), haze, 0.35 + vLayer * 0.2) * (1.0 - night * 0.75), cap);",
      "  c = mix(haze, c, smoothstep(-10.0, 40.0, vY));",
      "  gl_FragColor = vec4(c, 1.0);",
      "  #include <colorspace_fragment>",
      "}"
    ].join("\n")
  });
  const mountains = (function () {
    const pos = [], top = [], layer = [], idx = [];
    const layers = [{ r: 760, h: 70, amp: 80, f: 7 }, { r: 1000, h: 95, amp: 120, f: 5 }, { r: 1280, h: 120, amp: 160, f: 3.3 }];
    const N = 220;
    layers.forEach((L, li) => {
      const base = pos.length / 3;
      const ridge = (u) => 0.55 * (1 - Math.abs(K.noise1(u * 0.9, seed + 91 + li))) + 0.3 * (1 - Math.abs(K.noise1(u * 2.3, seed + 97 + li))) + 0.15 * K.noise1(u * 6, seed + 99 + li);
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2;
        const n = ridge(((i % N) / N) * L.f * 6.283);
        const h = L.h + L.amp * n * n * 1.6;
        const x = Math.sin(a) * L.r, z = Math.cos(a) * L.r;
        pos.push(x, -60, z, x, h, z);
        top.push(0, 1); layer.push(li, li);
        if (i < N) { const k = base + i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("aTop", new THREE.Float32BufferAttribute(top, 1));
    g.setAttribute("aLayer", new THREE.Float32BufferAttribute(layer, 1));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mtMat);
    m.frustumCulled = false;
    m.renderOrder = -5;
    const grp = new THREE.Group(); grp.add(m);
    return grp;
  })();
  scene.add(mountains);

  // cahaya
  const hemi = new THREE.HemisphereLight(0xd4e6ff, 0xa99a78, 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe4bf, 2.5);
  sun.castShadow = Q.shadow > 0;
  sun.shadow.mapSize.set(Q.shadow || 1024, Q.shadow || 1024);
  const SH = 42;
  Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 320 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun, sun.target);

  // laut
  const SEA_SEG = 56;
  const seaGeo = new THREE.PlaneGeometry(3000, 3000, SEA_SEG, SEA_SEG);
  seaGeo.rotateX(-Math.PI / 2);
  const seaBase = Float32Array.from(seaGeo.attributes.position.array);
  const seaMat = new THREE.MeshStandardMaterial({ color: 0x2f7fa8, roughness: 0.18, metalness: 0.0, flatShading: true, envMapIntensity: 0.9 });
  const sea = new THREE.Mesh(seaGeo, seaMat);
  sea.position.y = K.SEA_Y;
  sea.frustumCulled = false;
  scene.add(sea);

  // ---------- peta lingkungan (pantulan langit pada cat mobil & laut) ----------
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(49, 24), new THREE.MeshBasicMaterial({ color: 0x55704a }));
  envGround.rotation.x = -Math.PI / 2; envGround.position.y = -2;
  envScene.add(envGround);
  let pmrem = null, envRT = null, envTimer = 0;
  function updateEnv(force) {
    if (!Q.env || safeShaders || (TEST && TEST.noEnv)) { if (scene.environment) scene.environment = null; return; }
    envTimer -= 1;
    if (!force && envTimer > 0) return;
    envTimer = 240; // sekitar tiap 4 detik
    if (!pmrem) pmrem = new THREE.PMREMGenerator(renderer);
    const old = envRT;
    envRT = pmrem.fromScene(envScene, 0.02);
    scene.environment = envRT.texture;
    if (old) old.dispose();
  }

  // ---------- pasca-proses: bloom, tone map netral, vinyet ----------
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
      uniforms: { tMap: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 0.85 } },
      vertexShader: VS, depthTest: false, depthWrite: false,
      fragmentShader: [
        "uniform sampler2D tMap; uniform vec2 texel; uniform float threshold; varying vec2 vUv;",
        "void main(){",
        "  vec3 c = texture2D(tMap, vUv + texel * vec2(-1.0, -1.0)).rgb + texture2D(tMap, vUv + texel * vec2(1.0, -1.0)).rgb",
        "         + texture2D(tMap, vUv + texel * vec2(-1.0, 1.0)).rgb + texture2D(tMap, vUv + texel * vec2(1.0, 1.0)).rgb;",
        "  c *= 0.25;",
        "  float l = max(c.r, max(c.g, c.b));",
        "  float k = clamp((l - threshold) / max(l, 0.0001), 0.0, 1.0);",
        "  gl_FragColor = vec4(min(c * k, vec3(8.0)), 1.0);",
        "}"
      ].join("\n")
    });
    const blur = new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null }, dir: { value: new THREE.Vector2() } },
      vertexShader: VS, depthTest: false, depthWrite: false,
      fragmentShader: [
        "uniform sampler2D tMap; uniform vec2 dir; varying vec2 vUv;",
        "void main(){",
        "  vec3 c = texture2D(tMap, vUv).rgb * 0.227;",
        "  c += (texture2D(tMap, vUv + dir * 1.384).rgb + texture2D(tMap, vUv - dir * 1.384).rgb) * 0.316;",
        "  c += (texture2D(tMap, vUv + dir * 3.230).rgb + texture2D(tMap, vUv - dir * 3.230).rgb) * 0.070;",
        "  gl_FragColor = vec4(c, 1.0);",
        "}"
      ].join("\n")
    });
    const comp = new THREE.ShaderMaterial({
      uniforms: { tScene: { value: null }, tBloom: { value: null }, bloom: { value: 0.32 }, exposure: { value: 1.0 }, vignette: { value: 0.32 }, warmth: { value: 0.0 }, aspect: { value: 1 } },
      vertexShader: VS, depthTest: false, depthWrite: false,
      fragmentShader: [
        "uniform sampler2D tScene; uniform sampler2D tBloom; uniform float bloom; uniform float exposure; uniform float vignette; uniform float warmth; uniform float aspect;",
        "varying vec2 vUv;",
        "vec3 neutralTM(vec3 color){",
        "  const float startCompression = 0.76; const float desaturation = 0.15;",
        "  float x = min(color.r, min(color.g, color.b));",
        "  float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;",
        "  color -= offset;",
        "  float peak = max(color.r, max(color.g, color.b));",
        "  if (peak < startCompression) return color;",
        "  const float d = 1.0 - startCompression;",
        "  float newPeak = 1.0 - d * d / (peak + d - startCompression);",
        "  color *= newPeak / peak;",
        "  float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);",
        "  return mix(color, vec3(newPeak), g);",
        "}",
        "vec3 toSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }",
        "float hash12(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }",
        "void main(){",
        "  vec3 c = texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * bloom;",
        "  c *= exposure;",
        "  c = neutralTM(max(c, vec3(0.0)));",
        "  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));",
        "  c = mix(vec3(l), c, 1.08);",
        "  c *= mix(vec3(1.0), vec3(1.04, 1.0, 0.95), warmth);",
        "  vec2 q = (vUv - 0.5) * vec2(aspect, 1.0);",
        "  c *= 1.0 - vignette * smoothstep(0.35, 1.05, length(q));",
        "  vec3 o = toSRGB(max(c, vec3(0.0)));",
        "  o += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;",
        "  gl_FragColor = vec4(o, 1.0);",
        "}"
      ].join("\n")
    });
    function pass(material, target) {
      quad.material = material;
      renderer.setRenderTarget(target);
      renderer.render(quadScene, quadCam);
    }
    function resize(w, h) {
      const bw = Math.max(1, w >> 2), bh = Math.max(1, h >> 2);
      if (!rtScene) {
        rtScene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
        rtA = new THREE.WebGLRenderTarget(bw, bh, opts);
        rtB = new THREE.WebGLRenderTarget(bw, bh, opts);
      } else {
        rtScene.setSize(w, h); rtA.setSize(bw, bh); rtB.setSize(bw, bh);
      }
      comp.uniforms.aspect.value = w / Math.max(1, h);
    }
    function render(sceneToDraw, cam, w, h) {
      if (!rtScene || rtScene.width !== w || rtScene.height !== h) resize(w, h);
      renderer.setRenderTarget(rtScene);
      renderer.render(sceneToDraw, cam);
      const bw = rtA.width, bh = rtA.height;
      bright.uniforms.tMap.value = rtScene.texture;
      bright.uniforms.texel.value.set(1 / w, 1 / h);
      pass(bright, rtA);
      for (const s of [1, 2]) {
        blur.uniforms.tMap.value = rtA.texture; blur.uniforms.dir.value.set(s / bw, 0); pass(blur, rtB);
        blur.uniforms.tMap.value = rtB.texture; blur.uniforms.dir.value.set(0, s / bh); pass(blur, rtA);
      }
      comp.uniforms.tScene.value = rtScene.texture;
      comp.uniforms.tBloom.value = rtA.texture;
      pass(comp, null);
    }
    function dispose() { for (const r of [rtScene, rtA, rtB]) if (r) r.dispose(); rtScene = rtA = rtB = null; }
    return { render, dispose, comp };
  })();

  // ---------- medan per ubin (dua tingkat detail, dengan rok di tepi) ----------
  const TILE = K.TILE;
  const tiles = new Map();
  const info = { w: [0, 0, 0] }, cinfo = { w: [0, 0, 0] };
  const tcol = [0, 0, 0];
  const dummy = new THREE.Object3D();

  function makeInstanced(geo, material, list, shadow, withColor) {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, material, list.length);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.ry || 0, 0);
      dummy.scale.set(it.s, it.sy || it.s, it.s);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      if (withColor !== false && it.c) { tmpColor.setRGB(it.c[0], it.c[1], it.c[2]); im.setColorAt(i, tmpColor); }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = !!shadow;
    im.receiveShadow = !shadow;
    return im;
  }

  // dibangun bertahap: berhenti sejenak tiap 8 baris supaya satu ubin tidak membuat bingkai tersendat
  function* terrainGen(ix, iz, res) {
    const x0 = ix * TILE, z0 = iz * TILE, st = TILE / res, N1 = res + 1, NB = res + 3;
    // tinggi dengan satu baris tambahan di tiap sisi supaya normal menyambung mulus antarubin
    const hb = new Float32Array(NB * NB);
    const vd = new Float32Array(N1 * N1), vw = new Float32Array(N1 * N1 * 3);
    for (let j = 0; j < NB; j++) {
      if ((j & 7) === 7) yield;
      for (let i = 0; i < NB; i++) {
        const inner = i > 0 && j > 0 && i < NB - 1 && j < NB - 1;
        hb[j * NB + i] = K.terrainHeight(road, x0 + (i - 1) * st, z0 + (j - 1) * st, inner ? cinfo : null);
        if (inner) {
          const k = (j - 1) * N1 + i - 1;
          vd[k] = cinfo.d; vw[k * 3] = cinfo.w[0]; vw[k * 3 + 1] = cinfo.w[1]; vw[k * 3 + 2] = cinfo.w[2];
        }
      }
    }
    const vCount = N1 * N1 + N1 * 4;
    const pos = new Float32Array(vCount * 3), nor = new Float32Array(vCount * 3), col = new Float32Array(vCount * 3);
    const idx = [];
    let v = 0;
    function addV(x, y, z, nx, ny, nz, r, g, b) {
      pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z;
      nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz;
      col[v * 3] = r; col[v * 3 + 1] = g; col[v * 3 + 2] = b;
      return v++;
    }
    for (let j = 0; j < N1; j++) {
      for (let i = 0; i < N1; i++) {
        const x = x0 + i * st, z = z0 + j * st;
        const h = hb[(j + 1) * NB + i + 1];
        const dx = hb[(j + 1) * NB + i + 2] - hb[(j + 1) * NB + i];
        const dz = hb[(j + 2) * NB + i + 1] - hb[j * NB + i + 1];
        let nx = -dx, ny = 2 * st, nz = -dz;
        const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
        const k = j * N1 + i;
        cinfo.d = vd[k]; cinfo.w[0] = vw[k * 3]; cinfo.w[1] = vw[k * 3 + 1]; cinfo.w[2] = vw[k * 3 + 2];
        K.terrainColor(road, x, z, h, 1 - ny, cinfo, tcol);
        addV(x, h, z, nx, ny, nz, lin(tcol[0]), lin(tcol[1]), lin(tcol[2]));
      }
    }
    for (let j = 0; j < res; j++) {
      for (let i = 0; i < res; i++) {
        const a = j * N1 + i, b = a + 1, c = a + N1, d = c + 1;
        if ((i + j) & 1) idx.push(a, c, b, b, c, d);
        else idx.push(a, c, d, a, d, b);
      }
    }
    // rok: dinding pendek ke bawah di keempat tepi, dua arah, supaya sambungan beda detail tidak berlubang
    const sides = [(k) => k, (k) => res * N1 + k, (k) => k * N1, (k) => k * N1 + res];
    for (const f of sides) {
      let prevTop = -1, prevBot = -1;
      for (let k = 0; k < N1; k++) {
        const t = f(k);
        const bot = addV(pos[t * 3], pos[t * 3 + 1] - 5, pos[t * 3 + 2], nor[t * 3], nor[t * 3 + 1], nor[t * 3 + 2], col[t * 3], col[t * 3 + 1], col[t * 3 + 2]);
        if (prevTop >= 0) idx.push(prevTop, t, prevBot, t, bot, prevBot, prevTop, prevBot, t, t, prevBot, bot);
        prevTop = t; prevBot = bot;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor.subarray(0, v * 3), 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col.subarray(0, v * 3), 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.receiveShadow = true;
    return mesh;
  }

  const FLOWER_COLORS = ["#ff8fba", "#ffd55a", "#fff4e6", "#b89cff", "#ff9a7a", "#8fd0ff", "#ff6f7d"].map(colorArr);
  const lighthouses = [];

  function buildProps(ix, iz) {
    const x0 = ix * TILE, z0 = iz * TILE;
    const group = new THREE.Group();
    const rnd = K.mulberry32((K.hash2(ix, iz, seed) * 4294967296) >>> 0);
    const lists = { round: [], big: [], blossom: [], pine: [], snowPine: [], bush: [], rock: [], snowman: [], hay: [] };
    const pickBiome = (w, r) => (r < w[0] ? 0 : r < w[0] + w[1] ? 1 : 2);
    const SP = 8, m = Math.floor(TILE / SP);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        const x = x0 + (i + rnd()) * SP, z = z0 + (j + rnd()) * SP;
        const r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
        const h = K.terrainHeight(road, x, z, info);
        const ad = Math.abs(info.d);
        if (ad < 11 || h < K.SEA_Y + 1.2) continue;
        const b = pickBiome(info.w, r4);
        const patch = K.fbm2(x / 140, z / 140, seed + 61, 3);
        const sc = 0.8 + r2 * 0.7;
        if (b === 0) {
          const dens = patch > 0.2 ? 0.4 : 0.045;
          if (r1 < dens) (r3 < 0.15 ? lists.blossom : lists.round).push({ x, y: h - 0.15, z, s: sc, ry: r3 * 6.28 });
          else if (r1 < dens + 0.012 && ad > 18) lists.big.push({ x, y: h - 0.2, z, s: 0.9 + r2 * 0.5, ry: r3 * 6.28 });
          else if (r1 < dens + 0.05) lists.bush.push({ x, y: h - 0.1, z, s: sc, ry: r3 * 6.28 });
          else if (r1 < dens + 0.065 && ad > 16 && patch < 0) lists.hay.push({ x, y: h - 0.05, z, s: 1, ry: r3 * 6.28 });
        } else if (b === 1) {
          if (info.d > 0 && r1 < (patch > 0 ? 0.16 : 0.04)) lists.pine.push({ x, y: h - 0.15, z, s: sc, ry: r3 * 6.28 });
          else if (r1 < 0.06) lists.rock.push({ x, y: h - 0.2, z, s: 0.6 + r2 * 1.6, ry: r3 * 6.28, sy: 0.5 + r3 });
          else if (info.d > 0 && r1 < 0.12) lists.bush.push({ x, y: h - 0.1, z, s: sc, ry: r3 * 6.28 });
        } else {
          const dens = patch > -0.1 ? 0.36 : 0.08;
          if (r1 < dens) lists.snowPine.push({ x, y: h - 0.15, z, s: sc * 1.1, ry: r3 * 6.28 });
          else if (r1 < dens + 0.035) lists.rock.push({ x, y: h - 0.3, z, s: 0.8 + r2 * 2, ry: r3 * 6.28, sy: 0.6 + r3 });
        }
      }
    }
    for (let k = 0; k < 50; k++) {
      const x = x0 + rnd() * TILE, z = z0 + rnd() * TILE, r1 = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
      const h = K.terrainHeight(road, x, z, info);
      if (info.w[1] > 0.5 && info.d < -12 && h > K.SEA_Y - 2.5 && h < K.SEA_Y + 1.5 && r1 < 0.5) {
        lists.rock.push({ x, y: h - 0.2, z, s: 0.5 + r2 * 1.4, ry: r3 * 6.28, sy: 0.5 + r4 * 0.6 });
      }
    }
    if (rnd() < 0.1) {
      const x = x0 + rnd() * TILE, z = z0 + rnd() * TILE;
      const h = K.terrainHeight(road, x, z, info);
      const ad = Math.abs(info.d);
      if (info.w[2] > 0.7 && ad > 9 && ad < 22) lists.snowman.push({ x, y: h - 0.1, z, s: 1, ry: info.th + (info.d > 0 ? 0 : Math.PI) });
    }
    const add = (im) => { if (im) group.add(im); };
    add(makeInstanced(G.roundTree, propSmooth, lists.round, true));
    add(makeInstanced(G.bigTree, propSmooth, lists.big, true));
    add(makeInstanced(G.blossomTree, propSmooth, lists.blossom, true));
    add(makeInstanced(G.pine, propSmooth, lists.pine, true));
    add(makeInstanced(G.snowPine, propSmooth, lists.snowPine, true));
    add(makeInstanced(G.bush, propSmooth, lists.bush, true));
    add(makeInstanced(G.rock, propFlat, lists.rock, true));
    add(makeInstanced(G.snowman, propSmooth, lists.snowman, true));
    add(makeInstanced(G.hay, propSmooth, lists.hay, true));

    // rumah & lumbung di bukit bunga, pintu menghadap jalan
    for (let tries = 0; tries < 2; tries++) {
      const go = rnd(), x = x0 + 10 + rnd() * (TILE - 20), z = z0 + 10 + rnd() * (TILE - 20), pick = rnd();
      if (go > 0.55) continue;
      const h = K.terrainHeight(road, x, z, info);
      const ad = Math.abs(info.d), w0 = info.w[0], th = info.th, dd = info.d;
      const h2 = K.terrainHeight(road, x + 3, z + 3), h3 = K.terrainHeight(road, x - 3, z - 3);
      if (w0 > 0.7 && ad > 15 && ad < 70 && Math.abs(h2 - h3) < 1.6) {
        const ry = th + (dd > 0 ? 0 : Math.PI);
        const gi = Math.floor(pick * G.houses.length);
        const body = new THREE.Mesh(G.houses[gi], propFlat);
        body.position.set(x, Math.min(h, h2, h3) - 0.15, z);
        body.rotation.y = ry;
        body.castShadow = true; body.receiveShadow = true;
        group.add(body);
        if (gi < 3) {
          const win = new THREE.Mesh(G.houseWindows, windowMat);
          win.position.copy(body.position); win.rotation.y = ry;
          group.add(win);
        }
      }
    }
    const lh = [];
    if (rnd() < 0.1) {
      for (let tries = 0; tries < 12; tries++) {
        const x = x0 + rnd() * TILE, z = z0 + rnd() * TILE, rr = rnd();
        const h = K.terrainHeight(road, x, z, info);
        if (info.w[1] > 0.8 && info.d < -22 && h > K.SEA_Y + 0.6 && h < K.SEA_Y + 4) {
          const body = new THREE.Mesh(G.lighthouse, propFlat);
          body.position.set(x, h - 0.3, z); body.rotation.y = rr * 6.28;
          body.castShadow = true;
          const lamp = new THREE.Mesh(G.lamp, windowMat);
          lamp.position.copy(body.position);
          const beam = new THREE.Mesh(G.beam, beamMat);
          beam.position.set(x, h - 0.3 + 12.6, z);
          beam.renderOrder = 2;
          group.add(body, lamp, beam);
          lh.push(beam);
          break;
        }
      }
    }
    for (const b of lh) lighthouses.push(b);
    return { group, lighthouses: lh };
  }
  function* tileJob(w) {
    const existing = tiles.get(w.key);
    if (w.relod) {
      if (!existing || existing.building || existing.res >= w.res) return;
      const mesh = yield* terrainGen(existing.ix, existing.iz, w.res);
      if (tiles.get(w.key) !== existing) { mesh.geometry.dispose(); return; }
      existing.group.remove(existing.terrain);
      existing.terrain.geometry.dispose();
      existing.terrain = mesh; existing.res = w.res;
      existing.group.add(mesh);
      return;
    }
    if (existing) return;
    const t = { ix: w.i, iz: w.j, res: w.res, building: true, group: new THREE.Group(), terrain: null, lighthouses: [] };
    tiles.set(w.key, t);
    const props = buildProps(w.i, w.j);
    t.lighthouses = props.lighthouses;
    t.group.add(props.group);
    yield;
    const mesh = yield* terrainGen(w.i, w.j, w.res);
    if (tiles.get(w.key) !== t) { mesh.geometry.dispose(); return; }
    t.terrain = mesh;
    t.group.add(mesh);
    t.building = false;
    scene.add(t.group);
  }
  function disposeTile(t) {
    scene.remove(t.group);
    t.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.isMesh && o.material === terrainMat) o.geometry.dispose();
    });
    for (const b of t.lighthouses) { const k = lighthouses.indexOf(b); if (k >= 0) lighthouses.splice(k, 1); }
  }

  let tileQueue = [], tileCheckTimer = 0, activeTileJob = null;
  function wantedTiles(cx, cz) {
    const out = [];
    const r = Math.ceil(Q.far / TILE) + 1;
    const ci = Math.floor(cx / TILE), cj = Math.floor(cz / TILE);
    const L = {};
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        const tx = (i + 0.5) * TILE, tz = (j + 0.5) * TILE;
        const dist = Math.hypot(tx - cx, tz - cz);
        if (dist > Q.far + TILE * 0.5) continue;
        let near = Infinity;
        for (const dz of [-0.5, 0, 0.5]) { road.lateral(tx, tz + dz * TILE, L); near = Math.min(near, Math.abs(L.d)); }
        if (near > Q.far * 0.9 + TILE * 0.7) continue;
        out.push({ key: i + "," + j, i, j, dist, res: dist < Q.near && qLevel > 0 ? K.TILE_RES : K.TILE_RES_FAR });
      }
    }
    return out;
  }
  function updateTiles(dt, cx, cz, budgetMs, tStart, already) {
    tileCheckTimer -= dt;
    if (tileCheckTimer <= 0) {
      tileCheckTimer = 0.3;
      const want = wantedTiles(cx, cz);
      const keep = new Set(want.map((w) => w.key));
      for (const [k, t] of tiles) {
        if (!keep.has(k)) {
          const tx = (t.ix + 0.5) * TILE, tz = (t.iz + 0.5) * TILE;
          if (Math.hypot(tx - cx, tz - cz) > Q.far + TILE * 1.2) { disposeTile(t); tiles.delete(k); }
        }
      }
      tileQueue = [];
      for (const w of want) {
        const t = tiles.get(w.key);
        if (!t) tileQueue.push(w);
        else if (t.res !== w.res) {
          // hanya naik detail; ubin yang sudah dilewati dibuang sebelum sempat perlu diturunkan
          if (w.res > t.res) tileQueue.push(Object.assign({ relod: true }, w));
        }
      }
      tileQueue.sort((a, b) => a.dist - b.dist);
    }
    const t0 = tStart == null ? performance.now() : tStart;
    let built = 0;
    while ((activeTileJob || tileQueue.length) && (built + (already || 0) === 0 || performance.now() - t0 < budgetMs)) {
      if (!activeTileJob) activeTileJob = tileJob(tileQueue.shift());
      const ts = TEST ? performance.now() : 0;
      const r = activeTileJob.next();
      if (TEST) (TEST.tTile = TEST.tTile || []).push(performance.now() - ts);
      built++;
      if (r.done) activeTileJob = null;
    }
    return built;
  }

  // ---------- jalan per potongan: aspal, marka, pagar, tiang listrik, rumput & bunga ----------
  const CH_LEN = 96;
  const chunks = new Map();
  function Builder() { this.p = []; this.n = []; this.c = []; this.i = []; }
  Builder.prototype.v = function (x, y, z, nx, ny, nz, c) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]);
    return this.p.length / 3 - 1;
  };
  Builder.prototype.quad = function (a, b, c, d) { this.i.push(a, b, c, b, d, c); };
  Builder.prototype.geo = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    if (this.c.length) g.setAttribute("color", new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  };
  const RC = {
    asphalt: colorArr("#4d5059"), asphaltB: colorArr("#52555e"),
    gravel: colorArr("#a39b83"), sandy: colorArr("#c9bc95"), snowy: colorArr("#e6ecf4"),
    rail: colorArr("#c8ccd3"), snow: colorArr("#f3f6fb"), wood: colorArr("#8a6446")
  };
  function mixC(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  const GRASS_TINT = ["#ffffff", "#e8f3c8", "#d7e9b0", "#f4e7a6", "#c9e0a4"].map(colorArr);
  const DUNE_TINT = colorArr("#f0dca0"), DRY_TINT = colorArr("#c9b07a");
  const fenceOn = (side) => (P) => P.w[0] > 0.6 && K.noise1(P.s / 170 + side * 7.3, seed + 131) > 0.05;

  // dibangun bertahap (generator) supaya satu potongan jalan tidak membuat satu bingkai tersendat
  function* buildChunkGen(ci, group) {
    const s0 = ci * CH_LEN;
    const rows = [];
    const W = [0, 0, 0];
    for (let k = 0; k * K.STEP <= CH_LEN + 1e-6; k++) {
      const s = s0 + k * K.STEP;
      const P = road.at(s, {});
      road.biome(s, W);
      P.s = s; P.w = W.slice();
      P.rx = -Math.cos(P.th); P.rz = Math.sin(P.th);
      rows.push(P);
    }
    const B = new Builder(), L = new Builder();
    function strip(a, b, ya, yb, colorFn, builder, from, to) {
      const bld = builder || B;
      let prevA = -1, prevB = -1;
      for (let r = from || 0; r <= (to == null ? rows.length - 1 : to); r++) {
        const P = rows[r];
        const c = colorFn(P);
        const ia = bld.v(P.x + P.rx * a, P.y + ya(P), P.z + P.rz * a, 0, 1, 0, c);
        const ib = bld.v(P.x + P.rx * b, P.y + yb(P), P.z + P.rz * b, 0, 1, 0, c);
        if (prevA >= 0) bld.quad(prevA, prevB, ia, ib);
        prevA = ia; prevB = ib;
      }
    }
    // pita tegak (palang pagar) di lat tetap, hanya pada baris yang lolos
    function wall(lat, y0, y1, ok, c) {
      let prevA = -1, prevB = -1;
      for (const P of rows) {
        if (!ok(P)) { prevA = prevB = -1; continue; }
        const x = P.x + P.rx * lat, z = P.z + P.rz * lat, sg = Math.sign(lat);
        const base = P.y - 0.35;
        const ia = B.v(x, base + y0, z, P.rx * sg, 0, P.rz * sg, c), ib = B.v(x, base + y1, z, P.rx * sg, 0, P.rz * sg, c);
        if (prevA >= 0) B.quad(prevA, ia, prevB, ib);
        prevA = ia; prevB = ib;
      }
    }
    const k = (v) => () => v;
    const shoulderCol = (P) => mixC(mixC(RC.gravel, RC.sandy, P.w[1]), RC.snowy, P.w[2]);
    strip(-3.6, 3.6, k(0.02), k(0.02), (P) => (Math.floor(P.s / 14) & 1 ? RC.asphalt : RC.asphaltB));
    strip(-4.8, -3.6, k(-0.07), k(0.0), shoulderCol);
    strip(3.6, 4.8, k(0.0), k(-0.07), shoulderCol);
    strip(-5.8, -4.8, k(-0.5), k(-0.07), shoulderCol);
    strip(4.8, 5.8, k(-0.07), k(-0.5), shoulderCol);
    const sn = (P) => 0.7 * smoothstep(0.35, 0.85, P.w[2]);
    strip(-7.0, -6.0, k(-0.45), (P) => -0.45 + sn(P) * 1.2, () => RC.snow);
    strip(-6.0, -5.2, (P) => -0.45 + sn(P) * 1.2, k(-0.4), () => RC.snow);
    strip(5.2, 6.0, k(-0.4), (P) => -0.45 + sn(P) * 1.2, () => RC.snow);
    strip(6.0, 7.0, (P) => -0.45 + sn(P) * 1.2, k(-0.45), () => RC.snow);
    const cw = (P) => smoothstep(0.55, 0.85, P.w[1]);
    {
      let prevA = -1, prevB = -1;
      for (const P of rows) {
        const c = cw(P), lat = -5.05;
        const x = P.x + P.rx * lat, z = P.z + P.rz * lat;
        const ia = B.v(x, P.y + 0.5 * c - 0.3 * (1 - c), z, P.rx, 0, P.rz, RC.rail);
        const ib = B.v(x, P.y + 0.82 * c - 0.3 * (1 - c), z, P.rx, 0, P.rz, RC.rail);
        if (prevA >= 0) B.quad(prevA, ia, prevB, ib);
        prevA = ia; prevB = ib;
      }
    }
    // pagar kayu di bukit bunga
    const fencePosts = [];
    for (const side of [-1, 1]) {
      const lat = side * 6.7, ok = fenceOn(side);
      wall(lat, 0.52, 0.64, ok, RC.wood);
      wall(lat, 0.92, 1.04, ok, RC.wood);
      for (const P of rows) {
        if (ok(P) && ((P.s % 4) + 4) % 4 < 0.5) fencePosts.push({ x: P.x + P.rx * lat, y: P.y - 0.4, z: P.z + P.rz * lat, s: 1, ry: P.th });
      }
    }
    const white = [1, 1, 1];
    strip(-3.42, -3.27, k(0.035), k(0.035), () => white, L);
    strip(3.27, 3.42, k(0.035), k(0.035), () => white, L);
    for (let r = 0; r < rows.length - 1; r++) {
      const sm = ((rows[r].s % 12) + 12) % 12;
      if (sm < 0.5) strip(-0.08, 0.08, k(0.035), k(0.035), () => white, L, r, Math.min(r + 2, rows.length - 1));
    }
    const rm = new THREE.Mesh(B.geo(), roadMat);
    rm.receiveShadow = true;
    const lm = new THREE.Mesh(L.geo(), lineMat);
    lm.receiveShadow = true;
    group.add(rm, lm);
    // patok, tiang pagar pantai, tiang listrik & kabel
    const posts = [], rails = [], poles = [], wirePts = [];
    const Pn = {};
    for (const P of rows) {
      const sm = ((P.s % 48) + 48) % 48;
      if (sm < 0.5) {
        const coast = cw(P);
        for (const side of [-1, 1]) {
          if (side < 0 && coast > 0.2) continue;
          if (fenceOn(side)(P)) continue;
          const lat = side * 5.3;
          posts.push({ x: P.x + P.rx * lat, y: P.y - 0.2, z: P.z + P.rz * lat, s: 1, ry: P.th });
        }
      }
      if (((P.s % 4) + 4) % 4 < 0.5 && cw(P) > 0.6) rails.push({ x: P.x + P.rx * -5.15, y: P.y - 0.2, z: P.z + P.rz * -5.15, s: 1, ry: P.th });
      if (((P.s % 44) + 44) % 44 < 0.5) {
        const lat = 9.5;
        const px = P.x + P.rx * lat, pz = P.z + P.rz * lat;
        const py = Math.min(K.terrainHeight(road, px, pz), P.y + 1.5) - 0.2;
        poles.push({ x: px, y: py, z: pz, s: 1, ry: P.th });
        road.at(P.s + 44, Pn);
        const qrx = -Math.cos(Pn.th), qrz = Math.sin(Pn.th);
        const qx = Pn.x + qrx * lat, qz = Pn.z + qrz * lat;
        const qy = Math.min(K.terrainHeight(road, qx, qz), Pn.y + 1.5) - 0.2;
        // lengan tiang sejajar sumbu x lokal; arah lokal +x pada rotasi th = (cos th, -sin th)
        const ax0 = Math.cos(P.th), az0 = -Math.sin(P.th), bx0 = Math.cos(Pn.th), bz0 = -Math.sin(Pn.th);
        for (const off of [-0.85, 0, 0.85]) {
          const ax = px + ax0 * off, az = pz + az0 * off, ay = py + 7.72;
          const bx = qx + bx0 * off, bz = qz + bz0 * off, by = qy + 7.72;
          const SEG = 8;
          for (let sIdx = 0; sIdx < SEG; sIdx++) {
            for (const tt of [sIdx / SEG, (sIdx + 1) / SEG]) {
              const sag = 4 * tt * (1 - tt) * 0.7;
              wirePts.push(ax + (bx - ax) * tt, ay + (by - ay) * tt - sag, az + (bz - az) * tt);
            }
          }
        }
      }
    }
    const add = (o) => { if (o) group.add(o); };
    add(makeInstanced(G.post, postMat, posts, true));
    add(makeInstanced(G.reflector, reflectorMat, posts, false));
    add(makeInstanced(G.railPost, railPostMat, rails, true));
    add(makeInstanced(G.fencePost, woodMat, fencePosts, true));
    add(makeInstanced(G.pole, propFlat, poles, true));
    if (wirePts.length) {
      const wg = new THREE.BufferGeometry();
      wg.setAttribute("position", new THREE.Float32BufferAttribute(wirePts, 3));
      wg.computeBoundingSphere();
      group.add(new THREE.LineSegments(wg, wireMat));
    }
    yield;
    // rumput rapat & bunga di kiri-kanan jalan, empat tahap
    const rnd = K.mulberry32((K.hash2(ci, 77, seed) * 4294967296) >>> 0);
    const nT = Math.round(1500 * Q.grass), nF = Math.round(420 * Q.grass);
    const Pp = {}, Lp = {};
    const PARTS = 4, tot = nT + nF;
    for (let part = 0; part < PARTS; part++) {
    const tufts = [], flowers = [];
    const i0 = Math.floor(tot * part / PARTS), i1 = Math.floor(tot * (part + 1) / PARTS);
    for (let i = i0; i < i1; i++) {
      const isFlower = i >= nT;
      const s = s0 + rnd() * CH_LEN, side = rnd() < 0.5 ? -1 : 1, rl = rnd(), r2 = rnd(), r3 = rnd(), r4 = rnd();
      const lat = side * (5.9 + Math.pow(rl, 1.8) * (isFlower ? 30 : 42));
      road.at(s, Pp);
      const x = Pp.x - Math.cos(Pp.th) * lat, z = Pp.z + Math.sin(Pp.th) * lat;
      Lp.s = s; Lp.d = lat; Lp.y = Pp.y; Lp.th = Pp.th;
      const h = K.terrainHeightL(road, x, z, Lp, info);
      if (h < K.SEA_Y + 0.9) continue;
      const w = info.w;
      if (Math.abs(lat) > 6.3 && Math.abs(lat) < 7.1 && fenceOn(side)({ w, s })) continue;
      const bi = r4 < w[0] ? 0 : r4 < w[0] + w[1] ? 1 : 2;
      if (isFlower) {
        if (bi === 0) { if (K.noise2(x / 14, z / 14, seed + 71) < -0.2) continue; }
        else if (bi === 1) { if (info.d < 0 || r2 > 0.3) continue; }
        else continue;
        flowers.push({ x, y: h - 0.04, z, s: 0.8 + r2 * 0.7, ry: r3 * 6.28, c: FLOWER_COLORS[Math.floor(r3 * FLOWER_COLORS.length)] });
      } else {
        let c = GRASS_TINT[Math.floor(r3 * GRASS_TINT.length)], sc = 0.8 + r2 * 0.9;
        if (bi === 1 && info.d < 0 && h < K.SEA_Y + 3.2) { c = DUNE_TINT; sc *= 1.4; }
        else if (bi === 2) { if (r2 > 0.2) continue; c = DRY_TINT; sc *= 0.8; }
        tufts.push({ x, y: h - 0.05, z, s: sc, sy: sc * (0.8 + r4 * 0.5), ry: r3 * 6.28, c });
      }
    }
    add(makeInstanced(G.tuft, grassMat, tufts, false));
    add(makeInstanced(G.stem, stemMat, flowers, false, false));
    add(makeInstanced(G.petals, petalMat, flowers, false));
    if (part < PARTS - 1) yield;
    }
  }
  function disposeChunk(g) {
    scene.remove(g);
    g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh || o.isLineSegments) o.geometry.dispose(); });
  }
  const chunkJobs = [];
  function updateChunks(sCar) {
    const a = Math.floor((sCar - 260) / CH_LEN), b = Math.floor((sCar + Q.far * 1.5) / CH_LEN);
    for (const [ci, c] of chunks) if (ci < a || ci > b) { c.dead = true; disposeChunk(c.group); chunks.delete(ci); }
    for (let ci = a; ci <= b; ci++) {
      if (ci * CH_LEN < road.first() + 2 || chunks.has(ci)) continue;
      const group = new THREE.Group();
      scene.add(group);
      const c = { ci, group, it: buildChunkGen(ci, group), dead: false };
      chunks.set(ci, c);
      chunkJobs.push(c);
    }
  }
  // kerjakan langkah pembangunan potongan jalan selama masih ada waktu di bingkai ini (minimal satu langkah)
  function runChunkJobs(budgetMs, t0) {
    let did = 0;
    while (chunkJobs.length && (did === 0 || performance.now() - t0 < budgetMs)) {
      const c = chunkJobs[0];
      if (c.dead) { chunkJobs.shift(); continue; }
      const ts = TEST ? performance.now() : 0;
      const r = c.it.next();
      if (TEST) (TEST.tChunk = TEST.tChunk || []).push(performance.now() - ts);
      did++;
      if (r.done) chunkJobs.shift();
    }
    return did;
  }

  // ---------- balon udara di kejauhan ----------
  function balloonGeo(a, b) {
    const prof = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14, ang = t * Math.PI;
      const r = Math.sin(ang) * 4.4 * (0.55 + 0.45 * Math.sin(ang * 0.5 + 0.9));
      prof.push(new THREE.Vector2(Math.max(0.6, r), -4.5 + (1 - Math.cos(ang)) * 5));
    }
    const ca = colorArr(a), cb = colorArr(b);
    const env = new THREE.LatheGeometry(prof, 16);
    const basket = new THREE.BoxGeometry(1.3, 1.1, 1.3); basket.translate(0, -6.6, 0);
    return mergeSmooth([
      { geo: env, colors: (x, y, z) => (Math.floor((Math.atan2(z, x) + Math.PI + 0.01) / (Math.PI / 4)) % 2 ? ca : cb) },
      { geo: basket, color: "#8a6446" }
    ]);
  }
  const BALLOON_GEOS = [balloonGeo("#f4ead8", "#e0574a"), balloonGeo("#f4ead8", "#5b8ed8"), balloonGeo("#ffd766", "#ef8646")];
  const balloons = [];
  const brnd = K.mulberry32(seed ^ 0xba11);
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(BALLOON_GEOS[i], propSmooth);
    b.userData = { s: 0, lat: 0, h: 0, drift: 0 };
    balloons.push(b); scene.add(b);
  }
  function placeBalloon(b, sBase) {
    b.userData.s = sBase + 350 + brnd() * 600;
    b.userData.lat = (brnd() < 0.5 ? -1 : 1) * (70 + brnd() * 180);
    b.userData.h = 55 + brnd() * 90;
    b.userData.drift = (brnd() - 0.5) * 1.2;
    b.scale.setScalar(1.6 + brnd() * 0.8);
  }
  balloons.forEach((b, i) => placeBalloon(b, car.s + i * 250 - 300));

  // ---------- mobil ----------
  // permukaan superelips sepanjang sumbu z: penampang kotak membulat, ujung depan/belakang membulat
  function superBody(z0, z1, prof, n, segU, segV, endPow) {
    const pos = [], idx = [];
    for (let i = 0; i <= segU; i++) {
      const u = i / segU, z = z0 + (z1 - z0) * u;
      const e = Math.max(0.0001, Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * u - 1), endPow)), 1 / endPow));
      const p = prof(z, u);
      const cy = (p.yb + p.yt) / 2, hh = (p.yt - p.yb) / 2 * e, w = p.w * e;
      for (let j = 0; j <= segV; j++) {
        const v = (j / segV) * Math.PI * 2;
        const c = Math.cos(v), s = Math.sin(v);
        pos.push(w * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), cy + hh * Math.sign(s) * Math.pow(Math.abs(s), 2 / n), z);
      }
    }
    for (let i = 0; i < segU; i++) for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j, b = a + segV + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }
  function plateTexture() {
    return softTexture((g, s) => {
      g.fillStyle = "#1c1d22"; g.fillRect(0, 0, s, s);
      g.strokeStyle = "#e9e6dc"; g.lineWidth = s * 0.04; g.strokeRect(s * 0.04, s * 0.12, s * 0.92, s * 0.76);
      g.fillStyle = "#f2efe6"; g.font = "bold " + Math.round(s * 0.36) + "px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText("KT 27", s / 2, s * 0.52);
    }, 256);
  }
  function buildCar() {
    const g = new THREE.Group();
    const body = new THREE.Group();
    g.add(body);
    const paintMat = new THREE.MeshPhysicalMaterial({ color: PAINTS[state.paint].hex, roughness: 0.34, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x24262c, roughness: 0.6 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x1b2433, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.62 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.2, metalness: 0.9 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff0c8, emissiveIntensity: 0.3, roughness: 0.1 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xb8323a, emissive: 0xff2a2a, emissiveIntensity: 0.25, roughness: 0.25 });
    const interiorMat = new THREE.MeshStandardMaterial({ color: 0x5a4a3e, roughness: 0.8 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1f2024, roughness: 0.92 });
    const plateMat = new THREE.MeshStandardMaterial({ map: plateTexture(), roughness: 0.5 });
    // badan bawah: kap depan turun sedikit
    const lower = superBody(-1.86, 1.86, (z) => ({ w: 0.87, yb: 0.27, yt: z > 0.45 ? lerp(1.0, 0.86, smoothstep(0.45, 1.75, z)) : lerp(1.0, 0.95, smoothstep(-0.9, -1.86, z)) }), 4.5, 40, 36, 7);
    const lowerMesh = new THREE.Mesh(lower, paintMat);
    // kabin kaca, lalu atap cat menutupi bagian atasnya → kaca tampak sebagai pita jendela
    const cabinMesh = new THREE.Mesh(superBody(-1.4, 0.72, (z, u) => ({ w: lerp(0.76, 0.72, u), yb: 0.86, yt: 1.56 }), 3.2, 28, 32, 3.2), glassMat);
    const roofMesh = new THREE.Mesh(superBody(-1.3, 0.42, (z, u) => ({ w: lerp(0.79, 0.75, u), yb: 1.42, yt: 1.62 }), 3.5, 24, 28, 3.6), paintMat);
    body.add(lowerMesh, cabinMesh, roofMesh);
    for (const sx of [-1, 1]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.58, 0.14), paintMat); b.position.set(sx * 0.745, 1.2, -0.42); body.add(b);
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.56, 0.2), paintMat); c.position.set(sx * 0.73, 1.2, -1.2); c.rotation.x = -0.35; body.add(c);
      const a = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.62, 0.1), paintMat); a.position.set(sx * 0.7, 1.19, 0.52); a.rotation.x = 0.62; body.add(a);
      const belt = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 2.3), chromeMat); belt.position.set(sx * 0.875, 0.98, -0.35); body.add(belt);
      const mir = new THREE.Mesh(superBody(-0.09, 0.09, () => ({ w: 0.12, yb: -0.07, yt: 0.07 }), 3, 8, 12, 3), paintMat);
      mir.position.set(sx * 0.92, 1.02, 0.55); body.add(mir);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.18), chromeMat); handle.position.set(sx * 0.88, 0.9, -0.25); body.add(handle);
    }
    for (const sx of [-0.36, 0.36]) {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.14), interiorMat); seat.position.set(sx, 1.08, -0.55); seat.rotation.x = -0.15; body.add(seat);
    }
    const rearSeat = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.16), interiorMat); rearSeat.position.set(0, 1.05, -1.15); body.add(rearSeat);
    const steer = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 6, 18), trimMat); steer.position.set(-0.36, 1.15, 0.28); steer.rotation.x = -0.9; body.add(steer);
    const dash = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.14, 0.3), trimMat); dash.position.set(0, 1.0, 0.45); body.add(dash);
    const bumper = (z) => { const m = new THREE.Mesh(superBody(-0.11, 0.11, () => ({ w: 0.86, yb: -0.08, yt: 0.08 }), 4, 8, 24, 3), chromeMat); m.position.set(0, 0.36, z); return m; };
    body.add(bumper(1.86), bumper(-1.86));
    const headGeo = new THREE.SphereGeometry(0.15, 18, 12); headGeo.scale(1, 1, 0.45);
    const bezelGeo = new THREE.TorusGeometry(0.155, 0.028, 8, 22);
    for (const sx of [-0.55, 0.55]) {
      const hl = new THREE.Mesh(headGeo, headMat); hl.position.set(sx, 0.72, 1.8); body.add(hl);
      const bz = new THREE.Mesh(bezelGeo, chromeMat); bz.position.set(sx, 0.72, 1.82); body.add(bz);
      const tl = new THREE.Mesh(superBody(-0.03, 0.03, () => ({ w: 0.14, yb: -0.08, yt: 0.08 }), 3, 4, 16, 2), tailMat); tl.position.set(sx, 0.8, -1.86); body.add(tl);
    }
    const grille = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 6, 20, Math.PI), chromeMat); grille.position.set(0, 0.62, 1.86); grille.rotation.z = Math.PI; body.add(grille);
    const plateGeo = new THREE.PlaneGeometry(0.46, 0.15);
    const pf = new THREE.Mesh(plateGeo, plateMat); pf.position.set(0, 0.44, 1.99); body.add(pf);
    const pr = new THREE.Mesh(plateGeo, plateMat); pr.position.set(0, 0.5, -1.99); pr.rotation.y = Math.PI; body.add(pr);
    for (const [x, z] of [[0.86, 1.2], [-0.86, 1.2], [0.86, -1.2], [-0.86, -1.2]]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.06, 8, 20, Math.PI), trimMat);
      arch.position.set(x, 0.34, z); arch.rotation.y = Math.PI / 2; body.add(arch);
    }
    const tireGeo = new THREE.TorusGeometry(0.245, 0.1, 12, 26); tireGeo.rotateY(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.16, 20); rimGeo.rotateZ(Math.PI / 2);
    const capGeo = new THREE.SphereGeometry(0.07, 10, 8); capGeo.scale(0.6, 1, 1);
    const spokeGeo = new THREE.BoxGeometry(0.02, 0.32, 0.045);
    const wheels = [], steerPivots = [];
    for (const [x, z, front] of [[0.8, 1.2, true], [-0.8, 1.2, true], [0.8, -1.2, false], [-0.8, -1.2, false]]) {
      const pivot = new THREE.Group(); pivot.position.set(x, 0.34, z);
      const wh = new THREE.Group();
      const tire = new THREE.Mesh(tireGeo, tireMat), rim = new THREE.Mesh(rimGeo, chromeMat);
      tire.castShadow = true;
      wh.add(tire, rim);
      const cap = new THREE.Mesh(capGeo, chromeMat); cap.position.x = x > 0 ? 0.08 : -0.08; wh.add(cap);
      for (let sIdx = 0; sIdx < 5; sIdx++) {
        const sp = new THREE.Mesh(spokeGeo, trimMat); sp.position.x = x > 0 ? 0.082 : -0.082; sp.rotation.x = sIdx * Math.PI / 5; wh.add(sp);
      }
      pivot.add(wh); g.add(pivot);
      wheels.push(wh);
      if (front) steerPivots.push(pivot);
    }
    body.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const head = new THREE.SpotLight(0xfff0d2, 0, 80, 0.5, 0.55, 1.3);
    head.position.set(0, 0.75, 1.9);
    head.target.position.set(0, -0.6, 22);
    g.add(head, head.target);
    const glows = [];
    for (const sx of [-0.55, 0.55]) {
      const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff0d0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      gl.position.set(sx, 0.72, 1.95); gl.scale.set(0.9, 0.9, 1);
      g.add(gl); glows.push(gl);
    }
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 4.4), new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03;
    g.add(blob);
    return { group: g, body, paintMat, headMat, tailMat, wheels, steerPivots, head, glows };
  }
  const carViz = buildCar();
  scene.add(carViz.group);

  // ---------- partikel: salju & kunang-kunang ----------
  const SNOW_N = isTouch ? 900 : 1700;
  const snowGeo = new THREE.BufferGeometry();
  const snowPos = new Float32Array(SNOW_N * 3);
  (function () { const r = K.mulberry32(5); for (let i = 0; i < SNOW_N; i++) { snowPos[i * 3] = (r() - 0.5) * 90; snowPos[i * 3 + 1] = r() * 40; snowPos[i * 3 + 2] = (r() - 0.5) * 90; } })();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const snowMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.22, transparent: true, opacity: 0, depthWrite: false, map: glowTex });
  const snow = new THREE.Points(snowGeo, snowMat);
  snow.frustumCulled = false;
  scene.add(snow);
  const FF_N = 90;
  const ffGeo = new THREE.BufferGeometry();
  const ffPos = new Float32Array(FF_N * 3), ffSeed = new Float32Array(FF_N * 3);
  (function () { const r = K.mulberry32(9); for (let i = 0; i < FF_N * 3; i++) ffSeed[i] = r(); })();
  ffGeo.setAttribute("position", new THREE.BufferAttribute(ffPos, 3));
  const ffMat = new THREE.PointsMaterial({ color: 0xd8ff7a, size: 0.5, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, map: glowTex });
  const fireflies = new THREE.Points(ffGeo, ffMat);
  fireflies.frustumCulled = false;
  scene.add(fireflies);

  // ---------- pengaman shader ----------
  // Bila ada shader yang gagal dikompilasi di perangkat ini: matikan shader buatan sendiri, pasca-proses, langit & gunung shader.
  function enterSafeShaders() {
    if (safeShaders) return;
    safeShaders = true;
    for (const m of hooked) { m.onBeforeCompile = function () {}; m.customProgramCacheKey = () => "kt-safe"; m.needsUpdate = true; }
    scene.environment = null;
    renderer.toneMapping = THREE.NeutralToneMapping || THREE.ACESFilmicToneMapping;
    skyDome.visible = false; mountains.visible = false;
    scene.background = new THREE.Color(scene.fog.color);
    post.dispose();
  }
  if (renderer.debug) renderer.debug.onShaderError = function () { console.warn("Kelok Tenang: shader gagal, beralih ke mode aman"); enterSafeShaders(); };

  // ---------- audio: radio dengan lagu buatan kode ----------
  const audio = (function () {
    let ctx = null, master, musicBus, reverb, revSend, engineOsc, engineGain, engineLP, windGain, windBP, roughGain, noiseBuf;
    let station = clamp(store.get("station", 0) | 0, -1, 2);
    let muted = !!store.get("muted", false);
    let stBus = null, nextBeat = 0, beat = 0;
    const rng = K.mulberry32(seed ^ 0xbeef);
    const STATIONS = [
      {
        name: "Teh Sore FM", bpm: 72, bar: 4,
        chords: [{ r: 38, v: [53, 57, 60, 64] }, { r: 43, v: [53, 57, 59, 64] }, { r: 36, v: [52, 55, 59, 62] }, { r: 45, v: [52, 55, 60, 64] }],
        scale: [65, 67, 69, 72, 74, 76, 79]
      },
      {
        name: "Kotak Musik Nenek", bpm: 80, bar: 3,
        chords: [{ r: 48, v: [60, 64, 67] }, { r: 45, v: [60, 64, 69] }, { r: 41, v: [60, 65, 69] }, { r: 43, v: [59, 62, 67] }],
        scale: [72, 74, 76, 79, 81, 84]
      },
      {
        name: "Ombak Malam", bpm: 54, bar: 4,
        chords: [{ r: 40, v: [56, 59, 63, 66] }, { r: 37, v: [56, 59, 63, 64] }, { r: 33, v: [56, 59, 61, 64] }, { r: 35, v: [54, 59, 61, 64] }],
        scale: [64, 66, 68, 71, 73, 76, 78]
      }
    ];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    function env(gainNode, t, peak, attack, decayTo, decayTime, release) {
      const gp = gainNode.gain;
      gp.setValueAtTime(0.0001, t);
      gp.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
      gp.exponentialRampToValueAtTime(Math.max(decayTo, 0.0001), t + attack + decayTime);
      gp.exponentialRampToValueAtTime(0.0001, t + attack + decayTime + release);
    }
    function osc(type, freq, t, stop, dest, detune) {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (detune) o.detune.setValueAtTime(detune, t);
      o.connect(dest); o.start(t); o.stop(stop);
      return o;
    }
    function keys(m, t, dur, vel, dest) {
      const g = ctx.createGain(); g.connect(dest);
      env(g, t, 0.09 * vel, 0.006, 0.03 * vel, dur * 0.6, 0.9);
      const end = t + dur * 0.6 + 1.0;
      osc("sine", mtof(m), t, end, g);
      const g2 = ctx.createGain(); g2.gain.value = 0.22; g2.connect(g);
      osc("sine", mtof(m) * 2, t, end, g2);
      const g3 = ctx.createGain(); g3.gain.value = 0.12; g3.connect(g);
      osc("triangle", mtof(m), t, end, g3, 5);
    }
    function pad(m, t, dur, vel, dest) {
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 900; f.Q.value = 0.4;
      const g = ctx.createGain(); f.connect(g); g.connect(dest);
      const gp = g.gain;
      gp.setValueAtTime(0.0001, t);
      gp.linearRampToValueAtTime(0.03 * vel, t + 1.4);
      gp.setValueAtTime(0.03 * vel, t + Math.max(1.5, dur));
      gp.linearRampToValueAtTime(0.0001, t + dur + 2.0);
      const end = t + dur + 2.1;
      osc("sawtooth", mtof(m), t, end, f, -7);
      osc("sawtooth", mtof(m), t, end, f, 7);
    }
    function bell(m, t, vel, dest, box) {
      const g = ctx.createGain(); g.connect(dest);
      env(g, t, 0.07 * vel, 0.004, 0.01 * vel, box ? 0.5 : 1.0, box ? 0.5 : 1.4);
      const end = t + (box ? 1.1 : 2.5);
      osc("sine", mtof(m), t, end, g);
      const g2 = ctx.createGain(); g2.gain.value = box ? 0.35 : 0.25; g2.connect(g);
      osc("sine", mtof(m) * (box ? 4 : 2.76), t, end, g2);
    }
    function bass(m, t, dur, vel, dest) {
      const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 320;
      const g = ctx.createGain(); f.connect(g); g.connect(dest);
      env(g, t, 0.16 * vel, 0.02, 0.09 * vel, dur, 0.4);
      osc("triangle", mtof(m), t, t + dur + 0.5, f);
    }
    function kick(t, vel, dest) {
      const g = ctx.createGain(); g.connect(dest);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * vel, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      o.connect(g); o.start(t); o.stop(t + 0.4);
    }
    function hat(t, vel, dest) {
      const src = ctx.createBufferSource(); src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 7000;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03 * vel, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      src.connect(f); f.connect(g); g.connect(dest);
      src.start(t, Math.random() * 1.5); src.stop(t + 0.08);
    }
    function makeNoise(seconds) {
      const b = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return b;
    }
    function makeImpulse(seconds) {
      const len = Math.floor(ctx.sampleRate * seconds);
      const b = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      return b;
    }
    function ambience(bus, idx) {
      if (idx === 0) {
        const len = ctx.sampleRate * 3;
        const b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.02 + (Math.random() < 0.0004 ? (Math.random() - 0.5) * 0.9 : 0);
        const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 2500; f.Q.value = 0.5;
        const g = ctx.createGain(); g.gain.value = 0.35;
        src.connect(f); f.connect(g); g.connect(bus); src.start();
        return [src];
      }
      if (idx === 2) {
        const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 420;
        const g = ctx.createGain(); g.gain.value = 0.02;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09;
        const lg = ctx.createGain(); lg.gain.value = 0.018;
        lfo.connect(lg); lg.connect(g.gain);
        src.connect(f); f.connect(g); g.connect(bus); src.start(); lfo.start();
        return [src, lfo];
      }
      return [];
    }
    function setStation(idx) {
      station = idx;
      store.set("station", idx);
      if (!ctx) return;
      const now = ctx.currentTime;
      if (stBus) {
        const old = stBus;
        old.gain.gain.cancelScheduledValues(now);
        old.gain.gain.setValueAtTime(old.gain.gain.value, now);
        old.gain.gain.linearRampToValueAtTime(0.0001, now + 0.6);
        setTimeout(() => { try { old.extra.forEach((n) => n.stop()); old.gain.disconnect(); } catch (e) { /* sudah berhenti */ } }, 900);
        stBus = null;
      }
      if (idx < 0) return;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(1, now + 0.8);
      g.connect(musicBus);
      stBus = { gain: g, extra: ambience(g, idx) };
      beat = 0;
      nextBeat = now + 0.15;
    }
    function scheduleBeat(st, idx, b, t, spb) {
      const dest = stBus.gain;
      const bar = Math.floor(b / st.bar), pos = b % st.bar;
      if (idx === 0) {
        const ch = st.chords[bar % st.chords.length];
        const swing = spb * 0.58;
        if (pos === 0) {
          ch.v.forEach((m, i) => keys(m, t + i * 0.014, spb * 1.6, 0.8, dest));
          bass(ch.r, t, spb * 1.4, 0.9, dest);
          kick(t, 0.9, dest);
        }
        if (pos === 2) {
          ch.v.slice(1).forEach((m, i) => keys(m, t + swing + i * 0.012, spb * 0.9, 0.5, dest));
          kick(t, 0.6, dest);
          bass(ch.r + 7, t + swing, spb * 0.8, 0.7, dest);
        }
        hat(t, pos % 2 ? 0.9 : 0.55, dest);
        hat(t + swing, 0.4, dest);
        if (rng() < 0.32) keys(st.scale[Math.floor(rng() * st.scale.length)], t + (rng() < 0.5 ? 0 : swing), spb * 0.6, 0.55, dest);
      } else if (idx === 1) {
        const ch = st.chords[bar % st.chords.length];
        const arp = [0, 1, 2, 1, 2, 1];
        for (let h = 0; h < 2; h++) bell(ch.v[arp[(pos * 2 + h) % arp.length]] + 12, t + h * spb / 2, 0.75, dest, true);
        if (pos === 0) {
          ch.v.forEach((m) => pad(m, t, spb * st.bar - 0.6, 0.55, dest));
          bass(ch.r, t, spb * 2, 0.55, dest);
          if (rng() < 0.6) bell(st.scale[Math.floor(rng() * st.scale.length)] + 12, t + spb, 0.55, dest, true);
        }
      } else {
        const ch = st.chords[Math.floor(bar / 2) % st.chords.length];
        if (pos === 0 && bar % 2 === 0) {
          ch.v.forEach((m) => pad(m, t, spb * st.bar * 2 - 1, 0.85, dest));
          bass(ch.r, t, spb * st.bar * 2 - 1.5, 0.6, dest);
        }
        if (rng() < 0.3) bell(st.scale[Math.floor(rng() * st.scale.length)], t + (rng() < 0.5 ? 0 : spb / 2), 0.7, dest, false);
      }
    }
    function init() {
      if (ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      noiseBuf = makeNoise(2);
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = 0.85;
      const tone = ctx.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 5200;
      musicBus.connect(tone); tone.connect(master);
      reverb = ctx.createConvolver(); reverb.buffer = makeImpulse(2.8);
      revSend = ctx.createGain(); revSend.gain.value = 0.45;
      tone.connect(revSend); revSend.connect(reverb); reverb.connect(master);
      engineLP = ctx.createBiquadFilter(); engineLP.type = "lowpass"; engineLP.frequency.value = 200;
      engineGain = ctx.createGain(); engineGain.gain.value = 0;
      engineOsc = ctx.createOscillator(); engineOsc.type = "sawtooth"; engineOsc.frequency.value = 38;
      engineOsc.connect(engineLP); engineLP.connect(engineGain); engineGain.connect(master); engineOsc.start();
      const wind = ctx.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
      windBP = ctx.createBiquadFilter(); windBP.type = "bandpass"; windBP.frequency.value = 500; windBP.Q.value = 0.6;
      windGain = ctx.createGain(); windGain.gain.value = 0;
      wind.connect(windBP); windBP.connect(windGain); windGain.connect(master); wind.start();
      const rough = ctx.createBufferSource(); rough.buffer = noiseBuf; rough.loop = true;
      const roughLP = ctx.createBiquadFilter(); roughLP.type = "lowpass"; roughLP.frequency.value = 160;
      roughGain = ctx.createGain(); roughGain.gain.value = 0;
      rough.connect(roughLP); roughLP.connect(roughGain); roughGain.connect(master); rough.start();
      setStation(station);
    }
    function update(speed, offroad) {
      if (!ctx) return;
      const now = ctx.currentTime;
      if (stBus && station >= 0) {
        const st = STATIONS[station], spb = 60 / st.bpm;
        if (nextBeat < now) nextBeat = now + 0.05;
        while (nextBeat < now + 0.35) {
          scheduleBeat(st, station, beat, nextBeat, spb);
          beat++; nextBeat += spb;
        }
      }
      const v = speed;
      engineOsc.frequency.setTargetAtTime(34 + v * 2.1, now, 0.2);
      engineLP.frequency.setTargetAtTime(160 + v * 9, now, 0.2);
      engineGain.gain.setTargetAtTime(v > 0.3 ? 0.012 + v * 0.0009 : 0.006, now, 0.3);
      windBP.frequency.setTargetAtTime(380 + v * 22, now, 0.3);
      windGain.gain.setTargetAtTime(v * v * 0.00004, now, 0.3);
      roughGain.gain.setTargetAtTime(offroad ? Math.min(0.12, v * 0.008) : 0, now, 0.15);
    }
    return {
      init, update,
      get ready() { return !!ctx; },
      get stationName() { return station < 0 ? "Radio mati" : STATIONS[station].name; },
      get muted() { return muted; },
      nextStation() { setStation(station >= STATIONS.length - 1 ? -1 : station + 1); return this.stationName; },
      setMuted(m) {
        muted = m; store.set("muted", m);
        if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05);
      },
      suspend() { if (ctx && ctx.state === "running") ctx.suspend(); },
      resume() { if (ctx && ctx.state === "suspended") ctx.resume(); },
      STATIONS
    };
  })();

  // ---------- masukan ----------
  const keysDown = new Set();
  const touchDown = new Set();
  const input = { steer: 0, throttle: 0, brake: 0 };
  function readInput(dt) {
    const L = keysDown.has("ArrowLeft") || keysDown.has("KeyA") || touchDown.has("left");
    const R = keysDown.has("ArrowRight") || keysDown.has("KeyD") || touchDown.has("right");
    const U = keysDown.has("ArrowUp") || keysDown.has("KeyW") || touchDown.has("gas");
    const D = keysDown.has("ArrowDown") || keysDown.has("KeyS") || touchDown.has("brake");
    const target = (R ? 1 : 0) - (L ? 1 : 0);
    input.steer += clamp(target - input.steer, -dt * 3.5, dt * 3.5);
    if (!L && !R && Math.abs(input.steer) < 0.04) input.steer = 0;
    input.throttle = car.cruise ? 0 : U ? 1 : 0;
    input.brake = car.cruise ? 0 : D ? 1 : 0;
  }
  function toggleCruise() {
    car.cruise = !car.cruise;
    if (car.cruise) {
      car.cruiseV = car.v > 6 ? Math.round(car.v * 3.6 / 5) * 5 / 3.6 : K.CRUISE_DEFAULT;
      toast("Cruise menyala " + Math.round(car.cruiseV * 3.6) + " km/j. Duduk manis saja.");
    } else toast("Cruise mati. Menyetir sendiri.");
  }
  function adjustCruise(dir) {
    car.cruiseV = clamp(car.cruiseV + dir * 5 / 3.6, 20 / 3.6, 100 / 3.6);
    toast("Cruise " + Math.round(car.cruiseV * 3.6) + " km/j");
  }
  function nextPaint() { setPaint((state.paint + 1) % PAINTS.length); toast("Cat: " + PAINTS[state.paint].name); }
  function setPaint(i) {
    state.paint = i; store.set("paint", i);
    carViz.paintMat.color.set(PAINTS[i].hex);
    document.querySelectorAll(".swatch").forEach((el) => el.classList.toggle("on", +el.dataset.i === i));
  }
  function nextCam() { state.camMode = (state.camMode + 1) % 3; store.set("cam", state.camMode); cine.timer = 0; toast("Kamera: " + CAM_NAMES[state.camMode]); }
  function nextRadio() { audio.init(); const n = audio.nextStation(); $("radioName").textContent = n; toast("📻 " + n); }
  function toggleSound() { audio.init(); audio.setMuted(!audio.muted); updateSoundBtn(); toast(audio.muted ? "Suara mati" : "Suara menyala"); }
  function updateSoundBtn() { $("btnSound").textContent = audio.muted ? "🔇" : "🔊"; }
  function toggleHud() { state.hud = !state.hud; document.body.classList.toggle("zen", !state.hud); }

  // ---------- kualitas grafis ----------
  const perf = {
    acc: 0, n: 0, grace: 3,
    reset() { this.acc = 0; this.n = 0; this.grace = 3; },
    // turunkan kualitas otomatis bila rata-rata 3 detik di bawah ±26 fps
    sample(dt) {
      if (!state.started || state.paused || qualityPref !== "auto" || qLevel === 0) return;
      if (this.grace > 0) { this.grace -= dt; return; }
      this.acc += dt; this.n++;
      if (this.acc >= 3) {
        const avg = this.acc / this.n;
        this.acc = 0; this.n = 0;
        if (avg > 0.038) applyQuality(qLevel - 1, "Grafis diturunkan ke " + QUALITY[qLevel - 1].name + " supaya lancar");
      }
    }
  };
  function applyQuality(level, reason) {
    qLevel = clamp(level, 0, 2);
    Q = QUALITY[qLevel];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.dpr));
    onResize();
    const wantShadow = Q.shadow > 0;
    if (sun.castShadow !== wantShadow || (wantShadow && sun.shadow.mapSize.x !== Q.shadow)) {
      sun.castShadow = wantShadow;
      if (wantShadow) { sun.shadow.mapSize.set(Q.shadow, Q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    }
    if (!Q.post) post.dispose();
    renderer.toneMapping = Q.post && !safeShaders ? THREE.NoToneMapping : (THREE.NeutralToneMapping || THREE.ACESFilmicToneMapping);
    for (const m of [terrainMat, propFlat, propSmooth, roadMat, grassMat, petalMat, stemMat]) m.needsUpdate = true;
    updateEnv(true);
    tileCheckTimer = 0;
    updateQualityLabel();
    perf.reset();
    if (reason) toast(reason);
  }
  function updateQualityLabel() {
    const el = $("quality");
    if (el) el.textContent = "Grafis: " + (qualityPref === "auto" ? "Otomatis (" + Q.name + ")" : Q.name);
  }
  function cycleQuality() {
    const order = ["auto", 2, 1, 0];
    qualityPref = order[(order.indexOf(qualityPref) + 1) % order.length];
    store.set("quality", qualityPref);
    applyQuality(qualityPref === "auto" ? (isTouch ? 1 : 2) : qualityPref);
  }

  window.addEventListener("keydown", (e) => {
    if (e.repeat && !/^Arrow|^Key[WASD]$/.test(e.code)) return;
    if (!state.started || state.paused) {
      if ((e.code === "Enter" || e.code === "Space") && !e.repeat) { e.preventDefault(); startGame(); }
      if (e.code === "Escape" && state.started) resume();
      return;
    }
    const c = e.code;
    if (c === "Space" || c === "KeyC") { e.preventDefault(); toggleCruise(); return; }
    if (c === "KeyR") return nextRadio();
    if (c === "KeyP") return nextPaint();
    if (c === "KeyV") return nextCam();
    if (c === "KeyM") return toggleSound();
    if (c === "KeyH") return toggleHud();
    if (c === "KeyG") { cycleQuality(); toast($("quality").textContent); return; }
    if (c === "Escape") return pause();
    if (/^Arrow/.test(c)) e.preventDefault();
    if (car.cruise && !e.repeat && (c === "ArrowUp" || c === "KeyW")) adjustCruise(1);
    if (car.cruise && !e.repeat && (c === "ArrowDown" || c === "KeyS")) adjustCruise(-1);
    keysDown.add(c);
  });
  window.addEventListener("keyup", (e) => keysDown.delete(e.code));
  window.addEventListener("blur", () => { keysDown.clear(); touchDown.clear(); });

  document.querySelectorAll("[data-k]").forEach((el) => {
    const k = el.dataset.k;
    const down = (e) => {
      e.preventDefault();
      audio.init();
      if (car.cruise && (k === "gas" || k === "brake")) { adjustCruise(k === "gas" ? 1 : -1); return; }
      touchDown.add(k); el.classList.add("held");
      if (el.setPointerCapture && e.pointerId != null) { try { el.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ } }
    };
    const up = (e) => { e.preventDefault(); touchDown.delete(k); el.classList.remove("held"); };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("lostpointercapture", up);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
  });
  const on = (id, fn) => $(id).addEventListener("click", (e) => { e.preventDefault(); fn(); if (e.currentTarget && e.currentTarget.blur) e.currentTarget.blur(); });
  on("btnRadio", nextRadio);
  on("btnPaint", nextPaint);
  on("btnCam", nextCam);
  on("btnSound", toggleSound);
  on("btnMenu", pause);
  on("tCruise", () => { audio.init(); toggleCruise(); });
  on("start", startGame);
  on("quality", cycleQuality);

  const sw = $("swatches");
  PAINTS.forEach((p, i) => {
    const b = document.createElement("button");
    b.className = "swatch" + (i === state.paint ? " on" : "");
    b.dataset.i = i;
    b.style.background = p.hex;
    b.title = p.name;
    b.setAttribute("aria-label", "Cat " + p.name);
    b.addEventListener("click", () => { setPaint(i); $("paintName").textContent = p.name; });
    sw.appendChild(b);
  });
  $("paintName").textContent = PAINTS[state.paint].name;
  $("radioName").textContent = audio.stationName;
  updateSoundBtn();
  if (isTouch) document.body.classList.add("touch");
  if (typeof location !== "undefined" && /[?&]embed=1(&|$)/.test(location.search || "")) document.body.classList.add("embed");

  function startGame() {
    audio.init();
    audio.resume();
    $("menu").classList.add("hidden");
    if (!state.started) {
      state.started = true;
      car.cruise = isTouch;
      if (!isTouch) car.v = Math.min(car.v, 12);
      toast(isTouch ? "Cruise menyala. Ketuk ◀ ▶ untuk menyetir." : "↑ untuk gas, Spasi untuk cruise");
      if (state.camMode === 2) cine.timer = 0;
      perf.reset();
    }
    state.paused = false;
    $("start").textContent = "Lanjut jalan";
  }
  function pause() { state.paused = true; $("menu").classList.remove("hidden"); keysDown.clear(); touchDown.clear(); }
  function resume() { startGame(); }

  let toastTimer = null;
  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
  }
  let bannerTimer = null;
  function banner(msg) {
    const el = $("banner");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => el.classList.remove("show"), 3200);
  }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) audio.suspend(); else if (state.started && !state.paused) audio.resume();
  });
  const drawSize = new THREE.Vector2();
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 66 : 52;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", onResize);
  onResize();

  // ---------- kamera ----------
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), heading: 0, init: false };
  const cine = { timer: 0, shot: 0, fixed: new THREE.Vector3() };
  const carPos = new THREE.Vector3(), fwd = new THREE.Vector3(), rightV = new THREE.Vector3(), desired = new THREE.Vector3(), lookT = new THREE.Vector3();
  const P = {};
  function wrapAngle(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

  function updateCamera(dt, heading) {
    cam.heading += wrapAngle(heading - cam.heading) * (1 - Math.exp(-dt * 3));
    const h = cam.heading;
    fwd.set(Math.sin(h), 0, Math.cos(h));
    rightV.set(-Math.cos(h), 0, Math.sin(h));
    const mode = state.started ? state.camMode : 2;
    let snap = !cam.init;
    if (mode === 0 || mode === 1) {
      const back = mode === 0 ? 6.4 : 4.3, up = mode === 0 ? 2.1 : 1.45;
      desired.copy(carPos).addScaledVector(fwd, -back); desired.y += up;
      lookT.copy(carPos).addScaledVector(fwd, mode === 0 ? 9 : 10); lookT.y += mode === 0 ? 1.15 : 1.0;
    } else {
      cine.timer -= dt;
      if (cine.timer <= 0) {
        cine.shot = (cine.shot + 1) % 4;
        cine.timer = 7.5;
        snap = true;
        if (cine.shot === 0) {
          road.at(car.s + 75, P);
          const side = (Math.floor(car.s / 100) & 1) ? 1 : -1;
          const lat = side * 9.5;
          cine.fixed.set(P.x - Math.cos(P.th) * lat, 0, P.z + Math.sin(P.th) * lat);
          cine.fixed.y = Math.max(P.y + 1.6, K.terrainHeight(road, cine.fixed.x, cine.fixed.z) + 1.3);
        }
      }
      if (cine.shot === 0) { desired.copy(cine.fixed); lookT.copy(carPos); lookT.y += 0.8; }
      else if (cine.shot === 1) { desired.copy(carPos).addScaledVector(fwd, -24).addScaledVector(rightV, 9); desired.y += 13; lookT.copy(carPos).addScaledVector(fwd, 12); }
      else if (cine.shot === 2) { desired.copy(carPos).addScaledVector(rightV, 5.5).addScaledVector(fwd, -1.5); desired.y += 0.9; lookT.copy(carPos).addScaledVector(fwd, 2); lookT.y += 0.7; }
      else { desired.copy(carPos).addScaledVector(fwd, 8).addScaledVector(rightV, -1.5); desired.y += 1.2; lookT.copy(carPos); lookT.y += 0.9; }
    }
    if (snap) { cam.pos.copy(desired); cam.look.copy(lookT); cam.init = true; }
    else {
      const f = mode === 2 && cine.shot === 0 ? 1 : 1 - Math.exp(-dt * (mode === 1 ? 7 : 4.5));
      cam.pos.lerp(desired, f);
      cam.look.lerp(lookT, 1 - Math.exp(-dt * 8));
    }
    const ground = K.terrainHeight(road, cam.pos.x, cam.pos.z) + 1.0;
    if (cam.pos.y < ground) cam.pos.y = ground;
    camera.position.copy(cam.pos);
    camera.lookAt(cam.look);
  }

  // ---------- langit & waktu per bingkai ----------
  const skyState = K.skyAt(0);
  const sunDir = new THREE.Vector3(), moonDir = new THREE.Vector3(), lightDir = new THREE.Vector3();
  const SUN_AZ = 0.28, MOON_AZ = -0.75, MOON_EL = 0.62;
  const snowFog = new THREE.Color(0xdde7f4);
  const cTop = new THREE.Color(), cHor = new THREE.Color(), cSun = new THREE.Color(), cFog = new THREE.Color();
  const seaDay = new THREE.Color(0x2a7ea8), seaNight = new THREE.Color(0x0c1f3c), seaTmp = new THREE.Color();
  const MT = [new THREE.Color(0x5b7a6c), new THREE.Color(0x6e8290), new THREE.Color(0x9aa7c0)];
  const mtTmp = new THREE.Color(), mtBase = new THREE.Color();
  function setSRGB(c, arr) { c.setRGB(arr[0], arr[1], arr[2], THREE.SRGBColorSpace); return c; }
  function updateSky(dt, wNear) {
    state.t = (state.t + dt / state.dayLength) % 1;
    const S = K.skyAt(state.t, skyState);
    const el = S.el * Math.PI / 180;
    sunDir.set(Math.sin(SUN_AZ) * Math.cos(el), Math.sin(el), Math.cos(SUN_AZ) * Math.cos(el));
    moonDir.set(Math.sin(MOON_AZ) * Math.cos(MOON_EL), Math.sin(MOON_EL), Math.cos(MOON_AZ) * Math.cos(MOON_EL));
    setSRGB(cTop, S.top); setSRGB(cHor, S.hor); setSRGB(cSun, S.sun);
    skyUniforms.top.value.copy(cTop);
    skyUniforms.hor.value.copy(cHor);
    skyUniforms.sunCol.value.copy(cSun);
    skyUniforms.sunDir.value.copy(sunDir);
    skyUniforms.moonDir.value.copy(moonDir);
    skyUniforms.sunVis.value = smoothstep(-4, 1.5, S.el);
    skyUniforms.night.value = S.night;
    cFog.copy(cHor).lerp(cTop, 0.18);
    cFog.lerp(snowFog, 0.4 * wNear[2] * (1 - S.night));
    scene.fog.color.copy(cFog);
    if (scene.background && scene.background.isColor) scene.background.copy(cFog);
    scene.fog.near = 40 + 50 * (1 - wNear[2]);
    scene.fog.far = Q.far * (0.92 - 0.18 * wNear[2]);
    const sunUp = V2.copy(sunDir); sunUp.y = Math.max(sunUp.y, 0.12); sunUp.normalize();
    lightDir.copy(sunUp).lerp(moonDir, smoothstep(0.35, 0.9, S.night)).normalize();
    sun.color.copy(cSun);
    sun.intensity = S.sI * 1.08;
    setSRGB(hemi.color, S.hs); setSRGB(hemi.groundColor, S.hg);
    hemi.intensity = S.hI * 1.45;
    starMat.opacity = smoothstep(0.35, 0.95, S.night);
    moon.material.opacity = smoothstep(0.3, 0.8, S.night);
    moonHalo.material.opacity = 0.35 * smoothstep(0.3, 0.8, S.night);
    moon.position.copy(moonDir).multiplyScalar(1000);
    moonHalo.position.copy(moon.position).multiplyScalar(0.99);
    const cc = setSRGB(tmpColor, S.cloud);
    for (const c of clouds) {
      c.userData.a += c.userData.speed * dt * 0.1;
      c.position.x = Math.sin(c.userData.a) * c.userData.d;
      c.position.z = Math.cos(c.userData.a) * c.userData.d;
      c.material.color.copy(cc);
      c.material.opacity = 0.85 - 0.35 * S.night;
    }
    // pegunungan: warna bioma dicampur kabut, lapis makin jauh makin pudar
    mtBase.setRGB(0, 0, 0);
    for (let b = 0; b < 3; b++) { mtBase.r += MT[b].r * wNear[b]; mtBase.g += MT[b].g * wNear[b]; mtBase.b += MT[b].b * wNear[b]; }
    mtTmp.copy(mtBase).lerp(cFog, 0.38); mtUniforms.colA.value.copy(mtTmp).multiplyScalar(lerp(1, 0.45, S.night));
    mtTmp.copy(mtBase).lerp(cFog, 0.58); mtUniforms.colB.value.copy(mtTmp).multiplyScalar(lerp(1, 0.55, S.night));
    mtTmp.copy(mtBase).lerp(cFog, 0.76); mtUniforms.colC.value.copy(mtTmp).multiplyScalar(lerp(1, 0.65, S.night));
    mtUniforms.haze.value.copy(cFog);
    mtUniforms.snowCap.value = 0.25 + 0.75 * wNear[2];
    mtUniforms.night.value = S.night;
    seaTmp.copy(seaDay).lerp(seaNight, S.night).lerp(cHor, 0.2 * (1 - S.night));
    seaMat.color.copy(seaTmp);
    const lampsOn = smoothstep(0.25, 0.6, S.night);
    windowMat.emissiveIntensity = lampsOn * 1.6;
    reflectorMat.emissiveIntensity = 0.1 + lampsOn * 1.6;
    lineMat.emissive.setScalar(0.02 + 0.05 * lampsOn);
    carViz.head.intensity = lampsOn * 70;
    carViz.headMat.emissiveIntensity = 0.3 + lampsOn * 3;
    carViz.tailMat.emissiveIntensity = 0.25 + lampsOn * 2 + (input.brake > 0 ? 2 : 0);
    for (const g of carViz.glows) g.material.opacity = lampsOn * 0.9;
    beamMat.opacity = lampsOn * 0.16;
    post.comp.uniforms.warmth.value = 0.35 * (1 - S.night);
    post.comp.uniforms.bloom.value = 0.3 + 0.25 * S.night;
    return S;
  }

  // ---------- bingkai ----------
  const wNear = [1, 0, 0];
  let last = performance.now(), hudTimer = 0, lastTrim = 0;
  function frame(now) {
    const dtRaw = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const dt = state.paused ? 0 : dtRaw;
    state.time += dt;
    globalU.uTime.value = state.time;
    perf.sample(dtRaw);

    if (dt > 0) {
      readInput(dt);
      if (!state.started) { car.cruise = true; car.cruiseV = 14; }
      const sub = dt > 1 / 45 ? 2 : 1;
      for (let i = 0; i < sub; i++) K.stepCar(car, input, road, dt / sub);
    }
    road.ensure(car.s + Q.far * 2 + 400);
    if (car.s - lastTrim > 200) { road.trim(car.s - 1500); lastTrim = car.s; }
    road.biome(car.s, wNear);

    road.at(car.s, P);
    const rx = -Math.cos(P.th), rz = Math.sin(P.th);
    carPos.set(P.x + rx * car.lat, P.y, P.z + rz * car.lat);
    if (Math.abs(car.lat) > K.ROAD_HALF + 0.9) {
      const th = K.terrainHeight(road, carPos.x, carPos.z) + 0.02;
      carPos.y = lerp(P.y, Math.max(th, P.y - 1.5), smoothstep(K.ROAD_HALF + 0.9, K.ROAD_HALF + 2.5, Math.abs(car.lat)));
    }
    const heading = P.th + car.psi;
    const roadTh = P.th, roadY = P.y;
    const g = carViz.group;
    g.position.copy(carPos);
    g.rotation.order = "YXZ";
    g.rotation.y = heading;
    g.rotation.x = -Math.atan(P.grade) * Math.cos(car.psi);
    const roll = clamp(car.v * car.yawRate * 0.012, -0.06, 0.06);
    carViz.body.rotation.z = lerp(carViz.body.rotation.z, roll, 1 - Math.exp(-dt * 5));
    carViz.body.rotation.x = lerp(carViz.body.rotation.x, clamp(-car.accel * 0.006, -0.03, 0.03), 1 - Math.exp(-dt * 4));
    carViz.body.position.y = car.offroad ? Math.sin(state.time * 31) * 0.012 * Math.min(1, car.v / 8) : Math.sin(state.time * 9) * 0.004 * Math.min(1, car.v / 10);
    const spin = car.v * dt / 0.34;
    for (const w of carViz.wheels) w.rotation.x += spin;
    for (const p of carViz.steerPivots) p.rotation.y = car.delta * 2.2;

    updateChunks(car.s);
    const budget = state.started ? 5 : 9, tWork = performance.now();
    const did = runChunkJobs(budget, tWork);
    updateTiles(dt || 0.016, carPos.x, carPos.z, budget, tWork, did);
    const S = updateSky(dt, wNear);

    updateCamera(dtRaw, heading);
    sky.position.copy(camera.position);
    mountains.position.set(camera.position.x, lerp(mountains.position.y, roadY * 0.5, 0.02), camera.position.z);
    mtUniforms.seaDir.value.set(Math.cos(roadTh), -Math.sin(roadTh));
    mtUniforms.coast.value = lerp(mtUniforms.coast.value, wNear[1], 0.02);
    const cellW = 3000 / SEA_SEG;
    let coastNear = 0;
    for (const ds of [-300, 0, 300, 600]) coastNear = Math.max(coastNear, road.biome(car.s + ds)[1]);
    sea.visible = coastNear > 0.02;
    if (sea.visible) {
      sea.position.x = Math.round(camera.position.x / cellW) * cellW;
      sea.position.z = Math.round(camera.position.z / cellW) * cellW;
      const arr = seaGeo.attributes.position.array, tt = state.time;
      for (let i = 0; i < arr.length; i += 3) {
        const wx = seaBase[i] + sea.position.x, wz = seaBase[i + 2] + sea.position.z;
        arr[i + 1] = Math.sin(wx * 0.045 + tt * 0.9) * 0.35 + Math.sin(wz * 0.06 - tt * 0.7) * 0.3;
      }
      seaGeo.attributes.position.needsUpdate = true;
      seaGeo.computeVertexNormals();
    }
    sun.position.copy(carPos).addScaledVector(lightDir, 150);
    sun.target.position.copy(carPos);
    for (const b of lighthouses) b.rotation.y += dt * 0.6;
    for (const b of balloons) {
      if (b.userData.s < car.s - 250) placeBalloon(b, car.s);
      b.userData.s += dt * 0.6;
      b.userData.lat += dt * b.userData.drift;
      road.at(b.userData.s, P);
      b.position.set(P.x - Math.cos(P.th) * b.userData.lat, P.y + b.userData.h + Math.sin(state.time * 0.3 + b.userData.lat) * 1.5, P.z + Math.sin(P.th) * b.userData.lat);
      b.rotation.y += dt * 0.05;
    }
    snowMat.opacity = 0.9 * smoothstep(0.3, 0.9, wNear[2]);
    snow.visible = snowMat.opacity > 0.01;
    if (snow.visible) {
      snow.position.set(camera.position.x, camera.position.y - 14, camera.position.z);
      for (let i = 0; i < SNOW_N; i++) {
        let y = snowPos[i * 3 + 1] - dt * (2.2 + (i % 7) * 0.2);
        if (y < 0) y += 40;
        snowPos[i * 3 + 1] = y;
        snowPos[i * 3] += Math.sin(state.time * 0.7 + i) * dt * 0.4;
      }
      snowGeo.attributes.position.needsUpdate = true;
    }
    ffMat.opacity = 0.95 * smoothstep(0.5, 0.95, S.night) * smoothstep(0.4, 0.9, wNear[0]);
    fireflies.visible = ffMat.opacity > 0.01;
    if (fireflies.visible) {
      for (let i = 0; i < FF_N; i++) {
        const a = ffSeed[i * 3], b = ffSeed[i * 3 + 1], c = ffSeed[i * 3 + 2];
        const lat = (a < 0.5 ? -1 : 1) * (7 + b * 28);
        road.at(car.s + c * 160 - 40, P);
        ffPos[i * 3] = P.x - Math.cos(P.th) * lat + Math.sin(state.time * (0.6 + a) + i) * 1.2;
        ffPos[i * 3 + 1] = P.y + 0.6 + b * 2 + Math.sin(state.time * (1.1 + c) + i * 2) * 0.4;
        ffPos[i * 3 + 2] = P.z + Math.sin(P.th) * lat + Math.cos(state.time * (0.5 + b) + i) * 1.2;
      }
      ffGeo.attributes.position.needsUpdate = true;
    }

    audio.update(state.paused ? 0 : car.v, car.offroad);
    hudTimer -= dtRaw;
    if (hudTimer <= 0) {
      hudTimer = 0.12;
      $("speed").textContent = Math.round(car.v * 3.6);
      const badge = $("cruiseBadge");
      badge.textContent = car.cruise ? "CRUISE " + Math.round(car.cruiseV * 3.6) : "MANUAL";
      badge.classList.toggle("on", car.cruise);
      $("tCruise").classList.toggle("on", car.cruise);
      $("odo").textContent = (car.odo / 1000).toFixed(1).replace(".", ",") + " km";
      $("tod").textContent = S.label;
      const bi = road.biomeIndexAt(car.s);
      if (bi !== state.biome) {
        $("biome").textContent = K.BIOME_NAMES[bi];
        if (state.biome >= 0 && state.started) banner(K.BIOME_NAMES[bi]);
        state.biome = bi;
        envTimer = 0;
      }
    }

    updateEnv(false);
    if (Q.post && !safeShaders) {
      renderer.getDrawingBufferSize(drawSize);
      post.render(scene, camera, drawSize.x, drawSize.y);
    } else {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    }
    if (!TEST) requestAnimationFrame(frame);
  }

  applyQuality(qLevel);
  updateChunks(car.s);
  runChunkJobs(isTouch ? 250 : 500, performance.now());
  road.at(car.s, P);
  updateTiles(0.016, P.x, P.z, isTouch ? 150 : 300);
  if (TEST) TEST.hooks = { frame, state, car, road, tiles, chunks, audio, startGame, pause, nextRadio, nextPaint, nextCam, toggleCruise, toggleSound, keysDown, touchDown, lighthouses, scene, applyQuality, enterSafeShaders, cycleQuality, get quality() { return qLevel; } };
  else requestAnimationFrame((t) => { last = t; frame(t); });
})();
