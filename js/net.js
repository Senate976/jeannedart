/* Liaison directe entre 2 à 4 joueurs (WebRTC). Les données de partie passent par l'hôte, qui les redistribue ;
   vidéo et voix vont directement de chacun à chacun. Le serveur PeerJS ne sert qu'à la mise en relation.
   Chaque joueur a une place : 0 = hôte, 1 à 3 = invités. */
import{PEER}from'./config.js';
const PRE='jeannedart-',ABC='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAXP=4;
export const newCode=()=>[...crypto.getRandomValues(new Uint8Array(6))].map(v=>ABC[v%32]).join('');
export const cleanCode=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
const get=k=>{try{return JSON.parse(localStorage.getItem(k))}catch{return null}},put=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
/* Laissez-passer de cet appareil pour un code : il rend sa place après une coupure */
const pass=code=>{const o=get('dv2.pass');if(o?.code===code&&typeof o.v==='string')return o.v;const v=newCode()+newCode();put('dv2.pass',{code,v});return v};
const full=c=>c.on('open',()=>{c.send({t:'full'});setTimeout(()=>c.close(),500)});
export class Net{
  /* on : status(s), msg(m, place), open(place), stream(place, ms), roster() ; max = nombre de joueurs */
  constructor(code,host,on,max=MAXP){
    this.code=code;this.host=host;this.on=on;this.max=max;this.dead=false;this.conn=null;this.out=null;this.seat=host?0:-1;this.locked=false;
    /* hôte : places des invités {tok, c, seen, on, gone, name} ; tous : liste reçue ou tenue à jour {s, n, p, on, gone} */
    this.S={};this.list=[];this.calls=new Map();this.inp=new Map();this.early=new Map();this.gate=null;
    if(host){const o=get('dv2.guest');if(o?.code===code&&Array.isArray(o.v))o.v.forEach((t,i)=>{if(typeof t==='string'&&i<MAXP-1)this.S[i+1]={tok:t,on:false,seen:Date.now()}})}
    this.boot();
  }
  status(s){if(this.st!==s&&!this.dead){this.st=s;this.on.status(s)}}
  boot(){
    if(this.dead)return;this.status('connecting');
    const p=this.peer=this.host?new Peer(PRE+this.code,{...PEER}):new Peer({...PEER});
    p.on('open',()=>{if(this.host){this.hostStatus();this.tell()}else this.dial()});
    p.on('connection',c=>this.host?this.enter(c):c.close());
    /* n'ouvre que les appels des joueurs de la partie ; un appel arrivé avant la liste attend */
    p.on('call',c=>{const q=this.list.find(q=>q.p===c.peer&&q.s!==this.seat);if(q)this.take(c,q.s);else if(this.early.size<8)this.early.set(c.peer,c)});
    p.on('disconnected',()=>{if(!this.dead&&!p.destroyed)setTimeout(()=>{if(!this.dead&&p.disconnected&&!p.destroyed)p.reconnect()},2000)});
    p.on('error',e=>{
      if(this.dead)return;
      if(e.type==='peer-unavailable'){if(!this.host&&!this.conn?.open){this.status('nopeer');this.again()}}
      else if(e.type==='unavailable-id'||p.destroyed){p.destroy();clearTimeout(this.rt);this.rt=setTimeout(()=>this.boot(),4000)}
      else if(e.type==='browser-incompatible')this.status('unsupported');
      else if(!this.host&&!this.conn?.open||this.host&&this.st==='connecting')this.status('neterr');
    });
  }
  /* ---- hôte ---- */
  hostStatus(){this.status(Object.values(this.S).some(q=>q.on)?'on':'waiting')}
  enter(c){
    const t=String(c.metadata?.k||c.peer).slice(0,60);let s=+Object.keys(this.S).find(k=>this.S[k].tok===t)||0,q=this.S[s];
    /* même place, autre appareil encore vivant : refusé */
    if(q?.c?.open&&q.c.peer!==c.peer&&Date.now()-q.seen<9000)return full(c);
    if(!s){if(this.locked)return full(c);for(let k=1;k<this.max&&!s;k++)if(!this.S[k]||!this.S[k].on&&!this.S[k].c)s=k;if(!s)return full(c);q=this.S[s]={tok:t};this.keep()}
    const old=q.c;q.c=c;if(old&&old!==c)old.close();q.seen=Date.now();
    c.on('open',()=>{if(q.c!==c)return;q.seen=Date.now();q.on=true;q.gone=false;this.drop(c.peer);c.send({t:'seat',s});this.hostStatus();this.tell();this.on.open(s)});
    c.on('data',m=>{if(q.c!==c||this.S[s]!==q||!m||typeof m!=='object')return;q.seen=Date.now();if(!q.on){q.on=true;this.tell()}
      if(m.t==='hb')return;if(m.t==='bye'){q.on=false;q.gone=true;if(!this.locked){delete this.S[s];this.keep()}this.hostStatus();this.tell()}this.on.msg(m,s)});
    c.on('close',()=>{if(q.c!==c||this.dead)return;q.c=null;q.on=false;if(!this.locked&&this.S[s]===q&&!q.name){delete this.S[s];this.keep()}this.hostStatus();this.tell()});
    this.beat();
  }
  beat(){this.hb??=setInterval(()=>{let ch=false;for(const q of Object.values(this.S)){if(q.c?.open)q.c.send({t:'hb'});if(q.on&&Date.now()-q.seen>9000){q.on=false;ch=true}}if(ch){this.hostStatus();this.tell()}},2500)}
  keep(){put('dv2.guest',{code:this.code,v:Array.from({length:MAXP-1},(_,i)=>this.S[i+1]?.tok??null)})}
  name(s,n){if(!s){this.name0=n;return this.tell()}const q=this.S[s];if(q&&q.name!==n){q.name=n;this.tell()}}
  /* partie lancée : plus personne d'autre n'entre */
  lock(seats){this.locked=true;for(const k in this.S)if(!seats.includes(+k)){const q=this.S[k];if(q.c?.open){q.c.send({t:'full'});setTimeout(()=>q.c?.close(),500)}delete this.S[k]}this.keep();this.tell()}
  tell(){if(!this.host||this.dead)return;this.list=[{s:0,n:this.name0||'',p:this.peer.id||'',on:true},...Object.entries(this.S).map(([k,q])=>({s:+k,n:q.name||'',p:q.c?.peer||'',on:!!q.on,gone:!!q.gone}))];this.cast({t:'list',l:this.list});this.link();this.on.roster()}
  /* ---- invité ---- */
  again(){clearTimeout(this.rt);this.rt=setTimeout(()=>{if(!this.dead&&!this.conn?.open)this.peer.destroyed?this.boot():this.dial()},3000)}
  dial(){if(this.dead||this.peer.destroyed)return;if(this.peer.disconnected)return this.again();this.bind(this.peer.connect(PRE+this.code,{reliable:true,metadata:{k:pass(this.code)}}));clearTimeout(this.rt);this.rt=setTimeout(()=>{if(!this.conn?.open)this.dial()},9000)}
  bind(c){
    const old=this.conn;this.conn=c;if(old&&old!==c)old.close();
    c.on('open',()=>{if(this.conn!==c)return;this.seen=Date.now();this.drop(c.peer);clearInterval(this.hb);this.hb=setInterval(()=>{this.send({t:'hb'});if(Date.now()-this.seen>9000){this.status('lost');c.close();this.again()}},2500)});
    c.on('data',m=>{if(this.conn!==c||!m||typeof m!=='object')return;this.seen=Date.now();if(this.st==='lost')this.status('on');if(m.t==='full')return this.status('full');
      if(m.t==='seat'){if(Number.isInteger(m.s)&&m.s>0&&m.s<MAXP){this.seat=m.s;this.status('on');this.on.open(0)}return}
      if(m.t==='list'){if(Array.isArray(m.l)){this.list=m.l.filter(q=>q&&Number.isInteger(q.s)&&q.s>=0&&q.s<MAXP&&typeof q.p==='string').slice(0,MAXP).map(q=>({s:q.s,n:String(q.n||'').slice(0,14),p:q.p.slice(0,80),on:!!q.on,gone:!!q.gone}));this.link();this.on.roster()}return}
      if(m.t!=='hb')this.on.msg(m,Number.isInteger(m.s)&&m.s>=0&&m.s<MAXP?m.s:0)});
    c.on('close',()=>{if(this.conn!==c||this.dead)return;clearInterval(this.hb);this.conn=null;if(this.st!=='full'){this.status('lost');this.again()}});
  }
  /* ---- envois ---- */
  /* hôte : à tous (sauf « but »), au nom de la place « as » ; invité : à l'hôte, qui redistribue */
  cast(m,as=0,but=0){for(const[k,q]of Object.entries(this.S))if(+k!==but&&q.c?.open)q.c.send(as?{...m,s:as}:m)}
  send(m){if(this.host)this.cast(m);else if(this.conn?.open)this.conn.send(m)}
  to(s,m,as=0){if(!this.host)return this.send(m);const c=this.S[s]?.c;if(c?.open)c.send(as?{...m,s:as}:m)}
  here(s){return s===this.seat||!!this.list.find(q=>q.s===s)?.on}
  left(s){return!!this.list.find(q=>q.s===s)?.gone}
  /* ---- vidéo et voix ---- */
  setStream(s){this.out=s;for(const k of[...this.calls.keys()])this.drop(k);this.link()}
  drop(p){const c=this.calls.get(p);this.calls.delete(p);c?.close()}
  take(c,s){const o=this.inp.get(c.peer);if(o&&o!==c)o.close();this.inp.set(c.peer,c);c.on('stream',ms=>{if(this.inp.get(c.peer)===c&&!this.dead)this.on.stream(s,ms)});c.answer()}
  link(){
    if(this.dead)return;const L=this.list.filter(q=>q.s!==this.seat&&q.p&&q.on),ok=new Set(L.map(q=>q.p));
    for(const q of L){const c=this.early.get(q.p);if(c){this.early.delete(q.p);this.take(c,q.s)}}
    for(const p of[...this.calls.keys()])if(!ok.has(p))this.drop(p);
    if(!this.out||this.seat<0||!this.peer.open)return;
    for(const{p}of L)if(!this.calls.has(p)){
      const c=this.peer.call(p,this.out);if(!c)continue;this.calls.set(p,c);const pc=c.peerConnection;
      const redo=()=>{if(this.calls.get(p)===c&&!this.dead){this.drop(p);setTimeout(()=>this.link(),2500)}};
      c.on('error',redo);pc?.addEventListener('connectionstatechange',()=>{if(pc.connectionState==='connected')this.rate(c);else if(pc.connectionState==='failed')redo()});
    }
  }
  /* n'envoie l'image que lorsqu'elle est regardée ; la voix passe toujours */
  show(on,max){if(this.gate?.on===on&&this.gate.max===max)return;this.gate={on,max};for(const c of this.calls.values())this.rate(c)}
  rate(c){const g=this.gate,s=c.peerConnection?.getSenders().find(q=>q.track?.kind==='video');if(!g||!s)return;try{const q=s.getParameters();if(!q.encodings?.length)return;q.encodings[0].active=g.on;const w=s.track.getSettings?.().width||0,h=s.track.getSettings?.().height||0;q.encodings[0].scaleResolutionDownBy=Math.max(1,Math.max(w,h)/1920);if(g.max)q.encodings[0].maxBitrate=g.max;else delete q.encodings[0].maxBitrate;s.setParameters(q).catch(()=>{})}catch{}}
  close(){this.send({t:'bye'});this.dead=true;clearInterval(this.hb);clearTimeout(this.rt);setTimeout(()=>this.peer.destroy(),300)}
}

/* Essai sans adversaire : service de mise en relation, puis liaison directe entre deux connexions de cet appareil */
export function testNet(){
  return new Promise(done=>{
    if(typeof Peer==='undefined'||!window.RTCPeerConnection)return done('unsupported');
    const id=PRE+'T'+newCode()+newCode(),a=new Peer(id,{...PEER});let b=null,step='service';
    const end=r=>{clearTimeout(t);a.destroy();b?.destroy();done(r)},t=setTimeout(()=>end(step),15000);
    a.on('error',()=>end(step));
    a.on('connection',c=>c.on('data',()=>end('ok')));
    a.on('open',()=>{b=new Peer({...PEER});b.on('error',()=>end(step));b.on('open',()=>{step='direct';const c=b.connect(id,{reliable:true});c.on('open',()=>c.send({t:'test'}))})});
  });
}
