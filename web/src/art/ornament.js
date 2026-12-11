// The player's ornament: one design, drawn the same way everywhere.
//
// Orientation builds it, Hidden Find hunts for it, and any game can hang it.
// Lifted from the Ornament Hunt demo ("Lost in the Tinsel") so the
// ornament the player made matches the one they find later. Drawing is in
// unit space: the ornament fits a circle of radius ~1 around (0, 0), so
// scale and translate the context first.
//
// Colour is never the only cue: every colour has a symbol on a side tag
// (circle, diamond, square, triangle, cross).
//
//   drawOrnament(ctx, design)   design = { shape, color, pattern, accent, strokes? }
//   loadOrnament() / saveOrnament(design)   localStorage 'xg26.ornament'

const TAU = Math.PI * 2;
export const FREE_DRAW = 'Free Draw';

export const traits = {
  shape:['Sphere','Star','Snowflake','Bell'],
  color:['Red','Gold','Blue','Emerald','Purple'],
  pattern:['Stripes','Polka Dots','Zig-Zag','Solid'],
  accent:['None','Bow','Glitter','Holly']
};
export const colorMarks = {
  Red:{name:'Circle',glyph:'●'}, Gold:{name:'Diamond',glyph:'◆'},
  Blue:{name:'Square',glyph:'■'}, Emerald:{name:'Triangle',glyph:'▲'},
  Purple:{name:'Cross',glyph:'✚'}
};
export const colors = {
  Red:['#ffaca1','#dd4149','#741b35'], Gold:['#fff2a7','#e9ac47','#8a5123'],
  Blue:['#adf3ff','#478bd1','#222e79'], Emerald:['#b3f9c6','#35a881','#11513d'],
  Purple:['#e9c7fe','#a370c1','#492764']
};

