/* Lereng Liar: three.js, model, medan bersalju, pemain, partikel, masukan, suara, tampilan. */
(function () {
  "use strict";
  const C = window.LERENG;
  const K = C.K;
  const THREE = window.THREE;
  const TEST = window.__LERENG_TEST__ || null;
  const $ = (id) => document.getElementById(id);
  const qs = (typeof location !== "undefined" && location.search) || "";
  const EMBED = /[?&]embed=1\b/.test(qs);
  if (EMBED) document.body.classList.add("embed");
  const TOUCH = (navigator.maxTouchPoints || 0) > 0 || /[?&]touch=1\b/.test(qs);
  if (TOUCH) document.body.classList.add("touch");
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* abaikan */ } }
  };
  const fmtN = (n) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));

  // ---------- kualitas ----------
  const QNAMES = ["Hemat", "Sedang", "Tinggi"];
  let qAuto = store.get("lerengQuality") == null || store.get("lerengQuality") === "auto";
  let quality = qAuto ? (TOUCH ? 1 : 2) : clamp(parseInt(store.get("lerengQuality"), 10) || 0, 0, 2);
  const Q = () => ({
    dpr: [1, 1.5, 2][quality],
    shadows: quality >= 1,
    shadowSize: quality >= 2 ? 2048 : 1024,
    nu: [26, 40, 56][quality],
    ns: [20, 30, 42][quality],
    spray: [260, 520, 900][quality],
    flakes: [300, 700, 1400][quality],
    fogFar: [300, 360, 420][quality]
  });

  // ---------- renderer ----------
  const canvas = $("scene");
  let renderer;
  try {
    renderer = TEST ? TEST.renderer(canvas) : new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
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
  const fog = new THREE.Fog(0xd6e6f4, 60, Q().fogFar);
  scene.fog = fog;
  scene.background = new THREE.Color(0xd6e6f4);
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 2600);

  const GLSL_NOISE = `
    float h31(vec3 p){ p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h31(i), h31(i + vec3(1.0,0.0,0.0)), f.x), mix(h31(i + vec3(0.0,1.0,0.0)), h31(i + vec3(1.0,1.0,0.0)), f.x), f.y),
                 mix(mix(h31(i + vec3(0.0,0.0,1.0)), h31(i + vec3(1.0,0.0,1.0)), f.x), mix(h31(i + vec3(0.0,1.0,1.0)), h31(i + vec3(1.0,1.0,1.0)), f.x), f.y), f.z); }
  `;

  // ---------- langit ----------
  const skyU = {
    uTop: { value: new THREE.Color(0x3f86d8) }, uHor: { value: new THREE.Color(0xd8ecfa) },
    uSun: { value: new THREE.Vector3(0.4, 0.5, -0.6) }, uSunCol: { value: new THREE.Color(0xfff1d0) },
    uStars: { value: 0 }, uMoon: { value: 0 }
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.9999; }`,
    fragmentShader: `uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunCol; uniform float uStars; uniform float uMoon; varying vec3 vDir;
      ${GLSL_NOISE}
      void main(){ vec3 d = normalize(vDir); float y = d.y;
        vec3 c = mix(uHor, uTop, pow(clamp(y, 0.0, 1.0), 0.5));
        c = mix(c, uHor * 0.92, clamp(-y * 3.0, 0.0, 1.0));
        vec3 sd = normalize(uSun);
        float s = max(dot(d, sd), 0.0);
        float disc = smoothstep(0.9993, 0.9997, s);
        c += uSunCol * (disc * mix(5.0, 2.2, uMoon) + pow(s, 16.0) * mix(0.42, 0.12, uMoon) + pow(s, 3.0) * mix(0.12, 0.03, uMoon));
        if (uStars > 0.01 && y > 0.0) {
          vec3 q = d * 340.0; vec3 cell = floor(q);
          float r = h31(cell);
          float st = step(0.9965, r) * smoothstep(0.7, 0.0, length(fract(q) - 0.5) * 2.0);
          c += vec3(st * uStars * (0.6 + 0.6 * h31(cell + 3.1))) * smoothstep(0.0, 0.25, y);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 16), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  // ---------- cahaya ----------
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x8aa0c0, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d8, 2.6);
  sun.castShadow = true;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.35;
  function setShadowSize() {
    const sz = Q().shadowSize;
    sun.shadow.mapSize.set(sz, sz);
    const cam = sun.shadow.camera;
    cam.left = -38; cam.right = 38; cam.top = 38; cam.bottom = -38; cam.near = 1; cam.far = 260;
    cam.updateProjectionMatrix();
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  setShadowSize();
  scene.add(sun); scene.add(sun.target);
  const sunDir = new THREE.Vector3(0.4, 0.5, -0.6).normalize();

  let envTex = null;
  function buildEnv() {
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      const s2 = new THREE.Scene();
      s2.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), skyMat));
      const rt = pm.fromScene(s2, 0.04);
      if (envTex) envTex.dispose();
      envTex = rt.texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.45;
      pm.dispose();
    } catch (e) { envTex = null; }
  }

  // ---------- waktu: pagi, siang, sore, senja, malam, fajar ----------
  const PAL = [
    { at: 0.00, top: 0x4a8fe0, hor: 0xcfe4f5, fog: 0xd2e3f1, sun: 0xfff0d8, si: 2.5, el: 0.42, hs: 0xd8ecff, hg: 0x8aa0c0, hi: 1.1, st: 0, moon: 0, exp: 1.0 },
    { at: 0.28, top: 0x2f7de0, hor: 0xe3f0fb, fog: 0xdfeaf5, sun: 0xffffff, si: 2.9, el: 0.75, hs: 0xe2f0ff, hg: 0x93a8c4, hi: 1.15, st: 0, moon: 0, exp: 0.95 },
    { at: 0.48, top: 0x5a72c8, hor: 0xffcc92, fog: 0xf1d2b6, sun: 0xffb46c, si: 2.5, el: 0.2, hs: 0xffe2c4, hg: 0x8a8cb0, hi: 1.0, st: 0, moon: 0, exp: 1.02 },
    { at: 0.60, top: 0x2b2f6e, hor: 0xe38a8c, fog: 0xa48fae, sun: 0xff8e6c, si: 1.3, el: 0.06, hs: 0xd7a9c4, hg: 0x5a5888, hi: 0.85, st: 0.35, moon: 0, exp: 1.1 },
    { at: 0.74, top: 0x0a1232, hor: 0x273768, fog: 0x2d3d6a, sun: 0xa9c2ff, si: 1.0, el: 0.55, hs: 0x6a86c8, hg: 0x222a4a, hi: 0.8, st: 1, moon: 1, exp: 1.25 },
    { at: 0.90, top: 0x343f80, hor: 0xf0aaa0, fog: 0xb8a7c0, sun: 0xffc4a2, si: 1.5, el: 0.1, hs: 0xe7c2d2, hg: 0x6a6a96, hi: 0.95, st: 0.25, moon: 0, exp: 1.08 },
    { at: 1.00, top: 0x4a8fe0, hor: 0xcfe4f5, fog: 0xd2e3f1, sun: 0xfff0d8, si: 2.5, el: 0.42, hs: 0xd8ecff, hg: 0x8aa0c0, hi: 1.1, st: 0, moon: 0, exp: 1.0 }
  ];
  const tc1 = new THREE.Color(), tc2 = new THREE.Color();
  function mixHex(target, a, b, t) { tc1.setHex(a); tc2.setHex(b); target.copy(tc1).lerp(tc2, t); }
  let dayPhase = 0, envPhase = -1, nightK = 0;
  function applyDay(ph, azim) {
    ph = ((ph % 1) + 1) % 1;
    let i = 0;
    while (i < PAL.length - 2 && PAL[i + 1].at <= ph) i++;
    const a = PAL[i], b = PAL[i + 1];
    const t = clamp((ph - a.at) / (b.at - a.at), 0, 1);
    const s = t * t * (3 - 2 * t);
    mixHex(skyU.uTop.value, a.top, b.top, s);
    mixHex(skyU.uHor.value, a.hor, b.hor, s);
    mixHex(fog.color, a.fog, b.fog, s);
    scene.background.copy(fog.color);
    mixHex(sun.color, a.sun, b.sun, s);
    skyU.uSunCol.value.copy(sun.color);
    sun.intensity = lerp(a.si, b.si, s);
    mixHex(hemi.color, a.hs, b.hs, s);
    mixHex(hemi.groundColor, a.hg, b.hg, s);
    hemi.intensity = lerp(a.hi, b.hi, s);
    skyU.uStars.value = lerp(a.st, b.st, s);
    skyU.uMoon.value = lerp(a.moon, b.moon, s);
    nightK = skyU.uMoon.value;
    renderer.toneMappingExposure = lerp(a.exp, b.exp, s);
    const el = lerp(a.el, b.el, s);
    sunDir.set(Math.cos(azim) * Math.cos(el), Math.sin(el), Math.sin(azim) * Math.cos(el)).normalize();
    skyU.uSun.value.copy(sunDir);
    if (crystalMat) crystalMat.emissiveIntensity = 0.7 + nightK * 1.3;
    // gunung jauh: kabut tipis warna cakrawala (tanpa kabut penuh supaya tetap terlihat)
    if (mountMat && mountMat.emissive) { mountMat.color.setRGB(1, 1, 1).lerp(fog.color, 0.45); mountMat.emissive.copy(fog.color).multiplyScalar(0.35); }
    dayPhase = ph;
  }

  // ---------- geometri bantu ----------
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpM = new THREE.Matrix4(), tmpS = new THREE.Vector3(1, 1, 1);
  const UPV = new THREE.Vector3(0, 1, 0);
  const colA = new THREE.Color(), colB = new THREE.Color();
  function prep(geo, colorFn, jitter, seed) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    const pos = g.attributes.position;
    if (jitter) {
      const r = C.mulberry(seed || 1);
      const map = new Map();
      for (let i = 0; i < pos.count; i++) {
        const key = pos.getX(i).toFixed(3) + "," + pos.getY(i).toFixed(3) + "," + pos.getZ(i).toFixed(3);
        let d = map.get(key);
        if (!d) { d = [(r() - 0.5) * jitter, (r() - 0.5) * jitter * 0.6, (r() - 0.5) * jitter]; map.set(key, d); }
        pos.setXYZ(i, pos.getX(i) + d[0], pos.getY(i) + d[1], pos.getZ(i) + d[2]);
      }
    }
    g.computeVertexNormals();
    const nor = g.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i += 3) {
      // satu warna per segitiga supaya tampak low-poly tegas
      const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
      const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
      const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      colorFn(colA, cx, cy, cz, nor.getX(i), nor.getY(i), nor.getZ(i));
      for (let k = 0; k < 3; k++) { col[(i + k) * 3] = colA.r; col[(i + k) * 3 + 1] = colA.g; col[(i + k) * 3 + 2] = colA.b; }
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.deleteAttribute("uv");
    return g;
  }
  function merge(list) {
    let n = 0;
    for (const g of list) n += g.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), Cc = new Float32Array(n * 3);
    let o = 0;
    for (const g of list) {
      P.set(g.attributes.position.array, o * 3);
      N.set(g.attributes.normal.array, o * 3);
      Cc.set(g.attributes.color.array, o * 3);
      o += g.attributes.position.count;
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.BufferAttribute(P, 3));
    out.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    out.setAttribute("color", new THREE.BufferAttribute(Cc, 3));
    out.computeBoundingSphere();
    return out;
  }
  const at = (geo, x, y, z, rx, ry, rz, sx, sy, sz) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
    geo.applyMatrix4(m);
    return geo;
  };
  const SNOW = new THREE.Color(0xf4f8ff);

  // pinus tinggi (tinggi dasar 8 m)
  function treeGeo(tiers, baseR, tierH, topY, snowK, seed) {
    const parts = [];
    parts.push(prep(at(new THREE.CylinderGeometry(0.16, 0.26, 1.8, 6), 0, 0.9, 0), (c) => c.setHex(0x5b3b26)));
    const greens = [0x1d4a37, 0x235740, 0x1a4232, 0x2a5e45];
    for (let i = 0; i < tiers; i++) {
      const t = i / Math.max(1, tiers - 1);
      const r = baseR * (1 - t * 0.62), h = tierH * (1 - t * 0.25);
      const y0 = 1.3 + (topY - 1.3 - tierH * 0.6) * t;
      const cone = at(new THREE.ConeGeometry(r, h, 8, 2, false), 0, y0 + h / 2, 0, 0, i * 0.7, 0);
      const green = greens[i % greens.length];
      parts.push(prep(cone, (c, x, y, z, nx, ny) => {
        const rel = (y - y0) / h;
        const snowy = ny > 0.35 && rel > 0.18 && (rel > 0.5 || ((x * 7.1 + z * 3.7) % 1 + 1) % 1 < snowK);
        if (snowy) c.copy(SNOW).multiplyScalar(0.96 + rel * 0.04);
        else c.setHex(green).multiplyScalar(0.85 + rel * 0.3);
      }, 0.16 * r, seed + i));
    }
    return merge(parts);
  }
  function rockGeo(seed) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position, r = C.mulberry(seed);
    const map = new Map();
    for (let i = 0; i < p.count; i++) {
      const k = p.getX(i).toFixed(3) + p.getY(i).toFixed(3) + p.getZ(i).toFixed(3);
      let f = map.get(k);
      if (f == null) { f = 0.75 + r() * 0.5; map.set(k, f); }
      p.setXYZ(i, p.getX(i) * f * 1.25, Math.max(-0.35, p.getY(i) * f * 0.78), p.getZ(i) * f * 1.05);
    }
    return merge([prep(g, (c, x, y, z, nx, ny) => {
      if (ny > 0.5 && y > 0.05) c.copy(SNOW).multiplyScalar(0.97);
      else c.setHex(0x68707e).multiplyScalar(0.8 + (((x * 5.3 + z * 2.1) % 1 + 1) % 1) * 0.35);
    })]);
  }

  // ---------- bahan ----------
  const mats = [];
  const flatMat = (o) => { const m = safeMode ? new THREE.MeshLambertMaterial(Object.assign({ flatShading: true }, o)) : new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.86, metalness: 0, flatShading: true }, o)); mats.push(m); return m; };
  const treeMat = flatMat({ vertexColors: true });

  // ---------- medan ----------
  const snowU = { uNight: { value: 0 } };
  function makeSnowMat() {
    if (safeMode) { const m = new THREE.MeshLambertMaterial({ vertexColors: true }); mats.push(m); return m; }
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.74, metalness: 0 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uNight = snowU.uNight;
      sh.vertexShader = "attribute vec2 aCourse;\nvarying vec2 vCourse;\nvarying vec3 vWP;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vCourse = aCourse; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = "uniform float uNight;\nvarying vec2 vCourse;\nvarying vec3 vWP;\n" + GLSL_NOISE + sh.fragmentShader
        .replace("#include <color_fragment>", `#include <color_fragment>
          float pist = 1.0 - smoothstep(19.0, 25.0, abs(vCourse.x));
          float cord = 0.5 + 0.5 * sin(vCourse.x * 10.0);
          float snowPatch = n3(vec3(vWP.xz * 0.11, 1.3)) * 0.6 + n3(vec3(vWP.xz * 0.5, 4.1)) * 0.4;
          diffuseColor.rgb *= (1.0 - pist * 0.05 * cord) * (0.93 + 0.1 * snowPatch);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.86, 0.92, 1.04), (1.0 - pist) * 0.6 * snowPatch);`)
        .replace("#include <opaque_fragment>", `
          vec3 cellP = floor(vWP * 7.0);
          float gr = h31(cellP);
          float glint = step(0.982, gr) * step(0.86, fract(gr * 113.0 + dot(normalize(vViewPosition), vec3(3.1, 2.3, 1.7)) * 3.0));
          float fade = smoothstep(55.0, 6.0, length(vViewPosition));
          outgoingLight += vec3(0.95, 0.98, 1.0) * glint * fade * (1.2 + uNight * 0.8);
          #include <opaque_fragment>`);
    };
    mats.push(m);
    return m;
  }
  let snowMat = makeSnowMat();
  const NCH = K.AHEAD + 3;
  const chunkMeshes = [];
  function makeChunkGeo() {
    const q = Q();
    const nu = q.nu, ns = q.ns, nv = (nu + 1) * (ns + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    g.setAttribute("aCourse", new THREE.BufferAttribute(new Float32Array(nv * 2), 2));
    const idx = [];
    for (let j = 0; j < ns; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    g.setIndex(idx);
    g.userData = { nu, ns };
    return g;
  }
  const WID = 100;
  const uOf = (t) => Math.sign(t) * WID * Math.pow(Math.abs(t), 1.55);
  function buildChunk(mesh, idx) {
    const g = mesh.geometry, { nu, ns } = g.userData;
    const P = g.attributes.position.array, N = g.attributes.normal.array, Cc = g.attributes.color.array, A = g.attributes.aCourse.array;
    const c = world.course;
    const s0 = idx * K.CHUNK;
    let k = 0;
    for (let j = 0; j <= ns; j++) {
      const s = s0 + (j / ns) * K.CHUNK;
      const cx = C.centerX(c, s);
      for (let i = 0; i <= nu; i++, k++) {
        const u = uOf(i / nu * 2 - 1);
        const x = cx + u;
        const h = C.terrainH(c, x, s);
        P[k * 3] = x; P[k * 3 + 1] = h; P[k * 3 + 2] = -s;
        const e = 0.6;
        const hx = C.terrainH(c, x + e, s) - C.terrainH(c, x - e, s);
        const hs = C.terrainH(c, x, s + e) - C.terrainH(c, x, s - e);
        // world z = -s, jadi dh/dz = -dh/ds
        let nx = -hx, ny = 2 * e, nz = hs;
        const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
        N[k * 3] = nx; N[k * 3 + 1] = ny; N[k * 3 + 2] = nz;
        const au = Math.abs(u);
        const off = clamp((au - 20) / 30, 0, 1);
        const steep = clamp((0.97 - ny) * 4, 0, 1);
        colA.setRGB(0.955, 0.972, 1.0).lerp(colB.setRGB(0.83, 0.88, 0.97), off * 0.55 + steep * 0.35);
        Cc[k * 3] = colA.r; Cc[k * 3 + 1] = colA.g; Cc[k * 3 + 2] = colA.b;
        A[k * 2] = u; A[k * 2 + 1] = s;
      }
    }
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true;
    g.attributes.color.needsUpdate = true; g.attributes.aCourse.needsUpdate = true;
    g.computeBoundingSphere();
    mesh.userData.idx = idx;
  }
  function makeChunkMeshes() {
    for (const m of chunkMeshes) { scene.remove(m); m.geometry.dispose(); }
    chunkMeshes.length = 0;
    for (let i = 0; i < NCH; i++) {
      const m = new THREE.Mesh(makeChunkGeo(), snowMat);
      m.receiveShadow = true;
      m.frustumCulled = true;
      m.userData.idx = null;
      scene.add(m);
      chunkMeshes.push(m);
    }
  }

  // ---------- landasan lompat ----------
  const rampMat = flatMat({ vertexColors: true, side: THREE.DoubleSide });
  rampMat.flatShading = false;
  const rampMeshes = [];
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), rampMat);
    m.castShadow = true; m.receiveShadow = true; m.visible = false;
    scene.add(m); rampMeshes.push(m);
  }
  function buildRamp(mesh, o) {
    const c = world.course;
    const NT = 12, NW = 6;
    const P = [], Cc = [];
    const top = (t, w) => {
      const s = o.s + t * o.len, x = o.x + (w - 0.5) * o.wid;
      const l = C.rampLift(o, x, s);
      return [x, C.terrainH(c, x, s) + Math.max(0, l) + 0.02, -s];
    };
    const base = (t, w) => {
      const s = o.s + t * o.len, x = o.x + (w - 0.5) * o.wid;
      return [x, C.terrainH(c, x, s) - 0.4, -s];
    };
    const quad = (a, b, cc, d, col) => {
      P.push(...a, ...cc, ...b, ...a, ...d, ...cc);
      for (let k = 0; k < 6; k++) Cc.push(col.r, col.g, col.b);
    };
    const cTop = new THREE.Color(0xe8f0ff), cSide = new THREE.Color(0xc3d2ea), cLip = new THREE.Color(0xff8a3d), cEdge = new THREE.Color(0x3d6cff);
    for (let i = 0; i < NT; i++) for (let j = 0; j < NW; j++) {
      const t0 = i / NT, t1 = (i + 1) / NT, w0 = j / NW, w1 = (j + 1) / NW;
      const lip = i >= NT - 1;
      const stripe = (j === 0 || j === NW - 1) && i % 3 === 1;
      quad(top(t0, w0), top(t1, w0), top(t1, w1), top(t0, w1), lip ? cLip : stripe ? cEdge : cTop);
    }
    // sisi kiri, kanan, dan muka bibir
    for (let i = 0; i < NT; i++) {
      const t0 = i / NT, t1 = (i + 1) / NT;
      quad(base(t0, 0), base(t1, 0), top(t1, 0), top(t0, 0), cSide);
      quad(top(t0, 1), top(t1, 1), base(t1, 1), base(t0, 1), cSide);
    }
    for (let j = 0; j < NW; j++) {
      const w0 = j / NW, w1 = (j + 1) / NW;
      quad(top(1, w0), top(1, w1), base(1, w1), base(1, w0), cSide);
    }
    const g = mesh.geometry;
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(Cc), 3));
    g.computeVertexNormals();
    g.computeBoundingSphere();
    mesh.visible = true;
    mesh.userData.o = o;
  }

  // ---------- benda instanced ----------
  function inst(geo, mat, max, shadow) {
    const m = new THREE.InstancedMesh(geo, mat, max);
    m.count = 0; m.castShadow = !!shadow; m.receiveShadow = true;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  }
  const treeM = inst(treeGeo(4, 2.1, 2.7, 7.6, 0.35, 11), treeMat, 520, true);
  const pineM = inst(treeGeo(3, 1.9, 2.0, 3.8, 0.6, 29), treeMat, 360, true);
  const rockM = inst(rockGeo(7), treeMat, 160, true);
  const poleGeo = merge([prep(at(new THREE.CylinderGeometry(0.045, 0.06, 2.1, 6), 0, 1.05, 0), (c) => c.setHex(0xdde4ee))]);
  const poleM = inst(poleGeo, treeMat, 80, true);
  const flagShape = new THREE.BufferGeometry();
  flagShape.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 2.05, 0, 0, 1.35, 0, 0.75, 1.75, 0.08, 0, 2.05, 0, 0.75, 1.75, 0.08, 0, 1.35, 0]), 3));
  const flagGeo = merge([prep(flagShape, (c) => c.setHex(0xffffff))]);
  const flagMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
  mats.push(flagMat);
  const flagM = inst(flagGeo, flagMat, 80, false);
  flagM.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(80 * 3), 3);
  let crystalMat = new THREE.MeshStandardMaterial({ color: 0x9ff4ff, emissive: 0x22b8ff, emissiveIntensity: 0.8, roughness: 0.12, metalness: 0.2, flatShading: true });
  mats.push(crystalMat);
  const crystalGeo = new THREE.OctahedronGeometry(0.34, 0);
  crystalGeo.scale(1, 1.7, 1);
  const crystalM = inst(crystalGeo, crystalMat, 160, false);
  const FLAGC = [new THREE.Color(0xff3b55), new THREE.Color(0x2f72ff), new THREE.Color(0xffd34a)];

  let objVersion = -1;
  const activeCrystals = [], activeGates = [];
  function syncObjects() {
    if (world.version === objVersion) return;
    objVersion = world.version;
    let nt = 0, np = 0, nr = 0, nf = 0, nrm = 0;
    activeCrystals.length = 0; activeGates.length = 0;
    const usedRamps = new Set();
    for (const m of rampMeshes) if (m.visible && m.userData.o && world.chunks.has(Math.floor(m.userData.o.s / K.CHUNK))) usedRamps.add(m.userData.o);
    for (const m of rampMeshes) if (m.visible && (!m.userData.o || !usedRamps.has(m.userData.o))) { m.visible = false; m.userData.o = null; }
    for (const [, ch] of world.chunks) {
      for (const o of ch.objs) {
        if (o.t === "tree" || o.t === "pine2") {
          const y = C.terrainH(world.course, o.x, o.s) - 0.25;
          const sc = o.t === "tree" ? o.h / 8 : o.h / 4;
          tmpQ.setFromAxisAngle(UPV, o.rot);
          tmpS.set(sc * (o.sc || 1) * 0.95, sc, sc * (o.sc || 1) * 0.95);
          tmpM.compose(tmpV.set(o.x, y, -o.s), tmpQ, tmpS);
          if (o.t === "tree" && nt < treeM.instanceMatrix.count) treeM.setMatrixAt(nt++, tmpM);
          else if (o.t === "pine2" && np < pineM.instanceMatrix.count) pineM.setMatrixAt(np++, tmpM);
        } else if (o.t === "rock" && nr < rockM.instanceMatrix.count) {
          const y = C.terrainH(world.course, o.x, o.s) - 0.15;
          tmpQ.setFromAxisAngle(UPV, o.rot); tmpS.set(o.sc, o.sc, o.sc);
          tmpM.compose(tmpV.set(o.x, y, -o.s), tmpQ, tmpS);
          rockM.setMatrixAt(nr++, tmpM);
        } else if ((o.t === "flagL" || o.t === "flagR") && nf < flagM.instanceMatrix.count) {
          const y = C.terrainH(world.course, o.x, o.s) - 0.1;
          tmpQ.setFromAxisAngle(UPV, o.t === "flagL" ? Math.PI : 0); tmpS.set(1, 1, 1);
          tmpM.compose(tmpV.set(o.x, y, -o.s), tmpQ, tmpS);
          poleM.setMatrixAt(nf, tmpM); flagM.setMatrixAt(nf, tmpM);
          flagM.setColorAt(nf, o.done ? FLAGC[2] : FLAGC[o.col]);
          o._fi = nf; activeGates.push(o);
          nf++;
        } else if (o.t === "crystal") {
          activeCrystals.push(o);
        } else if (o.t === "ramp" && !usedRamps.has(o)) {
          const m = rampMeshes.find((mm) => !mm.visible);
          if (m) { buildRamp(m, o); usedRamps.add(o); }
          nrm++;
        }
      }
    }
    treeM.count = nt; pineM.count = np; rockM.count = nr; poleM.count = nf; flagM.count = nf;
    for (const m of [treeM, pineM, rockM, poleM, flagM]) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere && (m.boundingSphere = null); }
    flagM.instanceColor.needsUpdate = true;
    void nrm;
  }
  function refreshGate(o) {
    if (o._fi == null) return;
    flagM.setColorAt(o._fi, FLAGC[2]);
    flagM.instanceColor.needsUpdate = true;
  }
  function updateCrystals(t) {
    let n = 0;
    for (const o of activeCrystals) {
      if (o.gone || n >= crystalM.instanceMatrix.count) continue;
      const y = C.terrainH(world.course, o.x, o.s) + o.hy + Math.sin(t * 2.4 + o.s) * 0.12;
      tmpQ.setFromAxisAngle(UPV, t * 2 + o.s * 0.3);
      tmpS.set(1, 1, 1);
      tmpM.compose(tmpV.set(o.x, y, -o.s), tmpQ, tmpS);
      crystalM.setMatrixAt(n, tmpM);
      glow.put(o.x, y, -o.s, 2.6, 0.55);
      n++;
    }
    crystalM.count = n;
    crystalM.instanceMatrix.needsUpdate = true;
  }

  // ---------- gunung latar ----------
  const mountains = new THREE.Group();
  let mountMat = null;
  scene.add(mountains);
  (function buildMountains() {
    const r = C.mulberry(99);
    const parts = [];
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2 + r() * 0.2;
      const dist = 820 + r() * 380;
      const hgt = 220 + r() * 330, rad = 260 + r() * 260;
      const g = new THREE.ConeGeometry(rad, hgt, 10, 5);
      const p = g.attributes.position;
      const rr = C.mulberry(500 + i);
      for (let k = 0; k < p.count; k++) {
        const y = p.getY(k) + hgt / 2;
        if (y > hgt * 0.98) continue;
        const f = 1 + (rr() - 0.5) * 0.35;
        p.setXYZ(k, p.getX(k) * f, p.getY(k) + (rr() - 0.5) * hgt * 0.06, p.getZ(k) * f);
      }
      at(g, Math.cos(ang) * dist, hgt / 2 - 60, Math.sin(ang) * dist, 0, r() * 6, 0);
      parts.push(prep(g, (c, x, y, z, nx, ny) => {
        const snowLine = 110 + ((x * 0.013 + z * 0.007) % 1 + 1) % 1 * 60;
        if (y > snowLine && ny > 0.25) c.setRGB(0.93, 0.95, 1.0);
        else c.setRGB(0.34, 0.4, 0.52).multiplyScalar(0.85 + ny * 0.3);
      }));
    }
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false });
    mats.push(mat);
    mountMat = mat;
    const m = new THREE.Mesh(merge(parts), mat);
    m.frustumCulled = false;
    mountains.add(m);
  })();
  const mountFog = new THREE.Fog(0xffffff, 300, 2400);
  void mountFog;

  // ---------- partikel ----------
  function spriteTex(soft) {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 64;
    const x = cv.getContext && cv.getContext("2d");
    if (x && x.createRadialGradient) {
      const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, "rgba(255,255,255,1)");
      gr.addColorStop(soft ? 0.35 : 0.55, "rgba(255,255,255," + (soft ? 0.55 : 0.9) + ")");
      gr.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    }
    const t = new THREE.CanvasTexture(cv);
    return t;
  }
  const texSoft = spriteTex(true), texHard = spriteTex(false);
  let pxScale = 400;
  function makePoints(max, tex, color, additive) {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(max * 3), size = new Float32Array(max), alpha = new Float32Array(max);
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
    geo.setAttribute("aAlpha", new THREE.BufferAttribute(alpha, 1));
    const uni = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: tex }, uColor: { value: new THREE.Color(color) }, uScale: { value: pxScale } }]);
    uni.uMap.value = tex;
    const mat = new THREE.ShaderMaterial({
      uniforms: uni, transparent: true, depthWrite: false, fog: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: `attribute float aSize; attribute float aAlpha; uniform float uScale; varying float vA;
        #include <fog_pars_vertex>
        void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_PointSize = min(512.0, aSize * uScale / max(0.5, -mvPosition.z)); gl_Position = projectionMatrix * mvPosition; vA = aAlpha;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uColor; varying float vA;
        #include <fog_pars_fragment>
        void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(uColor, t.a * vA); if (gl_FragColor.a < 0.01) discard;
        #include <fog_fragment>
        #include <colorspace_fragment>
        }`
    });
    mats.push(mat);
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    scene.add(pts);
    return { pts, geo, pos, size, alpha, mat, max, n: 0 };
  }
  // semprotan salju: partikel berumur
  function makeSpray(max, tex, color, additive) {
    const P = makePoints(max, tex, color, additive);
    const vel = new Float32Array(max * 3), life = new Float32Array(max), life0 = new Float32Array(max), sz0 = new Float32Array(max);
    let head = 0;
    return {
      P, emit(x, y, z, vx, vy, vz, sz, lf) {
        const i = head; head = (head + 1) % max;
        P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z;
        vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
        life[i] = life0[i] = lf; sz0[i] = sz;
      },
      update(dt, grav, dragK) {
        for (let i = 0; i < max; i++) {
          if (life[i] <= 0) { P.alpha[i] = 0; continue; }
          life[i] -= dt;
          const k = Math.max(0, 1 - dragK * dt);
          vel[i * 3] *= k; vel[i * 3 + 2] *= k; vel[i * 3 + 1] = vel[i * 3 + 1] * k - grav * dt;
          P.pos[i * 3] += vel[i * 3] * dt; P.pos[i * 3 + 1] += vel[i * 3 + 1] * dt; P.pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
          const f = Math.max(0, life[i] / life0[i]);
          P.alpha[i] = Math.min(1, f * 2.2) * 0.85;
          P.size[i] = sz0[i] * (1.6 - f * 0.6);
        }
        P.geo.attributes.position.needsUpdate = true; P.geo.attributes.aAlpha.needsUpdate = true; P.geo.attributes.aSize.needsUpdate = true;
      },
      clear() { life.fill(0); P.alpha.fill(0); }
    };
  }
  let spray = makeSpray(Q().spray, texSoft, 0xffffff, false);
  const cloud = makeSpray(260, texSoft, 0xf2f6ff, false);
  // cahaya kristal: diisi ulang tiap bingkai
  const glowP = makePoints(200, texSoft, 0x6fe9ff, true);
  const glow = {
    put(x, y, z, s, a) { const P = glowP; if (P.n >= P.max) return; const i = P.n++; P.pos[i * 3] = x; P.pos[i * 3 + 1] = y; P.pos[i * 3 + 2] = z; P.size[i] = s; P.alpha[i] = a; },
    begin() { glowP.n = 0; },
    end() { for (let i = glowP.n; i < glowP.max; i++) glowP.alpha[i] = 0; glowP.geo.attributes.position.needsUpdate = true; glowP.geo.attributes.aAlpha.needsUpdate = true; glowP.geo.attributes.aSize.needsUpdate = true; }
  };
  // salju turun di sekitar kamera
  let flakes = null;
  function makeFlakes() {
    if (flakes) { scene.remove(flakes.pts); flakes.geo.dispose(); }
    const n = Q().flakes;
    flakes = makePoints(n, texHard, 0xffffff, false);
    const r = C.mulberry(5);
    for (let i = 0; i < n; i++) {
      flakes.pos[i * 3] = (r() - 0.5) * 80; flakes.pos[i * 3 + 1] = r() * 40; flakes.pos[i * 3 + 2] = (r() - 0.5) * 80;
      flakes.size[i] = 0.06 + r() * 0.1; flakes.alpha[i] = 0.5 + r() * 0.5;
    }
    flakes.geo.attributes.aSize.needsUpdate = true; flakes.geo.attributes.aAlpha.needsUpdate = true;
    flakes.pts.frustumCulled = false;
  }
  makeFlakes();
  const flakeOrigin = new THREE.Vector3();
  function updateFlakes(dt, t) {
    const P = flakes.pos, n = flakes.max;
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < n; i++) {
      let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      y -= dt * (1.2 + (i % 7) * 0.15);
      x += Math.sin(t * 0.7 + i) * dt * 0.5;
      // bungkus di dalam kotak 80x40x80 yang mengikuti kamera
      const rx = x - cx, ry = y - cy, rz = z - cz;
      if (rx > 40) x -= 80; else if (rx < -40) x += 80;
      if (rz > 40) z -= 80; else if (rz < -40) z += 80;
      if (ry < -18) y += 40; else if (ry > 22) y -= 40;
      P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
    }
    flakes.geo.attributes.position.needsUpdate = true;
    void flakeOrigin;
  }

  // ---------- jejak papan ----------
  const TRAIL = 180;
  const trailGeo = new THREE.BufferGeometry();
  const trailPos = new Float32Array(TRAIL * 2 * 3), trailCol = new Float32Array(TRAIL * 2 * 4);
  trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute("color", new THREE.BufferAttribute(trailCol, 4));
  { const idx = []; for (let i = 0; i < TRAIL - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } trailGeo.setIndex(idx); }
  const trailMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  mats.push(trailMat);
  const trailMesh = new THREE.Mesh(trailGeo, trailMat);
  trailMesh.frustumCulled = false;
  scene.add(trailMesh);
  const trail = [];
  function trailPush(x, y, z, dx, dz, on, w) {
    trail.unshift({ x, y, z, dx, dz, on, w });
    if (trail.length > TRAIL) trail.pop();
  }
  function trailUpdate() {
    for (let i = 0; i < TRAIL; i++) {
      const p = trail[i];
      for (let k = 0; k < 2; k++) {
        const vi = i * 2 + k;
        if (!p) { trailCol[vi * 4 + 3] = 0; continue; }
        const side = k === 0 ? -1 : 1;
        // tegak lurus arah gerak
        const w = p.w;
        trailPos[vi * 3] = p.x + (-p.dz) * side * w; trailPos[vi * 3 + 1] = p.y + 0.04; trailPos[vi * 3 + 2] = p.z + p.dx * side * w;
        trailCol[vi * 4] = 0.62; trailCol[vi * 4 + 1] = 0.7; trailCol[vi * 4 + 2] = 0.84;
        trailCol[vi * 4 + 3] = p.on ? (1 - i / TRAIL) * 0.5 : 0;
      }
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.color.needsUpdate = true;
  }

  // ---------- pemain ----------
  const SUITS = [
    { name: "Merah Cabai", col: 0xe8453c, need: 0 },
    { name: "Biru Es", col: 0x2f8bff, need: 0 },
    { name: "Kuning Jagung", col: 0xffc531, need: 0 },
    { name: "Hijau Pakis", col: 0x2fbf78, need: 30000 },
    { name: "Ungu Senja", col: 0x9b5cff, need: 100000 },
    { name: "Hitam Arang", col: 0x30343f, need: 250000 },
    { name: "Emas Puncak", col: 0xd9a938, need: 600000 }
  ];
  let careerTotal = parseInt(store.get("lerengTotal"), 10) || 0;
  let suitIdx = clamp(parseInt(store.get("lerengSuit"), 10) || 0, 0, SUITS.length - 1);
  if (SUITS[suitIdx].need > careerTotal) suitIdx = 0;

  const rider = new THREE.Group();
  const yawG = new THREE.Group(), alignG = new THREE.Group(), flipG = new THREE.Group(), leanG = new THREE.Group();
  rider.add(yawG); yawG.add(alignG); alignG.add(flipG); flipG.add(leanG);
  scene.add(rider);
  const std = (col, o) => { const m = new THREE.MeshStandardMaterial(Object.assign({ color: col, roughness: 0.62, metalness: 0 }, o)); mats.push(m); return m; };
  const mJacket = std(SUITS[suitIdx].col, { roughness: 0.55 });
  const mPants = std(0x27324a, { roughness: 0.8 });
  const mGlove = std(0x1d2330);
  const mHelmet = std(0xf3f5f8, { roughness: 0.35 });
  const mGoggle = std(0xff9a2e, { emissive: 0xff7a1a, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.5 });
  const mBoard = std(0x18202e, { roughness: 0.4 });
  const mDeck = std(0xffffff, { roughness: 0.45 });
  const mBind = std(0x0f141d);
  const mSkin = std(0xe9b48f);
  const parts = [];
  const addPart = (geo, mat, parent) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; (parent || leanG).add(m); parts.push(m); return m; };
  // papan: memanjang di sumbu z lokal (arah maju = +z)
  const boardShape = new THREE.Shape();
  { const L = 0.78, W = 0.15, r = 0.13; boardShape.moveTo(-W, -L + r); boardShape.quadraticCurveTo(-W, -L, -W + r, -L); boardShape.lineTo(W - r, -L); boardShape.quadraticCurveTo(W, -L, W, -L + r);
    boardShape.lineTo(W, L - r); boardShape.quadraticCurveTo(W, L, W - r, L); boardShape.lineTo(-W + r, L); boardShape.quadraticCurveTo(-W, L, -W, L - r); boardShape.lineTo(-W, -L + r); }
  const boardGeo = new THREE.ExtrudeGeometry(boardShape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.01, bevelSegments: 1, curveSegments: 6 });
  boardGeo.rotateX(-Math.PI / 2); boardGeo.translate(0, 0.02, 0);
  addPart(boardGeo, mBoard);
  const deckGeo = new THREE.ShapeGeometry(boardShape, 6); deckGeo.rotateX(-Math.PI / 2); deckGeo.scale(0.82, 1, 0.9); deckGeo.translate(0, 0.068, 0);
  const deck = addPart(deckGeo, mDeck);
  deck.castShadow = false;
  for (const z of [-0.27, 0.27]) addPart(at(new THREE.BoxGeometry(0.24, 0.06, 0.13), 0, 0.1, z), mBind);
  const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 3, 8);
  // anggota badan: tiap potong kapsul dengan panjang 1 lalu diregangkan
  const limbs = {};
  for (const [name, r, mat] of [["shinF", 0.075, mPants], ["shinB", 0.075, mPants], ["thighF", 0.09, mPants], ["thighB", 0.09, mPants], ["uarmF", 0.065, mJacket], ["uarmB", 0.065, mJacket], ["farmF", 0.058, mJacket], ["farmB", 0.058, mJacket]]) {
    const g = cap(r, 1); g.translate(0, 0.5, 0);
    limbs[name] = addPart(g, mat);
  }
  const torso = addPart((() => { const g = cap(0.19, 0.42); g.translate(0, 0.21 + 0.19, 0); g.scale(1.0, 1, 1.15); return g; })(), mJacket);
  const pack = addPart(at(new THREE.BoxGeometry(0.14, 0.34, 0.3), 0, 0, 0), std(0x1e2636));
  const headG = new THREE.Group(); leanG.add(headG);
  addPart(new THREE.SphereGeometry(0.155, 16, 12), mHelmet, headG);
  addPart(at(new THREE.SphereGeometry(0.128, 12, 10), 0.01, -0.045, 0.02), mSkin, headG);
  addPart(at(new THREE.BoxGeometry(0.22, 0.075, 0.08), 0, 0.0, 0.135), mGoggle, headG);
  const handF = addPart(new THREE.SphereGeometry(0.07, 8, 6), mGlove), handB = addPart(new THREE.SphereGeometry(0.07, 8, 6), mGlove);
  const scarf = addPart(at(new THREE.BoxGeometry(0.06, 0.05, 0.42), 0, 0, -0.21), std(0xfff1c7), headG);
  scarf.position.set(0, -0.2, -0.05);
  const blobShadow = new THREE.Mesh(new THREE.CircleGeometry(0.9, 20), new THREE.MeshBasicMaterial({ color: 0x1a2a48, transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  blobShadow.rotation.x = -Math.PI / 2;
  blobShadow.scale.set(0.5, 1.2, 1);
  scene.add(blobShadow);
  function setSuit(i) {
    suitIdx = i; store.set("lerengSuit", i);
    mJacket.color.setHex(SUITS[i].col);
    mJacket.metalness = i === 6 ? 0.55 : 0;
    mJacket.roughness = i === 6 ? 0.3 : 0.55;
    mDeck.color.setHex(SUITS[(i + 2) % 3].col);
  }
  setSuit(suitIdx);
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vk = new THREE.Vector3();
  function limb(m, a, b) {
    vb.subVectors(b, a);
    const l = vb.length();
    m.position.copy(a);
    m.quaternion.setFromUnitVectors(UPV, vb.multiplyScalar(1 / Math.max(1e-4, l)));
    m.scale.set(1, l, 1);
  }
  function knee(out, foot, hip, bend, dirX) {
    out.addVectors(foot, hip).multiplyScalar(0.5);
    const d = foot.distanceTo(hip);
    const full = 0.86;
    const k = Math.sqrt(Math.max(0, (full / 2) * (full / 2) - (d / 2) * (d / 2)));
    out.x += dirX * (k + bend * 0.05);
    return out;
  }
  const J = { footF: new THREE.Vector3(), footB: new THREE.Vector3(), hip: new THREE.Vector3(), kneeF: new THREE.Vector3(), kneeB: new THREE.Vector3(), chest: new THREE.Vector3(), shF: new THREE.Vector3(), shB: new THREE.Vector3(), elF: new THREE.Vector3(), elB: new THREE.Vector3(), hF: new THREE.Vector3(), hB: new THREE.Vector3() };
  const pose = { crouch: 0.3, grab: 0, arms: 0.4, twist: 0 };
  function poseRider(t) {
    const cr = pose.crouch;
    J.footF.set(0, 0.11, 0.27); J.footB.set(0, 0.11, -0.27);
    const hipY = 0.93 - cr * 0.36;
    J.hip.set(0.05 + cr * 0.12, hipY, 0.0);
    knee(J.kneeF, J.footF, J.hip, cr, 1); knee(J.kneeB, J.footB, J.hip, cr, 1);
    limb(limbs.shinF, J.footF, J.kneeF); limb(limbs.shinB, J.footB, J.kneeB);
    limb(limbs.thighF, J.kneeF, J.hip); limb(limbs.thighB, J.kneeB, J.hip);
    // badan condong ke depan (sisi dada = +x) saat merunduk
    const lean = 0.15 + cr * 0.55;
    torso.position.copy(J.hip);
    torso.rotation.set(0, pose.twist * 0.4, -lean);
    J.chest.set(J.hip.x + Math.sin(lean) * 0.62, J.hip.y + Math.cos(lean) * 0.62, 0);
    headG.position.set(J.chest.x + 0.06, J.chest.y + 0.2, 0.02);
    headG.rotation.set(0, -0.25 + pose.twist * 0.5, -lean * 0.4);
    scarf.rotation.set(Math.sin(t * 14) * 0.08, 0, Math.sin(t * 11) * 0.12);
    pack.position.set(J.hip.x + Math.sin(lean) * 0.33 - Math.cos(lean) * 0.2, J.hip.y + Math.cos(lean) * 0.33 + Math.sin(lean) * 0.2 - 0.02, 0);
    pack.rotation.set(0, 0, -lean);
    J.shF.set(J.chest.x - 0.02, J.chest.y - 0.06, 0.17); J.shB.set(J.chest.x - 0.02, J.chest.y - 0.06, -0.17);
    const ar = pose.arms;
    J.hF.set(J.chest.x + 0.15, J.chest.y - 0.45 + ar * 0.35, 0.55 + ar * 0.15);
    J.hB.set(J.chest.x + 0.05, J.chest.y - 0.5 + ar * 0.3, -0.5 - ar * 0.15);
    if (pose.grab > 0) { vk.set(0.16, 0.1, 0.05); J.hF.lerp(vk, pose.grab); }
    J.elF.addVectors(J.shF, J.hF).multiplyScalar(0.5); J.elF.x += 0.1; J.elF.y -= 0.05;
    J.elB.addVectors(J.shB, J.hB).multiplyScalar(0.5); J.elB.x += 0.08; J.elB.y -= 0.05;
    limb(limbs.uarmF, J.shF, J.elF); limb(limbs.farmF, J.elF, J.hF);
    limb(limbs.uarmB, J.shB, J.elB); limb(limbs.farmB, J.elB, J.hB);
    handF.position.copy(J.hF); handB.position.copy(J.hB);
  }

  // ---------- dunia & keadaan ----------
  let world = null;
  const state = { mode: "menu", paused: false, t: 0, gameMode: "endless", startPhase: 0 };
  const view = { head: 0, spinBase: 0, spinV: 0, flipV: 0, tumble: 0, tumbleAx: 0, shake: 0, fov: 62, slopeP: 0, slopeR: 0, y: 0, camPos: new THREE.Vector3(), camLook: new THREE.Vector3(), rideT: 0 };

  function newWorld(mode, seed) {
    world = C.createWorld(seed || (TEST && TEST.seed) || (1 + Math.floor(Math.random() * 1e6)), mode);
    objVersion = -1;
    for (const m of chunkMeshes) m.userData.idx = null;
    for (const m of rampMeshes) { m.visible = false; m.userData.o = null; }
    trail.length = 0;
    spray.clear(); cloud.clear();
    state.startPhase = mode === "sprint" ? 0.4 : mode === "demo" ? 0.44 : 0.04;
    const p = world.player;
    view.head = p.head; view.spinV = 0; view.spinBase = 0; view.flipV = 0; view.tumble = 0;
    view.camPos.set(p.x, p.y + 6, -p.s + 12);
    view.camLook.set(p.x, p.y, -p.s - 8);
    syncChunks(true);
  }
  function syncChunks(force) {
    const need = new Set(world.chunks.keys());
    const have = new Map();
    for (const m of chunkMeshes) if (m.userData.idx != null && need.has(m.userData.idx)) have.set(m.userData.idx, m);
    const free = chunkMeshes.filter((m) => m.userData.idx == null || !need.has(m.userData.idx) || have.get(m.userData.idx) !== m);
    for (const idx of need) {
      if (have.has(idx) && !force) continue;
      const m = have.get(idx) || free.pop();
      if (!m) break;
      buildChunk(m, idx);
      m.visible = true;
    }
    for (const m of chunkMeshes) if (m.userData.idx == null || !need.has(m.userData.idx)) m.visible = false;
    syncObjects();
  }

  // ---------- masukan ----------
  const keys = {};
  const input = { steer: 0, pitch: 0, tuck: false, jump: false, jumpPressed: false };
  let jumpQueued = false;
  const joy = { on: false, id: null, x0: 0, y0: 0, x: 0, y: 0 };
  const btn = { jump: false, tuck: false };
  addEventListener("keydown", (e) => {
    if (e.repeat) { if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code) && e.preventDefault) e.preventDefault(); return; }
    keys[e.code] = true;
    if (e.code === "Space" || e.code.startsWith("Arrow")) { if (e.preventDefault) e.preventDefault(); }
    if (e.code === "Space" && state.mode === "play" && !state.paused) jumpQueued = true;
    if (e.code === "Escape" || e.code === "KeyP") { if (state.mode === "play") togglePause(); }
    if (e.code === "KeyM") toggleSound();
    if (e.code === "KeyG") cycleQuality();
    if ((e.code === "Enter" || e.code === "Space") && state.mode === "menu") startGame("endless");
    else if (e.code === "Enter" && state.mode === "result") startGame(state.gameMode);
    audio.unlock();
  });
  addEventListener("keyup", (e) => { keys[e.code] = false; });
  addEventListener("blur", () => { for (const k in keys) keys[k] = false; });
  const zone = $("stickZone");
  zone.addEventListener("pointerdown", (e) => {
    if (joy.on) return;
    joy.on = true; joy.id = e.pointerId; joy.x0 = joy.x = e.clientX; joy.y0 = joy.y = e.clientY;
    if (zone.setPointerCapture) try { zone.setPointerCapture(e.pointerId); } catch (er) { /* abaikan */ }
    const j = $("joy"); j.style.left = joy.x0 + "px"; j.style.top = joy.y0 + "px"; j.classList.add("on");
    audio.unlock();
    if (e.preventDefault) e.preventDefault();
  });
  zone.addEventListener("pointermove", (e) => {
    if (!joy.on || e.pointerId !== joy.id) return;
    joy.x = e.clientX; joy.y = e.clientY;
    const dx = clamp(joy.x - joy.x0, -56, 56), dy = clamp(joy.y - joy.y0, -56, 56);
    $("knob").style.transform = "translate(" + dx + "px," + dy + "px)";
  });
  const joyEnd = (e) => { if (!joy.on || (e && e.pointerId != null && joy.id != null && e.pointerId !== joy.id)) return; joy.on = false; joy.id = null; $("joy").classList.remove("on"); $("knob").style.transform = ""; };
  zone.addEventListener("pointerup", joyEnd); zone.addEventListener("pointercancel", joyEnd);
  const bJ = $("btnJump"), bT = $("btnTuck");
  bJ.addEventListener("pointerdown", (e) => { btn.jump = true; jumpQueued = state.mode === "play"; bJ.classList.add("down"); audio.unlock(); if (e.preventDefault) e.preventDefault(); });
  const bjUp = () => { btn.jump = false; bJ.classList.remove("down"); };
  bJ.addEventListener("pointerup", bjUp); bJ.addEventListener("pointercancel", bjUp); bJ.addEventListener("pointerleave", bjUp);
  bT.addEventListener("pointerdown", (e) => { btn.tuck = true; bT.classList.add("down"); if (e.preventDefault) e.preventDefault(); });
  const btUp = () => { btn.tuck = false; bT.classList.remove("down"); };
  bT.addEventListener("pointerup", btUp); bT.addEventListener("pointercancel", btUp); bT.addEventListener("pointerleave", btUp);
  function readInput() {
    let steer = 0, pitch = 0;
    if (keys.ArrowLeft || keys.KeyA) steer -= 1;
    if (keys.ArrowRight || keys.KeyD) steer += 1;
    if (keys.ArrowUp || keys.KeyW) pitch += 1;
    if (keys.ArrowDown || keys.KeyS) pitch -= 1;
    let tuck = !!(keys.ArrowDown || keys.KeyS || keys.ShiftLeft || keys.ShiftRight) || btn.tuck;
    if (joy.on) {
      const dx = (joy.x - joy.x0) / 50, dy = (joy.y - joy.y0) / 50;
      if (Math.abs(dx) > 0.12) steer = clamp(dx, -1, 1);
      if (Math.abs(dy) > 0.35) pitch = clamp(-dy, -1, 1);
      if (dy > 0.45) tuck = true;
    }
    input.steer = steer; input.pitch = pitch; input.tuck = tuck;
    input.jump = !!keys.Space || btn.jump;
    input.jumpPressed = jumpQueued;
    jumpQueued = false;
    return input;
  }

  // ---------- suara ----------
  const audio = (function () {
    const A = { ready: false, muted: store.get("lerengMute") === "1", music: store.get("lerengMusic") !== "0", ctx: null };
    let master, sfx, mus, musF, wind, windF, windG, carveG, carveF, rumbleG, noiseBuf;
    let nextNote = 0, step = 0;
    A.unlock = function () {
      if (A.ready) { if (A.ctx.state === "suspended" && A.ctx.resume) A.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { A.ctx = new AC(); } catch (e) { return; }
      const c = A.ctx;
      master = c.createGain(); master.gain.value = A.muted ? 0 : 0.8; master.connect(c.destination);
      sfx = c.createGain(); sfx.gain.value = 0.9; sfx.connect(master);
      mus = c.createGain(); mus.gain.value = A.music ? 0.3 : 0; musF = c.createBiquadFilter(); musF.type = "lowpass"; musF.frequency.value = 2400; musF.connect(mus); mus.connect(master);
      const len = Math.floor(c.sampleRate * 2);
      noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      let b = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = b * 0.6 + w * 0.4; d[i] = b; }
      const loopN = (filterType, f, q) => {
        const src = c.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        const fl = c.createBiquadFilter(); fl.type = filterType; fl.frequency.value = f; fl.Q.value = q;
        const g = c.createGain(); g.gain.value = 0;
        src.connect(fl); fl.connect(g); g.connect(sfx); src.start(0);
        return [g, fl];
      };
      [windG, windF] = loopN("bandpass", 600, 0.7);
      [carveG, carveF] = loopN("highpass", 1800, 0.5);
      [rumbleG] = loopN("lowpass", 110, 0.8);
      wind = true;
      nextNote = c.currentTime + 0.1;
      A.ready = true;
    };
    A.setMuted = function (m) {
      A.muted = m; store.set("lerengMute", m ? "1" : "0");
      if (A.ready) master.gain.setTargetAtTime(m ? 0 : 0.8, A.ctx.currentTime, 0.05);
    };
    A.setMusic = function (m) {
      A.music = m; store.set("lerengMusic", m ? "1" : "0");
      if (A.ready) mus.gain.setTargetAtTime(m ? 0.3 : 0, A.ctx.currentTime, 0.1);
    };
    A.loops = function (speed, carve, ground, rumble, playing) {
      if (!A.ready || !wind) return;
      const t = A.ctx.currentTime;
      const sp = clamp(speed / 30, 0, 1.3);
      windG.gain.setTargetAtTime(playing ? 0.05 + sp * sp * 0.22 : 0.04, t, 0.12);
      windF.frequency.setTargetAtTime(350 + sp * 900, t, 0.2);
      carveG.gain.setTargetAtTime(playing && ground ? (0.03 + carve * 0.16) * Math.min(1, sp * 1.4) : 0, t, 0.05);
      carveF.frequency.setTargetAtTime(1400 + carve * 1400, t, 0.1);
      rumbleG.gain.setTargetAtTime(playing ? rumble * 0.9 : 0, t, 0.2);
    };
    function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
    function tone(freq, type, dur, vol, when, dest, slideTo) {
      if (!A.ready) return;
      const c = A.ctx, t = when || c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      env(g, t, 0.006, vol, dur);
      o.connect(g); g.connect(dest || sfx); o.start(t); o.stop(t + dur + 0.05);
    }
    function burst(dur, vol, type, f, when, q) {
      if (!A.ready) return;
      const c = A.ctx, t = when || c.currentTime;
      const src = c.createBufferSource(); src.buffer = noiseBuf;
      const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 0.8;
      const g = c.createGain(); env(g, t, 0.004, vol, dur);
      src.connect(fl); fl.connect(g); g.connect(sfx); src.start(t); src.stop(t + dur + 0.05);
    }
    A.play = function (name, k) {
      if (!A.ready) return;
      const t = A.ctx.currentTime;
      k = k || 0;
      if (name === "land") { burst(0.18, 0.35 + k * 0.3, "lowpass", 700); tone(90, "sine", 0.15, 0.25 + k * 0.2, t, sfx, 50); }
      else if (name === "ollie") { burst(0.08, 0.2, "bandpass", 1500); tone(220, "triangle", 0.08, 0.08, t, sfx, 330); }
      else if (name === "launch") { burst(0.35, 0.2, "bandpass", 900, t, 0.6); tone(180, "sine", 0.3, 0.1, t, sfx, 420); }
      else if (name === "trick") {
        const base = 523.25 * Math.pow(2, Math.min(9, k) / 12);
        [0, 4, 7, 12].forEach((s, i) => tone(base * Math.pow(2, s / 12), "triangle", 0.18, 0.12, t + i * 0.055));
      } else if (name === "sloppy") { tone(300, "square", 0.16, 0.06, t, sfx, 180); }
      else if (name === "crystal") { tone(1318 * Math.pow(2, (k % 5) / 12), "sine", 0.16, 0.09, t); tone(2637, "sine", 0.08, 0.04, t + 0.03); }
      else if (name === "gate") { tone(784, "triangle", 0.12, 0.1, t); tone(1175, "triangle", 0.16, 0.1, t + 0.07); }
      else if (name === "near") { burst(0.22, 0.18, "bandpass", 2200, t, 1.5); tone(600, "sine", 0.18, 0.06, t, sfx, 900); }
      else if (name === "crash") { burst(0.5, 0.55, "lowpass", 500); burst(0.3, 0.25, "bandpass", 1800, t + 0.05); tone(110, "sine", 0.35, 0.3, t, sfx, 40); }
      else if (name === "mission") { [0, 4, 7, 12, 16].forEach((s, i) => tone(659 * Math.pow(2, s / 12), "square", 0.12, 0.05, t + i * 0.07)); }
      else if (name === "over") { [12, 7, 3, 0].forEach((s, i) => tone(392 * Math.pow(2, s / 12), "triangle", 0.28, 0.12, t + i * 0.16)); }
      else if (name === "click") { tone(880, "sine", 0.05, 0.05, t); }
    };
    // musik: A minor, F, C, G, 124 bpm, dijadwalkan di depan
    const BPM = 124, STEP = 60 / BPM / 4;
    const ROOTS = [57, 53, 48, 55];
    const CH = [[0, 3, 7, 12], [0, 4, 7, 12], [0, 4, 7, 12], [0, 4, 7, 11]];
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
    A.tick = function (intensity, playing) {
      if (!A.ready || !A.music) return;
      const c = A.ctx;
      musF.frequency.setTargetAtTime(playing ? 900 + intensity * 3400 : 1100, c.currentTime, 0.3);
      if (nextNote < c.currentTime - 0.5) nextNote = c.currentTime + 0.05;
      while (nextNote < c.currentTime + 0.14) {
        const bar = Math.floor(step / 16) % 4, s = step % 16;
        const root = ROOTS[bar], ch = CH[bar];
        if (s % 4 === 0) tone(mtof(root - 12), "triangle", STEP * 3.2, 0.22, nextNote, musF);
        if (s % 4 === 2) tone(mtof(root - 12 + 12), "triangle", STEP * 1.2, 0.1, nextNote, musF);
        if (s % 2 === 0 || intensity > 0.45) tone(mtof(root + 12 + ch[(s >> (intensity > 0.45 ? 0 : 1)) % 4]), "square", STEP * 0.9, 0.035, nextNote, musF);
        if (s === 0 || s === 8) { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(140, nextNote); o.frequency.exponentialRampToValueAtTime(45, nextNote + 0.12); env(g, nextNote, 0.003, 0.35, 0.14); o.connect(g); g.connect(musF); o.start(nextNote); o.stop(nextNote + 0.2); }
        if (s % 4 === 2 && playing) { const src = c.createBufferSource(); src.buffer = noiseBuf; const f = c.createBiquadFilter(); f.type = "highpass"; f.frequency.value = 6000; const g = c.createGain(); env(g, nextNote, 0.002, 0.08, 0.04); src.connect(f); f.connect(g); g.connect(musF); src.start(nextNote); src.stop(nextNote + 0.08); }
        nextNote += STEP; step++;
      }
    };
    return A;
  })();

  // ---------- tampilan ----------
  let toastT = 0, trickT = 0, airT = 0;
  function toast(msg, secs) { const el = $("toast"); el.textContent = msg; el.classList.add("on"); toastT = secs || 2.4; }
  function showTrick(name, pts, bad) {
    $("trickName").textContent = name;
    const tp = $("trickPts"); tp.textContent = pts; tp.classList.toggle("bad", !!bad);
    trickT = 1.6;
  }
  const floats = [];
  function floatText(txt, wx, wy, wz, col) {
    const el = document.createElement("div");
    el.className = "float"; el.textContent = txt;
    if (col) el.style.color = col;
    $("floats").appendChild(el);
    floats.push({ el, x: wx, y: wy, z: wz, t: 0 });
    if (floats.length > 14) { const f = floats.shift(); if (f.el.remove) f.el.remove(); }
  }
  const projV = new THREE.Vector3();
  function updateFloats(dt) {
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.t += dt;
      projV.set(f.x, f.y + f.t * 1.6, f.z).project(camera);
      const sx = (projV.x * 0.5 + 0.5) * innerWidth, sy = (-projV.y * 0.5 + 0.5) * innerHeight;
      f.el.style.transform = "translate(" + sx.toFixed(0) + "px," + sy.toFixed(0) + "px) translate(-50%,-50%)";
      f.el.style.opacity = String(Math.max(0, 1 - f.t / 1.1));
      if (f.t > 1.1) { if (f.el.remove) f.el.remove(); floats.splice(i, 1); }
    }
  }
  let lastMis = "";
  function renderMissions() {
    const html = world.missions.map((m) => {
      const v = m.id === "dist" ? fmtN(m.have) + "/" + fmtN(m.need) : m.have + "/" + m.need;
      return '<div class="mrow' + (m.done ? " done" : "") + '"><span class="ck">' + (m.done ? "✓" : "○") + '</span><span class="mt">' + m.text + '</span><span class="mv">' + (m.done ? "" : v) + "</span></div>";
    }).join("");
    if (html !== lastMis) { $("missions").innerHTML = html; lastMis = html; }
  }
  function bestKey(m) { return "lerengBest_" + m; }
  function renderBest() {
    const e = parseInt(store.get(bestKey("endless")), 10) || 0, s = parseInt(store.get(bestKey("sprint")), 10) || 0;
    const ed = parseInt(store.get("lerengBestDist"), 10) || 0;
    $("best").innerHTML = (e || s) ? "Rekor Kejar Longsor: <b>" + fmtN(e) + "</b> (" + fmtN(ed) + " m) · Sprint: <b>" + fmtN(s) + "</b>" : "Rekor: belum ada. Mulai dari yang pelan dulu.";
  }
  function renderSuits() {
    const box = $("suits");
    box.innerHTML = "";
    SUITS.forEach((su, i) => {
      const b = document.createElement("button");
      b.className = "suit" + (i === suitIdx ? " sel" : "") + (su.need > careerTotal ? " lock" : "");
      b.style.background = "#" + su.col.toString(16).padStart(6, "0");
      b.setAttribute("aria-label", su.name);
      b.addEventListener("click", () => {
        audio.unlock(); audio.play("click");
        if (su.need > careerTotal) { $("suitNote").textContent = su.name + ": kumpulkan total " + fmtN(su.need) + " poin (sekarang " + fmtN(careerTotal) + ")"; return; }
        setSuit(i); renderSuits();
      });
      box.appendChild(b);
    });
    $("suitNote").textContent = "Jaket: " + SUITS[suitIdx].name;
  }
  function qLabel() { return "Grafis: " + (qAuto ? "Otomatis" : QNAMES[quality]); }
  function renderButtons() {
    $("quality").textContent = qLabel(); $("qualityP").textContent = qLabel();
    $("sound").textContent = "Suara: " + (audio.muted ? "mati" : "nyala");
    $("music").textContent = "Musik: " + (audio.music ? "nyala" : "mati");
    $("btnSound").textContent = audio.muted ? "🔇" : "🔊";
  }

  // ---------- kualitas & ukuran ----------
  function applyQuality(rebuild) {
    const q = Q();
    renderer.setPixelRatio(Math.min(q.dpr, (typeof devicePixelRatio === "number" ? devicePixelRatio : 1) || 1));
    const want = q.shadows && !safeMode;
    if (renderer.shadowMap.enabled !== want) { renderer.shadowMap.enabled = want; for (const m of mats) m.needsUpdate = true; }
    setShadowSize();
    fog.far = q.fogFar;
    if (rebuild) {
      scene.remove(spray.P.pts); spray.P.geo.dispose();
      spray = makeSpray(q.spray, texSoft, 0xffffff, false);
      makeFlakes();
      makeChunkMeshes();
      if (world) syncChunks(true);
    }
    resize();
  }
  function setQuality(qi, auto) {
    qAuto = !!auto;
    const changed = qi !== quality;
    quality = qi;
    store.set("lerengQuality", qAuto ? "auto" : qi);
    applyQuality(changed);
    renderButtons();
  }
  function cycleQuality() {
    // Otomatis -> Hemat -> Sedang -> Tinggi -> Otomatis
    if (qAuto) setQuality(0, false);
    else if (quality < 2) setQuality(quality + 1, false);
    else setQuality(TOUCH ? 1 : 2, true);
    toast(qLabel(), 1.4);
  }
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    updatePxScale();
  }
  function updatePxScale() {
    const h = innerHeight * renderer.getPixelRatio();
    pxScale = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    for (const P of [spray.P, cloud.P, glowP, flakes]) P.mat.uniforms.uScale.value = pxScale;
  }
  addEventListener("resize", resize);

  function enterSafe() {
    if (safeMode) return;
    safeMode = true;
    renderer.shadowMap.enabled = false;
    // ganti bahan bershader khusus dengan yang polos
    snowMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const m of chunkMeshes) m.material = snowMat;
    const lam = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    for (const m of [treeM, pineM, rockM, poleM]) m.material = lam;
    for (const m of rampMeshes) m.material = lam;
    sky.material = new THREE.MeshBasicMaterial({ color: 0x9cc8ee, side: THREE.BackSide, fog: false });
    for (const P of [spray.P, cloud.P, glowP, flakes]) P.pts.visible = false;
    scene.environment = null;
    toast("Mode grafis aman aktif", 2.5);
  }

  // ---------- alur permainan ----------
  function show(id, on) { $(id).classList.toggle("on", on); }
  function startGame(mode) {
    audio.unlock(); audio.play("click");
    state.gameMode = mode;
    newWorld(mode);
    state.mode = "play"; state.paused = false;
    show("menu", false); show("pause", false); show("result", false);
    $("hud").classList.add("on");
    $("topMid").style.display = "";
    $("midLabel").textContent = mode === "sprint" ? "Sisa waktu" : "Longsor di belakangmu";
    $("avWrap").style.display = mode === "sprint" ? "none" : "";
    $("hint").style.opacity = "1";
    $("hint").textContent = TOUCH ? "Geser jempol kiri: belok, di udara putar dan salto · Tombol kanan: lompat" : "A/D belok · Spasi lompat · di udara: A/D putar, W/S salto, tahan Spasi pegang";
    lastMis = ""; renderMissions();
    toast(mode === "sprint" ? "90 detik. Kumpulkan skor setinggi mungkin!" : "Longsor turun! Terus meluncur.", 2.6);
  }
  function endGame() {
    state.mode = "result";
    $("hud").classList.remove("on");
    const w = world, st = w.stats;
    audio.play("over");
    $("resTitle").textContent = w.overWhy === "time" ? "Waktu habis!" : "Tersusul longsor!";
    $("resScore").textContent = fmtN(w.score);
    $("resDist").textContent = fmtN(w.player.s) + " m";
    $("resMult").textContent = "x" + st.maxMult;
    $("resSpeed").textContent = Math.round(st.topSpeed) + " km/j";
    $("resCrys").textContent = st.crystals;
    $("resGate").textContent = st.gates;
    $("resCrash").textContent = st.crashes;
    $("resTrick").textContent = st.bestTrick ? st.bestTrick + " (" + fmtN(st.bestTrickPts) + ")" : "-";
    $("resMis").innerHTML = w.missions.map((m) => '<div class="mrow' + (m.done ? " done" : "") + '"><span class="ck">' + (m.done ? "✓" : "○") + '</span><span class="mt">' + m.text + "</span></div>").join("");
    const key = bestKey(state.gameMode);
    const prev = parseInt(store.get(key), 10) || 0;
    const isNew = w.score > prev;
    if (isNew) store.set(key, w.score);
    if (state.gameMode === "endless" && w.player.s > (parseInt(store.get("lerengBestDist"), 10) || 0)) store.set("lerengBestDist", Math.round(w.player.s));
    $("resNew").style.display = isNew && w.score > 0 ? "block" : "none";
    const before = careerTotal;
    careerTotal += w.score;
    store.set("lerengTotal", careerTotal);
    const unlocked = SUITS.filter((s) => s.need > before && s.need <= careerTotal).map((s) => s.name);
    $("resBest").textContent = (unlocked.length ? "Jaket baru terbuka: " + unlocked.join(", ") + ". " : "") + "Rekor: " + fmtN(Math.max(prev, w.score)) + " · Total poin: " + fmtN(careerTotal);
    show("result", true);
  }
  function togglePause() {
    if (state.mode !== "play") return;
    state.paused = !state.paused;
    show("pause", state.paused);
  }
  function toMenu() {
    state.mode = "menu"; state.paused = false;
    show("pause", false); show("result", false); show("menu", true);
    $("hud").classList.remove("on");
    newWorld("demo");
    renderBest(); renderSuits();
  }
  function toggleSound() { audio.unlock(); audio.setMuted(!audio.muted); renderButtons(); }
  $("play").addEventListener("click", () => startGame("endless"));
  $("playSprint").addEventListener("click", () => startGame("sprint"));
  $("again").addEventListener("click", () => startGame(state.gameMode));
  $("resMenu").addEventListener("click", toMenu);
  $("resume").addEventListener("click", togglePause);
  $("restart").addEventListener("click", () => startGame(state.gameMode));
  $("toMenu").addEventListener("click", toMenu);
  $("btnPause").addEventListener("click", togglePause);
  $("btnSound").addEventListener("click", toggleSound);
  $("sound").addEventListener("click", toggleSound);
  $("music").addEventListener("click", () => { audio.unlock(); audio.setMusic(!audio.music); renderButtons(); });
  $("quality").addEventListener("click", cycleQuality);
  $("qualityP").addEventListener("click", cycleQuality);
  if (typeof document.addEventListener === "function") document.addEventListener("visibilitychange", () => { if (document.hidden && state.mode === "play" && !state.paused) togglePause(); });

  // ---------- peristiwa dunia -> efek ----------
  const pw = new THREE.Vector3();
  function handleEvents(ev) {
    const p = world.player;
    pw.set(p.x, p.y + 1.4, -p.s);
    for (const e of ev) {
      if (e.t === "trick") {
        showTrick(e.name, "+" + fmtN(e.pts) + (e.mult > 1 ? "  x" + e.mult : ""), e.sloppy);
        audio.play(e.sloppy ? "sloppy" : "trick", e.mult);
        audio.play("land", clamp(e.airT / 2, 0, 1));
        burstSnow(36, 1); view.shake = Math.max(view.shake, 0.25);
        if (e.sloppy) toast("Pendaratan goyang, poin separuh", 1.4);
      } else if (e.t === "land") {
        if (e.airT > 0.3) { audio.play("land", clamp(e.airT / 2, 0, 1)); burstSnow(18, 0.6); view.shake = Math.max(view.shake, 0.12); }
      } else if (e.t === "crash") {
        audio.play("crash");
        burstSnow(90, 1.6);
        view.shake = 0.9; view.tumble = 0; view.tumbleAx = Math.random() < 0.5 ? 1 : -1;
        $("flash").style.opacity = "1"; setTimeout(() => { $("flash").style.opacity = "0"; }, 180);
        showTrick(e.why === "landing" ? "Jatuh!" : e.why === "rock" ? "Tersandung batu!" : "Menabrak pohon!", "kombo hilang", true);
        if (navigator.vibrate) try { navigator.vibrate(120); } catch (er) { /* abaikan */ }
      } else if (e.t === "ollie") { audio.play("ollie"); burstSnow(8, 0.4); }
      else if (e.t === "launch") { audio.play("launch"); if (e.pop) floatText("Pop!", pw.x, pw.y, pw.z, "#8ef3ff"); }
      else if (e.t === "crystal") { audio.play("crystal", world.stats.crystals); floatText("+" + e.pts, e.o.x, C.terrainH(world.course, e.o.x, e.o.s) + e.o.hy, -e.o.s, "#8ef3ff"); for (let i = 0; i < 6; i++) glowBurst(e.o); }
      else if (e.t === "gate") { audio.play("gate"); floatText("Gerbang +" + e.pts, pw.x, pw.y, pw.z, "#ffd66b"); for (const g of activeGates) if (g.done) refreshGate(g); }
      else if (e.t === "near") { audio.play("near"); floatText("Nyaris! +" + e.pts, pw.x, pw.y, pw.z, "#ffffff"); }
      else if (e.t === "mission") { audio.play("mission"); toast("Misi selesai: " + e.text + "  +" + e.pts, 2.8); renderMissions(); }
      else if (e.t === "over") { /* ditangani di frame */ }
    }
  }
  function burstSnow(n, k) {
    const p = world.player;
    const x = p.x, y = p.y + 0.1, z = -p.s;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, sp = (1 + Math.random() * 4) * k;
      spray.emit(x + Math.cos(a) * 0.3, y, z + Math.sin(a) * 0.3, Math.cos(a) * sp + Math.sin(p.head) * p.v * 0.3, 1.5 + Math.random() * 3 * k, Math.sin(a) * sp - Math.cos(p.head) * p.v * 0.3, 0.35 + Math.random() * 0.5 * k, 0.5 + Math.random() * 0.6);
    }
  }
  function glowBurst(o) {
    const y = C.terrainH(world.course, o.x, o.s) + o.hy;
    spray.emit(o.x, y, -o.s, (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, 0.25, 0.5);
  }

  // ---------- kamera & pemain tiap bingkai ----------
  const lookAhead = new THREE.Vector3(), camTarget = new THREE.Vector3();
  function updateRiderView(dt, t) {
    const p = world.player;
    const gH = C.terrainH(world.course, p.x, p.s);
    // kemiringan medan di bawah papan
    const e = 0.8, dirX = Math.sin(p.head), dirS = Math.cos(p.head);
    const hF = C.terrainH(world.course, p.x + dirX * e, p.s + dirS * e), hB = C.terrainH(world.course, p.x - dirX * e, p.s - dirS * e);
    const hR = C.terrainH(world.course, p.x + dirS * e, p.s - dirX * e), hL = C.terrainH(world.course, p.x - dirS * e, p.s + dirX * e);
    const gg = C.groundAt(world, p.x, p.s);
    let slopeP = Math.atan2(hF - hB, 2 * e), slopeR = Math.atan2(hR - hL, 2 * e);
    if (gg.ramp) slopeP += Math.atan2(gg.ramp.hgt * 1.2, gg.ramp.len);
    if (p.air) { slopeP *= 0.3; slopeR *= 0.3; }
    view.slopeP = damp(view.slopeP, slopeP, 12, dt);
    view.slopeR = damp(view.slopeR, slopeR, 12, dt);
    view.head = damp(view.head, p.head, 14, dt);
    if (p.air) { view.spinV = view.spinBase + p.spin; view.flipV = p.flip; }
    else {
      // setelah mendarat: rapatkan ke kelipatan 180 derajat (boleh meluncur terbalik / switch)
      const tgt = Math.round(view.spinV / Math.PI) * Math.PI;
      view.spinV = damp(view.spinV, tgt, 18, dt);
      view.spinBase = (((Math.round(tgt / Math.PI) % 2) + 2) % 2) * Math.PI;
      if (Math.abs(view.spinV - tgt) < 0.01) view.spinV = view.spinBase;
      const ft = Math.round(view.flipV / (Math.PI * 2)) * Math.PI * 2;
      view.flipV = damp(view.flipV, ft, 18, dt);
      if (Math.abs(view.flipV - ft) < 0.01) view.flipV = 0;
    }
    rider.position.set(p.x, p.y, -p.s);
    yawG.rotation.y = Math.PI - view.head - view.spinV;
    alignG.rotation.set(-view.slopeP, 0, -view.slopeR);
    // salto memutar di sekitar pinggang
    flipG.position.set(0, 0.8, 0); leanG.position.set(0, -0.8, 0);
    flipG.rotation.x = view.flipV;
    if (p.crashT > 0) {
      view.tumble += dt * (p.crashT > 0.6 ? 9 : 3);
      flipG.rotation.x = view.tumble * 0.9; flipG.rotation.z = view.tumble * 0.6 * view.tumbleAx;
      rider.position.y = gH + 0.25 + Math.abs(Math.sin(view.tumble * 0.9)) * 0.6 * Math.min(1, p.crashT);
    } else { flipG.rotation.z = 0; }
    leanG.rotation.z = p.lean * 0.55;
    const tuckK = p.tuck ? 1 : 0;
    pose.crouch = damp(pose.crouch, p.air ? 0.45 + (p.grab ? 0.4 : 0) : clamp(0.22 + tuckK * 0.55 + p.land * 0.6 + Math.abs(p.lean) * 0.2, 0, 1), 10, dt);
    pose.grab = damp(pose.grab, p.air && p.grab ? 1 : 0, 14, dt);
    pose.arms = damp(pose.arms, p.air ? 0.9 : tuckK ? 0.05 : 0.45, 8, dt);
    pose.twist = damp(pose.twist, p.steer * (p.air ? 0.6 : 0.3), 8, dt);
    poseRider(t);
    blobShadow.position.set(p.x, gg.h + 0.05, -p.s);
    const hgt = Math.max(0, p.y - gg.h);
    blobShadow.material.opacity = 0.3 * Math.max(0, 1 - hgt / 8);
    blobShadow.rotation.z = -view.head;
    const sc = 1 + hgt * 0.08;
    blobShadow.scale.set(0.5 * sc, 1.2 * sc, 1);

    // semprotan dari tepi papan
    if (!p.air && p.crashT <= 0 && p.v > 4) {
      const rate = (p.v / 30) * (0.35 + p.carve * 1.6) * 60 * dt * (quality + 1) / 2;
      const nEm = Math.floor(rate + Math.random());
      const side = p.steer >= 0 ? -1 : 1;
      for (let i = 0; i < nEm; i++) {
        const bx = p.x - dirX * 0.6, bz = -(p.s - dirS * 0.6);
        const outX = dirS * side, outZ = dirX * side; // tegak lurus arah, ke luar belokan
        const k = 0.6 + p.carve * 2.2;
        spray.emit(bx + (Math.random() - 0.5) * 0.4, gg.h + 0.08, bz + (Math.random() - 0.5) * 0.4,
          outX * k * (1 + Math.random()) + dirX * p.v * 0.25, 0.8 + Math.random() * (1 + p.carve * 2.5), outZ * k * (1 + Math.random()) - dirS * p.v * 0.25,
          0.22 + Math.random() * 0.35 * (0.5 + p.carve), 0.35 + Math.random() * 0.45);
      }
    }
    // jejak
    view.rideT += dt;
    if (view.rideT > 0.05) {
      view.rideT = 0;
      trailPush(p.x - dirX * 0.2, gg.h, -(p.s - dirS * 0.2), dirX, -dirS, !p.air && p.crashT <= 0, 0.16 + p.carve * 0.1);
    }
    trailUpdate();

    // kamera
    const fwdX = Math.sin(view.head), fwdZ = -Math.cos(view.head);
    const spd = p.v;
    const dist = 4.4 + spd * 0.05, height = 2.0 + spd * 0.025;
    camTarget.set(p.x - fwdX * dist, Math.max(gg.h, p.y) + height - (p.air ? Math.min(2, (p.y - gg.h) * 0.35) : 0), -p.s - fwdZ * dist);
    const camGround = C.terrainH(world.course, camTarget.x, -camTarget.z) + 1.2;
    if (camTarget.y < camGround) camTarget.y = camGround;
    view.camPos.x = damp(view.camPos.x, camTarget.x, 11, dt);
    view.camPos.z = damp(view.camPos.z, camTarget.z, 11, dt);
    view.camPos.y = damp(view.camPos.y, camTarget.y, 5, dt);
    lookAhead.set(p.x + fwdX * 7, p.y + 0.7, -p.s + fwdZ * 7);
    view.camLook.lerp(lookAhead, 1 - Math.exp(-10 * dt));
    camera.position.copy(view.camPos);
    if (view.shake > 0) {
      const s = view.shake * view.shake * 0.35;
      camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s;
      view.shake = Math.max(0, view.shake - dt * 1.8);
    }
    camera.lookAt(view.camLook);
    const fovT = 60 + clamp(spd - 12, 0, 24) * 0.75 + (p.tuck ? 3 : 0);
    if (Math.abs(fovT - camera.fov) > 0.05) { camera.fov = damp(camera.fov, fovT, 3, dt); camera.updateProjectionMatrix(); updatePxScale(); }
  }
  function updateMenuCam(dt, t) {
    const p = world.player;
    const a = t * 0.08;
    const fwdX = Math.sin(view.head), fwdZ = -Math.cos(view.head);
    camTarget.set(p.x + Math.cos(a) * 7 - fwdX * 4, p.y + 2.6, -p.s + Math.sin(a) * 3 - fwdZ * 8);
    view.camPos.lerp(camTarget, 1 - Math.exp(-4 * dt));
    camera.position.copy(view.camPos);
    view.camLook.lerp(lookAhead.set(p.x + fwdX * 3, p.y + 0.9, -p.s + fwdZ * 3), 1 - Math.exp(-8 * dt));
    camera.lookAt(view.camLook);
  }

  // longsor: awan salju besar di belakang
  function updateAvalanche(dt) {
    const a = world.aval;
    if (!a.on || state.mode !== "play") return 0;
    const p = world.player;
    const gap = p.s - a.s;
    if (gap < 160) {
      const n = Math.floor((gap < 60 ? 10 : 4) * (quality + 1) * 60 * dt / 2 + Math.random());
      for (let i = 0; i < n; i++) {
        const s = a.s + Math.random() * 6;
        const u = (Math.random() - 0.5) * 90;
        const x = C.centerX(world.course, s) + u;
        const y = C.terrainH(world.course, x, s);
        cloud.emit(x, y + Math.random() * 3, -s, (Math.random() - 0.5) * 6, 4 + Math.random() * 9, -(a.v * 0.9 + Math.random() * 4), 7 + Math.random() * 10, 1.6 + Math.random() * 1.6);
      }
    }
    if (gap < 35) view.shake = Math.max(view.shake, (1 - gap / 35) * 0.45);
    return clamp(1 - gap / 70, 0, 1);
  }

  // ---------- frame ----------
  let last = 0, fpsAcc = 0, fpsN = 0, fpsLow = 0, dayAzim = -2.5;
  const evBuf = [];
  function frame(now) {
    let dt = last ? (now - last) / 1000 : 1 / 60;
    last = now;
    dt = clamp(dt, 0, 0.05);
    state.t += dt;
    const t = state.t;
    const playing = state.mode === "play" && !state.paused;
    const p = world.player;
    if (state.mode === "menu" || (state.mode === "result")) {
      evBuf.length = 0;
      if (state.mode === "menu") C.step(world, dt, C.autoPilot(world, 1), evBuf);
      if (world.over) newWorld("demo");
    } else if (playing) {
      evBuf.length = 0;
      C.step(world, dt, TEST && TEST.drive ? TEST.drive(world) : readInput(), evBuf);
      handleEvents(evBuf);
      if (world.over) endGame();
    }
    if (world.version !== objVersion) syncChunks(false);

    // waktu hari berdasarkan jarak
    applyDay(state.startPhase + world.player.s / 3400, dayAzim);
    snowU.uNight.value = nightK;
    if (Math.abs(dayPhase - envPhase) > 0.03 && !safeMode) { envPhase = dayPhase; buildEnv(); }
    sun.position.set(p.x + sunDir.x * 120, p.y + sunDir.y * 120, -p.s + sunDir.z * 120);
    sun.target.position.set(p.x, p.y, -p.s);
    sun.shadow.camera.updateMatrixWorld();
    mountains.position.set(p.x, p.y - 150, -p.s);
    sky.position.copy(camera.position);

    if (state.mode === "play" || state.mode === "result") updateRiderView(state.paused ? 0 : dt, t);
    else { updateRiderView(dt, t); updateMenuCam(dt, t); }
    glow.begin();
    updateCrystals(t);
    glow.end();
    if (!state.paused) { spray.update(dt, 7, 1.8); cloud.update(dt, -1.5, 0.5); updateFlakes(dt, t); }
    const danger = playing ? updateAvalanche(dt) : 0;

    // HUD
    if (state.mode === "play") {
      const w = world;
      $("score").textContent = fmtN(w.score);
      const me = $("mult"); me.textContent = "x" + w.mult; me.classList.toggle("hot", w.mult >= 5);
      $("comboBar").style.width = (w.comboT > 0 ? (w.comboT / 4.5) * 100 : 0).toFixed(1) + "%";
      $("speed").innerHTML = Math.round(p.v * 3.6 * 0.95) + " <small>km/j</small>";
      $("dist").innerHTML = fmtN(p.s) + " <small>m</small>";
      if (w.mode === "sprint") {
        const s = Math.ceil(w.left);
        $("midVal").textContent = Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
        $("midVal").classList.toggle("low", w.left < 10);
      } else {
        const gap = Math.max(0, p.s - w.aval.s);
        $("midVal").textContent = Math.round(gap) + " m";
        $("midVal").classList.toggle("low", gap < 30);
        $("avBar").style.width = clamp(gap / K.AV_GAPMAX * 100, 2, 100).toFixed(0) + "%";
      }
      $("danger").style.opacity = (danger * 0.9).toFixed(2);
      $("speedfx").style.opacity = clamp((p.v - 22) / 14, 0, 0.9).toFixed(2);
      if (p.air && p.airT > 0.35 && p.crashT <= 0) {
        const deg = Math.round(Math.abs(p.spin) * 180 / Math.PI / 10) * 10;
        const fl = Math.abs(p.flip) / (Math.PI * 2);
        const bits = [];
        if (deg >= 90) bits.push(deg + "°");
        if (fl > 0.25) bits.push("salto " + fl.toFixed(1));
        if (p.grab) bits.push("pegang");
        $("air").textContent = bits.join(" · ") || (p.airT > 0.8 ? "Terbang!" : "");
        airT = 0.2;
      }
      if (t > 7 && $("hint").style.opacity !== "0") $("hint").style.opacity = "0";
      if (Math.floor(state.t * 4) % 2 === 0) renderMissions();
    } else {
      $("danger").style.opacity = "0"; $("speedfx").style.opacity = "0";
    }
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) $("toast").classList.remove("on"); }
    if (trickT > 0) {
      trickT -= dt;
      const k = trickT > 1.4 ? (1.6 - trickT) / 0.2 : Math.min(1, trickT / 0.4);
      const el = $("trick");
      el.style.opacity = k.toFixed(2);
      el.style.transform = "translate(-50%, " + ((1 - k) * -12).toFixed(1) + "px) scale(" + (trickT > 1.4 ? 1.25 - (1.6 - trickT) * 1.25 : 1).toFixed(2) + ")";
    }
    if (airT > 0) { airT -= dt; $("air").style.opacity = "1"; } else $("air").style.opacity = "0";
    updateFloats(dt);

    audio.loops(p.v, p.carve, !p.air, danger, playing);
    audio.tick(clamp((world.mult - 1) / 6, 0, 1), playing);

    renderer.render(scene, camera);

    // kualitas otomatis: turun satu tingkat bila lambat
    if (qAuto && playing && !TEST) {
      fpsAcc += dt; fpsN++;
      if (fpsAcc > 3) {
        const avg = fpsAcc / fpsN;
        if (avg > 1 / 26 && quality > 0) { fpsLow++; if (fpsLow >= 1) { quality--; applyQuality(true); toast("Grafis diturunkan ke " + QNAMES[quality] + " supaya lancar", 2); renderButtons(); fpsLow = 0; } }
        fpsAcc = 0; fpsN = 0;
      }
    }
    if (!TEST) requestAnimationFrame(frame);
  }

  // ---------- mulai ----------
  makeChunkMeshes();
  newWorld("demo");
  applyQuality(false);
  applyDay(state.startPhase, dayAzim);
  if (!safeMode) buildEnv();
  renderBest(); renderSuits(); renderButtons();
  if (TEST) {
    TEST.hooks = {
      frame, get world() { return world; }, state, keys, joy, btn, input, readInput, audio, enterSafe, get safe() { return safeMode; },
      camera, get quality() { return quality; }, get qAuto() { return qAuto; }, startGame, endGame, toMenu, chunkMeshes, rampMeshes, trail, view, rider, treeM, crystalM, flagM, SUITS, setSuit, get suit() { return suitIdx; }
    };
  } else requestAnimationFrame(frame);
})();
