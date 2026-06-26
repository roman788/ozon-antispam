import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const DEFAULT_OUTPUT_PATH = "C:\\Users\\roi\\Desktop\\ozon_art.txt";
const DEFAULT_PROFILE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  ".ozon-playwright-profile",
);

const OFFER_BUTTON_PREFIXES = [
  "Есть дешевле",
  "Есть быстрее",
  "Есть дешевле или быстрее",
];

function parseArgs(argv) {
  const options = {
    outputPath: DEFAULT_OUTPUT_PATH,
    profileDir: DEFAULT_PROFILE_DIR,
    headless: false,
    dryRun: false,
    maxOffers: Infinity,
    slowMo: 0,
    skus: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") {
      options.outputPath = argv[++i];
    } else if (arg === "--profile") {
      options.profileDir = argv[++i];
    } else if (arg === "--headless") {
      options.headless = true;
    } else if (arg === "--headed") {
      options.headless = false;
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--max") {
      options.maxOffers = Number(argv[++i]);
    } else if (arg === "--slow-mo") {
      options.slowMo = Number(argv[++i]);
    } else if (arg.startsWith("--")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      options.skus.push(...String(arg).split(/[,\s;]+/).filter(Boolean));
    }
  }

  options.skus = [...new Set(options.skus)];
  return options;
}

