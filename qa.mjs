/* Browser QA: drives the real page and screenshots it. Run: node qa.mjs */
import { chromium } from "playwright";
import { fileURLToPath } from "url";
import path from "path";
import fs from "fs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const url = "file://" + path.join(dir, "index.html");
const shots = path.join(dir, "shots");

let fail = 0;
const ok = (c, m) => { console.log(`  ${c ? "ok  " : "FAIL"} ${m}`); if (!c) fail++; };

/* Links the site may render: the shop WhatsApp, the order mailbox, bearing.wiki,
   same-origin / relative links. Anything else (amanifishing, fiche, dealer and
   maker catalogues) is an outside source link and must never appear. */
const ALLOWED_HREF = /^(https:\/\/(wa\.me|bearing\.wiki)\/|mailto:order@avas\.parts$|#|\.\/|\?|data-equip\.js$)/;
const outsideLinks = (pg, sel) => pg.locator(`${sel} a[href]`).evaluateAll(
  (els, re) => els.map(a => a.getAttribute("href")).filter(h => !new RegExp(re).test(h)), ALLOWED_HREF.source);
const SOURCE_TEXT = /\bSource\b|No source link recorded|amanifishing|bike-parts-honda|https?:\/\//;

/* The API and Turnstile are always mocked: nothing in this run may reach the real network for them. */
const TURNSTILE_STUB = `window.__ts = { render: 0, reset: 0, remove: 0 };
window.turnstile = {
  render(el, o) { window.__ts.render++; window.__ts.o = o; el.innerHTML = '<div class="ts-stub">security check</div>'; setTimeout(() => o.callback("test-token")); return "w1"; },
  /* like the real widget, a reset runs the challenge again and issues a fresh token */
  reset() { window.__ts.reset++; setTimeout(() => window.__ts.o.callback("test-token")); },
  remove() { window.__ts.remove++; },
};`;
async function guard(pg, opts = {}) {
  const net = { turnstile: 0, api: [], unexpected: [], replies: [] };
  /* Playwright tries the most recently added route first, so this catch-all goes in first. */
  await pg.route("https://api.avas.parts/**", r => { net.unexpected.push(r.request().url()); return r.abort(); });
  await pg.route("**/challenges.cloudflare.com/**", r => {
    net.turnstile++;
    return r.fulfill({ status: 200, contentType: "text/javascript", body: TURNSTILE_STUB });
  });
  await pg.route("**/api/orders", r => {
    if (r.request().method() === "OPTIONS")
      return r.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type, idempotency-key", "access-control-allow-methods": "POST" } });
    net.api.push({ url: r.request().url(), headers: r.request().headers(), body: r.request().postDataJSON() });
    const reply = net.replies.shift();
    if (!reply) { net.unexpected.push(r.request().url()); return r.abort(); }
    return r.fulfill({ status: reply.status, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(reply.body) });
  });
  if (opts.checkoutOff) {
    /* data.js ships with onlineCheckout: true on this branch; serve it with the flag off. */
    const src = fs.readFileSync(path.join(dir, "data.js"), "utf8").replace('"onlineCheckout": true', '"onlineCheckout": false');
    await pg.route("**/data.js", r => r.fulfill({ status: 200, contentType: "text/javascript", body: src }));
  }
  return net;
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });

const net1 = await guard(page, { checkoutOff: true });
const errors = [];
page.on("pageerror", e => errors.push("pageerror: " + e.message));
page.on("console", m => { if (m.type() === "error") errors.push("console: " + m.text()); });
const equipReqs = [];
page.on("request", r => { if (r.url().includes("data-equip.js")) equipReqs.push(r.url()); });
const bnfReqs = [];
page.on("request", r => { if (r.url().includes("data-bnf.js")) bnfReqs.push(r.url()); });
const diveReqs = [];
page.on("request", r => { if (r.url().includes("data-dive.js")) diveReqs.push(r.url()); });
const w2Reqs = [];
page.on("request", r => { if (r.url().includes("data-wave2.js")) w2Reqs.push(r.url()); });

await page.goto(url);
await page.waitForTimeout(900);

console.log("\nLoad");
ok(errors.length === 0, "no JS errors" + (errors.length ? " → " + errors.join(" | ") : ""));
const total = await page.locator(".card").count();
ok(total > 100, `catalogue renders (${total} cards)`);
ok(equipReqs.length === 0, "data-equip.js is not requested on the default bike page");
ok(bnfReqs.length === 0, "data-bnf.js is not requested on the default bike page");
ok(diveReqs.length === 0, "data-dive.js is not requested on the default bike page");
ok(w2Reqs.length === 0, "data-wave2.js is not requested on the default bike page");
ok(!(await page.locator("#diveNote").isVisible()), "the diving safety note is not shown on the bike default");
ok(await page.locator('#vertChips [data-vertical="bikes"][aria-pressed="true"]').count() === 1, "category picker shows Bikes selected by default");
ok((await page.locator("#vertChips [data-vertical]").allTextContents()).join("|") === "Motorcycles|Cars & vans|Pick-ups, trucks & buses|Electric bikes & three-wheelers|Outboards|Marine diesel|Jet skis|Generators|Pumps & power products|Heavy machinery|Appliances & tools",
   "What are you fixing? lists the 11 vehicle and machine categories: the three Wave 2 groups after Bikes, Appliances & tools after Heavy machinery");
ok((await page.locator("#prodChips [data-vertical]").allTextContents()).join() ===
   "Bearings,Oil seals,O-rings & X-rings,Filters,Belts,Mechanical seals,Lubricants & greases,Retaining rings,Impellers,Sealants & adhesives,Tools,Other & accessories,Diving",
   "Browse by product lists the 12 catalogue categories and Diving");
ok(await page.locator(".eqcard").count() === 0 && !(await page.locator("#rNote").isVisible()), "no equipment cards or model note on the bike default");
ok(await page.locator(".card .art, .card .nophoto, .card svg[role=img], .card img").count() === 0, "photoless cards have no image area, icon, drawing or stock image");
ok(!/No photo yet/i.test(await page.locator("#grid, .grid").first().textContent()), "no 'No photo yet' label on cards");
ok(await page.locator(".card").evaluateAll(cs => cs.every(c => c.firstElementChild && c.firstElementChild.classList.contains("cardtop"))), "every bike card starts with its name row");
ok(await page.locator("#zoneList").count() === 0 && !/Delivery/.test(await page.locator("footer.foot").textContent()), "flag off: the footer has no Delivery column");
ok(!/every island|nationwide|inhabited island/i.test(await page.locator("body").textContent()), "no every-island / nationwide delivery claims on the page");
await page.screenshot({ path: path.join(shots, "01-home.png"), fullPage: false });

console.log("\nReal photo + broken-photo fallback");
/* IMAGES ships empty; give two parts a photo (one real, one that fails to decode) and re-render.
   A corrupt image fires the same onerror as a 404 without logging a network error. */
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const photoIds = await page.evaluate(png => {
  const ids = [...document.querySelectorAll(".card .addbtn")].slice(0, 3).map(b => b.dataset.add);
  IMAGES[ids[0]] = png; IMAGES[ids[1]] = "data:image/jpeg;base64,bm90IGFuIGltYWdl";
  renderResults();
  return ids;
}, PNG);
await page.waitForTimeout(400);
const cardOf = id => page.locator(".card", { has: page.locator(`[data-add="${id}"]`) });
ok(await cardOf(photoIds[0]).locator(".art > img").count() === 1 && await cardOf(photoIds[0]).locator(".art > img").evaluate(i => i.complete && i.naturalWidth > 0),
   "a part with a real photo shows it in the thumb");
ok(await cardOf(photoIds[0]).locator(".art").evaluate(a => a.children.length === 1 && a.textContent.trim() === ""), "the photo thumb holds only the image");
ok(await cardOf(photoIds[1]).locator(".art, img").count() === 0, "a photo that fails to load leaves no thumb, no broken image and no label");
ok(await cardOf(photoIds[1]).evaluate(c => c.firstElementChild.classList.contains("cardtop")), "the failed-photo card starts with its name row, like a photoless card");
ok(await cardOf(photoIds[2]).locator(".art").count() === 0, "untouched photoless card still has no image area");
const pArt = await cardOf(photoIds[0]).locator(".art").boundingBox(), pCard = await cardOf(photoIds[0]).boundingBox();
ok(pArt.height <= 64 && pArt.height < pCard.height / 4, `real-photo thumb stays modest (${Math.round(pArt.height)}px of a ${Math.round(pCard.height)}px card)`);
const rowTops = await page.locator(".card").evaluateAll(cs => cs.slice(0, 6).map(c => { const r = c.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; }));
const sameRow = rowTops.filter(r => r[0] === rowTops[0][0]);
ok(sameRow.length > 1 && sameRow.every(r => r[1] === sameRow[0][1]), "cards in the first row (photo and no photo) line up at the same height");
await page.screenshot({ path: path.join(shots, "01b-photo-and-fallback.png"), fullPage: false });
await page.evaluate(ids => { delete IMAGES[ids[0]]; delete IMAGES[ids[1]]; renderResults(); }, photoIds);
await page.waitForTimeout(200);
ok(await page.locator(".card .art").count() === 0, "removing the photos returns the cards to blank");

console.log("\nBike picker");
await page.click('[data-brand="Honda"]');
await page.waitForTimeout(250);
ok(await page.locator("#modelRow").isVisible(), "model row appears after picking a make");
const hondaN = await page.locator(".card").count();
ok(hondaN > 0 && hondaN < total, `Honda narrows the list (${hondaN} parts)`);

const WAVE = "honda-wave125i-th-2018-2022-k73";
await page.click(`[data-model="${WAVE}"]`);
await page.waitForTimeout(250);
const waveN = await page.locator(".card").count();
ok(waveN > 0 && waveN < hondaN, `Wave 125i narrows further (${waveN} parts)`);
ok((await page.locator("#rTitle").textContent()).includes("Wave 125i"), "heading names the bike");

console.log("\nPrices");
const pricedCards = page.locator(".card:has(.price .amt)");
const askCards = page.locator(".card:has(.price .asklab)");
ok(await pricedCards.count() > 0 && await pricedCards.first().isVisible(), `priced cards shown (${await pricedCards.count()})`);
ok(await askCards.count() > 0 && await askCards.first().isVisible(), `"Ask for price" cards shown (${await askCards.count()})`);
ok((await askCards.first().locator(".price").textContent()).trim() === "Ask for price", "ask card reads \"Ask for price\"");
const gridText = await page.locator("#grid").textContent();
ok(!/NaN|MVR\s*0(?![0-9.,])/.test(gridText), "no NaN or MVR 0 on any card");
await page.screenshot({ path: path.join(shots, "02-bike-selected.png") });

console.log("\nFitment correctness");
// Every visible card must fit the selected Wave 125i or be universal.
const bad = await page.evaluate((wave) => {
  const ok = new Set(PARTS.filter(p => p.universal || p.fits.includes(wave)).map(p => p.id));
  return [...document.querySelectorAll(".card [data-detail]")].map(e => e.dataset.detail).filter(id => !ok.has(id));
}, WAVE);
ok(bad.length === 0, "no part shown that does not fit the selected bike" + (bad.length ? " → " + bad.join(", ") : ""));

console.log("\nCategory rail");
await page.click('[data-cat="brake"]');
await page.waitForTimeout(200);
const brakeN = await page.locator(".card").count();
ok(brakeN > 0 && brakeN < waveN, `Brakes category filters (${brakeN} parts)`);
await page.click('[data-cat=""]');
await page.waitForTimeout(200);

console.log("\nPart detail + interchange");
// Priced Wave parts are all universal stock (no structured number), so the
// decoder is checked on an ask-for-price Wave part with a group-family-variant number.
const pricedId = await pricedCards.first().locator("[data-detail]").getAttribute("data-detail");
const askId = await page.evaluate(() => [...document.querySelectorAll(".card")]
  .filter(c => c.querySelector(".price .asklab"))
  .map(c => PARTS.find(p => p.id === c.querySelector("[data-detail]").dataset.detail))
  .find(p => /^\d{5}-[0-9A-Z]{3}-[0-9A-Z]+$/.test(p.oem)).id);
const pricedPart = await page.evaluate(id => PARTS.find(p => p.id === id), pricedId);
await page.click(`[data-detail="${pricedId}"]`);
await page.waitForTimeout(400);
ok(await page.locator("#detail.on").isVisible(), "detail drawer opens");
const dbody = await page.locator("#detailBody").textContent();
ok(dbody.includes("MVR") && !dbody.includes("Ask for price"), "priced detail shows its MVR price");
ok(dbody.includes("Same job, other model families"), "interchange section shown");
ok(dbody.includes("Fits these bikes"), "fitment list shown");
await page.screenshot({ path: path.join(shots, "03-part-detail.png") });

console.log("\nOrdering");
ok(await page.locator("#cartOpen").getAttribute("aria-label") === "Cart" && await page.locator("#cartOpen > svg[aria-hidden=\"true\"]").count() === 1 && !/Cart/i.test(await page.locator("#cartOpen").textContent()), "header button is a cart icon labelled \"Cart\" for screen readers, with no visible \"Cart\" text");
ok((await page.locator("#detailBody [data-add]").textContent()).trim() === "Add to cart", "part button reads \"Add to cart\"");
await page.click('#detailBody [data-add]');
await page.waitForTimeout(300);
ok((await page.locator("#cartN").textContent()).trim() === "1", "priced part added to the order");
await page.click('#detail [data-close]');
await page.waitForTimeout(300);

await page.click(`[data-detail="${askId}"]`);
await page.waitForTimeout(400);
const askBody = await page.locator("#detailBody").textContent();
ok(askBody.includes("Ask for price") && askBody.includes("confirm the price on WhatsApp"), "ask-for-price detail explains the price is confirmed on WhatsApp");
ok(askBody.includes("How to read this number"), "part-number decoder shown");
await page.screenshot({ path: path.join(shots, "03b-ask-detail.png") });
await page.click('#detailBody [data-add]');
await page.waitForTimeout(300);
ok((await page.locator("#cartN").textContent()).trim() === "2", "ask-for-price part added to the order");
await page.click('#detail [data-close]');
await page.waitForTimeout(300);

await page.click("#cartOpen");
await page.waitForTimeout(400);
ok(await page.locator("#cart.on").isVisible(), "order drawer opens");
ok((await page.locator("#cart .dhead h3").textContent()).trim() === "Cart" && await page.locator("#cart").getAttribute("aria-label") === "Cart", "drawer heading and label read \"Cart\"");
ok(await page.evaluate(() => SHOP.onlineCheckout) === false, "flag forced off for the WhatsApp run");
ok(await page.locator("#goBtn").isVisible() && !(await page.locator("#coOpen").isVisible()),
   "flag off: WhatsApp send button shown, no Checkout button");
ok(await page.locator("#goBtn").isDisabled(), "send is blocked until name and phone are given");
ok(await page.locator("#cartBody .lp.ask").count() === 1 &&
   (await page.locator("#cartBody .lp.ask").textContent()).trim() === "price to confirm",
   "ask-for-price line reads \"price to confirm\"");

await page.fill("#custName", "Ahmed Nadheem");
await page.fill("#custPhone", "7712345");
await page.fill("#custIsland", "MV Sea Star, North Harbour");
ok(JSON.stringify(await page.locator("#zone option").allTextContents()) === JSON.stringify(["Malé — Free", "Hulhumalé — Free", "Boats (harbour drop-off) — Free"]),
   "flag off: delivery select offers only the three free destinations");
await page.selectOption("#zone", "boats");
await page.waitForTimeout(300);
ok(!(await page.locator("#goBtn").isDisabled()), "send unlocks once contact details are filled");

const sub = await page.locator("#tSub").textContent();
const del = await page.locator("#tDel").textContent();
const gst = await page.locator("#tGst").textContent();
const all = await page.locator("#tAll").textContent();
const num = s => +String(s).replace(/[^0-9]/g, "");
ok(num(sub) === pricedPart.price, `subtotal counts only the priced line (MVR ${sub} = ${pricedPart.price})`);
ok(del.trim() === "Free", `delivery to boats is free (${del})`);
ok(num(gst) === Math.round((num(sub) + num(del)) * 0.08), "GST computed on priced goods plus delivery");
ok(all.includes("+ prices to confirm"), `total flags prices to confirm (${all})`);
ok(num(all) === num(sub) + num(del) + num(gst), "total adds up, excluding the unpriced line");
ok(await page.locator("#tAskRow").isVisible() && (await page.locator("#tAsk").textContent()).trim() === "1 item",
   "\"Price to confirm: 1 item\" row shown");
await page.screenshot({ path: path.join(shots, "04-order.png") });

console.log("\nWhatsApp order");
await page.evaluate(() => { window.open = (u) => { window.__wa = u; return null; }; });
await page.click("#goBtn");
await page.waitForTimeout(300);
const wa = await page.evaluate(() => window.__wa || "");
ok(wa.startsWith("https://wa.me/9609600000?text="), "order link targets the shop's WhatsApp number");
const waText = decodeURIComponent(wa.split("?text=")[1] || "");
ok(waText.includes("— price to confirm"), "WhatsApp text marks the unpriced line \"price to confirm\"");
ok(waText.includes(`MVR ${pricedPart.price.toLocaleString("en-US")}`) || waText.includes(`MVR ${pricedPart.price}`), "WhatsApp text prices the priced line");
ok(/\*Total: MVR [0-9,.]+ \+ prices to confirm\*/.test(waText), "WhatsApp total notes \"+ prices to confirm\"");
ok(waText.includes("Price to confirm: 1 item"), "WhatsApp text counts the items to confirm");
ok(waText.includes("Delivery (Boats (harbour drop-off)): Free") && waText.includes("Address: MV Sea Star, North Harbour"), "WhatsApp text: free delivery to boats and the vessel address");

console.log("\nQuantity control");
await page.click(`#cartBody [data-q="${pricedId}|2"]`);
await page.waitForTimeout(250);
const sub2 = await page.locator("#tSub").textContent();
ok(num(sub2) === num(sub) * 2, "quantity increase doubles the subtotal");
await page.click(`#cartBody [data-q="${askId}|2"]`);
await page.waitForTimeout(250);
ok(num(await page.locator("#tSub").textContent()) === num(sub2), "ask-for-price quantity does not change the subtotal");
ok((await page.locator("#tAsk").textContent()).trim() === "2 items", "price-to-confirm count follows quantity");
await page.click('#cart [data-close]');
await page.waitForTimeout(300);

