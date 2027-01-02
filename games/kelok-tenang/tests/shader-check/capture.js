// Menangkap semua shader yang dibuat three.js untuk game ini (lewat konteks WebGL2 tiruan),
// lalu menyimpannya ke <tmp>/kelok-shaders.json untuk dikompilasi oleh compile.py di GPU perangkat lunak (Mesa).
//   node games/kelok-tenang/tests/shader-check/capture.js
//   xvfb-run -a python3 games/kelok-tenang/tests/shader-check/compile.py /tmp/kelok-shaders.json
"use strict";
const CAPTURE = [];
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const html = fs.readFileSync(path.join(__dirname, "..", "..", "index.html"), "utf8");
const script = (id) => {
  const m = html.match(new RegExp('<script id="' + id + '">([\\s\\S]*?)</script>'));
  assert(m, "script " + id + " tidak ada");
  return m[1];
};
const idsInHtml = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
const game = script("game");
for (const m of game.matchAll(/\$\("([^"]+)"\)|on\("([^"]+)"/g)) {
  const id = m[1] || m[2];
  assert(idsInHtml.has(id), "elemen #" + id + " dipakai game.js tapi tidak ada di HTML");
}

// ---------- DOM tiruan ----------
function ctx2d() {
  const grad = { addColorStop() {} };
  return new Proxy({}, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => grad;
      if (k === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}
const elements = {};
function makeEl(tag, id) {
  const listeners = {};
  const cls = new Set();
  const el = {
    tagName: (tag || "div").toUpperCase(), id, textContent: "", style: {}, dataset: {}, children: [], width: 300, height: 150, title: "",
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => { (on === undefined ? !cls.has(c) : on) ? cls.add(c) : cls.delete(c); } },
    get className() { return [...cls].join(" "); }, set className(v) { cls.clear(); String(v).split(/\s+/).filter(Boolean).forEach((c) => cls.add(c)); },
    setAttribute() {}, appendChild(c) { this.children.push(c); allEls.push(c); return c; }, blur() {}, focus() {},
    setPointerCapture() {}, releasePointerCapture() {},
    getContext: () => ctx2d(),
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener() {},
    fire(type, ev) { (listeners[type] || []).forEach((fn) => fn(Object.assign({ preventDefault() {}, currentTarget: el, pointerId: 1 }, ev))); }
  };
  return el;
}
const allEls = [];
for (const m of html.matchAll(/<(\w+)[^>]*\sid="([^"]+)"([^>]*)>/g)) {
  const el = makeEl(m[1], m[2]);
  const dk = (m[0].match(/data-k="([^"]+)"/) || [])[1];
  if (dk) el.dataset.k = dk;
  elements[m[2]] = el; allEls.push(el);
}
const winListeners = {}, docListeners = {};
const document = {
  getElementById: (id) => elements[id] || null,
  createElement: (tag) => makeEl(tag),
  createElementNS: (ns, tag) => makeEl(tag),
  querySelectorAll: (sel) => {
    if (sel === "[data-k]") return allEls.filter((e) => e.dataset && e.dataset.k);
    if (sel === ".swatch") return allEls.filter((e) => e.classList.contains("swatch"));
    throw new Error("selector tak dikenal: " + sel);
  },
  addEventListener(t, fn) { (docListeners[t] = docListeners[t] || []).push(fn); },
  body: makeEl("body"),
  hidden: false
};

// ---------- Web Audio tiruan ----------
const audioStats = { osc: 0, badRamp: 0 };
let sandbox;
function Param(v) {
  return {
    value: v,
    setValueAtTime(x, t) { chk(x, t); this.value = x; },
    linearRampToValueAtTime(x, t) { chk(x, t); },
    exponentialRampToValueAtTime(x, t) { chk(x, t); if (!(x > 0)) audioStats.badRamp++; },
    setTargetAtTime(x, t, c) { chk(x, t); assert(c > 0); },
    cancelScheduledValues() {}
  };
}
function chk(x, t) { assert(Number.isFinite(x), "nilai audio tidak hingga: " + x); assert(Number.isFinite(t) && t >= 0, "waktu audio salah: " + t); }
function Node(extra) { return Object.assign({ connect(d) { assert(d, "connect ke undefined"); return d; }, disconnect() {} }, extra); }
class FakeAudioContext {
  constructor() { sandbox.__actx = this; this.startMs = nowMs; this.currentTime = 0; this.sampleRate = 44100; this.state = "running"; this.destination = Node({}); }
  createGain() { return Node({ gain: Param(1) }); }
  createOscillator() {
    audioStats.osc++;
    return Node({ type: "sine", frequency: Param(440), detune: Param(0), start(t) { chk(0, t || 0); this._t = t || 0; }, stop(t) { assert(t >= (this._t || 0), "stop sebelum start"); } });
  }
  createBiquadFilter() { return Node({ type: "lowpass", frequency: Param(350), Q: Param(1) }); }
  createBufferSource() { return Node({ buffer: null, loop: false, start() {}, stop() {} }); }
  createBuffer(ch, len) { assert(len > 0 && Number.isInteger(len), "panjang buffer salah: " + len); const d = []; for (let i = 0; i < ch; i++) d.push(new Float32Array(len)); return { getChannelData: (i) => d[i] }; }
  createConvolver() { return Node({ buffer: null }); }
  createDynamicsCompressor() { return Node({}); }
  suspend() { this.state = "suspended"; }
  resume() { this.state = "running"; }
}

// ---------- jendela & renderer tiruan ----------
let nowMs = 0;
const store = {};
let renders = 0;
sandbox = {
  console, Math, Date, JSON, Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Uint8ClampedArray,
  ArrayBuffer, DataView, Map, Set, WeakMap, WeakSet, Proxy, Reflect, Symbol, Promise, Error, TypeError, RangeError, Array, Object, Number, String, Boolean, parseInt, parseFloat, isNaN, isFinite,
  document,
  navigator: { maxTouchPoints: 0, userAgent: "node" },
  innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
  performance: { now: () => Number(process.hrtime.bigint()) / 1e6 },
  requestAnimationFrame: () => 0,
  setTimeout: (fn) => { pending.push(fn); return pending.length; }, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
  addEventListener(t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); },
  AudioContext: FakeAudioContext,
  __KELOK_TEST__: {
    seed: 4242,
    renderer: (canvas) => {
      const consts = {}; let nextC = 0x8000;
      const shaderSrc = new Map();
      const gl = new Proxy({}, {
        get(t, k) {
          if (k in t) return t[k];
          if (typeof k === "string" && /^[A-Z0-9_]+$/.test(k)) { if (!(k in consts)) consts[k] = nextC++; return consts[k]; }
          return () => ({});
        }
      });
      const P = (name) => gl[name];
      Object.assign(gl, {
        canvas, drawingBufferWidth: 1280, drawingBufferHeight: 720,
        getParameter(p) {
          const name = Object.keys(consts).find((n) => consts[n] === p) || "";
          if (name === "VERSION") return "WebGL 2.0";
          if (name === "SHADING_LANGUAGE_VERSION") return "WebGL GLSL ES 3.00";
          if (name === "VIEWPORT" || name === "SCISSOR_BOX") return new Int32Array([0, 0, 1280, 720]);
          if (name === "MAX_SAMPLES") return 4;
          if (/MAX_/.test(name)) return 4096;
          if (name === "MAX_TEXTURE_IMAGE_UNITS") return 16;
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
        getUniformBlockIndex() { return 0; }, getError() { return 0; }, fenceSync() { return {}; }, clientWaitSync() { return gl.ALREADY_SIGNALED; }
      });
      canvas.getContext = () => gl;
      canvas.addEventListener = () => {};
      const r = new sandbox.THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
      return r;
    },
  }
};
const pending = [];
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(script("core"), sandbox, { filename: "core.js" });
vm.runInContext(script("three"), sandbox, { filename: "three.js" });
vm.runInContext(script("game"), sandbox, { filename: "game.js" });
const H = sandbox.__KELOK_TEST__.hooks;
assert(H, "hook uji tidak terpasang");
assert(H.tiles.size > 0, "tidak ada ubin medan di awal");
assert(H.chunks.size > 0, "tidak ada potongan jalan di awal");

const key = (type, code) => (winListeners[type] || []).forEach((fn) => fn({ code, repeat: false, preventDefault() {} }));
const frameMs = [], spikes = [];
function run(seconds) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    nowMs += 1000 / 60;
    if (sandbox.__actx) sandbox.__actx.currentTime = (nowMs - sandbox.__actx.startMs) / 1000;
    const tf = process.hrtime.bigint();
    H.frame(nowMs);
    const ms = Number(process.hrtime.bigint() - tf) / 1e6;
    frameMs.push(ms);
    if (ms > 60 && frameMs.length > 200) spikes.push(frameMs.length + ":" + ms.toFixed(0));
    while (pending.length) pending.shift()();
  }
}
// menu (mode pamer) berjalan sendiri
run(3);
assert(H.car.s > 30, "mobil tidak bergerak di belakang menu");
// mulai lewat tombol
elements.start.fire("click");
assert(H.state.started, "permainan tidak mulai");
assert(H.audio.ready, "audio tidak dinyalakan saat mulai");
// gas manual
key("keydown", "ArrowUp"); run(6); key("keyup", "ArrowUp");
assert(H.car.v > 12, "gas tidak menambah kecepatan: " + H.car.v);
// setir kiri-kanan
key("keydown", "ArrowLeft"); run(1); key("keyup", "ArrowLeft");
key("keydown", "ArrowRight"); run(1); key("keyup", "ArrowRight");
// cruise & ganti-ganti
key("keydown", "Space"); key("keyup", "Space");
assert(H.car.cruise, "cruise tidak menyala");
key("keydown", "ArrowUp"); key("keyup", "ArrowUp");
const cv = H.car.cruiseV;
for (const c of ["KeyR", "KeyR", "KeyR", "KeyR", "KeyR", "KeyP", "KeyV", "KeyV", "KeyV", "KeyM", "KeyM", "KeyH", "KeyH"]) { key("keydown", c); key("keyup", c); run(0.2); }
// tombol layar
for (const id of ["btnRadio", "btnPaint", "btnCam", "btnSound", "btnSound"]) elements[id].fire("click");
elements.tLeft.fire("pointerdown"); run(0.5); elements.tLeft.fire("pointerup");
elements.tGas.fire("pointerdown"); elements.tGas.fire("pointerup");
assert(H.car.cruiseV > cv, "tombol gas tidak menaikkan cruise");
// jeda & lanjut
elements.btnMenu.fire("click"); const sP = H.car.s; run(1); assert.strictEqual(H.car.s, sP, "mobil bergerak saat jeda");
key("keydown", "Escape");
assert(!H.state.paused, "Esc tidak melanjutkan");

