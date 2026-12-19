import { DEFAULT_BANK_ID, getBank, isValidBankId } from "./dictionaries.js";
import { createLookupView } from "./lookup-view.js";
import { createQuizView } from "./quiz-view.js";
import { createFavoritesView } from "./favorites-view.js";
import { createWordPreview } from "./word-preview.js";
import { getFavoriteCount, onFavoritesChange } from "./favorites.js";
import { drawRandomWord } from "./random-pool.js";
import { stopSpeaking } from "./speech.js";
import { isSoundEnabled, onSoundChange, playSoundEffect, setSoundEnabled } from "./sound-effects.js";

const lookupView = document.getElementById("lookupView");
const quizView = document.getElementById("quizView");
const favoritesView = document.getElementById("favoritesView");
const wordInput = document.getElementById("wordInput");
const searchForm = document.getElementById("searchForm");
const voiceButton = document.getElementById("voiceButton");
const randomButton = document.getElementById("randomButton");
const menuButton = document.getElementById("menuButton");
const settingsMenu = document.getElementById("settingsMenu");
const themeModeButtons = Array.from(document.querySelectorAll("[data-theme-mode]"));
const themeColorButtons = Array.from(document.querySelectorAll("[data-theme-color]"));
const soundButtons = Array.from(document.querySelectorAll("[data-sound-enabled]"));
const toast = document.getElementById("toast");
const bankButtons = Array.from(document.querySelectorAll("[data-bank]"));
const viewLinks = Array.from(document.querySelectorAll("[data-view-link]"));
const navLinks = Array.from(document.querySelectorAll(".app-nav__link"));

let toastTimer = 0;
const wordPreview = createWordPreview();

function showToast(message) {
	toast.textContent = message;
	toast.classList.add("is-visible");
	window.clearTimeout(toastTimer);
	toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 2400);
}

function getStoredBank() {
	try {
		const stored = localStorage.getItem("vocabBank");
		if (isValidBankId(stored)) return getBank(stored);
	} catch (error) {}
	return getBank(DEFAULT_BANK_ID);
}

const initialParams = new URLSearchParams(location.search);
let currentBank = getStoredBank();
if (isValidBankId(initialParams.get("bank"))) {
	currentBank = getBank(initialParams.get("bank"));
	try {
		localStorage.setItem("vocabBank", currentBank.id);
	} catch (error) {}
}

const VIEWS = new Set(["lookup", "quiz", "favorites"]);
function viewFromParams(params) {
	const view = params.get("view");
	return VIEWS.has(view) ? view : "lookup";
}
let currentView = viewFromParams(initialParams);
let liveSearchTimer = 0;
let replaceNextLookupRoute = false;
const LIVE_SEARCH_DELAY = 400;

function syncInputFromState(state) {
	wordInput.value = state.word || state.query || "";
}

function updateTitle() {
	if (currentView === "quiz") {
		document.title = `随机测验 · ${currentBank.name} · 英语词库`;
		return;
	}
	if (currentView === "favorites") {
		const count = getFavoriteCount();
		document.title = count ? `我的收藏（${count}） · 英语词库` : "我的收藏 · 英语词库";
		return;
	}
	const state = lookup.getRouteState();
	if (state.word) document.title = `${state.word} · ${currentBank.name} · 英语词库`;
	else if (state.query) document.title = `${state.query} · 查词 · 英语词库`;
	else document.title = "英语词库 · 考研 5500 / 高考 3500";
}

function buildUrl(view, state = lookup.getRouteState()) {
	const params = new URLSearchParams();
	if (view === "quiz") {
		params.set("view", "quiz");
	} else if (view === "favorites") {
		params.set("view", "favorites");
	} else {
		if (state.word) params.set("wd", state.word);
		else if (state.query) params.set("q", state.query);
	}
	params.set("bank", currentBank.id);
	return `${location.pathname}?${params.toString()}`;
}

function currentUrl() {
	return location.pathname + location.search;
}

