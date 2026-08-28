(() => {
  'use strict';
  const DIMENSIONS = {
    openness: {
      name: '开放性',
      items: [
        { text: '我经常对新鲜事物产生兴趣。', rev: false },
        { text: '我喜欢尝试没做过的活动。', rev: false },
        { text: '我常常沉浸在艺术、音乐或想象的世界里。', rev: false },
        { text: '我乐于接受与我不同的观点。', rev: false },
        { text: '我欣赏富有创造力的表达方式。', rev: false },
        { text: '我更喜欢熟悉的做法，而不是尝试新方法。', rev: true },
        { text: '抽象的理论讨论让我提不起兴趣。', rev: true },
        { text: '我很少被文艺作品打动。', rev: true },
        { text: '新鲜事物对我来说更像麻烦，而不是乐趣。', rev: true },
        { text: '我倾向维持已有的品味，而不是探索新领域。', rev: true }
      ]
    },
    conscientiousness: {
      name: '尽责性',
      items: [
        { text: '我会按计划完成该做的事。', rev: false },
        { text: '我做事认真，很少敷衍。', rev: false },
        { text: '我的物品和事务通常井井有条。', rev: false },
        { text: '我答应的事，会想办法兑现。', rev: false },
        { text: '我能抵御干扰，坚持把手头的事做完。', rev: false },
        { text: '我经常拖到最后一刻才开始。', rev: true },
        { text: '细节上的疏漏对我来说是常态。', rev: true },
        { text: '我很少为长期目标做详细规划。', rev: true },
        { text: '我有时会为了省事而跳过必要步骤。', rev: true },
        { text: '我的桌面和文件常常乱成一团。', rev: true }
      ]
    },
    extraversion: {
      name: '外向性',
      items: [
        { text: '我在人群里感到精力充沛。', rev: false },
        { text: '我容易和陌生人聊起来。', rev: false },
        { text: '我喜欢成为活动的中心。', rev: false },
        { text: '我说话和行动都比较快。', rev: false },
        { text: '独处太久会让我想找人说话。', rev: false },
        { text: '大型聚会让我感到疲惫。', rev: true },
        { text: '我更喜欢安静地待着，而不是参加热闹的活动。', rev: true },
        { text: '我不太主动开启对话。', rev: true },
        { text: '社交对我来说是消耗，而不是充电。', rev: true },
        { text: '我宁愿一个人做事，也不愿和一群人一起。', rev: true }
      ]
    },
    agreeableness: {
      name: '宜人性',
      items: [
        { text: '我愿意相信大多数人是善意的。', rev: false },
        { text: '我会优先考虑别人的感受。', rev: false },
        { text: '我乐于帮助需要帮助的人。', rev: false },
        { text: '我能包容别人的缺点。', rev: false },
        { text: '冲突中我倾向寻求双方都能接受的方案。', rev: false },
        { text: '我经常怀疑别人的动机。', rev: true },
        { text: '我很少让步，即使对方有道理。', rev: true },
        { text: '别人的求助有时让我觉得麻烦。', rev: true },
        { text: '我对不认同的人会明显冷淡。', rev: true },
        { text: '我更喜欢争出对错，而不是保持和气。', rev: true }
      ]
    },
    neuroticism: {
      name: '神经质',
      items: [
        { text: '我容易感到紧张和不安。', rev: false },
        { text: '小事也能让我情绪波动很久。', rev: false },
        { text: '我常常担心事情会变糟。', rev: false },
        { text: '压力大的时候，我很难平静下来。', rev: false },
        { text: '我经常自我怀疑。', rev: false },
        { text: '大多数时候我能保持心情平稳。', rev: true },
        { text: '遇到挫折，我通常很快就能恢复。', rev: true },
        { text: '我很少被负面情绪长时间困扰。', rev: true },
        { text: '面对压力，我一般能保持冷静。', rev: true },
        { text: '我不太容易因为别人的话而心烦。', rev: true }
      ]
    }
  };
  const DIM_KEYS = Object.keys(DIMENSIONS);
  const STORAGE_KEY = 'chococake-bigfive-v1';
  const SCALE = ['非常不符合', '不太符合', '有些符合', '比较符合', '非常符合'];
  const QUESTIONS = [];
  DIM_KEYS.forEach(dim => DIMENSIONS[dim].items.forEach(item => QUESTIONS.push({ dim, text: item.text, rev: item.rev })));

  const INFO = {
    openness: {
      high: { label: '开放性较高', traits: '好奇心强，喜欢新鲜体验，思维灵活开放，乐于接触不同的观点与文化。', strengths: '适应变化快，容易产生新想法，学习新事物上手快。', watch: '容易兴趣分散，难以坚持常规和细节。' },
      mid: { label: '开放性中等', traits: '对新鲜事物保持选择性开放：愿意尝试，但也珍视熟悉与稳定。', strengths: '在探索与务实之间能找到平衡。', watch: '注意别让习惯性拒绝挡住真正值得尝试的机会。' },
      low: { label: '开放性较低', traits: '偏好熟悉与稳定，务实直接，不太被抽象概念和新鲜事物吸引。', strengths: '专注、可靠，能把熟悉的事情做深做透。', watch: '可能错过新机会，或被变化打乱节奏。' }
    },
    conscientiousness: {
      high: { label: '尽责性较高', traits: '自律、有条理，计划性强，说到做到，注重细节与质量。', strengths: '交付稳定可靠，长期积累能力强，值得信赖。', watch: '对自己和他人要求过高，容易疲惫，难以放松。' },
      mid: { label: '尽责性中等', traits: '该认真时能认真，也能适度放松，有选择地讲求秩序。', strengths: '在纪律与灵活之间弹性较大。', watch: '注意在重要节点上别太随性。' },
      low: { label: '尽责性较低', traits: '随性灵活，不喜欢被计划和规则束缚，节奏感由心情决定。', strengths: '适应变化，不苛求自己，环境宽松时发挥更好。', watch: '容易拖延、承诺兑现率低，重要事务需要外部提醒。' }
    },
    extraversion: {
      high: { label: '外向性较高', traits: '精力外放，喜欢与人交流，在人群中充满活力，主动开启话题。', strengths: '容易建立连接、带动气氛，社交场景中游刃有余。', watch: '独处能力较弱，依赖外界刺激，可能打扰到喜欢安静的人。' },
      mid: { label: '外向性中等', traits: '既能享受社交，也能享受独处，场合决定状态。', strengths: '灵活切换，多数环境都能适应。', watch: '注意在高能量场合后给自己留恢复时间。' },
      low: { label: '外向性较低', traits: '安静内敛，独处能充电，社交更像消耗，更喜欢一对一的深度交流。', strengths: '专注力强，思考深入，不需要外界的持续刺激。', watch: '容易被忽视或错失连接机会，重要关系需要主动维护。' }
    },
    agreeableness: {
      high: { label: '宜人性较高', traits: '友善、信任、合作，优先考虑他人感受，愿意帮助别人。', strengths: '关系和谐，是团队里的润滑剂，容易获得好感。', watch: '可能过度让步、难以拒绝，容易被利用或委屈自己。' },
      mid: { label: '宜人性中等', traits: '愿意合作，也保留独立判断，不会无条件讨好。', strengths: '在信任与警觉之间保持平衡。', watch: '注意别在冲突中过早妥协。' },
      low: { label: '宜人性较低', traits: '独立、直接、有主见，习惯以自己判断为准，不太在意他人看法。', strengths: '敢于坚持立场、不被操纵，适合需要竞争与决断的场景。', watch: '容易树敌或让关系紧张，需要留意表达方式。' }
    },
    neuroticism: {
      high: { label: '神经质较高', traits: '情绪敏感、容易焦虑，对负面信号反应强烈，内心戏较多。', strengths: '警觉性高，能提前预见风险，同理心与感受力强。', watch: '情绪消耗大，容易内耗，需要学习自我安抚。' },
      mid: { label: '神经质中等', traits: '有情绪波动，但通常能自行调节，不至于长期陷入。', strengths: '情绪可感但不失控。', watch: '压力大时注意照顾自己。' },
      low: { label: '神经质较低', traits: '情绪稳定、抗压，面对挫折恢复快，很少被负面情绪长时间困扰。', strengths: '压力下保持冷静，是可靠的稳定器。', watch: '可能低估他人的情绪感受，或显得不够共情。' }
    }
  };
  const PORTRAIT = {
    openness: { top: '一个乐于探索新可能的人', low: '更偏好熟悉与稳定' },
    conscientiousness: { top: '一个自律可靠、能把事做成的人', low: '更随性灵活' },
    extraversion: { top: '一个能量外放、喜欢与人连接的人', low: '更安静自足' },
    agreeableness: { top: '一个温和合作、让人舒服的人', low: '更独立有主见' },
    neuroticism: { top: '一个情绪敏感、感受细腻的人', low: '情绪更平稳、抗压' }
  };
  const COMBOS = [
    {
      dims: ['openness', 'conscientiousness'], title: '开放性 × 尽责性',
      cases: {
        bothHigh: '探索型执行者：既能想出新点子，也有把它稳稳落地的能力。',
        aHigh: '点子很多但落地困难：灵感来得快，坚持与执行却容易断档，适合找一个执行力强的搭档。',
        bHigh: '务实可靠的执行者：习惯把已验证的事情做到最好，对新事物保持谨慎。',
        bothLow: '稳扎稳打的守成者：偏好熟悉路径，厌恶折腾，把确定性放在第一位。',
        else: '在探索与秩序之间保持平衡：该创新时能放开，该收尾时能收住。'
      }
    },
    {
      dims: ['extraversion', 'neuroticism'], title: '外向性 × 神经质',
      cases: {
        bothHigh: '外放而敏感：善于表达也容易波动，情绪起伏较大，需要学会自我照顾。',
        aHigh: '开朗而稳定：社交能力强，且不容易内耗，是很受欢迎的能量源。',
        bHigh: '安静但内心戏多：外表平静、内心翻涌，容易把情绪闷在心里，需要出口。',
        bothLow: '沉稳自洽：安静、情绪平稳，独处也能过得很好。',
        else: '能量与情绪大体平衡，能表达也能消化。'
      }
    },
    {
      dims: ['agreeableness', 'conscientiousness'], title: '宜人性 × 尽责性',
      cases: {
        bothHigh: '可靠的合作者：既让人舒服又让人放心，是团队里最值得托付的人。',
        aHigh: '好相处但容易让步或拖延：合作意愿强，却常为别人牺牲自己的节奏。',
        bHigh: '目标导向的实干者：直接、高效，但表达可能不够圆融。',
        bothLow: '独立自我：不太受他人期待和规则约束，走自己的路。',
        else: '在合作与原则之间保持平衡。'
      }
    },
    {
      dims: ['openness', 'agreeableness'], title: '开放性 × 宜人性',
      cases: {
        bothHigh: '包容而开放的联结者：善于理解不同的人和观点，让人愿意靠近。',
        aHigh: '挑战常规的独立思想者：敢于唱反调，不怕观点不被接受。',
        bHigh: '温和守成的稳定者：让人安心，但可能较少带来新东西。',
        bothLow: '独来独往的务实派：直接、实际，不太为他人调整自己。',
        else: '在开放与体谅之间保持平衡。'
      }
    },
    {
      dims: ['extraversion', 'agreeableness'], title: '外向性 × 宜人性',
      cases: {
        bothHigh: '受欢迎的合作者：热情又体贴，人缘和关系质量都很高。',
        aHigh: '有感染力的争胜者：敢说敢做，气场强，但有时不够圆融。',
        bHigh: '安静温和的支持者：话不多，却总在关键处照顾人。',
        bothLow: '独行侠：专注自己的世界，不太参与人际周旋。',
        else: '在社交与善意之间保持平衡。'
      }
    },
    {
      dims: ['conscientiousness', 'neuroticism'], title: '尽责性 × 神经质',
      cases: {
        bothHigh: '对自己要求高又容易焦虑：标准高、情绪紧，最需要学会“放过自己”。',
        aHigh: '沉稳可靠的高产出者：要求自己做到位，且心态稳定，是稀缺的稳定力量。',
        bHigh: '随性而敏感：行动凭心情，压力一来容易波动，需要外部节奏辅助。',
        bothLow: '松弛自洽：不太为难自己，也不太被情绪拖累。',
        else: '在自律与情绪之间保持平衡。'
      }
    }
  ];

  let current = 0;
  let answers = [];
  const intro = document.querySelector('#bigfive-intro');
  const test = document.querySelector('#bigfive-test');
  const results = document.querySelector('#bigfive-results');
  const questionEl = document.querySelector('#bigfive-question');
  const answersEl = document.querySelector('#bigfive-answers');
  const progressEl = document.querySelector('#bigfive-progress');
  const progressBar = document.querySelector('#bigfive-progress-bar');
  const previousBtn = document.querySelector('#bigfive-previous');
  const nextBtn = document.querySelector('#bigfive-next');
  const nameInput = document.querySelector('#bigfive-name');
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
    QUESTIONS.forEach((q, i) => {
      if (q.dim !== dim || answers[i] === null) return;
      vals.push(q.rev ? 6 - answers[i] : answers[i]);
    });
    if (!vals.length) return 50;
    const mean = vals.reduce((s, v) => s + v, 0) / vals.length;
    return Math.round(((mean - 1) / 4) * 100);
  }
  function levelOf(score) { return score >= 60 ? 'high' : score <= 40 ? 'low' : 'mid'; }
  function scores() {
    const out = {};
    DIM_KEYS.forEach(d => { out[d] = dimScore(d); });
    return out;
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
    const sc = scores();
    const sorted = DIM_KEYS.slice().sort((a, b) => sc[b] - sc[a]);
    const top = sorted[0];
    const low = sorted[sorted.length - 1];

    document.querySelector('#bigfive-report-meta').textContent = `姓名：${reportName()} · 测评日期：${fmtDate()}`;
    let portrait = `你的「${DIMENSIONS[top].name}」最突出：${PORTRAIT[top].top}。而「${DIMENSIONS[low].name}」相对较低：${PORTRAIT[low].low}。`;
    if (sc.neuroticism > 60) portrait += ' 你的情绪敏感度偏高，记得给自己留出缓冲。';
    else if (sc.neuroticism <= 40) portrait += ' 你的情绪相当稳定，能在压力中保持平稳。';
    document.querySelector('#bigfive-summary').innerHTML = portrait;

    document.querySelector('#bigfive-dims').innerHTML = DIM_KEYS.map(d =>
      `<div class="dimension"><span>${DIMENSIONS[d].name}</span><i><b style="width:${sc[d]}%"></b></i><strong>${sc[d]}</strong></div>`).join('');

    document.querySelector('#bigfive-detail').innerHTML = DIM_KEYS.map(d => {
      const info = INFO[d][levelOf(sc[d])];
      return `<div class="match-item"><h3>${DIMENSIONS[d].name}（${sc[d]} 分）· ${info.label}</h3>` +
        `<p><strong>典型特征：</strong>${info.traits}</p>` +
        `<p><strong>你的优势：</strong>${info.strengths}</p>` +
        `<p><strong>需要注意：</strong>${info.watch}</p></div>`;
    }).join('');

    const ranked = COMBOS.map(c => ({
      c,
      relevance: Math.abs(sc[c.dims[0]] - 50) + Math.abs(sc[c.dims[1]] - 50)
    })).sort((a, b) => b.relevance - a.relevance).slice(0, 2);
    document.querySelector('#bigfive-combos').innerHTML =
      `<p>从你的分数里，以下两组组合最值得留意：</p>` +
      ranked.map(({ c }) => {
        const a = levelOf(sc[c.dims[0]]);
        const b = levelOf(sc[c.dims[1]]);
        let caseKey = 'else';
        if (a === 'high' && b === 'high') caseKey = 'bothHigh';
        else if (a === 'high' && b === 'low') caseKey = 'aHigh';
        else if (a === 'low' && b === 'high') caseKey = 'bHigh';
        else if (a === 'low' && b === 'low') caseKey = 'bothLow';
        return `<div class="match-item"><h3>${c.title}</h3><p>${c.cases[caseKey]}</p></div>`;
      }).join('');

    const WORK = {
      extraversion: {
        high: '适合需要互动、协作与表达的环境；独处过久会闷。',
        mid: '既需要协作也需要独处时间，弹性安排最佳。',
        low: '适合可专注独处、少打扰的环境；团队协作宜小圈子。'
      },
      conscientiousness: {
        high: '适合有清晰目标、节奏与反馈的工作；长期积累型任务尤其合适。',
        mid: '适合节奏清晰但不僵化的环境，能自主规划也能灵活应变。',
        low: '适合灵活自主、少流程约束的工作；重要任务需外部节奏协助。'
      },
      openness: {
        high: '适合需要创新、变化与学习的工作；一成不变容易倦怠。',
        mid: '适合有一定变化但不失稳定的工作，偶尔接触新领域保持新鲜感。',
        low: '适合稳定、可预测、规则明确的工作。'
      },
      agreeableness: {
        high: '适合需要合作、服务与人际的工作。',
        mid: '合作与独立并重，团队协作和独立任务都能胜任。',
        low: '适合独立判断、竞争性强的角色。'
      },
      neuroticism: {
        high: '工作节奏需要缓冲，避免长期高压环境；给自己留恢复时间。',
        mid: '能承受一定压力，注意在繁忙期给自己留缓冲。',
        low: '抗压能力强，能承担高压与突发的任务。'
      }
    };
    const work = DIM_KEYS.map(d => WORK[d][levelOf(sc[d])]);
    document.querySelector('#bigfive-work').innerHTML =
      `<ul>${work.map(w => `<li>${w}</li>`).join('')}</ul>` +
      `<p>这些是倾向性参考，不是限制——人在不同环境里都能生长。</p>`;

    document.querySelector('#bigfive-disclaimer').textContent =
      '本测试基于大五人格模型（OCEAN：开放性/尽责性/外向性/宜人性/神经质）编写，为自我探索用途，非临床诊断，也不替代专业心理评估。分数反映倾向而非好坏，任何类型都有其优势与成长空间。';
  }

  document.querySelector('#bigfive-start').addEventListener('click', start);
  previousBtn.addEventListener('click', previous);
  nextBtn.addEventListener('click', next);
  document.querySelector('#bigfive-restart').addEventListener('click', () => {
    answers = Array(QUESTIONS.length).fill(null);
    current = 0;
    intro.hidden = false;
    results.hidden = true;
    localStorage.removeItem(STORAGE_KEY);
  });
  document.querySelector('#bigfive-print').addEventListener('click', () => window.print());

  document.addEventListener('viewchange', e => {
    if (e.detail.name === 'view-bigfive' && !nameInput.value.trim()) nameInput.value = localStorage.getItem(NAME_KEY) || '';
  });

  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (saved && Array.isArray(saved.answers) && saved.answers.length === QUESTIONS.length) {
    answers = saved.answers;
    current = saved.current || 0;
    document.querySelector('#bigfive-start').textContent = '继续上次测评 →';
  }

  window.__bigfive = {
    QUESTIONS,
    start,
    renderReport,
    setAnswers: arr => { answers = Array.isArray(arr) ? arr.slice() : []; },
    scores,
    levelOf,
    getState: () => ({ current, answers: answers.slice(), total: QUESTIONS.length })
  };
})();
