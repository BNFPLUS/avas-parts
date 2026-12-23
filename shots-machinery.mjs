/* Heavy machinery preview screenshots (desktop 1280 and mobile 390): the make
   row, the Kobelco list with type headings and common-here marks, and three
   parts pages. Served over http like shots-preview.mjs.
   Run: node shots-machinery.mjs [outdir]   (default ~/Claude/avas-heavy-machinery-inputs/shots) */
import { chromium } from "playwright";
import { spawn } from "child_process";
import { fileURLToPath } from "url";
import net from "net";
import os from "os";
import path from "path";
import fs from "fs";

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = process.argv[2] || path.join(os.homedir(), "Claude/avas-heavy-machinery-inputs/shots");
fs.mkdirSync(out, { recursive: true });

const port = await new Promise(res => {
  const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); });
});
const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], { cwd: dir, stdio: "ignore" });
const base = `http://127.0.0.1:${port}/index.html`;
for (let i = 0; i < 50; i++) {
  try { await fetch(base); break; } catch { await new Promise(r => setTimeout(r, 100)); }
}

/* [file name, query, element to bring to the top of the view, what must be on screen] */
const PAGES = [
  ["01-machinery-brands",  "?v=machinery",                              "#vertChips", "#brandChips [data-brand]"],
  ["02-kobelco-models",    "?v=machinery&b=Kobelco",                    "#vertChips", "#modelChips .mtype"],
  ["03-kobelco-sk350lc-8", "?v=machinery&m=kobelco-sk350lc-8",          ".rhead",     ".eqcard"],
  ["04-cat-336d-bnf",      "?v=machinery&m=cat-336d-336d2-excavator",   ".eqcard:has(.refs)", ".eqcard .refs"],
  ["05-bobcat-e35",        "?v=machinery&m=bobcat-e35-excavator",       ".rhead",     ".eqcard"],
];
const SIZES = [["desktop", { width: 1280, height: 900 }], ["mobile", { width: 390, height: 844 }]];

const browser = await chromium.launch();
let fail = 0;
const written = [];
for (const [label, viewport] of SIZES) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: label === "mobile" ? 2 : 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  for (const [name, query, top, want] of PAGES) {
    await page.goto(base + query);
    await page.waitForSelector(want, { timeout: 10000 });
    await page.waitForTimeout(300);
    await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - (document.querySelector(".bar").offsetHeight + 8));
    }, top);
    await page.waitForTimeout(200);
    const f = path.join(out, `${name}-${label}.png`);
    await page.screenshot({ path: f }); written.push(f);
    console.log(`ok   ${label}: ${name} — ${await page.locator(".card").count()} cards`);
  }
  if (errors.length) { fail++; console.log(`FAIL ${label}: JS errors → ${errors.join(" | ")}`); }
  await ctx.close();
}
await browser.close();
server.kill();
console.log("\n" + written.join("\n"));
console.log(fail ? `\n${fail} problem(s)` : "\nAll screenshots written");
process.exit(fail ? 1 : 0);
