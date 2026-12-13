// Gift Receipt Required: rules, deck and art from the uploaded demo (unchanged).
// Classic script; sets window.ReceiptRules, drawShop and giftImage.
const ReceiptRules = (() => {
  const gifts = [
    ['gravy','Formalwear for leftover gravy','Gravy boat with a striped bow tie','formal'],
    ['pickle','One seat for an honored dill','Pickle on a velvet throne'],
    ['meatball','Storm shelter for one meatball','Meatball under a cocktail umbrella'],
    ['snow','Portable snowstorm. Shake to complain.','Snow globe with a protest sign'],
    ['egg','Emergency formalwear for one egg','Egg in a tuxedo with a dotted bow tie','formal'],
    ['slippers','Two left feet, sold as a set','Two left slippers'],
    ['ham','Portable shade for one holiday ham','Ham under a patio umbrella','shade'],
    ['olive','Reserved seating for one cocktail olive','Olive in a tiny folding chair','seat'],
    ['pear','A pear with a license to grill','Pear holding a spatula and a badge'],
    ['toast','Life jacket for a slice that sinks','Toast in a life preserver']
  ].map(([id, clue, name, group]) => ({id, clue, name, group: id === 'meatball' ? 'shade' : id === 'pickle' ? 'seat' : group}));
  const levels = [
    ['Gift Receipt Enclosed',4,2,75], ['Store Credit Only',6,3,100],
    ['Manager Override',8,4,140], ['You Bought This Where?',10,4,170]
  ];
  // Points are ★ list points: a perfect board is about 410, 590, 800 or 1000 by level.
  const defaults = {base:48, streak:12, speed:2.4, miss:12};
  function rng(seed) {
    return () => {
      seed = (seed + 0x6D2B79F5) | 0;
      let t = Math.imul(seed ^ seed >>> 15, seed | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function shuffle(items, random) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return items;
  }
  function create(config, start) {
    const deck = gifts.slice(0,levels[config.level][1]).flatMap(({id}) => ['receipt','gift'].map(type => ({id,type,state:'down'})));
    return {
      ...config, deck:shuffle(deck,rng(config.seed)), start,
      deadline:start + config.seconds * 1000, open:[], attempts:0, pairs:0,
      streak:0, misses:0, missedPoints:0, basePoints:0, streakPoints:0, bonus:0, score:0, lockedUntil:0,
      notice:'Flip a receipt and find its gift.', outcome:'', swap:null,
      checked:false, sent:false, charge:false, queued:false
    };
  }
  function updateScore(game) {
    game.score = Math.max(0, game.basePoints + game.streakPoints + game.bonus - game.missedPoints);
  }
  function end(game, time, cleared) {
    game.end = time;
    game.cleared = cleared;
    if (cleared) game.bonus = Math.round(Math.floor(Math.max(0,game.deadline - time)/1000) * game.points.speed);
    updateScore(game);
  }
  function tick(game, now) {
    if (game.end != null || now < game.start) return;
    if (now >= game.deadline) { end(game,game.deadline,false); return; }
    if (game.open.length === 2 && now >= game.lockedUntil) {
      game.open.forEach(i => { if (game.deck[i].state === 'up') game.deck[i].state = 'down'; });
      game.open = [];
    }
    if (game.open.length || now < game.lockedUntil) return;
    if (game.queued || (game.scripted && game.attempts === 4 && !game.checked)) swap(game,now);
  }
  function swap(game, now) {
    const down = game.deck.flatMap((c,i) => c.state === 'down' ? [i] : []);
    if (down.length < 2) return false;
    const [a,b] = shuffle(down,rng(game.seed ^ Math.imul(game.attempts + 1, 1234567)));
    [game.deck[a],game.deck[b]] = [game.deck[b],game.deck[a]];
    game.checked = true;
    game.queued = false;
    game.swap = {a,b,at:now};
    game.notice = game.scripted ? 'Clerk: I just cleared a little counter space.' : 'Lane check! Follow the marked cards.';
    game.outcome = 'price';
    game.lockedUntil = now + 1000;
    return true;
  }
  function flip(game, i, now) {
    tick(game,now);
    const card = game.deck[i];
    if (game.end != null || now < game.start || now < game.lockedUntil || card?.state !== 'down') return false;
    card.state = 'up';
    game.open.push(i);
    if (game.open.length === 1) return true;
    game.attempts++;
    const [a,b] = game.open.map(slot => game.deck[slot]);
    if (a.id === b.id) {
      a.state = b.state = 'matched';
      game.open = [];
      game.pairs++;
      game.streak++;
      if (game.streak >= 3 && !game.sent) game.charge = true;
      game.basePoints += game.points.base;
      game.streakPoints += game.streak > 1 ? game.points.streak : 0;
      updateScore(game);
      game.notice = game.streak > 1 ? 'That’s a streak. Please remain humble.' : 'Return approved.';
      game.outcome = 'match';
      game.lockedUntil = now + 220;
      if (game.pairs * 2 === game.deck.length) end(game,now,true);
    } else {
      game.streak = 0;
      game.misses++;
      const deduction = game.misses > game.deck.length / 2 ? game.points.miss : 0;
      game.missedPoints += deduction;
      updateScore(game);
      const first = gifts.find(g => g.id === a.id);
      const second = gifts.find(g => g.id === b.id);
      const near = game.level >= 2 && first.group && first.group === second.group;
      game.notice = near && first.group === 'formal' ? 'I see the bow tie. Show me the gravy.' :
        near ? 'Same department. Wrong gift.' : a.type === b.type ? 'One receipt and one gift, please.' : 'Wrong gift. Next in line!';
      if (deduction) game.notice += ' −' + deduction + ' pts for excess misses.';
      game.outcome = 'miss';
      game.lockedUntil = now + 1450;
    }
    return true;
  }
  function view(game) {
    const {deck, ...summary} = game;
    return {...summary,deck:deck.map(({id,type,state}) => state === 'down' ? {state} : {id,type,state})};
  }
  function price(source, games, now) {
    games.forEach(game => tick(game,now));
    if (!source.charge || source.sent || source.end != null) return 'Earn a three-match streak first.';
    const ordered = games.filter(game => game !== source).sort((a,b) => b.score - a.score);
    const [leader,next] = ordered;
    if (!leader || leader.score <= source.score || leader.score === next?.score) return 'A single opponent must be in the lead.';
    if (leader.end != null) return 'The leading lane has closed.';
    if (leader.checked || leader.queued) return 'That lane already has a Price Check.';
    const unmatched = leader.deck.filter(c => c.state !== 'matched').length;
    if (unmatched < (leader.open.length ? 4 : 2)) return 'That lane is too close to closing.';
    leader.queued = true;
    source.charge = false;
    source.sent = true;
    tick(leader,now);
    return '';
  }
  return {gifts,levels,defaults,create,tick,flip,view,price};
})();

function drawShop(canvas) {
  const ctx = canvas.getContext('2d');
  const w=1200,h=360;
  canvas.width=w;canvas.height=h;
  const rect=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h);};
  const oval=(x,y,rx,ry,c)=>{ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=c;ctx.fill();};
  const shape=(pts,c)=>{ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath();ctx.fillStyle=c;ctx.fill();};
  const label=(s,x,y,font,c)=>{ctx.font=font;ctx.fillStyle=c;ctx.textAlign='center';ctx.fillText(s,x,y);};
  const wall=ctx.createLinearGradient(0,0,0,h);
  wall.addColorStop(0,'#382821');wall.addColorStop(.58,'#704839');wall.addColorStop(1,'#342a22');
  rect(0,0,w,h,wall);
  for(let x=0;x<w;x+=110){rect(x,0,3,255,'#261b19');rect(x+4,0,2,255,'#97694e');}
  shape([[0,252],[1200,252],[1200,360],[0,360]],'#51402e');
  for(let x=-390;x<1700;x+=150)shape([[600+(x-600)*.32,251],[602+(x-600)*.32,251],[x+3,360],[x,360]],'#6c5240');
  for(const x of [35,925]) {
    rect(x,86,224,161,'#3a2921');
    for(const y of [132,181,230]){
      for(let i=0;i<5;i++){const n=(i*17+y)%25;rect(x+12+i*39,y-20-n/3,25+n/4,20+n/3,['#805245','#b38558','#516258','#a6645b','#697a75'][i]);}
      rect(x,y,224,6,'#a77952');
    }
  }
  rect(447,28,306,54,'#261c19');rect(453,33,294,43,'#f1d8a3');
  label('RETURNS & EXCHANGES',600,61,'bold 21px Georgia','#462b29');
  rect(80,93,90,26,'#9a4f44');label('CLEARANCE',125,112,'bold 12px system-ui','#fff2d6');
  rect(911,256,12,33,'#5b3526');
  for(let i=0;i<4;i++)shape([[917,103+i*33],[956+i*12,161+i*33],[878-i*12,161+i*33]],['#33493c','#3d5546','#374f3d','#2c4637'][i]);
  for(let i=0;i<14;i++)oval(884+i*13%75,151+i*29%105,2.7,2.7,i%3?'#f3cd82':'#c8756e');
  const people=[[291,204,'#725879','#d9a07f'],[350,224,'#566e72','#b67c61'],[426,240,'#826950','#efb994'],[768,225,'#6a5361','#bea075'],[830,207,'#526959','#d69e83']];
  for(const [x,y,coat,skin] of people){
    oval(x,y+70,40,46,coat);oval(x,y+19,22,26,skin);oval(x,y+5,24,14,'#402e29');
    rect(x+13,y+55,37,28,'#a57550');rect(x+26,y+55,5,28,'#d4ac77');
  }
  oval(590,258,69,55,'#6e323b');shape([[562,215],[618,218],[591,257]],'#efe2c4');
  oval(591,196,35,40,'#e4ab83');oval(587,176,37,19,'#483428');
  oval(578,195,3,3,'#302722');oval(604,195,3,3,'#302722');
  rect(584,216,17,2,'#83493c');rect(620,235,24,10,'#eed3a2');
  rect(657,239,63,32,'#524c46');rect(667,225,45,17,'#2a3030');rect(678,217,28,13,'#e9ddbd');
  shape([[0,287],[1200,287],[1200,319],[0,319]],'#74503b');
  rect(0,311,1200,49,'#33261f');rect(0,311,1200,3,'#b08661');
  ctx.strokeStyle='#2a221a';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(0,52);ctx.quadraticCurveTo(270,95,475,73);ctx.moveTo(728,73);ctx.quadraticCurveTo(915,94,1200,49);ctx.stroke();
  for(let x=10;x<w;x+=35){
    if(x>450&&x<750)continue;
    const y=55+23*Math.sin(x/w*Math.PI);
    const glow=ctx.createRadialGradient(x,y,1,x,y,16);glow.addColorStop(0,'#ffe3a8');glow.addColorStop(1,'#efaf5a00');oval(x,y,16,16,glow);oval(x,y,2.8,3.5,'#ffe4ab');
  }
}
const giftArt = {
 gravy:['🍲','🎀'], pickle:['🥒','👑'], meatball:['🧆','☂️'], snow:['🔮','🪧'], egg:['🥚','🎀'],
 slippers:['🥿','🥿'], ham:['🍖','⛱️'], olive:['🫒','🪑'], pear:['🍐','🍴'], toast:['🍞','🛟']
};
function giftImage(gift) {
  const canvas=document.createElement('canvas');canvas.width=160;canvas.height=112;
  const c=canvas.getContext('2d');
  const bg=c.createRadialGradient(80,43,8,80,53,88);
  bg.addColorStop(0,'#fff8df');bg.addColorStop(1,'#c6a27c');c.fillStyle=bg;c.fillRect(0,0,160,112);
  c.strokeStyle='#765c41';c.strokeRect(4,4,152,104);
  c.fillStyle='#51402c55';c.beginPath();c.ellipse(78,91,44,8,0,0,2*Math.PI);c.fill();
  const icon=(t,x,y,s)=>{c.font=s+'px sans-serif';c.textAlign='center';c.fillStyle='#161d1a';c.fillText(t,x,y);};
  const [a,b]=giftArt[gift.id];
  if(gift.id==='gravy'){
    c.strokeStyle='#b09464';c.lineWidth=5;c.beginPath();c.ellipse(121,53,17,13,-.5,0,Math.PI*2);c.stroke();
    c.fillStyle='#fff9db';c.beginPath();c.moveTo(23,42);c.quadraticCurveTo(70,58,124,37);c.quadraticCurveTo(117,76,91,79);c.lineTo(91,87);c.lineTo(108,91);c.lineTo(53,91);c.lineTo(69,86);c.lineTo(69,77);c.quadraticCurveTo(44,73,23,42);c.fill();c.stroke();
    c.fillStyle='#845539';c.beginPath();c.ellipse(78,48,40,6,-.07,0,Math.PI*2);c.fill();
  }else if(gift.id==='egg'){
    icon(a,81,84,68);c.fillStyle='#26312f';c.beginPath();c.moveTo(57,70);c.lineTo(80,83);c.lineTo(104,70);c.lineTo(102,91);c.lineTo(59,91);c.fill();
  }else if(gift.id==='meatball'||gift.id==='ham'){
    icon(a,79,92,52);icon(b,77,60,56);
  }else if(gift.id==='slippers'){
    icon(a,55,79,56);icon(b,106,90,51);
  }else if(gift.id==='pickle'){
    c.fillStyle='#783947';c.fillRect(50,28,62,53);c.fillRect(42,63,78,22);
    c.fillStyle='#684632';c.fillRect(45,84,8,10);c.fillRect(109,84,8,10);
    icon(a,79,78,49);icon(b,81,42,31);
  }else{
    icon(a,68,87,66);icon(b,111,83,39);
  }
  if(gift.group==='formal'){
    c.fillStyle='#392f48';c.beginPath();c.moveTo(62,62);c.lineTo(96,78);c.lineTo(96,61);c.lineTo(62,78);c.closePath();c.fill();
    c.fillStyle='#fff2d9';
    if(gift.id==='gravy'){c.fillRect(66,66,3,9);c.fillRect(89,65,3,9);}
    else{for(const x of [66,71,88,93]){c.beginPath();c.arc(x,70,1.3,0,7);c.fill();}}
  }
  return canvas.toDataURL();
}
window.ReceiptRules = ReceiptRules;
