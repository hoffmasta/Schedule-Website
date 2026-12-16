/* The big "You have 12:34 until 3rd period ends" text in the middle of the page. */
import { getScheduleNow } from "../core/clock.ts";
import { byId } from "../core/dom.ts";
import { isSpanish } from "../ui/i18n.ts";
import { dateKey, periodLabel, toMinutes, type DaySchedule, type PeriodTextMaps, type ScheduleCalendar } from "./model.ts";

const endPrompts: [string, string, string][] = [
	["School's out, it's time to", "celebrate!", "No more homework, isn't that great?"],
	["Done with classes, it's", "time to shine!", "Enjoy the free time."],
	["School's over, it's", "party time!", "Celebrate the day's uphill climb."],
	["Out of school, now it's", "chillaxing!", "No more textbooks, it's relaxing."],
	["No more lectures, it's", "fun o'clock!", "Enjoy the freedom around the block."],
	["School's out, it's", "time to roam!", "No more classrooms, head home."],
	["School's out, time to", "laugh and play!", "Leave the stress far, far away."],
	["School's out, it's time to", "celebrate!", "No more school, that's pretty great."],
	["Done with school, it's", "time to unwind!", "Relax and leave your stress behind."],
	["School's over, it's", "party time!", "Celebrate the day, it's all prime."],
	["Out of school, now it's", "chill and cheer!", "No more textbooks, the coast is clear."],
	["No more lectures, it's", "fun o'clock!", "Enjoy the evening, let your laughter rock."],
	["School's out, it's", "time to thrive!", "No more classes, embrace the vibe."]
];
const spanishEndPrompts: [string, string, string][] = [
	["Escuela está acaba, es la hora para", "Celebrar!", "No más terea. Está bien?"]
];
const nothingPrompts = ["Nothing to See Here", "No Classes Right Now", "Enjoy your Free Time"];
const spanishNothingPrompts = ["No hay nada que ver aquí", "No hay clases ahora", "Disfruta tu tiempo libre"];

/** Old one-off dates kept from the original site; nothing reads them right now. */
export const plcDates = ["9/25/2024", "11/13/2024", "1/22/2025", "2/5/2025", "3/12/2025", "4/9/2025"];
export const spiritWeekDates = ["9/18", "9/19", "9/20", "9/21", "9/22"];

const END_PROMPT_ROTATE_MS = 5000;
const OUTSIDE_WINDOW_MINUTES = 60;

interface Period {
	code: string;
	/** Minutes since midnight. */
	start: number;
	end: number;
	/**
	 * Boundaries the countdown can stop at. Only times written as exactly HH:MM count; a time with
	 * seconds (e.g. 08:15:01) is skipped on purpose so the schedule can hide a boundary from the
	 * countdown, like "1st period starts" right when Zero Hour ends.
	 */
	startStop: number | null;
	endStop: number | null;
}

let calendar: ScheduleCalendar;
let periodTextMaps: PeriodTextMaps;
let promptElement: HTMLElement;

let loadedDayKey = "";
let todaySchedule: DaySchedule | undefined;
let periods: Period[] = [];

let nothingPromptIndex: number | null = null;
let wasOutsideScheduleWindow = false;
let lastEndPromptUpdate = 0;
/** Minutes added to the clock by the hidden keyboard shortcut. */
let adjustMinutes = 0;

const stopMinute = (time: string) => (/^\d{2}:\d{2}$/.test(time) ? toMinutes(time) : null);

function loadDay(now: Date): void {
	const key = dateKey(now);
	if (key === loadedDayKey) return;
	loadedDayKey = key;
	todaySchedule = calendar.scheduleForDate(now);
	periods = Object.entries(todaySchedule ?? {}).map(([code, range]) => {
		const [start, end] = range.split("-");
		return { code, start: toMinutes(start), end: toMinutes(end), startStop: stopMinute(start), endStop: stopMinute(end) };
	});
}

/** Today's periods as [start, end] minutes, for the refresh-rate logic. */
export function getTodayPeriods(): { start: number; end: number }[] {
	loadDay(getScheduleNow());
	return periods;
}

/** Set the three parts of the prompt: text before, the big middle text, and text after. */
export function showPrompt(before: string, middle: string, after: string): void {
	const dayType = calendar.specialDayType(getScheduleNow(), isSpanish());
	const displayedAfter = periods.length > 0 && dayType ? `${after} (${dayType})` : after;
	// Not innerText: that reads as "" while the page is still hidden, which left "Loading..." up when there's no school.
	if (promptElement.textContent !== middle) promptElement.textContent = middle;
	if (promptElement.dataset.before !== before) promptElement.dataset.before = before;
	if (promptElement.dataset.after !== displayedAfter) promptElement.dataset.after = displayedAfter;
}

function periodName(code: string): string {
	return periodLabel(periodTextMaps, code, isSpanish());
}

