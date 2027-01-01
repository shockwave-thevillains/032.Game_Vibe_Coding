// Daftar mobil. Angka adalah perkiraan dari spesifikasi yang dipublikasikan
// (tenaga, torsi, dimensi, bobot). Rasio gigi adalah pendekatan, bukan data pabrik.
// Nama model dan merek milik pemiliknya masing-masing; game ini tidak berafiliasi
// dengan mereka. Bentuk 3D adalah model low-poly buatan sendiri tanpa logo.

const RPM = (r) => (r * Math.PI) / 30; // rpm -> rad/s

// Kurva torsi mesin: titik [rpm, Nm] pada gas penuh.
function petrolNA(peakT, tRpm, kw, pRpm, redline) {
  const tAtP = (kw * 1000) / RPM(pRpm);
  return [
    [0, peakT * 0.45],
    [800, peakT * 0.68],
    [tRpm * 0.55, peakT * 0.86],
    [tRpm, peakT],
    [pRpm, Math.min(peakT, tAtP)],
    [redline, Math.min(peakT, tAtP) * 0.84],
    [redline + 600, 0],
  ];
}
function turbo(peakT, t0, t1, kw, pRpm, redline, idleFrac = 0.5) {
  const tAtP = (kw * 1000) / RPM(pRpm);
  return [
    [0, peakT * idleFrac * 0.8],
    [800, peakT * idleFrac],
    [t0, peakT],
    [t1, peakT],
    [pRpm, Math.min(peakT, tAtP)],
    [redline, Math.min(peakT, tAtP) * 0.85],
    [redline + 500, 0],
  ];
}

function car(o) {
  const c = Object.assign(
    {
      wheelR: 0.31,
      maxSteerDeg: 34,
      frontOH: 0.5, // porsi overhang depan dari (panjang - wheelbase)
      idle: 800,
      stall: 380,
      crr: 0.015,
      cda: 0.7,
      mu: 0.95,
      cylinders: 4,
      diesel: false,
      color: "#d33a2c",
    },
    o
  );
  c.frontOverhang = (c.length - c.wheelbase) * c.frontOH;
  c.rearOverhang = c.length - c.wheelbase - c.frontOverhang;
  c.peakTorque = Math.max(...c.curve.map((p) => p[1]));
  // Inersia mesin kira-kira ikut ukuran mesin.
  c.engineInertia = c.engineInertia || 0.09 + c.peakTorque * 0.00042;
  // Cadangan torsi pengatur stasioner (idle). Diesel lebih besar, khas diesel yang mudah merayap.
  c.idleReserve = c.idleReserve || c.peakTorque * (c.diesel ? 0.42 : 0.5);
  c.clutchCap = c.clutchCap || c.peakTorque * 1.6;
  return c;
}

