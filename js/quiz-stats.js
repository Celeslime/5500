/* 测验统计：根据已作答题数，估算当前词库的掌握词数区间。 */

const CONFIDENCE_Z_95 = 1.96;

/**
 * 用 Wilson 95% 置信区间估算已掌握词数。
 * correct / total 是已作答题目的正确率，totalWords 是当前词库总词数。
 * 返回 Wilson 区间中点 ± 半宽（均换算为词数并四舍五入），用于紧凑的“掌握 4000±100”显示。
 * 没有已作答题时返回 null。
 */
export function getMasteryInterval(correct, total, totalWords) {
	const n = Math.floor(Number(total));
	const successes = Math.floor(Number(correct));
	const wordCount = Math.floor(Number(totalWords));
	if (!Number.isFinite(n) || n <= 0 || !Number.isFinite(wordCount) || wordCount <= 0) return null;
	const x = Number.isFinite(successes) ? Math.min(n, Math.max(0, successes)) : 0;
	const p = x / n;
	const z2 = CONFIDENCE_Z_95 * CONFIDENCE_Z_95;
	const denominator = 1 + z2 / n;
	const center = (p + z2 / (2 * n)) / denominator;
	const halfWidth = (CONFIDENCE_Z_95 * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denominator;
	const lower = Math.max(0, center - halfWidth);
	const upper = Math.min(1, center + halfWidth);
	return {
		estimate: Math.round(((lower + upper) / 2) * wordCount),
		margin: Math.round(((upper - lower) / 2) * wordCount)
	};
}
