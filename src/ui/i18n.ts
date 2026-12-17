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
	"Countdown Name": "Nombre de cuenta regresiva",
	"Campus / Grade": "Campus / Grado",
	"Vinland - High School": "Vinland - Escuela secundaria",
	"Local": "Local",
	"Global": "Global",
	"Schedule Week": "Semana del horario",
	"This Week": "Esta semana",
	"Schedule Data Source": "Fuente de datos del horario",
	"Navbar Color": "Color de la barra de navegación",
	"Text Color": "Color del texto",
	"Icon Color": "Color del icono",
	"Background Color": "Color de fondo",
	"Font Style": "Estilo de fuente",
	"Custom FX": "Efectos personalizados",
	"Presets": "Preajustes",
	"Clear Saved Fonts": "Borrar fuentes guardadas",
	"Use Spanish": "Usar español",
	"Experimental Version": "Versión experimental",
	"Experiment Off": "Desactivar experimento",
	"To Do List": "Lista de tareas",
	"Show To Do List": "Mostrar lista de tareas",
	"Show Weekends in Week View": "Mostrar fines de semana en la vista semanal",
	"General": "General",
	"Layout": "Diseño",
	"Show Milliseconds": "Mostrar milisegundos",
	"Highlight Color": "Color de resaltado",
	"Split Screen": "Pantalla dividida",
	"Navbar Position": "Posición de la barra de navegación",
	"Top": "Arriba",
	"Bottom": "Abajo",
	"Left": "Izquierda",
	"Right": "Derecha",
	"Drag to resize, double-click to undo": "Arrastra para cambiar el tamaño, doble clic para deshacer",
	"Music and Video Volume": "Volumen de música y video",
	"Save Theme": "Guardar tema",
	"Load Theme or Font": "Cargar tema o fuente",
	"Choose Image": "Elegir imagen",
	"No Image Selected": "Ninguna imagen seleccionada",
	"Image Size": "Tamaño de la imagen",
	"Image Repeating": "Repetición de la imagen",
	"Download CSV": "Descargar CSV",
	"Open CSV Tutorial": "Abrir tutorial de CSV",
	"Find a Setting": "Buscar un ajuste",
	"No settings found": "No se encontraron ajustes",
	"Custom Special Day": "Día especial personalizado",
	"Add Special Day": "Agregar día especial",
	"Special Day Date": "Fecha del día especial",
	"Special Day Name": "Nombre del día especial",
	"Save Special Day": "Guardar día especial",
	"Clear Special Day": "Borrar día especial",
	"Countdown Date": "Fecha de cuenta regresiva",
	"Save Countdown": "Guardar cuenta regresiva",
	"Clear Countdown": "Borrar cuenta regresiva",
	"Reset all settings? Your to-do list, uploaded CSVs, fonts and themes are kept.": "¿Restablecer toda la configuración? Se conservan la lista de tareas, los CSV subidos, las fuentes y los temas.",
	"Timer": "Temporizador",
	"Pull Out Timer Into a Box": "Sacar el temporizador a un cuadro",
	"Open Timer in Its Own Window": "Abrir el temporizador en su propia ventana",
	"Off": "Desactivado",
	"To Do List on Left": "Lista de tareas a la izquierda",
	"To Do List on Right": "Lista de tareas a la derecha",
	"To Do List on Top": "Lista de tareas arriba",
	"To Do List on Bottom": "Lista de tareas abajo",
	"Drag to pull out the timer": "Arrastra para sacar el temporizador",
	"Put the timer back": "Volver a poner el temporizador en su lugar",
	"Lock Boxes (No Moving or Resizing)": "Bloquear cuadros (no mover ni cambiar tamaño)",
	"Swap timer and to-do list": "Intercambiar temporizador y lista de tareas",
	"Clear Imported Themes": "Borrar temas importados",
	"Save Backup": "Guardar copia de seguridad",
	"Load Backup": "Cargar copia de seguridad",
	"Remove": "Eliminar",
	"That file isn't a backup from this site:": "Ese archivo no es una copia de seguridad de este sitio:",
	"Load this backup? It replaces the settings, to-do list and uploads saved in this browser.": "¿Cargar esta copia de seguridad? Reemplaza la configuración, la lista de tareas y los archivos guardados en este navegador.",
	"The backup doesn't fit in this browser's storage. Nothing was changed.": "La copia de seguridad no cabe en el almacenamiento de este navegador. No se cambió nada.",
	"The browser blocked the timer window. Allow pop-ups for this site and try again.": "El navegador bloqueó la ventana del temporizador. Permite las ventanas emergentes de este sitio e inténtalo de nuevo.",
	"Drop CSV, CST, font or backup files": "Suelta archivos CSV, CST, fuentes o copias de seguridad",
	"Only CSV, CST, TTF and backup files can be dropped here.": "Aquí solo se pueden soltar archivos CSV, CST, TTF y copias de seguridad.",
	"The import failed:": "La importación falló:",
	"That file isn't a theme:": "Ese archivo no es un tema:",
	"Tasks added to the to-do list.": "Tareas agregadas a la lista de tareas.",
	"Theme added. Pick it under Presets:": "Tema agregado. Elígelo en Preajustes:",
	"This browser's storage is full, so this theme will be gone after a reload:": "El almacenamiento de este navegador está lleno, así que este tema desaparecerá al recargar:",
	"Navbar Opacity": "Opacidad de la barra de navegación",
	"Reset Settings": "Restablecer configuración",
	"Reset Moved and Resized Boxes": "Restablecer cuadros movidos y redimensionados",
	"Reset position and size": "Restablecer posición y tamaño",
	"CSV type to download": "Tipo de CSV para descargar",
	"Choose File": "Elegir archivo",
	"Choose CSV Files": "Elegir archivos CSV",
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
		"#settingsMenu .tutorial-button",
		"#settingsMenu .file-input-name",
		"#settingsMenu select:not(#myDropdown) option",
		"#settingsMenu #myDropdown option[value='']",
		"#settingsMenu #myDropdown option[value='custom']"
	].join(", ");
	document.querySelectorAll<HTMLElement>(selector).forEach(element => {
		element.dataset.englishText ||= element.textContent?.trim() ?? "";
		// An option without a value uses its text as the value, so keep the original before changing the text.
		if (element instanceof HTMLOptionElement && !element.hasAttribute("value")) element.value = element.dataset.englishText;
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