console.log("\nHero: Mv Suruhee, Dhivehi headline, search under the headline");
ok(fs.existsSync(path.join(dir, "fonts", "MvSuruhee-Bold.ttf")) && fs.statSync(path.join(dir, "fonts", "MvSuruhee-Bold.ttf")).size === 46288, "fonts/MvSuruhee-Bold.ttf is in the repo (46,288 bytes)");
for (const [w, h, scale] of [[1400, 900, 1], [768, 1000, 1], [390, 844, 2]]) {
  const hp = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale, isMobile: w < 500, hasTouch: w < 500 });
  await guard(hp);
  await hp.goto(url);
  await hp.waitForTimeout(500);
  const f = await hp.evaluate(async () => {
    await document.fonts.load('700 20px "Mv Suruhee"', "ސ");
    await document.fonts.ready;
    const faces = [...document.fonts].filter(x => x.family.replace(/"/g, "") === "Mv Suruhee");
    const dv = document.querySelector(".hero-dv"), kdv = document.querySelector(".kicker .dv");
    return {
      faces: faces.length, loaded: faces.some(x => x.status === "loaded"), weight: faces[0] && faces[0].weight,
      check: document.fonts.check('700 20px "Mv Suruhee"', "ސ"),
      dvFamily: getComputedStyle(dv).fontFamily, dvWeight: getComputedStyle(dv).fontWeight, kWeight: getComputedStyle(kdv).fontWeight,
      latin: [".hero h1", "#q", ".logo-en", "#cartOpen", ".kicker"].map(s => getComputedStyle(document.querySelector(s)).fontFamily),
    };
  });
  ok(f.faces === 1 && f.loaded && f.check && f.weight === "700", `${w}px: @font-face "Mv Suruhee" (700) is present and loaded`);
  ok(/^"?Mv Suruhee"?,/.test(f.dvFamily) && f.dvWeight === "700" && f.kWeight === "700", `${w}px: Thaana text uses Mv Suruhee at its only weight, 700 (${f.dvFamily.split(",")[0]} ${f.dvWeight})`);
  ok(f.latin.every(ff => !/Suruhee|Thaana/.test(ff)), `${w}px: headline, search, logo, Cart and kicker keep the English fonts`);
  const dvl = hp.locator(".hero .hero-dv");
  ok(await dvl.isVisible() && (await dvl.innerText()).replace(/\s+/g, " ").trim() === "ސީދާ ދިމާވާ ޕާޓް ހޯދާ" && await dvl.getAttribute("dir") === "rtl" && await dvl.getAttribute("lang") === "dv",
     `${w}px: "ސީދާ ދިމާވާ ޕާޓް ހޯދާ" is visible in the hero, lang="dv" dir="rtl"`);
  ok(await hp.evaluate(() => getComputedStyle(document.querySelector(".hero-dv")).direction) === "rtl", `${w}px: the Dhivehi line lays out right to left`);
  const bx = async sel => hp.locator(sel).first().boundingBox();
  const [h1, dvb, q, vrow, bar, logo, cart] = await Promise.all([".hero h1", ".hero-dv", "#q", ".vrow", "header.bar", ".logo", "#cartOpen"].map(bx));
  ok(await hp.locator("header.bar #q, header.bar .searchwrap").count() === 0 && await hp.locator(".hero #q").count() === 1, `${w}px: #q is in the hero, not inside header.bar`);
  const hero = await bx(".hero");
  const low = Math.max(h1.y + h1.height, dvb.y + dvb.height);
  ok(q.y >= low - 1 && vrow.y >= q.y + q.height, `${w}px: order is headlines → search → "What are you fixing?"`);
  ok(Math.abs(q.x - h1.x) <= 2, `${w}px: search shares the English headline's left edge`);
  if (w > 640) {
    ok(dvb.x >= h1.x + h1.width + 1 && Math.abs((dvb.x + dvb.width) - (hero.x + hero.width)) <= 2 && dvb.y < h1.y + h1.height && h1.y < dvb.y + dvb.height,
       `${w}px: Dhivehi headline sits on the right, opposite the English one, no overlap (h1 ends ${Math.round(h1.x + h1.width)}, dv ${Math.round(dvb.x)}–${Math.round(dvb.x + dvb.width)}, hero right ${Math.round(hero.x + hero.width)})`);
  } else {
    ok(dvb.y >= h1.y + h1.height - 1 && Math.abs(dvb.x - h1.x) <= 2 && dvb.x + dvb.width <= hero.x + hero.width + 1,
       `${w}px: headlines stack cleanly, Dhivehi under English on its left edge, no overlap`);
  }
  const st = await hp.evaluate(() => {
    const cs = s => getComputedStyle(document.querySelector(s));
    // Glyph ink per line (canvas metrics placed by half-leading), not the font's content area.
    const inkOf = sel => {
      const el = document.querySelector(sel), d = getComputedStyle(el), box = el.getBoundingClientRect();
      const c = document.createElement("canvas").getContext("2d");
      c.font = `${d.fontWeight} ${d.fontSize} ${d.fontFamily}`;
      const lh = parseFloat(d.lineHeight);
      const ink = el.innerText.split("\n").map((t, i) => {
        const m = c.measureText(d.textTransform === "uppercase" ? t.toUpperCase() : t);
        const base = box.top + i * lh + (lh - m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + m.fontBoundingBoxAscent;
        const top = base - m.actualBoundingBoxAscent, bottom = base + m.actualBoundingBoxDescent;
        return { top, bottom, mid: (top + bottom) / 2 };
      });
      return { ink, lh, box, d };
    };
    const en = inkOf(".hero h1"), dv = inkOf(".hero-dv"), { box, lh, d } = dv;
    return { h1: cs(".hero h1").fontSize, dv: d.fontSize, h1em: cs(".hero h1 em").color, dvem: cs(".hero-dv em").color,
             h1c: cs(".hero h1").color, dvc: d.color, lines: dv.ink.length, enLines: en.ink.length, en: en.ink, dvInk: dv.ink,
             clip: d.overflow !== "visible" || Math.abs(box.height - dv.ink.length * lh) > 1 ||
                   dv.ink.some(k => k.top < box.top - 1 || k.bottom > box.bottom + 1) || dv.ink[0].bottom >= dv.ink[1].top };
  });
  const r1 = n => n.toFixed(1);
  if (w > 640) {
    const [e1, e2] = st.en, [d1, d2] = st.dvInk;
    ok(st.enLines === 2 && Math.abs(d1.top - e1.top) <= 3 && Math.abs(d2.bottom - e2.bottom) <= 3,
       `${w}px: the Dhivehi block's glyph ink spans the English block's (tops ${r1(d1.top)} vs ${r1(e1.top)}, bottoms ${r1(d2.bottom)} vs ${r1(e2.bottom)})`);
    ok(Math.abs(d1.mid - e1.mid) <= 3 && Math.abs(d2.mid - e2.mid) <= 3,
       `${w}px: each Dhivehi line shares its English line's centre (line 1 ${r1(d1.mid)} vs ${r1(e1.mid)}, line 2 ${r1(d2.mid)} vs ${r1(e2.mid)})`);
    ok(parseFloat(st.dv) < parseFloat(st.h1), `${w}px: Dhivehi is set smaller than the English to match its cap height (${st.dv} vs ${st.h1})`);
  } else {
    ok(parseFloat(st.dv) >= 20 && parseFloat(st.dv) <= parseFloat(st.h1), `${w}px: stacked Dhivehi stays readable and no larger than the English (${st.dv} vs ${st.h1})`);
  }
  ok(st.dvem === st.h1em && st.dvc === st.h1c, `${w}px: Dhivehi headline colours match the English (top ${st.dvc}, bottom ${st.dvem})`);
  ok(st.lines === 2 && !st.clip, `${w}px: Dhivehi headline is two lines whose glyph ink (diacritics included) stays inside its box without the lines touching`);
  ok(q.height >= 48 && (w < 500 ? q.width >= w - 40 : q.width >= 600), `${w}px: search is prominent (${Math.round(q.width)}×${Math.round(q.height)})`);
  ok(Math.abs((logo.y + logo.height / 2) - (cart.y + cart.height / 2)) < 6 && logo.x < 40 && cart.x + cart.width > w - 40 && cart.height >= 40 && bar.height <= 64,
     `${w}px: header is one row, logo left and Cart right (${Math.round(bar.height)}px tall, Cart ${Math.round(cart.height)}px)`);
  ok(await hp.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth) <= 1, `${w}px: no horizontal overflow`);
  ok(!(await hp.locator("main").innerText()).includes("Every scooter on these islands"), `${w}px: the scooter intro paragraph stays removed`);
  if (w > 500) {
    await hp.mouse.wheel(0, 1600);
    await hp.waitForTimeout(300);
    await hp.keyboard.press("/");
    await hp.waitForTimeout(300);
    const qb = await bx("#q"), bb = await bx("header.bar");
    ok(await hp.evaluate(() => document.activeElement.id) === "q" && qb.y >= bb.y + bb.height && qb.y + qb.height <= h, "\"/\" from far down the page scrolls the search back into view, clear of the sticky bar, and focuses it");
  }
  await hp.close();
}

console.log("\nShop view only");
ok(await page.locator("#modeSwitch, [data-skin]").count() === 0, "no #modeSwitch and no data-skin buttons");
ok(await page.locator("header.bar button", { hasText: /^\s*(Shop|Counter)\s*$/ }).count() === 0, "no Shop or Counter button in the header");
ok(await page.getAttribute("html", "data-skin") === null, "no skin attribute on <html>");
ok(await page.locator(".staffbox").count() === 0, "no staffbox in the DOM");
ok(!/\b(Cost|Margin|Re-order|Bin)\b/.test(await page.locator("#grid").innerText()), "cards show no cost, margin, re-order or bin");
{
  const ps = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(ps);
  await ps.goto(url);
  await ps.evaluate(() => localStorage.setItem("avas.skin", "staff"));
  await ps.reload();
  await ps.waitForTimeout(700);
  ok(await ps.getAttribute("html", "data-skin") === null && await ps.locator(".staffbox").count() === 0, "a stored avas.skin=staff turns nothing on");
  await ps.close();
}

console.log("\nSearch");
await page.click("#clearBtn");
await page.waitForTimeout(200);
await page.fill("#q", "23100");
await page.waitForTimeout(350);
const beltN = await page.locator(".card").count();
ok(beltN >= 6, `searching a group code finds every drive belt (${beltN})`);

await page.fill("#q", "23100K36J01");
await page.waitForTimeout(350);
ok(await page.locator(".card").count() === 1, "searching a part number without dashes finds the exact part");

await page.fill("#q", "brake pad pcx");
await page.waitForTimeout(350);
const bp = await page.locator(".card").count();
ok(bp > 0, `plain-language search works (${bp} results for "brake pad pcx")`);
await page.screenshot({ path: path.join(shots, "06-search.png") });

console.log("\nMobile");
await page.setViewportSize({ width: 390, height: 844 });
await page.fill("#q", "");
await page.waitForTimeout(400);
const overflow = await page.evaluate(() =>
  document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok(overflow <= 1, `no horizontal overflow at 390px (${overflow}px)`);
await page.screenshot({ path: path.join(shots, "07-mobile.png"), fullPage: false });

console.log("\nPersistence");
await page.reload();
await page.waitForTimeout(700);
ok((await page.locator("#cartN").textContent()).trim() === "4", "order survives a page reload");


/* ================= Marine & equipment ================= */
await page.setViewportSize({ width: 1400, height: 1000 });
const cardIds = () => page.evaluate(() => [...document.querySelectorAll(".card [data-detail]")].map(e => e.dataset.detail));

console.log("\nCategory picker — every non-bike category");
const reqsBefore = equipReqs.length;   // the search step above may have loaded it in the previous page instance
const VERTS = ["outboards", "marine_diesel", "jetski", "generators", "pumps", "machinery", "appliances"];
for (const v of VERTS) {
  await page.click(`[data-vertical="${v}"]`);
  await page.waitForSelector("#brandChips [data-brand]", { timeout: 10000 });
  await page.waitForTimeout(150);
  const brands = await page.locator("#brandChips [data-brand]").count();
  /* first make that has a model with parts (any make with only empty entries is skipped) */
  const firstBrand = await page.evaluate((v) => [...document.querySelectorAll("#brandChips [data-brand]")]
    .findIndex(b => EQ.models.some(m => m.vertical === v && m.brand === b.dataset.brand && EQ.parts.some(p => p.fits.includes(m.id)))), v);
  await page.locator("#brandChips [data-brand]").nth(firstBrand).click();
  await page.waitForTimeout(200);
  const models = await page.locator("#modelChips [data-model]").count();
  /* skip empty engine entries (0 parts); none ship now, see the SeaPro 15 check below */
  const firstFull = await page.locator("#modelChips [data-model]").evaluateAll(els =>
    els.findIndex(e => !/ask for price/i.test((e.querySelector(".cc") || {}).textContent || "")));
  await page.locator("#modelChips [data-model]").nth(firstFull).click();
  await page.waitForTimeout(200);
  const cards = await page.locator(".card").count();
  const ask = await page.locator(".card:has(.price .asklab)").count();
  const wrongV = await page.locator(`.card:not([data-vert="${v}"])`).count();
  const rail = await page.locator("#catWrap .catbtn").count();
  ok(brands > 0 && models > 0 && cards > 0, `${v}: make chips (${brands}), model chips (${models}), cards (${cards})`);
  ok(ask === cards && wrongV === 0, `${v}: every card is ask-for-price and from this category`);
  ok(rail >= 2, `${v}: category rail lists categories (${rail - 1})`);
  ok(await page.locator("#catWrap .catbtn .k").count() === 0 &&
     await page.locator("#catWrap .catbtn").evaluateAll(els => els.every(e => !/\d\s*$/.test(e.textContent.trim()))),
     `${v}: sidebar category buttons show no count numbers`);
}
ok(equipReqs.length - reqsBefore === 1, `data-equip.js loaded once, on demand (${equipReqs.length - reqsBefore} request)`);

console.log("\nExact-model fitment");
const pickModel = async (v, brand, model) => {
  await page.click(`[data-vertical="${v}"]`);
  await page.waitForTimeout(150);
  await page.click(`#brandChips [data-brand="${brand}"]`);
  await page.waitForTimeout(150);
  await page.click(`#modelChips [data-model="${model}"]`);
  await page.waitForTimeout(250);
};
const EXACT = [
  ["outboards", "Yamaha", "yamaha-f250-f300-v6-4.2l-2010", "F250"],
  ["marine_diesel", "Yanmar", "yanmar-6hym-wet", "6HYM"],
  ["generators", "Cummins", "cummins-kta50g3-genset", "KTA50G3"],
  ["machinery", "Komatsu", "komatsu-pc200-8", "PC200-8"],
  ["appliances", "Makita", "makita-9553b", "9553B"],
  ["pumps", "Honda", "honda-wb30xt-water-pump", "WB30XT3"],
];
for (const [v, brand, model, word] of EXACT) {
  await pickModel(v, brand, model);
  const ids = await cardIds();
  const misfit = await page.evaluate(([ids, model]) => ids.filter(id => !PART_BY_ID[id].fits.includes(model)), [ids, model]);
  const title = await page.locator("#rTitle").textContent();
  ok(ids.length > 0 && misfit.length === 0, `${word}: ${ids.length} parts, all fit ${model}` + (misfit.length ? " → " + misfit.join(", ") : ""));
  ok(title.includes(word), `${word}: heading names the machine (${title})`);
}
/* WB30XT3 is the last one picked: model note + serial notice */
ok(await page.locator("#rNote").isVisible() && (await page.locator("#rNote").textContent()).includes("WB30XT3-DR"),
   "model note shows the honda.mv model number and fiche note");
ok(await page.locator(".eqcard .serialnote").count() > 0, "\"Check frame/serial number\" notice shown on serial-dependent parts");
ok((await page.locator("#step2Label").textContent()).includes("pump or engine"), "step 2 label adapts to the category");

console.log("\nUnverified numbers");
await pickModel("marine_diesel", "Cummins", "cummins-marine-qsm");
const unv = page.locator(".eqcard .unver");
ok(await unv.count() > 0 && (await unv.first().textContent()).includes("Number to be confirmed"), `"Number to be confirmed — verify" badge on unverified numbers (${await unv.count()})`);

console.log("\nPart numbers as printed");
await pickModel("machinery", "JCB", "jcb-3cx-14-backhoe");
const slashOem = await page.evaluate(() => [...document.querySelectorAll(".eqcard .plate .val")].map(e => e.textContent).find(t => t.includes("/")));
ok(!!slashOem, `slash part number kept as printed (${slashOem})`);

console.log("\nEquipment detail drawer");
await pickModel("outboards", "Yamaha", "yamaha-f250-f300-v6-4.2l-2010");
const eqId = (await cardIds())[0];
const eqPart = await page.evaluate(id => { const p = PART_BY_ID[id]; return { oem: p.oem, name: p.name }; }, eqId);
await page.click(`[data-detail="${eqId}"]`);
await page.waitForTimeout(400);
const eqBody = await page.locator("#detailBody").textContent();
ok(eqBody.includes(eqPart.oem), `detail shows the number as printed (${eqPart.oem})`);
ok(eqBody.includes("Fits these engines") && eqBody.includes("F250 / F300"), "detail lists the engines it fits by name");
ok(eqBody.includes("Ask for price") && eqBody.includes("confirm the price on WhatsApp"), "detail: ask for price, confirmed on WhatsApp");
ok(await page.locator("#detailBody .srclink, #detailBody .srclist").count() === 0 && (await outsideLinks(page, "#detail")).length === 0 &&
   !SOURCE_TEXT.test(eqBody), "detail has no Source section and no outside link");
ok(!/undefined|NaN|\bnull\b|an unlisted/.test(eqBody), "detail shows no garbage (undefined / NaN / null / bike decoder)");
await page.screenshot({ path: path.join(shots, "08-equipment-detail.png") });

console.log("\nEquipment ordering");
await page.click("#detail [data-close]");
await page.waitForTimeout(300);
await page.click("#cartOpen");
await page.waitForTimeout(300);
const subBefore = await page.locator("#tSub").textContent();
const cartBefore = +(await page.locator("#cartN").textContent());
await page.click('#cart [data-close]');
await page.waitForTimeout(300);
await page.click(`.card [data-add="${eqId}"]`);
await page.waitForTimeout(300);
ok(+(await page.locator("#cartN").textContent()) === cartBefore + 1, "equipment part added to the order");
await page.click("#cartOpen");
await page.waitForTimeout(400);
const eqLine = page.locator("#cartBody .line", { hasText: eqPart.oem });
ok(await eqLine.count() === 1 && (await eqLine.locator(".lp").textContent()).trim() === "price to confirm", "equipment line reads \"price to confirm\"");
ok((await page.locator("#tSub").textContent()) === subBefore, "equipment line does not change the subtotal");
await page.fill("#custName", "Ibrahim Shareef");
await page.fill("#custPhone", "7798765");
await page.waitForTimeout(200);
await page.evaluate(() => { window.open = (u) => { window.__wa = u; return null; }; });
await page.click("#goBtn");
await page.waitForTimeout(300);
const waEq = decodeURIComponent((await page.evaluate(() => window.__wa || "")).split("?text=")[1] || "");
ok(waEq.includes(`${eqPart.oem} — price to confirm`), "WhatsApp text has the OEM number marked \"price to confirm\"");
ok(waEq.includes("For: Yamaha F250 / F300 V6 4.2L 250–300 hp (2010+)"), "WhatsApp text names the engine the part is for");
await page.click('#cart [data-close]');
await page.waitForTimeout(300);

console.log("\nNo counter view on equipment");
ok(await page.locator(".eqcard").count() > 0 && await page.locator(".eqcard .staffbox").count() === 0, "equipment cards have no staffbox");
ok(await page.locator(".eqcard .moreb").first().textContent() === "Fitment & notes →", "equipment card button reads \"Fitment & notes →\"");

console.log("\nBack to bikes");
await page.click('[data-vertical="bikes"]');
await page.waitForTimeout(300);
ok(await page.locator(".eqcard").count() === 0 && await page.locator(".card").count() === total, `bike catalogue restored (${total} cards)`);
ok(await page.locator("#lede, .hero p.lede").count() === 0, "bikes: no intro paragraph (#lede) is rendered");
await page.click('[data-brand="Honda"]');
await page.waitForTimeout(250);
await page.click(`[data-model="${WAVE}"]`);
await page.waitForTimeout(250);
ok(await page.locator(".card").count() === waveN, `Wave 125i shows the same ${waveN} parts as before`);
const bad2 = await page.evaluate((wave) => {
  const ok = new Set(PARTS.filter(p => p.universal || p.fits.includes(wave)).map(p => p.id));
  return [...document.querySelectorAll(".card [data-detail]")].map(e => e.dataset.detail).filter(id => !ok.has(id));
}, WAVE);
ok(bad2.length === 0, "no part shown that does not fit the Wave after switching back");
ok((await page.locator("#rTitle").textContent()).includes("Wave 125i"), "heading names the bike again");
await page.click("#clearBtn");
await page.waitForTimeout(200);

console.log("\nNew makes and dealer models");
const fitCheck = (want) => page.evaluate((want) =>
  [...document.querySelectorAll(".card [data-detail]")].map(e => PART_BY_ID[e.dataset.detail])
    .filter(p => !p.universal && !p.fits.some(f => want.includes(f))).map(p => p.id), want);
await page.click('#brandChips [data-brand="CFMoto"]');
await page.waitForTimeout(250);
const cfIds = await page.evaluate(() => MODELS.filter(m => m.brand === "CFMoto").map(m => m.id));
const cfN = await page.locator(".card").count();
ok(cfN > 0 && (await fitCheck(cfIds)).length === 0, `CFMoto make shows CFMoto parts (${cfN})`);
ok(await page.locator('#brandChips [data-brand="Keeway"]').count() === 1, "Keeway make chip shown");
/* Suzuki had no bike models until the GN125 (RTI 12438 preview); a make chip
   shows only when the make has models. */
ok(await page.locator('#brandChips [data-brand="Suzuki"]').count() === 1, "Suzuki make chip shown now that the GN125 is listed");
ok(await page.evaluate(() => BRANDS.filter(b => MODELS.some(m => m.brand === b)).length) === await page.locator('#brandChips [data-brand]').count(),
   "one make chip per make with models, none for makes without");
const BIKES = [
  /* RTI 12438 preview models first: the Aerox Alpha check below reads the last page. */
  ["Suzuki", "suzuki-gn125", "GN125"],
  ["Honda", "honda-airblade150", "Air Blade 150"],
  ["Honda", "honda-moove-autocare", "Moove 110"],
  ["Honda", "honda-wave100-autocare", "Wave 100"],
  ["Yamaha", "mio125", "Fino 115 / 125"],
  ["CFMoto", "cfmoto-300sr-cf300-3-my22", "300SR"],
  ["Keeway", "keeway-vieste-300-xdv-e5", "Vieste 300 XDV"],
  ["Yamaha", "yamaha-exciter155-vva-b5v", "Exciter 155 VVA"],
  ["Yamaha", "yamaha-aerox-alpha155-std-id", "Aerox Alpha"],
];
for (const [brand, model, word] of BIKES) {
  await page.click("#clearBtn").catch(() => {});
  await page.waitForTimeout(150);
  await page.click(`#brandChips [data-brand="${brand}"]`);
  await page.waitForTimeout(200);
  await page.click(`#modelChips [data-model="${model}"]`);
  await page.waitForTimeout(250);
  const n = await page.locator(".card").count();
  const title = await page.locator("#rTitle").textContent();
  ok(n > 0 && (await fitCheck([model])).length === 0 && title.includes(word) && !title.includes(`${brand} ${brand}`),
     `${brand} ${word} loads its parts (${n}) under "${title.trim()}"`);
}
ok(await page.locator('.card [data-detail]').evaluateAll(els => els.some(e => PART_BY_ID[e.dataset.detail].oem === "B8R-E7641-00")),
   "Aerox Alpha shows the B8R-E7641-00 belt");
await page.click("#clearBtn");
await page.waitForTimeout(150);
await page.click('#brandChips [data-brand="Yamaha"]');
await page.waitForTimeout(150);
await page.click('#modelChips [data-model="aerox155"]');
await page.waitForTimeout(250);
ok(await page.locator("#rNote").isVisible() && /drum/.test(await page.locator("#rNote").textContent()), "Aerox 155 shows the drum rear-brake notice");
const aeroxOems = await page.locator('.card [data-detail]').evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail].oem));
ok(!aeroxOems.includes("3C1-F5805-10") && aeroxOems.includes("B8R-E7641-00"), "Aerox 155: no 3C1 rear pad, belt is B8R-E7641-00");
await page.click("#clearBtn");
await page.waitForTimeout(150);
ok(!(await page.locator("#rNote").isVisible()), "notice clears with the selection");

await pickModel("outboards", "Parsun", "parsun-f60-efi");
const parsunIds = await cardIds();
const parsunMisfit = await page.evaluate((ids) => ids.filter(id => !PART_BY_ID[id].fits.includes("parsun-f60-efi")), parsunIds);
ok(parsunIds.length > 0 && parsunMisfit.length === 0 && (await page.locator("#rTitle").textContent()).includes("Parsun F60"),
   `Outboards > Parsun > F60 loads its parts (${parsunIds.length})`);
ok(await page.locator("#modelChips [data-model]").count() === 6, "Parsun lists 6 engines (all with parts, F130 and F300 from the engine range)");

console.log("\nAppliances & tools");
await page.click('[data-vertical="appliances"]');
await page.waitForSelector("#brandChips [data-brand]", { timeout: 10000 });
await page.waitForTimeout(150);
ok((await page.locator("#brandChips [data-brand]").evaluateAll(els => els.map(e => e.dataset.brand))).join() === "Metabo,Makita,Bosch,LG,Daikin,Midea,Gree",
   "appliance make chips: Metabo, Makita, Bosch, LG, Daikin, Midea, Gree");
ok((await page.locator("#step2Label").textContent()) === "Step 2 — pick the model" && await page.locator("#lede").count() === 0,
   "appliances: own Step 2 label, no intro paragraph");
const apRail = await page.locator("#catWrap .catbtn").evaluateAll(els => els.map(e => e.dataset.cat).filter(Boolean));
ok(apRail.length > 0 && apRail.every(c => c.startsWith("a_")) &&
   await page.evaluate((r) => r.every(c => EQ.parts.some(p => p.vertical === "appliances" && p.cat === c)), apRail),
   `appliances category rail lists only appliance categories with parts (${apRail.join(", ")})`);
ok(await page.locator("#catWrap .catbtn .k").count() === 0 &&
   await page.locator("#catWrap .catbtn").evaluateAll(els => els.length > 0 && els.every(e => !/\d\s*$/.test(e.textContent.trim()))),
   "appliances: sidebar category buttons show no count numbers");
await page.click('#brandChips [data-brand="Daikin"]');
await page.waitForTimeout(150);
await page.click('#modelChips [data-model="daikin-ftke-ftkf-split"]');
await page.waitForTimeout(250);
ok(await page.locator(".card").count() === 0 && await page.locator(".emptymodel h3").textContent() === "Ask for a price" &&
   /model number/.test(await page.locator(".emptymodel").textContent()) && page.url().includes("v=appliances&m=daikin-ftke-ftkf-split"),
   "empty split AC model stays visible and asks for a price and the model number");
await page.click('#brandChips [data-brand="LG"]');
await page.waitForTimeout(150);
await page.click('#modelChips [data-model="lg-f2y1-front-load"]');
await page.waitForTimeout(250);
const lgBearing = await page.evaluate(() => EQ.parts.find(p => p.oem === "MAP61913707").id);
ok(/Stock no\./i.test(await page.locator(".card", { has: page.locator(`[data-detail="${lgBearing}"]`) }).innerText()) &&
   await page.locator(".card .price .asklab").count() === await page.locator(".card").count() && await page.locator(".card").count() === 3,
   "LG drum bearing shows its stock no. tag; every appliance card is ask-for-price");

console.log("\nStep 2 engine order and engine-range models");
await page.click('[data-vertical="outboards"]');
await page.waitForTimeout(150);
await page.click('#brandChips [data-brand="Mercury"]');
await page.waitForTimeout(150);
const mChips = await page.locator("#modelChips [data-model]").evaluateAll(els => els.map(e => e.dataset.model));
ok(mChips.length === 18 && mChips[0] === "mercury-avator-7-5e" && mChips.indexOf("mercury-seapro-15") < mChips.indexOf("mercury-seapro-500") &&
   mChips.indexOf("mercury-115-fourstroke-efi") === mChips.indexOf("mercury-seapro-115") - 1,
   `Mercury Step 2 is smallest first, FourStroke 115 just before SeaPro 115 (${mChips.length} engines)`);
await page.click('#modelChips [data-model="mercury-seapro-15"]');
await page.waitForTimeout(250);
/* SeaPro 15 was an empty engine entry; it now lists researched parts (zero-parts
   rows). No model ships empty any more, so the empty-engine panel (.emptymodel,
   #askEngine in app.js) is kept but no longer exercised here. */
const sp15Count = await page.evaluate(() => EQ.parts.filter(p => p.fits.includes("mercury-seapro-15")).length);
const sp15Ids = await cardIds();
ok(sp15Count > 0 && await page.locator('#modelChips [data-model="mercury-seapro-15"] .cc').count() === 0 &&
   sp15Ids.length === sp15Count && await page.locator(".emptymodel").count() === 0,
   `SeaPro 15 chip and grid list its ${sp15Count} parts (no empty-engine panel)`);
ok(await page.locator(".card:has(.price .asklab)").count() === sp15Ids.length &&
   await page.evaluate((ids) => ids.every(id => PART_BY_ID[id].price === null && PART_BY_ID[id].askPrice === true), sp15Ids),
   "every SeaPro 15 card is ask-for-price");
ok((await outsideLinks(page, "#grid")).length === 0 && (await outsideLinks(page, "#rNote")).length === 0,
   "SeaPro 15 parts carry no outside or source link");
ok((await page.evaluate(() => EQ.models.filter(m => !EQ.parts.some(p => p.fits.includes(m.id))).map(m => m.id).sort())).join() ===
   "cat-330-excavator,daikin-ftke-ftkf-split,gree-wall-split,kobelco-rk250,midea-xtreme-plus-split,nissan-forklift,xcmg-xe35u-xe38u,xcmg-xe60-excavator,yanmar-2sm,yanmar-2te,yanmar-3sm,yanmar-6cxbm-gt",
   "only Yanmar 2SM / 2TE / 3SM / 6CXBM-GT (no published list), the 5 add-empty machines and the 3 split AC models ship as empty entries; the other 47 engine-range models have parts");
await page.click('[data-vertical="outboards"]');
await page.waitForTimeout(150);
await page.click('#brandChips [data-brand="Yamaha"]');
await page.waitForTimeout(150);
const yChips = await page.locator("#modelChips [data-model]").evaluateAll(els => els.map(e => e.dataset.model));
ok(yChips[0] === "yamaha-4hp-2stroke" && yChips.indexOf("yamaha-4hp-2stroke") < yChips.indexOf("yamaha-f350"), "Yamaha: 2-stroke 4 hp before F350");

/* Range models: a confirmed number merged in from a zero-parts row still shows
   the to-be-confirmed line on that model's page (p.verifyFits). */
for (const [vert, brand, id] of [["outboards", "Parsun", "parsun-f130"], ["jetski", "Yamaha", "yamaha-waverunner-fx-1.9l-ho"]]) {
  await pickModel(vert, brand, id);
  const n = (await cardIds()).length;
  const nUnv = await page.locator(".card:has(.unver)").count();
  ok(n > 0 && nUnv === n && (await page.locator(".card .unver").first().textContent()).includes("Number to be confirmed"),
     `${id}: every card shows "Number to be confirmed — verify" (${nUnv}/${n})`);
}

