import { buildQuizChoices } from "./word-utils.js";
import { drawRandomWord } from "./random-pool.js";
import { createWordCard } from "./word-card.js";
import { addFavorite, isFavorite, onFavoritesChange, removeFavorite, toggleFavorite } from "./favorites.js";
import {
	canSpeak,
	isSpeechEnabled,
	onSpeechChange,
	speakSequence,
	toggleSpeech
} from "./speech.js";
import { playSoundEffect } from "./sound-effects.js";
import { recordQuizAttempt } from "./quiz-progress.js";

const ICON_CORRECT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="m8.5 12.4 2.5 2.5 4.6-5.6"></path></svg>';
const ICON_WRONG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="m9 9 6 6"></path><path d="m15 9-6 6"></path></svg>';
// Lucide circle-x（ISC）：放弃答题不再用纯文字 X，与圆形的下一题图标保持同一套线性语言。
const ICON_GIVEUP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m15 9-6 6"></path><path d="m9 9 6 6"></path></svg>';
const ICON_STAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"></path></svg>';
const ICON_STAR_FILLED = ICON_STAR.replace('fill="none"', 'fill="currentColor"');
const ICON_ARROW_LEFT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 19-7-7 7-7"></path><path d="M19 12H5"></path></svg>';
const ICON_ARROW_RIGHT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"></path><path d="m12 5 7 7-7 7"></path></svg>';
// Lucide circle-arrow-right（ISC）：下一题不再沿用收藏用的星形图标。
const ICON_NEXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m12 16 4-4-4-4"></path><path d="M8 12h8"></path></svg>';
const CORRECT_ADVANCE_DELAY = 1200;

