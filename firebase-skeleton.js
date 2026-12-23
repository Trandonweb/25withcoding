/* 25withcoding Firebase skeleton UI — page-aware placeholders */
(() => {
  "use strict";
  if (window.__25wcFirebaseSkeletonInstalled) return;
  window.__25wcFirebaseSkeletonInstalled = true;

  const css = document.createElement("style");
  css.textContent = `
    .wc-skeleton{pointer-events:none;animation:wcPulse 1.35s ease-in-out infinite}
    .wc-skeleton-line{display:block;height:11px;border-radius:7px;background:linear-gradient(100deg,rgba(128,128,128,.10) 20%,rgba(128,128,128,.22) 40%,rgba(128,128,128,.10) 60%);background-size:220% 100%;animation:wcShimmer 1.25s linear infinite}
    .wc-skeleton-line.short{width:38%}.wc-skeleton-line.medium{width:62%}.wc-skeleton-line.long{width:88%}.wc-skeleton-line.full{width:100%}
    .wc-skeleton-item{display:flex;align-items:center;gap:12px;padding:13px 15px;border:1px solid var(--line,var(--border-color,rgba(128,128,128,.16)));border-radius:12px;background:var(--card,var(--card-bg,transparent));margin-bottom:9px}
    .wc-skeleton-avatar{width:38px;height:38px;flex:0 0 38px;border-radius:50%;background:rgba(128,128,128,.15)}
    .wc-skeleton-stack{display:grid;gap:8px;flex:1;min-width:0}
    .wc-skeleton-card{display:flex;flex-direction:column;justify-content:space-between;gap:18px;min-height:132px;padding:18px;border:1px solid var(--line,var(--border-color,rgba(128,128,128,.16)));border-radius:14px;background:var(--card,var(--card-bg,transparent))}
    .wc-skeleton-card-foot{display:flex;align-items:center;justify-content:space-between;gap:12px}
    .wc-skeleton-chip{height:32px;width:72px;border-radius:9px;background:rgba(128,128,128,.15)}
    .wc-skeleton-balance{height:36px;width:116px;border-radius:8px;background:rgba(128,128,128,.16);margin-top:8px}
    .wc-skeleton-text{display:inline-block;vertical-align:middle;height:11px;width:94px;border-radius:7px;background:rgba(128,128,128,.16)}
    .wc-skeleton-stat{height:30px;width:64px;border-radius:7px;background:rgba(128,128,128,.16)}
    #userList>.wc-skeleton-list,#selectedUserList>.wc-skeleton-list{display:grid;gap:8px}
    @keyframes wcShimmer{to{background-position-x:-220%}}
    @keyframes wcPulse{50%{opacity:.62}}
    @media(prefers-reduced-motion:reduce){.wc-skeleton,.wc-skeleton-line{animation:none}}
  `;
  document.head.appendChild(css);

  const $ = (s, root=document) => root.querySelector(s);
  const line = (width="long") => { const n=document.createElement("span"); n.className="wc-skeleton-line "+width; return n; };
  const stack = (...children) => { const n=document.createElement("div"); n.className="wc-skeleton-stack"; n.append(...children); return n; };
  const markBusy = el => { el.setAttribute("aria-busy","true"); el.dataset.wcSkeleton="1"; };
  const clearBusy = el => { el.removeAttribute("aria-busy"); delete el.dataset.wcSkeleton; };

  function itemList(el, count=3) {
    const wrap=document.createElement("div"); wrap.className="wc-skeleton-list";
    for(let i=0;i<count;i++){
      const row=document.createElement("div"); row.className="wc-skeleton-item";
      const avatar=document.createElement("span"); avatar.className="wc-skeleton-avatar";
      row.append(avatar,stack(line(i===1?"medium":"long"),line("short")));
      wrap.append(row);
    }
    el.replaceChildren(wrap);
  }
  function productGrid(el, count=4) {
    const wrap=document.createDocumentFragment();
    for(let i=0;i<count;i++){
      const card=document.createElement("div"); card.className="wc-skeleton-card";
      card.append(stack(line("medium"),line("long")));
      const foot=document.createElement("div"); foot.className="wc-skeleton-card-foot";
      foot.append(stack(line("short")),Object.assign(document.createElement("span"),{className:"wc-skeleton-chip"}));
      card.append(foot); wrap.append(card);
    }
    el.replaceChildren(wrap);
  }
  function historyList(el,count=3) {
    const wrap=document.createDocumentFragment();
    for(let i=0;i<count;i++){
      const row=document.createElement("div"); row.className="wc-skeleton-item";
      row.append(stack(line(i===1?"medium":"long"),line("short")),line("short"));
      wrap.append(row);
    }
    el.replaceChildren(wrap);
  }
  function textPlaceholder(el,width="long") {
    const n=document.createElement("span"); n.className="wc-skeleton-text"; n.style.width=width==="short"?"64px":width==="medium"?"110px":"150px";
    el.replaceChildren(n);
  }
  function apply(el) {
    if(!el || el.dataset.wcSkeleton==="1") return;
    const id=el.id, cls=el.classList;
    if(id==="products"){
      productGrid(el,4);
    } else if(id==="adminProducts"){
      historyList(el,3);
    } else if(["notices","history","users","orders","adminNotices","adminList","roomList","messages","userList","selectedUserList","chatList","memoList","ideasList"].includes(id) || cls.contains("app-list") || cls.contains("list") || cls.contains("room-list")){
      if(id==="messages" || id==="roomList" || id==="chatList") itemList(el,3);
      else historyList(el,3);
    } else if(id==="balance"){
      const n=document.createElement("span"); n.className="wc-skeleton-balance"; el.replaceChildren(n);
    } else if(id==="member" || id==="signedStatus" || id==="userLabel" || id==="welcome" || id==="loading" || id==="authLabel" || id==="profileStudentName"){
      textPlaceholder(el,id==="loading"?"medium":"long");
    } else if(id.startsWith("stat")){
      const n=document.createElement("span"); n.className="wc-skeleton-stat"; el.replaceChildren(n);
    } else if(el.matches(".empty,.empty-rooms")){
      const host=el.parentElement;
      if(host?.id==="products") productGrid(host,4);
      else if(host?.id==="adminProducts") historyList(host,3);
      else if(host?.id==="roomList" || host?.id==="messages") itemList(host,3);
      else historyList(host||el,3);
      markBusy(host||el);
      return;
    } else {
      const hint=(id+" "+(el.className||"")).toLowerCase();
      if(/product|catalog|card-grid/.test(hint)) productGrid(el,4);
      else if(/message|chat|room/.test(hint)) itemList(el,3);
      else if(/list|history|record|notice|user|order|memo|idea/.test(hint)) historyList(el,3);
      else textPlaceholder(el,"medium");
    }
    markBusy(el);
  }
  const loadingText = /불러오는\s*중|로딩\s*중|확인\s*중|회원\s*확인\s*중|인증\s*확인\s*중|조회\s*중|가져오는\s*중/i;
  function scanLoadingNodes(root=document) {
    const nodes=[];
    if(root?.nodeType===Node.ELEMENT_NODE) nodes.push(root);
    if(root?.querySelectorAll) nodes.push(...root.querySelectorAll("*"));
    for(const el of nodes) {
      if(!el || el.id==="mgOnlineStatus" || el.dataset?.wcSkeleton==="1" || el.closest?.('[data-wc-skeleton="1"]')) continue;
      if(el.children.length || !loadingText.test((el.textContent||"").trim())) continue;
      let target=el;
      const parent=el.parentElement;
      if(parent && parent.children.length<=1 && ["userList","selectedUserList","products","adminProducts","notices","history","users","orders","adminNotices","adminList","roomList","messages","chatList","memoList","ideasList"].includes(parent.id)) target=parent;
      else if(parent && /(?:^|\s)(?:list|grid|items|records|messages|rooms)(?:\s|$)/i.test(parent.className||"") && parent.children.length<=3) target=parent;
      apply(target);
    }
  }

  function initialScan(root=document) {
    const targets=root.querySelectorAll ? root.querySelectorAll(
      "#products>.empty,#adminProducts>.empty,#notices>.empty,#history>.empty,#users>.empty,#orders>.empty,#adminNotices>.empty,#adminList>.empty,#roomList>.empty-rooms,#messages>.empty-rooms,#userList,#selectedUserList,#balance,#member,#signedStatus,#userLabel,#welcome,#loading,#authLabel,#profileStudentName,[id^=stat],#products,#adminProducts,#notices,#history,#users,#orders,#adminNotices"
    ) : [];
    targets.forEach(el=>{
      if(el.matches("#userList,#selectedUserList") && (el.children.length || !/로딩|불러오는|확인/.test(el.textContent))) return;
      if(["products","adminProducts","notices","history","users","orders","adminNotices"].includes(el.id) && el.children.length) return;
      if(el.matches("#balance") && el.textContent.trim()!=="—" && el.textContent.trim()!=="") return;
      if(el.matches("#member,#signedStatus,#userLabel,#welcome,#loading,#authLabel,#profileStudentName") && !/불러오는|확인|회원 확인|인증 확인/.test(el.textContent)) return;
      if(el.matches("[id^=stat]") && el.textContent.trim()!=="—" && el.textContent.trim()!=="") return;
      apply(el);
    });
  }

  // Convert known Firebase loading placeholders using each page's actual layout.
  initialScan();
  scanLoadingNodes();
  const observer=new MutationObserver(records=>{
    for(const record of records){
      if(record.type==="childList"){
        const target=record.target;
        if(target?.nodeType===Node.ELEMENT_NODE && target.dataset?.wcSkeleton==="1" && !target.querySelector(".wc-skeleton,.wc-skeleton-list,.wc-skeleton-card,.wc-skeleton-text,.wc-skeleton-balance,.wc-skeleton-stat,.wc-skeleton-item,.wc-skeleton-line,.wc-skeleton-chip")){
          clearBusy(target);
        }
        for(const node of record.addedNodes) if(node.nodeType===Node.ELEMENT_NODE) { initialScan(node); scanLoadingNodes(node); }
        if(target?.nodeType===Node.ELEMENT_NODE) scanLoadingNodes(target);
      }
      if(record.type==="characterData"){
        const el=record.target.parentElement;
        if(el) scanLoadingNodes(el);
      }
    }
  });
  observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true});

  window.FirebaseSkeleton={
    show(target,options={}){
      const el=typeof target==="string"?$(target):target;if(!el)return null;
      const kind=options.kind || (el.id==="products"?"products":el.id==="balance"?"balance":el.id==="member"?"text":"list");
      if(kind==="products")productGrid(el,options.count||4);
      else if(kind==="balance"){const n=document.createElement("span");n.className="wc-skeleton-balance";el.replaceChildren(n);}
      else if(kind==="text")textPlaceholder(el,options.width||"long");
      else if(kind==="history")historyList(el,options.count||3);
      else itemList(el,options.count||3);
      markBusy(el);return el;
    },
    hide(target){const el=typeof target==="string"?$(target):target;if(el)clearBusy(el);}
  };
})();