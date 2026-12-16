/*
 * The optional to-do list: a small widget in the bottom-right corner that opens a panel.
 * Tasks can have a due date. The panel shows them as a grouped list (Overdue, Today, ...), a week, or a month.
 * The week view is a table of the main classes (numbered periods) by day, from the main schedule and special days.
 */
import { getScheduleNow } from "../core/clock.ts";
import { byId } from "../core/dom.ts";
import { dateKey, periodLabel, splitPeriodCode, toMinutes, type PeriodTextMaps, type ScheduleCalendar } from "../schedule/model.ts";
import { isSpanish } from "./i18n.ts";

interface TodoItem {
	id: string;
	text: string;
	done: boolean;
	/** Local date as "YYYY-MM-DD" (the same format as <input type="date">). */
	due?: string;
	/** A class period code ("1".."8"), OUTSIDE for outside-of-school tasks, or unset for general tasks. */
	period?: string;
}

/** `period` value for tasks that aren't for school. */
const OUTSIDE = "outside";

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
const DAY_MS = 24 * 60 * 60 * 1000;

const WEEKENDS_KEY = "todoShowWeekends";
const checkbox = byId<HTMLInputElement>("todo-enabled");
const weekendsCheckbox = byId<HTMLInputElement>("todo-weekends");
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
	clearDone: ["Clear Done", "Borrar completadas"],
	close: ["Close", "Cerrar"],
	remove: ["Remove", "Eliminar"],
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
	const schedule = calendar?.scheduleForDate(date) ?? {};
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

function className(code: string): string {
	return periodLabel(periodText, code, isSpanish());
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
	return period === OUTSIDE ? t("outside") : className(period);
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

/* ---------- Storage & state ---------- */

function loadItems(): TodoItem[] {
	try {
		const parsed: unknown = JSON.parse(localStorage.getItem(ITEMS_KEY) || "[]");
		if (!Array.isArray(parsed)) return [];
		return parsed.filter((item): item is TodoItem =>
			item && typeof item.id === "string" && typeof item.text === "string" && typeof item.done === "boolean"
			&& (item.due === undefined || (typeof item.due === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.due)))
			&& (item.period === undefined || typeof item.period === "string"));
	} catch {
		return [];
	}
}

function loadView(): View {
	const saved = localStorage.getItem(VIEW_KEY);
	return saved === "week" || saved === "month" ? saved : "list";
}

let items: TodoItem[] = loadItems();
let isOpen = false;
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

function saveItems(): void {
	localStorage.setItem(ITEMS_KEY, JSON.stringify(items));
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

	const label = document.createElement("label");
	const check = document.createElement("input");
	check.type = "checkbox";
	check.checked = item.done;
	check.addEventListener("change", () => {
		item.done = check.checked;
		saveItems();
		render();
	});
	const span = document.createElement("span");
	span.className = "todo-text";
	span.textContent = item.text;
	label.append(check, span);
	row.append(label);

	const tags = [showClass ? periodTagText(item.period) : "", showDate && item.due ? shortDate(item.due) : ""].filter(Boolean);
	if (tags.length) {
		const chip = document.createElement("span");
		chip.className = "todo-due";
		chip.textContent = tags.join(" · ");
		row.append(chip);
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
	return row;
}

function itemList(dayItems: TodoItem[], options: ItemOptions = {}): HTMLUListElement {
	const ul = document.createElement("ul");
	ul.append(...dayItems.map(item => renderItem(item, options)));
	return ul;
}

function addItem(text: string, due: string | undefined, period: string | undefined): void {
	items.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, text, done: false, due, period: period || undefined });
	saveItems();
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
	const toDay = (date: Date) => ({ date, iso: toIso(date), classes: new Map(mainClasses(date).map(period => [period.code, period])) });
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
	const rows: string[] = [...classCodes].sort((a, b) => Number(a) - Number(b));
	const hasGeneral = items.some(item => item.due && weekIsos.has(item.due) && (!item.period || (item.period !== OUTSIDE && !classCodes.has(item.period))));
	if (hasGeneral) rows.push("");
	rows.push(OUTSIDE);

	const table = document.createElement("table");
	table.className = "todo-week-table";
	table.classList.toggle("one-day", oneDay);

	const headRow = document.createElement("tr");
	headRow.append(document.createElement("th"));
	for (const day of days) {
		const th = document.createElement("th");
		th.scope = "col";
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
	const thead = document.createElement("thead");
	thead.append(headRow);

	const tbody = document.createElement("tbody");
	for (const row of rows) {
		const tr = document.createElement("tr");
		tr.className = row === OUTSIDE ? "todo-row-outside" : row === "" ? "todo-row-general" : "";
		const th = document.createElement("th");
		th.scope = "row";
		th.textContent = row === OUTSIDE ? t("outside") : row === "" ? t("general") : className(row);
		tr.append(th);

		for (const day of days) {
			const period = day.classes.get(row);
			const isClassRow = row !== OUTSIDE && row !== "";
			const canAdd = !isClassRow || Boolean(period);
			const cellItems = items.filter(item => item.due === day.iso && (row === ""
				? !item.period || (item.period !== OUTSIDE && !classCodes.has(item.period))
				: item.period === row));

			const td = document.createElement("td");
			td.classList.toggle("today", day.iso === todayIso);
			td.classList.toggle("disabled", !canAdd);
			if (period) {
				const time = document.createElement("div");
				time.className = "todo-cell-time";
				time.textContent = `${clockText(period.start)}–${clockText(period.end)}${period.extra ? ` + ${period.extra}` : ""}`;
				td.append(time);
			}
			if (cellItems.length) td.append(itemList(cellItems, { showClass: false, compact: true }));

			const isEditing = editingCell?.iso === day.iso && editingCell.row === row;
			if (isEditing) td.append(cellInput(day.iso, row));
			if (canAdd && !isEditing) {
				td.tabIndex = 0;
				td.title = t("clickToAdd");
				const open = () => {
					editingCell = { iso: day.iso, row };
					selectedDay = day.iso;
					render();
				};
				td.addEventListener("click", event => {
					// Clicks on a task's checkbox or X shouldn't open the input.
					if ((event.target as Element).closest(".todo-item")) return;
					open();
				});
				td.addEventListener("keydown", event => {
					if (event.key !== "Enter" && event.key !== " ") return;
					event.preventDefault();
					open();
				});
			} else if (!canAdd) {
				td.title = t("noClass");
			}
			tr.append(td);
		}
		tbody.append(tr);
	}
	table.append(thead, tbody);
	list.replaceChildren(table);
	empty.hidden = true;
	list.querySelector<HTMLInputElement>(".todo-cell-input")?.focus();
}

