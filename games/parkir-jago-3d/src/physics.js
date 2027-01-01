// Fisika mobil: mesin, kopling gesek, girboks manual, torque converter (matic/CVT),
// rem, dan gerak kinematik sepeda (pas untuk kecepatan parkir).
// Satuan SI: meter, detik, kg, Newton, rad/s.
import { torqueAt, rpmToRad } from "./cars.js";

const G = 9.81;
const ETA = 0.9; // efisiensi transmisi
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sgn = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);

// Keterlibatan kopling dari posisi pedal (0 = dilepas, 1 = diinjak penuh).
// Titik gigit (bite) mulai di 0.74 dan kopling menyatu penuh di 0.2.
export function clutchEngagement(pedal) {
  const t = clamp((0.74 - pedal) / 0.54, 0, 1);
  const s = t * t * (3 - 2 * t);
  return Math.pow(s, 2);
}

export class Vehicle {
  constructor(spec, settings = {}) {
    this.spec = spec;
    this.settings = Object.assign({ clutchRelease: 0.35, antiStall: false, steerSpeed: 1.6 }, settings);
    this.auto = spec.trans !== "MT";
    this.cvt = spec.trans === "CVT";
    this.Ie = spec.engineInertia;
    const stallW = rpmToRad(2300);
    this.tcK = (spec.peakTorque * 0.85) / (stallW * stallW);
    this.reset(0, 0, 0);
  }

  reset(x, z, heading) {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.v = 0;
    this.yawRate = 0;
    this.steerWheel = 0; // -1..1
    this.steer = 0; // rad, + = kiri
    this.wheelSpin = 0;
    this.w = rpmToRad(this.spec.idle);
    this.running = true;
    this.crank = 0;
    this.revCut = false;
    this.gear = 0; // manual: -1 R, 0 N, 1..n
    this.sel = "P"; // matic: P R N D
    this.autoGear = 1;
    this.shiftT = 0;
    this.cvtRatio = this.spec.cvtLow || 1;
    this.clutchLocked = false;
    this.clutchSlip = 0;
    this.pedals = { clutch: 0, brake: 0, gas: 0 };
    this.handbrake = true;
    this.events = [];
    this.driveForce = 0;
    this.load = 0;
    if (!this.auto) this.gear = 0;
  }

  emit(type, text) {
    this.events.push({ type, text });
  }

  get rpm() {
    return (this.w * 30) / Math.PI;
  }
  get kmh() {
    return this.v * 3.6;
  }

  gearLabel() {
    if (this.auto) return this.sel === "D" ? (this.cvt ? "D" : "D" + this.autoGear) : this.sel;
    return this.gear === -1 ? "R" : this.gear === 0 ? "N" : String(this.gear);
  }

  // Rasio total dari mesin ke roda (bertanda: negatif = mundur).
  ratio() {
    const s = this.spec;
    if (this.auto) {
      if (this.sel === "R") return -s.reverse * s.final;
      if (this.sel !== "D") return 0;
      if (this.cvt) return this.cvtRatio * s.final;
      return s.gears[this.autoGear - 1] * s.final;
    }
    if (this.gear === -1) return -s.reverse * s.final;
    if (this.gear === 0) return 0;
    return s.gears[this.gear - 1] * s.final;
  }

  // ---------- Input ----------
  controls(dt, k) {
    const p = this.pedals;
    p.gas = k.gas ? Math.min(1, p.gas + 1.3 * dt) : Math.max(0, p.gas - 5 * dt);
    p.brake = k.brake ? Math.min(1, p.brake + 2.6 * dt) : Math.max(0, p.brake - 6 * dt);
    if (!this.auto) {
      p.clutch = k.clutch
        ? Math.min(1, p.clutch + 5 * dt)
        : Math.max(0, p.clutch - this.settings.clutchRelease * (p.clutch > 0.2 && p.clutch < 0.74 ? 0.55 : 1) * dt);
    }
    const sp = this.settings.steerSpeed;
    if (k.left && !k.right) this.steerWheel = Math.min(1, this.steerWheel + sp * dt);
    else if (k.right && !k.left) this.steerWheel = Math.max(-1, this.steerWheel - sp * dt);
    else {
      // Setir kembali ke tengah sendiri hanya saat mobil bergerak, seperti mobil sungguhan.
      const c = Math.min(Math.abs(this.steerWheel), Math.abs(this.v) * 0.18 * dt);
      this.steerWheel -= sgn(this.steerWheel) * c;
    }
    this.steer = this.steerWheel * (this.spec.maxSteerDeg * Math.PI) / 180;
  }

