import { buildQuizChoices } from "./word-utils.js";
import { drawRandomWord, getQuizCoverage } from "./random-pool.js";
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
import { onQuizProgressChange, recordQuizAttempt } from "./quiz-progress.js";
import { getMasteryInterval } from "./quiz-stats.js";

const ICON_CORRECT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="m8.5 12.4 2.5 2.5 4.6-5.6"></path></svg>';
const ICON_WRONG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="m9 9 6 6"></path><path d="m15 9-6 6"></path></svg>';
const ICON_STAR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"></path></svg>';
const ICON_STAR_FILLED = ICON_STAR.replace('fill="none"', 'fill="currentColor"');
// Lucide circle-arrow-right（ISC）：下一题不再沿用收藏用的星形图标。
const ICON_NEXT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m12 16 4-4-4-4"></path><path d="M8 12h8"></path></svg>';
// Lucide circle-arrow-left（ISC）：与下一题组成方向一致的上一题图标。
const ICON_PREVIOUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="m12 8-4 4 4 4"></path><path d="M16 12H8"></path></svg>';
const CORRECT_ADVANCE_DELAY = 800;

export function createQuizView({ root, bank, isActive, onToast, onNavigateWord, wordPreview }) {
	const bankLabel = root.querySelector("#quizBankLabel");
	const countLabel = root.querySelector("#quizCount");
	const accuracyLabel = root.querySelector("#quizAcc");
	const masteryLabel = root.querySelector("#quizMaster");
	const coverageLabel = root.querySelector("#quizCoverage");
	const cardMount = root.querySelector("#quizCardMount");
	const optionsRoot = root.querySelector("#quizOptions");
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
	// 只保留上一题与当前题两个状态：回看上一题时不重新抽题、不重复记分，也不保存更早的记录。
	const quizHistory = [];
	let historyIndex = -1;
	// 第五行始终是两个固定槽位：左槽在作答前是“上一题”，作答后切换为“收藏 / 取消收藏”；右槽负责“下一题”。
	const footerButtons = { left: null, right: null };

	function currentEntry() {
		return historyIndex >= 0 ? quizHistory[historyIndex] : null;
	}

	function updateStats() {
		const entry = currentEntry();
		countLabel.textContent = `第 ${entry ? entry.number : quizCount} 题`;
		coverageLabel.textContent = `覆盖度 ${Math.round(getQuizCoverage(currentBank.id) * 100)}%`;
		if (quizTotal === 0) {
			accuracyLabel.textContent = "正确率 --";
			masteryLabel.textContent = "掌握 --";
			masteryLabel.title = "答完题目后，显示按正确率和已答题数估算的已掌握词数（95% Wilson 置信区间）";
			return;
		}
		const rate = quizCorrect / quizTotal;
		accuracyLabel.textContent = `正确率 ${Math.round(rate * 100)}%`;
		const mastery = getMasteryInterval(quizCorrect, quizTotal, currentBank.total);
		masteryLabel.textContent = `掌握 ${mastery.estimate}±${mastery.margin}`;
		masteryLabel.title = `已答 ${quizTotal} 题，答对 ${quizCorrect} 题；按 Wilson 95% 置信区间（中点 ± 半宽）估算词库中的已掌握词数`;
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

	function clearAnswerState() {
		stopAutoNext();
		quizResult = null;
		announcement.textContent = "";
		hidePreview();
	}

	function stopAutoNext() {
		if (!autoNextTimer) return;
		window.clearTimeout(autoNextTimer);
		autoNextTimer = 0;
	}

	function canAutoNext() {
		const entry = currentEntry();
		return quizLocked && quizResult === "success" && Boolean(quizAnswer)
			&& historyIndex === quizHistory.length - 1 && Boolean(entry) && !entry.autoNextDismissed
			&& !isFavorite(currentBank.id, quizAnswer);
	}

	/** 答对且未收藏时停留片刻再出下一题；已收藏的答对题不自动跳。
	 *  不读取 :hover / 焦点来判断暂停，第五行按钮切换后会残留过期的 :hover 状态。 */
	function scheduleAutoNext() {
		stopAutoNext();
		if (!canAutoNext()) return;
		autoNextTimer = window.setTimeout(() => {
			autoNextTimer = 0;
			if (canAutoNext() && isActive()) randQuiz({ focus: isActive() });
		}, CORRECT_ADVANCE_DELAY);
	}

	function advanceAfterAnswer() {
		// 回看时“下一题”先沿历史向前；已在最新一题时才抽取新题。
		if (historyIndex < quizHistory.length - 1) {
			navigateHistory(1, { focus: isActive() });
			return;
		}
		randQuiz({ focus: isActive() });
	}

	function toggleFavoriteAndAdvance() {
		if (!quizLocked || !quizAnswer) return;
		const word = quizAnswer;
		if (isFavorite(currentBank.id, word)) {
			removeFavorite(currentBank.id, word);
			onToast(`已取消收藏：${word}`);
		} else {
			addFavorite(currentBank.id, word);
			onToast(`已收藏：${word}`);
		}
		advanceAfterAnswer();
	}

	function syncFooterControls() {
		const { left, right } = footerButtons;
		if (!left || !right) return;
		right.disabled = false;
		right.setAttribute("aria-keyshortcuts", "ArrowRight");
		left.setAttribute("aria-keyshortcuts", "ArrowLeft");
		if (quizLocked && quizAnswer) {
			const favorite = isFavorite(currentBank.id, quizAnswer);
			const favoriteLabel = favorite ? "取消收藏" : "收藏";
			// 作答后，同一个左槽从“上一题”切为“收藏 / 取消收藏”；右槽始终是“下一题”。
			left.disabled = false;
			left.querySelector(".quiz-footer__icon").innerHTML = favorite ? ICON_STAR_FILLED : ICON_STAR;
			left.querySelector(".quiz-footer__label").textContent = favoriteLabel;
			left.setAttribute("aria-label", `${favoriteLabel}，下一题（←）`);
			left.title = `${favoriteLabel}，下一题（←）`;
			const reviewing = historyIndex < quizHistory.length - 1;
			const nextLabel = reviewing ? "下一题：查看较新的题目" : favorite ? "下一题（保留收藏）（→）" : "下一题（不收藏）（→）";
			right.setAttribute("aria-label", nextLabel);
			right.title = nextLabel;
			return;
		}
		const canGoPrevious = historyIndex > 0;
		left.disabled = !canGoPrevious;
		left.querySelector(".quiz-footer__icon").innerHTML = ICON_PREVIOUS;
		left.querySelector(".quiz-footer__label").textContent = "上一题";
		left.setAttribute("aria-label", canGoPrevious ? "上一题（←）：查看上一次答完的状态" : "上一题：还没有上一题");
		left.title = canGoPrevious ? "查看上一次答完的状态（←）" : "还没有上一题";
		right.setAttribute("aria-label", "下一题（→）：放弃本题并显示答案");
		right.title = "放弃本题并显示答案（→）";
	}

	function navigateHistory(offset, { focus = false } = {}) {
		const nextIndex = historyIndex + offset;
		if (nextIndex < 0 || nextIndex >= quizHistory.length) return;
		if (offset < 0) {
			stopAutoNext();
			const entry = currentEntry();
			// 用户主动翻看历史后，回到这一题也不再自动跳走。
			if (entry && entry.result === "success") entry.autoNextDismissed = true;
		}
		renderHistoryEntry(nextIndex);
		if (!focus || !isActive()) return;
		const entry = quizHistory[nextIndex];
		if (!entry.result) {
			const firstOption = optionsRoot.querySelector(".quiz-option-row .quiz-option");
			if (firstOption) firstOption.focus({ preventScroll: true });
		} else if (offset < 0 && footerButtons.left && !footerButtons.left.disabled) {
			footerButtons.left.focus({ preventScroll: true });
		} else if (footerButtons.right) {
			footerButtons.right.focus({ preventScroll: true });
		}
	}

	/** 点击和方向键都只激活同一个槽位；按钮当前显示什么，就执行什么。 */
	function runFooterAction(slot) {
		const button = footerButtons[slot];
		if (!button || button.disabled) return;
		if (slot === "left") {
			if (quizLocked && quizAnswer) toggleFavoriteAndAdvance();
			else navigateHistory(-1, { focus: isActive() });
			return;
		}
		if (historyIndex < quizHistory.length - 1) {
			navigateHistory(1, { focus: isActive() });
			return;
		}
		if (!quizLocked) {
			giveUpPick();
			return;
		}
		advanceAfterAnswer();
	}

	function showAnswerState(result, { scroll = true } = {}) {
		stopAutoNext();
		quizResult = result;
		syncFooterControls();
		const title = result === "success" ? "回答正确" : result === "fail" ? "回答错误" : "已放弃本题";
		announcement.textContent = `${title}。正确答案是 ${quizAnswer}。`;
		if (scroll && footerButtons.right) footerButtons.right.scrollIntoView({ behavior: "smooth", block: "nearest" });
	}

	function renderHistoryEntry(index) {
		const entry = quizHistory[index];
		if (!entry) return;
		stopAutoNext();
		clearPreviewState();
		historyIndex = index;
		quizAnswer = entry.answer;
		quizLocked = Boolean(entry.result);
		quizResult = entry.result;
		const wordEntry = currentBank.wordMap.get(entry.answer);
		if (wordEntry) card.setPrompt(wordEntry, currentBank);
		renderOptions(entry.choices);
		if (entry.result) {
			markOptions(entry.wrongWord);
			syncFavoriteIndicators();
			showAnswerState(entry.result, { scroll: false });
			if (entry.result !== "success") enableJump();
		} else {
			clearAnswerState();
			syncFavoriteIndicators();
		}
		updateStats();
		syncFooterControls();
	}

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
		syncFooterControls();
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
		const footer = document.createElement("div");
		footer.className = "quiz-footer";
		const createFooterButton = (slot, icon, labelText) => {
			const button = document.createElement("button");
			button.type = "button";
			button.className = "quiz-footer__button";
			button.dataset.footerSlot = slot;
			const iconBadge = document.createElement("span");
			iconBadge.className = "quiz-footer__icon";
			iconBadge.setAttribute("aria-hidden", "true");
			iconBadge.innerHTML = icon;
			const content = document.createElement("span");
			content.className = "quiz-footer__content";
			const label = document.createElement("span");
			label.className = "quiz-footer__label";
			label.textContent = labelText;
			content.append(label);
			button.append(iconBadge, content);
			return button;
		};
		footerButtons.left = createFooterButton("left", ICON_PREVIOUS, "上一题");
		footerButtons.right = createFooterButton("right", ICON_NEXT, "下一题");
		footer.append(footerButtons.left, footerButtons.right);
		optionsRoot.append(footer);
		syncOptionFavorites();
		syncFooterControls();
	}

	function markOptions(wrongWord = null) {
		for (const row of optionsRoot.querySelectorAll(".quiz-option-row")) {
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
		syncFooterControls();
	}

	function enableJump() {
		for (const row of optionsRoot.querySelectorAll(".quiz-option-row")) {
			const option = row.querySelector(".quiz-option");
			if (!option) continue;
			option.disabled = false;
			row.classList.add("is-jumpable");
		}
	}

	function pick(word) {
		if (quizLocked) return;
		const entry = currentEntry();
		if (!entry || historyIndex !== quizHistory.length - 1) return;
		quizLocked = true;
		entry.result = word === quizAnswer ? "success" : "fail";
		entry.wrongWord = entry.result === "fail" ? word : null;
		entry.autoNextDismissed = false;
		quizTotal += 1;
		const isCorrect = entry.result === "success";
		if (isCorrect) quizCorrect += 1;
		recordQuizAttempt(currentBank.id, quizAnswer, { correct: isCorrect });
		markOptions(isCorrect ? null : word);
		syncFavoriteIndicators();
		showAnswerState(isCorrect ? "success" : "fail");
		playSoundEffect(isCorrect ? "correct" : "wrong");
		speakCorrectOption();
		updateStats();
		if (!isCorrect) enableJump();
		else scheduleAutoNext();
		syncFooterControls();
		syncPreview();
	}

	function giveUpPick() {
		if (quizLocked) return;
		const entry = currentEntry();
		if (!entry || historyIndex !== quizHistory.length - 1) return;
		quizLocked = true;
		entry.result = "giveup";
		entry.wrongWord = null;
		entry.autoNextDismissed = false;
		quizTotal += 1;
		recordQuizAttempt(currentBank.id, quizAnswer, { correct: false });
		markOptions(null);
		syncFavoriteIndicators();
		showAnswerState("giveup");
		playSoundEffect("give-up");
		speakCorrectOption();
		updateStats();
		enableJump();
		syncFooterControls();
		syncPreview();
	}

	function randQuiz({ focus = false } = {}) {
		const answer = drawRandomWord(currentBank.id, { excludeWord: quizAnswer });
		if (!answer) return;
		quizAnswer = answer;
		quizCount += 1;
		quizLocked = false;
		const historyEntry = {
			number: quizCount,
			answer,
			choices: buildQuizChoices(currentBank, answer),
			result: null,
			wrongWord: null,
			autoNextDismissed: false
		};
		if (quizHistory.length >= 2) quizHistory.shift();
		quizHistory.push(historyEntry);
		historyIndex = quizHistory.length - 1;
		const entry = currentBank.wordMap.get(answer);
		if (entry) card.setPrompt(entry, currentBank);
		renderOptions(historyEntry.choices);
		syncFavoriteIndicators();
		clearAnswerState();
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
		quizHistory.length = 0;
		historyIndex = -1;
		footerButtons.left = null;
		footerButtons.right = null;
		clearAnswerState();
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
		updateStats();
		if (quizLocked && quizResult === "success" && quizAnswer && isFavorite(currentBank.id, quizAnswer)) stopAutoNext();
	});

	optionsRoot.addEventListener("click", (event) => {
		const favoriteButton = event.target.closest(".quiz-option__favorite");
		if (favoriteButton) {
			toggleOptionFavorite(favoriteButton.dataset.word);
			return;
		}
		const footerButton = event.target.closest(".quiz-footer__button");
		if (footerButton) {
			runFooterAction(footerButton.dataset.footerSlot);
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
		const row = target.closest(".quiz-option-row");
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
		if (!isActive()) return;
		const target = event.target;
		if (target instanceof Element && target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='dialog']")) return;
		if (document.querySelector("#settingsMenu:not([hidden])")) return;
		const slot = event.key === "ArrowLeft" ? "left" : "right";
		if (!footerButtons[slot] || footerButtons[slot].disabled) return;
		event.preventDefault();
		runFooterAction(slot);
	});

	onQuizProgressChange(updateStats);
	window.addEventListener("focus", updateStats);
	document.addEventListener("visibilitychange", () => {
		if (!document.hidden) updateStats();
	});
	setBank(bank);

	/** 离开测验时暂停待执行的自动跳题；返回时如果仍停留在正确结果，重新给足停留时间。 */
	function setActive(active) {
		const wasActive = quizActive;
		quizActive = active;
		if (active) {
			updateStats();
			if (!wasActive && !quizLocked) playSoundEffect("new-question");
			if (canAutoNext()) scheduleAutoNext();
		} else {
			stopAutoNext();
			clearPreviewState();
		}
	}

	return { setBank, setActive };
}
