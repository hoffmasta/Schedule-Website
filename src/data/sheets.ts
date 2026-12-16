export type SheetKey =
	| "mainSchedule"
	| "countdown"
	| "specialScheduleDays"
	| "periodText"
	| "settingTranslations";

export interface SheetInfo {
	/** Path of the bundled CSV, relative to the site root (served from public/). */
	localPath: string;
	/** Tab name in the Google Sheet. */
	sheetName: string;
}

export const SHEETS: Record<SheetKey, SheetInfo> = {
	mainSchedule: { localPath: "Data/MainSchedule.csv", sheetName: "MainSchedule" },
	countdown: { localPath: "Data/CountDownToDate.csv", sheetName: "CountDownToDate" },
	specialScheduleDays: { localPath: "Data/SpecialScheduleDays.csv", sheetName: "SpecialScheduleDays" },
	periodText: { localPath: "Data/PeriodText.csv", sheetName: "PeriodText" },
	settingTranslations: { localPath: "Data/SettingTranslations.csv", sheetName: "SettingTranslations" }
};

export const SHEET_KEYS = Object.keys(SHEETS) as SheetKey[];

export type SheetTexts = Record<SheetKey, string>;

export function isSheetKey(value: string): value is SheetKey {
	return Object.prototype.hasOwnProperty.call(SHEETS, value);
}