  // ---------- Aksi ----------
  selectGear(g) {
    if (this.auto) return false;
    if (g > this.spec.gears.length) return false;
    if (g === this.gear) return true;
    if (this.running && this.pedals.clutch < 0.85) {
      this.emit("grind", "Krek! Injak kopling penuh dulu (tahan Q) sebelum pindah gigi.");
      return false;
    }
    if (g === -1 && this.v > 0.6) {
      this.emit("grind", "Hentikan mobil dulu sebelum masuk gigi mundur.");
      return false;
    }
    if (g > 0 && this.v < -0.8) {
      this.emit("grind", "Hentikan mobil dulu sebelum masuk gigi maju.");
      return false;
    }
    this.gear = g;
    this.clutchLocked = false;
    this.emit("shift", "");
    return true;
  }

  selectAuto(sel) {
    if (!this.auto || sel === this.sel) return true;
    if (sel === "P" && Math.abs(this.v) > 0.4) {
      this.emit("grind", "Hentikan mobil dulu sebelum masuk P.");
      return false;
    }
    if (this.sel === "P" && this.pedals.brake < 0.3) {
      this.emit("grind", "Injak rem (S) untuk keluar dari P.");
      return false;
    }
    if (sel === "R" && this.v > 1.0) {
      this.emit("grind", "Transmisi menolak R saat mobil masih maju.");
      return false;
    }
    if (sel === "D" && this.v < -1.0) {
      this.emit("grind", "Transmisi menolak D saat mobil masih mundur.");
      return false;
    }
    this.sel = sel;
    if (sel === "D") this.autoGear = 1;
    this.shiftT = 0.25;
    this.emit("shift", "");
    return true;
  }

  toggleHandbrake() {
    this.handbrake = !this.handbrake;
    this.emit("handbrake", this.handbrake ? "Rem tangan ditarik" : "Rem tangan dilepas");
  }

  toggleEngine() {
    if (this.running || this.crank > 0) {
      this.running = false;
      this.crank = 0;
      this.emit("engineoff", "Mesin dimatikan.");
      return;
    }
    if (this.auto) {
      if (this.sel !== "P" && this.sel !== "N") {
        this.emit("warn", "Pindah ke P atau N untuk menyalakan mesin.");
        return;
      }
    } else if (this.gear !== 0 && this.pedals.clutch < 0.8) {
      this.emit("warn", "Injak kopling (Q) atau pindah ke N untuk menyalakan mesin.");
      return;
    }
    this.crank = 0.7;
    this.emit("crank", "");
  }

  isSecured() {
    return Math.abs(this.v) < 0.05 && (this.handbrake || (this.auto && this.sel === "P"));
  }

  // ---------- Simulasi ----------
  engineTorque() {
    const s = this.spec;
    const w = Math.max(0, this.w);
    const rpm = (w * 30) / Math.PI;
    const fricMul = s.diesel ? 1.3 : 1;
    const fric = s.peakTorque * (0.04 + 0.0003 * w) * fricMul * Math.min(1, w / 10);
    if (!this.running) return { te: -fric, thr: 0 };
    const wIdle = rpmToRad(s.idle);
    const tIdleWot = torqueAt(s.curve, s.idle);
    const fricIdle = s.peakTorque * (0.04 + 0.0003 * wIdle) * fricMul;
    let reserve = s.idleReserve * (this.settings.antiStall ? 2.2 : 1);
    const ff = fricIdle / tIdleWot;
    const idleThr = clamp(ff + (3.5 * (wIdle - w)) / wIdle, 0, ff + reserve / tIdleWot);
    let thr = Math.max(this.pedals.gas, idleThr);
    if (rpm > s.redline) this.revCut = true;
    else if (rpm < s.redline - 250) this.revCut = false;
    if (this.revCut) thr = 0;
    return { te: thr * torqueAt(s.curve, rpm) - fric, thr };
  }

