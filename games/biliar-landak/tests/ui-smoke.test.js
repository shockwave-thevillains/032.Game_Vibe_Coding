// Uji asap UI tanpa browser: DOM dan canvas tiruan, lalu main satu pertandingan
// lewat sentuhan palsu (tarik-lepas). Tidak menggambar apa pun; hanya memastikan
// alur layar (menu, bidik, gulir, tikus tanah, giliran badger, akhir) tidak error.
//   node games/biliar-landak/tests/ui-smoke.test.js
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const scripts = [...html.matchAll(/<script(?: id="[a-z0-9]+")?>([\s\S]*?)<\/script>/g)].map(m => m[1]);
assert.strictEqual(scripts.length, 3);
const ids = [...html.matchAll(/id="([^"]+)"/g)].map(m => m[1]);

function anyCtx() {
  const grad = { addColorStop() {} };
  return new Proxy({}, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => grad;
      if (k === "measureText") return () => ({ width: 10 });
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}

// with3d: pakai renderer 3D dengan WebGLRenderer tiruan; tanpa itu WebGL tidak ada (uji jatuh ke 2D).
function setup(with3d) {
  const els = {};
  function makeEl(id) {
    const listeners = {};
    const cls = new Set();
    return {
      id, hidden: false, textContent: "", innerHTML: "", width: 0, height: 0, onclick: null,
      classList: { add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, on) => { (on === undefined ? !cls.has(c) : on) ? cls.add(c) : cls.delete(c); }, contains: c => cls.has(c) },
      setAttribute() {}, setPointerCapture() {}, style: {},
      getContext: (type) => (/webgl/.test(type) ? null : anyCtx()),
      getBoundingClientRect: () => ({ left: 0, top: 60, width: 390, height: 700 }),
      addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
      fire(type, ev) { (listeners[type] || []).forEach(fn => fn(Object.assign({ preventDefault() {}, pointerId: 1 }, ev))); },
      click() { if (this.onclick) this.onclick(); }
    };
  }
  ids.forEach(id => { els[id] = makeEl(id); });
  els.ovMenu.classList.add("show");
  let now = 0, rafCb = null, renders = 0;
  const sandbox = {
    devicePixelRatio: 2, addEventListener() {},
    localStorage: { getItem: () => null, setItem() {} },
    performance: { now: () => now },
    requestAnimationFrame: cb => { rafCb = cb; },
    setTimeout: (fn) => { fn(); return 1; }, clearTimeout() {},
    Math, console, JSON,
    navigator: { userAgent: "node" },
    document: { getElementById: id => els[id], createElement: () => makeEl("canvas"), body: makeEl("body"), createElementNS: () => makeEl("x") }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(scripts[0], sandbox);
  vm.runInContext(scripts[1], sandbox);
  if (with3d) {
    const orig = sandbox.BiliarRender3D.createRenderer3D;
    const fake = { shadowMap: {}, capabilities: { getMaxAnisotropy: () => 8 }, getContext: () => ({}), setPixelRatio() {}, setSize() {}, render() { renders++; } };
    sandbox.BiliarRender3D = { createRenderer3D: (c, core) => orig(c, core, { renderer: fake }) };
  }
  vm.runInContext(scripts[2], sandbox);
  function frames(n) { for (let i = 0; i < n; i++) { now += 16.7; const cb = rafCb; rafCb = null; cb(now); } }
  frames(3);
  return { els, frames, sandbox, renders: () => renders };
}

let { els, frames, sandbox } = setup(false);
assert(/3D tidak didukung/.test(els.btnView.textContent), "tanpa WebGL harus jatuh ke 2D: " + els.btnView.textContent);
console.log("ok  tanpa WebGL jatuh ke tampilan 2D");
const rng = sandbox.BiliarCore.mulberry32(8);

function playMatch(buttonId, label) {
  els[buttonId].click();
  assert(!els.ovMenu.classList.contains("show"), "menu harus tertutup");
  let myShots = 0, guard = 0;
  while (!els.ovOver.classList.contains("show") && guard++ < 200000) {
    const hint = els.hint.innerHTML + els.hint.textContent;
    if (/tarik ke belakang/.test(hint)) {
      const a = rng() * Math.PI * 2, len = 40 + rng() * 200;
      els.cv.fire("pointerdown", { clientX: 200, clientY: 400 });
      els.cv.fire("pointermove", { clientX: 200 + Math.cos(a) * len * 0.5, clientY: 400 + Math.sin(a) * len * 0.5 });
      frames(2);
      els.cv.fire("pointermove", { clientX: 200 + Math.cos(a) * len, clientY: 400 + Math.sin(a) * len });
      frames(2);
      els.cv.fire("pointerup", { clientX: 200 + Math.cos(a) * len, clientY: 400 + Math.sin(a) * len });
      myShots++;
    }
    frames(5);
  }
  assert(els.ovOver.classList.contains("show"), label + ": layar akhir tidak muncul");
  console.log("ok  " + label + ": selesai, " + myShots + " tarikan, judul \"" + els.overTitle.textContent + "\", skor " + els.ps0.textContent + "-" + els.ps1.textContent);
}

playMatch("btnAiPro", "lawan badger juara");
els.btnToMenu.click();
playMatch("btnPvp", "main berdua");
els.btnAgain.click();
// Batal: tarik sedikit lalu lepas di titik awal, tidak boleh menembak.
frames(120);
const before = els.hint.innerHTML;
els.cv.fire("pointerdown", { clientX: 100, clientY: 100 });
els.cv.fire("pointermove", { clientX: 160, clientY: 160 });
els.cv.fire("pointermove", { clientX: 102, clientY: 101 });
els.cv.fire("pointerup", { clientX: 102, clientY: 101 });
frames(3);
assert(/Dibatalkan/.test(els.hint.innerHTML), "batal tidak terdeteksi: " + els.hint.innerHTML + " / sebelumnya " + before);
console.log("ok  batal dengan kembali ke titik awal");
// Menu saat main lalu lanjut.
els.btnMenu.click();
assert(els.ovMenu.classList.contains("show") && !els.btnResume.hidden);
els.btnResume.click();
assert(!els.ovMenu.classList.contains("show"));
console.log("ok  menu dan lanjutkan");

// Tampilan 3D (renderer tiruan): alur yang sama harus jalan, termasuk tarikan yang dipetakan lewat kamera.
({ els, frames, sandbox } = (function () { const o = setup(true); return o; })());
assert(/ketuk untuk 2D/.test(els.btnView.textContent), "3D harus aktif: " + els.btnView.textContent);
playMatch("btnAiEasy", "3D, lawan badger santai");
els.btnToMenu.click();
els.btnView.click();
assert(/ketuk untuk 3D/.test(els.btnView.textContent));
playMatch("btnAiHard", "ganti ke 2D, lawan badger cerdik");
console.log("ok  tombol tampilan mengganti 3D dan 2D");