run(5);
// kualitas: tombol menu, tombol G, mode Hemat, lalu mode aman shader
const q0 = H.quality;
elements.quality.fire("click");
key("keydown", "KeyG"); key("keyup", "KeyG");
run(2);
for (let i = 0; i < 4 && H.quality !== 0; i++) { key("keydown", "KeyG"); key("keyup", "KeyG"); }
assert.strictEqual(H.quality, 0, "tidak bisa pindah ke Hemat");
assert(/Hemat/.test(elements.quality.textContent), "label kualitas tidak berubah: " + elements.quality.textContent);
const rBefore = renders; run(20);

key("keydown", "KeyG"); key("keyup", "KeyG"); run(2);
H.enterSafeShaders(); run(20);
assert(!H.car.offroad, "mobil keluar jalan setelah mode aman");
const sorted = frameMs.slice(200).sort((a, b) => a - b);
console.log("waktu CPU per bingkai (node): median", sorted[sorted.length >> 1].toFixed(2), "ms | p99", sorted[Math.floor(sorted.length * 0.99)].toFixed(1), "ms | maks", sorted[sorted.length - 1].toFixed(1), "ms");
console.log("lonjakan >60ms:", spikes.length, spikes.slice(0, 40).join(" "));
const T = sandbox.__KELOK_TEST__;
const st = (a) => { if (!a || !a.length) return "-"; const b = a.slice().sort((x, y) => x - y); return "n" + b.length + " med " + b[b.length >> 1].toFixed(1) + " maks " + b[b.length - 1].toFixed(1); };
console.log("langkah potongan jalan:", st(T.tChunk), "| langkah ubin:", st(T.tTile),);
console.log("kualitas awal", q0, "| label akhir", elements.quality.textContent, "| ubin", H.tiles.size);
const uniq = new Map();
for (let i = 0; i + 1 < CAPTURE.length; i += 2) { const v = CAPTURE[i], f = CAPTURE[i + 1]; if (v.type !== "vertex" || f.type !== "fragment") { i--; continue; } uniq.set(v.code + "\n@@\n" + f.code, { v: v.code, f: f.code }); }
fs.writeFileSync(path.join(require("os").tmpdir(), "kelok-shaders.json"), JSON.stringify([...uniq.values()]));
console.log("program unik:", uniq.size, "dari", CAPTURE.length, "shader");
