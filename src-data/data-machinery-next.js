/* Heavy machinery expansion from the Maldives registration counts (RTI 12438).
   Read by tools/build-equip.js; never loaded by the site directly.

   MACHINERY_MODELS  new machines. Names carry the brand, as the existing
                     machinery rows in data-marine.js do; the build strips it.
                     empty: true = no parts yet (shows ask-for-price).
   MACHINERY_META    machine type, RTI family registrations and the
                     "common here" flag for the 13 machines already on the site.
   MACHINERY_PARTS   one row per machine + part number. Rows sharing a number
                     with each other or with an existing machinery part merge
                     into one part in the build (fits are combined).
                     status "verify" ships as tier genuine-unverified.
   MACHINERY_NOTES   the whole note of a merged part, by number; replaces the
                     row notes it was merged from where those contradict.

   rti is the RTI 12438 family count; it is data only and never rendered.
   common = family registrations >= 15. No prices, photos or source links. */

/* Step 2 group order for Heavy machinery. */
const MACHINE_TYPES = [
  "Excavators", "Backhoe loaders", "Wheel & skid-steer loaders", "Forklifts", "Cranes",
  "Rollers & compactors", "Reach stackers & telehandlers", "Concrete mixers & pumps",
  "Graders, dozers & road equipment", "Dump trucks", "Other equipment",
];

const MACHINERY_MODELS = [
  // [id, brand, name, machine_type, rti, common, empty]
  ["kobelco-sk380xdlc-10", "Kobelco", "Kobelco SK380XDLC-10 excavator", "Excavators", 97, true],
  ["kobelco-sk350lc-8", "Kobelco", "Kobelco SK350LC-8 / SK350-8 excavator (Hino J08E)", "Excavators", 52, true],
  ["kobelco-sk330-8", "Kobelco", "Kobelco SK330-8 excavator", "Excavators", 18, true],
  ["kobelco-sk220-10", "Kobelco", "Kobelco SK220-10 / SK220XD-10 / SK220XDLC-10 excavator", "Excavators", 24, true],
  ["kobelco-sk50p-6", "Kobelco", "Kobelco SK50P-6 mini excavator (Yanmar)", "Excavators", 32, true],
  ["kobelco-sk75-8", "Kobelco", "Kobelco SK75-8 / SK75SR excavator", "Excavators", 20, true],
  ["kobelco-rk250", "Kobelco", "Kobelco RK250 rough-terrain crane", "Cranes", 36, true, true],
  ["cat-336d-336d2-excavator", "Caterpillar", "Caterpillar 336D / 336D L / 336D2 / 336D2 L excavator", "Excavators", 73, true],
  ["cat-330-excavator", "Caterpillar", "Caterpillar 330 / 330B / 330C / 330D excavator", "Excavators", 45, true, true],
  ["cat-924h-wheel-loader", "Caterpillar", "Caterpillar 924H wheel loader", "Wheel & skid-steer loaders", 22, true],
  ["cat-950h-wheel-loader", "Caterpillar", "Caterpillar 950H wheel loader", "Wheel & skid-steer loaders", 10, false],
  ["jcb-432zx-wheel-loader", "JCB", "JCB 432ZX wheel loader", "Wheel & skid-steer loaders", 45, true],
  ["xcmg-xe60-excavator", "XCMG", "XCMG XE60 / XE60DA / XE60CA / XE60G excavator", "Excavators", 49, true, true],
  ["xcmg-xe35u-xe38u", "XCMG", "XCMG XE35U / XE38U mini excavator", "Excavators", 38, true, true],
  ["komatsu-pc56-7", "Komatsu", "Komatsu PC56-7 mini excavator", "Excavators", 33, true],
  ["toyota-8fd-forklift", "Toyota", "Toyota 8FD25 / 8FD30 diesel forklift (8 series)", "Forklifts", null, true],
  ["toyota-8fd45n-forklift", "Toyota", "Toyota 8FD40N / 8FD45N / 8FD50N diesel forklift", "Forklifts", 18, true],
  ["nissan-forklift", "Nissan / Unicarriers", "Nissan / Unicarriers diesel forklift", "Forklifts", 74, true, true],
  ["bobcat-e35-excavator", "Bobcat", "Bobcat E35 / E32 mini excavator", "Excavators", 15, true],
  ["bobcat-t650-track-loader", "Bobcat", "Bobcat T650 / T630 compact track loader", "Wheel & skid-steer loaders", 10, false],
  ["bobcat-s450-s550-skid-steer", "Bobcat", "Bobcat S450 / S550 skid-steer loader", "Wheel & skid-steer loaders", 6, false],
].map(([id, brand, name, machine_type, rti, common, empty]) =>
  ({ id, vertical: "machinery", brand, name, machine_type, rti, common: !!common, empty: !!empty }));

