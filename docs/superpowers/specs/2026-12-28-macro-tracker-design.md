# Macro tracker: design

Approved in conversation, 2026-12-28.

## Intent
A free, personal replacement for MacroFactor, used every day on one iPhone. The reason it exists is to avoid a subscription, so anything that costs money is a failure.

## Goals
- Setup: height, weight, age, sex, activity, goal -> editable calorie and macro targets.
- Today: calories and macros eaten vs target, meals below.
- Add food: barcode scan, search, recents, favorites; amount in grams or servings.
- Foods: USDA basic foods stored on the phone; Open Food Facts online for barcodes and packaged foods; every food used is saved for offline use.
- Missing or wrong foods: enter or correct once, remembered from then on.
- Weight: daily entry, smoothed trend line.
- Weekly check-in: estimate expenditure from intake and weight trend, suggest new targets. The user accepts or declines.
- Backup: export and restore a file.

## Non-goals
Accounts, server, recipes, Apple Health, photo logging, App Store.

## Anti-goals
Any cost; an app that stops opening; silently losing or altering the log; confident expenditure numbers from too little data.

## Constraints
- iPhone Safari, installed with Add to Home Screen. Opens and logs offline.
- Static hosting on GitHub Pages (free plan: public code). No personal data in the repository.
- Only a barcode or search words are sent, only to Open Food Facts.
- Safari has no built-in web barcode reader, so the app ships its own.

## Approaches
- A. Native iPhone app: fastest scanner, larger offline database; free installs expire every 7 days, or $99/year.
- B. Home-screen web app (picked): free, no expiry; slower scanner, needs a free host, new barcodes need a connection.
B was picked because the user will not pay and uses it daily.

## Left to the builder
Visual design (frontend-design skill), libraries, code structure, formulas.

## Testing
Unit tests for calculations and food parsing; simulated phone browser for the flows. The live camera is checked by the user on the iPhone.