console.log("\nMercury 115 FourStroke EFI (stock list)");
await pickModel("outboards", "Mercury", "mercury-115-fourstroke-efi");
const m115Ids = await cardIds();
const m115Misfit = await page.evaluate((ids) => ids.filter(id => !PART_BY_ID[id].fits.includes("mercury-115-fourstroke-efi")), m115Ids);
ok(m115Ids.length === 58 && m115Misfit.length === 0 && (await page.locator("#rTitle").textContent()) === "Mercury FourStroke 2.1L 115 hp",
   `Outboards > Mercury > FourStroke 2.1L 115 hp lists its 58 parts (${m115Ids.length})`);
ok(await page.locator('#modelChips [data-model="mercury-115-fourstroke-efi"]').textContent() === "FourStroke 2.1L 115 hp",
   "Step 2 button reads just FourStroke 2.1L 115 hp (no parts count)");
const m115Note = await page.locator("#rNote").textContent();
ok(await page.locator("#rNote").isVisible() && /2B095049/.test(m115Note) && await page.locator("#rNote a").count() === 0,
   "115 model note names the serial range and has no link");
ok(await page.locator(".eqcard .stockline").count() === 58 &&
   (await page.locator(".eqcard .stockline").evaluateAll(els => els.every(e => e.textContent.trim().endsWith("In stock")))),
   "every 115 card shows In stock");
ok(await page.locator(".eqcard .staffbox").count() === 0, "no staffbox on the 115 cards");
ok(await page.locator(".eqcard .unver").count() === 13, `13 of the 115 numbers are marked to be confirmed (${await page.locator(".eqcard .unver").count()})`);
const k01 = await page.evaluate(() => EQ.parts.find(p => p.oem === "35-877769K01").id);
await page.click(`[data-detail="${k01}"]`);
await page.waitForTimeout(400);
const k01Body = await page.locator("#detailBody").textContent();
ok(await page.locator("#detailBody .srclink, #detailBody .srclist").count() === 0 && (await outsideLinks(page, "#detail")).length === 0 &&
   !/<h4>Source/.test(await page.locator("#detailBody").innerHTML()) && !SOURCE_TEXT.test(k01Body),
   "35-877769K01 drawer has no Source section, no source link and no \"No source link recorded.\"");
await page.keyboard.press("Escape");
await page.waitForTimeout(250);

console.log("\nYamaha 9.9FMH / 15FMH (parts sourced from amanifishing.com): no Source box");
const YFMH = "yamaha-15fmh-2stroke";
ok(await page.evaluate(id => EQ.parts.some(p => p.fits.includes(id) && (p.src || []).some(i => /amanifishing\.com/.test(EQUIP.urls[i]))), YFMH),
   "data still records amanifishing.com sources for this engine (internal only)");
await pickModel("outboards", "Yamaha", YFMH);
ok((await page.locator("#rTitle").textContent()).includes("2-stroke 9.9FMH / 15FMH 9.9–15 hp"), "model page opens");
const yPage = await page.locator("main").innerText();
ok((await outsideLinks(page, "main")).length === 0 && !/amanifishing/i.test(await page.locator("main").innerHTML()),
   "model page has no amanifishing or other outside link");
ok(!/\bSource\b|Product page|amanifishing/i.test(yPage) && await page.locator(".mnote-src, .srclink").count() === 0,
   "model page and model note show no Source box or product-page link");
const yPart = await page.evaluate(id => EQ.parts.find(p => p.fits.includes(id) && (p.src || []).length).id, YFMH);
await page.click(`[data-detail="${yPart}"]`);
await page.waitForTimeout(400);
const yBody = await page.locator("#detailBody").textContent();
ok(await page.locator("#detailBody .srclink, #detailBody .srclist").count() === 0 && (await outsideLinks(page, "#detail")).length === 0 &&
   !SOURCE_TEXT.test(yBody) && !/amanifishing/i.test(await page.locator("#detail").innerHTML()),
   `part drawer (${yPart}) has no Source section and no amanifishing link`);
await page.keyboard.press("Escape");
await page.waitForTimeout(250);
await page.click('[data-vertical="bikes"]');
await page.waitForTimeout(250);
await page.click("#clearBtn").catch(() => {});
await page.waitForTimeout(150);

console.log("\nSearch from the default page");
const page2 = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
page2.on("pageerror", e => errors.push("pageerror(2): " + e.message));
page2.on("console", m => { if (m.type() === "error") errors.push("console(2): " + m.text()); });
const req2 = [];
page2.on("request", r => { if (r.url().includes("data-equip.js")) req2.push(r.url()); });
await page2.goto(url);
await page2.waitForTimeout(600);
ok(req2.length === 0, "fresh default page: no data-equip.js request");
const searchFinds = async (q, test, label) => {
  await page2.fill("#q", q);
  await page2.waitForSelector(".eqcard", { timeout: 8000 }).catch(() => {});
  await page2.waitForTimeout(250);
  const ids = await page2.evaluate(() => [...document.querySelectorAll(".card [data-detail]")].map(e => e.dataset.detail));
  const hits = await page2.evaluate(([ids, src]) => ids.filter(id => new Function("p", "return " + src)(PART_BY_ID[id])).length, [ids, test]);
  ok(hits > 0, `search "${q}" finds ${label} (${hits} of ${ids.length})`);
};
await searchFinds("KTA19", `p.fits && p.fits.includes("cummins-kta19-genset")`, "KTA19 genset parts");
ok(req2.length === 1, "typing a search lazy-loads data-equip.js");
await searchFinds("6CE-W0078-02-00", `p.oem === "6CE-W0078-02-00"`, "the Yamaha F250 water pump kit by number");
await searchFinds("6CEW00780200", `p.oem === "6CE-W0078-02-00"`, "the same part without dashes");
await searchFinds("6P3-WS24A", `p.oem === "6P3-WS24A-02-00"`, "the V6 fuel filter by partial number");
await searchFinds("400/17725", `p.oem === "400/17725"`, "a slash part number");
await searchFinds("6HYM", `p.vertical && p.fits.includes("yanmar-6hym-wet")`, "Yanmar 6HYM parts");
await searchFinds("PC200-8", `p.vertical && p.fits.includes("komatsu-pc200-8")`, "Komatsu PC200-8 parts");
await searchFinds("F250 oil filter", `p.vertical === "outboards"`, "F250 oil filter");
await searchFinds("WB30XT3", `p.vertical && p.fits.includes("honda-wb30xt-water-pump")`, "Honda WB30XT3 parts");
await searchFinds("35-877769K01", `p.oem === "35-877769K01"`, "the Mercury 115 oil filter by number");
{
  const oems = await page2.locator(".card [data-detail]").evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail].oem));
  /* Q01 may also show (its note names K01), but always as its own card. */
  ok(oems.filter(o => o === "35-877769K01").length === 1 && oems.every(o => o === "35-877769K01" || o === "35-877769Q01"),
     `search 35-877769K01 shows one K01 card; Q01 stays a separate part (${oems.join(", ")})`);
  ok(await page2.locator(".eqcard .stockline", { hasText: "In stock" }).count() > 0, "the 35-877769K01 result shows In stock");
}
ok(await page2.locator(".eqcard .eqtag").first().isVisible(), "equipment results are labelled with category and part type");
for (const q of ["B65-E7641-00", "B8R-E7641-00", "06455-KVB-912", "40530-KPH-901"]) {
  await page2.fill("#q", q);
  await page2.waitForTimeout(350);
  const oems = await page2.locator(".card [data-detail]").evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail].oem));
  const want = { "B65-E7641-00": "B8R-E7641-00", "B8R-E7641-00": "B8R-E7641-00", "06455-KVB-912": "06455-KVB-T01", "40530-KPH-901": "40530-KPH-902" }[q];
  ok(oems.includes(want), `search "${q}" finds ${want} (${oems.length} result${oems.length === 1 ? "" : "s"})`);
}
await page2.fill("#q", "23100K36J01");
await page2.waitForTimeout(350);
ok(await page2.locator(".card").count() === 1, "bike part-number search still returns exactly one part with equipment loaded");
await page2.screenshot({ path: path.join(shots, "09-equipment-search.png") });

console.log("\nDeep link + mobile");
await page2.goto(url + "?v=outboards&m=yamaha-f250-f300-v6-4.2l-2010");
await page2.waitForSelector(".eqcard", { timeout: 8000 }).catch(() => {});
await page2.waitForTimeout(250);
ok((await page2.locator("#rTitle").textContent()).includes("F250") && await page2.locator(".eqcard").count() > 0, "?v=…&m=… deep link opens the model");
await page2.setViewportSize({ width: 390, height: 844 });
await page2.waitForTimeout(300);
const overflow2 = await page2.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
ok(overflow2 <= 1, `no horizontal overflow at 390px on an equipment page (${overflow2}px)`);
await page2.close();

/* ================= Category buttons: exactly one looks selected ================= */
console.log("\nCategory buttons");
{
  const pg = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(pg);
  await pg.goto(url);
  await pg.waitForTimeout(400);
  /* Every unpressed button must keep the plain --rule border and no outline;
     the pressed one is filled. Read after transitions settle. */
  const looks = () => pg.waitForTimeout(250).then(() => pg.$$eval(".vchip", bs => bs.map(b => {
    const cs = getComputedStyle(b);
    return { id: b.dataset.vertical, pressed: b.getAttribute("aria-pressed") === "true",
             border: cs.borderTopColor, fill: cs.backgroundColor, outline: cs.outlineStyle !== "none" && cs.outlineWidth !== "0px" };
  })));
  const plain = "rgb(198, 202, 194)", ink = "rgb(20, 24, 26)";
  const oneSelected = (ls, id) => ls.filter(l => l.pressed).map(l => l.id).join() === id &&
    ls.every(l => l.pressed ? l.fill === ink : l.border === plain && l.fill !== ink && !l.outline);
  const ids = await pg.$$eval(".vchip", bs => bs.map(b => b.dataset.vertical));
  const order = [...ids, "bikes", "belts", "impellers", "bikes", "impellers", "machinery", "belts"];
  const bad = [];
  for (const id of order) {
    await pg.click(`.vchip[data-vertical="${id}"]`);
    await pg.mouse.move(5, 5);                     // pointer off the row
    if (!oneSelected(await looks(), id)) bad.push(id);
  }
  ok(!bad.length, `mouse: each of the ${ids.length} buttons, clicked in turn, is the only one that looks selected` + (bad.length ? " → " + bad.join(",") : ""));
  await pg.click('.vchip[data-vertical="bikes"]');
  await pg.click('.vchip[data-vertical="belts"]');
  await pg.hover('.vchip[data-vertical="bikes"]');
  const hov = (await looks()).find(l => l.id === "bikes");
  ok(hov.border === plain, "hovering an unselected button does not darken its border");
  await pg.mouse.move(5, 5);
  ok(oneSelected(await looks(), "belts"), "after hovering Bikes and moving away, only Belts looks selected");
  /* keyboard: Enter keeps focus on the chosen button; the red ring follows focus only */
  await pg.focus('.vchip[data-vertical="outboards"]');
  await pg.keyboard.press("Enter");
  await pg.waitForTimeout(600);
  const focused = await pg.evaluate(() => document.activeElement.dataset.vertical);
  ok(focused === "outboards", `keyboard: focus stays on the chosen button after Enter (${focused})`);
  await pg.keyboard.press("Tab");
  const ls = await looks();
  ok(ls.filter(l => l.outline).map(l => l.id).join() === "marine_diesel" && ls.filter(l => l.pressed).map(l => l.id).join() === "outboards" &&
     ls.find(l => l.id === "bikes").border === plain && !ls.find(l => l.id === "bikes").outline,
     "keyboard: Tab moves the focus ring to the next button; Bikes is not ringed");
  await pg.close();
}


/* ================= Belts and impellers (catalogue stock) ================= */
console.log("\nBelts");
{
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on("pageerror", e => errors.push("pageerror(bnf): " + e.message));
  pg.on("console", m => { if (m.type() === "error") errors.push("console(bnf): " + m.text()); });
  const reqs = [];
  pg.on("request", r => { if (/data-(equip|bnf)\.js/.test(r.url())) reqs.push(r.url().split("/").pop()); });
  await pg.goto(url);
  await pg.waitForTimeout(500);
  await pg.click('[data-vertical="belts"]');
  await pg.waitForSelector(".bnfcard", { timeout: 8000 });
  ok(reqs.join() === "data-bnf.js", `Belts loads only data-bnf.js (${reqs.join(", ")})`);
  ok(await pg.locator(".card").count() === 551 && (await pg.locator("#rCount").textContent()) === "", "Belts lists 551 belts (no count text in the header)");
  ok(await pg.locator(".card:has(.price .asklab)").count() === 551, "every belt reads Ask for price");
  ok(await pg.locator(".card .art, .card img").count() === 0, "belt cards have no photo area");
  ok((await pg.locator("#brandChips").innerText()).split("\n").join("|") === "V-ribbed (PK)|Classical V|Raw edge & cogged|Timing & metric", "Step 1 lists the belt types, ribbed first");
  ok((await pg.locator("#step1Label").textContent()).includes("belt type") && (await pg.locator("#step2Label").textContent()).includes("size"), "step labels talk about belt type and size");
  await pg.click('#brandChips [data-brand="V-ribbed (PK)"]');
  await pg.waitForTimeout(200);
  const groupsPK = await pg.locator("#modelChips [data-model]").evaluateAll(els => els.map(e => e.dataset.model));
  ok(groupsPK.join() === "belts-4pk,belts-5pk,belts-6pk,belts-7pk,belts-8pk,belts-9pk,belts-10pk,belts-12pk,belts-15pk,belts-23pk", "Step 2 groups PK belts by rib count");
  await pg.click('#modelChips [data-model="belts-8pk"]');
  await pg.waitForTimeout(250);
  const lens = await pg.locator(".card .plate .val").evaluateAll(els => els.map(e => +e.textContent.match(/(\d+)$/)[1]));
  ok(lens.length === 142 && lens.every((x, i) => !i || lens[i - 1] <= x), `8PK lists 142 belts, shortest first (${lens[0]}–${lens[lens.length - 1]} mm)`);
  ok((await pg.locator("#rTitle").textContent()) === "8PK V-ribbed belts" && pg.url().includes("v=belts&m=belts-8pk"), "8PK heading and ?v=belts&m=belts-8pk URL");
  ok(await pg.locator(".bnfcard .stockline", { hasText: /In stock|Order in/ }).count() === 142, "every 8PK card shows In stock or Order in");
  ok(!/\bMVR\s*\d/.test(await pg.locator("#grid").innerText()), "no price shown on any belt card");
  await pg.screenshot({ path: path.join(shots, "13-belts-8pk.png") });
  const beltId = await pg.locator(".card [data-detail]").first().getAttribute("data-detail");
  await pg.click(`[data-detail="${beltId}"]`);
  await pg.waitForTimeout(350);
  const bBody = await pg.locator("#detailBody").textContent();
  ok(/Size & type/.test(bBody) && /stock no\./.test(bBody) && /Ask for price/.test(bBody) && !/undefined|NaN|\bnull\b/.test(bBody) &&
     (await outsideLinks(pg, "#detail")).length === 0 && !SOURCE_TEXT.test(bBody), "belt drawer: size, stock no., ask for price; no source, no outside link");
  await pg.click("#detailBody [data-add]");
  await pg.waitForTimeout(250);
  await pg.click("#detail [data-close]");
  await pg.click("#cartOpen");
  await pg.waitForTimeout(300);
  const bLine = await pg.locator("#cartBody .line").last().textContent();
  ok(/Stock no\. BLT/.test(bLine) && /price to confirm/.test(bLine) && !/For /.test(bLine), "belt cart line: stock no., price to confirm, no machine");
  await pg.click("#cart [data-close]");
  await pg.waitForTimeout(250);

  console.log("\nImpellers");
  await pg.click('[data-vertical="impellers"]');
  await pg.waitForTimeout(400);
  ok(await pg.locator(".card").count() === 63 && (await pg.locator("#rCount").textContent()) === "", "Impellers lists 63 impellers (no count text in the header)");
  ok(await pg.locator(".card:has(.price .asklab)").count() === 63 && await pg.locator(".card .art, .card img").count() === 0, "every impeller: Ask for price, no photo");
  ok(await pg.evaluate(() => !BN.parts.some(p => p.vertical === "impellers" && p.sku === "IMP1080") && PART_BY_ID.imp1080.vertical === "other"),
     "IMP1080 (Sherwood G1010 pump) is not listed among impellers; it is under Other & accessories");
  const impChips = await pg.locator(".bnfcard", { hasText: "IMP1043" }).locator(".fitchip").allTextContents();
  ok(impChips.join() === "Yanmar 6HYM-WET", `IMP1043 shows its matched engine (${impChips.join(", ")})`);
  await pg.screenshot({ path: path.join(shots, "14-impellers.png") });
  await pg.click('#brandChips [data-brand="Cummins"]');
  await pg.waitForTimeout(250);
  ok((await pg.locator(".card [data-detail]").evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail].sku))).sort().join() === "IMP1036,IMP1037", "Impellers › Cummins lists IMP1036 and IMP1037");
  await pg.close();
}

/* ================= Catalogue categories ================= */
console.log("\nCatalogue categories");
{
  const pg = await browser.newPage({ viewport: { width: 1360, height: 1000 } });
  pg.on("pageerror", e => errors.push("pageerror(cat): " + e.message));
  pg.on("console", m => { if (m.type() === "error") errors.push("console(cat): " + m.text()); });
  await pg.goto(url);
  await pg.waitForTimeout(400);
  const t0 = Date.now();
  await pg.click('[data-vertical="bearings"]');
  await pg.waitForSelector(".bnfcard", { timeout: 15000 });
  const loadMs = Date.now() - t0;
  ok(loadMs < 5000, `Bearings: data-bnf.js loaded and 60 cards drawn in ${loadMs} ms (file://)`);
  const rc = async () => (await pg.locator("#rCount").textContent()).trim();   // always "" now: no counts in result headers
  const total = () => pg.evaluate(() => listing().r.length);
  const cards = () => pg.locator(".card").count();
  ok(await rc() === "" && await total() === 3282 && await cards() === 60, "Bearings: 3,282 in the list, 60 cards drawn, no count text");
  ok(await pg.locator(".card:has(.price .asklab)").count() === 60 && await pg.locator(".bnfcard .stockline", { hasText: /In stock|Order in/ }).count() === 60,
     "every bearing card: Ask for price and In stock / Order in");
  ok(await pg.locator(".card .art, .card img").count() === 0 && !/\b(MVR|USD)\s*\d/.test(await pg.locator("#grid").innerText()), "no photo, no price on bearing cards");
  ok(!(await pg.locator(".rail").isVisible()) && await pg.locator("#facetRow").isVisible() && await pg.locator("#modelRow").isHidden(), "catalogue page: filter row shown, rail and Step 2 models hidden");
  ok((await pg.locator("#brandChips [data-ft]").allTextContents()).map(t => t.replace(/\d+$/, "")).slice(0, 4).join("|") === "All types|Deep groove ball|Miniature & ceramic|Angular contact ball",
     "Step 1 lists the bearing types");

  // Size drill-down: bore 25 → OD 52 → width 15.
  await pg.selectOption('select[data-fk="d1"]', "25");
  ok(await total() === 193 && await rc() === "" && pg.url().includes("v=bearings&d1=25"), "bore 25 mm: 193 bearings, ?v=bearings&d1=25");
  const odOpts = await pg.locator('select[data-fk="d2"] option').allTextContents();
  ok(odOpts.length > 3 && odOpts.some(o => o === "52") && odOpts.every(o => !/\(\d+\)/.test(o)), "OD drop-down now lists only ODs with a 25 mm bore, sizes only (no counts)");
  await pg.selectOption('select[data-fk="d2"]', "52");
  await pg.selectOption('select[data-fk="d3"]', "15");
  const want = await pg.evaluate(() => BN.parts.filter(p => p.vertical === "bearings" && p.d.join() === "25,52,15").length);
  const sizes = await pg.locator(".bnfcard .sizeline").allTextContents();
  ok(sizes.length === want && sizes.every(s => s === "25 × 52 × 15 mm"), `bore 25 › OD 52 › width 15: ${want} bearings, all 25 × 52 × 15 mm`);
  ok((await pg.locator("#rTitle").textContent()) === "Bearings · bore 25 mm · od 52 mm · width 15 mm", "heading names the applied sizes");
  await pg.click('[data-fe="Sealed (RS, DDU, LLU)"]');
  ok((await pg.locator(".bnfcard .plate .val").allTextContents()).every(t => /RS|DDU|LLU|NSE|RZ|LU|VV/i.test(t)), "Seal / shield: sealed only");
  await pg.screenshot({ path: path.join(shots, "20-bearings-drilldown.png") });
  await pg.click("[data-fclear]");
  ok(await total() === 3282 && !pg.url().includes("d1="), "Clear filters returns all 3,282 bearings");

  // Paging.
  await pg.click("[data-more]");
  ok(await cards() === 120 && await rc() === "" && (await pg.locator("[data-more]").textContent()).trim() === "Show more", "Show more: 120 cards, plain button with no counts");

  // In-category filter keeps focus while typing.
  await pg.click('[data-ft="Tapered roller"]');
  await pg.click("#fq");
  await pg.keyboard.type("30205");
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.id === "fq") &&
     (await pg.locator(".bnfcard .plate .val").allTextContents()).every(t => t.includes("30205")) && await cards() > 0, "typing 30205 filters tapered rollers and keeps the focus in the box");

  // Drawer + cart.
  const bid = await pg.locator(".card [data-detail]").first().getAttribute("data-detail");
  await pg.click(`[data-detail="${bid}"]`);
  await pg.waitForTimeout(300);
  const dBody = await pg.locator("#detailBody").textContent();
  ok(/bore/.test(dBody) && /od/.test(dBody) && /stock no\./.test(dBody) && /Ask for price/.test(dBody) && !/undefined|NaN|\bnull\b/.test(dBody) &&
     (await outsideLinks(pg, "#detail")).length === 0, "bearing drawer: bore / OD / width, stock no., Ask for price; no outside link");
  await pg.click("#detailBody [data-add]");
  await pg.waitForTimeout(200);
  await pg.click("#detail [data-close]");
  await pg.click("#cartOpen");
  await pg.waitForTimeout(250);
  const cLine = await pg.locator("#cartBody .line").last().textContent();
  ok(/Stock no\. B/.test(cLine) && /price to confirm/.test(cLine), "bearing cart line: stock no., price to confirm");
  await pg.click("#cart [data-close]");

  // Oil seals: search and filter.
  await pg.click('[data-vertical="oil_seals"]');
  await pg.waitForSelector(".bnfcard");
  ok(await total() === 4699 && await pg.locator("#fq").inputValue() === "", "Oil seals: 4,699 seals (Office + PO 26-03); filters reset");
  await pg.fill("#fq", "35x72x10");
  const os = await pg.locator(".bnfcard .sizeline").allTextContents();
  ok(os.length > 0 && os.every(s => s === "35 × 72 × 10 mm"), `oil seals 35x72x10: ${os.length} seals, all 35 × 72 × 10 mm`);
  await pg.fill("#fq", "");
  await pg.selectOption('select[data-fk="d1"]', "35");
  await pg.click('[data-ft="PU hydraulic (UN)"]');
  ok((await pg.locator(".bnfcard .eqtag").allTextContents()).every(t => /PU hydraulic/.test(t)) && (await pg.locator(".bnfcard .sizeline").allTextContents()).every(s => s.startsWith("35 × ")),
     "Oil seals › PU hydraulic › ID 35");
  await pg.click('[data-ft="PU hydraulic (UN)"]');
  await pg.selectOption('select[data-fk="b"]', "NOK");
  ok((await pg.locator(".bnfcard .tier").allTextContents()).every(t => t === "NOK") && await cards() > 0, "brand drop-down: NOK only");
  await pg.screenshot({ path: path.join(shots, "21-oil-seals-filter.png") });

  // Every category: total, paging, ask for price, stock line.
  const TOTAL = { bearings: "3,282 bearings", oil_seals: "4,699 seals", o_rings: "1,982 rings", filters: "1,280 filters", mech_seals: "265 seals",
    lubricants: "86 products", retaining_rings: "83 rings", sealants: "77 products", tools: "9 tools", other: "5 items" };
  for (const [v, txt] of Object.entries(TOTAL)) {
    await pg.click(`[data-vertical="${v}"]`);
    await pg.waitForSelector(".bnfcard");
    const n = await cards(), c = `${await total()} in list`;
    const askOk = await pg.locator(".card:has(.price .asklab)").count() === n && await pg.locator(".bnfcard .stockline", { hasText: /In stock|Order in/ }).count() === n;
    ok(await rc() === "" && c.startsWith(parseInt(txt.replace(/,/g, "")) + " ") && n === Math.min(60, parseInt(txt.replace(/,/g, ""))) && askOk, `${v}: ${c}; ${n} cards, all Ask for price + In stock / Order in`);
  }
  // Sealants & adhesives: every product shows its verified photo, contained, loaded.
  console.log("\nSealants & adhesives photos");
  await pg.click('[data-vertical="sealants"]');
  await pg.waitForSelector(".bnfcard");
  while (await pg.locator("#grid .more [data-more]").count()) { await pg.click("#grid .more [data-more]"); await pg.waitForTimeout(100); }
  ok(await pg.locator(".bnfcard").count() === 77, "Sealants & adhesives grid lists all 77 products");
  ok(await pg.locator(".bnfcard:has(.art > img)").count() === 77, "all 77 sealant products show a photo");
  await pg.evaluate(async () => { for (const y of Array.from({ length: 40 }, (_, i) => i)) { window.scrollTo(0, document.body.scrollHeight * y / 39); await new Promise(r => setTimeout(r, 60)); } });
  await pg.waitForFunction(() => [...document.querySelectorAll("#grid .art img")].every(i => i.complete), null, { timeout: 15000 }).catch(() => {});
  const sl = await pg.evaluate(() => [...document.querySelectorAll("#grid .bnfcard .art img")].map(i => ({ ok: i.complete && i.naturalWidth > 0, fit: getComputedStyle(i).objectFit, src: i.getAttribute("src") })));
  ok(sl.length === 77 && sl.every(i => i.ok), `every sealant photo loads (naturalWidth > 0), no broken images (${sl.filter(i => !i.ok).length} broken)`);
  ok(sl.every(i => /^img\/[a-z0-9]+\.webp$/.test(i.src)), "sealant photos use relative img/<id>.webp paths");
  ok(sl.every(i => i.fit === "contain"), "product photos use object-fit: contain (no cropping)");
  ok(await pg.locator("#grid .bnfcard .art").evaluateAll(a => a.every(e => { const r = e.getBoundingClientRect(); return r.height >= 160 && r.height <= 190; })), "sealant image stage is 160-190px tall");
  ok(await pg.locator("#grid .bnfcard .art").evaluateAll(a => a.every(e => { const r = e.getBoundingClientRect(), c = e.parentElement.getBoundingClientRect(); return Math.abs(r.left - c.left) <= 2 && Math.abs(r.right - c.right) <= 2 && Math.abs(r.top - c.top) <= 2; })), "image stage is flush with the card top, left and right edges");
  await pg.evaluate(() => window.scrollTo(0, 0));
  await pg.screenshot({ path: path.join(shots, "21b-sealants-photos.png") });
  for (const v of ["bearings", "belts"]) {
    await pg.click(`[data-vertical="${v}"]`);
    await pg.waitForSelector(".bnfcard");
    ok(await pg.locator(".card .art, .card img").count() === 0, `${v}: still no photo area`);
  }

  await pg.click('[data-vertical="o_rings"]');
  await pg.click('[data-ft="X-rings"]');
  ok(await total() === 267 && await rc() === "", "O-rings › X-rings: 267 (PO 26-03)");

  // Deep link and global search.
  await pg.goto(url + "?v=bearings&t=Tapered%20roller&d1=25");
  await pg.waitForSelector(".bnfcard");
  ok((await pg.locator("#rTitle").textContent()) === "Bearings · Tapered roller · bore 25 mm" && await pg.locator('[data-ft="Tapered roller"][aria-pressed="true"]').count() === 1 &&
     await pg.locator('select[data-fk="d1"]').inputValue() === "25", "deep link ?v=bearings&t=Tapered roller&d1=25 restores the filters");
  await pg.goto(url);
  await pg.fill("#q", "35x72x10");
  await pg.waitForSelector(".bnfcard", { timeout: 8000 });
  await pg.waitForTimeout(300);
  ok((await pg.locator(".bnfcard .eqtag").allTextContents()).some(t => /Oil seals/.test(t)), "search 35x72x10 from the Bikes page finds oil seals");
  await pg.fill("#q", "XRN1064");
  await pg.waitForTimeout(300);
  ok((await pg.locator(".card [data-detail]").first().getAttribute("data-detail")) === "xrn1064", "search by an X-ring stock no. puts it first");
  await pg.fill("#q", "seal");
  await pg.waitForTimeout(300);
  ok(await cards() <= 61 && await total() > 60 && await pg.locator("[data-more]").count() === 1, "a search that reaches thousands of seals is paged");
  await pg.close();

  // Mobile.
  const mp = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  mp.on("pageerror", e => errors.push("pageerror(cat-m): " + e.message));
  await mp.goto(url + "?v=o_rings");
  await mp.waitForSelector(".bnfcard", { timeout: 15000 });
  const over = await mp.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(over <= 1, `390px O-rings: no horizontal overflow (${over}px)`);
  const pc = await mp.evaluate(() => { const e = document.querySelector("#prodChips"); return { rows: new Set([...e.children].map(c => c.offsetTop)).size, scroll: e.scrollWidth > e.clientWidth }; });
  ok(pc.rows === 2 && pc.scroll, "390px: the 12 product chips sit in two rows that scroll sideways");
  const fqBox = await mp.locator("#fq").boundingBox(), selBox = await mp.locator('select[data-fk="d3"]').boundingBox();
  ok(fqBox.height >= 44 && selBox.height >= 44 && await mp.locator("#fq").evaluate(e => getComputedStyle(e).fontSize) === "16px", "390px: filter box and drop-downs are thumb-sized, 16px text");
  await mp.click('[data-fe="FKM (Viton)"]');
  ok((await mp.locator(".bnfcard .cardname").allTextContents()).every(t => /FKM/.test(t)), "390px: material FKM");
  await mp.screenshot({ path: path.join(shots, "m390-22-o-rings.png") });
  await mp.close();
}

