/* The "Count Down to Date" box (e.g. "3 days and 4:05:06 hours / Start of Christmas Break"). */
import { byId, escapeHtml, replayAnimation } from "../core/dom.ts";
import { parseCsvBody } from "../data/csv.ts";
import { rowMatchesSelection } from "../schedule/model.ts";
import { isSpanish, localizedColumn, onLanguageChange, titleCaseSettingText } from "../ui/i18n.ts";
import { resizeAllDropdowns, resizeDropdown, updateFileInputLayout } from "../ui/settingsLayout.ts";

interface CountdownTarget {
	date: Date;
	label: string;
}

/** 0 = "D days and H:MM:SS hours", 1 = total hours "H:MM:SS". Click the countdown to switch. */
let counterMode: 0 | 1 = 0;
/** Name of the CSV countdown that's selected ("" if none or custom). */
let selectedCsvOption = "";
let millisecondMode = false;
let rows: string[][] = [];
let lastDisplayed = "";
let millisecondFrame = 0;

let counter: HTMLElement;
let countDownBox: HTMLElement;

function isCustomMode(): boolean {
	return localStorage.getItem("countdownMode") === "custom";
}

/** True when a countdown is showing (from the CSV or a saved custom date). */
export function hasActiveCountdown(): boolean {
	return (isCustomMode() && Boolean(localStorage.getItem("customCountdownDate"))) || Boolean(selectedCsvOption.trim());
}

export function setMillisecondMode(enabled: boolean): void {
	millisecondMode = enabled;
}

function getTarget(): CountdownTarget | null {
	const customDate = localStorage.getItem("customCountdownDate") ?? "";
	if (isCustomMode() && customDate) {
		const date = new Date(customDate);
		if (!Number.isNaN(date.getTime())) {
			return { date, label: localStorage.getItem("customCountdownLabel") || "Custom Countdown" };
		}
	}
	const row = rows.find(columns => columns[0]?.trim() === selectedCsvOption.trim());
	if (!row?.[3] || !row[4]) return null;
	const date = new Date(`${row[3]} ${row[4]}`);
	if (Number.isNaN(date.getTime())) return null;
	return { date, label: localizedColumn(row, 0, 5) || "Select a countdown" };
}

function getParts(milliseconds: number) {
	const totalSeconds = milliseconds / 1000;
	const totalHours = Math.floor(totalSeconds / 3600);
	const totalMinutes = Math.floor(totalSeconds / 60);
	const days = Math.floor(totalSeconds / 86400);
	return {
		days,
		totalHours,
		hours: totalHours - days * 24,
		minutes: totalMinutes - totalHours * 60,
		seconds: Math.floor(totalSeconds) - totalMinutes * 60
	};
}

const pad = (value: number, length = 2) => String(value).padStart(length, "0");

function display(html: string, label: string): void {
	const key = `${html}|${label}`;
	if (key === lastDisplayed) return;
	lastDisplayed = key;
	counter.classList.toggle("compact", label.length > 18);
	counter.classList.toggle("very-compact", label.length > 28);
	counter.innerHTML = html;
}

function stopMillisecondAnimation(): void {
	if (!millisecondFrame) return;
	cancelAnimationFrame(millisecondFrame);
	millisecondFrame = 0;
}

function animateMilliseconds(target: Date): void {
	stopMillisecondAnimation();
	const part = counter.querySelector(".countdown-milliseconds");
	if (!part) return;
	const render = () => {
		part.textContent = `.${pad(Math.max(0, target.getTime() - Date.now()) % 1000, 3)}`;
		millisecondFrame = requestAnimationFrame(render);
	};
	render();
}

