/* Doubles : seule visée certaine. À 32 restants avec sortie double, le joueur vise D16 ; ailleurs, on ne devine rien. */
export const KEEP=300;
/* Double visé à cet instant ; 0 = impossible à dire */
export function aimed(st){
  const p=st.players[st.cur],c=st.c;
  return c.game==='x01'&&p.open&&c.out==='double'&&p.score>1&&p.score<=40&&p.score%2===0?p.score/2:0;
}
/* t = {numéro:[essais,réussites]}. Peu d'essais : on reste proche de la moyenne du joueur */
export function odds(t){
  const L=Object.values(t||{}),T=L.reduce((s,q)=>s+q[0],0),K=L.reduce((s,q)=>s+q[1],0);if(T<20)return undefined;
  const m=(K+1)/(T+5),d={};for(let n=1;n<=20;n++){const[a,b]=t[n]||[0,0];d[n]=(b+m*8)/(a+8)}d[25]=((t[25]?.[1]||0)+m*4)/((t[25]?.[0]||0)+8);return d;
}
/* Doubles réussis, du plus fiable au moins fiable */
export function bestDoubles(t){
  return Object.entries(t||{}).filter(([,q])=>q[1]).map(([n,[a,b]])=>({n:+n,t:a,k:b,p:b/(a+3)})).sort((p,q)=>q.p-p.p);
}
