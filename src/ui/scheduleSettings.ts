/* Settings for the schedule data: campus/grade, week, custom special day, CSV upload/download. */
import { byId, maybeId } from "../core/dom.ts";
import { customCsvKey, customCsvNameKey } from "../data/source.ts";
import { SHEETS, SHEET_KEYS, isSheetKey, type SheetKey, type SheetTexts } from "../data/sheets.ts";
import { detectUploadedCsvType, missingColumns } from "../data/uploadDetection.ts";
import { collectScheduleSelections, getSelectableWeekKeys, type MainSchedule } from "../schedule/model.ts";
import { isSpanish, onLanguageChange, translate, updateFileInputNames, updateSettingsLanguage } from "./i18n.ts";
import { showNotice } from "./notice.ts";
import { importTodoCsv } from "./todo.ts";
import { todoFromCsv } from "./todoCsv.ts";
import { clearBackgroundImage, setBackgroundImageStatus } from "../theme/appearance.ts";

export function getScheduleSelection(): string {
	return (localStorage.getItem("scheduleSelection") ?? "").trim();
}

export function showScheduleDataStatus(message: string): void {
	const status = maybeId("schedule-upload-status");
	if (!status) return;
	status.textContent = message;
	status.hidden = !message;
	status.dataset.state = message ? "error" : "";
}

function addOption(select: HTMLSelectElement, value: string, text: string): void {
	const option = document.createElement("option");
	option.value = value;
	option.textContent = text;
	select.appendChild(option);
}

/** Fill "Campus / Grade" from every campus/grade found in the data. Changing it reloads the page. */
export function initScheduleSelection(sheets: SheetTexts): void {
	const select = byId<HTMLSelectElement>("schedule-selection");
	const values = collectScheduleSelections([sheets.mainSchedule, sheets.countdown, sheets.specialScheduleDays]);

	select.innerHTML = "";
	if (values.length > 1) addOption(select, "", "None");
	for (const value of values) addOption(select, value, value);

	const saved = getScheduleSelection();
	if (saved && values.includes(saved)) {
		select.value = saved;
	} else if (values.length === 1) {
		select.value = values[0];
		localStorage.setItem("scheduleSelection", values[0]);
	} else {
		select.value = "";
		localStorage.setItem("scheduleSelection", "");
	}

	select.addEventListener("change", () => {
		localStorage.setItem("scheduleSelection", select.value);
		window.location.reload();
	});
}

/** Fill "Schedule Week" for rotating schedules. Changing it reloads the page. */
export function initWeekSelector(main: MainSchedule, weekSelection: string): void {
	const select = byId<HTMLSelectElement>("schedule-week-selector");
	select.innerHTML = "";
	addOption(select, "auto", "This Week");
	for (const key of getSelectableWeekKeys(main)) addOption(select, key, `Week ${key}`);
	select.value = weekSelection;
	select.addEventListener("change", () => {
		localStorage.setItem("scheduleWeekSelection", select.value || "auto");
		window.location.reload();
	});
}

export function initCustomSpecialDay(): void {
	const mode = byId<HTMLSelectElement>("special-day-mode");
	const dateInput = byId<HTMLInputElement>("custom-special-day-date");
	const nameInput = byId<HTMLInputElement>("custom-special-day-name");
	const setVisible = (visible: boolean) => {
		document.querySelectorAll<HTMLElement>(".custom-special-day-setting").forEach(element => {
			element.hidden = !visible;
		});
	};

	dateInput.value = localStorage.getItem("customSpecialDayDate") ?? "";
	nameInput.value = localStorage.getItem("customSpecialDayName") ?? "";
	const hasSaved = Boolean(dateInput.value && nameInput.value);
	mode.value = hasSaved ? "custom" : "";
	setVisible(hasSaved);
	mode.addEventListener("change", () => setVisible(mode.value === "custom"));

	byId("save-custom-special-day").addEventListener("click", () => {
		const date = dateInput.value;
		const name = nameInput.value.trim();
		if (!date || !name || Number.isNaN(new Date(`${date} 00:00:00`).getTime())) return;
		localStorage.setItem("customSpecialDayDate", date);
		localStorage.setItem("customSpecialDayName", name);
		window.location.reload();
	});
	byId("clear-custom-special-day").addEventListener("click", () => {
		localStorage.removeItem("customSpecialDayDate");
		localStorage.removeItem("customSpecialDayName");
		window.location.reload();
	});
}

function selectedSheetKey(): SheetKey {
	const value = maybeId<HTMLSelectElement>("custom-schedule-sheet")?.value ?? "";
	return isSheetKey(value) ? value : "mainSchedule";
}

function downloadCsv(sheets: SheetTexts): void {
	const key = selectedSheetKey();
	const csv = sheets[key];
	if (!csv) {
		showScheduleDataStatus("Download failed: the selected CSV could not be loaded.");
		return;
	}
	const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = SHEETS[key].localPath.split("/").pop()!;
	document.body.appendChild(link);
	link.click();
	link.remove();
	URL.revokeObjectURL(url);
}