console.log("\nBelt and impeller search from the default page");
{
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on("pageerror", e => errors.push("pageerror(bnf2): " + e.message));
  await pg.goto(url);
  await pg.waitForTimeout(500);
  const finds = async (q, want) => {
    await pg.fill("#q", q);
    await pg.waitForSelector(".bnfcard", { timeout: 8000 }).catch(() => {});
    await pg.waitForTimeout(300);
    const got = await pg.locator(".card [data-detail]").evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail].sku || PART_BY_ID[e.dataset.detail].id));
    ok(want.every(w => got.includes(w)), `search "${q}" on the Bikes page finds ${want.join(" + ")} (${got.length} result${got.length === 1 ? "" : "s"})`);
    return got;
  };
  ok((await finds("8PK1440", ["BLT443"])).length === 1, "8PK1440 is exact");
  await finds("8PK 1440", ["BLT443"]);
  await finds("1440", ["BLT443"]);
  await finds("5PK890", ["BLT044", "BLT522"]);
  await finds("A68", ["BLT504"]);
  await finds("B87", ["BLT518"]);
  await finds("IMP1036", ["IMP1036"]);
  await finds("16510-05240", ["d0235"]);
  await finds("104211-42071", ["md0218", "IMP1008"]);
  await finds("125613-42762", ["IMP1043", "IMP1002", "m01249"]);
  await finds("3897337", ["IMP1036", "m00020"]);
  await finds("8PK1440", ["BLT443"]);
  await pg.screenshot({ path: path.join(shots, "15-search-8pk1440.png") });
  await pg.close();
}

/* ================= Diving (FKM O-rings, catalogue stock) ================= */
console.log("\nDiving");
{
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on("pageerror", e => errors.push("pageerror(dive): " + e.message));
  pg.on("console", m => { if (m.type() === "error") errors.push("console(dive): " + m.text()); });
  const reqs = [];
  pg.on("request", r => { if (/data-(equip|bnf|dive)\.js/.test(r.url())) reqs.push(r.url().split("/").pop()); });
  await pg.goto(url);
  await pg.waitForTimeout(500);
  await pg.click('[data-vertical="diving"]');
  await pg.waitForSelector(".bnfcard", { timeout: 8000 });
  ok(reqs.join() === "data-dive.js", `Diving loads only data-dive.js (${reqs.join(", ")})`);
  ok(await pg.locator(".card").count() === 12 && (await pg.locator("#rCount").textContent()) === "", "Diving lists 12 O-rings (no count text)");
  ok((await pg.locator("#rTitle").textContent()) === "FKM O-rings for diving" && pg.url().includes("v=diving"), "Diving heading and ?v=diving URL");
  const skus = await pg.locator(".card [data-detail]").evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail].sku));
  ok(skus.join() === "ORN2706,ORN2708,ORN2700,ORN2703,ORN2698,ORN2702,ORN2695,ORN2696,ORN2697,ORN2699,ORN2692,ORN2694", `grouped by use, then dash (${skus.join(", ")})`);
  const note = pg.locator("#diveNote");
  const noteText = await note.textContent();
  ok(await note.isVisible() && /certified technician/.test(noteText) && /life-support/.test(noteText) && /service kit/.test(noteText) && /ask us/.test(noteText),
     "safety note is visible on the Diving section home");
  const nb = await note.boundingBox(), gb = await pg.locator("#grid").boundingBox();
  ok(nb && gb && nb.y < gb.y, "the safety note sits above the O-rings");
  const groupChips = await pg.locator("#brandChips .chip").evaluateAll(els => els.map(e => e.textContent));
  ok(groupChips.join("|") === "Tank neck|DIN and yoke valve face|Port plugs and hose ends|Inflator and hose ends" &&
     !(await pg.locator("#modelRow").isVisible()), "the four use groups are the only pick, in order");
  ok(await pg.locator(".card:has(.price .asklab)").count() === 12 && await pg.locator(".bnfcard .stockline", { hasText: "Order in" }).count() === 12, "every O-ring: Ask for price, Order in");
  ok(await pg.locator(".card .art, .card img, .card .nophoto").count() === 0 && !/No photo yet/i.test(await pg.locator("#grid").innerText()), "no photo area and no 'No photo yet' box");
  ok(!/\bMVR\s*\d/.test(await pg.locator("#grid").innerText()) && (await outsideLinks(pg, "main")).length === 0 && !SOURCE_TEXT.test(await pg.locator("main").innerText()),
     "no price, no outside link, no source text on Diving");
  const yoke = pg.locator(".bnfcard", { has: pg.locator('[data-detail="orn2700"]') });
  const yokeText = await yoke.innerText();
  ok(/AS568-014/.test(yokeText) && /12\.42 × 1\.78 mm/.test(yokeText) && /Yoke \(K-valve\) face O-ring/.test(yokeText) && /NQK/.test(yokeText) && /ORN2700/.test(yokeText),
     "ORN2700 card: AS568-014, 12.42 × 1.78 mm, yoke face, NQK, stock no.");
  await pg.screenshot({ path: path.join(shots, "17-diving.png") });
  await pg.click('#brandChips [data-model="dive-tank-neck"]');
  await pg.waitForTimeout(250);
  ok((await pg.locator("#rTitle").textContent()) === "Tank neck O-rings" && pg.url().includes("v=diving&m=dive-tank-neck") &&
     (await pg.locator(".card [data-detail]").evaluateAll(els => els.map(e => e.dataset.detail))).join() === "orn2706,orn2708", "Tank neck lists AS568-116 and AS568-214 (?v=diving&m=dive-tank-neck)");
  ok(await note.isVisible(), "safety note stays on a group page");
  await pg.click('[data-detail="orn2708"]');
  await pg.waitForTimeout(300);
  const dBody = await pg.locator("#detailBody").textContent();
  ok(/Size & type/.test(dBody) && /FKM \(Viton\)/.test(dBody) && /stock no\./.test(dBody) && /ORN2708/.test(dBody) && /Ask for price/.test(dBody) &&
     /certified technician/.test(dBody) && !/undefined|NaN|\bnull\b/.test(dBody) && (await outsideLinks(pg, "#detail")).length === 0 && !SOURCE_TEXT.test(dBody),
     "O-ring drawer: size, FKM, stock no., ask for price, safety line; no source or outside link");
  await pg.click("#detailBody [data-add]");
  await pg.waitForTimeout(250);
  await pg.click("#detail [data-close]");
  await pg.click("#cartOpen");
  await pg.waitForTimeout(300);
  const dLine = await pg.locator("#cartBody .line").last().textContent();
  ok(/FKM O-ring AS568-214/.test(dLine) && /Stock no\. ORN2708/.test(dLine) && /price to confirm/.test(dLine) && !/For /.test(dLine), "O-ring cart line: name, stock no., price to confirm");
  await pg.click("#cart [data-close]");
  await pg.goto(url + "?v=diving&m=dive-valve-face");
  await pg.waitForSelector(".bnfcard", { timeout: 8000 });
  await pg.waitForTimeout(250);
  ok((await pg.locator("#rTitle").textContent()) === "DIN and yoke valve face O-rings" && await pg.locator(".card").count() === 4 &&
     await pg.locator('#brandChips [data-model="dive-valve-face"][aria-pressed="true"]').count() === 1, "?v=diving&m=dive-valve-face deep link opens the valve face group");
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, "no horizontal overflow at 390px on Diving");
  await pg.close();
}

console.log("\nDive O-ring search from the default page");
{
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on("pageerror", e => errors.push("pageerror(dive2): " + e.message));
  await pg.goto(url);
  await pg.waitForTimeout(500);
  const finds = async (q, want, only) => {
    await pg.fill("#q", q);
    await pg.waitForFunction(() => typeof DV !== "undefined" && DV.loaded, null, { timeout: 8000 }).catch(() => {});
    await pg.waitForTimeout(350);
    const got = await pg.locator(".card [data-detail]").evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail].sku || PART_BY_ID[e.dataset.detail].id));
    const diveIds = await pg.locator(".card [data-detail]").evaluateAll(els => els.filter(e => PART_BY_ID[e.dataset.detail].vertical === "diving").map(e => PART_BY_ID[e.dataset.detail].sku));
    const dive = got.filter(s => diveIds.includes(s));
    ok(want.every(w => got.includes(w)) && (!only || dive.sort().join() === [...want].sort().join()),
       `search "${q}" on the Bikes page finds ${want.join(" + ")} (${dive.join(", ")}; ${got.length} result${got.length === 1 ? "" : "s"})`);
  };
  await finds("AS-014", ["ORN2700"], true);
  await finds("AS014", ["ORN2700"], true);
  await finds("as568-014", ["ORN2700"], true);   // bare "014" matches hundreds of catalogue O-rings, paged 60 at a time
  await finds("12.42", ["ORN2700"], true);
  await finds("12.42x1.78", ["ORN2700"], true);
  await finds("ORN2700", ["ORN2700"], true);
  await finds("yoke", ["ORN2700"], true);
  await finds("DIN", ["ORN2702", "ORN2698"], true);
  await finds("tank neck", ["ORN2708", "ORN2706"], true);
  ok(await pg.locator('#vertChips [data-vertical="bikes"][aria-pressed="true"]').count() === 1 && !(await pg.locator("#diveNote").isVisible()), "still on the Bikes page; no safety note there");
  await finds("AS-014", ["ORN2700"], true);
  await pg.screenshot({ path: path.join(shots, "18-search-as014.png") });
  await pg.close();
}

console.log("\nRTI 12438 gaps: small Yanmar diesels and BNF tags");
{
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on("pageerror", e => errors.push("pageerror(rti): " + e.message));
  await pg.goto(url + "?v=marine_diesel&m=yanmar-sb12");
  await pg.waitForSelector(".eqcard", { timeout: 8000 });
  const yChips = await pg.locator("#modelChips [data-model]").evaluateAll(els => els.map(e => e.dataset.model));
  ok(yChips.slice(0, 8).join() === "yanmar-sb12,yanmar-2t,yanmar-2te,yanmar-2sm,yanmar-3tm,yanmar-3sm,yanmar-4ch,yanmar-6ch-hte3",
     `Yanmar Step 2: small diesels first, smallest first (${yChips.slice(0, 8).join(", ")})`);
  await pg.waitForFunction(() => PART_BY_ID.md0218 && PART_BY_ID.md0218.bnfImp, null, { timeout: 8000 });
  await pg.evaluate(() => renderResults());
  ok(await pg.locator(".card").count() === 10, "SB12 / SP12 lists 10 parts");
  ok(/IMP1008 · in stock/.test(await pg.locator(".eqcard", { has: pg.locator('[data-detail="md0218"]') }).locator(".refs").innerText()), "SB12 impeller 104211-42071 links to IMP1008 (in stock)");
  ok(/FIL1551/.test(await pg.locator(".eqcard", { has: pg.locator('[data-detail="md0217"]') }).locator(".refs").innerText()), "SB12 fuel filter shows FIL1551");
  await pg.click('#modelChips [data-model="yanmar-3tm"]');
  await pg.waitForTimeout(250);
  const tmText = await pg.locator("#grid").innerText();
  ok(await pg.locator(".card").count() === 767 && !/sea water pump impeller/i.test(tmText), `3TM lists 767 parts and no impeller (${await pg.locator(".card").count()})`);
  await pg.click('#modelChips [data-model="yanmar-4ch"]');
  await pg.waitForTimeout(250);
  ok(await pg.locator(".card").count() === 996, "4CH series lists 996 parts");
  await pg.click('#modelChips [data-model="yanmar-2te"]');
  await pg.waitForTimeout(250);
  const ask = await pg.locator("#askEngine").getAttribute("href");
  ok(await pg.locator(".card").count() === 0 && await pg.locator(".emptymodel h3").textContent() === "Ask for a price" &&
     ask.startsWith("https://wa.me/9609600000?text=") && decodeURIComponent(ask).includes("Yanmar 2TE"), "Yanmar 2TE is empty and asks for a price on WhatsApp");
  ok((await outsideLinks(pg, "main")).length === 0, "no outside link on the Yanmar pages");
  await pg.goto(url);
  await pg.waitForTimeout(300);
  await pg.click('#brandChips [data-brand="Suzuki"]');
  await pg.waitForTimeout(150);
  await pg.click('#modelChips [data-model="suzuki-gn125"]');
  await pg.waitForTimeout(250);
  ok(/FIL1598/.test(await pg.locator(".card", { has: pg.locator('[data-detail="d0235"]') }).locator(".refs").innerText()), "GN125 oil filter shows FIL1598");
  ok(await pg.locator('#grid img').count() === 0, "GN125 parts carry no photo");
  await pg.close();
}

console.log("\nRTI 12438 complete catalogues: big model pages and search");
{
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on("pageerror", e => errors.push("pageerror(rtifull): " + e.message));
  const t0 = Date.now();
  await pg.goto(url);
  await pg.waitForSelector(".card");
  const loadMs = Date.now() - t0;
  /* model chip click -> synchronous render, plus a forced layout; timed inside the page */
  const pick = (sel) => pg.evaluate((s) => { const t = performance.now(); document.querySelector(s).click(); void document.body.offsetHeight; return Math.round(performance.now() - t); }, sel);
  const misfits = (m) => pg.evaluate((m) => [...document.querySelectorAll(".card [data-detail]")].map(e => PART_BY_ID[e.dataset.detail])
    .filter(p => !p.universal && !p.fits.includes(m)).map(p => p.id), m);
  const timings = [];
  const BIG = [["Honda", "honda-moove-autocare", 593], ["Suzuki", "suzuki-gn125", 585], ["Honda", "honda-wave100-autocare", 714], ["Honda", "honda-airblade150", 632]];
  for (const [brand, model, own] of BIG) {
    const n = own + await pg.evaluate(() => PARTS.filter(p => p.universal).length);   // + the "fits any bike" parts
    await pick("#clearBtn").catch(() => {});
    await pick(`#brandChips [data-brand="${brand}"]`);
    const ms = await pick(`#modelChips [data-model="${model}"]`);
    const cards = await pg.locator(".card").count();
    const count = (await pg.locator("#rCount").textContent()).trim();
    timings.push(`${model} ${cards} cards ${ms} ms`);
    ok(cards === n && count === "" && (await misfits(model)).length === 0, `${model} renders its ${own} parts + universal ones (${cards}, "${count}")`);
    ok(await pg.locator("#grid img").count() === 0, `${model}: no photos on the catalogue rows`);
  }
  ok((await outsideLinks(pg, "main")).length === 0, "no outside link on the big bike pages");
  /* search inside a model, then globally by a catalogue-only number */
  await pg.fill("#q", "crankshaft");
  await pg.waitForTimeout(350);
  const crank = await pg.locator(".card [data-detail]").evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail]));
  ok(crank.length > 0 && crank.every(p => p.fits.includes("honda-airblade150")), `search "crankshaft" inside Air Blade 150 (${crank.length})`);
  await pick("#clearBtn");
  await pg.fill("#q", "12391-KZR-600");
  await pg.waitForTimeout(350);
  const gk = await pg.locator(".card [data-detail]").evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail]));
  ok(gk.length === 1 && gk[0].oem === "12391-KZR-600" && gk[0].fits.includes("honda-airblade150"), "search 12391-KZR-600 finds the Air Blade 150 head cover gasket");
  await pg.fill("#q", "12391KZR600");
  await pg.waitForTimeout(350);
  ok(await pg.locator('.card [data-detail]').count() >= 1, "the same number without dashes finds it");
  await pg.fill("#q", "53205-K50-T00ZG");
  await pg.waitForTimeout(350);
  const fr = await pg.locator(".card .cardname").allTextContents();
  ok(fr.length === 1 && /handle/i.test(fr[0]) && !/COUVERCLE|NOIR/i.test(fr[0]), `colour-coded body part shows an English name (${fr[0]})`);
  await pg.locator(".card [data-detail]").first().click();
  await pg.waitForTimeout(250);
  const det = await pg.locator("#detailBody").textContent();
  ok(/Honda Moove 110 catalogue/.test(det) && !SOURCE_TEXT.test(det) && !/fiche/i.test(det), "detail drawer shows the catalogue note and no source");
  await pg.keyboard.press("Escape");
  /* all bike parts with no model picked */
  await pg.fill("#q", "");
  await pick("#clearBtn").catch(() => {});
  await pg.waitForTimeout(350);
  const allN = await pg.evaluate(() => PARTS.length);
  ok((await pg.locator("#rCount").textContent()).trim() === "" && await pg.locator(".card").count() === allN, `bikes "All parts" renders every bike part (${allN})`);
  /* marine: the two biggest engines and a number search */
  const tm = Date.now();
  await pg.goto(url + "?v=marine_diesel&m=yanmar-4ch");
  await pg.waitForSelector(".eqcard", { timeout: 8000 });
  const eqLoad = Date.now() - tm;
  ok(await pg.locator(".card").count() === 996, "Yanmar 4CH deep link renders 996 parts");
  const t2t = await pick('#modelChips [data-model="yanmar-2t"]');
  ok(await pg.locator(".card").count() === 832, "Yanmar 2T renders 832 parts");
  timings.push(`yanmar-4ch deep link ${eqLoad} ms (incl. data-equip.js)`, `yanmar-2t 832 cards ${t2t} ms`);
  await pick("#clearBtn");
  await pg.fill("#q", "123325-59420");
  await pg.waitForTimeout(350);
  const fp = await pg.locator(".card [data-detail]").evaluateAll(els => els.map(e => PART_BY_ID[e.dataset.detail]));
  ok(fp.length >= 1 && fp.some(p => p.oem === "123325-59420" && p.fits.includes("yanmar-4ch")), "search 123325-59420 finds the 4CH fuel pipe");
  await pg.fill("#q", "42430550060");
  await pg.waitForTimeout(350);
  ok(/FIL1367/.test(await pg.locator("#grid").innerText()), "2T fuel element 42430-550060 (searched without dashes) shows FIL1367");
  ok((await outsideLinks(pg, "main")).length === 0, "no outside link on the big Yanmar pages");
  console.log(`  page load ${loadMs} ms; ` + timings.join("; "));
  await pg.close();
}

