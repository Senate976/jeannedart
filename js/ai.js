/* Vision par réseaux de neurones (modèles dartscribe, AGPL-3.0) : croisements des fils, orientation du 20, pointes des fléchettes.
   « run(nom, Float32Array 1x3xSxS, S) » est fourni par le moteur : natif Android, navigateur ou Node. */
import{RAD}from'./core.js';
import{project}from'./vision.js';
const pol=(r,d)=>[r*Math.sin(d*Math.PI/180),-r*Math.cos(d*Math.PI/180)];
export const SIZES={crossings:960,orientation:512,darts:1280};

/* Découpe {x,y,w,h} de l'image RGBA, mise à l'échelle S x S avec bandes grises. Réduction par moyenne, agrandissement bilinéaire. */
export function letterbox(im,S,box={x:0,y:0,w:im.width,h:im.height}){
  const{data:d,width:W,height:H}=im,k=Math.min(S/box.w,S/box.h),w=Math.round(box.w*k),h=Math.round(box.h*k),px=(S-w)>>1,py=(S-h)>>1,n=S*S,o=new Float32Array(3*n).fill(114/255),st=Math.max(1,Math.round(1/k));
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    let r=0,g=0,b=0;
    for(let j=0;j<st;j++)for(let i=0;i<st;i++){
      const u=Math.min(W-1.001,Math.max(0,box.x+(x+(i+.5)/st)/k-.5)),v=Math.min(H-1.001,Math.max(0,box.y+(y+(j+.5)/st)/k-.5)),a=u|0,c=v|0,fx=u-a,fy=v-c,p=(c*W+a)*4,q=p+W*4,A=(1-fx)*(1-fy),B=fx*(1-fy),C=(1-fx)*fy,D=fx*fy;
      r+=d[p]*A+d[p+4]*B+d[q]*C+d[q+4]*D;g+=d[p+1]*A+d[p+5]*B+d[q+1]*C+d[q+5]*D;b+=d[p+2]*A+d[p+6]*B+d[q+2]*C+d[q+6]*D;
    }
    const t=(y+py)*S+x+px,z=1/(255*st*st);o[t]=r*z;o[n+t]=g*z;o[2*n+t]=b*z;
  }
  return{t:o,back:(x,y)=>[(x-px)/k+box.x,(y-py)/k+box.y],k};
}
/* Sortie YOLO [4+classes][n] -> points {x,y,c,s,w,h} sans doublon */
export function decode(o,nc,min,sep){
  const n=o.length/(4+nc),L=[];
  for(let i=0;i<n;i++){let c=0,s=0;for(let q=0;q<nc;q++){const v=o[(4+q)*n+i];if(v>s){s=v;c=q}}if(s>=min)L.push({x:o[i],y:o[n+i],w:o[2*n+i],h:o[3*n+i],c,s})}
  L.sort((a,b)=>b.s-a.s);const K=[];for(const a of L)if(!K.some(b=>b.c===a.c&&Math.hypot(a.x-b.x,a.y-b.y)<sep))K.push(a);return K;
}
function solve(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let j=i+1;j<n;j++)if(Math.abs(A[j][i])>Math.abs(A[p][i]))p=j;if(Math.abs(A[p][i])<1e-12)return null;[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];for(let j=i+1;j<n;j++){const f=A[j][i]/A[i][i];for(let k=i;k<n;k++)A[j][k]-=f*A[i][k];b[j]-=f*b[i]}}for(let i=n-1;i>=0;i--){for(let k=i+1;k<n;k++)b[i]-=A[i][k]*b[k];b[i]/=A[i][i]}return b}
export const inv3=m=>{const[a,b,c,d,e,f,g,h,i]=m,A=e*i-f*h,B=f*g-d*i,C=d*h-e*g,D=a*A+b*B+c*C;return[A,c*h-b*i,b*f-c*e,B,a*i-c*g,c*d-a*f,C,b*g-a*h,a*e-b*d].map(v=>v/D)};
const mul=(a,b)=>{const o=[];for(let i=0;i<3;i++)for(let j=0;j<3;j++)o.push(a[i*3]*b[j]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j]);return o};
/* Homographie aux moindres carrés : plan cible (mm) -> image, points pondérés */
export function fitH(P){
  let mx=0,my=0;for(const p of P){mx+=p.u;my+=p.v}mx/=P.length;my/=P.length;let s=0;for(const p of P)s+=Math.hypot(p.u-mx,p.v-my);s=s/P.length||1;
  const A=Array.from({length:8},()=>Array(8).fill(0)),b=Array(8).fill(0);
  for(const p of P){const x=p.X/100,y=p.Y/100,u=(p.u-mx)/s,v=(p.v-my)/s,w=p.w??1;for(const[r,t]of[[[x,y,1,0,0,0,-u*x,-u*y],u],[[0,0,0,x,y,1,-v*x,-v*y],v]])for(let i=0;i<8;i++){b[i]+=w*r[i]*t;for(let j=0;j<8;j++)A[i][j]+=w*r[i]*r[j]}}
  const h=solve(A,b);if(!h)return null;return mul([s,0,mx,0,s,my,0,0,1],mul([...h,1],[.01,0,0,0,.01,0,0,0,1]));
}
const RING=[0,RAD.do,RAD.di,RAD.to,RAD.ti];
/* Ellipse passant au mieux par les points -> matrice qui l'envoie sur le cercle unité */
function ellipse(P){
  let best=null,bn=0;const fit=Q=>{let mx=0,my=0;for(const p of Q){mx+=p.x;my+=p.y}mx/=Q.length;my/=Q.length;let s=0;for(const p of Q)s+=Math.hypot(p.x-mx,p.y-my);s/=Q.length;
    const A=Array.from({length:5},()=>Array(5).fill(0)),b=Array(5).fill(0);for(const p of Q){const x=(p.x-mx)/s,y=(p.y-my)/s,r=[x*x,x*y,y*y,x,y];for(let i=0;i<5;i++){b[i]+=r[i];for(let j=0;j<5;j++)A[i][j]+=r[i]*r[j]}}
    const q=solve(A,b);if(!q)return null;const[a,h,c,d,e]=q;if(h*h>=4*a*c||a<=0)return null;const D=4*a*c-h*h,cx=(h*e-2*c*d)/D,cy=(h*d-2*a*e)/D,F=1+a*cx*cx+h*cx*cy+c*cy*cy;if(F<=0)return null;
    /* Cholesky de [[a,h/2],[h/2,c]]/F */
    const l1=Math.sqrt(a/F),l2=h/2/F/l1,l3=Math.sqrt(c/F-l2*l2);return M=>[l1/s,l2/s,-(l1*(mx/s+cx)+l2*(my/s+cy)),0,l3/s,-l3*(my/s+cy),0,0,1]};
  let R=1;const rnd=()=>(R=(R*9301+49297)%233280)/233280;
  for(let k=0;k<160;k++){const Q=k?[...P].sort(()=>rnd()-.5).slice(0,6):P,f=fit(Q);if(!f)continue;const A=f(),I=P.filter(p=>{const[x,y]=project(A,p.x,p.y);return Math.abs(Math.hypot(x,y)-1)<.035});if(I.length>bn){bn=I.length;best=I}}
  const f=best&&best.length>=6?fit(best):null;return f?{A:f(),n:best.length}:null;
}
/* Croisements détectés -> {H (mm->image), n, err (mm)}, à 18° près */
export function fromCrossings(L){
  const by=c=>L.filter(p=>p.c===c),bull=by(0)[0];
  for(const c of[1,2,3,4]){
    const P=by(c);if(P.length<7)continue;const e=ellipse(P);if(!e)continue;let A=e.A;
    /* transformation du disque qui ramène la bulle au centre */
    if(bull){const[bx,by]=project(A,bull.x,bull.y),r=Math.hypot(bx,by);if(r<.5&&r>1e-4){const co=bx/r,si=by/r,g=1/Math.sqrt(1-r*r);A=mul(mul([g,0,-g*r,0,1,0,-g*r,0,g],[co,si,0,-si,co,0,0,0,1]),A)}}
    A=mul([RING[c],0,0,0,RING[c],0,0,0,1],A);
    let sx=0,sy=0;for(const p of L)if(p.c){const[x,y]=project(A,p.x,p.y),t=Math.atan2(x,-y)*20;sx+=Math.cos(t)*p.s;sy+=Math.sin(t)*p.s}
    let ph=Math.atan2(sy,sx)/20-Math.PI/20;const co=Math.cos(-ph),si=Math.sin(-ph);A=mul([co,-si,0,si,co,0,0,0,1],A);
    let H=null,M=[];
    for(const gate of[20,10,6,5]){
      M=[];const seen=new Set();
      for(const p of L){const[x,y]=project(A,p.x,p.y);let X=0,Y=0,id='b';if(p.c){const k=Math.round((Math.atan2(x,-y)*180/Math.PI-9)/18);id=p.c+'_'+(k+40)%20;[X,Y]=pol(RING[p.c],9+18*k)}if(Math.hypot(x-X,y-Y)<gate&&!seen.has(id)){seen.add(id);M.push({X,Y,u:p.x,v:p.y,w:p.s,d:Math.hypot(x-X,y-Y)})}}
      if(M.length<8){H=null;break}H=fitH(M);if(!H)break;A=inv3(H);
    }
    if(H&&M.length>=10){const err=Math.sqrt(M.reduce((s,m)=>{const[x,y]=project(A,m.u,m.v);return s+(x-m.X)**2+(y-m.Y)**2},0)/M.length);return{H,n:M.length,err}}
  }
  return null;
}
/* Vue redressée 512 x 512 pour l'orientation */
export function warpSquare(im,H,S=512,half=1.6*RAD.do){
  const{data:d,width:W,height:h}=im,n=S*S,o=new Float32Array(3*n).fill(114/255);
  for(let y=0;y<S;y++)for(let x=0;x<S;x++){const[u,v]=project(H,(x-S/2)/S*2*half,(y-S/2)/S*2*half),a=u|0,b=v|0;if(!(u>=0&&v>=0&&a<W-1&&b<h-1))continue;const fx=u-a,fy=v-b,p=(b*W+a)*4,q=p+W*4;for(let c=0;c<3;c++)o[c*n+y*S+x]=((d[p+c]*(1-fx)+d[p+4+c]*fx)*(1-fy)+(d[q+c]*(1-fx)+d[q+4+c]*fx)*fy)/255}
  return o;
}
export const turnH=(H,deg)=>{const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return mul(H,[c,-s,0,s,c,0,0,0,1])};
/* Cadre utile autour de la cible, en pixels */
export function boardBox(H,W,h,half=235){const P=[];for(let a=0;a<360;a+=15)P.push(project(H,...pol(half,a)));const x0=Math.max(0,Math.min(...P.map(p=>p[0]))),y0=Math.max(0,Math.min(...P.map(p=>p[1]))),x1=Math.min(W,Math.max(...P.map(p=>p[0]))),y1=Math.min(h,Math.max(...P.map(p=>p[1])));return{x:Math.floor(x0),y:Math.floor(y0),w:Math.floor(x1-x0),h:Math.floor(y1-y0)}}
const soft=o=>{const m=Math.max(...o),p=Math.abs(o.reduce((a,b)=>a+b,0)-1)>.05?Array.from(o,v=>Math.exp(v-m)):Array.from(o),s=p.reduce((a,b)=>a+b,0);return p.map(v=>v/s)};
/* Où est le 20 ? Les chiffres sont lus sur la cible présentée dans quatre sens : une seule lecture peut se tromper d'un quart de tour
   en étant sûre d'elle (image floue, cible petite). Le sens n'est tenu pour certain que si au moins trois lectures concordent nettement.
   Rien n'est supposé sur la position du téléphone, droit ou couché. hint : sens actuel ; s'il est confirmé d'emblée, on s'arrête là. */
