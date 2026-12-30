(() => {
"use strict";
const canvas=document.getElementById("world"),ctx=canvas.getContext("2d");
const W=960,H=600,T=40,C=24,R=15;
const keys=new Set(), discovered=new Set(), logEl=document.getElementById("log");
const player={x:120,y:450,faceX:0,faceY:-1,step:0,hp:100};
let last=0,modalTarget=null,progress=0;
const points=[
 {id:"sign",x:195,y:440,r:48,tag:"FIELD NOTE 01",title:"유적 안내판",text:"이곳은 오래전 물길을 이용해 거대한 장치를 움직였던 장소야. 수로의 물이 멈춘 뒤 유적 전체가 잠들었다고 해. 북동쪽의 수문 장치와 서쪽의 기록석을 조사해 보자.",done:false},
 {id:"stone",x:690,y:190,r:54,tag:"FIELD NOTE 02",title:"기록석 — 물길의 규칙",text:"기록석에는 세 개의 수문이 순서대로 연결되어 있다는 그림이 남아 있어. 물은 높은 곳에서 낮은 곳으로 흐르며, 각 수문은 앞 단계가 열려야 작동한다고 적혀 있다.",done:false},
 {id:"gate",x:820,y:420,r:60,tag:"SEALED DEVICE",title:"수문 제어 장치",text:"장치의 표시등이 꺼져 있다. 기록석의 규칙을 적용해 제어 장치를 복구해야 할 것 같아. 지금은 작동시킬 수 없으니 다른 단서를 더 찾아보자.",done:false}
];
const obstacles=[
 {x:60,y:80,w:180,h:65,type:"water"},{x:240,y:80,w:80,h:120,type:"water"},{x:320,y:80,w:240,h:55,type:"water"},
 {x:560,y:80,w:90,h:190,type:"water"},{x:650,y:80,w:250,h:65,type:"water"},
 {x:330,y:400,w:220,h:65,type:"water"},{x:550,y:400,w:80,h:120,type:"water"},
 {x:0,y:0,w:960,h:28,type:"wall"},{x:0,y:572,w:960,h:28,type:"wall"},{x:0,y:0,w:28,h:600,type:"wall"},{x:932,y:0,w:28,h:600,type:"wall"},
 {x:380,y:210,w:70,h:70,type:"ruin"},{x:470,y:245,w:90,h:55,type:"ruin"},{x:90,y:180,w:75,h:60,type:"ruin"}
];
const trees=[];for(let i=0;i<34;i++){let x=45+(i*137)%870,y=50+(i*83)%510;if(obstacles.some(o=>x>o.x-30&&x<o.x+o.w+30&&y>o.y-30&&y<o.y+o.h+30))continue;if(points.some(p=>Math.hypot(p.x-x,p.y-y)<70))continue;trees.push({x,y,s:0.8+(i%4)*.12});}
function rectHit(x,y){return obstacles.some(o=>x>o.x-12&&x<o.x+o.w+12&&y>o.y-12&&y<o.y+o.h+12)||trees.some(t=>Math.hypot(x-t.x,y-(t.y+7))<22);}
function roundRect(x,y,w,h,r,fill){ctx.fillStyle=fill;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
function drawTile(x,y,seed){let v=(seed*17+Math.floor(x/40)*13+Math.floor(y/40)*7)%5;ctx.fillStyle=["#4b6849","#506d4c","#476447","#55734f","#4b684d"][v];ctx.fillRect(x,y,40,40);for(let i=0;i<5;i++){let px=x+((seed*19+i*13)%36)+2,py=y+((seed*11+i*17)%36)+2;ctx.fillStyle=i%2?"#a0b87922":"#243d2d35";ctx.fillRect(px,py,2,2);}ctx.strokeStyle="#b2c58a0b";ctx.strokeRect(x+.5,y+.5,39,39);}
function drawWorld(){ctx.clearRect(0,0,W,H);
 for(let y=0;y<H;y+=T)for(let x=0;x<W;x+=T)drawTile(x,y,x+y);
 // worn paths
 ctx.fillStyle="#8d875c";ctx.globalAlpha=.35;ctx.beginPath();ctx.moveTo(0,470);ctx.bezierCurveTo(220,390,270,540,430,480);ctx.bezierCurveTo(580,420,680,490,960,360);ctx.lineTo(960,420);ctx.bezierCurveTo(690,550,580,480,440,540);ctx.bezierCurveTo(260,590,180,450,0,520);ctx.fill();ctx.globalAlpha=1;
 // water channels
 obstacles.filter(o=>o.type==="water").forEach((o,i)=>{ctx.fillStyle="#315e60";ctx.fillRect(o.x,o.y,o.w,o.h);ctx.fillStyle="#4f9290";for(let k=0;k<Math.floor(o.w/35);k++){let xx=o.x+12+k*34;ctx.fillRect(xx,o.y+12+(i%2)*9,18,2);ctx.fillRect(xx+8,o.y+o.h-17,13,2);}ctx.strokeStyle="#a6c4a055";ctx.lineWidth=4;ctx.strokeRect(o.x+2,o.y+2,o.w-4,o.h-4);});
 // old stonework
 obstacles.filter(o=>o.type==="ruin").forEach(o=>{roundRect(o.x,o.y,o.w,o.h,5,"#777b65");ctx.fillStyle="#a3a184";ctx.fillRect(o.x+7,o.y+7,o.w-14,7);ctx.fillStyle="#515b4a";ctx.fillRect(o.x+12,o.y+22,o.w-24,5);});
 // trees behind player
 trees.forEach(t=>drawTree(t));
 // stone markers
 for(let i=0;i<9;i++){let x=300+i*66,y=330+(i%2)*15;ctx.fillStyle="#8a8d73";ctx.fillRect(x,y,18,10);ctx.fillStyle="#b6b79a";ctx.fillRect(x+3,y+2,11,3);}
 // landmarks
 points.forEach(p=>drawPoint(p));
 drawPlayer();
}
function drawTree(t){ctx.save();ctx.translate(t.x,t.y);ctx.scale(t.s,t.s);ctx.fillStyle="#302f25";ctx.fillRect(-5,0,10,25);ctx.fillStyle="#294b35";ctx.beginPath();ctx.arc(0,-9,25,0,Math.PI*2);ctx.fill();ctx.fillStyle="#3f6941";ctx.beginPath();ctx.arc(-8,-19,17,0,Math.PI*2);ctx.fill();ctx.fillStyle="#6e8a4d";ctx.beginPath();ctx.arc(-7,-25,7,0,Math.PI*2);ctx.fill();ctx.restore();}
function drawPoint(p){let active=!p.done;ctx.save();ctx.translate(p.x,p.y);if(active){ctx.globalAlpha=.2+Math.sin(performance.now()/400)*.08;ctx.fillStyle="#e5ce88";ctx.beginPath();ctx.arc(0,0,29,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;}if(p.id==="sign"){ctx.fillStyle="#4c3828";ctx.fillRect(-3,-26,6,43);roundRect(-22,-39,44,24,3,"#9c885e");ctx.fillStyle="#e5d5a4";ctx.fillRect(-14,-32,28,3);ctx.fillRect(-12,-25,24,2);}else if(p.id==="stone"){ctx.fillStyle="#737b68";ctx.fillRect(-20,-29,40,52);ctx.fillStyle="#b1b496";ctx.fillRect(-14,-22,28,3);ctx.fillRect(-14,-12,20,3);ctx.fillRect(-14,-2,25,3);ctx.fillStyle="#3f5742";ctx.fillRect(-6,8,12,8);}else{ctx.fillStyle="#4c5b4b";ctx.fillRect(-27,-22,54,45);ctx.fillStyle="#a4a17b";ctx.fillRect(-21,-17,42,8);ctx.fillStyle="#243b35";ctx.fillRect(-15,-5,30,24);ctx.fillStyle=p.done?"#a8d6a0":"#d4ad62";ctx.beginPath();ctx.arc(0,-10,5,0,Math.PI*2);ctx.fill();}ctx.restore();}
function drawPlayer(){ctx.save();ctx.translate(player.x,player.y);ctx.fillStyle="#1a281e99";ctx.beginPath();ctx.ellipse(0,13,14,7,0,0,Math.PI*2);ctx.fill();ctx.fillStyle="#354f68";ctx.fillRect(-10,-11,20,22);ctx.fillStyle="#c8b18b";ctx.fillRect(-7,-22,14,13);ctx.fillStyle="#d9e0bd";ctx.fillRect(-8,-26,16,6);ctx.fillStyle="#26362d";ctx.fillRect(player.faceX*5-2,-18,4,3);ctx.fillStyle="#a8c58b";ctx.fillRect(-12,8,9,5);ctx.fillRect(3,8,9,5);ctx.restore();}
function nearest(){let best=null,dist=1e9;for(const p of points){let d=Math.hypot(p.x-player.x,p.y-player.y);if(d<p.r&&d<dist){best=p;dist=d;}}return best;}
function addLog(s){let p=document.createElement("p");p.textContent=s;logEl.prepend(p);while(logEl.children.length>4)logEl.lastChild.remove();}
function openPoint(p){modalTarget=p;document.getElementById("modalTag").textContent=p.tag;document.getElementById("modalTitle").textContent=p.title;document.getElementById("modalText").textContent=p.text;document.getElementById("confirm").textContent=p.done?"확인":"기록하기";document.getElementById("modal").classList.add("open");}
function closeModal(){document.getElementById("modal").classList.remove("open");modalTarget=null;}
function interact(){let p=nearest();if(!p)return;if(p.id==="gate"&&(!points.find(x=>x.id==="sign").done||!points.find(x=>x.id==="stone").done)){p.text="수문 제어 장치가 잠겨 있다. 먼저 안내판과 기록석을 조사해 물길의 작동 규칙을 알아내야 해.";openPoint(p);return;}if(!p.done){p.done=true;discovered.add(p.id);progress=Math.min(3,discovered.size);document.getElementById("progress").style.width=(progress/3*100)+"%";document.getElementById("objectiveState").textContent="탐색 지점 "+progress+" / 3 발견";addLog(p.title+" — "+(p.id==="gate"?"수문 제어 장치를 복구했다.":"단서를 기록했다."));if(p.id==="gate"){p.text="두 기록에서 확인한 순서 규칙이 제어 장치와 일치한다. 수문이 천천히 열리며 유적 안쪽으로 이어지는 물길이 드러났다. 다음 구역으로 가는 길이 열렸다.";document.getElementById("progress").style.width="100%";addLog("수문이 열렸다. 첫 번째 구역의 핵심 목표를 달성했다.");}else if(progress===2)addLog("두 단서를 모두 모았다. 이제 수문 제어 장치를 확인하자.");}openPoint(p);}
function move(dt){let x=(keys.has("d")||keys.has("ArrowRight")?1:0)-(keys.has("a")||keys.has("ArrowLeft")?1:0),y=(keys.has("s")||keys.has("ArrowDown")?1:0)-(keys.has("w")||keys.has("ArrowUp")?1:0);if(!x&&!y)return;let n=Math.hypot(x,y);x/=n;y/=n;let speed=keys.has("Shift")?260:155;let nx=player.x+x*speed*dt,ny=player.y+y*speed*dt;if(!rectHit(nx,player.y))player.x=nx;if(!rectHit(player.x,ny))player.y=ny;player.faceX=x||player.faceX;player.faceY=y||player.faceY;player.step+=dt*10;}
function frame(now){let dt=Math.min(.04,(now-last)/1000||0);last=now;move(dt);drawWorld();let p=nearest();document.getElementById("prompt").style.opacity=p?1:.5;document.getElementById("prompt").innerHTML=p?'<kbd>E</kbd> '+p.title:'주변을 탐색해 봐';document.getElementById("coords").textContent="X "+String(Math.floor(player.x/40)).padStart(2,"0")+" · Y "+String(Math.floor(player.y/40)).padStart(2,"0");requestAnimationFrame(frame);}
document.addEventListener("keydown",e=>{if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"," "].includes(e.key))e.preventDefault();if(e.key==="e"||e.key==="E"){if(!document.getElementById("modal").classList.contains("open"))interact();return;}keys.add(e.key.toLowerCase());});
document.addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));window.addEventListener("blur",()=>keys.clear());
document.getElementById("close").addEventListener("click",closeModal);document.getElementById("confirm").addEventListener("click",closeModal);
document.querySelectorAll("[data-move]").forEach(b=>{let k={up:"w",down:"s",left:"a",right:"d"}[b.dataset.move];b.addEventListener("pointerdown",e=>{e.preventDefault();keys.add(k);});for(let ev of ["pointerup","pointercancel","pointerleave"])b.addEventListener(ev,()=>keys.delete(k));});
const map=document.getElementById("map");for(let i=0;i<20;i++){let s=document.createElement("span");if(i===6)s.classList.add("current");map.append(s);}
requestAnimationFrame(frame);
})();