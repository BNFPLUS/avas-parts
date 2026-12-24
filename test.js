/* Dataset + finder integrity tests. Run: node test.js */
const fs = require("fs"), vm = require("vm");

const ctx = { console };
vm.createContext(ctx);
vm.runInContext(
  fs.readFileSync("data.js", "utf8") +
  "\n;globalThis.__X = {MODELS,PARTS,CATS,ZONES,FAMILY,GROUP,BRANDS,SHOP};",
  ctx
);
const { MODELS, PARTS, CATS, ZONES, FAMILY, GROUP, BRANDS, SHOP } = ctx.__X;

let fail = 0, pass = 0;
const ok  = (c, m) => { if (!c) { fail++; console.log("  FAIL " + m); } else pass++; };
const sec = (n) => console.log("\n" + n);

sec("Dataset shape");
console.log(`  models ${MODELS.length} · parts ${PARTS.length} · categories ${CATS.length} · zones ${ZONES.length}`);
ok(MODELS.length >= 25, "expected 25+ models");
ok(PARTS.length  >= 500, "expected 500+ parts");
const mdup = MODELS.map(m => m.id).filter((id, i, a) => a.indexOf(id) !== i);
ok(!mdup.length, "duplicate model ids: " + mdup.join(", "));
const badBrand = MODELS.filter(m => !BRANDS.includes(m.brand)).map(m => m.id);
ok(!badBrand.length, "models with unknown brand: " + badBrand.join(", "));
/* Model names are shown on the picker buttons: no source, dealer or catalogue notes in them. */
const leakyName = MODELS.filter(m => /auto ?care|catalog|asia-direct|dealer|source|numbers\)/i.test(m.name)).map(m => m.name);
ok(!leakyName.length, "model names with source/catalogue notes: " + leakyName.join(" | "));
/* "● common here" is pop 5 (app.js COMMON_POP), set from the Maldives registration counts. */
const common = (brand) => MODELS.filter(m => !m.vertical && m.brand === brand && m.pop >= 5).map(m => m.id);
ok(["honda-moove-autocare", "honda-wave100-autocare", "honda-wave110i-th-2021", "honda-wave-alpha110-2017-2022", "honda-scoopy110-th-2012-2016", "honda-pcx160-th-2024"]
   .every(id => common("Honda").includes(id)), "Honda big sellers (Moove, Wave 100, Wave 110i/Alpha, every Scoopy, PCX 160) are common here");
ok(["nmax155", "aerox155", "exciter150", "mio125", "lc135"].every(id => common("Yamaha").includes(id)), "Yamaha NMAX, Aerox, Exciter, Mio/Fino and LC135 are common here");
ok(!common("Honda").includes("honda-dream-autocare") && !common("Honda").includes("honda-click-autocare"), "low-volume Dream and Click are not common here");

sec("Referential integrity");
const mids = new Set(MODELS.map(m => m.id));
const cids = new Set(CATS.map(c => c.id));
const badFit = [];
PARTS.forEach(p => (p.fits || []).forEach(f => { if (!mids.has(f)) badFit.push(`${p.id}->${f}`); }));
ok(!badFit.length, "unknown model ids in fits: " + badFit.join(", "));
const badCat = PARTS.filter(p => !cids.has(p.cat)).map(p => p.id);
ok(!badCat.length, "unknown category: " + badCat.join(", "));
const seen = {}, dup = [];
PARTS.forEach(p => { if (seen[p.id]) dup.push(p.id); seen[p.id] = 1; });
ok(!dup.length, "duplicate part ids: " + dup.join(", "));
console.log(`  ${badFit.length + badCat.length + dup.length === 0 ? "all references resolve" : "problems found"}`);

sec("Required fields");
// Every part is either priced (numeric price > 0) or explicitly ask-for-price
// (price null + askPrice true). Priced parts carry the full staff fields in the
// internal sidecar src-data/bike-staff.json (never in the public data.js).
const isPriced = p => typeof p.price === "number" && p.price > 0 && !p.askPrice;
const isAsk    = p => p.price == null && p.askPrice === true;
const PRICED = PARTS.filter(isPriced), ASK = PARTS.filter(isAsk);
const badPrice = PARTS.filter(p => !isPriced(p) && !isAsk(p)).map(p => p.id);
ok(!badPrice.length, "neither priced nor askPrice: " + badPrice.join(", "));
const miss = PARTS.filter(p => !p.name || !p.oem || !p.cat).map(p => p.id);
ok(!miss.length, "missing name/oem/cat: " + miss.join(", "));
// The sidecar is private (gitignored): present on the shop machine, absent in CI
// or a fresh clone. Its checks run when it is there and are skipped otherwise.
const STAFF_PATH = "src-data/bike-staff.json";
const STAFF = fs.existsSync(STAFF_PATH) ? JSON.parse(fs.readFileSync(STAFF_PATH, "utf8")) : null;
if (!STAFF) console.log("  skipping staff/cost checks: " + STAFF_PATH + " not present");
let missStaff = [];
if (STAFF) {
  const staffOf = (p) => STAFF[p.id] || {};
  missStaff = PRICED.filter(p => { const s = staffOf(p);
    return typeof s.cost !== "number" || s.stock == null || s.rop == null || !s.bin; }).map(p => p.id);
  ok(!missStaff.length, "priced parts missing cost/stock/rop/bin: " + missStaff.join(", "));
}
console.log(`  ${PRICED.length} priced · ${ASK.length} ask-for-price · ${miss.length + missStaff.length + badPrice.length ? "problems found" : "every part complete"}`);

sec("Commercial sanity");
if (STAFF) {
  const staffOf = (p) => STAFF[p.id] || {};
  const badMargin = PRICED.filter(p => staffOf(p).cost >= p.price).map(p => p.id);
  ok(!badMargin.length, "cost >= price: " + badMargin.join(", "));
  const margins = PRICED.map(p => (p.price - staffOf(p).cost) / p.price);
  const avg = margins.reduce((a, b) => a + b, 0) / margins.length;
  console.log(`  average gross margin (priced parts) ${(avg * 100).toFixed(1)}%`);
  ok(avg > 0.3 && avg < 0.65, "average margin outside a plausible 30–65% band");
} else console.log("  skipping staff/cost checks: " + STAFF_PATH + " not present");

sec("No staff data in the public data.js");
const staffKeys = PARTS.filter(p => ["cost", "bin", "rop"].some(k => k in p)).map(p => p.id);
ok(!staffKeys.length, "data.js parts ship cost / bin / rop: " + staffKeys.slice(0, 20).join(", "));
const qtyParts = PARTS.filter(p => "stock" in p && p.stock !== 0 && p.stock !== 1).map(p => p.id);
ok(!qtyParts.length, "data.js parts ship an exact stock quantity (must be a 0/1 flag): " + qtyParts.slice(0, 20).join(", "));
const flagged = PARTS.filter(p => "stock" in p);
ok(flagged.length > 0, "some parts ship a public stock flag");
if (STAFF) {
  ok(flagged.every(p => STAFF[p.id] && typeof STAFF[p.id].stock === "number"),
     "every public stock flag comes from a sidecar quantity");
  ok(flagged.every(p => p.stock === (STAFF[p.id].stock > 0 ? 1 : 0)), "public stock flags match the sidecar quantities");
  ok(PARTS.every(p => !p.lowStock || (STAFF[p.id].stock > 0 && STAFF[p.id].stock <= STAFF[p.id].rop)), "lowStock only where qty <= re-order point");
  ok(Object.keys(STAFF).every(id => seen[id]), "every sidecar entry names a part in data.js");
  console.log(`  ${flagged.length} parts ship a stock flag; ${Object.keys(STAFF).length} sidecar entries hold cost / bin / rop / qty`);
} else console.log(`  ${flagged.length} parts ship a stock flag; skipping staff/cost checks: ${STAFF_PATH} not present`);

sec("Part-number decoding");
// Priced parts (the previous catalogue) must fully decode. Ask-for-price parts
// may carry codes the decoder does not describe yet; the UI shows "an unlisted
// group/family" for those, so they are reported, not failed.
function codes(list) {
  const g = new Set(), f = new Set();
  list.forEach(p => {
    const s = p.oem.split("-");
    if (s.length === 3 && /^\d{5}$/.test(s[0]) && /^[A-Z0-9]{3}$/.test(s[1])) { g.add(s[0]); f.add(s[1]); }
  });
  return { g, f };
}
const pc = codes(PRICED);
const undG = [...pc.g].filter(x => !GROUP[x]);
const undF = [...pc.f].filter(x => !FAMILY[x]);
ok(!undG.length, "priced parts: group codes with no decoder entry: " + undG.join(", "));
ok(!undF.length, "priced parts: family codes with no decoder entry: " + undF.join(", "));
console.log(`  priced: ${pc.g.size} group codes, ${pc.f.size} family codes — all decode`);
const ac = codes(PARTS);
const aUndG = [...ac.g].filter(x => !GROUP[x]).length, aUndF = [...ac.f].filter(x => !FAMILY[x]).length;
console.log(`  all parts: ${ac.g.size - aUndG}/${ac.g.size} group codes, ${ac.f.size - aUndF}/${ac.f.size} family codes have a decoder entry`);

sec("Fleet coverage");
const cov = new Set();
PARTS.forEach(p => (p.fits || []).forEach(f => cov.add(f)));
const uncovered = MODELS.filter(m => !cov.has(m.id));
console.log(`  ${MODELS.length - uncovered.length}/${MODELS.length} models have at least one specific part`);
if (uncovered.length) console.log("  universal-only: " + uncovered.map(m => m.name).join(", "));

sec("Interchange engine");
function group(oem) { const s = oem.split("-"); return (s.length === 3 && /^\d{5}$/.test(s[0]) && /^[A-Z0-9]{3}$/.test(s[1])) ? s[0] : null; }
const belts = PARTS.filter(p => group(p.oem) === "23100");
ok(belts.length >= 6, "expected several drive belts to cross-reference");
console.log(`  drive belts (group 23100): ${belts.length} numbers across the fleet`);
const pads = PARTS.filter(p => group(p.oem) === "06455");
console.log(`  front brake pads (group 06455): ${pads.length} numbers`);
ok(pads.length >= 4, "expected several brake pad numbers");

sec("Verification status");
// confirmed:"verify" (dealer rows seen on a retailer page only) overrides v, as in app.js
const verified = PARTS.filter(p => p.v && p.confirmed !== "verify").length;
console.log(`  ${verified}/${PARTS.length} OEM numbers confirmed against a published source`);
console.log(`  ${PARTS.length - verified} flagged in the UI as "verify before ordering"`);

sec("Dealer merge (src-data/data-dealers-next.js)");
const dctx = {};
vm.createContext(dctx);
vm.runInContext(fs.readFileSync("src-data/data-dealers-next.js", "utf8") +
  "\n;globalThis.__DL = {DEALER_MODELS, DEALER_PARTS, DEALER_MARINE_MODELS, DEALER_MARINE_PARTS};", dctx);
const DL = dctx.__DL;
const { RTI_FULL_PARTS, RTI_FULL_MARINE_PARTS } = require("./src-data/data-rti-full.js");
const { cleanNote } = require("./tools/dealer-notes");
for (const b of ["CFMoto", "Keeway"]) {
  ok(BRANDS.includes(b), `${b} is in BRANDS`);
  const n = MODELS.filter(m => m.brand === b).length;
  ok(n >= 1, `${b} has models (${n})`);
}
ok(JSON.stringify(BRANDS) === JSON.stringify(["Honda", "Yamaha", "Suzuki", "CFMoto", "Keeway"]), "BRANDS = Honda, Yamaha, Suzuki, CFMoto, Keeway");
const missingModels = DL.DEALER_MODELS.filter(m => !mids.has(m.id)).map(m => m.id);
ok(!missingModels.length, "dealer models missing from data.js: " + missingModels.join(", "));
ok(MODELS.every(m => !m.name.startsWith(m.brand + " ")), "model names do not repeat the make");
const oemAll = PARTS.map(p => p.oem);
const oemDupB = oemAll.filter((o, i) => oemAll.indexOf(o) !== i);
ok(!oemDupB.length, "part number used as primary on two bike parts: " + oemDupB.join(", "));
// every dealer row is in data.js, either as its own part or merged onto one
const merged = new Set(PARTS.flatMap(p => p.merged_from || []));
const lost = DL.DEALER_PARTS.filter(d => !seen[d.id] && !merged.has(d.id)).map(d => d.id);
ok(!lost.length, "dealer parts neither added nor merged: " + lost.join(", "));
const newParts = PARTS.filter(p => /^d\d{4}$/.test(p.id));
/* dealers-2026-11 rows keep their research sources; RTI 12438 and Yamaha Maldives rows ship none. */
const RTI = "rti-12438-2026", YM = "yamaha-maldives-2026";
const badNew = newParts.filter(p => !isAsk(p) || ([RTI, YM].includes(p.added_by)
  ? p.source_url || p.sources || p.catalogue_url || p.img || "cost" in p || "bin" in p || "rop" in p || "quantity" in p
  : !(p.sources || []).length || !p.source_url)).map(p => p.id);
ok(newParts.length > 0 && !badNew.length, "new dealer parts must be askPrice with sources (RTI / Yamaha Maldives rows: none, no photo / cost / bin / rop): " + badNew.join(", "));
/* A dealer row that later rows were merged onto keeps its own note as the start of its note. */
const flagDrift = newParts.filter(p => {
  const d = DL.DEALER_PARTS.find(x => x.id === p.id);
  const noteOk = (p.merged_from || []).length ? (p.note || "").startsWith(cleanNote(d.note)) : p.note === cleanNote(d.note);
  return p.v !== d.v || p.confirmed !== d.confirmed || !noteOk || JSON.stringify(p.sources) !== JSON.stringify(d.sources);
}).map(p => p.id);
ok(!flagDrift.length, "new dealer parts changed v/confirmed/note/sources: " + flagDrift.join(", "));
console.log(`  ${newParts.length} dealer parts added, ${merged.size} merged onto existing numbers`);

const byOem = (o) => PARTS.find(p => p.oem === o);
const belt = byOem("B8R-E7641-00");
ok(belt && belt.fits.includes("aerox155") && belt.fits.includes("yamaha-aerox-alpha155-std-id"),
   "Aerox 155 + Aerox Alpha belt is B8R-E7641-00");
ok(belt && belt.alts.includes("B65-E7641-00") && !byOem("B65-E7641-00"), "B65-E7641-00 is an alternate on the B8R belt, not its own part");
ok(belt && /B65-E7641-00 superseded by B8R-E7641-00/.test(belt.note), "belt note records the supersession");
const rpad = byOem("3C1-F5805-10");
ok(rpad && !rpad.fits.includes("aerox155") && rpad.fits.includes("nmax155"), "3C1-F5805-10 no longer fits Aerox 155 (still NMAX)");
ok(!PARTS.some(p => p.cat === "brake" && /rear/i.test(p.name) && /pad/i.test(p.name) && p.fits.includes("aerox155")), "no rear disc pad on the drum-braked Aerox 155");
ok(/drum/.test(MODELS.find(m => m.id === "aerox155").notice || ""), "Aerox 155 carries a drum-brake notice");
const alphaPad = byOem("B6H-F5805-00");
ok(alphaPad && alphaPad.fits.includes("yamaha-aerox-alpha155-std-id") && alphaPad.confirmed === "verify", "Aerox Alpha rear pad B6H-F5805-00, marked verify");
const fpad = byOem("B63-F5805-00");
ok(fpad && fpad.alts.includes("2DP-F5805-00") && fpad.fits.includes("yamaha-exciter155-vva-b5v") && fpad.confirmed === "verify",
   "Exciter 155 VVA front pad: B63-F5805-00 primary, 2DP-F5805-00 alternate, verify");
ok(byOem("06455-KVB-T01").alts.includes("06455-KVB-912"), "Air Blade pad lists 06455-KVB-912 as alternate");
ok(byOem("40530-KPH-902").alts.includes("40530-KPH-901"), "Wave chain lists 40530-KPH-901 as alternate");
// Honda interchange (sameJob) groups by the 5-digit group code of Honda-shaped
// numbers (3-character family). Suzuki 5-5-3 numbers (27600-29B20-124) are not
// Honda-shaped; no non-Honda-only part may sit in a group a Honda part uses.
const hondaIds = new Set(MODELS.filter(m => m.brand === "Honda").map(m => m.id));
const hondaGroups = new Set(PARTS.filter(p => group(p.oem) && (p.universal || p.fits.some(f => hondaIds.has(f)))).map(p => group(p.oem)));
const leak = PARTS.filter(p => group(p.oem) && !p.universal && !p.fits.some(f => hondaIds.has(f)) && hondaGroups.has(group(p.oem))).map(p => p.id + " " + p.oem);
ok(!leak.length, "non-Honda parts that would enter a Honda interchange group: " + leak.join(", "));
for (const id of ["cfmoto-150sc-cf150t-31-2025", "cfmoto-300sr-cf300-3-my22", "keeway-vieste-300-xdv-e5",
                  "yamaha-exciter155-vva-b5v", "yamaha-aerox-alpha155-std-id"]) {
  ok(PARTS.some(p => p.fits.includes(id)), `${id} has parts`);
}

sec("Delivery zones");
ok(JSON.stringify(ZONES.map(z => z.name)) === JSON.stringify(["Malé", "Hulhumalé", "Boats (harbour drop-off)"]),
   "zones are exactly Malé, Hulhumalé, Boats (harbour drop-off): " + ZONES.map(z => z.name).join(", "));
ok(ZONES.every(z => z.id && z.fee === 0), "every delivery zone is free and has an id");
ok(!ZONES.some(z => /Villim|atoll|resort/i.test(z.name)), "no Villimalé, atoll or resort zones");
console.log(`  ${ZONES.length} zones, all free`);

sec("Front-end wiring");
const html = fs.readFileSync("index.html", "utf8");
const app  = fs.readFileSync("app.js", "utf8");
const needed = ["q","grid","catWrap","brandChips","modelChips","modelRow","cartOpen","cartN",
  "cartBody","cartFoot","zone","custName","custPhone","custIsland","custNote",
  "tSub","tDel","tGst","tAll","tAskRow","tAsk","goBtn","scrim","toast","detailBody","detailTitle","rTitle",
  "rCount","clearBtn"];
const missingIds = needed.filter(id => !html.includes(`id="${id}"`));
ok(!missingIds.length, "app.js references ids missing from index.html: " + missingIds.join(", "));
console.log(`  ${needed.length - missingIds.length}/${needed.length} element ids present`);
ok(/id="cartOpen" aria-label="Cart">\s*<svg[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/svg>\s*<span class="n" id="cartN"/.test(html) && !/Cart/.test(html.match(/<button class="cartbtn" id="cartOpen"[^>]*>([\s\S]*?)<\/button>/)[1]) && html.includes('<aside class="drawer" id="cart" aria-label="Cart">') && html.includes("<h3>Cart</h3>") && html.includes(">← Cart</button>"),
   "cart labels: header cart icon with aria-label \"Cart\" and no visible text; drawer label and heading, checkout back button read \"Cart\"");
ok(!/Your order<\/h3>|aria-label="Your order"|← Order<|>\s*Order <span|Add to order|Request for quot/i.test(html + app) && (app.match(/>Add to cart<\/button>/g) || []).length === 3,
   "no Order / Your order / Add to order / Request for quotation labels; three \"Add to cart\" buttons");

sec("Shop view only: no Counter view, no source links");
ok(!/modeSwitch|data-skin|>\s*(Shop|Counter)\s*</.test(html), "index.html has no Shop / Counter switch");
ok(!/applySkin|state\.skin|avas\.skin|data-skin|staffbox/.test(app), "app.js has no skin switch or staffbox");
const cssSrc = fs.readFileSync("styles.css", "utf8");
{
  const font = fs.existsSync("fonts/MvSuruhee-Bold.ttf") && fs.readFileSync("fonts/MvSuruhee-Bold.ttf");
  ok(font && require("crypto").createHash("sha256").update(font).digest("hex") === "6bb3c7f3c0e8148c9e71aa003fd735bfe6f98d5ffc6d70515ee7de24f93e66e7", "fonts/MvSuruhee-Bold.ttf is the official Mv Suruhee Bold");
  const face = (cssSrc.match(/@font-face\s*{[^}]*}/g) || []).find(f => /font-family:\s*"Mv Suruhee"/.test(f)) || "";
  ok(/url\("fonts\/MvSuruhee-Bold\.ttf"\)/.test(face) && /font-weight:\s*700/.test(face) && /unicode-range:\s*U\+0780-07BF/.test(face), "styles.css declares @font-face Mv Suruhee (700, Thaana range)");
  ok(/--f-dv:\s*"Mv Suruhee",/.test(cssSrc), "--f-dv puts Mv Suruhee first");
  ok(/<div class="hero-heads">\s*<h1>Find the part that<br><em>actually fits<\/em><\/h1>\s*<p class="hero-dv" lang="dv" dir="rtl">ސީދާ ދިމާވާ<br><em>ޕާޓް ހޯދާ<\/em><\/p>\s*<\/div>/.test(html),
     "hero-heads holds the English headline and the two-line Dhivehi headline (lang=dv dir=rtl, red second line, no period)");
  const head = html.slice(html.indexOf('<header class="bar">'), html.indexOf("</header>"));
  ok(!/id="q"|searchwrap/.test(head) && html.indexOf('id="q"') > html.indexOf("hero-dv") && html.indexOf('id="q"') < html.indexOf('id="vertChips"'), "#q left the header and sits under the hero headline, above the pickers");
  ok(!html.includes("Every scooter on these islands"), "the scooter intro stays removed");
  const dist = fs.existsSync("dist/avas-parts.html") ? fs.readFileSync("dist/avas-parts.html", "utf8") : "";
  const frag = fs.existsSync("dist/avas-parts.fragment.html") ? fs.readFileSync("dist/avas-parts.fragment.html", "utf8") : "";
  const b64 = font && font.toString("base64");
  ok([dist, frag].every(d => d.includes(`url("data:font/ttf;base64,${b64}")`) && !d.includes("fonts/MvSuruhee-Bold.ttf") && /--f-dv: "Mv Suruhee", "MV Faseyha"/.test(d)),
     "dist bundle and fragment embed Mv Suruhee as a data: URI and put it first in --f-dv");
}
ok(!/data-skin|staffbox|\.mode\b/.test(cssSrc), "styles.css has no staff skin, staffbox or mode switch");
ok(!/\bp\.(cost|bin|rop)\b|>(Cost|Margin|Bin|Re-order)</.test(app), "app.js reads or labels no cost / margin / bin / re-order");
ok(!/sourceLinks|srclink|srclist|mnote-src|<h4>Source|No source link recorded/.test(app + cssSrc), "no Source box or source-link markup");
ok(!/\.(source_url|sources|catalogue_url|manual_url|urls)\b/.test(app), "app.js never reads source_url / sources / catalogue_url / manual_url / EQUIP.urls");
ok(!/Counter note/.test(app) && app.includes("<h4>Note</h4>"), "bike drawer note heading is \"Note\"");
ok(app.includes("Fitment &amp; notes →") && !/Fitment, source/.test(app), "equipment card button reads \"Fitment & notes\"");
sec("Online checkout destinations");
ok(html.includes('id="coDestination"') && html.includes('id="coAddressLabel"'), "checkout has the destination select and address label");
ok(!/id="coAtoll"|id="coIsland"/.test(html) && !/\bATOLLS\b|coAtoll|coIsland/.test(app), "atoll dropdown / island field removed");
const dm = app.match(/const DESTINATIONS = \[([\s\S]*?)\];/);
const dvals = dm ? [...dm[1].matchAll(/value: "([^"]+)", label: "([^"]+)"/g)].map(m => m[1] + "=" + m[2]) : [];
ok(JSON.stringify(dvals) === JSON.stringify(["Malé=Malé", "Hulhumalé=Hulhumalé", "Boats=Boats (harbour drop-off)"]), "destinations are exactly Malé, Hulhumalé, Boats: " + dvals.join(", "));
ok(!/quoted manually|quoted later|quote shipping|Bank details will be shared/.test(html + app), "no shipping-quote or old bank wording in the checkout");
ok(html.includes("Bank transfer details to follow") && html.includes("Cash on delivery is not available"), "checkout notes: bank transfer placeholder and no COD");
console.log(`  ${dvals.length} destinations`);

