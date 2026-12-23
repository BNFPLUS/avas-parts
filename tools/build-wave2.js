/* Builds data-wave2.js (RTI 12438 Wave 2: Cars & vans, Pick-ups, trucks &
   buses, Electric bikes & three-wheelers). Reproducible: same input, same output.

     node tools/build-wave2.js                      build data-wave2.js
     node tools/build-wave2.js --import <file.json> refresh the source from the
                                                    research package, then build

   Input (price-free, never edited by hand): src-data/wave2/catalogue.json.
   --import writes it from the research package (wave2-catalogue.json) and drops
   everything the site must not carry: evidence labels, the BNF stock-file name,
   BNF category/type, "Ask for price" strings and the bnf_review matches.

   Output: data-wave2.js — `var WAVE2 = {verticals, cats, models, parts}`. The site
   loads it lazily, like data-equip.js; build.js inlines it into dist.

   Rules:
   - One part per research part line (206): its own generation, fits text and
     verify flag. No merging, so a number confirmed on one chassis and "verify"
     on another keeps both states.
   - verify:true ships as tier "genuine-unverified" (the site's verify mark).
   - Every part is price:null, askPrice:true; no photo, no link, no source.
   - BNF PLUS tags carry SKU, brand, their number and In stock / Order in only.
     The type-mismatch matches (REVIEW_ONLY) are never tagged.
   - Ask-for-price models (no generations) ship with the consumables to quote
     and what to send. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.join(__dirname, "..");
const SRC = path.join(root, "src-data/wave2/catalogue.json");
const OUT = path.join(root, "data-wave2.js");

/* BNF matches whose BNF type disagrees with the part type: listed for a person
   to check, never shown as a stock tag. */
const REVIEW_ONLY = ["FIL2078", "FIL1757", "FIL1758"];
/* The research package gives the Titan no consumables list (it has no parts
   page at all); these are the truck service parts we quote on request. */
const TITAN_ASK = {
  consumables: ["Oil, fuel and air filters", "Brake shoes or pads", "Fan and drive belts"],
  ask: "Send the make, model and chassis number (for example LHR85A), or a photo of the old part.",
};

/* Model notes in customer wording. The research package words some notes as
   research notes; --import uses these instead. */
const CUSTOMER_NOTES = {
  "nissan-note-e13": "The E13 Note is sold in the Maldives mostly as the e-POWER hybrid. Only the cabin filter is confirmed for the E13; oil and air filters for the E13 are ask for price, so confirm by chassis number.",
  "toyota-premio": "Older Carina / Corona (AT170, AT192) parts are ask for price; send the chassis number.",
  "toyota-dyna": "The Hino Dutro shares its platform with the Dyna, but confirm Dutro parts by chassis number before ordering.",
  "isuzu-elf": "Confirm the part by chassis number.",
  "mazda-titan": "Later Titan trucks are based on the Isuzu Elf. Ask for price with the chassis number.",
};
/* Research-note wording that must never reach a customer. */
const RESEARCH_NOTE = /fiche|parts page|page applies|no public|until the|was found|ask-for-price/i;

