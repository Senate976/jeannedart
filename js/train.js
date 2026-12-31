/* Entraînement : on touche la cible pour choisir un segment, un numéro entier ou plusieurs (une zone).
   Chaque zone garde ses propres chiffres et son propre nuage de points. */
import{ORDER,hitAt,aimPoint,inZone,zoneOf,zoneName}from'./core.js';
const CLOUD=300,SEANCES=120,$=s=>document.querySelector(s);
export const blankZone=()=>({d:[],n:0,k:0,run:0,s:[]});
/* Une séance terminée : renvoie la fiche de la zone mise à jour */
export function addSession(z,c,log,when=Date.now()){
  const o=structuredClone(z||blankZone()),L=log.flat();let k=0,r=0;
  for(const h of L){const ok=inZone(c,h);if(ok){k++;r++;o.run=Math.max(o.run,r)}else r=0;if(Number.isFinite(h.x)&&Number.isFinite(h.y)&&!h.est)o.d.push([Math.round(h.x),Math.round(h.y),ok?1:0])}
  o.d=o.d.slice(-CLOUD);o.n+=L.length;o.k+=k;o.s=[...o.s,[when,k,L.length]].slice(-SEANCES);return o;
}
/* Écart moyen au centre visé, en mm. Seulement pour une visée unique et assez de flèches */
export function drift(zone,d){
  const N=new Set(zone.map(k=>k.split('.')[0]));if(N.size!==1||d.length<9)return null;
  const n=+[...N][0],m=zone.length===1?+zone[0].split('.')[1]:zone.length===3?1:Math.max(...zone.map(k=>+k.split('.')[1])),c=aimPoint(n,m),q=i=>{const L=d.map(p=>p[i]).sort((a,b)=>a-b);return L[L.length>>1]},x=q(0)-c.x,y=q(1)-c.y,r=Math.hypot(x,y);
  return{x,y,mm:Math.round(r),l:r<4?'Centré':Math.abs(x)>Math.abs(y)?(x>0?'Trop à droite':'Trop à gauche'):y>0?'Trop bas':'Trop haut'};
}
/* Cadre serré autour de la zone et de ses flèches (sans les plus égarées) : le nuage se lit d'un coup d'œil */
export function frame(zone,d){
  let X=[],Y=[];for(const k of zone){const[n,m]=k.split('.').map(Number);if(n===25){X.push(-16,16);Y.push(-16,16);continue}const i=ORDER.indexOf(n)*18;for(const r of m===3?[99,107]:m===2?[162,170]:[16,162])for(const a of[i-9,i,i+9]){X.push(r*Math.sin(a*Math.PI/180));Y.push(-r*Math.cos(a*Math.PI/180))}}
  if(!X.length)return[-200,-200,400];const cut=(L,q)=>{L=[...L].sort((a,b)=>a-b);return L[Math.min(L.length-1,Math.floor(L.length*q))]},e=(Z,i)=>d.length>4?[Math.min(...Z,cut(d.map(p=>p[i]),.04)),Math.max(...Z,cut(d.map(p=>p[i]),.96))]:[Math.min(...Z),Math.max(...Z)],[x0,x1]=e(X,0),[y0,y1]=e(Y,1),s=Math.min(400,Math.max(100,Math.max(x1-x0,y1-y0)+30)),at=c=>Math.max(-200,Math.min(200-s,c-s/2));
  return[at((x0+x1)/2),at((y0+y1)/2),s];
}
export function training(app){
  const{esc,ic,setup,keep,stats,key,cloudSVG,zoom}=app;let who=null;
  const zone=()=>setup.tz=zoneOf(setup.tz||['20.3']);
  const names=()=>{const L=[(setup.players[0]?.type==='human'&&setup.players[0].name||setup.me||'').trim(),...Object.values(stats().players).map(a=>a.name)].filter(Boolean),K=new Set();return L.filter(n=>!K.has(key(n))&&K.add(key(n)))};
  const pc=(a,b)=>b?Math.round(a/b*100)+' %':'–',day=t=>new Date(t).toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
  function curve(S){
    /* un point par séance ; au-delà de 20, les 20 dernières */
    const P=S.slice(-20).map(([t,k,n])=>({t,v:k/n*100}));if(P.length<2)return'';const W=320,H=96,lo=Math.min(...P.map(p=>p.v)),hi=Math.max(...P.map(p=>p.v)),sp=Math.max(hi-lo,8),mid=(hi+lo)/2,x=i=>8+i*(W-16)/(P.length-1),y=v=>H/2-(v-mid)/sp*(H-28),d=Math.round(P.at(-1).v)-Math.round(P[0].v);
    return`<div class="card prog tc"><h2>Progression</h2><div class="ph"><b>${Math.round(P.at(-1).v)} %</b><span>${d>0?'+':d<0?'−':''}${Math.abs(d)} pts</span></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${P.map(p=>day(p.t)+' : '+Math.round(p.v)+' %').join(', ')}"><path d="M0 ${H-.5}H${W}"/><polyline points="${P.map((p,i)=>x(i).toFixed(1)+','+y(p.v).toFixed(1)).join(' ')}"/><circle cx="${x(P.length-1)}" cy="${y(P.at(-1).v).toFixed(1)}" r="5"/></svg><div class="pf"><span>${day(P[0].t)}</span><span>${day(P.at(-1).t)}</span></div></div>`;
  }
  function render(){
    const L=names();if(!L.some(n=>key(n)===who))who=L.length?key(L[0]):null;const Z=stats().players[who]?.zones||{},z=zone(),k=z.join(','),q=Z[k]||blankZone(),g=drift(z,q.d);
    $('#trP').innerHTML=L.length>1?L.map(n=>`<button data-w="${esc(key(n))}" class="${key(n)===who?'on':''}">${esc(n)}</button>`).join(''):'';
    const mine=Object.entries(Z).sort((a,b)=>b[1].s.at(-1)[0]-a[1].s.at(-1)[0]).slice(0,8);
    const flc=`<div class="blk" id="trC" role="group" aria-label="Nombre de flèches">${[30,60,90].map(n=>`<button data-n="${n}" class="${n===num()?'on':''}" aria-pressed="${n===num()}">${n}</button>`).join('')}</div>`;
    $('#trB').innerHTML=(mine.length?`<div class="chips" id="trZ">${mine.map(([n])=>`<button data-z="${n}" class="${n===k?'on':''}">${zoneName(n.split(','))}</button>`).join('')}</div>`:'')
      +`<div class="card"><h2 id="trN">${z.length?zoneName(z):'Touche la cible'}${z.length?`<button class="rb" id="trX" aria-label="Effacer le choix">${ic('x')}</button>`:''}</h2><svg id="trS" viewBox="-200 -200 400 400" class="heat" role="img" aria-label="Touche les segments à travailler. ${z.length?'Choisi : '+zoneName(z,9):''}">${cloudSVG(z,[])}</svg></div>`
      +flc+(q.n?`<div class="card"><h2>Tes flèches<small>${q.n}</small></h2>${zoom(z,q.d)}<div class="tiles">${[[pc(q.k,q.n),'Réussite'],[q.run,'D’affilée'],g?[g.mm<4?'–':(g.mm/10).toFixed(1).replace('.',',')+' cm',g.l]:[q.n,'Flèches']].map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('')}</div></div>`:'')+curve(q.s);
    $('#trG').disabled=!z.length;
  }
  const num=()=>[30,60,90].includes(setup.tn)?setup.tn:30;
  $('#trB').onclick=e=>{
    const b=e.target.closest('[data-z],[data-n],#trX');if(b){if(b.id)setup.tz=['0'];else if(b.dataset.z)setup.tz=b.dataset.z.split(',');else setup.tn=+b.dataset.n;keep();return render()}
    const s=e.target.closest('#trS');if(!s)return;const r=s.getBoundingClientRect(),u=400/r.width,x=(e.clientX-r.left)*u-200,y=(e.clientY-r.top)*u-200,R=Math.hypot(x,y),z=zone();let K;
    /* sur le chiffre : le numéro entier */
    if(R>172){const n=hitAt(x/R*134,y/R*134).n;K=[1,2,3].map(m=>n+'.'+m)}else{const h=hitAt(x,y);K=[h.n+'.'+h.m]}
    const all=K.every(k=>z.includes(k));setup.tz=all?z.filter(k=>!K.includes(k)):[...z,...K];if(!setup.tz.length)setup.tz=['0'];keep();render()};
  $('#trP').onclick=e=>{const b=e.target.closest('[data-w]');if(b){who=b.dataset.w;render()}};
  $('#trG').onclick=()=>{const z=zone();if(z.length)app.start({name:names().find(n=>key(n)===who)||'Joueur 1',zone:z,n:num()})};
  return{render,open(k,z){who=k;setup.tz=z;keep();app.show('train');render()}};
}
