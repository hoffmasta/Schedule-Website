/* The table on CSV_Upload_Tutorial.html that edits a schedule CSV and downloads it. It never changes the site's data. */
import Papa from "papaparse";
import { byId } from "./core/dom.ts";
import { parseCsv } from "./data/csv.ts";
import { SHEETS, type SheetKey } from "./data/sheets.ts";
import { customCsvKey, fetchLocalCsv } from "./data/source.ts";
import { detectUploadedCsvType, missingColumns } from "./data/uploadDetection.ts";
import { expandScheduleDates } from "./schedule/model.ts";

type MakerKey = Exclude<SheetKey, "settingTranslations">;
type Row = Record<string, string>;
type Problem = [columnId: string, message: string];

interface Column {
	id: string;
	label: string;
	/** Column name in the CSV. */
	header: string;
	/** Finds the column in a file that's opened. */
	match: RegExp;
	width: number;
	/** Copied from the row above when adding a row. */
	repeat?: boolean;
	options?: string[];
	placeholder?: string;
	/** Tidies a value once it's been typed. */
	clean?: (value: string) => string;
}

const TIME = /^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

/** "2:42 pm" -> "14:42". Anything that isn't a 12-hour time is left as typed. */
function to24Hour(value: string): string {
	const match = value.match(/^(1[0-2]|0?[1-9])(:[0-5]\d(?::[0-5]\d)?)?\s*([ap])\.?m\.?$/i);
	if (!match) return value;
	const hour = Number(match[1]) % 12 + (match[3].toLowerCase() === "p" ? 12 : 0);
	return `${hour}${match[2] ?? ":00"}`;
}

