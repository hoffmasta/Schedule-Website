/*
 * Where schedule data comes from. For each sheet, in order:
 *   1. a CSV the user uploaded (localStorage "customSchedule_<key>")
 *   2. Google Sheets data cached this session, when the source is "Global"
 *   3. the bundled CSV in public/Data/
 *
 * When "Global" is selected and the cache is empty, the page starts with local data, fetches the
 * Google Sheet in the background, then reloads. It checks for sheet changes every minute.
 */
import { asset, maybeId } from "../core/dom.ts";
import { SHEETS, SHEET_KEYS, type SheetKey, type SheetTexts } from "./sheets.ts";

export type DataSource = "local" | "google";

const GOOGLE_ENDPOINT =
	"https://script.google.com/macros/s/AKfycbzhRFptdhnM4Md7YUKr5qcl--uy8J9FlvzCfvH0T2neGYhuB_Z85IvNvxay-LhanEG84g/exec";
const GOOGLE_REFRESH_MS = 60_000;

const googleCacheKey = (key: SheetKey) => `googleData_${key}`;
export const customCsvKey = (key: SheetKey) => `customSchedule_${key}`;
export const customCsvNameKey = (key: SheetKey) => `customScheduleFileName_${key}`;

export function getDataSource(): DataSource {
	return localStorage.getItem("databaseSource") === "google" ? "google" : "local";
}

function setDataSource(source: DataSource): void {
	localStorage.setItem("databaseSource", source);
	const select = maybeId<HTMLSelectElement>("database-source");
	if (select) select.value = source === "google" ? "global" : "local";
}

function getCustomCsvText(key: SheetKey): string | null {
	const value = localStorage.getItem(customCsvKey(key));
	return value && value.trim() ? value : null;
}

/** A CSV from public/, or "" if it can't be loaded. */
export async function fetchLocalCsv(path: string): Promise<string> {
	try {
		// Bust the HTTP cache so updated CSVs aren't served stale on repeat visits.
		const response = await fetch(`${asset(path)}?cacheBust=${Date.now()}`, { cache: "no-store" });
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return await response.text();
	} catch (error) {
		console.error(`Could not load ${path}:`, error);
		return "";
	}
}

/** Load every sheet's CSV text. */
export async function loadAllSheets(): Promise<SheetTexts> {
	const source = getDataSource();
	const entries = await Promise.all(SHEET_KEYS.map(async key => {
		const custom = getCustomCsvText(key);
		if (custom) return [key, custom] as const;
		if (source === "google") {
			const cached = sessionStorage.getItem(googleCacheKey(key));
			if (cached) return [key, cached] as const;
		}
		return [key, await fetchLocalCsv(SHEETS[key].localPath)] as const;
	}));
	return Object.fromEntries(entries) as SheetTexts;
}

/** One tab of the Google Sheet as CSV. The tab has to be allowed in AppsScript/GetDataForGoogleSheets.gs. */
export async function fetchGoogleSheet(sheetName: string): Promise<string> {
	const url = new URL(GOOGLE_ENDPOINT);
	url.searchParams.set("sheet", sheetName);
	url.searchParams.set("format", "csv");
	url.searchParams.set("cacheBust", Date.now().toString());

	const response = await fetch(url);
	const text = await response.text();
	const contentType = response.headers.get("content-type") ?? "";
	const trimmed = text.trim();
	if (!response.ok) {
		throw new Error(`Google Sheets request failed for ${sheetName} (HTTP ${response.status})`);
	}
	if (!trimmed || !contentType.includes("text/csv") || /^error\s*,/i.test(trimmed)) {
		const details = /^error\s*,/i.test(trimmed) ? trimmed : `unexpected response (${contentType || "missing content type"})`;
		throw new Error(`Google Sheet ${sheetName} failed: ${details}`);
	}
	return text;
}

/** Fetch all sheets; if anything differs from the session cache, store it and reload. */
async function syncGoogleSheets(keys: SheetKey[]): Promise<void> {
	const results = await Promise.all(keys.map(async key => [key, await fetchGoogleSheet(SHEETS[key].sheetName)] as const));
	const changed = results.some(([key, text]) => sessionStorage.getItem(googleCacheKey(key)) !== text);
	if (!changed) return;
	for (const [key, text] of results) sessionStorage.setItem(googleCacheKey(key), text);
	window.location.reload();
}

export function clearGoogleCache(): void {
	for (const key of SHEET_KEYS) sessionStorage.removeItem(googleCacheKey(key));
}

/** Start background Google Sheets loading/refreshing (does nothing in "Local" mode). */
export function startGoogleSync(): void {
	if (getDataSource() !== "google") return;

	const missing = SHEET_KEYS.filter(key => !sessionStorage.getItem(googleCacheKey(key)));
	if (missing.length) {
		syncGoogleSheets(missing).catch(error => {
			setDataSource("local");
			console.warn(`Google Sheets preload failed: ${(error as Error).message}; switched to local CSV data.`);
		});
	}

	window.setInterval(() => {
		if (getDataSource() !== "google") return;
		syncGoogleSheets(SHEET_KEYS).catch(error => console.warn(`Google Sheets refresh failed: ${(error as Error).message}`));
	}, GOOGLE_REFRESH_MS);
}

/** Wire up the "Schedule Data Source" dropdown. */
export function initDataSourceSelect(): void {
	const select = maybeId<HTMLSelectElement>("database-source");
	if (!select) return;
	select.value = getDataSource() === "google" ? "global" : "local";
	select.addEventListener("change", () => {
		localStorage.setItem("databaseSource", select.value === "global" ? "google" : "local");
		clearGoogleCache();
		window.location.reload();
	});
}
