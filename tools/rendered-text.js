/* Finds outside website / domain names in text the site renders.

   Rendered: part and model names, notes, notices, catalogue labels, cross-
   reference numbers and lookup tables in data.js, data-equip.js, data-bnf.js
   (belts / impellers, the catalogue categories, BNF PLUS stock tags),
   data-dive.js (dive O-rings) and data-wave2.js (Wave 2 vehicles:
   generations, fits text, what we quote), plus the
   UI copy in app.js (string and template literals) and index.html (markup,
   minus <link>/<script src> tags and xmlns). Not rendered, so not scanned:
   source_url, sources, catalogue_url, manual_url, sheesha_url, EQUIP.urls,
   p.src, ids and fit lists. Those may keep outside URLs as internal data.

   A hit is a hostname (parsunparts.com, honda.mv, www.x), a pasted URL, or the
   name of a site the data itself links to (partsvu, webike, mototh,
   bike-parts-honda: the hostname labels from the internal URLs, minus maker
   names such as Honda or Cummins). Allowed: avas.parts (and its subdomains /
   order@ address), bearing.wiki, wa.me, and the Turnstile script host.

     const { renderedDomainHits } = require("./tools/rendered-text");
     renderedDomainHits(rootDir)  // [{ where, found, text }]  */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const TLD = "com|net|org|mv|eu|co|uk|th|vn|jp|io|parts|wiki|me|shop|store|info|biz|de|fr|au|in|cn|tw|my|id|ph|sg|nz|us|ca|hu|ru|tv|app|dev|site|online|za|plus";  // plus: bnf.plus
const HOST = new RegExp(`(?:https?://|www\\.)[^\\s)"'<>]*|\\b(?:[a-z0-9-]+\\.)+(?:${TLD})\\b`, "gi");
const ALLOWED = /^(?:(?:[a-z0-9-]+\.)*avas\.parts|bearing\.wiki|wa\.me|https:\/\/wa\.me\/.*|challenges\.cloudflare\.com|https:\/\/challenges\.cloudflare\.com\/.*|https:\/\/(?:api\.)?avas\.parts\/?.*)$/i;
/* Rendered data fields. Lookup tables (CATS, FAMILY, GROUP, ZONES, verticals,
   cats) are rendered whole. */
const FIELDS = ["name", "note", "notice", "catalogue_name", "catalogue", "engine", "kind",
  "model_number", "aka", "alts", "oem", "years", "size", "unit", "units", "tagline", "hours", "email",
  "use", "material", "brand", "title", "fitText", "machine_type", "chassis"];

function load(root) {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, "data.js"), "utf8") +
    "\n;globalThis.__D = {MODELS, PARTS, CATS, ZONES, FAMILY, GROUP, SHOP};", ctx);
  vm.runInContext(fs.readFileSync(path.join(root, "data-equip.js"), "utf8") + "\n;globalThis.__E = EQUIP;", ctx);
  const bnf = path.join(root, "data-bnf.js");
  if (fs.existsSync(bnf)) vm.runInContext(fs.readFileSync(bnf, "utf8") + "\n;globalThis.__B = BNF;", ctx);
  const dive = path.join(root, "data-dive.js");
  if (fs.existsSync(dive)) vm.runInContext(fs.readFileSync(dive, "utf8") + "\n;globalThis.__V = DIVE;", ctx);
  const w2 = path.join(root, "data-wave2.js");
  if (fs.existsSync(w2)) vm.runInContext(fs.readFileSync(w2, "utf8") + "\n;globalThis.__W = WAVE2;", ctx);
  return { D: ctx.__D, E: ctx.__E, B: ctx.__B || null, V: ctx.__V || null, W: ctx.__W || null };
}

/* Second-level labels of every host the internal URL data points at. */
function siteLabels(D, E) {
  const urls = [...E.urls];
  const add = (u) => { if (typeof u === "string" && /^https?:/.test(u)) urls.push(u); };
  for (const p of D.PARTS) { add(p.source_url); (p.sources || []).forEach(add); }
  for (const m of [...D.MODELS, ...E.models]) {
    add(m.catalogue_url); add(m.manual_url); add(m.sheesha_url);
    if (m.sold_by_sheesha_as) add(m.sold_by_sheesha_as.url);
  }
  const makers = new Set([...D.MODELS, ...E.models].map(m => m.brand.toLowerCase().replace(/[^a-z0-9]/g, "")));
  makers.add("brp"); // Sea-Doo's maker, named as a maker in notes
  const labels = new Set();
  for (const u of urls) {
    let h;
    try { h = new URL(u).hostname.replace(/^www\./, "").split("."); } catch { continue; }
    const i = h.length > 2 && /^(co|com|org|net|gov|ac)$/.test(h[h.length - 2]) ? h.length - 3 : h.length - 2;
    if (h[i] && !makers.has(h[i].replace(/-/g, ""))) labels.add(h[i]);
  }
  return [...labels];
}