/* ---------- --import: research package -> compact price-free source ---------- */
function importPackage(file) {
  const R = JSON.parse(fs.readFileSync(file, "utf8"));
  const cleanCode = (s) => s.replace(/[.*]+$/, "").trim();
  const model = (m) => {
    const out = {
      id: m.id, make: m.make, name: m.name, group: m.group, status: m.status,
      registrations: m.registrations, rti: m.registrations_by_rti_category,
    };
    if (m.chassis_codes) out.chassis = m.chassis_codes;
    if (m.top_registered_model_strings) out.model_codes = [...new Set(m.top_registered_model_strings.map(x => cleanCode(x.model)).filter(Boolean))];
    if (CUSTOMER_NOTES[m.id] || m.note) out.note = CUSTOMER_NOTES[m.id] || m.note;
    if (m.common_consumables_ask) { out.consumables = m.common_consumables_ask; out.ask = m.order_hint; }
    if (m.id === "mazda-titan") Object.assign(out, TITAN_ASK);
    out.generations = (m.generations || []).map(g => ({
      name: g.generation, chassis: g.chassis,
      parts: g.parts.map(p => ({
        type: p.type, name: p.name, oem: p.oem, fits: p.fits, verify: p.verify,
        bnf: p.bnf.map(b => ({ sku: b.sku, brand: b.brand, pn: b.bnf_part_number, stock: b.stock })),
      })),
    }));
    return out;
  };
  const S = {
    note: "RTI 12438 Wave 2 vehicle catalogues. Written by node tools/build-wave2.js --import from the research package. " +
      "Price-free: no BNF PLUS prices, costs or quantities, no evidence or source fields.",
    models: [...R.models, ...R.ask_for_price_models].map(model),
  };
  fs.mkdirSync(path.dirname(SRC), { recursive: true });
  fs.writeFileSync(SRC, JSON.stringify(S, null, 1) + "\n");
  console.log(`src-data/wave2/catalogue.json written from ${path.basename(file)} (${S.models.length} models)`);
}

const imp = process.argv.indexOf("--import");
if (imp > -1) importPackage(process.argv[imp + 1]);

/* ---------- Build ---------- */
const raw = fs.readFileSync(SRC, "utf8");
const forbidden = raw.match(/"[^"]*(price|cost|margin|qty|quantity|evidence|source|bnf_review|url)[^"]*":/gi);
if (forbidden) throw new Error("refusing to build: catalogue.json has forbidden keys " + [...new Set(forbidden)].join(", "));
if (/https?:|www\./i.test(raw)) throw new Error("refusing to build: catalogue.json carries a link");
for (const s of REVIEW_ONLY) if (raw.includes(s)) throw new Error(`refusing to build: review-only BNF match ${s} is in catalogue.json`);
const S = JSON.parse(raw);

const VERTICALS = [
  { id: "cars_vans", name: "Cars & vans", unit: "vehicle", units: "vehicles",
    types: ["Cars / jeeps", "Vans & ambulances"] },
  { id: "trucks", name: "Pick-ups, trucks & buses", unit: "vehicle", units: "vehicles",
    types: ["Pick-ups", "Trucks / lorries", "Buses / minibuses"] },
  { id: "electric", name: "Electric bikes & three-wheelers", unit: "vehicle", units: "vehicles",
    types: ["Electric two-wheelers", "Three-wheelers", "Buggies / golf carts"] },
];
const GROUP = {
  cars: ["cars_vans", "Cars / jeeps"], vans: ["cars_vans", "Vans & ambulances"],
  trucks: ["trucks", null], buses: ["trucks", "Buses / minibuses"],
  e2w: ["electric", "Electric two-wheelers"], "3w": ["electric", "Three-wheelers"], buggy: ["electric", "Buggies / golf carts"],
};
const CATS = [
  ["oil_filter", "w2_oil", "Oil filters"], ["air_filter", "w2_air", "Air filters"],
  ["cabin_filter", "w2_cabin", "Cabin filters"], ["fuel_filter", "w2_fuel", "Fuel filters"],
  ["spark_plug", "w2_plug", "Spark plugs"], ["drive_belt", "w2_belt", "Drive belts"],
  ["timing_belt", "w2_timing", "Timing belts"], ["brake_pads_front", "w2_pads_f", "Brake pads, front"],
  ["brake_pads_rear", "w2_pads_r", "Brake pads, rear"],
];
const CAT_OF = Object.fromEntries(CATS.map(([t, id]) => [t, id]));
/* "● common here": 500+ registrations in the family (RTI 12438). */
const COMMON_REG = 500;
/* Ambulance conversions on these vans take the van's parts; "ambulance" finds them. */
const AMBULANCE_REG = 10;
const AVAIL = { "In stock": "stock", "Order in": "indent" };
const squash = (s) => s.replace(/[^A-Z0-9]/gi, "").toUpperCase();

