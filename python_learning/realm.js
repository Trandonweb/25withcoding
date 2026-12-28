import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/10.7.0/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.0/firebase-auth.js";
import { getStudentId } from "/firebase-session.js";

// 인증 초기화는 이 모듈 한 곳에서만 수행하고 기존 브라우저 세션을 복원한다.
const firebaseConfig = {
  apiKey: "AIzaSyBgOAO72ArbW8dO7OSYsTVEQtRHT049U20",
  authDomain: "points2026-f5e50.firebaseapp.com",
  projectId: "points2026-f5e50",
  storageBucket: "points2026-f5e50.firebasestorage.app",
  messagingSenderId: "248724251417",
  appId: "1:248724251417:web:02d85cdc4addac98069b88"
};
const app = getApps().some(item => item.name === "[DEFAULT]") ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);
const authLoading = document.getElementById("authLoading");
let authUser;
try {
  authUser = await new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    const timeout = setTimeout(() => {
      unsubscribe();
      reject(new Error("Firebase 로그인 상태 확인 시간 초과"));
    }, 12000);
    unsubscribe = onAuthStateChanged(auth, user => {
      clearTimeout(timeout);
      unsubscribe();
      resolve(user);
    }, error => {
      clearTimeout(timeout);
      unsubscribe();
      reject(error);
    });
  });
} catch (error) {
  if (authLoading) authLoading.textContent = "로그인 상태 확인 실패: " + String(error?.message || error);
  throw error;
}
const studentId = getStudentId(authUser);
if (!studentId) {
  location.replace("/signin?redirect=%2Fpython_learning");
  await new Promise(() => {});
}
const studentLabel = document.getElementById("studentLabel");
const appRoot = document.getElementById("app");
if (studentLabel) studentLabel.textContent = studentId + " 학생";
if (appRoot) appRoot.hidden = false;
if (authLoading) authLoading.hidden = true;

const $ = (id) => document.getElementById(id);
const canvas = $("realmCanvas");
const ctx = canvas && canvas.getContext("2d");
if (!canvas || !ctx) throw new Error("게임 화면의 캔버스를 찾을 수 없습니다.");
const SAVE_KEY = "pythonRealmV2:" + studentId;
const defaults = {
  gold: 0, xp: 0, hp: 100, maxHp: 100, attack: 28, defense: 0, goldBonus: 0, xpBonus: 0,
  wins: 0, fails: 0, items: [], weapon: "blade", adaptive: { choice: 1, fix: 1, coding: 1 },
  stats: { quests: 0, grade1: 0, grade2: 0, grade3: 0, grade4: 0 }
};
const curriculum = [
  { id:"variables", label:"변수", sub:"값 저장", keys:["변수","대입"] },
  { id:"print", label:"print()", sub:"출력", keys:["출력","print","문장"] },
  { id:"input", label:"input()", sub:"입력", keys:["input","입력","f-string","이름표"] },
  { id:"types", label:"자료형", sub:"형 변환", keys:["자료형","정수","실수","int","float","type"] },
  { id:"operators", label:"연산자", sub:"계산", keys:["연산","사칙","나머지","합계"] },
  { id:"if", label:"if", sub:"조건문", keys:["조건","if","짝수","홀수","학점"] },
  { id:"while", label:"while", sub:"반복 ①", keys:["while","반복","break","카운트다운"] },
  { id:"random", label:"random", sub:"난수", keys:["random","랜덤","가위","숫자 맞히기"] },
  { id:"for", label:"for/range", sub:"반복 ②", keys:["for","range","중첩 반복"] },
  { id:"list", label:"리스트", sub:"목록", keys:["리스트","인덱스","list","배열"] },
  { id:"builtins", label:"내장 함수·모듈", sub:"len · split", keys:["함수","모듈","len","split","sum","max","min","datetime","math","time"] },
  { id:"custom", label:"사용자 함수", sub:"def · return", keys:["사용자","def","return","계산기"] }
];
let curriculumDone = [];
function curriculumIndex(challenge) {
  const source = [challenge.title, challenge.prompt, challenge.starter].join(" ").toLowerCase();
  for (let i = 0; i < curriculum.length; i++) {
    if (curriculum[i].keys.some((key) => source.includes(key.toLowerCase()))) return i;
  }
  return 0;
}
function renderCurriculum(activeIndex) {
  const root = $("rCurriculumTrack");
  if (!root) return;
  root.innerHTML = curriculum.map((topic, index) => {
    const done = curriculumDone.includes(topic.id);
    const active = index === activeIndex;
    return '<div class="r-curriculum-node ' + (done ? "done " : "") + (active ? "current" : "") + '"><b>' + escapeHTML(topic.label) + '</b><small>' + escapeHTML(topic.sub) + '</small></div>';
  }).join("");
  $("rCurriculumProgress").textContent = curriculumDone.length + " / " + curriculum.length + " 개념";
  const active = root.children[activeIndex];
  if (active) active.scrollIntoView({ block:"nearest", inline:"center", behavior:"smooth" });
}
let save = { ...defaults };
try {
  const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "{}");
  save = { ...defaults, ...raw, adaptive: { ...defaults.adaptive, ...(raw.adaptive || {}) }, stats: { ...defaults.stats, ...(raw.stats || {}) } };
  curriculumDone = Array.isArray(raw.curriculumDone) ? raw.curriculumDone : [];
} catch {}
const weapons = [
  { id:"blade", name:"에너지 블레이드", icon:"⚔", desc:"빠른 근접 베기", cooldown:.34, range:105, multiplier:1, kind:"melee" },
  { id:"bow", name:"코드 보우", icon:"➶", desc:"먼 거리 단일 사격", cooldown:.62, range:520, multiplier:1.35, kind:"arrow" },
  { id:"staff", name:"연산 스태프", icon:"✧", desc:"관통하는 에너지 구체", cooldown:.78, range:600, multiplier:1.15, kind:"orb" },
  { id:"hammer", name:"픽셀 해머", icon:"⚒", desc:"느리지만 강력한 범위 충격", cooldown:.9, range:145, multiplier:2.15, kind:"slam" }
];
const modes = [
  { id: "rift", name: "균열 토벌", icon: "⚔", desc: "균열에서 몰려오는 적을 정리한다.", goal: "적 4마리 격퇴", color: "#ff8c68" },
  { id: "explore", name: "유적 탐사", icon: "🧭", desc: "고대 유적에 흩어진 룬을 회수한다.", goal: "룬 4개 회수", color: "#65d8f2" },
  { id: "forge", name: "대장간 의뢰", icon: "⚒", desc: "광맥에서 재료를 모아 보급품을 확보한다.", goal: "광석 5개 채집", color: "#f2c36b" },
  { id: "boss", name: "균열 보스전", icon: "♜", desc: "강력한 수문장을 쓰러뜨리고 전리품을 노린다.", goal: "수문장 격파", color: "#c18bff" }
];
let selectedMode = "rift";
let gameState = "select";
let player = { x: 500, y: 370, hp: 100, attack: 28, defense: 0, face: 1, attackCd: 0, dashCd: 0, inv: 0, anim: 0 };
let enemies = [];
let pickups = [];
let particles = [];
let projectiles = [];
let currentWeapon = save.weapon || "blade";
let questTier = 0;
let questProgress = 0;
let questTarget = 4;
let lastTime = 0;
let keys = {};
let attackPulse = 0;
let pyodidePromise = null;
let codeEditor = null;
let currentChallenge = null;
let candidates = [];
let selectedCandidate = null;
let pendingCandidateSlot = null;
let lootFallback = false;
let attemptLeft = 3;
let hintsUsed = 0;
let hintLimit = 0;
let lootRound = 0;
let challengeBusy = false;
let challengeLocked = false;
let toastTimer = null;