export function createQuizView({ root, bank, isActive, onToast, onNavigateWord, wordPreview }) {
	const bankLabel = root.querySelector("#quizBankLabel");
	const countLabel = root.querySelector("#quizCount");
	const accuracyLabel = root.querySelector("#quizAcc");
	const masteryLabel = root.querySelector("#quizMaster");
	const cardMount = root.querySelector("#quizCardMount");
	const optionsRoot = root.querySelector("#quizOptions");
	const actionsRoot = root.querySelector("#quizActions");
	const announcement = root.querySelector("#quizAnnouncement");

	const card = createWordCard("quiz");
	cardMount.append(card.root);
	card.setSpeechState(isSpeechEnabled());

	let currentBank = bank;
	let quizCount = 0;
	let quizCorrect = 0;
	let quizTotal = 0;
	let quizAnswer = null;
	let quizLocked = false;
	let quizResult = null;
	let autoNextTimer = 0;
	let hoveredOptionRow = null;
	let focusedOptionRow = null;
	let pointerPosition = null;
	let quizActive = false;

	function updateStats() {
		countLabel.textContent = `第 ${quizCount} 题`;
		if (quizTotal === 0) {
			accuracyLabel.textContent = "正确率 --";
			masteryLabel.textContent = "掌握 --";
			return;
		}
		const rate = quizCorrect / quizTotal;
		accuracyLabel.textContent = `正确率 ${Math.round(rate * 100)}%`;
		masteryLabel.textContent = `掌握 ${Math.round(rate * currentBank.total)}`;
	}

	function hidePreview() {
		wordPreview.hide();
	}

	function clearPreviewState() {
		hoveredOptionRow = null;
		focusedOptionRow = null;
		pointerPosition = null;
		hidePreview();
	}

	function syncPreview() {
		if (!quizLocked || !quizAnswer || !isActive()) {
			hidePreview();
			return;
		}
		const row = hoveredOptionRow || focusedOptionRow;
		if (!row || !row.isConnected || !optionsRoot.contains(row) || row.hidden) {
			hidePreview();
			return;
		}
		const option = row.querySelector(".quiz-option");
		if (!option) {
			hidePreview();
			return;
		}
		const point = row === hoveredOptionRow ? pointerPosition : null;
		const shown = wordPreview.show({
			bank: currentBank,
			word: row.dataset.word,
			trigger: option,
			point
		});
		if (!shown) hidePreview();
	}

	function bindOptionPreview(row) {
		row.addEventListener("pointerenter", (event) => {
			if (event.pointerType === "touch") return;
			hoveredOptionRow = row;
			pointerPosition = { x: event.clientX, y: event.clientY };
			syncPreview();
		});
		row.addEventListener("pointermove", (event) => {
			if (event.pointerType === "touch") return;
			hoveredOptionRow = row;
			pointerPosition = { x: event.clientX, y: event.clientY };
			syncPreview();
		});
		row.addEventListener("pointerleave", () => {
			if (hoveredOptionRow === row) {
				hoveredOptionRow = null;
				pointerPosition = null;
			}
			syncPreview();
		});
	}

	function speakPrompt() {
		if (!quizAnswer) return;
		if (!canSpeak()) {
			onToast("当前浏览器不支持朗读");
			return;
		}
		const entry = currentBank.wordMap.get(quizAnswer);
		if (!entry) return;
		speakSequence([{ text: entry.meaning, lang: "zh-CN", rate: 0.8 }]);
	}

	function speakCorrectOption() {
		if (!isSpeechEnabled() || !canSpeak() || !quizAnswer) return;
		speakSequence([{ text: quizAnswer, lang: "en-US", rate: 0.9 }]);
	}

	function hideAnswerActions() {
		stopAutoNext();
		quizResult = null;
		actionsRoot.hidden = true;
		announcement.textContent = "";
		hidePreview();
	}

	function stopAutoNext() {
		if (!autoNextTimer) return;
		window.clearTimeout(autoNextTimer);
		autoNextTimer = 0;
	}

	function canAutoNext() {
		return quizLocked && quizResult === "success" && Boolean(quizAnswer) && !isFavorite(currentBank.id, quizAnswer);
	}

	/** 答对且未收藏时停留片刻再出下一题；已收藏的答对题不自动跳。
	 *  不读取 :hover / 焦点来判断暂停，操作卡片隐藏后会残留过期的 :hover 状态。 */
	function scheduleAutoNext() {
		stopAutoNext();
		if (!canAutoNext()) return;
		autoNextTimer = window.setTimeout(() => {
			autoNextTimer = 0;
			if (canAutoNext() && isActive()) randQuiz({ focus: isActive() });
		}, CORRECT_ADVANCE_DELAY);
	}

	function syncAnswerActions() {
		if (!quizLocked || !quizAnswer) return;
		const favorite = isFavorite(currentBank.id, quizAnswer);
		// 每张卡只保留一个主动作文案；左键切换收藏状态，右键直接进入下一题并保留原收藏状态。
		favoriteAction.label.textContent = favorite ? "取消收藏" : "收藏";
		skipAction.label.textContent = "下一题";
		favoriteAction.button.setAttribute("aria-label", `${favorite ? "取消收藏" : "收藏"}，下一题（←）`);
		favoriteAction.button.title = `${favorite ? "取消收藏" : "收藏"}，下一题（←）`;
		skipAction.button.setAttribute("aria-label", favorite ? "下一题（保留收藏）（→）" : "下一题（不收藏）（→）");
		skipAction.button.title = favorite ? "下一题（保留收藏）（→）" : "下一题（不收藏）（→）";
		// 未收藏用空心星，已收藏（按钮显示“取消收藏”）用实心星。
		favoriteAction.icon.innerHTML = favorite ? ICON_STAR_FILLED : ICON_STAR;
		favoriteAction.button.classList.toggle("is-favorite", favorite);
	}

	function advanceWithFavoriteToggle(toggleFavorite) {
		if (!quizLocked || !quizAnswer) return;
		const word = quizAnswer;
		const favorite = isFavorite(currentBank.id, word);
		if (toggleFavorite) {
			if (favorite) {
				removeFavorite(currentBank.id, word);
				onToast(`已取消收藏：${word}`);
			} else {
				addFavorite(currentBank.id, word);
				onToast(`已收藏：${word}`);
			}
		}
		randQuiz({ focus: isActive() });
	}

	function createAnswerAction({ modifier, shortcut, icon, keyIcon }) {
		const button = document.createElement("button");
		button.type = "button";
		button.className = `quiz-action quiz-action--${modifier}`;
		button.setAttribute("aria-keyshortcuts", shortcut);
		const iconSlot = document.createElement("span");
		iconSlot.className = "quiz-action__icon";
		iconSlot.setAttribute("aria-hidden", "true");
		iconSlot.innerHTML = icon;
		const copy = document.createElement("span");
		copy.className = "quiz-action__copy";
		const label = document.createElement("span");
		label.className = "quiz-action__label";
		copy.append(label);
		const key = document.createElement("kbd");
		key.className = "quiz-action__key";
		key.setAttribute("aria-hidden", "true");
		key.innerHTML = keyIcon;
		button.append(iconSlot, copy, key);
		return { button, label, icon: iconSlot };
	}

	function showAnswerActions(result) {
		stopAutoNext();
		quizResult = result;
		syncAnswerActions();
		actionsRoot.hidden = false;
		const title = result === "success" ? "回答正确" : result === "fail" ? "回答错误" : "已放弃本题";
		announcement.textContent = `${title}。正确答案是 ${quizAnswer}。`;
		actionsRoot.scrollIntoView({ behavior: "smooth", block: "nearest" });
	}

const favoriteAction = createAnswerAction({ modifier: "favorite", shortcut: "ArrowLeft", icon: ICON_STAR, keyIcon: ICON_ARROW_LEFT });
	const skipAction = createAnswerAction({ modifier: "skip", shortcut: "ArrowRight", icon: ICON_NEXT, keyIcon: ICON_ARROW_RIGHT });
	actionsRoot.append(favoriteAction.button, skipAction.button);
	skipAction.button.addEventListener("click", () => advanceWithFavoriteToggle(false));
	favoriteAction.button.addEventListener("click", () => advanceWithFavoriteToggle(true));

	function createOptionFavorite(word) {
		const favorite = document.createElement("button");
		favorite.type = "button";
		favorite.className = "quiz-option__favorite";
		favorite.dataset.word = word;
		favorite.innerHTML = ICON_STAR;
		return favorite;
	}

	function syncOptionFavorites() {
		for (const button of optionsRoot.querySelectorAll(".quiz-option__favorite")) {
			const word = button.dataset.word;
			// 作答前统一显示为未收藏，避免从星标状态直接看出正确答案。
			const favorite = quizLocked && isFavorite(currentBank.id, word);
			button.setAttribute("aria-pressed", favorite ? "true" : "false");
			const label = `${favorite ? "取消收藏" : "收藏"}：${word}`;
			button.setAttribute("aria-label", label);
		}
	}

	function syncFavoriteIndicators() {
		if (!quizAnswer) return;
		const revealState = quizLocked && isFavorite(currentBank.id, quizAnswer);
		card.setFavoriteState(revealState);
		syncOptionFavorites();
		syncAnswerActions();
	}

	function toggleOptionFavorite(word) {
		if (!word) return;
		if (!quizLocked) {
			// 作答前状态隐藏，只允许收藏，避免“未点亮却点击取消”的矛盾。
			addFavorite(currentBank.id, word);
			onToast(`已收藏：${word}`);
			return;
		}
		const favorite = toggleFavorite(currentBank.id, word);
		onToast(favorite ? `已收藏：${word}` : `已取消收藏：${word}`);
	}

	function renderOptions(words) {
		clearPreviewState();
		optionsRoot.replaceChildren();
		for (let index = 0; index < words.length; index += 1) {
			const word = words[index];
			const entry = currentBank.wordMap.get(word);
			if (!entry) continue;
			const row = document.createElement("div");
			row.className = "quiz-option-row";
			row.dataset.word = word;

			const option = document.createElement("button");
			option.type = "button";
			option.className = "quiz-option";
			option.dataset.word = word;

			const letter = document.createElement("span");
			letter.className = "quiz-option__letter";
			letter.setAttribute("aria-hidden", "true");
			letter.textContent = String.fromCharCode(65 + index);

			const content = document.createElement("span");
			content.className = "quiz-option__content";
			const wordElement = document.createElement("span");
			wordElement.className = "quiz-option__word";
			wordElement.textContent = entry.word;
			const meaning = document.createElement("span");
			meaning.className = "quiz-option__meaning";
			meaning.textContent = entry.meaning;
			meaning.hidden = true;
			content.append(wordElement, meaning);

			const mark = document.createElement("span");
			mark.className = "quiz-option__mark";
			mark.setAttribute("aria-hidden", "true");

			option.append(letter, content, mark);
			row.append(option, createOptionFavorite(word));
			optionsRoot.append(row);
			bindOptionPreview(row);
		}
		const giveUpRow = document.createElement("div");
		giveUpRow.className = "quiz-option-row quiz-option-row--giveup";
		const giveUp = document.createElement("button");
		giveUp.type = "button";
		giveUp.className = "quiz-option quiz-option--giveup";
		const giveUpLetter = document.createElement("span");
		giveUpLetter.className = "quiz-option__letter";
		giveUpLetter.setAttribute("aria-hidden", "true");
		giveUpLetter.innerHTML = ICON_GIVEUP;
		const giveUpContent = document.createElement("span");
		giveUpContent.className = "quiz-option__content";
		const giveUpLabel = document.createElement("span");
		giveUpLabel.className = "quiz-option__word";
		giveUpLabel.textContent = "放弃答题";
		giveUpContent.append(giveUpLabel);
		giveUp.append(giveUpLetter, giveUpContent);
		giveUpRow.append(giveUp);
		optionsRoot.append(giveUpRow);
		syncOptionFavorites();
	}

	function markOptions(wrongWord = null) {
		for (const row of optionsRoot.querySelectorAll(".quiz-option-row:not(.quiz-option-row--giveup)")) {
			const option = row.querySelector(".quiz-option");
			if (!option) continue;
			option.disabled = true;
			row.classList.add("is-answered");
			const meaning = option.querySelector(".quiz-option__meaning");
			if (meaning) meaning.hidden = false;
			const mark = option.querySelector(".quiz-option__mark");
			const word = row.dataset.word;
			if (word === quizAnswer) {
				row.classList.add("is-correct");
				if (mark) mark.innerHTML = ICON_CORRECT;
			} else if (wrongWord && word === wrongWord) {
				row.classList.add("is-wrong");
				if (mark) mark.innerHTML = ICON_WRONG;
			}
		}
		const giveUpRow = optionsRoot.querySelector(".quiz-option-row--giveup");
		if (!giveUpRow) return;
		const giveUp = giveUpRow.querySelector(".quiz-option--giveup");
		if (giveUp) giveUp.disabled = true;
		giveUpRow.hidden = true;
	}

	function enableJump() {
		for (const row of optionsRoot.querySelectorAll(".quiz-option-row:not(.quiz-option-row--giveup)")) {
			const option = row.querySelector(".quiz-option");
			if (!option) continue;
			option.disabled = false;
			row.classList.add("is-jumpable");
		}
	}

	function pick(word) {
		if (quizLocked) return;
		quizLocked = true;
		quizTotal += 1;
		const isCorrect = word === quizAnswer;
		if (isCorrect) quizCorrect += 1;
		recordQuizAttempt(currentBank.id, quizAnswer, { correct: isCorrect });
		markOptions(isCorrect ? null : word);
		syncFavoriteIndicators();
		showAnswerActions(isCorrect ? "success" : "fail");
		playSoundEffect(isCorrect ? "correct" : "wrong");
		speakCorrectOption();
		updateStats();
		if (!isCorrect) enableJump();
		else scheduleAutoNext();
		syncPreview();
	}

	function giveUpPick() {
		if (quizLocked) return;
		quizLocked = true;
		quizTotal += 1;
		recordQuizAttempt(currentBank.id, quizAnswer, { correct: false });
		markOptions(null);
		syncFavoriteIndicators();
		showAnswerActions("giveup");
		playSoundEffect("give-up");
		speakCorrectOption();
		updateStats();
		enableJump();
		syncPreview();
	}

	function randQuiz({ focus = false } = {}) {
		const answer = drawRandomWord(currentBank.id, { excludeWord: quizAnswer });
		if (!answer) return;
		quizAnswer = answer;
		quizCount += 1;
		quizLocked = false;
		const entry = currentBank.wordMap.get(answer);
		if (entry) card.setPrompt(entry, currentBank);
		renderOptions(buildQuizChoices(currentBank, answer));
		syncFavoriteIndicators();
		hideAnswerActions();
		updateStats();
		if (quizActive) playSoundEffect("new-question");
		if (focus && isActive()) {
			const firstOption = optionsRoot.querySelector(".quiz-option");
			if (firstOption) firstOption.focus({ preventScroll: true });
		}
	}

	function setBank(nextBank) {
		currentBank = nextBank;
		bankLabel.textContent = currentBank.name;
		quizCount = 0;
		quizCorrect = 0;
		quizTotal = 0;
		quizAnswer = null;
		quizLocked = false;
		hideAnswerActions();
		updateStats();
		randQuiz();
	}

	card.wordButton.addEventListener("click", speakPrompt);
	card.speechButton.addEventListener("click", () => {
		if (!canSpeak()) {
			onToast("当前浏览器不支持朗读");
			return;
		}
		toggleSpeech();
	});

	onSpeechChange((enabled) => {
		card.setSpeechState(enabled);
		if (enabled && isActive() && quizLocked && quizAnswer) speakCorrectOption();
	});

	card.favoriteButton.addEventListener("click", () => {
		if (!quizAnswer) return;
		if (!quizLocked) {
			// 作答前不显示收藏状态，也不把答案单词写进提示；点击只负责收藏。
			addFavorite(currentBank.id, quizAnswer);
			onToast("已收藏本题单词");
		} else {
			const favorite = toggleFavorite(currentBank.id, quizAnswer);
			onToast(favorite ? `已收藏：${quizAnswer}` : `已取消收藏：${quizAnswer}`);
		}
	});

	onFavoritesChange(() => {
		syncFavoriteIndicators();
		if (quizLocked && quizResult === "success" && quizAnswer && isFavorite(currentBank.id, quizAnswer)) stopAutoNext();
	});

	optionsRoot.addEventListener("click", (event) => {
		const favoriteButton = event.target.closest(".quiz-option__favorite");
		if (favoriteButton) {
			toggleOptionFavorite(favoriteButton.dataset.word);
			return;
		}
		const giveUp = event.target.closest(".quiz-option--giveup");
		if (giveUp) {
			if (!quizLocked) giveUpPick();
			return;
		}
		const option = event.target.closest(".quiz-option");
		if (!option) return;
		const row = option.closest(".quiz-option-row");
		const word = option.dataset.word;
		if (!quizLocked) {
			pick(word);
		} else if (row && row.classList.contains("is-jumpable")) {
			onNavigateWord(word);
		}
	});

	optionsRoot.addEventListener("focusin", (event) => {
		const target = event.target;
		if (!(target instanceof Element)) return;
		const row = target.closest(".quiz-option-row:not(.quiz-option-row--giveup)");
		if (!row || !optionsRoot.contains(row)) return;
		if (!target.matches(":focus-visible")) return;
		focusedOptionRow = row;
		syncPreview();
	});

	optionsRoot.addEventListener("focusout", (event) => {
		const target = event.target;
		if (!(target instanceof Element)) return;
		const row = target.closest(".quiz-option-row");
		if (!row) return;
		const next = event.relatedTarget;
		if (next instanceof Node && row.contains(next)) return;
		if (focusedOptionRow === row) focusedOptionRow = null;
		syncPreview();
	});

	window.addEventListener("pointerdown", () => {
		if (!focusedOptionRow) return;
		focusedOptionRow = null;
		syncPreview();
	});

	window.addEventListener("keydown", (event) => {
		if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
		if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if (!isActive() || !quizLocked || actionsRoot.hidden) return;
		const target = event.target;
		if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='dialog']")) return;
		if (document.querySelector("#settingsMenu:not([hidden])")) return;
		event.preventDefault();
		advanceWithFavoriteToggle(event.key === "ArrowLeft");
	});

	setBank(bank);

	/** 离开测验时暂停待执行的自动跳题；返回时如果仍停留在正确结果，重新给足停留时间。 */
	function setActive(active) {
		const wasActive = quizActive;
		quizActive = active;
		if (active) {
			if (!wasActive && !quizLocked) playSoundEffect("new-question");
			if (canAutoNext()) scheduleAutoNext();
		} else {
			stopAutoNext();
			clearPreviewState();
		}
	}

	return { setBank, setActive };
}
