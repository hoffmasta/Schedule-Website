/*
 * Pure schedule logic: parsing the CSV data and answering "what is the schedule on this date?".
 * Nothing in this file touches the DOM or localStorage, so it can run in Node (see tools/).
 */
import { parseCsv, parseCsvBody } from "../data/csv.ts";

/** Period code -> "HH:MM-HH:MM" */
export type DaySchedule = Record<string, string>;

export interface DayGroups {
	/** Monday, Tuesday and Thursday */
	mtth: DaySchedule;
	w: DaySchedule;
	f: DaySchedule;
}

export interface MainSchedule extends DayGroups {
	/** Rotating weeks (from the optional "Week" column), keyed by normalized week code, e.g. "1", "2", "a". */
	weeks: Record<string, DayGroups>;
}

export interface SpecialDays {
	/** Date key (M/D/YYYY) -> schedule for that day. An empty object means no classes. */
	schedules: Record<string, DaySchedule>;
	dayTypes: Record<string, string>;
	dayTypesSpanish: Record<string, string>;
	/** Dates marked "Normal" that keep the regular schedule. Dates with their own periods are never in here. */
	normalDates: Record<string, true>;
}

export interface PeriodTextMaps {
	english: Record<string, string>;
	spanish: Record<string, string>;
}

export interface CustomSpecialDay {
	/** yyyy-mm-dd, from an <input type="date"> */
	date: string;
	name: string;
}

export type IssueReporter = (message: string, detail?: string) => void;

const emptyGroups = (): DayGroups => ({ mtth: {}, w: {}, f: {} });

export function dateKey(date: Date): string {
	return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
}

/** Minutes since midnight for "HH:MM" or "HH:MM:SS". */
export function toMinutes(time: string): number {
	const [hours, minutes] = time.split(":").map(Number);
	return hours * 60 + minutes;
}

/* ---------- Campus / grade filtering ---------- */

export function getCsvCampusAndGrade(columns: string[]): { campus: string; grade: string } {
	if (!Array.isArray(columns) || columns.length === 0) return { campus: "", grade: "" };

	const first = (columns[0] ?? "").trim();
	const second = (columns[1] ?? "").trim();
	const third = (columns[2] ?? "").trim();

	if (!first && !second && !third) return { campus: "", grade: "" };
	if (["Name", "Campus"].includes(first)) return { campus: second, grade: third };
	if (["Name", "Campus"].includes(second)) return { campus: third, grade: "" };

	const secondLooksLikeGradeGroup = /school|grade|middle|elementary|junior|senior|freshman|sophomore/i.test(second);
	if (secondLooksLikeGradeGroup) return { campus: first, grade: second };

	return { campus: second, grade: third };
}

/** `selection` is "Campus - Grade", "Campus", or "" for everything. */
export function rowMatchesSelection(columns: string[], selection: string): boolean {
	if (!Array.isArray(columns) || columns.length < 3) return true;
	if (!selection) return true;

	const { campus, grade } = getCsvCampusAndGrade(columns);
	const [selectedCampus, selectedGrade = ""] = selection.includes(" - ")
		? selection.split(" - ").map(part => part.trim())
		: [selection];

	if (selectedCampus && campus && selectedCampus !== campus) return false;
	if (selectedGrade && grade && selectedGrade !== grade) return false;
	return true;
}

/** All "Campus - Grade" (or "Campus") values found in the given CSV texts, sorted. */
export function collectScheduleSelections(csvTexts: string[]): string[] {
	const options = new Set<string>();
	for (const text of csvTexts) {
		for (const columns of parseCsvBody(text)) {
			if (!columns.length || columns[0] === "Name" || columns[0] === "Campus") continue;
			const { campus, grade } = getCsvCampusAndGrade(columns);
			if (campus && grade) options.add(`${campus} - ${grade}`);
			else if (campus) options.add(campus);
		}
	}
	return [...options].sort();
}

/* ---------- Main schedule ---------- */

export function normalizeScheduleTime(value: string | undefined): string {
	if (typeof value !== "string" || !/^\d{1,2}:\d{1,2}(:\d{1,2})?$/.test(value.trim())) {
		throw new Error(`Invalid schedule time: ${value ?? "missing value"}`);
	}
	const parts = value.trim().split(":");
	const hour = parts[0].padStart(2, "0");
	const minute = parts[1].padStart(2, "0");
	if (parts.length < 3) return `${hour}:${minute}`;
	return `${hour}:${minute}:${parts[2].padStart(2, "0")}`;
}

