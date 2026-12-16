/*
 * The navbar can sit on any side of the screen and be made thicker or thinner.
 * Drag its inner edge to resize it (double-click to undo). Pick its side in the settings, or drag the bar there.
 *
 * Passed to CSS as --navbar-size and <html data-navbar-side="...">. Everything else stays clear of the bar
 * with the CSS variables --nav-top/right/bottom/left, or navbarInsets() here.
 */
import { byId } from "../core/dom.ts";
import { onLanguageChange, isSpanish, translate } from "./i18n.ts";
import { areWindowsLocked } from "./windowControls.ts";

const SIZE_KEY = "navbarSize";
const SIDE_KEY = "navbarSide";
const DEFAULT_SIZE = 56; // px
const MIN_SIZE = 32;
const MAX_SIZE = 140;
const EDGE = 8; // px to keep clear past the bar: it has a 7px lighter strip along its edge
const MOVE_THRESHOLD = 4; // px the pointer must move before a press becomes a drag
const ICON_MARGIN = 20; // px around each icon where a press doesn't move the bar, in case the icon was just missed
const DOCK_DISTANCE = 0.25; // how much of the screen's width/height counts as being at a side

const SIDES = ["top", "bottom", "left", "right"] as const;
type Side = typeof SIDES[number];
export type Insets = Record<Side, number>;

const root = document.documentElement;
const navbar = byId("navbar");
const handle = byId("navbar-resize");
const icons = [byId("import-box"), byId("allsun")];
const select = byId<HTMLSelectElement>("navbar-side");

let side: Side = "top";
let size = DEFAULT_SIZE;

const isVertical = () => side === "left" || side === "right";

/** Small screens get a thinner bar, without changing the saved size. */
function shownSize(): number {
	const room = isVertical() ? root.clientWidth : root.clientHeight;
	return Math.max(MIN_SIZE, Math.min(size, MAX_SIZE, Math.round(room * 0.3)));
}

/** How much of each side of the screen the navbar takes up, in px. */
export function navbarInsets(): Insets {
	return { top: 0, bottom: 0, left: 0, right: 0, [side]: shownSize() + EDGE };
}

function apply(): void {
	root.dataset.navbarSide = side;
	root.style.setProperty("--navbar-size", `${shownSize()}px`);
}

/** Show the change, and let the boxes and split screen fit themselves around the bar again. */
function update(): void {
	apply();
	window.dispatchEvent(new Event("resize"));
}

function saveSize(): void {
	if (size === DEFAULT_SIZE) localStorage.removeItem(SIZE_KEY);
	else localStorage.setItem(SIZE_KEY, String(size));
}

function setSide(value: Side): void {
	if (value === side) return;
	select.value = value;
	// Also runs the change listener below and fits the dropdown to its new text.
	select.dispatchEvent(new Event("change"));
}

/** The side the pointer is near, or null in the middle of the screen. */
function sideAt(x: number, y: number): Side | null {
	const distances: Insets = {
		left: x / root.clientWidth, right: 1 - x / root.clientWidth,
		top: y / root.clientHeight, bottom: 1 - y / root.clientHeight
	};
	const nearest = SIDES.reduce((best, other) => (distances[other] < distances[best] ? other : best));
	return distances[nearest] <= DOCK_DISTANCE ? nearest : null;
}

/** Whether a press here moves the bar: only on its empty space, and not right next to an icon. */
function canMoveFrom(event: PointerEvent): boolean {
	return event.target === navbar && !icons.some(icon => {
		const { left, right, top, bottom } = icon.getBoundingClientRect();
		return event.clientX >= left - ICON_MARGIN && event.clientX <= right + ICON_MARGIN
			&& event.clientY >= top - ICON_MARGIN && event.clientY <= bottom + ICON_MARGIN;
	});
}

/** Runs onMove while `element` is dragged. `start` says whether a press starts a drag. */
function addDrag(element: HTMLElement, start: (event: PointerEvent) => boolean, onMove: (event: PointerEvent) => void, onEnd?: () => void): void {
	element.addEventListener("pointerdown", down => {
		// Already handled: the press is on the edge of a box next to the bar (windowControls.ts).
		if (down.button !== 0 || down.defaultPrevented || areWindowsLocked() || !start(down)) return;
		down.preventDefault();
		let moved = false;
		const move = (event: PointerEvent) => {
			if (event.pointerId !== down.pointerId) return;
			if (!moved && Math.hypot(event.clientX - down.clientX, event.clientY - down.clientY) < MOVE_THRESHOLD) return;
			moved = true;
			element.classList.add("active");
			onMove(event);
		};
		const end = (event: PointerEvent) => {
			if (event.pointerId !== down.pointerId) return;
			element.classList.remove("active");
			element.removeEventListener("pointermove", move);
			element.removeEventListener("pointerup", end);
			element.removeEventListener("pointercancel", end);
			if (!moved) return;
			onEnd?.();
			// A drag isn't also a click (which would close the settings menu).
			const swallow = (click: Event) => click.stopPropagation();
			window.addEventListener("click", swallow, true);
			setTimeout(() => window.removeEventListener("click", swallow, true), 0);
		};
		element.setPointerCapture(down.pointerId);
		element.addEventListener("pointermove", move);
		element.addEventListener("pointerup", end);
		element.addEventListener("pointercancel", end);
	});
}

/** Call before initWindows, so the boxes know where the bar is when they're placed. */
export function initNavbar(): void {
	const savedSize = Number(localStorage.getItem(SIZE_KEY));
	if (savedSize >= MIN_SIZE && savedSize <= MAX_SIZE) size = savedSize;
	side = SIDES.find(other => other === localStorage.getItem(SIDE_KEY)) ?? "top";
	select.value = side;
	apply();
	window.addEventListener("resize", apply);

	select.addEventListener("change", () => {
		side = select.value as Side;
		localStorage.setItem(SIDE_KEY, side);
		update();
	});

	let startSize = 0;
	let startX = 0;
	let startY = 0;
	addDrag(handle, event => {
		startSize = shownSize();
		startX = event.clientX;
		startY = event.clientY;
		return true;
	}, event => {
		const distance = isVertical() ? event.clientX - startX : event.clientY - startY;
		const grown = side === "top" || side === "left" ? distance : -distance;
		size = Math.round(Math.max(MIN_SIZE, Math.min(startSize + grown, MAX_SIZE)));
		update();
	}, saveSize);
	const resetSize = () => {
		size = DEFAULT_SIZE;
		saveSize();
		update();
	};
	handle.addEventListener("dblclick", () => {
		if (!areWindowsLocked()) resetSize();
	});

	addDrag(navbar, canMoveFrom, event => {
		const next = sideAt(event.clientX, event.clientY);
		if (next) setSide(next);
	});
	// Only show the move cursor where a press would move the bar.
	navbar.addEventListener("pointermove", event => {
		if (event.buttons === 0) navbar.style.cursor = canMoveFrom(event) ? "" : "default";
	});

	byId("reset-windows").addEventListener("click", () => {
		resetSize();
		setSide("top");
	});

	const label = () => {
		const english = "Drag to resize, double-click to undo";
		handle.title = isSpanish() ? translate(english) : english;
	};
	label();
	onLanguageChange(label);
}
