import "./styles/fonts.css";
import "./styles/theme.css";
import "./styles/style.css";

import { applyNextClassJump, initTestClock } from "./core/clock.ts";
import { byId } from "./core/dom.ts";
import { initCountdown } from "./countdown/countdown.ts";
import { fetchLocalCsv, initDataSourceSelect, loadAllSheets, startGoogleSync } from "./data/source.ts";
import {
	ScheduleCalendar, parseMainSchedule, parsePeriodText, parseSpecialDays, resolveWeekSelection, type CustomSpecialDay
} from "./schedule/model.ts";
import { initPrompt, resetPromptText } from "./schedule/prompt.ts";
import { initAppearance } from "./theme/appearance.ts";
import { initCst } from "./theme/cst.ts";
import { initFontImport } from "./theme/fontImport.ts";
import { loadMediaConfig } from "./theme/mediaConfig.ts";
import { initPresets } from "./theme/presetController.ts";
import { initTicker, restartTicker } from "./ticker.ts";
import { initBackupButtons } from "./ui/backupButtons.ts";
import { initFileDrop } from "./ui/fileDrop.ts";
import { initLanguage, onLanguageChange } from "./ui/i18n.ts";
import {
	addSettingsTooltips, getScheduleSelection, initCustomSpecialDay, initScheduleData, initScheduleSelection,
	initWeekSelector, refreshSettingsText, showScheduleDataStatus
} from "./ui/scheduleSettings.ts";
import { resizeAllDropdowns, resizeAllFileInputs, updateFileInputLayout } from "./ui/settingsLayout.ts";
import { initSettingsMenu } from "./ui/settingsMenu.ts";
import { initNavbar } from "./ui/navbar.ts";
import { initSplitScreen } from "./ui/splitScreen.ts";
import { initTimerBox } from "./ui/timerBox.ts";
import { initWindows } from "./ui/windows.ts";
import { initTodo, refreshTodoText } from "./ui/todo.ts";

function reportScheduleIssue(message: string, detail?: string): void {
	showScheduleDataStatus(message);
	console.warn(detail ? `${message} ${detail}` : message);
}

function savedCustomSpecialDay(): CustomSpecialDay | null {
	const date = localStorage.getItem("customSpecialDayDate");
	const name = localStorage.getItem("customSpecialDayName");
	return date && name ? { date, name } : null;
}

async function start(): Promise<void> {
	initTestClock();
	initDataSourceSelect();
	const [sheets, mediaConfig] = await Promise.all([loadAllSheets(), fetchLocalCsv("Data/MediaConfig.csv")]);
	startGoogleSync();

	// Schedule data
	initScheduleSelection(sheets);
	const selection = getScheduleSelection();
	loadMediaConfig(mediaConfig, selection); // before anything shows a picture or preset
	const main = parseMainSchedule(sheets.mainSchedule, selection, reportScheduleIssue);
	const special = parseSpecialDays(sheets.specialScheduleDays, selection, savedCustomSpecialDay(), reportScheduleIssue);
	const weekSelection = resolveWeekSelection(main, localStorage.getItem("scheduleWeekSelection"));
	localStorage.setItem("scheduleWeekSelection", weekSelection);
	const calendar = new ScheduleCalendar(main, special, weekSelection);
	const periodText = parsePeriodText(sheets.periodText);

	// Language first, so everything below is created in the right language.
	initLanguage(sheets.settingTranslations);
	onLanguageChange(() => {
		addSettingsTooltips();
		resetPromptText();
		restartTicker();
		refreshTodoText();
	});

	// Appearance (imported fonts must exist before the saved font is selected)
	initFontImport();
	initAppearance();
	initNavbar();
	initWindows();
	initCst();
	initTodo(calendar, periodText);
	initTimerBox();
	initSplitScreen();
	initFileDrop();
	initBackupButtons();
	initSettingsMenu();

	// Settings that depend on the data
	initCountdown(sheets.countdown, selection, restartTicker);
	initWeekSelector(main, weekSelection);
	initCustomSpecialDay();
	initScheduleData(sheets);
	initPresets();

	resizeAllDropdowns();
	resizeAllFileInputs();
	updateFileInputLayout();
	refreshSettingsText();

	// The schedule itself
	initPrompt(calendar, periodText);
	applyNextClassJump(date => calendar.scheduleForDate(date));
	initTicker();
}

start().catch(error => {
	const prompt = byId("prompt");
	prompt.dataset.before = "Something went wrong";
	prompt.innerText = "Error";
	prompt.dataset.after = "Try reloading the page";
	console.error(error);
}).finally(() => {
	// Unhide the page (hidden by the inline script in index.html) now that styles and settings are applied.
	// Force a style flush first so the saved colors land while transitions are still off (no fade-in from defaults).
	void document.body.offsetHeight;
	document.getElementById("preload-style")?.remove();
});
