/*
 * Split screen: the timer and the to-do list fill the page next to the navbar, side by side or stacked.
 * Turn it on in the settings, or by dragging the to-do button, to-do panel or timer box to a side of the screen.
 * While it's on, drag either pane to another side to move it, or onto the other pane to swap them.
 * Each pane is one of the movable windows with its place set by setWindowArea (windowControls.ts).
 */
import { byId } from "../core/dom.ts";
import { isSpanish, onLanguageChange, translate } from "./i18n.ts";
import { navbarInsets } from "./navbar.ts";
import { setTimerInSplitScreen } from "./timerBox.ts";
import { onLeaveSplitScreen, setTodoInSplitScreen } from "./todo.ts";
import { MOBILE } from "./windows.ts";
import { setMoveHandlers, setWindowArea } from "./windowControls.ts";

const KEY = "splitScreen";
const GAP = 8; // px around and between panes
const SNAP_DISTANCE = 60; // px from a side of the screen where dropping a pane snaps it there
const CLOSE_SNAP_DISTANCE = 30; // the same for a side the drag started next to, until it moves away from it

/** Like CSS flex-direction, with the timer first: "row" puts the to-do list on the right, "row-reverse" on the left. */
type Direction = "row" | "row-reverse" | "column" | "column-reverse";

const select = byId<HTMLSelectElement>("split-screen");
const timerBox = byId("timer-box");
const todoPanel = byId("todo-panel");
const flipButton = byId<HTMLButtonElement>("split-flip");

/** Where each of `count` panes goes, from left to right or top to bottom. */
function paneAreas(direction: Direction, count: number) {
	const isRow = direction.startsWith("row");
	const insets = navbarInsets();
	const width = document.documentElement.clientWidth - insets.left - insets.right - GAP;
	const height = document.documentElement.clientHeight - insets.top - insets.bottom - GAP;
	const w = isRow ? width / count : width;
	const h = isRow ? height : height / count;
	return Array.from({ length: count }, (_, index) => ({
		x: insets.left + GAP + (isRow ? index * w : 0),
		y: insets.top + GAP + (isRow ? 0 : index * h),
		w: w - GAP,
		h: h - GAP
	}));
}

/** The panes in the order they're shown. */
function panesFor(direction: Direction): HTMLElement[] {
	return direction.endsWith("-reverse") ? [todoPanel, timerBox] : [timerBox, todoPanel];
}

function update(): void {
	// Phones are too small to split.
	const direction = select.value && !MOBILE.matches ? select.value as Direction : null;
	document.body.classList.toggle("split-screen", direction !== null);
	if (direction) {
		const panes = panesFor(direction);
		const areas = paneAreas(direction, panes.length);
		panes.forEach((pane, index) => setWindowArea(pane, areas[index]));
	} else {
		for (const pane of [timerBox, todoPanel]) setWindowArea(pane, null);
	}
	flipButton.hidden = direction === null;
	flipButton.textContent = direction?.startsWith("column") ? "⇅" : "⇄";
	setTimerInSplitScreen(direction !== null);
	setTodoInSplitScreen(direction !== null);
}

function change(): void {
	localStorage.setItem(KEY, select.value);
	update();
}

function choose(value: Direction | ""): void {
	select.value = value;
	// Also runs change() and fits the dropdown to its new text.
	select.dispatchEvent(new Event("change"));
}

/* ---------- Snapping by dragging ---------- */

const inLanguage = (english: string) => (isSpanish() ? translate(english) : english);

const opposite: Record<Direction, Direction> = {
	"row": "row-reverse", "row-reverse": "row", "column": "column-reverse", "column-reverse": "column"
};

/**
 * How close the pointer has to get to each side (left, right, top, bottom) during this drag. Null before a drag.
 * A drag that starts next to a side has to move clearly toward it, so nudging something there doesn't snap it.
 */
let snapDistances: number[] | null = null;

function distancesToSides(x: number, y: number): number[] {
	return [x, document.documentElement.clientWidth - x, y, document.documentElement.clientHeight - y];
}

function updateSnapDistances(x: number, y: number): void {
	const previous = snapDistances;
	snapDistances = distancesToSides(x, y).map((distance, side) => {
		if (distance > SNAP_DISTANCE) return SNAP_DISTANCE;
		return previous ? previous[side] : Math.min(CLOSE_SNAP_DISTANCE, distance - 10);
	});
}

/** The split that dropping `pane` at this point gives, or null if it's just being moved around. */
function snapDirection(pane: HTMLElement, x: number, y: number): Direction | null {
	if (MOBILE.matches) return null;
	const sides: Direction[] = ["row-reverse", "row", "column-reverse", "column"];
	const distances = distancesToSides(x, y);
	const side = sides.find((_, index) => distances[index] <= (snapDistances?.[index] ?? SNAP_DISTANCE));
	// Directions say where the to-do list goes, so the timer's side means the opposite one.
	if (side) return pane === todoPanel ? side : opposite[side];
	if (!select.value) return null;
	const current = select.value as Direction;
	const other = (pane === todoPanel ? timerBox : todoPanel).getBoundingClientRect();
	const isOverOther = x >= other.left && x <= other.right && y >= other.top && y <= other.bottom;
	return isOverOther ? opposite[current] : current;
}

function initSnapping(): void {
	/** Covers the page during a drag, to hold the outline of where the pane will go. */
	const guide = document.createElement("div");
	guide.id = "snap-guide";
	guide.hidden = true;
	const preview = document.createElement("div");
	preview.id = "snap-preview";
	guide.append(preview);
	document.body.append(guide);

	const addHandlers = (windowElement: HTMLElement, pane: HTMLElement) => setMoveHandlers(windowElement, {
		onMove(pointer) {
			guide.hidden = !pointer || MOBILE.matches;
			if (!pointer) return;
			updateSnapDistances(pointer.x, pointer.y);
			const direction = snapDirection(pane, pointer.x, pointer.y);
			const willChange = direction !== null && direction !== select.value;
			preview.hidden = !willChange;
			if (!willChange) return;
			const { x, y, w, h } = paneAreas(direction, 2)[panesFor(direction).indexOf(pane)];
			Object.assign(preview.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
		},
		onDrop(x, y) {
			const direction = snapDirection(pane, x, y);
			snapDistances = null;
			if (direction && direction !== select.value) choose(direction);
			return direction !== null;
		}
	});
	addHandlers(byId("todo-widget"), todoPanel);
	addHandlers(todoPanel, todoPanel);
	addHandlers(timerBox, timerBox);
}

/** Call after the windows, the timer box and the to-do list are set up. */
export function initSplitScreen(): void {
	select.value = localStorage.getItem(KEY) ?? "";
	if (select.selectedIndex < 0) select.value = "";
	select.addEventListener("change", change);
	onLeaveSplitScreen(() => {
		if (select.value) choose("");
	});
	initSnapping();
	flipButton.addEventListener("click", () => choose(opposite[select.value as Direction]));
	const labelFlip = () => {
		flipButton.title = inLanguage("Swap timer and to-do list");
		flipButton.setAttribute("aria-label", flipButton.title);
	};
	labelFlip();
	onLanguageChange(labelFlip);
	MOBILE.addEventListener("change", update);
	window.addEventListener("resize", () => {
		if (document.body.classList.contains("split-screen")) update();
	});
	update();
}
