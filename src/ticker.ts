/* Redraws the prompt and countdown on a timer that slows down when nothing is happening. */
import { getScheduleNow } from "./core/clock.ts";
import { byId } from "./core/dom.ts";
import { hasActiveCountdown, setMillisecondMode, updateCountdown } from "./countdown/countdown.ts";
import { getTodayPeriods, updatePrompt } from "./schedule/prompt.ts";

const ACTIVE_SCHEDULE_MS = 100;
const COUNTDOWN_MS = 1000;
const IDLE_MS = 5000;

let timer: number | undefined;

function refreshInterval(): number {
	const countdown = hasActiveCountdown();
	const periods = getTodayPeriods();
	if (periods.length === 0) return countdown ? COUNTDOWN_MS : IDLE_MS;

	const lastEnd = Math.max(...periods.map(period => period.end));
	const now = getScheduleNow();
	const scheduleInterval = now.getHours() * 60 + now.getMinutes() >= lastEnd ? IDLE_MS : ACTIVE_SCHEDULE_MS;
	return countdown ? Math.min(scheduleInterval, COUNTDOWN_MS) : scheduleInterval;
}

function tick(): void {
	try {
		updatePrompt();
		updateCountdown();
	} catch (error) {
		byId("sub-console").textContent = String(error);
		console.error(error);
	}
	timer = window.setTimeout(tick, refreshInterval());
}

/** Redraw now and restart the timer (e.g. after a setting changes). */
export function restartTicker(): void {
	if (timer !== undefined) clearTimeout(timer);
	tick();
}

export function initTicker(): void {
	const milliseconds = byId<HTMLInputElement>("countdown-milliseconds");
	milliseconds.checked = localStorage.getItem("timeControl") === "2"; // "1" is off
	setMillisecondMode(milliseconds.checked);
	milliseconds.addEventListener("change", () => {
		localStorage.setItem("timeControl", milliseconds.checked ? "2" : "1");
		setMillisecondMode(milliseconds.checked);
		restartTicker();
	});
	restartTicker();
}
