/*
 * Makes an element act like a window: drag it to move it, drag any edge or corner to resize it.
 * The placement is saved, and double-clicking an edge puts it back where it started.
 *
 * Placement is passed to CSS as --win-x, --win-y, --win-w, --win-h plus the class "win-placed",
 * so each element's CSS decides how to use it (and media queries can ignore it on small screens).
 *
 * The resize zone reaches a little outside each edge as well as inside it, like a desktop window,
 * so the pointer is tracked on the whole document rather than only on the element.
 */

const EDGE_INSIDE = 14; // px inside an edge that grabs it (less on small elements, see edgesAt)
const EDGE_OUTSIDE = 10; // px outside an edge that grabs it
const MOVE_THRESHOLD = 4; // px the pointer must move before a press becomes a drag

type Placement = { x: number; y: number; w: number; h: number };
type Edges = { left: boolean; right: boolean; top: boolean; bottom: boolean };

export interface WindowOptions {
	/** localStorage key for the saved placement. */
	storageKey: string;
	minWidth: number;
	minHeight: number;
	/** Keep width and height equal; the CSS sizes the element from --win-h (or --win-w). */
	keepSquare?: boolean;
	/** Whether a press on this target (away from the edges) should move the window. */
	isDragHandle: (target: Element) => boolean;
	/** Turn moving/resizing off, e.g. on small screens. */
	isDisabled?: () => boolean;
	/** Called after the placement changes. */
	onChange?: () => void;
}

interface Win {
	el: HTMLElement;
	options: WindowOptions;
	square: boolean;
	/** Save (or with null, clear) the placement and show it. */
	setPlacement: (p: Placement | null, save: boolean) => void;
}

interface Drag {
	win: Win;
	mode: "move" | "resize";
	edges: Edges;
	startX: number;
	startY: number;
	start: Placement;
	latest: Placement | null;
	moved: boolean;
	pointerId: number;
}

const windows: Win[] = [];
let drag: Drag | null = null;
let suppressNextClick = false;

/* While hovering an edge or dragging, show the resize cursor everywhere (it may be over another element). */
const cursorStyle = document.createElement("style");
document.head.append(cursorStyle);
function setGlobalCursor(cursor: string): void {
	const css = cursor ? `* { cursor: ${cursor} !important; }` : "";
	if (cursorStyle.textContent !== css) cursorStyle.textContent = css;
}

function cursorFor(e: Edges): string {
	if ((e.left && e.top) || (e.right && e.bottom)) return "nwse-resize";
	if ((e.right && e.top) || (e.left && e.bottom)) return "nesw-resize";
	if (e.left || e.right) return "ew-resize";
	if (e.top || e.bottom) return "ns-resize";
	return "";
}

const anyEdge = (e: Edges) => e.left || e.right || e.top || e.bottom;

/** Which edges the point grabs, or null if it's not near the element at all. */
function edgesAt(rect: DOMRect, x: number, y: number): Edges | null {
	if (x < rect.left - EDGE_OUTSIDE || x > rect.right + EDGE_OUTSIDE) return null;
	if (y < rect.top - EDGE_OUTSIDE || y > rect.bottom + EDGE_OUTSIDE) return null;
	// Small elements (like the to-do button) keep most of their middle free for moving.
	const inside = Math.min(EDGE_INSIDE, rect.width * 0.2, rect.height * 0.2);
	return {
		left: x <= rect.left + inside,
		right: x >= rect.right - inside,
		top: y <= rect.top + inside,
		bottom: y >= rect.bottom - inside
	};
}

function isShown(el: HTMLElement): boolean {
	if (typeof el.checkVisibility === "function") {
		return el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
	}
	const style = getComputedStyle(el);
	return el.getClientRects().length > 0 && style.visibility !== "hidden" && style.opacity !== "0";
}

/** Keep the window fully on screen (and no bigger than the screen). */
function fitToViewport(p: Placement, square: boolean): Placement {
	const vw = document.documentElement.clientWidth;
	const vh = document.documentElement.clientHeight;
	let w = Math.min(p.w, vw);
	let h = Math.min(p.h, vh);
	if (square) w = h = Math.min(w, h);
	return {
		w, h,
		x: Math.min(Math.max(p.x, 0), vw - w),
		y: Math.min(Math.max(p.y, 0), vh - h)
	};
}

function loadPlacement(key: string): Placement | null {
	try {
		const saved = JSON.parse(localStorage.getItem(key) ?? "null");
		if (saved && ["x", "y", "w", "h"].every(k => Number.isFinite(saved[k]))) return saved;
	} catch { /* ignore bad saved data */ }
	return null;
}

/**
 * What a press or hover at this point would do. Later windows are checked first (they sit on top),
 * and a point over one window never grabs the edge of a different window underneath it.
 */
function hitTest(x: number, y: number, target: Element | null): { win: Win; mode: "move" | "resize"; edges: Edges } | null {
	const owner = target ? windows.find(w => w.el.contains(target)) : undefined;
	for (let i = windows.length - 1; i >= 0; i--) {
		const win = windows[i];
		if (owner && owner !== win) continue;
		if (win.options.isDisabled?.() || !isShown(win.el)) continue;
		const edges = edgesAt(win.el.getBoundingClientRect(), x, y);
		if (!edges) continue;
		if (anyEdge(edges)) return { win, mode: "resize", edges };
		if (target && win.el.contains(target) && win.options.isDragHandle(target)) return { win, mode: "move", edges };
	}
	return null;
}

