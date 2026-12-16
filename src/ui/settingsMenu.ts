/* The settings menu's search box, and remembering which sections are open. */
import { byId } from "../core/dom.ts";
import { isSpanish, onLanguageChange, translate } from "./i18n.ts";

const OPEN_KEY = "openSettings";
const OPEN_AT_FIRST = ["schedule"];

const search = byId<HTMLInputElement>("settings-search");
const noResults = byId("settings-no-results");
const sections = [...document.querySelectorAll<HTMLDetailsElement>("#settingsMenu details")];

function loadOpenSections(): string[] {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "null");
		if (Array.isArray(saved)) return saved;
	} catch { /* ignore bad saved data */ }
	return OPEN_AT_FIRST;
}

function showOpenSections(): void {
	const open = loadOpenSections();
	for (const section of sections) section.open = open.includes(section.dataset.section!);
}

/** Lowercase without accents, so "espanol" finds "Español". */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function runSearch(): void {
	const words = plain(search.value).split(/\s+/).filter(Boolean);
	let found = false;
	for (const section of sections) {
		const title = section.querySelector("summary")!.textContent ?? "";
		let foundHere = false;
		for (const row of section.querySelectorAll<HTMLElement>(".settingsContainer")) {
			const text = plain(`${title} ${row.textContent}`);
			const matches = words.every(word => text.includes(word));
			row.classList.toggle("search-hidden", !matches);
			// Rows that are hidden for another reason (like custom countdown ones) don't count.
			if (matches && !row.hidden) foundHere = true;
		}
		section.classList.toggle("search-hidden", !foundHere);
		if (words.length) section.open = foundHere;
		found ||= foundHere;
	}
	if (!words.length) showOpenSections();
	noResults.hidden = found;
}

function updateText(): void {
	const inLanguage = (english: string) => (isSpanish() ? translate(english) : english);
	search.placeholder = inLanguage("Find a Setting");
	search.setAttribute("aria-label", search.placeholder);
	noResults.textContent = inLanguage("No settings found");
	if (search.value) runSearch();
}

export function initSettingsMenu(): void {
	showOpenSections();
	for (const section of sections) {
		// A click on the heading toggles the section right after this runs. Searching also opens sections, which isn't saved.
		section.querySelector("summary")!.addEventListener("click", () => setTimeout(() => {
			if (search.value.trim()) return;
			const open = sections.filter(other => other.open).map(other => other.dataset.section);
			localStorage.setItem(OPEN_KEY, JSON.stringify(open));
		}));
	}
	search.addEventListener("input", runSearch);
	updateText();
	onLanguageChange(updateText);
}
