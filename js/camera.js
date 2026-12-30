/* Caméra : flux vidéo, recadrage pleine résolution autour de la cible, envoi au détecteur */
import{CORNERS,project,homography}from'./vision.js';
import{EVERY}from'./queue.js';
/* Même cible retrouvée ailleurs dans l'image : garde le sens du 20 */
export function sameUp(pts,old){
  const ang=H=>{const a=project(H,0,0),b=project(H,0,-100);return Math.atan2(b[1]-a[1],b[0]-a[0])},h=homography(pts),z=ang(homography(old));let best=null;
  for(let k=0;k<20;k++){const a=k*Math.PI/10,s=Math.sin(a),o=Math.cos(a),H=[h[0]*o+h[1]*s,h[1]*o-h[0]*s,h[2],h[3]*o+h[4]*s,h[4]*o-h[3]*s,h[5],h[6]*o+h[7]*s,h[7]*o-h[6]*s,h[8]],d=Math.abs(Math.atan2(Math.sin(ang(H)-z),Math.cos(ang(H)-z)));if(!best||d<best.d)best={d,H}}
  return CORNERS.map(c=>project(best.H,...c));
}
export class Camera{
  constructor(on){this.on=on;this.stream=null;this.video=document.createElement('video');Object.assign(this.video,{muted:true,playsInline:true,autoplay:true});this.video.setAttribute('playsinline','');
    this.cv=document.createElement('canvas');this.cx=this.cv.getContext('2d',{willReadFrequently:true});this.pts=null;this.crop=null;this.n=0;this.blur=0;this.hand=false}
  get live(){return!!this.stream?.getVideoTracks().some(t=>t.readyState==='live')}
  async start(mic){
    if(!navigator.mediaDevices?.getUserMedia)throw Object.assign(new Error('no camera'),{name:'NotFoundError'});
    const video={facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}},audio={echoCancellation:true,noiseSuppression:true};
    try{this.stream=await navigator.mediaDevices.getUserMedia({video,audio:mic?audio:false})}
    catch(e){if(!mic)throw e;this.stream=await navigator.mediaDevices.getUserMedia({video});this.noMic=true}
    this.stream.getVideoTracks()[0].onended=()=>this.on.lost?.();
    this.video.srcObject=this.stream;await this.video.play().catch(()=>{});
    for(let i=0;i<100&&!this.video.videoWidth;i++)await new Promise(r=>setTimeout(r,50));
    if(!this.wk){this.wk=new Worker(new URL('./vision-worker.js',import.meta.url),{type:'module'});this.wk.onmessage=e=>this.msg(e.data);this.wk.onerror=e=>{e.preventDefault?.();this.wait=false;this.det?.({score:0});this.det=null;this.on.error?.({e:e.message||'analyse impossible',d:'worker'})}}
  }
  msg(m){
    if(m.k==='ack'){this.wait=false;this.n=m.n;this.q=m.q||0;this.light=m.l??255;const t=performance.now();this.fps=(this.fps||10)*.9+100/Math.max(20,t-(this.ta||0));this.ta=t;this.on.frame?.(m)}
    else if(m.k==='err'){if(m.d==='frame')this.bm=false;this.det?.({score:0});this.det=null;this.on.error?.(m)}
    else if(m.k==='photo'){this.ph?.(m.r);this.ph=null}
    else if(m.k==='shot'){this.sh?.(m);this.sh=null}
    else if(m.k==='fix')this.on.fix?.(m.d)
    else if(m.k==='top'){const c=this.crop;if(c){const k=c.W/c.w;this.pts=m.p.map(p=>[p[0]/k+c.x,p[1]/k+c.y]);this.hand=false}}
    else if(m.k==='detect'){this.det?.(m);this.det=null}
    else if(m.k==='miss')this.on.miss?.(m.d);
    else if(m.k==='fell'){this.n--;this.on.fell?.(m.d)}
    else if(m.k==='cleared'){this.n=0;this.on.cleared()}
    else if(m.k==='dart'){this.n++;this.on.dart(m.d)}
    else if(m.k==='state')this.state(m.s);
  }
  state(s){this.st=s;this.on.state(s);clearTimeout(this.rl);if(s==='moved')this.rl=setTimeout(()=>this.relock(),600)}
  /* Cible perdue (téléphone déplacé, tourné) : on la cherche dans l'image entière, sans rien demander */
  async relock(){
    if(this.st!=='moved'||!this.live||!this.on.watch?.())return;const old=this.pts,turn=this.crop?0:1;
    if(!this.det&&!document.hidden){const r=await this.detect();if(this.st!=='moved'||!this.live||!this.on.watch?.())return;
      /* les chiffres décident ; illisibles, on insiste, puis on garde l'ancien sens */
      if(r.ok&&r.n>=45){const read=r.sure&&(!this.hand||r.strong);if(read||this.hand&&!turn||++this.blur>3){this.blur=0;this.track(read||!old||turn?r.pts:sameUp(r.pts,old),this.hand&&!read);return this.on.relock?.()}}else this.blur=0}
    this.rl=setTimeout(()=>this.relock(),1500);
  }
  grab(x,y,w,h,W,H){this.cv.width=W;this.cv.height=H;this.cx.drawImage(this.video,x,y,w,h,0,0,W,H);return this.cx.getImageData(0,0,W,H).data.buffer}
  /* Cherche la cible ; renvoie {pts (pixels vidéo), score} */
  detect(taps){
    const v=this.video,k=Math.min(1,1920/Math.max(v.videoWidth,v.videoHeight)),W=Math.round(v.videoWidth*k),H=Math.round(v.videoHeight*k),buf=this.grab(0,0,v.videoWidth,v.videoHeight,W,H);
    return new Promise(r=>{this.det=m=>r({score:m.score,ok:m.ok,sure:m.sure,strong:m.strong,light:m.light,n:m.n,pts:m.pts?.map(p=>[p[0]/k,p[1]/k])});this.wk.postMessage({k:'detect',buf,W,H,taps:taps?.map(p=>[p[0]*k,p[1]*k])},[buf])});
  }
  warm(){if(!this.hot){this.hot=true;this.wk?.postMessage({k:'warm'})}}
  /* Valide le calage et lance le suivi */
  track(pts,hand=this.hand){
    this.pts=pts;this.hand=!!hand;const v=this.video,c=[0,1].map(i=>pts.reduce((s,p)=>s+p[i],0)/4),r=[0,1].map(i=>Math.max(...pts.map(p=>Math.abs(p[i]-c[i])))*1.95);
    const x=Math.max(0,Math.floor(c[0]-r[0])),y=Math.max(0,Math.floor(c[1]-r[1])),w=Math.min(v.videoWidth,Math.ceil(c[0]+r[0]))-x,h=Math.min(v.videoHeight,Math.ceil(c[1]+r[1]))-y,k=Math.min(1,1500/Math.max(w,h));
    this.crop={x,y,w,h,W:Math.round(w*k),H:Math.round(h*k),vw:v.videoWidth,vh:v.videoHeight};
    this.view={cx:c[0]/v.videoWidth,cy:c[1]/v.videoHeight,w:Math.max(r[0],r[1])*1.5/v.videoWidth};
    this.wk.postMessage({k:'init',hand:this.hand,pts:pts.map(p=>[(p[0]-x)*k,(p[1]-y)*k]),W:this.crop.W,H:this.crop.H,full:{W:v.videoWidth*k,H:v.videoHeight*k,x:x*k,y:y*k}});
    this.wait=false;this.n=0;clearInterval(this.tm);this.tm=setInterval(()=>this.tick(),45);
  }
  tick(){
    const v=this.video,c=this.crop;if(this.wait&&performance.now()-this.ts>9000)this.wait=false;if(this.wait||!c||v.readyState<2||document.hidden||performance.now()-(this.ts||0)<(this.idle?220:this.q>1?EVERY:0))return;
    if(v.videoWidth!==c.vw||v.videoHeight!==c.vh){clearInterval(this.tm);this.crop=null;this.state('moved');return}
    this.wait=true;this.ts=performance.now();this.send('frame');
  }
  /* L'image part telle quelle vers le détecteur, qui la réduit et la lit de son côté : l'écran reste fluide */
  send(k){
    const c=this.crop;if(!c)return;const base={k,W:c.W,H:c.H,t:performance.now(),view:this.preview};
    if(this.bm!==false&&typeof OffscreenCanvas!=='undefined'&&typeof VideoFrame!=='undefined'){
      let f=null;try{f=new VideoFrame(this.video,{timestamp:base.t*1e3|0});if(f.displayWidth!==c.vw||f.displayHeight!==c.vh){f.close();f=null;this.bm=false}}catch{f?.close();f=null;this.bm=false}
      /* premières images : une vignette lue à l'ancienne sert de contrôle (image tournée, vide…) */
      if(f){this.sent=(this.sent||0)+1;const chk=this.sent<4?this.grab(c.x,c.y,c.w,c.h,24,24):null;this.wk.postMessage({...base,f,at:[c.x,c.y,c.w,c.h],chk},[f]);return}
    }
    const buf=this.grab(c.x,c.y,c.w,c.h,c.W,c.H);this.wk.postMessage({...base,buf},[buf])}
  /* Image avant | après de la dernière flèche, en JPEG */
  async shot(note){const m=await new Promise(r=>{this.sh=r;this.wk.postMessage({k:'shot'})});if(!m.a)return null;const c=document.createElement('canvas');c.width=m.W*2;c.height=m.H+40;const x=c.getContext('2d');x.putImageData(new ImageData(m.a,m.W,m.H),0,0);x.putImageData(new ImageData(m.b,m.W,m.H),m.W,0);x.fillStyle='#fff';x.font='22px sans-serif';x.fillText(note,8,m.H+28);return c.toDataURL('image/jpeg',.93)}
  /* Gros plan de la volée pour l'adversaire : {jpeg, p: places des pointes} ; L : positions en mm */
  async photo(L){
    if(!this.wk||!this.crop)return null;const r=await new Promise(ok=>{this.ph=ok;this.wk.postMessage({k:'photo',L});setTimeout(()=>ok(null),4000)});if(!r)return null;
    const a=document.createElement('canvas'),c=document.createElement('canvas');a.width=a.height=r.S;a.getContext('2d').putImageData(new ImageData(r.data,r.S,r.S),0,0);
    c.width=c.height=720;const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(a,0,0,720,720);
    const b=await new Promise(ok=>c.toBlob(ok,'image/jpeg',.82));return b&&{jpeg:new Uint8Array(await b.arrayBuffer()),p:r.p};
  }
  /* Volée validée : le comptage repart seul dès que les flèches sont retirées */
  over(){this.wk?.postMessage({k:'over'})}
  reset(){this.n=0;this.wk?.postMessage({k:'reset'})}
  mute(m){this.stream?.getAudioTracks().forEach(t=>t.enabled=!m)}
  stop(){clearInterval(this.tm);clearTimeout(this.rl);this.st='';this.idle=false;this.stream?.getTracks().forEach(t=>t.stop());this.stream=null;this.crop=this.pts=this.view=null;this.video.srcObject=null}
}
