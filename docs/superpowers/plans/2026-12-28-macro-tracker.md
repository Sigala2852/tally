# Macro tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A free, offline-capable calorie and macro tracker installed from Safari to an iPhone home screen.

**Architecture:** Static site, native ES modules, no build step. Pure logic (`calc`, `foods`, `dates`) is separate from storage (`db`), camera (`scanner`) and screens (`ui/*`). A service worker caches every file; all personal data is in IndexedDB.

**Tech Stack:** Vanilla JS/CSS, zxing-wasm (vendored), Sofia Sans (vendored), `node --test`, preinstalled Playwright.

**Spec:** docs/superpowers/specs/2026-12-28-macro-tracker-design.md

## Global Constraints
- No paid service, account, analytics, or runtime CDN. Only Open Food Facts hosts are contacted, with only a barcode or search words.
- Nutrition is stored per 100 g (or ml); weight in kg, height in cm. Display units are kg/lb and cm/ft-in.
- A log entry stores its own nutrition, so correcting a food never changes history.
- Text from outside goes into the page as text, never as HTML.
- Relative URLs only: GitHub Pages serves from a subfolder.

## Review Focus
1. Product with missing nutrition -> asks the user to fill it in, never logs zeros (Task 2).
2. Partly logged or skipped days -> left out of the expenditure estimate, not counted as low intake (Task 1).
3. Same product scanned as 12-digit UPC-A, 13-digit EAN or 8-digit UPC-E -> one food (Task 2).
4. Damaged or unrelated file chosen for restore -> refused, existing data untouched (Task 3).
5. Late-evening logging and daylight-saving changes -> local calendar date, whole-day gaps (Task 1).

## Look
The memorable element: the day is printed as a barcode. Each food is a group of protein, carb and fat bars, widths proportional to calories, on a white label whose full width is the day's target. Everything else is quiet. Duck-egg ground, aubergine ink, beet / corn / blueberry for protein / carbs / fat. Sofia Sans for text, Sofia Sans Extra Condensed for shelf-tag numerals. Left aligned; the Scan button sits in thumb reach.

### Task 1: Dates and calculations
**Files:** `js/dates.js`, `js/calc.js`, `tests/calc.test.js`
**Produces:** `today(d?)`, `addDays(day,n)`, `daysBetween(a,b)`; `formulaExpenditure(profile)`, `startingTargets(profile)`, `retarget(current,kcal,profile)`, `trend(weights)`, `estimate({days,weights,prior,today})`, `checkIn(...)`, `goalLimits(profile)`
- [ ] Tests: Mifflin-St Jeor man 80 kg/180 cm/30 y = 1780 kcal at rest; DST gaps are whole days; trend of constant weights is constant; constant intake 2200 with -0.5 kg/week gives about 2750; fewer than 14 days, 10 full days or 6 weigh-ins gives a "not enough" result; excluded and implausibly low days do not count; calorie floor 1500 men / 1200 women; no loss goal under 18 or below BMI 18.5.
- [ ] Implement, pass, commit.

### Task 2: Foods
**Files:** `js/foods.js`, `tests/foods.test.js`, `tools/build-foods.mjs`, `data/foods.json`
**Produces:** `normalizeBarcode(text)`, `fromOFF(product)`, `lookupBarcode(code)`, `searchOnline(q)`, `searchLocal(q,list)`, `portion(food,grams)`, `perServingTo100(values,grams)`
- [ ] Tests: UPC-A, EAN-13 and UPC-E forms agree; bad check digit is null; kJ-only energy converts; missing macro gives `incomplete`; not found and offline are distinct; search ranks plain names first.
- [ ] Implement; convert USDA SR Legacy to compact JSON; pass, commit.

### Task 3: Storage and backup
**Files:** `js/db.js`, `js/backup.js`, `tests/backup.test.js`
**Produces:** `get/put/del/all/byDate`, `exportAll()`, `importAll(data)`, `validateBackup(data)`
- [ ] Tests: wrong or damaged files refused; restore is one transaction; round trip is identical (browser test).
- [ ] Implement, pass, commit.

### Task 4: Screens
**Files:** `index.html`, `css/app.css`, `js/app.js`, `js/ui/*.js`
- [ ] Browser tests: setup -> targets; add, edit, delete a food; correct a food without changing history; weigh in; check-in accept and decline; backup round trip.
- [ ] Implement, look at screenshots in light and dark, pass, commit.

### Task 5: Scanner
**Files:** `js/scanner.js`, `vendor/zxing/*`
- [ ] Browser test: fake camera showing a real EAN-13 finds the saved food; denied camera offers photo and typing.
- [ ] Implement, pass, commit.

### Task 6: Install and offline
**Files:** `sw.js`, `manifest.webmanifest`, `icons/*`, `tools/build-sw.mjs`, `README.md`
- [ ] Browser test: loads and logs with the network off, served from a subfolder.
- [ ] Implement, pass, commit.
