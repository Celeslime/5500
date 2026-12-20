/* 随机抽取池：当前词库的基础单词 + 当前词库中已收藏的单词。 */
import { getBank } from "./dictionaries.js";
import { getFavorites, isFavorite } from "./favorites.js";
import { getWordQuizAge, isWordCoolingDown } from "./quiz-progress.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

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
 * 单词当前的抽词权重，单位为天：距上次答对的天数，最高计 30 天；从未答对按 30 天计，收藏词 ×2。
 * 与 drawRandomWord 中各候选槽位的年龄总和口径一致。
 */
export function getWordDrawWeightDays(bankId, word, now = Date.now()) {
	const ageDays = getWordQuizAge(bankId, word, now) / MS_PER_DAY;
	return ageDays * (isFavorite(bankId, word) ? 2 : 1);
}

/**
 * 按“距上次答对经过的时间”加权抽词：越长没答对的词越容易被遇到。
 * 等待天数封顶 30 天，未答对过的词直接按上限参与；收藏词仍占两个槽位，权重是 2 倍。
 * excludeWord 与刚答过词的三题冷却会先被排除；都无词可选时再逐级放宽过滤。
 * random 和 now 可注入，方便测试。
 */
export function drawRandomWord(bankId, { excludeWord = null, random = Math.random, now = Date.now() } = {}) {
	const pool = buildWordDrawPool(bankId);
	if (pool.length === 0) return null;

	let candidates = excludeWord ? pool.filter((word) => word !== excludeWord) : pool;
	if (candidates.length === 0) candidates = pool;
	const fresh = candidates.filter((word) => !isWordCoolingDown(bankId, word));
	if (fresh.length > 0) candidates = fresh;

	const ages = candidates.map((word) => getWordQuizAge(bankId, word, now));
	let total = 0;
	for (const age of ages) total += age;
	if (Number.isFinite(total) && total > 0) {
		let ticket = random() * total;
		for (let index = 0; index < candidates.length; index += 1) {
			if (ticket < ages[index]) return candidates[index];
			ticket -= ages[index];
		}
		return candidates[candidates.length - 1];
	}

	return candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
}
