// Model mobil low-poly prosedural (buatan sendiri, tanpa logo/emblem pabrikan).
// Koordinat lokal: +Z = depan, +X = kiri, Y = atas. Titik asal di tengah tapak mobil di tanah.
import * as THREE from "../vendor/three.module.min.js";

const BODY = {
  hatch:    { belt: 0.6,  hood: 0.22, rake: 1.15, roofEnd: 0.1,  rg: 0.05, deck: null, gc: 0.15 },
  sedan:    { belt: 0.6,  hood: 0.27, rake: 1.3,  roofEnd: 0.3,  rg: 0.2,  deck: 0.58, gc: 0.15 },
  coupe:    { belt: 0.64, hood: 0.33, rake: 1.6,  roofEnd: 0.3,  rg: 0.19, deck: 0.62, gc: 0.13 },
  mpv:      { belt: 0.55, hood: 0.19, rake: 1.0,  roofEnd: 0.05, rg: 0.03, deck: null, gc: 0.19 },
  suv:      { belt: 0.58, hood: 0.24, rake: 0.85, roofEnd: 0.05, rg: 0.03, deck: null, gc: 0.24 },
  jeep:     { belt: 0.57, hood: 0.2,  rake: 0.35, roofEnd: 0.04, rg: 0.0,  deck: null, gc: 0.25 },
  pickup:   { belt: 0.52, hood: 0.07, rake: 0.42, cab: 1.45,   deck: 0.5,  gc: 0.22 },
  roadster: { belt: 0.68, hood: 0.36, rake: 1.25, roofEnd: 0.33, rg: 0.33, deck: 0.66, gc: 0.12 },
};

const matCache = new Map();
function mat(key, make) {
  if (!matCache.has(key)) matCache.set(key, make());
  return matCache.get(key);
}
const M = {
  paint: (c) => mat("paint" + c, () => new THREE.MeshStandardMaterial({ color: c, metalness: 0.35, roughness: 0.42 })),
  paintDS: (c) => mat("paintDS" + c, () => new THREE.MeshStandardMaterial({ color: c, metalness: 0.35, roughness: 0.42, side: THREE.DoubleSide })),
  glass: () => mat("glass", () => new THREE.MeshStandardMaterial({ color: 0x9fb7c8, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide })),
  black: () => mat("black", () => new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.7 })),
  trim: () => mat("trim", () => new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.55, side: THREE.DoubleSide })),
  interior: () => mat("interior", () => new THREE.MeshStandardMaterial({ color: 0x35373c, roughness: 0.85, side: THREE.DoubleSide })),
  seat: () => mat("seat", () => new THREE.MeshStandardMaterial({ color: 0x26282c, roughness: 0.95 })),
  metal: () => mat("metal", () => new THREE.MeshStandardMaterial({ color: 0xb9bdc4, metalness: 0.85, roughness: 0.25 })),
  rubber: () => mat("rubber", () => new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.9 })),
  rim: () => mat("rim", () => new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.8, roughness: 0.3 })),
  head: () => mat("head", () => new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xfff2cc, emissiveIntensity: 0.25, roughness: 0.2 })),
};

