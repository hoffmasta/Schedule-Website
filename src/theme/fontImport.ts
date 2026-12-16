/* The import button in the navbar: add .ttf fonts (saved in localStorage) or .cst themes. */
import { byId } from "../core/dom.ts";
import { restoreBackup } from "../data/backup.ts";
import { showPrompt } from "../schedule/prompt.ts";
import { showNotice } from "../ui/notice.ts";
import { importCst } from "./cst.ts";

const importedFontsStyle = byId<HTMLStyleElement>("imported-fonts");
const fontSelect = byId<HTMLSelectElement>("fonts");

function savedFontNames(): string[] {
	return (localStorage.getItem("font-names") ?? "").split(",").filter(Boolean);
}

function addFontOption(name: string): void {
	const option = document.createElement("option");
	option.classList.add("optionSettings", name);
	option.textContent = name;
	fontSelect.appendChild(option);
}

/** Make a font file name usable as a CSS class name. */
function toFontName(fileName: string): string {
	return fileName.split(".")[0].replace(/[\s,.[\]]/g, "");
}

function fontCss(name: string, dataUrl: string): string {
	return `@font-face {\n    font-family: "${name}";\n    src: url('${dataUrl}');\n}\n\n`
		+ `.${name} {\n    --font: "${name}" !important;\n    font-family: "${name}" !important;\n}\n\n`;
}

function readFontAsDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		const timeout = setTimeout(() => reject(new Error("File Parsing exceeded 10000ms")), 10000);
		reader.onerror = () => {
			clearTimeout(timeout);
			reject(reader.error);
		};
		reader.onload = () => {
			clearTimeout(timeout);
			const base64 = String(reader.result).split(",")[1].replace(/\s/g, "");
			resolve(`data:font/ttf;base64,${base64}`);
		};
		reader.readAsDataURL(file);
	});
}

function celebrate(): void {
	let frames = 0;
	const animate = () => {
		if (++frames > 60) return;
		showPrompt("Congrats!", "The Import was", "Successful!");
		requestAnimationFrame(animate);
	};
	animate();
}

export async function importFiles(files: File[]): Promise<void> {
	try {
		const fonts: { name: string; dataUrl: string }[] = [];
		for (const file of files) {
			if (/\.cst$/i.test(file.name)) {
				await importCst(file);
				continue;
			}
			fonts.push({ name: toFontName(file.name), dataUrl: await readFontAsDataUrl(file) });
		}
		if (!fonts.length) return;
		const names = savedFontNames();
		for (const { name, dataUrl } of fonts) {
			addFontOption(name);
			importedFontsStyle.textContent += fontCss(name, dataUrl);
			if (!names.includes(name)) names.push(name);
		}
		localStorage.setItem("imported-fonts", importedFontsStyle.textContent ?? "");
		localStorage.setItem("font-names", names.join(","));
		byId("clear-fonts").hidden = false;
		celebrate();
	} catch (error) {
		console.error("Font import failed:", error);
		showNotice("The import failed:", (error as Error).message);
	}
}

/** Bring back fonts imported on earlier visits. */
function loadSavedFonts(): void {
	importedFontsStyle.textContent = localStorage.getItem("imported-fonts") ?? "";
	savedFontNames().forEach(addFontOption);
}

function clearFonts(): void {
	localStorage.setItem("imported-fonts", "");
	localStorage.setItem("font-names", "");
	localStorage.setItem("font", "Default");
	window.location.reload();
}

export function initFontImport(): void {
	loadSavedFonts();

	const picker = document.createElement("input");
	picker.type = "file";
	picker.multiple = true;
	picker.accept = ".ttf,.cst,.json";
	picker.hidden = true;
	document.body.appendChild(picker);
	picker.addEventListener("change", () => {
		const files = Array.from(picker.files ?? []);
		const backup = files.find(file => /\.json$/i.test(file.name));
		void (backup ? restoreBackup(backup) : importFiles(files));
		picker.value = "";
	});

	for (const id of ["import", "load-theme"]) byId(id).addEventListener("click", () => picker.click());
	byId("clear-fonts").hidden = savedFontNames().length === 0;
	byId("clear-fonts").addEventListener("click", clearFonts);
}