export const DEFAULT_ORNAMENT = { shape: 'Sphere', color: 'Red', pattern: 'Stripes', accent: 'Bow' };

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
const sphere = new Path2D(); sphere.arc(0,0,.78,0,TAU);
const bell = new Path2D('M-.75 .62 Q-.48 .4 -.49 -.13 Q-.48 -.76 0 -.76 Q.48 -.76 .49 -.13 Q.48 .4 .75 .62 Q0 .87 -.75 .62 Z');
const flake = new Path2D();
for(let i=0;i<6;i++){
  const angle = i*TAU/6;
  const arm = new Path2D('M-.095 .05 L-.095 -.47 L-.31 -.62 L-.24 -.73 L-.095 -.64 L-.095 -.90 L.095 -.90 L.095 -.64 L.24 -.73 L.31 -.62 L.095 -.47 L.095 .05 Z');
  flake.addPath(arm,new DOMMatrix().rotate(angle*180/Math.PI));
}
flake.arc(0,0,.22,0,TAU);
export const silhouettes = {Sphere:sphere,Star:radial(5,.92,.47),Snowflake:flake,Bell:bell};
function line(g,points,color,width){
  g.beginPath(); points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
  g.strokeStyle=color; g.lineWidth=width; g.lineCap='round'; g.lineJoin='round'; g.stroke();
}
function dot(g,x,y,r,color){
  g.beginPath(); g.arc(x,y,r,0,TAU); g.fillStyle=color; g.fill();
}
function rect(g,x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h);}
function shape(g,p,color){g.fillStyle=color;g.fill(p);}
// Put the color symbol on a side tag so it stays clear of the pattern and topper.
function drawColorTag(g,color){
  g.save();g.translate(.51,-.56);
  line(g,[[-.32,-.16],[0,0]],'#fff8e6',.055);
  dot(g,0,0,.253,'#16141d');
  dot(g,0,0,.211,'#fff8e6');
  const ink='#16141d';
  switch(color){
    case 'Red': dot(g,0,0,.128,ink);break;
    case 'Gold': shape(g,polygon([[0,-.15],[.135,0],[0,.15],[-.135,0]]),ink);break;
    case 'Blue': rect(g,-.105,-.105,.21,.21,ink);break;
    case 'Emerald': shape(g,polygon([[0,-.145],[.138,.105],[-.138,.105]]),ink);break;
    case 'Purple':
      rect(g,-.143,-.047,.286,.094,ink);
      rect(g,-.047,-.143,.094,.286,ink);
      break;
  }
  g.restore();
}
export function drawOrnament(g,{shape:form,color,pattern,accent,strokes:ink}){
  const path = silhouettes[form], [light,mid,dark] = colors[color];
  const glaze = g.createLinearGradient(-.63,-.78,.64,.76);
  glaze.addColorStop(0,light); glaze.addColorStop(.35,mid); glaze.addColorStop(1,dark);
  const top = form==='Sphere'?.78:.85;
  g.beginPath();g.arc(0,-top-.12,.09,0,TAU);g.lineWidth=.038;g.strokeStyle='#e4bf77';g.stroke();
  rect(g,-.13,-top-.08,.26,.13,'#e8c584');
  g.save();
  g.translate(.055,.075);shape(g,path,'#081a188f');g.restore();
  shape(g,path,glaze);
  g.save();g.clip(path);
  const silver = '#fff6e2', outline='#241d2e';
  const stripe=(points,width)=>{
    line(g,points,outline,width+.045);
    line(g,points,silver,width);
  };
  const spot=(x,y,radius)=>{
    dot(g,x,y,radius+.022,outline);
    dot(g,x,y,radius,silver);
  };
  if(pattern===FREE_DRAW){
    for(const points of ink){
      if(points.length===1) spot(points[0][0],points[0][1],.049);
      else stripe(points,.098);
    }
  }
  if(pattern==='Stripes'){
    for(let k=-2;k<=2;k++) stripe([[-1,k*.34+.25],[1,k*.34-.25]],.105);
  }
  if(pattern==='Zig-Zag'){
    for(const y of [-.33,.23]) stripe(Array.from({length:9},(_,i)=>[-1+i*.25,y+(i%2)*.22]),.095);
  }
  if(pattern==='Polka Dots'){
    for(let y=-2;y<=2;y++) for(let x=-2;x<=2;x++) spot(x*.38+(y%2)*.17,y*.33,.075);
  }
  line(g,[[-.51,-.39],[-.43,-.52],[-.27,-.59]],'#ffffff86',.044);
  if(accent==='Glitter'){
    for(let i=0;i<29;i++){
      const x=Math.sin(i*67.1)*.82,y=Math.cos(i*35.7)*.8;
      dot(g,x,y,.022+i%3*.011,i%2?'#fff7ce':'#ffd171');
    }
  }
  g.restore();
  g.strokeStyle='#34283c90';g.lineWidth=.036;g.stroke(path);
  if(form==='Bell') dot(g,0,.72,.12,dark);
  if(accent==='Bow'){
    shape(g,new Path2D('M0 -.69 Q-.52 -.99 -.39 -.57 Q-.31 -.49 0 -.66 Q.34 -.49 .40 -.6 Q.51 -.96 0 -.69 Z'),'#f4d084');
    line(g,[[-.11,-.64],[-.26,-.45]],'#f4d084',.075);
    line(g,[[.1,-.64],[.24,-.44]],'#f4d084',.075);
    dot(g,0,-.66,.065,'#fff0af');
  }
  if(accent==='Holly'){
    shape(g,polygon([[-.29,-.85],[-.15,-.83],[-.14,-.9],[.02,-.72],[-.19,-.69],[-.17,-.74]]),'#76cc75');
    shape(g,polygon([[.28,-.87],[.17,-.81],[.22,-.75],[0,-.71],[.08,-.87],[.13,-.83]]),'#408c5d');
    dot(g,-.056,-.716,.055,'#f36658');dot(g,.051,-.74,.054,'#ff9680');
  }
  drawColorTag(g,color);
}


const KEY = 'xg26.ornament';

export function validOrnament(d) {
  if (!d || typeof d !== 'object') return false;
  for (const key of Object.keys(traits)) {
    const allowed = key === 'pattern' ? [...traits.pattern, FREE_DRAW] : traits[key];
    if (!allowed.includes(d[key])) return false;
  }
  if (d.pattern === FREE_DRAW && !(Array.isArray(d.strokes) && d.strokes.every(s => Array.isArray(s) && s.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))))) return false;
  return true;
}

export function loadOrnament() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (validOrnament(d)) return d; } catch (_) {}
  return null;
}

export function saveOrnament(design) {
  const d = { shape: design.shape, color: design.color, pattern: design.pattern, accent: design.accent };
  if (d.pattern === FREE_DRAW) d.strokes = (design.strokes || []).slice(0, 40).map(s => s.slice(0, 200).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]));
  if (!validOrnament(d)) return false;
  try { localStorage.setItem(KEY, JSON.stringify({ ...d, at: Date.now() })); return true; } catch (_) { return false; }
}
