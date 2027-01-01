import { CARS, carById } from "../src/cars.js";
import { buildLevel, hits, parkCheck, boxCorners, carGeom, LEVEL_COUNT } from "../src/levels.js";
const ids = process.argv[2] ? process.argv[2].split(",") : ["brio-rs-mt","l300-mt","hellcat-mt","fortuner-at"];
const levels = process.argv[3] ? process.argv[3].split("-").map(Number) : [1, LEVEL_COUNT];
function carPts(spec, x, z, h, pad=0) {
  const hl=spec.length/2+pad, hw=spec.width/2+pad; const fx=Math.sin(h), fz=Math.cos(h), lx=fz, lz=-fx;
  return [[hl,hw],[hl,-hw],[-hl,-hw],[-hl,hw]].map(([a,b])=>[x+fx*a+lx*b, z+fz*a+lz*b]);
}
function collides(level, pts, h) { for (const o of level.obstacles) if (hits(pts, h, o)) return o; return null; }
// Hybrid A* kinematik
function plan(level, spec, maxNodes=+(process.env.MAXN||250000)) {
  const g = carGeom(spec); const L = spec.wheelbase; const dc = spec.length/2 - spec.rearOverhang;
  const steers = [-1, -0.5, 0, 0.5, 1].map(s=>s*spec.maxSteerDeg*Math.PI/180);
  const step = 0.5; const res = 0.25, angRes = Math.PI/36;
  const key = (x,z,h)=>`${Math.round(x/res)},${Math.round(z/res)},${Math.round((((h%(2*Math.PI))+2*Math.PI)%(2*Math.PI))/angRes)}`;
  const t = level.target;
  const start = {x:level.start.x, z:level.start.z, h:level.start.heading, g:0, dir:1};
  const heur = (n)=> Math.hypot(n.x-t.x, n.z-t.z);
  const open = [start]; const seen = new Set([key(start.x,start.z,start.h)]);
  let count=0;
  // binary heap
  const heap=[]; const push=(n)=>{heap.push(n);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(heap[p].f<=heap[i].f)break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p;}};
  const pop=()=>{const top=heap[0];const last=heap.pop();if(heap.length){heap[0]=last;let i=0;for(;;){const l=2*i+1,r=l+1;let m=i;if(l<heap.length&&heap[l].f<heap[m].f)m=l;if(r<heap.length&&heap[r].f<heap[m].f)m=r;if(m===i)break;[heap[m],heap[i]]=[heap[i],heap[m]];i=m;}}return top;};
  start.f=heur(start); push(start);
  while(heap.length && count<maxNodes){
    const n=pop(); count++;
    const pts=carPts(spec,n.x,n.z,n.h);
    if (parkCheck(level, pts, n.h).ok) return {ok:true, nodes:count, cost:n.g};
    for (const dir of [1,-1]) for (const st of steers) {
      let x=n.x,z=n.z,h=n.h, bad=false;
      for (let i=0;i<4;i++){ // sub-steps
        const ds=dir*step/4;
        let rx=x-Math.sin(h)*dc, rz=z-Math.cos(h)*dc;
        const dh = ds*Math.tan(st)/L; const hm=h+dh/2;
        rx+=Math.sin(hm)*ds; rz+=Math.cos(hm)*ds; h+=dh;
        x=rx+Math.sin(h)*dc; z=rz+Math.cos(h)*dc;
        if (collides(level, carPts(spec,x,z,h,0.03), h)) {bad=true;break;}
      }
      if(bad) continue;
      const k=key(x,z,h); if(seen.has(k)) continue; seen.add(k);
      const gc = n.g + step*(dir<0?1.3:1) + (dir!==n.dir?2.5:0) + Math.abs(st)*0.05;
      const c={x,z,h,g:gc,dir}; c.f=gc+heur(c)*1.6; push(c);
    }
  }
  return {ok:false, nodes:count};
}
let fails=0;
for (const id of ids) {
  const spec=carById(id); const out=[];
  for (let n=levels[0]; n<=levels[1]; n++) {
    const lv=buildLevel(n, spec);
    if (process.env.TPL && !process.env.TPL.split(",").includes(lv.plan.template)) continue;
    const sp=carPts(spec, lv.start.x, lv.start.z, lv.start.heading);
    const c=collides(lv, sp, lv.start.heading);
    const tb = lv.obstacles.find(o=> hits(boxCorners(lv.target), lv.target.rot, o));
    let msg='';
    if (c) msg+=` START-TABRAK(${c.kind})`;
    if (tb) msg+=` TARGET-TERHALANG(${tb.kind})`;
    const p = plan(lv, spec);
    if(!p.ok) msg+=` TAK-TERPECAHKAN(${p.nodes})`;
    if (msg) { fails++; out.push(`L${n} ${lv.plan.template} d=${lv.plan.d.toFixed(2)}${msg}`); }
  }
  console.log(id, out.length? out.join('\n  '): 'semua level lolos');
}
console.log('gagal total', fails);
