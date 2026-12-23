/* The ten BNF PLUS catalogue categories behind "Browse by product" (everything
   except Belts and Impellers, which keep their own builder in build-bnf.js).

   Reads src-data/bnf/<file>.csv (written by tools/prep-bnf-src.js) and returns
   compact, price-free category blocks for data-bnf.js:

     { id, name, unit, units, cat, step1, facets, dims, types[], names[], brands[], ev[], rows[] }

   A row is an array, trailing empties dropped:
     [0 sku, 1 printed number, 2 brand index, 3 type index, 4 title index,
      5 stock (1 in stock, 0 order in), 6 d1, 7 d2, 8 d3, 9 facet-e index,
      10 size text, 11 cross refs ("a,b,c"), 12 description]
   brand / title / facet-e index 0 means "none". A missing dimension is 0.
   app.js (expandCatalogue) turns rows into part objects: price:null,
   askPrice:true, no photo, no link. Never a price, cost or quantity. */
const fs = require("fs");
const path = require("path");

/* ---------- CSV ---------- */
function parseCSV(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); rows.push(row); row = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const head = rows.shift();
  const bad = head.filter(h => /price|cost|mvr|margin|purchase|qty|quantity|location|site|source|edited/i.test(h));
  if (bad.length) throw new Error(`refusing to build: non-public column(s) ${bad.join(", ")} — BNF PLUS prices and internal fields never reach the site`);
  return rows.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((k, i) => [k, (r[i] || "").trim()])));
}

