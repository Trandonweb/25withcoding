(() => {
"use strict";
const root=document.getElementById("seasonalBackdrop");if(!root)return;
const canvas=document.createElement("canvas");canvas.className="seasonal-canvas";root.appendChild(canvas);
const ctx=canvas.getContext("2d");if(!ctx)return;
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
// 테스트 모드: 페이지를 새로 열 때마다 네 계절 중 하나를 무작위로 선택합니다.
const seasons=["spring","summer","autumn","winter"];
const season=seasons[Math.floor(Math.random()*seasons.length)];
const key="coding_with_ramen_settings";let w=0,h=0,dpr=1,raf=0,last=0,particles=[];
const style=document.createElement("style");style.textContent=`.seasonal-backdrop{position:fixed;inset:84px 0 0;z-index:0;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .65s ease}body.logged-in-home .seasonal-backdrop.active{opacity:1}.seasonal-canvas{width:100%;height:100%;display:block}body.logged-in-home{background:var(--bg-color)}body.dark-mode.logged-in-home{background:var(--bg-color)}body.logged-in-home #managedMainSections{background:transparent}@media(max-width:700px){.seasonal-backdrop{inset:76px 0 0}}@media(prefers-reduced-motion:reduce){.seasonal-backdrop{transition:none}}`;document.head.appendChild(style);
function read(){try{return JSON.parse(localStorage.getItem(key)||"{}")}catch{return {}}}
function resize(){const r=root.getBoundingClientRect();w=Math.max(1,r.width);h=Math.max(1,r.height);dpr=Math.min(devicePixelRatio||1,1.5);canvas.width=w*dpr;canvas.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);if(season==="spring")buildSpringScene();if(season==="autumn")buildAutumnScene();particles=Array.from({length:season==="summer"?0:Math.min(65,Math.round(w/18))},()=>({x:Math.random()*w,y:Math.random()*h,size:season==="winter"?2+Math.random()*3:season==="spring"?8+Math.random()*8:season==="autumn"?(10+Math.random()*4)*autumnScale:5+Math.random()*7,vy:season==="spring"?45+Math.random()*40:season==="autumn"?(35+Math.random()*65)*autumnScale:.4+Math.random(),vx:season==="spring"?(Math.random()-.5)*.7:season==="autumn"?(Math.random()-.5)*.8:(Math.random()-.5)*.7,a:Math.random()*6.28,phase:Math.random()*6.28,spin:(Math.random()-.5)*.03}));}
const springScene=document.createElement("canvas");
let springSeed=11;
function sr(a,b){springSeed=(springSeed*16807)%2147483647;return a+(springSeed/2147483647)*(b-a);}
const springPinks=["#ffd3df","#ffbfd0","#ffe4ec","#ffcadb","#f9a9c0"],springDeep=["#f29ab5","#f7b3c8","#eb88a6"];
function petalShape(g,size){g.beginPath();g.moveTo(0,0);g.bezierCurveTo(size*.62,-size*.2,size*.74,-size*.95,0,-size);g.bezierCurveTo(-size*.74,-size*.95,-size*.62,-size*.2,0,0);g.closePath();}
function blossom(g,x,y,r,color){g.save();g.translate(x,y);g.fillStyle=color;for(let i=0;i<5;i++){g.save();g.rotate(i*Math.PI*2/5+sr(-.2,.2));petalShape(g,r);g.fill();g.restore();}g.fillStyle="rgba(214,80,120,.35)";g.beginPath();g.arc(0,0,r*.16,0,Math.PI*2);g.fill();g.restore();}
function blossomCloud(g,x,y,r,scale){const n1=Math.round(r*r/240)+5;for(let i=0;i<n1;i++){const a=sr(0,6.3),d=Math.sqrt(sr(0,1))*r*.8;g.fillStyle=springDeep[(sr(0,3))|0];g.beginPath();g.arc(x+Math.cos(a)*d,y+Math.sin(a)*d*.75,r*sr(.22,.34),0,Math.PI*2);g.fill();}const n2=Math.round(r*r/110)+6;for(let i=0;i<n2;i++){const a=sr(0,6.3),d=Math.sqrt(sr(0,1))*r;blossom(g,x+Math.cos(a)*d,y+Math.sin(a)*d*.75,sr(9,12)*scale,springPinks[(sr(0,5))|0]);}}
function springLimb(g,x0,y0,cx,cy,x1,y1,w0,w1){const N=12,L=[],R=[];for(let i=0;i<=N;i++){const t=i/N,u=1-t,px=u*u*x0+2*u*t*cx+t*t*x1,py=u*u*y0+2*u*t*cy+t*t*y1,dx=2*u*(cx-x0)+2*t*(x1-cx),dy=2*u*(cy-y0)+2*t*(y1-cy),m=Math.hypot(dx,dy)||1,nx=-dy/m,ny=dx/m,ww=(w0+(w1-w0)*t)/2;L.push([px+nx*ww,py+ny*ww]);R.push([px-nx*ww,py-ny*ww]);}g.fillStyle="#6b4a3d";g.beginPath();L.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));for(let i=R.length-1;i>=0;i--)g.lineTo(R[i][0],R[i][1]);g.closePath();g.fill();}
function springBranch(g,x0,y0,angle,len,width,depth,scale){const x1=x0+Math.sin(angle)*len,y1=y0-Math.cos(angle)*len;springLimb(g,x0,y0,(x0+x1)/2+sr(-.05,.05)*len,(y0+y1)/2,x1,y1,width,width*.7);if(depth<=0){blossomCloud(g,x1,y1,len*1.4,scale);return;}for(let i=0;i<3;i++)springBranch(g,x1,y1,angle+(i-1)*sr(.5,.7),len*sr(.6,.7),width*.7,depth-1,scale);if(depth<=2)blossomCloud(g,x1,y1,len,scale);}
function buildSpringScene(){const sw=Math.round(w*dpr),sh=Math.round(h*dpr);springScene.width=sw;springScene.height=sh;const g=springScene.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);const sky=g.createLinearGradient(0,0,0,h);sky.addColorStop(0,"#d9eeff");sky.addColorStop(.6,"#f2f9ff");sky.addColorStop(1,"#fff3f7");g.fillStyle=sky;g.fillRect(0,0,w,h);const sun=g.createRadialGradient(w*.5,0,0,w*.5,0,h*.8);sun.addColorStop(0,"rgba(255,255,255,.95)");sun.addColorStop(1,"rgba(255,255,255,0)");g.fillStyle=sun;g.fillRect(0,0,w,h);springSeed=11;const scale=h/1080;springBranch(g,-w*.02,h*1.2,.3,h*.46,200*scale,4,scale);g.save();g.translate(w,0);g.scale(-1,1);springSeed=29;springBranch(g,-w*.02,h*1.2,.3,h*.46,200*scale,4,scale);g.restore();}
const autumnScene=document.createElement("canvas");
let autumnSeed=11,autumnScale=1,autumnBaseH=1,autumnTop=0;
const autumnGolds=["#f6c744","#f2b632","#f7d774","#f9dc86","#f5c04a","#f0a830"],autumnDeep=["#e9a526","#e88a2a","#d9781f"],autumnBark="#5a4331";
function ar(a,b){autumnSeed=(autumnSeed*16807)%2147483647;return a+(autumnSeed/2147483647)*(b-a);}
function ginkgo(g,size){g.beginPath();g.moveTo(0,0);g.quadraticCurveTo(-size*.8,-size*.3,-size*.6,-size*.9);g.quadraticCurveTo(-size*.2,-size*1.1,0,-size*.55);g.quadraticCurveTo(size*.2,-size*1.1,size*.6,-size*.9);g.quadraticCurveTo(size*.8,-size*.3,0,0);g.closePath();}
function autumnLeafAt(g,x,y,size,rotation,color){g.save();g.translate(x,y);g.rotate(rotation);g.fillStyle=color;ginkgo(g,size);g.fill();g.restore();}
function autumnClump(g,x,y,r){const n1=Math.round(r*r/260)+4;for(let i=0;i<n1;i++){const a=ar(0,6.3),d=Math.sqrt(ar(0,1))*r*.8;g.fillStyle=autumnDeep[(ar(0,3))|0];g.beginPath();g.arc(x+Math.cos(a)*d,y+Math.sin(a)*d*.8,r*ar(.22,.34),0,7);g.fill();}const n2=Math.round(r*r/120)+6;for(let i=0;i<n2;i++){const a=ar(0,6.3),d=Math.sqrt(ar(0,1))*r;autumnLeafAt(g,x+Math.cos(a)*d,y+Math.sin(a)*d*.8,ar(14,20)*autumnScale,ar(0,6.3),autumnGolds[(ar(0,6))|0]);}}
function autumnLimb(g,x0,y0,cx,cy,x1,y1,w0,w1){const N=12,L=[],R=[];for(let i=0;i<=N;i++){const t=i/N,u=1-t,px=u*u*x0+2*u*t*cx+t*t*x1,py=u*u*y0+2*u*t*cy+t*t*y1,dx=2*u*(cx-x0)+2*t*(x1-cx),dy=2*u*(cy-y0)+2*t*(y1-cy),m=Math.hypot(dx,dy)||1,nx=-dy/m,ny=dx/m,ww=(w0+(w1-w0)*t)/2;L.push([px+nx*ww,py+ny*ww]);R.push([px-nx*ww,py-ny*ww]);}g.fillStyle=autumnBark;g.beginPath();L.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));for(let i=R.length-1;i>=0;i--)g.lineTo(R[i][0],R[i][1]);g.closePath();g.fill();g.beginPath();g.arc(x0,y0,w0/2,0,7);g.fill();g.beginPath();g.arc(x1,y1,w1/2,0,7);g.fill();}
function autumnBranch(g,x0,y0,angle,len,width,depth){const x1=x0+Math.sin(angle)*len,y1=y0-Math.cos(angle)*len;autumnLimb(g,x0,y0,(x0+x1)/2+ar(-.04,.04)*len,(y0+y1)/2,x1,y1,width,width*.7);if(depth<=0){autumnClump(g,x1,y1,len*1.5);return;}autumnBranch(g,x1,y1,angle+ar(-.04,.04),len*.8,width*.7,depth-1);for(const side of [-1,1])autumnBranch(g,x1,y1,angle+side*ar(.4,.55),len*.6,width*.6,depth-1);if(depth<=2)autumnClump(g,x1,y1,len);}
function buildAutumnScene(){autumnBaseH=w*9/16;autumnScale=autumnBaseH/1080;autumnTop=Math.max(0,h-autumnBaseH);const sw=Math.round(w*dpr),sh=Math.max(1,Math.round(autumnBaseH*dpr));autumnScene.width=sw;autumnScene.height=sh;const g=autumnScene.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);const sky=g.createLinearGradient(0,0,0,autumnBaseH);sky.addColorStop(0,"#ffe3b3");sky.addColorStop(.55,"#fff1d9");sky.addColorStop(1,"#fff8ec");g.fillStyle=sky;g.fillRect(0,0,w,autumnBaseH);const glow=g.createRadialGradient(w*.5,autumnBaseH*.1,0,w*.5,autumnBaseH*.1,autumnBaseH*.9);glow.addColorStop(0,"rgba(255,250,235,.9)");glow.addColorStop(1,"rgba(255,250,235,0)");g.fillStyle=glow;g.fillRect(0,0,w,autumnBaseH);autumnSeed=11;autumnBranch(g,w*.08,autumnBaseH*1.2,.04,autumnBaseH*.56,210*autumnScale,4);g.save();g.translate(w,0);g.scale(-1,1);autumnSeed=29;autumnBranch(g,w*.08,autumnBaseH*1.2,.04,autumnBaseH*.56,210*autumnScale,4);g.restore();}
function drawAutumnLeaf(p,i){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);ctx.scale(Math.cos(p.phase),1);ctx.fillStyle=autumnGolds[i%autumnGolds.length];ctx.globalAlpha=.94;ginkgo(ctx,p.size);ctx.fill();ctx.restore();}
function drawSpringPetal(p,i,t){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a+Math.sin(t*.001+p.phase)*.35);ctx.scale(1,.35+.65*Math.abs(Math.cos(t*.0015+p.phase)));ctx.fillStyle=springPinks[i%springPinks.length];ctx.globalAlpha=.88;petalShape(ctx,p.size);ctx.fill();ctx.restore();}
function draw(t){if(read().seasonalTheme===false||!document.body.classList.contains("logged-in-home")){root.classList.remove("active");ctx.clearRect(0,0,w,h);return;}root.classList.add("active");ctx.clearRect(0,0,w,h);
if(season==="spring"){ctx.drawImage(springScene,0,0,w,h);particles.forEach((p,i)=>drawSpringPetal(p,i,t));}
if(season==="summer"){
 // Canva에서 만든 해변 장면을 참고한 모래사장·파도 애니메이션
 const sand=ctx.createLinearGradient(0,0,w,h*.58);sand.addColorStop(0,"#f7ebc9");sand.addColorStop(1,"#eed7a3");ctx.fillStyle=sand;ctx.fillRect(0,0,w,h);
 for(let i=0;i<Math.min(520,Math.round(w*h/1900));i++){const x=(i*127.7)%w,y=(i*71.3)%h;ctx.fillStyle=i%2?"rgba(160,120,60,.12)":"rgba(255,255,240,.24)";ctx.beginPath();ctx.arc(x,y,(i%3+.6)*.55,0,Math.PI*2);ctx.fill();}
 const shoreY=x=>h*(.43+.045*Math.sin(t*.00022))+(26*Math.sin(x*.0045+t*.0003)+12*Math.sin(x*.013-t*.0005)+5*Math.sin(x*.031+t*.0009))*Math.max(1,h/1080);
 const pts=[];for(let x=0;x<=w+8;x+=8)pts.push([x,shoreY(x)]);
 ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y-5):ctx.moveTo(x,y-5));for(let i=pts.length-1;i>=0;i--)ctx.lineTo(pts[i][0],pts[i][1]);ctx.closePath();ctx.fillStyle="rgba(176,134,80,.28)";ctx.fill();
 ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.closePath();
 const sea=ctx.createLinearGradient(0,h*.38,0,h);sea.addColorStop(0,"#9ce6dc");sea.addColorStop(.3,"#4cc2c8");sea.addColorStop(.7,"#2a8fbf");sea.addColorStop(1,"#1d6d9e");ctx.fillStyle=sea;ctx.fill();
 for(let i=1;i<=4;i++){const f=i/5.5;ctx.beginPath();pts.forEach(([x,y],k)=>{const yy=y+(h-y)*f+6*Math.max(1,h/1080)*Math.sin(x*.02-t*.0012+i*1.7);k?ctx.lineTo(x,yy):ctx.moveTo(x,yy)});ctx.strokeStyle="rgba(255,255,255,.16)";ctx.lineWidth=3;ctx.stroke();}
 const foam= x=>Math.pow(Math.max(0,Math.sin(x*.0048-t*.0006)),2);ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y-3-28*foam(x)):ctx.moveTo(x,y-3-28*foam(x)));for(let i=pts.length-1;i>=0;i--)ctx.lineTo(pts[i][0],pts[i][1]+4);ctx.closePath();ctx.fillStyle="rgba(255,255,255,.9)";ctx.fill();
 ctx.beginPath();pts.forEach(([x,y],i)=>{const yy=y+90+18*Math.sin(x*.009+t*.0008);i?ctx.lineTo(x,yy):ctx.moveTo(x,yy)});ctx.strokeStyle="rgba(255,255,255,.32)";ctx.lineWidth=3;ctx.stroke();
 ctx.fillStyle="#fff";for(let i=0;i<65;i++){const x=(i*137.3)%w,y=h*.52+((i*83.7)%Math.max(1,h*.46));if(y<shoreY(x)+12)continue;const a=Math.pow(Math.max(0,Math.sin(t*.0015*(.6+(i%5)*.3)+i*1.71)),6);if(a<.03)continue;ctx.globalAlpha=a*.85;ctx.beginPath();ctx.arc(x,y,1+(i%4)*.45,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;
 }
if(season==="autumn"){ctx.fillStyle="#ffe3b3";ctx.fillRect(0,0,w,h);const upperGlow=ctx.createRadialGradient(w*.5,Math.max(0,autumnTop*.35),0,w*.5,Math.max(0,autumnTop*.35),Math.max(w,autumnTop));upperGlow.addColorStop(0,"rgba(255,250,235,.55)");upperGlow.addColorStop(1,"rgba(255,250,235,0)");ctx.fillStyle=upperGlow;ctx.fillRect(0,0,w,autumnTop);ctx.drawImage(autumnScene,0,autumnTop,w,autumnBaseH);particles.forEach((p,i)=>drawAutumnLeaf(p,i));}
if(season==="winter"){
  // 부드러운 눈발
  particles.forEach((p,i)=>{
    ctx.save();ctx.globalAlpha=.45+(i%4)*.12;ctx.fillStyle="#fff";
    ctx.shadowColor="rgba(255,255,255,.8)";ctx.shadowBlur=7;
    ctx.beginPath();ctx.arc(p.x,p.y,p.size*.48,0,Math.PI*2);ctx.fill();ctx.restore();
  });
  // 눈사람: 그라데이션 몸체, 입체 그림자, 모자, 목도리와 나뭇가지 팔
  const unit=Math.max(1,Math.min(w,h)*.205), cx=w*.865, baseY=h*.88;
  const headR=unit*.285, bodyR=unit*.405, headY=baseY-unit*.94, bodyY=baseY-unit*.40;
  ctx.save();
  ctx.globalAlpha=.96;
  // 바닥의 부드러운 눈 그림자
  ctx.fillStyle="rgba(74,112,137,.13)";ctx.beginPath();ctx.ellipse(cx,baseY+unit*.015,unit*.56,unit*.105,0,0,Math.PI*2);ctx.fill();
  // 팔과 장갑
  ctx.lineCap="round";ctx.lineJoin="round";ctx.strokeStyle="#79563e";ctx.lineWidth=unit*.045;
  ctx.beginPath();ctx.moveTo(cx-bodyR*.76,bodyY-unit*.12);ctx.lineTo(cx-bodyR*1.55,bodyY-unit*.52);ctx.lineTo(cx-bodyR*1.72,bodyY-unit*.68);ctx.moveTo(cx+bodyR*.76,bodyY-unit*.12);ctx.lineTo(cx+bodyR*1.5,bodyY-unit*.48);ctx.lineTo(cx+bodyR*1.68,bodyY-unit*.63);ctx.stroke();
  // 나뭇가지 손가락
  ctx.lineWidth=unit*.025;ctx.beginPath();ctx.moveTo(cx-bodyR*1.55,bodyY-unit*.52);ctx.lineTo(cx-bodyR*1.82,bodyY-unit*.56);ctx.moveTo(cx+bodyR*1.5,bodyY-unit*.48);ctx.lineTo(cx+bodyR*1.78,bodyY-unit*.43);ctx.stroke();
  // 몸통 구형 음영
  let grad=ctx.createRadialGradient(cx-unit*.18,bodyY-unit*.22,unit*.04,cx,bodyY,bodyR*1.18);
  grad.addColorStop(0,"#ffffff");grad.addColorStop(.68,"#f5fbff");grad.addColorStop(1,"#c8dce9");
  ctx.fillStyle=grad;ctx.strokeStyle="rgba(133,169,190,.42)";ctx.lineWidth=unit*.018;
  ctx.beginPath();ctx.arc(cx,bodyY,bodyR,0,Math.PI*2);ctx.fill();ctx.stroke();
  // 목도리 본체와 늘어진 끝
  ctx.fillStyle="#b94f66";ctx.beginPath();ctx.roundRect(cx-unit*.30,headY+headR*.72,unit*.60,unit*.16,unit*.07);ctx.fill();
  ctx.save();ctx.translate(cx+unit*.16,headY+headR*.83);ctx.rotate(.12);
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(unit*.18,unit*.02);ctx.lineTo(unit*.12,unit*.53);ctx.quadraticCurveTo(unit*.02,unit*.58,-unit*.015,unit*.48);ctx.closePath();ctx.fill();
  ctx.strokeStyle="rgba(255,220,220,.65)";ctx.lineWidth=unit*.018;
  for(let k=0;k<3;k++){ctx.beginPath();ctx.moveTo(unit*.02,unit*(.20+k*.10));ctx.lineTo(unit*.14,unit*(.20+k*.10));ctx.stroke();}
  ctx.restore();
  // 머리
  grad=ctx.createRadialGradient(cx-unit*.12,headY-unit*.14,unit*.02,cx,headY,headR*1.18);
  grad.addColorStop(0,"#fff");grad.addColorStop(.72,"#f7fcff");grad.addColorStop(1,"#c9dce8");
  ctx.fillStyle=grad;ctx.beginPath();ctx.arc(cx,headY,headR,0,Math.PI*2);ctx.fill();ctx.stroke();
  // 귀마개 달린 겨울 모자
  ctx.fillStyle="#34566c";ctx.beginPath();ctx.roundRect(cx-headR*.88,headY-headR*.82,headR*1.76,headR*.23,unit*.045);ctx.fill();
  ctx.beginPath();ctx.moveTo(cx-headR*.72,headY-headR*.78);ctx.quadraticCurveTo(cx-headR*.68,headY-headR*1.75,cx,headY-headR*1.66);ctx.quadraticCurveTo(cx+headR*.73,headY-headR*1.5,cx+headR*.70,headY-headR*.78);ctx.closePath();ctx.fill();
  ctx.fillStyle="#e9f2f7";ctx.beginPath();ctx.roundRect(cx-headR*.79,headY-headR*.91,headR*1.58,headR*.18,unit*.04);ctx.fill();
  ctx.fillStyle="#f7fbff";ctx.beginPath();ctx.arc(cx,headY-headR*1.66,unit*.075,0,Math.PI*2);ctx.fill();
  // 눈과 볼터치
  ctx.fillStyle="#263c4c";ctx.beginPath();ctx.arc(cx-headR*.34,headY-headR*.12,unit*.027,0,Math.PI*2);ctx.arc(cx+headR*.34,headY-headR*.12,unit*.027,0,Math.PI*2);ctx.fill();
  ctx.fillStyle="rgba(239,139,145,.42)";ctx.beginPath();ctx.ellipse(cx-headR*.57,headY+headR*.13,unit*.065,unit*.035,0,0,Math.PI*2);ctx.ellipse(cx+headR*.57,headY+headR*.13,unit*.065,unit*.035,0,0,Math.PI*2);ctx.fill();
  // 당근 코
  ctx.fillStyle="#ed9845";ctx.beginPath();ctx.moveTo(cx+unit*.015,headY+unit*.005);ctx.quadraticCurveTo(cx+unit*.18,headY+unit*.015,cx+unit*.25,headY+unit*.075);ctx.quadraticCurveTo(cx+unit*.13,headY+unit*.10,cx+unit*.015,headY+unit*.055);ctx.closePath();ctx.fill();
  // 작은 미소
  ctx.strokeStyle="#526b7a";ctx.lineWidth=unit*.018;ctx.beginPath();ctx.arc(cx,headY+headR*.20,headR*.23,.18,Math.PI-.18);ctx.stroke();
  // 단추와 눈송이 브로치
  ctx.fillStyle="#456477";for(let k=0;k<3;k++){ctx.beginPath();ctx.arc(cx+unit*.035,bodyY-unit*(.28-k*.20),unit*.025,0,Math.PI*2);ctx.fill();}
  ctx.fillStyle="#f3d47b";ctx.beginPath();ctx.arc(cx-unit*.22,bodyY+unit*.05,unit*.055,0,Math.PI*2);ctx.fill();
  ctx.restore();
}
if(!reduced)particles.forEach(p=>{p.y+=p.vy*(season==="winter"?1.1:.8);p.x+=p.vx+Math.sin(t*.001+p.a)*.3;p.a+=p.spin;if(p.y>h+20){p.y=-20;p.x=Math.random()*w;}if(p.x<-20)p.x=w+20;if(p.x>w+20)p.x=-20;});}
function loop(t){if(!last||t-last>24){draw(t);last=t;}if(!reduced)raf=requestAnimationFrame(loop);}
function update(){resize();draw(performance.now());}
window.addEventListener("resize",update,{passive:true});window.addEventListener("focus",update);window.addEventListener("storage",e=>{if(e.key===key)update();});document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelAnimationFrame(raf);else if(!reduced){last=0;raf=requestAnimationFrame(loop);}});const observer=new MutationObserver(update);observer.observe(document.body,{attributes:true,attributeFilter:["class"]});update();if(!reduced)raf=requestAnimationFrame(loop);
})();