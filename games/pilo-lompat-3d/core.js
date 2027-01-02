(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.PiloCore = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const FIXED_DT = 1 / 60;
  const STORAGE_KEY = "pilo_lompat_3d_progress_v1";

  const PHYSICS = {
    playerW: 0.72,
    playerH: 1.26,
    gravity: 38,
    fallGravityMult: 1.38,
    maxFallSpeed: 24,
    runSpeed: 8.5,
    groundAccel: 66,
    groundDecel: 60,
    airAccel: 44,
    airDecel: 18,
    iceAccel: 17,
    iceDecel: 4.5,
    iceMaxSpeed: 9.6,
    jumpVel: 14.9,
    doubleJumpVel: 13.8,
    jumpCutMult: 0.52,
    dashSpeed: 18.8,
    dashDuration: 0.18,
    dashCooldown: 0.55,
    springVel: 22.0,
    bouncyVel: 19.6,
    stompBounceVel: 13.4,
    stompHoldVel: 16.6,
    coyoteTime: 0.12,
    jumpBuffer: 0.12,
    invulnTime: 1.4,
    crumbleTime: 0.65,
    crumbleRespawn: 3.0,
    knockbackX: 6.2,
    knockbackY: 9.5,
    deathMarginY: -10,
    maxHp: 3
  };

  const SKINS = [
    {
      id: "penjelajah",
      name: "Penjelajah",
      desc: "Bawaan awal",
      tunic: 0xf46c4e,
      scarf: 0x20c9b7,
      hat: 0x3b4e6b,
      accent: 0xffd166,
      boots: 0x6c432b,
      reqType: "default",
      reqValue: 0
    },
    {
      id: "rimba",
      name: "Penjaga Rimba",
      desc: "3 Bintang atau 1 Map",
      tunic: 0x2ea062,
      scarf: 0xffd166,
      hat: 0x1f5f42,
      accent: 0xa7f3d0,
      boots: 0x5c3d2e,
      reqType: "stars_or_maps",
      reqStars: 3,
      reqMaps: 1
    },
    {
      id: "kristal",
      name: "Ksatria Kristal",
      desc: "9 Bintang atau 4 Map",
      tunic: 0x7c5cff,
      scarf: 0x5ef2ff,
      hat: 0x2e216b,
      accent: 0xf0abfc,
      boots: 0x334155,
      reqType: "stars_or_maps",
      reqStars: 9,
      reqMaps: 4
    },
    {
      id: "langit",
      name: "Juara Langit",
      desc: "18 Bintang atau tamat Map 10",
      tunic: 0xf5b700,
      scarf: 0xff4d6d,
      hat: 0xffffff,
      accent: 0x38e8ff,
      boots: 0x92400e,
      reqType: "stars_or_boss",
      reqStars: 18,
      reqMap: 10
    }
  ];

  // Helper ringkas membangun platform, peti, kristal, bintang, dan musuh
  // Parameter ke-2 (topY) adalah permukaan ATAS platform (p.y + p.h === topY)
  function plat(x, topY, w, h, kind, extra) {
    const height = h || 1.6;
    return Object.assign(
      {
        x: x,
        y: Number((topY - height).toFixed(2)),
        w: w,
        h: height,
        d: (extra && extra.d) || 3.4,
        kind: kind || "solid" // solid | oneway | moving | crumble | ice | bouncy | bridge
      },
      extra || {}
    );
  }

  function movingPlat(x, y, w, moveX, moveY, period, phase, extra) {
    return plat(
      x,
      y,
      w,
      0.85,
      "moving",
      Object.assign(
        {
          d: 3.1,
          moveX: moveX || 0,
          moveY: moveY || 0,
          period: period || 3.8,
          phase: phase || 0
        },
        extra || {}
      )
    );
  }

  function crystalLine(startX, y, count, stepX, arcH) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const t = count > 1 ? i / (count - 1) : 0.5;
      const arch = arcH ? Math.sin(t * Math.PI) * arcH : 0;
      out.push({ x: Number((startX + i * stepX).toFixed(2)), y: Number((y + arch).toFixed(2)) });
    }
    return out;
  }

  function star(x, y, idx) {
    return { id: idx, x: x, y: y };
  }

  function crate(x, y, loot) {
    return { x: x, y: y, loot: loot || "crystals" }; // crystals | shield | heart
  }

  function spring(x, y, power) {
    return { x: x, y: y, power: power || PHYSICS.springVel };
  }

  function spike(x, y, count) {
    return { x: x, y: y, w: (count || 1) * 0.95 };
  }

  function enemy(type, x, y, minX, maxX, extra) {
    return Object.assign(
      {
        type: type, // shellbug | hopper | wingling | spiker | boss
        x: x,
        y: y,
        minX: minX !== undefined ? minX : x - 2.5,
        maxX: maxX !== undefined ? maxX : x + 2.5
      },
      extra || {}
    );
  }

  const BIOME_PALETTES = {
    meadow: {
      skyTop: 0x3898ff,
      skyMid: 0x7cd3ff,
      skyBot: 0xdff6ff,
      fog: 0xaee3ff,
      fogNear: 28,
      fogFar: 98,
      sunColor: 0xfff5d6,
      hemiSky: 0xbde8ff,
      hemiGround: 0x4c8d45,
      topColor: "#53c95b",
      topEdge: "#3ca147",
      sideColor: "#a86d42",
      sideDark: "#7b4c2c",
      swatch: "#4ec95b",
      particleColor: "#fff8c4",
      bgmMood: "bright",
      musicTempo: 126
    },
    windhills: {
      skyTop: 0x2d8be8,
      skyMid: 0x99d9ff,
      skyBot: 0xfff0c8,
      fog: 0xd4e9f5,
      fogNear: 30,
      fogFar: 102,
      sunColor: 0xffeeb0,
      hemiSky: 0xd6f0ff,
      hemiGround: 0x7a9644,
      topColor: "#92cf48",
      topEdge: "#6da632",
      sideColor: "#9d7e52",
      sideDark: "#705936",
      swatch: "#95cf49",
      particleColor: "#ffffff",
      bgmMood: "breezy",
      musicTempo: 132
    },
    canyon: {
      skyTop: 0x452c6e,
      skyMid: 0xe06b5c,
      skyBot: 0xffc67d,
      fog: 0xe8956e,
      fogNear: 28,
      fogFar: 95,
      sunColor: 0xffca82,
      hemiSky: 0xffb38a,
      hemiGround: 0x6b3a2e,
      topColor: "#e67e4c",
      topEdge: "#c45b33",
      sideColor: "#a64935",
      sideDark: "#752e20",
      swatch: "#e57644",
      particleColor: "#ffe2a8",
      bgmMood: "adventure",
      musicTempo: 128
    },
    clouds: {
      skyTop: 0x4e75e6,
      skyMid: 0x8cc2ff,
      skyBot: 0xf4f9ff,
      fog: 0xd0e7ff,
      fogNear: 30,
      fogFar: 106,
      sunColor: 0xffffff,
      hemiSky: 0xe0f2ff,
      hemiGround: 0x8aa8d8,
      topColor: "#ffffff",
      topEdge: "#c4defc",
      sideColor: "#a8c6ed",
      sideDark: "#799fd1",
      swatch: "#7cc2ff",
      particleColor: "#e6f5ff",
      bgmMood: "airy",
      musicTempo: 122
    },
    mushroom: {
      skyTop: 0x161b47,
      skyMid: 0x2c2b6d,
      skyBot: 0x486e8a,
      fog: 0x2b3469,
      fogNear: 24,
      fogFar: 88,
      sunColor: 0xbef5ff,
      hemiSky: 0x76b8ff,
      hemiGround: 0x3b2259,
      topColor: "#3cd3b0",
      topEdge: "#219c83",
      sideColor: "#50396e",
      sideDark: "#33224a",
      swatch: "#36d1ae",
      particleColor: "#9dffea",
      bgmMood: "mystic",
      musicTempo: 118
    },
    desert: {
      skyTop: 0x2e75d6,
      skyMid: 0xf5b96b,
      skyBot: 0xffe8b0,
      fog: 0xf4ca86,
      fogNear: 28,
      fogFar: 96,
      sunColor: 0xfff0b8,
      hemiSky: 0xffe4ad,
      hemiGround: 0x996b33,
      topColor: "#f2c15c",
      topEdge: "#d49b39",
      sideColor: "#c98b3e",
      sideDark: "#946126",
      swatch: "#f2be52",
      particleColor: "#fff1be",
      bgmMood: "desert",
      musicTempo: 130
    },
    snow: {
      skyTop: 0x10214a,
      skyMid: 0x245d8c,
      skyBot: 0x9fe8e8,
      fog: 0x7bbad6,
      fogNear: 26,
      fogFar: 94,
      sunColor: 0xdffbff,
      hemiSky: 0xc2f1ff,
      hemiGround: 0x43678c,
      topColor: "#eff9ff",
      topEdge: "#a6e1ff",
      sideColor: "#5a86b3",
      sideDark: "#3b5e82",
      swatch: "#8ce2ff",
      particleColor: "#ffffff",
      bgmMood: "crystal",
      musicTempo: 120
    },
    crystal: {
      skyTop: 0x140d33,
      skyMid: 0x2c1c63,
      skyBot: 0x623b99,
      fog: 0x382370,
      fogNear: 24,
      fogFar: 86,
      sunColor: 0xf5baff,
      hemiSky: 0xc299ff,
      hemiGround: 0x2e174f,
      topColor: "#b86eff",
      topEdge: "#7c3aed",
      sideColor: "#483075",
      sideDark: "#2d1d4f",
      swatch: "#b56bff",
      particleColor: "#f0abfc",
      bgmMood: "crystal",
      musicTempo: 124
    },
    volcano: {
      skyTop: 0x1c0c14,
      skyMid: 0x571a18,
      skyBot: 0xd4491c,
      fog: 0x692316,
      fogNear: 24,
      fogFar: 86,
      sunColor: 0xffa85c,
      hemiSky: 0xff7b47,
      hemiGround: 0x301414,
      topColor: "#4c4654",
      topEdge: "#ff5c1a",
      sideColor: "#2d2633",
      sideDark: "#1c1721",
      swatch: "#ff5c2b",
      particleColor: "#ff9b42",
      bgmMood: "intense",
      musicTempo: 140
    },
    skypalace: {
      skyTop: 0x27408f,
      skyMid: 0x6a9cff,
      skyBot: 0xffe9b5,
      fog: 0xc2d5ff,
      fogNear: 30,
      fogFar: 112,
      sunColor: 0xfff5c4,
      hemiSky: 0xf4f8ff,
      hemiGround: 0xa17c42,
      topColor: "#fff8e8",
      topEdge: "#f5c242",
      sideColor: "#d9c9a3",
      sideDark: "#9e8c66",
      swatch: "#f6c945",
      particleColor: "#fff3b0",
      bgmMood: "royal",
      musicTempo: 138
    }
  };

  // =========================================================================
  // 10 MAP HANDCRAFTED ORISINAL
  // =========================================================================
  const LEVELS = [
    // MAP 1: Lembah Hijau
    {
      id: 1,
      slug: "lembah-hijau",
      name: "Lembah Hijau",
      biome: "meadow",
      subtitle: "Pengenalan lompat, peti relik & kumbang batu",
      spawn: { x: 2, y: -1.6 },
      goal: { x: 108, y: 2.0 },
      deathY: -8,
      checkpoints: [{ x: 54, y: 0.2 }],
      platforms: [
        plat(-2, -1.6, 18, 2.2),
        plat(18.5, -1.6, 11, 2.2),
        plat(22.5, 2.1, 4.2, 0.7, "oneway"),
        plat(32, -0.8, 12, 2.4),
        plat(46.5, 0.2, 13, 2.6),
        plat(62, 0.2, 9, 2.0),
        plat(66.5, 3.0, 4.0, 0.7, "oneway"),
        plat(73.5, 1.2, 12, 2.4),
        plat(88, 0.4, 10, 2.2),
        plat(100.5, 2.0, 12, 2.8)
      ],
      springs: [
        spring(63.2, 0.2, 19.5)
      ],
      crates: [
        crate(11.0, 1.35, "crystals"),
        crate(12.5, 1.35, "shield"),
        crate(37.5, 2.4, "crystals"),
        crate(78.0, 4.1, "heart"),
        crate(92.0, 3.4, "crystals")
      ],
      spikes: [],
      crystals: [
        ...crystalLine(4.6, 0.25, 4, 1.25, 0.85),
        ...crystalLine(23, 3.2, 4, 1.0, 0),
        ...crystalLine(33.5, 0.6, 4, 1.2, 0.6),
        ...crystalLine(49, 1.4, 4, 1.3, 0.5),
        ...crystalLine(67, 4.2, 3, 1.1, 0),
        ...crystalLine(76, 2.4, 4, 1.3, 0.4),
        ...crystalLine(90, 1.6, 4, 1.2, 0.5),
        ...crystalLine(102, 3.1, 3, 1.2, 0.2)
      ],
      stars: [
        star(24.6, 4.6, 0),
        star(56.5, 4.1, 1),
        star(96.0, 4.4, 2)
      ],
      enemies: [
        enemy("shellbug", 23.5, -1.6, 19.2, 28.5),
        enemy("shellbug", 38.5, -0.8, 32.8, 43.0),
        enemy("shellbug", 79.0, 1.2, 74.2, 84.5),
        enemy("shellbug", 93.0, 0.4, 88.8, 97.0)
      ]
    },

    // MAP 2: Bukit Angin
    {
      id: 2,
      slug: "bukit-angin",
      name: "Bukit Angin",
      biome: "windhills",
      subtitle: "Pegas angin, jembatan atas & Drone Sayap",
      spawn: { x: 2, y: -1.6 },
      goal: { x: 118, y: 4.5 },
      deathY: -8,
      checkpoints: [{ x: 60, y: 3.0 }],
      platforms: [
        plat(-2, -1.6, 14, 2.2),
        plat(14.5, 1.8, 9, 2.0),
        plat(17.5, 4.5, 5, 0.7, "oneway"),
        plat(26, 0.2, 10, 2.2),
        plat(38.5, 3.0, 10, 2.0),
        plat(51, 3.0, 14, 2.2),
        plat(68, 1.0, 9, 2.0),
        plat(79.5, 4.0, 8, 2.0),
        plat(90, 2.0, 10, 2.0),
        plat(102.5, 4.5, 8, 2.0),
        plat(112, 4.5, 12, 2.6)
      ],
      springs: [
        spring(10.2, -1.6, 22.0),
        spring(33.8, 0.2, 21.5),
        spring(75.0, 1.0, 21.5),
        spring(97.8, 2.0, 21.0)
      ],
      crates: [
        crate(19.5, 7.2, "shield"),
        crate(43.5, 5.8, "crystals"),
        crate(63.0, 5.8, "heart"),
        crate(94.0, 4.9, "crystals")
      ],
      spikes: [],
      crystals: [
        ...crystalLine(5, 1.0, 3, 1.3, 0.5),
        ...crystalLine(12.2, 3.6, 3, 1.1, 1.2),
        ...crystalLine(28, 1.5, 4, 1.3, 0.4),
        ...crystalLine(40, 4.2, 4, 1.3, 0.5),
        ...crystalLine(53, 4.2, 4, 1.3, 0.2),
        ...crystalLine(70, 2.3, 3, 1.2, 0.3),
        ...crystalLine(81, 5.4, 4, 1.3, 0.5),
        ...crystalLine(104, 5.9, 3, 1.2, 0.3)
      ],
      stars: [
        star(20.0, 8.8, 0),
        star(65.5, 7.4, 1),
        star(106.5, 8.4, 2)
      ],
      enemies: [
        enemy("shellbug", 19.0, 1.8, 15.2, 22.8),
        enemy("wingling", 48.0, 5.3, 44.5, 52.0, { ampY: 0.7 }),
        enemy("shellbug", 55.5, 3.0, 52.0, 61.5),
        enemy("wingling", 88.2, 6.2, 85.2, 91.5, { ampY: 0.8 }),
        enemy("shellbug", 94.0, 2.0, 90.8, 96.5),
        enemy("wingling", 110.2, 6.4, 108.0, 113.0, { ampY: 0.65 })
      ]
    },

    // MAP 3: Ngarai Senja
    {
      id: 3,
      slug: "ngarai-senja",
      name: "Ngarai Senja",
      biome: "canyon",
      subtitle: "Platform bergerak & Golem Lompat",
      spawn: { x: 2, y: -1.6 },
      goal: { x: 124, y: 3.5 },
      deathY: -9,
      checkpoints: [{ x: 64, y: 2.0 }],
      platforms: [
        plat(-2, -1.6, 13, 2.4),
        movingPlat(14.5, -0.4, 4.5, 4.5, 0, 4.0, 0),
        plat(25, 0.6, 12, 2.4),
        movingPlat(40, 1.0, 4.2, 0, 2.8, 3.4, 0.8),
        plat(48, 3.2, 10, 2.2),
        plat(60, 2.0, 11, 2.4),
        movingPlat(75, 2.0, 4.5, 5.0, 0, 4.2, 1.2),
        plat(86, 2.6, 11, 2.2),
        plat(99.5, 1.2, 9, 2.2),
        movingPlat(111.5, 2.0, 4.2, 3.5, 1.5, 3.8, 0.3),
        plat(119, 3.5, 11, 2.8)
      ],
      springs: [
        spring(55.5, 3.2, 20.0),
        spring(106.2, 1.2, 21.0)
      ],
      crates: [
        crate(30.5, 3.5, "shield"),
        crate(51.5, 6.2, "crystals"),
        crate(91.0, 5.6, "heart"),
        crate(121.0, 6.4, "crystals")
      ],
      spikes: [
        spike(28.0, 0.6, 1),
        spike(94.0, 2.6, 1)
      ],
      crystals: [
        ...crystalLine(4.5, 1.2, 3, 1.3, 0.3),
        ...crystalLine(16.0, 1.4, 4, 1.5, 0.7),
        ...crystalLine(32, 2.0, 4, 1.2, 0.5),
        ...crystalLine(49.5, 4.5, 4, 1.3, 0.4),
        ...crystalLine(76.5, 4.0, 4, 1.4, 0.8),
        ...crystalLine(88.0, 4.0, 3, 1.2, 0.4),
        ...crystalLine(101.5, 2.5, 3, 1.2, 0.4),
        ...crystalLine(112.0, 4.5, 3, 1.5, 0.6)
      ],
      stars: [
        star(42.1, 6.2, 0),
        star(78.0, 6.4, 1),
        star(106.5, 7.6, 2)
      ],
      enemies: [
        enemy("hopper", 32.0, 0.6, 29.8, 36.2),
        enemy("shellbug", 52.5, 3.2, 48.8, 54.5),
        enemy("hopper", 67.0, 2.0, 65.0, 70.2),
        enemy("wingling", 83.2, 5.5, 81.0, 86.2, { ampY: 0.75 }),
        enemy("hopper", 90.0, 2.6, 86.8, 93.0),
        enemy("shellbug", 102.5, 1.2, 100.2, 105.0)
      ]
    },

    // MAP 4: Jembatan Awan
    {
      id: 4,
      slug: "jembatan-awan",
      name: "Jembatan Awan",
      biome: "clouds",
      subtitle: "Platform runtuh, dash udara & rantai awan",
      spawn: { x: 2, y: -1.4 },
      goal: { x: 126, y: 5.0 },
      deathY: -9,
      checkpoints: [{ x: 64, y: 3.0 }],
      platforms: [
        plat(-2, -1.4, 12, 2.0),
        plat(13, -0.5, 4.2, 1.0, "crumble"),
        plat(20, 0.6, 4.2, 1.0, "crumble"),
        plat(27, 1.4, 9.5, 2.0),
        plat(39.5, 2.4, 4.0, 1.0, "crumble"),
        plat(46.5, 3.2, 4.0, 1.0, "crumble"),
        plat(54, 3.0, 14, 2.2),
        plat(71, 3.2, 4.0, 1.0, "crumble"),
        movingPlat(79, 3.5, 4.4, 4.2, 0.8, 3.8, 0),
        plat(88.5, 4.2, 9.5, 2.0),
        plat(101, 4.6, 3.8, 1.0, "crumble"),
        plat(108, 4.6, 3.8, 1.0, "crumble"),
        plat(115, 5.0, 15, 2.4)
      ],
      springs: [
        spring(33.5, 1.4, 20.5),
        spring(95.0, 4.2, 20.5)
      ],
      crates: [
        crate(30.0, 4.4, "shield"),
        crate(60.0, 6.0, "crystals"),
        crate(91.5, 7.2, "heart"),
        crate(118.5, 8.0, "crystals")
      ],
      spikes: [],
      crystals: [
        ...crystalLine(5.5, 1.4, 3, 1.2, 0.3),
        ...crystalLine(14.0, 1.1, 3, 1.2, 0.5),
        ...crystalLine(21.0, 2.2, 3, 1.2, 0.5),
        ...crystalLine(40.5, 4.0, 3, 1.1, 0.5),
        ...crystalLine(47.5, 4.8, 3, 1.1, 0.5),
        ...crystalLine(72.0, 5.0, 3, 1.1, 0.4),
        ...crystalLine(80.5, 5.5, 3, 1.4, 0.6),
        ...crystalLine(102.0, 6.3, 4, 2.1, 0.9)
      ],
      stars: [
        star(22.1, 4.6, 0),
        star(66.5, 7.0, 1),
        star(110.0, 9.0, 2)
      ],
      enemies: [
        enemy("wingling", 37.5, 4.4, 35.0, 40.5, { ampY: 0.7 }),
        enemy("shellbug", 58.0, 3.0, 54.8, 63.0),
        enemy("wingling", 75.5, 5.6, 72.5, 78.5, { ampY: 0.8 }),
        enemy("hopper", 91.5, 4.2, 89.2, 94.0),
        enemy("wingling", 105.5, 6.6, 102.0, 109.0, { ampY: 0.85 })
      ]
    },

    // MAP 5: Hutan Jamur
    {
      id: 5,
      slug: "hutan-jamur",
      name: "Hutan Jamur",
      biome: "mushroom",
      subtitle: "Jamur pegas bercahaya & dua jalur kanopi",
      spawn: { x: 2, y: -1.6 },
      goal: { x: 128, y: 4.5 },
      deathY: -9,
      checkpoints: [{ x: 64, y: 1.0 }],
      platforms: [
        plat(-2, -1.6, 13, 2.4),
        plat(13.5, -0.6, 4.6, 1.1, "bouncy"),
        plat(20.5, 3.2, 6.5, 0.75, "oneway"),
        plat(21, -1.4, 12, 2.2),
        plat(35.5, 0.0, 4.6, 1.1, "bouncy"),
        plat(43, 4.0, 8.5, 0.75, "oneway"),
        plat(43, -0.8, 12, 2.4),
        plat(58, 1.0, 12, 2.2),
        plat(73, 1.0, 4.6, 1.1, "bouncy"),
        plat(80, 4.8, 7.5, 0.75, "oneway"),
        plat(81, 0.4, 11, 2.2),
        plat(95, 1.4, 4.6, 1.1, "bouncy"),
        plat(102, 5.2, 8.0, 0.75, "oneway"),
        plat(103, 1.8, 10, 2.2),
        plat(116, 4.5, 16, 2.6)
      ],
      springs: [
        spring(110.5, 1.8, 20.5)
      ],
      crates: [
        crate(24.0, 6.2, "shield"),
        crate(47.0, 6.9, "crystals"),
        crate(66.5, 4.0, "heart"),
        crate(86.0, 3.4, "crystals"),
        crate(105.5, 8.0, "shield")
      ],
      spikes: [
        spike(27.5, -1.4, 1),
        spike(49.0, -0.8, 2)
      ],
      crystals: [
        ...crystalLine(14.5, 2.8, 3, 1.2, 1.5),
        ...crystalLine(21.5, 4.6, 4, 1.3, 0),
        ...crystalLine(36.5, 3.4, 3, 1.2, 1.4),
        ...crystalLine(44.5, 5.3, 4, 1.4, 0),
        ...crystalLine(60.0, 2.2, 4, 1.2, 0.4),
        ...crystalLine(74.0, 4.6, 3, 1.2, 1.5),
        ...crystalLine(82.0, 6.0, 4, 1.3, 0),
        ...crystalLine(96.0, 5.0, 3, 1.2, 1.3),
        ...crystalLine(118.0, 5.8, 4, 1.3, 0.3)
      ],
      stars: [
        star(23.7, 7.6, 0),
        star(47.2, 8.7, 1),
        star(106.0, 9.7, 2)
      ],
      enemies: [
        enemy("shellbug", 23.0, -1.4, 21.5, 26.8),
        enemy("hopper", 46.0, -0.8, 43.8, 48.2),
        enemy("wingling", 55.5, 6.0, 52.0, 58.8, { ampY: 0.75 }),
        enemy("hopper", 85.0, 0.4, 81.8, 91.0),
        enemy("wingling", 99.5, 6.8, 96.0, 102.5, { ampY: 0.7 }),
        enemy("shellbug", 106.0, 1.8, 103.8, 109.5)
      ]
    },

    // MAP 6: Gurun Piramida
    {
      id: 6,
      slug: "gurun-piramida",
      name: "Gurun Piramida",
      biome: "desert",
      subtitle: "Waspada Bola Duri & lift pasir kuno",
      spawn: { x: 2, y: -1.6 },
      goal: { x: 130, y: 3.5 },
      deathY: -9,
      checkpoints: [{ x: 66, y: 2.0 }],
      platforms: [
        plat(-2, -1.6, 14, 2.4),
        plat(14.5, 0.2, 13, 2.4),
        movingPlat(30.5, 0.5, 4.4, 4.8, 0, 3.8, 0.2),
        plat(41.5, 1.6, 12, 2.6),
        plat(45.5, 4.4, 4.2, 0.7, "oneway"),
        plat(56, 2.0, 14, 2.4),
        plat(73, 0.8, 12, 2.2),
        movingPlat(88, 1.2, 4.4, 0, 3.0, 3.5, 0.6),
        plat(96, 3.8, 11, 2.4),
        plat(109.5, 2.2, 10, 2.2),
        plat(122, 3.5, 13, 2.8)
      ],
      springs: [
        spring(68.2, 2.0, 19.5),
        spring(117.2, 2.2, 21.0)
      ],
      crates: [
        crate(20.5, 3.2, "crystals"),
        crate(47.2, 7.2, "shield"),
        crate(78.5, 3.8, "heart"),
        crate(101.0, 6.8, "crystals"),
        crate(125.0, 6.5, "shield")
      ],
      spikes: [
        spike(24.0, 0.2, 1),
        spike(50.5, 1.6, 1),
        spike(103.5, 3.8, 1)
      ],
      crystals: [
        ...crystalLine(5, 1.2, 4, 1.3, 0.4),
        ...crystalLine(16.5, 1.6, 4, 1.2, 0.5),
        ...crystalLine(32, 2.4, 4, 1.5, 0.7),
        ...crystalLine(45.8, 5.6, 3, 1.3, 0),
        ...crystalLine(58.0, 3.2, 4, 1.3, 0.5),
        ...crystalLine(75.0, 2.2, 4, 1.3, 0.4),
        ...crystalLine(98.0, 5.2, 4, 1.2, 0.4),
        ...crystalLine(112.0, 3.6, 4, 1.2, 0.5)
      ],
      stars: [
        star(47.5, 8.9, 0),
        star(70.5, 7.4, 1),
        star(90.2, 7.6, 2)
      ],
      enemies: [
        enemy("spiker", 19.5, 0.2, 15.2, 23.0),
        enemy("hopper", 46.5, 1.6, 42.2, 49.5),
        enemy("spiker", 61.5, 2.0, 57.0, 64.0),
        enemy("spiker", 78.5, 0.8, 73.8, 84.0),
        enemy("wingling", 93.0, 5.8, 90.0, 96.5, { ampY: 0.75 }),
        enemy("spiker", 100.0, 3.8, 96.8, 102.5),
        enemy("hopper", 113.5, 2.2, 110.5, 116.2)
      ]
    },

    // MAP 7: Puncak Salju
    {
      id: 7,
      slug: "puncak-salju",
      name: "Puncak Salju",
      biome: "snow",
      subtitle: "Es licin, aurora utara & lompatan jauh",
      spawn: { x: 2, y: -1.6 },
      goal: { x: 132, y: 4.5 },
      deathY: -9,
      checkpoints: [{ x: 68, y: 2.5 }],
      platforms: [
        plat(-2, -1.6, 13, 2.4),
        plat(13.5, -0.8, 13, 2.2, "ice"),
        plat(29, 0.2, 11, 2.2, "ice"),
        plat(42.5, 2.8, 9.5, 2.0, "ice"),
        plat(55, 2.5, 4.4, 1.0, "crumble"),
        plat(62, 2.5, 12, 2.4),
        plat(77, 1.8, 12, 2.2, "ice"),
        movingPlat(92, 2.4, 4.6, 4.8, 0, 3.6, 0),
        plat(103.5, 3.2, 11, 2.2, "ice"),
        plat(117.5, 4.5, 18, 2.6)
      ],
      springs: [
        spring(38.0, 0.2, 22.0),
        spring(112.5, 3.2, 21.0)
      ],
      crates: [
        crate(19.5, 2.4, "shield"),
        crate(47.0, 5.8, "crystals"),
        crate(70.5, 5.6, "heart"),
        crate(82.5, 4.8, "crystals"),
        crate(107.0, 6.2, "shield")
      ],
      spikes: [
        spike(24.0, -0.8, 1),
        spike(86.2, 1.8, 1)
      ],
      crystals: [
        ...crystalLine(4.5, 1.2, 3, 1.3, 0.3),
        ...crystalLine(15.5, 0.6, 5, 1.3, 0.3),
        ...crystalLine(31.0, 1.5, 4, 1.2, 0.4),
        ...crystalLine(44.5, 4.0, 4, 1.3, 0.5),
        ...crystalLine(56.0, 4.3, 3, 1.1, 0.5),
        ...crystalLine(79.0, 3.2, 4, 1.3, 0.4),
        ...crystalLine(94.0, 4.3, 4, 1.4, 0.6),
        ...crystalLine(105.5, 4.6, 4, 1.3, 0.4),
        ...crystalLine(120.0, 5.9, 4, 1.3, 0.2)
      ],
      stars: [
        star(40.2, 7.6, 0),
        star(57.2, 7.0, 1),
        star(114.8, 8.6, 2)
      ],
      enemies: [
        enemy("shellbug", 19.5, -0.8, 14.5, 23.0),
        enemy("spiker", 33.5, 0.2, 30.0, 36.8),
        enemy("hopper", 46.5, 2.8, 43.2, 51.0),
        enemy("wingling", 59.5, 6.2, 55.8, 63.0, { ampY: 0.7 }),
        enemy("spiker", 81.5, 1.8, 77.8, 85.2),
        enemy("wingling", 99.5, 5.8, 96.5, 102.5, { ampY: 0.8 }),
        enemy("hopper", 107.5, 3.2, 104.2, 111.2)
      ]
    },

    // MAP 8: Gua Kristal
    {
      id: 8,
      slug: "gua-kristal",
      name: "Gua Kristal",
      biome: "crystal",
      subtitle: "Lift bertingkat, jembatan kristal & ruang rahasia",
      spawn: { x: 2, y: -1.6 },
      goal: { x: 136, y: 5.5 },
      deathY: -9,
      checkpoints: [{ x: 70, y: 3.0 }],
      platforms: [
        plat(-2, -1.6, 12, 2.4),
        plat(13, -0.4, 4.0, 1.0, "crumble"),
        plat(20, 0.8, 10, 2.2),
        movingPlat(33, 1.0, 4.2, 0, 3.8, 3.6, 0),
        plat(40.5, 4.6, 9, 0.75, "oneway"),
        plat(40.5, 0.6, 11, 2.2),
        plat(54.5, 1.8, 4.0, 1.0, "crumble"),
        plat(61.5, 3.0, 14, 2.4),
        movingPlat(78.5, 2.8, 4.4, 4.8, 1.2, 3.8, 0.5),
        plat(89.5, 4.2, 4.0, 1.0, "crumble"),
        plat(96.5, 4.4, 11, 2.2),
        plat(110.5, 4.8, 4.2, 1.1, "bouncy"),
        plat(117.5, 6.2, 6.5, 0.75, "oneway"),
        plat(120, 5.5, 19, 2.8)
      ],
      springs: [
        spring(27.8, 0.8, 20.5)
      ],
      crates: [
        crate(23.5, 3.8, "shield"),
        crate(44.5, 7.6, "crystals"),
        crate(66.5, 6.0, "heart"),
        crate(100.5, 7.4, "shield"),
        crate(125.0, 8.5, "crystals")
      ],
      spikes: [
        spike(45.5, 0.6, 1),
        spike(103.5, 4.4, 1)
      ],
      crystals: [
        ...crystalLine(5, 1.2, 3, 1.2, 0.3),
        ...crystalLine(14.0, 1.3, 3, 1.1, 0.5),
        ...crystalLine(22.0, 2.2, 4, 1.3, 0.4),
        ...crystalLine(42.0, 5.9, 4, 1.4, 0),
        ...crystalLine(55.5, 3.5, 3, 1.1, 0.5),
        ...crystalLine(64.0, 4.3, 4, 1.3, 0.4),
        ...crystalLine(80.5, 5.0, 4, 1.4, 0.7),
        ...crystalLine(90.5, 5.9, 3, 1.2, 0.5),
        ...crystalLine(111.5, 7.4, 3, 1.3, 1.2)
      ],
      stars: [
        star(45.0, 9.2, 0),
        star(82.5, 8.2, 1),
        star(120.7, 9.7, 2)
      ],
      enemies: [
        enemy("hopper", 23.5, 0.8, 20.8, 26.8),
        enemy("spiker", 48.5, 0.6, 46.8, 50.8),
        enemy("wingling", 57.5, 6.2, 54.0, 61.2, { ampY: 0.8 }),
        enemy("shellbug", 66.0, 3.0, 62.2, 69.0),
        enemy("wingling", 93.2, 6.8, 90.0, 96.5, { ampY: 0.85 }),
        enemy("spiker", 100.0, 4.4, 97.2, 102.5),
        enemy("hopper", 126.0, 5.5, 121.5, 131.5)
      ]
    },

    // MAP 9: Benteng Lava
    {
      id: 9,
      slug: "benteng-lava",
      name: "Benteng Lava",
      biome: "volcano",
      subtitle: "Ujian terakhir sebelum istana — magma, duri & lift",
      spawn: { x: 2, y: -1.4 },
      goal: { x: 140, y: 5.0 },
      deathY: -7.5,
      checkpoints: [
        { x: 52, y: 2.2 },
        { x: 100, y: 3.5 }
      ],
      platforms: [
        plat(-2, -1.4, 12, 2.6),
        plat(13, -0.4, 4.0, 1.0, "crumble"),
        movingPlat(20, 0.4, 4.3, 4.5, 0, 3.4, 0),
        plat(31, 1.2, 12, 2.4),
        plat(46, 2.2, 12, 2.4),
        plat(61, 2.4, 4.0, 1.0, "crumble"),
        plat(68, 3.4, 4.0, 1.0, "crumble"),
        movingPlat(75, 2.6, 4.3, 0, 3.2, 3.2, 0.7),
        plat(83, 4.2, 10, 2.4),
        plat(96, 3.5, 11, 2.4),
        movingPlat(110, 3.6, 4.4, 4.6, 0, 3.3, 0.3),
        plat(121.5, 4.0, 4.2, 1.0, "crumble"),
        plat(129, 5.0, 16, 2.8)
      ],
      springs: [
        spring(55.5, 2.2, 20.5),
        spring(104.8, 3.5, 20.5)
      ],
      crates: [
        crate(35.0, 4.2, "shield"),
        crate(50.0, 5.2, "heart"),
        crate(87.0, 7.2, "shield"),
        crate(98.5, 6.5, "crystals"),
        crate(133.0, 8.0, "heart")
      ],
      spikes: [
        spike(38.0, 1.2, 1),
        spike(89.2, 4.2, 1),
        spike(102.0, 3.5, 1)
      ],
      crystals: [
        ...crystalLine(4.5, 1.4, 3, 1.2, 0.3),
        ...crystalLine(14.0, 1.3, 3, 1.1, 0.5),
        ...crystalLine(22.0, 2.4, 4, 1.4, 0.7),
        ...crystalLine(33.0, 2.7, 4, 1.2, 0.4),
        ...crystalLine(62.0, 4.2, 3, 1.1, 0.5),
        ...crystalLine(69.0, 5.2, 3, 1.1, 0.5),
        ...crystalLine(84.5, 5.6, 3, 1.2, 0.4),
        ...crystalLine(112.0, 5.6, 4, 1.4, 0.7),
        ...crystalLine(122.5, 5.8, 3, 1.2, 0.5)
      ],
      stars: [
        star(40.2, 5.4, 0),
        star(77.2, 8.8, 1),
        star(123.6, 8.8, 2)
      ],
      enemies: [
        enemy("spiker", 34.5, 1.2, 31.8, 37.2),
        enemy("wingling", 44.2, 5.0, 41.5, 46.8, { ampY: 0.7 }),
        enemy("hopper", 50.5, 2.2, 47.0, 54.0),
        enemy("wingling", 65.5, 6.2, 62.0, 69.0, { ampY: 0.8 }),
        enemy("spiker", 86.2, 4.2, 83.6, 88.2),
        enemy("hopper", 99.0, 3.5, 96.8, 101.2),
        enemy("wingling", 118.5, 6.6, 115.0, 122.0, { ampY: 0.85 }),
        enemy("spiker", 132.5, 5.0, 129.8, 136.5)
      ]
    },

    // MAP 10: Istana Langit (Boss Finale!)
    {
      id: 10,
      slug: "istana-langit",
      name: "Istana Langit",
      biome: "skypalace",
      subtitle: "Jembatan kerajaan & Bos Raja Golem Langit",
      spawn: { x: 2, y: -1.4 },
      goal: { x: 105, y: 1.0, lockedByBoss: true },
      deathY: -9,
      checkpoints: [{ x: 64, y: 1.0 }],
      bossArena: { minX: 68, maxX: 98, floorY: 1.0 },
      platforms: [
        plat(-2, -1.4, 14, 2.6),
        movingPlat(15, -0.2, 4.4, 4.0, 0, 3.4, 0),
        plat(25.5, 0.8, 10, 2.2),
        plat(38.5, 2.0, 4.2, 1.0, "crumble"),
        plat(45.5, 2.6, 4.2, 1.0, "crumble"),
        plat(53, 1.0, 14, 2.4),
        // Arena Bos Luas + 2 Balkon Samping untuk menghindari serangan / ambil napas
        plat(67, 1.0, 42, 3.2),
        plat(71, 4.4, 5.2, 0.75, "oneway"),
        plat(90, 4.4, 5.2, 0.75, "oneway"),
        plat(80.5, 6.2, 5.0, 0.75, "oneway")
      ],
      springs: [
        spring(69.2, 1.0, 20.0),
        spring(96.8, 1.0, 20.0)
      ],
      crates: [
        crate(30.0, 3.8, "shield"),
        crate(59.0, 4.0, "heart"),
        crate(73.6, 7.2, "shield"),
        crate(92.6, 7.2, "heart")
      ],
      spikes: [],
      crystals: [
        ...crystalLine(4.5, 1.4, 4, 1.3, 0.3),
        ...crystalLine(17.0, 1.8, 3, 1.5, 0.6),
        ...crystalLine(27.5, 2.2, 4, 1.3, 0.4),
        ...crystalLine(39.5, 3.8, 3, 1.2, 0.5),
        ...crystalLine(46.5, 4.4, 3, 1.2, 0.5),
        ...crystalLine(55.5, 2.4, 4, 1.2, 0.3),
        ...crystalLine(71.5, 5.7, 3, 1.5, 0),
        ...crystalLine(90.5, 5.7, 3, 1.5, 0)
      ],
      stars: [
        star(42.5, 6.6, 0),
        star(83.0, 8.2, 1),
        star(92.6, 9.0, 2)
      ],
      enemies: [
        enemy("hopper", 30.5, 0.8, 26.5, 34.5),
        enemy("wingling", 50.8, 5.4, 47.0, 54.5, { ampY: 0.75 }),
        enemy("boss", 86.0, 1.0, 70.0, 96.0, {
          name: "Raja Golem Langit",
          maxHp: 5
        })
      ]
    }
  ];

  // =========================================================================
  // HELPER PROGRESS & KOSTUM
  // =========================================================================
  function createEmptyProgress() {
    return {
      completed: {},   // { "1": true, ... }
      bestStars: {},   // { "1": 3, ... }
      bestScore: {},   // { "1": 2400, ... }
      selectedSkin: "penjelajah",
      totalScore: 0
    };
  }

  function loadProgress(storage) {
    try {
      const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
      if (!store) return createEmptyProgress();
      const raw = store.getItem(STORAGE_KEY);
      if (!raw) return createEmptyProgress();
      const parsed = JSON.parse(raw);
      return {
        completed: parsed && typeof parsed.completed === "object" ? parsed.completed : {},
        bestStars: parsed && typeof parsed.bestStars === "object" ? parsed.bestStars : {},
        bestScore: parsed && typeof parsed.bestScore === "object" ? parsed.bestScore : {},
        selectedSkin: parsed && typeof parsed.selectedSkin === "string" ? parsed.selectedSkin : "penjelajah",
        totalScore: parsed && Number.isFinite(parsed.totalScore) ? parsed.totalScore : 0
      };
    } catch (e) {
      return createEmptyProgress();
    }
  }

  function saveProgress(progress, storage) {
    try {
      const store = storage || (typeof localStorage !== "undefined" ? localStorage : null);
      if (!store) return false;
      store.setItem(STORAGE_KEY, JSON.stringify(progress));
      return true;
    } catch (e) {
      return false;
    }
  }

  function countProgressTotals(progress) {
    let stars = 0;
    let maps = 0;
    for (let i = 1; i <= LEVELS.length; i++) {
      const k = String(i);
      if (progress.completed && progress.completed[k]) maps++;
      const s = Number(progress.bestStars && progress.bestStars[k]) || 0;
      stars += Math.max(0, Math.min(3, s));
    }
    return { stars: stars, maps: maps, totalMaps: LEVELS.length, maxStars: LEVELS.length * 3 };
  }

  function getUnlockedSkins(progress) {
    const totals = countProgressTotals(progress || createEmptyProgress());
    const bossCleared = !!(progress && progress.completed && progress.completed["10"]);
    return SKINS.filter(function (skin) {
      if (skin.reqType === "default") return true;
      if (skin.reqType === "stars_or_maps") {
        return totals.stars >= skin.reqStars || totals.maps >= skin.reqMaps;
      }
      if (skin.reqType === "stars_or_boss") {
        return totals.stars >= skin.reqStars || bossCleared;
      }
      return false;
    }).map(function (s) {
      return s.id;
    });
  }

  function getLevelById(id) {
    const num = Number(id) || 1;
    for (let i = 0; i < LEVELS.length; i++) {
      if (LEVELS[i].id === num) return LEVELS[i];
    }
    return LEVELS[0];
  }

  // Framing kamera responsif untuk desktop, ultrawide, dan HP potret
  function computeCameraFraming(aspect) {
    const a = Math.max(0.4, Math.min(3.2, Number(aspect) || 16 / 9));
    if (a < 0.72) {
      // Layar HP potret: tarik mundur & lebarkan FOV agar pandangan horizontal cukup luas
      const t = (0.72 - a) / 0.32;
      return {
        fov: Math.min(64, 52 + t * 12),
        distZ: Math.min(24.5, 19.5 + t * 5.0),
        camOffsetY: 4.5 + t * 0.8,
        lookAheadX: 1.8,
        lookOffsetY: 1.5
      };
    }
    if (a < 1.2) {
      const t = (1.2 - a) / 0.48;
      return {
        fov: 46 + t * 6,
        distZ: 15.8 + t * 3.7,
        camOffsetY: 4.0 + t * 0.5,
        lookAheadX: 2.5 - t * 0.7,
        lookOffsetY: 1.35 + t * 0.15
      };
    }
    // Desktop / Landscape
    return {
      fov: 44,
      distZ: a > 2.0 ? 15.2 : 16.0,
      camOffsetY: 3.9,
      lookAheadX: 3.0,
      lookOffsetY: 1.3
    };
  }

  // =========================================================================
  // INISIALISASI STATE SIMULASI
  // =========================================================================
  function createInitialState(levelId, options) {
    const opts = options || {};
    const level = getLevelById(levelId);
    const platforms = level.platforms.map(function (p, idx) {
      return {
        id: idx,
        baseX: p.x,
        baseY: p.y,
        x: p.x,
        y: p.y,
        prevX: p.x,
        prevY: p.y,
        w: p.w,
        h: p.h,
        d: p.d,
        kind: p.kind,
        moveX: p.moveX || 0,
        moveY: p.moveY || 0,
        period: p.period || 4,
        phase: p.phase || 0,
        // Crumble state
        crumbleState: "idle", // idle | shaking | gone
        crumbleTimer: 0,
        bounceAnim: 0
      };
    });

    const springs = (level.springs || []).map(function (s, idx) {
      return { id: idx, x: s.x, y: s.y, power: s.power, anim: 0 };
    });

    const crates = (level.crates || []).map(function (c, idx) {
      return { id: idx, x: c.x, y: c.y, w: 1.15, h: 1.15, loot: c.loot, broken: false, hitAnim: 0 };
    });

    const spikes = (level.spikes || []).map(function (s, idx) {
      return { id: idx, x: s.x, y: s.y, w: s.w, h: 0.72 };
    });

    const crystals = (level.crystals || []).map(function (c, idx) {
      return { id: idx, x: c.x, y: c.y, collected: false, temp: false, vx: 0, vy: 0, life: 0 };
    });

    const stars = (level.stars || []).map(function (st, idx) {
      return { id: st.id !== undefined ? st.id : idx, x: st.x, y: st.y, collected: false };
    });

    const checkpoints = (level.checkpoints || []).map(function (cp, idx) {
      return { id: idx, x: cp.x, y: cp.y, activated: false };
    });

    const enemies = (level.enemies || []).map(function (e, idx) {
      const isBoss = e.type === "boss";
      const base = {
        id: idx,
        type: e.type,
        name: e.name || "",
        x: e.x,
        y: e.y,
        baseY: e.y,
        vx: isBoss ? -2.2 : e.type === "spiker" ? -2.8 : e.type === "shellbug" ? -2.0 : e.type === "hopper" ? -1.4 : -2.2,
        vy: 0,
        w: isBoss ? 2.5 : e.type === "spiker" ? 1.05 : 0.96,
        h: isBoss ? 2.5 : e.type === "hopper" ? 1.12 : 0.88,
        minX: e.minX,
        maxX: e.maxX,
        ampY: e.ampY || 0.75,
        phase: idx * 1.13,
        alive: true,
        facing: -1,
        hopTimer: 0.9 + (idx % 3) * 0.35,
        // Boss fields
        hp: isBoss ? e.maxHp || 5 : 1,
        maxHp: isBoss ? e.maxHp || 5 : 1,
        bossState: "patrol", // patrol | telegraph | charge | jump | stunned | defeated
        bossTimer: 2.0,
        invuln: 0,
        flash: 0
      };
      return base;
    });

    const hasBoss = enemies.some(function (e) {
      return e.type === "boss";
    });

    return {
      mode: opts.startMode || "playing", // start | playing | paused | gameover | victory
      levelId: level.id,
      level: level,
      biome: level.biome,
      time: 0,
      score: 0,
      crystalCount: 0,
      totalCrystals: crystals.length,
      starsCollected: 0,
      stompCombo: 0,
      checkpoint: { x: level.spawn.x, y: level.spawn.y },
      goal: {
        x: level.goal.x,
        y: level.goal.y,
        unlocked: !level.goal.lockedByBoss
      },
      bossDefeated: !hasBoss,
      hasBoss: hasBoss,
      player: {
        x: level.spawn.x,
        y: level.spawn.y,
        vx: 0,
        vy: 0,
        w: PHYSICS.playerW,
        h: PHYSICS.playerH,
        facing: 1,
        grounded: false,
        onIce: false,
        groundPlatId: -1,
        hp: PHYSICS.maxHp,
        maxHp: PHYSICS.maxHp,
        shield: false,
        invuln: 0,
        coyote: 0,
        jumpBuffer: 0,
        jumpsLeft: 2,
        dashReady: true,
        dashTimer: 0,
        dashCooldown: 0,
        dashDir: 1,
        squashX: 1,
        squashY: 1,
        spinAngle: 0,
        prevJumpHeld: false,
        prevDashHeld: false,
        dead: false,
        animPhase: 0,
        lastGroundY: level.spawn.y
      },
      platforms: platforms,
      springs: springs,
      crates: crates,
      spikes: spikes,
      crystals: crystals,
      stars: stars,
      checkpoints: checkpoints,
      enemies: enemies,
      events: [],
      shake: 0,
      nextCrystalId: crystals.length + 1,
      nextEnemyId: enemies.length + 1
    };
  }

  function emit(state, type, data) {
    state.events.push(Object.assign({ type: type }, data || {}));
  }

  function aabbOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return (
      ax - aw * 0.5 < bx + bw &&
      ax + aw * 0.5 > bx &&
      ay < by + bh &&
      ay + ah > by
    );
  }

  function aabbCenterOverlap(ax, ay, aw, ah, cx, cy, bw, bh) {
    return (
      ax - aw * 0.5 < cx + bw * 0.5 &&
      ax + aw * 0.5 > cx - bw * 0.5 &&
      ay < cy + bh &&
      ay + ah > cy
    );
  }

  function updateMovingAndCrumblePlatforms(state, dt) {
    for (let i = 0; i < state.platforms.length; i++) {
      const p = state.platforms[i];
      p.prevX = p.x;
      p.prevY = p.y;
      if (p.bounceAnim > 0) p.bounceAnim = Math.max(0, p.bounceAnim - dt * 5);

      if (p.kind === "moving") {
        const w = (Math.PI * 2) / p.period;
        const s = Math.sin(state.time * w + p.phase);
        p.x = p.baseX + s * p.moveX;
        p.y = p.baseY + s * p.moveY;
      } else if (p.kind === "crumble") {
        if (p.crumbleState === "shaking") {
          p.crumbleTimer -= dt;
          if (p.crumbleTimer <= 0) {
            p.crumbleState = "gone";
            p.crumbleTimer = PHYSICS.crumbleRespawn;
            emit(state, "crumble_fall", { x: p.x + p.w * 0.5, y: p.y + p.h * 0.5 });
          }
        } else if (p.crumbleState === "gone") {
          p.crumbleTimer -= dt;
          if (p.crumbleTimer <= 0) {
            p.crumbleState = "idle";
            p.crumbleTimer = 0;
          }
        }
      }
    }
  }

  function damagePlayer(state, sourceX) {
    const pl = state.player;
    if (pl.invuln > 0 || state.mode !== "playing") return false;

    if (pl.shield) {
      pl.shield = false;
      pl.invuln = PHYSICS.invulnTime * 0.9;
      pl.vy = PHYSICS.knockbackY * 0.85;
      pl.vx = (pl.x >= sourceX ? 1 : -1) * PHYSICS.knockbackX;
      state.shake = Math.max(state.shake, 0.35);
      emit(state, "shield_break", { x: pl.x, y: pl.y + pl.h * 0.5 });
      return true;
    }

    pl.hp = Math.max(0, pl.hp - 1);
    pl.invuln = PHYSICS.invulnTime;
    state.stompCombo = 0;
    state.shake = Math.max(state.shake, 0.55);

    if (pl.hp <= 0) {
      pl.dead = true;
      state.mode = "gameover";
      emit(state, "gameover", { x: pl.x, y: pl.y });
    } else {
      pl.vy = PHYSICS.knockbackY;
      pl.vx = (pl.x >= sourceX ? 1 : -1) * PHYSICS.knockbackX;
      pl.grounded = false;
      emit(state, "hurt", { x: pl.x, y: pl.y + pl.h * 0.5, hp: pl.hp });
    }
    return true;
  }

  function respawnAtCheckpoint(state) {
    const pl = state.player;
    if (pl.shield) {
      pl.shield = false;
    } else {
      pl.hp = Math.max(0, pl.hp - 1);
    }
    state.stompCombo = 0;

    if (pl.hp <= 0) {
      pl.dead = true;
      state.mode = "gameover";
      emit(state, "gameover", { x: pl.x, y: pl.y });
      return;
    }

    // Pulihkan semua platform runtuh agar tidak terjadi jebakan soft-lock
    for (let i = 0; i < state.platforms.length; i++) {
      if (state.platforms[i].kind === "crumble") {
        state.platforms[i].crumbleState = "idle";
        state.platforms[i].crumbleTimer = 0;
      }
    }

    pl.x = state.checkpoint.x;
    pl.y = state.checkpoint.y + 0.6;
    pl.vx = 0;
    pl.vy = 0;
    pl.dashTimer = 0;
    pl.dashReady = true;
    pl.jumpsLeft = 2;
    pl.grounded = false;
    pl.invuln = PHYSICS.invulnTime;
    state.shake = Math.max(state.shake, 0.45);
    emit(state, "respawn", { x: pl.x, y: pl.y, hp: pl.hp });
  }

  function spawnCrateLoot(state, crateObj) {
    if (crateObj.broken) return;
    crateObj.broken = true;
    crateObj.hitAnim = 1;
    state.score += 100;
    state.shake = Math.max(state.shake, 0.22);
    emit(state, "crate_break", { x: crateObj.x, y: crateObj.y + crateObj.h * 0.5, loot: crateObj.loot });

    if (crateObj.loot === "shield") {
      state.player.shield = true;
      state.score += 150;
      emit(state, "shield_gain", { x: crateObj.x, y: crateObj.y + crateObj.h });
      return;
    }
    if (crateObj.loot === "heart") {
      if (state.player.hp < state.player.maxHp) {
        state.player.hp++;
      } else {
        state.player.shield = true;
      }
      state.score += 150;
      emit(state, "heart_gain", { x: crateObj.x, y: crateObj.y + crateObj.h });
      return;
    }
    // Semburkan 3 kristal emas kecil
    for (let i = -1; i <= 1; i++) {
      state.crystals.push({
        id: state.nextCrystalId++,
        x: crateObj.x + i * 0.25,
        y: crateObj.y + crateObj.h + 0.35,
        vx: i * 2.4,
        vy: 7.5 + (i === 0 ? 1.5 : 0),
        collected: false,
        temp: true,
        life: 6.0
      });
    }
  }

  function stepPlayer(state, input, dt) {
    const pl = state.player;
    const left = !!(input && input.left);
    const right = !!(input && input.right);
    const jumpHeld = !!(input && input.jump);
    const dashHeld = !!(input && input.dash);
    const moveDir = (right ? 1 : 0) - (left ? 1 : 0);

    const jumpPressed = jumpHeld && !pl.prevJumpHeld;
    const jumpReleased = !jumpHeld && pl.prevJumpHeld;
    const dashPressed = dashHeld && !pl.prevDashHeld;

    pl.prevJumpHeld = jumpHeld;
    pl.prevDashHeld = dashHeld;

    if (pl.invuln > 0) pl.invuln = Math.max(0, pl.invuln - dt);
    if (pl.dashCooldown > 0) pl.dashCooldown = Math.max(0, pl.dashCooldown - dt);
    if (jumpPressed) pl.jumpBuffer = PHYSICS.jumpBuffer;
    else if (pl.jumpBuffer > 0) pl.jumpBuffer = Math.max(0, pl.jumpBuffer - dt);

    // Ikuti pergerakan platform moving saat berdiri di atasnya
    if (pl.grounded && pl.groundPlatId >= 0) {
      const gp = state.platforms[pl.groundPlatId];
      if (gp && gp.kind === "moving") {
        pl.x += gp.x - gp.prevX;
        pl.y += gp.y - gp.prevY;
      }
      if (gp && gp.kind === "crumble" && gp.crumbleState === "idle") {
        gp.crumbleState = "shaking";
        gp.crumbleTimer = PHYSICS.crumbleTime;
        emit(state, "crumble_start", { x: gp.x + gp.w * 0.5, y: gp.y + gp.h * 0.5 });
      }
    }

    if (pl.grounded) {
      pl.coyote = PHYSICS.coyoteTime;
      pl.jumpsLeft = 2;
      pl.dashReady = true;
      state.stompCombo = 0;
    } else if (pl.coyote > 0) {
      pl.coyote = Math.max(0, pl.coyote - dt);
    }

    // Air Dash / Sprint Burst
    if (dashPressed && pl.dashReady && pl.dashCooldown <= 0 && pl.dashTimer <= 0) {
      pl.dashDir = moveDir !== 0 ? moveDir : pl.facing;
      pl.facing = pl.dashDir;
      pl.dashTimer = PHYSICS.dashDuration;
      pl.dashCooldown = PHYSICS.dashCooldown;
      pl.dashReady = false;
      pl.vx = pl.dashDir * PHYSICS.dashSpeed;
      pl.vy = Math.max(0, pl.vy * 0.2);
      pl.squashX = 1.32;
      pl.squashY = 0.78;
      emit(state, "dash", { x: pl.x, y: pl.y + pl.h * 0.5, dir: pl.dashDir });
    }

    // Lompat (Ground/Coyote & Double Jump)
    if (pl.jumpBuffer > 0) {
      if (pl.coyote > 0) {
        pl.vy = PHYSICS.jumpVel;
        pl.grounded = false;
        pl.groundPlatId = -1;
        pl.coyote = 0;
        pl.jumpBuffer = 0;
        pl.jumpsLeft = 1;
        pl.dashTimer = 0;
        pl.squashX = 0.76;
        pl.squashY = 1.3;
        emit(state, "jump", { x: pl.x, y: pl.y });
      } else if (pl.jumpsLeft > 0) {
        pl.vy = PHYSICS.doubleJumpVel;
        pl.jumpBuffer = 0;
        pl.jumpsLeft = 0;
        pl.dashTimer = 0;
        pl.spinAngle = Math.PI * 2;
        pl.squashX = 0.8;
        pl.squashY = 1.24;
        emit(state, "double_jump", { x: pl.x, y: pl.y });
      }
    }

    // Potong tinggi lompatan jika tombol dilepas lebih cepat
    if (jumpReleased && pl.vy > 4.5 && pl.dashTimer <= 0) {
      pl.vy *= PHYSICS.jumpCutMult;
    }

    // Gerakan Horizontal
    if (pl.dashTimer > 0) {
      pl.dashTimer = Math.max(0, pl.dashTimer - dt);
      pl.vx = pl.dashDir * PHYSICS.dashSpeed;
      pl.vy = 0;
    } else {
      const targetMax = pl.onIce && pl.grounded ? PHYSICS.iceMaxSpeed : PHYSICS.runSpeed;
      const accel = pl.grounded
        ? pl.onIce
          ? PHYSICS.iceAccel
          : PHYSICS.groundAccel
        : PHYSICS.airAccel;
      const decel = pl.grounded
        ? pl.onIce
          ? PHYSICS.iceDecel
          : PHYSICS.groundDecel
        : PHYSICS.airDecel;

      if (moveDir !== 0) {
        pl.facing = moveDir;
        const targetV = moveDir * targetMax;
        if (pl.vx < targetV) pl.vx = Math.min(targetV, pl.vx + accel * dt);
        else if (pl.vx > targetV) pl.vx = Math.max(targetV, pl.vx - accel * dt);
      } else {
        if (Math.abs(pl.vx) <= decel * dt) pl.vx = 0;
        else pl.vx -= Math.sign(pl.vx) * decel * dt;
      }

      // Gravitasi lebih tegas saat jatuh agar kontrol terasa responsif
      const grav = pl.vy < 0 ? PHYSICS.gravity * PHYSICS.fallGravityMult : PHYSICS.gravity;
      pl.vy = Math.max(-PHYSICS.maxFallSpeed, pl.vy - grav * dt);
    }

    // -----------------------------------------------------------------
    // Tabrakan Horizontal (platform solid & peti relik)
    // -----------------------------------------------------------------
    pl.x += pl.vx * dt;
    // Batas kiri map
    if (pl.x < -1.2) {
      pl.x = -1.2;
      pl.vx = Math.max(0, pl.vx);
    }
    // Saat boss belum kalah di Map 10, jaga pemain di arena
    if (state.hasBoss && !state.bossDefeated && state.level.bossArena) {
      const arena = state.level.bossArena;
      if (pl.x >= arena.minX) {
        if (pl.x > arena.maxX) {
          pl.x = arena.maxX;
          pl.vx = Math.min(0, pl.vx);
        }
      }
    }

    for (let i = 0; i < state.platforms.length; i++) {
      const p = state.platforms[i];
      if (p.kind === "oneway" || (p.kind === "crumble" && p.crumbleState === "gone")) continue;
      if (aabbOverlap(pl.x, pl.y + 0.08, pl.w, pl.h - 0.14, p.x, p.y, p.w, p.h)) {
        if (pl.vx > 0) {
          pl.x = p.x - pl.w * 0.5;
          pl.vx = 0;
        } else if (pl.vx < 0) {
          pl.x = p.x + p.w + pl.w * 0.5;
          pl.vx = 0;
        }
      }
    }

    // Dash menembus / menghancurkan Peti Relik dari samping!
    for (let i = 0; i < state.crates.length; i++) {
      const c = state.crates[i];
      if (c.broken) continue;
      if (aabbCenterOverlap(pl.x, pl.y + 0.05, pl.w, pl.h - 0.1, c.x, c.y, c.w, c.h)) {
        if (pl.dashTimer > 0) {
          spawnCrateLoot(state, c);
        } else if (pl.vx > 0) {
          pl.x = c.x - c.w * 0.5 - pl.w * 0.5;
          pl.vx = 0;
        } else if (pl.vx < 0) {
          pl.x = c.x + c.w * 0.5 + pl.w * 0.5;
          pl.vx = 0;
        }
      }
    }

    // -----------------------------------------------------------------
    // Tabrakan Vertikal
    // -----------------------------------------------------------------
    const prevY = pl.y;
    const wasGrounded = pl.grounded;
    pl.y += pl.vy * dt;
    pl.grounded = false;
    pl.onIce = false;
    pl.groundPlatId = -1;

    for (let i = 0; i < state.platforms.length; i++) {
      const p = state.platforms[i];
      if (p.kind === "crumble" && p.crumbleState === "gone") continue;
      const horiz = pl.x + pl.w * 0.48 > p.x && pl.x - pl.w * 0.48 < p.x + p.w;
      if (!horiz) continue;

      const topY = p.y + p.h;
      // Mendarat di atas platform
      if (pl.vy <= 0 && prevY >= topY - 0.28 && pl.y <= topY) {
        if (p.kind === "bouncy") {
          pl.y = topY;
          pl.vy = jumpHeld ? PHYSICS.bouncyVel * 1.08 : PHYSICS.bouncyVel;
          pl.grounded = false;
          pl.jumpsLeft = 1;
          pl.dashReady = true;
          p.bounceAnim = 1;
          pl.squashX = 0.7;
          pl.squashY = 1.38;
          emit(state, "bounce", { x: pl.x, y: topY });
        } else {
          pl.y = topY;
          if (!wasGrounded && pl.vy < -7) {
            pl.squashX = 1.26;
            pl.squashY = 0.76;
            emit(state, "land", { x: pl.x, y: topY });
          }
          pl.vy = 0;
          pl.grounded = true;
          pl.groundPlatId = i;
          pl.onIce = p.kind === "ice";
          pl.lastGroundY = topY;
        }
      } else if (p.kind !== "oneway" && pl.vy > 0 && prevY + pl.h <= p.y + 0.22 && pl.y + pl.h >= p.y) {
        pl.y = p.y - pl.h;
        pl.vy = -1.2;
      }
    }

    // Peti relik dari bawah (head-bonk) atau dari atas (pijak)
    for (let i = 0; i < state.crates.length; i++) {
      const c = state.crates[i];
      if (c.broken) {
        if (c.hitAnim > 0) c.hitAnim = Math.max(0, c.hitAnim - dt * 4);
        continue;
      }
      const horiz = pl.x + pl.w * 0.48 > c.x - c.w * 0.5 && pl.x - pl.w * 0.48 < c.x + c.w * 0.5;
      if (!horiz) continue;
      if (pl.vy > 0 && prevY + pl.h <= c.y + 0.35 && pl.y + pl.h >= c.y) {
        pl.y = c.y - pl.h;
        pl.vy = -2.0;
        spawnCrateLoot(state, c);
      } else if (pl.vy <= 0 && prevY >= c.y + c.h - 0.25 && pl.y <= c.y + c.h) {
        pl.y = c.y + c.h;
        pl.vy = 0;
        pl.grounded = true;
        pl.lastGroundY = pl.y;
      }
    }

    // Pegas Angin
    for (let i = 0; i < state.springs.length; i++) {
      const s = state.springs[i];
      if (s.anim > 0) s.anim = Math.max(0, s.anim - dt * 4.5);
      if (pl.vy <= 2 && aabbCenterOverlap(pl.x, pl.y, pl.w, 0.55, s.x, s.y, 1.35, 0.65)) {
        pl.vy = s.power;
        pl.grounded = false;
        pl.jumpsLeft = 1;
        pl.dashReady = true;
        s.anim = 1;
        pl.squashX = 0.68;
        pl.squashY = 1.42;
        emit(state, "spring", { x: s.x, y: s.y });
      }
    }

    // Animasi elastis & putar double-jump
    pl.squashX += (1 - pl.squashX) * Math.min(1, dt * 14);
    pl.squashY += (1 - pl.squashY) * Math.min(1, dt * 14);
    if (pl.spinAngle > 0) pl.spinAngle = Math.max(0, pl.spinAngle - dt * 16);
    if (pl.grounded && Math.abs(pl.vx) > 0.3) {
      pl.animPhase += dt * (Math.abs(pl.vx) * 1.45);
    } else if (!pl.grounded) {
      pl.animPhase += dt * 3;
    }

    // Jatuh ke jurang / lava
    if (pl.y < state.level.deathY) {
      respawnAtCheckpoint(state);
    }
  }

  function stepCollectiblesAndGoals(state, dt) {
    const pl = state.player;
    const pCx = pl.x;
    const pCy = pl.y + pl.h * 0.5;

    // Kristal emas
    for (let i = 0; i < state.crystals.length; i++) {
      const c = state.crystals[i];
      if (c.collected) continue;
      if (c.temp) {
        c.life -= dt;
        c.vy -= 22 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        if (c.vy < 0) {
          for (let k = 0; k < state.platforms.length; k++) {
            const p = state.platforms[k];
            if (p.kind === "crumble" && p.crumbleState === "gone") continue;
            if (c.x > p.x && c.x < p.x + p.w && c.y <= p.y + p.h + 0.35 && c.y >= p.y + p.h - 0.5) {
              c.y = p.y + p.h + 0.45;
              c.vy = Math.abs(c.vy) * 0.35;
              c.vx *= 0.6;
              if (Math.abs(c.vy) < 1.2) c.vy = 0;
            }
          }
        }
        if (c.life <= 0) {
          c.collected = true;
          continue;
        }
      }
      const dx = pCx - c.x;
      const dy = pCy - c.y;
      if (dx * dx + dy * dy < 0.92 * 0.92) {
        c.collected = true;
        state.crystalCount++;
        state.score += 50;
        emit(state, "crystal", { x: c.x, y: c.y, count: state.crystalCount });
      }
    }

    // 3 Bintang Rahasia
    for (let i = 0; i < state.stars.length; i++) {
      const st = state.stars[i];
      if (st.collected) continue;
      const dx = pCx - st.x;
      const dy = pCy - st.y;
      if (dx * dx + dy * dy < 1.15 * 1.15) {
        st.collected = true;
        state.starsCollected++;
        state.score += 500;
        emit(state, "star", { x: st.x, y: st.y, count: state.starsCollected });
      }
    }

    // Checkpoints (Lentera Suar)
    for (let i = 0; i < state.checkpoints.length; i++) {
      const cp = state.checkpoints[i];
      if (!cp.activated && Math.abs(pl.x - cp.x) < 1.3 && Math.abs(pl.y - cp.y) < 3.5) {
        cp.activated = true;
        state.checkpoint = { x: cp.x, y: cp.y };
        state.score += 100;
        emit(state, "checkpoint", { x: cp.x, y: cp.y });
      }
    }

    // Duri statis
    for (let i = 0; i < state.spikes.length; i++) {
      const sp = state.spikes[i];
      if (aabbOverlap(pl.x, pl.y, pl.w * 0.8, pl.h * 0.85, sp.x + 0.1, sp.y, sp.w - 0.2, sp.h - 0.12)) {
        damagePlayer(state, sp.x + sp.w * 0.5);
      }
    }

    // Gerbang Cahaya (Goal Portal)
    if (state.goal.unlocked && state.mode === "playing") {
      const gx = state.goal.x;
      const gy = state.goal.y;
      if (Math.abs(pl.x - gx) < 1.35 && pl.y + pl.h > gy && pl.y < gy + 3.6) {
        state.score += 1000 + pl.hp * 200;
        state.mode = "victory";
        emit(state, "victory", { x: gx, y: gy, score: state.score, stars: state.starsCollected });
      }
    }
  }

  function stepBoss(state, b, dt, jumpHeld) {
    const pl = state.player;
    const arena = state.level.bossArena || { minX: b.minX, maxX: b.maxX, floorY: b.baseY };

    if (b.invuln > 0) b.invuln = Math.max(0, b.invuln - dt);
    if (b.flash > 0) b.flash = Math.max(0, b.flash - dt);

    b.bossTimer -= dt;
    if (b.bossState === "patrol") {
      b.x += b.vx * dt;
      if (b.x <= arena.minX + 2.0) {
        b.x = arena.minX + 2.0;
        b.vx = Math.abs(b.vx);
      } else if (b.x >= arena.maxX - 2.0) {
        b.x = arena.maxX - 2.0;
        b.vx = -Math.abs(b.vx);
      }
      b.facing = b.vx >= 0 ? 1 : -1;
      if (b.bossTimer <= 0 && Math.abs(pl.x - b.x) < 28) {
        b.bossState = "telegraph";
        b.bossTimer = 0.7;
        b.facing = pl.x >= b.x ? 1 : -1;
        b.vx = 0;
        emit(state, "boss_telegraph", { x: b.x, y: b.y });
      }
    } else if (b.bossState === "telegraph") {
      if (b.bossTimer <= 0) {
        b.bossState = "charge";
        b.bossTimer = 1.25;
        const speedBoost = 5.4 + (b.maxHp - b.hp) * 0.75;
        b.vx = b.facing * speedBoost;
        b.vy = b.hp <= 3 ? 11.2 : 0;
        emit(state, "boss_charge", { x: b.x, y: b.y });
      }
    } else if (b.bossState === "charge") {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y > arena.floorY) {
        b.vy -= 26 * dt;
      } else if (b.y < arena.floorY) {
        b.y = arena.floorY;
        b.vy = 0;
        state.shake = Math.max(state.shake, 0.35);
        emit(state, "boss_slam", { x: b.x, y: b.y });
      }
      if (b.x <= arena.minX + 1.8) {
        b.x = arena.minX + 1.8;
        b.vx = 0;
        b.bossTimer = 0;
      } else if (b.x >= arena.maxX - 1.8) {
        b.x = arena.maxX - 1.8;
        b.vx = 0;
        b.bossTimer = 0;
      }
      if (b.bossTimer <= 0 && b.y <= arena.floorY + 0.05) {
        b.y = arena.floorY;
        b.bossState = "patrol";
        b.bossTimer = Math.max(1.2, 2.3 - (b.maxHp - b.hp) * 0.22);
        b.vx = (pl.x >= b.x ? 1 : -1) * (2.5 + (b.maxHp - b.hp) * 0.35);
        // Sesekali panggil 1 Drone Sayap saat HP bos rendah
        const activeMinions = state.enemies.filter(function (m) {
          return m.alive && m.type === "wingling" && m.x > arena.minX - 2;
        }).length;
        if (b.hp <= 3 && activeMinions < 1) {
          state.enemies.push({
            id: state.nextEnemyId++,
            type: "wingling",
            name: "",
            x: b.x,
            y: arena.floorY + 4.4,
            baseY: arena.floorY + 4.4,
            vx: -2.2,
            vy: 0,
            w: 0.96,
            h: 0.88,
            minX: arena.minX + 2,
            maxX: arena.maxX - 2,
            ampY: 0.7,
            phase: state.time,
            alive: true,
            facing: -1,
            hopTimer: 1,
            hp: 1,
            maxHp: 1,
            bossState: "patrol",
            bossTimer: 0,
            invuln: 0,
            flash: 0
          });
        }
      }
    }

    // Interaksi pemain vs Bos
    if (aabbCenterOverlap(pl.x, pl.y, pl.w, pl.h, b.x, b.y, b.w, b.h)) {
      const stomping =
        pl.vy <= 0.5 &&
        pl.y >= b.y + b.h * 0.52 &&
        b.invuln <= 0;
      if (stomping) {
        b.hp--;
        b.invuln = 0.85;
        b.flash = 0.5;
        pl.y = b.y + b.h;
        pl.vy = jumpHeld ? PHYSICS.stompHoldVel : PHYSICS.stompBounceVel;
        pl.jumpsLeft = 1;
        pl.dashReady = true;
        pl.squashX = 0.72;
        pl.squashY = 1.32;
        state.score += 350;
        state.shake = Math.max(state.shake, 0.55);
        emit(state, "boss_hit", { x: b.x, y: b.y + b.h, hp: b.hp, maxHp: b.maxHp });

        if (b.hp <= 0) {
          b.alive = false;
          b.bossState = "defeated";
          state.bossDefeated = true;
          state.goal.unlocked = true;
          state.score += 1500;
          emit(state, "boss_defeated", { x: b.x, y: b.y + 1.2 });
        } else {
          b.bossState = "patrol";
          b.bossTimer = 1.5;
          b.vx = -pl.facing * (3.0 + (b.maxHp - b.hp) * 0.35);
        }
      } else if (b.invuln <= 0) {
        damagePlayer(state, b.x);
      }
    }
  }

  function stepEnemies(state, dt, jumpHeld) {
    const pl = state.player;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.alive) continue;

      if (e.type === "boss") {
        stepBoss(state, e, dt, jumpHeld);
        continue;
      }

      e.phase += dt * 3.0;
      if (e.type === "shellbug" || e.type === "spiker") {
        e.x += e.vx * dt;
        if (e.x <= e.minX) {
          e.x = e.minX;
          e.vx = Math.abs(e.vx);
        } else if (e.x >= e.maxX) {
          e.x = e.maxX;
          e.vx = -Math.abs(e.vx);
        }
        e.facing = e.vx >= 0 ? 1 : -1;
      } else if (e.type === "wingling") {
        e.x += e.vx * dt;
        if (e.x <= e.minX) {
          e.x = e.minX;
          e.vx = Math.abs(e.vx);
        } else if (e.x >= e.maxX) {
          e.x = e.maxX;
          e.vx = -Math.abs(e.vx);
        }
        e.y = e.baseY + Math.sin(e.phase) * e.ampY;
        e.facing = e.vx >= 0 ? 1 : -1;
      } else if (e.type === "hopper") {
        e.x += e.vx * dt;
        if (e.x <= e.minX) {
          e.x = e.minX;
          e.vx = Math.abs(e.vx);
        } else if (e.x >= e.maxX) {
          e.x = e.maxX;
          e.vx = -Math.abs(e.vx);
        }
        e.facing = e.vx >= 0 ? 1 : -1;
        e.hopTimer -= dt;
        if (e.hopTimer <= 0 && e.y <= e.baseY + 0.02) {
          e.vy = 10.2;
          e.hopTimer = 1.45;
        }
        if (e.y > e.baseY || e.vy > 0) {
          e.y += e.vy * dt;
          e.vy -= 28 * dt;
          if (e.y <= e.baseY) {
            e.y = e.baseY;
            e.vy = 0;
          }
        }
      }

      // Cek tabrakan dengan pemain
      if (aabbCenterOverlap(pl.x, pl.y, pl.w, pl.h, e.x, e.y, e.w, e.h)) {
        const canStomp = e.type !== "spiker";
        const isStomping = canStomp && pl.vy <= 0.6 && pl.y >= e.y + e.h * 0.36;
        if (isStomping) {
          e.alive = false;
          state.stompCombo++;
          const gain = 150 * state.stompCombo;
          state.score += gain;
          pl.y = e.y + e.h * 0.85;
          pl.vy = jumpHeld ? PHYSICS.stompHoldVel : PHYSICS.stompBounceVel;
          pl.jumpsLeft = 1;
          pl.dashReady = true;
          pl.squashX = 0.72;
          pl.squashY = 1.32;
          state.shake = Math.max(state.shake, 0.2);
          emit(state, "stomp", {
            x: e.x,
            y: e.y + e.h * 0.5,
            enemyType: e.type,
            combo: state.stompCombo,
            gain: gain
          });
        } else {
          damagePlayer(state, e.x);
        }
      }
    }
  }

  function stepSimulation(state, input, dt) {
    state.events = [];
    const safeDt = Math.min(0.05, Math.max(0, Number(dt) || 0));
    if (state.mode !== "playing" || safeDt === 0) {
      if (state.shake > 0) state.shake = Math.max(0, state.shake - safeDt * 2.5);
      return state;
    }

    state.time += safeDt;
    if (state.shake > 0) state.shake = Math.max(0, state.shake - safeDt * 2.5);

    updateMovingAndCrumblePlatforms(state, safeDt);
    stepPlayer(state, input, safeDt);
    if (state.mode === "playing") {
      stepEnemies(state, safeDt, !!(input && input.jump));
    }
    if (state.mode === "playing") {
      stepCollectiblesAndGoals(state, safeDt);
    }
    return state;
  }

  // Validasi struktur & jangkauan seluruh 10 map
  function validateAllLevels() {
    const errors = [];
    const seenIds = {};
    const seenSlugs = {};
    const maxSingleGap = 5.6;
    const maxAssistedGap = 11.8;

    if (LEVELS.length !== 10) {
      errors.push("Expected exactly 10 levels, found " + LEVELS.length);
    }

    for (let i = 0; i < LEVELS.length; i++) {
      const lv = LEVELS[i];
      if (seenIds[lv.id]) errors.push("Duplicate level id: " + lv.id);
      seenIds[lv.id] = true;
      if (seenSlugs[lv.slug]) errors.push("Duplicate level slug: " + lv.slug);
      seenSlugs[lv.slug] = true;
      if (!BIOME_PALETTES[lv.biome]) errors.push("Unknown biome in level " + lv.id + ": " + lv.biome);
      if (!lv.stars || lv.stars.length !== 3) {
        errors.push("Level " + lv.id + " must have exactly 3 stars, found " + (lv.stars ? lv.stars.length : 0));
      }
      if (!lv.checkpoints || lv.checkpoints.length < 1) {
        errors.push("Level " + lv.id + " must have at least 1 checkpoint");
      }

      // Pastikan spawn di atas platform solid
      const spawnOk = lv.platforms.some(function (p) {
        return lv.spawn.x >= p.x && lv.spawn.x <= p.x + p.w && Math.abs(p.y + p.h - lv.spawn.y) < 2.1 && lv.spawn.y >= p.y + p.h - 0.1;
      });
      if (!spawnOk) errors.push("Level " + lv.id + " spawn is not on a platform");

      // Pastikan goal di atas platform
      const goalOk = lv.platforms.some(function (p) {
        return lv.goal.x >= p.x && lv.goal.x <= p.x + p.w && Math.abs(p.y + p.h - lv.goal.y) < 0.25;
      });
      if (!goalOk) errors.push("Level " + lv.id + " goal is not seated on a platform");

      // Pastikan checkpoint, pegas, duri, dan musuh darat duduk tepat di atas platform
      (lv.checkpoints || []).forEach(function (cp) {
        const ok = lv.platforms.some(function (p) {
          return cp.x >= p.x && cp.x <= p.x + p.w && Math.abs(p.y + p.h - cp.y) < 0.25;
        });
        if (!ok) errors.push("Level " + lv.id + " checkpoint at x=" + cp.x + " not seated");
      });
      (lv.springs || []).forEach(function (s) {
        const ok = lv.platforms.some(function (p) {
          return s.x >= p.x && s.x <= p.x + p.w && Math.abs(p.y + p.h - s.y) < 0.25;
        });
        if (!ok) errors.push("Level " + lv.id + " spring at x=" + s.x + " not seated");
      });
      (lv.spikes || []).forEach(function (s) {
        const ok = lv.platforms.some(function (p) {
          return s.x >= p.x && s.x + s.w <= p.x + p.w && Math.abs(p.y + p.h - s.y) < 0.25;
        });
        if (!ok) errors.push("Level " + lv.id + " spike at x=" + s.x + " not seated");
      });
      (lv.enemies || []).forEach(function (e) {
        if (e.type === "wingling") return;
        const ok = lv.platforms.some(function (p) {
          return p.kind !== "oneway" && e.x >= p.x && e.x <= p.x + p.w && Math.abs(p.y + p.h - e.y) < 0.25;
        });
        if (!ok) errors.push("Level " + lv.id + " enemy " + e.type + " at x=" + e.x + " not seated");
      });

      // Cek jarak antar platform utama (abaikan platform oneway di atas)
      const mainPlats = lv.platforms
        .filter(function (p) {
          return p.kind !== "oneway";
        })
        .sort(function (a, b) {
          return a.x - b.x;
        });

      for (let j = 0; j < mainPlats.length - 1; j++) {
        const cur = mainPlats[j];
        const nxt = mainPlats[j + 1];
        const curReachRight = cur.x + cur.w + (cur.kind === "moving" ? cur.moveX || 0 : 0);
        const nxtReachLeft = nxt.x - (nxt.kind === "moving" ? nxt.moveX || 0 : 0);
        const gap = Math.max(0, nxtReachLeft - curReachRight);
        const curTop = cur.y + cur.h + (cur.kind === "moving" ? cur.moveY || 0 : 0);
        const nxtTop = nxt.y + nxt.h - (nxt.kind === "moving" ? nxt.moveY || 0 : 0);
        const climb = nxtTop - curTop;

        const hasSpringOrBounce =
          cur.kind === "bouncy" ||
          (lv.springs || []).some(function (s) {
            return s.x >= cur.x && s.x <= cur.x + cur.w;
          });
        const hasWingling = (lv.enemies || []).some(function (e) {
          return e.type === "wingling" && e.x >= curReachRight - 2 && e.x <= nxtReachLeft + 2;
        });
        const allowedGap = hasSpringOrBounce || hasWingling ? maxAssistedGap : maxSingleGap;
        if (gap > allowedGap) {
          errors.push(
            "Level " + lv.id + " gap too wide (" + gap.toFixed(2) + " > " + allowedGap + ") between x=" + cur.x + " and x=" + nxt.x
          );
        }
        const allowedClimb = hasSpringOrBounce ? 6.2 : 4.2;
        if (climb > allowedClimb) {
          errors.push(
            "Level " + lv.id + " climb too high (" + climb.toFixed(2) + " > " + allowedClimb + ") between x=" + cur.x + " and x=" + nxt.x
          );
        }
      }
    }

    return { ok: errors.length === 0, errors: errors };
  }

  return {
    FIXED_DT: FIXED_DT,
    STORAGE_KEY: STORAGE_KEY,
    PHYSICS: PHYSICS,
    SKINS: SKINS,
    BIOME_PALETTES: BIOME_PALETTES,
    LEVELS: LEVELS,
    getLevelById: getLevelById,
    createInitialState: createInitialState,
    stepSimulation: stepSimulation,
    computeCameraFraming: computeCameraFraming,
    validateAllLevels: validateAllLevels,
    createEmptyProgress: createEmptyProgress,
    loadProgress: loadProgress,
    saveProgress: saveProgress,
    countProgressTotals: countProgressTotals,
    getUnlockedSkins: getUnlockedSkins
  };
});