console.log("\nImpeller tags on engine parts");
{
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on("pageerror", e => errors.push("pageerror(bnf3): " + e.message));
  await pg.goto(url + "?v=marine_diesel&m=yanmar-6hym-wet");
  await pg.waitForSelector(".eqcard", { timeout: 8000 });
  await pg.waitForFunction(() => PART_BY_ID.m01249 && PART_BY_ID.m01249.bnfImp, null, { timeout: 8000 });
  await pg.evaluate(() => renderResults());
  const card = pg.locator(".eqcard", { has: pg.locator('[data-detail="m01249"]') });
  const tagText = await card.locator(".refs").innerText();
  ok(/Stock no\./i.test(tagText) && /IMP1043 · order in/.test(tagText) && /IMP1002 · in stock/.test(tagText), `Yanmar 125613-42762 shows both impellers honestly (${tagText.replace(/\n/g, " ")})`);
  const hrefs = await card.locator(".implink").evaluateAll(els => els.map(a => a.getAttribute("href")));
  ok(hrefs.join() === "?v=impellers&q=IMP1043,?v=impellers&q=IMP1002", "the tags link to the Impellers listing (same site)");
  ok((await outsideLinks(pg, "main")).length === 0, "no outside link on the engine page");
  await pg.screenshot({ path: path.join(shots, "16-yanmar-impeller-tag.png") });
  await pg.click('[data-detail="m01249"]');
  await pg.waitForTimeout(300);
  ok(/Impellers that cross-reference this number/.test(await pg.locator("#detailBody").textContent()), "engine part drawer lists the cross-referencing impellers");
  await pg.keyboard.press("Escape");
  await card.locator('.implink[data-imp="IMP1043"]').click();
  await pg.waitForTimeout(400);
  ok(pg.url().includes("v=impellers") && await pg.locator('.bnfcard [data-detail="imp1043"]').count() === 1, "clicking IMP1043 opens it on the Impellers page");
  await pg.goto(url + "?v=marine_diesel&m=cummins-marine-qsl");
  await pg.waitForFunction(() => PART_BY_ID.m00020 && PART_BY_ID.m00020.bnfImp, null, { timeout: 8000 });
  await pg.evaluate(() => renderResults());
  ok(/IMP1036/.test(await pg.locator(".eqcard", { has: pg.locator('[data-detail="m00020"]') }).locator(".refs").innerText()), "Cummins QSL Kit, WP Repair (389733700) shows IMP1036");
  const tagged = await pg.evaluate(() => ["m00003", "m01339"].map(id => PART_BY_ID[id] && PART_BY_ID[id].bnf && PART_BY_ID[id].bnf.sku));
  ok(tagged.join() === "FIL1784,FIL1397", "ported BNF filter tags are on m00003 / m01339");
  await pg.goto(url + "?v=impellers&m=yanmar-6hym-wet");
  await pg.waitForSelector(".bnfcard", { timeout: 8000 });
  await pg.waitForTimeout(250);
  ok((await pg.locator("#rTitle").textContent()) === "Yanmar 6HYM-WET · impellers" && await pg.locator(".card").count() === 2, "?v=impellers&m=<engine> lists that engine's impellers");
  await pg.goto(url + "?v=belts");
  await pg.waitForSelector(".bnfcard", { timeout: 8000 });
  ok(await pg.locator('#prodChips [data-vertical="belts"][aria-pressed="true"]').count() === 1 &&
     await pg.locator('.vchip[aria-pressed="true"]').count() === 1, "?v=belts opens the Belts section, only Belts pressed");
  await pg.goto(url + "?v=appliances&m=metabo-sbe-650");
  await pg.waitForSelector(".eqcard", { timeout: 8000 });
  await pg.waitForTimeout(250);
  const sbe = await pg.evaluate(() => [...document.querySelectorAll(".card [data-detail]")].map(e => PART_BY_ID[e.dataset.detail]));
  ok((await pg.locator("#rTitle").textContent()) === "Metabo SBE 650 impact drill" && sbe.length === 6 && sbe.every(p => p.fits.includes("metabo-sbe-650")) &&
     await pg.locator('#vertChips [data-vertical="appliances"][aria-pressed="true"]').count() === 1, `?v=appliances&m=metabo-sbe-650 opens that model (${sbe.length} parts)`);
  await pg.fill("#q", "143115660");
  await pg.waitForTimeout(400);
  ok((await pg.locator(".card").count()) === 1 && /SBE 760/.test(await pg.locator(".eqcard").innerText()), "search 143115660 finds the shared Metabo 626 bearing, fitting several models");
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, "no horizontal overflow at 390px on Belts");
  await pg.close();
}
{
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await pg.goto(url);
  await pg.waitForTimeout(400);
  const bearing = pg.locator(".card", { has: pg.locator('[data-detail="n0117"]') });
  ok(/Stock no\./i.test(await bearing.locator(".refs").innerText()) && !/MVR|price/i.test(await bearing.locator(".refs").innerText()), "bike bearing n0117 shows its stock no. line, no price");
  await pg.close();
}

console.log("\nHeavy machinery (RTI 12438): type headings, common here, new parts");
{
  const pg = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  pg.on("pageerror", e => errors.push("pageerror(hm): " + e.message));
  const chips = () => pg.locator("#modelChips [data-model]").evaluateAll(els => els.map(e => e.dataset.model));
  const heads = () => pg.locator("#modelChips .mtype").evaluateAll(els => els.map(e => e.textContent));
  await pg.goto(url + "?v=machinery&b=Kobelco");
  await pg.waitForSelector("#modelChips [data-model]", { timeout: 8000 });
  await pg.waitForTimeout(200);
  ok((await heads()).join("|") === "Excavators|Cranes", `Kobelco machines sit under type headings (${(await heads()).join(", ")})`);
  const kChips = await chips();
  ok(kChips.length === 8 && kChips[kChips.length - 1] === "kobelco-rk250", `Kobelco lists 8 machines, the RK250 crane under Cranes (${kChips.length})`);
  ok(await pg.locator('#modelChips [data-model="kobelco-sk380xdlc-10"].hotpick').count() === 1, "SK380XDLC-10 carries the common-here mark");
  ok(await pg.locator("#modelChips .hotpick").count() === 8, "all 8 Kobelco machines are common here (RTI family >= 15)");
  ok(/common here/.test(await pg.locator("#step2Label").textContent()), "Step 2 label explains the ● common-here mark on Heavy machinery");
  ok(!/\d\s*parts/.test(await pg.locator('#modelChips [data-model="kobelco-rk250"]').textContent()) && await pg.locator('#modelChips [data-model="kobelco-rk250"] .cc').count() === 0, "RK250 (no parts yet) shows no '0 parts' count");
  ok(!/\b97\b|\b560\b|RTI/.test(await pg.locator("#modelChips").textContent()), "the RTI count is not rendered");
  await pg.click('#brandChips [data-brand="Caterpillar"]');
  await pg.waitForTimeout(200);
  const cChips = await chips();
  ok((await heads()).join("|") === "Excavators|Wheel & skid-steer loaders" && cChips.indexOf("cat-924h-wheel-loader") < cChips.indexOf("cat-950h-wheel-loader"),
     "Caterpillar: Excavators then Wheel & skid-steer loaders; common 924H before 950H");
  ok(await pg.locator('#modelChips [data-model="cat-950h-wheel-loader"].hotpick').count() === 0, "950H (10 registrations) has no common mark");
  await pg.click('#brandChips [data-brand="Komatsu"]');
  await pg.waitForTimeout(200);
  ok((await chips())[0] === "komatsu-pc56-7" && await pg.locator("#modelChips .hotpick").count() === 1, "Komatsu: PC56-7 (common) listed first, the only marked one");
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, "no horizontal overflow at 390px on the machinery list");
  await pg.setViewportSize({ width: 1280, height: 900 });
  await pg.click('[data-vertical="outboards"]');
  await pg.waitForSelector("#brandChips [data-brand]");
  await pg.click('#brandChips [data-brand="Mercury"]');
  await pg.waitForTimeout(200);
  ok(await pg.locator("#modelChips .hotpick, #modelChips .mtype").count() === 0 && !/common here/.test(await pg.locator("#step2Label").textContent()),
     "outboards: no type headings or common marks (machinery only)");

  await pg.goto(url + "?v=machinery&m=cat-336d-336d2-excavator");
  await pg.waitForSelector(".eqcard", { timeout: 8000 });
  await pg.waitForTimeout(300);
  ok(await pg.locator(".card").count() === 19, `Cat 336D lists 19 parts (${await pg.locator(".card").count()})`);
  const t0762 = await pg.locator(".eqcard", { has: pg.locator('[data-detail="hm063"]') }).locator(".refs").innerText();
  ok(/Stock no\./i.test(t0762) && /FIL1405/.test(t0762) && !/MVR|price/i.test(t0762), `1R-0762 shows its stock tag (${t0762.replace(/\n/g, " ")})`);
  /* 9, not 10: FIL2164 is the primary air filter 453-5509 only; the secondary 471-6955 (hm075) carries no tag. */
  ok(await pg.locator(".eqcard .refs").count() === 9 && await pg.locator('.eqcard:has([data-detail="hm075"]) .refs').count() === 0 &&
     /FIL2164/.test(await pg.locator('.eqcard:has([data-detail="hm074"]) .refs').innerText()),
     `Cat 336D: stock tags on ${await pg.locator(".eqcard .refs").count()} parts; FIL2164 on the primary air filter only`);
  await pg.click('[data-detail="m01281"]');
  await pg.waitForTimeout(300);
  const d326 = await pg.locator("#detailBody").textContent();
  ok(/Cross-reference:/.test(d326) && /FIL1588/.test(d326) && /FIL1335/.test(d326) && /FIL1406/.test(d326), "326-1644 drawer: cross-reference label and all 3 BNF items");
  ok(/320D/.test(d326) && /924H/.test(d326) && /950H/.test(d326), "326-1644 drawer lists the 320D, 336D, 924H and 950H it fits");
  await pg.keyboard.press("Escape");

  await pg.goto(url + "?v=machinery&m=kobelco-sk380xdlc-10");
  await pg.waitForSelector(".eqcard", { timeout: 8000 });
  await pg.waitForTimeout(300);
  const unvSk380 = pg.locator('.eqcard:has([data-detail="hm035"]) .unver');
  ok(await unvSk380.count() === 1 && /Number to be confirmed/.test(await unvSk380.textContent()), "verify row (SK380XDLC-10 VH15613E0470) shows \"Number to be confirmed — verify\"");

  /* VHS156072190 (m01597): confirmed on SK350LC-8, to be confirmed on SK330-8 / SK220-10 / SK380XDLC-10 / SK200-8 (verifyFits). */
  const vhsUnv = async (q) => {
    await pg.goto(url + q);
    await pg.waitForSelector('.eqcard:has([data-detail="m01597"])', { timeout: 8000 });
    await pg.waitForTimeout(200);
    const card = await pg.locator('.eqcard:has([data-detail="m01597"]) .unver').count();
    await pg.click('[data-detail="m01597"]');
    await pg.waitForTimeout(250);
    const det = await pg.locator("#detailBody .unver").count();
    await pg.keyboard.press("Escape");
    return [card, det];
  };
  ok((await vhsUnv("?v=machinery&m=kobelco-sk350lc-8")).join() === "0,0", "VHS156072190 on SK350LC-8: confirmed (no verify badge on card or detail)");
  ok((await vhsUnv("?v=machinery&m=kobelco-sk330-8")).join() === "1,1", "VHS156072190 on SK330-8: \"Number to be confirmed\" on card and detail");
  ok((await vhsUnv("?v=machinery&m=kobelco-sk220-10")).join() === "1,1", "VHS156072190 on SK220-10: \"Number to be confirmed\" on card and detail");
  ok((await vhsUnv("?v=machinery&m=kobelco-sk380xdlc-10")).join() === "1,1", "VHS156072190 on SK380XDLC-10: \"Number to be confirmed\" on card and detail");
  ok((await vhsUnv("?v=machinery&q=VHS156072190")).join() === "0,0", "VHS156072190 with no machine selected: confirmed");

  /* Long fitment chips wrap inside their card (no chip past the card edge, no card past the page). */
  const chipOverflow = () => pg.evaluate(() => {
    const vw = document.documentElement.clientWidth, bad = [];
    for (const c of document.querySelectorAll(".fitchip, .fitfull .m")) {
      const box = c.closest(".card, .fitfull");
      if (!box || !c.offsetParent) continue;
      /* the card itself must also stay inside its grid (a nowrap chip used to widen it) */
      const wrap = box.closest(".grid, #detailBody") || document.documentElement;
      const r = c.getBoundingClientRect(), b = box.getBoundingClientRect(), g = wrap.getBoundingClientRect();
      if (r.right > b.right + 0.5 || r.left < b.left - 0.5 || b.right > g.right + 0.5 || b.right > vw + 0.5) bad.push(c.textContent.trim());
    }
    return { bad, n: document.querySelectorAll(".fitchip").length, x: document.documentElement.scrollWidth - vw };
  });
  for (const w of [1280, 390]) {
    await pg.setViewportSize({ width: w, height: 900 });
    for (const q of ["?v=machinery&m=cat-336d-336d2-excavator", "?v=machinery&m=kobelco-sk350lc-8", "?v=machinery", "?v=belts", "?v=impellers", "?q=VHS156072190", "?"]) {
      await pg.goto(url + q);
      await pg.waitForSelector(".card", { timeout: 8000 });
      await pg.waitForTimeout(250);
      const r = await chipOverflow();
      ok((r.n > 0 || q === "?v=belts") && !r.bad.length && r.x <= 1, `${w}px ${q}: ${r.n} fit chips, none past its card${r.bad.length ? " (" + r.bad.slice(0, 3).join(" | ") + ")" : ""}`);
    }
    await pg.goto(url + "?v=machinery&m=cat-336d-336d2-excavator");
    await pg.waitForSelector(".eqcard", { timeout: 8000 });
    await pg.click('[data-detail="m01281"]');
    await pg.waitForTimeout(300);
    const r = await chipOverflow();
    ok(!r.bad.length, `${w}px 326-1644 detail: machine names stay inside the drawer`);
    await pg.keyboard.press("Escape");
  }
  const chip336 = pg.locator(".fitchip", { hasText: "Caterpillar 336D / 336D L / 336D2 / 336D2 L excavator" }).first();
  await pg.goto(url + "?v=machinery&m=cat-336d-336d2-excavator");
  await pg.waitForSelector(".eqcard", { timeout: 8000 });
  ok(await chip336.evaluate(e => e.getBoundingClientRect().height > 20), "at 390px the long Cat 336D chip wraps onto two lines");
  const shortChip = pg.locator('.fitchip', { hasText: /^Caterpillar 924H wheel loader$/ }).first();
  ok(await shortChip.count() > 0 && await shortChip.evaluate(e => e.getBoundingClientRect().height < 21 && getComputedStyle(e).fontSize === "10.5px"), "a short chip (Caterpillar 924H wheel loader) stays on one line at 390px, same size");
  await pg.setViewportSize({ width: 1280, height: 900 });

  await pg.goto(url + "?v=machinery&m=bobcat-e35-excavator");
  await pg.waitForSelector(".eqcard", { timeout: 8000 });
  await pg.waitForTimeout(300);
  ok(await pg.locator(".card").count() === 7 && await pg.locator(".card:has(.price .asklab)").count() === 7, "Bobcat E35: 7 parts, all ask-for-price");
  ok(await pg.locator(".card img, .card .art").count() === 0, "new machinery cards show no photo");
  const cardText = (await pg.locator(".card").allTextContents()).join(" ");
  ok((await outsideLinks(pg, "main")).length === 0 && !SOURCE_TEXT.test(cardText), "no outside link or source text on the machinery cards");
  await pg.close();
}


/* ================= Online checkout ================= */
const num2 = s => +String(s).replace(/[^0-9]/g, "");
const isApiNoise = t => /Failed to load resource|net::ERR_FAILED/.test(t);
async function checkoutPage(query = "", opts = {}) {
  const pg = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const net = await guard(pg, opts);
  pg.on("pageerror", e => errors.push("pageerror(co): " + e.message));
  pg.on("console", m => { if (m.type() === "error" && !isApiNoise(m.text())) errors.push("console(co): " + m.text()); });
  await pg.goto(url + query);
  await pg.waitForTimeout(600);
  await pg.evaluate(() => { localStorage.removeItem("avas.cart"); localStorage.removeItem("avas.cartctx"); });
  await pg.reload();
  await pg.waitForTimeout(600);
  return { pg, net };
}
async function fillCheckout(pg, phone, destination = "Hulhumalé", address = "Blue Villa, Magu") {
  await pg.fill("#coName", "Aishath <Shifa>");
  await pg.fill("#coPhone", phone);
  await pg.fill("#coEmail", "shifa@example.mv");
  await pg.selectOption("#coDestination", destination);
  await pg.fill("#coAddress", address);
  await pg.fill("#coNotes", "Wave 125i 2019");
}

/* ================= RTI 12438 Wave 2 vehicles ================= */
console.log("\nRTI 12438 Wave 2: Cars & vans, Pick-ups, trucks & buses, Electric bikes & three-wheelers");
{
  const pg = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(pg);
  const werr = [];
  pg.on("pageerror", e => werr.push(e.message));
  pg.on("console", m => { if (m.type() === "error") werr.push(m.text()); });
  const reqs = [];
  pg.on("request", r => { if (r.url().includes("data-wave2.js")) reqs.push(r.url()); });
  const chips = (sel) => pg.locator(`${sel} [data-model], ${sel} [data-gen]`).evaluateAll(els => els.map(e => e.dataset.model || e.dataset.gen));
  const heads = () => pg.locator("#modelChips .mtype").evaluateAll(els => els.map(e => e.textContent));
  const w2cards = '.card[data-vert="cars_vans"], .card[data-vert="trucks"], .card[data-vert="electric"]';
  /* a make chip toggles, so only click it when it is not already picked */
  const pick = async (b, m) => {
    if (await pg.locator(`#brandChips [data-brand="${b}"][aria-pressed="true"]`).count() === 0) await pg.click(`#brandChips [data-brand="${b}"]`);
    await pg.click(`#modelChips [data-model="${m}"]`);
    await pg.waitForTimeout(150);
  };
  const noPrice = async (what) => {
    const n = await pg.locator(w2cards).count();
    const ask = await pg.locator(`${w2cards.split(", ").map(s => s + ":has(.price .asklab)").join(", ")}`).count();
    ok(n === ask && await pg.locator(".card .price .amt").count() === 0 && !/MVR\s*\d/.test(await pg.locator("#grid").textContent()),
       `${what}: every card is Ask for price, no price shown (${n} cards)`);
  };
  await pg.goto(url);
  await pg.waitForTimeout(300);
  ok(reqs.length === 0, "data-wave2.js is not loaded until a Wave 2 group or a search needs it");

  /* Cars & vans: make -> model -> generation */
  await pg.click('#vertChips [data-vertical="cars_vans"]');
  await pg.waitForSelector("#brandChips [data-brand]", { timeout: 8000 });
  ok(reqs.length === 1, "Cars & vans loads data-wave2.js once, on demand");
  ok(await pg.locator('#vertChips [data-vertical="cars_vans"][aria-pressed="true"]').count() === 1, "Cars & vans is pressed under What are you fixing?");
  ok((await pg.locator("#brandChips [data-brand]").allTextContents()).join() === "Daihatsu,Honda,Mazda,Mitsubishi,Nissan,Suzuki,Toyota", "Step 1 lists the car and van makes A–Z");
  ok(await pg.locator("#lede").count() === 0, "Cars & vans: no intro paragraph");
  ok(await pg.locator("#rTitle").textContent() === "Cars & vans · all parts" && await pg.locator(w2cards).count() === 165, "no make picked: all 165 car and van parts");
  await pg.click('#brandChips [data-brand="Toyota"]');
  await pg.waitForTimeout(200);
  ok((await heads()).join("|") === "Cars / jeeps|Vans & ambulances", `Toyota models sit under Cars / jeeps and Vans & ambulances (${(await heads()).join(", ")})`);
  const tChips = await chips("#modelChips");
  ok(tChips[0] === "toyota-aqua" && tChips[1] === "toyota-vitz" && tChips.includes("toyota-hiace") && tChips.length === 10, "most registered first: Aqua, then Vitz; 10 Toyota car / van models");
  ok(await pg.locator('#modelChips [data-model="toyota-vitz"].hotpick').count() === 1 && await pg.locator('#modelChips [data-model="toyota-prius-zvw30"].hotpick').count() === 0,
     "Vitz (906 registrations) is common here, Prius (60) is not");
  ok(!(await pg.locator("#genRow").isVisible()), "Step 3 stays hidden until a model is picked");
  await pg.click('#modelChips [data-model="toyota-vitz"]');
  await pg.waitForTimeout(200);
  ok(await pg.locator("#genRow").isVisible() && /generation or chassis code/.test(await pg.locator("#step3Label").textContent()), "Step 3 — pick the generation or chassis code appears");
  ok((await chips("#genChips")).join() === "toyota-vitz-g1,toyota-vitz-g2,toyota-vitz-g3,toyota-vitz-g4", "Vitz shows its 4 generations / chassis groups");
  ok(await pg.locator(w2cards).count() === 21 && /NSP130, NHP130, KSP130/.test(await pg.locator("#rNote").textContent()), "Vitz: 21 parts and its chassis codes in the model note");
  await pg.click('#genChips [data-gen="toyota-vitz-g3"]');
  await pg.waitForTimeout(200);
  ok(await pg.locator(w2cards).count() === 5 && await pg.locator("#rTitle").textContent() === "Toyota Vitz / Yaris (XP90 / XP130) · XP130 NCP131 (1.5)", "picking XP130 NCP131 narrows to its 5 parts and names it in the title");
  ok(await pg.locator(".card .genline").evaluateAll(els => els.every(e => /XP130 NCP131 \(1\.5\)/.test(e.textContent) && /NCP131/.test(e.textContent))), "every card names its generation and the chassis it fits");
  ok(/[?&]g=toyota-vitz-g3/.test(pg.url()) && /m=toyota-vitz/.test(pg.url()), "the URL keeps the model and generation");
  ok(await pg.locator('#catWrap .catbtn').count() >= 2, "the rail lists this generation's part types");
  await noPrice("Vitz NCP131");
  await pg.click('#genChips [data-gen="toyota-vitz-g3"]');
  await pg.waitForTimeout(150);
  ok(await pg.locator(w2cards).count() === 21, "clicking the generation again shows the whole model");
  await pg.screenshot({ path: path.join(shots, "w2-01-vitz.png") });

  /* verify marks */
  await pg.click('#brandChips [data-brand="Mazda"]');
  await pg.click('#modelChips [data-model="mazda-demio-mazda2"]');
  await pg.waitForTimeout(200);
  ok(await pg.locator(w2cards).count() === 9 && await pg.locator(".card .unver").count() === 2, "Mazda Demio: 9 parts, the 2 verify parts carry the verify mark");
  const fil = pg.locator(".card", { hasText: "FIL1309" }).first();
  ok(/FIL1309 · OSK/.test(await fil.locator(".bnfline").textContent()) && /in stock|order in/.test(await fil.locator(".bnfline").textContent()),
     "stock tag shows the SKU, brand and In stock / Order in");
  ok(!/MVR|price|cost|qty|\b\d+ pcs/i.test(await pg.locator(".card .bnfline").allTextContents().then(t => t.join(" "))), "no price, cost or quantity in any stock tag");
  await pg.click('#brandChips [data-brand="Daihatsu"]');
  await pg.click('#modelChips [data-model="daihatsu-mira-es"]');
  await pg.waitForTimeout(200);
  ok(await pg.locator(w2cards).count() === 2 && await pg.locator(".card .unver").count() === 2, "verify-only Mira e:S still shows its 2 parts, both marked verify");
  await pg.locator(".card .moreb").first().click();
  await pg.waitForTimeout(250);
  ok(/not yet confirmed against a published catalogue/.test(await pg.locator("#detailBody").textContent()) && /Chassis:/.test(await pg.locator("#detailBody").textContent()),
     "a verify part's drawer explains the mark and lists the chassis codes");
  await pg.click("#detail [data-close]");
  /* bnf_review matches are never tags */
  for (const [b, m] of [["Nissan", "nissan-note-e12"], ["Nissan", "nissan-serena"], ["Toyota", "toyota-corolla"], ["Toyota", "toyota-noah-voxy"]]) {
    await pick(b, m);
    ok(!/FIL2078|FIL1757|FIL1758/.test(await pg.locator("#grid").textContent()), `${m}: no review-only BNF match (FIL2078 / FIL1757 / FIL1758) shown`);
  }
  ok(await pg.locator(".card", { hasText: "AY100-NS004" }).locator(".bnfline").count() === 0, "AY100-NS004 has no BNF tag");

  /* add to order: the line says which vehicle and generation */
  await pick("Toyota", "toyota-hiace");
  await pg.click('#genChips [data-gen="toyota-hiace-g1"]');
  await pg.waitForTimeout(150);
  await pg.locator(".card .addbtn").first().click();
  await pg.click("#cartOpen");
  await pg.waitForTimeout(300);
  ok(/For Toyota Hiace \/ Regius Ace \(H200\) KDH200 \/ KDH205 \(diesel\)/.test(await pg.locator("#cartBody").textContent()) && /price to confirm/.test(await pg.locator("#cartBody").textContent()),
     "an added Hiace part says which van and generation it is for, price to confirm");
  await pg.click("#cart [data-close]");
  await pg.evaluate(() => { state.cart = {}; saveCart(); });

  /* Pick-ups, trucks & buses */
  await pg.click('#vertChips [data-vertical="trucks"]');
  await pg.waitForSelector("#brandChips [data-brand]");
  ok(reqs.length === 1, "switching between Wave 2 groups does not reload data-wave2.js");
  await pg.click('#brandChips [data-brand="Toyota"]');
  await pg.waitForTimeout(150);
  ok((await heads()).join("|") === "Pick-ups|Buses / minibuses" && (await chips("#modelChips")).join() === "toyota-dyna,toyota-coaster", "Toyota: Dyna under Pick-ups, Coaster under Buses / minibuses");
  await pg.click('#modelChips [data-model="toyota-dyna"]');
  await pg.waitForTimeout(150);
  ok((await chips("#genChips")).length === 5 && await pg.locator(w2cards).count() === 19, "Dyna: 5 chassis groups, 19 parts");
  await pg.click('#brandChips [data-brand="Mazda"]');
  await pg.waitForTimeout(150);
  ok(await pg.locator('#modelChips [data-model="mazda-titan"] .cc').textContent() === "ask for price", "Mazda Titan's chip says ask for price, not 0 parts");
  await pg.click('#modelChips [data-model="mazda-titan"]');
  await pg.waitForTimeout(200);
  const titan = await pg.locator("#grid").textContent();
  ok(/Ask for a price/.test(titan) && /chassis number/.test(titan) && await pg.locator(".askview .asklist li").count() >= 2 && !(await pg.locator("#genRow").isVisible()),
     "Mazda Titan opens the Ask-for-price view: parts we quote and the chassis number");
  ok(/^https:\/\/wa\.me\/960\d+\?text=/.test(await pg.locator("#askEngine").getAttribute("href")) && /Mazda%20Titan/.test(await pg.locator("#askEngine").getAttribute("href")), "its WhatsApp button names the Titan");

  /* Electric bikes & three-wheelers */
  await pg.click('#vertChips [data-vertical="electric"]');
  await pg.waitForSelector("#brandChips [data-brand]");
  await pg.waitForTimeout(150);
  ok(await pg.locator(".askcard").count() === 19 && await pg.locator(".card:not(.askcard)").count() === 0, "Electric: 19 Ask-for-price model cards, no part cards");
  ok(await pg.locator("#rCount").textContent() === "Models to quote", "the header reads Models to quote, with no number");
  ok(await pg.locator("#lede").count() === 0, "Electric: no intro paragraph");
  await noPrice("Electric list");
  await pg.screenshot({ path: path.join(shots, "w2-02-electric.png") });
  await pg.click('#brandChips [data-brand="Zhiwalk"]');
  await pg.waitForTimeout(150);
  ok((await heads()).join("|") === "Electric two-wheelers|Three-wheelers" && await pg.locator(".askcard").count() === 2, "Zhiwalk: two-wheeler and three-wheeler headings, 2 cards");
  await pg.locator('.askcard [data-pick="zhiwalk-e2w"]').click();
  await pg.waitForTimeout(250);
  const zv = await pg.locator(".askview").textContent();
  ok(["Brake pads or brake shoes (front and rear)", "Tyres and tubes", "Battery and charger", "Controller / throttle"].every(t => zv.includes(t)), "Zhiwalk Ask-for-price view lists brakes, tyres and tubes, battery and charger, controller");
  ok(/Send the make, model and a photo of the old part or the frame\/serial number/.test(zv), "and asks for the make, model and a photo of the old part or the frame/serial number");
  ok(await pg.locator("#rCount").textContent() === "Ask for price", "the header count reads Ask for price, not 0 parts");
  ok(/Send the photo or frame number on WhatsApp/.test(await pg.locator("#askEngine").textContent()) && /frame%2Fserial%20number/.test(await pg.locator("#askEngine").getAttribute("href")), "WhatsApp button for the photo or frame number");
  await pg.screenshot({ path: path.join(shots, "w2-03-ask.png") });
  for (const [b, m, t] of [["Weihai Ceylon", "weihai-ceylon-ims304", "Three-wheelers"], ["Lvtong", "lvtong-buggy", "Buggies / golf carts"], ["Yamaha", "yamaha-golf", "Buggies / golf carts"]]) {
    await pg.click(`#brandChips [data-brand="${b}"]`);
    await pg.waitForTimeout(100);
    const h = await heads();
    await pg.click(`#modelChips [data-model="${m}"]`);
    await pg.waitForTimeout(150);
    ok(h.includes(t) && await pg.locator(".askview .asklist li").count() >= 2 && /photo of the old part/.test(await pg.locator(".askview").textContent()), `${m}: under ${t}, Ask-for-price view with what we quote`);
  }

  /* search from the default page */
  const sp = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(sp);
  sp.on("pageerror", e => werr.push(e.message));
  await sp.goto(url);
  await sp.waitForTimeout(300);
  const search = async (q) => { await sp.fill("#q", q); await sp.waitForTimeout(700); return sp.locator(w2cards).count(); };
  ok(await search("Hiace") === 12, "search \"Hiace\" from the bike page finds the 12 Hiace parts");
  ok(await search("AY100-NS004") === 7 && await search("AY100NS004") === 7, "OEM number AY100-NS004 is found with or without the dash (7 lines)");
  ok(await search("KDH200") === 5, "chassis code KDH200 finds the Hiace diesel parts");
  ok(await search("FIL2078") === 0, "review-only FIL2078 finds no Wave 2 part");
  ok(await search("zhiwalk") === 2 && await sp.locator(".askcard").count() === 2, "search \"zhiwalk\" shows its 2 Ask-for-price models");
  await sp.locator('.askcard [data-pick="zhiwalk-tr11"]').click();
  await sp.waitForTimeout(300);
  ok(await sp.locator('#vertChips [data-vertical="electric"][aria-pressed="true"]').count() === 1 && await sp.locator('#modelChips [data-model="zhiwalk-tr11"][aria-pressed="true"]').count() === 1 &&
     await sp.locator(".askview").count() === 1 && await sp.locator("#q").inputValue() === "", "its card opens the TR11 Ask-for-price view under Electric bikes & three-wheelers");
  await sp.close();

  /* deep link */
  await pg.goto(url + "?v=cars_vans&m=toyota-vitz&g=toyota-vitz-g3");
  await pg.waitForSelector('#genChips [data-gen="toyota-vitz-g3"][aria-pressed="true"]', { timeout: 8000 });
  ok(await pg.locator(w2cards).count() === 5, "deep link ?v=cars_vans&m=toyota-vitz&g=… opens the NCP131 parts");

  /* mobile */
  await pg.setViewportSize({ width: 390, height: 844 });
  await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, "no horizontal overflow at 390px on the generation picker");
  await pg.goto(url + "?v=electric&m=aima-e2w");
  await pg.waitForSelector(".askview", { timeout: 8000 });
  ok(await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, "no horizontal overflow at 390px on the Ask-for-price view");
  await pg.screenshot({ path: path.join(shots, "w2-04-ask-390.png") });
  await pg.setViewportSize({ width: 1400, height: 1000 });

  /* the single-file bundle carries Wave 2 inline */
  const dp = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(dp);
  const dreq = [];
  dp.on("request", r => { if (/data-[a-z0-9]+\.js/.test(r.url())) dreq.push(r.url()); });
  dp.on("pageerror", e => werr.push("dist: " + e.message));
  await dp.goto("file://" + path.join(dir, "dist", "avas-parts.html"));
  await dp.waitForTimeout(400);
  await dp.click('#vertChips [data-vertical="trucks"]');
  await dp.waitForTimeout(200);
  ok(await dp.locator('.card[data-vert="trucks"]:not(.askcard)').count() === 41 && await dp.locator('.askcard[data-askmodel="mazda-titan"]').count() === 1 && dreq.length === 0,
     "dist/avas-parts.html: Pick-ups, trucks & buses shows its 41 parts and the Mazda Titan Ask-for-price card, with no extra request");
  await dp.fill("#q", "NCP131");
  await dp.waitForTimeout(400);
  ok(await dp.locator('.card[data-vert="cars_vans"]').count() === 5, "dist: search NCP131 works offline");
  await dp.close();
  ok(werr.length === 0, "Wave 2 pages raise no JS errors" + (werr.length ? " → " + werr.join(" | ") : ""));
  await pg.close();
}