/* scan(text, where): the per-string check. walk / fields feed it every
   rendered string of a value. */
function walk(o, where, scan) {
  if (typeof o === "string") scan(o, where);
  else if (Array.isArray(o)) o.forEach((x, i) => walk(x, `${where}[${i}]`, scan));
  else if (o && typeof o === "object") for (const k of Object.keys(o)) walk(o[k], `${where}.${k}`, scan);
}

function fields(o, where, scan) {
  for (const k of FIELDS) if (k in o) walk(o[k], `${where}.${k}`, scan);
}

/* String and template-literal text of a JS source, without ${...} code.
   A small lexer: comments, regex literals and nested templates are skipped. */
function jsLiterals(src) { return jsTokens(src).filter(t => t.kind !== "comment").map(t => t.text); }

/* Same lexer, every token: { kind: "string" | "template" | "comment", text,
   key } — key: a quoted string used as an object key ("bnf": {...}). */
function jsTokens(src) {
  const out = [], tpl = [];            // tpl: brace depth per open template
  let i = 0, prev = "(", braces = 0;
  const readStr = (q) => { let j = i + 1, t = "";
    while (j < src.length && src[j] !== q) { if (src[j] === "\\") t += src[j++]; t += src[j++]; }
    const before = src.slice(Math.max(0, i - 40), i); i = j + 1; prev = "a";
    /* key: followed by ":" and not the first branch of a ternary (? "a" : "b") */
    out.push({ kind: "string", text: t, key: /^\s*:/.test(src.slice(i, i + 20)) && !/\?\s*$/.test(before) }); };
  const readTpl = () => { let t = "";
    while (i < src.length) {
      const c = src[i];
      if (c === "\\") { t += src[i] + src[i + 1]; i += 2; continue; }
      if (c === "`") { i++; out.push({ kind: "template", text: t }); prev = "a"; return; }
      if (c === "$" && src[i + 1] === "{") { out.push({ kind: "template", text: t }); i += 2; tpl.push(braces); braces = 0; prev = "("; return; }
      t += c; i++;
    }
    out.push({ kind: "template", text: t }); };
  while (i < src.length) {
    const c = src[i], n = src[i + 1];
    if (c === "/" && n === "/") { const j = src.indexOf("\n", i); const e = j < 0 ? src.length : j; out.push({ kind: "comment", text: src.slice(i + 2, e) }); i = e; continue; }
    if (c === "/" && n === "*") { const j = src.indexOf("*/", i + 2); const e = j < 0 ? src.length : j; out.push({ kind: "comment", text: src.slice(i + 2, e) }); i = e + 2; continue; }
    if (c === "'" || c === '"') { readStr(c); continue; }
    if (c === "`") { i++; readTpl(); continue; }
    if (c === "/" && /[(,=:[!&|?{};+\-*%<>~^]|^$/.test(prev)) {   // regex literal
      let j = i + 1, cls = false;
      while (j < src.length && (cls || src[j] !== "/")) {
        if (src[j] === "\\") j++; else if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false;
        j++;
      }
      i = j + 1; prev = "a"; continue;
    }
    if (c === "{") braces++;
    if (c === "}") { if (!braces && tpl.length) { braces = tpl.pop(); i++; readTpl(); continue; } braces--; }
    if (!/\s/.test(c)) prev = /[\w$)\]]/.test(c) ? "a" : c;
    if (/[\w$]/.test(c)) { const w = /^[\w$]+/.exec(src.slice(i))[0];
      prev = /^(return|typeof|case|in|of|else|void|yield|await)$/.test(w) ? "(" : "a"; i += w.length; continue; }
    i++;
  }
  return out;
}

/* UI copy: string and template literal text in app.js, markup in index.html. */
function uiCopy(root) {
  const lits = jsLiterals(fs.readFileSync(path.join(root, "app.js"), "utf8"));
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<link\b[^>]*>/gi, "")
    .replace(/<script\b[^>]*\bsrc=[^>]*>\s*<\/script>/gi, "")
    .replace(/\sxmlns(?::\w+)?="[^"]*"/g, "");
  return { "app.js": lits, "index.html": [html] };
}

