/* 查词蓝色单词卡与测验题干卡共用的 word-card 组件。 */

const template = document.getElementById("word-card-template");
const COPY_LABEL = "复制到 Excel（英文 + 带链接的中文释义）";

function speakButtonLabels(variant, enabled) {
	if (variant === "quiz") {
		return enabled
			? { label: "答后朗读正确选项：开（点击静音）" }
			: { label: "答后朗读正确选项：关（点击开启）" };
	}
	return enabled
		? { label: "自动朗读：开（点击静音）" }
		: { label: "自动朗读：关（点击开启）" };
}

export function createWordCard(variant) {
	if (!template) throw new Error("word-card-template 未找到");
	const root = template.content.firstElementChild.cloneNode(true);
	root.classList.add(`word-card--${variant}`);
	const wordButton = root.querySelector('[data-role="word-button"]');
	const meta = root.querySelector('[data-role="meta"]');
	const body = root.querySelector('[data-role="body"]');
	const speechButton = root.querySelector('[data-action="toggle-speech"]');
	const copyButton = root.querySelector('[data-action="copy-word"]');
	const favoriteButton = root.querySelector('[data-action="toggle-favorite"]');

	function setSpeechState(enabled) {
		speechButton.setAttribute("aria-pressed", String(enabled));
		const label = speakButtonLabels(variant, enabled).label;
		speechButton.setAttribute("aria-label", label);
		speechButton.title = label;
	}

	function setCopied(copied) {
		copyButton.classList.toggle("is-copied", copied);
		copyButton.setAttribute("aria-label", copied ? "已复制" : COPY_LABEL);
		copyButton.title = copied ? "已复制" : COPY_LABEL;
	}
	function setFavoriteState(favorite, word = "") {
		favoriteButton.setAttribute("aria-pressed", String(favorite));
		let label;
		if (variant === "quiz") {
			label = favorite ? "已收藏本题单词，点击取消收藏" : "收藏本题单词";
		} else {
			const target = word || "单词";
			label = favorite ? `已收藏 ${target}，点击取消收藏` : `收藏 ${target}`;
		}
		favoriteButton.setAttribute("aria-label", label);
		favoriteButton.title = label;
	}

	return {
		root,
		wordButton,
		meta,
		body,
		speechButton,
		copyButton,
		favoriteButton,
		setSpeechState,
		setCopied,
		setFavoriteState,

		setLookup(entry, bank) {
			wordButton.textContent = entry.word;
			wordButton.setAttribute("aria-label", `朗读 ${entry.word} 的单词和释义`);
			wordButton.title = "点击朗读单词和释义";
			let metaText = bank.name;
			if (typeof entry.frequency === "number") {
				metaText += ` · 词频 ${entry.frequency.toLocaleString("zh-CN")}`;
			}
			meta.textContent = metaText;
			const meaning = document.createElement("p");
			meaning.className = "word-card__meaning";
			meaning.textContent = entry.meaning;
			body.replaceChildren(meaning);
			if (entry.alternate) {
				const alternate = document.createElement("p");
				alternate.className = "word-card__alt";
				alternate.textContent = `其他拼写：${entry.alternate}`;
				body.append(alternate);
			}
			body.hidden = false;
			copyButton.hidden = false;
			setCopied(false);
		},

		setPrompt(entry) {
			wordButton.textContent = entry.meaning;
			wordButton.setAttribute("aria-label", `朗读题干：${entry.meaning}`);
			wordButton.title = "点击朗读中文释义";
			meta.textContent = "选出对应的英文单词";
			body.replaceChildren();
			body.hidden = true;
			copyButton.hidden = true;
		}
	};
}
