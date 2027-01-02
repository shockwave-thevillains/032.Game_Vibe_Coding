// Uji asap index.html di node: DOM, WebGL2, dan Web Audio tiruan.
//   node games/si-beliung/tests/smoke.test.js
// Menjalankan menu (demo), satu putaran penuh dengan keyboard dan tuas sentuh, jeda, kualitas, mode aman,
// layar hasil, lalu menyimpan semua shader ke <tmp>/beliung-shaders.json untuk shader-check/compile.py.
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const os = require("os");
const assert = require("assert");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const script = (id) => {
  const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'));
  assert(m, "script " + id + " tidak ada");
  return m[1];
};
const idsInHtml = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const game = script("game");
for (const m of game.matchAll(/\$\("([^"]+)"\)/g)) assert(idsInHtml.has(m[1]), "elemen #" + m[1] + " dipakai game.js tapi tidak ada di HTML");

// ---------- DOM tiruan ----------
const elements = {};
function makeEl(tag, id) {
  const listeners = {};
  const cls = new Set();
  const el = {
    tagName: (tag || "div").toUpperCase(), id, textContent: "", innerHTML: "", style: {}, dataset: {}, children: [], width: 300, height: 150,
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => { (on === undefined ? !cls.has(c) : on) ? cls.add(c) : cls.delete(c); } },
    get className() { return [...cls].join(" "); }, set className(v) { cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
    setAttribute() {}, appendChild(c) { this.children.push(c); return c; }, blur() {}, focus() {},
    setPointerCapture() {}, releasePointerCapture() {},
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
    fire(type, ev) { (listeners[type] || []).forEach((fn) => fn(Object.assign({ preventDefault() {}, currentTarget: el, pointerId: 1, clientX: 0, clientY: 0 }, ev))); }
  };
  return el;
}
for (const m of html.matchAll(/<(\w+)[^>]*\sid="([^"]+)"[^>]*>/g)) elements[m[2]] = makeEl(m[1], m[2]);
for (const id of ["menu"]) elements[id].classList.add("on");
const winListeners = {}, docListeners = {};
const document = {
  getElementById: (id) => elements[id] || null,
  createElement: (tag) => makeEl(tag),
  addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
  body: makeEl("body"),
  hidden: false
};

// ---------- Web Audio tiruan ----------
const audioStats = { osc: 0 };
function chk(x, t) { assert(Number.isFinite(x), "nilai audio tidak hingga: " + x); assert(Number.isFinite(t) && t >= 0, "waktu audio salah: " + t); }
function Param(v) {
  return {
    value: v,
    setValueAtTime(x, t) { chk(x, t); this.value = x; },
    linearRampToValueAtTime(x, t) { chk(x, t); },
    exponentialRampToValueAtTime(x, t) { chk(x, t); assert(x > 0, "ramp eksponensial ke " + x); },
    setTargetAtTime(x, t, c) { chk(x, t); assert(c > 0); },
    cancelScheduledValues() {}
  };
}
function Node(extra) { return Object.assign({ connect(d) { assert(d, "connect ke undefined"); return d; }, disconnect() {} }, extra); }
let sandbox;
class FakeAudioContext {
  constructor() { sandbox.__actx = this; this.currentTime = 0; this.sampleRate = 44100; this.state = "running"; this.destination = Node({}); }
  createGain() { return Node({ gain: Param(1) }); }
  createOscillator() { audioStats.osc++; return Node({ type: "sine", frequency: Param(440), start(t) { chk(0, t || 0); this._t = t || 0; }, stop(t) { assert(t >= (this._t || 0), "stop sebelum start"); } }); }
  createBiquadFilter() { return Node({ type: "lowpass", frequency: Param(350), Q: Param(1) }); }
  createBufferSource() { return Node({ buffer: null, loop: false, start() {}, stop() {} }); }
  createBuffer(ch, len) { assert(len > 0 && Number.isInteger(len), "panjang buffer salah: " + len); const d = []; for (let i = 0; i < ch; i++) d.push(new Float32Array(len)); return { getChannelData: (i) => d[i] }; }
  createDynamicsCompressor() { return Node({}); }
  resume() { this.state = "running"; }
}

// ---------- WebGL2 tiruan (menangkap shader) ----------
const CAPTURE = [];
let draws = 0;
const store = {};
const pending = [];
sandbox = {
  console, Math, Date, JSON, Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Uint8ClampedArray,
  ArrayBuffer, DataView, Map, Set, WeakMap, WeakSet, Proxy, Reflect, Symbol, Promise, Error, TypeError, RangeError, Array, Object, Number, String, Boolean, parseInt, parseFloat, isNaN, isFinite,
  document,
  navigator: { maxTouchPoints: 0, userAgent: "node" },
  innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
  performance: { now: () => Number(process.hrtime.bigint()) / 1e6 },
  requestAnimationFrame: () => 0,
  setTimeout: (fn) => { pending.push(fn); return pending.length; }, clearTimeout() {},
  addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
  AudioContext: FakeAudioContext,
  __BELIUNG_TEST__: {
    seed: 777,
    renderer: (canvas) => {
      const consts = {}; let nextC = 0x8000;
      const gl = new Proxy({}, {
        get(t, k) {
          if (k in t) return t[k];
          if (typeof k === "string" && /^[A-Z0-9_]+$/.test(k)) { if (!(k in consts)) consts[k] = nextC++; return consts[k]; }
          return () => ({});
        }
      });
      Object.assign(gl, {
        canvas, drawingBufferWidth: 1280, drawingBufferHeight: 720,
        getParameter(p) {
          const name = Object.keys(consts).find((n) => consts[n] === p) || "";
          if (name === "VERSION") return "WebGL 2.0";
          if (name === "SHADING_LANGUAGE_VERSION") return "WebGL GLSL ES 3.00";
          if (name === "VIEWPORT" || name === "SCISSOR_BOX") return new Int32Array([0, 0, 1280, 720]);
          if (name === "MAX_SAMPLES") return 4;
          if (name === "MAX_TEXTURE_IMAGE_UNITS") return 16;
          if (/MAX_/.test(name)) return 4096;
          return 0;
        },
        getExtension(n) { return /color_buffer|texture_float_linear|EXT_texture_filter_anisotropic/.test(n) ? {} : null; }, getSupportedExtensions() { return []; },
        getContextAttributes() { return { alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false }; },
        isContextLost() { return false; },
        getShaderPrecisionFormat() { return { precision: 23, rangeMin: 127, rangeMax: 127 }; },
        createShader(type) { return { type }; },
        shaderSource(s, code) { s.code = code; },
        compileShader(s) { CAPTURE.push({ type: s.type === gl.VERTEX_SHADER ? "vertex" : "fragment", code: s.code }); },
        getShaderParameter() { return true; }, getProgramParameter(p, k) { return k === gl.LINK_STATUS || k === gl.COMPLETION_STATUS_KHR ? true : 0; },
        getShaderInfoLog() { return ""; }, getProgramInfoLog() { return ""; }, getShaderSource(s) { return s.code; },
        checkFramebufferStatus() { return gl.FRAMEBUFFER_COMPLETE; },
        getUniformLocation() { return {}; }, getAttribLocation() { return -1; }, getActiveUniform() { return null; }, getActiveAttrib() { return null; },
        getUniformBlockIndex() { return 0; }, getError() { return 0; }, fenceSync() { return {}; }, clientWaitSync() { return gl.ALREADY_SIGNALED; },
        drawArrays() { draws++; }, drawElements() { draws++; }, drawArraysInstanced() { draws++; }, drawElementsInstanced() { draws++; }
      });
      canvas.getContext = () => gl;
      return new sandbox.THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
    }
  }
};
sandbox.window = sandbox; sandbox.self = sandbox; sandbox.globalThis = sandbox;
vm.createContext(sandbox);
const tLoad = Date.now();
vm.runInContext(script("core"), sandbox, { filename: "core.js" });
vm.runInContext(script("three"), sandbox, { filename: "three.js" });
vm.runInContext(script("game"), sandbox, { filename: "game.js" });
console.log("muat + bangun dunia + lukis tanah (node):", Date.now() - tLoad, "ms");
const H = sandbox.__BELIUNG_TEST__.hooks;
assert(H, "hook uji tidak terpasang");

let nowMs = 0;
const frameMs = [];
function run(seconds) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    nowMs += 1000 / 60;
    if (sandbox.__actx) sandbox.__actx.currentTime = nowMs / 1000;
    const t = process.hrtime.bigint();
    H.frame(nowMs);
    frameMs.push(Number(process.hrtime.bigint() - t) / 1e6);
    while (pending.length) pending.shift()();
  }
}
const key = (type, code) => (winListeners[type] || []).forEach((fn) => fn({ code, repeat: false, preventDefault() {} }));

