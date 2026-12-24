/* avas.parts — part finder, interchange engine, ordering */

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"']/g, c =>
  ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));

const MODEL_BY_ID = Object.fromEntries(MODELS.map(m => [m.id, m]));
const CAT_BY_ID   = Object.fromEntries(CATS.map(c => [c.id, c]));
const PART_BY_ID  = Object.fromEntries(PARTS.map(p => [p.id, p]));

/* ---------- Verticals: bikes live in data.js; everything else (outboards,
   marine diesel, jet skis, generators, pumps, machinery, appliances & tools) is in data-equip.js,
   which is only fetched when someone asks for it. Catalogue products (bnf: true:
   belts, impellers and the catalogue categories, cat: true) are in data-bnf.js,
   fetched the same way. Diving (FKM O-rings in scuba sizes, also
   catalogue stock) is in data-dive.js. Cars & vans, Pick-ups, trucks & buses and Electric
   bikes & three-wheelers (RTI 12438 Wave 2, w2: true) are in data-wave2.js.
   row: the picker row the button sits in. "fix" (What are you fixing?) is for
   vehicles and machines; "product" (Browse by product) is for part types. A new
   product category is one more line with row: "product". ---------- */
const VERTICALS_UI = [
  { id: "bikes",         name: "Motorcycles",            unit: "bike",    pick: "model",          row: "fix" },
  { id: "cars_vans",     name: "Cars & vans",            unit: "vehicle", pick: "model",          row: "fix", w2: true,
    ask: ["chassis number", "chassis number"],
    lede: "Cars, jeeps, vans and ambulances. Pick the make, the model and the generation or chassis code, and we will show you the filter, spark plug, belt and brake pad numbers for it. Most ambulances here are Hiace or LiteAce / TownAce vans, so they take the van parts." },
  { id: "trucks",        name: "Pick-ups, trucks & buses", unit: "vehicle", pick: "model",        row: "fix", w2: true,
    ask: ["chassis number", "chassis number"],
    lede: "Pick-ups, light trucks and buses. Pick the make, the model and the chassis code, and we will show you the filter, spark plug, belt and brake pad numbers for it." },
  { id: "electric",      name: "Electric bikes & three-wheelers", unit: "vehicle", pick: "model", row: "fix", w2: true,
    ask: ["photo or frame number", "frame/serial number"],
    lede: "Electric scooters, cargo three-wheelers and buggies. These makers publish no parts lists, so we quote every part by hand: pick the make and the model, then send us the model and a photo of the old part or the frame number." },
  { id: "outboards",     name: "Outboards",              unit: "engine",  pick: "engine",         row: "fix" },
  { id: "marine_diesel", name: "Marine diesel",          unit: "engine",  pick: "engine",         row: "fix" },
  { id: "jetski",        name: "Jet skis",               unit: "ski",     pick: "ski",            row: "fix" },
  { id: "generators",    name: "Generators",             unit: "set",     pick: "generator set",  row: "fix" },
  { id: "pumps",         name: "Pumps & power products", unit: "machine", pick: "pump or engine", row: "fix" },
  { id: "machinery",     name: "Heavy machinery",        unit: "machine", pick: "machine",        row: "fix" },
  { id: "appliances",    name: "Appliances & tools",     unit: "machine", pick: "model",          row: "fix",
    ask: ["model number", "model number from the rating label"],
    lede: "Power tools, washing machines and air conditioners. Pick the make and the model, and we will show you the exact number from the maker's parts list and what to check before you order." },
  { id: "bearings",      name: "Bearings",               unit: "bearing", pick: "type", row: "product", bnf: true, cat: true,
    hint: "6204 2RS, 30205 or a size such as 25x52x15 (bore × OD × width)" },
  { id: "oil_seals",     name: "Oil seals",              unit: "seal",    pick: "type", row: "product", bnf: true, cat: true,
    hint: "a size such as 35x72x10 (ID × OD × height)" },
  { id: "o_rings",       name: "O-rings & X-rings",      unit: "ring",    pick: "type", row: "product", bnf: true, cat: true,
    hint: "BS-112, AS-010, P20 or ID × CS such as 20x2.5" },
  { id: "filters",       name: "Filters",                unit: "filter",  pick: "type", row: "product", bnf: true, cat: true,
    hint: "the filter number or a cross-reference, such as LF3349 or 1R-0762" },
  { id: "belts",         name: "Belts",                  unit: "belt",    pick: "size",           row: "product", bnf: true },
  { id: "mech_seals",    name: "Mechanical seals",       unit: "seal",    pick: "type", row: "product", bnf: true, cat: true,
    hint: "the seal number (108-20, MG1/109-22) or the shaft size" },
  { id: "lubricants",    name: "Lubricants & greases",   unit: "product", pick: "type", row: "product", bnf: true, cat: true,
    hint: "15W-40, ATF, LGMT 2 or grease" },
  { id: "retaining_rings", name: "Retaining rings",      unit: "ring",    pick: "type", row: "product", bnf: true, cat: true,
    hint: "RTW-20 (internal, for a bore) or STW-20 (external, for a shaft)" },
  { id: "impellers",     name: "Impellers",              unit: "impeller", pick: "engine",        row: "product", bnf: true },
  { id: "sealants",      name: "Sealants & adhesives",   unit: "product", pick: "type", row: "product", bnf: true, cat: true,
    hint: "threadlocker, RTV, epoxy or the Permatex number" },
  { id: "tools",         name: "Tools",                  unit: "tool",    pick: "type", row: "product", bnf: true, cat: true,
    hint: "caliper or filter wrench" },
  { id: "other",         name: "Other & accessories",    unit: "item",    pick: "type", row: "product", bnf: true, cat: true,
    hint: "lock nut, gloves or the part number" },
  { id: "diving",        name: "Diving",                 unit: "O-ring",  pick: "use",            row: "product", bnf: true, dive: true },
];
const VERT_ROWS = { fix: "#vertChips", product: "#prodChips" };
/* Bike models with pop 5 are marked "● common here" and listed first. pop is set
   from the Maldives registration counts by model family (RTI 12438). */
const COMMON_POP = 5;
const VERT_BY_ID = Object.fromEntries(VERTICALS_UI.map(v => [v.id, v]));
const EQ = { loaded: false, loading: null, failed: false, parts: [], models: [], cats: [] };
const BN = { loaded: false, loading: null, failed: false, parts: [], groups: [], cats: [] };
const DV = { loaded: false, loading: null, failed: false, parts: [], groups: [], cats: [] };
const W2 = { loaded: false, loading: null, failed: false, parts: [], models: [], cats: [] };
/* Wave 2 generations (chassis codes) by id: Step 3 picks and the line on each part. */
const GEN_BY_ID = {};
const isEq = (p) => !!p.vertical;
const isBnfV = (v) => !!(VERT_BY_ID[v] && VERT_BY_ID[v].bnf);
const isDiveV = (v) => !!(VERT_BY_ID[v] && VERT_BY_ID[v].dive);
const isW2V = (v) => !!(VERT_BY_ID[v] && VERT_BY_ID[v].w2);
const isBnf = (p) => !!p.sku;                 // a catalogue stock row (belt, impeller, catalogue item or dive O-ring)
/* Catalogue categories (bearings, oil seals, …): type chips, size drill-downs,
   an in-category filter and pages of PAGE cards instead of Step 1 / Step 2. */
const isCatV = (v) => !!(VERT_BY_ID[v] && VERT_BY_ID[v].cat);
const CATV = {};                              // vertical id → compact block from data-bnf.js
const PAGE = 60;
/* What a part is listed under: a belt group (8PK, A section) or the machines it fits. */
const partModels = (p) => p.grp ? [p.grp] : p.fits;
const store = (v) => isW2V(v) ? W2 : isDiveV(v) ? DV : isBnfV(v) ? BN : EQ;
const vertReady = (v) => v === "bikes" || store(v).loaded;

const state = {
  vertical: "bikes",
  brand: null,
  model: null,
  gen: null,       // Wave 2 generation / chassis code (Step 3)
  cat: null,
  q: "",
  f: {},          // catalogue filters: t type, b brand, e material / seal, d1 d2 d3 sizes, stock
  fq: "",         // catalogue in-category filter text
  limit: PAGE,    // cards shown in a paged list
  cart: JSON.parse(localStorage.getItem("avas.cart") || "{}"),
  /* which machine an equipment line was added for, so the WhatsApp order says it */
  ctx: JSON.parse(localStorage.getItem("avas.cartctx") || "{}"),
};

const money = (n) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const hasPrice = (p) => !p.askPrice && typeof p.price === "number";

function priceHTML(p) {
  if (!hasPrice(p)) return `<div class="price ask"><span class="asklab">Ask for price</span></div>`;
  return `<div class="price"><span class="cur">MVR</span><span class="amt">${money(p.price)}</span></div>`;
}

function cartTotals(lines) {
  const pricedLines = lines.filter(({ p }) => hasPrice(p));
  const askQty = lines.filter(({ p }) => !hasPrice(p)).reduce((a, { q }) => a + q, 0);
  const sub = pricedLines.reduce((a, { p, q }) => a + p.price * q, 0);
  const del = zoneFee();
  const gst = Math.round((sub + del) * SHOP.gstRate);
  return { pricedLines, askQty, sub, del, gst, total: sub + del + gst };
}

/* ---------- Part-number parsing: the decoder behind the plate ---------- */
function parsePN(oem) {
  const p = String(oem).split("-");
  if (p.length === 3) {
    /* Honda: 5-digit group, 3-character family. Suzuki 5-5-3 numbers
       (12100-05200-050) share the shape but are not Honda numbers. */
    if (/^\d{5}$/.test(p[0]) && /^[A-Z0-9]{3}$/.test(p[1])) {
      return { style: "honda", segs: [
        { val: p[0], lab: "group",  cls: "g" },
        { val: p[1], lab: "family", cls: "f" },
        { val: p[2], lab: "var",    cls: "r" },
      ], group: p[0], family: p[1] };
    }
    if (FAMILY[p[0]]) {
      return { style: "yamaha", segs: [
        { val: p[0], lab: "family",   cls: "f" },
        { val: p[1], lab: "function", cls: "g" },
        { val: p[2], lab: "var",      cls: "r" },
      ], group: null, family: p[0] };
    }
  }
  return { style: "plain", segs: [{ val: oem, lab: "part no", cls: "g" }], group: null, family: null };
}

function plateHTML(oem, plain) {
  const pn = parsePN(oem);
  return `<span class="plate${plain || pn.style === "plain" ? " plain" : ""}">` +
    pn.segs.map(s => `<span class="seg ${s.cls}"><span class="val">${esc(s.val)}</span><span class="lab">${s.lab}</span></span>`).join("") +
    `</span>`;
}

function decodeHTML(oem) {
  const pn = parsePN(oem);
  const bits = [];
  if (pn.group && GROUP[pn.group]) bits.push(`<b>${esc(GROUP[pn.group])}</b>`);
  if (pn.family && FAMILY[pn.family]) bits.push(esc(FAMILY[pn.family]));
  return bits.length ? `<div class="decode">${bits.join(" · ")}</div>` : "";
}

/* Our own shop codes — tyre sizes, consumables, accessories. There is no
   manufacturer number behind these, so "verify before ordering" would be
   nonsense: we are the ones who assigned them. */
const OWN_SKU = /^(AVS-|\d+\/\d+-\d+|TUBE\b|TL VALVE|DOT \d|CHAIN \d)/;
const isOwnSku = (p) => OWN_SKU.test(p.oem);
/* Dealer-sourced rows carry confirmed:"verify" (seen on a retailer page only),
   which overrides v. */
const isConfirmed = (p) => !!p.v && p.confirmed !== "verify";
const needsCheck = (p) => !isConfirmed(p) && !isOwnSku(p);

/* ---------- Search ---------- */
const squash = (s) => String(s).replace(/[-\/.\s]/g, "");
function haystack(p) {
  const models = p.fits.map(id => MODEL_BY_ID[id] ? MODEL_BY_ID[id].brand + " " + MODEL_BY_ID[id].name : "").join(" ");
  const pn = parsePN(p.oem);
  return [
    p.name, p.oem, p.oem.replace(/-/g, ""), (p.alts || []).join(" "),
    (p.alts || []).map(a => a.replace(/-/g, "")).join(" "),
    models, CAT_BY_ID[p.cat] ? CAT_BY_ID[p.cat].name : "",
    pn.group ? GROUP[pn.group] || "" : "",
    pn.family ? FAMILY[pn.family] || "" : "",
    p.universal ? "universal fits all any bike" : "",
    p.note || "",
    bnfText(p.bnf),
  ].join(" ").toLowerCase();
}

/* Stock tag numbers, so a stock SKU, their number or a bearing
   designation ("6201") finds the part. Never a price. */
function bnfText(b) {
  if (!b) return "";
  return [b.sku, b.brand, b.pn, b.pn ? squash(b.pn) : "", b.designation,
    ...(b.matches || []).map(m => `${m.sku} ${m.brand} ${m.pn}`)].filter(Boolean).join(" ");
}
PARTS.forEach(p => { p._h = haystack(p); });

/* Equipment parts: number as printed and with dashes/slashes/spaces removed,
   alternates, catalogue name, and every fitted machine's name, model number and
   engine code — buyers search by "KTA19", "6HYM", "PC200-8", "WB30XT3". */
function eqModelText(m) {
  return [m.brand, m.name, m.model_number, m.engine, m.kind, m.catalogue, (m.aka || []).join(" ")].filter(Boolean).join(" ");
}
function eqHaystack(p) {
  const v = VERT_BY_ID[p.vertical];
  return [
    p.name, p.oem, squash(p.oem), (p.alts || []).join(" "), (p.alts || []).map(squash).join(" "),
    p.catalogue_name || "",
    p.fits.map(id => MODEL_BY_ID[id] ? eqModelText(MODEL_BY_ID[id]) : "").join(" "),
    CAT_BY_ID[p.cat] ? CAT_BY_ID[p.cat].name : "", v ? v.name : "",
    p.note || "",
    bnfText(p.bnf),
  ].join(" ").toLowerCase();
}

/* Belts, impellers and dive O-rings: the number as printed and squashed
   ("8PK 1440" and "8PK1440"), stock number, brand, size, cross-reference
   numbers, the belt or dive group, any engine an impeller cross-references to,
   and an O-ring's use and search words ("12.42x1.78", "yoke", "tank neck"). */
function bnfHaystack(p) {
  const v = VERT_BY_ID[p.vertical], g = p.grp && MODEL_BY_ID[p.grp];
  return [
    p.name, p.oem, squash(p.oem), p.sku, p.alt_sku || "", p.brand, p.size || "",
    p.type || "", p.e || "", p.desc || "", p.d ? dimKeys(p).join(" ") : "",
    (p.alts || []).join(" "), (p.alts || []).map(squash).join(" "),
    p.use || "", p.material || "", p.find || "",
    /* a dive O-ring's own use is searched, not its group ("DIN and yoke …") */
    g && !p.use ? `${g.name} ${g.title || ""}` : "",
    p.fits.map(id => MODEL_BY_ID[id] ? eqModelText(MODEL_BY_ID[id]) : "").join(" "),
    CAT_BY_ID[p.cat] ? CAT_BY_ID[p.cat].name : "", v ? v.name : "",
  ].join(" ").toLowerCase();
}

/* Wave 2 parts: the equipment haystack plus the part's own generation, its
   chassis codes and fits text ("NCP131", "KDH200", "E12, NE12"). */
