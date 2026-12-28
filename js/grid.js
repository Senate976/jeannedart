/* Relevé des vrais fils de la cible : la lentille déforme, les cibles ne sont pas parfaites et le calage a une marge.
   On mesure, cible vide, l'écart (mm) de chaque fil et de chaque anneau ; chaque pointe est ensuite corrigée d'autant. */
import{rectify}from'./locate.js';
const N=800,HALF=200,S=2*HALF/N,RT=103,RD=166,med=a=>{const b=[...a].sort((x,y)=>x-y);return b.length?b[b.length>>1]:0};
const at=(g,x,y)=>{const u=(x+HALF)/S-.5,v=(y+HALF)/S-.5,a=Math.floor(u),b=Math.floor(v);if(a<0||b<0||a>N-2||b>N-2)return-1;const f=u-a,h=v-b,i=b*N+a;return(g[i]*(1-f)+g[i+1]*f)*(1-h)+(g[i+N]*(1-f)+g[i+N+1]*f)*h};
/* meilleur passage bas -> haut dans un profil (pas de 0,25 mm) : {t, force} */
function step(p,w,gap,lim){const m=p.length,h=(m-1)/2,C=[0];for(const v of p)C.push(C.at(-1)+v);let b={f:-1e9,t:0};const F=[];
  for(let j=w;j<m-w;j++){const f=(C[j+w+1]-C[j+gap+1]-(C[j-gap]-C[j-w]))/(w-gap);F[j]=f;if(Math.abs(j-h)*.25<=lim&&f>b.f)b={f,j}}
  if(b.j==null)return b;const a=F[b.j-1]??b.f,c=F[b.j+1]??b.f,d=a-2*b.f+c;return{f:b.f,t:(b.j-h+(d<0?Math.max(-.5,Math.min(.5,(a-c)/2/d)):0))*.25}}
