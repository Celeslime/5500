import { kaoyanRows } from "./data/kaoyan-5500.js";
import { gaokaoWords } from "./data/gaokao-3500.js";

export const DEFAULT_BANK_ID = "5500";

function buildBank({ id, name, entries }) {
	const wordMap = new Map();
	const lowerMap = new Map();
	for (const entry of entries) {
		wordMap.set(entry.word, entry);
		const lower = entry.word.toLowerCase();
		let matches = lowerMap.get(lower);
		if (!matches) {
			matches = [];
			lowerMap.set(lower, matches);
		}
		matches.push(entry.word);
	}
	return {
		id,
		name,
		entries,
		words: entries.map((entry) => entry.word),
		total: entries.length,
		wordMap,
		lowerMap
	};
}

const kaoyanEntries = kaoyanRows.map((row) => ({
	word: row["单词"],
	meaning: row["释义"],
	frequency: typeof row["词频"] === "number" ? row["词频"] : null,
	alternate: row["其他拼写"] || null
}));

const gaokaoEntries = Object.entries(gaokaoWords).map(([word, meaning]) => ({
	word,
	meaning,
	frequency: null,
	alternate: null
}));

export const BANK_LIST = [
	buildBank({
		id: "5500",
		name: "考研 5500",
		entries: kaoyanEntries
	}),
	buildBank({
		id: "3500",
		name: "高考 3500",
		entries: gaokaoEntries
	})
];

export const BANKS = Object.fromEntries(BANK_LIST.map((bank) => [bank.id, bank]));

export function getBank(id) {
	return BANKS[id] || BANKS[DEFAULT_BANK_ID];
}

export function isValidBankId(id) {
	return Object.prototype.hasOwnProperty.call(BANKS, id);
}

/**
 * 先按原大小写精确匹配；没有精确项时，只有唯一的小写匹配才算命中。
 * 例如 march / March、miss / Miss 这类同形异义词不会被随意选一个。
 */
export function resolveWord(bank, query) {
	if (!query) return null;
	const exact = bank.wordMap.get(query);
	if (exact) return exact;
	const matches = bank.lowerMap.get(query.toLowerCase());
	if (matches && matches.length === 1) return bank.wordMap.get(matches[0]) || null;
	return null;
}
