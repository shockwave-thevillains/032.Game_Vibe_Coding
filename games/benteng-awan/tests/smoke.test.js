// Uji asap index.html di node: DOM, WebGL2, dan Web Audio tiruan.
//   node games/benteng-awan/tests/smoke.test.js
// Menjalankan menu (demo bot), satu kampanye Pulau Embun penuh lewat ketukan dan tombol, kamera geser/cubit,
// jeda, kualitas, mode aman, tanpa batas, lalu menyimpan semua shader ke <tmp>/benteng-shaders.json untuk shader-check/compile.py.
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
    setAttribute() {}, appendChild(c) { this.children.push(c); return c; }, blur() {}, focus() {}, offsetWidth: 100,
    querySelector(sel) { this._q = this._q || {}; return this._q[sel] || (this._q[sel] = makeEl('span')); },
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
  __BA_TEST__: {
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
console.log("muat + bangun pulau + lukis tanah (node):", Date.now() - tLoad, "ms");
const H = sandbox.__BA_TEST__.hooks;
assert(H, "hook uji tidak terpasang");
const BA = sandbox.BA;

let nowMs = 0;
const frameMs = [];
let maxAlive = 0;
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
    if (H.G) maxAlive = Math.max(maxAlive, BA.aliveCount(H.G));
  }
}
const key = (type, code) => (winListeners[type] || []).forEach((fn) => fn({ code, repeat: false, preventDefault() {} }));
const tap = (x, y) => { elements.pad.fire("pointerdown", { clientX: x, clientY: y, pointerId: 7 }); elements.pad.fire("pointerup", { clientX: x, clientY: y, pointerId: 7 }); };

// menu: demo bot bermain sendiri di belakang menu
run(25);
assert(H.G.demo, "menu tidak memakai permainan demo");
assert(H.G.towers.length >= 2, "bot demo tidak membangun menara");
assert(H.G.wave >= 1, "demo tidak memulai gelombang");
assert(draws > 0, "tidak ada yang digambar");
assert(!H.safe, "masuk mode aman tanpa alasan");
assert(elements.islands.children.length === 3, "kartu pulau tidak tampil");

// pulau terkunci tidak bisa dipilih
elements.islands.children[2].fire("click");
assert.strictEqual(H.state.islSel, 0, "pulau terkunci bisa dipilih");

// mulai kampanye
elements.play.fire("click");
assert.strictEqual(H.state.mode, "play", "permainan tidak mulai");
assert(!H.G.demo && H.G.phase === "ready" && H.G.towers.length === 0, "permainan baru tidak bersih");
assert(H.audio.ready, "audio tidak menyala saat mulai");
assert(elements.hud.classList.contains("on"), "HUD tidak tampil");
run(1.5);

// ketuk pijakan batu di layar -> panel bangun
const pads = H.G.P.pads.slice().sort((a, b) => b.g - a.g);
const sp = H.project(pads[0].x, 0.8, pads[0].z);
assert(sp.x > 0 && sp.x < 1280 && sp.y > 0 && sp.y < 720, "pijakan di luar layar: " + JSON.stringify(sp));
tap(sp.x, sp.y);
assert.strictEqual(H.state.sel, pads[0].id, "ketukan tidak memilih pijakan yang benar (dapat " + H.state.sel + ")");
assert(elements.ctx.classList.contains("on"), "panel bangun tidak tampil");
// ketuk panah dua kali -> pasang
const g0 = H.G.gold;
elements.tb_panah.fire("click");
assert.strictEqual(H.state.pick, "panah");
assert.strictEqual(H.G.towers.length, 0, "menara terpasang pada ketukan pertama");
elements.tb_panah.fire("click");
assert.strictEqual(H.G.towers.length, 1, "menara tidak terpasang");
assert.strictEqual(H.G.gold, g0 - 50, "koin tidak berkurang");
run(0.5);
assert(H.towerVis.size === 1, "model menara tidak dibuat");
// tingkatkan lewat tombol
elements.btnUp.fire("click");
assert.strictEqual(H.G.towers[0].level, 1, "tombol tingkatkan gagal");
run(0.3);
// ketuk tempat kosong -> panel tertutup
tap(5, 700);
assert.strictEqual(H.state.sel, null, "ketukan di luar tidak menutup panel");

