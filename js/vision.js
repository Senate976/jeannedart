/* Reconnaissance des fléchettes à partir d'une seule caméra fixe, placée de 3/4.
   1. Calage : 4 points du bord des doubles -> homographie, affinée sur les couleurs de la cible.
   2. Chaque image stable est redressée (vue de face) et comparée à la précédente.
   3. La nouvelle tache allongée est une fléchette. Tout ce qui dépasse du plan est projeté à l'opposé
      de la caméra : la pointe est donc l'extrémité la plus proche du pied de la caméra. */
import{RAD,wireDist}from'./core.js';
export const CORNER_DEG=[9,99,189,279];           /* fils 20|1, 6|10, 3|19, 11|14 */
const pol=(r,d)=>{const a=d*Math.PI/180;return[r*Math.sin(a),-r*Math.cos(a)]};
export const CORNERS=CORNER_DEG.map(d=>pol(RAD.do,d));
const SIZE=600,HALF=225,MM=2*HALF/SIZE;           /* image redressée : 0,75 mm par pixel */

function solve(A,b){
  const n=b.length;
  for(let i=0;i<n;i++){
    let p=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;
    if(Math.abs(A[p][i])<1e-12)return null;
    [A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];
    for(let r=i+1;r<n;r++){const f=A[r][i]/A[i][i];if(f){for(let c=i;c<n;c++)A[r][c]-=f*A[i][c];b[r]-=f*b[i]}}
  }
  for(let i=n-1;i>=0;i--){for(let c=i+1;c<n;c++)b[i]-=A[i][c]*b[c];b[i]/=A[i][i]}
  return b;
}
/* Homographie plan de la cible (mm) -> image (px) */
export function homography(img,brd=CORNERS){
  const A=[],b=[];
  for(let i=0;i<4;i++){const[X,Y]=brd[i],[u,v]=img[i];
    A.push([X,Y,1,0,0,0,-u*X,-u*Y]);b.push(u);A.push([0,0,0,X,Y,1,-v*X,-v*Y]);b.push(v)}
  const h=solve(A,b);return h&&[...h,1];
}
export const project=(H,x,y)=>{const w=H[6]*x+H[7]*y+H[8];return[(H[0]*x+H[1]*y+H[2])/w,(H[3]*x+H[4]*y+H[5])/w]};
/* Pied de la caméra dans le plan de la cible (mm) */
export function cameraFoot(H,W,Hh,cx=W/2,cy=Hh/2){
  const col=i=>[H[i]-cx*H[6+i],H[3+i]-cy*H[6+i],H[6+i]],a=col(0),b=col(1),t=col(2);
  const est=[];
  const d1=a[2]*b[2],n1=-(a[0]*b[0]+a[1]*b[1]);if(Math.abs(d1)>1e-9)est.push(n1/d1);
  const d2=a[2]**2-b[2]**2,n2=b[0]**2+b[1]**2-a[0]**2-a[1]**2;if(Math.abs(d2)>1e-9)est.push(n2/d2);
  const D=Math.max(W,Hh),good=est.map(v=>v>0?Math.sqrt(v):0).filter(f=>f>.5*D&&f<2.5*D),f=good.length?good.reduce((p,q)=>p+q)/good.length:.85*D;
  const k=v=>[v[0]/f,v[1]/f,v[2]],A=k(a),B=k(b),T=k(t),l=(Math.hypot(...A)+Math.hypot(...B))/2;
  const dot=(p,q)=>p[0]*q[0]+p[1]*q[1]+p[2]*q[2];
  const x=-dot(A,T)/l/l,y=-dot(B,T)/l/l;return{x,y,z:Math.sqrt(Math.max(1e4,dot(T,T)/l/l-x*x-y*y))};
}

/* Direction apparente pointe -> empennage, pour une fléchette plantée ~10° vers le haut */
export function lean(F,x,y){const k=100/Math.max(150,F.z-100),a=(x-F.x)*k,b=(y-F.y)*k-18,l=Math.hypot(a,b)||1;return[a/l,b/l]}

