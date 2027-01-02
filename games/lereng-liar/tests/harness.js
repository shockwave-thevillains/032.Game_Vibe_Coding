// Lingkungan uji bersama: DOM, WebGL2, dan Web Audio tiruan, lalu memuat index.html.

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
  __LERENG_TEST__: {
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
const H = sandbox.__LERENG_TEST__.hooks;
assert(H, "hook uji tidak terpasang");


module.exports = { sandbox, H, elements, store, CAPTURE, audioStats, pending, winListeners, get draws() { return draws; } };