function w2Haystack(p) {
  const g = GEN_BY_ID[p.gen];
  return [eqHaystack(p), g ? `${g.name} ${g.chassis.join(" ")}` : "", p.fitText || ""].join(" ").toLowerCase();
}
/* Ask-for-price Wave 2 models (no parts list) are found by make, name, model codes and type. */
const w2ModelHay = (m) => [eqModelText(m), VERT_BY_ID[m.vertical] ? VERT_BY_ID[m.vertical].name : "", "ask for price"].join(" ").toLowerCase();
/* "25x52x15" for a bearing; an O-ring also answers to ID × CS ("20x2.5"). */
function dimKeys(p) {
  const [a, b, c] = p.d;
  if (!a) return [];
  const k = [b && c ? `${a}x${b}x${c}` : b ? `${a}x${b}` : `${a}`];
  if (c && CATV[p.vertical] && CATV[p.vertical].sizeStyle === "oring") k.push(`${a}x${c}`);
  return k;
}

const qTerms = () => { const q = state.q.trim().toLowerCase(); return q ? q.split(/\s+/) : []; };
const termsMatch = (p, terms) => terms.every(t =>
  p._h.includes(t) || (isEq(p) && t.length > 2 && p._h.includes(squash(t))));

/* ---------- Plain-language search ----------
   "360hp yanmar what are the filters", "150 hp yamaha filter", "619 filter
   yanmar": power ratings become an engine search, filler words drop out and
   plurals match the singular. A query with none of these runs exactly as typed;
   whatever the literal query finds always comes first. */
/* Official ratings (metric hp = PS, and kW) from Yanmar spec sheets, searchable
   only. Outboards take theirs from the name ("150–175 hp"); nothing is guessed. */
const MODEL_HP = {
  "yanmar-6aym-wst": [659], "yanmar-6aym-wet": [755, 829], "yanmar-6ch-hte3": [170, 190],
  "yanmar-6ha2m-wht": [350, 278], "yanmar-6ha2m-wdt": [405], "yanmar-6hym-wet": [500, 600, 650, 700],
  "yanmar-4ch": [78, 85], "yanmar-6cxbm-gt": [360, 400, 464, 509],
};
const MODEL_KW = {
  "yanmar-6aym-wst": [485], "yanmar-6aym-wet": [555, 610], "yanmar-6ch-hte3": [125, 140],
  "yanmar-6ha2m-wht": [257, 204], "yanmar-6ha2m-wdt": [298], "yanmar-6hym-wet": [368, 441, 478, 515],
  "yanmar-4ch": [57.4, 62.5], "yanmar-6cxbm-gt": [265, 294, 341, 374],
};
const HP_UNIT = "hp|bhp|mhp|ps|horsepower|kw";
const STOP_WORDS = new Set(("what are is the a an for of to in on my i need want find show me give list please pls " +
  "fits fit fitting does do looking which have has got any some can you with and or").split(" "));
/* filters -> filter, brushes -> brush, batteries -> batter(y|ies). Every result is
   a prefix of the word, so a singular only ever widens the match. */
