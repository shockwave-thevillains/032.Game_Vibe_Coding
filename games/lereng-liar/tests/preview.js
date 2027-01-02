// Pratinjau kasar tanpa browser: merasterisasi segitiga adegan (medan, pohon, batu, landasan, bendera, pemain)
// dengan z-buffer dan cahaya Lambert sederhana, lalu menulis PNG. Bukan tampilan asli WebGL, hanya untuk
// memeriksa bentuk, letak, dan sudut kamera.   node games/lereng-liar/tests/preview.js [detik] [keluar.png]
"use strict";
const fs = require("fs");
const zlib = require("zlib");
const HX = require("./harness.js");
const { sandbox, H, pending } = HX;
const THREE = sandbox.THREE;
const secs = parseFloat(process.argv[2] || "6");
const out = process.argv[3] || "/tmp/lereng-preview.png";
const mode = process.argv[4] || "menu";
let now = 0;
function run(s) { for (let i = 0; i < s * 60; i++) { now += 1000 / 60; H.frame(now); while (pending.length) pending.shift()(); } }
if (mode !== "menu") {
  HX.elements[mode === "sprint" ? "playSprint" : "play"].fire("click");
  sandbox.__LERENG_TEST__.drive = (w) => sandbox.LERENG.autoPilot(w, 1);
}
run(secs);
if (process.env.AIR) { for (let i = 0; i < 60 * 40; i++) { run(1 / 60); const p = H.world.player; if (p.air && p.airT > parseFloat(process.env.AIR) && p.crashT <= 0 && p.y - sandbox.LERENG.terrainH(H.world.course, p.x, p.s) > 1.5) break; } }
const W = parseInt(process.env.W || "640", 10), Hh = parseInt(process.env.H || "360", 10);
const camMode = process.argv[5] || "";
if (camMode) {
  // kamera uji: dekat pemain dari samping/depan untuk memeriksa pose
  const p = H.world.player, c = H.camera;
  const ang = { side: Math.PI / 2, front: 0, back: Math.PI, quarter: Math.PI / 4 }[camMode] || 0;
  const fx = Math.sin(p.head), fz = -Math.cos(p.head);
  const rx = Math.cos(ang) * fx - Math.sin(ang) * fz, rz = Math.sin(ang) * fx + Math.cos(ang) * fz;
  const D = parseFloat(process.env.D || "3.2"); c.position.set(p.x + rx * D, p.y + (parseFloat(process.env.UP || "1.2")), -p.s + rz * D);
  c.fov = parseFloat(process.env.FOV || "50"); c.lookAt(p.x + fx * parseFloat(process.env.AHEAD || "0"), p.y + 0.8 - parseFloat(process.env.DOWN || "0"), -p.s + fz * parseFloat(process.env.AHEAD || "0"));
}
const img = new Float32Array(W * Hh * 3), zb = new Float32Array(W * Hh).fill(Infinity);
const cam = H.camera;
cam.aspect = W / Hh; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
const scene = H.rider.parent;
scene.updateMatrixWorld(true);
const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
const fogC = scene.fog.color, fogN = scene.fog.near, fogF = scene.fog.far;
// langit
let top = new THREE.Color(0x3f86d8), hor = fogC;
scene.traverse((o) => { if (o.material && o.material.uniforms && o.material.uniforms.uTop) top = o.material.uniforms.uTop.value; });
for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const t = Math.pow(1 - y / Hh, 1.5); const i = (y * W + x) * 3; img[i] = hor.r + (top.r - hor.r) * t * 0.6; img[i + 1] = hor.g + (top.g - hor.g) * t * 0.6; img[i + 2] = hor.b + (top.b - hor.b) * t * 0.6; }
const sunL = [];
scene.traverse((o) => { if (o.isDirectionalLight) sunL.push(o); });
const sd = new THREE.Vector3().subVectors(sunL[0].position, sunL[0].target.position).normalize();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), tmp = new THREE.Vector3();
const M = new THREE.Matrix4(), IM = new THREE.Matrix4();
let tris = 0;
function raster(pa, pb, pc, col, wa) {
  // pa.. in NDC with w; simple clip: skip if any behind camera
  if (pa.w <= 0.3 || pb.w <= 0.3 || pc.w <= 0.3) return;
  const X = (p) => (p.x / p.w * 0.5 + 0.5) * W, Y = (p) => (-p.y / p.w * 0.5 + 0.5) * Hh;
  const x0 = X(pa), y0 = Y(pa), x1 = X(pb), y1 = Y(pb), x2 = X(pc), y2 = Y(pc);
  const minx = Math.max(0, Math.floor(Math.min(x0, x1, x2))), maxx = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
  const miny = Math.max(0, Math.floor(Math.min(y0, y1, y2))), maxy = Math.min(Hh - 1, Math.ceil(Math.max(y0, y1, y2)));
  if (minx > maxx || miny > maxy) return;
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 1e-6) return;
  for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
    const px = x + 0.5, py = y + 0.5;
    const w0 = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area;
    const w1 = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
    const w2 = 1 - w0 - w1;
    if (w0 < 0 || w1 < 0 || w2 < 0) continue;
    const z = w0 * pa.w + w1 * pb.w + w2 * pc.w;
    const k = y * W + x;
    if (z >= zb[k]) continue;
    zb[k] = z;
    const f = Math.min(1, Math.max(0, (z - fogN) / (fogF - fogN)));
    img[k * 3] = col[0] * (1 - f) + fogC.r * f; img[k * 3 + 1] = col[1] * (1 - f) + fogC.g * f; img[k * 3 + 2] = col[2] * (1 - f) + fogC.b * f;
  }
  tris++;
}
const v4 = () => new THREE.Vector4();
const qa = v4(), qb = v4(), qc = v4();
function drawMesh(mesh, matrix, instCol) {
  const g = mesh.geometry, pos = g.attributes.position; if (!pos) return;
  const colA = g.attributes.color, idx = g.index;
  const mc = mesh.material && mesh.material.color ? mesh.material.color : new THREE.Color(1, 1, 1);
  const emis = mesh.material && mesh.material.emissive ? mesh.material.emissive.clone().multiplyScalar(mesh.material.emissiveIntensity || 0) : new THREE.Color(0, 0, 0);
  const cnt = idx ? idx.count : pos.count;
  for (let i = 0; i < cnt; i += 3) {
    const ia = idx ? idx.getX(i) : i, ib = idx ? idx.getX(i + 1) : i + 1, ic = idx ? idx.getX(i + 2) : i + 2;
    a.fromBufferAttribute(pos, ia).applyMatrix4(matrix); b.fromBufferAttribute(pos, ib).applyMatrix4(matrix); c.fromBufferAttribute(pos, ic).applyMatrix4(matrix);
    n.subVectors(b, a).cross(tmp.subVectors(c, a)).normalize();
    // menghadap kamera?
    tmp.subVectors(cam.position, a);
    const side = mesh.material && mesh.material.side;
    if (n.dot(tmp) < 0) { if (side === THREE.DoubleSide) n.negate(); else continue; }
    let r = mc.r, gg = mc.g, bb = mc.b;
    if (colA && mesh.material.vertexColors) { r *= colA.getX(ia); gg *= colA.getY(ia); bb *= colA.getZ(ia); }
    if (instCol) { r *= instCol.r; gg *= instCol.g; bb *= instCol.b; }
    const lam = Math.max(0, n.dot(sd)) * 0.75 + 0.35 + Math.max(0, n.y) * 0.1;
    const col = [Math.min(1, r * lam + emis.r), Math.min(1, gg * lam + emis.g), Math.min(1, bb * lam + emis.b)];
    qa.set(a.x, a.y, a.z, 1).applyMatrix4(vp); qb.set(b.x, b.y, b.z, 1).applyMatrix4(vp); qc.set(c.x, c.y, c.z, 1).applyMatrix4(vp);
    raster(qa, qb, qc, col);
  }
}
const ic = new THREE.Color();
scene.traverse((o) => {
  if (!o.visible) return;
  let p = o.parent; while (p) { if (!p.visible) return; p = p.parent; }
  if (o.isPoints || !o.isMesh) return;
  if (o.geometry && o.geometry.parameters && o.geometry.parameters.radius === 1500) return; // langit
  if (o.material && o.material.transparent && !o.isInstancedMesh) return;
  if (o.isInstancedMesh) {
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, IM);
      M.multiplyMatrices(o.matrixWorld, IM);
      tmp.setFromMatrixPosition(M);
      if (tmp.distanceTo(cam.position) > fogF) continue;
      let col = null;
      if (o.instanceColor) { o.getColorAt(i, ic); col = ic; }
      drawMesh(o, M, col);
    }
  } else drawMesh(o, o.matrixWorld);
});
// tulis PNG
const raw = Buffer.alloc((W * 3 + 1) * Hh);
for (let y = 0; y < Hh; y++) {
  raw[y * (W * 3 + 1)] = 0;
  for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) {
    const v = Math.pow(Math.min(1, Math.max(0, img[(y * W + x) * 3 + k])), 1 / 2.2);
    raw[y * (W * 3 + 1) + 1 + x * 3 + k] = Math.round(v * 255);
  }
}
function chunk(type, data) { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32 ? zlib.crc32(td) >>> 0 : crc32(td)); return Buffer.concat([len, td, crc]); }
function crc32(buf) { let c, crc = 0xffffffff; for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; } return (crc ^ 0xffffffff) >>> 0; }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(Hh, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
const p = H.world.player;
console.log("segitiga:", tris, "| pemain s", p.s.toFixed(0), "v", p.v.toFixed(1), "udara", p.air, "| kamera", cam.position.toArray().map((v) => v.toFixed(1)).join(","), "->", out);
