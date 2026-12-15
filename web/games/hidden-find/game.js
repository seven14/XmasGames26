// Lost in the Tinsel (Hidden Find). Gameplay from the uploaded demo; see index.html.

import { profileFor } from '../../src/core/decay.js';
import { XAudio } from '../../src/core/audio.js';
import { traits, colorMarks, randomOrnament, FREE_DRAW, drawOrnament, loadOrnament, saveOrnament, silhouettes } from '../../src/art/ornament.js';

const XG = window.XG26;
const framed = typeof XG?.frame === 'function';
const info = XG?.context || { decay: 0, settings: {} };
const look = profileFor(info.decay || 0, info.nativePolish);
const xa = new XAudio({ decay: look.decay, muted: !!info.settings?.muted, musicVolume: 0 });
XG?.on('mute', m => xa.setMuted(m));
// Table play (XG26.context.table, see src/core/table.js). Modes:
// effort = Search Party, sweep = Clean Sweep, rivalry = Finders Keepers,
// sabotage = Finders Keepers with tricks.
const table = info.table || null;
const tmode = table?.mode;
const teamMode = tmode === 'effort' || tmode === 'sweep';
const keepers = tmode === 'rivalry' || tmode === 'sabotage';
const mySeat = table?.seat;
const SYM = ['●', '▲', '■', '◆'];
const seatName = s => s === mySeat ? 'You' : SYM[s] + ' ' + (table?.players?.find(p => p.seat === s)?.name || 'Someone');
let pings = [], tinselUntil = 0, lastPing = 0, trays = {}, sweepPause = 0;
// Naughty: 40 per hint used, 50 per item still missing at the buzzer.
const NAUGHTY = { perHint: 40, perMissed: 50, cap: 500 };
const MODE_IDS = ['cozy', 'festive', 'chaos'];
let modeIndex = 0, paused = false;
const isOpen = id => !$(id).hidden;
const show = id => { $(id).hidden = false; };
const hide = id => { $(id).hidden = true; };
const $ = id => document.getElementById(id);
const canvas = $('scene'), ctx = canvas.getContext('2d', {alpha:false});
let reducedMotion = !!(window.XG26?.context?.settings?.reduceMotion) || matchMedia('(prefers-reduced-motion: reduce)').matches;
window.XG26?.on('motion', r => { reducedMotion = r; });
const TAU = Math.PI * 2;
const EARLY_BONUS = 25, LATE_PENALTY = 10;
// Points are ★ list points: a perfect early finish is about 400, 700 or 1000 by mode.
const MISSED_ITEM_PENALTY = 10;
const ART_SCALE = .41, ART_CENTER_Y = .53;
const strokes = [];
let drawingPointer = null;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
// Scenes are built from rnd: Math.random solo, the table's seed at a table,
// so every phone builds the same table.
let rnd = Math.random;
const random = (lo, hi) => lo + rnd() * (hi - lo);
const pick = list => list[Math.floor(rnd() * list.length)];
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const modes = [
  {name:'Cozy',size:1500,cols:13,scale:28,ornaments:.23,clutter:1,bonus:3,copies:1,hint:7,time:120,points:115,desc:'A smaller table with big ornaments, 3 bonus finds and a quick hint recharge.'},
  {name:'Festive',size:2050,cols:19,scale:23,ornaments:.34,clutter:2,bonus:4,copies:1,hint:13,time:300,points:165,desc:'A larger table with more overlapping clutter and 4 bonus finds.'},
  {name:'North Pole Chaos',size:2500,cols:23,scale:22,ornaments:.38,clutter:3,bonus:5,copies:2,hint:12,time:600,points:160,desc:'Two copies of your tiny ornament, near-match decoys and 5 bonus finds.'}
];
const bonuses = [
  {kind:'jingle',label:'Bell · diamond seal'},
  {kind:'elf',label:'Hidden elf'},
  {kind:'cane',label:'Candy cane · wide stripes'},
  {kind:'ginger',label:'Iced gingerbread'},
  {kind:'stocking',label:'Stocking · double cuff'}
];

function polygon(points) {
  const p = new Path2D();
  points.forEach(([x,y],i) => i ? p.lineTo(x,y) : p.moveTo(x,y));
  p.closePath();
  return p;
}
function radial(count, outer, inner) {
  return polygon(Array.from({length:count*2},(_,i) => {
    const a = -Math.PI/2 + i*Math.PI/count;
    const r = i%2 ? inner : outer;
    return [Math.cos(a)*r,Math.sin(a)*r];
  }));
}
function line(g,points,color,width){
  g.beginPath(); points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
  g.strokeStyle=color; g.lineWidth=width; g.lineCap='round'; g.lineJoin='round'; g.stroke();
}
function dot(g,x,y,r,color){
  g.beginPath(); g.arc(x,y,r,0,TAU); g.fillStyle=color; g.fill();
}
function rect(g,x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h);}
function shape(g,p,color){g.fillStyle=color;g.fill(p);}
const propColors=['#b64549','#2b8d77','#b78347','#5769a0','#8d5279','#cf6c49'];
const elfHat = new Path2D('M-.58 -.25 Q-.36 -.82 .48 -1 Q.1 -.65 .52 -.25 Z');
const gingerBody = new Path2D(
  'M-.24 -.276 C-.43 -.43 -.35 -.77 -.131 -.842 C.13 -.934 .365 -.742 .338 -.499 '+
  'Q.338 -.359 .24 -.276 L.56 -.379 Q.72 -.43 .77 -.261 Q.816 -.11 .647 -.052 '+
  'L.32 .075 Q.344 .234 .294 .36 L.486 .672 Q.584 .834 .441 .897 '+
  'Q.296 .976 .21 .829 L0 .551 L-.21 .829 Q-.296 .976 -.441 .897 '+
  'Q-.584 .834 -.486 .672 L-.294 .36 Q-.344 .234 -.32 .075 L-.647 -.052 '+
  'Q-.816 -.11 -.77 -.261 Q-.72 -.43 -.56 -.379 Z'
);
const gingerSmile = new Path2D('M-.103 -.423 Q0 -.315 .103 -.423');
const gingerBow = new Path2D('M0 -.054 Q-.269 -.254 -.219 -.025 Q-.242 .132 0 -.019 Q.243 .126 .219 -.025 Q.263 -.254 0 -.054 Z');
const gingerCrumbs = [
  [-.22,-.63,.019],[.05,-.76,.014],[.23,-.64,.021],[-.42,-.217,.021],
  [.66,-.23,.024],[-.183,.17,.023],[.153,.268,.018],[.197,.441,.021],
  [-.31,.5,.017],[-.355,.743,.025],[.345,.751,.021]
];
function drawProp(g,kind,variant=0,marked=false){
  const color = propColors[variant%propColors.length];
  switch(kind){
    case 'gift':
      rect(g,-.68,-.46,1.43,1.15,'#101f1c94');rect(g,-.73,-.53,1.43,1.15,color);
      rect(g,-.8,-.65,1.57,.25,'#ffffff30');
      rect(g,-.12,-.63,.21,1.24,'#f2c474');rect(g,-.73,-.1,1.43,.16,'#f2c474');
      line(g,[[-.03,-.51],[-.42,-.76],[-.35,-.93],[-.03,-.71],[.31,-.92],[.47,-.78],[-.03,-.51]],'#ffdb91',.105);
      break;
    case 'cane': {
      const p=new Path2D('M-.34 .8 L-.34 -.32 C-.34 -.96 .53 -.99 .53 -.37');
      const rails=marked?'#fff0d8':'#f2dacc';
      g.lineCap='round';g.strokeStyle='#26342bc0';g.lineWidth=.42;g.stroke(p);
      g.strokeStyle=rails;g.lineWidth=.31;g.stroke(p);
      g.strokeStyle=marked?'#803344':(variant%2?'#467660':'#9b5055');
      g.lineCap='butt';g.lineWidth=.28;g.setLineDash(marked?[.28,.23]:[.095,.105]);g.lineDashOffset=.03;g.stroke(p);g.setLineDash([]);
      break;
    }
    case 'stocking':
      shape(g,new Path2D('M-.42 -.69 H.34 L.28 .18 Q1.04 .16 .92 .57 Q.84 .92 .18 .82 L-.39 .62 Q-.57 .34 -.42 -.69 Z'),marked?'#4795cb':color);
      rect(g,-.51,-.76,.94,.29,'#fff0d4');
      line(g,[[-.05,-.27],[-.1,.32],[.29,.53]],'#ffffff73',.06);
      if(marked) rect(g,-.42,-.37,.78,.13,'#fff0d4');
      dot(g,.57,.51,.135,'#f6c98b');break;
    case 'ginger': {
      const cookie=g.createLinearGradient(-.62,-.8,.6,.86);
      cookie.addColorStop(0,'#e2a76e');
      cookie.addColorStop(.46,'#c0824a');
      cookie.addColorStop(1,'#925330');
      g.save();g.translate(.045,.065);shape(g,gingerBody,'#101d1a88');g.restore();
      shape(g,gingerBody,cookie);
      g.strokeStyle='#673822';g.lineWidth=.065;g.stroke(gingerBody);
      for(const [x,y,r] of gingerCrumbs)dot(g,x,y,r,'#703f2b55');
      for(const side of [-1,1]){
        dot(g,side*.128,-.556,.053,'#372328');
        dot(g,side*.128-.014,-.572,.017,'#fff4de');
        dot(g,side*.216,-.435,.045,'#df8576');
      }
      g.lineCap='round';g.lineWidth=.044;g.strokeStyle='#fff3d9';g.stroke(gingerSmile);
      for(const [i,y] of [.20,.39].entries()){
        dot(g,0,y+.017,.065,'#663a30');
        dot(g,0,y,.059,i===0?'#ef9e7d':'#fbd582');
        dot(g,-.015,y-.02,.017,'#fff3d9');
      }
      if(marked){
        // The bow and four piped cuffs distinguish the target even without color.
        shape(g,gingerBow,'#782f45');
        g.lineWidth=.038;g.strokeStyle='#fff3d9';g.stroke(gingerBow);
        dot(g,0,-.048,.051,'#fff3d9');
        for(const side of [-1,1]){
          line(g,[[side*.53,-.245],[side*.59,-.16],[side*.52,-.11],[side*.56,-.041]],'#fff3d9',.043);
          line(g,[[side*.24,.64],[side*.28,.58],[side*.32,.65],[side*.38,.60],[side*.42,.66]],'#fff3d9',.043);
        }
        line(g,[[-.15,-.713],[-.08,-.757],[0,-.728],[.08,-.757],[.15,-.713]],'#fff3d9',.034);
      }
      break;
    }
    case 'elf':
      shape(g,elfHat,marked?'#6cb077':color);
      dot(g,.48,-.94,.12,'#ffd686');
      shape(g,polygon([[-.39,-.02],[-.75,-.26],[-.61,.17],[-.34,.29],[.41,.25],[.65,.09],[.72,-.29],[.36,-.04]]),'#e7a282');
      dot(g,0,.1,.48,'#f6bf98');rect(g,-.57,-.31,1.12,.15,'#e2c66b');
      dot(g,-.17,.04,.056,'#262b2b');dot(g,.18,.04,.056,'#262b2b');
      line(g,[[-.12,.26],[0,.3],[.13,.24]],'#a3534f',.05);
      shape(g,polygon([[-.26,.57],[0,.73],[.27,.57],[.36,.86],[-.37,.86]]),'#c9504a');break;
    case 'jingle': {
      const gold=g.createLinearGradient(-.7,-.7,.7,.65);
      gold.addColorStop(0,'#fff1aa');gold.addColorStop(.53,marked?'#eeb34b':'#be8375');gold.addColorStop(1,'#936040');
      dot(g,0,0,.73,gold);
      line(g,[[-.6,.24],[.6,.24]],'#604622',.082);
      dot(g,-.32,.24,.1,'#604622');dot(g,.32,.24,.1,'#604622');
      if(marked){
        shape(g,polygon([[0,-.56],[.18,-.35],[0,-.14],[-.18,-.35]]),'#2c2431');
        shape(g,polygon([[0,-.49],[.105,-.35],[0,-.21],[-.105,-.35]]),'#fff6e2');
      }
      line(g,[[-.19,-.69],[-.18,-.89],[.17,-.89],[.19,-.69]],'#e6bb68',.09);
      break;
    }
    case 'cone':
      for(let i=0;i<5;i++) for(let j=-1;j<=1;j++){
        const y=.54-i*.28,x=j*(.3-i*.032);
        dot(g,x,y,.17-i*.009,'#5e392a');dot(g,x-.025,y-.043,.102-i*.006,'#a37149');
      }
      break;
    case 'holly':
      for(let i=0;i<3;i++){
        g.save();g.rotate(i*2.1);
        shape(g,polygon([[0,0],[-.54,-.25],[-.41,-.35],[-.63,-.64],[-.27,-.59],[-.3,-.78],[.02,-.62],[.24,-.89],[.25,-.45],[.42,-.5],[.25,-.13]]),'#437e5f');
        line(g,[[0,0],[-.04,-.43],[.09,-.65]],'#87a573',.033);g.restore();
      }
      dot(g,0,0,.14,'#d94c4f');dot(g,.14,.08,.14,'#ec6662');dot(g,.02,.21,.13,'#ad3945');break;
  }
}

