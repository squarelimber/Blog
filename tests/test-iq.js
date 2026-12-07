const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const BLOG = path.join(__dirname, '..');
const vc = new VirtualConsole();
const jsErrors = [];
vc.on('jsdomError', e => jsErrors.push('jsdomError: ' + e.message));
vc.on('error', (...a) => jsErrors.push('console.error: ' + a.join(' ')));

function loadSPA(presetLocalStorage) {
  let html = fs.readFileSync(path.join(BLOG, 'index.html'), 'utf8')
    .replace(/<script src="music\.config\.js[^"]*" defer><\/script>/g, '')
    .replace(/<script src="router\.js[^"]*" defer><\/script>/g, '')
    .replace(/<script src="guestbook\.js[^"]*" defer><\/script>/g, '')
    .replace(/<script src="site\.js[^"]*" defer><\/script>/g, '')
    .replace(/<script src="motion\.js[^"]*" defer><\/script>/g, '')
    .replace(/<script src="article\.js[^"]*" defer><\/script>/g, '')
    .replace(/<script src="welcome\.js[^"]*" defer><\/script>/g, '');

  const cfg = { username: '', password: '', base: '/music', pollInterval: 30000, fallback: { title: 'Demo', artist: 'PD', src: '/assets/music/demo.mp3', cover: '' } };
  const files = ['music.config.js', 'router.js', 'iq.js', 'site.js'];
  const body = files.map(f => {
    let s = '<script>' + fs.readFileSync(path.join(BLOG, f), 'utf8') + '</script>';
    if (f === 'music.config.js') s += '<script>window.MUSIC_CONFIG = ' + JSON.stringify(cfg) + ';</script>';
    return s;
  }).join('');
  html = html.replace('</body>', body + '</body>');

  const dom = new JSDOM(html, {
    url: 'http://localhost/',
    runScripts: 'dangerously',
    virtualConsole: vc,
    pretendToBeVisual: true,
    beforeParse(w) {
      if (!w.TextEncoder) w.TextEncoder = globalThis.TextEncoder;
      w.IntersectionObserver = class { constructor(cb) { this.cb = cb; } observe() {} disconnect() {} };
      w.scrollTo = () => {};
      w.confirm = () => true;
      w.print = () => {};
      w.HTMLMediaElement.prototype.play = function () { Object.defineProperty(this, 'paused', { value: false, configurable: true, writable: true }); return Promise.resolve(); };
      w.HTMLMediaElement.prototype.pause = function () { Object.defineProperty(this, 'paused', { value: true, configurable: true, writable: true }); };
      w.HTMLMediaElement.prototype.load = function () {};
      Object.defineProperty(w.HTMLMediaElement.prototype, 'src', { get() { return this._src || ''; }, set(v) { this._src = v; } });
      w.fetch = async () => ({ ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok', nowPlaying: [] } }) });
      if (presetLocalStorage) {
        w.localStorage.clear();
        Object.keys(presetLocalStorage).forEach(k => w.localStorage.setItem(k, presetLocalStorage[k]));
      }
    }
  });
  return { dom, w: dom.window };
}

const ready = w => new Promise(res => {
  if (w.document.readyState === 'complete' || w.document.readyState === 'interactive') return res();
  const t = setTimeout(res, 400);
  w.document.addEventListener('DOMContentLoaded', () => { clearTimeout(t); res(); });
});

(async () => {
  let failures = 0;
  const check = (name, cond) => {
    if (cond) console.log('PASS  ' + name);
    else { failures++; console.log('FAIL  ' + name); }
  };

  // ---- 1. Hub & Route ----
  {
    const { w } = loadSPA();
    await ready(w);
    const doc = w.document;
    w.__router.show('tests');
    check('hub has 4 cards', doc.querySelectorAll('#view-tests .note-card').length === 4);
    check('hub card links to #/iq', !!doc.querySelector('#view-tests a[href="#/iq"]'));
    check('router registers iq lazy module', !!w.__router.LAZY_MODULES.iq && w.__router.LAZY_MODULES.iq.global === '__iq');

    w.__router.show('iq');
    check('iq view visible', !doc.querySelector('#view-iq').hidden);
    check('iq route title set', doc.title.indexOf('综合认知与智力测评') !== -1);
    check('iq rail label set', doc.body.dataset.rail === 'COGNITIVE IQ');
    check('iq highlights tests nav item', doc.querySelector('.site-header nav a[href="#/tests"]').getAttribute('aria-current') === 'page');
    w.close && w.close();
  }

  // ---- 2. Pool Size, 10-Seed Stress Verification (450 Generated Items!) & 3D Math ----
  {
    const { w } = loadSPA();
    await ready(w);
    const iq = w.__iq;

    check('pool sizes: 21 Gf, 12 Gv, 18 Gq, 30 RG (81 total incl. 7 L5 bosses)',
      iq.GF_ARCHETYPES.length === 21 && iq.GV_ARCHETYPES.length === 12 &&
      iq.GQ_ARCHETYPES.length === 18 && iq.RG_SCENARIOS.length === 30);

    // Exhaustive programmatic proofs of all 4 L5 RG Grand Finale puzzles!
    // 1) Sum-Product on {1..6}
    const pairs6 = [];
    for (let a = 1; a <= 6; a++) for (let b = a + 1; b <= 6; b++) pairs6.push([a, b, a + b, a * b]);
    const prodCnt = {};
    pairs6.forEach(p => { prodCnt[p[3]] = (prodCnt[p[3]] || 0) + 1; });
    const after1 = pairs6.filter(p => prodCnt[p[3]] >= 2);
    const sumCnt = {};
    after1.forEach(p => { sumCnt[p[2]] = (sumCnt[p[2]] || 0) + 1; });
    const after2 = after1.filter(p => sumCnt[p[2]] >= 2);
    const uniqueSums = new Set(after2.map(p => p[2]));
    check('L5 proof 1 (Sum-Product {1..6}): unique sum = 7', uniqueSums.size === 1 && uniqueSums.has(7));

    // 2) Epistemic Server Code (Cheryl isomorphism)
    const codes = [['X',3],['X',5],['X',9],['Y',7],['Y',8],['Z',2],['Z',5],['W',2],['W',3],['W',7]];
    const numCnt = {}; codes.forEach(([,n]) => { numCnt[n] = (numCnt[n] || 0) + 1; });
    const badLetters = new Set(codes.filter(([,n]) => numCnt[n] === 1).map(([l]) => l));
    const c1 = codes.filter(([l]) => !badLetters.has(l));
    const nCnt2 = {}; c1.forEach(([,n]) => { nCnt2[n] = (nCnt2[n] || 0) + 1; });
    const c2 = c1.filter(([,n]) => nCnt2[n] === 1);
    const lCnt3 = {}; c2.forEach(([l]) => { lCnt3[l] = (lCnt3[l] || 0) + 1; });
    const c3 = c2.filter(([l]) => lCnt3[l] === 1);
    check('L5 proof 2 (Epistemic Code): unique code = Z-5', c3.length === 1 && c3[0][0] === 'Z' && c3[0][1] === 5);

    // 3) 7-Person Circular Knights & Knaves (all 2^7 = 128 bitstrings)
    const validKCounts = new Set();
    for (let mask = 0; mask < 128; mask++) {
      let ok = true, kCnt = 0;
      for (let i = 0; i < 7; i++) {
        const isK = (mask >> i) & 1;
        if (isK) kCnt++;
        const leftK = (mask >> ((i + 6) % 7)) & 1;
        const rightK = (mask >> ((i + 1) % 7)) & 1;
        const stmtTrue = !leftK && !rightK;
        if (Boolean(isK) !== stmtTrue) { ok = false; break; }
      }
      if (ok) validKCounts.add(kCnt);
    }
    check('L5 proof 3 (7-Ring Knights): unique knight count = 3 across all 128 states', validKCounts.size === 1 && validKCounts.has(3));

    // 4) 5-Person Self-Referential Meta-Liars (all 2^5 = 32 truth tables)
    const metaSols = [];
    for (let mask = 0; mask < 32; mask++) {
      const t = [0,1,2,3,4].map(i => Boolean((mask >> i) & 1));
      const liars = t.filter(v => !v).length;
      const st = [liars === 1, liars === 2, liars >= 3, liars === 4, !t[0] && !t[3]];
      if (t.every((v, i) => v === st[i])) metaSols.push(t.map((v, i) => v ? i : -1).filter(i => i >= 0).join(','));
    }
    check('L5 proof 4 (Meta-Liars 5): unique truth-tellers = {2, 4} across all 32 states', metaSols.length === 1 && metaSols[0] === '2,4');

    // Verify exact 3D cube net folding across all 4 net topologies
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const nets = [
      [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2], [1, 3]],
      [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2], [1, 3]],
      [[0, 0], [1, 0], [1, 1], [1, 2], [2, 2], [2, 3]],
      [[0, 0], [1, 0], [1, 1], [2, 1], [2, 2], [3, 2]]
    ];
    let cubeMathOk = true;
    nets.forEach(coords => {
      const folded = iq.foldCubeNet3D(coords.map(([gx, gy], i) => ({ gx, gy, glyph: { type: 'arrow', dir: i % 4 } })));
      const normals = new Set(folded.map(f => f.N.join(',')));
      if (normals.size !== 6) cubeMathOk = false;
      folded.forEach(f => {
        if (dot(f.N, f.E) !== 0 || dot(f.N, f.S) !== 0 || dot(f.E, f.S) !== 0) cubeMathOk = false;
        const negS = [-f.S[0], -f.S[1], -f.S[2]];
        const c = cross(f.E, negS);
        if (c.join(',') !== f.N.join(',')) cubeMathOk = false;
      });
    });
    check('3D cube folder produces 6 orthonormal right-handed faces for all 4 nets', cubeMathOk);

    // Verify multi-fold geometric reflection counts
    const fold4 = iq.unfoldHoles([[70, 70, 'dot']], ['v', 'h']);
    const fold8 = iq.unfoldHoles([[78, 57, 'dot']], ['v', 'h', 'd1']);
    check('multi-fold reflection engine: 2-fold -> 4 holes, 3-fold -> 8 holes', fold4.length === 4 && fold8.length === 8);

    // Stress-test 10 random seeds (450 items total): structure, difficulty skew, zero duplicate options
    let stressOk = true;
    let dupList = [];
    let hardShareOk = true;
    let l5PlacementOk = true;
    for (let seed = 1001; seed <= 1010; seed++) {
      const qs = iq.generateSession(seed, { seenIds: [], seenArchetypes: [] });
      if (qs.length !== 45) stressOk = false;
      const counts = { gf: 0, gv: 0, gq: 0, rg: 0 };
      let hardCount = 0;
      let l5Count = 0;
      const archSet = new Set();
      qs.forEach((q, idx) => {
        counts[q.domain] = (counts[q.domain] || 0) + 1;
        if (q.tier >= 3) hardCount += 1;
        if (q.tier === 5) l5Count += 1;
        archSet.add(q.archetype);
        const expectedOpts = q.domain === 'gf' ? 6 : 4;
        if (!q.prompt || !q.explanation || q.options.length !== expectedOpts) stressOk = false;
        if (typeof q.answer !== 'number' || q.answer < 0 || q.answer >= q.options.length) stressOk = false;
        const seen = new Set();
        q.options.forEach(opt => {
          const k = (opt.svg || opt.text || '').trim();
          if (!k || seen.has(k)) dupList.push(`s${seed}:Q${idx + 1}(${q.archetype})`);
          seen.add(k);
        });
      });
      if (counts.gf !== 15 || counts.gv !== 10 || counts.gq !== 10 || counts.rg !== 10) stressOk = false;
      if (archSet.size !== 45) stressOk = false;
      if (hardCount !== 28) hardShareOk = false;
      if (l5Count !== 2 || qs[14].tier !== 5 || qs[44].tier !== 5) l5PlacementOk = false;
    }
    check('450 generated items across 10 seeds: valid structure & 45 unique archetypes each', stressOk);
    check('450 generated items across 10 seeds: zero duplicate options', dupList.length === 0);
    if (dupList.length) console.log('  Duplicate options:', dupList.slice(0, 8).join(', '));
    check('invariant difficulty: exact 28/45 items at L3–L5 per session', hardShareOk);
    check('L5 boss placement: exact 2 L5 items at Q15 (Gf) & Q45 (RG) on every seed', l5PlacementOk);
    w.close && w.close();
  }

  // ---- 3. Cross-Session Anti-Repetition Strategy ----
  {
    const { w } = loadSPA();
    await ready(w);
    const iq = w.__iq;

    const s1 = iq.generateSession(20261, iq.loadHistory());
    iq.recordSessionInHistory(s1);
    const s2 = iq.generateSession(20262, iq.loadHistory());
    iq.recordSessionInHistory(s2);

    const fp1 = new Set(s1.map(q => q.fingerprint));
    const overlapFp = s2.filter(q => fp1.has(q.fingerprint)).length;
    const rg1 = new Set(s1.filter(q => q.domain === 'rg').map(q => q.archetype));
    const rgOverlap = s2.filter(q => q.domain === 'rg' && rg1.has(q.archetype)).length;
    const gq1 = new Set(s1.filter(q => q.domain === 'gq').map(q => q.archetype));
    const gqNew = s2.filter(q => q.domain === 'gq' && !gq1.has(q.archetype)).length;

    check('anti-repeat: 0 duplicate fingerprints between Session 1 & Session 2', overlapFp === 0);
    check('anti-repeat: 0 repeated RG logic scenarios across consecutive sessions', rgOverlap === 0);
    check('anti-repeat: Session 2 draws all 8 unseen Gq archetypes first', gqNew === 8);
    w.close && w.close();
  }

  // ---- 4. Psychometric Scoring Calibration & Monotonicity ----
  {
    const { w } = loadSPA();
    await ready(w);
    const iq = w.__iq;
    const qs = iq.generateSession(7777, { seenIds: [], seenArchetypes: [] });
    const wrongOf = q => (q.answer + 1) % q.options.length;

    const s0 = iq.scoreAnswers(qs.map(wrongOf), qs);
    const sChance = iq.scoreAnswers(qs.map((q, i) => (i < 9 ? q.answer : wrongOf(q))), qs);
    const sAvg = iq.scoreAnswers(qs.map(q => (q.tier <= 2 ? q.answer : wrongOf(q))), qs);
    const sHigh = iq.scoreAnswers(qs.map((q, i) => (i < 38 ? q.answer : wrongOf(q))), qs);
    const sFull = iq.scoreAnswers(qs.map(q => q.answer), qs);

    check('0/45 -> floor (< 75)', s0.isFloor === true && s0.bandLabel === '< 75');
    check('chance level (9/45) -> low band (<= 85)', sChance.iqPoint <= 85);
    check('average (L1+L2 solved on harder bank) -> near 100 (93..107)', sAvg.iqPoint >= 93 && sAvg.iqPoint <= 107);
    check('high (38/45) -> superior (122..133)', sHigh.iqPoint >= 122 && sHigh.iqPoint <= 133);
    check('perfect (45/45) -> conservative ceiling (135+)', sFull.isCeiling === true && sFull.bandLabel === '135+');
    check('strict monotonic IQ progression', s0.iqPoint < sChance.iqPoint && sChance.iqPoint < sAvg.iqPoint && sAvg.iqPoint < sHigh.iqPoint && sHigh.iqPoint < sFull.iqPoint);
    w.close && w.close();
  }

  // ---- 5. Single-Screen Cockpit Layout, Keyboard Shortcuts & Report ----
  {
    const { w } = loadSPA();
    await ready(w);
    const doc = w.document;
    w.__router.show('iq');

    check('iq intro visible with anti-repeat pool note', !doc.querySelector('#iq-intro').hidden && doc.querySelector('#iq-pool-note').textContent.indexOf('81') !== -1);
    doc.querySelector('#iq-start').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    check('cockpit test visible & body.iq-testing active', !doc.querySelector('#iq-test').hidden && doc.body.classList.contains('iq-testing'));
    check('sidebar renders 4 domain nav groups & 45 buttons (incl. 2 L5 dots)', doc.querySelectorAll('#iq-nav-grid .iq-nav-group').length === 4 && doc.querySelectorAll('#iq-nav-grid .iq-nav-dot').length === 45 && doc.querySelectorAll('#iq-nav-grid .iq-nav-dot.is-l5').length === 2);
    check('Q1 (matrix) activates horizontal split layout (.is-split)', doc.querySelector('#iq-qa-body').classList.contains('is-split'));

    // Jump to Q15 (L5 Gf Boss) -> badge displays L5 压轴 with .is-l5
    doc.querySelector('#iq-nav-grid .iq-nav-dot[data-idx="14"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    check('Q15 activates L5 boss badge (.is-l5)', doc.querySelector('#iq-part-badge').classList.contains('is-l5') && doc.querySelector('#iq-part-badge').textContent.indexOf('L5 压轴') !== -1);
    doc.querySelector('#iq-nav-grid .iq-nav-dot[data-idx="0"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));

    // Keyboard shortcuts: press 'b' (option 1), 'm' (flag), 'ArrowRight' (Q2)
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    check('keyboard shortcut B selects option index 1', w.__iq.getState().answers[0] === 1);
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'm', bubbles: true }));
    check('keyboard shortcut M flags current question', w.__iq.getState().flagged[0] === true);
    doc.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    check('keyboard shortcut ArrowRight advances to Q2', w.__iq.getState().current === 1);

    // Jump to Q40 (RG text logic) -> stacked layout
    doc.querySelector('#iq-nav-grid .iq-nav-dot[data-idx="39"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    check('Q40 (text logic) activates stacked layout (.is-stacked)', doc.querySelector('#iq-qa-body').classList.contains('is-stacked'));

    // Leaving view removes body.iq-testing, returning restores it
    w.__router.show('home');
    check('leaving #/iq removes body.iq-testing', !doc.body.classList.contains('iq-testing'));
    w.__router.show('iq');
    check('returning to #/iq restores body.iq-testing & active Q40', doc.body.classList.contains('iq-testing') && w.__iq.getState().current === 39);

    // Submit -> report & history updated
    doc.querySelector('#iq-submit').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    check('results visible & body.iq-testing removed', !doc.querySelector('#iq-results').hidden && !doc.body.classList.contains('iq-testing'));
    check('bell curve SVG + 4 dims + 5 tiers (L1-L5) + 45 reviews rendered',
      !!doc.querySelector('#iq-bell-wrap .iq-bell-svg') &&
      doc.querySelectorAll('#iq-dims .dimension').length === 4 &&
      doc.querySelectorAll('#iq-tiers .dimension').length === 5 &&
      doc.querySelectorAll('#iq-review-list .iq-review-item').length === 45);
    check('completing exam records session in anti-repeat history', w.__iq.loadHistory().sessions === 1 && w.__iq.loadHistory().seenIds.length === 45);
    w.close && w.close();
  }

  // ---- 6. Exact Session Resume & Clear History ----
  {
    const { w: w1 } = loadSPA();
    await ready(w1);
    const exactQs = w1.__iq.generateSession(99999, { seenIds: [], seenArchetypes: [] });
    const saved = JSON.stringify({
      sessionSeed: 99999,
      questions: exactQs,
      answers: Array(45).fill(null).map((_, i) => (i < 3 ? 0 : null)),
      flagged: Array(45).fill(false),
      current: 3,
      mode: 'timed',
      remainingSec: 1800,
      elapsedSec: 600,
      finished: false
    });
    w1.close && w1.close();

    const { w } = loadSPA({ 'chococake-iq-v3': saved, 'chococake-iq-history-v3': JSON.stringify({ seenIds: ['a', 'b'], seenArchetypes: ['x'], sessions: 2 }) });
    await ready(w);
    w.__router.show('iq');
    check('resume restores button label & exact question prompt', w.document.querySelector('#iq-start').textContent.indexOf('继续上次测评') !== -1 && w.__iq.QUESTIONS[3].prompt === exactQs[3].prompt);
    w.document.querySelector('#iq-clear-history').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    check('clear history button wipes seen history cleanly', w.__iq.loadHistory().seenIds.length === 0);
    w.close && w.close();
  }

  if (jsErrors.length) {
    failures++;
    console.log('JS ERRORS:');
    jsErrors.forEach(e => console.log('  ' + e));
  } else {
    console.log('PASS  no jsdom errors');
  }

  console.log(failures === 0 ? '\nALL TESTS PASSED' : '\n' + failures + ' TEST(S) FAILED');
  process.exit(failures === 0 ? 0 : 1);
})();