/** Redraw the countdown. Called by the ticker every refresh. */
export function updateCountdown(): void {
	const active = hasActiveCountdown();
	countDownBox.style.display = active ? "" : "none";
	const target = active ? getTarget() : null;
	if (!target) {
		stopMillisecondAnimation();
		return;
	}

	const label = escapeHtml(target.label);
	const days = isSpanish() ? "días y" : "days and";
	const hoursWord = isSpanish() ? "horas" : "hours";

	if (millisecondMode) {
		const remaining = Math.max(0, target.date.getTime() - Date.now());
		const { days: d, totalHours, hours, minutes, seconds } = getParts(remaining);
		const ms = `<span class="countdown-milliseconds">.${pad(remaining % 1000, 3)}</span>`;
		const clock = counterMode === 1
			? `${totalHours}:${pad(minutes)}:${pad(seconds)}${ms}`
			: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}${ms}`;
		const text = counterMode === 1 ? `${clock} ${hoursWord}` : `${d} ${days} ${clock} ${hoursWord}`;
		display(`${text}<br>${label}`, target.label);
		animateMilliseconds(target.date);
		return;
	}

	stopMillisecondAnimation();
	const { days: d, totalHours, hours, minutes, seconds } = getParts(target.date.getTime() - Date.now());
	const text = counterMode === 1
		? `${totalHours}:${pad(minutes)}:${pad(seconds)}`
		: `${d} ${days} ${hours}:${pad(minutes)}:${pad(seconds)} ${hoursWord}`;
	display(`${text}<br>${label}`, target.label);
}

/**
 * Fill the countdown dropdown and wire up the custom countdown controls.
 * `onChange` runs whenever the selection changes (used to restart the ticker).
 */
export function initCountdown(countdownCsv: string, scheduleSelection: string, onChange: () => void): void {
	counter = byId("count-text");
	countDownBox = byId("count-down");
	rows = parseCsvBody(countdownCsv).filter(columns => rowMatchesSelection(columns, scheduleSelection));

	counter.addEventListener("click", () => {
		counterMode = counterMode === 0 ? 1 : 0;
		replayAnimation(counter, "mode-change");
		updateCountdown();
	});

	const dropdown = byId<HTMLSelectElement>("myDropdown");
	const customDate = byId<HTMLInputElement>("custom-countdown-date");
	const customLabel = byId<HTMLInputElement>("custom-countdown-label");
	const savedSelection = localStorage.getItem("countdownSelection") ?? "";
	const setCustomVisible = (visible: boolean) => {
		document.querySelectorAll<HTMLElement>(".custom-countdown-setting").forEach(element => {
			element.hidden = !visible;
		});
	};
	const changed = () => {
		resizeDropdown(dropdown);
		updateCountdown();
		onChange();
	};

	dropdown.style.boxSizing = "border-box";
	customDate.value = localStorage.getItem("customCountdownDate") ?? "";
	customLabel.value = localStorage.getItem("customCountdownLabel") ?? "";

	for (const columns of rows) {
		const value = columns[0]?.trim();
		if (!value || value === "Name") continue;
		const option = document.createElement("option");
		option.className = "optionSettings Mason";
		option.value = value;
		option.textContent = titleCaseSettingText(localizedColumn(columns, 0, 5));
		dropdown.appendChild(option);
	}
	const hasOption = (value: string) => Array.from(dropdown.options).some(option => option.value === value);

	if (isCustomMode()) {
		dropdown.value = "custom";
		selectedCsvOption = "";
	} else if (savedSelection && hasOption(savedSelection)) {
		dropdown.value = savedSelection;
		selectedCsvOption = savedSelection;
	} else if (rows.length === 1 && rows[0][0]?.trim()) {
		selectedCsvOption = rows[0][0].trim();
		dropdown.value = selectedCsvOption;
		localStorage.setItem("countdownSelection", selectedCsvOption);
	} else {
		dropdown.value = "";
		selectedCsvOption = "";
		localStorage.setItem("countdownMode", "csv");
		localStorage.setItem("countdownSelection", "");
	}
	setCustomVisible(dropdown.value === "custom");

	const onSelect = () => {
		const isCustom = dropdown.value === "custom";
		selectedCsvOption = isCustom ? "" : dropdown.value;
		localStorage.setItem("countdownMode", isCustom ? "custom" : "csv");
		localStorage.setItem("countdownSelection", dropdown.value);
		setCustomVisible(isCustom);
		changed();
	};
	dropdown.addEventListener("input", onSelect);
	dropdown.addEventListener("change", onSelect);

	byId("save-custom-countdown").addEventListener("click", () => {
		const value = customDate.value;
		if (!value || Number.isNaN(new Date(value).getTime())) return;
		localStorage.setItem("customCountdownDate", value);
		localStorage.setItem("customCountdownLabel", customLabel.value.trim() || "Custom Countdown");
		localStorage.setItem("countdownMode", "custom");
		dropdown.value = "custom";
		selectedCsvOption = "";
		setCustomVisible(true);
		changed();
	});

	byId("clear-custom-countdown").addEventListener("click", () => {
		localStorage.removeItem("customCountdownDate");
		localStorage.removeItem("customCountdownLabel");
		localStorage.setItem("countdownMode", "csv");
		const restored = savedSelection && hasOption(savedSelection) ? savedSelection : "";
		dropdown.value = restored;
		selectedCsvOption = restored;
		localStorage.setItem("countdownSelection", restored);
		setCustomVisible(false);
		changed();
	});

	onLanguageChange(() => {
		Array.from(dropdown.options).forEach(option => {
			const row = rows.find(columns => columns[0]?.trim() === option.value);
			if (row) option.textContent = titleCaseSettingText(localizedColumn(row, 0, 5));
		});
		resizeAllDropdowns();
		updateFileInputLayout();
		requestAnimationFrame(updateFileInputLayout);
	});

	resizeDropdown(dropdown);
	updateCountdown();
}

/** Let presets/CST themes switch the countdown (they set localStorage first, then call this). */
export function syncCountdownFromStorage(): void {
	const dropdown = byId<HTMLSelectElement>("myDropdown");
	const isCustom = isCustomMode();
	if (isCustom) selectedCsvOption = "";
	dropdown.value = isCustom ? "custom" : "";
	dropdown.dispatchEvent(new Event("change", { bubbles: true }));
	byId<HTMLInputElement>("custom-countdown-date").value = localStorage.getItem("customCountdownDate") ?? "";
	byId<HTMLInputElement>("custom-countdown-label").value = localStorage.getItem("customCountdownLabel") ?? "";
}
