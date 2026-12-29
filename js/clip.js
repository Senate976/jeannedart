/* Les dernières secondes de la flèche gagnante. Deux enregistrements courts se relaient pendant une volée qui peut finir le match ;
   dès la dernière flèche, on garde le plus ancien des deux. Rien n'est enregistré le reste du temps, ni le son, et tout reste sur le téléphone. */
const SIDE=720,STEP=5000,TAIL=1300,KIND=['video/mp4;codecs=avc1.42E01F','video/mp4','video/webm;codecs=vp8','video/webm'];
export const clip={
  blob:null,on:false,raf:0,c:null,R:[],
  can(){return typeof MediaRecorder!=='undefined'&&!!KIND.find(t=>MediaRecorder.isTypeSupported(t))},
  /* v : vidéo de la caméra ; w : place de la cible. Seul un carré autour de la cible est filmé : léger pour le téléphone, et la pièce reste privée */
  arm(v,w){
    if(this.on||this.cutting||!v.videoWidth||!this.can())return;
    this.on=true;this.blob=null;const type=KIND.find(q=>MediaRecorder.isTypeSupported(q)),W=v.videoWidth,H=v.videoHeight,z=Math.min(W,H,(w?w.w*W:Math.min(W,H))*1.12),at=(c,L)=>Math.max(0,Math.min(L-z,c*L-z/2)),x=at(w?.cx??.5,W),y=at(w?.cy??.5,H);
    const cv=document.createElement('canvas'),c=cv.getContext('2d',{alpha:false});cv.width=cv.height=SIDE;let last=0;
    const draw=n=>{this.raf=requestAnimationFrame(draw);if(n-last<38)return;last=n;c.drawImage(v,x,y,z,z,0,0,SIDE,SIDE)};draw(performance.now());
    let t;try{t=this.c=cv.captureStream(24).getVideoTracks()[0]}catch{return this.off()}
    const start=()=>{
      try{const r=new MediaRecorder(new MediaStream([t]),{mimeType:type,videoBitsPerSecond:3e6}),L=[];r.ondataavailable=e=>e.data.size&&L.push(e.data);r.onerror=()=>this.off();r.L=L;r.start();this.R.push(r)}catch{return this.off()}
      while(this.R.length>2)this.kill(this.R.shift())};
    start();this.tm=setInterval(start,STEP);
  },
  kill(r){r.ondataavailable=null;try{if(r.state!=='inactive')r.stop()}catch{}},
  free(){cancelAnimationFrame(this.raf);this.c?.stop();this.c=null},
  off(){clearInterval(this.tm);clearTimeout(this.tc);this.R.forEach(r=>this.kill(r));this.R=[];this.on=this.cutting=false;this.free()},
  drop(){this.off();this.blob=null},
  /* la flèche vient d'arriver : encore un instant d'image, puis on coupe */
  cut(done){
    if(!this.on||this.cutting||!this.R.length)return;this.cutting=true;clearInterval(this.tm);
    this.tc=setTimeout(()=>{const[r,...o]=this.R;o.forEach(q=>this.kill(q));this.R=[];this.on=this.cutting=false;if(!r||r.state==='inactive')return this.free();
      r.onstop=()=>{this.free();if(r.L.length){this.blob=new Blob(r.L,{type:r.mimeType.split(';')[0]});done?.()}};r.stop()},TAIL);
  },
};