// menu: puting beliung bergerak sendiri
const p0 = { x: H.world.player.x, z: H.world.player.z };
run(4);
assert(Math.hypot(H.world.player.x - p0.x, H.world.player.z - p0.z) > 3, "demo di belakang menu tidak bergerak");
assert(draws > 0, "tidak ada yang digambar");
assert(!H.safe, "masuk mode aman tanpa alasan");

// mulai
elements.play.fire("click");
assert.strictEqual(H.state.mode, "play", "permainan tidak mulai");
assert(H.audio.ready, "audio tidak menyala saat mulai");
assert(elements.hud.classList.contains("on"), "HUD tidak tampil");
const P = () => H.world.player;
// pindahkan pemain ke tempat lapang supaya uji arah tidak terhalang rumah
const spotRand = sandbox.BELIUNG.mulberry(5);
function clearSpot() {
  for (let t = 0; t < 4000; t++) {
    const x = (spotRand() - 0.5) * 220, z = (spotRand() - 0.5) * 220;
    if (sandbox.BELIUNG.coastDist(H.world.coast, x, z) > -30) continue;
    if (H.world.blockers.every((o) => Math.hypot(o.x - x, o.z - z) > o.k.br + 7)) { P().x = x; P().z = z; P().vx = 0; P().vz = 0; return; }
  }
  throw new Error("tidak ada tempat lapang");
}
// keyboard: W bergerak menjauhi kamera (arah -x,-z pada yaw 45 derajat)
clearSpot();
let a = { x: P().x, z: P().z };
key("keydown", "KeyW"); run(1); key("keyup", "KeyW");
assert(P().x < a.x - 2 && P().z < a.z - 2, "W tidak bergerak ke arah layar atas: " + JSON.stringify([a, P().x, P().z]));
// tuas sentuh: geser ke kanan layar
clearSpot();
a = { x: P().x, z: P().z };
elements.pad.fire("pointerdown", { clientX: 300, clientY: 300 });
elements.pad.fire("pointermove", { clientX: 380, clientY: 300 });
assert(H.joy.on, "tuas tidak aktif");
run(1);
elements.pad.fire("pointerup", {});
assert(!H.joy.on, "tuas tidak lepas");
const moved = { x: P().x - a.x, z: P().z - a.z };
assert(moved.x > 2 && moved.z < -2, "geser kanan tidak ke arah kanan layar: " + JSON.stringify(moved));

