// Tampilan 3D Biliar Landak (three.js). Dibundel oleh build.mjs lalu disisipkan ke index.html,
// jadi game tetap satu file HTML. Fisika dan aturan tetap di BiliarCore (2D di bidang meja);
// berkas ini hanya menggambar: x meja -> X dunia, y meja -> Z dunia, tinggi bola = R.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Color, Fog, HemisphereLight, DirectionalLight, PointLight,
  Mesh, Group, InstancedMesh, Object3D, Quaternion, Vector3, Sprite, SpriteMaterial,
  PlaneGeometry, SphereGeometry, CylinderGeometry, ConeGeometry, TorusGeometry, RingGeometry, CircleGeometry,
  IcosahedronGeometry, Float32BufferAttribute,
  MeshStandardMaterial, MeshBasicMaterial, CanvasTexture, RepeatWrapping, SRGBColorSpace,
  PCFSoftShadowMap, ACESFilmicToneMapping, DynamicDrawUsage
} from "../vendor/three.module.min.js";

// opts.renderer hanya untuk uji di node (pengganti WebGLRenderer).
export function createRenderer3D(canvas, C, opts) {
  var renderer;
  try {
    renderer = opts && opts.renderer ? opts.renderer : new WebGLRenderer({ canvas: canvas, antialias: true, powerPreference: "high-performance" });
  } catch (e) {
    return null;
  }
  if (!renderer || !renderer.getContext()) return null;

  var W = C.W, H = C.H, R = C.R, F = C.FRAME, POCKETS = C.POCKETS;
  var rng = C.mulberry32(777);
  var maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;

  var scene = new Scene();
  scene.background = new Color(0x0e2115);
  scene.fog = new Fog(0x0e2115, 1500, 3400);
  var camera = new PerspectiveCamera(36, 1, 20, 6000);
  var view = { w: 1, h: 1, landscape: false };

  function X(x) { return x - W / 2; }
  function Z(y) { return y - H / 2; }

  // ---------- Cahaya ----------
  scene.add(new HemisphereLight(0xe6f7d2, 0x2b1b0d, 1.05));
  var sun = new DirectionalLight(0xfff0d4, 2.3);
  sun.position.set(-320, 950, 260);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  var sc = sun.shadow.camera;
  sc.left = -700; sc.right = 700; sc.top = 700; sc.bottom = -700; sc.near = 200; sc.far = 2200;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.8;
  scene.add(sun, sun.target);

  // ---------- Tekstur dari canvas ----------
  function canvasTex(w, h, draw, repeat) {
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    draw(c.getContext("2d"), w, h);
    var t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = maxAniso;
    if (repeat) { t.wrapS = t.wrapT = RepeatWrapping; }
    return t;
  }

  var M = F + 34; // batas lumut di luar garis bantalan
  var PW = W + 2 * M, PH = H + 2 * M;
  var mossTex = canvasTex(768, Math.round(768 * PH / PW), function (g, cw, ch) {
    var k = cw / PW;
    g.setTransform(k, 0, 0, k, M * k, M * k);
    var mg = g.createRadialGradient(W / 2, H * 0.45, 40, W / 2, H / 2, H * 0.72);
    mg.addColorStop(0, "#67a247"); mg.addColorStop(0.6, "#4a8536"); mg.addColorStop(1, "#2f5e26");
    g.fillStyle = mg; g.fillRect(-M, -M, PW, PH);
    var greens = ["#78b651", "#3d7430", "#8cc95d", "#335f29", "#5a9440", "#a0d06a"];
    var i, l;
    for (i = 0; i < 2600; i++) {
      g.globalAlpha = 0.12 + rng() * 0.28;
      g.fillStyle = greens[(rng() * greens.length) | 0];
      g.beginPath(); g.arc(-M + rng() * PW, -M + rng() * PH, 0.8 + rng() * 3.2, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 0.4;
    for (i = 0; i < 90; i++) {
      var cx = rng() * W, cy = rng() * H;
      g.fillStyle = rng() < 0.5 ? "#95d063" : "#7fbf56";
      for (l = 0; l < 3; l++) {
        var a = l * 2.094 + rng();
        g.beginPath(); g.arc(cx + Math.cos(a) * 3, cy + Math.sin(a) * 3, 2.5, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 0.85;
    for (i = 0; i < 34; i++) {
      var fx, fy;
      if (rng() < 0.5) { fx = rng() < 0.5 ? 10 + rng() * 40 : W - 10 - rng() * 40; fy = 60 + rng() * (H - 120); }
      else { fx = 60 + rng() * (W - 120); fy = rng() < 0.5 ? 10 + rng() * 34 : H - 10 - rng() * 34; }
      g.fillStyle = rng() < 0.5 ? "#fff6d8" : "#ffe27a";
      for (l = 0; l < 5; l++) { var pa = l * 1.2566; g.beginPath(); g.arc(fx + Math.cos(pa) * 2.1, fy + Math.sin(pa) * 2.1, 1.5, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = "#e0a020"; g.beginPath(); g.arc(fx, fy, 1.1, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
    // Titik awal landak.
    g.strokeStyle = "rgba(255,255,230,0.22)"; g.lineWidth = 2;
    g.beginPath(); g.arc(C.HEAD.x, C.HEAD.y, 6, 0, Math.PI * 2); g.stroke();
    g.setLineDash([3, 7]); g.beginPath(); g.moveTo(22, C.HEAD.y); g.lineTo(W - 22, C.HEAD.y); g.stroke(); g.setLineDash([]);
    // Pinggir lumut memudar ke serasah daun.
    var fade = 30;
    var edges = [[-M, -M, PW, fade, 0, -M, 0, -M + fade], [-M, H + M - fade, PW, fade, 0, H + M, 0, H + M - fade],
      [-M, -M, fade, PH, -M, 0, -M + fade, 0], [W + M - fade, -M, fade, PH, W + M, 0, W + M - fade, 0]];
    for (i = 0; i < 4; i++) {
      var e = edges[i], gr = g.createLinearGradient(e[4], e[5], e[6], e[7]);
      gr.addColorStop(0, "rgba(54,41,26,1)"); gr.addColorStop(1, "rgba(54,41,26,0)");
      g.fillStyle = gr; g.fillRect(e[0], e[1], e[2], e[3]);
    }
    // Liang: gundukan tanah dan lubang gelap.
    for (i = 0; i < POCKETS.length; i++) {
      var p = POCKETS[i];
      var dg = g.createRadialGradient(p.x, p.y, p.r * 0.7, p.x, p.y, p.r + 18);
      dg.addColorStop(0, "#7a5230"); dg.addColorStop(0.65, "#5e3d22"); dg.addColorStop(1, "rgba(94,61,34,0)");
      g.fillStyle = dg; g.beginPath(); g.arc(p.x, p.y, p.r + 18, 0, Math.PI * 2); g.fill();
      var hg = g.createRadialGradient(p.x + 2, p.y + 3, 2, p.x, p.y, p.r - 1);
      hg.addColorStop(0, "#020101"); hg.addColorStop(0.75, "#140b06"); hg.addColorStop(1, "#33200f");
      g.fillStyle = hg; g.beginPath(); g.arc(p.x, p.y, p.r - 1, 0, Math.PI * 2); g.fill();
    }
  });

  var litterTex = canvasTex(512, 512, function (g, w, h) {
    g.fillStyle = "#35291a"; g.fillRect(0, 0, w, h);
    var cols = ["#5a3d1f", "#7a4f22", "#4a3a1c", "#6b5a2a", "#2e2414", "#8a5a2a", "#3f4a22"];
    for (var i = 0; i < 520; i++) {
      g.save();
      g.translate(rng() * w, rng() * h); g.rotate(rng() * Math.PI);
      g.globalAlpha = 0.5 + rng() * 0.5;
      g.fillStyle = cols[(rng() * cols.length) | 0];
      g.beginPath(); g.ellipse(0, 0, 4 + rng() * 9, 2 + rng() * 4, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    g.globalAlpha = 0.6; g.strokeStyle = "#1f170c"; g.lineWidth = 1.5;
    for (i = 0; i < 40; i++) {
      var x = rng() * w, y = rng() * h, a = rng() * Math.PI, L = 10 + rng() * 30;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke();
    }
    g.globalAlpha = 1;
  }, true);
  litterTex.repeat.set(14, 14);

  function barkTexture() {
    return canvasTex(256, 256, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, "#5c3a1d"); gr.addColorStop(0.5, "#7b4f2a"); gr.addColorStop(1, "#5c3a1d");
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = "rgba(30,17,7,0.7)"; g.lineCap = "round";
      for (var i = 0; i < 70; i++) {
        var x = rng() * w, y = rng() * h, L = 20 + rng() * 70;
        g.lineWidth = 1 + rng() * 3;
        g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + (rng() - 0.5) * 8, y + L / 3, x + (rng() - 0.5) * 8, y + L * 2 / 3, x + (rng() - 0.5) * 6, y + L); g.stroke();
      }
      g.fillStyle = "rgba(150,110,70,0.25)";
      for (i = 0; i < 50; i++) g.fillRect(rng() * w, rng() * h, 2 + rng() * 4, 6 + rng() * 16);
      g.fillStyle = "rgba(110,170,70,0.45)";
      for (i = 0; i < 26; i++) { g.beginPath(); g.arc(rng() * w, rng() * h, 3 + rng() * 7, 0, Math.PI * 2); g.fill(); }
    }, true);
  }
  var ringTex = canvasTex(128, 128, function (g, w) {
    var c = w / 2;
    g.fillStyle = "#3a2312"; g.fillRect(0, 0, w, w);
    g.fillStyle = "#d9ad72"; g.beginPath(); g.arc(c, c, c - 7, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(125,78,34,0.6)"; g.lineWidth = 2;
    for (var k = 1; k <= 7; k++) { g.beginPath(); g.arc(c + 1, c - 1, (c - 9) * k / 7.5, 0, Math.PI * 2); g.stroke(); }
    g.strokeStyle = "rgba(90,50,20,0.5)"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(c, c); g.lineTo(c + 30, c - 40); g.stroke();
  });

  // ---------- Tanah, lumut, batang kayu ----------
  var ground = new Mesh(new PlaneGeometry(6000, 6000), new MeshStandardMaterial({ map: litterTex, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.6; ground.receiveShadow = true;
  scene.add(ground);
  var moss = new Mesh(new PlaneGeometry(PW, PH), new MeshStandardMaterial({ map: mossTex, roughness: 0.96 }));
  moss.rotation.x = -Math.PI / 2; moss.receiveShadow = true;
  scene.add(moss);

  var LR = 20;
  var ringMat = new MeshStandardMaterial({ map: ringTex, roughness: 0.9 });
  C.SEGS.forEach(function (sg) {
    var ax = sg[0], ay = sg[1], bx = sg[2], by = sg[3], nx = sg[4], ny = sg[5];
    var len = Math.hypot(bx - ax, by - ay) + 10;
    var bt = barkTexture();
    bt.repeat.set(2, Math.max(1, len / 140));
    var side = new MeshStandardMaterial({ map: bt, roughness: 0.95 });
    var log = new Mesh(new CylinderGeometry(LR, LR * 0.97, len, 26, 1), [side, ringMat, ringMat]);
    var cx = (ax + bx) / 2 - nx * LR, cy = (ay + by) / 2 - ny * LR;
    log.position.set(X(cx), LR * 0.78, Z(cy));
    if (ny !== 0) log.rotation.z = Math.PI / 2; else log.rotation.x = Math.PI / 2;
    log.castShadow = true; log.receiveShadow = true;
    scene.add(log);
  });
  var stumpSide = new MeshStandardMaterial({ map: barkTexture(), roughness: 0.95 });
  [[-60, -60], [W + 60, -60], [-60, H + 60], [W + 60, H + 60]].forEach(function (p) {
    var s = new Mesh(new CylinderGeometry(25, 29, 38, 22, 1), [stumpSide, ringMat, ringMat]);
    s.position.set(X(p[0]), 19, Z(p[1]));
    s.rotation.y = rng() * Math.PI;
    s.castShadow = true; s.receiveShadow = true;
    scene.add(s);
  });
  // Gundukan tanah di bibir liang.
  var dirtMat = new MeshStandardMaterial({ color: 0x6a4527, roughness: 1 });
  POCKETS.forEach(function (p) {
    var t = new Mesh(new TorusGeometry(p.r + 5, 7, 8, 30), dirtMat);
    t.rotation.x = -Math.PI / 2; t.scale.z = 0.5;
    t.position.set(X(p.x), 0, Z(p.y));
    t.receiveShadow = true;
    scene.add(t);
  });

  // Hiasan di luar bingkai: jamur, semak, rumput.
  var capMat = new MeshStandardMaterial({ color: 0xc8402e, roughness: 0.6 });
  var stemMat = new MeshStandardMaterial({ color: 0xf1e6cc, roughness: 0.8 });
  var capGeo = new SphereGeometry(8, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), stemGeo = new CylinderGeometry(2.6, 3.2, 12, 8);
  var bushGeo = new IcosahedronGeometry(1, 1);
  var bushMats = [0x2f5a25, 0x3a6b2c, 0x264a1f].map(function (c) { return new MeshStandardMaterial({ color: c, roughness: 1, flatShading: true }); });
  var tuftGeo = new ConeGeometry(3, 16, 5), tuftMat = new MeshStandardMaterial({ color: 0x5c9a3c, roughness: 1, flatShading: true });
  function outside(minD, maxD) {
    for (;;) {
      var x = -maxD + rng() * (W + 2 * maxD), y = -maxD + rng() * (H + 2 * maxD);
      var dx = x < 0 ? -x : (x > W ? x - W : 0), dy = y < 0 ? -y : (y > H ? y - H : 0);
      var d = Math.max(dx, dy);
      if (d > minD && d < maxD) return [x, y];
    }
  }
  for (var i = 0; i < 9; i++) {
    var q = outside(F + 30, F + 80), mush = new Group();
    var st = new Mesh(stemGeo, stemMat); st.position.y = 6;
    var cp = new Mesh(capGeo, capMat); cp.position.y = 11;
    mush.add(st, cp); mush.position.set(X(q[0]), 0, Z(q[1]));
    var ms = 0.7 + rng() * 0.8; mush.scale.set(ms, ms, ms);
    st.castShadow = cp.castShadow = true;
    scene.add(mush);
  }
  for (i = 0; i < 26; i++) {
    q = outside(F + 90, F + 520);
    var b = new Mesh(bushGeo, bushMats[i % 3]);
    var bs = 30 + rng() * 60;
    b.scale.set(bs, bs * (0.6 + rng() * 0.3), bs);
    b.position.set(X(q[0]), bs * 0.3, Z(q[1]));
    b.castShadow = true;
    scene.add(b);
  }
  var tufts = new InstancedMesh(tuftGeo, tuftMat, 120), dummy = new Object3D();
  for (i = 0; i < 120; i++) {
    q = outside(F + 22, F + 160);
    dummy.position.set(X(q[0]), 6, Z(q[1]));
    dummy.rotation.set((rng() - 0.5) * 0.5, rng() * 3, (rng() - 0.5) * 0.5);
    var ts = 0.6 + rng() * 0.9; dummy.scale.set(ts, ts, ts);
    dummy.updateMatrix(); tufts.setMatrixAt(i, dummy.matrix);
  }
  scene.add(tufts);

  // ---------- Bola ----------
  function fib(n, i) {
    var y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), phi = i * 2.399963;
    return new Vector3(Math.cos(phi) * r, y, Math.sin(phi) * r);
  }
  var UP = new Vector3(0, 1, 0);

  function gradientCone(r, h, c0, c1) {
    var geo = new ConeGeometry(r, h, 6, 1), pos = geo.attributes.position, cols = [];
    var a = new Color(c0), b = new Color(c1);
    for (var k = 0; k < pos.count; k++) {
      var t = (pos.getY(k) + h / 2) / h, c = a.clone().lerp(b, t);
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new Float32BufferAttribute(cols, 3));
    return geo;
  }
  var spikeGeo = gradientCone(2.2, 10, 0x2a190b, 0xd8b88c);
  var spikeMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  var hogMats = {
    body: new MeshStandardMaterial({ color: 0x4a2f18, roughness: 0.95 }),
    face: new MeshStandardMaterial({ color: 0xe2c197, roughness: 0.85 }),
    dark: new MeshStandardMaterial({ color: 0x120a05, roughness: 0.25 }),
    pink: new MeshStandardMaterial({ color: 0xf0a8a0, roughness: 0.7 })
  };
  function makeHog() {
    var inner = new Group();
    var body = new Mesh(new SphereGeometry(R * 0.8, 24, 18), hogMats.body);
    inner.add(body);
    var face = new Vector3(1, 0, 0), list = [];
    for (var k = 0; k < 110; k++) {
      var d = fib(110, k);
      if (d.dot(face) > 0.45) continue;
      list.push(d);
    }
    var spikes = new InstancedMesh(spikeGeo, spikeMat, list.length), o = new Object3D();
    list.forEach(function (d, k) {
      var dir = d.clone().addScaledVector(face, -0.3).normalize();
      o.position.copy(d).multiplyScalar(R * 0.74);
      o.quaternion.setFromUnitVectors(UP, dir);
      o.updateMatrix(); spikes.setMatrixAt(k, o.matrix);
    });
    inner.add(spikes);
    var f = new Mesh(new SphereGeometry(R * 0.56, 18, 14), hogMats.face);
    f.position.set(R * 0.42, -1, 0); f.scale.set(0.82, 0.9, 1);
    var snout = new Mesh(new SphereGeometry(4.2, 12, 10), hogMats.face); snout.position.set(R * 0.9, -1.5, 0);
    var nose = new Mesh(new SphereGeometry(2.3, 10, 8), hogMats.dark); nose.position.set(R * 1.15, -1, 0);
    var e1 = new Mesh(new SphereGeometry(1.7, 10, 8), hogMats.dark); e1.position.set(R * 0.78, 3.6, 4.6);
    var e2 = e1.clone(); e2.position.z = -4.6;
    var ear1 = new Mesh(new SphereGeometry(2.4, 10, 8), hogMats.pink); ear1.position.set(R * 0.42, 6.5, 7.5);
    var ear2 = ear1.clone(); ear2.position.z = -7.5;
    inner.add(f, snout, nose, e1, e2, ear1, ear2);
    inner.traverse(function (m) { if (m.isMesh) m.castShadow = true; });
    return inner;
  }

  var drupGeo = new SphereGeometry(4.4, 10, 8);
  var berryMats = {
    red: new MeshStandardMaterial({ color: 0xd42a45, roughness: 0.38 }),
    redCore: new MeshStandardMaterial({ color: 0x6e0c1c, roughness: 0.8 }),
    black: new MeshStandardMaterial({ color: 0x2c1139, roughness: 0.22, metalness: 0.05 }),
    blackCore: new MeshStandardMaterial({ color: 0x120617, roughness: 0.8 }),
    blue: new MeshStandardMaterial({ color: 0x4668c8, roughness: 0.62 }),
    crown: new MeshStandardMaterial({ color: 0x1b2450, roughness: 0.8 })
  };
  var drupMatrices = (function () {
    var n = 36, arr = [], o = new Object3D();
    for (var k = 0; k < n; k++) {
      o.position.copy(fib(n, k)).multiplyScalar(R - 4.4);
      o.updateMatrix(); arr.push(o.matrix.clone());
    }
    return arr;
  })();
  var coreGeo = new SphereGeometry(R - 3.6, 16, 12), blueGeo = new SphereGeometry(R, 28, 20);
  var crownCone = new ConeGeometry(1.6, 5, 4), crownDisc = new CircleGeometry(3.6, 12);
  function makeBerry(type) {
    var inner = new Group();
    if (type === "blue") {
      var s = new Mesh(blueGeo, berryMats.blue); s.castShadow = true; inner.add(s);
      var disc = new Mesh(crownDisc, berryMats.crown); disc.rotation.x = -Math.PI / 2; disc.position.y = R - 0.35; inner.add(disc);
      for (var k = 0; k < 5; k++) {
        var a = k / 5 * Math.PI * 2, c = new Mesh(crownCone, berryMats.crown);
        var dir = new Vector3(Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8).normalize();
        c.position.set(Math.cos(a) * 3.4, R + 0.6, Math.sin(a) * 3.4);
        c.quaternion.setFromUnitVectors(UP, dir);
        inner.add(c);
      }
    } else {
      var core = new Mesh(coreGeo, type === "red" ? berryMats.redCore : berryMats.blackCore);
      var dr = new InstancedMesh(drupGeo, type === "red" ? berryMats.red : berryMats.black, drupMatrices.length);
      drupMatrices.forEach(function (m, k) { dr.setMatrixAt(k, m); });
      dr.castShadow = true;
      inner.add(core, dr);
    }
    inner.rotation.set(rng() * 6, rng() * 6, rng() * 6);
    return inner;
  }

  var ballObjs = {};
  function ballObj(b) {
    var key = b.id + ":" + b.type, o = ballObjs[key];
    if (!o) {
      o = new Group();
      var inner = b.kind === "hog" ? makeHog() : makeBerry(b.type);
      o.add(inner);
      o.userData = { inner: inner, lx: null, lz: null, hog: b.kind === "hog" };
      scene.add(o);
      ballObjs[key] = o;
    }
    return o;
  }

  // ---------- Liang emas dan tikus tanah ----------
  var goldGroup = new Group();
  var goldMat = new MeshStandardMaterial({ color: 0xffd54a, emissive: 0xffb300, emissiveIntensity: 0.8, roughness: 0.3, metalness: 0.6 });
  var goldRing = new Mesh(new TorusGeometry(1, 0.08, 10, 48), goldMat);
  goldRing.rotation.x = -Math.PI / 2;
  goldGroup.add(goldRing);
  var goldLight = new PointLight(0xffc84a, 0, 220, 2);
  goldLight.position.y = 34;
  goldGroup.add(goldLight);
  var sparkGeo = new SphereGeometry(1.6, 8, 6), sparkMat = new MeshBasicMaterial({ color: 0xfff1a8 });
  var sparks = [];
  for (i = 0; i < 7; i++) { var sp = new Mesh(sparkGeo, sparkMat); goldGroup.add(sp); sparks.push(sp); }
  var x2Tex = canvasTex(128, 64, function (g) {
    g.font = "900 46px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    g.lineWidth = 8; g.strokeStyle = "rgba(40,25,0,0.85)"; g.strokeText("×2", 64, 34);
    g.fillStyle = "#ffd54a"; g.fillText("×2", 64, 34);
  });
  var x2 = new Sprite(new SpriteMaterial({ map: x2Tex, depthTest: false, transparent: true }));
  x2.scale.set(46, 23, 1); x2.renderOrder = 5;
  goldGroup.add(x2);
  scene.add(goldGroup);

  var mole = new Group(), moleInner = new Group();
  (function () {
    var fur = new MeshStandardMaterial({ color: 0x5e4d46, roughness: 0.95 });
    var fur2 = new MeshStandardMaterial({ color: 0x7d6a61, roughness: 0.95 });
    var body = new Mesh(new SphereGeometry(16, 20, 16), fur); body.scale.set(1, 1.15, 1);
    var snout = new Mesh(new SphereGeometry(7.5, 14, 10), fur2); snout.position.set(13, 4, 0);
    var nose = new Mesh(new SphereGeometry(4, 12, 10), hogMats.pink); nose.position.set(19.5, 5, 0);
    var e1 = new Mesh(new SphereGeometry(1.8, 8, 6), hogMats.dark); e1.position.set(10, 11, 6);
    var e2 = e1.clone(); e2.position.z = -6;
    var clawMat = new MeshStandardMaterial({ color: 0xf2d2c2, roughness: 0.7 });
    var c1 = new Mesh(new SphereGeometry(5.5, 10, 8), clawMat); c1.scale.set(1.2, 0.5, 0.9); c1.position.set(12, -6, 12);
    var c2 = c1.clone(); c2.position.z = -12;
    moleInner.add(body, snout, nose, e1, e2, c1, c2);
    moleInner.traverse(function (m) { if (m.isMesh) m.castShadow = true; });
  })();
  mole.add(moleInner); mole.visible = false;
  scene.add(mole);

  // ---------- Garis bidik ----------
  var dotGeo = new CircleGeometry(2.8, 10); dotGeo.rotateX(-Math.PI / 2);
  function dotLine(color, n, opacity) {
    var m = new InstancedMesh(dotGeo, new MeshBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false }), n);
    m.instanceMatrix.setUsage(DynamicDrawUsage); m.count = 0; m.renderOrder = 2; m.frustumCulled = false;
    scene.add(m);
    return m;
  }
  var aimDots = dotLine(0xffffff, 90, 0.92), tgtDots = dotLine(0xffd54a, 24, 0.95), refDots = dotLine(0xffffff, 12, 0.45);
  function flat(geo) { geo.rotateX(-Math.PI / 2); return geo; }
  var ghost = new Mesh(flat(new RingGeometry(R - 1.8, R + 0.8, 40)), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false }));
  ghost.renderOrder = 2; scene.add(ghost);
  var powerBg = new Mesh(flat(new RingGeometry(R + 9, R + 14, 56)), new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
  powerBg.renderOrder = 2; scene.add(powerBg);
  var powerMat = new MeshBasicMaterial({ color: 0x9be36b, transparent: true, opacity: 0.95, depthWrite: false });
  var powerRing = new Mesh(flat(new RingGeometry(R + 9, R + 14, 56, 1, 0, 0.01)), powerMat);
  powerRing.renderOrder = 3; scene.add(powerRing);
  var lastPower = -1;
  var halo = new Mesh(flat(new RingGeometry(R + 7, R + 9.5, 48)), new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }));
  halo.renderOrder = 2; scene.add(halo);

  function placeDots(mesh, x0, y0, x1, y1, spacing, offset, maxN) {
    var dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), n = 0;
    if (L > 1) {
      var ux = dx / L, uy = dy / L;
      for (var s = offset; s < L && n < maxN; s += spacing) {
        dummy.position.set(X(x0 + ux * s), 0.9, Z(y0 + uy * s));
        dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
        dummy.updateMatrix(); mesh.setMatrixAt(n++, dummy.matrix);
      }
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
  }
  function powerColor(p) { return p < 0.5 ? new Color((120 + 270 * p) / 255, 220 / 255, 90 / 255) : new Color(1, (220 - 260 * (p - 0.5)) / 255, 80 / 255); }

  // ---------- Kamera ----------
  var tmp = new Vector3();
  function fitCamera() {
    var aspect = view.w / view.h;
    camera.aspect = aspect;
    view.landscape = aspect > 1.15;
    camera.fov = view.landscape ? 34 : 38;
    camera.updateProjectionMatrix();
    var pitch = view.landscape ? 0.95 : 1.02;
    var dir = view.landscape ? new Vector3(Math.cos(pitch), Math.sin(pitch), 0) : new Vector3(0, Math.sin(pitch), Math.cos(pitch));
    var target = new Vector3(0, 0, view.landscape ? 0 : 24);
    var ex = W / 2 + F + 8, ez = H / 2 + F + 8, pts = [];
    [-1, 1].forEach(function (sx) { [-1, 1].forEach(function (sz) { [0, 40].forEach(function (y) { pts.push(new Vector3(sx * ex, y, sz * ez)); }); }); });
    var lo = 300, hi = 9000;
    for (var it = 0; it < 30; it++) {
      var d = (lo + hi) / 2;
      camera.position.copy(target).addScaledVector(dir, d);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      var ok = pts.every(function (p) { tmp.copy(p).project(camera); return Math.abs(tmp.x) <= 0.97 && Math.abs(tmp.y) <= 0.96; });
      if (ok) hi = d; else lo = d;
    }
    camera.position.copy(target).addScaledVector(dir, hi);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    scene.fog.near = hi * 1.2; scene.fog.far = hi * 2.8;
  }

  function toScreen(x, y, h) {
    tmp.set(X(x), h == null ? R : h, Z(y)).project(camera);
    return { x: (tmp.x + 1) / 2 * view.w, y: (1 - tmp.y) / 2 * view.h };
  }

  // Ubah tarikan jari di layar (piksel CSS) menjadi arah di bidang meja, di sekitar titik (hx, hy).
  function dragToTable(dx, dy, hx, hy) {
    var p0 = toScreen(hx, hy, R), px = toScreen(hx + 40, hy, R), pz = toScreen(hx, hy + 40, R);
    var a = (px.x - p0.x) / 40, b = (pz.x - p0.x) / 40, c = (px.y - p0.y) / 40, d = (pz.y - p0.y) / 40;
    var det = a * d - b * c;
    if (Math.abs(det) < 1e-9) return { x: dx, y: dy };
    return { x: (d * dx - b * dy) / det, y: (-c * dx + a * dy) / det };
  }

  function resize(w, h, dpr) {
    view.w = Math.max(1, w); view.h = Math.max(1, h);
    renderer.setPixelRatio(Math.min(dpr || 1, 2));
    renderer.setSize(view.w, view.h, false);
    fitCamera();
  }

  // ---------- Gambar satu bingkai ----------
  var qTmp = new Quaternion(), qYaw = new Quaternion(), axis = new Vector3();
  function render(st) {
    var t = st.time, game = st.game, i, b;
    var sinkMap = {};
    (st.sinks || []).forEach(function (s) { sinkMap[s.id] = s; });
    var seen = {};
    if (game) {
      for (i = 0; i < game.balls.length; i++) {
        b = game.balls[i];
        var o = ballObj(b), ud = o.userData, key = b.id + ":" + b.type;
        seen[key] = true;
        var x, y, h = R, s = sinkMap[b.id];
        if (b.alive) { x = b.x; y = b.y; o.visible = true; }
        else if (s) {
          var p = POCKETS[s.pocket], k = Math.min(1, s.k * 1.5);
          x = s.x + (p.x - s.x) * k; y = s.y + (p.y - s.y) * k; h = R - s.k * s.k * R * 2.8;
          o.visible = true;
        } else { o.visible = false; ud.lx = null; continue; }
        var wx = X(x), wz = Z(y);
        if (ud.lx !== null) {
          var ddx = wx - ud.lx, ddz = wz - ud.lz, dist = Math.hypot(ddx, ddz);
          if (dist > 0.01 && dist < 80) {
            axis.set(ddz, 0, -ddx).normalize();
            qTmp.setFromAxisAngle(axis, dist / R);
            ud.inner.quaternion.premultiply(qTmp);
          }
        }
        ud.lx = wx; ud.lz = wz;
        if (ud.hog && b.alive && b.vx === 0 && b.vy === 0 && st.hogFace != null) {
          qYaw.setFromAxisAngle(UP, -st.hogFace);
          ud.inner.quaternion.slerp(qYaw, 0.18);
        }
        o.position.set(wx, h, wz);
      }
    }
    for (var key2 in ballObjs) if (!seen[key2]) ballObjs[key2].visible = false;

    // Liang emas.
    var gp = POCKETS[st.gold || 0], pulse = 0.5 + 0.5 * Math.sin(t * 4);
    goldGroup.position.set(X(gp.x), 0, Z(gp.y));
    goldRing.scale.set(gp.r + 2, gp.r + 2, gp.r + 2);
    goldRing.position.y = 1.2;
    goldMat.emissiveIntensity = 0.6 + pulse * 0.9;
    goldLight.intensity = 1800 * (0.6 + pulse * 0.5);
    for (i = 0; i < sparks.length; i++) {
      var sa = t * 1.5 + i * (Math.PI * 2 / sparks.length), sr = gp.r + 10;
      sparks[i].position.set(Math.cos(sa) * sr, 6 + Math.abs(Math.sin(t * 3 + i)) * 14, Math.sin(sa) * sr);
    }
    var cxp = Math.max(40, Math.min(W - 40, gp.x)) - gp.x, cyp = Math.max(40, Math.min(H - 40, gp.y)) - gp.y;
    x2.position.set(cxp * 1.4, 44 + pulse * 4, cyp * 1.4);

    // Tikus tanah.
    if (st.mole) {
      var mp = POCKETS[st.mole.pocket], mt = st.mole.t, up;
      if (mt < 0.35) up = mt / 0.35; else if (mt < 0.95) up = 1; else up = Math.max(0, 1 - (mt - 0.95) / 0.3);
      mole.visible = up > 0.01;
      mole.position.set(X(mp.x), -30 + 36 * up + Math.sin(mt * 20) * 1.2 * up, Z(mp.y));
      mole.rotation.y = Math.atan2(-(H / 2 - mp.y), W / 2 - mp.x);
      moleInner.rotation.z = Math.sin(mt * 12) * 0.08;
    } else mole.visible = false;

    // Bidikan.
    var hog = game ? C.hogOf(game) : null, aim = st.aim;
    if (aim && hog && hog.alive) {
      var pv = aim.preview, off = (t * 40) % 16;
      placeDots(aimDots, hog.x, hog.y, pv.x, pv.y, 16, off + 10, 90);
      ghost.visible = true; ghost.position.set(X(pv.x), 0.8, Z(pv.y));
      if (pv.kind === "ball") {
        var L = 40 + 120 * aim.power;
        placeDots(tgtDots, pv.target.x, pv.target.y, pv.target.x + pv.ox * L, pv.target.y + pv.oy * L, 10, 4 + off * 0.6, 24);
        refDots.count = 0;
      } else {
        placeDots(refDots, pv.x, pv.y, pv.x + pv.rx * 80, pv.y + pv.ry * 80, 14, 6, 12);
        tgtDots.count = 0;
      }
      powerBg.visible = powerRing.visible = true;
      powerBg.position.set(X(hog.x), 0.7, Z(hog.y));
      powerRing.position.set(X(hog.x), 0.9, Z(hog.y));
      var pw = Math.max(0.01, aim.power);
      if (Math.abs(pw - lastPower) > 0.004) {
        powerRing.geometry.dispose();
        powerRing.geometry = flat(new RingGeometry(R + 9, R + 14, 56, 1, Math.PI / 2, Math.PI * 2 * pw));
        lastPower = pw;
      }
      powerMat.color.copy(powerColor(aim.power));
    } else {
      aimDots.count = tgtDots.count = refDots.count = 0;
      ghost.visible = powerBg.visible = powerRing.visible = false;
    }
    halo.visible = !!(st.idleHalo && hog && hog.alive);
    if (halo.visible) {
      halo.position.set(X(hog.x), 0.8, Z(hog.y));
      var hs = 1 + pulse * 0.12; halo.scale.set(hs, 1, hs);
      halo.material.opacity = 0.25 + 0.35 * pulse;
    }

    renderer.render(scene, camera);
  }

  return {
    resize: resize,
    render: render,
    toScreen: toScreen,
    dragToTable: dragToTable,
    isLandscape: function () { return view.landscape; },
    _test: { scene: scene, camera: camera, ballObjs: ballObjs, mole: mole, goldGroup: goldGroup, aimDots: aimDots }
  };
}