/* ---------- Text helpers ---------- */
const BRAND = {
  KOYO: "Koyo", TIMKEN: "Timken", NACHI: "Nachi", MITSUSMI: "Mitsusmi", MITSUBOSHI: "Mitsuboshi",
  LUXMIF: "Luxmif", GLORY: "Glory", ABPON: "Abpon", PERMATEX: "Permatex", WINKEL: "Winkel", DEVCON: "Devcon",
  MITUTOYO: "Mitutoyo", BRITON: "Briton", ARZOL: "Arzol", MOBIL: "Mobil", SHELL: "Shell", SAKURA: "Sakura",
  FLEETGUARD: "Fleetguard", "SURE FILTER": "Sure Filter", LASEN: "Lasen", DONALDSON: "Donaldson", PIONEER: "Pioneer",
  CATERPILLAR: "Caterpillar", OSAKA: "Osaka", BALDWIN: "Baldwin", EUROFIL: "Eurofil", MANN: "Mann",
  BAUDOUIN: "Baudouin", FILTRON: "Filtron", FLOURISHED: "Flourished", SUNFIELD: "Sunfield", PALIN: "Palin",
  FILGUARD: "Filguard", NISSIN: "Nissin", YAMAHA: "Yamaha", RACOR: "Racor", YANMAR: "Yanmar", SHERWOOD: "Sherwood",
  NACTEC: "Nactec", MALEX: "Malex", DEUTZ: "Deutz", HENGST: "Hengst", "KOBE STEEL": "Kobe Steel", "MAHLE/KNECHT": "Mahle/Knecht",
  VOLVO: "Volvo", "WAT SUN": "Wat Sun",
};
/* Not brands: blanks, placeholders, a part number in the brand column. */
const NO_BRAND = /^(|none|generic|local|kh10225)$/i;
const brandName = (b) => NO_BRAND.test(b) ? "" : (BRAND[b.toUpperCase()] || b);
const num = (v) => { const n = parseFloat(v); return isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : 0; };
const tidy = (s) => String(s || "").replace(/[‐-―]/g, "-").replace(/\s+/g, " ").trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/* "LX 202-30 Luxmif" → "LX 202-30"; "Permatex 24210 Medium Strength" → "24210 Medium Strength". */
function stripBrand(s, brand, extra = []) {
  let out = tidy(s);
  for (const w of [brand, ...extra].filter(Boolean)) {
    out = out.replace(new RegExp(`^${esc(w)}\\b[:\\s]*`, "i"), "").replace(new RegExp(`\\s+${esc(w)}$`, "i"), "");
  }
  return out.replace(/\s+-$/, "").replace(/^-\s+/, "").trim();
}
const sentence = (s) => { s = tidy(s).toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
/* "OD80 ID65 H178 Thd 3/4"X16" → "OD 80 · ID 65 · H 178 · thread 3/4"X16" */
function sizeText(s) {
  s = tidy(s).replace(/\s*\b[A-Z]+ LINK:\s*/g, " ").replace(/\bLINK:\s*/g, "").trim();
  if (!s) return "";
  return s.replace(/\b(OD|ID|H|L|t)(\d)/g, "$1 $2").replace(/\bThd\b/, "thread")
    .replace(/ (?=(OD|ID|H|L|thread|Bore|Shaft|t) )/g, " · ").replace(/^(Bore|Shaft) (\S+) · /, "$1 $2 · ");
}
const dimsFrom = (s) => { const m = tidy(s).match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)/i); return m ? [num(m[1]), num(m[2]), num(m[3])] : null; };
function xrefs(cell, own) {
  const seen = new Set([own, ...own.split(/\s+/)].map(k => k.toUpperCase().replace(/[^A-Z0-9]/g, "")));
  const out = [];
  for (let x of String(cell || "").split(/[,;]/)) {
    x = tidy(x).replace(/^O-RING:/i, "");
    const k = x.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!x || !/\d/.test(x) || seen.has(k) || x.length > 40 || /[()]/.test(x) || /^[\d.]+\s*(mm|"|in)$/i.test(x)) continue;
    seen.add(k); out.push(x.replace(/,/g, " "));
  }
  return out;
}
const pick = (text, rules, fallback) => { for (const [re, v] of rules) if (re.test(text)) return v; return fallback; };

/* ---------- Category rules ----------
   type(r)  → facet group (Step 1 chip); title(r) → card heading;
   item(r)  → { oem, d, e, size, desc } overrides. Types list = chip order. */
const BEARING_TYPES = ["Deep groove ball", "Miniature & ceramic", "Angular contact ball", "Self-aligning ball", "Tapered roller",
  "Cylindrical roller", "Spherical roller", "Needle roller", "Thrust", "Insert & pillow block", "Wheel & hub", "Automotive & special", "Other bearings"];
const BEARING_ONE = { "Deep groove ball": "Deep groove ball bearing", "Miniature & ceramic": "Miniature ball bearing",
  "Angular contact ball": "Angular contact ball bearing", "Self-aligning ball": "Self-aligning ball bearing", "Tapered roller": "Tapered roller bearing",
  "Cylindrical roller": "Cylindrical roller bearing", "Spherical roller": "Spherical roller bearing", "Needle roller": "Needle roller bearing",
  Thrust: "Thrust bearing", "Insert & pillow block": "Insert bearing", "Wheel & hub": "Wheel bearing", "Automotive & special": "Bearing", "Other bearings": "Bearing" };
const BALL = new Set(["Deep groove ball", "Miniature & ceramic", "Angular contact ball", "Self-aligning ball"]);
/* A Type cell that names a bearing kind; "Bearing", blank or "Mechanical Seal" (a misfile) do not. */
const bearingInformative = (r) => /bearing|ball|roller|pulley|cage/i.test(r.type) && !/^(bearing|ball bearing|roller bearing)$/i.test(r.type);
function bearingType(r) {
  const t = bearingInformative(r) ? r.type : r.description;
  const byText = pick(t, [
    [/miniature|ceramic|fishing reel/i, "Miniature & ceramic"], [/angular contact/i, "Angular contact ball"],
    [/self-aligning ball/i, "Self-aligning ball"], [/thrust/i, "Thrust"], [/taper/i, "Tapered roller"],
    [/cylindrical/i, "Cylindrical roller"], [/spherical roller/i, "Spherical roller"], [/needle/i, "Needle roller"],
    [/insert|pillow|housed|tensioner/i, "Insert & pillow block"], [/wheel/i, "Wheel & hub"],
    [/alternator|compressor|clutch|water pump|forklift|cam follower|cam roller|track roller|auto bearing|linear motion/i, "Automotive & special"],
    [/deep groove|ball bearing|creep-free|double row ball|open ball/i, "Deep groove ball"],
  ], null);
  if (byText) return byText;
  const pn = r.part_number.toUpperCase().replace(/\s+/g, "");
  return pick(pn, [
    [/^(UC|UK|UCP|UCF|SB|HC|AS2|NA2)/, "Insert & pillow block"], [/^(16|6[0-3]|6[89])\d{2,3}|^6\d\d$/, "Deep groove ball"],
    [/^3[0-3]\d{3}/, "Tapered roller"], [/^N[UJFP]?\d/, "Cylindrical roller"], [/^5[1-3]\d{3}/, "Thrust"],
    [/^(HK|NK|RNA|NA|K\d)/, "Needle roller"], [/^2[1-3]\d{3}/, "Spherical roller"], [/^(DAC|\d+BWD|\d+BW|OE|W\d)/, "Wheel & hub"],
    [/^(\d+BD|\d+TNK|\d+TRK|SC0)/, "Automotive & special"], [/^R\d|^R-\d/, "Other bearings"],
  ], "Other bearings");
}
function bearingSeal(r, type, pn) {
  if (!BALL.has(type)) return "";
  const tail = (pn.match(/\d([A-Z][A-Z0-9]*)$/i) || [])[1] || "";
  const t = `${r.suffix} ${tail}`.toUpperCase();
  if (/2RS|RS1|RSH|RSR|RS\b|DDU|LLU|LLB|NSE|VV|DU\b|RZ|LU\b/.test(t)) return "Sealed (RS, DDU, LLU)";
  if (/ZZ|2Z|\bZ\b|ZR\b|Z$/.test(t)) return "Shielded (Z, ZZ)";
  return "Open";
}

const LUBE_TYPES = ["Engine oil", "Gear oil", "ATF & transmission", "Hydraulic oil", "Grease", "Anti-seize & assembly", "Brake fluid", "Coolant", "Other fluids"];
const lubeType = (r) => pick(`${r.part_number} ${r.description}`, [
  [/anti.?seize|assembly lube|brake parts lub|tune.?up/i, "Anti-seize & assembly"], [/grease|\bLG[A-Z]{2}\b|XHP/i, "Grease"],
  [/brake fluid|\bdot ?[34]\b/i, "Brake fluid"], [/coolant|kool/i, "Coolant"], [/hydraulic|\bHD68\b|AW.?68|hydro\b|ISO 15/i, "Hydraulic oil"],
  [/\bATF\b|\bdex\b|dex-|transmission (fluid|oil)/i, "ATF & transmission"], [/80W.?90|85W.?90|SAE.?90\b|gear|spirax/i, "Gear oil"],
  [/\d+W.?\d+|SAE.?\d+|motor oil|diesel oil|engine oil|\b4T\b|delvac|rimula|helix|milage|synpro/i, "Engine oil"],
], "Other fluids");

const SEAL_TYPES = ["Threadlockers", "Gasket makers & RTV", "Thread sealants", "Retaining compounds", "Epoxies & glue", "Repair kits & tape", "Hand cleaners & car care", "Other compounds"];
const sealType = (r) => pick(`${r.part_number} ${r.description}`, [
  [/hand clean|hand wash|fast orange|degreaser|rust treatment/i, "Hand cleaners & car care"],
  [/threadlocker|thread locker(?! in one)/i, "Threadlockers"], [/retaining compound|bearing mount|sleeve retainer|fit adhesive/i, "Retaining compounds"],
  [/thread sealant|pipe thread|seal & lock|thread compound|hydraulic sealant/i, "Thread sealants"],
  [/epoxy|super glue|glue|cold weld|steel weld|plastic steel/i, "Epoxies & glue"], [/repair kit|tape|wrapit/i, "Repair kits & tape"],
  [/gasket|rtv|silicone|flange sealant|sealer|form-a-gasket/i, "Gasket makers & RTV"],
], "Other compounds");

const FILTER_TYPES = ["Oil", "Fuel", "Air", "Hydraulic", "Fuel/water separators", "Transmission", "Coolant / water", "Cabin air", "Housings", "Other filters"];
const FILTER_ONE = { Oil: "Oil filter", Fuel: "Fuel filter", Air: "Air filter", Hydraulic: "Hydraulic filter", "Fuel/water separators": "Fuel/water separator",
  Transmission: "Transmission filter", "Coolant / water": "Coolant filter", "Cabin air": "Cabin air filter", Housings: "Filter housing", "Other filters": "Filter" };
/* Filters whose own row says nothing about the type (checked by number). */
const FILTER_SET = { FIL2111: "Fuel/water separators", FIL2115: "Oil", FIL2116: "Oil", FIL2117: "Fuel", FIL2093: "Fuel" };
function filterType(r) {
  if (FILTER_SET[r.sku]) return FILTER_SET[r.sku];
  const t = `${r.type} ${r.description}`;
  const byText = pick(t, [
    [/separator/i, "Fuel/water separators"], [/cabin/i, "Cabin air"], [/housing/i, "Housings"], [/transmission/i, "Transmission"],
    [/coolant|water filter/i, "Coolant / water"], [/hydraulic/i, "Hydraulic"], [/fuel|diesel/i, "Fuel"], [/oil/i, "Oil"], [/air/i, "Air"],
  ], null);
  if (byText) return byText;
  const pn = r.part_number.replace(/^LP\s+/i, "").toUpperCase();
  return pick(pn, [[/^WF/, "Coolant / water"], [/^(H-|HF|HC-|SFH)/, "Hydraulic"], [/^(F-|FF|FS|SFF)/, "Fuel"], [/^(O-|LF|C-\d|SFO)/, "Oil"], [/^(A-|AF|AH|SFA|AC-)/, "Air"]], "Other filters");
}

const MECH_TYPES = ["Single-face ring seals", "Double seals", "Rubber bellows seals", "Conical spring seals", "Cooling pump seals", "Other mechanical seals"];
function mechType(r) {
  const byText = pick(r.type, [[/cooling pump/i, "Cooling pump seals"], [/duo-face|double/i, "Double seals"], [/conical spring/i, "Conical spring seals"],
    [/bellows/i, "Rubber bellows seals"], [/ring seal|single-face/i, "Single-face ring seals"]], null);
  if (byText) return byText;
  const pn = r.part_number.toUpperCase();
  if (/bearing/i.test(r.type) && /^208-/.test(r.description)) return "Double seals";
  return pick(`${pn} ${r.description}`, [[/TYPE 21/i, "Rubber bellows seals"], [/^F[A-Z]*-/, "Cooling pump seals"], [/^560D|^20[28][- ]/, "Double seals"], [/^BIA/, "Single-face ring seals"]], "Other mechanical seals");
}
/* Glory prints inch shafts as 11/2" (1 1/2"); its mm column is wrong for some, so the shaft comes from the printed size. */
function inchShaft(pn) {
  const m = tidy(pn).match(/^(?:(\d) )?(\d+)(?:\/(\d+))?"/);
  if (!m) return null;
  let whole = m[1] ? +m[1] : 0, n = +m[2], d = m[3] ? +m[3] : 1;
  if (!m[1] && m[3] && n > d && String(n).length === 2) { whole = +String(n)[0]; n = +String(n)[1]; }
  else if (!m[3]) { whole = n; n = 0; }
  const inch = whole + (d ? n / d : 0);
  const label = `${whole ? whole : ""}${whole && n ? " " : ""}${n ? `${n}/${d}` : ""}"`;
  return { inch, mm: Math.round(inch * 25.4 * 1000) / 1000, label };
}

const CATEGORIES = [
  {
    file: "bearings", id: "bearings", name: "Bearings", unit: "bearing", types: BEARING_TYPES,
    dims: ["Bore", "OD", "Width"], facets: [["b", "Brand"], ["e", "Seal / shield"], ["d1", "Bore mm"], ["d2", "OD mm"], ["d3", "Width mm"]],
    type: bearingType,
    item(r, type) {
      const d = r.id_mm ? [num(r.id_mm), num(r.od_mm), num(r.width_mm)] : (dimsFrom(r.description) || dimsFrom(r.part_number) || [0, 0, 0]);
      const kind = bearingInformative(r) ? r.type : "";
      const own = /ceramic balls/i.test(`${kind} ${r.description}`) ? "Hybrid ceramic ball bearing"
        : kind ? sentence(kind.replace(/\s*\([^)]*\)\s*$/, "")).replace(/ (jp|fr)$/, "") : BEARING_ONE[type];
      /* "684zz (Ceramic Balls, Steel Rings) JP" → "684ZZ" */
      const pn = stripBrand(r.part_number.replace(/\s*\(Ceramic Balls, Steel Rings\)/i, "").replace(/\s+JP$/, ""), brandName(r.brand), ["NSK", "NTN", "SKF", "KOYO"])
        .replace(/^(\d+)zz$/, "$1ZZ");
      return { oem: tidy(pn + (r.suffix ? " " + r.suffix : "")), d, e: bearingSeal(r, type, pn), title: own };
    },
  },
  {
    file: "oil-seals", id: "oil_seals", name: "Oil seals", unit: "seal", types: ["TC double lip", "PU hydraulic (UN)", "Other oil seals"],
    dims: ["ID", "OD", "Height"], facets: [["b", "Brand"], ["d1", "ID mm"], ["d2", "OD mm"], ["d3", "Height mm"]],
    type: (r) => /PU-?UN/i.test(`${r.type} ${r.part_number}`) ? "PU hydraulic (UN)" : /\bTC/i.test(`${r.type} ${r.description} ${r.part_number}`) ? "TC double lip" : "Other oil seals",
    item(r, type) {
      const d = r.id_mm ? [num(r.id_mm), num(r.od_mm), num(r.width_mm)] : (dimsFrom(r.part_number) || [0, 0, 0]);
      return { oem: stripBrand(r.part_number, brandName(r.brand), ["NQK"]), d,
        title: type === "PU hydraulic (UN)" ? "PU hydraulic seal, UN profile" : type === "TC double lip" ? "Oil seal TC, NBR" : "Oil seal" };
    },
  },
  {
    file: "o-rings", id: "o_rings", name: "O-rings & X-rings", unit: "ring", types: ["Metric", "BS", "AS568", "JIS P", "JIS G", "JIS S / V", "X-rings", "Other sizes"],
    dims: ["ID", "OD", "CS"], facets: [["e", "Material"], ["d3", "CS mm"], ["d1", "ID mm"]], sizeStyle: "oring",
    type(r) {
      const t = r.type, pn = r.part_number.toUpperCase();
      if (/x-ring/i.test(t)) return "X-rings";
      if (/^(Metric|BS|AS568|JIS P|JIS G)$/.test(t)) return t;
      if (/^JIS [SV]$/.test(t)) return "JIS S / V";
      return pick(pn, [[/^AS-?\d/, "AS568"], [/^BS-?\d/, "BS"], [/^P\d/, "JIS P"], [/^G\d/, "JIS G"], [/^[SV]\d/, "JIS S / V"], [/^\d+(\.\d+)?X\d/, "Metric"]],
        /\bCM\b/.test(r.description) ? "Metric" : "Other sizes");
    },
    item(r, type) {
      const mat = /FKM|viton/i.test(`${r.type} ${r.part_number} ${r.description}`) ? "FKM (Viton)" : "NBR";
      const d = r.id_mm ? [num(r.id_mm), num(r.od_mm), num(r.width_mm)] : (dimsFrom(r.description) || [0, 0, 0]);
      return { oem: stripBrand(r.part_number, brandName(r.brand), ["NQK"]), d, e: mat,
        title: `${type === "X-rings" ? "X-ring" : "O-ring"} ${mat === "NBR" ? "NBR" : "FKM"}` };
    },
  },
  {
    file: "filters", id: "filters", name: "Filters", unit: "filter", types: FILTER_TYPES,
    dims: [], facets: [["b", "Brand"]], type: filterType,
    item(r, type) {
      const paren = (r.description.match(/\(([^()]*\d[^()]*)\)\s*$/) || [])[1] || "";
      return { oem: stripBrand(r.part_number.replace(/^LP\s+/i, ""), brandName(r.brand)), size: sizeText(r.size || paren), title: FILTER_ONE[type] };
    },
  },
  {
    file: "mechanical-seals", id: "mech_seals", name: "Mechanical seals", unit: "seal", types: MECH_TYPES,
    dims: ["Shaft"], facets: [["b", "Brand"], ["d1", "Shaft mm"]], type: mechType,
    item(r) {
      const inch = inchShaft(r.part_number);
      const t = `${r.size} ${r.description}`;
      const shaft = inch ? inch.mm : num(r.id_mm) || num((t.match(/D1 (\d+(?:\.\d+)?)/) || [])[1]) ||
        num((t.match(/\((\d+(?:\.\d+)?) ?mm\)/i) || [])[1]) || num((r.size.match(/^(\d+(?:\.\d+)?) ?mm$/) || [])[1]) ||
        num((r.part_number.match(/-(\d+(?:\.\d+)?)[A-Z]*\b/) || [])[1]) || num((r.description.match(/\((\d+(?:\.\d+)?) x /) || [])[1]);
      const mat = (r.description.match(/Mechanical Seal, ([^()]+?)\s*(\(|$)/i) || [])[1] ||
        ((r.description.match(/CAR\/CER\/NBR/) || [])[0] ? "Carbon, Ceramic, NBR" : "") ||
        ((r.description.match(/\(([A-Za-z ,]*(Graphite|Ceramic)[A-Za-z ,]*)\)/) || [])[1] || "");
      /* MHS044 / MHS045 were filed as bearings: the number is in the description (208-35, 208-40). */
      const filedAsBearing = /bearing/i.test(r.type);
      const oem = inch ? inch.label : filedAsBearing ? (r.description.match(/^(\d{3}-\d+)/) || [r.part_number])[0]
        : stripBrand(r.part_number, brandName(r.brand), ["Luxmif", "Glory"]);
      const size = inch ? `Shaft ${inch.label} (${inch.mm} mm)` : /D1/.test(r.size) ? r.size : shaft ? `Shaft ${shaft} mm` : "";
      return { oem, d: [shaft, 0, 0], size, desc: mat ? `Faces and elastomer: ${mat.replace(/\s*,\s*/g, ", ")}` : "",
        title: filedAsBearing ? "Duo-face (double) ring seal (LX 208)" : /^(|mechanical seal)$/i.test(r.type) ? "Mechanical seal" : r.type };
    },
  },
  {
    file: "lubricants", id: "lubricants", noAlts: true, name: "Lubricants & greases", unit: "product", types: LUBE_TYPES,
    dims: [], facets: [["b", "Brand"]], type: lubeType,
    item(r, type) {
      const brand = brandName(r.brand);
      const pack = r.size && !/x/.test(r.size) ? r.size : (() => { const m = r.part_number.match(/(\d+(?:\.\d+)?)\s*(ltrs?|lt|l|kgs?|g|ml)\b/i);
        return m ? `${m[1]} ${/^l/i.test(m[2]) ? "L" : /^kg/i.test(m[2]) ? "kg" : m[2].toLowerCase()}` : ""; })();
      let title = stripBrand(r.description.replace(/,?\s*Model Number:.*$/i, "").replace(/\s*\([^)]*\)\s*$/, "").replace(/Greasse/g, "Grease"), brand, ["SHELL", "BRITON", "Arzol", "Permatex"]);
      if (title.length < 4) title = type;
      title = title.replace(/^Coolants$/, "Coolant");
      if (type === "Grease" && !/grease/i.test(title)) title = "Grease, " + title.charAt(0).toLowerCase() + title.slice(1);
      return { oem: stripBrand(r.part_number, brand, ["BRITON", "ARZOL", "MOBIL", "Permatex", "Winkel", "Shell"]).replace(/^BRITON:/i, "").replace(/\s+-\s+/g, " ").replace(/\s+-$/, ""),
        size: pack, title: title.charAt(0).toUpperCase() + title.slice(1) };
    },
  },
  {
    file: "retaining-rings", id: "retaining_rings", name: "Retaining rings", unit: "ring", types: ["Internal (bore)", "External (shaft)"],
    dims: ["Nominal"], facets: [["d1", "Bore / shaft mm"]],
    type: (r) => /internal/i.test(r.description) ? "Internal (bore)" : "External (shaft)",
    item(r, type) {
      return { oem: r.part_number, d: [num((r.size.match(/(?:Bore|Shaft) (\d+(?:\.\d+)?)/) || [])[1]), 0, 0], size: sizeText(r.size),
        title: type === "Internal (bore)" ? "Internal retaining ring" : "External retaining ring", desc: "Spring steel, black" };
    },
  },
  {
    file: "sealants", id: "sealants", noAlts: true, name: "Sealants & adhesives", unit: "product", types: SEAL_TYPES,
    dims: [], facets: [["b", "Brand"]], type: sealType,
    item(r) {
      const brand = brandName(r.brand);
      const title = r.description.replace(/\s*\([^)]*\)\s*$/, "").replace(/^Permatex\s+/, "");
      return { oem: stripBrand(r.part_number, brand, ["Devcon Home", "Spray Nine", "Winkel", "Devcon"]), title: title.charAt(0).toUpperCase() + title.slice(1) };
    },
  },
  {
    file: "tools", id: "tools", noAlts: true, name: "Tools", unit: "tool", types: ["Digital calipers", "Filter wrenches"],
    dims: [], facets: [], type: (r) => /caliper/i.test(r.part_number) ? "Digital calipers" : "Filter wrenches",
    item(r, type) {
      if (type === "Digital calipers") {
        const model = (r.part_number.match(/\d{3}-\d{3}-\d{2}/) || [r.part_number])[0];
        return { oem: model, title: "Digital caliper", desc: r.description };
      }
      return { oem: r.part_number.replace(/"/g, "").replace(/\bFilter Wrenches\b/, "Filter wrench"), title: "Filter wrench", desc: r.description.replace(/"/g, "") };
    },
  },
  {
    file: "other", id: "other", noAlts: true, name: "Other & accessories", unit: "item", types: ["Lock nuts", "Pumps", "Starter motors", "Workshop gloves"],
    dims: [], facets: [],
    type: (r) => pick(`${r.part_number} ${r.description}`, [[/lock nut/i, "Lock nuts"], [/pump/i, "Pumps"], [/starter|starting motor/i, "Starter motors"], [/glove/i, "Workshop gloves"]], "Lock nuts"),
    item(r, type) {
      const oem = { "Lock nuts": r.part_number, Pumps: r.part_number.replace(/\s+Rubber Impeller Pump$/i, ""), "Starter motors": r.part_number.replace(/^Starting Motor\s+/i, ""),
        "Workshop gloves": (r.part_number.match(/\d{5}/) || [r.part_number])[0] }[type];
      const size = type === "Lock nuts" ? (r.size || "").replace(/ x /g, " × ") + " mm" : "";
      const title = { "Lock nuts": "Lock nut", Pumps: "Rubber impeller pump (complete pump)", "Starter motors": "Starter motor for diesel engine", "Workshop gloves": r.description.replace(/,\s*1 Pair$/, "") }[type];
      return { oem, title, size, desc: type === "Workshop gloves" ? "1 pair" : "" };
    },
  },
];

/* ---------- Build ---------- */
function buildCatalogue(srcDir) {
  const report = [];
  const blocks = CATEGORIES.map(c => {
    const rows = parseCSV(fs.readFileSync(path.join(srcDir, c.file + ".csv"), "utf8"));
    const items = rows.map(r => {
      if (r.availability !== "stock" && r.availability !== "indent") throw new Error(`${c.file}: ${r.sku} has availability ${r.availability}`);
      const type = c.type(r);
      if (!c.types.includes(type)) throw new Error(`${c.file}: ${r.sku} got unknown type ${type}`);
      const x = c.item(r, type);
      const oem = tidy(x.oem) || r.sku;
      return { sku: r.sku, oem, brand: brandName(r.brand), type, title: tidy(x.title), stock: r.availability === "stock" ? 1 : 0,
        d: x.d || [0, 0, 0], e: x.e || "", size: tidy(x.size || ""), alts: c.noAlts ? [] : xrefs(r.xref, oem), desc: tidy(x.desc || "") };
    });
    /* Order: type, then size (d1, d2, d3; unsized last), then number, brand, SKU. Similar rows sit together, which also gzips well. */
    const T = Object.fromEntries(c.types.map((t, i) => [t, i]));
    const dz = (x) => x || Infinity;   // rows without a size go to the end of their type
    items.sort((a, b) => T[a.type] - T[b.type] || dz(a.d[0]) - dz(b.d[0]) || dz(a.d[1]) - dz(b.d[1]) || dz(a.d[2]) - dz(b.d[2]) ||
      a.oem.localeCompare(b.oem, "en", { numeric: true }) || a.brand.localeCompare(b.brand) || a.sku.localeCompare(b.sku, "en", { numeric: true }));
    const intern = (vals) => ["", ...[...new Set(vals.filter(Boolean))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }))];
    const types = c.types.filter(t => items.some(i => i.type === t));
    const brands = intern(items.map(i => i.brand)), names = intern(items.map(i => i.title)), ev = intern(items.map(i => i.e));
    const rowsOut = items.map(i => {
      const row = [i.sku, i.oem, brands.indexOf(i.brand), types.indexOf(i.type), names.indexOf(i.title), i.stock,
        i.d[0], i.d[1], i.d[2], ev.indexOf(i.e), i.size, i.alts.join(","), i.desc];
      while (row.length > 6 && (row[row.length - 1] === "" || row[row.length - 1] === 0)) row.pop();
      return row;
    });
    report.push({ id: c.id, file: c.file, n: items.length, stock: items.filter(i => i.stock).length,
      types: types.map(t => `${t} ${items.filter(i => i.type === t).length}`) });
    return {
      id: c.id, name: c.name, unit: c.unit, cat: "bnf_" + c.id, dims: c.dims, facets: c.facets.filter(([k]) => (k !== "e" || ev.length > 2) && (k !== "b" || brands.length > 2)),
      ...(c.sizeStyle ? { sizeStyle: c.sizeStyle } : {}), types, names, brands, ev, rows: rowsOut,
    };
  });
  return { blocks, report };
}

module.exports = { buildCatalogue, CATEGORIES, inchShaft, sizeText, brandName, parseCSV };