// Background artwork is baked once per hunt. At close zoom the visible
// foreground is redrawn as paths, using the same transforms as hit testing.
const backdrop = document.createElement('canvas'), overview = document.createElement('canvas');
const pine = ['#154737','#1e5942','#276249','#3a7557','#477f5d'];
let run, w, h, dpr, zoom, minZoom, cameraX, cameraY, dirty=true, frame=0;
let hintMarker, cameraMove, particles=[], toastUntil=0;
const pointers=new Map();
let gesture;
function branch(g,x,y,length,angle,tone){
  g.save();g.translate(x,y);g.rotate(angle);
  line(g,[[0,0],[length,0]],'#806348',Math.max(1,length*.033));
  for(let k=1;k<=10;k++){
    const t=k/11, spread=(.29*(1-t)+.075)*length;
    for(const side of [-1,1]){
      const start=t*length, end=start+spread*.75, color=pine[(tone+k%3)%pine.length];
      line(g,[[start-4,0],[end,spread*side]],color,length*.047);
      for(let j=0;j<4;j++){
        const along=j*.21;
        line(g,[[start+(end-start)*along,spread*side*along],[end+length*.06,spread*side*(along+.33)]],color,length*.021);
      }
    }
  }
  g.restore();
}
function paintBackground(size,mode){
  backdrop.width=overview.width=size;backdrop.height=overview.height=size;
  const g=backdrop.getContext('2d',{alpha:false});
  const felt=g.createLinearGradient(0,0,size,size);
  felt.addColorStop(0,'#284e43');felt.addColorStop(.54,'#17352f');felt.addColorStop(1,'#203f37');
  rect(g,0,0,size,size,felt);
  // Woven felt and scattered evergreen sprigs keep landmarks visible at overview.
  for(let i=0;i<size;i+=15){
    line(g,[[i,0],[i,size]],'#d0c19310',2);
    line(g,[[0,i],[size,i]],'#0b21242b',3);
  }
  for(let i=0;i<mode.cols*mode.cols*(mode.clutter*.37+.6);i++){
    branch(g,random(-75,size),random(-40,size),random(70,205),random(0,TAU),Math.floor(random(0,5)));
  }
  for(let row=0;row<Math.ceil(size/235);row++){
    const phase=random(0,TAU), base=row*235+random(36,125), amplitude=random(22,88);
    const cable=x=>base+Math.sin(x/193+phase)*amplitude+Math.sin(x/81)*10;
    const points=Array.from({length:Math.ceil(size/10)+1},(_,i)=>[i*10,cable(i*10)]);
    line(g,points,'#102820',6);line(g,points,'#8b855291',1.5);
    for(let x=24;x<size;x+=random(31,57)){
      const y=cable(x), tint=pick(['#ffcf70','#e67b78','#a4d7ba','#b7d7f8']);
      line(g,[[x,y],[x+4,y+6]],'#1a2c25',4);
      dot(g,x+5,y+9,10,tint+'20');dot(g,x+5,y+9,4.3,tint);dot(g,x+4,y+8,1.6,'#fff7e2');
    }
  }
  for(let i=0;i<mode.cols*17;i++){
    const x=random(0,size),y=random(0,size), color=pick(['#b49b63','#d28f75','#92b8ac']);
    line(g,[[x-3,y+3],[x+4,y-2]],color+'99',random(1.5,3.8));
  }
  g.strokeStyle='#dec18870';g.lineWidth=5;g.strokeRect(7,7,size-14,size-14);
}
function isExact(a,b){return Object.keys(traits).every(key=>a[key]===b[key]);}
function makeDecoy(design,nearMatch){
  const main=['shape','color','pattern'];
  if(nearMatch){
    // A custom pattern belongs to the target alone. Its near matches share shape and color.
    const key=design.pattern===FREE_DRAW?'pattern':pick(main);
    return Object.fromEntries(Object.keys(traits).map(trait=>[trait,
      trait===key?pick(traits[key].filter(value=>value!==design[key])):design[trait]
    ]));
  }
  let next;
  do{
    next=Object.fromEntries(Object.keys(traits).map(key=>[key,pick(traits[key])]));
  }while(isExact(next,design));
  return next;
}
function shuffle(items){
  for(let i=items.length-1;i>0;i--){
    const j=Math.floor(random(0,i+1));
    [items[i],items[j]]=[items[j],items[i]];
  }
  return items;
}
// owners (table play): [{ seat, design }], one ornament each on the list.
function createScene(mode,design,owners=null){
  const {size,cols}=mode, cell=size/cols;
  const grid=Array.from({length:cols*cols},(_,i)=>({
    column:i%cols,row:Math.floor(i/cols)
  }));
  // Reserve separate cells for finds so their centers remain reachable.
  const cells=shuffle(grid.map((_,i)=>i));
  const targets=[
    ...(owners?owners.map(o=>({kind:'ornament',design:o.design,owner:o.seat,
      label:o.seat===mySeat?'Your ornament':SYM[o.seat]+' '+seatName(o.seat).slice(2)+'’s ornament'})):
    Array.from({length:mode.copies},(_,i)=>({
      kind:'ornament',design,label:mode.copies===1?'Your ornament':'Your ornament '+(i+1)
    }))),
    ...shuffle(bonuses.slice()).slice(0,mode.bonus).map(item=>({...item}))
  ];
  targets.forEach((item,i)=>{item.target=true;item.i=i;grid[cells[i]].target=item;});
  const common=['gift','gift','cone','holly','cane','stocking','ginger','jingle'];
  const position=(tile,item,spread,scale)=>Object.assign(item,{
    x:(tile.column+.5)*cell+random(-spread,spread),
    y:(tile.row+.5)*cell+random(-spread,spread),
    scale:scale*random(.88,1.12),rotation:random(-.66,.66),variant:Math.floor(random(0,6))
  });
  for(const tile of grid){
    if(rnd()<.91) tile.clutter=position(tile,{kind:pick(common)},cell*.24,cell*random(.24,.37));
    const center=tile.target || (rnd()<mode.ornaments
      ? {kind:'ornament',decoy:true,design:makeDecoy(owners?pick(owners).design:design,mode.clutter===3&&rnd()<.45)}
      : {kind:pick(common)});
    const scale=center.kind==='ornament'?mode.scale:mode.scale*random(.98,1.24);
    tile.center=position(tile,center,cell*.13,scale);
    if(rnd()<[0,.15,.47,.82][mode.clutter]){
      const direction=pick([-1,1]);
      tile.sprig={x:center.x-direction*center.scale*1.2,y:center.y+center.scale*random(.93,1.13),
        length:center.scale*2.15,angle:(direction===1?0:Math.PI)+random(-.13,.13),tone:Math.floor(random(0,3))};
    }
  }
  paintBackground(size,mode);
  const g=overview.getContext('2d',{alpha:false});
  g.drawImage(backdrop,0,0);
  paintTiles(g,grid,cell);
  return {mode,design,size,cell,grid,targets,score:0,hints:0,remaining:0,deadline:0,hintReady:0,status:'playing',time:mode.time};
}
function paintObject(g,item){
  g.save();g.translate(item.x,item.y);g.rotate(item.rotation);g.scale(item.scale,item.scale);
  if(item.kind==='ornament') drawOrnament(g,item.design);
  else drawProp(g,item.kind,item.variant,item.target);
  g.restore();
}
function paintTiles(g,tiles,cell){
  // Paint large scattered props underneath every cell's main object, even at tile edges.
  for(const tile of tiles)if(tile.clutter)paintObject(g,tile.clutter);
  for(const tile of tiles)paintObject(g,tile.center);
  for(const tile of tiles){
    const b=tile.sprig;
    if(!b)continue;
    // Sprigs can graze the lower edge, but can't cross into another cell or hide the face.
    // Use the same rule for decoys so an exposed pattern isn't a giveaway.
    const top=Math.max(tile.row*cell,tile.center.y+tile.center.scale*.58);
    g.save();
    g.beginPath();
    g.rect(tile.column*cell,top,cell,Math.max(0,(tile.row+1)*cell-top));
    g.clip();
    branch(g,b.x,b.y,b.length,b.angle,b.tone);
    g.restore();
  }
}
function paintIcon(icon,item){
  const g=icon.getContext('2d');
  g.clearRect(0,0,icon.width,icon.height);
  paintObject(g,{...item,x:icon.width/2,y:icon.height*ART_CENTER_Y,scale:icon.width*ART_SCALE,rotation:0,variant:0});
}

