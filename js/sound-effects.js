/* 五种短音效与全局音效开关。使用 Web Audio 合成，不依赖外部音频文件；默认开启。 */

const STORAGE_KEY = "vocabSoundEnabled";
const MASTER_VOLUME = 0.65;
const listeners = new Set();

export const SOUND_EFFECTS = Object.freeze([
	"random-word",
	"new-question",
	"correct",
	"wrong",
	"give-up"
]);

function readEnabled() {
	try {
		return window.localStorage.getItem(STORAGE_KEY) !== "false";
	} catch (error) {
		return true;
	}
}

let enabled = readEnabled();
let context = null;
let master = null;
let noiseBuffer = null;
let unlocked = false;
let pendingEffect = null;
const activeSources = new Set();

function notify() {
	for (const listener of listeners) {
		try {
			listener(enabled);
		} catch (error) {
			console.error(error);
		}
	}
}

function getContext() {
	if (context && context.state !== "closed") return context;
	const AudioContextClass = window.AudioContext || window.webkitAudioContext;
	if (!AudioContextClass) return null;
	try {
		context = new AudioContextClass();
		master = context.createGain();
		master.gain.value = MASTER_VOLUME;
		master.connect(context.destination);
		noiseBuffer = null;
		return context;
	} catch (error) {
		context = null;
		master = null;
		return null;
	}
}

function stopAllSound() {
	for (const source of activeSources) {
		try {
			source.stop();
		} catch (error) {}
	}
	activeSources.clear();
}

function unlockAudio() {
	if (!enabled) return;
	const ctx = getContext();
	if (!ctx) return;
	unlocked = true;
	if (ctx.state === "suspended") {
		try {
			const attempt = ctx.resume();
			if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
		} catch (error) {}
	}
}

function track(source) {
	activeSources.add(source);
	source.addEventListener("ended", () => activeSources.delete(source), { once: true });
	return source;
}

function addTone(ctx, destination, options) {
	const {
		type = "triangle",
		frequency,
		endFrequency = frequency,
		start = 0,
		duration = 0.2,
		peak = 0.12,
		attack = 0.008
	} = options;
	const oscillator = ctx.createOscillator();
	const envelope = ctx.createGain();
	oscillator.type = type;
	oscillator.frequency.setValueAtTime(frequency, start);
	if (endFrequency !== frequency) {
		oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
	}
	const rise = Math.min(attack, duration * 0.5);
	envelope.gain.setValueAtTime(0.0001, start);
	envelope.gain.linearRampToValueAtTime(peak, start + rise);
	envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
	oscillator.connect(envelope).connect(destination);
	oscillator.start(start);
	oscillator.stop(start + duration + 0.02);
	track(oscillator);
}

function ensureNoiseBuffer(ctx) {
	if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
	const length = Math.max(1, Math.floor(ctx.sampleRate * 0.45));
	noiseBuffer = ctx.createBuffer(1, length, ctx.sampleRate);
	const data = noiseBuffer.getChannelData(0);
	for (let index = 0; index < length; index += 1) data[index] = Math.random() * 2 - 1;
	return noiseBuffer;
}

function addNoiseSweep(ctx, destination, options) {
	const { start = 0, duration = 0.2, peak = 0.03, from, to, q = 0.9 } = options;
	const source = ctx.createBufferSource();
	source.buffer = ensureNoiseBuffer(ctx);
	const filter = ctx.createBiquadFilter();
	filter.type = "bandpass";
	filter.Q.value = q;
	filter.frequency.setValueAtTime(from, start);
	filter.frequency.exponentialRampToValueAtTime(to, start + duration);
	const envelope = ctx.createGain();
	envelope.gain.setValueAtTime(0.0001, start);
	envelope.gain.linearRampToValueAtTime(peak, start + duration * 0.3);
	envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
	source.connect(filter).connect(envelope).connect(destination);
	source.start(start);
	source.stop(start + duration + 0.02);
	track(source);
}