sec("Customer-facing copy");
const css = fs.readFileSync("styles.css", "utf8");
const art = fs.readFileSync("art.js", "utf8");
const STALE = /every island|nationwide|inhabited island|across every atoll|cash on delivery (is )?available|pay (by )?cash/i;
for (const [f, src] of [["index.html", html], ["app.js", app], ["data.js tagline", SHOP.tagline]])
  ok(!STALE.test(src), `${f}: no every-island / nationwide / cash-on-delivery claims` + (STALE.test(src) ? " → " + src.match(STALE)[0] : ""));
ok(/Free delivery/.test(SHOP.tagline), "SHOP.tagline advertises the free delivery area");

sec("No stock or schematic images");
const ictx = { console };
vm.createContext(ictx);
vm.runInContext(fs.readFileSync("images.js", "utf8") + "\n" + art + "\n;globalThis.__A = { artHTML, IMAGES };", ictx);
const A = ictx.__A;
ok(!/unsplash|picsum|pexels|placeholder\.com|loremflickr/i.test(html + app + art + css), "no stock-photo hosts referenced");
ok(!/<svg[^>]*role="img"|schematic/i.test(art), "art.js draws no schematic parts");
const noPhoto = A.artHTML({ id: "zz-none", name: "Drive belt", oem: "23100-K36-J01", cat: "drive" });
ok(noPhoto === "", "a part without a photo renders no image area at all");
const eqNoPhoto = A.artHTML({ id: "zz-eq", name: "Impeller", oem: "6CE-44352-00", cat: "cooling", vertical: "outboards" });
ok(eqNoPhoto === "", "an equipment part without a photo renders no image area either");
ok(!/No photo yet|nophoto|no-photo/i.test(art + css + app), "no 'No photo yet' label, .nophoto icon or no-photo class left in art.js, styles.css or app.js");
const withPhoto = A.artHTML({ id: "zz-photo", name: "Belt <x>", img: "img/belt.jpg" });
ok(/<img src="img\/belt\.jpg"/.test(withPhoto) && /alt="Belt &#60;x&#62;"/.test(withPhoto) && /<svg|No photo/i.test(withPhoto) === false,
   "a real photo is shown, escaped, with nothing else in the thumb");
ok(/onerror="this\.closest\('\.art'\)\.remove\(\);"/.test(withPhoto), "a photo that fails to load removes the whole thumb (blank fallback)");
const photoN = PARTS.filter(p => p.img || A.IMAGES[p.id]).length;
console.log(`  ${photoN} part(s) with a real photo; ${PARTS.length - photoN} have no image area`);

["data.js","app.js","styles.css"].forEach(f =>
  ok(html.includes(f), `index.html does not load ${f}`));

sec("Equipment catalogue (data-equip.js)");
const ectx = { console };
vm.createContext(ectx);
vm.runInContext(fs.readFileSync("data-equip.js", "utf8") + "\n;globalThis.__E = EQUIP;", ectx);
const E = ectx.__E;
console.log(`  verticals ${E.verticals.length} · categories ${E.cats.length} · models ${E.models.length} · parts ${E.parts.length}`);
const eAskBad = E.parts.filter(p => p.price !== null || p.askPrice !== true).map(p => p.id);
ok(!eAskBad.length, "equipment parts not price:null + askPrice:true: " + eAskBad.slice(0, 20).join(", "));
const emids = new Set(E.models.map(m => m.id));
const eBadFit = [];
E.parts.forEach(p => { if (!p.fits || !p.fits.length) eBadFit.push(p.id + "->(none)");
  (p.fits || []).forEach(f => { if (!emids.has(f)) eBadFit.push(`${p.id}->${f}`); }); });
ok(!eBadFit.length, "equipment fits that are not equipment model ids: " + eBadFit.slice(0, 20).join(", "));
const ecids = new Set(E.cats.map(c => c.id));
const eBadCat = E.parts.filter(p => !ecids.has(p.cat)).map(p => p.id);
ok(!eBadCat.length, "equipment parts with unknown category: " + eBadCat.join(", "));
const allPartIds = PARTS.map(p => p.id).concat(E.parts.map(p => p.id));
const pidDup = allPartIds.filter((id, i, a) => a.indexOf(id) !== i);
ok(!pidDup.length, "duplicate part ids across bikes + equipment: " + pidDup.slice(0, 20).join(", "));
const allModelIds = MODELS.map(m => m.id).concat(E.models.map(m => m.id));
const midDup = allModelIds.filter((id, i, a) => a.indexOf(id) !== i);
ok(!midDup.length, "duplicate model ids across bikes + equipment: " + midDup.join(", "));
const vids = new Set(E.verticals.map(v => v.id));
ok(vids.has("bikes") && E.verticals.length === 8, "expected 8 verticals including bikes");
ok(E.models.every(m => vids.has(m.vertical) && m.vertical !== "bikes"), "equipment model with a bad vertical");
ok(E.parts.every(p => vids.has(p.vertical) && p.vertical !== "bikes"), "equipment part with a bad vertical");
ok(E.parts.every(p => p.fits.every(f => E.models.find(m => m.id === f).vertical === p.vertical)),
   "equipment part fits a model from another vertical");
for (const v of E.verticals.filter(v => v.id !== "bikes")) {
  const nm = E.models.filter(m => m.vertical === v.id).length;
  const np = E.parts.filter(p => p.vertical === v.id).length;
  console.log(`  ${v.name.padEnd(24)} ${String(nm).padStart(3)} models ${String(np).padStart(5)} parts`);
  ok(nm >= 1 && np >= 1, `vertical ${v.id} needs at least one model and part`);
}
ok(E.verticals.find(v => v.id === "pumps").name === "Pumps & power products", "pumps vertical is labelled Pumps & power products");
const eNoOem = E.parts.filter(p => typeof p.oem !== "string" || !p.oem.trim()).map(p => p.id);
ok(!eNoOem.length, "equipment parts with an empty OEM: " + eNoOem.join(", "));
const eNoName = E.parts.filter(p => !p.name).map(p => p.id);
ok(!eNoName.length, "equipment parts with no name: " + eNoName.join(", "));
for (const [label, re] of [["WB20XT", /\bWB20XT/], ["WB30XT", /\bWB30XT/], ["WT30X", /\bWT30X/]]) {
  const hits = E.models.filter(m => re.test(m.name)).map(m => m.id);
  ok(hits.length === 1, `Honda ${label} pump should exist exactly once, found: ${hits.join(", ") || "none"}`);
}
ok(!emids.has("honda-wt30x-trash-pump"), "old marine WT30X model should be replaced by WT30XK4");
ok(emids.has("honda-wx10-water-pump"), "Honda WX10 (not in honda.mv) should be kept");
const oemSeen = {}, oemDup = [];
E.parts.forEach(p => { const k = p.vertical + "|" + p.oem; if (oemSeen[k]) oemDup.push(k); oemSeen[k] = 1; });
ok(!oemDup.length, "duplicate OEM within a vertical: " + oemDup.slice(0, 20).join(", "));
/* Mercury 115 stock-list parts and zero-parts rows (src-data/data-zero-parts.js)
   deliberately ship with no source link (research stays outside the site);
   every other part needs one. A stock-list part may also fit engine-range
   models added by a zero-parts row. */
const RG = {};
vm.createContext(RG);
vm.runInContext(fs.readFileSync("src-data/data-engine-range.js", "utf8") + "\n" + fs.readFileSync("src-data/data-zero-parts.js", "utf8") +
  "\n;globalThis.__R = {MODEL_META, RANGE_MODELS, ZERO_PARTS_ROWS};", RG);
const rangeIds = new Set(RG.__R.RANGE_MODELS.map(r => r[0]));
const ZP = RG.__R.ZERO_PARTS_ROWS;
const isZp = (p) => /^zp\d{4}$/.test(p.id);
const M115 = "mercury-115-fourstroke-efi";
const isM115 = (p) => p.fits.includes(M115) && p.fits.every(f => f === M115 || rangeIds.has(f));
/* RTI 12438 marine rows (md02xx, and the complete-catalogue mrNNNN rows) ship no source either. */
const RTI_MD = new Set([...DL.DEALER_MARINE_PARTS.filter(p => p.added_by === "rti-12438-2026"), ...RTI_FULL_MARINE_PARTS].map(p => p.id));
/* Heavy machinery parts new from RTI 12438 (src-data/data-machinery-next.js, ids hm###)
   ship no source link either. */
