The Google Sheet must contain these tabs:

- `MainSchedule`
- `CountDownToDate`
- `SpecialScheduleDays`
- `PeriodText`
- `SettingTranslations`
- `SharedTodo` (optional, see below)

The selection is saved in the browser. The default is set in `getDataSource()` in `src/data/source.ts`, which uses `"local"` unless the browser has saved `"google"`.

## Apps Script setup

1. Create the Google Sheet with the tabs above.
2. Copy `AppsScript/GetDataForGoogleSheets.gs` into Google Apps Script.
3. Set the spreadsheet ID:

   ```js
   spreadsheetId: 'YOUR_GOOGLE_SHEET_ID'
   ```

4. Deploy it as a web app, executing as **Me**, with access for **Anyone with the link**.
5. Put the web app URL in `src/data/source.ts`:

   ```ts
   const GOOGLE_ENDPOINT =
   	"https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec";
   ```

## Shared to-do list (backend only for now)

A to-do list for a whole campus or grade, such as homework. Nothing on the page shows it yet; `loadSharedTodo()` in
`src/data/sharedTodo.ts` reads it from the Google Sheet (or from `public/Data/SharedTodo.csv` when the source is Local).

Make a tab named `SharedTodo` with these headers in row 1:

```csv
ID,Campus,Grade Level Category/Group,Task,Due Date (mm/dd/yyyy),Class Code,Notes
hw-1,Vinland,High School,Read chapter 4,12/17/2026,3,Pages 80-95
```

- **ID**: anything unique. Keep it the same when you edit the row.
- **Campus / Grade**: leave blank to show it to everyone.
- **Class Code**: the period code from the main schedule, like `3`. Optional.

Then copy the updated `GetDataForGoogleSheets.gs` into Apps Script and deploy a new version. The site can only read the
list; tasks are added in the Google Sheet by people who can edit it. Anyone with the link can read it, so don't put
private information in it.