const problems = [];
const models = [], parts = [];
let n = 0;
for (const m of S.models) {
  const g = GROUP[m.group];
  if (!g) { problems.push(`${m.id}: unknown group ${m.group}`); continue; }
  const [vertical, fixedType] = g;
  /* Pick-up or truck: whichever RTI category most of the family is registered under. */
  const type = fixedType || ((m.rti["Pick-ups"] || 0) >= (m.rti["Trucks / lorries"] || 0) ? "Pick-ups" : "Trucks / lorries");
  const hasGens = m.generations.length > 0;
  if (hasGens !== m.status.startsWith("catalogue")) problems.push(`${m.id}: status ${m.status} but ${m.generations.length} generations`);
  if (!hasGens && !(m.consumables && m.consumables.length && m.ask)) problems.push(`${m.id}: ask-for-price model without consumables / what to send`);
  const gens = m.generations.map((gen, i) => ({ id: `${m.id}-g${i + 1}`, name: gen.name, chassis: gen.chassis }));
  const chassis = [...new Set([...(m.chassis || []), ...m.generations.flatMap(x => x.chassis)])];
  const aka = [...(m.model_codes || [])];
  if ((m.rti.Ambulances || 0) >= AMBULANCE_REG) aka.push("ambulance");
  /* machine_type: the Step 2 heading (same field Heavy machinery uses). kind is
     searched; it drops "& ambulances" so only the real ambulance bases match. */
  const out = { id: m.id, vertical, brand: m.make, name: m.name, kind: type.replace(" & ambulances", ""), machine_type: type, reg: m.registrations };
  if (m.registrations >= COMMON_REG) out.common = true;
  if (chassis.length) out.chassis = chassis;
  if (gens.length) out.gens = gens;
  if (aka.length) out.aka = aka;
  if (m.note && RESEARCH_NOTE.test(m.note)) problems.push(`${m.id}: note reads like a research note: ${m.note}`);
  if (m.note) out.note = m.note;
  if (!hasGens) out.ask = { items: m.consumables, hint: m.ask };
  models.push(out);

  m.generations.forEach((gen, gi) => {
    for (const p of gen.parts) {
      n++;
      const cat = CAT_OF[p.type];
      if (!cat) problems.push(`${m.id}: unknown part type ${p.type}`);
      if (!p.oem || p.oem !== p.oem.trim()) problems.push(`${m.id}: bad part number "${p.oem}"`);
      if (typeof p.verify !== "boolean") problems.push(`${m.id} ${p.oem}: verify flag missing`);
      const part = {
        id: "w2-" + String(n).padStart(4, "0"), vertical, cat, name: p.name, oem: p.oem,
        v: p.verify ? 0 : 1, alts: [], fits: [m.id], gen: gens[gi].id, fitText: p.fits,
        tier: p.verify ? "genuine-unverified" : "genuine", price: null, askPrice: true,
      };
      if (p.bnf.length) {
        const ms = p.bnf.map(b => {
          if (!AVAIL[b.stock]) problems.push(`${b.sku}: stock "${b.stock}" is not In stock / Order in`);
          return { sku: b.sku, brand: b.brand, pn: b.pn, avail: AVAIL[b.stock] };
        });
        /* their number equal to the OEM number: same number; otherwise a cross-reference */
        part.bnf = { kind: squash(ms[0].pn) === squash(p.oem) ? "filter_exact" : "filter_equiv", ...ms[0], matches: ms };
      }
      parts.push(part);
    }
  });
}

/* Step 2 order inside a type heading: most registered first. size is only a sort key. */
for (const v of VERTICALS) {
  models.filter(m => m.vertical === v.id).sort((a, b) => b.reg - a.reg || a.name.localeCompare(b.name))
    .forEach((m, i) => { m.size = i + 1; });
  for (const m of models.filter(m => m.vertical === v.id))
    if (!v.types.includes(m.machine_type)) problems.push(`${m.id}: type ${m.machine_type} not in ${v.id}`);
}
for (const m of models) delete m.reg;