function pushUrl(url) {
	if (url === currentUrl()) return;
	history.pushState(null, "", url);
}

function replaceUrl(url) {
	if (url === currentUrl()) return;
	history.replaceState(null, "", url);
}

function handleLookupRouteChange(state) {
	syncInputFromState(state);
	if (currentView === "lookup") {
		const url = buildUrl("lookup", state);
		if (replaceNextLookupRoute) replaceUrl(url);
		else pushUrl(url);
		updateTitle();
		window.scrollTo({ top: 0, behavior: "instant" });
	}
}

function navigateToWord(word) {
	if (currentView !== "lookup") {
		applyViewState("lookup");
		stopSpeaking();
		window.scrollTo({ top: 0, behavior: "instant" });
	}
	lookup.openWordByString(word);
}

const lookup = createLookupView({
	root: lookupView,
	bank: currentBank,
	isActive: () => currentView === "lookup",
	onRouteChange: handleLookupRouteChange,
	onToast: showToast
});

const quiz = createQuizView({
	root: quizView,
	bank: currentBank,
	isActive: () => currentView === "quiz",
	onToast: showToast,
	onNavigateWord: navigateToWord,
	wordPreview
});

createFavoritesView({
	root: favoritesView,
	onToast: showToast,
	wordPreview,
	onOpenWord(bankId, word) {
		if (bankId !== currentBank.id) switchBank(bankId);
		navigateToWord(word);
	}
});

function syncFavoritesNav() {
	const link = navLinks.find((item) => item.dataset.viewLink === "favorites");
	if (!link) return;
	const count = getFavoriteCount();
	link.title = count ? `我的收藏（${count} 个单词）` : "我的收藏";
}

onFavoritesChange(() => {
	syncFavoritesNav();
	if (currentView === "favorites") updateTitle();
});
syncFavoritesNav();

function applyBankUi() {
	for (const button of bankButtons) {
		button.setAttribute("aria-pressed", String(button.dataset.bank === currentBank.id));
	}
	wordInput.placeholder = `在${currentBank.name} 中搜索`;
	wordInput.setAttribute("aria-label", `在${currentBank.name} 中搜索单词`);
}

function applyViewState(view) {
	currentView = view;
	wordPreview.hide();
	lookupView.hidden = view !== "lookup";
	quizView.hidden = view !== "quiz";
	favoritesView.hidden = view !== "favorites";
	document.body.dataset.view = view;
	// 测验 / 收藏页里的搜索框都是新的查词入口，不沿用刚才查过的词；回到查词时再恢复当前词条。
	if (view !== "lookup") {
		window.clearTimeout(liveSearchTimer);
		wordInput.value = "";
	}
	for (const link of navLinks) {
		if (link.dataset.viewLink === view) link.setAttribute("aria-current", "page");
		else link.removeAttribute("aria-current");
	}
	quiz.setActive(view === "quiz");
}

function switchView(view) {
	if (!VIEWS.has(view)) return;
	if (view === currentView) return;
	applyViewState(view);
	stopSpeaking();
	window.scrollTo({ top: 0, behavior: "instant" });
	if (view === "lookup") syncInputFromState(lookup.getRouteState());
	pushUrl(buildUrl(view, lookup.getRouteState()));
	updateTitle();
}

function switchBank(bankId) {
	if (!isValidBankId(bankId) || bankId === currentBank.id) return;
	currentBank = getBank(bankId);
	try {
		localStorage.setItem("vocabBank", currentBank.id);
	} catch (error) {}
	stopSpeaking();
	wordPreview.hide();
	lookup.setBank(currentBank);
	quiz.setBank(currentBank);
	applyBankUi();
	if (currentView === "lookup") syncInputFromState(lookup.getRouteState());
	replaceUrl(buildUrl(currentView, lookup.getRouteState()));
	updateTitle();
	showToast(`已切换到${currentBank.name}`);
}

