/* Benteng Awan: dunia three.js, model, efek, kamera, masukan, suara, tampilan. */
(function () {
  "use strict";
  const C = window.BA;
  const THREE = window.THREE;
  const TEST = window.__BA_TEST__ || null;
  const $ = (id) => document.getElementById(id);
  const hyp = (a, b) => Math.sqrt(a * a + b * b);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const qs = (typeof location !== "undefined" && location.search) || "";
  const EMBED = /[?&]embed=1\b/.test(qs);
  if (EMBED) document.body.classList.add("embed");
  const TOUCH = (navigator.maxTouchPoints || 0) > 0;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* abaikan */ } }
  };
  const rand = C.mulberry((TEST && TEST.seed) || (1 + Math.floor(Math.random() * 1e6)));

  // ---------- kualitas ----------
  const QNAMES = ["Hemat", "Sedang", "Tinggi"];
  let qAuto = store.get("bentengQuality") == null || store.get("bentengQuality") === "auto";
  let quality = qAuto ? (TOUCH ? 1 : 2) : clamp(parseInt(store.get("bentengQuality"), 10) || 0, 0, 2);
  const Q = () => ({
    dpr: [1, 1.5, 2][quality],
    shadows: quality >= 1,
    shadowSize: quality >= 2 ? 2048 : 1024,
    parts: [450, 1000, 1700][quality],
    tufts: [0, 1600, 3800][quality],
    puffs: [16, 30, 46][quality]
  });
  const texSize = 1024;

  // ---------- renderer ----------
  const canvas = $("scene");
  let renderer;
  try {
    renderer = TEST ? TEST.renderer(canvas) : new THREE.WebGLRenderer({ canvas, antialias: quality > 0, powerPreference: "high-performance" });
  } catch (e) {
    $("noGL").style.display = "flex";
    return;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = Q().shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let safeMode = false;
  if (renderer.debug) renderer.debug.onShaderError = function () { if (!safeMode) setTimeout(enterSafe, 0); };

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(0xd6ebff, 70, 260);
  scene.fog = fog;
  scene.background = new THREE.Color(0xd6ebff);
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.5, 1500);
  const uTime = { value: 0 };

  // ---------- langit per pulau ----------
  const SKIES = [
    { top: 0x3b82e0, hor: 0xd4ecff, low: 0xf2f7ff, sun: [0.55, 0.62, 0.42], sunCol: 0xfff1d2, sunI: 2.7, hemiS: 0xcfe6ff, hemiG: 0x6f8f5a, hemiI: 0.9, fog: 0xd6ebff, cloud: 0xffffff, cloudSh: 0xa9c3e6, exp: 1.0 },
    { top: 0x4466b8, hor: 0xffcf98, low: 0xffe4c6, sun: [-0.62, 0.36, 0.5], sunCol: 0xffc585, sunI: 2.6, hemiS: 0xffdcba, hemiG: 0x7a6a48, hemiI: 0.85, fog: 0xf3cfa8, cloud: 0xfff0dd, cloudSh: 0xd39a86, exp: 1.02 },
    { top: 0x1f2656, hor: 0x9a72ae, low: 0x77659a, sun: [0.32, 0.5, -0.6], sunCol: 0xffc0dc, sunI: 2.0, hemiS: 0xa696da, hemiG: 0x3b3a5a, hemiI: 1.0, fog: 0x86739f, cloud: 0xd0c4e6, cloudSh: 0x54497e, exp: 1.12, storm: true }
  ];
  const NOISE = `
    float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float n2(vec2 x){ vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
    float fbm2(vec2 p){ return 0.5 * n2(p) + 0.28 * n2(p * 2.07 + 5.3) + 0.14 * n2(p * 4.13 + 1.7) + 0.08 * n2(p * 8.3 + 9.1); }
  `;
  const skyU = {
    uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uLow: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uFlash: { value: 0 }
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.9999; }`,
    fragmentShader: `uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uFlash; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float y = d.y;
        vec3 c = y > 0.0 ? mix(uHor, uTop, pow(clamp(y, 0.0, 1.0), 0.6)) : mix(uHor, uLow, clamp(-y * 3.0, 0.0, 1.0));
        float s = max(dot(d, normalize(uSun)), 0.0);
        c += uSunCol * (pow(s, 700.0) * 5.0 + pow(s, 12.0) * 0.32 + pow(s, 3.0) * 0.1);
        c += vec3(0.75, 0.7, 1.0) * uFlash * (0.4 + 0.6 * smoothstep(-0.1, 0.4, y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(0xcfe6ff, 0x6f8f5a, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d2, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Q().shadowSize, Q().shadowSize);
  const sc = sun.shadow.camera;
  sc.left = -24; sc.right = 24; sc.top = 24; sc.bottom = -24; sc.near = 5; sc.far = 160;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035;
  scene.add(sun); scene.add(sun.target);

  // lautan awan di bawah pulau
  const cloudU = { uTime, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uSun: skyU.uSun, uSunCol: skyU.uSunCol };
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: cloudU, fog: false,
    vertexShader: `varying vec3 vW; varying float vD; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: NOISE + `uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform vec3 uFog; uniform vec3 uSun; uniform vec3 uSunCol; varying vec3 vW; varying float vD;
      void main(){ vec2 p = vW.xz * 0.018;
        float n = fbm2(p + vec2(uTime * 0.006, uTime * 0.003)) * 0.65 + fbm2(p * 2.6 - vec2(uTime * 0.01, 0.0)) * 0.35;
        float lit = smoothstep(0.32, 0.78, n);
        vec3 c = mix(uB, uA, lit);
        c += uSunCol * pow(lit, 3.0) * 0.12 * max(uSun.y, 0.0);
        c = mix(c, uFog, smoothstep(80.0, 520.0, vD) * 0.9);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const cloudSea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600, 1, 1), cloudMat);
  cloudSea.rotation.x = -Math.PI / 2; cloudSea.position.y = -22;
  scene.add(cloudSea);

  // gumpalan awan (papan menghadap kamera, satu draw call)
  const puffMat = new THREE.ShaderMaterial({
    uniforms: { uTime, uA: cloudU.uA, uB: cloudU.uB, uFog: cloudU.uFog },
    transparent: true, depthWrite: false, fog: false,
    vertexShader: `attribute float aSeed; varying vec2 vUv; varying float vSeed; varying float vD;
      void main(){ vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float s = length(instanceMatrix[0].xyz);
        c.xy += position.xy * s * vec2(1.6, 1.0);
        vUv = uv; vSeed = aSeed; vD = length(c.xyz); gl_Position = projectionMatrix * c; }`,
    fragmentShader: NOISE + `uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform vec3 uFog; varying vec2 vUv; varying float vSeed; varying float vD;
      void main(){ vec2 q = (vUv - 0.5) * vec2(1.6, 1.0) * 2.0;
        float n = fbm2(q * 1.6 + vSeed * 17.0 + uTime * 0.02);
        float d = length(q * vec2(0.72, 1.15)) - n * 0.55;
        float a = smoothstep(0.78, 0.18, d);
        if (a < 0.01) discard;
        vec3 c = mix(uB, uA, clamp(vUv.y * 0.9 + n * 0.5, 0.0, 1.0));
        c = mix(c, uFog, smoothstep(60.0, 420.0, vD) * 0.85);
        gl_FragColor = vec4(c, a * 0.92);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const PUFF_N = 46;
  const puffGeo = new THREE.PlaneGeometry(1, 1);
  const puffSeed = new Float32Array(PUFF_N);
  for (let i = 0; i < PUFF_N; i++) puffSeed[i] = rand();
  puffGeo.setAttribute("aSeed", new THREE.InstancedBufferAttribute(puffSeed, 1));
  const puffs = new THREE.InstancedMesh(puffGeo, puffMat, PUFF_N);
  puffs.frustumCulled = false; puffs.renderOrder = 1;
  const puffData = [];
  for (let i = 0; i < PUFF_N; i++) {
    const a = rand() * Math.PI * 2, r = 30 + rand() * 170;
    const low = i % 3 !== 0;
    puffData.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, y: low ? -19 + rand() * 9 : 6 + rand() * 30, s: low ? 14 + rand() * 20 : 9 + rand() * 16, v: 0.3 + rand() * 0.6 });
  }
  scene.add(puffs);

  // lingkungan pantul dari langit
  function buildEnv() {
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      const s2 = new THREE.Scene();
      s2.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), skyMat));
      const rt = pm.fromScene(s2, 0.04);
      if (scene.environment) scene.environment.dispose();
      scene.environment = rt.texture;
      scene.environmentIntensity = 0.5;
      pm.dispose();
    } catch (e) { scene.environment = null; }
  }

  let skyI = -1;
  function setSky(i) {
    const S = SKIES[i];
    skyI = i;
    skyU.uTop.value.set(S.top); skyU.uHor.value.set(S.hor); skyU.uLow.value.set(S.low);
    skyU.uSun.value.set(S.sun[0], S.sun[1], S.sun[2]).normalize();
    skyU.uSunCol.value.set(S.sunCol);
    cloudU.uA.value.set(S.cloud); cloudU.uB.value.set(S.cloudSh); cloudU.uFog.value.set(S.fog);
    fog.color.set(S.fog); scene.background.set(S.fog);
    hemi.color.set(S.hemiS); hemi.groundColor.set(S.hemiG); hemi.intensity = S.hemiI;
    sun.color.set(S.sunCol); sun.intensity = S.sunI;
    sun.position.copy(skyU.uSun.value).multiplyScalar(70);
    renderer.toneMappingExposure = S.exp;
    buildEnv();
  }

  // ---------- pembuat model (warna per titik, digabung) ----------
  const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v3 = new THREE.Vector3(), _s3 = new THREE.Vector3(), _c = new THREE.Color();
  function Parts() { this.list = []; }
  Parts.prototype.add = function (geo, color, x, y, z, rx, ry, rz, sx, sy, sz) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    _e.set(rx || 0, ry || 0, rz || 0);
    _q.setFromEuler(_e);
    _m4.compose(_v3.set(x || 0, y || 0, z || 0), _q, _s3.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz));
    g.applyMatrix4(_m4);
    _c.set(color);
    const n = g.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(g.attributes)) if (k !== "position" && k !== "normal" && k !== "color") g.deleteAttribute(k);
    this.list.push(g);
    return this;
  };
  Parts.prototype.box = function (w, h, d, c, x, y, z, ry, rx, rz) { return this.add(new THREE.BoxGeometry(w, h, d), c, x, y, z, rx, ry, rz); };
  Parts.prototype.cyl = function (rt, rb, h, sg, c, x, y, z, rx, ry, rz) { return this.add(new THREE.CylinderGeometry(rt, rb, h, sg), c, x, y, z, rx, ry, rz); };
  Parts.prototype.sph = function (r, c, x, y, z, sx, sy, sz, det) { return this.add(new THREE.IcosahedronGeometry(r, det == null ? (r >= 0.3 ? 1 : 0) : det), c, x, y, z, 0, 0, 0, sx, sy, sz); };
  Parts.prototype.cone = function (r, h, sg, c, x, y, z, rx, ry, rz) { return this.add(new THREE.ConeGeometry(r, h, sg), c, x, y, z, rx, ry, rz); };
  Parts.prototype.torus = function (R, t, c, x, y, z, rx, ry, rz, arc, seg) { return this.add(new THREE.TorusGeometry(R, t, 6, seg || 18, arc || Math.PI * 2), c, x, y, z, rx, ry, rz); };
  Parts.prototype.oct = function (r, c, x, y, z, sx, sy, sz, ry) { return this.add(new THREE.OctahedronGeometry(r, 0), c, x, y, z, 0, ry || 0, 0, sx, sy, sz); };
  Parts.prototype.merge = function () {
    let n = 0;
    for (const g of this.list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    for (const g of this.list) {
      if (!g.attributes.normal) g.computeVertexNormals();
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      col.set(g.attributes.color.array, o * 3);
      o += g.attributes.position.count;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    out.setAttribute("color", new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  };
  const P = () => new Parts();

  // bahan bersama
  const MAT = {
    vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 }),
    vcFlat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.0, flatShading: true }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.78 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    jelly: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.0, transparent: true, opacity: 0.86, emissive: 0x1d5a26, emissiveIntensity: 0.6 }),
    ice: new THREE.MeshStandardMaterial({ color: 0xbfeaff, roughness: 0.08, metalness: 0.1, emissive: 0x4fb8ff, emissiveIntensity: 0.75, transparent: true, opacity: 0.9, flatShading: true }),
    orb: new THREE.MeshStandardMaterial({ color: 0xfff2b0, roughness: 0.2, emissive: 0xffd45a, emissiveIntensity: 2.2 }),
    coreGem: new THREE.MeshStandardMaterial({ color: 0x9ff4ff, roughness: 0.06, metalness: 0.15, emissive: 0x38d6ff, emissiveIntensity: 1.5, transparent: true, opacity: 0.93, flatShading: true }),
    ghost: new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.38, depthWrite: false })
  };
  for (const k in MAT) MAT[k].userData.shared = true;

  // ---------- lukis tanah pulau (DataTexture, tanpa canvas) ----------
  function vnoise(seed) {
    // tabel acak 256x256: jauh lebih cepat daripada hash per panggilan
    const r = C.mulberry(seed * 7919 + 17), T = new Float32Array(65536);
    for (let i = 0; i < 65536; i++) T[i] = r();
    const h = (x, y) => T[((y & 255) << 8) | (x & 255)];
    const f = (x, y) => {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      const a = T[((iy & 255) << 8) | (ix & 255)], b = T[((iy & 255) << 8) | ((ix + 1) & 255)], c = T[(((iy + 1) & 255) << 8) | (ix & 255)], d = T[(((iy + 1) & 255) << 8) | ((ix + 1) & 255)];
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
    f.h = h;
    return f;
  }
  const PAL = [
    { g1: [0.36, 0.62, 0.22], g2: [0.50, 0.74, 0.28], g3: [0.62, 0.80, 0.34], dirt: [0.74, 0.60, 0.42], stone: [0.78, 0.74, 0.66], mortar: [0.46, 0.40, 0.32], rim: [0.42, 0.33, 0.22] },
    { g1: [0.50, 0.60, 0.22], g2: [0.64, 0.70, 0.27], g3: [0.78, 0.74, 0.36], dirt: [0.82, 0.66, 0.46], stone: [0.86, 0.76, 0.60], mortar: [0.52, 0.40, 0.30], rim: [0.50, 0.36, 0.24] },
    { g1: [0.25, 0.48, 0.38], g2: [0.34, 0.58, 0.44], g3: [0.46, 0.66, 0.52], dirt: [0.52, 0.50, 0.60], stone: [0.66, 0.64, 0.74], mortar: [0.30, 0.28, 0.38], rim: [0.32, 0.28, 0.36] }
  ];
  const FLOWER = [[0.98, 0.98, 0.92], [1.0, 0.86, 0.32], [0.98, 0.56, 0.72], [0.70, 0.56, 0.98]];
  function paintIsland(def, PR, S, W, pond) {
    const pal = PAL[def.sky];
    const nz = vnoise(def.seed * 13 + 1);
    const data = new Uint8Array(S * S * 4);
    const half = C.PATH_HALF;
    // medan jarak ke jalan pada kisi kasar, lalu diinterpolasi
    const G = Math.max(128, S >> 2), dist = new Float32Array((G + 1) * (G + 1));
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
      const x = (i / G) * 2 * W - W, z = (j / G) * 2 * W - W;
      let d = 1e9;
      for (const p of PR.paths) d = Math.min(d, C.distToPath(p, x, z));
      dist[j * (G + 1) + i] = d;
    }
    const dAt = (x, z) => {
      const fx = (x + W) / (2 * W) * G, fz = (z + W) / (2 * W) * G;
      const i = clamp(Math.floor(fx), 0, G - 1), j = clamp(Math.floor(fz), 0, G - 1), tx = fx - i, tz = fz - j;
      const a = dist[j * (G + 1) + i], b = dist[j * (G + 1) + i + 1], c = dist[(j + 1) * (G + 1) + i], d = dist[(j + 1) * (G + 1) + i + 1];
      return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
    };
    const h = nz.h;
    const pads = PR.pads;
    for (let j = 0; j < S; j++) {
      const z = ((j + 0.5) / S) * 2 * W - W;
      for (let i = 0; i < S; i++) {
        const x = ((i + 0.5) / S) * 2 * W - W;
        const r2 = x * x + z * z;
        const n1 = nz(x * 0.35, z * 0.35), n2 = nz(x * 1.3 + 40, z * 1.3), n3 = h(i * 7 + (j >> 3), j * 3 + (i >> 4));
        let cr, cg, cb;
        // rumput
        const t = clamp(n1 * 1.3 - 0.15 + (n2 - 0.5) * 0.4, 0, 1);
        const gA = t < 0.5 ? pal.g1 : pal.g2, gB = t < 0.5 ? pal.g2 : pal.g3, tt = t < 0.5 ? t * 2 : t * 2 - 1;
        cr = gA[0] + (gB[0] - gA[0]) * tt; cg = gA[1] + (gB[1] - gA[1]) * tt; cb = gA[2] + (gB[2] - gA[2]) * tt;
        const fine = 0.9 + n3 * 0.2;
        cr *= fine; cg *= fine; cb *= fine;
        // bunga kecil
        const fxc = Math.floor(x * 2.6), fzc = Math.floor(z * 2.6), fh = h(fxc, fzc);
        if (fh < 0.05) {
          const ox = (fxc + 0.5 + (h(fxc + 7, fzc) - 0.5) * 0.6) / 2.6, oz = (fzc + 0.5 + (h(fxc, fzc + 7) - 0.5) * 0.6) / 2.6;
          if ((x - ox) * (x - ox) + (z - oz) * (z - oz) < 0.0049) { const F = FLOWER[Math.floor(fh * 80) % 4]; cr = F[0]; cg = F[1]; cb = F[2]; }
        }
        // jalan batu
        const dp = dAt(x, z) + (n2 - 0.5) * 0.3;
        if (dp < half + 0.45) {
          if (dp < half) {
            const cs = 0.42, gx = x / cs, gz = z / cs, ix = Math.floor(gx), iz = Math.floor(gz);
            let f1 = 9, f2 = 9, fid = 0;
            for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
              const px = ix + a + h(ix + a, iz + b), pz = iz + b + h(iz + b + 31, ix + a + 17);
              const dd = Math.sqrt((gx - px) * (gx - px) + (gz - pz) * (gz - pz));
              if (dd < f1) { f2 = f1; f1 = dd; fid = h(ix + a + 5, iz + b + 9); } else if (dd < f2) f2 = dd;
            }
            const edge = clamp((f2 - f1) / 0.16, 0, 1);
            const sv = 0.82 + fid * 0.3;
            const sr = pal.stone[0] * sv, sg = pal.stone[1] * sv, sb = pal.stone[2] * sv;
            const k = edge * (0.9 + n3 * 0.1);
            const br = (pal.dirt[0] + (pal.mortar[0] - pal.dirt[0]) * 0.5);
            cr = br + (sr - br) * k; cg = (pal.dirt[1] + (pal.mortar[1] - pal.dirt[1]) * 0.5) + (sg - (pal.dirt[1] + (pal.mortar[1] - pal.dirt[1]) * 0.5)) * k; cb = (pal.dirt[2] + (pal.mortar[2] - pal.dirt[2]) * 0.5) + (sb - (pal.dirt[2] + (pal.mortar[2] - pal.dirt[2]) * 0.5)) * k;
            // tepi jalan lebih gelap
            const e2 = clamp((half - dp) / 0.25, 0, 1);
            cr = pal.dirt[0] * 0.8 + (cr - pal.dirt[0] * 0.8) * e2; cg = pal.dirt[1] * 0.8 + (cg - pal.dirt[1] * 0.8) * e2; cb = pal.dirt[2] * 0.8 + (cb - pal.dirt[2] * 0.8) * e2;
          } else {
            const k = 1 - (dp - half) / 0.45;
            cr = cr * (1 - k * 0.55) + pal.dirt[0] * 0.55 * k * 0.8; cg = cg * (1 - k * 0.55) + pal.dirt[1] * 0.55 * k * 0.8; cb = cb * (1 - k * 0.55) + pal.dirt[2] * 0.55 * k * 0.8;
          }
        }
        // kolam kecil di dekat air terjun
        if (pond && Math.abs(x - pond.x) < 4 && Math.abs(z - pond.z) < 4) {
          const dw = hyp(x - pond.x, z - pond.z) + (n2 - 0.5) * 0.25;
          if (dw < pond.r + 0.25) {
            if (dw < pond.r) { const k = dw / pond.r; cr = 0.22 + k * 0.2; cg = 0.52 + k * 0.18; cb = 0.72 + k * 0.08; }
            else { cr *= 0.75; cg *= 0.72; cb *= 0.65; }
          }
          // aliran ke tepi
          const sx = pond.ex - pond.x, sz = pond.ez - pond.z, sl = hyp(sx, sz);
          let tt2 = ((x - pond.x) * sx + (z - pond.z) * sz) / (sl * sl); tt2 = clamp(tt2, 0, 1.2);
          const ds = hyp(x - pond.x - sx * tt2, z - pond.z - sz * tt2) + (n3 - 0.5) * 0.06;
          if (tt2 > 0.2 && ds < 0.34) { cr = 0.3; cg = 0.6; cb = 0.78; }
        }
        // tepi pulau
        if (r2 > (def.R + 0.3) * (def.R + 0.3)) { const r = Math.sqrt(r2), k = clamp((r - def.R - 0.3) / 1.6, 0, 1); cr += (pal.rim[0] - cr) * k * 0.6; cg += (pal.rim[1] - cg) * k * 0.6; cb += (pal.rim[2] - cb) * k * 0.6; }
        const o = (j * S + i) * 4;
        data[o] = clamp(cr, 0, 1) * 255; data[o + 1] = clamp(cg, 0, 1) * 255; data[o + 2] = clamp(cb, 0, 1) * 255; data[o + 3] = 255;
      }
    }
    // bayangan lembut di sekitar pijakan (hanya piksel di dekatnya)
    const px = S / (2 * W);
    for (const p of pads) {
      const i0 = Math.max(0, Math.floor((p.x - 1.8 + W) * px)), i1 = Math.min(S - 1, Math.ceil((p.x + 1.8 + W) * px));
      const j0 = Math.max(0, Math.floor((p.z - 1.8 + W) * px)), j1 = Math.min(S - 1, Math.ceil((p.z + 1.8 + W) * px));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const d = hyp((i + 0.5) / px - W - p.x, (j + 0.5) / px - W - p.z);
        if (d < 1.7 && d > 1.0) { const k = 1 - (1.7 - d) / 0.7 * 0.28, o = (j * S + i) * 4; data[o] *= k; data[o + 1] *= k; data[o + 2] *= k; }
      }
    }
    const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4);
    tex.needsUpdate = true;
    return tex;
  }

  // ---------- pulau ----------
  let isl = null; // { idx, def, PR, group, ... }
  const ROCK = [
    [0x8a6a48, 0x9a948a, 0x77716c, 0x56535c],
    [0x9a6a44, 0xb98a62, 0x9a6e52, 0x6d4f45],
    [0x5d5268, 0x7a7390, 0x5d5878, 0x3a3650]
  ];
  function rimR(def, a) {
    return def.R + 1.5 + Math.sin(a * 3 + def.seed) * 0.55 + Math.sin(a * 7 + def.seed * 2) * 0.35 + Math.sin(a * 13) * 0.15;
  }
  function disposeGroup(g) {
    g.traverse((o) => {
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.material && !o.material.userData.shared) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
    });
  }

  function findWaterfall(def, PR) {
    let best = null;
    for (let k = 0; k < 72; k++) {
      const a = (k / 72) * Math.PI * 2, rr = def.R - 1.6;
      const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      let dp = 1e9;
      for (const p of PR.paths) dp = Math.min(dp, C.distToPath(p, x, z));
      let dd = 1e9;
      for (const p of PR.pads) dd = Math.min(dd, hyp(p.x - x, p.z - z));
      for (const q of PR.portals) dd = Math.min(dd, hyp(q[0] - x, q[1] - z) * 0.7);
      dd = Math.min(dd, hyp(PR.core[0] - x, PR.core[1] - z));
      const s = Math.min(dp - 2.4, dd - 2.2);
      if (!best || s > best.s) best = { s, a, x, z };
    }
    if (best.s < 0) return null;
    const er = rimR(def, best.a) - 0.2;
    return { a: best.a, x: best.x, z: best.z, r: 1.0, ex: Math.cos(best.a) * er, ez: Math.sin(best.a) * er };
  }

  function buildIsland(idx) {
    if (isl && isl.idx === idx) return;
    if (isl) { scene.remove(isl.group); disposeGroup(isl.group); }
    const def = C.ISLANDS[idx], PR = C.prepIsland(def);
    const group = new THREE.Group();
    const W = def.R + 3.2;
    const lr = C.mulberry(def.seed * 7 + 3);
    setSky(def.sky);
    const pond = findWaterfall(def, PR);

    // permukaan atas
    const NS = 120, NR = 26;
    const pos = [], uv = [], idxs = [];
    pos.push(0, 0, 0); uv.push(0.5, 0.5);
    for (let r = 1; r <= NR; r++) {
      for (let s = 0; s < NS; s++) {
        const a = (s / NS) * Math.PI * 2, er = rimR(def, a), rr = (r / NR) * er;
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
        let y = 0;
        if (rr > def.R - 0.2) y = -0.22 * clamp((rr - def.R + 0.2) / (er - def.R + 0.2), 0, 1) + Math.sin(a * 9) * 0.04;
        pos.push(x, y, z); uv.push((x + W) / (2 * W), (z + W) / (2 * W));
      }
    }
    for (let s = 0; s < NS; s++) idxs.push(0, 1 + ((s + 1) % NS), 1 + s);
    for (let r = 1; r < NR; r++) for (let s = 0; s < NS; s++) {
      const a = 1 + (r - 1) * NS + s, b = 1 + (r - 1) * NS + ((s + 1) % NS), c = 1 + r * NS + s, d = 1 + r * NS + ((s + 1) % NS);
      idxs.push(a, b, d, a, d, c);
    }
    const topGeo = new THREE.BufferGeometry();
    topGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    topGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    topGeo.setIndex(idxs);
    topGeo.computeVertexNormals();
    const topTex = paintIsland(def, PR, texSize, W, pond);
    const top = new THREE.Mesh(topGeo, new THREE.MeshStandardMaterial({ map: topTex, roughness: 0.94, metalness: 0 }));
    top.receiveShadow = true;
    group.add(top);

    // bibir rumput dan batu bagian bawah
    const rc = ROCK[def.sky];
    const nz = vnoise(def.seed + 77);
    const ROWS = 14, SEG = 64, depth = def.R * 0.95;
    const upos = [], ucol = [];
    const ring = [];
    for (let r = 0; r <= ROWS; r++) {
      const t = r / ROWS, row = [];
      for (let s = 0; s < SEG; s++) {
        const a = (s / SEG) * Math.PI * 2;
        const er = rimR(def, a);
        let rad, y;
        if (r === 0) { rad = er; y = -0.22; }
        else if (r === 1) { rad = er * 1.01; y = -0.75; }
        else {
          const k = (r - 1) / (ROWS - 1);
          rad = er * Math.pow(1 - k, 1.15) * (0.92 + nz(a * 3, k * 4) * 0.22) + 0.2;
          y = -0.75 - k * depth - (nz(a * 5 + 9, k * 2) - 0.5) * 2.2 * k;
        }
        row.push([Math.cos(a) * rad, y, Math.sin(a) * rad]);
      }
      ring.push(row);
    }
    const colAt = (r, y) => {
      if (r === 0) return new THREE.Color(PAL[def.sky].g1[0] * 0.75, PAL[def.sky].g1[1] * 0.75, PAL[def.sky].g1[2] * 0.75);
      const k = clamp(-y / depth, 0, 1);
      const band = Math.floor(-y * 0.9) % 2 === 0 ? 1 : 0.9;
      const a = new THREE.Color(k < 0.15 ? rc[0] : k < 0.5 ? rc[1] : k < 0.8 ? rc[2] : rc[3]);
      return a.multiplyScalar(band);
    };
    const tip = [0, -0.75 - depth - 1.5, 0];
    for (let r = 0; r <= ROWS; r++) for (let s = 0; s < SEG; s++) {
      const s2 = (s + 1) % SEG;
      const a = ring[r][s], b = ring[r][s2];
      const c = r < ROWS ? ring[r + 1][s] : tip, d = r < ROWS ? ring[r + 1][s2] : tip;
      const tris = r < ROWS ? [a, b, c, b, d, c] : [a, b, c];
      for (let q = 0; q < tris.length; q += 3) {
        const yc = (tris[q][1] + tris[q + 1][1] + tris[q + 2][1]) / 3;
        const col = colAt(r, yc);
        for (let w = 0; w < 3; w++) { upos.push(tris[q + w][0], tris[q + w][1], tris[q + w][2]); ucol.push(col.r, col.g, col.b); }
      }
    }
    const underGeo = new THREE.BufferGeometry();
    underGeo.setAttribute("position", new THREE.Float32BufferAttribute(upos, 3));
    underGeo.setAttribute("color", new THREE.Float32BufferAttribute(ucol, 3));
    underGeo.computeVertexNormals();
    const under = new THREE.Mesh(underGeo, MAT.vcFlat);
    group.add(under);

    // akar dan batu melayang di bawah
    {
      const p = P();
      for (let i = 0; i < 26; i++) {
        const a = lr() * Math.PI * 2, er = rimR(def, a) - 0.3 - lr() * 1.5;
        const len = 0.8 + lr() * 2.6;
        p.cone(0.06 + lr() * 0.06, len, 4, i % 3 ? 0x5b4a33 : 0x5e8a3a, Math.cos(a) * er, -0.7 - len / 2, Math.sin(a) * er, Math.PI, 0, 0);
      }
      const roots = new THREE.Mesh(p.merge(), MAT.vc);
      group.add(roots);
      const chunks = [];
      for (let i = 0; i < 5; i++) {
        const q = P();
        const s = 0.6 + lr() * 1.3;
        q.sph(s, rc[1 + (i % 3)], 0, 0, 0, 1, 0.8 + lr() * 0.5, 1, 0);
        q.cyl(s * 0.9, s * 0.7, 0.2, 7, 0x5e8a3a, 0, s * 0.62, 0);
        const m = new THREE.Mesh(q.merge(), MAT.vcFlat);
        const a = lr() * Math.PI * 2, r = def.R * (0.6 + lr() * 0.7);
        m.position.set(Math.cos(a) * r, -6 - lr() * 9, Math.sin(a) * r);
        m.userData.base = m.position.y; m.userData.ph = lr() * 6;
        group.add(m); chunks.push(m);
      }
      group.userData.chunks = chunks;
    }

    // air terjun
    let falls = null;
    if (pond) {
      const fu = { uTime };
      const fallMat = new THREE.ShaderMaterial({
        uniforms: fu, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: NOISE + `uniform float uTime; varying vec2 vUv;
          void main(){ float y = vUv.y; float n = fbm2(vec2(vUv.x * 6.0, y * 3.0 + uTime * 1.6));
            float streak = fbm2(vec2(vUv.x * 14.0, y * 0.8 + uTime * 0.9));
            vec3 c = mix(vec3(0.42, 0.72, 0.92), vec3(0.95, 0.98, 1.0), smoothstep(0.45, 0.8, n * 0.6 + streak * 0.5));
            float a = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x) * smoothstep(0.0, 0.35, y) * (0.55 + 0.4 * n);
            gl_FragColor = vec4(c, a);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      });
      const FH = 15, fg = new THREE.PlaneGeometry(1.1, FH, 1, 24);
      const fp = fg.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const y = fp.getY(i), k = (FH / 2 - y) / FH; // 0 di atas, 1 di bawah
        fp.setY(i, -k * FH);
        fp.setZ(i, Math.pow(k, 0.5) * 2.2 + k * 0.6);
        fp.setX(i, fp.getX(i) * (1 + k * 1.6));
      }
      fg.computeVertexNormals();
      falls = new THREE.Mesh(fg, fallMat);
      falls.position.set(pond.ex, -0.05, pond.ez);
      falls.rotation.y = Math.atan2(Math.cos(pond.a), Math.sin(pond.a));
      falls.renderOrder = 2;
      group.add(falls);
      // permukaan kolam berkilau
      const pondMat = new THREE.MeshStandardMaterial({ color: 0x5fb6e0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.55 });
      const pm = new THREE.Mesh(new THREE.CircleGeometry(pond.r + 0.1, 28), pondMat);
      pm.rotation.x = -Math.PI / 2; pm.position.set(pond.x, 0.03, pond.z);
      group.add(pm);
      const rock = P();
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + 0.3; rock.sph(0.22 + lr() * 0.15, rc[1], pond.x + Math.cos(a) * (pond.r + 0.15), 0.08, pond.z + Math.sin(a) * (pond.r + 0.15), 1, 0.6, 1, 0); }
      const rm = new THREE.Mesh(rock.merge(), MAT.vcFlat); rm.castShadow = true; group.add(rm);
    }

    // pijakan batu
    const padGeo = (() => {
      const p = P();
      p.cyl(1.02, 1.12, 0.3, 10, 0x9d978d, 0, 0.15, 0);
      p.cyl(0.92, 1.0, 0.08, 10, 0xb9b2a5, 0, 0.33, 0);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.4; p.sph(0.16, 0x85807a, Math.cos(a) * 1.08, 0.1, Math.sin(a) * 1.08, 1, 0.6, 1, 0); }
      return p.merge();
    })();
    const padMesh = new THREE.InstancedMesh(padGeo, MAT.vcFlat, PR.pads.length);
    padMesh.castShadow = true; padMesh.receiveShadow = true;
    PR.pads.forEach((p, i) => { _m4.makeRotationY(lr() * 6); _m4.setPosition(p.x, 0, p.z); padMesh.setMatrixAt(i, _m4); });
    group.add(padMesh);
    const runeMat = new THREE.MeshBasicMaterial({ color: 0x9ff4ff, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const runeGeo = new THREE.RingGeometry(0.66, 0.8, 32);
    runeGeo.rotateX(-Math.PI / 2);
    const runes = new THREE.InstancedMesh(runeGeo, runeMat, PR.pads.length);
    runes.renderOrder = 3;
    group.add(runes);

    // inti
    const coreG = new THREE.Group();
    coreG.position.set(PR.core[0], 0, PR.core[1]);
    {
      const p = P();
      p.cyl(1.7, 1.9, 0.35, 12, 0x9d978d, 0, 0.17, 0);
      p.cyl(1.25, 1.45, 0.35, 12, 0xb9b2a5, 0, 0.5, 0);
      p.cyl(0.8, 0.95, 0.3, 12, 0xcfc8bb, 0, 0.82, 0);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; p.box(0.28, 1.4, 0.28, 0xcfc8bb, Math.cos(a) * 1.55, 0.9, Math.sin(a) * 1.55, -a); p.oct(0.18, 0x7fe8ff, Math.cos(a) * 1.55, 1.75, Math.sin(a) * 1.55, 1, 1.6, 1); }
      const base = new THREE.Mesh(p.merge(), MAT.vc);
      base.castShadow = true; base.receiveShadow = true;
      coreG.add(base);
    }
    const gemMat = MAT.coreGem.clone();
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), gemMat);
    gem.scale.set(0.9, 1.7, 0.9); gem.position.y = 2.5; gem.castShadow = true;
    coreG.add(gem);
    const shards = [];
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.2, 0), gemMat);
      s.scale.set(0.7, 1.5, 0.7); coreG.add(s); shards.push(s);
    }
    const halo = makeHalo(0x6fe6ff, 4.2);
    halo.position.y = 2.5; coreG.add(halo);
    const coreLight = new THREE.PointLight(0x6fe6ff, 14, 12, 2);
    coreLight.position.y = 2.6; coreG.add(coreLight);
    group.add(coreG);

    // gerbang badai
    const portals = [];
    PR.paths.forEach((path) => {
      const pg = new THREE.Group();
      const a0 = path.pts[0], a1 = path.pts[1];
      pg.position.set(a0[0], 0, a0[1]);
      pg.rotation.y = Math.atan2(a1[0] - a0[0], a1[1] - a0[1]);
      const p = P();
      p.box(0.55, 3.0, 0.6, 0x7c7588, -1.55, 1.5, 0); p.box(0.55, 3.0, 0.6, 0x7c7588, 1.55, 1.5, 0);
      p.box(0.75, 0.3, 0.8, 0x5d566b, -1.55, 0.15, 0); p.box(0.75, 0.3, 0.8, 0x5d566b, 1.55, 0.15, 0);
      p.torus(1.55, 0.3, 0x8d86a0, 0, 3.0, 0, 0, 0, 0, Math.PI, 14);
      p.oct(0.28, 0xc79bff, 0, 4.65, 0, 1, 1.5, 1);
      const arch = new THREE.Mesh(p.merge(), MAT.vcFlat); arch.castShadow = true;
      pg.add(arch);
      const vMat = new THREE.ShaderMaterial({
        uniforms: { uTime }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float uTime; varying vec2 vUv;
          void main(){ vec2 q = (vUv - 0.5) * 2.0; float r = length(q); if (r > 1.0) discard;
            float a = atan(q.y, q.x); float sw = sin(a * 3.0 + r * 9.0 - uTime * 4.0) * 0.5 + 0.5;
            vec3 c = mix(vec3(0.22, 0.08, 0.5), vec3(0.85, 0.55, 1.0), sw * (1.0 - r));
            float al = (1.0 - smoothstep(0.75, 1.0, r)) * (0.5 + 0.5 * sw) + (1.0 - r) * 0.4;
            gl_FragColor = vec4(c * 1.4, al * 0.85);
          }`
      });
      const vortex = new THREE.Mesh(new THREE.CircleGeometry(1.35, 36), vMat);
      vortex.position.y = 1.65; vortex.scale.y = 1.15;
      pg.add(vortex);
      group.add(pg);
      portals.push(pg);
    });
    // awan badai (asal burung)
    const storm = new THREE.Group();
    storm.position.set(PR.air.pts[0][0], 6.5, PR.air.pts[0][1]);
    {
      const p = P();
      for (let i = 0; i < 9; i++) p.sph(1.2 + lr() * 1.1, i % 2 ? 0x4d4a6e : 0x625d86, (lr() - 0.5) * 5, (lr() - 0.5) * 1.4, (lr() - 0.5) * 3.5, 1, 0.7, 1, 1);
      const m = new THREE.Mesh(p.merge(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, transparent: true, opacity: 0.92 }));
      storm.add(m);
      const sh = makeHalo(0xb690ff, 7);
      storm.add(sh); storm.userData.halo = sh;
    }
    group.add(storm);

    // hiasan
    const spots = C.decorSpots(def, 90, def.seed * 3 + 1).filter((s) => !pond || hyp(s.x - pond.x, s.z - pond.z) > pond.r + 1.0);
    const decor = buildDecor(def, PR, spots, lr, pond);
    decor.forEach((m) => group.add(m));

    // pulau kecil di kejauhan
    const far = [];
    for (let i = 0; i < 7; i++) {
      const p = P(), s = 1.5 + lr() * 3.5;
      p.cone(s, s * 2.4, 7, rc[1 + (i % 3)], 0, -s * 1.2 - 0.2, 0, Math.PI, 0, 0);
      p.cyl(s * 1.05, s * 0.95, 0.45, 9, 0x6fa04a, 0, -0.1, 0);
      for (let k = 0; k < 2 + (i % 3); k++) { const a = lr() * 6, r = lr() * s * 0.6; p.cyl(0.08 * s, 0.1 * s, 0.5 * s, 5, 0x6b4a2e, Math.cos(a) * r, 0.2 * s, Math.sin(a) * r); p.sph(0.36 * s, 0x4f8a3a, Math.cos(a) * r, 0.6 * s, Math.sin(a) * r, 1, 1, 1, 0); }
      const m = new THREE.Mesh(p.merge(), MAT.vcFlat);
      const a = (i / 7) * Math.PI * 2 + lr(), r = 55 + lr() * 60;
      m.position.set(Math.cos(a) * r, -4 + lr() * 14, Math.sin(a) * r);
      m.userData.base = m.position.y; m.userData.ph = lr() * 6;
      group.add(m); far.push(m);
    }

    scene.add(group);
    isl = { idx, def, PR, group, padMesh, runes, runeMat, coreG, gem, gemMat, shards, halo, coreLight, portals, storm, falls, far, decor, pond, coreShake: 0 };
    const tufts = decor.find((m) => m.userData.tufts);
    isl.tufts = tufts;
    applyQuality();
  }

  // cahaya lembut (papan aditif)
  function makeHalo(color, size) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uCol: { value: new THREE.Color(color) }, uA: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(modelMatrix[0].xyz); c.xy += position.xy * s; gl_Position = projectionMatrix * c; }`,
      fragmentShader: `uniform vec3 uCol; uniform float uA; varying vec2 vUv; void main(){ float r = length(vUv - 0.5) * 2.0; float a = pow(max(1.0 - r, 0.0), 2.2) * uA; gl_FragColor = vec4(uCol * a, a); }`
    }));
    m.scale.setScalar(size);
    m.renderOrder = 4;
    m.frustumCulled = false;
    return m;
  }

  // pohon, semak, batu, jamur, kincir, rumput
  function buildDecor(def, PR, spots, lr, pond) {
    const out = [];
    const treeG = [
      (() => { const p = P(); p.cyl(0.13, 0.18, 1.1, 6, 0x6b4a2e, 0, 0.55, 0); p.sph(0.75, 0x4f9a3a, 0, 1.45, 0, 1, 0.9, 1, 1); p.sph(0.5, 0x63ad45, 0.35, 1.85, 0.15, 1, 1, 1, 1); p.sph(0.45, 0x3f8834, -0.35, 1.7, -0.2, 1, 1, 1, 1); return p.merge(); })(),
      (() => { const p = P(); p.cyl(0.1, 0.14, 0.6, 6, 0x5e3f26, 0, 0.3, 0); p.cone(0.8, 1.2, 7, 0x2f7a4a, 0, 1.0, 0); p.cone(0.62, 1.05, 7, 0x3a8c54, 0, 1.6, 0); p.cone(0.42, 0.9, 7, 0x46a05e, 0, 2.15, 0); return p.merge(); })(),
      (() => { const p = P(); p.cyl(0.11, 0.16, 1.0, 6, 0x6e4a36, 0, 0.5, 0, 0, 0, 0.1); p.sph(0.7, def.sky === 2 ? 0xb08ad8 : def.sky === 1 ? 0xf0a05a : 0xf2a7c4, 0.06, 1.45, 0, 1, 0.85, 1, 1); p.sph(0.45, def.sky === 2 ? 0xc9a4ea : def.sky === 1 ? 0xf6c070 : 0xf8c4d8, -0.3, 1.75, 0.2, 1, 1, 1, 1); return p.merge(); })()
    ];
    const bushG = (() => { const p = P(); p.sph(0.42, 0x4a8f36, 0, 0.25, 0, 1.2, 0.75, 1, 1); p.sph(0.3, 0x5ca544, 0.3, 0.32, 0.1, 1, 0.8, 1, 1); return p.merge(); })();
    const rockG = (() => { const p = P(); p.sph(0.45, 0x8f8a84, 0, 0.18, 0, 1.2, 0.7, 1, 0); p.sph(0.25, 0xa39e96, 0.38, 0.1, 0.12, 1, 0.7, 1, 0); return p.merge(); })();
    const mushG = (() => { const p = P(); p.cyl(0.06, 0.08, 0.3, 6, 0xf4ead8, 0, 0.15, 0); p.sph(0.18, 0xd8453a, 0, 0.32, 0, 1, 0.55, 1, 1); p.cyl(0.05, 0.07, 0.22, 6, 0xf4ead8, 0.22, 0.11, 0.1); p.sph(0.13, 0xe8683c, 0.22, 0.24, 0.1, 1, 0.55, 1, 1); return p.merge(); })();
    const kinds = { tree0: [], tree1: [], tree2: [], bush: [], rock: [], mush: [] };
    let mill = null;
    for (const s of spots) {
      if (!mill && s.dp > 4.2 && hyp(s.x, s.z) < def.R - 3 && PR.pads.every((p) => hyp(p.x - s.x, p.z - s.z) > 3.2)) { mill = s; continue; }
      const k = s.r;
      if (s.dp > 2.8 && k < 0.5) kinds["tree" + Math.floor(k * 6) % 3].push(s);
      else if (k < 0.7) kinds.bush.push(s);
      else if (k < 0.88) kinds.rock.push(s);
      else kinds.mush.push(s);
    }
    const geoFor = { tree0: treeG[0], tree1: treeG[1], tree2: treeG[2], bush: bushG, rock: rockG, mush: mushG };
    for (const k in kinds) {
      const list = kinds[k];
      if (!list.length) { geoFor[k].dispose(); continue; }
      const m = new THREE.InstancedMesh(geoFor[k], k === "rock" ? MAT.vcFlat : MAT.vc, list.length);
      list.forEach((s, i) => {
        const sc = (k.startsWith("tree") ? 0.85 : 0.8) + lr() * 0.5;
        _q.setFromAxisAngle(_v3.set(0, 1, 0), lr() * 6.28);
        _m4.compose(_v3.set(s.x, 0, s.z), _q, _s3.set(sc, sc * (0.9 + lr() * 0.25), sc));
        m.setMatrixAt(i, _m4);
        _c.setHSL(0, 0, 0.88 + lr() * 0.24); m.setColorAt(i, _c);
      });
      m.castShadow = true; m.receiveShadow = true;
      out.push(m);
    }
    if (mill) {
      const g = new THREE.Group();
      const p = P();
      p.cyl(0.7, 1.0, 2.6, 8, 0xe9dfcc, 0, 1.3, 0);
      p.cone(0.95, 1.0, 8, 0xb5533c, 0, 3.1, 0);
      p.box(0.5, 0.8, 0.1, 0x6b4a2e, 0, 0.4, 0.95);
      p.box(0.3, 0.3, 0.1, 0x8fc0e0, 0.0, 1.9, 0.88);
      const body = new THREE.Mesh(p.merge(), MAT.vc); body.castShadow = true; body.receiveShadow = true;
      g.add(body);
      const b = P();
      for (let i = 0; i < 4; i++) { b.box(0.08, 1.7, 0.05, 0x6b4a2e, 0, 0.85, 0, 0, 0, 0); b.box(0.42, 1.2, 0.03, 0xf2ead8, 0.24, 1.1, 0.02); }
      const bg = b.merge();
      const blades = new THREE.Group();
      for (let i = 0; i < 4; i++) { const bm = new THREE.Mesh(i === 0 ? bg : bg, MAT.vc); bm.rotation.z = (i / 4) * Math.PI * 2; bm.castShadow = true; blades.add(bm); }
      blades.position.set(0, 2.5, 1.02);
      g.add(blades);
      g.position.set(mill.x, 0, mill.z);
      g.rotation.y = Math.atan2(-mill.x, -mill.z) + 0.6;
      g.userData.blades = blades;
      out.push(g);
    }
    // rumput hias bergoyang
    const tuftGeo = (() => {
      const pos = [], col = [];
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        const dx = Math.cos(a) * 0.09, dz = Math.sin(a) * 0.09;
        pos.push(-dx, 0, -dz, dx, 0, dz, 0, 0.26, 0);
        col.push(0.25, 0.45, 0.17, 0.25, 0.45, 0.17, 0.55, 0.78, 0.34);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals();
      return g;
    })();
    const tuftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
    tuftMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uTime;
      sh.vertexShader = "uniform float uTime;\n" + sh.vertexShader.replace("#include <begin_vertex>",
        "#include <begin_vertex>\n#ifdef USE_INSTANCING\n float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;\n transformed.x += sin(uTime * 1.8 + ph) * 0.07 * position.y * 2.0;\n transformed.z += cos(uTime * 1.3 + ph) * 0.05 * position.y * 2.0;\n#endif");
    };
    const TN = 3800;
    const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, TN);
    let n = 0;
    for (let t = 0; t < TN * 4 && n < TN; t++) {
      const a = lr() * Math.PI * 2, r = Math.sqrt(lr()) * (def.R + 0.6);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      let dp = 1e9;
      for (const p of PR.paths) dp = Math.min(dp, C.distToPath(p, x, z));
      if (dp < C.PATH_HALF + 0.35) continue;
      if (PR.pads.some((p) => hyp(p.x - x, p.z - z) < 1.3)) continue;
      if (hyp(x - PR.core[0], z - PR.core[1]) < 2.1) continue;
      if (pond && hyp(x - pond.x, z - pond.z) < pond.r + 0.35) continue;
      const s = 0.6 + lr() * 0.7;
      _q.setFromAxisAngle(_v3.set(0, 1, 0), lr() * 6.28);
      _m4.compose(_v3.set(x, 0, z), _q, _s3.set(s, s * (0.8 + lr() * 0.6), s));
      tufts.setMatrixAt(n, _m4);
      _c.setHSL(0, 0, 0.8 + lr() * 0.4); tufts.setColorAt(n, _c);
      n++;
    }
    tufts.userData.n = n; tufts.userData.tufts = true;
    tufts.count = n;
    tufts.receiveShadow = true;
    out.push(tufts);
    return out;
  }

  // ---------- model menara ----------
  const STONE = [0xd2c9b6, 0xc3b9a4, 0xe4dccb];
  function towerParts(type, lv) {
    const base = P(), head = P(), headMetal = P(), spin = P(), spinGlow = [];
    let topY = 0, muzzle = [0, 0, 0];
    if (type === "panah") {
      const h = 1.5 + lv * 0.4;
      base.cyl(0.62, 0.74, h, 8, STONE[0], 0, 0.38 + h / 2, 0);
      for (let i = 1; i <= 2 + lv; i++) base.cyl(0.66 + 0.01 * i, 0.66 + 0.01 * i, 0.06, 8, 0xa8a08e, 0, 0.38 + (h * i) / (3 + lv), 0);
      base.box(0.3, 0.5, 0.06, 0x3d2f24, 0, 0.62, 0.7);
      topY = 0.38 + h;
      base.cyl(0.88, 0.8, 0.16, 8, 0x8a5a36, 0, topY + 0.08, 0);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; base.box(0.2, 0.28, 0.14, STONE[2], Math.cos(a) * 0.8, topY + 0.3, Math.sin(a) * 0.8, -a); }
      if (lv >= 1) {
        for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.78; base.cyl(0.045, 0.045, 1.0, 5, 0x6b4a2e, Math.cos(a) * 0.72, topY + 0.6, Math.sin(a) * 0.72); }
        base.cone(1.05, 0.75 + lv * 0.25, 8, lv >= 2 ? 0x2f76c8 : 0x2f9d94, 0, topY + 1.45 + lv * 0.12, 0);
      }
      if (lv >= 2) {
        base.sph(0.12, 0xffd36b, 0, topY + 2.1, 0, 1, 1, 1, 1);
        base.box(0.03, 0.7, 0.03, 0x6b4a2e, 0, topY + 2.5, 0);
        base.box(0.45, 0.26, 0.02, 0xe85a4f, 0.24, topY + 2.7, 0);
      }
      // kepala: busur silang
      const hy = 0.3;
      head.box(0.14, 0.12, 0.95, 0x7a4e2e, 0, hy, 0.05);
      head.box(0.5, 0.1, 0.1, 0x7a4e2e, 0, hy - 0.08, -0.2);
      head.torus(0.42 + lv * 0.05, 0.035, 0x5b3a22, 0, hy, 0.38, Math.PI / 2, 0, 0, Math.PI, 12);
      head.box(0.86 + lv * 0.1, 0.012, 0.012, 0xf0e6d0, 0, hy, 0.38);
      headMetal.cyl(0.025, 0.025, 0.8, 4, 0xd8dde2, 0, hy + 0.08, 0.15, Math.PI / 2, 0, 0);
      headMetal.cone(0.05, 0.14, 4, 0xd8dde2, 0, hy + 0.08, 0.6, Math.PI / 2, 0, 0);
      muzzle = [0, topY + hy + 0.1, 0];
    } else if (type === "meriam") {
      const h = 0.95 + lv * 0.25;
      base.cyl(0.92, 1.02, h, 8, 0xa8a196, 0, 0.38 + h / 2, 0);
      base.cyl(0.95, 0.95, 0.08, 8, 0x5d5a57, 0, 0.5, 0);
      topY = 0.38 + h;
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; base.box(0.34, 0.34, 0.2, 0xbdb5a7, Math.cos(a) * 0.86, topY + 0.17, Math.sin(a) * 0.86, -a); }
      if (lv >= 1) base.cyl(1.0, 1.0, 0.1, 8, 0x5d5a57, 0, topY - 0.15, 0);
      if (lv >= 2) { for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2; base.box(0.14, 0.9, 0.14, 0x6b4a2e, Math.cos(a) * 0.9, topY + 0.6, Math.sin(a) * 0.9); base.box(0.3, 0.2, 0.02, 0xffb347, Math.cos(a) * 0.9 + 0.16, topY + 0.95, Math.sin(a) * 0.9); } }
      head.box(0.7, 0.26, 0.6, 0x6b4a2e, 0, 0.14, 0);
      head.cyl(0.16, 0.16, 0.12, 10, 0x3d2a1c, -0.38, 0.12, 0.15, 0, 0, Math.PI / 2);
      head.cyl(0.16, 0.16, 0.12, 10, 0x3d2a1c, 0.38, 0.12, 0.15, 0, 0, Math.PI / 2);
      const bl = 1.0 + lv * 0.2, br = 0.2 + lv * 0.04;
      headMetal.cyl(br, br + 0.08, bl, 12, 0x3b3f47, 0, 0.42 + bl * 0.18, 0.25, Math.PI / 2 - 0.35, 0, 0);
      headMetal.torus(br + 0.03, 0.04, lv >= 1 ? 0xd9a441 : 0x5d6068, 0, 0.42 + bl * 0.36, 0.25 + bl * 0.46, Math.PI / 2 - 0.35, 0, 0, Math.PI * 2, 14);
      headMetal.sph(br + 0.1, 0x3b3f47, 0, 0.36, -0.15, 1, 1, 1, 1);
      muzzle = [0, topY + 0.9, 0];
    } else if (type === "es") {
      base.cyl(0.78, 0.9, 0.42, 8, 0xbfc9d4, 0, 0.58, 0);
      const n = 3 + lv;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, h = 1.0 + lv * 0.25;
        base.box(0.22, h, 0.22, 0xd9e2ea, Math.cos(a) * 0.62, 0.8 + h / 2, Math.sin(a) * 0.62, -a);
        base.sph(0.17, 0xffffff, Math.cos(a) * 0.62, 0.8 + h + 0.05, Math.sin(a) * 0.62, 1.3, 0.6, 1.3, 0);
      }
      topY = 1.9 + lv * 0.35;
      spin.oct(0.42 + lv * 0.05, 0xffffff, 0, 0, 0, 0.75, 1.6, 0.75);
      for (let i = 0; i < 2 + lv; i++) { const a = (i / (2 + lv)) * Math.PI * 2; spin.oct(0.2, 0xffffff, Math.cos(a) * 0.55, -0.15 + (i % 2) * 0.3, Math.sin(a) * 0.55, 0.6, 1.4, 0.6, a); }
      muzzle = [0, topY, 0];
    } else if (type === "petir") {
      const h = 2.0 + lv * 0.45;
      base.cyl(0.42, 0.7, h, 8, 0x5e6478, 0, 0.38 + h / 2, 0);
      base.cyl(0.78, 0.84, 0.3, 8, 0x4a4f61, 0, 0.5, 0);
      topY = 0.38 + h;
      for (let i = 0; i < 3 + lv; i++) headMetal.torus(0.5 - i * 0.03, 0.06, 0xc77b3a, 0, 0.9 + i * ((h - 0.6) / (3 + lv)), 0, Math.PI / 2, 0, 0, Math.PI * 2, 16);
      base.cyl(0.24, 0.3, 0.4, 8, 0x3c4050, 0, topY + 0.2, 0);
      if (lv >= 2) for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; headMetal.cone(0.07, 0.9, 5, 0xe0a060, Math.cos(a) * 0.3, topY + 0.55, Math.sin(a) * 0.3, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35); }
      muzzle = [0, topY + 0.75, 0];
    }
    return { base: base.list.length ? base.merge() : null, head: head.list.length ? head.merge() : null, headMetal: headMetal.list.length ? headMetal.merge() : null, spin: spin.list.length ? spin.merge() : null, topY, muzzle };
  }
  const towerGeoCache = {};
  function towerGeo(type, lv) {
    const k = type + lv;
    if (!towerGeoCache[k]) {
      const g = towerParts(type, lv);
      for (const n of ["base", "head", "headMetal", "spin"]) if (g[n]) g[n].userData.shared = true;
      towerGeoCache[k] = g;
    }
    return towerGeoCache[k];
  }
  const orbGeo = new THREE.IcosahedronGeometry(0.26, 1); orbGeo.userData.shared = true;
  function makeTowerVis(type, lv, ghost) {
    const g = towerGeo(type, lv);
    const root = new THREE.Group();
    const mk = (geo, mat) => { const m = new THREE.Mesh(geo, ghost ? MAT.ghost : mat); if (!ghost) { m.castShadow = true; m.receiveShadow = true; } return m; };
    if (g.base) root.add(mk(g.base, MAT.vc));
    const head = new THREE.Group();
    head.position.y = g.topY;
    if (g.head) head.add(mk(g.head, MAT.vc));
    if (g.headMetal) (type === "petir" ? root : head).add(mk(g.headMetal, MAT.metal));
    root.add(head);
    let spin = null, orb = null;
    if (g.spin) { spin = mk(g.spin, MAT.ice); spin.position.y = g.topY; root.add(spin); }
    if (type === "petir") { orb = new THREE.Mesh(orbGeo, ghost ? MAT.ghost : MAT.orb); orb.position.y = g.topY + 0.75; orb.scale.setScalar(1 + lv * 0.2); root.add(orb); }
    let halo = null;
    if (!ghost && (type === "petir" || type === "es")) {
      halo = makeHalo(type === "petir" ? 0xffd45a : 0x7fd6ff, type === "petir" ? 1.6 + lv * 0.3 : 2.0 + lv * 0.3);
      halo.position.y = type === "petir" ? g.topY + 0.75 : g.topY;
      halo.material.uniforms.uA.value = 0.55;
      root.add(halo);
    }
    return { root, head, spin, orb, halo, lv, type, muzzle: g.muzzle, pop: 0, recoil: 0, yaw: 0 };
  }

  // ---------- model musuh (instanced per bagian) ----------
  const CAP = 180;
  const EV = {};
  function enemyDefs() {
    const D = {};
    // kumbang batu
    {
      const body = P(), eye = P(), legL = P(), legR = P();
      body.sph(0.42, 0x5b6473, 0, 0.36, -0.02, 1, 0.62, 1.2, 1);
      body.sph(0.2, 0x6fa24a, 0.05, 0.56, -0.08, 1.2, 0.35, 1.4, 1);
      body.sph(0.12, 0x7fb456, -0.15, 0.5, 0.15, 1, 0.4, 1, 0);
      body.sph(0.2, 0x3d4452, 0, 0.32, 0.44, 1, 0.9, 1, 1);
      body.cone(0.07, 0.28, 5, 0xe0d2ac, 0, 0.46, 0.6, -1.0, 0, 0);
      eye.sph(0.055, 0xffb347, 0.1, 0.36, 0.6, 1, 1, 1, 0); eye.sph(0.055, 0xffb347, -0.1, 0.36, 0.6, 1, 1, 1, 0);
      for (const z of [-0.25, 0, 0.25]) { legL.box(0.42, 0.06, 0.07, 0x2c313b, -0.38, 0.16, z, 0, 0, 0.5); legR.box(0.42, 0.06, 0.07, 0x2c313b, 0.38, 0.16, z, 0, 0, -0.5); }
      D.kumbang = { scale: 1, parts: [[body, MAT.vc, "bob"], [eye, MAT.glow, "bob"], [legL, MAT.vc, "legL", [-0.2, 0.22, 0]], [legR, MAT.vc, "legR", [0.2, 0.22, 0]]], bar: 1.0, barY: 1.0, gait: 9 };
    }
    // kepik lari
    {
      const body = P(), eye = P(), legL = P(), legR = P();
      body.sph(0.3, 0xd8342c, 0, 0.27, 0, 1, 0.7, 1.15, 1);
      for (const [x, z] of [[0.14, 0.05], [-0.14, 0.05], [0.1, -0.2], [-0.1, -0.2]]) body.sph(0.065, 0x1a1a1a, x, 0.46, z, 1, 0.35, 1, 0);
      body.box(0.015, 0.02, 0.62, 0x1a1a1a, 0, 0.475, -0.02);
      body.sph(0.15, 0x1f1f24, 0, 0.24, 0.33, 1, 0.9, 1, 1);
      body.cyl(0.012, 0.012, 0.3, 3, 0x1f1f24, 0.07, 0.42, 0.45, 0.6, 0, -0.3); body.cyl(0.012, 0.012, 0.3, 3, 0x1f1f24, -0.07, 0.42, 0.45, 0.6, 0, 0.3);
      eye.sph(0.045, 0xfff6a0, 0.07, 0.27, 0.45, 1, 1, 1, 0); eye.sph(0.045, 0xfff6a0, -0.07, 0.27, 0.45, 1, 1, 1, 0);
      for (const z of [-0.15, 0.02, 0.18]) { legL.box(0.3, 0.045, 0.05, 0x1f1f24, -0.27, 0.12, z, 0, 0, 0.55); legR.box(0.3, 0.045, 0.05, 0x1f1f24, 0.27, 0.12, z, 0, 0, -0.55); }
      D.kepik = { scale: 1, parts: [[body, MAT.vc, "bob"], [eye, MAT.glow, "bob"], [legL, MAT.vc, "legL", [-0.15, 0.17, 0]], [legR, MAT.vc, "legR", [0.15, 0.17, 0]]], bar: 0.8, barY: 0.8, gait: 16 };
    }
    // gumpal lendir
    const slime = (sc) => {
      const body = P(), inner = P(), eye = P();
      body.sph(0.55, 0x63d66e, 0, 0.44, 0, 1, 0.8, 1, 2);
      body.sph(0.2, 0x9af0a0, -0.18, 0.72, 0.1, 1, 0.5, 1, 1);
      inner.sph(0.2, 0x2f7a3a, 0.05, 0.36, -0.05, 1, 1, 1, 1);
      inner.sph(0.1, 0xf4f4f0, 0.17, 0.6, 0.42, 1, 1, 0.6, 1); inner.sph(0.1, 0xf4f4f0, -0.17, 0.6, 0.42, 1, 1, 0.6, 1);
      eye.sph(0.05, 0x102010, 0.17, 0.6, 0.49, 1, 1, 1, 0); eye.sph(0.05, 0x102010, -0.17, 0.6, 0.49, 1, 1, 1, 0);
      return { scale: sc, parts: [[inner, MAT.vc, "squash"], [eye, MAT.vc, "squash"], [body, MAT.jelly, "squash"]], bar: 1.1, barY: 1.2, gait: 6 };
    };
    D.gumpal = slime(1); D.gumpalkecil = slime(0.58);
    // burung badai
    {
      const body = P(), eye = P(), wL = P(), wR = P();
      body.sph(0.32, 0x3a3f8f, 0, 0, 0, 0.85, 0.75, 1.3, 1);
      body.sph(0.22, 0x8a90d8, 0, -0.1, 0.05, 0.9, 0.6, 1.1, 1);
      body.sph(0.2, 0x2e3278, 0, 0.1, 0.38, 1, 1, 1, 1);
      body.cone(0.07, 0.22, 4, 0xffc84a, 0, 0.07, 0.6, Math.PI / 2, 0, 0);
      body.box(0.34, 0.04, 0.34, 0x2e3278, 0, 0.02, -0.5, 0, 0.78, 0);
      body.cone(0.05, 0.16, 4, 0x7ff3ff, 0, 0.32, 0.32, -0.3, 0, 0);
      eye.sph(0.05, 0x7ff3ff, 0.1, 0.15, 0.52, 1, 1, 1, 0); eye.sph(0.05, 0x7ff3ff, -0.1, 0.15, 0.52, 1, 1, 1, 0);
      wL.box(0.95, 0.04, 0.38, 0x2e3278, -0.55, 0.05, 0); wL.box(0.4, 0.03, 0.26, 0x6a70c8, -0.9, 0.06, -0.08);
      wR.box(0.95, 0.04, 0.38, 0x2e3278, 0.55, 0.05, 0); wR.box(0.4, 0.03, 0.26, 0x6a70c8, 0.9, 0.06, -0.08);
      D.burung = { scale: 1, parts: [[body, MAT.vc, "glide"], [eye, MAT.glow, "glide"], [wL, MAT.vc, "wingL", [-0.12, 0.05, 0]], [wR, MAT.vc, "wingR", [0.12, 0.05, 0]]], bar: 1.0, barY: 0.75, gait: 12, fly: true };
    }
    // kura besi
    {
      const shell = P(), skin = P(), eye = P(), legL = P(), legR = P();
      shell.sph(0.62, 0x7d8ca0, 0, 0.4, -0.05, 1, 0.55, 1.2, 1);
      shell.cyl(0.7, 0.72, 0.12, 12, 0x56606e, 0, 0.3, -0.05, 0, 0, 0);
      for (const z of [-0.35, 0, 0.35]) shell.box(0.36, 0.14, 0.26, 0x9aa8ba, 0, 0.72 - Math.abs(z) * 0.3, z - 0.05);
      shell.cone(0.08, 0.2, 4, 0xd0d8e2, 0, 0.88, -0.05);
      skin.sph(0.21, 0x7f9a5a, 0, 0.32, 0.72, 1, 0.9, 1.1, 1);
      skin.box(0.16, 0.08, 0.16, 0x7f9a5a, 0, 0.3, -0.78);
      eye.sph(0.045, 0xff5a4a, 0.09, 0.38, 0.88, 1, 1, 1, 0); eye.sph(0.045, 0xff5a4a, -0.09, 0.38, 0.88, 1, 1, 1, 0);
      for (const z of [-0.4, 0.4]) { legL.cyl(0.12, 0.14, 0.32, 6, 0x6a8448, -0.52, 0.16, z); legR.cyl(0.12, 0.14, 0.32, 6, 0x6a8448, 0.52, 0.16, z); }
      D.kura = { scale: 1, parts: [[shell, MAT.metal, "bob"], [skin, MAT.vc, "bob"], [eye, MAT.glow, "bob"], [legL, MAT.vc, "legL", [-0.5, 0.32, 0]], [legR, MAT.vc, "legR", [0.5, 0.32, 0]]], bar: 1.3, barY: 1.3, gait: 4 };
    }
    // raksasa lumut
    {
      const body = P(), glow = P(), armL = P(), armR = P(), legL = P(), legR = P();
      body.box(1.4, 1.25, 1.0, 0x8a8578, 0, 1.55, 0, 0.05);
      body.box(1.55, 0.3, 1.12, 0x5f9a3e, 0, 2.2, -0.02);
      body.sph(0.35, 0x6fae48, 0.45, 2.38, -0.2, 1, 0.5, 1, 1); body.sph(0.3, 0x4f8a34, -0.4, 2.35, 0.15, 1, 0.5, 1, 1);
      body.box(0.75, 0.6, 0.62, 0x9a9588, 0, 2.55, 0.28);
      body.box(0.8, 0.14, 0.66, 0x5f9a3e, 0, 2.9, 0.26);
      body.box(0.9, 0.5, 0.8, 0x77726a, 0, 0.95, 0);
      glow.box(0.16, 0.08, 0.05, 0xd8ff6a, 0.18, 2.6, 0.6); glow.box(0.16, 0.08, 0.05, 0xd8ff6a, -0.18, 2.6, 0.6);
      glow.oct(0.16, 0x7fe8ff, 0.35, 2.55, -0.45, 1, 1.8, 1); glow.oct(0.13, 0x7fe8ff, -0.3, 2.45, -0.48, 1, 1.6, 1);
      glow.box(0.5, 0.06, 0.04, 0x9af06a, 0, 1.6, 0.51);
      armL.box(0.48, 1.35, 0.5, 0x8a8578, -0.98, 1.38, 0.05); armL.sph(0.34, 0x77726a, -0.98, 0.62, 0.08, 1, 0.9, 1, 0); armL.box(0.5, 0.2, 0.52, 0x5f9a3e, -0.98, 2.05, 0.05);
      armR.box(0.48, 1.35, 0.5, 0x8a8578, 0.98, 1.38, 0.05); armR.sph(0.34, 0x77726a, 0.98, 0.62, 0.08, 1, 0.9, 1, 0); armR.box(0.5, 0.2, 0.52, 0x5f9a3e, 0.98, 2.05, 0.05);
      legL.box(0.52, 0.8, 0.58, 0x6e6a62, -0.4, 0.4, 0); legR.box(0.52, 0.8, 0.58, 0x6e6a62, 0.4, 0.4, 0);
      D.raksasa = { scale: 1, parts: [[body, MAT.vc, "stomp"], [glow, MAT.glow, "stomp"], [armL, MAT.vc, "armL", [-0.98, 2.0, 0]], [armR, MAT.vc, "armR", [0.98, 2.0, 0]], [legL, MAT.vc, "legL2", [-0.4, 0.8, 0]], [legR, MAT.vc, "legR2", [0.4, 0.8, 0]]], bar: 2.2, barY: 3.4, gait: 2.2, boss: true };
    }
    return D;
  }
  const EDEF = enemyDefs();
  for (const t in EDEF) {
    const d = EDEF[t];
    EV[t] = { d, parts: d.parts.map(([parts, mat, anim, pivot]) => {
      const m = new THREE.InstancedMesh(parts.merge(), mat, CAP);
      m.count = 0; m.castShadow = mat !== MAT.glow; m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, _c.set(1, 1, 1));
      scene.add(m);
      return { m, anim, pv: pivot ? new THREE.Vector3(pivot[0], pivot[1], pivot[2]) : null };
    }) };
  }

  // bilah darah
  const barGeo = new THREE.PlaneGeometry(1, 0.14);
  const barHp = new Float32Array(CAP * 2);
  barGeo.setAttribute("aHp", new THREE.InstancedBufferAttribute(barHp, 1));
  const barMat = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false,
    vertexShader: `attribute float aHp; varying float vHp; varying vec2 vUv;
      void main(){ vec4 c = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float w = length(instanceMatrix[0].xyz);
        c.xy += position.xy * vec2(w, 1.0); vHp = aHp; vUv = uv; gl_Position = projectionMatrix * c; }`,
    fragmentShader: `varying float vHp; varying vec2 vUv;
      void main(){ vec2 e = min(vUv, 1.0 - vUv); if (e.y < 0.18 || e.x < 0.025) { gl_FragColor = vec4(0.06, 0.07, 0.12, 0.9); return; }
        vec3 c = vUv.x < vHp ? mix(vec3(1.0, 0.3, 0.25), vec3(0.45, 0.95, 0.4), clamp(vHp * 1.6 - 0.2, 0.0, 1.0)) : vec3(0.18, 0.2, 0.28);
        gl_FragColor = vec4(c, 0.95); }`
  });
  const bars = new THREE.InstancedMesh(barGeo, barMat, CAP * 2);
  bars.count = 0; bars.frustumCulled = false; bars.renderOrder = 20;
  scene.add(bars);

  // ---------- peluru ----------
  const arrowGeo = (() => { const p = P(); p.cyl(0.022, 0.022, 0.75, 4, 0x8a5a36, 0, 0, 0, Math.PI / 2, 0, 0); p.cone(0.05, 0.14, 4, 0xd8dde2, 0, 0, 0.42, Math.PI / 2, 0, 0); p.box(0.12, 0.01, 0.14, 0xf2f2f2, 0, 0, -0.32); p.box(0.01, 0.12, 0.14, 0xe85a4f, 0, 0, -0.32); return p.merge(); })();
  const arrows = new THREE.InstancedMesh(arrowGeo, MAT.vc, 120);
  arrows.count = 0; arrows.frustumCulled = false; scene.add(arrows);
  const ballGeo = new THREE.IcosahedronGeometry(0.2, 1);
  const balls = new THREE.InstancedMesh(ballGeo, new THREE.MeshStandardMaterial({ color: 0x2b2e35, roughness: 0.4, metalness: 0.6, emissive: 0xff7a2a, emissiveIntensity: 0.25 }), 60);
  balls.count = 0; balls.frustumCulled = false; balls.castShadow = true; scene.add(balls);

  // ---------- partikel ----------
  function Particles(max, additive) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.ml = new Float32Array(max); this.grav = new Float32Array(max); this.grow = new Float32Array(max); this.s0 = new Float32Array(max); this.drag = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", this.aPos); g.setAttribute("aColor", this.aCol); g.setAttribute("aSize", this.aSize); g.setAttribute("aAlpha", this.aAlpha);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: pScale }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute float aSize; attribute float aAlpha; attribute vec3 aColor; uniform float uScale; varying float vA; varying vec3 vC;
        void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / max(0.5, -mv.z); vA = aAlpha; vC = aColor; }`,
      fragmentShader: `varying float vA; varying vec3 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float r = dot(d, d) * 4.0; if (r > 1.0) discard; float a = 1.0 - r; gl_FragColor = vec4(vC, vA * a * a);
        #include <colorspace_fragment>
      }`
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
    g.setDrawRange(0, 0);
    this.geo = g;
    scene.add(this.points);
  }
  const pScale = { value: 400 };
  Particles.prototype.emit = function (x, y, z, vx, vy, vz, life, size, r, g, b, grav, grow, drag) {
    const cap = Math.min(this.max, Math.floor(Q().parts * (this.share || 0.5)));
    if (this.n >= cap) return;
    const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b;
    this.life[i] = life; this.ml[i] = life; this.s0[i] = size; this.size[i] = size; this.alpha[i] = 1;
    this.grav[i] = grav || 0; this.grow[i] = grow || 0; this.drag[i] = drag || 0;
  };
  Particles.prototype.update = function (dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] = this.pos[j * 3 + k]; this.vel[i * 3 + k] = this.vel[j * 3 + k]; this.col[i * 3 + k] = this.col[j * 3 + k]; }
          this.life[i] = this.life[j]; this.ml[i] = this.ml[j]; this.s0[i] = this.s0[j]; this.grav[i] = this.grav[j]; this.grow[i] = this.grow[j]; this.drag[i] = this.drag[j];
        }
        continue;
      }
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 2] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      const k = this.life[i] / this.ml[i];
      this.alpha[i] = k < 0.7 ? k / 0.7 : 1;
      this.size[i] = this.s0[i] * (1 + this.grow[i] * (1 - k));
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true; this.aAlpha.needsUpdate = true;
  };
  const glowP = new Particles(1200, true); glowP.share = 0.55;
  const smokeP = new Particles(900, false); smokeP.share = 0.45;

  // petir: pita menghadap kamera
  const BOLT_V = 6000;
  const boltPos = new Float32Array(BOLT_V * 3), boltA = new Float32Array(BOLT_V);
  const boltGeo = new THREE.BufferGeometry();
  const aBP = new THREE.BufferAttribute(boltPos, 3).setUsage(THREE.DynamicDrawUsage), aBA = new THREE.BufferAttribute(boltA, 1).setUsage(THREE.DynamicDrawUsage);
  boltGeo.setAttribute("position", aBP); boltGeo.setAttribute("aA", aBA); boltGeo.setDrawRange(0, 0);
  const boltMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: `attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(vec3(1.0, 0.92, 0.6) * (0.6 + vA), vA); }`
  });
  const boltMesh = new THREE.Mesh(boltGeo, boltMat);
  boltMesh.frustumCulled = false; boltMesh.renderOrder = 7;
  scene.add(boltMesh);
  const bolts = [];

  // gelombang es
  const rings = [];
  const ringGeo = new THREE.RingGeometry(0.82, 1, 48); ringGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0x9fe4ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    m.visible = false; m.renderOrder = 6; scene.add(m);
    rings.push({ m, t: 1, T: 0.5, r: 1 });
  }
  function spawnRing(x, z, r, color, T, y) {
    const R = rings.find((q) => q.t >= q.T) || rings[0];
    R.t = 0; R.T = T || 0.5; R.r = r; R.m.position.set(x, y || 0.12, z); R.m.material.color.set(color); R.m.visible = true;
  }

  // kilat cahaya ledakan
  const flashLight = new THREE.PointLight(0xffa050, 0, 9, 2);
  scene.add(flashLight);

  // lingkar jangkauan dan pratinjau
  const rangeG = new THREE.Group();
  const rangeRing = new THREE.Mesh(new THREE.RingGeometry(0.965, 1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false }));
  const rangeDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, depthWrite: false }));
  rangeG.add(rangeRing); rangeG.add(rangeDisc);
  rangeG.position.y = 0.06; rangeG.visible = false; rangeRing.renderOrder = 8; rangeDisc.renderOrder = 8;
  scene.add(rangeG);
  const selRing = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.32, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
  selRing.visible = false; selRing.renderOrder = 9; scene.add(selRing);
  let ghost = null;

  // ---------- mode aman ----------
  function enterSafe() {
    if (safeMode) return;
    safeMode = true;
    sky.material = new THREE.MeshBasicMaterial({ color: SKIES[Math.max(0, skyI)].hor, side: THREE.BackSide, depthWrite: false, fog: false });
    cloudSea.material = new THREE.MeshBasicMaterial({ color: SKIES[Math.max(0, skyI)].cloud });
    puffs.visible = false; bars.visible = false; boltMesh.visible = false; glowP.points.visible = false; smokeP.points.visible = false;
    if (isl) {
      if (isl.falls) isl.falls.visible = false;
      isl.portals.forEach((p) => { p.children[1].visible = false; });
      isl.halo.visible = false; isl.storm.userData.halo.visible = false;
    }
    for (const v of towerVis.values()) if (v.halo) v.halo.visible = false;
    if (isl && isl.tufts) { isl.tufts.material = MAT.vc; }
    renderer.shadowMap.enabled = false;
    refreshMaterials();
  }
  function refreshMaterials() { scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }

  // ---------- kualitas ----------
  function applyQuality() {
    const q = Q();
    renderer.setPixelRatio(Math.min(q.dpr, window.devicePixelRatio || 1));
    const sh = q.shadows && !safeMode;
    if (renderer.shadowMap.enabled !== sh) { renderer.shadowMap.enabled = sh; refreshMaterials(); }
    if (sun.shadow.mapSize.x !== q.shadowSize) {
      sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    if (isl && isl.tufts) isl.tufts.count = Math.min(isl.tufts.userData.n, q.tufts);
    puffs.count = q.puffs;
    const label = "Grafis: " + (qAuto ? "Otomatis (" + QNAMES[quality] + ")" : QNAMES[quality]);
    $("quality").textContent = label; $("qualityP").textContent = label;
    resize();
  }
  function cycleQuality() {
    if (qAuto) { qAuto = false; quality = 0; }
    else if (quality < 2) quality++;
    else { qAuto = true; quality = TOUCH ? 1 : 2; }
    store.set("bentengQuality", qAuto ? "auto" : quality);
    perf.sum = 0; perf.n = 0; perf.warm = 3;
    applyQuality();
  }
  const perf = { n: 0, sum: 0, warm: 4 };

  // ---------- ukuran layar ----------
  function resize() {
    const w = window.innerWidth || 1280, h = window.innerHeight || 720;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 58 : 45;
    camera.updateProjectionMatrix();
    pScale.value = h * renderer.getPixelRatio() * 0.5 / Math.tan((camera.fov * Math.PI) / 360);
    cam.fit = fitDist();
  }
  window.addEventListener("resize", resize);

  // ---------- kamera ----------
  const cam = { yaw: 0.55, pitch: 0.86, dist: 40, tx: 0, tz: 0, ty: 0, gyaw: 0.55, gpitch: 0.92, gdist: 40, gtx: 0, gtz: 0, fit: 40, shake: 0, auto: true };
  function fitDist() {
    const R = isl ? isl.def.R + 2.5 : 20;
    const vf = (camera.fov * Math.PI) / 360, hf = Math.atan(Math.tan(vf) * camera.aspect);
    return R / Math.sin(Math.min(vf, hf)) * 0.88;
  }
  function resetCam() { cam.gyaw = 0.55; cam.gpitch = 0.86; cam.gdist = cam.fit; cam.gtx = 0; cam.gtz = 0; }
  function updateCamera(dt, realDt) {
    if (state.mode !== "play") { cam.gyaw += realDt * 0.06; cam.gdist = cam.fit * 1.08; cam.gpitch = 0.62; cam.gtx = 0; cam.gtz = 0; }
    const k = 1 - Math.exp(-realDt * 9);
    cam.yaw = lerp(cam.yaw, cam.gyaw, k); cam.pitch = lerp(cam.pitch, cam.gpitch, k); cam.dist = lerp(cam.dist, cam.gdist, k);
    cam.tx = lerp(cam.tx, cam.gtx, k); cam.tz = lerp(cam.tz, cam.gtz, k);
    const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
    let sx = 0, sy = 0;
    if (cam.shake > 0) { cam.shake = Math.max(0, cam.shake - realDt * 2.5); sx = (rand() - 0.5) * cam.shake * 0.6; sy = (rand() - 0.5) * cam.shake * 0.6; }
    camera.position.set(cam.tx + Math.sin(cam.yaw) * cp * cam.dist + sx, sp * cam.dist + sy, cam.tz + Math.cos(cam.yaw) * cp * cam.dist);
    camera.lookAt(cam.tx, -0.5, cam.tz);
    camera.updateMatrixWorld();
  }
  function panBy(dx, dy) {
    const k = cam.gdist * 0.0017;
    const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw), fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
    cam.gtx -= (rx * dx - fx * dy) * k; cam.gtz -= (rz * dx - fz * dy) * k;
    const R = isl ? isl.def.R : 18, l = hyp(cam.gtx, cam.gtz);
    if (l > R * 0.8) { cam.gtx *= (R * 0.8) / l; cam.gtz *= (R * 0.8) / l; }
  }
  function rotateBy(dx, dy) { cam.gyaw -= dx * 0.0065; cam.gpitch = clamp(cam.gpitch + dy * 0.0045, 0.42, 1.38); }
  function zoomBy(f) { cam.gdist = clamp(cam.gdist * f, 13, cam.fit * 1.5); }

  // proyeksi ke layar
  const _pv = new THREE.Vector3();
  function project(x, y, z, out) {
    _pv.set(x, y, z).project(camera);
    const w = window.innerWidth || 1280, h = window.innerHeight || 720;
    out = out || {};
    out.x = (_pv.x * 0.5 + 0.5) * w; out.y = (-_pv.y * 0.5 + 0.5) * h; out.z = _pv.z;
    return out;
  }
  // pijakan terdekat di bawah titik layar
  function pickPad(px, py) {
    if (!isl) return null;
    let best = null, bd = Infinity;
    const a = {}, b = {}, s = {};
    const rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
    for (const p of isl.PR.pads) {
      project(p.x, 0.25, p.z, a); project(p.x, 2.4, p.z, b); project(p.x + rx * 1.35, 0.25, p.z + rz * 1.35, s);
      if (a.z > 1) continue;
      const rad = Math.max(22, hyp(s.x - a.x, s.y - a.y));
      const vx = b.x - a.x, vy = b.y - a.y, l2 = vx * vx + vy * vy || 1;
      const t = clamp(((px - a.x) * vx + (py - a.y) * vy) / l2, 0, 1);
      const d = hyp(px - a.x - vx * t, py - a.y - vy * t) / rad;
      if (d < 1 && d < bd) { bd = d; best = p; }
    }
    return best;
  }

  // ---------- keadaan ----------
  const progress = (() => { try { return JSON.parse(store.get("bentengAwan") || "null") || null; } catch (e) { return null; } })() || { stars: [0, 0, 0], best: [0, 0, 0] };
  const state = { mode: "menu", paused: false, speed: 1, islSel: 0, gameMode: "normal", sel: null, pick: null, sellArm: 0, toastT: 0, bannerT: 0, hintT: 0, thinkT: 0, resultShown: false, toastQueue: [] };
  let G = null;
  const towerVis = new Map();

  function saveProgress() { store.set("bentengAwan", JSON.stringify(progress)); }
  function unlocked(i) { return i === 0 || progress.stars[i - 1] > 0; }

  function newGame(demo) {
    buildIsland(state.islSel);
    G = C.newGame(state.islSel, demo ? "normal" : state.gameMode, 1 + Math.floor(rand() * 1e6));
    G.demo = !!demo;
    for (const v of towerVis.values()) { scene.remove(v.root); }
    towerVis.clear();
    glowP.n = 0; smokeP.n = 0; bolts.length = 0;
    state.sel = null; state.pick = null; closeCtx();
  }

  // ---------- masukan ----------
  const pointers = new Map();
  let drag = null;
  const padEl = $("pad");
  padEl.addEventListener("contextmenu", (e) => e.preventDefault());
  padEl.addEventListener("pointerdown", (e) => {
    unlockAudio();
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t0: performance.now(), btn: e.button || 0 });
    if (padEl.setPointerCapture) try { padEl.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
    if (pointers.size === 1) drag = { moved: false, pan: (e.button === 2 || e.shiftKey) };
    else if (pointers.size === 2) { drag = { moved: true, two: true }; const [p1, p2] = [...pointers.values()]; drag.d0 = hyp(p1.x - p2.x, p1.y - p2.y); drag.mx = (p1.x + p2.x) / 2; drag.my = (p1.y + p2.y) / 2; }
    if (e.preventDefault) e.preventDefault();
  });
  padEl.addEventListener("pointermove", (e) => {
    const p = pointers.get(e.pointerId);
    if (!p || !drag) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (state.mode !== "play") return;
    if (drag.two && pointers.size >= 2) {
      const [p1, p2] = [...pointers.values()];
      const d = hyp(p1.x - p2.x, p1.y - p2.y), mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
      if (drag.d0 > 10 && d > 10) zoomBy(drag.d0 / d);
      panBy(mx - drag.mx, my - drag.my);
      drag.d0 = d; drag.mx = mx; drag.my = my;
      return;
    }
    if (!drag.moved && hyp(p.x - p.x0, p.y - p.y0) > 8) drag.moved = true;
    if (drag.moved) { if (drag.pan) panBy(dx, dy); else rotateBy(dx, dy); }
  });
  const endPointer = (e) => {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (!p) return;
    if (drag && !drag.moved && !drag.two && pointers.size === 0 && performance.now() - p.t0 < 700) tapAt(p.x, p.y);
    if (pointers.size === 0) drag = null;
  };
  padEl.addEventListener("pointerup", endPointer);
  padEl.addEventListener("pointercancel", (e) => { pointers.delete(e.pointerId); if (!pointers.size) drag = null; });
  padEl.addEventListener("wheel", (e) => { if (state.mode === "play") { zoomBy(Math.exp((e.deltaY || 0) * 0.0012)); if (e.preventDefault) e.preventDefault(); } }, { passive: false });

  function tapAt(x, y) {
    if (state.mode !== "play" || state.paused || !G || G.over) return;
    const pad = pickPad(x, y);
    if (!pad) { closeCtx(); return; }
    selectPad(pad.id);
  }

  const keys = {};
  window.addEventListener("keydown", (e) => {
    unlockAudio();
    if (e.repeat) return;
    keys[e.code] = true;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].indexOf(e.code) >= 0 && e.preventDefault) e.preventDefault();
    if (e.code === "KeyM") toggleSound();
    if (e.code === "KeyG") cycleQuality();
    if (state.mode === "menu") { if (e.code === "Enter" || e.code === "Space") startGame(); return; }
    if (state.mode !== "play") return;
    if (e.code === "Escape") { if (state.sel != null && !state.paused) closeCtx(); else togglePause(); return; }
    if (e.code === "KeyP") { togglePause(); return; }
    if (state.paused) return;
    if (e.code === "Space") waveButton();
    if (e.code === "KeyF") cycleSpeed();
    if (e.code === "KeyR") resetCam();
    if (e.code === "Equal" || e.code === "NumpadAdd") zoomBy(0.85);
    if (e.code === "Minus" || e.code === "NumpadSubtract") zoomBy(1.18);
    const n = ["Digit1", "Digit2", "Digit3", "Digit4"].indexOf(e.code);
    if (n >= 0 && state.sel != null) chooseType(C.TOWER_ORDER[n]);
    if (e.code === "KeyU") upgradeSel();
    if (e.code === "KeyX") sellSel();
    if (e.code === "KeyT") modeSel();
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });
  window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
  function keyCamera(dt) {
    if (state.mode !== "play" || state.paused) return;
    if (keys.KeyQ) cam.gyaw += dt * 1.6;
    if (keys.KeyE) cam.gyaw -= dt * 1.6;
    const s = 420 * dt;
    if (keys.KeyW || keys.ArrowUp) panBy(0, s);
    if (keys.KeyS || keys.ArrowDown) panBy(0, -s);
    if (keys.KeyA || keys.ArrowLeft) panBy(s, 0);
    if (keys.KeyD || keys.ArrowRight) panBy(-s, 0);
  }

  // ---------- panel menara ----------
  const ctx = $("ctx");
  function towerOnPad(id) { return G ? G.towers.find((t) => t.pad === id) : null; }
  function selectPad(id) {
    state.sel = id; state.pick = null; state.sellArm = 0;
    ctx.classList.add("on"); document.body.classList.add("ctx");
    hideHint();
    sfx("tap");
    refreshCtx();
  }
  function closeCtx() {
    state.sel = null; state.pick = null; state.sellArm = 0;
    ctx.classList.remove("on"); document.body.classList.remove("ctx");
    if (ghost) { scene.remove(ghost.root); ghost = null; }
  }
  function chooseType(type) {
    if (state.sel == null || towerOnPad(state.sel)) return;
    const T = C.TOWERS[type];
    if (state.pick === type) {
      if (G.gold < T.cost[0]) { toast("Koin belum cukup untuk " + T.name + "."); sfx("no"); return; }
      const tw = C.build(G, state.sel, type);
      if (tw) { state.pick = null; if (ghost) { scene.remove(ghost.root); ghost = null; } refreshCtx(); }
      return;
    }
    state.pick = type;
    if (ghost) scene.remove(ghost.root);
    ghost = makeTowerVis(type, 0, true);
    const pad = G.P.pads[state.sel];
    ghost.root.position.set(pad.x, 0, pad.z);
    scene.add(ghost.root);
    sfx("tap");
    refreshCtx();
  }
  function upgradeSel() {
    const tw = state.sel != null && towerOnPad(state.sel);
    if (!tw) return;
    if (!C.upgrade(G, tw)) { if (tw.level < 2) { toast("Koin belum cukup untuk meningkatkan."); sfx("no"); } return; }
    refreshCtx();
  }
  function sellSel() {
    const tw = state.sel != null && towerOnPad(state.sel);
    if (!tw) return;
    if (!state.sellArm) { state.sellArm = 2.5; refreshCtx(); return; }
    C.sell(G, tw);
    state.sellArm = 0;
    refreshCtx();
  }
  function modeSel() {
    const tw = state.sel != null && towerOnPad(state.sel);
    if (!tw || tw.type === "es") return;
    C.cycleMode(tw); sfx("tap"); refreshCtx();
  }
  const MODE_NAME = { depan: "terdepan", kuat: "terkuat", dekat: "terdekat" };
  function refreshCtx() {
    if (state.sel == null || !G) return;
    const tw = towerOnPad(state.sel);
    $("buildPane").style.display = tw ? "none" : "block";
    $("towerPane").style.display = tw ? "block" : "none";
    if (!tw) {
      $("ctxName").textContent = state.pick ? C.TOWERS[state.pick].name : "Bangun menara";
      $("ctxSub").textContent = state.pick ? "ketuk lagi untuk memasang" : "pilih satu";
      for (const t of C.TOWER_ORDER) {
        const b = $("tb_" + t), T = C.TOWERS[t];
        b.querySelector(".co").textContent = state.pick === t ? "Pasang " + T.cost[0] : T.cost[0];
        b.classList.toggle("sel", state.pick === t);
        b.classList.toggle("poor", G.gold < T.cost[0]);
      }
      const T = state.pick && C.TOWERS[state.pick];
      $("buildDesc").textContent = T ? T.desc + " Jangkauan " + T.range[0].toFixed(1).replace(".", ",") + " m." : "Pilih menara, lalu ketuk sekali lagi untuk memasang.";
    } else {
      const T = C.TOWERS[tw.type], lv = tw.level;
      $("ctxName").textContent = T.name;
      $("ctxSub").textContent = "Level " + (lv + 1) + " " + "★".repeat(lv + 1) + "☆".repeat(2 - lv);
      const uc = C.upgradeCost(tw);
      const up = $("btnUp");
      up.textContent = uc === Infinity ? "Level maks" : "Tingkatkan · " + uc;
      up.disabled = uc === Infinity || G.gold < uc;
      $("btnMode").textContent = tw.type === "es" ? "Sasaran: semua" : "Sasaran: " + MODE_NAME[tw.mode];
      $("btnMode").disabled = tw.type === "es";
      const sv = C.sellValue(tw);
      const sb = $("btnSell");
      sb.textContent = state.sellArm ? "Yakin? +" + sv : "Jual · +" + sv;
      sb.classList.toggle("warn", !!state.sellArm);
      const rate = T.rate[lv];
      let s = "Kerusakan <b>" + T.dmg[lv] + "</b> · tiap <b>" + rate.toFixed(2).replace(".", ",") + " dtk</b> · jangkauan <b>" + T.range[lv].toFixed(1).replace(".", ",") + " m</b>";
      if (T.chain) s += " · lompat <b>" + T.chain[lv] + "</b>";
      if (T.slow) s += " · lambat <b>" + Math.round(T.slow[lv] * 100) + "%</b>";
      if (T.splash) s += " · ledakan <b>" + T.splash[lv].toFixed(1).replace(".", ",") + " m</b>";
      s += T.air ? " · kena udara" : " · <b>tidak</b> kena udara";
      if (uc !== Infinity) s += "<br>Level berikut: kerusakan <b>" + T.dmg[lv + 1] + "</b>, jangkauan <b>" + T.range[lv + 1].toFixed(1).replace(".", ",") + " m</b>";
      $("towerStats").innerHTML = s;
    }
  }
  C.TOWER_ORDER.forEach((t) => $("tb_" + t).addEventListener("click", () => chooseType(t)));
  $("btnUp").addEventListener("click", upgradeSel);
  $("btnSell").addEventListener("click", sellSel);
  $("btnMode").addEventListener("click", modeSel);
  $("ctxClose").addEventListener("click", closeCtx);

  // ---------- tombol ----------
  function waveButton() {
    if (!G || G.over || G.demo) return;
    const b = C.callWave(G);
    if (b > 1) toast("Dipanggil lebih awal: +" + b + " koin");
  }
  function cycleSpeed() { state.speed = state.speed >= 3 ? 1 : state.speed + 1; $("btnSpeed").textContent = state.speed + "×"; sfx("tap"); }
  $("btnWave").addEventListener("click", () => { unlockAudio(); waveButton(); });
  $("btnSpeed").addEventListener("click", cycleSpeed);
  $("btnPause").addEventListener("click", () => togglePause());
  $("btnSound").addEventListener("click", () => { unlockAudio(); toggleSound(); });
  $("sound").addEventListener("click", () => { unlockAudio(); toggleSound(); });
  $("quality").addEventListener("click", cycleQuality);
  $("qualityP").addEventListener("click", cycleQuality);
  $("play").addEventListener("click", () => startGame());
  $("resume").addEventListener("click", () => togglePause(false));
  $("restart").addEventListener("click", () => { state.paused = false; startGame(); });
  $("toMenu").addEventListener("click", () => toMenu());
  $("again").addEventListener("click", () => startGame());
  $("resMenu").addEventListener("click", () => toMenu());
  $("nextIsl").addEventListener("click", () => { if (state.islSel < 2 && unlocked(state.islSel + 1)) { state.islSel++; state.gameMode = "normal"; renderMenu(); startGame(); } });
  $("modeNormal").addEventListener("click", () => { state.gameMode = "normal"; renderMenu(); });
  $("modeEndless").addEventListener("click", () => { state.gameMode = "tanpa"; renderMenu(); });

  const SW = ["linear-gradient(180deg,#8fd06a,#5f9e3e)", "linear-gradient(180deg,#e7c86a,#a39a3c)", "linear-gradient(180deg,#8fb7a6,#5d5a86)"];
  function renderMenu() {
    const box = $("islands");
    if (!box.children.length) {
      C.ISLANDS.forEach((d, i) => {
        const b = document.createElement("button");
        b.className = "isl"; b.id = "isl" + i;
        b.addEventListener("click", () => {
          if (!unlocked(i)) { $("islDesc").textContent = "Menangkan " + C.ISLANDS[i - 1].name + " dulu untuk membuka pulau ini."; sfx("no"); return; }
          if (state.islSel !== i) { state.islSel = i; newGame(true); }
          renderMenu(); sfx("tap");
        });
        box.appendChild(b);
      });
    }
    C.ISLANDS.forEach((d, i) => {
      const b = $("isl" + i) || box.children[i];
      const st = progress.stars[i];
      b.className = "isl" + (state.islSel === i ? " sel" : "") + (unlocked(i) ? "" : " lock");
      b.innerHTML = '<span class="sw" style="background:' + SW[i] + '"></span><b>' + d.name + '</b><span class="st">' + "★".repeat(st) + '<span class="off">' + "★".repeat(3 - st) + "</span></span><small>" + (unlocked(i) ? d.waves + " gelombang" + (progress.best[i] ? " · tanpa batas " + progress.best[i] : "") : "🔒 terkunci") + "</small>";
    });
    const d = C.ISLANDS[state.islSel];
    $("islDesc").textContent = d.tag;
    $("modeNormal").classList.toggle("sel", state.gameMode === "normal");
    $("modeEndless").classList.toggle("sel", state.gameMode === "tanpa");
    $("play").textContent = state.gameMode === "tanpa" ? "Main tanpa batas" : "Main " + d.name;
  }

  function showOverlay(id) { for (const o of ["menu", "pause", "result"]) $(o).classList.toggle("on", o === id); }
  function startGame() {
    unlockAudio();
    if (!unlocked(state.islSel)) state.islSel = 0;
    state.mode = "play"; state.paused = false; state.resultShown = false; state.speed = 1; $("btnSpeed").textContent = "1×";
    newGame(false);
    showOverlay(null);
    $("hud").classList.add("on");
    $("back").style.display = "none";
    resetCam(); cam.yaw = cam.gyaw - 0.6; cam.dist = cam.fit * 1.25;
    state.hintT = 0; $("hint").style.opacity = "1";
    banner(G.def.name, 2.2);
    if (state.gameMode === "tanpa") toast("Tanpa batas: gelombang terus datang. Bertahan selama mungkin.");
    sfx("start");
  }
  function togglePause(on) {
    if (state.mode !== "play") return;
    state.paused = on == null ? !state.paused : on;
    showOverlay(state.paused ? "pause" : null);
  }
  function toMenu() {
    state.mode = "menu"; state.paused = false;
    $("hud").classList.remove("on");
    if (!EMBED) $("back").style.display = "";
    showOverlay("menu");
    newGame(true);
    renderMenu();
  }
  function endGame() {
    state.mode = "result"; state.resultShown = true;
    closeCtx();
    const won = G.won, endless = G.mode === "tanpa";
    const stars = won ? C.stars(G) : 0;
    let text;
    if (endless) {
      const reached = Math.max(0, G.wave - 1);
      if (reached > progress.best[G.islandIdx]) { progress.best[G.islandIdx] = reached; text = "Rekor baru! Kamu bertahan " + reached + " gelombang penuh."; }
      else text = "Kamu bertahan " + reached + " gelombang penuh. Rekor: " + progress.best[G.islandIdx] + ".";
      $("resTitle").textContent = "Inti pecah";
    } else if (won) {
      const before = progress.stars[G.islandIdx];
      progress.stars[G.islandIdx] = Math.max(before, stars);
      $("resTitle").textContent = "Pulau aman!";
      text = G.islandIdx < 2 ? (before === 0 ? C.ISLANDS[G.islandIdx + 1].name + " sekarang terbuka." : "Coba lagi untuk bintang lebih banyak.") : (stars < 3 ? "Bisa kamu jaga dengan nyawa lebih utuh?" : "Semua pulau aman. Coba mode tanpa batas.");
    } else {
      $("resTitle").textContent = "Inti pecah";
      text = "Pertahanan jebol di gelombang " + G.wave + ". Coba menara lain atau tingkatkan yang dekat jalan.";
    }
    saveProgress();
    $("resStars").innerHTML = endless ? "" : "★".repeat(stars) + '<span class="off">' + "★".repeat(3 - stars) + "</span>";
    $("resText").textContent = text;
    $("resWave").textContent = endless ? Math.max(0, G.wave - 1) : G.wave + "/" + G.totalWaves;
    $("resKills").textContent = G.kills;
    $("resLives").textContent = G.lives;
    const canNext = won && !endless && G.islandIdx < 2;
    $("nextIsl").style.display = canNext ? "" : "none";
    showOverlay("result");
    sfx(won ? "win" : "lose");
  }

  // ---------- suara ----------
  const audio = { ctx: null, ready: false, muted: store.get("bentengMute") === "1", last: {}, beat: 0, nextBeat: 0 };
  function unlockAudio() {
    if (audio.ready) { if (audio.ctx.state === "suspended" && audio.ctx.resume) audio.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx2 = new AC();
      audio.ctx = ctx2;
      audio.master = ctx2.createGain(); audio.master.gain.value = audio.muted ? 0 : 0.75;
      const comp = ctx2.createDynamicsCompressor();
      audio.master.connect(comp); comp.connect(ctx2.destination);
      const len = Math.floor(ctx2.sampleRate * 1.5), buf = ctx2.createBuffer(1, len, ctx2.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      audio.noise = buf;
      const src = ctx2.createBufferSource(); src.buffer = buf; src.loop = true;
      const wf = ctx2.createBiquadFilter(); wf.type = "bandpass"; wf.frequency.value = 420; wf.Q.value = 0.6;
      audio.wind = ctx2.createGain(); audio.wind.gain.value = 0.025;
      src.connect(wf); wf.connect(audio.wind); audio.wind.connect(audio.master);
      src.start(0);
      audio.music = ctx2.createGain(); audio.music.gain.value = 0.5; audio.music.connect(audio.master);
      audio.ready = true;
      audio.nextBeat = ctx2.currentTime + 0.2;
    } catch (e) { audio.ready = false; }
  }
  function tone(type, f0, f1, dur, vol, when, dest) {
    if (!audio.ready || audio.muted) return;
    const ctx2 = audio.ctx, t = (when != null && when > 1 ? when : ctx2.currentTime + (when || 0));
    const o = ctx2.createOscillator(), g = ctx2.createGain();
    o.type = type; o.frequency.setValueAtTime(Math.max(20, f0), t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest || audio.master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(freq, q, dur, vol, type, when) {
    if (!audio.ready || audio.muted) return;
    const ctx2 = audio.ctx, t = ctx2.currentTime + (when || 0);
    const s = ctx2.createBufferSource(); s.buffer = audio.noise;
    const f = ctx2.createBiquadFilter(); f.type = type || "bandpass"; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    const g = ctx2.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(audio.master);
    s.start(t, rand() * 1.0); s.stop(t + dur + 0.05);
  }
  function sfx(name) {
    if (!audio.ready || audio.muted) return;
    const now = audio.ctx.currentTime;
    const gap = { arrow: 0.05, cannon: 0.08, boom: 0.06, frost: 0.12, zap: 0.08, kill: 0.04, coin: 0.06, leak: 0.2, hit: 0.03 }[name] || 0;
    if (gap && audio.last[name] && now - audio.last[name] < gap) return;
    audio.last[name] = now;
    const v = G && G.demo ? 0.3 : 1;
    switch (name) {
      case "arrow": noise(2600, 1.2, 0.07, 0.1 * v, "highpass"); tone("triangle", 880, 420, 0.08, 0.05 * v); break;
      case "cannon": tone("sine", 130, 45, 0.35, 0.28 * v); noise(500, 0.8, 0.25, 0.2 * v, "lowpass"); break;
      case "boom": noise(900, 0.6, 0.45, 0.3 * v, "lowpass"); tone("sine", 90, 30, 0.45, 0.25 * v); break;
      case "frost": [1568, 2093, 2637].forEach((f, i) => tone("sine", f, f * 0.98, 0.25, 0.04 * v, i * 0.035)); break;
      case "zap": tone("sawtooth", 1500, 260, 0.16, 0.08 * v); noise(4000, 0.7, 0.12, 0.08 * v, "highpass"); break;
      case "kill": tone("sine", 520 + rand() * 120, 980, 0.07, 0.07 * v); break;
      case "coin": tone("triangle", 1320, 1320, 0.08, 0.04 * v); tone("triangle", 1760, 1760, 0.1, 0.035 * v, 0.05); break;
      case "leak": tone("square", 240, 110, 0.4, 0.09); noise(300, 1, 0.3, 0.15, "lowpass"); break;
      case "wave": tone("sawtooth", 196, 208, 0.9, 0.06); tone("sawtooth", 294, 311, 0.9, 0.045, 0.02); tone("sine", 98, 98, 1.0, 0.1); break;
      case "boss": tone("sawtooth", 110, 98, 1.4, 0.09); tone("sawtooth", 165, 147, 1.4, 0.06); noise(200, 0.7, 1.2, 0.18, "lowpass"); break;
      case "build": noise(320, 0.8, 0.18, 0.25, "lowpass"); tone("triangle", 220, 180, 0.12, 0.08); tone("triangle", 330, 300, 0.1, 0.05, 0.08); break;
      case "upgrade": [0, 4, 7, 12].forEach((s, i) => tone("triangle", 523 * Math.pow(2, s / 12), 523 * Math.pow(2, s / 12), 0.2, 0.06, i * 0.06)); break;
      case "sell": [12, 7, 0].forEach((s, i) => tone("triangle", 660 * Math.pow(2, s / 12), 660 * Math.pow(2, s / 12), 0.12, 0.05, i * 0.06)); break;
      case "tap": tone("sine", 900, 760, 0.05, 0.04); break;
      case "no": tone("square", 180, 150, 0.12, 0.05); break;
      case "start": [0, 7, 12].forEach((s, i) => tone("triangle", 392 * Math.pow(2, s / 12), 392 * Math.pow(2, s / 12), 0.3, 0.06, i * 0.09)); break;
      case "win": [0, 4, 7, 12, 16].forEach((s, i) => tone("triangle", 440 * Math.pow(2, s / 12), 440 * Math.pow(2, s / 12), 0.5, 0.08, i * 0.12)); break;
      case "lose": [0, -3, -7, -12].forEach((s, i) => tone("triangle", 330 * Math.pow(2, s / 12), 330 * Math.pow(2, s / 12), 0.5, 0.08, i * 0.16)); break;
      case "hit": tone("square", 300 + rand() * 100, 200, 0.03, 0.02 * v); break;
    }
  }
  // musik lembut: kalimba pentatonik
  const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
  const CHORDS = [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]];
  function updateMusic() {
    if (!audio.ready || audio.muted) return;
    const now = audio.ctx.currentTime;
    const tempo = state.mode === "play" && G && G.phase === "wave" ? 0.3 : 0.42;
    audio.music.gain.value = state.mode === "play" ? 0.5 : 0.3;
    while (audio.nextBeat < now + 0.15) {
      const b = audio.beat++, t = audio.nextBeat;
      const ch = CHORDS[Math.floor(b / 8) % 4];
      const root = skyI === 2 ? 233 : skyI === 1 ? 247 : 262;
      if (b % 8 === 0) tone("sine", root / 2 * Math.pow(2, ch[0] / 12), root / 2 * Math.pow(2, ch[0] / 12), 1.6, 0.06, t, audio.music);
      if (b % 2 === 0 || rand() < 0.35) {
        const n = SCALE[Math.floor(rand() * SCALE.length)] + (rand() < 0.5 ? ch[1] % 2 : 0);
        const f = root * Math.pow(2, n / 12);
        tone("sine", f, f, 0.5, 0.035, t, audio.music); tone("triangle", f * 2, f * 2, 0.16, 0.012, t, audio.music);
      }
      audio.nextBeat += tempo;
    }
    if (audio.nextBeat < now) audio.nextBeat = now + 0.1;
  }
  function toggleSound() {
    audio.muted = !audio.muted;
    store.set("bentengMute", audio.muted ? "1" : "0");
    if (audio.ready) audio.master.gain.value = audio.muted ? 0 : 0.75;
    soundLabels();
  }
  function soundLabels() { $("sound").textContent = "Suara: " + (audio.muted ? "mati" : "nyala"); $("btnSound").textContent = audio.muted ? "🔇" : "🔊"; }

  // ---------- tulisan melayang, toast, spanduk ----------
  const floats = [];
  const floatBox = $("floats");
  function spawnFloat(text, x, y, z, bad) {
    let f = floats.find((q) => q.t <= 0);
    if (!f) {
      if (floats.length >= 24) return;
      const el = document.createElement("div");
      floatBox.appendChild(el);
      f = { el, t: 0 }; floats.push(f);
    }
    f.el.className = "float" + (bad ? " bad" : "");
    f.el.textContent = text; f.x = x; f.y = y; f.z = z; f.t = 1.0; f.el.style.opacity = "1";
  }
  function updateFloats(dt) {
    const o = {};
    for (const f of floats) {
      if (f.t <= 0) continue;
      f.t -= dt; f.y += dt * 1.4;
      project(f.x, f.y, f.z, o);
      f.el.style.transform = "translate(" + (o.x - 12).toFixed(1) + "px," + (o.y - 10).toFixed(1) + "px)";
      f.el.style.opacity = f.t <= 0 ? "0" : String(Math.min(1, f.t * 2.5));
    }
  }
  function toast(msg, secs) {
    const t = $("toast");
    if (state.toastT > 0.6 && state.toastQueue.length < 3 && t.textContent !== msg) { state.toastQueue.push([msg, secs]); return; }
    t.textContent = msg; t.classList.add("on"); state.toastT = secs || 3;
  }
  function banner(msg, secs) { const b = $("banner"); b.textContent = msg; b.classList.add("on"); state.bannerT = secs || 1.8; }
  function hideHint() { if (state.hintT >= 0) { state.hintT = -1; $("hint").style.opacity = "0"; } }

  const TYPE_TIP = {
    kepik: "Kepik Lari: cepat tapi rapuh. Panah yang cepat cocok untuknya.",
    gumpal: "Gumpal Lendir membelah jadi dua saat pecah. Meriam mengenai keduanya sekaligus.",
    burung: "Burung Badai terbang lurus ke inti, tidak lewat jalan. Meriam tidak bisa mengenainya.",
    kura: "Kura Besi berzirah tebal: panah dan meriam kurang mempan. Petir dan Es menembus zirah.",
    raksasa: "Raksasa Lumut datang! Kalau lolos, ia merusak inti 5 nyawa."
  };
  const TYPE_COL = { kumbang: "#7d8797", kepik: "#e0463c", gumpal: "#63d66e", gumpalkecil: "#63d66e", burung: "#6a70d8", kura: "#9aa8ba", raksasa: "#b6c46a" };

  // ---------- kejadian dari logika ----------
  function handleEvents() {
    if (!G) return;
    const live = !G.demo;
    for (const e of G.ev) {
      switch (e.t) {
        case "fire": {
          const v = towerVis.get(e.tw.id);
          if (v) v.recoil = 1;
          if (e.type === "panah") sfx("arrow");
          else if (e.type === "meriam") {
            sfx("cannon");
            if (v) { const m = muzzleWorld(v); for (let i = 0; i < 6; i++) smokeP.emit(m.x, m.y, m.z, (rand() - 0.5) * 1.2, 0.6 + rand(), (rand() - 0.5) * 1.2, 0.8, 0.9, 0.75, 0.72, 0.7, -0.3, 2.2, 1.5); }
          }
          break;
        }
        case "pulse": {
          spawnRing(e.tw.x, e.tw.z, e.r, 0x9fe4ff, 0.55);
          if (e.n) sfx("frost");
          for (let i = 0; i < 10; i++) { const a = rand() * 6.28, r = rand() * e.r; glowP.emit(e.tw.x + Math.cos(a) * r, 0.3 + rand() * 0.6, e.tw.z + Math.sin(a) * r, 0, 0.5 + rand() * 0.6, 0, 0.7, 0.3, 0.6, 0.85, 1.0, 0, 0.5, 0); }
          break;
        }
        case "zap": {
          bolts.push({ pts: e.pts, t: 0, T: 0.22, jit: [] });
          sfx("zap");
          for (let i = 1; i < e.pts.length; i++) for (let k = 0; k < 5; k++) glowP.emit(e.pts[i][0], e.pts[i][1], e.pts[i][2], (rand() - 0.5) * 4, rand() * 3, (rand() - 0.5) * 4, 0.35, 0.25, 1.0, 0.9, 0.5, 6, 0, 2);
          break;
        }
        case "hit":
          for (let k = 0; k < 3; k++) glowP.emit(e.x, e.y, e.z, (rand() - 0.5) * 2.5, rand() * 2, (rand() - 0.5) * 2.5, 0.25, 0.18, 1.0, 0.85, 0.6, 5, 0, 2);
          sfx("hit");
          break;
        case "boom": {
          sfx("boom");
          cam.shake = Math.max(cam.shake, live ? 0.25 : 0.1);
          flashLight.position.set(e.x, 1.2, e.z); flashLight.intensity = 30;
          for (let i = 0; i < 16; i++) { const a = rand() * 6.28, s = 1 + rand() * 3; glowP.emit(e.x, 0.4, e.z, Math.cos(a) * s, 1.5 + rand() * 3, Math.sin(a) * s, 0.35 + rand() * 0.25, 0.6, 1.0, 0.55 + rand() * 0.3, 0.15, 6, 0.5, 2.5); }
          for (let i = 0; i < 10; i++) { const a = rand() * 6.28, s = 0.5 + rand() * 1.5; smokeP.emit(e.x, 0.4, e.z, Math.cos(a) * s, 0.8 + rand(), Math.sin(a) * s, 0.9 + rand() * 0.6, 1.0, 0.45, 0.42, 0.4, -0.2, 2.5, 1.8); }
          spawnRing(e.x, e.z, e.r, 0xffa050, 0.35);
          break;
        }
        case "kill": {
          const col = new THREE.Color(TYPE_COL[e.type] || "#ffffff");
          const y = e.fly ? 3.3 : 0.5;
          for (let i = 0; i < (e.type === "raksasa" ? 40 : 12); i++) { const a = rand() * 6.28, s = 1 + rand() * 2.5; smokeP.emit(e.x, y, e.z, Math.cos(a) * s, 1 + rand() * 2.5, Math.sin(a) * s, 0.6 + rand() * 0.4, 0.45, col.r, col.g, col.b, 7, 0.2, 1.2); }
          for (let i = 0; i < 6; i++) glowP.emit(e.x, y + 0.3, e.z, (rand() - 0.5) * 2, 1.5 + rand() * 1.5, (rand() - 0.5) * 2, 0.5, 0.3, 1.0, 0.85, 0.4, 3, 0, 1);
          if (live) { spawnFloat("+" + e.reward, e.x, y + 0.8, e.z); bumpGold(); }
          sfx("kill"); if (live) sfx("coin");
          if (e.type === "raksasa") { cam.shake = 0.5; sfx("boom"); }
          break;
        }
        case "leak":
          isl.coreShake = 1;
          if (live) {
            sfx("leak");
            const f = $("flash"); f.style.opacity = "1"; setTimeout(() => { f.style.opacity = "0"; }, 160);
            spawnFloat("−" + e.lives + " ❤", G.P.core[0], 3.6, G.P.core[1], true);
          }
          for (let i = 0; i < 14; i++) { const a = rand() * 6.28; glowP.emit(G.P.core[0], 2.5, G.P.core[1], Math.cos(a) * 3, rand() * 3, Math.sin(a) * 3, 0.5, 0.35, 1.0, 0.35, 0.35, 4, 0, 1); }
          break;
        case "wave":
          if (live) {
            const last = G.totalWaves !== Infinity && e.n === G.totalWaves;
            banner(last ? "Gelombang terakhir!" : "Gelombang " + e.n, 1.8);
            sfx(e.types.indexOf("raksasa") >= 0 ? "boss" : "wave");
          }
          break;
        case "newType":
          if (live && TYPE_TIP[e.type]) toast(TYPE_TIP[e.type], 5);
          break;
        case "build": {
          if (live) sfx("build");
          const v = ensureTowerVis(e.tw); v.pop = 1;
          for (let i = 0; i < 14; i++) { const a = rand() * 6.28; smokeP.emit(e.tw.x + Math.cos(a) * 0.9, 0.35, e.tw.z + Math.sin(a) * 0.9, Math.cos(a) * 1.5, 0.5 + rand() * 0.6, Math.sin(a) * 1.5, 0.7, 0.7, 0.85, 0.8, 0.7, 0, 1.5, 2.5); }
          if (live) refreshCtx();
          break;
        }
        case "upgrade": {
          if (live) sfx("upgrade");
          const v = towerVis.get(e.tw.id);
          if (v) { scene.remove(v.root); towerVis.delete(e.tw.id); }
          const nv = ensureTowerVis(e.tw); nv.pop = 1;
          for (let i = 0; i < 20; i++) { const a = rand() * 6.28; glowP.emit(e.tw.x + Math.cos(a) * 0.9, 0.4 + rand() * 2.5, e.tw.z + Math.sin(a) * 0.9, 0, 1 + rand(), 0, 0.9, 0.3, 1.0, 0.85, 0.35, 0, 0, 0); }
          spawnRing(e.tw.x, e.tw.z, 1.6, 0xffd36b, 0.5);
          break;
        }
        case "sell": {
          if (live) { sfx("sell"); spawnFloat("+" + e.v, e.tw.x, 2.5, e.tw.z); bumpGold(); }
          const v = towerVis.get(e.tw.id);
          if (v) { scene.remove(v.root); towerVis.delete(e.tw.id); }
          for (let i = 0; i < 16; i++) { const a = rand() * 6.28; smokeP.emit(e.tw.x + Math.cos(a) * 0.6, 0.6 + rand(), e.tw.z + Math.sin(a) * 0.6, Math.cos(a), 0.6, Math.sin(a), 0.8, 0.8, 0.8, 0.76, 0.7, 0, 1.5, 2); }
          break;
        }
        case "bonus": if (live) bumpGold(); break;
        case "win": case "lose": break;
      }
    }
    G.ev.length = 0;
  }
  function bumpGold() { const g = $("gold"); g.classList.remove("bump"); void g.offsetWidth; g.classList.add("bump"); }

  function ensureTowerVis(tw) {
    let v = towerVis.get(tw.id);
    if (v && v.lv === tw.level) return v;
    if (v) scene.remove(v.root);
    v = makeTowerVis(tw.type, tw.level, false);
    v.root.position.set(tw.x, 0, tw.z);
    v.yaw = tw.aim;
    if (safeMode && v.halo) v.halo.visible = false;
    scene.add(v.root);
    towerVis.set(tw.id, v);
    return v;
  }
  const _mw = new THREE.Vector3();
  function muzzleWorld(v) { v.head.updateWorldMatrix(true, false); return _mw.set(0, 0.5, 0.9).applyMatrix4(v.head.matrixWorld); }

  // ---------- gambar per bingkai ----------
  const _mA = new THREE.Matrix4(), _mB = new THREE.Matrix4(), _mR = new THREE.Matrix4(), _mT = new THREE.Matrix4(), _mC = new THREE.Matrix4();
  const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _qq = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _fw = new THREE.Vector3(0, 0, 1), _dir = new THREE.Vector3();
  const _white = new THREE.Color(1, 1, 1), _tint = new THREE.Color();
  function drawEnemies(dt, time) {
    const counts = {};
    for (const t in EV) counts[t] = 0;
    let nb = 0;
    for (const e of G.enemies) {
      if (!e.alive) continue;
      const V = EV[e.type];
      if (!V) continue;
      const i = counts[e.type]++;
      if (i >= CAP) continue;
      const d = V.d;
      e._age = (e._age || 0) + dt;
      const target = Math.atan2(e.dx, e.dz);
      if (e._yaw == null) e._yaw = target;
      let dy = target - e._yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      e._yaw += dy * Math.min(1, dt * 10);
      const slowK = e.slowT > 0 ? 1 - e.slowK : 1;
      const ph = time * d.gait * slowK + e.phase;
      const appear = Math.min(1, e._age / 0.35);
      const sc = d.scale * (0.2 + 0.8 * appear);
      let y = d.fly ? 3.2 + Math.sin(ph * 0.35) * 0.25 : 0.02;
      if (!d.fly && d.boss) y += Math.abs(Math.sin(ph)) * 0.08;
      else if (!d.fly) y += Math.abs(Math.sin(ph)) * 0.04;
      _p.set(e.x, y, e.z);
      _qq.setFromAxisAngle(_up, e._yaw);
      _s.set(sc, sc, sc);
      _mA.compose(_p, _qq, _s);
      if (e.hitT > 0) _tint.setRGB(2.2, 2.0, 2.0);
      else if (e.slowT > 0) _tint.setRGB(0.7, 0.92, 1.6);
      else _tint.copy(_white);
      for (const part of V.parts) {
        let rx = 0, rz = 0, sy = 1, sxz = 1, bob = 0;
        switch (part.anim) {
          case "legL": rx = Math.sin(ph) * 0.55; break;
          case "legR": rx = -Math.sin(ph) * 0.55; break;
          case "legL2": rx = Math.sin(ph) * 0.35; break;
          case "legR2": rx = -Math.sin(ph) * 0.35; break;
          case "armL": rx = -Math.sin(ph) * 0.45; break;
          case "armR": rx = Math.sin(ph) * 0.45; break;
          case "wingL": rz = Math.sin(ph) * 0.75; break;
          case "wingR": rz = -Math.sin(ph) * 0.75; break;
          case "squash": { const k = Math.sin(ph) * 0.13; sy = 1 + k; sxz = 1 - k * 0.6; break; }
          case "glide": bob = Math.sin(ph) * 0.05; break;
          case "stomp": bob = 0; break;
        }
        if (part.pv) {
          _mB.makeTranslation(part.pv.x, part.pv.y, part.pv.z);
          _e.set(rx, 0, rz); _mR.makeRotationFromEuler(_e); _mB.multiply(_mR);
          _mB.multiply(_mT.makeTranslation(-part.pv.x, -part.pv.y, -part.pv.z));
          _mC.multiplyMatrices(_mA, _mB);
        } else if (sy !== 1 || bob) {
          _mB.makeScale(sxz, sy, sxz); _mB.setPosition(0, bob, 0);
          _mC.multiplyMatrices(_mA, _mB);
        } else _mC.copy(_mA);
        part.m.setMatrixAt(i, _mC);
        part.m.setColorAt(i, _tint);
      }
      // bilah darah
      if ((e.hp < e.maxHp || d.boss) && nb < CAP * 2) {
        const w = d.bar * (d.boss ? 1.2 : 0.8);
        _p.set(e.x, y + d.barY * sc + 0.15, e.z);
        _mC.makeScale(w, 1, 1); _mC.setPosition(_p);
        bars.setMatrixAt(nb, _mC);
        barHp[nb] = clamp(e.hp / e.maxHp, 0, 1);
        nb++;
      }
    }
    for (const t in EV) {
      for (const part of EV[t].parts) {
        part.m.count = Math.min(CAP, counts[t]);
        part.m.instanceMatrix.needsUpdate = true;
        if (part.m.instanceColor) part.m.instanceColor.needsUpdate = true;
      }
    }
    bars.count = nb; bars.instanceMatrix.needsUpdate = true; barGeo.attributes.aHp.needsUpdate = true;
  }
  function drawShots() {
    let na = 0, nbl = 0;
    for (const s of G.shots) {
      if (!s.alive) continue;
      if (s.kind === "arrow" && na < 120) {
        _p.set(s.x, s.y, s.z);
        _dir.set(s.vx || 0, s.vy || 0, s.vz || 1).normalize();
        _qq.setFromUnitVectors(_fw, _dir);
        _mC.compose(_p, _qq, _s.set(1, 1, 1));
        arrows.setMatrixAt(na++, _mC);
      } else if (s.kind === "ball" && nbl < 60) {
        _mC.makeTranslation(s.x, s.y, s.z);
        balls.setMatrixAt(nbl++, _mC);
        if (rand() < 0.6) smokeP.emit(s.x, s.y, s.z, 0, 0.3, 0, 0.5, 0.35, 0.6, 0.58, 0.56, 0, 1.6, 0);
      }
    }
    arrows.count = na; arrows.instanceMatrix.needsUpdate = true;
    balls.count = nbl; balls.instanceMatrix.needsUpdate = true;
  }
  const _bv = new THREE.Vector3(), _bw = new THREE.Vector3(), _bs = new THREE.Vector3(), _bc = new THREE.Vector3();
  function drawBolts(dt) {
    let v = 0;
    const camPos = camera.position;
    const quad = (ax, ay, az, bx, by, bz, w, a) => {
      if (v + 6 > BOLT_V) return;
      _bv.set(bx - ax, by - ay, bz - az);
      _bc.set((ax + bx) / 2 - camPos.x, (ay + by) / 2 - camPos.y, (az + bz) / 2 - camPos.z);
      _bs.crossVectors(_bv, _bc).normalize().multiplyScalar(w);
      const P4 = [[ax - _bs.x, ay - _bs.y, az - _bs.z], [ax + _bs.x, ay + _bs.y, az + _bs.z], [bx + _bs.x, by + _bs.y, bz + _bs.z], [bx - _bs.x, by - _bs.y, bz - _bs.z]];
      for (const k of [0, 1, 2, 0, 2, 3]) { boltPos[v * 3] = P4[k][0]; boltPos[v * 3 + 1] = P4[k][1]; boltPos[v * 3 + 2] = P4[k][2]; boltA[v] = a; v++; }
    };
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.t += dt;
      if (b.t >= b.T) { bolts.splice(i, 1); continue; }
      const a = 1 - b.t / b.T;
      if (!b.jit.length || rand() < 0.35) {
        b.jit = [];
        for (let k = 0; k + 1 < b.pts.length; k++) {
          const A = b.pts[k], B = b.pts[k + 1], seg = [];
          const n = 7;
          for (let j = 0; j <= n; j++) {
            const t = j / n, off = j === 0 || j === n ? 0 : 0.35;
            seg.push([A[0] + (B[0] - A[0]) * t + (rand() - 0.5) * off, A[1] + (B[1] - A[1]) * t + (rand() - 0.5) * off, A[2] + (B[2] - A[2]) * t + (rand() - 0.5) * off]);
          }
          b.jit.push(seg);
        }
      }
      for (const seg of b.jit) for (let j = 0; j + 1 < seg.length; j++) {
        const p = seg[j], q = seg[j + 1];
        quad(p[0], p[1], p[2], q[0], q[1], q[2], 0.22, a * 0.25);
        quad(p[0], p[1], p[2], q[0], q[1], q[2], 0.06, a);
      }
    }
    boltGeo.setDrawRange(0, v);
    aBP.needsUpdate = true; aBA.needsUpdate = true;
  }

  function updateVisuals(dt, time) {
    uTime.value = time;
    // awan
    for (let i = 0; i < PUFF_N; i++) {
      const p = puffData[i];
      p.x += p.v * dt; if (p.x > 220) p.x -= 440;
      _m4.makeScale(p.s, p.s, p.s); _m4.setPosition(p.x, p.y + Math.sin(time * 0.1 + i) * 0.5, p.z);
      puffs.setMatrixAt(i, _m4);
    }
    puffs.instanceMatrix.needsUpdate = true;
    if (isl) {
      const I = isl;
      for (const m of I.group.userData.chunks) m.position.y = m.userData.base + Math.sin(time * 0.6 + m.userData.ph) * 0.35;
      for (const m of I.far) { m.position.y = m.userData.base + Math.sin(time * 0.25 + m.userData.ph) * 0.8; m.rotation.y += dt * 0.02; }
      for (const m of I.decor) if (m.userData.blades) m.userData.blades.rotation.z += dt * 1.2;
      I.portals.forEach((p, k) => { p.children[1].rotation.z = time * (k ? -1 : 1) * 0.6; });
      // inti
      const lifeK = G ? G.lives / G.maxLives : 1;
      I.coreShake = Math.max(0, I.coreShake - dt * 2);
      I.gem.rotation.y = time * 0.7;
      I.gem.position.y = 2.5 + Math.sin(time * 1.5) * 0.12;
      I.gem.position.x = (rand() - 0.5) * I.coreShake * 0.25;
      I.gemMat.emissive.setRGB(lerp(1.0, 0.22, lifeK), lerp(0.25, 0.84, lifeK), lerp(0.3, 1.0, lifeK));
      I.gemMat.emissiveIntensity = 1.3 + Math.sin(time * 3) * 0.2 + I.coreShake * 2;
      I.coreLight.color.copy(I.gemMat.emissive);
      I.halo.material.uniforms.uCol.value.copy(I.gemMat.emissive);
      I.shards.forEach((s, k) => { const a = time * 0.9 + (k / 4) * Math.PI * 2; s.position.set(Math.cos(a) * 1.2, 2.5 + Math.sin(time * 2 + k) * 0.3, Math.sin(a) * 1.2); s.rotation.y = a * 2; });
      // pijakan
      const showRunes = state.mode === "play" && G && !G.over;
      let rn = 0;
      I.PR.pads.forEach((p, k) => {
        const free = !G || C.padFree(G, p.id);
        const s = free && showRunes ? 1 + Math.sin(time * 2.2 + k) * 0.04 : 0;
        _m4.makeScale(s, 1, s); _m4.setPosition(p.x, 0.4, p.z);
        I.runes.setMatrixAt(rn++, _m4);
      });
      I.runes.instanceMatrix.needsUpdate = true;
      I.runeMat.opacity = 0.35 + Math.sin(time * 2.2) * 0.15 + (state.hintT >= 0 && state.mode === "play" ? 0.3 : 0);
      // awan badai berkedip bila ada burung
      const storm = I.storm;
      storm.userData.halo.material.uniforms.uA.value = 0.45 + (rand() < 0.02 ? 1.2 : 0) * (G && G.enemies.some((e) => e.alive && e.fly) ? 1 : 0.2);
      storm.rotation.y += dt * 0.1;
    }
    if (SKIES[skyI] && SKIES[skyI].storm) skyU.uFlash.value = Math.max(0, skyU.uFlash.value - dt * 3) + (rand() < dt * 0.15 ? 1 : 0);
    else skyU.uFlash.value = 0;
    flashLight.intensity = Math.max(0, flashLight.intensity - dt * 120);
    for (const R of rings) {
      if (R.t >= R.T) { R.m.visible = false; continue; }
      R.t += dt;
      const k = Math.min(1, R.t / R.T);
      R.m.scale.setScalar(R.r * (0.3 + 0.7 * Math.sqrt(k)));
      R.m.material.opacity = (1 - k) * 0.85;
    }
    if (!G) return;
    // menara
    const seen = new Set();
    for (const tw of G.towers) {
      seen.add(tw.id);
      const v = ensureTowerVis(tw);
      if (v.pop > 0) { v.pop = Math.max(0, v.pop - dt * 3); const s = 1 + Math.sin((1 - v.pop) * Math.PI) * 0.18 - v.pop * 0.35; v.root.scale.setScalar(s); }
      let dy = tw.aim - v.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      v.yaw += dy * Math.min(1, dt * 12);
      v.head.rotation.y = v.yaw;
      v.recoil = Math.max(0, v.recoil - dt * 5);
      if (v.head.children[0]) v.head.children[0].position.z = -v.recoil * 0.15;
      if (v.head.children[1]) v.head.children[1].position.z = -v.recoil * 0.22;
      if (v.spin) { v.spin.rotation.y = time * (1.2 + v.lv * 0.3); v.spin.position.y = towerGeo(v.type, v.lv).topY + Math.sin(time * 2 + tw.id) * 0.12; }
      if (v.orb) { v.orb.scale.setScalar((1 + v.lv * 0.2) * (1 + v.recoil * 0.5 + Math.sin(time * 9 + tw.id) * 0.05)); if (rand() < dt * 2) glowP.emit(tw.x + (rand() - 0.5) * 0.5, v.orb.position.y + 0.38, tw.z + (rand() - 0.5) * 0.5, (rand() - 0.5), rand(), (rand() - 0.5), 0.3, 0.2, 1, 0.9, 0.6, 0, 0, 0); }
      if (v.halo) v.halo.material.uniforms.uA.value = 0.45 + v.recoil * 0.8;
    }
    for (const [id, v] of towerVis) if (!seen.has(id)) { scene.remove(v.root); towerVis.delete(id); }
    drawEnemies(dt, time);
    drawShots();
    drawBolts(dt);
    glowP.update(dt); smokeP.update(dt);
    // jangkauan dan pilihan
    if (state.sel != null && state.mode === "play" && G.P.pads[state.sel]) {
      const pad = G.P.pads[state.sel], tw = towerOnPad(state.sel);
      selRing.visible = true; selRing.position.set(pad.x, 0.42, pad.z); selRing.scale.setScalar(1 + Math.sin(time * 5) * 0.03);
      const type = tw ? tw.type : state.pick;
      if (type) {
        const lv = tw ? tw.level : 0, r = C.TOWERS[type].range[lv];
        rangeG.visible = true; rangeG.position.set(pad.x, 0.06, pad.z); rangeG.scale.setScalar(r);
        const ok = tw || G.gold >= C.TOWERS[type].cost[0];
        rangeRing.material.color.set(ok ? 0xffffff : 0xff8b7a); rangeDisc.material.color.set(ok ? 0xbfe9ff : 0xff8b7a);
      } else rangeG.visible = false;
      if (ghost) ghost.root.rotation.y = time * 0.6;
    } else { selRing.visible = false; rangeG.visible = false; }
  }

  // ---------- tampilan atas ----------
  let lastGold = -1, lastLives = -1, lastWave = "";
  function updateHud(dt) {
    if (state.toastT > 0) { state.toastT -= dt; if (state.toastT <= 0) { $("toast").classList.remove("on"); const n = state.toastQueue.shift(); if (n) setTimeout(() => toast(n[0], n[1]), 280); } }
    if (state.bannerT > 0) { state.bannerT -= dt; if (state.bannerT <= 0) $("banner").classList.remove("on"); }
    if (state.sellArm > 0) { state.sellArm -= dt; if (state.sellArm <= 0) { state.sellArm = 0; refreshCtx(); } }
    if (state.hintT >= 0 && state.mode === "play") { state.hintT += dt; if (state.hintT > 14 || (G && G.towers.length)) hideHint(); }
    updateFloats(dt);
    if (state.mode !== "play" || !G) return;
    if (G.gold !== lastGold) { lastGold = G.gold; $("goldN").textContent = G.gold; if (state.sel != null) refreshCtx(); }
    if (G.lives !== lastLives) { lastLives = G.lives; $("livesN").textContent = G.lives; $("lives").classList.toggle("low", G.lives <= 6); }
    const ws = G.totalWaves === Infinity ? String(G.wave) : G.wave + "/" + G.totalWaves;
    if (ws !== lastWave) { lastWave = ws; $("waveN").textContent = ws; }
    const bw = $("btnWave");
    const more = G.wave < G.totalWaves;
    if (G.phase === "ready") { bw.className = "btn"; bw.innerHTML = "Mulai gelombang 1"; }
    else if (G.phase === "between" && more) { bw.className = "btn calm"; bw.innerHTML = "Panggil gelombang " + (G.wave + 1) + " <small>+" + Math.ceil(G.countdown) * 2 + " · " + Math.ceil(G.countdown) + " dtk</small>"; }
    else bw.className = "btn hide";
    // pratinjau gelombang berikut
    const ni = $("nextInfo");
    if (more && G.phase !== "wave") {
      const key = "n" + (G.wave + 1);
      if (ni.dataset.k !== key) {
        ni.dataset.k = key;
        const spec = C.waveSpec(G.def, G.wave + 1), sum = {};
        for (const g of spec) sum[g.type] = (sum[g.type] || 0) + g.count;
        ni.innerHTML = "Berikutnya:" + Object.keys(sum).map((t) => '<span class="chip"><span class="dot" style="background:' + TYPE_COL[t] + '"></span>' + C.ENEMIES[t].name + " ×" + sum[t] + (C.ENEMIES[t].fly ? " (terbang)" : "") + "</span>").join("");
      }
      ni.style.display = "";
    } else { ni.style.display = "none"; ni.dataset.k = ""; }
  }

  // ---------- langkah utama ----------
  const STEP = 1 / 60;
  let last = 0, acc = 0, clock = 0;
  function frame(now) {
    if (!last) last = now;
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const running = !(state.mode === "play" && state.paused);
    let simDt = 0;
    if (running && G) {
      const sp = state.mode === "play" ? state.speed : 1.4;
      acc += dt * sp;
      let n = 0;
      while (acc >= STEP && n < 14) {
        if (G.demo || state.mode !== "play") { state.thinkT -= STEP; if (state.thinkT <= 0) { C.bot(G, "baik"); state.thinkT = 0.5; } }
        C.step(G, STEP); acc -= STEP; n++; simDt += STEP;
        if (G.over) break;
      }
      if (n === 14) acc = 0;
      if (G.over) {
        if (state.mode === "play" && !state.resultShown && !G.demo) { handleEvents(); setTimeout(endGame, 900); state.resultShown = true; }
        else if (G.demo && state.mode === "menu") newGame(true);
      }
    }
    clock += running ? dt : 0;
    handleEvents();
    keyCamera(dt);
    updateCamera(simDt, dt);
    updateVisuals(running ? simDt : 0, clock);
    updateHud(dt);
    updateMusic();
    renderer.render(scene, camera);
    // kualitas otomatis: turun bila lambat
    if (qAuto && running && state.mode === "play") {
      perf.warm -= dt;
      if (perf.warm <= 0) {
        perf.sum += dt; perf.n++;
        if (perf.sum >= 3) {
          if (perf.sum / perf.n > 0.038 && quality > 0) { quality--; applyQuality(); perf.warm = 3; }
          perf.sum = 0; perf.n = 0;
        }
      }
    }
    if (!TEST) requestAnimationFrame(frame);
  }

  // mulai
  if (EMBED) $("back").style.display = "none";
  state.islSel = 0;
  for (let i = 2; i >= 0; i--) if (unlocked(i)) { state.islSel = i; break; }
  soundLabels();
  newGame(true);
  resize(); resetCam(); cam.yaw = cam.gyaw; cam.dist = cam.fit;
  renderMenu();
  if (TEST) {
    TEST.hooks = {
      frame, get G() { return G; }, state, cam, get quality() { return quality; }, get qAuto() { return qAuto; },
      enterSafe, get safe() { return safeMode; }, audio, towerVis, EV, pickPad, project, tapAt, selectPad, chooseType, startGame, toMenu, endGame, progress,
      get isl() { return isl; }, particles: [glowP, smokeP], bolts, camera, scene
    };
  } else requestAnimationFrame(frame);
})();
