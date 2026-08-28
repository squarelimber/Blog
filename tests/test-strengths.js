const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const BLOG = path.join(__dirname, '..');
const vc = new VirtualConsole();
const jsErrors = [];
vc.on('jsdomError', e => jsErrors.push('jsdomError: ' + e.message));
vc.on('error', (...a) => jsErrors.push('console.error: ' + a.join(' ')));

function loadSPA(cfgOverrides, presetLocalStorage) {
  let html = fs.readFileSync(path.join(BLOG, 'index.html'), 'utf8')
    .replace(/<script src="music\.config\.js" defer><\/script>/g, '')
    .replace(/<script src="router\.js" defer><\/script>/g, '')
    .replace(/<script src="strengths\.js" defer><\/script>/g, '')
    .replace(/<script src="site\.js" defer><\/script>/g, '');
  const cfg = Object.assign({ username: '', password: '', base: '/music', pollInterval: 30000, fallback: { title: 'Demo', artist: 'PD', src: '/assets/music/demo.mp3', cover: '' } }, cfgOverrides || {});
  const files = ['music.config.js', 'router.js', 'strengths.js', 'site.js'];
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
      w.IntersectionObserver = class { constructor(cb) { this.cb = cb; this.els = []; } observe(el) { this.els.push(el); } disconnect() {} };
      w.scrollTo = () => {};
      w.HTMLMediaElement.prototype.play = function () { Object.defineProperty(this, 'paused', { value: false, configurable: true, writable: true }); Object.defineProperty(this, 'ended', { value: false, configurable: true, writable: true }); return Promise.resolve(); };
      w.HTMLMediaElement.prototype.pause = function () { Object.defineProperty(this, 'paused', { value: true, configurable: true, writable: true }); };
      w.HTMLMediaElement.prototype.load = function () {};
      Object.defineProperty(w.HTMLMediaElement.prototype, 'src', { get() { return this._src || ''; }, set(v) { this._src = v; } });
      w.fetch = async (url) => {
        const ep = new w.URL(url, 'http://localhost').pathname.split('/rest/')[1];
        if (ep === 'getNowPlaying') return { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok', nowPlaying: [] } }) };
        if (ep === 'getRandomSongs') return { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok', randomSongs: { song: [{ id: 's1', title: 'Test Song', artist: 'Test Artist', coverArt: 'c1' }] } } }) };
        return { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok' } }) };
      };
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
const tick = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  let failures = 0;
  const check = (name, cond) => {
    if (cond) console.log('PASS  ' + name);
    else { failures++; console.log('FAIL  ' + name); }
  };

  // ---- pairing validity ----
  {
    const { w } = loadSPA();
    await ready(w);
    w.__router.show('strengths');
    const qs = w.eval('buildQuestions()');
    check('pair count = 102', qs.length === 102);
    const counts = {};
    let selfPair = 0;
    qs.forEach(p => {
      counts[p.a.themeId] = (counts[p.a.themeId] || 0) + 1;
      counts[p.b.themeId] = (counts[p.b.themeId] || 0) + 1;
      if (p.a.themeId === p.b.themeId) selfPair++;
    });
    check('no self pairs', selfPair === 0);
    check('each theme appears exactly 6 times', Object.keys(counts).length === 34 && Object.values(counts).every(c => c === 6));
    const BLACK = [['analytic', 'intellection'], ['futuristic', 'strategic'], ['achiever', 'responsibility'], ['harmony', 'includer'], ['relator', 'empathy'], ['competition', 'maximizer'], ['command', 'activator']];
    const blackHit = qs.some(p => BLACK.some(([x, y]) => (p.a.themeId === x && p.b.themeId === y) || (p.a.themeId === y && p.b.themeId === x)));
    check('no blacklisted pairs', !blackHit);
    const domainSame = qs.every(p => w.eval(`(() => { const a = THEMES.find(t=>t.id==='${p.a.themeId}').area; const b = THEMES.find(t=>t.id==='${p.b.themeId}').area; return a===b; })()`));
    check('all pairs within same domain', domainSame);
    check('deterministic (same order on rebuild)', w.eval('buildQuestions()')[0].a.themeId === qs[0].a.themeId);
    w.close && w.close();
  }

  // ---- flow: start -> pick -> auto advance -> report ----
  {
    const { w } = loadSPA();
    await ready(w);
    w.__router.show('strengths');
    const doc = w.document;
    check('strengths view visible', !doc.querySelector('#view-strengths').hidden);
    check('intro visible initially', !doc.querySelector('#intro').hidden);
    w.eval('start()');
    check('test visible after start', !doc.querySelector('#test').hidden);
    check('progress label 第 1 / 102', doc.querySelector('#progress-label').textContent.indexOf('第 1 / 102') !== -1);
    check('timer shows 20s', doc.querySelector('#timer').textContent === '20s');
    check('two pair options rendered', doc.querySelectorAll('.pair-option').length === 2);
    const first = doc.querySelectorAll('.pair-option')[0];
    const themeA = first.dataset.theme;
    first.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    check('answer recorded after pick', w.__strengths.getState().answers[0] === themeA);
    await tick(350);
    check('auto advanced to group 2', w.__strengths.getState().current === 1);

    const qs = w.eval('buildQuestions()');
    for (let i = 1; i < 102; i++) {
      const s = w.__strengths.getState();
      if (s.current !== i) { w.__strengths.advance(); }
      const st = w.__strengths.getState();
      w.__strengths.pick(qs[st.current].a.themeId);
      await tick(10);
      w.__strengths.advance();
    }
    await tick(30);
    check('results visible after finishing', !doc.querySelector('#results').hidden);
    check('34 ranking rows', doc.querySelectorAll('#theme-ranking li').length === 34);
    check('5 signature pages', doc.querySelectorAll('.signature-page').length === 5);
    check('each signature page has 10 action items', Array.from(doc.querySelectorAll('.signature-page')).every(p => p.querySelectorAll('.action-list li').length === 10));
    check('domain matrix 4 columns', doc.querySelectorAll('#domain-matrix .domain-column').length === 4);
    check('report meta has date', doc.querySelector('#report-meta').textContent.indexOf('测评日期') !== -1);
    check('disclaimer present', !!doc.querySelector('.report-disclaimer'));
    w.close && w.close();
  }

  // ---- scoring granularity ----
  {
    const { w } = loadSPA();
    await ready(w);
    const qs = w.eval('buildQuestions()');
    const answers = qs.map(p => p.a.themeId);
    w.eval('answers = JSON.parse(' + JSON.stringify(JSON.stringify(answers)) + ')');
    const ranking = w.__strengths.score();
    check('34 ranked', ranking.length === 34);
    check('scores are 6-level granularity', ranking.every(t => [0, 17, 33, 50, 67, 83, 100].includes(t.score)));
    check('sorted descending', ranking[0].score >= ranking[ranking.length - 1].score);
    const firstThemeCount = answers.filter(a => a === qs[0].a.themeId).length;
    check('score maps to pick count', ranking.find(t => t.id === qs[0].a.themeId).score === Math.round(firstThemeCount / 6 * 100));
    w.close && w.close();
  }

  // ---- viewchange pauses/restarts countdown mid-test ----
  {
    const { w } = loadSPA();
    await ready(w);
    w.__router.show('strengths');
    w.eval('start()');
    check('timer active during test', w.__strengths.getState().timerActive === true);
    w.__router.show('home');
    check('timer stopped after leaving view', w.__strengths.getState().timerActive === false);
    w.__router.show('strengths');
    check('timer restarted after returning', w.__strengths.getState().timerActive === true);
    w.close && w.close();
  }

  // ---- resume ----
  {
    const s = (() => { const x = loadSPA(); x.w.close(); return null; })();
    void s;
    const qs1 = (() => { const x = loadSPA(); const q = x.w.eval('buildQuestions()'); x.w.close(); return q; })();
    const fake = JSON.stringify({ answers: Array(102).fill(qs1[0].a.themeId), current: 3, startedAt: Date.now() });
    const { w } = loadSPA({}, { 'chococake-strength-profile-v4': fake });
    await ready(w);
    w.__router.show('strengths');
    check('resume: start button text', w.document.querySelector('#start-test').textContent.indexOf('继续上次测评') !== -1);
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