/* ids must not clash with anything else on the site */
const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "data.js"), "utf8") + "\n;globalThis.__D = {MODELS, PARTS, CATS};", ctx);
for (const f of ["data-equip.js", "data-bnf.js", "data-dive.js"])
  vm.runInContext(fs.readFileSync(path.join(root, f), "utf8"), ctx);
vm.runInContext("globalThis.__O = {EQUIP, BNF, DIVE};", ctx);
const { EQUIP, BNF, DIVE } = ctx.__O;
const siteModelIds = new Set([...ctx.__D.MODELS, ...EQUIP.models, ...BNF.groups, ...Object.values(BNF.models), ...DIVE.groups].map(m => m.id));
const sitePartIds = new Set([...ctx.__D.PARTS, ...EQUIP.parts, ...BNF.parts, ...DIVE.parts].map(p => p.id));
const siteCatIds = new Set([...ctx.__D.CATS, ...EQUIP.cats, ...BNF.cats, ...DIVE.cats].map(c => c.id));
const siteVerts = new Set([...EQUIP.verticals, ...BNF.verticals, ...DIVE.verticals].map(v => v.id));
const ids = [...models.map(m => m.id), ...models.flatMap(m => (m.gens || []).map(g => g.id))];
for (const id of ids) if (siteModelIds.has(id)) problems.push(`model id ${id} clashes with a site model`);
if (new Set(ids).size !== ids.length) problems.push("duplicate Wave 2 model / generation ids");
for (const p of parts) if (sitePartIds.has(p.id)) problems.push(`part id ${p.id} clashes with a site part`);
for (const [, id] of CATS) if (siteCatIds.has(id)) problems.push(`category id ${id} clashes with a site category`);
for (const v of VERTICALS) if (siteVerts.has(v.id)) problems.push(`vertical ${v.id} clashes`);

/* The research package's totals (WAVE2-REPORT.md) */
const tagged = parts.filter(p => p.bnf);
const skus = new Set(tagged.flatMap(p => p.bnf.matches.map(x => x.sku)));
const expect = [
  ["models / families", models.length, 52], ["catalogue models", models.filter(m => m.gens).length, 32],
  ["ask-for-price models", models.filter(m => m.ask).length, 20], ["generations", models.reduce((a, m) => a + (m.gens || []).length, 0), 62],
  ["part lines", parts.length, 206], ["confirmed", parts.filter(p => p.v).length, 178], ["verify", parts.filter(p => !p.v).length, 28],
  ["BNF-tagged lines", tagged.length, 54], ["BNF SKUs", skus.size, 30],
];
for (const [what, got, want] of expect) if (got !== want) problems.push(`${what}: ${got}, expected ${want}`);
const leak = parts.filter(p => Object.keys(p).some(k => /price_|cost|bin|rop|img|source|url|evidence/i.test(k)));
if (leak.length) problems.push("parts carry a forbidden field: " + leak.map(p => p.id).join(", "));
if (problems.length) throw new Error("stopping — Wave 2 build needs a person to look:\n  " + problems.join("\n  "));

const WAVE2 = { verticals: VERTICALS, cats: CATS.map(([, id, name]) => ({ id, name })), models, parts };
const banner = "/* avas.parts RTI 12438 Wave 2: cars, vans, pick-ups, trucks, buses, electric two- and three-wheelers.\n" +
  "   GENERATED by tools/build-wave2.js from src-data/wave2/ — do not edit. Every part is ask-for-price\n" +
  "   (price:null, askPrice:true). No prices, no photos, no links. */\n";
fs.writeFileSync(OUT, banner + "var WAVE2=" + JSON.stringify(WAVE2) + ";\n");

console.log(`data-wave2.js written (${fs.statSync(OUT).size} bytes)`);
for (const [what, got] of expect) console.log(`  ${what.padEnd(22)} ${got}`);
for (const v of VERTICALS) {
  const ms = models.filter(m => m.vertical === v.id);
  console.log(`  ${v.name.padEnd(32)} ${String(ms.length).padStart(2)} models (${ms.filter(m => m.ask).length} ask for price)  ${String(parts.filter(p => p.vertical === v.id).length).padStart(3)} parts`);
}