function singular(w) {
  if (w.length < 4 || !/^[a-z][a-z-]*s$/.test(w) || /(ss|us|is)$/.test(w)) return w;
  if (/ies$/.test(w)) return w.length > 5 ? w.slice(0, -3) : w;
  if (/(ch|sh|x)es$/.test(w)) return w.slice(0, -2);
  return w.slice(0, -1);
}
/* [low, high] power ranges a model answers to. */
function modelHP(m) {
  if (MODEL_HP[m.id]) return MODEL_HP[m.id].map(v => [v, v]);
  if (m.unit !== "hp") return [];
  const r = String(m.name).match(/(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?\s*hp\b/i);
  if (r) return [[+r[1], +(r[2] || r[1])]];
  return typeof m.size === "number" ? [[m.size, m.size]] : [];
}
const inRange = (v, [lo, hi]) => v >= lo - 0.5 && v <= hi + 0.5;
/* Terms -> plan, or null when the query has nothing to reinterpret. models are
   the engines that can carry a rating; litCount is what the literal query found. */
function planSearch(terms, models, litCount) {
  const hp = [], kw = [], toks = [];
  let changed = false;
  for (let i = 0; i < terms.length; i++) {
    const t = terms[i].replace(/[?!,.]+$/, "");
    if (t !== terms[i]) changed = true;
    if (!t) continue;
    let m = t.match(new RegExp(`^(\\d+(?:\\.\\d+)?)-?(${HP_UNIT})$`));
    if (!m && /^\d+(\.\d+)?$/.test(t) && new RegExp(`^(${HP_UNIT})$`).test(terms[i + 1] || "")) { m = [t, t, terms[i + 1]]; i++; }
    if (m) { (m[2] === "kw" ? kw : hp).push(+m[1]); changed = true; continue; }
    toks.push(t);
  }
  const keep = toks.filter(t => !STOP_WORDS.has(t));
  if (keep.length !== toks.length && (keep.length || hp.length || kw.length)) changed = true;
  const words = (keep.length || hp.length || kw.length ? keep : toks).map(t => {
    const s = /\d/.test(t) ? t : singular(t);
    if (s !== t) changed = true;
    return s;
  });
  const brands = new Set(models.map(m => m.brand.toLowerCase()));
  const brandWords = words.filter(w => brands.has(w));
  const nums = words.filter(w => /^\d{2,4}$/.test(w) && +w <= 3000);
  /* a bare "619" with a make or a part word, when the literal query finds nothing */
  const bare = !hp.length && !kw.length && nums.length && !litCount && words.length > nums.length;
  const plan = { words, brandWords, hp: bare ? nums.map(Number) : hp, kw, engines: null, changed: changed || !!bare };
  plan.typeWords = words.filter(w => !brands.has(w) && !(bare && nums.includes(w)));
  if (plan.hp.length || kw.length) {
    plan.engines = models.filter(m => (!brandWords.length || brandWords.includes(m.brand.toLowerCase())) &&
      (plan.hp.some(v => modelHP(m).some(r => inRange(v, r))) || kw.some(v => (MODEL_KW[m.id] || []).some(k => Math.abs(k - v) <= 0.5))));
    plan.exact = new Set(plan.engines.filter(m => plan.hp.some(v => modelHP(m).some(([lo, hi]) => Math.abs(v - lo) <= 0.5 || Math.abs(v - hi) <= 0.5)) ||
      kw.length).map(m => m.id));
  }
  return plan.changed ? plan : null;
}
/* Parts a plan finds in P: the matched engines' parts (narrowed to the part words),
   or the make + part words when no engine has the rating. */
function planHits(plan, P) {
  if (!plan.engines) return P.filter(p => termsMatch(p, plan.words));
  const ids = new Set(plan.engines.map(m => m.id));
  /* the part word in the part's own name first ("Oil filter" before a gasket
     whose note mentions the filter), then parts for an exact rating */
  const rank = (list, exact) => list.map((p, i) => [
    (plan.typeWords.length && !plan.typeWords.every(w => p.name.toLowerCase().includes(w)) ? 2 : 0) +
    (exact && !p.fits.some(id => exact.has(id)) ? 1 : 0), i, p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
  const hits = P.filter(p => p.fits && p.fits.some(id => ids.has(id)) && termsMatch(p, plan.typeWords));
  if (hits.length) return rank(hits, plan.exact);
  if (plan.engines.some(noParts) || !plan.brandWords.length) return [];
  return rank(P.filter(p => termsMatch(p, plan.brandWords.concat(plan.typeWords))));
}
/* An engine or machine with no parts list on the site (ask for a price). */
const noParts = (m) => !(EQ.fitted && EQ.fitted.has(m.id));
const hpModels = () => (EQ.loaded ? EQ.models : []).filter(m => modelHP(m).length);
/* The literal matches in P first, then anything the plain-language reading adds. */
function searchHits(P, terms) {
  const lit = P.filter(p => termsMatch(p, terms));
  const plan = planSearch(terms, hpModels(), lit.length);
  if (!plan) return lit;
  const seen = new Set(lit);
  return lit.concat(planHits(plan, P).filter(p => !seen.has(p)));
}
/* ---------- end plain-language search ---------- */

/* A query with no make picked searches everything; once a make or model is
   picked, results stay inside that selection. */
function inScope(p, terms) {
  const global = terms.length && !state.brand && !state.model;
  if (!isEq(p)) {
    if (state.vertical !== "bikes" && !global) return false;
    if (state.model && !p.universal && !p.fits.includes(state.model)) return false;
    if (state.brand && !state.model) {
      const ok = p.universal || p.fits.some(id => MODEL_BY_ID[id] && MODEL_BY_ID[id].brand === state.brand);
      if (!ok) return false;
    }
    return true;
  }
  if (global) return true;
  if (p.vertical !== state.vertical) return false;
  if (state.model) return partModels(p).includes(state.model) && (!state.gen || p.gen === state.gen);
  if (state.brand) return partModels(p).some(id => MODEL_BY_ID[id] && MODEL_BY_ID[id].brand === state.brand);
  return true;
}

function pool() {
  const extra = (EQ.loaded ? EQ.parts : []).concat(BN.loaded ? BN.parts : [], DV.loaded ? DV.parts : [], W2.loaded ? W2.parts : []);
  if (!extra.length) return PARTS;
  if (state.vertical === "bikes") return PARTS.concat(extra);
  /* current vertical first, then the rest of the equipment, then bikes */
  const here = extra.filter(p => p.vertical === state.vertical);
  return here.concat(extra.filter(p => p.vertical !== state.vertical), PARTS);
}

function results() {
  const terms = qTerms();
  if (isCatV(state.vertical) && !terms.length) return BN.loaded ? catFilter(catItems(state.vertical)) : [];
  const P = pool().filter(p => inScope(p, terms) && (!state.cat || p.cat === state.cat));
  return terms.length ? searchHits(P, terms) : P;
}

/* ---------- Catalogue categories: filters, size drill-downs, paging ---------- */
const CAT_ITEMS = {};
const catItems = (v) => CAT_ITEMS[v] || (CAT_ITEMS[v] = BN.parts.filter(p => p.vertical === v));
const near = (a, b) => Math.abs(a - b) < 0.051;
/* In-category filter: words match the number, brand, type, size text and cross
   refs; a size such as 25x52x15 or 20x2.5 matches the dimensions exactly (text
   only for an item without recorded dimensions). */
function catQuery() {
  return state.fq.trim().toLowerCase().split(/\s+/).filter(Boolean).map(t =>
    /^\d+(\.\d+)?([x*×]\d+(\.\d+)?){1,2}$/.test(t) ? { t, n: t.split(/[x*×]/).map(Number) } : { t });
}
function sizeHit(p, n) {
  const [a, b, c] = p.d;
  if (n.length === 3) return near(a, n[0]) && near(b, n[1]) && near(c, n[2]);
  return near(a, n[0]) && (near(b, n[1]) || near(c, n[1]));
}
const FKEYS = ["t", "b", "e", "d1", "d2", "d3", "stock"];
function catFilter(items, skip) {
  const f = state.f, q = catQuery();
  const di = { d1: 0, d2: 1, d3: 2 };
  const want = FKEYS.filter(k => k !== skip && f[k]);
  return items.filter(p => want.every(k =>
      k === "t" ? p.type === f.t : k === "b" ? p.brand === f.b : k === "e" ? p.e === f.e :
      k === "stock" ? p.stock > 0 : near(p.d[di[k]], +f[k])) &&
    q.every(x => x.n && p.d[0] ? sizeHit(p, x.n) : p._h.includes(x.t) || (x.t.length > 2 && p._h.includes(squash(x.t)))));
}
const catFiltered = () => FKEYS.some(k => state.f[k]) || !!state.fq.trim();
const countBy = (list, f) => list.reduce((o, p) => { const k = f(p); if (k !== "" && k != null) o[k] = (o[k] || 0) + 1; return o; }, {});
const fmtNum = (n) => String(+n);

/* The list the grid shows. A catalogue category, or a search that reaches the
   catalogue (thousands of seals and bearings), is paged; a search ranks the
   exact number or stock no. first. Everything else renders in full as before. */
function listing() {
  let r = results();
  const q = state.q.trim().toLowerCase();
  const paged = isCatV(state.vertical) || (!!q && r.some(p => CATV[p.vertical]));
  if (paged && q) {
    const k = squash(q);
    const rank = (p) => (p.sku && p.sku.toLowerCase() === q) || squash((p.oem || "").toLowerCase()) === k ? 0 : squash((p.oem || "").toLowerCase()).startsWith(k) ? 1 : 2;
    r = r.map((p, i) => [rank(p), i, p]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
  }
  return { r, paged };
}
function moreHTML(left) {
  return left > 0 ? `<div class="more"><button class="clearbtn morebtn" data-more="1">Show more</button></div>` : "";
}
function gridHTML(r, paged) {
  if (!paged) return r.map(cardHTML).join("");
  return r.slice(0, state.limit).map(cardHTML).join("") + moreHTML(r.length - state.limit);
}
/* "Show more": add the next page under the cards already there. */
function showMore() {
  const { r } = listing(), from = state.limit;
  state.limit += PAGE;
  const more = $("#grid .more");
  if (more) more.remove();
  $("#grid").insertAdjacentHTML("beforeend", r.slice(from, state.limit).map(cardHTML).join("") + moreHTML(r.length - state.limit));
  $("#rCount").textContent = "";
}

/* Step 1: the category's types. Step 2: in-category filter, brand, material or
   seal, size drop-downs and In stock only. Counts follow the other filters. */
function renderCatPickers() {
  const c = CATV[state.vertical], items = catItems(state.vertical), f = state.f;
  const tc = countBy(catFilter(items, "t"), p => p.type);
    $("#brandChips").innerHTML = `<button class="chip" data-ft="" aria-pressed="${!f.t}">All types</button>` +
    c.types.map(t => `<button class="chip${tc[t] ? "" : " zero"}" data-ft="${esc(t)}" aria-pressed="${f.t === t}">${esc(t)}</button>`).join("");
  $("#modelRow").hidden = true; $("#modelChips").innerHTML = "";

  const box = $("#facets");
  if (box.dataset.v !== c.id) {
    const unit = VERT_BY_ID[c.id].unit;
    box.innerHTML = `<div class="fq"><input id="fq" type="search" autocomplete="off" spellcheck="false" enterkeyhint="search"
        placeholder="Filter ${esc(c.name.toLowerCase())}: ${esc(VERT_BY_ID[c.id].hint || "number or size")}" aria-label="Filter ${esc(c.name.toLowerCase())} by number, size or brand"></div>` +
      c.facets.map(([k, label]) => k === "e"
        ? `<div class="fsel fgrp"><span>${esc(label)}</span><div class="fchips" role="group" aria-label="${esc(label)}" data-fchips="e"></div></div>`
        : `<label class="fsel"><span>${esc(label)}</span><select data-fk="${k}" aria-label="${esc(label)}"></select></label>`).join("") +
      `<button type="button" class="chip fstock" data-fstock="1" aria-pressed="false">In stock only</button>
       <button type="button" class="clearbtn fclear" data-fclear="1">Clear filters</button>`;
    box.dataset.v = c.id;
    $("#fq").value = state.fq;
    $("#facetLabel").textContent = c.facets.some(([k]) => k[0] === "d") ? `Step 2 — narrow by number, size or brand` : `Step 2 — narrow it down`;
    box.dataset.unit = unit;
  }
  $("#facetRow").hidden = false;
  for (const [k, label] of c.facets) {
    const counts = countBy(catFilter(items, k), p => k === "b" ? p.brand : k === "e" ? p.e : p.d[+k[1] - 1] || "");
    if (f[k] && !counts[f[k]]) counts[f[k]] = 0;
    if (k === "e") {
      $('[data-fchips="e"]').innerHTML = c.ev.filter(Boolean).map(x =>
        `<button type="button" class="chip${counts[x] ? "" : " zero"}" data-fe="${esc(x)}" aria-pressed="${f.e === x}">${esc(x)}</button>`).join("");
      continue;
    }
    const keys = Object.keys(counts).sort(k === "b" ? (a, b) => a.localeCompare(b) : (a, b) => a - b);
    const sel = $(`select[data-fk="${k}"]`);
    sel.innerHTML = `<option value="">${k === "b" ? "All brands" : "Any"}</option>` +
      keys.map(x => `<option value="${esc(x)}"${String(f[k] || "") === x ? " selected" : ""}>${esc(k === "b" ? x : fmtNum(x))}</option>`).join("");
    sel.closest(".fsel").classList.toggle("on", !!f[k]);
  }
  const st = $("[data-fstock]");
  st.setAttribute("aria-pressed", String(!!f.stock));
  $("[data-fclear]").hidden = !catFiltered();
}
function hideFacets() {
  $("#facetRow").hidden = true;
  if ($("#facets").dataset.v) { $("#facets").innerHTML = ""; $("#facets").dataset.v = ""; }
}
function setFilter(k, v) {
  if (v) state.f[k] = v; else delete state.f[k];
  state.limit = PAGE;
  render();
}

function renderCatResults() {
  const { r } = listing();
  const v = VERT_BY_ID[state.vertical];
  /* "Bearings · Deep groove ball · bore 25 mm": the heading says what is applied. */
  const c = CATV[state.vertical], f = state.f;
  const bits = [f.t, f.b, f.e, ...["d1", "d2", "d3"].filter(k => f[k]).map(k => `${c.dims[+k[1] - 1].toLowerCase()} ${fmtNum(f[k])} mm`)].filter(Boolean);
  $("#rTitle").textContent = bits.length ? `${v.name} · ${bits.join(" · ")}` : `All ${v.name.toLowerCase()}`;
  $("#rCount").textContent = "";
  $("#clearBtn").hidden = !catFiltered();
  $("#rNote").hidden = true;
  if (!r.length) {
    $("#grid").innerHTML = `<div class="empty" style="grid-column:1/-1">
      <h3>No ${esc(v.unit)}s match these filters</h3>
      <p>Clear a size or the filter text, or send us the number on the old part and we will find it.</p>
      <button class="clearbtn" data-fclear="1">Clear filters</button>
    </div>`;
    return;
  }
  $("#grid").innerHTML = gridHTML(r, true);
}

/* ---------- Interchange: other part numbers doing the same job ---------- */
function sameJob(part) {
  const g = parsePN(part.oem).group;
  if (!g) return [];
  return PARTS.filter(p => p.id !== part.id && parsePN(p.oem).group === g);
}

/* ---------- Lazy load: data-equip.js ----------
   A <script> tag, not fetch(): it has to work from file:// too. */
function integrateEquip() {
  const E = EQUIP;
  E.verticals.forEach(v => { if (VERT_BY_ID[v.id]) Object.assign(VERT_BY_ID[v.id], { name: v.name, unit: v.unit, types: v.types }, v.brands ? { brands: v.brands } : {}); });
  E.models.forEach(m => { MODEL_BY_ID[m.id] = m; });
  E.cats.forEach(c => { CAT_BY_ID[c.id] = c; });
  E.parts.forEach(p => { p._h = eqHaystack(p); PART_BY_ID[p.id] = p; });
  EQ.parts = E.parts; EQ.models = E.models; EQ.cats = E.cats;
  EQ.fitted = new Set(E.parts.flatMap(p => p.fits));
  EQ.loaded = true; EQ.failed = false;
  linkBnf();
}

/* Belt groups act as Step 2 "models"; impeller fitment engines come with
   their names so the Impellers page works without data-equip.js. */
function integrateBnf() {
  const B = BNF;
  B.verticals.forEach(v => { if (VERT_BY_ID[v.id]) Object.assign(VERT_BY_ID[v.id], { name: v.name, unit: v.unit }); });
  B.groups.forEach(g => { MODEL_BY_ID[g.id] = g; });
  Object.values(B.models).forEach(m => { if (!MODEL_BY_ID[m.id]) MODEL_BY_ID[m.id] = m; });
  B.cats.forEach(c => { CAT_BY_ID[c.id] = c; });
  const cv = expandCatalogue(B);
  B.parts.concat(cv).forEach(p => { p._h = bnfHaystack(p); PART_BY_ID[p.id] = p; });
  BN.parts = B.parts.concat(cv); BN.groups = B.groups;
  BN.cats = B.cats.concat((B.cv || []).map(c => CAT_BY_ID[c.cat]));
  BN.loaded = true; BN.failed = false;
  linkBnf();
  dedupeDive();
}

/* The scuba FKM O-rings are in the catalogue too, so the O-rings catalogue
   carries the same SKUs as Diving. Diving's card (use, material, group) wins;
   the plain catalogue duplicate is dropped from the list once both are loaded. */
function dedupeDive() {
  if (!(BN.loaded && DV.loaded)) return;
  const ids = new Set(DV.parts.map(p => p.id));
  BN.parts = BN.parts.filter(p => !(p.cat && p.vertical !== "diving" && ids.has(p.id)));
  for (const k in CAT_ITEMS) delete CAT_ITEMS[k];
  DV.parts.forEach(p => { PART_BY_ID[p.id] = p; });
}

/* Catalogue rows → part objects. Every item is ask-for-price (price:null,
   askPrice:true), no photo, no link; stock is the public 0/1 flag.
   Row layout: see the catalogue builder in tools/. */
function expandCatalogue(B) {
  const out = [];
  for (const c of B.cv || []) {
    CATV[c.id] = c;
    CAT_BY_ID[c.cat] = { id: c.cat, name: c.name };
    if (VERT_BY_ID[c.id]) Object.assign(VERT_BY_ID[c.id], { name: c.name, unit: c.unit });
    for (const r of c.rows) {
      const [sku, oem, b, t, n, k, d1 = 0, d2 = 0, d3 = 0, e = 0, size = "", alts = "", desc = ""] = r;
      out.push({
        id: sku.toLowerCase(), vertical: c.id, cat: c.cat, sku, oem, brand: c.brands[b] || "",
        type: c.types[t], name: c.names[n] || c.types[t], d: [d1, d2, d3], e: c.ev[e] || "",
        size: size || catSize(c, d1, d2, d3), alts: alts ? alts.split(",") : [], desc,
        fits: [], tier: "brand", price: null, askPrice: true, ...(k ? { stock: 1 } : { stock: 0, orderIn: true }),
      });
    }
  }
  return out;
}
function catSize(c, a, b, d) {
  if (!a) return "";
  if (c.sizeStyle === "oring") return `ID ${a} × CS ${d} mm` + (b ? ` (OD ${b})` : "");
  return (b && d ? `${a} × ${b} × ${d}` : `${a}`) + " mm";
}
/* Dive O-ring groups (Tank neck, valve face, …) act as Step 1 picks. */
function integrateDive() {
  const D = DIVE;
  D.verticals.forEach(v => { if (VERT_BY_ID[v.id]) Object.assign(VERT_BY_ID[v.id], { name: v.name, unit: v.unit }); });
  D.groups.forEach(g => { MODEL_BY_ID[g.id] = g; });
  D.cats.forEach(c => { CAT_BY_ID[c.id] = c; });
  D.parts.forEach(p => { p._h = bnfHaystack(p); PART_BY_ID[p.id] = p; });
  DV.parts = D.parts; DV.groups = D.groups; DV.cats = D.cats;
  DV.loaded = true; DV.failed = false;
  dedupeDive();
}

/* Wave 2 vehicles: makes and models, each model's generations, part types. */
function integrateWave2() {
  const W = WAVE2;
  W.verticals.forEach(v => { if (VERT_BY_ID[v.id]) Object.assign(VERT_BY_ID[v.id], { name: v.name, unit: v.unit, types: v.types }); });
  W.models.forEach(m => {
    MODEL_BY_ID[m.id] = m;
    (m.gens || []).forEach(g => { GEN_BY_ID[g.id] = { ...g, model: m.id }; });
  });
  W.cats.forEach(c => { CAT_BY_ID[c.id] = c; });
  W.parts.forEach(p => { p._h = w2Haystack(p); PART_BY_ID[p.id] = p; });
  W2.parts = W.parts; W2.models = W.models; W2.cats = W.cats;
  W2.loaded = true; W2.failed = false;
}

/* Engine parts whose number a catalogue impeller cross-references get the impeller
   SKUs (p.bnfImp), shown as a stock tag linking to the Impellers listing. */
function linkBnf() {
  if (!BN.loaded) return;
  for (const [id, skus] of Object.entries(BNF.links)) {
    const p = PART_BY_ID[id];
    if (!p || p.bnfImp) continue;
    p.bnfImp = skus;
    p._h += " " + skus.join(" ").toLowerCase() + " impeller";
  }
}

/* A <script> tag, not fetch(): it has to work from file:// too. */
function lazyScript(st, file, has, integrate) {
  if (st.loaded) return Promise.resolve();
  if (has()) { integrate(); return Promise.resolve(); } // single-file bundle
  if (st.loading) return st.loading;
  st.loading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = file;
    s.async = true;
    s.onload = () => { try { integrate(); resolve(); } catch (e) { reject(e); } };
    s.onerror = () => { s.remove(); reject(new Error(file + " failed to load")); };
    document.head.appendChild(s);
  }).catch(err => {
    st.loading = null; st.failed = true;
    throw err;
  });
  return st.loading;
}
const loadEquip = () => lazyScript(EQ, "data-equip.js", () => typeof EQUIP !== "undefined", integrateEquip);
const loadBnf = () => lazyScript(BN, "data-bnf.js", () => typeof BNF !== "undefined", integrateBnf);
const loadDive = () => lazyScript(DV, "data-dive.js", () => typeof DIVE !== "undefined", integrateDive);
const loadWave2 = () => lazyScript(W2, "data-wave2.js", () => typeof WAVE2 !== "undefined", integrateWave2);
const loadFor = (v) => isW2V(v) ? loadWave2() : isDiveV(v) ? loadDive() : isBnfV(v) ? loadBnf() : loadEquip();
/* A search looks everywhere: equipment, belts, impellers, dive O-rings and Wave 2 vehicles. */
const loadAll = () => Promise.allSettled([loadEquip(), loadBnf(), loadDive(), loadWave2()]);

function ensureFor(v) {
  if (vertReady(v)) return;
  const p = loadFor(v);
  if (vertReady(v)) return;              // bundle: available synchronously
  render();                              // shows the loading state
  p.then(render, () => { render(); toast(`Could not load the ${VERT_BY_ID[v].name.toLowerCase()} catalogue`); });
}

/* ---------- Render: vertical picker + hero copy ---------- */
const BIKE_COPY = { step1: $("#step1Label").innerHTML, step2: $("#step2Label").innerHTML };
const BNF_COPY = {
  belts: {
    lede: "Belts by section and length. Pick the type and the size, or type the number printed on the old belt: 8PK1440, 6PK 1230, A68, B87.",
    step1: "Step 1 — pick the belt type", step2: "Step 2 — pick the size",
  },
  impellers: {
    lede: "Flexible impellers. Type the impeller number or the engine maker's number from the old part, such as 125613-42762 or 3897337. Where that number matches an engine part we list, the engine is shown.",
    step1: "Step 1 — pick the engine make (matched impellers)", step2: "Step 2 — pick the engine",
  },
  diving: {
    lede: "FKM (Viton) O-rings in standard scuba sizes. Pick where the O-ring goes, or type the size: AS568-014, 014, 12.42x1.78.",
    step1: "Pick where the O-ring goes", step2: "",
  },
};
/* Shown on the Diving section, above the O-rings. */
const DIVE_SAFETY = "Regulators, first and second stages, BCD inflators and other life-support parts must be serviced by a certified technician. " +
  "This list is only FKM O-rings for seals you can replace yourself: tank neck, valve face, port plugs, hose and inflator ends. " +
  "If you need a service kit or you are not sure of the size, ask us.";

/* The category buttons are built once; after that only aria-pressed changes.
   Rebuilding them on every render dropped keyboard focus to the page body, so the next
   Tab put the focus ring on Bikes. One state.vertical drives both rows, so
   exactly one button across them is pressed. */
function renderVerticals() {
  for (const [row, sel] of Object.entries(VERT_ROWS)) {
    const el = $(sel);
    if (!el.childElementCount) el.innerHTML = VERTICALS_UI.filter(v => v.row === row).map(v =>
      `<button type="button" class="chip vchip" data-vertical="${v.id}" aria-pressed="false">${esc(v.name)}</button>`).join("");
  }
  for (const b of $$(".vchip")) b.setAttribute("aria-pressed", String(b.dataset.vertical === state.vertical));
}

function renderHero() {
  const v = VERT_BY_ID[state.vertical];
  const safety = $("#diveNote");
  safety.hidden = !isDiveV(state.vertical);
  if (!safety.hidden && !safety.textContent) safety.innerHTML = `<b>Safety</b> ${esc(DIVE_SAFETY)}`;
  if (state.vertical === "bikes") {
    if ($("#step1Label").innerHTML !== BIKE_COPY.step1) $("#step1Label").innerHTML = BIKE_COPY.step1;
    if ($("#step2Label").innerHTML !== BIKE_COPY.step2) $("#step2Label").innerHTML = BIKE_COPY.step2;
    return;
  }
  if (v.cat) {
    $("#step1Label").textContent = "Step 1 — pick the type";
    return;
  }
  const copy = BNF_COPY[state.vertical];
  if (copy) {
    $("#step1Label").textContent = copy.step1;
    $("#step2Label").textContent = copy.step2;
    return;
  }
  if ($("#step1Label").innerHTML !== BIKE_COPY.step1) $("#step1Label").innerHTML = BIKE_COPY.step1;
  $("#step2Label").textContent = `Step 2 — pick the ${v.pick}`;
  if (v.types) $("#step2Label").insertAdjacentHTML("beforeend", ` <span style="color:var(--hot)">●</span> = common here`);
}

/* Step 2 entries for a vertical: engines / machines, belt groups, or the
   engines catalogue impellers cross-reference to. */
function pickerModels(v) {
  if (isW2V(v)) return W2.models.filter(m => m.vertical === v);
  if (!isBnfV(v)) return EQ.models.filter(m => m.vertical === v);
  const ids = new Set(BN.parts.filter(p => p.vertical === v).flatMap(partModels));
  return [...ids].map(id => MODEL_BY_ID[id]).filter(Boolean);
}

function renderEqPickers() {
  const wrap = $("#modelRow");
  const st = store(state.vertical), bnf = isBnfV(state.vertical);
  if (!st.loaded) {
    $("#brandChips").innerHTML = st.failed
      ? `<span class="loading">Could not load this catalogue. <button class="clearbtn" data-vertical="${state.vertical}">Try again</button></span>`
      : `<span class="loading" role="status">Loading the ${esc(VERT_BY_ID[state.vertical].name.toLowerCase())} catalogue…</span>`;
    wrap.hidden = true; $("#modelChips").innerHTML = "";
    return;
  }
  /* Diving: the use groups are the only pick, straight away. */
  if (isDiveV(state.vertical)) {
    $("#brandChips").innerHTML = DV.groups.map(g =>
      `<button class="chip" data-model="${esc(g.id)}" aria-pressed="${state.model === g.id}">${esc(g.name)}</button>`
    ).join("");
    wrap.hidden = true; $("#modelChips").innerHTML = "";
    return;
  }
  const models = pickerModels(state.vertical).sort(byEngineSize);
  /* belt types keep their own order (ribbed first); makes go A–Z unless the
     vertical sets its own make order (appliances: priority makes first) */
  const brands = [...new Set(models.map(m => m.brand))];
  const order = VERT_BY_ID[state.vertical].brands;
  if (order) brands.sort((a, b) => (order.indexOf(a) + 1 || Infinity) - (order.indexOf(b) + 1 || Infinity) || a.localeCompare(b));
  else if (!bnf || state.vertical === "impellers") brands.sort();
  $("#brandChips").innerHTML = brands.map(b =>
    `<button class="chip" data-brand="${esc(b)}" aria-pressed="${state.brand === b}">${esc(b)}</button>`
  ).join("");

  const list = state.brand ? models.filter(m => m.brand === state.brand) : [];
  if (!list.length) { wrap.hidden = true; $("#modelChips").innerHTML = ""; return; }
  wrap.hidden = false;
  const types = VERT_BY_ID[state.vertical].types;
  /* Wave 2 models with no parts list say so instead of "0 parts". */
  const cc = (m) => m.ask ? "ask for price" : "";
  const chip = (m) => `<button class="chip${types && m.common ? " hotpick" : ""}" data-model="${esc(m.id)}" aria-pressed="${state.model === m.id}">${esc(m.name)}${cc(m) ? `<span class="cc">${cc(m)}</span>` : ""}</button>`;
  if (!types) { $("#modelChips").innerHTML = list.sort(byEngineSize).map(chip).join(""); return; }
  /* Heavy machinery: the make's machines under machine-type headings, in the
     vertical's type order; "common here" machines first within each type. */
  $("#modelChips").innerHTML = types.map(t => {
    const ms = list.filter(m => m.machine_type === t).sort((a, b) => (b.common ? 1 : 0) - (a.common ? 1 : 0) || byEngineSize(a, b));
    return ms.length ? `<div class="mtype">${esc(t)}</div>${ms.map(chip).join("")}` : "";
  }).join("");
}

/* Step 2 engines: smallest first (hp, litres, kVA or cc from m.size), then
   family (2-stroke, 4-stroke, SeaPro / Enduro / Verado, electric), then name.
   Models without a numeric size (pumps, machinery) sort by name after them. */
function byEngineSize(a, b) {
  const n = (m) => typeof m.size === "number" ? m.size : Infinity;
  return (n(a) - n(b)) || ((a.fam || 0) - (b.fam || 0)) || a.name.localeCompare(b.name, "en", { numeric: true });
}

/* Step 3 (Wave 2): the picked model's generations / chassis codes. */
function hideGens() { $("#genRow").hidden = true; $("#genChips").innerHTML = ""; }
function renderGens() {
  const row = $("#genRow"), m = state.model && MODEL_BY_ID[state.model];
  if (!isW2V(state.vertical) || !W2.loaded || !m || !m.gens) return hideGens();
  row.hidden = false;
  $("#genChips").innerHTML = m.gens.map(g =>
    `<button class="chip" data-gen="${esc(g.id)}" aria-pressed="${state.gen === g.id}" title="${esc(g.chassis.join(", "))}">${esc(g.name)}</button>`
  ).join("");
}

/* ---------- Render: brand + model pickers ---------- */
function renderPickers() {
  if (isCatV(state.vertical) && BN.loaded) { hideGens(); return renderCatPickers(); }
  hideFacets();
  renderMakeModel();
  renderGens();
}

function renderMakeModel() {
  if (state.vertical !== "bikes") return renderEqPickers();
  $("#brandChips").innerHTML = BRANDS.filter(b => MODELS.some(m => m.brand === b)).map(b =>
    `<button class="chip" data-brand="${esc(b)}" aria-pressed="${state.brand === b}">${esc(b)}</button>`
  ).join("");

  const list = state.brand ? MODELS.filter(m => m.brand === state.brand) : [];
  const wrap = $("#modelRow");
  if (!list.length) { wrap.hidden = true; $("#modelChips").innerHTML = ""; return; }
  wrap.hidden = false;
  $("#modelChips").innerHTML = list
    .sort((a, b) => b.pop - a.pop || a.name.localeCompare(b.name))
    .map(m => `<button class="chip${m.pop >= COMMON_POP ? " hotpick" : ""}" data-model="${m.id}" aria-pressed="${state.model === m.id}">${esc(m.name)}<span class="cc">${m.cc}cc</span></button>`)
    .join("");
}

/* ---------- Render: category rail ----------
   Names only: the rail shows which categories have parts here, never how many. */
function renderRail() {
  const terms = qTerms();
  /* A catalogue category has its own type chips and filters; the rail steps aside. */
  const norail = isCatV(state.vertical) && !terms.length;
  $(".work").classList.toggle("norail", norail);
  if (norail) { $("#catWrap").innerHTML = ""; return; }
  const inside = pool().filter(p => inScope(p, terms));
  const here = new Set((terms.length ? searchHits(inside, terms) : inside).map(p => p.cat));

  $("#catWrap").innerHTML =
    `<button class="catbtn" data-cat="" aria-pressed="${!state.cat}"><span>All parts</span></button>` +
    CATS.concat(EQ.cats, BN.cats, DV.cats, W2.cats).filter(c => here.has(c.id)).map(c =>
      `<button class="catbtn" data-cat="${c.id}" aria-pressed="${state.cat === c.id}"><span>${esc(c.name)}</span></button>`
    ).join("");
}

/* ---------- Render: part cards ---------- */
function stockLine(p) {
  if (p.stock == null)   return "";
  if (p.stock <= 0)      return `<span class="stockline"><span class="dotr">●</span> ${p.orderIn ? "Order in" : "On order"}</span>`;
  if (p.lowStock)       return `<span class="stockline"><span class="doty">●</span> Low stock</span>`;
  return `<span class="stockline"><span class="dotg">●</span> In stock</span>`;
}

/* Notes that say the fit depends on a serial, frame, hull or engine code. */
const SERIAL_HINT = /serial|frame no|engine code|variant|\bhull\b|type range|verify engine/i;
const needsSerial = (p) => SERIAL_HINT.test(p.note || "");
const unverified = (p) => p.tier === "genuine-unverified";
/* verifyFits: machines a merged number (or a zero-parts fill) is still to be
   confirmed on, though it may be confirmed on others. Flagged only while one of
   those machines is selected. */
const fitToVerify = (p) => !!(state.model && p.verifyFits && p.verifyFits.includes(state.model));
const eqModelName = (m) => `${m.brand} ${m.name}`;

function eqPlateHTML(oem) {
  return `<span class="plate plain eq"><span class="seg g"><span class="val">${esc(oem)}</span><span class="lab">part no</span></span></span>`;
}

function eqFlagsHTML(p) {
  return (unverified(p) || fitToVerify(p) ? `<span class="unver">Number to be confirmed — verify</span>` : "") +
    (needsSerial(p) ? `<span class="serialnote">Check frame/serial number</span>` : "");
}

/* ---------- Stock references ----------
   Catalogue prices are not public, so only the SKU, brand, their number and
   availability are shown; the part itself stays "Ask for price". */
const AVAIL = { stock: "in stock", low: "in stock", indent: "order in" };
const availLabel = (a) => AVAIL[a] || "";
const partAvail = (p) => p.stock == null ? "" : p.stock > 0 ? "in stock" : p.orderIn ? "order in" : "on order";

function bnfSummary(b) {
  if (b.sku) return `${esc(b.sku)} · ${esc(b.brand)} ${esc(b.pn)}${b.avail ? " · " + esc(availLabel(b.avail)) : ""}`;
  const ms = b.matches || [];
  const brands = [...new Set(ms.map(m => m.brand))];
  return `${b.designation ? esc(b.designation) + " · " : ""}Matches ${esc(brands.slice(0, 3).join(", "))}${brands.length > 3 ? " and more" : ""}`;
}

/* An impeller SKU linking to its card on the Impellers page (same site). */
function impRef(sku) {
  const i = PART_BY_ID[sku.toLowerCase()];
  return `<a class="implink" href="?v=impellers&amp;q=${encodeURIComponent(sku)}" data-imp="${esc(sku)}">${esc(sku)}</a>` +
    (i ? ` · ${esc(partAvail(i))}` : "");
}

function refsHTML(p) {
  const lines = [];
  if (p.bnf) lines.push(`<div class="bnfline"><b>Stock no.</b> ${bnfSummary(p.bnf)}</div>`);
  if (p.bnfImp) lines.push(`<div class="bnfline"><b>Stock no.</b> Impeller ${p.bnfImp.map(impRef).join(", ")}</div>`);
  return lines.length ? `<div class="refs">${lines.join("")}</div>` : "";
}

function refsDetailHTML(p) {
  if (!p.bnf && !p.bnfImp) return "";
  const ms = p.bnf ? (p.bnf.matches || []) : [];
  const rows = ms.slice(0, 8).map(m =>
    `<div class="altrow"><span>${esc(m.sku)} · ${esc(m.brand)} ${esc(m.pn)}</span><span class="tag">${esc(availLabel(m.avail))}</span></div>`).join("");
  const imps = (p.bnfImp || []).map(sku => {
    const i = PART_BY_ID[sku.toLowerCase()];
    return `<div class="altrow"><span>${impRef(sku).replace(/ · [^<]*$/, "")}${i ? ` · ${esc(i.brand)} ${esc(i.oem)}` : ""}</span><span class="tag">${i ? esc(partAvail(i)) : ""}</span></div>`;
  }).join("");
  /* filter_equiv: the stock list has the item against this number as a cross-
     reference, not under the same number. More than one item: list them all. */
  const skuLabel = p.bnf && p.bnf.kind === "filter_equiv" ? "Cross-reference:" : "Same number:";
  const showRows = p.bnf && (!p.bnf.sku || ms.length > 1);
  return `<div class="dsec"><h4>Stock no.</h4>
    ${p.bnf ? `<p class="hint"><b>${p.bnf.sku ? skuLabel : `For ${esc(p.bnf.designation || "")}:`}</b> ${p.bnf.sku ? bnfSummary(p.bnf) : `${ms.length} matching item${ms.length === 1 ? "" : "s"}`}</p>
      ${showRows ? `<div class="altlist">${rows}</div>${ms.length > 8 ? `<p class="hint">+${ms.length - 8} more matching items</p>` : ""}` : ""}` : ""}
    ${imps ? `<p class="hint"><b>Impellers that cross-reference this number:</b></p><div class="altlist">${imps}</div>` : ""}
    <p class="hint">Prices for these items are not shown online. ${askPriceHint()}.</p>
  </div>`;
}

/* Belts and impellers: brand instead of "genuine", the size, the stock number. */
function bnfCardHTML(p) {
  const v = VERT_BY_ID[p.vertical], g = p.grp && MODEL_BY_ID[p.grp];
  const fitNames = p.fits.slice(0, 4).map(id => {
    const m = MODEL_BY_ID[id];
    return m ? `<span class="fitchip${state.model === id ? " on" : ""}">${esc(eqModelName(m))}</span>` : "";
  }).join("") + (p.fits.length > 4 ? `<span class="fitchip">+${p.fits.length - 4} more</span>` : "");
  const art = artHTML(p);
  const typeName = g ? g.name : p.type || (CAT_BY_ID[p.cat] ? CAT_BY_ID[p.cat].name : "");
  const detailLabel = p.vertical === "impellers" ? "Cross-reference &amp; fitment →" : p.vertical === "filters" ? "Size &amp; cross-reference →" : "Size &amp; details →";
  if (art) {
    /* photo-backed card: full-bleed image stage, quiet eyebrow, mono metadata, one footer row */
    return `<article class="card eqcard bnfcard" data-vert="${esc(p.vertical)}">
    ${art}
    <div class="bnfbody">
      <div class="bnfeyebrow"><span class="eqtag">${esc(typeName || (v ? v.name : ""))}</span>${p.brand ? `<span class="bnfbrand">${esc(p.brand)}</span>` : ""}</div>
      <h3 class="cardname">${esc(p.name)}</h3>
      <dl class="bnfmeta">
        <div><dt>Part no</dt><dd>${esc(p.oem)}</dd></div>
        <div><dt>Stock</dt><dd>${esc(p.sku)}</dd></div>
      </dl>
      ${p.size ? `<div class="sizeline">${esc(p.size)}</div>` : ""}
      ${p.use ? `<div class="useline">${esc(p.use)}</div>` : ""}
      ${fitNames ? `<div class="ribbon">${fitNames}</div>` : ""}
      <div class="cardfoot">
        <div>
          ${priceHTML(p)}
          ${stockLine(p)}
        </div>
        <div class="footbtns">
          <button class="detailb" data-detail="${esc(p.id)}" aria-label="Details for ${esc(p.name)}">Details</button>
          <button class="addbtn" data-add="${esc(p.id)}">Add</button>
        </div>
      </div>
    </div>
  </article>`;
  }
  return `<article class="card eqcard bnfcard" data-vert="${esc(p.vertical)}">
    <div class="eqtag">${esc(v ? v.name : "")} · ${esc(typeName)}</div>
    <div class="cardtop">
      <h3 class="cardname">${esc(p.name)}</h3>
      ${p.brand ? `<span class="tier brand">${esc(p.brand)}</span>` : ""}
    </div>
    ${eqPlateHTML(p.oem)}
    ${p.size ? `<div class="sizeline">${esc(p.size)}</div>` : ""}
    ${p.use ? `<div class="useline">${esc(p.use)}</div>` : ""}
    ${fitNames ? `<div class="ribbon">${fitNames}</div>` : ""}
    <div class="refs"><div class="bnfline"><b>Stock no.</b> ${esc(p.sku)}</div></div>
    <button class="moreb" data-detail="${esc(p.id)}">${detailLabel}</button>
    <div class="cardfoot">
      <div>
        ${priceHTML(p)}
        ${stockLine(p)}
      </div>
      <button class="addbtn" data-add="${esc(p.id)}">Add</button>
    </div>
  </article>`;
}

/* Wave 2: the generation a part line is for, and the chassis it fits. */
function genLineHTML(p) {
  const g = p.gen && GEN_BY_ID[p.gen];
  if (!g) return "";
  return `<div class="genline"><b>${esc(g.name)}</b>${p.fitText ? ` · fits ${esc(p.fitText)}` : ""}</div>`;
}

/* An ask-for-price Wave 2 model (no parts list) in a list or search: what we
   quote, and a button to the full Ask-for-price view. */
function askCardHTML(m) {
  const v = VERT_BY_ID[m.vertical];
  const items = m.ask ? m.ask.items.map(i => i.replace(/^./, c => c.toLowerCase())).join(", ") : "";
  return `<article class="card eqcard askcard" data-vert="${esc(m.vertical)}" data-askmodel="${esc(m.id)}">
    <div class="eqtag">${esc([v ? v.name : "", m.machine_type || ""].filter(Boolean).join(" · "))}</div>
    <div class="cardtop">
      <h3 class="cardname">${esc(eqModelName(m))}</h3>
    </div>
    <div class="useline">${items ? `No parts list published. We quote ${esc(items)}.` : "No parts list on the site yet. Send the engine or serial number and the part you need, and we will find it and price it."}</div>
    <button class="moreb" data-pick="${esc(m.id)}">What to send for a quote →</button>
    <div class="cardfoot">
      <div>${priceHTML({ askPrice: true })}</div>
    </div>
  </article>`;
}

function eqCardHTML(p) {
  const v = VERT_BY_ID[p.vertical];
  /* the selected machine first, so it never hides behind "+N more" */
  const fits = state.model && p.fits.includes(state.model)
    ? [state.model, ...p.fits.filter(id => id !== state.model)] : p.fits;
  const fitNames = fits.slice(0, 4).map(id => {
    const m = MODEL_BY_ID[id];
    return m ? `<span class="fitchip${state.model === id ? " on" : ""}">${esc(eqModelName(m))}</span>` : "";
  }).join("") + (p.fits.length > 4 ? `<span class="fitchip">+${p.fits.length - 4} more</span>` : "");

  return `<article class="card eqcard" data-vert="${esc(p.vertical)}">
    ${artHTML(p)}
    <div class="eqtag">${esc(v ? v.name : "")} · ${esc(CAT_BY_ID[p.cat] ? CAT_BY_ID[p.cat].name : "")}</div>
    <div class="cardtop">
      <h3 class="cardname">${esc(p.name)}</h3>
      <span class="tier genuine">genuine</span>
    </div>
    ${eqPlateHTML(p.oem)}
    ${eqFlagsHTML(p)}
    <div class="ribbon">${fitNames}</div>
    ${genLineHTML(p)}
    ${refsHTML(p)}
    <button class="moreb" data-detail="${esc(p.id)}">Fitment &amp; notes →</button>
    <div class="cardfoot">
      <div>
        ${priceHTML(p)}
        ${stockLine(p)}
      </div>
      <button class="addbtn" data-add="${esc(p.id)}">Add</button>
    </div>
  </article>`;
}

function cardHTML(p) {
  if (isBnf(p)) return bnfCardHTML(p);
  if (isEq(p)) return eqCardHTML(p);
  const fitNames = p.universal
    ? `<span class="fitchip uni">Fits any bike</span>`
    : p.fits.slice(0, 5).map(id => {
        const m = MODEL_BY_ID[id];
        if (!m) return "";
        return `<span class="fitchip${state.model === id ? " on" : ""}">${esc(m.name)}</span>`;
      }).join("") + (p.fits.length > 5 ? `<span class="fitchip">+${p.fits.length - 5} more</span>` : "");

  return `<article class="card">
    ${artHTML(p)}
    <div class="cardtop">
      <h3 class="cardname">${esc(p.name)}</h3>
      <span class="tier ${p.tier}">${p.tier === "oem-alt" ? "OEM alt" : p.tier}</span>
    </div>
    ${plateHTML(p.oem)}
    ${decodeHTML(p.oem)}
    ${needsCheck(p) ? `<span class="unver">Verify number before ordering</span>` : ""}
    <div class="ribbon">${fitNames}</div>
    ${refsHTML(p)}
    <button class="moreb" data-detail="${p.id}">Fitment, alternates &amp; interchange →</button>
    <div class="cardfoot">
      <div>
        ${priceHTML(p)}
        ${stockLine(p)}
      </div>
      <button class="addbtn" data-add="${p.id}">Add</button>
    </div>
  </article>`;
}

function renderModelNote() {
  const box = $("#rNote");
  const m = state.model ? MODEL_BY_ID[state.model] : null;
  if (!m || state.q.trim()) { box.hidden = true; box.innerHTML = ""; return; }
  /* Bike model notes are build provenance; only a customer-facing notice shows. */
  if (state.vertical === "bikes") {
    box.innerHTML = m.notice ? `<div class="mnote-note">${esc(m.notice)}</div>` : "";
    box.hidden = !box.innerHTML;
    return;
  }
  const bits = [];
  if (m.model_number) bits.push(`<span><b>Model</b> ${esc(m.model_number)}</span>`);
  if (m.engine) bits.push(`<span><b>Engine</b> ${esc(m.engine)}</span>`);
  /* Engines carry hp / litres in the name; size there is only a sort key. */
  if (typeof m.size === "string") bits.push(`<span><b>Size</b> ${esc(m.size)}</span>`);
  /* Wave 2: the chassis codes of the picked generation, or of the whole model */
  const g = state.gen && GEN_BY_ID[state.gen];
  if (m.chassis) bits.push(`<span><b>Chassis</b> ${esc((g ? g.chassis : m.chassis).join(", "))}</span>`);
  if (m.catalogue) bits.push(`<span><b>Catalogue</b> ${esc(m.catalogue)}</span>`);
  const note = m.note ? `<div class="mnote-note">${SERIAL_HINT.test(m.note) || /unverified|nearest/i.test(m.note) ? `<span class="serialnote">Check frame/serial number</span> ` : ""}${esc(m.note)}</div>` : "";
  /* Plain text only: no catalogue, product-page or source links. */
  box.innerHTML = `${bits.length ? `<div class="mnote-bits">${bits.join("")}</div>` : ""}${note}`;
  box.hidden = !box.innerHTML;
}

function renderResults() {
  if (!vertReady(state.vertical)) {
    const failed = store(state.vertical).failed;
    $("#rTitle").textContent = VERT_BY_ID[state.vertical].name;
    $("#rCount").textContent = "";
    $("#clearBtn").hidden = true;
    $("#rNote").hidden = true;
    $("#catWrap").innerHTML = "";
    $("#grid").innerHTML = `<div class="empty" style="grid-column:1/-1"><h3>${failed ? "Could not load this catalogue" : "Loading the catalogue…"}</h3>
      <p>${failed ? "Check your connection and pick the category again." : isDiveV(state.vertical) ? "FKM O-rings in standard scuba sizes." : isBnfV(state.vertical) ? "Every catalogue item: belts, impellers, bearings, seals, filters and more." : isW2V(state.vertical) ? "Part numbers for every car, van, truck and electric vehicle we cover." : "Part numbers for every engine and machine we cover."}</p></div>`;
    return;
  }
  if (isCatV(state.vertical) && !state.q.trim()) return renderCatResults();
  const { r, paged } = listing();
  const m = state.model ? MODEL_BY_ID[state.model] : null;
  const vu = VERT_BY_ID[state.vertical], bnfV = isBnfV(state.vertical);
  let title = "All parts";
  if (state.vertical !== "bikes") title = vu.dive ? "FKM O-rings for diving" : bnfV ? `All ${vu.name.toLowerCase()}` : `${vu.name} · all parts`;
  if (m) title = m.title || (bnfV ? `${m.brand} ${m.name} · ${vu.name.toLowerCase()}` : `${m.brand} ${m.name}`);
  else if (state.brand) title = state.vertical === "bikes" ? state.brand : `${state.brand} ${VERT_BY_ID[state.vertical].name.toLowerCase()}`;
  if (m && state.gen && GEN_BY_ID[state.gen]) title += ` · ${GEN_BY_ID[state.gen].name}`;
  if (state.cat && CAT_BY_ID[state.cat]) title += ` · ${CAT_BY_ID[state.cat].name}`;
  if (state.q.trim()) title = `“${state.q.trim()}”`;

  $("#rTitle").textContent = title;
  const asks = askModels(r.length);
  $("#rCount").textContent = m && m.ask ? "Ask for price" : (asks.length ? "Models to quote" : "");
  $("#clearBtn").hidden = !(state.brand || state.model || state.gen || state.cat || state.q.trim());
  renderModelNote();

  if (!r.length && m && state.vertical !== "bikes" && !bnfV && !state.q.trim() && !store(state.vertical).parts.some(p => p.fits.includes(m.id))) {
    $("#grid").innerHTML = emptyModelHTML(m);
    return;
  }
  if (!r.length && asks.length) { $("#grid").innerHTML = asks.map(askCardHTML).join(""); return; }
  if (!r.length) {
    $("#grid").innerHTML = `<div class="empty" style="grid-column:1/-1">
      <h3>Nothing matches that yet</h3>
      <p>Try the part number without dashes, the model, or what the part does — “belt”, “brake pad”, “battery”.</p>
      <button class="clearbtn" data-clear="1">Reset the search</button>
    </div>`;
    return;
  }
  /* Paged lists end with "Show more", so the few ask-for-price cards go first there. */
  const askHTML = asks.map(askCardHTML).join("");
  $("#grid").innerHTML = paged ? askHTML + gridHTML(r, paged) : gridHTML(r, paged) + askHTML;
}

/* Ask-for-price Wave 2 models shown as cards: a search that names them, or a
   Wave 2 category / make with no model picked. Never under a part category. */
function askModels(found) {
  if (state.cat || state.model) return [];
  const terms = qTerms();
  const asks = W2.loaded ? W2.models.filter(m => m.ask) : [];
  if (terms.length) {
    const global = !state.brand;
    const w2 = asks.filter(m => (global || (m.vertical === state.vertical && m.brand === state.brand)) &&
      terms.every(t => w2ModelHay(m).includes(t)));
    return global ? w2.concat(eqAskModels(terms, found)) : w2;
  }
  if (!W2.loaded || !isW2V(state.vertical)) return [];
  return asks.filter(m => m.vertical === state.vertical && (!state.brand || m.brand === state.brand))
    .sort((a, b) => a.size - b.size);
}

/* Engines and machines with no parts list on the site, for a global search: the
   ones a power rating points to ("360hp yanmar"), or, when no part matches, the
   ones the query names ("6CXBM"). */
function eqAskModels(terms, found) {
  if (!EQ.loaded) return [];
  const plan = planSearch(terms, hpModels(), found);
  const byPower = plan && plan.engines ? plan.engines.filter(noParts) : [];
  if (byPower.length || found) return byPower;
  const words = plan && !plan.engines ? plan.words : terms;
  return EQ.models.filter(m => noParts(m) && words.length && words.every(t => w2ModelHay(m).includes(t)));
}

/* An engine we sell for but have no confirmed parts list for: no invented
   numbers, just ask for a price with the serial. */
function emptyModelHTML(m) {
  /* what to send: [button / message label, full wording]; engines by default */
  const [what, serial] = (VERT_BY_ID[m.vertical] && VERT_BY_ID[m.vertical].ask) || ["engine serial", "engine serial number"];
  if (m.ask) return askViewHTML(m, what, serial);
  const txt = `Hi, I need parts for a ${eqModelName(m)}. ${serial[0].toUpperCase() + serial.slice(1)}: `;
  return `<div class="empty emptymodel" style="grid-column:1/-1">
      <h3>Ask for a price</h3>
      <p>We have no confirmed part numbers for the ${esc(eqModelName(m))} on the site yet. Send us the ${esc(serial)} and the part you need, and we will find the right part and price it.</p>
      <a class="clearbtn" id="askEngine" href="${esc(waURL(txt))}" target="_blank" rel="noopener">Send the ${esc(what)} on WhatsApp</a>
    </div>`;
}

/* A Wave 2 model with no parts list (electric two- and three-wheelers, buggies,
   Mazda Titan): the parts we quote and what to send. */
function askViewHTML(m, what, serial) {
  const txt = `Hi, I need a part for a ${eqModelName(m)}. Part: . Model and ${serial}: (photo of the old part attached)`;
  return `<div class="empty emptymodel askview" style="grid-column:1/-1">
      <h3>Ask for a price</h3>
      <p>There is no published parts list for the ${esc(eqModelName(m))}, so we price each part by hand. The parts we quote most often:</p>
      <ul class="asklist">${m.ask.items.map(i => `<li>${esc(i)}</li>`).join("")}</ul>
      <p class="askhint"><b>For a quote:</b> ${esc(m.ask.hint)}</p>
      <a class="clearbtn" id="askEngine" href="${esc(waURL(txt))}" target="_blank" rel="noopener">Send the ${esc(what)} on WhatsApp</a>
    </div>`;
}

/* ---------- Detail drawer: equipment part ---------- */
function openEqDetail(p) {
  const v = VERT_BY_ID[p.vertical];
  const fitModels = p.fits.map(id => MODEL_BY_ID[id]).filter(Boolean);
  const g = p.gen && GEN_BY_ID[p.gen];
  const fitBlock = `<div class="fitfull">${fitModels.map(m =>
    `<span class="m"><b>${esc(eqModelName(m))}</b>${m.model_number ? " · " + esc(m.model_number) : ""}${g ? " · " + esc(g.name) : ""}</span>`).join("")}</div>` +
    (g ? `<p class="hint"><b>Chassis:</b> ${esc(g.chassis.join(", "))}${p.fitText ? ` · <b>Fits:</b> ${esc(p.fitText)}` : ""}</p>` : "") +
    fitModels.filter(m => m.note).map(m =>
      `<p class="hint"><b>${esc(m.name)}:</b> ${esc(m.note)}</p>`).join("");

  const altBlock = (p.alts && p.alts.length)
    ? `<div class="altlist">${p.alts.map(a => `<div class="altrow"><span>${esc(a)}</span><span class="tag">cross-reference</span></div>`).join("")}</div>`
    : `<p style="margin:0;font-size:13px;color:var(--ink-3)">No alternate numbers recorded.</p>`;

  $("#detailBody").innerHTML = `
    <div class="dsec">
      <h4>Part number</h4>
      ${eqPlateHTML(p.oem)}
      <p class="hint" style="margin-top:6px">${unverified(p) && p.gen
        ? `<span class="unver">Number to be confirmed — verify</span> This number is cited for this chassis but not yet confirmed against a published catalogue. Send us the chassis number and we confirm the fit before we order.`
        : unverified(p)
        ? `<span class="unver">Number to be confirmed — verify</span> The source lists this number with a doubt. We confirm it before we order.`
        : fitToVerify(p)
        ? `<span class="unver">Number to be confirmed — verify</span> The fit on this engine is still to be confirmed. We check it before we order.`
        : "Printed exactly as the maker's catalogue shows it."}</p>
      ${needsSerial(p) ? `<p class="hint"><span class="serialnote">Check frame/serial number</span> The fit depends on the serial, frame or engine code. Send it with your order.</p>` : ""}
      ${p.catalogue_name ? `<p class="hint">Catalogue name: ${esc(p.catalogue_name)}</p>` : ""}
    </div>
    <div class="dsec"><h4>Fits these ${esc(v ? v.unit : "machine")}s</h4>${fitBlock}</div>
    <div class="dsec"><h4>Also sold as</h4>${altBlock}</div>
    ${p.note ? `<div class="dsec"><h4>Catalogue note</h4><div class="notebox">${esc(p.note)}</div></div>` : ""}
    ${refsDetailHTML(p)}
    <div class="dsec">
      <h4>Price</h4>
      ${priceHTML(p)}
      <p class="hint">${[askPriceHint(), esc(v ? v.name : ""), esc(CAT_BY_ID[p.cat] ? CAT_BY_ID[p.cat].name : "")].filter(Boolean).join(" · ")}</p>
    </div>
    <button class="gobtn" data-add="${esc(p.id)}">Add to cart</button>`;

  $("#detailTitle").textContent = p.name;
  openDrawer("#detail");
}

/* ---------- Detail drawer: belt or impeller ---------- */
function openBnfDetail(p) {
  const v = VERT_BY_ID[p.vertical], g = p.grp && MODEL_BY_ID[p.grp];
  const row = (k, val) => val ? `<div class="altrow"><span>${esc(val)}</span><span class="tag">${esc(k)}</span></div>` : "";
  const c = CATV[p.vertical];
  const eLabel = c && (c.facets.find(([k]) => k === "e") || [])[1];
  const facts = [
    row("size", p.size),
    row("use", p.use),
    row("material", p.material),
    ...(c && p.d ? c.dims.map((lab, i) => p.d[i] ? row(lab === "Nominal" ? "bore / shaft" : lab.toLowerCase(), fmtNum(p.d[i]) + " mm") : "") : []),
    row("type", g ? g.title || g.name : p.type ? `${p.type}` : CAT_BY_ID[p.cat] ? CAT_BY_ID[p.cat].name : ""),
    row(eLabel ? eLabel.toLowerCase() : "", p.e),
    row("details", p.desc),
    row("brand", p.brand),
    row("stock no.", p.sku + (p.alt_sku ? " / " + p.alt_sku : "")),
  ].join("");
  let fitSec = "";
  if (p.vertical === "impellers") {
    const fitModels = p.fits.map(id => MODEL_BY_ID[id]).filter(Boolean);
    const xs = (p.xparts || []).map(id => BNF.xparts[id]).filter(Boolean);
    fitSec = `<div class="dsec"><h4>Fits these engines</h4>${fitModels.length
      ? `<div class="fitfull">${fitModels.map(m => `<span class="m"><b>${esc(eqModelName(m))}</b>${m.model_number ? " · " + esc(m.model_number) : ""}</span>`).join("")}</div>
         <div class="altlist">${xs.map(x => `<div class="altrow"><span>${esc(x.oem)} · ${esc(x.name)}</span><span class="tag">engine part, same number</span></div>`).join("")}</div>
         <p class="hint">This impeller's cross-reference list includes the engine part's number. Compare the size with the old impeller before you order.</p>`
      : `<p class="hint" style="margin:0">No engine we list carries one of these numbers yet. Send us the number on the old impeller, or the engine model and serial, and we will check the fit.</p>`}</div>`;
  }
  const altBlock = (p.alts && p.alts.length)
    ? `<div class="altlist">${p.alts.map(a => `<div class="altrow"><span>${esc(a)}</span><span class="tag">cross-reference</span></div>`).join("")}</div>`
    : `<p style="margin:0;font-size:13px;color:var(--ink-3)">No other numbers recorded.</p>`;
  $("#detailBody").innerHTML = `
    <div class="dsec">
      <h4>Part number</h4>
      ${eqPlateHTML(p.oem)}
      <p class="hint" style="margin-top:6px">As printed on our stock list.</p>
    </div>
    <div class="dsec"><h4>Size &amp; type</h4><div class="altlist">${facts}</div></div>
    ${isDiveV(p.vertical) ? `<div class="dsec"><p class="hint" style="margin:0">${esc(DIVE_SAFETY)}</p></div>` : ""}
    ${fitSec}
    <div class="dsec"><h4>${p.vertical === "impellers" || p.vertical === "filters" ? "Cross-reference numbers" : "Also sold as"}</h4>${altBlock}</div>
    <div class="dsec">
      <h4>Price</h4>
      ${priceHTML(p)}
      <p class="hint">${[stockLine(p).replace(/<[^>]+>/g, "").replace("●", "").trim(), askPriceHint(), esc(v ? v.name : "")].filter(Boolean).join(" · ")}</p>
    </div>
    <button class="gobtn" data-add="${esc(p.id)}">Add to cart</button>`;
  $("#detailTitle").textContent = `${p.name}`;
  openDrawer("#detail");
}

/* ---------- Detail drawer: the full interchange view ---------- */
function openDetail(id) {
  const p = PART_BY_ID[id];
  if (!p) return;
  if (isBnf(p)) return openBnfDetail(p);
  if (isEq(p)) return openEqDetail(p);
  const pn = parsePN(p.oem);
  const others = sameJob(p);

  const fitBlock = p.universal
    ? `<p style="margin:0;font-size:13.5px;color:var(--ink-2)">Universal — fits any motorcycle or scooter.</p>`
    : `<div class="fitfull">${p.fits.map(id2 => {
        const m = MODEL_BY_ID[id2];
        return m ? `<span class="m"><b>${esc(m.name)}</b> · ${m.cc}cc · ${esc(m.years)}</span>` : "";
      }).join("")}</div>`;

  const altBlock = (p.alts && p.alts.length)
    ? `<div class="altlist">${p.alts.map(a => {
        const oemish = /^[0-9A-Z]{3,5}-/.test(a);
        return `<div class="altrow"><span>${esc(a)}</span><span class="tag">${oemish ? "supersession / OEM" : "aftermarket equivalent"}</span></div>`;
      }).join("")}</div>`
    : `<p style="margin:0;font-size:13px;color:var(--ink-3)">No alternate numbers recorded.</p>`;

  const jobBlock = others.length
    ? `<div class="altlist">${others.map(o => `
        <div class="altrow">
          <span>${esc(o.oem)}</span>
          <span class="tag">${esc(o.fits.slice(0,2).map(i => MODEL_BY_ID[i] ? MODEL_BY_ID[i].name : "").filter(Boolean).join(", ")) || "universal"}${o.fits.length > 2 ? " +" + (o.fits.length - 2) : ""}</span>
        </div>`).join("")}</div>`
    : `<p style="margin:0;font-size:13px;color:var(--ink-3)">No other numbers in this group yet.</p>`;

  $("#detailBody").innerHTML = `
    <div class="dsec">
      <h4>Part number</h4>
      ${plateHTML(p.oem)}
      ${decodeHTML(p.oem)}
      ${isConfirmed(p) ? `<p class="hint" style="margin-top:6px">Confirmed against a published parts source.</p>` : isOwnSku(p) ? `<p class="hint" style="margin-top:6px">An avas.parts shop code. There is no manufacturer number for this item.</p>` : `<p class="hint" style="margin-top:6px"><span class="unver">Not yet confirmed</span> — check this number against the bike’s frame number before you order.</p>`}
    </div>

    ${pn.group || pn.family ? `<div class="dsec">
      <h4>How to read this number</h4>
      <p style="margin:0;font-size:13.5px;color:var(--ink-2)">
        ${pn.group ? `<b style="color:var(--ink)">${esc(pn.group)}</b> says what the part is — ${esc(GROUP[pn.group] || "an unlisted group")}. ` : ""}
        ${pn.family ? `<b style="color:var(--hot)">${esc(pn.family)}</b> is the model family — ${esc(FAMILY[pn.family] || "an unlisted family")}. ` : ""}
        The last block is the revision. Two parts sharing the first two blocks almost always interchange.
      </p>
    </div>` : ""}

    <div class="dsec"><h4>Fits these bikes</h4>${fitBlock}</div>
    <div class="dsec"><h4>Also sold as</h4>${altBlock}</div>
    <div class="dsec"><h4>Same job, other model families</h4>${jobBlock}</div>
    ${p.note ? `<div class="dsec"><h4>Note</h4><div class="notebox">${esc(p.note)}</div></div>` : ""}
    ${refsDetailHTML(p)}

    <div class="dsec">
      <h4>Price</h4>
      ${priceHTML(p)}
      <p class="hint">${[stockLine(p).replace(/<[^>]+>/g, "").trim(), !hasPrice(p) ? askPriceHint() : "", esc(CAT_BY_ID[p.cat].name)].filter(Boolean).join(" · ")}</p>
    </div>
    <button class="gobtn" data-add="${p.id}">Add to cart</button>`;

  $("#detailTitle").textContent = p.name;
  openDrawer("#detail");
}

/* ---------- Cart ---------- */
const cartCount = () => Object.values(state.cart).reduce((a, b) => a + b, 0);
const cartLines = () => Object.entries(state.cart)
  .map(([id, q]) => ({ p: PART_BY_ID[id], q }))
  .filter(x => x.p);

/* "Honda WB30XT3 water pump (WB30XT3-DR)" — the machine an equipment line is for. */
function machineLabel(p) {
  /* a Wave 2 line is for one model and one generation */
  if (p.gen && GEN_BY_ID[p.gen]) return `${eqModelName(MODEL_BY_ID[p.fits[0]])} ${GEN_BY_ID[p.gen].name}`;
  const pick = state.ctx[p.id] && MODEL_BY_ID[state.ctx[p.id]] ? [state.ctx[p.id]] : p.fits;
  const names = pick.slice(0, 2).map(id => {
    const m = MODEL_BY_ID[id];
    return m ? eqModelName(m) + (m.model_number ? ` (${m.model_number})` : "") : "";
  }).filter(Boolean);
  return names.join(", ") + (pick.length > 2 ? ` +${pick.length - 2} more` : "");
}

function saveCart() {
  localStorage.setItem("avas.cart", JSON.stringify(state.cart));
  for (const id of Object.keys(state.ctx)) if (!state.cart[id]) delete state.ctx[id];
  localStorage.setItem("avas.cartctx", JSON.stringify(state.ctx));
  const n = cartCount();
  $("#cartN").textContent = n;
  $("#cartN").dataset.empty = n ? "0" : "1";
}

function addToCart(id, silent) {
  const part = PART_BY_ID[id];
  if (part && state.model && (part.universal || part.fits.includes(state.model))) state.ctx[id] = state.model;
  state.cart[id] = (state.cart[id] || 0) + 1;
  saveCart();
  if (!silent) {
    const p = PART_BY_ID[id];
    toast(`${p.name} added`);
  }
  renderCart();
}

function setQty(id, q) {
  if (q <= 0) delete state.cart[id]; else state.cart[id] = q;
  saveCart(); renderCart();
}

/* Unpriced parts: online orders are quoted after checkout; the WhatsApp fallback confirms in the chat. */
function askPriceHint() {
  return onlineCheckoutOn() ? "We'll confirm the price and send you a quote when you order" : "We'll confirm the price on WhatsApp";
}

function zoneFee() {
  const z = ZONES.find(z => z.id === $("#zone").value);
  return z ? z.fee : 0;
}

function renderCart() {
  const lines = cartLines();
  const body = $("#cartBody");
  const online = onlineCheckoutOn();
  $("#waFoot").hidden = online;
  $("#coFoot").hidden = !online;

  if (!lines.length) {
    body.innerHTML = `<div class="empty">
      <h3>No parts yet</h3>
      <p>Pick your bike or engine, then add the parts you need. Free delivery to Malé, Hulhumalé and boats (harbour drop-off).</p>
    </div>`;
    $("#cartFoot").hidden = true;
    return;
  }
  $("#cartFoot").hidden = false;

  body.innerHTML = lines.map(({ p, q }) => `
    <div class="line">
      <div class="info">
        <div class="nm">${esc(p.name)}</div>
        <div class="pn">${esc(p.oem)}</div>
        ${isBnf(p) ? `<div class="pn">Stock no. ${esc(p.sku)}</div>` : ""}
        ${isEq(p) && machineLabel(p) ? `<div class="pn">For ${esc(machineLabel(p))}</div>` : ""}
        <div class="qty">
          <button data-q="${p.id}|${q - 1}" aria-label="Fewer">−</button>
          <span>${q}</span>
          <button data-q="${p.id}|${q + 1}" aria-label="More">+</button>
        </div>
      </div>
      <div class="rt"><div class="lp${hasPrice(p) ? "" : " ask"}">${hasPrice(p) ? money(p.price * q) : "price to confirm"}</div></div>
    </div>`).join("");

  const { pricedLines, askQty, sub, del, gst, total } = cartTotals(lines);
  $("#tSub").textContent = pricedLines.length ? money(sub) : "—";
  $("#tAsk").textContent = askQty ? `${askQty} item${askQty === 1 ? "" : "s"}` : "";
  $("#tAskRow").hidden = !askQty;
  $("#tDel").textContent = del ? money(del) : "Free";
  $("#tGst").textContent = money(gst);
  $("#tAll").textContent = askQty
    ? "MVR " + money(total) + " + prices to confirm"
    : "MVR " + money(total);
  $("#goBtn").disabled = !$("#custName").value.trim() || !$("#custPhone").value.trim();
  if (online) { $("#coCartTotals").innerHTML = estimateHTML(); renderCheckout(); }
}

function orderText() {
  const lines = cartLines();
  const z = ZONES.find(z => z.id === $("#zone").value);
  const { pricedLines, askQty, sub, del, gst, total } = cartTotals(lines);
  const ref = "AVAS-" + Math.random().toString(36).slice(2, 7).toUpperCase();

  return [
    `*avas.parts order ${ref}*`, "",
    ...lines.map(({ p, q }) => hasPrice(p)
      ? `${q} × ${p.name}\n   ${p.oem} — MVR ${money(p.price * q)}`
      : isEq(p)
        ? `${q} × ${p.name}\n   ${p.oem} — price to confirm` + (isBnf(p) ? `\n   Stock no. ${p.sku}` : "") +
          (machineLabel(p) ? `\n   For: ${machineLabel(p)}` : "")
        : `${q} × ${p.name}\n   ${p.oem} — price to confirm`),
    "",
    pricedLines.length ? `Subtotal: MVR ${money(sub)}` : "Subtotal: —",
    askQty ? `Price to confirm: ${askQty} item${askQty === 1 ? "" : "s"}` : "",
    `Delivery (${z.name}): ${del ? "MVR " + money(del) : "Free"}`,
    `GST 8%: MVR ${money(gst)}`,
    askQty
      ? `*Total: MVR ${money(total)} + prices to confirm*`
      : `*Total: MVR ${money(total)}*`,
    "",
    `Name: ${$("#custName").value.trim()}`,
    `Phone: ${$("#custPhone").value.trim()}`,
    `Address: ${$("#custIsland").value.trim() || "—"}`,
    $("#custNote").value.trim() ? `Note: ${$("#custNote").value.trim()}` : "",
  ].filter(Boolean).join("\n");
}

const waURL = (txt) => `https://wa.me/960${SHOP.whatsapp}?text=${encodeURIComponent(txt)}`;

function sendOrder() {
  const txt = orderText();
  window.open(waURL(txt), "_blank", "noopener");
  navigator.clipboard?.writeText(txt).catch(() => {});
  toast("Order opened in WhatsApp — also copied");
}

/* ---------- Online checkout (behind a flag; WhatsApp ordering otherwise) ---------- */
function onlineCheckoutOn() {
  return SHOP.onlineCheckout === true || BOOT_PARAMS.get("checkout") === "online";
}

/* ?api=<url> points the form at a local Worker while testing; only http(s) is accepted. */
function ordersApiBase() {
  const raw = BOOT_PARAMS.get("api");
  if (raw && /^https?:\/\//i.test(raw)) {
    try { return new URL(raw).href.replace(/\/+$/, ""); } catch {}
  }
  return String(SHOP.ordersApi || "").replace(/\/+$/, "");
}

const TURNSTILE_SITEKEY = "0x4AAAAAAGNINAID53bzGUrq";
const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/* Online orders deliver only here, free of charge. value = the canonical name the Worker stores. */
const DESTINATIONS = [
  { value: "Malé", label: "Malé", address: "Address", placeholder: "House or shop name, road" },
  { value: "Hulhumalé", label: "Hulhumalé", address: "Address", placeholder: "House or shop name, road" },
  { value: "Boats", label: "Boats (harbour drop-off)", address: "Vessel and harbour", placeholder: "Vessel name and harbour" },
];
const destinationOf = (v) => DESTINATIONS.find(d => d.value === v);
const co = { key: null, sig: null, token: null, widget: null, tsLoading: null, busy: false };

function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* Priced lines only; delivery is free to every destination we offer. */
function estimateHTML() {
  const lines = cartLines();
  const sub = lines.filter(({ p }) => hasPrice(p)).reduce((a, { p, q }) => a + p.price * q, 0);
  const askQty = lines.filter(({ p }) => !hasPrice(p)).reduce((a, { q }) => a + q, 0);
  const gst = Math.round(sub * SHOP.gstRate);
  return `
    <div><span>Subtotal</span><span>${sub ? "MVR " + money(sub) : "—"}</span></div>
    ${askQty ? `<div class="pending"><span>Ask for price</span><span>${askQty} item${askQty === 1 ? "" : "s"}</span></div>` : ""}
    <div><span>GST 8%</span><span>${money(gst)}</span></div>
    <div><span>Shipping</span><span>Free</span></div>
    <div class="grand"><span>Estimate</span><span>MVR ${money(sub + gst)}${askQty ? " + quote" : ""}</span></div>
    <p class="hint">Estimate only. Final totals are confirmed by our server and your quote.</p>`;
}

/* The machine a line was added for, when we know it. */
function forMachine(id) {
  const m = MODEL_BY_ID[state.ctx[id]];
  return m ? eqModelName(m) + (m.model_number ? ` (${m.model_number})` : "") : undefined;
}

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (!co.tsLoading) {
    co.tsLoading = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = TURNSTILE_SRC; s.async = true; s.defer = true;
      s.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing"));
      s.onerror = () => { co.tsLoading = null; s.remove(); reject(new Error("turnstile failed")); };
      document.head.appendChild(s);
    });
  }
  return co.tsLoading;
}

