import * as THREE from "../vendor/three.module.min.js";
import { CARS, carById } from "./cars.js";
import { Vehicle } from "./physics.js";
import { buildLevel, levelPlan, hits, parkCheck, distToObstacle, LEVEL_COUNT, TEMPLATES } from "./levels.js";
import { buildCar, updateCar, gatePositions } from "./model.js";
import { buildWorld } from "./world.js";
import { Sound } from "./audio.js";

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const SAVE_KEY = "parkirJago3d.v1";
const COLORS = ["#d33a2c", "#1c1c1c", "#f4f4f4", "#c9ccd1", "#1f4fa8", "#e8c21f", "#5f7d3a", "#e0641b", "#7a1f1f", "#3c6fd6"];
const KIND_NAME = { car: "mobil lain", wall: "dinding", barrier: "pembatas", pillar: "pilar", curb: "trotoar", cone: "kerucut", garage: "dinding garasi", garageClosed: "garasi tetangga" };
const CAM_NAMES = { top: "Atas", chase: "Belakang", cabin: "Kabin" };

// ---------- penyimpanan ----------
function loadSave() {
  let s = {};
  try { s = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}") || {}; } catch (e) { s = {}; }
  return Object.assign({
    unlocked: 1, stars: {}, best: {}, car: "avanza-mt", colors: {},
    settings: { clutchRelease: 0.35, steerSpeed: 1.6, antiStall: false, sensors: true, topRotate: false, shadows: true, sound: true, unlockAll: false, camera: "chase" },
  }, s, { settings: Object.assign({ clutchRelease: 0.35, steerSpeed: 1.6, antiStall: false, sensors: true, topRotate: false, shadows: true, sound: true, unlockAll: false, camera: "chase" }, s.settings || {}) });
}
const save = loadSave();
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

// ---------- renderer ----------
const canvas = $("#view");
let renderer;
try {
  renderer = window.__makeRenderer ? window.__makeRenderer(canvas) : new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  $("#nogl").hidden = false;
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = save.settings.shadows;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 600);
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 28, bottom: -28, near: 1, far: 160 });
sun.shadow.bias = -0.0004;
scene.add(sun, sun.target);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / Math.max(h, 1);
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const sound = new Sound();
sound.setMuted(!save.settings.sound);

// ---------- status game ----------
const G = {
  mode: "menu", // menu | play | pause | result
  level: null, levelN: 1, world: null, car: null, veh: null, spec: null,
  cam: save.settings.camera, topH: 18, look: { yaw: 0, pitch: -0.18 },
  time: 0, started: false, secureT: 0, ended: false, lastCluster: 0,
  headlights: [], chasePos: new THREE.Vector3(), chaseInit: false,
};
const keys = {};

// ---------- layar ----------
function show(id) {
  $$(".screen").forEach((s) => (s.hidden = s.id !== id));
  $("#hud").hidden = !(G.mode === "play" || G.mode === "pause" || G.mode === "result");
}
function toMenu() {
  G.mode = "menu";
  renderMenuCar();
  show("screen-menu");
}
function renderMenuCar() {
  const spec = carById(save.car);
  $("#menu-car").textContent = `${spec.name} · ${transLabel(spec)}`;
}
const transLabel = (s) => (s.trans === "MT" ? "Manual" : s.trans === "CVT" ? "Matic CVT" : "Matic");

