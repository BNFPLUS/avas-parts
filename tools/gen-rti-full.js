/* Generates src-data/data-rti-full.js (RTI 12438 complete catalogues) from the
   research CSVs (columns: model_id, diagram, ref, oem, catalogue_name, cat,
   diagrams, status).

     node tools/gen-rti-full.js <dir with the *-full.csv files>

   One row per CSV line (model + number). tools/merge-dealers.js (bikes) and
   tools/build-equip.js (marine) merge rows that share a number, with each other
   and with parts already on the site.

   Rules:
   - price null, askPrice true; no source, catalogue link or photo.
   - confirmed "yes" for status=confirmed, "verify" for status=verify.
   - name: the catalogue name in sentence case, modifiers first ("SPRING, PLUNGER"
     -> "Plunger spring"), obvious truncations completed. catalogue_name keeps the
     catalogue text (marks such as "(C)" and leading dots removed).
   - diagram: the catalogue section(s); kept for grouping, never in a note.
   - Rows the catalogue marks "not serviced" are not orderable and are skipped,
     as are the labels, owner's manual and tool kit left in the CSVs. */
const fs = require("fs");
const path = require("path");

const dir = process.argv[2];
if (!dir) { console.error("usage: node tools/gen-rti-full.js <csv dir>"); process.exit(1); }

/* RTI volume order. */
const FILES = [
  ["moove110-full.csv", "bike"],
  ["gn125-full.csv", "bike"],
  ["wave100-full.csv", "bike"],
  ["airblade150-full.csv", "bike"],
  ["yanmar3tm-full.csv", "marine"],
  ["yanmar4ch-full.csv", "marine"],
  ["sb12-full.csv", "marine"],
  ["yanmar2t-full.csv", "marine"],
];
const NOTE = {
  "honda-moove-autocare": "Honda Moove 110 catalogue (NFC110CBTF)",
  "honda-wave100-autocare": "Honda Wave 100 catalogue (NF100MDM5)",
  "honda-airblade150": "Honda Air Blade 150 catalogue (ACA150)",
  "suzuki-gn125": "VERIFY: Suzuki GN125E (1997) catalogue; GN125H may differ",
  "yanmar-3tm": "Yanmar parts catalogue (3TM)",
  "yanmar-4ch": "Yanmar parts catalogue (4CH)",
  "yanmar-sb12": "VERIFY (SB12 / SP12): Yanmar service parts listing",
  "yanmar-2t": "VERIFY (2T / 2TG): number from the Yanmar catalogue for the 2TD, the later model in the same 2T family",
};

/* ---------- CSV ---------- */
function parseCSV(text) {
  const rows = []; let row = [], f = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(f); f = ""; if (row.some(x => x !== "")) rows.push(row); row = [];
    } else f += c;
  }
  if (f !== "" || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || "").trim()])));
}

/* ---------- Names ---------- */
/* Catalogue names are cut at a fixed width; only completions with one obvious
   reading are applied, and only at the end of the name. */