function mountTurnstile() {
  if (co.widget != null) return;
  loadTurnstile().then(ts => {
    if (co.widget != null) return;
    co.widget = ts.render($("#coTurnstile"), {
      sitekey: TURNSTILE_SITEKEY,
      callback: (t) => { co.token = t; },
      "expired-callback": () => { co.token = null; },
      "error-callback": () => { co.token = null; },
    });
  }, () => showCoError("The security check could not load. Check your connection and reopen checkout."));
}

function resetTurnstile() {
  co.token = null;
  if (window.turnstile && co.widget != null) window.turnstile.reset(co.widget);
}

function openCheckout() {
  if (!cartLines().length) return;
  $("#coForm").hidden = false;
  $("#coDone").hidden = true;
  $("#coTitle").textContent = "Checkout";
  renderCheckout();
  $("#cart").classList.remove("on");
  openDrawer("#checkout");
  mountTurnstile();
}

function renderCheckout() {
  const ask = cartLines().some(({ p }) => !hasPrice(p));
  $("#coAskNote").hidden = !ask;
  $("#coTotals").innerHTML = estimateHTML();
  if (!co.busy) $("#coSubmit").textContent = ask ? "Send quote request" : "Place order";
}

function showCoError(msg) {
  $("#coError").textContent = msg;
  $("#coError").hidden = !msg;
}

