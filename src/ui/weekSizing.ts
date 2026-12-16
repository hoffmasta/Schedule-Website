/*
 * Resizing and minimizing the columns and rows of the to-do list's week table.
 * Drag a border to resize (double-click it to undo), or use the small - / + buttons to minimize.
 *
 * todo.ts builds the table and marks what can be changed:
 *   <th data-column="col:..."> in the heading (data-short = its name while minimized; without it, it can't be minimized)
 *   <tr data-row="row:..."> in the body (data-can-minimize if it gets a button,
 *   data-can-maximize if it starts thin and can be made full size)
 */

const LAYOUT_KEY = "todoWeekLayout";
const MIN_COLUMN = 48; // px
const MIN_ROW = 14;
const MINIMIZED_COLUMN = 28;
/** Widths before anything is resized. Days share whatever space is left, but are at least this wide. */
const NAME_COLUMN = 96;
const DAY_COLUMN = 92;

interface WeekLayout {
	/** Column/row key -> px */
	sizes: Record<string, number>;
	minimized: string[];
	/** Thin rows (Chapel, Warrior Hour, ...) that were made full size. */
	maximized: string[];
	/** Days with fewer periods than the others (WeekBox.key) -> the class row each of their boxes starts at. */
	starts: Record<string, number[]>;
}

/** A class cell of a day that has fewer periods than another day, so it can cover several class rows. */
export interface WeekBox {
	key: string;
	/** The class row each of the day's boxes starts at. */
	starts: number[];
	/** Which of those boxes this cell belongs to. */
	index: number;
}

export interface WeekSizingOptions {
	/** The one-day table has nothing to trade width with, so only its rows can change. */
	columns: boolean;
	boxes: Map<HTMLElement, WeekBox>;
	text: { minimize: string; maximize: string; restore: string; resize: string };
	/** Draw the table again. */
	redraw: () => void;
}

function stringList(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((key): key is string => typeof key === "string") : [];
}

function loadLayout(): WeekLayout {
	try {
		const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || "{}");
		return {
			sizes: Object.fromEntries(Object.entries(saved?.sizes ?? {}).filter((entry): entry is [string, number] => Number.isFinite(entry[1]))),
			minimized: stringList(saved?.minimized),
			maximized: stringList(saved?.maximized),
			starts: Object.fromEntries(Object.entries(saved?.starts ?? {}).filter((entry): entry is [string, number[]] => Array.isArray(entry[1]) && entry[1].every(Number.isInteger)))
		};
	} catch {
		return { sizes: {}, minimized: [], maximized: [], starts: {} };
	}
}

let layout = loadLayout();
let dragging = false;

/** True while a border is being dragged (the table shouldn't be redrawn then). */
export function isSizingWeek(): boolean {
	return dragging;
}

export function hasWeekLayout(): boolean {
	return Object.keys(layout.sizes).length > 0 || layout.minimized.length > 0 || layout.maximized.length > 0
		|| Object.keys(layout.starts).length > 0;
}

/** The class row each of a day's boxes starts at: where they were dragged to, or spread evenly. */
export function boxStarts(key: string, boxCount: number, rowCount: number): number[] {
	const saved = layout.starts[key];
	const fits = saved?.length === boxCount && saved[0] === 0 && saved.every((start, index) => start < (saved[index + 1] ?? rowCount));
	return fits ? saved : Array.from({ length: boxCount }, (_, index) => Math.floor(index * rowCount / boxCount));
}

export function resetWeekLayout(): void {
	layout = { sizes: {}, minimized: [], maximized: [], starts: {} };
	localStorage.removeItem(LAYOUT_KEY);
}

function saveLayout(): void {
	if (hasWeekLayout()) localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
	else localStorage.removeItem(LAYOUT_KEY);
}

function isMinimized(key: string): boolean {
	return layout.minimized.includes(key);
}

function toggleMinimized(key: string): void {
	layout.minimized = isMinimized(key) ? layout.minimized.filter(other => other !== key) : [...layout.minimized, key];
	saveLayout();
}

function toggleMaximized(key: string): void {
	layout.maximized = layout.maximized.includes(key) ? layout.maximized.filter(other => other !== key) : [...layout.maximized, key];
	// A height picked for the other size wouldn't fit this one.
	delete layout.sizes[key];
	saveLayout();
}

/** The cells in each column. A cell can span rows, so its place in its row isn't always its column. */
function cellsByColumn(table: HTMLTableElement): HTMLTableCellElement[][] {
	const columns: HTMLTableCellElement[][] = [];
	const coveredUntil: number[] = [];
	[...table.rows].forEach((row, rowIndex) => {
		let column = 0;
		for (const cell of row.cells) {
			while ((coveredUntil[column] ?? 0) > rowIndex) column += 1;
			(columns[column] ??= []).push(cell);
			coveredUntil[column] = rowIndex + cell.rowSpan;
			column += 1;
		}
	});
	return columns;
}

