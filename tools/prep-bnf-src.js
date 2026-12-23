/* Prepares the price-free BNF PLUS source files in src-data/bnf/ from the two
   stock extracts. Run it again whenever a fresh extract arrives; the output is
   sorted and deterministic, so an unchanged extract gives byte-identical files.

     node tools/prep-bnf-src.js [inputs-dir]     (default ~/Claude/avas-bnf-products-inputs)
     node tools/build-bnf.js                     (then: data-bnf.js from src-data/bnf/)

   Inputs (never in the repo; price columns were already dropped upstream):
     office-stock-noprice.json   the live Office stock list (QuickBooks qty hourly)
     master-noprice.json         the frozen 2026 master; only its PO 26-03 rows
                                 that are missing from Office are used

   Outputs (publishable fields only):
     src-data/bnf/<category>.csv one file per catalogue category (bearings.csv …)
     src-data/bnf/belts.csv      availability refreshed from Office; BLT505 added
     src-data/bnf/impellers.csv  availability refreshed from Office
     src-data/bnf/cleanup.json   what was excluded, re-filed and merged, with counts

   Rules:
   - Never written: price, cost, margin, purchase price, quantities, Location,
     Site, Source, Last Edited, Edited By. The script refuses any input row that
     still has a price-like column.
   - availability: "stock" when QuickBooks qty on hand > 0, else "indent" (Order in).
     PO 26-03 rows are all "indent".
   - Office and PO 26-03 are merged by QB SKU; on overlap the Office row wins.
   - Possible duplicate product names are NOT merged (review only). */
const fs = require("fs");
const os = require("os");
const path = require("path");

const root = path.join(__dirname, "..");
const IN = process.argv[2] || path.join(os.homedir(), "Claude/avas-bnf-products-inputs");
const OUT = path.join(root, "src-data/bnf");

const office = JSON.parse(fs.readFileSync(path.join(IN, "office-stock-noprice.json"), "utf8"));
const master = JSON.parse(fs.readFileSync(path.join(IN, "master-noprice.json"), "utf8"))["All Products"];
for (const [name, h] of [["office", office.headers], ["master", master.headers]]) {
  const bad = h.filter(k => /price|cost|margin|purchase/i.test(k));
  if (bad.length) throw new Error(`refusing: ${name} extract still has price-like columns ${bad.join(", ")}`);
}

const num = (v) => v == null || v === "" ? null : (isFinite(+v) ? +v : null);
const str = (v) => v == null ? "" : String(v).replace(/[‐-―]/g, "-").replace(/\s+/g, " ").trim();
const avail = (q) => (typeof q === "number" && q > 0) ? "stock" : "indent";

/* One shape for both extracts. Internal columns are dropped right here. */
function fromOffice(r) {
  return {
    sku: str(r["QB SKU"]), pn: str(r["Part Number"]), suffix: str(r["Suffix"]), name: str(r["Product Name"]),
    brand: str(r["Brand"]), category: str(r["Category"]), type: str(r["Type"]),
    desc: str(r["Description (QuickBooks)"]) || str(r["Description (catalogue)"]) || str(r["ERP Description"]),
    size: str(r["Size"]), id: num(r["ID (mm)"]), od: num(r["OD (mm)"]), w: num(r["Width (mm)"]),
    thread: str(r["Thread"]), xref: str(r["Cross Ref"]), origin: str(r["Origin"]), uom: str(r["Unit"]).toLowerCase(),
    availability: avail(r["Qty On Hand (QuickBooks)"]), list: "office",
  };
}
function fromMaster(r) {
  return {
    sku: str(r["QB SKU"]), pn: str(r["Part Number"]), suffix: str(r["Suffix"]), name: str(r["Product Name"]),
    brand: str(r["Brand"]), category: str(r["Category"]), type: str(r["Type"]),
    desc: str(r["Description"]) || str(r["ERP Description"]),
    size: str(r["Size"]), id: num(r["ID"]), od: num(r["OD"]), w: num(r["Width"]),
    thread: str(r["Thread"]), xref: str(r["Cross Ref"]), origin: str(r["Origin"]), uom: str(r["Unit of Measure"]).toLowerCase(),
    availability: "indent", list: "po26-03",   // PO 26-03 order-in items: never in stock on the site
  };
}