function submitSearch(raw) {
	const query = String(raw ?? "").trim();
	if (currentView !== "lookup") {
		applyViewState("lookup");
		stopSpeaking();
	}
	window.scrollTo({ top: 0, behavior: "instant" });
	lookup.search(query);
}

searchForm.addEventListener("submit", (event) => {
	event.preventDefault();
	window.clearTimeout(liveSearchTimer);
	submitSearch(wordInput.value);
});

// 与旧版一致：输入停顿后自动查词，但不逐次污染浏览历史。
wordInput.addEventListener("input", () => {
	window.clearTimeout(liveSearchTimer);
	const query = wordInput.value.trim();
	if (query.length === 1) return;
	if (!query && currentView !== "lookup") return;
	liveSearchTimer = window.setTimeout(() => {
		if (wordInput.value.trim() !== query) return;
		if (currentView !== "lookup") {
			submitSearch(query);
			return;
		}
		replaceNextLookupRoute = true;
		try {
			lookup.search(wordInput.value);
		} finally {
			replaceNextLookupRoute = false;
		}
	}, LIVE_SEARCH_DELAY);
});

wordInput.addEventListener("search", () => {
	if (!wordInput.value.trim() && currentView === "lookup") {
		window.clearTimeout(liveSearchTimer);
		lookup.showWelcome();
	}
});

randomButton.addEventListener("click", () => {
	const word = drawRandomWord(currentBank.id);
	if (!word) return;
	if (currentView !== "lookup") {
		applyViewState("lookup");
		stopSpeaking();
		window.scrollTo({ top: 0, behavior: "instant" });
	}
	lookup.openWordByString(word);
	playSoundEffect("random-word");
});

document.querySelector(".bank-switch").addEventListener("click", (event) => {
	const button = event.target.closest("[data-bank]");
	if (!button) return;
	switchBank(button.dataset.bank);
});

function isSettingsOpen() {
	return menuButton.getAttribute("aria-expanded") === "true";
}

function setSettingsOpen(open, { restoreFocus = false } = {}) {
	settingsMenu.hidden = !open;
	menuButton.setAttribute("aria-expanded", String(open));
	menuButton.setAttribute("aria-label", open ? "关闭设置菜单" : "打开设置菜单");
	if (!open && restoreFocus) menuButton.focus();
}

menuButton.addEventListener("click", () => {
	setSettingsOpen(!isSettingsOpen());
});

document.addEventListener("pointerdown", (event) => {
	if (!isSettingsOpen()) return;
	if (settingsMenu.contains(event.target) || menuButton.contains(event.target)) return;
	setSettingsOpen(false);
});

for (const link of viewLinks) {
	link.addEventListener("click", (event) => {
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		switchView(link.dataset.viewLink);
	});
}

window.addEventListener("popstate", () => {
	const params = new URLSearchParams(location.search);
	const view = viewFromParams(params);
	const bankParam = params.get("bank");
	const bankId = isValidBankId(bankParam) ? bankParam : DEFAULT_BANK_ID;
	if (bankId !== currentBank.id) {
		currentBank = getBank(bankId);
		try {
			localStorage.setItem("vocabBank", currentBank.id);
		} catch (error) {}
		lookup.setBank(currentBank);
		quiz.setBank(currentBank);
		applyBankUi();
	}
	applyViewState(view);
	stopSpeaking();
	if (view === "lookup") {
		const wd = params.get("wd");
		const q = params.get("q");
		if (wd) lookup.openWordByString(wd, { notify: false });
		else if (q) lookup.search(q, { notify: false });
		else lookup.showWelcome({ notify: false });
		syncInputFromState(lookup.getRouteState());
	}
	updateTitle();
});

window.addEventListener("keydown", (event) => {
	if (event.key === "Escape" && isSettingsOpen()) {
		event.preventDefault();
		setSettingsOpen(false, { restoreFocus: true });
		return;
	}
	if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
	const target = event.target;
	if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
	event.preventDefault();
	setSettingsOpen(false);
	wordInput.focus();
	wordInput.select();
});

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let isListening = false;

