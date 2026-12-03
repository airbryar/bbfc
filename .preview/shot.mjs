// Preview only: iPhone-size (390px) screenshots of Standings › Bracket, light and dark.
// usage: node shot.mjs <url> <out prefix> [sample]
import { chromium } from "playwright";

const [url, out, sample] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "chrome" });
for (const scheme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: scheme });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  if (!(await page.isVisible("#st-bracket"))) await page.click("#st-odds-btn");
  await page.addStyleTag({ content: ".bnav { display: none !important; }" });
  if (sample) {
    await page.evaluate(() => {
      const n = document.createElement("p");
      n.textContent = "EXAMPLE ONLY: made-up results to show how the bracket fills in.";
      n.style.cssText = "margin:0 0 12px;padding:8px 12px;border-radius:8px;background:#E0A800;color:#101A2C;font:700 13px/1.3 system-ui;letter-spacing:.02em";
      document.getElementById("st-bracket").prepend(n);
    });
  }
  await page.waitForTimeout(300);
  const box = await page.evaluate(() => {
    const top = document.querySelector("#standings h2") || document.getElementById("standings");
    const end = document.getElementById("st-bracket");
    const a = top.getBoundingClientRect(), b = end.getBoundingClientRect();
    return { y: a.top + window.scrollY - 12, h: b.bottom - a.top + 24 };
  });
  await page.screenshot({ path: `${out}-${scheme}.png`, fullPage: true, clip: { x: 0, y: Math.max(0, box.y), width: 390, height: box.h } });
  console.log(scheme, "page errors:", errors.length ? errors : "none");
  await ctx.close();
}
await browser.close();
