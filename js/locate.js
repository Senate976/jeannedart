/* Vue redressée de la cible et recalage après chaque impact */
import{project}from'./vision.js';
export const mul=(a,b)=>{const o=[];for(let i=0;i<3;i++)for(let j=0;j<3;j++)o.push(a[i*3]*b[j]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j]);return o};
/* Vue redressée n x n couvrant ±half mm, RVB */
export function rectify(im,H,n,half){
  const{data:d,width:W,height:h}=im,o=new Float32Array(n*n*3),s=2*half/n;
  for(let y=0,p=0;y<n;y++)for(let x=0;x<n;x++,p+=3){const X=(x+.5)*s-half,Y=(y+.5)*s-half,w=H[6]*X+H[7]*Y+H[8],u=(H[0]*X+H[1]*Y+H[2])/w,v=(H[3]*X+H[4]*Y+H[5])/w,a=u|0,b=v|0;if(!(u>=0&&v>=0&&a<W-1&&b<h-1)){o[p]=-1;continue}
    const fx=u-a,fy=v-b,q=(b*W+a)*4,r=q+W*4;for(let c=0;c<3;c++)o[p+c]=(d[q+c]*(1-fx)+d[q+4+c]*fx)*(1-fy)+(d[r+c]*(1-fx)+d[r+4+c]*fx)*fy}
  return o;
}
function solveN(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let j=i+1;j<n;j++)if(Math.abs(A[j][i])>Math.abs(A[p][i]))p=j;if(Math.abs(A[p][i])<1e-9)return null;[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];for(let j=i+1;j<n;j++){const f=A[j][i]/A[i][i];for(let k=i;k<n;k++)A[j][k]-=f*A[i][k];b[j]-=f*b[i]}}for(let i=n-1;i>=0;i--){for(let k=i+1;k<n;k++)b[i]-=A[i][k]*b[k];b[i]/=A[i][i]}return b}
const gray=(o,n)=>{const g=new Float32Array(n*n);for(let i=0;i<n*n;i++)g[i]=o[i*3]<0?-1:(o[i*3]+2*o[i*3+1]+o[i*3+2])/4;return g};
const blur=(g,n,r)=>{const t=new Float32Array(n*n),o=new Float32Array(n*n);for(let y=0;y<n;y++)for(let x=0;x<n;x++){let s=0;for(let k=-r;k<=r;k++)s+=g[y*n+Math.min(n-1,Math.max(0,x+k))];t[y*n+x]=s/(2*r+1)}for(let y=0;y<n;y++)for(let x=0;x<n;x++){let s=0;for(let k=-r;k<=r;k++)s+=t[Math.min(n-1,Math.max(0,y+k))*n+x];o[y*n+x]=s/(2*r+1)}return o};
/* Suit la cible elle-même (elle bouge à l'impact) : renvoie la nouvelle homographie mm -> image */
export function realign(before,after,H,n=300,half=226){
  const A=gray(rectify(before,H,n,half),n),s=2*half/n;let D=[1,0,0,0,1,0,0,0,1],res=0;
  for(const[r,it]of[[5,7],[2,7],[1,8]]){
    const a=blur(A,n,r);
    for(let k=0;k<it;k++){
      const b=blur(gray(rectify(after,mul(H,D),n,half),n),n,r),R=[],q=[];
      for(let y=4;y<n-4;y+=2)for(let x=4;x<n-4;x+=2){const i=y*n+x;if(A[i]<0||b[i]<0)continue;const X=(x+.5)*s-half,Y=(y+.5)*s-half;if(X*X+Y*Y>half*half)continue;if(a[i]>12)q.push(b[i]/a[i]);const gx=(b[i+1]-b[i-1])/2/s,gy=(b[i+n]-b[i-n])/2/s;if(gx*gx+gy*gy<4)continue;R.push(i,X/100,Y/100,gx,gy)}
      const g=q.sort((x,y)=>x-y)[q.length>>1]||1,E=[];for(let j=0;j<R.length;j+=5)E.push(Math.abs(a[R[j]]*g-b[R[j]]));const S=[...E].sort((x,y)=>x-y),m=S[S.length>>1]*2.5+3;
      const M=Array.from({length:8},()=>Array(8).fill(0)),v=Array(8).fill(0);
      for(let j=0,z=0;j<R.length;j+=5,z++){const e=a[R[j]]*g-b[R[j]];const w=E[z]<m?(1-(E[z]/m)**2)**2:0;if(!w)continue;const x=R[j+1],y=R[j+2],gx=R[j+3],gy=R[j+4],c=-(gx*x+gy*y),f=[gx,gx*x,gx*y,gy,gy*x,gy*y,c*x,c*y];for(let p=0;p<8;p++){v[p]+=w*f[p]*e;for(let t=0;t<8;t++)M[p][t]+=w*f[p]*f[t]}}
      for(let p=0;p<8;p++)M[p][p]*=1.0005;const d=solveN(M,v);if(!d||d.some(x=>!isFinite(x)))return null;
      D=mul(D,[1+d[1]/100,d[2]/100,d[0],d[4]/100,1+d[5]/100,d[3],d[6]/1e4,d[7]/1e4,1]);res=S[S.length>>1];if(Math.hypot(d[0],d[3])<.01&&Math.hypot(d[1],d[2],d[4],d[5])<.01)break;
    }
  }
  const mv=Math.max(...[[0,0],[170,0],[0,170],[-170,0],[0,-170]].map(([x,y])=>{const[a,b]=project(D,x,y);return Math.hypot(a-x,b-y)}));
  return mv<60?{H:mul(H,D),move:mv,res}:null;
}