/* Every rendered data string: scan(text, where). */
function renderedData(root, scan, loaded = load(root)) {
  const { D, E, B, V, W } = loaded;
  D.PARTS.forEach(p => fields(p, `data.js PARTS ${p.id}`, scan));
  D.MODELS.forEach(m => fields(m, `data.js MODELS ${m.id}`, scan));
  fields(D.SHOP, "data.js SHOP", scan);
  for (const k of ["CATS", "ZONES", "FAMILY", "GROUP"]) walk(D[k], `data.js ${k}`, scan);
  E.parts.forEach(p => fields(p, `data-equip.js parts ${p.id}`, scan));
  E.models.forEach(m => fields(m, `data-equip.js models ${m.id}`, scan));
  walk(E.verticals, "data-equip.js verticals", scan);
  walk(E.cats, "data-equip.js cats", scan);
  if (B) {
    B.parts.forEach(p => fields(p, `data-bnf.js parts ${p.id}`, scan));
    B.parts.forEach(p => { if (p.bnf) walk(p.bnf, `data-bnf.js parts ${p.id}.bnf`, scan); });
    B.groups.forEach(g => walk(g, `data-bnf.js groups ${g.id}`, scan));
    Object.values(B.xparts).forEach(x => fields(x, `data-bnf.js xparts ${x.id}`, scan));
    walk(B.verticals, "data-bnf.js verticals", scan);
    walk(B.cats, "data-bnf.js cats", scan);
    /* Catalogue categories: names, types, titles, brands, facet values and every
       row's text (number, size, cross refs, description) are rendered. */
    for (const c of B.cv || []) {
      for (const k of ["name", "unit", "types", "names", "brands", "ev", "dims", "facets"]) walk(c[k], `data-bnf.js cv ${c.id}.${k}`, scan);
      c.rows.forEach(r => walk(r.filter(x => typeof x === "string"), `data-bnf.js cv ${c.id} ${r[0]}`, scan));
    }
  }
  if (V) {
    V.parts.forEach(p => fields(p, `data-dive.js parts ${p.id}`, scan));
    V.groups.forEach(g => walk(g, `data-dive.js groups ${g.id}`, scan));
    walk(V.verticals, "data-dive.js verticals", scan);
    walk(V.cats, "data-dive.js cats", scan);
  }
  if (W) {
    /* Wave 2: names, notes, generations, fits text, what we quote, stock tags */
    W.parts.forEach(p => { fields(p, `data-wave2.js parts ${p.id}`, scan); if (p.bnf) walk(p.bnf, `data-wave2.js parts ${p.id}.bnf`, scan); });
    W.models.forEach(m => { fields(m, `data-wave2.js models ${m.id}`, scan); walk(m.gens || [], `data-wave2.js models ${m.id}.gens`, scan); walk(m.ask || {}, `data-wave2.js models ${m.id}.ask`, scan); });
    walk(W.verticals, "data-wave2.js verticals", scan);
    walk(W.cats, "data-wave2.js cats", scan);
  }
  /* Stock tags (p.bnf) on site parts are rendered too. */
  [...D.PARTS, ...E.parts].forEach(p => { if (p.bnf) walk(p.bnf, `${p.vertical ? "data-equip.js" : "data.js"} ${p.id}.bnf`, scan); });
}

function renderedDomainHits(root = path.join(__dirname, "..")) {
  const loaded = load(root);
  const labels = siteLabels(loaded.D, loaded.E).map(l => l.replace(/[-.]/g, "[-. ]?"));
  const labelRe = new RegExp(`\\b(?:${labels.join("|")})\\b`, "gi");
  const hits = [];
  const scan = (text, where) => {
    if (typeof text !== "string" || !text) return;
    const found = [...text.matchAll(HOST)].map(m => m[0]).filter(h => !ALLOWED.test(h));
    for (const m of text.matchAll(labelRe)) found.push(m[0]);
    if (found.length) hits.push({ where, found: [...new Set(found)], text: text.slice(0, 200) });
  };
  renderedData(root, scan, loaded);
  for (const [file, texts] of Object.entries(uiCopy(root))) texts.forEach(t => scan(t, file));
  return hits;
}


/* ---------- No supplier name in anything the site renders or ships ----------
   A hit is "bnf" in any spelling: BNF, bnfplus, BNF PLUS, BNF+, B.N.F, b n f.
   Internal names are kept and skipped: the BNF global, p.bnf / p.bnfImp and
   other identifiers, object keys ("bnf": {...}), the bnf_* category ids,
   class names (.bnfcard, .bnfline), id / data-* attribute values, the
   data-bnf.js filename and build paths (tools/…, src-data/…) in comments. Font data: URIs are dropped before scanning.

     renderedBnfHits(rootDir)          // data, app.js, index.html, dist/*.html
     renderedBnfHits(rootDir, { "dist/avas-parts.html": html })  // in-memory dist */
