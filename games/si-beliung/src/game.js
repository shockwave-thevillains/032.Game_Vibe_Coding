/* Si Beliung: dunia three.js, model benda, puting beliung, masukan, suara, tampilan. */
(function () {
  "use strict";
  const C = window.BELIUNG;
  const THREE = window.THREE;
  const TEST = window.__BELIUNG_TEST__ || null;
  const $ = (id) => document.getElementById(id);
  const hyp = (a, b) => Math.sqrt(a * a + b * b);
  const qs = (typeof location !== "undefined" && location.search) || "";
  const EMBED = /[?&]embed=1\b/.test(qs);
  if (EMBED) document.body.classList.add("embed");
  const TOUCH = (navigator.maxTouchPoints || 0) > 0;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* abaikan */ } }
  };
  const fmt = (r) => (r < 10 ? r.toFixed(1) : r.toFixed(0)).replace(".", ",");

  // ---------- kualitas ----------
  const QNAMES = ["Hemat", "Sedang", "Tinggi"];
  let qAuto = store.get("beliungQuality") == null || store.get("beliungQuality") === "auto";
  let quality = qAuto ? (TOUCH ? 1 : 2) : Math.max(0, Math.min(2, parseInt(store.get("beliungQuality"), 10) || 0));
  const Q = () => ({
    dpr: [1, 1.5, 2][quality],
    shadows: quality >= 1,
    shadowSize: quality >= 2 ? 2048 : 1024,
    debris: [140, 300, 560][quality],
    tufts: [0, 2600, 6500][quality]
  });
  const texSize = quality >= 2 ? 2048 : 1024;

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
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = Q().shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  let safeMode = false;
  if (renderer.debug) renderer.debug.onShaderError = function () { if (!safeMode) setTimeout(enterSafe, 0); };

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(0xcfe6f5, 140, 620);
  scene.fog = fog;
  scene.background = new THREE.Color(0xcfe6f5);
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 2400);

  // ---------- GLSL bersama ----------
  const NOISE = `
    float h31(vec3 p){ p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h31(i), h31(i + vec3(1.0,0.0,0.0)), f.x), mix(h31(i + vec3(0.0,1.0,0.0)), h31(i + vec3(1.0,1.0,0.0)), f.x), f.y),
                 mix(mix(h31(i + vec3(0.0,0.0,1.0)), h31(i + vec3(1.0,0.0,1.0)), f.x), mix(h31(i + vec3(0.0,1.0,1.0)), h31(i + vec3(1.0,1.0,1.0)), f.x), f.y), f.z); }
    float fbm3(vec3 p){ return 0.55 * n3(p) + 0.3 * n3(p * 2.03 + 7.1) + 0.15 * n3(p * 4.1 + 3.3); }
  `;

  // ---------- langit ----------
  const skyU = {
    uTop: { value: new THREE.Color(0x3f86d8) }, uHor: { value: new THREE.Color(0xd8ecfa) }, uLow: { value: new THREE.Color(0x9cc4dc) },
    uSun: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, uSunCol: { value: new THREE.Color(0xfff1d0) }
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w * 0.9999; }`,
    fragmentShader: `uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunCol; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float y = d.y;
        vec3 c = y > 0.0 ? mix(uHor, uTop, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(uHor, uLow, clamp(-y * 4.0, 0.0, 1.0));
        float s = max(dot(d, normalize(uSun)), 0.0);
        c += uSunCol * (pow(s, 900.0) * 6.0 + pow(s, 14.0) * 0.35 + pow(s, 3.0) * 0.12);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  // ---------- cahaya ----------
  const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6a7a4a, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d8, 2.7);
  sun.castShadow = true;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.4;
  scene.add(sun); scene.add(sun.target);
  const sunDir = new THREE.Vector3();
  let shadowExt = 0;

  // lingkungan pantul (dari langit)
  let envTex = null;
  function buildEnv() {
    try {
      const pm = new THREE.PMREMGenerator(renderer);
      const s2 = new THREE.Scene();
      s2.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), skyMat));
      const rt = pm.fromScene(s2, 0.03);
      envTex = rt.texture;
      scene.environment = envTex;
      scene.environmentIntensity = 0.55;
      pm.dispose();
    } catch (e) { envTex = null; }
  }

  // ---------- dunia ----------
  const SEED = (TEST && TEST.seed) || (1 + Math.floor(Math.random() * 1e6));
  let world = C.createWorld(SEED);
  const coast = world.coast;

  // ---------- tanah: tekstur dilukis ----------
  function makeNoise(seed) {
    const r = C.mulberry(seed), N = 256, t = new Float32Array(N * N);
    for (let i = 0; i < t.length; i++) t[i] = r();
    return function (x, y) {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const x0 = xi & 255, y0 = yi & 255, x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255;
      const a = t[y0 * N + x0], b = t[y0 * N + x1], c = t[y1 * N + x0], d = t[y1 * N + x1];
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
  }
  const GROUND = 440;
  function paintGround(S) {
    const nA = makeNoise(SEED + 11), nB = makeNoise(SEED + 23), nC = makeNoise(SEED + 37);
    const data = new Uint8Array(S * S * 4);
    const yard = new Float32Array(S * S), ao = new Float32Array(S * S);
    const px = S / GROUND;
    function blob(buf, x, z, rad, amt) {
      const cx = (x + 220) * px, cy = (220 - z) * px, rr = rad * px;
      const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(S - 1, Math.ceil(cx + rr));
      const y0 = Math.max(0, Math.floor(cy - rr)), y1 = Math.min(S - 1, Math.ceil(cy + rr));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const d = hyp(x - cx, y - cy) / rr;
        if (d < 1) { const v = (1 - d * d) * amt; const i = y * S + x; if (v > buf[i]) buf[i] = v; }
      }
    }
    for (const y of world.yards) blob(yard, y[0], y[1], y[2] + 5, 1);
    for (const o of world.objects) if (o.s >= 1.1 && o.y > -0.2) blob(ao, o.x, o.z, (o.k.br || o.s * 0.5) * 1.5 + 0.6, 0.55);
    const mix = (a, b, t) => a + (b - a) * t;
    let p = 0;
    for (let row = 0; row < S; row++) {
      const z = 220 - (row + 0.5) / px;
      for (let col = 0; col < S; col++, p++) {
        const x = -220 + (col + 0.5) / px;
        const dd = C.coastDist(coast, x, z);
        const n1 = nA(x * 0.08, z * 0.08), n2 = nB(x * 0.025, z * 0.025), n3 = nC(x * 0.6, z * 0.6);
        let r, g, b;
        // rumput
        r = mix(96, 124, n1) + (n2 - 0.5) * 30; g = mix(160, 178, n1) + (n2 - 0.5) * 24; b = mix(66, 78, n1);
        r += (n3 - 0.5) * 18; g += (n3 - 0.5) * 18;
        if (C.inSawah(x, z)) {
          const lx = ((x % 11) + 11) % 11, lz = ((z % 8) + 8) % 8;
          if (lx < 0.9 || lz < 0.9) { r = 128; g = 150; b = 80; }
          else {
            const rowS = 0.5 + 0.5 * Math.sin(z * 5.2);
            r = mix(120, 150, n1) - rowS * 16; g = mix(178, 196, n1) - rowS * 14; b = mix(84, 96, n1) + (1 - rowS) * 10;
          }
        }
        const yv = yard[p];
        if (yv > 0) { const t = Math.min(1, yv * (0.8 + n3 * 0.6)); r = mix(r, 184 + n3 * 20, t); g = mix(g, 156 + n3 * 14, t); b = mix(b, 108 + n3 * 10, t); }
        const d0 = hyp(x, z);
        if (d0 < 19) {
          const tile = ((Math.floor(x / 1.6) + Math.floor(z / 1.6)) & 1) ? 8 : 0;
          const edge = (Math.abs((x / 1.6) % 1) < 0.06 || Math.abs((z / 1.6) % 1) < 0.06) ? -22 : 0;
          const t = Math.min(1, (19 - d0) / 1.5);
          r = mix(r, 206 + tile + edge + n3 * 10, t); g = mix(g, 192 + tile + edge + n3 * 10, t); b = mix(b, 170 + tile + edge + n3 * 8, t);
        }
        const rd = C.roadDist(x, z);
        if (rd < 4.6) {
          if (rd < 3.5) {
            const v = 86 + n3 * 18 + (n1 - 0.5) * 10;
            r = v; g = v + 2; b = v + 6;
            if (rd > 3.05) { r = g = b = 196; }
            // garis putus-putus di tengah jalan lurus
            if (d0 < C.RING_R - 4 && rd < 0.14) {
              const along = Math.abs(x) < 0.2 || Math.abs(Math.abs(x) - 50) < 0.2 ? z : x;
              if (((along % 6) + 6) % 6 < 3) { r = 232; g = 216; b = 120; }
            }
          } else { const t = (4.6 - rd) / 1.1; r = mix(r, 170, t); g = mix(g, 150, t); b = mix(b, 112, t); }
        }
        // pantai
        if (dd > -16) {
          const sandR = 232 + (n3 - 0.5) * 18, sandG = 214 + (n3 - 0.5) * 16, sandB = 168 + (n3 - 0.5) * 12;
          let t = Math.min(1, (dd + 16) / 4);
          r = mix(r, sandR, t); g = mix(g, sandG, t); b = mix(b, sandB, t);
          if (dd > -2) { const w = Math.min(1, (dd + 2) / 2); r = mix(r, 200, w); g = mix(g, 184, w); b = mix(b, 142, w); }
          if (dd > 2) { const w = Math.min(1, (dd - 2) / 20); r = mix(r, 120, w); g = mix(g, 150, w); b = mix(b, 140, w); }
        }
        const a = ao[p];
        if (a > 0) { const k = 1 - a * 0.45; r *= k; g *= k; b *= k; }
        data[p * 4] = Math.max(0, Math.min(255, r));
        data[p * 4 + 1] = Math.max(0, Math.min(255, g));
        data[p * 4 + 2] = Math.max(0, Math.min(255, b));
        data[p * 4 + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 1);
    tex.needsUpdate = true;
    return tex;
  }
  const groundTex = paintGround(texSize);
  const seg = quality >= 1 ? 200 : 110;
  const groundGeo = new THREE.PlaneGeometry(GROUND, GROUND, seg, seg);
  groundGeo.rotateX(-Math.PI / 2);
  {
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, C.groundHeight(world, pos.getX(i), pos.getZ(i)));
    groundGeo.computeVertexNormals();
  }
  function groundMaterial(detail) {
    const m = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.95, metalness: 0 });
    if (detail) {
      m.onBeforeCompile = (sh) => {
        sh.vertexShader = "varying vec2 vBW;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n vBW = (modelMatrix * vec4(transformed, 1.0)).xz;");
        sh.fragmentShader = "varying vec2 vBW;\n" + NOISE + sh.fragmentShader.replace("#include <map_fragment>",
          "#include <map_fragment>\n { float dn = n3(vec3(vBW * 1.9, 0.0)) * 0.6 + n3(vec3(vBW * 5.3, 2.0)) * 0.4; diffuseColor.rgb *= 0.9 + 0.2 * dn; }");
      };
      m.customProgramCacheKey = () => "groundDetail";
    }
    return m;
  }
  const ground = new THREE.Mesh(groundGeo, groundMaterial(true));
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- laut ----------
  const waterU = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
    uTime: { value: 0 }, uR: { value: coast.R }, uA: { value: new THREE.Vector3(coast.a[0], coast.a[1], coast.a[2]) },
    uP: { value: new THREE.Vector3(coast.p[0], coast.p[1], coast.p[2]) },
    uSun: { value: new THREE.Vector3(0.4, 0.7, 0.3) }, uSky: { value: new THREE.Color(0xbfe0f6) },
    uShallow: { value: new THREE.Color(0x4fd1c5) }, uDeep: { value: new THREE.Color(0x1f6fa8) }
  }]);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterU, transparent: true, depthWrite: false, fog: true,
    vertexShader: `uniform float uTime; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec3 p = position; vec4 wp = modelMatrix * vec4(p, 1.0);
        wp.y += sin(wp.x * 0.07 + uTime * 0.9) * 0.05 + sin(wp.z * 0.09 - uTime * 0.7) * 0.05;
        vW = wp.xyz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime; uniform float uR; uniform vec3 uA; uniform vec3 uP; uniform vec3 uSun; uniform vec3 uSky; uniform vec3 uShallow; uniform vec3 uDeep; varying vec3 vW;
      #include <fog_pars_fragment>
      ${NOISE}
      void main(){
        float th = atan(vW.z, vW.x);
        float cr = uR + uA.x * sin(3.0 * th + uP.x) + uA.y * sin(5.0 * th + uP.y) + uA.z * sin(8.0 * th + uP.z);
        float dd = length(vW.xz) - cr;
        vec2 q = vW.xz * 0.35;
        float e = 0.6;
        float hx = n3(vec3(q + vec2(e, 0.0), uTime * 0.5)) - n3(vec3(q - vec2(e, 0.0), uTime * 0.5));
        float hz = n3(vec3(q + vec2(0.0, e), uTime * 0.5)) - n3(vec3(q - vec2(0.0, e), uTime * 0.5));
        vec3 n = normalize(vec3(-hx * 0.9, 1.0, -hz * 0.9));
        vec3 v = normalize(cameraPosition - vW);
        float fr = pow(1.0 - max(dot(n, v), 0.0), 4.0);
        vec3 col = mix(uShallow, uDeep, smoothstep(0.0, 34.0, dd));
        col = mix(col, uSky, 0.15 + fr * 0.6);
        vec3 h = normalize(normalize(uSun) + v);
        col += vec3(1.0, 0.95, 0.82) * pow(max(dot(n, h), 0.0), 220.0) * 2.2;
        float foamN = n3(vec3(vW.xz * 0.5, uTime * 0.8));
        float foam = smoothstep(2.4, 0.2, abs(dd - 1.3 - sin(uTime * 1.3 + th * 9.0) * 0.5)) * smoothstep(0.35, 0.7, foamN);
        col = mix(col, vec3(0.97, 0.99, 1.0), foam * 0.85);
        float a = mix(0.42, 0.93, smoothstep(0.0, 16.0, dd));
        a = max(a, foam * 0.9);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400, 1, 1).rotateX(-Math.PI / 2), waterMat);
  water.position.y = C.WATER_Y;
  water.renderOrder = 2;
  scene.add(water);

  // pulau jauh di cakrawala
  {
    const m = new THREE.MeshStandardMaterial({ color: 0x5c8f6a, roughness: 1, flatShading: true });
    const r = C.mulberry(SEED + 5);
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * 6.283 + r() * 0.6, d = 480 + r() * 220;
      const g = new THREE.Mesh(new THREE.ConeGeometry(30 + r() * 40, 14 + r() * 30, 7), m);
      g.position.set(Math.cos(a) * d, -2, Math.sin(a) * d);
      g.scale.z = 0.6 + r() * 0.6;
      scene.add(g);
    }
  }

  // ---------- pembuat model ----------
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
  Parts.prototype.sph = function (r, c, x, y, z, sx, sy, sz, det) { return this.add(new THREE.IcosahedronGeometry(r, det == null ? (r >= 0.45 ? 1 : 0) : det), c, x, y, z, 0, 0, 0, sx, sy, sz); };
  Parts.prototype.cone = function (r, h, sg, c, x, y, z, rx, ry, rz) { return this.add(new THREE.ConeGeometry(r, h, sg), c, x, y, z, rx, ry, rz); };
  Parts.prototype.torus = function (R, t, c, x, y, z, rx, ry, rz) { return this.add(new THREE.TorusGeometry(R, t, 4, 14), c, x, y, z, rx, ry, rz); };
  // atap pelana: punggung sepanjang x
  Parts.prototype.prism = function (w, h, d, c, x, y, z, ry) {
    const hw = w / 2, hd = d / 2;
    const P = [[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd], [-hw, h, 0], [hw, h, 0]];
    const T = [[0, 1, 5], [0, 5, 4], [3, 4, 5], [3, 5, 2], [0, 4, 3], [1, 2, 5], [0, 3, 2], [0, 2, 1]];
    const arr = [];
    for (const t of T) for (const i of t) arr.push(P[i][0], P[i][1], P[i][2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
    g.computeVertexNormals();
    return this.add(g, c, x, y, z, 0, ry || 0, 0);
  };
  Parts.prototype.merge = function () {
    let n = 0;
    for (const g of this.list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    let o = 0;
    for (const g of this.list) {
      pos.set(g.attributes.position.array, o * 3);
      if (!g.attributes.normal) g.computeVertexNormals();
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
  function lr(seed) { return C.mulberry(seed); }

  const W = "#ffffff", GLASS = "#203448", TIRE = "#1b1b1d", HUB = "#a9adb4";
  function wheels(p, pts, r, w) {
    for (const [x, z] of pts) {
      p.cyl(r, r, w, 12, TIRE, x, r, z, Math.PI / 2);
      p.cyl(r * 0.55, r * 0.55, w + 0.02, 10, HUB, x, r, z, Math.PI / 2);
    }
  }
  const MODELS = {
    daun(p) { const r = lr(3); const cs = ["#b5651d", "#d4a03a", "#8a5a2b", "#c98a3a", "#a0702a"]; for (let i = 0; i < 6; i++) p.sph(0.07 + r() * 0.05, cs[i % 5], (r() - 0.5) * 0.26, 0.03 + r() * 0.04, (r() - 0.5) * 0.26, 1.5, 0.35, 1.1, 0); },
    ember(p) { p.cyl(0.2, 0.15, 0.32, 10, W, 0, 0.16, 0); p.cyl(0.17, 0.17, 0.02, 10, "#20303a", 0, 0.31, 0); p.torus(0.19, 0.012, "#cccccc", 0, 0.34, 0, 0, 0, 0); },
    ayam(p) {
      p.sph(0.17, "#f4efe6", 0, 0.27, 0, 1.25, 1, 0.95); p.sph(0.09, "#f4efe6", 0.15, 0.42, 0);
      p.box(0.08, 0.06, 0.025, "#d9302b", 0.15, 0.52, 0); p.box(0.03, 0.06, 0.025, "#d9302b", 0.21, 0.36, 0);
      p.cone(0.03, 0.08, 4, "#f2a71b", 0.25, 0.42, 0, 0, 0, -Math.PI / 2);
      p.box(0.09, 0.16, 0.13, "#4a3322", -0.19, 0.37, 0, 0, 0, 0.5);
      p.cyl(0.015, 0.015, 0.15, 4, "#e8a530", 0.02, 0.07, 0.05); p.cyl(0.015, 0.015, 0.15, 4, "#e8a530", 0.02, 0.07, -0.05);
      p.sph(0.025, "#111111", 0.2, 0.45, 0.06, 1, 1, 1, 0); p.sph(0.025, "#111111", 0.2, 0.45, -0.06, 1, 1, 1, 0);
    },
    bebek(p) {
      p.sph(0.19, "#fafafa", 0, 0.2, 0, 1.35, 0.78, 0.9); p.cyl(0.05, 0.06, 0.16, 6, "#fafafa", 0.16, 0.33, 0);
      p.sph(0.085, "#fafafa", 0.18, 0.43, 0); p.box(0.11, 0.03, 0.07, "#f2a71b", 0.28, 0.41, 0);
      p.box(0.1, 0.06, 0.12, "#eeeeee", -0.24, 0.28, 0, 0, 0, 0.4);
      p.sph(0.02, "#111111", 0.23, 0.46, 0.055, 1, 1, 1, 0); p.sph(0.02, "#111111", 0.23, 0.46, -0.055, 1, 1, 1, 0);
    },
    pot(p) {
      p.cyl(0.2, 0.14, 0.3, 8, "#c8653a", 0, 0.15, 0); p.cyl(0.23, 0.23, 0.05, 8, "#b5582f", 0, 0.3, 0);
      p.sph(0.22, "#3f8f3a", 0, 0.46, 0, 1, 0.8, 1);
      const r = lr(7); const fc = ["#ff7eb6", "#ffd23f", "#ff5a4a", "#ffffff"];
      for (let i = 0; i < 5; i++) { const a = r() * 6.28; p.sph(0.045, fc[i % 4], Math.cos(a) * 0.17, 0.5 + r() * 0.1, Math.sin(a) * 0.17, 1, 1, 1, 0); }
    },
    kursi(p) {
      p.box(0.42, 0.04, 0.42, W, 0, 0.42, 0); p.box(0.04, 0.42, 0.42, W, -0.2, 0.64, 0);
      for (const [x, z] of [[0.18, 0.18], [0.18, -0.18], [-0.18, 0.18], [-0.18, -0.18]]) p.box(0.04, 0.42, 0.04, W, x, 0.21, z);
    },
    orangan(p) {
      p.cyl(0.03, 0.03, 1.6, 5, "#8a5a2b", 0, 0.8, 0); p.box(0.04, 0.04, 1.0, "#8a5a2b", 0, 1.2, 0);
      p.box(0.18, 0.45, 0.46, "#d94c3a", 0, 1.08, 0); p.sph(0.13, "#e8d8a8", 0, 1.48, 0);
      p.cone(0.32, 0.18, 12, "#e0c070", 0, 1.66, 0); p.box(0.03, 0.08, 0.14, "#d94c3a", 0, 1.2, 0.5); p.box(0.03, 0.08, 0.14, "#d94c3a", 0, 1.2, -0.5);
    },
    kambing(p) {
      const c = "#f2ede2";
      p.sph(0.3, c, 0, 0.58, 0, 1.4, 0.88, 0.85);
      for (const [x, z] of [[0.24, 0.12], [0.24, -0.12], [-0.24, 0.12], [-0.24, -0.12]]) p.box(0.07, 0.42, 0.07, "#d8d0c0", x, 0.21, z);
      p.sph(0.14, c, 0.44, 0.82, 0, 1.35, 1, 0.85);
      p.cone(0.03, 0.18, 4, "#6a5a4a", 0.38, 0.99, 0.06, 0, 0, 0.7); p.cone(0.03, 0.18, 4, "#6a5a4a", 0.38, 0.99, -0.06, 0, 0, 0.7);
      p.box(0.06, 0.03, 0.12, c, 0.4, 0.86, 0.14); p.box(0.06, 0.03, 0.12, c, 0.4, 0.86, -0.14);
      p.cone(0.03, 0.1, 4, "#c8c0b0", 0.58, 0.68, 0, Math.PI); p.box(0.06, 0.1, 0.04, c, -0.42, 0.7, 0, 0, 0, -0.6);
      p.sph(0.02, "#111111", 0.55, 0.86, 0.06, 1, 1, 1, 0); p.sph(0.02, "#111111", 0.55, 0.86, -0.06, 1, 1, 1, 0);
    },
    sepeda(p) {
      p.torus(0.32, 0.03, TIRE, 0.5, 0.34, 0); p.torus(0.32, 0.03, TIRE, -0.5, 0.34, 0);
      p.box(0.62, 0.05, 0.05, W, 0.02, 0.72, 0, 0, 0, 0.08); p.box(0.75, 0.05, 0.05, W, 0.05, 0.52, 0, 0, 0, 0.75);
      p.box(0.5, 0.05, 0.05, W, -0.28, 0.45, 0, 0, 0, -0.4); p.box(0.05, 0.5, 0.05, W, -0.22, 0.6, 0, 0, 0, -0.2);
      p.box(0.05, 0.55, 0.05, W, 0.44, 0.6, 0, 0, 0, 0.25); p.box(0.22, 0.05, 0.11, "#222222", -0.26, 0.9, 0);
      p.box(0.05, 0.05, 0.52, "#888888", 0.4, 0.94, 0); p.box(0.22, 0.16, 0.3, "#c8a068", 0.58, 0.84, 0);
    },
    motor(p) {
      wheels(p, [[0.62, 0], [-0.62, 0]], 0.3, 0.12);
      p.box(1.0, 0.32, 0.3, W, -0.05, 0.62, 0); p.box(0.28, 0.55, 0.34, W, 0.48, 0.78, 0, 0, 0, -0.3);
      p.box(0.62, 0.1, 0.3, "#1a1a1a", -0.18, 0.86, 0); p.box(0.05, 0.05, 0.66, "#333333", 0.55, 1.08, 0);
      p.sph(0.07, "#fff3b0", 0.66, 0.96, 0); p.cyl(0.04, 0.05, 0.5, 6, "#9a9a9a", -0.42, 0.38, 0.18, 0, 0, Math.PI / 2 - 0.2);
      p.box(0.35, 0.05, 0.32, "#2a2a2a", -0.6, 0.66, 0);
    },
    gerobak(p) {
      p.box(1.25, 0.78, 0.72, W, 0, 0.82, 0); p.box(1.0, 0.44, 0.6, "#cdeaf4", 0.05, 1.43, 0);
      p.box(1.45, 0.06, 0.92, "#d94c3a", 0, 1.86, 0);
      for (const [x, z] of [[0.62, 0.4], [0.62, -0.4], [-0.62, 0.4], [-0.62, -0.4]]) p.cyl(0.025, 0.025, 0.7, 4, "#8a8a8a", x, 1.52, z);
      p.cyl(0.26, 0.26, 0.08, 12, TIRE, -0.3, 0.26, 0.42, Math.PI / 2); p.cyl(0.26, 0.26, 0.08, 12, TIRE, -0.3, 0.26, -0.42, Math.PI / 2);
      p.box(0.5, 0.04, 0.04, "#7a5a3a", 0.85, 0.9, 0.3); p.box(0.5, 0.04, 0.04, "#7a5a3a", 0.85, 0.9, -0.3);
      p.cyl(0.18, 0.18, 0.28, 12, "#c8ccd2", -0.3, 1.33, 0); p.box(0.04, 0.45, 0.04, "#7a5a3a", 0.55, 0.22, 0);
    },
    sapi(p) {
      const c = "#f6f2ea";
      p.sph(0.62, c, 0, 1.0, 0, 1.5, 0.82, 0.8);
      const r = lr(11);
      for (let i = 0; i < 5; i++) { const a = r() * 6.28; p.sph(0.22, "#2a2624", (r() - 0.5) * 1.3, 1.0 + Math.sin(a) * 0.3, Math.cos(a) * 0.46, 1.2, 1, 0.35); }
      for (const [x, z] of [[0.55, 0.26], [0.55, -0.26], [-0.55, 0.26], [-0.55, -0.26]]) p.box(0.17, 0.72, 0.17, "#e4ded2", x, 0.36, z);
      p.box(0.48, 0.4, 0.36, c, 1.0, 1.2, 0); p.box(0.18, 0.2, 0.32, "#e8a8a0", 1.28, 1.08, 0);
      p.cone(0.045, 0.24, 5, "#d8ccb0", 0.98, 1.48, 0.17, -0.5); p.cone(0.045, 0.24, 5, "#d8ccb0", 0.98, 1.48, -0.17, 0.5);
      p.box(0.08, 0.12, 0.2, c, 0.92, 1.34, 0.28); p.box(0.08, 0.12, 0.2, c, 0.92, 1.34, -0.28);
      p.cyl(0.03, 0.03, 0.7, 4, c, -0.95, 0.9, 0, 0, 0, 0.3);
      p.sph(0.035, "#111111", 1.22, 1.3, 0.13, 1, 1, 1, 0); p.sph(0.035, "#111111", 1.22, 1.3, -0.13, 1, 1, 1, 0);
    },
    pisang(p) {
      p.cyl(0.16, 0.22, 2.3, 7, "#6f8a3c", 0, 1.15, 0);
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * 6.283;
        p.box(1.5, 0.025, 0.42, i % 3 === 2 ? "#8aae3a" : "#4caf3a", Math.cos(a) * 0.7, 2.45, Math.sin(a) * 0.7, -a, 0, -0.45 - (i % 2) * 0.25);
      }
      p.box(1.0, 0.02, 0.3, "#9a7a3a", 0.4, 1.9, 0.3, -0.8, 0, -1.0);
      p.sph(0.18, "#a8c43a", 0.2, 1.9, -0.1, 1, 1.4, 1);
    },
    mobil(p) {
      p.box(4.0, 0.62, 1.8, W, 0, 0.58, 0);
      p.box(2.1, 0.5, 1.62, GLASS, -0.25, 1.13, 0); p.box(2.0, 0.08, 1.58, W, -0.25, 1.42, 0);
      p.box(0.5, 0.18, 1.7, W, 0.95, 0.95, 0, 0, 0, -0.35);
      p.box(0.15, 0.3, 1.82, "#2a2a2a", 2.02, 0.42, 0); p.box(0.15, 0.3, 1.82, "#2a2a2a", -2.02, 0.42, 0);
      p.box(0.06, 0.16, 0.36, "#fff6cc", 2.0, 0.72, 0.6); p.box(0.06, 0.16, 0.36, "#fff6cc", 2.0, 0.72, -0.6);
      p.box(0.06, 0.14, 0.32, "#d82a2a", -2.0, 0.74, 0.62); p.box(0.06, 0.14, 0.32, "#d82a2a", -2.0, 0.74, -0.62);
      wheels(p, [[1.3, 0.82], [1.3, -0.82], [-1.3, 0.82], [-1.3, -0.82]], 0.36, 0.26);
    },
    kelapa(p) {
      let x = 0, y = 0;
      const segs = 8, len = 1.0;
      for (let i = 0; i < segs; i++) {
        const t = i / segs, tilt = 0.05 + t * 0.2;
        const dx = Math.sin(tilt) * len, dy = Math.cos(tilt) * len;
        p.cyl(0.2 - t * 0.06, 0.22 - t * 0.06, len * 1.04, 5, i % 2 ? "#8a6a48" : "#7a5c3e", x + dx / 2, y + dy / 2, 0, 0, 0, -tilt);
        x += dx; y += dy;
      }
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * 6.283 + 0.3;
        const ca = Math.cos(a), sa = Math.sin(a), g = i % 2 ? "#3f9a3a" : "#4fae40";
        p.box(2.0, 0.04, 0.7, g, x + ca * 1.0, y + 0.2, sa * 1.0, -a, 0, 0.2);
        p.box(2.8, 0.04, 0.62, g, x + ca * 3.0, y - 0.15, sa * 3.0, -a, 0, -0.65);
      }
      for (let i = 0; i < 4; i++) { const a = i * 1.57; p.sph(0.17, "#6a4a1a", x + Math.cos(a) * 0.22, y - 0.2, Math.sin(a) * 0.22); }
    },
    pondok(p) {
      for (const [x, z] of [[1.4, 1.2], [1.4, -1.2], [-1.4, 1.2], [-1.4, -1.2]]) p.cyl(0.08, 0.08, 1.0, 5, "#c8a060", x, 0.5, z);
      p.box(3.4, 0.15, 3.0, "#b98a4a", 0, 1.05, 0);
      p.box(0.08, 1.2, 3.0, "#d8b878", -1.66, 1.7, 0); p.box(3.4, 1.2, 0.08, "#d8b878", 0, 1.7, -1.46);
      for (const [x, z] of [[1.55, 1.35], [1.55, -1.35], [-1.55, 1.35], [-1.55, -1.35]]) p.cyl(0.06, 0.06, 1.6, 5, "#c8a060", x, 1.9, z);
      p.prism(4.3, 1.5, 3.9, "#c9a24a", 0, 2.65, 0);
      p.box(0.5, 0.05, 0.5, "#a07840", 2.0, 0.55, 0, 0, 0, 0.7);
    },
    angkot(p) {
      p.box(4.8, 1.55, 1.9, W, 0, 1.2, 0);
      p.box(3.5, 0.55, 1.93, GLASS, -0.35, 1.58, 0); p.box(0.06, 0.6, 1.72, GLASS, 2.4, 1.52, 0);
      p.box(4.82, 0.14, 1.94, "#f4f4f4", 0, 1.02, 0);
      p.box(1.6, 0.12, 1.5, "#333333", -0.6, 2.04, 0);
      p.box(0.16, 0.3, 1.92, "#2a2a2a", 2.42, 0.5, 0); p.box(0.16, 0.3, 1.92, "#2a2a2a", -2.42, 0.5, 0);
      p.box(0.06, 0.18, 0.36, "#fff6cc", 2.42, 0.82, 0.62); p.box(0.06, 0.18, 0.36, "#fff6cc", 2.42, 0.82, -0.62);
      wheels(p, [[1.6, 0.86], [1.6, -0.86], [-1.6, 0.86], [-1.6, -0.86]], 0.4, 0.26);
    },
    warung(p) {
      p.box(3.6, 1.0, 1.2, W, 0.2, 0.5, 0); p.box(3.7, 0.08, 1.35, "#8a5a3a", 0.2, 1.04, 0);
      p.box(0.15, 2.7, 3.8, "#d9b48a", -1.3, 1.35, 0);
      for (const [x, z] of [[1.8, 1.7], [1.8, -1.7], [-1.2, 1.7], [-1.2, -1.7]]) p.cyl(0.06, 0.06, 2.8, 5, "#8a6a4a", x, 1.4, z);
      p.box(3.6, 0.08, 4.0, "#ff8a3a", 0.3, 2.95, 0, 0, 0, -0.18);
      const r = lr(13); const cs = ["#ffd23f", "#ff5a4a", "#4ac07a", "#4aa0e8", "#ffffff"];
      for (let i = 0; i < 6; i++) p.cyl(0.13, 0.13, 0.32, 8, "#d8eef4", 0.2 + (i % 3) * 0.35 - 0.3, 1.24, (i < 3 ? -1 : 1) * (0.2 + r() * 0.3));
      for (let i = 0; i < 7; i++) p.box(0.14, 0.32, 0.05, cs[i % 5], 1.6, 2.4, -1.4 + i * 0.45);
      p.box(0.4, 0.45, 2.6, "#a8743a", 1.6, 0.22, 0);
    },
    perahu(p) {
      p.box(4.8, 0.95, 1.6, W, -0.2, 0.55, 0);
      p.cone(1.13, 2.0, 4, W, 3.2, 0.62, 0, 0, Math.PI / 4, -Math.PI / 2);
      p.box(4.82, 0.14, 1.62, "#d9302b", -0.2, 0.86, 0); p.box(4.82, 0.14, 1.62, "#2a6fd9", -0.2, 0.5, 0);
      p.box(0.2, 0.9, 1.4, "#f2c43a", -2.66, 0.75, 0);
      p.box(3.6, 0.08, 1.3, "#8a6a48", -0.2, 1.0, 0);
      p.cyl(0.07, 0.07, 6.4, 6, "#8a6a3a", 0, 0.3, 2.2, 0, 0, Math.PI / 2); p.cyl(0.07, 0.07, 6.4, 6, "#8a6a3a", 0, 0.3, -2.2, 0, 0, Math.PI / 2);
      p.cyl(0.05, 0.05, 4.6, 5, "#7a5a2a", 1.2, 0.85, 0, Math.PI / 2); p.cyl(0.05, 0.05, 4.6, 5, "#7a5a2a", -1.3, 0.85, 0, Math.PI / 2);
      p.cyl(0.06, 0.06, 3.0, 5, "#8a6a3a", 0.4, 2.2, 0);
      p.prism(0.04, 2.3, 1.9, "#ffe28a", 0.4, 0.9, 0.1, 0);
    },
    truk(p) {
      p.box(1.8, 2.0, 2.2, W, 2.6, 1.5, 0); p.box(0.06, 0.8, 2.0, GLASS, 3.52, 1.95, 0);
      p.box(0.06, 0.18, 0.4, "#fff6cc", 3.52, 0.92, 0.75); p.box(0.06, 0.18, 0.4, "#fff6cc", 3.52, 0.92, -0.75);
      p.box(7.0, 0.35, 1.6, "#2a2a2a", 0.1, 0.7, 0);
      p.box(4.8, 2.2, 2.3, "#d8b27a", -0.9, 2.0, 0); p.box(4.9, 0.1, 2.4, "#a07a4a", -0.9, 3.1, 0);
      for (let i = 0; i < 5; i++) p.box(0.06, 2.2, 2.32, "#b89060", -3.2 + i * 1.15, 2.0, 0);
      wheels(p, [[2.6, 1.0], [2.6, -1.0], [-0.6, 1.0], [-0.6, -1.0], [-1.9, 1.0], [-1.9, -1.0]], 0.52, 0.34);
    },
    lumbung(p) {
      for (const [x, z] of [[1.2, 1.2], [1.2, -1.2], [-1.2, 1.2], [-1.2, -1.2]]) { p.cyl(0.13, 0.15, 1.7, 6, "#6a4a2a", x, 0.85, z); p.cyl(0.32, 0.32, 0.06, 10, "#4a3a2a", x, 1.62, z); }
      p.box(3.0, 0.16, 3.0, "#8a5a2a", 0, 1.72, 0);
      p.box(2.7, 1.5, 2.7, "#a8743a", 0, 2.5, 0);
      p.cone(2.95, 3.5, 4, "#c9a24a", 0, 4.9, 0, 0, Math.PI / 4); p.cone(0.5, 0.6, 4, "#8a6a2a", 0, 6.8, 0, 0, Math.PI / 4);
      p.box(0.6, 0.8, 0.06, "#6a4a2a", 1.36, 2.5, 0, Math.PI / 2);
    },
    rumah(p) {
      p.box(7.4, 0.35, 6.4, "#9a948a", 0, 0.17, 0);
      p.box(7.0, 3.0, 6.0, W, 0, 1.85, 0);
      p.prism(8.1, 2.5, 7.1, "#c0502e", 0, 3.35, 0);
      p.box(0.08, 2.0, 1.1, "#6a3a1a", 3.52, 1.35, 0);
      for (const z of [-1.9, 1.9]) { p.box(0.08, 1.0, 1.0, "#2e4a66", 3.52, 2.0, z); p.box(0.1, 1.12, 0.1, "#f4f0e6", 3.55, 2.0, z); }
      for (const x of [-2.2, 0, 2.2]) { p.box(1.0, 1.0, 0.08, "#2e4a66", x, 2.0, 3.02); p.box(1.0, 1.0, 0.08, "#2e4a66", x, 2.0, -3.02); }
      p.box(1.6, 0.08, 4.4, "#b0442a", 4.3, 2.75, 0, 0, 0, -0.18);
      p.cyl(0.08, 0.08, 2.5, 5, "#f0ece2", 4.9, 1.45, 1.9); p.cyl(0.08, 0.08, 2.5, 5, "#f0ece2", 4.9, 1.45, -1.9);
      p.box(1.6, 0.2, 4.4, "#b8b2a8", 4.3, 0.2, 0);
    },
    menara(p) {
      for (const [x, z] of [[1.8, 1.8], [1.8, -1.8], [-1.8, 1.8], [-1.8, -1.8]]) p.cyl(0.14, 0.2, 8.2, 6, "#8a8f96", x * 0.92, 4.1, z * 0.92);
      for (const y of [2.5, 5.5]) { p.box(3.5, 0.12, 0.12, "#7a7f86", 0, y, 1.66); p.box(3.5, 0.12, 0.12, "#7a7f86", 0, y, -1.66); p.box(0.12, 0.12, 3.5, "#7a7f86", 1.66, y, 0); p.box(0.12, 0.12, 3.5, "#7a7f86", -1.66, y, 0); }
      p.cyl(2.5, 2.5, 0.2, 16, "#6a6f76", 0, 8.1, 0);
      p.cyl(2.4, 2.4, 2.7, 16, "#7ab0e0", 0, 9.55, 0);
      p.cyl(2.45, 2.45, 0.2, 16, "#ffffff", 0, 9.3, 0);
      p.cone(2.6, 1.1, 16, "#d94c3a", 0, 11.45, 0);
      p.box(0.08, 8.0, 0.5, "#555a60", 1.95, 4.2, 0);
    },
    beringin(p) {
      p.cyl(0.9, 1.35, 5.2, 9, "#6a5040", 0, 2.6, 0);
      const r = lr(17);
      for (let i = 0; i < 12; i++) { const a = r() * 6.28, d = 1.6 + r() * 2.6; p.cyl(0.07, 0.09, 4.6, 4, "#7a6050", Math.cos(a) * d, 2.5, Math.sin(a) * d); }
      for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4; p.cyl(0.35, 0.5, 3.2, 6, "#6a5040", Math.cos(a) * 1.4, 5.6, Math.sin(a) * 1.4, Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6); }
      const gs = ["#2f6f2e", "#3a7f34", "#2a6228", "#44893a"];
      for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = i === 0 ? 0 : 2 + r() * 2.6; p.sph(2.6 + r() * 1.3, gs[i % 4], Math.cos(a) * d, 7.4 + r() * 2, Math.sin(a) * d, 1.15, 0.78, 1.15); }
    },
    joglo(p) {
      p.box(13, 0.6, 13, "#b8a890", 0, 0.3, 0);
      p.box(9.6, 3.0, 9.6, "#efe2c4", 0, 2.1, 0);
      for (const [x, z] of [[5.6, 5.6], [5.6, -5.6], [-5.6, 5.6], [-5.6, -5.6], [5.6, 0], [-5.6, 0], [0, 5.6], [0, -5.6]]) p.cyl(0.2, 0.2, 3.4, 6, "#6a3a1a", x, 2.3, z);
      p.cone(10.2, 2.0, 4, "#7a4a2a", 0, 5.0, 0, 0, Math.PI / 4);
      p.cone(5.0, 3.0, 4, "#6a3e22", 0, 7.0, 0, 0, Math.PI / 4);
      p.box(0.1, 2.2, 1.6, "#5a3014", 4.86, 1.7, 0);
      for (const z of [-3, 3]) p.box(0.1, 1.2, 1.4, "#3a4a5a", 4.86, 2.2, z);
    },
    mercusuar(p) {
      p.box(6, 3, 5, "#f2ece0", 0, 1.5, 0); p.prism(6.6, 1.6, 5.6, "#c0502e", 0, 3, 0);
      const segs = 6;
      for (let i = 0; i < segs; i++) {
        const y = 0.0 + i * 3.1, r0 = 2.7 - i * 0.18, r1 = 2.7 - (i + 1) * 0.18;
        p.cyl(r1, r0, 3.1, 14, i % 2 ? "#d9302b" : "#ffffff", 0, y + 1.55, 0);
      }
      p.cyl(2.2, 2.2, 0.3, 16, "#333333", 0, 18.75, 0);
      p.cyl(1.25, 1.25, 2.0, 12, "#fff2a8", 0, 19.9, 0);
      p.cone(1.6, 1.8, 12, "#d9302b", 0, 21.8, 0);
      p.cyl(0.06, 0.06, 1.2, 4, "#333333", 0, 23.2, 0);
    },
    pasar(p) {
      p.box(19.5, 0.5, 17.5, "#a8a090", 0, 0.25, 0);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) p.cyl(0.28, 0.28, 5.2, 8, "#eee6d6", -8.4 + i * 5.6, 3.1, -7.2 + j * 7.2);
      p.prism(21, 3.0, 18.6, "#b0502e", 0, 5.7, 0);
      p.box(20.6, 1.0, 0.3, "#f0e6d0", 0, 8.1, 2.6); p.box(20.6, 1.0, 0.3, "#f0e6d0", 0, 8.1, -2.6);
      p.prism(21.4, 1.6, 7.0, "#9a4226", 0, 8.6, 0);
      const cs = ["#ff8a3a", "#ffd23f", "#4ac07a", "#ff5a4a", "#d87ae8", "#4aa0e8"];
      const r = lr(21);
      for (let i = 0; i < 8; i++) {
        const x = -6.5 + (i % 4) * 4.3, z = i < 4 ? -3 : 3;
        p.box(3.0, 0.9, 1.6, "#a8743a", x, 0.95, z);
        for (let k = 0; k < 6; k++) p.sph(0.24, cs[(i + k) % 6], x - 1.1 + k * 0.44, 1.55, z + (r() - 0.5) * 0.8, 1, 0.85, 1, 0);
      }
      p.box(0.2, 1.6, 7.0, "#2a6fd9", 9.8, 7.0, 0);
    },
    feri(p) {
      p.box(22, 3.2, 8.6, W, 0, 0.9, 0);
      p.cone(4.35, 5.5, 4, W, 13.7, 1.0, 0, 0, Math.PI / 4, -Math.PI / 2);
      p.box(22.1, 0.9, 8.7, "#c8302a", 0, -0.2, 0);
      p.box(15, 2.7, 7.6, "#f4f4f4", -2, 3.85, 0); p.box(15.1, 0.8, 7.7, GLASS, -2, 4.0, 0);
      p.box(8, 2.3, 6.6, "#f4f4f4", -3.5, 6.35, 0); p.box(8.1, 0.7, 6.7, GLASS, -3.5, 6.5, 0);
      p.box(3.2, 1.6, 4.2, "#f4f4f4", 2.2, 6.0, 0); p.box(0.08, 0.8, 3.8, GLASS, 3.82, 6.2, 0);
      p.cyl(0.95, 1.1, 3.2, 12, "#f2c43a", -6, 9.0, 0); p.cyl(0.97, 0.97, 0.6, 12, "#222222", -6, 10.6, 0);
      for (const x of [-6, -2, 2]) { p.box(2.2, 0.7, 0.9, "#ff8a2a", x, 5.6, 4.1); p.box(2.2, 0.7, 0.9, "#ff8a2a", x, 5.6, -4.1); }
      p.box(0.3, 2.6, 7.6, "#9a9a9a", -11.2, 2.0, 0, 0, 0, 0.5);
    }
  };
  // warna variasi tiap jenis (dikalikan ke warna model)
  const TINTS = {
    ember: ["#5a9cff", "#ff6a5a", "#5ad08a", "#ffd24a"], ayam: ["#ffffff", "#e6a878", "#ffdcaa", "#a87a5a"], bebek: ["#ffffff", "#f0e0c0", "#ffffff", "#e8d8b0"],
    kursi: ["#ff5a4a", "#4a86ff", "#4ac07a", "#f4f4f4"], kambing: ["#ffffff", "#c8956a", "#6a5a50", "#f0e0c0"], sepeda: ["#ff5a4a", "#4a86ff", "#4ac07a", "#ffd24a"],
    motor: ["#e8403a", "#3a6ae8", "#555555", "#f4f4f4"], gerobak: ["#6ab8ff", "#7ee08a", "#ffd870", "#ffffff"], sapi: ["#ffffff", "#d8a06a", "#f0e4cc", "#ffffff"],
    mobil: ["#e84a3a", "#3a6fe8", "#f4f4f4", "#f2c43a", "#b8bcc4", "#3aa86a"], angkot: ["#4aa0e8", "#4ac07a", "#f2c43a", "#e8604a"],
    warung: ["#ffffff", "#c8f0ff", "#d8ffd0", "#fff0c8"], perahu: ["#ffffff", "#fff2a8", "#c8e8ff", "#c8ffd8"], truk: ["#f29a3a", "#4a9a5a", "#3a6ac8", "#f2c43a"],
    rumah: ["#fff3d6", "#d6f5e3", "#d6e8ff", "#ffe0cc", "#eadcff", "#ffffff"], pisang: ["#ffffff", "#e8ffd8", "#f4ffe8", "#ffffff"], kelapa: ["#ffffff", "#f0ffe0", "#ffffff", "#e8f8d8"],
    pot: ["#ffffff", "#ffe8e8", "#eaffea", "#fff6dd"], orangan: ["#ffffff", "#a8c8ff", "#ffe08a", "#c8ffc8"]
  };
  const SHINY = { mobil: 1, angkot: 1, truk: 1, motor: 1, gerobak: 1, feri: 1, ember: 1, kursi: 1 };

  // ---------- benda: satu InstancedMesh per jenis ----------
  const meshes = [];
  const baseGeo = [];
  const matBase = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, flatShading: true });
  const matShiny = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15, flatShading: true });
  for (const k of C.KINDS) {
    const p = new Parts();
    MODELS[k.id](p);
    baseGeo[k.index] = p.merge();
  }
  let slotOf = null;
  function buildObjectMeshes() {
    for (const m of meshes) if (m) scene.remove(m);
    meshes.length = 0;
    slotOf = new Int32Array(world.objects.length);
    const counts = new Array(C.KINDS.length).fill(0);
    for (const o of world.objects) slotOf[o.i] = counts[o.kind]++;
    for (const k of C.KINDS) {
      const n = counts[k.index];
      if (!n) { meshes[k.index] = null; continue; }
      const m = new THREE.InstancedMesh(baseGeo[k.index], SHINY[k.id] ? matShiny : matBase, n);
      m.castShadow = k.s >= 0.55;
      m.receiveShadow = k.s >= 1.0;
      m.frustumCulled = false;
      meshes[k.index] = m;
      scene.add(m);
    }
    for (const o of world.objects) {
      setStatic(o);
      const tints = TINTS[o.k.id];
      if (tints) { _c.set(tints[o.tint % tints.length]); meshes[o.kind].setColorAt(slotOf[o.i], _c); }
    }
    for (const m of meshes) if (m) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  function setStatic(o) {
    _q.setFromAxisAngle(_v3.set(0, 1, 0), o.rot);
    _m4.compose(_v3.set(o.x, o.y, o.z), _q, _s3.set(1, 1, 1));
    meshes[o.kind].setMatrixAt(slotOf[o.i], _m4);
  }
  function setLifted(o) {
    if (o.state === 2) { meshes[o.kind].setMatrixAt(slotOf[o.i], ZERO); return; }
    _e.set(o.lrx, o.rot + o.t * 3, o.lrz);
    _q.setFromEuler(_e);
    const s = Math.max(0.001, o.ls);
    _m4.compose(_v3.set(o.lx, o.ly, o.lz), _q, _s3.set(s, s, s));
    meshes[o.kind].setMatrixAt(slotOf[o.i], _m4);
  }
  function setWobble(o, amt, t) {
    const a = Math.sin(t * 31 + o.i) * amt, b = Math.cos(t * 27 + o.i * 1.7) * amt;
    _e.set(a * 0.25, o.rot + a * 0.3, b * 0.25);
    _q.setFromEuler(_e);
    _m4.compose(_v3.set(o.x + a * 0.08, o.y + Math.abs(b) * 0.1, o.z + b * 0.08), _q, _s3.set(1, 1, 1));
    meshes[o.kind].setMatrixAt(slotOf[o.i], _m4);
  }
  buildObjectMeshes();

  // dermaga (hiasan)
  {
    const p = new Parts();
    const pier = world.pier;
    for (let i = 0; i < 9; i++) {
      p.box(2.0, 0.18, 4.0, "#a07a52", pier.x - 12 + i * 2.05, 0.35, 0);
      p.cyl(0.14, 0.14, 2.4, 5, "#6a4a2a", pier.x - 12 + i * 2.05, -0.6, 1.9); p.cyl(0.14, 0.14, 2.4, 5, "#6a4a2a", pier.x - 12 + i * 2.05, -0.6, -1.9);
    }
    const m = new THREE.Mesh(p.merge(), matBase);
    m.receiveShadow = true; m.castShadow = true;
    scene.add(m);
  }

  // rumput hias
  let tufts = null;
  {
    const p = new Parts();
    p.cone(0.06, 0.5, 3, "#5a9a3a", 0, 0.25, 0, 0, 0, 0.15); p.cone(0.05, 0.42, 3, "#6fae44", 0.07, 0.21, 0.04, 0.2, 1, -0.2); p.cone(0.05, 0.38, 3, "#4f8a34", -0.06, 0.19, -0.05, -0.2, 2, 0.1);
    const g = p.merge();
    const max = 6500;
    tufts = new THREE.InstancedMesh(g, matBase, max);
    tufts.frustumCulled = false;
    const r = C.mulberry(SEED + 99);
    let n = 0;
    for (let t = 0; t < max * 4 && n < max; t++) {
      const x = (r() - 0.5) * 330, z = (r() - 0.5) * 330;
      const dd = C.coastDist(coast, x, z);
      if (dd > -14 || C.onRoad(x, z, 1) || hyp(x, z) < 20) continue;
      const sawah = C.inSawah(x, z);
      const s = sawah ? 0.9 + r() * 0.3 : 0.7 + r() * 0.9;
      _q.setFromAxisAngle(_v3.set(0, 1, 0), r() * 6.28);
      _m4.compose(_v3.set(x, 0, z), _q, _s3.set(s, s * (sawah ? 1.2 : 1), s));
      tufts.setMatrixAt(n, _m4);
      _c.set(sawah ? "#d8ffb0" : r() < 0.5 ? "#ffffff" : "#e8f0c8");
      tufts.setColorAt(n, _c);
      n++;
    }
    tufts.userData.n = n;
    tufts.count = Math.min(n, Q().tufts);
    tufts.receiveShadow = true;
    scene.add(tufts);
  }

  // awan
  const clouds = new THREE.Group();
  {
    const p = new Parts();
    const r = C.mulberry(SEED + 3);
    for (let i = 0; i < 6; i++) p.sph(4 + r() * 4, "#ffffff", (r() - 0.5) * 18, r() * 3, (r() - 0.5) * 8, 1, 0.7, 1, 1);
    const g = p.merge();
    const m = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x8090a0, emissiveIntensity: 0.35, flatShading: true });
    for (let i = 0; i < 14; i++) {
      const c = new THREE.Mesh(g, m);
      const a = r() * 6.283, d = 60 + r() * 320;
      c.position.set(Math.cos(a) * d, 85 + r() * 40, Math.sin(a) * d);
      const s = 1 + r() * 1.6; c.scale.set(s, s * 0.8, s);
      c.rotation.y = r() * 6;
      clouds.add(c);
    }
    scene.add(clouds);
  }

  // ---------- puting beliung ----------
  const TCOL = [0xf4efe2, 0xc8a6ff, 0xffb27a, 0x9de8b4];
  const TCSS = ["#ffd36b", "#c8a6ff", "#ffb27a", "#9de8b4"];
  const funnelProfile = [];
  for (let i = 0; i <= 24; i++) { const y = i / 24; funnelProfile.push(new THREE.Vector2(0.3 + 1.35 * Math.pow(y, 1.6) + 0.08 * Math.sin(y * 9.0), y)); }
  const funnelGeo = new THREE.LatheGeometry(funnelProfile, 40);
  const funnelVS = `uniform float uTime; uniform float uR; uniform float uH; uniform vec2 uLean; uniform float uSpin; uniform float uK;
    varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    #include <fog_pars_vertex>
    void main(){
      vUv = uv; float y = position.y;
      float wob = 1.0 + 0.07 * sin(y * 10.0 - uTime * 3.0 + uK);
      vec3 p = vec3(position.x * uR * wob * uK, y * uH, position.z * uR * wob * uK);
      p.xz += uLean * y * y * uH * 0.35;
      p.x += sin(y * 5.0 + uTime * 1.7 + uK * 3.0) * 0.18 * uR * y;
      p.z += cos(y * 4.0 + uTime * 1.3 + uK) * 0.18 * uR * y;
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      vN = normalize(normalMatrix * normal); vV = normalize(-mvPosition.xyz);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`;
  const funnelFS = `uniform float uTime; uniform vec3 uColor; uniform float uOpacity; uniform float uSpin; uniform float uK;
    varying vec2 vUv; varying vec3 vN; varying vec3 vV;
    #include <fog_pars_fragment>
    ${NOISE}
    void main(){
      float a = vUv.x * 6.2831853; float y = vUv.y;
      float turn = uSpin * (1.3 - y * 0.5) * uK;
      vec3 q = vec3(cos(a + turn) * 2.2, sin(a + turn) * 2.2, y * 3.5 - uTime * 0.9);
      float s = fbm3(q + vec3(0.0, 0.0, y * 2.0));
      float streak = smoothstep(0.26, 0.72, s);
      float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.3);
      float alpha = streak * (0.42 + 0.9 * fr);
      alpha *= smoothstep(0.0, 0.1, y) * (1.0 - smoothstep(0.78, 1.0, y));
      vec3 col = mix(uColor * 0.5, uColor * 1.08, s) * (0.75 + 0.35 * y);
      gl_FragColor = vec4(col, clamp(alpha * uOpacity, 0.0, 1.0));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`;
  const ringVS = `uniform float uR; varying vec2 vP;
    #include <fog_pars_vertex>
    void main(){ vP = position.xy; vec3 p = vec3(position.x * uR, 0.0, -position.y * uR); vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
    }`;
  const ringFS = `uniform float uTime; uniform vec3 uColor; uniform float uSpin; uniform float uOpacity; varying vec2 vP;
    #include <fog_pars_fragment>
    ${NOISE}
    void main(){ float d = length(vP); float a = atan(vP.y, vP.x);
      float sw = fbm3(vec3(cos(a - uSpin * 0.8 + d * 3.0) * 2.0, sin(a - uSpin * 0.8 + d * 3.0) * 2.0, d * 2.5 - uTime * 0.6));
      float ring = smoothstep(0.15, 0.55, d) * (1.0 - smoothstep(0.7, 1.0, d));
      float alpha = ring * smoothstep(0.35, 0.75, sw) * 0.75 * uOpacity;
      gl_FragColor = vec4(uColor * (0.8 + 0.3 * sw), alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`;
  const debrisVS = `attribute vec4 aSeed; attribute vec3 aCol; uniform float uTime; uniform float uR; uniform float uH; uniform float uSize; uniform float uSpin; uniform vec2 uLean; uniform float uPix;
    varying vec3 vCol; varying float vA;
    #include <fog_pars_vertex>
    void main(){
      float y = fract(aSeed.y + uTime * (0.06 + 0.1 * aSeed.w));
      float ang = aSeed.x * 6.2831853 + uSpin * (1.8 - y * 0.8) * (0.7 + 0.6 * aSeed.w);
      float rad = uR * (0.3 + 1.35 * pow(y, 1.5)) * (0.7 + 0.6 * aSeed.z);
      vec3 p = vec3(cos(ang) * rad, y * uH, sin(ang) * rad);
      p.xz += uLean * y * y * uH * 0.35;
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      gl_PointSize = clamp(uSize * (0.5 + aSeed.z) * (0.7 + uR * 0.22) * uPix / max(1.0, -mvPosition.z), 1.0, 48.0);
      vCol = aCol; vA = smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.75, 1.0, y));
      #include <fog_vertex>
    }`;
  const debrisFS = `varying vec3 vCol; varying float vA; uniform float uOpacity;
    #include <fog_pars_fragment>
    void main(){ vec2 c = gl_PointCoord - 0.5; float d = dot(c, c); if (d > 0.25) discard;
      gl_FragColor = vec4(vCol, vA * uOpacity * (1.0 - d * 2.5));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`;
  const shadowTex = (() => {
    const S = 64, d = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const r = hyp(x - S / 2 + 0.5, y - S / 2 + 0.5) / (S / 2);
      const a = Math.max(0, 1 - r); const i = (y * S + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = Math.round(255 * a * a);
    }
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.needsUpdate = true; return t;
  })();
  const MAXDEB = 560;
  const debrisGeo = new THREE.BufferGeometry();
  {
    const r = C.mulberry(SEED + 77);
    const pos = new Float32Array(MAXDEB * 3), seed = new Float32Array(MAXDEB * 4), col = new Float32Array(MAXDEB * 3);
    const cs = ["#8a6a48", "#b58a5a", "#6fae44", "#c8b080", "#e8d8b8", "#4f8a34"].map((h) => new THREE.Color(h));
    for (let i = 0; i < MAXDEB; i++) {
      seed[i * 4] = r(); seed[i * 4 + 1] = r(); seed[i * 4 + 2] = r(); seed[i * 4 + 3] = r();
      const c = cs[Math.floor(r() * cs.length)]; col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    debrisGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    debrisGeo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    debrisGeo.setAttribute("aCol", new THREE.BufferAttribute(col, 3));
    debrisGeo.setDrawRange(0, Q().debris);
  }
  const ringGeo = new THREE.PlaneGeometry(2, 2, 1, 1);
  const shadowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const markerGeo = new THREE.RingGeometry(0.92, 1.0, 48).rotateX(-Math.PI / 2);

  function tornadoMats(i) {
    const col = new THREE.Color(TCOL[i]);
    const common = () => THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uTime: { value: 0 }, uR: { value: 1 }, uH: { value: 5 }, uLean: { value: new THREE.Vector2() }, uSpin: { value: 0 },
      uColor: { value: col.clone() }, uOpacity: { value: 1 }, uK: { value: 1 }, uSize: { value: 30 }, uPix: { value: 1 }
    }]);
    const mk = (vs, fs, k, extra) => {
      const u = common(); u.uK.value = k;
      return new THREE.ShaderMaterial(Object.assign({ uniforms: u, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, fog: true }, extra || {}));
    };
    return {
      outer: mk(funnelVS, funnelFS, 1.0, { side: THREE.DoubleSide }),
      inner: mk(funnelVS, funnelFS, 0.62, { side: THREE.DoubleSide }),
      ring: mk(ringVS, ringFS, 1.0),
      debris: mk(debrisVS, debrisFS, 1.0)
    };
  }
  const tviz = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const mats = tornadoMats(i);
    const outer = new THREE.Mesh(funnelGeo, mats.outer), inner = new THREE.Mesh(funnelGeo, mats.inner);
    const ring = new THREE.Mesh(ringGeo, mats.ring), debris = new THREE.Points(debrisGeo, mats.debris);
    const sh = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, opacity: 0.5 }));
    for (const m of [outer, inner, ring, debris]) { m.frustumCulled = false; m.renderOrder = 5; }
    ring.position.y = 0.08; sh.position.y = 0.05; sh.renderOrder = 3;
    g.add(sh, ring, inner, outer, debris);
    let marker = null;
    if (i === 0) {
      marker = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.7, depthWrite: false }));
      marker.position.y = 0.1; marker.renderOrder = 4; g.add(marker);
    }
    scene.add(g);
    tviz.push({ g, outer, inner, ring, debris, sh, marker, mats, fade: 1 });
  }

  // ---------- mode aman (shader gagal) ----------
  function enterSafe() {
    if (safeMode) return;
    safeMode = true;
    const basic = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < tviz.length; i++) {
      const v = tviz[i];
      v.outer.material = basic(TCOL[i], 0.35); v.inner.material = basic(TCOL[i], 0.25); v.ring.material = basic(TCOL[i], 0.15);
      v.debris.visible = false; v.ring.visible = false;
      v.safe = true;
    }
    water.material = new THREE.MeshBasicMaterial({ color: 0x3a9ac8, transparent: true, opacity: 0.85 });
    sky.material = new THREE.MeshBasicMaterial({ color: 0x9fd0f0, side: THREE.BackSide, depthWrite: false, fog: false });
    ground.material = groundMaterial(false);
    renderer.shadowMap.enabled = false;
    refreshMaterials();
  }
  function refreshMaterials() {
    scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  }
  buildEnv();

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
    debrisGeo.setDrawRange(0, q.debris);
    tufts.count = Math.min(tufts.userData.n, q.tufts);
    const label = "Grafis: " + (qAuto ? "Otomatis (" + QNAMES[quality] + ")" : QNAMES[quality]);
    $("quality").textContent = label; $("qualityP").textContent = label;
    resize();
  }
  function cycleQuality() {
    if (qAuto) { qAuto = false; quality = 0; }
    else if (quality < 2) quality++;
    else { qAuto = true; quality = TOUCH ? 1 : 2; }
    store.set("beliungQuality", qAuto ? "auto" : quality);
    perf.t = 0; perf.n = 0; perf.sum = 0;
    applyQuality();
  }
  const perf = { t: 0, n: 0, sum: 0, warm: 4 };

  // ---------- ukuran layar ----------
  function resize() {
    const w = window.innerWidth || 1280, h = window.innerHeight || 720;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 64 : 50;
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);

  // ---------- masukan ----------
  const keys = {};
  const joy = { on: false, id: -1, x0: 0, y0: 0, x: 0, y: 0 };
  const CAM_YAW = Math.PI * 0.25;
  function inputVec() {
    let ix = 0, iy = 0;
    if (keys.KeyA || keys.ArrowLeft) ix -= 1;
    if (keys.KeyD || keys.ArrowRight) ix += 1;
    if (keys.KeyW || keys.ArrowUp) iy += 1;
    if (keys.KeyS || keys.ArrowDown) iy -= 1;
    if (joy.on) {
      const dx = joy.x - joy.x0, dy = joy.y - joy.y0, l = hyp(dx, dy);
      const R = 46;
      if (l > 6) { const k = Math.min(1, l / R) / l; ix += dx * k; iy -= dy * k; }
    }
    const l = hyp(ix, iy);
    if (l > 1) { ix /= l; iy /= l; }
    // layar -> dunia (kamera menghadap arah yaw tetap)
    const rx = Math.cos(CAM_YAW), rz = -Math.sin(CAM_YAW);
    const fx = -Math.sin(CAM_YAW), fz = -Math.cos(CAM_YAW);
    return { x: rx * ix + fx * iy, z: rz * ix + fz * iy };
  }
  const pad = $("pad"), joyEl = $("joy"), knob = $("knob");
  pad.addEventListener("pointerdown", (e) => {
    unlockAudio();
    if (joy.on) return;
    joy.on = true; joy.id = e.pointerId; joy.x0 = joy.x = e.clientX; joy.y0 = joy.y = e.clientY;
    if (pad.setPointerCapture) try { pad.setPointerCapture(e.pointerId); } catch (err) { /* abaikan */ }
    joyEl.style.transform = "translate(" + joy.x0 + "px," + joy.y0 + "px)";
    joyEl.classList.add("on"); knob.style.transform = "translate(0px,0px)";
    hideHint();
    e.preventDefault();
  });
  pad.addEventListener("pointermove", (e) => {
    if (!joy.on || e.pointerId !== joy.id) return;
    joy.x = e.clientX; joy.y = e.clientY;
    let dx = joy.x - joy.x0, dy = joy.y - joy.y0; const l = hyp(dx, dy), R = 46;
    if (l > R) { // pangkal ikut bergeser agar tuas terasa longgar
      joy.x0 += dx * (1 - R / l); joy.y0 += dy * (1 - R / l);
      dx = joy.x - joy.x0; dy = joy.y - joy.y0;
      joyEl.style.transform = "translate(" + joy.x0 + "px," + joy.y0 + "px)";
    }
    knob.style.transform = "translate(" + dx + "px," + dy + "px)";
  });
  const endJoy = (e) => { if (e.pointerId !== joy.id) return; joy.on = false; joy.id = -1; joyEl.classList.remove("on"); };
  pad.addEventListener("pointerup", endJoy);
  pad.addEventListener("pointercancel", endJoy);
  window.addEventListener("keydown", (e) => {
    unlockAudio();
    if (e.repeat) return;
    keys[e.code] = true;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].indexOf(e.code) >= 0 && e.preventDefault) e.preventDefault();
    if (/^(Key[WASD]|Arrow)/.test(e.code)) hideHint();
    if (e.code === "Escape" || e.code === "KeyP") { if (state.mode === "play") togglePause(); }
    if (e.code === "KeyM") toggleSound();
    if (e.code === "KeyG") cycleQuality();
    if ((e.code === "Enter" || e.code === "Space") && state.mode === "menu") startGame();
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });
  window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

  // ---------- suara (Web Audio, semua dibuat kode) ----------
  const audio = { ctx: null, ready: false, muted: store.get("beliungMute") === "1", last: {} };
  function unlockAudio() {
    if (audio.ready) { if (audio.ctx.state === "suspended" && audio.ctx.resume) audio.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      audio.ctx = ctx;
      audio.master = ctx.createGain(); audio.master.gain.value = audio.muted ? 0 : 0.8;
      const comp = ctx.createDynamicsCompressor();
      audio.master.connect(comp); comp.connect(ctx.destination);
      const len = Math.floor(ctx.sampleRate * 2), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      let b0 = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.97 * b0 + 0.03 * w; d[i] = w * 0.6 + b0 * 3; }
      audio.noise = buf;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      audio.windF = ctx.createBiquadFilter(); audio.windF.type = "bandpass"; audio.windF.frequency.value = 700; audio.windF.Q.value = 0.9;
      audio.windG = ctx.createGain(); audio.windG.gain.value = 0;
      src.connect(audio.windF); audio.windF.connect(audio.windG); audio.windG.connect(audio.master);
      const src2 = ctx.createBufferSource(); src2.buffer = buf; src2.loop = true;
      audio.rumF = ctx.createBiquadFilter(); audio.rumF.type = "lowpass"; audio.rumF.frequency.value = 160;
      audio.rumG = ctx.createGain(); audio.rumG.gain.value = 0;
      src2.connect(audio.rumF); audio.rumF.connect(audio.rumG); audio.rumG.connect(audio.master);
      src.start(0); src2.start(0);
      audio.ready = true;
    } catch (e) { audio.ready = false; }
  }
  function tone(type, f0, f1, dur, vol, when) {
    if (!audio.ready || audio.muted) return;
    const ctx = audio.ctx, t = ctx.currentTime + (when || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(audio.master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noiseBurst(freq, dur, vol) {
    if (!audio.ready || audio.muted) return;
    const ctx = audio.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = audio.noise;
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(80, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(audio.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  function sfxEat(o, combo) {
    const step = PENTA[Math.min(PENTA.length - 1, combo - 1)];
    const base = 520 / Math.pow(1 + o.s, 0.35);
    tone("triangle", base * Math.pow(2, step / 12), base * Math.pow(2, step / 12) * 1.5, 0.1, 0.12);
    if (o.s >= 2) { tone("sine", 110, 40, 0.35, 0.35); noiseBurst(900, 0.35, 0.25); }
    const id = o.k.id, now = audio.ctx ? audio.ctx.currentTime : 0;
    if (audio.last[id] && now - audio.last[id] < 0.3) return;
    audio.last[id] = now;
    if (id === "ayam") { tone("square", 820, 560, 0.07, 0.04); tone("square", 900, 600, 0.09, 0.04, 0.09); }
    else if (id === "bebek") { tone("sawtooth", 420, 300, 0.12, 0.05); }
    else if (id === "kambing") { tone("sawtooth", 330, 290, 0.3, 0.05); }
    else if (id === "sapi") { tone("sawtooth", 150, 105, 0.6, 0.08); }
    else if (id === "mobil" || id === "angkot" || id === "truk") { tone("square", 440, 430, 0.12, 0.04); tone("square", 350, 345, 0.14, 0.04, 0.13); }
  }
  function sfxChime() { [0, 4, 7, 12].forEach((s, i) => tone("sine", 660 * Math.pow(2, s / 12), 660 * Math.pow(2, s / 12), 0.35, 0.09, i * 0.08)); }
  function sfxHit() { noiseBurst(1800, 0.5, 0.35); tone("sawtooth", 300, 70, 0.5, 0.12); }
  function sfxEnd() { [0, 4, 7, 11, 12].forEach((s, i) => tone("triangle", 440 * Math.pow(2, s / 12), 440 * Math.pow(2, s / 12), 0.5, 0.1, i * 0.12)); }
  function sfxTick() { tone("square", 1200, 1100, 0.04, 0.05); }
  function updateAudio() {
    if (!audio.ready) return;
    const t = audio.ctx.currentTime, P = world.player;
    const spd = hyp(P.vx, P.vz) / C.speedFor(P.r);
    const on = state.mode === "play" && !state.paused && !audio.muted;
    const vol = on ? (0.05 + 0.12 * Math.min(1, spd)) * Math.min(1.4, 0.7 + P.r * 0.05) : state.mode === "menu" && !audio.muted ? 0.025 : 0;
    audio.windG.gain.setTargetAtTime(vol, t, 0.15);
    audio.windF.frequency.setTargetAtTime(220 + 900 / (1 + P.r * 0.22) + spd * 200, t, 0.2);
    audio.rumG.gain.setTargetAtTime(on ? Math.min(0.5, P.r * 0.025) : 0, t, 0.3);
  }
  function toggleSound() {
    audio.muted = !audio.muted;
    store.set("beliungMute", audio.muted ? "1" : "0");
    if (audio.ready) audio.master.gain.setTargetAtTime(audio.muted ? 0 : 0.8, audio.ctx.currentTime, 0.05);
    soundLabels();
  }
  function soundLabels() { $("sound").textContent = "Suara: " + (audio.muted ? "mati" : "nyala"); $("btnSound").textContent = audio.muted ? "🔇" : "🔊"; }

  // ---------- tampilan ----------
  const state = { mode: "menu", paused: false, hintHidden: false, shake: 0, hudT: 0, toastT: 0, comboT: 0, lastTick: -1, best: parseFloat(store.get("beliungBest")) || 0 };
  const floats = [];
  for (let i = 0; i < 14; i++) { const el = document.createElement("div"); el.className = "float"; el.style.opacity = "0"; $("floats").appendChild(el); floats.push({ el, t: 1, x: 0, y: 0, z: 0 }); }
  let floatI = 0;
  const labels = [];
  for (let i = 1; i < 4; i++) { const el = document.createElement("div"); el.className = "label"; el.style.color = TCSS[i]; $("labels").appendChild(el); labels.push(el); }
  const boardRows = [];
  for (let i = 0; i < 4; i++) {
    const row = document.createElement("div"); row.className = "brow";
    const dot = document.createElement("span"); dot.className = "dot"; dot.style.background = TCSS[i];
    const nm = document.createElement("span"); nm.className = "nm"; nm.textContent = C.NAMES[i];
    const rv = document.createElement("span"); rv.className = "rv";
    row.appendChild(dot); row.appendChild(nm); row.appendChild(rv);
    $("board").appendChild(row); boardRows.push({ row, rv });
  }
  function hideHint() { if (!state.hintHidden && state.mode === "play") { state.hintHidden = true; $("hint").style.opacity = "0"; } }
  function toast(msg) { const t = $("toast"); t.textContent = msg; t.classList.add("on"); state.toastT = 2.4; }
  const _p = new THREE.Vector3();
  function project(x, y, z) {
    _p.set(x, y, z).project(camera);
    return { x: (_p.x * 0.5 + 0.5) * (window.innerWidth || 1280), y: (-_p.y * 0.5 + 0.5) * (window.innerHeight || 720), vis: _p.z < 1 && _p.z > -1 };
  }
  function spawnFloat(text, x, y, z, color) {
    const f = floats[floatI++ % floats.length];
    f.el.textContent = text; f.el.style.color = color || "#ffffff"; f.t = 0; f.x = x; f.y = y; f.z = z;
  }
  function updateHud(dt) {
    const P = world.player;
    state.hudT -= dt;
    if (state.hudT <= 0) {
      state.hudT = 0.1;
      const left = Math.ceil(world.left);
      const tEl = $("time");
      tEl.textContent = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
      tEl.classList.toggle("low", left <= 15);
      $("size").innerHTML = fmt(P.r) + " <small>m</small>";
      const nk = C.nextKind(P.r), lk = C.lastKind(P.r);
      if (nk) {
        $("nextName").textContent = nk.name;
        const a = lk ? lk.s : 0, b = nk.s;
        $("bar").style.width = Math.max(0, Math.min(100, (P.r - a) / Math.max(0.01, b - a) * 100)).toFixed(0) + "%";
      } else { $("nextName").textContent = "semuanya bisa kamu sedot!"; $("bar").style.width = "100%"; }
      const rank = C.ranking(world);
      for (let i = 0; i < 4; i++) {
        const T = rank[i], row = boardRows[i];
        row.row.className = "brow" + (T.player ? " me" : "") + (T.alive ? "" : " gone");
        row.row.children[0].style.background = TCSS[T.id];
        row.row.children[1].textContent = (i + 1) + ". " + T.name;
        row.rv.textContent = T.alive ? fmt(T.r) + " m" : "bubar";
      }
    }
    if (state.toastT > 0) { state.toastT -= dt; if (state.toastT <= 0) $("toast").classList.remove("on"); }
    if (state.comboT > 0) { state.comboT -= dt; if (state.comboT <= 0) $("combo").style.opacity = "0"; }
    for (const f of floats) {
      if (f.t >= 1) continue;
      f.t = Math.min(1, f.t + dt / 1.1);
      const s = project(f.x, f.y + f.t * 2.5, f.z);
      f.el.style.opacity = s.vis ? String(1 - f.t * f.t) : "0";
      f.el.style.transform = "translate(" + s.x.toFixed(0) + "px," + (s.y - f.t * 30).toFixed(0) + "px) translate(-50%,-50%) scale(" + (1 + (1 - f.t) * 0.3).toFixed(2) + ")";
    }
    for (let i = 1; i < 4; i++) {
      const T = world.tornadoes[i], el = labels[i - 1];
      if (!T.alive || state.mode !== "play") { el.style.opacity = "0"; continue; }
      const s = project(T.x, C.heightFor(T.r) * 0.9 + 1, T.z);
      el.style.opacity = s.vis ? "1" : "0";
      el.textContent = T.name + " " + fmt(T.r) + " m";
      el.style.transform = "translate(" + s.x.toFixed(0) + "px," + s.y.toFixed(0) + "px) translate(-50%,-100%)";
    }
    // detik terakhir
    if (state.mode === "play" && !state.paused && world.left <= 10 && world.left > 0) {
      const s = Math.ceil(world.left);
      if (s !== state.lastTick) { state.lastTick = s; sfxTick(); }
    }
  }
  function handleEvents() {
    const P = world.player;
    for (const ev of world.events) {
      if (state.mode !== "play") continue;
      if (ev.type === "eat" && ev.by === 0) {
        sfxEat(ev.o, ev.combo);
        spawnFloat("+" + ev.o.k.pts, P.x, C.heightFor(P.r) * 0.6, P.z, ev.o.s >= 2 ? "#ffd36b" : "#ffffff");
        if (ev.o.s >= 2) state.shake = Math.min(1, state.shake + ev.o.s / (P.r * 3));
        if (ev.combo >= 3) { const c = $("combo"); c.textContent = "Beruntun x" + ev.combo; c.style.opacity = "1"; state.comboT = 1.2; }
      } else if (ev.type === "unlock" && ev.by === 0) {
        toast("Sekarang bisa menyedot: " + ev.kind.name + "!"); sfxChime();
      } else if (ev.type === "hit" && ev.victim === 0) {
        sfxHit(); state.shake = 1;
        const f = $("flash"); f.style.opacity = "1"; setTimeout(() => { f.style.opacity = "0"; }, 180);
        toast(world.tornadoes[ev.by].name + " mencuri ukuranmu!");
      } else if (ev.type === "devour") {
        if (ev.by === 0) { toast("Kamu menelan " + world.tornadoes[ev.victim].name + "!"); sfxChime(); tone("sine", 160, 50, 0.6, 0.35); state.shake = 0.8; }
        else if (ev.victim !== 0) toast(world.tornadoes[ev.by].name + " menelan " + world.tornadoes[ev.victim].name);
      } else if (ev.type === "over") {
        endGame();
      }
    }
    world.events.length = 0;
  }

  // ---------- keadaan permainan ----------
  function resetWorld(mode) {
    world = C.createWorld(SEED);
    visLifting = []; wobbled = [];
    buildObjectMeshes();
    if (mode === "play") C.startRound(world);
    camState.r = world.player.r;
    camState.x = world.player.x; camState.z = world.player.z;
    for (const f of floats) { f.t = 1; f.el.style.opacity = "0"; }
  }
  function showOverlay(id) { for (const o of ["menu", "pause", "result"]) $(o).classList.toggle("on", o === id); }
  function startGame() {
    unlockAudio();
    resetWorld("play");
    state.mode = "play"; state.paused = false; state.lastTick = -1;
    showOverlay(null);
    $("hud").classList.add("on");
    $("back").style.display = "none";
    state.hintHidden = false;
    const h = $("hint"); h.style.opacity = "1"; h.textContent = TOUCH ? "Geser jari di mana saja untuk bergerak" : "WASD, panah, atau tarik mouse untuk bergerak";
    setTimeout(() => { if (!state.hintHidden) hideHint(); }, 6000);
  }
  function togglePause() {
    if (state.mode !== "play") return;
    state.paused = !state.paused;
    showOverlay(state.paused ? "pause" : null);
    perf.t = 0; perf.n = 0; perf.sum = 0;
  }
  function toMenu() {
    resetWorld("demo");
    state.mode = "menu"; state.paused = false;
    showOverlay("menu");
    $("hud").classList.remove("on");
    $("back").style.display = "";
    showBest();
  }
  function showBest() { $("best").textContent = state.best > 0 ? "Rekor: " + fmt(state.best) + " m" : "Rekor: belum ada"; }
  function endGame() {
    state.mode = "result";
    const P = world.player, rank = C.ranking(world), pos = rank.indexOf(P) + 1;
    const isBest = P.r > state.best;
    if (isBest) { state.best = P.r; store.set("beliungBest", P.r.toFixed(2)); }
    const st = C.stars(P.r);
    $("resTitle").textContent = pos === 1 ? "Angin terbesar!" : "Waktu habis";
    const se = $("resStars"); se.innerHTML = "";
    for (let i = 0; i < 3; i++) { const s = document.createElement("span"); s.textContent = "★"; if (i >= st) s.className = "off"; se.appendChild(s); }
    $("resRank").textContent = "Peringkat " + pos + " dari 4" + (isBest ? " · rekor baru" : "");
    $("resSize").textContent = fmt(P.r) + " m";
    $("resEaten").textContent = String(P.eaten);
    $("resBig").textContent = P.biggest >= 0 ? C.KINDS[P.biggest].name : "-";
    $("resBest").textContent = fmt(state.best) + " m";
    showOverlay("result");
    $("hud").classList.remove("on");
    sfxEnd();
  }

  $("play").addEventListener("click", startGame);
  $("again").addEventListener("click", startGame);
  $("restart").addEventListener("click", startGame);
  $("resume").addEventListener("click", togglePause);
  $("btnPause").addEventListener("click", togglePause);
  $("toMenu").addEventListener("click", toMenu);
  $("resMenu").addEventListener("click", toMenu);
  $("quality").addEventListener("click", cycleQuality);
  $("qualityP").addEventListener("click", cycleQuality);
  $("sound").addEventListener("click", () => { unlockAudio(); toggleSound(); });
  $("btnSound").addEventListener("click", () => { unlockAudio(); toggleSound(); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && state.mode === "play" && !state.paused) togglePause(); });

  // ---------- kamera & waktu hari ----------
  const camState = { r: world.player.r, x: world.player.x, z: world.player.z, demoA: 0 };
  const cTop = [new THREE.Color(0x3f86d8), new THREE.Color(0x4a6fc0)], cHor = [new THREE.Color(0xd8ecfa), new THREE.Color(0xffc890)];
  const cSun = [new THREE.Color(0xfff1d8), new THREE.Color(0xffc48a)];
  function updateSky(dayT) {
    const el = THREE.MathUtils.lerp(58, 16, dayT) * Math.PI / 180, az = 0.9;
    sunDir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    skyU.uTop.value.copy(cTop[0]).lerp(cTop[1], dayT);
    skyU.uHor.value.copy(cHor[0]).lerp(cHor[1], dayT * dayT);
    skyU.uSun.value.copy(sunDir);
    skyU.uSunCol.value.copy(cSun[0]).lerp(cSun[1], dayT);
    sun.color.copy(cSun[0]).lerp(cSun[1], dayT);
    sun.intensity = THREE.MathUtils.lerp(2.7, 2.2, dayT);
    hemi.intensity = THREE.MathUtils.lerp(1.15, 0.9, dayT);
    fog.color.copy(skyU.uHor.value);
    scene.background.copy(fog.color);
    waterU.uSun.value.copy(sunDir);
    waterU.uSky.value.copy(skyU.uHor.value).lerp(skyU.uTop.value, 0.4);
  }
  function updateCamera(dt) {
    const P = world.player;
    const k = Math.min(1, dt * 2.2);
    camState.r += (P.r - camState.r) * Math.min(1, dt * 1.2);
    camState.x += (P.x - camState.x) * k * 2;
    camState.z += (P.z - camState.z) * k * 2;
    const r = camState.r;
    const portrait = camera.aspect < 1;
    let D = (8 + r * 5.0) * (portrait ? 1.3 : 1), H = 5.5 + r * 4.2;
    let yaw = CAM_YAW;
    if (state.mode === "menu") { camState.demoA += dt * 0.05; yaw += Math.sin(camState.demoA) * 0.5; D *= 1.5; H *= 1.6; }
    const lookY = 0.5 + r * 1.5;
    let sx = 0, sz = 0, sy = 0;
    if (state.shake > 0) { const a = state.shake * 0.35 * (1 + r * 0.1); sx = (Math.random() - 0.5) * a; sy = (Math.random() - 0.5) * a; sz = (Math.random() - 0.5) * a; state.shake = Math.max(0, state.shake - dt * 2.5); }
    camera.position.set(camState.x + Math.sin(yaw) * D + sx, H + sy, camState.z + Math.cos(yaw) * D + sz);
    camera.lookAt(camState.x, lookY, camState.z);
    sky.position.copy(camera.position);
    // bayangan mengikuti pemain
    const ext = Math.min(140, 24 + r * 5.5);
    sun.target.position.set(camState.x, 0, camState.z);
    sun.position.set(camState.x + sunDir.x * 160, sunDir.y * 160, camState.z + sunDir.z * 160);
    if (Math.abs(ext - shadowExt) / ext > 0.06) {
      shadowExt = ext;
      const sc = sun.shadow.camera;
      sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext; sc.near = 20; sc.far = 400;
      sc.updateProjectionMatrix();
    }
    fog.near = 120 + r * 6; fog.far = 560 + r * 18;
  }

  // ---------- gambar per bingkai ----------
  let wobbled = [];
  const dirty = new Uint8Array(C.KINDS.length);
  function updateVisuals(dt, time) {
    dirty.fill(0);
    // benda yang sedang terangkat
    for (const o of world.lifting) { setLifted(o); dirty[o.kind] = 1; }
    // benda yang baru habis: dicari dari daftar sebelumnya
    for (const o of visLifting) if (o.state === 2) { setLifted(o); dirty[o.kind] = 1; }
    visLifting = world.lifting.slice();
    // benda bergoyang di dekat pemain
    for (const o of wobbled) if (o.state === 0) { setStatic(o); dirty[o.kind] = 1; }
    wobbled = [];
    const P = world.player;
    if (P.alive && state.mode === "play" && !state.paused) {
      const rad = P.r * 0.85 + 3.5 + Math.min(P.r, 12) * 0.55;
      C.forNear(world, P.x, P.z, rad, (o) => {
        if (!C.canEat(P, o) || wobbled.length > 90) return;
        const d = hyp(o.x - P.x, o.z - P.z);
        const amt = 1 - Math.min(1, Math.max(0, (d - P.r * 0.85) / 3.5));
        if (amt > 0.05) { setWobble(o, amt, time); wobbled.push(o); dirty[o.kind] = 1; }
      });
    }
    for (let i = 0; i < dirty.length; i++) if (dirty[i] && meshes[i]) meshes[i].instanceMatrix.needsUpdate = true;
    // puting beliung
    const pix = renderer.getPixelRatio() * (window.innerHeight || 720) * 0.5;
    for (let i = 0; i < 4; i++) {
      const T = world.tornadoes[i], v = tviz[i];
      v.fade += ((T.alive ? 1 : 0) - v.fade) * Math.min(1, dt * (T.alive ? 2 : 4));
      v.g.visible = v.fade > 0.02;
      if (!v.g.visible) continue;
      const H = C.heightFor(T.r);
      v.g.position.set(T.x, Math.max(C.WATER_Y, C.groundHeight(world, T.x, T.z)), T.z);
      const flash = T.player && T.inv > 0 ? (0.55 + 0.45 * Math.sin(time * 18)) : 1;
      const mats = v.mats;
      for (const m of [mats.outer, mats.inner, mats.ring, mats.debris]) {
        const u = m.uniforms;
        u.uTime.value = time; u.uR.value = T.r; u.uH.value = H; u.uSpin.value = T.spin; u.uLean.value.set(T.lean[0], T.lean[1]);
        u.uOpacity.value = v.fade * flash; u.uPix.value = pix;
      }
      mats.ring.uniforms.uR.value = T.r * 2.3;
      mats.debris.uniforms.uSize.value = 0.55;
      if (v.safe) {
        const s = T.r;
        v.outer.scale.set(s, H, s); v.inner.scale.set(s * 0.62, H, s * 0.62);
        v.outer.material.opacity = 0.35 * v.fade; v.inner.material.opacity = 0.25 * v.fade;
      }
      v.sh.scale.set(T.r * 4, 1, T.r * 4);
      v.sh.material.opacity = 0.45 * v.fade;
      if (v.marker) {
        const s = T.r * 1.05 + 0.5;
        v.marker.scale.set(s, 1, s);
        v.marker.visible = state.mode === "play";
        v.marker.material.opacity = 0.45 + 0.25 * Math.sin(time * 4);
      }
    }
    waterU.uTime.value = time;
    clouds.rotation.y += dt * 0.004;
  }
  let visLifting = [];

  // ---------- putaran utama ----------
  const STEP = 1 / 60;
  let last = 0, acc = 0, clock = 0;
  function frame(now) {
    if (!last) last = now;
    let dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    const running = !(state.mode === "play" && state.paused);
    if (running) {
      acc += dt; clock += dt;
      let n = 0;
      const input = state.mode === "play" ? inputVec() : null;
      while (acc >= STEP && n < 6) { C.step(world, STEP, input); acc -= STEP; n++; }
      if (n === 6) acc = 0;
    }
    handleEvents();
    const dayT = state.mode === "play" || state.mode === "result" ? 1 - world.left / C.ROUND_TIME : 0.25;
    updateSky(dayT);
    updateCamera(running ? dt : 0);
    updateVisuals(running ? dt : 0, clock);
    updateHud(dt);
    updateAudio();
    renderer.render(scene, camera);
    // kualitas otomatis: turun bila lambat
    if (qAuto && running && state.mode === "play") {
      perf.warm -= dt;
      if (perf.warm <= 0) {
        perf.sum += dt; perf.n++;
        if (perf.sum >= 3) {
          const avg = perf.sum / perf.n;
          if (avg > 0.038 && quality > 0) { quality--; applyQuality(); perf.warm = 3; }
          perf.sum = 0; perf.n = 0;
        }
      }
    }
    if (!TEST) requestAnimationFrame(frame);
  }

  soundLabels();
  showBest();
  applyQuality();
  updateSky(0.25);
  if (TEST) {
    TEST.hooks = {
      frame, get world() { return world; }, state, get quality() { return quality; }, get qAuto() { return qAuto; },
      enterSafe, get safe() { return safeMode; }, audio, meshes, tviz, keys, joy, inputVec, startGame, endGame, toMenu
    };
  } else requestAnimationFrame(frame);
})();
