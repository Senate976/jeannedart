/* Exécution des réseaux dans le navigateur ou l'appli (onnxruntime-web, WebAssembly) */
import*as ort from'../vendor/ort/ort.js';
const base=new URL('../',import.meta.url).href,S={};
ort.env.wasm.wasmPaths={wasm:base+'vendor/ort/ort-wasm-simd-threaded.wasm'};ort.env.wasm.numThreads=self.crossOriginIsolated?Math.min(4,navigator.hardwareConcurrency||1):1;ort.env.logLevel='error';
const open=n=>S[n]??=(async()=>{const r=await fetch(base+'models/'+n+'.onnx');if(!r.ok)throw Error('modèle '+n+' absent');return ort.InferenceSession.create(new Uint8Array(await r.arrayBuffer()),{executionProviders:['wasm'],graphOptimizationLevel:'all'})})().catch(e=>{delete S[n];throw e});
/* Charge et fait tourner une fois à vide : la première vraie lecture est aussi rapide que les suivantes */
const hot={};export const warm=(...L)=>L.reduce((p,[n,c,s])=>p.then(()=>hot[n]??=run(n,new Float32Array(c*s*s),s).catch(e=>{delete hot[n];throw e})),Promise.resolve());
export async function run(n,t,s){const q=await open(n),r=await q.run({[q.inputNames[0]]:new ort.Tensor('float32',t,[1,t.length/s/s,s,s])}),o=q.outputNames;return o.length>1?{logits:r[o[0]].data,off:r[o[1]].data}:r[o[0]].data}
