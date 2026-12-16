import { parseCsvRow } from "./csv.ts";
import type { SheetKey } from "./sheets.ts";

const requiredHeaders: Record<SheetKey, string[]> = {
	mainSchedule: ["period", "start time", "end time"],
	countdown: ["date", "time"],
	specialScheduleDays: ["date", "hour/period"],
	periodText: ["code", "text"],
	settingTranslations: ["english", "spanish"]
};

/** Work out which kind of CSV an uploaded file is, from its name first and then its header row. */
export function detectUploadedCsvType(text: string, fileName = ""): SheetKey | "" {
	if (!text.trim()) return "";
	const normalizedFileName = fileName.toLowerCase().replace(/[^a-z]/g, "");
	if (normalizedFileName.includes("special")) return "specialScheduleDays";
	if (normalizedFileName.includes("countdown")) return "countdown";
	if (normalizedFileName.includes("periodtext")) return "periodText";
	if (normalizedFileName.includes("settingtranslations") || normalizedFileName.includes("translation")) return "settingTranslations";
	if (normalizedFileName.includes("mainschedule")) return "mainSchedule";

	const headerLine = text.split(/\r?\n/).find(line => line.trim());
	if (!headerLine) return "";
	const header = headerLine
		.replace(/^﻿/, "")
		.replace(/["']/g, "")
		.replace(/\t/g, ",")
		.toLowerCase();
	const has = (pattern: RegExp) => pattern.test(header);
	const hasDate = has(/(?:^|,)\s*date(?:\/s)?(?:\s|,|\()/);

	if (hasDate && has(/(?:^|,)\s*hour\/period\s*(?:,|$)/)) return "specialScheduleDays";
	if (hasDate && has(/(?:^|,)\s*time(?:\s|,|\()/)) return "countdown";
	if (has(/(?:^|,)\s*code\s*(?:,|$)/) && has(/(?:^|,)\s*text(?:\s|,|$)/)) return "periodText";
	if (has(/(?:^|,)\s*english\s*(?:,|$)/) && has(/(?:^|,)\s*spanish\s*(?:,|$)/)) return "settingTranslations";
	if (has(/(?:^|,)\s*day(?:s|\/s)?\s+of the week/)
		&& has(/(?:^|,)\s*hour\/period\s*(?:,|$)/)
		&& has(/(?:^|,)\s*start time\b/)
		&& has(/(?:^|,)\s*end time\b/)) return "mainSchedule";
	return "";
}

/** The columns an uploaded CSV needs for its type but doesn't have. Empty means it's fine. */
export function missingColumns(text: string, sheetKey: SheetKey): string[] {
	const header = text.split(/\r?\n/).find(line => line.trim())?.replace(/^\uFEFF/, "").toLowerCase() ?? "";
	if (sheetKey === "periodText") {
		const columns = parseCsvRow(header);
		const isValid = /^code$/i.test(columns[0] ?? "") && /^text(?:\s|$)/i.test(columns[1] ?? "");
		return isValid ? [] : requiredHeaders.periodText;
	}
	return requiredHeaders[sheetKey].filter(value => !header.includes(value));
}