function clampCamera(){
  if(!run)return;
  cameraX=w>=run.size*zoom?(w-run.size*zoom)/2:clamp(cameraX,w-run.size*zoom,0);
  cameraY=h>=run.size*zoom?(h-run.size*zoom)/2:clamp(cameraY,h-run.size*zoom,0);
}
function resize(){
  const oldW=w,oldH=h;
  w=canvas.clientWidth; h=canvas.clientHeight;
  dpr=Math.min(2,window.devicePixelRatio||1);
  canvas.width=Math.max(1,Math.round(w*dpr));canvas.height=Math.max(1,Math.round(h*dpr));
  if(run){
    minZoom=Math.min(w,h)/run.size;
    if(oldW&&oldH){
      const x=(oldW/2-cameraX)/zoom, y=(oldH/2-cameraY)/zoom;
      zoom=clamp(zoom,minZoom,3.7);cameraX=w/2-x*zoom;cameraY=h/2-y*zoom;
    }
    cameraMove=null;clampCamera();
  }
  invalidate();
}
function invalidate(){
  dirty=true;
  if(!frame)frame=requestAnimationFrame(render);
}
function zoomAt(next,x,y,worldX=(x-cameraX)/zoom,worldY=(y-cameraY)/zoom){
  zoom=clamp(next,minZoom,3.7);
  cameraX=x-worldX*zoom;cameraY=y-worldY*zoom;
  clampCamera();invalidate();
}
function render(now){
  frame=0;
  if(!run){
    ctx.fillStyle='#102c29';ctx.fillRect(0,0,canvas.width,canvas.height);return;
  }
  const playing=run.status==='playing'&&!paused&&!isOpen('setup');
  if(cameraMove){
    const t=clamp((now-cameraMove.start)/460,0,1), eased=1-(1-t)**3;
    zoom=cameraMove.fromZoom+(cameraMove.toZoom-cameraMove.fromZoom)*eased;
    cameraX=cameraMove.fromX+(cameraMove.toX-cameraMove.fromX)*eased;
    cameraY=cameraMove.fromY+(cameraMove.toY-cameraMove.fromY)*eased;
    clampCamera();dirty=true;
    if(t===1) cameraMove=null;
  }
  const timeLeft=run.deadline?Math.max(0,Math.ceil((run.deadline-now)/1000)):0;
  if(playing&&run.deadline&&now>=run.deadline){
    finish(false);
    return;
  }
  const hintVisible=Boolean(hintMarker&&now<hintMarker.until);
  if(hintMarker&&!hintVisible){hintMarker=null;dirty=true;}
  const animated=giggling(now)||particles.length>0||hintVisible||(!reducedMotion&&run.targets.some(item=>item.found))||tableAnimating(now);
  if(dirty||animated){
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.fillStyle='#102c29';ctx.fillRect(0,0,w,h);
    ctx.save();ctx.translate(cameraX,cameraY);ctx.scale(zoom,zoom);
    if(run.sweep){ctx.drawImage(zoom<=1.2?overview:backdrop,0,0);paintSweep(ctx);}
    else if(zoom<=1.2) ctx.drawImage(overview,0,0);
    else{
      ctx.drawImage(backdrop,0,0);
      const c=run.cell, n=run.mode.cols;
      const startX=clamp(Math.floor(-cameraX/zoom/c)-1,0,n-1), endX=clamp(Math.floor((w-cameraX)/zoom/c)+1,0,n-1);
      const startY=clamp(Math.floor(-cameraY/zoom/c)-1,0,n-1), endY=clamp(Math.floor((h-cameraY)/zoom/c)+1,0,n-1);
      const visible=[];
      for(let y=startY;y<=endY;y++)for(let x=startX;x<=endX;x++)visible.push(run.grid[y*n+x]);
      paintTiles(ctx,visible,c);
    }
    for(const item of run.targets){
      const missed=run.status==='expired'&&!item.found;
      if(!item.found&&!missed)continue;
      if(missed){
        // Keep the reveal legible even when the whole table is fitted to a phone.
        const radius=Math.max(item.scale*1.25,9/zoom);
        ctx.beginPath();ctx.arc(item.x,item.y,radius,0,TAU);
        ctx.strokeStyle='#211b26';ctx.lineWidth=6/zoom;ctx.stroke();
        ctx.strokeStyle='#fff3ba';ctx.lineWidth=3/zoom;
        ctx.shadowColor='#ffd56c';ctx.shadowBlur=18;ctx.stroke();ctx.shadowBlur=0;
        ctx.beginPath();ctx.arc(item.x,item.y,radius+5/zoom,0,TAU);
        ctx.setLineDash([3/zoom,4/zoom]);ctx.lineWidth=2/zoom;ctx.stroke();ctx.setLineDash([]);
        continue;
      }
      const pulse=reducedMotion?0:.5+.5*Math.sin(now/215);
      ctx.beginPath();ctx.arc(item.x,item.y,item.scale*(1.06+pulse*.13),0,TAU);
      ctx.strokeStyle='#fff0a1';ctx.lineWidth=2.3/zoom;
      ctx.shadowColor='#ffd56c';ctx.shadowBlur=8+pulse*8;ctx.stroke();ctx.shadowBlur=0;
    }
    paintGiggle(now);
    particles=particles.filter(particle=>now-particle.start<740);
    for(const particle of particles){
      const t=(now-particle.start)/740;
      ctx.globalAlpha=1-t;
      const x=particle.x+particle.vx*t,y=particle.y+particle.vy*t+26*t*t,r=particle.radius*(1-t*.55);
      line(ctx,[[x-r,y],[x+r,y]],particle.color,1.2/zoom);
      line(ctx,[[x,y-r],[x,y+r]],particle.color,1.2/zoom);
    }
    ctx.globalAlpha=1;
    paintPings(now);
    ctx.restore();
    if(hintVisible)paintHint(now);
    paintPingArrows(now);
    paintTinsel(now);
    dirty=false;
  }
  if(playing){
    updateClock(timeLeft);
    const cooldown=Math.max(0,Math.ceil((run.hintReady-now)/1000));
    const label=cooldown?'Hint '+cooldown+'s':'Hint';
    if($('hint').textContent!==label)$('hint').textContent=label;
    $('hint').disabled=Boolean(cooldown);
  }
  if(toastUntil&&now>=toastUntil){$('toast').hidden=true;toastUntil=0;}
  if(!frame&&(playing||animated||cameraMove||toastUntil))frame=requestAnimationFrame(render);
}
// Every full minute of play, one unfound item giggles and shakes for a moment.
const GIGGLE_MS=1500;
function giggling(now){
  if(!run||run.status!=='playing'||paused||table||run.sweep||!run.deadline||reducedMotion)return false;
  const minute=Math.floor((run.time*1000-(run.deadline-now))/60000);
  if(minute>(run.giggleMinute||0)){
    run.giggleMinute=minute;
    const left=run.targets.filter(item=>!item.found);
    if(left.length)run.giggle={item:left[Math.floor(Math.random()*left.length)],start:now};
  }
  return Boolean(run.giggle&&now-run.giggle.start<GIGGLE_MS&&!run.giggle.item.found);
}
function paintGiggle(now){
  if(!giggling(now))return;
  const {item,start}=run.giggle, t=now-start;
  const shake=Math.sin(t/22)*item.scale*.09*(1-t/GIGGLE_MS);
  ctx.save();
  paintObject(ctx,{...item,x:item.x+shake,y:item.y+Math.abs(Math.sin(t/60))*-item.scale*.06,rotation:item.rotation+Math.sin(t/30)*.22*(1-t/GIGGLE_MS)});
  ctx.font='bold '+Math.max(item.scale*.5,12/zoom)+'px sans-serif';ctx.textAlign='center';
  ctx.lineWidth=4/zoom;ctx.strokeStyle='#211b26';ctx.fillStyle='#fff3ba';
  const label=['hee hee!','tee hee!','hehe!'][Math.floor(start/1000)%3],ty=item.y-item.scale*1.3;
  ctx.strokeText(label,item.x,ty);ctx.fillText(label,item.x,ty);
  ctx.restore();
}
function paintHint(now){
  const {item}=hintMarker;
  const tx=cameraX+item.x*zoom,ty=cameraY+item.y*zoom;
  const x=clamp(tx,26,w-26),y=clamp(ty,Math.min(95,h/3),h-30);
  const offscreen=Math.abs(x-tx)+Math.abs(y-ty)>1;
  const pulse=reducedMotion?0:Math.sin(now/95)*4;
  const offset=Math.max(item.scale*zoom*1.3+12,30);
  ctx.save();ctx.translate(x,offscreen?y:clamp(y-offset+pulse,83,h-30));
  if(offscreen)ctx.rotate(Math.atan2(ty-y,tx-x)-Math.PI/2);
  shape(ctx,polygon([[-7,-14],[7,-14],[7,1],[15,1],[0,16],[-15,1],[-7,1]]),'#ffde83');
  ctx.restore();
}