  step(dt) {
    const s = this.spec;
    const m = s.mass * 1.04;
    const r = s.wheelR;

    // Starter
    if (this.crank > 0) {
      this.crank -= dt;
      this.w = Math.max(this.w, rpmToRad(220));
      if (this.crank <= 0) {
        this.crank = 0;
        this.running = true;
        this.w = rpmToRad(s.idle * 1.2);
        this.emit("start", "Mesin menyala.");
      }
    }

    // Matic: perpindahan gigi otomatis / rasio CVT
    if (this.auto && this.sel === "D") this.autoShift(dt);
    if (this.shiftT > 0) this.shiftT -= dt;

    const Gr = this.ratio();
    const { te, thr } = this.engineTorque();
    this.load = thr;
    const v = this.v;
    const aero = 0.5 * 1.2 * s.cda * v * Math.abs(v);
    const mg = s.mass * G;
    const fricCap =
      s.crr * mg + this.pedals.brake * Math.min(1.0, s.mu) * mg + (this.handbrake ? 0.45 * mg : 0);
    const driveLimit = s.mu * mg * 0.62;

    let Fd = 0;
    let engineLoadT = 0; // torsi yang ditarik dari mesin
    let lockAfter = false;

    if (this.auto) {
      if (this.sel === "P") {
        // Pasak parkir mengunci roda.
        this.v = Math.abs(v) < 0.6 ? 0 : v * 0.9;
      }
      if (Gr !== 0 && this.crank <= 0) {
        const wt = (v * Gr) / r;
        const w = Math.max(0, this.w);
        let tImp = this.tcK * (w * w - wt * Math.abs(wt));
        const sr = wt / Math.max(w, 1);
        let tr = 1;
        if (tImp > 0 && sr < 0.85) tr = 2.0 - sr / 0.85;
        tr = clamp(tr, 1, 2.2);
        engineLoadT = tImp;
        let tTurb = tImp * tr * (this.shiftT > 0 ? 0.55 : 1);
        Fd = (tTurb * ETA * Gr) / r;
      } else {
        engineLoadT = 0.02 * this.w;
      }
      this.clutchSlip = 0;
    } else {
      const C = Gr !== 0 ? s.clutchCap * clutchEngagement(this.pedals.clutch) : 0;
      if (C > 0) {
        const J = (m * r * r) / (Gr * Gr);
        const wg = (v * Gr) / r;
        const d = this.w - wg;
        if (Math.abs(v) < 0.02) {
          // Mobil diam: cek apakah kopling cukup kuat untuk melawan rem/gesekan.
          let T;
          if (Math.abs(d) > 0.5) T = C * sgn(d);
          else T = clamp(te, -C, C);
          const f = (T * ETA * Gr) / r;
          if (Math.abs(f) <= fricCap) {
            this.v = 0;
            if (Math.abs(d) > 0.5) {
              engineLoadT = T;
            } else {
              // terkunci ke roda yang diam => mesin ikut berhenti
              engineLoadT = te;
              this.w = 0;
            }
            Fd = 0;
          } else {
            engineLoadT = T;
            Fd = f;
          }
          this.clutchLocked = false;
        } else {
          const Rf = aero + fricCap * sgn(v);
          const tLock = (J * te + (this.Ie * Rf * r) / Gr) / (J + this.Ie * ETA);
          let T;
          if (this.clutchLocked && Math.abs(d) < 2 && Math.abs(tLock) <= C) {
            T = tLock;
            lockAfter = true;
          } else {
            T = C * sgn(d !== 0 ? d : tLock);
            this.clutchLocked = false;
          }
          engineLoadT = T;
          Fd = (T * ETA * Gr) / r;
        }
        this.clutchSlip = Math.abs(d) * C;
      } else {
        this.clutchLocked = false;
        this.clutchSlip = 0;
      }
    }

    Fd = clamp(Fd, -driveLimit, driveLimit);
    this.driveForce = Fd;

    // Integrasi kendaraan dengan gesekan statis (rem, rem tangan, hambatan gulir).
    const v0 = this.v;
    if (Math.abs(v0) < 0.02 && !(this.auto && this.sel === "P")) {
      const net = Fd - aero;
      if (Math.abs(net) <= fricCap) this.v = 0;
      else this.v = v0 + ((net - sgn(net) * fricCap) / m) * dt;
    } else if (!(this.auto && this.sel === "P")) {
      const a = (Fd - aero - fricCap * sgn(v0)) / m;
      let nv = v0 + a * dt;
      if (sgn(nv) !== sgn(v0) && Math.abs(Fd) <= fricCap) nv = 0;
      this.v = nv;
    }

    // Integrasi mesin
    const wPrev = this.w;
    this.w += ((te - engineLoadT) / this.Ie) * dt;
    if (!this.auto && Gr !== 0) {
      const wg = (this.v * Gr) / r;
      if (lockAfter) {
        this.w = wg;
        this.clutchLocked = true;
      } else if (this.pedals.clutch < 0.74 && sgn(this.w - wg) !== sgn(wPrev - (v0 * Gr) / r)) {
        // Selip berubah arah dalam satu langkah => kopling menyatu.
        this.w = wg;
        this.clutchLocked = true;
      }
    }
    if (this.w < 0) this.w = 0;

    // Mesin mati
    if (this.running && this.w < rpmToRad(s.stall * (this.settings.antiStall ? 0.75 : 1))) {
      this.running = false;
      this.emit("stall", "Mesin mati! Tekan E untuk menyalakan lagi.");
    }

    // Kinematika (model sepeda, acuan poros belakang)
    const L = s.wheelbase;
    let yaw = (this.v * Math.tan(this.steer)) / L;
    const yawMax = (s.mu * G) / Math.max(Math.abs(this.v), 0.1);
    yaw = clamp(yaw, -yawMax, yawMax);
    this.yawRate = yaw;
    const dc = s.length / 2 - s.rearOverhang;
    const fx0 = Math.sin(this.heading), fz0 = Math.cos(this.heading);
    let rx = this.x - fx0 * dc, rz = this.z - fz0 * dc;
    const hMid = this.heading + yaw * dt * 0.5;
    rx += Math.sin(hMid) * this.v * dt;
    rz += Math.cos(hMid) * this.v * dt;
    this.heading += yaw * dt;
    this.x = rx + Math.sin(this.heading) * dc;
    this.z = rz + Math.cos(this.heading) * dc;
    this.wheelSpin += (this.v / r) * dt;
  }