function persist() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  renderHUD();
}
function renderHUD() {
  $("rGold").textContent = save.gold.toLocaleString() + " G";
  $("rXp").textContent = save.xp.toLocaleString() + " XP";
  $("rWins").textContent = save.stats.quests + "회";
  $("rRank").textContent = save.stats.grade1 + "회";
  $("rWeaponName").textContent = (weapons.find((w) => w.id === currentWeapon) || weapons[0]).name;
  $("rRoadTier").textContent = "티어 " + Math.min(13, Math.floor(save.stats.quests / 2) + 1);
  $("rRoadProgress").textContent = (save.stats.quests % 2) + " / 2 의뢰 완료 · 다음 티어까지 " + (2 - save.stats.quests % 2) + "회";
  $("rRoadFill").style.width = ((save.stats.quests % 2) / 2 * 100) + "%";
  $("rAtk").textContent = String(save.attack);
  $("rDef").textContent = String(save.defense);
  $("rGoldBonus").textContent = "+" + save.goldBonus + "%";
  $("rXpBonus").textContent = "+" + save.xpBonus + "%";
  $("rRecord").textContent = "성공 " + save.wins + " · 실패 " + save.fails;
  $("rBag").innerHTML = save.items.length ? save.items.slice(-5).reverse().map((it) =>
    '<div class="r-bag-item"><span class="r-item-icon">' + it.icon + '</span><span><b>' + escapeHTML(it.name) + '</b><small>' + escapeHTML(it.effect) + '</small></span></div>'
  ).join("") : '<div class="r-empty">아직 획득한 전리품이 없어.</div>';
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function toast(message) {
  const el = $("rToast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}
function renderWeapons() {
  const root = $("rWeapons");
  if (!root) return;
  root.innerHTML = weapons.map((weapon) =>
    '<button type="button" class="r-weapon ' + (currentWeapon === weapon.id ? 'active' : '') + '" data-weapon="' + weapon.id + '">' +
    '<span>' + weapon.icon + '</span><b>' + weapon.name + '</b><small>' + weapon.desc + '</small></button>'
  ).join("");
  root.querySelectorAll(".r-weapon").forEach((button) => button.addEventListener("click", () => {
    currentWeapon = button.dataset.weapon;
    save.weapon = currentWeapon;
    persist();
    renderWeapons();
    toast("무기 변경: " + weapons.find((w) => w.id === currentWeapon).name);
  }));
}
function renderModes() {
  const markup = modes.map((m) =>
    '<button class="r-mode ' + (selectedMode === m.id ? "active" : "") + '" data-mode="' + m.id + '" style="--mode:' + m.color + '">' +
    '<span class="r-mode-icon">' + m.icon + '</span><span class="r-mode-copy"><b>' + m.name + '</b><small>' + m.desc + '</small></span><span class="r-mode-go">›</span></button>'
  ).join("");
  $("rModes").innerHTML = markup;
  const selectModes = $("rModesSelect");
  if (selectModes) selectModes.innerHTML = markup;
  document.querySelectorAll(".r-mode").forEach((button) => {
    button.addEventListener("click", () => {
      selectedMode = button.dataset.mode;
      renderModes();
      $("rQuestGoal").textContent = modes.find((m) => m.id === selectedMode).goal;
    });
  });
  const goal = $("rQuestGoal");
  if (goal) goal.textContent = modes.find((m) => m.id === selectedMode).goal;
}
function startQuest() {
  if (gameState === "battle") return;
  gameState = "battle";
  questProgress = 0;
  currentWeapon = save.weapon || currentWeapon || "blade";
  questTier = Math.min(12, Math.floor(save.stats.quests / 2));
  const tierScale = 1 + questTier * .17;
  player = { x: 500, y: 300, hp: Math.min(save.maxHp, Math.max(65, save.hp)), maxHp: save.maxHp, attack: save.attack, defense: save.defense, face: 1, attackCd: 0, dashCd: 0, inv: 0, anim: 0 };
  enemies = [];
  pickups = [];
  particles = [];
  projectiles = [];
  const count = selectedMode === "rift" ? 4 + Math.floor(questTier / 3) : selectedMode === "boss" ? 1 : selectedMode === "forge" ? 2 + Math.floor(questTier / 4) : 2;
  for (let i = 0; i < count; i++) {
    enemies.push({
      x: selectedMode === "boss" ? 500 : 120 + i * (760 / Math.max(1, count - 1)),
      y: 145 + (i % 2) * 115,
      hp: Math.round((selectedMode === "boss" ? 440 : 65 + (i % 2) * 18) * tierScale),
      maxHp: Math.round((selectedMode === "boss" ? 440 : 65 + (i % 2) * 18) * tierScale),
      boss: selectedMode === "boss", flash: 0,
      cd: 0.7 + i * 0.25,
      phase: Math.random() * 6.28,
      dead: false
    });
  }
  if (selectedMode === "explore" || selectedMode === "forge") {
    const total = (selectedMode === "explore" ? 4 : 5) + Math.floor(questTier / 3);
    questTarget = total;
    for (let i = 0; i < total; i++) pickups.push({
      x: 130 + (i % 3) * 330 + Math.random() * 45,
      y: 110 + Math.floor(i / 3) * 155 + Math.random() * 30,
      kind: selectedMode === "explore" ? "rune" : "ore",
      taken: false,
      phase: Math.random() * 6
    });
    if (selectedMode === "explore") enemies = [];
  } else {
    questTarget = count;
  }
  $("rSelectPanel").classList.add("hidden");
  $("rStartScreen").classList.add("hidden");
  $("rArenaPanel").classList.remove("hidden");
  requestAnimationFrame(() => requestAnimationFrame(setCanvasSize));
  $("rArenaTitle").textContent = modes.find((m) => m.id === selectedMode).name;
  $("rArenaGoal").textContent = "티어 " + (questTier + 1) + " · " + modes.find((m) => m.id === selectedMode).goal;
  $("rArenaGoal").dataset.tier = String(questTier + 1);
  $("rArenaHint").textContent = selectedMode === "explore" || selectedMode === "forge"
    ? "WASD / 방향키로 이동해 빛나는 목표물을 접촉해."
    : "WASD 이동 · J 공격 · K 대시. 적의 공격 범위에서 벗어나며 반격해.";
  $("rArenaResult").textContent = "의뢰 진행 중";
  toast("의뢰 시작! 목표를 달성해 전리품을 확보해.");
  renderHUD();
}
function endQuest() {
  if (gameState !== "battle") return;
  gameState = "loot";
  save.hp = Math.max(1, Math.min(save.maxHp, player.hp));
  save.stats.quests += 1;
  persist();
  $("rArenaResult").textContent = "전투 완료 · 전리품 선택 단계";
  openLoot();
}
function hitEnemy(enemy, damage = player.attack) {
  if (enemy.dead) return;
  enemy.hp -= damage;
  enemy.flash = 0.16;
  const dx = enemy.x - player.x;
  enemy.x += Math.sign(dx || 1) * 24;
  burst(enemy.x, enemy.y, enemy.boss ? "#d6a4ff" : "#ff9b7c", 12);
  if (enemy.hp <= 0) {
    enemy.dead = true;
    questProgress++;
    burst(enemy.x, enemy.y, enemy.boss ? "#d6a4ff" : "#ffd66b", 28);
    toast(enemy.boss ? "수문장을 격파했다!" : "적 격퇴! " + questProgress + " / " + questTarget);
    if (enemies.every((e) => e.dead)) endQuest();
  }
}
function burst(x, y, color, amount) {
  for (let i = 0; i < amount; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 35 + Math.random() * 180;
    particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .35 + Math.random() * .55, max: .9, color, size: 2 + Math.random() * 4 });
  }
}
function attack() {
  if (gameState !== "battle" || player.attackCd > 0) return;
  const weapon = weapons.find((w) => w.id === currentWeapon) || weapons[0];
  player.attackCd = weapon.cooldown;
  attackPulse = .18;
  if (weapon.kind === "arrow" || weapon.kind === "orb") {
    projectiles.push({
      x: player.x + player.face * 28, y: player.y - 18,
      vx: player.face * (weapon.kind === "arrow" ? 610 : 420), vy: 0,
      damage: player.attack * weapon.multiplier, life: 1.25,
      kind: weapon.kind, color: weapon.kind === "arrow" ? "#f6d18c" : "#83d7e7",
      pierce: weapon.kind === "orb", hitEnemies: []
    });
  } else {
    const reach = weapon.range;
    enemies.forEach((enemy) => {
      if (enemy.dead) return;
      const dx = enemy.x - player.x, dy = enemy.y - player.y;
      const distance = Math.hypot(dx, dy);
      const inFront = weapon.kind === "slam" || dx * player.face > -12;
      if (distance < reach + (enemy.boss ? 28 : 0) && inFront) {
        hitEnemy(enemy, player.attack * weapon.multiplier);
        if (!enemy.dead) burst(enemy.x, enemy.y, weapon.kind === "slam" ? "#f2c36b" : "#8deaff", 7);
      }
    });
    if (weapon.kind === "slam") burst(player.x + player.face * 45, player.y, "#f2c36b", 24);
  }
  if (selectedMode === "forge") {
    pickups.forEach((p) => {
      if (!p.taken && p.kind === "ore" && Math.hypot(p.x - player.x, p.y - player.y) < 110) {
        p.taken = true;
        questProgress++;
        burst(p.x, p.y, "#f2c36b", 18);
        $("rArenaResult").textContent = "광석 " + questProgress + " / " + questTarget;
        if (questProgress >= questTarget) endQuest();
      }
    });
  }
}
function update(dt) {
  if (gameState !== "battle") return;
  player.anim += dt * 8;
  player.attackCd = Math.max(0, player.attackCd - dt);
  player.dashCd = Math.max(0, player.dashCd - dt);
  player.inv = Math.max(0, player.inv - dt);
  attackPulse = Math.max(0, attackPulse - dt);
  let mx = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0);
  let my = (keys.ArrowDown || keys.s ? 1 : 0) - (keys.ArrowUp || keys.w ? 1 : 0);
  if (mx || my) {
    const len = Math.hypot(mx, my);
    mx /= len; my /= len;
    player.x += mx * 245 * dt;
    player.y += my * 190 * dt;
    if (mx) player.face = Math.sign(mx);
  }
  player.x = Math.max(58, Math.min(942, player.x));
  player.y = Math.max(95, Math.min(478, player.y));
  projectiles.forEach((shot) => {
    shot.x += shot.vx * dt; shot.y += shot.vy * dt; shot.life -= dt;
    enemies.forEach((enemy) => {
      const enemyIndex = enemies.indexOf(enemy);
      if (enemy.dead || shot.hit || shot.hitEnemies.includes(enemyIndex)) return;
      if (Math.hypot(enemy.x - shot.x, enemy.y - shot.y) < (enemy.boss ? 43 : 30)) {
        shot.hitEnemies.push(enemyIndex);
        hitEnemy(enemy, shot.damage);
        burst(shot.x, shot.y, shot.color, 9);
        if (!shot.pierce) shot.hit = true;
      }
    });
  });
  projectiles = projectiles.filter((shot) => shot.life > 0 && !shot.hit && shot.x > 0 && shot.x < 1000);
  enemies.forEach((enemy) => {
    if (enemy.dead) return;
    enemy.phase += dt * 2;
    enemy.cd -= dt;
    const dx = player.x - enemy.x;
    const dy = player.y - enemy.y;
    const distance = Math.hypot(dx, dy);
    if (distance > (enemy.boss ? 112 : 74)) {
      enemy.x += dx / Math.max(1, distance) * (enemy.boss ? 55 : 78) * (1 + questTier * .035) * dt;
      enemy.y += dy / Math.max(1, distance) * (enemy.boss ? 43 : 62) * (1 + questTier * .035) * dt;
    } else if (enemy.cd <= 0 && player.inv <= 0) {
      enemy.cd = enemy.boss ? 1.15 : 1.45;
      player.hp = Math.max(0, player.hp - Math.max(4, Math.round((9 + questTier * 1.15) - player.defense)));
      player.inv = .45;
      $("rArenaResult").textContent = "적의 공격을 받았어 · HP " + player.hp;
      burst(player.x, player.y, "#ff7288", 8);
      if (player.hp <= 0) {
        player.hp = 60;
        enemies.forEach((e) => { if (!e.dead) e.x += e.x < player.x ? -65 : 65; });
        toast("잠시 후 다시 일어났어. 위치를 바꿔 공략해!");
      }
    }
  });
  pickups.forEach((p) => {
    if (p.taken) return;
    p.phase += dt * 2.5;
    if (selectedMode !== "forge" && Math.hypot(p.x - player.x, p.y - player.y) < 34) {
      p.taken = true;
      questProgress++;
      burst(p.x, p.y, "#65d8f2", 18);
      $("rArenaResult").textContent = "회수 " + questProgress + " / " + questTarget;
      if (questProgress >= questTarget) endQuest();
    }
  });
  particles.forEach((p) => { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .97; p.vy *= .97; p.life -= dt; });
  particles = particles.filter((p) => p.life > 0);
}
function drawArena() {
  const w = 1000, h = 540;
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#34373a"); bg.addColorStop(.56, "#2b2d30"); bg.addColorStop(1, "#242629");
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.globalAlpha = .18;
  for (let i = 0; i < 14; i++) {
    const y = 60 + i * 34;
    ctx.strokeStyle = i % 2 ? "#747b82" : "#555b61";
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
  for (let i = -5; i < 18; i++) {
    ctx.beginPath(); ctx.moveTo(w / 2 + i * 72, 45); ctx.lineTo(w / 2 + i * 135, h); ctx.stroke();
  }
  ctx.restore();
  for (let i = 0; i < 24; i++) {
    const x = (i * 173 + 37) % w, y = (i * 97 + 25) % h;
    ctx.fillStyle = i % 3 ? "#a9b7c622" : "#d7b58a22";
    ctx.beginPath(); ctx.arc(x, y, 2 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
  // distant monoliths
  for (let i = 0; i < 5; i++) {
    const x = 75 + i * 205;
    ctx.fillStyle = "#0c151c";
    ctx.beginPath(); ctx.moveTo(x - 20, 105); ctx.lineTo(x - 9, 35); ctx.lineTo(x + 15, 45); ctx.lineTo(x + 25, 105); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#68737d"; ctx.globalAlpha = .35; ctx.stroke(); ctx.globalAlpha = 1;
  }
  pickups.forEach((p) => {
    if (p.taken) return;
    const bob = Math.sin(p.phase) * 7;
    ctx.save(); ctx.translate(p.x, p.y + bob);
    ctx.shadowColor = p.kind === "ore" ? "#f2c36b" : "#65d8f2"; ctx.shadowBlur = 24;
    ctx.fillStyle = p.kind === "ore" ? "#e7b65d" : "#6ee4ff";
    ctx.beginPath(); ctx.moveTo(0, -19); ctx.lineTo(13, 0); ctx.lineTo(0, 19); ctx.lineTo(-13, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffffff"; ctx.globalAlpha = .8; ctx.beginPath(); ctx.arc(-3, -5, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  });
  enemies.slice().sort((a, b) => a.y - b.y).forEach((e) => {
    if (e.dead) return;
    const bob = Math.sin(e.phase) * 4;
    ctx.save(); ctx.translate(e.x, e.y + bob);
    ctx.fillStyle = "#0008"; ctx.beginPath(); ctx.ellipse(0, 21, e.boss ? 48 : 28, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowColor = e.boss ? "#c18bff" : "#ff806d"; ctx.shadowBlur = e.boss ? 25 : 14;
    ctx.fillStyle = e.boss ? "#593d82" : "#8d4351";
    ctx.beginPath();
    if (e.boss) { ctx.moveTo(-36, 10); ctx.lineTo(-30, -32); ctx.lineTo(-12, -49); ctx.lineTo(0, -37); ctx.lineTo(15, -52); ctx.lineTo(34, -25); ctx.lineTo(39, 12); ctx.closePath(); }
    else { ctx.arc(0, -2, 25, 0, Math.PI * 2); }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#ffdfad";
    ctx.fillRect(-11, -12, 6, 5); ctx.fillRect(6, -12, 6, 5);
    ctx.fillStyle = "#17131d"; ctx.fillRect(-e.boss ? 0 : 0, 0, 1, 1);
    ctx.fillStyle = "#111820"; ctx.fillRect(-31, -65, 62, 6);
    ctx.fillStyle = e.boss ? "#c18bff" : "#ff7b78"; ctx.fillRect(-31, -65, 62 * Math.max(0, e.hp / e.maxHp), 6);
    if (e.flash > 0) { ctx.globalAlpha = Math.min(1, e.flash * 5); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(0, -5, e.boss ? 43 : 27, 0, Math.PI * 2); ctx.fill(); e.flash -= .04; }
    ctx.restore();
  });
  // ranged projectiles
  projectiles.forEach((shot) => {
    ctx.save(); ctx.translate(shot.x, shot.y);
    ctx.shadowColor = shot.color; ctx.shadowBlur = 18;
    ctx.strokeStyle = shot.color; ctx.fillStyle = shot.color; ctx.lineWidth = shot.kind === "arrow" ? 4 : 0;
    if (shot.kind === "arrow") { ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(13, 0); ctx.stroke(); ctx.beginPath(); ctx.moveTo(13,0); ctx.lineTo(6,-6); ctx.lineTo(6,6); ctx.closePath(); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(0,0,10,0,Math.PI*2); ctx.fill(); }
    ctx.restore();
  });
  // player
  if (gameState === "battle" || gameState === "loot" || gameState === "reward") {
  ctx.save(); ctx.translate(player.x, player.y + Math.sin(player.anim) * 2);
  ctx.fillStyle = "#0009"; ctx.beginPath(); ctx.ellipse(0, 23, 28, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.shadowColor = "#6897bb"; ctx.shadowBlur = 18;
  ctx.fillStyle = player.inv > 0 && Math.floor(player.inv * 18) % 2 ? "#ffffff" : "#4b6e8a";
  ctx.beginPath(); ctx.moveTo(-18, 10); ctx.lineTo(-14, -20); ctx.lineTo(0, -34); ctx.lineTo(15, -20); ctx.lineTo(19, 10); ctx.closePath(); ctx.fill();
  ctx.shadowBlur = 0; ctx.fillStyle = "#d9c8a5"; ctx.beginPath(); ctx.arc(0, -39, 12, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#273642"; ctx.fillRect(-10, -44, 20, 7);
  ctx.fillStyle = "#f6d18c"; ctx.fillRect(player.face > 0 ? 4 : -10, -40, 6, 3);
  ctx.strokeStyle = "#a9d0ed"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(player.face * 12, -5); ctx.lineTo(player.face * 27, -15); ctx.stroke();
  ctx.fillStyle = "#6897bb"; ctx.shadowColor = "#6897bb"; ctx.shadowBlur = 16;
  ctx.beginPath(); ctx.arc(player.face * 34, -19, 8, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0;
  if (attackPulse > 0) {
    ctx.globalAlpha = attackPulse / .18; ctx.strokeStyle = "#a9d0ed"; ctx.lineWidth = 8; ctx.shadowColor = "#6897bb"; ctx.shadowBlur = 22;
    ctx.beginPath(); ctx.arc(player.face * 34, -19, 42, player.face > 0 ? -.95 : Math.PI - .95, player.face > 0 ? .95 : Math.PI + .95); ctx.stroke();
  }
  ctx.restore();
  // weapon silhouette
  ctx.save(); ctx.translate(player.x + player.face * 37, player.y - 22);
  ctx.strokeStyle = currentWeapon === "hammer" ? "#f2c36b" : currentWeapon === "bow" ? "#d7b58a" : "#83d7e7";
  ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 5; ctx.lineCap = "round";
  if (currentWeapon === "bow") { ctx.beginPath(); ctx.arc(0,0,18,-1.25,1.25); ctx.stroke(); }
  else if (currentWeapon === "hammer") { ctx.fillRect(-4,-22,8,38); ctx.fillRect(-15,-25,30,9); }
  else if (currentWeapon === "staff") { ctx.beginPath(); ctx.moveTo(0,20); ctx.lineTo(0,-24); ctx.stroke(); ctx.beginPath(); ctx.arc(0,-27,7,0,Math.PI*2); ctx.fill(); }
  else { ctx.beginPath(); ctx.moveTo(-4,13); ctx.lineTo(7,-24); ctx.stroke(); }
  ctx.restore();
  }
  particles.forEach((p) => { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill(); });
  ctx.globalAlpha = 1;
  // HUD overlay
  ctx.fillStyle = "#071018bb"; ctx.fillRect(18, 16, 250, 48);
  ctx.fillStyle = "#e8f5fa"; ctx.font = "800 13px system-ui"; ctx.fillText("VITALITY", 31, 36);
  ctx.fillStyle = "#263a43"; ctx.fillRect(31, 43, 220, 9);
  ctx.fillStyle = "#69d7d5"; ctx.fillRect(31, 43, 220 * Math.max(0, player.hp / (player.maxHp || 100)), 9);
  ctx.fillStyle = "#e8f5fa"; ctx.font = "700 11px system-ui"; ctx.fillText(Math.ceil(player.hp) + " / " + (player.maxHp || 100), 192, 36);
  ctx.fillStyle = "#eaf2f4"; ctx.font = "800 12px system-ui"; ctx.fillText(gameState === "battle" ? "OBJECTIVE  " + questProgress + " / " + questTarget : "CODE REALM", w - 205, 35);
}
function loop(time) {
  const dt = Math.min(.035, (time - lastTime) / 1000 || 0);
  lastTime = time;
  update(dt);
  drawArena();
  requestAnimationFrame(loop);
}
function setCanvasSize() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.floor(rect.width * ratio));
  canvas.height = Math.max(1, Math.floor(rect.height * ratio));
  ctx.setTransform(canvas.width / 1000, 0, 0, canvas.height / 540, 0, 0);
}
function burstPlaceholder() {}
window.addEventListener("resize", setCanvasSize);
window.addEventListener("keydown", (event) => {
  const target = event.target, active = document.activeElement;
  const isEditor = (el) => el instanceof HTMLElement && (el.isContentEditable || el.tagName === "TEXTAREA" || el.tagName === "INPUT" || !!el.closest(".CodeMirror"));
  const editing = isEditor(target) || isEditor(active);
  if (editing) {
    if (target.id === "rCodeEditor" && event.key === "Tab") {
      event.preventDefault();
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const value = target.value;
      if (event.shiftKey) {
        const lineStart = value.lastIndexOf("\\n", Math.max(0, start - 1)) + 1;
        const before = value.slice(lineStart, start);
        if (before.startsWith("    ")) {
          target.setRangeText("", lineStart, lineStart + 4, "end");
        } else if (before.startsWith("\\t")) {
          target.setRangeText("", lineStart, lineStart + 1, "end");
        }
      } else {
        target.setRangeText("    ", start, end, "end");
      }
      target.dispatchEvent(new Event("input", { bubbles: true }));
    }
    return;
  }
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
  keys[event.key] = true;
  const k = event.key.toLowerCase();
  if (k === "j" || k === " ") attack();
  if (k === "k" && gameState === "battle" && player.dashCd <= 0) {
    player.dashCd = 1.1; player.inv = .25;
    const dx = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0) || player.face;
    const dy = (keys.ArrowDown || keys.s ? 1 : 0) - (keys.ArrowUp || keys.w ? 1 : 0);
    player.x = Math.max(58, Math.min(942, player.x + dx * 95));
    player.y = Math.max(95, Math.min(478, player.y + dy * 75));
    burst(player.x, player.y, "#65d8f2", 12);
  }
});
window.addEventListener("keyup", (event) => { keys[event.key] = false; });
canvas.addEventListener("pointerdown", () => attack());
$("rOpenQuests").addEventListener("click", () => { $("rStartScreen").classList.add("hidden"); $("rSelectPanel").classList.remove("hidden"); });
$("rHomeButton").addEventListener("click", () => {
  if (gameState === "battle" && !confirm("진행 중인 의뢰를 포기하고 게임 홈으로 돌아갈까?")) return;
  gameState = "select";
  $("rArenaPanel").classList.add("hidden");
  $("rSelectPanel").classList.add("hidden");
  ["rLootModal","rChallengeModal","rSuccessModal","rFailModal"].forEach((id) => $(id).classList.add("hidden"));
  $("rProfileScrim").classList.add("hidden");
  $("rStartScreen").classList.remove("hidden");
});
$("rProfileToggle").addEventListener("click", () => $("rProfileScrim").classList.remove("hidden"));
$("rProfileClose").addEventListener("click", () => $("rProfileScrim").classList.add("hidden"));
$("rProfileScrim").addEventListener("click", (event) => { if (event.target.id === "rProfileScrim") $("rProfileScrim").classList.add("hidden"); });
$("rStartQuest").addEventListener("click", startQuest);
$("rBackSelect").addEventListener("click", () => {
  if (gameState === "battle" && !confirm("진행 중인 의뢰를 포기할까?")) return;
  gameState = "select"; $("rArenaPanel").classList.add("hidden"); $("rSelectPanel").classList.remove("hidden");
});
function gradeName(grade) { return ["", "MYTHIC", "EPIC", "RARE", "COMMON"][grade]; }
function gradeColor(grade) { return ["", "#f3c76c", "#c69aff", "#6bcdf0", "#9aaab3"][grade]; }
const rewards = {
  1: [
    { name: "시공의 코어", icon: "✦", effect: "공격력 +24", stat: "attack", value: 24 },
    { name: "별빛 수호각", icon: "⬡", effect: "방어력 +18", stat: "defense", value: 18 },
    { name: "초월 연산석", icon: "◈", effect: "퀘스트 경험치 +35%", stat: "xp", value: 35 }
  ],
  2: [
    { name: "균열 증폭기", icon: "✧", effect: "공격력 +15", stat: "attack", value: 15 },
    { name: "수호자의 문장", icon: "⬢", effect: "방어력 +11", stat: "defense", value: 11 },
    { name: "황금 연산판", icon: "▣", effect: "퀘스트 골드 +25%", stat: "gold", value: 25 }
  ],
  3: [
    { name: "정찰자의 표식", icon: "◇", effect: "공격력 +9", stat: "attack", value: 9 },
    { name: "강화 섬유", icon: "▤", effect: "방어력 +6", stat: "defense", value: 6 },
    { name: "행운의 파편", icon: "❖", effect: "퀘스트 골드 +12%", stat: "gold", value: 12 }
  ],
  4: [
    { name: "초심자 배지", icon: "○", effect: "공격력 +4", stat: "attack", value: 4 },
    { name: "응급 외장", icon: "▱", effect: "방어력 +3", stat: "defense", value: 3 },
    { name: "작은 행운", icon: "✳", effect: "퀘스트 경험치 +8%", stat: "xp", value: 8 }
  ]
};
function makeCandidate(slot) {
  const grade = Math.floor(Math.random() * 4) + 1;
  const pool = rewards[grade];
  const item = pool[Math.floor(Math.random() * pool.length)];
  return { slot, grade, item: { ...item }, status: "available" };
}
function openLoot() {
  lootRound++;
  candidates = [0, 1, 2, 3].map((slot) => makeCandidate(slot));
  selectedCandidate = null;
  pendingCandidateSlot = null;
  renderLoot(false);
}
function renderLoot(fallback) {
  lootFallback = fallback;
  if (pendingCandidateSlot !== null && !candidates.some((c) => c.slot === pendingCandidateSlot && c.status === "available")) pendingCandidateSlot = null;
  $("rLootModal").classList.remove("hidden");
  $("rLootEyebrow").textContent = fallback ? "REWARD RETRY" : "REWARD DROP";
  $("rLootTitle").textContent = fallback ? "하위 등급에 재도전" : "전리품이 발견됐다";
  $("rLootDesc").textContent = fallback
    ? "실패한 등급보다 낮은 등급만 남았어. 카드를 한 번 클릭해 미리 선택하고, 같은 카드를 한 번 더 클릭해 확정해."
    : "후보 4개가 각각 25% 확률로 등장했어. 카드를 한 번 클릭해 미리 선택하고, 같은 카드를 한 번 더 클릭해 확정해.";
  $("rLootCards").innerHTML = candidates.map((candidate) => {
    const available = candidate.status === "available";
    const chosen = candidate.status === "chosen";
    const crossed = !available && !chosen;
    const grade = candidate.grade;
    const pending = pendingCandidateSlot === candidate.slot;
    return '<button class="r-loot-card ' + (available ? (pending ? "pending" : "") : "disabled") + '" data-slot="' + candidate.slot + '" style="--grade:' + gradeColor(grade) + '" ' + (available ? "" : "disabled") + '>' +
      (crossed ? '<span class="r-cross">×</span>' : "") +
      '<span class="r-loot-grade">' + grade + '등급</span><span class="r-loot-rarity">' + gradeName(grade) + '</span>' +
      '<span class="r-loot-icon">' + candidate.item.icon + '</span><b>' + escapeHTML(candidate.item.name) + '</b><small>' + escapeHTML(candidate.item.effect) + '</small>' +
      '<span class="r-loot-stage">문제 ' + (5 - grade) + '단계</span>' + (pending ? '<span class="r-loot-confirm">한 번 더 클릭해 확정</span>' : '<span class="r-loot-confirm">한 번 클릭해 미리 선택</span>') + '</button>';
  }).join("");
  document.querySelectorAll(".r-loot-card:not(.disabled)").forEach((button) => {
    button.addEventListener("click", () => {
      const slot = Number(button.dataset.slot);
      if (pendingCandidateSlot === slot) {
        pendingCandidateSlot = null;
        chooseCandidate(slot);
      } else {
        pendingCandidateSlot = slot;
        renderLoot(lootFallback);
        toast("선택 후보를 표시했어. 같은 카드를 한 번 더 클릭하면 확정돼.");
      }
    });
  });
  $("rLootContinue").classList.add("hidden");
  $("rLootContinue").onclick = null;
}
function chooseCandidate(slot) {
  const candidate = candidates.find((c) => c.slot === slot && c.status === "available");
  if (!candidate) return;
  candidates.forEach((c) => {
    if (c.status === "available" && c.slot !== slot && c.grade <= candidate.grade) c.status = "blocked";
  });
  pendingCandidateSlot = null;
  candidate.status = "chosen";
  selectedCandidate = candidate;
  $("rLootModal").classList.add("hidden");
  startChallenge(candidate);
}
function challengeFor(grade) {
  // 개념은 의뢰 완료 횟수에 따라 순차적으로 해금한다. 미학습 개념은 절대 출제하지 않는다.
  const topicIndex = Math.min(curriculum.length - 1, Math.floor(save.stats.quests / 3));
  const stage = 5 - grade;
  const topics = [
    {id:"variables",name:"변수",title:"비상 물자 수량",prompt:"water 변수에 3을 저장하고 출력해.",starter:"# water에 3을 저장하고 출력\n",expected:"3",hints:["값을 저장할 변수 이름은 water야.","water = 3","print(water)"],choices:["water = 3","water == 3","3 = water","var water = 3"],answer:0,broken:"water == 3\nprint(water)",fix:"water = 3\nprint(water)",fixExpected:"3"},
    {id:"print",name:"출력",title:"안내 메시지",prompt:"화면에 READY를 출력해.",starter:"# READY를 출력해\n",expected:"READY",hints:["화면 출력은 print()","문자열은 따옴표 안에","print('READY')"],choices:["print('READY')","echo('READY')","write('READY')","console.log('READY')"],answer:0,broken:"print('READY'\n",fix:"print('READY')",fixExpected:"READY"},
    {id:"input",name:"입력",title:"이름 수신",prompt:"name에 'Neo'를 저장하고 출력해.",starter:"# name을 저장하고 출력\n",expected:"Neo",hints:["name 변수에 문자열을 저장해.","name = 'Neo'","print(name)"],choices:["name = 'Neo'\nprint(name)","input name = Neo","name == 'Neo'","print Neo"],answer:0,broken:"name = 'Neo'\nprint name",fix:"name = 'Neo'\nprint(name)",fixExpected:"Neo"},
    {id:"types",name:"자료형",title:"숫자로 변환",prompt:"문자열 '12'를 int로 바꾸어 출력해.",starter:"text = '12'\n# 정수로 변환해 출력\n",expected:"12",hints:["int()는 정수로 변환해.","int(text)","print(int(text))"],choices:["int('12')","str(12)","float('12')","type('12')"],answer:0,broken:"text = '12'\nprint(int text)",fix:"text = '12'\nprint(int(text))",fixExpected:"12"},
    {id:"operators",name:"연산",title:"합계 계산",prompt:"a=7, b=5를 저장하고 합계를 출력해.",starter:"a = 7\nb = 5\n",expected:"12",hints:["더하기 연산자는 +","a+b가 합계","print(a + b)"],choices:["a + b","a - b","a * b","a / b"],answer:0,broken:"a = 7\nb = 5\nprint(a + b",fix:"a = 7\nb = 5\nprint(a + b)",fixExpected:"12"},
    {id:"if",name:"조건문",title:"통과 판정",prompt:"score가 80 이상이면 PASS를 출력해. score는 85야.",starter:"score = 85\n",expected:"PASS",hints:["if 조건식 뒤에 콜론","score >= 80","조건 안에서 print('PASS')"],choices:["if score >= 80:","if score > 80","if score = 80:","when score >= 80:"],answer:0,broken:"score = 85\nif score >= 80\n    print('PASS')",fix:"score = 85\nif score >= 80:\n    print('PASS')",fixExpected:"PASS"},
    {id:"while",name:"while",title:"카운트다운",prompt:"while문으로 3, 2, 1을 차례로 출력해.",starter:"n = 3\n",expected:"3\n2\n1",hints:["n이 0보다 큰 동안 반복","print(n) 후 n을 1 줄여","n -= 1"],choices:["while n > 0:","while n < 0:","if n > 0:","for n > 0:"],answer:0,broken:"n = 3\nwhile n > 0\n    print(n)\n    n -= 1",fix:"n = 3\nwhile n > 0:\n    print(n)\n    n -= 1",fixExpected:"3\n2\n1"},
    {id:"random",name:"random",title:"랜덤 추첨",prompt:"random 모듈로 1부터 3까지의 숫자를 하나 뽑아 출력해.",starter:"import random\n",expectedRange:[1,3],hints:["random.randint(a,b)","1과 3을 인수로","print(random.randint(1, 3))"],choices:["random.randint(1, 3)","random.range(1,3)","randint.random(1,3)","random.choice(1,3)"],answer:0,broken:"import random\nprint(random.randint(1, 3)",fix:"import random\nprint(random.randint(1, 3))",fixExpectedRange:[1,3]},
    {id:"for",name:"for/range",title:"반복 출력",prompt:"for와 range를 이용해 1, 2, 3을 출력해.",starter:"# 반복문 작성\n",expected:"1\n2\n3",hints:["range(1,4)","for i in range(1,4):","반복 안에서 print(i)"],choices:["range(1, 4)","range(1, 3)","range(3)","range(1, 5)"],answer:0,broken:"for i in range(1, 4)\n    print(i)",fix:"for i in range(1, 4):\n    print(i)",fixExpected:"1\n2\n3"},
    {id:"list",name:"리스트",title:"목록 탐색",prompt:"nums=[4,8,12]에서 두 번째 값 8을 출력해.",starter:"nums = [4, 8, 12]\n",expected:"8",hints:["인덱스는 0부터 시작","두 번째 값의 인덱스는 1","print(nums[1])"],choices:["nums[1]","nums[0]","nums[2]","nums(1)"],answer:0,broken:"nums = [4, 8, 12]\nprint(nums[",fix:"nums = [4, 8, 12]\nprint(nums[1])",fixExpected:"8"},
    {id:"builtins",name:"내장 함수",title:"목록 길이",prompt:"items=['a','b','c']의 길이를 len()으로 출력해.",starter:"items = ['a', 'b', 'c']\n",expected:"3",hints:["len()은 길이를 구해","len(items)","print(len(items))"],choices:["len(items)","items.len()","count(items)","size(items)"],answer:0,broken:"items = ['a', 'b', 'c']\nprint(len items)",fix:"items = ['a', 'b', 'c']\nprint(len(items))",fixExpected:"3"},
    {id:"custom",name:"사용자 함수",title:"함수 만들기",prompt:"double(x)를 정의해 x의 두 배를 반환하고 double(4)를 출력해.",starter:"# 함수 정의\n",expected:"8",hints:["def double(x):","return x * 2","print(double(4))"],choices:["def double(x):","function double(x)","double = def(x)","func double(x):"],answer:0,broken:"def double(x)\n    return x * 2\nprint(double(4))",fix:"def double(x):\n    return x * 2\nprint(double(4))",fixExpected:"8"}
  ];
  const topic = topics[topicIndex];
  const data = {title:topic.title,prompt:topic.prompt,starter:topic.starter,expected:topic.expected,hints:topic.hints,hintLimit:stage===3?3:stage===4?0:stage===2?1:0,topicId:topic.id,topicIndex};
  if(stage===1) return {stage,level:0,title:topic.title,prompt:topic.prompt,topicId:topic.id,topicIndex,data:{title:topic.title,prompt:"이번 미션에 사용할 개념을 확인해. "+topic.prompt,options:topic.choices,answer:topic.answer,explain:"이 미션의 개념은 "+topic.name+"이야."}};
  if(stage===2) return {stage,level:0,title:topic.title,prompt:"오류가 있는 코드를 수정해서 목표 출력이 나오게 해.\n"+topic.prompt,starter:topic.broken,expected:topic.fixExpected||topic.expected,expectedRange:topic.fixExpectedRange,hints:topic.hints,hintLimit:1,topicId:topic.id,topicIndex};
  if(stage===3) return {...data,stage,level:0,hintLimit:3};
  return {...data,stage:4,level:0,hintLimit:0};
}
function startChallenge(candidate) {
  currentChallenge = challengeFor(candidate.grade);
  attemptLeft = 3;
  hintsUsed = 0;
  hintLimit = currentChallenge.hintLimit || 0;
  challengeBusy = false;
  challengeLocked = false;
  renderChallenge();
  $("rChallengeModal").classList.remove("hidden");
  requestAnimationFrame(() => renderCurriculum(curriculumIndex(currentChallenge)));
}
function renderChallenge() {
  const c = currentChallenge;
  renderCurriculum(curriculumIndex(c));
  const stageName = ["", "선택형", "오류 수정", "직접 코딩", "무힌트 코딩"][c.stage];
  const difficulty = c.stage === 4 ? "최상" : ["하", "중", "상"][c.level];
  $("rChallengeGrade").textContent = selectedCandidate.grade + "등급 · " + c.stage + "단계";
  $("rChallengeStage").textContent = stageName + " / 난이도 " + difficulty;
  $("rChallengeTitle").textContent = c.title;
  $("rChallengePrompt").textContent = c.prompt;
  $("rAttempts").textContent = "도전 기회 " + attemptLeft + " / 3";
  $("rChallengeFeedback").textContent = "";
  $("rChallengeFeedback").className = "r-feedback";
  $("rHintArea").innerHTML = "";
  $("rHintButton").classList.toggle("hidden", hintLimit === 0);
  $("rHintButton").textContent = "힌트 보기 (0/" + hintLimit + ")";
  $("rHintButton").disabled = hintLimit === 0;
  $("rChallengeRun").classList.toggle("hidden", c.stage === 1);
  if (c.stage === 1) {
    $("rChallengeInput").innerHTML = '<div class="r-options">' + c.data.options.map((option, i) =>
      '<button class="r-option" data-option="' + i + '"><kbd>' + (i + 1) + '</kbd>' + escapeHTML(option) + '</button>'
    ).join("") + '</div>';
    document.querySelectorAll(".r-option").forEach((button) => button.addEventListener("click", () => checkChoice(Number(button.dataset.option))));
  } else {
    $("rChallengeInput").innerHTML = '<div class="r-ide-shell"><aside class="r-ide-sidebar"><div class="r-ide-side-title">PROJECT</div><div class="r-ide-file"><span>🐍</span> main.py</div><div class="r-ide-modules"><div class="r-ide-modules-title">PYTHON MODULES</div><button class="r-ide-module" data-module="random"><b>◈</b> random</button><button class="r-ide-module" data-module="math"><b>◈</b> math</button><button class="r-ide-module" data-module="datetime"><b>◈</b> datetime</button></div></aside><section class="r-ide-main"><div class="r-ide-toolbar"><strong>🐍 main.py</strong><span>Python 3 · UTF-8</span></div><div class="r-ide-editor"><textarea id="rCodeEditor" spellcheck="false" autocapitalize="off" autocomplete="off">' + escapeHTML(c.starter) + '</textarea></div><div class="r-ide-console"><div class="r-ide-console-head">RUN · CONSOLE</div><pre id="rConsoleOutput"></pre></div></section></div><div class="r-code-foot">모듈 이름을 누르면 import 문이 입력돼. Tab으로 들여쓰기 · Shift+Tab으로 내어쓰기</div>';
    codeEditor = null;
    if (window.CodeMirror) {
      codeEditor = CodeMirror.fromTextArea($("rCodeEditor"), {mode:"python",theme:"darcula",lineNumbers:true,indentUnit:4,tabSize:4,indentWithTabs:false,smartIndent:true,matchBrackets:true,autoCloseBrackets:true,styleActiveLine:true,lineWrapping:false,autofocus:true,extraKeys:{"Tab":"indentMore","Shift-Tab":"indentLess"}});
      codeEditor.setSize("100%","clamp(230px, 34vh, 390px)");
      codeEditor.refresh(); codeEditor.focus();
    }
    document.querySelectorAll(".r-ide-module").forEach((button) => button.addEventListener("click", () => {
      if (!codeEditor) return;
      const name = button.dataset.module, statement = "import " + name + "\n";
      if (!new RegExp("^\\s*(import|from)\\s+" + name + "\\b","m").test(codeEditor.getValue())) {
        codeEditor.replaceRange(statement,{line:0,ch:0}); codeEditor.focus();
      }
    }));
  }
}
function showChallengeFeedback(message, good) {
  const el = $("rChallengeFeedback");
  el.textContent = message;
  el.className = "r-feedback show " + (good ? "good" : "bad");
}
function adjustDifficulty(key, success) {
  if (success) save.adaptive[key] = Math.min(2, save.adaptive[key] + 1);
  else save.adaptive[key] = Math.max(0, save.adaptive[key] - 1);
  persist();
}
function correctChallenge() {
  challengeLocked = true;
  const topicId = curriculum[curriculumIndex(currentChallenge)].id;
  if (!curriculumDone.includes(topicId)) curriculumDone.push(topicId);
  save.curriculumDone = curriculumDone;
  const grade = selectedCandidate.grade;
  save.wins++;
  save.stats["grade" + grade] = (save.stats["grade" + grade] || 0) + 1;
  if (currentChallenge.stage === 1) adjustDifficulty("choice", true);
  if (currentChallenge.stage === 2) adjustDifficulty("fix", true);
  if (currentChallenge.stage === 3) adjustDifficulty("coding", true);
  const item = selectedCandidate.item;
  const hintPenalty = hintsUsed * 5;
  const baseGold = Math.max(15, (5 - grade) * 35 + 35 - hintPenalty);
  const baseXp = (5 - grade) * 45 + 40;
  const gold = Math.round(baseGold * (1 + save.goldBonus / 100));
  const xp = Math.round(baseXp * (1 + save.xpBonus / 100));
  if (item.stat === "attack") save.attack += item.value;
  if (item.stat === "defense") save.defense += item.value;
  if (item.stat === "gold") save.goldBonus += item.value;
  if (item.stat === "xp") save.xpBonus += item.value;
  save.items.push({ ...item, grade, icon: item.icon, name: item.name });
  save.gold += gold;
  save.xp += xp + (item.stat === "xp" ? item.value : 0);
  save.maxHp = Math.min(180, save.maxHp + (grade === 1 ? 4 : 0));
  save.hp = Math.min(save.maxHp, save.hp + 15);
  persist();
  $("rChallengeModal").classList.add("hidden");
  gameState = "reward";
  $("rSuccessItem").innerHTML = '<span class="r-success-icon">' + item.icon + '</span><div><b>' + escapeHTML(item.name) + '</b><small>' + grade + '등급 전리품 · ' + escapeHTML(item.effect) + '</small></div>';
  $("rSuccessReward").textContent = "+" + gold + " G  ·  +" + xp + " XP";
  $("rSuccessModal").classList.remove("hidden");
  $("rSuccessContinue").onclick = () => {
    $("rSuccessModal").classList.add("hidden");
    gameState = "select";
    $("rArenaPanel").classList.add("hidden");
    $("rSelectPanel").classList.add("hidden");
    $("rStartScreen").classList.remove("hidden");
    toast("의뢰 완료! 게임 홈으로 돌아왔어.");
  };
}
function failedChallenge() {
  challengeLocked = true;
  save.fails++;
  const key = currentChallenge.stage === 1 ? "choice" : currentChallenge.stage === 2 ? "fix" : currentChallenge.stage === 3 ? "coding" : null;
  if (key) adjustDifficulty(key, false);
  const grade = selectedCandidate.grade;
  selectedCandidate.status = "blocked";
  candidates.forEach((candidate) => {
    if (candidate.status === "available" && candidate.grade <= grade) candidate.status = "blocked";
  });
  $("rChallengeModal").classList.add("hidden");
  const lower = candidates.some((candidate) => candidate.status === "available" && candidate.grade > grade);
  if (lower) {
    renderLoot(true);
    toast("3번 안에 해결하지 못했어. 더 낮은 등급에 도전할 수 있어.");
  } else {
    $("rLootModal").classList.add("hidden");
    $("rFailModal").classList.remove("hidden");
    $("rFailContinue").onclick = () => {
      $("rFailModal").classList.add("hidden");
      gameState = "select";
      $("rArenaPanel").classList.add("hidden");
      $("rSelectPanel").classList.add("hidden");
      $("rStartScreen").classList.remove("hidden");
      toast("이번 의뢰를 마쳤어. 게임 홈으로 돌아왔어.");
    };
  }
}
function checkChoice(index) {
  if (challengeBusy || challengeLocked) return;
  if (index === currentChallenge.data.answer) {
    challengeLocked = true;
    showChallengeFeedback("정답! " + currentChallenge.data.explain, true);
    setTimeout(correctChallenge, 650);
  } else wrongAttempt("아쉽지만 정답이 아니야. 다시 생각해 봐.");
}
function wrongAttempt(message) {
  attemptLeft--;
  $("rAttempts").textContent = "도전 기회 " + attemptLeft + " / 3";
  if (attemptLeft <= 0) {
    challengeLocked = true;
    showChallengeFeedback("기회를 모두 사용했어. 이번 등급은 놓쳤어.", false);
    setTimeout(failedChallenge, 650);
  } else {
    showChallengeFeedback(message + " 남은 기회: " + attemptLeft, false);
  }
}
async function loadPyodideEngine() {
  if (pyodidePromise) return pyodidePromise;
  pyodidePromise = (async () => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/pyodide.js";
    document.head.appendChild(script);
    await new Promise((resolve, reject) => { script.onload = resolve; script.onerror = () => reject(new Error("파이썬 실행 환경을 불러오지 못했어. 네트워크를 확인해 줘.")); });
    return await loadPyodide({ indexURL: "https://cdn.jsdelivr.net/pyodide/v0.27.7/full/" });
  })();
  return pyodidePromise;
}
async function executeUserCode(code) {
  if (code.length > 1500) throw new Error("코드가 너무 길어. 1,500자 이내로 작성해 줘.");
  if (code.split(/\s+/).includes("while") || code.includes("__import__") || code.includes("__builtins__") || code.includes("open(")) throw new Error("이 문제에서는 while문, 파일 접근, 모듈 불러오기를 사용할 수 없어.");
  const py = await loadPyodideEngine();
  py.globals.set("user_code", code);
  const result = await py.runPythonAsync(
    "import io, sys, builtins\n" +
    "_out = io.StringIO()\n" +
    "_old = sys.stdout\n" +
    "_allowed = ('print','range','len','str','int','float','bool','list','dict','tuple','set','sum','min','max','abs','round','enumerate','zip','sorted','reversed','all','any','type')\n" +
    "_modules = ('random','math','datetime')\n" +
    "def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):\n" +
    "    if level != 0 or name.split('.')[0] not in _modules:\n" +
    "        raise ImportError('허용된 모듈: random, math, datetime')\n" +
    "    return builtins.__import__(name, globals, locals, fromlist, level)\n" +
    "_safe = {name: getattr(builtins, name) for name in _allowed}\n" +
    "_safe['__import__'] = _safe_import\n" +
    "sys.stdout = _out\n" +
    "try:\n" +
    "    exec(compile(user_code, '<quest>', 'exec'), {'__builtins__': _safe})\n" +
    "finally:\n" +
    "    sys.stdout = _old\n" +
    "_out.getvalue()"
  );
  return String(result).replace(/\r\n/g, "\n").trimEnd();
}
$("rChallengeRun").addEventListener("click", async () => {
  if (challengeBusy || challengeLocked) return;
  challengeBusy = true;
  const button = $("rChallengeRun");
  button.disabled = true;
  button.textContent = "파이썬 실행 중...";
  try {
    const code = codeEditor ? codeEditor.getValue() : $("rCodeEditor").value;
    const actual = await executeUserCode(code);
    if ($("rConsoleOutput")) $("rConsoleOutput").textContent = actual || "(출력 없음)";
    if (currentChallenge.expectedRange ? (Number(actual) >= currentChallenge.expectedRange[0] && Number(actual) <= currentChallenge.expectedRange[1]) : actual === currentChallenge.expected) {
      challengeLocked = true;
      showChallengeFeedback("코드 실행 성공! 목표 출력이 정확해.", true);
      setTimeout(correctChallenge, 650);
    } else {
      wrongAttempt(actual ? "실행 결과가 목표와 달라. 출력값과 줄바꿈을 확인해." : "출력된 결과가 없어. print()를 확인해.");
    }
  } catch (error) {
    wrongAttempt("코드 오류: " + String(error).split("\n")[0]);
  } finally {
    challengeBusy = false;
    button.disabled = false;
    button.textContent = "▶ 코드 실행 · 정답 확인";
  }
});
$("rHintButton").addEventListener("click", () => {
  if (hintsUsed >= hintLimit || !currentChallenge.hints) return;
  const hint = currentChallenge.hints[hintsUsed];
  hintsUsed++;
  $("rHintArea").innerHTML += '<div class="r-hint-line"><b>힌트 ' + hintsUsed + '</b> ' + escapeHTML(hint) + '</div>';
  $("rHintButton").textContent = "힌트 보기 (" + hintsUsed + "/" + hintLimit + ")";
  if (hintsUsed >= hintLimit) $("rHintButton").disabled = true;
});
$("rLootContinue").addEventListener("click", () => {
  $("rLootModal").classList.add("hidden");
  $("rFailModal").classList.remove("hidden");
});
renderModes();
renderWeapons();
renderHUD();
setCanvasSize();
requestAnimationFrame(loop);