export function applyWeekSizing(table: HTMLTableElement, { columns, boxes, text, redraw }: WeekSizingOptions): void {
	const heads = columns ? [...table.querySelectorAll<HTMLElement>("thead th[data-column]")] : [];
	const rows = [...table.querySelectorAll<HTMLElement>("tbody tr[data-row]")];
	const columnKey = (head: HTMLElement) => head.dataset.column!;
	const isSmall = (head: HTMLElement) => head.dataset.short !== undefined && isMinimized(columnKey(head));

	function applySizes(): void {
		let minWidth = 0;
		for (const head of heads) {
			const size = isSmall(head) ? MINIMIZED_COLUMN : layout.sizes[columnKey(head)];
			head.style.width = size ? `${size}px` : "";
			minWidth += size ?? (head.dataset.short === undefined ? NAME_COLUMN : DAY_COLUMN);
		}
		if (heads.length) table.style.minWidth = `${Math.floor(minWidth)}px`;
		for (const row of rows) {
			const size = isMinimized(row.dataset.row!) ? undefined : layout.sizes[row.dataset.row!];
			if (size) row.style.setProperty("--row-height", `${size}px`);
			else row.style.removeProperty("--row-height");
		}
		table.classList.toggle("rows-sized", rows.some(row => layout.sizes[row.dataset.row!]));
	}

	function sizeButton(name: string, small: boolean, smallText: string, toggle: () => void): HTMLButtonElement {
		const button = document.createElement("button");
		button.type = "button";
		button.className = "todo-minimize";
		button.textContent = small ? "+" : "–";
		button.title = small ? smallText : text.minimize;
		button.setAttribute("aria-label", `${button.title}: ${name}`);
		button.addEventListener("click", event => {
			event.stopPropagation(); // the name under it would open for renaming
			toggle();
			redraw();
		});
		button.addEventListener("keydown", event => {
			if (event.key === "Enter" || event.key === " ") event.stopPropagation();
		});
		return button;
	}

	function minimizeButton(key: string, name: string): HTMLButtonElement {
		return sizeButton(name, isMinimized(key), text.restore, () => toggleMinimized(key));
	}

	/** Show how many tasks a minimized cell is hiding, and restore its row or column when clicked. */
	function shrinkCell(cell: HTMLElement, key: string): void {
		const tasks = cell.querySelectorAll(".todo-item:not(.done)").length;
		cell.classList.add("minimized");
		cell.removeAttribute("tabindex");
		cell.title = text.restore;
		if (tasks && !cell.querySelector(".todo-hidden-count")) {
			const count = document.createElement("span");
			count.className = "todo-hidden-count";
			count.textContent = String(tasks);
			cell.append(count);
		}
		cell.addEventListener("click", event => {
			if ((event.target as Element).closest(".todo-minimize")) return;
			event.stopImmediatePropagation();
			toggleMinimized(key);
			redraw();
		}, true);
	}

	function addHandle(cell: HTMLElement, kind: "column" | "row", start: () => (distance: number) => void, reset: () => void, done?: () => void): void {
		const handle = document.createElement("div");
		handle.className = `todo-resize todo-resize-${kind}`;
		handle.title = text.resize;
		handle.addEventListener("pointerdown", event => {
			// Already handled: the press is on the panel's own edge (windowControls.ts).
			if (event.button !== 0 || event.defaultPrevented) return;
			event.preventDefault();
			const position = (e: PointerEvent) => (kind === "column" ? e.clientX : e.clientY);
			const from = position(event);
			let resize: ((distance: number) => void) | null = null;
			const move = (e: PointerEvent) => {
				const distance = position(e) - from;
				if (!resize && Math.abs(distance) < 3) return;
				resize ??= start();
				resize(distance);
				applySizes();
			};
			const end = () => {
				dragging = false;
				handle.classList.remove("active");
				handle.removeEventListener("pointermove", move);
				handle.removeEventListener("pointerup", end);
				handle.removeEventListener("pointercancel", end);
				if (!resize) return;
				saveLayout();
				table.dispatchEvent(new CustomEvent("weeksized", { bubbles: true }));
				done?.();
			};
			dragging = true;
			handle.classList.add("active");
			handle.setPointerCapture(event.pointerId);
			handle.addEventListener("pointermove", move);
			handle.addEventListener("pointerup", end);
			handle.addEventListener("pointercancel", end);
		});
		handle.addEventListener("click", event => event.stopPropagation());
		handle.addEventListener("dblclick", event => {
			event.stopPropagation();
			reset();
			saveLayout();
			redraw();
		});
		cell.append(handle);
	}

	/* Columns: dragging a border trades width between the columns on each side of it, so the table still fits.
	   Every cell gets a handle, so a border can be dragged anywhere along it. */
	const columnCells = cellsByColumn(table);
	heads.forEach((head, index) => {
		const key = columnKey(head);
		if (head.dataset.short !== undefined) {
			if (isSmall(head)) {
				const short = document.createElement("span");
				short.className = "todo-short-name";
				short.textContent = head.dataset.short;
				for (const cell of columnCells[index]) shrinkCell(cell, key);
				head.append(short);
			}
			head.append(minimizeButton(key, head.dataset.short));
		}
		const next = heads[index + 1];
		if (!next || isSmall(head) || isSmall(next)) return;
		for (const cell of columnCells[index]) addHandle(cell, "column", () => {
			const width = (other: HTMLElement) => other.getBoundingClientRect().width;
			const open = heads.filter(other => !isSmall(other));
			const left = width(head);
			const right = width(next);
			// With no flexible column left, the browser stretches them all, so start from the real widths.
			const stretched = open.every(other => other === head || other === next || other.dataset.short === undefined || layout.sizes[columnKey(other)]);
			const real = stretched ? open.map((other): [string, number] => [columnKey(other), width(other)]) : [];
			for (const [otherKey, size] of real) layout.sizes[otherKey] = size;
			return distance => {
				const change = Math.max(Math.min(MIN_COLUMN - left, 0), Math.min(distance, Math.max(right - MIN_COLUMN, 0)));
				layout.sizes[key] = left + change;
				layout.sizes[columnKey(next)] = right - change;
			};
		}, () => {
			delete layout.sizes[key];
			delete layout.sizes[columnKey(next)];
		});
	});

	/**
	 * Dragging the border under a box moves it to another row line, trading space with the box below it.
	 * The rows keep their heights, so the other days don't change.
	 */
	const classRows = rows.filter(row => row.dataset.canMinimize !== undefined);
	function addBoxHandle(cell: HTMLElement, { key, starts, index }: WeekBox): void {
		const next = starts[index + 1];
		if (next === undefined) return; // the last box ends where every day does
		// Both boxes keep at least one row. The last box ends at the first row that isn't a class (General or Outside School).
		const rowCount = classRows.findIndex(row => row.matches(".todo-row-general, .todo-row-outside"));
		const lines: number[] = [];
		for (let line = starts[index] + 1; line < (starts[index + 2] ?? rowCount); line += 1) lines.push(line);
		if (lines.length < 2) return;
		addHandle(cell, "row", () => {
			const top = (line: number) => classRows[line].getBoundingClientRect().top;
			const offsets = lines.map(line => ({ line, offset: top(line) - top(next) }));
			const handles = [...boxes]
				.filter(([, box]) => box.key === key && box.index === index)
				.map(([other]) => other.querySelector<HTMLElement>(".todo-resize-row")!);
			return distance => {
				const nearest = offsets.reduce((best, other) => (Math.abs(other.offset - distance) < Math.abs(best.offset - distance) ? other : best));
				// Show where the border will go.
				for (const handle of handles) {
					handle.classList.add("active");
					handle.style.transform = `translateY(${nearest.offset}px)`;
				}
				layout.starts[key] = starts.map((start, other) => (other === index + 1 ? nearest.line : start));
			};
		}, () => {
			delete layout.starts[key];
		}, redraw);
	}

	/* Rows */
	for (const [rowIndex, row] of rows.entries()) {
		const key = row.dataset.row!;
		const cells = [...row.children] as HTMLTableCellElement[];
		const small = row.dataset.canMinimize !== undefined && isMinimized(key);
		row.classList.toggle("todo-row-small", small);
		const canMaximize = row.dataset.canMaximize !== undefined;
		const maximized = canMaximize && layout.maximized.includes(key);
		if (maximized) {
			row.classList.replace("todo-row-minimized", "todo-row-maximized");
			for (const cell of cells) cell.classList.add("fixed");
		}
		for (const cell of cells) {
			// A cell over several class rows stays open when one of them is minimized.
			const tall = cell.classList.contains("tall");
			if (small && !tall) shrinkCell(cell, key);
			// Only name cells get the buttons, but every cell's bottom border can be dragged.
			const isName = cell.tagName === "TH";
			if (isName && !tall && row.dataset.canMinimize !== undefined && !cell.querySelector("input")) cell.append(minimizeButton(key, cell.textContent ?? ""));
			if (isName && canMaximize) cell.append(sizeButton(cell.textContent ?? "", !maximized, text.maximize, () => toggleMaximized(key)));
			const box = boxes.get(cell);
			if (box) {
				if (!small || tall) addBoxHandle(cell, box);
				continue;
			}
			// Its bottom border belongs to the last class row it covers.
			let last = rowIndex + cell.rowSpan - 1;
			while (last > rowIndex && rows[last].dataset.canMinimize === undefined) last -= 1;
			const sizedRow = rows[last];
			const sizedKey = sizedRow.dataset.row!;
			if (sizedRow.dataset.canMinimize !== undefined && isMinimized(sizedKey)) continue;
			addHandle(cell, "row", () => {
				// A moved/resized panel stretches the rows to fill it. Keep them where they are from now on.
				if (!table.classList.contains("rows-sized") && table.closest(".win-placed")) {
					const heights = rows.map((other): [string, number] => [other.dataset.row!, other.offsetHeight]);
					for (const [otherKey, height] of heights) if (!isMinimized(otherKey)) layout.sizes[otherKey] = height;
				}
				const height = sizedRow.offsetHeight;
				return distance => {
					layout.sizes[sizedKey] = Math.max(MIN_ROW, height + distance);
				};
			}, () => {
				delete layout.sizes[sizedKey];
			});
		}
	}

	applySizes();
}
