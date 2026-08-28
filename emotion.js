(() => {
  'use strict';
const DIMENSIONS = {
  anxiety: ['我常常担心伴侣会不再在意我。', '我需要反复确认对方仍然爱我，才能安心。', '伴侣稍有冷淡，我就会开始胡思乱想。', '我害怕自己不被需要。', '我很在意伴侣回消息的速度和态度。', '对方不在身边时，我容易感到不安。', '我常常觉得对方没有像我一样投入这段关系。', '争吵过后，我会担心关系就此结束。', '我渴望得到对方的肯定，否则会自我怀疑。', '我容易吃醋，担心对方心里还有别人。', '伴侣情绪不好时，我会下意识觉得是自己做错了什么。', '我会在意伴侣和异性朋友的来往。'],
  avoidance: ['当对方想更亲密时，我会本能地后退一步。', '我不太愿意向伴侣袒露脆弱的一面。', '我习惯自己消化情绪，而不是和对方分享。', '太亲密的关系会让我感到不自在。', '我不喜欢伴侣过度依赖我。', '我需要很多独处的时间，哪怕对方想靠近。', '我很少主动谈起自己的感受。', '对方越靠近，我越会想拉开距离。', '我倾向于把关系保持在“舒适但不过深”的程度。', '我很少主动发起亲密的肢体接触。', '谈未来规划时，我会刻意把话说得模糊。', '我有时会故意保持距离，免得自己投入太深。']
};
const STORAGE_KEY = 'chococake-attachment-v1';
const SCALE = ['非常不符合', '不太符合', '有些符合', '比较符合', '非常符合'];
const QUESTIONS = DIMENSIONS.anxiety.map((text, i) => ({ text, dim: 'anxiety', idx: i }))
  .concat(DIMENSIONS.avoidance.map((text, i) => ({ text, dim: 'avoidance', idx: i })));

const TYPES = {
  secure: {
    name: '安全型',
    tagline: '你能在关系中靠近，也能保持独立；信任对方，也相信自己值得被爱。',
    traits: '你通常能坦然表达自己的需要，也尊重对方的需要。你不会用对方的态度来定义自己的价值，遇到分歧时更倾向于就事论事，而不是上纲上线。对你来说，亲密与独立并不冲突。',
    inRelationships: '亲近时你感到自在，独处时你依然安心。你敢于求助，也愿意被依靠；冲突后你愿意主动修复关系，而不是冷战或逃跑。信任对你来说来自稳定与真诚，而不是反复的试探。',
    strengths: '你的安全感是关系的“稳定器”，能在伴侣焦虑时提供安抚，在伴侣退缩时保持从容。你让对方感到：这段关系是安全的、可以放心的。',
    challenges: '正因为你很少不安，你可能低估了伴侣对安全感的强烈需求；面对高焦虑或高回避的伴侣时，你的“稳定”若不表达出来，也可能被误解为“不在乎”。',
    match: [
      { level: '高', who: '安全型 × 安全型', why: '你们都能坦诚表达、有效修复冲突，关系容易进入良性循环，是契合度最高、最省力的组合。', tips: '保持你们已有的沟通方式，共同规划未来，让稳定延续为长期默契。' },
      { level: '中', who: '安全型 × 焦虑型', why: '你的稳定能显著缓解对方的焦虑，这是非常互补的组合；代价是你需要更多耐心去安抚。', tips: '主动表达爱意、保持可预期的回应节奏，能大幅降低对方的胡思乱想。' },
      { level: '中', who: '安全型 × 回避型', why: '你能尊重对方的空间，不逼迫、不追问，这让回避型伴侣感到安全；但对方的情感表达较淡，你可能觉得不够亲近。', tips: '给空间但不消失，保持温和的存在感；偶尔主动邀请对方分享，但不要追着要答案。' },
      { level: '需磨合', who: '安全型 × 恐惧型', why: '对方既渴望亲密又害怕受伤，忽近忽远会让你困惑，安全感建立需要更长时间。', tips: '保持言行一致、不情绪化回应，用长时间的稳定来换取信任；必要时建议对方进行自我探索。' }
    ],
    actions: ['主动向伴侣表达你的需要和欣赏——你的安全感是关系的礼物，说出来才有效。', '当伴侣焦虑时，用稳定的回应代替讲道理。', '当伴侣回避时，给空间但不消失，保持可预期。', '继续练习“冲突后修复”，这是你最值得骄傲的技能。', '留意自己是否把“稳定”误当成“不需要经营”，关系永远需要投入。']
  },
  anxious: {
    name: '焦虑型',
    tagline: '你投入很深、在意对方的反应，渴望确认，也容易把冷淡解读为拒绝。',
    traits: '你对关系投入度很高，情感丰富、直觉敏锐。你常常能第一时间察觉关系里的细微变化，但也因此容易过度解读：一条慢回的消息、一次简短的回复，都可能让你开始不安。',
    inRelationships: '你亲近的意愿很强，愿意为对方付出很多；但不确定性会让你焦虑，你可能通过反复确认、追问或试探来寻求安心。冲突时容易情绪化，也可能用讨好来换取和平。',
    strengths: '你对关系的敏感与投入，让你能捕捉到别人忽略的信号；你的热情让伴侣感到被强烈地爱着。',
    challenges: '你的自我价值容易过度绑定在对方的回应上；小事容易被放大，反复求证可能让对方感到压力，甚至触发对方的退缩。',
    match: [
      { level: '高', who: '焦虑型 × 安全型', why: '安全型的稳定、耐心与坦诚，能直接安抚你的不安，是与你契合度最高的组合。', tips: '把“我需要确认”直接说出来，让对方知道如何给你安全感，而不是用试探。' },
      { level: '中', who: '焦虑型 × 焦虑型', why: '彼此完全理解对方的情绪，亲近感很强；但两人都容易放大情绪，焦虑会互相传染。', tips: '约定“冷静期”，不隔夜争吵；轮流当那个先稳定下来的人。' },
      { level: '需磨合', who: '焦虑型 × 回避型', why: '这是经典的“追-逃”循环：你越想靠近，对方越想后退，双方都受伤。', tips: '减少“追”的频率，用稳定的自我价值替代求证；明确沟通的节奏和底线；必要时借助专业咨询打破循环。' },
      { level: '需磨合', who: '焦虑型 × 恐惧型', why: '双方都有强烈的不安全感，情绪波动互相放大，关系容易陷入消耗。', tips: '建立可预测的沟通仪式，减少试探；把重心放回自我安抚与成长。' }
    ],
    actions: ['情绪上头时，先做三次深呼吸，再决定说什么。', '准备一份自我安抚清单（运动、书写、找朋友），把安全感的一部分放回自己手里。', '用“我”开头的表达代替质问：说“我有些不安”，而不是“你为什么不回我”。', '和伴侣约定一个可预期的回应节奏，减少猜疑空间。', '把“事实”和“我的解读”分开记录，训练理性核对。', '练习在不安来临时先等五分钟，再决定是否追问。']
  },
  avoidant: {
    name: '回避型',
    tagline: '你重视独立与空间，亲密过深会感到压力，习惯自己消化情绪。',
    traits: '你独立、理性，不习惯依赖别人来确认自我价值。关系对你很重要，但你更习惯保持一段“舒适的距离”——太深的亲密会让你感到被侵入，甚至想逃离。',
    inRelationships: '你稳定、可靠、不粘人，但情感表达偏少；冲突时你倾向回避和冷处理，希望问题自己过去。伴侣可能觉得你“忽远忽近”或“不够在乎”，而你的本意只是需要空间。',
    strengths: '你的独立性让关系有呼吸感，你不制造情绪风暴，也不会用爱绑架对方；压力之下你比多数人更冷静。',
    challenges: '你的需求很少被表达出来，伴侣只能猜；回避冲突会让问题越积越多，最终爆发；过度保留距离，可能让对方在情感上逐渐离开。',
    match: [
      { level: '高', who: '回避型 × 安全型', why: '安全型能尊重你的空间、不逼迫不质问，让你在关系中感到最不费力。', tips: '偶尔主动跨出一步表达感受，对方会非常珍惜；信任是慢慢试出来的。' },
      { level: '中', who: '回避型 × 回避型', why: '彼此都独立，压力最小，谁也不觉得被侵犯；但情感联结容易越来越淡。', tips: '定期安排深度对话，别让关系只剩“顺其自然”。' },
      { level: '需磨合', who: '回避型 × 焦虑型', why: '对方的靠近会让你想逃，你的退缩又会让对方更焦虑，形成追-逃循环。', tips: '用“暂停但不消失”替代冷战：告诉对方你需要时间，而不是消失；约定表达的底线。' },
      { level: '需磨合', who: '回避型 × 恐惧型', why: '双方都不擅长表达，情感联结容易断裂，关系可能在沉默中慢慢疏远。', tips: '主动练习“说出感受”，哪怕一次只说一句；别等对方先开口。' }
    ],
    actions: ['每周主动分享一次感受，哪怕只有一句，练习“暴露脆弱”。', '冲突时约定“暂停但不消失”：告诉对方你需要时间，并说好何时回来。', '留意自己“想后退”的时刻，试着多停留五分钟再决定。', '把需求直接说出来——对方不是读心者，说出来不等于依赖。', '用小步骤增加亲密：主动的身体接触、共同活动、认真听对方说话。', '记录一次“其实我想靠近”的瞬间，看清自己后退背后的需要。']
  },
  fearful: {
    name: '恐惧型',
    tagline: '你既渴望亲密，又害怕受伤，常在靠近与远离之间摇摆。',
    traits: '你的内心常常同时存在两种声音：想要被爱，又怕被伤害。你渴望深度联结，但当关系真的靠近时，不安会把你拉回来——这种矛盾让你在关系里忽近忽远。',
    inRelationships: '你建立信任的过程比多数人慢；对方靠近时，你既期待又警觉。你可能在投入后突然退缩，或在对方稍有疏远时立刻怀疑“果然会这样”。情绪起伏较大，内心戏很多。',
    strengths: '你对关系有真实的渴望和深度，自我觉察的潜力很大；一旦信任建立，你会非常忠诚和投入。',
    challenges: '内心矛盾会消耗你自己，也让伴侣困惑和疲惫；忽冷忽热容易让对方觉得不稳定；把过去的伤害带进新的关系，会阻碍新的信任。',
    match: [
      { level: '高', who: '恐惧型 × 安全型', why: '安全型的稳定是你最需要的“锚”：他们不会因为你的退缩而离开，也不会因为你靠近而入侵，能陪你慢慢建立信任。', tips: '允许自己慢下来，用行动积累“原来这次是安全的”的经验；把不安说出来，而不是用逃跑表达。' },
      { level: '中', who: '恐惧型 × 焦虑型', why: '你们都渴望亲密、情绪敏感，能互相理解；但都不够稳定，容易互相点燃不安。', tips: '建立可预测的沟通节奏，把约定当作关系的护栏；减少试探性行为。' },
      { level: '需磨合', who: '恐惧型 × 回避型', why: '一方想靠近却怕，一方想保持距离——情感表达双重缺位，联结容易断裂。', tips: '主动练习表达，把内心戏说出来；必要时借助专业支持。' },
      { level: '需磨合', who: '恐惧型 × 恐惧型', why: '两人的不安互相触发，关系容易在拉扯中消耗，最需要稳定第三方的支持。', tips: '先各自做自我探索，再共同建立安全约定；考虑专业咨询。' }
    ],
    actions: ['找一个稳定的人（伴侣或朋友）作为“安全基地”，练习求助。', '区分“想逃”和“真危险”：感到不安时，给自己缓冲再决定要不要后退。', '与伴侣约定稳定的小仪式（早晚问候、固定约会），让可预期感慢慢建立。', '用书写记录自己的“靠近-远离”模式，看见它才有机会管理它。', '承认过去的伤害存在，但不让它替你决定现在的关系。', '如果困扰持续影响生活，请考虑在专业咨询支持下进行自我探索。']
  }
};

let current = 0;
let answers = [];
const intro = document.querySelector('#emotion-intro');
const test = document.querySelector('#emotion-test');
const results = document.querySelector('#emotion-results');
const questionEl = document.querySelector('#emotion-question');
const answersEl = document.querySelector('#emotion-answers');
const progressEl = document.querySelector('#emotion-progress');
const progressBar = document.querySelector('#emotion-progress-bar');
const previousBtn = document.querySelector('#emotion-previous');
const nextBtn = document.querySelector('#emotion-next');
const nameInput = document.querySelector('#emotion-name');
const NAME_KEY = 'cc-assess-name';
nameInput.value = localStorage.getItem(NAME_KEY) || '';

function saveProgress() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ answers, current }));
}
function renderQuestion() {
  const q = QUESTIONS[current];
  questionEl.textContent = q.text;
  progressEl.textContent = `第 ${current + 1} / ${QUESTIONS.length} 题`;
  progressBar.style.width = `${((current + 1) / QUESTIONS.length) * 100}%`;
  previousBtn.disabled = current === 0;
  nextBtn.disabled = answers[current] === null;
  nextBtn.innerHTML = current === QUESTIONS.length - 1 ? '查看结果 <span>→</span>' : '下一题 <span>→</span>';
  answersEl.innerHTML = SCALE.map((label, i) =>
    `<button type="button" class="answer-option ${answers[current] === i + 1 ? 'selected' : ''}" aria-pressed="${answers[current] === i + 1}" data-value="${i + 1}"><span>${i + 1}</span>${label}</button>`).join('');
  answersEl.querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
    answers[current] = Number(btn.dataset.value);
    saveProgress();
    renderQuestion();
  }));
}
function start() {
  if (answers.length !== QUESTIONS.length) answers = Array(QUESTIONS.length).fill(null);
  const nm = nameInput.value.trim();
  if (nm) localStorage.setItem(NAME_KEY, nm);
  intro.hidden = true;
  results.hidden = true;
  test.hidden = false;
  renderQuestion();
}
function next() {
  if (answers[current] === null) return;
  if (current >= QUESTIONS.length - 1) { renderReport(); return; }
  current += 1;
  saveProgress();
  renderQuestion();
}
function previous() {
  if (current <= 0) return;
  current -= 1;
  saveProgress();
  renderQuestion();
}

