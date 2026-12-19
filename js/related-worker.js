import { BANKS } from "./dictionaries.js";
import { findRelatedGroups } from "./word-utils.js";

/* 检索放在工作线程里做，鼠标连续经过词条时主线程只负责更新卡片。 */
self.addEventListener("message", (event) => {
	const { id, bankId, word } = event.data || {};
	const bank = BANKS[bankId];
	if (!bank) {
		self.postMessage({ id, error: "unknown-bank" });
		return;
	}
	try {
		const { groups } = findRelatedGroups(bank, word, word);
		const relations = [];
		for (const group of groups) {
			const neighbor = bank.wordMap.get(group.words[0]);
			if (!neighbor) continue;
			relations.push({
				id: group.id,
				title: group.title,
				word: neighbor.word,
				meaning: neighbor.meaning
			});
		}
		self.postMessage({ id, relations });
	} catch (error) {
		self.postMessage({ id, error: String(error) });
	}
});