console.log("\nSidebar category rail: no count numbers");
{
  const pg = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(pg);
  await pg.goto(url);
  await pg.waitForTimeout(300);
  const ids = await pg.$$eval(".vchip", bs => bs.map(b => b.dataset.vertical));
  const bad = [];
  let rows = 0;
  let catVs = 0;
  for (const v of ids) {
    await pg.click(`.vchip[data-vertical="${v}"]`);
    /* A catalogue category (bearings, oil seals, …) hides the rail until
       someone searches inside it; search its first item's number to bring it up. */
    await pg.waitForFunction((v) => vertReady(v), v, { timeout: 15000 });
    if (await pg.evaluate((v) => isCatV(v), v)) {
      catVs++;
      ok(await pg.locator("#catWrap .catbtn").count() === 0, `${v}: catalogue category opens with the rail stepped aside`);
      const term = await pg.evaluate((v) => catItems(v)[0].oem || catItems(v)[0].sku, v);
      await pg.fill("#q", term);
    }
    await pg.waitForFunction(() => document.querySelectorAll("#catWrap .catbtn").length > 0, null, { timeout: 8000 });
    await pg.waitForTimeout(150);
    const r = await pg.locator("#catWrap .catbtn").evaluateAll(bs => bs.map(b => ({ t: b.textContent.trim(), spans: b.querySelectorAll("span").length, k: b.querySelectorAll(".k").length })));
    rows += r.length;
    for (const x of r) if (x.k || x.spans !== 1 || /\d+$/.test(x.t)) bad.push(`${v}: "${x.t}"`);
    if (!r.some(x => x.t === "All parts")) bad.push(`${v}: no All parts row`);
    if (await pg.inputValue("#q")) await pg.fill("#q", "");
  }
  ok(!bad.length && rows > ids.length, `no sidebar category row shows a count, in any of the ${ids.length} categories (${rows} rows)` + (bad.length ? " → " + bad.slice(0, 5).join("; ") : ""));
  ok(ids.length === 24 && catVs === 10, `the rail check covered all 24 category chips: 11 vehicle/machine (with the 3 Wave 2 groups), the 12 catalogue product categories (10 catalogue + belts and impellers) and Diving (${ids.length}, ${catVs} catalogue)`);
  await pg.click('.vchip[data-vertical="bikes"]');
  await pg.fill("#q", "oil filter");
  await pg.waitForTimeout(800);
  const sr = await pg.locator("#catWrap .catbtn").allTextContents();
  ok(sr.length > 2 && sr.every(t => !/\d\s*$/.test(t.trim())), `a site-wide search rail lists names only (${sr.length} rows)`);
  await pg.fill("#q", "");
  await pg.click('.vchip[data-vertical="outboards"]');
  await pg.waitForSelector("#catWrap .catbtn");
  const firstCat = await pg.locator("#catWrap .catbtn[data-cat]:not([data-cat=''])").first();
  const catId = await firstCat.getAttribute("data-cat");
  const all = await pg.locator(".card").count();
  await firstCat.click();
  await pg.waitForTimeout(200);
  const some = await pg.locator(".card").count();
  ok(some > 0 && some < all && await pg.locator(`.card`).evaluateAll((cs) => cs.length) === some, `a category row still filters (${catId}: ${some} of ${all} cards)`);
  await pg.close();
}