function nextSchoolDateText(): string {
	const now = getScheduleNow();
	const candidate = new Date(now);
	for (let daysAhead = 0; daysAhead < 366; daysAhead += 1) {
		const schedule = calendar.scheduleForDate(candidate);
		if (schedule && Object.keys(schedule).length > 0) {
			const firstStart = Math.min(...Object.values(schedule).map(range => toMinutes(range.split("-")[0])));
			if (daysAhead > 0 || now.getHours() * 60 + now.getMinutes() < firstStart) {
				return candidate.toLocaleDateString(isSpanish() ? "es" : undefined, { weekday: "long", month: "long", day: "numeric" });
			}
		}
		candidate.setDate(candidate.getDate() + 1);
	}
	return "the next school day";
}

function showNothingPrompt(): void {
	const backText = isSpanish()
		? `La escuela volverá el ${nextSchoolDateText()}`
		: `School will be back on ${nextSchoolDateText()}`;
	const dayType = calendar.specialDayType(getScheduleNow(), isSpanish());
	if (dayType) {
		showPrompt(dayType, "", backText);
		return;
	}
	nothingPromptIndex ??= Math.floor(Math.random() * nothingPrompts.length);
	showPrompt((isSpanish() ? spanishNothingPrompts : nothingPrompts)[nothingPromptIndex], "", backText);
}

function isOutsideScheduleWindow(now: Date): boolean {
	if (periods.length === 0) return true;
	const firstStart = Math.min(...periods.map(period => period.start));
	const lastEnd = Math.max(...periods.map(period => period.end));
	const nowMinutes = now.getHours() * 60 + now.getMinutes();
	return nowMinutes <= firstStart - OUTSIDE_WINDOW_MINUTES || nowMinutes >= lastEnd + OUTSIDE_WINDOW_MINUTES;
}

/** "MM:SS" or "H:MM:SS" left until `minutesAhead` whole minutes from the start of this minute. */
function remainingTimeText(minutesAhead: number, now: Date): string {
	const totalSeconds = minutesAhead * 60 - now.getSeconds();
	const hours = Math.floor(totalSeconds / 3600);
	const minutes = Math.floor((totalSeconds % 3600) / 60);
	const seconds = totalSeconds % 60;
	return `${hours ? `${hours}:` : ""}${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function showEndOfDayPrompt(): void {
	if (Date.now() - lastEndPromptUpdate < END_PROMPT_ROTATE_MS) return;
	lastEndPromptUpdate = Date.now();
	const prompts = isSpanish() ? spanishEndPrompts : endPrompts;
	showPrompt(...prompts[Math.floor(Math.random() * prompts.length)]);
}

/** Recalculate and redraw the prompt. Called by the ticker. */
export function updatePrompt(): void {
	const now = getScheduleNow();
	loadDay(now);

	if (!todaySchedule) {
		showNothingPrompt();
		document.title = "Schedule";
		return;
	}
	if (isOutsideScheduleWindow(now)) {
		if (!wasOutsideScheduleWindow) {
			showNothingPrompt();
			wasOutsideScheduleWindow = true;
		}
		document.title = "Schedule";
		return;
	}
	wasOutsideScheduleWindow = false;
	nothingPromptIndex = null;

	// Step forward a minute at a time until we hit the next period start or end.
	const nowMinutes = now.getHours() * 60 + now.getMinutes() + adjustMinutes;
	for (let minutesAhead = 1; minutesAhead <= 1000; minutesAhead += 1) {
		const target = nowMinutes + minutesAhead;
		for (const period of periods) {
			const isStart = period.startStop === target;
			if (!isStart && period.endStop !== target) continue;
			const time = remainingTimeText(minutesAhead, now);
			const name = periodName(period.code);
			if (isSpanish()) showPrompt("Tienes", time, `hasta ${name} ${isStart ? "empieza" : "acaba"}`);
			else showPrompt("You have", time, `until ${name} ${isStart ? "starts" : "ends"}`);
			document.title = time;
			return;
		}
		if ((minutesAhead + 1) / 60 + now.getHours() > 24) {
			showEndOfDayPrompt();
			document.title = "Schedule";
			return;
		}
	}
}

/** Forget cached text so a language switch redraws right away. */
export function resetPromptText(): void {
	nothingPromptIndex = null;
	wasOutsideScheduleWindow = false;
}

export function initPrompt(scheduleCalendar: ScheduleCalendar, periodText: PeriodTextMaps): void {
	calendar = scheduleCalendar;
	periodTextMaps = periodText;
	promptElement = byId("prompt");

	// Hidden shortcut (kept obscured like the original) that shifts the clock by some minutes.
	let pressedKeys = "";
	window.addEventListener("keydown", event => {
		pressedKeys += event.key;
	});
	window.addEventListener("keyup", () => {
		if (pressedKeys === atob("YTtzbGRrZmo=")) {
			const answer = window.prompt(atob("SG93IG1hbnkgbWludXRlcyB3b3VsZCB5b3UgbGlrZSB0byBhZGp1c3QgdGhlIHRpbWUgYnk/"));
			const input = parseInt(answer ?? "", 10);
			if (!Number.isNaN(input)) adjustMinutes = input;
		}
		pressedKeys = "";
	});

	const input = byId("input");
	input.addEventListener("keydown", event => {
		if (event.code === "Backspace") input.innerHTML = "";
		if (event.code === "Enter") event.preventDefault();
	});
}