  autoShift(dt) {
    const s = this.spec;
    const r = s.wheelR;
    const gas = this.pedals.gas;
    const wheelW = Math.abs(this.v) / r;
    if (this.cvt) {
      const targetRpm = 1250 + Math.pow(gas, 1.2) * (s.redline * 0.82 - 1250);
      const want = clamp(rpmToRad(targetRpm) / Math.max(wheelW * s.final, 0.01), s.cvtHigh, s.cvtLow);
      this.cvtRatio += (want - this.cvtRatio) * Math.min(1, 2.5 * dt);
      return;
    }
    if (this.shiftT > 0) return;
    const n = s.gears.length;
    const inRpm = (wheelW * s.gears[this.autoGear - 1] * s.final * 30) / Math.PI;
    const top = s.redline * 0.9;
    const up = 1500 + gas * (top - 1500);
    const down = 950 + gas * (s.redline * 0.5 - 950);
    if (this.autoGear < n && inRpm > up) {
      this.autoGear++;
      this.shiftT = 0.35;
      this.emit("autoshift", "");
    } else if (this.autoGear > 1 && inRpm < down) {
      this.autoGear--;
      this.shiftT = 0.3;
      this.emit("autoshift", "");
    }
  }

  // Empat sudut badan mobil (untuk tabrakan dan cek parkir).
  corners(pad = 0) {
    const s = this.spec;
    const hl = s.length / 2 + pad, hw = s.width / 2 + pad;
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = fz, rz = -fx; // vektor ke kiri
    const pts = [];
    for (const [a, b] of [[hl, hw], [hl, -hw], [-hl, -hw], [-hl, hw]]) {
      pts.push([this.x + fx * a + rx * b, this.z + fz * a + rz * b]);
    }
    return pts;
  }
}