const isNewMach = (p) => /^hm\d{3}$/.test(p.id);
/* Appliances & tools ship no source at all (checked in their own section). */
const eBadSrc = E.parts.filter(p => !isM115(p) && !isZp(p) && !RTI_MD.has(p.id) && !isNewMach(p) && p.vertical !== "appliances").filter(p => !(p.src || []).length || p.src.some(i => !/^https?:\/\//.test(E.urls[i] || ""))).map(p => p.id);
ok(!eBadSrc.length, "equipment parts without a resolvable source url: " + eBadSrc.slice(0, 20).join(", "));
ok(E.parts.some(p => /\//.test(p.oem)), "slash part numbers (e.g. JCB 320/B4420) kept as printed");
const unv = E.parts.filter(p => p.tier === "genuine-unverified").length;
ok(unv > 0 && E.parts.every(p => p.tier === "genuine" || p.tier === "genuine-unverified"), "tiers are genuine / genuine-unverified");
console.log(`  ${unv} numbers marked "to be confirmed"; ${E.urls.length} distinct source urls`);
ok(app.includes('"data-equip.js"') && !html.includes('src="data-equip.js"'), "data-equip.js is lazy-loaded by app.js, not by index.html");
const parsun = E.models.filter(m => m.brand === "Parsun");
ok(parsun.length === 6 && parsun.every(m => m.vertical === "outboards"), `Parsun has 6 outboard models (${parsun.length})`);
const parsunDealerIds = DL.DEALER_MARINE_MODELS.filter(m => m.brand === "Parsun").map(m => m.id);
ok(parsunDealerIds.length === 4 && parsunDealerIds.every(id => E.models.some(m => m.id === id)), "the 4 MotoX Parsun models with parts are all in the picker");
const pids = new Set(parsun.map(m => m.id));
const parsunParts = E.parts.filter(p => p.fits.some(f => pids.has(f)));
/* The dealer (MotoX) Parsun rows; F130 / F300 parts come from zero-parts rows. */
const dealerRowIds = new Set(DL.DEALER_MARINE_PARTS.filter(p => p.added_by === "dealers-2026-11").map(p => p.id));
const parsunDealerParts = parsunParts.filter(p => dealerRowIds.has(p.id));
ok(parsunDealerParts.length === dealerRowIds.size, `all ${dealerRowIds.size} Parsun rows are in data-equip.js (${parsunDealerParts.length})`);
ok(parsunDealerParts.every(p => p.price === null && p.askPrice === true && p.src.length), "Parsun parts are ask-for-price with sources");
ok(parsunDealerParts.every(p => p.fits.every(f => pids.has(f))), "Parsun parts fit only Parsun engines");
ok(parsunDealerIds.every(id => parsunDealerParts.some(p => p.fits.includes(id))), "every MotoX Parsun model with a parts list has parts");
ok(["parsun-f130", "parsun-f300"].every(id => rangeIds.has(id) && parsunParts.some(p => p.fits.includes(id))), "Parsun F130 and F300 (engine range) now list parts");
ok(parsunParts.filter(p => !dealerRowIds.has(p.id)).every(p => p.fits.filter(f => pids.has(f)).every(f => rangeIds.has(f)) &&
   (isZp(p) || /fit added for Parsun F130 130 hp: verify by engine serial/.test(p.note))),
   "Parsun parts outside the dealer list come from zero-parts rows (F130 / F300 only; shared numbers noted to verify)");
ok(parsunDealerParts.filter(p => p.fits.includes("parsun-f130")).every(p => /fit added for Parsun F130 130 hp: verify by engine serial/.test(p.note)),
   "F115 numbers shared with the F130 are noted as an added fit to verify");
console.log(`  Parsun: ${parsun.length} models, ${parsunParts.length} parts`);
ok(html.includes('id="vertChips"') && html.includes('id="prodChips"'), "index.html has the category picker and the product row");

sec("Mercury 115 FourStroke EFI (stock list)");
const m115 = E.models.find(m => m.id === M115);
ok(m115 && m115.vertical === "outboards" && m115.brand === "Mercury" && m115.name === "FourStroke 2.1L 115 hp",
   "model mercury-115-fourstroke-efi is an outboard named Mercury FourStroke 2.1L 115 hp");
ok(m115 && !m115.catalogue_url && !/https?:|www\./i.test(m115.note || ""), "Mercury 115 model has no outside link");
ok(m115 && /2B095049/.test(m115.note) && /serial/i.test(m115.note), "Mercury 115 model note asks for the engine serial");
const m115Parts = E.parts.filter(p => p.fits.includes(M115));
ok(m115Parts.length === 58 && m115Parts.every(isM115), `Mercury 115 has 58 parts fitting only that engine or engine-range models (${m115Parts.length})`);
ok(m115Parts.filter(p => p.fits.length > 1).every(p => /fit added for [^;]*: verify by engine serial/.test(p.note)),
   "a 115 stock part that also fits an engine-range model says the fit is added and to be verified");
ok(m115Parts.every(p => p.price === null && p.askPrice === true), "Mercury 115 parts are ask-for-price");
ok(m115Parts.every(p => p.stock === 1 && !("rop" in p) && !("bin" in p) && !("cost" in p)), "Mercury 115 parts ship a stock flag of 1 only (no qty, rop, bin, cost)");
ok(m115Parts.every(p => Array.isArray(p.src) && p.src.length === 0 && !p.source_url && !p.sources), "Mercury 115 parts ship no source urls");
ok(m115Parts.every(p => !/https?:|www\./i.test(p.note || "")), "Mercury 115 notes carry no links");
ok(E.parts.filter(p => "stock" in p).every(isM115), "only Mercury 115 parts ship a stock flag");
const m115By = Object.fromEntries(m115Parts.map(p => [p.oem, p]));
for (const pn of ["35-877769K01", "35-877769Q01", "35-877761K01", "35-877761Q01"])
  ok(m115By[pn], `${pn} is its own Mercury 115 part`);
ok(m115By["35-877761K01"] && m115By["35-877761K01"].tier === "genuine", "35-877761K01 is confirmed (genuine)");
ok(m115By["35-877769K01"] && m115By["35-877769K01"].tier === "genuine-unverified", "35-877769K01 is to be confirmed (genuine-unverified)");
const m115Unv = m115Parts.filter(p => p.tier === "genuine-unverified").length;
ok(m115Unv === 13 && m115Parts.length - m115Unv === 45, `Mercury 115: 45 confirmed + 13 to be confirmed (${m115Parts.length - m115Unv} + ${m115Unv})`);
ok(m115By["8M0133370"] && m115By["8M0133370"].alts.includes("8M0-0133370"), "list spelling 8M0-0133370 kept as an alternate");
// The blank-PN Clamp must not appear; the clamps that are listed all carry a 54- number.
const noPN = m115Parts.filter(p => !p.oem.trim() || (/^clamp\b/i.test(p.name) && !/^54-/.test(p.oem)) ||
  /end fitting|gear oil|gear lube|80W-?40|SAE ?90/i.test(p.oem + " " + p.name)).map(p => p.id);
ok(!noPN.length, "no needs-a-part-number rows (blank Clamp, FF End Fitting, 80W-40, SAE 90) in the catalogue: " + noPN.join(", "));
// The site search haystack (app.js eqHaystack) finds 35-877769K01.
const appCtx = { console };
vm.createContext(appCtx);
const squashSrc = app.match(/const squash = [^\n]+/);
ok(squashSrc, "app.js defines squash()");
if (squashSrc) {
  vm.runInContext(squashSrc[0] + ";globalThis.__sq = squash;", appCtx);
  const sq = appCtx.__sq;
  const hit = m115Parts.filter(p => [p.oem, sq(p.oem), ...p.alts, ...p.alts.map(sq)].join(" ").toLowerCase().includes(sq("35-877769K01").toLowerCase()));
  ok(hit.length === 1 && hit[0].oem === "35-877769K01", "search for 35-877769K01 finds exactly that part, not Q01");
}
console.log(`  ${m115Parts.length} parts: ${m115Parts.length - m115Unv} confirmed, ${m115Unv} to be confirmed`);

sec("Engine range: empty models, names, Step 2 sort");
const ENGINE_V = ["outboards", "marine_diesel", "jetski", "generators"];
const AP = {};
vm.createContext(AP);
vm.runInContext(fs.readFileSync("src-data/data-appliances.js", "utf8") +
  "\n;globalThis.__A = {APPLIANCE_VERTICAL, APPLIANCE_BRANDS, APPLIANCE_CATS, APPLIANCE_MODELS, APPLIANCE_PARTS};", AP);
/* Appliance models with no parts list yet are empty by design too. */
const apNoParts = AP.__A.APPLIANCE_MODELS.filter(m => m[5] === "noParts").map(m => m[0]);
const fitCount = {};
E.parts.forEach(p => p.fits.forEach(f => { fitCount[f] = (fitCount[f] || 0) + 1; }));
const MACH_EMPTY = ["kobelco-rk250", "cat-330-excavator", "xcmg-xe60-excavator", "xcmg-xe35u-xe38u", "nissan-forklift"];
const emptyModels = E.models.filter(m => !fitCount[m.id]);
const zpFits = new Set(ZP.flatMap(r => r.fits));
const rangeNoRows = [...rangeIds].filter(id => !zpFits.has(id));
ok(emptyModels.every(m => rangeIds.has(m.id) || MACH_EMPTY.includes(m.id) || apNoParts.includes(m.id)) &&
   emptyModels.map(m => m.id).sort().join() === [...rangeNoRows, ...MACH_EMPTY, ...apNoParts].sort().join(),
   `only engine-range entries with no zero-parts rows, the 5 add-empty machines and appliance noParts models are empty (${emptyModels.length} empty, ${rangeNoRows.length} range entries without rows, ${apNoParts.length} appliance)`);
ok(emptyModels.every(m => !m.catalogue_url && !m.source_url && !m.sources && !m.note && !m.src),
   "empty engine / machine entries ship no catalogue / source link and no note");
ok(!/https?:|www\./i.test(fs.readFileSync("src-data/data-engine-range.js", "utf8")), "src-data/data-engine-range.js holds no URLs");
ok(E.models.every(m => !("src_title" in m)), "no scraped page titles shipped as model text");
const ODD = /PartsVu|Yanmar Shop|spec book|Service Kit|\bproduct\b/i;
ok(!E.models.some(m => ODD.test(m.name) || ODD.test((m.aka || []).join(" "))), "no page-title or kit-title model names: " +
   E.models.filter(m => ODD.test(m.name)).map(m => m.name).join(", "));
ok(E.models.filter(m => ENGINE_V.includes(m.vertical)).every(m => typeof m.size === "number" && m.size > 0 && m.unit),
   "every outboard, marine diesel, jet ski and generator has a numeric size and unit");
const nameDup = E.models.filter((m, i, a) => a.findIndex(o => o.vertical === m.vertical && o.brand === m.brand && o.name === m.name) !== i);
ok(!nameDup.length, "duplicate Step 2 names within a make: " + nameDup.map(m => m.id).join(", "));
const HM = ["SeaPro 15 hp", "SeaPro 25 hp", "SeaPro 60 hp", "SeaPro 90 hp", "SeaPro 2.1L 115 hp", "SeaPro 3.0L 150 hp",
  "SeaPro V6 3.4L 200 hp", "SeaPro V8 4.6L 250 hp", "SeaPro V8 4.6L 300 hp", "SeaPro V10 5.7L 350 hp", "SeaPro V12 7.6L 500 hp",
  "Verado V10 5.7L 400 hp", "Avator 7.5e", "Avator 20e", "Avator 35e",
  "FourStroke 2.1L 115 hp", "FourStroke V8 4.6L 250–300 hp", "Verado L6 200–350 hp"];
const merc = E.models.filter(m => m.vertical === "outboards" && m.brand === "Mercury");
ok(HM.every(n => merc.some(m => m.name === n)) && merc.length === HM.length, `Mercury lists the Hassan Marine range + existing engines (${merc.length})`);
{
  const sp115 = E.parts.filter(p => p.fits.includes("mercury-seapro-115") && p.fits.includes(M115));
  const zpOems = new Set(ZP.filter(r => r.fits.includes("mercury-seapro-115")).map(r => r.oem));
  ok(sp115.length < 58 && sp115.every(p => zpOems.has(p.oem) && /fit added for [^;]*SeaPro 2\.1L 115 hp[^;]*: verify by engine serial/.test(p.note)),
     `SeaPro 115 shares only researched numbers with the FourStroke 115 stock list, each noted to verify (${sp115.length})`);
}
ok(E.models.some(m => m.id === "yamaha-15fmh-2stroke") && E.models.some(m => m.id === "yamaha-e15dmh-enduro-2stroke"), "Yamaha 15FMH and E15DMH stay separate engines");
// The picker's sort, run from app.js on the shipped models.
const sortSrc = app.match(/function byEngineSize[\s\S]*?\n}\n/);
ok(sortSrc, "app.js defines byEngineSize()");
if (sortSrc) {
  const sctx = {};
  vm.createContext(sctx);
  vm.runInContext(sortSrc[0] + ";globalThis.__s = byEngineSize;", sctx);
  const step2 = (v, b) => E.models.filter(m => m.vertical === v && m.brand === b).sort(sctx.__s).map(m => m.name);
  const before = (list, a, b) => list.indexOf(a) >= 0 && list.indexOf(b) >= 0 && list.indexOf(a) < list.indexOf(b);
  const mList = step2("outboards", "Mercury"), yList = step2("outboards", "Yamaha");
  ok(before(mList, "SeaPro 15 hp", "SeaPro V12 7.6L 500 hp"), "Mercury: SeaPro 15 before SeaPro 500");
  ok(mList[0] === "Avator 7.5e" && before(mList, "FourStroke 2.1L 115 hp", "SeaPro 2.1L 115 hp"), "Mercury: 7.5 hp first; FourStroke 115 before SeaPro 115");
  ok(yList[0] === "2-stroke 4 hp" && before(yList, "2-stroke 4 hp", "F350 350 hp") && yList[yList.length - 1] === "XTO 450 hp", "Yamaha: 2-stroke 4 hp first, XTO 450 last");
  ok(before(yList, "2-stroke 15 hp (2000–2009)", "F15 15 hp") && before(yList, "F15 15 hp", "Enduro 2-stroke E15DMH 15 hp"), "Yamaha 15 hp: 2-stroke, then F, then Enduro");
  ok(step2("generators", "Honda").join("|") === "EU22i inverter generator|EU30is inverter generator|EU70is inverter generator", "Honda generators by kVA");
  ok(step2("jetski", "Sea-Doo")[0].startsWith("Spark"), "Sea-Doo: Spark first");
  for (const v of ENGINE_V) for (const b of [...new Set(E.models.filter(m => m.vertical === v).map(m => m.brand))]) {
    const sizes = E.models.filter(m => m.vertical === v && m.brand === b).sort(sctx.__s).map(m => m.size);
    ok(sizes.every((x, i) => !i || sizes[i - 1] <= x), `${v} / ${b}: Step 2 sizes ascend`);
  }
}
for (const v of ENGINE_V) {
  const ms = E.models.filter(m => m.vertical === v);
  console.log(`  ${v.padEnd(14)} ${ms.length} models (${ms.filter(m => !fitCount[m.id]).length} empty)`);
}

sec("Appliances & tools (src-data/data-appliances.js)");
{
  const apV = E.verticals.find(v => v.id === "appliances");
  ok(apV && apV.name === "Appliances & tools" && apV.unit === "machine", "appliances vertical exists and is labelled Appliances & tools");
  const vuiAp = app.match(/const VERTICALS_UI = \[([\s\S]*?)\];/)[1];
  const chipOrder = [...vuiAp.matchAll(/id: "([a-z_]+)"/g)].map(m => m[1]);
  ok(chipOrder.indexOf("appliances") === chipOrder.indexOf("machinery") + 1 && chipOrder.indexOf("appliances") < chipOrder.indexOf("belts"),
     "Appliances & tools chip sits after Heavy machinery, before the product chips");
  ok(JSON.stringify(apV && apV.brands) === JSON.stringify(["Metabo", "Makita", "Bosch", "LG", "Daikin", "Midea", "Gree"]), "appliance make order: Metabo, Makita, Bosch, LG, Daikin, Midea, Gree");
  const apModels = E.models.filter(m => m.vertical === "appliances");
  const apParts = E.parts.filter(p => p.vertical === "appliances");
  ok(apModels.length === 27 && apModels.map(m => m.id).join() === AP.__A.APPLIANCE_MODELS.map(m => m[0]).join(), `all 27 appliance models, ids as given (${apModels.length})`);
  const apOems = new Set(AP.__A.APPLIANCE_PARTS.map(r => r[3]));
  ok(apParts.length === apOems.size && apParts.length === 128, `one part per number: ${AP.__A.APPLIANCE_PARTS.length} rows → ${apParts.length} parts`);
  ok(apParts.every(p => /^ap\d{4}$/.test(p.id) && p.cat.startsWith("a_")), "appliance parts have stable ap#### ids and a_* categories");
  ok(E.parts.filter(p => p.cat.startsWith("a_")).every(p => p.vertical === "appliances"), "a_* categories are used only by appliances");
  ok(apParts.every(p => p.price === null && p.askPrice === true && !p.img && !A.IMAGES[p.id] && A.artHTML(p) === ""), "every appliance part is price null / askPrice true / no photo");
  ok(apParts.every(p => !("src" in p) && !p.sources && !p.source_url && !p.catalogue_url) && apModels.every(m => !m.catalogue_url && !m.source_url && !m.note),
     "appliance parts and models ship no source, catalogue url or model note");
  const fitsOf = (oem) => (apParts.find(p => p.oem === oem) || { fits: [] }).fits;
  ok(fitsOf("143115660").length === 3 && fitsOf("211129-9").length === 4 && fitsOf("191998-3").length === 2 && fitsOf("MAP61913707").length === 3,
     "shared numbers merge into one part with several fits (143115660, 211129-9, 191998-3, MAP61913707)");
  const verifyOnly = [...apOems].filter(o => AP.__A.APPLIANCE_PARTS.filter(r => r[3] === o).every(r => r[5] === "verify"));
  ok(verifyOnly.length === 10 && verifyOnly.every(o => { const p = apParts.find(x => x.oem === o); return p.tier === "genuine-unverified" && p.v === 0; }),
     `verify rows are genuine-unverified (${verifyOnly.length})`);
  ok(apParts.filter(p => p.tier === "genuine").every(p => p.v === 1), "confirmed numbers are genuine, v:1");
  const AC = ["daikin-ftke-ftkf-split", "midea-xtreme-plus-split", "gree-wall-split"];
  ok(AC.every(id => apModels.some(m => m.id === id) && !apParts.some(p => p.fits.includes(id))) && apNoParts.join() === AC.join(),
     "the 3 split AC models stay in the picker with no parts");
  const bearing = apParts.find(p => p.oem === "211129-9");
  ok(bearing && bearing.bnf && bearing.bnf.kind === "bearing_confirmed" && bearing.bnf.designation === "6201" && bearing.bnf.matches.length === 20,
     "a bearing part (Makita 211129-9, 6201) carries its stock tag");
  const seal = apParts.find(p => p.oem === "4036ER2004A");
  ok(seal && seal.bnf && seal.bnf.kind === "seal_size" && seal.bnf.matches.length === 1, "LG drum shaft seal 4036ER2004A carries a seal_size tag");
  ok(apParts.filter(p => p.bnf).length === 41 && apParts.filter(p => p.bnf).every(p => p.bnf.matches.every(m => m.sku && m.brand && m.pn && m.avail)),
     "41 appliance parts carry BNF tags with sku / brand / number / availability");
  const apSrc = fs.readFileSync("src-data/data-appliances.js", "utf8");
  ok(!/https?:|www\.|listing|dealer|showroom|order no|price/i.test(apSrc.replace(/\/\*[\s\S]*?\*\//g, "")) &&
     AP.__A.APPLIANCE_MODELS.every(m => m.length <= 6) && AP.__A.APPLIANCE_PARTS.every(r => r.length === 8),
     "src-data/data-appliances.js holds no URL, dealer evidence, source column or price");
  console.log(`  ${apModels.length} models (${AC.length} empty) · ${apParts.length} parts (${verifyOnly.length} to be confirmed) · ${apParts.filter(p => p.bnf).length} BNF tags`);
}

sec("Yamaha Maldives range (preview)");
{
  const ymModels = DL.DEALER_MODELS.filter(m => m.status && m.status.startsWith(YM));
  ok(ymModels.length === 6, `6 Yamaha Maldives bike models (${ymModels.length})`);
  ok(ymModels.every(m => !m.catalogue_url && !/https?:|www\.|alia|litus|\bMVR\b/i.test(m.note || "")), "new Yamaha bike models: no catalogue_url, no shop / site name or price in the note");
  const ymRows = DL.DEALER_PARTS.filter(d => d.added_by === YM);
  ok(ymRows.every(d => d.price === null && d.askPrice === true && !d.source_url && !d.sources &&
    ["verify", "yes"].includes(d.confirmed) && !/https?:|www\.|\.com\b|alia|litus|tokopedia|tmmotor|mototh|partsvu/i.test(d.note || "")),
    "Yamaha Maldives rows: ask for price, no source, customer-safe note");
  ok(ymRows.filter(d => d.cat === "cvt" || /filter|pad/i.test(d.name)).every(d => d.confirmed === "verify"),
    "Yamaha Maldives belts, filters, pads and rollers are verify");
  const fitsOn = (oem, id) => { const p = byOem(oem); return !!p && p.fits.includes(id); };
  const T = "yamaha-nmax-turbo155-gpd155d", K = "yamaha-mx-king150-2pv", G = "yamaha-gear-ultima125",
        F = "yamaha-fazzio125", L = "yamaha-grand-filano125", R = "yamaha-freego125";
  ok(fitsOn("B9Y-E7641-00", T) && !fitsOn("B8R-E7641-00", T), "NMAX Turbo belt is B9Y-E7641-00, not the B8R belt");
  ok(["B6H-E4451-00", "CPR8EA-9", "2DP-F5805-00", "B6H-F5805-00", "110/70-13 TL", "130/70-13 TL", "BN1-H2100-00"].every(o => fitsOn(o, T)), "NMAX Turbo shares the NMAX / Aerox rows");
  ok(MODELS.some(m => m.id === "nmax155") && PARTS.filter(p => p.fits.includes("nmax155")).length === 11, "older NMAX 155 kept with its 11 parts");
  ok(!PARTS.some(p => /oil filter/i.test(p.name) && p.fits.includes(T)), "no oil filter invented for NMAX Turbo");
  ok(["CR8E", "38B-E3440-01", "2PV-E4450-00", "2DP-F5805-00", "1PA-F5806-00", "YTZ4V", "90/80-17", "120/70-17"].every(o => fitsOn(o, K)), "MX King 150 service parts");
  ok(byOem("38B-E3440-01").alts.includes("38B-E3440-00") && !byOem("38B-E3440-00"), "38B-E3440-00 is an alternate on the oil filter row");
  ok([G, F, L].every(id => fitsOn("B3Y-E7641-00", id)) && !fitsOn("B3Y-E7641-00", R) && fitsOn("2PH-E7641-00", R), "B3Y belt on Gear Ultima / Fazzio / Filano; Freego takes 2PH");
  ok([F, L, R, G].every(id => fitsOn("CR6HSA", id) && fitsOn("2BM-F5805-00", id) && fitsOn("BN1-H2100-00", id)), "125 scooters share CR6HSA, 2BM pads and the YTZ6V battery");
  ok(fitsOn("B5D-E4450-00", G) && fitsOn("B5D-E4450-00", R) && fitsOn("B8B-E4450-00", F) && fitsOn("B8B-E4450-00", L), "air filters: B5D Gear / Freego, B8B Fazzio / Filano");
  ok(fitsOn("BEJ-WE763-00", F) && fitsOn("BEJ-WE763-00", L), "BEJ roller weights on Fazzio and Grand Filano");
  ok(![G, F, L, R].some(id => PARTS.some(p => p.fits.includes(id) && p.cat === "brake" && /rear/i.test(p.name))), "no rear pad on the drum-braked 125s");
  ok(/YTZ4V/.test(MODELS.find(m => m.id === R).notice || ""), "Freego carries a battery-variant notice");
  ok(["B9Y", "2PV", "B3Y", "B8B", "BEJ", "B5D", "2PH"].every(k => FAMILY[k]), "new Yamaha family codes decode");
  const eq = (id) => E.models.find(m => m.id === id);
  const eqN = (id) => E.parts.filter(p => p.fits.includes(id)).length;
  const VX = "yamaha-waverunner-vx-1050-tr1-2015", JB = "yamaha-waverunner-jetblaster-2022";
  ok(eqN(VX) === 29 && eqN("yamaha-waverunner-vx-cruiser-1050") === 29 && eqN("yamaha-waverunner-vx-deluxe-1050") === 29, "VX Cruiser / Deluxe 1050 share the 29 VX 1050 parts");
  ok(eqN(JB) === 4 && eqN("yamaha-waverunner-jetblaster-pro-1050") === 4, "Jet Blaster Pro shares the 4 JetBlaster parts");
  ok(eqN("yamaha-waverunner-fx-1.8l-ho-svho-2009") === 46 && eqN("yamaha-waverunner-vx-1.8l-ho-2016") === 8, "FX SVHO 1800 (46) and VX 1.8L HO (8) unchanged");
  ok(eqN("yamaha-waverunner-fx-1.9l-ho") === 3 && eqN("yamaha-waverunner-vx-cruiser-1.9l-ho") === 3, "1.9L WaveRunners keep their 3 researched (verify) parts under the renamed models");
  const jsNames = ["WaveRunner VX 1050 (TR-1)", "WaveRunner VX Cruiser 1050", "WaveRunner VX Deluxe 1050", "WaveRunner Jet Blaster Pro 1050",
    "WaveRunner FX SVHO 1800", "WaveRunner FX Series 1900", "WaveRunner VX Cruiser HO 1900"];
  ok(jsNames.every(n => E.models.some(m => m.vertical === "jetski" && m.brand === "Yamaha" && m.name === n)), "jet ski picker lists the current Yamaha Maldives WaveRunners");
  ok(["yamaha-waverunner-vx-cruiser-1050", "yamaha-waverunner-vx-deluxe-1050", "yamaha-waverunner-jetblaster-pro-1050"].every(id => eq(id) && !eq(id).catalogue_url && !eq(id).note),
    "new WaveRunner trims ship no catalogue link or note");
  ok((eq("yamaha-f60").aka || []).includes("FT60") && (eq("yamaha-xto-450").aka || []).includes("F450") &&
     (eq("yamaha-v8-f400").aka || []).includes("F400") && (eq("yamaha-f150-f175-2.7-2.8l").aka || []).includes("F175G"), "outboard search aliases");
  ok([["yamaha-f6", 7], ["yamaha-f60", 9], ["yamaha-f350", 10], ["yamaha-4hp-2stroke", 5]].every(([id, n]) => eq(id) && eqN(id) === n), "Yamaha F6 / F60 / F350 / 4 hp keep their researched zero-parts fills");
}

sec("RTI 12438 catalogue gaps (preview)");
{
  const fitsOn = (oem, id) => { const p = byOem(oem); return !!p && p.fits.includes(id); };
  const on = (id) => PARTS.filter(p => p.fits.includes(id));
  const M = MODELS.find(m => m.id === "honda-moove-autocare"), W = MODELS.find(m => m.id === "honda-wave100-autocare");
  ok(M.name === "Moove 110" && W.name === "Wave 100" && !M.catalogue_url && !W.catalogue_url, "Moove 110 and Wave 100 renamed, no catalogue link");
  ok(![M, W].some(m => /auto ?care|https?:|www\./i.test(m.note || "")), "renamed models name no shop or site");
  /* complete catalogues: Moove 593 lines (all 16 first-pass parts among them), Wave 712 lines + 2 first-pass rows not in it */
  ok(on(M.id).length === 593 && on(W.id).length === 714, `Moove 110 has 593 parts, Wave 100 714 (${on(M.id).length}, ${on(W.id).length})`);
  ok(["13101-K44-V00", "13011-K44-V00", "23411-KZL-930", "51410-KRS-971"].every(o => byOem(o).confirmed === "yes"), "catalogue-confirmed Moove / Wave rows are no longer verify");
  ok(["90145-KRS-T00", "13101-KTL-850"].every(o => byOem(o).confirmed === "verify"), "Wave 100 oil bolt and piston stay verify");
  ok(!/VERIFY/.test(byOem("12251-GGC-901").note), "Moove head gasket lost its retail-listing VERIFY note");
  const AB = "honda-airblade150";
  ok(on(AB).length === 632 && ["06455-K46-N21", "06455-KVB-T01", "06430-K44-V80", "06430-KWN-900"].every(o => fitsOn(o, AB)), "Air Blade 150: 632 parts incl. both pad and shoe numbers");
  ok(byOem("31500-K66-V04").alts.includes("31500-K66-V03"), "Air Blade 150 battery lists 31500-K66-V03");
  const GN = "suzuki-gn125";
  ok(on(GN).length === 585 && on(GN).every(p => p.confirmed === "verify"), `Suzuki GN125: 585 parts, all verify (${on(GN).length})`);
  ok(/GN125H/.test(MODELS.find(m => m.id === GN).notice || ""), "GN125 carries a GN125E / GN125H notice");
  const F = MODELS.find(m => m.id === "mio125");
  ok(F.name === "Fino 115 / 125" && on("mio125").length === 10, `Fino 115 / 125 (mio125) has 10 parts (${on("mio125").length})`);
  ok(on("mio125").filter(p => p.confirmed === "yes").map(p => p.oem).sort().join() === "70/90-14,80/90-14,CR6HSA,YTZ4V", "Fino: plug, battery and tyres confirmed, the rest verify");
  ok(/Fino 125 uses BB9-E7641-00/.test(byOem("54P-E7641-00").note), "Fino 115 belt note points to the Fino 125 belt");
  const rti = PARTS.filter(p => (p.merged_from || []).some(id => /^d02\d\d$/.test(id)) || p.added_by === RTI);
  ok(rti.every(p => p.price === null ? p.askPrice === true : typeof p.price === "number"), "RTI rows: new rows ask for price; shared rows keep their price");
  ok(!rti.some(p => /https?:|www\.|\.com\b|\.mv\b|auto ?care|alia|litus/i.test(p.note || "")), "RTI notes name no site or shop");

  const eN = (id) => E.parts.filter(p => p.fits.includes(id)).length;
  const yan = (id) => E.models.find(m => m.id === id);
  ok(eN("yanmar-3tm") === 767 && eN("yanmar-4ch") === 996 && eN("yanmar-sb12") === 10 && eN("yanmar-2t") === 832,
     `Yanmar 3TM 767, 4CH 996, SB12 10, 2T 832 parts (${["yanmar-3tm", "yanmar-4ch", "yanmar-sb12", "yanmar-2t"].map(eN).join(", ")})`);
  ok(["yanmar-2te", "yanmar-2sm", "yanmar-3sm"].every(id => yan(id) && yan(id).vertical === "marine_diesel" && eN(id) === 0), "Yanmar 2TE / 2SM / 3SM listed, empty (ask for price)");
  ok(!E.parts.some(p => p.fits.includes("yanmar-3tm") && /impeller/i.test(p.name)), "3TM has no impeller (plunger pump)");
  ok(["127695-35150", "127610-42270", "27210-200370", "123682-48601", "25132-004000"].every(o => E.parts.find(p => p.oem === o).fits.includes("yanmar-4ch") && E.parts.find(p => p.oem === o).fits.includes("yanmar-6ch-hte3")),
     "4CH shares the 6CH-HTE3 rows");
  ok([...RTI_MD].every(id => { const p = E.parts.find(x => x.id === id); return !p || (!p.src.length && p.price === null && p.askPrice); }), "RTI marine rows: no source, ask for price");
  ok(DL.DEALER_MARINE_MODELS.filter(m => m.status && m.status.startsWith(RTI)).every(m => !m.catalogue_url && !m.note), "RTI marine models: no catalogue link or note");
}

sec("RTI 12438 complete catalogues (src-data/data-rti-full.js)");
{
  const FULL = "rti-12438-full-2026";
  const merged = new Set(PARTS.flatMap(p => p.merged_from || []));
  const ids = new Set(PARTS.map(p => p.id));
  const lostB = RTI_FULL_PARTS.filter(f => !ids.has(f.id) && !merged.has(f.id)).map(f => f.id);
  ok(!lostB.length, "complete-catalogue bike rows neither added nor merged: " + lostB.slice(0, 10).join(", "));
  const fitsB = RTI_FULL_PARTS.filter(f => !PARTS.some(p => (p.oem === f.oem || (p.alts || []).includes(f.oem)) && p.fits.includes(f.fits[0]))).map(f => f.id);
  ok(!fitsB.length, "complete-catalogue bike numbers missing from their model: " + fitsB.slice(0, 10).join(", "));
  const fitsM = RTI_FULL_MARINE_PARTS.filter(f => !E.parts.some(p => p.vertical === "marine_diesel" && p.oem === f.oem && p.fits.includes(f.fits[0]))).map(f => f.id);
  ok(!fitsM.length, "complete-catalogue marine numbers missing from their engine: " + fitsM.slice(0, 10).join(", "));
  const fullB = PARTS.filter(p => p.added_by === FULL), fullM = E.parts.filter(p => /^mr\d{4}$/.test(p.id));
  ok(fullB.length === 2189 && fullM.length === 1800, `new rows: 2189 bike, 1800 marine diesel (${fullB.length}, ${fullM.length})`);
  ok(fullB.every(p => p.price === null && p.askPrice === true && !p.source_url && !p.sources && !p.catalogue_url && !p.img && !("diagram" in p)
     && !("cost" in p) && !("bin" in p) && !("rop" in p)), "new bike rows: ask for price, no source / link / photo / diagram / staff fields");
  ok(fullM.every(p => p.price === null && p.askPrice && !p.src.length && !p.source_url && !p.sources && !("diagram" in p)), "new marine rows: ask for price, no source");
  ok(RTI_FULL_PARTS.concat(RTI_FULL_MARINE_PARTS).every(f => ["yes", "verify"].includes(f.confirmed) && f.price === null && f.askPrice === true), "source rows: confirmed yes / verify, price null, askPrice");
  ok(fullB.every(p => p.confirmed === (p.fits.includes("suzuki-gn125") ? "verify" : "yes")), "Honda catalogue rows confirmed, GN125E rows verify");
  ok(fullM.every(p => p.tier === (p.fits.some(f => f === "yanmar-3tm" || f === "yanmar-4ch") ? "genuine" : "genuine-unverified")), "3TM / 4CH rows confirmed; 2T / SB12-only rows to be confirmed");
  const FRENCH = /\b(COUVERCLE|GARDE-BOUE|PIGNON|JOINT D'|CACHE|POIGNEE|PROTECTEUR|ROUGE|NOIR|BLANC|BLEU|ARGENTE|JAUNE)\b/i;
  ok(!fullB.some(p => FRENCH.test(p.name)), "customer names are English (the French catalogue text stays in catalogue_name)");
  ok(!fullB.concat(fullM).some(p => /^\(C\)|^\.|---|\*/.test(p.name)), "names carry no catalogue marks, dots, repeats or colour asterisks");
  ok(!PARTS.concat(E.parts).some(p => /https?:|www\.|\.com\b|\.mv\b|auto ?care|alia|litus|partzilla|bike-parts|boats\.net|fiche/i.test(p.added_by === FULL || /^mr\d{4}$/.test(p.id) ? p.note || "" : "")), "new rows name no site, shop or fiche");
  ok(byOem("23100-K44-V01").price === 485 && byOem("23100-K36-J01").price === 645 && byOem("06430-KWN-900").price === 275, "shared rows keep their prices");
  ok(["13101-K44-V00", "13011-K44-V00", "23411-KZL-930", "51410-KRS-971"].every(o => byOem(o).confirmed === "yes"), "no confirmed first-pass row downgraded");
  ok(byOem("90202-KN7-670").confirmed === "verify" && ["honda-moove-autocare", "honda-airblade150"].every(m => byOem("90202-KN7-670").fits.includes(m)),
     "retail-listed nut 90202-KN7-670 gains Moove / Air Blade 150 from their catalogues and keeps its verify flag");
  ok(!RTI_FULL_PARTS.concat(RTI_FULL_MARINE_PARTS).some(f => /^LABEL\b|NOT SERVICED|MANUAL, OWNER/i.test(f.catalogue_name)), "labels, manual and not-serviced lines are left out");
  const mcat = new Set(E.cats.map(c => c.id));
  ok(mcat.has("m_engine") && fullM.every(p => mcat.has(p.cat)), "marine rows use known categories (m_engine = Engine & block)");
}

sec("Heavy machinery from RTI 12438 (src-data/data-machinery-next.js)");
{
  const MX = {};
  vm.createContext(MX);
  vm.runInContext(fs.readFileSync("src-data/data-machinery-next.js", "utf8") +
    "\n;globalThis.__M = {MACHINE_TYPES, MACHINERY_MODELS, MACHINERY_META, MACHINERY_PARTS};", MX);
  const { MACHINE_TYPES, MACHINERY_MODELS, MACHINERY_PARTS } = MX.__M;
  const mach = E.models.filter(m => m.vertical === "machinery");
  const machParts = E.parts.filter(p => p.vertical === "machinery");
  const byId = Object.fromEntries(mach.map(m => [m.id, m]));
  const NEW_IDS = ["kobelco-sk380xdlc-10", "kobelco-sk350lc-8", "kobelco-sk330-8", "kobelco-sk220-10", "kobelco-sk50p-6", "kobelco-sk75-8",
    "kobelco-rk250", "cat-336d-336d2-excavator", "cat-330-excavator", "cat-924h-wheel-loader", "cat-950h-wheel-loader", "jcb-432zx-wheel-loader",
    "xcmg-xe60-excavator", "xcmg-xe35u-xe38u", "komatsu-pc56-7", "toyota-8fd-forklift", "toyota-8fd45n-forklift", "nissan-forklift",
    "bobcat-e35-excavator", "bobcat-t650-track-loader", "bobcat-s450-s550-skid-steer"];
  ok(NEW_IDS.every(id => byId[id]) && MACHINERY_MODELS.length === 21, `the 21 new machines exist (${NEW_IDS.filter(id => byId[id]).length})`);
  ok(mach.length === 34, `Heavy machinery lists 34 machines: 13 existing + 21 new (${mach.length})`);
  ok(machParts.length === 107 + 85, `Heavy machinery has 192 distinct parts: 107 existing + 85 new numbers (${machParts.length})`);
  ok(byId["nissan-forklift"].brand === "Nissan / Unicarriers" && byId["kobelco-sk380xdlc-10"].name === "SK380XDLC-10 excavator" &&
     byId["cat-336d-336d2-excavator"].name === "336D / 336D L / 336D2 / 336D2 L excavator", "brands as given; Step 2 names drop the brand like the existing machines");
  ok(mach.every(m => MACHINE_TYPES.includes(m.machine_type)), "every machine has a machine type from the Step 2 order");
  ok(byId["jcb-3cx-14-backhoe"].machine_type === "Backhoe loaders" && byId["jcb-3dx-backhoe"].machine_type === "Backhoe loaders" &&
     mach.filter(m => / excavator/.test(m.name) && !NEW_IDS.includes(m.id)).every(m => m.machine_type === "Excavators"), "existing excavators → Excavators; JCB 3CX / 3DX → Backhoe loaders");
  ok(E.verticals.find(v => v.id === "machinery").types.join("|") === MACHINE_TYPES.join("|") && MACHINE_TYPES[0] === "Excavators" && MACHINE_TYPES[10] === "Other equipment",
     "the machinery vertical ships the 11 type headings in order");
  const COMMON = mach.filter(m => m.common).map(m => m.id).sort();
  ok(COMMON.length === 21 && byId["kobelco-sk380xdlc-10"].common && !byId["cat-950h-wheel-loader"].common && !byId["jcb-3cx-14-backhoe"].common && byId["kobelco-sk200-8"].common,
     `21 machines are "common here" (SK380XDLC-10 yes, 950H / 3CX 14 no) (${COMMON.length})`);
  ok(byId["kobelco-sk380xdlc-10"].rti === 97 && byId["toyota-8fd-forklift"].rti === null && mach.every(m => m.rti === null || typeof m.rti === "number"), "RTI family count is a data field (rti)");
  ok(!E.models.some(m => m.vertical !== "machinery" && ("common" in m || "machine_type" in m || "rti" in m)), "common / machine_type / rti stay on machinery only");
  const fresh = machParts.filter(isNewMach);
  ok(fresh.length === 85 && fresh.every(p => p.price === null && p.askPrice === true && !p.img && !p.photo && !p.source_url && !p.sources && !p.catalogue_url && p.src.length === 0),
     `every new machinery part is price null / askPrice true / no photo / no source link (${fresh.length})`);
  const rowsFor = (oem) => MACHINERY_PARTS.filter(r => r.oem === oem);
  const partFor = (oem) => machParts.find(p => p.oem === oem);
  const verifyOnly = [...new Set(MACHINERY_PARTS.map(r => r.oem))].filter(o => rowsFor(o).every(r => r.confirmed === "verify") && partFor(o).id.startsWith("hm"));
  ok(verifyOnly.length > 0 && verifyOnly.every(o => partFor(o).tier === "genuine-unverified"), `numbers marked verify ship as genuine-unverified (${verifyOnly.length})`);
  ok(partFor("VH15613E0470").tier === "genuine-unverified" && partFor("22H-04-11240").tier === "genuine-unverified" && partFor("7324348").tier === "genuine", "SK380XDLC-10 oil filter and PC56-7 fuel filter are to be confirmed; Bobcat kit 7324348 is genuine");
  const p326 = partFor("326-1644");
  ok(p326.id === "m01281" && ["cat-320d-excavator", "cat-336d-336d2-excavator", "cat-924h-wheel-loader", "cat-950h-wheel-loader"].every(f => p326.fits.includes(f)),
     "326-1644 stays the existing 320D part and gains the 336D, 924H and 950H fits");
  const vhs = partFor("VHS156072190");
  ok(vhs.id === "m01597" && vhs.name === "Engine oil filter element" && vhs.note.startsWith("label confirmed as engine oil filter element against the Kobelco"),
     "VHS156072190 keeps its row, is named engine oil filter element and carries the catalogue note");
  ok(vhs.tier === "genuine" && vhs.verifyFits.join() === "kobelco-sk200-8,kobelco-sk220-10,kobelco-sk330-8,kobelco-sk380xdlc-10" && !vhs.verifyFits.includes("kobelco-sk350lc-8"),
     "VHS156072190 is confirmed on SK350LC-8 and to be confirmed (verifyFits) on SK200-8, SK220-10, SK330-8, SK380XDLC-10");
  ok(!/inconsistent|aftermarket seller|\[verify\]/i.test(vhs.note) && /still to be confirmed/.test(vhs.note), "VHS156072190 note does not contradict itself");
  /* Every machine a merged number came from with a "verify" row, and no confirmed row, is in verifyFits. */
  const rowStatus = new Map();
  for (const r of MACHINERY_PARTS) for (const f of r.fits) { const k = r.oem + "|" + f; rowStatus.set(k, rowStatus.get(k) === "confirmed" ? "confirmed" : r.confirmed); }
  const missedVerify = machParts.filter(p => p.tier === "genuine").flatMap(p => p.fits.filter(f => rowStatus.get(p.oem + "|" + f) === "verify" && !(p.verifyFits || []).includes(f)).map(f => p.oem + " " + f));
  ok(!missedVerify.length, `no merged machinery part shows as confirmed on a machine whose row says verify (${missedVerify.join(", ") || "none"})`);
  ok(machParts.every(p => !p.verifyFits || (p.tier === "genuine" && p.verifyFits.length && p.verifyFits.every(f => p.fits.includes(f)))), "verifyFits only on confirmed parts, and only names machines the part fits");
  ok(/verifyFits\.includes\(state\.model\)/.test(app), "app.js flags a verifyFits number while one of those machines is selected");
  /* A part shared with a new machine has a neutral name; the 320D detail moves to the note.
     Parts that fit only the 320D keep their suffix. */
  const SHARED = { "1R-1807": "Engine oil filter", "438-5386": "Water separator element", "360-8960": "Fuel filter element" };
  ok(Object.entries(SHARED).every(([o, n]) => { const p = partFor(o); return p.name === n && p.fits.length > 1 && /320D/.test(p.note); }),
     "shared 320D parts have neutral names and keep the 320D detail in the note");
  ok(machParts.filter(p => /\(320D/.test(p.name)).every(p => p.fits.join() === "cat-320d-excavator") && partFor("322-3155").name.includes("(320D2"),
     "only parts that fit the 320D alone keep a 320D suffix in the name");
  ok(!machParts.some(p => p.fits.length > 1 && /\((320D|336D)/.test(p.name)), "no part shared across machines carries a 320D / 336D suffix in its name");
  const sk200 = machParts.filter(p => p.fits.includes("kobelco-sk200-8"));
  ok(["VH15613E0120", "VH23390E0050", "VH23390E0020", "YN21P01068R100", "YN52V01016R610", "YN52V01016R100", "VHS156072190", "YN52V01020P1"].every(o => sk200.some(p => p.oem === o)),
     "the 8 existing SK200-8 rows are kept");
  ok(["VHS156004110", "LC21P01019S002", "YN11P00029S003", "YN11P00029S002", "YN21P01068S002", "YN21P01088S002"].every(o => { const p = sk200.find(x => x.oem === o); return p && p.tier === "genuine-unverified"; }),
     "the 6 SK200-8 catalogue rows are added as verify");
  ok(machParts.filter(p => p.fits.includes("bobcat-e35-excavator")).length === 7 && machParts.filter(p => p.fits.includes("kobelco-sk350lc-8")).length === 11, "Bobcat E35 has 7 parts; SK350LC-8 has 11");
  ok(!machParts.some(p => /source_internal|catalogue page|serviceman handbook, Filters/i.test(p.note || "")), "no internal source labels copied into notes");
  ok(/class="mtype"/.test(app) && /m\.common \? " hotpick"/.test(app) && /machine_type === t/.test(app), "app.js groups Heavy machinery by type and marks common machines");
  ok(/const COMMON_POP = 5;/.test(app) && /m\.pop >= COMMON_POP \? " hotpick"/.test(app), "bike common-here marks unchanged (pop >= COMMON_POP, 5)");
  console.log(`  ${mach.length} machines (${COMMON.length} common here), ${machParts.length} parts (${fresh.length} new numbers)`);
}

sec("No reference prices in customer notes");
// Dealer research (overseas ref prices, competitor stock on a date) must not reach the site.
const REF_PRICE = /ref price|\b(AUD|USD|HUF|IDR|RON|CAD)\b\s*\d|\d[\d.,]*\s*(AUD|USD|HUF|IDR|RON|CAD)\b|Sold Out on/i;
const refBike = PARTS.filter(p => REF_PRICE.test(p.note || "")).map(p => p.id);
const refEq = E.parts.filter(p => REF_PRICE.test(p.note || "")).map(p => p.id);
ok(!refBike.length, "data.js part notes with a reference price / stock remark: " + refBike.slice(0, 20).join(", "));
ok(!refEq.length, "data-equip.js part notes with a reference price / stock remark: " + refEq.slice(0, 20).join(", "));
const dealerModelIds = new Set([...DL.DEALER_MODELS, ...DL.DEALER_MARINE_MODELS].map(m => m.id));
const mvrModels = [...MODELS, ...E.models].filter(m => dealerModelIds.has(m.id) && /\bMVR\b|\bRf\b/.test(m.note || "")).map(m => m.id);
ok(!mvrModels.length, "dealer model notes with an MVR price: " + mvrModels.join(", "));
console.log(`  ${PARTS.length + E.parts.length} part notes checked`);

const { renderedDomainHits } = require("./tools/rendered-text");
const renderedDomainHitsFn = renderedDomainHits;

sec("Belts and impellers from catalogue stock (data-bnf.js)");
const bctx = { console };
vm.createContext(bctx);
vm.runInContext(fs.readFileSync("data-bnf.js", "utf8") + "\n;globalThis.__B = BNF;", bctx);
const B = bctx.__B;
const BELTS = B.parts.filter(p => p.vertical === "belts"), IMPS = B.parts.filter(p => p.vertical === "impellers");
const csvRows = (f) => fs.readFileSync(f, "utf8").trim().split("\n").length - 1;
ok(csvRows("src-data/bnf/belts.csv") === 551 && BELTS.length === 551, `Belts lists all 551 belts.csv rows: 550 Office belts + BLT505 re-filed from Other (${BELTS.length})`);
ok(csvRows("src-data/bnf/impellers.csv") === 64 && IMPS.length === 63, `Impellers lists 63 of 64 rows (${IMPS.length})`);
ok(!IMPS.some(p => p.sku === "IMP1080") && !/G1010/.test(JSON.stringify(B.parts)), "IMP1080 (Sherwood G1010 pump) is not listed among impellers");
for (const f of ["src-data/bnf/belts.csv", "src-data/bnf/impellers.csv"])
  ok(!/price|cost/i.test(fs.readFileSync(f, "utf8").split("\n")[0]), `${f} has no price / cost column`);
ok(B.parts.every(p => p.price === null && p.askPrice === true), "every belt and impeller is price:null + askPrice:true");
const bnfPriceKeys = B.parts.filter(p => Object.keys(p).some(k => /price_mvr|price_note|cost|^bin$|^rop$/i.test(k)) ||
  Object.entries(p).some(([k, v]) => /price/i.test(k) && typeof v === "number")).map(p => p.id);
ok(!bnfPriceKeys.length, "no belt / impeller row has a numeric price, price_mvr, cost, bin or rop: " + bnfPriceKeys.slice(0, 10).join(", "));
ok(!/price_mvr|price_note/.test(fs.readFileSync("data-bnf.js", "utf8") + fs.readFileSync("data.js", "utf8") + fs.readFileSync("data-equip.js", "utf8") + app),
   "no price_mvr / price_note anywhere in the shipped data or app.js");
ok(B.parts.every(p => !p.img && !A.IMAGES[p.id] && A.artHTML(p) === ""), "belts and impellers have no photo and render no image area");
ok(B.parts.every(p => !("src" in p) && !p.sources && !p.source_url && !p.catalogue_url), "belts and impellers ship no source or catalogue url");
ok(B.parts.every(p => (p.stock === 1 && !p.orderIn) || (p.stock === 0 && p.orderIn === true)), "availability is a 0/1 flag: In stock or Order in");
ok(BELTS.filter(p => p.orderIn).length === 99 && IMPS.filter(p => p.orderIn).length === 17, "Order in from current Office quantities (99 belts, 17 impellers)");
const avOf = (f, sku) => (fs.readFileSync(f, "utf8").split(/\r?\n/).find(l => l.startsWith(sku + ",")) || "").split(",").pop();
ok(["BLT335", "BLT302", "BLT121"].every(s => BELTS.find(p => p.sku === s).orderIn) && avOf("src-data/bnf/belts.csv", "BLT335") === "indent" &&
   !IMPS.find(p => p.sku === "IMP1020").orderIn && IMPS.find(p => p.sku === "IMP1024").orderIn,
   "stock refreshed from Office: BLT335 / BLT302 / BLT121 now Order in; IMP1020 in stock, IMP1024 Order in");
const bid = new Set(B.parts.map(p => p.id));
ok(bid.size === B.parts.length && !PARTS.some(p => bid.has(p.id)) && !E.parts.some(p => bid.has(p.id)), "belt / impeller ids are unique across the site");
const G = Object.fromEntries(B.groups.map(g => [g.id, g]));
ok(BELTS.every(p => G[p.grp] && G[p.grp].vertical === "belts" && !p.fits.length), "every belt sits in a group and fits no engine");
const grpCount = (id) => BELTS.filter(p => p.grp === id).length;
ok(grpCount("belts-4pk") === 124 && grpCount("belts-6pk") === 127 && grpCount("belts-8pk") === 142 && grpCount("belts-a") === 52 && grpCount("belts-b") === 53 && grpCount("belts-m") === 2,
   "PK by rib count, classical by section: 4PK 124, 6PK 127, 8PK 142, A 52, B 53, M 2");
const lenOf = (p) => +(p.oem.match(/(\d+)$/) || [])[1];
ok(["belts-8pk", "belts-a"].every(g => { const l = BELTS.filter(p => p.grp === g).map(lenOf); return l.every((x, i) => !i || l[i - 1] <= x); }), "belts sort by length within a group");
ok(BELTS.filter(p => p.oem.replace(/\s/g, "") === "5PK890").map(p => p.sku).sort().join() === "BLT044,BLT522", "5PK890 stays two rows (Mitsuboshi BLT044, Mitsusmi BLT522)");
ok(["Mitsuboshi", "Mitsusmi"].every(b => BELTS.some(p => p.brand === b)) && IMPS.every(p => p.brand === "Hengshui"), "product brand shown: Mitsuboshi / Mitsusmi / Hengshui");
const vui = app.match(/const VERTICALS_UI = \[([\s\S]*?)\];/);
ok(vui && /id: "belts"[^}]*bnf: true/.test(vui[1]) && /id: "impellers"[^}]*bnf: true/.test(vui[1]), "VERTICALS_UI has Belts and Impellers chips");
ok(app.includes('"data-bnf.js"') && !html.includes('src="data-bnf.js"'), "data-bnf.js is lazy-loaded by app.js, not by index.html");

// Search: the app's own haystack + term matcher on the shipped rows.
{
  const sctx = { console, VERT_BY_ID: { belts: { name: "Belts" }, impellers: { name: "Impellers" } },
    CAT_BY_ID: Object.fromEntries(B.cats.map(c => [c.id, c])),
    MODEL_BY_ID: Object.fromEntries([...B.groups, ...Object.values(B.models)].map(m => [m.id, m])),
    isEq: (p) => !!p.vertical };
  vm.createContext(sctx);
  const grab = (re, what) => { const m = app.match(re); ok(m, `app.js defines ${what}`); return m ? m[0] : ""; };
  vm.runInContext([grab(/const squash = [^\n]+/, "squash()"), grab(/function eqModelText[\s\S]*?\n}\n/, "eqModelText()"),
    grab(/function bnfHaystack[\s\S]*?\n}\n/, "bnfHaystack()"),
    "let state = { q: '' };", grab(/const qTerms = [^\n]+/, "qTerms()"), grab(/const termsMatch = [\s\S]*?;\n/, "termsMatch()"),
    "globalThis.__S = (q) => { state.q = q; const t = qTerms(); return BNF_PARTS.filter(p => termsMatch(p, t)); };"].join("\n"), sctx);
  sctx.BNF_PARTS = B.parts.map(p => ({ ...p, _h: sctx.bnfHaystack ? sctx.bnfHaystack(p) : "" }));
  vm.runInContext("var BNF_PARTS = globalThis.BNF_PARTS;", sctx);
  const find = (q) => sctx.__S(q).map(p => p.sku);
  ok(find("8PK1440").includes("BLT443") && find("8PK 1440").includes("BLT443") && find("8pk-1440").includes("BLT443"), "search 8PK1440 / 8PK 1440 / 8pk-1440 finds the belt (BLT443)");
  ok(find("1440").includes("BLT443"), "search 1440 finds the 8PK 1440 belt");
  ok(find("5PK890").length === 2, "search 5PK890 finds both brands");
  ok(find("A68").includes("BLT504") && find("B87").includes("BLT518"), "search A68 / B87 find the classical V-belts");
  ok(find("IMP1043").join() === "IMP1043", "search by impeller SKU finds it");
  ok(find("125613-42762").sort().join() === "IMP1002,IMP1043", "search 125613-42762 (Yanmar OEM xref) finds IMP1043 and IMP1002");
  ok(find("3897337").join() === "IMP1036" && find("6593").join() === "IMP1014", "search 3897337 / 6593 (OEM xrefs) find the BNF impeller");
  ok(find("6HYM").sort().join() === "IMP1002,IMP1043", "search 6HYM finds the impellers matched to the Yanmar 6HYM");
}

sec("Plain-language search: power ratings, filler words, plurals");
{
  /* The app's own search code on the shipped engine + belt/impeller rows. */
  const sctx = { console, isEq: (p) => !!p.vertical, bnfText: () => "",
    VERT_BY_ID: Object.fromEntries(E.verticals.map(v => [v.id, v])),
    CAT_BY_ID: Object.fromEntries(E.cats.concat(B.cats).map(c => [c.id, c])),
    MODEL_BY_ID: Object.fromEntries([...E.models, ...B.groups, ...Object.values(B.models)].map(m => [m.id, m])) };
  vm.createContext(sctx);
  const grab = (re, what) => { const m = app.match(re); ok(m, `app.js defines ${what}`); return m ? m[0] : ""; };
  vm.runInContext([grab(/const squash = [^\n]+/, "squash()"), grab(/function eqModelText[\s\S]*?\n}\n/, "eqModelText()"),
    grab(/function eqHaystack[\s\S]*?\n}\n/, "eqHaystack()"), grab(/function bnfHaystack[\s\S]*?\n}\n/, "bnfHaystack()"),
    grab(/const w2ModelHay = [^\n]+/, "w2ModelHay()"),
    grab(/const termsMatch = [\s\S]*?;\n/, "termsMatch()"),
    grab(/\/\* -{10} Plain-language search -{10}[\s\S]*?end plain-language search -{10} \*\//, "the plain-language search block"),
    "var EQ = { loaded: true };",
    "globalThis.__P = { planSearch, searchHits, hpModels, termsMatch, eqHaystack, bnfHaystack, EQ };"].join("\n"), sctx);
  Object.assign(sctx, sctx.__P);
  sctx.EQ.models = E.models; sctx.EQ.fitted = new Set(E.parts.flatMap(p => p.fits));
  const PARTS_ALL = E.parts.map(p => ({ ...p, _h: sctx.eqHaystack(p) }))
    .concat(B.parts.map(p => ({ ...p, _h: sctx.bnfHaystack(p) })));
  const T = (q) => q.trim().toLowerCase().split(/\s+/);
  const lit = (q) => PARTS_ALL.filter(p => sctx.termsMatch(p, T(q)));
  const hits = (q) => sctx.searchHits(PARTS_ALL, T(q));
  const plan = (q) => sctx.planSearch(T(q), sctx.hpModels(), lit(q).length);
  const engines = (q) => { const pl = plan(q); return pl && pl.engines ? pl.engines.map(m => m.id).sort().join() : ""; };
  const fitsOnly = (q, ids) => { const h = hits(q); return h.length > 0 && h.every(p => p.fits.some(id => ids.includes(id))); };
  const named = (p, w) => p.name.toLowerCase().includes(w);

  /* HP / kW normalisation */
  for (const q of ["360hp", "360 hp", "360-hp", "360HP", "360bhp", "360ps", "360 PS"])
    ok(plan(q) && plan(q).hp.join() === "360" && !plan(q).words.length, `"${q}" reads as 360 hp`);
  ok(plan("485kw").kw.join() === "485" && plan("485 kw").kw.join() === "485" && engines("485kw") === "yanmar-6aym-wst", "485 kW finds the Yanmar 6AYM-WST");
  /* filler words and plurals */
  ok(plan("what are the filters for yanmar").words.join(" ") === "filter yanmar", "filler words drop, filters -> filter");
  ok(["filters", "belts", "bearings", "seals", "impellers", "plugs", "pads", "gaskets", "anodes", "pumps"].every(w => plan(w).words.join() === w.slice(0, -1)) &&
     plan("brushes").words.join() === "brush" && plan("o-rings").words.join() === "o-ring", "common plurals match the singular");
  ok(plan("the") === null && plan("what") === null, "a query of only filler words is left as typed");
  ok(plan("6hym") === null && plan("148633-35400") === null && plan("ncp131") === null && plan("25x52x15") === null && plan("8pk1440") === null && plan("a68") === null,
     "part numbers, engine codes, sizes and chassis codes are not reinterpreted");
  ok(plan("8pks") === null || plan("8pks").words.join() === "8pks", "a token with digits is never singularised");
  ok(hits("yanmar filters").length >= lit("yanmar filter").length && lit("yanmar filter").every(p => hits("yanmar filters").includes(p)), "\"yanmar filters\" finds every \"yanmar filter\" part");

  /* the three customer searches */
  ok(engines("360hp yanmar what are the filters") === "yanmar-6cxbm-gt" && hits("360hp yanmar what are the filters").length === 0,
     "\"360hp yanmar what are the filters\" points to the Yanmar 6CXBM-GT (no parts list: ask card, no invented parts)");
  ok(engines("360hp filter") === "yanmar-6cxbm-gt", "\"360hp filter\" points to the Yanmar 6CXBM-GT");
  const f619 = hits("619 filter yanmar");
  ok(engines("619 filter yanmar") === "" && f619.length > 20 && f619.every(p => /yanmar/.test(p._h) && /filter/.test(p._h)) && named(f619[0], "filter"),
     `"619 filter yanmar" (no 619 hp engine) falls back to Yanmar filters, filter names first (${f619.length})`);
  const sm = E.models.find(m => m.id === "yanmar-6cxbm-gt");
  ok(sm && sm.vertical === "marine_diesel" && sm.brand === "Yanmar" && !E.parts.some(p => p.fits.includes(sm.id)), "Yanmar 6CXBM-GT is listed under Marine diesel with no parts (ask for price)");
  /* ratings -> the right engines' parts */
  ok(engines("350hp yanmar") === "yanmar-6ha2m-wht" && fitsOnly("350hp yanmar", ["yanmar-6ha2m-wht"]), "\"350hp yanmar\" lists the 6HA2M-WHT parts");
  ok(engines("405 hp yanmar") === "yanmar-6ha2m-wdt" && fitsOnly("405 hp yanmar", ["yanmar-6ha2m-wdt"]), "\"405 hp yanmar\" lists the 6HA2M-WDT parts");
  ok(engines("659hp") === "yanmar-6aym-wst" && fitsOnly("659hp", ["yanmar-6aym-wst"]), "\"659hp\" lists the 6AYM-WST parts");
  ok(engines("600hp yanmar filter") === "yanmar-6hym-wet" && fitsOnly("600hp yanmar filter", ["yanmar-6hym-wet"]) && named(hits("600hp yanmar filter")[0], "filter"), "\"600hp yanmar filter\" lists 6HYM-WET filters");
  ok(!engines("350hp yanmar").includes("mercury"), "a make in the query keeps other makes' 350 hp engines out");
  const y150 = hits("150hp yamaha filter");
  ok(engines("150hp yamaha filter") === "yamaha-f150-f175-2.7-2.8l" && y150.length > 0 && y150.every(p => p.fits.includes("yamaha-f150-f175-2.7-2.8l") && /filter/.test(p._h)),
     `"150hp yamaha filter" lists the F150 / F175 filters (${y150.length})`);
  ok(engines("160 hp yamaha").includes("yamaha-f150-f175-2.7-2.8l"), "a rating inside a named range (150–175 hp) finds that engine");
  ok(engines("829 yanmar filter") === "yanmar-6aym-wet" && fitsOnly("829 yanmar filter", ["yanmar-6aym-wet"]), "a bare 829 with a make and a part word reads as hp when nothing matches literally (6AYM-WET filters)");
  ok(plan("150 yamaha filter") === null && lit("150 yamaha filter").length > 0, "a bare number that matches literally (\"150 yamaha filter\") is searched as typed");
  ok(engines("999hp yanmar") === "" && hits("999hp") .length === 0, "an hp no engine has finds no engine parts");

  /* literal searches stay as they were, literal matches first */
  for (const q of ["6HYM", "148633-35400", "8PK1440", "125613-42762", "KTA19", "69J-13440-03-00"])
    ok(hits(q).map(p => p.id).join() === lit(q).map(p => p.id).join() && lit(q).length > 0, `"${q}" returns exactly the literal results (${lit(q).length})`);
  ok(hits("148633-35400").length === 1 && hits("148633-35400")[0].oem === "148633-35400", "148633-35400 finds that one filter");
  const oilSeals = hits("show me oil seals"), litSeals = lit("oil seal");
  ok(litSeals.every(p => oilSeals.includes(p)), "\"show me oil seals\" finds every \"oil seal\" result");
}

sec("Catalogue categories (data-bnf.js cv)");
{
  const CV = Object.fromEntries((B.cv || []).map(c => [c.id, c]));
  const WANT = { bearings: 3282, oil_seals: 4699, o_rings: 1982, filters: 1280, mech_seals: 265, lubricants: 86,
    retaining_rings: 83, sealants: 77, tools: 9, other: 5 };
  const FILE = { bearings: "bearings", oil_seals: "oil-seals", o_rings: "o-rings", filters: "filters", mech_seals: "mechanical-seals",
    lubricants: "lubricants", retaining_rings: "retaining-rings", sealants: "sealants", tools: "tools", other: "other" };
  ok(Object.keys(CV).join() === Object.keys(WANT).join(), "ten catalogue blocks in order: " + Object.keys(CV).join(", "));
  for (const [id, n] of Object.entries(WANT))
    ok(CV[id] && CV[id].rows.length === n && csvRows(`src-data/bnf/${FILE[id]}.csv`) === n, `${id}: ${n} items, one per src-data/bnf/${FILE[id]}.csv row (${CV[id] ? CV[id].rows.length : 0})`);
  const total = Object.values(CV).reduce((a, c) => a + c.rows.length, 0) + BELTS.length + IMPS.length;
  ok(total === 12382, `all catalogue items listed once: 11,768 catalogue + 551 belts + 63 impellers = 12,382 (${total})`);

  // Cleanup log: inputs, exclusions, re-files, PO 26-03 merge.
  const CL = JSON.parse(fs.readFileSync("src-data/bnf/cleanup.json", "utf8"));
  ok(CL.inputs.office === 11144 && CL.inputs.po2603 === 1240 && CL.inputs.master === 12384 && CL.inputs.overlapBySku === 11144,
     "inputs: 11,144 Office + 1,240 PO 26-03 (old master 12,384; every Office SKU also in the master, Office row used)");
  ok(CL.inputs.po2603ByCategory["Oil Seal"] === 954 && CL.inputs.po2603ByCategory["O-Ring"] === 267 && CL.inputs.po2603ByCategory.Filter === 19 && Object.keys(CL.inputs.po2603ByCategory).length === 3, "PO 26-03: 954 oil seals, 267 X-rings, 19 filters");
  const allSkus = new Set([...Object.values(CV).flatMap(c => c.rows.map(r => r[0])), ...B.parts.map(p => p.sku)]);
  ok(CL.excluded.map(e => e.sku).sort().join() === "0,OFFICE01" && !allSkus.has("0") && !allSkus.has("OFFICE01"), "Plastic Bag (0) and Office Stationery (OFFICE01) are excluded");
  ok(allSkus.size === 12382, "no SKU is listed twice (" + allSkus.size + ")");
  const where = {};
  for (const c of Object.values(CV)) for (const r of c.rows) where[r[0]] = c.id;
  for (const p of B.parts) where[p.sku] = p.vertical;
  const inCat = (cat, skus) => skus.every(s => where[s] === cat);
  ok(CL.moved.length === 61, `61 re-filed items logged (${CL.moved.length})`);
  ok(inCat("bearings", ["BGC1520", "BGC1521", "BGC1545", "BCC1240", "BCC1753", "BCC1067", "BCC1241", "BCC1754", "BCC1755", "BCC1063", "BGC1528", "BGC1537", "BCC1065"]),
     "bearings filed under Other / Mechanical Seal / Filter are now Bearings (NSK ceramic, BCC1240 …, BCC1065 HC211-32)");
  ok(inCat("sealants", ["PER09101", "PER14600", "PER25218", "PER82190", "PER20545", "PER52345", "PER24105", "PER81182", "PER82180"]),
     "Permatex / Devcon epoxies, glue, hand cleaners and gasket makers are Sealants & adhesives");
  ok(inCat("tools", ["AUT1007", "AUT1008", "AUT1009", "AUT1010", "AUT1011", "AUT1014", "AUT1015", "AUT1012", "AUT1013"]), "filter wrenches and all Mitutoyo calipers are Tools (9)");
  ok(inCat("lubricants", ["AR0004", "BRIT013", "BRIT020", "BRIT029", "PER81950"]), "hydraulic oils filed under Filter, and Ultra Slick assembly lube, are Lubricants");
  ok(inCat("filters", ["FIL2111", "FIL2115", "FIL2116", "FIL2117"]) && inCat("mech_seals", ["MHS021", "MHS044", "MHS045"]) && where.BLT505 === "belts",
     "FIL2111 / FIL2115–2117 → Filters; MHS021, MHS044 / MHS045 (208 seals) → Mechanical seals; BLT505 → Belts");
  ok(inCat("other", ["BGC1751", "SAT5012", "PER85310", "PER85315", "IMP1080"]) && inCat("bearings", ["OSL4774", "OSL4775", "FASB"]),
     "Other & accessories: KM17 lock nut, starter motor, gloves, IMP1080 pump; OSL4774 / OSL4775 / FASB stay Bearings");

  // Stock: PO 26-03 rows are all Order in; flags are 0/1 and match the source rows.
  const csvAll = Object.values(FILE).flatMap(f => require("./tools/bnf-catalogue").parseCSV(fs.readFileSync(`src-data/bnf/${f}.csv`, "utf8")));
  ok(csvAll.filter(r => r.list === "po26-03").length === 1240 && csvAll.filter(r => r.list === "po26-03").every(r => r.availability === "indent"), "all 1,240 PO 26-03 items are Order in");
  const rowBy = Object.fromEntries(Object.values(CV).flatMap(c => c.rows.map(r => [r[0], r])));
  ok(csvAll.every(r => rowBy[r.sku] && rowBy[r.sku][5] === (r.availability === "stock" ? 1 : 0)), "every item's stock flag matches its source row (qty > 0 → In stock)");
  const stockN = Object.values(CV).reduce((a, c) => a + c.rows.filter(r => r[5] === 1).length, 0);
  ok(stockN === 7594, `catalogue: 7,594 in stock, 4,174 order in (${stockN})`);

  // The app's own expansion: price:null + askPrice:true, no photo, ids unique.
  const ectx = { console, CAT_BY_ID: {}, VERT_BY_ID: {} };
  vm.createContext(ectx);
  const grab = (re, what) => { const m = app.match(re); ok(m, `app.js defines ${what}`); return m ? m[0] : ""; };
  vm.runInContext(["const CATV = {};", grab(/function expandCatalogue[\s\S]*?\n}\n/, "expandCatalogue()"), grab(/function catSize[\s\S]*?\n}\n/, "catSize()"),
    "globalThis.__X = expandCatalogue; globalThis.__CATV = CATV;"].join("\n"), ectx);
  const X = ectx.__X(B);
  ok(X.length === 11768, `expandCatalogue gives 11,768 parts (${X.length})`);
  ok(X.every(p => p.price === null && p.askPrice === true && (p.stock === 1 ? !p.orderIn : p.stock === 0 && p.orderIn === true)), "every catalogue item: price null, askPrice true, In stock or Order in");
  ok(X.every(p => !Object.keys(p).some(k => /cost|margin|purchase|qty|location|site|source|edited|img|url/i.test(k) || (k === "price" && p[k] !== null) || (/price/i.test(k) && k !== "price" && k !== "askPrice"))), "no price, cost, quantity, location, source, photo or url field on any item");
  const sealRows = CV.sealants.rows.map(r => r[0].toLowerCase());
  ok(sealRows.length === 77 && sealRows.every(id => A.IMAGES[id] === `img/${id}.webp` && fs.existsSync(`img/${id}.webp`)), "images.js maps all 77 sealant ids to img/<id>.webp and each file exists");
  ok(Object.keys(A.IMAGES).length === 77 && Object.keys(A.IMAGES).every(id => sealRows.includes(id)), "images.js holds exactly the 77 sealant photos");
  ok(X.filter(p => p.vertical !== "sealants").every(p => !p.img && !A.IMAGES[p.id] && A.artHTML(p) === ""), "other catalogue items have no photo and render no image area");
  ok(X.filter(p => p.vertical === "sealants").every(p => /<img src="img\/[a-z0-9]+\.webp"/.test(A.artHTML(p))), "every sealant item renders its photo");
  const xid = new Set(X.map(p => p.id));
  ok(xid.size === X.length && ![...PARTS, ...E.parts, ...B.parts].some(p => xid.has(p.id)), "catalogue ids are unique and never clash with site, belt or impeller ids");
  const xBy = Object.fromEntries(X.map(p => [p.sku, p]));
  ok(xBy.BRG0136.name === "Deep groove ball bearing" && xBy.BRG0136.oem === "6302 2RS" && xBy.BRG0136.size === "15 × 42 × 13 mm" && xBy.BRG0136.e === "Sealed (RS, DDU, LLU)",
     "BRG0136: deep groove ball bearing 6302 2RS, 15 × 42 × 13 mm, sealed");
  ok(xBy.OSL1005.type === "TC double lip" && xBy.OSL1005.size === "10 × 16 × 4 mm" && xBy.OSL5194.type === "PU hydraulic (UN)" && xBy.OSL5194.orderIn,
     "oil seals: OSL1005 TC 10 × 16 × 4 mm; PO 26-03 OSL5194 is a PU hydraulic seal, Order in");
  ok(xBy.ORN1002.type === "BS" && xBy.ORN1002.size === "ID 1.07 × CS 1.27 mm (OD 3.61)" && xBy.ORN2701.e === "FKM (Viton)" && xBy.XRN1064.type === "X-rings",
     "O-rings: BS-002 ID × CS; ORN2701 is FKM; XRN1064 is an X-ring");
  ok(xBy.MHS008.oem === '1 1/2"' && xBy.MHS008.d[0] === 38.1 && xBy.MHS044.oem === "208-35" && xBy.MHS044.d[0] === 35,
     'mechanical seals: Glory 11/2" reads 1 1/2" shaft 38.1 mm (not the list\'s 139.7); MHS044 is seal 208-35 on a 35 mm shaft');
  ok(xBy.RTR0049.type === "Internal (bore)" && xBy.RTR0049.d[0] === 10 && CV.retaining_rings.types.join() === "Internal (bore),External (shaft)", "retaining rings: internal / external, RTW-10 on a 10 mm bore");
  ok(xBy.FIL2366.type === "Fuel" && xBy.FIL2366.orderIn && xBy.FIL1413.alts.includes("LF3610"), "filters: LASEN FIL2366 (PO 26-03) is a fuel filter, Order in; FIL1413 cross-refs include LF3610");
  ok(xBy.PER24210.type === "Threadlockers" && xBy.PER25218.type === "Hand cleaners & car care" && xBy.SGR1001.type === "Grease" && xBy.BRIT031.type === "ATF & transmission",
     "consumables by family: threadlocker, hand cleaner, grease, ATF");
  const tc = (id) => CV[id].types.map(t => `${t} ${CV[id].rows.filter(r => CV[id].types[r[3]] === t).length}`).join(", ");
  console.log("  bearings: " + tc("bearings"));
  console.log("  o-rings: " + tc("o_rings"));

  // Search, filters, size drill-down and paging: the app's own functions.
  const sctx = { console, VERT_BY_ID: Object.fromEntries(Object.keys(WANT).map(id => [id, { name: CV[id].name, unit: CV[id].unit }])),
    CAT_BY_ID: {}, MODEL_BY_ID: {}, isEq: (p) => !!p.vertical, CATV: ectx.__CATV };
  vm.createContext(sctx);
  vm.runInContext([grab(/const squash = [^\n]+/, "squash()"), grab(/function eqModelText[\s\S]*?\n}\n/, "eqModelText()"),
    grab(/function bnfHaystack[\s\S]*?\n}\n/, "bnfHaystack()"), grab(/function dimKeys[\s\S]*?\n}\n/, "dimKeys()"),
    "let state = { q: '', f: {}, fq: '', limit: 60, vertical: 'bearings' }; const PAGE = 60;",
    grab(/const qTerms = [^\n]+/, "qTerms()"), grab(/const termsMatch = [\s\S]*?;\n/, "termsMatch()"),
    grab(/const near = [^\n]+/, "near()"), grab(/function catQuery[\s\S]*?\n}\n/, "catQuery()"), grab(/function sizeHit[\s\S]*?\n}\n/, "sizeHit()"),
    grab(/const FKEYS = [^\n]+/, "FKEYS"), grab(/function catFilter[\s\S]*?\n}\n/, "catFilter()"), grab(/function moreHTML[\s\S]*?\n}\n/, "moreHTML()"),
    "globalThis.__ctx = { state, catFilter, termsMatch, qTerms, moreHTML };"].join("\n"), sctx);
  const S = sctx.__ctx;
  const ALL = X.map(p => ({ ...p, _h: sctx.bnfHaystack(p) }));
  const items = (v) => ALL.filter(p => p.vertical === v);
  const run = (v, f = {}, fq = "") => { S.state.vertical = v; S.state.f = f; S.state.fq = fq; return S.catFilter(items(v)); };
  const find = (q) => { S.state.q = q; const t = S.qTerms(); return ALL.filter(p => S.termsMatch(p, t)).map(p => p.sku); };
  const expect = (v, pred) => items(v).filter(pred).length;
  ok(run("bearings", { d1: "25" }).length === expect("bearings", p => p.d[0] === 25) && run("bearings", { d1: "25" }).length === 193, "Bearings › bore 25 mm: 193 bearings");
  ok(run("bearings", { d1: "25", d2: "52", d3: "15" }).every(p => p.d.join() === "25,52,15") && run("bearings", { d1: "25", d2: "52", d3: "15" }).length === expect("bearings", p => p.d.join() === "25,52,15"),
     "bore × OD × width drill-down 25 / 52 / 15 lists exactly the 25 × 52 × 15 bearings");
  ok(run("bearings", {}, "25x52x15").length === expect("bearings", p => p.d.join() === "25,52,15"), "typing 25x52x15 filters by size the same way");
  ok(run("bearings", { t: "Deep groove ball", e: "Sealed (RS, DDU, LLU)", b: "SKF" }).every(p => p.type === "Deep groove ball" && p.brand === "SKF" && p.e.startsWith("Sealed")), "type + seal + brand filters combine");
  ok(run("bearings", { stock: true }).length === 2134 && run("bearings", { stock: true }).every(p => p.stock === 1), "In stock only: 2,134 bearings");
  ok(run("bearings", {}, "6204 2rs").length > 0 && run("bearings", {}, "6204 2rs").every(p => /6204/.test(p.oem) && /2RS/i.test(p.oem)), "in-category text: 6204 2rs");
  ok(run("oil_seals", {}, "35x72x10").map(p => p.sku).length >= 1 && run("oil_seals", {}, "35x72x10").every(p => p.d.join() === "35,72,10"), "Oil seals: 35x72x10 finds only 35 × 72 × 10 seals");
  ok(run("oil_seals", { d1: "35", d2: "72" }).every(p => p.d[0] === 35 && p.d[1] === 72) && run("oil_seals", { d1: "35", d2: "72" }).length === expect("oil_seals", p => p.d[0] === 35 && p.d[1] === 72),
     "Oil seals: ID 35 › OD 72 drill-down");
  ok(run("o_rings", {}, "17x1.2").map(p => p.sku).includes("ORN2261") && run("o_rings", {}, "17x1.2").every(p => p.d[0] === 17 && (p.d[2] === 1.2 || p.d[1] === 1.2)), "O-rings: 17x1.2 matches ID 17 × CS 1.2 (ORN2261)");
  ok(run("o_rings", { e: "FKM (Viton)" }).length === expect("o_rings", p => p.e === "FKM (Viton)") && run("o_rings", { t: "X-rings" }).length === 267, "O-rings: FKM filter; X-rings 267");
  ok(run("retaining_rings", { t: "Internal (bore)" }).length === 39 && run("retaining_rings", { t: "External (shaft)", d1: "20" }).every(p => p.oem === "STW-20"), "Retaining rings: 39 internal; external 20 mm is STW-20");
  ok(run("mech_seals", { d1: "20" }).length > 0 && run("mech_seals", { d1: "20" }).every(p => p.d[0] === 20), "Mechanical seals: shaft 20 mm");
  ok(run("filters", { t: "Oil" }, "lf3349").length > 0, "Filters: oil + LF3349 (cross-reference) finds a filter");
  ok(find("6204").filter(s => where[s] === "bearings").length >= 20 && find("BRG0136").join() === "BRG0136", "global search: 6204 finds the bearings; a stock no. finds one item");
  ok(find("35x72x10").length >= 1 && find("BS-112").some(s => where[s] === "o_rings") && find("1R-0762").some(s => where[s] === "filters"), "global search: 35x72x10, BS-112, 1R-0762");
  ok(/Show more/.test(S.moreHTML(3222)) && !/\d/.test(S.moreHTML(3222).replace(/<[^>]*>/g, "")) && S.moreHTML(0) === "" && /Show more/.test(S.moreHTML(5)), "paging: plain Show more with no counts, nothing when all are shown");
  ok(/r\.slice\(0, state\.limit\)/.test(app) && /const PAGE = 60;/.test(app), "a paged list renders PAGE (60) cards at a time");
}

