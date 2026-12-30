"use strict";

// Multi-language UI translation engine.
// Source strings in HTML/JS/modules are in Spanish; default UI language is English ("en"),
// with Bahasa Indonesia ("id") selectable and automatic fallback to English so Spanish never leaks.
const I18N = (() => {
  const stored = localStorage.getItem("osint-lang");
  const lang = stored === "id" ? "id" : "en";
  const locale = lang === "id" ? "id-ID" : "en-US";
  const registries = {};
  let primary = null;
  let fallback = null;
  const missing = new Set();
  const SPANISH = /[áéíóúñ¿¡]|\b(de|del|los|las|una|con|sin|para|que|por|sus|nodos?|cuentas?|buscar|investigar|caso)\b/i;
  const SKIP = "textarea, input, script, style, code, [data-notr], .det-title, .det-value, .leaflet-attribution-flag";

  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  function compileDict(dict) {
    const exact = new Map();
    const keys = new Map();
    const patterns = [];
    for (const [es, target] of Object.entries(dict.text || {})) {
      if (es.includes("{}")) {
        const parts = es.split("{}");
        const re = new RegExp("^" + parts.map(escRe).join("(.+?)") + "$", "s");
        patterns.push({ re, en: target, lit: parts.reduce((n, p) => n + p.length, 0) });
      } else {
        exact.set(es, target);
      }
    }
    for (const [es, target] of Object.entries(dict.keys || {})) {
      keys.set(es, target);
    }
    patterns.sort((a, b) => b.lit - a.lit);
    return { exact, keys, patterns };
  }

  function register(code, dict) {
    registries[code] = dict;
    primary = null;
    fallback = null;
  }

  function load(dict) {
    register("en", dict);
  }

  function ensureCompiled() {
    if (!primary) {
      const pDict = registries[lang] || registries.en || { text: {}, keys: {} };
      primary = compileDict(pDict);
    }
    if (fallback === null && lang !== "en" && registries.en) {
      fallback = compileDict(registries.en);
    }
  }

  function lookupIn(bundle, s) {
    if (!bundle) return null;
    if (bundle.exact.has(s)) return bundle.exact.get(s);
    const low = s.charAt(0).toUpperCase() + s.slice(1);
    if (low !== s && bundle.exact.has(low)) {
      const t = bundle.exact.get(low);
      return t.charAt(0).toLowerCase() + t.slice(1);
    }
    if (bundle.keys.has(s)) return bundle.keys.get(s);
    return null;
  }

  function fill(p, m, depth) {
    let i = 1, partial = false;
    const out = p.en.replace(/\{\}/g, () => {
      const v = m[i++] ?? "";
      const t = v.trim() && trCore(v.trim(), depth + 1);
      if (t == null && SPANISH.test(v)) partial = true;
      return t ?? v;
    });
    return partial && p.lit <= 4 ? null : out;
  }

  function trCore(s, depth = 0) {
    ensureCompiled();
    let hit = lookupIn(primary, s);
    if (hit != null) return hit;
    hit = lookupIn(fallback, s);
    if (hit != null) return hit;

    if (/\s{2,}|\n/.test(s) && depth === 0) {
      const flat = trCore(s.replace(/\s+/g, " "), 1);
      if (flat != null) return flat;
    }
    if (s.length > 1 && s.endsWith(":")) {
      const t = trCore(s.slice(0, -1), depth + 1);
      if (t != null) return t + ":";
    }

    for (const bundle of [primary, fallback]) {
      if (!bundle) continue;
      for (const p of bundle.patterns) {
        const m = s.match(p.re);
        const out = m && fill(p, m, depth);
        if (out != null) return out;
      }
    }

    if (depth < 3) {
      for (const sep of [" · ", "\n", "; ", ", "]) {
        if (!s.includes(sep)) continue;
        const segs = s.split(sep);
        const out = segs.map((x) => (x.trim() ? trCore(x.trim(), depth + 1) ?? x : x));
        if (!out.some((x, i) => x !== segs[i])) continue;
        if (sep === ", " && out.some((x, i) => x === segs[i] && SPANISH.test(x))) continue;
        return out.join(sep);
      }
    }
    return null;
  }

  /** Translate full text while preserving leading/trailing whitespace. */
  function tr(text) {
    if (text == null) return text;
    const s = String(text);
    const core = s.trim();
    if (!core || !/[A-Za-zÁ-ú]/.test(core)) return s;
    const out = trCore(core);
    if (out == null) {
      if (SPANISH.test(core) && core.length < 400) missing.add(core);
      return s;
    }
    return s.replace(core, out);
  }

  /** Field names (left column of attribute tables). */
  function trKey(text) {
    ensureCompiled();
    const core = String(text).trim();
    if (primary.keys.has(core)) return primary.keys.get(core);
    if (fallback && fallback.keys.has(core)) return fallback.keys.get(core);
    return tr(text);
  }

  const isKeyCell = (el) => el && el.tagName === "TD" && !el.previousElementSibling && el.closest("table.attrs, table.kv");

  function translateNode(node) {
    if (node.nodeType === 3) {
      const parent = node.parentElement;
      if (!parent || parent.closest(SKIP)) return;
      const t = isKeyCell(parent) ? trKey(node.nodeValue) : tr(node.nodeValue);
      if (t !== node.nodeValue) node.nodeValue = t;
      return;
    }
    if (node.nodeType !== 1 || node.closest("[data-notr]")) return;
    for (const a of ["title", "placeholder", "aria-label"]) {
      const v = node.getAttribute(a);
      if (v) { const t = tr(v); if (t !== v) node.setAttribute(a, t); }
    }
    if (node.matches(SKIP)) return;
    for (const c of node.childNodes) translateNode(c);
  }

  function translateTree(root) {
    if (!root) return;
    translateNode(root);
  }

  function start() {
    ensureCompiled();
    document.documentElement.lang = lang;
    document.title = tr(document.title);
    translateTree(document.body);
    new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === "childList") m.addedNodes.forEach(translateNode);
        else if (m.type === "characterData") translateNode(m.target);
        else if (m.type === "attributes") {
          const v = m.target.getAttribute(m.attributeName);
          if (v && !m.target.closest("[data-notr]")) { const t = tr(v); if (t !== v) m.target.setAttribute(m.attributeName, t); }
        }
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ["title", "placeholder", "aria-label"] });
    const multi = (m) => String(m ?? "").split("\n").map((l) => tr(l)).join("\n");
    const p = window.prompt.bind(window), c = window.confirm.bind(window), a = window.alert.bind(window);
    window.prompt = (m, d) => p(multi(m), d);
    window.confirm = (m) => c(multi(m));
    window.alert = (m) => a(multi(m));
  }

  /** Translate a complete HTML document (report). */
  function translateHtml(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.documentElement.lang = lang;
    doc.title = tr(doc.title);
    translateTree(doc.body);
    return "<!doctype html>" + doc.documentElement.outerHTML;
  }

  async function setLang(l) {
    const next = l === "id" ? "id" : "en";
    localStorage.setItem("osint-lang", next);
    try {
      const token = document.querySelector('meta[name="osint-token"]')?.content || "";
      await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...(token ? { "X-Osint-Token": token } : {}) },
        body: JSON.stringify({ lang: next }),
      });
    } catch { /* AI language syncs next time */ }
    location.reload();
  }

  return { lang, locale, register, load, tr, trKey, translateTree, translateHtml, start, setLang, missing };
})();
