// 随机题目 ฅ(๑*д*๑)ฅ 考考你
var quizCount = 0;
var quizAnswer = "";     // 当前题目的正确答案
var quizLocked = false;  // 答题锁定，防止重复点击
var nextTimer = null;    // 答对后自动进入下一题的计时器
var quizCorrect = 0;     // 答对次数
var quizTotal = 0;       // 已答题数（含放弃）
var wordTotal = Object.keys(dic).length; // 词表单词总数

var quizCountEl = document.getElementById('quizCount');
var quizAccEl = document.getElementById('quizAcc');
var quizMasterEl = document.getElementById('quizMaster');
var quizQuestion = document.getElementById('quizQuestion');
var quizOptions = document.getElementById('quizOptions');
var quizFeedback = document.getElementById('quizFeedback');

// ---------- 与 index 相同的相似搜索逻辑 ----------
function similarity(a, b){
	var i;
	for(i = 0;i < a.length;i++){
		if(a[i] != b[i]){
			break;
		}
	}
	return i;
}
function simiSearch(wd, method = similarity){
	var matrix = [], list = [];
	for(var i = 0;i < 20;i++){// 希望没有20个字母以上的单词(。_。)
		matrix[i] = [];
	}
	for(var key in dic){
		var sim = method(key, wd);
		if(sim > 0 && sim < matrix.length && key != wd){
			matrix[sim].push(key);
		}
	}
	for(var i = matrix.length - 1;i >= 0;i--){
		list = list.concat(matrix[i]);
		if(i > 0 && list.length + matrix[i-1].length > 10){
			break;
		}
	}
	return list;
}
// ------------------------------------------------

function reverse(word){
	return word.split("").reverse().join("");
}

function shuffle(arr){
	for(var i = arr.length - 1;i > 0;i--){
		var j = Math.floor(Math.random() * (i + 1));
		var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
	}
	return arr;
}

function randQuiz(){
	clearTimeout(nextTimer);
	// 随机一个单词
	var keys = Object.keys(dic);
	var answer = keys[Math.floor(Math.random() * keys.length)];
	// 每道题随机选择一种相似方式（前缀 或 后缀），池子越大越优先，
	// 防止小池子被选中后随机补足太多单词
	var prePool = simiSearch(answer);
	var suffixMethod = function(a, b){ return similarity(reverse(a), reverse(b)); };
	var sufPool = simiSearch(answer, suffixMethod);
	var usePre;
	if(prePool.length + sufPool.length == 0){
		usePre = true;
	}else{
		usePre = Math.random() * (prePool.length + sufPool.length) < prePool.length;
	}
	var pool = usePre ? prePool : sufPool;
	var distractors = [];
	while(distractors.length < 3 && pool.length > 0){
		var idx = Math.floor(Math.random() * pool.length);
		var w = pool.splice(idx, 1)[0];
		if(w != answer && distractors.indexOf(w) == -1){
			distractors.push(w);
		}
	}
	// 相似单词不足3个时，从字典随机补足
	while(distractors.length < 3){
		var w = keys[Math.floor(Math.random() * keys.length)];
		if(w != answer && distractors.indexOf(w) == -1){
			distractors.push(w);
		}
	}
	quizAnswer = answer;
	quizCount++;
	quizLocked = false;
	quizCountEl.innerHTML = "第 " + quizCount + " 题";
	quizQuestion.innerHTML = dic[answer];
	renderOptions([answer].concat(distractors));
	quizFeedback.style.display = 'none';
	quizFeedback.className = 'card';
}

function renderOptions(options){
	shuffle(options);
	quizOptions.innerHTML = "";
	for(var i = 0;i < options.length;i++){
		(function(w){
			var btn = document.createElement("button");
			btn.className = "jump";
			btn.type = "button";
			btn.title = w;
			btn.innerHTML = w + "<span class='jpExplain'>" + dic[w] + "</span>";
			btn.onclick = function(){ pick(w); };
			quizOptions.appendChild(btn);
		})(options[i]);
	}
	// 放弃答题项
	var giveup = document.createElement("button");
	giveup.className = "jump jpGiveUp";
	giveup.type = "button";
	giveup.innerHTML = "放弃答题";
	giveup.onclick = giveUpPick;
	quizOptions.appendChild(giveup);
}

