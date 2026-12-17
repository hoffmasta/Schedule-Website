/* Colors, font, background image, navbar opacity and the settings panel itself. */
import { byId } from "../core/dom.ts";
import { isSpanish, translate } from "../ui/i18n.ts";
import { setEffectVolume } from "./effects.ts";
import { isFileOn } from "./mediaConfig.ts";

const prompt = byId("prompt");
const counter = byId("count-text");
const countDownBox = byId("count-down");
const settingsMenu = byId("settingsMenu");
const navbar = byId("navbar");
const navbarSpace = byId("navbarspace");
const settingsIcon = document.getElementById("allsun") as unknown as SVGElement;
const settingTexts = document.getElementsByClassName("setText") as HTMLCollectionOf<HTMLElement>;

export const inputs = {
	background: byId<HTMLInputElement>("bg"),
	text: byId<HTMLInputElement>("textism"),
	navbar: byId<HTMLInputElement>("navbarColor"),
	icon: byId<HTMLInputElement>("iconcolor"),
	countdownText: byId<HTMLInputElement>("countdown-color"),
	countdownBackground: byId<HTMLInputElement>("countdown-background-color"),
	todoText: byId<HTMLInputElement>("todo-text-color"),
	todoBackground: byId<HTMLInputElement>("todo-background-color"),
	todoAccent: byId<HTMLInputElement>("todo-accent-color"),
	font: byId<HTMLSelectElement>("fonts"),
	sizing: byId<HTMLSelectElement>("sizing"),
	repeating: byId<HTMLSelectElement>("repeating"),
	customWidth: byId<HTMLInputElement>("value-x"),
	navbarOpacity: byId<HTMLInputElement>("navbar-opacity"),
	backgroundImage: byId<HTMLInputElement>("bg-img")
};
const customPosition = byId("custom-position");
const clearImageButton = document.querySelector<HTMLElement>(".clear-file-button[data-clear-file='bg-img']")!;
const volumeInput = byId<HTMLInputElement>("music-volume");

/** What's currently on screen (presets change this without touching the inputs). */
export const current = {
	fontName: "",
	colorBG: "",
	colorNavBar: "",
	colorIcon: "",
	colorFont: "",
	sizingStyle: "Cover",
	sizingWidth: "100",
	repeatingStyle: "no-repeat",
	hasManualTextColor: localStorage.getItem("manualTextColor") === "true",
	hasManualCountdownTextColor: localStorage.getItem("manualCountdownTextColor") === "true",
	hasManualTodoTextColor: localStorage.getItem("manualTodoTextColor") === "true"
};

/* ---------- Colors ---------- */

export function setSettingsTextColor(value: string): void {
	for (const element of Array.from(settingTexts)) element.style.color = value;
}

/** White, light gray or black text, whichever reads best on `hex`. */
export function readableTextColor(hex: string): string {
	const clean = (hex || "#202124").replace("#", "");
	const full = clean.length === 3 ? clean.split("").map(value => value + value).join("") : clean;
	const color = parseInt(full, 16);
	const brightness = (((color >> 16) & 255) * 299 + ((color >> 8) & 255) * 587 + (color & 255) * 114) / 1000;
	if (brightness < 130) return "#ffffff";
	if (brightness < 175) return "#d0d0d0";
	return "#000000";
}

export function applyBackgroundColor(value: string): void {
	settingsMenu.style.backgroundColor = value;
	document.body.style.backgroundColor = value;
	document.documentElement.style.backgroundColor = value;
	current.colorBG = value;
	if (!current.hasManualTextColor) {
		const textColor = readableTextColor(value);
		prompt.style.color = textColor;
		setSettingsTextColor(textColor);
	}
}

function applyTextColor(value: string): void {
	current.colorFont = value;
	prompt.style.color = value;
	setSettingsTextColor(value);
}

export function setPromptColor(value: string | undefined): void {
	prompt.style.color = value ?? "";
}

export function setNavColor(value: string | undefined): void {
	navbar.style.backgroundColor = value ?? "";
	navbarSpace.style.backgroundColor = value ?? "";
}

