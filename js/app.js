import{ORDER,RAD,CR,aimPoint,hitAt,lab,newState,applyDart,playVolley,nextTurn,replay,preview,finishRoute,cleanVolley,canWin,inZone,zoneName,aiVolley,newForm,isAI,lvl,LV,DEFAULT_RULES}from'./core.js';import{aimed,odds,bestDoubles,weakDouble,KEEP}from'./aim.js';import{clip}from'./clip.js';
import{homography,project,rotate,cameraFoot}from'./vision.js';
import{Camera,sameUp}from'./camera.js';import{Net,MAXP,newCode,cleanCode,testNet}from'./net.js';import{SITE,MODES}from'./config.js';import{training,addSession,frame}from'./train.js';import{club,NAV}from'./club.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},save=(k,v)=>{try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch{}};
const K={stats:'dv2.stats',setup:'dv2.setup',cur:'dv2.current'};
const gname=c=>c.game==='x01'?String(c.start):c.game==='cricket'?'Cricket':c.game==='train'?zoneName(c.zone):c.game==='double'?lab(c.target,2):'Clock';
const ic=n=>`<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const key=n=>{const k=n.trim().toLowerCase();return k in{}?k+' ':k};   /* « constructor », « __proto__ » : pseudos comme les autres */
let stats=load(K.stats,{players:{},history:[]}),sSel=null,segF='all',cloud='all';
let screen='home';
/* barres du téléphone assorties au fond */
function tint(){const cam=screen==='cam',c=cam?'#14120D':window.tone.bg,l=cam||window.tone.light;$('meta[name=theme-color]').content=c;try{window.DVAndroid?.tint?window.DVAndroid.tint(c,l,!cam):window.DVAndroid?.theme?.(cam)}catch{}}
function show(id){screen=id;document.body.dataset.s=id;tint();
  $$('.screen').forEach(s=>s.classList.toggle('on',s.id===id));$('#nav').hidden=!NAV.includes(id);scrollTo(0,0);if(id==='train')TR.render();if(typeof C!=='undefined')C?.screen(id);id==='game'||id==='cam'||id==='test'?wake():unwake()}
let wl=null;async function wake(){try{wl??=await navigator.wakeLock?.request('screen')}catch{}}function unwake(){wl?.release?.();wl=null}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&(screen==='game'||screen==='cam'||screen==='test')){wl=null;wake()}});

let onYes=null,onNo=null;
let winOpen=false;
function ask(t,yes,l='Oui',no,ln='Annuler'){winOpen=false;$('#mtext').textContent=t;$('#mno').textContent=ln;$('#myes').textContent=l;$('#mno').hidden=yes==null;onYes=yes;onNo=no;$('#modal').classList.add('on');$('#myes').focus()}
const shut=f=>{$('#modal').classList.remove('on');onYes=onNo=null;f?.()};
$('#mno').onclick=()=>shut(onNo);$('#myes').onclick=()=>shut(onYes);

/* ---------- Voix du marqueur ---------- */
/* Un tic discret à chaque flèche vue : on sait qu'elle compte sans regarder le téléphone. Coupé avec la voix */
let ac=null;const wakeAudio=()=>{try{ac??=new AudioContext();if(ac.state==='suspended')ac.resume()}catch{}};addEventListener('pointerup',wakeAudio);
function tic(){if(!setup.voice||ac?.state!=='running')return;const t=ac.currentTime,o=ac.createOscillator(),g=ac.createGain();o.frequency.setValueAtTime(1250,t);o.frequency.exponentialRampToValueAtTime(820,t+.06);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.35,t+.006);g.gain.exponentialRampToValueAtTime(.0001,t+.11);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+.12)}
function say(t){if(!setup.voice||!t)return;t=t.replace(/\bbust\b/gi,'Beust');try{if(window.DVAndroid)return window.DVAndroid.speak(t);const u=new SpeechSynthesisUtterance(t);u.lang='fr-FR';u.rate=1.05;speechSynthesis.cancel();speechSynthesis.speak(u)}catch{}}

/* ---------- Accueil ---------- */
const setup={game:'x01',mode:'local',count:1,players:[{name:'',type:'human'},{name:'',type:'human'},{name:'',type:'human'},{name:'',type:'human'}],rules:{},cam:true,voice:true,pad:true,auto:true,col:'#FFD60A',night:false,...load(K.setup,{})};
if((setup.v||0)<2){setup.v=2;setup.pad=true}if(setup.v<3){setup.v=3;setup.auto=true}   /* retirer ses flèches valide la volée */   /* sans caméra, les points se notent par défaut au pavé */
if(setup.v<4){setup.v=4;if(setup.rules)delete setup.rules.clockBonus}   /* clock : tout le numéro compte pour 1 */
setup.rules={...DEFAULT_RULES,...setup.rules};if(setup.rules.out==='master')setup.rules.out='double';
if(setup.mode==='solo'){setup.mode='local';setup.count=1;setup.players[0]={name:setup.players[0].name||setup.me||'',type:'human'}}   /* réglage d'avant la 6.9 */
const RULES={
  legs:['Manches à gagner',[[1,1],[2,2],[3,3],[4,4],[5,5]]],
  start:['Départ',[[301,301],[501,501],[701,701]]],in:['Entrée',[['straight','Libre'],['double','Double']]],out:['Sortie',[['double','Double'],['straight','Libre']]],tips:['Suggestions de finish',[[true,'Oui'],[false,'Non']]],
  cricket:['Points',[['standard','Standard'],['cutthroat','Cut-throat'],['nopoints','Sans points']]],
  clockStart:['Départ',[['1','1'],['bull','Bull']]],clockEnd:['Fin',[['20','20'],['bull','Bull']]],
  clockZone:['Segments',[['all','Tous'],['double','Doubles'],['triple','Triples']]],clockBonus:['Doubles, triples',[[false,'+1'],[true,'+2, +3']]]};
const RSET={x01:['start','legs','in','out','tips'],cricket:['legs','cricket'],clock:['legs','clockStart','clockEnd','clockZone','clockBonus']};
const rset=()=>RSET[setup.game].filter(k=>k!=='clockBonus'||setup.rules.clockZone==='all');
const segHTML=(k,opts,v)=>`<div class="blk" role="group" aria-label="${RULES[k][0]}" data-r="${k}">${opts.map(([a,l])=>`<button data-v="${a}" class="${String(a)===String(v)?'on':''}" aria-pressed="${String(a)===String(v)}">${l}</button>`).join('')}</div>`;
/* deux règles à deux choix tiennent côte à côte */
const HALF=new Set(['in','out','clockStart','clockEnd']);
const GAMES=['x01','cricket','clock'];
/* Règles choisies, en quelques mots */
const rsumOf=(game,rules)=>RSET[game].filter(k=>k!=='start').map(k=>{const v=rules[k];return k==='legs'?v+(v>1?' manches':' manche'):k==='in'?(v==='double'?'entrée double':''):k==='out'?{double:'sortie double',master:'sortie double ou triple',straight:'sortie libre'}[v]:k==='cricket'?{standard:'standard',cutthroat:'cut-throat',nopoints:'sans points'}[v]:k==='tips'?(v?'':'sans aide'):k==='clockEnd'?rules.clockStart+' à '+v:k==='clockZone'?{double:'doubles',triple:'triples'}[v]:''}).filter(Boolean).join(' · ');
{const c=load(K.cur);if(c?.net&&c.cfg?.players?.some(p=>p.seat==null))save(K.cur,null)}   /* match en ligne d'avant la 6.17 */
const pick=(q,v)=>$$(q+' button').forEach(b=>{const o=b.dataset.v===String(v);b.classList.toggle('on',o);b.setAttribute('aria-pressed',o)});
const known=i=>Object.values(stats.players).map(a=>a.name).filter(n=>!(i<0?[{name:setup.me||''}]:setup.players.slice(0,setup.count)).some(q=>key(q.name||'')===key(n))).slice(0,6);
function renderHome(){
  const c=load(K.cur),r=$('#resume');r.hidden=!c?.log?.length;if(!r.hidden){r.innerHTML=`<button class="go2" data-go2 aria-label="Reprendre la partie"><span>Reprendre</span><em>${esc(gname({...DEFAULT_RULES,...c.cfg})+' · '+c.cfg.players.map(p=>p.name).join(', '))}</em></button><button class="rb" data-drop aria-label="Supprimer la partie en pause">${ic('x')}</button>`}
  $('#games').innerHTML=GAMES.map(k=>`<button data-g="${k}" class="${setup.game===k?'on':''}" aria-pressed="${setup.game===k}">${k==='x01'?'X01':k==='cricket'?'Cricket':'Clock'}</button>`).join('');
  const loc=setup.mode!=='online';pick('#mode',loc?'local':'online');pick('#how',setup.cam?'cam':setup.pad?1:0);
  $('#nb').hidden=!loc;$('#nb').innerHTML=[1,2,3,4].map(n=>`<button data-v="${n}">${n}</button>`).join('');pick('#nb',setup.count);$('#onlinebox').hidden=loc;
  const fld=(i,n)=>`<input type="text" class="fld" id="${i<0?'me':'n'+i}" value="${esc(n||'')}" placeholder="${i<0?'Ton pseudo':'Joueur '+(i+1)}" maxlength="14" autocomplete="off" enterkeyhint="done" aria-label="${i<0?'Ton pseudo':'Pseudo du joueur '+(i+1)}">`;
  $('#crew').innerHTML=(loc?setup.players.slice(0,setup.count).map((p,i)=>{const a=isAI(p);return`<div class="pl" data-p="${i}"><b>${i+1}</b>${a?`<div class="blk lvls" role="group" aria-label="Niveau du bot">${[1,2,3,4,5].map(l=>`<button data-t="ai${l}" class="${lvl(p)===l?'on':''}" aria-pressed="${lvl(p)===l}" aria-label="Bot ${l}, moyenne ${LV[l].avg}">${l}</button>`).join('')}</div>`:fld(i,p.name)}${i||a?`<div class="kind"><button data-t="human" class="${a?'':'on'}" aria-pressed="${!a}" aria-label="Humain">${ic('user')}</button><button data-t="bot" class="${a?'on':''}" aria-pressed="${a}" aria-label="Bot">${ic('bot')}</button></div>`:''}</div>`}).join(''):fld(-1,setup.me));
  $('#rules').innerHTML=rset().map(k=>`<div class="${HALF.has(k)?'half':''}"><h2 class="lb">${RULES[k][0]}</h2>${segHTML(k,RULES[k][1],setup.rules[k])}</div>`).join('');
  startLabel();
}
/* Code reçu (tapé ou venu d'un lien) : le grand bouton rejoint le match au lieu d'en créer un */
const codeIn=()=>setup.mode==='online'&&cleanCode($('#code').value).length===6;
const startLabel=()=>{$('#start').textContent=setup.mode!=='online'?'Jouer':codeIn()?'Rejoindre':'Créer un match';$('#rules').hidden=codeIn();const a=$('#toapp');a.hidden=!(codeIn()&&fromLink&&/Android/.test(navigator.userAgent)&&!window.DVAndroid);if(!a.hidden)a.href=`intent://${cleanCode($('#code').value)}#Intent;scheme=jeannedart;package=fr.dartvador.app;S.browser_fallback_url=${encodeURIComponent(location.origin+location.pathname+'#'+cleanCode($('#code').value))};end`};
let fromLink=false;$('#code').oninput=()=>startLabel();
/* Panneau glissant : pseudo ou couleur */
let sh=null,shGo=null;
const openSheet=(k,go)=>{sh=k;shGo=go||null;renderSheet();$('#sheet').classList.add('on');const i=$('#shB input');if(i&&!i.value&&sh<0)i.focus()};
const closeSheet=()=>{const g=shGo,r=sh<0;if(sh==='col')setTimeout(()=>C.screen('settings'));sh=shGo=null;$('#sheet').classList.remove('on');renderHome();if(r)C.renamed();g?.()};
$('#shX').onclick=closeSheet;$('#sheet').onclick=e=>{if(e.target.id==='sheet'){shGo=null;closeSheet()}};
function renderSheet(){
  if(sh==='col')return renderWheel();
  $('#shT').textContent='Ton pseudo';const names=known(-1);
  $('#shB').innerHTML=`<input type="text" id="pname" value="${esc(setup.me||'')}" placeholder="Pseudo" maxlength="14" autocomplete="off" enterkeyhint="done" aria-label="Pseudo">`+(names.length?`<div class="chips">${names.map(n=>`<button data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>`:'');
}
/* Roue des couleurs : teinte autour, douceur vers le centre, clair ou foncé dessous */
const recolor=c=>{if(c)setup.col=c;window.paint(setup.col,setup.night);tint();keep()};
const toHSV=h=>{const[r,g,b]=[1,3,5].map(i=>parseInt(h.substr(i,2),16)/255),v=Math.max(r,g,b),d=v-Math.min(r,g,b);return[d?((v===r?(g-b)/d:v===g?2+(b-r)/d:4+(r-g)/d)*60+360)%360:0,v?d/v:0,v]};
const fromHSV=(h,s,v)=>'#'+[5,3,1].map(n=>{const k=(n+h/60)%6;return Math.round(255*(v-v*s*Math.max(0,Math.min(k,4-k,1)))).toString(16).padStart(2,'0')}).join('').toUpperCase();
let hsv=[0,0,1];
function renderWheel(){
  hsv=toHSV(setup.col);$('#shT').textContent='Couleur';$('#shB').innerHTML=`<div id="wheel"><i></i></div><input type="range" id="lumi" min="8" max="100" value="${Math.round(hsv[2]*100)}" aria-label="Clair ou foncé">`;
  const w=$('#wheel'),dot=()=>{const a=hsv[0]*Math.PI/180,q=w.firstChild;q.style.left=50+50*hsv[1]*Math.sin(a)+'%';q.style.top=50-50*hsv[1]*Math.cos(a)+'%';q.style.background=setup.col},go=()=>{recolor(fromHSV(...hsv));dot()};
  const at=e=>{const r=w.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*2-1,y=(e.clientY-r.top)/r.height*2-1;hsv[0]=(Math.atan2(x,-y)*180/Math.PI+360)%360;hsv[1]=Math.min(1,Math.hypot(x,y));if(hsv[2]<.25){hsv[2]=.9;$('#lumi').value=90}go()};
  w.onpointerdown=e=>{w.setPointerCapture(e.pointerId);at(e)};w.onpointermove=e=>{if(e.buttons)at(e)};$('#lumi').oninput=e=>{hsv[2]=e.target.value/100;go()};dot();
}
const setName=v=>{if(sh<0)setup.me=v;keep()};
$('#shB').oninput=e=>{if(e.target.id==='pname')setName(e.target.value)};
$('#shB').onkeydown=e=>{if(e.key==='Enter'&&e.target.id==='pname')closeSheet()};
$('#shB').onclick=e=>{const b=e.target.closest('[data-n]');if(b){setName(b.dataset.n);closeSheet()}};
const keep=()=>{save(K.setup,setup)};
$('#games').onclick=e=>{const b=e.target.closest('button');if(!b)return;setup.game=b.dataset.g;keep();renderHome()};
$('#mode').onclick=e=>{const b=e.target.closest('button');if(b){setup.mode=b.dataset.v;if(setup.mode==='online'&&!(setup.me||'').trim()&&!isAI(setup.players[0]))setup.me=setup.players[0].name;keep();renderHome()}};
$('#nb').onclick=e=>{const b=e.target.closest('button');if(b){setup.count=+b.dataset.v;keep();renderHome()}};
/* Joueurs : pseudo écrit directement dans la case, pseudos déjà connus proposés dessous */
const inI=e=>e.id==='me'?-1:+e.id.slice(1),putName=(i,v)=>{if(i<0)setup.me=v;else setup.players[i].name=v;keep()};
const offer=e=>{$('#crew .chips')?.remove();const L=e?known(inI(e)):[];if(L.length)(e.closest('.pl')||e).insertAdjacentHTML('afterend',`<div class="chips" data-for="${e.id}">${L.map(n=>`<button data-n="${esc(n)}">${esc(n)}</button>`).join('')}</div>`)};
const crew=$('#crew');crew.oninput=e=>putName(inI(e.target),e.target.value);
crew.addEventListener('focusin',e=>{if(e.target.matches('input')){e.target.select();offer(e.target)}});
crew.addEventListener('focusout',e=>{if(e.target.matches('input')){offer(null);if(e.target.id==='me')C.renamed()}});
crew.onkeydown=e=>{if(e.key==='Enter'&&e.target.matches('input'))e.target.blur()};
crew.onpointerdown=e=>{if(e.target.closest('.chips'))e.preventDefault()};crew.onmousedown=crew.onpointerdown;   /* garde la saisie ouverte pendant le choix */
crew.onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  if(b.dataset.n){const i=$('#'+b.parentNode.dataset.for);i.value=b.dataset.n;putName(inI(i),b.dataset.n);return i.blur()}
  const q=setup.players[+b.closest('.pl').dataset.p],t=b.dataset.t==='bot'?isAI(q)?q.type:'ai2':b.dataset.t;if(isAI(q)!==(t!=='human'))q.name='';q.type=t;keep();renderHome()};
$('#rules').onclick=e=>{const b=e.target.closest('button');if(!b)return;const k=b.parentNode.dataset.r;setup.rules[k]=RULES[k][1].find(o=>String(o[0])===b.dataset.v)[0];keep();renderHome()};
let ht=0;const herr=t=>{const e=$('#herr');e.textContent=t;e.classList.toggle('on',!!t);clearTimeout(ht);if(t)ht=setTimeout(()=>e.classList.remove('on'),3200)};
/* auto : après un test validé, on complète les pseudos manquants au lieu de les demander */
function localPlayers(auto,again){
  const ps=setup.players.slice(0,setup.count).map(p=>({name:p.name.trim(),type:p.type})),used=new Set();
  for(const[i,p]of ps.entries()){
    if(!p.name&&!isAI(p)&&!auto){openSheet(i,again);return null}
    if(!p.name||auto&&used.has(key(p.name))){let b=p.name?p.name.slice(0,12):isAI(p)?LV[lvl(p)].n:'Joueur '+(i+1),n=b,k=2;while(used.has(key(n)))n=b+(isAI(p)?'bcd'[k++-2]:' '+k++);p.name=n}
    if(used.has(key(p.name))){herr('Pseudo déjà pris');$('#n'+i)?.focus();return null}used.add(key(p.name));
  }
  return ps;
}
/* Ordre de passage tiré au sort à chaque match */
const mix=L=>{L=[...L];const r=crypto.getRandomValues(new Uint32Array(L.length));for(let i=L.length-1;i>0;i--){const j=r[i]%(i+1);[L[i],L[j]]=[L[j],L[i]]}return L};
/* ready : la caméra est déjà réglée (test validé), on entre directement dans le jeu */
function launch(ready){
  herr('');if(setup.mode!=='local'&&!(setup.me||'').trim()){if(!ready&&setup.mode==='online')return openSheet(-1,()=>{if((setup.me||'').trim())launch()});setup.me=(setup.players[0].name||'').trim()||'Joueur 1';keep()}
  if(setup.mode==='online'){cupM=null;return goOnline(newCode(),true,ready)}
  const ps=localPlayers(true);if(!ps)return;const cfg={game:setup.game,players:mix(ps),...setup.rules,first:0};
  const go=()=>begin({id:newCode(),cfg,log:[],rev:0});
  if(ready)return go();
  setup.cam&&ps.some(p=>!isAI(p))?openCam(go,false):(cam.stop(),go());
}
$('#start').onclick=()=>codeIn()?join():launch();
$('#code').onkeydown=e=>{if(e.key==='Enter'&&codeIn())join()};
const join=()=>{const c=cleanCode($('#code').value);$('#code').blur();if(!(setup.me||'').trim())return openSheet(-1,()=>{if((setup.me||'').trim()){cupM=null;goOnline(c,false)}});cupM=null;goOnline(c,false)};
$('#resume').onclick=e=>{const c=load(K.cur);if(!c)return;if(e.target.closest('[data-drop]')){save(K.cur,null);return renderHome()}herr('');
  const go=()=>{if(c.net){cupM=c.net.cup||null;M=c;startNet(c.net.code,c.net.host)}begin(c)};setup.cam&&c.cfg.players.some(p=>!isAI(p))?openCam(go,!!c.net):go()};

/* ---------- Caméra et calage ---------- */
const cam=new Camera({dart:onDart,fix:onFix,frame:m=>{dusk();onFrame(m)},error:m=>{T.err=m.d+' : '+m.e;renderTest()},cleared:onCleared,miss:onMiss,fell:onFell,state:onState,watch:()=>screen==='game'&&!!st&&!st.over,relock:()=>{needClear=false;late=[];off=false;if(screen==='game'&&st){sendView();fit();render()}},lost:()=>{camState='lost';if(screen==='game'&&mine())say('Caméra coupée');if(screen==='game'&&st){buildPanes();render()}renderTest()}});
let camState='',camGo=null,cpts=null,camBack='home',needClear=false;
const cmsg=t=>$('#cmsg').textContent=t;
async function openCam(go,mic,back='home'){
  camGo=go;camBack=back;cpts=taps=null;show('cam');calUI(false);drawCal();cmsg(mic&&back!=='test'?'Image et son partagés avec les joueurs':'Autorise la caméra');
  try{if(!cam.live||(mic&&!cam.stream.getAudioTracks().length))await cam.start(mic)}
  catch(e){$('#scan').hidden=true;cmsg(e.name==='NotAllowedError'?'Caméra refusée':'Aucune caméra');return}
  if(screen!=='cam')return;
  $('#stage').prepend(cam.video);cam.video.removeAttribute('style');cam.video.play().catch(()=>{});autoCal();
}
/* Recherche en continu, sans rien demander ; taps = points touchés à la main */
/* angle de vue en degrés : 90 = pile en face. De côté ou d'en bas, les fléchettes se cachent entre elles */
const tilt=p=>{try{const F=cameraFoot(homography(p),cam.video.videoWidth,cam.video.videoHeight);return Math.atan2(F.z,Math.hypot(F.x,F.y))*57.3||90}catch{return 90}};
/* une partie de la zone de jeu sort-elle de l'image ? */
const outside=p=>{const M=homography(p),W=cam.video.videoWidth,H=cam.video.videoHeight,m=Math.max(W,H)*.004;for(let i=0;i<36;i++){const[x,y]=project(M,170*Math.sin(i*Math.PI/18),-170*Math.cos(i*Math.PI/18));if(!(x>-m&&y>-m&&x<W+m&&y<H+m))return true}return false};
let calRun=0,taps=null,turn=false;   /* turn : sens du 20 choisi à la main */
const calUI=ok=>{$('#cok').hidden=!ok;$('#cturn').hidden=!ok;$('#chand').hidden=!cam.live;$('#scan').hidden=ok||!!taps;$('#cam').classList.toggle('found',ok);$('#chand').lastElementChild.textContent=taps?'Refaire':'À la main';$('#stage').classList.toggle('pick',!!taps&&!ok)};
const alike=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=Math.abs(a[i]-b[i]);return s/a.length<2.5};
async function autoCal(){
  const run=++calRun;taps=null;turn=false;cpts=null;let last=null,miss=0,blur=0,sure=false,cut=0,big=Date.now(),lone=0,pic=null;const t0=Date.now();calUI(false);drawCal();cmsg('Recherche de la cible');
  while(run===calRun&&screen==='cam'&&cam.live){
    /* trouvée, et rien n'a bougé depuis : inutile de la chercher encore, le téléphone garde ses forces pour la partie */
    const now=cam.thumb();if(cpts&&pic&&now&&alike(now,pic)){await new Promise(z=>setTimeout(z,350));continue}
    const r=await cam.detect(null,!!cpts);if(run!==calRun||screen!=='cam')return;
    pic=r.ok?now:null;if(r.ok)lone=0;
    const W=cam.video.videoWidth,near=(a,b)=>a&&b&&Math.max(...a.map((p,i)=>Math.hypot(p[0]-b[i][0],p[1]-b[i][1])))<W*.012;
    /* cible qui déborde de l'image : objectif plus large, tout seul ; sinon il faut reculer. Une cible coupée n'est jamais validée */
    const span=r.ok?2*Math.max(...r.pts.map(p=>Math.hypot(p[0]-r.pts.reduce((s,q)=>s+q[0],0)/4,p[1]-r.pts.reduce((s,q)=>s+q[1],0)/4))):0,free=!(net&&Object.keys(streams).length),swap=async(f,t)=>{if(!free)return false;const ok=await f();if(run!==calRun||screen!=='cam')return null;if(ok){last=cpts=null;miss=cut=blur=0;big=Date.now();calUI(false);drawCal();cmsg(t)}return ok};
    if(r.ok&&outside(r.pts)){
      cut||=Date.now();cpts=last=null;calUI(false);drawCal();cmsg('Cible coupée');
      if(Date.now()-cut>1500){const k=await swap(()=>cam.widen(),'Grand-angle');if(k===null)return;if(!k)cmsg('Recule un peu')}
      await new Promise(z=>setTimeout(z,300));continue;
    }
    cut=0;
    if(r.ok&&span<Math.max(W,cam.video.videoHeight)*.2&&cam.home){const k=await swap(()=>cam.narrow(),'Recherche de la cible');if(k===null)return;if(k)continue}
    if(r.ok&&span<760){const k=await swap(()=>cam.sharper(),'Cible trouvée');if(k===null)return;if(k)continue}
    if(r.ok){let k=false;while(await cam.expose(r.pts)){k=true;if(run!==calRun||screen!=='cam')return}if(run!==calRun||screen!=='cam')return;if(k&&!cpts)continue}
    if(!r.ok&&!cpts&&r.light>=38&&Date.now()-big>8000){big=Date.now();const k=await swap(()=>cam.widen(),'Recherche de la cible');if(k===null)return;if(k)continue}
    if(r.ok){
      miss=0;big=Date.now();
      /* le sens du 20 doit être certain ; chiffres illisibles trop longtemps : on propose, le joueur vérifie */
      if(r.sure)sure=true;else blur||=Date.now();
      if((r.n>=50||near(r.pts,last))&&(turn||r.sure||sure&&cpts||Date.now()-blur>4000)){cpts=turn||!r.sure&&sure&&cpts?sameUp(r.pts,cpts):r.pts;const c=[0,1].map(i=>cpts.reduce((s,p)=>s+p[i],0)/4),d=2*Math.max(...cpts.map(p=>Math.hypot(p[0]-c[0],p[1]-c[1])));
        cmsg(r.full?'Retire les flèches':d<540?'Un peu loin, rapproche-toi':sure||turn?tilt(cpts)<45&&d<Math.max(W,cam.video.videoHeight)*.42?'Mets-toi plus en face':'Cible trouvée':'Le 20 est-il au bon endroit ?');calUI(true);drawCal();cam.warm()}
      else if(!cpts&&blur&&Date.now()-t0>1500)cmsg('Lecture des chiffres');
      last=r.pts;
    }else{last=null;if(++miss>2&&cpts){cpts=null;calUI(false);drawCal()}
      /* on cherche, on ne se plaint pas. Un conseil seulement si la cible reste vraiment introuvable */
      if(!cpts){lone||=Date.now();const w=Date.now()-lone;cmsg(w<5000?'Recherche de la cible':w<15000?'Patiente un instant':r.light<25?'Cible introuvable : trop sombre':'Cible introuvable : montre-la en entier')}}
    await new Promise(z=>setTimeout(z,cpts?1500:150));
  }
}
const cov=$('#cov'),STEP=['20','6','3','11'];
const askTap=()=>cmsg(`Bord extérieur du ${STEP[taps.length]} · ${taps.length+1}/4`);
$('#chand').onclick=()=>{calRun++;taps=[];cpts=null;calUI(false);askTap();drawCal()};
function drawCal(){
  const v=cam.video,W=v.videoWidth,H=v.videoHeight,u=W/360;if(!W){cov.innerHTML='';return}
  cov.setAttribute('viewBox',`0 0 ${W} ${H}`);let s='';const M=cpts&&homography(cpts);
  if(M){
    const ring=r=>'M'+Array.from({length:61},(_,i)=>project(M,r*Math.sin(i*Math.PI/30),-r*Math.cos(i*Math.PI/30)).map(n=>n.toFixed(1)).join(' ')).join('L');
    s=`<path d="${[RAD.ob,RAD.to,RAD.do].map(ring).join('')}${ORDER.map((_,i)=>{const a=(i*18+9)*Math.PI/180;return'M'+project(M,16*Math.sin(a),-16*Math.cos(a))+'L'+project(M,170*Math.sin(a),-170*Math.cos(a))}).join('')}" fill="none" stroke="#FFD60A" stroke-width="${u*.8}"/>`;
    for(const[n,a]of[[20,0],[6,90],[3,180],[11,270]]){const[x,y]=project(M,198*Math.sin(a*Math.PI/180),-198*Math.cos(a*Math.PI/180));s+=`<text x="${x}" y="${y}" fill="#FFD60A" stroke="#17150f" stroke-width="${3*u}" paint-order="stroke" font-size="${(n===20?24:16)*u}" font-weight="700" text-anchor="middle" dominant-baseline="central">${n}</text>`}
  }else (taps||[]).forEach(([x,y],i)=>s+=`<circle cx="${x}" cy="${y}" r="${5*u}" fill="#FFD60A" stroke="#17150f" stroke-width="${1.5*u}"/>`);
  cov.innerHTML=s;
}
/* Doigt posé : loupe ; doigt levé : point enregistré */
const covPt=e=>{const r=cov.getBoundingClientRect(),v=cam.video,k=Math.max(v.videoWidth/r.width,v.videoHeight/r.height);return[(e.clientX-r.left-r.width/2)*k+v.videoWidth/2,(e.clientY-r.top-r.height/2)*k+v.videoHeight/2,(e.clientX-r.left)/r.width]};
let tp=null;
function zoom(e){tp=covPt(e);const z=$('#zoom'),c=z.getContext('2d'),w=cam.video.videoWidth/9;z.hidden=false;z.style.left=tp[2]>.5?'8px':'auto';z.style.right=tp[2]>.5?'auto':'8px';c.fillStyle='#17150f';c.fillRect(0,0,280,280);c.drawImage(cam.video,tp[0]-w/2,tp[1]-w/2,w,w,0,0,280,280);c.strokeStyle='#FFD60A';c.lineWidth=4;c.beginPath();c.moveTo(140,112);c.lineTo(140,168);c.moveTo(112,140);c.lineTo(168,140);c.stroke()}
cov.onpointerdown=e=>{if(!taps||taps.length>3)return;cov.setPointerCapture(e.pointerId);zoom(e)};
cov.onpointermove=e=>{if(tp)zoom(e)};cov.onpointercancel=()=>{tp=null;$('#zoom').hidden=true};
cov.onpointerup=async()=>{
  if(!tp)return;taps.push(tp.slice(0,2));tp=null;$('#zoom').hidden=true;drawCal();if(taps.length<4)return askTap();
  const run=++calRun;cmsg('Ajustement');const r=await cam.detect(taps);if(run!==calRun||screen!=='cam')return;
  if(!r.pts){taps=[];cmsg('Recommence · bord extérieur du 20');drawCal();return}
  cpts=r.pts;cmsg(r.score>.7?'Cible trouvée':'Les lignes suivent les fils ?');calUI(true);drawCal();
};
$('#cturn').onclick=()=>{if(!cpts)return;turn=true;cpts=rotate(cpts,36);drawCal()};
$('#cok').onpointerdown=()=>{if(cpts)cam.still(cpts)};
$('#cok').onclick=()=>{calRun++;cam.track(cpts,turn||!!taps,true);needClear=false;const g=camGo;camGo=null;g?.()};
$('#cskip').onclick=()=>{calRun++;cam.stop();const g=camGo;camGo=null;g?.()};
$('#cback').onclick=()=>{calRun++;camGo=null;if(camBack==='game'){show('game');render()}else if(camBack==='test'&&T.on&&cam.crop){openTest()}else{cam.stop();closeNet();show(camBack==='train'?'train':'home');renderHome()}};

/* ---------- En ligne ---------- */
let cupM=null;   /* match de tournoi en cours : {id, opp, cfg} */
let net=null,netSt='',oppLive=[],muted=false,streams={},views={},vids={},auto=false;
let agree=new Set(),want=false,asked=false;   /* revanche : places d'accord, demande faite, question posée */
const NMSG={connecting:'Connexion',waiting:'En attente des joueurs',nopeer:'Recherche du match',neterr:'Pas de connexion',lost:'Reconnexion',full:'Match complet',unsupported:'Jeu en ligne impossible ici',on:'En attente du départ'};
const seatName=s=>M?.cfg.players.find(p=>p.seat===s)?.name||'';
/* ami invité par son pseudo : match à deux, lancé dès son arrivée */
function goOnline(code,host,ready){
  herr('');setup.me=setup.me.trim();keep();M=null;
  const go=()=>{const w=host&&C.who();auto=!!w;startNet(code,host);$('#lcode').innerHTML=w?C.face(w)+esc(w):esc(code);$('#lcode').classList.toggle('nm',!!w);show('lobby');renderLobby();C.lobby(code,host)};
  ready?go():setup.cam?openCam(go,true):(cam.stop(),go());
}
function resetNet(){net?.close();net=null;netSt='';streams={};views={};vids={};oppLive=[]}
function closeNet(){C.hang(false);resetNet()}
function startNet(code,host){
  resetNet();
  net=new Net(code,host,{
    status:s=>{netSt=s;renderLobby();if(M&&screen==='game')renderNet()},
    open:s=>{
      if(!net.host){net.send({t:'hello',name:setup.me,id:M?.id,rev:M?.rev??-1});return sendView()}
      if(M)sync(s);net.to(s,{t:'view',v:cam.view||null});for(const k in views)if(+k!==s)net.to(s,{t:'view',v:views[k]},+k)},
    stream:(s,ms)=>{streams[s]=ms;buildPanes();render()},
    roster:()=>{renderLobby();if(M&&net){if(screen==='game')renderNet();else if(screen==='end')endNet()}},msg:onMsg},auto?2:MAXP);
  if(host){if(M){for(const p of M.cfg.players)net.name(p.seat,p.name);net.lock(M.cfg.players.map(p=>p.seat))}else net.name(0,setup.me.slice(0,14))}
  else if(M)net.seat=M.net.seat;
  net.setStream(cam.live?cam.stream:null);
}
/* Salon : qui est là ; l'hôte lance quand il veut, à partir de deux */
const ready2=()=>net.list.filter(q=>q.on&&q.n);
function renderLobby(){
  if(!net||M)return;const L=ready2(),h=net.host,go=h&&!auto&&L.length>1;
  $('#lmsg').textContent=h&&netSt==='on'?(L.length<net.max?NMSG.waiting:''):auto&&netSt==='waiting'?'En attente de ton ami':NMSG[netSt]||'';
  $('#llist').innerHTML=auto||!L.length?'':L.map(q=>`<span${q.s===net.seat?' class="on"':''}>${esc(q.n)}</span>`).join('');
  $('#lgo').hidden=!go;$('#lshare').hidden=!h||auto||go;$('#lcopy').hidden=!h||auto;
}
$('#lgo').onclick=()=>startMatch();
function startMatch(seats=ready2().map(q=>q.s),rules){
  if(!net?.host||seats.length<2)return;const g=rules||(cupM?.cfg?cleanCfg(cupM.cfg):{game:setup.game,...setup.rules});
  const ps=mix(seats.map(s=>({name:net.list.find(q=>q.s===s).n,type:'human',seat:s})));
  C.hang(true);net.lock(seats);begin({id:newCode(),cfg:{...g,players:ps,first:0},log:[],rev:0,net:{code:net.code,host:true,seat:0,cup:cupM&&{id:cupM.id,opp:cupM.opp}}});sync();
}
/* s : une seule place, sinon tout le monde */
const sync=s=>{const m={t:'match',m:{id:M.id,cfg:M.cfg,log:M.log,rev:M.rev}};s&&net?.host?net.to(s,m):net?.send(m)};
const sendView=()=>net?.send({t:'view',v:cam.view||null});
const okName=s=>typeof s==='string'?s.trim().slice(0,14):'';
const cleanCfg=o=>{const c={game:GAMES.includes(o?.game)?o.game:'x01'};for(const k in RULES){const v=RULES[k][1].find(z=>z[0]===o?.[k]);c[k]=v?v[0]:DEFAULT_RULES[k]}return c};
/* N'accepte de l'extérieur qu'une partie bien formée */
function cleanMatch(m){
  if(!m||typeof m.id!=='string'||!Array.isArray(m.log)||m.log.length>6000||!Number.isInteger(m.rev)||!m.cfg)return null;
  const c={...cleanCfg(m.cfg),first:0,players:[]},P=m.cfg.players;
  if(!Array.isArray(P)||P.length<2||P.length>MAXP)return null;
  for(const p of P){const n=okName(p?.name),s=p?.seat;if(!n||!Number.isInteger(s)||s<0||s>=MAXP||c.players.some(q=>q.seat===s))return null;c.players.push({name:n,type:'human',seat:s})}
  const log=m.log.map(cleanVolley);if(log.includes(null))return null;return{id:m.id.slice(0,12),cfg:c,log,rev:m.rev};
}
/* s : place de celui qui parle, garantie par l'hôte. L'hôte redistribue aux autres ce qui les concerne */
function onMsg(m,s){
  if(!net)return;const host=net.host,pass=()=>{if(host)net.cast(m,s,s)},turnOf=()=>M.cfg.players[st.cur].seat===s;
  if(m.t==='hello'&&host){
    if(!M){let n=okName(m.name);if(!n)return;const used=new Set(net.list.filter(q=>q.s!==s).map(q=>key(q.n)));for(let k=2,b=n;used.has(key(n));k++)n=b.slice(0,12)+' '+k;net.name(s,n);if(auto)startMatch()}
    else if(m.id===M.id&&m.rev>M.rev)net.to(s,{t:'need'});else sync(s);
  }else if(m.t==='need'&&M)host?sync(s):sync();
  else if(m.t==='match'){
    const c=cleanMatch(m.m);if(!c)return;if(M&&c.id===M.id&&c.rev<=M.rev&&!(c.rev===M.rev&&!host&&c.log.length!==M.log.length))return;if(host){if(!M||c.id!==M.id)return;c.cfg=M.cfg}
    else if(!c.cfg.players.some(p=>p.seat===net.seat))return;
    if(before&&M&&c.id===M.id&&c.log.length<M.log.length){stats=before;save(K.stats,stats)}   /* dernière volée reprise : la victoire n'est plus comptée */
    if(M&&M.id!==c.id)cupM=null;   /* revanche : hors tournoi */
    c.net={code:net.code,host,seat:net.seat,cup:cupM&&{id:cupM.id,opp:cupM.opp}};if(!host)C.hang(true);begin(c);if(host)sync();
  }else if(m.t==='view'){const v=m.v;views[s]=v&&[v.cx,v.cy,v.w].every(Number.isFinite)&&v.w>.02?{cx:v.cx,cy:v.cy,w:v.w}:null;pass();fit()}
  else if(m.t==='live'&&M&&!mine()&&turnOf()){oppLive=cleanVolley(m.d)||[];pass();render()}
  else if(m.t==='vol'&&M){
    const d=cleanVolley(m.d);if(d&&m.id===M.id&&m.n===M.log.length)settle();
    if(!d||mine()||st.over||m.n!==M.log.length||m.id!==M.id||!turnOf())return host?sync(s):net.send({t:'need'});
    oppLive=[];pass();commit(d);
  }else if((m.t==='undo?'||m.t==='undo-no')&&M){
    if(host&&m.to!==0){if(Number.isInteger(m.to)&&m.to!==s)net.to(m.to,m,s);return}
    if(m.t==='undo-no')ask('Correction refusée',()=>{},'OK');
    else ask(seatName(s)+' veut corriger sa volée',()=>{popLog();sync()},'Accepter',()=>net?.to(s,{t:'undo-no',to:s}));
  }
  else if(m.t==='photo'&&M){if(lastBy<0||M.cfg.players[lastBy].seat!==s)return;pass();gotPhoto(m)}
  else if(m.t==='contest'){if(M&&m.id===M.id&&m.n===M.log.length-1&&lastBy>=0){if(lastBy===me()){if(!proof?.mine)contested(s)}else if(host)net.to(M.cfg.players[lastBy].seat,m,s)}}
  else if(m.t==='contest-no'){pass();if(proof&&!proof.mine){proof.st='no';renderProof()}}
  else if(m.t==='again?'&&M&&st.over){agree.add(s);pass();if(!want&&!asked){asked=true;ask(seatName(s)+' veut sa revanche',()=>{asked=false;agreeAgain()},'Accepter',()=>{asked=false;net?.send({t:'bye'});$('#again').disabled=true})}tryAgain()}
  else if(m.t==='again!'&&M&&st.over){agree.add(s);tryAgain()}
  else if(m.t==='bye'&&M){if(!host)netSt='bye';renderNet();if(st.over)endNet()}
}
function agreeAgain(){want=true;if(net?.host){agree.add(0);tryAgain()}else net?.send({t:'again!'});waitAgain()}
const waitAgain=()=>{$('#again').innerHTML='Demande envoyée';$('#again').disabled=true};
/* Tous les présents sont d'accord : nouveau match, nouvel ordre */
function tryAgain(){
  if(!net?.host||!M||!st.over||!agree.size)return;const L=M.cfg.players.map(p=>p.seat).filter(s=>net.here(s));
  if(L.length<2||!L.every(s=>agree.has(s)))return;agree=new Set();cupM=null;const{players,first,...r}=M.cfg;startMatch(L,r);
}
const alone=()=>!M.cfg.players.some(p=>p.seat!==net?.seat&&net?.here(p.seat));
function endNet(){if(!M?.net||!st?.over)return;if(!want)$('#again').disabled=netSt!=='on'||alone();tryAgain()}
/* À trois ou quatre, un joueur parti ou coupé depuis une minute passe son tour ; il retrouve sa place en revenant */
setInterval(()=>{
  if(!M?.net?.host||!net||!st||st.over||anim||M.cfg.players.length<3)return;const s=M.cfg.players[st.cur].seat,q=net.S[s];
  if(!s||q&&!q.gone&&(q.on||Date.now()-q.seen<60000)||alone())return;
  const d=[0,1,2].map(()=>({n:0,m:0,v:0}));oppLive=[];net.cast({t:'vol',id:M.id,n:M.log.length,d},s);commit(d);
},1000);
const link=()=>{const b=SITE||(/^https?:$/.test(location.protocol)&&!/appassets|localhost|127\.0/.test(location.host)?location.origin+location.pathname:'');return b?b+'#'+net.code:''};
const invite=()=>`Match de fléchettes sur JeanneDart ! Code : ${net.code}`+(link()?'\n'+link():'');
async function copy(b){const o=b.innerHTML;try{await navigator.clipboard.writeText(invite());b.innerHTML=ic('ok')}catch{b.innerHTML=ic('x')}setTimeout(()=>b.innerHTML=ic('copy'),2000)}
$('#lcopy').onclick=()=>copy($('#lcopy'));
$('#lshare').onclick=async()=>{if(window.DVAndroid)return window.DVAndroid.share(invite());if(navigator.share)try{await navigator.share({text:invite()});return}catch(e){if(e.name==='AbortError')return}copy($('#lcopy'))};
$('#lback').onclick=()=>{closeNet();cam.stop();show('home');renderHome()};

/* ---------- Test de l'installation, sans adversaire ---------- */
const T={on:false,all:[],vol:[],net:'',peak:0};let mx=null;
$('#totest').onclick=()=>{herr('');T.on=false;openCam(()=>{Object.assign(T,{on:true,all:[],vol:[],net:'',peak:0});openTest()},true,'test')};
function openTest(){
  cam.preview=true;T.err='';
  show('test');wake();const p=$('#tpane .pane');p.querySelector('.no').hidden=cam.live;if(cam.live){p.prepend(cam.video);cam.video.play().catch(()=>{});fit()}
  startMic();renderTest();if(!T.net||T.net!=='ok'){T.net='wait';renderTest();testNet().then(r=>{T.net=r;renderTest()})}
}
function startMic(){
  stopMic();const tr=cam.stream?.getAudioTracks()[0];if(!tr)return;
  try{const c=new AudioContext(),an=c.createAnalyser(),buf=new Float32Array(an.fftSize=1024);c.createMediaStreamSource(new MediaStream([tr])).connect(an);c.resume();
    mx={c,t:setInterval(()=>{an.getFloatTimeDomainData(buf);const v=Math.sqrt(buf.reduce((s,x)=>s+x*x,0)/buf.length),was=T.peak>.012;T.peak=Math.max(T.peak,v);$('#miclvl').style.width=Math.min(100,v*600)+'%';if(!was&&T.peak>.012)renderTest()},100)}}catch{}
}
function stopMic(){if(mx){clearInterval(mx.t);mx.c.close();mx=null}}
function testDart(b){const h=b.x==null?{n:0,m:0,v:0}:hitAt(b.x,b.y),d={...h,id:b.id,l:lab(h.n,h.m),q:!b.sure,ok:true};if(T.vol.length>=3)T.vol=[];T.vol.push(d);T.all.push(d);navigator.vibrate?.(15);if(b.sure)say(spoken(d));else setTimeout(()=>{if(screen==='test')say(spoken(d))},700);renderTest()}   /* doute : la voix attend la position affinée */
/* La position s'affine une fraction de seconde après l'annonce */
function onFix(b){
  const h=hitAt(b.x,b.y);
  if(screen==='test'){const d=T.all.find(q=>q.id===b.id);if(d){Object.assign(d,h,{l:lab(h.n,h.m),q:!b.sure});renderTest()}return}
  const l=late.find(q=>q.b?.id===b.id);if(l){l.b=b;return}
  const i=pend.findIndex(q=>q.id===b.id);if(i<0||!canInput())return;
  const p=pend[i];if(p.own)return;   /* le joueur a tranché : sa parole l'emporte */
  pend[i]={...h,id:b.id,auto:1,alt:b.alt,...(p.at!=null&&{at:p.at}),...(p.to!=null&&{to:p.to}),...(b.sure?{}:{q:1})};
  const t=preview(st,pend).turn;pend=pend.slice(0,t.darts.length);live();render();
}
let tf=0;
function onFrame(m){
  if(screen!=='test')return;if(m.view)$('#tview').getContext('2d').putImageData(new ImageData(m.view,150,150),0,0);
  if(++tf%6===0)$('#tinfo').textContent=T.err?'Erreur '+T.err:`${Math.round(cam.fps)} images/s · ${m.ch} zones changées · ${{init:'préparation',ready:'prête',busy:'quelqu’un devant',moved:'cible perdue'}[camState]||''}`;
}
function renderTest(){
  if(screen!=='test')return;const n=T.all.length,ok=T.all.filter(d=>d.ok).length,bad=!cam.live||camState==='moved';
  $('#tmsg').textContent=!cam.live?'Caméra coupée':camState==='moved'?lostMsg():camState==='busy'?hidden():camState==='init'?'Un instant':T.vol.length>=3?'Retire les flèches':'Lance';
  $('#tmsg').classList.toggle('warn',bad);
  const R=$('#tscore');R.textContent=n?ok+'/'+n:'';R.setAttribute('aria-label',n?`${ok} justes sur ${n}`:'Aucune flèche');
  $('#tdarts').innerHTML=n?T.all.map((d,i)=>`<button data-i="${i}" class="${d.ok?'':'ko'}${T.vol.includes(d)?' new':''}" aria-pressed="${!d.ok}" ${d.miss?'disabled aria-label="Flèche non vue"':''}>${d.miss?'–':d.l+(d.q?'?':'')}${d.fix?`<small>${d.fix}</small>`:''}</button>`).join(''):[1,2,3].map(k=>`<i>${k}</i>`).join('');
  $('#tcap').textContent=n?'Touche un score pour le corriger':'';
  const set=(id,c,l)=>{const e=$(id);e.className=c;e.setAttribute('role','img');e.setAttribute('aria-label',l)};
  set('#k-cam',cam.live?'ok':'ko',cam.live?'Caméra prête':'Caméra coupée');
  const mic=!!cam.stream?.getAudioTracks().length;set('#k-mic',!mic?'ko':T.peak>.012?'ok':'',!mic?'Micro absent':T.peak>.012?'Micro prêt':'Parle pour essayer le micro');
  set('#k-net',T.net==='ok'?'ok':T.net==='wait'?'':'ko',T.net==='ok'?'Jeu en ligne prêt':T.net==='wait'?'Vérification du réseau':'Jeu en ligne bloqué');
  $('#tplay').innerHTML=setup.mode==='online'?'Valider et inviter':'Valider et jouer';
}
/* Un toucher montre ce que voit l'appli */
$('#tpane').onclick=()=>{const v=$('#tview');v.hidden=!v.hidden;$('#tinfo').hidden=v.hidden};
$('#tdarts').onclick=e=>{const b=e.target.closest('[data-i]');if(b){const d=T.all[b.dataset.i];openPad('Vrai score',d,(n,m)=>{d.ok=d.n===n&&d.m===m;d.fix=d.ok?'':lab(n,m);if(d.ok)d.q=false;renderTest()})}};
$('#tmissed').onclick=()=>{T.all.push({l:'',ok:false,miss:true});renderTest()};
$('#tempty').onclick=()=>{cam.reset();T.vol=[];renderTest()};
/* Photo avant / après : permet de corriger la lecture sur la vraie cible du joueur */
$('#tshot').onclick=async()=>{
  const d=T.all.filter(d=>!d.miss).at(-1),u=await cam.shot('JeanneDart · lu '+(d?d.l+(d.q?'?':'')+' ('+d.x+', '+d.y+')':'rien'));if(!u)return;
  let ok=true;if(window.DVAndroid)ok=window.DVAndroid.saveImage(u.split(',')[1]);else{const a=document.createElement('a');a.href=u;a.download='jeannedart-'+Date.now()+'.jpg';a.click()}
  $('#tcap').textContent=ok?'Photo dans ta galerie':'Photo non enregistrée';
};
$('#tvoice').onclick=()=>{const v=setup.voice;setup.voice=true;say('Cent quatre-vingts !');setup.voice=v};
$('#trecal').onclick=()=>{stopMic();openCam(openTest,true,'test')};
const quitTest=()=>{cam.preview=false;stopMic();T.on=false;cam.stop();show('home');renderHome()};
$('#tback').onclick=quitTest;
/* Test validé : on garde la caméra réglée et on entre dans le jeu choisi à l'accueil */
$('#tplay').onclick=()=>{cam.preview=false;stopMic();T.on=false;if(cam.live){setup.cam=true;keep()}launch(true)};

/* ---------- Partie ---------- */
let M=null,st=null,pend=[],sel=-1,pad=null,forms={},tm=null,anim=false,before=null;
const me=()=>M?.net?M.cfg.players.findIndex(p=>p.seat===M.net.seat):-1;
const cur=()=>st.players[st.cur];
const mine=()=>st&&!st.over&&!isAI(cur())&&(!M.net||st.cur===me());
/* cible invisible : trop sombre, ou quelqu'un devant */
/* presque noir : dit tout de suite, même si rien ne cache la cible */
let dark=false,dim0=0;
const dusk=()=>{const l=cam.live?cam.light:255,t=performance.now();if(l>=(dark?18:13))dim0=0;else dim0||=t;const d=!!dim0&&t-dim0>3000;if(d!==dark){dark=d;renderCam();renderTest()}};
const hidden=()=>'Cible masquée';
/* cible perdue de vue : l'appli la cherche seule. On patiente, et on ne prévient que si elle reste introuvable */
let lostT=0,lostK=0;const gone=()=>performance.now()-lostT>6000,lostMsg=()=>!gone()?'Patiente':cam.light<28?'Trop sombre':'Cible perdue';
const canInput=()=>screen==='game'&&mine()&&!anim;
function begin(m){
  clearTimeout(tm);adv=null;due=null;late=[];off=lateOff=held=false;if(asked)shut();agree=new Set();want=asked=false;M=m;st=replay(M.cfg,M.log);pend=[];sel=-1;atNext=null;oppLive=[];anim=false;before=null;clip.drop();banner();
  if(needClear=cam.n>0)cam.over();closePad();closeProof();lastBy=-1;myShot=null;store();show('game');buildPanes();
  if(st.over){show('end');renderEnd();return}
  render();film();ready(M.log.length?'':call());kick();
}
/* Volée qui peut finir le match, devant la caméra : on garde les dernières secondes */
const film=()=>{if(cam.live&&mine()&&!anim&&canWin(st))clip.arm(cam.video,cam.view);else if(!clip.cutting)clip.off()};
const store=()=>{track();save(K.cur,M&&!st.over?{id:M.id,cfg:M.cfg,log:M.log,rev:M.rev,net:M.net}:null)};
const call=()=>'À '+cur().name;
/* fin d'animation en attente ; une volée reçue pendant ce temps la termine aussitôt */
let adv=null;const settle=()=>{if(anim&&adv&&!st.over){clearTimeout(tm);adv()}};
/* Fin de volée validée : la même fonction sert au joueur, à l'IA et à l'adversaire */
function commit(darts){
  const s=structuredClone(st);held=false;playVolley(s,darts);const T=s.turn,g=s.c.game,done=darts.slice(0,T.darts.length);
  M.log.push(done);M.rev++;lastBy=s.cur;closeProof();const who=s.players[s.cur];
  let t='';
  if(s.over)t='Game shot !';else if(s.legWon)t='Leg '+who.name;else if(T.bust)t='Bust';else if(g==='x01')t=String(T.pts);
  if(g==='train'&&!t)t=String((T.got||[]).reduce((a,b)=>a+b,0)||'Zéro');
  if(g==='clock'&&!t){const n=(T.got||[]).reduce((a,b)=>a+b,0),p=s.players[s.cur];t=n?'Au '+tgt(p.target):'Zéro'}
  if(t&&g!=='clock'||s.over||s.legWon)banner(t,g==='x01'&&!s.over&&T.pts>=100||s.over||s.legWon);if(g!=='cricket'||s.over||s.legWon)say(   /* cricket : le score se lit au tableau, la voix ne dit que « Prêt » */
    s.over||s.legWon?(s.over?'Victoire de ':'Manche pour ')+who.name:t||done.map(d=>spoken(d)).join(', '));
  st=s;pend=done;sel=-1;anim=true;closePad();if(s.over){before=structuredClone(stats);record(s);if(M.net?.cup)C.result(M.net.cup,M.id,s.players[me()].legs,s.players[1-me()].legs)}store();render();
  if(!isAI(who)&&(!M.net||s.cur===me())&&cam.n>0&&!off){needClear=true;cam.over()}off=false;
  adv=()=>{adv=null;anim=false;banner();pend=[];if(st.over){show('end');renderEnd();return}nextTurn(st);render();film();
    const p=cur(),L=late,lo=lateOff;late=[];lateOff=false;
    /* flèches déjà lancées avant la validation : elles comptent pour cette volée */
    if(L.length&&canInput()){for(const q of L)q.miss?onMiss(q.miss):onDart(q.b);if(lo)onCleared();return}
    if(L.length&&cam.n>0){needClear=true;cam.over()}
    ready(!isAI(p)&&g==='x01'&&finishRoute(p.score,3,st.c.out)&&p.open?p.name+', '+p.score+' pour finir':s.legsPlayed?call():'');kick()};tm=setTimeout(adv,s.over||s.legWon?1900:isAI(who)?900:1100);
}
const spoken=d=>!d.n?'raté':d.n===25?(d.m===2?'bull':'vingt-cinq'):(d.m===3?'triple ':d.m===2?'double ':'')+d.n;
function kick(){
  if(!st||st.over||!isAI(cur()))return;
  const v=aiVolley(st,forms[st.cur+M.id]??=newForm());let i=0;anim=true;
  const step=()=>{if(i<v.length){pend.push(v[i++]);render();tm=setTimeout(step,i<v.length?380:480)}else{pend=[];commit(v)}};
  tm=setTimeout(step,450);
}
const live=()=>M?.net&&net?.send({t:'live',d:pend});
/* ---------- Arbitre photo : l'adversaire voit la volée de près ; ne rien faire, c'est accepter ---------- */
let proof=null,lastBy=-1,myShot=null;
async function sendPhoto(){
  const id=M.id,n=M.log.length-1,r=await cam.photo(M.log[n].map(d=>d.x==null?[999,999]:[d.x,d.y])).catch(()=>null);
  if(!r||M?.id!==id||M.log.length!==n+1)return;myShot={n,...r};net?.send({t:'photo',id,n,j:r.jpeg,p:r.p});
}
function gotPhoto(m){
  if(!M||m.id!==M.id||m.n!==M.log.length-1||lastBy<0||lastBy===me())return;
  const j=m.j instanceof ArrayBuffer?new Uint8Array(m.j):m.j;if(!(j instanceof Uint8Array)||j.length>4e5||j[0]!==255||j[1]!==216||j[2]!==255)return;
  openProof({jpeg:j,p:Array.isArray(m.p)?m.p.slice(0,3):[],n:m.n});if(!st.over)proof.t=setTimeout(closeProof,12000);
}
/* L'adversaire conteste : on revoit sa propre photo, puis on corrige ou on maintient */
function contested(by){openProof({by,...(myShot?.n===M.log.length-1?myShot:{p:[]}),n:M.log.length-1,mine:true})}
function openProof(o){closeProof();proof=o;if(o.jpeg)o.url=URL.createObjectURL(new Blob([o.jpeg],{type:'image/jpeg'}));renderProof();$('#proof').classList.add('on')}
function closeProof(){if(!proof)return;clearTimeout(proof.t);if(proof.url)URL.revokeObjectURL(proof.url);proof=null;$('#proof').classList.remove('on');$('#vImg').removeAttribute('src')}
function renderProof(){
  const o=proof,L=M.log[o.n],opp=o.mine?seatName(o.by):M.cfg.players[lastBy].name,ok=q=>Array.isArray(q)&&q.length===2&&q.every(v=>Number.isFinite(v)&&v>=0&&v<=1);
  $('#vT').textContent=o.st==='no'?'Score maintenu':o.st?'Demande envoyée':o.mine?opp+' conteste':opp;
  $('#vPic').hidden=!o.url;if(o.url&&$('#vImg').getAttribute('src')!==o.url)$('#vImg').src=o.url;
  /* le numéro s'écarte de la pointe : un trait fin la montre sans la cacher */
  const at=[];$('#vMk').innerHTML=L.map((d,i)=>{const q=o.p[i];if(!ok(q))return'';const X=q[0]*100,Y=q[1]*100;let b=null;
    for(let a=0;a<12;a++){const x=X+11*Math.sin(a*Math.PI/6+Math.PI),y=Y-11*Math.cos(a*Math.PI/6+Math.PI);if(x<5||y<5||x>95||y>95)continue;const g=Math.min(...at.map(z=>Math.hypot(z[0]-x,z[1]-y)),...o.p.filter(ok).map(z=>Math.hypot(z[0]*100-x,z[1]*100-y)),11)-a*.05;if(!b||g>b.g)b={x,y,g}}
    at.push([b.x,b.y]);const k=4/Math.hypot(b.x-X,b.y-Y),e=1.6/Math.hypot(b.x-X,b.y-Y);return`<path d="M${b.x+(X-b.x)*k} ${b.y+(Y-b.y)*k}L${X+(b.x-X)*e} ${Y+(b.y-Y)*e}"/><circle cx="${b.x}" cy="${b.y}" r="4"/><text x="${b.x}" y="${b.y}">${i+1}</text>`}).join('');
  $('#vS').innerHTML=L.map(d=>`<b>${lab(d.n,d.m)}</b>`).join('');
  $('#vNo').hidden=!!o.st;$('#vNo').textContent=o.mine?'Maintenir':'Contester';$('#vOk').textContent=o.mine?'Corriger':'OK';$('#vOk').hidden=o.st==='ask';
}
$('#vNo').onclick=()=>{if(proof.mine){net?.send({t:'contest-no'});return closeProof()}clearTimeout(proof.t);proof.st='ask';renderProof();net?.send({t:'contest',id:M.id,n:proof.n})};
$('#vOk').onclick=()=>{if(!proof?.mine)return closeProof();const d=M.log.at(-1).map(q=>q.x==null?{...q}:{...q,auto:1});popLog();sync();if(canInput()){pend=d;live();render()}};
$('#vImg').onload=e=>{if(e.target.naturalWidth>2000)closeProof()};$('#vImg').onerror=()=>{if(proof?.url)closeProof()};
/* La voix dit le score validé, puis « Prêt » quand la caméra attend vraiment une nouvelle volée. Valider puis retirer, ou l'inverse : les deux marchent */
const OUT='Retire les flèches',doubts=()=>pend.flatMap((p,i)=>p.q?[i+1]:[]);let tsay=0,due=null,lostSaid=false,dsaid='';
const ready=t=>{due=hush?null:t;tellReady()};
/* une flèche arrive pendant l'annonce du score : on passe à la suite sans couper la voix */
let hush=false;const hurry=()=>{hush=true;settle();hush=false};
function tellReady(){
  if(due==null||screen!=='game'||!st||st.over||anim)return;const t=due;
  if(isAI(cur())){due=null;return}
  if(!cam.live||!mine()){due=null;return say(t)}
  if(pend.length){due=null;return}
  if(needClear||camState!=='ready')return;due=null;say('Prêt'+(t?'. '+t:''));
}
function tellDoubt(){const L=asks(),k=L.join();if(L.length&&k!==dsaid)say(`Flèche${L.length>1?'s':''} ${L.join(' et ')} à confirmer`);dsaid=k}
/* Volée finie et flèches retirées, mais pas encore validée : les flèches suivantes sont gardées pour la prochaine */
let late=[],off=false,lateOff=false;
const early=()=>off&&!needClear&&canInput()&&preview(st,pend).turn.done;
function keepLate(q){if(late.length<3)late.push(q);navigator.vibrate?.(15);if(late.length===1){clearTimeout(tsay);
  /* le joueur a repris ses lancers : la volée d'avant est validée telle quelle, la partie ne se bloque jamais. « Annuler » la rouvre */
  if(setup.auto&&!held&&!pad&&sel<0&&!wk&&!asked)return valid();say('Valide la volée')}}
/* Cible masquée, perdue puis retrouvée : dit à voix haute, le joueur est loin de l'écran */
function onState(s){
  clearTimeout(lostK);if(s==='moved'){if(camState!=='moved')lostT=performance.now();
    lostK=setTimeout(()=>{if(camState!=='moved')return;renderCam();renderTest();if(screen==='game'&&st&&!st.over&&!lostSaid&&(mine()||needClear)){lostSaid=true;say(cam.light<28?'Trop sombre':'Cible perdue. Vérifie le téléphone.')}},Math.max(0,lostT+6100-performance.now()))}
  camState=s;renderCam();renderTest();if(screen!=='game'||!st||st.over)return;
  if(s==='ready'){const w=lostSaid;lostSaid=false;if(due!=null)tellReady();else if(w)say(canInput()&&!pend.length&&!needClear?'Prêt':'Cible retrouvée')}
}
function put(d){
  if(!canInput())return;const full=preview(st,pend).turn.done;
  if(sel>=0){for(const k of['at','to'])if(pend[sel]?.[k]!=null)d[k]??=pend[sel][k];pend[sel]=d}else if(!full&&pend.length<3)pend.push(d);else return;
  sel=-1;const t=preview(st,pend).turn;pend=pend.slice(0,t.darts.length);          /* rien après un bust ou une fin */
  live();render();clearTimeout(tsay);if(pend.length===1)dsaid='';const tell=()=>{if(canInput()&&preview(st,pend).turn.done)tellDoubt()};
  if(t.done){if(d.auto)tsay=setTimeout(tell,700);else tell()}   /* flèche filmée : laisse la position s'affiner */
}
function onDart(b){
  if(screen==='test')return testDart(b);
  if(!needClear)hurry();if(early())return keepLate({b});   /* lancée juste après la validation, ou avant */
  if(!canInput()||needClear||cam.n>3)return render();
  if(proof&&!proof.mine&&!proof.st)closeProof();const h=hitAt(b.x,b.y);h.alt=b.alt;if(!b.sure)h.q=1;h.auto=1;h.id=b.id;
  if(pend.some(p=>!p.auto&&(p.x!=null&&Math.hypot(p.x-b.x,p.y-b.y)<25||p.pad&&p.n===h.n)))return;      /* déjà saisie à la main */
  /* un zéro déduit à tort ne prend pas la place d'une vraie flèche */
  const f=pend.length===3?pend.findIndex(p=>p.guess):-1;if(f>=0){pend.splice(f,1);clearTimeout(tsay)}
  if(preview(st,pend).turn.done)return;sel=-1;navigator.vibrate?.(15);tic();put(h);
}
/* Flèche ratée. Rebond, flèche au sol ou hors de la cible : 0. Restée plantée mais illisible : sa place probable, à confirmer */
const ZERO=()=>({n:0,m:0,v:0,auto:1,q:1,guess:1});
function missed(e){const g=e.how==='lost'&&e.guess?.every(Number.isFinite)?hitAt(...e.guess):null;return g?.m?{...g,auto:1,q:1,guess:1,alt:[null]}:ZERO()}
function onMiss(e){
  const d=missed(e);if(screen==='test')return testDart(d);
  if(!needClear)hurry();if(early())return keepLate({miss:e});
  if(!canInput()||needClear||pend.length>2||preview(st,pend).turn.done)return;if(proof&&!proof.mine&&!proof.st)closeProof();sel=-1;navigator.vibrate?.(15);put(d);
}
/* Flèche comptée puis tombée : elle vaut 0, l'ancien score reste proposé */
function onFell(e){
  const k=late.findIndex(q=>q.b?.id===e.id);if(k>=0){if(e.gone)late.splice(k,1);else late[k]={miss:{how:'bounce'}};return}
  const L=screen==='test'?T.vol:pend,i=L.findIndex(p=>p.id===e.id);if(i<0)return;const p=L[i];
  /* lecture restée illisible : ce n'était pas une flèche */
  if(e.gone){if(screen==='test'){L.splice(i,1);T.all=T.all.filter(q=>q!==p);return renderTest()}if(!canInput())return;clearTimeout(tsay);sel=-1;pend.splice(i,1);live();return render()}
  if(screen==='test'){Object.assign(p,{n:0,m:0,v:0,x:null,l:lab(0,0),q:true});return renderTest()}
  if(!canInput())return;clearTimeout(tsay);pend[i]={...ZERO(),guess:0,alt:[[p.x,p.y]]};live();render();
}
function onCleared(){if(screen==='test'){T.vol=[];renderTest();return}if(late.length){lateOff=true;return}needClear=false;
  /* flèches retirées : ce que la caméra n'a pas vu devient un 0 à confirmer */
  if(canInput()&&pend.length&&pend.some(p=>p.auto))while(pend.length<3&&!preview(st,pend).turn.done)pend.push(ZERO());off=!anim&&mine()&&pend.length>0&&preview(st,pend).turn.done;live();render();
  if(canInput()&&pend.length){clearTimeout(tsay);tellDoubt()}tellReady();autoValid()}
/* Validation automatique (d'origine, se coupe dans les réglages) : flèches retirées, la volée est validée, fin de manche comprise, sans toucher le téléphone.
   Une flèche lue mais incertaine passe avec sa valeur la plus probable (elle reste marquée, « annuler » permet de corriger). On ne demande que pour une flèche pas vue ou tombée, ou un doute sur le coup gagnant */
const asks=()=>setup.auto&&!wk?pend.flatMap((p,i)=>p.q&&p.guess!=null?[i+1]:[]):doubts();
let held=false;
function autoValid(){if(setup.auto&&off&&!held&&!pad&&sel<0&&canInput()&&pend.length&&!asks().length&&preview(st,pend).turn.done)valid()}
function valid(){if(!canInput()||(!pend.length&&!confirmEmpty()))return;clearTimeout(tsay);const d=pend.map(({n,m,v,x,y,est,at,to})=>({n,m,v,...(x==null||est?{}:{x,y}),...(at!=null&&{at}),...(to!=null&&{to})}));if(d.length&&atNext!=null)d[0].at??=atNext;atNext=null;const auto=pend.some(p=>p.auto);if(M.net)net?.send({t:'vol',id:M.id,n:M.log.length,d});commit(d);if(M.net&&auto)sendPhoto()}
/* Le double qui termine : la manche s'arrête là, on demande juste de confirmer */
let wk='',wt=0;const g0=()=>st.c.game;
function askWin(pv){
  const k=canInput()&&pend.length&&g0()!=='train'&&(pv.over||pv.legWon)?pend.map(p=>lab(p.n,p.m)).join(' '):'';if(k===wk)return;wk=k;clearTimeout(wt);if(winOpen){winOpen=false;shut()}if(!k)return film();if(pv.over)clip.cut(endClip);
  wt=setTimeout(()=>{if(wk!==k||screen!=='game'||!canInput()||$('#modal').classList.contains('on'))return;ask(pv.over?`Victoire de ${cur().name} ?`:`Manche pour ${cur().name} ?`,valid,'Confirmer',null,'Corriger');winOpen=true},pend.at(-1).auto?800:0);   /* flèche filmée : laisse la position s'affiner */
}
function confirmEmpty(){ask('Aucune flèche. Compter zéro ?',()=>{pend=[{n:0,m:0,v:0}];valid()},'Zéro');return false}
$('#okv').onclick=valid;$('#miss').onclick=()=>put({n:0,m:0,v:0});
$('#del').onclick=()=>{if(!canInput()||!pend.length)return;pend.splice(sel>=0?sel:pend.length-1,1);sel=-1;live();render()};
$('#alts').onclick=e=>{const b=e.target.closest('button');if(!b||!canInput())return;if(b.dataset.e)return editDart(+b.dataset.e);const[i,a]=b.dataset.a.split(','),p=pend[i];if(!p)return;if(a==='ok'){delete p.q;delete p.alt;delete p.guess;live();render()}else{sel=+i;const q=p.alt[a];put(q?hitAt(...q):{n:0,m:0,v:0})}autoValid()};
$('#slots').onclick=e=>{const b=e.target.closest('[data-s]');if(b&&canInput())editDart(+b.dataset.s)};
/* Score corrigé : la flèche est au bord, on la remet au point le plus proche dans le bon segment */
function near(n,m,x,y){
  if(n===25)return m===2?[0,0]:[0,-11];const c=ORDER.indexOf(n)*18,B=m===3?[[99.6,106.4]]:m===2?[[162.6,169.4]]:[[17,98],[108,161]];let b=null,e=1e9;
  for(const[p,q]of B)for(let i=0;i<=12;i++)for(let k=-8;k<=8;k++){const r=p+(q-p)*i/12,t=(c+k*1.05)*Math.PI/180,u=r*Math.sin(t),v=-r*Math.cos(t),d=Math.hypot(u-x,v-y);if(d<e){e=d;b=[u,v]}}
  return b;
}
/* Pavé de points, à la place de la cible : Double ou Triple ne vaut que pour la flèche suivante */
let km=1;
const quick=()=>!!setup.pad&&!cam.live;        /* la saisie des points n'existe que sans caméra */
const keysHTML=(k,b)=>`<div class="keys k3">${[2,3].map(m=>`<button data-k="${m}" class="${k===m?'on':''}" aria-pressed="${k===m}">${m===2?'Double':'Triple'}</button>`).join('')}${b(0,0,'0')}</div><div class="keys">${Array.from({length:20},(_,i)=>b(i+1,k)).join('')}</div><div class="keys k2">${b(25,1)}${b(25,2)}</div>`;
const keyBtn=x=>(n,m,l)=>{const k=pend.map((d,i)=>d.n===n&&(d.m===m||!n)?i+1:0).filter(Boolean).join(' ');return`<button data-n="${n}" data-m="${m}"${x}${n?'':' aria-label="Raté"'}>${l??lab(n,m)}${k&&st.c.game==='x01'?`<sup>${k}</sup>`:''}</button>`};
/* Clock : le numéro à toucher, dessiné comme sur la cible */
function clockHTML(p,x,b){
  const t=p.target,A=30,q=(r,d)=>{const a=d*Math.PI/180;return(150+r*Math.sin(a)).toFixed(1)+' '+(262-r*Math.cos(a)).toFixed(1)},bull=t===21||!t;
  const z=(m,f,sh,y,l,c)=>`<g role="button" tabindex="0" aria-label="${l}" data-n="${bull?25:t}" data-m="${m}"${x}><${sh} fill="${f}"/><text x="150" y="${y}" fill="${c}">${l}</text></g>`,w=(a,b)=>`path d="M${q(b,-A)}A${b} ${b} 0 0 1 ${q(b,A)}L${q(a,A)}A${a} ${a} 0 0 0 ${q(a,-A)}Z"`,dk=ORDER.indexOf(t)%2===0,g=dk?'#bf3a2f':'#2c7a50';
  return`<div class="ckz${x?' off':''}"><b>${bull?'Bull':t}</b><svg viewBox="0 0 300 270">${bull?z(1,'#2c7a50','circle cx="150" cy="135" r="128"',36,'25','#fff')+z(2,'#bf3a2f','circle cx="150" cy="135" r="62"',135,'Bull','#fff'):z(3,g,w(30,118),186,'Triple','#fff')+z(1,dk?'#24211b':'#efe3c4',w(118,192),106,'Simple',dk?'#efe3c4':'#24211b')+z(2,g,w(192,256),38,'Double','#fff')}</svg></div><div class="keys k1">${b(0,0,'0')}</div>`;
}
function renderKeys(ok,pv){
  const on=quick(),g=st.c.game,G=$('#game').classList;G.toggle('kp',on);$('#kp').hidden=!on;svg.style.display=on?'none':'';const t=$('#inp');t.hidden=cam.live;t.innerHTML=ic(on?'target':'keys');t.setAttribute('aria-label',on?'Noter sur la cible':'Noter les points');
  if(!on)$('#kp').innerHTML='';if(!on||g==='cricket')return;
  const x=!ok||pv.turn.done&&sel<0?' disabled':'',b=keyBtn(x);$('#kp').innerHTML=g==='clock'||g==='train'&&pv.players[pv.cur].target>=0?clockHTML(pv.players[pv.cur],x,b):`<fieldset${x}>${keysHTML(km,b)}</fieldset>`;
}
$('#kp').onclick=e=>{const b=e.target.closest('[data-n],[data-k]');if(!b||b.hasAttribute('disabled')||!canInput())return;if(b.dataset.k){km=km===+b.dataset.k?1:+b.dataset.k;return render()}const n=+b.dataset.n,m=+b.dataset.m;km=1;navigator.vibrate?.(12);put({n,m,v:n*m,pad:1})};
$('#how').onclick=e=>{const b=e.target.closest('[data-v]');if(b){setup.cam=b.dataset.v==='cam';if(!setup.cam)setup.pad=b.dataset.v==='1';keep();renderHome()}};
$('#inp').onclick=()=>{setup.pad=!setup.pad;km=1;keep();render();requestAnimationFrame(fit)};
function editDart(i){
  i=Math.min(i,pend.length);const d=pend[i];
  openPad('Flèche '+(i+1),d,(n,m)=>{if(!canInput())return;
    /* même score choisi : lecture confirmée ; autre score : la position probable, sinon le milieu du segment */
    if(d&&pend[i]&&d.n===n&&d.m===m){delete pend[i].q;delete pend[i].alt;pend[i].own=1;live();render();return askAt(i)||autoValid()}
    const a=d?.alt?.find(q=>{if(!q)return;const h=hitAt(...q);return h.n===n&&h.m===m}),q=n===25&&m===1?{x:0,y:-11}:n?aimPoint(n,m):null,w=!a&&q&&d?.x!=null&&!d.est&&near(n,m,d.x,d.y),h=a?hitAt(...a):w?hitAt(...w):q?hitAt(q.x,q.y):{n:0,m:0,v:0};if(!a&&!w)h.est=1;if(!d)h.pad=1;sel=d?i:-1;put(h);askAt(i)||autoValid()},
    d&&(()=>{if(canInput()){pend.splice(i,1);sel=-1;live();render()}}));
}
/* Clock : le numéro affiché n'est pas le bon (flèche pas vue plus tôt). Le joueur le remet d'un toucher, et la partie suit.
   atNext : numéro choisi avant la première flèche ; sinon il est porté par la flèche */
let atNext=null;
const canAt=()=>canInput()&&g0()==='clock'&&!M.net;
const atOk=(d,t)=>{const z={double:2,triple:3}[st.c.clockZone];return t===21||!t?d.n===25&&(!z||d.m===2):d.n===t&&(!z||d.m===z)};
function setAt(i,t){if(!canAt())return;
  if(pend[i]){pend[i].at=t;pend=pend.slice(0,preview(st,pend).turn.darts.length)}
  else if(pend.length)pend.at(-1).to=t;else st.players[st.cur].target=atNext=t;
  live();render()}
/* Flèche corrigée à la main sur un autre numéro : il visait sûrement celui-là */
function askAt(i){const d=pend[i];if(!canAt()||!d?.n||preview(st,pend).turn.got?.[i])return false;const t=d.n===25?(st.c.clockEnd==='20'?0:21):d.n;if(!atOk(d,t)||!t&&st.c.clockStart!=='bull')return false;
  ask(`Tu visais le ${tgt(t)} ?`,()=>{setAt(i,t);autoValid()},'Oui',autoValid,'Non');return true}
function openAt(){const p=preview(st,pend).players[st.cur];pad={at:p.target};renderPad();$('#pad').classList.add('on')}
/* Pavé de score : multiplicateur, puis numéro. Les lectures probables sont en tête. */
function openPad(t,d,go,rm){pad={t,d,go,rm,m:d?.n&&d.n!==25?d.m:1};renderPad();$('#pad').classList.add('on')}
function closePad(){pad=null;$('#pad').classList.remove('on')}
function renderPad(){
  if(pad.at!=null){const c=st.c,B=[...(c.clockStart==='bull'?[[0,'Bull']]:[]),...Array.from({length:20},(_,i)=>[i+1,i+1]),...(c.clockEnd==='20'?[]:[[21,'Bull']])],k=B.length-20,f=B[0][0]===0;
    const b=([t,l])=>`<button data-at="${t}"${pad.at===t?' class="on"':''}>${l}</button>`;$('#pT').textContent='Tu es au';
    $('#pB').innerHTML=(f?`<div class="keys k1">${b(B[0])}</div>`:'')+`<div class="keys">${B.slice(f?1:0,(f?1:0)+20).map(b).join('')}</div>`+(k>(f?1:0)?`<div class="keys k1">${b(B.at(-1))}</div>`:'');return}
  const{d,m}=pad,is=(n,k)=>d&&d.n===n&&d.m===k?' class="on"':'',b=(n,k,l)=>`<button data-n="${n}" data-m="${k}"${is(n,k)}>${l??lab(n,k)}</button>`;
  $('#pT').textContent=pad.t;const S=d?.q||d?.alt?.length?[[d.n,d.m],...(d.alt||[]).filter(Boolean).map(q=>{const h=hitAt(...q);return[h.n,h.m]})].filter((q,i,L)=>L.findIndex(z=>z[0]===q[0]&&z[1]===q[1])===i):[];
  $('#pB').innerHTML=(S.length>1?`<div class="sug">${S.map(([n,k])=>b(n,k)).join('')}</div>`:'')
    +keysHTML(m,b)+(pad.rm?'<button class="txt red" data-rm>Retirer cette flèche</button>':'');
}
$('#pX').onclick=closePad;$('#pad').onclick=e=>{if(e.target.id==='pad')return closePad();const b=e.target.closest('#pB button');if(!b||!pad)return;if(b.dataset.at){const t=+b.dataset.at;closePad();setAt(-1,t);return autoValid()}
  if(b.dataset.k){pad.m=pad.m===+b.dataset.k?1:+b.dataset.k;return renderPad()}const p=pad;closePad();'rm'in b.dataset?p.rm():p.go(+b.dataset.n,+b.dataset.m)};
function popLog(){late=[];off=lateOff=false;
  clearTimeout(tm);if(before){stats=before;before=null;save(K.stats,stats)}
  let v;do{v=M.log.pop()}while(!M.net&&M.log.length&&isAI(replay(M.cfg,M.log).players[replay(M.cfg,M.log).cur]));
  M.rev++;const q=quick()&&!M.net;begin(M);
  /* volée filmée annulée : elle revient telle quelle, à corriger puis à valider soi-même */
  if(cam.live&&!M.net&&v?.length&&canInput()){pend=v.map(d=>({...d}));held=true;off=!cam.n;due=null;return render()}
  if(q&&v?.length>1){pend=v.slice(0,-1).map(d=>({...d}));render()}
}
function undo(){if(quick()&&canInput()&&pend.length){pend.pop();sel=-1;live();return render()}if(!M?.log.length||anim&&!st.over&&!(quick()&&!M.net))return;if(!M.net)return popLog();if(netSt!=='on')return;const P=M.cfg.players,i0=me(),by=P.map((_,k)=>P[(i0+1+k)%P.length]).find(p=>p.seat!==M.net.seat&&net.here(p.seat));if(!by)return;
  ask('Demander à corriger la volée ?',()=>net.to(by.seat,{t:'undo?',to:by.seat}),'Demander')}
$('#undo').onclick=undo;$('#eundo').onclick=()=>g0()==='train'?goOn():undo();
$('#scores').onclick=e=>{if(e.target.closest('[data-at]')&&canAt())return openAt();if(e.target.closest('#trE'))endTrain()};
$('#quit').onclick=()=>g0()==='train'?endTrain():ask(M.net?'Quitter le match ?':'Mettre en pause ?',leave,'Quitter');
/* Fin de séance, quand le joueur le décide : tout ce qui est planté compte, même la volée en cours */
function endTrain(){
  if(pend.length&&canInput()){const s=structuredClone(st);playVolley(s,pend);M.log.push(pend.map(d=>({...d})));M.rev++;st=s}
  if(!M.log.length)return leave('train');clearTimeout(tm);adv=null;anim=false;banner();pend=[];closePad();
  st.over=true;st.winner=st.cur;before=structuredClone(stats);record(st);store();show('end');renderEnd()}
/* Séance reprise là où elle en était */
function goOn(){stats=before||stats;before=null;save(K.stats,stats);begin(M)}
function leave(to){clearTimeout(tm);clip.drop();closeProof();closeNet();cam.stop();M=st=null;pend=[];anim=false;show(to==='train'?'train':'home');renderHome()}
$('#snd').onclick=()=>{setup.voice=!setup.voice;keep();render()};
$('#mic').onclick=()=>{muted=!muted;cam.mute(muted);render()};
function banner(t,big){const b=$('#banner');b.hidden=!t;b.classList.toggle('huge',!!big);b.firstElementChild.textContent=t||''}
/* ---------- Cible ---------- */
const P=(r,d)=>{const a=d*Math.PI/180;return(r*Math.sin(a)).toFixed(2)+' '+(-r*Math.cos(a)).toFixed(2)};
const wedge=(a,b,i)=>`M${P(b,i*18-9)}A${b} ${b} 0 0 1 ${P(b,i*18+9)}L${P(a,i*18+9)}A${a} ${a} 0 0 0 ${P(a,i*18-9)}Z`;
function boardSVG(col){
  const R=RAD;let s='<circle r="200" fill="#191713"/>';
  ORDER.forEach((n,i)=>{const dk=i%2===0,a=dk?'#24211b':'#efe3c4',b=dk?'#bf3a2f':'#2c7a50';
    s+=`<path d="${wedge(R.ob,R.ti,i)}${wedge(R.to,R.di,i)}" fill="${col?col(n,1):a}"/><path d="${wedge(R.ti,R.to,i)}" fill="${col?col(n,3):b}"/><path d="${wedge(R.di,R.do,i)}" fill="${col?col(n,2):b}"/><text transform="translate(${P(185,i*18)})" text-anchor="middle" dominant-baseline="central" fill="#efe3c4" font-family="Geist,sans-serif" font-weight="400" font-size="17">${n}</text>`});
  return s+`<circle r="${R.ob}" fill="${col?col(25,1):'#2c7a50'}"/><circle r="${R.ib}" fill="${col?col(25,2):'#bf3a2f'}"/><g fill="none" stroke="#191713" stroke-opacity=".55" stroke-width=".7">${Object.values(R).map(r=>`<circle r="${r}"/>`).join('')}<path d="${ORDER.map((_,i)=>`M${P(R.ob,i*18+9)}L${P(R.do,i*18+9)}`).join('')}"/></g>`;
}
const BOARD=boardSVG();
/* Zone d'entraînement : segments choisis, couleur de l'appli */
const zoneSVG=z=>z.map(k=>{const[n,m]=k.split('.').map(Number),i=ORDER.indexOf(n),R=RAD;return n===25?m===2?`<circle r="${R.ib}"/>`:`<path fill-rule="evenodd" d="M${P(R.ob,0)}A${R.ob} ${R.ob} 0 1 1 ${P(R.ob,180)}A${R.ob} ${R.ob} 0 1 1 ${P(R.ob,0)}ZM${P(R.ib,0)}A${R.ib} ${R.ib} 0 1 1 ${P(R.ib,180)}A${R.ib} ${R.ib} 0 1 1 ${P(R.ib,0)}Z"/>`:`<path d="${m===3?wedge(R.ti,R.to,i):m===2?wedge(R.di,R.do,i):wedge(R.ob,R.ti,i)+wedge(R.to,R.di,i)}"/>`}).join('');
const DARK=(n,m)=>m>1?(n===25?'#4a4538':'#3a362c'):ORDER.indexOf(n)%2||n===25?'#2b2821':'#211e18';
const zoomSVG=(z,D)=>{const[x,y,s]=frame(z,D);return`<svg viewBox="${x} ${y} ${s} ${s}" class="heat zc" role="img" aria-label="Où tes flèches se plantent autour de ${zoneName(z)}">${cloudSVG(z,D,s/400*4.4)}</svg>`};
const cloudSVG=(z,D,r=3)=>`${boardSVG(DARK)}<g class="zn">${zoneSVG(z)}</g><g class="dts">${D.map(([x,y,k])=>`<circle cx="${x}" cy="${y}" r="${r.toFixed(2)}"${k?' class="in"':''}/>`).join('')}</g>`;
/* Une pastille numérotée par flèche ; le segment touché s'éclaire un instant */
const seen={};
function drawDarts(g,L,k,dim=-1){
  if(!g)return;const old=seen[k]||[],now=L.map(d=>d.x==null?'':d.id??d.x+','+d.y);seen[k]=now;let s='',f='';const R=RAD,at=[];
  L.forEach((d,i)=>{if(d.x==null)return;let X=Math.max(-190,Math.min(190,d.x)),Y=Math.max(-190,Math.min(190,d.y));const j=ORDER.indexOf(d.n),nw=!old.includes(now[i]);
    if(nw&&d.n)f+=d.n===25?`<circle class="flash" r="${d.m===2?R.ib:R.ob}"/>`:`<path class="flash" d="${d.m===3?wedge(R.ti,R.to,j):d.m===2?wedge(R.di,R.do,j):Math.hypot(d.x,d.y)<R.ti?wedge(R.ob,R.ti,j):wedge(R.to,R.di,j)}"/>`;
    /* flèches serrées : les numéros s'écartent, un trait garde l'impact exact */
    let x=X,y=Y;for(let t=0;t<14&&at.some(q=>Math.hypot(q[0]-x,q[1]-y)<21);t++){const a=i*2.1+t*.7,z=12+t*2;x=X+z*Math.sin(a);y=Y-z*Math.cos(a)}at.push([x,y]);
    s+=`<g class="mk${nw?' new':''}${d.q?' q':''}" opacity="${dim>=0&&dim!==i?.35:1}">${x!==X||y!==Y?`<path d="M${X} ${Y}L${x} ${y}"/><circle class="pt" cx="${X}" cy="${Y}" r="2.6"/>`:''}<circle cx="${x}" cy="${y}" r="9.5"/><text x="${x}" y="${y}">${i+1}</text></g>`});
  g.innerHTML=f+s;
}
const svg=$('#board');svg.innerHTML=`<g id="bd">${BOARD}</g><g id="zn" class="zn"></g><g id="marks"></g>`;
const toB=e=>{const r=svg.getBoundingClientRect(),k=400/r.width;return[(e.clientX-r.left)*k-200,(e.clientY-r.top)*k-200,r]};
let pr=null;
function press(e){const[x,y,r]=toB(e),h=hitAt(x,y),L=$('#loupe');pr=h;L.hidden=false;L.firstElementChild.setAttribute('viewBox',`${x-25} ${y-25} 50 50`);L.lastElementChild.textContent=lab(h.n,h.m);
  const px=e.clientX-r.left,py=e.clientY-r.top;L.style.left=Math.min(r.width-60,Math.max(60,px))+'px';L.style.top=(py>120?py-100:py+110)+'px'}
svg.onpointerdown=e=>{if(!canInput())return;
  /* volée complète : toucher une flèche ouvre sa correction */
  if(preview(st,pend).turn.done){const[x,y]=toB(e),i=pend.map((d,i)=>[d.x==null?999:Math.hypot(d.x-x,d.y-y),i]).sort((a,b)=>a[0]-b[0])[0];if(i&&i[0]<30)editDart(i[1]);return}e.preventDefault();svg.setPointerCapture(e.pointerId);press(e)};
svg.onpointermove=e=>{if(pr)press(e)};
svg.onpointerup=()=>{if(!pr)return;const h=pr;pr=null;$('#loupe').hidden=true;put(h)};
svg.onpointercancel=()=>{pr=null;$('#loupe').hidden=true};svg.oncontextmenu=e=>e.preventDefault();

/* ---------- Écrans vidéo ---------- */
/* À deux : les deux cibles. À trois ou quatre : seulement celle du joueur en cours */
let paneOf=[0];
const vidOf=k=>vids[k]??=(()=>{const v=document.createElement('video');Object.assign(v,{autoplay:true,playsInline:true});v.setAttribute('playsinline','');v.onresize=v.onloadedmetadata=fit;return v})();
function buildPanes(){
  const el=$('#panes'),P=M?.net&&M.cfg.players,n=P?P.length:1,i0=me();
  /* caméra en marche : la vidéo remplace la cible dessinée, qui ne sert qu'à la saisie sans caméra */
  $('#game').classList.toggle('film',cam.live);(cam.live?el.parentNode:$('.boardwrap')).append($('#banner'),$('#empty'));
  el.hidden=!cam.live&&!(P&&Object.keys(streams).length);if(el.hidden){el.innerHTML='';return}
  paneOf=P?n===2?[i0,1-i0]:P.map((_,i)=>i):[-1];
  el.innerHTML=paneOf.map(()=>'<div class="pane"><div class="no"></div><div class="cap2"></div></div>').join('');
  el.classList.toggle('two',n===2);el.classList.toggle('one',n>2);
  paneOf.forEach((i,k)=>{const b=el.children[k],no=b.querySelector('.no');
    if(i<0||i===i0){if(cam.live){b.prepend(cam.video);cam.video.play().catch(()=>{})}else no.innerHTML=ic('camoff');return}
    const s=P[i].seat,ms=streams[s];if(!ms){no.innerHTML=ic('video');return}const v=vidOf(s);if(v.srcObject!==ms)v.srcObject=ms;b.prepend(v);v.play().catch(()=>{})});
  fit();
}
/* Zoome chaque vidéo sur la cible */
function fit(){
  const z=(v,w)=>{const p=v.parentNode;if(!p?.classList?.contains('pane'))return;if(!w||!v.videoWidth){v.removeAttribute('style');return}
    const pw=p.clientWidth,ph=p.clientHeight,r=v.videoHeight/v.videoWidth,B=Math.min(pw,ph)/w.w,W=Math.max(B,Math.min(B*1.25,Math.max(pw,ph/r))),H=W*r,at=(c,L,P)=>L>=P?Math.min(0,Math.max(P-L,P/2-c*L)):P/2-c*L;   /* sans bande noire tant que la cible reste entière */
    v.style.cssText=`width:${W}px;height:${H}px;left:${at(w.cx,W,pw)}px;top:${at(w.cy,H,ph)}px;object-fit:fill`};
  z(cam.video,cam.view);for(const k in vids)z(vids[k],views[k]);
}
addEventListener('resize',fit);new ResizeObserver(fit).observe($('#panes'));cam.video.onresize=fit;
function renderNet(){
  const n=$('#net');let t='';
  if(M?.net){const L=M.cfg.players.filter(p=>p.seat!==M.net.seat),off=L.find(p=>!net?.here(p.seat)&&!net?.left(p.seat));
    t=netSt==='bye'?seatName(0)+' est parti':!M.net.host&&netSt!=='on'?NMSG[netSt]:L.every(p=>net?.left(p.seat))?(L.length>1?'Tout le monde est parti':L[0].name+' est parti'):off?off.name+' se reconnecte':'';
    $$('#scores .pc').forEach((e,i)=>e.classList.toggle('gone',!!net?.left(M.cfg.players[i]?.seat)))}
  n.hidden=!t;n.textContent=t;
}
function renderCam(){
  const el=$('#cst');if(!st)return;let t='',w=false;
  if(st.over)t='';else if(M.net&&st.cur!==me()||isAI(cur()))t='Lance';
  else if(!cam.live){t=camState==='lost'&&setup.cam?'Caméra coupée':'À toi';w=t!=='À toi'}
  else if(dark){t='Trop sombre';w=true}
  else if(camState==='moved'){t=lostMsg();w=gone()}
  else if(camState==='seek'){t=hidden();w=true}
  else if(needClear){t=OUT;w=true}
  else if(preview(st,pend).turn.done)t=asks().length?'À confirmer':setup.auto&&!off&&!held?OUT:'Valide';
  else t=camState==='init'?'Un instant':camState==='busy'?hidden():'Prêt';
  el.textContent=t;el.classList.toggle('warn',w);
  /* image inutilisable : on le voit aussi de loin, sur la vidéo */
  const pn=cam.video.closest('.pane'),hid=cam.live&&!st.over&&(dark||camState==='moved'||camState==='seek');if(pn){pn.classList.toggle('off',hid);pn.dataset.off=dark?'Trop sombre':camState==='moved'?lostMsg():'Cible masquée'}
  cam.idle=!mine()&&!anim&&!needClear&&!cam.n&&camState==='ready';
  $('#empty').hidden=!(cam.live&&mine()&&(needClear||camState==='moved'&&gone()));
  $('#empty').innerHTML=camState==='moved'?'Recaler la caméra':'La cible est vide';
}
$('#empty').onclick=()=>{if(camState==='moved'){openCam(()=>{show('game');buildPanes();sendView();render()},!!M.net,'game');return}cam.reset();needClear=false;render()};

/* ---------- Rendu ---------- */
/* Cricket : trois cases à remplir ; fermé = bloc plein, foncé tant qu'on y marque, couleur de l'appli quand plus personne n'y marque */
const mark=(p,n,ps)=>{const k=p.marks[n],all=k>2&&ps.length>1&&ps.every(q=>q.marks[n]>2);return`<div class="st" role="img" aria-label="${all?'fermé par tous':k>2?'fermé':k+' sur 3'}">${k>2?`<b class="${all?'all':''}"></b>`:[0,1,2].map(i=>`<i class="${i<k?'on':''}"></i>`).join('')}</div>`};
const legs=p=>st.c.legs>1?`<span class="dots" role="img" aria-label="${p.legs} leg sur ${st.c.legs}">${'●'.repeat(p.legs)}${'○'.repeat(Math.max(0,st.c.legs-p.legs))}</span>`:'';
const av=s=>s.darts?(s.pts/s.darts*3).toFixed(1):'–',tgt=t=>t>(st.c.clockEnd==='20'?20:21)?'Fini':t===21||t===0?'Bull':({double:'D',triple:'T'}[st.c.clockZone]||'')+t;
/* 501 : le score reste celui du début de volée jusqu'à la validation ; seule la suggestion de finish suit les flèches */
const val=(p,i)=>st.c.game==='x01'?(st.players[i]??p).score:st.c.game==='cricket'?p.points:st.c.game==='train'?p.s.hits:tgt(p.target);
function render(){
  if(!st||screen!=='game')return;
  const shown=pend.length?pend:oppLive,pv=anim&&st.turn.done?st:preview(st,shown),T=pv.turn,ok=canInput(),g=st.c.game;
  $('#game').classList.toggle('ck',g==='cricket');
  const clk=g==='clock'||g==='train';$('#zn').innerHTML=g==='train'?zoneSVG(st.c.zone):'';$('#gtitle').textContent=gname(st.c)+(st.c.legs>1?` · ${st.leg}/${st.c.legs*2-1}`:'');
  $('#who').textContent=cur().name;
  let h='';for(let i=0;i<3;i++){const d=shown[i];h+=`<button class="slot${d?d.q?' q':' f':''}${sel===i?' sel':''}" data-s="${i}" ${ok&&(d||!T.done)?'':'disabled'} aria-label="Flèche ${i+1}${d?' : '+lab(d.n,d.m)+', toucher pour corriger':', saisir'}">${d?(clk&&T.got&&!T.got[i]?'0':lab(d.n,d.m))+(d.q?'?':'')+(clk&&T.got&&!T.got[i]&&d.n?`<small>${lab(d.n,d.m)}</small>`:''):i+1}</button>`}
  const sum=shown.reduce((s,d)=>s+d.v,0);
  $('#slots').innerHTML=h+(g==='x01'?`<div class="tot${T.bust?' bust':''}">${T.bust?'Bust':sum}</div>`:clk?'':`<div class="tot">${val(pv.players[pv.cur])}</div>`);
  const p=pv.players[pv.cur],rt=g==='x01'&&st.c.tips&&!T.done&&p.open?finishRoute(p.score,3-T.darts.length,st.c.out,isAI(p)||M.net&&pv.cur!==me()?undefined:odds(flat(stats.players[key(p.name)]).t)):null;
  $('#hint').innerHTML=rt?rt.map(t=>`<b>${lab(t.n,t.m)}</b>`).join(''):g==='x01'&&!p.open?'<span>Double pour entrer</span>':'';
  /* flèche douteuse : garder la lecture ou choisir un autre score probable, d'un toucher */
  const qi=ok&&sel<0?pend.findIndex(d=>d.q&&d.alt?.length):-1,al=$('#alts');al.hidden=qi<0;
  al.innerHTML=qi<0?'':`<span>Flèche ${qi+1}</span><button data-a="${qi},ok">${lab(pend[qi].n,pend[qi].m)}</button>`+pend[qi].alt.map((q,j)=>{const t=q?hitAt(...q):{n:0,m:0};return`<button data-a="${qi},${j}">${lab(t.n,t.m)}</button>`}).join('')+`<button data-e="${qi}">Autre</button>`;
  drawDarts($('#marks'),shown,'g',sel);
  $('#okv').disabled=$('#miss').disabled=!ok;$('#miss').disabled||=sel<0&&T.done;$('#del').disabled=!ok||!pend.length;
  $('#okv').innerHTML=!ok?'Valider':T.bust?'Bust':'Valider'+(g==='x01'&&pend.length?' '+sum:'');$('#okv').setAttribute('aria-label','Valider la volée'+(g==='x01'?' : '+sum:''));
  $('#undo').disabled=quick()&&ok&&pend.length?false:!M.log.length||(anim&&!st.over&&!(quick()&&!M.net));$('#snd').innerHTML=ic(setup.voice?'vol':'mute');$('#snd').setAttribute('aria-label','Voix du marqueur');$('#mic').innerHTML=ic(muted?'micoff':'mic');$('#mic').setAttribute('aria-label','Micro');$('#snd').classList.toggle('off',!setup.voice);$('#snd').setAttribute('aria-pressed',setup.voice);
  $('#mic').hidden=!M.net||!cam.stream?.getAudioTracks().length;$('#mic').classList.toggle('off',muted);$('#mic').setAttribute('aria-pressed',!muted);
  svg.classList.toggle('off',!ok);renderKeys(ok,pv);renderScores(pv);renderCam();renderNet();askWin(pv);
}
function renderScores(s){
  const g=s.c.game,ps=s.players,pn=$('#panes'),i0=me(),two=!!M.net;
  /* le prénom de celui qui joue, au-dessus de sa cible */
  const tn=!pn.hidden&&ps.length>1;$('#game').classList.toggle('tn',tn);$('#tname').hidden=!tn;$('#tname').textContent=ps[s.cur].name;
  if(!pn.hidden){const duo=two&&ps.length===2;
    [...pn.children].forEach((el,k)=>{const i=paneOf[k]<0?s.cur:paneOf[k],p=ps[i];el.classList.toggle('act',two&&i===s.cur);el.querySelector('.cap2').innerHTML=`<span>${duo||!tn?esc(p.name):''} ${legs(p)}</span><b>${val(p,i)}</b>`});
    if(duo){const a=s.cur===i0?'me':'opp';if(!pn.classList.contains(a)){pn.classList.remove('me','opp');pn.classList.add(a);requestAnimationFrame(fit)}}}
  if(two)net?.show(ps.length<3||s.cur===i0,ps.length<3?0:1.2e6);
  const el=$('#scores');
  if(g==='cricket'){
    /* deux joueurs visibles : celui qui joue et son adversaire le mieux placé (à deux, l'ordre reste fixe) */
    const tot=p=>CR.reduce((k,n)=>k+p.marks[n],0),sg=s.c.cricket==='cutthroat'?-1:1;
    const riv=ps.map((p,i)=>i).filter(i=>i!==s.cur).sort((i,j)=>sg*(ps[j].points-ps[i].points)||tot(ps[j])-tot(ps[i]))[0];
    const two=ps.length<=2?ps.map((_,i)=>i):[s.cur,riv];
    const ro=(l,f,c)=>`<tr class="${c}">${two.length?[two[0],null,two[1]].map((i,k)=>k===1?`<th>${l}</th>`:i==null?'<td></td>':`<td class="${i===s.cur?'act':''}">${f(ps[i])}</td>`).join(''):''}</tr>`,ce=(n,i)=>i==null?'<td></td>':`<td class="${i===s.cur?'act':''}">${mark(ps[i],n,ps)}</td>`;
    const kp=quick(),ok=canInput(),kb=keyBtn(!ok||s.turn.done&&sel<0?' disabled':''),mid=n=>kp?`<th scope="row"><div class="ck3">${kb(n,1)}${kb(n,2)}${n===25?'':kb(n,3)}</div></th>`:`<th scope="row">${n===25?'Bull':n}</th>`;if(kp)el.innerHTML='';
    (kp?$('#kp'):el).innerHTML=`<div class="crk${kp?' in':''}"><table><thead>${ro('',p=>`<span>${esc(p.name)}</span>`,'nm')}${ro('Points',p=>p.points,'pt')}${ro('Legs',p=>p.legs+(s.c.legs>1?`<small> / ${s.c.legs}</small>`:''),'lg')}</thead><tbody>${CR.map(n=>`<tr class="${ps.length>1&&ps.every(p=>p.marks[n]>2)?'dead':''}">${ce(n,two[0])}${mid(n)}${ce(n,two[1])}</tr>`).join('')}${kp?`<tr class="z"><td></td><th><div class="ck3">${kb(0,0,'0')}</div></th><td></td></tr>`:''}</tbody></table></div>`;
  }else if(g==='train'){const q=ps[0].s;el.innerHTML=`<div class="pcs trc"><div><b>${q.darts}</b><span>${q.darts>1?'Jouées':'Jouée'}</span></div><div><b>${q.hits}</b><span>${q.hits>1?'Touchées':'Touchée'}</span></div><button id="trE">Terminer</button></div>`}
  else el.innerHTML=`<div class="pcs" style="--c:${ps.length===1?1:2}">${ps.map((p,i)=>`<div class="pc ${i===s.cur?'act':''}"><div class="pn">${esc(p.name)} ${isAI(p)&&!/^(Bot|IA) /.test(p.name)?`<i>${LV[lvl(p)].n}</i>`:''} ${legs(p)}</div><div class="sline">${g==='clock'&&i===s.cur&&canAt()?`<button class="ps set" data-at aria-label="Numéro ${val(p,i)}, toucher pour changer">${val(p,i)}</button>`:`<div class="ps">${val(p,i)}</div>`}${g==='x01'?`<dl><div><dt>Moyenne</dt><dd>${av(st.players[i].s)}</dd></div><div><dt>Dernière</dt><dd>${st.players[i].last??'–'}</dd></div></dl>`:''}</div>${g==='clock'?`<div class="bar"><i style="width:${Math.min(100,(s.c.clockStart==='bull'?p.target/(s.c.clockEnd==='20'?21:22):(p.target-1)/(s.c.clockEnd==='20'?20:21))*100)}%"></i></div>`:''}</div>`).join('')}</div>`;
}

/* ---------- Fin ---------- */
const pc=(a,b)=>b?Math.round(a/b*100)+' %':'–';
function renderEnd(){
  const ps=st.players,w=ps[st.winner],g=st.c.game;$('#wname').textContent=g==='train'?w.s.hits+' / '+w.s.darts:w.name;$('#end .lab').textContent=g==='train'?zoneName(st.c.zone):'Victoire';endClip();
  $('#wsub').textContent=st.c.legs>1?ps.map(p=>p.legs).join(' – '):g==='cricket'?ps.map(p=>p.points).join(' – '):'';
  const r=g==='train'?[]:[['Manches',p=>p.legs]];
  if(g==='x01')r.push(['Moyenne',p=>av(p.s)],['9 premières',p=>p.s.f9d?(p.s.f9p/p.s.f9d*3).toFixed(1):'–'],['Meilleure volée',p=>p.s.hi],['180 / 140+ / 100+',p=>`${p.s.t180} / ${p.s.t140} / ${p.s.t100}`],['Checkout',p=>p.s.coA?`${p.s.coH}/${p.s.coA} (${pc(p.s.coH,p.s.coA)})`:'–'],['Finish',p=>p.s.hiCo||'–'],['Meilleur leg',p=>p.s.bestLeg?p.s.bestLeg+' fl.':'–']);
  else if(g==='cricket')r.push(['Points',p=>p.points],['Marques par volée',p=>p.s.darts?(p.s.marks/p.s.darts*3).toFixed(2):'–']);
  else if(g==='clock')r.push(['Meilleur tour',p=>p.s.fins.length?Math.min(...p.s.fins)+' fl.':'–'],['Réussite',p=>pc(p.s.hits,p.s.darts)]);
  if(g!=='train')r.push(['Flèches',p=>p.s.darts]);
  const q=w.s,tl=g==='x01'?[[av(q),'Moyenne'],[q.hi,'Record'],[q.hiCo||'–','Finish']]:g==='cricket'?[[w.points,'Points'],[q.darts?(q.marks/q.darts*3).toFixed(1):'–','Marques'],[q.darts,'Flèches']]:g==='train'?[[pc(q.hits,q.darts),'Réussite'],[addSession(null,st.c,M.log).run,'D’affilée'],[lastOf(w),'Avant']]:[[q.fins.length?Math.min(...q.fins):'–','Tour'],[pc(q.hits,q.darts),'Réussite'],[q.darts,'Flèches']];
  $('#wtiles').innerHTML=tl.map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('');
  $('#eundo').hidden=false;$('#eundo').innerHTML=g==='train'?ic('play')+'<span>Continuer</span>':ic('undo')+'<span>Corriger</span>';$('#estats').classList.toggle('cloud',g==='train');if(g==='train')$('#estats').innerHTML=zoomSVG(st.c.zone,addSession(null,st.c,M.log).d);
  else $('#estats').innerHTML=`<table><thead><tr><th></th>${ps.map(p=>`<th>${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${r.map(([l,f])=>`<tr><td>${l}</td>${ps.map(p=>`<td>${f(p)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  $('#ehome').textContent=g==='train'?'Zones':'Accueil';$('#again').innerHTML=ps.length<2?'Rejouer':'Revanche';$('#again').disabled=!!M.net&&(netSt!=='on'||alone());
}
/* Entraînement : réussite sur cette zone avant cette séance */
const lastOf=w=>{const z=stats.players[key(w.name)]?.zones?.[st.c.zone.join(',')];return z?pc(z.k-w.s.hits,z.n-w.s.darts):'–'};
/* La flèche gagnante, à revoir et à partager */
function endClip(){$('#eclip').hidden=!(st?.over&&clip.blob)}
let cu='';const closeClip=()=>{$('#replay').classList.remove('on');$('#rpV').removeAttribute('src');$('#rpV').load();if(cu)URL.revokeObjectURL(cu);cu=''};
$('#eclip').onclick=()=>{if(!clip.blob)return;const v=$('#rpV');cu=URL.createObjectURL(clip.blob);v.src=cu;$('#replay').classList.add('on');v.play().catch(()=>{})};
$('#rpX').onclick=closeClip;$('#replay').onclick=e=>{if(e.target.id==='replay')closeClip()};
$('#rpS').onclick=async()=>{const b=clip.blob;if(!b)return;const x=b.type==='video/mp4'?'mp4':'webm',n='jeannedart-finish.'+x;
  if(window.DVAndroid?.video){const r=new FileReader();r.onload=()=>window.DVAndroid.video(r.result.split(',')[1],b.type);return r.readAsDataURL(b)}
  const f=new File([b],n,{type:b.type});try{if(navigator.canShare?.({files:[f]}))return await navigator.share({files:[f]})}catch(e){if(e.name==='AbortError')return}
  const a=document.createElement('a');a.href=cu;a.download=n;a.click()};
$('#again').onclick=()=>{if(!M.net){return begin({id:newCode(),cfg:{...M.cfg,players:mix(M.cfg.players),first:0},log:[],rev:0})}want=true;agree.add(M.net.seat);net.send({t:'again?'});waitAgain();tryAgain()};
$('#ehome').onclick=()=>leave(st?.c.game==='train'?'train':'home');$('#estat').onclick=()=>{if(g0()==='train'){sSel=key(st.players[0].name);segF='train';TR.pick(st.c.zone.join(','))}leave();renderStats();show('stats')};

/* ---------- Statistiques (joueurs humains de cet appareil) ---------- */
const blank=name=>({name,x01:{games:0,wins:0,legsP:0,legsW:0,darts:0,pts:0,f9d:0,f9p:0,t180:0,t140:0,t100:0,hi:0,coA:0,coH:0,hiCo:0,bestLeg:0},cricket:{games:0,wins:0,darts:0,marks:0},clock:{games:0,wins:0,darts:0,hits:0,fin:0,finD:0,best:0},segs:{x01:{h:{},miss:0},cricket:{h:{},miss:0},clock:{h:{},miss:0}}});
const low=(a,b)=>a&&b?Math.min(a,b):a||b;
/* Où sont tombées les flèches, et les essais au double : on rejoue le journal */
function aims(s){
  const z=newState(M.cfg),O=s.players.map(()=>({d:[],f:[],t:{}}));
  for(const v of M.log){if(z.over)break;const o=O[z.cur],q=structuredClone(z);
    for(const h of v){if(q.turn.done)break;const a=aimed(q);
      if(s.c.game!=='train'&&Number.isFinite(h.x)&&Number.isFinite(h.y)){const c=[Math.round(h.x),Math.round(h.y)];o.d.push([...c,s.c.game]);if(a)o.f.push([...c,h.n===a&&h.m===2?1:0])}if(a){const t=o.t[a]??=[0,0];t[0]++;if(h.n===a&&h.m===2)t[1]++}
      applyDart(q,h)}
    playVolley(z,v);nextTurn(z)}
  return O;
}
const plus=(p,q)=>{const r={...p};for(const[n,v]of Object.entries(q||{})){const e=r[n]||[0,0];r[n]=[e[0]+v[0],e[1]+v[1]]}return r};
/* a.aim = flèches des parties passées, plus « live » : la partie en cours, recalculée à chaque volée */
const flat=a=>{const w=a?.aim,l=w?.live;return{d:[...w?.d||[],...l?.d||[]],f:[...w?.f||[],...l?.f||[]],t:plus(w?.t,l?.t)}};
function track(){
  if(!M||!st)return;const O=M.log.length?aims(st):null;let ch=false;
  st.players.forEach((p,i)=>{if(isAI(p)||(M.net&&i!==me()))return;const k=key(p.name);if(!O&&stats.players[k]?.aim?.live?.id!==M.id)return;
    const a=stats.players[k]??=blank(p.name);
    if(a.aim?.live&&a.aim.live.id!==M.id){const u=flat(a),n={};a.aim={d:u.d.reverse().filter(q=>(n[q[2]]=(n[q[2]]||0)+1)<=KEEP).reverse(),f:u.f.slice(-KEEP),t:u.t}}
    a.aim={d:[],f:[],t:{},...a.aim,live:{id:M.id,...(O?O[i]:{d:[],f:[],t:{}})}};ch=true});
  if(ch)save(K.stats,stats);
}
/* Flèches saisies sans position (valeurs, anciennes parties) : placées au hasard dans leur vrai segment */
function guessed(seg,D,max){
  const c={};for(const[x,y]of D){const h=hitAt(x,y);c[h.n+'.'+h.m]=(c[h.n+'.'+h.m]||0)+1}let z=9;const R=()=>(z=z*16807%2147483647)/2147483647,L=[];
  for(const[n,v]of Object.entries(seg))v.forEach((k,j)=>{for(let i=c[n+'.'+(j+1)]||0;i<k;i++)L.push([+n,j+1,R()])});
  return L.sort((a,b)=>a[2]-b[2]).slice(0,Math.max(0,max)).map(([n,m])=>{const u=R(),mix=(a,b)=>Math.sqrt(a*a+u*(b*b-a*a)),r=n===25?m===2?mix(0,6):mix(7,15):m===3?mix(100,106):m===2?mix(163,169):R()<.38?mix(17,98):mix(108,161),t=n===25?R()*6.283:(ORDER.indexOf(n)*18+(R()-.5)*16.6)*Math.PI/180;return[r*Math.sin(t),-r*Math.cos(t)]});
}
function record(s){
  const g=s.c.game;
  if(g==='train'){const p=s.players[0],a=stats.players[key(p.name)]??=blank(p.name),k=s.c.zone.join(',');(a.zones??={})[k]=addSession(a.zones[k],s.c,M.log)}
  else s.players.forEach((p,i)=>{if(isAI(p)||(M.net&&i!==me()))return;
    const a=stats.players[key(p.name)]??=blank(p.name),q=a[g],z=p.s,sg=a.segs[g];q.games++;if(s.winner===i)q.wins++;
    for(const[n,v]of Object.entries(p.hits)){const t=sg.h[n]??=[0,0,0];v.forEach((k,j)=>t[j]+=k)}
    if(g==='x01'){q.legsP+=s.legsPlayed;q.legsW+=p.legs;for(const k of['pts','f9d','f9p','t180','t140','t100','coA','coH'])q[k]+=z[k];q.hi=Math.max(q.hi,z.hi);q.hiCo=Math.max(q.hiCo,z.hiCo);if(s.c.start===501)q.bestLeg=low(q.bestLeg,z.bestLeg)}
    else if(g==='cricket')q.marks+=z.marks;else{q.hits+=z.hits;for(const f of z.fins){q.fin++;q.finD+=f;q.best=low(q.best,f)}}
  });
  stats.history.unshift({d:Date.now(),g:gname(s.c),p:s.players.map(p=>p.name),w:s.players[s.winner].name,sc:g==='train'?s.players[0].s.hits+' / '+s.players[0].s.darts:s.c.legs>1?s.players.map(p=>p.legs).join('–'):'',o:M.net?1:0,av:g==='x01'?s.players.map(p=>av(p.s)):null,k:g,m:g==='train'?null:s.players.map(p=>+level(g,p.s).toFixed(2)),n:s.players.map(p=>p.s.darts)});
  stats.history.length=Math.min(stats.history.length,600);save(K.stats,stats);
}
/* Le niveau d'une partie, en un chiffre : moyenne, marques par volée, ou réussite */
const level=(g,s)=>!s.darts?0:g==='x01'?s.pts/s.darts*3:g==='cricket'?s.marks/s.darts*3:s.hits/s.darts*100;
/* Progression : un point par jour joué ; au-delà de 14 jours, un point par semaine */
function progress(g){
  const L=[];for(const q of stats.history){const i=q.p.findIndex(n=>key(n)===sSel);if(i<0)continue;const k=q.k||(q.av?'x01':''),m=q.m?.[i]??(q.av?+q.av[i]:NaN);if(k===g&&Number.isFinite(m))L.push({d:q.d,m,n:q.n?.[i]||30})}
  const by=f=>{const o=new Map();for(const q of L){const k=f(new Date(q.d)),e=o.get(k)||{d:q.d,s:0,n:0};e.d=Math.min(e.d,q.d);e.s+=q.m*q.n;e.n+=q.n;o.set(k,e)}return[...o.values()].filter(e=>e.n).map(e=>({d:e.d,v:e.s/e.n})).sort((a,b)=>a.d-b.d)};
  let P=by(d=>d.toDateString()),wk=false;if(P.length>14){wk=true;P=by(d=>{const m=new Date(d);m.setHours(0,0,0,0);m.setDate(m.getDate()-(m.getDay()+6)%7);return+m}).slice(-26)}return P.length<2?null:{P,wk};
}
const u1=(g,v)=>g==='x01'?v.toFixed(1):g==='cricket'?v.toFixed(2):Math.round(v)+' %',day=t=>new Date(t).toLocaleDateString('fr-FR',{day:'numeric',month:'short'});
function progHTML(g){
  const R=progress(g);if(!R)return'';const{P,wk}=R,W=320,H=120,lo=Math.min(...P.map(p=>p.v)),hi=Math.max(...P.map(p=>p.v)),sp=Math.max(hi-lo,hi*.12,.01),mid=(hi+lo)/2,x=i=>8+i*(W-16)/(P.length-1),y=v=>H/2-(v-mid)/sp*(H-32),d=P.at(-1).v-P[0].v,s=(d>0?'+':d<0?'−':'')+u1(g,Math.abs(d)).replace(' %',' pts');
  return`<div class="card prog" data-g="${g}"><h2>Progression<small>${{x01:'Moyenne',cricket:'Marques',clock:'Réussite'}[g]}</small></h2><div class="ph"><b>${u1(g,P.at(-1).v)}</b><span>${s}</span></div><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${P.map(p=>day(p.d)+' : '+u1(g,p.v)).join(', ')}"><path d="M0 ${H-.5}H${W}"/><polyline points="${P.map((p,i)=>x(i).toFixed(1)+','+y(p.v).toFixed(1)).join(' ')}"/><line class="cur" y1="0" y2="${H}" hidden/><circle cx="${x(P.length-1)}" cy="${y(P.at(-1).v).toFixed(1)}" r="5"/></svg><div class="pf"><span>${day(P[0].d)}</span><span>${day(P.at(-1).d)}</span></div></div>`;
}
/* Doigt sur la courbe : la valeur de ce jour */
$('#sbody').addEventListener('pointerdown',e=>scrub(e));$('#sbody').addEventListener('pointermove',e=>scrub(e));
$('#sbody').addEventListener('pointerleave',()=>{if($('.prog.on'))renderStats()});
function scrub(e){const v=e.target.closest('.prog[data-g] svg');if(!v)return;const c=v.closest('.prog'),g=c.dataset.g,R=progress(g);if(!R)return;const r=v.getBoundingClientRect(),pt=v.querySelector('polyline').points,i=Math.max(0,Math.min(R.P.length-1,Math.round(((e.clientX-r.left)/r.width*320-8)/304*(R.P.length-1)))),p=R.P[i],o=v.querySelector('circle'),l=v.querySelector('line');
  c.classList.add('on');o.setAttribute('cx',pt[i].x);o.setAttribute('cy',pt[i].y);l.removeAttribute('hidden');l.setAttribute('x1',pt[i].x);l.setAttribute('x2',pt[i].x);c.querySelector('.ph b').textContent=u1(g,p.v);c.querySelector('.ph span').textContent=(R.wk?'Semaine du ':'')+day(p.d)}
/* Séance d'entraînement sur une zone */
function train({name,zone}){const go=()=>begin({id:newCode(),cfg:{game:'train',zone,players:[{name,type:'human'}],...DEFAULT_RULES,legs:1,first:0},log:[],rev:0});closeNet();setup.cam?openCam(go,false,'train'):(cam.stop(),go())}
function renderStats(){
  const L=Object.entries(stats.players).sort((a,b)=>a[1].name.localeCompare(b[1].name,'fr'));
  if(!L.length){$('#schips').innerHTML='';$('#sbody').innerHTML=`<div class="empty"><p>Tes statistiques apparaîtront après ta première partie.</p></div>`;return}
  if(!stats.players[sSel])sSel=L[0][0];const a=stats.players[sSel],x=a.x01,c=a.cricket,h=a.clock;
  $('#schips').innerHTML=L.map(([k,p])=>`<button data-k="${esc(k)}" class="${k===sSel?'on':''}">${esc(p.name)}</button>`).join('');
  const card=(t,q,ts)=>`<div class="card"><h2>${t}<small>${q.games?q.wins+' / '+q.games:'–'}</small></h2>${q.games?`<div class="tiles">${ts.map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>`:''}</div>`;
  const tabs=`<div class="seg" id="segf">${[['all','Tous'],['x01','X01'],['cricket','Cricket'],['clock','Clock'],...(MODES.train?[['train','Entraînement']]:[])].map(([k,l])=>`<button data-f="${k}" class="${segF===k?'on':''}" aria-pressed="${segF===k}">${l}</button>`).join('')}</div>`,
    hist=f=>`<div class="card"><h2>Parties</h2><ul class="hist">${stats.history.filter(q=>q.p.some(n=>key(n)===sSel)&&f(q)).slice(0,25).map(q=>{const i=q.p.findIndex(n=>key(n)===sSel);return`<li class="${key(q.w)===sSel?'won':''}"><span><b>${esc(q.g==='Horloge'?'Clock':q.g)}</b> ${q.p.map(esc).join(' / ')}</span><em>${q.av?'moy. '+esc(q.av[i]):esc(q.sc||'')}<br>${new Date(q.d).toLocaleDateString('fr-FR',{day:'2-digit',month:'2-digit'})}</em></li>`}).join('')}</ul><button class="txt red" id="sreset">Effacer ces statistiques</button></div>`,tr=q=>q.k==='train'||q.k==='double';
  if(segF==='train'){$('#sbody').innerHTML=tabs+TR.panel(a)+hist(tr).replace('Parties','Séances');return}
  const seg={};let miss=0;for(const g of segF==='all'?['x01','cricket','clock']:[segF]){miss+=a.segs[g].miss;for(const[n,v]of Object.entries(a.segs[g].h)){const t=seg[n]??=[0,0,0];v.forEach((k,j)=>t[j]+=k)}}
  const rows=Object.entries(seg).map(([n,v])=>[+n,v,v[0]+v[1]+v[2]]).sort((p,q)=>q[2]-p[2]),tot=rows.reduce((s,r)=>s+r[2],miss);
  const T=k=>segF==='all'||segF===k,U=flat(a),got=U.d.filter(q=>T(q[2])),all=[...got,...guessed(seg,got,KEEP-got.length)],fin=cloud==='fin'&&T('x01'),D=fin?U.f:all,bd=bestDoubles(U.t),wd=weakDouble(U.t),part=m=>pc(D.filter(([p,q])=>{const h=hitAt(p,q);return h.m===m&&h.n!==25}).length,D.length);
  /* Finish : chaque double déjà tenté s'éclaire selon sa réussite, les flèches réussies sont jaunes */
  const dark=(n,m)=>m>1?(n===25?'#4a4538':'#3a362c'):ORDER.indexOf(n)%2||n===25?'#2b2821':'#211e18',hot=(n,m)=>{const q=m===2&&U.t[n];if(!q?.[1])return dark(n,m);const t=.35+.65*q[1]/q[0]/Math.max(...bd.map(b=>b.k/b.t));return`rgb(${[58,54,44].map((v,k)=>Math.round(v+([255,214,10][k]-v)*t))})`};
  const three=fin?[0,1,2].map(i=>bd[i]?[lab(bd[i].n,2),bd[i].k+' / '+bd[i].t]:['–','Double']):[[part(3),'Triples'],[part(2),'Doubles'],[pc(D.filter(([p,q])=>hitAt(p,q).n===25).length,D.length),'Bull']];
  const vise=`<div class="card"><h2 id="cloud">${T('x01')?`<span class="seg">${[['all','Tes flèches'],['fin','Finish']].map(([k,l])=>`<button data-c="${k}" class="${fin===(k==='fin')?'on':''}" aria-pressed="${fin===(k==='fin')}">${l}</button>`).join('')}</span>`:'<span>Tes flèches</span>'}<small>${D.length}</small></h2><svg viewBox="-200 -200 400 400" class="heat" role="img" aria-label="${fin?'Tes flèches au double ; réussies en jaune':'Où tes flèches se plantent'}">${boardSVG(fin?hot:dark)}<g class="dts">${D.map(([p,q,k])=>`<circle cx="${p}" cy="${q}" r="${fin?3.4:2.6}"${fin&&k?' class="in"':''}/>`).join('')}</g></svg><div class="tiles">${three.map(([v,l])=>`<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>${fin&&wd&&MODES.train?`<button class="row go3" data-train="${wd.n}"><span>Travailler ${lab(wd.n,2)}</span><em>${wd.k} / ${wd.t}</em>${ic('go')}</button>`:''}</div>`;
  $('#sbody').innerHTML=tabs+vise+progHTML(segF==='all'?'x01':segF)+(!T('x01')?'':card('X01',x,[[av(x),'Moyenne'],[x.f9d?(x.f9p/x.f9d*3).toFixed(1):'–','9 premières'],[pc(x.coH,x.coA),'Checkout'],[x.t180,'180'],[x.t140,'140+'],[x.t100,'100+'],[x.hi||'–','Record'],[x.hiCo||'–','Finish'],[x.bestLeg||'–','Meilleur leg'],[x.legsW+'/'+x.legsP,'Manches'],[pc(x.wins,x.games),'Victoires'],[x.darts,'Flèches']]))
    +(!T('cricket')?'':card('Cricket',c,[[c.darts?(c.marks/c.darts*3).toFixed(2):'–','Marques'],[pc(c.wins,c.games),'Victoires'],[c.darts,'Flèches']]))+(!T('clock')?'':card('Clock',h,[[h.best?h.best+' fl.':'–','Meilleur tour'],[h.fin?(h.finD/h.fin).toFixed(0)+' fl.':'–','Tour moyen'],[pc(h.hits,h.darts),'Réussite']]))
    +(!tot?'':`<div class="card"><h2>Précision<small>${tot}</small></h2>${tot?`<div class=\"scroll\"><table><thead><tr><th></th><th>Total</th><th>%</th><th>S</th><th>D</th><th>T</th></tr></thead><tbody>${rows.map(([n,v,t])=>`<tr><td>${n===25?'Bull':n}</td><td>${t}</td><td>${pc(t,tot)}</td><td>${v[0]}</td><td>${v[1]}</td><td>${n===25?'–':v[2]}</td></tr>`).join('')}<tr><td>Raté</td><td>${miss}</td><td>${pc(miss,tot)}</td><td></td><td></td><td></td></tr></tbody></table></div>`:''}</div>`)
    +hist(q=>tr(q)?segF==='all':T(q.g==='Cricket'?'cricket':q.g==='Clock'||q.g==='Horloge'?'clock':'x01'));
}
$('#sbody').onclick=e=>{const w=e.target.closest('[data-train]');if(w)return TR.open(sSel,[w.dataset.train+'.2']);const c=e.target.closest('[data-c]');if(c){cloud=c.dataset.c;return renderStats()}
  const f=e.target.closest('[data-f]');if(f){segF=f.dataset.f;return renderStats()}
  if(e.target.closest('#sreset'))ask('Effacer les stats de '+stats.players[sSel].name+' pour toujours ?',()=>{delete stats.players[sSel];stats.history=stats.history.filter(q=>!q.p.some(n=>key(n)===sSel));save(K.stats,stats);renderStats()},'Effacer')};
$('#sbody').onchange=e=>{if(e.target.id==='trZ'){TR.pick(e.target.value);renderStats()}};
$('#schips').onclick=e=>{const b=e.target.closest('button');if(b){sSel=b.dataset.k;renderStats()}};

/* Lien d'invitation : adresse#CODE */
const TR=training({esc,ic,setup,keep,key,cloudSVG,zoom:zoomSVG,show,stats:()=>stats,start:train});
const C=club({recolor,wheel:()=>openSheet('col'),esc,ic,show,herr,ask,setup,keep,load,save,key,renderHome,renderStats,goOnline,sum:c=>{const k=cleanCfg(c);return[gname(k),rsumOf(k.game,k)].join(' · ')},cfg:g=>{const o={game:g};for(const k of RSET[g])o[k]=setup.rules[k];return o},
  games:g=>GAMES.map(k=>`<button data-g="${k}" class="${g===k?'on':''}">${k==='x01'?'X01':k==='cricket'?'Cricket':'Clock'}</button>`).join(''),newGame:()=>goOnline(newCode(),true),setCup:c=>{cupM=c},leaveLobby:()=>{if(screen==='lobby')closeNet()},rename:()=>openSheet(-1),
  base:()=>SITE||(/^https?:$/.test(location.protocol)&&!/appassets|localhost|127\.0/.test(location.host)?location.origin+location.pathname:'')});
function fromHash(){
  const j=location.hash.slice(1).toUpperCase();if(!/^([A-Z2-9]{6}|[A-Z2-9]{8})$/.test(j))return;history.replaceState(null,'',location.pathname+location.search);
  if(j.length===8){if(C.on&&MODES.cups)setTimeout(()=>C.joinCup(j));return}
  const go=()=>{if(M||screen!=='home'){leave();calRun++}setup.mode='online';$('#code').value=j;fromLink=true;renderHome();show('home')};
  M&&!st?.over?ask('Quitter la partie pour rejoindre le match ?',go,'Rejoindre'):go();
}
renderHome();show('home');fromHash();addEventListener('hashchange',fromHash);
if('serviceWorker'in navigator&&location.protocol==='https:'&&!window.DVAndroid)navigator.serviceWorker.register('sw.js').catch(()=>{});
C.poll();
