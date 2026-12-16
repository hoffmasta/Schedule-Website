/* .cst ("custom schedule theme") files: export the current look, or import one as a preset. */
import { byId } from "../core/dom.ts";
import { showNotice } from "../ui/notice.ts";
import { current, inputs } from "./appearance.ts";
import { addPresetOption } from "./presetController.ts";
import { presets, type Preset } from "./presets.ts";

export function toCst(settings: Preset): string {
	return JSON.stringify({
		version: 2,
		bg: settings.bg || "#202124",
		fc: settings.fc || "#ffffff",
		nb: settings.nb || "#5c6d81",
		fn: settings.fn || "Default",
		ic: settings.ic || "#ffffff",
		ctc: settings.ctc || "#ffffff",
		cbc: settings.cbc || "#5c6d81",
		ttc: settings.ttc || "#ffffff",
		tbc: settings.tbc || "#5c6d81",
		tac: settings.tac || "#b8cbe0",
		no: settings.no ?? 1,
		ss: (settings.ss || "cover").toLowerCase(),
		cw: settings.cw || 100,
		rs: settings.rs || "no-repeat",
		fx: settings.fx || "None",
		bi: settings.bi || "",
		cdm: settings.cdm,
		cdd: settings.cdd,
		cdl: settings.cdl
	});
}

const IMPORTED_KEY = "importedThemes";
const OLD_DEFAULT_BOX_COLOR = "#0086ba";
/** The text settings a theme can have. Anything unknown in a file is ignored. */
const TEXT_KEYS = ["bg", "nb", "fc", "fn", "ic", "ss", "rs", "fx", "ctc", "cbc", "ttc", "tbc", "tac", "cdm", "cdd", "cdl"] as const;
const COLOR_KEYS = new Set<string>(["bg", "nb", "fc", "ic", "ctc", "cbc", "ttc", "tbc", "tac"]);

/** A color as "#rrggbb", or undefined if it isn't one. Older files can have "red" or "rgb(1,2,3)". */
function readColor(value: string): string | undefined {
	const color = /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? `#${value}` : value;
	const context = document.createElement("canvas").getContext("2d");
	if (!context || !CSS.supports("color", color)) return undefined;
	context.fillStyle = color;
	const hex = String(context.fillStyle);
	return /^#[0-9a-f]{6}$/.test(hex) ? hex : undefined;
}

function readNumber(value: unknown, fallback: number, min: number, max: number): number {
	const number = Number(value ?? fallback);
	return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

/** Keep only the settings a theme can have, with usable values. */
function cleanTheme(raw: Record<string, unknown>): Preset {
	const theme: Preset = {
		no: readNumber(raw.no, 1, 0, 1),
		cw: readNumber(raw.cw, 100, 1, 100),
		bi: typeof raw.bi === "string" && !/["\\\n]/.test(raw.bi) ? raw.bi : ""
	};
	for (const key of TEXT_KEYS) {
		const value = raw[key];
		if (typeof value !== "string" || !value.trim()) continue;
		const cleaned = COLOR_KEYS.has(key) ? readColor(value.trim()) : value.trim();
		if (cleaned) theme[key] = cleaned;
	}
	// The box color older versions saved when none had been picked.
	if (theme.cbc === OLD_DEFAULT_BOX_COLOR) theme.cbc = "#5c6d81";
	theme.ss = theme.ss?.toLowerCase();
	return theme;
}

/**
 * Read any version of .cst file, or return null if it isn't one:
 *   version 1  "bg,fc,nb,font"
 *   version 2  JSON. Countdown (cdm...) and then to-do (ttc...) settings were added later, so they can be missing.
 */
export function parseCst(text: string): Preset | null {
	const cleaned = text.replace(/^\uFEFF/, "").trim();
	if (cleaned.startsWith("{")) {
		try {
			return cleanTheme(JSON.parse(cleaned) as Record<string, unknown>);
		} catch {
			return null;
		}
	}
	// Don't split on the commas inside rgb(1,2,3).
	const [bg, fc, nb, fn] = cleaned.split(/,(?![^(]*\))/).map(part => part.trim());
	if (!readColor(bg)) return null;
	return cleanTheme({
		bg, fc: fc || "#ffffff", nb: nb || "#5c6d81", fn: fn || "Default",
		ic: "#ffffff", ctc: "#ffffff", cbc: "#5c6d81", ss: "cover", rs: "no-repeat", fx: "None"
	});
}

function downloadCst(): void {
	const text = toCst({
		bg: current.colorBG || inputs.background.value,
		fc: current.colorFont || inputs.text.value,
		nb: current.colorNavBar || inputs.navbar.value,
		fn: current.fontName || "Default",
		ic: current.colorIcon || inputs.icon.value,
		ctc: inputs.countdownText.value,
		cbc: inputs.countdownBackground.value,
		ttc: inputs.todoText.value,
		tbc: inputs.todoBackground.value,
		tac: inputs.todoAccent.value,
		no: Number(localStorage.getItem("navbarOpacity") || 1),
		ss: current.sizingStyle,
		cw: Number(current.sizingWidth),
		rs: current.repeatingStyle,
		fx: byId<HTMLSelectElement>("fx").value || "None",
		bi: localStorage.getItem("bgImage") || "",
		cdm: localStorage.getItem("countdownMode") || "csv",
		cdd: localStorage.getItem("customCountdownDate") || "",
		cdl: localStorage.getItem("customCountdownLabel") || ""
	});
	const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
	const link = document.createElement("a");
	link.download = "theme.cst";
	link.href = url;
	link.click();
	URL.revokeObjectURL(url);
}

function importedThemes(): Record<string, Preset> {
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(IMPORTED_KEY) ?? "{}");
		return saved && typeof saved === "object" ? saved as Record<string, Preset> : {};
	} catch {
		return {};
	}
}

/** Add an imported .cst file as a preset named after the file, and keep it for later visits. */
export async function importCst(file: File): Promise<void> {
	const theme = parseCst(await file.text());
	if (!theme) {
		showNotice("That file isn't a theme:", file.name);
		return;
	}
	const saved = importedThemes();
	let name = file.name.replace(/\.cst$/i, "").trim() || "Theme";
	// Don't replace a built-in preset.
	if (name in presets && !(name in saved)) name += " (Imported)";
	presets[name] = theme;
	addPresetOption(name);
	byId("clear-themes").hidden = false;
	try {
		localStorage.setItem(IMPORTED_KEY, JSON.stringify({ ...saved, [name]: theme }));
		showNotice("Theme added. Pick it under Presets:", name);
	} catch (error) {
		console.error(error);
		showNotice("This browser's storage is full, so this theme will be gone after a reload:", name);
	}
}

/** Call before initPresets so a saved choice of an imported theme still works. */
export function initCst(): void {
	byId("download-cst").addEventListener("click", downloadCst);
	const themes = Object.entries(importedThemes());
	for (const [name, theme] of themes) {
		presets[name] = theme;
		addPresetOption(name);
	}
	const clear = byId("clear-themes");
	clear.hidden = themes.length === 0;
	clear.addEventListener("click", () => {
		if ((localStorage.getItem("preset") ?? "") in importedThemes()) localStorage.setItem("preset", "None");
		localStorage.removeItem(IMPORTED_KEY);
		window.location.reload();
	});
}
