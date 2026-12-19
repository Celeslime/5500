/* ============================================================
 * 5500 主题状态 —— 与主页 Celeslime.github.io/js/theme.js 同一套约定
 *
 * 共用 localStorage：theme = light | dark | system（默认 system）
 *                  theme-color = blue | green | pink | black（默认 blue）
 * 在 <html> 上写 dark / green / pink / black 类与 data-mode / data-color，
 * 并同步 meta[name=theme-color]。主页切过的配色，5500 同源直接生效。
 *
 *   CeleTheme.mode            当前模式
 *   CeleTheme.color           当前配色
 *   CeleTheme.isDark()        当前实际是不是深色（system 看系统偏好）
 *   CeleTheme.setMode(mode)   切换并持久化
 *   CeleTheme.setColor(color) 切换并持久化
 *   CeleTheme.onChange(fn)    订阅变化，返回取消订阅函数
 *
 * 本文件只负责主题状态与持久化；切换 UI 在 app.js 的 ≡ 设置菜单中。
 * ============================================================ */
(function (global) {
	"use strict";

	var MODES = ["light", "dark", "system"];
	var COLORS = ["blue", "green", "pink", "black"];
	var KEY_MODE = "theme";
	var KEY_COLOR = "theme-color";

	/* 与 css/tokens.css 的 --bg 对应，用来同步移动端浏览器地址栏颜色 */
	var THEME_COLOR = {
		blue: { light: "#f7fafc", dark: "#0d151d" },
		green: { light: "#f7fdfa", dark: "#06120e" },
		pink: { light: "#fdf7f9", dark: "#150a0f" },
		black: { light: "#f3f3f4", dark: "#070708" }
	};

	var root = document.documentElement;
	var media = global.matchMedia ? global.matchMedia("(prefers-color-scheme: dark)") : null;
	var listeners = [];

	/* localStorage 在隐私模式 / 被禁用时会抛错，统一兜住，失败就当没存过 */
	function read(key, allowed, fallback) {
		try {
			var value = global.localStorage.getItem(key);
			if (allowed.indexOf(value) !== -1) return value;
		} catch (e) {}
		return fallback;
	}

	function write(key, value) {
		try {
			global.localStorage.setItem(key, value);
		} catch (e) {}
	}

	var api = {
		mode: read(KEY_MODE, MODES, "system"),
		color: read(KEY_COLOR, COLORS, "blue"),

		isDark: function () {
			return api.mode === "dark" || (api.mode === "system" && !!media && media.matches);
		},

		setMode: function (mode) {
			if (MODES.indexOf(mode) === -1) return;
			api.mode = mode;
			write(KEY_MODE, mode);
			apply();
		},

		setColor: function (color) {
			if (COLORS.indexOf(color) === -1) return;
			api.color = color;
			write(KEY_COLOR, color);
			apply();
		},

		onChange: function (fn) {
			listeners.push(fn);
			return function () {
				var i = listeners.indexOf(fn);
				if (i > -1) listeners.splice(i, 1);
			};
		}
	};

	function apply() {
		var dark = api.isDark();
		root.classList.toggle("dark", dark);
		root.classList.toggle("green", api.color === "green");
		root.classList.toggle("pink", api.color === "pink");
		root.classList.toggle("black", api.color === "black");
		root.setAttribute("data-mode", api.mode);
		root.setAttribute("data-color", api.color);

		var meta = document.querySelector('meta[name="theme-color"]');
		if (meta) {
			meta.setAttribute("content", THEME_COLOR[api.color][dark ? "dark" : "light"]);
		}

		for (var i = 0; i < listeners.length; i++) {
			listeners[i](api.mode, api.color);
		}
	}

	/* 跟随系统：系统切换深浅时直接重套，不用重载页面 */
	if (media) {
		var onSystemChange = function () {
			if (api.mode === "system") apply();
		};
		if (media.addEventListener) {
			media.addEventListener("change", onSystemChange);
		} else if (media.addListener) {
			media.addListener(onSystemChange);
		}
	}

	/* 同源其它标签页（例如主页的主题菜单）改了主题，这里即时跟上 */
	global.addEventListener("storage", function (e) {
		if (e.key === KEY_MODE) {
			var mode = read(KEY_MODE, MODES, "system");
			if (mode !== api.mode) { api.mode = mode; apply(); }
		} else if (e.key === KEY_COLOR) {
			var color = read(KEY_COLOR, COLORS, "blue");
			if (color !== api.color) { api.color = color; apply(); }
		} else if (e.key === null) {
			api.mode = read(KEY_MODE, MODES, "system");
			api.color = read(KEY_COLOR, COLORS, "blue");
			apply();
		}
	});

	api.apply = apply;
	api.apply();
	global.CeleTheme = api;
})(window);