function extractOzonArticleFromUrl(url) {
  const productMatch = String(url || "").match(/\/product\/([^?#]+)/i);
  const target = productMatch ? productMatch[1] : String(url || "");
  const numbers = target.match(/\d{6,}/g);
  return numbers ? numbers[numbers.length - 1] : "";
}

async function readKnownArticles(outputPath) {
  try {
    const text = await fs.readFile(outputPath, "utf8");
    return new Set(text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
  } catch (error) {
    if (error?.code === "ENOENT") {
      return new Set();
    }
    throw error;
  }
}

async function appendArticle(outputPath, article, known) {
  const normalized = String(article || "").trim();
  if (!normalized || known.has(normalized)) {
    return false;
  }
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.appendFile(outputPath, `${normalized}\n`, "utf8");
  known.add(normalized);
  return true;
}

async function humanMoveAndClick(page, x, y, options = {}) {
  const steps = options.steps || 18;
  const hoverMs = options.hoverMs || 180;
  const jitter = options.jitter || 2;
  const start = await page.evaluate(() => ({
    x: Math.round(window.innerWidth / 2),
    y: Math.round(Math.min(window.innerHeight - 40, Math.max(40, window.innerHeight * 0.35))),
  }));

  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const ease = t * t * (3 - 2 * t);
    const wave = Math.sin(t * Math.PI);
    const px = Math.round(start.x + (x - start.x) * ease + wave * jitter);
    const py = Math.round(start.y + (y - start.y) * ease - wave * jitter);
    await page.mouse.move(px, py);
    await page.waitForTimeout(12);
  }

  await page.mouse.move(x, y);
  await page.waitForTimeout(hoverMs);
  await page.mouse.down();
  await page.waitForTimeout(45);
  await page.mouse.up();
}

async function launchBrowser(options) {
  await fs.mkdir(options.profileDir, { recursive: true });

  const launchOptions = {
    headless: options.headless,
    slowMo: options.slowMo,
    viewport: null,
    args: ["--disable-blink-features=AutomationControlled"],
  };

  try {
    return await chromium.launchPersistentContext(options.profileDir, {
      ...launchOptions,
      channel: "msedge",
    });
  } catch {
    return chromium.launchPersistentContext(options.profileDir, launchOptions);
  }
}

async function openProduct(page, sku) {
  await page.goto(`https://www.ozon.ru/product/${sku}`, {
    waitUntil: "domcontentloaded",
    timeout: 45000,
  });
  await page.waitForLoadState("domcontentloaded", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);

  const url = page.url();
  const title = await page.title();
  if (!url.includes(String(sku)) && !title.includes(String(sku))) {
    throw new Error(`Opened page does not appear to contain SKU ${sku}: ${url}`);
  }

  const blocked = await page.evaluate(() => {
    const text = document.body.innerText.toLowerCase();
    return (
      text.includes("captcha") ||
      text.includes("подтвердите") ||
      text.includes("доступ ограничен") ||
      text.includes("robot")
    );
  });
  if (blocked) {
    throw new Error("Ozon shows captcha/login/anti-bot block.");
  }

  return { url, title };
}

async function findOfferButtonName(page) {
  return page.evaluate((prefixes) => {
    const textOf = (element) => (element.textContent || "").replace(/\s+/g, " ").trim();
    const isVisible = (element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const button = Array.from(document.querySelectorAll("button"))
      .filter(isVisible)
      .find((element) => prefixes.some((prefix) => textOf(element).startsWith(prefix)));
    return button ? textOf(button) : "";
  }, OFFER_BUTTON_PREFIXES);
}

async function openOffersModal(page) {
  let buttonName = "";
  const startedAt = Date.now();
  while (Date.now() - startedAt < 20000) {
    buttonName = await findOfferButtonName(page);
    if (buttonName) {
      break;
    }
    const blocked = await page.evaluate(() => {
      const text = document.body.innerText.toLowerCase();
      return (
        text.includes("captcha") ||
        text.includes("подтвердите") ||
        text.includes("доступ ограничен") ||
        text.includes("robot")
      );
    });
    if (blocked) {
      throw new Error("Ozon shows captcha/login/anti-bot block before offer button appears.");
    }
    await page.waitForTimeout(500);
  }
  if (!buttonName) {
    throw new Error(`Offer button was not found on the product page: ${page.url()}`);
  }

  const point = await page.evaluate((name) => {
    const textOf = (element) => (element.textContent || "").replace(/\s+/g, " ").trim();
    const isVisible = (element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const button = Array.from(document.querySelectorAll("button"))
      .filter(isVisible)
      .find((element) => textOf(element) === name);
    if (!button) {
      throw new Error(`Button disappeared: ${name}`);
    }
    const rect = button.getBoundingClientRect();
    return {
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top + rect.height / 2),
    };
  }, buttonName);

  await humanMoveAndClick(page, point.x, point.y, { hoverMs: 250 });

  await page.waitForFunction(
    () => document.body.innerText.includes("Другие предложения от продавцов на Ozon"),
    null,
    { timeout: 10000 },
  );
  await page.waitForFunction(
    () => document.body.innerText.includes("Перейти в магазин"),
    null,
    { timeout: 10000 },
  ).catch(() => {});
  return buttonName;
}

async function collectOfferChips(page) {
  return page.evaluate(() => {
    const textOf = (element) => (element.textContent || "").replace(/\s+/g, " ").trim();
    const isVisible = (element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    };
    const offerRowTextFor = (element) => {
      for (let current = element; current && current !== document.body; current = current.parentElement) {
        const text = textOf(current);
        const rect = current.getBoundingClientRect();
        const looksLikeOfferRow = rect.width <= 1100 && rect.height <= 180;
        if (
          looksLikeOfferRow &&
          text.includes("Перейти в магазин") &&
          (text.includes("В корзину") || text.includes("Доставим"))
        ) {
          return text;
        }
      }
      return "";
    };
    const priceRegex = /^\d{2,6}\s*₽$/;
    const headingCandidates = Array.from(document.querySelectorAll("body *"))
      .filter((element) => textOf(element).includes("Другие предложения от продавцов на Ozon") && isVisible(element))
      .map((element) => ({ element, textLength: textOf(element).length }))
      .sort((a, b) => a.textLength - b.textLength);
    const heading = headingCandidates[0]?.element;
    const headingRect = heading ? heading.getBoundingClientRect() : { bottom: 0 };

    const chips = [];
    for (const element of Array.from(document.querySelectorAll("body *"))) {
      const price = textOf(element);
      if (!priceRegex.test(price) || !isVisible(element)) {
        continue;
      }
      const rect = element.getBoundingClientRect();
      if (rect.top < 0 || rect.left < 0 || rect.bottom > window.innerHeight || rect.right > window.innerWidth) {
        continue;
      }
      if (rect.top <= headingRect.bottom) {
        continue;
      }
      const rowText = offerRowTextFor(element);
      if (!rowText) {
        continue;
      }
      chips.push({
        price,
        x: Math.round(rect.left + rect.width / 2),
        y: Math.round(rect.top + rect.height / 2),
        top: Math.round(rect.top),
        left: Math.round(rect.left),
        area: Math.round(rect.width * rect.height),
        rowText: rowText.slice(0, 240),
      });
    }

    const unique = [];
    for (const chip of chips.sort((a, b) => a.top - b.top || a.left - b.left)) {
      const duplicateIndex = unique.findIndex(
        (existing) => existing.price === chip.price && Math.abs(existing.y - chip.y) < 28,
      );
      if (duplicateIndex < 0) {
        unique.push(chip);
      } else if (chip.area < unique[duplicateIndex].area) {
        unique[duplicateIndex] = chip;
      }
    }
    return unique;
  });
}

async function findVisibleChip(page, targetChip) {
  return page.evaluate((target) => {
    const textOf = (element) => (element.textContent || "").replace(/\s+/g, " ").trim();
    const isVisible = (element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return (
        rect.width > 0 &&
        rect.height > 0 &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        rect.top >= 0 &&
        rect.bottom <= window.innerHeight &&
        rect.left >= 0 &&
        rect.right <= window.innerWidth
      );
    };
    const seller = String(target.rowText || "").split(" Перейти в магазин ")[0].trim();
    const candidates = Array.from(document.querySelectorAll("body *"))
      .map((element) => {
        if (textOf(element) !== target.price || !isVisible(element)) {
          return null;
        }
        let rowText = "";
        for (let current = element; current && current !== document.body; current = current.parentElement) {
          const text = textOf(current);
          const rect = current.getBoundingClientRect();
          const looksLikeOfferRow = rect.width <= 1100 && rect.height <= 180;
          if (
            looksLikeOfferRow &&
            text.includes("Перейти в магазин") &&
            (text.includes("В корзину") || text.includes("Доставим"))
          ) {
            rowText = text;
            break;
          }
        }
        if (!rowText || (seller && !rowText.includes(seller))) {
          return null;
        }
        const rect = element.getBoundingClientRect();
        return {
          price: target.price,
          x: Math.round(rect.left + rect.width / 2),
          y: Math.round(rect.top + rect.height / 2),
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          area: Math.round(rect.width * rect.height),
          rowText: rowText.slice(0, 240),
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.area - b.area || a.top - b.top || a.left - b.left);
    return candidates[0] || null;
  }, targetChip);
}

async function revealChip(page, targetChip) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const visible = await findVisibleChip(page, targetChip);
    if (visible) {
      return visible;
    }
    await page.mouse.wheel(0, 320);
    await page.waitForTimeout(250);
  }
  throw new Error(`Could not reveal chip: ${targetChip.price} / ${targetChip.rowText}`);
}

async function waitForArticleChange(page, previousUrl) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 10000) {
    const url = page.url();
    const article = extractOzonArticleFromUrl(url);
    if (url !== previousUrl && article) {
      return { url, article };
    }
    await page.waitForTimeout(250);
  }
  return { url: page.url(), article: extractOzonArticleFromUrl(page.url()) };
}

async function returnToProduct(page, productUrl) {
  const productArticle = extractOzonArticleFromUrl(productUrl);
  if (extractOzonArticleFromUrl(page.url()) === productArticle) {
    await page.goto(productUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForTimeout(500);
    return;
  }

  await page.goBack({ waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (extractOzonArticleFromUrl(page.url()) === productArticle) {
      await page.waitForTimeout(500);
      return;
    }
    await page.waitForTimeout(250);
  }
  await page.goto(productUrl, { waitUntil: "domcontentloaded", timeout: 30000 });
  await page.waitForTimeout(500);
}

async function collectSku(page, sku, options, known) {
  const product = await openProduct(page, sku);
  console.log(`SKU ${sku}: ${product.url}`);

  const offerButtonName = await openOffersModal(page);
  let chips = [];
  for (let attempt = 0; attempt < 20; attempt += 1) {
    chips = (await collectOfferChips(page)).slice(0, options.maxOffers);
    if (chips.length) {
      break;
    }
    await page.waitForTimeout(250);
  }
  if (!chips.length) {
    throw new Error(`SKU ${sku}: no offer chips found.`);
  }
  console.log(`offers: ${chips.map((chip) => chip.price).join(", ")}`);

  if (options.dryRun) {
    return { sku, product, offerButtonName, chips, articles: [] };
  }

  const articles = [];
  for (const [index, chip] of chips.entries()) {
    await returnToProduct(page, product.url);
    await openOffersModal(page);

    const visibleChip = await revealChip(page, chip);
    const beforeUrl = page.url();
    console.log(`click ${index + 1}/${chips.length}: ${chip.price}`);
    await humanMoveAndClick(page, visibleChip.x, visibleChip.y, { hoverMs: 220 });
    const result = await waitForArticleChange(page, beforeUrl);
    if (!result.article) {
      throw new Error(`SKU ${sku}: URL after ${chip.price} has no article: ${result.url}`);
    }
    const written = await appendArticle(options.outputPath, result.article, known);
    articles.push({ ...chip, article: result.article, url: result.url, written });
    console.log(`${written ? "wrote" : "duplicate"}: ${result.article}`);
  }

  return { sku, product, offerButtonName, chips, articles };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!options.skus.length) {
    throw new Error("Usage: npm run ozon:collect -- <sku[,sku2]> [--dry-run] [--out path] [--max n]");
  }

  const known = await readKnownArticles(options.outputPath);
  const context = await launchBrowser(options);
  const page = context.pages()[0] || (await context.newPage());
  page.setDefaultTimeout(15000);

  try {
    const results = [];
    for (const sku of options.skus) {
      results.push(await collectSku(page, sku, options, known));
    }
    console.log(`done: ${options.outputPath}`);
    console.log(
      JSON.stringify(
        results.map((result) => ({
          sku: result.sku,
          offers: result.chips.map((chip) => chip.price),
          articles: result.articles.map((article) => article.article),
        })),
        null,
        2,
      ),
    );
  } finally {
    await context.close();
  }
}

main().catch((error) => {
  console.error(`ERROR: ${error.message}`);
  process.exitCode = 1;
});
