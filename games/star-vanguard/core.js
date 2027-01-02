/*
 * Logika murni Star Vanguard 3D (tanpa ketergantungan DOM/WebGL).
 * Dibagi antara runtime browser (window.StarVanguardCore) dan uji Node.js.
 */
(function (root) {
  "use strict";

  var BOUNDS_X = 12.5;
  var BOUNDS_Y = 7.2;
  var PLAYER_Z = 0;
  var SPAWN_Z = -155;
  var DESPAWN_Z = 14;
  var LASER_MIN_Z = -170;

  var PLAYER_SPEED = 22.5;
  var PLAYER_HIT_RADIUS = 1.05;
  var MAX_SHIELD = 100;
  var MAX_EMP = 3;
  var START_EMP = 1;
  var EMP_DAMAGE = 18;

  var ROLL_DURATION = 0.45;
  var ROLL_COOLDOWN = 2.2;
  var INVULN_AFTER_HIT = 1.1;

  var COMBO_WINDOW = 3.2;
  var MAX_COMBO = 8;
  var OVERCHARGE_DURATION = 8.0;

  var STORAGE_KEY = "star-vanguard-v1";

  // Tiga pesawat yang bisa dibuka (semuanya punya kecepatan, hitbox, & daya tembak identik).
  var SHIPS = [
    {
      id: "vanguard",
      name: "Vanguard Mk-I",
      unlockAt: 0,
      tagline: "Interceptor putih-kobalt lincah berimbang.",
      hull: "#E6EEF8",
      accent: "#2D7BFF",
      trim: "#1D2842",
      glow: "#38F2FF",
      canopy: "#183B66"
    },
    {
      id: "solaris",
      name: "Solaris Viper",
      unlockAt: 3000,
      tagline: "Sayap maju merah-emas dengan dorongan surya.",
      hull: "#D93A43",
      accent: "#F7B733",
      trim: "#2C1620",
      glow: "#FFAE34",
      canopy: "#134B46"
    },
    {
      id: "phantom",
      name: "Nebula Phantom",
      unlockAt: 10000,
      tagline: "Delta siluman obsidian berlapis plasma zamrud.",
      hull: "#2C384E",
      accent: "#22E58B",
      trim: "#121826",
      glow: "#3EFFB3",
      canopy: "#133E37"
    }
  ];

  var ENEMY_SPECS = {
    scout: {
      kind: "scout",
      label: "Scout Drone",
      hp: 2,
      score: 100,
      radius: 1.55,
      contactDamage: 20,
      speedBase: 23,
      fireCooldown: 2.35
    },
    interceptor: {
      kind: "interceptor",
      label: "Interceptor",
      hp: 3,
      score: 180,
      radius: 1.75,
      contactDamage: 24,
      speedBase: 30,
      fireCooldown: 1.75
    },
    cruiser: {
      kind: "cruiser",
      label: "Heavy Cruiser",
      hp: 7,
      score: 360,
      radius: 2.65,
      contactDamage: 32,
      speedBase: 14,
      fireCooldown: 2.05
    },
    asteroid: {
      kind: "asteroid",
      label: "Asteroid",
      hp: 4,
      score: 80,
      radius: 2.25,
      contactDamage: 26,
      speedBase: 20,
      fireCooldown: 999
    },
    boss: {
      kind: "boss",
      label: "Dreadnought",
      hp: 44,
      score: 1500,
      radius: 5.2,
      contactDamage: 40,
      speedBase: 10,
      fireCooldown: 1.35
    }
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function formatInt(n) {
    return Math.floor(Math.max(0, Number(n) || 0)).toLocaleString("id-ID");
  }

  function createRng(seed) {
    var a = (Number(seed) || 1) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Hitung FOV & jarak kamera adaptif agar koridor horizontal [-12.5, 12.5]
  // selalu terlihat penuh baik di desktop ultrawide maupun HP portrait (390x844).
  function computeCameraProjection(viewW, viewH) {
    var vw = Math.max(1, Number(viewW) || 1280);
    var vh = Math.max(1, Number(viewH) || 720);
    var aspect = vw / vh;
    var baseFov = 56;
    var camZ = 18.5;
    var camY = 2.6;
    var fov = baseFov;

    if (aspect < 1.15) {
      // Pada layar portrait/kotak, perlebar FOV dan mundurkan sedikit kamera
      // sehingga lebar frustum horizontal di z = 0 mencakup BOUNDS_X * 2 + margin.
      var minHalfW = BOUNDS_X + 2.6;
      camZ = 21.5;
      var neededHalfTanH = minHalfW / camZ;
      var neededHalfTanV = neededHalfTanH / aspect;
      var neededFov = (2 * Math.atan(neededHalfTanV) * 180) / Math.PI;
      fov = clamp(neededFov, 56, 86);
      // Jika masih kurang lebar pada layar sangat sempit, mundurkan kamera sedikit lagi.
      var actualHalfTanV = Math.tan((fov * Math.PI) / 360);
      var actualHalfTanH = actualHalfTanV * aspect;
      if (actualHalfTanH * camZ < minHalfW) {
        camZ = minHalfW / actualHalfTanH;
      }
      camY = 3.1;
    } else if (aspect < 1.45) {
      camZ = 20.0;
      fov = 58;
    }

    var halfTanV = Math.tan((fov * Math.PI) / 360);
    var halfWAtOrigin = halfTanV * aspect * camZ;
    return {
      viewW: vw,
      viewH: vh,
      aspect: aspect,
      fov: fov,
      camZ: camZ,
      camY: camY,
      halfWAtOrigin: halfWAtOrigin
    };
  }

  function clampPlayerPosition(x, y) {
    return {
      x: clamp(x, -BOUNDS_X, BOUNDS_X),
      y: clamp(y, -BOUNDS_Y, BOUNDS_Y)
    };
  }

  // Konfigurasi offset laras meriam sesuai level senjata (1..3).
  function getBlasterOffsets(weaponLevel) {
    var lv = clamp(Math.floor(Number(weaponLevel) || 1), 1, 3);
    if (lv === 1) {
      return [
        { x: -1.15, y: -0.15, vx: 0, vy: 0, dmg: 1 },
        { x: 1.15, y: -0.15, vx: 0, vy: 0, dmg: 1 }
      ];
    }
    if (lv === 2) {
      return [
        { x: 0, y: 0.1, vx: 0, vy: 0, dmg: 1.2 },
        { x: -1.35, y: -0.15, vx: -5.5, vy: 0, dmg: 1 },
        { x: 1.35, y: -0.15, vx: 5.5, vy: 0, dmg: 1 }
      ];
    }
    return [
      { x: -0.95, y: -0.05, vx: 0, vy: 0, dmg: 1.25 },
      { x: 0.95, y: -0.05, vx: 0, vy: 0, dmg: 1.25 },
      { x: -1.75, y: -0.2, vx: -8.5, vy: 0, dmg: 1 },
      { x: 1.75, y: -0.2, vx: 8.5, vy: 0, dmg: 1 }
    ];
  }

  function getFireInterval(weaponLevel, overchargeTimer) {
    var lv = clamp(Math.floor(Number(weaponLevel) || 1), 1, 3);
    var base = lv === 1 ? 0.19 : (lv === 2 ? 0.17 : 0.155);
    return overchargeTimer > 0 ? base * 0.68 : base;
  }

  function buildWavePlan(waveNum) {
    var w = Math.max(1, Math.floor(Number(waveNum) || 1));
    var rng = createRng(0x5A170000 + w * 7919);
    var isBossWave = w % 3 === 0;
    var tier = Math.ceil(w / 3);
    var speedMult = Math.min(1.85, 1 + (w - 1) * 0.08);
    var spawns = [];

    if (isBossWave) {
      spawns.push({
        kind: "boss",
        delay: 1.2,
        x: 0,
        y: 1.2,
        hp: 28 + tier * 16,
        score: 1500 * tier,
        speedMult: 1 + (tier - 1) * 0.1,
        pattern: "boss"
      });
      var escortCount = 4 + Math.min(6, tier * 2);
      for (let e = 0; e < escortCount; e++) {
        spawns.push({
          kind: e % 3 === 0 ? "asteroid" : "scout",
          delay: 3.4 + e * 2.1,
          x: (rng() * 2 - 1) * (BOUNDS_X - 2.0),
          y: (rng() * 2 - 1) * (BOUNDS_Y - 2.2),
          hp: e % 3 === 0 ? ENEMY_SPECS.asteroid.hp : ENEMY_SPECS.scout.hp,
          score: e % 3 === 0 ? ENEMY_SPECS.asteroid.score : ENEMY_SPECS.scout.score,
          speedMult: speedMult * 0.92,
          pattern: e % 2 === 0 ? "sine" : "straight"
        });
      }
      return {
        wave: w,
        isBossWave: true,
        tier: tier,
        speedMult: speedMult,
        spawns: spawns
      };
    }

    var totalCount = Math.min(26, 7 + w * 2);
    var t = 0.7;
    for (var i = 0; i < totalCount; i++) {
      var roll = rng();
      var kind = "scout";
      if (w >= 2 && roll > 0.56 && roll <= 0.80) kind = "interceptor";
      else if (w >= 2 && roll > 0.80 && roll <= 0.93) kind = "asteroid";
      else if (w >= 4 && roll > 0.93) kind = "cruiser";
      else if (w === 1 && roll > 0.74) kind = "asteroid";

      // Sisipkan minimal satu cruiser pada gelombang 2+ agar ritme terasa menantang.
      if (w >= 2 && i === totalCount - 2 && kind === "scout") kind = "cruiser";

      var spec = ENEMY_SPECS[kind];
      var hpBonus = kind === "asteroid" ? 0 : Math.floor((w - 1) / 3);
      spawns.push({
        kind: kind,
        delay: Number(t.toFixed(2)),
        x: Number(((rng() * 2 - 1) * (BOUNDS_X - 2.2)).toFixed(2)),
        y: Number(((rng() * 2 - 1) * (BOUNDS_Y - 2.0)).toFixed(2)),
        hp: spec.hp + hpBonus,
        score: spec.score,
        speedMult: speedMult,
        pattern: kind === "interceptor" ? "swoop" : (kind === "cruiser" ? "hold" : (rng() < 0.5 ? "sine" : "straight"))
      });

      var baseGap = Math.max(0.55, 1.32 - w * 0.065);
      t += baseGap * (0.78 + rng() * 0.45);
    }

    return {
      wave: w,
      isBossWave: false,
      tier: tier,
      speedMult: speedMult,
      spawns: spawns
    };
  }

  function createCombatState() {
    return {
      shield: MAX_SHIELD,
      weaponLevel: 1,
      overchargeTimer: 0,
      empCount: START_EMP,
      rollTimer: 0,
      rollCooldown: 0,
      invulnTimer: 0,
      combo: 1,
      comboTimer: 0,
      score: 0
    };
  }

  function triggerBarrelRoll(state) {
    if (state.rollTimer > 0 || state.rollCooldown > 0) return false;
    state.rollTimer = ROLL_DURATION;
    state.rollCooldown = ROLL_COOLDOWN;
    return true;
  }

  function isInvulnerable(state) {
    return state.rollTimer > 0 || state.invulnTimer > 0;
  }

  function stepCombatTimers(state, dt) {
    var d = Math.max(0, dt);
    if (state.rollTimer > 0) state.rollTimer = Math.max(0, state.rollTimer - d);
    if (state.rollCooldown > 0) state.rollCooldown = Math.max(0, state.rollCooldown - d);
    if (state.invulnTimer > 0) state.invulnTimer = Math.max(0, state.invulnTimer - d);
    if (state.overchargeTimer > 0) state.overchargeTimer = Math.max(0, state.overchargeTimer - d);
    if (state.comboTimer > 0) {
      state.comboTimer = Math.max(0, state.comboTimer - d);
      if (state.comboTimer === 0) state.combo = 1;
    }
  }

  function registerKillScore(state, baseScore) {
    var earned = Math.round(Math.max(0, baseScore) * state.combo);
    state.score += earned;
    state.combo = Math.min(MAX_COMBO, state.combo + 1);
    state.comboTimer = COMBO_WINDOW;
    return earned;
  }

  function applyDamage(state, amount) {
    if (isInvulnerable(state)) return { hit: false, destroyed: false };
    state.shield = Math.max(0, state.shield - Math.max(0, amount));
    state.invulnTimer = INVULN_AFTER_HIT;
    state.combo = 1;
    state.comboTimer = 0;
    return { hit: true, destroyed: state.shield <= 0 };
  }

  function applyPickup(state, kind) {
    if (kind === "weapon") {
      if (state.weaponLevel < 3) {
        state.weaponLevel += 1;
      } else {
        state.overchargeTimer = OVERCHARGE_DURATION;
      }
      return "weapon";
    }
    if (kind === "shield") {
      state.shield = Math.min(MAX_SHIELD, state.shield + 35);
      return "shield";
    }
    if (kind === "emp") {
      if (state.empCount < MAX_EMP) {
        state.empCount += 1;
        return "emp";
      }
      state.score += 350;
      return "emp-bonus";
    }
    state.score += 250 * state.combo;
    return "star";
  }

  function spheresIntersect(a, b) {
    var dx = a.x - b.x;
    var dy = a.y - b.y;
    var dz = a.z - b.z;
    var rSum = a.r + b.r;
    return (dx * dx + dy * dy + dz * dz) <= (rSum * rSum);
  }

  function getShipById(id) {
    for (var i = 0; i < SHIPS.length; i++) {
      if (SHIPS[i].id === id) return SHIPS[i];
    }
    return SHIPS[0];
  }

  function getUnlockedShips(totalPoints) {
    return SHIPS.filter(function (s) { return totalPoints >= s.unlockAt; });
  }

  function getNewlyUnlockedShips(prevTotal, nextTotal) {
    return SHIPS.filter(function (s) { return prevTotal < s.unlockAt && nextTotal >= s.unlockAt; });
  }

  function getNextLockedShip(totalPoints) {
    for (var i = 0; i < SHIPS.length; i++) {
      if (totalPoints < SHIPS[i].unlockAt) return SHIPS[i];
    }
    return null;
  }

  function defaultProgress() {
    return {
      totalPoints: 0,
      bestScore: 0,
      bestWave: 1,
      selectedShip: SHIPS[0].id,
      soundOn: false,
      autoFire: false
    };
  }

  function normalizeProgress(raw, defaultAutoFire) {
    var base = defaultProgress();
    base.autoFire = Boolean(defaultAutoFire);
    if (!raw || typeof raw !== "object") return base;
    base.totalPoints = Math.max(0, Math.floor(Number(raw.totalPoints) || 0));
    base.bestScore = Math.max(0, Math.floor(Number(raw.bestScore) || 0));
    base.bestWave = Math.max(1, Math.floor(Number(raw.bestWave) || 1));
    base.soundOn = Boolean(raw.soundOn);
    if (typeof raw.autoFire === "boolean") base.autoFire = raw.autoFire;
    var ship = getShipById(raw.selectedShip);
    base.selectedShip = base.totalPoints >= ship.unlockAt ? ship.id : SHIPS[0].id;
    return base;
  }

  function applyRunResult(progress, score, wave) {
    var cleanScore = Math.max(0, Math.floor(Number(score) || 0));
    var cleanWave = Math.max(1, Math.floor(Number(wave) || 1));
    var prevTotal = progress.totalPoints;
    var next = normalizeProgress(progress, progress.autoFire);
    next.totalPoints = prevTotal + cleanScore;
    if (cleanScore > next.bestScore) next.bestScore = cleanScore;
    if (cleanWave > next.bestWave) next.bestWave = cleanWave;
    return {
      progress: next,
      unlocked: getNewlyUnlockedShips(prevTotal, next.totalPoints)
    };
  }

  var StarVanguardCore = {
    BOUNDS_X: BOUNDS_X,
    BOUNDS_Y: BOUNDS_Y,
    PLAYER_Z: PLAYER_Z,
    SPAWN_Z: SPAWN_Z,
    DESPAWN_Z: DESPAWN_Z,
    LASER_MIN_Z: LASER_MIN_Z,
    PLAYER_SPEED: PLAYER_SPEED,
    PLAYER_HIT_RADIUS: PLAYER_HIT_RADIUS,
    MAX_SHIELD: MAX_SHIELD,
    MAX_EMP: MAX_EMP,
    START_EMP: START_EMP,
    EMP_DAMAGE: EMP_DAMAGE,
    ROLL_DURATION: ROLL_DURATION,
    ROLL_COOLDOWN: ROLL_COOLDOWN,
    INVULN_AFTER_HIT: INVULN_AFTER_HIT,
    COMBO_WINDOW: COMBO_WINDOW,
    MAX_COMBO: MAX_COMBO,
    OVERCHARGE_DURATION: OVERCHARGE_DURATION,
    STORAGE_KEY: STORAGE_KEY,
    SHIPS: SHIPS,
    ENEMY_SPECS: ENEMY_SPECS,
    clamp: clamp,
    formatInt: formatInt,
    createRng: createRng,
    computeCameraProjection: computeCameraProjection,
    clampPlayerPosition: clampPlayerPosition,
    getBlasterOffsets: getBlasterOffsets,
    getFireInterval: getFireInterval,
    buildWavePlan: buildWavePlan,
    createCombatState: createCombatState,
    triggerBarrelRoll: triggerBarrelRoll,
    isInvulnerable: isInvulnerable,
    stepCombatTimers: stepCombatTimers,
    registerKillScore: registerKillScore,
    applyDamage: applyDamage,
    applyPickup: applyPickup,
    spheresIntersect: spheresIntersect,
    getShipById: getShipById,
    getUnlockedShips: getUnlockedShips,
    getNewlyUnlockedShips: getNewlyUnlockedShips,
    getNextLockedShip: getNextLockedShip,
    defaultProgress: defaultProgress,
    normalizeProgress: normalizeProgress,
    applyRunResult: applyRunResult
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = StarVanguardCore;
  }
  root.StarVanguardCore = StarVanguardCore;
})(typeof window !== "undefined" ? window : globalThis);
