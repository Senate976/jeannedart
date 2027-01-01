/* Règles du jeu et IA. Aucun accès à la page : tout est testable avec Node.
   Une partie = { cfg, log } ; l'état se recalcule en rejouant le journal des volées. */
export const ORDER=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
/* Rayons officiels WDF, en mm */
export const RAD={ib:6.35,ob:15.9,ti:99,to:107,di:162,do:170};
export const CR=[20,19,18,17,16,15,25];
export const lab=(n,m)=>!n?'Raté':n===25?(m===2?'Bull':'25'):(m===3?'T':m===2?'D':'')+n;
export function hitAt(x,y){
  const r=Math.hypot(x,y),o={x:+x.toFixed(1),y:+y.toFixed(1)};
  if(r>RAD.do)return{...o,n:0,m:0,v:0};
  if(r<=RAD.ib)return{...o,n:25,m:2,v:50};
  if(r<=RAD.ob)return{...o,n:25,m:1,v:25};
  const n=ORDER[Math.floor((((Math.atan2(x,-y)*180/Math.PI)+369)%360)/18)%20];
  const m=r>RAD.ti&&r<=RAD.to?3:r>RAD.di?2:1;
  return{...o,n,m,v:n*m};
}
/* Distance (mm) au fil le plus proche : sert à signaler les flèches douteuses */
export function wireDist(x,y){
  const r=Math.hypot(x,y);let d=Math.min(...Object.values(RAD).map(q=>Math.abs(q-r)));
  if(r>RAD.ob&&r<RAD.do+4){const a=(((Math.atan2(x,-y)*180/Math.PI)+369)%18+18)%18;d=Math.min(d,r*Math.sin(Math.min(a,18-a)*Math.PI/180))}
  return d;
}
export function aimPoint(n,m){
  if(n===25)return{x:0,y:0};
  const a=ORDER.indexOf(n)*18*Math.PI/180,r=m===3?103:m===2?166:134;
  return{x:r*Math.sin(a),y:-r*Math.cos(a)};
}
export const MISS={n:0,m:0,v:0};

/* ---------- Finishes ---------- */
export const THROWS=[];
for(let n=1;n<=20;n++)for(const m of[1,2,3])THROWS.push({n,m,v:n*m});
THROWS.push({n:25,m:1,v:25},{n:25,m:2,v:50});
const outOk=(m,out)=>out==='straight'?true:out==='master'?m>=2:m===2;
const DPREF={20:0,16:1,8:2,18:3,12:4,10:5,4:6,14:7,6:8,2:9};
const finPen_=t=>t.m===1?1:t.m===3?14:t.n===25?12:(DPREF[t.n]??(t.n===1?14:10));
const setPen=t=>t.m===3?20-t.n:t.m===1?(t.n===25?9:4):12;
const tables={};
/* dbl : chance de réussir chaque double pour CE joueur ; à défaut, l'ordre habituel */
function table(out,dbl){
  if(!dbl&&tables[out])return tables[out];
  const id=dbl&&out+JSON.stringify(dbl);if(dbl&&tables.id===id)return tables.t;
  const mx=dbl?Math.max(...Object.values(dbl)):1,finPen0=finPen_,finPen=t=>dbl&&t.m===2?finPen0(t)*.5+22*(1-(dbl[t.n]||0)/mx):finPen0(t);
  const T=[null,{},{},{}],fin=THROWS.filter(t=>outOk(t.m,out));
  const add=rt=>{
    const v=rt.reduce((s,t)=>s+t.v,0);let c=rt.length*100+finPen(rt.at(-1))*3;
    for(let i=0;i<rt.length-1;i++)c+=setPen(rt[i]);
    if(rt.length===3&&rt[0].v<rt[1].v)c++;
    for(let k=rt.length;k<=3;k++)if(!T[k][v]||T[k][v].c>c)T[k][v]={rt,c};
  };
  for(const f of fin){add([f]);for(const a of THROWS){add([a,f]);for(const b of THROWS)add([a,b,f])}}
  if(dbl){tables.id=id;return tables.t=T}
  return tables[out]=T;
}
export function finishRoute(rem,left,out='double',dbl){const e=left>0&&table(out,dbl)[left][rem];return e?e.rt:null}

