/*
 * "Experimental Version" checkbox (main) and "Experiment Off" checkbox (dev): switch between the main site and the
 * dev branch's build in /dev/.
 * Plain JavaScript with no imports, so the same file works on both versions even if the rest of the site breaks.
 * Opening the site with ?stable turns the experiment off and goes back to the main version.
 */
(function () {
	var KEY = "experimentalVersion";
	var BACKUP_KEY = "experimentalBackupSaved";
	var isDev = /\/dev\/(index\.html)?$/.test(location.pathname);
	var params = new URLSearchParams(location.search);

	function read(key) {
		try { return localStorage.getItem(key); } catch (e) { return null; }
	}

	if (params.has("stable")) {
		try { localStorage.removeItem(KEY); } catch (e) {}
		params.delete("stable");
		var query = params.toString();
		var rest = (query ? "?" + query : "") + location.hash;
		if (isDev) location.replace("../" + rest);
		else history.replaceState(null, "", location.pathname + rest);
	} else if (!isDev && read(KEY) === "true") {
		location.replace("dev/" + location.search + location.hash);
	}

	function say(english, spanish) {
		alert(read("useSpanish") === "true" ? spanish : english);
	}

	/** Download everything saved here, in the format "Load Backup" reads (see src/data/backup.ts). */
	function downloadBackup() {
		var data = {};
		for (var i = 0; i < localStorage.length; i++) {
			var key = localStorage.key(i);
			data[key] = localStorage.getItem(key);
		}
		var text = JSON.stringify({ app: "schedule-website-backup", version: 1, savedAt: new Date().toISOString(), data: data });
		var link = document.createElement("a");
		link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
		link.download = "schedule-backup-before-experimental.json";
		link.click();
	}

	/** The deploy puts version.txt in /dev/ only when the dev build worked. */
	async function devIsAvailable() {
		try {
			var response = await fetch("dev/version.txt", { cache: "no-store" });
			return response.ok && (await response.text()).trim() === "dev";
		} catch (e) {
			return false;
		}
	}

	async function turnOn(checkbox) {
		checkbox.disabled = true;
		try {
			if (!await devIsAvailable()) {
				checkbox.checked = false;
				say("The experimental version isn't available right now.", "La versión experimental no está disponible en este momento.");
				return;
			}
			if (!read(BACKUP_KEY)) {
				downloadBackup();
				localStorage.setItem(BACKUP_KEY, "true");
				await new Promise(function (done) { setTimeout(done, 1000); }); // let the download start
			}
			localStorage.setItem(KEY, "true");
			location.href = "dev/";
		} catch (e) {
			console.error(e);
			checkbox.checked = false;
			say("Couldn't switch versions.", "No se pudo cambiar de versión.");
		} finally {
			checkbox.disabled = false;
		}
	}

	document.addEventListener("DOMContentLoaded", function () {
		// Main shows "Experimental Version"; dev shows "Experiment Off" instead.
		var on = document.getElementById("experimental-version");
		var off = document.getElementById("experiment-off");
		if (on) {
			on.parentElement.hidden = isDev;
			on.addEventListener("change", function () {
				if (on.checked) void turnOn(on);
			});
		}
		if (off) {
			off.parentElement.hidden = !isDev;
			off.addEventListener("change", function () {
				if (off.checked) location.href = "../?stable";
			});
		}
		// The browser can bring back an old checkbox state with the Back button.
		window.addEventListener("pageshow", function () {
			if (on) on.checked = false;
			if (off) off.checked = false;
		});
	});
})();
