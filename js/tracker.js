/* Suivi en direct : 1) carte grossière à chaque image (mouvement), 2) recalage de la cible, 3) réseaux « pointe » avant / après */
import{Tracker as Fast,CORNERS,cameraFoot,project}from'./vision.js';
import{realign,rectify,steady,sharp,mul,inv}from'./locate.js';
import{measure}from'./grid.js';
import{blankBoard}from'./blank.js';
import{hitAt as hit0}from'./core.js';
const N1=304,H1=228,N2=96,H2=24;
/* Entrée 8 x n x n : après (BVR), avant (BVR), direction apparente d'une flèche */
function pack(a,b,F,n,half,cx=0,cy=0){
  const m=n*n,o=new Float32Array(8*m),s=2*half/n,z=Math.max(200,F.z),cl=v=>v<-3?-3:v>3?3:v;
  for(let i=0;i<m;i++){for(let c=0;c<3;c++){o[c*m+i]=Math.max(0,a[i*3+2-c])/255;o[(3+c)*m+i]=Math.max(0,b[i*3+2-c])/255}
    const x=i%n,y=(i-x)/n;o[6*m+i]=cl(((x+.5)*s-half+cx-F.x)/z);o[7*m+i]=cl(((y+.5)*s-half+cy-F.y)/z)}
  return o;
}
/* Vote : le réseau relit la même vue tournée ou en miroir (k : 0-3 quarts de tour, +4 miroir), les avis sont moyennés */
function turned(run,name,x,n,ks,memo){
  const m=n*n,G=n/2,g=G*G,L=new Float32Array(g+1),O=new Float32Array(2*g),W=new Float32Array(g);
  const M=k=>{let a=1,b=0,c=0,d=1;for(let i=0;i<(k&3);i++)[a,b,c,d]=[-c,-d,a,b];return k>3?[-a,b,-c,d]:[a,b,c,d]};   /* source = M · destination */
  return Promise.all(ks.map(k=>{if(memo?.[k])return[k,memo[k]];
    const[a,b,c,d]=M(k),y=new Float32Array(8*m),h=(n-1)/2;
    for(let i=0;i<m;i++){const u=i%n-h,v=(i/n|0)-h,j=Math.round(a*u+b*v+h)+n*Math.round(c*u+d*v+h);for(let q=0;q<6;q++)y[q*m+i]=x[q*m+j];const X=x[6*m+j],Y=x[7*m+j];y[6*m+i]=a*X+c*Y;y[7*m+i]=b*X+d*Y}
    return run(name,y,n).then(r=>{if(memo)memo[k]=r;return[k,r]})})).then(R=>{for(const[k,{logits:l,off:o}]of R){const[a,b,c,d]=M(k);let mx=-1e9;for(const z of l)if(z>mx)mx=z;let S=0;for(const z of l)S+=Math.exp(z-mx);S=Math.log(S)+mx;
    const e=(G-1)/2;for(let i=0;i<g;i++){const u=i%G-e,v=(i/G|0)-e,j=Math.round(a*u+b*v+e)+G*Math.round(c*u+d*v+e),w=Math.exp(l[i]-S)+1e-9;L[j]+=(l[i]-S)/ks.length;W[j]+=w;O[j]+=w*(a*o[i]+b*o[g+i]);O[g+j]+=w*(c*o[i]+d*o[g+i])}
    L[g]+=(l[g]-S)/ks.length;
  }for(let i=0;i<g;i++){O[i]/=W[i];O[g+i]/=W[i]}return{logits:L,off:O}});
}
export const QUICK={a:[0],b:[0,2,5,7]},REV={a:[0],b:[0],lean:true},DEEP={quick:false,a:[0,2,5,7],b:[0,1,2,3,4,5,6,7]},MID={a:[0,5],b:[0,2,5,7]};
/* Moyenne de plusieurs images calmes : efface le bruit de la caméra, garde les détails fins */
function mean(L){const n=L.length;if(n<2)return L[0];const o=new Uint8ClampedArray(L[0].data.length),[a,b,c,d]=L.map(q=>q.data),Z=o.length;
  if(n===2)for(let i=0;i<Z;i++)o[i]=a[i]+b[i]+1>>1;else if(n===3)for(let i=0;i<Z;i++)o[i]=(a[i]+b[i]+c[i]+1)/3|0;else for(let i=0;i<Z;i++)o[i]=a[i]+b[i]+c[i]+d[i]+2>>2;
  return{data:o,width:L[0].width,height:L[0].height}}
const shiftH=(H,x,y)=>[H[0],H[1],H[0]*x+H[1]*y+H[2],H[3],H[4],H[3]*x+H[4]*y+H[5],H[6],H[7],H[6]*x+H[7]*y+H[8]];
/* Probabilité de chaque case -> {x,y,none,p par score} */
function read({logits:l,off:o},n,half,cx,cy,prior,hitAt){
  const G=n/2,m=G*G,s=2*half/G;let mx=-1e9;const v=new Float32Array(m+1);for(let i=0;i<=m;i++){v[i]=l[i]+(prior&&i<m?prior(((i%G)+.5)*s-half+cx,((i/G|0)+.5)*s-half+cy):0);if(v[i]>mx)mx=v[i]}
  let S=0;for(let i=0;i<=m;i++)S+=v[i]=Math.exp(v[i]-mx);let k=0;for(let i=1;i<m;i++)if(v[i]>v[k])k=i;
  const at=i=>[((i%G)+.5+o[i])*s-half+cx,((i/G|0)+.5+o[m+i])*s-half+cy],[x,y]=at(k),bag=new Map(),top={};
  for(let i=0;i<m;i++)if(v[i]/S>.002){const h=hitAt(...at(i)),q=h.n+'x'+h.m;bag.set(q,(bag.get(q)||0)+v[i]/S);if(!(top[q]?.v>v[i]))top[q]={v:v[i],p:at(i)}}
  /* pics distincts, poids = masse autour */
  const cand=[],w=v.slice(0,m),more=[];if(!prior)for(let t=0;t<8;t++){let b=0;for(let i=1;i<m;i++)if(w[i]>w[b])b=i;const p=at(b),X=b%G,Y=b/G|0;let q=0;for(let j=Math.max(0,Y-3);j<=Math.min(G-1,Y+3);j++)for(let i=Math.max(0,X-3);i<=Math.min(G-1,X+3);i++)if((i-X)**2+(j-Y)**2<9){q+=w[j*G+i];w[j*G+i]=0}
    if(t&&q/S<.005)break;(more.length||cand.length>2||t&&q/S<.04?more:cand).push({p,w:q/S})}
  return{x,y,none:v[m]/S,bag,top,cand,more,peak:v[k]/S};
}
/* Lumière : lampe allumée, nuage, réglage automatique de l'appareil. Les deux images sont ramenées au même éclairage avant la lecture
   (la plus sombre est éclaircie, comme le ferait l'appareil), et une image trop sombre est relevée. a, b : vues redressées après / avant -> [gains après, gains avant] ou null */
