/*
 * Music, videos and animations that some presets and the "Custom FX" setting start.
 * Each effect starts when called and returns a function that stops it.
 */
import { asset, byId } from "../core/dom.ts";
import { isFileOn, isModeOn } from "./mediaConfig.ts";

export type StopEffect = () => void;

/** Used in place of an effect that's turned off in MediaConfig.csv. */
const nothing: StopEffect = () => {};

function randomInt(min: number, max: number): number {
	return Math.floor(Math.random() * (max - min + 1)) + min;
}

/* The "Music and Video Volume" setting. */
let volume = 1;
const playing = new Set<HTMLAudioElement>();

export function setEffectVolume(value: number): void {
	volume = value;
	byId<HTMLVideoElement>("video").volume = value;
	for (const audio of playing) audio.volume = value;
}

function createAudio(path: string): HTMLAudioElement {
	const audio = new Audio(asset(path));
	audio.volume = volume;
	audio.addEventListener("play", () => playing.add(audio));
	audio.addEventListener("pause", () => playing.delete(audio));
	return audio;
}

export function playLoopingAudio(path: string): StopEffect {
	if (!isFileOn(path)) return nothing;
	const audio = createAudio(path);
	audio.loop = true;
	void audio.play();
	return () => {
		audio.pause();
		audio.remove();
	};
}

export function playBackgroundVideo(path: string): StopEffect {
	if (!isFileOn(path)) return nothing;
	const video = byId<HTMLVideoElement>("video");
	byId<HTMLSourceElement>("source").src = asset(path);
	video.style.display = "block";
	video.load();
	void video.play();
	return () => {
		video.style.display = "none";
		video.pause();
	};
}

export function stopBackgroundVideo(): void {
	const video = byId<HTMLVideoElement>("video");
	video.pause();
	video.currentTime = 0;
	video.style.display = "none";
}

/** Falling snowflakes, optionally with music. */
export function snowfall(startMusic?: () => StopEffect): StopEffect {
	const stopMusic = startMusic?.();
	const spawnEveryFrames = 10;
	let frame = 0;
	let animationFrame = requestAnimationFrame(animate);

	function animate(): void {
		frame += 1;
		animationFrame = requestAnimationFrame(animate);
		if (frame % spawnEveryFrames === 0) {
			const snow = document.createElement("img");
			snow.src = asset("icons/snowflake.png");
			snow.className = "snow";
			snow.style.left = `${randomInt(0, 100)}%`;
			snow.style.top = "-10%";
			document.body.appendChild(snow);
		}
		document.querySelectorAll<HTMLElement>(".snow").forEach(snow => {
			const top = (parseFloat(snow.style.top) || 0) + 10 / 60;
			snow.style.top = `${top}%`;
			if (top > 100) snow.remove();
		});
	}

	return () => {
		stopMusic?.();
		document.querySelectorAll(".snow").forEach(snow => snow.remove());
		cancelAnimationFrame(animationFrame);
	};
}

/** "Tales": press F / Shift+F to cycle flavors, each with its own track. */
export function tales(applyPreset: (name: string) => void): StopEffect {
	const allFlavors: [string, string][] = [
		["Blueberry", "Music/cruel_king.mp3"],
		["Apple", "Music/HATRED.mp3"],
		["Banana", "Music/Block Tales OST_ Greed.mp3"],
		["Chocolate", "Music/Block Tales OST_ Bigfoot.mp3"],
		["Coal", "Music/Block Tales OST_ Slasher.mp3"],
		["Gold", "Music/Block Tales OST_ Turkey.mp3"],
		["Grape", "Music/Block Tales OST_ Fear.mp3"],
		["Lime", "Music/Block Tales OST_ Green & Purple Noobs.mp3"],
		["Orange", "Music/Block Tales OST_ Bizville.mp3"],
		["Platinum", "Music/Block Tales OST_ Solitude.mp3"],
		["Rose", "Music/Block Tales OST_ Bubonic Plant.mp3"]
	];
	const flavorMusic = allFlavors.filter(([flavor]) => isModeOn(flavor));
	if (!flavorMusic.length) return nothing;
	let selected = 0;
	let stopMusic = playLoopingAudio(flavorMusic[0][1]);
	applyPreset(flavorMusic[0][0]);

	function onKey(event: KeyboardEvent): void {
		if (event.key.toUpperCase() !== "F") return;
		selected = (selected + (event.shiftKey ? -1 : 1) + flavorMusic.length) % flavorMusic.length;
		const [flavor, music] = flavorMusic[selected];
		applyPreset(flavor);
		stopMusic();
		stopMusic = playLoopingAudio(music);
	}
	document.addEventListener("keypress", onKey);
	return () => {
		document.removeEventListener("keypress", onKey);
		stopMusic();
	};
}

/** "Massive": press F to play the fade sound effect over the music. */
export function massive(): StopEffect {
	if (!isFileOn("Music/what_if.mp3")) return nothing;
	const audio = createAudio("Music/what_if.mp3");
	audio.loop = true;
	void audio.play();
	function onKey(event: KeyboardEvent): void {
		if (event.key.toUpperCase() !== "F" || !isFileOn("Music/fade.mp3")) return;
		const fade = createAudio("Music/fade.mp3");
		void fade.play();
		audio.pause();
		fade.onended = () => void audio.play();
	}
	document.addEventListener("keypress", onKey);
	return () => {
		audio.pause();
		audio.remove();
		document.removeEventListener("keypress", onKey);
	};
}

/** "Goat Edit": swap between random LeBron gifs. */
export function goatEdit(): StopEffect {
	const pictures = Array.from({ length: 10 }, (_, index) => `Backgrounds/Lebrons/${index + 1}.gif`).filter(isFileOn);
	if (!pictures.length) return nothing;
	let last = "";
	const next = () => {
		const others = pictures.filter(picture => picture !== last);
		if (others.length) last = others[randomInt(0, others.length - 1)];
		document.body.style.backgroundImage = `url("${asset(last)}")`;
	};
	next();
	const interval = setInterval(next, (randomInt(10, 20) / 10) * 2000);
	return () => clearInterval(interval);
}