sec("No catalogue price anywhere (tracked files and dist)");
{
  const { execSync } = require("child_process");
  const tracked = execSync("git ls-files src-data/bnf data-bnf.js tools/prep-bnf-src.js tools/bnf-catalogue.js tools/build-bnf.js", { encoding: "utf8" }).trim().split("\n")
    .concat(["data-bnf.js", ...fs.readdirSync("src-data/bnf").map(f => "src-data/bnf/" + f)]).filter((f, i, a) => a.indexOf(f) === i && fs.existsSync(f));
  for (const f of tracked.filter(f => f.endsWith(".csv")))
    ok(!/price|cost|margin|purchase|qty|quantity|location|\bsite\b|source|edited/i.test(fs.readFileSync(f, "utf8").split(/\r?\n/)[0]), `${f}: header has no price / cost / margin / qty / internal column`);
  const bnfText = fs.readFileSync("data-bnf.js", "utf8") + fs.readFileSync("src-data/bnf/cleanup.json", "utf8") +
    tracked.filter(f => f.startsWith("src-data/bnf/")).map(f => fs.readFileSync(f, "utf8")).join("\n");
  ok(!/"(price|cost|margin|purchase|sale_price|price_mvr|cost_price|qty|qty_on_hand)[a-z_]*"\s*:\s*-?\d/i.test(bnfText), "no numeric price / cost / margin / qty key in the BNF data");
  ok(!/\b(MVR|USD)\s*\d|\bRf\.?\s*\d+\.\d\d\b/.test(bnfText), "no MVR / USD amount in data-bnf.js or src-data/bnf");
  ok(!/Sale Price|Cost Price|Margin %|Last Purchase|Purchase History|Qty On Hand|Last Edited|Edited By/.test(bnfText), "no price, quantity or internal column name in data-bnf.js or src-data/bnf");
  if (fs.existsSync("dist/avas-parts.html")) {
    const dist = fs.readFileSync("dist/avas-parts.html", "utf8");
    const i = dist.indexOf("var BNF="), j = dist.indexOf(";\n", i);
    const seg = i >= 0 ? dist.slice(i, j) : "";
    ok(seg.length > 500000 && !/"price"\s*:\s*\d|price_|"cost"|"margin"|\b(MVR|USD)\s*\d/.test(seg), "dist: the inlined BNF data has no price field and no currency amount");
    ok(!/Sale Price|Cost Price|Margin %|Purchase History|Qty On Hand/i.test(dist), "dist: no price or quantity column name");
  }
}
sec("Diving: FKM O-rings from catalogue stock (data-dive.js)");
{
  const dctx = { console };
  vm.createContext(dctx);
  const diveSrc = fs.readFileSync("data-dive.js", "utf8");
  vm.runInContext(diveSrc + "\n;globalThis.__V = DIVE;", dctx);
  const V = dctx.__V, DP = V.parts;
  const WANT = ["ORN2708", "ORN2706", "ORN2700", "ORN2703", "ORN2702", "ORN2698", "ORN2699", "ORN2697", "ORN2696", "ORN2695", "ORN2694", "ORN2692"];
  ok(DP.length === 12 && DP.map(p => p.sku).sort().join() === [...WANT].sort().join(), `Diving lists exactly the 12 README SKUs (${DP.map(p => p.sku).join(", ")})`);
  ok(DP.every(p => p.vertical === "diving" && p.id === p.sku.toLowerCase()), "ids are the lowercase SKU, vertical diving");
  ok(DP.every(p => p.price === null && p.askPrice === true), "every dive O-ring is price:null + askPrice:true");
  ok(!DP.some(p => Object.keys(p).some(k => /price_mvr|price_note|cost|^bin$|^rop$/i.test(k)) ||
    Object.entries(p).some(([k, v]) => /price/i.test(k) && typeof v === "number")), "no dive row has a numeric price, price_mvr, cost, bin or rop");
  ok(!/price_mvr|price_note|"cost"|"bin"|"rop"/.test(diveSrc), "data-dive.js has no price_mvr / price_note / cost / bin / rop");
  ok(DP.every(p => !p.img && !A.IMAGES[p.id] && A.artHTML(p) === ""), "dive O-rings have no photo and render no image area");
  ok(DP.every(p => !("src" in p) && !p.sources && !p.source_url && !p.catalogue_url && !/https?:|www\./i.test(JSON.stringify(p))), "dive O-rings ship no source or outside url");
  ok(DP.every(p => p.stock === 0 && p.orderIn === true), "all 12 are BNF indent → Order in (stock 0, orderIn)");
  ok(DP.every(p => p.brand === "NQK" && p.material === "FKM (Viton)" && /^FKM O-ring AS568-\d{3}$/.test(p.name)), "brand NQK, material FKM, name FKM O-ring AS568-NNN");
  ok(DP.every(p => /^\d+\.\d\d × \d+\.\d\d mm \(ID × CS\)$/.test(p.size) && /^AS568-\d{3}$/.test(p.oem)), "every card shows the AS568 dash and ID × CS in mm");
  const byS = Object.fromEntries(DP.map(p => [p.sku, p]));
  ok(byS.ORN2700.oem === "AS568-014" && byS.ORN2700.size === "12.42 × 1.78 mm (ID × CS)" && /Yoke/.test(byS.ORN2700.use), "ORN2700 is AS568-014, 12.42 × 1.78, yoke face");
  ok(byS.ORN2708.oem === "AS568-214" && byS.ORN2706.oem === "AS568-116" && /Tank neck/.test(byS.ORN2708.use), "tank neck: AS568-214 (ORN2708), AS568-116 (ORN2706)");
  ok(V.groups.map(g => g.name).join("|") === "Tank neck|DIN and yoke valve face|Port plugs and hose ends|Inflator and hose ends", "groups in order: Tank neck, valve face, port plugs, inflator");
  const inG = (id) => DP.filter(p => p.grp === id).map(p => p.oem).join();
  ok(inG("dive-tank-neck") === "AS568-116,AS568-214" && inG("dive-valve-face") === "AS568-014,AS568-015,AS568-111,AS568-112" &&
     inG("dive-ports-hoses") === "AS568-010,AS568-011,AS568-012,AS568-013" && inG("dive-inflator-hoses") === "AS568-006,AS568-008",
     "each group lists its O-rings by dash number");
  const EXCL = ["ORN1757", "ORN2693", "ORN2705", "ORN2707", "ORN2709", "ORN2711", "ORN2701", "ORN2704", "ORN2691", "ORN2713", "ORN2714"];
  ok(!DP.some(p => EXCL.includes(p.sku)) && !EXCL.some(s => diveSrc.includes(s)), "the excluded FKM rows (AS-007, AS-016/019/022/024, 2×12, 2×14, 1.78×06.75, 4X95, 3.5X95) are not listed");
  const NBR = ["ORN2710", "ORN2712", "ORN1772", "ORN1059", "ORN1241"];
  ok(!NBR.some(s => diveSrc.includes(s)) && !/BS-023|BS-025|AS-110|BS-110|BS-906|AS568-110|AS568-906|AS-003|BS-003/.test(diveSrc),
     "no NBR ring (BS-023, BS-025, AS-110, BS-110, BS-906, AS-003) and no card for AS568-110 / -906");
  const { parseCSV } = require("./tools/bnf-csv");
  const csv = parseCSV(fs.readFileSync("src-data/dive/fkm-orings.csv", "utf8"));
  ok(csv.length === 23 && !/price|cost|mvr/i.test(fs.readFileSync("src-data/dive/fkm-orings.csv", "utf8").split("\n")[0]), "src-data/dive/fkm-orings.csv: 23 FKM rows, no price column");
  ok(DP.every(p => { const r = csv.find(x => x.sku === p.sku); return r && [r.name, r.part_number, r.type, r.description].some(t => /\bFKM\b/.test(t)); }),
     "every listed row says FKM in its name, number, type or description");
  let refused = false;
  try { parseCSV("sku,part_number,price_mvr\nORN2700,AS-014 FKM,12\n"); } catch (e) { refused = /refusing to build/.test(e.message); }
  ok(refused, "the builder's CSV reader refuses a price column");
  const before = diveSrc;
  require("child_process").execFileSync("node", ["tools/build-dive.js"], { stdio: "ignore" });
  ok(fs.readFileSync("data-dive.js", "utf8") === before, "tools/build-dive.js reproduces data-dive.js byte for byte");
  ok(!/Genesis|Sherwood|Scubapro|Aqualung|Apeks|Mares|Cressi|MDE/i.test(JSON.stringify(V)), "no outside dive-gear brand in the dive copy");

  const vui = app.match(/const VERTICALS_UI = \[([\s\S]*?)\];/);
  ok(vui && /id: "diving"[^}]*dive: true/.test(vui[1]), "VERTICALS_UI has a Diving chip");
  ok(app.includes('"data-dive.js"') && !html.includes('src="data-dive.js"') && /const loadAll = [^\n]*loadDive\(\)/.test(app),
     "data-dive.js is lazy-loaded by app.js and part of loadAll() (home search finds it)");
  const safety = (app.match(/const DIVE_SAFETY = ([\s\S]*?);\n/) || [])[1] || "";
  ok(/certified technician/.test(safety) && /life-support/.test(safety) && /Regulators, first and second stages, BCD inflators/.test(safety) &&
     /tank neck, valve face, port plugs, hose and inflator ends/.test(safety) && /service kit/.test(safety) && /ask us/.test(safety),
     "the Diving safety note says: technician for life-support parts; O-rings only; ask us");
  ok(/id="diveNote"/.test(html) && /\$\("#diveNote"\)/.test(app), "the safety note has its place in the Diving section hero");

  const sctx = { console, VERT_BY_ID: { diving: { name: "Diving" } },
    CAT_BY_ID: Object.fromEntries(V.cats.map(c => [c.id, c])),
    MODEL_BY_ID: Object.fromEntries(V.groups.map(m => [m.id, m])), isEq: (p) => !!p.vertical };
  vm.createContext(sctx);
  const grab = (re) => (app.match(re) || [""])[0];
  vm.runInContext([grab(/const squash = [^\n]+/), grab(/function eqModelText[\s\S]*?\n}\n/), grab(/function bnfHaystack[\s\S]*?\n}\n/),
    "let state = { q: '' };", grab(/const qTerms = [^\n]+/), grab(/const termsMatch = [\s\S]*?;\n/),
    "globalThis.__S = (q) => { state.q = q; const t = qTerms(); return DIVE_PARTS.filter(p => termsMatch(p, t)); };"].join("\n"), sctx);
  sctx.DIVE_PARTS = DP.map(p => ({ ...p, _h: sctx.bnfHaystack(p) }));
  vm.runInContext("var DIVE_PARTS = globalThis.DIVE_PARTS;", sctx);
  const find = (q) => sctx.__S(q).map(p => p.sku).sort().join();
  for (const q of ["AS-014", "AS014", "as568-014", "014", "12.42", "12.42x1.78", "12.42 x 1.78", "ORN2700", "yoke"])
    ok(find(q) === "ORN2700", `search "${q}" finds the yoke face O-ring ORN2700 only (${find(q)})`);
  ok(find("DIN") === "ORN2698,ORN2702", `search "DIN" finds the two DIN face O-rings (${find("DIN")})`);
  ok(find("tank neck") === "ORN2706,ORN2708", `search "tank neck" finds the two tank neck O-rings (${find("tank neck")})`);
  ok(find("inflator").split(",").length === 2 && find("FKM").split(",").length === 12, "search inflator / FKM find their cards");
}