// pilih mobil
let carTab = "MT";
function renderCars() {
  const sel = carById(save.car);
  carTab = carTab || (sel.trans === "MT" ? "MT" : "AUTO");
  $$(".tab").forEach((t) => t.classList.toggle("on", t.dataset.tab === carTab));
  const list = CARS.filter((c) => (carTab === "MT" ? c.trans === "MT" : c.trans !== "MT"));
  const grid = $("#car-grid");
  grid.innerHTML = "";
  for (const c of list) {
    const b = document.createElement("button");
    b.className = "car-card" + (c.id === save.car ? " on" : "");
    b.type = "button";
    const sw = document.createElement("span");
    sw.className = "car-swatch";
    sw.style.background = save.colors[c.id] || c.color;
    const t = document.createElement("span"); t.className = "car-name"; t.textContent = c.name;
    const bd = document.createElement("span"); bd.className = "car-badge"; bd.textContent = transLabel(c);
    const sp = document.createElement("span"); sp.className = "car-spec"; sp.textContent = c.spec;
    const dm = document.createElement("span"); dm.className = "car-dim";
    dm.textContent = `${fmt(c.length)} m × ${fmt(c.width)} m · ${Math.round(c.mass)} kg · radius putar ${fmt(c.wheelbase / Math.tan((c.maxSteerDeg * Math.PI) / 180) + c.width / 2, 1)} m`;
    b.append(sw, t, bd, sp, dm);
    b.addEventListener("click", () => { save.car = c.id; persist(); renderCars(); sound.click(); });
    grid.append(b);
  }
  const cs = $("#color-row");
  cs.innerHTML = "";
  for (const col of COLORS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "color-dot" + ((save.colors[save.car] || carById(save.car).color) === col ? " on" : "");
    b.style.background = col;
    b.setAttribute("aria-label", "Warna " + col);
    b.addEventListener("click", () => { save.colors[save.car] = col; persist(); renderCars(); });
    cs.append(b);
  }
  $("#car-selected").textContent = `${sel.name} (${transLabel(sel)})`;
}
const fmt = (v, d = 2) => v.toFixed(d).replace(".", ",");

// pilih level
function renderLevels() {
  const grid = $("#level-grid");
  grid.innerHTML = "";
  const unlocked = save.settings.unlockAll ? LEVEL_COUNT : save.unlocked;
  for (let n = 1; n <= LEVEL_COUNT; n++) {
    const p = levelPlan(n);
    const b = document.createElement("button");
    b.type = "button";
    b.className = "lvl" + (p.exam ? " exam" : "");
    const locked = n > unlocked;
    b.disabled = locked;
    const st = save.stars[n] || 0;
    b.innerHTML = `<b>${n}</b><small>${TEMPLATES[p.template].name}</small><i>${locked ? "🔒" : "★".repeat(st) + "☆".repeat(3 - st)}</i>`;
    b.title = `Level ${n}: ${TEMPLATES[p.template].name}`;
    b.addEventListener("click", () => startLevel(n));
    grid.append(b);
  }
  const total = Object.values(save.stars).reduce((a, b) => a + b, 0);
  $("#star-total").textContent = `${total} dari ${LEVEL_COUNT * 3} bintang`;
}

// pengaturan
function renderSettings() {
  const s = save.settings;
  $("#set-clutch").value = s.clutchRelease;
  $("#set-clutch-val").textContent = fmt(s.clutchRelease);
  $("#set-steer").value = s.steerSpeed;
  $("#set-steer-val").textContent = fmt(s.steerSpeed, 1);
  for (const k of ["antiStall", "sensors", "topRotate", "shadows", "sound", "unlockAll"]) $("#set-" + k).checked = !!s[k];
}
function bindSettings() {
  $("#set-clutch").addEventListener("input", (e) => { save.settings.clutchRelease = +e.target.value; $("#set-clutch-val").textContent = fmt(+e.target.value); applySettings(); });
  $("#set-steer").addEventListener("input", (e) => { save.settings.steerSpeed = +e.target.value; $("#set-steer-val").textContent = fmt(+e.target.value, 1); applySettings(); });
  for (const k of ["antiStall", "sensors", "topRotate", "shadows", "sound", "unlockAll"]) {
    $("#set-" + k).addEventListener("change", (e) => { save.settings[k] = e.target.checked; applySettings(); });
  }
}
function applySettings() {
  const s = save.settings;
  renderer.shadowMap.enabled = s.shadows;
  sound.setMuted(!s.sound);
  if (G.veh) Object.assign(G.veh.settings, { clutchRelease: s.clutchRelease, steerSpeed: s.steerSpeed, antiStall: s.antiStall });
  persist();
}

