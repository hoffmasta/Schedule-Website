/* Sizing helpers that keep the settings menu's dropdowns and file pickers fitting nicely. */

/** Wrap file pickers onto their own line when their label takes more than one line. */
export function updateFileInputLayout(): void {
	document.querySelectorAll<HTMLElement>("#settingsMenu .settingsContainer:has(> .file-input-control)").forEach(container => {
		const label = container.querySelector<HTMLElement>(":scope > label");
		if (!label) return;
		const lineHeight = parseFloat(getComputedStyle(label).lineHeight) || 19;
		container.classList.remove("file-input-needs-wrap");
		const needsWrap = label.getBoundingClientRect().height > lineHeight * 1.25;
		container.classList.toggle("file-input-needs-wrap", needsWrap);
	});
}

const measureContext = document.createElement("canvas").getContext("2d");

/** Shrink the font until `text` fits, then size the control to the text. */
function fitControlToText(control: HTMLElement, text: string, padding: number, maxWidth: number): void {
	if (!measureContext) return;
	const style = window.getComputedStyle(control);
	let fontSize = parseFloat(style.fontSize) || 16;
	let textWidth: number;
	do {
		measureContext.font = `${fontSize}px ${style.fontFamily || "sans-serif"}`;
		textWidth = measureContext.measureText(text).width + padding;
		if (textWidth <= maxWidth || fontSize <= 12) break;
		fontSize -= 1;
	} while (fontSize > 12);
	control.style.fontSize = `${fontSize}px`;
	control.style.width = `${Math.min(textWidth, maxWidth)}px`;
}

const menuWidth = () => document.getElementById("settingsMenu")?.clientWidth || 420;

/** Size a dropdown to its selected option, or to its longest option while it's open. */
export function resizeDropdown(select: HTMLSelectElement, useLongestOption = false): void {
	if (!select.options.length) return;
	const selectedText = select.options[select.selectedIndex]?.text || select.options[0]?.text || "";
	const longestText = Array.from(select.options).reduce((longest, option) =>
		option.text.length > longest.length ? option.text : longest, "");
	fitControlToText(select, useLongestOption ? longestText : selectedText, 35, Math.max(140, menuWidth() * 0.62));
}

const sizedDropdowns = new WeakSet<HTMLSelectElement>();

export function resizeAllDropdowns(): void {
	document.querySelectorAll<HTMLSelectElement>("#settingsMenu select").forEach(select => {
		select.style.boxSizing = "border-box";
		resizeDropdown(select);
		if (sizedDropdowns.has(select)) return;
		sizedDropdowns.add(select);
		select.addEventListener("focus", () => resizeDropdown(select, true));
		select.addEventListener("click", () => resizeDropdown(select, true));
		select.addEventListener("blur", () => resizeDropdown(select));
		select.addEventListener("change", () => resizeDropdown(select));
	});
}

function resizeFileInput(input: HTMLInputElement): void {
	fitControlToText(input, input.files?.[0]?.name || "Choose File", 30, Math.max(160, menuWidth() * 0.55));
}

export function resizeAllFileInputs(): void {
	document.querySelectorAll<HTMLInputElement>("#settingsMenu input[type='file']").forEach(input => {
		resizeFileInput(input);
		input.addEventListener("change", () => resizeFileInput(input));
	});
}