function updateClock(seconds){
  const text=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  if($('clock').textContent!==text)$('clock').textContent=text;
}
function populateChecklist(){
  $('targets').replaceChildren();
  for(const item of run.targets){
    const li=document.createElement('li'),icon=document.createElement('canvas');
    icon.width=208;icon.height=208;
    icon.setAttribute('aria-hidden','true');
    paintIcon(icon,item);
    const text=document.createElement('span'),check=document.createElement('span');
    text.textContent=item.kind==='ornament'
      ? item.label+' '+colorMarks[item.design.color].glyph : item.label;
    if(item.kind==='ornament')text.setAttribute('aria-label',item.label+' · '+colorMarks[item.design.color].name+' tag');
    li.dataset.slot='find-item';li.dataset.targetId=String($('targets').children.length);icon.dataset.slot='item-preview';check.dataset.slot='item-status';
    li.append(icon,text,check);$('targets').append(li);
    item.check=check;
  }
  updateChecklist();
}
function updateChecklist(){
  if(run.sweep){
    $('progress').textContent='Sets cleared · '+run.cleared+' / '+run.sets;
    $('points').textContent=run.score+' pts';
    paintTray();return;
  }
  const count=run.targets.filter(item=>item.found).length;
  $('progress').textContent='Find list · '+count+' / '+run.targets.length;
  $('points').textContent=run.score+' pts';
  for(const item of run.targets){
    const missed=run.status==='expired'&&!item.found;
    item.check.textContent=item.found?(item.by!=null?'✓ '+seatName(item.by):'✓ Found'):missed?'◎ Missed':
      keepers&&item.owner===mySeat?'○ Yours: the others hunt it':'○ To find';
    item.check.parentElement.classList.toggle('done',Boolean(item.found));
    item.check.parentElement.classList.toggle('missed',missed);
    item.check.parentElement.dataset.state=item.found?'found':missed?'missed':'unfound';
  }
}
function showToast(message){
  $('toast').textContent=message;$('toast').hidden=false;
  toastUntil=performance.now()+1800;invalidate();
}
function enableAudio(){ xa.unlock(); }
function chime(){ [659.25,880,1046.5].forEach((f,i)=>xa.tone('sine',f,i*.073,.31,.18)); }
function emitScore(){ XG?.emit('score',{nice:run.score,naughty:Math.min(NAUGHTY.cap,run.hints*NAUGHTY.perHint)}); }
function active(){return run&&run.status==='playing'&&!paused&&!isOpen('setup');}
function findAt(x,y){
  if(!active())return;
  const now=performance.now();
  if(run.deadline&&now>=run.deadline){finish(false);return;}
  const wx=(x-cameraX)/zoom,wy=(y-cameraY)/zoom;
  if(table){tableTap(wx,wy,now);return;}
  const hit=run.targets.find(item=>{
    if(item.found)return false;
    const dx=wx-item.x,dy=wy-item.y;
    // Keep picks precise at overview scale, but forgive a few pixels on touch.
    const radius=item.scale+Math.min(item.scale*.23,5/zoom);
    return dx*dx+dy*dy<=radius*radius;
  });
  if(!hit)return;
  claimFind(hit,null,now);
}
const pointsFor=item=>item.kind==='ornament'?run.mode.points:Math.round(run.mode.points*.6);
// A find lands: solo straight from the tap, at a table from the numbered move
// (by = the finder's seat), so every phone agrees who got it.
function claimFind(hit,by,now=performance.now()){
  hit.found=true;hit.by=by;hit.pending=false;
  if(hintMarker?.item===hit)hintMarker=null;
  const mine=by==null||by===mySeat;
  const earned=pointsFor(hit);
  if(mine){run.score+=earned;run.finds=(run.finds||0)+1;}
  // White Elephant Rules (and the Grinch): every 2 finds earns a trick.
  if(table&&mine&&run.finds%2===0)XG?.earn?.();
  if(mine&&!reducedMotion){
    const start=performance.now();
    for(let i=0;i<24;i++){
      const a=random(0,TAU),speed=random(19,74);
      particles.push({x:hit.x,y:hit.y,vx:Math.cos(a)*speed,vy:Math.sin(a)*speed,
        radius:random(2,5),start,color:pick(['#fff9da','#ffd178','#f6a9a0','#cbffc9'])});
    }
  }
  if(mine)chime();else xa.tone('sine',523.25,0,.18,.08);
  updateChecklist();
  emitScore();
  const line=mine?hit.label+' · +'+earned+' pts':seatName(by)+' found '+(hit.owner===mySeat?'your ornament':hit.label);
  if(run.targets.every(item=>item.found)){
    showToast(line);
    const remaining=run.deadline-now;
    updateClock(Math.ceil(remaining/1000));
    run.status='celebrating';
    run.deadline=0;
    const completed=run;
    setTimeout(()=>{if(run===completed)finish(true,remaining);},reducedMotion?0:740);
  }else showToast(line);
}
function timeAdjustment(score,won,remaining,halfTime){
  if(won&&remaining===halfTime)return 0;
  const percent=won&&remaining>halfTime?EARLY_BONUS:-LATE_PENALTY;
  return Math.round(score*Math.abs(percent)/100)*Math.sign(percent);
}
function finish(won,remaining=0){
  if(run.status==='won'||run.status==='expired')return;
  const base=run.score;
  const adjustment=run.sweep?0:timeAdjustment(base,won,remaining,run.time*500);
  const found=run.targets.filter(item=>item.found).length;
  const missed=run.targets.length-found;
  const missedPenalty=won||run.sweep?0:missed*MISSED_ITEM_PENALTY;
  const adjustedScore=base+adjustment-missedPenalty;
  run.score=Math.max(0,adjustedScore);
  run.status=won?'won':'expired';
  hintMarker=null;cameraMove=null;$('hint').disabled=true;
  if(!won){
    updateClock(0);
    $('checklist').open=false;
    zoomAt(minZoom,w/2,h/2,run.size/2,run.size/2);
  }
  updateChecklist();
  $('toast').hidden=true;toastUntil=0;
  invalidate();
  const half=run.time*500;
  const timing=won&&remaining===half?'no adjustment':(adjustment>0?'+':adjustment<0?'−':'')+Math.abs(adjustment)+(won&&remaining>half?' early bonus':' late penalty');
  const naughty=Math.min(NAUGHTY.cap,run.hints*NAUGHTY.perHint+(won||run.sweep?0:missed*(table?missedShare():NAUGHTY.perMissed)));
  const m=run.mode, best=table?tableBest():Math.round((m.copies*m.points+m.bonus*Math.round(m.points*.6))*1.25);
  const result={
    nice:Math.min(1000,run.score),
    naughty,
    title:won?'Table cleared!':'Time’s up!',
    summary:won?'Every target found. The table remains a disaster, but a solved one.':'Missed items are ringed twice on the table. They were right there.',
    review:won||!missed?undefined:'See the board',
    lines:[
      ['Base points',String(base)],
      ['Time adjustment',timing],
      ...(missedPenalty?[['Missed items',missed+' × −'+MISSED_ITEM_PENALTY]]:[]),
      ['★ Nice points',String(run.score)],
      ['Found',found+' of '+run.targets.length],
      ['Hints used',String(run.hints)]
    ],
    details:{gameId:'hidden-find',difficulty:MODE_IDS[modeIndex],outcome:won?'cleared':'timeout',failed:!won,found,total:run.targets.length,
      hints:run.hints,base,adjustment,missedPenalty,elapsedMs:Math.round(run.time*1000-remaining),bestPossible:best}
  };
  if(table)tableResult(result,won);
  else saveOrnament(run.design);
  xa.cue(won?'success':'buzzer');
  // Give the player a moment to see the reveal rings before the results card.
  setTimeout(()=>XG?.end(result),won?200:table?1600:900);
}
function start(){
  if(table){startTable();return;}
  const design=readDesign();
  if(design.pattern===FREE_DRAW){
    if(!strokes.length)return;
    // Freeze the hunt's artwork so edits made during a pause affect only the next hunt.
    design.strokes=strokes.map(points=>points.slice());
  }
  const mode=modes[modeIndex];
  saveOrnament(design);
  run=createScene(mode,design);
  particles=[];hintMarker=null;cameraMove=null;toastUntil=0;$('toast').hidden=true;
  $('checklist').hidden=false;$('checklist').open=false;
  $('modeName').textContent=mode.name;updateClock(mode.time);$('hint').disabled=false;
  emitScore();
  populateChecklist();
  minZoom=Math.min(w,h)/run.size;
  zoom=Math.min(1.05,Math.max(.57,minZoom,Math.min(w,h)/720));
  cameraX=(w-run.size*zoom)/2;cameraY=(h-run.size*zoom)/2;
  clampCamera();
  hide('setup');
  run.deadline=performance.now()+mode.time*1000;
  showToast('Open Hunt to see your targets and controls.');
}
function fitCamera(){
  minZoom=Math.min(w,h)/run.size;
  zoom=Math.min(1.05,Math.max(.57,minZoom,Math.min(w,h)/720));
  cameraX=(w-run.size*zoom)/2;cameraY=(h-run.size*zoom)/2;
  clampCamera();
}
function useHint(){
  if(!active()||performance.now()<run.hintReady)return;
  if(table){XG.act({k:'hint'});run.hintReady=performance.now()+run.mode.hint*1000;return;}
  showHint(null);
}
// by: the seat that asked (table play), or null solo. One shared hint timer
// at a table; only the asker's phone moves and pays 40 ◆.
function showHint(by){
  const now=performance.now();
  if(run.deadline&&now>=run.deadline){finish(false);return;}
  run.hintReady=now+run.mode.hint*1000;
  if(by!=null&&by!==mySeat){showToast(seatName(by)+' asked for a hint.');return;}
  const item=run.sweep?sweepHintPiece():run.targets.find(target=>!target.found&&!(keepers&&target.owner===mySeat));
  if(!item)return;
  $('checklist').open=false;
  run.hints++;run.hintReady=now+run.mode.hint*1000;
  emitScore();
  showToast('Hint used · +'+NAUGHTY.perHint+' ◆ naughty');
  const next=Math.min(3.7,Math.max(zoom,Math.min(1.08,zoom*1.18)));
  const focusY=h*.61;
  hintMarker={item,until:now+2400};
  const toX=w/2-item.x*next,toY=focusY-item.y*next;
  if(reducedMotion)zoomAt(next,w/2,focusY,item.x,item.y);
  else cameraMove={start:now,fromZoom:zoom,toZoom:next,fromX:cameraX,fromY:cameraY,toX,toY};
  invalidate();
}
// Pointer capture keeps drags continuous beyond the edge. Once a second
// pointer or 10px of travel occurs, the gesture can never trigger a find.
function localPoint(event){
  const bounds=canvas.getBoundingClientRect();
  return {x:event.clientX-bounds.left,y:event.clientY-bounds.top};
}
function pinch(){
  const [a,b]=pointers.values();
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
}
canvas.addEventListener('pointerdown',event=>{
  if(!run||paused||isOpen('setup')||(event.pointerType==='mouse'&&event.button!==0))return;
  cameraMove=null;
  const point=localPoint(event);
  pointers.set(event.pointerId,point);
  canvas.setPointerCapture(event.pointerId);
  if(pointers.size===1){
    gesture={start:point,moved:false,baseX:cameraX,baseY:cameraY};
    // Table play: press and hold drops an "over here" ping (team modes).
    if(table&&teamMode)gesture.press=setTimeout(()=>{
      if(gesture&&!gesture.moved&&pointers.size===1){gesture.moved=true;sendPing(gesture.start);}
    },550);
  }
  if(pointers.size===2){
    const p=pinch();
    gesture.moved=true;
    gesture.pinch={distance:p.distance,zoom,x:(p.x-cameraX)/zoom,y:(p.y-cameraY)/zoom};
  }
});
canvas.addEventListener('pointermove',event=>{
  if(!pointers.has(event.pointerId))return;
  const point=localPoint(event);
  pointers.set(event.pointerId,point);
  if(pointers.size===2&&gesture.pinch){
    const p=pinch(), base=gesture.pinch;
    zoomAt(base.zoom*p.distance/base.distance,p.x,p.y,base.x,base.y);
  }else if(pointers.size===1){
    const dx=point.x-gesture.start.x,dy=point.y-gesture.start.y;
    // A finger may roll a little during a tap, so touch needs more travel
    // than the mouse before a drag starts panning.
    if(Math.hypot(dx,dy)>=(event.pointerType==='mouse'?10:14)){gesture.moved=true;clearTimeout(gesture.press);}
    if(gesture.moved){cameraX=gesture.baseX+dx;cameraY=gesture.baseY+dy;clampCamera();invalidate();}
  }
});
function endPointer(event){
  if(!pointers.has(event.pointerId))return;
  const point=localPoint(event);
  const tap=event.type==='pointerup'&&pointers.size===1&&!gesture.moved&&
    Math.hypot(point.x-gesture.start.x,point.y-gesture.start.y)<(event.pointerType==='mouse'?10:14);
  pointers.delete(event.pointerId);
  clearTimeout(gesture?.press);
  if(pointers.size===1)gesture={start:pointers.values().next().value,moved:true,baseX:cameraX,baseY:cameraY};
  if(pointers.size===2){
    const p=pinch();
    gesture.pinch={distance:p.distance,zoom,x:(p.x-cameraX)/zoom,y:(p.y-cameraY)/zoom};
  }
  if(tap){enableAudio();findAt(point.x,point.y);}
}
for(const type of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(type,endPointer);
canvas.addEventListener('wheel',event=>{
  if(!run||paused||isOpen('setup'))return;
  event.preventDefault();cameraMove=null;
  const unit=event.deltaMode===1?16:event.deltaMode===2?h:1;
  const point=localPoint(event);
  zoomAt(zoom*Math.exp(clamp(-event.deltaY*unit*.002,-1,1)),point.x,point.y);
},{passive:false});
for(const [id,factor] of [['in',1.34],['out',1/1.34]]){
  $(id).addEventListener('click',()=>{cameraMove=null;zoomAt(zoom*factor,w/2,h/2);});
}
$('fit').addEventListener('click',()=>{
  cameraMove=null;zoomAt(minZoom,w/2,h/2,run.size/2,run.size/2);
});
for(const [key,values] of Object.entries(traits)){
  for(const value of values){
    const label=key==='color'?colorMarks[value].glyph+' '+value:value;
    $(key).add(new Option(label,value));
  }
  $(key).addEventListener('change',previewDesign);
}
$('pattern').add(new Option(FREE_DRAW,FREE_DRAW));
const preview=$('preview');
function readDesign(){
  const design=Object.fromEntries(Object.keys(traits).map(key=>[key,$(key).value]));
  if(design.pattern===FREE_DRAW) design.strokes=strokes;
  return design;
}
function previewDesign(){
  const design=readDesign(), free=design.pattern===FREE_DRAW;
  preview.closest('.designer').classList.toggle('drawing',free);
  preview.setAttribute('aria-label',free?'Draw your pattern on the ornament':'Live ornament preview');
  $('drawTools').hidden=!free;
  $('undoStroke').disabled=$('clearPattern').disabled=!strokes.length;
  $('startHunt').disabled=free&&!strokes.length;
  paintIcon(preview,{kind:'ornament',design});
}
function previewPoint(event){
  const bounds=preview.getBoundingClientRect();
  return [
    (clamp((event.clientX-bounds.left)/bounds.width,0,1)-.5)/ART_SCALE,
    (clamp((event.clientY-bounds.top)/bounds.height,0,1)-ART_CENTER_Y)/ART_SCALE
  ];
}
preview.addEventListener('pointerdown',event=>{
  if($('pattern').value!==FREE_DRAW||drawingPointer!==null||event.button!==0)return;
  const point=previewPoint(event);
  if(!preview.getContext('2d').isPointInPath(silhouettes[$('shape').value],...point))return;
  drawingPointer=event.pointerId;
  preview.setPointerCapture(drawingPointer);
  strokes.push([point]);
  previewDesign();
});
function extendStroke(event){
  if(event.pointerId!==drawingPointer)return;
  const point=previewPoint(event), stroke=strokes.at(-1), last=stroke.at(-1);
  if(Math.hypot(point[0]-last[0],point[1]-last[1])<.012)return;
  stroke.push(point);
  previewDesign();
}
preview.addEventListener('pointermove',extendStroke);
preview.addEventListener('pointerup',event=>{
  if(event.pointerId!==drawingPointer)return;
  extendStroke(event);
  drawingPointer=null;
});
for(const type of ['pointercancel','lostpointercapture']){
  preview.addEventListener(type,event=>{
    if(event.pointerId===drawingPointer)drawingPointer=null;
  });
}
$('undoStroke').addEventListener('click',()=>{
  drawingPointer=null;strokes.pop();previewDesign();
});
$('clearPattern').addEventListener('click',()=>{
  drawingPointer=null;strokes.length=0;previewDesign();
});
function modeInfo(){
  const mode=modes[modeIndex];
  $('modeInfo').textContent=mode.desc+' '+mode.time/60+'-minute countdown.';
  const half=mode.time/2;
  const threshold=Math.floor(half/60)+':'+String(half%60).padStart(2,'0');
  $('scoringInfo').textContent='Clear before '+threshold+' elapsed for +'+EARLY_BONUS+'%. Finish later or time out for −'+LATE_PENALTY+'%. On timeout, each missed item costs '+MISSED_ITEM_PENALTY+' more points. Minimum score: 0.';
}
$('settings').addEventListener('submit',event=>{event.preventDefault();enableAudio();start();});
$('hint').addEventListener('click',useHint);
// Android grows and shrinks the visible height as its address bar slides
// when you touch the page. The canvas box changes size before any window
// resize event, so the old bitmap was stretched (squished) until then.
// Watch the canvas itself and redraw in the same frame.
addEventListener('resize',resize);
new ResizeObserver(()=>{
  if(canvas.clientWidth===w&&canvas.clientHeight===h)return;
  resize();
  if(frame){cancelAnimationFrame(frame);frame=0;}
  dirty=true;render(performance.now());
}).observe(canvas);
window.visualViewport?.addEventListener('resize',()=>{if(canvas.clientWidth!==w||canvas.clientHeight!==h)resize();});
// Start from the ornament the player made in Orientation (or last hunt).
{
  const saved=loadOrnament()||randomOrnament();
  for(const key of Object.keys(traits))$(key).value=saved[key];
  if(saved.pattern===FREE_DRAW)strokes.push(...saved.strokes.map(s=>s.slice()));
}
previewDesign();resize();

function openHunt(id){
  modeIndex=Math.max(0,MODE_IDS.indexOf(id));
  run=null;paused=false;particles=[];hintMarker=null;cameraMove=null;
  $('checklist').hidden=true;$('toast').hidden=true;
  XG?.newRun?.();
  if(table){start();return;}
  modeInfo();show('setup');invalidate();
}
function pause(){
  if(paused)return;
  paused=true;
  if(run&&run.status==='playing'&&run.deadline){run.remaining=Math.max(0,run.deadline-performance.now());run.deadline=0;}
  for(const id of [...pointers.keys()])pointers.delete(id);
  invalidate();
}
function resume(){
  if(!paused)return;
  paused=false;
  if(run&&run.status==='playing'&&run.remaining){run.deadline=performance.now()+run.remaining;run.remaining=0;}
  invalidate();
}

// ---------- table play ----------
const TABLE_TIME={cozy:120,festive:180,chaos:240};
const TABLE_NAMES={effort:'Search Party',sweep:'Clean Sweep',rivalry:'Finders Keepers',sabotage:'Finders Keepers with tricks'};
const TABLE_INTRO={
  effort:'Search Party: find everyone’s ornament together. Press and hold to ping the others.',
  sweep:'Clean Sweep: tap three matching pieces into your tray to clear them.',
  rivalry:'Finders Keepers: the first tap claims it. Not your own!',
  sabotage:'Finders Keepers with tricks: every 2 finds earns one.'
};
// Clean Sweep: sets of 3 identical pieces, a 3-slot tray each.
const SWEEP={sets:{cozy:36,festive:54,chaos:72},scale:{cozy:34,festive:30,chaos:26},perSet:10,bonus:{cozy:200,festive:350,chaos:500},slots:3};
// Prop kinds whose looks differ by shape and pattern, not only colour
// (the marked ones carry the bonus-item details: wide stripes, double cuff,
// bow and cuffs, diamond seal).
const SWEEP_KINDS=[['gift',false],['cone',false],['holly',false],['cane',false],['stocking',false],['ginger',false],['jingle',false],['elf',false],
  ['cane',true],['stocking',true],['ginger',true],['jingle',true]];

function tableOwners(){
  const seats=(table.players||[]).map(p=>p.seat).sort((a,b)=>a-b);
  return seats.map(seat=>({seat,design:table.ornaments?.[seat]||standIn(seat)}));
}
// A player with no Orientation ornament gets a stand-in, the same on every phone.
function standIn(seat){
  const r=seeded((table.seed>>>0)+seat*7919);
  return Object.fromEntries(Object.keys(traits).map(k=>[k,traits[k][Math.floor(r()*traits[k].length)]]));
}
function startTable(){
  const mode=modes[modeIndex], id=MODE_IDS[modeIndex];
  const owners=tableOwners();
  trays={};pings=[];tinselUntil=0;sweepPause=0;
  rnd=seeded(table.seed);
  run=tmode==='sweep'?createSweep(mode,owners):createScene({...mode,copies:1},owners[0].design,owners);
  rnd=Math.random;
  run.time=TABLE_TIME[id];run.players=owners.length;run.finds=0;run.lockUntil=0;
  document.body.classList.toggle('sweep',!!run.sweep);
  particles=[];hintMarker=null;cameraMove=null;toastUntil=0;$('toast').hidden=true;
  $('checklist').hidden=false;$('checklist').open=false;
  $('modeName').textContent=mode.name+' · '+TABLE_NAMES[tmode];
  $('hint').disabled=false;
  emitScore();
  populateChecklist();
  fitCamera();
  hide('setup');
  // The clock runs from the table's shared start, so a phone that reopens
  // the game mid-round keeps the same deadline.
  const late=table.startAt?Math.max(0,Date.now()-table.startAt):0;
  run.deadline=performance.now()+Math.max(1000,run.time*1000-late);
  updateClock(Math.ceil(run.time-late/1000));
  showToast(TABLE_INTRO[tmode]);
}
function tableTap(wx,wy,now){
  if(now<run.lockUntil){showToast('Taps locked for a moment. Lookalikes cost you a second.');return;}
  if(run.sweep){sweepTap(wx,wy,now);return;}
  const hit=run.targets.find(item=>{
    if(item.found)return false;
    const dx=wx-item.x,dy=wy-item.y, radius=item.scale+Math.min(item.scale*.23,5/zoom);
    return dx*dx+dy*dy<=radius*radius;
  });
  if(hit){
    if(keepers&&hit.owner===mySeat){showToast('That’s your own ornament. You know exactly what it looks like. Let them hunt.');return;}
    if(hit.pending)return;
    hit.pending=true;
    XG.act({k:'find',i:hit.i});
    return;
  }
  // A lookalike ornament locks taps for a second, so spamming doesn't pay.
  const c=run.cell, col=Math.floor(wx/c), row=Math.floor(wy/c);
  const d=col>=0&&row>=0&&col<run.mode.cols?run.grid[row*run.mode.cols+col]?.center:null;
  if(d&&d.decoy&&Math.hypot(wx-d.x,wy-d.y)<=d.scale){
    run.lockUntil=now+1000;xa.tone('triangle',220,0,.15,.08);
    showToast('Lookalike! Taps locked for a second.');
  }
}
XG?.on?.('act',({from,data})=>{
  if(!table||!run||!data)return;
  const now=performance.now();
  switch(data.k){
    case 'find':{
      const item=run.targets[data.i];
      if(!item||item.found||run.status!=='playing'||(keepers&&item.owner===from))return;
      claimFind(item,from,now);return;
    }
    case 'hint':if(run.status==='playing')showHint(from);return;
    case 'ping':if(teamMode&&Number.isFinite(data.x)&&Number.isFinite(data.y))addPing(data.x,data.y,from);return;
    case 'take':sweepTake(from,data.id,now);return;
    case 'spill':sweepSpill(from);return;
  }
});
function sendPing(p){
  const now=performance.now();
  if(!active()||now-lastPing<1500)return;
  lastPing=now;
  XG.act({k:'ping',x:Math.round((p.x-cameraX)/zoom),y:Math.round((p.y-cameraY)/zoom)});
}
function addPing(x,y,seat){
  pings.push({x,y,seat,until:performance.now()+5000});
  if(seat!==mySeat)xa.tone('sine',880,0,.12,.07);
  invalidate();
}
function pingLabel(p){return SYM[p.seat]+' '+(p.seat===mySeat?'You':seatName(p.seat).slice(2))+': over here!';}
// Pings in world space: a ring plus a dark label with the seat shape and name.
function paintPings(now){
  pings=pings.filter(p=>now<p.until);
  for(const p of pings){
    const r=26/zoom, pulse=reducedMotion?0:Math.sin(now/160)*4/zoom;
    ctx.beginPath();ctx.arc(p.x,p.y,r+pulse,0,TAU);
    ctx.lineWidth=6/zoom;ctx.strokeStyle='#1a1410';ctx.stroke();
    ctx.lineWidth=3/zoom;ctx.strokeStyle='#fff3c4';ctx.stroke();
    const label=pingLabel(p);
    ctx.font='800 '+(13/zoom)+'px system-ui';ctx.textAlign='center';
    const tw=ctx.measureText(label).width;
    ctx.fillStyle='#1a1410ee';ctx.fillRect(p.x-tw/2-6/zoom,p.y-r-25/zoom,tw+12/zoom,20/zoom);
    ctx.fillStyle='#fff3c4';ctx.fillText(label,p.x,p.y-r-10/zoom);
  }
}
// Off-screen pings get an arrow at the edge, with the seat shape on it.
function paintPingArrows(){
  for(const p of pings){
    const tx=cameraX+p.x*zoom,ty=cameraY+p.y*zoom;
    if(tx>=0&&tx<=w&&ty>=0&&ty<=h)continue;
    const x=clamp(tx,24,w-24),y=clamp(ty,70,h-24);
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(ty-y,tx-x)-Math.PI/2);
    shape(ctx,polygon([[-9,-14],[9,-14],[9,1],[16,1],[0,17],[-16,1],[-9,1]]),'#fff3c4');
    ctx.lineWidth=2;ctx.strokeStyle='#1a1410';ctx.stroke(polygon([[-9,-14],[9,-14],[9,1],[16,1],[0,17],[-16,1],[-9,1]]));
    ctx.restore();
    ctx.fillStyle='#1a1410';ctx.font='900 12px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(SYM[p.seat],x,y-3);ctx.textBaseline='alphabetic';
  }
}
// Extra Tinsel: strands drift down over the view for 5 seconds.
function paintTinsel(now){
  if(now>=tinselUntil)return;
  ctx.save();ctx.globalAlpha=.88*Math.min(1,(tinselUntil-now)/600);
  for(let i=0;i<16;i++){
    const y0=((i*67+(reducedMotion?0:now/18))%(h+120))-60;
    ctx.beginPath();
    for(let x=-20;x<=w+20;x+=14){const y=y0+Math.sin(x/37+i)*18+Math.sin(x/11+i*2)*5;if(x===-20)ctx.moveTo(x,y);else ctx.lineTo(x,y);}
    ctx.lineWidth=7;ctx.strokeStyle=i%2?'#f3e3a0':'#d8dde6';ctx.stroke();
    ctx.lineWidth=2;ctx.strokeStyle='#fffdf2';ctx.stroke();
  }
  ctx.restore();
}
function tableAnimating(now){return pings.some(p=>now<p.until)||now<tinselUntil;}
// Tricks sent at this phone (bridge.js).
function onTrick({id,from}){
  if(!run||run.status!=='playing')return;
  const now=performance.now();
  if(id==='tinsel'){tinselUntil=now+5000;showToast('Extra Tinsel! Someone is decorating your view.');}
  else if(id==='rehide'){
    cameraMove={start:now,fromZoom:zoom,toZoom:minZoom,fromX:cameraX,fromY:cameraY,toX:(w-run.size*minZoom)/2,toY:(h-run.size*minZoom)/2};
    if(run.sweep&&(trays[mySeat]||[]).length)XG.act({k:'spill'});
    showToast(run.sweep?'Re-hide! Your tray spilled back onto the table.':'Re-hide! Back to the whole table.');
  }else if(id==='decoy'){
    // A fake ping on a lookalike. The Grinch's wears a teammate's shape.
    const spots=run.sweep?run.pieces.filter(p=>p.state==='board'):run.grid.map(t=>t.center).filter(c=>c.decoy);
    const d=spots[Math.floor(Math.random()*spots.length)];
    const others=(table.players||[]).map(p=>p.seat).filter(s=>s!==mySeat);
    const seat=Number.isInteger(from)&&from>=0?from:others[Math.floor(Math.random()*others.length)];
    if(d)addPing(d.x,d.y,seat??0);
  }
  invalidate();
}
function tableResult(result,won){
  result.details.mode=tmode;
  if(run.sweep){
    result.title=won?'Table swept!':'Time’s up!';
    result.summary=won?'Every set cleared. The table is bare, which has never happened before.':'Some sets are still on the table, so no clear bonus this time.';
    result.lines=[['Sets you cleared',String(run.mySets)],['Team sets',run.cleared+' of '+run.sets],
      ...(run.bonusPaid?[['Clear bonus (everyone)',String(run.bonusPaid)]]:[]),['★ Nice points',String(run.score)],['Hints used',String(run.hints)]];
    return;
  }
  const mine=run.targets.filter(t=>t.by===mySeat).length;
  result.lines=result.lines.map(([k,v])=>k==='Found'?['Found by you',mine+' of '+run.targets.length]:[k,v]);
  if(keepers&&won)result.summary='Every item claimed. Somebody watched their own ornament get taken.';
  if(teamMode&&won)result.summary='The search party found everything. The table remains a disaster, but a solved one.';
}
const missedShare=()=>Math.ceil(NAUGHTY.perMissed/run.players);
// Fair share of the round's best possible (the tray in team modes is judged on it).
function tableBest(){
  if(run.sweep)return Math.round(run.sets/run.players)*SWEEP.perSet+SWEEP.bonus[MODE_IDS[modeIndex]];
  return Math.max(1,Math.round(run.targets.reduce((n,t)=>n+pointsFor(t),0)*1.25/run.players));
}

