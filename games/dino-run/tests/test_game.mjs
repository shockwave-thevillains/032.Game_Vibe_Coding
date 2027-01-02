import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../game.js");

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test("Daily PRNG is deterministic per date and differs across dates", () => {
  const s1 = core.createDailySeed("2027-01-01");
  const s2 = core.createDailySeed("2027-01-01");
  const s3 = core.createDailySeed("2027-01-02");
  assert.equal(s1, s2);
  assert.notEqual(s1, s3);

  const genCourse = (dateKey) => {
    const rng = core.createRng(core.createDailySeed(dateKey));
    const list = [];
    let lastKind = "boulder-moss";
    for (let i = 0; i < 100; i++) {
      const score = i * 5;
      const elapsed = i * 0.9;
      const speed = core.getSpeedAtTime(elapsed);
      const kind = core.pickObstacleKind(score, lastKind, rng);
      const ob = core.createObstacle(kind, 960, speed, rng);
      const gap = core.computeSpawnGap(elapsed, speed, lastKind, kind, rng);
      list.push({ kind, width: ob.width, gap });
      lastKind = kind;
    }
    return list;
  };

  assert.deepEqual(genCourse("2027-01-01"), genCourse("2027-01-01"));
  assert.notDeepEqual(genCourse("2027-01-01"), genCourse("2027-01-02"));
});

test("10,000 generated spawns remain solvable from t=0s to t=240s", () => {
  const rng = core.createRng(424242);
  let lastKind = "boulder-moss";
  const standBoxDuck = core.getDinoHitbox(core.DINO_X, 0, true);
  let sawPit = false;
  let sawDoublePtero = false;

  for (let i = 0; i < 10000; i++) {
    const elapsed = (i / 9999) * 240;
    const speed = core.getSpeedAtTime(elapsed);
    const score = elapsed * 20;
    const kind = core.pickObstacleKind(score, lastKind, rng);
    const ob = core.createObstacle(kind, core.W + 40, speed, rng);
    const gap = core.computeSpawnGap(elapsed, speed, lastKind, kind, rng);
    const hardMin = core.getHardMinGap(speed, lastKind, kind);

    assert.ok(speed >= core.START_SPEED && speed <= core.MAX_SPEED, `speed out of bounds: ${speed}`);
    assert.ok(gap >= hardMin, `gap ${gap} below hardMin ${hardMin} for ${lastKind} -> ${kind}`);

    if (kind === "pit") {
      sawPit = true;
      assert.notEqual(lastKind, "pit", "pits must never spawn consecutively");
      // Short jump horizontal span must easily clear pit width.
      const shortTapSpan = speed * ((2 * core.JUMP_VELOCITY) / Math.abs(core.GRAVITY));
      assert.ok(ob.width < shortTapSpan * 0.72, `pit too wide (${ob.width}) for speed ${speed}`);
    }

    if (kind === "ptero-mid" || kind === "ptero-double") {
      if (kind === "ptero-double") sawDoublePtero = true;
      const obBox = core.getObstacleHitbox(ob);
      assert.ok(
        standBoxDuck.top < obBox.bottom,
        `ducking hitbox (${standBoxDuck.top}) must clear ${kind} bottom (${obBox.bottom})`
      );
    }

    lastKind = kind;
  }

  assert.ok(sawPit, "expected pit obstacles in audit");
  assert.ok(sawDoublePtero, "expected double pterosaur obstacles in audit");
});

test("Short jump peaks lower than full hold jump", () => {
  const simulate = (holdDuration) => {
    const player = core.createPlayerState();
    let maxY = 0;
    let time = 0;
    const dt = 1 / 120;
    for (let step = 0; step < 300; step++) {
      const input = {
        jumpPressed: step === 0,
        jumpHeld: time < holdDuration,
        duckHeld: false
      };
      const res = core.stepPlayerPhysics(player, input, [], dt);
      maxY = Math.max(maxY, player.feetY);
      time += dt;
      if (res.landed) break;
    }
    return { maxY, airTime: time };
  };

  const shortJump = simulate(0.02);
  const fullJump = simulate(0.30);
  assert.ok(shortJump.maxY > 75 && shortJump.maxY < 115, `unexpected short jump height ${shortJump.maxY}`);
  assert.ok(fullJump.maxY > shortJump.maxY + 25, `full jump (${fullJump.maxY}) should be clearly higher than short (${shortJump.maxY})`);
  assert.ok(fullJump.airTime > shortJump.airTime);
});

test("Fast-fall lands faster than normal fall", () => {
  const timeToLand = (fastFall) => {
    const player = core.createPlayerState();
    const dt = 1 / 120;
    let elapsed = 0;
    for (let step = 0; step < 400; step++) {
      const res = core.stepPlayerPhysics(player, {
        jumpPressed: step === 0,
        jumpHeld: false,
        duckHeld: fastFall && step > 10
      }, [], dt);
      elapsed += dt;
      if (res.landed) return elapsed;
    }
    return Infinity;
  };

  const normal = timeToLand(false);
  const fast = timeToLand(true);
  assert.ok(fast < normal * 0.72, `expected fast-fall (${fast}) to be much quicker than normal (${normal})`);
});

