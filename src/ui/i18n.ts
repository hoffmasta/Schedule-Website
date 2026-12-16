/* Spanish/English switching for the settings menu. */
import { byId, replayAnimation } from "../core/dom.ts";
import { parseCsvBody } from "../data/csv.ts";
import { updateFileInputLayout } from "./settingsLayout.ts";

const fallbackTranslations: Record<string, string> = {
	"Schedule": "Horario",
	"Appearance": "Apariencia",
	"Background Image": "Imagen de fondo",
	"Schedule Data": "Datos del horario",
	"Count Down to Date": "Cuenta regresiva hasta la fecha",
	"Custom": "Personalizado",
	"Custom Countdown Date": "Fecha de cuenta regresiva personalizada",
	"Custom Countdown Name": "Nombre de cuenta regresiva personalizada",
	"Countdown Name": "Nombre de cuenta regresiva",
	"Save Custom Countdown": "Guardar cuenta regresiva personalizada",
	"Clear Custom Countdown": "Borrar cuenta regresiva personalizada",
	"Campus / Grade": "Campus / Grado",
	"Vinland - High School": "Vinland - Escuela secundaria",
	"Local": "Local",
	"Global": "Global",
	"Schedule Week": "Semana del horario",
	"This Week": "Esta semana",
	"Schedule Data Source": "Fuente de datos del horario",
	"Navbar Color": "Color de la barra de navegación",
	"Text Color": "Color del texto",
	"Countdown Text Color": "Color del texto de la cuenta regresiva",
	"Countdown Background Color": "Color de fondo de la cuenta regresiva",
	"Icon Color": "Color del icono",
	"Background Color": "Color de fondo",
	"Font Style": "Estilo de fuente",
	"Custom FX": "Efectos personalizados",
	"Presets": "Preajustes",
	"Time Controller": "Controlador de tiempo",
	"Download CST": "Descargar CST",
	"Clear Image": "Borrar imagen",
	"Clear Saved Fonts": "Borrar fuentes guardadas",
	"Use Spanish": "Usar español",
	"To Do List": "Lista de tareas",
	"To Do List Text Color": "Color del texto de la lista de tareas",
	"To Do List Background Color": "Color de fondo de la lista de tareas",
	"To Do List Highlight Color": "Color de resaltado de la lista de tareas",
	"Show To Do List": "Mostrar lista de tareas",
	"Show Weekends in Week View": "Mostrar fines de semana en la vista semanal",
	"General": "General",
	"Navbar Opacity": "Opacidad de la barra de navegación",
	"Reset Settings": "Restablecer configuración",
	"ALT Background Image": "Imagen de fondo alternativa",
	"Background Image settings": "Configuración de imagen de fondo",
	"Background Image Sizing": "Tamaño de imagen de fondo",
	"Background Image Repeating": "Repetición de imagen de fondo",
	"Example Schedule Data": "Datos de ejemplo del horario",
	"Download CSV Data": "Descargar datos CSV",
	"Upload Schedule Data": "Subir datos del horario",
	"CSV type to download": "Tipo de CSV para descargar",
	"Choose File": "Elegir archivo",
	"Choose CSV Files": "Elegir archivos CSV",
	"Choose CSV File": "Elegir archivo CSV",
	"Clear File": "Borrar archivo",
	"No file selected": "Ningún archivo seleccionado",
	"No Schedule CSV Selected": "Ningún CSV de horario seleccionado",
	"Custom Width": "Ancho personalizado",
	"Main Schedule": "Horario principal",
	"Countdown": "Cuenta regresiva",
	"Special Days": "Días especiales",
	"Period Text": "Texto de periodos",
	"Spanish Translations": "Traducciones al español",
	"None": "Ninguno",
	"Default": "Predeterminado",
	"Classic": "Clásico",
	"Milliseconds": "Milisegundos",
	"Cover": "Cubrir",
	"Contain": "Contener",
	"No-Repeat": "No repetir",
	"Repeat-X": "Repetir horizontalmente",
	"Repeat-Y": "Repetir verticalmente",
	"Repeat": "Repetir"
};