/* ---------- Moteur ---------- */
export const DEFAULT_RULES={legs:1,start:501,in:'straight',out:'double',tips:true,cricket:'standard',clockStart:'1',clockEnd:'bull',clockZone:'all',clockBonus:false};
function mkPlayer(p,c){
  const b={name:p.name,type:p.type,legs:0,last:null,hits:{},miss:0,s:{darts:0,legDarts:0}};
  if(c.game==='x01')Object.assign(b.s,{pts:0,f9d:0,f9p:0,t180:0,t140:0,t100:0,hi:0,coA:0,coH:0,hiCo:0,bestLeg:0,legTurns:0});
  else if(c.game==='cricket')b.s.marks=0;else if(c.game==='train')b.s.hits=0;else Object.assign(b.s,{hits:0,fins:[]});
  resetLeg(b,c);return b;
}
function resetLeg(p,c){
  p.s.legDarts=0;p.last=null;
  if(c.game==='x01'){p.score=c.start;p.open=c.in!=='double';p.s.legTurns=0}
  else if(c.game==='cricket'){p.marks=Object.fromEntries(CR.map(n=>[n,0]));p.points=0}
  else if(c.game==='train'){const n=new Set(c.zone.map(k=>+k.split('.')[0]));p.target=n.size>1?-1:n.has(25)?21:[...n][0]}
  else{p.target=c.clockStart==='bull'?0:1}
}
const mkTurn=st=>{const p=st.players[st.cur];return{darts:[],start:p.score??0,open:p.open,done:false,bust:false,checkout:false,pts:0}};
export function newState(cfg){
  if(cfg.game==='double')cfg={...cfg,game:'train',zone:[cfg.target+'.2']};   /* séance commencée avant la 6.30 */
  const c={...DEFAULT_RULES,...cfg},f=(c.first||0)%c.players.length;
  const st={c,players:c.players.map(p=>mkPlayer(p,c)),cur:f,starter:f,leg:1,legsPlayed:0,over:false,winner:-1,legWon:false};
  st.turn=mkTurn(st);return st;
}
function winLeg(st,p){p.legs++;st.legsPlayed++;st.turn.done=true;if(p.legs>=st.c.legs){st.over=true;st.winner=st.cur}else st.legWon=true}
function canOut1(r,out){return THROWS.some(t=>t.v===r&&outOk(t.m,out))}
export function applyDart(st,h){
  const p=st.players[st.cur],T=st.turn,c=st.c;if(T.done||st.over)return false;
  T.darts.push(h);p.s.darts++;p.s.legDarts++;
  if(h.n)(p.hits[h.n]??=[0,0,0])[h.m-1]++;else p.miss++;
  if(c.game==='x01')x01(st,p,T,h,c);else if(c.game==='cricket')cricket(st,p,h,c);else if(c.game==='train')train(st,p,h,c);else{if(Number.isInteger(h.at))p.target=h.at;clock(st,p,h,c);if(Number.isInteger(h.to)&&!st.over&&!st.legWon)p.target=h.to}   /* at, to : numéro remis juste par le joueur, avant ou après cette flèche */
  if(T.darts.length===3)T.done=true;
  if(T.done&&c.game==='x01')closeX01(st,p,T);
  return true;
}
function x01(st,p,T,h,c){
  if(!p.open){if(h.m===2)p.open=true;else return}
  if(canOut1(p.score,c.out))p.s.coA++;
  const a=p.score-h.v,dead=c.out==='straight'?a<0:a<0||a===1||(a===0&&!outOk(h.m,c.out));
  if(dead){p.score=T.start;p.open=T.open;T.bust=true;T.done=true}
  else{p.score=a;if(a===0){p.s.coH++;T.checkout=true;T.done=true}}
}
function closeX01(st,p,T){
  const s=p.s,pts=T.bust?0:T.start-p.score;T.pts=pts;p.last=T.bust?'Bust':pts;s.pts+=pts;
  if(s.legTurns++<3){s.f9d+=T.darts.length;s.f9p+=pts}
  if(pts===180)s.t180++;else if(pts>=140)s.t140++;else if(pts>=100)s.t100++;
  s.hi=Math.max(s.hi,pts);
  if(T.checkout){s.hiCo=Math.max(s.hiCo,T.start);s.bestLeg=s.bestLeg?Math.min(s.bestLeg,s.legDarts):s.legDarts;winLeg(st,p)}
}
function cricket(st,p,h,c){
  const o=st.players.filter(q=>q!==p);
  if(CR.includes(h.n))for(let k=0;k<h.m;k++){
    if(p.marks[h.n]<3){p.marks[h.n]++;p.s.marks++}
    else if(c.cricket!=='nopoints'&&o.some(q=>q.marks[h.n]<3)){
      p.s.marks++;st.turn.pts+=h.n;
      if(c.cricket==='cutthroat')for(const q of o){if(q.marks[h.n]<3)q.points+=h.n}else p.points+=h.n;
    }
  }
  const ahead=o.every(q=>c.cricket==='cutthroat'?p.points<=q.points:p.points>=q.points);
  if(ahead&&CR.every(n=>p.marks[n]>=3))winLeg(st,p);
}
/* Entraînement : cfg.zone = segments visés (« 20.3 » : triple 20, « 25.2 » : bull), cfg.n = nombre de flèches */
export const inZone=(c,h)=>!!h.n&&c.zone.includes(h.n+'.'+h.m);
/* Rangée toujours dans le même ordre : une zone, une seule écriture */
export const zoneOf=L=>[...new Set(L)].filter(k=>/^((1?[1-9]|10|20)\.[123]|25\.[12])$/.test(k)).sort((a,b)=>b.split('.')[0]-a.split('.')[0]||b.split('.')[1]-a.split('.')[1]);
/* Nom court : « T20 », « 20 » (tout le numéro), « T20 · T19 » */
export function zoneName(z,max=3){
  const L=[],by={};for(const k of z){const[n,m]=k.split('.').map(Number);(by[n]??=[]).push(m)}
  for(const n of Object.keys(by).map(Number).sort((a,b)=>b-a)){const M=by[n];if(n===25)L.push(...(M.length>1?['Bulle']:[M[0]===2?'Bull':'25']));else if(M.length===3)L.push(String(n));else for(const m of M)L.push(m===1?'S'+n:lab(n,m))}
  return L.length>max?L.slice(0,max).join(' · ')+' +'+(L.length-max):L.join(' · ');
}
function train(st,p,h,c){const ok=inZone(c,h);(st.turn.got??=[]).push(ok?1:0);if(ok)p.s.hits++}   /* sans limite : le joueur s'arrête quand il veut */
/* Cette volée peut-elle finir le match ? */
export function canWin(st){
  const p=st.players[st.cur],c=st.c;if(st.over||c.game==='train'||p.legs+1<c.legs)return false;
  if(c.game==='x01')return !!(p.open?finishRoute(p.score,3,c.out):p.score<=170);
  if(c.game==='cricket')return CR.reduce((s,n)=>s+3-Math.min(3,p.marks[n]),0)<=9;
  return(c.clockEnd==='20'?21:22)-p.target<=(c.clockBonus&&c.clockZone==='all'?9:3);
}
/* Clock : cible 0 = bull de départ, 21 = bull de fin. Raté : 0, on reste sur le même numéro. Tous segments : simple, double ou triple,
   tout le numéro compte et fait avancer de 1 (au choix, le double de 2 et le triple de 3). En doubles ou triples : seul ce segment compte, un numéro à la fois, et le bull est le centre rouge.
   turn.got : numéros gagnés par chaque flèche */