// kamera: geser memutar, dua jari mencubit
const yaw0 = H.cam.gyaw;
elements.pad.fire("pointerdown", { clientX: 600, clientY: 400, pointerId: 1 });
elements.pad.fire("pointermove", { clientX: 700, clientY: 400, pointerId: 1 });
elements.pad.fire("pointermove", { clientX: 760, clientY: 420, pointerId: 1 });
elements.pad.fire("pointerup", { clientX: 760, clientY: 420, pointerId: 1 });
assert(Math.abs(H.cam.gyaw - yaw0) > 0.3, "geser tidak memutar kamera");
assert.strictEqual(H.state.sel, null, "geser dianggap ketukan");
const d0 = H.cam.gdist;
elements.pad.fire("pointerdown", { clientX: 500, clientY: 400, pointerId: 2 });
elements.pad.fire("pointerdown", { clientX: 700, clientY: 400, pointerId: 3 });
elements.pad.fire("pointermove", { clientX: 420, clientY: 400, pointerId: 2 });
elements.pad.fire("pointermove", { clientX: 780, clientY: 400, pointerId: 3 });
elements.pad.fire("pointerup", { clientX: 420, clientY: 400, pointerId: 2 });
elements.pad.fire("pointerup", { clientX: 780, clientY: 400, pointerId: 3 });
assert(H.cam.gdist < d0 * 0.9, "cubit tidak memperbesar");
key("keydown", "KeyR"); key("keyup", "KeyR");
run(1);

// gelombang 1 lewat tombol
elements.btnWave.fire("click");
assert.strictEqual(H.G.phase, "wave", "tombol gelombang tidak bekerja");
assert.strictEqual(H.G.wave, 1);
run(4);
assert(BA.aliveCount(H.G) > 0, "musuh tidak muncul");
let maxInst = 0;
for (const t in H.EV) maxInst = Math.max(maxInst, H.EV[t].parts[0].m.count);
assert(maxInst > 0, "musuh tidak digambar");

// jeda
elements.btnPause.fire("click");
assert(H.state.paused && elements.pause.classList.contains("on"), "jeda tidak tampil");
const tp = H.G.time; run(2); assert.strictEqual(H.G.time, tp, "waktu berjalan saat jeda");
key("keydown", "Escape"); key("keyup", "Escape");
assert(!H.state.paused, "Esc tidak melanjutkan");

// kualitas dan suara
for (let i = 0; i < 4; i++) { elements.quality.fire("click"); run(0.2); }
assert(/Otomatis/.test(elements.quality.textContent), "putaran kualitas tidak kembali ke Otomatis: " + elements.quality.textContent);
key("keydown", "KeyG"); key("keyup", "KeyG"); assert.strictEqual(H.quality, 0, "G tidak memilih Hemat");
run(2);
key("keydown", "KeyG"); key("keyup", "KeyG"); key("keydown", "KeyG"); key("keyup", "KeyG"); assert.strictEqual(H.quality, 2);
key("keydown", "KeyM"); key("keyup", "KeyM"); assert(H.audio.muted, "M tidak mematikan suara");
elements.btnSound.fire("click"); assert(!H.audio.muted);

