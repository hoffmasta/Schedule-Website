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

Pushing to `main` or `dev` runs `.github/workflows/pages.yml`, which publishes `main` at the site's normal address and `dev` in `/dev/`.
If `dev` fails to build, `main` is still published.

The "Experimental Version" checkbox (Settings > General) switches between them: check it on `main` to open `dev`, uncheck it on `dev` to go back. Both share the same saved settings, so a warning asks before switching to `dev`.
If `dev` is broken, open the site with `?stable` at the end of the address to go back to `main`.

### Testing a specific time

With `npm run dev`, add `?debugSchedule=1&testTime=2026-12-15T08:10:00` to the URL to start the clock at that time.
Add `&nextClass=2` to jump to one minute before the 3rd class of that day. This only works on the dev server.

## Turning modes, pictures, videos and music on or off

Edit `public/Data/MediaConfig.csv`. Each row is one mode (a preset, plus the Custom FX with the same name), picture, video or song:

| Column | What to put |
| --- | --- |
| Type | `Mode`, `Picture`, `Video` or `Music` |
| Name | The preset's name, or the file's path inside `public/` |
| Global | `true`/`on` (or blank) for on, `false`/`off` for off. Used for everyone not in the lists below |
| Whitelist | Campuses/grades that get it even if Global is `false` |
| Blacklist | Campuses/grades that never get it. Wins over the other two columns |

A campus like `Vinland` covers all its grades; `Vinland - High School` (or `vinland high school`) is just that one.
Separate several with `;`. In either list, `all` (or `a`, `true`) means everyone, and blank or `false` means no one.
Anything not in the file is on. Examples:

```csv
Type,Name,Global,Whitelist,Blacklist
Mode,Skibidi,false,,
Mode,Massive,true,,Vinland - High School
Mode,Navy,false,Vinland,
Music,Music/nuts.mp3,true,,Vinland; Other Campus
```

If nobody has picked a campus yet, campus names in the lists are ignored. This hides things from the page; the files
themselves can still be opened by their address, so delete a file to really remove it.

## Layout

```
index.html              page markup (settings menu, prompt, countdown)
CSV_Upload_Tutorial.html  CSV guide, with a table for editing the CSVs (src/csvMaker.ts)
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
  ui/                   settings menu, to-do list, movable boxes, navbar side and size, timer box, split screen, file drop
  styles/               CSS
tools/                  Node scripts (npm run verify)
AppsScript/             Google Apps Script that serves the Google Sheet as CSV (see GoogleSheetSetup.md)
```
