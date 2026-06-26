# Ozon Antispam

Ozon Antispam is a small DOM-driven Playwright runtime for collecting article IDs from Ozon product cards shown in the seller-offers modal.

The intended use case is seller self-defense: if other sellers reuse your product card content, photos, naming, or other marketplace materials, you can collect the related Ozon article IDs and prepare a support complaint about unfair sellers.

This tool does not buy products, add items to cart, submit complaints, bypass CAPTCHA, or modify an Ozon account. It opens a product card, opens the seller-offers modal, clicks seller offer prices, reads the article ID from the resulting URL, and writes unique IDs to a text file.

## How It Works

For each input SKU:

1. Open `https://www.ozon.ru/product/{sku}`.
2. Find the `Есть дешевле` / seller-offers button from the DOM.
3. Open the offers modal.
4. Read seller rows and price chips from DOM text and geometry.
5. Move the cursor smoothly to each price, hover briefly, and click.
6. Extract the article ID from the product URL.
7. Append unique article IDs to `C:\Users\roi\Desktop\ozon_art.txt`.

The runtime avoids OCR, screenshots, and machine vision during normal operation.

## Setup

Install dependencies:

```powershell
npm install
```

Open the persistent browser profile for manual login or CAPTCHA handling:

```powershell
npm run ozon:login
```

Close that browser after login. The saved cookies remain in `.ozon-playwright-profile`, which is intentionally ignored by git.

## Usage

Dry-run first:

```powershell
npm run ozon:collect -- 2615072197 --dry-run
```

Collect article IDs:

```powershell
npm run ozon:collect -- 2615072197
```

Test only the first offer:

```powershell
npm run ozon:collect -- 2615072197 --max 1
```

Collect several SKU values:

```powershell
npm run ozon:collect -- 2615072197,3819469818
```

## Safety Notes

- Do not use this tool to bypass Ozon protections.
- If CAPTCHA, login, or anti-bot checks appear, stop and handle them manually in the browser profile.
- Do not use this tool for checkout, payment, cart manipulation, favorites, account changes, or other side effects.
- Use reasonable pacing and collect only the data you need for legitimate seller-content protection.

## Codex Skill

The `skills/ozon-sku/SKILL.md` file contains a compact Codex instruction for using this project as `$ozon-sku`.