export function normalizeWeekCode(value: string | undefined): string {
	if (typeof value !== "string") return "";
	const trimmed = value.trim();
	if (!trimmed) return "";
	const lowered = trimmed.toLowerCase();
	if (lowered === "week") return "";
	if (/^week\s*[a-z]$/i.test(trimmed)) return trimmed.split(/\s+/).pop()!.toLowerCase();
	if (/^week\s*\d+$/i.test(trimmed)) return String(Number(trimmed.match(/\d+/)![0]));
	if (/^[a-z]$/i.test(trimmed)) return trimmed.toLowerCase();
	if (/^\d+$/.test(trimmed)) return String(Number(trimmed));
	return lowered;
}

interface ScheduleRowColumns {
	days: string;
	week: string;
	period: string;
	start: string;
	end: string;
}

export function getScheduleDayColumns(columns: string[], hasWeekColumn = false): ScheduleRowColumns {
	const at = (index: number) => columns[index] ?? "";
	if (!Array.isArray(columns) || columns.length === 0) return { days: "", week: "", period: "", start: "", end: "" };

	const hasNameColumn = columns.length >= 7;
	const withoutWeek = (): ScheduleRowColumns => ({
		days: at(hasNameColumn ? 3 : 2),
		week: "",
		period: at(hasNameColumn ? 4 : 3),
		start: at(hasNameColumn ? 5 : 4),
		end: at(hasNameColumn ? 6 : 5)
	});
	if (!hasWeekColumn) return withoutWeek();

	const weekAtIndex3 = normalizeWeekCode(at(3));
	const weekAtIndex4 = normalizeWeekCode(at(4));
	if (weekAtIndex3 && columns.length >= 7) {
		return { days: at(2), week: weekAtIndex3, period: at(4), start: at(5), end: at(6) };
	}
	if (weekAtIndex4 && columns.length >= 8) {
		return { days: at(3), week: weekAtIndex4, period: at(5), start: at(6), end: at(7) };
	}
	return withoutWeek();
}

function assignToDayGroup(groups: DayGroups, dayList: string[], period: string, time: string): void {
	if (["M", "T", "Th"].every(day => dayList.includes(day))) groups.mtth[period] = time;
	if (dayList.includes("W")) groups.w[period] = time;
	if (dayList.includes("F")) groups.f[period] = time;
}

const weekNumber = (key: string, fallback: string) =>
	Number.parseInt((String(key).match(/\d+/) ?? [fallback])[0], 10) || Number(fallback);

export function parseMainSchedule(csvText: string, selection: string, onIssue?: IssueReporter): MainSchedule {
	const schedule: MainSchedule = { ...emptyGroups(), weeks: {} };
	const allWeeks = emptyGroups();
	const weekRows: Record<string, DayGroups> = {};
	let hasWeekSpecificRows = false;

	const [header = [], ...body] = parseCsv(csvText);
	const hasWeekColumn = header.some(value => value.toLowerCase() === "week");
	const rows = body.filter(columns => rowMatchesSelection(columns, selection));

	for (const columns of rows) {
		const { days, week, period, start, end } = getScheduleDayColumns(columns, hasWeekColumn);
		if (!days || !period || !start || !end || period === "Hour/Period") continue;

		let time: string;
		try {
			time = `${normalizeScheduleTime(start)}-${normalizeScheduleTime(end)}`;
		} catch (error) {
			onIssue?.("Schedule issue: a class with an invalid time was skipped.", (error as Error).message);
			continue;
		}
		const dayList = days.split(",").map(day => day.trim());

		if (week && week !== "all") {
			hasWeekSpecificRows = true;
			weekRows[week] ??= emptyGroups();
			assignToDayGroup(weekRows[week], dayList, period, time);
			continue;
		}
		assignToDayGroup(allWeeks, dayList, period, time);
		assignToDayGroup(schedule, dayList, period, time);
	}

	if (hasWeekSpecificRows) {
		// Fill gaps so "Week 1" and "Week 3" rows also create an (all-weeks only) "Week 2".
		const numericKeys = Object.keys(weekRows).filter(key => /^\d+$/.test(key)).map(Number);
		const maxWeek = numericKeys.length ? Math.max(...numericKeys) : 0;
		for (let week = 1; week <= maxWeek; week += 1) weekRows[String(week)] ??= emptyGroups();

		const orderedKeys = Object.keys(weekRows).sort((a, b) => weekNumber(a, "1") - weekNumber(b, "1"));
		for (const key of orderedKeys) {
			schedule.weeks[key] = {
				mtth: { ...allWeeks.mtth, ...weekRows[key].mtth },
				w: { ...allWeeks.w, ...weekRows[key].w },
				f: { ...allWeeks.f, ...weekRows[key].f }
			};
		}
		const first = schedule.weeks[orderedKeys[0]];
		schedule.mtth = { ...(first?.mtth ?? {}) };
		schedule.w = { ...(first?.w ?? {}) };
		schedule.f = { ...(first?.f ?? {}) };
	}

	return schedule;
}

