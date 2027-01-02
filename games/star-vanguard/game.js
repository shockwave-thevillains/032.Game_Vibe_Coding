/*
 * Star Vanguard 3D — penembak antariksa 3D WebGL orisinal (three.js r188).
 * Tanpa bundler, kompatibel langsung dari disk (file://) maupun di iframe portal (?embed=1).
 */
(function (root) {
  "use strict";

  var THREE = root.THREE;
  var Core = root.StarVanguardCore;
  if (!THREE || !Core || typeof document === "undefined") return;

  // ---------------------------------------------------------------------------
  // Sintesis suara Web Audio (tanpa berkas audio luar)
  // ---------------------------------------------------------------------------
  function createSoundEngine() {
    var ctx = null;
    var enabled = false;

    function ensure() {
      if (!enabled) return null;
      if (!ctx) {
        var AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return null;
        try { ctx = new AC(); } catch (e) { return null; }
      }
      if (ctx.state === "suspended") {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function tone(f0, f1, dur, type, peak, delay) {
      var ac = ensure();
      if (!ac) return;
      var t = ac.currentTime + (delay || 0);
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(Math.max(30, f0), t);
      if (f1 !== f0) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
      }
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak || 0.09, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    function noise(dur, peak, filterFreq, delay) {
      var ac = ensure();
      if (!ac) return;
      var len = Math.max(1, Math.floor(ac.sampleRate * dur));
      var buf = ac.createBuffer(1, len, ac.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
      }
      var src = ac.createBufferSource();
      src.buffer = buf;
      var filter = ac.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(filterFreq || 650, ac.currentTime + (delay || 0));
      var gain = ac.createGain();
      gain.gain.setValueAtTime(peak || 0.14, ac.currentTime + (delay || 0));
      gain.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + (delay || 0) + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      src.start(ac.currentTime + (delay || 0));
    }

    return {
      setEnabled: function (v) { enabled = Boolean(v); if (enabled) ensure(); },
      laser: function (lv) {
        var base = lv >= 3 ? 980 : (lv === 2 ? 880 : 780);
        tone(base, 210, 0.08, "sawtooth", 0.045, 0);
      },
      hit: function () { tone(360, 180, 0.04, "square", 0.03, 0); },
      explode: function (big) {
        noise(big ? 0.42 : 0.2, big ? 0.18 : 0.1, big ? 480 : 760, 0);
        tone(big ? 115 : 170, 34, big ? 0.38 : 0.16, "sawtooth", big ? 0.1 : 0.06, 0);
      },
      bossExplode: function () {
        for (var i = 0; i < 4; i++) {
          noise(0.45, 0.18, 620 - i * 90, i * 0.14);
          tone(140 - i * 18, 28, 0.4, "sawtooth", 0.11, i * 0.14);
        }
      },
      roll: function () {
        noise(0.24, 0.07, 1400, 0);
        tone(220, 520, 0.18, "triangle", 0.06, 0);
      },
      emp: function () {
        noise(0.5, 0.2, 1800, 0);
        tone(640, 42, 0.55, "sine", 0.16, 0);
        tone(960, 66, 0.42, "triangle", 0.09, 0.04);
      },
      pickup: function () {
        tone(523.25, 659.25, 0.09, "triangle", 0.09, 0);
        tone(783.99, 1046.5, 0.14, "triangle", 0.09, 0.08);
      },
      shieldHit: function () {
        tone(190, 72, 0.2, "square", 0.11, 0);
        noise(0.14, 0.1, 900, 0);
      },
      waveClear: function () {
        tone(440, 440, 0.1, "triangle", 0.08, 0);
        tone(554.37, 554.37, 0.1, "triangle", 0.08, 0.09);
        tone(659.25, 659.25, 0.18, "triangle", 0.09, 0.18);
      },
      unlock: function () {
        tone(523.25, 523.25, 0.11, "triangle", 0.1, 0);
        tone(659.25, 659.25, 0.11, "triangle", 0.1, 0.09);
        tone(783.99, 783.99, 0.12, "triangle", 0.1, 0.18);
        tone(1046.5, 1046.5, 0.28, "triangle", 0.12, 0.27);
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Pembantu tekstur prosedural (tanpa gambar luar)
  // ---------------------------------------------------------------------------
  function makeGlowTexture(innerRgba, midRgba) {
    var c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    var g = c.getContext("2d");
    var grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, innerRgba);
    grad.addColorStop(0.45, midRgba);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    var tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  function hexNum(hex) {
    return parseInt(String(hex || "#ffffff").replace("#", ""), 16);
  }

  // ---------------------------------------------------------------------------
  // Pembuat mesh 3D low-poly orisinal
  // ---------------------------------------------------------------------------
  function buildPlayerMesh(shipDef) {
    var group = new THREE.Group();
    var hullMat = new THREE.MeshStandardMaterial({
      color: hexNum(shipDef.hull),
      roughness: 0.34,
      metalness: 0.48,
      flatShading: true
    });
    var accentMat = new THREE.MeshStandardMaterial({
      color: hexNum(shipDef.accent),
      roughness: 0.28,
      metalness: 0.55,
      flatShading: true
    });
    var trimMat = new THREE.MeshStandardMaterial({
      color: hexNum(shipDef.trim),
      roughness: 0.48,
      metalness: 0.65,
      flatShading: true
    });
    var canopyMat = new THREE.MeshStandardMaterial({
      color: hexNum(shipDef.canopy),
      emissive: hexNum(shipDef.glow),
      emissiveIntensity: 0.24,
      roughness: 0.14,
      metalness: 0.85,
      flatShading: true
    });
    var flameMat = new THREE.MeshBasicMaterial({
      color: hexNum(shipDef.glow),
      transparent: true,
      opacity: 0.88
    });

    // Badan inti mengarah ke -Z
    var nose = new THREE.Mesh(new THREE.ConeGeometry(0.62, 3.0, 5), hullMat);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 0.05, -0.7);
    nose.scale.set(1.1, 1.0, 0.68);
    group.add(nose);

    var core = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.52, 1.75), hullMat);
    core.position.set(0, 0, 0.85);
    group.add(core);

    var canopy = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), canopyMat);
    canopy.scale.set(0.95, 0.68, 1.9);
    canopy.position.set(0, 0.38, -0.15);
    group.add(canopy);

    if (shipDef.id === "solaris") {
      // Sayap menyapu ke depan
      var fWingShape = new THREE.Shape();
      fWingShape.moveTo(0.45, 0.6);
      fWingShape.lineTo(2.75, -0.65);
      fWingShape.lineTo(2.2, -1.25);
      fWingShape.lineTo(0.5, -0.5);
      fWingShape.closePath();
      var fWingGeo = new THREE.ExtrudeGeometry(fWingShape, { depth: 0.14, bevelEnabled: false });
      fWingGeo.rotateX(Math.PI / 2);
      var rw = new THREE.Mesh(fWingGeo, accentMat);
      rw.position.set(0, 0.04, 0.45);
      group.add(rw);
      var lw = rw.clone();
      lw.scale.x = -1;
      group.add(lw);
    } else if (shipDef.id === "phantom") {
      // Sayap delta siluman
      var dShape = new THREE.Shape();
      dShape.moveTo(0, -1.6);
      dShape.lineTo(2.65, 1.1);
      dShape.lineTo(0.85, 1.35);
      dShape.lineTo(0, 0.7);
      dShape.lineTo(-0.85, 1.35);
      dShape.lineTo(-2.65, 1.1);
      dShape.closePath();
      var dGeo = new THREE.ExtrudeGeometry(dShape, { depth: 0.16, bevelEnabled: false });
      dGeo.rotateX(Math.PI / 2);
      var delta = new THREE.Mesh(dGeo, hullMat);
      delta.position.set(0, 0.02, 0.3);
      group.add(delta);

      var strip = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 0.18), accentMat);
      strip.position.set(0, 0.08, 1.05);
      group.add(strip);
    } else {
      // Vanguard Mk-I: sayap klasik menyapu belakang
      var vShape = new THREE.Shape();
      vShape.moveTo(0.42, -0.45);
      vShape.lineTo(2.75, 1.05);
      vShape.lineTo(2.55, 1.48);
      vShape.lineTo(0.48, 0.88);
      vShape.closePath();
      var vGeo = new THREE.ExtrudeGeometry(vShape, { depth: 0.15, bevelEnabled: false });
      vGeo.rotateX(Math.PI / 2);
      var vR = new THREE.Mesh(vGeo, accentMat);
      vR.position.set(0, 0.02, 0.35);
      group.add(vR);
      var vL = vR.clone();
      vL.scale.x = -1;
      group.add(vL);
    }

    // Sirip ekor kembar
    var finGeo = new THREE.BoxGeometry(0.12, 0.72, 0.92);
    var finL = new THREE.Mesh(finGeo, accentMat);
    finL.position.set(-0.72, 0.42, 1.25);
    finL.rotation.z = 0.32;
    var finR = finL.clone();
    finR.position.x = 0.72;
    finR.rotation.z = -0.32;
    group.add(finL, finR);

    // Pod meriam sayap
    var podGeo = new THREE.CylinderGeometry(0.11, 0.14, 1.4, 6);
    podGeo.rotateX(Math.PI / 2);
    var podL = new THREE.Mesh(podGeo, trimMat);
    podL.position.set(-1.35, -0.08, 0.25);
    var podR = podL.clone();
    podR.position.x = 1.35;
    group.add(podL, podR);

    // Mesin kembar & api ion
    var engGeo = new THREE.CylinderGeometry(0.24, 0.28, 0.6, 8);
    engGeo.rotateX(Math.PI / 2);
    var engL = new THREE.Mesh(engGeo, trimMat);
    engL.position.set(-0.38, -0.02, 1.85);
    var engR = engL.clone();
    engR.position.x = 0.38;
    group.add(engL, engR);

    var flameGeo = new THREE.ConeGeometry(0.2, 1.45, 7);
    flameGeo.rotateX(Math.PI / 2);
    var flameL = new THREE.Mesh(flameGeo, flameMat);
    flameL.position.set(-0.38, -0.02, 2.7);
    var flameR = flameL.clone();
    flameR.position.x = 0.38;
    group.add(flameL, flameR);

    // Perisai energi transparan (muncul saat kena tembak / Barrel Roll / pickup)
    var shieldMat = new THREE.MeshBasicMaterial({
      color: 0x38f2ff,
      wireframe: true,
      transparent: true,
      opacity: 0
    });
    var shieldShell = new THREE.Mesh(new THREE.IcosahedronGeometry(2.15, 1), shieldMat);
    group.add(shieldShell);

    return {
      group: group,
      flameL: flameL,
      flameR: flameR,
      shieldShell: shieldShell,
      shieldMat: shieldMat
    };
  }

  function buildEnemyMesh(kind) {
    var group = new THREE.Group();
    var hitMats = [];

    function regMat(params) {
      var m = new THREE.MeshStandardMaterial(params);
      hitMats.push(m);
      return m;
    }

    if (kind === "scout") {
      var bodyM = regMat({ color: 0xE24C5D, roughness: 0.4, metalness: 0.4, flatShading: true });
      var darkM = regMat({ color: 0x2A324B, roughness: 0.5, metalness: 0.6, flatShading: true });
      var coreM = new THREE.MeshBasicMaterial({ color: 0xFF9E44 });

      var hull = new THREE.Mesh(new THREE.OctahedronGeometry(1.05, 0), bodyM);
      hull.scale.set(1.2, 0.55, 1.25);
      var wingL = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.16, 0.8), darkM);
      wingL.position.set(-1.15, 0, -0.1);
      wingL.rotation.z = 0.25;
      var wingR = wingL.clone();
      wingR.position.x = 1.15;
      wingR.rotation.z = -0.25;
      var eye = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), coreM);
      eye.position.set(0, 0, 1.05);
      group.add(hull, wingL, wingR, eye);
    } else if (kind === "interceptor") {
      var iHullM = regMat({ color: 0xF59E0B, roughness: 0.32, metalness: 0.55, flatShading: true });
      var iWingM = regMat({ color: 0x2A1E3D, roughness: 0.42, metalness: 0.65, flatShading: true });
      var cone = new THREE.Mesh(new THREE.ConeGeometry(0.7, 2.8, 4), iHullM);
      cone.rotation.x = Math.PI / 2;
      var wL = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.14, 1.35), iWingM);
      wL.position.set(-1.1, 0, -0.35);
      wL.rotation.y = 0.45;
      var wR = wL.clone();
      wR.position.x = 1.1;
      wR.rotation.y = -0.45;
      var glow = new THREE.Mesh(new THREE.SphereGeometry(0.26, 6, 6), new THREE.MeshBasicMaterial({ color: 0xFF3E6C }));
      glow.position.set(0, 0.25, 0.9);
      group.add(cone, wL, wR, glow);
    } else if (kind === "cruiser") {
      var cHullM = regMat({ color: 0x7A57C7, roughness: 0.4, metalness: 0.55, flatShading: true });
      var cTrimM = regMat({ color: 0x202741, roughness: 0.45, metalness: 0.7, flatShading: true });
      var main = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.1, 3.8), cHullM);
      var bridge = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 1.4), cTrimM);
      bridge.position.set(0, 0.85, -0.4);
      var podL = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 3.2, 7), cTrimM);
      podL.rotation.x = Math.PI / 2;
      podL.position.set(-1.85, -0.1, 0.2);
      var podR = podL.clone();
      podR.position.x = 1.85;
      var core = new THREE.Mesh(new THREE.SphereGeometry(0.46, 8, 6), new THREE.MeshBasicMaterial({ color: 0xFF4F9A }));
      core.position.set(0, 0, 1.92);
      group.add(main, bridge, podL, podR, core);
    } else if (kind === "asteroid") {
      var rockM = regMat({ color: 0x7E6B64, roughness: 0.92, metalness: 0.08, flatShading: true });
      var geo = new THREE.DodecahedronGeometry(2.05, 0);
      var pos = geo.attributes.position;
      for (var vi = 0; vi < pos.count; vi++) {
        var nx = pos.getX(vi);
        var ny = pos.getY(vi);
        var nz = pos.getZ(vi);
        var warp = 0.84 + 0.28 * Math.abs(Math.sin(nx * 2.1 + ny * 1.7 + nz * 1.3));
        pos.setXYZ(vi, nx * warp, ny * warp, nz * warp);
      }
      geo.computeVertexNormals();
      var rock = new THREE.Mesh(geo, rockM);
      var vein = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.7, 0),
        new THREE.MeshBasicMaterial({ color: 0xFF8C42 })
      );
      vein.position.set(0.95, 0.6, 0.8);
      group.add(rock, vein);
    } else if (kind === "boss") {
      var bMainM = regMat({ color: 0x353E63, roughness: 0.36, metalness: 0.72, flatShading: true });
      var bArmorM = regMat({ color: 0xD9385A, roughness: 0.34, metalness: 0.58, flatShading: true });
      var bCoreM = new THREE.MeshBasicMaterial({ color: 0xFF2E63 });

      var coreBlock = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 2.2, 8), bMainM);
      coreBlock.rotation.x = Math.PI / 2;
      var plateL = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.5, 4.6), bArmorM);
      plateL.position.set(-4.1, 0, 0.6);
      var plateR = plateL.clone();
      plateR.position.x = 4.1;
      var cannonL = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 2.5, 6), bMainM);
      cannonL.rotation.x = Math.PI / 2;
      cannonL.position.set(-4.1, -0.3, 3.1);
      var cannonR = cannonL.clone();
      cannonR.position.x = 4.1;

      var reactor = new THREE.Mesh(new THREE.SphereGeometry(1.35, 12, 10), bCoreM);
      reactor.position.set(0, 0, 1.35);

      var ring = new THREE.Mesh(
        new THREE.TorusGeometry(4.6, 0.24, 6, 18),
        new THREE.MeshBasicMaterial({ color: 0xFF4F9A })
      );
      ring.position.set(0, 0, -0.4);
      group.add(coreBlock, plateL, plateR, cannonL, cannonR, reactor, ring);
      group.userData.ring = ring;
      group.userData.reactor = reactor;
    }

    return { group: group, hitMats: hitMats };
  }

  function buildPickupMesh(kind) {
    var group = new THREE.Group();
    var color = 0x38F2FF;
    var geo;
    if (kind === "weapon") {
      color = 0xFFAE34;
      geo = new THREE.OctahedronGeometry(0.85, 0);
    } else if (kind === "shield") {
      color = 0x38F2FF;
      geo = new THREE.IcosahedronGeometry(0.82, 0);
    } else if (kind === "emp") {
      color = 0xC084FC;
      geo = new THREE.TorusGeometry(0.65, 0.22, 6, 10);
    } else {
      color = 0xFDE047;
      geo = new THREE.TetrahedronGeometry(0.88, 0);
    }
    var mat = new THREE.MeshStandardMaterial({
      color: color,
      emissive: color,
      emissiveIntensity: 0.72,
      roughness: 0.2,
      metalness: 0.3,
      flatShading: true
    });
    var mesh = new THREE.Mesh(geo, mat);
    var halo = new THREE.Mesh(
      new THREE.TorusGeometry(1.12, 0.05, 4, 16),
      new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: 0.72 })
    );
    group.add(mesh, halo);
    return group;
  }

  function buildPlanetAndNebula(scene) {
    // Planet gas bercincin di kejauhan
    var planetGroup = new THREE.Group();
    planetGroup.position.set(-34, 20, -148);
    var pGeo = new THREE.IcosahedronGeometry(18, 2);
    var pMat = new THREE.MeshStandardMaterial({
      color: 0x3D62B5,
      emissive: 0x13204E,
      emissiveIntensity: 0.45,
      roughness: 0.78,
      metalness: 0.1,
      flatShading: true
    });
    var planet = new THREE.Mesh(pGeo, pMat);
    var ring = new THREE.Mesh(
      new THREE.RingGeometry(23, 33, 36),
      new THREE.MeshBasicMaterial({
        color: 0x70C8FF,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide
      })
    );
    ring.rotation.x = Math.PI * 0.42;
    ring.rotation.y = 0.24;
    planetGroup.add(planet, ring);
    scene.add(planetGroup);

    // Nebula lembut prosedural (tanpa gambar eksternal)
    var nebA = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture("rgba(56,182,255,0.42)", "rgba(38,68,168,0.18)"),
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    nebA.position.set(42, 16, -155);
    nebA.scale.set(120, 75, 1);
    scene.add(nebA);

    var nebB = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture("rgba(232,74,142,0.34)", "rgba(98,38,148,0.15)"),
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    nebB.position.set(-18, -22, -162);
    nebB.scale.set(130, 80, 1);
    scene.add(nebB);

    return planetGroup;
  }

  function buildStarfield(scene, count) {
    var positions = new Float32Array(count * 3);
    var colors = new Float32Array(count * 3);
    var palette = [
      new THREE.Color(0xFFFFFF),
      new THREE.Color(0x8CE9FF),
      new THREE.Color(0xFFE0A3),
      new THREE.Color(0xC6B8FF)
    ];
    for (var i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 165;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 98;
      positions[i * 3 + 2] = -Math.random() * 190 + 20;
      var c = palette[i % palette.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    var starTex = makeGlowTexture("rgba(255,255,255,1)", "rgba(215,235,255,0.42)");
    var mat = new THREE.PointsMaterial({
      size: 0.72,
      map: starTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true
    });
    var points = new THREE.Points(geo, mat);
    scene.add(points);
    return points;
  }

  // Pratinjau SVG pesawat untuk modal Hanggar (hemat konteks WebGL)
  function buildShipPreviewSvg(shipDef) {
    var NS = "http://www.w3.org/2000/svg";
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 120 76");
    svg.setAttribute("width", "120");
    svg.setAttribute("height", "76");
    svg.setAttribute("aria-hidden", "true");

    function add(tag, attrs) {
      var node = document.createElementNS(NS, tag);
      Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
      svg.appendChild(node);
    }

    // Api ion
    add("polygon", { points: "47,62 52,74 57,62", fill: shipDef.glow });
    add("polygon", { points: "63,62 68,74 73,62", fill: shipDef.glow });
    if (shipDef.id === "solaris") {
      add("polygon", { points: "60,18 22,28 32,52 60,44 88,52 98,28", fill: shipDef.accent });
    } else if (shipDef.id === "phantom") {
      add("polygon", { points: "60,10 18,58 60,48 102,58", fill: shipDef.hull });
      add("line", { x1: "26", y1: "52", x2: "94", y2: "52", stroke: shipDef.accent, "stroke-width": "3" });
    } else {
      add("polygon", { points: "60,24 20,56 32,60 60,48 88,60 100,56", fill: shipDef.accent });
    }
    add("polygon", { points: "60,8 48,58 60,64 72,58", fill: shipDef.hull });
    add("ellipse", { cx: "60", cy: "31", rx: "5.5", ry: "10", fill: shipDef.canopy, stroke: shipDef.glow, "stroke-width": "1.2" });
    return svg;
  }

  // ---------------------------------------------------------------------------
  // Renderer thumbnail 4:3 (800×600) menggunakan mesin 3D yang sama
  // ---------------------------------------------------------------------------
  function renderThumbnail(targetCanvas) {
    var w = targetCanvas.width || 800;
    var h = targetCanvas.height || 600;
    var glCanvas = document.createElement("canvas");
    glCanvas.width = w;
    glCanvas.height = h;
    var renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060A18);
    scene.fog = new THREE.FogExp2(0x060a18, 0.0045);

    var camera = new THREE.PerspectiveCamera(54, w / h, 0.1, 320);
    camera.position.set(2.8, 3.0, 14.5);
    camera.lookAt(-0.2, 0.8, -18);

    scene.add(new THREE.HemisphereLight(0x8CCFFF, 0x1E254D, 1.15));
    var key = new THREE.DirectionalLight(0xFFF3DB, 1.85);
    key.position.set(16, 22, 18);
    scene.add(key);
    var rim = new THREE.DirectionalLight(0x38F2FF, 1.15);
    rim.position.set(-14, 6, -16);
    scene.add(rim);

    buildPlanetAndNebula(scene);
    buildStarfield(scene, 550);

    var hero = buildPlayerMesh(Core.SHIPS[0]);
    hero.group.position.set(-2.1, 0.15, 2.2);
    hero.group.rotation.set(0.14, -0.22, -0.32);
    hero.flameL.scale.set(1.15, 1.3, 1.15);
    hero.flameR.scale.set(1.15, 1.3, 1.15);
    scene.add(hero.group);

    // Tembakan laser kembar cyan
    var boltGeo = new THREE.BoxGeometry(0.18, 0.18, 4.6);
    var boltMat = new THREE.MeshBasicMaterial({ color: 0x38F2FF });
    var b1 = new THREE.Mesh(boltGeo, boltMat);
    b1.position.set(-1.5, 0.35, -8.5);
    b1.rotation.y = -0.18;
    var b2 = new THREE.Mesh(boltGeo, boltMat);
    b2.position.set(0.5, 0.65, -13.0);
    b2.rotation.y = -0.18;
    scene.add(b1, b2);

    // Armada musuh & asteroid
    var scout1 = buildEnemyMesh("scout").group;
    scout1.position.set(3.2, 2.2, -19);
    scout1.rotation.set(0.1, 0.3, -0.25);
    scene.add(scout1);

    var inter1 = buildEnemyMesh("interceptor").group;
    inter1.position.set(6.8, 0.2, -26);
    inter1.rotation.set(0.18, -0.2, 0.4);
    scene.add(inter1);

    var boss = buildEnemyMesh("boss").group;
    boss.position.set(2.4, 4.4, -46);
    boss.rotation.y = -0.2;
    scene.add(boss);

    var rock1 = buildEnemyMesh("asteroid").group;
    rock1.position.set(-8.6, 3.6, -24);
    rock1.rotation.set(0.5, 0.8, 0.3);
    scene.add(rock1);

    var rock2 = buildEnemyMesh("asteroid").group;
    rock2.position.set(9.2, -2.0, -18);
    rock2.scale.set(0.85, 0.85, 0.85);
    rock2.rotation.set(1.2, 0.4, 0.7);
    scene.add(rock2);

    // Kilatan ledakan hangat dekat scout
    var boom = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeGlowTexture("rgba(255,244,184,0.95)", "rgba(255,112,48,0.52)"),
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    boom.position.set(2.4, 1.3, -17.5);
    boom.scale.set(7.5, 7.5, 1);
    scene.add(boom);

    renderer.render(scene, camera);

    // Gabungkan ke kanvas 2D target + badge solid aman untuk crop 16:10
    var ctx = targetCanvas.getContext("2d");
    ctx.drawImage(glCanvas, 0, 0, w, h);

    ctx.font = "900 34px system-ui, -apple-system, sans-serif";
    var label = "STAR VANGUARD 3D";
    var textW = ctx.measureText(label).width;
    var badgeX = 44;
    var badgeY = 82;
    var badgeW = Math.ceil(textW + 52);
    var badgeH = 72;
    ctx.fillStyle = "#060C1C";
    ctx.beginPath();
    ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 242, 255, 0.88)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#38F2FF";
    ctx.textBaseline = "middle";
    ctx.fillText(label, badgeX + 26, badgeY + badgeH / 2 + 1);

    renderer.dispose();
  }

  root.StarVanguardRenderThumbnail = renderThumbnail;

  // ---------------------------------------------------------------------------
  // Pengontrol utama game
  // ---------------------------------------------------------------------------
  function initGame() {
    var canvas = document.getElementById("game-canvas");
    if (!canvas) return;

    var prefersReducedMotion = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var isCoarse = root.matchMedia && root.matchMedia("(pointer: coarse)").matches;

    // Elemen UI
    var elReticle = document.getElementById("reticle");
    var elShipPickerBtn = document.getElementById("ship-picker-btn");
    var elShipPickerLabel = document.getElementById("ship-picker-label");
    var elAutoFireToggle = document.getElementById("autofire-toggle");
    var elPauseBtn = document.getElementById("pause-btn");
    var elSoundToggle = document.getElementById("sound-toggle");
    var elThemeToggle = document.getElementById("theme-toggle");
    var elHudWave = document.getElementById("hud-wave");
    var elHudCombo = document.getElementById("hud-combo");
    var elHudScore = document.getElementById("hud-score");
    var elHudBest = document.getElementById("hud-best");
    var elBossHud = document.getElementById("boss-hud");
    var elBossLabel = document.getElementById("boss-label");
    var elBossFill = document.getElementById("boss-fill");
    var elWaveBanner = document.getElementById("wave-banner");
    var elWaveBannerText = document.getElementById("wave-banner-text");
    var elHudStatus = document.getElementById("hud-status");
    var elShieldFill = document.getElementById("shield-fill");
    var elShieldValue = document.getElementById("shield-value");
    var elRollFill = document.getElementById("roll-fill");
    var elWeaponBadge = document.getElementById("weapon-badge");
    var elEmpBadge = document.getElementById("emp-badge");
    var elStartOverlay = document.getElementById("start-overlay");
    var elStartBtn = document.getElementById("start-btn");
    var elStartShipBtn = document.getElementById("start-ship-btn");
    var elStartProgress = document.getElementById("start-progress");
    var elPauseOverlay = document.getElementById("pause-overlay");
    var elResumeBtn = document.getElementById("resume-btn");
    var elGameOverOverlay = document.getElementById("gameover-overlay");
    var elGameOverCause = document.getElementById("gameover-cause");
    var elGameOverScore = document.getElementById("gameover-score");
    var elGameOverMeta = document.getElementById("gameover-meta");
    var elUnlockBanner = document.getElementById("unlock-banner");
    var elUnlockBannerText = document.getElementById("unlock-banner-text");
    var elUnlockUseBtn = document.getElementById("unlock-use-btn");
    var elGameOverNext = document.getElementById("gameover-next");
    var elRestartBtn = document.getElementById("restart-btn");
    var elCopyBtn = document.getElementById("copy-btn");
    var elCopyNote = document.getElementById("copy-note");
    var elWebglError = document.getElementById("webgl-error");
    var elTouchRoll = document.getElementById("touch-roll");
    var elTouchEmp = document.getElementById("touch-emp");
    var elShipModal = document.getElementById("ship-modal");
    var elShipModalClose = document.getElementById("ship-modal-close");
    var elShipModalProgress = document.getElementById("ship-modal-progress");
    var elShipGrid = document.getElementById("ship-grid");

    // Inisialisasi WebGLRenderer
    var renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: false
      });
    } catch (err) {
      elStartOverlay.hidden = true;
      elWebglError.hidden = false;
      return;
    }

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060A18);
    scene.fog = new THREE.FogExp2(0x060a18, 0.0042);

    var proj = Core.computeCameraProjection(root.innerWidth || 1280, root.innerHeight || 720);
    var camera = new THREE.PerspectiveCamera(proj.fov, proj.aspect, 0.1, 340);
    camera.position.set(0, proj.camY, proj.camZ);

    // Pencahayaan tiga titik
    scene.add(new THREE.HemisphereLight(0x94D4FF, 0x1D254D, 1.15));
    var keyLight = new THREE.DirectionalLight(0xFFF3DB, 1.85);
    keyLight.position.set(18, 26, 20);
    scene.add(keyLight);
    var rimLight = new THREE.DirectionalLight(0x38F2FF, 1.1);
    rimLight.position.set(-18, 8, -22);
    scene.add(rimLight);

    var planetGroup = buildPlanetAndNebula(scene);
    var starfield = buildStarfield(scene, 600);

    // Cincin gerbang warp dekoratif tiap gelombang
    var warpRingGeo = new THREE.TorusGeometry(24, 0.35, 6, 32);
    var warpRingMat = new THREE.MeshBasicMaterial({ color: 0x38F2FF, transparent: true, opacity: 0.45 });
    var warpRings = [];

    // Bola ledakan EMP Nova
    var empSphereMat = new THREE.MeshBasicMaterial({
      color: 0x38F2FF,
      wireframe: true,
      transparent: true,
      opacity: 0
    });
    var empSphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), empSphereMat);
    empSphere.visible = false;
    scene.add(empSphere);

    // Progres & suara
    var sound = createSoundEngine();
    function loadProgress() {
      try {
        var raw = JSON.parse(localStorage.getItem(Core.STORAGE_KEY) || "null");
        return Core.normalizeProgress(raw, isCoarse);
      } catch (e) {
        return Core.normalizeProgress(null, isCoarse);
      }
    }
    function saveProgress() {
      try { localStorage.setItem(Core.STORAGE_KEY, JSON.stringify(progress)); } catch (e) {}
    }

    var progress = loadProgress();
    sound.setEnabled(progress.soundOn);

    // Pesawat pemain
    var shipRig = null;
    function rebuildPlayerShip() {
      if (shipRig) scene.remove(shipRig.group);
      shipRig = buildPlayerMesh(Core.getShipById(progress.selectedShip));
      shipRig.group.position.set(playerX, playerY, Core.PLAYER_Z);
      scene.add(shipRig.group);
    }

    // Geometri bersama proyektil & serpihan agar ringan di 60fps
    var playerBoltGeo = new THREE.BoxGeometry(0.18, 0.18, 3.2);
    var playerBoltMat = new THREE.MeshBasicMaterial({ color: 0x38F2FF });
    var playerBoltOverMat = new THREE.MeshBasicMaterial({ color: 0xFDE047 });
    var enemyBoltGeo = new THREE.SphereGeometry(0.45, 8, 6);
    var enemyBoltMat = new THREE.MeshBasicMaterial({ color: 0xFF4F87 });
    var debrisGeo = new THREE.TetrahedronGeometry(0.42, 0);

    // State permainan
    var phase = "start"; // "start" | "playing" | "paused" | "gameover"
    var combat = Core.createCombatState();
    var playerX = 0;
    var playerY = -1.2;
    var playerRollVisual = 0;
    var playerFlashTimer = 0;
    var fireTimer = 0;
    var empWaveTimer = 0;
    var shakeTime = 0;
    var wave = 1;
    var wavePlan = Core.buildWavePlan(1);
    var waveElapsed = 0;
    var spawnCursor = 0;
    var waveBannerTimer = 0;
    var wavePauseTimer = 0;
    var animTime = 0;
    var lastCause = "";
    var lastRunUnlocked = null;
    var prevFrameTs = 0;
    var activeBoss = null;

    var playerBolts = [];
    var enemyBolts = [];
    var enemies = [];
    var pickups = [];
    var debris = [];

    // Input state
    var keys = {};
    var mouseFire = false;
    var dragActive = false;
    var dragPointerId = null;
    var dragLastX = 0;
    var dragLastY = 0;
    var dragIsTouch = false;

    rebuildPlayerShip();

    // Sinkronisasi ukuran layar penuh & iframe secara dinamis
    var lastCssW = 0;
    var lastCssH = 0;
    var lastDpr = 0;
    var readyToRender = false;

    function syncViewportSize() {
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      var cssW = Math.max(1, Math.round(root.innerWidth || canvas.clientWidth || 1280));
      var cssH = Math.max(1, Math.round(root.innerHeight || canvas.clientHeight || 720));
      if (cssW === lastCssW && cssH === lastCssH && dpr === lastDpr) return false;
      lastCssW = cssW;
      lastCssH = cssH;
      lastDpr = dpr;
      proj = Core.computeCameraProjection(cssW, cssH);
      renderer.setPixelRatio(dpr);
      renderer.setSize(cssW, cssH, false);
      camera.aspect = proj.aspect;
      camera.fov = proj.fov;
      camera.updateProjectionMatrix();
      return true;
    }

    function resizeCanvas() {
      if (syncViewportSize() && readyToRender) {
        renderFrame();
      }
    }

    syncViewportSize();
    root.addEventListener("resize", resizeCanvas);
    root.addEventListener("orientationchange", resizeCanvas);
    if (root.visualViewport && root.visualViewport.addEventListener) {
      root.visualViewport.addEventListener("resize", resizeCanvas);
    }
    if (typeof root.ResizeObserver === "function") {
      try {
        var ro = new root.ResizeObserver(resizeCanvas);
        ro.observe(document.documentElement);
      } catch (e) {}
    }

    function focusGameFrame() {
      try { root.focus(); } catch (e) {}
      try { canvas.focus({ preventScroll: true }); } catch (e) {}
    }

    // Tema sinkron portal
    function applyTheme(theme) {
      document.documentElement.setAttribute("data-theme", theme);
      var isDark = theme !== "light";
      if (elThemeToggle) {
        elThemeToggle.setAttribute("aria-label", isDark ? "Ganti ke tema terang" : "Ganti ke tema gelap");
        elThemeToggle.setAttribute("title", isDark ? "Tema terang" : "Tema gelap");
      }
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", isDark ? "#0B0F1C" : "#F4F7FC");
    }
    applyTheme(document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark");
    if (elThemeToggle) {
      elThemeToggle.addEventListener("click", function () {
        var next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
        applyTheme(next);
        try { localStorage.setItem("theme", next); } catch (e) {}
      });
    }

    function clearEntities() {
      var lists = [playerBolts, enemyBolts, enemies, pickups, debris, warpRings];
      for (var li = 0; li < lists.length; li++) {
        var arr = lists[li];
        for (var i = 0; i < arr.length; i++) {
          scene.remove(arr[i].mesh || arr[i].group || arr[i]);
        }
        arr.length = 0;
      }
      activeBoss = null;
      empSphere.visible = false;
      empWaveTimer = 0;
    }

    function showWaveBanner(text) {
      elWaveBannerText.textContent = text;
      elWaveBanner.hidden = false;
      waveBannerTimer = 2.0;
    }

    function spawnWarpRing() {
      var ring = new THREE.Mesh(warpRingGeo, warpRingMat.clone());
      ring.position.set(0, 0, -145);
      scene.add(ring);
      warpRings.push(ring);
    }

    function startWave(num) {
      wave = num;
      wavePlan = Core.buildWavePlan(num);
      waveElapsed = 0;
      spawnCursor = 0;
      wavePauseTimer = 0;
      spawnWarpRing();
      showWaveBanner(wavePlan.isBossWave ? "BOS · DREADNOUGHT!" : ("GELOMBANG " + wave));
    }

    function spawnExplosion(x, y, z, colorHex, count, scaleMult) {
      var cnt = prefersReducedMotion ? Math.min(4, count) : count;
      var mat = new THREE.MeshBasicMaterial({ color: colorHex });
      for (var i = 0; i < cnt; i++) {
        var m = new THREE.Mesh(debrisGeo, mat);
        m.position.set(x, y, z);
        var s = (0.65 + Math.random() * 1.1) * (scaleMult || 1);
        m.scale.set(s, s, s);
        var spd = (7 + Math.random() * 18) * (scaleMult || 1);
        var th = Math.random() * Math.PI * 2;
        var ph = (Math.random() - 0.5) * Math.PI;
        scene.add(m);
        debris.push({
          mesh: m,
          vx: Math.cos(th) * Math.cos(ph) * spd,
          vy: Math.sin(ph) * spd,
          vz: Math.sin(th) * Math.cos(ph) * spd * 0.65 + 4,
          life: 0.45 + Math.random() * 0.4,
          maxLife: 0.85
        });
      }
    }

    function spawnPickup(x, y, z, forceKind) {
      var kind = forceKind;
      if (!kind) {
        var r = Math.random();
        if (r < 0.36) kind = "weapon";
        else if (r < 0.66) kind = "shield";
        else if (r < 0.84) kind = "emp";
        else kind = "star";
      }
      var mesh = buildPickupMesh(kind);
      mesh.position.set(x, y, z);
      scene.add(mesh);
      pickups.push({ kind: kind, mesh: mesh, x: x, y: y, z: z, r: 1.45, age: 0 });
    }

    function firePlayerWeapon() {
      var offsets = Core.getBlasterOffsets(combat.weaponLevel);
      var mat = combat.overchargeTimer > 0 ? playerBoltOverMat : playerBoltMat;
      for (var i = 0; i < offsets.length; i++) {
        var o = offsets[i];
        var mesh = new THREE.Mesh(playerBoltGeo, mat);
        var bx = playerX + o.x;
        var by = playerY + o.y;
        var bz = Core.PLAYER_Z - 1.6;
        mesh.position.set(bx, by, bz);
        scene.add(mesh);
        playerBolts.push({
          mesh: mesh,
          x: bx,
          y: by,
          z: bz,
          vx: o.vx,
          vy: o.vy,
          vz: -112,
          dmg: o.dmg,
          r: 0.72
        });
      }
      sound.laser(combat.weaponLevel);
    }

    function fireEnemyBolt(x, y, z, vx, vy, vz, speedHex) {
      var mat = speedHex ? new THREE.MeshBasicMaterial({ color: speedHex }) : enemyBoltMat;
      var mesh = new THREE.Mesh(enemyBoltGeo, mat);
      mesh.position.set(x, y, z);
      scene.add(mesh);
      enemyBolts.push({ mesh: mesh, x: x, y: y, z: z, vx: vx, vy: vy, vz: vz, r: 0.62 });
    }

    function triggerEmpNova() {
      if (phase !== "playing" || combat.empCount <= 0) return;
      combat.empCount -= 1;
      empWaveTimer = 0.75;
      empSphere.visible = true;
      empSphere.position.set(playerX, playerY, Core.PLAYER_Z);
      empSphere.scale.set(1, 1, 1);
      shakeTime = prefersReducedMotion ? 0 : 0.35;
      sound.emp();

      // Hancurkan semua peluru musuh
      for (var b = enemyBolts.length - 1; b >= 0; b--) {
        spawnExplosion(enemyBolts[b].x, enemyBolts[b].y, enemyBolts[b].z, 0x38F2FF, 2, 0.5);
        scene.remove(enemyBolts[b].mesh);
      }
      enemyBolts.length = 0;

      // Beri kerusakan area ke seluruh musuh aktif
      for (var i = enemies.length - 1; i >= 0; i--) {
        var e = enemies[i];
        e.hp -= Core.EMP_DAMAGE;
        e.flashTimer = 0.16;
        if (e.hp <= 0) {
          destroyEnemy(i);
        }
      }
      updateHUD();
    }

    function tryBarrelRoll() {
      if (phase !== "playing") return;
      if (Core.triggerBarrelRoll(combat)) {
        playerRollVisual = 1;
        sound.roll();
        updateHUD();
      }
    }

    function destroyEnemy(index) {
      var e = enemies[index];
      if (!e) return;
      Core.registerKillScore(combat, e.score);
      var isBoss = e.kind === "boss";
      spawnExplosion(
        e.x, e.y, e.z,
        isBoss ? 0xFFAE34 : (e.kind === "asteroid" ? 0xA88A7C : 0xFF6B5A),
        isBoss ? 28 : (e.kind === "cruiser" ? 14 : 9),
        isBoss ? 1.8 : 1.0
      );
      if (isBoss) {
        sound.bossExplode();
        shakeTime = prefersReducedMotion ? 0 : 0.5;
        spawnPickup(e.x - 1.5, e.y, e.z, "weapon");
        spawnPickup(e.x + 1.5, e.y, e.z, "shield");
        activeBoss = null;
      } else {
        sound.explode(e.kind === "cruiser");
        shakeTime = Math.max(shakeTime, prefersReducedMotion ? 0 : (e.kind === "cruiser" ? 0.18 : 0.08));
        var dropChance = e.kind === "cruiser" ? 0.72 : (e.kind === "asteroid" ? 0.28 : 0.18);
        if (Math.random() < dropChance) {
          spawnPickup(e.x, e.y, e.z);
        }
      }
      scene.remove(e.group);
      enemies.splice(index, 1);
    }

    function spawnEnemy(def) {
      var spec = Core.ENEMY_SPECS[def.kind] || Core.ENEMY_SPECS.scout;
      var built = buildEnemyMesh(def.kind);
      var startZ = def.kind === "boss" ? -118 : Core.SPAWN_Z;
      built.group.position.set(def.x, def.y, startZ);
      scene.add(built.group);
      var obj = {
        kind: def.kind,
        group: built.group,
        hitMats: built.hitMats,
        x: def.x,
        y: def.y,
        z: startZ,
        baseX: def.x,
        baseY: def.y,
        hp: def.hp,
        maxHp: def.hp,
        score: def.score,
        radius: spec.radius,
        contactDamage: spec.contactDamage,
        speed: spec.speedBase * (def.speedMult || 1),
        fireTimer: def.kind === "boss" ? 2.2 : (0.9 + Math.random() * 1.1),
        fireCooldown: spec.fireCooldown,
        pattern: def.pattern || "straight",
        age: 0,
        flashTimer: 0,
        phaseAngle: Math.random() * Math.PI * 2,
        rotSpeedX: (Math.random() - 0.5) * 2.2,
        rotSpeedY: (Math.random() - 0.5) * 2.4
      };
      enemies.push(obj);
      if (def.kind === "boss") {
        activeBoss = obj;
      }
    }

    function updateHUD() {
      var unlocked = Core.getUnlockedShips(progress.totalPoints);
      var ship = Core.getShipById(progress.selectedShip);
      var activePlay = phase === "playing" || phase === "paused";

      elShipPickerBtn.disabled = activePlay;
      elShipPickerLabel.textContent = ship.name + " · " + unlocked.length + "/" + Core.SHIPS.length;

      elAutoFireToggle.textContent = progress.autoFire ? "Auto-tembak nyala" : "Auto-tembak mati";
      elAutoFireToggle.classList.toggle("is-active", progress.autoFire);
      elAutoFireToggle.setAttribute("aria-pressed", progress.autoFire ? "true" : "false");

      elPauseBtn.hidden = !activePlay;
      elPauseBtn.textContent = phase === "paused" ? "Lanjut" : "Jeda";

      elSoundToggle.textContent = progress.soundOn ? "Suara nyala" : "Suara mati";
      elSoundToggle.setAttribute("aria-pressed", progress.soundOn ? "true" : "false");

      elHudWave.textContent = "GEL " + wave;
      elHudScore.textContent = Core.formatInt(combat.score);
      elHudBest.textContent = "Rekor " + Core.formatInt(Math.max(progress.bestScore, combat.score));

      if (combat.combo > 1 && activePlay) {
        elHudCombo.hidden = false;
        elHudCombo.textContent = "×" + combat.combo;
      } else {
        elHudCombo.hidden = true;
      }

      elHudStatus.hidden = !activePlay;
      elShieldFill.style.width = Math.round((combat.shield / Core.MAX_SHIELD) * 100) + "%";
      elShieldFill.classList.toggle("is-low", combat.shield <= 30);
      elShieldValue.textContent = String(Math.round(combat.shield));

      var rollReady = combat.rollCooldown <= 0 ? 1 : (1 - combat.rollCooldown / Core.ROLL_COOLDOWN);
      elRollFill.style.width = Math.round(Math.max(0, Math.min(1, rollReady)) * 100) + "%";
      elWeaponBadge.textContent = combat.overchargeTimer > 0 ? ("LV." + combat.weaponLevel + " MAX!") : ("LV." + combat.weaponLevel);
      elEmpBadge.textContent = "EMP " + combat.empCount;

      elTouchRoll.disabled = !activePlay || combat.rollCooldown > 0;
      elTouchEmp.disabled = !activePlay || combat.empCount <= 0;

      if (activeBoss && phase !== "start") {
        elBossHud.hidden = false;
        elBossLabel.textContent = "BOS · DREADNOUGHT (GEL " + wave + ")";
        elBossFill.style.width = Math.max(0, Math.round((activeBoss.hp / activeBoss.maxHp) * 100)) + "%";
      } else {
        elBossHud.hidden = true;
      }

      elStartOverlay.hidden = phase !== "start";
      elPauseOverlay.hidden = phase !== "paused";
      elGameOverOverlay.hidden = phase !== "gameover";
      elReticle.classList.toggle("is-visible", phase === "playing");

      var nextShip = Core.getNextLockedShip(progress.totalPoints);
      if (nextShip) {
        elStartProgress.textContent =
          "Poin total " + Core.formatInt(progress.totalPoints) + " · " + nextShip.name +
          " terbuka di " + Core.formatInt(nextShip.unlockAt) + " poin";
      } else {
        elStartProgress.textContent =
          "Poin total " + Core.formatInt(progress.totalPoints) + " · Semua 3 pesawat sudah terbuka!";
      }
    }

    function renderShipModal() {
      elShipModalProgress.textContent = "Total poin terkumpul: " + Core.formatInt(progress.totalPoints);
      elShipGrid.textContent = "";
      for (var i = 0; i < Core.SHIPS.length; i++) {
        (function (s) {
          var unlocked = progress.totalPoints >= s.unlockAt;
          var selected = progress.selectedShip === s.id;
          var card = document.createElement("button");
          card.type = "button";
          card.className = "ship-card" + (selected ? " is-selected" : "");
          card.disabled = !unlocked;
          card.setAttribute("aria-pressed", selected ? "true" : "false");

          var preview = document.createElement("div");
          preview.className = "ship-preview";
          if (!unlocked) preview.style.filter = "grayscale(1) brightness(0.6)";
          preview.appendChild(buildShipPreviewSvg(s));
          card.appendChild(preview);

          var name = document.createElement("div");
          name.className = "ship-card-name";
          name.textContent = s.name;
          card.appendChild(name);

          var desc = document.createElement("div");
          desc.className = "ship-card-desc";
          desc.textContent = s.tagline;
          card.appendChild(desc);

          var status = document.createElement("div");
          status.className = "ship-card-status";
          if (selected) status.textContent = "Sedang dipakai";
          else if (unlocked) status.textContent = "Terbuka — pilih";
          else status.textContent = "Butuh " + Core.formatInt(s.unlockAt - progress.totalPoints) + " poin lagi";
          card.appendChild(status);

          if (!unlocked) {
            var bar = document.createElement("div");
            bar.className = "ship-progress-bar";
            var fill = document.createElement("div");
            fill.className = "ship-progress-fill";
            fill.style.width = Math.min(100, Math.round((progress.totalPoints / s.unlockAt) * 100)) + "%";
            bar.appendChild(fill);
            card.appendChild(bar);
          }

          card.addEventListener("click", function () {
            if (!unlocked) return;
            progress.selectedShip = s.id;
            saveProgress();
            rebuildPlayerShip();
            updateHUD();
            renderShipModal();
          });

          elShipGrid.appendChild(card);
        })(Core.SHIPS[i]);
      }
    }

    function openShipModal() {
      if (phase === "playing" || phase === "paused") return;
      renderShipModal();
      elShipModal.hidden = false;
      elShipPickerBtn.setAttribute("aria-expanded", "true");
      elShipModalClose.focus();
    }

    function closeShipModal() {
      elShipModal.hidden = true;
      elShipPickerBtn.setAttribute("aria-expanded", "false");
    }

    function startMission() {
      closeShipModal();
      clearEntities();
      combat = Core.createCombatState();
      playerX = 0;
      playerY = -1.2;
      playerRollVisual = 0;
      playerFlashTimer = 0;
      fireTimer = 0;
      shakeTime = 0;
      lastCause = "";
      lastRunUnlocked = null;
      elCopyNote.textContent = "";
      rebuildPlayerShip();
      phase = "playing";
      startWave(1);
      prevFrameTs = performance.now();
      updateHUD();
      focusGameFrame();
    }

    function pauseGame() {
      if (phase !== "playing") return;
      phase = "paused";
      updateHUD();
    }

    function resumeGame() {
      if (phase !== "paused") return;
      phase = "playing";
      prevFrameTs = performance.now();
      updateHUD();
      focusGameFrame();
    }

    function triggerGameOver(cause) {
      if (phase === "gameover") return;
      phase = "gameover";
      lastCause = cause || "Perisai pesawat hancur";
      spawnExplosion(playerX, playerY, Core.PLAYER_Z, 0x38F2FF, 22, 1.4);
      sound.bossExplode();
      shakeTime = prefersReducedMotion ? 0 : 0.45;
      if (shipRig) shipRig.group.visible = false;

      var res = Core.applyRunResult(progress, combat.score, wave);
      progress = res.progress;
      saveProgress();
      lastRunUnlocked = res.unlocked.length > 0 ? res.unlocked[res.unlocked.length - 1] : null;
      if (lastRunUnlocked) sound.unlock();

      elGameOverCause.textContent = lastCause;
      elGameOverScore.textContent = Core.formatInt(combat.score);
      elGameOverMeta.textContent =
        "Rekor " + Core.formatInt(progress.bestScore) + " · Gelombang " + wave;

      if (lastRunUnlocked) {
        elUnlockBanner.hidden = false;
        elUnlockBannerText.textContent = "Pesawat baru terbuka: " + lastRunUnlocked.name + "!";
        elUnlockUseBtn.hidden = false;
        elUnlockUseBtn.textContent = "Terbang dengan " + lastRunUnlocked.name;
      } else {
        elUnlockBanner.hidden = true;
        elUnlockUseBtn.hidden = true;
      }

      var nextShip = Core.getNextLockedShip(progress.totalPoints);
      elGameOverNext.textContent = nextShip
        ? (nextShip.name + " terbuka dalam " + Core.formatInt(nextShip.unlockAt - progress.totalPoints) + " poin lagi")
        : "Luar biasa! Semua 3 pesawat tempur sudah terbuka.";

      elCopyNote.textContent = "";
      elWaveBanner.hidden = true;
      updateHUD();
    }

    function copyResult() {
      var ship = Core.getShipById(progress.selectedShip);
      var text =
        "Star Vanguard 3D\n" +
        "Skor: " + Core.formatInt(combat.score) + " | Rekor: " + Core.formatInt(progress.bestScore) + "\n" +
        "Gelombang: " + wave + " | Pesawat: " + ship.name + "\n" +
        lastCause;
      function done() { elCopyNote.textContent = "Hasil tersalin!"; }
      function fallback() {
        try {
          var ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.left = "-9999px";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
          done();
        } catch (e) {
          elCopyNote.textContent = "Tidak bisa menyalin otomatis.";
        }
      }
      if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
        root.navigator.clipboard.writeText(text).then(done, fallback);
      } else {
        fallback();
      }
    }

    // Event listener tombol UI
    elStartBtn.addEventListener("click", startMission);
    elStartShipBtn.addEventListener("click", openShipModal);
    elShipPickerBtn.addEventListener("click", openShipModal);
    elShipModalClose.addEventListener("click", closeShipModal);
    elShipModal.addEventListener("click", function (e) {
      if (e.target === elShipModal) closeShipModal();
    });
    elAutoFireToggle.addEventListener("click", function () {
      progress.autoFire = !progress.autoFire;
      saveProgress();
      updateHUD();
    });
    elPauseBtn.addEventListener("click", function () {
      if (phase === "playing") pauseGame();
      else if (phase === "paused") resumeGame();
    });
    elResumeBtn.addEventListener("click", resumeGame);
    elSoundToggle.addEventListener("click", function () {
      progress.soundOn = !progress.soundOn;
      sound.setEnabled(progress.soundOn);
      saveProgress();
      updateHUD();
    });
    elRestartBtn.addEventListener("click", startMission);
    elUnlockUseBtn.addEventListener("click", function () {
      if (lastRunUnlocked) {
        progress.selectedShip = lastRunUnlocked.id;
        saveProgress();
      }
      startMission();
    });
    elCopyBtn.addEventListener("click", copyResult);

    // Keyboard
    document.addEventListener("keydown", function (e) {
      if (!elShipModal.hidden) {
        if (e.key === "Escape") closeShipModal();
        return;
      }
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea") return;

      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "ArrowDown" ||
          e.code === "ArrowLeft" || e.code === "ArrowRight") {
        e.preventDefault();
      }
      keys[e.code] = true;

      if (e.repeat) return;
      if (e.code === "KeyP" || e.code === "Escape") {
        if (phase === "playing") pauseGame();
        else if (phase === "paused") resumeGame();
      } else if ((e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyE") && phase === "playing") {
        tryBarrelRoll();
      } else if ((e.code === "KeyQ" || e.code === "KeyX") && phase === "playing") {
        triggerEmpNova();
      } else if (e.code === "Space" && phase === "paused") {
        resumeGame();
      } else if (e.code === "Enter" && phase === "start") {
        startMission();
      } else if (e.code === "Enter" && phase === "gameover") {
        startMission();
      }
    });

    document.addEventListener("keyup", function (e) {
      keys[e.code] = false;
    });

    root.addEventListener("blur", function () {
      keys = {};
      mouseFire = false;
      dragActive = false;
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden && phase === "playing") pauseGame();
    });

    // Pointer / drag steering pada kanvas
    canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    canvas.addEventListener("pointerdown", function (e) {
      focusGameFrame();
      if (phase !== "playing") return;
      if (e.button === 2) {
        tryBarrelRoll();
        return;
      }
      dragActive = true;
      dragPointerId = e.pointerId;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      dragIsTouch = e.pointerType === "touch";
      if (!dragIsTouch) mouseFire = true;
    });

    canvas.addEventListener("pointermove", function (e) {
      if (!dragActive || e.pointerId !== dragPointerId || phase !== "playing") return;
      var dx = e.clientX - dragLastX;
      var dy = e.clientY - dragLastY;
      dragLastX = e.clientX;
      dragLastY = e.clientY;
      var sensX = (Core.BOUNDS_X * 2) / Math.max(260, lastCssW * (dragIsTouch ? 0.62 : 0.78));
      var sensY = (Core.BOUNDS_Y * 2) / Math.max(260, lastCssH * (dragIsTouch ? 0.56 : 0.74));
      var clamped = Core.clampPlayerPosition(playerX + dx * sensX, playerY - dy * sensY);
      playerX = clamped.x;
      playerY = clamped.y;
    });

    function endDrag(e) {
      if (e.pointerId === dragPointerId) {
        dragActive = false;
        dragPointerId = null;
        mouseFire = false;
      }
    }
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);

    elPauseOverlay.addEventListener("click", function (e) {
      if (e.target === elPauseOverlay) resumeGame();
    });

    // Tombol sentuh HP
    elTouchRoll.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      elTouchRoll.classList.add("is-pressed");
      tryBarrelRoll();
    });
    elTouchRoll.addEventListener("pointerup", function () { elTouchRoll.classList.remove("is-pressed"); });
    elTouchRoll.addEventListener("pointercancel", function () { elTouchRoll.classList.remove("is-pressed"); });

    elTouchEmp.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      elTouchEmp.classList.add("is-pressed");
      triggerEmpNova();
    });
    elTouchEmp.addEventListener("pointerup", function () { elTouchEmp.classList.remove("is-pressed"); });
    elTouchEmp.addEventListener("pointercancel", function () { elTouchEmp.classList.remove("is-pressed"); });

    // -------------------------------------------------------------------------
    // Update & render loop
    // -------------------------------------------------------------------------
    function updateStars(dt, warpBoost) {
      var arr = starfield.geometry.attributes.position.array;
      var spd = (phase === "playing" ? 48 : 22) * warpBoost;
      for (var i = 0; i < arr.length; i += 3) {
        arr[i + 2] += spd * dt;
        if (arr[i + 2] > 26) {
          arr[i + 2] = -170 - Math.random() * 20;
          arr[i] = (Math.random() - 0.5) * 165;
          arr[i + 1] = (Math.random() - 0.5) * 98;
        }
      }
      starfield.geometry.attributes.position.needsUpdate = true;
    }

    function update(dt) {
      animTime += dt;
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
      if (planetGroup) planetGroup.rotation.y += dt * 0.04;

      var rolling = combat.rollTimer > 0;
      updateStars(dt, rolling ? 2.4 : 1.0);

      if (phase === "start") {
        if (shipRig) {
          shipRig.group.visible = true;
          shipRig.group.position.set(Math.sin(animTime * 0.8) * 1.1, -1.1 + Math.sin(animTime * 1.7) * 0.35, Core.PLAYER_Z);
          shipRig.group.rotation.set(0.06, -Math.sin(animTime * 0.8) * 0.14, Math.cos(animTime * 0.8) * 0.22);
          var idleFl = 0.9 + Math.sin(animTime * 28) * 0.18;
          shipRig.flameL.scale.set(1, idleFl, 1);
          shipRig.flameR.scale.set(1, idleFl, 1);
        }
        return;
      }

      if (phase !== "playing") return;

      Core.stepCombatTimers(combat, dt);
      if (playerFlashTimer > 0) playerFlashTimer = Math.max(0, playerFlashTimer - dt);

      if (waveBannerTimer > 0) {
        waveBannerTimer -= dt;
        if (waveBannerTimer <= 0) elWaveBanner.hidden = true;
      }

      // Gerak pesawat via keyboard
      var moveX = 0;
      var moveY = 0;
      if (keys.ArrowLeft || keys.KeyA) moveX -= 1;
      if (keys.ArrowRight || keys.KeyD) moveX += 1;
      if (keys.ArrowUp || keys.KeyW) moveY += 1;
      if (keys.ArrowDown || keys.KeyS) moveY -= 1;
      if (moveX !== 0 || moveY !== 0) {
        var inv = 1 / Math.hypot(moveX, moveY);
        var nextPos = Core.clampPlayerPosition(
          playerX + moveX * inv * Core.PLAYER_SPEED * dt,
          playerY + moveY * inv * Core.PLAYER_SPEED * dt
        );
        playerX = nextPos.x;
        playerY = nextPos.y;
      }

      // Animasi pesawat pemain
      if (shipRig) {
        shipRig.group.visible = true;
        shipRig.group.position.set(playerX, playerY, Core.PLAYER_Z);
        var targetBank = -moveX * 0.48 - (dragActive ? 0 : 0);
        var targetPitch = moveY * 0.22;
        if (combat.rollTimer > 0) {
          var p = 1 - combat.rollTimer / Core.ROLL_DURATION;
          shipRig.group.rotation.z = p * Math.PI * 2;
          shipRig.group.rotation.x = targetPitch;
          shipRig.shieldMat.opacity = 0.55;
        } else {
          playerRollVisual *= 0.85;
          shipRig.group.rotation.z += (targetBank - shipRig.group.rotation.z) * Math.min(1, dt * 10);
          shipRig.group.rotation.x += (targetPitch - shipRig.group.rotation.x) * Math.min(1, dt * 10);
          shipRig.shieldMat.opacity = combat.invulnTimer > 0
            ? (0.28 + 0.28 * Math.sin(animTime * 28))
            : Math.max(0, shipRig.shieldMat.opacity - dt * 2.5);
        }
        var fl = 0.85 + Math.sin(animTime * 36) * 0.22 + (rolling ? 0.55 : 0);
        shipRig.flameL.scale.set(1, fl, 1);
        shipRig.flameR.scale.set(1, fl, 1);
      }

      // Menembak
      fireTimer -= dt;
      var wantsFire = progress.autoFire || keys.Space || keys.KeyJ || mouseFire || (dragActive && dragIsTouch);
      if (wantsFire && fireTimer <= 0) {
        firePlayerWeapon();
        fireTimer = Core.getFireInterval(combat.weaponLevel, combat.overchargeTimer);
      }

      // Gelombang & spawn musuh
      waveElapsed += dt;
      while (spawnCursor < wavePlan.spawns.length && waveElapsed >= wavePlan.spawns[spawnCursor].delay) {
        spawnEnemy(wavePlan.spawns[spawnCursor]);
        spawnCursor += 1;
      }
      if (spawnCursor >= wavePlan.spawns.length && enemies.length === 0) {
        wavePauseTimer += dt;
        if (wavePauseTimer >= 1.1) {
          sound.waveClear();
          startWave(wave + 1);
        }
      }

      // Cincin gerbang warp
      for (var wr = warpRings.length - 1; wr >= 0; wr--) {
        var rMesh = warpRings[wr];
        rMesh.position.z += 75 * dt;
        rMesh.rotation.z += dt * 0.6;
        if (rMesh.position.z > 24) {
          scene.remove(rMesh);
          warpRings.splice(wr, 1);
        }
      }

      // Bola EMP Nova
      if (empWaveTimer > 0) {
        empWaveTimer -= dt;
        var ep = 1 - Math.max(0, empWaveTimer) / 0.75;
        var sEmp = 1 + ep * 95;
        empSphere.scale.set(sEmp, sEmp, sEmp);
        empSphereMat.opacity = (1 - ep) * 0.7;
        if (empWaveTimer <= 0) empSphere.visible = false;
      }

      // Peluru pemain
      for (var i = playerBolts.length - 1; i >= 0; i--) {
        var b = playerBolts[i];
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.mesh.position.set(b.x, b.y, b.z);
        if (b.z < Core.LASER_MIN_Z) {
          scene.remove(b.mesh);
          playerBolts.splice(i, 1);
          continue;
        }
        var hitEnemy = -1;
        for (var j = 0; j < enemies.length; j++) {
          var en = enemies[j];
          if (Core.spheresIntersect(
            { x: b.x, y: b.y, z: b.z, r: b.r },
            { x: en.x, y: en.y, z: en.z, r: en.radius + 0.35 }
          )) {
            hitEnemy = j;
            break;
          }
        }
        if (hitEnemy !== -1) {
          var target = enemies[hitEnemy];
          target.hp -= b.dmg;
          target.flashTimer = 0.08;
          spawnExplosion(b.x, b.y, b.z, 0x7CEBFF, 2, 0.42);
          scene.remove(b.mesh);
          playerBolts.splice(i, 1);
          if (target.hp <= 0) {
            destroyEnemy(hitEnemy);
          } else {
            sound.hit();
          }
        }
      }

      // Musuh & Boss
      var pSphere = { x: playerX, y: playerY, z: Core.PLAYER_Z, r: Core.PLAYER_HIT_RADIUS };
      for (var e = enemies.length - 1; e >= 0; e--) {
        var enObj = enemies[e];
        enObj.age += dt;
        if (enObj.kind === "boss") {
          if (enObj.z < -42) {
            enObj.z += 22 * dt;
          } else {
            enObj.x = Math.sin(enObj.age * 0.72) * (Core.BOUNDS_X - 3.6);
            enObj.y = 1.2 + Math.sin(enObj.age * 1.15) * 2.4;
          }
          if (enObj.group.userData.ring) {
            enObj.group.userData.ring.rotation.z += dt * 1.4;
          }
          if (enObj.group.userData.reactor) {
            var rS = 0.92 + Math.sin(animTime * 9) * 0.14;
            enObj.group.userData.reactor.scale.set(rS, rS, rS);
          }
          enObj.fireTimer -= dt;
          if (enObj.z >= -44 && enObj.fireTimer <= 0) {
            enObj.fireTimer = Math.max(0.72, enObj.fireCooldown - (wavePlan.tier - 1) * 0.12);
            // Pola bergantian: semburan terarah + kipas 5 arah
            var patternRoll = Math.floor(enObj.age / 2.2) % 2;
            if (patternRoll === 0) {
              for (var k = -2; k <= 2; k++) {
                fireEnemyBolt(enObj.x, enObj.y, enObj.z + 3.2, k * 5.2, (playerY - enObj.y) * 0.35, 36, 0xFF54A8);
              }
            } else {
              var toPx = playerX - enObj.x;
              var toPy = playerY - enObj.y;
              var toPz = Core.PLAYER_Z - enObj.z;
              var len = Math.hypot(toPx, toPy, toPz) || 1;
              fireEnemyBolt(enObj.x - 4.1, enObj.y, enObj.z + 3.6, (toPx / len) * 44, (toPy / len) * 44, (toPz / len) * 44, 0xFFAE34);
              fireEnemyBolt(enObj.x + 4.1, enObj.y, enObj.z + 3.6, (toPx / len) * 44, (toPy / len) * 44, (toPz / len) * 44, 0xFFAE34);
            }
          }
        } else if (enObj.kind === "asteroid") {
          enObj.z += enObj.speed * dt;
          enObj.group.rotation.x += enObj.rotSpeedX * dt;
          enObj.group.rotation.y += enObj.rotSpeedY * dt;
        } else {
          if (enObj.pattern === "hold" && enObj.z > -46 && enObj.age < 7.5) {
            enObj.x = Core.clamp(enObj.baseX + Math.sin(enObj.age * 1.1 + enObj.phaseAngle) * 4.5, -Core.BOUNDS_X + 2, Core.BOUNDS_X - 2);
          } else {
            enObj.z += enObj.speed * dt;
            if (enObj.pattern === "sine") {
              enObj.x = Core.clamp(enObj.baseX + Math.sin(enObj.age * 2.2 + enObj.phaseAngle) * 3.8, -Core.BOUNDS_X + 1.5, Core.BOUNDS_X - 1.5);
            } else if (enObj.pattern === "swoop") {
              enObj.x = Core.clamp(enObj.baseX + Math.sin(enObj.age * 1.8 + enObj.phaseAngle) * 6.5, -Core.BOUNDS_X + 1.5, Core.BOUNDS_X - 1.5);
              enObj.y = Core.clamp(enObj.baseY + Math.cos(enObj.age * 1.6 + enObj.phaseAngle) * 2.2, -Core.BOUNDS_Y + 1.5, Core.BOUNDS_Y - 1.5);
              enObj.group.rotation.z = -Math.cos(enObj.age * 1.8 + enObj.phaseAngle) * 0.55;
            }
          }

          enObj.fireTimer -= dt;
          if (enObj.z > -115 && enObj.z < -16 && enObj.fireTimer <= 0) {
            enObj.fireTimer = enObj.fireCooldown;
            var dxP = playerX - enObj.x;
            var dyP = playerY - enObj.y;
            var dzP = Core.PLAYER_Z - enObj.z;
            var lP = Math.hypot(dxP, dyP, dzP) || 1;
            if (enObj.kind === "cruiser") {
              fireEnemyBolt(enObj.x, enObj.y, enObj.z + 2.1, (dxP / lP) * 36 - 4.2, (dyP / lP) * 36, (dzP / lP) * 36, 0xE879F9);
              fireEnemyBolt(enObj.x, enObj.y, enObj.z + 2.1, (dxP / lP) * 36, (dyP / lP) * 36, (dzP / lP) * 36, 0xE879F9);
              fireEnemyBolt(enObj.x, enObj.y, enObj.z + 2.1, (dxP / lP) * 36 + 4.2, (dyP / lP) * 36, (dzP / lP) * 36, 0xE879F9);
            } else {
              fireEnemyBolt(enObj.x, enObj.y, enObj.z + 1.5, (dxP / lP) * 40, (dyP / lP) * 40, (dzP / lP) * 40);
            }
          }
        }

        enObj.group.position.set(enObj.x, enObj.y, enObj.z);

        // Kilatan putih saat kena tembak
        if (enObj.flashTimer > 0) {
          enObj.flashTimer = Math.max(0, enObj.flashTimer - dt);
          for (var hm = 0; hm < enObj.hitMats.length; hm++) {
            enObj.hitMats[hm].emissive.setHex(enObj.flashTimer > 0 ? 0xFFFFFF : 0x000000);
            enObj.hitMats[hm].emissiveIntensity = enObj.flashTimer > 0 ? 0.85 : 0;
          }
        }

        if (enObj.z > Core.DESPAWN_Z) {
          if (enObj === activeBoss) activeBoss = null;
          scene.remove(enObj.group);
          enemies.splice(e, 1);
          continue;
        }

        if (Core.spheresIntersect(pSphere, { x: enObj.x, y: enObj.y, z: enObj.z, r: enObj.radius * 0.82 })) {
          var dmgRes = Core.applyDamage(combat, enObj.contactDamage);
          if (dmgRes.hit) {
            sound.shieldHit();
            shakeTime = prefersReducedMotion ? 0 : 0.3;
            if (shipRig) shipRig.shieldMat.opacity = 0.85;
            if (enObj.kind !== "boss") destroyEnemy(e);
            if (dmgRes.destroyed) {
              triggerGameOver("Pesawat bertabrakan dengan " + Core.ENEMY_SPECS[enObj.kind].label);
              return;
            }
          }
        }
      }

      // Peluru musuh
      for (var eb = enemyBolts.length - 1; eb >= 0; eb--) {
        var bolt = enemyBolts[eb];
        bolt.x += bolt.vx * dt;
        bolt.y += bolt.vy * dt;
        bolt.z += bolt.vz * dt;
        bolt.mesh.position.set(bolt.x, bolt.y, bolt.z);
        if (bolt.z > Core.DESPAWN_Z || bolt.z < -170 || Math.abs(bolt.x) > 40 || Math.abs(bolt.y) > 30) {
          scene.remove(bolt.mesh);
          enemyBolts.splice(eb, 1);
          continue;
        }
        if (Core.spheresIntersect(pSphere, bolt)) {
          if (combat.rollTimer > 0) {
            // Deflect saat Barrel Roll!
            spawnExplosion(bolt.x, bolt.y, bolt.z, 0x38F2FF, 3, 0.5);
            scene.remove(bolt.mesh);
            enemyBolts.splice(eb, 1);
            continue;
          }
          var hitRes = Core.applyDamage(combat, 16);
          scene.remove(bolt.mesh);
          enemyBolts.splice(eb, 1);
          if (hitRes.hit) {
            sound.shieldHit();
            shakeTime = prefersReducedMotion ? 0 : 0.25;
            if (shipRig) shipRig.shieldMat.opacity = 0.85;
            if (hitRes.destroyed) {
              triggerGameOver("Perisai ditembus tembakan musuh");
              return;
            }
          }
        }
      }

      // Pickup
      for (var pk = pickups.length - 1; pk >= 0; pk--) {
        var pObj = pickups[pk];
        pObj.age += dt;
        pObj.z += 16 * dt;
        pObj.mesh.position.set(pObj.x, pObj.y, pObj.z);
        pObj.mesh.rotation.y += dt * 2.6;
        pObj.mesh.rotation.x += dt * 1.4;
        if (pObj.z > Core.DESPAWN_Z) {
          scene.remove(pObj.mesh);
          pickups.splice(pk, 1);
          continue;
        }
        if (Core.spheresIntersect(pSphere, { x: pObj.x, y: pObj.y, z: pObj.z, r: pObj.r + 0.85 })) {
          Core.applyPickup(combat, pObj.kind);
          sound.pickup();
          if (shipRig) shipRig.shieldMat.opacity = 0.65;
          spawnExplosion(pObj.x, pObj.y, pObj.z, pObj.kind === "shield" ? 0x38F2FF : 0xFDE047, 5, 0.6);
          scene.remove(pObj.mesh);
          pickups.splice(pk, 1);
        }
      }

      // Serpihan ledakan
      for (var d = debris.length - 1; d >= 0; d--) {
        var db = debris[d];
        db.life -= dt;
        if (db.life <= 0) {
          scene.remove(db.mesh);
          debris.splice(d, 1);
          continue;
        }
        db.mesh.position.x += db.vx * dt;
        db.mesh.position.y += db.vy * dt;
        db.mesh.position.z += db.vz * dt;
        db.mesh.rotation.x += dt * 5;
        db.mesh.rotation.y += dt * 6;
        var sc = Math.max(0.01, db.life / db.maxLife);
        db.mesh.scale.set(sc, sc, sc);
      }

      updateHUD();
    }

    var aimVec = new THREE.Vector3();
    function renderFrame() {
      syncViewportSize();

      var shakeX = 0;
      var shakeY = 0;
      if (shakeTime > 0 && !prefersReducedMotion) {
        shakeX = (Math.random() - 0.5) * shakeTime * 2.2;
        shakeY = (Math.random() - 0.5) * shakeTime * 1.6;
      }

      var camTargetX = playerX * 0.42;
      var camTargetY = proj.camY + playerY * 0.34;
      camera.position.x += (camTargetX - camera.position.x) * 0.14;
      camera.position.y += (camTargetY - camera.position.y) * 0.14;
      camera.position.z = proj.camZ;
      camera.position.x += shakeX;
      camera.position.y += shakeY;
      camera.lookAt(playerX * 0.55, playerY * 0.52, -46);

      renderer.render(scene, camera);

      // Proyeksikan bidikan HUD ke depan pesawat
      if (phase === "playing") {
        aimVec.set(playerX, playerY, -46);
        aimVec.project(camera);
        var rx = (aimVec.x * 0.5 + 0.5) * lastCssW;
        var ry = (-aimVec.y * 0.5 + 0.5) * lastCssH;
        elReticle.style.left = Math.round(rx) + "px";
        elReticle.style.top = Math.round(ry) + "px";
      }
    }

    function frame(ts) {
      if (!prevFrameTs) prevFrameTs = ts;
      var dt = Math.min(0.05, Math.max(0, (ts - prevFrameTs) / 1000));
      prevFrameTs = ts;

      update(dt);
      renderFrame();
      root.requestAnimationFrame(frame);
    }

    readyToRender = true;
    updateHUD();
    renderFrame();
    root.requestAnimationFrame(frame);

    root.__starVanguardState = function () {
      return {
        phase: phase,
        wave: wave,
        score: combat.score,
        bestScore: progress.bestScore,
        shield: combat.shield,
        combo: combat.combo,
        empCount: combat.empCount,
        weaponLevel: combat.weaponLevel,
        selectedShip: progress.selectedShip,
        enemyCount: enemies.length,
        hasBoss: Boolean(activeBoss),
        canvasW: lastCssW,
        canvasH: lastCssH,
        bufW: canvas.width,
        bufH: canvas.height,
        fov: proj.fov
      };
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGame);
  } else {
    initGame();
  }
})(typeof window !== "undefined" ? window : globalThis);