/* ---------- Merge by QB SKU: Office wins ---------- */
const officeRows = office.rows.map(fromOffice);
const officeSku = new Set(officeRows.map(r => r.sku));
if (officeSku.size !== officeRows.length) throw new Error("duplicate QB SKU in the Office extract");
const masterRows = master.rows.map(fromMaster);
const overlap = masterRows.filter(r => officeSku.has(r.sku));
const po = masterRows.filter(r => !officeSku.has(r.sku));
const all = [...officeRows, ...po];
if (new Set(all.map(r => r.sku)).size !== all.length) throw new Error("duplicate QB SKU after the merge");

/* ---------- Exclusions: not products a customer browses ---------- */
const EXCLUDE = {
  "0": "Plastic Bag (packaging, not a catalogue item)",
  OFFICE01: "Office Stationery (internal, not a catalogue item)",
};

/* ---------- Re-files (summary.md §5, plus the judgement calls noted) ---------- */
const MOVE = {};
const mv = (to, why, skus) => skus.forEach(s => { MOVE[s] = { to, why }; });
mv("Sealants & Adhesives", "Other → Sealants & Adhesives (epoxies, glue, repair kits, sealers, hand cleaners / car care)", [
  "PER09101", "PER14600", "PER16067", "PER25122", "PER25218", "PER25618", "PER25908", "PER25922",
  "PER80038", "PER80335", "PER82190", "PER82191", "PER84101", "PER84109", "PER95105", "PER20545", "PER52345"]);
mv("Lubricant", "Other → Lubricants (judgement: Permatex Ultra Slick is an engine assembly lube)", ["PER81950"]);
mv("Bearing", "Other → Bearings (NSK ceramic / hybrid miniature bearings)", [
  "BGC1520", "BGC1521", "BGC1522", "BGC1531", "BGC1532", "BGC1543", "BGC1545"]);
mv("Bearing", "Other → Bearings (bearing numbers filed under Other)", [
  "BCC1240", "BCC1753", "BCC1067", "BCC1241", "BCC1754", "BCC1755", "BCC1063"]);
mv("Belt", "Other → Belts", ["BLT505"]);
mv("Mechanical Seal", "Other → Mechanical seals", ["MHS021"]);
mv("Filter", "Other → Filters (Racor / Yamaha filter elements)", ["FIL2111", "FIL2115", "FIL2116", "FIL2117"]);
mv("Bearing", "Mechanical Seal → Bearings (NSK ceramic miniature bearings)", ["BGC1528", "BGC1533", "BGC1535", "BGC1536", "BGC1537"]);
mv("Tools", "Filter → Tools (filter wrenches)", ["AUT1007", "AUT1008", "AUT1009", "AUT1010", "AUT1011"]);
mv("Lubricant", "Filter → Lubricants (hydraulic oils)", ["AR0004", "BRIT013", "BRIT020", "BRIT029"]);
mv("Bearing", "Filter → Bearings (NSK HC211-32 is a bearing insert)", ["BCC1065"]);
mv("Tools", "Lubricant → Tools (Mitutoyo calipers)", ["AUT1014", "AUT1015"]);
mv("Sealants & Adhesives", "Lubricant → Sealants & Adhesives (Permatex gasket makers)", ["PER24105", "PER81182", "PER82180"]);
mv("Mechanical Seal", "Bearing → Mechanical seals (judgement: 208-35 / 208-40 graphite-ceramic with D1/D7/L seal dimensions are LX 208 seals, not bearings)", ["MHS044", "MHS045"]);
mv("Other", "Impeller → Other & accessories (judgement: IMP1080 Sherwood G1010 is a complete pump; still not listed among impellers)", ["IMP1080"]);
/* Stay where they are, under Other & accessories: BGC1751 KM17 lock nut,
   SAT5012 Yanmar starter motor, PER85310 / PER85315 mechanics' gloves.
   Correctly filed despite their SKU prefix: OSL4774, OSL4775, MHS044/045 (moved
   above, see note), FASB. */