// bot sederhana memakai tuas: kejar benda terdekat yang bisa disedot
function botFor(seconds) {
  const C = sandbox.BELIUNG;
  const n = Math.round(seconds * 2);
  for (let i = 0; i < n && H.state.mode === "play"; i++) {
    const p = P();
    let best = null, bv = 0;
    C.forNear(H.world, p.x, p.z, 30 + p.r * 2, (o) => { if (!C.canEat(p, o)) return; const d = Math.hypot(o.x - p.x, o.z - p.z); const v = (o.s * o.s + 0.02) / (d + 4); if (v > bv) { bv = v; best = o; } });
    const tx = best ? best.x : -p.x, tz = best ? best.z : -p.z;
    // arah dunia -> layar (kebalikan inputVec)
    const dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz) || 1;
    const Y = Math.PI / 4, ix = (dx * Math.cos(Y) - dz * Math.sin(Y)) / l, iy = (-dx * Math.sin(Y) - dz * Math.cos(Y)) / l;
    H.joy.on = true; H.joy.x0 = 0; H.joy.y0 = 0; H.joy.x = ix * 60; H.joy.y = -iy * 60;
    run(0.5);
  }
  H.joy.on = false;
}
botFor(40);
const rMid = P().r;
assert(rMid > 1.2, "pemain tidak tumbuh dalam 40 detik: " + rMid);
assert(P().eaten > 20, "terlalu sedikit benda tersedot: " + P().eaten);