export function light(a,b){
  const g=[];let dim=0;for(let k=0;k<3;k++){const q=[],l=[];for(let i=k;i<a.length;i+=21){const u=a[i],v=b[i];if(u<0||v<0)continue;l.push(Math.max(u,v));if(u>10&&v>10&&u<246&&v<246)q.push((v+2)/(u+2))}
    if(q.length<300)return null;const Q=Float32Array.from(q).sort(),l2=Float32Array.from(l).sort();g[k]=Q[Q.length>>1];dim=Math.max(dim,l2[l2.length*.85|0])}
  const m=dim<115?Math.min(3.2,150/dim):1,d=Math.max(...g.map(v=>Math.abs(Math.log(v))));if(d<.07&&m===1)return null;
  return[g.map(v=>m*(d<.07?1:Math.max(1,v))),g.map(v=>m*(d<.07?1:Math.max(1,1/v)))];
}
/* pile au centre et lue sans netteté : ce sont les anneaux de la bulle, pas une pointe */
const bulls=r=>r.x!=null&&Math.hypot(r.x,r.y)<4&&r.none+(r.b?.none??1)>.1;
const lit=(a,g)=>{if(g)for(let i=0;i<a.length;i++)if(a[i]>0)a[i]=Math.min(255,a[i]*g[i%3]);return a};
const ARM=1000,AL=.64,SURE=.6,CLEAR=.85,BIG=1600,DOUBT=.15;
/* Où regarder : la plus petite fenêtre (nombre de points, 1,5 mm chacun) qui contient tout ce qui a changé, avec une marge pour la pointe, souvent trop fine pour se voir dans la carte grossière. Lue seule, trois fois plus vite, au même détail. null : toute la cible (changement trop petit, flèche presque cachée : tous les indices comptent) */
const SPAN=[176,224],ROOM=27,mass=m=>{let n=0;if(m)for(let i=0;i<m.length;i++)n+=m[i]?1:0;return{n,m}};
export function zone(D){
  if(!D||!(D.n>=50)||D.m.length<22500)return null;const m=D.m;let x0=150,y0=150,x1=-1,y1=-1;for(let i=0;i<22500;i++)if(m[i]){const x=i%150,y=i/150|0;if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  const a=x0*3.04-H1-ROOM,b=(x1+1)*3.04-H1+ROOM,c=y0*3.04-H1-ROOM,d=(y1+1)*3.04-H1+ROOM,A=Math.max(a,-H1),B=Math.min(b,H1),C=Math.max(c,-H1),E=Math.min(d,H1),n=SPAN.find(n=>n*1.5>=Math.max(B-A,E-C));
  if(!n)return null;const h=n*.75,fit=v=>Math.max(-H1+h,Math.min(H1-h,v));return{n,h,cx:fit((A+B)/2),cy:fit((C+E)/2)}}
/* before {im,H} et image après -> {x,y,conf,none,H,move} */
let whole=false;   /* la lecture par zone a échoué (modèle ancien encore en mémoire) : toute la cible, toujours */
export async function locate(before,after,run,full,vote=QUICK,grid=null,win=null){
  if(win&&!whole)try{return await seek(before,after,run,full,vote,grid,win)}catch{whole=true}
  return seek(before,after,run,full,vote,grid,null)}
async function seek(before,after,run,full,vote,grid,win){
  const fix=grid?.fix||((x,y)=>[x,y]),hitAt=(x,y)=>hit0(...fix(x,y));   /* score lu sur les vrais fils */
  const r=realign(before.im,after,before.H);if(!r)return null;
  const F=cameraFoot(r.H,full.W,full.H,full.W/2-full.x,full.H/2-full.y);
  const w=win||{n:N1,h:H1,cx:0,cy:0},cut=H=>win?shiftH(H,w.cx,w.cy):H,a=rectify(after,cut(r.H),w.n,w.h),b=rectify(before.im,cut(before.H),w.n,w.h),Z=win?light(rectify(after,r.H,76,H1),rectify(before.im,before.H,76,H1)):light(a,b),za=Z?.[0],zb=Z?.[1],A=read(await turned(run,'tip',pack(lit(a,za),lit(b,zb),F,w.n,w.h,w.cx,w.cy),w.n,vote.a),w.n,w.h,w.cx,w.cy,null,hitAt);
  if(win&&A.none>.25&&A.none<.9)return locate(before,after,run,full,vote,grid);
  if(A.none>.6)return{none:A.none,guess:fix(...(A.cand[0]?.p||[A.x,A.y])),H:r.H,move:r.move};
  /* plusieurs positions possibles (flèches serrées, corps, ailette) : chacune est vue de près, la plus crédible gagne */
  const packs=new Map(),near=async(cx,cy,ks=vote.b)=>{const id=cx+','+cy;let q=packs.get(id);if(!q)packs.set(id,q={m:{},x:pack(lit(rectify(after,shiftH(r.H,cx,cy),N2,H2),za),lit(rectify(before.im,shiftH(before.H,cx,cy),N2,H2),zb),F,N2,H2,cx,cy)});const B=read(await turned(run,'fine',q.x,N2,ks,q.m),N2,H2,cx,cy,(x,y)=>-((x-cx)**2+(y-cy)**2)/(2*9**2),hitAt);B.c=[cx,cy];return B};
  /* une seule pointe possible, vue nettement du premier coup et loin des fils : inutile de demander d'autres avis (rapide, et le téléphone reste froid) */
  if(vote.quick!==false&&A.none<.02&&A.cand[0].w>.88){const B=await near(...A.cand[0].p,[0]),h=hitAt(B.x,B.y),p=B.bag.get(h.n+'x'+h.m)||0;if(B.none<.01&&p>.93&&Math.hypot(B.x-A.x,B.y-A.y)<5){const[X,Y]=fix(B.x,B.y),conf=p*Math.min(1,Math.max(A.peak,A.cand[0].w/3)*6);if(conf>.9){globalThis.__solo=(globalThis.__solo||0)+1;return{x:X,y:Y,alt:[],conf,sure:true,none:A.none,H:r.H,move:r.move,a:A,b:B}}}}
  /* un seul avis suffit pour écarter une place où il n'y a visiblement pas de pointe */
  const C=[],mark=(q,B)=>.47*Math.log(q.w+1e-3)+AL*Math.min(8,Math.log((1-B.none+1e-6)/(B.none+1e-6))),look=async q=>{const c={q,B:await near(...q.p,vote.b.slice(0,1))};c.s=mark(q,c.B);C.push(c);return c},mg=.7,votes=async c=>{if(vote.b.length>1&&c.B.none<.5){c.B=await near(...c.q.p);c.s=mark(c.q,c.B)}};
  await Promise.all(A.cand.map(look));
  /* les autres avis ne sont demandés que pour les places encore dans la course */
  {const top=Math.max(...C.map(c=>c.s));await Promise.all(C.filter(c=>c.s>top-mg).map(votes))}
  /* aucune n'a l'air d'une pointe (coin d'ailette, corps) : on regarde aussi les endroits moins probables */
  if(!C.some(c=>c.B.none<.1))for(const q of vote.lean||A.none>.4&&!C.some(c=>c.B.none<.4)?[]:A.more){const top=Math.max(...C.map(c=>c.s)),c=await look(q);if(c.s>top-mg)await votes(c);if(c.B.none<.02)break}
  C.sort((a,b)=>b.s-a.s);const B=C[0].B;if(win&&A.none+B.none>.2)return locate(before,after,run,full,vote,grid);   /* au moindre doute, toute la cible est relue */
  const same=(a,b)=>{const p=hitAt(a.x,a.y),q=hitAt(b.x,b.y);return p.n===q.n&&p.m===q.m},sure2=C[1]&&!same(B,C[1].B)?1/(1+Math.exp(C[1].s-C[0].s)):1;
  const P=B.none>.5?A:B,h=hitAt(P.x,P.y),conf=(P.bag.get(h.n+'x'+h.m)||0)*(P===A?.7:sure2)*Math.min(1,Math.max(A.peak,A.cand[0].w/3)*6);
  if(P===B&&sure2<.93)for(const[q,p]of C[1].B.bag){B.bag.set(q,Math.max(B.bag.get(q)||0,p*(1-sure2)));B.top[q]??=C[1].B.top[q]}
  /* autres scores plausibles, du plus au moins probable */
  const alt=[...P.bag].filter(([q,p])=>q!==h.n+'x'+h.m&&p>.02).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([q])=>fix(...P.top[q].p));
  const[X,Y]=fix(P.x,P.y);return{x:X,y:Y,alt,conf,sure:conf>SURE,none:A.none,H:r.H,move:r.move,a:A,b:B};
}
/* Des flèches sont-elles déjà plantées ? Une seule image suffit : elle est comparée à la cible vide reconstruite. Ne répond oui que si une pointe se lit nettement ET qu'un corps de flèche la suit */
export async function occupied(im,H,run,full){
  const B=blankBoard(im,H),f={W:full.W*B.k,H:full.H*B.k,x:full.x*B.k,y:full.y*B.k},z=r=>r?.x==null?2:r.none+(r.b?.none??1);
  if(!(z(await locate({im:B.blank,H:B.H},B.im,run,f,QUICK))<.3))return false;const r=await locate({im:B.blank,H:B.H},B.im,run,f,DEEP);if(!(z(r)<.15))return false;
  const T=new Fast(CORNERS.map(c=>project(B.H,...c)),B.im.width,B.im.height,{},f),M=T.changed(T.coarse(B.im.data),T.mkRef(T.coarse(B.blank.data)),14).m,F=cameraFoot(B.H,f.W,f.H,f.W/2-f.x,f.H/2-f.y),ux=r.x-F.x,uy=r.y-F.y,l=Math.hypot(ux,uy);let k=0;
  for(let i=0;i<22500;i++)if(M[i]){const x=i%150*3.04-228-r.x,y=(i/150|0)*3.04-228-r.y,a=(x*ux+y*uy)/l;if(Math.abs(x*uy-y*ux)/l<7&&a>5&&a<75)k++}
  return k>=12}
/* Détails fins entre deux images calmes et moyennées : une flèche presque cachée derrière une autre ne change que quelques pixels. Plus gros amas, sur 64 */
const FA=new WeakMap();
function fine(a,HA,b,HB){
  const k=FA.get(a),A=k?.H===HA?k.A:rectify(a,HA,N1,H1),B=rectify(b,HB,N1,H1),m=FA.set(a,{H:HA,A})&&new Uint8Array(N1*N1);for(let i=0,p=0;i<m.length;i++,p+=3)if(A[p]>=0&&B[p]>=0&&Math.abs(A[p]-B[p])+Math.abs(A[p+1]-B[p+1])+Math.abs(A[p+2]-B[p+2])>45)m[i]=1;
  let best=0;for(let y=0;y<N1;y+=4)for(let x=0;x<N1;x+=4){let c=0;for(let j=y;j<Math.min(N1,y+8);j++)for(let i=x;i<Math.min(N1,x+8);i++)c+=m[j*N1+i];if(c>best)best=c}
  return best}