// ---------- level ----------
function clearWorld() {
  if (G.world) { scene.remove(G.world); disposeTree(G.world); }
  if (G.car) { scene.remove(G.car); }
  G.world = null; G.car = null;
}
function disposeTree(o) {
  o.traverse((c) => { if (c.geometry) c.geometry.dispose(); });
}

function startLevel(n) {
  sound.resume();
  clearWorld();
  const spec = carById(save.car);
  const level = buildLevel(n, spec);
  G.level = level; G.levelN = n; G.spec = spec;
  G.world = buildWorld(level);
  scene.add(G.world);
  const env = G.world.userData.env;
  scene.background = new THREE.Color(env.bg);
  scene.fog = new THREE.Fog(env.fog, 40, env.indoor ? 70 : 160);
  hemi.color.set(env.hemi[0]); hemi.groundColor.set(env.hemi[1]); hemi.intensity = env.hemi[2];
  sun.color.set(env.sun[0]); sun.intensity = env.sun[1];
  G.sunOff = new THREE.Vector3(...env.sunPos);

  const color = save.colors[spec.id] || spec.color;
  G.car = buildCar(Object.assign({}, spec, { color }), { interior: true });
  scene.add(G.car);
  G.parts = G.car.userData.parts;
  G.headlights = [];
  if (env.night) {
    for (const s of [1, -1]) {
      const sl = new THREE.SpotLight(0xfff2d8, 60, 40, 0.55, 0.5, 1.3);
      sl.position.set(s * spec.width * 0.34, 0.75, spec.length / 2);
      sl.target.position.set(s * spec.width * 0.3, 0, spec.length / 2 + 12);
      G.car.add(sl, sl.target);
      G.headlights.push(sl);
    }
    for (const h of G.parts.headLights) h.material.emissiveIntensity = 2.5;
  } else for (const h of G.parts.headLights) h.material.emissiveIntensity = 0.25;

  G.veh = new Vehicle(spec, { clutchRelease: save.settings.clutchRelease, steerSpeed: save.settings.steerSpeed, antiStall: save.settings.antiStall });
  G.veh.reset(level.start.x, level.start.z, level.start.heading);
  G.time = 0; G.started = false; G.secureT = 0; G.ended = false; G.chaseInit = false;
  G.look.yaw = 0; G.look.pitch = -0.18;
  G.broad = level.obstacles.map((o) => ({ o, r: o.shape === "circle" ? o.r : Math.hypot(o.hx, o.hz) }));
  $("#hud-level").textContent = `Level ${n} · ${level.name}${level.exam ? " (ujian)" : ""}`;
  $("#hud-goal").textContent = level.objective;
  $("#hud-par").textContent = `Target waktu ${level.par} dtk`;
  $("#hud-trans").textContent = `${spec.name} · ${transLabel(spec)}`;
  $("#gear-help").textContent = spec.trans === "MT"
    ? `Gigi: 1–${spec.gears.length}, R mundur, N netral. Tahan Q untuk kopling.`
    : "Tuas: P, R, N, 1 = D (atau Z/X naik turun). Injak rem untuk keluar dari P.";
  G.mode = "play";
  show(null);
  setCam(save.settings.camera);
  if (!save.seenHelp) { save.seenHelp = true; persist(); openHelp(true); }
  toast(spec.trans === "MT" ? "Mesin hidup di N, rem tangan ditarik. Injak kopling, masuk gigi, lepas rem tangan, lalu lepas kopling perlahan." : "Mesin hidup di P, rem tangan ditarik. Injak rem, pindah ke D atau R, lepas rem tangan.", 6);
}