// ---------- Clean Sweep ----------
function createSweep(mode,owners){
  const id=MODE_IDS[modeIndex], sets=SWEEP.sets[id], scale=SWEEP.scale[id], size=mode.size;
  const designs=owners.map(o=>o.design);
  while(designs.length<owners.length+4)designs.push(makeDecoy(pick(owners).design,false));
  const types=shuffle([...SWEEP_KINDS.map(([kind,marked])=>({kind,marked})),...designs.map(design=>({kind:'ornament',design}))]);
  const pieces=[];
  for(let j=0;j<sets;j++){
    const t=types[j%types.length];
    const key=t.kind==='ornament'?'o:'+JSON.stringify(t.design):t.kind+(t.marked?'*':'');
    for(let k=0;k<3;k++){
      // A heap around the middle, so pieces overlap and clearing uncovers more.
      const a=random(0,TAU), r=size*.42*Math.sqrt(rnd());
      pieces.push({key,kind:t.kind,design:t.design,target:!!t.marked,variant:0,
        x:size/2+Math.cos(a)*r,y:size/2+Math.sin(a)*r,scale:scale*random(.95,1.08),rotation:random(-.5,.5),state:'board'});
    }
  }
  shuffle(pieces).forEach((p,i)=>{p.id=i;});
  paintBackground(size,mode);
  overview.getContext('2d',{alpha:false}).drawImage(backdrop,0,0);
  return {mode,design:designs[0],size,cell:size/mode.cols,grid:[],targets:[],pieces,sweep:true,sets,cleared:0,mySets:0,
    score:0,hints:0,remaining:0,deadline:0,hintReady:0,status:'playing',time:mode.time};
}
function paintSweep(g){for(const p of run.pieces)if(p.state==='board')paintObject(g,p);}
function sweepTop(wx,wy){
  for(let i=run.pieces.length-1;i>=0;i--){const p=run.pieces[i];if(p.state==='board'&&Math.hypot(p.x-wx,p.y-wy)<=p.scale*1.05)return p;}
  return null;
}
function sweepTap(wx,wy,now){
  if(now<sweepPause){showToast('Your tray is settling. One second.');return;}
  const p=sweepTop(wx,wy);
  if(!p||p.pending)return;
  p.pending=true;
  XG.act({k:'take',id:p.id});
}
// Every phone runs every tray from the numbered moves, so they all agree.
function sweepTake(from,id,now){
  const p=run?.pieces?.[id];
  if(!p||run.status!=='playing')return;
  if(from===mySeat)p.pending=false;
  if(p.state!=='board'){if(from===mySeat)showToast('Someone got that one first.');return;}
  p.state='tray';p.holder=from;
  const tray=trays[from]||(trays[from]=[]);
  tray.push(p);
  const count={};for(const q of tray)count[q.key]=(count[q.key]||0)+1;
  const set=Object.keys(count).find(k=>count[k]>=3);
  if(set){
    for(const q of tray.filter(q=>q.key===set).slice(0,3)){q.state='gone';tray.splice(tray.indexOf(q),1);}
    run.cleared++;
    if(from===mySeat){
      run.mySets++;run.score+=SWEEP.perSet;chime();
      if(run.mySets%2===0)XG?.earn?.();
      showToast('Set cleared · +'+SWEEP.perSet);
    }else showToast(seatName(from)+' cleared a set.');
    emitScore();
    if(run.cleared>=run.sets)sweepCleared(now);
  }else if(tray.length>=SWEEP.slots){
    // Full with no match: the odd one out (the oldest of the least common)
    // goes back where it came from.
    const least=Math.min(...tray.map(q=>count[q.key]));
    const back=tray.find(q=>count[q.key]===least);
    tray.splice(tray.indexOf(back),1);back.state='board';back.holder=null;
    if(from===mySeat){sweepPause=now+1000;xa.tone('triangle',196,0,.2,.08);showToast('Tray full, no match. The odd one out went back.');}
  }
  updateChecklist();invalidate();
}
function sweepSpill(from){
  const tray=trays[from];
  if(!tray||!run?.sweep)return;
  for(const q of tray.splice(0)){q.state='board';q.holder=null;}
  updateChecklist();invalidate();
}
function sweepCleared(now){
  const left=Math.max(0,run.deadline-now);
  const bonus=Math.round(SWEEP.bonus[MODE_IDS[modeIndex]]*(.5+.5*left/(run.time*1000)));
  run.score+=bonus;run.bonusPaid=bonus;emitScore();
  showToast('Table swept! +'+bonus+' clear bonus for everyone');
  run.status='celebrating';run.deadline=0;
  const completed=run;
  setTimeout(()=>{if(run===completed)finish(true,left);},reducedMotion?0:740);
}
function sweepHintPiece(){
  const mine=trays[mySeat]||[];
  const board=run.pieces.filter(p=>p.state==='board');
  const want=mine.length?mine[mine.length-1].key:null;
  return (want&&board.find(p=>p.key===want))||board[board.length-1]||null;
}
const describe=p=>p.kind==='ornament'?'Ornament '+colorMarks[p.design.color].glyph+' '+p.design.shape+', '+p.design.pattern:(p.target?'Marked ':'')+p.kind;
function paintTray(){
  let bar=$('tray');
  if(!bar){
    bar=document.createElement('div');bar.id='tray';bar.dataset.ui='tray';
    bar.setAttribute('role','group');bar.setAttribute('aria-label','Your tray');
    bar.append(Object.assign(document.createElement('span'),{textContent:'TRAY'}));
    for(let i=0;i<SWEEP.slots;i++){const c=document.createElement('canvas');c.width=c.height=112;c.setAttribute('role','img');bar.append(c);}
    document.body.append(bar);
  }
  const mine=trays[mySeat]||[];
  [...bar.querySelectorAll('canvas')].forEach((c,i)=>{
    const p=mine[i];
    c.getContext('2d').clearRect(0,0,112,112);
    if(p)paintIcon(c,p);
    c.setAttribute('aria-label',p?describe(p):'Empty slot');
  });
}