function extrudeProfile(points, depth, xCenter, material) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
  shape.closePath();
  return extrudeShape(shape, depth, xCenter, material);
}
function extrudeShape(shape, depth, xCenter, material) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
  g.rotateY(-Math.PI / 2); // shape X -> Z mobil, arah ekstrusi -> -X
  g.translate(xCenter + depth / 2, 0, 0);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function box(w, h, d, material, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function carLayout(o) {
  const L = o.length, W = o.width, H = o.height;
  const P = BODY[o.body] || BODY.sedan;
  const zF = L / 2, zR = -L / 2;
  const gc = P.gc;
  const belt = H * P.belt;
  const roofY = H;
  const zb = zF - P.hood * L; // dasar kaca depan (firewall)
  let zt, zRoof, zRG, zCabRear;
  if (o.body === "pickup") {
    zt = zb - (roofY - belt) * P.rake;
    zRoof = zb - P.cab;
    zRG = zRoof;
    zCabRear = zRoof;
  } else {
    zt = zb - (roofY - belt) * P.rake;
    zRoof = zR + P.roofEnd * L;
    zRG = zR + P.rg * L;
    zCabRear = Math.max(zRoof, zR + 0.45);
    if (P.deck !== null) zCabRear = zRoof - 0.05;
  }
  if (zRoof > zt - 0.6) zRoof = zt - 0.6;
  return { L, W, H, P, zF, zR, gc, belt, roofY, zb, zt, zRoof, zRG, zCabRear };
}

export function buildCar(o, opts = {}) {
  const interior = !!opts.interior;
  const g = new THREE.Group();
  const lay = carLayout(o);
  const { L, W, H, P, zF, zR, gc, belt, roofY, zb, zt, zRoof, zRG, zCabRear } = lay;
  const paint = M.paint(o.color);
  const hoodY = belt - 0.04;
  const deckY = P.deck !== null ? H * P.deck : belt;

  // ---- profil badan bawah (kulit samping) ----
  const r = o.wheelR || 0.31;
  const fo = o.frontOverhang ?? (L - (o.wheelbase || L * 0.6)) / 2;
  const ro = o.rearOverhang ?? (L - (o.wheelbase || L * 0.6)) / 2;
  const zFA = zF - fo, zRA = zR + ro;
  const archR = r + 0.06;
  const arch = (zc) => {
    const pts = [[zc - archR, gc]];
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI - (i / 8) * Math.PI; // dari belakang ke depan melewati atas
      pts.push([zc + Math.cos(a) * archR, Math.max(gc, r + Math.sin(a) * archR)]);
    }
    pts.push([zc + archR, gc]);
    return pts;
  };
  const lower = [
    [zR + 0.05, gc],
    ...arch(zRA),
    ...arch(zFA),
    [zF - 0.05, gc],
    [zF, gc + 0.12],
    [zF, hoodY - 0.16],
    [zF - 0.22, hoodY],
    [zb, belt],
  ];
  if (o.body === "pickup") {
    lower.push([zCabRear, belt], [zCabRear, deckY], [zR + 0.02, deckY], [zR, deckY - 0.05]);
  } else if (P.deck !== null) {
    lower.push([zRG, belt], [zR + 0.25, deckY], [zR, deckY - 0.12]);
  } else {
    lower.push([zR + 0.06, belt], [zR, belt - 0.1]);
  }
  lower.push([zR, gc + 0.12]);
  const skinT = 0.05;
  const skinMat = interior ? M.paintDS(o.color) : paint;
  g.add(extrudeProfile(lower, skinT, W / 2 - skinT / 2, skinMat));
  g.add(extrudeProfile(lower, skinT, -W / 2 + skinT / 2, skinMat));

  const innerW = W - skinT * 2;
  const coreW = W - 0.52; // blok dalam dibuat lebih sempit dari jarak roda agar tidak menembus ban
  // blok depan (kap mesin) dari firewall ke depan
  const front = [[zb - 0.02, gc], [zF - 0.05, gc], [zF, gc + 0.12], [zF, hoodY - 0.16], [zF - 0.22, hoodY], [zb - 0.02, belt]];
  g.add(extrudeProfile(front, coreW, 0, paint));
  // pelat kap selebar badan dan muka depan
  g.add(extrudeProfile([[zF, hoodY - 0.16], [zF - 0.22, hoodY], [zb - 0.02, belt], [zb - 0.02, belt - 0.04], [zF - 0.22, hoodY - 0.04], [zF - 0.03, hoodY - 0.18]], innerW, 0, paint));
  g.add(box(innerW, hoodY - 0.16 - gc - 0.1, 0.04, paint, 0, (hoodY - 0.16 + gc + 0.1) / 2, zF - 0.02));
  // ambang pinggang di kiri-kanan kabin (menutup celah antara kulit samping dan rumah kaca)
  for (const sd of [1, -1]) g.add(box(W / 2 - W * 0.45 + 0.02, 0.03, zb - zCabRear, paint, sd * (W / 2 + W * 0.45) / 2, belt - 0.015, (zb + zCabRear) / 2));
  // blok belakang
  if (o.body === "pickup") {
    // bak: lantai + pintu belakang
    g.add(box(innerW, 0.06, zCabRear - zR - 0.1, M.trim(), 0, Math.max(gc + 0.35, 2 * r + 0.06), (zCabRear + zR) / 2));
    g.add(box(innerW, deckY - gc - 0.1, 0.05, paint, 0, (deckY + gc) / 2 + 0.05, zR + 0.03));
    g.add(box(innerW, belt - gc, 0.08, paint, 0, (belt + gc) / 2, zCabRear - 0.04));
  } else if (P.deck !== null) {
    const rear = [[zR + 0.05, gc], [zCabRear, gc], [zCabRear, belt], [zRG, belt], [zR + 0.25, deckY], [zR, deckY - 0.12], [zR, gc + 0.12]];
    g.add(extrudeProfile(rear, coreW, 0, paint));
    g.add(extrudeProfile([[zCabRear, belt], [zRG, belt], [zR + 0.25, deckY], [zR, deckY - 0.12], [zR + 0.03, deckY - 0.14], [zR + 0.25, deckY - 0.04], [zRG, belt - 0.04], [zCabRear, belt - 0.04]], innerW, 0, paint));
    g.add(box(innerW, deckY - 0.12 - gc - 0.1, 0.04, paint, 0, (deckY - 0.12 + gc + 0.1) / 2, zR + 0.02));
  } else {
    const rear = [[zR + 0.05, gc], [zR + 0.35, gc], [zR + 0.35, belt - 0.25], [zR, belt - 0.25], [zR, gc + 0.12]];
    g.add(extrudeProfile(rear, innerW, 0, paint));
    // pintu belakang (hatch) tipis sampai garis pinggang
    g.add(box(innerW, belt - (belt - 0.25) , 0.05, paint, 0, belt - 0.125, zR + 0.04));
  }
  // lantai kabin
  g.add(box(coreW, 0.06, zb - zCabRear, interior ? M.interior() : M.black(), 0, gc + 0.12, (zb + zCabRear) / 2));

  // ---- rumah kaca (greenhouse) ----
  const ghW = W * 0.9;
  if (o.body !== "roadster") {
    const gh = [[zb, belt], [zt, roofY], [zRoof, roofY], [zRG, belt]];
    if (o.body === "pickup") gh[3] = [zCabRear, belt];
    g.add(extrudeProfile(gh, ghW - 0.02, 0, M.glass()));
    // atap
    g.add(box(ghW, 0.05, zt - zRoof, paint, 0, roofY - 0.025, (zt + zRoof) / 2));
    // rangka samping dengan lubang jendela
    const zBp = (zt + zRoof) / 2;
    const rear = o.body === "pickup" ? [zCabRear, belt] : [zRG, belt];
    for (const s of [1, -1]) {
      const sh = new THREE.Shape();
      sh.moveTo(zb, belt); sh.lineTo(zt, roofY); sh.lineTo(zRoof, roofY); sh.lineTo(rear[0], rear[1]); sh.closePath();
      const rk = (roofY - belt);
      const slopeF = (zb - zt) / rk, slopeR = (zRoof - rear[0]) / rk;
      const y0 = belt + 0.05, y1 = roofY - 0.06;
      const zf0 = zb - slopeF * 0.05 - 0.09, zf1 = zb - slopeF * (y1 - belt) - 0.07;
      const zr0 = rear[0] + slopeR * 0.05 + 0.09, zr1 = rear[0] + slopeR * (y1 - belt) + 0.07;
      const h1 = new THREE.Path();
      h1.moveTo(zf0, y0); h1.lineTo(zBp + 0.06, y0); h1.lineTo(zBp + 0.06, y1); h1.lineTo(zf1, y1); h1.closePath();
      sh.holes.push(h1);
      if (zBp - 0.06 - zr0 > 0.15) {
        const h2 = new THREE.Path();
        h2.moveTo(zBp - 0.06, y0); h2.lineTo(zr0, y0); h2.lineTo(zr1, y1); h2.lineTo(zBp - 0.06, y1); h2.closePath();
        sh.holes.push(h2);
      }
      g.add(extrudeShape(sh, 0.04, s * (ghW / 2), interior ? M.paintDS(o.color) : paint));
    }
    // pilar A di tepi kaca depan
    const aLen = Math.hypot(zb - zt, roofY - belt);
    const aAng = Math.atan2(zb - zt, roofY - belt);
    for (const s of [1, -1]) {
      const a = box(0.06, aLen, 0.07, paint, s * (ghW / 2 - 0.03), (belt + roofY) / 2, (zb + zt) / 2);
      a.rotation.x = aAng;
      g.add(a);
    }
  } else {
    // roadster: kaca depan + rollbar
    const wsH = (roofY - belt) * 0.75;
    const ws = box(W * 0.86, wsH, 0.02, M.glass(), 0, belt + wsH / 2, zb - wsH * 0.35);
    ws.rotation.x = -0.6;
    g.add(ws);
    for (const s of [1, -1]) {
      const bar = box(0.05, 0.42, 0.05, M.black(), s * W * 0.25, belt + 0.2, zRoof + 0.55);
      g.add(bar);
    }
  }

  // ---- detail luar ----
  g.add(box(W * 0.98, 0.16, 0.08, M.black(), 0, gc + 0.12, zF - 0.02)); // bumper depan
  g.add(box(W * 0.98, 0.16, 0.08, M.black(), 0, gc + 0.12, zR + 0.02)); // bumper belakang
  g.add(box(W * 0.46, 0.13, 0.03, M.black(), 0, hoodY - 0.27, zF + 0.005)); // gril
  const headLights = [], brakeLights = [], reverseLights = [];
  const headMat = interior ? M.head().clone() : M.head();
  for (const s of [1, -1]) {
    const hl = box(W * 0.2, 0.09, 0.04, headMat, s * W * 0.34, hoodY - 0.14, zF - 0.005);
    g.add(hl); headLights.push(hl);
    const tm = new THREE.MeshStandardMaterial({ color: 0x7a0c0c, emissive: 0xff1a1a, emissiveIntensity: 0.15, roughness: 0.3 });
    const tl = box(W * 0.18, 0.1, 0.04, tm, s * W * 0.36, deckY - 0.16, zR + 0.005);
    g.add(tl); brakeLights.push(tl);
    const rm = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.3 });
    const rl = box(W * 0.07, 0.06, 0.04, rm, s * W * 0.2, deckY - 0.2, zR + 0.004);
    g.add(rl); reverseLights.push(rl);
    if (o.body !== "roadster") g.add(box(0.05, 0.09, 0.14, paint, s * (W / 2 + 0.05), belt + 0.06, zb - 0.18)); // spion
  }

  // ---- roda ----
  const tireW = 0.21;
  const tireG = new THREE.CylinderGeometry(r, r, tireW, 20);
  tireG.rotateZ(Math.PI / 2);
  const rimG = new THREE.CylinderGeometry(r * 0.62, r * 0.62, tireW + 0.01, 10);
  rimG.rotateZ(Math.PI / 2);
  const spokeG = new THREE.BoxGeometry(tireW + 0.015, r * 1.1, 0.05);
  const wheels = [];
  for (const [zz, front] of [[zFA, true], [zRA, false]]) {
    for (const s of [1, -1]) {
      const steer = new THREE.Group();
      steer.position.set(s * (W / 2 - tireW / 2 + 0.02), r, zz);
      const spin = new THREE.Group();
      const t = new THREE.Mesh(tireG, M.rubber()); t.castShadow = true;
      spin.add(t);
      spin.add(new THREE.Mesh(rimG, M.rim()));
      const sp = new THREE.Mesh(spokeG, M.black());
      spin.add(sp);
      const sp2 = sp.clone(); sp2.rotation.x = Math.PI / 2; spin.add(sp2);
      steer.add(spin);
      g.add(steer);
      wheels.push({ steer, spin, front });
    }
  }

  const parts = { headLights, brakeLights, reverseLights, wheels };
  if (interior) Object.assign(parts, buildInterior(g, o, lay));
  g.userData.parts = parts;
  g.userData.layout = lay;
  return g;
}