let translations: Record<string, string> = { ...fallbackTranslations };
const languageListeners: Array<() => void> = [];

export function isSpanish(): boolean {
	return Boolean(document.querySelector<HTMLInputElement>("#span")?.checked);
}

/** Pick the Spanish column when Spanish is on and the cell isn't empty. */
export function localizedColumn(columns: string[], englishIndex: number, spanishIndex: number): string {
	const english = columns[englishIndex]?.trim() ?? "";
	const spanish = columns[spanishIndex]?.trim() ?? "";
	return isSpanish() && spanish ? spanish : english;
}

export function titleCaseSettingText(text: string): string {
	return text.replace(/(^|[\s-])([\p{L}\p{N}])/gu, (_, separator: string, character: string) => separator + character.toUpperCase());
}

export function translate(english: string): string {
	return translations[english] ?? english;
}

/** Run `listener` whenever the "Use Spanish" checkbox changes. Listeners run in the order added. */
export function onLanguageChange(listener: () => void): void {
	languageListeners.push(listener);
}

export function updateSettingsLanguage(): void {
	const spanish = isSpanish();
	const selector = [
		"#settingsMenu label",
		"#settingsMenu summary",
		"#settingsMenu button",
		"#settingsMenu .file-input-name",
		"#settingsMenu select:not(#myDropdown) option",
		"#settingsMenu #myDropdown option[value='']",
		"#settingsMenu #myDropdown option[value='custom']"
	].join(", ");
	document.querySelectorAll<HTMLElement>(selector).forEach(element => {
		element.dataset.englishText ||= element.textContent?.trim() ?? "";
		const english = element.dataset.englishText;
		const translated = /^Week\s+.+$/i.test(english)
			? "Semana " + english.replace(/^Week\s+/i, "")
			: translate(english);
		element.textContent = titleCaseSettingText(spanish ? translated : english);
	});
	updateFileInputLayout();
}

export function updateFileInputNames(): void {
	document.querySelectorAll<HTMLInputElement>("#settingsMenu input[type='file']").forEach(input => {
		const name = input.closest(".file-input-control")?.querySelector<HTMLElement>(".file-input-name");
		if (!name) return;
		const savedFileName = input.id === "custom-schedule-file"
			? Object.keys(localStorage)
				.filter(key => key.startsWith("customScheduleFileName_"))
				.map(key => localStorage.getItem(key))
				.filter(Boolean)
				.join(", ")
			: "";
		const selectedFileNames = Array.from(input.files ?? [], file => file.name);
		const selectedFileName = selectedFileNames.join(", ");
		name.dataset.fileName = selectedFileName || savedFileName;
		const english = selectedFileName || savedFileName || name.dataset.emptyFileText || "No file selected";
		name.dataset.englishText = english;
		const display = isSpanish() && !selectedFileNames.length ? translate(english) : english;
		name.textContent = selectedFileNames.length || savedFileName ? display : titleCaseSettingText(display);
	});
	updateFileInputLayout();
}

export function initLanguage(settingTranslationsCsv: string): void {
	translations = { ...fallbackTranslations };
	for (const [english, spanish] of parseCsvBody(settingTranslationsCsv)) {
		if (english && spanish) translations[english] = spanish;
	}

	const checkbox = byId<HTMLInputElement>("span");
	const param = new URLSearchParams(window.location.search).get("spanish");
	checkbox.checked = param === null
		? localStorage.getItem("useSpanish") === "true"
		: ["1", "true", "yes", "on"].includes(param.toLowerCase());

	updateSettingsLanguage();
	updateFileInputNames();
	requestAnimationFrame(updateFileInputLayout);
	document.querySelectorAll<HTMLInputElement>("#settingsMenu input[type='file']").forEach(input => {
		input.addEventListener("change", updateFileInputNames);
	});

	checkbox.addEventListener("change", () => {
		localStorage.setItem("useSpanish", String(checkbox.checked));
		replayAnimation(document.body, "language-change");
		setTimeout(() => document.body.classList.remove("language-change"), 320);
		updateSettingsLanguage();
		requestAnimationFrame(updateFileInputLayout);
		for (const listener of languageListeners) listener();
	});
}
