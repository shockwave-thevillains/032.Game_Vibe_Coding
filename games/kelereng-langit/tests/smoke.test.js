// Uji asap index.html di node: DOM, WebGL2, dan Web Audio tiruan.
//   node games/kelereng-langit/tests/smoke.test.js
// Menjalankan menu (demo bot), level 1 sampai selesai dengan bot lewat keyboard tiruan, tuas sentuh, lompat, jeda, kualitas,
// mode aman, layar hasil, lalu menyimpan semua shader ke <tmp>/kelereng-shaders.json untuk shader-check/compile.py.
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
    tagName: (tag || "div").toUpperCase(), id, textContent: "", _html: "", get innerHTML() { return this._html; }, set innerHTML(v) { this._html = v; this.children.length = 0; }, style: {}, dataset: {}, children: [], width: 300, height: 150,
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
for (const id of Object.keys(elements)) { elements[id].querySelector = () => null; }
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
  __KELERENG_TEST__: {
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
console.log("muat + bangun level (node):", Date.now() - tLoad, "ms");
const H = sandbox.__KELERENG_TEST__.hooks;
assert(H, "hook uji tidak terpasang");
const C = sandbox.KELERENG;

let nowMs = 0;
const frameMs = [];
function run(seconds, each) {
  const n = Math.round(seconds * 60);
  for (let i = 0; i < n; i++) {
    nowMs += 1000 / 60;
    if (sandbox.__actx) sandbox.__actx.currentTime = nowMs / 1000;
    if (each) each();
    const t = process.hrtime.bigint();
    H.frame(nowMs);
    frameMs.push(Number(process.hrtime.bigint() - t) / 1e6);
    while (pending.length) pending.shift()();
  }
}
const key = (type, code) => (winListeners[type] || []).forEach((fn) => fn({ code, repeat: false, preventDefault() {} }));

// menu: kelereng demo bergerak sendiri
const p0 = H.W.ball.p.slice();
run(4);
assert(Math.hypot(H.W.ball.p[0] - p0[0], H.W.ball.p[2] - p0[2]) > 5, "demo di belakang menu tidak bergerak");
assert(draws > 0, "tidak ada yang digambar");
assert(!H.safe, "masuk mode aman tanpa alasan");
assert(elements.lvGrid.children.length === C.LEVELS.length, "kisi level tidak lengkap");

// mulai level 1
elements.play.fire("click");
assert.strictEqual(H.state.mode, "play", "permainan tidak mulai");
assert(H.audio.ready, "audio tidak menyala saat mulai");
assert(elements.hud.classList.contains("on"), "HUD tidak tampil");
run(1.6); // tunggu kamera pembuka
// keyboard: W menggelinding ke depan (arah kamera)
const W0 = H.W; const f0 = C.fwd(H.cam.yaw);
let a = W0.ball.p.slice();
key("keydown", "KeyW"); run(0.8); key("keyup", "KeyW");
let d = [H.W.ball.p[0] - a[0], H.W.ball.p[2] - a[2]];
assert(d[0] * f0[0] + d[1] * f0[2] > 1.5, "W tidak menggelinding ke depan: " + JSON.stringify(d));
assert(H.W.started && H.W.run > 0, "waktu tidak berjalan sesudah bergerak");
// lompat dengan spasi
let ymax = 0; const y0 = H.W.ball.p[1];
key("keydown", "Space"); run(0.1); key("keyup", "Space");
run(0.5, () => { ymax = Math.max(ymax, H.W.ball.p[1]); });
assert(ymax - y0 > 0.8, "spasi tidak melompat: " + (ymax - y0));
// tuas sentuh: geser ke kanan layar -> bergerak ke kanan kamera
run(1.2);
a = H.W.ball.p.slice(); const f1 = C.fwd(H.cam.yaw), r1 = [-f1[2], f1[0]];
elements.pad.fire("pointerdown", { clientX: 300, clientY: 400 });
elements.pad.fire("pointermove", { clientX: 370, clientY: 400 });
assert(H.joy.on, "tuas tidak aktif");
run(0.5);
elements.pad.fire("pointerup", {});
assert(!H.joy.on, "tuas tidak lepas");
d = [H.W.ball.p[0] - a[0], H.W.ball.p[2] - a[2]];
assert(d[0] * r1[0] + d[1] * r1[1] > 0.4, "geser kanan tidak ke kanan: " + JSON.stringify(d));
// tombol lompat di layar
elements.jumpBtn.fire("pointerdown", {}); run(0.05); elements.jumpBtn.fire("pointerup", {});
assert(H.W.ball.lastJump > 0, "tombol lompat tidak bekerja");

// jeda
elements.btnPause.fire("click");
assert(H.state.paused && elements.pause.classList.contains("on"), "jeda tidak tampil");
const tp = H.W.run; run(1); assert.strictEqual(H.W.run, tp, "waktu berjalan saat jeda");
key("keydown", "Escape"); key("keyup", "Escape");
assert(!H.state.paused, "Esc tidak melanjutkan");

// ulang lalu selesaikan level dengan bot yang "menekan" tuas
key("keydown", "KeyR"); key("keyup", "KeyR");
assert(H.W.run === 0 && H.W.falls === 0, "R tidak mengulang level");
run(1.5);
function botPlay(maxS) {
  const n = Math.round(maxS * 60);
  for (let i = 0; i < n && H.state.mode === "play"; i++) {
    const inp = C.botInput(H.W);
    // dunia -> layar menurut kamera
    const f = C.fwd(H.cam.yaw), r = [-f[2], f[0]];
    const ix = inp.x * r[0] + inp.z * r[1], iy = inp.x * f[0] + inp.z * f[2];
    H.joy.on = true; H.joy.x0 = 0; H.joy.y0 = 0; H.joy.x = ix * 56; H.joy.y = -iy * 56;
    if (inp.jump) { key("keydown", "Space"); run(1 / 60); key("keyup", "Space"); } else run(1 / 60);
  }
  H.joy.on = false;
}
botPlay(60);
assert.strictEqual(H.state.mode, "result", "level 1 tidak selesai lewat masukan: " + H.state.mode + " waktu " + H.W.run.toFixed(1) + " jatuh " + H.W.falls);
assert(elements.result.classList.contains("on"), "layar hasil tidak tampil");
console.log("level 1 lewat masukan:", elements.resTime.textContent, "dtk, permata", elements.resGems.textContent, "jatuh", elements.resFalls.textContent, "|", elements.resGoals.textContent);
const sv = JSON.parse(store.kelerengLangit);
assert(sv.unlocked >= 2 && sv.best["0"], "kemajuan tidak tersimpan");
assert(store.kelerengGhost0, "bayangan rekor tidak tersimpan");

// level berikut, lalu kembali ke menu
elements.next.fire("click");
assert.strictEqual(H.state.mode, "play"); assert.strictEqual(H.LV.index, 1, "tombol level berikut salah");
run(2);
elements.btnPause.fire("click"); elements.toMenu.fire("click");
assert.strictEqual(H.state.mode, "menu"); run(1);

// tiap level bisa dibangun dan digambar (juga tema senja dan malam)
H.save().unlocked = C.LEVELS.length;
for (let i = 0; i < C.LEVELS.length; i++) {
  const b0 = Date.now();
  H.startLevel(i);
  assert.strictEqual(H.LV.index, i, "level " + i + " tidak termuat");
  run(0.5);
  for (const k of ["x", "y", "z"]) assert(Number.isFinite(H.camera.position[k]), "kamera tidak hingga");
  if (i % 4 === 0 || i === 11) console.log("  level", i + 1, H.LV.name, "bangun+0,5 dtk:", Date.now() - b0, "ms, mesh", H.scene.children.length);
}
// kualitas: putar semua pilihan
for (let i = 0; i < 4; i++) { elements.quality.fire("click"); run(0.3); }
assert(/Otomatis/.test(elements.quality.textContent), "putaran kualitas tidak kembali ke Otomatis: " + elements.quality.textContent);
key("keydown", "KeyG"); key("keyup", "KeyG");
assert.strictEqual(H.quality, 0, "G tidak memilih Hemat");
run(1);
key("keydown", "KeyG"); key("keyup", "KeyG"); key("keydown", "KeyG"); key("keyup", "KeyG");
assert.strictEqual(H.quality, 2, "G tidak memilih Tinggi");
// suara
key("keydown", "KeyM"); key("keyup", "KeyM"); assert(H.audio.muted, "M tidak mematikan suara");
elements.btnSound.fire("click"); assert(!H.audio.muted, "tombol suara tidak menyalakan");
elements.music.fire("click"); assert(!H.audio.music, "tombol musik tidak mematikan musik");
elements.music.fire("click");
// kulit kelereng terkunci
elements.skins.children[5].fire("click");
assert(/bintang/.test(elements.skinName.textContent), "kulit terkunci tidak memberi keterangan");

// mode aman
H.startLevel(0); run(1);
H.enterSafe(); run(2);
assert(H.safe, "mode aman tidak aktif");

const sorted = frameMs.slice(60).sort((x, y) => x - y);
console.log("waktu CPU per bingkai (node, renderer tiruan): median", sorted[sorted.length >> 1].toFixed(2), "ms | p99", sorted[Math.floor(sorted.length * 0.99)].toFixed(1), "ms | maks", sorted[sorted.length - 1].toFixed(1), "ms");
console.log("osilator dibuat:", audioStats.osc, "| draw call total", draws);

const uniq = new Map();
for (let i = 0; i + 1 < CAPTURE.length; i += 2) {
  const v = CAPTURE[i], f = CAPTURE[i + 1];
  if (v.type !== "vertex" || f.type !== "fragment") { i--; continue; }
  uniq.set(v.code + "\n@@\n" + f.code, { v: v.code, f: f.code });
}
const out = path.join(os.tmpdir(), "kelereng-shaders.json");
fs.writeFileSync(out, JSON.stringify([...uniq.values()]));
console.log("program shader unik:", uniq.size, "->", out);
console.log("LULUS");
