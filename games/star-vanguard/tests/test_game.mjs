import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../core.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test("computeCameraProjection keeps horizontal corridor visible across desktop, ultrawide, and portrait", () => {
  const sizes = [
    [1920, 1080],
    [1280, 800],
    [960, 540],
    [2560, 800],
    [390, 844],
    [366, 574]
  ];
  for (const [w, h] of sizes) {
    const p = core.computeCameraProjection(w, h);
    assert.ok(p.aspect > 0 && Number.isFinite(p.aspect));
    assert.ok(p.fov >= 56 && p.fov <= 86, `fov out of range for ${w}x${h}: ${p.fov}`);
    assert.ok(p.camZ >= 18, `camZ too close for ${w}x${h}: ${p.camZ}`);
    assert.ok(p.halfWAtOrigin >= core.BOUNDS_X + 2.0, `halfW (${p.halfWAtOrigin}) too narrow for ${w}x${h}`);
  }
  const desk = core.computeCameraProjection(1280, 720);
  const phone = core.computeCameraProjection(390, 844);
  assert.ok(phone.fov > desk.fov, "portrait phone should widen vertical FOV vs desktop");
});

test("buildWavePlan scales waves 1..12 and spawns Dreadnought boss every 3rd wave", () => {
  let prevBossHp = 0;
  for (let w = 1; w <= 12; w++) {
    const plan = core.buildWavePlan(w);
    assert.equal(plan.wave, w);
    assert.ok(plan.spawns.length > 0, `wave ${w} must have spawns`);
    const bosses = plan.spawns.filter((s) => s.kind === "boss");
    if (w % 3 === 0) {
      assert.equal(plan.isBossWave, true);
      assert.equal(bosses.length, 1, `wave ${w} must have exactly 1 boss`);
      assert.ok(bosses[0].hp > prevBossHp, `boss HP should scale up at wave ${w}`);
      prevBossHp = bosses[0].hp;
    } else {
      assert.equal(plan.isBossWave, false);
      assert.equal(bosses.length, 0, `wave ${w} must not spawn a boss`);
    }
    for (const s of plan.spawns) {
      assert.ok(core.ENEMY_SPECS[s.kind], `unknown enemy kind: ${s.kind}`);
      assert.ok(s.hp > 0 && s.score > 0 && s.delay >= 0);
      assert.ok(Math.abs(s.x) <= core.BOUNDS_X && Math.abs(s.y) <= core.BOUNDS_Y);
    }
  }
});

test("Flight bounds clamping, barrel roll invulnerability, and cooldown decay", () => {
  const clamped = core.clampPlayerPosition(99, -99);
  assert.equal(clamped.x, core.BOUNDS_X);
  assert.equal(clamped.y, -core.BOUNDS_Y);

  const st = core.createCombatState();
  assert.equal(core.isInvulnerable(st), false);
  assert.equal(core.triggerBarrelRoll(st), true);
  assert.equal(core.isInvulnerable(st), true);
  assert.equal(core.triggerBarrelRoll(st), false, "cannot roll again while cooling down");

  // Rolling deflects / ignores damage
  const dmgDuringRoll = core.applyDamage(st, 50);
  assert.equal(dmgDuringRoll.hit, false);
  assert.equal(st.shield, core.MAX_SHIELD);

  core.stepCombatTimers(st, core.ROLL_DURATION + 0.05);
  assert.equal(core.isInvulnerable(st), false);
  assert.equal(core.triggerBarrelRoll(st), false, "still on cooldown");

  core.stepCombatTimers(st, core.ROLL_COOLDOWN);
  assert.equal(core.triggerBarrelRoll(st), true, "roll ready after cooldown");
});

test("Weapon levels 1..3 produce expected bolt counts and spread", () => {
  const lv1 = core.getBlasterOffsets(1);
  const lv2 = core.getBlasterOffsets(2);
  const lv3 = core.getBlasterOffsets(3);
  assert.equal(lv1.length, 2);
  assert.equal(lv2.length, 3);
  assert.equal(lv3.length, 4);
  assert.ok(lv2.some((o) => o.vx < 0) && lv2.some((o) => o.vx > 0));
  assert.ok(lv3.some((o) => o.vx < 0) && lv3.some((o) => o.vx > 0));
  assert.ok(core.getFireInterval(3, 5) < core.getFireInterval(3, 0));
});

test("Combo multiplier increments to x8 cap, resets on timeout or damage", () => {
  const st = core.createCombatState();
  for (let i = 0; i < 12; i++) {
    core.registerKillScore(st, 100);
  }
  assert.equal(st.combo, core.MAX_COMBO);
  assert.ok(st.score > 1200);

  // Damage resets combo
  const dmg = core.applyDamage(st, 20);
  assert.equal(dmg.hit, true);
  assert.equal(st.shield, core.MAX_SHIELD - 20);
  assert.equal(st.combo, 1);

  // Timeout resets combo
  core.stepCombatTimers(st, core.INVULN_AFTER_HIT + 0.1);
  core.registerKillScore(st, 100);
  assert.equal(st.combo, 2);
  core.stepCombatTimers(st, core.COMBO_WINDOW + 0.1);
  assert.equal(st.combo, 1);
});

test("3D spheresIntersect detects hits and misses accurately", () => {
  assert.equal(
    core.spheresIntersect({ x: 0, y: 0, z: -10, r: 1 }, { x: 1.5, y: 0, z: -10, r: 1 }),
    true
  );
  assert.equal(
    core.spheresIntersect({ x: 0, y: 0, z: -10, r: 1 }, { x: 0, y: 0, z: -13, r: 1 }),
    false
  );
});

test("Pickups, ship unlocks (0/3000/10000), and persistence normalization", () => {
  const st = core.createCombatState();
  core.applyPickup(st, "weapon");
  assert.equal(st.weaponLevel, 2);
  core.applyPickup(st, "weapon");
  assert.equal(st.weaponLevel, 3);
  core.applyPickup(st, "weapon");
  assert.ok(st.overchargeTimer > 0);
  core.applyPickup(st, "emp");
  assert.equal(st.empCount, 2);
  core.applyPickup(st, "emp");
  core.applyPickup(st, "emp");
  assert.equal(st.empCount, core.MAX_EMP);

  assert.deepEqual(core.SHIPS.map((s) => s.unlockAt), [0, 3000, 10000]);
  let prog = core.normalizeProgress(null, true);
  assert.equal(prog.autoFire, true);
  assert.equal(core.getUnlockedShips(prog.totalPoints).length, 1);

  const r1 = core.applyRunResult(prog, 3200, 3);
  prog = r1.progress;
  assert.equal(r1.unlocked.length, 1);
  assert.equal(r1.unlocked[0].id, "solaris");
  assert.equal(prog.bestScore, 3200);
  assert.equal(prog.bestWave, 3);

  const r2 = core.applyRunResult(prog, 7000, 6);
  assert.equal(core.getUnlockedShips(r2.progress.totalPoints).length, 3);
  assert.equal(r2.unlocked[0].id, "phantom");
  assert.equal(r2.progress.bestWave, 6);
});

console.log(`\nAll ${passed} Star Vanguard 3D tests passed.`);
