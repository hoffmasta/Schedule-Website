/*
 * Saves everything the site keeps in this browser (settings, to-do list, uploaded CSVs, fonts, themes)
 * to one file, and loads it back. This is how to move to another computer or keep a copy without an account.
 */
import { SETTING_KEYS } from "../theme/appearance.ts";
import { isSpanish, translate } from "../ui/i18n.ts";
import { showNotice } from "../ui/notice.ts";

const APP = "schedule-website-backup";
const VERSION = 1;

/** Saved things that "Reset Settings" leaves alone. */
const DATA_KEYS = [
	"todoItems", "todoView", "todoClassNames", "scheduleWeekSelection", "customSpecialDayDate", "customSpecialDayName",
	"imported-fonts", "font-names", "importedThemes"
];
const DATA_PREFIXES = ["customSchedule_", "customScheduleFileName_"];

/** Other sites can share this browser storage (like other GitHub Pages projects), so only touch our own keys. */
function isOurs(key: string): boolean {
	return SETTING_KEYS.includes(key) || DATA_KEYS.includes(key) || DATA_PREFIXES.some(prefix => key.startsWith(prefix));
}

function savedData(): Record<string, string> {
	return Object.fromEntries(Object.keys(localStorage).filter(isOurs).map(key => [key, localStorage.getItem(key)!]));
}

function replaceData(data: Record<string, string>): void {
	for (const key of Object.keys(localStorage).filter(isOurs)) localStorage.removeItem(key);
	for (const [key, value] of Object.entries(data)) localStorage.setItem(key, value);
}

export function downloadBackup(): void {
	const now = new Date();
	const text = JSON.stringify({ app: APP, version: VERSION, savedAt: now.toISOString(), data: savedData() });
	const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = `schedule-backup-${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}.json`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The backup's data, or null if the text isn't a backup. */
export function readBackup(text: string): Record<string, string> | null {
	try {
		const parsed = JSON.parse(text.replace(/^﻿/, ""));
		if (parsed?.app !== APP || !parsed.data || typeof parsed.data !== "object") return null;
		return Object.fromEntries(Object.entries(parsed.data as Record<string, unknown>)
			.filter((entry): entry is [string, string] => isOurs(entry[0]) && typeof entry[1] === "string"));
	} catch {
		return null;
	}
}

export async function restoreBackup(file: File): Promise<void> {
	const data = readBackup(await file.text());
	if (!data) {
		showNotice("That file isn't a backup from this site:", file.name);
		return;
	}
	const question = "Load this backup? It replaces the settings, to-do list and uploads saved in this browser.";
	if (!window.confirm(isSpanish() ? translate(question) : question)) return;
	// Finish any open text box first, so it can't save over the restored tasks while the page reloads.
	(document.activeElement as HTMLElement | null)?.blur();
	const before = savedData();
	try {
		replaceData(data);
	} catch (error) {
		console.error(error);
		replaceData(before);
		showNotice("The backup doesn't fit in this browser's storage. Nothing was changed.");
		return;
	}
	window.location.reload();
}