test("Coyote time and jump buffer trigger jumps cleanly", () => {
  const dt = 1 / 60;
  // Coyote time: step off pit edge, jump 2 frames (33ms < 60ms) later
  const pit = core.createObstacle("pit", core.DINO_X - 30, core.START_SPEED, core.createRng(1));
  const p1 = core.createPlayerState();
  core.stepPlayerPhysics(p1, { jumpPressed: false, jumpHeld: false, duckHeld: false }, [pit], dt);
  assert.equal(p1.grounded, false);
  core.stepPlayerPhysics(p1, { jumpPressed: false, jumpHeld: false, duckHeld: false }, [pit], dt);
  const coyoteRes = core.stepPlayerPhysics(p1, { jumpPressed: true, jumpHeld: true, duckHeld: false }, [pit], dt);
  assert.equal(coyoteRes.jumped, true);

  // Jump buffer: press jump while still slightly airborne (about to land)
  const p2 = core.createPlayerState();
  p2.grounded = false;
  p2.coyoteTimer = 0;
  p2.feetY = 5;
  p2.vy = -300;
  core.stepPlayerPhysics(p2, { jumpPressed: true, jumpHeld: true, duckHeld: false }, [], dt);
  assert.equal(p2.grounded, true);
  const bufRes = core.stepPlayerPhysics(p2, { jumpPressed: false, jumpHeld: true, duckHeld: false }, [], dt);
  assert.equal(bufRes.jumped, true);
});

test("Collision rules: duck clears ptero-mid and ptero-double, pit catches falling player", () => {
  assert.equal(core.DINOS.length, 6);
  const pMid = core.createObstacle("ptero-mid", core.DINO_X - 24, core.START_SPEED, core.createRng(7));
  const pDouble = core.createObstacle("ptero-double", core.DINO_X - 24, core.START_SPEED, core.createRng(8));

  assert.ok(core.checkCollision(core.DINO_X, 0, false, [pMid]), "standing should hit ptero-mid");
  assert.equal(core.checkCollision(core.DINO_X, 0, true, [pMid]), null, "ducking should clear ptero-mid");
  assert.ok(core.checkCollision(core.DINO_X, 0, false, [pDouble]), "standing should hit ptero-double");
  assert.equal(core.checkCollision(core.DINO_X, 0, true, [pDouble]), null, "ducking should clear ptero-double");

  // Falling into pit triggers fellInPit
  const pit = core.createObstacle("pit", core.DINO_X - 40, core.START_SPEED, core.createRng(9));
  const pFall = core.createPlayerState();
  let fell = null;
  for (let i = 0; i < 60; i++) {
    const res = core.stepPlayerPhysics(pFall, { jumpPressed: false, jumpHeld: false, duckHeld: false }, [pit], 1 / 60);
    if (res.fellInPit) { fell = res.fellInPit; break; }
  }
  assert.ok(fell && fell.cause === "Kamu jatuh ke jurang");

  // Jumping over pit clears cleanly
  const pJump = core.createPlayerState();
  const resJump = core.stepPlayerPhysics(pJump, { jumpPressed: true, jumpHeld: true, duckHeld: false }, [], 1 / 60);
  assert.equal(resJump.jumped, true);
  let fellJump = null;
  for (let i = 0; i < 22; i++) {
    const movingPit = { ...pit, x: core.DINO_X - 40 };
    const r = core.stepPlayerPhysics(pJump, { jumpPressed: false, jumpHeld: true, duckHeld: false }, [movingPit], 1 / 60);
    if (r.fellInPit) fellJump = r.fellInPit;
  }
  assert.equal(fellJump, null);
});

test("Cumulative progression unlocks all 6 dinosaurs at exact thresholds and resets daily stats", () => {
  assert.deepEqual(
    core.DINOS.map((d) => d.unlockAt),
    [0, 500, 2000, 5000, 12000, 25000]
  );

  let prog = core.defaultProgress("2027-01-01");
  assert.equal(core.getUnlockedDinos(prog.totalPoints).length, 1);

  const r1 = core.applyRunResult(prog, "daily", 500, "2027-01-01");
  prog = r1.progress;
  assert.equal(r1.unlocked.length, 1);
  assert.equal(r1.unlocked[0].name, "Parasaurolophus");
  assert.equal(prog.daily.best, 500);
  assert.equal(prog.daily.tries, 1);

  // Rolling over to next day resets daily best/tries while keeping cumulative points
  const nextDay = core.normalizeProgress(prog, "2027-01-02");
  assert.equal(nextDay.totalPoints, 500);
  assert.equal(nextDay.daily.date, "2027-01-02");
  assert.equal(nextDay.daily.best, 0);
  assert.equal(nextDay.daily.tries, 0);

  const r2 = core.applyRunResult(nextDay, "endless", 24500, "2027-01-02");
  assert.equal(core.getUnlockedDinos(r2.progress.totalPoints).length, 6);
  assert.equal(r2.unlocked.length, 4);
  assert.equal(r2.progress.bestEndless, 24500);
});

test("computeCamera scales uniformly across desktop, ultrawide, and mobile viewports", () => {
  const sizes = [
    [1920, 1080],
    [1280, 800],
    [960, 540],
    [2560, 800],
    [390, 844],
    [366, 574]
  ];
  for (const [vw, vh] of sizes) {
    const cam = core.computeCamera(vw, vh);
    assert.ok(cam.scale > 0 && Number.isFinite(cam.scale), `invalid scale for ${vw}x${vh}: ${cam.scale}`);
    assert.ok(cam.logicalW >= 480 - 1e-6, `logicalW too narrow for ${vw}x${vh}: ${cam.logicalW}`);
    assert.ok(cam.groundY >= 246, `groundY too low for ${vw}x${vh}: ${cam.groundY}`);
    assert.ok(cam.logicalH - cam.groundY >= 68, `insufficient earth band for ${vw}x${vh}: ${cam.logicalH - cam.groundY}`);
    assert.ok(Math.abs(cam.logicalW * cam.scale - vw) < 0.01, `logicalW*scale mismatch for ${vw}x${vh}`);
    assert.ok(Math.abs(cam.logicalH * cam.scale - vh) < 0.01, `logicalH*scale mismatch for ${vw}x${vh}`);
  }
});

console.log(`\nAll ${passed} Dino Run tests passed.`);