const TAIL_FIX = [
  [/\bCYLINDER HEA$/, "CYLINDER HEAD"], [/\bCOV$/, "COVER"], [/\bADJUSTIN$/, "ADJUSTING"],
  [/\bCHAI$/, "CHAIN"], [/\bCLEA$|\bCLEANE$/, "CLEANER"], [/\bCLUT$/, "CLUTCH"],
  [/\bLOWE$/, "LOWER"], [/\bRETUR$/, "RETURN"], [/\bRUBBE?$/, "RUBBER"],
  [/\bSETTIN?$/, "SETTING"], [/\bTENSIONE$/, "TENSIONER"], [/\bSEPARAT$/, "SEPARATOR"],
  [/\bBOTTOM CON$/, "BOTTOM CONE"], [/\bBOTTOM BAL$/, "BOTTOM BALL"],
  [/\bADJUSTING HOL$/, "ADJUSTING HOLE"], [/\bSTEERING STEE$/, "STEERING STEM"],
  [/\bCHAIN TENS(ION)?$/, "CHAIN TENSIONER"], [/\bKICK STAT$/, "KICK STARTER"],
  [/\bDRUM STO$/, "DRUM STOPPER"], [/\bDRUM LOC$/, "DRUM LOCK"], [/\bLOCK LEV$/, "LOCK LEVER"],
  [/\bLEVER BRA$/, "LEVER BRACKET"], [/\bFORK GUID$/, "FORK GUIDE"], [/\bCLUTCH ROLL$/, "CLUTCH ROLLER"],
  [/\bPILLION STE$/, "PILLION STEP"], [/\bSIDE STA$/, "SIDE STAND"], [/\bCLUTCH LIFT$/, "CLUTCH LIFTER"],
  [/\bARM RET$/, "ARM RETURN"], [/\bBALL SPEC$/, "BALL SPECIAL"],
  [/\(SHOW?A?$/, "(SHOWA)"], [/\(NIPP?$/, "(NIPPON)"], [/\(ASAH?$/, "(ASAHI)"], [/\(ARA$/, "(ARAI)"],
  [/\(FUJI SEIMIT$/, "(FUJI SEIMITSU)"], [/\(SUM$/, "(SUMITOMO)"], [/\(LEFT HAN$/, "(LEFT HAND)"],
  [/\(MITSU$/, "(MITSUBA)"], [/\(NIS$/, "(NISSIN)"], [/\(DE$/, "(DENSO)"], [/\s*\(NIPPON DU$/, ""],
];
/* Part of the Moove / Wave catalogue is in French. Customer names are English;
   catalogue_name keeps the French text. Every French name must be listed. */
const FR = {
  "POIGNEE COMP. GAZ": "Throttle grip assembly", "POIGNEE G.": "Left grip",
  "TUYAU COMP. GUIDON DE DIRECTION": "Steering handlebar pipe assembly",
  "COUVERCLE DE COMPTEUR DE VITESSE": "Speedometer cover",
  "COMP. COUVERCLE, AR. POIGNEE": "Rear handlebar cover assembly", "COUVERCLE, POIGNEE AR.": "Rear handlebar cover",
  "GARDE-BOUE AV.": "Front fender",
  "COUVERCLE AV. D.": "Right front cover", "COUVERCLE AV. G.": "Left front cover",
  "GARNITURE LATERALE D.": "Right side garnish", "GARNITURE LATERALE G.": "Left side garnish",
  "COUVERCLE SUPERIEUR AV.": "Front upper cover",
  "COUVERCLE, CREMAILLERE INT. D.": "Right inner cover", "COUVERCLE, CREMAILLERE INT. G.": "Left inner cover",
  "COUVERCLE, INF. D.": "Right lower cover", "COUVERCLE, INF. G.": "Left lower cover",
  "COUVERCLE, BATTERIE": "Battery cover",
  "COUVERCLE, INF. CORPS D.": "Right lower body cover", "COUVERCLE, INF. CARROSSERIE G.": "Left lower body cover",
  "COUVERCLE, INF. CARROSSERIE": "Lower body cover",
  "BRAS DE MARCHE-PIED SIELLE AR.D.": "Right pillion step arm", "BRAS DE MARCHE-PIED SIELLE AR.G.": "Left pillion step arm",
  "APPUI DE MARCHE PIED SELLE AR.D.": "Right pillion step holder", "APPUI DE MARCHE PIED SELLE AR.G.": "Left pillion step holder",
  "COUVERCLE DE CARROSSERIE CENTRALE": "Center body cover",
  "COUVERCLE DE CORPS D.": "Right body cover", "COUVERCLE DE CORPS G.": "Left body cover",
  "COUVERCLE CENTRAL AR.": "Rear center cover", "RAIL DE PRISE AR.": "Rear grab rail",
  "COMP. CABLE, VERROUILLAGE DE SIEGE": "Seat lock cable assembly",
  "COMP. DE DOUILLE, AR. COMBINAISON": "Rear combination light socket assembly",
  "ENS. EMBOITEMENT, AV. COMBINAISON": "Front combination light socket set",
  "COUVERCLE, UNITE DE COMMANDE DU MOTEUR": "Engine control unit cover",
  "ENS. COMMUTATEUR, OUVERTURE SIEGE": "Seat opener switch assembly",
  "SOUFFLET, COUVERCLE CARENAGE": "Cover boot",
  "JOINT DE COUVERCLE LATERAL CULASSED.": "Right cylinder head side cover gasket",
  "JOINT DE COUVERCLE LATERAL CULASSEG.": "Left cylinder head side cover gasket",
  "GUIDE DE SOUPAPE D'ECHAPPEMENT(O.S.)": "Exhaust valve guide (O.S.)",
  "CHAINE DE CAMES (88L) (DAIDO)": "Cam chain (88L) (DAIDO)",
  "RONDELLE LATERALE D'EMBRAYAGE (F.C.C.)": "Clutch side washer (F.C.C.)",
  "RESSORT DE FRICTION LATERALE (F.C.C.)": "Side friction spring (F.C.C.)",
  "RESSORT DE PIGNON AUXILIAIRE (F.C.C.)": "Sub gear spring (F.C.C.)",
  "COLLIER COMP. DE RESSORT (SHOWA)": "Spring collar assembly (SHOWA)",
  "BAGUES DE SERRAGE, 23MM": "Snap ring 23MM",
  "ENS. CONTACT, COMMUTATEURCHANGEMENT": "Gearshift switch contact set",
  "PLAQUE DE FIXATION DE PIGNONDEMARRAGE": "Starter gear setting plate",
  "BRIDE, TUYAU DE TROP-PLEIN": "Overflow tube clamp",
  "PIGNON PREMIERE D'ARBRE DE RENVOI(34T)": "Countershaft first gear (34T)",
  "PIGNON DEUXIEME D'ARBRE PRINCIPAL(17T)": "Mainshaft second gear (17T)",
  "PIGNON DEUXIEME D'ARBRE DE RENVOI(29T)": "Countershaft second gear (29T)",
  "PIGNON TR0ISIEME D'ARBRE PRINCIPAL(21T)": "Mainshaft third gear (21T)",
  "PIGNON QUATRIEME D'ARBRE PRINCIPAL(24T)": "Mainshaft fourth gear (24T)",
  "ENS. CARBURATEUR (PB5EF A)": "Carburetor assembly (PB5EF A)",
  "COUVERCLE DE GUIDON AV.": "Front handlebar cover",
  "COUVERCLE DE FOURCHE AV. D.": "Right front fork cover", "COUVERCLE DE FOURCHE AV. G.": "Left front fork cover",
  "ENS. FOURCHE AV. D. (WL) (SHOWA)": "Right front fork assembly (SHOWA)",
  "ENS. FOURCHE AV. G. (WL) (SHOWA)": "Left front fork assembly (SHOWA)",
  "PIGNON DE COMPTEUR DE VITESSE (19T)": "Speedometer gear (19T)",
  "PANNEAU COMP. AUXILIAIRE DE FREIN AV.": "Front brake panel sub-assembly",
  "PLATEAU COMP. FREIN AR.": "Rear brake panel assembly",
  "SOUS-ENS. DE MOYEU, AV.": "Front hub sub-assembly", "SOUS-ENS. DE MOYEU, AR.": "Rear hub sub-assembly",
  "ENS. AUXILIAIRE DE ROUE AV. ()": "Front wheel sub-assembly", "ENS. AUXILIAIRE DE ROUE AR.": "Rear wheel sub-assembly",
  "PNEU AV. (IRC) (60/100-17 M/C 33P)": "Front tyre 60/100-17 M/C 33P (IRC)",
  "PNEU AR. (IRC) (70/90-17M/C 43P)": "Rear tyre 70/90-17 M/C 43P (IRC)",
  "SOUS-ASSEMBLAGE DE BRIDE, ENTRAINEMENT FINAL": "Final driven flange sub-assembly",
  "TUYAU D'ESSENCE, 5.3X360": "Fuel tube 5.3X360",
  "CHAPEAU, EXTREMITE DE TUYAU DEPRISEAR.": "Rear grab rail pipe end cap",
  "CAOUTCHOUC DE BUTEE DE BEQUILLEPRINCIPALE": "Main stand stopper rubber",
  "ENS. DE CACHE DE CARROSSERIE D. (WL)": "Right body cover set", "ENS. DE CACHE DE CARROSSERIE G. (WL)": "Left body cover set",
  "JEU DE COUVERCLE, LATERAL D. (WL)": "Right side cover set", "JEU DE CACHE, ARRIERE (WL)": "Rear cover set",
  "ENS. DE CARTER SECONDAIRE, FILTRE AAIR": "Air cleaner sub case set",
  "GUIDE, TUBE D'EVENT D'AIR": "Air vent tube guide",
  "BAGUE, FIXATION DE MARCHE ARRIERE": "Rear step setting collar",
  "CHAINE DE COMMANDE (428-100L)": "Drive chain (428-100L)",
  "CHARNIERE DE BATTERIE": "Battery hinge",
  "JEU DE CACHE, LATERAL DE TUYAUPRINCIPAL D. (WL)": "Right main pipe side cover set",
  "JEU DE CACHE, LATERAL DE TUYAUPRINCIPAL G. (WL)": "Left main pipe side cover set",
  "JEU DE CACHE, SUPERIEUR AV. (WL)": "Front upper cover set",
  "COUVERCLE DE TUYAU PRINCIPAL": "Main pipe cover",
  "ETAI, PROTECTEUR DE JAMBE": "Leg shield stay",
  "PROTECTEUR DE JAMBE D.": "Right leg shield", "PROTECTEUR DE JAMBE G.": "Left leg shield",
  "ENS. ARBRE, ENTRAINEMENT AR. (17T)": "Final drive shaft set (17T)",
  "BRAS OSCILLANT, AR.": "Rear swingarm",
  "APPAREIL COMBINE, AV.": "Front combination light",
  "RONDELLE SPECIALE, 14MM": "Special washer 14MM", "RONDELLE, 17X23X3": "Washer 17X23X3", "RONDELLE, 5.5X16X2": "Washer 5.5X16X2",
  "FAISCEAU DES CABLES AUXILIAIRE, BATTERIE": "Battery sub wire harness",
  "GOUJON A, 6X199.5X7": "Stud bolt A 6X199.5X7", "GOUJON B, 6X207.5X7": "Stud bolt B 6X207.5X7",
  "BOUCHON, CONDUIT G.": "Left duct plug", "RELAIS COMP. CLIGNOTANT (T.S.MITSUBA)": "Winker relay assembly (T.S.MITSUBA)",
  "CAME, BRAKE": "Brake cam", "LEVER, REAR BRAKE CAME": "Rear brake cam lever",
  "CAOUTCHOUC, ETANCHEITE COTERESERVOIR CARBURANT": "Fuel tank side seal rubber",
  "CAOUTCHOUC, MONTAGEMARCHEPIEDSIEGE TANDEM": "Pillion step mounting rubber",
};
const FR_OIL_SEAL = /^JOINT D'ETANCHEITE D'HUILE, ?(.*)$/;
/* Words that only occur in French names; a name with one and no FR entry stops the build. */
const FR_WORD = /\b(DE|DU|D'\w+|COUVERCLE|JEU|CACHE|ENS|SOUS|JOINT D|RESSORT|PIGNON|BAGUES?|CHAINE|BRIDE|TUYAU|PLAQUE|SOUPAPE|COLLIER|POIGNEE|GARDE-BOUE|GARNITURE|BRAS|PANNEAU|PLATEAU|PROTECTEUR|PNEU|CHARNIERE|APPUI|CHAPEAU|CAOUTCHOUC|SOUFFLET|ETAI|APPAREIL|ENSEMBLE|RONDELLE|ECROU|GOUPILLE|VIS|ROULEMENT|ARBRE|FREIN|ROUE|SIEGE|CARBURANT|FAISCEAU|GOUJON|BOUCHON|RELAIS|CLIGNOTANT|CAME)\b|\b(AV|AR)\./;
/* Colour codes on body parts: "*NH1* (NH1 NOIR) *53205K50T00*". */
const COLOUR = {
  "NH1 NOIR": "NH1 black", "R340C ROUGE ROSE CANDY": "R340C candy rosy red",
  "NHA87P BLANC PERLE HIMALAYAS": "NHA87P pearl Himalayas white", "R310 ROUGE GUILLERET": "R310 red",
  "NH411M ARGENTE METALLIQUE FORCE": "NH411M force silver metallic",
  "PB171MU BLEU TRADITIONNEL METALLIQUE-U": "PB171MU traditional blue metallic",
  "PB171MU BLEU TRADITIONNEL METALLIQUE- U": "PB171MU traditional blue metallic",
  "Y106 JAUNE CLIPPER": "Y106 clipper yellow", "Y106JAUNE CLIPPER": "Y106 clipper yellow",
  "PB327M BLEU ONYX METALLIQUE": "PB327M onyx blue metallic",
  "NH44MS ARGENTE SPECIAL METALLIQUE": "NH44MS special silver metallic",
};
function colourOne(c) {
  if (COLOUR[c]) return COLOUR[c];
  const t = c.match(/^TYPE\s*(\d+)/); if (t) return "type " + t[1];
  if (/^[A-Z0-9]+$/.test(c)) return c;
  if (/^[A-Z0-9-]+ [A-Z ]+$/.test(c) && !FR_WORD.test(c)) { const [code, ...w] = c.split(" "); return code + " " + w.join(" ").toLowerCase(); }
  throw new Error("unknown colour " + c);
}
/* every "*CODE* (CODE NAME)" pair; the trailing *base number* and WL marks are not colours */
function colourOf(s) {
  const out = [];
  for (const m of s.matchAll(/\*([^*]*)\*(?:\s*\(([^)]*)\))?/g)) {
    const star = m[1].trim(), paren = (m[2] || "").trim();
    const c = paren && paren !== "WL" && paren.split(" ")[0] === star.split(" ")[0] ? paren : star;
    if (!c || c === "WL" || /^\d{5}[A-Z0-9]{5,}$/.test(c)) continue;
    const v = colourOne(c);
    if (!out.includes(v)) out.push(v);
  }
  return out.length ? out.join(" / ") : null;
}
const ABBR = { "COMP.": "assembly", "COMP": "assembly", "ASSY": "assembly", "ASSY.": "assembly",
  "R.": "right", "L.": "left", "FR.": "front", "RR.": "rear" };

function cleanCatalogueName(s) {
  let n = s.replace(/^\s*\([A-Z]\)\s*/, "").replace(/^\.+\s*/, "").replace(/\s+/g, " ").trim();
  const dup = n.split(" --- ");
  if (dup.length === 2 && dup[0] === dup[1]) n = dup[0];
  return n;
}
function fixTail(s) {
  let u = s;
  for (const [re, to] of TAIL_FIX) if (re.test(u.toUpperCase())) { u = u.slice(0, u.toUpperCase().search(re)) + to; break; }
  /* an unclosed maker bracket at the cut: close it */
  if ((u.match(/\(/g) || []).length > (u.match(/\)/g) || []).length) u += ")";
  return u;
}
/* words, with bracket groups kept whole */
function tokens(s) {
  const out = []; let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") { if (!depth && cur.trim()) { out.push(cur.trim()); cur = ""; } depth++; }
    if (ch === " " && !depth) { if (cur) out.push(cur); cur = ""; continue; }
    cur += ch;
    if (ch === ")") { depth--; if (!depth) { out.push(cur.trim()); cur = ""; } }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const isTail = (w) => /\d/.test(w) || /^\(/.test(w) || (/^[A-Z]\.?$/.test(w) && !ABBR[w]) || /^(LH|RH|NO\.\d*|STD\.?|OS|O\.S\.)$/.test(w);
function lowerWord(w) {
  if (ABBR[w]) return ABBR[w];
  if (/\d/.test(w) || /^\(/.test(w) || /^[A-Z]\.?$/.test(w)) return w;   // sizes, makers, variant letters
  if (/^O-RING$/.test(w)) return "O-ring";
  if (/^([A-Z]\.){2,}[A-Z]?$/.test(w)) return w;                       // A.C., C.D.I.
  if (/^(LH|RH|ACG|CDI|C\.D\.I\.|ECU|ECM|ISC|PGM-FI|LED|ABS|CBS|NGK|DID|SAE|EGR|EX\.|IN\.|T\.D\.C|V-BELT)$/.test(w)) return w;
  return w.toLowerCase();
}
const frMissing = new Set();
function buildName(catName) {
  const colour = colourOf(catName);
  const base = catName.replace(/\s*\*[^*]*\*.*$/, "").trim();
  let name;
  if (FR[base]) name = FR[base];
  else if (FR_OIL_SEAL.test(base)) name = "Oil seal " + base.match(FR_OIL_SEAL)[1].replace(/(\d)\(/, "$1 (");
  else {
    const fixed = fixTail(base).replace(/\s*\((WL|W0L|WOL|)\)/g, "");
    if (FR_WORD.test(fixed.replace(/\([^)]*\)/g, "")) && fixed === fixed.toUpperCase()) frMissing.add(base);
    const upper = fixed === fixed.toUpperCase();
    /* "NOUN, MOD, MOD": modifiers first, sizes / makers / variant letters last */
    const segs = []; let depth = 0, cur = "";
    for (const ch of fixed) {
      if (ch === "(") depth++; if (ch === ")") depth--;
      if (ch === "," && depth === 0) { segs.push(cur.trim()); cur = ""; } else cur += ch;
    }
    segs.push(cur.trim());
    const [noun, ...rest] = segs.filter(Boolean);
    const restT = rest.flatMap(tokens);
    const words = [...restT.filter(w => !isTail(w)), ...tokens(noun), ...restT.filter(isTail)];
    name = (upper ? words.map(lowerWord) : words).join(" ").replace(/\s+/g, " ").trim();
    name = name.charAt(0).toUpperCase() + name.slice(1);
  }
  return colour ? `${name} (${colour})` : name;
}

/* ---------- Categories ---------- */
/* The CSV cat is a suggestion; obvious mistakes are corrected by name. */
function bikeCat(name, cat, diagram) {
  const n = name.toUpperCase(), d = diagram.toUpperCase();
  if (/\b(TIRE|TYRE|PNEU)\b|^VALVE, RIM\b/.test(n)) return "tyre";
  /* cam, timing and starter sprockets are engine parts */
  if (/SPROCKET|PIGNON/.test(n) && /CAM|STARTER|STARTING|CRANKSHAFT/.test(d + " " + n)) return "engine";
  if (/\bDRIVE CHAIN\b|\bSPROCKET\b|\bCHAIN ADJUSTER\b|^ADJUSTER, R?\.? ?CHAIN|CHAINE DE COMMANDE/.test(n)) return "drive";
  if (/GEARSHIFT|GEAR SHIFTING|SHIFT DRUM|^STOPPER, NEUTRAL|KICK STARTER|^SEAT, VALVE SPRING|^GASKET, OIL PUMP/.test(n)) return "engine";
  if (cat === "brake") {
    if (/SIDE STA|\bSTAND\b|^AXLE|LINK STOPPER/.test(n) || /FRONT FORK|FRONT DAMPER|^FRAME$/.test(d)) return "chassis";
    if (/COMPTEUR|SPEEDOMETER/.test(n)) return "chassis";
    if (/^SW ASSY|^SWITCH/.test(n)) return "elec";
    if (/^STOPPER, CABLE/.test(n)) return "control";
  }
  if (cat !== "brake" && /\b(BRAKE SHOE|SHOE SET|PAD SET|CALIPER|MASTER CYLINDER|BRAKE DISK|BRAKE DISC|BRAKE PANEL|BRAKE HOSE|BRAKE ARM|BRAKE CAM)\b/.test(n)) return "brake";
  return cat;
}
/* The site has no "m_engine" marine category: fuel parts go to Fuel system,
   wear parts to Engine wear, the rest (block, covers, brackets, fasteners) to
   Engine & block (m_engine, added by tools/build-equip.js). */
function marineCat(name, cat) {
  const n = name.toUpperCase();
  if (cat !== "m_engine") return cat;
  if (/\b(FUEL|INJECT|NOZZLE|PLUNGER|DELIVERY VALVE|INJECTION)/.test(n)) return "m_fuel";
  if (/\b(PISTON|RING|LINER|BEARING|VALVE|CRANK|CAMSHAFT|ROCKER|PUSH ROD|TAPPET|BUSH|METAL|SEAT|GUIDE|COTTER|BUSHING)/.test(n)) return "m_wear";
  return "m_engine";
}

/* ---------- Rows ---------- */
/* Labels, the owner's manual and the tool kit are not parts (the spec excludes
   tools, labels and stickers); a few were left in the CSVs. */
const SKIP = /^(LABEL\b|PLATE, BATTERY CAUTION|TOOL ASSY|MANUAL\b)/i;
const bike = [], marine = [], skipped = [];
let bi = 0, mi = 0;
for (const [file, kind] of FILES) {
  const rows = parseCSV(fs.readFileSync(path.join(dir, file), "utf8"));
  for (const r of rows) {
    if (!NOTE[r.model_id]) throw new Error("no note for model " + r.model_id);
    if (!/^[0-9A-Z][0-9A-Z-]+$/.test(r.oem)) throw new Error(`bad number ${r.oem} in ${file}`);
    const catalogue_name = cleanCatalogueName(r.catalogue_name);
    if (/NOT SERVICED/i.test(catalogue_name) || SKIP.test(catalogue_name)) { skipped.push(`${r.model_id} ${r.oem} ${catalogue_name}`); continue; }
    const name = buildName(catalogue_name);
    const confirmed = r.status === "confirmed" ? "yes" : r.status === "verify" ? "verify" : null;
    if (!confirmed) throw new Error("bad status " + r.status);
    const row = {
      id: kind === "bike" ? "r" + String(++bi).padStart(4, "0") : "mr" + String(++mi).padStart(4, "0"),
      ...(kind === "marine" ? { vertical: "marine_diesel" } : {}),
      cat: kind === "bike" ? bikeCat(catalogue_name, r.cat, r.diagrams || r.diagram) : marineCat(catalogue_name, r.cat),
      name, oem: r.oem, v: 1, alts: [], fits: [r.model_id], tier: "genuine", price: null,
      note: NOTE[r.model_id], catalogue_name, diagram: r.diagrams || r.diagram,
      askPrice: true, confirmed, added_by: "rti-12438-full-2026",
    };
    (kind === "bike" ? bike : marine).push(row);
  }
}

if (frMissing.size) throw new Error("French names with no translation:\n  " + [...frMissing].join("\n  "));
const line = (a) => "[\n" + a.map(r => JSON.stringify(r)).join(",\n") + "\n]";
const out = "// RTI 12438 complete parts catalogues. GENERATED by tools/gen-rti-full.js from the research CSVs; do not edit.\n" +
  "// One row per catalogue line (model + number). price null + askPrice true; no source, link or photo.\n" +
  "// tools/merge-dealers.js merges RTI_FULL_PARTS into data.js; tools/build-equip.js reads RTI_FULL_MARINE_PARTS.\n" +
  `const RTI_FULL_PARTS = ${line(bike)};\nconst RTI_FULL_MARINE_PARTS = ${line(marine)};\n` +
  "if (typeof module !== 'undefined') module.exports = {RTI_FULL_PARTS, RTI_FULL_MARINE_PARTS};\n";
fs.writeFileSync(path.join(__dirname, "..", "src-data/data-rti-full.js"), out);
console.log(`src-data/data-rti-full.js: ${bike.length} bike rows, ${marine.length} marine rows`);
if (skipped.length) console.log("skipped (not serviced, labels, manual, tool kit):\n  " + skipped.join("\n  "));