export const CARS = [
  // ===================== MANUAL =====================
  car({
    id: "brio-rs-mt", name: "Honda Brio RS", trans: "MT", body: "hatch",
    length: 3.8, width: 1.68, height: 1.485, wheelbase: 2.405, mass: 990,
    curve: petrolNA(110, 4800, 66, 6000, 6800), redline: 6800,
    gears: [3.14, 1.87, 1.24, 0.95, 0.73], reverse: 3.3, final: 4.62, wheelR: 0.29,
    color: "#e8c21f", spec: "1.2 L bensin, 90 PS, 110 Nm, manual 5 percepatan",
  }),
  car({
    id: "avanza-mt", name: "Toyota Avanza 1.5", trans: "MT", body: "mpv",
    length: 4.395, width: 1.73, height: 1.7, wheelbase: 2.75, mass: 1200,
    curve: petrolNA(137, 4200, 78, 6000, 6400), redline: 6400,
    gears: [3.54, 1.91, 1.31, 1.0, 0.82], reverse: 3.55, final: 4.3, wheelR: 0.32,
    color: "#c9ccd1", spec: "1.5 L bensin, 106 PS, 137 Nm, manual 5 percepatan",
  }),
  car({
    id: "granmax-pu-mt", name: "Daihatsu Gran Max Pick Up", trans: "MT", body: "pickup",
    length: 4.29, width: 1.675, height: 1.86, wheelbase: 2.65, mass: 1050, frontOH: 0.3,
    curve: petrolNA(134, 4400, 71, 6000, 6300), redline: 6300,
    gears: [4.0, 2.2, 1.43, 1.0, 0.84], reverse: 4.2, final: 5.3, wheelR: 0.3, maxSteerDeg: 38,
    color: "#f2f2f2", spec: "1.5 L bensin, 97 PS, 134 Nm, manual 5 percepatan",
  }),
  car({
    id: "innova-d-mt", name: "Toyota Kijang Innova 2.4 Diesel", trans: "MT", body: "mpv",
    length: 4.735, width: 1.83, height: 1.795, wheelbase: 2.75, mass: 1780,
    curve: turbo(343, 1400, 2800, 110, 3400, 4400, 0.55), redline: 4400, idle: 750, stall: 380, diesel: true,
    gears: [4.31, 2.33, 1.44, 1.0, 0.84], reverse: 4.22, final: 3.73, wheelR: 0.34,
    color: "#2b2f36", spec: "2.4 L diesel turbo, 149 PS, 343 Nm, manual 5 percepatan",
  }),
  car({
    id: "l300-mt", name: "Mitsubishi L300 Pick Up", trans: "MT", body: "pickup",
    length: 4.53, width: 1.695, height: 1.915, wheelbase: 2.2, mass: 1350, frontOH: 0.08,
    curve: turbo(200, 1500, 2500, 73, 3500, 4000, 0.6), redline: 4000, idle: 750, stall: 380, diesel: true,
    gears: [4.31, 2.33, 1.44, 1.0, 0.86], reverse: 4.3, final: 4.88, wheelR: 0.33, maxSteerDeg: 38,
    color: "#1f4fa8", spec: "2.2 L diesel turbo, 99 PS, 200 Nm, manual 5 percepatan",
  }),
  car({
    id: "jimny-mt", name: "Suzuki Jimny", trans: "MT", body: "jeep",
    length: 3.48, width: 1.645, height: 1.72, wheelbase: 2.25, mass: 1090,
    curve: petrolNA(130, 4000, 75, 6000, 6300), redline: 6300,
    gears: [4.43, 2.5, 1.53, 1.0, 0.77], reverse: 5.0, final: 4.09, wheelR: 0.36,
    color: "#5f7d3a", spec: "1.5 L bensin, 102 PS, 130 Nm, manual 5 percepatan",
  }),
  car({
    id: "fortuner-mt", name: "Toyota Fortuner 2.4 G", trans: "MT", body: "suv",
    length: 4.795, width: 1.855, height: 1.835, wheelbase: 2.745, mass: 2010,
    curve: turbo(400, 1600, 2000, 110, 3400, 4400, 0.5), redline: 4400, idle: 750, stall: 380, diesel: true,
    gears: [4.78, 2.6, 1.6, 1.15, 0.86, 0.72], reverse: 4.3, final: 3.73, wheelR: 0.375, maxSteerDeg: 33,
    color: "#7a1f1f", spec: "2.4 L diesel turbo, 150 PS, 400 Nm, manual 6 percepatan",
  }),
  car({
    id: "civic-typer-mt", name: "Honda Civic Type R", trans: "MT", body: "hatch",
    length: 4.595, width: 1.89, height: 1.405, wheelbase: 2.735, mass: 1430,
    curve: turbo(420, 2600, 4000, 232, 6500, 7000, 0.35), redline: 7000,
    gears: [3.63, 2.12, 1.53, 1.13, 0.97, 0.81], reverse: 3.58, final: 4.11, wheelR: 0.34, maxSteerDeg: 32,
    cda: 0.62, color: "#f4f4f4", spec: "2.0 L bensin turbo, 315 PS, 420 Nm, manual 6 percepatan",
  }),
  car({
    id: "mx5-mt", name: "Mazda MX-5", trans: "MT", body: "roadster",
    length: 3.915, width: 1.735, height: 1.235, wheelbase: 2.31, mass: 1060, frontOH: 0.55,
    curve: petrolNA(205, 4000, 135, 7000, 7500), redline: 7500,
    gears: [5.09, 2.99, 2.03, 1.3, 1.0, 0.84], reverse: 4.6, final: 2.87, wheelR: 0.31, maxSteerDeg: 33,
    cda: 0.58, color: "#9b111e", spec: "2.0 L bensin, 184 PS, 205 Nm, manual 6 percepatan",
  }),
  car({
    id: "hellcat-mt", name: "Dodge Challenger SRT Hellcat", trans: "MT", body: "coupe",
    length: 5.027, width: 1.923, height: 1.45, wheelbase: 2.951, mass: 2000, cylinders: 8,
    curve: turbo(881, 3000, 4800, 527, 6000, 6200, 0.46), redline: 6200, idle: 700, stall: 360,
    gears: [2.66, 1.78, 1.3, 1.0, 0.8, 0.63], reverse: 2.9, final: 3.7, wheelR: 0.36, maxSteerDeg: 33,
    cda: 0.78, color: "#1c1c1c",
    spec: "6.2 L V8 supercharged, 717 hp, 881 Nm, manual 6 percepatan",
  }),

  // ===================== MATIC =====================
  car({
    id: "brio-rs-cvt", name: "Honda Brio RS CVT", trans: "CVT", body: "hatch",
    length: 3.8, width: 1.68, height: 1.485, wheelbase: 2.405, mass: 1020,
    curve: petrolNA(110, 4800, 66, 6000, 6800), redline: 6800,
    cvtLow: 2.53, cvtHigh: 0.41, reverse: 2.56, final: 5.5, wheelR: 0.29,
    color: "#3c6fd6", spec: "1.2 L bensin, 90 PS, 110 Nm, CVT dengan torque converter",
  }),
  car({
    id: "avanza-cvt", name: "Toyota Avanza 1.5 CVT", trans: "CVT", body: "mpv",
    length: 4.395, width: 1.73, height: 1.7, wheelbase: 2.75, mass: 1230,
    curve: petrolNA(137, 4200, 78, 6000, 6400), redline: 6400,
    cvtLow: 2.6, cvtHigh: 0.42, reverse: 2.6, final: 5.7, wheelR: 0.32,
    color: "#8a1c2b", spec: "1.5 L bensin, 106 PS, 137 Nm, CVT dengan torque converter",
  }),
  car({
    id: "fortuner-at", name: "Toyota Fortuner 2.8 GR Sport", trans: "AT", body: "suv",
    length: 4.795, width: 1.855, height: 1.835, wheelbase: 2.745, mass: 2150,
    curve: turbo(500, 1600, 2800, 150, 3400, 4400, 0.45), redline: 4400, idle: 750, stall: 380, diesel: true,
    gears: [3.6, 2.09, 1.49, 1.2, 1.0, 0.74], reverse: 3.28, final: 3.58, wheelR: 0.375, maxSteerDeg: 33,
    color: "#efefef", spec: "2.8 L diesel turbo, 204 PS, 500 Nm, otomatis 6 percepatan",
  }),
  car({
    id: "pajero-at", name: "Mitsubishi Pajero Sport Dakar", trans: "AT", body: "suv",
    length: 4.825, width: 1.815, height: 1.835, wheelbase: 2.8, mass: 2100,
    curve: turbo(430, 2500, 2500, 133, 3500, 4300, 0.45), redline: 4300, idle: 750, stall: 380, diesel: true,
    gears: [4.8, 3.2, 2.1, 1.67, 1.29, 1.0, 0.84, 0.67], reverse: 3.53, final: 3.1, wheelR: 0.37, maxSteerDeg: 33,
    color: "#3b3f44", spec: "2.4 L diesel turbo, 181 PS, 430 Nm, otomatis 8 percepatan",
  }),
  car({
    id: "hellcat-at", name: "Dodge Challenger SRT Hellcat", trans: "AT", body: "coupe",
    length: 5.027, width: 1.923, height: 1.45, wheelbase: 2.951, mass: 2040, cylinders: 8,
    curve: turbo(881, 3000, 4800, 527, 6000, 6200, 0.46), redline: 6200, idle: 700, stall: 360,
    gears: [4.71, 3.14, 2.11, 1.67, 1.29, 1.0, 0.84, 0.67], reverse: 3.53, final: 2.62, wheelR: 0.36, maxSteerDeg: 33,
    cda: 0.78, color: "#e0641b", spec: "6.2 L V8 supercharged, 717 hp, 881 Nm, otomatis 8 percepatan",
  }),
];

export function carById(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

export function isManual(spec) {
  return spec.trans === "MT";
}

export function torqueAt(curve, rpm) {
  if (rpm <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [r1, t1] = curve[i];
    if (rpm <= r1) {
      const [r0, t0] = curve[i - 1];
      return t0 + ((t1 - t0) * (rpm - r0)) / (r1 - r0);
    }
  }
  return 0;
}

export const rpmToRad = RPM;
