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
function resize(){const r=root.getBoundingClientRect();w=Math.max(1,r.width);h=Math.max(1,r.height);dpr=Math.min(devicePixelRatio||1,1.5);canvas.width=w*dpr;canvas.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);particles=Array.from({length:season==="summer"?0:Math.min(65,Math.round(w/18))},()=>({x:Math.random()*w,y:Math.random()*h,size:season==="winter"?2+Math.random()*3:5+Math.random()*7,vy:.4+Math.random(),vx:(Math.random()-.5)*.7,a:Math.random()*6.28,spin:(Math.random()-.5)*.03}));}
function leaf(p,color){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,-p.size);ctx.quadraticCurveTo(p.size,-p.size*.3,p.size*.4,p.size*.7);ctx.quadraticCurveTo(0,p.size,-p.size*.4,p.size*.7);ctx.quadraticCurveTo(-p.size,-p.size*.3,0,-p.size);ctx.fill();ctx.restore();}
function tree(x,dir){ctx.save();ctx.globalAlpha=.22;ctx.strokeStyle="#758e69";ctx.lineWidth=Math.max(8,w*.012);ctx.lineCap="round";ctx.beginPath();ctx.moveTo(x,h+12);ctx.bezierCurveTo(x+dir*24,h*.65,x-dir*22,h*.35,x+dir*10,0);ctx.stroke();for(let i=0;i<12;i++){ctx.fillStyle=i%3===0?"#e8b4c8":"#a9c99b";ctx.beginPath();ctx.ellipse(x+dir*Math.sin(i*1.5)*w*.065,h*(.08+i*.068),w*.04,h*.035,i*.25,0,Math.PI*2);ctx.fill();}ctx.restore();}
function draw(t){if(read().seasonalTheme===false||!document.body.classList.contains("logged-in-home")){root.classList.remove("active");ctx.clearRect(0,0,w,h);return;}root.classList.add("active");ctx.clearRect(0,0,w,h);
if(season==="spring"){tree(w*.025,1);tree(w*.975,-1);particles.forEach((p,i)=>leaf(p,["#f2b8ce","#f7d9e4","#d2e8c5"][i%3]));}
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
if(season==="autumn")particles.forEach((p,i)=>leaf(p,["#d97732","#e5a13b","#b94e2c","#d3b44c"][i%4]));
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