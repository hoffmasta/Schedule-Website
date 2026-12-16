# Schedule Website

Live bell-schedule countdown for Vinland High School. Built with [Vite](https://vite.dev) and TypeScript (no UI framework), with [Papa Parse](https://www.papaparse.com) for reading CSVs.

## Commands

Requires Node.js 22.18 or newer.

```bash
npm install        # once
npm run dev        # local dev server with hot reload (http://localhost:5173)
npm run build      # type-check and build the site into dist/
npm run preview    # serve the built dist/ folder
npm run verify     # quick check of the rotating-week schedule logic
```

Pushing to `main` runs `.github/workflows/pages.yml`, which builds the site and deploys `dist/` to GitHub Pages.

### Testing a specific time

With `npm run dev`, add `?debugSchedule=1&testTime=2026-12-15T08:10:00` to the URL to start the clock at that time.
Add `&nextClass=2` to jump to one minute before the 3rd class of that day. This only works on the dev server.

## Layout

```
index.html              page markup (settings menu, prompt, countdown)
public/                 copied to the site as-is
  Data/*.csv            bundled schedule data (see CSV_Upload_Tutorial.html)
  Backgrounds/ Music/ Videos/ Flavors/ fonts/ icons/
src/
  main.ts               startup: loads data, then starts each part in order
  data/                 CSV parsing, where data comes from (upload / Google Sheets / local), upload type detection
  schedule/model.ts     pure schedule logic: parsing, rotating weeks, special days (no DOM, runs in Node)
  schedule/prompt.ts    the "You have 12:34 until 3rd period ends" text
  countdown/            the "Count Down to Date" box
  ticker.ts             refresh timer
  theme/                colors, fonts, background image, presets, effects (music/video), .cst themes, font import
  ui/                   settings menu: language, schedule settings, sizing helpers
  styles/               CSS
tools/                  Node scripts (npm run verify)
AppsScript/             Google Apps Script that serves the Google Sheet as CSV (see GoogleSheetSetup.md)
```
