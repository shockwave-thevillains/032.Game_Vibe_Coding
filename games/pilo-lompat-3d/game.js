(function () {
  "use strict";

  const C = window.PiloCore;
  const T = window.THREE;
  if (!C || !T) {
    const errEl = document.getElementById("webgl-error");
    if (errEl) errEl.hidden = false;
    return;
  }

  // =========================================================================
  // REFERENSI DOM
  // =========================================================================
  const canvas = document.getElementById("game-canvas");
  const hudMapDot = document.getElementById("hud-map-dot");
  const hudMapLabel = document.getElementById("hud-map-label");
  const hudHearts = document.getElementById("hud-hearts");
  const hudShield = document.getElementById("hud-shield");
  const hudCrystals = document.getElementById("hud-crystals");
  const hudStars = document.getElementById("hud-stars");
  const hudScore = document.getElementById("hud-score");
  const bossHud = document.getElementById("boss-hud");
  const bossFill = document.getElementById("boss-fill");
  const toastEl = document.getElementById("toast");

  const startOverlay = document.getElementById("start-overlay");
  const startMapDesc = document.getElementById("start-map-desc");
  const btnStart = document.getElementById("btn-start");
  const btnOpenMapsStart = document.getElementById("btn-open-maps-start");

  const btnMap = document.getElementById("btn-map");
  const btnAudio = document.getElementById("btn-audio");
  const btnPause = document.getElementById("btn-pause");
  const btnTheme = document.getElementById("btn-theme");

  const mapModal = document.getElementById("map-modal");
  const btnCloseMaps = document.getElementById("btn-close-maps");
  const progressSummary = document.getElementById("progress-summary");
  const skinsRow = document.getElementById("skins-row");
  const mapGrid = document.getElementById("map-grid");

  const pauseModal = document.getElementById("pause-modal");
  const pauseMapInfo = document.getElementById("pause-map-info");
  const btnResume = document.getElementById("btn-resume");
  const btnRestartPause = document.getElementById("btn-restart-pause");
  const btnMapsPause = document.getElementById("btn-maps-pause");
  const btnToggleMusic = document.getElementById("btn-toggle-music");

  const gameoverModal = document.getElementById("gameover-modal");
  const gameoverStats = document.getElementById("gameover-stats");
  const btnRetry = document.getElementById("btn-retry");
  const btnMapsOver = document.getElementById("btn-maps-over");

  const victoryModal = document.getElementById("victory-modal");
  const victoryBadge = document.getElementById("victory-badge");
  const victoryTitle = document.getElementById("victory-title");
  const victoryStars = document.getElementById("victory-stars");
  const victoryStats = document.getElementById("victory-stats");
  const victoryUnlock = document.getElementById("victory-unlock");
  const btnNextMap = document.getElementById("btn-next-map");
  const btnReplayWin = document.getElementById("btn-replay-win");
  const btnMapsWin = document.getElementById("btn-maps-win");

  const touchControls = document.getElementById("touch-controls");
  const touchLeft = document.getElementById("touch-left");
  const touchRight = document.getElementById("touch-right");
  const touchJump = document.getElementById("touch-jump");
  const touchDash = document.getElementById("touch-dash");
  const webglError = document.getElementById("webgl-error");

  // =========================================================================
  // AUDIO PROSEDURAL (Web Audio API — 100% orisinal tanpa file eksternal)
  // =========================================================================
  class AudioEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.musicEnabled = true;
      this.bgmTimer = null;
      this.bgmStep = 0;
      this.currentMood = "bright";
      this.currentTempo = 126;
      this.crystalStreak = 0;
      this.lastCrystalTime = 0;
    }

    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        try {
          this.ctx = new AC();
        } catch (e) {
          return;
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        this.ctx.resume().catch(function () {});
      }
      this.syncMusicLoop();
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.muted) this.stopMusicLoop();
      else this.syncMusicLoop();
      return this.muted;
    }

    toggleMusic() {
      this.musicEnabled = !this.musicEnabled;
      this.syncMusicLoop();
      return this.musicEnabled;
    }

    setMood(mood, tempo) {
      this.currentMood = mood || "bright";
      this.currentTempo = tempo || 126;
      if (this.bgmTimer) {
        this.stopMusicLoop();
        this.syncMusicLoop();
      }
    }

    tone(freq, endFreq, dur, type, vol, delay) {
      if (this.muted || !this.ctx || this.ctx.state !== "running") return;
      const now = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + dur);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(vol || 0.08, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    play(name) {
      if (this.muted) return;
      this.unlock();
      if (!this.ctx || this.ctx.state !== "running") return;

      const t = this.ctx.currentTime;
      switch (name) {
        case "jump":
          this.tone(260, 560, 0.14, "triangle", 0.09);
          break;
        case "double_jump":
          this.tone(360, 790, 0.16, "sine", 0.09);
          this.tone(540, 960, 0.12, "triangle", 0.05, 0.04);
          break;
        case "dash":
          this.tone(420, 140, 0.14, "sawtooth", 0.05);
          this.tone(220, 90, 0.16, "triangle", 0.06);
          break;
        case "spring":
        case "bounce":
          this.tone(190, 680, 0.24, "sine", 0.11);
          this.tone(380, 920, 0.18, "triangle", 0.06, 0.05);
          break;
        case "crystal":
          if (t - this.lastCrystalTime < 0.7) this.crystalStreak = Math.min(8, this.crystalStreak + 1);
          else this.crystalStreak = 0;
          this.lastCrystalTime = t;
          {
            const base = 620 * Math.pow(1.06, this.crystalStreak);
            this.tone(base, base * 1.4, 0.14, "sine", 0.08);
          }
          break;
        case "star":
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
            this.tone(f, f * 1.02, 0.24, "triangle", 0.1, i * 0.065);
          });
          break;
        case "crate_break":
          this.tone(240, 95, 0.14, "square", 0.06);
          this.tone(480, 680, 0.12, "triangle", 0.06, 0.04);
          break;
        case "shield_gain":
          this.tone(392, 587.3, 0.16, "sine", 0.08);
          this.tone(587.3, 880, 0.22, "triangle", 0.08, 0.07);
          break;
        case "heart_gain":
          this.tone(440, 660, 0.15, "sine", 0.09);
          this.tone(660, 880, 0.2, "sine", 0.08, 0.09);
          break;
        case "stomp":
          this.tone(180, 420, 0.11, "triangle", 0.12);
          this.tone(320, 640, 0.09, "sine", 0.06, 0.03);
          break;
        case "checkpoint":
          this.tone(523.25, 523.25, 0.18, "sine", 0.09);
          this.tone(659.25, 659.25, 0.18, "sine", 0.09, 0.1);
          this.tone(783.99, 783.99, 0.3, "triangle", 0.1, 0.2);
          break;
        case "hurt":
        case "shield_break":
          this.tone(220, 75, 0.25, "sawtooth", 0.08);
          break;
        case "boss_hit":
          this.tone(140, 480, 0.22, "square", 0.09);
          this.tone(520, 760, 0.18, "triangle", 0.08, 0.06);
          break;
        case "boss_slam":
          this.tone(96, 40, 0.26, "triangle", 0.14);
          break;
        case "boss_defeated":
          [392, 523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
            this.tone(f, f, 0.34, "triangle", 0.11, i * 0.09);
          });
          break;
        case "victory":
          [523.25, 659.25, 783.99, 659.25, 1046.5].forEach((f, i) => {
            this.tone(f, f, 0.32, "triangle", 0.11, i * 0.1);
          });
          break;
        case "gameover":
          [330, 293.66, 261.63, 196].forEach((f, i) => {
            this.tone(f, f * 0.96, 0.28, "triangle", 0.09, i * 0.14);
          });
          break;
        default:
          break;
      }
    }

    syncMusicLoop() {
      this.stopMusicLoop();
      if (this.muted || !this.musicEnabled || !this.ctx || !state || state.mode !== "playing") return;

      const scales = {
        bright: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 392.0, 329.63],
        breezy: [293.66, 329.63, 369.99, 440.0, 587.33, 440.0, 369.99, 329.63],
        adventure: [220.0, 261.63, 293.66, 329.63, 392.0, 329.63, 293.66, 261.63],
        airy: [329.63, 392.0, 440.0, 523.25, 659.25, 523.25, 440.0, 392.0],
        mystic: [220.0, 261.63, 311.13, 329.63, 392.0, 329.63, 261.63, 246.94],
        desert: [293.66, 311.13, 369.99, 440.0, 466.16, 440.0, 369.99, 293.66],
        crystal: [349.23, 440.0, 523.25, 659.25, 523.25, 440.0, 392.0, 440.0],
        intense: [196.0, 233.08, 261.63, 293.66, 233.08, 261.63, 196.0, 174.61],
        royal: [261.63, 329.63, 392.0, 523.25, 493.88, 392.0, 440.0, 523.25]
      };
      const pattern = scales[this.currentMood] || scales.bright;
      const stepMs = Math.round((60 / this.currentTempo) * 500);

      this.bgmTimer = window.setInterval(() => {
        if (this.muted || !this.musicEnabled || !this.ctx || this.ctx.state !== "running") return;
        if (!state || state.mode !== "playing") return;
        const idx = this.bgmStep % pattern.length;
        const note = pattern[idx];
        // Melodi lembut marimba
        this.tone(note, note, 0.16, "triangle", 0.024);
        if (idx % 4 === 0) {
          this.tone(note * 0.5, note * 0.5, 0.28, "sine", 0.032);
        }
        this.bgmStep++;
      }, stepMs);
    }

    stopMusicLoop() {
      if (this.bgmTimer) {
        window.clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }
  }

  const audio = new AudioEngine();

  // =========================================================================
  // TEKSTUR PROSEDURAL CANVAS
  // =========================================================================
  function makeGlowTexture() {
    const cv = document.createElement("canvas");
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.35, "rgba(255,255,255,0.75)");
    g.addColorStop(0.7, "rgba(255,255,255,0.18)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new T.CanvasTexture(cv);
    tex.needsUpdate = true;
    return tex;
  }

  function makeShadowDiscTexture() {
    const cv = document.createElement("canvas");
    cv.width = 64;
    cv.height = 64;
    const ctx = cv.getContext("2d");
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0, "rgba(5,10,20,0.62)");
    g.addColorStop(0.55, "rgba(5,10,20,0.28)");
    g.addColorStop(1, "rgba(5,10,20,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(cv);
  }

  function makeSideTexture(biome, pal) {
    const cv = document.createElement("canvas");
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = pal.sideColor;
    ctx.fillRect(0, 0, 128, 128);

    // Lapisan tebing / batu bertekstur
    for (let y = 0; y < 128; y += 32) {
      ctx.fillStyle = (y / 32) % 2 === 0 ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.06)";
      ctx.fillRect(0, y, 128, 14);
      ctx.fillStyle = pal.sideDark;
      ctx.fillRect(0, y + 30, 128, 2);
      const offset = (y / 32) % 2 === 0 ? 0 : 32;
      for (let x = offset; x < 128; x += 64) {
        ctx.fillRect(x, y, 2, 32);
      }
    }

    if (biome === "volcano") {
      // Urat lava menyala
      ctx.strokeStyle = "#ff7828";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(36, 48);
      ctx.lineTo(24, 92);
      ctx.lineTo(58, 128);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(96, 10);
      ctx.lineTo(78, 60);
      ctx.lineTo(106, 120);
      ctx.stroke();
    } else if (biome === "crystal") {
      ctx.strokeStyle = "rgba(232,121,249,0.55)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(20, 18);
      ctx.lineTo(56, 62);
      ctx.lineTo(38, 112);
      ctx.stroke();
    } else if (biome === "skypalace") {
      ctx.strokeStyle = "rgba(245,194,66,0.5)";
      ctx.lineWidth = 4;
      ctx.strokeRect(10, 10, 108, 108);
    }

    const tex = new T.CanvasTexture(cv);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makeTopTexture(biome, pal) {
    const cv = document.createElement("canvas");
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = pal.topColor;
    ctx.fillRect(0, 0, 128, 128);

    // Patteran organik ringan
    for (let i = 0; i < 42; i++) {
      const px = (i * 37) % 120;
      const py = (i * 59) % 120;
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.14)" : pal.topEdge;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.arc(px + 4, py + 4, 4 + (i % 5), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (biome === "skypalace") {
      ctx.strokeStyle = "#f5c242";
      ctx.lineWidth = 3;
      ctx.strokeRect(6, 6, 116, 116);
      ctx.beginPath();
      ctx.moveTo(64, 6);
      ctx.lineTo(64, 122);
      ctx.moveTo(6, 64);
      ctx.lineTo(122, 64);
      ctx.stroke();
    }
    const tex = new T.CanvasTexture(cv);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makeCrateTexture() {
    const cv = document.createElement("canvas");
    cv.width = 128;
    cv.height = 128;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#c9833a";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#a36324";
    for (let y = 0; y < 128; y += 32) ctx.fillRect(0, y, 128, 4);
    ctx.strokeStyle = "#f5c542";
    ctx.lineWidth = 10;
    ctx.strokeRect(7, 7, 114, 114);
    // Lambang berlian relik orisinal
    ctx.fillStyle = "#38f2ff";
    ctx.beginPath();
    ctx.moveTo(64, 28);
    ctx.lineTo(94, 64);
    ctx.lineTo(64, 100);
    ctx.lineTo(34, 64);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.stroke();

    const tex = new T.CanvasTexture(cv);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function makeSkyDome(pal) {
    const geo = new T.SphereGeometry(180, 28, 18);
    const mat = new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new T.Color(pal.skyTop) },
        uMid: { value: new T.Color(pal.skyMid) },
        uBot: { value: new T.Color(pal.skyBot) }
      },
      vertexShader: [
        "varying vec3 vWorldPos;",
        "void main() {",
        "  vec4 wp = modelMatrix * vec4(position, 1.0);",
        "  vWorldPos = wp.xyz;",
        "  gl_Position = projectionMatrix * viewMatrix * wp;",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uTop;",
        "uniform vec3 uMid;",
        "uniform vec3 uBot;",
        "varying vec3 vWorldPos;",
        "void main() {",
        "  float h = normalize(vWorldPos).y;",
        "  vec3 col = h > 0.0 ? mix(uMid, uTop, pow(clamp(h, 0.0, 1.0), 0.72)) : mix(uMid, uBot, clamp(-h * 2.5, 0.0, 1.0));",
        "  gl_FragColor = vec4(col, 1.0);",
        "}"
      ].join("\n")
    });
    return new T.Mesh(geo, mat);
  }

  function createStarGeometry(outerR, innerR, depth) {
    const shape = new T.Shape();
    const spikes = 5;
    for (let i = 0; i < spikes * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / spikes - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = -Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new T.ExtrudeGeometry(shape, {
      depth: depth,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 2
    });
    geo.center();
    return geo;
  }

  // =========================================================================
  // RENDERER THREE.JS
  // =========================================================================
  let renderer;
  try {
    renderer = new T.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance"
    });
  } catch (e) {
    if (webglError) webglError.hidden = false;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(44, 16 / 9, 0.5, 320);
  const glowTex = makeGlowTexture();
  const shadowDiscTex = makeShadowDiscTexture();
  const crateTex = makeCrateTexture();
  const starGeo = createStarGeometry(0.56, 0.25, 0.16);

  let hemiLight = new T.HemisphereLight(0xbde8ff, 0x4c8d45, 0.95);
  scene.add(hemiLight);

  let sunLight = new T.DirectionalLight(0xfff5d6, 1.45);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 75;
  sunLight.shadow.camera.left = -24;
  sunLight.shadow.camera.right = 24;
  sunLight.shadow.camera.top = 18;
  sunLight.shadow.camera.bottom = -16;
  sunLight.shadow.bias = -0.0008;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const rimLight = new T.DirectionalLight(0x9bd7ff, 0.45);
  rimLight.position.set(-10, 12, -16);
  scene.add(rimLight);

  // =========================================================================
  // MODEL 3D PILO (Karakter Orisinal)
  // =========================================================================
  function buildPiloMesh(skin) {
    const g = new T.Group();
    const skinTone = 0xffdec2;
    const tunicMat = new T.MeshStandardMaterial({ color: skin.tunic, roughness: 0.52, metalness: 0.08 });
    const scarfMat = new T.MeshStandardMaterial({ color: skin.scarf, roughness: 0.65 });
    const hatMat = new T.MeshStandardMaterial({ color: skin.hat, roughness: 0.58 });
    const accentMat = new T.MeshStandardMaterial({ color: skin.accent, roughness: 0.35, metalness: 0.55 });
    const bootMat = new T.MeshStandardMaterial({ color: skin.boots, roughness: 0.72 });
    const faceMat = new T.MeshStandardMaterial({ color: skinTone, roughness: 0.65 });
    const eyeMat = new T.MeshBasicMaterial({ color: 0x101828 });

    const bodyPivot = new T.Group();
    g.add(bodyPivot);

    // Kaki kiri & kanan
    const legL = new T.Group();
    legL.position.set(0, 0.34, 0.16);
    const bootL = new T.Mesh(new T.BoxGeometry(0.32, 0.32, 0.24), bootMat);
    bootL.position.set(0.04, -0.18, 0);
    bootL.castShadow = true;
    legL.add(bootL);
    bodyPivot.add(legL);

    const legR = new T.Group();
    legR.position.set(0, 0.34, -0.16);
    const bootR = new T.Mesh(new T.BoxGeometry(0.32, 0.32, 0.24), bootMat);
    bootR.position.set(0.04, -0.18, 0);
    bootR.castShadow = true;
    legR.add(bootR);
    bodyPivot.add(legR);

    // Torso tunik penjelajah
    const torso = new T.Mesh(new T.CylinderGeometry(0.24, 0.32, 0.54, 14), tunicMat);
    torso.position.set(0, 0.56, 0);
    torso.castShadow = true;
    bodyPivot.add(torso);

    // Sabuk & gesper
    const belt = new T.Mesh(new T.CylinderGeometry(0.305, 0.315, 0.1, 14), bootMat);
    belt.position.set(0, 0.44, 0);
    bodyPivot.add(belt);
    const buckle = new T.Mesh(new T.BoxGeometry(0.1, 0.12, 0.14), accentMat);
    buckle.position.set(0.28, 0.44, 0);
    bodyPivot.add(buckle);

    // Ransel jet-dash kuningan di punggung
    const pack = new T.Mesh(new T.BoxGeometry(0.24, 0.36, 0.36), accentMat);
    pack.position.set(-0.26, 0.58, 0);
    pack.castShadow = true;
    bodyPivot.add(pack);
    const jetFlame = new T.Mesh(
      new T.ConeGeometry(0.15, 0.6, 10),
      new T.MeshBasicMaterial({ color: 0x38f2ff, transparent: true, opacity: 0.9 })
    );
    jetFlame.rotation.z = Math.PI / 2;
    jetFlame.position.set(-0.62, 0.56, 0);
    jetFlame.visible = false;
    bodyPivot.add(jetFlame);

    // Lengan
    const armL = new T.Group();
    armL.position.set(0, 0.72, 0.34);
    const sleeveL = new T.Mesh(new T.CapsuleGeometry(0.09, 0.24, 6, 8), tunicMat);
    sleeveL.position.set(0, -0.14, 0);
    sleeveL.castShadow = true;
    armL.add(sleeveL);
    const handL = new T.Mesh(new T.SphereGeometry(0.095, 10, 10), faceMat);
    handL.position.set(0, -0.3, 0);
    armL.add(handL);
    bodyPivot.add(armL);

    const armR = new T.Group();
    armR.position.set(0, 0.72, -0.34);
    const sleeveR = new T.Mesh(new T.CapsuleGeometry(0.09, 0.24, 6, 8), tunicMat);
    sleeveR.position.set(0, -0.14, 0);
    sleeveR.castShadow = true;
    armR.add(sleeveR);
    const handR = new T.Mesh(new T.SphereGeometry(0.095, 10, 10), faceMat);
    handR.position.set(0, -0.3, 0);
    armR.add(handR);
    bodyPivot.add(armR);

    // Syal melambai (3 segmen)
    const scarfRing = new T.Mesh(new T.TorusGeometry(0.24, 0.08, 8, 16), scarfMat);
    scarfRing.rotation.x = Math.PI / 2;
    scarfRing.position.set(0, 0.82, 0);
    bodyPivot.add(scarfRing);

    const scarfTail1 = new T.Mesh(new T.BoxGeometry(0.32, 0.08, 0.17), scarfMat);
    scarfTail1.position.set(-0.34, 0.8, 0.06);
    bodyPivot.add(scarfTail1);
    const scarfTail2 = new T.Mesh(new T.BoxGeometry(0.28, 0.07, 0.14), scarfMat);
    scarfTail2.position.set(-0.62, 0.76, 0.09);
    bodyPivot.add(scarfTail2);

    // Kepala
    const head = new T.Mesh(new T.SphereGeometry(0.3, 18, 16), faceMat);
    head.position.set(0, 1.04, 0);
    head.castShadow = true;
    bodyPivot.add(head);

    // Mata ekspresif menghadap +X
    const eyeL = new T.Mesh(new T.SphereGeometry(0.048, 8, 8), eyeMat);
    eyeL.position.set(0.255, 1.05, 0.105);
    bodyPivot.add(eyeL);
    const eyeR = new T.Mesh(new T.SphereGeometry(0.048, 8, 8), eyeMat);
    eyeR.position.set(0.255, 1.05, -0.105);
    bodyPivot.add(eyeR);
    const glintL = new T.Mesh(new T.SphereGeometry(0.018, 6, 6), new T.MeshBasicMaterial({ color: 0xffffff }));
    glintL.position.set(0.295, 1.07, 0.115);
    bodyPivot.add(glintL);
    const glintR = new T.Mesh(new T.SphereGeometry(0.018, 6, 6), new T.MeshBasicMaterial({ color: 0xffffff }));
    glintR.position.set(0.295, 1.07, -0.095);
    bodyPivot.add(glintR);

    // Pipi hangat
    const cheekMat = new T.MeshBasicMaterial({ color: 0xff8fa3, transparent: true, opacity: 0.55 });
    const chL = new T.Mesh(new T.SphereGeometry(0.045, 8, 8), cheekMat);
    chL.position.set(0.23, 0.96, 0.175);
    bodyPivot.add(chL);
    const chR = new T.Mesh(new T.SphereGeometry(0.045, 8, 8), cheekMat);
    chR.position.set(0.23, 0.96, -0.175);
    bodyPivot.add(chR);

    // Topi petualang miring + kacamata penerbang kuningan
    const cap = new T.Mesh(new T.SphereGeometry(0.315, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), hatMat);
    cap.position.set(-0.02, 1.08, 0);
    cap.rotation.z = 0.12;
    cap.castShadow = true;
    bodyPivot.add(cap);
    const brim = new T.Mesh(new T.BoxGeometry(0.22, 0.045, 0.34), hatMat);
    brim.position.set(0.22, 1.18, 0);
    brim.rotation.z = -0.12;
    bodyPivot.add(brim);

    const gogMat = new T.MeshBasicMaterial({ color: 0x67e8f9 });
    [-0.1, 0.1].forEach(function (z) {
      const rim = new T.Mesh(new T.TorusGeometry(0.075, 0.02, 8, 12), accentMat);
      rim.rotation.y = Math.PI / 2;
      rim.position.set(0.265, 1.24, z);
      bodyPivot.add(rim);
      const lens = new T.Mesh(new T.CircleGeometry(0.068, 12), gogMat);
      lens.rotation.y = Math.PI / 2;
      lens.position.set(0.275, 1.24, z);
      bodyPivot.add(lens);
    });

    // Gelembung perisai cahaya
    const shieldBubble = new T.Mesh(
      new T.SphereGeometry(0.95, 18, 16),
      new T.MeshBasicMaterial({
        color: 0x5ef2ff,
        transparent: true,
        opacity: 0.24,
        wireframe: false,
        depthWrite: false
      })
    );
    shieldBubble.position.set(0, 0.68, 0);
    shieldBubble.visible = false;
    g.add(shieldBubble);

    g.userData = {
      bodyPivot: bodyPivot,
      legL: legL,
      legR: legR,
      armL: armL,
      armR: armR,
      scarfTail1: scarfTail1,
      scarfTail2: scarfTail2,
      jetFlame: jetFlame,
      shieldBubble: shieldBubble,
      tunicMat: tunicMat,
      scarfMat: scarfMat,
      hatMat: hatMat,
      accentMat: accentMat,
      bootMat: bootMat
    };
    return g;
  }

  function applySkinToPilo(skinId) {
    const skin = C.SKINS.find(function (s) { return s.id === skinId; }) || C.SKINS[0];
    const u = piloMesh.userData;
    u.tunicMat.color.setHex(skin.tunic);
    u.scarfMat.color.setHex(skin.scarf);
    u.hatMat.color.setHex(skin.hat);
    u.accentMat.color.setHex(skin.accent);
    u.bootMat.color.setHex(skin.boots);
  }

  // =========================================================================
  // KONTAINER DUNIA & PARTIKEL
  // =========================================================================
  let progress = C.loadProgress();
  let currentLevelId = 1;
  let state = C.createInitialState(currentLevelId, { startMode: "start" });

  const worldGroup = new T.Group();
  scene.add(worldGroup);

  const piloMesh = buildPiloMesh(C.SKINS.find(function (s) { return s.id === progress.selectedSkin; }) || C.SKINS[0]);
  scene.add(piloMesh);

  // Bayangan kontak tepat di bawah kaki Pilo
  const contactShadow = new T.Mesh(
    new T.PlaneGeometry(1.15, 1.15),
    new T.MeshBasicMaterial({ map: shadowDiscTex, transparent: true, opacity: 0.72, depthWrite: false })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  scene.add(contactShadow);

  // Pool Partikel Ledakan
  const burstParticles = [];
  const pGeo = new T.SpriteMaterial({ map: glowTex, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  function spawnBurst(x, y, z, colorHex, count, speed) {
    for (let i = 0; i < count; i++) {
      const mat = pGeo.clone();
      mat.color = new T.Color(colorHex);
      const sp = new T.Sprite(mat);
      sp.position.set(x, y, z || 0);
      const s = 0.22 + Math.random() * 0.34;
      sp.scale.set(s, s, 1);
      const ang = Math.random() * Math.PI * 2;
      const spd = (speed || 4.2) * (0.45 + Math.random() * 0.75);
      scene.add(sp);
      burstParticles.push({
        mesh: sp,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + 1.8,
        vz: (Math.random() - 0.5) * spd * 0.4,
        life: 0.38 + Math.random() * 0.35,
        maxLife: 0.7,
        baseScale: s
      });
    }
  }

  let skyDome = null;
  let ambientPoints = null;
  let platformMeshes = [];
  let springMeshes = [];
  let crateMeshes = [];
  let crystalMeshes = [];
  let starMeshes = [];
  let checkpointMeshes = [];
  let enemyMeshes = new Map();
  let goalGroup = null;
  let spinningProps = [];

  function disposeGroup(grp) {
    grp.traverse(function (obj) {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        if (Array.isArray(obj.material)) obj.material.forEach(function (m) { m.dispose(); });
        else obj.material.dispose();
      }
    });
    while (grp.children.length > 0) grp.remove(grp.children[0]);
  }

  function buildEnemyMesh(e) {
    const g = new T.Group();
    if (e.type === "shellbug") {
      const shell = new T.Mesh(
        new T.SphereGeometry(0.46, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.65),
        new T.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.35, metalness: 0.25 })
      );
      shell.position.y = 0.28;
      shell.castShadow = true;
      g.add(shell);
      const belly = new T.Mesh(
        new T.CylinderGeometry(0.42, 0.42, 0.24, 12),
        new T.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.75 })
      );
      belly.position.y = 0.16;
      g.add(belly);
      const horn = new T.Mesh(
        new T.ConeGeometry(0.1, 0.36, 8),
        new T.MeshStandardMaterial({ color: 0xfacc15, emissive: 0x92400e, emissiveIntensity: 0.4 })
      );
      horn.position.set(0.32, 0.56, 0);
      horn.rotation.z = -0.5;
      g.add(horn);
      [-0.14, 0.14].forEach(function (z) {
        const eye = new T.Mesh(new T.SphereGeometry(0.085, 8, 8), new T.MeshBasicMaterial({ color: 0xffffff }));
        eye.position.set(0.37, 0.32, z);
        g.add(eye);
        const p = new T.Mesh(new T.SphereGeometry(0.04, 6, 6), new T.MeshBasicMaterial({ color: 0x0f172a }));
        p.position.set(0.43, 0.32, z);
        g.add(p);
      });
    } else if (e.type === "hopper") {
      const body = new T.Mesh(
        new T.BoxGeometry(0.84, 0.78, 0.8),
        new T.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.42 })
      );
      body.position.y = 0.42;
      body.castShadow = true;
      g.add(body);
      const crest = new T.Mesh(
        new T.DodecahedronGeometry(0.24, 0),
        new T.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.65 })
      );
      crest.position.y = 0.86;
      g.add(crest);
      [-0.18, 0.18].forEach(function (z) {
        const eye = new T.Mesh(new T.SphereGeometry(0.1, 8, 8), new T.MeshBasicMaterial({ color: 0xffffff }));
        eye.position.set(0.4, 0.5, z);
        g.add(eye);
        const p = new T.Mesh(new T.SphereGeometry(0.05, 6, 6), new T.MeshBasicMaterial({ color: 0x111827 }));
        p.position.set(0.46, 0.5, z);
        g.add(p);
      });
    } else if (e.type === "wingling") {
      const core = new T.Mesh(
        new T.SphereGeometry(0.38, 14, 12),
        new T.MeshStandardMaterial({ color: 0xec4899, roughness: 0.35, metalness: 0.2 })
      );
      core.position.y = 0.42;
      core.castShadow = true;
      g.add(core);
      const wingMat = new T.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.82, side: T.DoubleSide });
      const wL = new T.Mesh(new T.PlaneGeometry(0.55, 0.3), wingMat);
      wL.position.set(0, 0.55, 0.55);
      wL.rotation.y = 0.3;
      g.add(wL);
      const wR = new T.Mesh(new T.PlaneGeometry(0.55, 0.3), wingMat);
      wR.position.set(0, 0.55, -0.55);
      wR.rotation.y = -0.3;
      g.add(wR);
      [-0.13, 0.13].forEach(function (z) {
        const eye = new T.Mesh(new T.SphereGeometry(0.075, 8, 8), new T.MeshBasicMaterial({ color: 0xfef08a }));
        eye.position.set(0.33, 0.46, z);
        g.add(eye);
      });
      g.userData.wings = [wL, wR];
    } else if (e.type === "spiker") {
      const core = new T.Mesh(
        new T.SphereGeometry(0.42, 14, 12),
        new T.MeshStandardMaterial({ color: 0x3f3f46, roughness: 0.4, metalness: 0.65 })
      );
      core.position.y = 0.48;
      core.castShadow = true;
      g.add(core);
      const spikeMat = new T.MeshStandardMaterial({ color: 0xef4444, emissive: 0x991b1b, emissiveIntensity: 0.45, roughness: 0.3 });
      const dirs = [
        [0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1],
        [0.7, 0.7, 0], [-0.7, 0.7, 0]
      ];
      dirs.forEach(function (d) {
        const cone = new T.Mesh(new T.ConeGeometry(0.11, 0.36, 7), spikeMat);
        cone.position.set(d[0] * 0.48, 0.48 + d[1] * 0.48, d[2] * 0.48);
        const up = new T.Vector3(0, 1, 0);
        const vec = new T.Vector3(d[0], d[1], d[2]).normalize();
        cone.quaternion.setFromUnitVectors(up, vec);
        g.add(cone);
      });
      g.userData.spinRoll = true;
    } else if (e.type === "boss") {
      // RAJA GOLEM LANGIT (Bos Akhir Orisinal)
      const bodyMat = new T.MeshStandardMaterial({ color: 0x475569, roughness: 0.42, metalness: 0.35 });
      const goldMat = new T.MeshStandardMaterial({ color: 0xf5c242, emissive: 0x78350f, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.75 });
      const coreMat = new T.MeshStandardMaterial({ color: 0x38f2ff, emissive: 0x0ea5e9, emissiveIntensity: 0.9, roughness: 0.2 });

      const torso = new T.Mesh(new T.BoxGeometry(2.1, 1.9, 1.8), bodyMat);
      torso.position.y = 1.15;
      torso.castShadow = true;
      g.add(torso);

      const chestCore = new T.Mesh(new T.OctahedronGeometry(0.45, 0), coreMat);
      chestCore.position.set(0.96, 1.25, 0);
      g.add(chestCore);

      // Bahu raksasa berlapis emas
      [-1.18, 1.18].forEach(function (z) {
        const sh = new T.Mesh(new T.DodecahedronGeometry(0.55, 0), goldMat);
        sh.position.set(0, 1.85, z);
        sh.castShadow = true;
        g.add(sh);
      });

      // Mata menyala
      [-0.4, 0.4].forEach(function (z) {
        const eye = new T.Mesh(new T.BoxGeometry(0.18, 0.2, 0.32), new T.MeshBasicMaterial({ color: 0xff5468 }));
        eye.position.set(1.02, 1.72, z);
        g.add(eye);
      });

      // Mahkota target injak di atas kepala!
      const crown = new T.Mesh(new T.CylinderGeometry(0.68, 0.78, 0.48, 8), goldMat);
      crown.position.y = 2.34;
      crown.castShadow = true;
      g.add(crown);
      const gem = new T.Mesh(new T.OctahedronGeometry(0.32, 0), new T.MeshBasicMaterial({ color: 0xff4d6d }));
      gem.position.y = 2.75;
      g.add(gem);

      // Cincin rune berputar
      const halo = new T.Mesh(new T.TorusGeometry(1.65, 0.08, 8, 28), coreMat);
      halo.position.y = 1.5;
      halo.rotation.x = Math.PI / 2;
      g.add(halo);

      g.userData = { torsoMat: bodyMat, halo: halo, gem: gem };
    }
    return g;
  }

  function buildBiomeScenery(level, pal) {
    const sc = new T.Group();
    const len = level.goal.x + 28;
    const b = level.biome;

    // Awan 3D di semua bioma kecuali gua kristal & benteng lava
    if (b !== "crystal" && b !== "volcano") {
      const cloudMat = new T.MeshStandardMaterial({
        color: b === "mushroom" ? 0x5c68a3 : b === "canyon" ? 0xffd2a6 : 0xffffff,
        roughness: 0.9
      });
      for (let x = -12; x < len; x += 12) {
        const c = new T.Group();
        const s = 0.85 + ((Math.abs(x) * 7) % 5) * 0.14;
        [[-1.1, 0, 0.9], [0, 0.35, 1.28], [1.1, 0.06, 0.95]].forEach(function (cfg) {
          const puff = new T.Mesh(new T.SphereGeometry(cfg[2] * s, 10, 8), cloudMat);
          puff.position.set(cfg[0] * s, cfg[1] * s, 0);
          c.add(puff);
        });
        c.position.set(x + Math.sin(x) * 2.5, 4.9 + (Math.abs(x) % 5) * 0.72, -13 - (Math.abs(x) % 8));
        sc.add(c);
      }
    }

    // Latar spesifik tiap bioma (10 tema berbeda!)
    for (let x = -14; x < len + 16; x += 12) {
      const zBg = -12 - ((Math.abs(x * 13)) % 14);
      if (b === "meadow" || b === "windhills") {
        const hill = new T.Mesh(
          new T.SphereGeometry(6 + (Math.abs(x) % 5), 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
          new T.MeshStandardMaterial({ color: b === "meadow" ? 0x3ea855 : 0x7cb342, roughness: 0.92 })
        );
        hill.position.set(x, -7.5, zBg - 6);
        hill.scale.set(1.3, 1.1, 0.7);
        sc.add(hill);

        // Pohon atau Kincir Angin
        if (b === "windhills" && Math.abs(x) % 24 === 2) {
          const tower = new T.Mesh(new T.CylinderGeometry(0.7, 1.35, 7, 10), new T.MeshStandardMaterial({ color: 0xf4ead5, roughness: 0.8 }));
          tower.position.set(x, -1, zBg);
          sc.add(tower);
          const sails = new T.Group();
          sails.position.set(x, 2.2, zBg + 0.9);
          for (let k = 0; k < 4; k++) {
            const blade = new T.Mesh(new T.BoxGeometry(0.42, 3.2, 0.08), new T.MeshStandardMaterial({ color: 0xe6c79c }));
            blade.rotation.z = (k * Math.PI) / 2;
            blade.position.set(Math.sin((k * Math.PI) / 2) * 1.45, Math.cos((k * Math.PI) / 2) * 1.45, 0);
            sails.add(blade);
          }
          sc.add(sails);
          spinningProps.push(sails);
        } else {
          const trunk = new T.Mesh(new T.CylinderGeometry(0.25, 0.35, 2.2, 8), new T.MeshStandardMaterial({ color: 0x7c4a2d }));
          trunk.position.set(x + 2, -2.5, zBg + 2);
          sc.add(trunk);
          const crown = new T.Mesh(new T.SphereGeometry(1.4, 10, 10), new T.MeshStandardMaterial({ color: 0x2f9e44, roughness: 0.85 }));
          crown.position.set(x + 2, -0.7, zBg + 2);
          sc.add(crown);
        }
      } else if (b === "canyon") {
        const mesa = new T.Mesh(
          new T.CylinderGeometry(3.2, 5.2, 16, 7),
          new T.MeshStandardMaterial({ color: 0xb85239, roughness: 0.9 })
        );
        mesa.position.set(x, -2, zBg - 4);
        sc.add(mesa);
      } else if (b === "desert") {
        const pyr = new T.Mesh(
          new T.ConeGeometry(7 + (Math.abs(x) % 4), 12, 4),
          new T.MeshStandardMaterial({ color: 0xdca44e, roughness: 0.85 })
        );
        pyr.position.set(x, -2.5, zBg - 6);
        pyr.rotation.y = Math.PI / 4;
        sc.add(pyr);
      } else if (b === "mushroom") {
        const stalk = new T.Mesh(new T.CylinderGeometry(0.45, 0.72, 6 + (Math.abs(x) % 5), 10), new T.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.75 }));
        stalk.position.set(x, -3.5, zBg);
        sc.add(stalk);
        const cap = new T.Mesh(
          new T.SphereGeometry(2.6, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
          new T.MeshStandardMaterial({ color: Math.abs(x) % 24 === 0 ? 0xf472b6 : 0x2dd4bf, emissive: Math.abs(x) % 24 === 0 ? 0x831843 : 0x115e59, emissiveIntensity: 0.45 })
        );
        cap.position.set(x, -0.5 + (Math.abs(x) % 5) * 0.5, zBg);
        sc.add(cap);
      } else if (b === "snow") {
        const peak = new T.Mesh(new T.ConeGeometry(6.5, 16, 6), new T.MeshStandardMaterial({ color: 0xcbe8f6, roughness: 0.75 }));
        peak.position.set(x, -1.5, zBg - 5);
        sc.add(peak);
        if (Math.abs(x) % 24 === 0) {
          const ribbon = new T.Mesh(
            new T.PlaneGeometry(24, 3.6),
            new T.MeshBasicMaterial({ color: 0x34f5c5, transparent: true, opacity: 0.24, side: T.DoubleSide })
          );
          ribbon.position.set(x, 12.5, -24);
          ribbon.rotation.z = 0.08;
          sc.add(ribbon);
        }
      } else if (b === "crystal") {
        const spire = new T.Mesh(
          new T.OctahedronGeometry(2.2 + (Math.abs(x) % 3) * 0.7, 0),
          new T.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x6b21a8, emissiveIntensity: 0.55, roughness: 0.18, metalness: 0.35 })
        );
        spire.scale.set(0.65, 3.2, 0.65);
        spire.position.set(x, -1.0, zBg + 1);
        sc.add(spire);
      } else if (b === "volcano") {
        const crag = new T.Mesh(new T.ConeGeometry(6.0, 17, 6), new T.MeshStandardMaterial({ color: 0x261e26, roughness: 0.9 }));
        crag.position.set(x, -1.5, zBg - 4);
        sc.add(crag);
      } else if (b === "skypalace") {
        const col = new T.Mesh(new T.CylinderGeometry(0.9, 1.05, 18, 12), new T.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.45 }));
        col.position.set(x, -3.5, zBg - 2);
        sc.add(col);
        const cap = new T.Mesh(new T.BoxGeometry(2.8, 0.7, 2.8), new T.MeshStandardMaterial({ color: 0xf5c242, metalness: 0.6, roughness: 0.3 }));
        cap.position.set(x, 5.5, zBg - 2);
        sc.add(cap);
      }
    }

    // Lautan Magma menyala di Benteng Lava
    if (b === "volcano") {
      const lava = new T.Mesh(
        new T.PlaneGeometry(len + 80, 70),
        new T.MeshBasicMaterial({ color: 0xff4d12 })
      );
      lava.rotation.x = -Math.PI / 2;
      lava.position.set(len * 0.45, -7.2, -5);
      sc.add(lava);
    }

    return sc;
  }

  function buildAmbientParticles(level, pal) {
    const count = 90;
    const pos = new Float32Array(count * 3);
    const maxX = level.goal.x + 22;
    for (let i = 0; i < count; i++) {
      pos[i * 3] = -8 + Math.random() * maxX;
      pos[i * 3 + 1] = -2 + Math.random() * 14;
      pos[i * 3 + 2] = -6 + Math.random() * 10;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    const mat = new T.PointsMaterial({
      color: new T.Color(pal.particleColor),
      map: glowTex,
      size: 0.52,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: T.AdditiveBlending
    });
    return new T.Points(geo, mat);
  }

  function rebuildWorld(levelId) {
    disposeGroup(worldGroup);
    if (skyDome) {
      scene.remove(skyDome);
      skyDome.geometry.dispose();
      skyDome.material.dispose();
    }
    if (ambientPoints) {
      scene.remove(ambientPoints);
      ambientPoints.geometry.dispose();
      ambientPoints.material.dispose();
    }
    platformMeshes = [];
    springMeshes = [];
    crateMeshes = [];
    crystalMeshes = [];
    starMeshes = [];
    checkpointMeshes = [];
    enemyMeshes = new Map();
    spinningProps = [];

    const level = state.level;
    const pal = C.BIOME_PALETTES[level.biome];
    audio.setMood(pal.bgmMood, pal.musicTempo);

    scene.fog = new T.Fog(pal.fog, pal.fogNear, pal.fogFar);
    hemiLight.color.setHex(pal.hemiSky);
    hemiLight.groundColor.setHex(pal.hemiGround);
    sunLight.color.setHex(pal.sunColor);

    skyDome = makeSkyDome(pal);
    scene.add(skyDome);

    worldGroup.add(buildBiomeScenery(level, pal));
    ambientPoints = buildAmbientParticles(level, pal);
    scene.add(ambientPoints);

    const topTex = makeTopTexture(level.biome, pal);
    const sideTex = makeSideTexture(level.biome, pal);

    // 1. Platform
    state.platforms.forEach(function (p) {
      const grp = new T.Group();
      const topH = p.kind === "oneway" ? 0.34 : 0.42;
      if (p.kind === "bouncy") {
        // Jamur pegas raksasa
        const stem = new T.Mesh(
          new T.CylinderGeometry(p.w * 0.16, p.w * 0.24, p.h * 2.2, 12),
          new T.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.72 })
        );
        stem.position.set(0, -p.h * 1.1, 0);
        grp.add(stem);
        const cap = new T.Mesh(
          new T.BoxGeometry(p.w, p.h, p.d),
          new T.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0x881337, emissiveIntensity: 0.28, roughness: 0.4 })
        );
        cap.position.set(0, p.h * 0.5, 0);
        cap.castShadow = true;
        cap.receiveShadow = true;
        grp.add(cap);
        const rim = new T.Mesh(
          new T.BoxGeometry(p.w + 0.18, 0.24, p.d + 0.18),
          new T.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.5 })
        );
        rim.position.set(0, p.h * 0.9, 0);
        grp.add(rim);
      } else if (p.kind === "ice") {
        const iceBlock = new T.Mesh(
          new T.BoxGeometry(p.w, p.h, p.d),
          new T.MeshStandardMaterial({ color: 0x99f0ff, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.9 })
        );
        iceBlock.position.set(0, p.h * 0.5, 0);
        iceBlock.castShadow = true;
        iceBlock.receiveShadow = true;
        grp.add(iceBlock);
        const cap = new T.Mesh(
          new T.BoxGeometry(p.w + 0.14, 0.28, p.d + 0.14),
          new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.15 })
        );
        cap.position.set(0, p.h - 0.12, 0);
        cap.receiveShadow = true;
        grp.add(cap);
      } else if (p.kind === "crumble") {
        const mat = new T.MeshStandardMaterial({
          color: 0xd6a979,
          roughness: 0.85,
          transparent: true,
          opacity: 1
        });
        const mesh = new T.Mesh(new T.BoxGeometry(p.w, p.h, p.d), mat);
        mesh.position.set(0, p.h * 0.5, 0);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        grp.add(mesh);
        const stripe = new T.Mesh(
          new T.BoxGeometry(p.w + 0.08, 0.18, p.d + 0.08),
          new T.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6, transparent: true, opacity: 0.9 })
        );
        stripe.position.set(0, p.h - 0.08, 0);
        grp.add(stripe);
        grp.userData.crumbleMats = [mat, stripe.material];
      } else if (p.kind === "oneway") {
        const deck = new T.Mesh(
          new T.BoxGeometry(p.w, topH, p.d * 0.85),
          new T.MeshStandardMaterial({ color: 0xb7793e, roughness: 0.72 })
        );
        deck.position.set(0, p.h - topH * 0.5, 0);
        deck.castShadow = true;
        deck.receiveShadow = true;
        grp.add(deck);
        const rail = new T.Mesh(
          new T.BoxGeometry(p.w + 0.1, 0.12, p.d * 0.85 + 0.1),
          new T.MeshStandardMaterial({ color: 0xfcd34d, roughness: 0.4 })
        );
        rail.position.set(0, p.h - 0.04, 0);
        grp.add(rail);
      } else if (p.kind === "moving") {
        const lift = new T.Mesh(
          new T.BoxGeometry(p.w, p.h, p.d),
          new T.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.35, metalness: 0.55, roughness: 0.3 })
        );
        lift.position.set(0, p.h * 0.5, 0);
        lift.castShadow = true;
        lift.receiveShadow = true;
        grp.add(lift);
        const edge = new T.Mesh(
          new T.BoxGeometry(p.w + 0.16, 0.2, p.d + 0.16),
          new T.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.7, roughness: 0.25 })
        );
        edge.position.set(0, p.h - 0.08, 0);
        grp.add(edge);
      } else {
        // Platform solid utama dengan permukaan atas bertekstur + bibir overhang + pilar bawah
        const body = new T.Mesh(
          new T.BoxGeometry(p.w, p.h, p.d),
          new T.MeshStandardMaterial({ map: sideTex, roughness: 0.85 })
        );
        body.position.set(0, p.h * 0.5, 0);
        body.castShadow = true;
        body.receiveShadow = true;
        grp.add(body);

        const cap = new T.Mesh(
          new T.BoxGeometry(p.w + 0.22, topH, p.d + 0.22),
          new T.MeshStandardMaterial({ map: topTex, roughness: 0.65 })
        );
        cap.position.set(0, p.h - topH * 0.42, 0);
        cap.castShadow = true;
        cap.receiveShadow = true;
        grp.add(cap);

        // Pilar tebing bertingkat lurus (rapi sejajar sumbu, tanpa sudut miring)
        const tier1 = new T.Mesh(
          new T.BoxGeometry(Math.max(1.2, p.w * 0.92), 1.6, p.d * 0.88),
          new T.MeshStandardMaterial({ map: sideTex, roughness: 0.92 })
        );
        tier1.position.set(0, -0.8, 0);
        grp.add(tier1);
        const tier2 = new T.Mesh(
          new T.BoxGeometry(Math.max(0.95, p.w * 0.82), 6.8, p.d * 0.76),
          new T.MeshStandardMaterial({ color: pal.sideDark, roughness: 0.96 })
        );
        tier2.position.set(0, -5.0, 0);
        grp.add(tier2);

        // Bunga kecil & rumput hias di tepi belakang platform lembah/bukit
        if (level.biome === "meadow" || level.biome === "windhills") {
          const flColors = [0xffd166, 0xff6b8b, 0xffffff, 0x70e4ff];
          for (let fx = -p.w * 0.42; fx < p.w * 0.42; fx += 2.3) {
            const stem = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.24, 5), new T.MeshBasicMaterial({ color: 0x2f855a }));
            stem.position.set(fx, p.h + 0.12, -p.d * 0.34);
            grp.add(stem);
            const petal = new T.Mesh(
              new T.SphereGeometry(0.11, 7, 7),
              new T.MeshBasicMaterial({ color: flColors[Math.abs(Math.round(fx * 3)) % flColors.length] })
            );
            petal.position.set(fx, p.h + 0.25, -p.d * 0.34);
            grp.add(petal);
          }
        }
      }
      grp.position.set(p.x + p.w * 0.5, p.y, 0);
      worldGroup.add(grp);
      platformMeshes.push(grp);
    });

    // 2. Pegas Angin
    state.springs.forEach(function (s) {
      const grp = new T.Group();
      const base = new T.Mesh(new T.CylinderGeometry(0.66, 0.76, 0.22, 16), new T.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.3 }));
      base.position.y = 0.11;
      grp.add(base);
      const pad = new T.Mesh(
        new T.CylinderGeometry(0.62, 0.62, 0.18, 16),
        new T.MeshStandardMaterial({ color: 0x20c9b7, emissive: 0x0f766e, emissiveIntensity: 0.55, roughness: 0.25 })
      );
      pad.position.y = 0.34;
      pad.castShadow = true;
      grp.add(pad);
      grp.position.set(s.x, s.y, 0);
      worldGroup.add(grp);
      springMeshes.push({ grp: grp, pad: pad });
    });

    // 3. Peti Relik (bertekstur berlian orisinal)
    const crateMat = new T.MeshStandardMaterial({ map: crateTex, roughness: 0.45, metalness: 0.15 });
    state.crates.forEach(function (c) {
      const mesh = new T.Mesh(new T.BoxGeometry(c.w, c.h, c.w), crateMat);
      mesh.position.set(c.x, c.y + c.h * 0.5, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      worldGroup.add(mesh);
      crateMeshes.push(mesh);
    });

    // 4. Duri Statis
    const spMat = new T.MeshStandardMaterial({ color: 0xef4444, emissive: 0x7f1d1d, emissiveIntensity: 0.35, metalness: 0.45, roughness: 0.3 });
    state.spikes.forEach(function (sp) {
      const count = Math.max(1, Math.round(sp.w / 0.95));
      for (let i = 0; i < count; i++) {
        const cone = new T.Mesh(new T.ConeGeometry(0.36, 0.72, 6), spMat);
        cone.position.set(sp.x + 0.47 + i * 0.95, sp.y + 0.36, 0);
        cone.castShadow = true;
        worldGroup.add(cone);
      }
    });

    // 5. Kristal Emas
    state.crystals.forEach(function (c) {
      const mesh = new T.Mesh(
        new T.OctahedronGeometry(0.34, 0),
        new T.MeshStandardMaterial({ color: 0xffd166, emissive: 0xb45309, emissiveIntensity: 0.45, metalness: 0.65, roughness: 0.2 })
      );
      mesh.position.set(c.x, c.y, 0);
      worldGroup.add(mesh);
      crystalMeshes.push({ mesh: mesh, data: c });
    });

    // 6. 3 Bintang Rahasia
    state.stars.forEach(function (st) {
      const grp = new T.Group();
      const sMesh = new T.Mesh(
        starGeo,
        new T.MeshStandardMaterial({ color: 0xffd43b, emissive: 0xd97706, emissiveIntensity: 0.65, metalness: 0.7, roughness: 0.18 })
      );
      grp.add(sMesh);
      const ring = new T.Mesh(
        new T.TorusGeometry(0.75, 0.05, 8, 22),
        new T.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0.7 })
      );
      grp.add(ring);
      grp.position.set(st.x, st.y, 0);
      worldGroup.add(grp);
      starMeshes.push(grp);
    });

    // 7. Lentera Suar (Checkpoint)
    state.checkpoints.forEach(function (cp) {
      const grp = new T.Group();
      const pole = new T.Mesh(new T.CylinderGeometry(0.1, 0.16, 2.3, 8), new T.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 }));
      pole.position.y = 1.15;
      grp.add(pole);
      const lantern = new T.Mesh(
        new T.OctahedronGeometry(0.34, 0),
        new T.MeshStandardMaterial({ color: 0x94a3b8, emissive: 0x1e293b, emissiveIntensity: 0.3 })
      );
      lantern.position.y = 2.55;
      grp.add(lantern);
      grp.position.set(cp.x, cp.y, 0);
      worldGroup.add(grp);
      checkpointMeshes.push({ grp: grp, lantern: lantern });
    });

    // 8. Gerbang Cahaya (Goal Portal)
    goalGroup = new T.Group();
    const pillarMat = new T.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.38, metalness: 0.25 });
    const trimMat = new T.MeshStandardMaterial({ color: 0xf5c242, roughness: 0.28, metalness: 0.72 });
    [-1.25, 1.25].forEach(function (x) {
      const pil = new T.Mesh(new T.BoxGeometry(0.55, 3.6, 0.7), pillarMat);
      pil.position.set(x, 1.8, 0);
      pil.castShadow = true;
      goalGroup.add(pil);
    });
    const lintel = new T.Mesh(new T.BoxGeometry(3.4, 0.55, 0.85), trimMat);
    lintel.position.set(0, 3.7, 0);
    goalGroup.add(lintel);
    const portalDisc = new T.Mesh(
      new T.CircleGeometry(1.18, 24),
      new T.MeshBasicMaterial({ color: state.goal.unlocked ? 0x38f2ff : 0xff4d6d, transparent: true, opacity: 0.68, side: T.DoubleSide })
    );
    portalDisc.position.set(0, 1.85, 0);
    goalGroup.add(portalDisc);
    const crownStar = new T.Mesh(starGeo, new T.MeshBasicMaterial({ color: 0xffd166 }));
    crownStar.scale.setScalar(0.85);
    crownStar.position.set(0, 4.45, 0);
    goalGroup.add(crownStar);
    goalGroup.position.set(state.goal.x, state.goal.y, 0);
    goalGroup.userData = { disc: portalDisc, crownStar: crownStar };
    worldGroup.add(goalGroup);

    // 9. Musuh
    state.enemies.forEach(function (e) {
      const m = buildEnemyMesh(e);
      m.position.set(e.x, e.y, 0);
      worldGroup.add(m);
      enemyMeshes.set(e.id, m);
    });

    // Update UI awal
    hudMapDot.style.background = pal.swatch;
    hudMapDot.style.boxShadow = "0 0 8px " + pal.swatch;
    hudMapLabel.textContent = "Map " + level.id + "/10";
    startMapDesc.textContent = "Map " + level.id + " · " + level.name + " — " + level.subtitle + ".";
    pauseMapInfo.textContent = "Map " + level.id + " · " + level.name;
    syncHud();
  }

  // =========================================================================
  // UI, MODAL, & PROGRESS
  // =========================================================================
  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toastEl.hidden = true;
    }, 2200);
  }

  function syncHud() {
    const pl = state.player;
    let h = "";
    for (let i = 0; i < pl.maxHp; i++) h += i < pl.hp ? "♥" : "♡";
    hudHearts.textContent = h;
    hudShield.hidden = !pl.shield;
    hudCrystals.textContent = String(state.crystalCount);
    hudStars.textContent = state.starsCollected + "/3";
    hudScore.textContent = String(state.score);

    const boss = state.enemies.find(function (e) { return e.type === "boss"; });
    if (boss && boss.alive && state.mode === "playing" && state.player.x > 52) {
      bossHud.hidden = false;
      bossFill.style.width = Math.max(0, (boss.hp / boss.maxHp) * 100) + "%";
    } else {
      bossHud.hidden = true;
    }

    const touchVisible = state.mode === "playing" && isTouchPreferred();
    touchControls.hidden = !touchVisible;
  }

  function isTouchPreferred() {
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    return coarse || window.innerWidth <= 820;
  }

  function renderMapModal() {
    const totals = C.countProgressTotals(progress);
    progressSummary.textContent =
      totals.maps + "/" + totals.totalMaps + " map selesai · ★ " + totals.stars + "/" + totals.maxStars;

    // Strip Kostum Pilo
    const unlockedSkins = C.getUnlockedSkins(progress);
    skinsRow.textContent = "";
    C.SKINS.forEach(function (skin) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "skin-btn" + (progress.selectedSkin === skin.id ? " is-selected" : "");
      const unlocked = unlockedSkins.indexOf(skin.id) >= 0;
      btn.disabled = !unlocked;
      btn.title = unlocked ? "Pilih kostum " + skin.name : "Syarat: " + skin.desc;
      const dot = document.createElement("span");
      dot.className = "skin-swatch";
      dot.style.background = "#" + skin.tunic.toString(16).padStart(6, "0");
      btn.appendChild(dot);
      const lbl = document.createElement("span");
      lbl.textContent = unlocked ? skin.name : "🔒 " + skin.name;
      btn.appendChild(lbl);
      btn.addEventListener("click", function () {
        if (!unlocked) return;
        progress.selectedSkin = skin.id;
        C.saveProgress(progress);
        applySkinToPilo(skin.id);
        renderMapModal();
        showToast("Kostum dipakai: " + skin.name);
      });
      skinsRow.appendChild(btn);
    });

    // Grid 10 Map
    mapGrid.textContent = "";
    C.LEVELS.forEach(function (lv) {
      const pal = C.BIOME_PALETTES[lv.biome];
      const key = String(lv.id);
      const done = !!(progress.completed && progress.completed[key]);
      const st = Number(progress.bestStars && progress.bestStars[key]) || 0;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "map-card" + (lv.id === currentLevelId ? " is-current" : "");

      const top = document.createElement("div");
      top.className = "map-card-top";
      const num = document.createElement("span");
      num.textContent = "MAP " + lv.id;
      const badge = document.createElement("span");
      badge.className = "map-card-badge";
      badge.style.background = pal.swatch;
      top.appendChild(num);
      top.appendChild(badge);
      card.appendChild(top);

      const title = document.createElement("div");
      title.className = "map-card-name";
      title.textContent = lv.name;
      card.appendChild(title);

      const stars = document.createElement("div");
      stars.className = "map-card-stars";
      stars.textContent = "★".repeat(st) + "☆".repeat(3 - st);
      card.appendChild(stars);

      const status = document.createElement("div");
      status.className = "map-card-status";
      status.textContent = done ? "✓ Selesai" : lv.id === 10 ? "⚔ Bos Akhir" : "Siap main";
      card.appendChild(status);

      card.addEventListener("click", function () {
        mapModal.hidden = true;
        loadLevel(lv.id, "playing");
      });
      mapGrid.appendChild(card);
    });
  }

  function closeAllModals() {
    mapModal.hidden = true;
    pauseModal.hidden = true;
    gameoverModal.hidden = true;
    victoryModal.hidden = true;
  }

  function loadLevel(levelId, mode) {
    currentLevelId = levelId;
    state = C.createInitialState(levelId, { startMode: mode || "playing" });
    closeAllModals();
    startOverlay.hidden = state.mode !== "start";
    rebuildWorld(levelId);
    camX = state.player.x + 2.5;
    camY = state.player.y + 3.2;
    audio.unlock();
    audio.syncMusicLoop();
    focusGameCanvas();
  }

  function openMapModal() {
    if (state.mode === "playing") {
      state.mode = "paused";
      audio.stopMusicLoop();
    }
    renderMapModal();
    mapModal.hidden = false;
    pauseModal.hidden = true;
    syncHud();
  }

  function togglePause() {
    if (!mapModal.hidden) {
      mapModal.hidden = true;
      if (state.mode === "paused" && startOverlay.hidden) {
        state.mode = "playing";
        audio.syncMusicLoop();
        focusGameCanvas();
      }
      syncHud();
      return;
    }
    if (state.mode === "playing") {
      state.mode = "paused";
      pauseModal.hidden = false;
      audio.stopMusicLoop();
    } else if (state.mode === "paused") {
      state.mode = "playing";
      pauseModal.hidden = true;
      audio.syncMusicLoop();
      focusGameCanvas();
    }
    syncHud();
  }

  function handleVictory() {
    audio.stopMusicLoop();
    const key = String(state.levelId);
    const prevUnlocked = C.getUnlockedSkins(progress);
    progress.completed[key] = true;
    progress.bestStars[key] = Math.max(progress.bestStars[key] || 0, state.starsCollected);
    const prevBest = progress.bestScore[key] || 0;
    if (state.score > prevBest) {
      progress.totalScore += state.score - prevBest;
      progress.bestScore[key] = state.score;
    }
    C.saveProgress(progress);
    const newUnlocked = C.getUnlockedSkins(progress).filter(function (id) {
      return prevUnlocked.indexOf(id) < 0;
    });

    const isFinale = state.levelId >= C.LEVELS.length;
    victoryBadge.textContent = isFinale ? "PETUALANGAN TAMAT!" : "MAP SELESAI!";
    victoryTitle.textContent = isFinale ? "Raja Golem Langit Kalah!" : state.level.name + " Selesai!";
    victoryStars.textContent = "★".repeat(state.starsCollected) + "☆".repeat(3 - state.starsCollected);
    victoryStats.textContent = "Skor: " + state.score + " · Kristal: " + state.crystalCount;
    if (newUnlocked.length > 0) {
      const sk = C.SKINS.find(function (s) { return s.id === newUnlocked[0]; });
      victoryUnlock.textContent = "🎉 Kostum baru terbuka: " + (sk ? sk.name : newUnlocked[0]) + "!";
      victoryUnlock.hidden = false;
    } else {
      victoryUnlock.hidden = true;
    }
    btnNextMap.textContent = isFinale ? "Main Lagi dari Map 1" : "Map " + (state.levelId + 1) + " →";
    victoryModal.hidden = false;
    syncHud();
  }

  function focusGameCanvas() {
    try { window.focus(); } catch (e) {}
    try { canvas.focus({ preventScroll: true }); } catch (e) {}
  }

  // Event tombol UI
  btnStart.addEventListener("click", function () {
    audio.unlock();
    state.mode = "playing";
    startOverlay.hidden = true;
    audio.syncMusicLoop();
    focusGameCanvas();
    syncHud();
  });
  btnOpenMapsStart.addEventListener("click", openMapModal);
  btnMap.addEventListener("click", openMapModal);
  btnCloseMaps.addEventListener("click", function () {
    mapModal.hidden = true;
    if (state.mode === "paused" && startOverlay.hidden) {
      state.mode = "playing";
      audio.syncMusicLoop();
      focusGameCanvas();
    }
    syncHud();
  });
  btnAudio.addEventListener("click", function () {
    audio.unlock();
    const muted = audio.toggleMute();
    btnAudio.classList.toggle("is-muted", muted);
    showToast(muted ? "Suara dimatikan" : "Suara aktif");
  });
  btnToggleMusic.addEventListener("click", function () {
    const on = audio.toggleMusic();
    btnToggleMusic.textContent = "Musik: " + (on ? "Nyala" : "Mati");
  });
  btnPause.addEventListener("click", togglePause);
  btnResume.addEventListener("click", togglePause);
  btnRestartPause.addEventListener("click", function () { loadLevel(currentLevelId, "playing"); });
  btnMapsPause.addEventListener("click", openMapModal);
  btnRetry.addEventListener("click", function () { loadLevel(currentLevelId, "playing"); });
  btnMapsOver.addEventListener("click", openMapModal);
  btnReplayWin.addEventListener("click", function () { loadLevel(currentLevelId, "playing"); });
  btnMapsWin.addEventListener("click", openMapModal);
  btnNextMap.addEventListener("click", function () {
    const nxt = state.levelId >= C.LEVELS.length ? 1 : state.levelId + 1;
    loadLevel(nxt, "playing");
  });

  if (btnTheme) {
    btnTheme.addEventListener("click", function () {
      const cur = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
      const nxt = cur === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", nxt);
      try { localStorage.setItem("theme", nxt); } catch (e) {}
    });
  }

  // =========================================================================
  // KONTROL KEYBOARD & MULTI-TOUCH MOBILE
  // =========================================================================
  const input = { left: false, right: false, jump: false, dash: false };
  const keyState = {};
  const touchPointers = { left: new Set(), right: new Set(), jump: new Set(), dash: new Set() };

  function syncInput() {
    input.left = !!(keyState.ArrowLeft || keyState.KeyA || touchPointers.left.size > 0);
    input.right = !!(keyState.ArrowRight || keyState.KeyD || touchPointers.right.size > 0);
    input.jump = !!(keyState.Space || keyState.ArrowUp || keyState.KeyW || touchPointers.jump.size > 0);
    input.dash = !!(keyState.ShiftLeft || keyState.ShiftRight || keyState.KeyX || keyState.KeyK || touchPointers.dash.size > 0);
    touchLeft.classList.toggle("is-pressed", touchPointers.left.size > 0);
    touchRight.classList.toggle("is-pressed", touchPointers.right.size > 0);
    touchJump.classList.toggle("is-pressed", touchPointers.jump.size > 0);
    touchDash.classList.toggle("is-pressed", touchPointers.dash.size > 0);
  }

  window.addEventListener("keydown", function (e) {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].indexOf(e.code) >= 0) {
      e.preventDefault();
    }
    if (e.code === "KeyP" || e.code === "Escape") {
      if (state.mode === "playing" || state.mode === "paused" || !mapModal.hidden) {
        togglePause();
      }
      return;
    }
    if (e.code === "KeyR" && (state.mode === "playing" || state.mode === "gameover")) {
      loadLevel(currentLevelId, "playing");
      return;
    }
    if (e.code === "Enter" && state.mode === "start" && mapModal.hidden) {
      btnStart.click();
      return;
    }
    keyState[e.code] = true;
    audio.unlock();
    syncInput();
  });

  window.addEventListener("keyup", function (e) {
    keyState[e.code] = false;
    syncInput();
  });

  window.addEventListener("blur", function () {
    Object.keys(keyState).forEach(function (k) { keyState[k] = false; });
    Object.keys(touchPointers).forEach(function (k) { touchPointers[k].clear(); });
    syncInput();
  });

  canvas.addEventListener("pointerdown", function () {
    focusGameCanvas();
    audio.unlock();
  });

  function bindTouchAction(el, name) {
    el.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      audio.unlock();
      el.setPointerCapture(e.pointerId);
      touchPointers[name].add(e.pointerId);
      syncInput();
    });
    const end = function (e) {
      touchPointers[name].delete(e.pointerId);
      syncInput();
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  // Dukungan geser jari mulus antara ◀ dan ▶
  const dpad = document.getElementById("touch-dpad");
  function updateDpadPointer(e) {
    const rLeft = touchLeft.getBoundingClientRect();
    const rRight = touchRight.getBoundingClientRect();
    const mid = (rLeft.right + rRight.left) * 0.5;
    touchPointers.left.delete(e.pointerId);
    touchPointers.right.delete(e.pointerId);
    if (e.clientX < mid) touchPointers.left.add(e.pointerId);
    else touchPointers.right.add(e.pointerId);
    syncInput();
  }
  dpad.addEventListener("pointerdown", function (e) {
    e.preventDefault();
    audio.unlock();
    dpad.setPointerCapture(e.pointerId);
    updateDpadPointer(e);
  });
  dpad.addEventListener("pointermove", function (e) {
    if (touchPointers.left.has(e.pointerId) || touchPointers.right.has(e.pointerId)) {
      updateDpadPointer(e);
    }
  });
  const clearDpad = function (e) {
    touchPointers.left.delete(e.pointerId);
    touchPointers.right.delete(e.pointerId);
    syncInput();
  };
  dpad.addEventListener("pointerup", clearDpad);
  dpad.addEventListener("pointercancel", clearDpad);

  bindTouchAction(touchJump, "jump");
  bindTouchAction(touchDash, "dash");

  // =========================================================================
  // RESIZE VIEWPORT & LAYAR PENUH DINAMIS
  // =========================================================================
  let lastW = 0;
  let lastH = 0;
  function syncViewportSize() {
    const w = Math.max(1, Math.floor(window.innerWidth || document.documentElement.clientWidth || 1280));
    const h = Math.max(1, Math.floor(window.innerHeight || document.documentElement.clientHeight || 720));
    if (w !== lastW || h !== lastH) {
      lastW = w;
      lastH = h;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(w, h, false);
      const framing = C.computeCameraFraming(w / h);
      camera.fov = framing.fov;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      syncHud();
    }
  }
  window.addEventListener("resize", syncViewportSize);
  window.addEventListener("orientationchange", syncViewportSize);
  if (window.visualViewport) window.visualViewport.addEventListener("resize", syncViewportSize);
  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(syncViewportSize).observe(document.documentElement);
  }

  // =========================================================================
  // EFEK EVENT SIMULASI
  // =========================================================================
  function processEvents() {
    for (let i = 0; i < state.events.length; i++) {
      const ev = state.events[i];
      if (ev.type === "jump" || ev.type === "double_jump") {
        audio.play(ev.type);
        spawnBurst(ev.x, ev.y + 0.1, 0, ev.type === "double_jump" ? 0x5ef2ff : 0xffffff, 8, 2.8);
      } else if (ev.type === "dash") {
        audio.play("dash");
        spawnBurst(ev.x, ev.y, 0, 0x38f2ff, 12, 4.4);
      } else if (ev.type === "spring" || ev.type === "bounce") {
        audio.play(ev.type);
        spawnBurst(ev.x, ev.y + 0.3, 0, ev.type === "spring" ? 0x20c9b7 : 0xf43f5e, 12, 4.2);
      } else if (ev.type === "crystal") {
        audio.play("crystal");
        spawnBurst(ev.x, ev.y, 0, 0xffd166, 7, 2.8);
      } else if (ev.type === "star") {
        audio.play("star");
        spawnBurst(ev.x, ev.y, 0, 0xffe066, 20, 5.2);
        showToast("★ Bintang Rahasia " + ev.count + "/3!");
      } else if (ev.type === "crate_break") {
        audio.play("crate_break");
        spawnBurst(ev.x, ev.y, 0, 0xf59e0b, 14, 4.6);
      } else if (ev.type === "shield_gain") {
        audio.play("shield_gain");
        showToast("🛡 Perisai Cahaya aktif!");
      } else if (ev.type === "heart_gain") {
        audio.play("heart_gain");
        showToast("♥ Nyawa bertambah!");
      } else if (ev.type === "stomp") {
        audio.play("stomp");
        spawnBurst(ev.x, ev.y, 0, 0xfff3b0, 14, 4.5);
        if (ev.combo >= 2) showToast("Kombo Injak ×" + ev.combo + " (+" + ev.gain + ")");
      } else if (ev.type === "checkpoint") {
        audio.play("checkpoint");
        spawnBurst(ev.x, ev.y + 2.5, 0, 0x38f2ff, 18, 4.5);
        showToast("Lentera Suar aktif — Checkpoint tersimpan!");
      } else if (ev.type === "hurt" || ev.type === "shield_break") {
        audio.play(ev.type);
        spawnBurst(ev.x, ev.y, 0, ev.type === "shield_break" ? 0x5ef2ff : 0xff5b6e, 14, 4.5);
      } else if (ev.type === "respawn") {
        spawnBurst(ev.x, ev.y + 0.6, 0, 0x5ef2ff, 14, 4.0);
      } else if (ev.type === "boss_slam") {
        audio.play("boss_slam");
        spawnBurst(ev.x, ev.y + 0.2, 0, 0xf5c242, 16, 5.2);
      } else if (ev.type === "boss_hit") {
        audio.play("boss_hit");
        spawnBurst(ev.x, ev.y, 0, 0xffd166, 22, 6.0);
      } else if (ev.type === "boss_defeated") {
        audio.play("boss_defeated");
        spawnBurst(ev.x, ev.y, 0, 0x38f2ff, 34, 7.5);
        showToast("Gerbang Cahaya terbuka! Masuki portal!");
      } else if (ev.type === "gameover") {
        audio.stopMusicLoop();
        audio.play("gameover");
        gameoverStats.textContent = "Skor: " + state.score + " · Kristal: " + state.crystalCount + " · ★ " + state.starsCollected + "/3";
        gameoverModal.hidden = false;
      } else if (ev.type === "victory") {
        audio.play("victory");
        spawnBurst(ev.x, ev.y + 1.8, 0, 0xffd166, 30, 6.5);
        handleVictory();
      }
    }
    if (state.events.length > 0) syncHud();
  }

  // =========================================================================
  // LOOP UTAMA RENDER & FISIKA FIXED-TIMESTEP
  // =========================================================================
  let accumulator = 0;
  let lastTs = performance.now();
  let camX = state.player.x + 2.5;
  let camY = state.player.y + 3.2;

  function renderFrame(dt, elapsed) {
    syncViewportSize();
    const pl = state.player;
    const framing = C.computeCameraFraming(camera.aspect);

    // Posisikan Pilo + animasi lari / lompat / dash / syal
    piloMesh.position.set(pl.x, pl.y, 0);
    const targetYaw = pl.facing >= 0 ? 0 : Math.PI;
    piloMesh.rotation.y += (targetYaw - piloMesh.rotation.y) * Math.min(1, dt * 16);
    piloMesh.scale.set(pl.squashX, pl.squashY, (pl.squashX + pl.squashY) * 0.5 > 0 ? 1 / Math.sqrt(pl.squashX * pl.squashY) : 1);
    piloMesh.visible = pl.invuln <= 0 || Math.floor(elapsed * 20) % 2 === 0;

    const u = piloMesh.userData;
    u.bodyPivot.rotation.z = pl.spinAngle > 0 ? -pl.spinAngle : pl.dashTimer > 0 ? -0.25 : 0;
    const moving = pl.grounded && Math.abs(pl.vx) > 0.4;
    const swing = moving ? Math.sin(pl.animPhase) * 0.65 : !pl.grounded ? 0.45 : Math.sin(elapsed * 2.5) * 0.05;
    u.legL.rotation.z = swing;
    u.legR.rotation.z = -swing;
    u.armL.rotation.z = -swing * 0.85;
    u.armR.rotation.z = swing * 0.85;
    u.scarfTail1.rotation.z = 0.08 + Math.sin(elapsed * 10) * 0.14 + Math.abs(pl.vx) * 0.025;
    u.scarfTail2.rotation.z = 0.1 + Math.sin(elapsed * 12 + 0.8) * 0.22;
    u.jetFlame.visible = pl.dashTimer > 0;
    if (u.jetFlame.visible) u.jetFlame.scale.set(1, 0.85 + Math.random() * 0.45, 1);
    u.shieldBubble.visible = pl.shield;
    if (pl.shield) {
      const s = 0.96 + Math.sin(elapsed * 6) * 0.04;
      u.shieldBubble.scale.setScalar(s);
    }

    // Proyeksi bayangan kontak tepat ke permukaan platform terdekat di bawah kaki
    let shadowY = -999;
    for (let i = 0; i < state.platforms.length; i++) {
      const p = state.platforms[i];
      if (p.kind === "crumble" && p.crumbleState === "gone") continue;
      if (pl.x >= p.x - 0.15 && pl.x <= p.x + p.w + 0.15 && p.y + p.h <= pl.y + 0.15) {
        if (p.y + p.h > shadowY) shadowY = p.y + p.h;
      }
    }
    if (shadowY > -500) {
      const hAbove = Math.max(0, pl.y - shadowY);
      contactShadow.visible = true;
      contactShadow.position.set(pl.x, shadowY + 0.03, 0);
      const sScale = Math.max(0.4, 1.0 - hAbove * 0.09);
      contactShadow.scale.setScalar(sScale);
      contactShadow.material.opacity = Math.max(0.14, 0.72 - hAbove * 0.09);
    } else {
      contactShadow.visible = false;
    }

    // Sinkron platform moving, crumble, dan bouncy
    for (let i = 0; i < state.platforms.length; i++) {
      const p = state.platforms[i];
      const m = platformMeshes[i];
      if (!m) continue;
      const shakeX = p.kind === "crumble" && p.crumbleState === "shaking" ? Math.sin(elapsed * 55) * 0.09 : 0;
      m.position.set(p.x + p.w * 0.5 + shakeX, p.y, 0);
      if (p.kind === "crumble") {
        m.visible = p.crumbleState !== "gone";
        if (m.userData.crumbleMats) {
          const op = p.crumbleState === "shaking" ? 0.55 + Math.sin(elapsed * 30) * 0.2 : 1;
          m.userData.crumbleMats.forEach(function (mat) { mat.opacity = op; });
        }
      } else if (p.kind === "bouncy") {
        m.scale.set(1 + p.bounceAnim * 0.12, 1 - p.bounceAnim * 0.28, 1);
      }
    }

    // Sinkron pegas
    for (let i = 0; i < state.springs.length; i++) {
      const s = state.springs[i];
      springMeshes[i].pad.position.y = 0.34 + s.anim * 0.42;
    }

    // Sinkron peti relik
    for (let i = 0; i < state.crates.length; i++) {
      crateMeshes[i].visible = !state.crates[i].broken;
    }

    // Sinkron kristal (termasuk kristal baru yang keluar dari peti!)
    while (crystalMeshes.length < state.crystals.length) {
      const c = state.crystals[crystalMeshes.length];
      const mesh = new T.Mesh(
        new T.OctahedronGeometry(0.3, 0),
        new T.MeshStandardMaterial({ color: 0xffd166, emissive: 0xb45309, emissiveIntensity: 0.45, metalness: 0.65, roughness: 0.2 })
      );
      worldGroup.add(mesh);
      crystalMeshes.push({ mesh: mesh, data: c });
    }
    for (let i = 0; i < crystalMeshes.length; i++) {
      const item = crystalMeshes[i];
      item.mesh.visible = !item.data.collected;
      if (!item.data.collected) {
        item.mesh.position.set(item.data.x, item.data.y + Math.sin(elapsed * 3.5 + i * 0.6) * 0.14, 0);
        item.mesh.rotation.y = elapsed * 2.4 + i;
      }
    }

    // Sinkron bintang rahasia
    for (let i = 0; i < state.stars.length; i++) {
      const st = state.stars[i];
      const grp = starMeshes[i];
      grp.visible = !st.collected;
      if (!st.collected) {
        grp.position.set(st.x, st.y + Math.sin(elapsed * 2.6 + i) * 0.22, 0);
        grp.rotation.y = elapsed * 1.9 + i;
      }
    }

    // Sinkron checkpoint
    for (let i = 0; i < state.checkpoints.length; i++) {
      const cp = state.checkpoints[i];
      const lantern = checkpointMeshes[i].lantern;
      if (cp.activated) {
        lantern.material.color.setHex(0x38f2ff);
        lantern.material.emissive.setHex(0x0ea5e9);
        lantern.material.emissiveIntensity = 1.1;
        lantern.rotation.y = elapsed * 2.5;
      }
    }

    // Sinkron portal goal
    if (goalGroup) {
      goalGroup.userData.disc.material.color.setHex(state.goal.unlocked ? 0x38f2ff : 0xff4d6d);
      goalGroup.userData.disc.scale.setScalar(0.94 + Math.sin(elapsed * 5) * 0.06);
      goalGroup.userData.crownStar.rotation.y = elapsed * 1.8;
    }

    // Sinkron musuh (termasuk minion yang dipanggil bos!)
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      let m = enemyMeshes.get(e.id);
      if (!m && e.alive) {
        m = buildEnemyMesh(e);
        worldGroup.add(m);
        enemyMeshes.set(e.id, m);
      }
      if (!m) continue;
      m.visible = e.alive;
      if (!e.alive) continue;
      m.position.set(e.x, e.y, 0);
      m.rotation.y = e.facing >= 0 ? 0 : Math.PI;
      if (m.userData.wings) {
        const flap = Math.sin(elapsed * 18 + i) * 0.55;
        m.userData.wings[0].rotation.x = flap;
        m.userData.wings[1].rotation.x = -flap;
      }
      if (m.userData.spinRoll) {
        m.rotation.z = -e.x * 2.2;
      }
      if (e.type === "boss" && m.userData.halo) {
        m.userData.halo.rotation.z = elapsed * 2.4;
        m.userData.gem.rotation.y = elapsed * 3.0;
        if (e.flash > 0) {
          m.userData.torsoMat.color.setHex(0xffffff);
        } else if (e.bossState === "telegraph") {
          m.userData.torsoMat.color.setHex(0xf59e0b);
        } else {
          m.userData.torsoMat.color.setHex(0x475569);
        }
      }
    }

    // Prop berputar (kincir angin Bukit Angin)
    for (let i = 0; i < spinningProps.length; i++) {
      spinningProps[i].rotation.z = -elapsed * 1.1;
    }

    // Update partikel ledakan
    for (let i = burstParticles.length - 1; i >= 0; i--) {
      const pt = burstParticles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        scene.remove(pt.mesh);
        pt.mesh.material.dispose();
        burstParticles.splice(i, 1);
      } else {
        pt.vy -= 12 * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        const r = Math.max(0, pt.life / pt.maxLife);
        pt.mesh.material.opacity = r;
        pt.mesh.scale.setScalar(pt.baseScale * (0.6 + (1 - r) * 0.7));
      }
    }

    // Partikel atmosfer melayang lembut
    if (ambientPoints) {
      const arr = ambientPoints.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i += 3) {
        if (state.biome === "snow") {
          arr[i + 1] -= dt * 1.6;
          if (arr[i + 1] < -4) arr[i + 1] = 12;
        } else if (state.biome === "volcano") {
          arr[i + 1] += dt * 1.8;
          if (arr[i + 1] > 12) arr[i + 1] = -4;
        } else {
          arr[i + 1] += Math.sin(elapsed * 1.2 + i) * dt * 0.25;
        }
      }
      ambientPoints.geometry.attributes.position.needsUpdate = true;
    }

    // Kamera follow halus dengan look-ahead & sedikit sudut atas 3D
    const lookX =
      state.mode === "start"
        ? pl.x + 2.8 + Math.sin(elapsed * 0.45) * 0.6
        : pl.x + pl.facing * framing.lookAheadX;
    const lookY = state.mode === "start" ? pl.y + 1.8 : Math.max(-1.0, pl.y + framing.lookOffsetY);
    camX += (lookX - camX) * Math.min(1, dt * 6.5);
    camY += (lookY - camY) * Math.min(1, dt * 5.2);

    const shakeMag = state.shake * 0.45;
    const sx = shakeMag > 0.01 ? (Math.random() - 0.5) * shakeMag : 0;
    const sy = shakeMag > 0.01 ? (Math.random() - 0.5) * shakeMag : 0;

    camera.position.set(camX + sx, camY + framing.camOffsetY + sy, framing.distZ);
    camera.lookAt(camX, camY, 0);

    // Sun shadow frustum selalu mengikuti Pilo agar bayangan tajam sepanjang map
    sunLight.position.set(pl.x + 12, pl.y + 22, 16);
    sunLight.target.position.set(pl.x, pl.y, 0);
    sunLight.target.updateMatrixWorld();

    if (skyDome) skyDome.position.copy(camera.position);

    renderer.render(scene, camera);
  }

  function tick(ts) {
    window.requestAnimationFrame(tick);
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    if (state.mode === "playing") {
      accumulator += dt;
      while (accumulator >= C.FIXED_DT) {
        C.stepSimulation(state, input, C.FIXED_DT);
        processEvents();
        accumulator -= C.FIXED_DT;
      }
      if (state.hasBoss && !state.bossDefeated) syncHud();
    } else {
      accumulator = 0;
    }

    renderFrame(dt, ts / 1000);
  }

  // Mulai di Map 1 dengan panggung 3D hidup langsung di balik layar awal
  loadLevel(1, "start");
  window.requestAnimationFrame(tick);
})();
