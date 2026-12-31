/* Images prises pendant que le réseau lit une flèche : gardées avec leur heure, lues ensuite dans l'ordre.
   Aucune flèche n'arrive sans être vue, même lancée vite sur un téléphone lent.
   Le retard se rattrape : tant que rien ne change, seules la première et la dernière image de ce calme sont gardées.
   Trop d'images quand même : on retire celle qui en apprend le moins (la plus proche de ses voisines) */
export const KEEP=12,EVERY=110;
/* same(a,b) : les deux images montrent la même chose (petits mouvements du téléphone tolérés) */
export function thin(L,keep=KEEP,same=null){
  if(same)for(let i=L.length-2;i>0;i--)if(L[i+1].t-L[i-1].t<2500&&same(L[i-1],L[i])&&same(L[i],L[i+1])&&same(L[i-1],L[i+1]))L.splice(i,1);
  while(L.length>keep){let b=1,g=1/0;for(let i=1;i<L.length-1;i++){const d=L[i+1].t-L[i-1].t;if(d<g){g=d;b=i}}L.splice(b,1)}
  return L;
}
