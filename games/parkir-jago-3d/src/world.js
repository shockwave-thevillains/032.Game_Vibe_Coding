// Membangun adegan 3D dari data level.
import * as THREE from "../vendor/three.module.min.js";
import { buildCar, mergeStatic } from "./model.js";

const hasDoc = typeof document !== "undefined";
function canvasTex(w, h, draw, repeat) {
  if (!hasDoc) return null;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4;
  return t;
}

let TEX = null;
function textures() {
  if (TEX) return TEX;
  TEX = {
    asphalt: canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = "#4a4d52"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        const v = 60 + Math.random() * 40;
        g.fillStyle = `rgba(${v},${v},${v + 4},0.5)`;
        g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5);
      }
    }, [40, 40]),
    concrete: canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = "#9c9a94"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) { const v = 130 + Math.random() * 50; g.fillStyle = `rgba(${v},${v},${v - 6},0.35)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    }),
    stripe: canvasTex(128, 32, (g, w, h) => {
      for (let i = -2; i < 10; i++) { g.fillStyle = i % 2 ? "#f2f2f2" : "#d7261e"; g.beginPath(); g.moveTo(i * 16, h); g.lineTo(i * 16 + 16, h); g.lineTo(i * 16 + 32, 0); g.lineTo(i * 16 + 16, 0); g.fill(); }
    }, [4, 1]),
    hazard: canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = "#9c9a94"; g.fillRect(0, 0, w, h);
      for (let i = -2; i < 6; i++) { g.fillStyle = i % 2 ? "#1c1c1c" : "#f2c230"; g.beginPath(); g.moveTo(i * 12, 24); g.lineTo(i * 12 + 12, 24); g.lineTo(i * 12 + 24, 0); g.lineTo(i * 12 + 12, 0); g.fill(); }
    }),
    door: canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = "#c8c4ba"; g.fillRect(0, 0, w, h);
      g.strokeStyle = "#8d887d"; g.lineWidth = 3;
      for (let y = 10; y < h; y += 14) { g.beginPath(); g.moveTo(6, y); g.lineTo(w - 6, y); g.stroke(); }
    }),
    grass: canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = "#4f7a3a"; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1500; i++) { g.fillStyle = Math.random() < 0.5 ? "#5d8a44" : "#446b31"; g.fillRect(Math.random() * w, Math.random() * h, 2, 3); }
    }, [6, 6]),
  };
  return TEX;
}

const mats = {};
function getMats() {
  if (mats.ok) return mats;
  const T = textures();
  Object.assign(mats, {
    ok: true,
    ground: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.asphalt, roughness: 0.95 }),
    line: new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.8 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xf2d33b, roughness: 0.8 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.concrete, roughness: 0.9 }),
    barrier: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.stripe, roughness: 0.7 }),
    pillar: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.hazard, roughness: 0.85 }),
    curb: new THREE.MeshStandardMaterial({ color: 0xcfcac0, roughness: 0.9 }),
    sidewalk: new THREE.MeshStandardMaterial({ color: 0xb9b4aa, roughness: 0.95 }),
    grass: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.grass, roughness: 1 }),
    garage: new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.9 }),
    door: new THREE.MeshStandardMaterial({ color: 0xffffff, map: T.door, roughness: 0.8 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x6b5a4a, roughness: 0.9, side: THREE.BackSide }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0x7d7b76, roughness: 0.95, side: THREE.BackSide }),
    cone: new THREE.MeshStandardMaterial({ color: 0xff6a13, roughness: 0.6 }),
    coneBand: new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.6 }),
    target: new THREE.MeshBasicMaterial({ color: 0x35d07f, transparent: true, opacity: 0.28, depthWrite: false }),
    targetEdge: new THREE.MeshBasicMaterial({ color: 0x35d07f }),
    arrow: new THREE.MeshBasicMaterial({ color: 0xf4f4f4, transparent: true, opacity: 0.85 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff3d6, emissiveIntensity: 1.5 }),
    pole: new THREE.MeshStandardMaterial({ color: 0x55595f, metalness: 0.6, roughness: 0.4 }),
  });
  return mats;
}

function groundLine(x1, z1, x2, z2, w, m) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const geo = new THREE.PlaneGeometry(w, len);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, m);
  mesh.position.set((x1 + x2) / 2, 0.012, (z1 + z2) / 2);
  mesh.rotation.y = Math.atan2(x2 - x1, z2 - z1);
  mesh.receiveShadow = true;
  return mesh;
}

function arrowMesh(m, scale = 1) {
  const s = new THREE.Shape();
  s.moveTo(-0.25, -1); s.lineTo(0.25, -1); s.lineTo(0.25, 0.2); s.lineTo(0.65, 0.2); s.lineTo(0, 1.1); s.lineTo(-0.65, 0.2); s.lineTo(-0.25, 0.2); s.closePath();
  const g = new THREE.ShapeGeometry(s);
  g.rotateX(-Math.PI / 2);
  g.scale(scale, 1, scale);
  // ShapeGeometry setelah rotateX: ujung panah (y=1.1) menunjuk ke -Z, balik agar ke +Z
  g.rotateY(Math.PI);
  return new THREE.Mesh(g, m);
}

export const ENV = {
  day: { bg: 0xa9cdef, fog: 0xbfd8ee, hemi: [0xdbeaff, 0x7a7266, 1.15], sun: [0xfff4e0, 2.4], sunPos: [30, 50, 18], night: false },
  dusk: { bg: 0xe79a6b, fog: 0xe3a983, hemi: [0xffc49a, 0x4d4048, 0.75], sun: [0xffa566, 1.6], sunPos: [-40, 14, 30], night: false },
  night: { bg: 0x0b1020, fog: 0x0b1020, hemi: [0x33406a, 0x141216, 0.28], sun: [0x8aa0ff, 0.25], sunPos: [20, 40, -10], night: true, lamps: true },
  basement: { bg: 0x1b1c20, fog: 0x1b1c20, hemi: [0xdfe6ef, 0x3a3a3a, 0.5], sun: [0xf2f6ff, 0.55], sunPos: [5, 30, 5], night: true, lamps: true, indoor: true },
};

export function buildWorld(level, opts = {}) {
  const m = getMats();
  const root = new THREE.Group();
  const env = ENV[level.plan.env] || ENV.day;

  // batas area untuk ukuran tanah
  let minX = -20, maxX = 20, minZ = -20, maxZ = 40;
  for (const o of level.obstacles) {
    minX = Math.min(minX, o.x - 6); maxX = Math.max(maxX, o.x + 6);
    minZ = Math.min(minZ, o.z - 6); maxZ = Math.max(maxZ, o.z + 6);
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), m.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  root.add(ground);

  for (const l of level.lines) root.add(groundLine(l.x1, l.z1, l.x2, l.z2, l.w, l.color === "#f4f4f4" ? m.line : m.yellow));

  for (const dcr of level.decor) {
    if (dcr.type === "grass" || dcr.type === "sidewalk") {
      const h = dcr.type === "sidewalk" ? 0.15 : 0.05;
      const b = new THREE.Mesh(new THREE.BoxGeometry(dcr.hx * 2, h, dcr.hz * 2), dcr.type === "sidewalk" ? m.sidewalk : m.grass);
      b.position.set(dcr.x, h / 2, dcr.z);
      b.receiveShadow = true;
      root.add(b);
    } else if (dcr.type === "arrow") {
      const a = arrowMesh(m.arrow, 0.9);
      a.position.set(dcr.x, 0.014, dcr.z);
      a.rotation.y = dcr.rot;
      root.add(a);
    } else if (dcr.type === "ceiling") {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(maxX - minX + 20, maxZ - minZ + 20), m.ceiling);
      c.rotation.x = -Math.PI / 2; // normal ke atas, BackSide => terlihat dari bawah saja
      c.position.set((minX + maxX) / 2, 3.2, (minZ + maxZ) / 2);
      c.userData.ceiling = true;
      root.add(c);
    } else if (dcr.type === "garageRoof") {
      const c = new THREE.Mesh(new THREE.PlaneGeometry(dcr.hx * 2, dcr.hz * 2), m.roof);
      c.rotation.x = -Math.PI / 2;
      c.position.set(dcr.x, dcr.y, dcr.z);
      root.add(c);
    }
  }

  for (const o of level.obstacles) root.add(obstacleMesh(o, m));

  // kotak target
  const t = level.target;
  const tg = new THREE.Group();
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(t.hx * 2, t.hz * 2), m.target);
  fill.rotation.x = -Math.PI / 2;
  fill.position.y = 0.016;
  tg.add(fill);
  const e = 0.09;
  for (const [x, z, w, d] of [[t.hx, 0, e, t.hz * 2], [-t.hx, 0, e, t.hz * 2], [0, t.hz, t.hx * 2 + e, e], [0, -t.hz, t.hx * 2 + e, e]]) {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w, d), m.targetEdge);
    b.rotation.x = -Math.PI / 2;
    b.position.set(x, 0.018, z);
    tg.add(b);
  }
  if (t.dir !== "any") {
    // panah: menunjuk arah moncong mobil yang diminta
    const arr = arrowMesh(new THREE.MeshBasicMaterial({ color: 0x35d07f, transparent: true, opacity: 0.9 }), Math.min(t.hx, 0.9));
    arr.position.y = 0.02;
    if (t.dir === "tail") arr.rotation.y = Math.PI;
    tg.add(arr);
  }
  tg.position.set(t.x, 0, t.z);
  tg.rotation.y = t.rot;
  root.add(tg);
  root.userData.targetGroup = tg;

  // lampu malam / basement
  const lamps = [];
  if (env.lamps) {
    const step = env.indoor ? 9 : 16;
    for (let x = minX + 6; x <= maxX - 6; x += step) {
      for (let z = minZ + 6; z <= maxZ - 6; z += step) {
        if (lamps.length >= 8) break;
        const y = env.indoor ? 3.1 : 5.5;
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(env.indoor ? 1.2 : 0.5, 0.08, env.indoor ? 0.2 : 0.3), m.lamp);
        lamp.position.set(x, y, z);
        root.add(lamp);
        if (!env.indoor) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, y, 8), m.pole);
          pole.position.set(x, y / 2, z + 0.4);
          root.add(pole);
        }
        const pl = new THREE.PointLight(0xfff0d0, env.indoor ? 14 : 30, env.indoor ? 14 : 22, 1.6);
        pl.position.set(x, y - 0.2, z);
        root.add(pl);
        lamps.push(pl);
      }
    }
  }
  root.userData.env = env;
  root.userData.bounds = { minX, maxX, minZ, maxZ };
  return root;
}

function obstacleMesh(o, m) {
  if (o.shape === "circle") {
    const g = new THREE.Group();
    const c = new THREE.Mesh(new THREE.ConeGeometry(o.r + 0.05, o.h, 14), m.cone);
    c.position.y = o.h / 2; c.castShadow = true;
    g.add(c);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(o.r * 0.55, o.r * 0.75, 0.12, 14), m.coneBand);
    band.position.y = o.h * 0.5;
    g.add(band);
    const base = new THREE.Mesh(new THREE.BoxGeometry(o.r * 2.4, 0.04, o.r * 2.4), m.cone);
    base.position.y = 0.02;
    g.add(base);
    g.position.set(o.x, 0, o.z);
    return g;
  }
  if (o.kind === "car") {
    const car = mergeStatic(buildCar({ length: o.len, width: o.wid, height: o.h, body: o.body, color: o.color, wheelbase: o.len * 0.6, wheelR: 0.31 }));
    car.position.set(o.x, 0, o.z);
    car.rotation.y = o.rot;
    return car;
  }
  const mm = { wall: m.wall, barrier: m.barrier, pillar: m.pillar, curb: m.curb, garage: m.garage, garageClosed: m.door }[o.kind] || m.wall;
  const b = new THREE.Mesh(new THREE.BoxGeometry(o.hx * 2, o.h, o.hz * 2), mm);
  b.position.set(o.x, o.h / 2, o.z);
  b.rotation.y = o.rot;
  b.castShadow = o.kind !== "curb";
  b.receiveShadow = true;
  return b;
}