function clock(st,p,h,c){
  const last=c.clockEnd==='20'?20:21,z={double:2,triple:3}[c.clockZone],t=p.target,got=st.turn.got??=[];
  if(!(t===21||t===0?h.n===25&&(!z||h.m===2):h.n===t&&(!z||h.m===z))){got.push(0);return}
  p.s.hits++;
  if(t>=last){got.push(1);p.target=last+1;p.s.fins.push(p.s.legDarts);winLeg(st,p);return}
  p.target=Math.min(last,t+(c.clockBonus&&!z&&t?h.m:1));got.push(p.target-t);
}
export function nextTurn(st){
  if(st.over)return;
  if(st.legWon){st.legWon=false;st.leg++;st.starter=(st.starter+1)%st.players.length;st.cur=st.starter;st.players.forEach(p=>resetLeg(p,st.c))}
  else st.cur=(st.cur+1)%st.players.length;
  st.turn=mkTurn(st);
}
/* Volée complète : les flèches manquantes comptent comme ratées */
export function playVolley(st,darts){
  for(const d of darts)if(!applyDart(st,d))break;
  if(st.c.game==='train'){st.turn.done=true;return}   /* séance : seules les flèches jouées comptent */
  while(!st.turn.done&&!st.over)applyDart(st,{...MISS});
}
export function replay(cfg,log){
  const st=newState(cfg);
  for(const v of log){if(st.over)break;playVolley(st,v);nextTurn(st)}
  return st;
}
/* Aperçu : état après les flèches déjà posées, sans finir la volée */
export function preview(st,darts){const s=structuredClone(st);for(const d of darts)if(!applyDart(s,d))break;return s}
/* Nettoie une volée reçue du réseau ; null si elle est invalide */
export function cleanVolley(a){
  if(!Array.isArray(a)||a.length>3)return null;
  const out=[];
  for(const d of a){
    if(!d||typeof d!=='object')return null;
    const n=d.n,m=d.m;
    if(!(n===0&&m===0)&&!(Number.isInteger(n)&&n>=1&&n<=20&&[1,2,3].includes(m))&&!(n===25&&(m===1||m===2)))return null;
    const o={n,m,v:n*m};if(Number.isFinite(d.x)&&Number.isFinite(d.y)&&Math.hypot(d.x,d.y)<400){o.x=d.x;o.y=d.y}
    out.push(o);
  }
  return out;
}

