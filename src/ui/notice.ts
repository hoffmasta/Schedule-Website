/* A short message at the top of the page, for things that happen outside the settings menu. */
import { isSpanish, translate } from "./i18n.ts";

const SHOW_MS = 6000;

let box: HTMLElement | null = null;
let hideTimer: number | undefined;

/** `english` is translated if it's in the translations; `detail` (like a file name) is shown as-is. */
export function showNotice(english: string, detail = ""): void {
	if (!box) {
		box = document.createElement("div");
		box.id = "notice";
		box.setAttribute("role", "status");
		document.body.append(box);
	}
	const text = isSpanish() ? translate(english) : english;
	box.textContent = detail ? `${text} ${detail}` : text;
	box.hidden = false;
	clearTimeout(hideTimer);
	hideTimer = window.setTimeout(() => (box!.hidden = true), SHOW_MS);
}
