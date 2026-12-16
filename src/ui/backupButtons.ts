/* The "Save Backup" and "Load Backup" buttons in the settings menu. */
import { byId } from "../core/dom.ts";
import { downloadBackup, restoreBackup } from "../data/backup.ts";

export function initBackupButtons(): void {
	const picker = document.createElement("input");
	picker.type = "file";
	picker.accept = ".json,application/json";
	picker.hidden = true;
	document.body.append(picker);
	picker.addEventListener("change", () => {
		const file = picker.files?.[0];
		if (file) void restoreBackup(file);
		picker.value = ""; // so the same file can be picked again
	});
	byId("save-backup").addEventListener("click", downloadBackup);
	byId("load-backup").addEventListener("click", () => picker.click());
}