export const inv=m=>{const[a,b,c,d,e,f,g,h,i]=m,A=e*i-f*h,B=f*g-d*i,C=d*h-e*g,D=a*A+b*B+c*C;return[A,c*h-b*i,b*f-c*e,B,a*i-c*g,c*d-a*f,C,b*g-a*h,a*e-b*d].map(v=>v/D)};
/* Vue redressée, vert seul : assez pour se repérer, trois fois plus vite */
function green(im,H,n,half){
  const{data:d,width:W,height:h}=im,o=new Float32Array(n*n),s=2*half/n;
  for(let y=0,p=0;y<n;y++)for(let x=0;x<n;x++,p++){const X=(x+.5)*s-half,Y=(y+.5)*s-half,w=H[6]*X+H[7]*Y+H[8],u=(H[0]*X+H[1]*Y+H[2])/w,v=(H[3]*X+H[4]*Y+H[5])/w,a=u|0,b=v|0;if(!(u>=0&&v>=0&&a<W-1&&b<h-1)){o[p]=-1;continue}
    const fx=u-a,fy=v-b,q=(b*W+a)*4+1,r=q+W*4;o[p]=(d[q]*(1-fx)+d[q+4]*fx)*(1-fy)+(d[r]*(1-fx)+d[r+4]*fx)*fy}
  return o}
/* Stabilisation : l'image dérive toujours un peu (téléphone qui corrige ses tremblements, sol qui vibre, mise au point). Translation, zoom et rotation par rapport à la référence, sur une petite vue ; ce qui a vraiment changé (flèche, bras) est écarté du calcul */
export function steady(ref,im,H,half=226){
  if(ref.sg?.H!==ref.H)ref.sg={H:ref.H};let D=[1,0,0,0,1,0,0,0,1];
  for(const[n,it]of[[76,5],[150,3]]){
    const s=2*half/n,A=ref.sg['A'+n]??=green(ref.im,ref.H,n,half),a=ref.sg['a'+n]??=blur(A,n,1),st=n>100?2:1;
    for(let k=0;k<it;k++){
      const b=blur(green(im,mul(H,D),n,half),n,1),R=[],q=[];
      for(let y=3;y<n-3;y++)for(let x=3+(y&1);x<n-3;x+=st){const i=y*n+x;if(A[i]<0||b[i]<0)continue;if(a[i]>12&&!(i&3))q.push(b[i]/a[i]);const gx=(b[i+1]-b[i-1])/2/s,gy=(b[i+n]-b[i-n])/2/s;if(gx*gx+gy*gy<2)continue;R.push(i,((x+.5)*s-half)/100,((y+.5)*s-half)/100,gx,gy)}
      if(R.length<1500)return null;
      const g=q.sort((x,y)=>x-y)[q.length>>1]||1,L=R.length/5,E=new Float32Array(L);for(let z=0;z<L;z++)E[z]=Math.abs(a[R[z*5]]*g-b[R[z*5]]);const S=E.slice().sort(),m=S[L>>1]*2.5+3,M=Array.from({length:4},()=>Array(4).fill(0)),v=[0,0,0,0];
      for(let j=0,z=0;z<L;j+=5,z++){if(E[z]>=m)continue;const e=a[R[j]]*g-b[R[j]],w=(1-(E[z]/m)**2)**2,x=R[j+1],y=R[j+2],gx=R[j+3],gy=R[j+4],f=[gx,gy,gx*x+gy*y,gy*x-gx*y];for(let p=0;p<4;p++){v[p]+=w*f[p]*e;for(let t=0;t<4;t++)M[p][t]+=w*f[p]*f[t]}}
      for(let p=0;p<4;p++)M[p][p]*=1.0005;const d=solveN(M,v);if(!d||d.some(x=>!isFinite(x)))return null;
      D=mul(D,[1+d[2]/100,-d[3]/100,d[0],d[3]/100,1+d[2]/100,d[1],0,0,1]);if(Math.hypot(...d)<(n<100?.25:.05))break;
    }
  }
  const mv=Math.max(...[[170,0],[0,170],[-170,0],[0,-170]].map(([x,y])=>{const[a,b]=project(D,x,y);return Math.hypot(a-x,b-y)}));
  return mv<30?{H:mul(H,D),move:mv}:null;
}
/* Netteté : une image trouble (mise au point) ne doit pas servir de référence */
export function sharp({data:d,width:W,height:h}){let s=0,k=0,l=0;for(let y=4;y<h-4;y+=5)for(let x=4+(y%3);x<W-4;x+=5){const i=(y*W+x)*4+1,z=d[i];s+=Math.abs(2*z-d[i-8]-d[i+8])+Math.abs(2*z-d[i-W*8]-d[i+W*8]);l+=z;k++}return s/(l+k*8)}
