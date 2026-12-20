/* 5500 / 3500 英语词库：离线缓存。网络优先，失败时回退到本应用自己的缓存。 */
const CACHE_PREFIX = "5500 Words";
const CACHE_NAME = "5500 Words v34";
const APP_SHELL = [
	"./",
	"./index.html",
	"./quiz.html",
	"./css/tokens.css",
	"./css/app.css",
	"./icon.png",
	"./images/flower.p.min.svg",
	"./images/flower.soft.min.svg",
	"./manifest.webmanifest",
	"./js/theme.js",
	"./js/app.js",
	"./js/dictionaries.js",
	"./js/word-utils.js",
	"./js/word-preview.js",
	"./js/related-worker.js",
	"./js/speech.js",
	"./js/sound-effects.js",
	"./js/word-card.js",
	"./js/lookup-view.js",
	"./js/quiz-view.js",
	"./js/quiz-stats.js",
	"./js/excel-clipboard.js",
	"./js/favorites.js",
	"./js/favorites-view.js",
	"./js/random-pool.js",
	"./js/quiz-progress.js",
	"./js/data/kaoyan-5500.js",
	"./js/data/gaokao-3500.js"
];

self.addEventListener("install", (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE_NAME);
			// 安装时强制重新验证，避免新版本缓存到浏览器 HTTP 缓存里的旧模块。
			await cache.addAll(APP_SHELL.map((path) => new Request(path, { cache: "reload" })));
			await self.skipWaiting();
		})()
	);
});

self.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys
					.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
					.map((key) => caches.delete(key))
			);
			await self.clients.claim();
		})()
	);
});

self.addEventListener("fetch", (event) => {
	const request = event.request;
	if (request.method !== "GET") return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;

	if (request.mode === "navigate") {
		event.respondWith(
			(async () => {
				try {
					return await fetch(request, { cache: "no-cache" });
				} catch (error) {
					const cache = await caches.open(CACHE_NAME);
					return (await cache.match(request, { ignoreSearch: true })) || (await cache.match("./index.html")) || Response.error();
				}
			})()
		);
		return;
	}

	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE_NAME);
			try {
				const response = await fetch(request, { cache: "no-cache" });
				if (response && response.ok) cache.put(request, response.clone());
				return response;
			} catch (error) {
				const cached = await cache.match(request, { ignoreSearch: true });
				return cached || Response.error();
			}
		})()
	);
});