function scheduleEffect(ctx, destination, name, start) {
	switch (name) {
		case "random-word": {
			// 抽签般的轻快上行小音符，加一点掠过的气声。
			addNoiseSweep(ctx, destination, { start, duration: 0.17, peak: 0.028, from: 1500, to: 3600 });
			addTone(ctx, destination, { frequency: 1046.5, start: start + 0.005, duration: 0.085, peak: 0.085, attack: 0.004 });
			addTone(ctx, destination, { frequency: 1318.51, start: start + 0.06, duration: 0.085, peak: 0.08, attack: 0.004 });
			addTone(ctx, destination, { frequency: 1567.98, start: start + 0.115, duration: 0.18, peak: 0.1, attack: 0.005 });
			break;
		}
		case "new-question": {
			// 柔和的两声上行提示，比答对音更短、更低调。
			addTone(ctx, destination, { frequency: 587.33, start, duration: 0.16, peak: 0.12, attack: 0.012 });
			addTone(ctx, destination, { frequency: 880, start: start + 0.095, duration: 0.27, peak: 0.115, attack: 0.012 });
			break;
		}
		case "correct": {
			// 明亮的大三和弦上行，尾音略微延长。
			addTone(ctx, destination, { frequency: 659.25, start, duration: 0.2, peak: 0.14 });
			addTone(ctx, destination, { frequency: 783.99, start: start + 0.085, duration: 0.22, peak: 0.14 });
			addTone(ctx, destination, { frequency: 1046.5, start: start + 0.17, duration: 0.42, peak: 0.16 });
			addTone(ctx, destination, { type: "sine", frequency: 1567.98, start: start + 0.19, duration: 0.34, peak: 0.035, attack: 0.02 });
			break;
		}
		case "wrong": {
			// 下行的小三度，音量克制，不做刺耳的蜂鸣。
			addTone(ctx, destination, { frequency: 392, start, duration: 0.18, peak: 0.14 });
			addTone(ctx, destination, { frequency: 293.66, start: start + 0.125, duration: 0.32, peak: 0.14 });
			break;
		}
		case "give-up": {
			// 一声下滑的轻叹，配合下行气声与低音收尾。
			addNoiseSweep(ctx, destination, { start, duration: 0.34, peak: 0.022, from: 1600, to: 520, q: 0.8 });
			addTone(ctx, destination, { frequency: 440, endFrequency: 329.63, start, duration: 0.4, peak: 0.11, attack: 0.025 });
			addTone(ctx, destination, { type: "sine", frequency: 293.66, start: start + 0.24, duration: 0.34, peak: 0.075, attack: 0.02 });
			break;
		}
		default: return false;
	}
	return true;
}

function schedulePlayback(ctx, name) {
	if (!enabled || ctx.state !== "running") return false;
	stopAllSound();
	try {
		return scheduleEffect(ctx, master, name, ctx.currentTime + 0.012);
	} catch (error) {
		return false;
	}
}

export function playSoundEffect(name) {
	if (!enabled || !unlocked || !SOUND_EFFECTS.includes(name)) return false;
	const ctx = getContext();
	if (!ctx) return false;
	if (ctx.state === "running") {
		pendingEffect = null;
		return schedulePlayback(ctx, name);
	}
	if (ctx.state === "suspended") {
		pendingEffect = name;
		try {
			const attempt = ctx.resume();
			if (attempt && typeof attempt.then === "function") {
				attempt.then(() => {
					const queued = pendingEffect;
					pendingEffect = null;
					if (queued) schedulePlayback(ctx, queued);
				}).catch(() => { pendingEffect = null; });
			}
			return true;
		} catch (error) {
			pendingEffect = null;
			return false;
		}
	}
	return false;
}

export function isSoundEnabled() {
	return enabled;
}

export function setSoundEnabled(value) {
	const next = Boolean(value);
	if (next === enabled) return enabled;
	enabled = next;
	try {
		window.localStorage.setItem(STORAGE_KEY, String(enabled));
	} catch (error) {}
	if (enabled) {
		unlockAudio();
	} else {
		pendingEffect = null;
		stopAllSound();
	}
	notify();
	return enabled;
}

export function toggleSound() {
	return setSoundEnabled(!enabled);
}

export function onSoundChange(listener) {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

if (typeof window !== "undefined") {
	// 首次点击或按键时解锁音频上下文；页面刚打开时的自动抽题不会排队补播。
	window.addEventListener("pointerdown", unlockAudio, { capture: true, passive: true });
	window.addEventListener("keydown", unlockAudio, { capture: true });
	window.addEventListener("storage", (event) => {
		if (event.key !== STORAGE_KEY && event.key !== null) return;
		const next = readEnabled();
		if (next === enabled) return;
		enabled = next;
		if (!enabled) {
			pendingEffect = null;
			stopAllSound();
		}
		notify();
	});
}