function buildInterior(g, o, lay) {
  const { W, zb, belt, roofY, gc, zCabRear, zRoof } = lay;
  const im = M.interior();
  const driverX = -W * 0.23; // setir kanan: pengemudi di sisi kanan (-X)
  const floorY = gc + 0.15;
  // dasbor
  const cabRoom = zb - zCabRear;
  const dashD = cabRoom < 1.8 ? 0.36 : 0.5;
  g.add(box(W - 0.12, 0.22, dashD, im, 0, belt - 0.02, zb - dashD / 2 + 0.05));
  g.add(box(W - 0.12, belt - floorY - 0.2, 0.08, im, 0, (belt + floorY) / 2 - 0.12, zb - 0.02)); // dinding depan kaki
  // panel instrumen (kanvas)
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  let cluster = null;
  if (canvas) {
    canvas.width = 512; canvas.height = 192;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const cm = new THREE.MeshBasicMaterial({ map: tex });
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.16), cm);
    pl.position.set(driverX, belt + 0.1, zb - dashD + 0.08);
    pl.rotation.y = Math.PI; // menghadap ke belakang (ke pengemudi)
    pl.rotation.x = 0.35;
    g.add(pl);
    g.add(box(0.5, 0.08, 0.2, im, driverX, belt + 0.2, zb - dashD + 0.15)); // tudung panel
    cluster = { canvas, ctx: canvas.getContext("2d"), tex };
  }
  // kemudi
  const swPivot = new THREE.Group();
  swPivot.position.set(driverX, belt + 0.02, zb - dashD - 0.12);
  swPivot.rotation.x = 0.42;
  const wheelG = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.018, 8, 28), M.black());
  wheelG.add(rim);
  wheelG.add(box(0.07, 0.07, 0.05, M.black(), 0, 0, 0));
  for (const a of [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3]) {
    const sp = box(0.018, 0.17, 0.02, M.black(), 0, 0, 0);
    sp.geometry.translate(0, -0.085, 0);
    sp.rotation.z = a + Math.PI; // jari-jari bawah dan dua samping
    wheelG.add(sp);
  }
  wheelG.add(box(0.05, 0.02, 0.025, new THREE.MeshStandardMaterial({ color: 0xd23b2c }), 0, 0.185, 0)); // penanda tengah
  wheelG.rotation.y = Math.PI; // muka setir menghadap pengemudi
  swPivot.add(wheelG);
  const col = box(0.05, 0.05, 0.35, M.black(), 0, 0, 0.18);
  swPivot.add(col);
  g.add(swPivot);

  // kursi
  const seatZ = zb - dashD - (cabRoom < 1.8 ? 0.55 : 0.72);
  for (const x of [driverX, -driverX]) {
    g.add(box(0.5, 0.12, 0.5, M.seat(), x, floorY + 0.28, seatZ));
    const back = box(0.5, 0.62, 0.1, M.seat(), x, floorY + 0.62, seatZ - 0.28);
    back.rotation.x = -0.18;
    g.add(back);
    g.add(box(0.26, 0.16, 0.08, M.seat(), x, floorY + 1.0, seatZ - 0.36)); // sandaran kepala
  }
  if (o.body !== "roadster" && o.body !== "pickup" && seatZ - 0.9 > zCabRear) {
    g.add(box(W - 0.2, 0.12, 0.5, M.seat(), 0, floorY + 0.28, seatZ - 0.85));
    g.add(box(W - 0.2, 0.55, 0.1, M.seat(), 0, floorY + 0.6, seatZ - 1.12));
  }
  // konsol tengah
  const conZ0 = zb - dashD, conZ1 = seatZ - 0.15;
  g.add(box(0.24, belt - floorY - 0.15, 0.3, im, 0, (belt + floorY) / 2 - 0.08, conZ0 - 0.1));
  g.add(box(0.2, 0.2, conZ0 - conZ1, im, 0, floorY + 0.12, (conZ0 + conZ1) / 2));
  const consoleTopY = floorY + 0.22;

  // pelat pola persneling (kanvas kecil)
  const manual = o.trans === "MT";
  const gearZ = conZ0 - 0.32;
  let gatePlate = null;
  if (canvas) {
    const gc2 = document.createElement("canvas");
    gc2.width = 128; gc2.height = 128;
    drawGate(gc2.getContext("2d"), o);
    const gt = new THREE.CanvasTexture(gc2);
    gt.colorSpace = THREE.SRGBColorSpace;
    gatePlate = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), new THREE.MeshBasicMaterial({ map: gt }));
    gatePlate.rotation.x = -Math.PI / 2;
    gatePlate.rotation.z = Math.PI; // dibaca dari kursi pengemudi (menghadap +Z)
    gatePlate.position.set(0, consoleTopY + 0.005, gearZ);
    g.add(gatePlate);
  }
  const lever = new THREE.Group();
  lever.position.set(0, consoleTopY, gearZ);
  const stick = box(0.02, 0.24, 0.02, M.metal(), 0, 0.12, 0);
  lever.add(stick);
  const knob = new THREE.Mesh(manual ? new THREE.SphereGeometry(0.035, 12, 10) : new THREE.BoxGeometry(0.05, 0.08, 0.07), M.black());
  knob.position.y = 0.25;
  lever.add(knob);
  g.add(lever);
  // rem tangan
  const hb = new THREE.Group();
  hb.position.set(driverX * 0.35, floorY + 0.23, seatZ + 0.1);
  hb.add(box(0.04, 0.03, 0.3, M.black(), 0, 0, -0.15));
  g.add(hb);

  // pedal (urutan dari kiri pengemudi: kopling, rem, gas)
  const pedals = {};
  const pz = zb - 0.12;
  const defs = manual
    ? [["clutch", driverX + 0.19, 0.07], ["brake", driverX + 0.03, 0.08], ["gas", driverX - 0.13, 0.05]]
    : [["brake", driverX + 0.07, 0.12], ["gas", driverX - 0.12, 0.05]];
  for (const [name, x, w] of defs) {
    const p = new THREE.Group();
    p.position.set(x, floorY + 0.5, pz);
    const arm = box(0.02, 0.3, 0.02, M.metal(), 0, -0.15, 0);
    p.add(arm);
    const pad = box(w, name === "gas" ? 0.16 : 0.08, 0.02, M.rubber(), 0, -0.3, -0.02);
    p.add(pad);
    g.add(p);
    pedals[name] = p;
  }
  // panel pintu sisi dalam dan plafon
  g.add(box(W * 0.86, 0.02, (zb - zRoof) * 0.9, M.interior(), 0, roofY - 0.06, (zb + zRoof) / 2 - 0.1));
  // spion tengah
  g.add(box(0.22, 0.06, 0.02, M.black(), 0, roofY - 0.14, lay.zt - 0.08));

  const eyeY = Math.min(roofY - 0.13, floorY + 0.98);
  const eye = new THREE.Vector3(driverX, eyeY, seatZ - 0.12);
  return { steeringWheel: wheelG, gearLever: lever, handbrakeLever: hb, pedals, cluster, eye, manual };
}

