/*
 * Dino Run — game pelari dinosaurus low-poly 2.5D orisinal.
 * Tanpa dependensi luar, berjalan langsung dari disk (file://) maupun server HTTP.
 */
(function (root) {
  "use strict";

  // ---------------------------------------------------------------------------
  // Konstanta inti & fisika (berbagi antara game, thumbnail, dan uji Node)
  // ---------------------------------------------------------------------------
  var W = 960;
  var H = 360;
  var GROUND_Y = 286;
  var DINO_X = 148;

  var START_SPEED = 360;
  var MAX_SPEED = 740;
  var SPEED_RAMP_SECONDS = 90;
  var GAP_TIGHTEN_SECONDS = 180;
  var SCORE_PER_DIST = 0.032;

  var JUMP_VELOCITY = 610;
  var GRAVITY = -1950;
  var HOLD_ACCEL = 980;
  var HOLD_MAX_TIME = 0.18;
  var FAST_FALL_MULT = 2.8;
  var COYOTE_TIME = 0.06;
  var JUMP_BUFFER_TIME = 0.10;
  var RESTART_GUARD_MS = 280;

  var STORAGE_KEY = "dino-run-v1";

  // Hitbox seragam untuk semua 6 dinosaurus agar skor tetap adil.
  var DINO_HITBOX_STAND = { offsetX: -20, width: 40, bottomOffset: 2, height: 52 };
  var DINO_HITBOX_DUCK = { offsetX: -22, width: 46, bottomOffset: 2, height: 28 };

  var DINOS = [
    {
      id: "velociraptor",
      name: "Velociraptor",
      unlockAt: 0,
      tagline: "Cepat dan gesit, sahabat pelari pemula.",
      body: "#199B92",
      bodyDark: "#0F6E6A",
      bodyLight: "#33B9AE",
      belly: "#F48A3B",
      accent: "#FFE09E",
      eye: "#0F172A"
    },
    {
      id: "parasaurolophus",
      name: "Parasaurolophus",
      unlockAt: 500,
      tagline: "Jambul merah mencolok dengan langkah mantap.",
      body: "#F0B429",
      bodyDark: "#C28311",
      bodyLight: "#FCD34D",
      belly: "#FCE8BE",
      accent: "#DC3A3A",
      eye: "#1A1205"
    },
    {
      id: "triceratops",
      name: "Triceratops",
      unlockAt: 2000,
      tagline: "Tiga tanduk kokoh yang menerobos lembah purba.",
      body: "#4B73B0",
      bodyDark: "#2F4E7E",
      bodyLight: "#6B95D1",
      belly: "#C7DAF3",
      accent: "#F7F3E6",
      eye: "#0C1524"
    },
    {
      id: "stegosaurus",
      name: "Stegosaurus",
      unlockAt: 5000,
      tagline: "Deretan lempeng punggung jingga yang ikonik.",
      body: "#4F9954",
      bodyDark: "#316935",
      bodyLight: "#6FB874",
      belly: "#CBE8C0",
      accent: "#E86F2C",
      eye: "#0D1A0E"
    },
    {
      id: "trex",
      name: "T. rex",
      unlockAt: 12000,
      tagline: "Penguasa zaman purba dengan rahang raksasa.",
      body: "#C2463A",
      bodyDark: "#872A22",
      bodyLight: "#DE6859",
      belly: "#F4DFC8",
      accent: "#FFF6E5",
      eye: "#1F0A08"
    },
    {
      id: "apatosaurus",
      name: "Apatosaurus",
      unlockAt: 25000,
      tagline: "Leher panjang anggun yang menunduk super rendah.",
      body: "#7F6BC7",
      bodyDark: "#534291",
      bodyLight: "#A190E0",
      belly: "#DBD3F7",
      accent: "#F5C451",
      eye: "#161029"
    }
  ];

  var OBSTACLE_SPECS = {
    "boulder-twin": {
      kind: "boulder-twin",
      visualW: 78,
      visualH: 46,
      hitOffsetX: 10,
      hitW: 58,
      hitBottom: 0,
      hitH: 34,
      cause: "Kamu menabrak batu kembar"
    },
    "boulder-moss": {
      kind: "boulder-moss",
      visualW: 66,
      visualH: 50,
      hitOffsetX: 9,
      hitW: 48,
      hitBottom: 0,
      hitH: 36,
      cause: "Kamu menabrak batu berlumut"
    },
    "boulder-claw": {
      kind: "boulder-claw",
      visualW: 60,
      visualH: 54,
      hitOffsetX: 8,
      hitW: 44,
      hitBottom: 0,
      hitH: 41,
      cause: "Kamu menabrak batu bergurat"
    },
    "skull": {
      kind: "skull",
      visualW: 76,
      visualH: 52,
      hitOffsetX: 10,
      hitW: 56,
      hitBottom: 0,
      hitH: 38,
      cause: "Kamu menabrak tengkorak purba"
    },
    "pit": {
      kind: "pit",
      visualW: 108,
      visualH: 74,
      hitOffsetX: 14,
      hitW: 80,
      hitBottom: -100,
      hitH: 100,
      cause: "Kamu jatuh ke jurang"
    },
    "ptero-low": {
      kind: "ptero-low",
      visualW: 74,
      visualH: 34,
      hitOffsetX: 10,
      hitW: 54,
      hitBottom: 14,
      hitH: 26,
      cause: "Kamu menabrak pterosaurus"
    },
    "ptero-mid": {
      kind: "ptero-mid",
      visualW: 74,
      visualH: 34,
      hitOffsetX: 10,
      hitW: 54,
      hitBottom: 39,
      hitH: 26,
      cause: "Kamu menabrak pterosaurus"
    },
    "ptero-double": {
      kind: "ptero-double",
      visualW: 78,
      visualH: 76,
      hitOffsetX: 10,
      hitW: 58,
      hitBottom: 39,
      hitH: 68,
      cause: "Kamu menabrak pterosaurus"
    }
  };

  // ---------------------------------------------------------------------------
  // Utilitas PRNG, tanggal, kurva kesulitan, fisika, tabrakan, dan progres
  // ---------------------------------------------------------------------------
  function formatDateKey(date) {
    var d = date instanceof Date ? date : new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function formatIndonesianDate(dateKey) {
    var months = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ];
    var parts = String(dateKey).split("-");
    if (parts.length !== 3) return dateKey;
    var y = Number(parts[0]);
    var m = Number(parts[1]) - 1;
    var d = Number(parts[2]);
    return d + " " + (months[m] || "") + " " + y;
  }

  function formatInt(n) {
    return Math.floor(Math.max(0, n)).toLocaleString("id-ID");
  }

  function hashSeed(str) {
    var h = 2166136261 >>> 0;
    var s = String(str);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function createDailySeed(dateKey) {
    return hashSeed("dino-run-daily-" + dateKey);
  }

  function createRng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function getSpeedAtTime(elapsedSeconds) {
    var t = Math.max(0, Math.min(1, elapsedSeconds / SPEED_RAMP_SECONDS));
    var eased = 1 - Math.pow(1 - t, 1.45);
    return START_SPEED + (MAX_SPEED - START_SPEED) * eased;
  }

  function getGapTightenFactor(elapsedSeconds) {
    var t = Math.max(0, Math.min(1, elapsedSeconds / GAP_TIGHTEN_SECONDS));
    return 1 - 0.22 * t;
  }

  function getPitWidth(speed, rng) {
    var ratio = (speed - START_SPEED) / (MAX_SPEED - START_SPEED);
    var minW = 78 + ratio * 22;
    var maxW = 104 + ratio * 48;
    return Math.round(minW + rng() * (maxW - minW));
  }

  function getHardMinGap(speed, prevKind, nextKind) {
    var gap = speed * 0.44 + 74;
    if (prevKind === "pit" || nextKind === "pit") {
      gap += speed * 0.12 + 48;
    }
    if (prevKind === "ptero-double" || nextKind === "ptero-double") {
      gap += speed * 0.10 + 30;
    }
    return Math.round(gap);
  }

  function pickObstacleKind(score, prevKind, rng) {
    var pool = [
      { kind: "boulder-twin", weight: 24 },
      { kind: "boulder-moss", weight: 24 },
      { kind: "boulder-claw", weight: 22 },
      { kind: "skull", weight: 18 }
    ];
    if (score >= 40 && prevKind !== "pit") {
      pool.push({ kind: "pit", weight: 16 });
    }
    if (score >= 60) {
      pool.push({ kind: "ptero-low", weight: 16 });
      pool.push({ kind: "ptero-mid", weight: 18 });
    }
    if (score >= 180 && prevKind !== "ptero-double") {
      pool.push({ kind: "ptero-double", weight: 13 });
    }
    var total = 0;
    for (var i = 0; i < pool.length; i++) total += pool[i].weight;
    var roll = rng() * total;
    for (var j = 0; j < pool.length; j++) {
      roll -= pool[j].weight;
      if (roll <= 0) return pool[j].kind;
    }
    return "boulder-twin";
  }

  function createObstacle(kind, x, speed, rng) {
    var spec = OBSTACLE_SPECS[kind] || OBSTACLE_SPECS["boulder-twin"];
    var width = kind === "pit" ? getPitWidth(speed, rng) : spec.visualW;
    var hitW = kind === "pit" ? Math.max(46, width - 28) : spec.hitW;
    return {
      kind: spec.kind,
      x: x,
      width: width,
      height: spec.visualH,
      hitOffsetX: kind === "pit" ? 14 : spec.hitOffsetX,
      hitW: hitW,
      hitBottom: spec.hitBottom,
      hitH: spec.hitH,
      cause: spec.cause,
      passed: false,
      seed: Math.floor(rng() * 100000)
    };
  }

  function computeSpawnGap(elapsedSeconds, speed, prevKind, nextKind, rng) {
    var tighten = getGapTightenFactor(elapsedSeconds);
    var hardMin = getHardMinGap(speed, prevKind, nextKind);
    var baseMin = Math.round(hardMin * 1.12);
    var spread = Math.round(speed * 0.42 + 120);
    var candidate = Math.round((baseMin + rng() * spread) * tighten);
    return Math.max(hardMin, candidate);
  }

  function getDinoHitbox(dinoX, feetY, ducking) {
    var box = ducking ? DINO_HITBOX_DUCK : DINO_HITBOX_STAND;
    return {
      left: dinoX + box.offsetX,
      right: dinoX + box.offsetX + box.width,
      bottom: feetY + box.bottomOffset,
      top: feetY + box.bottomOffset + box.height
    };
  }

  function getObstacleHitbox(ob) {
    return {
      left: ob.x + ob.hitOffsetX,
      right: ob.x + ob.hitOffsetX + ob.hitW,
      bottom: ob.hitBottom,
      top: ob.hitBottom + ob.hitH
    };
  }

  function rectsOverlap(a, b) {
    return a.left < b.right && a.right > b.left && a.bottom < b.top && a.top > b.bottom;
  }

  function isOverPit(dinoX, obstacles) {
    for (var i = 0; i < obstacles.length; i++) {
      var ob = obstacles[i];
      if (ob.kind !== "pit") continue;
      if (dinoX > ob.x + 12 && dinoX < ob.x + ob.width - 12) {
        return ob;
      }
    }
    return null;
  }

  function checkCollision(dinoX, feetY, ducking, obstacles) {
    var dinoBox = getDinoHitbox(dinoX, feetY, ducking);
    for (var i = 0; i < obstacles.length; i++) {
      var ob = obstacles[i];
      if (ob.kind === "pit") continue;
      if (rectsOverlap(dinoBox, getObstacleHitbox(ob))) {
        return ob;
      }
    }
    return null;
  }

  function createPlayerState() {
    return {
      feetY: 0,
      vy: 0,
      grounded: true,
      ducking: false,
      holdingJump: false,
      holdTime: 0,
      coyoteTimer: COYOTE_TIME,
      jumpBufferTimer: 0,
      overPitRef: null,
      fallingInPit: false
    };
  }

  function stepPlayerPhysics(player, input, obstacles, dt) {
    // input: { jumpPressed, jumpHeld, duckHeld }
    if (input.jumpPressed) {
      player.jumpBufferTimer = JUMP_BUFFER_TIME;
    } else {
      player.jumpBufferTimer = Math.max(0, player.jumpBufferTimer - dt);
    }

    var pitUnder = isOverPit(DINO_X, obstacles);
    if (player.grounded && pitUnder && !player.fallingInPit) {
      player.grounded = false;
      player.overPitRef = pitUnder;
    }

    if (player.grounded) {
      player.coyoteTimer = COYOTE_TIME;
    } else {
      player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
    }

    var jumped = false;
    if (player.jumpBufferTimer > 0 && player.coyoteTimer > 0 && !player.fallingInPit) {
      player.vy = JUMP_VELOCITY;
      player.grounded = false;
      player.holdingJump = true;
      player.holdTime = 0;
      player.coyoteTimer = 0;
      player.jumpBufferTimer = 0;
      player.ducking = false;
      player.overPitRef = null;
      jumped = true;
    }

    if (!input.jumpHeld) {
      player.holdingJump = false;
    }

    var landed = false;
    var fastLanded = false;
    var fellInPit = null;

    if (!player.grounded) {
      var accel = GRAVITY;
      if (player.holdingJump && player.vy > 0 && player.holdTime < HOLD_MAX_TIME) {
        accel += HOLD_ACCEL;
        player.holdTime += dt;
      }
      var fastFalling = false;
      if (input.duckHeld && !player.fallingInPit) {
        accel = GRAVITY * FAST_FALL_MULT;
        player.holdingJump = false;
        fastFalling = true;
      }
      player.vy += accel * dt;
      player.feetY += player.vy * dt;

      var pitNow = isOverPit(DINO_X, obstacles);
      if (player.feetY < 0 && pitNow && (player.coyoteTimer <= 0 || player.feetY < -8)) {
        player.fallingInPit = true;
        player.overPitRef = pitNow;
      }

      if (player.fallingInPit) {
        if (player.feetY <= -44) {
          fellInPit = player.overPitRef || pitNow || { kind: "pit", cause: OBSTACLE_SPECS.pit.cause };
        }
      } else if (!pitNow && player.feetY <= 0) {
        player.feetY = 0;
        player.vy = 0;
        player.grounded = true;
        player.holdingJump = false;
        player.holdTime = 0;
        landed = true;
        fastLanded = fastFalling;
      }
    }

    player.ducking = player.grounded && Boolean(input.duckHeld) && !player.fallingInPit;

    return {
      jumped: jumped,
      landed: landed,
      fastLanded: fastLanded,
      fellInPit: fellInPit
    };
  }

  function getUnlockedDinos(totalPoints) {
    return DINOS.filter(function (d) { return totalPoints >= d.unlockAt; });
  }

  function getNewlyUnlockedDinos(prevTotal, nextTotal) {
    return DINOS.filter(function (d) { return prevTotal < d.unlockAt && nextTotal >= d.unlockAt; });
  }

  function getNextLockedDino(totalPoints) {
    for (var i = 0; i < DINOS.length; i++) {
      if (totalPoints < DINOS[i].unlockAt) return DINOS[i];
    }
    return null;
  }

  function getDinoById(id) {
    for (var i = 0; i < DINOS.length; i++) {
      if (DINOS[i].id === id) return DINOS[i];
    }
    return DINOS[0];
  }

  function defaultProgress(todayKey) {
    return {
      totalPoints: 0,
      bestEndless: 0,
      selectedDino: DINOS[0].id,
      soundOn: false,
      daily: {
        date: todayKey,
        best: 0,
        tries: 0
      }
    };
  }

  function normalizeProgress(raw, todayKey) {
    var base = defaultProgress(todayKey);
    if (!raw || typeof raw !== "object") return base;
    base.totalPoints = Math.max(0, Math.floor(Number(raw.totalPoints) || 0));
    base.bestEndless = Math.max(0, Math.floor(Number(raw.bestEndless) || 0));
    base.soundOn = Boolean(raw.soundOn);
    var chosen = getDinoById(raw.selectedDino);
    base.selectedDino = base.totalPoints >= chosen.unlockAt ? chosen.id : DINOS[0].id;
    if (raw.daily && raw.daily.date === todayKey) {
      base.daily = {
        date: todayKey,
        best: Math.max(0, Math.floor(Number(raw.daily.best) || 0)),
        tries: Math.max(0, Math.floor(Number(raw.daily.tries) || 0))
      };
    }
    return base;
  }

  function applyRunResult(progress, mode, score, todayKey) {
    var cleanScore = Math.max(0, Math.floor(score));
    var prevTotal = progress.totalPoints;
    var next = normalizeProgress(progress, todayKey);
    next.totalPoints = prevTotal + cleanScore;
    if (mode === "daily") {
      next.daily.date = todayKey;
      next.daily.tries += 1;
      if (cleanScore > next.daily.best) next.daily.best = cleanScore;
    } else {
      if (cleanScore > next.bestEndless) next.bestEndless = cleanScore;
    }
    return {
      progress: next,
      unlocked: getNewlyUnlockedDinos(prevTotal, next.totalPoints)
    };
  }

  function computeCamera(viewW, viewH) {
    var vw = Math.max(1, Number(viewW) || W);
    var vh = Math.max(1, Number(viewH) || H);
    var targetLogicalW = vw < 640 ? 520 : 880;
    var scale = Math.min(vw / targetLogicalW, vh / 340);
    if (vw / scale < 480) {
      scale = vw / 480;
    }
    if (!isFinite(scale) || scale <= 0) {
      scale = 1;
    }
    var logicalW = vw / scale;
    var logicalH = vh / scale;
    var groundY;
    if (vw < 720 && logicalH > 460) {
      groundY = Math.round(logicalH * 0.72);
      groundY = Math.max(250, Math.min(logicalH - 110, groundY));
    } else {
      groundY = Math.round(logicalH * 0.78);
      groundY = Math.max(246, Math.min(logicalH - 68, groundY));
    }
    var camOffsetX = logicalW < 700 ? 48 : 0;
    return {
      viewW: vw,
      viewH: vh,
      scale: scale,
      logicalW: logicalW,
      logicalH: logicalH,
      groundY: groundY,
      camOffsetX: camOffsetX
    };
  }

  // Ekspor inti murni untuk uji Node & inspeksi
  var DinoRunCore = {
    W: W,
    H: H,
    GROUND_Y: GROUND_Y,
    DINO_X: DINO_X,
    START_SPEED: START_SPEED,
    MAX_SPEED: MAX_SPEED,
    SPEED_RAMP_SECONDS: SPEED_RAMP_SECONDS,
    GAP_TIGHTEN_SECONDS: GAP_TIGHTEN_SECONDS,
    SCORE_PER_DIST: SCORE_PER_DIST,
    JUMP_VELOCITY: JUMP_VELOCITY,
    GRAVITY: GRAVITY,
    HOLD_ACCEL: HOLD_ACCEL,
    HOLD_MAX_TIME: HOLD_MAX_TIME,
    FAST_FALL_MULT: FAST_FALL_MULT,
    COYOTE_TIME: COYOTE_TIME,
    JUMP_BUFFER_TIME: JUMP_BUFFER_TIME,
    DINO_HITBOX_STAND: DINO_HITBOX_STAND,
    DINO_HITBOX_DUCK: DINO_HITBOX_DUCK,
    DINOS: DINOS,
    OBSTACLE_SPECS: OBSTACLE_SPECS,
    computeCamera: computeCamera,
    formatDateKey: formatDateKey,
    formatIndonesianDate: formatIndonesianDate,
    formatInt: formatInt,
    hashSeed: hashSeed,
    createDailySeed: createDailySeed,
    createRng: createRng,
    getSpeedAtTime: getSpeedAtTime,
    getGapTightenFactor: getGapTightenFactor,
    getHardMinGap: getHardMinGap,
    pickObstacleKind: pickObstacleKind,
    createObstacle: createObstacle,
    computeSpawnGap: computeSpawnGap,
    getDinoHitbox: getDinoHitbox,
    getObstacleHitbox: getObstacleHitbox,
    rectsOverlap: rectsOverlap,
    isOverPit: isOverPit,
    checkCollision: checkCollision,
    createPlayerState: createPlayerState,
    stepPlayerPhysics: stepPlayerPhysics,
    getUnlockedDinos: getUnlockedDinos,
    getNewlyUnlockedDinos: getNewlyUnlockedDinos,
    getNextLockedDino: getNextLockedDino,
    getDinoById: getDinoById,
    defaultProgress: defaultProgress,
    normalizeProgress: normalizeProgress,
    applyRunResult: applyRunResult
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = DinoRunCore;
  }
  root.DinoRunCore = DinoRunCore;

  // Berhenti di sini bila dijalankan dari Node tanpa DOM/browser.
  if (typeof document === "undefined") {
    return;
  }

  // ---------------------------------------------------------------------------
  // Helper gambar poligon low-poly
  // ---------------------------------------------------------------------------
  function poly(ctx, pts, fill, stroke, lineWidth) {
    if (!pts || pts.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i][0], pts[i][1]);
    }
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth || 1;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
  }

  function strokeShapes(ctx, shapes, color, width) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (var i = 0; i < shapes.length; i++) {
      var pts = shapes[i];
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (var j = 1; j < pts.length; j++) ctx.lineTo(pts[j][0], pts[j][1]);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Latar parallax 5 lapis hutan vulkanik prasejarah
  // ---------------------------------------------------------------------------
  var BG_CLOUDS = [
    { x: 110, y: 66, s: 1.0, spd: 8 },
    { x: 350, y: 48, s: 0.78, spd: 6 },
    { x: 710, y: 82, s: 1.15, spd: 9 },
    { x: 910, y: 58, s: 0.72, spd: 7 }
  ];

  var BG_PALMS = [];
  (function initScenery() {
    var r = createRng(20270101);
    for (var i = 0; i < 14; i++) {
      BG_PALMS.push({
        x: i * 115 + r() * 45,
        h: 72 + r() * 68,
        lean: (r() - 0.5) * 26,
        type: r() < 0.56 ? "palm" : (r() < 0.55 ? "bamboo" : "cycad"),
        fronds: 5 + Math.floor(r() * 3),
        tint: r()
      });
    }
  })();

  var BG_PEBBLES = [];
  var BG_FOSSILS = [];
  (function initGroundDetails() {
    var r = createRng(777333);
    for (var i = 0; i < 48; i++) {
      BG_PEBBLES.push({
        x: i * 42 + r() * 24,
        y: 16 + r() * 48,
        rx: 6 + r() * 14,
        ry: 4 + r() * 8,
        tone: r() < 0.5 ? "#5D3A24" : (r() < 0.65 ? "#4C2E1C" : "#70482F"),
        highlight: "#865A3C"
      });
    }
    for (var j = 0; j < 5; j++) {
      BG_FOSSILS.push({
        x: j * 390 + 110 + r() * 160,
        y: 34 + r() * 26,
        type: j % 2 === 0 ? "skull" : "ammonite",
        scale: 0.78 + r() * 0.25
      });
    }
  })();

  function drawSkyAndSun(ctx, startX, w, h, groundY, scroll, time) {
    var skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(120, groundY + 12));
    skyGrad.addColorStop(0, "#319CE5");
    skyGrad.addColorStop(0.55, "#7ACEF8");
    skyGrad.addColorStop(1, "#D8F4FF");
    ctx.fillStyle = skyGrad;
    ctx.fillRect(startX - 40, -40, w + 80, h + 80);

    // Matahari hangat di kanan atas relatif terhadap garis cakrawala
    var sx = startX + w * 0.8;
    var sy = Math.max(58, groundY - Math.min(groundY * 0.58, 220));
    var halo = ctx.createRadialGradient(sx, sy, 14, sx, sy, 98);
    halo.addColorStop(0, "rgba(255, 250, 224, 0.92)");
    halo.addColorStop(0.35, "rgba(255, 245, 200, 0.36)");
    halo.addColorStop(1, "rgba(255, 245, 200, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sx, sy, 98, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#FFF8DA";
    ctx.beginPath();
    ctx.arc(sx, sy, 29, 0, Math.PI * 2);
    ctx.fill();

    // Awan low-poly melayang
    var wrapW = Math.max(960, w) + 260;
    var cloudBaseY = Math.max(46, groundY - Math.min(groundY * 0.72, 235));
    for (var i = 0; i < BG_CLOUDS.length; i++) {
      var c = BG_CLOUDS[i];
      var cx = startX + (((c.x - scroll * 0.015 - time * c.spd) % wrapW + wrapW) % wrapW) - 120;
      var cy = cloudBaseY + (c.y - 56) * 1.1;
      var s = c.s;
      poly(ctx, [
        [cx - 34 * s, cy + 10 * s],
        [cx - 18 * s, cy - 8 * s],
        [cx + 2 * s, cy - 16 * s],
        [cx + 24 * s, cy - 6 * s],
        [cx + 38 * s, cy + 10 * s]
      ], "rgba(255, 255, 255, 0.88)");
      poly(ctx, [
        [cx - 34 * s, cy + 10 * s],
        [cx + 2 * s, cy - 2 * s],
        [cx + 38 * s, cy + 10 * s]
      ], "rgba(218, 240, 255, 0.72)");
    }
  }

  function drawMountainsAndVolcano(ctx, startX, w, groundY, scroll, time) {
    var tileW = 960;
    var shift = (scroll * 0.04) % tileW;
    var firstRep = Math.floor((startX - 80 + shift) / tileW) - 1;
    var lastRep = Math.ceil((startX + w + 80 + shift) / tileW);

    // Puncak pegunungan berkabut (ubin dinamis agar layar ultrawide penuh)
    for (var rep = firstRep; rep <= lastRep; rep++) {
      var ox = rep * tileW - shift;
      poly(ctx, [
        [ox - 40, groundY],
        [ox + 60, groundY - 118],
        [ox + 150, groundY - 58],
        [ox + 260, groundY - 142],
        [ox + 370, groundY - 40],
        [ox + 610, groundY - 38],
        [ox + 720, groundY - 134],
        [ox + 835, groundY - 64],
        [ox + 920, groundY - 120],
        [ox + 1020, groundY]
      ], "#9AC1CF");

      // Sisi bayangan puncak
      poly(ctx, [
        [ox + 60, groundY - 118],
        [ox + 115, groundY - 22],
        [ox + 150, groundY - 58]
      ], "#7EA6B8");
      poly(ctx, [
        [ox + 260, groundY - 142],
        [ox + 305, groundY - 28],
        [ox + 370, groundY - 40]
      ], "#7EA6B8");
      poly(ctx, [
        [ox + 720, groundY - 134],
        [ox + 765, groundY - 28],
        [ox + 835, groundY - 64]
      ], "#7EA6B8");
    }

    // Gunung berapi tengah (bergeser sangat pelan agar tetap jadi titik fokus)
    var vx = startX + w * 0.52 - ((scroll * 0.008) % 80) + 40;
    var vyTop = groundY - 172;

    // Kepulan asap low-poly di atas kawah
    for (var p = 0; p < 7; p++) {
      var phase = ((time * 0.32 + p * 0.142) % 1);
      var px = vx - phase * 115 + Math.sin(phase * 5 + p) * 10;
      var py = vyTop - 6 - phase * 86;
      var rad = 12 + phase * 26;
      var alpha = (1 - phase * 0.72) * 0.9;
      ctx.save();
      ctx.globalAlpha = alpha;
      poly(ctx, [
        [px - rad, py + rad * 0.35],
        [px - rad * 0.55, py - rad * 0.6],
        [px + rad * 0.25, py - rad * 0.8],
        [px + rad, py - rad * 0.15],
        [px + rad * 0.65, py + rad * 0.55],
        [px - rad * 0.25, py + rad * 0.7]
      ], p % 2 === 0 ? "#F1F5F9" : "#DCE5EC");
      poly(ctx, [
        [px - rad * 0.55, py + rad * 0.25],
        [px + rad * 0.1, py + rad * 0.1],
        [px + rad * 0.65, py + rad * 0.55],
        [px - rad * 0.25, py + rad * 0.7]
      ], "#BAC9D4");
      ctx.restore();
    }

    // Tubuh gunung berapi
    poly(ctx, [
      [vx - 195, groundY],
      [vx - 82, groundY - 102],
      [vx - 40, vyTop],
      [vx + 40, vyTop],
      [vx + 96, groundY - 96],
      [vx + 210, groundY]
    ], "#7B8FA1");
    poly(ctx, [
      [vx - 195, groundY],
      [vx - 40, vyTop],
      [vx - 12, vyTop + 8],
      [vx - 62, groundY]
    ], "#99AAB8");
    poly(ctx, [
      [vx + 4, vyTop],
      [vx + 40, vyTop],
      [vx + 96, groundY - 96],
      [vx + 210, groundY],
      [vx + 36, groundY]
    ], "#607589");

    // Kawah & alur lava halus
    poly(ctx, [
      [vx - 38, vyTop],
      [vx - 18, vyTop + 10],
      [vx + 16, vyTop + 9],
      [vx + 38, vyTop]
    ], "#FF8442");
    poly(ctx, [
      [vx - 24, vyTop + 4],
      [vx - 10, vyTop + 48],
      [vx - 2, vyTop + 42],
      [vx - 12, vyTop + 8]
    ], "#F26938");
    poly(ctx, [
      [vx + 14, vyTop + 6],
      [vx + 28, vyTop + 62],
      [vx + 18, vyTop + 68],
      [vx + 6, vyTop + 12]
    ], "#E85B35");
  }

  function drawMidHills(ctx, startX, w, groundY, scroll) {
    var tileW = 960;
    var shift = (scroll * 0.14) % tileW;
    var firstRep = Math.floor((startX - 40 + shift) / tileW) - 1;
    var lastRep = Math.ceil((startX + w + 40 + shift) / tileW);
    for (var rep = firstRep; rep <= lastRep; rep++) {
      var ox = rep * tileW - shift;
      poly(ctx, [
        [ox - 20, groundY],
        [ox + 90, groundY - 62],
        [ox + 210, groundY - 38],
        [ox + 340, groundY - 74],
        [ox + 490, groundY - 32],
        [ox + 640, groundY - 66],
        [ox + 810, groundY - 36],
        [ox + 960, groundY - 58],
        [ox + 1000, groundY]
      ], "#8FC4A3");
      poly(ctx, [
        [ox + 90, groundY - 62],
        [ox + 150, groundY],
        [ox + 210, groundY - 38]
      ], "#76B08E");
      poly(ctx, [
        [ox + 340, groundY - 74],
        [ox + 408, groundY],
        [ox + 490, groundY - 32]
      ], "#76B08E");
      poly(ctx, [
        [ox + 640, groundY - 66],
        [ox + 716, groundY],
        [ox + 810, groundY - 36]
      ], "#76B08E");
    }
  }

  function drawPalmTree(ctx, x, groundY, h, lean, fronds, tint) {
    var topX = x + lean;
    var topY = groundY - h;
    var midX = x + lean * 0.35;
    var midY = groundY - h * 0.52;

    // Batang berfaset melengkung
    poly(ctx, [
      [x - 7, groundY],
      [midX - 5, midY],
      [topX - 4, topY],
      [topX + 4, topY],
      [midX + 6, midY],
      [x + 8, groundY]
    ], "#8E6E4E");
    poly(ctx, [
      [x + 1, groundY],
      [midX + 1, midY],
      [topX + 1, topY],
      [topX + 4, topY],
      [midX + 6, midY],
      [x + 8, groundY]
    ], "#6B4E35");

    // Kelapa kecil
    ctx.fillStyle = "#5F4329";
    ctx.beginPath();
    ctx.arc(topX - 4, topY + 6, 3.6, 0, Math.PI * 2);
    ctx.arc(topX + 4, topY + 7, 3.6, 0, Math.PI * 2);
    ctx.fill();

    // Daun palem menjuntai low-poly
    var greenA = tint > 0.5 ? "#48A65E" : "#3E9858";
    var greenB = tint > 0.5 ? "#2D7A43" : "#286C3D";
    for (var i = 0; i < fronds; i++) {
      var angle = -Math.PI * 0.92 + (i / (fronds - 1)) * (Math.PI * 0.84);
      var len = 36 + (i % 2) * 14;
      var ex = topX + Math.cos(angle) * len;
      var ey = topY + Math.sin(angle) * len * 0.65 + 18;
      var cx1 = topX + Math.cos(angle) * (len * 0.45);
      var cy1 = topY + Math.sin(angle) * (len * 0.55) - 6;
      poly(ctx, [
        [topX, topY],
        [cx1, cy1],
        [ex, ey],
        [topX + Math.cos(angle) * (len * 0.45), topY + Math.sin(angle) * (len * 0.25) + 8]
      ], i % 2 === 0 ? greenA : greenB);
    }
  }

  function drawBambooCluster(ctx, x, groundY, h) {
    for (var s = -1; s <= 1; s++) {
      var bx = x + s * 10;
      var bh = h * (s === 0 ? 1 : (s < 0 ? 0.78 : 0.66));
      poly(ctx, [
        [bx - 3, groundY],
        [bx - 2, groundY - bh],
        [bx + 2, groundY - bh],
        [bx + 3, groundY]
      ], s === 0 ? "#63A96C" : "#4E925B");
      // Ranting daun kecil
      for (var k = 1; k <= 3; k++) {
        var ly = groundY - bh * (k * 0.26);
        var dir = (k + s) % 2 === 0 ? 1 : -1;
        poly(ctx, [
          [bx, ly],
          [bx + dir * 13, ly - 8],
          [bx + dir * 19, ly - 2],
          [bx + dir * 7, ly + 2]
        ], "#7CC47F");
      }
    }
  }

  function drawCycad(ctx, x, groundY, h) {
    var topY = groundY - h * 0.45;
    poly(ctx, [
      [x - 10, groundY],
      [x - 7, topY],
      [x + 7, topY],
      [x + 10, groundY]
    ], "#7A5B3E");
    for (var i = 0; i < 6; i++) {
      var a = -Math.PI * 0.95 + (i / 5) * Math.PI * 0.9;
      var ex = x + Math.cos(a) * 34;
      var ey = topY + Math.sin(a) * 20 + 6;
      poly(ctx, [
        [x, topY],
        [x + Math.cos(a) * 16, topY + Math.sin(a) * 18 - 4],
        [ex, ey],
        [x + Math.cos(a) * 14, topY + 6]
      ], i % 2 === 0 ? "#53AE5E" : "#357D40");
    }
  }

  function drawMidJungle(ctx, startX, w, groundY, scroll) {
    var span = 14 * 115;
    var shift = (scroll * 0.35) % span;
    var firstRep = Math.floor((startX - 100 + shift) / span);
    var lastRep = Math.ceil((startX + w + 100 + shift) / span);
    for (var rep = firstRep; rep <= lastRep; rep++) {
      for (var i = 0; i < BG_PALMS.length; i++) {
        var p = BG_PALMS[i];
        var px = rep * span + p.x - shift;
        if (px < startX - 100 || px > startX + w + 100) continue;
        if (p.type === "palm") {
          drawPalmTree(ctx, px, groundY, p.h, p.lean, p.fronds, p.tint);
        } else if (p.type === "bamboo") {
          drawBambooCluster(ctx, px, groundY, p.h * 0.85);
        } else {
          drawCycad(ctx, px, groundY, p.h);
        }
      }
    }
  }

  function drawGrassStrip(ctx, startX, w, groundY, scroll, obstacles) {
    var step = 28;
    var offset = (scroll * 1.0) % step;
    var x0 = Math.floor((startX - step + offset) / step) * step - offset;
    for (var x = x0; x < startX + w + step; x += step) {
      var hidden = false;
      for (var j = 0; j < obstacles.length; j++) {
        var ob = obstacles[j];
        if (ob.kind === "pit" && x + step > ob.x + 2 && x < ob.x + ob.width - 2) {
          hidden = true;
          break;
        }
      }
      if (hidden) continue;
      poly(ctx, [
        [x, groundY + 1],
        [x + 6, groundY - 12],
        [x + 12, groundY - 3],
        [x + 18, groundY - 15],
        [x + 24, groundY - 4],
        [x + 30, groundY + 1]
      ], "#67BA3F");
      poly(ctx, [
        [x + 8, groundY + 1],
        [x + 14, groundY - 9],
        [x + 20, groundY + 1]
      ], "#8AD64D");
    }
  }

  function drawGroundAndFossils(ctx, startX, w, h, groundY, scroll, obstacles, time) {
    var earthH = Math.max(80, h - groundY + 40);

    // Gambar penampang tanah penuh dengan gradasi hangat lalu potong jurang
    var earthGrad = ctx.createLinearGradient(0, groundY, 0, groundY + Math.max(120, earthH));
    earthGrad.addColorStop(0, "#9C5B2D");
    earthGrad.addColorStop(0.55, "#7F4721");
    earthGrad.addColorStop(1, "#5B3116");
    ctx.fillStyle = earthGrad;
    ctx.fillRect(startX - 40, groundY, w + 80, earthH);

    // Garis tepi tanah atas
    ctx.fillStyle = "#77B837";
    ctx.fillRect(startX - 40, groundY - 2, w + 80, 6);
    ctx.fillStyle = "#6F3E1E";
    ctx.fillRect(startX - 40, groundY + 4, w + 80, 5);

    // Batu sungai terkubur low-poly (ubin horizontal & ulang baris jika layar tinggi)
    var pSpan = 48 * 42;
    var pShift = scroll % pSpan;
    var pFirstRep = Math.floor((startX - 40 + pShift) / pSpan);
    var pLastRep = Math.ceil((startX + w + 40 + pShift) / pSpan);
    var extraDepth = Math.max(0, h - groundY - 82);
    var rowStep = 72;
    var rowCount = 1 + Math.ceil(extraDepth / rowStep);
    for (var row = 0; row < rowCount; row++) {
      var rowShift = row * 210;
      for (var pRep = pFirstRep; pRep <= pLastRep; pRep++) {
        for (var i = 0; i < BG_PEBBLES.length; i++) {
          var peb = BG_PEBBLES[i];
          var px = pRep * pSpan + ((peb.x + rowShift) % pSpan) - pShift;
          if (px < startX - 36 || px > startX + w + 36) continue;
          var py = groundY + peb.y + row * rowStep;
          if (py > h + 24) continue;
          poly(ctx, [
            [px - peb.rx, py],
            [px - peb.rx * 0.5, py - peb.ry],
            [px + peb.rx * 0.55, py - peb.ry * 0.85],
            [px + peb.rx, py + peb.ry * 0.15],
            [px + peb.rx * 0.45, py + peb.ry],
            [px - peb.rx * 0.6, py + peb.ry * 0.8]
          ], peb.tone);
          poly(ctx, [
            [px - peb.rx * 0.5, py - peb.ry],
            [px + peb.rx * 0.55, py - peb.ry * 0.85],
            [px + peb.rx * 0.2, py - peb.ry * 0.15],
            [px - peb.rx * 0.5, py - peb.ry * 0.1]
          ], peb.highlight);
        }
      }
    }

    // Fosil terkubur di tanah
    var fSpan = 5 * 390;
    var fShift = scroll % fSpan;
    var fFirstRep = Math.floor((startX - 60 + fShift) / fSpan);
    var fLastRep = Math.ceil((startX + w + 60 + fShift) / fSpan);
    for (var fRep = fFirstRep; fRep <= fLastRep; fRep++) {
      for (var k = 0; k < BG_FOSSILS.length; k++) {
        var f = BG_FOSSILS[k];
        var fx = fRep * fSpan + f.x - fShift;
        if (fx < startX - 60 || fx > startX + w + 60) continue;
        var fy = groundY + f.y;
        var sc = f.scale;
        if (f.type === "skull") {
          poly(ctx, [
            [fx - 18 * sc, fy + 6 * sc],
            [fx - 12 * sc, fy - 10 * sc],
            [fx + 10 * sc, fy - 12 * sc],
            [fx + 22 * sc, fy - 2 * sc],
            [fx + 16 * sc, fy + 8 * sc],
            [fx - 6 * sc, fy + 8 * sc]
          ], "#E3D5B8");
          poly(ctx, [
            [fx - 4 * sc, fy - 6 * sc],
            [fx + 4 * sc, fy - 6 * sc],
            [fx + 3 * sc, fy + 1 * sc],
            [fx - 3 * sc, fy + 1 * sc]
          ], "#5D3A24");
          poly(ctx, [
            [fx + 10 * sc, fy - 2 * sc],
            [fx + 15 * sc, fy - 2 * sc],
            [fx + 14 * sc, fy + 3 * sc]
          ], "#5D3A24");
        } else {
          ctx.save();
          ctx.strokeStyle = "#DFCFAF";
          ctx.lineWidth = 4 * sc;
          ctx.beginPath();
          ctx.arc(fx, fy, 11 * sc, 0, Math.PI * 1.65);
          ctx.stroke();
          ctx.lineWidth = 2.5 * sc;
          ctx.beginPath();
          ctx.arc(fx + 1 * sc, fy, 5 * sc, 0, Math.PI * 1.9);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Potong & gambar jurang (pit)
    var pitBottom = groundY + earthH + 4;
    for (var j = 0; j < obstacles.length; j++) {
      var ob = obstacles[j];
      if (ob.kind !== "pit") continue;
      var px0 = ob.x;
      var pw = ob.width;
      var glow = 0.65 + 0.35 * Math.sin(time * 4 + j);
      var pitGrad = ctx.createLinearGradient(0, groundY, 0, pitBottom);
      pitGrad.addColorStop(0, "#1D1624");
      pitGrad.addColorStop(0.65, "#2C1821");
      pitGrad.addColorStop(1, "rgba(235, 88, 36, " + (0.78 * glow).toFixed(2) + ")");
      ctx.fillStyle = pitGrad;
      ctx.fillRect(px0, groundY - 3, pw, earthH + 6);

      // Dinding jurang bergerigi
      poly(ctx, [
        [px0 - 6, groundY],
        [px0 + 6, groundY + 4],
        [px0 + 2, groundY + 28],
        [px0 + 10, groundY + 52],
        [px0 + 4, pitBottom],
        [px0 - 8, pitBottom]
      ], "#4E2C18");
      poly(ctx, [
        [px0 + pw + 6, groundY],
        [px0 + pw - 6, groundY + 4],
        [px0 + pw - 2, groundY + 26],
        [px0 + pw - 10, groundY + 50],
        [px0 + pw - 3, pitBottom],
        [px0 + pw + 8, pitBottom]
      ], "#4E2C18");

      // Aksen putih di bibir jurang agar langsung terbaca sebagai bahaya
      ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
      ctx.fillRect(px0 - 2, groundY - 4, 6, 4);
      ctx.fillRect(px0 + pw - 4, groundY - 4, 6, 4);

      // Bara tipis naik dari jurang
      for (var e = 0; e < 3; e++) {
        var ep = (time * 0.7 + e * 0.33 + (ob.seed % 7) * 0.1) % 1;
        var ex = px0 + 18 + ((e + 0.5) / 3) * Math.max(20, pw - 36) + Math.sin(time * 3 + e) * 6;
        var ey = groundY + Math.min(earthH, 76) - ep * 68;
        ctx.fillStyle = "rgba(255, 166, 72, " + ((1 - ep) * 0.85).toFixed(2) + ")";
        ctx.fillRect(ex, ey, 4, 4);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Gambar 6 dinosaurus low-poly orisinal
  // ---------------------------------------------------------------------------
  function drawDino(ctx, dino, cx, groundY, feetY, animPhase, state) {
    // state: "idle" | "run" | "jump" | "duck" | "crash"
    var baseY = groundY - feetY;
    var stride = state === "run" ? Math.sin(animPhase * 15) : 0;
    var stride2 = state === "run" ? Math.cos(animPhase * 15) : 0;
    var bob = state === "run" ? Math.abs(Math.sin(animPhase * 15)) * 4.5 : (state === "idle" ? Math.sin(animPhase * 3.2) * 1.6 : 0);

    ctx.save();
    ctx.translate(cx, baseY - bob);

    if (state === "crash") {
      ctx.rotate(-0.24);
      ctx.translate(-6, -4);
    }

    var duck = state === "duck";
    var airborne = state === "jump";
    var b = dino.body;
    var bd = dino.bodyDark;
    var bl = dino.bodyLight;
    var belly = dino.belly;
    var acc = dino.accent;
    var eye = dino.eye;

    var isQuad = dino.id === "triceratops" || dino.id === "stegosaurus" || dino.id === "apatosaurus";

    // Kaki belakang
    var backLegSwing = airborne ? -12 : (duck ? -6 : stride * 12);
    var frontLegSwing = airborne ? -10 : (duck ? 6 : -stride * 12);
    var legLiftB = airborne ? 8 : Math.max(0, stride2 * 7);
    var legLiftF = airborne ? 6 : Math.max(0, -stride2 * 7);

    if (isQuad) {
      // Kaki belakang jauh
      poly(ctx, [[-18, -22], [-10, -22], [-10 + frontLegSwing * 0.6, -legLiftF], [-18 + frontLegSwing * 0.6, -legLiftF]], bd);
      // Kaki depan jauh
      poly(ctx, [[4, -22], [12, -22], [14 + backLegSwing * 0.6, -legLiftB], [6 + backLegSwing * 0.6, -legLiftB]], bd);
    } else {
      // Kaki bipedal jauh
      poly(ctx, [
        [-10, -22],
        [0, -20],
        [-2 + frontLegSwing * 0.9, -4 - legLiftF],
        [8 + frontLegSwing * 0.9, -legLiftF],
        [-8 + frontLegSwing * 0.9, -legLiftF]
      ], bd);
    }

    if (dino.id === "triceratops") {
      var hy = duck ? 10 : 0;
      // Ekor
      poly(ctx, [[-20, -28 + hy], [-48, -20 + hy], [-18, -16 + hy]], b);
      // Badan
      poly(ctx, [[-22, -26 + hy], [-4, -44 + hy], [18, -38 + hy], [20, -16 + hy], [-18, -16 + hy]], b);
      poly(ctx, [[-22, -26 + hy], [-4, -44 + hy], [8, -32 + hy], [-10, -22 + hy]], bl);
      poly(ctx, [[-14, -18 + hy], [16, -18 + hy], [14, -12 + hy], [-10, -12 + hy]], belly);
      // Perisai kepala (frill)
      poly(ctx, [[8, -36 + hy], [2, -56 + hy], [18, -54 + hy], [24, -36 + hy]], b);
      poly(ctx, [[6, -50 + hy], [10, -56 + hy], [16, -51 + hy]], acc);
      // Kepala + paruh
      poly(ctx, [[16, -40 + hy], [38, -30 + hy], [38, -22 + hy], [18, -20 + hy]], bl);
      // 3 tanduk gading
      poly(ctx, [[18, -42 + hy], [38, -52 + hy], [24, -36 + hy]], acc);
      poly(ctx, [[20, -37 + hy], [40, -45 + hy], [24, -32 + hy]], acc);
      poly(ctx, [[32, -31 + hy], [41, -39 + hy], [36, -28 + hy]], acc);
      // Mata
      ctx.fillStyle = eye;
      ctx.beginPath(); ctx.arc(26, -32 + hy, 2.3, 0, Math.PI * 2); ctx.fill();
    } else if (dino.id === "stegosaurus") {
      var sy = duck ? 10 : 0;
      // Ekor + duri thagomizer
      poly(ctx, [[-22, -26 + sy], [-54, -14 + sy], [-18, -15 + sy]], b);
      poly(ctx, [[-48, -16 + sy], [-56, -28 + sy], [-44, -20 + sy]], acc);
      poly(ctx, [[-40, -18 + sy], [-45, -31 + sy], [-35, -21 + sy]], acc);
      // Badan melengkung
      poly(ctx, [[-24, -24 + sy], [-6, -46 + sy], [14, -40 + sy], [22, -18 + sy], [-18, -16 + sy]], b);
      poly(ctx, [[-20, -24 + sy], [-6, -46 + sy], [6, -34 + sy], [-10, -22 + sy]], bl);
      poly(ctx, [[-12, -18 + sy], [16, -18 + sy], [12, -12 + sy], [-8, -12 + sy]], belly);
      // Lempeng punggung jingga
      var plates = [[-22, -28], [-12, -41], [-2, -46], [8, -42]];
      for (var pl = 0; pl < plates.length; pl++) {
        var px = plates[pl][0];
        var py = plates[pl][1] + sy;
        poly(ctx, [[px - 5, py + 4], [px, py - 11], [px + 6, py + 4]], pl % 2 === 0 ? acc : "#F59E0B");
      }
      // Leher & kepala kecil
      poly(ctx, [[16, -30 + sy], [34, -24 + sy], [38, -18 + sy], [20, -18 + sy]], bl);
      ctx.fillStyle = eye;
      ctx.beginPath(); ctx.arc(29, -22 + sy, 2.2, 0, Math.PI * 2); ctx.fill();
    } else if (dino.id === "apatosaurus") {
      // Ekor cambuk
      poly(ctx, [[-20, -28 + (duck ? 8 : 0)], [-62, -14 + (duck ? 6 : 0)], [-16, -16 + (duck ? 8 : 0)]], b);
      // Badan
      poly(ctx, [[-22, -28 + (duck ? 8 : 0)], [-2, -44 + (duck ? 8 : 0)], [16, -38 + (duck ? 8 : 0)], [18, -16 + (duck ? 8 : 0)], [-18, -16 + (duck ? 8 : 0)]], b);
      poly(ctx, [[-14, -20 + (duck ? 8 : 0)], [14, -20 + (duck ? 8 : 0)], [12, -13 + (duck ? 8 : 0)], [-10, -13 + (duck ? 8 : 0)]], belly);
      if (duck) {
        // Leher panjang membentang lurus ke depan rendah!
        poly(ctx, [[12, -26], [48, -22], [48, -16], [12, -16]], bl);
        poly(ctx, [[44, -24], [58, -21], [56, -14], [44, -15]], b);
        ctx.fillStyle = eye;
        ctx.beginPath(); ctx.arc(51, -19, 2.1, 0, Math.PI * 2); ctx.fill();
      } else {
        // Leher menjulang anggun
        poly(ctx, [[10, -34], [22, -62], [30, -58], [18, -22]], bl);
        poly(ctx, [[14, -28], [26, -58], [28, -56], [18, -24]], belly);
        poly(ctx, [[22, -64], [38, -60], [36, -52], [20, -54]], b);
        ctx.fillStyle = eye;
        ctx.beginPath(); ctx.arc(31, -59, 2.2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (dino.id === "parasaurolophus") {
      if (duck) {
        poly(ctx, [[-18, -24], [-58, -20], [-14, -12]], b);
        poly(ctx, [[-20, -26], [12, -28], [20, -16], [-16, -12]], b);
        poly(ctx, [[-6, -24], [14, -22], [14, -12], [-8, -12]], belly);
        // Jambul menyapu ke belakang saat menunduk
        poly(ctx, [[20, -24], [4, -33], [16, -27]], acc);
        poly(ctx, [[14, -27], [38, -23], [36, -16], [14, -16]], bl);
        ctx.fillStyle = eye;
        ctx.beginPath(); ctx.arc(28, -21, 2.2, 0, Math.PI * 2); ctx.fill();
      } else {
        poly(ctx, [[-14, -28], [-54, -26], [-12, -16]], b);
        poly(ctx, [[-16, -30], [6, -42], [14, -22], [-10, -14]], b);
        poly(ctx, [[2, -38], [14, -24], [2, -16], [-8, -22]], belly);
        // Leher & kepala + jambul merah panjang
        poly(ctx, [[6, -36], [16, -56], [26, -50], [14, -26]], bl);
        poly(ctx, [[10, -34], [18, -50], [22, -46], [14, -26]], belly);
        poly(ctx, [[16, -56], [-4, -67], [14, -50]], acc);
        poly(ctx, [[16, -56], [35, -49], [33, -43], [18, -46]], b);
        ctx.fillStyle = eye;
        ctx.beginPath(); ctx.arc(25, -50, 2.3, 0, Math.PI * 2); ctx.fill();
      }
    } else if (dino.id === "trex") {
      if (duck) {
        poly(ctx, [[-20, -24], [-58, -19], [-16, -12]], b);
        poly(ctx, [[-20, -28], [12, -29], [20, -14], [-18, -12]], b);
        poly(ctx, [[12, -29], [44, -27], [42, -13], [14, -14]], bl);
        poly(ctx, [[22, -17], [41, -17], [38, -13], [22, -13]], belly);
        ctx.fillStyle = acc;
        ctx.fillRect(30, -18, 3, 3);
        ctx.fillRect(36, -18, 3, 3);
        ctx.fillStyle = eye;
        ctx.beginPath(); ctx.arc(26, -24, 2.3, 0, Math.PI * 2); ctx.fill();
      } else {
        poly(ctx, [[-14, -30], [-56, -24], [-12, -16]], b);
        poly(ctx, [[-16, -32], [8, -46], [14, -20], [-10, -14]], b);
        poly(ctx, [[-14, -32], [6, -45], [2, -28], [-12, -24]], bl);
        poly(ctx, [[4, -36], [14, -22], [2, -15], [-4, -24]], belly);
        // Lengan kecil
        poly(ctx, [[10, -28], [19, -24], [17, -21], [9, -25]], bd);
        // Kepala besar T. rex
        poly(ctx, [[4, -44], [10, -61], [38, -57], [38, -44], [12, -40]], bl);
        poly(ctx, [[12, -42], [35, -43], [33, -36], [10, -37]], belly);
        ctx.fillStyle = acc;
        ctx.fillRect(24, -44, 3, 4);
        ctx.fillRect(30, -44, 3, 4);
        ctx.fillStyle = eye;
        ctx.beginPath(); ctx.arc(21, -54, 2.5, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // Velociraptor (starter)
      if (duck) {
        poly(ctx, [[-18, -22], [-56, -18], [-12, -12]], b);
        poly(ctx, [[-18, -26], [14, -28], [22, -14], [-14, -12]], b);
        poly(ctx, [[-4, -22], [18, -20], [16, -12], [-8, -12]], belly);
        poly(ctx, [[16, -26], [42, -22], [39, -15], [16, -16]], bl);
        poly(ctx, [[12, -25], [20, -27], [15, -21]], acc);
        ctx.fillStyle = eye;
        ctx.beginPath(); ctx.arc(27, -22, 2.2, 0, Math.PI * 2); ctx.fill();
      } else {
        // Ekor ramping
        poly(ctx, [[-14, -28], [-54, -26], [-12, -18]], b);
        poly(ctx, [[-14, -28], [-54, -26], [-28, -22]], bl);
        // Badan
        poly(ctx, [[-16, -28], [8, -41], [14, -22], [-8, -15]], b);
        poly(ctx, [[0, -34], [14, -24], [4, -16], [-6, -22]], belly);
        // Tangan kecil gesit
        poly(ctx, [[10, -30], [21, -24], [19, -20], [9, -26]], bd);
        // Leher & tenggorokan jingga
        poly(ctx, [[4, -38], [14, -56], [24, -49], [14, -26]], bl);
        poly(ctx, [[10, -34], [20, -49], [23, -46], [13, -24]], belly);
        // Kepala tajam
        poly(ctx, [[12, -57], [38, -51], [35, -45], [15, -46]], b);
        poly(ctx, [[15, -58], [11, -63], [19, -56]], acc);
        ctx.fillStyle = eye;
        ctx.beginPath(); ctx.arc(24, -52, 2.3, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Kaki depan (mendekat ke kamera)
    if (isQuad) {
      poly(ctx, [[-14, -21], [-6, -21], [-6 + backLegSwing * 0.6, -legLiftB], [-14 + backLegSwing * 0.6, -legLiftB]], b);
      poly(ctx, [[8, -21], [16, -21], [18 + frontLegSwing * 0.6, -legLiftF], [10 + frontLegSwing * 0.6, -legLiftF]], bl);
    } else {
      poly(ctx, [
        [-6, -21],
        [4, -20],
        [2 + backLegSwing * 0.9, -4 - legLiftB],
        [12 + backLegSwing * 0.9, -legLiftB],
        [-4 + backLegSwing * 0.9, -legLiftB]
      ], bl);
    }

    // Mata kaget saat tabrakan
    if (state === "crash") {
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(22, -52);
      ctx.lineTo(28, -46);
      ctx.moveTo(28, -52);
      ctx.lineTo(22, -46);
      ctx.stroke();
    }

    ctx.restore();
  }

  // ---------------------------------------------------------------------------
  // Gambar 7 varian rintangan dengan outline stiker putih khas
  // ---------------------------------------------------------------------------
  function drawPterosaur(ctx, x, yBottom, w, flapPhase) {
    var wingLift = Math.sin(flapPhase * 11) * 16;
    var cy = yBottom + 16;
    var body = [
      [x + 6, cy + 4],
      [x + 22, cy - 6],
      [x + 48, cy - 4],
      [x + 66, cy + 2],
      [x + 44, cy + 10],
      [x + 20, cy + 12]
    ];
    var farWing = [
      [x + 30, cy - 2],
      [x + 48, cy - 22 - wingLift * 0.8],
      [x + 62, cy - 6 - wingLift * 0.4]
    ];
    var nearWing = [
      [x + 26, cy + 4],
      [x + 42, cy - 18 + wingLift],
      [x + 58, cy + 4 + wingLift * 0.5]
    ];
    var beak = [
      [x + 2, cy + 2],
      [x + 22, cy - 5],
      [x + 20, cy + 6]
    ];
    var crest = [
      [x + 20, cy - 5],
      [x + 34, cy - 13],
      [x + 28, cy - 2]
    ];

    strokeShapes(ctx, [body, farWing, nearWing, beak, crest], "#FFFFFF", 5.5);

    poly(ctx, farWing, "#5B3B75");
    poly(ctx, body, "#7C529E");
    poly(ctx, crest, "#D94F4F");
    poly(ctx, nearWing, "#9C6EC2");
    poly(ctx, beak, "#F5B841");
    ctx.fillStyle = "#160E21";
    ctx.beginPath();
    ctx.arc(x + 20, cy - 1, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawObstacle(ctx, ob, groundY, time) {
    var x = ob.x;
    if (ob.kind === "pit") return;

    if (ob.kind === "boulder-twin") {
      var leftRock = [
        [x + 2, groundY],
        [x + 6, groundY - 26],
        [x + 22, groundY - 38],
        [x + 38, groundY - 24],
        [x + 44, groundY]
      ];
      var rightRock = [
        [x + 32, groundY],
        [x + 38, groundY - 34],
        [x + 54, groundY - 46],
        [x + 71, groundY - 28],
        [x + 76, groundY]
      ];
      strokeShapes(ctx, [leftRock, rightRock], "#FFFFFF", 5.5);
      poly(ctx, leftRock, "#7E5B43");
      poly(ctx, [[x + 6, groundY - 26], [x + 22, groundY - 38], [x + 25, groundY - 12], [x + 2, groundY]], "#A07A5E");
      poly(ctx, rightRock, "#6C4A36");
      poly(ctx, [[x + 38, groundY - 34], [x + 54, groundY - 46], [x + 57, groundY - 16], [x + 32, groundY]], "#8E684E");
    } else if (ob.kind === "boulder-moss") {
      var dome = [
        [x + 4, groundY],
        [x + 8, groundY - 26],
        [x + 22, groundY - 42],
        [x + 46, groundY - 41],
        [x + 60, groundY - 24],
        [x + 63, groundY]
      ];
      var tuft1 = [[x + 18, groundY - 42], [x + 24, groundY - 52], [x + 32, groundY - 42]];
      var tuft2 = [[x + 32, groundY - 42], [x + 40, groundY - 54], [x + 47, groundY - 41]];
      strokeShapes(ctx, [dome, tuft1, tuft2], "#FFFFFF", 5.5);
      poly(ctx, dome, "#4A4E4B");
      poly(ctx, [[x + 4, groundY], [x + 8, groundY - 26], [x + 22, groundY - 42], [x + 34, groundY - 14], [x + 26, groundY]], "#646964");
      // Lumut hijau atas
      poly(ctx, [
        [x + 10, groundY - 28],
        [x + 22, groundY - 42],
        [x + 46, groundY - 41],
        [x + 57, groundY - 25],
        [x + 44, groundY - 20],
        [x + 28, groundY - 27]
      ], "#67AD45");
      poly(ctx, tuft1, "#8AD65A");
      poly(ctx, tuft2, "#5E9D3B");
    } else if (ob.kind === "boulder-claw") {
      var rock = [
        [x + 3, groundY],
        [x + 5, groundY - 30],
        [x + 18, groundY - 50],
        [x + 42, groundY - 51],
        [x + 56, groundY - 30],
        [x + 57, groundY]
      ];
      strokeShapes(ctx, [rock], "#FFFFFF", 5.5);
      poly(ctx, rock, "#C7B29B");
      poly(ctx, [[x + 3, groundY], [x + 5, groundY - 30], [x + 18, groundY - 50], [x + 28, groundY - 18], [x + 20, groundY]], "#DECBB4");
      poly(ctx, [[x + 36, groundY - 22], [x + 56, groundY - 30], [x + 57, groundY], [x + 30, groundY]], "#8D7966");
      // 3 guratan cakar vertikal gelap
      poly(ctx, [[x + 19, groundY - 40], [x + 23, groundY - 42], [x + 22, groundY - 18], [x + 18, groundY - 21]], "#2D231E");
      poly(ctx, [[x + 28, groundY - 43], [x + 32, groundY - 43], [x + 31, groundY - 17], [x + 27, groundY - 19]], "#2D231E");
      poly(ctx, [[x + 37, groundY - 39], [x + 41, groundY - 37], [x + 39, groundY - 19], [x + 35, groundY - 21]], "#2D231E");
    } else if (ob.kind === "skull") {
      var skull = [
        [x + 4, groundY],
        [x + 10, groundY - 28],
        [x + 30, groundY - 48],
        [x + 60, groundY - 46],
        [x + 73, groundY - 24],
        [x + 68, groundY],
        [x + 42, groundY - 8],
        [x + 22, groundY]
      ];
      var horn = [[x + 50, groundY - 45], [x + 68, groundY - 56], [x + 62, groundY - 36]];
      strokeShapes(ctx, [skull, horn], "#FFFFFF", 5.5);
      poly(ctx, horn, "#DFD0B5");
      poly(ctx, skull, "#EFE4CE");
      poly(ctx, [[x + 30, groundY - 48], [x + 60, groundY - 46], [x + 73, groundY - 24], [x + 52, groundY - 16]], "#D7C5A5");
      // Rongga mata & hidung
      poly(ctx, [[x + 36, groundY - 34], [x + 50, groundY - 34], [x + 48, groundY - 20], [x + 38, groundY - 22]], "#44362C");
      poly(ctx, [[x + 14, groundY - 18], [x + 24, groundY - 22], [x + 22, groundY - 12]], "#44362C");
      // Gigi
      poly(ctx, [[x + 22, groundY - 9], [x + 28, groundY - 9], [x + 25, groundY - 1]], "#FFFFFF");
      poly(ctx, [[x + 31, groundY - 10], [x + 37, groundY - 10], [x + 34, groundY - 2]], "#FFFFFF");
    } else if (ob.kind === "ptero-low") {
      drawPterosaur(ctx, x, groundY - ob.hitBottom - 30, ob.width, time + ob.seed);
    } else if (ob.kind === "ptero-mid") {
      drawPterosaur(ctx, x, groundY - ob.hitBottom - 30, ob.width, time + ob.seed);
    } else if (ob.kind === "ptero-double") {
      drawPterosaur(ctx, x, groundY - ob.hitBottom - 30, ob.width, time + ob.seed);
      drawPterosaur(ctx, x + 6, groundY - (ob.hitBottom + 42) - 30, ob.width, time + ob.seed + 1.4);
    }
  }

  // ---------------------------------------------------------------------------
  // Render thumbnail 4:3 (800×600) menggunakan mesin gambar yang sama
  // ---------------------------------------------------------------------------
  function renderThumbnail(canvas) {
    var tw = canvas.width;
    var th = canvas.height;
    var ctx = canvas.getContext("2d");
    var scale = (tw / W) * 1.28;
    var vw = tw / scale;
    var vh = th / scale;
    var groundY = vh - 96;

    ctx.save();
    ctx.scale(scale, scale);

    drawSkyAndSun(ctx, 0, vw, vh, groundY, 40, 2.2);
    drawMountainsAndVolcano(ctx, 0, vw, groundY, 180, 2.2);
    drawMidHills(ctx, 0, vw, groundY, 310);
    drawMidJungle(ctx, 0, vw, groundY, 270);

    var showcaseObstacles = [
      createObstacle("boulder-moss", 372, START_SPEED, createRng(11)),
      createObstacle("boulder-claw", 560, START_SPEED, createRng(22)),
      createObstacle("ptero-mid", 612, START_SPEED, createRng(33))
    ];
    // Geser pterosaurus sedikit ke kanan-atas agar tidak menumpuk di atas batu bergurat
    showcaseObstacles[2].hitBottom = 92;

    drawGroundAndFossils(ctx, 0, vw, vh, groundY, 230, showcaseObstacles, 2.2);
    drawGrassStrip(ctx, 0, vw, groundY, 230, showcaseObstacles);

    for (var i = 0; i < showcaseObstacles.length; i++) {
      drawObstacle(ctx, showcaseObstacles[i], groundY, 2.2);
    }

    // Bayangan & Velociraptor sedang melompat gagah
    ctx.fillStyle = "rgba(18, 30, 12, 0.28)";
    ctx.beginPath();
    ctx.ellipse(202, groundY + 4, 30, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(202, groundY - 70);
    ctx.scale(1.82, 1.82);
    drawDino(ctx, DINOS[0], 0, 0, 0, 0.6, "jump");
    ctx.restore();

    // Debu lepas landas kecil
    poly(ctx, [[122, groundY - 2], [136, groundY - 14], [150, groundY - 4], [138, groundY + 2]], "rgba(255,255,255,0.82)");
    poly(ctx, [[98, groundY - 1], [108, groundY - 10], [120, groundY - 2]], "rgba(255,255,255,0.62)");

    // Label kecil judul solid di area aman tengah-atas agar tidak terpotong di rasio 16:10
    ctx.fillStyle = "#0B0F1C";
    ctx.beginPath();
    ctx.roundRect(40, 84, 260, 68, 16);
    ctx.fill();
    ctx.strokeStyle = "rgba(163, 230, 53, 0.85)";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#A3E635";
    ctx.font = "900 36px system-ui, -apple-system, sans-serif";
    ctx.fillText("DINO RUN", 76, 131);

    ctx.restore();
  }

  root.DinoRunRenderThumbnail = renderThumbnail;

  // ---------------------------------------------------------------------------
  // Sintesis efek suara Web Audio (tanpa berkas audio luar)
  // ---------------------------------------------------------------------------
  function createSoundEngine() {
    var ctx = null;
    var enabled = false;

    function ensureContext() {
      if (!enabled) return null;
      if (!ctx) {
        var AudioCtx = root.AudioContext || root.webkitAudioContext;
        if (!AudioCtx) return null;
        try { ctx = new AudioCtx(); } catch (e) { return null; }
      }
      if (ctx.state === "suspended") {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function tone(freqStart, freqEnd, dur, type, gainPeak, delay) {
      var ac = ensureContext();
      if (!ac) return;
      var t0 = ac.currentTime + (delay || 0);
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = type || "triangle";
      osc.frequency.setValueAtTime(freqStart, t0);
      if (freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + dur);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainPeak || 0.11, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }

    return {
      setEnabled: function (v) {
        enabled = Boolean(v);
        if (enabled) ensureContext();
      },
      isEnabled: function () { return enabled; },
      jump: function () { tone(290, 560, 0.11, "triangle", 0.10, 0); },
      landFast: function () { tone(135, 68, 0.09, "sine", 0.14, 0); },
      milestone: function () {
        tone(587.33, 587.33, 0.09, "sine", 0.09, 0);
        tone(880, 880, 0.16, "sine", 0.09, 0.09);
      },
      unlock: function () {
        tone(523.25, 523.25, 0.11, "triangle", 0.11, 0);
        tone(659.25, 659.25, 0.11, "triangle", 0.11, 0.10);
        tone(783.99, 783.99, 0.12, "triangle", 0.11, 0.20);
        tone(1046.5, 1046.5, 0.26, "triangle", 0.12, 0.30);
      },
      crash: function () {
        tone(180, 62, 0.22, "sawtooth", 0.12, 0);
        tone(95, 42, 0.26, "square", 0.08, 0.03);
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Pengontrol utama game di browser
  // ---------------------------------------------------------------------------
  function initGame() {
    var canvas = document.getElementById("game-canvas");
    if (!canvas) return;

    var ctx = canvas.getContext("2d");
    var prefersReducedMotion = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Elemen UI
    var elThemeToggle = document.getElementById("theme-toggle");
    var elModeEndless = document.getElementById("mode-endless");
    var elModeDaily = document.getElementById("mode-daily");
    var elDinoPickerBtn = document.getElementById("dino-picker-btn");
    var elDinoPickerLabel = document.getElementById("dino-picker-label");
    var elPauseBtn = document.getElementById("pause-btn");
    var elSoundToggle = document.getElementById("sound-toggle");
    var elHudScore = document.getElementById("hud-score");
    var elHudBest = document.getElementById("hud-best");
    var elStartOverlay = document.getElementById("start-overlay");
    var elStartModeNote = document.getElementById("start-mode-note");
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
    var elDailyStatus = document.getElementById("daily-status");
    var elTouchDuck = document.getElementById("touch-duck");
    var elTouchJump = document.getElementById("touch-jump");
    var elDinoModal = document.getElementById("dino-modal");
    var elDinoModalClose = document.getElementById("dino-modal-close");
    var elDinoModalProgress = document.getElementById("dino-modal-progress");
    var elDinoGrid = document.getElementById("dino-grid");

    var sound = createSoundEngine();
    var todayKey = formatDateKey(new Date());

    function loadProgress() {
      try {
        var raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
        return normalizeProgress(raw, todayKey);
      } catch (e) {
        return defaultProgress(todayKey);
      }
    }

    function saveProgress() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
      } catch (e) {}
    }

    var progress = loadProgress();
    sound.setEnabled(progress.soundOn);

    // State permainan
    var initialHash = (root.location && root.location.hash || "").toLowerCase();
    var mode = (initialHash === "#today" || initialHash === "#hari-ini") ? "daily" : "endless";
    var phase = "start"; // "start" | "playing" | "paused" | "gameover"
    var runRng = createRng(Date.now() >>> 0);
    var player = createPlayerState();
    var obstacles = [];
    var particles = [];
    var elapsed = 0;
    var distance = 0;
    var score = 0;
    var lastMilestone = 0;
    var speed = START_SPEED;
    var spawnWorldX = W + 460;
    var lastKind = "boulder-moss";
    var animTime = 0;
    var dustTimer = 0;
    var shakeTime = 0;
    var gameOverAt = 0;
    var lastCause = "";
    var lastRunUnlocked = null;
    var prevFrameTs = 0;
    var rafId = 0;
    var readyToRender = false;
    var cam = computeCamera(root.innerWidth || W, root.innerHeight || H);

    // Input state
    var keyJumpHeld = false;
    var keyDuckHeld = false;
    var touchJumpHeld = false;
    var touchDuckHeld = false;
    var pendingJumpPress = false;
    var swipeStartY = null;

    function focusGameFrame() {
      try { root.focus(); } catch (e) {}
      try { canvas.focus({ preventScroll: true }); } catch (e) {}
    }

    var lastCssW = 0;
    var lastCssH = 0;
    var lastDpr = 0;

    // Ukuran kanvas & kamera mengikuti jendela / iframe (termasuk saat layar penuh)
    function syncViewportSize() {
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      var cssW = Math.max(1, Math.round(root.innerWidth || canvas.clientWidth || W));
      var cssH = Math.max(1, Math.round(root.innerHeight || canvas.clientHeight || H));
      var targetW = Math.round(cssW * dpr);
      var targetH = Math.round(cssH * dpr);
      var changed = cssW !== lastCssW || cssH !== lastCssH || dpr !== lastDpr ||
        canvas.width !== targetW || canvas.height !== targetH;
      if (!changed) return false;
      lastCssW = cssW;
      lastCssH = cssH;
      lastDpr = dpr;
      canvas.width = targetW;
      canvas.height = targetH;
      cam = computeCamera(cssW, cssH);
      return true;
    }

    function resizeCanvas() {
      if (syncViewportSize() && readyToRender) {
        render();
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

    // Tema terang/gelap sinkron dengan portal utama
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

    function activeDino() {
      return getDinoById(progress.selectedDino);
    }

    function currentBest() {
      return mode === "daily" ? progress.daily.best : progress.bestEndless;
    }

    function spawnDust(x, heightAboveGround, count, speedScale) {
      if (prefersReducedMotion) return;
      for (var i = 0; i < count; i++) {
        particles.push({
          x: x + (Math.random() - 0.5) * 14,
          hAbove: Math.max(0, heightAboveGround) + Math.random() * 4,
          vx: -(60 + Math.random() * 90) * (speedScale || 1),
          vy: 35 + Math.random() * 65,
          size: 4 + Math.random() * 5,
          life: 0.34 + Math.random() * 0.2,
          maxLife: 0.54,
          color: Math.random() < 0.5 ? "#EFE2CB" : "#C9B190"
        });
      }
    }

    function updateUI() {
      var unlockedList = getUnlockedDinos(progress.totalPoints);
      var dino = activeDino();
      var playing = phase === "playing";
      var paused = phase === "paused";

      elModeEndless.classList.toggle("is-active", mode === "endless");
      elModeEndless.setAttribute("aria-pressed", mode === "endless" ? "true" : "false");
      elModeDaily.classList.toggle("is-active", mode === "daily");
      elModeDaily.setAttribute("aria-pressed", mode === "daily" ? "true" : "false");
      elModeEndless.disabled = playing || paused;
      elModeDaily.disabled = playing || paused;

      elDinoPickerBtn.disabled = playing || paused;
      elDinoPickerLabel.textContent = dino.name + " · " + unlockedList.length + "/" + DINOS.length;

      elPauseBtn.hidden = !(playing || paused);
      elPauseBtn.textContent = paused ? "Lanjut" : "Jeda";

      elSoundToggle.textContent = progress.soundOn ? "Suara nyala" : "Suara mati";
      elSoundToggle.setAttribute("aria-pressed", progress.soundOn ? "true" : "false");

      elHudScore.textContent = formatInt(score);
      elHudBest.textContent = "Rekor " + formatInt(currentBest());

      elStartOverlay.hidden = phase !== "start";
      elPauseOverlay.hidden = phase !== "paused";
      elGameOverOverlay.hidden = phase !== "gameover";

      if (mode === "daily") {
        elStartModeNote.hidden = false;
        elStartModeNote.textContent = "Lintasan Hari Ini · " + formatIndonesianDate(todayKey);
        elDailyStatus.hidden = false;
        elDailyStatus.textContent =
          formatIndonesianDate(todayKey) + ": semua pemain mendapat lintasan yang sama sampai tengah malam. " +
          "Rekor terbaikmu " + formatInt(progress.daily.best) + " dalam " + progress.daily.tries + " percobaan.";
      } else {
        elStartModeNote.hidden = true;
        elDailyStatus.hidden = true;
      }

      var nextDino = getNextLockedDino(progress.totalPoints);
      if (nextDino) {
        elStartProgress.textContent =
          "Poin total " + formatInt(progress.totalPoints) + " · " + nextDino.name +
          " terbuka di " + formatInt(nextDino.unlockAt) + " poin";
      } else {
        elStartProgress.textContent =
          "Poin total " + formatInt(progress.totalPoints) + " · Semua 6 dinosaurus sudah terbuka!";
      }
    }

    function buildDinoPreviewCanvas(dino) {
      var c = document.createElement("canvas");
      c.width = 240;
      c.height = 110;
      c.className = "dino-preview";
      var g = c.getContext("2d");
      var grad = g.createLinearGradient(0, 0, 0, 110);
      grad.addColorStop(0, "#63BFF5");
      grad.addColorStop(1, "#D2F1FF");
      g.fillStyle = grad;
      g.fillRect(0, 0, 240, 110);
      g.fillStyle = "#6BBF3F";
      g.fillRect(0, 92, 240, 18);
      g.fillStyle = "#9C5B2D";
      g.fillRect(0, 98, 240, 12);
      g.save();
      g.translate(128, 92);
      g.scale(1.15, 1.15);
      drawDino(g, dino, 0, 0, 0, 0.2, "idle");
      g.restore();
      return c;
    }

    function renderDinoModal() {
      elDinoModalProgress.textContent = "Total poin terkumpul: " + formatInt(progress.totalPoints);
      elDinoGrid.textContent = "";
      for (var i = 0; i < DINOS.length; i++) {
        (function (d) {
          var unlocked = progress.totalPoints >= d.unlockAt;
          var selected = progress.selectedDino === d.id;
          var card = document.createElement("button");
          card.type = "button";
          card.className = "dino-card" + (selected ? " is-selected" : "");
          card.disabled = !unlocked;
          card.setAttribute("aria-pressed", selected ? "true" : "false");

          var preview = buildDinoPreviewCanvas(d);
          if (!unlocked) preview.style.filter = "grayscale(1) brightness(0.65)";
          card.appendChild(preview);

          var nameEl = document.createElement("div");
          nameEl.className = "dino-card-name";
          nameEl.textContent = d.name;
          card.appendChild(nameEl);

          var statusEl = document.createElement("div");
          statusEl.className = "dino-card-status";
          if (selected) {
            statusEl.textContent = "Sedang dipakai";
          } else if (unlocked) {
            statusEl.textContent = "Terbuka — pilih";
          } else {
            statusEl.textContent = "Butuh " + formatInt(d.unlockAt - progress.totalPoints) + " poin lagi";
          }
          card.appendChild(statusEl);

          if (!unlocked) {
            var bar = document.createElement("div");
            bar.className = "dino-progress-bar";
            var fill = document.createElement("div");
            fill.className = "dino-progress-fill";
            var pct = Math.min(100, Math.round((progress.totalPoints / d.unlockAt) * 100));
            fill.style.width = pct + "%";
            bar.appendChild(fill);
            card.appendChild(bar);
          }

          card.addEventListener("click", function () {
            if (!unlocked) return;
            progress.selectedDino = d.id;
            saveProgress();
            updateUI();
            renderDinoModal();
          });

          elDinoGrid.appendChild(card);
        })(DINOS[i]);
      }
    }

    function openDinoModal() {
      if (phase === "playing" || phase === "paused") return;
      renderDinoModal();
      elDinoModal.hidden = false;
      elDinoPickerBtn.setAttribute("aria-expanded", "true");
      elDinoModalClose.focus();
    }

    function closeDinoModal() {
      elDinoModal.hidden = true;
      elDinoPickerBtn.setAttribute("aria-expanded", "false");
    }

    function setMode(nextMode) {
      if (phase === "playing" || phase === "paused") return;
      mode = nextMode === "daily" ? "daily" : "endless";
      todayKey = formatDateKey(new Date());
      progress = normalizeProgress(progress, todayKey);
      if (root.history && root.history.replaceState) {
        try {
          var search = (root.location && root.location.search) || "";
          root.history.replaceState(null, "", search + (mode === "daily" ? "#today" : "#endless"));
        } catch (e) {}
      }
      if (phase === "gameover") {
        phase = "start";
      }
      obstacles = [];
      particles = [];
      score = 0;
      distance = 0;
      elapsed = 0;
      speed = START_SPEED;
      spawnWorldX = W + 460;
      player = createPlayerState();
      updateUI();
    }

    function startRun() {
      closeDinoModal();
      todayKey = formatDateKey(new Date());
      progress = normalizeProgress(progress, todayKey);
      runRng = mode === "daily"
        ? createRng(createDailySeed(todayKey))
        : createRng(((Date.now() ^ Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0));

      player = createPlayerState();
      obstacles = [];
      particles = [];
      elapsed = 0;
      distance = 0;
      score = 0;
      lastMilestone = 0;
      speed = START_SPEED;
      lastKind = "boulder-moss";
      spawnWorldX = W + 460;
      shakeTime = 0;
      lastCause = "";
      lastRunUnlocked = null;
      elCopyNote.textContent = "";
      phase = "playing";
      prevFrameTs = performance.now();
      updateUI();
      focusGameFrame();
    }

    function pauseRun() {
      if (phase !== "playing") return;
      phase = "paused";
      updateUI();
    }

    function resumeRun() {
      if (phase !== "paused") return;
      phase = "playing";
      prevFrameTs = performance.now();
      updateUI();
      focusGameFrame();
    }

    function triggerGameOver(cause) {
      if (phase === "gameover") return;
      phase = "gameover";
      gameOverAt = performance.now();
      lastCause = cause || "Kamu menabrak rintangan";
      shakeTime = prefersReducedMotion ? 0 : 0.24;
      sound.crash();
      spawnDust(DINO_X, Math.max(0, player.feetY) + 10, 12, 1.3);

      var finalScore = Math.floor(score);
      var res = applyRunResult(progress, mode, finalScore, todayKey);
      progress = res.progress;
      saveProgress();

      lastRunUnlocked = res.unlocked.length > 0 ? res.unlocked[res.unlocked.length - 1] : null;
      if (lastRunUnlocked) sound.unlock();

      elGameOverCause.textContent = lastCause;
      elGameOverScore.textContent = formatInt(finalScore);
      if (mode === "daily") {
        elGameOverMeta.textContent =
          "Rekor " + formatInt(progress.daily.best) + " · percobaan ke-" + progress.daily.tries + " hari ini";
      } else {
        elGameOverMeta.textContent = "Rekor " + formatInt(progress.bestEndless);
      }

      if (lastRunUnlocked) {
        elUnlockBanner.hidden = false;
        elUnlockBannerText.textContent = "Dinosaurus baru: " + lastRunUnlocked.name + "!";
        elUnlockUseBtn.hidden = false;
        elUnlockUseBtn.textContent = "Main sebagai " + lastRunUnlocked.name;
      } else {
        elUnlockBanner.hidden = true;
        elUnlockUseBtn.hidden = true;
      }

      var nextDino = getNextLockedDino(progress.totalPoints);
      if (nextDino) {
        elGameOverNext.textContent =
          nextDino.name + " terbuka dalam " + formatInt(nextDino.unlockAt - progress.totalPoints) + " poin lagi";
      } else {
        elGameOverNext.textContent = "Hebat! Semua 6 dinosaurus sudah terbuka.";
      }

      elCopyNote.textContent = "";
      updateUI();
    }

    function copyResult() {
      var modeLabel = mode === "daily" ? "Lintasan Hari Ini (" + formatIndonesianDate(todayKey) + ")" : "Tanpa Batas";
      var dino = activeDino();
      var text =
        "Dino Run · " + modeLabel + "\n" +
        "Skor: " + formatInt(score) + " | Rekor: " + formatInt(currentBest()) + "\n" +
        "Dinosaurus: " + dino.name + "\n" +
        lastCause;

      function done() {
        elCopyNote.textContent = "Hasil tersalin!";
      }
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

    function handleJumpTrigger() {
      if (phase === "start") {
        startRun();
        return;
      }
      if (phase === "paused") {
        resumeRun();
        return;
      }
      if (phase === "gameover") {
        if (performance.now() - gameOverAt >= RESTART_GUARD_MS) {
          startRun();
        }
        return;
      }
      pendingJumpPress = true;
    }

    // Event listener tombol UI
    elModeEndless.addEventListener("click", function () { setMode("endless"); });
    elModeDaily.addEventListener("click", function () { setMode("daily"); });
    elDinoPickerBtn.addEventListener("click", openDinoModal);
    elDinoModalClose.addEventListener("click", closeDinoModal);
    elDinoModal.addEventListener("click", function (e) {
      if (e.target === elDinoModal) closeDinoModal();
    });
    elPauseBtn.addEventListener("click", function () {
      if (phase === "playing") pauseRun();
      else if (phase === "paused") resumeRun();
    });
    elResumeBtn.addEventListener("click", resumeRun);
    elSoundToggle.addEventListener("click", function () {
      progress.soundOn = !progress.soundOn;
      sound.setEnabled(progress.soundOn);
      saveProgress();
      updateUI();
    });
    elRestartBtn.addEventListener("click", startRun);
    elUnlockUseBtn.addEventListener("click", function () {
      if (lastRunUnlocked) {
        progress.selectedDino = lastRunUnlocked.id;
        saveProgress();
      }
      startRun();
    });
    elCopyBtn.addEventListener("click", copyResult);

    // Kontrol keyboard
    document.addEventListener("keydown", function (e) {
      if (!elDinoModal.hidden) {
        if (e.key === "Escape") closeDinoModal();
        return;
      }
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea") return;

      var isJumpKey = e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW";
      var isDuckKey = e.code === "ArrowDown" || e.code === "KeyS";
      var isPauseKey = e.code === "KeyP" || e.code === "Escape";

      if (isJumpKey) {
        e.preventDefault();
        if (!e.repeat) {
          handleJumpTrigger();
        }
        keyJumpHeld = true;
      } else if (isDuckKey) {
        e.preventDefault();
        keyDuckHeld = true;
      } else if (isPauseKey && !e.repeat) {
        if (phase === "playing") pauseRun();
        else if (phase === "paused") resumeRun();
      } else if (e.code === "Enter" && phase === "gameover" && !e.repeat) {
        if (performance.now() - gameOverAt >= RESTART_GUARD_MS) {
          startRun();
        }
      }
    });

    document.addEventListener("keyup", function (e) {
      if (e.code === "Space" || e.code === "ArrowUp" || e.code === "KeyW") {
        keyJumpHeld = false;
      } else if (e.code === "ArrowDown" || e.code === "KeyS") {
        keyDuckHeld = false;
      }
    });

    root.addEventListener("blur", function () {
      keyJumpHeld = false;
      keyDuckHeld = false;
      touchJumpHeld = false;
      touchDuckHeld = false;
    });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden && phase === "playing") {
        pauseRun();
      }
    });

    // Kontrol sentuh di kanvas (ketuk = lompat, geser ke bawah = menunduk)
    elPauseOverlay.addEventListener("click", function (e) {
      if (e.target === elPauseOverlay) {
        resumeRun();
      }
    });
    canvas.addEventListener("pointerdown", function (e) {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
      focusGameFrame();
      swipeStartY = e.clientY;
      touchJumpHeld = true;
      handleJumpTrigger();
    });
    canvas.addEventListener("pointermove", function (e) {
      if (swipeStartY !== null && e.clientY - swipeStartY > 28) {
        touchJumpHeld = false;
        touchDuckHeld = true;
      }
    });
    function releaseCanvasPointer() {
      swipeStartY = null;
      touchJumpHeld = false;
      touchDuckHeld = false;
    }
    canvas.addEventListener("pointerup", releaseCanvasPointer);
    canvas.addEventListener("pointercancel", releaseCanvasPointer);
    canvas.addEventListener("pointerleave", function () {
      swipeStartY = null;
    });

    // Kontrol ibu jari HP (tombol Menunduk & Lompat di bawah kanvas)
    elTouchJump.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      elTouchJump.classList.add("is-pressed");
      touchJumpHeld = true;
      handleJumpTrigger();
    });
    function releaseTouchJump() {
      elTouchJump.classList.remove("is-pressed");
      touchJumpHeld = false;
    }
    elTouchJump.addEventListener("pointerup", releaseTouchJump);
    elTouchJump.addEventListener("pointercancel", releaseTouchJump);
    elTouchJump.addEventListener("pointerleave", releaseTouchJump);

    elTouchDuck.addEventListener("pointerdown", function (e) {
      e.preventDefault();
      elTouchDuck.classList.add("is-pressed");
      touchDuckHeld = true;
    });
    function releaseTouchDuck() {
      elTouchDuck.classList.remove("is-pressed");
      touchDuckHeld = false;
    }
    elTouchDuck.addEventListener("pointerup", releaseTouchDuck);
    elTouchDuck.addEventListener("pointercancel", releaseTouchDuck);
    elTouchDuck.addEventListener("pointerleave", releaseTouchDuck);

    // -------------------------------------------------------------------------
    // Update & render loop
    // -------------------------------------------------------------------------
    function update(dt) {
      animTime += dt;
      if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);

      if (phase !== "playing") {
        // Gerakkan asap/awan pelan pada layar awal
        return;
      }

      elapsed += dt;
      speed = getSpeedAtTime(elapsed);
      var dx = speed * dt;
      distance += dx;
      score = distance * SCORE_PER_DIST;

      // Bunyi milestone setiap 100 poin
      var milestone = Math.floor(score / 100);
      if (milestone > lastMilestone) {
        lastMilestone = milestone;
        sound.milestone();
      }

      // Geser rintangan
      for (var i = obstacles.length - 1; i >= 0; i--) {
        obstacles[i].x -= dx;
        if (obstacles[i].x + obstacles[i].width < -80) {
          obstacles.splice(i, 1);
        }
      }

      // Spawn rintangan berikutnya dengan koordinat dunia yang stabil di segala ukuran layar
      var spawnHorizon = distance + cam.camOffsetX + Math.max(W, cam.logicalW) + 80;
      while (spawnWorldX <= spawnHorizon) {
        var nextKind = pickObstacleKind(score, lastKind, runRng);
        var ob = createObstacle(nextKind, spawnWorldX - distance, speed, runRng);
        obstacles.push(ob);
        var gap = computeSpawnGap(elapsed, speed, lastKind, nextKind, runRng);
        spawnWorldX += ob.width + gap;
        lastKind = nextKind;
      }

      // Fisika pemain
      var res = stepPlayerPhysics(
        player,
        {
          jumpPressed: pendingJumpPress,
          jumpHeld: keyJumpHeld || touchJumpHeld,
          duckHeld: keyDuckHeld || touchDuckHeld
        },
        obstacles,
        dt
      );
      pendingJumpPress = false;

      if (res.jumped) {
        sound.jump();
        spawnDust(DINO_X, 0, 5, 0.9);
      }
      if (res.landed) {
        if (res.fastLanded) {
          sound.landFast();
          spawnDust(DINO_X, 0, 8, 1.15);
        } else {
          spawnDust(DINO_X, 0, 4, 0.8);
        }
      }
      if (res.fellInPit) {
        triggerGameOver(res.fellInPit.cause);
        return;
      }

      // Partikel debu langkah
      if (player.grounded) {
        dustTimer -= dt;
        if (dustTimer <= 0) {
          dustTimer = 0.14;
          spawnDust(DINO_X - 10, 0, 1, 0.65);
        }
      }

      for (var p = particles.length - 1; p >= 0; p--) {
        var pt = particles[p];
        pt.life -= dt;
        if (pt.life <= 0) {
          particles.splice(p, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.hAbove = Math.max(0, pt.hAbove + pt.vy * dt);
        pt.vy -= 180 * dt;
      }

      // Cek tabrakan dengan rintangan padat & pterosaurus
      var hit = checkCollision(DINO_X, player.feetY, player.ducking, obstacles);
      if (hit) {
        triggerGameOver(hit.cause);
        return;
      }

      elHudScore.textContent = formatInt(score);
      if (Math.floor(score) > currentBest()) {
        elHudBest.textContent = "Rekor " + formatInt(score);
      }
    }

    function render() {
      syncViewportSize();
      var dpr = Math.min(2, root.devicePixelRatio || 1);
      var vw = cam.logicalW;
      var vh = cam.logicalH;
      var groundY = cam.groundY;
      var startX = cam.camOffsetX;
      var totalScale = dpr * cam.scale;
      var shakeX = 0;
      var shakeY = 0;

      if (shakeTime > 0 && !prefersReducedMotion) {
        var amp = shakeTime * 28;
        shakeX = (Math.random() - 0.5) * amp;
        shakeY = (Math.random() - 0.5) * amp * 0.7;
      }

      ctx.save();
      ctx.setTransform(
        totalScale,
        0,
        0,
        totalScale,
        (-startX + shakeX) * totalScale,
        shakeY * totalScale
      );

      drawSkyAndSun(ctx, startX, vw, vh, groundY, distance, animTime);
      drawMountainsAndVolcano(ctx, startX, vw, groundY, distance, animTime);
      drawMidHills(ctx, startX, vw, groundY, distance);
      drawMidJungle(ctx, startX, vw, groundY, distance);
      drawGroundAndFossils(ctx, startX, vw, vh, groundY, distance, obstacles, animTime);
      drawGrassStrip(ctx, startX, vw, groundY, distance, obstacles);

      // Rintangan
      for (var i = 0; i < obstacles.length; i++) {
        drawObstacle(ctx, obstacles[i], groundY, animTime);
      }

      // Bayangan kontak dinosaurus (sembunyikan di atas jurang)
      if (!isOverPit(DINO_X, obstacles)) {
        var shadowScale = Math.max(0.32, 1 - Math.max(0, player.feetY) / 170);
        ctx.fillStyle = "rgba(18, 30, 12, " + (0.28 * shadowScale).toFixed(2) + ")";
        ctx.beginPath();
        ctx.ellipse(DINO_X, groundY + 3, 28 * shadowScale, 6 * shadowScale, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Partikel debu relatif terhadap groundY
      for (var p = 0; p < particles.length; p++) {
        var pt = particles[p];
        var a = Math.max(0, pt.life / pt.maxLife) * 0.78;
        ctx.fillStyle = pt.color;
        ctx.globalAlpha = a;
        ctx.fillRect(pt.x - pt.size * 0.5, groundY - pt.hAbove - pt.size * 0.5, pt.size, pt.size);
      }
      ctx.globalAlpha = 1;

      // Dinosaurus pemain
      var animState = "idle";
      if (phase === "gameover") animState = "crash";
      else if (phase === "playing" || phase === "paused") {
        if (!player.grounded) animState = "jump";
        else if (player.ducking) animState = "duck";
        else animState = "run";
      }
      drawDino(ctx, activeDino(), DINO_X, groundY, player.feetY, animTime, animState);

      ctx.restore();
    }

    function frame(ts) {
      if (!prevFrameTs) prevFrameTs = ts;
      var dt = Math.min(0.05, Math.max(0, (ts - prevFrameTs) / 1000));
      prevFrameTs = ts;

      update(dt);
      render();
      rafId = root.requestAnimationFrame(frame);
    }

    readyToRender = true;
    updateUI();
    render();
    rafId = root.requestAnimationFrame(frame);

    // Expose kecil untuk debugging bila perlu
    root.__dinoRunState = function () {
      return {
        phase: phase,
        mode: mode,
        score: Math.floor(score),
        best: currentBest(),
        totalPoints: progress.totalPoints,
        selectedDino: progress.selectedDino,
        obstacleCount: obstacles.length,
        playerY: player.feetY,
        ducking: player.ducking,
        canvasW: canvas.width,
        canvasH: canvas.height,
        logicalW: cam.logicalW,
        logicalH: cam.logicalH,
        groundY: cam.groundY,
        scale: cam.scale
      };
    };
    void rafId;
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initGame);
  } else {
    initGame();
  }
})(typeof window !== "undefined" ? window : globalThis);
