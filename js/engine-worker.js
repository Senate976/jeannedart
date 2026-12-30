/* Un lecteur de fléchettes, sur son propre cœur */
import{run,warm}from'./engine.js';
self.onmessage=async e=>{const{id,n,t,s,w}=e.data;try{if(w){await warm(...w);return postMessage({id})}const r=await run(n,t,s);postMessage({id,r},r?r.logits?[r.logits.buffer,r.off.buffer].filter((b,i,a)=>a.indexOf(b)===i):r.buffer?[r.buffer]:[]:[])}catch(x){postMessage({id,e:String(x?.message||x)})}};
