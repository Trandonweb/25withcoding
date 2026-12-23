/* 25withcoding Firebase skeleton UI */
(() => {
  "use strict";
  if (window.__25wcFirebaseSkeletonInstalled) return;
  window.__25wcFirebaseSkeletonInstalled = true;

  const style = document.createElement("style");
  style.textContent = `
    .firebase-skeleton{display:flex;flex-direction:column;gap:10px;width:100%;padding:4px 0}
    .firebase-skeleton--inline{display:inline-flex;vertical-align:middle;width:clamp(76px,34%,150px);min-width:76px;padding:0;gap:0}
    .firebase-skeleton__line{display:block;height:12px;max-width:100%;border-radius:7px;background:linear-gradient(100deg,rgba(127,127,127,.10) 20%,rgba(127,127,127,.22) 38%,rgba(127,127,127,.10) 58%);background-size:220% 100%;animation:firebaseSkeletonShimmer 1.25s ease-in-out infinite}
    .firebase-skeleton--inline .firebase-skeleton__line{height:11px;width:100%}
    .firebase-skeleton__line:nth-child(1){width:88%}
    .firebase-skeleton__line:nth-child(2){width:66%}
    .firebase-skeleton__line:nth-child(3){width:78%}
    .firebase-skeleton--rows{display:grid;grid-template-columns:1fr;gap:12px;padding:8px 0}
    #loading>.firebase-skeleton{width:min(100%,280px);margin-inline:auto}
    .firebase-skeleton__row{display:grid;grid-template-columns:36px minmax(0,1fr);gap:12px;align-items:center;padding:13px;border:1px solid color-mix(in srgb,currentColor 10%,transparent);border-radius:12px}
    .firebase-skeleton__avatar{width:36px;height:36px;border-radius:50%;background:rgba(127,127,127,.15);animation:firebaseSkeletonPulse 1.25s ease-in-out infinite}
    .firebase-skeleton__body{display:grid;gap:8px}
    .firebase-skeleton__body .firebase-skeleton__line{height:10px}
    @keyframes firebaseSkeletonShimmer{to{background-position-x:-220%}}
    @keyframes firebaseSkeletonPulse{50%{opacity:.48}}
    @media(prefers-reduced-motion:reduce){.firebase-skeleton__line,.firebase-skeleton__avatar{animation:none}}
  `;
  (document.head || document.documentElement).appendChild(style);

  const loadingText = /^(?:.*?)(?:불러오는 중(?:입니다)?|로딩\s*중|확인(?:하는)?\s*중)[.…\s]*$/i;
  const listTargets = new Set(["userList","selectedUserList","products","adminList","cloud","detailList","closedList","excludedUsers","ideasList","memoList","messageList","chatList"]);

  function makeSkeleton(rows, inline) {
    const root = document.createElement(inline ? "span" : "div");
    root.className = "firebase-skeleton" + (inline ? " firebase-skeleton--inline" : " firebase-skeleton--rows");
    root.setAttribute("aria-label", "데이터 불러오는 중");
    root.setAttribute("role", "status");
    const count = inline ? 1 : Math.max(2, Math.min(rows || 3, 5));
    for (let i=0;i<count;i++) {
      if (!inline && rows > 1) {
        const row = document.createElement("div");
        row.className = "firebase-skeleton__row";
        const avatar = document.createElement("span");
        avatar.className = "firebase-skeleton__avatar";
        const body = document.createElement("span");
        body.className = "firebase-skeleton__body";
        const first = document.createElement("span");
        first.className = "firebase-skeleton__line";
        const second = document.createElement("span");
        second.className = "firebase-skeleton__line";
        body.append(first, second);
        row.append(avatar, body);
        root.appendChild(row);
      } else {
        const line = document.createElement("span");
        line.className = "firebase-skeleton__line";
        root.appendChild(line);
      }
    }
    return root;
  }

  function process(node) {
    if (!node || node.nodeType !== Node.TEXT_NODE) return;
    const text = node.nodeValue.trim();
    if (!loadingText.test(text)) return;
    const parent = node.parentElement;
    if (!parent || parent.closest("script,style,textarea,input,select,option,.firebase-skeleton")) return;
    if (parent.children.length) return;
    const inline = !listTargets.has(parent.id) &&
      !["DIV","SECTION","ARTICLE","MAIN","UL","OL"].includes(parent.tagName) &&
      !parent.classList.contains("empty");
    const rows = listTargets.has(parent.id) || parent.classList.contains("empty") ? 3 : 1;
    parent.replaceChildren(makeSkeleton(rows, inline));
    parent.dataset.firebaseSkeleton = "true";
    parent.setAttribute("aria-busy", "true");
  }

  function scan(root) {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) { process(root); return; }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(process);
  }

  scan(document.documentElement);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "characterData") process(record.target);
      if (record.type === "childList" && record.target?.nodeType === Node.ELEMENT_NODE &&
          record.target.dataset?.firebaseSkeleton === "true" &&
          !record.target.querySelector(".firebase-skeleton")) {
        record.target.removeAttribute("aria-busy");
        delete record.target.dataset.firebaseSkeleton;
      }
      for (const added of record.addedNodes) scan(added);
    }
  });
  observer.observe(document.documentElement, {subtree:true,childList:true,characterData:true});

  window.FirebaseSkeleton = {
    show(target, options = {}) {
      const element = typeof target === "string" ? document.querySelector(target) : target;
      if (!element) return null;
      const rows = Math.max(1, Math.min(Number(options.rows) || 3, 5));
      element.replaceChildren(makeSkeleton(rows, options.inline === true));
      element.setAttribute("aria-busy", "true");
      element.dataset.firebaseSkeleton = "true";
      return element;
    },
    hide(target) {
      const element = typeof target === "string" ? document.querySelector(target) : target;
      if (!element) return;
      element.removeAttribute("aria-busy");
      delete element.dataset.firebaseSkeleton;
    }
  };
})();