function setFieldErrors(errs) {
  $$("#coForm .ferr").forEach(el => {
    const msg = errs[el.dataset.err] || "";
    el.textContent = msg;
    const input = el.parentElement.querySelector("input,select,textarea");
    if (input) input.setAttribute("aria-invalid", msg ? "true" : "false");
  });
}

function readCustomer() {
  const v = (id) => $("#" + id).value.trim();
  return {
    name: v("coName"), phone: v("coPhone").replace(/[\s-]/g, ""), email: v("coEmail"),
    destination: v("coDestination"), address: v("coAddress"), notes: v("coNotes"),
  };
}

function validateCustomer(c) {
  const e = {};
  if (!c.name) e.name = "Enter your name.";
  if (!c.phone) e.phone = "Enter your phone number.";
  else if (!/^(\+?960)?\d{7}$/.test(c.phone)) e.phone = "Enter a 7-digit Maldives number, e.g. 7712345 or +960 7712345.";
  if (c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) e.email = "Check the email address.";
  if (!destinationOf(c.destination)) e.destination = "Choose Malé, Hulhumalé or Boats (harbour drop-off).";
  if (!c.address) e.address = c.destination === "Boats" ? "Enter the vessel name and harbour." : "Enter your address.";
  return e;
}

async function submitCheckout(ev) {
  ev.preventDefault();
  if (co.busy) return;
  showCoError("");
  const customer = readCustomer();
  const errs = validateCustomer(customer);
  setFieldErrors(errs);
  if (Object.keys(errs).length) {
    $("#coForm [aria-invalid='true']").focus();
    return;
  }
  const lines = Object.entries(state.cart).map(([id, qty]) => {
    const l = { id, qty };
    const fm = forMachine(id);
    if (fm) l.forMachine = fm;
    return l;
  });
  if (!lines.length) { showCoError("Your order is empty."); return; }
  if (!co.token) { showCoError("Please wait for the security check to finish, then try again."); return; }

  /* Older Workers read atoll/island; send the same canonical destination there too. */
  customer.atoll = customer.island = customer.destination;
  /* One key per attempt: a retry of the same details reuses it, an edit gets a new one. */
  const sig = JSON.stringify({ customer, lines });
  if (sig !== co.sig) { co.sig = sig; co.key = uuid(); }

  co.busy = true;
  const btn = $("#coSubmit"), label = btn.textContent;
  btn.disabled = true; btn.textContent = "Sending…";
  let res, data = null;
  try {
    res = await fetch(ordersApiBase() + "/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": co.key },
      body: JSON.stringify({ customer, lines, turnstileToken: co.token }),
    });
    data = await res.json().catch(() => null);
  } catch {
    res = null;
  }
  co.busy = false;
  btn.disabled = false; btn.textContent = label;

  if (res && (res.status === 200 || res.status === 201) && data && data.orderNo) {
    showConfirmation(data);
    return;
  }
  if (!res) showCoError("We could not reach the order server. Check your connection and try again.");
  else {
    if (data && data.fields && typeof data.fields === "object") {
      const f = {};
      for (const [k, msg] of Object.entries(data.fields)) {
        const key = k.replace(/^customer\./, "");
        f[key === "atoll" || key === "island" ? "destination" : key] = String(msg);
      }
      setFieldErrors(f);
    }
    showCoError((data && data.message) ? String(data.message) : `Something went wrong (error ${res.status}). Please try again.`);
  }
  resetTurnstile();
}

