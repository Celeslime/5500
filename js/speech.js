/* 全局朗读开关与 Web Speech API 的薄封装。查词和测验共用 speakFlag。 */

const STORAGE_KEY = "speakFlag";
const listeners = new Set();

function readEnabled() {
	try {
		return window.localStorage.getItem(STORAGE_KEY) === "true";
	} catch (error) {
		return false;
	}
}

let enabled = readEnabled();

function notify() {
	for (const listener of listeners) {
		try {
			listener(enabled);
		} catch (error) {
			console.error(error);
		}
	}
}

export function canSpeak() {
	return typeof window !== "undefined" && "speechSynthesis" in window && typeof window.SpeechSynthesisUtterance === "function";
}

export function isSpeechEnabled() {
	return enabled;
}

export function stopSpeaking() {
	if (!canSpeak()) return;
	try {
		window.speechSynthesis.cancel();
	} catch (error) {}
}

export function setSpeechEnabled(value) {
	const next = Boolean(value);
	if (next === enabled) return enabled;
	enabled = next;
	try {
		window.localStorage.setItem(STORAGE_KEY, String(enabled));
	} catch (error) {}
	if (!enabled) stopSpeaking();
	notify();
	return enabled;
}

export function toggleSpeech() {
	return setSpeechEnabled(!enabled);
}

export function onSpeechChange(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

/**
 * 用同一个开关切换时，把一组 utterance 排队。停止旧的，再依次朗读。
 * parts: [{ text, lang, rate }]
 */
export function speakSequence(parts) {
	if (!canSpeak() || !parts || !parts.length) return false;
	stopSpeaking();
	try {
		for (const part of parts) {
			if (!part || !part.text) continue;
			const utterance = new window.SpeechSynthesisUtterance(part.text);
			utterance.lang = part.lang || "en-US";
			utterance.rate = part.rate || 1;
			window.speechSynthesis.speak(utterance);
		}
		return true;
	} catch (error) {
		return false;
	}
}

export function speakText(text, options = {}) {
	return speakSequence([{ text, lang: options.lang || "en-US", rate: options.rate || 1 }]);
}

if (typeof window !== "undefined") {
	window.addEventListener("storage", (event) => {
		if (event.key !== STORAGE_KEY && event.key !== null) return;
		const next = readEnabled();
		if (next === enabled) return;
		enabled = next;
		if (!enabled) stopSpeaking();
		notify();
	});
}