export function setIconColor(value: string | undefined): void {
	if (!value) return;
	settingsIcon.style.color = value;
	settingsIcon.style.fill = value;
	current.colorIcon = value;
}

export function updateCountdownColor(value: string, manual = false): void {
	if (!value) return;
	if (manual) {
		current.hasManualCountdownTextColor = true;
		localStorage.setItem("manualCountdownTextColor", "true");
		localStorage.setItem("countdownTextColor", value);
	}
	counter.style.color = value;
}

export function updateCountdownBackgroundColor(value: string, save = true): void {
	countDownBox.style.backgroundColor = value;
	countDownBox.style.borderColor = value === DEFAULT_BOX_COLOR ? DEFAULT_BOX_BORDER : value;
	counter.style.backgroundColor = "transparent";
	if (!current.hasManualCountdownTextColor) counter.style.color = readableTextColor(value);
	if (save) localStorage.setItem("countdownBackgroundColor", value);
}

/** Default background for the countdown box and to-do list: the navbar blue, with a dark slate border. */
export const DEFAULT_BOX_COLOR = "#5c6d81";
const DEFAULT_BOX_BORDER = "#2f424e";
/** The old default, which used to be saved automatically on every load. */
const OLD_DEFAULT_BOX_COLOR = "#0086ba";

/** A saved box color, ignoring the old default that was saved without the user picking it. */
function savedBoxColor(key: string): string {
	const saved = localStorage.getItem(key);
	if (!saved || saved === OLD_DEFAULT_BOX_COLOR) {
		localStorage.removeItem(key);
		return DEFAULT_BOX_COLOR;
	}
	return saved;
}

/* The to-do widget and panel read these CSS variables (see style.css). Same rules as the countdown colors. */
const rootStyle = document.documentElement.style;

export function updateTodoColor(value: string, manual = false): void {
	if (!value) return;
	if (manual) {
		current.hasManualTodoTextColor = true;
		localStorage.setItem("manualTodoTextColor", "true");
		localStorage.setItem("todoTextColor", value);
	}
	rootStyle.setProperty("--todo-text", value);
}

export function updateTodoBackgroundColor(value: string, save = true): void {
	rootStyle.setProperty("--todo-bg", value);
	rootStyle.setProperty("--todo-border", value === DEFAULT_BOX_COLOR ? DEFAULT_BOX_BORDER : value);
	if (!current.hasManualTodoTextColor) rootStyle.setProperty("--todo-text", readableTextColor(value));
	if (save) localStorage.setItem("todoBackgroundColor", value);
}

/** Highlight for today in the week table, task checkboxes and month dots; text on it picks a readable color. */
export function updateTodoAccentColor(value: string, save = true): void {
	if (!value) return;
	rootStyle.setProperty("--todo-accent", value);
	rootStyle.setProperty("--todo-accent-text", readableTextColor(value));
	if (save) localStorage.setItem("todoAccentColor", value);
}

/* ---------- Font ---------- */

export function setFontClass(name: string): void {
	prompt.className = name;
	counter.className = name;
	current.fontName = name;
}

/* ---------- Background image ---------- */

export function setBackgroundImageStatus(message: string): void {
	const status = byId("bg-image-status");
	status.textContent = message;
	status.hidden = !message;
}

export function showBackgroundImage(url: string): void {
	if (!isFileOn(url)) {
		hideBackgroundImage();
		return;
	}
	document.body.style.backgroundImage = `url("${url}")`;
	clearImageButton.hidden = false;
}

export function hideBackgroundImage(): void {
	document.body.style.backgroundImage = "unset";
	clearImageButton.hidden = true;
}

export function clearBackgroundImage(): void {
	hideBackgroundImage();
	localStorage.setItem("bgImage", "");
}

function readFileAsDataUrl(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		const timeout = setTimeout(() => reject(new Error("Could not read, exceeded 10000ms")), 10000);
		reader.onerror = () => {
			clearTimeout(timeout);
			reject(new Error("Could not read the selected image"));
		};
		reader.onload = () => {
			clearTimeout(timeout);
			resolve(String(reader.result));
		};
		reader.readAsDataURL(file);
	});
}