function solve(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let j=i+1;j<n;j++)if(Math.abs(A[j][i])>Math.abs(A[p][i]))p=j;if(Math.abs(A[p][i])<1e-12)return null;[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];for(let j=i+1;j<n;j++){const f=A[j][i]/A[i][i];for(let k=i;k<n;k++)A[j][k]-=f*A[i][k];b[j]-=f*b[i]}}for(let i=n-1;i>=0;i--){for(let k=i+1;k<n;k++)b[i]-=A[i][k]*b[k];b[i]/=A[i][i]}return b}
/* image redressée -> {n fils lus, wire[20]:[a,b], ring[2][20], lined(x,y)} */
function lines(c){
  const g=new Float32Array(N*N),s=new Float32Array(N*N);
  for(let i=0;i<N*N;i++){const r=c[i*3],v=c[i*3+1],b=c[i*3+2];g[i]=(r+2*v+b)/4;s[i]=r-v}   /* rouge positif, vert négatif */
  const P=[];                                                       /* mesures : x, y, direction, écart */
  const prof=(q,x,y,dx,dy,L,sg)=>{const o=[];for(let k=-L*4;k<=L*4;k++)o.push(sg*at(q,x+dx*k*.25,y+dy*k*.25));return o};
  /* fils entre secteurs : passage noir / crème, à plusieurs rayons */
  const W=[];
  for(let i=0;i<20;i++){const a=(i*18+9)*Math.PI/180,sn=Math.sin(a),cs=Math.cos(a),sg=i%2?-1:1;
    for(const r of[44,52,60,68,76,84,92,114,121,128,135,142,149,155]){const L=Math.min(9,r*.13),w=Math.floor(L*4)-Math.floor(Math.min(4.5,r*.06)*4);if(w<6)continue;
      const e=step(prof(g,r*sn,-r*cs,cs,sn,L,sg),w,2,Math.min(4.5,r*.06));if(e.f>28)W.push({i,r,t:e.t,sg})}}
  if(W.length<90)return null;
  const bias=med(W.map(o=>o.t*o.sg));
  /* anneaux : milieu de la bande colorée, à plusieurs angles de chaque secteur */
  const R=[[],[]];
  for(let i=0;i<20;i++)for(const da of[-5,-2.5,0,2.5,5]){const a=(i*18+da)*Math.PI/180,sn=Math.sin(a),cs=Math.cos(a);
    [RT,RD].forEach((r,k)=>{const c=i%2?-1:1,u=step(prof(s,(r-4)*sn,-(r-4)*cs,sn,-cs,7,c),12,2,4),d=step(prof(s,(r+4)*sn,-(r+4)*cs,sn,-cs,7,-c),12,2,4);if(u.f>18&&d.f>18&&d.t-u.t<5&&d.t-u.t>-3)R[k].push({i,a,t:(u.t+d.t)/2,w:(d.t-u.t)/2})})}
  for(let i=0;i<20;i++){const a=(i*18+9)*Math.PI/180;for(const o of W)if(o.i===i)P.push([o.r*Math.sin(a),-o.r*Math.cos(a),Math.cos(a),Math.sin(a),o.t,o.sg])}
  R.forEach((L,k)=>L.forEach(o=>{const r=k?RD:RT;P.push([r*Math.sin(o.a),-r*Math.cos(o.a),Math.sin(o.a),-Math.cos(o.a),o.t,0])}));
  /* part lisse : déplacement projectif (8 paramètres) ; le fil brillant (et son ombre) décale le passage vers le noir,
     plus ou moins selon la lumière autour de la cible (5 paramètres). Moindres carrés robustes. */
  const Z=13,row=(x,y,dx,dy,t,sg)=>{const l=Math.hypot(x,y),c=x/l,n=y/l;x/=100;y/=100;const q=dx*x+dy*y;return[dx,dx*x,dx*y,dy,dy*x,dy*y,q*x,q*y,sg,sg*c,sg*n,sg*(c*c-n*n),2*sg*c*n]};let h=Array(Z).fill(0),lim=9;
  for(let k=0;k<6;k++){const M=h.map(()=>Array(Z).fill(0)),v=Array(Z).fill(0),E=P.map(p=>Math.abs(row(...p).reduce((z,f,j)=>z+f*h[j],0)-p[4]));if(k)lim=Math.max(1.2,med(E)*3);
    P.forEach((p,n)=>{if(E[n]>lim)return;const w=(1-(E[n]/lim)**2)**2,f=row(...p);for(let a=0;a<Z;a++){v[a]+=w*f[a]*p[4];for(let b=0;b<Z;b++)M[a][b]+=w*f[a]*f[b]}});for(let a=0;a<Z;a++)M[a][a]+=1e-3;const z=solve(M,v);if(!z)return null;h=z}
  const lis=(x,y)=>{x/=100;y/=100;const q=h[6]*x+h[7]*y;return[h[0]+h[1]*x+h[2]*y+q*x,h[3]+h[4]*x+h[5]*y+q*y]};
  if(Math.max(...[0,90,180,270].map(d=>Math.hypot(...lis(170*Math.sin(d*Math.PI/180),-170*Math.cos(d*Math.PI/180)))))>9)return null;
  /* reste propre à chaque fil : décalage + pente le long du fil */
  const wire=[...Array(20)].map((_,i)=>{const a=(i*18+9)*Math.PI/180,cs=Math.cos(a),sn=Math.sin(a),L=W.filter(o=>o.i===i).map(o=>{const[x,y]=lis(o.r*sn,-o.r*cs);return[(o.r-100)/50,o.t-x*cs-y*sn-o.sg*(h[8]+h[9]*sn-h[10]*cs+h[11]*(sn*sn-cs*cs)-2*h[12]*sn*cs)]});if(L.length<4)return[0,0];
    const m=med(L.map(o=>o[1])),K=L.filter(o=>Math.abs(o[1]-m)<1.6);if(K.length<4)return[0,0];let n=1.5,x=0,y=0,xx=1.5,xy=0;for(const[u,t]of K){n++;x+=u;y+=t;xx+=u*u;xy+=u*t}const D=n*xx-x*x,b=(n*xy-x*y)/D;const cl=(v,z)=>Math.max(-z,Math.min(z,v));return[cl((y-b*x)/n,3),cl(b,1)]});
  const ring=R.map((L,k)=>[...Array(20)].map((_,i)=>{const r=k?RD:RT,q=L.filter(o=>o.i===i).map(o=>{const[x,y]=lis(r*Math.sin(o.a),-r*Math.cos(o.a));return o.t-x*Math.sin(o.a)+y*Math.cos(o.a)});return q.length<3?0:Math.max(-2.5,Math.min(2.5,med(q)))*.9}));
  const lined=(x,y)=>{
    const r=Math.hypot(x,y),[lx,ly]=lis(x,y);if(r<1)return[x-lx,y-ly];const sn=x/r,cs=-y/r,d=(Math.atan2(x,-y)*180/Math.PI+360)%360;
    const mix=(z,q)=>{const i=Math.floor(q),f=q-i;return z((i+40)%20)*(1-f)+z((i+41)%20)*f};
    const u=Math.max(-1.2,Math.min(1.4,(r-100)/50)),k=Math.min(1,r/44),t=mix(i=>wire[i][0]+wire[i][1]*u,(d-9)/18)*k,p=d/18,
      a=mix(i=>ring[0][i],p),b=mix(i=>ring[1][i],p),e=r<RT?a*Math.max(0,(r-30)/(RT-30)):r>RD?b:a+(b-a)*(r-RT)/(RD-RT);
    return[x-lx-t*cs-e*sn,y-ly-t*sn+e*cs];
  };
  return{n:W.length,bias,wire,ring,h,lined};
}
/* Bords réels des couronnes : le triple et le double font 8 mm selon la norme, mais plutôt 10 mm sur beaucoup de cibles.
   Milieu du saut de couleur (fil compris), médiane sur tout le tour. */