function dimScore(dim) {
  const vals = [];
  QUESTIONS.forEach((q, i) => { if (q.dim === dim && answers[i] !== null) vals.push(answers[i]); });
  if (!vals.length) return 50;
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
  return Math.round(((mean - 1) / 4) * 100);
}
function classify(anxiety, avoidance) {
  const a = anxiety >= 60;
  const b = avoidance >= 60;
  if (!a && !b) return 'secure';
  if (a && !b) return 'anxious';
  if (!a && b) return 'avoidant';
  return 'fearful';
}
function fmtDate() {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}
function reportName() {
  const nm = nameInput.value.trim();
  if (nm) return nm;
  return localStorage.getItem(NAME_KEY) || '匿名';
}
function renderReport() {
  test.hidden = true;
  results.hidden = false;
  const anxiety = dimScore('anxiety');
  const avoidance = dimScore('avoidance');
  const type = TYPES[classify(anxiety, avoidance)];

  document.querySelector('#emotion-report-meta').textContent = `姓名：${reportName()} · 测评日期：${fmtDate()}`;
  document.querySelector('#emotion-summary').innerHTML = `你的依恋类型是 <strong>「${type.name}」</strong>：${type.tagline}`;
  document.querySelector('#emotion-dims').innerHTML = [
    `<div class="dimension"><span>焦虑维度</span><i><b style="width:${anxiety}%"></b></i><strong>${anxiety}</strong></div>`,
    `<div class="dimension"><span>回避维度</span><i><b style="width:${avoidance}%"></b></i><strong>${avoidance}</strong></div>`
  ].join('');

  document.querySelector('#emotion-detail').innerHTML =
    `<h3>典型特征</h3><p>${type.traits}</p>` +
    `<h3>在关系中的表现</h3><p>${type.inRelationships}</p>` +
    `<h3>你的优势</h3><p>${type.strengths}</p>` +
    `<h3>挑战与盲点</h3><p>${type.challenges}</p>`;

  document.querySelector('#emotion-match').innerHTML =
    `<p>契合度参考：以下是与你类型组合的一般性参考，具体关系的好坏永远取决于双方的努力。</p>` +
    type.match.map(m =>
      `<div class="match-item"><h3>契合度「${m.level}」· ${m.who}</h3><p><strong>为什么：</strong>${m.why}</p><p><strong>相处要点：</strong>${m.tips}</p></div>`).join('') +
    `<h3>所有关系都需要的三件事</h3><p>稳定的沟通节奏、明确的边界、以及冲突后的及时修复。依恋类型不是标签——它会随着经历、练习和关系中的安全感逐渐变化。</p>`;

  document.querySelector('#emotion-actions').innerHTML =
    `<ol class="action-list">${type.actions.map(a => `<li>${a}</li>`).join('')}</ol>`;

  document.querySelector('#emotion-disclaimer').textContent =
    '本测试基于成人依恋理论（焦虑 × 回避双维度模型），为自我探索用途，不代表临床诊断。若你正经历持续的关系困扰或情绪痛苦，建议寻求专业心理咨询。';
}