async function uploadBackgroundImage(input: HTMLInputElement): Promise<void> {
	try {
		const file = input.files?.[0];
		if (!file || !file.type.startsWith("image/")) throw new Error("Choose a valid image file.");
		const dataUrl = await readFileAsDataUrl(file);
		if (!dataUrl.startsWith("data:image/")) throw new Error("The selected image could not be read.");
		localStorage.setItem("bgImage", dataUrl);
		showBackgroundImage(dataUrl);
		setBackgroundImageStatus("");
	} catch (error) {
		setBackgroundImageStatus("The background image has an error. The previous image was kept.");
		byId("sub-console").textContent = String(error);
	}
}

export function setSizing(value: string): void {
	current.sizingStyle = value;
	if (value === "Custom") {
		customPosition.style.display = "flex";
		return;
	}
	customPosition.style.display = "none";
	document.body.style.backgroundSize = value.toLowerCase();
}

export function setRepeating(value: string): void {
	current.repeatingStyle = value;
	document.body.style.backgroundRepeat = value.toLowerCase();
}

export function applyCustomWidth(): void {
	current.sizingWidth = inputs.customWidth.value;
	document.body.style.backgroundSize = `${inputs.customWidth.value}%,1%`;
}

export function saveImageStyles(): void {
	localStorage.setItem("bgImageSize", current.sizingStyle);
	if (current.sizingStyle === "Custom") localStorage.setItem("bgWidth", current.sizingWidth);
	localStorage.setItem("bgRepeat", current.repeatingStyle);
}

/* ---------- Navbar opacity ---------- */

/** Color a 0-1 slider's track up to its value. */
function updateRangeTrack(range: HTMLInputElement): void {
	range.style.setProperty("--range-progress", `${Number(range.value) * 100}%`);
}

function applyVolume(): void {
	setEffectVolume(Number(volumeInput.value));
	updateRangeTrack(volumeInput);
}

function previewNavbarOpacity(value: string): void {
	navbar.style.opacity = "1";
	const backdrop = Number(value) === 0 ? "none" : "blur(4px) brightness(0.9)";
	navbar.style.backdropFilter = backdrop;
	navbar.style.setProperty("-webkit-backdrop-filter", backdrop);
	navbarSpace.style.opacity = value;
	updateRangeTrack(inputs.navbarOpacity);
}

export function setNavbarOpacity(value: number | string): void {
	inputs.navbarOpacity.value = String(value);
	localStorage.setItem("navbarOpacity", inputs.navbarOpacity.value);
	previewNavbarOpacity(inputs.navbarOpacity.value);
}

/* ---------- Saving & loading the user's own settings ---------- */

export function saveColors(): void {
	localStorage.setItem("bgColor", inputs.background.value);
	localStorage.setItem("navbar", inputs.navbar.value);
	localStorage.setItem("textColor", inputs.text.value);
	localStorage.setItem("icon", inputs.icon.value);
}

export function loadBackgroundColor(): void {
	const saved = localStorage.getItem("bgColor");
	if (!saved) return;
	inputs.background.value = saved;
	applyBackgroundColor(saved);
}

export function loadTextColor(): void {
	const saved = localStorage.getItem("textColor");
	if (!saved) return;
	inputs.text.value = saved;
	current.colorFont = saved;
	if (current.hasManualTextColor) applyTextColor(saved);
}

export function loadNavColor(): void {
	const saved = localStorage.getItem("navbar");
	if (!saved) return;
	inputs.navbar.value = saved;
	current.colorNavBar = saved;
	setNavColor(saved);
}

export function loadIconColor(): void {
	const saved = localStorage.getItem("icon");
	if (!saved) return;
	inputs.icon.value = saved;
	setIconColor(saved);
}

export function loadFont(): void {
	const saved = localStorage.getItem("font") ?? "";
	setFontClass(saved);
	if (saved) inputs.font.value = saved;
}

export function loadBackgroundImage(): void {
	const saved = localStorage.getItem("bgImage");
	if (saved) showBackgroundImage(saved);
}