function setListening(value) {
	isListening = value;
	voiceButton.classList.toggle("is-listening", value);
	voiceButton.setAttribute("aria-pressed", String(value));
	const label = value ? "停止语音输入" : "语音输入";
	voiceButton.setAttribute("aria-label", label);
	voiceButton.title = label;
}

function createRecognition() {
	const instance = new Recognition();
	instance.lang = "en-US";
	instance.interimResults = false;
	instance.maxAlternatives = 1;
	instance.onstart = () => setListening(true);
	instance.onend = () => setListening(false);
	instance.onerror = (event) => {
		if (event.error === "aborted") return;
		if (event.error === "not-allowed" || event.error === "service-not-allowed") showToast("无法使用麦克风，请检查权限设置");
		else if (event.error === "no-speech") showToast("没有听清，请再说一次");
		else showToast("语音输入失败，请重试");
	};
	instance.onresult = (event) => {
		let transcript = "";
		for (let index = event.resultIndex; index < event.results.length; index += 1) {
			transcript += event.results[index][0].transcript;
		}
		const query = transcript.replace(/[^a-zA-Z]/g, "").toLowerCase();
		if (!query) {
			showToast("没有听清，请再说一次");
			return;
		}
		wordInput.value = query;
		submitSearch(query);
	};
	return instance;
}

voiceButton.addEventListener("click", () => {
	if (!Recognition) {
		showToast("当前浏览器不支持语音输入");
		return;
	}
	if (isListening && recognition) {
		recognition.stop();
		return;
	}
	try {
		if (!recognition) recognition = createRecognition();
		stopSpeaking();
		recognition.start();
	} catch (error) {
		setListening(false);
		showToast("语音输入失败，请重试");
	}
});

function syncSoundMenu() {
	for (const button of soundButtons) {
		const active = button.dataset.soundEnabled === "true";
		button.setAttribute("aria-pressed", String(active === isSoundEnabled()));
	}
}
syncSoundMenu();
onSoundChange(syncSoundMenu);
settingsMenu.addEventListener("click", (event) => {
	const soundButton = event.target.closest("[data-sound-enabled]");
	if (!soundButton) return;
	setSoundEnabled(soundButton.dataset.soundEnabled === "true");
});

const theme = window.CeleTheme;
function syncThemeMenu() {
	if (!theme) return;
	for (const button of themeModeButtons) {
		button.setAttribute("aria-pressed", String(button.dataset.themeMode === theme.mode));
	}
	for (const button of themeColorButtons) {
		button.setAttribute("aria-pressed", String(button.dataset.themeColor === theme.color));
	}
}
if (theme) {
	syncThemeMenu();
	theme.onChange(syncThemeMenu);

	settingsMenu.addEventListener("click", (event) => {
		const modeButton = event.target.closest("[data-theme-mode]");
		if (modeButton) {
			theme.setMode(modeButton.dataset.themeMode);
			return;
		}
		const colorButton = event.target.closest("[data-theme-color]");
		if (colorButton) theme.setColor(colorButton.dataset.themeColor);
	});
}

applyBankUi();
applyViewState(currentView);
if (currentView === "lookup") {
	const initialWord = initialParams.get("wd");
	const initialQuery = initialParams.get("q");
	if (initialWord) lookup.openWordByString(initialWord, { notify: false });
	else if (initialQuery) lookup.search(initialQuery, { notify: false });
	else lookup.showWelcome({ notify: false });
	syncInputFromState(lookup.getRouteState());
}
updateTitle();
replaceUrl(buildUrl(currentView, lookup.getRouteState()));

if ("serviceWorker" in navigator) {
	window.addEventListener("load", () => {
		navigator.serviceWorker.register("./serviceWorker.js", { scope: "./" }).catch((error) => {
			console.warn("Service worker registration failed:", error);
		});
	});
}
