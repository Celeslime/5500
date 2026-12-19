import { findRelatedGroups } from "./word-utils.js";

const EDGE = 10;
const CURSOR_OFFSET_X = 16;
const CURSOR_OFFSET_Y = 18;
const FOLLOW_TIME_CONSTANT = 55;
const FADE_OUT_DELAY = 180;
// 鼠标快速划过词条时先不检索；停在同一词上片刻后再补齐联想，避免每个词都同步刷新整张卡。
const RELATED_LOOKUP_DELAY = 90;

// 词库是只读的；按 bank 缓存“每栏第一个词”的精简结果，回看已经悬停过的词时立即出完整内容。
const relatedCache = new WeakMap();

function getCachedRelations(bank, word) {
	const cache = relatedCache.get(bank);
	return cache ? cache.get(word) : undefined;
}

function computeRelations(bank, word) {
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
	cacheRelations(bank, word, relations);
	return relations;
}

function cacheRelations(bank, word, relations) {
	let cache = relatedCache.get(bank);
	if (!cache) {
		cache = new Map();
		relatedCache.set(bank, cache);
	}
	cache.set(word, relations);
}

/**
 * 测验选项与收藏夹词条共用的简略词卡。
 * 卡片跟随鼠标，内容来自查词页同样的包含 / 前缀 / 后缀联想，每栏只取第一个词。
 */
