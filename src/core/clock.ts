/*
 * The schedule's idea of "now", with an optional debug clock.
 *
 * Debug clock (only with `npm run dev` on localhost):
 *   ?debugSchedule=1&testTime=2026-11-23T09:59:50   start the clock at that time
 *   ?debugSchedule=1&testTime=2026-09-08T08:00&nextClass=0   jump to just before the Nth class that day
 */
import type { DaySchedule } from "../schedule/model.ts";
import { toMinutes } from "../schedule/model.ts";

const scheduleTestingEnabled = import.meta.env.DEV;

let testDate: Date | null = null;
let testStartedAt = 0;

export function setScheduleTestDate(date: Date): void {
	testDate = new Date(date);
	testStartedAt = Date.now();
}

export function getScheduleNow(): Date {
	if (!testDate) return new Date();
	return new Date(testDate.getTime() + Date.now() - testStartedAt);
}

function debugParams(): URLSearchParams | null {
	const params = new URLSearchParams(window.location.search);
	const isLocal = ["localhost", "127.0.0.1"].includes(window.location.hostname);
	return scheduleTestingEnabled && isLocal && params.get("debugSchedule") === "1" ? params : null;
}

export function initTestClock(): void {
	const testTime = debugParams()?.get("testTime");
	if (!testTime) return;
	const parsed = new Date(testTime.replace(/(T| )\d{2}:\d{2}$/, "$&:00"));
	if (Number.isNaN(parsed.getTime())) {
		console.warn("Invalid testTime. Use a value like 2026-11-23T09:59:50.");
		return;
	}
	setScheduleTestDate(parsed);
	console.log("Using advancing schedule test time:", parsed);
}

/** Handle ?nextClass=N: move the debug clock to one minute before the Nth class of the day. */
export function applyNextClassJump(scheduleForDate: (date: Date) => DaySchedule | undefined): void {
	const classParam = debugParams()?.get("nextClass");
	if (classParam == null) return;
	const classIndex = Number(classParam);
	if (!Number.isInteger(classIndex) || classIndex < 0) return;

	const now = getScheduleNow();
	const schedule = scheduleForDate(now);
	if (!schedule || Object.keys(schedule).length === 0) {
		console.warn("There is no schedule for this date.");
		return;
	}
	const starts = Object.values(schedule).map(value => toMinutes(value.split("-")[0])).sort((a, b) => a - b);
	const start = starts[classIndex];
	if (start === undefined) {
		console.warn("That nextClass index is not scheduled today.");
		return;
	}
	const target = Math.max(0, start - 1);
	const nextClassTime = new Date(now);
	nextClassTime.setHours(Math.floor(target / 60), target % 60, 0, 0);
	setScheduleTestDate(nextClassTime);
	console.log("Showing next class at:", nextClassTime);
}
