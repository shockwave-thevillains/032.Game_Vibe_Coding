// Kelok Tenang — dunia 3D, mobil, langit, radio, dan antarmuka.
// Bergantung pada window.THREE (three.js r188, disisipkan oleh build.mjs) dan window.KelokCore.
(function () {
  "use strict";
  const THREE = window.THREE;
  const K = window.KelokCore;
  const TEST = window.__KELOK_TEST__ || null;
  const $ = (id) => document.getElementById(id);
  const clamp = K.clamp, lerp = K.lerp, smoothstep = K.smoothstep;

  const isTouch = ("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0;
  const LOW = isTouch || Math.min(window.innerWidth, window.innerHeight) < 700;

  // ---------- simpanan ----------
  const store = {
    get(k, d) { try { const v = localStorage.getItem("kelok-tenang-" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("kelok-tenang-" + k, JSON.stringify(v)); } catch (e) { /* abaikan */ } }
  };

  const PAINTS = [
    { name: "Krem Vanila", hex: "#efe0c2" },
    { name: "Biru Laut", hex: "#3d7cc0" },
    { name: "Merah Ceri", hex: "#d7404a" },
    { name: "Hijau Pandan", hex: "#5aa56b" },
    { name: "Kuning Mentega", hex: "#f2c447" },
    { name: "Ungu Lilac", hex: "#9b85d8" },
    { name: "Jingga Senja", hex: "#ef8646" }
  ];
  const CAM_NAMES = ["Belakang", "Dekat", "Sinematik"];

  const state = {
    started: false,
    paused: false,
    paint: clamp(store.get("paint", 1) | 0, 0, PAINTS.length - 1),
    camMode: clamp(store.get("cam", 0) | 0, 0, 2),
    hud: true,
    t: 0.035,            // waktu hari (0..1)
    dayLength: 600,      // detik per siklus penuh
    biome: -1,
    time: 0
  };

  // ---------- renderer & adegan ----------
  const canvas = $("scene");
  const renderer = TEST ? TEST.renderer(canvas) : new THREE.WebGLRenderer({ canvas, antialias: !LOW, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, LOW ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const FAR = LOW ? 430 : 540;      // radius dunia yang dibangun
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffe0ae, 60, FAR * 0.92);
  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.3, 1600);

  const seed = (TEST && TEST.seed) || ((Math.random() * 1e9) | 0);
  const road = new K.Road(seed);
  const car = K.newCar();
  road.ensure(car.s + 1500);

  // ---------- util warna & geometri ----------
  const lin = (c) => Math.pow(c, 2.2);
  const tmpColor = new THREE.Color();
  function colorArr(hex) { tmpColor.set(hex); return [tmpColor.r, tmpColor.g, tmpColor.b]; }

  // gabungkan beberapa geometri (tanpa indeks) dengan warna per bagian → satu geometri berwarna
  function mergeColored(parts) {
    const pos = [], nor = [], col = [];
    for (const part of parts) {
      let g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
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
  const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), S1 = new THREE.Vector3();
  function mat(x, y, z, rx, ry, rz, sx, sy, sz) {
    E.set(rx || 0, ry || 0, rz || 0);
    Q.setFromEuler(E);
    return new THREE.Matrix4().compose(V1.set(x, y, z), Q, S1.set(sx || 1, sy == null ? (sx || 1) : sy, sz == null ? (sx || 1) : sz));
  }

  // ---------- material bersama ----------
  const terrainMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const propMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const roadMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const lineMat = new THREE.MeshLambertMaterial({ color: 0xf4f1e6, emissive: 0x1a1a16, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const postMat = new THREE.MeshLambertMaterial({ color: 0xf2f2ee });
  const reflectorMat = new THREE.MeshLambertMaterial({ color: 0xff9a3c, emissive: 0xff8a2a, emissiveIntensity: 0.1 });
  const railPostMat = new THREE.MeshLambertMaterial({ color: 0x8d9198 });
  const flowerMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const windowMat = new THREE.MeshLambertMaterial({ color: 0x3a4660, emissive: 0xffc36b, emissiveIntensity: 0 });
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });

  // ---------- geometri properti ----------
  const G = {};
  G.roundTree = mergeColored([
    { geo: new THREE.CylinderGeometry(0.16, 0.26, 1.8, 6), m: mat(0, 0.9, 0), color: "#7a5a3e" },
    { geo: new THREE.IcosahedronGeometry(1.35, 0), m: mat(0, 2.6, 0, 0.3, 0.2, 0, 1, 0.9, 1), color: "#5f9e4a" },
    { geo: new THREE.IcosahedronGeometry(0.95, 0), m: mat(0.55, 3.35, 0.2, 0.5, 0.8, 0.1), color: "#74b556" }
  ]);
  G.blossomTree = mergeColored([
    { geo: new THREE.CylinderGeometry(0.15, 0.24, 1.7, 6), m: mat(0, 0.85, 0), color: "#7a5a3e" },
    { geo: new THREE.IcosahedronGeometry(1.25, 0), m: mat(0, 2.5, 0, 0.2, 0.4, 0, 1, 0.85, 1), color: "#f3a9c4" },
    { geo: new THREE.IcosahedronGeometry(0.85, 0), m: mat(-0.5, 3.2, 0.1, 0.4, 0.3, 0.2), color: "#f8c6d8" }
  ]);
  G.pine = mergeColored([
    { geo: new THREE.CylinderGeometry(0.14, 0.2, 1.2, 6), m: mat(0, 0.6, 0), color: "#6e4f36" },
    { geo: new THREE.ConeGeometry(1.35, 2.3, 7), m: mat(0, 2.0, 0), color: "#2f6e4e" },
    { geo: new THREE.ConeGeometry(1.0, 1.9, 7), m: mat(0, 3.1, 0, 0, 0.4, 0), color: "#367a55" },
    { geo: new THREE.ConeGeometry(0.62, 1.5, 7), m: mat(0, 4.1, 0, 0, 0.9, 0), color: "#3d855b" }
  ]);
  G.snowPine = mergeColored([
    { geo: new THREE.CylinderGeometry(0.14, 0.2, 1.2, 6), m: mat(0, 0.6, 0), color: "#6e4f36" },
    { geo: new THREE.ConeGeometry(1.35, 2.3, 7), m: mat(0, 2.0, 0), color: "#2c6149" },
    { geo: new THREE.ConeGeometry(1.05, 0.7, 7), m: mat(0, 2.82, 0), color: "#f4f7fc" },
    { geo: new THREE.ConeGeometry(1.0, 1.9, 7), m: mat(0, 3.1, 0, 0, 0.4, 0), color: "#316a4f" },
    { geo: new THREE.ConeGeometry(0.75, 0.6, 7), m: mat(0, 3.75, 0, 0, 0.4, 0), color: "#f4f7fc" },
    { geo: new THREE.ConeGeometry(0.62, 1.5, 7), m: mat(0, 4.1, 0, 0, 0.9, 0), color: "#eef3fb" }
  ]);
  G.bush = mergeColored([
    { geo: new THREE.IcosahedronGeometry(0.9, 0), m: mat(0, 0.45, 0, 0, 0, 0, 1.2, 0.7, 1), color: "#5c9a47" },
    { geo: new THREE.IcosahedronGeometry(0.6, 0), m: mat(0.6, 0.45, 0.3, 0.3, 0, 0), color: "#6cab52" }
  ]);
  G.rock = mergeColored([{ geo: new THREE.DodecahedronGeometry(1, 0), m: mat(0, 0.3, 0, 0, 0, 0, 1, 0.7, 1), color: "#8e9198" }]);
  G.flower = new THREE.IcosahedronGeometry(0.16, 0);
  G.flower.translate(0, 0.26, 0);
  G.post = new THREE.BoxGeometry(0.12, 1.0, 0.12); G.post.translate(0, 0.5, 0);
  G.reflector = new THREE.BoxGeometry(0.13, 0.16, 0.13); G.reflector.translate(0, 0.85, 0);
  G.railPost = new THREE.BoxGeometry(0.1, 0.8, 0.1); G.railPost.translate(0, 0.4, 0);
  G.snowman = mergeColored([
    { geo: new THREE.IcosahedronGeometry(0.75, 1), m: mat(0, 0.65, 0), color: "#f7f9fd" },
    { geo: new THREE.IcosahedronGeometry(0.52, 1), m: mat(0, 1.6, 0), color: "#f7f9fd" },
    { geo: new THREE.IcosahedronGeometry(0.36, 1), m: mat(0, 2.3, 0), color: "#f7f9fd" },
    { geo: new THREE.ConeGeometry(0.07, 0.4, 6), m: mat(0.38, 2.3, 0, 0, 0, -Math.PI / 2), color: "#f08a3a" },
    { geo: new THREE.CylinderGeometry(0.24, 0.24, 0.3, 8), m: mat(0, 2.72, 0), color: "#2c2c34" },
    { geo: new THREE.CylinderGeometry(0.36, 0.36, 0.04, 8), m: mat(0, 2.58, 0), color: "#2c2c34" },
    { geo: new THREE.TorusGeometry(0.42, 0.08, 5, 10), m: mat(0, 1.98, 0, Math.PI / 2, 0, 0), color: "#d8433f" }
  ]);
  // rumah: dinding, atap prisma, pintu, cerobong. Tiga variasi warna.
  function houseGeo(wall, roof, door) {
    const roofG = new THREE.CylinderGeometry(3.3, 3.3, 7.8, 3);
    return mergeColored([
      { geo: new THREE.BoxGeometry(5, 3, 7), m: mat(0, 1.5, 0), color: wall },
      { geo: roofG, m: mat(0, 3.82, 0, -Math.PI / 2, 0, 0, 1, 1, 0.55), color: roof },
      { geo: new THREE.BoxGeometry(0.12, 1.9, 1.1), m: mat(2.52, 0.95, 0.8), color: door },
      { geo: new THREE.BoxGeometry(0.6, 1.6, 0.6), m: mat(-1, 4.6, -2), color: "#9a7b68" },
      { geo: new THREE.BoxGeometry(0.2, 0.2, 7.2), m: mat(0, 0.08, 0, 0, 0, 0, 26, 1, 1), color: "#a8a08e" }
    ]);
  }
  G.houses = [houseGeo("#f6ecd9", "#c8574a", "#6b4b36"), houseGeo("#e7f0f4", "#4f7fa8", "#59606e"), houseGeo("#f7e3b9", "#8e6a4f", "#5f4331")];
  G.houseWindows = (function () {
    const parts = [];
    for (const z of [-2, 2.6]) parts.push({ geo: new THREE.BoxGeometry(0.1, 0.9, 1.0), m: mat(2.52, 1.8, z), color: "#ffffff" });
    parts.push({ geo: new THREE.BoxGeometry(0.1, 0.9, 1.0), m: mat(-2.52, 1.8, 0), color: "#ffffff" });
    parts.push({ geo: new THREE.BoxGeometry(1.0, 0.9, 0.1), m: mat(0, 1.8, 3.52), color: "#ffffff" });
    parts.push({ geo: new THREE.BoxGeometry(1.0, 0.9, 0.1), m: mat(0, 1.8, -3.52), color: "#ffffff" });
    return mergeColored(parts);
  })();
  G.lighthouse = mergeColored([
    { geo: new THREE.CylinderGeometry(1.9, 2.4, 3, 10), m: mat(0, 1.5, 0), color: "#f4f1ea" },
    { geo: new THREE.CylinderGeometry(1.55, 1.9, 3, 10), m: mat(0, 4.5, 0), color: "#d4483f" },
    { geo: new THREE.CylinderGeometry(1.25, 1.55, 3, 10), m: mat(0, 7.5, 0), color: "#f4f1ea" },
    { geo: new THREE.CylinderGeometry(1.0, 1.25, 2.6, 10), m: mat(0, 10.3, 0), color: "#d4483f" },
    { geo: new THREE.CylinderGeometry(1.6, 1.6, 0.25, 12), m: mat(0, 11.7, 0), color: "#3b3f48" },
    { geo: new THREE.ConeGeometry(1.2, 1.2, 10), m: mat(0, 13.6, 0), color: "#3b3f48" },
    { geo: new THREE.BoxGeometry(3, 2.2, 2.6), m: mat(2.6, 1.1, 0), color: "#f4f1ea" },
    { geo: new THREE.CylinderGeometry(2.2, 2.2, 0.1, 4), m: mat(2.6, 2.6, 0, 0, Math.PI / 4, 0, 1.1, 1, 0.95), color: "#d4483f" }
  ]);
  G.lamp = new THREE.CylinderGeometry(0.9, 0.9, 1.2, 10); G.lamp.translate(0, 12.6, 0);
  G.beam = new THREE.ConeGeometry(4.5, 60, 14, 1, true); G.beam.translate(0, -30, 0); G.beam.rotateZ(Math.PI / 2);

  // ---------- langit ----------
  const sky = new THREE.Group();
  scene.add(sky);
  const skyUniforms = {
    top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 0.2, 1) }, sunVis: { value: 1 }, moonDir: { value: new THREE.Vector3() }, night: { value: 0 }
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }",
    fragmentShader: [
      "uniform vec3 top; uniform vec3 hor; uniform vec3 sunCol; uniform vec3 sunDir; uniform vec3 moonDir; uniform float sunVis; uniform float night;",
      "varying vec3 vDir;",
      "void main(){",
      "  vec3 d = normalize(vDir);",
      "  float h = d.y;",
      "  vec3 c = mix(hor, top, pow(clamp(h, 0.0, 1.0), 0.5));",
      "  c = mix(c, hor * 0.82, clamp(-h * 6.0, 0.0, 1.0));",
      "  float sd = max(dot(d, sunDir), 0.0);",
      "  c += sunCol * (pow(sd, 6.0) * 0.32 + pow(sd, 48.0) * 0.5) * sunVis;",
      "  c = mix(c, sunCol * 1.5 + vec3(0.15), smoothstep(0.9992, 0.9995, sd) * sunVis);",
      "  float md = max(dot(d, moonDir), 0.0);",
      "  c += vec3(0.55, 0.62, 0.85) * pow(md, 30.0) * 0.18 * night;",
      "  gl_FragColor = vec4(c, 1.0);",
      "  #include <colorspace_fragment>",
      "}"
    ].join("\n")
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), skyMat);
  skyDome.renderOrder = -10;
  skyDome.frustumCulled = false;
  sky.add(skyDome);

  // bintang
  const starGeo = new THREE.BufferGeometry();
  (function () {
    const r = K.mulberry32(seed ^ 0x51a7), p = [], c = [];
    for (let i = 0; i < 1400; i++) {
      const u = r() * 2 * Math.PI, v = Math.acos(1 - r() * 0.95);
      const x = Math.sin(v) * Math.cos(u), y = Math.cos(v), z = Math.sin(v) * Math.sin(u);
      p.push(x * 950, y * 950 + 20, z * 950);
      const b = 0.55 + r() * 0.45, warm = r();
      c.push(b * (warm > 0.8 ? 1 : 0.85), b * 0.9, b * (warm < 0.2 ? 1 : 0.92));
    }
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    starGeo.setAttribute("color", new THREE.Float32BufferAttribute(c, 3));
  })();
  const starMat = new THREE.PointsMaterial({ size: LOW ? 1.6 : 2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false });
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
    for (let i = 0; i < 14; i++) {
      const x = s * (0.2 + r() * 0.6), y = s * (0.45 + r() * 0.2), rad = s * (0.12 + r() * 0.16);
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, "rgba(255,255,255,0.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
    }
  }, 256);
  // bulan
  const moonTex = softTexture((g, s) => {
    g.fillStyle = "#f6f1dc"; g.beginPath(); g.arc(s / 2, s / 2, s * 0.46, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(170,165,150,0.35)";
    for (const [x, y, r] of [[0.38, 0.4, 0.09], [0.6, 0.58, 0.12], [0.45, 0.68, 0.06], [0.64, 0.33, 0.05]]) { g.beginPath(); g.arc(s * x, s * y, s * r, 0, Math.PI * 2); g.fill(); }
  });
  const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  moon.scale.set(44, 44, 1);
  moon.renderOrder = -8;
  sky.add(moon);
  const moonHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xaebde8, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
  moonHalo.scale.set(160, 160, 1);
  moonHalo.renderOrder = -8;
  sky.add(moonHalo);
  // awan
  const clouds = [];
  (function () {
    const r = K.mulberry32(seed ^ 0xc10d);
    for (let i = 0; i < 22; i++) {
      const m = new THREE.SpriteMaterial({ map: cloudTex, color: 0xffffff, transparent: true, opacity: 0.8, fog: false, depthWrite: false });
      const sp = new THREE.Sprite(m);
      const a = r() * Math.PI * 2, d = 480 + r() * 380;
      sp.position.set(Math.sin(a) * d, 110 + r() * 170, Math.cos(a) * d);
      const sc = 180 + r() * 220;
      sp.scale.set(sc, sc * 0.42, 1);
      sp.renderOrder = -7;
      sp.userData = { a, d, speed: 0.004 + r() * 0.006 };
      clouds.push(sp); sky.add(sp);
    }
  })();

  // cahaya
  const hemi = new THREE.HemisphereLight(0xd4e6ff, 0xa99a78, 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe4bf, 2.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
  const SH = 48;
  Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 320 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // laut
  const SEA_SEG = LOW ? 40 : 56;
  const seaGeo = new THREE.PlaneGeometry(2800, 2800, SEA_SEG, SEA_SEG);
  seaGeo.rotateX(-Math.PI / 2);
  const seaBase = Float32Array.from(seaGeo.attributes.position.array);
  const seaMat = new THREE.MeshPhongMaterial({ color: 0x2f7fa8, specular: 0x8899aa, shininess: 70, flatShading: true });
  const sea = new THREE.Mesh(seaGeo, seaMat);
  sea.position.y = K.SEA_Y;
  sea.receiveShadow = false;
  sea.frustumCulled = false;
  scene.add(sea);

  // ---------- medan per ubin ----------
  const TILE = K.TILE, RES = K.TILE_RES;
  const tiles = new Map();
  const info = { w: [0, 0, 0] }, cinfo = { w: [0, 0, 0] };
  const tcol = [0, 0, 0];
  const dummy = new THREE.Object3D();

  function makeInstanced(geo, material, list, shadow) {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, material, list.length);
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.ry || 0, 0);
      dummy.scale.set(it.s, it.sy || it.s, it.s);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      if (it.c) { tmpColor.setRGB(it.c[0], it.c[1], it.c[2]); im.setColorAt(i, tmpColor); }
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = !!shadow;
    im.receiveShadow = false;
    return im;
  }
  const FLOWER_COLORS = ["#ff8fba", "#ffd55a", "#fff4e6", "#b89cff", "#ff9a7a", "#8fd0ff"].map(colorArr);
  const lighthouses = [];

  function buildTile(ix, iz) {
    const x0 = ix * TILE, z0 = iz * TILE, n = RES, st = TILE / n, N1 = n + 1;
    const hs = new Float32Array(N1 * N1);
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) hs[j * N1 + i] = K.terrainHeight(road, x0 + i * st, z0 + j * st);
    const triCount = n * n * 2;
    const pos = new Float32Array(triCount * 9), col = new Float32Array(triCount * 9), nor = new Float32Array(triCount * 9);
    let o = 0;
    function tri(ax, ay, az, bx, by, bz, cx, cy, cz) {
      // normal muka
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
      K.terrainHeight(road, mx, mz, cinfo);
      K.terrainColor(road, mx, mz, my, 1 - ny, cinfo, tcol);
      const r = lin(tcol[0]), g = lin(tcol[1]), b = lin(tcol[2]);
      const P = [ax, ay, az, bx, by, bz, cx, cy, cz];
      for (let k = 0; k < 9; k += 3) {
        pos[o + k] = P[k]; pos[o + k + 1] = P[k + 1]; pos[o + k + 2] = P[k + 2];
        nor[o + k] = nx; nor[o + k + 1] = ny; nor[o + k + 2] = nz;
        col[o + k] = r; col[o + k + 1] = g; col[o + k + 2] = b;
      }
      o += 9;
    }
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const xa = x0 + i * st, xb = xa + st, za = z0 + j * st, zb = za + st;
        const ha = hs[j * N1 + i], hb = hs[j * N1 + i + 1], hc = hs[(j + 1) * N1 + i], hd = hs[(j + 1) * N1 + i + 1];
        if ((i + j) & 1) {
          tri(xa, ha, za, xa, hc, zb, xb, hb, za);
          tri(xb, hb, za, xa, hc, zb, xb, hd, zb);
        } else {
          tri(xa, ha, za, xa, hc, zb, xb, hd, zb);
          tri(xa, ha, za, xb, hd, zb, xb, hb, za);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, terrainMat);
    mesh.receiveShadow = true;
    const group = new THREE.Group();
    group.add(mesh);

    // --- properti ---
    const rnd = K.mulberry32((K.hash2(ix, iz, seed) * 4294967296) >>> 0);
    const lists = { round: [], blossom: [], pine: [], snowPine: [], bush: [], rock: [], flower: [], snowman: [] };
    const pickBiome = (w, r) => (r < w[0] ? 0 : r < w[0] + w[1] ? 1 : 2);
    const SP = 8, m = Math.floor(TILE / SP);
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        const x = x0 + (i + rnd()) * SP, z = z0 + (j + rnd()) * SP;
        const h = K.terrainHeight(road, x, z, info);
        const ad = Math.abs(info.d);
        if (ad < 10.5 || h < K.SEA_Y + 1.2) { rnd(); rnd(); rnd(); continue; }
        const b = pickBiome(info.w, rnd());
        const patch = K.fbm2(x / 140, z / 140, seed + 61, 3);
        const r1 = rnd(), r2 = rnd(), r3 = rnd();
        const sc = 0.8 + r2 * 0.7;
        if (b === 0) {
          const dens = patch > 0.2 ? 0.42 : 0.05;
          if (r1 < dens) (r3 < 0.18 ? lists.blossom : lists.round).push({ x, y: h - 0.15, z, s: sc, ry: r3 * 6.28 });
          else if (r1 < dens + 0.04) lists.bush.push({ x, y: h - 0.1, z, s: sc, ry: r3 * 6.28 });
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
    // batu di pantai
    for (let k = 0; k < 40; k++) {
      const x = x0 + rnd() * TILE, z = z0 + rnd() * TILE;
      const h = K.terrainHeight(road, x, z, info);
      if (info.w[1] > 0.5 && info.d < -12 && h > K.SEA_Y - 2.5 && h < K.SEA_Y + 1.5 && rnd() < 0.5) {
        lists.rock.push({ x, y: h - 0.2, z, s: 0.5 + rnd() * 1.4, ry: rnd() * 6.28, sy: 0.5 + rnd() * 0.6 });
      }
    }
    // bunga: hanya di dekat jalan, supaya murah dan terlihat
    for (let k = 0; k < 260; k++) {
      const x = x0 + rnd() * TILE, z = z0 + rnd() * TILE;
      const r4 = rnd(), r5 = rnd();
      const h = K.terrainHeight(road, x, z, info);
      const ad = Math.abs(info.d);
      if (ad < 5.6 || ad > 46 || info.w[0] < 0.35 || r4 > info.w[0]) continue;
      const mask = K.noise2(x / 18, z / 18, seed + 71);
      if (mask < -0.15) continue;
      const c = FLOWER_COLORS[Math.floor(r5 * FLOWER_COLORS.length)];
      for (let q = 0; q < 3; q++) {
        const fx = x + (rnd() - 0.5) * 1.6, fz = z + (rnd() - 0.5) * 1.6;
        const fh = K.terrainHeight(road, fx, fz);
        lists.flower.push({ x: fx, y: fh - 0.05, z: fz, s: 0.75 + rnd() * 0.6, ry: rnd() * 6, c });
      }
    }
    // manusia salju (jarang)
    if (rnd() < 0.08) {
      const x = x0 + rnd() * TILE, z = z0 + rnd() * TILE;
      const h = K.terrainHeight(road, x, z, info);
      const ad = Math.abs(info.d);
      if (info.w[2] > 0.7 && ad > 9 && ad < 22) lists.snowman.push({ x, y: h - 0.1, z, s: 1, ry: info.th + (info.d > 0 ? 0 : Math.PI) });
    }
    const add = (im) => { if (im) group.add(im); };
    add(makeInstanced(G.roundTree, propMat, lists.round, true));
    add(makeInstanced(G.blossomTree, propMat, lists.blossom, true));
    add(makeInstanced(G.pine, propMat, lists.pine, true));
    add(makeInstanced(G.snowPine, propMat, lists.snowPine, true));
    add(makeInstanced(G.bush, propMat, lists.bush, true));
    add(makeInstanced(G.rock, propMat, lists.rock, true));
    add(makeInstanced(G.snowman, propMat, lists.snowman, true));
    add(makeInstanced(G.flower, flowerMat, lists.flower, false));

    // rumah kecil di bukit bunga
    const lh = [];
    if (rnd() < 0.42) {
      const x = x0 + 10 + rnd() * (TILE - 20), z = z0 + 10 + rnd() * (TILE - 20);
      const h = K.terrainHeight(road, x, z, info);
      const ad = Math.abs(info.d);
      const h2 = K.terrainHeight(road, x + 3, z + 3), h3 = K.terrainHeight(road, x - 3, z - 3);
      if (info.w[0] > 0.7 && ad > 17 && ad < 60 && Math.abs(h2 - h3) < 1.6) {
        // pintu (sisi +x lokal) menghadap jalan
        const ry = info.th + (info.d > 0 ? 0 : Math.PI);
        const body = new THREE.Mesh(G.houses[Math.floor(rnd() * G.houses.length)], propMat);
        body.position.set(x, Math.min(h, h2, h3) - 0.15, z);
        body.rotation.y = ry;
        body.castShadow = true; body.receiveShadow = true;
        const win = new THREE.Mesh(G.houseWindows, windowMat);
        win.position.copy(body.position); win.rotation.y = ry;
        group.add(body, win);
      }
    }
    // mercusuar di pesisir
    if (rnd() < 0.1) {
      for (let tries = 0; tries < 12; tries++) {
        const x = x0 + rnd() * TILE, z = z0 + rnd() * TILE;
        const h = K.terrainHeight(road, x, z, info);
        if (info.w[1] > 0.8 && info.d < -22 && h > K.SEA_Y + 0.6 && h < K.SEA_Y + 4) {
          const body = new THREE.Mesh(G.lighthouse, propMat);
          body.position.set(x, h - 0.3, z); body.rotation.y = rnd() * 6.28;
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
    scene.add(group);
    return { group, lighthouses: lh, ix, iz };
  }
  function disposeTile(t) {
    scene.remove(t.group);
    t.group.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      else if (o.isMesh && o.material === terrainMat) o.geometry.dispose();
    });
    for (const b of t.lighthouses) { const k = lighthouses.indexOf(b); if (k >= 0) lighthouses.splice(k, 1); }
  }

  let tileQueue = [], tileCheckTimer = 0;
  function wantedTiles(cx, cz) {
    const out = [];
    const r = Math.ceil(FAR / TILE) + 1;
    const ci = Math.floor(cx / TILE), cj = Math.floor(cz / TILE);
    const L = {};
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        const tx = (i + 0.5) * TILE, tz = (j + 0.5) * TILE;
        const dist = Math.hypot(tx - cx, tz - cz);
        if (dist > FAR + TILE * 0.5) continue;
        // hanya koridor di sekitar jalan
        let near = Infinity;
        for (const dz of [-0.5, 0, 0.5]) {
          road.lateral(tx, tz + dz * TILE, L);
          near = Math.min(near, Math.abs(L.d));
        }
        if (near > FAR * 0.9 + TILE * 0.7) continue;
        out.push({ key: i + "," + j, i, j, dist });
      }
    }
    return out;
  }
  function updateTiles(dt, cx, cz, budgetMs) {
    tileCheckTimer -= dt;
    if (tileCheckTimer <= 0) {
      tileCheckTimer = 0.3;
      const want = wantedTiles(cx, cz);
      const keep = new Set(want.map((w) => w.key));
      for (const [k, t] of tiles) {
        if (!keep.has(k)) {
          const tx = (t.ix + 0.5) * TILE, tz = (t.iz + 0.5) * TILE;
          if (Math.hypot(tx - cx, tz - cz) > FAR + TILE * 1.2) { disposeTile(t); tiles.delete(k); }
        }
      }
      tileQueue = want.filter((w) => !tiles.has(w.key)).sort((a, b) => a.dist - b.dist);
    }
    const t0 = performance.now();
    let built = 0;
    while (tileQueue.length && (built === 0 || performance.now() - t0 < budgetMs)) {
      const w = tileQueue.shift();
      if (tiles.has(w.key)) continue;
      tiles.set(w.key, buildTile(w.i, w.j));
      built++;
    }
    return built;
  }

  // ---------- jalan per potongan ----------
  const CH_LEN = 96;
  const chunks = new Map();
  const ROWP = {};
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
    asphalt: colorArr("#4f535c"), asphaltB: colorArr("#585c64"),
    gravel: colorArr("#a39b83"), sandy: colorArr("#c9bc95"), snowy: colorArr("#e6ecf4"),
    rail: colorArr("#c8ccd3"), snow: colorArr("#f3f6fb")
  };
  function mixC(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  function buildChunk(ci) {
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
    // pita horizontal dari lat a ke b (a di kiri/ lebih kecil), tinggi ya/yb relatif jalan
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
    const k = (v) => () => v;
    const shoulderCol = (P) => mixC(mixC(RC.gravel, RC.sandy, P.w[1]), RC.snowy, P.w[2]);
    // aspal dengan sedikit belang
    strip(-3.6, 3.6, k(0.02), k(0.02), (P) => (Math.floor(P.s / 14) & 1 ? RC.asphalt : RC.asphaltB));
    // bahu jalan & lereng ke medan
    strip(-4.8, -3.6, k(-0.07), k(0.0), shoulderCol);
    strip(3.6, 4.8, k(0.0), k(-0.07), shoulderCol);
    strip(-5.8, -4.8, k(-0.5), k(-0.07), shoulderCol);
    strip(4.8, 5.8, k(-0.07), k(-0.5), shoulderCol);
    // gundukan salju di tepi
    const sn = (P) => 0.7 * smoothstep(0.35, 0.85, P.w[2]);
    strip(-7.0, -6.0, k(-0.45), (P) => -0.45 + sn(P) * 1.2, () => RC.snow);
    strip(-6.0, -5.2, (P) => -0.45 + sn(P) * 1.2, k(-0.4), () => RC.snow);
    strip(5.2, 6.0, k(-0.4), (P) => -0.45 + sn(P) * 1.2, () => RC.snow);
    strip(6.0, 7.0, (P) => -0.45 + sn(P) * 1.2, k(-0.45), () => RC.snow);
    // pagar pengaman sisi laut (kiri)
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
    // marka: garis tepi dan garis tengah putus-putus
    const white = [1, 1, 1];
    strip(-3.42, -3.27, k(0.035), k(0.035), () => white, L);
    strip(3.27, 3.42, k(0.035), k(0.035), () => white, L);
    for (let r = 0; r < rows.length - 1; r++) {
      const sm = ((rows[r].s % 12) + 12) % 12;
      if (sm < 0.5) strip(-0.08, 0.08, k(0.035), k(0.035), () => white, L, r, Math.min(r + 2, rows.length - 1));
    }
    const group = new THREE.Group();
    const rm = new THREE.Mesh(B.geo(), roadMat);
    rm.receiveShadow = true;
    const lm = new THREE.Mesh(L.geo(), lineMat);
    lm.receiveShadow = true;
    group.add(rm, lm);
    // tiang patok & pemantul
    const posts = [], rails = [];
    for (const P of rows) {
      const sm = ((P.s % 48) + 48) % 48;
      if (sm < 0.5) {
        const coast = cw(P);
        for (const side of [-1, 1]) {
          if (side < 0 && coast > 0.2) continue;
          const lat = side * 5.3;
          posts.push({ x: P.x + P.rx * lat, y: P.y - 0.2, z: P.z + P.rz * lat, s: 1, ry: P.th });
        }
      }
      if (((P.s % 4) + 4) % 4 < 0.5 && cw(P) > 0.6) {
        rails.push({ x: P.x + P.rx * -5.15, y: P.y - 0.2, z: P.z + P.rz * -5.15, s: 1, ry: P.th });
      }
    }
    const pm = makeInstanced(G.post, postMat, posts, true);
    const rf = makeInstanced(G.reflector, reflectorMat, posts, false);
    const rp = makeInstanced(G.railPost, railPostMat, rails, true);
    if (pm) group.add(pm);
    if (rf) group.add(rf);
    if (rp) group.add(rp);
    scene.add(group);
    return group;
  }
  function disposeChunk(g) {
    scene.remove(g);
    g.traverse((o) => { if (o.isInstancedMesh) o.dispose(); else if (o.isMesh) o.geometry.dispose(); });
  }
  function updateChunks(sCar) {
    const a = Math.floor((sCar - 260) / CH_LEN), b = Math.floor((sCar + FAR * 1.5) / CH_LEN);
    for (const [ci, g] of chunks) if (ci < a || ci > b) { disposeChunk(g); chunks.delete(ci); }
    let made = 0;
    for (let ci = a; ci <= b && made < 3; ci++) {
      if (ci * CH_LEN < road.first() + 2) continue;
      if (!chunks.has(ci)) { chunks.set(ci, buildChunk(ci)); made++; }
    }
  }

  // ---------- mobil ----------
  function buildCar() {
    const g = new THREE.Group();
    const body = new THREE.Group();
    g.add(body);
    const paintMat = new THREE.MeshStandardMaterial({ color: PAINTS[state.paint].hex, roughness: 0.42, metalness: 0.05 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x2b2d33, roughness: 0.7 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x24324a, roughness: 0.12, metalness: 0.2, emissive: 0x0d1726, emissiveIntensity: 1 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.3, metalness: 0.6 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff0c8, emissiveIntensity: 0.3, roughness: 0.2 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xc23a3a, emissive: 0xff2a2a, emissiveIntensity: 0.25, roughness: 0.3 });
    const ext = (shape, depth, bevel) => {
      const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
      geo.translate(0, 0, -depth / 2);
      geo.rotateY(-Math.PI / 2);
      return geo;
    };
    const lower = new THREE.Shape();
    lower.moveTo(-1.72, 0.3); lower.lineTo(1.58, 0.3);
    lower.quadraticCurveTo(1.84, 0.3, 1.84, 0.56); lower.lineTo(1.8, 0.78);
    lower.quadraticCurveTo(1.74, 0.96, 1.4, 0.98); lower.lineTo(-1.48, 1.02);
    lower.quadraticCurveTo(-1.8, 1.0, -1.8, 0.74); lower.lineTo(-1.8, 0.52);
    lower.quadraticCurveTo(-1.8, 0.3, -1.72, 0.3);
    const lowerMesh = new THREE.Mesh(ext(lower, 1.56, 0.09), paintMat);
    const cab = new THREE.Shape();
    cab.moveTo(-1.42, 0.98); cab.lineTo(0.62, 0.98); cab.quadraticCurveTo(0.35, 1.3, 0.08, 1.5);
    cab.lineTo(-1.22, 1.53); cab.quadraticCurveTo(-1.42, 1.45, -1.48, 1.05); cab.lineTo(-1.42, 0.98);
    const cabMesh = new THREE.Mesh(ext(cab, 1.38, 0.07), glassMat);
    const roof = new THREE.Shape();
    roof.moveTo(0.14, 1.47); roof.lineTo(-1.24, 1.5); roof.lineTo(-1.26, 1.58); roof.lineTo(0.08, 1.56); roof.lineTo(0.14, 1.47);
    const roofMesh = new THREE.Mesh(ext(roof, 1.46, 0.05), paintMat);
    // pilar tengah
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.52, 0.12), paintMat);
    pillar.position.set(0, 1.25, -0.45);
    body.add(lowerMesh, cabMesh, roofMesh, pillar);
    // bemper, lampu, spion
    const bumperF = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.16, 0.22), trimMat); bumperF.position.set(0, 0.38, 1.82);
    const bumperR = bumperF.clone(); bumperR.position.z = -1.82;
    body.add(bumperF, bumperR);
    const headGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.08, 14); headGeo.rotateX(Math.PI / 2);
    for (const sx of [-0.55, 0.55]) {
      const hl = new THREE.Mesh(headGeo, headMat); hl.position.set(sx, 0.7, 1.87); body.add(hl);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.025, 6, 16), chromeMat); rim.position.set(sx, 0.7, 1.9); body.add(rim);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.06), tailMat); tl.position.set(sx, 0.78, -1.88); body.add(tl);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.2), paintMat); mir.position.set(sx * 1.62, 1.05, 0.52); body.add(mir);
    }
    const grille = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.12, 0.05), trimMat); grille.position.set(0, 0.55, 1.9); body.add(grille);
    const plateF = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.03), chromeMat); plateF.position.set(0, 0.4, 1.94); body.add(plateF);
    const plateR = plateF.clone(); plateR.position.z = -1.94; body.add(plateR);
    // roda
    const wheelGeo = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 18); wheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.27, 10); hubGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x24252a, roughness: 0.9 });
    const wheels = [], steerPivots = [];
    for (const [x, z, front] of [[0.8, 1.22, true], [-0.8, 1.22, true], [0.8, -1.22, false], [-0.8, -1.22, false]]) {
      const pivot = new THREE.Group(); pivot.position.set(x, 0.34, z);
      const wheel = new THREE.Group();
      const tire = new THREE.Mesh(wheelGeo, tireMat), hub = new THREE.Mesh(hubGeo, chromeMat);
      tire.castShadow = true;
      wheel.add(tire, hub);
      // jari-jari kecil supaya putaran terlihat
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.3), trimMat); spoke.position.x = x > 0 ? 0.02 : -0.02;
      wheel.add(spoke);
      pivot.add(wheel); g.add(pivot);
      wheels.push(wheel);
      if (front) steerPivots.push(pivot);
    }
    body.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // lampu sorot
    const head = new THREE.SpotLight(0xfff0d2, 0, 80, 0.5, 0.55, 1.3);
    head.position.set(0, 0.75, 1.9);
    head.target.position.set(0, -0.6, 22);
    g.add(head, head.target);
    // bayangan palsu lembut di bawah mobil
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 4.2), new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03;
    g.add(blob);
    return { group: g, body, paintMat, headMat, tailMat, wheels, steerPivots, head };
  }
  const carViz = buildCar();
  scene.add(carViz.group);

  // ---------- partikel: salju & kunang-kunang ----------
  const SNOW_N = LOW ? 900 : 1700;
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

  // ---------- audio: radio dengan lagu buatan kode ----------
  const audio = (function () {
    let ctx = null, master, musicBus, reverb, revSend, engineOsc, engineGain, engineLP, windGain, windBP, roughGain, noiseBuf;
    let station = clamp(store.get("station", 0) | 0, -1, 2);
    let muted = !!store.get("muted", false);
    let stBus = null, nextBeat = 0, beat = 0, rng = K.mulberry32(seed ^ 0xbeef);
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
    function keys(m, t, dur, vel, dest) { // piano listrik lembut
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
    // suasana per stasiun (desis piringan hitam, ombak)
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
          ch.v.slice(1).forEach((m, i) => keys(m + 12 * (i === 2 ? 0 : 0), t + swing + i * 0.012, spb * 0.9, 0.5, dest));
          kick(t, 0.6, dest);
          bass(ch.r + 7, t + swing, spb * 0.8, 0.7, dest);
        }
        hat(t, pos % 2 ? 0.9 : 0.55, dest);
        hat(t + swing, 0.4, dest);
        if (rng() < 0.32) keys(st.scale[Math.floor(rng() * st.scale.length)], t + (rng() < 0.5 ? 0 : swing), spb * 0.6, 0.55, dest);
      } else if (idx === 1) {
        const ch = st.chords[bar % st.chords.length];
        const arp = [0, 1, 2, 1, 2, 1];
        for (let h = 0; h < 2; h++) {
          const n = ch.v[arp[(pos * 2 + h) % arp.length]] + 12;
          bell(n, t + h * spb / 2, 0.75, dest, true);
        }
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
      // mesin & angin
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
    // setir dihaluskan supaya tombol terasa seperti setir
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
  const on = (id, fn) => $(id).addEventListener("click", (e) => { e.preventDefault(); fn(); e.currentTarget.blur(); });
  on("btnRadio", nextRadio);
  on("btnPaint", nextPaint);
  on("btnCam", nextCam);
  on("btnSound", toggleSound);
  on("btnMenu", pause);
  on("tCruise", () => { audio.init(); toggleCruise(); });
  on("start", startGame);

  // pemilih cat di menu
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
  // dimuat di bingkai halaman pemain (play.html) → sembunyikan tautan kembali dan teks panjang
  if (typeof location !== "undefined" && /[?&]embed=1(&|$)/.test(location.search || "")) document.body.classList.add("embed");

  function startGame() {
    audio.init();
    audio.resume();
    $("menu").classList.add("hidden");
    if (!state.started) {
      state.started = true;
      car.cruise = isTouch; // di HP mulai dengan cruise, tombol tetap bisa dipakai
      if (!isTouch) car.v = Math.min(car.v, 12);
      toast(isTouch ? "Cruise menyala. Ketuk ◀ ▶ untuk menyetir." : "↑ untuk gas, Spasi untuk cruise");
      if (state.camMode === 2) cine.timer = 0;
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
  function onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 72 : 58;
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
      const back = mode === 0 ? 7.6 : 4.6, up = mode === 0 ? 2.9 : 1.6;
      desired.copy(carPos).addScaledVector(fwd, -back); desired.y += up;
      lookT.copy(carPos).addScaledVector(fwd, mode === 0 ? 6 : 8); lookT.y += mode === 0 ? 1.1 : 1.0;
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
          cine.fixed.y = Math.max(P.y + 2.2, K.terrainHeight(road, cine.fixed.x, cine.fixed.z) + 1.6);
        }
      }
      if (cine.shot === 0) { desired.copy(cine.fixed); lookT.copy(carPos); lookT.y += 0.8; }
      else if (cine.shot === 1) { desired.copy(carPos).addScaledVector(fwd, -24).addScaledVector(rightV, 9); desired.y += 13; lookT.copy(carPos).addScaledVector(fwd, 12); }
      else if (cine.shot === 2) { desired.copy(carPos).addScaledVector(rightV, 6.5).addScaledVector(fwd, -1.5); desired.y += 1.2; lookT.copy(carPos).addScaledVector(fwd, 2); lookT.y += 0.7; }
      else { desired.copy(carPos).addScaledVector(fwd, 9).addScaledVector(rightV, -1.5); desired.y += 1.7; lookT.copy(carPos); lookT.y += 0.9; }
    }
    if (snap) { cam.pos.copy(desired); cam.look.copy(lookT); cam.init = true; }
    else {
      const f = mode === 2 && cine.shot === 0 ? 1 : 1 - Math.exp(-dt * (mode === 1 ? 7 : 4.5));
      cam.pos.lerp(desired, f);
      cam.look.lerp(lookT, 1 - Math.exp(-dt * 8));
    }
    // jangan masuk ke bukit
    const ground = K.terrainHeight(road, cam.pos.x, cam.pos.z) + 1.2;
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
  const seaDay = new THREE.Color(0x2f86ad), seaNight = new THREE.Color(0x0f2444), seaTmp = new THREE.Color();
  let nightNow = 0;
  function setSRGB(c, arr) { c.setRGB(arr[0], arr[1], arr[2], THREE.SRGBColorSpace); return c; }
  function updateSky(dt, wNear) {
    state.t = (state.t + dt / state.dayLength) % 1;
    const S = K.skyAt(state.t, skyState);
    nightNow = S.night;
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
    // kabut: sedikit lebih rapat & kebiruan di salju
    cFog.copy(cHor).lerp(cTop, 0.18);
    cFog.lerp(snowFog, 0.4 * wNear[2] * (1 - S.night));
    scene.fog.color.copy(cFog);
    scene.fog.near = 40 + 40 * (1 - wNear[2]);
    scene.fog.far = FAR * (0.92 - 0.2 * wNear[2]);
    // cahaya utama: matahari di siang, bulan di malam
    const sunUp = V2.copy(sunDir); sunUp.y = Math.max(sunUp.y, 0.12); sunUp.normalize();
    lightDir.copy(sunUp).lerp(moonDir, smoothstep(0.35, 0.9, S.night)).normalize();
    sun.color.copy(cSun);
    sun.intensity = S.sI;
    setSRGB(hemi.color, S.hs); setSRGB(hemi.groundColor, S.hg);
    hemi.intensity = S.hI * 1.5;
    // bintang, bulan, awan
    starMat.opacity = smoothstep(0.35, 0.95, S.night);
    moon.material.opacity = smoothstep(0.3, 0.8, S.night);
    moonHalo.material.opacity = 0.35 * smoothstep(0.3, 0.8, S.night);
    moon.position.copy(moonDir).multiplyScalar(900);
    moonHalo.position.copy(moon.position).multiplyScalar(0.99);
    const cc = setSRGB(tmpColor, S.cloud);
    for (const c of clouds) {
      c.userData.a += c.userData.speed * dt * 0.1;
      c.position.x = Math.sin(c.userData.a) * c.userData.d;
      c.position.z = Math.cos(c.userData.a) * c.userData.d;
      c.material.color.copy(cc);
      c.material.opacity = 0.85 - 0.35 * S.night;
    }
    // laut
    seaTmp.copy(seaDay).lerp(seaNight, S.night).lerp(cHor, 0.22 * (1 - S.night));
    seaMat.color.copy(seaTmp);
    seaMat.specular.copy(cSun).multiplyScalar(0.6);
    // lampu malam
    const lampsOn = smoothstep(0.25, 0.6, S.night);
    windowMat.emissiveIntensity = lampsOn * 1.3;
    reflectorMat.emissiveIntensity = 0.1 + lampsOn * 1.4;
    lineMat.emissive.setScalar(0.02 + 0.05 * lampsOn);
    carViz.head.intensity = lampsOn * 70;
    carViz.headMat.emissiveIntensity = 0.3 + lampsOn * 2.2;
    carViz.tailMat.emissiveIntensity = 0.25 + lampsOn * 1.6 + (input.brake > 0 ? 1.5 : 0);
    beamMat.opacity = lampsOn * 0.16;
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

    // mobil
    if (dt > 0) {
      readInput(dt);
      if (!state.started) { car.cruise = true; car.cruiseV = 14; }
      const sub = dt > 1 / 45 ? 2 : 1;
      for (let i = 0; i < sub; i++) K.stepCar(car, input, road, dt / sub);
    }
    road.ensure(car.s + FAR * 2 + 300);
    if (car.s - lastTrim > 200) { road.trim(car.s - 1500); lastTrim = car.s; }
    road.biome(car.s, wNear);

    // pose mobil
    road.at(car.s, P);
    const rx = -Math.cos(P.th), rz = Math.sin(P.th);
    carPos.set(P.x + rx * car.lat, P.y, P.z + rz * car.lat);
    if (Math.abs(car.lat) > K.ROAD_HALF + 0.9) {
      const th = K.terrainHeight(road, carPos.x, carPos.z) + 0.02;
      carPos.y = lerp(P.y, Math.max(th, P.y - 1.5), smoothstep(K.ROAD_HALF + 0.9, K.ROAD_HALF + 2.5, Math.abs(car.lat)));
    }
    const heading = P.th + car.psi;
    const g = carViz.group;
    g.position.copy(carPos);
    g.rotation.order = "YXZ";
    g.rotation.y = heading;
    g.rotation.x = -Math.atan(P.grade) * Math.cos(car.psi);
    const roll = clamp(car.v * car.yawRate * 0.012, -0.06, 0.06);
    carViz.body.rotation.z = lerp(carViz.body.rotation.z, roll, 1 - Math.exp(-dt * 5));
    carViz.body.rotation.x = lerp(carViz.body.rotation.x, clamp(-car.accel * 0.006, -0.03, 0.03), 1 - Math.exp(-dt * 4));
    carViz.body.position.y = car.offroad ? Math.sin(state.time * 31) * 0.012 * Math.min(1, car.v / 8) : 0;
    const spin = car.v * dt / 0.34;
    for (const w of carViz.wheels) w.rotation.x += spin;
    for (const p of carViz.steerPivots) p.rotation.y = car.delta * 2.2;

    // dunia
    updateChunks(car.s);
    updateTiles(dt || 0.016, carPos.x, carPos.z, state.started ? 5 : 9);
    const S = updateSky(dt, wNear);

    updateCamera(dtRaw, heading);
    sky.position.copy(camera.position);
    // laut ikut kamera (dibulatkan ke grid supaya ombak tidak bergeser)
    const cellW = 2800 / SEA_SEG;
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
    // bayangan mengikuti mobil
    sun.position.copy(carPos).addScaledVector(lightDir, 150);
    sun.target.position.copy(carPos);
    // mercusuar berputar
    for (const b of lighthouses) b.rotation.y += dt * 0.6;
    // salju turun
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
    // kunang-kunang di bukit bunga saat malam
    ffMat.opacity = 0.95 * smoothstep(0.5, 0.95, S.night) * smoothstep(0.4, 0.9, wNear[0]);
    fireflies.visible = ffMat.opacity > 0.01;
    if (fireflies.visible) {
      for (let i = 0; i < FF_N; i++) {
        const a = ffSeed[i * 3], b = ffSeed[i * 3 + 1], c = ffSeed[i * 3 + 2];
        const lat = (a < 0.5 ? -1 : 1) * (7 + b * 28);
        const sAhead = c * 160 - 40;
        road.at(car.s + sAhead, P);
        ffPos[i * 3] = P.x - Math.cos(P.th) * lat + Math.sin(state.time * (0.6 + a) + i) * 1.2;
        ffPos[i * 3 + 1] = P.y + 0.6 + b * 2 + Math.sin(state.time * (1.1 + c) + i * 2) * 0.4;
        ffPos[i * 3 + 2] = P.z + Math.sin(P.th) * lat + Math.cos(state.time * (0.5 + b) + i) * 1.2;
      }
      ffGeo.attributes.position.needsUpdate = true;
    }

    // audio & hud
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
      }
    }

    renderer.render(scene, camera);
    if (!TEST) requestAnimationFrame(frame);
  }

  // bangun dunia terdekat dulu supaya layar pertama tidak kosong
  updateChunks(car.s);
  road.at(car.s, P);
  updateTiles(0.016, P.x, P.z, LOW ? 120 : 250);
  if (TEST) TEST.hooks = { frame, state, car, road, tiles, chunks, audio, startGame, pause, nextRadio, nextPaint, nextCam, toggleCruise, toggleSound, keysDown, touchDown, lighthouses, scene };
  else requestAnimationFrame((t) => { last = t; frame(t); });
})();
