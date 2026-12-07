# krok-rentcheck

Chrome side-panel extension (Manifest V3) that checks a rental listing on any web page for common scam red flags. Runs locally, nothing is uploaded.

## What it does
- **Text rules** (Czech/Slovak + English): owner abroad, money before viewing, keys by post, risky payment methods, WhatsApp/Telegram push, urgency, deposit over the 3-month Czech cap, very low Prague price per m2, inconsistent prices. Outputs a 0-100 score with reasons.
- **Photos**: one-click reverse search (Google Lens, TinEye, Yandex) for the page's largest images.
- **Owner/price**: links to the land registry (katastr nemovitostí) and Sreality.

## Install (dev)
1. `chrome://extensions` -> Developer mode -> Load unpacked -> select this folder.
2. Click the toolbar icon, select the listing text on the page, press **Check this page**. Or paste the text into the box.

## Test
`node test.js`

## Notes
- Weights and price thresholds in `rules.js` are rough defaults.
- Facebook image URLs are often not publicly fetchable, so reverse-search links may fail there.

## Roadmap
- Backend for automatic reverse-image search (flag photos found in sale ads)
- Address extraction + land registry lookup
- Price comparison against similar listings
