/*
 * To-do tasks as CSV, for opening in a spreadsheet, keeping as a backup or moving to another computer.
 * Headers stay in English so a file exported in one language can be imported in the other.
 */
import Papa from "papaparse";
import { parseCsv } from "../data/csv.ts";

/** One task's row. Everything is text; blank means not set. */
export interface TodoCsvRow {
	task: string;
	done: boolean;
	/** "YYYY-MM-DD" */
	due: string;
	/** The class's name, for people reading the file. */
	className: string;
	/** The `period` value saved with the task. */
	classCode: string;
	/** "#rrggbb" */
	color: string;
	/** "due", or a number of minutes. */
	timer: string;
}

const HEADERS = ["Task", "Done", "Due", "Class", "Class Code", "Color", "Timer"];

export function todoToCsv(rows: TodoCsvRow[]): string {
	return Papa.unparse({
		fields: HEADERS,
		data: rows.map(row => [row.task, row.done ? "Yes" : "No", row.due, row.className, row.classCode, row.color, row.timer])
	});
}

/** Reads 2026-12-17, or 12/17/2026 (what spreadsheets turn it into). Returns "" if it isn't a real date. */
export function readDate(value: string): string {
	const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
	const slashes = /^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/.exec(value);
	if (!iso && !slashes) return "";
	const [year, month, day] = (iso ? [iso[1], iso[2], iso[3]] : [slashes![3], slashes![1], slashes![2]]).map(Number);
	const date = new Date(year < 100 ? 2000 + year : year, month - 1, day);
	if (date.getMonth() !== month - 1 || date.getDate() !== day) return "";
	return `${date.getFullYear()}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Read a to-do CSV, or null if it doesn't have a Task column. Only Task is required; columns can be in any order. */
export function todoFromCsv(csv: string): TodoCsvRow[] | null {
	const [header = [], ...body] = parseCsv(csv);
	const names = header.map(name => name.toLowerCase());
	if (!names.includes("task")) return null;
	return body.map(columns => {
		const cell = (name: string) => columns[names.indexOf(name)] ?? "";
		const color = cell("color").toLowerCase();
		return {
			task: cell("task").slice(0, 200),
			done: /^(yes|true|done|x|1|s[ií])$/i.test(cell("done")),
			due: readDate(cell("due")),
			className: cell("class"),
			classCode: cell("class code"),
			color: /^#[0-9a-f]{6}$/.test(color) ? color : "",
			timer: cell("timer").toLowerCase()
		};
	}).filter(row => row.task);
}
