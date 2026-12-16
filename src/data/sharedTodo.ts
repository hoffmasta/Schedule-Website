/*
 * A to-do list shared with a whole campus/grade, such as homework. Backend only: nothing on the page uses this yet.
 * It's read-only and comes from the "SharedTodo" tab of the Google Sheet when the source is "Global",
 * otherwise (or if that fails) from public/Data/SharedTodo.csv. Both have the same columns.
 *
 * It's kept out of SHEETS on purpose: those all load at startup, and one missing tab would turn off Google data.
 */
import { rowMatchesSelection } from "../schedule/model.ts";
import { readDate } from "../ui/todoCsv.ts";
import { parseCsv } from "./csv.ts";
import { fetchGoogleSheet, fetchLocalCsv, getDataSource } from "./source.ts";

const SHEET_NAME = "SharedTodo";
const LOCAL_PATH = "Data/SharedTodo.csv";

export interface SharedTodoItem {
	/** Stays the same when the row is edited, so each person's "done" can be saved under it later. */
	id: string;
	task: string;
	/** "YYYY-MM-DD", or "" for no due date. */
	due: string;
	/** A class code from the schedule ("1".."8"), or "" for none. */
	classCode: string;
	notes: string;
}

/** Rows for the selected campus/grade. Rows without a Task are skipped; a blank Campus or Grade means everyone. */
export function parseSharedTodo(csv: string, selection: string): SharedTodoItem[] {
	const [header = [], ...rows] = parseCsv(csv);
	const names = header.map(name => name.toLowerCase());
	const column = (start: string) => names.findIndex(name => name.startsWith(start));
	const [id, campus, grade, task, due, classCode, notes] =
		["id", "campus", "grade", "task", "due", "class", "notes"].map(column);
	return rows
		.filter(row => row[task] && rowMatchesSelection(["Name", row[campus] ?? "", row[grade] ?? ""], selection))
		.map(row => {
			const date = readDate(row[due] ?? "");
			return {
				id: row[id] || [row[task], date, row[classCode] ?? ""].join("|"),
				task: row[task],
				due: date,
				classCode: row[classCode] ?? "",
				notes: row[notes] ?? ""
			};
		});
}

export async function loadSharedTodo(selection: string): Promise<SharedTodoItem[]> {
	if (getDataSource() === "google") {
		try {
			return parseSharedTodo(await fetchGoogleSheet(SHEET_NAME), selection);
		} catch (error) {
			console.warn(`${(error as Error).message}; using the local shared to-do list.`);
		}
	}
	return parseSharedTodo(await fetchLocalCsv(LOCAL_PATH), selection);
}