function endLevel(success, reason) {
  if (G.ended) return;
  G.ended = true;
  G.mode = "result";
  const n = G.levelN;
  const t = G.time;
  $("#res-title").textContent = success ? "Parkir berhasil!" : "Gagal";
  let stars = 0;
  if (success) {
    stars = t <= G.level.par ? 3 : t <= G.level.par * 1.6 ? 2 : 1;
    save.stars[n] = Math.max(save.stars[n] || 0, stars);
    if (!save.best[n] || t < save.best[n]) save.best[n] = +t.toFixed(1);
    save.unlocked = Math.max(save.unlocked, Math.min(LEVEL_COUNT, n + 1));
    persist();
    sound.win();
  }
  $("#res-stars").textContent = success ? "★".repeat(stars) + "☆".repeat(3 - stars) : "";
  $("#res-text").textContent = success
    ? `Waktu ${fmt(t, 1)} dtk (target ${G.level.par} dtk). Rekor level ini ${fmt(save.best[n], 1)} dtk.`
    : reason;
  $("#res-next").hidden = !success || n >= LEVEL_COUNT;
  show("screen-result");
}

// ---------- kamera ----------
function setCam(c) {
  G.cam = c;
  save.settings.camera = c; persist();
  $$(".cam-btn").forEach((b) => b.classList.toggle("on", b.dataset.cam === c));
  camera.fov = c === "cabin" ? 72 : c === "top" ? 50 : 60;
  camera.near = c === "cabin" ? 0.03 : 0.1;
  camera.updateProjectionMatrix();
  camera.up.set(0, 1, 0);
  $("#cabin-hint").hidden = c !== "cabin";
  // plafon basement disembunyikan di kamera atas
  if (G.world) G.world.traverse((o) => { if (o.userData.ceiling) o.visible = c !== "top"; });
}
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
function updateCamera(dt) {
  const v = G.veh, car = G.car;
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  if (G.cam === "top") {
    if (save.settings.topRotate) camera.up.set(fx, 0, fz);
    else camera.up.set(0, 0, 1);
    camera.position.set(v.x, G.topH, v.z - 0.001);
    camera.lookAt(v.x, 0, v.z);
  } else if (G.cam === "chase") {
    const back = G.spec.length * 0.5 + 4.2;
    tmpV.set(v.x - fx * back, 2.9, v.z - fz * back);
    if (!G.chaseInit) { G.chasePos.copy(tmpV); G.chaseInit = true; }
    G.chasePos.lerp(tmpV, 1 - Math.exp(-dt * 4));
    camera.position.copy(G.chasePos);
    camera.up.set(0, 1, 0);
    camera.lookAt(v.x + fx * 1.5, 0.9, v.z + fz * 1.5);
  } else {
    const eye = G.parts.eye;
    car.updateMatrixWorld();
    tmpV.copy(eye).applyMatrix4(car.matrixWorld);
    const yaw = G.look.yaw, pitch = G.look.pitch;
    // arah pandang lokal: +Z depan, yaw positif = menoleh ke kiri
    tmpV2.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    tmpV2.applyQuaternion(car.quaternion).add(tmpV);
    camera.up.set(0, 1, 0);
    camera.position.copy(tmpV);
    camera.lookAt(tmpV2);
  }
}