const sheetNames: Record<SheetKey, string> = {
	mainSchedule: "Main Schedule",
	countdown: "Countdown",
	specialScheduleDays: "Special Days",
	periodText: "Period Text",
	settingTranslations: "Spanish Translations"
};

/**
 * Upload one or more CSVs. Each is matched to a data type by its name or header row, and to-do list CSVs are
 * added to the list. Either every file is used or none are. Returns the problem, or "" if it worked.
 */
export async function uploadCsvFiles(files: File[]): Promise<string> {
	const todoCsvs: string[] = [];
	const accepted: { key: SheetKey; file: File; text: string }[] = [];
	const seen = new Set<SheetKey>();

	for (const file of files) {
		if (!/\.(csv|tsv)$/i.test(file.name)) return "Upload issue: choose only CSV files.";
		let text: string;
		try {
			text = await file.text();
		} catch {
			return `Upload issue: ${file.name} could not be read. No files were uploaded.`;
		}
		const detected = detectUploadedCsvType(text, file.name);
		if (!detected && todoFromCsv(text)) {
			todoCsvs.push(text);
			continue;
		}
		const matchesSelected = files.length === 1 && missingColumns(text, selectedSheetKey()).length === 0;
		const key = detected || (matchesSelected ? selectedSheetKey() : "");
		if (!key) {
			return `Upload issue: ${file.name} does not match a supported CSV type. Download an example to see the columns it needs. No files were uploaded.`;
		}
		const missing = missingColumns(text, key);
		if (missing.length) {
			return `Upload issue: ${file.name} looks like ${sheetNames[key]} data but is missing: ${missing.join(", ")}. No files were uploaded.`;
		}
		if (seen.has(key)) return `Upload issue: more than one ${sheetNames[key]} CSV was selected. Choose one file per type.`;
		seen.add(key);
		accepted.push({ key, file, text });
	}

	const storageKeys = accepted.flatMap(({ key }) => [customCsvKey(key), customCsvNameKey(key)]);
	const before = storageKeys.map(key => [key, localStorage.getItem(key)] as const);
	try {
		for (const { key, file, text } of accepted) {
			localStorage.setItem(customCsvKey(key), text);
			localStorage.setItem(customCsvNameKey(key), file.name);
		}
	} catch (error) {
		console.error(error);
		for (const key of storageKeys) localStorage.removeItem(key);
		for (const [key, value] of before) if (value !== null) localStorage.setItem(key, value);
		return "Upload issue: this browser's storage is full. No files were uploaded.";
	}
	todoCsvs.forEach(importTodoCsv);
	if (todoCsvs.length) showNotice("Tasks added to the to-do list.");
	if (accepted.length) window.location.reload();
	return "";
}

async function handleUpload(input: HTMLInputElement): Promise<void> {
	const files = Array.from(input.files ?? []);
	if (!files.length) return;
	showScheduleDataStatus(await uploadCsvFiles(files));
	input.value = ""; // so the same file can be picked again after fixing it
	updateFileInputNames();
	updateClearButton(input);
}

/** The uploaded CSVs in use, each with a button that goes back to the normal data for just that type. */
function showUploadedCsvs(): void {
	const list = byId("uploaded-csvs");
	const uploaded = SHEET_KEYS.filter(key => localStorage.getItem(customCsvKey(key)));
	list.replaceChildren(...uploaded.map(key => {
		const item = document.createElement("li");
		const name = document.createElement("span");
		const type = isSpanish() ? translate(sheetNames[key]) : sheetNames[key];
		name.textContent = `${type}: ${localStorage.getItem(customCsvNameKey(key)) ?? "CSV"}`;
		const remove = document.createElement("button");
		remove.type = "button";
		remove.textContent = "X";
		remove.title = isSpanish() ? translate("Remove") : "Remove";
		remove.setAttribute("aria-label", `${remove.title}: ${name.textContent}`);
		remove.addEventListener("click", () => {
			localStorage.removeItem(customCsvKey(key));
			localStorage.removeItem(customCsvNameKey(key));
			window.location.reload();
		});
		item.append(name, remove);
		return item;
	}));
	list.hidden = uploaded.length === 0;
}

function hasSavedFile(input: HTMLInputElement): boolean {
	const displayedName = input.closest(".file-input-control")?.querySelector<HTMLElement>(".file-input-name")?.dataset.fileName;
	return Boolean(displayedName) || Object.keys(localStorage).some(key => key.startsWith("customScheduleFileName_"));
}

function updateClearButton(input: HTMLInputElement): void {
	const button = document.querySelector<HTMLButtonElement>(`.clear-file-button[data-clear-file="${input.id}"]`);
	if (button) button.hidden = !input.files?.length && !hasSavedFile(input);
}

