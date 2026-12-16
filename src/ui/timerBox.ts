/*
 * The timer (the big "You have 12:34 until ..." text) pulled out into a box that can be moved and resized,
 * (drag the text to pull it out, or use the setting) and opened in its own small window that stays visible over other tabs.
 */
import { byId } from "../core/dom.ts";
import { updatePrompt } from "../schedule/prompt.ts";
import { isSpanish, onLanguageChange, translate } from "./i18n.ts";
import { showNotice } from "./notice.ts";
import { areWindowsLocked, grabWindow, onWindowLockChange } from "./windowControls.ts";

const ENABLED_KEY = "timerBoxEnabled";
const POP_OUT_REFRESH_MS = 250;
const PULL_DISTANCE = 8; // px to drag the timer's text before it comes out

const box = byId("timer-box");
const prompt = byId("prompt");
const home = byId("schedule");
const checkbox = byId<HTMLInputElement>("timer-box-enabled");

const putBackButton = byId<HTMLButtonElement>("timer-put-back");

let inSplitScreen = false;
/** Whether the timer is being pulled out of the page right now. */
let isPulling = false;

function update(): void {
	const pulledOut = inSplitScreen || checkbox.checked;
	box.hidden = !pulledOut;
	const parent = pulledOut ? box : home;
	if (prompt.parentElement !== parent) parent.append(prompt);
	// In the split screen, the to-do list's X closes the split instead.
	putBackButton.hidden = inSplitScreen;
	labelTimer();
}

function setPulledOut(value: boolean): void {
	checkbox.checked = value;
	localStorage.setItem(ENABLED_KEY, String(value));
	update();
}

function labelTimer(): void {
	const inLanguage = (english: string) => (isSpanish() ? translate(english) : english);
	prompt.title = box.hidden && !areWindowsLocked() ? inLanguage("Drag to pull out the timer") : "";
	putBackButton.title = inLanguage("Put the timer back");
	putBackButton.setAttribute("aria-label", putBackButton.title);
}

/** Dragging the timer's text pulls it out into its box, which then follows the pointer. */
function initPulling(): void {
	let press: PointerEvent | null = null;
	prompt.addEventListener("pointerdown", event => {
		// defaultPrevented means the press is resizing a box next to the text.
		press = box.hidden && !areWindowsLocked() && event.button === 0 && !event.defaultPrevented ? event : null;
	});
	document.addEventListener("pointermove", event => {
		if (!press || event.pointerId !== press.pointerId) return;
		if (Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY) < PULL_DISTANCE) return;
		press = null;
		isPulling = true;
		setPulledOut(true);
		grabWindow(box, event);
	});
	const end = () => {
		press = null;
		isPulling = false;
	};
	document.addEventListener("pointerup", end);
	document.addEventListener("pointercancel", end);
}

/** The split screen shows the timer in its box even when the setting is off. */
export function setTimerInSplitScreen(value: boolean): void {
	inSplitScreen = value;
	// Pulled straight into the split screen: it goes back to the page afterwards, not into a box.
	if (value && isPulling) setPulledOut(false);
	else update();
}

/* ---------- Its own window ---------- */

/** Chrome and Edge can open a window that stays on top of everything. Not in TypeScript's types yet. */
interface DocumentPictureInPicture {
	requestWindow(options: { width: number; height: number }): Promise<Window>;
}

let popOut: Window | null = null;

async function openWindow(): Promise<Window | null> {
	const size = { width: 360, height: 220 };
	const pictureInPicture = (window as { documentPictureInPicture?: DocumentPictureInPicture }).documentPictureInPicture;
	if (pictureInPicture) return pictureInPicture.requestWindow(size);
	return window.open("", "", `popup,width=${size.width},height=${size.height}`);
}

async function popOutTimer(): Promise<void> {
	if (popOut && !popOut.closed) {
		popOut.focus();
		return;
	}
	let opened: Window | null = null;
	try {
		opened = await openWindow();
	} catch (error) {
		console.error(error);
	}
	if (!opened) {
		showNotice("The browser blocked the timer window. Allow pop-ups for this site and try again.");
		return;
	}
	popOut = opened;

	const doc = opened.document;
	const base = doc.createElement("base");
	base.href = document.baseURI;
	doc.head.append(base, ...[...document.querySelectorAll("style, link[rel='stylesheet']")].map(style => doc.importNode(style, true)));
	doc.documentElement.style.cssText = document.documentElement.style.cssText;
	const copyBox = doc.createElement("div");
	copyBox.id = "timer-box";
	copyBox.className = "popped-out";
	const copy = doc.importNode(prompt, true);
	copyBox.append(copy);
	doc.body.append(copyBox);

	const sync = () => {
		updatePrompt();
		doc.title = document.title;
		if (doc.body.className !== document.body.className) doc.body.className = document.body.className;
		if (doc.body.style.cssText !== document.body.style.cssText) doc.body.style.cssText = document.body.style.cssText;
		if (copy.className !== prompt.className) copy.className = prompt.className;
		if (copy.style.cssText !== prompt.style.cssText) copy.style.cssText = prompt.style.cssText;
		if (copy.textContent !== prompt.textContent) copy.textContent = prompt.textContent;
		Object.assign(copy.dataset, { before: prompt.dataset.before, after: prompt.dataset.after });
	};
	sync();
	// The new window's own timer: browsers slow down timers in tabs that aren't showing.
	opened.setInterval(sync, POP_OUT_REFRESH_MS);
}

export function initTimerBox(): void {
	checkbox.checked = localStorage.getItem(ENABLED_KEY) === "true";
	checkbox.addEventListener("change", () => setPulledOut(checkbox.checked));
	putBackButton.addEventListener("click", () => setPulledOut(false));
	initPulling();
	onLanguageChange(labelTimer);
	onWindowLockChange(labelTimer);
	for (const id of ["timer-pop-out", "timer-open-window"]) byId(id).addEventListener("click", () => void popOutTimer());
	window.addEventListener("pagehide", () => popOut?.close());
	update();
}
