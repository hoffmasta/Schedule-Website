/*
 * "Experimental Version" checkbox: switches between the main site and the dev branch's build in /dev/.
 * It's checked on dev and unchecked on main.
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
		var checkbox = document.getElementById("experimental-version");
		if (!checkbox) return;
		checkbox.checked = isDev;
		// The browser can bring back an old checkbox state with the Back button.
		window.addEventListener("pageshow", function () { checkbox.checked = isDev; });
		checkbox.addEventListener("change", function () {
			if (checkbox.checked && !isDev) void turnOn(checkbox);
			else if (!checkbox.checked && isDev) location.href = "../?stable";
		});
	});
})();