// jeda
elements.btnPause.fire("click");
assert(H.state.paused && elements.pause.classList.contains("on"), "jeda tidak tampil");
const lp = H.world.left; run(2); assert.strictEqual(H.world.left, lp, "waktu berjalan saat jeda");
key("keydown", "Escape"); key("keyup", "Escape");
assert(!H.state.paused, "Esc tidak melanjutkan");

// kualitas: putar semua pilihan
const q0 = H.quality;
for (let i = 0; i < 4; i++) { elements.quality.fire("click"); run(0.3); }
assert(/Otomatis/.test(elements.quality.textContent), "putaran kualitas tidak kembali ke Otomatis: " + elements.quality.textContent);
key("keydown", "KeyG"); key("keyup", "KeyG");
assert.strictEqual(H.quality, 0, "G tidak memilih Hemat");
run(3);
key("keydown", "KeyG"); key("keyup", "KeyG"); key("keydown", "KeyG"); key("keyup", "KeyG");
assert.strictEqual(H.quality, 2, "G tidak memilih Tinggi");
// suara
key("keydown", "KeyM"); key("keyup", "KeyM"); assert(H.audio.muted, "M tidak mematikan suara");
elements.btnSound.fire("click"); assert(!H.audio.muted, "tombol suara tidak menyalakan");

// sisa putaran
botFor(200);
assert.strictEqual(H.state.mode, "result", "putaran tidak berakhir: " + H.state.mode + " sisa " + H.world.left);
assert(elements.result.classList.contains("on"), "layar hasil tidak tampil");
const rEnd = P().r;
console.log("ukuran pemain: 40 dtk", rMid.toFixed(2), "m | akhir", rEnd.toFixed(2), "m | disedot", P().eaten, "| terbesar", elements.resBig.textContent, "|", elements.resRank.textContent);
console.log("saingan akhir:", H.world.tornadoes.slice(1).map((T) => T.name + " " + T.r.toFixed(1)).join(", "));
assert(rEnd > 5, "ukuran akhir terlalu kecil: " + rEnd);
assert(store.beliungBest, "rekor tidak tersimpan");
for (const T of H.world.tornadoes) for (const k of ["x", "z", "r", "vx", "vz"]) assert(Number.isFinite(T[k]), "nilai tidak hingga " + k);

// main lagi lalu ke menu
elements.again.fire("click");
assert.strictEqual(H.state.mode, "play");
assert(H.world.player.r < 0.5 && H.world.left > 149, "main lagi tidak mengulang dunia");
run(2);
elements.btnPause.fire("click"); elements.toMenu.fire("click");
assert.strictEqual(H.state.mode, "menu"); run(1);

// mode aman
H.enterSafe(); run(2);
assert(H.safe, "mode aman tidak aktif");
elements.play.fire("click"); run(2);

const sorted = frameMs.slice(60).sort((x, y) => x - y);
console.log("waktu CPU per bingkai (node, renderer tiruan): median", sorted[sorted.length >> 1].toFixed(2), "ms | p99", sorted[Math.floor(sorted.length * 0.99)].toFixed(1), "ms | maks", sorted[sorted.length - 1].toFixed(1), "ms");
console.log("osilator dibuat:", audioStats.osc, "| draw call terakhir kira-kira", draws, "total");

const uniq = new Map();
for (let i = 0; i + 1 < CAPTURE.length; i += 2) {
  const v = CAPTURE[i], f = CAPTURE[i + 1];
  if (v.type !== "vertex" || f.type !== "fragment") { i--; continue; }
  uniq.set(v.code + "\n@@\n" + f.code, { v: v.code, f: f.code });
}
const out = path.join(os.tmpdir(), "beliung-shaders.json");
fs.writeFileSync(out, JSON.stringify([...uniq.values()]));
console.log("program shader unik:", uniq.size, "->", out);
console.log("LULUS");
