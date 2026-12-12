(() => {
"use strict";
const root=document.getElementById("seasonalBackdrop");if(!root)return;
const canvas=document.createElement("canvas");canvas.className="seasonal-canvas";root.appendChild(canvas);
const ctx=canvas.getContext("2d");if(!ctx)return;
const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
// 태양 황경으로 24절기 기준 계절을 판정합니다. 입춘 315°, 입하 45°, 입추 135°, 입동 225°.
function getSolarLongitude(date){
 const jd=date.getTime()/86400000+2440587.5,T=(jd-2451545)/36525;
 const L0=(280.46646+T*(36000.76983+T*.0003032))%360;
 const M=(357.52911+T*(35999.05029-.0001537*T))*Math.PI/180;
 const C=(1.914602-T*(.004817+.000014*T))*Math.sin(M)+(.019993-.000101*T)*Math.sin(2*M)+.000289*Math.sin(3*M);
 const omega=(125.04-1934.136*T)*Math.PI/180;
 return ((L0+C-.00569-.00478*Math.sin(omega))%360+360)%360;
}
function getCurrentSeason(date=new Date()){
 const lon=getSolarLongitude(date);
 if(lon>=315||lon<45)return "spring";
 if(lon>=45&&lon<135)return "summer";
 if(lon>=135&&lon<225)return "autumn";
 return "winter";
}
let season=getCurrentSeason();
const seasonNames={spring:"봄",summer:"여름",autumn:"가을",winter:"겨울"};
// 개발자 콘솔 테스트: s.c(1)=봄, 2=여름, 3=가을, 4=겨울.
function setSeasonForTest(number){
 const selected=["spring","summer","autumn","winter"][Number(number)-1];
 if(!selected){console.warn("[season] 사용법: seasonTest(1~4) 또는 s.c(1~4)");return false;}
 season=selected;
 update();
 console.info("[season] 테스트 계절 적용:",seasonNames[season],"(새로고침하면 절기 기준으로 복귀)");
 return season;
}
window.seasonTest=setSeasonForTest;
window.s=window.s||{};
window.s.c=setSeasonForTest;
console.info("[season] 테스트 명령 준비 완료: seasonTest(1~4) 또는 s.c(1~4)");
const key="coding_with_ramen_settings";let w=0,h=0,dpr=1,raf=0,last=0,particles=[];
const style=document.createElement("style");style.textContent=`.seasonal-backdrop{position:fixed;inset:84px 0 0;z-index:0;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .65s ease}body.logged-in-home .seasonal-backdrop.active,body.settings-page .seasonal-backdrop.active{opacity:1}.seasonal-canvas{width:100%;height:100%;display:block}body.logged-in-home{background:var(--bg-color)}body.dark-mode.logged-in-home{background:var(--bg-color)}body.logged-in-home #managedMainSections{background:transparent}body.settings-page .seasonal-backdrop{inset:72px 0 0}body.settings-page header{position:relative;z-index:2;background:color-mix(in srgb,var(--card) 78%,transparent);backdrop-filter:blur(14px)}body.settings-page main{position:relative;z-index:1}body.settings-page .panel{background:color-mix(in srgb,var(--card) 78%,transparent);backdrop-filter:blur(12px);box-shadow:0 10px 30px rgba(0,0,0,.06)}@media(max-width:700px){.seasonal-backdrop{inset:76px 0 0}body.settings-page .seasonal-backdrop{inset:64px 0 0}}@media(prefers-reduced-motion:reduce){.seasonal-backdrop{transition:none}}`;document.head.appendChild(style);
function read(){try{return JSON.parse(localStorage.getItem(key)||"{}")}catch{return {}}}
function resize(){const r=root.getBoundingClientRect();w=Math.max(1,r.width);h=Math.max(1,r.height);dpr=Math.min(devicePixelRatio||1,1.25);canvas.width=w*dpr;canvas.height=h*dpr;ctx.setTransform(dpr,0,0,dpr,0,0);if(season==="spring")buildSpringScene();if(season==="autumn")buildAutumnScene();if(season==="winter"){buildWinterScene();if(!winterFlakes.length)winterFlakes=Array.from({length:240},()=>winterFlake(true));}particles=Array.from({length:season==="summer"||season==="winter"?0:season==="spring"?Math.min(6,Math.max(4,Math.round(w/300))):Math.min(18,Math.max(12,Math.round(w/95)))},()=>({x:Math.random()*w,y:Math.random()*h,size:season==="spring"?5+Math.random()*3:season==="autumn"?(6+Math.random()*3)*autumnScale:5+Math.random()*7,vy:season==="spring"?.18+Math.random()*.22:season==="autumn"?( .22+Math.random()*.3)*autumnScale:.4+Math.random(),vx:season==="spring"?(Math.random()-.5)*.035:season==="autumn"?(Math.random()-.5)*.12:(Math.random()-.5)*.7,a:Math.random()*6.28,phase:Math.random()*6.28,spin:(Math.random()-.5)*.006}));}

const winterScene=document.createElement("canvas");
let winterFlakes=[];
function winterScallop(g,x1,y1,x2,y2,n,a){
  for(let k=0;k<n;k++){const t1=k/n,t2=(k+1)/n,mx=x1+(x2-x1)*(t1+t2)/2,my=y1+(y2-y1)*(t1+t2)/2+a;g.quadraticCurveTo(mx,my,x1+(x2-x1)*t2,y1+(y2-y1)*t2);}
}
function winterFir(g,cx,topY,baseY,hw){
  const T=7,Hh=baseY-topY;
  for(let i=T-1;i>=0;i--){
    const ty=topY+Hh*(i/T)*.82,by=topY+Hh*((i+2.2)/T)*.82,wid=hw*(.35+.65*(i+1)/T),th=by-ty,sk=by-th*.12;
    g.fillStyle=i%2?"#2b5a4b":"#24503f";g.beginPath();g.moveTo(cx,ty);g.lineTo(cx+wid,sk);winterScallop(g,cx+wid,sk,cx-wid,sk,6,th*.1);g.closePath();g.fill();
    g.fillStyle="#3d7a66";g.beginPath();g.moveTo(cx,ty);g.lineTo(cx+wid*.95,sk-th*.02);g.lineTo(cx+wid*.25,sk-th*.02);g.closePath();g.fill();
    g.fillStyle="#f5f9ff";const sy=ty+th*.3;g.beginPath();g.moveTo(cx,ty-th*.02);g.lineTo(cx+wid*.3,sy);winterScallop(g,cx+wid*.3,sy,cx-wid*.3,sy,4,th*.07);g.closePath();g.fill();
  }
}
function winterSnowman(g,x,gy,R){
  const rb=R,rh=R*.74,cy1=gy-rb*.95,cy2=cy1-rb*.8-rh*.75;
  const ball=(cx,cy,r)=>{const gr=g.createRadialGradient(cx-r*.35,cy-r*.4,r*.1,cx,cy,r);gr.addColorStop(0,"#fff");gr.addColorStop(1,"#d3e0ec");g.fillStyle=gr;g.beginPath();g.arc(cx,cy,r,0,Math.PI*2);g.fill();};
  g.fillStyle="rgba(60,85,115,.18)";g.beginPath();g.ellipse(x+rb*.15,gy,rb*1.5,rb*.2,0,0,Math.PI*2);g.fill();
  g.strokeStyle="#7a5240";g.lineCap="round";g.lineWidth=Math.max(2,rb*.09);
  for(const side of [-1,1]){g.beginPath();g.moveTo(x+side*rb*.8,cy1-rb*.1);g.lineTo(x+side*rb*1.6,cy1-rb*.55);g.stroke();g.fillStyle="#e0433b";g.beginPath();g.arc(x+side*rb*1.62,cy1-rb*.6,rb*.17,0,Math.PI*2);g.fill();}
  ball(x,cy1,rb);g.fillStyle="#2a2f3a";for(const dy of [-.3,.05,.4]){g.beginPath();g.arc(x,cy1+rb*dy,rb*.07,0,Math.PI*2);g.fill();}
  ball(x,cy2,rh);g.fillStyle="rgba(255,120,140,.45)";
  for(const side of [-1,1]){g.beginPath();g.ellipse(x+side*rh*.5,cy2+rh*.2,rh*.2,rh*.13,0,0,Math.PI*2);g.fill();}
  g.fillStyle="#2a2f3a";for(const side of [-1,1]){g.beginPath();g.ellipse(x+side*rh*.32,cy2-rh*.08,rh*.1,rh*.13,0,0,Math.PI*2);g.fill();g.fillStyle="#fff";g.beginPath();g.arc(x+side*rh*.32-rh*.03,cy2-rh*.12,rh*.04,0,Math.PI*2);g.fill();g.fillStyle="#2a2f3a";}
  g.fillStyle="#f08a2b";g.beginPath();g.moveTo(x-rh*.04,cy2+rh*.06);g.lineTo(x+rh*.42,cy2+rh*.14);g.lineTo(x-rh*.04,cy2+rh*.17);g.closePath();g.fill();
  g.strokeStyle="#2a2f3a";g.lineWidth=Math.max(1.5,rh*.05);g.beginPath();g.arc(x,cy2+rh*.1,rh*.3,.2*Math.PI,.8*Math.PI);g.stroke();
  g.strokeStyle="#e0433b";g.lineWidth=rh*.3;g.beginPath();g.moveTo(x-rh*.75,cy2+rh*.72);g.quadraticCurveTo(x,cy2+rh*.98,x+rh*.75,cy2+rh*.72);g.stroke();g.beginPath();g.moveTo(x+rh*.45,cy2+rh*.9);g.lineTo(x+rh*.6,cy2+rh*1.7);g.stroke();
  g.fillStyle="#2f6f8f";g.beginPath();g.ellipse(x,cy2-rh*.45,rh*.82,rh*.9,0,Math.PI,2*Math.PI);g.fill();g.fillStyle="#f4efe6";g.fillRect(x-rh*.82,cy2-rh*.62,rh*1.64,rh*.1);g.fillStyle="#245a74";g.fillRect(x-rh*.9,cy2-rh*.5,rh*1.8,rh*.24);g.fillStyle="#fff";g.beginPath();g.arc(x,cy2-rh*1.36,rh*.22,0,Math.PI*2);g.fill();
}
function buildWinterScene(){
  winterScene.width=w*dpr;winterScene.height=h*dpr;const g=winterScene.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);
  const sky=g.createLinearGradient(0,0,0,h);sky.addColorStop(0,"#a9c4dd");sky.addColorStop(.6,"#d6e4f1");sky.addColorStop(1,"#eef4fa");g.fillStyle=sky;g.fillRect(0,0,w,h);
  const glow=g.createRadialGradient(w*.8,h*.05,0,w*.8,h*.05,h*.7);glow.addColorStop(0,"rgba(255,255,255,.55)");glow.addColorStop(1,"rgba(255,255,255,0)");g.fillStyle=glow;g.fillRect(0,0,w,h);
  const ground=g.createLinearGradient(0,h*.84,0,h);ground.addColorStop(0,"#fff");ground.addColorStop(1,"#e3ecf5");g.fillStyle=ground;g.beginPath();g.moveTo(0,h);g.lineTo(0,h*.9);g.quadraticCurveTo(w*.5,h*.84,w,h*.92);g.lineTo(w,h);g.closePath();g.fill();
  g.fillStyle="#5e4a40";g.beginPath();g.moveTo(w*.12-w*.02,h*.76);g.lineTo(w*.12+w*.02,h*.76);g.lineTo(w*.12+w*.03,h+2);g.lineTo(w*.12-w*.03,h+2);g.closePath();g.fill();
  g.save();g.translate(0,h*.065);winterFir(g,w*.12,h*.05,h*.86,w*.15);g.restore();
  winterSnowman(g,w*.86,h*.95,h*.095);
}
function winterFlake(anywhere){
  const scale=h/1080;
  return {x:Math.random()*w,y:anywhere?Math.random()*h:(-40+Math.random()*35)*scale,r:(1.2+Math.random()*2.8)*scale,vy:(40+Math.random()*50)*scale,phase:Math.random()*6.3,sw:(15+Math.random()*25)*scale,a:.5+Math.random()*.45};
}

const springScene=document.createElement("canvas");
let springSeed=11;
function sr(a,b){springSeed=(springSeed*16807)%2147483647;return a+(springSeed/2147483647)*(b-a);}
const springPinks=["#ffd3df","#ffbfd0","#ffe4ec","#ffcadb","#f9a9c0"],springDeep=["#f29ab5","#f7b3c8","#eb88a6"];
function petalShape(g,size){g.beginPath();g.moveTo(0,0);g.bezierCurveTo(size*.62,-size*.2,size*.74,-size*.95,0,-size);g.bezierCurveTo(-size*.74,-size*.95,-size*.62,-size*.2,0,0);g.closePath();}
function blossom(g,x,y,r,color){g.save();g.translate(x,y);g.fillStyle=color;for(let i=0;i<5;i++){g.save();g.rotate(i*Math.PI*2/5+sr(-.2,.2));petalShape(g,r);g.fill();g.restore();}g.fillStyle="rgba(214,80,120,.35)";g.beginPath();g.arc(0,0,r*.16,0,Math.PI*2);g.fill();g.restore();}
function blossomCloud(g,x,y,r,scale){const n1=Math.max(2,Math.round(r*r/620)+2);for(let i=0;i<n1;i++){const a=sr(0,6.3),d=Math.sqrt(sr(0,1))*r*.72;g.fillStyle=springDeep[(sr(0,3))|0];g.beginPath();g.arc(x+Math.cos(a)*d,y+Math.sin(a)*d*.7,r*sr(.16,.24),0,Math.PI*2);g.fill();}const n2=Math.max(3,Math.round(r*r/300)+3);for(let i=0;i<n2;i++){const a=sr(0,6.3),d=Math.sqrt(sr(0,1))*r*.9;blossom(g,x+Math.cos(a)*d,y+Math.sin(a)*d*.7,sr(9,13)*scale,springPinks[(sr(0,5))|0]);}}
function springLimb(g,x0,y0,cx,cy,x1,y1,w0,w1){const N=12,L=[],R=[];for(let i=0;i<=N;i++){const t=i/N,u=1-t,px=u*u*x0+2*u*t*cx+t*t*x1,py=u*u*y0+2*u*t*cy+t*t*y1,dx=2*u*(cx-x0)+2*t*(x1-cx),dy=2*u*(cy-y0)+2*t*(y1-cy),m=Math.hypot(dx,dy)||1,nx=-dy/m,ny=dx/m,ww=(w0+(w1-w0)*t)/2;L.push([px+nx*ww,py+ny*ww]);R.push([px-nx*ww,py-ny*ww]);}g.fillStyle="#6b4a3d";g.beginPath();L.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));for(let i=R.length-1;i>=0;i--)g.lineTo(R[i][0],R[i][1]);g.closePath();g.fill();}
function springBranch(g,x0,y0,angle,len,width,depth,scale){const x1=x0+Math.sin(angle)*len,y1=y0-Math.cos(angle)*len;springLimb(g,x0,y0,(x0+x1)/2+sr(-.05,.05)*len,(y0+y1)/2,x1,y1,width,width*.7);if(depth<=0){blossomCloud(g,x1,y1,len*.9,scale);return;}for(let i=0;i<3;i++)springBranch(g,x1,y1,angle+(i-1)*sr(.5,.7),len*sr(.6,.7),width*.7,depth-1,scale);}
function springCanopy(g,cx,cy,rx,ry,scale){
  // 둥글고 풍성한 벚꽃 수관으로 나무 실루엣을 분명하게 표현
  for(let i=0;i<26;i++){
    const a=sr(0,Math.PI*2),d=Math.sqrt(sr(.08,1));
    const x=cx+Math.cos(a)*rx*d,y=cy+Math.sin(a)*ry*d,r=sr(24,43)*scale;
    const grad=g.createRadialGradient(x-r*.25,y-r*.3,r*.08,x,y,r);
    grad.addColorStop(0,"#ffe8ef");grad.addColorStop(.72,springPinks[i%springPinks.length]);grad.addColorStop(1,"#eda0b8");
    g.fillStyle=grad;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill();
  }
  for(let i=0;i<52;i++){
    const a=sr(0,Math.PI*2),d=Math.sqrt(sr(.05,1));
    blossom(g,cx+Math.cos(a)*rx*d,cy+Math.sin(a)*ry*d,sr(5.5,8)*scale,springPinks[i%springPinks.length]);
  }
}
function springTree(g,side,scale){
  g.save();if(side==="right"){g.translate(w,0);g.scale(-1,1);}
  const baseX=w*.025,baseY=h*1.08;
  g.lineCap="round";g.lineJoin="round";g.strokeStyle="#76513f";g.lineWidth=30*scale;
  g.beginPath();g.moveTo(baseX,baseY);g.bezierCurveTo(w*.055,h*.83,w*.105,h*.60,w*.205,h*.34);g.stroke();
  const limbs=[
    [w*.09,h*.72,w*.18,h*.57,w*.29,h*.48,17],
    [w*.13,h*.60,w*.12,h*.43,w*.15,h*.28,13],
    [w*.17,h*.49,w*.27,h*.39,w*.34,h*.30,11],
    [w*.20,h*.37,w*.25,h*.23,w*.31,h*.18,8],
    [w*.105,h*.64,w*.055,h*.48,w*.065,h*.34,9]
  ];
  for(const [x0,y0,cx,cy,x1,y1,lw] of limbs){g.lineWidth=lw*scale;g.beginPath();g.moveTo(x0,y0);g.quadraticCurveTo(cx,cy,x1,y1);g.stroke();}
  springSeed=side==="right"?29:11;
  springCanopy(g,w*.20,h*.30,w*.205,h*.205,scale);
  springCanopy(g,w*.075,h*.38,w*.115,h*.15,scale);
  springCanopy(g,w*.32,h*.39,w*.105,h*.13,scale);
  springCanopy(g,w*.15,h*.17,w*.105,h*.11,scale);
  g.restore();
}
function buildSpringScene(){
  springScene.width=Math.round(w*dpr);springScene.height=Math.round(h*dpr);
  const g=springScene.getContext("2d");g.setTransform(dpr,0,0,dpr,0,0);
  const sky=g.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,"#d9eeff");sky.addColorStop(.6,"#f2f9ff");sky.addColorStop(1,"#fff3f7");
  g.fillStyle=sky;g.fillRect(0,0,w,h);
  const sun=g.createRadialGradient(w*.5,0,0,w*.5,0,h*.8);
  sun.addColorStop(0,"rgba(255,255,255,.95)");sun.addColorStop(1,"rgba(255,255,255,0)");
  g.fillStyle=sun;g.fillRect(0,0,w,h);
  const scale=Math.min(h/900,w/1100);
  springTree(g,"left",scale);springTree(g,"right",scale);
}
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
function drawAutumnLeaf(p,i){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a);ctx.scale(Math.cos(p.phase),1);ctx.fillStyle=autumnGolds[i%autumnGolds.length];ctx.globalAlpha=.52;ginkgo(ctx,p.size);ctx.fill();ctx.restore();}
function drawSpringPetal(p,i,t){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.a+Math.sin(t*.001+p.phase)*.35);ctx.scale(1,.35+.65*Math.abs(Math.cos(t*.0015+p.phase)));ctx.fillStyle=springPinks[i%springPinks.length];ctx.globalAlpha=.48;petalShape(ctx,p.size);ctx.fill();ctx.restore();}
function draw(t){if(!animationEnabled){root.classList.remove("active");ctx.clearRect(0,0,w,h);return;}root.classList.add("active");ctx.clearRect(0,0,w,h);
if(season==="spring"){ctx.drawImage(springScene,0,0,w,h);particles.forEach((p,i)=>drawSpringPetal(p,i,t));}
if(season==="summer"){
 // Canva에서 만든 해변 장면을 참고한 모래사장·파도 애니메이션
 const sand=ctx.createLinearGradient(0,0,w,h*.58);sand.addColorStop(0,"#f7ebc9");sand.addColorStop(1,"#eed7a3");ctx.fillStyle=sand;ctx.fillRect(0,0,w,h);
 for(let i=0;i<Math.min(260,Math.round(w*h/3800));i++){const x=(i*127.7)%w,y=(i*71.3)%h;ctx.fillStyle=i%2?"rgba(160,120,60,.12)":"rgba(255,255,240,.24)";ctx.beginPath();ctx.arc(x,y,(i%3+.6)*.55,0,Math.PI*2);ctx.fill();}
 const shoreY=x=>h*(.43+.045*Math.sin(t*.00022))+(26*Math.sin(x*.0045+t*.0003)+12*Math.sin(x*.013-t*.0005)+5*Math.sin(x*.031+t*.0009))*Math.max(1,h/1080);
 const pts=[];for(let x=0;x<=w+12;x+=12)pts.push([x,shoreY(x)]);
 ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y-5):ctx.moveTo(x,y-5));for(let i=pts.length-1;i>=0;i--)ctx.lineTo(pts[i][0],pts[i][1]);ctx.closePath();ctx.fillStyle="rgba(176,134,80,.28)";ctx.fill();
 ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.closePath();
 const sea=ctx.createLinearGradient(0,h*.38,0,h);sea.addColorStop(0,"#9ce6dc");sea.addColorStop(.3,"#4cc2c8");sea.addColorStop(.7,"#2a8fbf");sea.addColorStop(1,"#1d6d9e");ctx.fillStyle=sea;ctx.fill();
 for(let i=1;i<=4;i++){const f=i/5.5;ctx.beginPath();pts.forEach(([x,y],k)=>{const yy=y+(h-y)*f+6*Math.max(1,h/1080)*Math.sin(x*.02-t*.0012+i*1.7);k?ctx.lineTo(x,yy):ctx.moveTo(x,yy)});ctx.strokeStyle="rgba(255,255,255,.16)";ctx.lineWidth=3;ctx.stroke();}
 const foam= x=>Math.pow(Math.max(0,Math.sin(x*.0048-t*.0006)),2);ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y-3-28*foam(x)):ctx.moveTo(x,y-3-28*foam(x)));for(let i=pts.length-1;i>=0;i--)ctx.lineTo(pts[i][0],pts[i][1]+4);ctx.closePath();ctx.fillStyle="rgba(255,255,255,.9)";ctx.fill();
 ctx.beginPath();pts.forEach(([x,y],i)=>{const yy=y+90+18*Math.sin(x*.009+t*.0008);i?ctx.lineTo(x,yy):ctx.moveTo(x,yy)});ctx.strokeStyle="rgba(255,255,255,.32)";ctx.lineWidth=3;ctx.stroke();
 ctx.fillStyle="#fff";for(let i=0;i<42;i++){const x=(i*137.3)%w,y=h*.52+((i*83.7)%Math.max(1,h*.46));if(y<shoreY(x)+12)continue;const a=Math.pow(Math.max(0,Math.sin(t*.0015*(.6+(i%5)*.3)+i*1.71)),6);if(a<.03)continue;ctx.globalAlpha=a*.85;ctx.beginPath();ctx.arc(x,y,1+(i%4)*.45,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;
 }
if(season==="autumn"){ctx.fillStyle="#ffe3b3";ctx.fillRect(0,0,w,h);const upperGlow=ctx.createRadialGradient(w*.5,Math.max(0,autumnTop*.35),0,w*.5,Math.max(0,autumnTop*.35),Math.max(w,autumnTop));upperGlow.addColorStop(0,"rgba(255,250,235,.55)");upperGlow.addColorStop(1,"rgba(255,250,235,0)");ctx.fillStyle=upperGlow;ctx.fillRect(0,0,w,autumnTop);ctx.drawImage(autumnScene,0,autumnTop,w,autumnBaseH);particles.forEach((p,i)=>drawAutumnLeaf(p,i));}
if(season==="winter"){
  ctx.drawImage(winterScene,0,0,w,h);
  if(!reduced){
    winterFlakes.forEach(f=>{
      f.y+=f.vy*(t?1:0)/60;
      f.x+=(Math.sin(t*.0006+f.phase)*f.sw+6*(h/1080))/60;
      if(f.y>h+10)Object.assign(f,winterFlake(false));
      if(f.x>w+20)f.x=-20;
      ctx.globalAlpha=f.a;ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(f.x,f.y,f.r,0,Math.PI*2);ctx.fill();
    });
    ctx.globalAlpha=1;
  }else{
    winterFlakes.forEach(f=>{ctx.globalAlpha=f.a;ctx.fillStyle="#fff";ctx.beginPath();ctx.arc(f.x,f.y,f.r,0,Math.PI*2);ctx.fill();});
    ctx.globalAlpha=1;
  }
}
if(!reduced)particles.forEach(p=>{p.y+=p.vy*(season==="winter"?1.1:.8);p.x+=p.vx+Math.sin(t*.00055+p.a)*.09;p.a+=p.spin;if(p.y>h+20){p.y=-20;p.x=Math.random()*w;}if(p.x<-20)p.x=w+20;if(p.x>w+20)p.x=-20;});}
let animationEnabled=false;
function loop(t){raf=0;if(!animationEnabled||document.hidden||reduced)return;if(!last||t-last>=32){draw(t);last=t;}raf=requestAnimationFrame(loop);}
function syncAnimation(){if(!animationEnabled||document.hidden||reduced){if(raf)cancelAnimationFrame(raf);raf=0;return;}if(!raf){last=0;raf=requestAnimationFrame(loop);}}
function update(){resize();const seasonalPage=document.body.classList.contains("logged-in-home")||document.body.classList.contains("settings-page");animationEnabled=read().seasonalTheme!==false&&seasonalPage;draw(performance.now());syncAnimation();}
window.addEventListener("resize",update,{passive:true});window.addEventListener("focus",update);window.addEventListener("storage",e=>{if(e.key===key)update();});document.addEventListener("visibilitychange",()=>{if(document.hidden){if(raf)cancelAnimationFrame(raf);raf=0;}else update();});const observer=new MutationObserver(update);observer.observe(document.body,{attributes:true,attributeFilter:["class"]});update();
})();