/* ---------- Period names ---------- */

export function parsePeriodText(csvText: string): PeriodTextMaps {
	const maps: PeriodTextMaps = { english: {}, spanish: {} };
	for (const [code, text, spanishText] of parseCsvBody(csvText)) {
		if (!code || !text || code === "Code") continue;
		maps.english[code.toUpperCase()] = text;
		maps.spanish[code.toUpperCase()] = (spanishText || text).replace(/^spanish:\s*/i, "");
	}
	return maps;
}

/**
 * A period can be a class number plus a note, written "7 + Spanish 3" in the schedule data
 * (e.g. a final exam block shared with another class). It still counts as period 7.
 */
export function splitPeriodCode(period: string): { code: string; extra: string } {
	const match = period.trim().match(/^(\d+)\s*\+\s*(.+)$/);
	return match ? { code: match[1], extra: match[2].trim() } : { code: period.trim(), extra: "" };
}

/** Display name for a period code, e.g. "3" -> "3rd period", "7 + Spanish 3" -> "7th period and Spanish 3". */
export function periodLabel(maps: PeriodTextMaps, period: string, spanish: boolean): string {
	const { code, extra } = splitPeriodCode(period);
	const map = spanish ? maps.spanish : maps.english;
	// Unknown numbers get a generic name; other names (like "Make Up Exams") are shown as written.
	const fallback = /^\d+$/.test(code) ? (spanish ? `${code}º periodo` : `${code}th period`) : code;
	const label = map[code.toUpperCase()] || fallback;
	return extra ? `${label} ${spanish ? "y" : "and"} ${extra}` : label;
}

/* ---------- Special days ---------- */

/** "09/18/2026, 10/16/2026" or "12/21/2026 - 01/01/2027" -> date keys */
export function expandScheduleDates(value: string): string[] {
	const dates: string[] = [];
	for (const dateValue of value.split(",")) {
		const range = dateValue.trim().split("-");
		if (range.length > 2) continue;

		const startDate = new Date(`${range[0].trim()} 00:00:00`);
		if (Number.isNaN(startDate.getTime())) continue;
		const endDate = range.length === 2 ? new Date(`${range[1].trim()} 00:00:00`) : new Date(startDate);
		if (Number.isNaN(endDate.getTime()) || startDate > endDate) continue;

		for (const date = new Date(startDate); date <= endDate; date.setDate(date.getDate() + 1)) {
			dates.push(dateKey(date));
		}
	}
	return dates;
}

export function parseSpecialDays(
	csvText: string,
	selection: string,
	customDay: CustomSpecialDay | null,
	onIssue?: IssueReporter
): SpecialDays {
	const special: SpecialDays = { schedules: {}, dayTypes: {}, dayTypesSpanish: {}, normalDates: {} };
	const rows = parseCsvBody(csvText).filter(columns => rowMatchesSelection(columns, selection));

	for (const columns of rows) {
		const [name, , , dates, period, start, end, spanishName] = columns;
		if (!dates || name === "Name") continue;

		for (const key of expandScheduleDates(dates)) {
			if (name) {
				special.dayTypes[key] = name;
				special.dayTypesSpanish[key] = spanishName || name;
				special.schedules[key] ??= {};
			}
			if (period && ["normal", "normal schedule"].includes(period.trim().toLowerCase())) {
				special.normalDates[key] = true;
				continue;
			}
			if (!period || !start || !end) continue;
			let time: string;
			try {
				time = `${normalizeScheduleTime(start)}-${normalizeScheduleTime(end)}`;
			} catch (error) {
				onIssue?.("Schedule issue: a special day with an invalid time was skipped.", (error as Error).message);
				continue;
			}
			special.schedules[key] ??= {};
			special.schedules[key][period] = time;
		}
	}

	// A day's own periods win over a "Normal" row, so the regular schedule never replaces them.
	for (const key of Object.keys(special.normalDates)) {
		if (Object.keys(special.schedules[key] ?? {}).length > 0) delete special.normalDates[key];
	}

	if (customDay?.date && customDay.name) {
		const parsed = new Date(`${customDay.date} 00:00:00`);
		if (!Number.isNaN(parsed.getTime())) {
			const key = dateKey(parsed);
			special.dayTypes[key] = customDay.name;
			special.dayTypesSpanish[key] = customDay.name;
			special.schedules[key] ??= {};
		}
	}

	return special;
}

