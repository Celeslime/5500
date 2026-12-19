import { findRelatedGroups } from "./word-utils.js";
import { resolveWord } from "./dictionaries.js";
import { createWordCard } from "./word-card.js";
import { copyEntriesToExcel } from "./excel-clipboard.js";
import { isFavorite, onFavoritesChange, toggleFavorite } from "./favorites.js";
import {
	canSpeak,
	isSpeechEnabled,
	onSpeechChange,
	speakSequence,
	toggleSpeech
} from "./speech.js";
const PREVIEW_LIMIT = 80;

export function createLookupView({ root, bank, isActive, onRouteChange, onToast }) {
	const welcome = root.querySelector("#lookupWelcome");
	const result = root.querySelector("#lookupResult");
	const cardMount = root.querySelector("#lookupCardMount");
	const suggestions = root.querySelector("#lookupSuggestions");
	const notice = root.querySelector("#lookupNotice");
	const groupsRoot = root.querySelector("#lookupGroups");
	const regexHelp = root.querySelector("#regexHelp");

	const card = createWordCard("lookup");
	cardMount.append(card.root);
	card.setSpeechState(isSpeechEnabled());

	let currentBank = bank;
	let state = { kind: "welcome" };
	let currentEntry = null;
	let currentGroups = [];
	const expandedGroups = new Set();
	let copyResetTimer = 0;

	function routeState() {
		if (state.kind === "word") return { word: state.word };
		if (state.kind === "query" || state.kind === "regex") return { query: state.query };
		return {};
	}

	function notifyRoute() {
		onRouteChange(routeState());
	}

	function speakEntry(entry) {
		if (!entry) return false;
		if (!canSpeak()) {
			onToast("当前浏览器不支持朗读");
			return false;
		}
		return speakSequence([
			{ text: entry.word, lang: "en-US", rate: 1 },
			{ text: entry.meaning, lang: "zh-CN", rate: 0.8 }
		]);
	}

	function resetCopyFeedback() {
		window.clearTimeout(copyResetTimer);
		card.setCopied(false);
	}

	async function copyCurrentWord() {
		if (!currentEntry) {
			onToast("请先查询单词");
			return;
		}
		const entry = currentEntry;
		const ok = await copyEntriesToExcel([{ bankId: currentBank.id, entry }]);
		if (!ok) {
			onToast("复制失败，请重试");
			return;
		}
		card.setCopied(true);
		window.clearTimeout(copyResetTimer);
		copyResetTimer = window.setTimeout(() => card.setCopied(false), 1600);
		onToast(`已复制：${entry.word} → ${entry.meaning}`);
	}

	function createSuggestion(word) {
		const entry = currentBank.wordMap.get(word);
		if (!entry) return null;
		const button = document.createElement("button");
		button.type = "button";
		button.className = "suggestion";
		button.dataset.suggestionWord = word;
		button.title = `查看 ${word}`;
		const wordSpan = document.createElement("span");
		wordSpan.className = "suggestion__word";
		wordSpan.textContent = entry.word;
		const meaningSpan = document.createElement("span");
		meaningSpan.className = "suggestion__meaning";
		meaningSpan.textContent = entry.meaning;
		button.append(wordSpan, meaningSpan);
		return button;
	}

	function renderGroups(groups) {
		groupsRoot.replaceChildren();
		for (const group of groups) {
			const section = document.createElement("section");
			section.className = "word-group";
			const heading = document.createElement("h2");
			heading.className = "word-group__title";
			heading.append(document.createTextNode(`${group.title} “${group.query}”`));
			const count = document.createElement("span");
			count.className = "word-group__count";
			count.textContent = String(group.words.length);
			heading.append(count);
			const list = document.createElement("div");
			list.className = "word-group__list";
			const expanded = expandedGroups.has(group.id);
			const visible = expanded ? group.words : group.words.slice(0, PREVIEW_LIMIT);
			for (const word of visible) {
				const button = createSuggestion(word);
				if (button) list.append(button);
			}
			if (!expanded && group.words.length > PREVIEW_LIMIT) {
				const more = document.createElement("button");
				more.type = "button";
				more.className = "word-group__more";
				more.dataset.expandGroup = group.id;
				more.textContent = `显示全部 ${group.words.length} 个`;
				list.append(more);
			}
			section.append(heading, list);
			groupsRoot.append(section);
		}
	}

	function renderRelated(query, excludeWord, { emptyMessage = null } = {}) {
		const { groups, invalidRegex } = findRelatedGroups(currentBank, query, excludeWord);
		currentGroups = groups;
		expandedGroups.clear();
		if (invalidRegex) {
			notice.textContent = "正则表达式格式有误，已按普通文字搜索。";
		} else {
			notice.textContent = "";
		}
		if (!groups.length) {
			groupsRoot.replaceChildren();
			if (!invalidRegex && emptyMessage) notice.textContent = emptyMessage;
			if (!invalidRegex && !emptyMessage) {
				suggestions.hidden = true;
				return;
			}
			suggestions.hidden = false;
			return;
		}
		suggestions.hidden = false;
		renderGroups(groups);
	}

	function presentWord(entry, { notify = true, speak = true } = {}) {
		currentEntry = entry;
		state = { kind: "word", word: entry.word };
		resetCopyFeedback();
		card.setLookup(entry, currentBank);
		card.setFavoriteState(isFavorite(currentBank.id, entry.word), entry.word);
		welcome.hidden = true;
		result.hidden = false;
		cardMount.hidden = false;
		regexHelp.open = false;
		renderRelated(entry.word, entry.word);
		if (notify) notifyRoute();
		if (speak && isActive() && isSpeechEnabled()) speakEntry(entry);
	}

	function showQuery(query, { notify = true } = {}) {
		currentEntry = null;
		state = { kind: "query", query };
		resetCopyFeedback();
		welcome.hidden = true;
		result.hidden = false;
		cardMount.hidden = true;
		regexHelp.open = false;
		renderRelated(query, null, { emptyMessage: `没有找到与 “${query}” 相关的单词。` });
		if (notify) notifyRoute();
	}

	function showRegex(query, { notify = true } = {}) {
		currentEntry = null;
		state = { kind: "regex", query };
		resetCopyFeedback();
		welcome.hidden = true;
		result.hidden = true;
		regexHelp.open = true;
		if (notify) notifyRoute();
	}

	function showWelcome({ notify = true } = {}) {
		currentEntry = null;
		state = { kind: "welcome" };
		resetCopyFeedback();
		welcome.hidden = false;
		result.hidden = true;
		regexHelp.open = false;
		if (notify) notifyRoute();
	}

	function search(raw, { notify = true } = {}) {
		const query = String(raw ?? "").trim();
		if (!query) {
			showWelcome({ notify });
			return;
		}
		if (query === "rex" || query === "正则表达式") {
			showRegex(query, { notify });
			return;
		}
		const entry = resolveWord(currentBank, query);
		if (entry) {
			presentWord(entry, { notify });
			return;
		}
		showQuery(query, { notify });
	}

	function openWordByString(word, options = {}) {
		const query = String(word ?? "").trim();
		if (!query) {
			showWelcome(options);
			return;
		}
		const entry = resolveWord(currentBank, query);
		if (entry) {
			presentWord(entry, options);
		} else {
			search(query, options);
		}
	}

	function setBank(nextBank) {
		currentBank = nextBank;
		expandedGroups.clear();
		if (state.kind === "word") {
			const entry = resolveWord(currentBank, state.word);
			if (entry) {
				presentWord(entry, { notify: false, speak: false });
			} else {
				showQuery(state.word, { notify: false });
			}
		} else if (state.kind === "query") {
			showQuery(state.query, { notify: false });
		}
	}

	card.wordButton.addEventListener("click", () => {
		if (currentEntry && state.kind === "word") speakEntry(currentEntry);
	});
	card.speechButton.addEventListener("click", () => {
		if (!canSpeak()) {
			onToast("当前浏览器不支持朗读");
			return;
		}
		toggleSpeech();
	});
	card.copyButton.addEventListener("click", copyCurrentWord);
	card.favoriteButton.addEventListener("click", () => {
		if (!currentEntry || state.kind !== "word") return;
		const favorite = toggleFavorite(currentBank.id, currentEntry.word);
		onToast(favorite ? `已收藏：${currentEntry.word}` : `已取消收藏：${currentEntry.word}`);
	});

	onFavoritesChange(() => {
		if (currentEntry && state.kind === "word") {
			card.setFavoriteState(isFavorite(currentBank.id, currentEntry.word), currentEntry.word);
		}
	});

	onSpeechChange((enabled) => {
		card.setSpeechState(enabled);
		if (enabled && isActive() && currentEntry && state.kind === "word") speakEntry(currentEntry);
	});

	groupsRoot.addEventListener("click", (event) => {
		const button = event.target.closest("button");
		if (!button) return;
		if (button.dataset.expandGroup) {
			expandedGroups.add(button.dataset.expandGroup);
			renderGroups(currentGroups);
			return;
		}
		if (button.dataset.suggestionWord) {
			const entry = currentBank.wordMap.get(button.dataset.suggestionWord);
			if (entry) presentWord(entry);
		}
	});

	regexHelp.addEventListener("click", (event) => {
		const button = event.target.closest("[data-example]");
		if (!button) return;
		search(button.dataset.example);
	});

	return {
		search,
		openWordByString,
		showWelcome,
		setBank,
		getRouteState: routeState
	};
}