const FILE = {
  "Bearing": "bearings", "Oil Seal": "oil-seals", "O-Ring": "o-rings", "Filter": "filters",
  "Mechanical Seal": "mechanical-seals", "Lubricant": "lubricants", "Retaining Ring": "retaining-rings",
  "Sealants & Adhesives": "sealants", "Tools": "tools", "Other": "other",
};

const excluded = [], moved = [];
const byCat = {};
for (const r of all) {
  if (EXCLUDE[r.sku]) { excluded.push({ sku: r.sku, name: r.name, from: r.category, why: EXCLUDE[r.sku] }); continue; }
  const m = MOVE[r.sku];
  if (m) {
    if (m.to === r.category) throw new Error(`${r.sku} is already in ${m.to}`);
    moved.push({ sku: r.sku, name: r.name, from: r.category, to: m.to, why: m.why });
    if (r.sku === "IMP1080") {      // stays in impellers.csv (skipped there by build-bnf.js); listed under Other
      (byCat.Other = byCat.Other || []).push({ ...r, category: "Other" });
      continue;
    }
    r.category = m.to;
  }
  (byCat[r.category] = byCat[r.category] || []).push(r);
}
const missingMoves = Object.keys(MOVE).filter(s => !all.some(r => r.sku === s));
if (missingMoves.length) throw new Error("re-file SKUs not found: " + missingMoves.join(", "));

