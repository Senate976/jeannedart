/* Plusieurs lecteurs en parallèle : les lectures vont plus vite et la caméra ne s'arrête jamais de regarder.
   Si le navigateur refuse, tout est fait ici, comme avant */
let L=null,id=0,solo=null;const N=()=>{const c=navigator.hardwareConcurrency||4;return c>=8?3:c>=4?2:1};
const inline=()=>solo??=import('./engine.js');
function fall(w){const q=[...w.q.values()];w.q.clear();if(L){L=L.filter(z=>z!==w);if(!L.length)L=false}try{w.terminate()}catch{}for(const j of q)j.again()}
function open(){
  if(L!==null)return;if(typeof Worker==='undefined'){L=false;return}
  try{L=Array.from({length:N()},()=>{const w=new Worker(new URL('./engine-worker.js',import.meta.url),{type:'module'});w.q=new Map();
    w.onmessage=e=>{const j=w.q.get(e.data.id);if(!j)return;w.q.delete(e.data.id);e.data.e?j.no(Error(e.data.e)):j.ok(e.data.r)};w.onerror=e=>{e.preventDefault?.();fall(w)};return w})}catch{L=false}
}
const post=(w,m,again)=>new Promise((ok,no)=>{const k=++id;w.q.set(k,{ok,no,again:()=>again().then(ok,no)});w.postMessage({id:k,...m})});
/* confié au lecteur le moins occupé ; t est copié : une relecture reste possible */
export async function run(n,t,s){open();if(!L)return(await inline()).run(n,t,s);/* le calage, long, reste sur le premier : les autres sont libres pour les flèches */
  const w=n!=='tip'&&n!=='fine'?L[0]:L.reduce((a,b)=>b.q.size<=a.q.size?b:a);return post(w,{n,t,s},()=>run(n,t,s))}
export async function warm(...H){open();if(!L)return(await inline()).warm(...H);await Promise.all(L.map(w=>post(w,{w:H},()=>warm(...H))))}