export async function findTop(im,H,run,hint=false){
  const S=Array(20).fill(0),V=Array(20).fill(0),read=async j=>{const P=soft(await run('orientation',warpSquare(im,turnH(H,j*18)),SIZES.orientation));let b=0;P.forEach((p,k)=>{S[(k+j)%20]+=Math.log(p+.002);if(p>P[b])b=k});V[(b+j)%20]++;return P};
  const P0=await read(0);if(hint&&P0[0]>.6)return{k:0,sure:false,same:true,conf:P0[0],votes:1};
  for(const j of[10,5,15])await read(j);
  const k=S.reduce((b,v,i)=>v>S[b]?i:b,0),m=S[k]-Math.max(...S.filter((_,i)=>i!==k)),sure=V[k]>=3&&m>4;
  /* illisible : au mieux une proposition, le 20 plutôt en haut de l'image */
  let g=k;if(!sure){const c=project(H,0,0),up=q=>{const p=project(turnH(H,q*18),0,-103);return Math.abs(Math.atan2(p[0]-c[0],c[1]-p[1]))<.16?3:0};g=S.reduce((b,v,i)=>v+up(i)>S[b]+up(b)?i:b,0)}
  const z=S.reduce((a,v)=>a+Math.exp(v-S[g]),0);return{k:g,sure,strong:V[k]===4&&m>8,conf:1/z,votes:V[k]};
}
/* Calage complet : {H, n croisements, err mm, sure : sens du 20 certain} ou null. from : calage actuel, dont on vérifie d'abord le sens */
export async function calibrate(im,run,from=null){
  const S=SIZES.crossings,pass=async box=>{const L=letterbox(im,S,box),o=await run('crossings',L.t,S);return fromCrossings(decode(o,5,.25,6).map(p=>{const[x,y]=L.back(p.x,p.y);return{...p,x,y}}))};
  let r=await pass();
  if(r){const b=boardBox(r.H,im.width,im.height,200);if(Math.max(b.w,b.h)<Math.max(im.width,im.height)*.8){const q=await pass(b);if(q&&q.n>=r.n*.8)r=q}}
  if(!r)return null;if(from)r.H=nearestTurn(r.H,from);
  const t=await findTop(im,r.H,run,!!from);return{...r,...t,H:turnH(r.H,t.k*18)};
}
/* Parmi les 20 sens possibles, celui qui ressemble le plus au calage « from » */
export function nearestTurn(H,from){const at=M=>{const a=project(M,0,0),b=project(M,0,-100);return Math.atan2(b[1]-a[1],b[0]-a[0])},z=at(from);let best=null;for(let k=0;k<20;k++){const h=turnH(H,k*18),d=at(h)-z,e=Math.abs(Math.atan2(Math.sin(d),Math.cos(d)));if(!best||e<best.e)best={e,h}}return best.h}
/* Pointes : [{x,y (mm), u,v (px), s}] */
export async function tips(im,H,run,{min=.25,box,S=SIZES.darts}={}){
  box=box||boardBox(H,im.width,im.height);const L=letterbox(im,S,box),A=inv3(H),o=await run('darts',L.t,S);
  return decode(o,1,min,7).map(p=>{const[u,v]=L.back(p.x,p.y),[x,y]=project(A,u,v);return{x,y,u,v,s:p.s}}).filter(p=>Math.hypot(p.x,p.y)<228);
}
