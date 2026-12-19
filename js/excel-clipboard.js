/* 把词条写成 Excel 可识别的富文本剪贴板数据：两列、多行，中文释义带词条链接。 */

export function buildWordUrl(bankId, word) {
	const url = new URL("./", location.href);
	url.search = "";
	url.hash = "";
	url.searchParams.set("wd", word);
	url.searchParams.set("bank", bankId);
	return url.href;
}

/** @param {{ bankId: string, entry: { word: string, meaning: string } }[]} items */
export function buildExcelClipboard(items) {
	const table = document.createElement("table");
	for (const { bankId, entry } of items) {
		const row = document.createElement("tr");
		const wordCell = document.createElement("td");
		wordCell.textContent = entry.word;
		const meaningCell = document.createElement("td");
		const link = document.createElement("a");
		link.href = buildWordUrl(bankId, entry.word);
		link.textContent = entry.meaning;
		meaningCell.append(link);
		row.append(wordCell, meaningCell);
		table.append(row);
	}
	return {
		text: items.map(({ entry }) => `${entry.word}\t${entry.meaning}`).join("\n"),
		html: table.outerHTML
	};
}

async function writeRichClipboard({ text, html }) {
	if (!navigator.clipboard || !navigator.clipboard.write || typeof ClipboardItem === "undefined") return false;
	try {
		await navigator.clipboard.write([
			new ClipboardItem({
				"text/plain": new Blob([text], { type: "text/plain" }),
				"text/html": new Blob([html], { type: "text/html" })
			})
		]);
		return true;
	} catch (error) {
		return false;
	}
}

function copyTextFallback(text) {
	const textarea = document.createElement("textarea");
	textarea.value = text;
	textarea.setAttribute("readonly", "");
	textarea.style.position = "fixed";
	textarea.style.opacity = "0";
	document.body.append(textarea);
	textarea.select();
	let ok = false;
	try {
		ok = document.execCommand("copy");
	} catch (error) {}
	textarea.remove();
	return ok;
}

export async function copyEntriesToExcel(items) {
	if (!items || !items.length) return false;
	const payload = buildExcelClipboard(items);
	let ok = await writeRichClipboard(payload);
	if (!ok) {
		try {
			if (navigator.clipboard && navigator.clipboard.writeText) {
				await navigator.clipboard.writeText(payload.text);
				ok = true;
			}
		} catch (error) {}
	}
	if (!ok) ok = copyTextFallback(payload.text);
	return ok;
}