/** "12/18/2026" or "dec 18, 2026" -> "December 18, 2026" */
function toLongDate(value: string): string {
	const date = new Date(`${value} 00:00:00`);
	if (!/\b\d{4}\b/.test(value) || Number.isNaN(date.getTime())) return value;
	return date.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

function seconds(time: string): number {
	const [hours, minutes, secs = 0] = time.split(":").map(Number);
	return hours * 3600 + minutes * 60 + secs;
}

const campus: Column = { id: "campus", label: "Campus", header: "Campus", match: /^campus/, width: 100, repeat: true };
const grade: Column = { id: "grade", label: "Grade group", header: "Grade Level Category/Group", match: /^grade/, width: 125, repeat: true };
const period: Column = { id: "period", label: "Period", header: "Hour/Period", match: /period/, width: 100 };
const start: Column = { id: "start", label: "Start", header: "Start Time (24 hr)", match: /^start/, width: 90, placeholder: "8:15", clean: to24Hour };
const end: Column = { id: "end", label: "End", header: "End Time (24 hr)", match: /^end/, width: 90, placeholder: "8:58", clean: to24Hour };
const name: Column = { id: "name", label: "Name", header: "Name", match: /^name$/, width: 190 };
const spanish: Column = { id: "spanish", label: "Name in Spanish", header: "Name in Spanish", match: /spanish/, width: 190 };

const COLUMNS: Record<MakerKey, Column[]> = {
	mainSchedule: [
		campus,
		grade,
		{
			id: "days", label: "Days", header: "Day/s of the Week(M,T,W,Th, and/or F)", match: /^day/, width: 175, repeat: true,
			// Monday, Tuesday and Thursday share a schedule, so they only work together (assignToDayGroup in model.ts).
			options: ["M, T, W, Th, F", "M, T, Th", "W, F", "W", "F", "M, T, W, Th", "M, T, Th, F"]
		},
		{ id: "week", label: "Week", header: "Week", match: /^week$/, width: 70, repeat: true, placeholder: "All" },
		period,
		start,
		end
	],
	specialScheduleDays: [
		{ ...name, repeat: true },
		campus,
		grade,
		{ id: "dates", label: "Dates", header: "Date/s (mm/dd/yyyy)", match: /^date/, width: 230, repeat: true, placeholder: "11/25/2026" },
		period,
		start,
		end,
		{ ...spanish, repeat: true }
	],
	countdown: [
		name,
		campus,
		grade,
		{ id: "date", label: "Date", header: "Date (Month Day, Year)", match: /^date/, width: 180, placeholder: "December 18, 2026", clean: toLongDate },
		{ id: "time", label: "Time", header: "Time (24 hrs)", match: /^time/, width: 100, placeholder: "15:25", clean: to24Hour },
		spanish
	],
	periodText: [
		{ id: "code", label: "Code", header: "Code", match: /^code$/, width: 90 },
		{ id: "text", label: "Text", header: "Text", match: /^text$/, width: 240 },
		{ ...spanish, label: "Text in Spanish", header: "Text in Spanish", width: 240 }
	]
};

/** Each file keeps its edits while you look at another one. */
const tables: Partial<Record<MakerKey, { rows: Row[]; changed: boolean; source: string }>> = {};
let current: MakerKey = "mainSchedule";

const isBlank = (row: Row) => Object.values(row).every(value => !value.trim());

function sortDays(value: string): string {
	const order = ["M", "T", "W", "Th", "F"];
	const days = value.split(",").map(day => day.trim()).filter(Boolean);
	return days.every(day => order.includes(day)) ? order.filter(day => days.includes(day)).join(", ") : value;
}

function readRows(key: MakerKey, csv: string): Row[] {
	const [header = [], ...body] = parseCsv(csv);
	const positions = COLUMNS[key].map(column => header.findIndex(value => column.match.test(value.toLowerCase())));
	return body.map(cells => Object.fromEntries(COLUMNS[key].map((column, index) => {
		const value = cells[positions[index]] ?? "";
		return [column.id, column.id === "days" ? sortDays(value) : value];
	})));
}

/* ---------- Checks: the things that would make the site skip a row or show it wrong ---------- */

function checkTimes(row: Row): Problem[] {
	const problems: Problem[] = [];
	for (const id of ["start", "end"]) {
		if (!TIME.test(row[id])) problems.push([id, row[id] ? `"${row[id]}" isn't a time` : `${id} time is missing`]);
	}
	if (!problems.length && seconds(row.end) <= seconds(row.start)) problems.push(["end", "ends before it starts (afternoon times need 13:00 and up)"]);
	return problems;
}

function checkDates(value: string): Problem[] {
	if (!value) return [["dates", "date is missing"]];
	const bad = value.split(",").find(part =>
		!/^\s*\d{1,2}\/\d{1,2}\/\d{4}(\s*-\s*\d{1,2}\/\d{1,2}\/\d{4})?\s*$/.test(part) || !expandScheduleDates(part).length);
	return bad === undefined ? [] : [["dates", bad.trim() ? `"${bad.trim()}" isn't a date like 11/25/2026` : "there's an extra comma in the dates"]];
}

/** getCsvCampusAndGrade (model.ts) tells campuses from grade groups by these words. */
const GRADE_WORDS = /school|grade|middle|elementary|junior|senior|freshman|sophomore/i;

function checkCampus(row: Row): Problem[] {
	return GRADE_WORDS.test(row.campus) ? [["campus", "the campus can't have a word like School or Grade in it"]] : [];
}

function checkRow(key: MakerKey, row: Row): Problem[] {
	const need = (id: string, label: string): Problem[] => row[id] ? [] : [[id, `${label} is missing`]];
	switch (key) {
	case "mainSchedule":
		return [
			...(row.grade && !GRADE_WORDS.test(row.grade)
				? [["grade", "the grade group needs a word like School, Grade or Elementary in it"] as Problem]
				: []),
			...(!row.days || COLUMNS.mainSchedule[2].options!.includes(row.days)
				? need("days", "days")
				: [["days", "Monday, Tuesday and Thursday have to be listed together"] as Problem]),
			...need("period", "period"),
			...checkTimes(row)
		];
	case "specialScheduleDays": {
		const problems = [...need("name", "name"), ...checkCampus(row), ...checkDates(row.dates)];
		if (/^normal( schedule)?$/i.test(row.period)) {
			if (row.start || row.end) problems.push(["period", "Normal keeps the usual times, so these times are ignored"]);
		} else if (row.period) {
			problems.push(...checkTimes(row));
		} else if (row.start || row.end) {
			problems.push(["period", "period is missing"]);
		}
		return problems;
	}
	case "countdown": {
		const validDate = /\b\d{4}\b/.test(row.date) && !Number.isNaN(new Date(`${row.date} 00:00:00`).getTime());
		return [
			...need("name", "name"),
			...checkCampus(row),
			...(row.date && !validDate ? [["date", `"${row.date}" isn't a date like December 18, 2026`] as Problem] : need("date", "date")),
			...(row.time && !TIME.test(row.time) ? [["time", `"${row.time}" isn't a time`] as Problem] : need("time", "time"))
		];
	}
	case "periodText":
		return [...need("code", "code"), ...need("text", "text")];
	}
}

/* ---------- Page ---------- */

function setStatus(message: string): void {
	byId("maker-status").textContent = message;
}

function showProblems(): void {
	const rows = tables[current]?.rows ?? [];
	const messages: string[] = [];
	const tableRows = document.querySelectorAll<HTMLTableRowElement>("#maker-table tbody tr");
	rows.forEach((row, index) => {
		const problems = isBlank(row) ? [] : checkRow(current, row);
		tableRows[index]?.querySelectorAll<HTMLElement>("[data-column]").forEach(field => {
			field.setAttribute("aria-invalid", String(problems.some(([id]) => id === field.dataset.column)));
		});
		if (problems.length) messages.push(`Row ${index + 1}: ${problems.map(([, message]) => message).join("; ")}.`);
	});

	const box = byId("maker-problems");
	box.hidden = messages.length === 0;
	box.querySelector("p")!.textContent = messages.length === 1 ? "Fix this row before uploading:" : `Fix these ${messages.length} rows before uploading:`;
	box.querySelector("ul")!.replaceChildren(...messages.map(message => {
		const item = document.createElement("li");
		item.textContent = message;
		return item;
	}));
	byId<HTMLButtonElement>("maker-download").disabled = rows.every(isBlank);
}

function createField(column: Column, row: Row, rowNumber: number): HTMLElement {
	let field: HTMLInputElement | HTMLSelectElement;
	if (column.options) {
		field = document.createElement("select");
		// Keep a value from an opened file even if it's not one of the choices.
		for (const value of new Set([row[column.id], ...column.options])) field.add(new Option(value, value));
	} else {
		field = document.createElement("input");
		field.type = "text";
		field.autocomplete = "off";
		field.spellcheck = false;
		field.placeholder = column.placeholder ?? "";
	}
	field.value = row[column.id];
	field.dataset.column = column.id;
	field.setAttribute("aria-label", `${column.label}, row ${rowNumber}`);
	field.addEventListener("input", () => {
		row[column.id] = field.value;
		tables[current]!.changed = true;
	});
	field.addEventListener("change", () => {
		const value = field.value.trim();
		field.value = row[column.id] = column.clean?.(value) ?? value;
		showProblems();
	});
	return field;
}

function render(): void {
	const { rows } = tables[current]!;
	const columns = COLUMNS[current];
	const table = byId<HTMLTableElement>("maker-table");
	table.replaceChildren();

	const header = table.createTHead().insertRow();
	for (const label of ["", ...columns.map(column => column.label), ""]) {
		const cell = document.createElement("th");
		cell.scope = "col";
		cell.textContent = label;
		header.append(cell);
	}

	const body = table.createTBody();
	rows.forEach((row, index) => {
		const line = body.insertRow();
		const number = line.insertCell();
		number.className = "row-number";
		number.textContent = String(index + 1);
		for (const column of columns) {
			const cell = line.insertCell();
			cell.style.minWidth = `${column.width}px`;
			cell.append(createField(column, row, index + 1));
		}
		const remove = document.createElement("button");
		remove.type = "button";
		remove.textContent = "X";
		remove.title = "Remove row";
		remove.setAttribute("aria-label", `Remove row ${index + 1}`);
		remove.addEventListener("click", () => {
			rows.splice(index, 1);
			tables[current]!.changed = true;
			render();
			const buttons = document.querySelectorAll<HTMLButtonElement>("#maker-table td button");
			(buttons[Math.min(index, buttons.length - 1)] ?? byId("maker-add")).focus();
		});
		line.insertCell().append(remove);
	});
	showProblems();
}

/** Show a file's table, loading what the site has now unless it's already open. */
async function show(key: MakerKey): Promise<void> {
	current = key;
	byId<HTMLSelectElement>("maker-type").value = key;
	if (!tables[key]) {
		const uploaded = localStorage.getItem(customCsvKey(key))?.trim();
		const csv = uploaded || await fetchLocalCsv(SHEETS[key].localPath);
		const source = uploaded
			? "This is the CSV you uploaded."
			: csv ? "This is the site's built-in file." : "The site's file couldn't be loaded, so this starts empty.";
		tables[key] ??= { rows: readRows(key, csv), changed: false, source };
	}
	if (current !== key) return; // another file was picked while this one loaded
	setStatus(tables[key].source);
	render();
}

async function openFile(file: File): Promise<void> {
	let text: string;
	try {
		text = await file.text();
	} catch {
		setStatus(`${file.name} couldn't be read.`);
		return;
	}
	const key = detectUploadedCsvType(text, file.name) || current;
	if (key === "settingTranslations") {
		setStatus("The table doesn't do Spanish Translations. Edit that file in a spreadsheet.");
		return;
	}
	const missing = missingColumns(text, key);
	if (missing.length) {
		setStatus(`${file.name} wasn't opened. It has no column for: ${missing.join(", ")}.`);
		return;
	}
	if (!confirmLoss(key)) return;
	tables[key] = { rows: readRows(key, text), changed: false, source: `Opened ${file.name}.` };
	await show(key);
}

function confirmLoss(key: MakerKey): boolean {
	return !tables[key]?.changed || window.confirm("This replaces the edits you've made to this table. Continue?");
}

function addRow(): void {
	const { rows } = tables[current]!;
	const above = rows.at(-1);
	rows.push(Object.fromEntries(COLUMNS[current].map(column => [column.id, column.repeat ? above?.[column.id] ?? "" : ""])));
	tables[current]!.changed = true;
	render();
	// Go to the first cell that still needs typing.
	const fields = [...document.querySelectorAll<HTMLInputElement>("#maker-table tbody tr:last-child [data-column]")];
	(fields.find(field => !field.value) ?? fields[0]).focus();
}

function download(): void {
	const columns = COLUMNS[current];
	const table = tables[current]!;
	const csv = Papa.unparse([
		columns.map(column => column.header),
		...table.rows.filter(row => !isBlank(row)).map(row => columns.map(column => row[column.id].trim()))
	]);
	// The BOM makes Excel read accents correctly; the site ignores it.
	const url = URL.createObjectURL(new Blob(["﻿", csv], { type: "text/csv;charset=utf-8" }));
	const link = document.createElement("a");
	link.href = url;
	link.download = SHEETS[current].localPath.split("/").pop()!; // the upload recognizes the file by this name
	link.click();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
	table.changed = false;
	setStatus(`Downloaded ${link.download}.`);
}

const fileInput = byId<HTMLInputElement>("maker-file");
byId("maker-type").addEventListener("change", event => void show((event.target as HTMLSelectElement).value as MakerKey));
byId("maker-open").addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", async () => {
	const file = fileInput.files?.[0];
	if (file) await openFile(file);
	fileInput.value = "";
});
byId("maker-reset").addEventListener("click", () => {
	if (!confirmLoss(current)) return;
	delete tables[current];
	void show(current);
});
byId("maker-clear").addEventListener("click", () => {
	if (!confirmLoss(current)) return;
	tables[current] = { rows: [], changed: false, source: "Empty table." };
	void show(current).then(addRow);
});
byId("maker-add").addEventListener("click", addRow);
byId("maker-download").addEventListener("click", download);
window.addEventListener("beforeunload", event => {
	if (Object.values(tables).some(table => table.changed)) event.preventDefault();
});

void show("mainSchedule");
