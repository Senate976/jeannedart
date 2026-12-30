/* Couleur de l'appli : un fond choisi, des cartes blanches (sombres en mode nuit), et des textes toujours lisibles. Chargé avant l'affichage. */
(()=>{
  const INK='#191713',PAPER='#FFFBEE',YELLOW='#FFD60A',rgb=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16)),hex=a=>'#'+a.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
  const lum=h=>{const[r,g,b]=rgb(h).map(v=>(v/=255)<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b},con=(a,b)=>{const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
  const on=b=>con(PAPER,b)>=4.5||con(PAPER,b)>con(INK,b)?PAPER:INK,mix=(a,b,t)=>{const x=rgb(a),y=rgb(b);return hex(x.map((v,i)=>v+(y[i]-v)*t))};
  /* texte discret : aussi doux que possible en restant lisible */
  const dim=(ink,b)=>{for(let t=.42;t>0;t-=.04){const c=mix(ink,b,t);if(con(c,b)>=4.6)return c}return ink};
  window.paint=(col,night)=>{
    col=/^#[0-9a-f]{6}$/i.test(col||'')?col.toUpperCase():YELLOW;const y0=col===YELLOW;
    const bg=night?'#14120D':col,card=night?'#262219':PAPER,ck=night?PAPER:INK,ink=on(bg),acc=night&&con(col,card)<2?PAPER:col,hi=con(col,INK)>=3?col:PAPER,ct=con(col,INK)>=4?col:PAPER;
    /* blocs de choix : plus clairs que le fond ; plus foncés sur une couleur soutenue */
    const blk=ink===INK?mix(bg,PAPER,.5):lum(bg)<.03?mix(bg,PAPER,.11):mix(bg,INK,.24);
    /* porte du cricket fermée par tous : la couleur de l'appli, en transparence */
    const all=lum(col)<.03||con(col,card)<1.15?`rgba(${rgb(ck).join()},.13)`:`rgba(${rgb(col).join()},${night?.3:.42})`;
    const V={all,blk,blki:ink,blkd:!night&&y0?'#6a5c22':dim(ink,blk),y:bg,ink,k:rgb(ink).join(),dim:!night&&y0?'#6a5c22':dim(ink,bg),paper:card,btn:night?acc:ink,btnt:night?on(acc):bg,red:con('#a92a20',bg)>=4?'#a92a20':con('#ff8a7c',bg)>=4?'#ff8a7c':ink,
      cink:ck,ck:rgb(ck).join(),cdim:!night&&y0?'#6a5c22':dim(ck,card),cbtn:night?acc:INK,cbtnt:night?on(acc):ct,cred:night?'#ff8a7c':'#a92a20',green:night?'#5cc08a':'#23663f',hi,hit:on(hi)};
    const r=document.documentElement;for(const[k,v]of Object.entries(V))r.style.setProperty('--'+k,v);r.style.colorScheme=night?'dark':'light';
    return window.tone={bg,light:ink===PAPER,col};
  };
  let s={};try{s=JSON.parse(localStorage.getItem('dv2.setup'))||{}}catch{}
  window.paint(s.col,s.night);
})();
