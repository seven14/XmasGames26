// Santa's Coming (Silent Night, Endless Hall). Gameplay from the uploaded demo; see index.html.

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
// Naughty: 100 per trap sprung (fake exit, sprint loop), 250 for getting caught.
const NAUGHTY = { perTrap: 100, caught: 250, cap: 500 };
const BELL_REGEN = 25;   // seconds until a collected bell rings back
// Escaping is the goal, so it pays: a calm three-bell escape should never
// count as a low score (story.js PENALTY.belowShare).
const ESCAPE_BONUS = 300;
// Points are ★ list points: a bell is worth BELL × your danger multiplier (1× to 5×).
// A calm three-bell escape is about 480; daring runs reach the 1000 cap.
const BELL = 60;
// Objectives: each run deals 3. The front door needs 3 bells and at least
// one objective done. Each pays on its own; Edit the List also takes 50 ◆
// off the run.
const OBJECTIVES = [
  { id: 'cookie', name: 'Cookie Thief', line: 'Take the cookie off Santa’s plate in the Kitchen.', pays: 120 },
  { id: 'list', name: 'Edit the List', line: 'Stand at the Naughty List in the Study for 3 seconds.', pays: 150 },
  { id: 'sack', name: 'Sack Raid', line: 'Take a present from Santa’s sack. He will hear it.', pays: 200 },
  { id: 'light', name: 'Light Feet', line: 'Take a bell without sprinting in that room.', pays: 100 },
  { id: 'run', name: 'Bell Run', line: 'Ring 5 bells in one run.', pays: 150 },
  { id: 'shave', name: 'Close Shave', line: 'Get within 2.5 metres of Santa, then get away.', pays: 100 }
];
const LIST_EDIT = 50, LIST_SECONDS = 3;
// Table play (XG26.context.table). Last Elf Standing is the Sibling Rivalry mode.
const TABLE = XG?.context?.table || null;
const AT_TABLE = !!TABLE && TABLE.game === 'santas-coming';
const ARENA = { round: 240, doorAt: 60, shift: 45, warn: 3, posHz: 8, snitchGap: 10, snitchPay: 50, snitchWindow: 12, speedUp: .05, stale: 3, gone: 15 };
const ARENA_START = [[-5, 0, -5.6], [5, 0, -5.6], [-5, 0, 6], [5, 0, 6]];   // the foyer's corners
const SYM = ['●', '▲', '■', '◆'];
// The Heist (Family Effort): a team bell quota opens the door, caught elves
// wait in Santa's sack for a rescue. The other modes have Snitches.
const HEIST = AT_TABLE && TABLE.mode === 'effort';
const HEIST_QUOTA = 3, RESCUE_SECONDS = 3;   // bells per player; seconds at the sack to free someone
const arena = { seats: [], order: [], names: {}, status: {}, elves: new Map(), cycle: [], me: 0 };
// Where the room objectives are: room, spot, how close counts.
const SPOTS = { cookie: { room: 5, p: [.5, 0, 1], r: 1.75 }, list: { room: 3, p: [-3, 0, -4.4], r: 1.35 }, sack: { room: 4, p: [0, 0, 0], r: 2.45 } };
// Where the sparkle hangs over each objective spot: centre and orbit radius.
const SPARKLE = { cookie: { room: 5, c: [.5, 1.05, .95], r: .42 }, list: { room: 3, c: [-3, 1.62, -5.1], r: .55 }, sack: { room: 4, c: [0, 1.5, 0], r: 1.75 } };
let muted = !!XG?.context?.settings?.muted;
XG?.on('mute', m => { muted = m; if (m) audio?.ctx?.suspend?.(); else audio?.ctx?.resume?.().catch(() => {}); });
let reducedEffects = !!XG?.context?.settings?.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
XG?.on('motion', r => { reducedEffects = r; });
const naughty = () => Math.max(0, Math.min(NAUGHTY.cap, (game.traps || 0) * NAUGHTY.perTrap + (game.caught ? NAUGHTY.caught : 0)) - (done('list') ? LIST_EDIT : 0));
const done = id => !!game.objectives?.some(o => o.id === id && o.done);
const emitScore = () => XG?.emit('score', { nice: game.score, naughty: naughty() });