// ---------- HUD ----------
const tach = $("#tach");
const tctx = tach.getContext("2d");
function drawTach(ctx, W, H, veh, opts = {}) {
  const spec = veh.spec;
  const maxR = Math.ceil((spec.redline + 1000) / 1000) * 1000;
  ctx.clearRect(0, 0, W, H);
  const cx = W / 2, cy = H * 0.58, R = Math.min(W, H * 1.6) * 0.42;
  const a0 = Math.PI * 0.8, a1 = Math.PI * 2.2;
  const ang = (r) => a0 + (a1 - a0) * Math.min(r / maxR, 1);
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.beginPath(); ctx.arc(cx, cy, R, a0, a1); ctx.stroke();
  ctx.strokeStyle = "#e5483b";
  ctx.beginPath(); ctx.arc(cx, cy, R, ang(spec.redline), a1); ctx.stroke();
  ctx.fillStyle = "#cfd6df"; ctx.font = `${Math.round(R * 0.2)}px system-ui, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (let r = 0; r <= maxR; r += 1000) {
    const a = ang(r);
    ctx.fillText(String(r / 1000), cx + Math.cos(a) * R * 0.75, cy + Math.sin(a) * R * 0.75);
  }
  const a = ang(veh.rpm);
  ctx.strokeStyle = "#ff7a3d"; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * R * 0.92, cy + Math.sin(a) * R * 0.92); ctx.stroke();
  ctx.fillStyle = "#ff7a3d"; ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
  if (opts.full) {
    ctx.fillStyle = "#fff"; ctx.font = `bold ${Math.round(R * 0.42)}px system-ui, sans-serif`;
    ctx.fillText(veh.gearLabel(), cx, cy + R * 0.45);
  }
}
function drawCluster() {
  const cl = G.parts.cluster;
  if (!cl) return;
  const ctx = cl.ctx, W = cl.canvas.width, H = cl.canvas.height, v = G.veh;
  ctx.fillStyle = "#0b0d10"; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(0, 0);
  drawTach(ctx, W * 0.5, H, v, { full: true });
  ctx.restore();
  ctx.fillStyle = "#e8edf3"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = "bold 64px system-ui, sans-serif";
  ctx.fillText(String(Math.abs(Math.round(v.kmh))), W * 0.75, H * 0.45);
  ctx.font = "22px system-ui, sans-serif";
  ctx.fillText("km/j", W * 0.75, H * 0.75);
  if (!v.running) { ctx.fillStyle = "#e5483b"; ctx.fillText("MESIN MATI", W * 0.75, H * 0.12); }
  if (v.handbrake) { ctx.fillStyle = "#e5483b"; ctx.font = "bold 26px system-ui"; ctx.fillText("(P)", W * 0.93, H * 0.88); }
  cl.tex.needsUpdate = true;
}

let toastT = 0;
function toast(text, secs = 2.5) {
  if (!text) return;
  const el = $("#toast");
  el.textContent = text;
  el.hidden = false;
  toastT = secs;
}

function sensorDistances() {
  const v = G.veh, s = G.spec;
  const fx = Math.sin(v.heading), fz = Math.cos(v.heading), lx = fz, lz = -fx;
  const hl = s.length / 2, hw = s.width / 2;
  let front = 9, rear = 9;
  for (const { o, r } of G.broad) {
    if (Math.hypot(o.x - v.x, o.z - v.z) > r + hl + 3) continue;
    for (const k of [-1, -0.5, 0, 0.5, 1]) {
      const pf = [v.x + fx * hl + lx * hw * k, v.z + fz * hl + lz * hw * k];
      const pr = [v.x - fx * hl + lx * hw * k, v.z - fz * hl + lz * hw * k];
      front = Math.min(front, distToObstacle(pf, o));
      rear = Math.min(rear, distToObstacle(pr, o));
    }
  }
  return { front, rear };
}

function setBar(el, v) { el.style.transform = `scaleY(${Math.max(0, Math.min(1, v)).toFixed(3)})`; }
function updateHUD(dt, pc, sens) {
  const v = G.veh;
  $("#hud-speed").textContent = String(Math.abs(Math.round(v.kmh)));
  $("#hud-gear").textContent = v.gearLabel();
  $("#hud-gear").classList.toggle("rev", (v.auto && v.sel === "R") || (!v.auto && v.gear === -1));
  $("#hud-rpm").textContent = `${Math.round(v.rpm / 10) * 10} rpm`;
  $("#lamp-engine").classList.toggle("on", !v.running);
  $("#lamp-hb").classList.toggle("on", v.handbrake);
  $("#hud-time").textContent = `${fmt(G.time, 1)} dtk`;
  setBar($("#ped-clutch"), v.pedals.clutch);
  setBar($("#ped-brake"), v.pedals.brake);
  setBar($("#ped-gas"), v.pedals.gas);
  $("#ped-clutch-wrap").hidden = v.auto;
  $("#steer-ind").style.transform = `rotate(${(-v.steerWheel * 252).toFixed(1)}deg)`;
  drawTach(tctx, tach.width, tach.height, v);
  // status parkir
  $("#park-corners").textContent = `${pc.inside}/4 sudut di kotak`;
  $("#park-dir").textContent = pc.dirOk ? "Arah benar" : "Arah belum benar";
  $("#park-dir").classList.toggle("bad", !pc.dirOk);
  const ps = $("#park-state");
  if (pc.ok && !v.isSecured()) ps.textContent = v.auto ? "Posisi pas! Pindah ke P atau tarik rem tangan." : "Posisi pas! Berhenti dan tarik rem tangan (Spasi).";
  else if (pc.ok) ps.textContent = "Tahan sebentar…";
  else ps.textContent = "";
  if (save.settings.sensors) {
    $("#sensors").hidden = false;
    $("#sens-front").textContent = sens.front < 3 ? `Depan ${fmt(sens.front, 2)} m` : "Depan aman";
    $("#sens-rear").textContent = sens.rear < 3 ? `Belakang ${fmt(sens.rear, 2)} m` : "Belakang aman";
    $("#sens-front").className = sens.front < 0.3 ? "crit" : sens.front < 0.8 ? "warn" : "";
    $("#sens-rear").className = sens.rear < 0.3 ? "crit" : sens.rear < 0.8 ? "warn" : "";
  } else $("#sensors").hidden = true;
}

// ---------- loop ----------
let lastT = performance.now();
const clock = { getDelta() { const n = performance.now(); const d = (n - lastT) / 1000; lastT = n; return d; } };
const STEP = 1 / 240;
let acc = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (G.mode === "play") tick(dt);
  else if (G.veh && sound.ctx) sound.engine(G.veh, dt);
  if (G.car) {
    updateCamera(dt);
    sun.position.set(G.veh.x + G.sunOff.x, G.sunOff.y, G.veh.z + G.sunOff.z);
    sun.target.position.set(G.veh.x, 0, G.veh.z);
  }
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $("#toast").hidden = true; }
  renderer.render(scene, camera);
}

function tick(dt) {
  const v = G.veh;
  const k = {
    gas: keys.KeyW || keys.ArrowUp,
    brake: keys.KeyS || keys.ArrowDown,
    left: keys.KeyA || keys.ArrowLeft,
    right: keys.KeyD || keys.ArrowRight,
    clutch: keys.KeyQ,
  };
  gamepadInput(k);
  acc += dt;
  let crashed = null;
  while (acc >= STEP) {
    acc -= STEP;
    v.controls(STEP, k);
    if (k.analog) Object.assign(v.pedals, k.analog);
    v.step(STEP);
    if (!crashed) crashed = collision();
    if (crashed) break;
  }
  if (!G.started && (Math.abs(v.v) > 0.05 || k.gas)) G.started = true;
  if (G.started) G.time += dt;
  for (const e of v.events) {
    if (e.type === "grind") sound.grind();
    if (e.type === "stall") sound.thump();
    if (e.text) toast(e.text, e.type === "stall" ? 3.5 : 2.5);
  }
  v.events.length = 0;
  updateCar(G.car, v);
  G.car.position.set(v.x, 0, v.z);
  G.car.rotation.y = v.heading;
  // sedikit ayunan badan saat mengerem/akselerasi
  G.car.rotation.x = THREE.MathUtils.clamp(-(v.driveForce / (G.spec.mass * 9.81)) * 0.02, -0.02, 0.02);

  if (crashed) {
    sound.thump();
    v.v = 0;
    endLevel(false, `Menabrak ${KIND_NAME[crashed.kind] || "rintangan"}. Coba lagi lebih pelan${G.spec.trans === "MT" ? ", injak kopling dan rem bersamaan untuk berhenti" : ""}.`);
    return;
  }
  const pts = v.corners();
  const pc = parkCheck(G.level, pts, v.heading);
  if (pc.ok && v.isSecured()) {
    G.secureT += dt;
    if (G.secureT > 0.8) endLevel(true);
  } else G.secureT = 0;

  const sens = save.settings.sensors ? sensorDistances() : { front: 9, rear: 9 };
  if (save.settings.sensors) {
    const rev = (v.auto && v.sel === "R") || (!v.auto && v.gear === -1);
    sound.sensor(rev ? sens.rear : Math.min(sens.front, Math.abs(v.v) < 0.05 ? 9 : sens.rear), dt);
  }
  sound.engine(v, dt);
  updateHUD(dt, pc, sens);
  G.lastCluster -= dt;
  if (G.cam === "cabin" && G.lastCluster <= 0) { drawCluster(); G.lastCluster = 0.1; }
}

function collision() {
  const v = G.veh;
  const pts = v.corners();
  const reach = G.spec.length / 2 + 1;
  for (const { o, r } of G.broad) {
    if (Math.abs(o.x - v.x) > r + reach || Math.abs(o.z - v.z) > r + reach) continue;
    if (hits(pts, v.heading, o)) return o;
  }
  return null;
}

// Stik game (opsional): RT gas, LT rem, stik kiri setir, LB kopling (ditahan)
function gamepadInput(k) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const p = pads && Array.from(pads).find((x) => x && x.connected);
  if (!p) return;
  const ax = p.axes[0] || 0;
  if (ax < -0.3) k.left = true;
  if (ax > 0.3) k.right = true;
  const rt = p.buttons[7] ? p.buttons[7].value : 0;
  const lt = p.buttons[6] ? p.buttons[6].value : 0;
  if (rt > 0.05 || lt > 0.05) k.analog = { gas: rt, brake: lt };
  if (p.buttons[4] && p.buttons[4].pressed) k.clutch = true;
}

// ---------- input ----------
const AUTO_ORDER = ["P", "R", "N", "D"];
window.addEventListener("keydown", (e) => {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "SELECT")) return;
  if (G.mode === "play" && ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  if (e.code === "Escape") {
    if (G.mode === "play") pause();
    else if (G.mode === "pause") resume();
    else if (!$("#screen-help").hidden && G.helpFromGame) closeHelp();
    return;
  }
  if (G.mode !== "play") return;
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  sound.resume();
  const v = G.veh;
  const c = e.code;
  if (c === "Space") v.toggleHandbrake();
  else if (c === "KeyE") v.toggleEngine();
  else if (c === "KeyC" || c === "KeyV") setCam(G.cam === "top" ? "chase" : G.cam === "chase" ? "cabin" : "top");
  else if (c === "KeyL") startLevel(G.levelN);
  else if (c === "KeyM") { save.settings.sound = !save.settings.sound; applySettings(); toast(save.settings.sound ? "Suara nyala" : "Suara mati"); }
  else if (c === "KeyH") openHelp(true);
  else if (c === "KeyO") { G.look.yaw = 0; G.look.pitch = -0.18; }
  else if (!v.auto) {
    if (/^Digit[1-6]$/.test(c)) v.selectGear(+c.slice(5));
    else if (c === "KeyR") v.selectGear(-1);
    else if (c === "KeyN" || c === "Digit0") v.selectGear(0);
  } else {
    if (c === "KeyP") v.selectAuto("P");
    else if (c === "KeyR") v.selectAuto("R");
    else if (c === "KeyN" || c === "Digit0") v.selectAuto("N");
    else if (c === "Digit1") v.selectAuto("D");
    else if (c === "KeyZ" || c === "KeyX") {
      const i = AUTO_ORDER.indexOf(v.sel) + (c === "KeyX" ? 1 : -1);
      if (i >= 0 && i < AUTO_ORDER.length) v.selectAuto(AUTO_ORDER[i]);
    }
  }
});
window.addEventListener("keyup", (e) => { keys[e.code] = false; });
window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; if (G.mode === "play") pause(); });

// mouse: seret untuk melihat di kabin, roda mouse untuk zoom
let drag = null;
canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture && canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag = { x: e.clientX, y: e.clientY };
  if (G.cam === "cabin") {
    G.look.yaw = THREE.MathUtils.clamp(G.look.yaw - dx * 0.005, -2.7, 2.7);
    G.look.pitch = THREE.MathUtils.clamp(G.look.pitch - dy * 0.005, -1.25, 0.6);
  }
});
canvas.addEventListener("pointerup", () => (drag = null));
canvas.addEventListener("pointercancel", () => (drag = null));
canvas.addEventListener("dblclick", () => { G.look.yaw = 0; G.look.pitch = -0.18; });
canvas.addEventListener("wheel", (e) => {
  if (G.cam === "top") { G.topH = THREE.MathUtils.clamp(G.topH + Math.sign(e.deltaY) * 1.5, 7, 45); e.preventDefault(); }
}, { passive: false });

// ---------- tombol ----------
function pause() { G.mode = "pause"; for (const k in keys) keys[k] = false; show("screen-pause"); }
function resume() { G.mode = "play"; clock.getDelta(); show(null); }
function openHelp(fromGame) {
  G.helpFromGame = !!fromGame;
  if (fromGame && G.mode === "play") G.mode = "pause";
  show("screen-help");
}
function closeHelp() {
  if (G.helpFromGame) resume();
  else toMenu();
}
function on(sel, fn) { const el = $(sel); if (el) el.addEventListener("click", () => { sound.click(); fn(); }); }
on("#btn-play", () => { renderLevels(); show("screen-levels"); });
on("#btn-cars", () => { const s = carById(save.car); carTab = s.trans === "MT" ? "MT" : "AUTO"; renderCars(); show("screen-cars"); });
on("#btn-settings", () => { renderSettings(); show("screen-settings"); });
on("#btn-help", () => openHelp(false));
on("#cars-done", () => { renderLevels(); show("screen-levels"); });
on("#cars-back", toMenu);
on("#levels-back", toMenu);
on("#settings-back", () => (G.mode === "pause" ? show("screen-pause") : toMenu()));
on("#help-back", closeHelp);
on("#p-resume", resume);
on("#p-restart", () => startLevel(G.levelN));
on("#p-settings", () => { renderSettings(); show("screen-settings"); });
on("#p-levels", () => { G.mode = "menu"; renderLevels(); show("screen-levels"); });
on("#p-menu", toMenu);
on("#res-next", () => startLevel(G.levelN + 1));
on("#res-retry", () => startLevel(G.levelN));
on("#res-levels", () => { G.mode = "menu"; renderLevels(); show("screen-levels"); });
on("#hud-pause", pause);
$$(".tab").forEach((t) => t.addEventListener("click", () => { carTab = t.dataset.tab; renderCars(); }));
$$(".cam-btn").forEach((b) => b.addEventListener("click", () => setCam(b.dataset.cam)));
bindSettings();

// latar menu: mobil pilihan berputar pelan
function menuBackdrop() {
  const spec = carById(save.car);
  const lvl = buildLevel(1, spec);
  G.world = buildWorld(lvl);
  scene.add(G.world);
  scene.background = new THREE.Color(0xa9cdef);
  G.car = buildCar(Object.assign({}, spec, { color: save.colors[spec.id] || spec.color }), { interior: true });
  scene.add(G.car);
  G.parts = G.car.userData.parts;
  G.veh = new Vehicle(spec);
  G.veh.reset(lvl.start.x, lvl.start.z, 0.6);
  G.spec = spec;
  G.sunOff = new THREE.Vector3(30, 50, 18);
  G.cam = "chase";
}
menuBackdrop();
toMenu();
frame();
window.__game = { G, save, startLevel, setCam, keys, endLevel };
