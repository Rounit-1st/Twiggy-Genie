import { chromium } from "playwright-core";
import { base, server } from "./harness.js";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--no-sandbox"],
});
try {
  for (const width of [1366, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(5000);
    page.on("pageerror", (e) => console.error(e.message));
    await page.goto(base);
    const first = page.locator(".details .row button").first();
    await first.waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({
      path: "docs/" + (width > 800 ? "desktop" : "mobile") + ".png",
    });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    await first.click();
    await page
      .locator(".desktop section")
      .first()
      .waitFor({ state: "attached" });
    if (width > 800) await page.screenshot({ path: "docs/cart.png" });
    if (width < 800) await page.locator(".mobile").click();
    await page.getByText("Review order", { exact: true }).last().click();
    await page.getByText(/Reply “yes”/).waitFor();
    await page.locator(".composer input").fill("yes");
    await page.locator(".composer button").click();
    await page.getByText(/Order placed/).waitFor();
    console.log(width, "checkout passed");
  }
} finally {
  await browser.close();
  server.close();
}