const $ = id => document.getElementById(id);
const canvas = $('view');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const add = (a,b) => a.map((v,i) => v+b[i]);
const sub = (a,b) => a.map((v,i) => v-b[i]);
const scale = (a,n) => a.map(v => v*n);
const dot = (a,b) => a.reduce((s,v,i) => s+v*b[i],0);
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit = a => scale(a,1/(Math.hypot(...a)||1));
const flat = a => [a[0],0,a[2]];
const up = [0,1,0];
const tau = Math.PI*2;
const forward = (yaw,pitch=0) => [Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
const heading = v => Math.atan2(v[0],-v[2]);
function projection(eye, dir, aspect, fov, near, far) {
  const right = unit(cross(dir, up)), sky = cross(right,dir);
  const f = 1/Math.tan(fov/2), z = far/(far-near);
  const rows = [
    [...scale(right,f/aspect),-dot(right,eye)*f/aspect],
    [...scale(sky,f),-dot(sky,eye)*f],
    [...scale(dir,z),(-dot(dir,eye)-near)*z],
    [...dir,-dot(dir,eye)]
  ];
  return rows[0].flatMap((_,i)=>rows.map(r=>r[i]));
}

const rooms = [
  {name:'Grand Foyer', w:7, d:8, h:6, lights:[[0,3.3,-3.8,23],[-4.9,1.25,2.5,18]], bell:[4.9,1,-2.7], solid:[]},
  {name:'Endless Red Hallway', w:2.75, d:11, h:3.8, lights:[[0,2.8,-5.9,15],[0,2.8,7.8,18]], bell:[-1.4,1,3.4], solid:[]},
  {name:'Towering Gift Room', w:7.4, d:8, h:10, lights:[[-3.3,2,2.3,24],[3.8,4.6,-4.8,35]], bell:[1.3,1,-3.5], solid:[]},
  {name:'Santa’s Study', w:5, d:6, h:4.2, lights:[[-2.6,3.1,-3.6,18],[2.8,1.6,3.2,15]], bell:[3,1,4], solid:[]},
  {name:'The Sack Room', w:6, d:6, h:5, lights:[[0,4.2,0,22],[-4,1.6,-4,14]], bell:[4,1,-4], solid:[]},
  {name:'The Kitchen', w:6, d:5, h:3.6, lights:[[-.5,3,0,18],[4,1.5,-3,14]], bell:[-4.2,1,2.9], solid:[]},
  // The trap: sprint through the Red Hallway's side door and you land at one end
  // of this 44 m corridor (twice the hallway). Both ends let you out in a room
  // Santa is not in, and he never follows. It is not part of any route.
  {name:'The Longer Hallway', w:2.75, d:22, h:3.8, lights:[[0,2.8,-17,16],[0,2.8,17,16]], bell:[0,1,0], solid:[]}
];
const TRAP=6;
function door(room, x, z, nx, nz) {
  const n = [nx,0,nz];
  return {room, p:[x,0,z], n, t:cross(up,n), width:2.16, height:2.85};
}
const portals = [
  door(0,0,-8,0,1), door(0,7,-1,-1,0),
  door(1,0,-11,0,1), door(1,2.75,8.9,-1,0),
  door(2,0,8,0,-1), door(2,-7.4,-1,1,0),
  door(3,0,-6,0,1), door(3,5,1.5,-1,0),
  door(4,-6,0,1,0), door(4,0,6,0,-1),
  door(5,3.5,-5,0,1), door(5,-6,1,1,0),
  // The two big rooms get a third doorway.
  door(0,-7,-4.5,1,0), door(2,7.4,0,-1,0)
];
const front = door(0,0,8,0,-1);
const decoy = door(1,0,11,0,-1);
// Where each doorway leads. A route pairs every doorway with one in another
// room (walking back through takes you back), and every room stays
// reachable. The manor moves to the next route after each bell. Built from
// a fixed seed, so every phone at a table has the same manor.
const routes = (() => {
  let a = 0x5a17a;
  const rand = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const n = portals.length, out = [];
  const connected = r => {
    const seen = new Set([0]), todo = [0];
    while (todo.length) { const room = todo.pop(); portals.forEach((p, i) => { if (p.room === room) { const to = portals[r[i]].room; if (!seen.has(to)) { seen.add(to); todo.push(to); } } }); }
    return seen.size === TRAP;   // the trap corridor is not on any route
  };
  while (out.length < 6) {
    const free = [...Array(n).keys()], r = Array(n).fill(-1);
    let ok = true;
    while (free.length && ok) {
      const i = free.shift();
      const options = free.filter(j => portals[j].room !== portals[i].room);
      if (!options.length) { ok = false; break; }
      const j = options[Math.floor(rand() * options.length)];
      free.splice(free.indexOf(j), 1);
      r[i] = j; r[j] = i;
    }
    // Every route must reach all six rooms, and no two in a row are the same.
    if (ok && connected(r) && (!out.length || out.at(-1).some((v, i) => v !== r[i]))) out.push(r);
  }
  return out;
})();
function transformVector(v,a,b) {
  return add(add(scale(b.t,-dot(v,a.t)),scale(b.n,-dot(v,a.n))),[0,v[1],0]);
}
function transformPoint(p,a,b) {
  return add(b.p,transformVector(sub(p,a.p),a,b));
}
const trapIn = door(TRAP,0,-22,0,1), trapOut = door(TRAP,0,22,0,-1);
const ROUTED = portals.length;   // the doorways the routes pair up
portals.push(trapIn, trapOut);
const roomDoors = rooms.map((_,i)=>portals.filter(p=>p.room===i));
const pointOn = (p,u,y,depth=0)=>add(add(p.p,scale(p.t,u)),[p.n[0]*depth,y,p.n[2]*depth]);

const materials = {
  oak:[.16,.055,.027,3], trim:[.25,.102,.038,3], carpet:[.26,.023,.056,4],
  velvet:[.28,.017,.039,1], wine:[.13,.012,.03,1], brass:[.82,.43,.083,2],
  gold:[1,.62,.14,2], plaster:[.255,.14,.125,0], cream:[.64,.55,.42,0],
  coal:[.025,.022,.03,3], pine:[.022,.205,.108,0], darkPine:[.017,.097,.062,0],
  ruby:[.46,.029,.065,0], jade:[.036,.25,.16,0], blue:[.07,.19,.3,0],
  brick:[.21,.067,.04,5], snow:[.87,.82,.67,0], skin:[.57,.32,.22,0],
  warm:[1,.47,.15,6], glint:[1,.93,.78,6], ice:[.29,.71,1,6], red:[1,.065,.12,6], text:[.78,.53,.24,7],
  void:[.014,.01,.026,8]
};
// Geometry is batched into one static vertex buffer per room and one animated buffer per frame.
class Mesh {
  constructor(){this.data=[];}
  vertex(p,n,m){this.data.push(...p,...n,...m);}
  tri(a,b,c,m,n=unit(cross(sub(b,a),sub(c,a)))){
    this.vertex(a,n,m);this.vertex(b,n,m);this.vertex(c,n,m);
  }
  quad(a,b,c,d,m,n){this.tri(a,b,c,m,n);this.tri(a,c,d,m,n);}
  box(x,y,z,w,h,d,m,angle=0){
    const c=Math.cos(angle),s=Math.sin(angle);
    const point=(a,b,e)=>[x+a*c+e*s,y+b,z-a*s+e*c];
    const v=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]
      .map(([a,b,e])=>point(a*w/2,b*h/2,e*d/2));
    for(const [a,b,c,d] of [[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[3,7,6,2],[0,1,5,4]]) this.quad(v[a],v[b],v[c],v[d],m);
  }
  lathe(x,y,z,profile,m,segments=16,phase=0){
    const v=(i,j)=>{
      const [r,h]=profile[j],t=i/segments*tau+phase;
      return [x+Math.cos(t)*r,y+h,z+Math.sin(t)*r];
    };
    const n=(i,j)=>{
      const [r0,h0]=profile[Math.max(0,j-1)], [r1,h1]=profile[Math.min(profile.length-1,j+1)];
      const t=i/segments*tau+phase;
      return unit([Math.cos(t)*(h1-h0),r0-r1,Math.sin(t)*(h1-h0)]);
    };
    for(let j=0;j<profile.length-1;j++) for(let i=0;i<segments;i++){
      for(const [k,l] of [[i,j],[i,j+1],[i+1,j+1],[i,j],[i+1,j+1],[i+1,j]]) this.vertex(v(k,l),n(k,l),m);
    }
  }
  orb(x,y,z,r,m){
    this.lathe(x,y,z,Array.from({length:7},(_,i)=>[r*Math.sin(i*Math.PI/6),-r*Math.cos(i*Math.PI/6)]),m,9);
  }
}
const M=materials;
function wallBox(mesh,p,u,y,depth,w,h,d,m){
  mesh.box(...pointOn(p,u,y,depth),w,h,d,m,Math.atan2(p.n[0],p.n[2]));
}
function opening(mesh,p,m=M.void,depth=0){
  const w=p.width/2;
  mesh.quad(pointOn(p,-w,0,depth),pointOn(p,w,0,depth),pointOn(p,w,p.height,depth),pointOn(p,-w,p.height,depth),m,p.n);
}
function sign(mesh,p,label,y,width,depth=.142){
  const image=document.createElement('canvas');
  image.width=124;image.height=20;
  const c=image.getContext('2d',{willReadFrequently:true});
  c.font='bold 15px Georgia';c.fillStyle='white';c.textAlign='center';c.textBaseline='middle';
  c.fillText(label,62,11,119);
  const pixels=c.getImageData(0,0,124,20).data;
  const s=width/124;
  for(let row=0;row<20;row++){
    let x=0;
    while(x<124){
      if(pixels[(row*124+x)*4+3]<105){x++;continue;}
      const l=x;
      while(x<124&&pixels[(row*124+x)*4+3]>=105)x++;
      const u=(l-62)*s,v=(x-62)*s,top=y+(10-row)*s;
      mesh.quad(pointOn(p,u,top-s,depth),pointOn(p,v,top-s,depth),pointOn(p,v,top,depth),pointOn(p,u,top,depth),M.text,p.n);
    }
  }
}
function gift(mesh,x,y,z,w,h,d,m,ribbon=M.brass,angle=0){
  mesh.box(x,y+h/2,z,w,h,d,m,angle);
  mesh.box(x,y+h-.04,z,w+.045,.13,d+.045,m,angle);
  mesh.box(x,y+h/2,z,w*.14,h+.075,d+.056,ribbon,angle);
  mesh.box(x,y+h/2,z,w+.056,h+.08,d*.14,ribbon,angle);
  mesh.box(x-w*.12,y+h+.065,z,w*.22,.12,.12,ribbon,-.35);
  mesh.box(x+w*.12,y+h+.065,z,w*.22,.12,.12,ribbon,.35);
}
function makeTree(mesh,x,z,h){
  mesh.box(x,.36,z,.36,.72,.36,M.oak);
  for(let i=0;i<6;i++){
    const r=h*(.40-i*.054),y=.48+i*h*.12;
    mesh.lathe(x,y,z,[[0,0],[r,0],[r*.76,.14],[0,h*.39]],i%2?M.pine:M.darkPine,13,i*.18);
    for(let j=0;j<9;j++){
      const t=j*tau/9+i*1.83;
      const m=[M.warm,M.red,M.ice,M.gold][(i+j)%4];
      mesh.orb(x+Math.cos(t)*r*.86,y+.11,z+Math.sin(t)*r*.86,.065+(j%3)*.013,m);
    }
  }
  mesh.orb(x,h+ .51,z,.19,M.warm);
}
function drape(mesh,p,u,y,h,w){
  for(let i=0;i<13;i++){
    const t=i/12;
    wallBox(mesh,p,u+(t-.5)*w,y,.18+.09*Math.cos(t*8*Math.PI),w/12+.018,h,.16,M.velvet);
  }
  wallBox(mesh,p,u,y+h/2,.22,w+.22,.07,.13,M.brass);
  wallBox(mesh,p,u,y-h*.31,.29,w+.05,.045,.06,M.brass);
}
function lamp(mesh,p,u,y){
  wallBox(mesh,p,u,y,.16,.18,.32,.17,M.brass);
  wallBox(mesh,p,u,y-.09,.29,.24,.06,.34,M.brass);
  wallBox(mesh,p,u,y+.015,.38,.085,.20,.085,M.cream);
  mesh.orb(...pointOn(p,u,y+.16,.38),.071,M.warm);
}
function walls(mesh,r,idx){
  const sides=[[0,-r.d,0,1,r.w],[r.w,0,-1,0,r.d],[0,r.d,0,-1,r.w],[-r.w,0,1,0,r.d]];
  const doors=[...roomDoors[idx],...(idx===0?[front]:idx===1?[decoy]:[])];
  for(const [x,z,nx,nz,half] of sides){
    const wall=door(idx,x,z,nx,nz);
    const cuts=doors.filter(p=>dot(p.n,wall.n)>.9).map(p=>[dot(sub(p.p,wall.p),wall.t),p]).sort((a,b)=>a[0]-b[0]);
    let last=-half;
    function span(a,b){
      if(b-a<.03)return;
      const u=(a+b)/2,w=b-a;
      wallBox(mesh,wall,u,r.h/2,-.14,w,r.h,.28,idx===1||idx===TRAP?M.wine:M.plaster);
      wallBox(mesh,wall,u,.65,.013,w,1.3,.045,M.oak);
      for(const y of [.08,1.31,r.h-.12]) wallBox(mesh,wall,u,y,.077,w,.12,.11,M.trim);
      for(let i=a+.29;i<b-.16;i+=.64) wallBox(mesh,wall,i,.67,.06,.034,1.02,.032,M.trim);
      for(let i=a+1.25;i<b-.8;i+=3.25){
        wallBox(mesh,wall,i,2.18,.035,.43,.61,.048,M.trim);
        wallBox(mesh,wall,i,2.18,.061,.35,.51,.018,idx===2?M.jade:M.coal);
        lamp(mesh,wall,i,2.85);
      }
    }
    for(const [u,p] of cuts){
      span(last,u-p.width/2);
      wallBox(mesh,wall,u,(p.height+r.h)/2,-.14,p.width,r.h-p.height,.28,idx===1?M.wine:M.plaster);
      for(const side of [-1,1]){
        wallBox(mesh,p,side*(p.width/2+.085),p.height/2,.033,.17,p.height,.19,M.trim);
        wallBox(mesh,p,side*(p.width/2+.035),p.height/2,.141,.045,p.height,.045,M.brass);
      }
      wallBox(mesh,p,0,p.height+.12,.055,p.width+.38,.24,.24,M.trim);
      wallBox(mesh,p,0,p.height+.23,.14,p.width+.5,.052,.085,M.brass);
      last=u+p.width/2;
    }
    span(last,half);
  }
}
function newRoom(r,idx){
  const g=new Mesh();
  g.box(0,-.13,0,r.w*2,.26,r.d*2,M.oak);
  g.box(0,r.h+.12,0,r.w*2,.24,r.d*2,idx===1?M.oak:M.coal);
  g.box(0,.013,0,idx===1?3.1:4.1,.026,r.d*2-.10,M.carpet);
  for(const x of idx===1?[-1.55,1.55]:[-2.05,2.05]) g.box(x,.026,0,.035,.02,r.d*2-.1,M.brass);
  for(let z=-r.d+1;z<r.d;z+=3.5) g.box(0,r.h-.12,z,r.w*2,.25,.19,M.trim);
  walls(g,r,idx);
  const block=(x,z,w,d)=>r.solid.push({x,z,w:w/2,d:d/2});
  if(idx===0){
    // One collider for the tree and both gifts tucked under it, a little
    // wider than the branches, so there is no gap between tree and present
    // to wedge into and the camera never ends up inside the boughs.
    makeTree(g,0,-4.4,3.5);block(-.06,-4.3,3.9,3.3);
    gift(g,-1.55,0,-3.1,.65,.45,.69,M.ruby,M.brass,.12);
    gift(g,1.4,0,-4.1,.68,.74,.55,M.jade,M.gold,-.15);
    const fireplace=door(0,-7,2.5,1,0);
    wallBox(g,fireplace,0,.7,.25,2.3,1.4,.46,M.brick);
    wallBox(g,fireplace,0,.54,.495,1.6,1,.03,M.coal);
    wallBox(g,fireplace,0,1.49,.39,2.62,.2,.65,M.trim);
    for(let i=0;i<7;i++)g.orb(...pointOn(fireplace,(i-3)*.18,.31+.13*Math.sin(i*2),.65),.14,i%2?M.red:M.warm);
    for(const u of [-2.9,2.9]) drape(g,portals[0],u,3.45,3.54,1.35);
    wallBox(g,front,0,3.48,.105,2,.40,.06,M.coal);sign(g,front,'FRONT DOOR',3.48,1.92);
  }
  if(idx===1||idx===TRAP){
    for(let z=-(r.d-3);z<r.d-3;z+=3.75){
      for(const s of [-1,1]){
        const p=door(1,s*r.w,z,-s,0);
        drape(g,p,0,2.22,1.63,1.22);
      }
    }
    wallBox(g,decoy,0,1.42,-.075,2.16,2.84,.15,M.brick);
    wallBox(g,decoy,0,1.77,.023,1.94,.43,.035,M.coal);
    sign(g,decoy,'NAUGHTY LIST!',1.77,1.93,.044);
    wallBox(g,decoy,0,3.31,.10,1.85,.34,.06,M.coal);sign(g,decoy,'EXIT',3.31,1.38,.14);
    wallBox(g,portals[3],0,3.33,.105,1.9,.33,.06,M.coal);sign(g,portals[3],'NO RUNNING',3.33,1.72);
  }
  if(idx===2){
    const stacks=[[-4,-4,2.4,5], [4.3,-4.8,2.65,6], [-4.8,3.7,1.9,4], [4.9,3,2.3,4]];
    stacks.forEach(([x,z,w,n],i)=>{
      block(x,z,w+.16,w+.1);
      let y=0;
      for(let j=0;j<n;j++){
        const wid=w*(1-.087*j),h=.7+(i+j)%3*.29;
        gift(g,x+Math.sin(j*4)*.12,y,z,wid,h,wid*.86,[M.jade,M.ruby,M.blue][(i+j)%3],j%2?M.snow:M.brass,Math.sin(j*2)*.11);
        y+=h;
      }
    });
    for(let i=0;i<23;i++){
      const x=(i-11)*.59,z=-6.3+Math.sin(i*.26)*1.6,y=5.8+Math.cos(i*.29)*.65;
      g.orb(x,y,z,.085,i%4===0?M.ice:M.warm);
    }
    drape(g,door(2,0,-8,0,1),0,5.4,6.3,3.35);
  }
  if(idx===3){
    // Santa's Study: desk, bookshelves, and the Naughty List on a lectern.
    g.box(1.6,.4,-3.4,2.6,.8,1.2,M.oak);g.box(1.6,.82,-3.4,2.75,.06,1.32,M.trim);
    g.box(1.6,.95,-3.6,.5,.2,.38,M.cream);g.orb(2.5,1.02,-3.2,.12,M.warm);
    block(1.6,-3.4,2.9,1.5);
    g.box(1.6,.5,-2.3,.7,1,.6,M.velvet);
    g.box(-4.55,1.5,1.4,.8,3,5,M.oak);
    for(let shelf=0;shelf<4;shelf++)for(let b=0;b<9;b++)
      g.box(-4.3,.38+shelf*.74,-.7+b*.47,.32,.5+((b*7+shelf)%3)*.07,.34,[M.ruby,M.jade,M.blue,M.cream][(b+shelf)%4]);
    block(-4.55,1.4,1.1,5.2);
    const listWall=door(3,-3,-6,0,1);
    g.box(-3,.55,-5.2,.8,1.1,.6,M.trim);g.box(-3,1.16,-5.12,.9,.08,.72,M.oak);
    g.box(-3,1.24,-5.1,.66,.06,.48,M.snow);
    block(-3,-5.2,1.1,.9);
    wallBox(g,listWall,0,2.5,.105,2.1,.42,.06,M.coal);sign(g,listWall,'NAUGHTY LIST',2.5,1.95);
  }
  if(idx===4){
    // The Sack Room: Santa's sack in the middle, presents piled round the walls.
    g.lathe(0,0,0,[[0,0],[1.35,0],[1.55,.45],[1.5,1.2],[1.15,1.8],[.55,2.15],[.38,2.35],[.5,2.55],[0,2.6]],M.wine,20);
    g.lathe(0,2.2,0,[[.42,0],[.46,.06],[.42,.14]],M.brass,14);
    gift(g,-.5,1.9,.35,.6,.5,.6,M.jade,M.gold,.4);gift(g,.45,2.0,-.2,.5,.55,.5,M.blue,M.snow,-.3);
    block(0,0,3.3,3.3);
    [[-4.6,-4.6,1.4,3],[4.5,4.4,1.5,3],[-4.6,4.3,1.2,2]].forEach(([x,z,w,n],i)=>{
      block(x,z,w+.2,w+.2);
      let y=0;
      for(let j=0;j<n;j++){const h=.55+(i+j)%2*.25;gift(g,x,y,z,w*(1-.12*j),h,w*(1-.12*j),[M.ruby,M.jade,M.blue][(i+j)%3],M.brass,j*.3);y+=h;}
    });
    const sackWall=door(4,0,-6,0,1);
    wallBox(g,sackWall,0,3,.105,2.6,.42,.06,M.coal);sign(g,sackWall,'DO NOT TOUCH',3,2.4);
  }
  if(idx===5){
    // The Kitchen: counter, stove, and the cookie plate on the table.
    g.box(-1.9,.47,-4.4,7,.94,1.1,M.cream);g.box(-1.9,.97,-4.4,7.1,.07,1.2,M.oak);
    block(-1.9,-4.4,7.2,1.4);
    g.box(5.3,.47,2.6,1.2,.94,1.8,M.coal);for(const z of [2.2,3])g.lathe(5.3,.95,z,[[0,0],[.22,0],[.22,.03],[0,.03]],M.red,10);
    block(5.3,2.6,1.4,2);
    g.box(.5,.72,1,2.4,.08,1.5,M.oak);for(const [x,z] of [[-.55,.35],[1.55,.35],[-.55,1.65],[1.55,1.65]])g.box(x,.35,z,.1,.7,.1,M.trim);
    g.lathe(.5,.76,1,[[0,0],[.3,0],[.33,.03],[0,.03]],M.snow,16);
    g.lathe(1.1,.76,1.2,[[0,0],[.09,0],[.1,.3],[0,.3]],M.snow,10);
    block(.5,1,2.6,1.7);
  }
  if(idx!==TRAP)g.lathe(r.bell[0],0,r.bell[2],[[0,0],[.49,0],[.49,.10],[.32,.18],[.29,.6],[.42,.69],[.43,.77],[0,.77]],M.trim);
  return new Float32Array(g.data);
}
const scene = rooms.map(newRoom);
const aperture = portals.map(p=>{const g=new Mesh();opening(g,p);return new Float32Array(g.data);});
const worldWGSL = /* wgsl */`
struct Frame {
  camera: mat4x4f,
  shadow: mat4x4f,
  eye: vec4f,
  lantern: vec4f,
  aim: vec4f,
  warmA: vec4f,
  warmB: vec4f,
  clip: vec4f,
}
@group(0) @binding(0) var<uniform> f: Frame;
@group(1) @binding(0) var shadowMap: texture_depth_2d;
@group(1) @binding(1) var shadowSampler: sampler_comparison;
struct Vertex {
  @location(0) pos: vec3f,
  @location(1) normal: vec3f,
  @location(2) material: vec4f,
}
struct Varying {
  @builtin(position) clipPos: vec4f,
  @location(0) world: vec3f,
  @location(1) norm: vec3f,
  @location(2) @interpolate(flat) material: vec4f,
}
@vertex fn sceneVS(v:Vertex) -> Varying {
  return Varying(f.camera*vec4f(v.pos,1),v.pos,v.normal,v.material);
}
@vertex fn shadowVS(v:Vertex) -> @builtin(position) vec4f {
  return f.shadow*vec4f(v.pos,1);
}
@vertex fn maskVS(v:Vertex) -> @builtin(position) vec4f {
  var p=f.camera*vec4f(v.pos,1);
  p.z=max(p.z,0.0);
  return p;
}
@fragment fn maskFS() -> @location(0) vec4f {return vec4f(0);}
struct DepthReset { @builtin(frag_depth) depth:f32 }
@fragment fn resetFS() -> DepthReset {return DepthReset(1.0);}
fn aces(x:vec3f)->vec3f{
  return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),vec3f(0),vec3f(1));
}
fn brdf(n:vec3f,v:vec3f,l:vec3f,c:vec3f,metal:f32,rough:f32)->vec3f{
  let h=normalize(v+l);
  let nv=max(dot(n,v),.001);
  let nl=max(dot(n,l),0.0);
  let nh=max(dot(n,h),0.0);
  let vh=max(dot(v,h),0.0);
  let a2=pow(rough,4.0);
  let dd=nh*nh*(a2-1.0)+1.0;
  let d=a2/(3.141593*dd*dd+.00001);
  let k=(rough+1.0)*(rough+1.0)/8.0;
  let g=nv/(nv*(1.0-k)+k)*nl/(nl*(1.0-k)+k);
  let f0=mix(vec3f(.04),c,metal);
  let fresnel=f0+(1.0-f0)*pow(1.0-vh,5.0);
  return ((1.0-fresnel)*(1.0-metal)*c/3.141593+d*g*fresnel/max(4.0*nv*nl,.001))*nl;
}
fn pointLight(light:vec4f,color:vec3f,p:vec3f,n:vec3f,v:vec3f,c:vec3f,m:f32,r:f32)->vec3f{
  let delta=light.xyz-p;
  return brdf(n,v,normalize(delta),c,m,r)*color*light.w/(1.0+dot(delta,delta));
}
@fragment fn sceneFS(i:Varying) -> @location(0) vec4f {
  let p=i.world;
  if(dot(vec4f(p,1),f.clip)<0.0){discard;}
  var n=normalize(i.norm);
  let v=normalize(f.eye.xyz-p);
  let kind=i.material.w;
  var c=i.material.xyz;
  var rough=.65;
  var metal=0.0;
  var sheen=0.0;
  let weave=sin(p.x*123.0+p.z*104.0)*sin(p.y*171.0+p.z*44.0);
  if(kind==1.0){
    let folds=sin((p.x+p.z)*18.0+.5*sin(p.y*3.0));
    c*=.88+.1*folds+.045*weave;
    n=normalize(n+vec3f(folds*.065,weave*.036,-folds*.045));
    sheen=.13;
    rough=.87;
  }else if(kind==2.0){
    let brush=sin(p.y*384.0+sin((p.x+p.z)*31.0)*.38);
    rough=.27+.045*brush;
    metal=.85;
    n=normalize(n+vec3f(.036,-.03,.031)*brush);
    c*=.96+.04*brush;
  }else if(kind==3.0){
    let grain=sin((p.x+p.z)*61.0+2.2*sin(p.y*3.8+p.z*3.2)+sin((p.x+p.z)*13.0));
    let seam=smoothstep(.93,.985,cos((p.x+p.z*.155)*10.2));
    c*=.79+.17*grain-.26*seam;
    n=normalize(n+vec3f(grain*.072,0,-grain*.02));
    rough=.31+.06*grain;
  }else if(kind==4.0){
    let rhomb=abs(fract(p.x*1.4+.5)-.5)+abs(fract(p.z*1.4+.5)-.5);
    let ring=1.0-smoothstep(.011,.045,abs(rhomb-.35));
    let stud=1.0-smoothstep(.05,.15,rhomb);
    c=mix(c,vec3f(.40,.173,.062),ring*.66+stud*.75);
    c*=.87+.11*weave;
    n=normalize(n+vec3f(weave*.05,0,-weave*.035));
    rough=.93;
  }else if(kind==5.0){
    let u=select(p.x,p.z,abs(n.x)>.7);
    let row=floor(p.y/.17);
    let joint=min(fract(p.y/.17),fract(u/.38+row*.5));
    c=mix(vec3f(.06,.047,.043),c*(.89+.15*sin(row*4.2+floor(u/.38)*3.0)),smoothstep(.034,.095,joint));
    rough=.81;
  }
  let delta=f.lantern.xyz-p;
  let l=normalize(delta);
  let cone=smoothstep(.38,.86,dot(-l,f.aim.xyz));
  let s=f.shadow*vec4f(p,1);
  let q=s.xyz/max(.0001,s.w);
  let uv=q.xy*vec2f(.5,-.5)+.5;
  let compare=textureSampleCompareLevel(shadowMap,shadowSampler,clamp(uv,vec2f(0),vec2f(1)),q.z-.0013);
  let inside=all(uv>vec2f(0))&&all(uv<vec2f(1))&&q.z<1.0&&s.w>0.0;
  let visible=select(1.0,mix(.19,1.0,compare),inside&&f.eye.w>.5);
  let lantern=brdf(n,v,l,c,metal,rough)*vec3f(1,.68,.40)*f.lantern.w*cone*visible/(.8+dot(delta,delta));
  let ambient=c*mix(vec3f(.20,.14,.19),vec3f(.40,.29,.29),clamp(n.y*.5+.5,0.0,1.0));
  let rim=sheen*pow(1.0-max(dot(n,v),0.0),2.7)*vec3f(.34,.098,.14);
  let foundry=pointLight(f.warmA,vec3f(1,.61,.31),p,n,v,c,metal,rough);
  let hearth=pointLight(f.warmB,vec3f(1,.40,.21),p,n,v,c,metal,rough);
  var lit=ambient+rim+lantern+foundry+hearth;
  if(kind==6.0){lit+=c*3.2;}
  if(kind==7.0){lit+=c*.52;}
  if(kind==8.0){lit=c*.55;}
  let fog=1.0-exp(-distance(p,f.eye.xyz)*.027);
  let rgb=aces(mix(lit,vec3f(.043,.024,.043),fog));
  return vec4f(pow(rgb,vec3f(1.0/2.2)),1);
}
`;
const postWGSL = /* wgsl */`
@group(0) @binding(0) var colorMap: texture_2d<f32>;
@group(0) @binding(1) var<uniform> fx: vec4f;
struct ScreenVertex { @builtin(position) p:vec4f, @location(0) uv:vec2f }
@vertex fn full(@builtin(vertex_index) i:u32)->ScreenVertex{
  let p=vec2f(f32((i<<1u)&2u),f32(i&2u));
  return ScreenVertex(vec4f(p*vec2f(2,-2)+vec2f(-1,1),0,1),p);
}
@fragment fn post(i:ScreenVertex)->@location(0) vec4f{
  let extent=vec2i(textureDimensions(colorMap));
  let pixel=vec2i(i.uv*vec2f(extent));
  let centered=i.uv*2.0-1.0;
  let edge=length(centered*vec2f(.86,.78));
  let delta=vec2i(round(centered*fx.y*edge*3.3));
  let hi=extent-vec2i(1);
  let base=textureLoad(colorMap,clamp(pixel,vec2i(0),hi),0).rgb;
  let red=textureLoad(colorMap,clamp(pixel+delta,vec2i(0),hi),0).r;
  let blue=textureLoad(colorMap,clamp(pixel-delta,vec2i(0),hi),0).b;
  let cells=abs(sin((i.uv.x+i.uv.y)*271.0)*sin((i.uv.x-i.uv.y)*167.0));
  let frost=smoothstep(.60,1.11,edge)*fx.x*(.41+.24*cells);
  let vignette=1.0-.31*smoothstep(.35,1.17,edge);
  return vec4f(mix(vec3f(red,base.g,blue)*vignette,vec3f(.65,.83,.94),frost),1);
}
`;

let gpu;
async function initGPU(probed){
  if(!navigator.gpu) throw new Error('WebGPU is unavailable. Open this file in a WebGPU-enabled browser, or serve it from HTTPS or localhost.');
  // Reuse the adapter from the support check: requesting a second one can leave the first device lost on some browsers.
  const adapter=probed||await navigator.gpu.requestAdapter();
  if(!adapter)throw new Error('This browser could not access a WebGPU adapter. Check hardware acceleration or try another WebGPU-capable device.');
  const device=await adapter.requestDevice();
  const context=canvas.getContext('webgpu'),format=navigator.gpu.getPreferredCanvasFormat();
  context.configure({device,format,alphaMode:'opaque'});
  const world=device.createShaderModule({label:'Manor materials and lighting',code:worldWGSL});
  const post=device.createShaderModule({label:'Frost and chromatic aberration',code:postWGSL});
  for(const shader of [world,post]){
    const info=await shader.getCompilationInfo();
    const errors=info.messages.filter(m=>m.type==='error');
    if(errors.length)throw new Error(errors.map(e=>e.lineNum+': '+e.message).join('\n'));
  }
  const B=GPUBufferUsage,T=GPUTextureUsage,S=GPUShaderStage;
  const frameLayout=device.createBindGroupLayout({entries:[{binding:0,visibility:S.VERTEX|S.FRAGMENT,buffer:{type:'uniform',hasDynamicOffset:true,minBindingSize:224}}]});
  const shadowLayout=device.createBindGroupLayout({entries:[
    {binding:0,visibility:S.FRAGMENT,texture:{sampleType:'depth'}},
    {binding:1,visibility:S.FRAGMENT,sampler:{type:'comparison'}}
  ]});
  const litLayout=device.createPipelineLayout({bindGroupLayouts:[frameLayout,shadowLayout]});
  const singleLayout=device.createPipelineLayout({bindGroupLayouts:[frameLayout]});
  const frames=device.createBuffer({size:256*4,usage:B.UNIFORM|B.COPY_DST});
  const frameGroup=device.createBindGroup({layout:frameLayout,entries:[{binding:0,resource:{buffer:frames,size:224}}]});
  const shadowTexture=device.createTexture({size:[1024,1024],format:'depth32float',usage:T.RENDER_ATTACHMENT|T.TEXTURE_BINDING});
  const shadowView=shadowTexture.createView();
  const shadowSampler=device.createSampler({compare:'less-equal',magFilter:'linear',minFilter:'linear'});
  const shadowGroup=device.createBindGroup({layout:shadowLayout,entries:[{binding:0,resource:shadowView},{binding:1,resource:shadowSampler}]});
  const buffers=[{arrayStride:40,attributes:[
    {shaderLocation:0,offset:0,format:'float32x3'},
    {shaderLocation:1,offset:12,format:'float32x3'},
    {shaderLocation:2,offset:24,format:'float32x4'}
  ]}];
  const sceneFormat='rgba8unorm',depthFormat='depth24plus-stencil8';
  const writeMark={compare:'always',passOp:'replace'};
  const testMark={compare:'equal',passOp:'keep'};
  function worldPipe(label,vertex,fragment,layout,depthCompare,stencil,writeMask=15){
    return device.createRenderPipelineAsync({
      label,layout,vertex:{module:world,entryPoint:vertex,buffers},
      fragment:{module:world,entryPoint:fragment,targets:[{format:sceneFormat,writeMask}]},
      depthStencil:{format:depthFormat,depthWriteEnabled:fragment!=='maskFS',depthCompare,stencilFront:stencil,stencilBack:stencil}
    });
  }
  const [opaque,mark,clearDepth,inside,shadow,screen]=await Promise.all([
    worldPipe('Current room','sceneVS','sceneFS',litLayout,'less',undefined),
    worldPipe('Write portal stencil','maskVS','maskFS',singleLayout,'less-equal',writeMark,0),
    worldPipe('Reset depth in portal stencil','maskVS','resetFS',singleLayout,'always',testMark,0),
    worldPipe('One-level portal view','sceneVS','sceneFS',litLayout,'less',testMark),
    device.createRenderPipelineAsync({label:'Lantern shadow',layout:singleLayout,
      vertex:{module:world,entryPoint:'shadowVS',buffers},depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'less',depthBias:1,depthBiasSlopeScale:1}}),
    device.createRenderPipelineAsync({label:'Screen effects',layout:'auto',vertex:{module:post,entryPoint:'full'},
      fragment:{module:post,entryPoint:'post',targets:[{format}]}})
  ]);
  function upload(data){
    const out=device.createBuffer({size:data.byteLength,usage:B.VERTEX|B.COPY_DST});
    device.queue.writeBuffer(out,0,data);
    return {buffer:out,first:0,count:data.length/10};
  }
  const fx=device.createBuffer({size:16,usage:B.UNIFORM|B.COPY_DST});
  const dynamic=device.createBuffer({size:1024*1024,usage:B.VERTEX|B.COPY_DST});
  return {device,context,frames,frameGroup,shadowGroup,shadowView,opaque,mark,clearDepth,inside,shadow,screen,fx,dynamic,
    stage:scene.map(upload),masks:aperture.map(upload),sceneFormat,depthFormat,usage:T.RENDER_ATTACHMENT|T.TEXTURE_BINDING};
}
function resize(){
  const scaleFactor=Math.min(devicePixelRatio,1.55,1350/canvas.clientWidth,810/canvas.clientHeight);
  const w=Math.max(1,Math.round(canvas.clientWidth*scaleFactor));
  const h=Math.max(1,Math.round(canvas.clientHeight*scaleFactor));
  if(gpu.color&&canvas.width===w&&canvas.height===h)return;
  canvas.width=w;canvas.height=h;
  gpu.color?.destroy();gpu.depth?.destroy();
  gpu.color=gpu.device.createTexture({size:[w,h],format:gpu.sceneFormat,usage:gpu.usage});
  gpu.depth=gpu.device.createTexture({size:[w,h],format:gpu.depthFormat,usage:GPUTextureUsage.RENDER_ATTACHMENT});
  gpu.colorView=gpu.color.createView();gpu.depthView=gpu.depth.createView();
  gpu.postGroup=gpu.device.createBindGroup({layout:gpu.screen.getBindGroupLayout(0),entries:[
    {binding:0,resource:gpu.colorView},{binding:1,resource:{buffer:gpu.fx}}
  ]});
}
const game={mode:'loading',time:0,route:0,traps:0,regen:rooms.map(()=>0)};
const player={room:0,p:[0,0,5.6],v:[0,0,0],yaw:0,pitch:0};
const santa={room:1,p:[.6,0,-5.4],yaw:Math.PI,v:[0,0,0],alert:0,route:0,last:null};
const controls={keys:new Set(),move:null,look:null,x:0,y:0,mouseDrag:false};
const portrait=matchMedia('(orientation:portrait) and (pointer:coarse)');
const found=rooms.map(()=>false);
const patrol=[
  [[-4.8,0,-5],[4.7,0,1],[-4.8,0,5.5]],
  [[0,0,5.8],[1.35,0,-8.7],[-1.1,0,8.5]],
  [[.2,0,-5.8],[5.8,0,.4],[.7,0,5.8],[-5.8,0,-.5]],
  [[-1.5,0,-3.6],[2.8,0,2.6],[-2.6,0,4.2]],
  [[-3.6,0,-3.6],[3.6,0,3.4],[-3.8,0,3.6],[3.4,0,-3.4]],
  [[-3.4,0,-2.6],[3.6,0,2.8],[-3.2,0,3.2]]
];
let best=0;
try{best=Number(localStorage.getItem('silent-night-best'))||0;}catch{}
function say(message,seconds=2.9){
  $('notice').textContent=message;
  $('notice').style.opacity='1';
  game.notice=game.time+seconds;
}
function reset(){
  Object.assign(player,{room:0,p:[0,0,5.6],v:[0,0,0],yaw:0,pitch:0});
  Object.assign(santa,{room:1,p:[.6,0,-5.4],v:[0,0,0],yaw:Math.PI,alert:0,route:0,last:null,wait:0});
  Object.assign(game,{mode:'playing',time:0,objCompact:false,score:0,bells:0,mult:1,composure:1,tension:0,nearby:0,
    notice:0,step:0,jingle:1.5,fakeAt:null,exitAt:null,doorHint:-10,loopHint:-10,
    sprint:false,bob:0,stride:0,route:0,pendingRoute:null,traps:0,caught:false,regen:rooms.map(()=>0),unlocked:false,ended:false});
  // Deal 3 objectives.
  const pool=OBJECTIVES.slice();
  game.objectives=Array.from({length:3},()=>({...pool.splice(Math.floor(Math.random()*pool.length),1)[0],done:false}));
  game.ornSlot=rooms.map((_,i)=>AT_TABLE?i:Math.floor(Math.random()*3));game.ornBack=rooms.map(()=>0);game.bellN=0;game.bellRoom=-1;game.bellRoom=pickRoom();
  Object.assign(game,{listTimer:0,lastRoom:0,sprintedHere:false,shaveArmed:false});
  emitScore();
  found.fill(false);
  clearControls();
  paintObjectives();
  $('panel').hidden=true;$('screen').hidden=false;
  say('Three Golden Bells and one objective open the front door.',3);
  if(AT_TABLE)arenaReset();
}
function paintObjectives(){
  const list=$('objectives');
  list.replaceChildren(...game.objectives.map(o=>{
    const li=document.createElement('li');
    li.dataset.state=o.done?'done':'open';
    // Full lines for the first seconds of a run, then just the names so the list stops covering the view.
    li.textContent=(o.done?'✓ ':'○ ')+o.name+(o.done||game.objCompact?'':' · '+o.line)+' (+'+o.pays+')';
    li.title=o.line;
    return li;
  }));
}
function complete(id){
  const o=game.objectives.find(x=>x.id===id&&!x.done);
  if(!o)return;
  o.done=true;game.score+=o.pays;audio?.pickup();emitScore();paintObjectives();
  const opening=!game.unlocked&&game.bells>=3;
  if(opening)game.unlocked=true;
  say(`${o.name} · +${o.pays}`+(id==='list'?` · ${LIST_EDIT} naughty off`:'')+(opening?' · The front door is unlocked.':''),3.2);
}
// Solo: only two bells are on offer at once, the hallway's (always bait) and
// one in another room that moves on whenever it is taken, so bells must be hunted.
const HALLWAY=1;
// At a table every phone must agree, so the pick is a fixed sequence there
// (each phone sees the same bell takes in the same order).
const pickRoom=()=>{
  const o=rooms.map((_,i)=>i).filter(i=>i!==HALLWAY&&i!==TRAP&&i!==game.bellRoom);
  game.bellN=(game.bellN||0)+1;
  const r=AT_TABLE?((Math.imul(game.bellN,2654435761)>>>0)%4096)/4096:Math.random();
  return o[Math.floor(r*o.length)];
};
const bellUp=i=>!found[i]&&(i===HALLWAY||i===game.bellRoom);
// Floor ornaments: one lies in each room at a time, on one of the room's
// three patrol spots. Step on one and it shatters, Santa hears it, and a new
// one turns up elsewhere in that room after ORNAMENT_REGEN seconds. At a
// table the spots are the same on every phone but each phone's ornaments are
// its own: your shatter is loud for you.
const ORNAMENT_REGEN = 40, ORNAMENT_R = .5;
const ornamentSpot=room=>patrol[room][game.ornSlot[room]%patrol[room].length];
const near=(spot)=>player.room===spot.room&&Math.hypot(...flat(sub(spot.p,player.p)))<spot.r;
// Objective checks, once a frame. distance/clear: Santa, as the player sees him.
function objectives(dt,distance,clear,running){
  if(player.room!==game.lastRoom){game.lastRoom=player.room;game.sprintedHere=false;}
  if(running)game.sprintedHere=true;
  if(!game.objCompact&&game.time>10){game.objCompact=true;paintObjectives();}
  const open=id=>game.objectives.some(o=>o.id===id&&!o.done);
  if(open('cookie')&&near(SPOTS.cookie))complete('cookie');
  if(open('sack')&&near(SPOTS.sack)){
    complete('sack');
    // He hears it from anywhere in the manor.
    santa.alert=4.6;santa.last={room:4,p:player.p.slice()};audio?.stinger();
  }
  if(open('list')){
    if(near(SPOTS.list)){
      if(game.listTimer===0)say('Editing the Naughty List… hold still.',1.6);
      game.listTimer+=dt;
      if(game.listTimer>=LIST_SECONDS)complete('list');
    }else game.listTimer=0;
  }
  if(open('run')&&game.bells>=5)complete('run');
  if(open('shave')){
    if(distance<2.6&&clear)game.shaveArmed=true;
    else if(game.shaveArmed&&(distance>5||player.room!==santa.room))complete('shave');
  }
}
function finish(win,reason){
  if(game.ended)return;
  game.ended=true;
  game.mode=win?'escaped':'caught';
  if(win){game.escapeBonus=ESCAPE_BONUS;game.score+=ESCAPE_BONUS;emitScore();}
  if(win&&game.score>best){
    best=game.score;
    try{localStorage.setItem('silent-night-best',String(best));}catch{}
  }
  clearControls();
  if(document.pointerLockElement===canvas) document.exitPointerLock();
  audio?.set(.0,false);
  $('screen').hidden=true;$('panel').hidden=false;
  $('title').textContent=win?'You escaped.':'Ho, ho, no.';
  $('copy').textContent=win
    ?`Score ${game.score.toLocaleString()} · Best escape ${best.toLocaleString()}`
    :`${reason} · Score ${game.score.toLocaleString()} · ${game.bells}/3 bells`;
  $('guides').textContent=win?'The front door stayed put. This time.':'Santa: “I expected a little more dash.”';
  $('start').textContent='Play again';
  $('panel').hidden=true;
  const doneCount=game.objectives.filter(o=>o.done).length;
  XG?.end({
    nice:Math.min(1000,game.score),
    naughty:naughty(),
    title:win?'You escaped.':'Ho, ho, no.',
    summary:win?'The front door stayed put. This time.':reason+'. Santa: “I expected a little more dash.”',
    lines:[
      ['Outcome',win?'Escaped':reason],
      ['Golden Bells',String(game.bells)],
      ['Objectives',doneCount+' of 3'+(doneCount?' ('+game.objectives.filter(o=>o.done).map(o=>o.name).join(', ')+')':'')],
      ...(win?[['Escape bonus','+'+ESCAPE_BONUS.toLocaleString()]]:[]),
      ['★ Nice points',game.score.toLocaleString()],
      ['Traps sprung',String(game.traps)],
      ['Time in the manor',Math.round(game.time)+' s']
    ],
    details:{gameId:'santas-coming',difficulty:'manor',outcome:win?'escaped':(game.composure<=0?'composure':'caught'),reason:win?'escaped':reason,failed:!win,
      bells:game.bells,traps:game.traps,objectives:game.objectives.filter(o=>o.done).map(o=>o.id),elapsedMs:Math.round(game.time*1000),bestPossible:1000}
  });
}
// ---------- table play: Last Elf Standing ----------
// Every elf is in the same manor. Positions go through the Room about 8
// times a second (XG26.pos, not stored); bells, catches, Snitch Bells and
// escapes are numbered moves (XG26.act), so every phone agrees who got
// what. Santa runs on the host's phone with the solo chase code; if the
// host goes quiet, the next seat takes him over. To move Santa to the Room
// on Cloudflare later, swap arenaRunner() for "never" and feed santa from
// the Room's own position messages: nothing else here would change.
function arenaElapsed(){return game.time;}
// Seconds since the table's shared start, not counting host pauses.
function arenaClock(){
  const now=Date.now(),paused=arena.pausedMs+(arena.pausedAt?now-arena.pausedAt:0);
  return clamp((now-arena.t0-paused)/1000,0,ARENA.round);
}
function arenaName(s){return s===arena.me?'You':SYM[s]+' '+(arena.names[s]||'Someone');}
function arenaLiving(){return arena.seats.filter(s=>arena.status[s]==='in');}
function arenaReset(){
  const players=(TABLE.players||[]).slice().sort((a,b)=>a.seat-b.seat);
  arena.me=TABLE.seat;
  arena.seats=players.map(p=>p.seat);
  if(!arena.seats.includes(arena.me))arena.seats.push(arena.me);
  arena.names=Object.fromEntries(players.map(p=>[p.seat,p.name]));
  const host=players.find(p=>p.host)?.seat??(TABLE.host?arena.me:arena.seats[0]);
  arena.order=[host,...arena.seats.filter(s=>s!==host)];
  arena.status=Object.fromEntries(arena.seats.map(s=>[s,'in']));
  arena.elves=new Map();
  for(const s of arena.seats)if(s!==arena.me)arena.elves.set(s,{seat:s,room:0,p:ARENA_START[arena.seats.indexOf(s)%4].slice(),tp:null,yaw:0,sprint:false,seen:0,stride:0});
  arena.cycle=rooms.map(()=>0);
  Object.assign(arena,{pendingBell:-1,pendingAt:0,sent:0,snitchReady:0,rung:{},catching:{},snitchPays:0,ended:false,warned:-1,runner:null,santaAt:0,santaTo:null,outAt:null,
    teamBells:0,quota:HEIST_QUOTA*arena.seats.length,rescueT:0,rescueJingle:0,creaks:0,loudUntil:0,bump:false,bumpBlock:null,lure:null,earned:0});
  const start=ARENA_START[arena.seats.indexOf(arena.me)%4];
  Object.assign(player,{room:0,p:clearOf(0,start,.3),yaw:Math.atan2(-start[0],start[2])});
  Object.assign(santa,{room:4,p:clearOf(4,[3.6,0,3.6],.35),yaw:-Math.PI*.75,alert:0,route:0,last:null,wait:0,
    speed:1+ARENA.speedUp*Math.max(0,arena.seats.length-1)});
  // The clock runs from the table's shared start, so a phone that reopens
  // the game mid-round lands at the same moment as everyone else.
  Object.assign(arena,{t0:TABLE.startAt||Date.now(),pausedMs:0,pausedAt:0});
  game.time=arenaClock();
  game.route=Math.floor(game.time/ARENA.shift);
  $('objectives').hidden=true;$('roster').hidden=false;
  if(HEIST)$('bells').previousElementSibling.textContent='Team bells';
  $('clockStat').hidden=false;
  paintArena();
  say(HEIST?`The Heist: ring ${arena.quota} bells as a team, then everyone gets out. Caught elves wait in Santa’s sack.`
    :'Last Elf Standing: ring the most bells, then get out. The door opens at one minute.',4);
}
// Which phone runs Santa: the host, or the next seat if the host goes quiet.
function arenaRunner(){
  const now=performance.now();
  for(const s of arena.order){
    if(s===arena.me)return s;
    const e=arena.elves.get(s);
    if(e&&now-e.seen<ARENA.stale*1000)return s;
  }
  return arena.me;
}
function arenaSanta(dt,heard){
  const runner=arenaRunner();
  if(runner!==arena.runner){
    // Taking Santa over: start from where he was last seen, calm.
    if(arena.runner!==null&&runner===arena.me){santa.alert=0;santa.last=null;santa.route=0;}
    arena.runner=runner;
  }
  if(runner===arena.me){
    const targets=[];
    if(arena.status[arena.me]==='in')targets.push({room:player.room,p:player.p,heard,self:true,seat:arena.me});
    for(const e of arena.elves.values())if(arena.status[e.seat]==='in'&&e.tp)targets.push({room:e.room,p:e.p,heard:e.sprint,seat:e.seat});
    // A Snitch Bell pulls him toward the rung elf.
    const ring=Object.values(arena.rung).filter(x=>x.pull>game.time).sort((a,b)=>b.at-a.at)[0];
    if(ring&&!santa.alert){const t=ring.target===arena.me?{room:player.room,p:player.p}:arena.elves.get(ring.target);if(t){santa.alert=3.5;santa.last={room:t.room,p:t.p.slice()};}}
    const sees=ai(dt,targets);
    // Catches are decided here, so only one phone ever calls them.
    for(const t of targets){
      if(t.room===santa.room&&Math.hypot(...sub(t.p,santa.p))<.76&&visible(santa.room,santa.p,t.p))arenaCatch(t.seat,'caught');
    }
    return sees;
  }
  // Someone else runs him: ease toward the latest position they sent.
  if(arena.santaTo){
    const to=arena.santaTo;
    if(to.room!==santa.room||Math.hypot(...sub(to.p,santa.p))>4){santa.room=to.room;santa.p=to.p.slice();}
    else{
      const before=santa.p;
      santa.p=add(santa.p,scale(sub(to.p,santa.p),1-Math.exp(-dt*10)));
      santa.v=scale(sub(santa.p,before),1/Math.max(dt,1e-3));
    }
    santa.yaw=to.yaw;santa.alert=to.alert;
  }
  return false;
}
function arenaCatch(seat,why){
  if(arena.status[seat]!=='in'||game.time-(arena.catching[seat]||-9)<1.5)return;
  arena.catching[seat]=game.time;
  const ring=arena.rung[seat];
  const by=ring&&game.time-ring.at<ARENA.snitchWindow?ring.by:null;
  XG.act({k:'catch',seat,why,by});
}
function arenaTakeBell(room){
  if(arena.pendingBell===room&&performance.now()-arena.pendingAt<1500)return;
  if(arena.bumpBlock&&arena.bumpBlock.room===room&&game.time<arena.bumpBlock.until)return;
  if(arena.bump){
    // Bell Bump: this pickup is knocked back into place; try again in a moment.
    arena.bump=false;arena.bumpBlock={room,until:game.time+2};
    audio?.stinger();say('Bell Bump! The bell slipped back onto its stand. Try again in 2 seconds.',2.6);
    return;
  }
  arena.pendingBell=room;arena.pendingAt=performance.now();
  XG.act({k:'bell',room,c:arena.cycle[room],m:Math.round(game.mult*10)});
}
function arenaEscape(){
  if(arena.status[arena.me]!=='in'||arena.outAt!==null)return;
  arena.outAt=game.time;
  XG.act({k:'out'});
}
function arenaSnitch(){
  if(HEIST||arena.status[arena.me]!=='caught'||game.time<arena.snitchReady)return;
  const target=arenaSnitchTarget();
  if(target==null){say('No elf close enough to snitch on. Find one in this room.',2.2);return;}
  arena.snitchReady=game.time+ARENA.snitchGap;
  XG.act({k:'snitch',target});
}
// The nearest living elf in this room, within 8 metres.
function arenaSnitchTarget(){
  let best=null,min=8;
  for(const e of arena.elves.values()){
    if(arena.status[e.seat]!=='in'||e.room!==player.room||!e.tp)continue;
    const d=Math.hypot(...sub(e.p,player.p));
    if(d<min){min=d;best=e.seat;}
  }
  return best;
}
function arenaAct({from,data}){
  if(!AT_TABLE||!data||game.mode==='loading')return;
  const k=data.k;
  if(k==='bell'){
    const room=data.room|0;
    if(arena.pendingBell===room&&from===arena.me)arena.pendingBell=-1;
    if(!rooms[room]||!bellUp(room)||data.c!==arena.cycle[room]||arena.status[from]!=='in')return;   // someone beat them to it
    found[room]=true;if(room===game.bellRoom)game.bellRoom=pickRoom();arena.cycle[room]++;game.regen[room]=game.time+BELL_REGEN;
    arena.teamBells++;
    if(HEIST&&arena.teamBells===arena.quota)say(arenaElapsed()<ARENA.doorAt?'Team quota reached. The front door opens at one minute.':'Team quota reached. The front door is open: everyone out!',3.2);
    if(from===arena.me){
      game.bells++;
      if(game.bells%2===0)XG.earn?.();   // a trick, in White Elephant Rules or for the Secret Grinch
      const earned=Math.round(BELL*clamp((data.m|0)/10,1,5));
      game.score+=earned;audio?.pickup();emitScore();
      if(!HEIST||arena.teamBells!==arena.quota)say(`+${earned.toLocaleString()}`+(!HEIST&&game.bells===3?(arenaElapsed()<ARENA.doorAt?' · Three bells. The door opens at one minute.':' · Three bells. The front door is open to you.'):''));
    }else{
      if(player.room===room)say(arenaName(from)+' took this room’s bell.',2);
      arena.bells=arena.bells||{};arena.bells[from]=(arena.bells[from]||0)+1;
    }
  }else if(k==='catch'){
    const seat=data.seat|0;
    if(arena.status[seat]!=='in')return;
    arena.status[seat]=HEIST?'sacked':'caught';
    if(data.by===arena.me&&seat!==arena.me){
      arena.snitchPays++;game.score+=ARENA.snitchPay;emitScore();
      say(`Your Snitch Bell got ${arenaName(seat)} caught · +${ARENA.snitchPay}`,3);
    }
    if(seat===arena.me&&HEIST){
      audio?.stinger();
      Object.assign(player,{room:4,p:[0,0,2.25],yaw:Math.PI,v:[0,0,0]});
      say('Santa stuffed you in his sack. A teammate can free you by standing at the sack for 3 seconds.',4.5);
    }else if(HEIST)say(arenaName(seat)+' is in Santa’s sack. Stand at the sack in the Sack Room for 3 seconds to free them.',3.5);
    else if(seat===arena.me){
      game.caught=true;audio?.stinger();emitScore();
      arena.snitchReady=game.time+3;
      say(data.why==='composure'?'Composure lost. You’re a Snitch now: ring a Snitch Bell near an elf to send Santa after them.':'Santa caught you. You’re a Snitch now: ring a Snitch Bell near an elf to send Santa after them.',4.5);
    }else say(arenaName(seat)+(data.why==='composure'?' lost their composure.':' was caught by Santa.')+' They’re a Snitch now.',3);
    santa.alert=0;santa.last=null;
  }else if(k==='free'){
    const seat=data.seat|0;
    if(!HEIST||arena.status[seat]!=='sacked'||arena.status[from]!=='in')return;
    arena.status[seat]='in';arena.catching[seat]=game.time+1.5;   // a moment's grace to get away
    if(seat===arena.me){game.composure=1;audio?.pickup();say(arenaName(from)+' got you out of the sack. Run!',3);}
    else if(from===arena.me){arena.rescues=(arena.rescues||0)+1;say('You freed '+arenaName(seat)+'.',2.6);}
    else say(arenaName(from)+' freed '+arenaName(seat)+' from the sack.',2.6);
  }else if(k==='lure'){
    // A Snitch Bell trick or a rescue at the sack: the phone running Santa sends him there.
    const room=clamp(data.room|0,0,rooms.length-1),p=[Number(data.x)||0,0,Number(data.z)||0];
    if(arena.runner===arena.me){santa.alert=4.5;santa.last={room,p};}
    if(room===player.room&&from!==arena.me)audio?.jingle(0,.8);
  }else if(k==='out'){
    if(arena.status[from]!=='in')return;
    arena.status[from]='out';
    if(HEIST){
      if(from===arena.me)say('You’re out. The escape bonus pays only if the whole team gets out.',3.6);
      else say(arenaName(from)+' is out the front door.',2.6);
    }else if(from===arena.me){
      game.escapeBonus=ESCAPE_BONUS;game.score+=ESCAPE_BONUS;emitScore();
      say(`You escaped · +${ESCAPE_BONUS}. You can watch the others until the round ends.`,4);
    }else say(arenaName(from)+' escaped through the front door.',3);
  }else if(k==='snitch'){
    const target=data.target|0;
    if(arena.status[from]!=='caught'||arena.status[target]!=='in')return;
    arena.rung[target]={by:from,target,at:game.time,pull:game.time+5};
    const where=target===arena.me?player.room:arena.elves.get(target)?.room;
    if(where===player.room)audio?.jingle(0,1);
    say(target===arena.me?arenaName(from)+' rang a Snitch Bell on you. Santa is coming.':arenaName(from)+' rang a Snitch Bell on '+arenaName(target)+'.',3);
  }
  paintArena();
}
// White Elephant Rules tricks (and the Secret Grinch's in The Heist), landing on this phone.
function arenaTrick({id}){
  if(!AT_TABLE||arena.ended||game.mode!=='playing')return;
  if(id==='snitchbell'){
    say('Snitch Bell! A bell is ringing right next to you, and Santa is on his way.',3);
    audio?.jingle(0,1);
    XG.act({k:'lure',room:player.room,x:+player.p[0].toFixed(2),z:+player.p[2].toFixed(2)});
  }else if(id==='creaky'){
    arena.creaks=3;say('Creaky Board! Your next 3 steps creak as loud as a sprint.',3);
  }else if(id==='bump'){
    arena.bump=true;say('Bell Bump! Your next bell will slip back onto its stand.',3);
  }
}
function arenaPos({from,data}){
  if(!AT_TABLE||!data||from===arena.me)return;
  const e=arena.elves.get(from);
  if(!e)return;
  const p=[Number(data.x)||0,0,Number(data.z)||0],room=clamp(data.r|0,0,rooms.length-1);
  if(e.room!==room||!e.tp){e.room=room;e.p=p.slice();}
  if(arena.status[from]==='gone')arena.status[from]='in';
  e.tp=p;e.yaw=Number(data.y)||0;e.sprint=!!data.sp;e.seen=performance.now();
  if(Array.isArray(data.s)&&from===arenaRunner()){
    const [r,x,z,yaw,alert]=data.s.map(Number);
    arena.santaTo={room:clamp(r|0,0,rooms.length-1),p:[x||0,0,z||0],yaw:yaw||0,alert:alert||0};
  }
}
function arenaStep(dt,running){
  const t=arenaElapsed();
  // The manor rearranges for everyone at once, on the shared clock.
  const route=Math.floor(t/ARENA.shift);
  const warnAt=(route+1)*ARENA.shift-ARENA.warn;
  if(t>=warnAt&&arena.warned!==route+1){arena.warned=route+1;say('The manor shifts in 3 seconds. Mind the doorways.',2.6);}
  if(route!==game.route){
    game.route=route;
    const fade=$('fade');
    if(!reducedEffects){fade.classList.add('on');setTimeout(()=>fade.classList.remove('on'),320);}
    say('The manor rearranges itself.',2);
  }
  // Ease the other elves toward their last reported spot.
  const now=performance.now();
  for(const e of arena.elves.values()){
    if(!e.tp)continue;
    const before=e.p;
    e.p=add(e.p,scale(sub(e.tp,e.p),1-Math.exp(-dt*10)));
    e.stride+=Math.hypot(...sub(e.p,before))*6;
    // A phone silent for 15 seconds has left; it no longer holds the round open.
    if(arena.status[e.seat]==='in'&&now-e.seen>ARENA.gone*1000&&t>ARENA.gone)arena.status[e.seat]='gone';
  }
  if(now-arena.sent>1000/ARENA.posHz){
    arena.sent=now;
    const d={r:player.room,x:+player.p[0].toFixed(2),z:+player.p[2].toFixed(2),y:+player.yaw.toFixed(2),sp:running||game.time<arena.loudUntil?1:0};
    if(arena.runner===arena.me)d.s=[santa.room,+santa.p[0].toFixed(2),+santa.p[2].toFixed(2),+santa.yaw.toFixed(2),+santa.alert.toFixed(1)];
    XG.pos?.(d);
  }
  // The Heist: stand at the sack for 3 seconds to free whoever is in it.
  // The sack jingles the whole time, and Santa hears it from anywhere.
  if(HEIST){
    const sacked=arena.seats.filter(x=>arena.status[x]==='sacked');
    if(arena.status[arena.me]==='in'&&sacked.length&&near(SPOTS.sack)){
      if(arena.rescueT===0){
        say('Freeing '+arenaName(sacked[0])+'… hold still. The sack is jingling.',RESCUE_SECONDS);
        XG.act({k:'lure',room:4,x:+player.p[0].toFixed(2),z:+player.p[2].toFixed(2)});
      }
      arena.rescueT+=dt;arena.loudUntil=game.time+.5;
      if(game.time>arena.rescueJingle){audio?.jingle(0,1);arena.rescueJingle=game.time+.4;}
      if(arena.rescueT>=RESCUE_SECONDS){arena.rescueT=0;XG.act({k:'free',seat:sacked[0]});}
    }else arena.rescueT=0;
  }
  const left=Math.max(0,Math.ceil(ARENA.round-t));
  $('clock').textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
  const btn=$('snitch');
  if(!HEIST&&arena.status[arena.me]==='caught'){
    btn.hidden=false;
    const wait=Math.ceil(arena.snitchReady-game.time);
    btn.disabled=wait>0;
    btn.textContent=wait>0?'Snitch Bell · '+wait+' s':'🔔 Snitch Bell';
  }else btn.hidden=true;
  if(!arenaLiving().length||t>=ARENA.round)arenaEnd();
}
function paintArena(){
  const me=arena.status[arena.me];
  document.body.dataset.ghost=me==='caught'?'snitch':me==='out'?'out':'';
  $('ghostTag').textContent=me==='caught'?'SNITCH · Santa can’t see you':me==='out'?'ESCAPED · watching':me==='sacked'?'IN THE SACK · wait for a rescue':'';
  $('ghostTag').hidden=me==='in';
  $('roster').replaceChildren(...arena.seats.map(s=>{
    const li=document.createElement('li');
    const st=arena.status[s];
    li.dataset.state=st;
    li.textContent=SYM[s]+' '+(s===arena.me?'You':arena.names[s]||'Someone')+' · '+(st==='in'?'inside':st==='out'?'escaped':st==='caught'?'Snitch':st==='sacked'?'in the sack':'left');
    return li;
  }));
}
function arenaEnd(){
  if(arena.ended)return;
  arena.ended=true;game.ended=true;
  const st=arena.status[arena.me];
  const win=st==='out';
  // An elf still inside (or in the sack) at the end counts as caught.
  if(st==='in'||st==='sacked'){game.caught=true;arena.status[arena.me]='caught';}
  // The Heist pays the escape bonus to everyone, only if everyone got out.
  const teamOut=HEIST&&arena.seats.every(x=>arena.status[x]==='out'||arena.status[x]==='gone');
  if(teamOut){game.escapeBonus=ESCAPE_BONUS;game.score+=ESCAPE_BONUS;emitScore();}
  game.mode=win?'escaped':'caught';
  clearControls();
  if(document.pointerLockElement===canvas)document.exitPointerLock();
  audio?.set(0,false);
  $('snitch').hidden=true;
  const reason=win?'Escaped':st==='in'?'Still inside at the bell':st==='sacked'?'Still in the sack':'Caught';
  XG?.end({
    nice:Math.min(1000,game.score),
    naughty:naughty(),
    title:win?'You escaped.':'Ho, ho, no.',
    summary:HEIST?(teamOut?'The whole team got out. Santa is counting his bells.':win?'You got out, but not everyone did, so no escape bonus.':reason+'. Santa kept you for the night.')
      :win?'Out the front door with '+game.bells+' bells.':reason+'. Santa kept you for the night.',
    lines:[
      ['Outcome',reason],
      ['Golden Bells',String(game.bells)],
      ...(HEIST?[['Team bells',arena.teamBells+' of '+arena.quota],['Escape bonus',teamOut?'+'+ESCAPE_BONUS.toLocaleString()+' (the whole team got out)':'none (not everyone got out)'],...(arena.rescues?[['Elves you freed',String(arena.rescues)]]:[])]
        :win?[['Escape bonus','+'+ESCAPE_BONUS.toLocaleString()]]:[]),
      ...(arena.snitchPays?[['Snitch Bells that landed',arena.snitchPays+' · +'+arena.snitchPays*ARENA.snitchPay]]:[]),
      ['★ Nice points',game.score.toLocaleString()],
      ['Traps sprung',String(game.traps)]
    ],
    details:{gameId:'santas-coming',difficulty:'manor',table:HEIST?'heist':'last-elf',teamBells:arena.teamBells,rescues:arena.rescues||0,outcome:win?'escaped':'caught',reason,failed:!win,
      bells:game.bells,traps:game.traps,snitched:arena.snitchPays,elapsedMs:Math.round(game.time*1000),bestPossible:1000}
  });
}
// Where the trap corridor lets you out: a doorway in a room Santa is not in,
// kept steady until he moves to another room.
function safeDoor(){
  if(game.safeFor!==santa.room||!game.safe){
    const options=portals.slice(0,ROUTED).filter(p=>p.room!==santa.room);
    game.safe=options[Math.floor(Math.random()*options.length)];game.safeFor=santa.room;
  }
  return game.safe;
}
function targetDoor(source,sprinting=false){
  const i=portals.indexOf(source);
  if(i===3&&sprinting)return trapIn;
  if(i>=ROUTED)return safeDoor();
  return portals[routes[game.route % routes.length][i]];
}
function clearControls(){
  controls.keys.clear();controls.move=null;controls.look=null;controls.x=0;controls.y=0;controls.mouseDrag=false;
  $('joy').hidden=true;
}
function look(dx,dy){
  player.yaw=(player.yaw+dx+tau)%tau;
  player.pitch=clamp(player.pitch-dy,-1.37,1.37);
}
function pointerLock(){
  try{const request=canvas.requestPointerLock?.();request?.catch(()=>{});}catch{}
}
addEventListener('pointerdown',e=>{
  if(gpu&&game.mode!=='error')startAudio();
  if(game.mode!=='playing'||portrait.matches||e.target!==canvas)return;
  if(e.pointerType==='mouse'){
    controls.mouseDrag=true;pointerLock();return;
  }
  try{canvas.setPointerCapture(e.pointerId);}catch{}
  // A new touch on a side always takes that side over. If the browser
  // never sent the old finger's pointerup or pointercancel (Android can
  // drop it when touches are interrupted, e.g. going full screen), the
  // stick used to stay bound to a finger that no longer exists and every
  // later touch on the left was ignored.
  if(e.clientX<innerWidth/2){
    controls.move={id:e.pointerId,x:e.clientX,y:e.clientY};controls.x=0;controls.y=0;
    const j=$('joy');j.hidden=false;j.style.left=e.clientX+'px';j.style.top=e.clientY+'px';
    $('nub').style.transform='none';
  }else{
    controls.look={id:e.pointerId,x:e.clientX,y:e.clientY,samples:[[performance.now(),e.clientX,e.clientY]],flicked:false};
  }
});
addEventListener('pointermove',e=>{
  if(game.mode!=='playing')return;
  if(e.pointerType==='mouse'){
    if(document.pointerLockElement===canvas||controls.mouseDrag)look(e.movementX*.0025,e.movementY*.0025);
    return;
  }
  // A finger moving on the left with no stick bound to it (its pointerdown
  // never reached us, or the stick was cleared mid-touch) takes the stick
  // over, so the stick can't freeze while a thumb is on the glass.
  if(e.target===canvas&&!controls.move&&controls.look?.id!==e.pointerId&&e.clientX<innerWidth/2){
    try{canvas.setPointerCapture(e.pointerId);}catch{}
    controls.move={id:e.pointerId,x:e.clientX,y:e.clientY};
    const joy=$('joy');joy.hidden=false;joy.style.left=e.clientX+'px';joy.style.top=e.clientY+'px';
    $('nub').style.transform='none';
  }
  const j=controls.move,l=controls.look;
  if(j?.id===e.pointerId){
    const x=(e.clientX-j.x)/47,y=(e.clientY-j.y)/47,k=Math.max(1,Math.hypot(x,y));
    controls.x=x/k;controls.y=y/k;
    $('nub').style.transform=`translate(${controls.x*42}px,${controls.y*42}px)`;
  }
  if(l?.id===e.pointerId){
    const now=performance.now();
    l.samples.push([now,e.clientX,e.clientY]);
    while(l.samples.length>1&&l.samples[0][0]<now-105)l.samples.shift();
    const [t,x,y]=l.samples[0];
    const dx=e.clientX-x,dy=e.clientY-y;
    if(!l.flicked&&Math.abs(dx)>43&&Math.abs(dx)>Math.abs(dy)*1.65&&Math.abs(dx)/Math.max(16,now-t)>1.05){
      look(Math.PI-(l.x-x)*.006,0);l.flicked=true;
    }else if(!l.flicked)look((e.clientX-l.x)*.006,(e.clientY-l.y)*.005);
    l.x=e.clientX;l.y=e.clientY;
  }
});
function release(e){
  if(controls.move?.id===e.pointerId){controls.move=null;controls.x=0;controls.y=0;$('joy').hidden=true;}
  if(controls.look?.id===e.pointerId)controls.look=null;
  if(e.pointerType==='mouse')controls.mouseDrag=false;
}
for(const name of ['pointerup','pointercancel','lostpointercapture'])addEventListener(name,release);
const gameKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','KeyQ','KeyE']);
addEventListener('keydown',e=>{
  if(game.mode!=='playing'||!gameKeys.has(e.code))return;
  e.preventDefault();controls.keys.add(e.code);
  if(e.code==='KeyQ'&&!e.repeat)look(Math.PI,0);
  if(e.code==='KeyE'&&!e.repeat&&AT_TABLE)arenaSnitch();
});
$('snitch').addEventListener('click',()=>{if(game.mode==='playing'&&AT_TABLE)arenaSnitch();});
addEventListener('keyup',e=>controls.keys.delete(e.code));
addEventListener('blur',clearControls);
portrait.addEventListener('change',clearControls);
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearControls();});
// Going full screen interrupts every touch; don't keep walking on a lost finger.
for(const name of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(name,clearControls);
for(const e of ['gesturestart','gesturechange','contextmenu','dblclick'])
  addEventListener(e,event=>event.preventDefault(),{passive:false});
$('start').addEventListener('click',()=>{});
// Losing pointer lock mid-run (Esc on desktop) opens the frame's Menu.
document.addEventListener('pointerlockchange',()=>{
  if(document.pointerLockElement!==canvas&&game.mode==='playing'&&!matchMedia('(pointer:coarse)').matches)XG?.pause?.();
});

function intersects(a,b,block,pad=0){
  let lo=0,hi=1;
  for(const [axis,center,half] of [[0,block.x,block.w+pad],[2,block.z,block.d+pad]]){
    const delta=b[axis]-a[axis];
    const left=center-half-a[axis],right=center+half-a[axis];
    if(Math.abs(delta)<.00001){if(left>0||right<0)return false;continue;}
    const s=left/delta,t=right/delta;
    lo=Math.max(lo,Math.min(s,t));hi=Math.min(hi,Math.max(s,t));
    if(lo>hi)return false;
  }
  return true;
}
const visible=(room,a,b)=>!rooms[room].solid.some(box=>intersects(a,b,box));
function navigable(room,a,b,pad=.31){
  return !rooms[room].solid.some(box=>intersects(a,b,box,pad));
}
const inside=(p,box,pad)=>Math.abs(p[0]-box.x)<box.w+pad&&Math.abs(p[2]-box.z)<box.d+pad;
// Nearest point outside every padded block. Anything that ends up inside
// one (an actor, or a goal hugging the tree) is pushed out the short way,
// so nobody can be sealed inside a collider with every move refused.
function clearOf(room,p,pad){
  let q=p.slice();
  for(let pass=0;pass<3;pass++){
    const box=rooms[room].solid.find(b=>inside(q,b,pad));
    if(!box)break;
    const ox=box.w+pad+.01-Math.abs(q[0]-box.x),oz=box.d+pad+.01-Math.abs(q[2]-box.z);
    if(ox<oz)q[0]+=(q[0]<box.x?-ox:ox);else q[2]+=(q[2]<box.z?-oz:oz);
  }
  return q;
}
const corners=rooms.map(r=>r.solid.flatMap(box=>[-1,1].flatMap(x=>[-1,1].map(z=>[
  box.x+x*(box.w+.42),0,box.z+z*(box.d+.42)
]))).filter(p=>Math.abs(p[0])<r.w-.28&&Math.abs(p[2])<r.d-.28));
function waypoint(room,start,goal){
  // Santa used to freeze mid-chase (pursuit music still playing) whenever
  // the goal sat inside the planning margin, e.g. the player pressed
  // against the tree, or he himself stood in it: no route existed, so he
  // was told to stay put. Plan from and to clear points instead.
  start=clearOf(room,start,.31);goal=clearOf(room,goal,.31);
  if(navigable(room,start,goal))return goal;
  const nodes=[start,goal,...corners[room]],seen=new Set();
  const costs=nodes.map(()=>Infinity),first=nodes.map(()=>0);
  costs[0]=0;
  while(seen.size<nodes.length){
    let i=-1;
    for(let j=0;j<nodes.length;j++)if(!seen.has(j)&&(i<0||costs[j]<costs[i]))i=j;
    if(!Number.isFinite(costs[i]))break;
    if(i===1)return nodes[first[i]];
    seen.add(i);
    for(let j=1;j<nodes.length;j++){
      if(seen.has(j)||!navigable(room,nodes[i],nodes[j]))continue;
      const g=costs[i]+Math.hypot(...sub(nodes[i],nodes[j]));
      if(g<costs[j]){costs[j]=g;first[j]=i===0?j:first[i];}
    }
  }
  // No route found: head for the goal anyway and slide along whatever is
  // in the way. Standing still is the one thing Santa should never do.
  return goal;
}
// The doorway that starts the shortest walk to the target room, on the
// manor's current route.
function portalInPath(room,target){
  const doors=roomDoors[room];
  const first=new Map(),todo=[];
  for(const p of doors){const to=targetDoor(p).room;if(to===target)return p;if(!first.has(to)){first.set(to,p);todo.push(to);}}
  while(todo.length){
    const r=todo.shift();
    for(const q of roomDoors[r]){
      const to=targetDoor(q).room;
      if(to===target)return first.get(r);
      if(to!==room&&!first.has(to)){first.set(to,first.get(r));todo.push(to);}
    }
  }
  return doors[0];
}
function moveActor(actor,dt,sprinting){
  const old=actor.p;
  const next=add(old,scale(actor.v,dt));
  const pad=actor===player?.24:.31;
  for(const p of roomDoors[actor.room]){
    const before=dot(sub(old,p.p),p.n),after=dot(sub(next,p.p),p.n);
    if(before>=-1e-6&&after<0&&before>after){
      const seam=add(old,scale(sub(next,old),before/(before-after)));
      if(Math.abs(dot(sub(seam,p.p),p.t))>p.width/2-pad)continue;
      const dest=targetDoor(p,sprinting);
      actor.room=dest.room;
      actor.p=transformPoint(next,p,dest);
      actor.v=transformVector(actor.v,p,dest);
      actor.yaw=heading(transformVector(forward(actor.yaw),p,dest));
      if(actor===player&&p===portals[3]&&sprinting){
        if(game.time-game.loopHint>1.35){
          say('Santa: “You really thought that hallway went somewhere? Forty-four metres. Walk.”',3.6);
          audio?.stinger();game.loopHint=game.time;game.traps++;emitScore();
        }
      }
      return;
    }
  }
  const r=rooms[actor.room];
  // Never start a move from inside a block: the segment test would refuse
  // every direction, including straight back out.
  if(r.solid.some(box=>inside(actor.p,box,pad)))actor.p=clearOf(actor.room,actor.p,pad);
  for(const axis of [0,2]){
    const trial=actor.p.slice();trial[axis]=next[axis];
    const doorNear=roomDoors[actor.room].some(p=>Math.abs(p.n[axis])>.5&&
      Math.abs(dot(sub(trial,p.p),p.t))<p.width/2-pad&&dot(sub(trial,p.p),p.n)>-.000001&&dot(sub(trial,p.p),p.n)<pad);
    const max=axis===0?r.w:r.d;
    trial[axis]=clamp(trial[axis],-max+(doorNear?0:pad),max-(doorNear?0:pad));
    if(navigable(actor.room,actor.p,trial,pad))actor.p=trial;
  }
}
function nearDoor(p,radius=1.25){
  const offset=sub(player.p,p.p);
  return player.room===p.room&&dot(offset,p.n)>=0&&dot(offset,p.n)<radius&&Math.abs(dot(offset,p.t))<p.width/2+.12;
}
// targets: the elves Santa can chase, [{room, p, heard, self}]. Solo it is
// just the player; at a table the phone running Santa passes every elf
// still inside. Returns whether he sees this phone's player.
function ai(dt,targets){
  let best=null;
  for(const t of targets){
    const same=t.room===santa.room;
    // Through an open doorway he sees the player where they'd stand in his room.
    const via=same?null:throughDoor(santa.room,santa.p,t.room,t.p,!!(t.self&&game.sprint));
    const at=via?via.p:t.p;
    const distance=Math.hypot(...sub(at,santa.p));
    const clear=same?visible(santa.room,santa.p,t.p):!!via;
    const sees=clear&&(distance<2.35||distance<17&&dot(forward(santa.yaw),unit(sub(at,santa.p)))>.48);
    const hears=same&&t.heard&&distance<17;
    if(!sees&&!hears)continue;
    if(!best||(sees&&!best.sees)||(sees===best.sees&&distance<best.distance))best={t,sees,distance};
  }
  if(best){
    santa.alert=best.sees?4.6:3.5;
    santa.last={room:best.t.room,p:best.t.p.slice()};
  }else{
    santa.alert=Math.max(0,santa.alert-dt);
  }
  if(santa.last&&santa.last.room===TRAP)santa.alert=0;   // he never follows into the trap
  const sees=!!(best&&best.sees),same=!!(santa.last&&santa.last.room===santa.room);
  let goal, chase=santa.alert>0&&santa.last;
  const roomBefore=santa.room;
  if(chase){
    goal=santa.last.room===santa.room?santa.last.p:pointOn(portalInPath(santa.room,santa.last.room),0,0,-1.0);
    if(!sees&&same&&Math.hypot(...sub(goal,santa.p))<.58)santa.alert=0;
  }else{
    const points=patrol[santa.room];
    if(santa.wait>0)santa.wait-=dt;
    // Once he has swept the room he usually leaves by the doorway that leads
    // toward a player (a hunch, not a sighting), otherwise he wanders.
    let exit=roomDoors[santa.room][santa.route%2];
    const prey=targets.find(t=>t.room!==santa.room&&t.room!==TRAP);
    if(prey&&santa.hunch!==false)exit=portalInPath(santa.room,prey.room);
    goal=santa.route>=points.length
      ?pointOn(exit,0,0,-1)
      :points[santa.route];
    if(Math.hypot(...sub(goal,santa.p))<.55){santa.route++;santa.wait=.38;}
  }
  const next=waypoint(santa.room,santa.p,goal);
  const dir=unit(sub(next,santa.p));
  if(Math.hypot(...dir)>.1){
    const desired=heading(dir),turn=Math.atan2(Math.sin(desired-santa.yaw),Math.cos(desired-santa.yaw));
    santa.yaw+=clamp(turn,-dt*7.8,dt*7.8);
  }
  santa.v=scale(dir,(chase?3.05:santa.wait>0?0:1.42)*(santa.speed||1));
  moveActor(santa,dt,false);
  if(roomBefore!==santa.room){santa.route=0;santa.wait=.25;santa.hunch=Math.random()<.75;}
  return !!(best&&best.sees&&best.t.self);
}
// Viewer at (room,p) looking for a point q in another room: the doorway it
// is visible through, as q's position in the viewer's room, or null.
function throughDoor(room,p,otherRoom,q,sprinting=false){
  let result=null,min=Infinity;
  for(const d of roomDoors[room]){
    const target=targetDoor(d,sprinting);
    if(target.room!==otherRoom)continue;
    const virtual=transformPoint(q,target,d);
    const a=dot(sub(p,d.p),d.n),b=dot(sub(virtual,d.p),d.n);
    if(a<=0||b>=0)continue;
    const seam=add(p,scale(sub(virtual,p),a/(a-b)));
    const distance=Math.hypot(...sub(virtual,p));
    if(Math.abs(dot(sub(seam,d.p),d.t))<d.width/2&&distance<min&&visible(room,p,seam)&&visible(target.room,transformPoint(seam,d,target),q)){
      result={p:virtual};min=distance;
    }
  }
  return result;
}
function santaRelative(){
  if(player.room===santa.room){
    return {p:santa.p,clear:visible(player.room,player.p,santa.p)};
  }
  let result=null,min=Infinity;
  for(const p of roomDoors[player.room]){
    const target=targetDoor(p,game.sprint);
    if(santa.room!==target.room)continue;
    const virtual=transformPoint(santa.p,target,p);
    const a=dot(sub(player.p,p.p),p.n),b=dot(sub(virtual,p.p),p.n);
    if(a<=0||b>=0)continue;
    const seam=add(player.p,scale(sub(virtual,player.p),a/(a-b)));
    const distance=Math.hypot(...sub(virtual,player.p));
    if(Math.abs(dot(sub(seam,p.p),p.t))<p.width/2&&distance<min&&visible(player.room,player.p,seam)&&visible(target.room,transformPoint(seam,p,target),santa.p)){
      result={p:virtual,clear:true};min=distance;
    }
  }
  return result;
}
function stepOnOrnaments(){
  const room=player.room;
  if(room===TRAP||game.time<game.ornBack[room])return false;
  const p=ornamentSpot(room);
  if(Math.hypot(...flat(sub(p,player.p)))>=ORNAMENT_R)return false;
  game.ornBack[room]=game.time+ORNAMENT_REGEN;
  game.ornSlot[room]=(game.ornSlot[room]+1+(AT_TABLE?0:Math.floor(Math.random()*2)))%3;
  audio?.stinger();say('Crunch! You stepped on an ornament. Santa heard that.',2.6);
  if(AT_TABLE)arena.loudUntil=game.time+1.2;
  else{santa.alert=4.6;santa.last={room:player.room,p:player.p.slice()};}
  return true;
}
function simulation(dt){
  // At a table the clock is the shared one, so a slow phone never falls
  // behind on the rearranges or the end of the round.
  if(AT_TABLE)game.time=arenaClock();else game.time+=dt;
  const pressing=(a,b)=>+(controls.keys.has(a)||controls.keys.has(b));
  const x=controls.x+pressing('KeyD','ArrowRight')-pressing('KeyA','ArrowLeft');
  const z=-controls.y+pressing('KeyW','ArrowUp')-pressing('KeyS','ArrowDown');
  const magnitude=Math.hypot(x,z);
  const running=(Math.hypot(controls.x,controls.y)>.5||pressing('ShiftLeft','ShiftRight'))&&magnitude>.10;
  game.sprint=running;
  const magnitudeAdjusted=running?clamp(magnitude,.76,1):clamp(magnitude*(controls.move?2:1),0,1);
  const f=forward(player.yaw),right=cross(f,up);
  const v=scale(unit(add(scale(f,z),scale(right,x))),magnitude>.08?magnitudeAdjusted*(running?5.3:2.19):0);
  const ease=1-Math.exp(-dt*15);
  player.v=add(player.v,scale(sub(v,player.v),ease));
  const before=player.p,oldRoom=player.room;
  if(AT_TABLE&&arena.status[arena.me]==='sacked')player.v=[0,0,0];
  moveActor(player,dt,running);
  if(oldRoom!==player.room&&oldRoom===santa.room&&santa.alert>0&&
    Math.hypot(...sub(before,santa.p))<12&&visible(oldRoom,before,santa.p)){
    santa.last={room:player.room,p:player.p.slice()};
  }
  const moving=oldRoom!==player.room||Math.hypot(...sub(before,player.p))>.14*dt;
  let heard=false;
  if(stepOnOrnaments())heard=true;
  if(moving){
    game.stride+=dt*(running?17:10);
    if(game.time>=game.step){
      if(running){audio?.foot();heard=true;}
      else if(AT_TABLE&&arena.creaks>0){arena.creaks--;audio?.foot();heard=true;arena.loudUntil=game.time+.6;if(!arena.creaks)say('The floorboards settle down.',1.6);}
      game.step=game.time+(running?.27:.43);
    }
  }else game.step=Math.min(game.step,game.time+.10);
  game.bob+=( (moving?(running?.046:.022):0)-game.bob)*ease;
  const sees=AT_TABLE?arenaSanta(dt,heard):ai(dt,[{room:player.room,p:player.p,heard,self:true}]);
  const rel=santaRelative();
  const delta=rel?sub(rel.p,player.p):[0,0,99];
  const distance=Math.hypot(...delta);
  const direct=rel?.clear&&distance<20&&dot(forward(player.yaw,player.pitch),unit(add(delta,[0,.24,0])))>.968;
  const danger=distance<6||direct;
  const ghost=AT_TABLE&&arena.status[arena.me]!=='in';
  game.mult=clamp(game.mult+dt*(danger&&!ghost?1.72:-.67),1,5);
  game.composure=ghost?1:clamp(game.composure+dt*(danger?-(direct?.17:.12):.115),0,1);
  const proximity=clamp((20-distance)/16,0,1);
  game.tension=clamp(proximity+(sees?.28:0)+(1-game.composure)*.49,0,1);
  game.nearby=clamp((9-distance)/8,0,1);
  if(game.time>game.jingle&&rel&&distance<17){
    audio?.jingle(dot(cross(forward(player.yaw),up),unit(delta)),clamp((19-distance)/17,.14,1));
    game.jingle=game.time+1.05+(1-game.tension)*2.3;
  }
  audio?.set(game.tension,true);
  if(AT_TABLE){
    if(!ghost&&game.composure<=0)arenaCatch(arena.me,'composure');
  }else if(game.composure<=0||(player.room===santa.room&&distance<.76&&rel?.clear)){
    audio?.stinger();game.caught=true;finish(false,game.composure<=0?'Composure lost':'Santa caught you');return;
  }
  const r=rooms[player.room];
  for(let i=0;i<found.length;i++){
    if(found[i]&&game.time>=game.regen[i]){found[i]=false;if(player.room===i&&bellUp(i))say('A Golden Bell rings back into place.',2.2);}
  }
  if(AT_TABLE){
    if(!ghost&&bellUp(player.room)&&Math.hypot(...flat(sub(r.bell,player.p)))<.88)arenaTakeBell(player.room);
  }else if(bellUp(player.room)&&Math.hypot(...flat(sub(r.bell,player.p)))<.88){
    found[player.room]=true;if(player.room===game.bellRoom)game.bellRoom=pickRoom();game.bells++;game.regen[player.room]=game.time+BELL_REGEN;
    const earned=Math.round(BELL*game.mult);
    game.score+=earned;audio?.pickup();emitScore();
    const objective=game.objectives.some(o=>o.done);
    const unlocking=!game.unlocked&&game.bells>=3&&objective;
    if(unlocking)game.unlocked=true;
    game.pendingRoute=game.route+1;
    say(unlocking?`+${earned.toLocaleString()} · The foyer’s front door is unlocked.`:
      game.bells===3&&!objective?`+${earned.toLocaleString()} · Three bells. Now finish one objective to open the door.`:
      `+${earned.toLocaleString()} · Something in the manor shifts.`);
    if(!game.sprintedHere)complete('light');
  }
  if(AT_TABLE)arenaStep(dt,running);
  else objectives(dt,distance,!!rel?.clear,running);
  // Cleaner room changes: rearrange only when the player is clear of every
  // doorway, behind a short fade, so no portal changes under your feet.
  if(game.pendingRoute!==null&&!roomDoors[player.room].some(p=>nearDoor(p,3))){
    const fade=$('fade');
    if(!reducedEffects){fade.classList.add('on');setTimeout(()=>fade.classList.remove('on'),320);}
    game.route=game.pendingRoute;game.pendingRoute=null;
    say('The manor rearranges itself.',2);
  }
  if(!ghost&&nearDoor(decoy)&&game.fakeAt===null){
    game.fakeAt=game.time;game.traps++;emitScore();say('Santa: “Naughty List. You read the sign, at least.”',3.6);
    audio?.stinger();
    if(santa.room===1){santa.alert=4.5;santa.last={room:1,p:player.p.slice()};}
  }
  if(AT_TABLE)game.unlocked=arenaElapsed()>=ARENA.doorAt&&(HEIST?arena.teamBells>=arena.quota:game.bells>=3);
  if(!ghost&&nearDoor(front)){
    if(game.unlocked){
      if(game.exitAt===null){game.exitAt=game.time;audio?.pickup();}
      if(game.time-game.exitAt>.44&&nearDoor(front,.66)){if(AT_TABLE)arenaEscape();else finish(true);}
    }else if(game.time-game.doorHint>3.5){
      game.doorHint=game.time;
      say(AT_TABLE?(arenaElapsed()<ARENA.doorAt?'The front door opens at the one minute mark.':HEIST?`The front door needs ${arena.quota} bells from the team. ${arena.teamBells} so far.`:'The front door needs three Golden Bells.')
        :game.bells>=3?'The front door needs one objective done too.':'The front door needs three Golden Bells and one objective.');
    }
  }
  if(game.time>game.notice)$('notice').style.opacity='0';
  $('score').textContent=game.score.toLocaleString();
  $('mult').textContent=game.mult.toFixed(1)+'×';
  $('bells').textContent=HEIST?arena.teamBells+'/'+arena.quota+(game.unlocked?' · open':''):game.unlocked?game.bells+' · open':Math.min(game.bells,3)+'/3';
  $('fill').style.transform='scaleX('+game.composure+')';
  $('track').setAttribute('aria-valuenow',Math.round(game.composure*100));
}
// Audio is created by a pointer event or the keyboard-activated start button.
let audio;
function startAudio(){
  if(muted)return;
  try{
    audio??=new Sound();
    if(audio.ctx.state==='suspended'||audio.ctx.state==='interrupted')audio.ctx.resume().catch(()=>{});
  }catch(error){console.warn('Procedural audio is unavailable:',error);}
}
class Sound{
  constructor(){
    this.ctx=new (window.AudioContext||window.webkitAudioContext)();
    const c=this.ctx;
    this.master=c.createGain();this.master.gain.value=.52;
    const compressor=c.createDynamicsCompressor();
    this.master.connect(compressor).connect(c.destination);
    this.space=c.createConvolver();
    const impulse=c.createBuffer(2,Math.floor(c.sampleRate*2.2),c.sampleRate);
    for(let channel=0;channel<2;channel++){
      const samples=impulse.getChannelData(channel);
      for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*Math.pow(1-i/samples.length,4)*.37;
    }
    this.space.buffer=impulse;
    const wet=c.createGain();wet.gain.value=.25;
    this.space.connect(wet).connect(this.master);
    this.noise=c.createBuffer(1,c.sampleRate*3,c.sampleRate);
    const samples=this.noise.getChannelData(0);
    let last=0;
    for(let i=0;i<samples.length;i++){
      last=.97*last+.03*(Math.random()*2-1);samples[i]=last*3.8;
    }
    const wind=c.createBufferSource();wind.buffer=this.noise;wind.loop=true;
    this.windFilter=c.createBiquadFilter();this.windFilter.type='bandpass';this.windFilter.frequency.value=130;
    this.windGain=c.createGain();this.windGain.gain.value=0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);wind.start();
    const bass=c.createOscillator();bass.type='sawtooth';bass.frequency.value=39;
    this.bassFilter=c.createBiquadFilter();this.bassFilter.type='lowpass';this.bassFilter.frequency.value=80;
    this.bassGain=c.createGain();this.bassGain.gain.value=0;
    bass.connect(this.bassFilter).connect(this.bassGain).connect(this.master);bass.start();
    this.bass=bass;
    this.next=0;this.lastUpdate=-1;this.note=0;
  }
  tone(time,hz,volume,duration,pan=0,metal=1,wet=.22){
    const c=this.ctx,carrier=c.createOscillator(),mod=c.createOscillator(),index=c.createGain();
    const env=c.createGain(),panner=c.createStereoPanner();
    panner.pan.value=clamp(pan,-1,1);
    carrier.frequency.value=hz;mod.frequency.value=hz*(metal>1?2.719:2.01);
    index.gain.setValueAtTime(hz*metal,time);
    index.gain.exponentialRampToValueAtTime(Math.max(1,hz*.016),time+duration*.67);
    mod.connect(index).connect(carrier.frequency);
    env.gain.setValueAtTime(.0001,time);
    env.gain.exponentialRampToValueAtTime(volume,time+.009);
    env.gain.exponentialRampToValueAtTime(.0001,time+duration);
    carrier.connect(env).connect(panner).connect(this.master);
    const send=c.createGain();send.gain.value=wet;panner.connect(send).connect(this.space);
    mod.start(time);carrier.start(time);mod.stop(time+duration);carrier.stop(time+duration+.02);
    carrier.onended=()=>{env.disconnect();panner.disconnect();send.disconnect();};
  }
  set(tension,active){
    const now=this.ctx.currentTime;
    if(this.ctx.state!=='running')return;
    const set=(param,value)=>param.setTargetAtTime(value,now,.22);
    if(!active||now-this.lastUpdate>.065){
      this.lastUpdate=now;
      const panic=clamp((tension-.42)/.58,0,1);
      set(this.windFilter.frequency,124+panic*820+Math.sin(now*1.5)*panic*135);
      set(this.windFilter.Q,.52+panic*15);
      set(this.windGain.gain,active?.31+panic*.91:0);
      set(this.bassGain.gain,active?panic*.25:0);
      set(this.bassFilter.frequency,74+panic*92+Math.sin(now*6)*panic*26);
      set(this.bass.frequency,38+Math.sin(now*4)*panic*2.7);
    }
    if(!active){this.next=now+.25;this.note=0;return;}
    // Silent Night opening contour, reharmonized with a minor third and later perturbed.
    if(now>=this.next){
      const notes=[67,69,67,63,67,69,67,63,74,74,70,72,72,67];
      const beats=[1.3,.52,.82,2.7,1.3,.52,.82,2.7,1.5,.8,2.4,1.5,.8,2.7];
      const i=this.note++%notes.length;
      const bend=(Math.random()-.5)*tension*tension*1.8;
      const hz=440*2**((notes[i]+bend-69)/12);
      this.tone(now+.01,hz,.12+.022*tension,.88,Math.sin(i)*.17,.64,.55);
      this.next=now+beats[i]*(.76-.56*tension)*(1+(Math.random()-.5)*tension*.75);
    }
  }
  foot(){
    if(this.ctx.state!=='running')return;
    const now=this.ctx.currentTime,c=this.ctx,src=c.createBufferSource(),filter=c.createBiquadFilter(),g=c.createGain();
    src.buffer=this.noise;filter.type='lowpass';filter.frequency.value=930;
    g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime(.89,now+.012);
    g.gain.exponentialRampToValueAtTime(.0001,now+.14);
    src.connect(filter).connect(g).connect(this.master);
    src.start(now,Math.random()*2.5,.16);src.onended=()=>g.disconnect();
  }
  jingle(pan,strength){
    if(this.ctx.state!=='running')return;
    const t=this.ctx.currentTime+.01;
    [587,877,719].forEach((f,i)=>this.tone(t+i*.045,f,.13*strength,.29,pan,2.3,.37));
  }
  stinger(){
    if(this.ctx.state!=='running')return;
    const t=this.ctx.currentTime+.01;
    [385,539,753,456,706].forEach((f,i)=>this.tone(t+i*.036,f,.25-i*.019,.75,(i%2-.5)*.66,3.1,.32));
  }
  pickup(){
    if(this.ctx.state!=='running')return;
    const t=this.ctx.currentTime+.01;
    [523,659,784].forEach((f,i)=>this.tone(t+i*.077,f,.17,.63,0,1.15,.4));
  }
}
function bellMesh(g,r,time){
  const [x,,z]=r.bell;
  const y=.99+Math.sin(time*2.6)*.10;
  g.lathe(x,y,z,[[.30,-.17],[.36,-.15],[.36,-.105],[.27,-.08],[.204,.02],[.162,.19],[.119,.28],[.047,.30],[.038,.38],[0,.39]],M.gold,22);
  g.lathe(x,y,z,[[.28,-.153],[.24,-.12],[.16,.005],[.05,.19],[0,.19]],M.brass,18);
  g.orb(x,y-.17,z,.071,M.brass);
  for(let i=0;i<3;i++){
    const a=time*1.45+i*tau/3;
    g.orb(x+Math.sin(a)*.49,y+.08*Math.sin(a*3),z+Math.cos(a)*.49,.035,M.warm);
  }
}
// Objective spots glitter until the objective is done: little four-way
// stars that circle, rise and twinkle. Shape and motion carry it, not colour.
// Reduced motion keeps a still ring of stars.
function sparkleMesh(g,{c:[cx,cy,cz],r},time){
  // Bigger spots (the sack) get more stars, and bigger ones, to read from the door.
  const n=Math.round(5+r*2),k=1+r*.35;
  for(let i=0;i<n;i++){
    let a=i*tau/n,y=cy,s=.08*k;
    if(!reducedEffects){
      a+=time*.8;
      const rise=(time*.3+i/n)%1;
      y=cy-.4+rise*.85;
      s=(.03+.1*Math.max(0,Math.sin(time*3.1+i*1.9))**2)*k;
    }
    const x=cx+Math.sin(a)*r,z=cz+Math.cos(a)*r,m=i%2?M.glint:M.warm,t=s*.28;
    g.box(x,y,z,s*2.6,t,t,m);g.box(x,y,z,t,s*2.6,t,m);g.box(x,y,z,t,t,s*2.6,m);
    g.orb(x,y,z,s*.45,M.glint);
  }
}
function santaMesh(g,time){
  const [x,,z]=santa.p;
  const f=forward(santa.yaw),right=cross(f,up);
  const local=(u,y,d)=>add([x,y,z],add(scale(f,d),scale(right,u)));
  const speed=Math.hypot(...santa.v);
  const walk=Math.sin(time*(speed>2?11:6.2))*Math.min(.23,speed*.11);
  const bob=Math.abs(walk)*.24;
  for(const s of [-1,1]){
    g.box(...local(s*.215,.23,s*walk),.32,.45,.33,M.velvet,santa.yaw);
    g.box(...local(s*.22,.105,.09+s*walk),.36,.21,.51,M.coal,santa.yaw);
    g.box(...local(s*.52,1.17+bob,-s*walk*.57),.26,.60,.30,M.velvet,santa.yaw);
    g.box(...local(s*.52,.91+bob,-s*walk*.57),.271,.145,.31,M.snow,santa.yaw);
    g.orb(...local(s*.52,.805+bob,-s*walk*.57),.114,M.coal);
  }
  g.lathe(x,.39+bob,z,[[0,0],[.50,0],[.54,.13],[.52,.58],[.415,1.04],[.34,1.17],[0,1.25]],M.velvet);
  g.lathe(x,.40+bob,z,[[.51,0],[.549,.045],[.55,.124],[.54,.154]],M.snow);
  g.lathe(x,.79+bob,z,[[.522,0],[.53,.025],[.528,.174],[.522,.19]],M.coal);
  g.box(...local(0,.88+bob,.531),.24,.185,.06,M.brass,santa.yaw);
  g.box(...local(0,.88+bob,.566),.14,.097,.024,M.coal,santa.yaw);
  g.orb(x,1.78+bob,z,.285,M.skin);
  for(const u of [-.17,-.085,0,.085,.17]){
    g.orb(...local(u,1.65+bob-Math.cos(u*7)*.12,.226),.144,M.snow);
  }
  g.orb(...local(0,1.805+bob,.281),.073,M.skin);
  for(const u of [-.105,.105]){
    g.orb(...local(u,1.868+bob,.254),.047,M.coal);
    g.orb(...local(u,1.868+bob,.294),.023,M.red);
  }
  g.lathe(x,1.95+bob,z,[[.303,0],[.32,.073],[.308,.123]],M.snow);
  g.lathe(x,2.06+bob,z,[[.30,0],[.267,.116],[.169,.234],[.077,.34],[0,.39]],M.velvet);
  g.orb(...local(.06,2.44+bob,-.035),.102,M.snow);
}
// Another elf at the table: green tunic, red hat, and their seat shape
// floating above the hat (● ▲ ■ ◆), so nobody is told apart by colour.
// Snitches and escaped elves are drawn in pale ice light.
function elfMesh(g,e,time){
  const [x,,z]=e.p,ghost=arena.status[e.seat]!=='in';
  const f=forward(e.yaw),right=cross(f,up);
  const local=(u,y,d)=>add([x,y,z],add(scale(f,d),scale(right,u)));
  const walk=Math.sin(e.stride)*.16,bob=Math.abs(walk)*.15+(ghost?.18+Math.sin(time*2.2)*.06:0);
  const body=ghost?M.ice:M.jade,hat=ghost?M.ice:M.ruby,skin=ghost?M.ice:M.skin;
  for(const s of [-1,1]){
    g.box(...local(s*.11,.2+bob,s*walk*.6),.14,.4,.15,ghost?M.ice:M.coal,e.yaw);
    g.box(...local(s*.28,.78+bob,-s*walk*.4),.12,.4,.13,body,e.yaw);
  }
  g.lathe(x,.38+bob,z,[[0,0],[.3,0],[.27,.38],[.2,.62],[0,.66]],body,12);
  g.lathe(x,.52+bob,z,[[.285,0],[.3,.03],[.29,.08]],ghost?M.ice:M.brass,12);
  g.orb(x,1.18+bob,z,.2,skin);
  g.lathe(x,1.3+bob,z,[[.23,0],[.2,.12],[.1,.34],[0,.5]],hat,10);
  g.orb(x,1.83+bob,z,.06,M.snow);
  // The seat shape, slowly turning above the head.
  const y=2.12+bob,spin=time*1.6,shape=e.seat%4;
  if(shape===0)g.orb(x,y,z,.13,M.gold);
  else if(shape===1)g.lathe(x,y-.1,z,[[0,0],[.17,0],[0,.24]],M.gold,3,spin);
  else if(shape===2)g.box(x,y,z,.22,.22,.22,M.gold,spin);
  else g.lathe(x,y-.15,z,[[0,0],[.15,.15],[0,.3]],M.gold,4,spin);
}
function doorPanel(g,p,opened){
  const w=p.width,h=p.height;
  const hinge=pointOn(p,-w/2,0,.073),t=add(scale(p.t,Math.cos(opened)),scale(p.n,Math.sin(opened)));
  const n=unit(cross(t,up));
  const rotated={p:hinge,t,n};
  wallBox(g,rotated,w/2,h/2,0,w,h,.12,M.oak);
  for(const y of [.67,2.11]){
    wallBox(g,rotated,w/2,y,.071,w-.31,.94,.06,M.trim);
    wallBox(g,rotated,w/2,y,.111,w-.45,.81,.028,M.oak);
  }
  g.orb(...pointOn(rotated,w-.24,1.23,.146),.082,M.brass);
}
function animationMesh(idx,time){
  const g=new Mesh();
  if(bellUp(idx))bellMesh(g,rooms[idx],time);
  if(santa.room===idx)santaMesh(g,time);
  if(!AT_TABLE)for(const [id,spot] of Object.entries(SPARKLE))
    if(spot.room===idx&&game.objectives?.some(o=>o.id===id&&!o.done))sparkleMesh(g,spot,time);
  if(AT_TABLE)for(const e of arena.elves.values())if(e.tp&&e.room===idx&&arena.status[e.seat]!=='gone')elfMesh(g,e,time);
  if(idx===0){
    opening(g,front,M.void,-.04);
    const open=game.exitAt==null?0:clamp((time-game.exitAt)*2.75,0,1)*1.42;
    doorPanel(g,front,open);
  }
  if(idx===5&&!done('cookie')){
    for(const [x,z] of [[.42,.95],[.6,1.05],[.5,.88]])g.lathe(x,.79,z,[[0,0],[.1,0],[.1,.035],[0,.035]],M.oak,10);
  }
  if(idx!==TRAP&&game.ornBack&&game.time>=game.ornBack[idx]){
    // A blue glass ball ringed by gold spikes: the shape reads without colour.
    const [x,,z]=ornamentSpot(idx);
    g.orb(x,.13,z,.13,M.blue);
    g.lathe(x,.24,z,[[0,0],[.05,0],[.03,.08],[0,.1]],M.gold,8);
    for(let i=0;i<8;i++){const a=i*tau/8;g.orb(x+Math.sin(a)*.2,.05,z+Math.cos(a)*.2,.035,M.gold);}
  }
  if(idx===1){
    const open=game.fakeAt==null?0:clamp((time-game.fakeAt)*3,0,1)*1.46;
    doorPanel(g,decoy,open);
  }
  return g;
}
function render(){
  resize();
  const {device}=gpu;
  const eye=add(player.p,[0,1.62+Math.sin((game.stride||0)*2)*(game.bob||0),0]);
  const dir=forward(player.yaw,player.pitch);
  const aspect=canvas.width/canvas.height;
  const right=cross(forward(player.yaw),up);
  const lantern=add(add(eye,scale(right,.28)),[0,-.22,0]);
  const lightDir=unit(add(dir,[0,-.08,0]));
  const shadowMatrix=projection(lantern,lightDir,1,2.33,.15,32);
  const time=game.time;
  const flicker=14+.65*Math.sin(time*17)+.44*Math.sin(time*31.3)+.22*Math.sin(time*67.9);
  const masks=roomDoors[player.room].map(p=>({source:p,to:targetDoor(p,game.sprint),mesh:gpu.masks[portals.indexOf(p)]}));
  function uniform(slot,r,cam,heading,lamp,aim,to){
    const clip=to?[...to.n,-dot(to.p,to.n)+.012]:[0,0,0,1];
    device.queue.writeBuffer(gpu.frames,slot*256,new Float32Array([
      ...projection(cam,heading,aspect,1.12,.021,70),...shadowMatrix,
      ...cam,slot===0?1:0,...lamp,flicker,...aim,0,
      ...rooms[r].lights[0],...rooms[r].lights[1],...clip
    ]));
  }
  uniform(0,player.room,eye,dir,lantern,lightDir,null);
  masks.forEach(({source,to},i)=>uniform(i+1,to.room,
    transformPoint(eye,source,to),transformVector(dir,source,to),
    transformPoint(lantern,source,to),transformVector(lightDir,source,to),to));
  const dynamicData=[];
  const ranges=rooms.map((_,r)=>{
    const g=animationMesh(r,time);
    const range={buffer:gpu.dynamic,first:dynamicData.length/10,count:g.data.length/10};
    for(const n of g.data)dynamicData.push(n);
    return range;
  });
  // Other elves at a table add geometry: grow the animated buffer when it runs out.
  const bytes=dynamicData.length*4;
  if(bytes>gpu.dynamic.size){
    gpu.dynamic.destroy();
    gpu.dynamic=device.createBuffer({size:Math.ceil(bytes*1.5/65536)*65536,usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_DST});
    for(const range of ranges)range.buffer=gpu.dynamic;
  }
  device.queue.writeBuffer(gpu.dynamic,0,new Float32Array(dynamicData));
  device.queue.writeBuffer(gpu.fx,0,new Float32Array([clamp((.68-(game.composure??1))/.68,0,1),game.nearby||0,0,0]));
  const encoder=device.createCommandEncoder();
  const renderMesh=(pass,mesh)=>{
    if(mesh.count){pass.setVertexBuffer(0,mesh.buffer);pass.draw(mesh.count,1,mesh.first);}
  };
  const renderRoom=(pass,r)=>{
    renderMesh(pass,gpu.stage[r]);renderMesh(pass,ranges[r]);
  };
  const shadow=encoder.beginRenderPass({label:'Player lantern shadow map',
    colorAttachments:[],depthStencilAttachment:{view:gpu.shadowView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'store'}});
  shadow.setPipeline(gpu.shadow);shadow.setBindGroup(0,gpu.frameGroup,[0]);renderRoom(shadow,player.room);shadow.end();
  const pass=encoder.beginRenderPass({colorAttachments:[{view:gpu.colorView,clearValue:[.038,.022,.04,1],loadOp:'clear',storeOp:'store'}],
    depthStencilAttachment:{view:gpu.depthView,depthClearValue:1,depthLoadOp:'clear',depthStoreOp:'discard',
      stencilClearValue:0,stencilLoadOp:'clear',stencilStoreOp:'discard'}});
  pass.setPipeline(gpu.opaque);pass.setBindGroup(0,gpu.frameGroup,[0]);pass.setBindGroup(1,gpu.shadowGroup);
  renderRoom(pass,player.room);
  // Mark real door planes against the parent room's depth. Each child gets its own stencil value.
  pass.setPipeline(gpu.mark);pass.setBindGroup(0,gpu.frameGroup,[0]);
  masks.forEach(({mesh},i)=>{pass.setStencilReference(i+1);renderMesh(pass,mesh);});
  // Clear only the depth under each stencil before rendering the transformed child and clip plane.
  for(const [i,{mesh,to}] of masks.entries()){
    pass.setStencilReference(i+1);
    pass.setPipeline(gpu.clearDepth);pass.setBindGroup(0,gpu.frameGroup,[0]);renderMesh(pass,mesh);
    pass.setPipeline(gpu.inside);pass.setBindGroup(0,gpu.frameGroup,[(i+1)*256]);pass.setBindGroup(1,gpu.shadowGroup);
    renderRoom(pass,to.room);
    for(const child of roomDoors[to.room])if(child!==to)renderMesh(pass,gpu.masks[portals.indexOf(child)]);
  }
  pass.end();
  const post=encoder.beginRenderPass({colorAttachments:[{view:gpu.context.getCurrentTexture().createView(),loadOp:'clear',storeOp:'store'}]});
  post.setPipeline(gpu.screen);post.setBindGroup(0,gpu.postGroup);post.draw(3);post.end();
  device.queue.submit([encoder.finish()]);
  if(AT_TABLE)arenaLabels(eye,dir,aspect);
}
// Names above the other elves in your room (plain DOM text, always readable).
function arenaLabels(eye,dir,aspect){
  const box=$('labels'),right=unit(cross(dir,up)),sky=cross(right,dir),f=1/Math.tan(1.12/2);
  const want=[];
  for(const e of arena.elves.values()){
    if(!e.tp||e.room!==player.room||arena.status[e.seat]==='gone')continue;
    const p=add(e.p,[0,2.45,0]),v=sub(p,eye),depth=dot(v,dir);
    if(depth<.3||depth>22||!visible(player.room,player.p,e.p))continue;
    const sx=dot(v,right)*f/aspect/depth,sy=dot(v,sky)*f/depth;
    if(Math.abs(sx)>1.1||Math.abs(sy)>1.1)continue;
    const st=arena.status[e.seat];
    want.push({text:SYM[e.seat]+' '+(arena.names[e.seat]||'Someone')+(st==='caught'?' · Snitch':st==='out'?' · out':''),x:(sx+1)/2*100,y:(1-sy)/2*100});
  }
  while(box.children.length<want.length)box.append(document.createElement('span'));
  [...box.children].forEach((n,i)=>{
    const w=want[i];
    n.hidden=!w;
    if(w){if(n.textContent!==w.text)n.textContent=w.text;n.style.left=w.x+'%';n.style.top=w.y+'%';}
  });
}
let last=0,previouslyActive=false;
function loop(now){
  if(game.mode==='error')return;
  const dt=Math.min(.041,Math.max(0,(now-last)/1000));
  last=now;
  const active=game.mode==='playing'&&!portrait.matches&&!document.hidden;
  if(active)simulation(dt);
  else if(previouslyActive)audio?.set(0,false);
  previouslyActive=active;
  if(active||!gpu.color||canvas.clientWidth!==loop.w||canvas.clientHeight!==loop.h){
    try{render();}catch(error){fail(error);return;}
    loop.w=canvas.clientWidth;loop.h=canvas.clientHeight;
  }
  requestAnimationFrame(loop);
}
function fail(error){
  console.error(error);game.mode='error';audio?.set(0,false);
  if(document.pointerLockElement===canvas)document.exitPointerLock();
  $('screen').hidden=true;$('panel').hidden=false;
  $('title').textContent='The manor could not open';
  $('copy').textContent=error.message;
  $('guides').textContent='Use a WebGPU-capable browser with hardware acceleration enabled.';
  $('start').hidden=true;
}
let frameApi=null;
let pendingStart=false;
function enter(){
  if(!gpu||game.mode==='error'){pendingStart=true;return;}
  startAudio();reset();
  if(!matchMedia('(pointer:coarse)').matches)pointerLock();
}
if(framed){
  frameApi=XG.frame({
    title:'Santa’s Coming',
    pitch:'Collect Golden Bells and finish an objective in a six-room manor that rearranges itself, then find the real front door. Santa is home.',
    difficulties:[{id:'manor',label:AT_TABLE?'The Manor · 4 min':'The Manor · one run'}],
    difficulty:'manor',
    offset:false,
    howTo:{
      steps:[
        `Six rooms, one Golden Bell in each. A bell is worth ${BELL} points times your multiplier, and rings back 25 seconds after you take it.`,
        'Each run deals you 3 objectives, listed at the top: steal the cookie in the Kitchen, edit the Naughty List in the Study, raid Santa’s sack, and so on. Each pays on its own.',
        `The real front door in the foyer opens after three bells and one objective. Escaping through it adds ${ESCAPE_BONUS} points.`,
        'Doorways lead somewhere different after each bell. The manor rearranges once you step away from the doors.',
        'Looking at Santa or standing near him raises the multiplier (up to 5×) but drains your Composure. Walking is silent; sprinting is fast, and Santa hears it. So does a glass ornament underfoot: look for the blue ball with gold spikes.',
        'Read the signs. The hallway has a fake exit and a side door you should not sprint through: it drops you in a much longer hallway, though Santa will not follow. Each trap costs 100 naughty; getting caught costs 250.'
      ],
      phone:'Play in landscape. Left thumb: move, and push past halfway to sprint. Right side: drag to look, flick sideways to turn around.',
      desktop:'W A S D to move, mouse to look, Shift to sprint, Q to turn around. Esc opens the Menu.',
      example(c,w,h){
        const s=Math.min(w/220,h/120);
        c.save();c.translate((w-220*s)/2,(h-120*s)/2);c.scale(s,s);
        c.fillStyle='#1a0f17';c.fillRect(0,0,220,120);
        c.fillStyle='#3b1d26';c.fillRect(70,20,80,92);
        c.fillStyle='#e9b96d';c.beginPath();c.moveTo(110,46);c.quadraticCurveTo(96,48,94,74);c.lineTo(126,74);c.quadraticCurveTo(124,48,110,46);c.fill();
        c.beginPath();c.arc(110,78,4,0,Math.PI*2);c.fill();
        c.fillStyle='#f8e8cd';c.font='bold 10px system-ui';c.textAlign='center';c.fillText('GOLDEN BELL',110,100);
        c.fillText('0/3',30,20);c.fillText('1.0×',190,20);
        c.restore();
      }
    },
    tableNote:t=>t.mode==='effort'?`The Heist: one team, one manor, one Santa. Ring ${HEIST_QUOTA} bells per player between you; then the front door opens (not before one minute) and everyone has to get out for the 300 escape bonus. A caught elf waits in Santa’s sack in the Sack Room: stand at the sack for 3 seconds to free them, but it jingles. 4 minutes.`
      :t.mode==='sabotage'?'Last Elf Standing with tricks: every 2 bells you ring earns a trick (Snitch Bell, Creaky Board, Bell Bump). Ring the most bells; the door opens at one minute for anyone with 3 bells. Caught elves come back as Snitches. 4 minutes.'
      :'Last Elf Standing: everyone is in the same manor with one Santa. Ring the most bells; the front door opens at one minute for anyone with 3 bells. Caught elves come back as Snitches and can ring a Snitch Bell near a living elf (50 points if Santa catches them). The manor rearranges for everyone every 45 seconds. 4 minutes.',
    onPrime:()=>startAudio(),
    onStart:()=>enter(),
    onPause:()=>{
      if(AT_TABLE&&!arena.pausedAt)arena.pausedAt=Date.now();
      if(game.mode==='playing'){game.mode='paused';clearControls();audio?.set(0,false);}
      if(document.pointerLockElement===canvas)document.exitPointerLock();
    },
    onResume:()=>{
      if(AT_TABLE&&arena.pausedAt){arena.pausedMs+=Date.now()-arena.pausedAt;arena.pausedAt=0;}
      if(game.mode==='paused'){game.mode='playing';last=performance.now();}
    },
    onRestart:()=>{ game.mode='title';$('screen').hidden=true; }
  });
  if(AT_TABLE){XG.on('act',arenaAct);XG.on('pos',arenaPos);XG.on('trick',arenaTrick);}
}
const SKIP_TEXT='Santa’s Coming runs on WebGPU, and this phone’s browser has never heard of it. Santa has, though. He is disappointed.';
try{
  let adapter=null;
  try{adapter=navigator.gpu?await navigator.gpu.requestAdapter():null;}catch{adapter=null;}
  if(!adapter){
    game.mode='error';
    if(frameApi?.unsupported)frameApi.unsupported({need:'WebGPU',reason:navigator.gpu?'no WebGPU adapter':'no WebGPU',text:SKIP_TEXT});
    else fail(new Error('WebGPU is unavailable on this browser.'));
  }else{
    gpu=await initGPU(adapter);
    gpu.device.lost.then(info=>fail(new Error(info.message||'The WebGPU device was disconnected. Reload to try again.')));
    gpu.device.addEventListener('uncapturederror',e=>fail(e.error));
    Object.assign(game,{mode:'title',bells:0,composure:1,sprint:false});
    $('start').disabled=false;$('start').textContent='Enter the manor';
    requestAnimationFrame(loop);
    if(pendingStart||!framed){pendingStart=false;if(!framed){$('panel').hidden=false;$('start').onclick=enter;}else enter();}
  }
}catch(error){fail(error);}
window.__sc={player,game,rooms,santa,controls,simulation,reset,arena,arenaRunner,arenaTrick}; // QA hooks
