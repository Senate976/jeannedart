import{fromTaps,CORNERS,project,homography}from'./vision.js';
import{calibrate}from'./ai.js';
import{Live,occupied}from'./tracker.js';
import{run,warm}from'./pool.js';
import{thin}from'./queue.js';
const HOT=[['tip',8,304],['tip',8,176],['fine',8,96]];
let T=null,nf=0,on=false,newest=0;const Q=[];
let cv=null,cx=null;
function im(m){
  if(!m.f)return{data:new Uint8ClampedArray(m.buf),width:m.W,height:m.H};
  try{
    if(!cv||cv.width!==m.W||cv.height!==m.H){cv=new OffscreenCanvas(m.W,m.H);cx=cv.getContext('2d',{willReadFrequently:true})}
    cx.drawImage(m.f,...m.at,0,0,m.W,m.H);
    if(m.chk){const a=new Uint8ClampedArray(m.chk),c=new OffscreenCanvas(24,24),x=c.getContext('2d');x.drawImage(m.f,...m.at,0,0,24,24);const b=x.getImageData(0,0,24,24).data;let s=0;for(let i=0;i<a.length;i++)s+=Math.abs(a[i]-b[i]);if(s/a.length>14)throw new Error('image différente')}
    return cx.getImageData(0,0,m.W,m.H);
  }finally{m.f.close()}
}
const fail=(x,d)=>{postMessage({k:'err',e:String(x?.message||x).slice(0,120),d});if(d==='frame'){try{T?.reset()}catch{}}};
/* L'image est rangée tout de suite, avec son heure : pendant une lecture, on continue de regarder la cible */
self.onmessage=e=>{const m=e.data;
  if(m.k==='frame'){
    try{const i=im(m);newest=m.t;Q.push({k:'frame',t:m.t,W:m.W,H:m.H,im:i});const F=Q.filter(q=>q.im),k=F.length;if(k>1){thin(F,undefined,T&&((a,b)=>T.same(a,b)));if(F.length<k){const s=new Set(F);for(let j=Q.length-1;j>=0;j--)if(Q[j].im&&!s.has(Q[j]))Q.splice(j,1)}}}catch(x){fail(x,'frame')}
    postMessage({k:'ack',n:T?.darts.length??0,ch:T?.n??0,ms:T?.ms,q:Q.length,l:lum(),view:view(m)});
  }else{if(m.k==='init'||m.k==='reset')for(let j=Q.length-1;j>=0;j--)if(Q[j].im)Q.splice(j,1);Q.push(m)}
  pump()};
async function pump(){if(on)return;on=true;while(Q.length){const m=Q.shift();try{await handle(m)}catch(x){fail(x,m.k)}}on=false}
/* clarté moyenne de la cible, 0 à 255 */
function lum(){const c=T?.c;if(!c)return 255;let s=0,n=0;for(let i=1;i<c.length;i+=93)if(c[i]>=0){s+=c[i];n++}return n?s/n:255}
/* aperçu : cible redressée, zones changées en rose */
function view(m){
  if(!(T?.c&&m.view&&++nf%3===0))return null;const c=T.c,k=T.mask,v=new Uint8ClampedArray(150*150*4);for(let i=0;i<22500;i++){const on=k&&k[i];v[i*4]=on?255:c[i*3];v[i*4+1]=on?0:c[i*3+1];v[i*4+2]=on?200:c[i*3+2];v[i*4+3]=255}return v}
async function handle(m){
  if(m.k==='detect'){
    const i=im(m);let l=0,n=0;for(let k=0;k<i.data.length;k+=4*97){l+=i.data[k]+i.data[k+1]+i.data[k+2];n+=3}l/=n;
    if(m.taps){const r=fromTaps(m.taps,i);return postMessage({k:'detect',pts:r?.pts,score:r?.score??0,ok:!!r?.ok,sure:true,light:l})}
    const t=performance.now(),r=l<12?null:await calibrate(i,run);
    const ok=!!r&&r.n>=24&&r.err<4.5;let full=false;if(ok&&m.look)try{full=await occupied(i,r.H,run,{W:m.W,H:m.H,x:0,y:0})}catch{}
    postMessage({k:'detect',full,pts:r&&CORNERS.map(c=>project(r.H,...c)),score:r?r.conf:0,ok,sure:!!r?.sure,strong:!!r?.strong,light:l,n:r?.n??0,ms:performance.now()-t});
  }
  else if(m.k==='init'){postMessage({k:'state',s:'init'});if(m.seed)warm(...HOT).catch(()=>{});else await warm(...HOT);T=new Live(homography(m.pts),m.W,m.H,{dart:d=>postMessage({k:'dart',d}),fix:d=>postMessage({k:'fix',d}),cleared:()=>postMessage({k:'cleared'}),top:p=>postMessage({k:'top',p}),miss:d=>postMessage({k:'miss',d}),fell:d=>postMessage({k:'fell',d}),state:s=>postMessage({k:'state',s})},m.full,run,(i,H)=>calibrate(i,run,H),m.hand);if(m.seed)T.seed({data:new Uint8ClampedArray(m.seed),width:m.W,height:m.H},m.t,m.fine)}
  else if(m.k==='warm')await warm(...HOT);
  else if(m.k==='reset')T?.reset();
  else if(m.k==='over')T?.over();
  /* avant / après de la dernière flèche, à la demande du joueur */
  else if(m.k==='shot'){const s=T?.shot||(T?.ref&&{before:T.ref.im,after:T.ref.im});postMessage({k:'shot',W:s?.after.width,H:s?.after.height,a:s?.before.data.slice(),b:s?.after.data.slice()})}
  else if(m.k==='photo'){const r=T?.photo(m.L);postMessage({k:'photo',r},r?[r.data.buffer]:[])}
  else if(m.k==='frame'&&T&&m.W===T.W&&m.H===T.h){T.back=newest-m.t;await T.feed(m.im,m.t)}
}
