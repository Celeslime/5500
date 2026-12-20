/* 测验抽取进度：只保存上次答对时间与冷却所需的最近作答序号，全部留在本机。 */
export const QUIZ_PROGRESS_STORAGE_KEY = "vocabQuizProgress";
export const QUIZ_COOLDOWN_QUESTIONS = 3;
export const QUIZ_MAX_WAIT_DAYS = 30;
const PROGRESS_VERSION = 1;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_WAIT_MS = QUIZ_MAX_WAIT_DAYS * MS_PER_DAY;

function wordKey(bankId, word) {
	return `${bankId}\u0000${word}`;
}

function normalizeState(raw) {
	if (!raw || typeof raw !== "object" || raw.version !== PROGRESS_VERSION) return null;
	const sequence = Number.isFinite(raw.sequence) && raw.sequence > 0 ? Math.floor(raw.sequence) : 0;
	const words = {};
	if (raw.words && typeof raw.words === "object") {
		for (const [key, record] of Object.entries(raw.words)) {
			if (!record || typeof record !== "object") continue;
			const lastCorrectAt = Number.isFinite(record.lastCorrectAt) && record.lastCorrectAt > 0 ? record.lastCorrectAt : null;
			const lastAttemptSeq = Number.isFinite(record.lastAttemptSeq) && record.lastAttemptSeq > 0 ? Math.floor(record.lastAttemptSeq) : 0;
			words[key] = { lastCorrectAt, lastAttemptSeq };
		}
	}
	return { version: PROGRESS_VERSION, sequence, words };
}

function readState() {
	try {
		const raw = localStorage.getItem(QUIZ_PROGRESS_STORAGE_KEY);
		return raw ? normalizeState(JSON.parse(raw)) : null;
	} catch (error) {
		return null;
	}
}

let state = readState();

function saveState() {
	try {
		localStorage.setItem(QUIZ_PROGRESS_STORAGE_KEY, JSON.stringify(state));
	} catch (error) {
		// 本地存储不可用时，本次页面会话仍按内存中的进度继续，不打断测验。
	}
}

const progressListeners = new Set();

function notifyProgressChange() {
	for (const listener of [...progressListeners]) {
		try {
			listener();
		} catch (error) {
			console.error(error);
		}
	}
}

/** 订阅本机测验进度变化（包括其它标签页写入）；返回取消订阅函数。 */
export function onQuizProgressChange(listener) {
	if (typeof listener !== "function") return () => {};
	progressListeners.add(listener);
	return () => {
		progressListeners.delete(listener);
	};
}

function ensureState() {
	if (!state) {
		state = { version: PROGRESS_VERSION, sequence: 0, words: {} };
		saveState();
	}
	return state;
}

/** 作为抽词权重的等待毫秒数：未答对过直接取上限，答对后从 0 增长并封顶；未来时间按 0 处理。 */
export function getWordQuizAge(bankId, word, now = Date.now()) {
	const current = ensureState();
	const record = current.words[wordKey(bankId, word)];
	if (!record || record.lastCorrectAt === null) return MAX_WAIT_MS;
	return Math.min(MAX_WAIT_MS, Math.max(0, now - record.lastCorrectAt));
}

/** 答过该词后的接下来三题不抽到它；新词或冷却完毕的词返回 false。 */
export function isWordCoolingDown(bankId, word) {
	if (!state) return false;
	const record = state.words[wordKey(bankId, word)];
	if (!record || record.lastAttemptSeq === 0) return false;
	return state.sequence - record.lastAttemptSeq < QUIZ_COOLDOWN_QUESTIONS;
}

/**
 * 一次已提交的作答只调用一次。答对刷新 lastCorrectAt；答错或放弃只增加冷却序号。
 * 返回该词的进度副本，便于调用方或测试查看。
 */
export function recordQuizAttempt(bankId, word, { correct = false, now = Date.now() } = {}) {
	const current = ensureState();
	const key = wordKey(bankId, word);
	let record = current.words[key];
	if (!record) record = current.words[key] = { lastCorrectAt: null, lastAttemptSeq: 0 };
	current.sequence += 1;
	record.lastAttemptSeq = current.sequence;
	if (correct) record.lastCorrectAt = now;
	saveState();
	notifyProgressChange();
	return { ...record };
}

if (typeof window !== "undefined") {
	window.addEventListener("storage", (event) => {
		if (event.key === null || event.key === QUIZ_PROGRESS_STORAGE_KEY) {
			state = readState();
			notifyProgressChange();
		}
	});
}
