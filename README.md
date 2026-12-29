# Tally

A calorie and macro log that lives on your phone. No account, no subscription, no server.

## Put it on your iPhone
1. Open the site's address in Safari.
2. Tap Share, then **Add to Home Screen**.
3. Open Tally from the home screen and do the setup **there**. Safari and the home-screen app keep separate data.

Your log exists only on that phone. Deleting the app deletes it, so save a backup now and then (Plan, Save backup).

## Working on it
No build step or dependencies. Serve the folder with any static server.

- `npm test`: calculations, food parsing, backup checks
- `node tests/browser.mjs`: full app in a simulated phone (needs Playwright)
- `npm run build`: rewrites `sw.js`. Run after changing any file, or phones keep the old version.
- `node tools/build-foods.mjs <folder>`: rebuilds `data/foods.json` from the USDA SR Legacy CSV download

- `python3 tools/build-usda.py <zip>`: rebuilds `data/usda/` from the USDA Branded Foods CSV download, released twice a year

## Credits
Packaged foods: [Open Food Facts](https://world.openfoodfacts.org), Open Database License. Basic and packaged US foods: USDA FoodData Central, public domain. Barcode reading: zxing-wasm, MIT. Type: Hanken Grotesk, SIL Open Font License.
