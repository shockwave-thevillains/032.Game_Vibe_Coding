import { CARS } from "../src/cars.js";
import { Vehicle } from "../src/physics.js";
const dt = 1/240;
function run(v, secs, keys, hook) { for (let t=0;t<secs;t+=dt){ if(hook) hook(t); v.controls(dt, keys); v.step(dt);} }
const res=[];
for (const spec of CARS) {
  const out={car:spec.name, trans:spec.trans};
  if (spec.trans==="MT") {
    // 1. slow release in 1st, no gas
    let v=new Vehicle(spec); v.handbrake=false;
    v.pedals.clutch=1; v.selectGear(1);
    let minRpm=9e9;
    run(v, 8, {clutch:false}, ()=>{ if(v.running) minRpm=Math.min(minRpm,v.rpm); });
    out.slowRelease = v.running ? `jalan ${v.kmh.toFixed(1)} km/j, rpm min ${minRpm.toFixed(0)}, rpm ${v.rpm.toFixed(0)}` : "MATI";
    // 2. dump clutch
    v=new Vehicle(spec); v.handbrake=false; v.pedals.clutch=1; v.selectGear(1); v.pedals.clutch=0.0;
    run(v, 2, {clutch:false});
    out.dump = v.running ? `hidup ${v.kmh.toFixed(1)}` : "MATI (benar)";
    // 3. release with brake held
    v=new Vehicle(spec); v.handbrake=false; v.pedals.clutch=1; v.selectGear(1);
    run(v, 8, {clutch:false, brake:true});
    out.brakeHeld = v.running ? `hidup ${v.kmh.toFixed(2)}` : "MATI (benar)";
    // 4. reverse slow release
    v=new Vehicle(spec); v.handbrake=false; v.pedals.clutch=1; v.selectGear(-1);
    run(v, 8, {clutch:false});
    out.reverse = v.running ? `${v.kmh.toFixed(1)} km/j` : "MATI";
    // 5. handbrake on, release clutch
    v=new Vehicle(spec); v.pedals.clutch=1; v.selectGear(1);
    run(v, 8, {clutch:false});
    out.handbrakeOn = v.running ? `hidup ${v.kmh.toFixed(2)}` : "MATI (benar)";
    // 6. full gas accel in 1st from rolling with clutch half, 0-40
    v=new Vehicle(spec); v.handbrake=false; v.pedals.clutch=1; v.selectGear(1);
    let t40=null; let tt=0;
    run(v, 12, {clutch:false, gas:true}, ()=>{ tt+=dt; if(t40===null && v.kmh>=40) t40=tt; });
    out.gasLaunch = `${v.running?'hidup':'MATI'} t40=${t40?.toFixed(2)} rpm ${v.rpm.toFixed(0)} ${v.kmh.toFixed(0)}km/j`;
  } else {
    let v=new Vehicle(spec); v.handbrake=false; v.pedals.brake=1; v.selectAuto("D");
    run(v, 8, {});
    out.creep = `${v.kmh.toFixed(1)} km/j, rpm ${v.rpm.toFixed(0)}, ${v.gearLabel()}`;
    v=new Vehicle(spec); v.handbrake=false; v.pedals.brake=1; v.selectAuto("D");
    run(v, 5, {brake:true});
    out.brakeHold = `${v.kmh.toFixed(2)} km/j rpm ${v.rpm.toFixed(0)} ${v.running?'hidup':'MATI'}`;
    v=new Vehicle(spec); v.handbrake=false; v.pedals.brake=1; v.selectAuto("R");
    run(v, 8, {});
    out.creepR = `${v.kmh.toFixed(1)} km/j`;
    v=new Vehicle(spec); v.handbrake=false; v.pedals.brake=1; v.selectAuto("D");
    let t40=null, tt=0;
    run(v, 15, {gas:true}, ()=>{tt+=dt; if(t40===null&&v.kmh>=40)t40=tt;});
    out.gas = `t40=${t40?.toFixed(2)} ${v.kmh.toFixed(0)} km/j ${v.gearLabel()} rpm ${v.rpm.toFixed(0)}`;
  }
  res.push(out);
}
for (const r of res) console.log(JSON.stringify(r));