/* ---------- IA : 5 niveaux ----------
   s : dispersion en mm, réglée pour la moyenne visée au 501 (avg) ; k : sens du jeu ; w : part d'humeur dans les choix */
export const LV=[null,{n:'Bot 1',avg:25,s:29.9,k:.2,w:.5},{n:'Bot 2',avg:40,s:19.05,k:.4,w:.36},{n:'Bot 3',avg:55,s:13.75,k:.6,w:.26},{n:'Bot 4',avg:72,s:9.95,k:.8,w:.19},{n:'Bot 5',avg:90,s:7.13,k:.95,w:.14}];
export const isAI=p=>/^ai[1-5]$/.test(p.type);
export const lvl=p=>+p.type[2];
function gauss(){let u=0;while(!u)u=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*Math.random())}
/* Forme du jour, qui évolue pendant le match : bons et mauvais passages */
export const newForm=()=>({day:Math.exp(gauss()*.09),run:0,leg:0,pref:{}});
function throwAt(t,L,form,vol){
  const p=aimPoint(t.n,t.m);
  let s=LV[L].s*form.day*Math.exp(form.run)*vol.q;
  if(Math.random()<[0,.07,.045,.028,.018,.01][L])s*=2.1;             /* flèche qui part */
  if(t.finish)s*=[0,1.12,1.09,1.06,1.04,1.02][L];                    /* pression au double */
  return hitAt(p.x+(vol.bx+gauss()*.93)*s,p.y+(vol.by+gauss()*1.02)*s);
}
function pickX01(st,L){
  const p=st.players[st.cur],c=st.c,left=3-st.turn.darts.length,T=table(c.out),rem=p.score;
  if(!p.open)return{n:20,m:2};
  if(T[left][rem]){const rt=T[left][rem].rt;return{...rt[0],finish:rt.length===1}}
  if(rem>180)return Math.random()<[0,.12,.1,.1,.08,.07][L]?{n:19,m:3}:{n:20,m:L===1&&Math.random()<.4?1:3};
  let best={n:20,m:3},bc=Infinity;
  for(const t of THROWS){
    const r=rem-t.v;if(r<2)continue;
    const k=left>1&&T[left-1][r]?T[left-1][r].c:T[3][r]?400+T[3][r].c:2000-r;
    if(k+setPen(t)*2<bc){bc=k+setPen(t)*2;best=t}
  }
  return L===1&&best.m===3&&Math.random()<.4?{n:best.n,m:1}:best;
}
/* Cricket : chaque numéro reçoit un intérêt selon la partie (fermer, se défendre, marquer), plus les goûts du joueur
   pour cette manche et une part d'humeur. Un bon joueur lit mieux l'adversaire ; aucun ne suit l'ordre à la lettre. */