// Pola gigi: posisi tuas untuk tiap gigi (x = kiri/kanan, z = maju/mundur).
export function gatePositions(spec) {
  if (spec.trans !== "MT") return { P: [0, 1], R: [0, 0.5], N: [0, 0], D: [0, -0.5] };
  const n = spec.gears.length;
  const pos = { N: [0, 0], 1: [1, 1], 2: [1, -1], 3: [0, 1], 4: [0, -1], 5: [-1, 1] };
  if (n >= 6) { pos[6] = [-1, -1]; pos.R = [2, 1]; } else pos.R = [-1, -1];
  return pos;
}

function drawGate(ctx, o) {
  ctx.fillStyle = "#1d1f23"; ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "#e8e8e8"; ctx.strokeStyle = "#9aa0a8"; ctx.lineWidth = 3;
  ctx.font = "bold 20px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  if (o.trans !== "MT") {
    ["P", "R", "N", "D"].forEach((t, i) => ctx.fillText(t, 64, 22 + i * 28));
    ctx.beginPath(); ctx.moveTo(40, 14); ctx.lineTo(40, 112); ctx.stroke();
    return;
  }
  const pos = gatePositions(o);
  // gambar jalur H (x kiri = +, dibaca dari kursi: kiri layar = kiri pengemudi)
  const X = (gx) => 64 - gx * 30, Y = (gz) => 64 - gz * 40;
  ctx.beginPath();
  const xs = Object.values(pos).map((p) => p[0]);
  ctx.moveTo(X(Math.max(...xs)), Y(0)); ctx.lineTo(X(Math.min(...xs)), Y(0));
  for (const [k, p] of Object.entries(pos)) { if (k === "N") continue; ctx.moveTo(X(p[0]), Y(0)); ctx.lineTo(X(p[0]), Y(p[1] * 0.8)); }
  ctx.stroke();
  for (const [k, p] of Object.entries(pos)) if (k !== "N") ctx.fillText(k, X(p[0]), Y(p[1]) + (p[1] > 0 ? 6 : -6));
}