const BNF_RE = /(?<![a-z0-9])b[\s._+\-]{0,2}n[\s._+\-]{0,2}f/gi;
const DATA_URI = /data:[\w\/+.-]+;base64,[A-Za-z0-9+\/=]+/g;
const FILENAME = /\bdata-bnf\.js\b/g;
const CLASS_SEL = /[.#][\w-]*bnf[\w-]*/gi;                       // .bnfcard, #x-bnf
const ATTR_VAL = /\b(?:class|id|data-[\w-]+)\s*=\s*(?:"[^"]*"?|'[^']*'?)/gi;
const CAT_ID = /\bbnf_[a-z_]+\b/g;
/* Identifiers named in code comments: p.bnf, BNF.links, isBnfV, bnfImp, (bnf: true) */
const CODE_ID = /[\w$]+\.bnf[\w$]*|\bBNF(?=\.[a-z])|\b[a-z][\w$]*Bnf[\w$]*|\bbnf[A-Z][\w$]*|\bBNF_[A-Z]+\b|\bbnf(?=\s*:)/g;

function bnfFound(text) {
  return [...String(text).matchAll(BNF_RE)].map(m => m[0]);
}

/* UI string / template text: markup tags and attribute values out. */
function cleanUiText(t) {
  return t.replace(FILENAME, "").replace(ATTR_VAL, "").replace(/<\/?[a-z][^>]*>?/gi, " ").replace(CLASS_SEL, "").replace(CAT_ID, "");
}
/* Comments may also name build files (tools/build-bnf.js, src-data/bnf/). */
const SRC_PATH = /\b(?:tools|src-data)\/[\w.\/-]*/g;
const cleanComment = (t) => t.replace(FILENAME, "").replace(SRC_PATH, "").replace(CODE_ID, "").replace(CAT_ID, "").replace(CLASS_SEL, "");

/* Inline script: comments and non-key string / template literals. */
function scriptTexts(src) {
  return jsTokens(src).filter(t => !t.key).map(t => t.kind === "comment" ? cleanComment(t.text) : cleanUiText(t.text));
}

/* A whole HTML page: inline <style> (minus selectors), inline <script>
   (comments + literals), and the rest of the markup (text, comments,
   attributes other than class / id / data-*). */
function htmlTexts(html) {
  html = html.replace(DATA_URI, "");
  const out = [];
  html = html.replace(/<style\b[^>]*>([\s\S]*?)<\/style>/gi, (_, css) => { out.push(cleanComment(css.replace(CLASS_SEL, ""))); return " "; });
  html = html.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (_, attrs, js) => {
    if (/\bsrc\s*=/.test(attrs)) { out.push(attrs.replace(/\bsrc\s*=\s*"[^"]*"/i, "")); return " "; }
    out.push(...scriptTexts(js)); return " ";
  });
  out.push(html.replace(ATTR_VAL, "").replace(FILENAME, ""));
  return out;
}

function renderedBnfHits(root = path.join(__dirname, ".."), dist = null) {
  const hits = [];
  const scan = (text, where) => {
    if (typeof text !== "string" || !text) return;
    const found = bnfFound(text);
    if (found.length) {
      const i = text.search(BNF_RE);
      hits.push({ where, found: [...new Set(found)], text: text.slice(Math.max(0, i - 80), i + 120).replace(/\s+/g, " ").trim() });
    }
  };
  renderedData(root, scan);
  jsTokens(fs.readFileSync(path.join(root, "app.js"), "utf8"))
    .filter(t => t.kind !== "comment").forEach(t => scan(cleanUiText(t.text), "app.js"));
  htmlTexts(fs.readFileSync(path.join(root, "index.html"), "utf8")).forEach(t => scan(t, "index.html"));
  if (!dist) {
    dist = {};
    for (const f of ["dist/avas-parts.html", "dist/avas-parts.fragment.html"]) {
      const p = path.join(root, f);
      if (fs.existsSync(p)) dist[f] = fs.readFileSync(p, "utf8");
    }
  }
  for (const [f, html] of Object.entries(dist)) htmlTexts(html).forEach(t => scan(t, f));
  return hits;
}

module.exports = { renderedDomainHits, renderedBnfHits, jsLiterals, jsTokens };

if (require.main === module) {
  const hits = renderedDomainHits();
  for (const h of hits) console.log(`${h.where}: ${h.found.join(", ")}\n    ${h.text}`);
  console.log(hits.length ? `${hits.length} rendered field(s) name an outside site` : "no outside site or domain in rendered text");
  const bnf = renderedBnfHits();
  for (const h of bnf) console.log(`${h.where}: ${h.found.join(", ")}\n    ${h.text}`);
  console.log(bnf.length ? `${bnf.length} rendered text(s) name the supplier (bnf)` : "no supplier name (bnf) in rendered text or dist");
  process.exit(hits.length || bnf.length ? 1 : 0);
}
