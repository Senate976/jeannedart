/* Amis, invitations, tournois privés, réglages. La base ne répond qu'aux fonctions dv_* (server/club.sql). */
import{CLUB,SITE,MODES}from'./config.js';import{VERSION}from'./version.js';import{LEGAL,updated}from'./legal.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const ERR={pris:'Pseudo déjà pris',introuvable:'Introuvable',toi:'C’est toi',plein:'Complet',nom:'Nom vide ou trop long',interdit:'Impossible',photo:'Photo refusée'};
export const NAV=['home','train','friends','cups','cup','stats','settings','doc'];
export function club(app){
  const{esc,ic,show,herr,ask,setup,keep,load,save,key}=app,on=!!CLUB.url,K='dv2.club',QK='dv2.results';
  let A=load(K,{}),S=A.tok?load('dv2.club.s',null):null,cupId=null,tab='rank',scr='home',ringing=null,seen=new Set(),busy=false,last=0;
  const pics=new Map(),mine=()=>S?.me?.n||setup.me||'',same=(a,b)=>key(a||'')===key(b||'');
  const rpc=async(f,a={})=>{let r;try{r=await fetch(CLUB.url+'/rest/v1/rpc/'+f,{method:'POST',headers:{'content-type':'application/json',apikey:CLUB.key,...(CLUB.key.split('.').length===3?{authorization:'Bearer '+CLUB.key}:{})},body:JSON.stringify(a),signal:AbortSignal.timeout(12000)})}catch{throw Error('reseau')}
    const v=await r.json().catch(()=>null);if(!r.ok)throw Error(v?.message||'reseau');return v};
  const api=(f,a={})=>rpc(f,{p_tok:A.tok,...a});
  /* action de l'utilisateur : fait, relit, affiche */
  const act=async(f,a)=>{try{const v=await api(f,a);await poll(true);return v||true}catch(e){herr(ERR[e.message]||'Pas de connexion');return null}};
  /* tournois désactivés : rien n'arrive jusqu'aux écrans ni aux notifications */
  const cut=s=>{if(s&&!MODES.cups){s.cups=[];s.calls=(s.calls||[]).filter(c=>!c.cup)}return s};cut(S);
  const setS=s=>{cut(s);S=s;save('dv2.club.s',s)};

  /* ---- Lecture régulière ---- */
  async function poll(now){
    if(!on||!A.tok||busy&&!now)return;busy=true;
    try{
      const q=load(QK,[]);for(const r of q){try{await api('dv_result',r)}catch(e){if(e.message==='reseau')throw e}save(QK,load(QK,[]).filter(z=>z.p_match!==r.p_match||z.p_mine!==r.p_mine||z.p_theirs!==r.p_theirs))}
      const s=await api('dv_all'),was=JSON.stringify(S);setS(s);last=Date.now();
      if(s.me.n!==setup.me&&!$('#sheet').classList.contains('on')){setup.me=s.me.n;keep();app.renderHome()}
      if(JSON.stringify(s)!==was)render();news();
    }catch(e){if(e.message==='inconnu'){A={};save(K,null);setS(null);bridge();render()}else if(now)throw e}finally{busy=false}
  }
  /* rythme : vif quand on peut répondre, au repos pendant une partie */
  setInterval(()=>{const q=NAV.includes(scr)||scr==='lobby'?4000:20000;if(document.hidden?Date.now()-last>15000:Date.now()-last>q)poll()},1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
  function news(){
    const P=S.me.prefs,N=[];
    if(P.match)for(const c of S.calls)N.push(['c'+c.n+c.at,c.n+(c.cn?' · '+c.cn:''),c]);
    if(P.friend)for(const f of S.friends)if(f.s==='in')N.push(['f'+f.n,f.n]);
    if(P.cup)for(const c of S.cups)if(c.s==='in')N.push(['t'+c.id,c.n]);
    for(const[id,t,c]of N){if(seen.has(id))continue;seen.add(id);if(document.hidden)note(t,id);else try{window.DVAndroid?.seen?.(id)}catch{}
      if(!document.hidden&&c?.code&&(NAV.includes(scr)||scr==='lobby'&&!ringing))ring(c)}
    const r=$('#ring');if(r.classList.contains('on')&&!S.calls.some(c=>c.code&&c.n===r.dataset.n))r.classList.remove('on');
  }
  function note(t,id){try{if(window.DVAndroid)window.DVAndroid.note?.(t,id);else if(window.Notification?.permission==='granted')navigator.serviceWorker?.getRegistration().then(g=>g?.showNotification(t,{icon:'icon-192.png',tag:id}))}catch{}}
  const bridge=()=>{try{window.DVAndroid?.club?.(A.tok?JSON.stringify({url:CLUB.url,key:CLUB.key,tok:A.tok}):'')}catch{}};
  const allow=()=>{try{if(window.DVAndroid)window.DVAndroid.allowNotes?.();else if(window.Notification?.permission==='default')Notification.requestPermission()}catch{}};

  /* ---- Photos ---- */
  const pic=p=>{                                                       /* image en cache, sinon initiale puis chargement */
    if(!p.pv)return null;const k=key(p.n),c=pics.get(k);if(c?.v===p.pv)return c.u;
    pics.set(k,{v:p.pv,u:null});api('dv_pic',{p_name:p.n}).then(b=>{if(!/^\/9j\/[A-Za-z0-9+/]+=*$/.test(b||''))return;pics.set(k,{v:p.pv,u:'data:image/jpeg;base64,'+b});$$('.av').forEach(e=>{if(e.dataset.n===k)e.innerHTML=face(p)})}).catch(()=>pics.delete(k));return null};
  const face=p=>{const u=pic(p);return u?`<img src="${u}" alt="">`:`<i>${esc((p.n||'?').trim()[0].toUpperCase())}</i>`};
  const av=(p,c='')=>`<span class="av ${c}" data-n="${esc(key(p.n))}">${face(p)}</span>`;
  const person=n=>S?.friends.find(f=>same(f.n,n))||S?.cups.flatMap(c=>c.players).find(p=>same(p.n,n)&&p.pv)||(same(n,mine())?{n:mine(),pv:S?.me.pv}:{n});
  /* Photo en plein écran, et ce qu'on peut faire avec cette personne */
  function open(n){
    const p=person(n),f=S?.friends.find(q=>same(q.n,n)),me=same(n,mine()),e=$('#face');e.dataset.n=p.n;
    e.innerHTML=`<button class="rb fl" data-x aria-label="Fermer">${ic('x')}</button>${av(p,'full')}<b>${esc(p.n)}</b><div class="fa">${me?'':f?.s==='ok'?`<button class="rb solid" data-play aria-label="Jouer">${ic('play')}</button><button class="rb" data-del aria-label="Retirer cet ami">${ic('trash')}</button>`:f?'':`<button class="rb solid" data-add aria-label="Ajouter en ami">${ic('plus')}</button>`}</div>`;e.classList.add('on');
  }
  $('#face').onclick=async e=>{const b=e.target.closest('button'),n=$('#face').dataset.n;$('#face').classList.remove('on');if(!b)return;
    if('play'in b.dataset)play(n);else if('add'in b.dataset)act('dv_friend',{p_name:n});else if('del'in b.dataset)ask('Retirer '+n+' ?',()=>act('dv_unfriend',{p_name:n}),'Retirer')};

  /* ---- Invitation à jouer ---- */
  function ring(c){$('#ring').dataset.n=c.n;$('#rAv').innerHTML=av(c,'big2');$('#rT').textContent=c.n;$('#rC').textContent=c.cn||'';$('#ring').classList.add('on');try{navigator.vibrate?.([120,80,120])}catch{}}
  $('#rNo').onclick=()=>{$('#ring').classList.remove('on');act('dv_uncall',{p_name:$('#ring').dataset.n,p_mine:false})};
  $('#rOk').onclick=()=>{$('#ring').classList.remove('on');answer($('#ring').dataset.n)};
  function answer(n){const c=S.calls.find(q=>q.n===n);if(!c)return herr(ERR.introuvable);
    if(!c.code){api('dv_uncall',{p_name:n,p_mine:false}).catch(()=>{});return play(n,c.cup)}
    app.leaveLobby();app.setCup(c.cup?{id:c.cup,opp:n}:null);app.goOnline(c.code,false);api('dv_uncall',{p_name:n,p_mine:false}).catch(()=>{})}
  function play(n,cup){
    /* il m'appelle déjà : on le rejoint au lieu de se croiser */
    const c=S.calls.find(q=>same(q.n,n)&&q.code&&(q.cup||null)===(cup||null));if(c)return answer(c.n);
    ringing={n,cup:cup||null};app.setCup(cup?{id:cup,opp:n,cfg:S.cups.find(q=>q.id===cup)?.cfg}:null);app.newGame()}

  /* ---- Écrans ---- */
  /* ne redessine que si ça change, sans perdre ce qui est en train d'être écrit */
  const h=(id,html)=>{const e=$(id);if(e._h===html)return;const i=e.querySelector('input[type=text]'),v=i?.value,f=i&&document.activeElement===i;e._h=html;e.innerHTML=html;const j=e.querySelector('input[type=text]');if(i&&j&&i.id===j.id&&v){j.value=v}if(f)j?.focus()};
  const gate=()=>`<form class="gate" data-gate><input type="text" id="cname" maxlength="14" autocomplete="off" placeholder="Pseudo" aria-label="Pseudo" value="${esc(setup.me||'')}"><button class="big">OK</button></form>`;
  const add=(ph,go)=>`<form class="list addf" data-add="${go}"><input type="text" maxlength="14" autocomplete="off" autocapitalize="off" placeholder="${ph}" aria-label="${ph}"><button class="rb" aria-label="Ajouter">${ic('plus')}</button></form>`;
  const yn=(a,k)=>`<button class="rb" data-no="${a}" data-k="${esc(k)}" aria-label="Refuser">${ic('x')}</button><button class="rb solid" data-yes="${a}" data-k="${esc(k)}" aria-label="Accepter">${ic(a==='call'?'play':'ok')}</button>`;
  function rows(c){
    const P=c.players.filter(p=>p.ok).map(p=>({...p,j:0,v:0,d:0,pts:0,df:0})),by=n=>P.find(p=>same(p.n,n)),R=new Map(),id=(a,b)=>[key(a),key(b)].sort().join('\n');
    for(const r of c.results){const a=by(r.a),b=by(r.b);if(!a||!b||!r.r)continue;R.set(id(r.a,r.b),r);if(r.r.x)continue;const w=r.r.a>r.r.b;a.j++;b.j++;(w?a:b).v++;(w?b:a).d++;(w?a:b).pts+=2;a.df+=r.r.a-r.r.b;b.df+=r.r.b-r.r.a}
    const M=[];P.forEach((a,i)=>P.slice(i+1).forEach(b=>M.push({a,b,r:R.get(id(a.n,b.n))})));
    const rank=[...P].sort((a,b)=>b.pts-a.pts||b.df-a.df||a.j-b.j||a.n.localeCompare(b.n,'fr')),done=M.filter(m=>m.r&&!m.r.r.x);
    return{rank,todo:M.filter(m=>!m.r||m.r.r.x),done,n:M.length,over:M.length>0&&done.length===M.length};
  }
  function render(){
    $('#nav').querySelectorAll('[data-go]').forEach(b=>{{const g=b.dataset.go;b.hidden=g==='train'?!MODES.train:g==='cups'?!on||!MODES.cups:g==='friends'&&!on}b.classList.toggle('on',b.dataset.go===(scr==='cup'?'cups':scr==='doc'?'settings':scr))});
    const nf=S?S.friends.filter(f=>f.s==='in').length+S.calls.length:0,nc=S?S.cups.filter(c=>c.s==='in').length:0;for(const[k,n]of[['friends',nf],['cups',nc]]){const e=$(`#nav [data-go=${k}] u`);e.hidden=!n;e.textContent=n}
    if(scr==='friends')friends();else if(scr==='cups')cups();else if(scr==='cup')cup();else if(scr==='settings')settings();
    if($('#cinv').classList.contains('on'))invite();
  }
  function friends(){
    if(!S)return h('#fB',A.tok?'':gate());
    const F=S.friends;
    h('#fB',add('Pseudo d’un ami','friend')+(S.calls.length?`<div class="list">${S.calls.map(c=>`<div class="row">${av(c)}<span class="gr">${esc(c.n)}${c.cn?`<small>${esc(c.cn)}</small>`:''}</span>${yn('call',c.n)}</div>`).join('')}</div>`:'')
      +(F.length?`<div class="list">${F.map(f=>`<div class="row"><button class="who2" data-face="${esc(f.n)}">${av(f,f.on?'live':'')}<span>${esc(f.n)}</span></button>${f.s==='in'?yn('friend',f.n):f.s==='ok'?`<button class="rb" data-play="${esc(f.n)}" aria-label="Jouer avec ${esc(f.n)}">${ic('play')}</button>`:`<span class="wt" role="img" aria-label="En attente">${ic('clock')}</span><button class="rb" data-no="friend" data-k="${esc(f.n)}" aria-label="Annuler">${ic('x')}</button>`}</div>`).join('')}</div>`:`<div class="void">${ic('users')}</div>`));
  }
  function cups(){
    $('#cNew').hidden=!S;if(!S)return h('#cB',A.tok?'':gate());
    h('#cB',S.cups.length?`<div class="list">${S.cups.map(c=>{if(c.s==='in')return`<div class="row">${ic('cup')}<span class="gr">${esc(c.n)}<small>${esc(c.by)}</small></span>${yn('cup',c.id)}</div>`;const r=rows(c);return`<button class="row" data-cup="${c.id}">${ic('cup')}<span class="gr">${esc(c.n)}<i class="bar"><i style="width:${r.n?100*r.done.length/r.n:0}%"></i></i></span><em>${r.over?esc(r.rank[0].n):r.done.length+' / '+r.n}</em>${ic('go')}</button>`}).join('')}</div>`:`<div class="void">${ic('cup')}</div>`);
  }
  function cup(){
    const c=S?.cups.find(q=>q.id===cupId&&q.s==='ok');if(!c){scr='cups';return show('cups')}
    const r=rows(c),me=m=>same(m.a.n,mine())||same(m.b.n,mine()),opp=m=>same(m.a.n,mine())?m.b.n:m.a.n;$('#cT').textContent=c.n;$('#cInv').hidden=!c.own;
    const pair=(m,x)=>`<div class="row pr">${av(m.a,'sm')}<span>${esc(m.a.n)}</span>${x}<span>${esc(m.b.n)}</span>${av(m.b,'sm')}</div>`,rk=r.rank.length>1;
    h('#cupB',`<p class="cap">${esc(app.sum(c.cfg))}</p><div class="seg" id="ctab"><button data-t="rank" class="${tab==='rank'?'on':''}">Classement</button><button data-t="todo" class="${tab==='todo'?'on':''}">Parties<small>${r.done.length} / ${r.n}</small></button></div>`
      +(tab==='rank'?`<div class="list"><table class="rk"><thead><tr><th></th><th></th><th><abbr title="Joués">J</abbr></th><th><abbr title="Victoires">V</abbr></th><th><abbr title="Défaites">D</abbr></th><th>Pts</th></tr></thead><tbody>${r.rank.map((p,i)=>`<tr class="${same(p.n,mine())?'me':''}"><td>${r.over&&!i?ic('cup'):i+1}</td><td><button class="who2" data-face="${esc(p.n)}">${av(p)}<span>${esc(p.n)}</span></button></td><td>${p.j}</td><td>${p.v}</td><td>${p.d}</td><td><b>${p.pts}</b></td></tr>`).join('')}</tbody></table></div>`
        +(c.players.some(p=>!p.ok)?`<div class="list dimd">${c.players.filter(p=>!p.ok).map(p=>`<div class="row">${av(p)}<span class="gr">${esc(p.n)}</span><span class="wt" role="img" aria-label="Invitation envoyée">${ic('clock')}</span>${c.own?`<button class="rb" data-kick="${esc(p.n)}" aria-label="Retirer">${ic('x')}</button>`:''}</div>`).join('')}</div>`:'')
      :`${r.todo.some(me)?`<div class="list">${r.todo.filter(me).map(m=>`<div class="row"><button class="who2" data-face="${esc(opp(m))}">${av(person(opp(m)))}<span>${esc(opp(m))}</span></button>${m.r?`<span class="ko" role="img" aria-label="Scores différents, à rejouer">!</span>`:''}<button class="rb solid" data-play="${esc(opp(m))}" aria-label="Jouer contre ${esc(opp(m))}">${ic('play')}</button></div>`).join('')}</div>`:''}
        ${r.todo.some(m=>!me(m))?`<div class="list dimd">${r.todo.filter(m=>!me(m)).map(m=>pair(m,`<em>${m.r?'!':'–'}</em>`)).join('')}</div>`:''}
        ${r.done.length?`<div class="list">${r.done.map(m=>{const s=same(m.r.a,m.a.n),x=s?m.r.r.a:m.r.r.b,y=s?m.r.r.b:m.r.r.a,t=`<b class="${x>y?'w':''}">${+x}</b><b class="${y>x?'w':''}">${+y}</b>`;return pair(m,c.own?`<button class="sc" data-redo="${esc(m.a.n)}" data-o="${esc(m.b.n)}" aria-label="${+x} à ${+y}, rejouer">${t}</button>`:`<span class="sc">${t}</span>`)}).join('')}</div>`:''}${rk?'':`<div class="void">${ic('users')}</div>`}`)
      +`<button class="txt red ctr" data-end>${c.own?'Supprimer':'Quitter'}</button>`);
  }
  /* Panneau d'invitation au tournoi */
  function invite(){
    const c=S?.cups.find(q=>q.id===cupId);if(!c)return $('#cinv').classList.remove('on');
    const inn=n=>c.players.find(p=>same(p.n,n)),L=S.friends.filter(f=>f.s==='ok');
    h('#iB',add('Pseudo','cup')+`<div class="ls2">${L.map(f=>{const p=inn(f.n);return`<button class="row" data-inv="${esc(f.n)}" ${p?'disabled':''}>${av(f)}<span class="gr">${esc(f.n)}</span>${ic(!p?'plus':p.ok?'ok':'clock')}</button>`}).join('')}</div><button class="big" data-share>${ic('share')}<span>${c.id}</span></button>`);
  }
  const COL=[['Jaune','#FFD60A'],['Orange','#FF8A1F'],['Vert','#1B7F4F'],['Rouge','#C9302A'],['Bleu','#2456E6'],['Noir','#191713']];
  function settings(){
    const p={n:mine()||'?',pv:S?.me.pv||0},P=S?.me.prefs,sw=(k,l,v)=>`<div class="row"><span class="gr">${l}</span><button class="sw" role="switch" data-sw="${k}" aria-checked="${!!v}" aria-label="${l}"><i></i></button></div>`;
    h('#sB',(on?S?`<div class="prof"><button data-face="${esc(p.n)}" aria-label="Voir ma photo">${av(p,'xl')}</button><div class="pa"><button class="rb solid" data-pic aria-label="Choisir une photo">${ic('photo')}</button>${p.pv?`<button class="rb" data-nopic aria-label="Retirer la photo">${ic('trash')}</button>`:''}</div></div><button class="list row1" data-rename><b>${esc(p.n)}</b></button>
      <p class="lab2">Notifications</p><div class="list">${sw('match','Invitations à jouer',P.match)}${sw('friend','Demandes d’ami',P.friend)}${MODES.cups?sw('cup','Tournois',P.cup):''}</div>`:gate():'')
      +`<p class="lab2">Jeu</p><div class="list"><div class="row"><span class="gr">Validation automatique<small>Quand tu retires les flèches</small></span><button class="sw" role="switch" data-sw="auto" aria-checked="${!!setup.auto}" aria-label="Validation automatique"><i></i></button></div></div>`
      +`<p class="lab2">Couleur</p><div class="list"><div class="sws">${COL.map(([n,c])=>`<button data-col="${c}" style="background:${c}" class="${c===setup.col?'on':''}" aria-pressed="${c===setup.col}" aria-label="${n}"></button>`).join('')}<button data-wheel class="wh${COL.some(q=>q[1]===setup.col)?'':' on'}" aria-label="Autre couleur"></button></div>${sw('night','Mode sombre',setup.night)}</div>`
      +`<p class="lab2">Son</p><div class="list">${sw('voice','Voix du marqueur',setup.voice)}</div><div class="list docs">${Object.entries(LEGAL).map(([k,v])=>`<button class="row" data-doc="${k}"><span class="gr">${v[0]}</span>${ic('go')}</button>`).join('')}</div>`+(S?`<button class="txt red ctr" data-bye>Supprimer mon compte</button>`:'')+`<p class="ver">JeanneDart ${VERSION}</p>`);
  }

  /* ---- Gestes ---- */
  document.addEventListener('submit',async e=>{const f=e.target;e.preventDefault();const i=f.querySelector('input'),v=i.value.trim();if(!v)return i.focus();
    if('gate'in f.dataset){try{const r=await rpc('dv_join',{p_name:v});A={tok:r.tok};save(K,A);setup.me=r.name;keep();bridge();allow();await poll(true);pend()}catch(x){herr(ERR[x.message]||'Pas de connexion')}return}
    const ok=f.dataset.add==='friend'?await act('dv_friend',{p_name:v}):await act('dv_cup_add',{p_cup:cupId,p_name:v});if(ok){const j=$(`form[data-add=${f.dataset.add}] input`);if(j)j.value=''}});
  const tap=(sel,fn)=>$(sel).addEventListener('click',e=>{const b=e.target.closest('button');if(b&&b.type!=='x')fn(b,b.dataset)});
  function yesno(d){const k=d.k,y=d.yes!=null,t=d.yes??d.no;if(t==null)return false;
    if(t==='call')y?answer(k):act('dv_uncall',{p_name:k,p_mine:false});else if(t==='friend')act(y?'dv_friend':'dv_unfriend',{p_name:k});else if(y)act('dv_cup_yes',{p_cup:k});else act('dv_cup_out',{p_cup:k,p_name:mine()});return true}
  tap('#fB',(b,d)=>{if(yesno(d))return;if(d.face)open(d.face);else if(d.play)play(d.play)});
  tap('#cB',(b,d)=>{if(yesno(d))return;if(d.cup){cupId=d.cup;tab='rank';show('cup')}});
  tap('#cupB',(b,d)=>{const c=S.cups.find(q=>q.id===cupId);
    if(d.t){tab=d.t;cup()}else if(d.face)open(d.face);else if(d.play)play(d.play,cupId);else if(d.kick)act('dv_cup_out',{p_cup:cupId,p_name:d.kick});
    else if(d.redo)ask(`Rejouer ${d.redo} – ${d.o} ?`,()=>act('dv_replay',{p_cup:cupId,p_a:d.redo,p_b:d.o}),'Rejouer');
    else if('end'in d)ask((c.own?'Supprimer ':'Quitter ')+c.n+' ?',async()=>{if(await act(c.own?'dv_cup_del':'dv_cup_out',c.own?{p_cup:c.id}:{p_cup:c.id,p_name:mine()}))show('cups')},c.own?'Supprimer':'Quitter')});
  $('#cupBack').onclick=()=>show('cups');$('#docBack').onclick=()=>show('settings');
  $('#cInv').onclick=()=>{$('#cinv').classList.add('on');invite()};$('#iX').onclick=()=>$('#cinv').classList.remove('on');
  tap('#iB',(b,d)=>{if(d.inv)act('dv_cup_add',{p_cup:cupId,p_name:d.inv});else if('share'in d)share()});
  async function share(){const c=S.cups.find(q=>q.id===cupId),t=c.n+'\n'+(app.base()?app.base()+'#'+c.id:'Code : '+c.id);if(window.DVAndroid)return window.DVAndroid.share(t);try{if(navigator.share)return await navigator.share({text:t});await navigator.clipboard.writeText(t);herr('Copié')}catch{}}
  /* Nouveau tournoi : un nom, un jeu */
  let ng='x01';const newCup=()=>{ng=setup.game;$('#nG').innerHTML=app.games(ng);$('#ncup').classList.add('on');$('#nN').focus()};
  $('#cNew').onclick=newCup;$('#nX').onclick=()=>$('#ncup').classList.remove('on');$('#nG').onclick=e=>{const b=e.target.closest('button');if(b){ng=b.dataset.g;$('#nG').innerHTML=app.games(ng)}};
  $('#nGo').onclick=async()=>{const v=$('#nN').value.trim(),j=$('#nJ').value.trim().toUpperCase();
    if(!v&&j){if(await act('dv_cup_join',{p_cup:j})){cupId=j;$('#nJ').value='';$('#ncup').classList.remove('on');show('cup')}return}
    if(!v)return $('#nN').focus();const id=await act('dv_cup_new',{p_name:v,p_cfg:app.cfg(ng)});if(id){cupId=id;tab='rank';$('#nN').value='';$('#ncup').classList.remove('on');show('cup');$('#cInv').onclick()}};
  for(const s of['ring','cinv','ncup','crop'])$('#'+s).addEventListener('click',e=>{if(e.target.id===s&&s!=='ring')e.target.classList.remove('on')});
  tap('#sB',async(b,d)=>{
    if(d.sw==='voice'||d.sw==='auto'){setup[d.sw]=!setup[d.sw];keep();settings()}
    else if(d.sw==='night'){setup.night=!setup.night;app.recolor();settings()}
    else if(d.col){app.recolor(d.col);settings()}else if('wheel'in d)app.wheel()
    else if(d.sw){const p={...S.me.prefs,[d.sw]:!S.me.prefs[d.sw]};if(p[d.sw])allow();S.me.prefs=p;settings();act('dv_prefs',{p_prefs:p})}
    else if(d.face)open(d.face);else if('pic'in d)$('#file').click();else if('nopic'in d)act('dv_photo',{p_pic:null});else if('rename'in d)app.rename();
    else if(d.doc){const[t,f]=LEGAL[d.doc];$('#dT').textContent=t;$('#dB').innerHTML=f().map(([a,x])=>`<h2>${esc(a)}</h2><p>${esc(x)}</p>`).join('')+(d.doc==='lic'?'':`<p class="cap">${esc(updated())}</p>`);show('doc')}
    else if('bye'in d)ask('Supprimer ton compte et tes tournois ?',async()=>{try{await api('dv_leave')}catch{return herr('Pas de connexion')}A={};save(K,null);save(QK,null);setS(null);pics.clear();bridge();render()},'Supprimer')});
  $('#nav').onclick=e=>{const b=e.target.closest('[data-go]');if(!b)return;const g=b.dataset.go;if(g==='stats')app.renderStats();if(g==='home')app.renderHome();show(g)};

  /* ---- Photo de profil : on glisse, on pince ou on règle le zoom ---- */
  let im=null,cr={x:0,y:0,z:1},pt=new Map();const CV=$('#crC'),N=CV.width;
  const draw=(c=CV,n=N)=>{const x=c.getContext('2d'),s=n/Math.min(im.width,im.height)*cr.z,w=im.width*s,H=im.height*s;cr.x=Math.max(-(w/n-1)/2,Math.min((w/n-1)/2,cr.x));cr.y=Math.max(-(H/n-1)/2,Math.min((H/n-1)/2,cr.y));x.fillStyle='#191713';x.fillRect(0,0,n,n);x.imageSmoothingQuality='high';x.drawImage(im,(n-w)/2+cr.x*n,(n-H)/2+cr.y*n,w,H)};
  const zoom=z=>{const k=Math.max(1,Math.min(5,z));cr.x*=k/cr.z;cr.y*=k/cr.z;cr.z=k;$('#crZ').value=k;draw()};
  $('#file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{im?.close?.();im=await createImageBitmap(f,{imageOrientation:'from-image'})}catch{im=null;return herr('Photo illisible')}cr={x:0,y:0,z:1};$('#crZ').value=1;draw();$('#crop').classList.add('on')};
  $('#crZ').oninput=e=>zoom(+e.target.value);
  CV.onpointerdown=e=>{CV.setPointerCapture(e.pointerId);pt.set(e.pointerId,[e.clientX,e.clientY])};CV.onpointerup=CV.onpointercancel=e=>pt.delete(e.pointerId);
  CV.onpointermove=e=>{const o=pt.get(e.pointerId);if(!o||!im)return;const w=CV.clientWidth;if(pt.size===1){cr.x+=(e.clientX-o[0])/w;cr.y+=(e.clientY-o[1])/w;pt.set(e.pointerId,[e.clientX,e.clientY]);return draw()}
    const d=()=>{const[a,b]=[...pt.values()];return Math.hypot(a[0]-b[0],a[1]-b[1])},k=d();pt.set(e.pointerId,[e.clientX,e.clientY]);if(k>5)zoom(cr.z*d()/k)};
  CV.onwheel=e=>{e.preventDefault();zoom(cr.z*Math.exp(-e.deltaY/500))};$('#crX').onclick=()=>$('#crop').classList.remove('on');
  $('#crOk').onclick=async()=>{const c=document.createElement('canvas');c.width=c.height=720;draw(c,720);let u;for(const q of[.86,.75,.6,.45]){u=c.toDataURL('image/jpeg',q).split(',')[1];if(u.length<250000)break}if(await act('dv_photo',{p_pic:u}))$('#crop').classList.remove('on')};

  /* Lien de tournoi ouvert avant d'avoir un compte : gardé jusqu'au pseudo */
  async function pend(){const c=load('dv2.join',null);if(!c)return;if(!A.tok){scr='cups';return show('cups')}save('dv2.join',null);if(await act('dv_cup_join',{p_cup:c})){cupId=c;show('cup')}}
  const hang=started=>{const r=ringing;ringing=null;if(r)api('dv_uncall',{p_name:r.n,p_mine:true,p_done:!!started}).catch(()=>{})};
  bridge();
  return{on,render,poll,pend,
    screen:id=>{scr=id;if(NAV.includes(id))hang(false);render();if(NAV.includes(id)&&Date.now()-last>1500)poll()},
    joinCup:c=>{if(on){save('dv2.join',c);pend()}},
    /* le salon est prêt : on prévient l'ami */
    lobby:async(code,host)=>{const r=host&&ringing;if(!r)return null;try{await api('dv_call',{p_name:r.n,p_code:code,p_cup:r.cup})}catch(e){herr(ERR[e.message]||'Pas de connexion')}},
    who:()=>ringing?.n,face:n=>av(person(n),'big2'),
    /* started : la partie commence ; sinon on renonce et l'ami verra un appel manqué */
    hang,
    result:(cup,match,a,b)=>{if(!on||!A.tok)return;save(QK,[...load(QK,[]).filter(q=>q.p_match!==match),{p_cup:cup.id,p_name:cup.opp,p_match:match,p_mine:a,p_theirs:b}]);poll()},
    /* pseudo changé à l'accueil */
    renamed:async()=>{if(!S||!A.tok||same(setup.me,S.me.n)&&setup.me===S.me.n)return;const v=(setup.me||'').trim();if(!v||!await act('dv_name',{p_name:v})){setup.me=S.me.n;keep();app.renderHome()}render()}};
}
