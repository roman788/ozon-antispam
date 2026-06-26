import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const profileDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".ozon-playwright-profile",
);

await fs.mkdir(profileDir, { recursive: true });

let context;
try {
  context = await chromium.launchPersistentContext(profileDir, {
    channel: "msedge",
    headless: false,
    viewport: null,
    args: ["--disable-blink-features=AutomationControlled"],
  });
} catch {
  context = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    viewport: null,
    args: ["--disable-blink-features=AutomationControlled"],
  });
}

const page = context.pages()[0] || (await context.newPage());
await page.goto("https://www.ozon.ru/", { waitUntil: "domcontentloaded", timeout: 45000 });

console.log(`Opened Ozon Playwright profile: ${profileDir}`);
console.log("Close this terminal or browser when registration/login is done.");

process.stdin.resume();

async function close() {
  await context.close().catch(() => {});
  process.exit(0);
}

process.on("SIGINT", close);
process.on("SIGTERM", close);
