/* Drop files anywhere on the page: schedule or to-do CSVs, .cst themes, .ttf fonts, or a backup. */
import { restoreBackup } from "../data/backup.ts";
import { importFiles } from "../theme/fontImport.ts";
import { isSpanish, translate } from "./i18n.ts";
import { showNotice } from "./notice.ts";
import { uploadCsvFiles } from "./scheduleSettings.ts";

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;

async function handleFiles(files: File[]): Promise<void> {
	const ofType = (pattern: RegExp) => files.filter(file => pattern.test(file.name));
	const backup = ofType(/\.json$/i)[0];
	if (backup) {
		await restoreBackup(backup);
		return;
	}
	const themesAndFonts = ofType(/\.(cst|ttf)$/i);
	const csvs = ofType(/\.(csv|tsv)$/i);
	if (themesAndFonts.length) await importFiles(themesAndFonts);
	// Last, because new schedule data reloads the page.
	if (csvs.length) {
		const problem = await uploadCsvFiles(csvs);
		if (problem) showNotice(problem);
	}
	if (!themesAndFonts.length && !csvs.length) {
		showNotice("Only CSV, CST, TTF and backup files can be dropped here.");
	}
}

export function initFileDrop(): void {
	const overlay = document.createElement("div");
	overlay.id = "drop-overlay";
	overlay.hidden = true;
	document.body.append(overlay);

	document.addEventListener("dragover", event => {
		if (!hasFiles(event)) return;
		event.preventDefault();
		const english = "Drop CSV, CST, font or backup files";
		overlay.textContent = isSpanish() ? translate(english) : english;
		overlay.hidden = false;
	});
	document.addEventListener("dragleave", event => {
		if (!event.relatedTarget) overlay.hidden = true;
	});
	document.addEventListener("drop", event => {
		if (!hasFiles(event)) return;
		event.preventDefault();
		overlay.hidden = true;
		void handleFiles([...event.dataTransfer!.files]);
	});
}
