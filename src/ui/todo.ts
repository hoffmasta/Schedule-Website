/*
 * The optional to-do list: a small widget in the bottom-right corner that opens a panel.
 * The panel fills the page next to the navbar, or is a small movable box (the button in its header switches).
 * Tasks can have a due date. The panel shows them as a grouped list (Overdue, Today, ...), a week, or a month.
 * The week view is a table of the main classes (numbered periods) by day, from the main schedule and special days.
 * Days with a different set or order of periods (like finals) get their own column of period names.
 * Clicking a task's text edits it: just the text in the week view, everything (color, timer, ...) in the others.
 */
import { getScheduleNow } from "../core/clock.ts";
import { byId } from "../core/dom.ts";
import {
	dateKey, periodLabel, splitPeriodCode, toMinutes, type DaySchedule, type PeriodTextMaps, type ScheduleCalendar
} from "../schedule/model.ts";
import { isSpanish } from "./i18n.ts";
import { todoFromCsv, todoToCsv } from "./todoCsv.ts";
import { areWindowsLocked, onWindowLockChange, setWindowArea } from "./windowControls.ts";

/** Counts down to when the task is due, or for a set number of minutes once started. */
type TaskTimer =
	| { kind: "due" }
	/** `left` is the milliseconds remaining while stopped; `endsAt` (real time) is set while running. */
	| { kind: "minutes"; minutes: number; left: number; endsAt?: number };
import { applyWeekSizing, hasWeekLayout, isSizingWeek, resetWeekLayout, boxStarts, type WeekBox } from "./weekSizing.ts";

interface TodoItem {
	id: string;
	text: string;
	done: boolean;
	/** Local date as "YYYY-MM-DD" (the same format as <input type="date">). */
	due?: string;
	/** A class period code ("1".."8"), OUTSIDE for outside-of-school tasks, or unset for general tasks. */
	period?: string;
	/** Highlight color as "#rrggbb". */
	color?: string;
	timer?: TaskTimer;
}

/** Highlight colors offered in the task editor (any other color can be picked too). */
const HIGHLIGHT_COLORS = ["#ff8a8a", "#ffb366", "#ffe066", "#8ce99a", "#8cc8ff", "#c9a6ff", "#ffa6d9"];
const DEFAULT_TIMER_MINUTES = 25;
const MAX_TIMER_MINUTES = 999;

/** `period` value for tasks that aren't for school. */
const OUTSIDE = "outside";
/** Key for the General row's custom name (its tasks have no `period`). */
const GENERAL = "general";

/**
 * Periods that aren't classes but still show in the week view, as thin rows you can't add tasks to
 * (their + button makes them full size).
 * Use the name from the schedule or period text data; capitals and notes like "(Optional)" don't matter.
 * Anything not listed here (Lunch, Break Time, Check In, ...) is hidden.
 */
const MINIMIZED_PERIODS = new Set([
	"chapel", "d-groups", "warrior hour", "study period", "make up exams", "activity", "p. rally", "christmas play"
]);
/** The ones from MINIMIZED_PERIODS that get a full row among the day's classes instead (still without tasks). */
const BIG_PERIODS = new Set(["study period", "make up exams"]);

interface ClassPeriod {
	code: string;
	/** A note shared with the period, e.g. "Spanish 3" from "7 + Spanish 3". */
	extra: string;
	name: string;
	/** Minutes since midnight. */
	start: number;
	end: number;
}

type View = "list" | "week" | "month";

const ITEMS_KEY = "todoItems";
const ENABLED_KEY = "todoEnabled";
const VIEW_KEY = "todoView";
const NAMES_KEY = "todoClassNames";
const DAY_MS = 24 * 60 * 60 * 1000;

const WEEKENDS_KEY = "todoShowWeekends";
const checkbox = byId<HTMLInputElement>("todo-enabled");
const weekendsCheckbox = byId<HTMLInputElement>("todo-weekends");
const FULL_SCREEN_KEY = "todoFullScreen";
/** Whether the week table has Saturday and Sunday columns (off unless turned on). */
let showWeekends = localStorage.getItem(WEEKENDS_KEY) === "true";
const widget = byId<HTMLButtonElement>("todo-widget");
const count = byId("todo-count");
const panel = byId("todo-panel");
const title = byId("todo-title");
const viewButtons: Record<View, HTMLButtonElement> = {
	list: byId<HTMLButtonElement>("todo-view-list"),
	week: byId<HTMLButtonElement>("todo-view-week"),
	month: byId<HTMLButtonElement>("todo-view-month")
};
const fullScreenButton = byId<HTMLButtonElement>("todo-full-screen");
const closeButton = byId<HTMLButtonElement>("todo-close");
const form = byId<HTMLFormElement>("todo-form");
const input = byId<HTMLInputElement>("todo-input");
const dueInput = byId<HTMLInputElement>("todo-due");
const addButton = byId<HTMLButtonElement>("todo-add");
const classSelect = byId<HTMLSelectElement>("todo-class");
const nextSchoolDayButton = byId<HTMLButtonElement>("todo-next-school-day");
const nav = byId("todo-nav");
const navTitle = byId("todo-nav-title");
const navPrev = byId<HTMLButtonElement>("todo-nav-prev");
const navNext = byId<HTMLButtonElement>("todo-nav-next");
const month = byId("todo-month");
const monthGrid = byId("todo-month-grid");
const dayTitle = byId("todo-day-title");
const list = byId("todo-list");
const empty = byId("todo-empty");
const clearDoneButton = byId<HTMLButtonElement>("todo-clear-done");
const resetSizesButton = byId<HTMLButtonElement>("todo-reset-sizes");
const exportButton = byId<HTMLButtonElement>("todo-export");
const importButton = byId<HTMLButtonElement>("todo-import");
const importFile = byId<HTMLInputElement>("todo-import-file");
const message = byId("todo-message");

/* ---------- Text ---------- */

/** [English, Spanish] for the panel's own text. */
const text = {
	title: ["To Do List", "Lista de tareas"],
	placeholder: ["Add a task", "Agregar una tarea"],
	add: ["Add", "Agregar"],
	dueDate: ["Due date", "Fecha de entrega"],
	nextSchoolDay: ["Next School Day", "Próximo día de clases"],
	list: ["List", "Lista"],
	week: ["Week", "Semana"],
	month: ["Month", "Mes"],
	previousWeek: ["Previous week", "Semana anterior"],
	nextWeek: ["Next week", "Semana siguiente"],
	previousDay: ["Previous day", "Día anterior"],
	nextDay: ["Next day", "Día siguiente"],
	previousMonth: ["Previous month", "Mes anterior"],
	nextMonth: ["Next month", "Mes siguiente"],
	empty: ["Nothing to do", "Nada que hacer"],
	nothingDue: ["Nothing due this day", "Nada para entregar este día"],
	noSchool: ["No school", "No hay clases"],
	classLabel: ["Class", "Clase"],
	general: ["General", "General"],
	outside: ["Outside School", "Fuera de la escuela"],
	noClass: ["No class this day", "No hay esta clase este día"],
	clickToAdd: ["Click to add a task", "Haz clic para agregar una tarea"],
	clickToRename: ["Click to rename (leave blank to reset)", "Haz clic para cambiar el nombre (déjalo en blanco para restablecerlo)"],
	minimize: ["Minimize", "Minimizar"],
	maximize: ["Make full size", "Mostrar en tamaño completo"],
	restore: ["Show again", "Mostrar de nuevo"],
	resize: ["Drag to resize, double-click to undo", "Arrastra para cambiar el tamaño, doble clic para deshacer"],
	resetSizes: ["Reset Table Sizes", "Restablecer tamaños de la tabla"],
	exportCsv: ["Export CSV", "Exportar CSV"],
	importCsv: ["Import CSV", "Importar CSV"],
	imported: ["Tasks added:", "Tareas agregadas:"],
	badCsv: ["That file isn't a to-do list CSV (it needs a Task column).", "Ese archivo no es un CSV de tareas (necesita una columna Task)."],
	saveFailed: [
		"Your browser's storage is full or blocked, so changes will be lost when you close the page. Use Export CSV to keep them.",
		"El almacenamiento del navegador está lleno o bloqueado, así que los cambios se perderán al cerrar la página. Usa Exportar CSV para guardarlos."
	],
	clearDone: ["Clear Done", "Borrar completadas"],
	close: ["Close", "Cerrar"],
	fullScreen: ["Full screen", "Pantalla completa"],
	exitFullScreen: ["Exit full screen", "Salir de pantalla completa"],
	closeSplit: ["Close split screen", "Cerrar pantalla dividida"],
	dragToSplit: ["Drag to a side of the screen for split screen", "Arrastra a un lado de la pantalla para dividirla"],
	remove: ["Remove", "Eliminar"],
	edit: ["Edit", "Editar"],
	doneEditing: ["Done editing", "Terminar de editar"],
	moreOptions: ["More in List", "Más en Lista"],
	task: ["Task", "Tarea"],
	color: ["Color", "Color"],
	noColor: ["No color", "Sin color"],
	customColor: ["Custom color", "Color personalizado"],
	timer: ["Timer", "Temporizador"],
	untilDue: ["Until due", "Hasta la entrega"],
	setMinutes: ["Minutes", "Minutos"],
	start: ["Start", "Iniciar"],
	pause: ["Pause", "Pausar"],
	reset: ["Reset", "Reiniciar"],
	timeUp: ["Time's up", "Se acabó el tiempo"],
	needsDueDate: ["Set a due date to count down", "Pon una fecha de entrega para la cuenta regresiva"],
	overdue: ["Overdue", "Atrasadas"],
	today: ["Today", "Hoy"],
	tomorrow: ["Tomorrow", "Mañana"],
	thisWeek: ["This Week", "Esta semana"],
	later: ["Later", "Más tarde"],
	noDate: ["No Due Date", "Sin fecha"],
	finished: ["Done Earlier", "Completadas antes"]
} satisfies Record<string, [string, string]>;

