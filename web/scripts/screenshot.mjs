// Builds the WebGUI screenshots for the README.
//
// Run `npm run build` first: this serves `dist/` with the Vite preview
// server. The page opens signed in (the test build's login is mock) and
// with reduced motion, so the spectrum and the bars hold still and two
// runs produce the same image.

import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const outDir = join(webRoot, "..", "docs", "images");
const ORIGIN = "http://127.0.0.1:4173";

const server = await preview({
  root: webRoot,
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});

const browser = await chromium.launch();
try {
  await mkdir(outDir, { recursive: true });

  const shot = async (route, file, { width, height, fullPage, scale = 1, ready = ".zone-card" }) => {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: scale,
      reducedMotion: "reduce",
    });
    await page.addInitScript(() => sessionStorage.setItem("pd-test-login", "1"));
    await page.goto(ORIGIN + route, { waitUntil: "load" });
    await page.locator(ready).first().waitFor({ timeout: 15000 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: join(outDir, file), fullPage });
    await page.close();
    console.log(`Wrote docs/images/${file}`);
  };

  await shot("/", "gui-1440.png", { width: 1440, height: 900, fullPage: false });
  await shot("/", "gui-390.png", { width: 390, height: 844, fullPage: true, scale: 2 });
  await shot("/z/showroom", "gui-zone-390.png", { width: 390, height: 844, fullPage: true, scale: 2, ready: ".zone-view" });
} finally {
  await browser.close();
  await server.close();
}