/* ---------- CSV ---------- */
const cell = (v) => { v = v == null ? "" : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
const writeCSV = (file, head, rows, eol = "\n") => {
  const txt = [head.join(","), ...rows.map(r => head.map(h => cell(r[h])).join(","))].join(eol) + eol;
  fs.writeFileSync(path.join(OUT, file), txt);
};
function readCSV(file) {
  const text = fs.readFileSync(path.join(OUT, file), "utf8");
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
  return { head, rows: rows.filter(r => r.length > 1).map(r => Object.fromEntries(head.map((k, i) => [k, r[i] || ""]))) };
}

const HEAD = ["sku", "part_number", "suffix", "name", "brand", "category", "type", "description", "size",
  "id_mm", "od_mm", "width_mm", "thread", "xref", "origin", "uom", "availability", "list"];
const bySku = (a, b) => a.sku.localeCompare(b.sku, "en", { numeric: true });
const counts = {};
for (const [cat, file] of Object.entries(FILE)) {
  const rows = (byCat[cat] || []).slice().sort(bySku).map(r => ({
    sku: r.sku, part_number: r.pn, suffix: r.suffix, name: r.name, brand: r.brand, category: cat, type: r.type,
    description: r.desc, size: r.size, id_mm: r.id, od_mm: r.od, width_mm: r.w, thread: r.thread, xref: r.xref,
    origin: r.origin, uom: r.uom, availability: r.availability, list: r.list,
  }));
  writeCSV(file + ".csv", HEAD, rows);
  counts[file] = { total: rows.length, office: rows.filter(r => r.list === "office").length, po26: rows.filter(r => r.list !== "office").length,
    stock: rows.filter(r => r.availability === "stock").length, orderIn: rows.filter(r => r.availability !== "stock").length };
}

/* ---------- Belts and impellers: refresh availability from Office ---------- */
const OFF = Object.fromEntries(officeRows.map(r => [r.sku, r]));
const flips = [];
function refresh(file, cat, extra) {
  const { head, rows } = readCSV(file);
  const kept = rows.filter(r => !extra.some(e => e.sku === r.sku));
  for (const r of kept) {
    const o = OFF[r.sku];
    if (!o || (o.category !== cat && !MOVE[r.sku])) throw new Error(`${file}: ${r.sku} is not a ${cat} in Office`);
    const now = o.availability;
    const was = r.availability === "indent" ? "indent" : "stock";
    if (was !== now) flips.push({ sku: r.sku, file, was: r.availability, now });
    r.availability = now === was ? r.availability : now;   // keep "low" while still in stock
  }
  const out = [...kept, ...extra];
  const officeCat = officeRows.filter(r => (r.category === cat && !MOVE[r.sku]) || (MOVE[r.sku] && MOVE[r.sku].to === cat)).map(r => r.sku).sort();
  const listed = out.map(r => r.sku).sort();
  return { head, out, officeCat, listed };
}
const blt505 = OFF.BLT505;
const belts = refresh("belts.csv", "Belt", [{
  sku: "BLT505", alt_sku: "", part_number: "3M258 480mm", name: "MITSUSMI 3M258 480mm", brand: "MITSUSMI", category: "Belt",
  type: "V-Belt", description: "Belt 3M258", erp_description: "", size: "480 mm", id_mm: "", od_mm: "", width_mm: "",
  xref: "3M258", origin: "", uom: "pcs", availability: blt505.availability,
}]);
const imps = refresh("impellers.csv", "Impeller", []);
for (const [name, x, cat] of [["belts", belts, "Belt"], ["impellers", imps, "Impeller"]]) {
  const want = officeRows.filter(r => r.category === cat || (MOVE[r.sku] && MOVE[r.sku].to === cat)).map(r => r.sku).sort();
  if (want.join() !== x.listed.join()) throw new Error(`${name}.csv SKUs differ from Office ${cat}`);
}
/* The existing row order is kept, so the diff shows only what changed. */
writeCSV("belts.csv", belts.head, belts.out, "\r\n");
writeCSV("impellers.csv", imps.head, imps.out, "\r\n");

/* ---------- Possible duplicates: reported, never merged ---------- */
const listedRows = Object.values(byCat).flat();
const nameGroups = {};
for (const r of listedRows) (nameGroups[r.name.toUpperCase()] = nameGroups[r.name.toUpperCase()] || []).push(r.sku);
const dupNames = Object.entries(nameGroups).filter(([, s]) => s.length > 1).map(([n, s]) => ({ name: n, skus: s.sort() }))
  .sort((a, b) => a.name.localeCompare(b.name));

const cleanup = {
  note: "Generated by tools/prep-bnf-src.js. SKUs, names and categories only: no prices, quantities or internal fields.",
  inputs: { office: officeRows.length, master: masterRows.length, po2603: po.length, overlapBySku: overlap.length,
    po2603ByCategory: po.reduce((o, r) => (o[r.category] = (o[r.category] || 0) + 1, o), {}) },
  rule: "In stock when QuickBooks qty on hand > 0, otherwise Order in. PO 26-03 rows are all Order in. On a QB SKU overlap the Office row wins.",
  excluded, moved: moved.sort(bySku),
  movedSummary: moved.reduce((o, m) => { const k = `${m.from} → ${m.to}`; o[k] = (o[k] || 0) + 1; return o; }, {}),
  beltImpellerAvailabilityChanges: flips,
  listed: { total: listedRows.length, byFile: counts, belts: belts.out.length, impellersCsv: imps.out.length },
  possibleDuplicateNames: { groups: dupNames.length, extraRows: dupNames.reduce((a, d) => a + d.skus.length - 1, 0), list: dupNames },
};
fs.writeFileSync(path.join(OUT, "cleanup.json"), JSON.stringify(cleanup, null, 1) + "\n");

console.log(`Office ${officeRows.length} + PO 26-03 ${po.length} (master ${masterRows.length}; ${overlap.length} SKUs in both, Office used)`);
console.log(`excluded ${excluded.length}: ${excluded.map(e => e.sku).join(", ")}`);
console.log(`re-filed ${moved.length}:`); for (const [k, n] of Object.entries(cleanup.movedSummary)) console.log(`  ${k}: ${n}`);
for (const [f, c] of Object.entries(counts)) console.log(`  ${f.padEnd(18)} ${String(c.total).padStart(5)}  (office ${c.office}, PO 26-03 ${c.po26}; in stock ${c.stock}, order in ${c.orderIn})`);
console.log(`  belts.csv          ${belts.out.length}; impellers.csv ${imps.out.length}`);
console.log(`belt / impeller availability changes: ${flips.map(f => `${f.sku} ${f.was}→${f.now}`).join(", ") || "none"}`);
console.log(`possible duplicate names (not merged): ${dupNames.length} groups`);
