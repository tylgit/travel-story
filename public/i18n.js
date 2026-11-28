// ===== 발걸음 이야기 한국어 / English 화면 전환 (17판, 자서전 앱 70판 방식) =====
// 한국어 화면은 그대로 두고, English를 고르면 화면에 나오는 한국어 글을 사전(i18n_en.js)으로 바꿔 보여 줍니다.
// 사전에 없는 글은 한국어 그대로 남고, window.__i18nMissing 에 모입니다(번역 보충용).
(function(){
  let lang = "ko";
  try {
    const q = new URLSearchParams(location.search).get("lang");
    if (q === "en" || q === "ko") localStorage.setItem("walk_lang", q);
    lang = localStorage.getItem("walk_lang") === "en" ? "en" : "ko";
  } catch(e){}
  window.SS_LANG = lang;
  // 101판: 주소에 ?lang=… 가 붙어 있어도 버튼 한 번에 바뀌도록 주소의 lang 도 함께 바꿈
  window.setLang = function(l){ l = l === "en" ? "en" : "ko"; try { localStorage.setItem("walk_lang", l); } catch(e){}
    try { const u = new URL(location.href); if (u.searchParams.has("lang")) { u.searchParams.set("lang", l); location.replace(u.toString()); return; } } catch(e){}
    location.reload(); };
  const K = /[가-힣]/;
  const INL = new Set(["B","STRONG","I","EM","SPAN","BR","SMALL","A","IMG","CODE","KBD","U","MARK","SUP","SUB","S"]);
  const SKIP = new Set(["SCRIPT","STYLE","TEXTAREA","INPUT"]);
  const norm = s => s.replace(/\s+/g, " ").trim();
  const missing = window.__i18nMissing = new Set();
  const D = () => window.I18N_EN || { text:{}, html:{}, attr:{}, re:[] };

  function tr(s){
    if (s == null) return s; s = String(s);
    if (window.__i18nDry) { const t = tr0(s); return s; }
    return tr0(s);
  }
  function tr0(s){
    if (!K.test(s)) return s;
    const d = D(), m = s.match(/^(\s*)([\s\S]*?)(\s*)$/), core = norm(m[2]);
    if (d.text[core] != null) return m[1] + d.text[core] + m[3];
    if (d.attr[core] != null) return m[1] + d.attr[core] + m[3];
    for (const [re, rep] of d.re) { if (re.test(core)) return m[1] + core.replace(re, rep) + m[3]; }
    // 여러 줄 글: 줄마다 번역
    if (core.includes("\n") || /\n/.test(m[2])) {
      const lines = m[2].split("\n"); if (lines.length > 1) return m[1] + lines.map(l => tr0(l)).join("\n") + m[3];
    }
    missing.add(core); return s;
  }
  window.trEn = tr;   // 영어 책·영상은 화면 언어와 상관없이 씀
  window.tr = s => s;
  if (lang !== "en") return;
  window.tr = tr;
  document.documentElement.lang = "en";
  document.documentElement.classList.add("lang-en", "i18n-wait");

  function unitOf(node){ let el = node.nodeType === 1 ? node : node.parentElement; while (el && INL.has(el.tagName)) el = el.parentElement; return el; }
  function doUnit(el){
    if (!el || SKIP.has(el.tagName) || !K.test(el.textContent)) return false;
    const h = D().html[norm(el.innerHTML)];
    if (h != null) { if (!window.__i18nDry) el.innerHTML = h; return true; }
    if (window.__i18nDry && el.children.length && [...el.children].every(c => INL.has(c.tagName)) && !el.querySelector('[translate="no"],img,button,input')) missing.add("H:" + norm(el.innerHTML));
    return false;
  }
  function doAttrs(el){
    for (const a of ["aria-label","placeholder","title","alt","data-q"]) { const v = el.getAttribute && el.getAttribute(a); if (v && K.test(v)) { const t = tr(v); if (t !== v) el.setAttribute(a, t); } }
    if (el.tagName === "INPUT" && (el.type === "button" || el.type === "submit") && K.test(el.value)) { const t = tr(el.value); if (t !== el.value) el.value = t; }
  }
  const mine = n => { const el = n.nodeType === 1 ? n : n.parentElement; return !!(el && el.closest && el.closest('[translate="no"]')); };
  function walk(root){
    if (!root || mine(root)) return;
    if (root.nodeType === 3) { const u = unitOf(root); if (u && doUnit(u)) return; if (K.test(root.nodeValue) && !(u && SKIP.has(u.tagName))) { const t = tr(root.nodeValue); if (t !== root.nodeValue) root.nodeValue = t; } return; }
    if (root.nodeType !== 1) return;
    doAttrs(root);
    if (SKIP.has(root.tagName)) return;
    if (!INL.has(root.tagName) && doUnit(root)) { root.querySelectorAll("*").forEach(doAttrs); return; }
    for (const c of [...root.childNodes]) walk(c);
  }
  window.trDom = walk;
  // 통째로 만든 HTML 문서(완성본 등)를 영어로 옮김
  window.trHtml = function(html){
    try {
      const doc = new DOMParser().parseFromString(html, "text/html");
      walk(doc.body); if (K.test(doc.title)) doc.title = tr(doc.title);
      doc.documentElement.lang = "en";
      return "<!DOCTYPE html>\n" + doc.documentElement.outerHTML;
    } catch(e){ return html; }
  };

  let busy = false;
  const mo = new MutationObserver(list => {
    if (busy) return; busy = true;
    try {
      for (const r of list) {
        if (r.type === "characterData") walk(r.target);
        else if (r.type === "attributes") doAttrs(r.target);
        else r.addedNodes.forEach(n => { const u = unitOf(n); if (u && u !== n && doUnit(u)) return; walk(n); });
      }
    } finally { busy = false; }
  });
  function start(){
    walk(document.body);
    if (K.test(document.title)) document.title = tr(document.title);
    mo.observe(document.body, { subtree:true, childList:true, characterData:true, attributes:true, attributeFilter:["aria-label","placeholder","title","alt","data-q"] });
    document.documentElement.classList.remove("i18n-wait");
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
  setTimeout(() => document.documentElement.classList.remove("i18n-wait"), 1500);

  const _c = window.confirm, _a = window.alert, _p = window.prompt;
  window.confirm = m => _c.call(window, tr(m));
  window.alert = m => _a.call(window, tr(m));
  window.prompt = (m, d) => _p.call(window, tr(m), d);
})();