/* ---------- Calage automatique ---------- */
const TPL=[];
{const C={k:[35,33,33],w:[225,208,175],r:[195,45,45],g:[25,120,75]},e=2.6;
  for(let i=0;i<20;i++){const dk=i%2===0,s=dk?C.k:C.w,c=dk?C.r:C.g,a=i*18;
    for(const da of[-7.6,0,7.6])for(const[r,q]of[[RAD.ti-e,s],[RAD.ti+e,c],[RAD.to-e,c],[RAD.to+e,s],[RAD.di-e,s],[RAD.di+e,c],[RAD.do-e,c],[RAD.do+e+1,C.k]])TPL.push([...pol(r,a+da),q]);
    for(const r of[55,130])for(const da of[-7.4,7.4])TPL.push([...pol(r,a+da),s]);
  }
  TPL.push([0,0,C.r]);for(let a=0;a<360;a+=45)TPL.push([...pol(11,a),C.g]);
}
/* Corrélation entre les couleurs attendues et l'image : 1 = parfait */
export function fitScore(H,im,sub=1){
  const W=im.width,h=im.height,d=im.data;let tot=0;
  const s=[[0,0,0,0,0],[0,0,0,0,0],[0,0,0,0,0]];let n=0;
  for(let i=0;i<TPL.length;i+=sub){
    const[x,y,q]=TPL[i],[u,v]=project(H,x,y),iu=Math.round(u),iv=Math.round(v);
    const o=iu<0||iv<0||iu>=W||iv>=h?-1:(iv*W+iu)*4;n++;
    for(let c=0;c<3;c++){const a=q[c],b=o<0?128:d[o+c],S=s[c];S[0]+=a;S[1]+=b;S[2]+=a*a;S[3]+=b*b;S[4]+=a*b}
  }
  for(const S of s){const den=Math.sqrt((S[2]-S[0]**2/n)*(S[3]-S[1]**2/n));tot+=den>0?(S[4]-S[0]*S[1]/n)/den:0}
  return tot/3;
}
export function refine(pts,im,step=8,min=.2){
  let p=pts.map(q=>[...q]),H=homography(p);if(!H)return{pts,score:-1};
  let best=fitScore(H,im);
  /* déplacements d'ensemble, puis coin par coin */
  const c0=[0,1].map(k=>p.reduce((s,q)=>s+q[k],0)/4),moves=[];
  for(const s of[1,-1]){
    moves.push(q=>q.map(([x,y])=>[x+s*q.st,y]),q=>q.map(([x,y])=>[x,y+s*q.st]));
    moves.push(q=>q.map(([x,y])=>[x+(x-c0[0])*s*q.st/200,y+(y-c0[1])*s*q.st/200]));
    moves.push(q=>q.map(([x,y])=>[x-(y-c0[1])*s*q.st/200,y+(x-c0[0])*s*q.st/200]));
    for(let i=0;i<4;i++)for(const k of[0,1])moves.push(q=>q.map((z,j)=>j===i?(k?[z[0],z[1]+s*q.st]:[z[0]+s*q.st,z[1]]):z));
  }
  for(let st=step,it=0;st>=min&&it<200;it++){
    let bp=null;
    for(const m of moves){p.st=st;const q=m(p),h=homography(q);if(!h)continue;const sc=fitScore(h,im);if(sc>best+1e-6){best=sc;bp=q}}
    if(bp)p=bp;else st/=2;
  }
  return{pts:p.map(q=>[q[0],q[1]]),score:best};
}
/* Inclinaison apparente du 20, en degrés */
export function tilt(pts){const H=homography(pts);if(!H)return 180;const a=project(H,0,0),b=project(H,0,-150);return Math.abs(Math.atan2(b[0]-a[0],a[1]-b[1]))*180/Math.PI}
/* Tourne le calage autour du centre de la cible */
export function rotate(pts,deg){const M=homography(pts);return CORNER_DEG.map(a=>project(M,...pol(RAD.do,a+deg)))}
/* Calage à partir des centres des doubles 20, 6, 3 et 11 touchés à la main */
export function fromTaps(taps,im){
  const H=homography(taps,[0,90,180,270].map(a=>pol(166,a)));if(!H)return null;
  const raw=CORNER_DEG.map(a=>project(H,...pol(RAD.do,a))),sz=Math.hypot(raw[0][0]-raw[2][0],raw[0][1]-raw[2][1]);
  let r=null;for(const st of[sz/12,sz/30]){const q=refine(raw,im,st);if(!r||q.score>r.score)r=q}
  /* on ne garde l'affinage que s'il est net et reste près des points touchés */
  const mv=Math.max(...r.pts.map((p,i)=>Math.hypot(p[0]-raw[i][0],p[1]-raw[i][1])));
  return r.score>.7&&mv<sz*.14?r:{pts:raw,score:r.score};
}
/* Trouve la cible sans aide grâce à ses anneaux rouges et verts */
export const GOOD=.82;                            /* au-dessus : calage sûr ; anneau confondu : ~0,75 */
export function autoDetect(im){
  const W=im.width,H=im.height,d=im.data,st=Math.max(2,Math.round(Math.max(W,H)/320)),w=Math.floor(W/st),h=Math.floor(H/st),mg=new Uint8Array(w*h),ma=new Uint8Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const o=(y*st*W+x*st)*4,r=d[o],g=d[o+1],b=d[o+2],k=y*w+x,sp=Math.max(r,g,b)-Math.min(r,g,b);
    if(sp<14)continue;
    if(g>r*1.22&&g>=b*1.04&&g>18)mg[k]=ma[k]=1;else if(r>34&&r>g*1.6&&r>b*1.35)ma[k]=1}
  /* le vert seul d'abord : un entourage ou un mur rouge ne gêne pas */
  const groups=[];
  for(const m of[mg,ma])for(const R of[Math.round(w/45),Math.round(w/16)]){
    const lab=new Uint8Array(w*h),gs=[],S=Math.max(1,R>>2);
    for(let i=0;i<w*h;i++)if(m[i]&&!lab[i]){
      const q=[i],g=[];lab[i]=1;
      while(q.length){const k=q.pop(),x=k%w,y=(k-x)/w;g.push([x*st,y*st]);
        /* bord du voisinage + proches voisins */
        for(let yy=Math.max(0,y-R);yy<=Math.min(h-1,y+R);yy+=(Math.abs(yy-y)<2?1:S))for(let xx=Math.max(0,x-R);xx<=Math.min(w-1,x+R);xx+=(Math.abs(xx-x)<2?1:S)){const j=yy*w+xx;if(m[j]&&!lab[j]){lab[j]=1;q.push(j)}}}
      if(g.length>=40)gs.push(g);
    }
    groups.push(...gs.sort((a,b)=>b.length-a.length).slice(0,3));
  }
  let best=null;
  const ls=(rows,b)=>{const n=rows[0].length,A=[...Array(n)].map(()=>Array(n).fill(0)),B=Array(n).fill(0);rows.forEach((r,i)=>{for(let p=0;p<n;p++){B[p]+=r[p]*b[i];for(let q=0;q<n;q++)A[p][q]+=r[p]*r[q]}});return solve(A,B)};
  const seen=[];
  for(const g of groups){
    /* ellipse extérieure par ses fonctions d'appui */
    const ext=[];for(let a=0;a<180;a+=5){const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180);let lo=1e9,hi=-1e9;for(const[x,y]of g){const v=x*c+y*s;if(v<lo)lo=v;if(v>hi)hi=v}ext.push([c,s,(lo+hi)/2,(hi-lo)/2])}
    const c=ls(ext.map(e=>[e[0],e[1]]),ext.map(e=>e[2])),q=ls(ext.map(e=>[e[0]**2,2*e[0]*e[1],e[1]**2]),ext.map(e=>e[3]**2));
    if(!c||!q||q[0]<=0||q[2]<=0||q[0]*q[2]<=q[1]**2)continue;
    const sg=[...c,Math.sqrt(q[0]),Math.sqrt(q[2])];if(seen.some(z=>z.every((v,i)=>Math.abs(v-sg[i])<W/120)))continue;seen.push(sg);
    const det=Math.sqrt(q[0]*q[2]-q[1]**2),t=Math.sqrt(q[0]+q[2]+2*det),A=[(q[0]+det)/t,q[1]/t,(q[2]+det)/t],cand=[];
    for(const sc of[1,RAD.do/RAD.to])                    /* anneau des doubles, ou des triples */
      for(let rot=-24;rot<=24;rot+=4)for(const px of[-.33,-.22,-.11,0,.11,.22,.33])for(const py of[-.24,-.12,0,.12,.24]){
        /* le contour ajusté est centré : on corrige le décalage dû à la perspective */
        const e=1/(1-px*px-py*py),pts=CORNER_DEG.map(a=>{const[X,Y]=pol(sc,a+rot),k=1/(1+(px*X+py*Y)/sc);const x=X*k/(sc)+px*e,y=Y*k/(sc)+py*e,l=sc*Math.sqrt(1-px*px-py*py);return[c[0]+(A[0]*x+A[1]*y)*l,c[1]+(A[1]*x+A[2]*y)*l]}),hh=homography(pts);
        if(hh)cand.push({pts,s:fitScore(hh,im,5)});
      }
    cand.sort((a,b)=>b.s-a.s);
    for(const k of cand.slice(0,5)){const r=refine(k.pts,im,W/60,.8),t=tilt(r.pts);r.rank=r.score-(t>20?.3+t/100:t/2000);if(!best||r.rank>best.rank)best=r;if(best.rank>.93)break}
    if(best.rank>.93)break;
  }
  if(!best)return null;
  /* même dessin tous les 36° : on garde l'orientation la plus droite */
  best.pts=[0,36,-36].map(a=>rotate(best.pts,a)).sort((a,b)=>tilt(a)-tilt(b))[0];
  const f=refine(best.pts,im,2);f.ok=f.score>GOOD&&tilt(f.pts)<22;return f;
}

