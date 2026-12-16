/* Applying presets, starting their effects, and the Custom FX setting. */
import { byId } from "../core/dom.ts";
import { syncCountdownFromStorage } from "../countdown/countdown.ts";
import {
	applyCustomWidth, current, hideBackgroundImage, inputs, restoreUserAppearance, saveColors, saveImageStyles,
	setFontClass, setIconColor, setNavColor, setNavbarOpacity, setPromptColor, setRepeating, setSettingsTextColor,
	setSizing, showBackgroundImage, updateCountdownBackgroundColor, updateCountdownColor, updateTodoBackgroundColor,
	updateTodoAccentColor, updateTodoColor
} from "./appearance.ts";
import { goatEdit, massive, playBackgroundVideo, playLoopingAudio, snowfall, stopBackgroundVideo, tales, type StopEffect } from "./effects.ts";
import { isModeOn } from "./mediaConfig.ts";
import { presets } from "./presets.ts";

const presetSelect = byId<HTMLSelectElement>("presets");
const fxSelect = byId<HTMLSelectElement>("fx");
const settingsMenu = byId("settingsMenu");

/** Presets (and FX names) that also start music, a video or an animation. */
const specialThemes: Record<string, () => StopEffect> = {
	"Christmas": () => snowfall(() => playLoopingAudio("Music/18-AudioTrack1.wav")),
	"Cranberry": () => playBackgroundVideo("Videos/cranberry.mp4"),
	"Daniella": () => snowfall(() => playLoopingAudio("Music/nuts.mp3")),
	"Halloween": () => playLoopingAudio("Music/Skeletons.mp3"),
	"Thanksgiving": () => playBackgroundVideo("Videos/charlie brown.mp4"),
	"Tales": () => tales(applyPreset),
	"Paige": () => playLoopingAudio("Music/monke.mp3"),
	"KneeSurgery": () => playLoopingAudio("Music/surgery.mp3"),
	"Subnautica": () => playLoopingAudio("Music/subnautica.mp3"),
	"Massive": massive,
	"Skibidi": () => playLoopingAudio("Music/skibidi.mp3"),
	"ThickOfIt": () => playLoopingAudio("Music/thick_of_it.mp3"),
	"JordanN": () => playLoopingAudio("Music/jordan.mp3"),
	"Goat Edit": goatEdit,
	"EthanRe": () => playBackgroundVideo("Backgrounds/EthanRe.mp4"),
	"WRX-STI": () => playBackgroundVideo("Backgrounds/racing.mp4"),
	"Moto": () => playBackgroundVideo("Backgrounds/moto.mp4")
};

/* Browsers block audio until the user interacts, so effects wait for the first click. */
let hasClicked = false;
document.addEventListener("click", () => {
	hasClicked = true;
});
function firstClick(): Promise<void> {
	if (hasClicked) return Promise.resolve();
	return new Promise(resolve => document.addEventListener("click", () => resolve(), { once: true }));
}

let stopSpecial: StopEffect | null = null;
let presetStartToken = 0;
let fxStartToken = 0;
let selectedPreset = 0;

function stopCurrentEffect(): void {
	stopSpecial?.();
	stopSpecial = null;
}

async function startPresetEffect(name: string): Promise<void> {
	const token = ++presetStartToken;
	stopCurrentEffect();
	stopBackgroundVideo();
	const start = isModeOn(name) ? specialThemes[name] : undefined;
	if (!start) return;
	await firstClick();
	if (token !== presetStartToken) return;
	stopSpecial = start();
}

async function changeFX(): Promise<void> {
	const fx = fxSelect.value;
	const token = ++fxStartToken;
	localStorage.setItem("fx", fx);
	stopCurrentEffect();
	const start = isModeOn(fx) ? specialThemes[fx] : undefined;
	if (!start) return;
	await firstClick();
	if (token !== fxStartToken || fxSelect.value !== fx || fx === "None") return;
	stopSpecial = start();
}

