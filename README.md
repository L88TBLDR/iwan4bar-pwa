# iwan4bar Practice PWA

Offline practice app for the 177-question iwan4bar quiz, extracted from Wayground.

## Run it

Double-click **`start.bat`** (Windows). It launches a local server on http://localhost:8080 and opens your browser.

Once loaded, click the **Install** icon in the browser address bar (Chrome/Edge) to install it as a standalone app. After the first load it works fully offline.

## Modes

- **Practice** — one question at a time with instant feedback
- **Exam** — answer all, score at the end
- **Review mistakes** — only questions you got wrong before
- **Starred** — only questions you have starred

## Filters

- Tag (auto-detected from question prefixes like `(OMA)`, `(JEPPESEN)`)
- Type (MCQ / multi-select / fill-in-the-blank)
- Order (shuffle or sequential)
- Limit (10 / 20 / 50 / 100 / all)

## Files

- `index.html`, `app.js`, `styles.css` — the app
- `questions.json` — 177 normalized questions
- `manifest.webmanifest`, `sw.js` — PWA install + offline cache
- `icon.svg`, `icon-192.png`, `icon-512.png` — icons

## Resetting

Use the **Reset progress** button on the home screen to clear all stats, mistakes and stars (they're stored in `localStorage`).