// Perbarui bagian bergerak tiap frame.
export function updateCar(g, veh) {
  const parts = g.userData.parts;
  for (const w of parts.wheels) {
    w.spin.rotation.x = veh.wheelSpin;
    if (w.front) w.steer.rotation.y = veh.steer;
  }
  const braking = veh.pedals.brake > 0.05;
  for (const b of parts.brakeLights) b.material.emissiveIntensity = braking ? 2.2 : 0.35;
  const rev = veh.auto ? veh.sel === "R" : veh.gear === -1;
  for (const r of parts.reverseLights) r.material.emissiveIntensity = rev ? 1.8 : 0;
  if (parts.steeringWheel) {
    parts.steeringWheel.rotation.z = veh.steerWheel * Math.PI * 1.4;
    const gp = gatePositions(veh.spec);
    const key = veh.auto ? veh.sel : veh.gear === -1 ? "R" : veh.gear === 0 ? "N" : String(veh.gear);
    const [gx, gz] = gp[key] || [0, 0];
    const lev = parts.gearLever;
    if (veh.auto) { lev.position.z = lev.userData.z0 ?? (lev.userData.z0 = lev.position.z); lev.position.z = lev.userData.z0 + gz * 0.05; lev.rotation.set(0, 0, 0); }
    else { lev.rotation.z = -gx * 0.22; lev.rotation.x = gz * 0.3; }
    parts.handbrakeLever.rotation.x = veh.handbrake ? 0.5 : 0;
    const pd = parts.pedals;
    if (pd.clutch) pd.clutch.rotation.x = -veh.pedals.clutch * 0.55;
    if (pd.brake) pd.brake.rotation.x = -veh.pedals.brake * 0.45;
    if (pd.gas) pd.gas.rotation.x = -veh.pedals.gas * 0.4;
  }
}

// Gabungkan semua mesh statis per material (untuk mobil parkir) supaya draw call jauh lebih sedikit.
export function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    g.applyMatrix4(m);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [mat, list] of byMat) {
    let n = 0;
    for (const g of list) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
    let k = 0;
    for (const g of list) {
      pos.set(g.attributes.position.array, k * 3);
      if (g.attributes.normal) nor.set(g.attributes.normal.array, k * 3);
      k += g.attributes.position.count;
      g.dispose();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}