const EDGE=[99,107,162,170],WAIT=[97.6,107,160.6,170];
function edges(c,lined){
  const P=(x,y)=>{const u=(x+HALF)/S-.5,v=(y+HALF)/S-.5,a=Math.floor(u),b=Math.floor(v);if(a<0||b<0||a>N-2||b>N-2)return null;const f=u-a,h=v-b,i=(b*N+a)*3;return[0,1,2].map(k=>(c[i+k]*(1-f)+c[i+3+k]*f)*(1-h)+(c[i+N*3+k]*(1-f)+c[i+N*3+3+k]*f)*h)};
  return EDGE.map((r0,e)=>{const E=[],k=6,far=9;
    for(let j=0;j<20;j++)for(const f of[-6,-4,-2,0,2,4,6]){const a=(j*18+f)*Math.PI/180,sn=Math.sin(a),cs=Math.cos(a),L=[];
      for(let i=0;i<=36;i++){const r=r0-far+i*.5,q=P(r*sn,-r*cs);if(!q)break;L.push(q)}if(L.length<37)continue;
      const F=[];for(let i=k+1;i<36-k;i++){let d=0;for(let z=0;z<3;z++){let l=0,q=0;for(let m=1;m<=k;m++){l+=L[i-m][z];q+=L[i+m][z]}d+=((l-q)/k)**2}F.push(Math.sqrt(d))}
      let b=0;for(let i=1;i<F.length;i++)if(F[i]>F[b])b=i;if(F[b]<30||b<1||b>F.length-2)continue;let q=0,w=0;for(let i=b;i>=0&&F[i]>.8*F[b];i--){const g=F[i]-.78*F[b];q+=g*i;w+=g}for(let i=b+1;i<F.length&&F[i]>.8*F[b];i++){const g=F[i]-.78*F[b];q+=g*i;w+=g}
      const r=r0-far+(q/w+k+1)*.5;E.push(Math.hypot(...lined(r*sn,-r*cs)))}
    E.sort((a,b)=>a-b);const m=E[E.length>>1],z=E.length>>2;return E.length>35&&E[E.length-1-z]-E[z]<3&&m>r0-4.5&&m<r0+3?m:WAIT[e]});
}
/* im, H (mm -> image) -> {fix(x,y) : position sur la cible officielle, raw : l'inverse} */
export function measure(im,H){
  const c=rectify(im,H,N,HALF),l=lines(c),lined=l?.lined||((x,y)=>[x,y]),B=edges(c,lined);
  for(const i of[0,2])if(B[i+1]-B[i]<6||B[i+1]-B[i]>12.5){B[i]=WAIT[i];B[i+1]=WAIT[i+1]}
  const K=[[20,20],...B.map((b,i)=>[b,EDGE[i]])];
  const band=r=>{if(r<=20)return r;for(let i=1;i<5;i++)if(r<=K[i][0]){const[a,b]=K[i-1],[p,q]=K[i];return b+(r-a)*(q-b)/(p-a)}return r+170-B[3]};
  const fix=(x,y)=>{const[u,v]=lined(x,y),r=Math.hypot(u,v)||1,k=band(r)/r;return[u*k,v*k]};
  /* position corrigée -> position vue, pour marquer une photo */
  const raw=(x,y)=>{let u=x,v=y;for(let k=0;k<9;k++){const[a,b]=fix(u,v);u+=x-a;v+=y-b}return[u,v]};
  return{...l,n:l?.n||0,B,fix,raw};
}
