/** Get an element that must exist in index.html. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
	const element = document.getElementById(id);
	if (!element) throw new Error(`index.html is missing #${id}`);
	return element as T;
}

/** Get an element that may not exist. */
export function maybeId<T extends HTMLElement = HTMLElement>(id: string): T | null {
	return document.getElementById(id) as T | null;
}

/** URL for a file in public/, respecting Vite's base path. */
export function asset(path: string): string {
	return import.meta.env.BASE_URL + path;
}

export function escapeHtml(text: string): string {
	return text.replace(/[&<>"']/g, character => `&#${character.charCodeAt(0)};`);
}

/** Restart a CSS animation class on an element. */
export function replayAnimation(element: HTMLElement, className: string): void {
	element.classList.remove(className);
	void element.offsetWidth;
	element.classList.add(className);
}
