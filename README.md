# Crema — home espresso tracker (PWA)

A small, installable web app for tracking home espresso drinks, beans, dial-in recipes and when to reorder.
No accounts, no server: **all data is stored in `localStorage` on your phone.**

## Features
- **Log a drink** (opens by default): drink type, beans, dose, yield, grind, time, ratio, ristretto/espresso/lungo (picked automatically from the ratio), under/just right/over, milk, syrups and sauces with amounts, rating, notes. It pre-fills from your last drink and from the selected bag.
- **Beans library**: every bean you've had, with a *dialed-in recipe* (your latest "just right" shot) and the *settings you ended on* for each bag, so they're there the next time you buy it.
- **Bags**: sealed → open → finished, grams left worked out from what you've logged, how long each bag lasted.
- **Reorder forecast**: grams/day from your last 14 days, the delivery time for your *Up next* bean (it learns the real delivery time when you mark an order as arrived), plus a safety buffer, which gives an "order by" date.
- **Reminders**: notification + home-screen badge when it's time to order (shown when you open the app), and a Calendar reminder (.ics) for a guaranteed alert.
- Backup/restore (JSON) and CSV export.

## Install on iPhone
1. Open the hosted URL in **Safari**.
2. Share → **Add to Home Screen**.
3. Open Crema from the home screen → Settings → enable notifications.

## Hosting
Static files only — served by GitHub Pages from the `main` branch root (Settings → Pages → Deploy from a branch → `main` / root).

## Develop
```
python3 -m http.server 8000   # then open http://localhost:8000
```
Bump `CACHE` in `sw.js` when you ship changes so installed copies get the update.
