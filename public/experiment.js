/*
 * "Experimental Version" checkbox (main) and "Experiment Off" checkbox (dev): switch between the main site and the
 * dev branch's build in /dev/.
 * Plain JavaScript with no imports, so the same file works on both versions even if the rest of the site breaks.
 * Opening the site with ?stable turns the experiment off and goes back to the main version.
 */
(function () {
	var KEY = "experimentalVersion";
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

	function inLanguage(english, spanish) {
		return read("useSpanish") === "true" ? spanish : english;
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
				alert(inLanguage("The experimental version isn't available right now.", "La versión experimental no está disponible en este momento."));
				return;
			}
			if (!confirm(inLanguage(
				"Switch to the experimental version? It may have bugs, and it uses the same saved settings and to-do list as the main version, so a bug could change or erase them.",
				"¿Cambiar a la versión experimental? Puede tener errores y usa la misma configuración y lista de tareas guardadas que la versión principal, así que un error podría cambiarlas o borrarlas."
			))) {
				checkbox.checked = false;
				return;
			}
			localStorage.setItem(KEY, "true");
			location.href = "dev/";
		} catch (e) {
			console.error(e);
			checkbox.checked = false;
			alert(inLanguage("Couldn't switch versions.", "No se pudo cambiar de versión."));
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