function showConfirmation(d) {
  const quote = d.status === "quote_requested";
  const track = /^https?:\/\//i.test(d.trackUrl || "") ? d.trackUrl : "";
  const t = d.totals || {};
  const total = typeof t.total === "number"
    ? `<p class="hint">Total with free delivery: ${esc(t.currency || "MVR")} ${money(t.total)}${t.hasAskLines ? " + items to price" : ""}</p>` : "";
  $("#coDone").innerHTML = `
    <div class="codone">
      <div class="colab">${quote ? "Quote request received" : "Order received"}</div>
      <div class="cono">${esc(d.orderNo)}</div>
      <p>${quote
        ? "We'll price the items marked Ask for price and send you a quote. Delivery is free."
        : "Your order is awaiting payment by bank transfer. Delivery is free. Bank transfer details to follow."}</p>
      ${total}
      ${track ? `<a class="gobtn cotrack" href="${esc(track)}" target="_blank" rel="noopener">Track your order</a>` : ""}
      <p class="hint">Keep your order number. Pay by bank transfer only; cash on delivery is not available.</p>
    </div>`;
  $("#coForm").hidden = true;
  $("#coDone").hidden = false;
  $("#coTitle").textContent = quote ? "Quote requested" : "Thank you";
  $("#coNotes").value = "";
  setFieldErrors({});
  co.key = co.sig = null;
  if (window.turnstile && co.widget != null) window.turnstile.remove(co.widget);
  co.widget = null; co.token = null;
  state.cart = {}; saveCart(); renderCart();
}

