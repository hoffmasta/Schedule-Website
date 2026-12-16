import Papa from "papaparse";

/**
 * Parse CSV (or tab-separated) text into trimmed rows.
 * Blank lines are skipped. The header row is included as row 0.
 */
export function parseCsv(text: string): string[][] {
	const cleaned = text.replace(/^﻿/, "");
	const firstLine = cleaned.split(/\r?\n/).find(line => line.trim()) ?? "";
	const result = Papa.parse<string[]>(cleaned, {
		delimiter: firstLine.includes("\t") ? "\t" : ",",
		skipEmptyLines: "greedy",
		transform: value => value.trim()
	});
	return result.data;
}

/** Parse a single CSV line into trimmed columns. */
export function parseCsvRow(line: string): string[] {
	return parseCsv(line)[0] ?? [];
}

/** Rows without the header row. */
export function parseCsvBody(text: string): string[][] {
	return parseCsv(text).slice(1);
}
