import{fromTaps,CORNERS,project,homography}from'./vision.js';
import{calibrate}from'./ai.js';
import{Live}from'./tracker.js';
import{run,warm}from'./engine.js';
const HOT=[['tip',8,304],['fine',8,96]];
let T=null,nf=0,busy=Promise.resolve();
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
self.onmessage=e=>{const m=e.data;busy=busy.then(()=>handle(m)).catch(x=>{postMessage({k:'err',e:String(x?.message||x).slice(0,120),d:m.k});if(m.k==='frame'){try{T?.reset()}catch{}postMessage({k:'ack',n:0})}})};
async function handle(m){
  if(m.k==='detect'){
    const i=im(m);let l=0,n=0;for(let k=0;k<i.data.length;k+=4*97){l+=i.data[k]+i.data[k+1]+i.data[k+2];n+=3}l/=n;
    if(m.taps){const r=fromTaps(m.taps,i);return postMessage({k:'detect',pts:r?.pts,score:r?.score??0,ok:!!r?.ok,sure:true,light:l})}
    const t=performance.now(),r=l<12?null:await calibrate(i,run);
    postMessage({k:'detect',pts:r&&CORNERS.map(c=>project(r.H,...c)),score:r?r.conf:0,ok:!!r&&r.n>=24&&r.err<4.5,sure:!!r?.sure,strong:!!r?.strong,light:l,n:r?.n??0,ms:performance.now()-t});
  }
  else if(m.k==='init'){postMessage({k:'state',s:'init'});await warm(...HOT);T=new Live(homography(m.pts),m.W,m.H,{dart:d=>postMessage({k:'dart',d}),fix:d=>postMessage({k:'fix',d}),cleared:()=>postMessage({k:'cleared'}),top:p=>postMessage({k:'top',p}),miss:d=>postMessage({k:'miss',d}),fell:d=>postMessage({k:'fell',d}),state:s=>postMessage({k:'state',s})},m.full,run,(i,H)=>calibrate(i,run,H),m.hand)}
  else if(m.k==='warm')await warm(...HOT);
  else if(m.k==='reset')T?.reset();
  else if(m.k==='over')T?.over();
  /* avant / après de la dernière flèche, à la demande du joueur */
  else if(m.k==='shot'){const s=T?.shot||(T?.ref&&{before:T.ref.im,after:T.ref.im});postMessage({k:'shot',W:s?.after.width,H:s?.after.height,a:s?.before.data.slice(),b:s?.after.data.slice()})}
  else if(m.k==='photo'){const r=T?.photo(m.L);postMessage({k:'photo',r},r?[r.data.buffer]:[])}
  else if(m.k==='frame'){
    if(T&&m.W===T.W&&m.H===T.h)await T.feed(im(m),m.t);else m.f?.close();
    /* aperçu : cible redressée, zones changées en rose */
    let view=null;if(T?.c&&m.view&&++nf%3===0){const c=T.c,k=T.mask;view=new Uint8ClampedArray(150*150*4);for(let i=0;i<22500;i++){const on=k&&k[i];view[i*4]=on?255:c[i*3];view[i*4+1]=on?0:c[i*3+1];view[i*4+2]=on?200:c[i*3+2];view[i*4+3]=255}}
    postMessage({k:'ack',n:T?.darts.length??0,ch:T?.n??0,ms:T?.ms,view});
  }
}