if(framed){
  XG.frame({
    title:'Lost in the Tinsel',
    pitch:'Your ornament is somewhere on the North Pole’s overstuffed decorating table. So are a hundred that look almost like it.',
    difficulties:modes.map((m,i)=>({id:MODE_IDS[i],label:m.name+' · '+m.time/60+' min'})),
    difficulty:'cozy',
    howTo:{
      steps:[
        'Check your ornament, or change it. Then start the hunt.',
        'Drag with one or two fingers to move, pinch or scroll to zoom. Tap a target to find it.',
        'Open the Hunt drawer to see the find list. Match by the symbol tag as well as colour: ● ◆ ■ ▲ ✚.',
        'Clear the table before half time for +25%. Later, or out of time, costs 10%.',
        'Hints point the way but cost 40 naughty each. Each missed item costs 50.'
      ],
      phone:'One or two fingers drag, two fingers zoom, a tap picks. The Hunt drawer has Hint, zoom and Fit.',
      desktop:'Drag with the mouse, scroll to zoom, click to pick. Esc opens the Menu, which pauses the clock.',
      example(c,w,h){
        const s=Math.min(w/220,h/120);
        c.save();c.translate((w-220*s)/2,(h-120*s)/2);c.scale(s,s);
        c.fillStyle='#17352f';c.fillRect(0,0,220,120);
        const design=loadOrnament()||randomOrnament();
        for(const [x,y,d] of [[40,60,{...design,color:design.color==='Blue'?'Red':'Blue'}],[110,60,design],[180,60,{...design,pattern:design.pattern==='Stripes'?'Solid':'Stripes'}]]){
          c.save();c.translate(x,y);c.scale(26,26);drawOrnament(c,d);c.restore();
        }
        c.strokeStyle='#fff0a1';c.lineWidth=3;c.beginPath();c.arc(110,60,32,0,Math.PI*2);c.stroke();
        c.fillStyle='#fff0a1';c.font='800 11px system-ui';c.textAlign='center';c.fillText('✓ FOUND',110,112);
        c.restore();
      }
    },
    tableNote:t=>t.mode==='sweep'
      ? 'Clean Sweep: the whole table is sets of 3 matching pieces. Tap a piece into your 3-slot tray; three of a kind clears them on every phone. Clear the table together for a bonus. Press and hold to ping.'
      : t.mode==='effort' ? 'Search Party: everyone’s ornament is hidden in one shared table. Any find ticks it off for everyone. Press and hold to ping “over here”.'
      : t.mode==='sabotage' ? 'Finders Keepers with tricks: the first tap claims each find, never your own ornament. Every 2 finds earns a trick.'
      : 'Finders Keepers: the first tap claims each find. You can’t claim your own ornament, so watch the others hunt for it.',
    onPrime:()=>xa.unlock(),
    onStart:({difficulty})=>openHunt(difficulty),
    onPause:pause,
    onResume:resume,
    onRestart:()=>{run=null;hide('setup');$('checklist').hidden=true;invalidate();}
  });
  XG.on('trick',onTrick);
}else openHunt('cozy');
window.__hf={camera:()=>({x:cameraX,y:cameraY,zoom}),get run(){return run;},trays:()=>trays,seat:mySeat,
  toScreen:(x,y)=>{const b=canvas.getBoundingClientRect();return {x:b.left+cameraX+x*zoom,y:b.top+cameraY+y*zoom};}}; // QA hook