export function createWordPreview() {
	const element = document.createElement("aside");
	element.className = "word-preview";
	element.id = "wordPreview";
	element.setAttribute("role", "tooltip");
	element.setAttribute("aria-hidden", "true");
	element.hidden = true;
	document.body.append(element);

	const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
	let renderedKey = "";
	let describedTrigger = null;
	let hideTimer = 0;
	let revealFrame = 0;
	let followFrame = 0;
	let lastFrameTime = 0;
	let wanted = false;
	let targetPosition = null;
	let currentPosition = null;
	let relatedElement = null;
	let relatedLabel = null;
	let pendingLookupTimer = 0;
	let pendingLookupKey = "";
	let lastPoint = null;
	let lastTrigger = null;
	let measuredWidth = 0;
	let measuredHeight = 0;
	let measuredViewportWidth = 0;
	let measuredViewportHeight = 0;
	let sizeDirty = true;
	let lookupWorker = null;
	let lookupWorkerUnavailable = typeof Worker !== "function";
	let nextLookupRequest = 0;
	const workerRequests = new Map();
	const inFlightLookupKeys = new Set();

	function setTrigger(nextTrigger) {
		if (describedTrigger === nextTrigger) return;
		if (describedTrigger) describedTrigger.removeAttribute("aria-describedby");
		describedTrigger = nextTrigger;
		if (describedTrigger) describedTrigger.setAttribute("aria-describedby", element.id);
	}

	function applyPosition(position) {
		element.style.transform = "translate3d(" + position.left + "px, " + position.top + "px, 0)";
	}

	function invalidateSize() {
		sizeDirty = true;
	}

	function ensureSize() {
		const viewportWidth = document.documentElement.clientWidth;
		const viewportHeight = window.innerHeight;
		if (!sizeDirty && measuredViewportWidth === viewportWidth && measuredViewportHeight === viewportHeight) {
			return { width: measuredWidth, height: measuredHeight };
		}
		element.style.maxWidth = Math.max(0, viewportWidth - EDGE * 2) + "px";
		measuredWidth = element.offsetWidth;
		measuredHeight = element.offsetHeight;
		measuredViewportWidth = viewportWidth;
		measuredViewportHeight = viewportHeight;
		sizeDirty = false;
		return { width: measuredWidth, height: measuredHeight };
	}

	function stopFollow() {
		if (followFrame) cancelAnimationFrame(followFrame);
		followFrame = 0;
		targetPosition = null;
	}

	function cancelPendingLookup() {
		if (pendingLookupTimer) {
			clearTimeout(pendingLookupTimer);
			pendingLookupTimer = 0;
		}
		pendingLookupKey = "";
	}

	function failLookupWorker() {
		lookupWorkerUnavailable = true;
		if (lookupWorker) lookupWorker.terminate();
		lookupWorker = null;
		const requests = Array.from(workerRequests.values());
		workerRequests.clear();
		inFlightLookupKeys.clear();
		if (pendingLookupKey && requests.some((request) => request.key === pendingLookupKey)) pendingLookupKey = "";
		const current = requests.find((request) => wanted && renderedKey === request.key);
		if (!current) return;
		const relations = computeRelations(current.bank, current.word);
		if (wanted && renderedKey === current.key) updateRelated(relations);
	}

	function getLookupWorker() {
		if (lookupWorkerUnavailable) return null;
		if (lookupWorker) return lookupWorker;
		try {
			lookupWorker = new Worker(new URL("./related-worker.js", import.meta.url), { type: "module" });
		} catch (error) {
			lookupWorkerUnavailable = true;
			return null;
		}
		lookupWorker.addEventListener("message", (event) => {
			const data = event.data;
			const request = workerRequests.get(data && data.id);
			if (!request) return;
			workerRequests.delete(data.id);
			inFlightLookupKeys.delete(request.key);
			if (pendingLookupKey === request.key) pendingLookupKey = "";
			if (data.error || !Array.isArray(data.relations)) {
				if (wanted && renderedKey === request.key) {
					const relations = computeRelations(request.bank, request.word);
					if (wanted && renderedKey === request.key) updateRelated(relations);
				}
				return;
			}
			cacheRelations(request.bank, request.word, data.relations);
			if (wanted && renderedKey === request.key) updateRelated(data.relations);
		});
		lookupWorker.addEventListener("error", failLookupWorker);
		return lookupWorker;
	}

	function requestRelations(bank, word, key) {
		const worker = getLookupWorker();
		if (!worker) {
			const relations = computeRelations(bank, word);
			pendingLookupKey = "";
			if (wanted && renderedKey === key) updateRelated(relations);
			return;
		}
		const id = ++nextLookupRequest;
		workerRequests.set(id, { key, bank, word });
		inFlightLookupKeys.add(key);
		try {
			worker.postMessage({ id, bankId: bank.id, word });
		} catch (error) {
			failLookupWorker();
		}
	}

	function stepFollow(now) {
		followFrame = 0;
		if (!targetPosition || !currentPosition) return;
		const elapsed = Math.min(Math.max(now - lastFrameTime, 0), 40);
		lastFrameTime = now;
		const progress = reduceMotion.matches ? 1 : 1 - Math.exp(-elapsed / FOLLOW_TIME_CONSTANT);
		currentPosition.left += (targetPosition.left - currentPosition.left) * progress;
		currentPosition.top += (targetPosition.top - currentPosition.top) * progress;
		const remaining = Math.abs(targetPosition.left - currentPosition.left) + Math.abs(targetPosition.top - currentPosition.top);
		if (progress >= 1 || remaining < 0.5) {
			currentPosition.left = targetPosition.left;
			currentPosition.top = targetPosition.top;
			applyPosition(currentPosition);
			targetPosition = null;
			return;
		}
		applyPosition(currentPosition);
		followFrame = requestAnimationFrame(stepFollow);
	}

	function moveTo(position, { snap = false } = {}) {
		if (!currentPosition || snap || reduceMotion.matches) {
			stopFollow();
			currentPosition = { ...position };
			applyPosition(currentPosition);
			return;
		}
		targetPosition = { ...position };
		if (!followFrame) {
			lastFrameTime = performance.now();
			followFrame = requestAnimationFrame(stepFollow);
		}
	}

	function hide() {
		setTrigger(null);
		wanted = false;
		lastPoint = null;
		lastTrigger = null;
		cancelPendingLookup();
		if (revealFrame) {
			cancelAnimationFrame(revealFrame);
			revealFrame = 0;
		}
		if (hideTimer) {
			clearTimeout(hideTimer);
			hideTimer = 0;
		}
		stopFollow();
		if (element.hidden) {
			currentPosition = null;
			return;
		}
		const wasVisible = element.classList.contains("is-visible");
		element.classList.remove("is-visible");
		element.setAttribute("aria-hidden", "true");
		if (!wasVisible || reduceMotion.matches) {
			element.hidden = true;
			currentPosition = null;
			return;
		}
		hideTimer = window.setTimeout(() => {
			hideTimer = 0;
			if (!wanted) {
				element.hidden = true;
				currentPosition = null;
			}
		}, FADE_OUT_DELAY);
	}

	function createRelatedContent(relations) {
		if (relations === undefined) {
			const pending = document.createElement("p");
			pending.className = "word-preview__empty";
			pending.textContent = "正在查找联想词…";
			return pending;
		}
		if (!relations.length) {
			const empty = document.createElement("p");
			empty.className = "word-preview__empty";
			empty.textContent = "查词中暂无相关联想";
			return empty;
		}
		const list = document.createElement("ul");
		list.className = "word-preview__list";
		for (const relation of relations) {
			const item = document.createElement("li");
			item.className = "word-preview__item";
			item.dataset.relation = relation.id;
			const relationBadge = document.createElement("span");
			relationBadge.className = "word-preview__relation";
			relationBadge.textContent = relation.title;
			const neighborWord = document.createElement("span");
			neighborWord.className = "word-preview__neighbor-word";
			neighborWord.textContent = relation.word;
			const neighborMeaning = document.createElement("p");
			neighborMeaning.className = "word-preview__neighbor-meaning";
			neighborMeaning.textContent = relation.meaning;
			item.append(relationBadge, neighborWord, neighborMeaning);
			list.append(item);
		}
		return list;
	}

	function render(bank, entry, relations) {
		const head = document.createElement("div");
		head.className = "word-preview__head";
		const wordElement = document.createElement("strong");
		wordElement.className = "word-preview__word";
		wordElement.textContent = entry.word;
		const meta = document.createElement("span");
		meta.className = "word-preview__meta";
		let metaText = bank.name;
		if (typeof entry.frequency === "number") metaText += " · 词频 " + entry.frequency.toLocaleString("zh-CN");
		meta.textContent = metaText;
		head.append(wordElement, meta);

		const meaning = document.createElement("p");
		meaning.className = "word-preview__meaning";
		meaning.textContent = entry.meaning;
		const content = [head, meaning];
		if (entry.alternate) {
			const alternate = document.createElement("p");
			alternate.className = "word-preview__alternate";
			alternate.textContent = "其他拼写：" + entry.alternate;
			content.push(alternate);
		}

		const related = document.createElement("div");
		related.className = "word-preview__related";
		const label = document.createElement("p");
		label.className = "word-preview__label";
		label.textContent = "查词联想";
		related.append(label, createRelatedContent(relations));
		content.push(related);
		element.replaceChildren(...content);
		relatedElement = related;
		relatedLabel = label;
		invalidateSize();
	}

	function updateRelated(relations) {
		if (!relatedElement || !relatedLabel) return;
		relatedElement.replaceChildren(relatedLabel, createRelatedContent(relations));
		invalidateSize();
		if (!wanted || element.hidden) return;
		reposition();
	}

	function scheduleLookup(bank, entry, key) {
		cancelPendingLookup();
		pendingLookupKey = key;
		pendingLookupTimer = window.setTimeout(() => {
			pendingLookupTimer = 0;
			if (!wanted || renderedKey !== key) return;
			requestRelations(bank, entry.word, key);
		}, RELATED_LOOKUP_DELAY);
	}

	function clampPosition(left, top, width, height, viewportWidth, viewportHeight) {
		const maxLeft = Math.max(EDGE, viewportWidth - width - EDGE);
		const maxTop = Math.max(EDGE, viewportHeight - height - EDGE);
		return {
			left: Math.min(Math.max(EDGE, left), maxLeft),
			top: Math.min(Math.max(EDGE, top), maxTop)
		};
	}

	function positionAtPoint(x, y) {
		const viewportWidth = document.documentElement.clientWidth;
		const viewportHeight = window.innerHeight;
		const size = ensureSize();
		let left = x + CURSOR_OFFSET_X;
		let top = y + CURSOR_OFFSET_Y;
		if (left + size.width > viewportWidth - EDGE) left = x - CURSOR_OFFSET_X - size.width;
		if (top + size.height > viewportHeight - EDGE) top = y - CURSOR_OFFSET_Y - size.height;
		return clampPosition(left, top, size.width, size.height, viewportWidth, viewportHeight);
	}

	/** 键盘聚焦没有鼠标坐标时，贴近对应词条显示。 */
	function positionNear(trigger) {
		const viewportWidth = document.documentElement.clientWidth;
		const viewportHeight = window.innerHeight;
		const edge = 10;
		const gap = 10;
		const size = ensureSize();
		const rect = trigger.getBoundingClientRect();
		let left;
		let top;
		if (viewportWidth - rect.right >= size.width + gap + edge) {
			left = rect.right + gap;
			top = rect.top + (rect.height - size.height) / 2;
		} else if (rect.left >= size.width + gap + edge) {
			left = rect.left - gap - size.width;
			top = rect.top + (rect.height - size.height) / 2;
		} else {
			const below = rect.bottom + gap;
			const above = rect.top - gap - size.height;
			if (below + size.height <= viewportHeight - edge || (above < edge && viewportHeight - rect.bottom >= rect.top)) top = below;
			else top = above;
			left = rect.left + (rect.width - size.width) / 2;
		}
		return clampPosition(left, top, size.width, size.height, viewportWidth, viewportHeight);
	}

	function reposition() {
		if (!wanted || element.hidden) return;
		let position = null;
		if (lastPoint) position = positionAtPoint(lastPoint.x, lastPoint.y);
		else if (lastTrigger && lastTrigger.isConnected) position = positionNear(lastTrigger);
		if (position) moveTo(position);
	}

	function show({ bank, word, trigger = null, point = null }) {
		if (!bank || !word) {
			hide();
			return false;
		}
		const entry = bank.wordMap.get(word);
		if (!entry) {
			hide();
			return false;
		}
		const key = bank.id + "\u0000" + entry.word;
		const contentChanged = key !== renderedKey;
		if (contentChanged) {
			const relations = getCachedRelations(bank, entry.word);
			render(bank, entry, relations);
			renderedKey = key;
			if (relations !== undefined) cancelPendingLookup();
		}
		setTrigger(trigger);
		wanted = true;
		if (hideTimer) {
			clearTimeout(hideTimer);
			hideTimer = 0;
		}
		const wasHidden = element.hidden;
		if (wasHidden) element.hidden = false;
		element.removeAttribute("aria-hidden");
		if (wasHidden) void element.offsetWidth;
		lastTrigger = trigger;
		lastPoint = point && Number.isFinite(point.x) && Number.isFinite(point.y) ? { x: point.x, y: point.y } : null;
		const relations = getCachedRelations(bank, entry.word);
		if (relations === undefined) {
			if (!inFlightLookupKeys.has(key) && pendingLookupKey !== key) scheduleLookup(bank, entry, key);
		} else if (pendingLookupKey === key) {
			cancelPendingLookup();
		}
		let position = null;
		if (lastPoint) position = positionAtPoint(lastPoint.x, lastPoint.y);
		else if (trigger) position = positionNear(trigger);
		if (position) moveTo(position, { snap: wasHidden || !currentPosition });
		if (!element.classList.contains("is-visible") && !revealFrame) {
			revealFrame = requestAnimationFrame(() => {
				revealFrame = 0;
				if (wanted) element.classList.add("is-visible");
			});
		}
		return true;
	}

	function move(x, y) {
		if (element.hidden || !wanted || !Number.isFinite(x) || !Number.isFinite(y)) return;
		lastPoint = { x, y };
		moveTo(positionAtPoint(x, y));
	}

	// 首次建卡和首次生成联想列表的编译、排版成本不落在用户第一次悬停上；空闲时用假数据跑一遍，随后清空。
	let warmed = false;
	function prewarm() {
		if (warmed || wanted || !element.hidden) return;
		warmed = true;
		element.style.visibility = "hidden";
		element.hidden = false;
		render(
			{ id: "__warmup", name: "考研 5500" },
			{ word: "example", meaning: "例子", frequency: 1, alternate: "examples" },
			undefined
		);
		ensureSize();
		updateRelated([
			{ id: "prefix", title: "前缀", word: "sample", meaning: "样品" },
			{ id: "suffix", title: "后缀", word: "ample", meaning: "充足的" }
		]);
		ensureSize();
		positionAtPoint(100, 100);
		element.replaceChildren();
		element.hidden = true;
		element.style.visibility = "";
		relatedElement = null;
		relatedLabel = null;
		renderedKey = "";
		invalidateSize();
		getLookupWorker();
	}
	if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(prewarm, { timeout: 1200 });
	else window.setTimeout(prewarm, 200);

	window.addEventListener("scroll", hide, { passive: true, capture: true });
	window.addEventListener("resize", hide);

	return { element, show, move, hide };
}
