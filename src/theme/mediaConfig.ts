/*
 * Turns modes (presets and Custom FX), pictures, videos and music on or off, for everyone or per campus/grade.
 * The settings are in public/Data/MediaConfig.csv (see the README). Anything that isn't listed there is on.
 */
import { parseCsv } from "../data/csv.ts";

const NO = new Set(["false", "off", "no", "0"]);
const EVERYONE = new Set(["true", "on", "yes", "1", "all", "a"]);

let blockedModes = new Set<string>();
let blockedFiles = new Set<string>();

/** "Vinland - High School" and "vinland high school" both become "vinland high school". */
const plain = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Whether a list like "Vinland; Other - Middle School" includes the selected campus/grade. A campus covers all its grades. */
function listIncludes(list: string, selection: string): boolean {
	const selected = plain(selection);
	return list.split(/[;,]/).map(plain).filter(Boolean).some(entry =>
		selected === entry || selected.startsWith(`${entry} `) || selected.endsWith(` ${entry}`));
}

/** Whether a whitelist/blacklist cell covers the selected campus/grade. Blank or false is nobody, all or true is everybody. */
function covers(cell: string, selection: string): boolean {
	const value = cell.trim().toLowerCase();
	if (!value || NO.has(value)) return false;
	return EVERYONE.has(value) || (selection !== "" && listIncludes(value, selection));
}

/** The blacklist wins, then the whitelist, then `global` (on unless it's false/off). */
export function isTurnedOn(global: string, whitelist: string, blacklist: string, selection: string): boolean {
	if (covers(blacklist, selection)) return false;
	return covers(whitelist, selection) || !NO.has(global.trim().toLowerCase());
}

export function loadMediaConfig(csv: string, selection: string): void {
	blockedModes = new Set();
	blockedFiles = new Set();
	const [header = [], ...rows] = parseCsv(csv);
	const names = header.map(name => name.toLowerCase());
	for (const row of rows) {
		const cell = (name: string) => row[names.indexOf(name)] ?? "";
		const name = cell("name");
		if (!name || isTurnedOn(cell("global"), cell("whitelist"), cell("blacklist"), selection)) continue;
		if (cell("type").toLowerCase() === "mode") blockedModes.add(name.toLowerCase());
		else blockedFiles.add(name.toLowerCase());
	}
}

export function isModeOn(name: string): boolean {
	return !blockedModes.has(name.toLowerCase());
}

/** `path` is relative to public/, like "Music/nuts.mp3". URLs made with asset() work too. */
export function isFileOn(path: string): boolean {
	const url = path.toLowerCase();
	return ![...blockedFiles].some(file => url === file || url.endsWith(`/${file}`));
}