function pickCricket(st,L,mem,form){
  const me=st.players[st.cur],o=st.players.filter(q=>q!==me),cut=st.c.cricket==='cutthroat',pts=st.c.cricket!=='nopoints',R=Math.random,{k,w}=LV[L];
  if(form.leg!==st.leg){form.leg=st.leg;form.pref=Object.fromEntries(CR.map(n=>[n,gauss()*.24]))}
  const lead=!o.length||!pts?0:cut?Math.min(...o.map(q=>q.points))-me.points:me.points-Math.max(...o.map(q=>q.points));
  const open=CR.filter(n=>me.marks[n]<3),late=1-open.length/7;
  const whim=R()<[0,.2,.14,.1,.07,.05][L]?3:1;let best=null,bv=-Infinity;   /* parfois, un coup de tête */
  CR.forEach((n,i)=>{
    const m=me.marks[n],shut=o.some(q=>q.marks[n]>=3),live=pts&&o.some(q=>q.marks[n]<3);let v;
    if(m<3){
      v=1-i*.1+m*.22;
      if(pts&&shut)v+=k*n/20*(.45+Math.min(.6,Math.max(0,-lead)/90));      /* il marque ici : fermer la porte */
      else if(o.some(q=>q.marks[n]===2))v+=k*.25;                            /* course au numéro */
      if(lead<0&&n===25)v-=k*.2;
    }else if(live){
      v=lead<0?.85+k*Math.min(.7,-lead/60)+late*.8:lead<n*2?.55+k*.15:.45-k*.7;  /* derrière : marquer ; large avance : fermer */
      v+=n/50;if(o.every(q=>q.marks[n]===2))v-=k*.1;
      if(!open.length)v+=3;
    }else return;
    v+=(form.pref[n]||0)*(m<3?1:.4)+gauss()*w*whim+(mem.t===n?.35:0);
    if(v>bv){bv=v;best=n}
  });
  const n=best??20;mem.t=n;
  if(n===25)return{n,m:2};
  return{n,m:R()<[0,.5,.75,.9,.96,.98][L]-(me.marks[n]===2&&lead>=0?.25:0)?3:1};
}
/* Clock : tenter le triple pour avancer plus vite, ou assurer, selon le niveau et l'instant */
function pickClock(p,c,L){
  const t=p.target;if(t===0||t===21)return{n:25,m:2};
  const z={double:2,triple:3}[c.clockZone];if(z)return{n:t,m:z};
  if(!c.clockBonus)return{n:t,m:1};
  const q=[0,.15,.35,.55,.75,.88][L],r=Math.random();
  return{n:t,m:r<q?3:r<q+.05?2:1};
}
export function aiVolley(st,form=newForm()){
  const s=structuredClone(st),L=lvl(st.players[st.cur]),out=[],mem={};
  form.run=form.run*.8+gauss()*.05;
  const vol={q:Math.exp(gauss()*.12)*(st.c.game==='cricket'?1.15:1),   /* changer de cible coûte un peu de précision */
    bx:gauss()*.36,by:gauss()*.36};
  while(!s.turn.done){
    const p=s.players[s.cur],g=s.c.game;
    const t=g==='x01'?pickX01(s,L):g==='cricket'?pickCricket(s,L,mem,form):pickClock(p,s.c,L);
    const h=throwAt(t,L,form,vol);out.push(h);applyDart(s,h);
  }
  return out;
}
