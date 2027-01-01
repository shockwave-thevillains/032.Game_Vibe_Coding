// Suara mesin sintetis (WebAudio), sensor parkir, starter, dan benturan.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.beepT = 0;
  }
  ensure() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(c.destination);
    // mesin: dua osilator + noise melalui filter lowpass
    this.filter = c.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 600;
    this.engGain = c.createGain();
    this.engGain.gain.value = 0;
    this.filter.connect(this.engGain);
    this.engGain.connect(this.master);
    this.o1 = c.createOscillator(); this.o1.type = "sawtooth";
    this.o2 = c.createOscillator(); this.o2.type = "square";
    const g1 = c.createGain(); g1.gain.value = 0.5;
    const g2 = c.createGain(); g2.gain.value = 0.25;
    this.o1.connect(g1); g1.connect(this.filter);
    this.o2.connect(g2); g2.connect(this.filter);
    const buf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = c.createBufferSource(); this.noise.buffer = buf; this.noise.loop = true;
    this.noiseGain = c.createGain(); this.noiseGain.gain.value = 0.05;
    this.noise.connect(this.noiseGain); this.noiseGain.connect(this.filter);
    this.o1.start(); this.o2.start(); this.noise.start();
  }
  resume() { this.ensure(); if (this.ctx && this.ctx.state === "suspended") this.ctx.resume(); }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }
  engine(veh, dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const cyl = veh.spec.cylinders || 4;
    const rpm = veh.crank > 0 ? 250 + Math.random() * 60 : veh.rpm;
    const fire = (rpm / 60) * (cyl / 2);
    const on = veh.running || veh.crank > 0;
    const load = veh.load || 0;
    this.o1.frequency.setTargetAtTime(Math.max(20, fire), t, 0.02);
    this.o2.frequency.setTargetAtTime(Math.max(10, fire * 0.5), t, 0.02);
    this.filter.frequency.setTargetAtTime(300 + rpm * 0.35 + load * 900, t, 0.05);
    this.noiseGain.gain.setTargetAtTime(veh.spec.diesel ? 0.12 : 0.04, t, 0.1);
    const vol = on ? 0.12 + load * 0.22 + Math.min(rpm / 7000, 1) * 0.12 : 0;
    this.engGain.gain.setTargetAtTime(vol, t, 0.05);
  }
  beep(freq = 1800, dur = 0.06, vol = 0.18) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = "sine"; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g); g.connect(this.master);
    o.start(); o.stop(c.currentTime + dur + 0.02);
  }
  // sensor parkir: makin dekat makin cepat, di bawah 30 cm bunyi terus
  sensor(dist, dt) {
    if (!this.ctx || dist > 1.5) { this.beepT = 0; return; }
    if (dist < 0.3) { this.beepT -= dt; if (this.beepT <= 0) { this.beep(2000, 0.09, 0.14); this.beepT = 0.08; } return; }
    const period = 0.12 + (dist - 0.3) * 0.5;
    this.beepT -= dt;
    if (this.beepT <= 0) { this.beep(2000, 0.05, 0.14); this.beepT = period; }
  }
  thump() {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = "triangle"; o.frequency.setValueAtTime(140, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(40, c.currentTime + 0.3);
    g.gain.setValueAtTime(0.6, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 0.35);
    o.connect(g); g.connect(this.master); o.start(); o.stop(c.currentTime + 0.4);
  }
  grind() { this.beep(120, 0.25, 0.25); this.beep(95, 0.25, 0.2); }
  click() { this.beep(900, 0.03, 0.08); }
  win() { [660, 880, 1100].forEach((f, i) => setTimeout(() => this.beep(f, 0.18, 0.15), i * 130)); }
}