/** Apply a preset's look (no music/video; see usePreset). */
export function applyPreset(name: string): void {
	const preset = presets[name];
	if (!preset) return;

	saveColors();
	hideBackgroundImage();
	setNavColor(preset.nb);
	settingsMenu.style.backgroundColor = preset.bg ?? "";
	document.body.style.backgroundColor = preset.bg ?? "";
	setIconColor(preset.ic || "white");
	if ("bi" in preset) {
		if (preset.bi) {
			showBackgroundImage(preset.bi);
			localStorage.setItem("bgImage", preset.bi);
		} else {
			hideBackgroundImage();
			localStorage.setItem("bgImage", "");
		}
	}
	current.colorBG = preset.bg ?? "";
	setPromptColor(preset.fc);
	setFontClass(preset.fn ?? "");

	if (preset.ss && preset.ss !== "custom") {
		setSizing(preset.ss);
		inputs.sizing.value = preset.ss.replace(/^./, character => character.toUpperCase());
	} else if (preset.ss === "custom") {
		inputs.sizing.value = "Custom";
		inputs.customWidth.value = String(preset.cw ?? 100);
		applyCustomWidth();
		saveImageStyles();
	}
	if (preset.rs) {
		setRepeating(preset.rs);
		inputs.repeating.value = preset.rs;
	}
	if (preset.ctc) {
		inputs.countdownText.value = preset.ctc;
		updateCountdownColor(preset.ctc);
	}
	if (preset.cbc) {
		inputs.countdownBackground.value = preset.cbc;
		updateCountdownBackgroundColor(preset.cbc);
	}
	if (preset.ttc) {
		inputs.todoText.value = preset.ttc;
		updateTodoColor(preset.ttc);
	}
	if (preset.tbc) {
		inputs.todoBackground.value = preset.tbc;
		updateTodoBackgroundColor(preset.tbc);
	}
	if (preset.tac) {
		inputs.todoAccent.value = preset.tac;
		updateTodoAccentColor(preset.tac);
	}
	if (preset.no !== undefined) setNavbarOpacity(preset.no);
	if (preset.fx) {
		fxSelect.value = preset.fx;
		void changeFX();
	}
	if ("cdm" in preset) {
		localStorage.setItem("countdownMode", preset.cdm === "custom" ? "custom" : "csv");
		if (preset.cdd) localStorage.setItem("customCountdownDate", preset.cdd);
		else localStorage.removeItem("customCountdownDate");
		if (preset.cdl) localStorage.setItem("customCountdownLabel", preset.cdl);
		else localStorage.removeItem("customCountdownLabel");
		syncCountdownFromStorage();
	}
	setSettingsTextColor(preset.bg ?? "");
}

/** Switch to a preset: its look plus any music/video/animation. */
export function usePreset(name: string): void {
	if (!(name in presets)) return;
	try {
		selectedPreset = Object.keys(presets).indexOf(name);
		presetSelect.value = name;
		if (name === "None") restoreUserAppearance();
		void startPresetEffect(name);
		applyPreset(name);
	} catch (error) {
		byId("sub-console").textContent = String(error);
	}
}

/** Add an imported theme to the Presets dropdown. */
export function addPresetOption(name: string): void {
	if (Array.from(presetSelect.options).some(option => option.value === name)) return;
	const option = document.createElement("option");
	option.className = "optionSettings Mason";
	option.textContent = name;
	presetSelect.appendChild(option);
}

/** Take out the presets and FX that MediaConfig.csv turns off. */
function removeBlockedModes(): void {
	const saved = localStorage.getItem("preset") ?? "";
	const preset = presets[saved];
	if (!isModeOn(saved) && preset) {
		localStorage.setItem("preset", "None");
		// Presets save their picture as the background, so it would stay behind.
		if (preset.bi && localStorage.getItem("bgImage") === preset.bi) {
			localStorage.setItem("bgImage", "");
			hideBackgroundImage();
		}
	}
	for (const name of Object.keys(presets)) if (!isModeOn(name)) delete presets[name];
	for (const select of [presetSelect, fxSelect]) {
		for (const option of Array.from(select.options)) if (!isModeOn(option.value)) option.remove();
	}
}

export function initPresets(): void {
	removeBlockedModes();
	presetSelect.addEventListener("change", () => {
		const name = presetSelect.value;
		localStorage.setItem("preset", name);
		if (name === "None") setNavbarOpacity(1);
		usePreset(name);
	});
	fxSelect.addEventListener("change", () => void changeFX());

	const savedPreset = localStorage.getItem("preset");
	if (savedPreset && presets[savedPreset]) {
		presetSelect.value = savedPreset;
		applyPreset(savedPreset);
	}

	const savedFX = localStorage.getItem("fx");
	if (savedFX && Array.from(fxSelect.options).some(option => option.value === savedFX)) {
		fxSelect.value = savedFX;
		if (savedFX !== "None") document.addEventListener("click", () => void changeFX(), { once: true });
	}

	// Ctrl+M / Ctrl+Shift+M: next / previous preset.
	document.addEventListener("keydown", event => {
		if (event.key.toUpperCase() !== "M" || !event.ctrlKey) return;
		const names = Object.keys(presets);
		selectedPreset = (selectedPreset + (event.shiftKey ? -1 : 1) + names.length) % names.length;
		usePreset(names[selectedPreset]);
	});

	// Hold A, S, D, F (in that order) for the Christmas preset.
	let heldKeys = "";
	document.addEventListener("keydown", event => {
		if (event.repeat) return;
		heldKeys += event.key.toUpperCase();
		if (heldKeys === "ASDF") {
			usePreset("Christmas");
			heldKeys = "";
		}
	});
	document.addEventListener("keyup", () => {
		heldKeys = "";
	});
}
