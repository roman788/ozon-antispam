---
name: ozon-sku
description: Collect Ozon seller-offer article IDs from one SKU or a SKU list using the local cheap DOM runtime. Use when the user says "Ozon SKU", "$ozon-sku", "собери артикулы Озон", "SKU Collector", or asks to open an Ozon product, click offer prices in the seller modal, and save article IDs without OCR, screenshots, or machine vision.
---

# Ozon SKU

Use the local DOM-only runtime for Ozon SKU -> seller-offer article collection.

The runtime lives in:

`C:\Users\roi\Documents\GitHub\AutoClick-2`

Primary command:

```powershell
npm run ozon:collect -- 2615072197
```

Output file:

`C:\Users\roi\Desktop\ozon_art.txt`

## Rules

- Prefer this runtime over visual/OCR approaches.
- Do not use screenshots, Tesseract, or machine vision unless the DOM runtime fails and the user asks for diagnosis.
- Treat clicks as side-effect safe only for seller offer navigation. Never click `В корзину`, checkout, favorite, payment, or account mutation controls.
- Use the saved Playwright profile at `.ozon-playwright-profile`; it contains the user's Ozon session/cookies.
- If the profile is locked, ask the user to close the Playwright registration/login browser, or stop only the helper process `scripts\open_ozon_pw_profile.mjs` if it is still running.

## Workflow

1. `cd C:\Users\roi\Documents\GitHub\AutoClick-2`
2. Run a dry check first:

```powershell
npm run ozon:collect -- 2615072197 --dry-run
```

3. Confirm the offer prices are from the modal, for example:

```text
offers: 177 ₽, 223 ₽, 243 ₽, 260 ₽, 332 ₽, 467 ₽
```

4. Run full collection:

```powershell
npm run ozon:collect -- 2615072197
```

5. Report only the important result: prices found, articles written/duplicates, and output path.

## Useful Modes

Test first click only:

```powershell
npm run ozon:collect -- 2615072197 --max 1
```

Collect multiple SKU values:

```powershell
npm run ozon:collect -- 2615072197,3819469818
```

Open the Playwright profile for manual login/registration:

```powershell
node scripts\open_ozon_pw_profile.mjs
```

## Failure Handling

- If Ozon shows CAPTCHA or login block, stop and ask the user to handle it in the Playwright profile.
- If dry-run sees extra prices from the product page, fix the DOM filters in `scripts\ozon_dom_runtime.mjs`; do not switch to OCR.
- If a click does not open the modal or price navigation, preserve the DOM target but imitate the GUI autoclicker: move cursor smoothly, hover briefly, then click.
- If full mode fails after dry-run succeeds, test `--max 1` before running the whole list.
