/* .cst ("custom schedule theme") files: export the current look, or import one as a preset. */
import { byId } from "../core/dom.ts";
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

/** Read a .cst file: JSON (version 2), or the old "bg,fc,nb,font" format. */
export function parseCst(text: string): Preset {
	try {
		const parsed: unknown = JSON.parse(text);
		if (parsed && typeof parsed === "object") return parsed as Preset;
	} catch {
		// Not JSON: fall through to the old comma format.
	}
	const [bg, fc, nb, fn] = text.split(",");
	return {
		bg: bg || "#202124",
		fc: fc || "#ffffff",
		nb: nb || "#5c6d81",
		fn: fn || "Default",
		ic: "#ffffff",
		ctc: "#ffffff",
		cbc: "#5c6d81",
		no: 1,
		ss: "cover",
		cw: 100,
		rs: "no-repeat",
		fx: "None",
		bi: ""
	};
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

/** Add an imported .cst file as a preset named after the file. */
export async function importCst(file: File): Promise<void> {
	const name = file.name.split(".")[0];
	presets[name] = parseCst(await file.text());
	addPresetOption(name);
}

export function initCst(): void {
	byId("download-cst").addEventListener("click", downloadCst);
}