document.querySelector('#emotion-start').addEventListener('click', start);
previousBtn.addEventListener('click', previous);
nextBtn.addEventListener('click', next);
document.querySelector('#emotion-restart').addEventListener('click', () => {
  answers = Array(QUESTIONS.length).fill(null);
  current = 0;
  intro.hidden = false;
  results.hidden = true;
  localStorage.removeItem(STORAGE_KEY);
});
document.querySelector('#emotion-print').addEventListener('click', () => window.print());

document.addEventListener('viewchange', e => {
  if (e.detail.name === 'view-emotion' && !nameInput.value.trim()) nameInput.value = localStorage.getItem(NAME_KEY) || '';
});

const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
if (saved && Array.isArray(saved.answers) && saved.answers.length === QUESTIONS.length) {
  answers = saved.answers;
  current = saved.current || 0;
  document.querySelector('#emotion-start').textContent = '继续上次测评 →';
}

window.__emotion = {
  QUESTIONS,
  start,
  renderReport,
  setAnswers: arr => { answers = Array.isArray(arr) ? arr.slice() : []; },
  score: () => ({ anxiety: dimScore('anxiety'), avoidance: dimScore('avoidance'), type: TYPES[classify(dimScore('anxiety'), dimScore('avoidance'))].name }),
  classify,
  getState: () => ({ current, answers: answers.slice(), total: QUESTIONS.length })
};

})();
