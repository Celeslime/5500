/* 查词联想与测验选项共用的纯函数。 */

export function reverse(word) {
	return word.split("").reverse().join("");
}

export function commonPrefixLength(a, b) {
	const limit = Math.min(a.length, b.length);
	let i = 0;
	while (i < limit && a.charCodeAt(i) === b.charCodeAt(i)) i += 1;
	return i;
}

/**
 * 按共同前缀长度分桶，优先返回更相似（更长共同前缀）的词。
 * suffix 方向通过反转后比较，得到“共同后缀”。
 */
export function findSimilarWords(bank, query, direction = "prefix", limit = 10, exclude = null) {
	if (!query) return [];
	const queryLower = query.toLowerCase();
	const target = (direction === "suffix" ? reverse(query) : query).toLowerCase();
	const buckets = new Map();
	for (const word of bank.words) {
		if (word.toLowerCase() === queryLower || (exclude && exclude.has(word))) continue;
		const candidate = (direction === "suffix" ? reverse(word) : word).toLowerCase();
		const score = commonPrefixLength(candidate, target);
		if (score <= 0) continue;
		let bucket = buckets.get(score);
		if (!bucket) {
			bucket = [];
			buckets.set(score, bucket);
		}
		bucket.push(word);
	}
	const scores = Array.from(buckets.keys()).sort((a, b) => b - a);
	const result = [];
	for (const score of scores) {
		for (const word of buckets.get(score)) {
			result.push(word);
			if (result.length >= limit) return result;
		}
	}
	return result;
}

/**
 * 返回查词页的三类联想：包含（或正则）、前缀、后缀。
 * 正则写错时退化为不区分大小写的普通包含搜索，并通过 invalidRegex 告知界面。
 */
export function findRelatedGroups(bank, query, excludeWord = null) {
	if (!query) return { groups: [], invalidRegex: false };
	const seen = new Set();
	if (excludeWord) seen.add(excludeWord);
	let regex = null;
	let invalidRegex = false;
	try {
		regex = new RegExp(query, "i");
	} catch (error) {
		invalidRegex = true;
	}
	const needle = query.toLowerCase();
	const contains = [];
	for (const word of bank.words) {
		if (seen.has(word)) continue;
		const hit = regex ? regex.test(word) : word.toLowerCase().includes(needle);
		if (!hit) continue;
		contains.push(word);
		seen.add(word);
	}
	const groups = [];
	if (contains.length) {
		groups.push({ id: "contains", title: "包含", query, words: contains });
	}
	if (/^[A-Za-z]+$/.test(query) && query.length >= 4) {
		const prefix = findSimilarWords(bank, query, "prefix", 10, seen);
		if (prefix.length) {
			prefix.forEach((word) => seen.add(word));
			groups.push({ id: "prefix", title: "前缀", query, words: prefix });
		}
		const suffix = findSimilarWords(bank, query, "suffix", 10, seen);
		if (suffix.length) {
			groups.push({ id: "suffix", title: "后缀", query, words: suffix });
		}
	}
	return { groups, invalidRegex };
}

export function shuffle(items, rng = Math.random) {
	const result = items.slice();
	for (let i = result.length - 1; i > 0; i -= 1) {
		const j = Math.floor(rng() * (i + 1));
		[result[i], result[j]] = [result[j], result[i]];
	}
	return result;
}

/**
 * 4 选 1：优先从前缀或后缀相似的词里抽干扰项，不足 3 个时从词库随机补齐。
 */
export function buildQuizChoices(bank, answer, rng = Math.random) {
	const prefixPool = findSimilarWords(bank, answer, "prefix", 10);
	const suffixPool = findSimilarWords(bank, answer, "suffix", 10);
	let pool;
	if (prefixPool.length + suffixPool.length === 0) {
		pool = prefixPool;
	} else {
		const usePrefix = rng() * (prefixPool.length + suffixPool.length) < prefixPool.length;
		pool = usePrefix ? prefixPool : suffixPool;
	}
	const distractors = [];
	const taken = new Set([answer]);
	for (const word of shuffle(pool, rng)) {
		if (distractors.length >= 3) break;
		if (taken.has(word)) continue;
		taken.add(word);
		distractors.push(word);
	}
	let guard = 0;
	while (distractors.length < 3 && guard < bank.words.length * 2) {
		guard += 1;
		const word = bank.words[Math.floor(rng() * bank.words.length)];
		if (taken.has(word)) continue;
		taken.add(word);
		distractors.push(word);
	}
	return shuffle([answer, ...distractors], rng);
}
