/* Cible vide reconstruite à partir d'une seule image. Le dessin se répète tous les deux secteurs (36°) :
   pour chaque point, la valeur du milieu parmi ses dix jumeaux est celle de la cible nue, sans les flèches */
import{project}from'./vision.js';import{inv}from'./locate.js';
export function blankBoard(im,H,max=760){
  /* réduite : la lecture n'a pas besoin de plus */
  const p=[[0,-170],[0,170],[-170,0],[170,0]].map(q=>project(H,...q)),span=Math.max(Math.hypot(p[0][0]-p[1][0],p[0][1]-p[1][1]),Math.hypot(p[2][0]-p[3][0],p[2][1]-p[3][1])),k=Math.min(1,max/span),W=Math.round(im.width*k),h=Math.round(im.height*k),S=im.data,w0=im.width,h0=im.height;
  const a=new Uint8ClampedArray(W*h*4),q=1/k;
  for(let y=0;y<h;y++)for(let x=0;x<W;x++){const o=(y*W+x)*4,X=Math.min(w0-1,(x+.5)*q-.5),Y=Math.min(h0-1,(y+.5)*q-.5),i=Math.max(0,X|0),j=Math.max(0,Y|0),u=Math.max(0,X-i),v=Math.max(0,Y-j),A=(j*w0+i)*4,B=A+(i<w0-1?4:0),C=A+(j<h0-1?w0*4:0),D=C+(B-A);for(let c=0;c<3;c++)a[o+c]=(S[A+c]*(1-u)+S[B+c]*u)*(1-v)+(S[C+c]*(1-u)+S[D+c]*u)*v;a[o+3]=255}
  const s=[k,0,(k-1)/2,0,k,(k-1)/2,0,0,1],G=[0,1,2].flatMap(r=>[0,1,2].map(c=>s[r*3]*H[c]+s[r*3+1]*H[3+c]+s[r*3+2]*H[6+c])),I=inv(G),out=new Uint8ClampedArray(a),R=Array.from({length:10},(_,i)=>[Math.cos(i*Math.PI/5),Math.sin(i*Math.PI/5)]),V=[0,1,2].map(()=>new Float32Array(10));
  /* lumière : clarté moyenne par secteur et par couronne, pour comparer des jumeaux éclairés pareil */
  const at=(x,y)=>{const X=(G[0]*x+G[1]*y+G[2])/(G[6]*x+G[7]*y+G[8]),Y=(G[3]*x+G[4]*y+G[5])/(G[6]*x+G[7]*y+G[8]),i=Math.round(X),j=Math.round(Y);return i<0||j<0||i>=W||j>=h?-1:(j*W+i)*4};
  const L=[];for(let e=0;e<20;e++){const v=[];for(let r=24;r<160;r+=4)for(let d=-7;d<8;d+=2){const t=(e*18+d)*Math.PI/180,o=at(r*Math.sin(t),-r*Math.cos(t));if(o>=0)v.push(a[o]+a[o+1]+a[o+2])}v.sort((p,q)=>p-q);L.push(v.length?Math.max(40,v[v.length>>1]):0)}
  /* secteurs clairs et foncés ramenés à la même échelle, puis une pente douce ; les secteurs couverts par une ailette sont écartés */
  const lum=[0,1].map(m=>{const Z=L.filter((_,i)=>i%2===m&&L[i]).sort((p,q)=>p-q);return Z[Z.length>>1]||1}),V0=L.map((v,i)=>v/lum[i%2]);let ok=V0.map(v=>v>0),c=[1,0,0];
  for(let k=0;k<4;k++){const U=V0.map((v,i)=>[v,Math.cos(i*Math.PI/10),Math.sin(i*Math.PI/10)]).filter((_,i)=>ok[i]);if(U.length<8){c=[1,0,0];break}
    /* moindres carrés à trois inconnues */
    const A=[[0,0,0],[0,0,0],[0,0,0]],B=[0,0,0];for(const u of U){const f=[1,u[1],u[2]];for(let p=0;p<3;p++){B[p]+=f[p]*u[0];for(let q=0;q<3;q++)A[p][q]+=f[p]*f[q]}}const d=inv(A.flat());c=[0,1,2].map(p=>d[p*3]*B[0]+d[p*3+1]*B[1]+d[p*3+2]*B[2]);for(let i=0;i<20;i++)ok[i]=V0[i]>0&&Math.abs(V0[i]-(c[0]+c[1]*Math.cos(i*Math.PI/10)+c[2]*Math.sin(i*Math.PI/10)))<.16}
  const gain=L.map((_,i)=>Math.max(.4,Math.min(2.2,c[0]+c[1]*Math.cos(i*Math.PI/10)+c[2]*Math.sin(i*Math.PI/10))));
  for(let y=0;y<h;y++)for(let x=0;x<W;x++){const z=I[6]*x+I[7]*y+I[8],X=(I[0]*x+I[1]*y+I[2])/z,Y=(I[3]*x+I[4]*y+I[5])/z,r=X*X+Y*Y;if(r>171*171)continue;const e=Math.floor((((Math.atan2(X,-Y)*180/Math.PI)+369)%360)/18)%20;let n=0;
    for(let i=0;i<10;i++){const o=at(X*R[i][0]-Y*R[i][1],X*R[i][1]+Y*R[i][0]);if(o<0)continue;const g=gain[e]/gain[(e+i*2)%20];for(let c=0;c<3;c++)V[c][n]=a[o+c]*g;n++}
    if(n<5)continue;for(let c=0;c<3;c++){const b=V[c].subarray(0,n).slice().sort();out[(y*W+x)*4+c]=(b[(n-1)>>1]+b[n>>1])/2}}
  return{im:{data:a,width:W,height:h},blank:{data:out,width:W,height:h},H:G,k};
}
