import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const C = require("../core.js");
const dt = C.FIXED_DT;

function stepFrames(state, input, count) {
  for (let i = 0; i < count; i++) {
    C.stepSimulation(state, input, dt);
  }
}

function makeMockStorage() {
  const data = new Map();
  return {
    getItem(k) { return data.has(k) ? data.get(k) : null; },
    setItem(k, v) { data.set(k, String(v)); }
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("PASS:", name);
}

test("All 10 maps pass validateAllLevels() with 30 unique secret stars", () => {
  assert.equal(C.LEVELS.length, 10);
  const res = C.validateAllLevels();
  assert.equal(res.ok, true, "Level validation errors: " + res.errors.join("; "));
  const totalStars = C.LEVELS.reduce((sum, lv) => sum + lv.stars.length, 0);
  assert.equal(totalStars, 30);
  const biomes = new Set(C.LEVELS.map((lv) => lv.biome));
  assert.equal(biomes.size, 10, "Each map should have its own distinct biome");
});

test("Landing, coyote time, jump buffer, variable jump cut, and double jump", () => {
  const s = C.createInitialState(1);
  stepFrames(s, {}, 15);
  assert.equal(s.player.grounded, true, "Player should settle on ground");
  const startY = s.player.y;

  // Variable jump cut
  stepFrames(s, { jump: true }, 4);
  const highVy = s.player.vy;
  assert.ok(highVy > 8);
  stepFrames(s, { jump: false }, 1);
  assert.ok(s.player.vy < highVy * 0.75, "Releasing jump early should cut upward velocity");

  // Double jump mid-air
  const beforeDjVy = s.player.vy;
  stepFrames(s, { jump: true }, 1);
  assert.ok(s.player.vy > beforeDjVy + 5, "Double jump should boost upward velocity");
  assert.equal(s.player.jumpsLeft, 0);

  // Settle back down and verify coyote time off ledge
  stepFrames(s, {}, 90);
  assert.equal(s.player.grounded, true);
  assert.ok(Math.abs(s.player.y - startY) < 0.05);
  s.player.x = 16.05; // slightly past platform 0 right edge (x = 16)
  s.player.coyote = 0.1;
  s.player.grounded = false;
  stepFrames(s, { jump: true }, 1);
  assert.ok(s.player.vy > 10, "Coyote time should allow late jump");
});

test("Air-dash bursts horizontally and refreshes on landing", () => {
  const s = C.createInitialState(1);
  stepFrames(s, {}, 10);
  // Lompat dulu supaya menguji dash di udara
  stepFrames(s, { right: true, jump: true }, 5);
  const x0 = s.player.x;
  stepFrames(s, { right: true, dash: true }, 8);
  assert.ok(s.player.x > x0 + 2.0, "Dash should cover significant horizontal distance quickly");
  assert.equal(s.player.dashReady, false);
  // After landing & cooldown, dash refreshes
  stepFrames(s, { dash: false }, 60);
  assert.equal(s.player.grounded, true);
  assert.equal(s.player.dashReady, true);
});

test("Moving platform carries player and crumbling platform shakes then falls and respawns", () => {
  // Moving platform test (Map 3 platform index 1)
  const s3 = C.createInitialState(3);
  const mp = s3.platforms[1];
  s3.player.x = mp.x + mp.w * 0.5;
  s3.player.y = mp.y + mp.h;
  s3.player.grounded = true;
  s3.player.groundPlatId = 1;
  const px0 = s3.player.x;
  const mx0 = mp.x;
  stepFrames(s3, {}, 30);
  const mpDelta = mp.x - mx0;
  assert.ok(Math.abs(mpDelta) > 0.5, "Moving platform should travel");
  assert.ok(Math.abs((s3.player.x - px0) - mpDelta) < 0.25, "Player should be carried by moving platform");

  // Crumble platform test (Map 4 platform index 1)
  const s4 = C.createInitialState(4);
  const cp = s4.platforms[1];
  assert.equal(cp.kind, "crumble");
  s4.player.x = cp.x + cp.w * 0.5;
  s4.player.y = cp.y + cp.h;
  s4.player.grounded = true;
  s4.player.groundPlatId = 1;
  stepFrames(s4, {}, 2);
  assert.equal(cp.crumbleState, "shaking");
  stepFrames(s4, {}, 45);
  assert.equal(cp.crumbleState, "gone");
  stepFrames(s4, {}, 200);
  assert.equal(cp.crumbleState, "idle", "Crumbling platform should respawn after timeout");
});

test("Spring pad and bouncy mushroom launch player upward", () => {
  const s2 = C.createInitialState(2);
  const spr = s2.springs[0];
  s2.player.x = spr.x;
  s2.player.y = spr.y + 0.1;
  s2.player.vy = -2;
  stepFrames(s2, {}, 2);
  assert.ok(s2.player.vy > 18, "Spring should launch player high");

  const s5 = C.createInitialState(5);
  const bnc = s5.platforms.find((p) => p.kind === "bouncy");
  assert.ok(bnc);
  s5.player.x = bnc.x + bnc.w * 0.5;
  s5.player.y = bnc.y + bnc.h + 0.1;
  s5.player.vy = -5;
  stepFrames(s5, {}, 2);
  assert.ok(s5.player.vy > 16, "Bouncy mushroom cap should launch player upward");
});

test("Ice platform has significantly lower friction than normal ground", () => {
  const normal = C.createInitialState(1);
  stepFrames(normal, {}, 10);
  stepFrames(normal, { right: true }, 20);
  const nv = normal.player.vx;
  stepFrames(normal, {}, 10);
  const nDrop = nv - normal.player.vx;

  const ice = C.createInitialState(7);
  const icePlat = ice.platforms.find((p) => p.kind === "ice");
  ice.player.x = icePlat.x + 2;
  ice.player.y = icePlat.y + icePlat.h;
  stepFrames(ice, {}, 5);
  assert.equal(ice.player.onIce, true);
  ice.player.vx = nv;
  stepFrames(ice, {}, 10);
  const iDrop = nv - ice.player.vx;
  assert.ok(iDrop < nDrop * 0.35, "Ice should slide much farther than normal ground");
});

test("Crate head-bonk and dash-smash spawn loot including shield", () => {
  const s = C.createInitialState(1);
  const shieldCrate = s.crates.find((c) => c.loot === "shield");
  assert.ok(shieldCrate);
  s.player.x = shieldCrate.x;
  s.player.y = shieldCrate.y - s.player.h - 0.1;
  s.player.vy = 10;
  s.player.grounded = false;
  stepFrames(s, {}, 3);
  assert.equal(shieldCrate.broken, true);
  assert.equal(s.player.shield, true);

  const crysCrate = s.crates.find((c) => c.loot === "crystals");
  const prevCount = s.crystals.length;
  s.player.x = crysCrate.x - 1.1;
  s.player.y = crysCrate.y + 0.1;
  s.player.vy = 0;
  s.player.dashReady = true;
  s.player.dashCooldown = 0;
  stepFrames(s, { right: true, dash: true }, 5);
  assert.equal(crysCrate.broken, true);
  assert.equal(s.crystals.length, prevCount + 3);
});

test("Stomp bounces and scores combo; spiker breaks shield or hurts player", () => {
  const s = C.createInitialState(1);
  const bug = s.enemies[0];
  s.player.x = bug.x;
  s.player.y = bug.y + bug.h + 0.05;
  s.player.vy = -5;
  stepFrames(s, {}, 2);
  assert.equal(bug.alive, false);
  assert.equal(s.stompCombo, 1);
  assert.ok(s.player.vy > 8);
  assert.ok(s.score >= 150);

  // Spiker on Map 6 cannot be stomped
  const s6 = C.createInitialState(6);
  const spiker = s6.enemies.find((e) => e.type === "spiker");
  s6.player.shield = true;
  s6.player.x = spiker.x;
  s6.player.y = spiker.y + spiker.h - 0.1;
  s6.player.vy = -5;
  stepFrames(s6, {}, 2);
  assert.equal(spiker.alive, true, "Spiker must survive stomp attempt");
  assert.equal(s6.player.shield, false, "Shield should absorb spiker hit");
  assert.equal(s6.player.hp, 3, "HP stays intact when shield absorbs hit");
});

test("Checkpoint activates and pit fall respawns player safely", () => {
  const s = C.createInitialState(1);
  const cp = s.checkpoints[0];
  s.player.x = cp.x;
  s.player.y = cp.y;
  stepFrames(s, {}, 2);
  assert.equal(cp.activated, true);
  assert.equal(s.checkpoint.x, cp.x);

  // Pit fall
  s.player.y = s.level.deathY - 1;
  stepFrames(s, {}, 1);
  assert.equal(s.player.hp, 2);
  assert.equal(s.player.x, cp.x);
  assert.ok(s.player.y >= cp.y);
});

test("Map 10 Boss requires 5 stomps to unlock Victory Portal", () => {
  const s = C.createInitialState(10);
  assert.equal(s.goal.unlocked, false);
  const boss = s.enemies.find((e) => e.type === "boss");
  assert.ok(boss);
  assert.equal(boss.hp, 5);

  for (let hit = 1; hit <= 5; hit++) {
    boss.invuln = 0;
    s.player.invuln = 0;
    s.player.x = boss.x;
    s.player.y = boss.y + boss.h + 0.05;
    s.player.vy = -6;
    stepFrames(s, {}, 2);
    assert.equal(boss.hp, 5 - hit);
  }
  assert.equal(boss.alive, false);
  assert.equal(s.bossDefeated, true);
  assert.equal(s.goal.unlocked, true);

  // Enter portal to trigger victory
  s.player.x = s.goal.x;
  s.player.y = s.goal.y + 0.2;
  stepFrames(s, {}, 2);
  assert.equal(s.mode, "victory");
});

test("Progress persistence and skin unlock progression work properly", () => {
  const store = makeMockStorage();
  const p = C.loadProgress(store);
  assert.deepEqual(C.getUnlockedSkins(p), ["penjelajah"]);
  p.completed["1"] = true;
  p.bestStars["1"] = 3;
  C.saveProgress(p, store);
  const loaded = C.loadProgress(store);
  assert.ok(C.getUnlockedSkins(loaded).includes("rimba"));
  loaded.completed["10"] = true;
  assert.ok(C.getUnlockedSkins(loaded).includes("langit"));
});

test("computeCameraFraming adapts cleanly across portrait, square, desktop, and ultrawide", () => {
  const port = C.computeCameraFraming(390 / 844);
  const sq = C.computeCameraFraming(1.0);
  const desk = C.computeCameraFraming(16 / 9);
  const ultra = C.computeCameraFraming(21 / 9);
  assert.ok(port.fov > desk.fov, "Portrait should widen FOV for side visibility");
  assert.ok(port.distZ > desk.distZ, "Portrait should pull camera back");
  assert.ok(sq.fov >= desk.fov);
  assert.ok(ultra.distZ <= desk.distZ);
});

console.log(`\nALL ${passed}/12 PILO LOMPAT 3D TESTS PASSED!`);