/* Une image à la fois (feed est asynchrone) ; on.dart / on.fix / on.cleared / on.state */
export class Live{
  /* hand : sens du 20 choisi à la main par le joueur, on n'y touche pas */
  constructor(H,W,h,on,full,run,cal,hand=false){Object.assign(this,{W,h,on,full,run,cal,hand});this.fast=new Fast(CORNERS.map(c=>project(H,...c)),W,h,{},full);this.H=H;this.id=0;this.reset()}
  get darts(){return this.list}
  reset(){this.big1=-1e9;this.unk=true;this.unkT=0;this.was=this.sw=this.swK=this.stK=null;this.past=[];this.swT=0;this.bg=this.got=null;this.good=null;this.void=0;this.ref=null;this.empty=null;this.marks=new Map();this.olds=new Map();this.refs=new Map();this.pool=[];this.list=[];this.hist=[];this.warm=0;this.seen=0;this.n=0;this.fix=null;this.busy=-1e9;this.big=0;this.last=-1e9;this.wait=0;this.ep=this.drop=null;this.still=0;this.done=0;this.lost=this.vague=false;this.move=this.arm=this.clr=-1e9;this.off=0;this.set('init')}
  /* Départ immédiat : l'image prise à l'instant où le joueur valide le cadrage montre la cible vide. Tout ce qui se plante ensuite est vu, même la première seconde */
  seed(im,t,fine){const c=this.fast.coarse(im.data);this.c=c;this.snap(im,c,t);this.empty=this.good=this.base=this.ref;if(!this.grid)try{this.grid=measure(im,this.H)}catch{}/* recalage fin sur l'image de départ : sans lui, la lecture perd en précision. fine : l'écran de cadrage vient de le faire sur cette image, le refaire occuperait le téléphone pendant la première volée */this.chk=fine&&!this.hand?1/0:t+2500;if(!fine||this.hand)this.later(im,t);this.prev=null;this.set('ready')}
  /* Volée validée : dès que la main est passée, la cible est considérée comme vidée, même si une flèche était cachée */
  over(){if(!this.list.length)return this.on.cleared?.();this.done=1;this.void=0}
  /* Les flèches comptées sont-elles encore plantées ? Leur place est comparée à la cible vide, le reste de la cible sert de témoin (lumière, léger décalage). 1 : oui, 0 : non, .5 : on ne sait pas */
  there(c){
    if(!this.empty)return .5;const D=this.fast.changed(c,this.empty.m),U=new Uint8Array(22500);let best=0,o=0,on=0;
    for(const d of this.list){const m=this.marks.get(d.id);if(!m)continue;let a=0,u=0;for(let i=0;i<22500;i++)if(m[i]){U[i]=1;u++;a+=D.m[i]?1:0}if(u)best=Math.max(best,a/u)}
    for(let i=0;i<22500;i++)if(!U[i]){on++;o+=D.m[i]?1:0}o/=on;this.th=[best,o];
    return best<.12+o?0:best>.45+2*o&&o<.08?1:.5;
  }
  /* Avant de déclarer la cible vide : une flèche pâle sur fond pâle change si peu l'image qu'elle semble déjà partie. À sa place, le moindre reste est relu par le réseau */
  async planted(im,c,t){
    if(!this.empty||!this.list.length)return false;if(this.stl&&t-this.stl.t<300)return this.stl.v;
    let v=false;{const r=await locate(this.empty,im,this.run,this.full,QUICK,this.grid);v=!!r&&r.x!=null&&r.none+(r.b?.none??1)<.3&&Math.hypot(r.x,r.y)<200}
    this.stl={t,v};return v}
  clear(im,c,t){this.set0(im,this.empty);c=this.fast.coarse(im.data);if(this.list.length){/* vide prouvé : toute l'image est redevenue celle de la cible vide. Sinon un bras peut encore cacher une flèche, qui réapparaîtra */this.was=this.there(c)===0&&this.th[1]<.008?null:{L:this.list,t}}this.past=this.list;this.sw=this.swK=null;this.list=[];this.fix=null;this.cand=null;this.forget();this.ep=this.drop=null;this.odd=0;this.done=0;this.lost=this.vague=false;const e0=this.empty;this.snap(im,c,t);this.empty=this.ref;if(!this.was)this.good=this.ref;else this.good??=e0;this.unk=false;this.prev=null;this.chk=t-(this.calT??-1e9)>90000?t+1500:1/0;this.off=0;this.clr=t;this.set('ready');this.on.cleared?.()}
  /* Part des flèches comptées dont la place a changé depuis qu'elles sont plantées */
  taken(D){let k=0;for(const d of this.list){const m=this.marks.get(d.id);let a=0,u=0;if(m)for(let i=0;i<m.length;i++)if(m[i]){u++;a+=D.m[i]}if(a>u*.3)k++}return k/this.list.length}
  /* Flèche comptée la moins présente : 1 toutes plantées, 0 une a disparu (l'image est redevenue celle d'avant elle) */
  held(c,one){let w=1;for(const d of one?[one]:this.list){const m=this.marks.get(d.id),o=this.olds.get(d.id);if(!m||!o)continue;const D=this.fast.changed(c,o);let a=0,u=0;for(let i=0;i<m.length;i++)if(m[i]){u++;a+=D.m[i]}if(u>11)w=Math.min(w,a/u)}return w}   /* trop fine : ne prouve rien */
  set(s){if(this.state!==s){this.state=s;this.on.state?.(s)}}
  aim(H){this.H=H;this.fast.setPts(CORNERS.map(c=>project(H,...c)))}
  /* même cible vide, sans le moindre reste compact */
  safe(c,g){const D=this.fast.changed(c,g.m,12);return D.n<700&&this.spot(D)<14}
  snap(im,c,t){this.pool=[];this.ref={im,H:this.H,c,m:this.fast.mkRef(c),t}}
  /* Moyenne des dernières images calmes : seulement celles prises exactement au même endroit, sinon la moyenne serait floue */
  avg(){const L=this.pool,z=L.at(-1),at=H=>CORNERS.map(c=>project(H,...c)),b=at(z.H);return mean(L.filter(q=>q===z||q.H===z.H||at(q.H).every((p,i)=>Math.hypot(p[0]-b[i][0],p[1]-b[i][1])<.5)).map(q=>q.im))}
  /* Calage exact de cette image par rapport à la référence, même si le décalage est trop petit pour se voir */
  set0(im,ref=this.ref){
    let H=this.H,z=ref&&steady(ref,im,H);if(z)H=z.H;
    /* ancrage : l'image où les fils ont été mesurés. Sans lui, de minuscules erreurs s'ajoutent d'image en image et finissent par changer de case */
    if(this.base&&this.base!==ref){const b=steady(this.base,im,H);if(b&&(b.move<4||!ref))H=b.H;else if(!z)return}else if(!z)return;
    this.aim(H)}
  diff(c,r){const d=this.fast.changed(c,r.m);return d}
  async feed(im,t){
    const f=this.fast;let c=f.coarse(im.data);this.c=c;
    if(!this.ref){                                                   /* image de départ : attend le calme */
      /* le doigt qui valide fait bouger le téléphone : attend l'immobilité, puis recale sur l'image d'après */
      const p=this.hist[0],q=this.hist.at(-1);if(p&&this.warm++<60&&(f.changed(c,f.mkRef(q)).n>25||f.changed(c,f.mkRef(p)).n>60))this.hist=[];if(!this.hist.length)this.t0=t;this.hist.push(c);if(this.hist.length<4||t-this.t0<450)return;
      this.chk=t+2500;this.later(im,t);
      this.snap(im,c,t);this.empty=this.good=this.ref;this.base??=this.ref;if(!this.grid)try{this.grid=measure(im,this.H)}catch{}this.hist=[];this.prev=null;this.set('ready');return;
    }
    if(this.got&&this.settle(t))c=this.c=f.coarse(im.data);
    let D=this.diff(c,this.ref);const P=this.prev;
    /* l'image a peut-être seulement bougé : on la remet en place avant de chercher ce qui a changé */
    /* téléphone vraiment immobile : contrôle espacé, pour ménager la batterie */
    if(D.n>=9||(this.flat=(this.flat||0)+1)<6||this.flat%6===0){const z=steady(this.ref,im,this.H);if(z&&z.move>.12){if(z.move>.3)this.flat=0;const H=this.H;this.aim(z.H);const k=f.coarse(im.data),E=D.n?this.diff(k,this.ref):D;if(D.n<9?E.n<=D.n+2:E.n<D.n*.9||E.n<=D.n&&z.move<.8){c=this.c=k;D=E}else this.aim(H)}}
    if(t-(this.nt??t)>600)this.blind=t;this.mt=this.nt;this.nt=t;this.prev=D;this.n=D.n;this.mask=D.m;this.pass(D,t);
    /* un bras devant la cible, même fin : bien plus grand qu'une flèche, et il bouge */
    /* il entre par un bord et bouge en continu ; une flèche arrive d'un coup, puis ne bouge plus */
    const cal=P&&this.calm(D,P),bras=!cal&&(D.n>ARM||D.n>220&&this.edge(D.m)>=9);this.bk=bras?this.bk||t:0;if(!cal&&D.n>700)this.big1=t;if(bras&&(t-this.bk>280||t-this.arm<700))this.arm=t;   /* une flèche qui vibre à l'impact se calme avant */
    /* contrôle permanent, quoi qu'il se soit passé avant : la cible est calme et ressemble à la cible vide, donc elle est vide */
    if(this.list.length&&t-this.last>700&&t-(this.grd||0)>250&&cal){this.grd=t;let k=this.there(c),[b,o]=this.th||[1,1];
      /* vue légèrement décalée par rapport à la cible vide : remise en place avant de juger */
      if(this.empty&&k!==1&&o>=.02){const H=this.H,z=steady(this.empty,im,H);if(z&&z.move>.25){this.aim(z.H);const e=f.coarse(im.data),q=this.there(e),[b2,o2]=this.th;if(o2<o){k=q;b=b2;o=o2;c=this.c=e}else this.aim(H)}}
      if(k!==.5&&k!==0||b>=.25||o>=.08)this.void=0;else if(!this.void)this.void=t;else if(t-this.void>450){this.void=0;if(await this.planted(im,c,t))return;return this.clear(im,c,t)}
      /* validée et vue décalée (téléphone touché) : on recale, puis on regarde à nouveau */
      if(this.done&&o>=.08&&t-Math.max(this.arm,this.last)>1200&&t-(this.rec||0)>2500){this.rec=t;this.later(im,t,5)}}
    /* la référence a été prise avec une main devant, ou à moitié vidée : la dernière cible vide sûre ressemble bien plus à ce qu'on voit. On y revient, et les flèches déjà plantées sont lues */
    if(!this.list.length&&this.good&&D.n>1200&&t-(this.heal||0)>250){this.heal=t;const g=f.changed(c,this.good.m).n;if(g<D.n*.4&&g<(cal?2200:200)){this.ref=this.empty=this.good;this.prev=null;this.busy=Math.min(this.busy,t-300);this.hold=0;this.big=t;this.odd=0;this.cand=null;this.clr=Math.min(this.clr,t-12001);this.set('ready');return}}
    if(D.n>22500*.16){
      if(this.list.length&&P&&this.calm(D,P)&&await this.gone(im,c,t))return;   /* retrait de flèches très visibles */
      if(t-this.busy>500)this.big=t;this.busy=t;this.fix=null;const q=P&&this.calm(D,P);this.hold=q?this.hold||t:0;this.set(t-this.big>4000&&q?'moved':q&&t-this.hold>600?'seek':'busy');
      if(t-this.big>2500&&P&&this.calm(D,P)&&!((this.tick=(this.tick||0)+1)%6))await this.recover(im,t);
      if(this.hold&&t-this.hold>350&&!(t<this.far)){this.far=t+(t-this.big>6000?2500:700);this.later(im,t,5)}
      return;
    }
    if(this.state!=='ready'&&t-this.busy>200)this.set('ready');
    if(D.n>=9&&!(P&&this.calm(D,P)))this.move=t;
    /* volée finie, une main est passée, puis le calme : on repart, sans rien demander */
    if(this.done&&this.list.length&&this.busy>this.last&&t-this.busy>1100){const q=t-Math.max(this.busy,this.move);/* there : une flèche encore bien visible interdit de déclarer la cible vide, même si l'image de comparaison a été prise un bras devant */
      if((this.lost||D.n>=25&&(this.taken(D)===1&&q>700||t-this.busy>2200))&&this.there(c)!==1&&(this.lost||!await this.planted(im,c,t)))return this.clear(im,c,t)}
    /* validée, quelqu'un est passé, tout est calme et rien n'a été conclu : on regarde franchement si les flèches sont là */
    const hand=Math.max(this.busy,this.arm);
    /* une flèche comptée a été retirée à la main : la volée est finie. Les autres peuvent encore partir, elles ne compteront pas */
    if(this.off&&this.list.length&&t-Math.max(hand,this.move)>(this.off<this.list.length?1300:700)){this.there(c);if((this.th?.[1]??0)<.08||t-Math.max(hand,this.move)>4000){if(await this.planted(im,c,t))return;return this.clear(im,c,t)}}
    if(this.done&&this.list.length&&hand>this.last&&t-Math.max(hand,this.move)>1500&&!(t<this.look)){
      this.look=t+1500;this.later(im,t);const k=this.there(c);
      if((k===0||k<1&&(this.vague||D.n>=25))&&!await this.planted(im,c,t))return this.clear(im,c,t);
      if(this.H!==this.ref.H){this.snap(im,c,t);this.prev=null;return}
    }
    if(D.n<9){
      if(this.was&&!this.list.length&&cal&&(this.ref===this.good||this.good&&f.changed(c,this.good.m,10).n<9))this.was=null;   /* cible prouvée vide depuis le retrait : la prochaine flèche est une nouvelle, même au même endroit */
      this.wait=0;this.odd=0;this.chg=0;if(t-this.busy>300&&!(this.pool.length&&t-this.pool.at(-1).t<60)){this.pool.push({im,t,H:this.H,c});if(this.pool.length>4)this.pool.shift()}
      if(this.fix)await this.refine(im,c,t);
      else if(await this.sweep(im,c,t))return;
      /* cible vide et calme : le calage est-il toujours juste ? */
      else if((!this.list.length||this.doubt)&&t>this.chk&&t-this.busy>1200&&!this.ep&&!this.drop){this.chk=1/0;this.doubt=false;this.later(im,t)}
      /* contrôle de fond : fréquent juste après un mouvement, espacé quand rien ne bouge depuis un moment (le téléphone ne chauffe pas) */
      else if(t-this.ref.t>(D.n>(this.quiet??0)+2||t-Math.max(this.move,this.busy,this.last)<4000?700:1800)&&t-this.busy>500&&this.pool.length>3&&!(this.pend?.r===this.ref&&t-this.pend.t<=550)){this.quiet=D.n;
        const a=this.avg();this.set0(a);const k=f.coarse(a.data);
        /* flèche vue de bout, ou sombre sur fond sombre : presque rien ne change, le réseau tranche avant d'oublier l'ancienne image */
        const sk=t<(this.skip||0),r0=this.ref,H=this.H;if(await this.faint(a,k,t)){this.pend=null;return}
        /* la nouvelle image attend : une flèche a pu arriver à l'instant même où elle a été prise. Elle ne devient la référence que si le contrôle suivant ne voit toujours rien */
        const p=this.pend;if(p&&p.r===r0&&p.t>this.busy){if(t-p.t>550&&!sk){this.pend=null;const g=!this.list.length&&this.good&&this.safe(p.k,this.good);this.pool=[];this.ref={im:p.a,H:p.H,c:p.k,m:f.mkRef(p.k),t};if(g)this.good=this.ref}}
        else if(!(t-r0.t<15000&&sharp(a)<.85*(r0.q??=sharp(r0.im))))this.pend={a,k,H,t,r:r0}}   /* suit la lumière */
      return;
    }
    if(!bras&&D.n<=BIG){const m=this.mid;if(m?.ref!==this.ref)this.mid={ref:this.ref,l:[]};this.mid.l.push({im,H:this.H,c,D,t,ok:!!cal||P&&t-(this.mt||t)>=200});if(this.mid.l.length>4)this.mid.l.shift()}
    if(D.n>=25)this.dull=0;
    this.pend=null;this.chg||=t;const calm=P&&this.calm(D,P);
    if(!P||t-this.busy<200||t-this.last<350||!calm&&t-Math.max(this.chg,this.busy,this.last)<600)return;   /* lumière qui scintille : n'attend pas plus de 0,6 s */
    if(calm&&await this.fell(im,c,t,D))return;
    /* des flèches étaient plantées : ont-elles été retirées ? */
    if(this.list.length&&(await this.gone(im,c,t)||calm&&await this.left(im,c,t,D)))return;
    if(this.wait>t)return;
    if(!this.list.length&&this.good&&this.good!==this.ref&&D.n<1200){const E=f.changed(c,this.good.m,12);let a=0;for(let i=0;i<22500;i++)if(D.m[i])a+=E.m[i];
      if(a<D.n*.25&&E.n<Math.max(60,D.n)){this.ref=this.empty=this.good;this.prev=null;this.odd=0;this.cand=null;this.mid=null;return}}
    if(this.list.length>2&&this.back>600)return;   /* volée complète : seule l'image la plus récente dit où en est le retrait. Relire le passé mettrait la volée suivante en retard */
    /* lue en plein vol ou en plein choc : une 2e flèche ne peut pas suivre si vite, on relit la même */
    const fx=this.fix;if(fx&&!fx.d.sure&&t-fx.t<450)return this.refine(im,c,t);
    /* presque rien n'a changé : lu quand on est à jour, et pas sans cesse */
    /* volée complète et aucune main depuis : seul un retrait peut encore arriver. Un simple contrôle de temps en temps */
    if(this.list.length>2&&!(Math.max(this.busy,this.arm)>this.last)){if(t<(this.fullT||0))return;this.fullT=t+2000}
    const wee=D.n<18;if(wee&&(this.back>700||t<(this.weeT||0)))return;
    /* une main est passée : la lecture à l'envers (lancée ou retirée ?) part en même temps, sur le deuxième lecteur */
    const hd=Math.max(this.busy,this.arm);const win=zone(D);   /* la zone sert à trouver la pointe ; la relecture à l'envers, qui tranche « lancée ou retirée », voit toujours toute la cible */
    this.rev=(hd>this.last||this.done||this.list.length>2)&&t-hd>=450&&!wee?{im,p:locate({im,H:this.H},this.ref.im,this.run,this.full,REV,this.grid).catch(()=>null)}:null;
    const q=performance.now(),r=await locate(this.ref,im,this.run,this.full,QUICK,this.grid,win);this.ms=performance.now()-q;
    if(wee){if(!r||r.none+(r.b?.none??1)>.6){if(t-(this.weeL||-1e9)>1500)this.weeK=0;this.weeL=t;if(++this.weeK>1)this.weeT=t+700*Math.min(3,this.weeK-1)}else this.weeK=0}this.shot={before:this.ref.im,after:im};
    if(!r){this.wait=t+300;return}
    if(Math.hypot(r.x,r.y)>200&&(r.conf<.6||D.n<20&&r.conf<.9)||bulls(r))r.none=1;   /* tout au bord, à peine visible : un reflet, pas une flèche */
    if(fx&&!fx.d.sure&&t-fx.t<1200&&(r.none>.3||r.conf<.6||Math.hypot(r.x-fx.d.x,r.y-fx.d.y)<12))return this.refine(im,c,t);   /* même flèche qui finit de bouger ; sinon c'est la suivante, lancée vite */
    const free=calm&&!(Math.max(this.busy,this.arm)>this.last)&&!this.done&&!this.off&&this.list.length&&this.list.length<3;
    if(free&&r.none+(r.b?.none??1)>.7&&!(r.conf>=.4)){
      this.murk=t-(this.murkT||-1e9)<700?this.murk:t;this.murkT=t;
      if(t-this.murk>350){const g=this.held(c)>=.8&&this.like(D);if(g){this.add({...r,x:g.x,y:g.y,alt:g.alt,conf:.3,sure:false},im,D,t);return}}
    }else if(free&&r.conf>.12){const g=this.like(D),k=g&&Math.hypot(g.x-r.x,g.y-r.y);if(g&&g.hid&&g.p>.75&&g.c>.75&&k>9&&k<60){const a=hit0(r.x,r.y),b=hit0(g.x,g.y);if(a.n!==b.n||a.m!==b.m){globalThis.__like?.(r,g);r.alt=[[r.x,r.y],...r.alt].slice(0,3);r.x=g.x;r.y=g.y;r.conf=.4;r.sure=false;r.hid=true}}}
    if(D.n<25&&r.none+(r.b?.none??1)>.3)r.none=1;   /* minuscule reste d'image, pointe floue : pas une flèche */
    if(r.none>.6||r.conf<.12&&(!this.odd||r.none+(r.b?.none??1)>.25)){                            /* ombre, lumière, cible déplacée */
      if(!this.odd)this.odd=t;this.wait=t+(calm?180:500);if(t-this.odd>900){const e=this.ep;this.ep=null;if(e&&this.thrown(e))this.on.miss?.({how:'lost',guess:r.guess||[r.x,r.y]});   /* quelque chose est resté, illisible : flèche hors cible, au pied, ou cachée */
      if(this.list.length&&Math.max(this.busy,this.arm)>this.last){const k=this.taken(D)>0;if(k)this.off++;this.lost=this.done||k}this.still=t;this.aim(r.H);this.snap(im,f.coarse(im.data),t);if(!this.list.length)this.empty=this.ref;this.odd=0;this.chk=t+500;this.doubt=true}return;
    }
    /* un bras est passé : flèche plantée, ou flèche qu'on retire ? */
    this.net=false;if(await this.pulled(im,r,t)){this.wait=t+150;return}
    /* image qui bouge encore (bras qui arrive), lecture hésitante ou 4e flèche : il faut deux lectures qui concordent */
    if(!this.net&&!calm||r.conf<(this.list.length>2?.6:.35)){const k=this.cand;this.cand={x:r.x,y:r.y,t};if(!k||t-k.t>(r.conf>.5&&r.none+(r.b?.none??1)<.4?1600:900)||Math.hypot(k.x-r.x,k.y-r.y)>8||this.list.length>2){this.wait=t+160;return}}
    if(await this.two(r,im,c,t))return;
    this.add(r,im,D,t);
  }
  /* Deux flèches arrivées entre deux lectures : une image d'avant n'en montre qu'une. On compte celle-là d'abord, puis on lit la suivante aussitôt */
  async two(r,im,c,t){
    const l=this.mid?.ref===this.ref?this.mid.l.slice():[];this.mid=null;if(this.list.length>1)return false;
    /* presque invisible jusque-là (vue de bout, cachée) : la dernière image calme la montre peut-être déjà */
    const p=this.pool.at(-1);if(p&&p.c&&!l.some(e=>e.t<p.t)){const D=this.fast.changed(p.c,this.ref.m,8);if(this.spot(D)>2)l.unshift({...p,D})}
    const nn=this.n,net=q=>q&&q.x!=null&&q.none+(q.b?.none??1)<.08&&q.conf>.3&&Math.hypot(q.x,q.y)<200&&!this.list.some(d=>Math.hypot(d.x-q.x,d.y-q.y)<5),read=(i,D)=>locate(this.ref,i,this.run,this.full,QUICK,this.grid,D&&zone(D));
    for(const e of l.slice().reverse()){if(e.ok===false||e.t>=t||t-e.t>3500||!this.more(c,e,nn))continue;
      const q=await read(e.im,e.D);if(!net(q)&&!(q&&q.x!=null&&q.none<.1&&q.conf>.3&&Math.hypot(q.x-r.x,q.y-r.y)<6))continue;
      if(Math.hypot(q.x-r.x,q.y-r.y)<6&&r.conf>q.conf)Object.assign(q,{x:r.x,y:r.y,alt:r.alt,conf:r.conf,sure:r.sure});
      this.add(q,e.im,e.D,t);
      const n=await read(im);if(net(n)){this.aim(n.H);const k=this.fast.coarse(im.data),D=this.diff(k,this.ref);if(D.n>=9){this.mid={ref:this.ref,l:l.filter(o=>o.t>e.t)};if(!await this.two(n,im,k,t))this.add(n,im,D,t)}}
      return true}
    return false}
  /* Une flèche de plus entre l'image e et maintenant ? Gros changement ; ou petit, mais groupé et à côté de la première flèche (le bruit est éparpillé, une vibration reste sur elle) */
  more(c,e,nn){
    const D=this.fast.changed(c,this.fast.mkRef(e.c));if(D.n>=Math.max(20,nn*.15))return true;if(D.n<9||D.n>40)return false;
    const M=e.D.m,o=new Uint8Array(22500);let k=0;for(let y=2;y<148;y++)for(let x=2;x<148;x++){const i=y*150+x;if(!D.m[i])continue;let z=0;for(let v=-2;v<3&&!z;v++)for(let u=-2;u<3;u++)if(M[i+v*150+u]){z=1;break}if(!z){o[i]=1;k++}}
    return k>=7&&this.spot({m:o})>=7}
  /* Largeur du changement sur le bord de la vue */
  edge(m){let k=0;for(let i=0;i<150;i++)k+=(m[300+i]?1:0)+(m[147*150+i]?1:0)+(m[i*150+2]?1:0)+(m[i*150+147]?1:0);return k}
  /* Lancée ou retirée ? Le bras a pu passer pendant un calcul, sans être vu : rien n'est annoncé tant qu'on n'est pas sûr. true : ce n'est pas (encore) une flèche */
  async pulled(im,r,t){
    const hand=Math.max(this.arm,this.busy),n=this.list.length,w=n?this.held(this.fast.coarse(im.data)):null;
    let sus=!n&&this.sus();
    /* première flèche, limpide : l'image d'avant, relue à l'envers, ne montre aucune flèche partie. Inutile d'attendre, elle vient d'être lancée */
    if(sus&&r.none+(r.b?.none??1)<.05&&r.conf>.6&&!(this.ukN?.t>t-900)){const q=await locate({im,H:r.H},this.good.im,this.run,this.full,REV,this.grid).catch(()=>null),o=q?q.none+(q.b?.none??1):2;
      /* à l'envers : rien, ou la même pointe en bien moins net (fléchette vue de près, très grande) */
      if(o>.1&&(q.conf<.5&&(o>.8||Math.hypot(q.x,q.y)>205&&o>.2)||o>20*(r.none+(r.b?.none??1))&&Math.hypot(q.x-r.x,q.y-r.y)<8))sus=false;else this.ukN={t}}
    if(!sus&&!(hand>this.last||this.done||n>2||n&&(t-this.last>2000||w<.58||r.conf<.7)||t-this.clr<12000))return false;   /* flèches qui s'enchaînent, bien lues, les autres en place : aucun doute, pas d'attente */
    /* la même pointe, limpide, relue plusieurs fois au même endroit : un bras ne fait pas ça, la flèche est plantée */
    if(r.none+(r.b?.none??1)<.05&&r.conf>.4){const q=this.rep;if(!q||t-q.t>900||Math.hypot(q.x-r.x,q.y-r.y)>4)this.rep={x:r.x,y:r.y,t,t0:t};else q.t=t}else this.rep=null;
    /* aucune volée vue depuis le départ et une main vient de passer : on retire peut-être des flèches d'avant. La lecture doit tenir une demi-seconde au même endroit, et rien ne doit avoir disparu */
    if(sus){const u=this.uk;if(!u||t-u.t>900||Math.hypot(u.x-r.x,u.y-r.y)>6){this.uk={x:r.x,y:r.y,t,t0:t};return true}u.t=t;if(t-u.t0<500||t-hand<900)return true;if(await this.stale(im,this.c,t,true))return true}
    if(t-hand<450&&!(this.rep&&t-this.rep.t0>400))return true;                                       /* le bras est encore là, ou vient de partir */
    /* cible tout juste vidée, une énorme tache et une pointe mal lue : c'est le bras qui s'attarde. Une vraie flèche sera toujours là dans un instant */
    /* (conf : certitude du score, basse près d'un fil même quand la pointe est limpide ; c'est la netteté de la pointe qui compte ici) */
    let slow=false;if(!n&&this.prev?.n>400&&r.conf<.65&&r.none+(r.b?.none??1)>.1&&t-this.clr<9000){if(t-(this.lagT||-1e9)>900)this.lag=t;this.lagT=t;slow=t-this.lag<3500;
      /* relue au même endroit pendant une bonne seconde : un bras ne tient pas immobile si longtemps, c'est une flèche */
      const h=this.lg;if(!h||t-h.t>1200||Math.hypot(h.x-r.x,h.y-r.y)>13)this.lg={x:r.x,y:r.y,t,t0:t};else{h.t=t;if(t-h.t0>950&&r.none<.1)slow=false}}
    /* volée déjà validée, ses flèches encore plantées : on attend un retrait, pas un lancer. Une main qui s'arrête peut ressembler à une flèche ; une vraie sera encore là après 1,6 s */
    if(this.done&&n&&w>=.58){const z=this.dn;if(!z||t-z.t>900||Math.hypot(z.x-r.x,z.y-r.y)>8){this.dn={x:r.x,y:r.y,t,t0:t};return true}z.t=t;if(t-z.t0<1600)return true}
    /* lecture limpide, les autres toujours en place, aucune main : c'est un lancer, inutile de relire */
    /* pointe relue pile sur une flèche déjà comptée depuis longtemps : pas d'évidence, on vérifie */
    const dej=n&&t-this.last>2000?this.list.find(d=>Math.hypot(d.x-r.x,d.y-r.y)<6):null;
    /* tache bien plus grande que les flèches déjà comptées : une main, même quand elle tient une fléchette. Une pointe nette qui ne bouge pas est une vraie flèche, vue de près */
    if(n&&this.n>700&&t-this.last>2500&&r.none+(r.b?.none??1)>.02){const S=Math.max(...this.list.map(d=>{const m=this.marks.get(d.id);let u=0;if(m)for(let i=0;i<m.length;i++)u+=m[i]?1:0;return u}));if(this.n>S*3){const q=this.mn;if(!q||t-q.t>1300||Math.hypot(q.x-r.x,q.y-r.y)>5||r.none+(r.b?.none??1)>.2)this.mn={x:r.x,y:r.y,t,t0:t};else q.t=t;if(t-this.mn.t0<400)return true}}
    const lim=r.none+(r.b?.none??1);if(!dej&&!(hand>this.last||this.done||n>2||this.off)&&(n?w>=.58&&lim<.1&&r.conf>=.7||w>=.8&&lim<.05&&r.conf>.15:lim<.03&&r.conf>.9)){this.net=true;return false}
    /* relu à l'envers : si « avant » montre une flèche au moins à moitié aussi bien que « maintenant », elle vient d'être retirée */
    const odd=q=>q.none+(q.b?.none??1);let v=this.rev?.im===im?await this.rev.p:odd(r)<.1?await locate({im,H:r.H},this.ref.im,this.run,this.full,REV,this.grid):null;
    /* premier avis rapide : il suffit si la flèche est limpide et que l'envers ne montre rien. Au moindre doute, relecture complète */
    if(!v||!(odd(r)<.1&&odd(v)>.12&&odd(v)>odd(r)*6))v=await locate({im,H:r.H},this.ref.im,this.run,this.full,QUICK,this.grid);const k=v?odd(v)/odd(r):0,main=hand>this.last||this.done||n>2;
    /* une main est passée : le doute va au retrait. Sinon le joueur lance encore : le doute lui profite, et l'illisible est oublié sans finir la volée */
    const there=w>=.58;
    /* une flèche comptée n'est plus là : c'est un retrait. Toutes encore là, sans main : c'est un lancer */
    /* exception : une pointe limpide, vue au même endroit de près et dans la vue d'ensemble */
    const o=r.a?.cand?.[0]?.p,far=!!o&&Math.hypot(o[0]-r.x,o[1]-r.y)>14;
    let gone=w!=null&&w<.45&&!(!(main&&far)&&odd(r)<(main?.1:.3)&&k>(main?20:3))||(main?k<=(n?3:odd(r)<.3?.7:2):k<(there?.05:.15));let vague=!main&&!gone&&!there&&k<=2&&!(k>.5&&odd(r)<.08);
    /* on ne retire que ce qui est planté : sans main passée, une pointe loin de toutes les flèches comptées ne peut qu'arriver */
    if((gone||vague)&&!main&&n&&!this.off&&odd(r)<.3&&[r,v].every(q=>q?.x==null||this.list.every(d=>Math.hypot(d.x-q.x,d.y-q.y)>22)))gone=vague=false;
    /* la cible n'a pas été quittée des yeux depuis la dernière flèche, et rien de plus grand qu'une flèche n'est passé : personne n'a rien retiré */
    if((gone||vague)&&n&&n<3&&!this.done&&!this.off&&!(hand>this.last)&&!(this.big1>this.last)&&!(this.blind>this.last)&&odd(r)<.25&&r.conf>.3){gone=vague=false;globalThis.__vu?.(r)}
    /* pointe relue sur une flèche déjà comptée, presque rien n'a changé à l'image : c'est elle, vue autrement parce que sa voisine est partie */
    if(!gone&&n&&w<.58&&v?.x!=null){const e=this.list.find(d=>Math.hypot(d.x-r.x,d.y-r.y)<6&&Math.hypot(d.x-v.x,d.y-v.y)<8),m=e&&this.marks.get(e.id);if(m){let u=0;for(let i=0;i<m.length;i++)u+=m[i]?1:0;if(this.n<u*.5){gone=true;vague=false;globalThis.__deja?.(r)}}}
    /* trois flèches comptées, ou retrait commencé : une flèche de plus est impossible */
    /* cible vide avant : comparée à la dernière cible vide sûre, une tache en plus au même endroit est une flèche qui vient d'arriver, jamais un retrait. Elle est relue avec cette image-là, et la lecture la plus nette gagne */
    if((gone||vague)&&k>.4&&!n&&!slow&&this.good&&!sus&&odd(r)<1&&this.net!=null){const c=this.c,D=this.prev,E=this.fast.changed(c,this.good.m);let a=0,u=0;if(D)for(let i=0;i<22500;i++)if(D.m[i]){u++;a+=E.m[i]?1:0}
      if(u>=20&&a>u*.7&&E.n<D.n*1.6){const g=this.good===this.ref?null:await locate(this.good,im,this.run,this.full,QUICK,this.grid);if(g&&g.conf!=null&&odd(g)<odd(r))Object.assign(r,g);if(odd(r)<(this.fog&&t-this.fog>300&&t-this.fog<1500?.9:.7)){this.net=true;return false}}}
    /* rien n'est oublié à la première lecture : l'image peut être trouble un instant */
    if(vague&&t-(this.fogT||-1e9)>1500){this.fog=t}if(vague){this.fogT=t;if(t-this.fog<900)return true}
    if(vague){this.aim(r.H);this.snap(im,this.fast.coarse(im.data),t);this.prev=null;this.cand=null;return true}
    if(!gone&&n>2&&!this.off&&this.there(this.c)===0){this.clear(this.ref.im,this.ref.c,t);this.wait=0;return false}   /* les trois premières sont parties sans qu'on l'ait vu : volée suivante */
    if(!gone&&n<3&&!(n&&this.off)){
      /* une vraie flèche se lit bien (0,4 au pire), un bout de bras jamais (1 au mieux) : on attend qu'il parte, puis on oublie ce qui reste */
      /* tache de la taille d'un bras et pointe douteuse : on attend. À peine visible, douteuse et hors des points, longtemps après la dernière flèche : un reflet du retrait */
      if(n&&this.n>700&&odd(r)>.3&&r.conf<.4)return true;
      if(n&&this.n<30&&odd(r)>.25&&t-this.last>1500&&Math.hypot(r.x,r.y)>172){this.aim(r.H);this.snap(im,this.fast.coarse(im.data),t);this.prev=null;this.cand=null;return true}
      if(odd(r)>.7){this.dim=t-(this.dimT||0)<900?this.dim:t;this.dimT=t;if(!main&&w>=.85&&k>1.8&&r.none<.3&&r.conf>.4&&t-this.dim>600){this.dimT=0;this.net=true;r.sure=false;return false}if(t-this.dim>1500){this.dimT=0;this.aim(r.H);this.snap(im,this.fast.coarse(im.data),t);this.prev=null;this.cand=null}return true}
      if(slow||!(k>20&&this.rep&&t-this.rep.t0>400)&&hand>this.last&&t-hand<((there||!n)&&k>20&&odd(r)<.1?450:n?1500:odd(r)>.2&&t-this.clr<3500?2500:900))return true;                /* une vraie flèche sera toujours là dans un instant */
      this.net=there&&k>20;return false;
    }
    /* volée en cours et flèches comptées toutes en place : ce n'est pas un retrait, on oublie seulement ce changement */
    if(n){if(this.done||n>2||!(w>=.85))this.off++}else this.clr=t;this.aim(r.H);this.snap(im,this.fast.coarse(im.data),t);this.prev=null;this.cand=null;this.odd=0;this.ep=this.drop=null;return true;
  }
  /* Deux images en attente montrent-elles la même chose ? Résultat gardé : chaque paire n'est comparée qu'une fois */
  same(a,b){
    const f=this.fast,P=a.sm??=new Map(),k=P.get(b);if(k!=null)return k;for(const q of[a,b])q.k??=f.coarse(q.im.data);a.kr??=f.mkRef(a.k);
    const v=f.changed(b.k,a.kr).n<6;P.set(b,v);return v}
  spot(D){let b=0;const m=D.m;for(let y=0;y<150;y+=4)for(let x=0;x<150;x+=4){let n=0;for(let j=y;j<Math.min(150,y+8);j++)for(let i=x;i<Math.min(150,x+8);i++)n+=m[j*150+i];if(n>b)b=n}return b}
  async faint(im,c,t){
    if(this.list.length>2||t<(this.skip||0))return false;const D=this.fast.changed(c,this.ref.m,8);/* en retard : seulement si une vraie petite tache est là, volée en cours */if(this.back>250&&!(this.back<1300&&this.list.length&&D.n>=5&&this.spot(D)>=5))return false;if(this.spot(D)<2&&fine(this.ref.im,this.ref.H,im,this.H)<12)return false;
    /* sans flèche nouvelle (ombre, lumière, vibration), le réseau ne descend jamais sous 0,6 : en dessous de 0,35 il y en a une, quitte à demander laquelle */
    const r=await locate(this.ref,im,this.run,this.full,QUICK,this.grid),q=r?r.none+(r.b?.none??1):2;
    /* les images moyennées ont pu commencer avant l'impact : une seconde lecture, sur des images fraîches, avant d'oublier quoi que ce soit */
    const again=()=>{if(this.twice===this.ref)return false;this.twice=this.ref;this.pool=[];return true};
    if(!(q<.35)||this.list.some(d=>Math.hypot(d.x-r.x,d.y-r.y)<(q<.03&&r.conf>.7?1.5:4))){if(again())return true;this.dull=Math.min(6,(this.dull||.5)*2);this.skip=t+1000*this.dull;return false}   /* rien, plusieurs fois de suite : on regarde de moins en moins souvent */
    if(r.conf<.5&&again())return true;
    if(r.conf<.2&&q>.15||r.conf<.5&&q>.12&&D.n>40||bulls(r)){this.skip=t+1000;return false}
    if(await this.pulled(im,r,t))return true;
    this.shot={before:this.ref.im,after:im};this.add(r,im,D,t);this.hit=0;return true;   /* vue tard : ce qui change ensuite n'est pas une chute à l'impact */
  }
  /* Balayage : la cible est calme, la volée n'est pas finie. Tout ce qui diffère de la cible vide doit s'expliquer par une flèche comptée. Ce qui reste est relu,
     comme si ça venait d'arriver : la zone est remise à neuf dans l'image « avant ». Une lecture limpide suffit ; sinon il en faut deux, identiques, à deux moments différents */
  async sweep(im,c,t){
    if(this.unkT&&t>this.unkT){this.unk=false;this.unkT=0}
    if(t<(this.swT||0)||!this.good||this.good===this.ref||this.list.length>2||this.done||this.off||this.lost||this.fix||this.back>600)return false;
    const hand=Math.max(this.busy,this.arm,this.move),n=this.list.length;if(t-Math.max(hand,this.last)<700||t-this.clr<(n||this.unk?0:1500))return false;this.swT=t+300;
    if(n&&this.held(c)<.6)return false;
    if(!n&&this.unk&&await this.stale(im,c,t))return true;
    const g=this.good,E=this.fast.changed(c,g.m),K=new Uint8Array(22500),near=1;
    for(const d of this.list){const m=this.marks.get(d.id);if(!m)return false;for(let i=0;i<22500;i++)if(m[i]){const x=i%150,y=i/150|0;for(let v=-near;v<=near;v++)for(let u=-near;u<=near;u++){const X=x+u,Y=y+v;if(X>=0&&Y>=0&&X<150&&Y<150)K[Y*150+X]=1}}}
    /* tout ce qui est inexpliqué ; au moins un morceau compact, sinon c'est de la lumière */
    const best=[];for(let i=0;i<22500;i++)if(E.m[i]&&!K[i])best.push(i);if(best.length<10||best.length>900)return false;
    {const o=new Uint8Array(22500);for(const i of best)o[i]=1;if(this.spot({m:o})<9)return false}
    const key=best.reduce((a,i)=>[a[0]+i%150/best.length,a[1]+(i/150|0)/best.length],[0,0]),old=this.swK;if(old&&Math.hypot(old.p[0]-key[0],old.p[1]-key[1])<3&&Math.abs(old.n-best.length)<best.length*.3&&old.no>1&&t-old.t<20000)return false;
    const M=new Uint8Array(22500);for(const i of best){const x=i%150,y=i/150|0;for(let v=-3;v<4;v++)for(let u=-3;u<4;u++){const X=x+u,Y=y+v;if(X>=0&&Y>=0&&X<150&&Y<150)M[Y*150+X]=1}}
    const b=this.patch(im,this.H,g,M),r=await locate({im:b,H:this.H},im,this.run,this.full,QUICK,this.grid),z=r?r.none+(r.b?.none??1):2;
    const taken=[...this.list,...(this.was?.L||this.past||[])];
    if(!(z<.25)||bulls(r)||Math.hypot(r.x,r.y)>200||taken.some(d=>Math.hypot(d.x-r.x,d.y-r.y)<(this.list.includes(d)?5:9))){this.swK={p:key,n:best.length,t,no:(old&&Math.hypot(old.p[0]-key[0],old.p[1]-key[1])<3?old.no:0)+1};return false}
    /* la pointe doit tomber dans ce qui est inexpliqué, pas sur le corps d'une flèche comptée que la suivante a bousculée */
    {let a=0,b=0;const X=Math.round((r.x+228)/3.04),Y=Math.round((r.y+228)/3.04);for(let v=-3;v<4;v++)for(let u=-3;u<4;u++){const i=(Y+v)*150+X+u;if(u*u+v*v<11&&i>=0&&i<22500&&E.m[i])K[i]?a++:b++}globalThis.__tip?.(r,z,a,b);
      if(!b&&(a>1||z>.12)){this.swK={p:key,n:best.length,t,no:(old&&Math.hypot(old.p[0]-key[0],old.p[1]-key[1])<3?old.no:0)+1};return false}}
    const q=this.sw;this.sw={x:r.x,y:r.y,t,z,r};if(!(z<.03&&(n||t-this.clr>4000))&&(!q||t-q.t>6000||Math.hypot(q.x-r.x,q.y-r.y)>9))return false;
    if(q&&q.z<z&&t-q.t<6000&&Math.hypot(q.x-r.x,q.y-r.y)<=9)Object.assign(r,{x:q.r.x,y:q.r.y,alt:q.r.alt,conf:q.r.conf,sure:q.r.sure});   /* la plus nette des deux */
    this.sw=null;const k=this.fast.coarse(b.data);this.ref={im:b,H:this.H,c:k,m:this.fast.mkRef(k),t};this.shot={before:b,after:im};const F=this.fast.changed(c,this.ref.m);
    if(z>.03)r.sure=false;this.add(r,im,F,t);this.hit=0;globalThis.__sweep?.(r);return true;
  }
  /* Départ de partie : des flèches étaient peut-être encore plantées quand la caméra a été validée. La « cible vide » les contenait.
     Une flèche visible dans cette image et absente maintenant le prouve : la vraie cible vide est celle d'aujourd'hui */
  sus(){return this.unk&&!!this.good&&Math.max(this.busy,this.arm,this.big1)>this.good.t}
  async stale(im,c,t,soft){
    if(!this.sus())return false;   /* une flèche ne s'en va pas sans une main */
    const g=this.good,E=this.fast.changed(c,g.m);if(E.n<10||E.n>5000||this.spot(E)<9)return false;const old=this.stK;if(old&&Math.abs(old.n-E.n)<Math.max(6,E.n*.2)&&old.no>1)return false;
    const r=await locate({im,H:this.H},g.im,this.run,this.full,QUICK,this.grid),z=r?r.none+(r.b?.none??1):2;if(!(z<.3)||Math.hypot(r.x,r.y)>215){this.stK={n:E.n,no:(old&&Math.abs(old.n-E.n)<Math.max(6,E.n*.2)?old.no:0)+1};return false}
    /* et rien de neuf n'est planté : sinon on ne garde que ce qui a disparu */
    const f=await locate(g,im,this.run,this.full,QUICK,this.grid),y=f?f.none+(f.b?.none??1):2;if(y<(soft?z:.3))return false;
    this.snap(im,c,t);this.empty=this.good=this.ref;this.unkT=t+6000;this.prev=null;this.odd=0;this.cand=null;this.stK=null;globalThis.__stale?.(t);return true;
  }
  /* L'image im, sauf les cases M, reprises dans l'image g à la même lumière */
  patch(im,H,g,M){
    const W=im.width,h=im.height,o=new Uint8ClampedArray(im.data),I=inv(H),G=g.H,d=im.data,e=g.im.data,cell=(x,y)=>{const w=I[6]*x+I[7]*y+I[8],X=Math.round(((I[0]*x+I[1]*y+I[2])/w+228)/3.04),Y=Math.round(((I[3]*x+I[4]*y+I[5])/w+228)/3.04);return X<0||Y<0||X>149||Y>149?-1:Y*150+X};
    let x0=1e9,y0=1e9,x1=0,y1=0;for(let i=0;i<22500;i++)if(M[i]){const p=project(H,i%150*3.04-228,(i/150|0)*3.04-228);x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}
    const pad=(x1-x0+y1-y0)*.15+8;x0=Math.max(0,x0-pad|0);y0=Math.max(0,y0-pad|0);x1=Math.min(W-1,x1+pad|0);y1=Math.min(h-1,y1+pad|0);
    const at=(x,y,c)=>{const w=I[6]*x+I[7]*y+I[8],[u,v]=project(G,(I[0]*x+I[1]*y+I[2])/w,(I[3]*x+I[4]*y+I[5])/w),X=Math.max(0,Math.min(W-1.01,u)),Y=Math.max(0,Math.min(h-1.01,v)),i=X|0,j=Y|0,a=X-i,b=Y-j,k=(j*W+i)*4+c;return(e[k]*(1-a)+e[k+4]*a)*(1-b)+(e[k+W*4]*(1-a)+e[k+W*4+4]*a)*b};
    /* lumière : comparée juste autour */
    const A=[0,0,0],B=[1,1,1];for(let y=y0;y<=y1;y+=2)for(let x=x0;x<=x1;x+=2){const i=cell(x,y);if(i<0||M[i])continue;for(let c=0;c<3;c++){A[c]+=d[(y*W+x)*4+c];B[c]+=at(x,y,c)}}
    const K=A.map((a,c)=>a?Math.max(.6,Math.min(1.6,a/B[c])):1);
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){const i=cell(x,y);if(i<0||!M[i])continue;for(let c=0;c<3;c++)o[(y*W+x)*4+c]=at(x,y,c)*K[c]}
    return{data:o,width:W,height:h};
  }
  /* Pointe cachée sous une ailette : la nouvelle tache a la forme d'une flèche déjà lue, déplacée. Même décalage pour la pointe */
  like(D){
    const O=new Uint8Array(22500),pts=[];for(const m of this.marks.values())for(let i=0;i<22500;i++)if(m[i])O[i]=1;for(let i=0;i<22500;i++)if(D.m[i])pts.push([i%150,i/150|0]);if(pts.length<20||pts.length>900)return null;let b=null;
    for(const d of this.list){const m=this.marks.get(d.id);if(!m)continue;const M=[];for(let i=0;i<22500;i++)if(m[i])M.push([i%150,i/150|0]);if(M.length<20)continue;
      for(let dy=-45;dy<=45;dy++)for(let dx=-45;dx<=45;dx++){let hit=0,free=0;for(const[x,y]of M){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>149||Y>149)continue;const i=Y*150+X;if(D.m[i]){hit++;free++}else if(!O[i])free++}
        if(hit<pts.length*.6)continue;const v=hit/pts.length+hit/Math.max(1,free)-.002*Math.hypot(dx,dy);if(!b||v>b.v)b={v,c:hit/pts.length,p:hit/Math.max(1,free),x:d.x+dx*3.04,y:d.y+dy*3.04}}}
    if(!b||b.p<.42||Math.hypot(b.x,b.y)>225)return null;const h=hit0(b.x,b.y),alt=[],K=new Set([h.n+'x'+h.m]);for(const[u,v]of[[9,0],[-9,0],[0,9],[0,-9]]){const q=hit0(b.x+u,b.y+v),k=q.n+'x'+q.m;if(!K.has(k)&&alt.length<3){K.add(k);alt.push([b.x+u,b.y+v])}}
    /* la pointe attendue tombe-t-elle derrière une autre flèche ? */
    let hid=0;const X=Math.round((b.x+228)/3.04),Y=Math.round((b.y+228)/3.04);for(let v=-1;v<2;v++)for(let u=-1;u<2;u++)if(O[(Y+v)*150+X+u])hid++;return{x:b.x,y:b.y,alt,p:b.p,c:b.c,hid:hid>4}}
  /* Nouvelle flèche */
  /* Les images gardées pour chaque flèche (plusieurs Mo) sont jetées avec la volée : sinon la mémoire du téléphone se remplit au fil de la partie, et tout ralentit */
  forget(){this.marks.clear();this.olds.clear();this.refs.clear()}
  add(r,im,D,t){
    /* au même endroit qu'une flèche de la volée qu'on vient de retirer : c'est elle, restée plantée un instant de plus */
    if(this.was&&t-this.was.t<4000&&this.was.L.some(d=>Math.hypot(d.x-r.x,d.y-r.y)<8)){this.aim(r.H);this.snap(im,this.fast.coarse(im.data),t);this.prev=null;this.cand=null;this.odd=0;this.clr=t;return}
    if(this.done&&this.busy>this.last){this.list=[];this.forget();this.empty=this.ref;this.done=0;this.off=0;this.lost=this.vague=false;this.on.cleared?.()}
    this.cand=null;this.odd=0;const old=this.ref,d={x:r.x,y:r.y,alt:r.alt,conf:r.conf,sure:r.sure,wire:0,id:++this.id};this.last=this.hit=t;if(!this.list.length)this.forget();this.marks.set(d.id,D.m);this.olds.set(d.id,old.m);this.refs.set(d.id,old);
    this.aim(r.H);this.snap(im,this.fast.coarse(im.data),t);this.proof={im,H:r.H};this.prev=null;this.list.push(d);this.on.dart?.(d);this.fix=r.hid?null:{old,d,t,k:0};
  }
  /* Rebond : une petite tache traverse la cible en un éclair, puis tout redevient comme avant */
  pass(D,t){
    if(D.n>=25){this.drop=null;if(!this.ep)this.ep={t,max:0,k:0,near:1e9,rest:t-this.still,tight:1e9};const e=this.ep;e.k++;if(D.n>e.max)e.max=D.n;
      if(D.n<=BIG){let x=0,y=0,q=0;for(let i=0;i<22500;i++)if(D.m[i]){const u=i%150,v=i/150|0;x+=u;y+=v;q+=u*u+v*v}x/=D.n;y/=D.n;e.near=Math.min(e.near,Math.hypot(x-74.5,y-74.5)*3.04);
        if(D.n>=45)e.tight=Math.min(e.tight,Math.sqrt(Math.max(0,q/D.n-x*x-y*y))/Math.sqrt(D.n));}return}
    if(D.n>=9)return;
    const e=this.ep;if(e){this.ep=null;this.still=t;e.d=t-e.t;if(e.d<900&&this.thrown(e))this.drop=t}
    else if(this.drop&&t-this.drop>350){this.drop=null;this.on.miss?.({how:'bounce'})}
  }
  /* Tache compacte (une flèche), pas étalée (lumière qui scintille), ni trop grande (une main), partie d'une image calme depuis un moment (une lumière qui scintille recommence sans cesse) */
  thrown(e){return e.max>=45&&e.max<=800&&e.tight<2.3&&e.rest>1500&&e.near<215&&this.last<e.t&&e.t-this.busy>800&&!this.fix}
  /* Une flèche déjà comptée s'est-elle décrochée ? On relit à l'envers : ce qui était là et n'y est plus */
  async fell(im,c,t,D){
    if(!this.list.length||t-Math.max(this.busy,this.arm)<4000||this.off||!(t-this.hit<1200))return false;   /* une flèche tombe à l'impact ; plus tard, ou après une main, c'est un retrait */
    let d=this.list.at(-1);const old=this.olds.get(d.id);
    /* l'image est redevenue celle d'avant la dernière flèche */
    let own=0,all=0;{const m=this.marks.get(d.id);if(m)for(let i=0;i<m.length;i++)if(m[i]){all++;own+=D.m[i]?1:0}}
    if(old&&this.fast.changed(c,old).n<=D.n*.5){
      /* image floue ou décalée d'un bloc : ce n'est pas une chute. La place de la flèche doit avoir changé, presque seule, et la flèche doit se relire « avant » */
      if(own<all*.45||D.n-own>Math.max(60,all*1.5))return false;const r=await locate({im,H:this.H},this.ref.im,this.run,this.full,QUICK,this.grid);if(!r||r.x==null||r.none>.5||Math.hypot(d.x-r.x,d.y-r.y)>20)return false;
    }else{
      /* sinon, une flèche plus ancienne : même empreinte, confirmée en relisant à l'envers (ce qui était là et n'y est plus) */
      let q=.15;d=null;for(const e of this.list){const m=this.marks.get(e.id);if(!m)continue;let a=0,u=0;for(let i=0;i<m.length;i++){a+=m[i]&&D.m[i]?1:0;u+=m[i]||D.m[i]?1:0}if(a>q*u){q=a/u;d=e}}
      /* toujours visible à sa place (elle a seulement été bousculée) : elle n'est pas tombée */
      if(d&&this.held(c,d)>=.5)return false;
      /* bien plus grand qu'elle : c'est la main du joueur, pas une chute */
      if(d&&D.n>150+2*this.marks.get(d.id).reduce((a,v)=>a+v,0))return false;
      if(!d)return false;const r=await locate({im,H:this.H},this.ref.im,this.run,this.full,QUICK,this.grid);if(!r||r.x==null||Math.hypot(d.x-r.x,d.y-r.y)>16)return false;
      /* dans l'autre sens, une nouvelle flèche explique mieux le changement : la voisine n'est pas tombée, elle est cachée */
      const n=await locate(this.ref,im,this.run,this.full,QUICK,this.grid);if(n&&n.none<.3&&n.none<=r.none+.1)return false;
    }
    this.list=this.list.filter(q=>q!==d);this.fix=null;this.snap(im,c,t);this.prev=null;this.ep=null;this.last=t;this.hit=0;if(!this.list.length)this.empty=this.ref;this.on.fell?.({id:d.id});return true;
  }
  /* Refait le calage complet sur l'image actuelle. Renvoie l'écart corrigé en mm (0 : rien à changer).
     Les chiffres sont relus à chaque fois : si le 20 n'est pas où on le croit (téléphone tourné, départ de travers), le sens est corrigé seul */
  async verify(im,far=0){let r=null;try{r=await this.cal?.(im,this.H)}catch{}return this.fit(r,im,far)}
  /* La même chose sans arrêter de regarder la cible : le joueur suivant lance souvent à ce moment-là. Le résultat est pris en compte à l'image suivante */
  later(im,t,far=0){if(this.bg||!this.cal)return;this.calT=t;if(!far)this.set0(im);const g=this.bg={im,t,far,H:this.H};this.cal(im,this.H,true).then(r=>{if(this.bg===g){g.r=r;this.got=g;this.bg=null}},()=>{if(this.bg===g)this.bg=null})}
  /* Recalage arrivé : appliqué à l'image de référence, pour que les flèches lancées entre-temps soient lues */
  settle(t){
    const g=this.got,f=this.fast;this.got=null;
    if(!g.far){
      /* correction mesurée sur l'image du recalage, reportée sur l'image actuelle et sur toutes les images de comparaison : elles ont pu bouger un peu entre-temps */
      const now=this.H;this.H=g.H;if(!(this.fit(g.r,g.im)>0)){this.H=now;return false}
      const C=mul(inv(g.H),this.H);this.aim(mul(now,C));this.regrid(C);this.base&&(this.base={im:g.im,H:mul(g.H,C)});/* une flèche pas vue peut déjà être dans l'image de référence : elle ne devient « cible vide » que si elle ressemble toujours à la dernière cible vide sûre */if(!this.list.length&&(!this.good||this.ref!==this.good&&this.safe(this.ref.c,this.good)))this.empty=this.good=this.ref;this.prev=null;this.cand=null;this.pool=[];return true}
    if(g.H!==this.H&&this.ref.H!==this.H||!(this.fit(g.r,g.im,g.far)>0))return false;
    this.base={im:g.im,H:this.H};const b=this.ref.t>g.t?this.ref:{im:g.im,t:g.t};this.snap(b.im,f.coarse(b.im.data),b.t);if(!this.list.length)this.empty=this.good=this.ref;this.prev=null;this.cand=null;
    /* téléphone déplacé : les flèches déjà lues restent comptées */
    {this.vague=this.list.length>0;this.fix=null;this.ep=this.drop=null;this.hold=0;this.busy=Math.min(this.busy,g.t);this.big=t;this.chk=t+2500;this.set('ready')}return true}
  /* Calage affiné alors que des flèches sont déjà lues : les images d'avant chaque flèche sont relues avec le nouveau calage. Sinon tout semble décalé, et une flèche bien plantée passe pour tombée */
  regrid(C){
    const f=this.fast,H=this.H;for(const r of new Set([this.ref,this.empty,this.good,...this.list.map(d=>this.refs.get(d.id))]))if(r){this.aim(mul(r.H,C));r.H=this.H;r.c=f.coarse(r.im.data);r.m=f.mkRef(r.c)}this.aim(H);
    this.list.forEach((d,i)=>{const a=this.refs.get(d.id),b=i+1<this.list.length?this.refs.get(this.list[i+1].id):this.ref;if(!a||!b)return;this.olds.set(d.id,a.m);this.marks.set(d.id,f.changed(b.c,a.m).m)});
  }
  fit(r,im,far=0){
    if(!r||!(r.n>=(far?45:30)&&r.err<4.5))return 0;
    const at=H=>CORNERS.map(c=>project(H,...c)),old=at(this.H),mm=340/Math.max(Math.hypot(old[0][0]-old[2][0],old[0][1]-old[2][1]),Math.hypot(old[1][0]-old[3][0],old[1][1]-old[3][1]));let best=null;
    for(let k=0;k<20;k++){const a=k*Math.PI/10,s=Math.sin(a),o=Math.cos(a),h=r.H,H=[h[0]*o+h[1]*s,h[1]*o-h[0]*s,h[2],h[3]*o+h[4]*s,h[4]*o-h[3]*s,h[5],h[6]*o+h[7]*s,h[7]*o-h[6]*s,h[8]],d=Math.max(...at(H).map((p,i)=>Math.hypot(p[0]-old[i][0],p[1]-old[i][1])))*mm;if(!best||d<best.d)best={d,H}}
    /* 20 lu ailleurs. Téléphone déplacé ou lecture unanime : on suit les chiffres ; sinon il faut deux lectures de suite. Flèches déjà lues sans déplacement : on attend la cible vide */
    const top=H=>{const a=project(H,0,0),b=project(H,0,-100);return Math.atan2(b[1]-a[1],b[0]-a[0])},da=top(r.H)-top(best.H),turned=r.sure&&(!this.hand||far&&r.strong)&&Math.abs(Math.atan2(Math.sin(da),Math.cos(da)))>.15;
    if(far&&!r.sure&&!r.same&&!this.hand)return 0;   /* déplacée et chiffres illisibles : on ne devine pas le sens */
    if(!turned)this.odd20=null;
    else if(far||!this.list.length){const again=this.odd20!=null&&Math.abs(Math.atan2(Math.sin(this.odd20-top(r.H)),Math.cos(this.odd20-top(r.H))))<.15;this.odd20=top(r.H);
      if(far||r.strong||again){this.odd20=null;this.aim(r.H);this.grid=null;try{this.grid=measure(im,this.H)}catch{}this.base={im,H:this.H};this.on.top?.(at(this.H));return 999}}
    if(best.d<Math.max(2,far))return 0;this.aim(best.H);if(far)this.good=null;this.grid=null;try{this.grid=measure(im,this.H)}catch{}return best.d;
  }
  calm(D,P){let x=0;for(let i=0;i<D.m.length;i++)x+=D.m[i]!==P.m[i];return x<=Math.max(9,D.n*.35)}
  extra(d,c){const D=this.fast.changed(c,this.ref.m);if(D.n<12||D.n>BIG)return false;const m=this.marks.get(d.id);if(!m)return false;const o=new Uint8Array(22500);let a=0,u=0,n=0;
    for(let i=0;i<22500;i++){if(m[i]){u++;a+=D.m[i]?1:0}else if(D.m[i]&&!m[i-1]&&!m[i+1]&&!m[i-150]&&!m[i+150]){o[i]=1;n++}}return n>=12&&a<u*.25&&this.spot({m:o})>=9}
  /* Deuxième lecture une fois l'impact amorti : tranche entre les deux */
  async refine(im,c,t){
    const f=this.fix;if(t-f.t<320)return;
    /* une autre flèche vient d'arriver à côté, celle-ci n'a pas bougé : c'est elle qu'il faut lire, sinon elle serait oubliée */
    if(this.extra(f.d,c)){this.fix=null;return}
    f.k++;
    /* du retard, et déjà bien lue ou relue : les flèches suivantes passent d'abord */
    if(this.back>700&&f.d.conf>(f.k>1?SURE:CLEAR)||this.back>1500&&(f.k>1||f.d.conf>.3)){const k=this.fast.coarse(im.data);this.fix=null;this.marks.set(f.d.id,this.fast.changed(k,f.old.m).m);return this.snap(im,k,t)}
    if(this.pool.length>1)im=this.avg();const r=await locate(f.old,im,this.run,this.full,this.ms>500?QUICK:this.ms>250?MID:DEEP,this.grid,f.d.conf>CLEAR?zone(mass(this.marks.get(f.d.id))):null);   /* téléphone lent : relecture courte, la flèche suivante n'attend pas */
    if(r&&r.none<.6)this.proof={im,H:r.H};
    if(r&&r.none<.6&&(r.conf>f.d.conf||f.k===1&&r.conf>.3)){Object.assign(f.d,{x:r.x,y:r.y,alt:r.alt,conf:r.conf,sure:r.sure});this.on.fix?.(f.d);this.aim(r.H)}
    if(f.k>=2||f.d.conf>.8){this.fix=null;if(f.d.conf<DOUBT&&!(r&&r.none<.45)&&this.list.at(-1)===f.d){this.list.pop();this.marks.delete(f.d.id);this.olds.delete(f.d.id);this.refs.delete(f.d.id);this.snap(im,this.fast.coarse(im.data),t);if(!this.list.length)this.empty=this.ref;this.on.fell?.({id:f.d.id,gone:true});return}   /* relue, toujours illisible : ce n'était pas une flèche */
      const k=this.fast.coarse(im.data);this.marks.set(f.d.id,this.fast.changed(k,f.old.m).m);this.snap(im,k,t)}
  }
  async gone(im,c,t){
    const e=this.empty,f=this.fast;if(!e)return false;
    /* essai rapide, puis après recalage si la cible a bougé */
    let n=f.changed(c,e.m).n,H=null,cg=c;const now=f.changed(c,this.ref.m).n;
    if(n>=now*.7&&n>25&&t-(this.tg||-1e9)>700&&t-this.busy<4000){this.tg=t;const r=realign(e.im,im,e.H);if(r){const keep=this.H;this.aim(r.H);const cc=f.coarse(im.data),k=f.changed(cc,e.m).n;if(k<n){n=k;H=r.H;cg=cc}if(!(n<25))this.aim(keep)}}
    if(n<25||n<now*.12&&this.there(cg)===0){if(H)this.aim(H);if(await this.planted(im,cg,t))return false;
      /* une flèche très fine est encore visible : on laisse deux secondes à la main */
      if(n>=9&&this.there(cg)===1){if(!this.gw||t-this.gw>6000)this.gw=t;if(t-this.gw<2200)return false}this.gw=0;
      if(this.base){const r=realign(this.base.im,im,this.base.H);if(r&&r.res<7){const a=project(r.H,0,-103),b=project(this.H,0,-103),o=project(this.H,0,-93);if(Math.hypot(a[0]-b[0],a[1]-b[1])<Math.hypot(o[0]-b[0],o[1]-b[1])*1.2)this.aim(r.H)}}   /* ancrage : pas de dérive au fil de la partie */
      this.was=null;this.past=this.list;this.sw=this.swK=null;this.list=[];this.fix=null;this.forget();const g0=this.good;this.snap(im,f.coarse(im.data),t);this.empty=this.ref;if(!g0||this.safe(this.ref.c,g0)){this.good=this.ref}this.unk=false;this.prev=null;this.chk=t-(this.calT??-1e9)>90000?t+1500:1/0;this.done=0;this.lost=this.vague=false;this.off=0;this.clr=t;this.set('ready');this.on.cleared?.();return true}
    return false;
  }
  /* Une flèche était déjà plantée au calage : la cible vide ne ressemble pas à l'image de départ. Une main est passée et une flèche comptée n'est plus là : c'est un retrait */
  async left(im,c,t,D){
    if(!(this.busy>this.last)||t-this.busy>9000)return false;
    if(this.lk!==this.busy){
      if(!this.list.some(d=>{const m=this.marks.get(d.id);let a=0,u=0;if(m)for(let i=0;i<m.length;i++)if(m[i]){u++;a+=D.m[i]}return a>u*.1}))return false;
      const r=await locate({im,H:this.H},this.ref.im,this.run,this.full,QUICK,this.grid);if(!r||r.none>.5)return false;
      /* ce n'est pas une flèche comptée : celle d'avant le calage, si la lecture à l'envers est la plus nette */
      if(!this.list.some(d=>Math.hypot(d.x-r.x,d.y-r.y)<20)){const n=await locate(this.ref,im,this.run,this.full,QUICK,this.grid);if(n&&n.none<=r.none)return false}this.lk=this.busy;
    }
    if(t-this.busy<1500)return true;               /* retirées une par une : attend la dernière */
    if(this.there(c)===1)return true;               /* une flèche comptée est encore bien visible : la cible n'est pas vide */
    this.clear(im,c,t);return true;
  }
  /* Photo de la volée : gros plan carré autour des pointes, et leur place dans l'image (0 à 1) */
  photo(L){
    const q=this.proof;if(!q)return null;const raw=this.grid?.raw||((x,y)=>[x,y]),P=L.filter(([x,y])=>Math.hypot(x,y)<215).map(([x,y])=>project(q.H,...raw(x,y)));if(!P.length)return null;
    const R=[0,1].map(i=>[Math.min(...P.map(p=>p[i])),Math.max(...P.map(p=>p[i]))]),e=[[0,-170],[170,0],[0,170],[-170,0]].map(p=>project(q.H,...p)),D=Math.max(Math.hypot(e[0][0]-e[2][0],e[0][1]-e[2][1]),Math.hypot(e[1][0]-e[3][0],e[1][1]-e[3][1]));
    const{width:W,height:H,data}=q.im,S=Math.round(Math.min(W,H,Math.max(D*.42,(R[0][1]-R[0][0])+D*.24,(R[1][1]-R[1][0])+D*.24))),at=(r,m)=>Math.round(Math.max(0,Math.min(m-S,(r[0]+r[1]-S)/2))),x=at(R[0],W),y=at(R[1],H),o=new Uint8ClampedArray(S*S*4);
    for(let j=0;j<S;j++)o.set(data.subarray(((y+j)*W+x)*4,((y+j)*W+x+S)*4),j*S*4);
    return{S,data:o,p:L.map(([u,v])=>{if(Math.hypot(u,v)>=215)return null;const[a,b]=project(q.H,...raw(u,v));return[(a-x)/S,(b-y)/S]})};
  }
  /* Grand changement qui dure : téléphone ou cible déplacés */
  async recover(im,t){const r=realign((this.list.length?this.ref:this.empty).im,im,this.ref.H);if(r&&r.res<9){this.aim(r.H);const c=this.fast.coarse(im.data);if(this.fast.changed(c,this.ref.m).n<22500*.05){this.snap(im,c,t);this.prev=null}}}
}