// kecepatan 3x lalu pemain-bot menyelesaikan pulau lewat tombol yang sama dengan pemain
elements.btnSpeed.fire("click"); elements.btnSpeed.fire("click");
assert.strictEqual(H.state.speed, 3);
let think = 0, taps = 0;
const startT = H.G.time;
run(900, () => {
  if (H.state.mode !== "play") return;
  if ((think -= 1 / 60) > 0) return;
  think = 0.4;
  const G = H.G;
  // pasang menara lewat ketukan di layar (sama seperti pemain)
  const free = pads.find((p) => BA.padFree(G, p.id));
  const plan = ["panah", "meriam", "panah", "es", "petir", "panah", "meriam", "petir"];
  const type = plan[G.towers.length % plan.length];
  if (free && G.gold >= BA.TOWERS[type].cost[0] + 10) {
    const q = H.project(free.x, 0.8, free.z);
    tap(q.x, q.y);
    if (H.state.sel === free.id) { elements["tb_" + type].fire("click"); elements["tb_" + type].fire("click"); taps++; }
    tap(5, 700);
  } else BA.bot(G, "baik");
  if (G.phase === "between" && G.countdown < 8) elements.btnWave.fire("click");
});
console.log("kampanye Pulau Embun:", H.G.won ? "menang" : "kalah", "| gelombang", H.G.wave, "| nyawa", H.G.lives, "| menara", H.G.towers.length, "(", taps, "lewat ketukan ) | waktu sim", (H.G.time - startT).toFixed(0), "dtk | musuh hidup maks", maxAlive);
assert.strictEqual(H.state.mode, "result", "layar hasil tidak tampil: " + H.state.mode);
assert(elements.result.classList.contains("on"));
assert(H.G.won, "bot pemain kalah di Pulau Embun");
assert(taps >= 4, "terlalu sedikit menara lewat ketukan: " + taps);
assert(H.progress.stars[0] >= 1, "bintang tidak tersimpan");
assert(store.bentengAwan && JSON.parse(store.bentengAwan).stars[0] >= 1, "kemajuan tidak tersimpan");
assert(elements.nextIsl.style.display !== "none", "tombol pulau berikutnya tidak ada");
assert(maxAlive < 180, "musuh melebihi kapasitas gambar: " + maxAlive);

// pulau berikutnya terbuka
elements.nextIsl.fire("click");
assert.strictEqual(H.state.islSel, 1); assert.strictEqual(H.state.mode, "play");
assert.strictEqual(H.isl.idx, 1, "pulau 2 tidak dibangun");
run(2);
// ke menu, pilih mode tanpa batas di Pulau Petir? belum terbuka -> pakai Pulau Angin
elements.btnPause.fire("click"); elements.toMenu.fire("click");
assert.strictEqual(H.state.mode, "menu");
run(1);
elements.modeEndless.fire("click");
elements.play.fire("click");
assert.strictEqual(H.G.mode, "tanpa");
assert.strictEqual(H.G.totalWaves, Infinity);
run(0.5);
// mode aman
H.enterSafe(); run(2);
assert(H.safe, "mode aman tidak aktif");
// biarkan kalah tanpa menara -> layar hasil tanpa batas
run(400, () => { if (H.G.phase === "ready") elements.btnWave.fire("click"); });
assert.strictEqual(H.state.mode, "result", "tanpa batas tidak berakhir saat inti pecah");
assert(/Inti pecah/.test(elements.resTitle.textContent));
elements.resMenu.fire("click"); run(1);

// pulau 3 (buka lewat data kemajuan) dibangun tanpa galat
H.progress.stars[1] = 1;
elements.islands.children[2].fire("click");
assert.strictEqual(H.state.islSel, 2); run(3);
assert.strictEqual(H.isl.idx, 2, "pulau 3 tidak dibangun");
assert.strictEqual(H.isl.portals.length, 2, "pulau 3 harus punya dua gerbang");

const sorted = frameMs.slice(60).sort((x, y) => x - y);
console.log("waktu CPU per bingkai (node, renderer tiruan): median", sorted[sorted.length >> 1].toFixed(2), "ms | p99", sorted[Math.floor(sorted.length * 0.99)].toFixed(1), "ms | maks", sorted[sorted.length - 1].toFixed(1), "ms");
console.log("osilator dibuat:", audioStats.osc, "| draw call total", draws);

const uniq = new Map();
for (let i = 0; i + 1 < CAPTURE.length; i += 2) {
  const v = CAPTURE[i], f = CAPTURE[i + 1];
  if (v.type !== "vertex" || f.type !== "fragment") { i--; continue; }
  uniq.set(v.code + "\n@@\n" + f.code, { v: v.code, f: f.code });
}
const out = path.join(os.tmpdir(), "benteng-shaders.json");
fs.writeFileSync(out, JSON.stringify([...uniq.values()]));
console.log("program shader unik:", uniq.size, "->", out);
console.log("LULUS");
