/* 单词收藏：保存在本机 localStorage，跨标签页通过 storage 事件同步。 */
import { getBank, isValidBankId } from "./dictionaries.js";

const FAVORITES_KEY = "vocabFavorites";
const favoriteListeners = new Set();

let favorites = loadFavorites();
let favoriteKeys = new Set();
rebuildFavoriteKeys();

function favoriteKey(bankId, word) {
	return `${bankId}\u0000${word}`;
}

function rebuildFavoriteKeys() {
	favoriteKeys = new Set(favorites.map((item) => favoriteKey(item.bank, item.word)));
}

function normalizeFavorites(raw) {
	let value = raw;
	if (typeof raw === "string") {
		try {
			value = JSON.parse(raw);
		} catch (error) {
			return [];
		}
	}
	if (!Array.isArray(value)) return [];
	const seen = new Set();
	const result = [];
	for (const item of value) {
		if (!item || typeof item.word !== "string" || !isValidBankId(item.bank)) continue;
		const bank = getBank(item.bank);
		if (!bank.wordMap.has(item.word)) continue;
		const key = favoriteKey(item.bank, item.word);
		if (seen.has(key)) continue;
		seen.add(key);
		result.push({
			bank: item.bank,
			word: item.word,
			savedAt: Number.isFinite(item.savedAt) ? item.savedAt : 0
		});
	}
	result.sort((a, b) => b.savedAt - a.savedAt);
	return result;
}

function loadFavorites() {
	try {
		return normalizeFavorites(localStorage.getItem(FAVORITES_KEY));
	} catch (error) {
		return [];
	}
}

function persistFavorites() {
	try {
		localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
	} catch (error) {}
}

function notify(listeners) {
	for (const listener of [...listeners]) {
		try {
			listener();
		} catch (error) {
			console.error(error);
		}
	}
}

function refreshFavorites() {
	// 订阅方可以在这里直接重新读取自己的 UI；不需要返回值。
	notify(favoriteListeners);
}

export function getFavorites() {
	return favorites.map((item) => ({ ...item }));
}

export function getFavoriteCount() {
	return favorites.length;
}

export function isFavorite(bankId, word) {
	return favoriteKeys.has(favoriteKey(bankId, word));
}

export function addFavorite(bankId, word) {
	if (!isValidBankId(bankId)) return false;
	const bank = getBank(bankId);
	if (!bank.wordMap.has(word)) return false;
	const key = favoriteKey(bankId, word);
	if (favoriteKeys.has(key)) return false;
	favorites.unshift({ bank: bankId, word, savedAt: Date.now() });
	favoriteKeys.add(key);
	persistFavorites();
	refreshFavorites();
	return true;
}

export function removeFavorite(bankId, word) {
	const key = favoriteKey(bankId, word);
	if (!favoriteKeys.has(key)) return false;
	favorites = favorites.filter((item) => item.bank !== bankId || item.word !== word);
	favoriteKeys.delete(key);
	persistFavorites();
	refreshFavorites();
	return true;
}

/** 返回切换后的收藏状态：true = 已收藏，false = 已取消。 */
export function toggleFavorite(bankId, word) {
	if (isFavorite(bankId, word)) {
		removeFavorite(bankId, word);
		return false;
	}
	addFavorite(bankId, word);
	return isFavorite(bankId, word);
}

export function onFavoritesChange(listener) {
	favoriteListeners.add(listener);
	return () => favoriteListeners.delete(listener);
}

window.addEventListener("storage", (event) => {
	if (event.key === null || event.key === FAVORITES_KEY) {
		favorites = loadFavorites();
		rebuildFavoriteKeys();
		refreshFavorites();
	}
});