sec("Impeller cross-reference matcher (tools/match-impeller-xref.js)");
const MX = require("./tools/match-impeller-xref");
const mx = (xref, oem) => MX.matchImpellers([{ sku: "T", pn: "", xref }], [{ id: "p", oem, alts: [] }]).length === 1;
ok(mx("8200-01, 125613-42762, 500115", "125613-42762"), "125613-42762 ↔ 125613-42762");
ok(mx("7600-01K, 3802444, 3897337, 3916852", "389733700"), "Cummins 3897337 ↔ 389733700 (trailing 00)");
ok(mx("7608-01K, 27000, 27000K, 3974456", "397445600"), "Cummins 3974456 ↔ 397445600 (trailing 00)");
ok(!mx("Mercury, Mariner, Mercruiser Bravo I, II, III", "MERCURY") && MX.keys("MERCURY").length === 0, "brand word MERCURY never matches");
ok(!mx("7054-01, 6593, 8514", "6593") && MX.keys("6593").length === 0, "short number 6593 never matches");
ok(!mx("7054, 3897337", "7054-01") && !mx("3897337", "38973371") && !mx("3897337", "13897337"), "no substring matches (7054 vs 7054-01, 3897337 vs 38973371)");
ok(!mx("3897330", "389733") && !mx("8973370", "89733700") , "trailing 00 only folds on long all-digit numbers");
ok(MX.tokens("Detroit Diesel P, N: 5196168, ohn Deere DZ108622, GLM: 89700").join() === "5196168,DZ108622",
   "labels and brand words are stripped; short numbers dropped");
