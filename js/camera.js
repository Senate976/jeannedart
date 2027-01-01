/* Caméra : flux vidéo, recadrage pleine résolution autour de la cible, envoi au détecteur */
import{CORNERS,project,homography}from'./vision.js';
import{EVERY}from'./queue.js';
const REST=Math.max(EVERY,140);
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
    this.stream.getVideoTracks()[0].onended=()=>this.on.lost?.();this.lens=null;this.back1=false;
    this.video.srcObject=this.stream;await this.video.play().catch(()=>{});
    for(let i=0;i<100&&!this.video.videoWidth;i++)await new Promise(r=>setTimeout(r,50));
    if(!this.wk){this.wk=new Worker(new URL('./vision-worker.js',import.meta.url),{type:'module'});this.wk.onmessage=e=>this.msg(e.data);this.wk.onerror=e=>{e.preventDefault?.();this.wait=false;this.det?.({score:0});this.det=null;this.on.error?.({e:e.message||'analyse impossible',d:'worker'})}}
  }
  /* Cible trop grande pour l'image (téléphone tout près, sur l'anneau lumineux) : dézoome, sinon passe à l'objectif grand-angle.
     Renvoie true si la vue a changé ; à rappeler tant que la cible n'entre pas */
  async widen(){
    const old=this.stream?.getVideoTracks()[0];if(!old||this.widening)return false;this.widening=true;
    try{
      const c=old.getCapabilities?.()||{},z=old.getSettings?.().zoom;
      if(c.zoom&&z>c.zoom.min+.01){await old.applyConstraints({advanced:[{zoom:c.zoom.min}]}).catch(()=>{});const n=old.getSettings().zoom;if(n<z-.01){await new Promise(r=>setTimeout(r,400));return true}}
      if(!this.lens){
        const L=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'&&d.deviceId),me=old.getSettings?.().deviceId,front=/front|avant|user|facetime|selfie/i,wide=/ultra|0[.,]5/i,tele=/tele|télé|t[eé]l[eé]objectif/i;
        this.home=me;this.lens=L.filter(d=>d.deviceId!==me&&d.label&&!front.test(d.label)&&!tele.test(d.label)).sort((a,b)=>wide.test(b.label)-wide.test(a.label)).map(d=>d.deviceId)}
      const id=this.lens.shift();if(!id){if(this.home&&old.getSettings?.().deviceId!==this.home&&!this.back1){this.back1=true;return await this.lensTo(this.home)}return false}
      return await this.lensTo(id);
    }catch{return false}finally{this.widening=false}
  }
  /* Cible petite dans l'image : la caméra passe en 4K si elle le peut. Deux fois plus de détails pour lire les pointes de loin */
  async sharper(){
    const t=this.stream?.getVideoTracks()[0],v=this.video;if(!t||this.widening||t===this.hd||Math.max(v.videoWidth,v.videoHeight)>2600)return false;this.hd=t;this.widening=true;
    try{const w=v.videoWidth,c=t.getCapabilities?.(),m=c?.width?.max;if(m&&m<2500)return false;
      await t.applyConstraints({width:{ideal:3840},height:{ideal:2160},frameRate:{ideal:30}});for(let i=0;i<30&&v.videoWidth===w;i++)await new Promise(r=>setTimeout(r,60));
      if(v.videoWidth===w)return false;await new Promise(r=>setTimeout(r,300));return v.videoWidth>w}catch{return false}finally{this.widening=false}
  }
  /* Luminosité réglée sur la cible, pas sur la pièce : un anneau lumineux brûle les cases blanches, une pièce sombre éteint tout. Renvoie true si l'image va changer */
  async expose(pts){
    const t=this.stream?.getVideoTracks()[0],v=this.video,W=v.videoWidth,H=v.videoHeight;if(!t||this.widening)return false;
    const c=t.getCapabilities?.().exposureCompensation;if(!c||!(c.max>c.min))return false;if(this.ev?.t!==t)this.ev={t,n:0,v:t.getSettings?.().exposureCompensation||0};const e=this.ev;if(e.n>7)return false;
    const k=360/Math.max(W,H),g=this.ec??=document.createElement('canvas');g.width=Math.round(W*k);g.height=Math.round(H*k);const x=g.getContext('2d',{willReadFrequently:true});x.drawImage(v,0,0,g.width,g.height);const d=x.getImageData(0,0,g.width,g.height).data,M=homography(pts),L=[];let b=0;
    for(let r=20;r<165;r+=9)for(let a=0;a<60;a++){const p=project(M,r*Math.cos(a*Math.PI/30),r*Math.sin(a*Math.PI/30)),X=Math.round(p[0]*k),Y=Math.round(p[1]*k);if(X<0||Y<0||X>=g.width||Y>=g.height)continue;const i=(Y*g.width+X)*4;L.push((d[i]+d[i+1]+d[i+2])/3);if(Math.min(d[i],d[i+1],d[i+2])>=249)b++}
    if(L.length<400)return false;b/=L.length;const m=L.sort((p,q)=>p-q)[L.length*.85|0];
    /* s'assombrit dès que des cases brûlent ; ne s'éclaircit que si rien ne brûle, pour ne pas osciller */
    const s=b>.06?(b>.2?-1:-.5):m<145&&b<.01&&!e.down?(m<75?1:.5):0;if(!s)return false;if(s<0)e.down=true;
    const n=Math.max(c.min,Math.min(c.max,Math.round((e.v+s)/(c.step||.1))*(c.step||.1)));if(Math.abs(n-e.v)<.05)return false;e.n++;
    try{await t.applyConstraints({advanced:[{...(c.zoom?{zoom:t.getSettings().zoom}:{}),exposureCompensation:n}]});e.v=n;await new Promise(r=>setTimeout(r,450));return true}catch{e.n=99;return false}
  }
  /* Le téléphone a reculé : l'objectif principal, plus net, revient */
  async narrow(){
    const old=this.stream?.getVideoTracks()[0];if(!old||this.widening)return false;this.widening=true;
    try{const g=old.getSettings?.()||{},c=old.getCapabilities?.()||{};
      if(this.home&&g.deviceId!==this.home){this.lens=null;this.back1=false;return await this.lensTo(this.home)}
      if(c.zoom&&c.zoom.min<.99&&g.zoom<.99){await old.applyConstraints({advanced:[{zoom:1}]}).catch(()=>{});await new Promise(r=>setTimeout(r,400));return true}
      return false}catch{return false}finally{this.widening=false}
  }
  /* Change d'objectif sans toucher au micro. En cas d'échec, l'ancien revient */
  async lensTo(id){
    const st=this.stream,old=st.getVideoTracks()[0],was=old.getSettings?.().deviceId,open=d=>navigator.mediaDevices.getUserMedia({video:{deviceId:{exact:d},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}}});
    old.onended=null;old.stop();let n=null,ok=true;try{n=await open(id)}catch{ok=false;n=was?await open(was).catch(()=>null):null}
    if(!n||this.stream!==st){n?.getTracks().forEach(t=>t.stop());if(this.stream===st)this.on.lost?.();return false}
    const t=n.getVideoTracks()[0];t.onended=()=>this.on.lost?.();st.removeTrack(old);st.addTrack(t);this.crop=null;this.video.srcObject=st;await this.video.play().catch(()=>{});
    for(let i=0;i<40&&!this.video.videoWidth;i++)await new Promise(r=>setTimeout(r,50));await new Promise(r=>setTimeout(r,350));return ok;
  }
  msg(m){
    if(m.k==='ack'){this.wait=false;this.n=m.n;this.q=m.q||0;this.light=m.l??255;const t=performance.now();if(!(m.ch<9)||m.q>1||this.st!=='ready')this.act=t;this.fps=(this.fps||10)*.9+100/Math.max(20,t-(this.ta||0));this.ta=t;this.on.frame?.(m)}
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
  detect(taps,look=false){
    const v=this.video,k=Math.min(1,1920/Math.max(v.videoWidth,v.videoHeight)),W=Math.round(v.videoWidth*k),H=Math.round(v.videoHeight*k),buf=this.grab(0,0,v.videoWidth,v.videoHeight,W,H);
    return new Promise(r=>{this.det=m=>r({score:m.score,ok:m.ok,sure:m.sure,strong:m.strong,light:m.light,n:m.n,full:m.full,pts:m.pts?.map(p=>[p[0]/k,p[1]/k])});this.wk.postMessage({k:'detect',look,buf,W,H,taps:taps?.map(p=>[p[0]*k,p[1]*k])},[buf])});
  }
  /* vignette de l'image entière, pour savoir si quelque chose a bougé */
  thumb(){const v=this.video;if(!v.videoWidth)return null;try{const d=new Uint8ClampedArray(this.grab(0,0,v.videoWidth,v.videoHeight,48,48)),o=new Uint8Array(2304);for(let i=0;i<2304;i++)o[i]=(d[i*4]+d[i*4+1]+d[i*4+2])/3;return o}catch{return null}}
  warm(){if(!this.hot){this.hot=true;this.wk?.postMessage({k:'warm'})}}
  /* Cadre autour de la cible */
  frame(pts){
    const v=this.video,c=[0,1].map(i=>pts.reduce((s,p)=>s+p[i],0)/4),r=[0,1].map(i=>Math.max(...pts.map(p=>Math.abs(p[i]-c[i])))*1.95);
    const x=Math.max(0,Math.floor(c[0]-r[0])),y=Math.max(0,Math.floor(c[1]-r[1])),w=Math.min(v.videoWidth,Math.ceil(c[0]+r[0]))-x,h=Math.min(v.videoHeight,Math.ceil(c[1]+r[1]))-y,k=Math.min(1,1500/Math.max(w,h));
    return{x,y,w,h,k,W:Math.round(w*k),H:Math.round(h*k),vw:v.videoWidth,vh:v.videoHeight,view:{cx:c[0]/v.videoWidth,cy:c[1]/v.videoHeight,w:Math.max(r[0],r[1])*1.5/v.videoWidth}}}
  /* Photo de la cible vide, prise quand le doigt se pose sur Valider : le téléphone n'a pas encore bougé */
  still(pts){try{const c=this.frame(pts);this.seed={pts,t:performance.now(),buf:this.grab(c.x,c.y,c.w,c.h,c.W,c.H)}}catch{this.seed=null}}
  /* Valide le calage et lance le suivi */
  track(pts,hand=this.hand,empty=false){
    if(empty&&!(this.seed?.pts===pts&&performance.now()-this.seed.t<4000))this.still(pts);const sd=empty?this.seed:null;this.seed=null;
    this.pts=pts;this.hand=!!hand;const v=this.video,{view,...c}=this.frame(pts),{x,y,k}=c;this.crop=c;this.view=view;
    this.wk.postMessage({k:'init',seed:sd?.buf,fine:!!sd&&!this.hand,t:sd?.t,hand:this.hand,pts:pts.map(p=>[(p[0]-x)*k,(p[1]-y)*k]),W:this.crop.W,H:this.crop.H,full:{W:v.videoWidth*k,H:v.videoHeight*k,x:x*k,y:y*k}},sd?[sd.buf]:[]);
    this.wait=false;this.n=0;clearInterval(this.tm);this.tm=setInterval(()=>this.tick(),45);
  }
  tick(){
    const v=this.video,c=this.crop;if(this.wait&&performance.now()-this.ts>9000)this.wait=false;if(this.wait||!c||v.readyState<2||document.hidden||performance.now()-(this.ts||0)<(this.idle?220:this.q>1||!(performance.now()-(this.act||0)<1500)?REST:60))return;   /* rien ne bouge : moins d'images, le téléphone reste froid et garde sa vitesse pour les flèches */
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