function loadImageStyles(): void {
	const savedSize = localStorage.getItem("bgImageSize") || "Cover";
	setSizing(savedSize);
	inputs.sizing.value = savedSize;
	if (savedSize === "Custom") {
		inputs.customWidth.value = localStorage.getItem("bgWidth") || "100";
		applyCustomWidth();
	}
	const savedRepeat = (localStorage.getItem("bgRepeat") || "no-repeat").toLowerCase();
	const repeat = ["no-repeat", "repeat-x", "repeat-y", "repeat"].includes(savedRepeat) ? savedRepeat : "no-repeat";
	setRepeating(repeat);
	inputs.repeating.value = repeat;
	localStorage.setItem("bgRepeat", repeat);
}

/** Put the user's own (non-preset) look back. */
export function restoreUserAppearance(): void {
	loadBackgroundColor();
	loadFont();
	loadNavColor();
	loadTextColor();
	hideBackgroundImage();
	loadBackgroundImage();
	setIconColor(inputs.icon.value);
}

/** Everything "Reset Settings" clears. */
export const SETTING_KEYS = [
	"bgColor", "textColor", "navbar", "icon", "bgImage", "bgImageSize", "bgWidth", "bgRepeat",
	"font", "preset", "fx", "timeControl", "useSpanish", "databaseSource", "scheduleSelection",
	"scheduleWeekOffset", "countdownSelection", "countdownMode", "customCountdownDate", "customCountdownLabel",
	"manualTextColor", "navbarOpacity", "countdownTextColor", "manualCountdownTextColor", "countdownBackgroundColor",
	"todoEnabled", "todoShowWeekends", "todoTextColor", "manualTodoTextColor", "todoBackgroundColor",
	"todoAccentColor", "todoWeekLayout", "settingsWindow", "countdownWindow", "todoWidgetWindow", "todoPanelWindow", "todoFullScreen",
	"timerBoxEnabled", "timerWindow", "splitScreen", "navbarSize", "navbarSide", "lockBoxes", "musicVolume", "openSettings"
];

function resetSettings(): void {
	const question = "Reset all settings? Your to-do list, uploaded CSVs, fonts and themes are kept.";
	if (!window.confirm(isSpanish() ? translate(question) : question)) return;
	for (const key of SETTING_KEYS) localStorage.removeItem(key);
	Object.keys(sessionStorage).filter(key => key.startsWith("googleData_")).forEach(key => sessionStorage.removeItem(key));
	window.location.reload();
}

/* ---------- Settings panel ---------- */

let settingsOpen = false;
let canToggle = true;

function toggleSettings(): void {
	if (!canToggle) return;
	canToggle = false;
	settingsOpen = !settingsOpen;
	if (settingsOpen) settingsMenu.style.display = "block";
	settingsMenu.classList.toggle("open", settingsOpen);
	settingsMenu.setAttribute("aria-hidden", String(!settingsOpen));
	settingsIcon.classList.toggle("settings-open", settingsOpen);
	setTimeout(() => {
		canToggle = true;
	}, 500);
}

/** Live-preview a color input while it's being changed, and save it when done. */
function bindColorInput(input: HTMLInputElement, preview: (value: string) => void, save: () => void, animated?: HTMLElement | SVGElement): void {
	input.addEventListener("focus", () => {
		if (animated) animated.style.transitionDuration = "100ms";
	});
	input.addEventListener("input", () => preview(input.value));
	const finish = () => {
		save();
		if (animated) animated.style.transitionDuration = "350ms";
	};
	input.addEventListener("change", finish);
	input.addEventListener("blur", finish);
}

