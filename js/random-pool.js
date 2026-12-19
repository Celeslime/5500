/* 随机抽取池：当前词库的基础单词 + 当前词库中已收藏的单词。 */
import { getBank } from "./dictionaries.js";
import { getFavorites } from "./favorites.js";

/**
 * 收藏单词会在池中再出现一次：普通词占 1 个槽位，收藏词占 2 个槽位。
 * 因此同词库内每个收藏词的抽中概率都是普通词的 2 倍。
 */
export function buildWordDrawPool(bankId) {
	const bank = getBank(bankId);
	const favoriteWords = getFavorites()
		.filter((item) => item.bank === bank.id)
		.map((item) => item.word);
	return bank.words.concat(favoriteWords);
}

/**
 * 从加权池中抽取一个词。random 可注入，方便测试。
 * excludeWord 用于测验避免连续两次抽到同一个词；命中时重新抽，最多重试 12 次。
 */
export function drawRandomWord(bankId, { excludeWord = null, random = Math.random } = {}) {
	const pool = buildWordDrawPool(bankId);
	if (pool.length === 0) return null;
	const pick = () => pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
	let word = pick();
	if (!excludeWord || pool.length === 1) return word;
	let guard = 0;
	while (word === excludeWord && guard < 12) {
		word = pick();
		guard += 1;
	}
	return word;
}