/* ---------- Calendar ---------- */

export function getIsoWeek(date: Date): number {
	const utcDate = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
	const day = utcDate.getUTCDay() || 7;
	utcDate.setUTCDate(utcDate.getUTCDate() + 4 - day);
	const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
	return Math.ceil(((utcDate.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}

export function getScheduleWeekKeys(main: MainSchedule): string[] {
	const keys = Object.keys(main.weeks).sort((a, b) => {
		const difference = weekNumber(a, "0") - weekNumber(b, "0");
		return difference !== 0 ? difference : a.localeCompare(b);
	});
	return keys.length > 0 ? keys : ["1"];
}

/** Week keys worth offering in the "Schedule Week" dropdown (none if there's only one week). */
export function getSelectableWeekKeys(main: MainSchedule): string[] {
	const keys = getScheduleWeekKeys(main);
	return keys.length > 1 ? keys : [];
}

/** Validate a saved week choice; anything unknown falls back to "auto". */
export function resolveWeekSelection(main: MainSchedule, saved: string | null): string {
	const keys = getScheduleWeekKeys(main);
	const valid = ["auto", ...(keys.length > 1 ? keys : keys.slice(0, 1))];
	return saved && valid.includes(saved) ? saved : "auto";
}

export class ScheduleCalendar {
	readonly main: MainSchedule;
	readonly special: SpecialDays;
	private readonly weekSelection: string;

	constructor(main: MainSchedule, special: SpecialDays, weekSelection = "auto") {
		this.main = main;
		this.special = special;
		this.weekSelection = weekSelection;
	}

	weekKeys(): string[] {
		return getScheduleWeekKeys(this.main);
	}

	currentWeekKey(date: Date): string {
		if (this.weekSelection && this.weekSelection !== "auto") return this.weekSelection;
		const keys = this.weekKeys();
		if (keys.length <= 1) return keys[0] ?? "1";
		return keys[(getIsoWeek(date) - 1) % keys.length] ?? keys[0];
	}

	regularScheduleForDate(date: Date): DaySchedule | undefined {
		const keys = this.weekKeys();
		const activeKey = keys.length > 1 ? this.currentWeekKey(date) : keys[0] ?? "1";
		const groups: DayGroups = this.main.weeks[activeKey] ?? this.main;
		switch (date.getDay()) {
		case 1:
		case 2:
		case 4:
			return groups.mtth;
		case 3:
			return groups.w;
		case 5:
			return groups.f;
		default:
			return undefined;
		}
	}

	/** The schedule for a date: a special day if there is one, else the regular schedule. Undefined on weekends. */
	scheduleForDate(date: Date): DaySchedule | undefined {
		const key = dateKey(date);
		if (this.special.normalDates[key] || this.special.dayTypes[key] === "School at Home") {
			return this.regularScheduleForDate(date);
		}
		if (Object.prototype.hasOwnProperty.call(this.special.schedules, key)) return this.special.schedules[key];
		return this.regularScheduleForDate(date);
	}

	/** Name of today's special day, but only while one of its special periods is running (if it has any). */
	specialDayType(date: Date, spanish: boolean): string | undefined {
		const key = dateKey(date);
		const dayType = this.special.dayTypes[key];
		if (!dayType) return undefined;
		const localized = spanish ? this.special.dayTypesSpanish[key] : dayType;

		const specialTimes = Object.values(this.special.schedules[key] ?? {});
		if (specialTimes.length === 0) return localized;

		const nowMinutes = date.getHours() * 60 + date.getMinutes();
		const inSpecialTime = specialTimes.some(time => {
			const [start, end] = time.split("-").map(toMinutes);
			return nowMinutes >= start && nowMinutes <= end;
		});
		return inSpecialTime ? localized : undefined;
	}
}
