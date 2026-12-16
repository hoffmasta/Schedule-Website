/* Redraws the prompt and countdown on a timer that slows down when nothing is happening. */
import { getScheduleNow } from "./core/clock.ts";
import { byId } from "./core/dom.ts";
import { hasActiveCountdown, setMillisecondMode, updateCountdown } from "./countdown/countdown.ts";
import { getTodayPeriods, updatePrompt } from "./schedule/prompt.ts";

const ACTIVE_SCHEDULE_MS = 100;
const COUNTDOWN_MS = 1000;
const IDLE_MS = 5000;

/** 1 = Classic, 2 = Milliseconds (shows milliseconds in the date countdown). */
type TimeControlMode = 1 | 2;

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
	const select = byId<HTMLSelectElement>("timeControls");
	let mode: TimeControlMode = localStorage.getItem("timeControl") === "2" ? 2 : 1;
	const apply = () => {
		setMillisecondMode(mode === 2);
		select.value = mode === 2 ? "Milliseconds" : "Classic";
	};
	apply();
	select.addEventListener("change", () => {
		mode = select.value === "Milliseconds" ? 2 : 1;
		localStorage.setItem("timeControl", String(mode));
		apply();
		restartTicker();
	});
	restartTicker();
}