/* ---------- Drawers, toast ---------- */
function openDrawer(sel) { $(sel).classList.add("on"); $("#scrim").classList.add("on"); }
function closeDrawers() {
  $$(".drawer").forEach(d => d.classList.remove("on"));
  $("#scrim").classList.remove("on");
}

let toastT;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove("on"), 1900);
}

/* ---------- Zones in footer + select ---------- */
function renderZones() {
  const fee = z => z.fee ? `MVR ${z.fee}` : "Free";
  $("#zone").innerHTML = ZONES.map(z =>
    `<option value="${z.id}">${esc(z.name)} — ${fee(z)}</option>`).join("");
}

/* ---------- Wire up ---------- */
/* A search across everything (no make picked) puts the results right under the
   top pill rows: Step 1, Step 2 and the generation row step aside until the
   search box is cleared. A search inside a picked make keeps its rows. */
function syncSearching() {
  $(".hero").classList.toggle("searching", !!state.q.trim() && !state.brand && !state.model);
}
function render() {
  renderVerticals(); renderHero(); renderPickers(); syncSearching();
  if (!vertReady(state.vertical)) { renderResults(); syncURL(); return; }
  renderRail(); renderResults(); syncURL();
}

/* ---------- Deep links: ?v=outboards&m=<model-id>&q=… ---------- */
const BOOT_PARAMS = new URLSearchParams(location.search);
/* Catalogue filters in the URL: t type, br brand, e material / seal, d1 d2 d3
   sizes, in=1 in stock only, fq the in-category filter text. */
const FPARAMS = { t: "t", b: "br", e: "e", d1: "d1", d2: "d2", d3: "d3", stock: "in" };
let urlTouched = ["v", "m", "b", "g", "q"].some(k => BOOT_PARAMS.has(k));
function syncURL() {
  if (!urlTouched && state.vertical === "bikes") return;   // the bike default never touches the URL
  urlTouched = true;
  const ps = new URLSearchParams();
  if (state.vertical !== "bikes") ps.set("v", state.vertical);
  if (state.model) ps.set("m", state.model);
  else if (state.brand) ps.set("b", state.brand);
  if (state.model && state.gen) ps.set("g", state.gen);
  if (state.q.trim() && BOOT_PARAMS.has("q")) ps.set("q", state.q.trim());
  if (isCatV(state.vertical)) {
    for (const [k, name] of Object.entries(FPARAMS)) if (state.f[k]) ps.set(name, k === "stock" ? "1" : state.f[k]);
    if (state.fq.trim()) ps.set("fq", state.fq.trim());
  }
  for (const k of ["checkout", "api"]) if (BOOT_PARAMS.has(k)) ps.set(k, BOOT_PARAMS.get(k));
  const qs = ps.toString();
  try { history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash); } catch {}
}

function applyDeepLink() {
  const ps = BOOT_PARAMS;
  const v = ps.get("v"), m = ps.get("m"), b = ps.get("b"), g = ps.get("g"), q = ps.get("q");
  if (q) { state.q = q; $("#q").value = q; }
  const apply = () => {
    const model = m && MODEL_BY_ID[m];
    if (model) {
      /* ?v=impellers&m=<engine> lists the impellers for that engine, not the engine page */
      if (!isBnfV(state.vertical)) state.vertical = model.vertical || "bikes";
      /* Diving picks a group directly; there is no make to show. */
      state.brand = isDiveV(state.vertical) ? null : model.brand; state.model = m;
      if (g && GEN_BY_ID[g] && GEN_BY_ID[g].model === m) state.gen = g;
    } else if (b) state.brand = b;
    render();
  };
  if (v && VERT_BY_ID[v]) state.vertical = v;
  if (isCatV(state.vertical)) {
    for (const [k, name] of Object.entries(FPARAMS)) if (ps.get(name)) state.f[k] = k === "stock" ? true : ps.get(name);
    state.fq = ps.get("fq") || "";
  }
  const wide = (q && q.trim().length >= 2) || (m && !MODEL_BY_ID[m] && !isBnfV(state.vertical));
  if (wide) { ensureFor(state.vertical); loadAll().then(apply); }
  else if (state.vertical !== "bikes") { ensureFor(state.vertical); loadFor(state.vertical).then(apply, () => {}); }
  else if (m || b || q) apply();
}

function chooseVertical(v) {
  if (!VERT_BY_ID[v]) return;
  if (v === state.vertical && vertReady(v)) return;
  state.vertical = v;
  state.brand = state.model = state.gen = state.cat = null;
  state.f = {}; state.fq = ""; state.limit = PAGE;
  if (v !== "bikes") ensureFor(v);
  render();
}

/* An ask-for-price card (in a list or a search): open that model's page. */
function pickModel(id) {
  const m = MODEL_BY_ID[id];
  if (!m) return;
  state.vertical = m.vertical; state.brand = m.brand; state.model = id;
  state.gen = state.cat = null; state.q = ""; $("#q").value = "";
  ensureFor(m.vertical);
  render();
  $("#rTitle").scrollIntoView({ block: "start", behavior: "smooth" });
}

/* An impeller stock tag on an engine part: open that impeller on the Impellers page. */
function showImpeller(sku) {
  closeDrawers();
  state.vertical = "impellers";
  state.brand = state.model = state.gen = state.cat = null;
  state.f = {}; state.fq = ""; state.limit = PAGE;
  state.q = sku; $("#q").value = sku;
  ensureFor("impellers");
  render();
  $("#rTitle").scrollIntoView({ block: "start", behavior: "smooth" });
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-imp],[data-vertical],[data-brand],[data-model],[data-gen],[data-pick],[data-cat],[data-add],[data-detail],[data-q],[data-clear],[data-close],[data-ft],[data-fe],[data-fstock],[data-fclear],[data-more]");
  if (!t) return;
  if (t.dataset.ft !== undefined) return setFilter("t", state.f.t === t.dataset.ft ? "" : t.dataset.ft);
  if (t.dataset.fe !== undefined) return setFilter("e", state.f.e === t.dataset.fe ? "" : t.dataset.fe);
  if (t.dataset.fstock) return setFilter("stock", !state.f.stock);
  if (t.dataset.fclear) { state.f = {}; state.fq = ""; if ($("#fq")) $("#fq").value = ""; return setFilter("t", ""); }
  if (t.dataset.more) return showMore();
  if (t.dataset.imp) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;   // new tab: let the link work
    e.preventDefault();
    return showImpeller(t.dataset.imp);
  }

  if (t.dataset.vertical !== undefined) {
    chooseVertical(t.dataset.vertical);
  } else if (t.dataset.brand !== undefined) {
    state.brand = state.brand === t.dataset.brand ? null : t.dataset.brand;
    state.model = state.gen = null; render();
  } else if (t.dataset.model !== undefined) {
    state.model = state.model === t.dataset.model ? null : t.dataset.model;
    state.gen = null; render();
  } else if (t.dataset.gen !== undefined) {
    state.gen = state.gen === t.dataset.gen ? null : t.dataset.gen;
    render();
  } else if (t.dataset.pick !== undefined) {
    pickModel(t.dataset.pick);
  } else if (t.dataset.cat !== undefined) {
    state.cat = t.dataset.cat || null; render();
  } else if (t.dataset.add) {
    addToCart(t.dataset.add);
  } else if (t.dataset.detail) {
    openDetail(t.dataset.detail);
  } else if (t.dataset.q) {
    const [id, q] = t.dataset.q.split("|"); setQty(id, +q);
  } else if (t.dataset.clear) {
    state.brand = state.model = state.gen = state.cat = null; state.q = ""; $("#q").value = "";
    state.f = {}; state.fq = ""; state.limit = PAGE; hideFacets(); render();
  } else if (t.dataset.close !== undefined) {
    closeDrawers();
  }
});

/* Phones have no "/" shortcut and less room: keep the search hint short. */
if (matchMedia("(max-width: 640px)").matches) $("#q").placeholder = "Part number, model or what it does…";

/* Typing a query pulls in the equipment catalogue, the belts / impellers, the
   dive O-rings and the Wave 2 vehicles (debounced) so a part number like 6CE-WS24A-00, an engine
   code like KTA19, a belt size like 8PK1440 or an O-ring like AS-014 is found
   from any page. */
let eqSearchT;
$("#q").addEventListener("input", (e) => {
  state.q = e.target.value; state.limit = PAGE; syncSearching(); renderRail(); renderResults();
  if (!(EQ.loaded && BN.loaded && DV.loaded && W2.loaded) && state.q.trim().length >= 2) {
    clearTimeout(eqSearchT);
    eqSearchT = setTimeout(() => loadAll().then(() => { renderRail(); renderResults(); }), 250);
  }
});
$("#cartOpen").addEventListener("click", () => { renderCart(); openDrawer("#cart"); });
$("#scrim").addEventListener("click", closeDrawers);
$("#zone").addEventListener("change", renderCart);
["custName", "custPhone"].forEach(id => $("#" + id).addEventListener("input", renderCart));
$("#goBtn").addEventListener("click", sendOrder);
$("#coOpen").addEventListener("click", openCheckout);
$("#coBack").addEventListener("click", () => { $("#checkout").classList.remove("on"); renderCart(); openDrawer("#cart"); });
$("#coForm").addEventListener("submit", submitCheckout);
$("#coDestination").innerHTML = `<option value="">Choose destination</option>` +
  DESTINATIONS.map(d => `<option value="${esc(d.value)}">${esc(d.label)}</option>`).join("");
function syncAddressField() {
  const d = destinationOf($("#coDestination").value) || DESTINATIONS[0];
  $("#coAddressLabel").textContent = d.address;
  $("#coAddress").placeholder = d.placeholder;
}
$("#coDestination").addEventListener("change", syncAddressField);
syncAddressField();
$("#clearBtn").addEventListener("click", () => {
  state.brand = state.model = state.gen = state.cat = null; state.q = ""; $("#q").value = "";
  state.f = {}; state.fq = ""; state.limit = PAGE; hideFacets(); render();
});
/* Catalogue filters: typing filters the category instantly (pickers keep focus:
   only their options and counts are redrawn); a drop-down sets one size. */
