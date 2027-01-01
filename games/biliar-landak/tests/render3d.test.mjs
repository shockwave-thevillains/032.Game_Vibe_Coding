// Uji tampilan 3D tanpa GPU: scene three.js dibangun di node dengan renderer tiruan,
// lalu diperiksa kamera (meja masuk layar), arah tarikan, dan sinkron posisi bola.
//   node games/biliar-landak/tests/render3d.test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "..", "index.html"), "utf8");
const core = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const box = { Math, console };
box.globalThis = box;
vm.createContext(box);
vm.runInContext(core, box);
const C = box.BiliarCore;

// Kanvas 2D tiruan untuk tekstur.
function anyCtx() {
  const grad = { addColorStop() {} };
  return new Proxy({}, {
    get(t, k) { if (k in t) return t[k]; if (k === "createLinearGradient" || k === "createRadialGradient") return () => grad; if (k === "measureText") return () => ({ width: 10 }); return () => {}; },
    set(t, k, v) { t[k] = v; return true; }
  });
}
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => anyCtx(), style: {} }) };
const { createRenderer3D } = await import(join(here, "..", "src", "render3d.js"));
let renders = 0;
const fake = {
  shadowMap: {}, capabilities: { getMaxAnisotropy: () => 8 }, getContext: () => ({}),
  setPixelRatio() {}, setSize() {}, render() { renders++; }
};
const r = createRenderer3D(null, C, { renderer: fake });
assert(r, "renderer tidak terbentuk");
let passed = 0;
const ok = (m) => { passed++; console.log("ok  " + m); };

for (const [w, h, name] of [[390, 640, "HP tegak"], [844, 330, "HP mendatar"], [1280, 640, "laptop"]]) {
  r.resize(w, h, 2);
  const corners = [[-C.FRAME, -C.FRAME], [C.W + C.FRAME, -C.FRAME], [-C.FRAME, C.H + C.FRAME], [C.W + C.FRAME, C.H + C.FRAME]];
  for (const [x, y] of corners) {
    const p = r.toScreen(x, y, 0);
    assert(p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h, name + ": sudut meja di luar layar " + JSON.stringify(p));
  }
  // Meja harus cukup besar: lebar atau tinggi proyeksi memakai sebagian besar layar.
  const a = r.toScreen(0, 0, 0), b = r.toScreen(C.W, C.H, 0);
  const span = Math.max(Math.abs(b.x - a.x) / w, Math.abs(b.y - a.y) / h);
  assert(span > 0.55, name + ": meja terlalu kecil (" + span.toFixed(2) + ")");
  // Arah tarikan: garis dari titik landak ke titik sasaran di layar harus kembali ke arah yang sama di meja.
  const hx = C.HEAD.x, hy = C.HEAD.y;
  for (const [tx, ty] of [[240, 100], [40, 700], [460, 820], [300, 500]]) {
    const ps = r.toScreen(hx, hy), pt = r.toScreen(tx, ty);
    const v = r.dragToTable(pt.x - ps.x, pt.y - ps.y, hx, hy);
    const want = Math.atan2(ty - hy, tx - hx), got = Math.atan2(v.y, v.x);
    const diff = Math.abs(Math.atan2(Math.sin(want - got), Math.cos(want - got)));
    assert(diff < 0.12, name + ": arah tarikan meleset " + diff.toFixed(3) + " rad ke " + tx + "," + ty);
  }
  ok(name + ": meja utuh di layar (" + Math.round(span * 100) + "%), arah tarikan cocok");
}

const g = C.newGame({ seed: 4, mode: "ai", level: "juara" });
const st = { time: 1, game: g, gold: g.gold, mole: null, sinks: [], hogFace: -Math.PI / 2, aim: null, idleHalo: true };
r.render(st);
const objs = r._test.ballObjs;
assert.strictEqual(Object.keys(objs).length, 11, "11 bola");
const hogObj = objs["hog:hog"];
assert(Math.abs(hogObj.position.x - (C.HEAD.x - C.W / 2)) < 1e-6 && Math.abs(hogObj.position.z - (C.HEAD.y - C.H / 2)) < 1e-6);
ok("bola tersinkron ke posisi meja");

C.strike(g, -Math.PI / 2, 0.9);
const ev = C.newEvents();
for (let f = 0; f < 600 && !C.allStopped(g); f++) {
  for (let k = 0; k < 4; k++) C.stepWorld(g, C.SUB, ev);
  st.time += 1 / 60;
  st.sinks = ev.pocketed.map(p => ({ id: p.id, x: p.x, y: p.y, pocket: p.pocket, k: 0.5 }));
  st.aim = f % 50 === 0 ? { preview: C.aimPreview(g.balls, f / 30), power: (f % 100) / 100 } : null;
  st.mole = f > 100 && f < 180 ? { pocket: 3, t: (f - 100) / 60 } : null;
  r.render(st);
  for (const o of Object.values(objs)) {
    assert(Number.isFinite(o.position.x) && Number.isFinite(o.children[0].quaternion.w), "NaN pada objek");
  }
}
assert(Math.abs(hogObj.children[0].quaternion.w) < 0.999, "landak harus berputar saat menggelinding");
ok("satu tembakan dirender " + renders + " bingkai tanpa NaN, landak berguling, tikus tanah dan bidikan jalan");
console.log("\n" + passed + " uji lolos");