export function initScheduleData(sheets: SheetTexts): void {
	const uploadInput = byId<HTMLInputElement>("custom-schedule-file");
	updateClearButton(uploadInput); // the background image's button is handled in appearance.ts
	uploadInput.addEventListener("change", () => updateClearButton(uploadInput));
	byId("custom-schedule-sheet").addEventListener("change", () => {
		updateFileInputNames();
		updateClearButton(uploadInput);
	});

	document.querySelectorAll<HTMLButtonElement>(".clear-file-button").forEach(button => {
		button.addEventListener("click", () => {
			const input = maybeId<HTMLInputElement>(button.dataset.clearFile ?? "");
			if (!input) return;
			input.value = "";
			button.hidden = true;
			if (input.id === "bg-img") {
				clearBackgroundImage();
				updateFileInputNames();
				setBackgroundImageStatus("");
				return;
			}
			for (const key of Object.keys(localStorage)) {
				if (key.startsWith("customSchedule_") || key.startsWith("customScheduleFileName_") || key.startsWith("customScheduleError_")) {
					localStorage.removeItem(key);
				}
			}
			window.location.reload();
		});
	});

	uploadInput.addEventListener("change", () => void handleUpload(uploadInput));
	byId("download-schedule-csv").addEventListener("click", () => downloadCsv(sheets));
	showUploadedCsvs();
	onLanguageChange(showUploadedCsvs);
}

/** Hover text for every setting, in the current language. */
export function addSettingsTooltips(): void {
	const menu = maybeId("settingsMenu");
	if (!menu) return;
	const spanish = document.querySelector<HTMLInputElement>("#span")?.checked ?? false;

	menu.querySelectorAll<HTMLElement>("details > summary").forEach(summary => {
		const name = summary.textContent?.trim() ?? "";
		summary.title = spanish ? `Expandir o contraer la configuración de ${name}` : `Expand or collapse the ${name} settings`;
	});

	const selectHelp: Record<string, [string, string]> = {
		"presets": ["Choose a visual preset", "Elige un preajuste visual"],
		"custom-schedule-sheet": ["Choose which schedule data to use", "Elige qué datos de horario usar"],
		"database-source": ["Choose where schedule data is loaded from", "Elige de dónde cargar los datos del horario"]
	};
	menu.querySelectorAll<HTMLElement>(".settingsContainer").forEach(container => {
		const label = container.querySelector(".setText")?.textContent?.trim()
			|| [...container.querySelectorAll("label")].find(item => !item.classList.contains("file-input-button"))?.textContent?.trim();
		const control = container.querySelector<HTMLElement>("input, select, button");
		if (!control) return;
		const name = label || control.textContent?.trim() || control.id;
		if (control.matches("input[type='color']")) {
			control.title = spanish ? `Elige ${name.toLowerCase()}` : `Choose the ${name.toLowerCase()}`;
		} else if (control.matches("input[type='file']")) {
			const title = spanish ? `Sube ${name.toLowerCase()}` : `Upload ${name.toLowerCase()}`;
			control.title = title;
			container.querySelector(".file-input-button")?.setAttribute("title", title);
		} else if (control.matches("select")) {
			const help = selectHelp[control.id];
			control.title = help ? help[spanish ? 1 : 0] : `${spanish ? "Elige" : "Choose"} ${name.toLowerCase()}`;
		} else {
			control.title = name;
		}
	});

	const optionHelp: Record<string, Record<string, [string, string]>> = {
		"database-source": {
			local: ["Use the CSV files stored in the website folder", "Usa los archivos CSV guardados en la carpeta del sitio web"],
			global: ["Use the connected Google Sheet; this data is usually more up to date", "Usa la hoja de Google conectada; estos datos suelen estar más actualizados"]
		},
		"custom-schedule-sheet": {
			mainSchedule: ["Choose the regular class schedule data", "Elige los datos del horario normal de clases"],
			countdown: ["Choose countdown date data", "Elige los datos de fechas de cuenta regresiva"],
			specialScheduleDays: ["Choose special school-day data", "Elige los datos de días escolares especiales"],
			periodText: ["Choose period name and description data", "Elige los datos de nombres y descripciones de periodos"],
			settingTranslations: ["Choose Spanish interface translations", "Elige las traducciones de la interfaz al español"]
		}
	};
	menu.querySelectorAll<HTMLOptionElement>("select option").forEach(option => {
		const help = optionHelp[option.parentElement?.id ?? ""]?.[option.value];
		option.title = help ? help[spanish ? 1 : 0] : `${spanish ? "Elige" : "Choose"} ${option.textContent?.trim()}`;
	});
}

/** After dynamic options are added, translate them too. */
export function refreshSettingsText(): void {
	updateSettingsLanguage();
	addSettingsTooltips();
}