const MACHINERY_META = {
  // id: [machine_type, rti, common]
  "kobelco-sk200-8":     ["Excavators", 23, true],
  "cat-320d-excavator":  ["Excavators", 28, true],
  "jcb-3dx-backhoe":     ["Backhoe loaders", 66, true],
  "jcb-3cx-14-backhoe":  ["Backhoe loaders", null, false],
  "komatsu-pc200-7":     ["Excavators", 7, false],
  "komatsu-pc200-8":     ["Excavators", null, false],
  "komatsu-pc200-8m0":   ["Excavators", null, false],
  "komatsu-pc210-10m0":  ["Excavators", null, false],
  "komatsu-pc270-8":     ["Excavators", null, false],
  "komatsu-pc300-8m0":   ["Excavators", null, false],
  "komatsu-pc350lc-8m0": ["Excavators", null, false],
  "komatsu-pc450lc-7":   ["Excavators", null, false],
  "hitachi-zx200-3":     ["Excavators", 2, false],
};

const MACHINERY_PARTS = [
  // [model_id, name, oem, cat, status, note]
  ["kobelco-sk350lc-8", "Engine oil filter element", "VHS156072190", "e_filter", "confirmed", "Hino J08E; catalogue prints S1560-72190"],
  ["kobelco-sk350lc-8", "Fuel filter element", "VH23390E0010", "e_filter", "confirmed", "Hino J08E; catalogue prints 23390-E0010 / 23390-E0011"],
  ["kobelco-sk350lc-8", "Fuel / water separator", "FS19551", "e_filter", "verify", "listed on the filters & capacities page as the fuel/water separator; check whether this is the machine maker's own number"],
  ["kobelco-sk350lc-8", "Hydraulic return filter element", "YN52V01011P1", "e_filter", "confirmed", "hydraulic tank, qty 3"],
  ["kobelco-sk350lc-8", "Hydraulic pilot filter", "YN50V00020F1", "e_filter", "confirmed", ""],
  ["kobelco-sk350lc-8", "Hydraulic suction strainer", "LC50V00004S001", "e_filter", "confirmed", ""],
  ["kobelco-sk350lc-8", "Hydraulic tank breather element", "YN57V00004S002", "e_filter", "confirmed", ""],
  ["kobelco-sk350lc-8", "Engine air filter outer", "LC11P00018S003", "e_filter", "confirmed", ""],
  ["kobelco-sk350lc-8", "Engine air filter inner", "LC11P00018S002", "e_filter", "confirmed", ""],
  ["kobelco-sk350lc-8", "Cab A/C filter outer", "YN50V01015P3", "e_filter", "confirmed", ""],
  ["kobelco-sk350lc-8", "Cab A/C filter inner", "YN50V01014P1", "e_filter", "confirmed", ""],
  ["kobelco-sk330-8", "Hydraulic return filter element kit", "LS52V01001R300", "e_kit", "confirmed", "every 1000 h; breaker spec every 250 h"],
  ["kobelco-sk330-8", "Hydraulic suction strainer", "LC50V00004F1", "e_filter", "confirmed", "every 2000 h"],
  ["kobelco-sk330-8", "Hydraulic tank breather element", "YN57V00004S002", "e_filter", "confirmed", ""],
  ["kobelco-sk330-8", "Engine air filter outer", "LC11P00018S003", "e_filter", "confirmed", ""],
  ["kobelco-sk330-8", "Engine air filter inner", "LC11P00018S002", "e_filter", "confirmed", ""],
  ["kobelco-sk330-8", "Engine oil filter cartridge", "YN30T01001P1", "e_filter", "verify", "handbook lists two cartridges in engine-oil / fuel order; which is which to be confirmed"],
  ["kobelco-sk330-8", "Fuel filter cartridge", "YN30T01002P1", "e_filter", "verify", "handbook lists two cartridges in engine-oil / fuel order; which is which to be confirmed"],
  ["kobelco-sk330-8", "Cab A/C filter outer", "YN50V01015P3", "e_filter", "confirmed", ""],
  ["kobelco-sk330-8", "Cab A/C filter inner", "YN50V01014P1", "e_filter", "confirmed", ""],
  ["kobelco-sk330-8", "Engine oil filter element", "VHS156072190", "e_filter", "verify", "same Hino engine family as SK350-8; confirm for SK330-8"],
  ["kobelco-sk330-8", "Fuel filter element", "VH23390E0010", "e_filter", "verify", "same Hino engine family as SK350-8; confirm for SK330-8"],
  ["kobelco-sk330-8", "Hydraulic return filter element", "YN52V01011P1", "e_filter", "verify", "SK350-8 return element; confirm for SK330-8"],
  ["kobelco-sk220-10", "Engine oil filter element", "VHS156072190", "e_filter", "verify", "from the SK200-10 / SK210LC-10 filter list (same -10 generation); confirm for SK220-10"],
  ["kobelco-sk220-10", "Fuel filter element", "VH23390E0050", "e_filter", "verify", "from the SK200-10 / SK210LC-10 filter list; confirm for SK220-10"],
  ["kobelco-sk220-10", "Fuel filter element (second)", "VH23303EV010", "e_filter", "verify", "from the SK200-10 / SK210LC-10 filter list; confirm for SK220-10"],
  ["kobelco-sk220-10", "Hydraulic tank breather element", "YN57V00012S002", "e_filter", "verify", "from the SK200-10 / SK210LC-10 filter list; confirm for SK220-10"],
  ["kobelco-sk220-10", "Hydraulic return filter element", "YN52V01026P1", "e_filter", "confirmed", "kit YN52V01025R100 listed for SK220XD-10"],
  ["kobelco-sk220-10", "Hydraulic return filter element kit", "YN52V01025R100", "e_kit", "confirmed", "listed for SK200-10 / SK220XD-10 / SK250-10"],
  ["kobelco-sk220-10", "Engine air filter outer", "YN11P00029S003", "e_filter", "verify", "from the SK200-10 / SK210LC-10 filter list; confirm for SK220-10"],
  ["kobelco-sk220-10", "Engine air filter inner", "YN11P00073S002", "e_filter", "verify", "from the SK200-10 / SK210LC-10 filter list; confirm for SK220-10"],
  ["kobelco-sk220-10", "Fuel pre-filter / water separator element", "YN21P01157S002", "e_filter", "verify", "kit YN21P01157R100; from the SK200-10 / SK210LC-10 filter list"],
  ["kobelco-sk220-10", "Cab A/C filter outer", "LQ50V01009P1", "e_filter", "verify", "from the SK200-10 / SK210LC-10 filter list"],
  ["kobelco-sk220-10", "Cab A/C filter inner", "LQ50V01007P1", "e_filter", "verify", "from the SK200-10 / SK210LC-10 filter list"],
  ["kobelco-sk380xdlc-10", "Engine oil filter element", "VH15613E0470", "e_filter", "verify", "-10 generation list for SK330-10 / SK350LC-10; confirm for SK380XDLC-10 by serial"],
  ["kobelco-sk380xdlc-10", "Engine oil filter element (alt.)", "VHS156072190", "e_filter", "verify", "-10 generation list for SK330-10 / SK350LC-10; confirm for SK380XDLC-10"],
  ["kobelco-sk380xdlc-10", "Fuel filter element", "VH23390E0050", "e_filter", "verify", "-10 generation list; confirm for SK380XDLC-10"],
  ["kobelco-sk380xdlc-10", "Fuel filter element (second)", "VH23303EV010", "e_filter", "verify", "-10 generation list; confirm for SK380XDLC-10"],
  ["kobelco-sk380xdlc-10", "Hydraulic tank breather element", "YN57V00012S002", "e_filter", "verify", "-10 generation list; confirm for SK380XDLC-10"],
  ["kobelco-sk380xdlc-10", "Hydraulic return filter element", "LC52V01006P1", "e_filter", "verify", "kit LC52V01004R100; -10 generation list; confirm for SK380XDLC-10"],
  ["kobelco-sk380xdlc-10", "Engine air filter outer", "LC11P00052S006", "e_filter", "verify", "-10 generation list; confirm for SK380XDLC-10"],
  ["kobelco-sk380xdlc-10", "Engine air filter inner", "LC11P00052S007", "e_filter", "verify", "-10 generation list; confirm for SK380XDLC-10"],
  ["kobelco-sk380xdlc-10", "Fuel pre-filter / water separator element", "YN21P01157S002", "e_filter", "verify", "kit YN21P01157R100; -10 generation list"],
  ["kobelco-sk380xdlc-10", "Cab A/C filter outer", "LQ50V01009P1", "e_filter", "verify", "-10 generation list"],
  ["kobelco-sk380xdlc-10", "Cab A/C filter inner", "LQ50V01007P1", "e_filter", "verify", "-10 generation list"],
  ["kobelco-sk75-8", "Engine oil filter element (Isuzu engine)", "VI8980756760", "e_filter", "confirmed", "engine-dependent: Yanmar-engine machines use VV12915035153"],
  ["kobelco-sk75-8", "Fuel filter element (Isuzu engine)", "VI8971725491", "e_filter", "confirmed", "engine-dependent: Yanmar-engine machines use VV129A0055800"],
  ["kobelco-sk75-8", "Engine oil filter element (Yanmar engine)", "VV12915035153", "e_filter", "confirmed", "Yanmar-engine variant"],
  ["kobelco-sk75-8", "Fuel filter element (Yanmar engine)", "VV129A0055800", "e_filter", "confirmed", "Yanmar-engine variant"],
  ["kobelco-sk75-8", "Hydraulic tank breather element", "YN57V00004S002", "e_filter", "confirmed", "alt. YN57V00010S002 / YN57V00014S003 by variant"],
  ["kobelco-sk75-8", "Hydraulic filter element", "YR52V01002P2", "e_filter", "confirmed", "qty 2; kit YR52V01004R300"],
  ["kobelco-sk75-8", "Engine air filter outer", "YT11P00009S002", "e_filter", "confirmed", "later variant YT11P00015S005"],
  ["kobelco-sk75-8", "Engine air filter inner", "YT11P00009S007", "e_filter", "confirmed", "later variant YT11P00015S006"],
  ["kobelco-sk75-8", "Fuel filter element (separator)", "LG21P01003S013", "e_filter", "confirmed", "serial LG01-H6617 and after; earlier serials YT21P01006S002"],
  ["kobelco-sk75-8", "Cab A/C filter outer", "YN50V01015P3", "e_filter", "confirmed", ""],
  ["kobelco-sk75-8", "Cab A/C filter inner", "YN50V01014P1", "e_filter", "confirmed", ""],
  ["kobelco-sk50p-6", "Engine oil filter (Yanmar engine)", "129150-35170", "e_filter", "verify", "Yanmar engine; listing quotes this number"],
  ["kobelco-sk50p-6", "Fuel filter element (Yanmar engine)", "123907-55801", "e_filter", "verify", "Yanmar engine; listing quotes this number"],
  ["kobelco-sk50p-6", "Hydraulic filter element kit", "YR52V01004R300", "e_kit", "verify", "listing quotes this number for SK50P-6"],
  ["cat-336d-336d2-excavator", "Engine oil filter (336D)", "1R-1808", "e_filter", "confirmed", "336D / 336D L; or 563-8152 depending on fuel injector serial number"],
  ["cat-336d-336d2-excavator", "Engine oil filter (336D2)", "563-8152", "e_filter", "confirmed", "336D2 / 336D2 L"],
  ["cat-336d-336d2-excavator", "Fuel / water separator element (336D)", "326-1644", "e_filter", "confirmed", "336D / 336D L; every 500 h"],
  ["cat-336d-336d2-excavator", "Fuel filter secondary element", "1R-0762", "e_filter", "confirmed", "336D / 336D L"],
  ["cat-336d-336d2-excavator", "Fuel / water separator element (336D2)", "438-5386", "e_filter", "confirmed", "336D2 / 336D2 L"],
  ["cat-336d-336d2-excavator", "Fuel filter secondary element (336D2)", "422-7587", "e_filter", "confirmed", "336D2 / 336D2 L"],
  ["cat-336d-336d2-excavator", "Fuel filter third element (336D2)", "360-8960", "e_filter", "confirmed", "336D2 / 336D2 L"],
  ["cat-336d-336d2-excavator", "Fuel tank cap filter", "350-7735", "e_filter", "confirmed", "some early KKT / PRF serials use 9X-2205"],
  ["cat-336d-336d2-excavator", "Hydraulic case drain filter", "093-7521", "e_filter", "confirmed", "every 1000 h"],
  ["cat-336d-336d2-excavator", "Hydraulic pilot system filter", "5I-8670", "e_filter", "confirmed", "every 1000 h"],
  ["cat-336d-336d2-excavator", "Hydraulic return filter element", "179-9806", "e_filter", "confirmed", "every 2000 h; 581-0828 high-efficiency option on some D2"],
  ["cat-336d-336d2-excavator", "Hydraulic return filter service kit", "201-9299", "e_kit", "confirmed", "kit includes 179-9806 element"],
  ["cat-336d-336d2-excavator", "Engine air filter primary (standard efficiency)", "142-1339", "e_filter", "confirmed", "serial-dependent; alt. 453-5509 on some serials"],
  ["cat-336d-336d2-excavator", "Engine air filter secondary", "142-1404", "e_filter", "confirmed", "serial-dependent; alt. 471-6955 on some serials"],
  ["cat-336d-336d2-excavator", "Engine air filter primary (alt. serials)", "453-5509", "e_filter", "confirmed", "serial-dependent"],
  ["cat-336d-336d2-excavator", "Engine air filter secondary (alt. serials)", "471-6955", "e_filter", "confirmed", "serial-dependent"],
  ["cat-336d-336d2-excavator", "Precleaner", "130-3280", "e_filter", "confirmed", ""],
  ["cat-336d-336d2-excavator", "Cab fresh air element", "293-1184", "e_filter", "confirmed", ""],
  ["cat-336d-336d2-excavator", "Cab AC / recirculating air filter", "546-0006", "e_filter", "confirmed", ""],
  ["cat-924h-wheel-loader", "Engine oil filter", "462-1171", "e_filter", "confirmed", "every 500 h; 924G / 924K may differ"],
  ["cat-924h-wheel-loader", "Engine crankcase breather element", "273-5711", "e_filter", "confirmed", ""],
  ["cat-924h-wheel-loader", "Fuel filter primary / water separator element", "326-1644", "e_filter", "confirmed", ""],
  ["cat-924h-wheel-loader", "Fuel filter secondary element", "299-8229", "e_filter", "confirmed", ""],
  ["cat-924h-wheel-loader", "Transmission oil filter", "341-6643", "e_filter", "confirmed", ""],
  ["cat-924h-wheel-loader", "Hydraulic filter element", "126-1818", "e_filter", "confirmed", "every 1000 h"],
  ["cat-924h-wheel-loader", "Engine air filter primary", "222-9020", "e_filter", "confirmed", ""],
  ["cat-924h-wheel-loader", "Engine air filter secondary", "222-9021", "e_filter", "confirmed", ""],
  ["cat-924h-wheel-loader", "Hydraulic tank breather", "258-2829", "e_filter", "confirmed", ""],
  ["cat-950h-wheel-loader", "Engine oil filter", "1R-1807", "e_filter", "confirmed", ""],
  ["cat-950h-wheel-loader", "Fuel filter primary / water separator element", "326-1644", "e_filter", "confirmed", "every 500 h"],
  ["cat-950h-wheel-loader", "Fuel filter secondary element", "1R-0762", "e_filter", "confirmed", ""],
  ["cat-950h-wheel-loader", "Transmission oil filter", "341-6643", "e_filter", "confirmed", ""],
  ["cat-950h-wheel-loader", "Engine air filter primary", "245-6375", "e_filter", "confirmed", ""],
  ["cat-950h-wheel-loader", "Engine air filter secondary", "245-6376", "e_filter", "confirmed", ""],
  ["cat-950h-wheel-loader", "Cab air filter", "7X-6041", "e_filter", "confirmed", "qty 2"],
  ["bobcat-e35-excavator", "500 hour filter kit", "7324348", "e_kit", "confirmed", "E32, E32i, E35, E35i"],
  ["bobcat-e35-excavator", "Fuel filter with separator", "6667352", "e_filter", "confirmed", ""],
  ["bobcat-e35-excavator", "Engine oil filter", "6675517", "e_filter", "confirmed", ""],
  ["bobcat-e35-excavator", "Hydraulic oil filter", "6668819", "e_filter", "confirmed", ""],
  ["bobcat-e35-excavator", "Hydraulic oil filter (second)", "7009365", "e_filter", "confirmed", ""],
  ["bobcat-e35-excavator", "Hydraulic tank cap", "6692836", "e_filter", "confirmed", ""],
  ["bobcat-e35-excavator", "Outer air filter", "6672467", "e_filter", "confirmed", ""],
  ["bobcat-t650-track-loader", "500 hour maintenance kit", "7295488", "e_kit", "confirmed", "T630, T650, S630, S650; canister filter version"],
  ["bobcat-t650-track-loader", "Fuel filter with separator", "6667352", "e_filter", "confirmed", ""],
  ["bobcat-t650-track-loader", "Engine oil filter", "6678233", "e_filter", "confirmed", ""],
  ["bobcat-t650-track-loader", "Hydraulic cartridge filter", "6692337", "e_filter", "confirmed", "check your filter type"],
  ["bobcat-t650-track-loader", "Hydraulic cap", "6727475", "e_filter", "confirmed", ""],
  ["bobcat-t650-track-loader", "Outer air filter", "7008043", "e_filter", "confirmed", ""],
  ["bobcat-s450-s550-skid-steer", "500 / 1500 hour maintenance kit", "7333720", "e_kit", "confirmed", "spin-on fan filter version; canister version is a different kit"],
  ["bobcat-s450-s550-skid-steer", "Engine oil filter", "7343102", "e_filter", "confirmed", "supersedes 7012303"],
  ["bobcat-s450-s550-skid-steer", "Fuel filter with separator", "7400454", "e_filter", "confirmed", "supersedes 7023589"],
  ["bobcat-s450-s550-skid-steer", "Outer air filter", "7286322", "e_filter", "confirmed", ""],
  ["bobcat-s450-s550-skid-steer", "Hydraulic cap", "6727475", "e_filter", "confirmed", ""],
  ["toyota-8fd-forklift", "Engine oil filter", "15601-76008-71", "e_filter", "verify", "Toyota forklift oil filter; confirm engine/series"],
  ["toyota-8fd-forklift", "Fuel filter", "23390-64480", "e_filter", "verify", "listed for 8FD25 / 8FD30"],
  ["toyota-8fd-forklift", "Air filter element", "17743-23600-71", "e_filter", "verify", "listed for 5-8 FD/FG 10 to 50 models"],
  ["toyota-8fd45n-forklift", "Engine oil filter", "15601-76008-71", "e_filter", "verify", "Toyota forklift oil filter; confirm engine/series"],
  ["toyota-8fd45n-forklift", "Air filter element", "17743-23600-71", "e_filter", "verify", "listed for 5-8 FD/FG 10 to 50 models"],
  ["komatsu-pc56-7", "Fuel filter element", "22H-04-11240", "e_filter", "verify", "listing quotes this number for PC56-7"],
  ["jcb-432zx-wheel-loader", "500 hour filter kit", "336/F0058", "e_kit", "verify", "listing title: 432ZX 500 hr filter kit; Cummins 6BTA5.9 engine on 2011+ machines"],
  /* Kobelco SK200-8 / SK210LC-8 catalogue filter list, added beside the 8
     existing SK200-8 rows (none deleted). After the rows above so a number
     shared with SK220-10 keeps the SK220-10 name. */
  ["kobelco-sk200-8", "Engine oil filter element", "VHS156004110", "e_filter", "verify", "SK200-8 / SK210LC-8 catalogue filter list; confirm by serial"],
  ["kobelco-sk200-8", "Fuel filter element", "LC21P01019S002", "e_filter", "verify", "SK200-8 / SK210LC-8 catalogue filter list; confirm by serial"],
  ["kobelco-sk200-8", "Air cleaner outer", "YN11P00029S003", "e_filter", "verify", "SK200-8 / SK210LC-8 catalogue filter list; confirm by serial"],
  ["kobelco-sk200-8", "Air cleaner inner", "YN11P00029S002", "e_filter", "verify", "SK200-8 / SK210LC-8 catalogue filter list; confirm by serial"],
  ["kobelco-sk200-8", "Fuel element", "YN21P01068S002", "e_filter", "verify", "SK200-8 / SK210LC-8 catalogue filter list; confirm by serial"],
  ["kobelco-sk200-8", "Fuel element", "YN21P01088S002", "e_filter", "verify", "SK200-8 / SK210LC-8 catalogue filter list; confirm by serial"],
].map(([model, name, oem, cat, status, note], i) => ({
  id: "hm" + String(i + 1).padStart(3, "0"), vertical: "machinery", cat, name, oem, v: 1, alts: [],
  fits: [model], tier: "genuine", confirmed: status, note,
}));

const MACHINERY_NOTES = {
  "VHS156072190": "label confirmed as engine oil filter element against the Kobelco SK350-8 and SK200-10 / SK210LC-10 catalogue filter lists; SK350-8 (Hino J08E) catalogue prints S1560-72190; fit on SK200-8, SK330-8, SK220-10 and SK380XDLC-10 still to be confirmed",
};