function t(key: keyof typeof text): string {
	return text[key][isSpanish() ? 1 : 0];
}

function locale(): string {
	return isSpanish() ? "es" : "en-US";
}

/* ---------- Dates ---------- */

function toIso(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function fromIso(iso: string): Date {
	const [year, monthIndex, day] = iso.split("-").map(Number);
	return new Date(year, monthIndex - 1, day);
}

function today(): Date {
	const now = getScheduleNow();
	return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function addDays(date: Date, days: number): Date {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Sunday on or before `date` (the month grid starts on Sunday). */
function startOfWeek(date: Date): Date {
	return addDays(date, -date.getDay());
}

/** Monday on or before `date` (the week table runs Monday to Sunday). */
function mondayOf(date: Date): Date {
	return addDays(date, -((date.getDay() + 6) % 7));
}

function isWeekday(date: Date): boolean {
	return date.getDay() !== 0 && date.getDay() !== 6;
}

/** Whole days from today to `iso` (negative = in the past). */
function daysFromToday(iso: string): number {
	return Math.round((fromIso(iso).getTime() - today().getTime()) / DAY_MS);
}

function shortDate(iso: string): string {
	return fromIso(iso).toLocaleDateString(locale(), { weekday: "short", month: "numeric", day: "numeric" });
}

/** 13:55 -> "1:55" (the school day is all daytime, so no AM/PM). */
function clockText(minutes: number): string {
	const hours = Math.floor(minutes / 60) % 12 || 12;
	return `${hours}:${String(minutes % 60).padStart(2, "0")}`;
}

/* ---------- Schedule (from the loaded main schedule and special days) ---------- */

let calendar: ScheduleCalendar | null = null;
let periodText: PeriodTextMaps = { english: {}, spanish: {} };

/** A day with at least one period. No-school special days have an empty schedule. */
function isSchoolDay(date: Date): boolean {
	const schedule = calendar?.scheduleForDate(date);
	return Boolean(schedule && Object.keys(schedule).length > 0);
}

/** A weekday the schedule says has no classes (only known once a schedule is loaded). */
function isNoSchoolWeekday(date: Date): boolean {
	return calendar !== null && isWeekday(date) && !isSchoolDay(date);
}

function specialDayName(date: Date): string | undefined {
	if (!calendar) return undefined;
	const key = dateKey(date);
	return (isSpanish() ? calendar.special.dayTypesSpanish[key] : calendar.special.dayTypes[key]) || undefined;
}

/** The numbered periods for a date (no Check In, Lunch, Chapel, ...), in time order. "7 + Spanish 3" counts as 7. */
function mainClasses(date: Date): ClassPeriod[] {
	return classesIn(calendar?.scheduleForDate(date));
}

function classesIn(schedule: DaySchedule = {}): ClassPeriod[] {
	return Object.entries(schedule)
		.map(([period, range]) => ({ ...splitPeriodCode(period), range }))
		.filter(({ code }) => /^\d+$/.test(code))
		.map(({ code, extra, range }) => {
			const [start, end] = range.split("-").map(toMinutes);
			return { code, extra, name: className(code), start, end };
		})
		.filter(period => !Number.isNaN(period.start) && !Number.isNaN(period.end))
		.sort((a, b) => a.start - b.start);
}

/** A day's MINIMIZED_PERIODS, in time order. `code` is the plain name, so "C" and "Chapel" match. */
function minimizedPeriods(date: Date): ClassPeriod[] {
	return Object.entries(calendar?.scheduleForDate(date) ?? {})
		.map(([period, range]) => {
			const [start, end] = range.split("-").map(toMinutes);
			const code = periodLabel(periodText, period, false).replace(/\s*\(.*\)$/, "").trim().toLowerCase();
			return { code, extra: "", name: periodLabel(periodText, period, isSpanish()), start, end };
		})
		.filter(period => MINIMIZED_PERIODS.has(period.code) && !Number.isNaN(period.start) && !Number.isNaN(period.end))
		.sort((a, b) => a.start - b.start);
}

/** Whether a day's periods are skipped, reordered or combined compared to its regular schedule. */
function needsOwnNames(date: Date, classes: ClassPeriod[]): boolean {
	if (classes.length === 0) return false;
	const codes = (periods: ClassPeriod[]) => periods.map(period => period.code).join();
	return classes.some(period => period.extra) || codes(classes) !== codes(classesIn(calendar?.regularScheduleForDate(date)));
}

/** A class's custom name if it has one, otherwise its name from the schedule data. */
function className(code: string): string {
	return customNames[code] || periodLabel(periodText, code, isSpanish());
}

/** Name of a week-table row: a class code, OUTSIDE, or "" for General. */
function rowName(row: string): string {
	if (row === OUTSIDE) return customNames[OUTSIDE] || t("outside");
	if (row === "") return customNames[GENERAL] || t("general");
	return className(row);
}

/** Every numbered period in the main schedule (all days and rotating weeks), in order. */
function allClassCodes(): string[] {
	if (!calendar) return [];
	const main = calendar.main;
	const groups = [main, ...Object.values(main.weeks)];
	const codes = new Set<string>();
	for (const group of groups) {
		for (const day of [group.mtth, group.w, group.f]) {
			for (const code of Object.keys(day)) if (/^\d+$/.test(code.trim())) codes.add(code.trim());
		}
	}
	return [...codes].sort((a, b) => Number(a) - Number(b));
}

/** Label for a task's class tag, or "" for general tasks. */
function periodTagText(period: string | undefined): string {
	if (!period) return "";
	return rowName(period);
}

/** The next day after today with classes, or the next weekday if no schedule is loaded. */
function nextSchoolDay(): Date {
	const start = today();
	for (let offset = 1; offset <= 60; offset += 1) {
		const date = addDays(start, offset);
		if (isSchoolDay(date)) return date;
	}
	let date = addDays(start, 1);
	while (!isWeekday(date)) date = addDays(date, 1);
	return date;
}

/* ---------- Task timers ---------- */

/** When a task is due: the start of its class that day, or the end of the day if it isn't for a class. */
function dueMoment(item: TodoItem): Date | null {
	if (!item.due) return null;
	const date = fromIso(item.due);
	const period = mainClasses(date).find(other => other.code === item.period);
	return period
		? new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, period.start)
		: addDays(date, 1);
}

/** Milliseconds left on a task's timer, or null if it counts down to a due date that isn't set. */
function timerLeft(item: TodoItem, timer: TaskTimer): number | null {
	if (timer.kind === "minutes") return Math.max(0, timer.endsAt === undefined ? timer.left : timer.endsAt - Date.now());
	const due = dueMoment(item);
	return due && Math.max(0, due.getTime() - getScheduleNow().getTime());
}

function durationText(ms: number): string {
	const total = Math.ceil(ms / 1000);
	const days = Math.floor(total / 86400);
	const hours = Math.floor(total / 3600) % 24;
	const minutes = Math.floor(total / 60) % 60;
	if (days) return `${days}d ${hours}h ${minutes}m`;
	const seconds = String(total % 60).padStart(2, "0");
	return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}` : `${minutes}:${seconds}`;
}

function isRunning(item: TodoItem): boolean {
	return item.timer?.kind === "minutes" && item.timer.endsAt !== undefined && item.timer.endsAt > Date.now();
}

function pauseTimer(item: TodoItem): void {
	if (item.timer?.kind !== "minutes" || item.timer.endsAt === undefined) return;
	item.timer.left = Math.max(0, item.timer.endsAt - Date.now());
	delete item.timer.endsAt;
}

function newMinutesTimer(minutes: number): TaskTimer {
	return { kind: "minutes", minutes, left: minutes * 60_000 };
}

/** Put the current time left in a task's timer line. */
function updateTimerLine(line: HTMLElement, item: TodoItem): void {
	if (!item.timer) return;
	const left = timerLeft(item, item.timer);
	line.querySelector(".todo-timer-text")!.textContent =
		left === null ? t("needsDueDate") : left === 0 ? t("timeUp") : durationText(left);
	line.classList.toggle("finished", left === 0);
	const toggle = line.querySelector<HTMLButtonElement>(".todo-timer-toggle");
	if (toggle) {
		toggle.textContent = t(isRunning(item) ? "pause" : "start");
		toggle.hidden = left === 0;
	}
}

function updateTimerLines(): void {
	for (const line of list.querySelectorAll<HTMLElement>(".todo-timer")) {
		const item = items.find(other => other.id === line.dataset.item);
		if (item) updateTimerLine(line, item);
	}
}

function timerLine(item: TodoItem): HTMLElement {
	const line = document.createElement("div");
	line.className = "todo-timer";
	line.dataset.item = item.id;
	const time = document.createElement("span");
	time.className = "todo-timer-text";
	line.append(time);
	if (item.timer?.kind === "minutes") {
		const toggle = document.createElement("button");
		toggle.type = "button";
		toggle.className = "todo-timer-toggle";
		toggle.addEventListener("click", () => {
			if (item.timer?.kind !== "minutes") return;
			if (isRunning(item)) pauseTimer(item);
			else item.timer.endsAt = Date.now() + item.timer.left;
			saveItems();
			updateTimerLine(line, item);
		});
		const reset = document.createElement("button");
		reset.type = "button";
		reset.textContent = t("reset");
		reset.addEventListener("click", () => {
			if (item.timer?.kind !== "minutes") return;
			item.timer = newMinutesTimer(item.timer.minutes);
			saveItems();
			updateTimerLine(line, item);
		});
		line.append(toggle, reset);
	}
	updateTimerLine(line, item);
	return line;
}

/* ---------- Storage & state ---------- */

function isValidTimer(timer: unknown): timer is TaskTimer {
	if (!timer || typeof timer !== "object") return false;
	const { kind, minutes, left, endsAt } = timer as Record<string, unknown>;
	return kind === "due" || (kind === "minutes" && Number.isFinite(minutes) && Number.isFinite(left)
		&& (endsAt === undefined || Number.isFinite(endsAt)));
}

function loadItems(): TodoItem[] {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(ITEMS_KEY) || "[]");
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((item): item is TodoItem =>
			item && typeof item.id === "string" && typeof item.text === "string" && typeof item.done === "boolean"
			&& (item.due === undefined || (typeof item.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.due)))
			&& (item.period === undefined || typeof item.period === "string"))
			// A bad color or timer is dropped without losing the task.
			.map(item => ({
				...item,
				color: /^#[0-9a-f]{6}$/i.test(String(item.color)) ? item.color : undefined,
				timer: isValidTimer(item.timer) ? item.timer : undefined
			}));
	} catch {
		return [];
	}
}

/** The last view picked, or the week if none has been. */
function loadView(): View {
	const saved = localStorage.getItem(VIEW_KEY);
	return saved === "list" || saved === "month" ? saved : "week";
}

function loadNames(): Record<string, string> {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(NAMES_KEY) || "{}");
		if (!parsed || typeof parsed !== "object") return {};
		return Object.fromEntries(Object.entries(parsed).filter(([, name]) => typeof name === "string"));
	} catch {
		return {};
	}
}

/** Save a row's custom name. A blank name goes back to the original. */
function renameRow(row: string, name: string): void {
	const key = row || GENERAL;
	if (name) customNames[key] = name;
	else delete customNames[key];
	localStorage.setItem(NAMES_KEY, JSON.stringify(customNames));
	fillClassSelect();
}

let items: TodoItem[] = loadItems();
/** Names the user gave to rows, by class code, OUTSIDE or GENERAL. */
const customNames: Record<string, string> = loadNames();
let isOpen = false;
/** In the split screen the panel stays open until its X is clicked, and the button that opens it is hidden. */
let inSplitScreen = false;
let leaveSplitScreen = () => {};
/** Whether the panel fills the page when it's open (on unless turned off). The split screen overrides it. */
let fullScreen = localStorage.getItem(FULL_SCREEN_KEY) !== "false";
let view: View = loadView();
let shownMonth = new Date(today().getFullYear(), today().getMonth(), 1);
let shownWeek = mondayOf(today());
let selectedDay = toIso(today());
/**
 * When the panel is too narrow for seven columns, the week view shows one day at a time
 * (same table, one day column). The panel's width is watched in initTodo.
 */
const ONE_DAY_BELOW = 560; // px of panel width
let oneDay = false;
/** The week-table cell being typed in: a day and a row (class code, OUTSIDE, or "" for General). */
let editingCell: { iso: string; row: string } | null = null;
/** The row name being changed, and which of the table's name columns it was clicked in. */
let editingName: { column: number; row: string } | null = null;
/** The id of the task being edited. */
let editingItem: string | null = null;

let saveFailed = false;

function showMessage(value: string): void {
	message.textContent = value;
	message.hidden = !value;
}

/** A task opened in the list from an empty week cell, before anything is typed. It isn't saved or counted. */
function isDraft(item: TodoItem): boolean {
	return !item.text;
}

function saveItems(): void {
	try {
		localStorage.setItem(ITEMS_KEY, JSON.stringify(items.filter(item => !isDraft(item))));
		if (saveFailed) showMessage("");
		saveFailed = false;
	} catch (error) {
		console.error(error);
		saveFailed = true;
		showMessage(t("saveFailed"));
	}
}

/** Ask the browser not to clear the saved tasks when it's low on space. */
function keepStorage(): void {
	navigator.storage?.persist?.().catch(() => { /* it's only a request */ });
}

function isOverdue(item: TodoItem): boolean {
	return !item.done && item.due !== undefined && daysFromToday(item.due) < 0;
}

/** Select a day and move the week/month being shown so it's visible. */
function selectDay(iso: string): void {
	selectedDay = iso;
	dueInput.value = iso;
	const date = fromIso(iso);
	shownMonth = new Date(date.getFullYear(), date.getMonth(), 1);
	shownWeek = mondayOf(date);
}

/* ---------- Rendering pieces ---------- */

/** Black or white, whichever is easier to read on a highlight color. */
function highlightTextColor(hex: string): string {
	const [red, green, blue] = [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));
	return (red * 299 + green * 587 + blue * 114) / 1000 < 130 ? "#ffffff" : "#000000";
}

interface ItemOptions {
	showDate?: boolean;
	/** Show which class (or Outside School) the task is for. */
	showClass?: boolean;
	/** Smaller rows for the week table. */
	compact?: boolean;
}

function renderItem(item: TodoItem, { showDate = false, showClass = true, compact = false }: ItemOptions = {}): HTMLLIElement {
	const row = document.createElement("li");
	row.className = "todo-item";
	row.classList.toggle("compact", compact);
	row.classList.toggle("done", item.done);
	row.classList.toggle("overdue", isOverdue(item));

	const setColor = () => {
		row.classList.toggle("colored", Boolean(item.color));
		row.style.backgroundColor = item.color ?? "";
		row.style.color = item.color ? highlightTextColor(item.color) : "";
	};
	setColor();

	const isEditing = editingItem === item.id;
	const main = document.createElement("div");
	main.className = "todo-main";
	const check = document.createElement("input");
	check.type = "checkbox";
	check.checked = item.done;
	check.setAttribute("aria-label", item.text);
	check.addEventListener("change", () => {
		item.done = check.checked;
		if (item.done) pauseTimer(item);
		saveItems();
		render();
	});
	main.append(check);
	if (isEditing) main.append(compact ? inlineTextEditor(item) : textEditor(item));
	else {
		const span = document.createElement("span");
		span.className = "todo-text";
		span.textContent = item.text;
		span.title = t("edit");
		span.tabIndex = 0;
		span.setAttribute("role", "button");
		span.addEventListener("click", () => openEditor(item));
		span.addEventListener("keydown", event => {
			if (event.key !== "Enter" && event.key !== " ") return;
			event.preventDefault();
			openEditor(item);
		});
		main.append(span);
	}
	row.append(main);

	const tags = [showClass ? periodTagText(item.period) : "", showDate && item.due ? shortDate(item.due) : ""].filter(Boolean);
	if (tags.length) {
		const chip = document.createElement("span");
		chip.className = "todo-due";
		chip.textContent = tags.join(" · ");
		row.append(chip);
	}

	if (!compact) {
		const edit = document.createElement("button");
		edit.type = "button";
		edit.className = "todo-edit";
		edit.textContent = isEditing ? "✓" : "✎";
		edit.title = t(isEditing ? "doneEditing" : "edit");
		edit.setAttribute("aria-label", `${edit.title}: ${item.text}`);
		edit.addEventListener("click", () => (isEditing ? closeEditor() : openEditor(item)));
		row.append(edit);
	}

	const remove = document.createElement("button");
	remove.type = "button";
	remove.className = "todo-remove";
	remove.textContent = "X";
	remove.title = t("remove");
	remove.setAttribute("aria-label", `${t("remove")}: ${item.text}`);
	remove.addEventListener("click", () => {
		items = items.filter(other => other !== item);
		saveItems();
		render();
	});
	row.append(remove);

	if (!compact) {
		if (item.timer && !item.done) row.append(timerLine(item));
		if (isEditing) {
			row.append(itemEditor(item, setColor));
			row.addEventListener("keydown", event => {
				if (event.key !== "Escape") return;
				// Don't let Escape also close the whole panel.
				event.stopPropagation();
				closeEditor();
			});
		}
	}
	return row;
}

/* ---------- Editing a task ---------- */

function openEditor(item: TodoItem): void {
	editingItem = item.id;
	editingCell = null;
	editingName = null;
	render();
	const field = list.querySelector<HTMLInputElement>(".todo-text-input");
	field?.focus();
	field?.closest(".todo-item")?.scrollIntoView({ block: "nearest" });
}

function closeEditor(): void {
	editingItem = null;
	render();
}

/** Redraw after an editor control changes, keeping the keyboard focus on that control. */
function renderEditor(): void {
	const control = (document.activeElement as HTMLElement | null)?.dataset.control;
	render();
	if (control) list.querySelector<HTMLElement>(`[data-control="${control}"]`)?.focus();
}

/** Week view: a text box for a task's text. */
function inlineTextEditor(item: TodoItem): HTMLElement {
	return inlineEditor(item.text, t("task"), value => {
		if (!value) return;
		item.text = value;
		saveItems();
	}, () => item);
}

/**
 * Week view: a text box in the cell, with a button for editing the rest of the task in the list.
 * The button saves the text first, then opens the task from `itemToOpen`.
 */
function inlineEditor(text: string, placeholder: string, save: (value: string) => void, itemToOpen: () => TodoItem): HTMLElement {
	const wrapper = document.createElement("div");
	wrapper.className = "todo-inline-edit";
	const field = inlineInput(text, placeholder, save);
	field.setAttribute("aria-label", placeholder);
	const more = document.createElement("button");
	more.type = "button";
	more.textContent = t("moreOptions");
	// Keep the text box focused while clicking, since leaving it ends the edit.
	more.addEventListener("mousedown", event => event.preventDefault());
	more.addEventListener("blur", event => field.dispatchEvent(new FocusEvent("blur", { relatedTarget: event.relatedTarget })));
	more.addEventListener("click", () => {
		field.dispatchEvent(new FocusEvent("blur")); // saves the text
		setView("list");
		openEditor(itemToOpen());
	});
	wrapper.append(field, more);
	return wrapper;
}

/** List and month views: the task's text as a text box. Like the rest of the editor, it saves as you go. */
function textEditor(item: TodoItem): HTMLInputElement {
	const field = document.createElement("input");
	field.type = "text";
	field.className = "todo-text-input";
	field.maxLength = 200;
	field.value = item.text;
	field.placeholder = t("placeholder");
	field.setAttribute("aria-label", t("task"));
	field.addEventListener("input", () => {
		const value = field.value.trim();
		if (!value) return;
		item.text = value;
		saveItems();
	});
	field.addEventListener("keydown", event => {
		if (event.key === "Enter") closeEditor();
	});
	return field;
}

/** The due date, class, color and timer controls under a task that's being edited. */
function itemEditor(item: TodoItem, setColor: () => void): HTMLElement {
	const editor = document.createElement("div");
	editor.className = "todo-editor";
	const addRow = (...children: HTMLElement[]) => {
		const row = document.createElement("div");
		row.className = "todo-editor-row";
		row.append(...children);
		editor.append(row);
	};

	const due = document.createElement("input");
	due.type = "date";
	due.value = item.due ?? "";
	due.title = t("dueDate");
	due.setAttribute("aria-label", t("dueDate"));
	// The task moves to its new group when the editor closes, so it doesn't jump away mid-edit.
	due.addEventListener("change", () => {
		item.due = /^\d{4}-\d{2}-\d{2}$/.test(due.value) ? due.value : undefined;
		saveItems();
		updateTimerLines();
	});
	const period = document.createElement("select");
	period.append(...classOptions());
	period.value = item.period ?? "";
	period.title = t("classLabel");
	period.setAttribute("aria-label", t("classLabel"));
	period.addEventListener("change", () => {
		item.period = period.value || undefined;
		saveItems();
		updateTimerLines();
	});
	addRow(due, period);

	const swatch = (color: string | undefined, label: string) => {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "todo-swatch";
		button.dataset.control = `color-${color ?? "none"}`;
		button.title = label;
		button.setAttribute("aria-label", label);
		button.setAttribute("aria-pressed", String(item.color === color));
		if (color) button.style.backgroundColor = color;
		else button.textContent = "X";
		button.addEventListener("click", () => {
			item.color = color;
			saveItems();
			renderEditor();
		});
		return button;
	};
	const custom = document.createElement("input");
	custom.type = "color";
	custom.className = "todo-swatch-custom";
	custom.value = item.color ?? "#ffffff";
	custom.title = t("customColor");
	custom.setAttribute("aria-label", t("customColor"));
	custom.dataset.control = "color-custom";
	custom.addEventListener("input", () => {
		item.color = custom.value;
		setColor();
		saveItems();
	});
	custom.addEventListener("change", renderEditor);
	addRow(swatch(undefined, t("noColor")), ...HIGHLIGHT_COLORS.map(color => swatch(color, `${t("color")} ${color}`)), custom);

	const timerLabel = document.createElement("label");
	const timerCheck = document.createElement("input");
	timerCheck.type = "checkbox";
	timerCheck.checked = Boolean(item.timer);
	timerCheck.dataset.control = "timer";
	timerCheck.addEventListener("change", () => {
		item.timer = !timerCheck.checked ? undefined : item.due ? { kind: "due" } : newMinutesTimer(DEFAULT_TIMER_MINUTES);
		saveItems();
		renderEditor();
	});
	timerLabel.append(timerCheck, t("timer"));
	const timerControls: HTMLElement[] = [timerLabel];
	if (item.timer) {
		const kind = document.createElement("select");
		kind.dataset.control = "timer-kind";
		kind.setAttribute("aria-label", t("timer"));
		kind.append(new Option(t("untilDue"), "due"), new Option(t("setMinutes"), "minutes"));
		kind.value = item.timer.kind;
		kind.addEventListener("change", () => {
			item.timer = kind.value === "due" ? { kind: "due" } : newMinutesTimer(DEFAULT_TIMER_MINUTES);
			saveItems();
			renderEditor();
		});
		timerControls.push(kind);
	}
	if (item.timer?.kind === "minutes") {
		const minutes = document.createElement("input");
		minutes.type = "number";
		minutes.min = "1";
		minutes.max = String(MAX_TIMER_MINUTES);
		minutes.value = String(item.timer.minutes);
		minutes.setAttribute("aria-label", t("setMinutes"));
		// A new length starts the timer over.
		minutes.addEventListener("change", () => {
			const value = Math.min(MAX_TIMER_MINUTES, Math.max(1, Math.round(Number(minutes.value)) || DEFAULT_TIMER_MINUTES));
			minutes.value = String(value);
			item.timer = newMinutesTimer(value);
			saveItems();
			updateTimerLines();
		});
		timerControls.push(minutes);
	}
	addRow(...timerControls);
	return editor;
}

function itemList(dayItems: TodoItem[], options: ItemOptions = {}): HTMLUListElement {
	const ul = document.createElement("ul");
	ul.append(...dayItems.map(item => renderItem(item, options)));
	return ul;
}

function addItem(text: string, due: string | undefined, period: string | undefined): TodoItem {
	const item: TodoItem = { id: newId(), text, done: false, due, period: period || undefined };
	items.push(item);
	saveItems();
	keepStorage();
	return item;
}

function newId(): string {
	return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/* ---------- CSV ---------- */

function exportCsv(): void {
	const csv = todoToCsv(items.filter(item => !isDraft(item)).sort(byDueDate).map(item => ({
		task: item.text,
		done: item.done,
		due: item.due ?? "",
		className: rowName(item.period ?? ""),
		classCode: item.period ?? "",
		color: item.color ?? "",
		timer: item.timer ? (item.timer.kind === "due" ? "due" : String(item.timer.minutes)) : ""
	})));
	// The BOM makes Excel read accents correctly.
	const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = `todo-${toIso(today())}.csv`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Add a CSV's tasks to the list, skipping ones that are already there. */
export function importTodoCsv(csv: string): void {
	const rows = todoFromCsv(csv);
	if (!rows) {
		showMessage(t("badCsv"));
		return;
	}
	const key = (item: Pick<TodoItem, "text" | "due" | "period">) => JSON.stringify([item.text, item.due ?? "", item.period ?? ""]);
	const existing = new Set(items.map(key));
	const classes = [...allClassCodes(), OUTSIDE];
	const added: TodoItem[] = [];
	for (const row of rows) {
		// Files made by hand may only have the class's name or number.
		const name = row.className.toLowerCase();
		const minutes = Number(row.timer);
		const item: TodoItem = {
			id: newId(),
			text: row.task,
			done: row.done,
			due: row.due || undefined,
			period: row.classCode || classes.find(code => code === name || rowName(code).toLowerCase() === name),
			color: row.color || undefined,
			timer: row.timer === "due" ? { kind: "due" }
				: minutes >= 1 ? newMinutesTimer(Math.min(MAX_TIMER_MINUTES, Math.round(minutes))) : undefined
		};
		if (!existing.has(key(item))) added.push(item);
	}
	items.push(...added);
	showMessage(`${t("imported")} ${added.length}`);
	saveItems();
	keepStorage();
	render();
}

/* ---------- List view ---------- */

function byDueDate(a: TodoItem, b: TodoItem): number {
	return (a.due ?? "").localeCompare(b.due ?? "");
}

function groupKey(item: TodoItem): keyof typeof text {
	if (!item.due) return "noDate";
	const days = daysFromToday(item.due);
	if (days < 0) return item.done ? "finished" : "overdue";
	if (days === 0) return "today";
	if (days === 1) return "tomorrow";
	if (days < 7) return "thisWeek";
	return "later";
}

const groupOrder: Array<keyof typeof text> = ["overdue", "today", "tomorrow", "thisWeek", "later", "noDate", "finished"];
/** Groups where the date isn't obvious from the heading. */
const groupsWithDates = new Set<keyof typeof text>(["overdue", "thisWeek", "later", "finished"]);

function renderList(): void {
	const children: HTMLElement[] = [];
	for (const key of groupOrder) {
		const groupItems = items.filter(item => groupKey(item) === key).sort(byDueDate);
		if (groupItems.length === 0) continue;
		const section = document.createElement("section");
		section.className = `todo-group todo-group-${key}`;
		const heading = document.createElement("h3");
		heading.textContent = t(key);
		section.append(heading, itemList(groupItems, { showDate: groupsWithDates.has(key) }));
		children.push(section);
	}

	list.replaceChildren(...children);
	empty.textContent = t("empty");
	empty.hidden = items.length > 0;
}

/* ---------- Week view ---------- */

/** Whether a day gets a column: weekends only when they're shown or have tasks (so tasks don't disappear). */
function dayIsShown(date: Date): boolean {
	return showWeekends || isWeekday(date) || items.some(item => item.due === toIso(date));
}

/** The day shown in one-day mode: the selected day if it's in the shown week, otherwise that week's first day. */
function oneDayDate(): Date {
	const selected = fromIso(selectedDay);
	if (mondayOf(selected).getTime() === shownWeek.getTime() && dayIsShown(selected)) return selected;
	for (let offset = 0; offset < 7; offset++) {
		const date = addDays(shownWeek, offset);
		if (dayIsShown(date)) return date;
	}
	return shownWeek;
}

function renderWeek(): void {
	const format: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
	navPrev.setAttribute("aria-label", t(oneDay ? "previousDay" : "previousWeek"));
	navNext.setAttribute("aria-label", t(oneDay ? "nextDay" : "nextWeek"));

	const todayIso = toIso(today());
	const toDay = (date: Date) => {
		const classes = mainClasses(date);
		const others = minimizedPeriods(date);
		return {
			date, iso: toIso(date),
			classes: new Map(classes.map(period => [period.code, period])),
			/** Everything with a full row: the classes and BIG_PERIODS, in time order. */
			periods: [...classes, ...others.filter(period => BIG_PERIODS.has(period.code))].sort((a, b) => a.start - b.start),
			minimized: others.filter(period => !BIG_PERIODS.has(period.code))
		};
	};
	// shownWeek is a Monday, so the full week runs Monday to Sunday.
	const days = oneDay
		? [toDay(oneDayDate())]
		: Array.from({ length: 7 }, (_, offset) => addDays(shownWeek, offset)).filter(dayIsShown).map(toDay);
	if (oneDay) {
		selectedDay = days[0].iso;
		navTitle.textContent = days[0].date.toLocaleDateString(locale(), { weekday: "long", month: "short", day: "numeric" });
	} else {
		const lastDay = days[days.length - 1].date;
		navTitle.textContent = `${shownWeek.toLocaleDateString(locale(), format)} – ${lastDay.toLocaleDateString(locale(), format)}`;
	}
	const weekIsos = new Set(days.map(day => day.iso));

	// Rows: every class, a General row only if there are untagged tasks this week, then Outside School.
	const classCodes = new Set(allClassCodes());
	for (const day of days) for (const code of day.classes.keys()) classCodes.add(code);
	const regularCodes = [...classCodes].sort((a, b) => Number(a) - Number(b));
	const hasGeneral = items.some(item => item.due && weekIsos.has(item.due) && (!item.period || (item.period !== OUTSIDE && !classCodes.has(item.period))));
	const extraRows = hasGeneral ? ["", OUTSIDE] : [OUTSIDE];

	// Days whose rows are the same periods are grouped. Each group starts with a column of names.
	const groups: Array<{ codes: string[]; names: string[]; days: typeof days }> = [];
	for (const day of days) {
		const dayItems = items.filter(item => item.due === day.iso);
		let codes = regularCodes;
		let names = codes.map(className);
		if (needsOwnNames(day.date, day.periods)) {
			const fullRows = new Map(day.periods.map(period => [period.code, period]));
			codes = [...fullRows.keys()];
			// Keep a row for tasks whose class doesn't meet this day, so they don't disappear.
			codes.push(...regularCodes.filter(code => !day.classes.has(code) && dayItems.some(item => item.period === code)));
			names = codes.map(code => {
				const period = fullRows.get(code);
				return (period?.name ?? className(code)) + (period?.extra ? ` + ${period.extra}` : "");
			});
		}
		const group = groups[groups.length - 1];
		const isBlank = day.periods.length === 0 && dayItems.length === 0; // fits under any names
		if (group && (isBlank || (group.codes.join() === codes.join() && group.names.join() === names.join()))) group.days.push(day);
		else groups.push({ codes, names, days: [day] });
	}
	const longestCodes = groups.reduce((longest, group) => (group.codes.length > longest.length ? group.codes : longest), groups[0].codes);
	const classRowCount = longestCodes.length;

	// A group with fewer periods than another one gets taller cells, so its day fills the same height.
	const boxes = new Map<HTMLElement, WeekBox>();
	const groupBoxes = groups.map(({ codes, days: [firstDay] }) => {
		const key = `${firstDay.date.getDay()}:${codes.join()}/${classRowCount}`;
		return { key, starts: boxStarts(key, codes.length, classRowCount) };
	});
	/** Which of a group's periods starts at class row `index` (its period count for the row after the classes). */
	const periodAt = (column: number, index: number): number | undefined => {
		if (index === classRowCount) return groups[column].codes.length;
		const period = groupBoxes[column].starts.indexOf(index);
		return period < 0 ? undefined : period;
	};
	/** Each group's latest class cells, which grow over the rows where that group has nothing. */
	const growing: HTMLTableCellElement[][] = groups.map(() => []);
	/** Fill a group's part of a row it has nothing in. */
	const fillRow = (tr: HTMLTableRowElement, column: number, isClassRow: boolean): void => {
		for (const cell of growing[column]) {
			cell.rowSpan += 1;
			if (isClassRow) cell.classList.add("tall");
		}
		if (growing[column].length) return;
		for (let cell = 0; cell <= groups[column].days.length; cell += 1) {
			const blank = document.createElement("td");
			blank.classList.toggle("disabled", isClassRow);
			blank.classList.toggle("today", !isClassRow && groups[column].days[cell - 1]?.iso === todayIso);
			tr.append(blank);
		}
	};

	/** Where a minimized period goes: the index of the class row it comes before. */
	const rowBefore = (codes: string[], day: typeof days[number], minimized: ClassPeriod): number => {
		const next = day.periods.find(period => period.start >= minimized.start);
		if (next) return codes.indexOf(next.code);
		const last = day.periods[day.periods.length - 1];
		return last ? codes.indexOf(last.code) + 1 : 0;
	};
	/** The thin rows that go right before class row `index`. Groups share rows, so not all of them have one. */
	const minimizedRows = (index: number): HTMLTableRowElement[] => {
		const columns = groups.map((group, column) => {
			const position = periodAt(column, index);
			const dayPeriods = group.days.map(day => day.minimized.filter(period => rowBefore(group.codes, day, period) === position));
			const names = new Map(dayPeriods.flat().sort((a, b) => a.start - b.start).map(period => [period.code, period.name]));
			return { dayPeriods, names: [...names] };
		});
		return Array.from({ length: Math.max(...columns.map(column => column.names.length)) }, (_, slot) => {
			const tr = document.createElement("tr");
			tr.className = "todo-row-minimized";
			tr.dataset.row = `row:${columns.find(({ names }) => names[slot])?.names[slot][0]}`;
			tr.dataset.canMaximize = "";
			columns.forEach(({ dayPeriods, names }, column) => {
				if (!names[slot]) {
					fillRow(tr, column, false);
					return;
				}
				growing[column] = [];
				const [code, name] = names[slot];
				const th = document.createElement("th");
				th.scope = "row";
				th.textContent = name;
				th.title = name;
				tr.append(th);
				dayPeriods.forEach((periods, dayIndex) => {
					const td = document.createElement("td");
					td.classList.toggle("today", groups[column].days[dayIndex].iso === todayIso);
					const period = periods.find(other => other.code === code);
					if (period) td.textContent = `${clockText(period.start)}–${clockText(period.end)}`;
					tr.append(td);
				});
			});
			return tr;
		});
	};

	const table = document.createElement("table");
	table.className = "todo-week-table";
	table.classList.toggle("one-day", oneDay);

	const headRow = document.createElement("tr");
	for (const [column, group] of groups.entries()) {
		const corner = document.createElement("th");
		corner.className = "todo-name-column";
		corner.dataset.column = `col:names${column}`;
		headRow.append(corner);
		for (const day of group.days) {
			const th = document.createElement("th");
			th.scope = "col";
			th.dataset.column = `col:day${day.date.getDay()}`;
			th.dataset.short = day.date.toLocaleDateString(locale(), { weekday: "short" });
			th.classList.toggle("today", day.iso === todayIso);
			th.classList.toggle("no-school", isNoSchoolWeekday(day.date));
			const name = document.createElement("div");
			name.textContent = day.date.toLocaleDateString(locale(), { weekday: "short", month: "numeric", day: "numeric" });
			th.append(name);
			const note = specialDayName(day.date) ?? (isNoSchoolWeekday(day.date) ? t("noSchool") : "");
			if (note) {
				const small = document.createElement("div");
				small.className = "todo-week-note";
				small.textContent = note;
				th.append(small);
			}
			headRow.append(th);
		}
	}
	const thead = document.createElement("thead");
	thead.append(headRow);

	const tbody = document.createElement("tbody");
	for (let index = 0; index < classRowCount + extraRows.length; index += 1) {
		if (index <= classRowCount) tbody.append(...minimizedRows(index));
		const extraRow: string | undefined = extraRows[index - classRowCount];
		const tr = document.createElement("tr");
		tr.className = extraRow === OUTSIDE ? "todo-row-outside" : extraRow === "" ? "todo-row-general" : "";
		// A row shared by several groups is remembered by its name in the group with the most periods.
		const rowCode = extraRow ?? longestCodes[index];
		tr.dataset.row = `row:${rowCode || GENERAL}`;
		tr.dataset.canMinimize = "";

		groups.forEach((group, column) => {
			const position = extraRow === undefined ? periodAt(column, index) : undefined;
			const row: string | undefined = extraRow ?? (position === undefined ? undefined : group.codes[position]);
			if (row === undefined) {
				fillRow(tr, column, true);
				return;
			}
			const name = nameCell(row, position === undefined ? rowName(row) : group.names[position], column);
			tr.append(name);
			growing[column] = [name];

			for (const day of group.days) {
				const period = day.periods.find(other => other.code === row);
				const isClassRow = row !== OUTSIDE && row !== "";
				const canAdd = !isClassRow || day.classes.has(row);
				const cellItems = items.filter(item => item.due === day.iso && (row === ""
					? !item.period || (item.period !== OUTSIDE && !classCodes.has(item.period))
					: item.period === row));

				const td = document.createElement("td");
				td.classList.toggle("today", day.iso === todayIso);
				td.classList.toggle("disabled", isClassRow && !period);
				td.classList.toggle("fixed", Boolean(period) && !canAdd);
				if (period) {
					const time = document.createElement("div");
					time.className = "todo-cell-time";
					time.textContent = `${clockText(period.start)}–${clockText(period.end)}`;
					td.append(time);
				}
				if (cellItems.length) td.append(itemList(cellItems, { showClass: false, compact: true }));

				const isEditing = editingCell?.iso === day.iso && editingCell.row === row;
				if (isEditing) {
					let added: TodoItem | undefined;
					td.append(inlineEditor("", t("placeholder"), value => {
						if (value) added = addItem(value, day.iso, row);
					}, () => {
						if (added) return added;
						// Nothing typed yet: open a blank task for this cell, dropped again if it stays blank.
						return addItem("", day.iso, row);
					}));
				} else if (canAdd) {
					td.tabIndex = 0;
					td.title = t("clickToAdd");
					const open = () => {
						editingCell = { iso: day.iso, row };
						editingItem = null;
						selectedDay = day.iso;
						render();
					};
					td.addEventListener("click", event => {
						// Clicks on a task's checkbox or X shouldn't open the input.
						if ((event.target as Element).closest(".todo-item")) return;
						open();
					});
					td.addEventListener("keydown", event => {
						// Keys pressed on a task's checkbox or X belong to them.
						if (event.target !== td || (event.key !== "Enter" && event.key !== " ")) return;
						event.preventDefault();
						open();
					});
				} else if (!period) {
					td.title = t("noClass");
				}
				tr.append(td);
				growing[column].push(td);
			}
			if (position !== undefined && group.codes.length < classRowCount) {
				for (const cell of growing[column]) boxes.set(cell, { ...groupBoxes[column], index: position });
			}
		});
		tbody.append(tr);
	}
	table.append(thead, tbody);
	applyWeekSizing(table, {
		columns: !oneDay,
		boxes,
		text: { minimize: t("minimize"), maximize: t("maximize"), restore: t("restore"), resize: t("resize") },
		redraw: render
	});
	list.replaceChildren(table);
	empty.hidden = true;
	const field = list.querySelector<HTMLInputElement>(".todo-cell-input");
	field?.focus();
	field?.select();
}

/** A row's name in the week table. Clicking it turns it into a text box for renaming the row. */
function nameCell(row: string, label: string, column: number): HTMLTableCellElement {
	const th = document.createElement("th");
	th.scope = "row";
	if (BIG_PERIODS.has(row)) {
		th.className = "fixed";
		th.textContent = label;
		return th;
	}
	if (editingName?.column === column && editingName.row === row) {
		const original = row === OUTSIDE ? t("outside") : row === "" ? t("general") : periodLabel(periodText, row, isSpanish());
		const field = inlineInput(customNames[row || GENERAL] ?? "", original, value => renameRow(row, value));
		field.maxLength = 40;
		field.setAttribute("aria-label", original);
		th.append(field);
		return th;
	}
	th.textContent = label;
	th.title = t("clickToRename");
	th.tabIndex = 0;
	const open = () => {
		editingName = { column, row };
		editingItem = null;
		render();
	};
	th.addEventListener("click", open);
	th.addEventListener("keydown", event => {
		if (event.key !== "Enter" && event.key !== " ") return;
		event.preventDefault();
		open();
	});
	return th;
}

/** The little text box that appears in the week table after clicking a cell or a row's name. */
function inlineInput(value: string, placeholder: string, save: (value: string) => void): HTMLInputElement {
	const field = document.createElement("input");
	field.type = "text";
	field.className = "todo-cell-input";
	field.maxLength = 200;
	field.value = value;
	field.placeholder = placeholder;
	let finished = false;
	const finish = (keep: boolean) => {
		if (finished) return;
		finished = true;
		if (keep) save(field.value.trim());
		editingCell = null;
		editingName = null;
		editingItem = null;
		render();
	};
	field.addEventListener("keydown", event => {
		if (event.key === "Enter") {
			event.preventDefault();
			finish(true);
		} else if (event.key === "Escape") {
			// Don't let Escape also close the whole panel.
			event.stopPropagation();
			finish(false);
		}
	});
	// Clicking away keeps whatever was typed.
	field.addEventListener("blur", event => {
		// Moving between a task's text box and its button isn't leaving.
		const next = event.relatedTarget;
		if (next instanceof Element && next.closest(".todo-inline-edit")?.contains(field)) return;
		if (field.isConnected) finish(true);
	});
	return field;
}

/* ---------- Month view ---------- */

function renderMonth(): void {
	navTitle.textContent = shownMonth.toLocaleDateString(locale(), { month: "long", year: "numeric" });
	navPrev.setAttribute("aria-label", t("previousMonth"));
	navNext.setAttribute("aria-label", t("nextMonth"));
	const todayIso = toIso(today());

	const cells: HTMLElement[] = [];
	// Weekday names, starting on Sunday.
	for (let day = 0; day < 7; day += 1) {
		const name = document.createElement("span");
		name.className = "todo-weekday";
		name.textContent = new Date(2023, 0, 1 + day).toLocaleDateString(locale(), { weekday: "narrow" });
		cells.push(name);
	}

	const firstCell = startOfWeek(shownMonth);
	const daysInMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth() + 1, 0).getDate();
	const weeks = Math.ceil((shownMonth.getDay() + daysInMonth) / 7);
	for (let index = 0; index < weeks * 7; index += 1) {
		const date = addDays(firstCell, index);
		const iso = toIso(date);
		const dayItems = items.filter(item => item.due === iso);
		const open = dayItems.filter(item => !item.done).length;
		const special = specialDayName(date);

		const cell = document.createElement("button");
		cell.type = "button";
		cell.className = "todo-day";
		cell.classList.toggle("other-month", date.getMonth() !== shownMonth.getMonth());
		cell.classList.toggle("today", iso === todayIso);
		cell.classList.toggle("selected", iso === selectedDay);
		cell.classList.toggle("no-school", isNoSchoolWeekday(date));
		cell.classList.toggle("special", Boolean(special));
		cell.classList.toggle("has-overdue", dayItems.some(isOverdue));
		cell.textContent = String(date.getDate());
		cell.title = [special, open ? `${open}` : ""].filter(Boolean).join(" · ");
		cell.setAttribute("aria-pressed", String(iso === selectedDay));
		if (open) {
			const dot = document.createElement("span");
			dot.className = "todo-dot";
			dot.textContent = open > 1 ? String(open) : "";
			cell.append(dot);
		}
		cell.addEventListener("click", () => {
			selectDay(iso);
			render();
		});
		cells.push(cell);
	}
	monthGrid.replaceChildren(...cells);

	// The selected day's tasks go below the grid.
	const date = fromIso(selectedDay);
	dayTitle.textContent = [
		date.toLocaleDateString(locale(), { weekday: "long", month: "long", day: "numeric" }),
		specialDayName(date) ?? (isNoSchoolWeekday(date) ? t("noSchool") : "")
	].filter(Boolean).join(" · ");

	const dayItems = items.filter(item => item.due === selectedDay);
	list.replaceChildren(itemList(dayItems));
	empty.textContent = t("nothingDue");
	empty.hidden = dayItems.length > 0;
}

/* ---------- Whole panel ---------- */

function renderWidget(): void {
	const remaining = items.filter(item => !item.done && !isDraft(item)).length;
	count.textContent = remaining ? String(remaining) : "";
	widget.classList.toggle("overdue", items.some(isOverdue));
}

function render(): void {
	// A blank task that's no longer being edited was never filled in.
	items = items.filter(item => !isDraft(item) || item.id === editingItem);
	renderWidget();
	nav.hidden = view === "list";
	month.hidden = view !== "month";
	list.classList.toggle("week", view === "week");
	// The week table adds tasks by clicking cells, so it hides the form and needs more room.
	form.hidden = view === "week";
	panel.classList.toggle("wide", view === "week");
	for (const [name, button] of Object.entries(viewButtons)) button.setAttribute("aria-pressed", String(name === view));
	if (view === "month") renderMonth();
	else if (view === "week") renderWeek();
	else renderList();
	clearDoneButton.hidden = !items.some(item => item.done);
	exportButton.hidden = items.length === 0;
	resetSizesButton.hidden = view !== "week" || !hasWeekLayout();
}

/** Put the panel's text in the current language. */
export function refreshTodoText(): void {
	title.textContent = t("title");
	widget.setAttribute("aria-label", t("title"));
	labelDragging();
	input.placeholder = t("placeholder");
	dueInput.setAttribute("aria-label", t("dueDate"));
	dueInput.title = t("dueDate");
	addButton.textContent = t("add");
	nextSchoolDayButton.textContent = t("nextSchoolDay");
	for (const [name, button] of Object.entries(viewButtons)) button.textContent = t(name as View);
	fillClassSelect();
	clearDoneButton.textContent = t("clearDone");
	resetSizesButton.title = t("resetSizes");
	resetSizesButton.setAttribute("aria-label", t("resetSizes"));
	exportButton.textContent = t("exportCsv");
	importButton.textContent = t("importCsv");
	showMessage(saveFailed ? t("saveFailed") : "");
	labelCloseButton();
	labelFullScreenButton();
	render();
}

/** Mention dragging only when the boxes can be dragged. */
function labelDragging(): void {
	title.title = areWindowsLocked() ? "" : t("dragToSplit");
	widget.title = [t("title"), title.title].filter(Boolean).join("\n");
}

function labelCloseButton(): void {
	closeButton.title = t(inSplitScreen ? "closeSplit" : "close");
	closeButton.setAttribute("aria-label", closeButton.title);
}

function labelFullScreenButton(): void {
	fullScreenButton.title = t(fullScreen ? "exitFullScreen" : "fullScreen");
	fullScreenButton.setAttribute("aria-label", fullScreenButton.title);
}

/** Options for a class picker: General, each class, Outside School. */
function classOptions(): HTMLOptionElement[] {
	return ["", ...allClassCodes(), OUTSIDE].map(code => new Option(rowName(code), code));
}

/** Fill the form's class picker, keeping the current choice. */
function fillClassSelect(): void {
	const chosen = classSelect.value;
	const options = classOptions();
	classSelect.replaceChildren(...options);
	classSelect.value = options.some(option => option.value === chosen) ? chosen : "";
	classSelect.setAttribute("aria-label", t("classLabel"));
	classSelect.title = t("classLabel");
}

/* ---------- Opening, closing and the setting ---------- */

function setView(next: View): void {
	view = next;
	editingCell = null;
	editingName = null;
	editingItem = null;
	localStorage.setItem(VIEW_KEY, view);
	if (view !== "list") selectDay(selectedDay);
	render();
}

function setOpen(open: boolean): void {
	isOpen = open;
	widget.setAttribute("aria-expanded", String(open));
	if (open) {
		if (!saveFailed) showMessage("");
		if (view !== "list") dueInput.value = selectedDay;
		render();
		panel.hidden = false;
		requestAnimationFrame(() => panel.classList.add("open"));
		input.focus();
	} else {
		editingItem = null;
		panel.classList.remove("open");
		setTimeout(() => {
			if (!isOpen) panel.hidden = true;
		}, 220);
	}
}

function setEnabled(enabled: boolean): void {
	checkbox.checked = enabled;
	widget.hidden = !enabled || inSplitScreen;
	document.querySelectorAll<HTMLElement>(".todo-setting").forEach(setting => {
		setting.hidden = !enabled;
	});
	if (!enabled && isOpen) setOpen(false);
}

function updateFullScreen(): void {
	panel.classList.toggle("full-screen", fullScreen && !inSplitScreen);
	fullScreenButton.hidden = inSplitScreen;
	labelFullScreenButton();
	if (inSplitScreen) return; // splitScreen.ts places the panel
	// Holds the panel so it can't be resized; the CSS for .full-screen does the actual placing.
	setWindowArea(panel, fullScreen ? { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight } : null);
}

export function setTodoInSplitScreen(value: boolean): void {
	const changed = value !== inSplitScreen;
	inSplitScreen = value;
	updateFullScreen();
	if (!changed) return;
	labelCloseButton();
	setEnabled(value || localStorage.getItem(ENABLED_KEY) !== "false");
	setOpen(value);
	// Skip the closing animation, which would flash the panel at its full-screen size.
	if (!value) panel.hidden = true;
}

/** Run `listener` when the to-do list is closed while in the split screen, or turned off in the settings. */
export function onLeaveSplitScreen(listener: () => void): void {
	leaveSplitScreen = listener;
}

function step(direction: 1 | -1): void {
	if (view === "week" && oneDay) {
		// Go to the next day that gets a column (skips hidden weekends; gives up after two weeks).
		let date = addDays(oneDayDate(), direction);
		for (let tries = 0; tries < 14 && !dayIsShown(date); tries++) date = addDays(date, direction);
		selectDay(toIso(date));
	} else if (view === "week") shownWeek = addDays(shownWeek, 7 * direction);
	else shownMonth = new Date(shownMonth.getFullYear(), shownMonth.getMonth() + direction, 1);
	render();
}

export function initTodo(scheduleCalendar: ScheduleCalendar, periodTextMaps: PeriodTextMaps): void {
	calendar = scheduleCalendar;
	periodText = periodTextMaps;
	setEnabled(localStorage.getItem(ENABLED_KEY) !== "false");
	checkbox.addEventListener("change", () => {
		localStorage.setItem(ENABLED_KEY, String(checkbox.checked));
		setEnabled(checkbox.checked);
		if (!checkbox.checked) leaveSplitScreen();
	});
	weekendsCheckbox.checked = showWeekends;
	weekendsCheckbox.addEventListener("change", () => {
		showWeekends = weekendsCheckbox.checked;
		localStorage.setItem(WEEKENDS_KEY, String(showWeekends));
		render();
	});

	widget.addEventListener("click", () => setOpen(!isOpen));
	closeButton.addEventListener("click", () => (inSplitScreen ? leaveSplitScreen() : setOpen(false)));
	fullScreenButton.addEventListener("click", () => {
		fullScreen = !fullScreen;
		localStorage.setItem(FULL_SCREEN_KEY, String(fullScreen));
		updateFullScreen();
	});
	updateFullScreen();
	for (const [name, button] of Object.entries(viewButtons)) button.addEventListener("click", () => setView(name as View));
	navPrev.addEventListener("click", () => step(-1));
	navNext.addEventListener("click", () => step(1));
	// Switch the week view between seven days and one day as the panel gets wider or narrower.
	new ResizeObserver(() => {
		if (panel.hidden) return;
		const narrow = panel.offsetWidth < ONE_DAY_BELOW;
		if (narrow === oneDay) return;
		oneDay = narrow;
		if (view === "week") render();
	}).observe(panel);

	nextSchoolDayButton.addEventListener("click", () => {
		const iso = toIso(nextSchoolDay());
		if (view === "list") dueInput.value = iso;
		else {
			selectDay(iso);
			render();
		}
		input.focus();
	});
	dueInput.addEventListener("change", () => {
		if (view === "list" || !/^\d{4}-\d{2}-\d{2}$/.test(dueInput.value)) return;
		selectDay(dueInput.value);
		render();
	});

	form.addEventListener("submit", event => {
		event.preventDefault();
		const value = input.value.trim();
		if (!value) return;
		const due = /^\d{4}-\d{2}-\d{2}$/.test(dueInput.value) ? dueInput.value : undefined;
		addItem(value, due, classSelect.value);
		input.value = "";
		// In the list, each task starts blank; in the month view, keep adding to the selected day.
		if (view === "list") {
			dueInput.value = "";
			classSelect.value = "";
		}
		render();
	});

	clearDoneButton.addEventListener("click", () => {
		items = items.filter(item => !item.done);
		saveItems();
		render();
	});

	exportButton.addEventListener("click", exportCsv);
	importButton.addEventListener("click", () => importFile.click());
	importFile.addEventListener("change", async () => {
		const file = importFile.files?.[0];
		if (!file) return;
		const csv = await file.text();
		importFile.value = ""; // so the same file can be picked again
		importTodoCsv(csv);
	});

	// Another tab changed the tasks or class names: use its version so this tab doesn't save over it.
	window.addEventListener("storage", event => {
		if (event.key !== ITEMS_KEY && event.key !== NAMES_KEY) return;
		items = loadItems();
		for (const row of Object.keys(customNames)) delete customNames[row];
		Object.assign(customNames, loadNames());
		fillClassSelect();
		render();
	});
	// Closing or reloading mid-edit: leaving the text box saves what was typed in it.
	window.addEventListener("pagehide", () => list.querySelector<HTMLInputElement>(".todo-cell-input")?.blur());

	resetSizesButton.addEventListener("click", () => {
		resetWeekLayout();
		render();
	});
	list.addEventListener("weeksized", () => {
		resetSizesButton.hidden = !hasWeekLayout();
	});

	// Close when clicking somewhere else (unless it's full screen, so the settings can be used) or pressing Escape.
	document.addEventListener("click", event => {
		const target = event.target as Element;
		// Re-rendered rows/days are no longer in the page, so check isConnected before treating them as "outside".
		if (!isOpen || inSplitScreen || fullScreen || !target.isConnected || panel.contains(target) || widget.contains(target)) return;
		setOpen(false);
	});
	document.addEventListener("keydown", event => {
		if (event.key === "Escape" && isOpen && !inSplitScreen) {
			setOpen(false);
			widget.focus();
		}
	});

	// Keep the overdue count and the "class happening now" highlight fresh.
	// Skip the full redraw while something is being edited so its text box isn't thrown away.
	setInterval(() => {
		const isEditing = list.querySelector(".todo-cell-input, .todo-editor") !== null;
		if (isOpen && !isEditing && !isSizingWeek()) render();
		else renderWidget();
	}, 60_000);
	setInterval(() => {
		if (isOpen) updateTimerLines();
	}, 1000);

	refreshTodoText();
	onWindowLockChange(labelDragging);
}
