/*
 * The settings menu, timer box, countdown box, and to-do list can be moved and resized like windows
 * (see windowControls.ts).
 */
import { byId } from "../core/dom.ts";
import { onLanguageChange, isSpanish, translate } from "./i18n.ts";
import { navbarInsets } from "./navbar.ts";
import { resizeAllDropdowns, updateFileInputLayout } from "./settingsLayout.ts";
import { labelResetButtons, makeWindow, resetAllWindows, setWindowsLocked } from "./windowControls.ts";

const LOCK_KEY = "lockBoxes";
export const MOBILE = window.matchMedia("(max-width: 768px)");
const PANEL_GAP = 12; // px between the to-do button and its panel

/**
 * If the to-do button was moved but the panel wasn't, open the panel next to the button:
 * above it when the button is in the bottom half of the screen, below it otherwise,
 * and lined up with whichever side of the button is closer to the middle.
 */
function placePanelNearWidget(widget: HTMLElement, panel: HTMLElement): void {
	const names = ["--near-left", "--near-right", "--near-top", "--near-bottom", "--near-max-h", "--near-origin"];
	const useNear = widget.classList.contains("win-placed") && !panel.classList.contains("win-placed") && !MOBILE.matches;
	panel.classList.toggle("near-widget", useNear);
	for (const name of names) panel.style.removeProperty(name);
	if (!useNear) return;

	const rect = widget.getBoundingClientRect();
	const vw = document.documentElement.clientWidth;
	const vh = document.documentElement.clientHeight;
	const inBottomHalf = rect.top + rect.height / 2 > vh / 2;
	const inRightHalf = rect.left + rect.width / 2 > vw / 2;

	if (inRightHalf) panel.style.setProperty("--near-right", `${Math.round(vw - rect.right)}px`);
	else panel.style.setProperty("--near-left", `${Math.round(rect.left)}px`);
	if (inBottomHalf) {
		panel.style.setProperty("--near-bottom", `${Math.round(vh - rect.top + PANEL_GAP)}px`);
		panel.style.setProperty("--near-max-h", `${Math.round(rect.top - PANEL_GAP - 10)}px`);
	} else {
		panel.style.setProperty("--near-top", `${Math.round(rect.bottom + PANEL_GAP)}px`);
		panel.style.setProperty("--near-max-h", `${Math.round(vh - rect.bottom - PANEL_GAP - 10)}px`);
	}
	panel.style.setProperty("--near-origin", `${inBottomHalf ? "bottom" : "top"} ${inRightHalf ? "right" : "left"}`);
}

export function initWindows(): void {
	// Settings menu: move it by its grab bar (or its empty background). Desktop only.
	const settingsMenu = byId("settingsMenu");
	makeWindow(settingsMenu, {
		storageKey: "settingsWindow",
		minWidth: 280,
		minHeight: 220,
		// Never over the navbar: that would cover the gear that closes the menu.
		insets: navbarInsets,
		isDragHandle: target => target === settingsMenu || target.classList.contains("window-grip"),
		isDisabled: () => MOBILE.matches,
		addResetButton: button => settingsMenu.querySelector(".window-grip")!.append(button),
		onChange: () => {
			resizeAllDropdowns();
			updateFileInputLayout();
		}
	});

	// Timer box: grab it anywhere.
	makeWindow(byId("timer-box"), {
		storageKey: "timerWindow",
		minWidth: 160,
		minHeight: 90,
		isDragHandle: target => target.closest("button") === null
	});

	// Countdown box: grab it anywhere. It stays square.
	makeWindow(byId("count-down"), {
		storageKey: "countdownWindow",
		minWidth: 90,
		minHeight: 90,
		keepSquare: true,
		isDragHandle: () => true
	});

	// To-do button: like the countdown, grab it anywhere (a plain click still opens the list).
	const todoWidget = byId("todo-widget");
	const todoPanel = byId("todo-panel");
	const placePanel = () => placePanelNearWidget(todoWidget, todoPanel);
	makeWindow(todoWidget, {
		storageKey: "todoWidgetWindow",
		minWidth: 40,
		minHeight: 40,
		keepSquare: true,
		isDragHandle: () => true,
		// A button can't go inside another button, so this one sits over the to-do button's corner.
		addResetButton: button => todoWidget.after(button),
		onChange: () => {
			const reset = todoWidget.nextElementSibling as HTMLElement;
			for (const name of ["--win-x", "--win-y"]) reset.style.setProperty(name, todoWidget.style.getPropertyValue(name));
			placePanel();
		}
	});

	// To-do list panel: move it by its title bar, resize from any edge. Desktop only.
	makeWindow(todoPanel, {
		storageKey: "todoPanelWindow",
		minWidth: 260,
		minHeight: 200,
		isDragHandle: target => target.closest(".todo-header") !== null && target.closest("button") === null,
		isDisabled: () => MOBILE.matches,
		addResetButton: button => byId("todo-close").before(button),
		onChange: placePanel
	});

	// The button can't be measured while it's hidden, so place the panel again right before it opens.
	todoWidget.addEventListener("click", placePanel);

	const lock = byId<HTMLInputElement>("lock-boxes");
	lock.checked = localStorage.getItem(LOCK_KEY) === "true";
	setWindowsLocked(lock.checked);
	lock.addEventListener("change", () => {
		localStorage.setItem(LOCK_KEY, String(lock.checked));
		setWindowsLocked(lock.checked);
	});

	byId("reset-windows").addEventListener("click", resetAllWindows);
	const label = () => {
		const english = "Reset position and size";
		labelResetButtons(isSpanish() ? translate(english) : english);
	};
	label();
	onLanguageChange(label);
}