console.log("\nZero drops against origin/site (in the browser)");
{
  const { execFileSync } = await import("child_process");
  let get = null;
  /* current origin/site: everything live must still be on the page */
  try {
    const base = execFileSync("git", ["rev-parse", "origin/site"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    console.log(`  comparing with origin/site at ${base.slice(0, 7)}`);
    get = (f) => execFileSync("git", ["show", base + ":" + f], { cwd: dir, encoding: "utf8", maxBuffer: 1 << 28 });
  } catch { console.log("  origin/site not available; skipped"); }
  if (get) {
    const vm = await import("vm");
    const c = {}; vm.createContext(c);
    vm.runInContext(get("data.js") + "\n;globalThis.__D = {MODELS, PARTS};", c);
    for (const f of ["data-equip.js", "data-bnf.js", "data-dive.js"]) vm.runInContext(get(f), c);
    vm.runInContext("globalThis.__O = {EQUIP, BNF, DIVE};", c);
    const parts = [...c.__D.PARTS, ...c.__O.EQUIP.parts, ...c.__O.BNF.parts, ...c.__O.DIVE.parts].map(p => [p.id, p.oem, (p.fits || []).join(), p.tier || "", p.bnf ? p.bnf.sku || p.bnf.designation || "" : ""]);
    const models = [...c.__D.MODELS, ...c.__O.EQUIP.models, ...c.__O.DIVE.groups].map(m => m.id);
    const cvRows = (c.__O.BNF.cv || []).flatMap(b => b.rows.map(r => [r[0], r[1], b.id]));
    const verts = [...new Set([...c.__O.EQUIP.verticals.map(v => v.id), ...c.__O.BNF.verticals.map(v => v.id), ...c.__O.DIVE.verticals.map(v => v.id)])];
    const pg = await browser.newPage();
    await guard(pg);
    await pg.goto(url);
    await pg.evaluate(() => loadAll());
    await pg.waitForFunction(() => EQ.loaded && BN.loaded && DV.loaded && W2.loaded, null, { timeout: 15000 });
    const res = await pg.evaluate(({ parts, models, verts, cvRows }) => ({
      lostP: parts.filter(([id, oem, fits, tier, tag]) => { const p = PART_BY_ID[id]; return !p || p.oem !== oem || fits.split(",").filter(Boolean).some(f => !p.fits.includes(f)) || (p.tier || "") !== tier ||
        (p.bnf ? p.bnf.sku || p.bnf.designation || "" : "") !== tag; }).map(x => x[0]),
      lostM: models.filter(id => !MODEL_BY_ID[id]),
      lostV: verts.filter(v => !document.querySelector(`.vchip[data-vertical="${v}"]`)),
      w2: [W2.models.length, W2.parts.length],
      /* read each category's own list; as on origin/site, the 12 FKM O-rings that
         are also dive O-rings (dedupeDive) are listed once, under Diving */
      lostC: (() => { const have = new Set(cvRows.map(x => x[2]).filter((v, i, a) => a.indexOf(v) === i).flatMap(v => catItems(v).map(p => `${p.sku}|${p.oem}|${p.vertical}`)));
        const dive = new Set(DV.parts.map(p => p.sku));
        return cvRows.filter(([sku, oem, v]) => !have.has(`${sku}|${oem}|${v}`) && !(v === "o_rings" && dive.has(sku))).map(x => x[0]); })(),
    }), { parts, models, verts, cvRows });
    ok(cvRows.length > 10000 && !res.lostC.length, `every origin/site catalogue item is on the page in its category (${cvRows.length}; lost ${res.lostC.slice(0, 5).join(", ") || "none"})`);
    ok(!res.lostP.length, `the page still has every origin/site part with its number, fits, verify tier and BNF tag (${parts.length}; lost ${res.lostP.slice(0, 5).join(", ") || "none"})`);
    ok(!res.lostM.length && !res.lostV.length, `every origin/site model (${models.length}) and category chip (${verts.length}) is still on the page`);
    ok(res.w2.join() === "52,206", `plus the 52 Wave 2 models and 206 part lines (${res.w2.join(", ")})`);
    await pg.close();
  }
}

console.log("\nOnline checkout (flag on)");
{
  const { pg, net } = await checkoutPage();
  ok(net.turnstile === 0, "Turnstile script not loaded before checkout opens");
  const askDetail = await pg.locator(".card:has(.price .asklab) [data-detail]").first().getAttribute("data-detail");
  await pg.click(`[data-detail="${askDetail}"]`);
  await pg.waitForTimeout(400);
  const askText = await pg.locator("#detailBody").textContent();
  ok(/confirm the price and send you a quote/.test(askText) && !/WhatsApp/.test(askText), "flag on: ask-for-price detail says we quote it, not \"order on WhatsApp\"");
  await pg.click("#detail [data-close]");
  await pg.waitForTimeout(300);
  const pricedAdd = await pg.locator(".card:has(.price .amt) [data-add]").first().getAttribute("data-add");
  const askAdd = await pg.locator(".card:has(.price .asklab) [data-add]").first().getAttribute("data-add");
  const pricedP = await pg.evaluate(id => PART_BY_ID[id], pricedAdd);
  await pg.click(`.card [data-add="${pricedAdd}"]`);
  await pg.click(`.card [data-add="${pricedAdd}"]`);
  await pg.click(`.card [data-add="${askAdd}"]`);
  await pg.waitForTimeout(200);
  await pg.click("#cartOpen");
  await pg.waitForTimeout(400);
  ok(await pg.locator("#coOpen").isVisible() && !(await pg.locator("#goBtn").isVisible()), "cart shows Checkout instead of the WhatsApp button");
  const cartEst = await pg.locator("#coCartTotals").textContent();
  ok(!/Delivery/.test(cartEst) && /ShippingFree/.test(cartEst) && !/quoted/.test(cartEst), "cart estimate shows free shipping, no fee and no quote wording");
  ok(/Free delivery to Malé, Hulhumalé and boats/.test(await pg.locator("#coFoot").textContent()), "cart footer says delivery is free to the three destinations");
  await pg.click("#coOpen");
  await pg.waitForTimeout(400);
  ok(await pg.locator("#checkout.on").isVisible() && await pg.locator("#coForm").isVisible(), "checkout form opens from the cart");
  ok((await pg.locator("#coBack").textContent()).trim() === "← Cart", "checkout back button reads \"← Cart\"");
  const formText = await pg.locator("#coForm").textContent();
  for (const t of ["Free delivery to Malé, Hulhumalé or Boats (harbour drop-off)", "Pay by bank transfer only", "Cash on delivery is not available",
                   "Bank transfer details to follow", "Items marked Ask for price make this a quote request"])
    ok(formText.includes(t), `form says "${t}"`);
  ok(!/quoted manually|quoted later|Bank details will be shared/.test(formText), "form has no shipping-quote or old bank wording");
  const opts = await pg.locator("#coDestination option").evaluateAll(os => os.map(o => [o.value, o.textContent]));
  ok(JSON.stringify(opts) === JSON.stringify([["", "Choose destination"], ["Malé", "Malé"], ["Hulhumalé", "Hulhumalé"], ["Boats", "Boats (harbour drop-off)"]]),
     `destination select offers only Malé, Hulhumalé, Boats (${JSON.stringify(opts)})`);
  ok(await pg.locator("#coAtoll, #coIsland").count() === 0, "no atoll dropdown or island field");
  ok(await pg.locator("#coAddress").getAttribute("placeholder") === "House or shop name, road", "address placeholder for Malé/Hulhumalé");
  await pg.selectOption("#coDestination", "Boats");
  ok(await pg.locator("#coAddress").getAttribute("placeholder") === "Vessel name and harbour" && (await pg.locator("#coAddressLabel").textContent()) === "Vessel and harbour", "Boats switches the address field to vessel name and harbour");
  await pg.selectOption("#coDestination", "Hulhumalé");
  ok(await pg.locator("#coAddress").getAttribute("placeholder") === "House or shop name, road", "switching back restores the house/shop placeholder");
  ok(await pg.locator("#zoneList").count() === 0 && !/Delivery/.test(await pg.locator("footer.foot").textContent()), "footer has no Delivery column");
  const est = await pg.locator("#coTotals").textContent();
  const sub = pricedP.price * 2, gst = Math.round(sub * 0.08);
  ok(est.includes(`MVR ${sub.toLocaleString("en-US")}`) && est.includes(gst.toLocaleString("en-US")) && est.includes(`MVR ${(sub + gst).toLocaleString("en-US")} + quote`),
     `estimate = subtotal ${sub} + GST ${gst} on priced lines only`);
  ok(/confirmed by our server and your quote/.test(est), "estimate says final totals are confirmed later");
  await pg.waitForTimeout(200);
  ok(net.turnstile === 1, "Turnstile script injected once when the form opens");
  ok(await pg.evaluate(() => window.__ts.render) === 1 && await pg.locator("#coTurnstile .ts-stub").count() === 1, "Turnstile widget rendered into the form");
  ok((await pg.locator("#coSubmit").textContent()).trim() === "Send quote request", "submit reads \"Send quote request\" (not \"Cart\") when ask-for-price lines are present");
  await pg.screenshot({ path: path.join(shots, "10-checkout.png"), fullPage: false });

  console.log("\nCheckout validation");
  await fillCheckout(pg, "12345");
  await pg.click("#coSubmit");
  await pg.waitForTimeout(250);
  ok(net.api.length === 0, "bad phone blocks submit (no request sent)");
  ok(/7-digit/.test(await pg.locator('.ferr[data-err="phone"]').textContent()) && await pg.locator("#coPhone[aria-invalid=true]").count() === 1, "phone error shown inline");
  await pg.fill("#coName", "");
  await pg.click("#coSubmit");
  await pg.waitForTimeout(150);
  ok(net.api.length === 0 && (await pg.locator('.ferr[data-err="name"]').textContent()).length > 0, "missing name blocks submit");
  await pg.fill("#coName", "Aishath <Shifa>");
  await pg.fill("#coPhone", "+960 771-2345");
  await pg.selectOption("#coDestination", "");
  await pg.click("#coSubmit");
  await pg.waitForTimeout(150);
  ok(net.api.length === 0 && /Malé, Hulhumalé or Boats/.test(await pg.locator('.ferr[data-err="destination"]').textContent()), "missing destination blocks submit");
  await pg.selectOption("#coDestination", "Hulhumalé");

  console.log("\nCheckout error response");
  net.replies.push({ status: 422, body: { error: "invalid_customer", message: "We could not verify <that> phone number.", fields: { phone: "Phone number not recognised" } } });
  await pg.click("#coSubmit");
  await pg.waitForTimeout(500);
  ok(net.api.length === 1, "valid form posts to the API" + (net.api.length ? "" : " → " + await pg.locator("#coError").textContent() + " / " + await pg.locator(".ferr").allTextContents()));
  ok((await pg.locator("#coError").textContent()) === "We could not verify <that> phone number." && await pg.locator("#coError").isVisible(), "server error message shown inline (as text, escaped)");
  ok((await pg.locator('.ferr[data-err="phone"]').textContent()) === "Phone number not recognised", "server field error shown next to the field");
  ok(await pg.locator("#coForm").isVisible() && !(await pg.locator("#coSubmit").isDisabled()), "form kept and submit re-enabled after an error");
  ok(await pg.evaluate(() => window.__ts.reset) === 1, "Turnstile reset after an error");
  ok((await pg.locator("#cartN").textContent()).trim() === "3", "cart untouched after an error");
  await pg.screenshot({ path: path.join(shots, "11-checkout-error.png"), fullPage: false });

  console.log("\nCheckout success");
  await pg.waitForTimeout(100);   // the stub re-issues a token after reset
  net.replies.push({ status: 201, body: { orderNo: "AV-2611-0001", trackUrl: "https://api.avas.parts/track/tok123", status: "quote_requested",
    totals: { currency: "MVR", subtotal: sub, gst, shipping: 0, shippingPending: false, total: null, hasAskLines: true } } });
  await pg.click("#coSubmit");
  await pg.waitForTimeout(500);
  ok(net.api.length === 2, "retry posts again");
  const [first, req] = net.api;
  ok(req.url === "https://api.avas.parts/api/orders", `posts to SHOP.ordersApi /api/orders (${req.url})`);
  ok(req.headers["content-type"] === "application/json", "Content-Type: application/json");
  ok(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(req.headers["idempotency-key"] || ""), `Idempotency-Key is a UUID (${req.headers["idempotency-key"]})`);
  ok(first.headers["idempotency-key"] === req.headers["idempotency-key"], "retry of the same submission reuses the Idempotency-Key");
  ok(req.body.turnstileToken === "test-token", "turnstileToken sent in the body");
  const want = [{ id: pricedAdd, qty: 2 }, { id: askAdd, qty: 1 }];
  ok(JSON.stringify(req.body.lines.map(({ id, qty }) => ({ id, qty }))) === JSON.stringify(want), `lines carry ids and quantities (${JSON.stringify(req.body.lines)})`);
  ok(req.body.lines.every(l => !("forMachine" in l)), "forMachine omitted when no machine is known");
  const c = req.body.customer;
  ok(c.name === "Aishath <Shifa>" && c.phone === "+9607712345" && c.email === "shifa@example.mv" && c.destination === "Hulhumalé" && c.atoll === "Hulhumalé" &&
     c.island === "Hulhumalé" && c.address === "Blue Villa, Magu" && c.notes === "Wave 125i 2019", `customer fields sent (${JSON.stringify(c)})`);
  ok(await pg.locator("#coDone").isVisible() && (await pg.locator("#coDone .cono").textContent()) === "AV-2611-0001", "confirmation shows the order number");
  const doneQ = await pg.locator("#coDone").textContent();
  ok(/price the items marked Ask for price/.test(doneQ) && /Delivery is free/.test(doneQ) && !/shipping/i.test(doneQ), "confirmation explains the quote request, free delivery, no shipping quote");
  const link = pg.locator("#coDone a.cotrack");
  ok(await link.getAttribute("href") === "https://api.avas.parts/track/tok123" && await link.getAttribute("target") === "_blank" &&
     /noopener/.test(await link.getAttribute("rel")) && (await link.textContent()).includes("Track your order"), "Track your order link opens trackUrl in a new tab");
  ok((await pg.locator("#cartN").textContent()).trim() === "0" && await pg.evaluate(() => localStorage.getItem("avas.cart")) === "{}", "cart cleared after the order");
  await pg.screenshot({ path: path.join(shots, "12-checkout-done.png"), fullPage: false });
  ok(net.unexpected.length === 0, "no unmocked API calls" + (net.unexpected.length ? " → " + net.unexpected.join(", ") : ""));
  const overflow3 = await pg.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  ok(overflow3 <= 1, `checkout has no horizontal overflow at 390px (${overflow3}px)`);
  await pg.close();
}

console.log("\nCheckout: pending payment, machine context, ?checkout=online and ?api=");
{
  const { pg, net } = await checkoutPage("?checkout=online&api=http://127.0.0.1:8787/", { checkoutOff: true });
  ok(await pg.evaluate(() => SHOP.onlineCheckout) === false, "flag off in data, on via ?checkout=online");
  await pg.click('[data-brand="Honda"]');
  await pg.waitForTimeout(200);
  await pg.click(`[data-model="${WAVE}"]`);
  await pg.waitForTimeout(250);
  ok(new URL(pg.url()).searchParams.get("checkout") === "online", "?checkout=online survives the URL rewrite when a model is picked");
  const id = await pg.locator(".card:has(.price .amt) [data-add]").first().getAttribute("data-add");
  await pg.click(`.card [data-add="${id}"]`);
  await pg.click("#cartOpen");
  await pg.waitForTimeout(400);
  ok(await pg.locator("#coOpen").isVisible(), "Checkout button shown via ?checkout=online");
  await pg.click("#coOpen");
  await pg.waitForTimeout(400);
  ok(await pg.locator("#coAskNote").isHidden() && (await pg.locator("#coSubmit").textContent()).trim() === "Place order", "no quote-request note without ask-for-price lines");
  await fillCheckout(pg, "7712345", "Boats", "MV Sea Star, North Harbour");
  net.replies.push({ status: 200, body: { orderNo: "AV-2611-0002", trackUrl: "javascript:alert(1)", status: "pending_payment",
    totals: { currency: "MVR", subtotal: 100, gst: 8, shipping: 0, shippingPending: false, total: 108, hasAskLines: false } } });
  await pg.click("#coSubmit");
  await pg.waitForTimeout(500);
  const req = net.api[0];
  ok(req && req.url === "http://127.0.0.1:8787/api/orders", `?api= overrides the API base (${req && req.url})`);
  ok(req && req.body.lines[0].forMachine && req.body.lines[0].forMachine.includes("Wave 125i"), `forMachine names the picked bike (${req && req.body.lines[0].forMachine})`);
  ok(req && req.body.customer.phone === "7712345", "7-digit phone accepted without +960");
  ok(req && req.body.customer.destination === "Boats" && req.body.customer.atoll === "Boats" && req.body.customer.island === "Boats" && req.body.customer.address === "MV Sea Star, North Harbour", `Boats sent as the canonical destination (${req && JSON.stringify(req.body.customer)})`);
  const doneP = await pg.locator("#coDone").textContent();
  ok(/awaiting payment by bank transfer/.test(doneP) && /Bank transfer details to follow/.test(doneP) && /cash on delivery is not available/i.test(doneP) && /Total with free delivery: MVR 108/.test(doneP) && !/quote shipping|before shipping/.test(doneP),
     "confirmation explains awaiting bank transfer, free delivery, no COD");
  ok(await pg.locator("#coDone a.cotrack").count() === 0, "non-http trackUrl is not linked");
  await pg.close();
}
{
  const { pg, net } = await checkoutPage("?checkout=online&api=javascript:alert(1)", { checkoutOff: true });
  await pg.click(".card:has(.price .amt) [data-add] >> nth=0");
  await pg.click("#cartOpen");
  await pg.waitForTimeout(300);
  await pg.click("#coOpen");
  await pg.waitForTimeout(400);
  await fillCheckout(pg, "7712345");
  net.replies.push({ status: 500, body: "oops" });
  await pg.click("#coSubmit");
  await pg.waitForTimeout(500);
  ok(net.api[0] && net.api[0].url === "https://api.avas.parts/api/orders", "non-http ?api= is ignored");
  ok(/error 500/.test(await pg.locator("#coError").textContent()), "a server error without a message still shows a readable error");
  await pg.close();
}
{
  const { pg, net } = await checkoutPage("", { checkoutOff: true });
  await pg.click(".card:has(.price .amt) [data-add] >> nth=0");
  await pg.click("#cartOpen");
  await pg.waitForTimeout(300);
  ok(await pg.locator("#goBtn").isVisible() && !(await pg.locator("#coOpen").isVisible()) && await pg.locator("#checkout.on").count() === 0, "flag off: WhatsApp button still there, no checkout");
  ok(net.turnstile === 0 && net.api.length === 0, "flag off: no Turnstile or API requests");
  await pg.close();
}

/* ================= Phones: 360px and 390px ================= */
async function mobileRun(width) {
  console.log(`\nPhone ${width}px`);
  const pg = await browser.newPage({ viewport: { width, height: 780 }, isMobile: true, hasTouch: true });
  const net = await guard(pg);
  pg.on("pageerror", e => errors.push(`pageerror(${width}): ` + e.message));
  pg.on("console", m => { if (m.type() === "error" && !isApiNoise(m.text())) errors.push(`console(${width}): ` + m.text()); });
  await pg.goto(url);
  await pg.evaluate(() => { localStorage.clear(); });
  await pg.reload();
  await pg.waitForTimeout(700);
  const over = () => pg.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - document.documentElement.clientWidth);
  const box = sel => pg.locator(sel).first().boundingBox();
  const inView = b => b && b.x >= -0.5 && b.x + b.width <= width + 0.5 && b.height > 0;
  const tall = async (sel, min = 40) => { const b = await box(sel); return !!b && b.height >= min; };

  ok(await over() <= 1, `home: no horizontal overflow (${await over()}px)`);
  const [logo, q, cart, h1] = await Promise.all([".logo", "#q", "#cartOpen", ".hero h1"].map(box));
  ok([logo, q, cart].every(inView), "logo, Cart and the hero search all on screen");
  ok(await pg.locator("#modeSwitch, [data-skin], header.bar .mode").count() === 0 &&
     await pg.locator("header.bar button", { hasText: /^\s*(Shop|Counter)\s*$/ }).count() === 0, "header: no Shop / Counter switch");
  ok(Math.abs((logo.y + logo.height / 2) - (cart.y + cart.height / 2)) < 6 && await pg.locator("header.bar #q").count() === 0 && q.y > h1.y + h1.height,
     "header: logo and Cart share one row; search sits below the hero headline, outside the header");
  ok(q.width >= width - 40 && q.height >= 44, `search is full width and 44px+ tall (${Math.round(q.width)}×${Math.round(q.height)})`);
  ok(await pg.locator("#q").evaluate(e => parseFloat(getComputedStyle(e).fontSize)) >= 16, "search text is 16px (no iOS zoom on focus)");
  ok(await tall("#cartOpen") && await tall("#vertChips .chip", 44) && await tall("#brandChips .chip", 44), "Order and picker chips are tappable (≥40/44px)");
  ok(await tall(".card .addbtn", 44), "Add button is 44px tall");
  ok(await pg.locator(".card .art, .card .nophoto, .card img").count() === 0 && await pg.locator(".card").first().evaluate(c => c.firstElementChild.classList.contains("cardtop")),
     "photoless cards have no image box and start with the name row");
  const firstAdd = await pg.locator(".card .addbtn").first().getAttribute("data-add");
  await pg.evaluate(id => { IMAGES[id] = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="; renderResults(); }, firstAdd);
  await pg.waitForTimeout(250);
  const art = await box(".card .art"), card = await box(".card");
  ok(!!art && inView(art) && art.height <= 64 && art.height < card.height / 4, `real-photo thumb stays modest and on screen (${art ? Math.round(art.height) : "-"}px of a ${Math.round(card.height)}px card)`);
  ok(await over() <= 1, `home with a photo card: no horizontal overflow (${await over()}px)`);
  await pg.evaluate(id => { delete IMAGES[id]; renderResults(); }, firstAdd);
  await pg.waitForTimeout(250);
  ok(await pg.locator(".kicker").evaluate(e => e.scrollWidth <= e.clientWidth + 1), "kicker wraps instead of overflowing");
  ok(await pg.locator(".foot").evaluate(e => e.scrollWidth <= e.clientWidth + 1), "footer wraps instead of overflowing");
  await pg.screenshot({ path: path.join(shots, `m${width}-01-home.png`) });

  /* model page */
  await pg.click('[data-brand="Honda"]');
  await pg.waitForTimeout(250);
  await pg.click(`[data-model="${WAVE}"]`);
  await pg.waitForTimeout(300);
  ok((await pg.locator("#rTitle").textContent()).includes("Wave 125i"), "model chip selectable by tap");
  ok(await over() <= 1, `model page: no horizontal overflow (${await over()}px)`);
  ok(await tall("#catWrap .catbtn", 44), "category rail buttons are 44px tall");
  const railScrolls = await pg.locator("#catWrap").evaluate(e => e.scrollWidth > e.clientWidth);
  await pg.locator('#catWrap [data-cat="brake"]').click();
  await pg.waitForTimeout(250);
  ok(railScrolls && await pg.locator('#catWrap [data-cat="brake"][aria-pressed="true"]').count() === 1, "category rail scrolls sideways and a category can be picked");
  const askPrice = pg.locator(".card .price .asklab").first();
  if (await askPrice.count()) ok(await askPrice.evaluate(e => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= innerWidth), "\"Ask for price\" not clipped");
  await pg.screenshot({ path: path.join(shots, `m${width}-02-model.png`) });
  await pg.click('#catWrap [data-cat=""]');
  await pg.waitForTimeout(200);

  /* search (from the whole catalogue) */
  await pg.click("#clearBtn");
  await pg.waitForTimeout(250);
  await pg.fill("#q", "brake pad pcx");
  await pg.waitForTimeout(400);
  ok(await pg.locator(".card").count() > 0 && await over() <= 1, `search: results and no horizontal overflow (${await over()}px)`);
  await pg.fill("#q", "");
  await pg.waitForTimeout(300);

  /* cart */
  const add = pg.locator(".card:has(.price .amt) .addbtn").first();
  await add.scrollIntoViewIfNeeded();
  await add.tap();
  await pg.waitForTimeout(250);
  ok((await pg.locator("#cartN").textContent()).trim() === "1", "Add works by tap");
  const cart2 = await box("#cartOpen");
  ok(inView(cart2) && inView(await box(".logo")) && cart2.height >= 40, "header still fits with the cart count showing");
  await pg.locator("#cartOpen").click();
  await pg.waitForTimeout(450);
  const drawer = await box("#cart");
  ok(drawer && Math.round(drawer.width) === width && drawer.x === 0, "order drawer is full width");
  ok(await tall("#cart .xbtn", 44) && await tall("#cartBody .qty button", 40), "close and quantity buttons are tappable");
  const coOpen = await box("#coOpen");
  ok(coOpen && coOpen.y + coOpen.height <= 780 && coOpen.height >= 48, "Checkout button visible without scrolling");
  ok(await over() <= 1, `cart: no horizontal overflow (${await over()}px)`);
  await pg.screenshot({ path: path.join(shots, `m${width}-03-cart.png`) });

  /* checkout form */
  await pg.locator("#coOpen").tap();
  await pg.waitForTimeout(450);
  ok(await pg.locator("#checkout.on").isVisible(), "checkout opens");
  for (const id of ["#coName", "#coPhone", "#coEmail", "#coDestination", "#coAddress"]) {
    const b = await box(id);
    ok(inView(b) && b.height >= 44 && await pg.locator(id).evaluate(e => parseFloat(getComputedStyle(e).fontSize)) >= 16, `${id} is full-size (${Math.round(b.width)}×${Math.round(b.height)}, 16px text)`);
  }
  await fillCheckout(pg, "7712345", "Boats", "MV Sea Star, North Harbour");
  ok(await pg.locator("#coAddress").inputValue() === "MV Sea Star, North Harbour" && await pg.locator("#coDestination").inputValue() === "Boats", "fields fillable on a phone");
  await pg.locator("#coSubmit").scrollIntoViewIfNeeded();
  const sub = await box("#coSubmit");
  ok(sub && sub.y >= 0 && sub.y + sub.height <= 780 && sub.height >= 48 && inView(sub), "Place order button reachable and full-size");
  ok(await over() <= 1, `checkout: no horizontal overflow (${await over()}px)`);
  await pg.screenshot({ path: path.join(shots, `m${width}-04-checkout.png`) });
  await pg.waitForTimeout(150);
  net.replies.push({ status: 201, body: { orderNo: "AV-2611-0009", trackUrl: "https://api.avas.parts/track/tok9", status: "pending_payment",
    totals: { currency: "MVR", subtotal: 100, gst: 8, shipping: 0, shippingPending: false, total: 108, hasAskLines: false } } });
  await pg.locator("#coSubmit").tap();
  await pg.waitForTimeout(500);
  ok(await pg.locator("#coDone").isVisible() && /Bank transfer details to follow/.test(await pg.locator("#coDone").textContent()), "confirmation shows, with the bank-transfer placeholder");
  const track = await box("#coDone a.cotrack");
  ok(inView(track) && await over() <= 1, "confirmation fits the screen");
  await pg.screenshot({ path: path.join(shots, `m${width}-05-done.png`) });
  ok(net.unexpected.length === 0, "no unmocked API calls");
  await pg.close();
}
await mobileRun(360);
await mobileRun(390);

ok(net1.turnstile === 0 && net1.api.length === 0, "WhatsApp run made no Turnstile or API requests");

/* Site-wide rule: no item count numbers on chips, dropdowns or result headers. */
{
  const pg = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(pg, { checkoutOff: true });
  const digitFree = (t) => !/\d/.test(t.replace(/\s+/g, " ").trim());
  await pg.goto(url + "?v=filters");
  await pg.waitForSelector("#brandChips .chip", { timeout: 10000 });
  await pg.waitForSelector("#facets select[data-fk=b] option:nth-child(2)", { state: "attached", timeout: 10000 });
  await pg.waitForTimeout(300);
  const typeTxt = await pg.locator("#brandChips .chip").allTextContents();
  ok(typeTxt.length > 2 && typeTxt[0].trim() === "All types" && typeTxt.every(digitFree) && await pg.locator("#brandChips .cc").count() === 0,
     "type chips (All types, Oil, Fuel...) show no count numbers");
  const facetTxt = await pg.locator("#facets .chip").allTextContents();
  ok(facetTxt.some(t => /In stock only/.test(t)) && facetTxt.every(digitFree) && await pg.locator("#facets .cc").count() === 0,
     "facet chips (incl. In stock only) show no count numbers");
  const opts = await pg.locator("#facets select option").allTextContents();
  const brandOpts = await pg.locator('#facets select[data-fk="b"] option').allTextContents();
  ok(brandOpts.length > 2 && brandOpts[0] === "All brands" && !brandOpts.some(t => /\(\d+\)\s*$/.test(t)) && !opts.some(t => /\(\d+\)\s*$/.test(t)),
     "Brands dropdown and other select options have no (N) suffix");
  ok(digitFree(await pg.locator("#rCount").textContent()), "result header #rCount shows no count");
  ok(digitFree(await pg.locator("#grid .morebtn").first().textContent()) && (await pg.locator("#grid .morebtn").first().textContent()).trim() === "Show more", "paging button is plain Show more");
  ok(await pg.locator("#lede").count() === 0, "no #lede intro paragraph, so no (N items) count in it");
  await pg.click('[data-vertical="outboards"]');
  await pg.waitForSelector("#brandChips [data-brand]", { timeout: 10000 });
  await pg.locator("#brandChips [data-brand]").first().click();
  await pg.waitForSelector("#modelChips [data-model]", { timeout: 10000 });
  const modelTxt = await pg.locator("#modelChips [data-model]").allTextContents();
  ok(modelTxt.length > 0 && modelTxt.every(t => !/\d+\s+(parts?|O-rings?)\b/.test(t)), "model chips show no 'N parts' counts");
  ok(await pg.locator("#cartN").count() === 1, "#cartN header cart badge still exists");
  await pg.close();
}


/* ---- header logo (English + Dhivehi), accent borders, intro text, footer ---- */
{
  console.log("\nHeader logo, borders, no intro text, footer");
  for (const w of [1400, 390, 360, 320]) {
    const pg = await browser.newPage({ viewport: { width: w, height: 800 } });
    await guard(pg);
    await pg.goto(url); await pg.waitForTimeout(600);
    const r = await pg.evaluate(() => {
      const dv = document.querySelector(".logo .logo-dv"), b = dv.querySelector("b"), cs = getComputedStyle(dv);
      const probe = document.createElement("i"); document.body.append(probe);
      const col = c => { probe.style.color = c; return getComputedStyle(probe).color; };
      const hot = col("var(--hot)"), ink = col("var(--ink)"); probe.remove();
      const rng = document.createRange(); rng.setStart(dv.lastChild, 0); rng.setEnd(dv.lastChild, dv.lastChild.length);
      const lk = document.querySelector(".logo").getBoundingClientRect(), ct = document.querySelector("#cartOpen").getBoundingClientRect();
      const en = document.querySelector(".logo-en").getBoundingClientRect(), dvr = dv.getBoundingClientRect();
      return {
        vis: dv.offsetWidth > 0, text: dv.textContent.replace(/\s+/g, " ").trim(), fam: cs.fontFamily, wt: cs.fontWeight,
        dir: dv.getAttribute("dir"), lang: dv.getAttribute("lang"), bCol: getComputedStyle(b).color, restCol: cs.color, hot, ink,
        overlap: lk.right > ct.left && lk.left < ct.right && lk.bottom > ct.top && lk.top < ct.bottom, gap: ct.left - lk.right,
        over: document.documentElement.scrollWidth - document.documentElement.clientWidth, vw: innerWidth,
        oneRow: Math.abs((lk.top + lk.height / 2) - (ct.top + ct.height / 2)) < 6 && document.querySelector("header.bar").getBoundingClientRect().height <= 64,
        center: Math.abs((en.top + en.height / 2) - (dvr.top + dvr.height / 2)),
        ovf: cs.overflow, sepNoBar: !getComputedStyle(document.querySelector(".logo-sep")).borderLeftWidth.match(/[1-9]/),
      };
    });
    ok(r.vis && r.text === "އަވަސް ޕާޓްސް", `${w}px: Dhivehi logo is visible with "އަވަސް ޕާޓްސް"`);
    ok(/^"?Mv Suruhee"?,/.test(r.fam) && r.wt === "700" && r.dir === "rtl" && r.lang === "dv", `${w}px: Dhivehi logo uses Mv Suruhee 700, dir=rtl, lang=dv`);
    ok(r.bCol === r.hot && r.restCol === r.ink, `${w}px: އަވަސް is --hot (${r.bCol}) and ޕާޓްސް is --ink (${r.restCol})`);
    ok(r.ovf !== "hidden" && r.sepNoBar, `${w}px: Dhivehi span is not clipped and the separator is not a bar`);
    ok(!r.overlap && r.gap >= 4, `${w}px: logo lockup does not overlap Cart (gap ${Math.round(r.gap)}px)`);
    ok(r.over <= 0 && r.oneRow, `${w}px: header is one row, no horizontal overflow (${r.over}px)`);
    ok(r.center < 8, `${w}px: English and Dhivehi logos share a centre line (${r.center.toFixed(1)}px off)`);
    if (w === 1400) {
      /* uniform borders: no thick colored left edge */
      for (const sel of [".search", ".mnote", ".divenote"]) {
        const u = await pg.evaluate(s => { const e = document.querySelector(s); e.hidden = false; const c = getComputedStyle(e);
          return ["Top", "Right", "Bottom", "Left"].map(k => c["border" + k + "Width"] + "|" + c["border" + k + "Color"] + "|" + c["border" + k + "Style"]); }, sel);
        ok(new Set(u).size === 1 && u[0].startsWith("1px"), `${sel}: 1px border, identical on all four sides`);
      }
      const nb = await pg.evaluate(() => { for (const s of [".notebox", ".catbtn"]) { const e = document.querySelector(s); if (e && parseFloat(getComputedStyle(e).borderLeftWidth) > 0) return s; } return ""; });
      ok(nb === "", "notebox / catbtn have no left border");
      /* footer */
      const ft = await pg.evaluate(() => ({ txt: document.querySelector("footer.foot").innerText, cols: getComputedStyle(document.querySelector(".footin")).gridTemplateColumns.split(" ").length, h5: [...document.querySelectorAll(".foot h5")].map(h => h.textContent) }));
      ok(ft.h5.join() === "avas.parts" && !/Delivery/.test(ft.txt) && ft.cols === 1, "footer: one column, no Delivery column");
      ok(/Sat–Thu 09:00–18:00 · Fri closed/.test(ft.txt) && !/14:00/.test(ft.txt), "footer shows 'Fri closed'");
    }
    await pg.close();
  }
  /* no #lede on any vertical / category, and the search sits right above the picker */
  const pg = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await guard(pg);
  await pg.goto(url); await pg.waitForTimeout(600);
  const verts = await pg.locator(".vchip").evaluateAll(els => els.map(e => e.dataset.vertical));
  for (const v of verts) {
    await pg.click(`[data-vertical="${v}"]`); await pg.waitForTimeout(500);
    const cats = await pg.locator("#catWrap .catbtn[data-cat]").evaluateAll(els => els.map(e => e.dataset.cat));
    const bad = async () => pg.evaluate(() => !!document.querySelector("#lede, p.lede, .hero > p:not(.hero-dv):not(.divenote)"));
    let none = !(await bad());
    for (const c of cats.slice(0, 12)) { await pg.locator(`#catWrap .catbtn[data-cat="${c}"]`).click(); await pg.waitForTimeout(80); if (await bad()) none = false; }
    ok(none, `${v}: no intro paragraph on the vertical or any of its ${cats.length} categories`);
  }
  await pg.click('[data-vertical="bikes"]'); await pg.waitForTimeout(300);
  const gap = await pg.evaluate(() => { const a = document.querySelector(".searchwrap").getBoundingClientRect(), b = document.querySelector("#vertChips").closest(".pickrow, div").getBoundingClientRect(); return b.top - a.bottom; });
  ok(gap >= 0 && gap < 60, `search bar sits right above the picker (${Math.round(gap)}px gap)`);
  await pg.click('#catWrap .catbtn[data-cat="brake"]'); await pg.waitForTimeout(150);
  const act = await pg.evaluate(() => { const e = document.querySelector('#catWrap .catbtn[aria-pressed="true"]'), c = getComputedStyle(e);
    const p = document.createElement("i"); document.body.append(p); p.style.color = "var(--ink)"; const ink = getComputedStyle(p).color; p.remove();
    return { bg: c.backgroundColor, ink, bl: c.borderLeftWidth }; });
  ok(act.bg === act.ink && act.bl === "0px", "active sidebar row is a solid dark pill with no left stripe");
  await pg.close();
}

/* ================= No supplier name in the rendered page ================= */
console.log("\nNo supplier name (bnf) in the rendered page");
{
  /* Visible text plus alt / title / aria-label / placeholder / meta content and
     the document title. Class names, ids and data-* are not user-facing. */
  const bnfOnPage = (pg) => pg.evaluate(() => {
    const re = /(?<![a-z0-9])b[\s._+\-]{0,2}n[\s._+\-]{0,2}f/i, out = [];
    const t = document.body.innerText;
    const m = t.match(re);
    if (m) out.push("text: " + t.slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, " "));
    if (re.test(document.title)) out.push("title: " + document.title);
    for (const el of document.querySelectorAll("[alt], [title], [aria-label], [placeholder], meta[content]"))
      for (const a of ["alt", "title", "aria-label", "placeholder", "content"]) {
        const v = el.getAttribute(a);
        if (v && re.test(v)) out.push(`${el.tagName.toLowerCase()}[${a}]: ${v.slice(0, 120)}`);
      }
    return out;
  });
  const pg = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(pg);
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.goto(url); await pg.waitForTimeout(600);
  const found = [];
  const check = async (where) => { for (const h of await bnfOnPage(pg)) found.push(`${where} → ${h}`); };
  await check("home");
  const verts = await pg.locator(".vchip").evaluateAll(els => els.map(e => e.dataset.vertical));
  let drawers = 0, carted = 0;
  for (const v of verts) {
    await pg.click(`[data-vertical="${v}"]`);
    await pg.waitForSelector("#grid .card [data-detail]", { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(250);
    await check(v);
    const cats = await pg.locator("#catWrap .catbtn[data-cat]").evaluateAll(els => els.map(e => e.dataset.cat));
    for (const c of cats.slice(0, 4)) {
      await pg.locator(`#catWrap .catbtn[data-cat="${c}"]`).click(); await pg.waitForTimeout(150);
      await check(`${v} / ${c}`);
    }
    const id = await pg.locator("#grid .card [data-detail]").first().getAttribute("data-detail").catch(() => null);
    if (!id) continue;
    await pg.click(`#grid [data-detail="${id}"]`); await pg.waitForTimeout(300);
    await check(`${v} detail ${id}`); drawers++;
    if (await pg.locator("#detailBody [data-add]").count()) { await pg.click("#detailBody [data-add]"); await pg.waitForTimeout(150); carted++; }
    await pg.click("#detail [data-close]"); await pg.waitForTimeout(200);
  }
  /* A part carrying a stock tag and an engine part with an impeller tag */
  await pg.goto(url + "?v=impellers&q=IMP1043"); await pg.waitForTimeout(800);
  await check("impeller IMP1043");
  await pg.click("#cartOpen"); await pg.waitForTimeout(300);
  await check("cart");
  const cartText = await pg.locator("#cartBody").innerText();
  await pg.click("#cart [data-close]").catch(() => {});
  ok(verts.length >= 20 && drawers >= 20 && carted >= 10 && /Stock no\./i.test(cartText),
     `walked ${verts.length} categories, ${drawers} detail drawers and a cart of ${carted} lines (cart shows "Stock no.")`);
  ok(!found.length, "no bnf in visible text, alt / title / aria-label / placeholder or meta on any page, drawer or the cart" +
     (found.length ? ": " + found.slice(0, 8).join(" | ") : ""));
  ok(!errs.length, "no JS errors during the supplier-name walk" + (errs.length ? ": " + errs.join(" | ") : ""));
  await pg.close();
}

/* ================= Drop-downs: paper menu over the native selects ================= */
/* Box of the checkout destination trigger next to the name input it sits beside. */
const fieldMatch = (pg) => pg.evaluate(() => {
  const get = (e) => { const c = getComputedStyle(e); return { h: e.getBoundingClientRect().height, pad: c.padding, b: c.border, rad: c.borderRadius, font: c.font, bg: c.backgroundColor }; };
  const a = get(document.querySelector(".field:has(#coDestination) .dd-btn")), b = get(document.querySelector("#coName"));
  return { a, b, same: JSON.stringify(a) === JSON.stringify(b) };
});
/* Scroll the Brand trigger to a fraction of the viewport height, open it, and report where the menu went. */
async function brandMenuAt(pg, frac, tap = false) {
  await pg.evaluate((f) => { const t = document.querySelector('.fsel:has(select[data-fk="b"]) .dd-btn'); scrollBy(0, t.getBoundingClientRect().top - f * innerHeight); }, frac);
  await pg.waitForTimeout(150);
  const sel = '.fsel:has(select[data-fk="b"]) .dd-btn';
  if (tap) await pg.tap(sel); else await pg.click(sel);
  await pg.waitForTimeout(150);
  const g = await pg.evaluate((s) => {
    const t = document.querySelector(s).getBoundingClientRect(), m = document.querySelector(".dd-menu"), r = m.getBoundingClientRect();
    return { tTop: t.top, tBot: t.bottom, mTop: r.top, mBot: r.bottom, h: r.height, up: m.classList.contains("up"), vh: innerHeight };
  }, sel);
  await pg.keyboard.press("Escape");
  await pg.waitForTimeout(100);
  return g;
}
console.log("\nDrop-downs: custom menu over the native selects");
{
  const pg = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(pg, { checkoutOff: true });
  pg.on("pageerror", e => errors.push("pageerror(dd): " + e.message));
  await pg.goto(url + "?v=bearings");
  await pg.waitForSelector("#facets .dd-btn", { timeout: 15000 });
  await pg.waitForTimeout(300);
  const trig = (k) => pg.locator(`.fsel:has(select[data-fk="${k}"]) .dd-btn`);
  const menu = pg.locator(".dd-menu");
  const shown = () => menu.locator('[role="option"]:visible');
  const focusIs = (sel) => pg.evaluate(s => !!document.activeElement && document.activeElement.matches(s), sel);
  const bt = trig("b");
  ok(await bt.getAttribute("aria-haspopup") === "listbox" && await bt.getAttribute("aria-expanded") === "false" && (await bt.innerText()).trim() === "All brands" && await menu.count() === 0,
     "Brand trigger: a collapsed listbox button that reads All brands");
  const geo = await pg.evaluate(() => {
    const s = document.querySelector('select[data-fk="b"]'), b = s.closest(".dd").querySelector(".dd-btn"), q = document.querySelector("#fq");
    const r = e => { const x = e.getBoundingClientRect(); return [x.top, x.height, x.left, x.width].map(Math.round).join(); };
    const c = getComputedStyle(b);
    return { sel: r(s), btn: r(b), fqTop: Math.round(q.getBoundingClientRect().top), fqH: q.getBoundingClientRect().height, h: b.getBoundingClientRect().height,
      top: Math.round(b.getBoundingClientRect().top), border: c.borderTopWidth, radius: c.borderTopLeftRadius, font: c.fontSize, op: getComputedStyle(s).opacity,
      pe: getComputedStyle(s).pointerEvents, tab: s.tabIndex, svg: !!b.querySelector("svg.dd-chev"), name: b.getAttribute("aria-labelledby").split(" ").map(id => document.getElementById(id).textContent).join(" ") };
  });
  ok(geo.h === 36 && geo.fqH === 36 && geo.top === geo.fqTop && geo.border === "1px" && geo.radius === "3px" && geo.font === "14px" && geo.svg,
     `closed trigger lines up with the filter box: 36px, same top, 1px rule, 3px radius, 14px text, drawn chevron (${geo.h}px, top ${geo.top}/${geo.fqTop})`);
  ok(geo.sel === geo.btn && geo.op === "0" && geo.pe === "none" && geo.tab === -1, "native select stays in the DOM over the trigger: same box, transparent, no pointer or tab stop");
  ok(geo.name === "Brand All brands", `trigger is named by its label and value ("${geo.name}")`);
  await pg.focus('select[data-fk="b"]');
  ok(await focusIs(".dd-btn") && await menu.count() === 0, "focusing the native select lands on the trigger and opens no picker");

  await bt.click();
  await pg.waitForTimeout(100);
  ok(await menu.count() === 1 && await menu.locator('[role="listbox"]').count() === 1 && await menu.locator('[role="option"]').count() > 10 && await bt.getAttribute("aria-expanded") === "true",
     "clicking the Brand trigger opens the custom listbox with its options");
  const mb = await menu.boundingBox(), tb = await bt.boundingBox();
  ok(mb.y >= tb.y + tb.height && mb.y - (tb.y + tb.height) <= 8 && mb.width >= tb.width - 0.5 && mb.height <= 322,
     "menu drops below the trigger, at least as wide, at most ~320px tall");
  ok(await pg.evaluate(() => getComputedStyle(document.querySelector(".dd-menu")).position) === "fixed" && await pg.evaluate(() => document.querySelector(".dd-menu").parentElement === document.body),
     "menu is fixed and appended to <body>");
  const optTxt = (await menu.locator('[role="option"]').allTextContents()).map(t => t.trim());
  const brands = await pg.locator('select[data-fk="b"] option').allTextContents();
  ok(JSON.stringify(optTxt) === JSON.stringify(brands.map(t => t.trim())) && optTxt.every(t => !/\(\d+\)\s*$/.test(t)), `menu lists exactly the select's ${brands.length} options, none with a (N) count`);
  ok((await menu.locator('[role="option"][aria-selected="true"]').allTextContents()).map(t => t.trim()).join() === "All brands" &&
     await menu.locator('[aria-selected="true"] .dd-check').isVisible() && await menu.locator('[aria-selected="false"] .dd-check:visible').count() === 0,
     "the selected row (All brands) carries the check mark; no other row does");
  const stripe = await menu.locator('[role="option"]').first().evaluate(e => getComputedStyle(e).borderLeftWidth);
  ok(stripe === "0px", "option rows have no left accent border");
  ok(await menu.locator(".dd-search input").count() === 1 && await focusIs(".dd-search input") && await menu.locator(".dd-search input").getAttribute("placeholder") === "Type to filter…",
     "21 brands: a Type to filter… box at the top, focused on desktop");
  const pick = brands.find(t => /^[A-Z]{3,}$/.test(t)) || brands[1];
  await pg.keyboard.type(pick.toLowerCase());
  const hits = (await shown().allTextContents()).map(t => t.trim());
  ok(hits.length >= 1 && hits.every(t => t.toLowerCase().includes(pick.toLowerCase())), `typing "${pick.toLowerCase()}" leaves only matching brands (${hits.join(", ")})`);
  await pg.keyboard.type("zzqq");
  ok(await shown().count() === 0 && await menu.locator(".dd-empty").isVisible() && (await menu.locator(".dd-empty").innerText()).trim() === "No matches", "no hit: a quiet No matches row");
  for (let i = 0; i < 4; i++) await pg.keyboard.press("Backspace");
  await shown().filter({ hasText: new RegExp(`^\\s*${pick}\\s*$`) }).click();
  await pg.waitForTimeout(300);
  ok(await menu.count() === 0 && await pg.locator('select[data-fk="b"]').inputValue() === pick && pg.url().includes("br=" + encodeURIComponent(pick)),
     `picking ${pick} closes the menu, sets the select and the URL`);
  const tiers = await pg.locator(".bnfcard .tier").allTextContents();
  ok(tiers.length > 0 && tiers.every(t => t === pick) && (await trig("b").innerText()).trim() === pick && await pg.locator(`.fsel.on:has(select[data-fk="b"])`).count() === 1,
     `results filter to ${pick}; trigger reads ${pick} and shows the active state`);
  ok(await focusIs(`.fsel:has(select[data-fk="b"]) .dd-btn`), "focus returns to the trigger after a pick");

  // Keyboard: open with ArrowDown, move, Enter selects.
  const w = trig("d3");
  await w.focus();
  await pg.keyboard.press("ArrowDown");
  await pg.waitForTimeout(100);
  const wOpts = await pg.locator('select[data-fk="d3"] option').evaluateAll(os => os.map(o => [o.value, o.textContent]));
  ok(await menu.count() === 1 && await menu.locator(".dd-opt.on").innerText().then(t => t.trim()) === "Any", "ArrowDown on the trigger opens the menu on the current value");
  const ad = await pg.evaluate(() => document.activeElement.getAttribute("aria-activedescendant"));
  ok(!!ad && await pg.evaluate(id => document.getElementById(id).classList.contains("on"), ad), "aria-activedescendant points at the highlighted row");
  await pg.keyboard.press("ArrowDown");
  await pg.keyboard.press("ArrowDown");
  await pg.keyboard.press("ArrowUp");
  await pg.keyboard.press("Enter");
  await pg.waitForTimeout(300);
  ok(await menu.count() === 0 && await pg.locator('select[data-fk="d3"]').inputValue() === wOpts[1][0] && pg.url().includes("d3=" + wOpts[1][0]) && (await w.innerText()).trim() === wOpts[1][1],
     `keyboard: Down, Down, Up, Enter picks width ${wOpts[1][1]}`);
  await w.focus();
  await pg.keyboard.press("Enter");
  await pg.keyboard.press("End");
  ok(await menu.locator(".dd-opt.on").innerText().then(t => t.trim()) === wOpts[wOpts.length - 1][1], "End jumps to the last option");
  await pg.keyboard.press("Escape");
  ok(await menu.count() === 0 && await focusIs(`.fsel:has(select[data-fk="d3"]) .dd-btn`) && await pg.locator('select[data-fk="d3"]').inputValue() === wOpts[1][0],
     "Escape closes the menu, keeps the value and returns focus to the trigger");
  await w.focus();
  await pg.keyboard.press(" ");
  await pg.keyboard.press("Tab");
  ok(await menu.count() === 0, "Tab closes an open menu");

  // Label click opens it; outside click closes it.
  await pg.click('.fsel:has(select[data-fk="d2"]) > span');
  ok(await menu.count() === 1, "clicking the drop-down's label opens its menu");
  await pg.click("#rTitle");
  ok(await menu.count() === 0, "a click outside closes the menu");

  // Sync with selectOption, select.value and Clear filters.
  await pg.click("[data-fclear]");
  await pg.waitForTimeout(300);
  await pg.selectOption('select[data-fk="d1"]', "25");
  await pg.waitForTimeout(200);
  ok((await trig("d1").innerText()).trim() === "25", "selectOption on the native select updates the trigger");
  const d2 = await pg.evaluate(() => { const s = document.querySelector('select[data-fk="d2"]'); s.value = s.options[2].value; return s.options[2].textContent; });
  ok((await trig("d2").innerText()).trim() === d2, `setting select.value in script updates the trigger (${d2})`);
  await trig("d2").click();
  ok((await menu.locator('[aria-selected="true"]').innerText()).trim() === d2, "and the menu marks that value selected");
  await pg.keyboard.press("Escape");
  await pg.click("[data-fclear]");
  await pg.waitForTimeout(300);
  const after = await pg.locator("#facets .dd-btn").evaluateAll(bs => bs.map(b => b.innerText.trim()));
  ok(after.join("|") === "All brands|Any|Any|Any" && await pg.locator(".fsel.on").count() === 0, `Clear filters resets every trigger (${after.join(", ")})`);

  // Bore: a long list with the filter box.
  await trig("d1").click();
  const nBore = await menu.locator('[role="option"]').count();
  await pg.keyboard.type("12");
  const bore = (await shown().allTextContents()).map(t => t.trim());
  ok(nBore > 100 && bore.length > 0 && bore.length < nBore && bore.every(t => t.includes("12")), `Bore mm: ${nBore} options, typing 12 narrows to ${bore.length}`);
  await pg.keyboard.press("Enter");
  await pg.waitForTimeout(300);
  ok(await pg.locator('select[data-fk="d1"]').inputValue() === bore[0] && pg.url().includes("d1=" + bore[0]), `Enter picks the first match (${bore[0]})`);
  await pg.close();
}

/* The Brand menu opens below its trigger like a native select, even with the trigger low in the viewport. */
{
  const pg = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await guard(pg, { checkoutOff: true });
  pg.on("pageerror", e => errors.push("pageerror(dd-below): " + e.message));
  await pg.goto(url + "?v=bearings");
  await pg.waitForSelector("#facets .dd-btn", { timeout: 15000 });
  await pg.waitForTimeout(300);
  for (const f of [0.5, 0.72]) {
    const g = await brandMenuAt(pg, f);
    ok(!g.up && g.mTop >= g.tBot && g.mTop - g.tBot <= 8 && g.mBot <= g.vh - 7 && g.h >= 119,
       `1400x900, trigger at ${Math.round(g.tTop)}px (${f * 100}%): Brand menu opens below it (${Math.round(g.mTop)}–${Math.round(g.mBot)}px, ${Math.round(g.h)}px tall, inside the viewport)`);
  }
  await pg.close();
}

/* Checkout destination drop-down: opens over the drawer, Escape closes only the menu. */
{
  const pg = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await guard(pg);
  pg.on("pageerror", e => errors.push("pageerror(dd-co): " + e.message));
  await pg.goto(url);
  await pg.waitForTimeout(600);
  await pg.evaluate(() => { localStorage.removeItem("avas.cart"); localStorage.removeItem("avas.cartctx"); });
  await pg.reload();
  await pg.waitForTimeout(600);
  await pg.click(".card [data-add]");
  await pg.click("#cartOpen");
  await pg.waitForTimeout(300);
  await pg.click("#coOpen");
  await pg.waitForTimeout(400);
  const dt = pg.locator(".field:has(#coDestination) .dd-btn");
  const menu = pg.locator(".dd-menu");
  ok((await dt.innerText()).trim() === "Choose destination", "checkout destination trigger reads Choose destination");
  const coBox = await fieldMatch(pg);
  ok(coBox.same, `1400px: destination trigger matches the name input (height ${coBox.a.h} vs ${coBox.b.h}, padding, border, radius, font, paper)`);
  await dt.click();
  await pg.waitForTimeout(100);
  const top = await pg.evaluate(() => { const m = document.querySelector(".dd-menu").getBoundingClientRect(); const e = document.elementFromPoint(m.left + m.width / 2, m.top + m.height / 2); return !!e.closest(".dd-menu"); });
  ok(await menu.count() === 1 && top && await menu.locator(".dd-search").count() === 0, "destination menu opens on top of the checkout drawer (no filter box for four options)");
  const db = await menu.boundingBox(), tb2 = await dt.boundingBox();
  ok(db.y >= tb2.y + tb2.height && db.x >= 0 && db.x + db.width <= 1400, "destination menu drops below its trigger, inside the viewport");
  await pg.keyboard.press("Escape");
  ok(await menu.count() === 0 && await pg.locator("#checkout.on").isVisible() && await pg.evaluate(() => document.activeElement.matches(".field .dd-btn")),
     "Escape closes only the menu: the checkout drawer stays open and focus is on the trigger");
  await dt.click();
  await menu.locator('[role="option"]', { hasText: "Hulhumalé" }).click();
  ok(await pg.locator("#coDestination").inputValue() === "Hulhumalé" && (await dt.innerText()).trim() === "Hulhumalé", "clicking Hulhumalé sets #coDestination");
  await dt.focus();
  await pg.keyboard.press("Enter");
  await pg.keyboard.press("b");
  await pg.keyboard.press("Enter");
  ok(await pg.locator("#coDestination").inputValue() === "Boats" && (await pg.locator("#coAddressLabel").textContent()) === "Vessel and harbour", "typeahead b + Enter picks Boats and the change handler swaps the address field");
  await pg.selectOption("#coDestination", "");
  await pg.fill("#coName", "Aishath Shifa");
  await pg.fill("#coPhone", "7712345");
  await pg.click("#coSubmit");
  await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => document.activeElement.matches(".field .dd-btn")) && await dt.getAttribute("aria-invalid") === "true",
     "missing destination: validation focus lands on the visible trigger, marked invalid");
  await pg.close();
}

/* 390px: thumb-sized triggers and rows, no keyboard jump, no sideways overflow. */
{
  const mp = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await guard(mp, { checkoutOff: true });
  mp.on("pageerror", e => errors.push("pageerror(dd-m): " + e.message));
  await mp.goto(url + "?v=bearings");
  await mp.waitForSelector("#facets .dd-btn", { timeout: 15000 });
  await mp.waitForTimeout(300);
  const hs = await mp.locator("#facets .dd-btn").evaluateAll(bs => bs.map(b => [b.getBoundingClientRect().height, getComputedStyle(b).fontSize]));
  ok(hs.length === 4 && hs.every(([h, f]) => h >= 44 && f === "16px"), `390px: every filter trigger is >= 44px with 16px text (${hs.map(x => x[0]).join(", ")})`);
  const bw = await mp.locator('.fsel:has(select[data-fk="b"]) .dd-btn').boundingBox(), fq = await mp.locator("#fq").boundingBox();
  ok(Math.abs(bw.width - fq.width) <= 1, "390px: Brand trigger runs full width");
  await mp.locator('.fsel:has(select[data-fk="d1"])').scrollIntoViewIfNeeded();
  await mp.evaluate(() => scrollBy(0, document.querySelector('.fsel:has([data-fk="d1"])').getBoundingClientRect().top - 120));
  await mp.tap('.fsel:has(select[data-fk="d1"]) .dd-btn');
  await mp.waitForTimeout(150);
  const m = await mp.evaluate(() => {
    const menu = document.querySelector(".dd-menu"), r = menu.getBoundingClientRect();
    const rows = [...menu.querySelectorAll('[role="option"]')].slice(0, 6).map(o => o.getBoundingClientRect().height);
    return { left: r.left, right: r.right, rows, search: !!menu.querySelector(".dd-search input"), focused: document.activeElement.matches(".dd-search input"),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  ok(m.rows.length && m.rows.every(h => h >= 44), `390px: menu rows are >= 44px (${m.rows.join(", ")})`);
  ok(m.left >= 0 && m.right <= 390 && m.over <= 1, "390px: menu stays inside the viewport, no sideways overflow");
  ok(m.search && !m.focused, "390px: long list has a filter box that is not auto-focused (no keyboard jump)");
  await mp.tap('.dd-menu [role="option"]:nth-child(3)');
  await mp.waitForTimeout(250);
  ok(await mp.locator(".dd-menu").count() === 0 && await mp.locator('select[data-fk="d1"]').inputValue() !== "", "390px: tapping a row picks it");
  const chipH = await mp.evaluate(() => ({ stock: document.querySelector(".facets .fstock").getBoundingClientRect().height,
    seal: [...document.querySelectorAll('[data-fchips="e"] .chip')].map(c => c.getBoundingClientRect().height) }));
  ok(chipH.seal.length > 0 && chipH.seal.every(h => h === chipH.stock) && chipH.stock >= 44,
     `390px: "In stock only" is as tall as the seal chips (${chipH.stock}px vs ${[...new Set(chipH.seal)].join(", ")}px)`);
  for (const f of [0.5, 0.72]) {
    const g = await brandMenuAt(mp, f, true);
    ok(!g.up && g.mTop >= g.tBot && g.mTop - g.tBot <= 8 && g.mBot <= g.vh - 7 && g.h >= 119,
       `390x844, trigger at ${Math.round(g.tTop)}px (${f * 100}%): Brand menu opens below it (${Math.round(g.mTop)}–${Math.round(g.mBot)}px, ${Math.round(g.h)}px tall, inside the viewport)`);
  }
  await mp.close();
}

/* 390px checkout: the destination trigger is the same box as the name input. */
{
  const { pg } = await checkoutPage();
  await pg.locator(".card [data-add]").first().click();
  await pg.locator("#cartOpen").click();
  await pg.waitForTimeout(300);
  await pg.locator("#coOpen").click();
  await pg.waitForTimeout(400);
  const coBox = await fieldMatch(pg);
  ok(coBox.same, `390px: destination trigger matches the name input (height ${coBox.a.h} vs ${coBox.b.h}, padding, border, radius, font, paper)`);
  await pg.close();
}

/* Plain-language search from the top box: the customers' own words find parts or
   an ask card, and a global search hides Step 1 / Step 2 until it is cleared. */
{
  const pg = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  await guard(pg);
  const errs = [];
  pg.on("pageerror", e => errs.push(e.message));
  await pg.goto(url);
  const shotDir = "/tmp/ap25-shots";
  fs.mkdirSync(shotDir, { recursive: true });
  const search = async (q) => {
    await pg.fill("#q", q);
    await pg.waitForFunction(() => EQ.loaded && BN.loaded && DV.loaded && W2.loaded);
    await pg.waitForTimeout(450);
    return pg.evaluate(() => ({
      empty: /Nothing matches that yet/.test(document.querySelector("#grid").textContent),
      asks: [...document.querySelectorAll("#grid .askcard")].map(a => a.dataset.askmodel),
      cards: document.querySelectorAll("#grid .card:not(.askcard)").length,
      names: [...document.querySelectorAll("#grid .card:not(.askcard) .cardname")].slice(0, 6).map(n => n.textContent),
      text: document.querySelector("#grid").textContent,
    }));
  };
  const s1 = await search("360hp yanmar what are the filters");
  ok(!s1.empty && s1.asks.includes("yanmar-6cxbm-gt") && /Yanmar 6CXBM-GT/.test(s1.text) && /Ask for price/.test(s1.text),
     `"360hp yanmar what are the filters": Yanmar 6CXBM-GT ask card (${s1.asks.join(", ")}), not "Nothing matches that yet"`);
  await pg.screenshot({ path: path.join(shotDir, "360hp-yanmar-what-are-the-filters.png") });
  const s2 = await search("360hp filter");
  ok(!s2.empty && s2.asks.includes("yanmar-6cxbm-gt"), `"360hp filter": Yanmar 6CXBM-GT ask card`);
  await pg.screenshot({ path: path.join(shotDir, "360hp-filter.png") });
  const s3 = await search("619 filter yanmar");
  ok(!s3.empty && s3.cards > 0 && /filter/i.test(s3.names[0]), `"619 filter yanmar": Yanmar filters (${s3.cards} cards, first ${s3.names[0]})`);
  await pg.screenshot({ path: path.join(shotDir, "619-filter-yanmar.png") });
  /* the ask card opens the engine's ask-for-price view */
  await search("360hp filter");
  await pg.click('#grid .askcard [data-pick="yanmar-6cxbm-gt"]');
  await pg.waitForTimeout(400);
  ok(await pg.locator("#grid .emptymodel").count() === 1 && /Ask for a price/.test(await pg.locator("#grid").textContent()) &&
     (await outsideLinks(pg, "#grid")).length === 0, "the 6CXBM-GT ask card opens its Ask for a price view (WhatsApp only, no outside link)");
  await pg.click("#clearBtn");
  const s4 = await search("150hp yamaha filter");
  ok(!s4.empty && s4.cards > 0, `"150hp yamaha filter": ${s4.cards} parts`);
  const s5 = await search("148633-35400");
  ok(s5.cards >= 1 && /148633-35400/.test(s5.text), "part-number search 148633-35400 still finds the filter");

  /* Oil seals picked, then a global search: Step 1 / Step 2 hide, and come back on clear */
  await pg.fill("#q", "");
  await pg.click('[data-vertical="oil_seals"]');
  await pg.waitForSelector(".bnfcard");
  const rows = () => pg.evaluate(() => ["#step1Row", "#facetRow", "#modelRow", "#genRow"].map(s => {
    const el = document.querySelector(s); return !!el && getComputedStyle(el).display !== "none" && !el.hidden; }));
  const before = await rows();
  ok(before[0] && before[1], "Oil seals: Step 1 (type) and Step 2 (number, size or brand) rows show");
  await search("619 filter yanmar");
  const during = await rows();
  const pill = await pg.evaluate(() => { const b = document.querySelector('[data-vertical="oil_seals"]'); return getComputedStyle(b).backgroundColor; });
  ok(during.every(v => !v), "Oil seals + a global search: Step 1, Step 2 and generation rows are hidden");
  ok(await pg.locator("#vertChips").isVisible() && await pg.locator("#prodChips").isVisible(), "the What are you fixing? and Browse by product rows stay");
  ok(pill === "rgba(0, 0, 0, 0)", `the Oil seals pill drops to an outline while the search covers everything (${pill})`);
  const top = await pg.evaluate(() => ({ grid: document.querySelector("#grid").getBoundingClientRect().top, prod: document.querySelector("#prodChips").getBoundingClientRect().bottom }));
  ok(top.grid - top.prod < 260, `results sit right under the pill rows (${Math.round(top.grid - top.prod)}px)`);
  await pg.fill("#q", "");
  await pg.waitForTimeout(250);
  const after = await rows();
  ok(after[0] && after[1], "clearing the search brings Step 1 / Step 2 back");
  ok(errs.length === 0, "plain-language search: no JS errors" + (errs.length ? " → " + errs.join(" | ") : ""));
  await pg.close();
}

ok(errors.length === 0, "still no JS errors after the full run" + (errors.length ? " → " + errors.join(" | ") : ""));

await browser.close();
console.log("\n" + (fail ? `${fail} check(s) FAILED` : "All browser checks passed"));
process.exit(fail ? 1 : 0);
