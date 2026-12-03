// Preview only: iPhone-size (390px) screenshots of one Standings view, light and dark.
// usage: node shot.mjs <url> <out prefix> <view: bracket|losers> [example]
import { chromium } from "playwright";

const [url, out, view, example] = process.argv.slice(2);
const browser = await chromium.launch({ channel: "chrome" });
for (const scheme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: scheme });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url, { waitUntil: "networkidle" });
  await page.evaluate(() => document.fonts.ready);
  await page.click(view === "losers" ? "#st-losers-btn" : "#st-odds-btn");
  await page.addStyleTag({ content: ".bnav { display: none !important; }" });
  const boxId = view === "losers" ? "st-losers" : "st-bracket";
  if (example) {
    await page.evaluate((id) => {
      const n = document.createElement("p");
      n.textContent = "EXAMPLE ONLY: made-up scores to show how it works.";
      n.style.cssText = "margin:0 0 12px;padding:8px 12px;border-radius:8px;background:#E0A800;color:#101A2C;font:700 13px/1.3 system-ui;letter-spacing:.02em";
      document.getElementById(id).prepend(n);
    }, boxId);
  }
  await page.waitForTimeout(300);
  const box = await page.evaluate((id) => {
    const top = document.querySelector("#standings h2");
    const end = document.getElementById(id);
    const a = top.getBoundingClientRect(), b = end.getBoundingClientRect();
    return { y: a.top + window.scrollY - 12, h: b.bottom - a.top + 24 };
  }, boxId);
  await page.screenshot({ path: `${out}-${scheme}.png`, fullPage: true, clip: { x: 0, y: Math.max(0, box.y), width: 390, height: box.h } });
  console.log(out, scheme, "page errors:", errors.length ? errors : "none");
  await ctx.close();
}
await browser.close();