document.addEventListener("pointerdown", event => {
	if (event.button !== 0 || drag) return;
	const target = event.target instanceof Element ? event.target : null;
	const hit = hitTest(event.clientX, event.clientY, target);
	if (!hit) return;
	// Resizing shouldn't also focus or select whatever is under the pointer.
	if (hit.mode === "resize") event.preventDefault();
	const rect = hit.win.el.getBoundingClientRect();
	drag = {
		...hit,
		startX: event.clientX,
		startY: event.clientY,
		// Square windows size off their height (their width can grow with content, like the to-do count).
		start: { x: rect.left, y: rect.top, w: hit.win.square ? rect.height : rect.width, h: rect.height },
		latest: null,
		moved: false,
		pointerId: event.pointerId
	};
}, true);

document.addEventListener("pointermove", event => {
	if (!drag) {
		if (event.pointerType !== "mouse") return;
		const target = event.target instanceof Element ? event.target : null;
		const hit = hitTest(event.clientX, event.clientY, target);
		setGlobalCursor(hit?.mode === "resize" ? cursorFor(hit.edges) : "");
		return;
	}
	if (event.pointerId !== drag.pointerId) return;
	const { win, start: s } = drag;
	const dx = event.clientX - drag.startX;
	const dy = event.clientY - drag.startY;
	if (!drag.moved) {
		if (Math.hypot(dx, dy) < MOVE_THRESHOLD) return;
		drag.moved = true;
		win.el.setPointerCapture(event.pointerId);
		win.el.classList.add("win-dragging");
		setGlobalCursor(drag.mode === "move" ? "move" : cursorFor(drag.edges));
	}
	let next: Placement;
	if (drag.mode === "move") {
		next = { ...s, x: s.x + dx, y: s.y + dy };
	} else {
		const { left, right, top, bottom } = drag.edges;
		let w = Math.max(s.w + (right ? dx : left ? -dx : 0), win.options.minWidth);
		let h = Math.max(s.h + (bottom ? dy : top ? -dy : 0), win.options.minHeight);
		if (win.square) {
			const horizontal = left || right;
			const vertical = top || bottom;
			w = h = horizontal && vertical ? Math.max(w, h) : horizontal ? w : h;
		}
		// Dragging the left/top edge keeps the opposite edge still.
		next = { w, h, x: left ? s.x + s.w - w : s.x, y: top ? s.y + s.h - h : s.y };
	}
	drag.latest = fitToViewport(next, win.square);
	win.setPlacement(drag.latest, false);
}, true);

function endDrag(event: PointerEvent): void {
	if (!drag || event.pointerId !== drag.pointerId) return;
	const { win, moved, latest } = drag;
	drag = null;
	if (!moved) return;
	if (win.el.hasPointerCapture(event.pointerId)) win.el.releasePointerCapture(event.pointerId);
	win.el.classList.remove("win-dragging");
	setGlobalCursor("");
	if (latest) win.setPlacement(latest, true);
	// The click event fires right after this; swallow it so a drag isn't also a click.
	suppressNextClick = true;
	setTimeout(() => (suppressNextClick = false), 0);
}
document.addEventListener("pointerup", endDrag, true);
document.addEventListener("pointercancel", endDrag, true);

window.addEventListener("click", event => {
	if (!suppressNextClick) return;
	suppressNextClick = false;
	event.stopPropagation();
	event.preventDefault();
}, true);

document.addEventListener("dblclick", event => {
	const target = event.target instanceof Element ? event.target : null;
	const hit = hitTest(event.clientX, event.clientY, target);
	if (hit?.mode !== "resize") return;
	event.preventDefault();
	event.stopPropagation();
	hit.win.setPlacement(null, true);
}, true);

export function makeWindow(el: HTMLElement, options: WindowOptions): void {
	const square = options.keepSquare ?? false;
	let saved = loadPlacement(options.storageKey);

	function show(p: Placement | null): void {
		if (!p) {
			el.classList.remove("win-placed");
			for (const name of ["--win-x", "--win-y", "--win-w", "--win-h"]) el.style.removeProperty(name);
		} else {
			const fitted = fitToViewport(p, square);
			el.classList.add("win-placed");
			el.style.setProperty("--win-x", `${Math.round(fitted.x)}px`);
			el.style.setProperty("--win-y", `${Math.round(fitted.y)}px`);
			el.style.setProperty("--win-w", `${Math.round(fitted.w)}px`);
			el.style.setProperty("--win-h", `${Math.round(fitted.h)}px`);
		}
		options.onChange?.();
	}

	windows.push({
		el, options, square,
		setPlacement(p, save) {
			saved = p;
			if (save) {
				if (p) localStorage.setItem(options.storageKey, JSON.stringify(p));
				else localStorage.removeItem(options.storageKey);
			}
			show(p);
		}
	});

	show(saved);
	// Re-fit after the browser window is resized, without overwriting what was saved.
	window.addEventListener("resize", () => show(saved));
}