ok(JSON.stringify(B.links.m01249) === JSON.stringify(["IMP1043", "IMP1002"]), "Yanmar 125613-42762 (m01249) links to IMP1043 and IMP1002");
ok(JSON.stringify(B.links.m00020) === JSON.stringify(["IMP1036"]), "Cummins QSL WP repair kit m00020 links to IMP1036");
ok(JSON.stringify(B.links.m00005) === JSON.stringify(["IMP1037"]), "Cummins QSB WP repair kit m00005 links to IMP1037");
ok(Object.keys(B.links).every(id => E.parts.some(p => p.id === id) || PARTS.some(p => p.id === id)), "every link names a site part");
const impBy = Object.fromEntries(IMPS.map(p => [p.sku, p]));
ok(impBy.IMP1043.fits.join() === "yanmar-6hym-wet" && impBy.IMP1002.fits.join() === "yanmar-6hym-wet", "IMP1043 / IMP1002 fitment chips: Yanmar 6HYM");
ok(impBy.IMP1036.fits.join() === "cummins-marine-qsl" && impBy.IMP1037.fits.sort().join() === "cummins-marine-qsb5-9,cummins-marine-qsb6-7", "IMP1036 → Cummins QSL; IMP1037 → Cummins QSB5.9 / QSB6.7");
ok(JSON.stringify(B.links.zp0179) === JSON.stringify(["IMP1048"]) && JSON.stringify(B.links.zp0183) === JSON.stringify(["IMP1047"]),
   "Caterpillar sea water impellers 296-8388 (zp0179) / 282-0683 (zp0183) link to IMP1048 / IMP1047 by xref");