/** The little text box that appears in a table cell after clicking it. */
function cellInput(iso: string, row: string): HTMLInputElement {
	const field = document.createElement("input");
	field.type = "text";
	field.className = "todo-cell-input";
	field.maxLength = 200;
	field.placeholder = t("placeholder");
	let finished = false;
	const finish = (save: boolean) => {
		if (finished) return;
		finished = true;
		const value = field.value.trim();
		if (save && value) addItem(value, iso, row);
		editingCell = null;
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
	field.addEventListener("blur", () => {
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
	const remaining = items.filter(item => !item.done).length;
	count.textContent = remaining ? String(remaining) : "";
	widget.classList.toggle("overdue", items.some(isOverdue));
}

function render(): void {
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
}

/** Put the panel's text in the current language. */
export function refreshTodoText(): void {
	title.textContent = t("title");
	widget.setAttribute("aria-label", t("title"));
	widget.title = t("title");
	input.placeholder = t("placeholder");
	dueInput.setAttribute("aria-label", t("dueDate"));
	dueInput.title = t("dueDate");
	addButton.textContent = t("add");
	nextSchoolDayButton.textContent = t("nextSchoolDay");
	for (const [name, button] of Object.entries(viewButtons)) button.textContent = t(name as View);
	fillClassSelect();
	clearDoneButton.textContent = t("clearDone");
	closeButton.setAttribute("aria-label", t("close"));
	closeButton.title = t("close");
	render();
}

/** Options for the form's class picker: General, each class, Outside School. Keeps the current choice. */
function fillClassSelect(): void {
	const chosen = classSelect.value;
	const options: Array<[string, string]> = [
		["", t("general")],
		...allClassCodes().map((code): [string, string] => [code, className(code)]),
		[OUTSIDE, t("outside")]
	];
	classSelect.replaceChildren(...options.map(([value, label]) => {
		const option = document.createElement("option");
		option.value = value;
		option.textContent = label;
		return option;
	}));
	classSelect.value = options.some(([value]) => value === chosen) ? chosen : "";
	classSelect.setAttribute("aria-label", t("classLabel"));
	classSelect.title = t("classLabel");
}

/* ---------- Opening, closing and the setting ---------- */

function setView(next: View): void {
	view = next;
	editingCell = null;
	localStorage.setItem(VIEW_KEY, view);
	if (view !== "list") selectDay(selectedDay);
	render();
}

function setOpen(open: boolean): void {
	isOpen = open;
	widget.setAttribute("aria-expanded", String(open));
	if (open) {
		if (view !== "list") dueInput.value = selectedDay;
		render();
		panel.hidden = false;
		requestAnimationFrame(() => panel.classList.add("open"));
		input.focus();
	} else {
		panel.classList.remove("open");
		setTimeout(() => {
			if (!isOpen) panel.hidden = true;
		}, 220);
	}
}

function setEnabled(enabled: boolean): void {
	checkbox.checked = enabled;
	widget.hidden = !enabled;
	document.querySelectorAll<HTMLElement>(".todo-setting").forEach(setting => {
		setting.hidden = !enabled;
	});
	if (!enabled && isOpen) setOpen(false);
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
	setEnabled(localStorage.getItem(ENABLED_KEY) === "true");
	checkbox.addEventListener("change", () => {
		localStorage.setItem(ENABLED_KEY, String(checkbox.checked));
		setEnabled(checkbox.checked);
	});
	weekendsCheckbox.checked = showWeekends;
	weekendsCheckbox.addEventListener("change", () => {
		showWeekends = weekendsCheckbox.checked;
		localStorage.setItem(WEEKENDS_KEY, String(showWeekends));
		render();
	});

	widget.addEventListener("click", () => setOpen(!isOpen));
	closeButton.addEventListener("click", () => setOpen(false));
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

	// Close when clicking somewhere else or pressing Escape.
	document.addEventListener("click", event => {
		const target = event.target as Element;
		// Re-rendered rows/days are no longer in the page, so check isConnected before treating them as "outside".
		if (!isOpen || !target.isConnected || panel.contains(target) || widget.contains(target)) return;
		setOpen(false);
	});
	document.addEventListener("keydown", event => {
		if (event.key === "Escape" && isOpen) {
			setOpen(false);
			widget.focus();
		}
	});

	// Keep the overdue count and the "class happening now" highlight fresh.
	// Skip the full redraw while typing in a table cell so the text box isn't thrown away.
	setInterval(() => (isOpen && !editingCell ? render() : renderWidget()), 60_000);

	refreshTodoText();
}
