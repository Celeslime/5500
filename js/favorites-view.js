import { BANK_LIST } from "./dictionaries.js";
import { getFavorites, onFavoritesChange, removeFavorite } from "./favorites.js";
import { copyEntriesToExcel } from "./excel-clipboard.js";

const ICON_STAR = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"></path></svg>';
const COPY_LABEL = "复制到 Excel";
const COPY_TITLE = "按 Excel 格式复制全部收藏：英文单词 + Tab + 中文释义，每行一个单词";

export function createFavoritesView({ root, onOpenWord, onToast, wordPreview }) {
	const countLabel = root.querySelector("#favoritesCount");
	const copyButton = root.querySelector("#copyFavoritesButton");
	const copyLabel = root.querySelector("#copyFavoritesLabel");
	const emptyState = root.querySelector("#favoritesEmpty");
	const listRoot = root.querySelector("#favoritesList");

	let copyResetTimer = 0;
	let hoveredMain = null;
	let pointerPosition = null;

	function clearPreview() {
		hoveredMain = null;
		pointerPosition = null;
		wordPreview.hide();
	}

	function syncPreview() {
		if (!hoveredMain || !hoveredMain.isConnected || !listRoot.contains(hoveredMain)) {
			wordPreview.hide();
			return;
		}
		const bank = BANK_LIST.find((item) => item.id === hoveredMain.dataset.favoriteBank);
		const entry = bank?.wordMap.get(hoveredMain.dataset.favoriteWord);
		if (!entry || !wordPreview.show({ bank, word: entry.word, trigger: hoveredMain, point: pointerPosition })) {
			wordPreview.hide();
		}
	}

	function resetCopyState() {
		window.clearTimeout(copyResetTimer);
		copyResetTimer = 0;
		copyLabel.textContent = COPY_LABEL;
		copyButton.title = COPY_TITLE;
		copyButton.setAttribute("aria-label", COPY_TITLE);
	}

	function collectEntries() {
		return getFavorites()
			.map((favorite) => {
				const bank = BANK_LIST.find((item) => item.id === favorite.bank);
				const entry = bank ? bank.wordMap.get(favorite.word) : null;
				return entry ? { bankId: favorite.bank, entry } : null;
			})
			.filter(Boolean);
	}

	function createFavoriteItem(bank, entry) {
		const item = document.createElement("li");
		item.className = "favorite-item";

		const main = document.createElement("button");
		main.type = "button";
		main.className = "favorite-item__main";
		main.dataset.favoriteWord = entry.word;
		main.dataset.favoriteBank = bank.id;
		main.setAttribute("aria-label", `查看 ${entry.word}：${entry.meaning}`);
		const word = document.createElement("span");
		word.className = "favorite-item__word";
		word.textContent = entry.word;
		const meaning = document.createElement("span");
		meaning.className = "favorite-item__meaning";
		meaning.textContent = entry.meaning;
		main.append(word, meaning);
		main.addEventListener("pointerenter", (event) => {
			if (event.pointerType === "touch") return;
			hoveredMain = main;
			pointerPosition = { x: event.clientX, y: event.clientY };
			syncPreview();
		});
		main.addEventListener("pointermove", (event) => {
			if (event.pointerType === "touch") return;
			hoveredMain = main;
			pointerPosition = { x: event.clientX, y: event.clientY };
			syncPreview();
		});
		main.addEventListener("pointerleave", () => {
			if (hoveredMain !== main) return;
			clearPreview();
		});

		const remove = document.createElement("button");
		remove.type = "button";
		remove.className = "favorite-item__remove";
		remove.dataset.removeWord = entry.word;
		remove.dataset.removeBank = bank.id;
		remove.setAttribute("aria-label", `取消收藏 ${entry.word}`);
		remove.title = `取消收藏 ${entry.word}`;
		remove.innerHTML = ICON_STAR;

		item.append(main, remove);
		return item;
	}

	function render() {
		// 收藏变化也可能来自测验页；只有收藏夹里确实悬停着词条时才收起共享词卡。
		if (hoveredMain) clearPreview();
		resetCopyState();
		const entries = collectEntries();
		countLabel.textContent = `${entries.length} 个单词`;
		copyButton.hidden = entries.length === 0;
		emptyState.hidden = entries.length > 0;
		listRoot.hidden = entries.length === 0;
		listRoot.replaceChildren();
		if (!entries.length) return;

		for (const bank of BANK_LIST) {
			const bankEntries = entries.filter((item) => item.bankId === bank.id).map((item) => item.entry);
			if (!bankEntries.length) continue;
			const section = document.createElement("section");
			section.className = "favorite-group";
			const heading = document.createElement("h2");
			heading.className = "favorite-group__title";
			heading.append(document.createTextNode(bank.name));
			const count = document.createElement("span");
			count.className = "favorite-group__count";
			count.textContent = `${bankEntries.length} 个`;
			heading.append(count);
			const list = document.createElement("ul");
			list.className = "favorite-list";
			for (const entry of bankEntries) list.append(createFavoriteItem(bank, entry));
			section.append(heading, list);
			listRoot.append(section);
		}
	}

	listRoot.addEventListener("click", (event) => {
		const remove = event.target.closest(".favorite-item__remove");
		if (remove) {
			const word = remove.dataset.removeWord;
			if (removeFavorite(remove.dataset.removeBank, word)) onToast(`已取消收藏：${word}`);
			return;
		}
		const open = event.target.closest(".favorite-item__main");
		if (open) onOpenWord(open.dataset.favoriteBank, open.dataset.favoriteWord);
	});

	copyButton.addEventListener("click", async () => {
		const entries = collectEntries();
		if (!entries.length) {
			onToast("还没有收藏单词");
			return;
		}
		const ok = await copyEntriesToExcel(entries);
		if (!ok) {
			onToast("复制失败，请重试");
			return;
		}
		copyLabel.textContent = `已复制 ${entries.length} 条`;
		copyButton.title = "已按 Excel 多行格式复制";
		copyButton.setAttribute("aria-label", `已复制 ${entries.length} 个收藏单词到剪贴板`);
		window.clearTimeout(copyResetTimer);
		copyResetTimer = window.setTimeout(resetCopyState, 1800);
		onToast(`已复制 ${entries.length} 个收藏单词，可直接粘贴到 Excel`);
	});

	copyButton.title = COPY_TITLE;
	copyButton.setAttribute("aria-label", COPY_TITLE);
	onFavoritesChange(render);
	render();
	return {};
}