ok(impBy.IMP1048.fits.sort().join() === "caterpillar-c12-marine,caterpillar-c18-marine" && impBy.IMP1047.fits.join() === "caterpillar-c18-marine",
   "IMP1048 → Caterpillar C12 / C18; IMP1047 → Caterpillar C18");
ok(JSON.stringify(B.links.md0218) === JSON.stringify(["IMP1008"]) && impBy.IMP1008.fits.join() === "yanmar-sb12", "Yanmar SB12 impeller 104211-42071 (md0218) links to IMP1008");
ok(IMPS.filter(p => p.fits.length).length === 7 && IMPS.filter(p => !p.fits.length).every(p => !p.xparts), "only matched impellers carry engines (no invented fitment)");
ok(app.includes("?v=impellers&amp;q=") && !/href="https?:[^"]*imp/i.test(app), "the impeller tag links inside the site only");

sec("Stock tags: 22 ported from preview-catalogue + 2 bike + 25 Heavy machinery + 8 RTI 12438 + 3 engine-range");
const TAGS = JSON.parse(fs.readFileSync("src-data/bnf/bnf-tags.json", "utf8"));
const EQ_TAG_IDS = ["m00003", "m00014", "m00023", "m01279", "m01280", "m01300", "m01309", "m01310", "m01314", "m01316", "m01318",
  "m01320", "m01321", "m01325", "m01327", "m01329", "m01331", "m01332", "m01333", "m01334", "m01336", "m01339"];

/* RTI 12438 small Yanmar filters and V-belts. */
const RTI_TAG_IDS = ["m01199", "md0203", "md0225", "md0217", "md0206", "m01165", "mr2145", "mr1053"];
/* Heavy machinery (bnf-matches.csv): new parts plus 5 existing Cat 320D parts the 336D shares. */
const MACH_TAG_IDS = ["m01282", "hm113", "hm115", "hm063", "hm060", "hm114", "hm082", "m01281", "hm083", "m01304", "hm065",
  "m01302", "hm074", "m01283", "hm096", "hm101", "hm003", "hm040", "hm026", "hm002", "hm030", "hm031", "hm004", "hm051", "hm052"];
/* Engine-range filters from the zero-parts rows (zp ids). */
const ZP_TAG_IDS = ["zp0084", "zp0177", "zp0178"];
const ALL_TAG_IDS = [...EQ_TAG_IDS, ...RTI_TAG_IDS, ...MACH_TAG_IDS, ...ZP_TAG_IDS];
/* Appliance tags (ap####) are checked in the Appliances & tools section. */
const portedEq = TAGS.equipment.filter(t => !/^ap\d{4}$/.test(t.id));
ok(portedEq.map(t => t.id).join() === ALL_TAG_IDS.join() && TAGS.bike.map(t => t.id).join() === "n0117,n0568,d0235",
   "src-data/bnf/bnf-tags.json holds the 22 ported + 8 RTI + 25 Heavy machinery + 3 engine-range equipment tags and 3 bike tags");
const eqTagged = E.parts.filter(p => p.bnf && p.vertical !== "appliances").map(p => p.id).sort();
ok(eqTagged.join() === [...ALL_TAG_IDS].sort().join(), `the 58 equipment filters and belts carry a bnf tag (${eqTagged.length})`);
ok(E.parts.filter(p => p.bnf && p.vertical !== "appliances").every(p => ["filter_exact", "filter_equiv", "belt_exact"].includes(p.bnf.kind) && p.bnf.sku && p.bnf.pn && typeof p.bnf.brand === "string" &&
   p.bnf.matches.length && p.bnf.matches[0].sku === p.bnf.sku), "equipment tags: filter_exact / filter_equiv / belt_exact with SKU, brand, number; first match is the headline");
ok(RTI_TAG_IDS.every(id => ["filter_exact", "belt_exact"].includes(E.parts.find(p => p.id === id).bnf.kind) && E.parts.find(p => p.id === id).bnf.brand), "the 8 RTI tags: filter_exact / belt_exact with a brand");
ok(EQ_TAG_IDS.every(id => E.parts.find(p => p.id === id).bnf.kind === "filter_exact"), "the 22 ported tags are unchanged (filter_exact)");
const tagBy = Object.fromEntries(E.parts.filter(p => p.bnf).map(p => [p.oem, p.bnf]));
ok(tagBy["1R-0762"].kind === "filter_exact" && tagBy["1R-0762"].sku === "FIL1405" && tagBy["1R-1808"].kind === "filter_exact" && tagBy["1R-1808"].sku === "FIL2103",
   "a BNF row whose own number is the part number is filter_exact (1R-0762 → FIL1405, 1R-1808 → FIL2103)");
ok(tagBy["326-1644"].kind === "filter_equiv" && tagBy["326-1644"].matches.length === 3, "a cross-referenced row is filter_equiv (326-1644: 3 items)");
ok(tagBy["093-7521"].matches.every(m => m.sku !== "FIL1235"), "093-7521 skips FIL1235 (its number \"LFD\" is only a series code)");
/* FIL2164 (OSK A-N15068, Ø271 x 530 H x 148 ID mm) is the primary (outer) air filter 453-5509, not the secondary 471-6955. */
ok(E.parts.filter(p => p.bnf && JSON.stringify(p.bnf).includes("FIL2164")).map(p => p.oem).join() === "453-5509" && !tagBy["471-6955"],
   "FIL2164 tags only the primary air filter 453-5509; the secondary 471-6955 has no BNF tag");
ok(tagBy["1R-1807"].sku === "FIL1407" && tagBy["1R-1807"].matches.length === 1, "the existing 320D tag on 1R-1807 (now also 950H) stays as it was");
const tagOf = (id) => { const p = E.parts.find(x => x.id === id); return p && p.bnf ? p.oem + " " + p.bnf.matches.map(m => `${m.sku}|${m.brand}|${m.pn}|${m.avail}`).join(" ") : ""; };
ok(tagOf("zp0084") === "15412-93J10 FIL2242|OSK|15412-93J10|indent", "Suzuki DF250AP / DF325A fuel filter 15412-93J10 → FIL2242");
ok(tagOf("zp0178") === "1R-0749 FIL1402|CATERPILLAR|1R-0749|indent FIL1367|SURE|SFF 0712|stock", "Caterpillar fuel filter 1R-0749 → FIL1402, FIL1367 (not the FIL1609 oil filter)");
ok(tagOf("zp0177") === "1R-1808 FIL2103|LASEN|1R-1808|indent FIL1381|SUREFILTER|SFO 4005|stock", "Caterpillar oil filter 1R-1808 → FIL2103, FIL1381");
ok(!/FIL2243|FIL2244|FIL1609/.test(JSON.stringify(TAGS)), "no tag on FIL2243 / FIL2244 / FIL1609 (not exact matches)");
const bikeTagged = PARTS.filter(p => p.bnf).map(p => p.id).sort();
ok(bikeTagged.join() === "d0235,n0117,n0568" && ["n0117", "n0568"].every(id => PARTS.find(p => p.id === id).bnf.kind === "bearing_confirmed" && PARTS.find(p => p.id === id).bnf.matches.length),
   "the 2 bike bearings (n0117, n0568) carry their bearing tags");
const gnOil = PARTS.find(p => p.id === "d0235");
ok(gnOil.oem === "16510-05240" && gnOil.bnf.kind === "filter_exact" && gnOil.bnf.sku === "FIL1598" && gnOil.bnf.avail === "low", "GN125 oil filter 16510-05240 carries FIL1598 (low)");
const eTag = (oem) => (E.parts.find(p => p.oem === oem && p.vertical === "marine_diesel") || {}).bnf || {};
ok(eTag("41650-502330").sku === "FIL1137" && eTag("123240-55750").sku === "FIL1142" && eTag("127695-35150").sku === "FIL1259" &&
   eTag("104500-55710").sku === "FIL1551" && eTag("104500-55710").matches.some(m => m.sku === "FIL1992" && m.avail === "indent") &&
   eTag("25132-004300").sku === "BLT078" && eTag("25132-004000").sku === "BLT075" && eTag("25132-004000").avail === "indent",
   "Yanmar filters and V-belts carry their catalogue SKUs");
const e2 = (oem) => E.parts.find(p => p.oem === oem && p.vertical === "marine_diesel") || {};
ok(e2("42430-550060").bnf.sku === "FIL1367" && e2("42430-550060").bnf.brand === "SURE" && e2("120324-55760").bnf.sku === "FIL1200" && e2("120324-55760").bnf.avail === "indent" &&
   ["yanmar-4ch", "yanmar-2t"].every(m => e2("120324-55760").fits.includes(m)), "2T fuel element 42430-550060 → FIL1367; element 120324-55760 (4CH, 2T) → FIL1200");
const tagJSON = JSON.stringify([...E.parts, ...PARTS].filter(p => p.bnf).map(p => p.bnf));
ok(!/price|cost|mvr/i.test(tagJSON), "no ported tag carries a price");
ok(!PARTS.some(p => /^h3[45]\d\d$/.test(p.id)), "the 27 Honda fiche-only tags (h3442–h3522) are not imported");
ok(/function refsHTML/.test(app) && /function bnfSummary/.test(app) && /bnfText\(p\.bnf\)/.test(app), "app.js renders and searches BNF tags (refsHTML / bnfSummary / haystack)");

sec("Zero-parts rows: 47 of the 51 engine-range models (src-data/data-zero-parts.js)");
{
  /* 51 = 50 + Yanmar 6CXBM-GT (360 hp, ask for price, no parts list) */
  ok(rangeIds.size === 51 && zpFits.size === 47 && [...zpFits].every(id => rangeIds.has(id)) && ZP.length === 186 && ZP.reduce((a, r) => a + r.fits.length, 0) === 316,
     `51 range models, 47 of them with zero-parts rows: 186 rows, 316 fits (${rangeIds.size}, ${zpFits.size}, ${ZP.length})`);
  const noParts = [...rangeIds].filter(id => !fitCount[id]);
  ok(noParts.sort().join() === "yanmar-2sm,yanmar-2te,yanmar-3sm,yanmar-6cxbm-gt" && noParts.every(id => !zpFits.has(id)),
     "every engine-range model with zero-parts rows has parts; only Yanmar 2SM / 2TE / 3SM / 6CXBM-GT (no published list, no rows) stay empty: " + noParts.join(", "));
  ok(ZP.every(r => E.parts.some(p => p.oem === r.oem && r.fits.every(f => p.fits.includes(f)))), "every zero-parts row and fit reaches the catalogue");
  const zpParts = E.parts.filter(isZp);
  ok(zpParts.length > 0 && zpParts.every(p => p.price === null && p.askPrice === true && p.tier === "genuine-unverified"),
     `every zero-parts part is ask-for-price and to be verified (${zpParts.length})`);
  ok(zpParts.every(p => Array.isArray(p.src) && !p.src.length && !("stock" in p) && !("cost" in p) && !("bin" in p) && !("rop" in p) && !p.catalogue_url),
     "zero-parts parts ship no source, stock, cost, bin or re-order point");
  ok(zpParts.every(p => p.fits.every(f => rangeIds.has(f))), "zero-parts parts fit only engine-range models");
  const merged = E.parts.filter(p => !isZp(p) && p.fits.some(f => zpFits.has(f) && rangeIds.has(f)));
  ok(merged.every(p => p.tier === "genuine" || p.tier === "genuine-unverified") && merged.every(p => /fit added for [^;]*: verify by engine serial/.test(p.note)),
     `existing parts that picked up a range model keep their tier and say the fit is to be verified (${merged.length})`);
  const mergedFits = ZP.flatMap(r => r.fits.map(f => ({ f, p: E.parts.find(p => p.oem === r.oem && p.fits.includes(f)) }))).filter(x => x.p && !isZp(x.p));
  ok(mergedFits.length > 0 && mergedFits.every(x => Array.isArray(x.p.verifyFits) && x.p.verifyFits.includes(x.f)),
     `every zero-parts fit merged into an existing part is listed in its verifyFits (${mergedFits.length} fits)`);
  const vfParts = E.parts.filter(p => "verifyFits" in p);
  ok(vfParts.every(p => !isZp(p) && p.verifyFits.length && p.verifyFits.every((f, i, a) => p.fits.includes(f) && (rangeIds.has(f) || p.vertical === "machinery") && (!i || a[i - 1] < f))),
     `verifyFits is sorted, unique, on existing parts only, and lists only models the part fits: range models, or machines for merged machinery numbers (${vfParts.length} parts)`);
  ok(E.models.filter(m => rangeIds.has(m.id)).every(m => !m.catalogue_url && !m.note && !m.src && !m.sources), "engine-range models ship no catalogue link or note");
  console.log(`  ${zpParts.length} new parts (verify), ${merged.length} existing parts with added fits`);
}

sec("Rendered-text guard still bites");
{
  const os = require("os"), path = require("path");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "avas-rt-"));
  for (const f of ["data.js", "data-equip.js", "data-bnf.js", "app.js", "index.html"]) fs.copyFileSync(f, path.join(tmp, f));
  const bsrc = fs.readFileSync("data-bnf.js", "utf8").replace('"name":"Flexible impeller"', '"name":"Flexible impeller see bnfplus.com"');
  fs.writeFileSync(path.join(tmp, "data-bnf.js"), bsrc);
  const hitsBad = renderedDomainHitsFn(tmp);
  ok(hitsBad.some(h => /data-bnf\.js/.test(h.where) && h.found.some(f => /bnfplus\.com/i.test(f))), "a forbidden domain in a belt / impeller name is caught");
  fs.copyFileSync("data-bnf.js", path.join(tmp, "data-bnf.js"));
  const esrc = fs.readFileSync("data-equip.js", "utf8").replace('"note":"FIG 29 cooling pumpsea water"', '"note":"FIG 29 cooling pumpsea water, see bnf.plus"');
  fs.writeFileSync(path.join(tmp, "data-equip.js"), esrc);
  ok(esrc.includes("bnf.plus") && renderedDomainHitsFn(tmp).some(h => h.found.some(f => /bnf\.plus/i.test(f))), "a forbidden domain in an engine part note is caught");
  fs.copyFileSync("data-equip.js", path.join(tmp, "data-equip.js"));
  fs.copyFileSync("data-dive.js", path.join(tmp, "data-dive.js"));
  ok(!renderedDomainHitsFn(tmp).length, "the copied tree (with data-dive.js) is clean");
  const dsrc = fs.readFileSync("data-dive.js", "utf8").replace('"use":"Yoke (K-valve) face O-ring"', '"use":"Yoke (K-valve) face O-ring, see bnfplus.com"');
  fs.writeFileSync(path.join(tmp, "data-dive.js"), dsrc);
  ok(dsrc.includes("bnfplus.com") && renderedDomainHitsFn(tmp).some(h => /data-dive\.js/.test(h.where) && h.found.some(f => /bnfplus\.com/i.test(f))), "a forbidden domain in a dive O-ring note is caught");
  /* build.js refuses to bundle that tree */
  for (const f of ["build.js", "styles.css", "art.js", "images.js"]) fs.copyFileSync(f, path.join(tmp, f));
  fs.mkdirSync(path.join(tmp, "fonts"));
  fs.copyFileSync("fonts/MvSuruhee-Bold.ttf", path.join(tmp, "fonts", "MvSuruhee-Bold.ttf"));
  fs.mkdirSync(path.join(tmp, "tools"));
  for (const f of fs.readdirSync("tools")) fs.copyFileSync(path.join("tools", f), path.join(tmp, "tools", f));
  const run = require("child_process").spawnSync("node", ["build.js"], { cwd: tmp, encoding: "utf8" });
  ok(run.status !== 0 && /outside site/.test(run.stderr) && /data-dive\.js/.test(run.stderr), "build.js fails when a dive note names an outside site");
  fs.copyFileSync("data-dive.js", path.join(tmp, "data-dive.js"));
  const run2 = require("child_process").spawnSync("node", ["build.js"], { cwd: tmp, encoding: "utf8" });
  ok(run2.status === 0, "build.js passes on the clean copy" + (run2.status ? ": " + run2.stderr : ""));
  fs.rmSync(tmp, { recursive: true, force: true });
}