export function initAppearance(): void {
	settingsIcon.addEventListener("click", toggleSettings);
	window.addEventListener("resize", () => {
		if (!settingsOpen) settingsMenu.classList.remove("open");
	});
	document.addEventListener("click", event => {
		const target = event.target as Element;
		if (!settingsOpen || settingsMenu.contains(target) || target.closest("#allsun")) return;
		toggleSettings();
	});

	bindColorInput(inputs.background, applyBackgroundColor, () => localStorage.setItem("bgColor", inputs.background.value), document.body);
	bindColorInput(inputs.text, value => {
		current.hasManualTextColor = true;
		localStorage.setItem("manualTextColor", "true");
		applyTextColor(value);
	}, () => localStorage.setItem("textColor", inputs.text.value), prompt);
	bindColorInput(inputs.navbar, value => {
		current.colorNavBar = value;
		setNavColor(value);
	}, () => localStorage.setItem("navbar", inputs.navbar.value), navbar);
	bindColorInput(inputs.icon, setIconColor, () => localStorage.setItem("icon", inputs.icon.value));
	inputs.countdownText.addEventListener("input", () => updateCountdownColor(inputs.countdownText.value, true));
	inputs.countdownBackground.addEventListener("input", () => updateCountdownBackgroundColor(inputs.countdownBackground.value));
	inputs.todoText.addEventListener("input", () => updateTodoColor(inputs.todoText.value, true));
	inputs.todoBackground.addEventListener("input", () => updateTodoBackgroundColor(inputs.todoBackground.value));
	inputs.todoAccent.addEventListener("input", () => updateTodoAccentColor(inputs.todoAccent.value));

	inputs.font.addEventListener("change", () => {
		setFontClass(inputs.font.value);
		localStorage.setItem("font", inputs.font.value);
	});

	inputs.backgroundImage.addEventListener("change", () => void uploadBackgroundImage(inputs.backgroundImage));
	inputs.sizing.addEventListener("change", () => {
		setSizing(inputs.sizing.value);
		saveImageStyles();
	});
	inputs.customWidth.addEventListener("change", () => {
		applyCustomWidth();
		saveImageStyles();
	});
	inputs.repeating.addEventListener("change", () => {
		setRepeating(inputs.repeating.value);
		saveImageStyles();
	});

	inputs.navbarOpacity.addEventListener("input", () => previewNavbarOpacity(inputs.navbarOpacity.value));
	inputs.navbarOpacity.addEventListener("change", () => setNavbarOpacity(inputs.navbarOpacity.value));

	byId("reset-settings").addEventListener("click", resetSettings);

	volumeInput.value = localStorage.getItem("musicVolume") ?? "1";
	applyVolume();
	volumeInput.addEventListener("input", applyVolume);
	volumeInput.addEventListener("change", () => localStorage.setItem("musicVolume", volumeInput.value));

	// Load saved settings.
	loadFont();
	loadNavColor();
	loadBackgroundColor();
	loadTextColor();
	loadIconColor();
	loadBackgroundImage();
	loadImageStyles();
	inputs.countdownText.value = current.hasManualCountdownTextColor
		? localStorage.getItem("countdownTextColor") || "#ffffff"
		: "#ffffff";
	if (current.hasManualCountdownTextColor) updateCountdownColor(inputs.countdownText.value);
	inputs.countdownBackground.value = savedBoxColor("countdownBackgroundColor");
	updateCountdownBackgroundColor(inputs.countdownBackground.value, false);
	inputs.todoText.value = current.hasManualTodoTextColor
		? localStorage.getItem("todoTextColor") || "#ffffff"
		: "#ffffff";
	if (current.hasManualTodoTextColor) updateTodoColor(inputs.todoText.value);
	inputs.todoBackground.value = savedBoxColor("todoBackgroundColor");
	updateTodoBackgroundColor(inputs.todoBackground.value, false);
	// Only a color the user picked is saved. Earlier defaults (orange, then gold) may have been saved automatically, so treat them as unset.
	const savedAccent = localStorage.getItem("todoAccentColor");
	const oldAccentDefaults = ["#ff7945", "#ffd166"];
	if (savedAccent && oldAccentDefaults.includes(savedAccent)) localStorage.removeItem("todoAccentColor");
	inputs.todoAccent.value = savedAccent && !oldAccentDefaults.includes(savedAccent) ? savedAccent : "#b8cbe0";
	updateTodoAccentColor(inputs.todoAccent.value, false);
	setNavbarOpacity(localStorage.getItem("navbarOpacity") || "1");
}
