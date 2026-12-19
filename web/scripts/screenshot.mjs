// Builds the WebGUI screenshots for the README.
//
// Run `npm run build` first: this serves `dist/` with the Vite preview
// server. The page opens signed in (the test build's login is mock) and
// with reduced motion, so the spectrum and the bars hold still and two
// runs produce the same image. Settings gets mock API answers for the
// Dante NIC, health and zone cards so those cards show real field layout.

import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { preview } from "vite";

const here = dirname(fileURLToPath(import.meta.url));
const webRoot = join(here, "..");
const outDir = join(webRoot, "..", "docs", "images");
const ORIGIN = "http://127.0.0.1:4173";

const settingsMocks = {
  "/api/health": { status: "ok", version: "0.3.0" },
  "/api/zone": { name: "Showroom", danteName: "pd-showroom", channels: 2, speakers: ["Front", "Sub", "Ceiling"], port: 8080 },
  "/api/network": {
    danteNic: "ens19",
    interfaces: [
      { name: "ens18", address: "192.168.10.5", status: "Up" },
      { name: "ens19", address: "192.168.20.5", status: "Up" },
    ],
  },
};

const server = await preview({
  root: webRoot,
  preview: { host: "127.0.0.1", port: 4173, strictPort: true },
});

const browser = await chromium.launch();
try {
  await mkdir(outDir, { recursive: true });

  const shot = async (
    route,
    file,
    { width, height, fullPage, scale = 1, ready = ".zone-card", mocks, element, scrollTo },
  ) => {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: scale,
      reducedMotion: "reduce",
    });
    await page.addInitScript(() => sessionStorage.setItem("pd-test-login", "1"));
    if (mocks) {
      await page.route("**/api/**", (request) => {
        const body = mocks[new URL(request.request().url()).pathname];
        return body
          ? request.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) })
          : request.continue();
      });
    }
    await page.goto(ORIGIN + route, { waitUntil: "load" });
    await page.locator(ready).first().waitFor({ timeout: 15000 });
    if (scrollTo) {
      await page.locator(scrollTo).first().scrollIntoViewIfNeeded();
    }
    await page.waitForTimeout(600);
    const target = element ? page.locator(element).first() : page;
    await target.screenshot({ path: join(outDir, file), fullPage: element ? false : fullPage });
    await page.close();
    console.log(`Wrote docs/images/${file}`);
  };

  // Desktop sections.
  await shot("/", "gui-1440.png", { width: 1440, height: 900, fullPage: false });
  await shot("/z/showroom", "gui-zone-1440.png", { width: 1440, height: 900, fullPage: false, ready: ".zone-view" });
  await shot("/places", "gui-places-1440.png", { width: 1440, height: 900, fullPage: false, ready: ".places-screen" });
  await shot("/mixer", "gui-mixer.png", { width: 1440, height: 900, fullPage: false, ready: ".mixer-screen" });
  await shot("/setup/dante", "gui-dante-1440.png", { width: 1440, height: 900, fullPage: false, ready: ".patch-screen" });
  await shot("/settings", "gui-settings-1440.png", {
    width: 1440,
    height: 900,
    fullPage: false,
    ready: ".settings-card",
    mocks: settingsMocks,
    scrollTo: 'section.settings-card:has(h2:text-is("Network"))',
  });
  await shot("/settings", "gui-network.png", {
    width: 1440,
    height: 900,
    fullPage: false,
    ready: ".settings-card",
    mocks: settingsMocks,
    element: 'section.settings-card:has(h2:text-is("Network"))',
  });

  // Phone sections.
  await shot("/", "gui-390.png", { width: 390, height: 844, fullPage: true, scale: 2 });
  await shot("/z/showroom", "gui-zone-390.png", { width: 390, height: 844, fullPage: true, scale: 2, ready: ".zone-view" });
} finally {
  await browser.close();
  await server.close();
}