document.addEventListener("input", (e) => {
  if (e.target.id !== "fq") return;
  state.fq = e.target.value; state.limit = PAGE;
  renderCatPickers(); renderResults(); syncURL();
});
document.addEventListener("change", (e) => {
  const k = e.target.dataset && e.target.dataset.fk;
  if (k) setFilter(k, e.target.value);
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeDrawers();
  if (e.key === "/" && document.activeElement !== $("#q")) {
    e.preventDefault();
    /* The search sits in the hero, not the sticky bar: bring it back into view first. */
    const r = $("#q").getBoundingClientRect(), top = $(".bar").getBoundingClientRect().bottom;
    if (r.top < top || r.bottom > innerHeight) $("#q").scrollIntoView({ block: "center" });
    $("#q").focus({ preventScroll: true });
  }
});

renderZones();
render();
saveCart();
renderCart();
applyDeepLink();
/* An order saved with equipment lines needs the equipment catalogue to show them. */
if (Object.keys(state.cart).some(id => !PART_BY_ID[id])) loadAll().then(renderCart);

/* ---------- Drop-downs: a paper menu over every native <select> ----------
   The native select stays in the DOM with its id, name, options and listeners,
   laid transparently over a trigger button so it keeps the same box; it never
   takes pointer or keyboard focus, so the OS picker never opens. Picking an
   option sets the select's value and fires bubbling input + change, so every
   existing listener runs as before. Without this script the selects still work. */
const DD = (() => {
  const SEARCH_MIN = 9;   // more than 8 options gets a filter box
  const CHEV = `<svg class="dd-chev" viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false"><path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const CHECK = `<svg class="dd-check" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false"><path d="M3 7.4 5.8 10 11 4.2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const narrow = matchMedia("(max-width: 640px)");
  const coarse = matchMedia("(pointer: coarse)");
  const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
  const indexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "selectedIndex");
  let uid = 0, open = null;   // open: { sel, btn, menu, list, input, items, active }

  function labelText(sel) {
    if (sel.getAttribute("aria-label")) return sel.getAttribute("aria-label");
    const l = sel.labels && sel.labels[0];
    if (!l) return "";
    if (!l.contains(sel)) return l.textContent.trim();
    const s = l.querySelector(":scope > span");
    return s ? s.textContent.trim() : "";
  }
  const optText = (o) => (o.label || o.textContent).trim();

  function enhance(sel) {
    if (sel.dataset.dd || sel.multiple || sel.size > 1) return;
    const id = "dd" + (++uid);
    sel.dataset.dd = id;
    const wrap = document.createElement("span");
    wrap.className = "dd";
    wrap.innerHTML = `<span class="dd-sr" id="${id}-l"></span><button type="button" class="dd-btn" id="${id}-b" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="${id}-l ${id}-v"><span class="dd-val"><span class="dd-txt" id="${id}-v"></span><span class="dd-size" aria-hidden="true"></span></span>${CHEV}</button>`;
    sel.before(wrap);
    wrap.append(sel);
    sel.tabIndex = -1;
    sel.setAttribute("aria-hidden", "true");
    const btn = wrap.querySelector(".dd-btn");
    sel._dd = { wrap, btn };
    /* select.value = x and selectedIndex = n fire no event: keep the trigger in step. */
    Object.defineProperty(sel, "value", { configurable: true, get() { return valueDesc.get.call(this); }, set(v) { valueDesc.set.call(this, v); sync(this); } });
    Object.defineProperty(sel, "selectedIndex", { configurable: true, get() { return indexDesc.get.call(this); }, set(v) { indexDesc.set.call(this, v); sync(this); } });
    sel.addEventListener("change", () => sync(sel));
    sel.addEventListener("input", () => sync(sel));
    /* label clicks, form validation and scripts that focus the select land on the trigger */
    sel.addEventListener("focus", () => btn.focus());
    sel.addEventListener("mousedown", (e) => { e.preventDefault(); btn.focus(); toggle(sel); });
    sel.addEventListener("keydown", (e) => e.preventDefault());
    sel.form && sel.form.addEventListener("reset", () => setTimeout(() => sync(sel)));
    new MutationObserver(() => sync(sel)).observe(sel, { childList: true, subtree: true, characterData: true, attributes: true,
      attributeFilter: ["disabled", "hidden", "selected", "label", "aria-invalid", "aria-label", "required"] });
    btn.addEventListener("click", () => toggle(sel));
    btn.addEventListener("keydown", (e) => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key) && open?.sel !== sel) {
        e.preventDefault(); openMenu(sel, e.key === "ArrowUp" ? "last" : "selected", true);
      }
    });
    sync(sel);
  }

  function sync(sel) {
    const d = sel._dd;
    if (!d) return;
    const o = sel.options[indexDesc.get.call(sel)];
    d.wrap.querySelector(".dd-txt").textContent = o ? optText(o) : "";
    d.wrap.querySelector(".dd-sr").textContent = labelText(sel);
    /* reserve the widest option's width, as a native select does, so the trigger never jumps */
    let wide = "";
    for (const x of sel.options) if (optText(x).length > wide.length) wide = optText(x);
    d.wrap.querySelector(".dd-size").textContent = wide;
    d.btn.disabled = sel.disabled;
    d.wrap.hidden = sel.hidden;
    const inv = sel.getAttribute("aria-invalid");
    if (inv) d.btn.setAttribute("aria-invalid", inv); else d.btn.removeAttribute("aria-invalid");
    d.btn.classList.toggle("dd-ph", !sel.value && sel.required);
    if (open?.sel === sel) {
      if (sel.disabled || !sel.isConnected) close(false);
      else { buildItems(); filter(); }
    }
  }

  function toggle(sel) { open?.sel === sel ? close(true) : openMenu(sel, "selected", false); }

  function openMenu(sel, start, fromKey) {
    if (sel.disabled) return;
    close(false);
    const d = sel._dd, id = sel.dataset.dd;
    const many = sel.options.length >= SEARCH_MIN;
    const menu = document.createElement("div");
    menu.className = "dd-menu" + (many ? " has-search" : "");
    menu.innerHTML = (many ? `<div class="dd-search"><svg viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" focusable="false"><circle cx="6" cy="6" r="4.25" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="m9.2 9.2 3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg><input type="text" role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="${id}-list" aria-label="Filter ${esc(labelText(sel).toLowerCase() || "options")}" placeholder="Type to filter…" autocomplete="off" spellcheck="false" enterkeyhint="done"></div>` : "") +
      `<ul class="dd-list" id="${id}-list" role="listbox" tabindex="-1" aria-labelledby="${id}-l"></ul><div class="dd-empty" hidden>No matches</div>`;
    document.body.append(menu);
    open = { sel, btn: d.btn, menu, list: menu.querySelector(".dd-list"), input: menu.querySelector(".dd-search input"), items: [], active: -1, typed: "", typedT: 0 };
    buildItems();
    d.btn.setAttribute("aria-expanded", "true");
    d.btn.setAttribute("aria-controls", id + "-list");
    d.wrap.classList.add("open");
    position();
    const vis = visible();
    const cur = vis.find(it => it.opt.selected && !it.opt.disabled);
    setActive(start === "last" ? vis.filter(it => !it.opt.disabled).pop() : cur || vis.find(it => !it.opt.disabled), "center");
    /* desktop: straight into the filter box; touch screens: no keyboard jump until the box is tapped */
    if (open.input && !(coarse.matches || narrow.matches)) open.input.focus({ preventScroll: true });
    else open.list.focus({ preventScroll: true });
    menu.addEventListener("keydown", onKey);
    menu.addEventListener("mousedown", (e) => { if (e.target !== open?.input) e.preventDefault(); });
    menu.addEventListener("click", (e) => {
      const li = e.target.closest(".dd-opt");
      if (li && !li.hasAttribute("aria-disabled")) choose(open.items.find(it => it.li === li));
    });
    menu.addEventListener("pointermove", (e) => {
      const li = e.target.closest(".dd-opt");
      if (li && !li.hasAttribute("aria-disabled") && open.items[open.active]?.li !== li) setActive(open.items.find(it => it.li === li), null);
    });
    open.input?.addEventListener("input", () => { filter(); setActive(visible().find(it => !it.opt.disabled), "start"); });
  }

  function buildItems() {
    const o = open, id = o.sel.dataset.dd, prev = o.items[o.active]?.opt;
    o.items = [...o.sel.options].filter(x => !x.hidden).map((opt, i) => {
      const li = document.createElement("li");
      li.className = "dd-opt";
      li.id = `${id}-o${i}`;
      li.setAttribute("role", "option");
      li.setAttribute("aria-selected", String(opt.selected));
      if (opt.disabled) li.setAttribute("aria-disabled", "true");
      li.innerHTML = `<span class="dd-otxt"></span>${CHECK}`;
      li.firstChild.textContent = optText(opt);
      return { opt, li, text: optText(opt).toLowerCase() };
    });
    o.list.replaceChildren(...o.items.map(it => it.li));
    o.active = prev ? o.items.findIndex(it => it.opt === prev) : -1;
    if (o.active >= 0) o.items[o.active].li.classList.add("on");
  }
  const visible = () => open.items.filter(it => !it.li.hidden);

  function filter() {
    const q = (open.input?.value || "").trim().toLowerCase();
    for (const it of open.items) it.li.hidden = !!q && !it.text.includes(q);
    const none = !visible().length;
    open.menu.querySelector(".dd-empty").hidden = !none;
    open.list.hidden = none;
    if (open.items[open.active]?.li.hidden) setActive(null);
    position();
  }

  function setActive(it, scroll) {
    const o = open;
    o.items[o.active]?.li.classList.remove("on");
    o.active = it ? o.items.indexOf(it) : -1;
    const tgt = o.input || o.list;
    if (it) {
      it.li.classList.add("on");
      tgt.setAttribute("aria-activedescendant", it.li.id);
      if (o.input) o.list.removeAttribute("aria-activedescendant");
      if (scroll) {
        const L = o.list, top = it.li.offsetTop, h = it.li.offsetHeight;
        if (scroll === "center") L.scrollTop = top - (L.clientHeight - h) / 2;
        else if (scroll === "start") L.scrollTop = 0;
        else if (top < L.scrollTop) L.scrollTop = top;
        else if (top + h > L.scrollTop + L.clientHeight) L.scrollTop = top + h - L.clientHeight;
      }
    } else tgt.removeAttribute("aria-activedescendant");
  }

  function move(step) {
    const vis = visible().filter(it => !it.opt.disabled);
    if (!vis.length) return;
    const i = vis.indexOf(open.items[open.active]);
    setActive(vis[i < 0 ? (step > 0 ? 0 : vis.length - 1) : Math.max(0, Math.min(vis.length - 1, i + step))], "nearest");
  }

  function onKey(e) {
    /* the page's own shortcuts ("/" focuses the search, Escape closes drawers) stay out of an open menu */
    e.stopPropagation();
    const o = open;
    if (!o) return;
    const page = Math.max(1, Math.floor(o.list.clientHeight / (o.items[0]?.li.offsetHeight || 36)) - 1);
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); move(1); return;
      case "ArrowUp": e.preventDefault(); move(-1); return;
      case "PageDown": e.preventDefault(); move(page); return;
      case "PageUp": e.preventDefault(); move(-page); return;
      case "Home": case "End":
        if (o.input && document.activeElement === o.input && o.input.value) return;   // caret keys inside the filter text
        e.preventDefault(); { const v = visible().filter(it => !it.opt.disabled); setActive(e.key === "Home" ? v[0] : v[v.length - 1], "nearest"); } return;
      case "Enter": e.preventDefault(); if (o.items[o.active]) choose(o.items[o.active]); return;
      case "Escape": e.preventDefault(); close(true); return;
      case "Tab": close(false); o.btn.focus(); return;   // Tab moves on from the trigger
      case " ":
        if (document.activeElement !== o.input) { e.preventDefault(); if (o.items[o.active]) choose(o.items[o.active]); }
        return;
    }
    if (document.activeElement !== o.input && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (o.input) { o.input.focus(); return; }   // typing on the list goes into the filter box
      const now = Date.now();
      o.typed = (now - o.typedT < 700 ? o.typed : "") + e.key.toLowerCase();
      o.typedT = now;
      const vis = visible().filter(it => !it.opt.disabled);
      const from = Math.max(0, vis.indexOf(o.items[o.active]) + (o.typed.length === 1 ? 1 : 0));
      const hit = [...vis.slice(from), ...vis.slice(0, from)].find(it => it.text.startsWith(o.typed));
      if (hit) setActive(hit, "nearest");
    }
  }

  function choose(it) {
    if (!it || it.opt.disabled) return;
    const sel = open.sel, changed = !it.opt.selected;
    close(true);
    if (!changed) return;
    valueDesc.set.call(sel, it.opt.value);
    sync(sel);
    sel.dispatchEvent(new Event("input", { bubbles: true }));
    sel.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function close(refocus) {
    const o = open;
    if (!o) return;
    open = null;
    o.menu.remove();
    o.btn.setAttribute("aria-expanded", "false");
    o.btn.removeAttribute("aria-controls");
    o.sel._dd.wrap.classList.remove("open");
    if (refocus && o.btn.isConnected) o.btn.focus({ preventScroll: true });
  }

  function position() {
    const o = open;
    if (!o) return;
    const r = o.btn.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    const vh = window.visualViewport ? visualViewport.height : innerHeight;
    if (!o.btn.isConnected || r.bottom < 0 || r.top > vh || (!r.width && !r.height)) { close(false); return; }
    const m = o.menu, gap = 4, edge = 8;
    const minW = Math.max(r.width, narrow.matches ? 200 : 160), maxW = Math.min(narrow.matches ? vw - 2 * edge : 360, vw - 2 * edge);
    m.style.minWidth = Math.min(minW, maxW) + "px";
    m.style.maxWidth = maxW + "px";
    m.style.maxHeight = "";
    const below = vh - r.bottom - gap - edge, above = r.top - gap - edge;
    /* Open below like a native select; flip above only when the space below
       cannot fit even a short list and there is more room above. */
    const natural = Math.min(m.scrollHeight, 320);
    const up = below < Math.min(natural, 150) && above > below;
    const room = Math.min(vh - 2 * edge, Math.max(120, Math.min(320, up ? above : below)));
    m.style.maxHeight = room + "px";
    const h = Math.min(m.offsetHeight, room);
    const top = up ? r.top - gap - h : r.bottom + gap;
    m.style.top = Math.max(edge, Math.min(top, vh - edge - h)) + "px";
    m.classList.toggle("up", up);
    const w = m.offsetWidth;
    m.style.left = Math.max(edge, Math.min(r.left, vw - edge - w)) + "px";
  }

  function scan(root) {
    if (root.matches?.("select")) enhance(root);
    root.querySelectorAll?.("select:not([data-dd])").forEach(enhance);
  }

  document.addEventListener("pointerdown", (e) => {
    if (open && !open.menu.contains(e.target) && !open.sel._dd.wrap.contains(e.target)) close(false);
  }, true);
  /* Escape on an open menu closes the menu only, never the cart or checkout drawer under it */
  window.addEventListener("keydown", (e) => {
    if (open && e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(true); }
  }, true);
  document.addEventListener("scroll", (e) => { if (open && !open.menu.contains(e.target)) position(); }, true);
  window.addEventListener("resize", () => position());
  window.visualViewport?.addEventListener("resize", () => position());

  let queued = false;
  new MutationObserver((recs) => {
    if (queued) return;
    if (!recs.some(r => [...r.addedNodes].some(n => n.nodeType === 1 && (n.nodeName === "SELECT" || n.querySelector?.("select:not([data-dd])"))))) return;
    queued = true;
    queueMicrotask(() => { queued = false; scan(document.body); });
  }).observe(document.body, { childList: true, subtree: true });
  scan(document.body);
  return { scan, close };
})();