/* ---------- Suivi des fléchettes ---------- */
/* Deux étages :
   - rapide, à chaque image : cible réduite à 150 x 150 zones, comparée à la référence en tolérant tremblement,
     scintillement, ombre douce et changement de luminosité ;
   - précis, seulement quand un changement tient sur deux images : cherche la pointe en pleine résolution.
   La flèche est annoncée tout de suite, puis sa position est affinée sur les images suivantes (« fix »). */
const N1=150,Q=SIZE/N1,GB=6;
export class Tracker{
  /* full = {W,H,x,y} : image entière et position du recadrage analysé */
  constructor(pts,W,H,on={},full={W,H,x:0,y:0}){
    this.W=W;this.H=H;this.on=on;this.full=full;this.state='';this.setPts(pts);this.reset();
  }
  setPts(pts){
    this.pts=pts;const h=homography(pts);if(this.M&&this.cmap&&h.every((v,i)=>v===this.M[i]))return;this.M=h;this._map=this._foot=null;
    /* 4 lectures par zone. Appelé à chaque petit recalage : rien d'autre n'est calculé d'avance */
    const cm=this.cmap??=new Int32Array(N1*N1*4),W=this.W,H=this.H,DX=[0,2,1,3],DY=[0,1,2,3];let k=0;
    for(let j=0;j<N1;j++)for(let i=0;i<N1;i++)for(let q=0;q<4;q++){const x=(i*Q+DX[q]+.5)*MM-HALF,y=(j*Q+DY[q]+.5)*MM-HALF,w=h[6]*x+h[7]*y+h[8],u=Math.round((h[0]*x+h[1]*y+h[2])/w),v=Math.round((h[3]*x+h[4]*y+h[5])/w);cm[k++]=u>=0&&v>=0&&u<W&&v<H?(v*W+u)*4:-1}
  }
  get foot(){return this._foot??=cameraFoot(this.M,this.full.W,this.full.H,this.full.W/2-this.full.x,this.full.H/2-this.full.y)}
  get map(){if(this._map)return this._map;const m=this._map=new Float32Array(SIZE*SIZE*2);for(let j=0,k=0;j<SIZE;j++)for(let i=0;i<SIZE;i++){const[u,v]=project(this.M,(i+.5)*MM-HALF,(j+.5)*MM-HALF);m[k++]=u;m[k++]=v}return m}
  /* L'image actuelle devient la « cible vide » */
  reset(){this.ref=this.empty=this.cref=this.cemp=this.prev=this.fine=null;this.darts=[];this.start=[];this.occ=0;this.busyT=-1e9;this.quietT=0;this.odd=0;this.n=0;this.last=-1e9;this.set('init')}
  /* Petit décalage de l'image (trépied qui vibre, mise au point qui respire : translation + zoom) par rapport à la référence, au centième de pixel */
  shift(im,r){
    const{W,H,map}=this,d=im.data,uc=W/2,vc=H/2,L=Math.max(W,H)/2,Y=(x,y)=>{const o=(y*W+x)*4;return d[o]+2*d[o+1]+d[o+2]};let P=[0,0,0];
    const at=(u,v)=>{const x=u|0,y=v|0,fx=u-x,fy=v-y;return(Y(x,y)*(1-fx)+Y(x+1,y)*fx)*(1-fy)+(Y(x,y+1)*(1-fx)+Y(x+1,y+1)*fx)*fy};
    for(let it=0;it<4;it++){
      const rows=[],q=[];
      for(let j=6;j<SIZE;j+=8)for(let i=6;i<SIZE;i+=8){
        const k=j*SIZE+i,u0=map[2*k],v0=map[2*k+1],zu=(u0-uc)/L,zv=(v0-vc)/L,u=u0+P[0]+P[2]*zu,v=v0+P[1]+P[2]*zv;if(!(u>2&&v>2&&u<W-3&&v<H-3))continue;
        const a=at(u,v),b=r[3*k]+2*r[3*k+1]+r[3*k+2],gx=(at(u+1,v)-at(u-1,v))/2,gy=(at(u,v+1)-at(u,v-1))/2;if(b>80)q.push(a/b);
        if(gx*gx+gy*gy>400)rows.push([a,b,gx,gy,gx*zu+gy*zv]);
      }
      if(rows.length<60)return[0,0,0];
      const g=q.sort((a,b)=>a-b)[q.length>>1]||1,e=rows.map(z=>z[1]*g-z[0]),m=e.map(Math.abs).sort((x,y)=>x-y)[rows.length*.6|0]*1.5+8;
      const A=[[1e-3,0,0],[0,1e-3,0],[0,0,1e-3]],B=[0,0,0];
      rows.forEach((z,i)=>{if(Math.abs(e[i])<m)for(let p=0;p<3;p++){B[p]+=z[2+p]*e[i];for(let q=0;q<3;q++)A[p][q]+=z[2+p]*z[2+q]}});
      const s=solve(A,B);if(!s)break;P=P.map((v,i)=>v+s[i]);if(Math.hypot(...P)>9)return[0,0,0];if(Math.hypot(...s)<.03)break;
    }
    return P;
  }
  warp(im,su=0,sv=0,sz=0){
    const{W,H,map}=this,uc=W/2,vc=H/2,L=Math.max(W,H)/2,d=im.data,o=new Uint8ClampedArray(SIZE*SIZE*3);
    for(let k=0,p=0,q=0;k<SIZE*SIZE;k++,p+=2,q+=3){
      const u=map[p]+su+sz*(map[p]-uc)/L,v=map[p+1]+sv+sz*(map[p+1]-vc)/L,x=u|0,y=v|0;if(!(u>=0&&v>=0&&x<W-1&&y<H-1))continue;
      const fx=u-x,fy=v-y,a=(y*W+x)*4,b=a+W*4,w0=(1-fx)*(1-fy),w1=fx*(1-fy),w2=(1-fx)*fy,w3=fx*fy;
      for(let c=0;c<3;c++)o[q+c]=d[a+c]*w0+d[a+4+c]*w1+d[b+c]*w2+d[b+4+c]*w3+.5;
    }
    return o;
  }
  set(s){if(this.state!==s){this.state=s;this.on.state?.(s)}}
  coarse(d){const m=this.cmap,o=new Float32Array(N1*N1*3);for(let i=0,k=0;i<o.length;i+=3,k+=4){let a=0,b=0,c=0,w=0;for(let q=0;q<4;q++){const p=m[k+q];if(p>=0){a+=d[p];b+=d[p+1];c+=d[p+2]}else w=1}/* hors de l'image : -1, jamais comparé */if(w)o[i]=o[i+1]=o[i+2]=-1;else{o[i]=a/4;o[i+1]=b/4;o[i+2]=c/4}}return o}
  /* Référence grossière : valeurs mini et maxi du voisinage, pour absorber les petits mouvements aux bords */
  mkRef(c){const N=N1,lo=new Float32Array(c.length),hi=new Float32Array(c.length);
    for(let y=0;y<N;y++)for(let x=0;x<N;x++)for(let k=0;k<3;k++){let a=1e9,b=-1e9;for(let j=Math.max(0,y-1);j<=Math.min(N-1,y+1);j++)for(let i=Math.max(0,x-1);i<=Math.min(N-1,x+1);i++){const v=c[(j*N+i)*3+k];if(v<a)a=v;if(v>b)b=v}const p=(y*N+x)*3+k;lo[p]=a;hi[p]=b}
    /* clarté de la cible : dans la pénombre tous les écarts rétrécissent, le seuil suit */
    const L=[];for(let i=1;i<c.length;i+=51)if(c[i]>=0)L.push(c[i]);L.sort((a,b)=>a-b);
    return{c,lo,hi,k:Math.max(.5,Math.min(1,(L[L.length*.85|0]??255)/110))}}
  /* Éclairement local : rapport médian par bloc et par couleur, interpolé */
  gain(c,r){const N=N1,S=N/GB,F=new Float32Array(GB*GB*3),all=[[],[],[]];
    for(let by=0;by<GB;by++)for(let bx=0;bx<GB;bx++)for(let k=0;k<3;k++){const v=[];for(let y=by*S+1|0;y<(by+1)*S;y+=3)for(let x=bx*S+1|0;x<(bx+1)*S;x+=3){const p=(y*N+x)*3+k;if(r[p]>22&&r[p]<246)v.push((c[p]+3)/(r[p]+3))}
      v.sort((a,b)=>a-b);const m=v.length>12?v[v.length>>1]:0;F[(by*GB+bx)*3+k]=m;if(m)all[k].push(m)}
    const g=all.map(v=>v.sort((a,b)=>a-b)[v.length>>1]||1);
    for(let i=0;i<F.length;i++){const z=g[i%3];F[i]=F[i]?Math.min(z*1.35,Math.max(z*.6,F[i])):z}
    const o=new Float32Array(N*N*3);
    for(let y=0;y<N;y++){const v=Math.min(GB-1,Math.max(0,y/S-.5)),j=Math.min(GB-2,v|0),fy=v-j;for(let x=0;x<N;x++){const u=Math.min(GB-1,Math.max(0,x/S-.5)),i=Math.min(GB-2,u|0),fx=u-i,a=(j*GB+i)*3,b=a+GB*3;for(let k=0;k<3;k++)o[(y*N+x)*3+k]=(F[a+k]*(1-fx)+F[a+3+k]*fx)*(1-fy)+(F[b+k]*(1-fx)+F[b+3+k]*fx)*fy}}
    return o}
  /* Zones changées par rapport à une référence. Un blanc saturé a perdu sa vraie valeur : il est jugé avec tolérance */
  changed(c,R,th=this.th){
    const N=N1,g=this.gain(c,R.c),m=new Uint8Array(N*N),o=new Uint8Array(N*N);let n=0;th*=R.k??1;
    for(let i=0,p=0;i<N*N;i++,p+=3){if(c[p]<0||R.lo[p]<0)continue;let e=0;for(let k=0;k<3;k++){const v=c[p+k],q=R.hi[p+k],h=q>=248&&g[p+k]<1?Math.min(255,q*g[p+k]*1.3):q*g[p+k],l=Math.min(250,R.lo[p+k]*g[p+k]);e+=v>h?v-h:v<l?l-v:0}if(e>th)m[i]=1}
    for(let y=1;y<N-1;y++)for(let x=1;x<N-1;x++){const i=y*N+x;if(m[i]&&m[i-1]+m[i+1]+m[i-N]+m[i+N]+m[i-N-1]+m[i-N+1]+m[i+N-1]+m[i+N+1]>1){o[i]=1;n++}}
    return{m:o,n,g};
  }
  get th(){return 26}
  /* t en ms */
  feed(im,t){
    const c=this.coarse(im.data);
    if(!this.cref){                                                  /* première référence : moyenne de 4 images */
      const S=this.start,p=S.at(-1);
      if(p){const D=this.changed(c,this.mkRef(p.c));if(D.n>N1*N1*.01&&(this.tries=(this.tries||0)+1)<12)S.length=0}
      S.push({c,w:this.warp(im)});if(S.length<4)return;
      const cm=new Float32Array(c.length),w=new Uint8ClampedArray(S[0].w.length);
      for(let i=0;i<cm.length;i++)cm[i]=(S[0].c[i]+S[1].c[i]+S[2].c[i]+S[3].c[i])/4;for(let i=0;i<w.length;i++)w[i]=(S[0].w[i]+S[1].w[i]+S[2].w[i]+S[3].w[i])/4;
      this.start=[];this.tries=0;this.cref=this.cemp=this.mkRef(cm);this.ref=this.empty=w;this.quietT=t;this.set('ready');return;
    }
    const D=this.changed(c,this.cref),P=this.prev;this.prev=D;this.n=D.n;this.mask=D.m;
    if(D.n>N1*N1*.13){                                               /* quelqu'un devant, ou téléphone bougé */
      if(this.darts.length&&this.changed(c,this.cemp).n<14)return this.clear(im,c);
      this.fine=null;if(t-this.busyT>400)this.big=t;this.busyT=t;this.set(t-this.big>6000?'moved':'busy');return;
    }
    if(this.state!=='ready'&&t-this.busyT>250)this.set('ready');
    if(D.n<7){                                                       /* rien de neuf */
      this.odd=this.weak=this.stub=0;
      if(this.fine)this.polish(im,c,t);
      else if(t-this.quietT>900&&t-this.busyT>900){this.quietT=t;this.follow(im,c,D.g)}
      return;
    }
    this.quietT=t;
    if(this.darts.length){const E=this.changed(c,this.cemp);if(E.n<8||E.n<this.occ*.06){if(++this.gone>1)return this.clear(im,c)}else this.gone=0}
    /* même changement sur deux images de suite : on regarde de près */
    let x=0;if(P&&P.n>=7)for(let i=0;i<D.m.length;i++)x+=D.m[i]!==P.m[i];else return;
    if(x>Math.max(6,D.n*.48)||t-this.busyT<450||t-(this.last??-1e9)<550)return;
    this.fine=null;
    const w=this.warp(im,...this.shift(im,this.ref)),F=this.diff(w,this.ref,D.g),E=this.darts.length?this.changed(c,this.cemp).n:D.n;
    if(this.darts.length&&E<this.occ-12){this.ref=w;this.cref=this.mkRef(c);this.occ=E;return}        /* une flèche retirée */
    /* une vraie flèche ajoute de la matière par rapport à la cible vide */
    const gain=E-(this.darts.length?this.occ:0);if(F.n>D.n*40+1500&&(this.skew=(this.skew||0)+1)<8)return;this.skew=0;   /* recalage raté : on reprend à l'image suivante */
    const faint=D.n<75||(F.n<900&&D.n<150)||gain<40;
    if(faint){if(!this.weak)this.weak=t;if(t-this.weak<700)return}else this.weak=0;   /* changement faible : il doit durer */
    const add=!this.darts.length||E>this.occ+9,b0=F.n>=70&&add?this.blob(F):null,b=b0&&faint&&(b0.len<8||Math.hypot(b0.x,b0.y)>170)?null:b0;
    /* bout de flèche seulement : on attend mieux, 0,6 s au plus */
    if(b&&!b.sure&&b.len<60){if(!this.stub)this.stub=t;if(t-this.stub<600)return}this.stub=0;
    if(b&&!this.darts.some(q=>Math.hypot(q.x-b.x,q.y-b.y)<1.2&&!b.sure)){
      this.last=t;b.id=this.ids=(this.ids||0)+1;
      const old=this.ref;this.darts.push(b);this.ref=w;this.cref=this.mkRef(c);this.occ=E;this.odd=0;this.on.dart?.(b);
      this.fine={old,sum:Float32Array.from(w),cs:new Float32Array(c.length),n:1,b,t};
    }else if(!this.odd)this.odd=t;
    else if(t-this.odd>3500){this.ref=w;this.cref=this.mkRef(c);if(!this.darts.length){this.empty=w;this.cemp=this.cref}this.odd=0}
  }
  /* Affine la dernière flèche sur la moyenne de quelques images */
  polish(im,c,t){
    const f=this.fine;if(t-f.t<150)return;                            /* laisse l'impact s'amortir */
    const w=this.warp(im,...this.shift(im,f.old));if(f.n===1&&!f.go){f.go=1;f.sum.set(w)}else{f.n++;for(let i=0;i<w.length;i++)f.sum[i]+=w[i]}
    for(let i=0;i<c.length;i++)f.cs[i]+=c[i];
    if(f.n<4)return;this.fine=null;
    const g=new Uint8ClampedArray(w.length);for(let i=0;i<g.length;i++)g[i]=f.sum[i]/f.n;
    const b=this.blob(this.diff(g,f.old));
    this.ref=g;this.cref=this.mkRef(f.cs.map(v=>v/f.n));this.occ=this.changed(this.cref.c,this.cemp).n;
    if(b&&(b.sure||!f.b.sure)&&b.len>=f.b.len*.7){const i=this.darts.indexOf(f.b);if(i>=0){b.id=f.b.id;this.darts[i]=b;this.on.fix?.(b,i)}}
  }
  down(g){const o=new Float32Array(N1*N1*3);for(let j=0,k=0;j<N1;j++)for(let i=0;i<N1;i++)for(let q=0;q<3;q++){let v=0;for(const[x,y]of[[0,0],[2,1],[1,2],[3,3]])v+=g[((j*Q+y)*SIZE+i*Q+x)*3+q];o[k++]=v/4}return o}
  /* Suit lentement la lumière quand rien ne bouge */
  follow(im,c,g){
    const w=this.warp(im,...this.shift(im,this.ref)),mix=r=>{const o=new Uint8ClampedArray(r.length);for(let i=0;i<r.length;i++)o[i]=r[i]+(w[i]-r[i])*.3;return o},mc=r=>{const o=new Float32Array(c.length);for(let i=0;i<c.length;i++)o[i]=r[i]+(c[i]-r[i])*.3;return o};
    this.ref=mix(this.ref);this.cref=this.mkRef(mc(this.cref.c));if(!this.darts.length){this.empty=this.ref;this.cemp=this.cref}
  }
  clear(im,c){this.ref=this.empty=this.warp(im);this.cref=this.cemp=this.mkRef(c);this.darts=[];this.fine=null;this.prev=null;this.gone=0;this.occ=0;this.big=0;this.set('ready');this.on.cleared?.()}
  /* G : éclairement local (150 x 150 x 3) */
  diff(g,r,G=this.gain(this.down(g),this.down(r))){
    /* référence corrigée à la lumière actuelle */
    const k=1,r0=r;r=new Float32Array(r0.length);for(let y=0,p=0;y<SIZE;y++){const a=(y>>2)*N1;for(let x=0;x<SIZE;x++,p+=3){const q=(a+(x>>2))*3;r[p]=r0[p]*G[q];r[p+1]=r0[p+1]*G[q+1];r[p+2]=r0[p+2]*G[q+2]}}
    const N=SIZE,mask=new Uint8Array(N*N);let n=0;const TH=62;
    const L1=(i,j)=>Math.abs(g[i]-r[j]*k)+Math.abs(g[i+1]-r[j+1]*k)+Math.abs(g[i+2]-r[j+2]*k);
    const SH=i=>{const a=r[i]*k,b=r[i+1]*k,c=r[i+2]*k;if(a+b+c<170)return false;const q1=g[i]/(a||1),q2=g[i+1]/(b||1),q3=g[i+2]/(c||1),mx=Math.max(q1,q2,q3);return mx<.97&&Math.min(q1,q2,q3)>.45&&mx-Math.min(q1,q2,q3)<.075};
    for(let y=2;y<N-2;y++)for(let x=2;x<N-2;x++){
      const p=y*N+x,i=p*3;if(L1(i,i)<=TH)continue;
      let ok=true;                                                 /* tolère un tremblement d'un pixel */
      for(let dy=-1;ok&&dy<2;dy++)for(let dx=-1;dx<2;dx++)if(L1(i,(p+dy*N+dx)*3)<=TH*.7){ok=false;break}
      if(!ok)continue;
      /* ombre portée : même teinte, plus sombre */
      if(SH(i))continue;
      mask[p]=1;n++;
    }
    const TL=p=>{let m=1e9;for(let dy=-1;dy<2;dy++)for(let dx=-1;dx<2;dx++)m=Math.min(m,L1(p*3,(p+dy*N+dx)*3));return m};
    return{mask,n,TL,SH};
  }
  blob({mask,TL,SH}){
    const N=SIZE,seen=new Uint8Array(N*N),R=4,parts=[];
    for(let s=0;s<N*N;s++)if(mask[s]&&!seen[s]){
      const q=[s],g=[];seen[s]=1;
      while(q.length){const k=q.pop(),x=k%N,y=(k-x)/N;g.push([x,y]);
        for(let yy=Math.max(0,y-R);yy<=Math.min(N-1,y+R);yy++)for(let xx=Math.max(0,x-R);xx<=Math.min(N-1,x+R);xx++){const j=yy*N+xx;if(mask[j]&&!seen[j]){seen[j]=1;q.push(j)}}}
      if(g.length>=9){let x=0,y=0;for(const z of g){x+=z[0];y+=z[1]}parts.push({g,x:x/g.length,y:y/g.length})}
    }
    if(!parts.length)return null;
    parts.sort((a,b)=>b.g.length-a.g.length);
    /* recolle empennage, tige, fût et pointe : morceaux alignés avec la direction de fuite */
    const main=parts.shift(),best=[...main.g];const[vx,vy]=lean(this.foot,main.x*MM-HALF,main.y*MM-HALF);
    const ext=g=>{let a=1e9,b=-1e9;for(const[x,y]of g){const t=(x-main.x)*vx+(y-main.y)*vy;if(t<a)a=t;if(t>b)b=t}return[a,b]};
    /* plus la caméra est proche, plus la fléchette paraît longue */
    const sx=Math.hypot(main.x*MM-HALF-this.foot.x,main.y*MM-HALF-this.foot.y)/Math.max(150,this.foot.z-60)/MM,GAP=Math.min(170,Math.max(85,sx*62)),LEN=Math.min(600,Math.max(430,sx*230));
    let E=ext(best);
    for(let ch=true;ch;){ch=false;
      for(let i=0;i<parts.length;i++){const c=parts[i],dx=c.x-main.x,dy=c.y-main.y,t=dx*vx+dy*vy,o=Math.abs(dx*vy-dy*vx),e=ext(c.g);
        if(o>Math.abs(t)*.42+6||e[1]<E[0]-GAP||e[0]>E[1]+GAP||Math.max(e[1],E[1])-Math.min(e[0],E[0])>LEN)continue;
        best.push(...c.g);E=[Math.min(E[0],e[0]),Math.max(E[1],e[1])];parts.splice(i--,1);ch=true}
    }
    if(best.length<70||best.length>16000)return null;
    /* parties fines (pointe, fût, tige) : épaisseur <= 13 px en travers de l'axe attendu */
    const on=new Uint8Array(N*N);for(const[x,y]of best)on[y*N+x]=1;
    const run=(x,y,s)=>{let k=0;for(;k<15;k++){const i=Math.round(x-vy*s*(k+1)),j=Math.round(y+vx*s*(k+1));if(i<0||j<0||i>=N||j>=N||!on[j*N+i])break}return k};
    const thin=best.filter(([x,y])=>run(x,y,1)+run(x,y,-1)<=12);
    this.dbg=thin;const a0=Math.atan2(vy,vx);let top=0,L=null;
    if(thin.length>=18){
      for(let a=-40;a<=40;a+=2){
        const t=a0+a*Math.PI/180,ux=Math.cos(t),uy=Math.sin(t),h=new Map();
        /* compte des tranches couvertes le long de la droite, pas des pixels : la longueur prime sur l'épaisseur */
        for(const[x,y]of thin){const o=Math.round((x*uy-y*ux)/3),q=Math.round((x*ux+y*uy)/2);let S=h.get(o);if(!S)h.set(o,S=new Set());S.add(q)}
        for(const[o,S]of h){const v=(S.size+.5*Math.max(h.get(o-1)?.size||0,h.get(o+1)?.size||0))*(1-Math.abs(a)/160);if(v>top){top=v;L={ux,uy,o:o*3}}}
      }
    }
    if(!L||top<9){                                                  /* seul l'empennage est visible : simple estimation */
      const X=main.x*MM-HALF,Y=main.y*MM-HALF,q=1-145/Math.max(300,this.foot.z),x=this.foot.x+(X-this.foot.x)*q,y=this.foot.y+(Y-this.foot.y)*q+27;
      return best.length>500?{x,y,sure:false,wire:0,len:0}:null;
    }
    for(let it=0;it<3;it++){                                        /* ajuste la droite */
      const f=thin.filter(([x,y])=>Math.abs(x*L.uy-y*L.ux-L.o)<(it?3.2:5));if(f.length<12)break;
      let mx=0,my=0;for(const[x,y]of f){mx+=x;my+=y}mx/=f.length;my/=f.length;let a=0,b=0,c=0;for(const[x,y]of f){a+=(x-mx)**2;b+=(x-mx)*(y-my);c+=(y-my)**2}
      const t=.5*Math.atan2(2*b,a-c);let ux=Math.cos(t),uy=Math.sin(t);if(ux*L.ux+uy*L.uy<0){ux=-ux;uy=-uy}
      if(ux*L.ux+uy*L.uy<.97)break;L={ux,uy,o:mx*uy-my*ux};
    }
    const ts=thin.filter(([x,y])=>Math.abs(x*L.uy-y*L.ux-L.o)<3.5).map(([x,y])=>x*L.ux+y*L.uy).sort((a,b)=>a-b);
    if(ts.length<12)return null;
    /* tronçons continus : on retient le plus proche de la caméra qui soit assez long pour être le fût */
    const seg=[];for(let i=0,j=0;i<ts.length;i++)if(i===ts.length-1||ts[i+1]-ts[i]>11){seg.push({i:j,k:i-j+1,l:ts[i]-ts[j]});j=i+1}
    const i0=(seg.find(z=>z.l>=22&&z.k>=40)||seg.reduce((p,q)=>q.k>p.k?q:p)).i;
    let lo=ts[i0];const len=ts.at(-1)-lo;if(len<14)return null;
    /* prolonge la pointe, fine et peu contrastée */
    const px=t=>[L.ux*t+L.uy*L.o,L.uy*t-L.ux*L.o];
    const at=t=>{const[X,Y]=px(t);let m=0;for(const w of[-1,0,1]){const x=Math.round(X-L.uy*w),y=Math.round(Y+L.ux*w);if(x>1&&y>1&&x<N-2&&y<N-2){const i=y*N+x;if(!SH(i*3))m=Math.max(m,TL(i))}}return m};
    let gap=0,t=lo-1;for(;t>lo-50&&gap<3;t--)if(at(t)>32){lo=t;gap=0;if(ts[i0]-lo>48)break}else gap++;
    const[X,Y]=px(lo),x=(X+.5)*MM-HALF,y=(Y+.5)*MM-HALF,w=wireDist(x,y);
    /* cohérence : l'empennage doit être à la bonne distance de la pointe */
    let ok=true;const wide=best.length-thin.length;
    if(wide>400){let cx=0,cy=0;const T=new Set(thin);let n=0;for(const z of best)if(!T.has(z)){cx+=z[0];cy+=z[1];n++}
      const d=Math.hypot(cx/n-X,cy/n-Y)*MM,k=140/Math.max(150,this.foot.z-140),ex=Math.hypot((x-this.foot.x)*k,(y-this.foot.y)*k-25);ok=d>ex*.6&&d<ex*1.45}
    return{x,y,sure:ok&&len>=40&&w>2.2,wire:w,len:len*MM};
  }
}