function markOptions(wrongWord){
	var btns = quizOptions.querySelectorAll('button.jump');
	for(var i = 0;i < btns.length;i++){
		btns[i].disabled = true;
		btns[i].className += ' answered';
		if(btns[i].title == quizAnswer){
			btns[i].className += ' correct';
			btns[i].innerHTML = btns[i].title + " <span class='qCheck'>✓</span><span class='jpExplain'>" + dic[btns[i].title] + "</span>";
		}else if(wrongWord != null && btns[i].title == wrongWord){
			btns[i].className += ' wrong';
			btns[i].innerHTML = btns[i].title + " <span class='qCheck'>✗</span><span class='jpExplain'>" + dic[btns[i].title] + "</span>";
		}else if(btns[i].className.indexOf('jpGiveUp') != -1){
			btns[i].style.display = 'none';
		}
	}
}
// 答错/放弃后：解锁英文选项（还原hover），点击跳转到index对应单词页
function enableJump(){
	var btns = quizOptions.querySelectorAll('button.jump');
	for(var i = 0;i < btns.length;i++){
		if(btns[i].className.indexOf('jpGiveUp') != -1) continue;
		btns[i].disabled = false;
		btns[i].onclick = (function(w){
			return function(){ jumpIndex(w); };
		})(btns[i].title);
	}
}
function jumpIndex(w){
	location.href = 'index.html?wd=' + encodeURIComponent(w);
}

function showFeedback(type, title){
	var cls = {success:'card success', fail:'card fail', giveup:'card giveup'}[type];
	quizFeedback.className = cls;
	var html = '<div class="cardcontent">';
	html += '<button type="button" class="qTitle">' + title + '</button>';
	if(type != 'success'){
		html += '<button type="button" class="qNext" onclick="randQuiz()">下一题</button>';
	}
	html += '</div>';
	quizFeedback.innerHTML = html;
	quizFeedback.style.display = 'block';
	quizFeedback.scrollIntoView({behavior: 'smooth', block: 'nearest'});
}

// 答题统计：正确率 与 估算掌握单词数（正确率 × 单词总数）
function updateStats(){
	if(quizTotal == 0){
		quizAccEl.innerHTML = "正确率 --";
		quizMasterEl.innerHTML = "掌握 --";
		return;
	}
	var rate = quizCorrect / quizTotal;
	quizAccEl.innerHTML = "正确率 " + Math.round(rate * 100) + "%";
	quizMasterEl.innerHTML = "掌握 " + Math.round(rate * wordTotal);
}

function pick(word){
	if(quizLocked) return;
	quizLocked = true;
	quizTotal++;
	markOptions(word);
	if(word == quizAnswer){
		quizCorrect++;
		// 正确：自动进入下一题
		showFeedback('success', '回答正确 ✓');
		nextTimer = setTimeout(randQuiz, 900);
	}else{
		// 错误：正确答案与错误选项的释义已标注在选项上，可点击单词跳转index
		enableJump();
		showFeedback('fail', '回答错误 ✗');
	}
	updateStats();
}

function giveUpPick(){
	if(quizLocked) return;
	quizLocked = true;
	quizTotal++;
	markOptions(null);
	// 放弃：正确答案的释义已标注在选项上，可点击单词跳转index
	enableJump();
	showFeedback('giveup', '已放弃本题');
	updateStats();
}

function speakQuiz(){// 朗读题干（中文释义）(*•̀ㅂ•́)و
	if(window.speechSynthesis.speaking){
		window.speechSynthesis.cancel();
	}
	var speaker = new SpeechSynthesisUtterance();
	speaker.text = dic[quizAnswer];
	speaker.rate = 0.8;
	speaker.lang = 'zh-CN';
	window.speechSynthesis.speak(speaker);
}

randQuiz();
updateStats();