sec("RTI 12438 Wave 2 vehicles (data-wave2.js)");
{
  const wsrc = fs.readFileSync("data-wave2.js", "utf8");
  const wctx = { console };
  vm.createContext(wctx);
  vm.runInContext(wsrc + "\n;globalThis.__W = WAVE2;", wctx);
  const W = wctx.__W, WP = W.parts, WM = W.models;
  const S = JSON.parse(fs.readFileSync("src-data/wave2/catalogue.json", "utf8"));
  const srcLines = S.models.flatMap(m => m.generations.flatMap((g, gi) => g.parts.map(p => ({ m, g, gi, p }))));
  console.log(`  ${WM.length} models · ${WP.length} part lines · ${WP.filter(p => p.bnf).length} BNF-tagged`);

  ok(WM.length === 52, `52 Wave 2 models / families (${WM.length})`);
  ok(WM.filter(m => m.gens).length === 32 && WM.filter(m => m.ask).length === 20 && WM.every(m => !!m.gens !== !!m.ask),
     "32 with a parts catalogue, 20 Ask for price, never both");
  ok(WM.reduce((a, m) => a + (m.gens || []).length, 0) === 62, "62 generations / chassis groups");
  ok(WP.length === 206 && WP.filter(p => p.v === 1).length === 178 && WP.filter(p => p.v === 0).length === 28, "206 part lines: 178 confirmed, 28 verify");
  const byV = (v) => [WM.filter(m => m.vertical === v).length, WP.filter(p => p.vertical === v).length].join("/");
  ok(byV("cars_vans") === "25/165" && byV("trucks") === "8/41" && byV("electric") === "19/0",
     `models/parts per group: Cars & vans ${byV("cars_vans")}, Pick-ups, trucks & buses ${byV("trucks")}, Electric ${byV("electric")}`);
  ok(W.verticals.map(v => v.name).join("|") === "Cars & vans|Pick-ups, trucks & buses|Electric bikes & three-wheelers", "three groups, named as approved");
  ok(JSON.stringify(W.verticals.map(v => v.types)) === JSON.stringify([["Cars / jeeps", "Vans & ambulances"], ["Pick-ups", "Trucks / lorries", "Buses / minibuses"],
     ["Electric two-wheelers", "Three-wheelers", "Buggies / golf carts"]]), "Step 2 headings cover the nine RTI categories");

  /* every research line, in order, with its generation, fits text and verify flag */
  const lineOk = srcLines.length === WP.length && srcLines.every(({ m, g, gi, p }, i) => {
    const w = WP[i];
    return w.oem === p.oem && w.name === p.name && w.fits.join() === m.id && w.gen === `${m.id}-g${gi + 1}` && w.fitText === p.fits &&
      w.v === (p.verify ? 0 : 1) && w.tier === (p.verify ? "genuine-unverified" : "genuine");
  });
  ok(lineOk, "every source part line ships once, in order, with its OEM number, model, generation, fits text and verify flag");
  ok(WM.filter(m => m.gens).every(m => { const s = S.models.find(x => x.id === m.id);
    return m.gens.map(g => g.name + ":" + g.chassis.join()).join("|") === s.generations.map(g => g.name + ":" + g.chassis.join()).join("|"); }),
     "every generation keeps its name and chassis codes");
  const research = require("path").join(require("os").homedir(), "Claude/avas-rti-wave2-inputs/wave2-catalogue.json");
  if (fs.existsSync(research)) {
    const R = JSON.parse(fs.readFileSync(research, "utf8"));
    const rl = R.models.flatMap(m => m.generations.flatMap(g => g.parts.map(p => [m.id, g.generation, p.oem, p.fits, p.verify, p.bnf.map(b => b.sku).join()].join("|"))));
    const sl = srcLines.map(({ m, g, p }) => [m.id, g.name, p.oem, p.fits, p.verify, p.bnf.map(b => b.sku).join()].join("|"));
    ok(JSON.stringify(rl) === JSON.stringify(sl), "src-data/wave2/catalogue.json matches the research package line for line (model, generation, OEM, fits, verify, BNF SKUs)");
  } else console.log("  research package not on this machine; source-vs-research check skipped");

  const verifyOnly = WM.filter(m => m.gens && WP.filter(p => p.fits[0] === m.id).every(p => p.tier === "genuine-unverified")).map(m => m.id).sort();
  ok(verifyOnly.join() === "daihatsu-hijet-cargo,daihatsu-mira-es,isuzu-elf,mitsubishi-canter", `the 4 verify-only models keep their verify parts (${verifyOnly.join(", ")})`);
  ok(WP.filter(p => p.fits[0] === "isuzu-elf").length === 1 && WP.filter(p => ["daihatsu-mira-es", "mitsubishi-canter"].includes(p.fits[0])).length === 4 &&
     WP.filter(p => p.fits[0] === "daihatsu-hijet-cargo").length === 3, "verify-only models: Elf 1, Mira e:S 2, Canter 2, Hijet Cargo 3 parts");

  /* no price, no source, no photo */
  ok(WP.every(p => p.price === null && p.askPrice === true), "every Wave 2 part is price:null + askPrice:true (Ask for price)");
  ok(!WP.some(p => Object.keys(p).some(k => /price_|cost|margin|^bin$|^rop$|qty|quantity|stock|img|source|url|evidence|^src$/i.test(k))), "no Wave 2 part carries price, cost, stock quantity, photo, source or evidence fields");
  ok(!/price_mvr|price_note|"cost"|"margin"|evidence|Office stock|"source"|https?:|www\./i.test(wsrc), "data-wave2.js has no price field, cost, margin, evidence label, stock-file name or link");
  const rawSrc = fs.readFileSync("src-data/wave2/catalogue.json", "utf8");
  ok(!/"[^"]*(price|cost|margin|qty|quantity|evidence|source|bnf_review|url)[^"]*":/i.test(rawSrc) && !/Office stock|https?:/.test(rawSrc),
     "src-data/wave2/catalogue.json is price-free with no evidence / source fields");
  ok(WP.every(p => !p.img && !A.IMAGES[p.id] && A.artHTML(p) === ""), "Wave 2 parts have no photo and render no image area");

  /* catalogue tags */
  const tagged = WP.filter(p => p.bnf);
  const skus = [...new Set(tagged.flatMap(p => p.bnf.matches.map(x => x.sku)))].sort();
  const WANT = "FIL1007 FIL1010 FIL1022 FIL1044 FIL1066 FIL1126 FIL1180 FIL1243 FIL1244 FIL1246 FIL1257 FIL1263 FIL1303 FIL1309 FIL1322 FIL1419 FIL1456 FIL1478 FIL1531 FIL1555 FIL1566 FIL1612 FIL1614 FIL1656 FIL1762 FIL1772 FIL1901 FIL2056 FIL2201 FIL2250".split(" ");
  ok(tagged.length === 54 && skus.join() === WANT.join(), `54 part lines carry the 30 catalogue filter SKUs (${tagged.length} lines, ${skus.length} SKUs)`);
  ok(tagged.every(p => Object.keys(p.bnf).sort().join() === "avail,brand,kind,matches,pn,sku" && p.bnf.matches.every(x => Object.keys(x).sort().join() === "avail,brand,pn,sku") &&
     p.bnf.matches.every(x => x.avail === "stock" || x.avail === "indent") && p.bnf.sku === p.bnf.matches[0].sku),
     "BNF tags use the site's tag shape: SKU, brand, their number, In stock / Order in only");
  ok(!/FIL2078|FIL1757|FIL1758/.test(wsrc + rawSrc), "the bnf_review matches (FIL2078, FIL1757, FIL1758) are not tagged and not shipped");
  const ay = WP.filter(p => p.oem === "AY100-NS004"), cab = WP.filter(p => ["87139-28010", "87139-12010"].includes(p.oem));
  ok(ay.length === 7 && cab.length === 2 && [...ay, ...cab].every(p => !p.bnf), "AY100-NS004 (7 lines) and cabin filters 87139-28010 / 87139-12010 carry no BNF tag");
  const two = (oem) => (WP.find(p => p.oem === oem && p.bnf) || { bnf: { matches: [] } }).bnf.matches.map(x => x.sku).join();
  ok(two("15613-E0080") === "FIL1456,FIL1303" && two("17801-54100") === "FIL1007,FIL1010", "lines with two BNF matches list both SKUs");
  ok(WP.find(p => p.oem === "B6Y1-14-302A" && p.fitText === "DE3FS, DE5FS, DE3AS").bnf.sku === "FIL1309", "Mazda Demio DE oil filter B6Y1-14-302A is tagged FIL1309");

  /* Ask for price */
  const asks = WM.filter(m => m.ask);
  ok(asks.every(m => m.ask.items.length >= 2 && /photo of the old part/.test(m.ask.hint) && /make, model/.test(m.ask.hint)), "every Ask-for-price model lists parts to quote and asks for the make, model and a photo of the old part");
  ok(asks.filter(m => m.vertical === "electric").length === 19 && asks.filter(m => m.vertical === "electric").every(m => /frame\/serial number/.test(m.ask.hint)),
     "the 19 electric two-wheeler / three-wheeler / buggy families are Ask for price and ask for the frame/serial number");
  const titan = WM.find(m => m.id === "mazda-titan");
  ok(titan && titan.ask && titan.vertical === "trucks" && /chassis number/.test(titan.ask.hint) && !WP.some(p => p.fits[0] === "mazda-titan"), "Mazda Titan is an Ask-for-price truck (chassis number), no parts");
  const zw = WM.find(m => m.id === "zhiwalk-e2w");
  ok(zw.ask.items.includes("Battery and charger") && zw.ask.items.includes("Tyres and tubes") && zw.ask.items.some(i => /Brake pads or brake shoes/.test(i)) &&
     zw.ask.items.some(i => /Controller/.test(i)), "Zhiwalk quotes brake pads/shoes, tyres and tubes, battery and charger, controller");
  const types = (t) => WM.filter(m => m.machine_type === t).length;
  ok(types("Electric two-wheelers") === 8 && types("Three-wheelers") === 9 && types("Buggies / golf carts") === 2, "electric: 8 two-wheeler, 9 three-wheeler, 2 buggy families");
  ok(WM.filter(m => (m.aka || []).includes("ambulance")).map(m => m.id).sort().join() === "toyota-hiace,toyota-liteace-cr,toyota-townace-s402", "Hiace, LiteAce/TownAce CR and S402 are findable as ambulances");

  /* ids, categories */
  ok(new Set(WP.map(p => p.id)).size === 206 && WP.every(p => /^w2-\d{4}$/.test(p.id)), "part ids w2-0001… are unique");
  const wcats = new Set(W.cats.map(c => c.id));
  ok(WP.every(p => wcats.has(p.cat)) && WM.every(m => !m.gens || m.gens.every(g => g.id.startsWith(m.id + "-g"))), "every part has a Wave 2 category; generation ids are model-id-gN");

  /* reproducible */
  const before = wsrc;
  require("child_process").execFileSync("node", ["tools/build-wave2.js"], { stdio: "ignore" });
  ok(fs.readFileSync("data-wave2.js", "utf8") === before, "tools/build-wave2.js reproduces data-wave2.js byte for byte");

  /* wiring */
  const vui = (app.match(/const VERTICALS_UI = \[([\s\S]*?)\];/) || [])[1] || "";
  const order = [...vui.matchAll(/id: "([a-z_]+)"[^}]*row: "(fix|product)"/g)].filter(m => m[2] === "fix").map(m => m[1]);
  ok(order.slice(0, 4).join() === "bikes,cars_vans,trucks,electric", `the three groups sit under "What are you fixing?" right after Bikes (${order.join(", ")})`);
  ok(/id: "cars_vans"[^}]*w2: true/.test(vui) && /id: "trucks"[^}]*w2: true/.test(vui) && /id: "electric"[^}]*w2: true/.test(vui), "each Wave 2 chip is marked w2");
  ok(app.includes('"data-wave2.js"') && !html.includes('src="data-wave2.js"') && /const loadAll = [^\n]*loadWave2\(\)/.test(app),
     "data-wave2.js is lazy-loaded by app.js and part of loadAll() (home search finds it)");
  ok(/\$\{wave2\}/.test(fs.readFileSync("build.js", "utf8")), "build.js inlines data-wave2.js into dist");
  ok(html.includes('id="genRow"') && html.includes('id="genChips"') && /data-gen=/.test(app), "Step 3 (generation / chassis code) row is wired");

  /* search: the site's own haystack code, run on the Wave 2 data */
  const sctx = { console, VERT_BY_ID: Object.fromEntries(W.verticals.map(v => [v.id, v])),
    CAT_BY_ID: Object.fromEntries(W.cats.map(c => [c.id, c])), MODEL_BY_ID: Object.fromEntries(WM.map(m => [m.id, m])),
    GEN_BY_ID: Object.fromEntries(WM.flatMap(m => (m.gens || []).map(g => [g.id, g]))), isEq: (p) => !!p.vertical };
  vm.createContext(sctx);
  const grab = (re) => (app.match(re) || [""])[0];
  vm.runInContext([grab(/const squash = [^\n]+/), grab(/function bnfText[\s\S]*?\n}\n/), grab(/function eqModelText[\s\S]*?\n}\n/),
    grab(/function eqHaystack[\s\S]*?\n}\n/), grab(/function w2Haystack[\s\S]*?\n}\n/), grab(/const w2ModelHay = [^\n]+/),
    "let state = { q: '' };", grab(/const qTerms = [^\n]+/), grab(/const termsMatch = [\s\S]*?;\n/),
    "globalThis.__S = (q) => { state.q = q; const t = qTerms(); return W2P.filter(p => termsMatch(p, t)); };",
    "globalThis.__M = (q) => { state.q = q; const t = qTerms(); return W2M.filter(m => m.ask && t.every(x => w2ModelHay(m).includes(x))); };"].join("\n"), sctx);
  sctx.W2P = WP.map(p => ({ ...p, _h: sctx.w2Haystack(p) }));
  sctx.W2M = WM;
  vm.runInContext("var W2P = globalThis.W2P, W2M = globalThis.W2M;", sctx);
  const find = (q) => sctx.__S(q);
  ok(find("AY100-NS004").length === 7 && find("AY100NS004").length === 7 && find("ay100ns004").length === 7, "OEM AY100-NS004 is found with or without the dash (7 lines)");
  ok(find("KDH200").length === 5 && find("KDH200").every(p => p.gen === "toyota-hiace-g1"), "chassis code KDH200 finds the 5 Hiace diesel parts");
  ok(find("NCP131").length === 5 && find("Vitz").length === 21 && find("Hiace oil filter").length === 3, "NCP131 finds 5 parts, Vitz 21, \"Hiace oil filter\" 3");
  ok(find("FIL1309").length === 2 && find("FIL2078").length === 0, "BNF SKU FIL1309 finds its lines; review-only FIL2078 finds nothing");
  ok(find("ambulance").length === 24, `"ambulance" finds the Hiace and LiteAce / TownAce van parts (${find("ambulance").length})`);
  const mfind = (q) => sctx.__M(q).map(m => m.id).sort().join();
  ok(mfind("zhiwalk") === "zhiwalk-e2w,zhiwalk-tr11" && mfind("golf cart") === "lvtong-buggy,yamaha-golf" && mfind("titan") === "mazda-titan" && mfind("ZJ1") === "zhiwalk-e2w",
     "Ask-for-price models are found by make, type, name and model code (Zhiwalk, golf cart, Titan, ZJ1)");
}

sec("Sidebar category rail: names only, no counts");
{
  const rail = (app.match(/function renderRail\(\) \{[\s\S]*?\n\}/) || [""])[0];
  ok(rail && !/class="k"|base\.length|counts\[/.test(rail), "renderRail() renders no count span (.k) or number");
  ok(/<span>All parts<\/span><\/button>/.test(rail) && /<span>\$\{esc\(c\.name\)\}<\/span><\/button>/.test(rail), "each rail button holds only the category name");
  ok(!/\.catbtn \.k/.test(cssSrc), "the unused .catbtn .k rule is gone from styles.css");
  ok(/EQ\.cats, BN\.cats, DV\.cats, W2\.cats/.test(rail), "the rail lists bike, equipment, belt/impeller, dive and Wave 2 categories");
}

sec("Zero drops against origin/site");
{
  const cp = require("child_process");
  /* Current origin/site: everything live (catalogue categories included)
     must still be here, unchanged, with Wave 2 on top. */
  let show = null;
  try {
    const base = cp.execFileSync("git", ["rev-parse", "origin/site"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    console.log(`  comparing with origin/site at ${base.slice(0, 7)}`);
    show = (f) => cp.execFileSync("git", ["show", base + ":" + f], { encoding: "utf8", maxBuffer: 1 << 28 });
  } catch { console.log("  origin/site not available; skipped"); }
  if (show) {
    const loadAll = (get) => {
      const c = {}; vm.createContext(c);
      vm.runInContext(get("data.js") + "\n;globalThis.__D = {MODELS, PARTS, CATS};", c);
      for (const f of ["data-equip.js", "data-bnf.js", "data-dive.js"]) vm.runInContext(get(f), c);
      vm.runInContext("globalThis.__O = {EQUIP, BNF, DIVE};", c);
      const { D } = { D: c.__D }, { EQUIP, BNF, DIVE } = c.__O;
      return { models: [...D.MODELS, ...EQUIP.models, ...BNF.groups, ...Object.values(BNF.models), ...DIVE.groups],
        parts: [...D.PARTS, ...EQUIP.parts, ...BNF.parts, ...DIVE.parts],
        cats: [...D.CATS, ...EQUIP.cats, ...BNF.cats, ...DIVE.cats], verticals: [...EQUIP.verticals, ...BNF.verticals, ...DIVE.verticals], links: BNF.links, cv: BNF.cv || [] };
    };
    const O = loadAll(show), N = loadAll((f) => fs.readFileSync(f, "utf8"));
    const nm = new Map(N.models.map(m => [m.id, m])), np = new Map(N.parts.map(p => [p.id, p]));
    const lostM = O.models.filter(m => !nm.has(m.id)).map(m => m.id);
    const KEYS = ["name", "oem", "cat", "tier", "v", "confirmed", "vertical", "sku", "price", "askPrice", "universal"];
    const changed = [];
    for (const p of O.parts) {
      const q = np.get(p.id);
      if (!q) { changed.push(p.id + " (gone)"); continue; }
      if (KEYS.some(k => JSON.stringify(p[k]) !== JSON.stringify(q[k]))) changed.push(p.id + " (field)");
      if ((p.fits || []).some(f => !(q.fits || []).includes(f))) changed.push(p.id + " (fit)");
      if ((p.alts || []).some(a => !(q.alts || []).includes(a))) changed.push(p.id + " (alt)");
      if (JSON.stringify(p.bnf || null) !== JSON.stringify(q.bnf || null)) changed.push(p.id + " (BNF tag)");
      if (JSON.stringify(p.verifyFits || null) !== JSON.stringify(q.verifyFits || null)) changed.push(p.id + " (verifyFits)");
    }
    ok(!lostM.length, `every origin/site model is still here (${O.models.length}; lost: ${lostM.slice(0, 5).join(", ") || "none"})`);
    ok(!changed.length, `every origin/site part keeps its name, number, category, fits, alts, verify flag and BNF tag (${O.parts.length}; changed: ${changed.slice(0, 5).join(", ") || "none"})`);
    ok(O.cats.every(c => N.cats.some(x => x.id === c.id && x.name === c.name)) && O.verticals.every(v => N.verticals.some(x => x.id === v.id)), "every origin/site category and vertical is still here");
    ok(JSON.stringify(O.links) === JSON.stringify(N.links), "impeller tags on engine parts unchanged");
    /* Catalogue categories (bearings, oil seals, …): every block, its
       labels and every item row (stock no., number, sizes, stock flag) unchanged. */
    const ncv = new Map(N.cv.map(c => [c.id, c]));
    const cvBad = [];
    let cvRows = 0;
    for (const c of O.cv) {
      const n = ncv.get(c.id);
      if (!n) { cvBad.push(c.id + " (gone)"); continue; }
      for (const k of Object.keys(c)) if (k !== "rows" && JSON.stringify(c[k]) !== JSON.stringify(n[k])) cvBad.push(`${c.id}.${k}`);
      const nr = new Set(n.rows.map(r => JSON.stringify(r)));
      const lost = c.rows.filter(r => !nr.has(JSON.stringify(r)));
      cvRows += c.rows.length;
      if (lost.length) cvBad.push(`${c.id}: ${lost.length} rows (${lost.slice(0, 3).map(r => r[0]).join(", ")})`);
    }
    ok(O.cv.length > 0 && !cvBad.length, `every origin/site catalogue product category and item is unchanged (${O.cv.length} categories, ${cvRows} items; changed: ${cvBad.slice(0, 5).join("; ") || "none"})`);
    const oApp = show("app.js");
    const ids = (src) => [...((src.match(/const VERTICALS_UI = \[([\s\S]*?)\];/) || [])[1] || "").matchAll(/id: "([a-z_]+)"/g)].map(m => m[1]);
    ok(ids(oApp).every(id => ids(app).includes(id)), "every origin/site category chip is still in VERTICALS_UI");
    console.log(`  origin/site: ${O.models.length} models, ${O.parts.length} parts; now ${N.models.length + 52} models, ${N.parts.length + 206} parts with Wave 2`);
  }
}

sec("No outside site or domain in rendered text");
// Notes, names, notices, catalogue labels and UI copy must not name an outside
// website (tools/rendered-text.js). Internal URL fields are not scanned.
const domHits = renderedDomainHits(__dirname);
ok(!domHits.length, "rendered text names an outside site: " +
  domHits.slice(0, 10).map(h => `${h.where} (${h.found.join(", ")})`).join("; "));
console.log(`  ${domHits.length ? domHits.length + " hits" : "none"} (allowed: avas.parts, bearing.wiki, wa.me)`);

sec("No supplier name (bnf) in rendered text or page source");
// tools/rendered-text.js renderedBnfHits: data fields, app.js copy, index.html
// and the built dist pages (markup, comments, CSS, inline script literals).
{
  const { renderedBnfHits } = require("./tools/rendered-text");
  const os = require("os"), path = require("path");
  const live = renderedBnfHits(__dirname);
  ok(!live.length, "the current data, UI copy, index.html and dist name no supplier" +
    (live.length ? ": " + live.slice(0, 5).map(h => `${h.where} (${h.found.join(", ")}: ${h.text})`).join("; ") : ""));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "avas-bnf-"));
  const FILES = ["data.js", "data-equip.js", "data-bnf.js", "data-dive.js", "data-wave2.js", "app.js", "index.html", "dist/avas-parts.html", "dist/avas-parts.fragment.html"];
  fs.mkdirSync(path.join(tmp, "dist"));
  const reset = () => FILES.forEach(f => fs.copyFileSync(f, path.join(tmp, f)));
  reset();
  ok(!renderedBnfHits(tmp).length, "the copied tree is clean (class names, keys, ids and the data-bnf.js filename are not hits)");
  const plant = (f, from, to, where, what) => {
    const src = fs.readFileSync(f, "utf8");
    const out = src.replace(from, to);
    fs.writeFileSync(path.join(tmp, f), out);
    const hits = renderedBnfHits(tmp);
    ok(out !== src && hits.some(h => h.where.startsWith(where)), `${what} is caught`);
    reset();
  };
  plant("data-bnf.js", '"name":"Flexible impeller"', '"name":"Flexible impeller BNF PLUS"', "data-bnf.js parts", 'a planted "BNF PLUS" in an impeller name');
  plant("data-bnf.js", '"MR 52 2RS"', '"MR 52 2RS bnfplus"', "data-bnf.js cv", "a planted bnfplus in a catalogue row");
  plant("data.js", '"designation": "6201U"', '"designation": "6201U B.N.F"', "data.js", 'a planted "B.N.F" in a bike part stock tag (p.bnf)');
  plant("app.js", "Every catalogue item: belts,", "Every BNF PLUS stock item: belts,", "app.js", 'a planted "BNF PLUS" in app.js UI copy');
  plant("index.html", 'placeholder="Your name"', 'placeholder="Your BNF+ name"', "index.html", 'a planted "BNF+" in an index.html placeholder');
  plant("dist/avas-parts.html", "</footer>", "<!-- BNF PLUS --></footer>", "dist/avas-parts.html", "a planted HTML comment in dist");
  plant("dist/avas-parts.fragment.html", "<b>Stock no.</b>", "<b>BNF PLUS stock</b>", "dist/avas-parts.fragment.html", "a planted inline-script literal in the dist fragment");
  plant("dist/avas-parts.html", "/* Stock references:", "/* BNF PLUS stock references:", "dist/avas-parts.html", "a planted CSS comment in dist");
  /* build.js refuses to bundle a tree whose UI copy names the supplier */
  for (const f of ["build.js", "styles.css", "art.js", "images.js"]) fs.copyFileSync(f, path.join(tmp, f));
  fs.mkdirSync(path.join(tmp, "fonts"));
  fs.copyFileSync("fonts/MvSuruhee-Bold.ttf", path.join(tmp, "fonts", "MvSuruhee-Bold.ttf"));
  fs.mkdirSync(path.join(tmp, "tools"));
  for (const f of fs.readdirSync("tools")) fs.copyFileSync(path.join("tools", f), path.join(tmp, "tools", f));
  fs.writeFileSync(path.join(tmp, "app.js"), fs.readFileSync("app.js", "utf8").replace("Every catalogue item: belts,", "Every BNF PLUS stock item: belts,"));
  const run = require("child_process").spawnSync("node", ["build.js"], { cwd: tmp, encoding: "utf8" });
  ok(run.status !== 0 && /names the supplier/.test(run.stderr) && /app\.js/.test(run.stderr), "build.js fails when app.js names the supplier");
  fs.copyFileSync("app.js", path.join(tmp, "app.js"));
  const run2 = require("child_process").spawnSync("node", ["build.js"], { cwd: tmp, encoding: "utf8" });
  ok(run2.status === 0 && !renderedBnfHits(tmp).length, "build.js passes on the clean copy" + (run2.status ? ": " + run2.stderr : ""));
  fs.rmSync(tmp, { recursive: true, force: true });
}

console.log("\n" + (fail ? `${fail} check(s) FAILED, ${pass} passed` : `All checks passed (${pass})`));
process.exit(fail ? 1 : 0);
