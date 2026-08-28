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
    .replace(/<script src="emotion\.js" defer><\/script>/g, '')
    .replace(/<script src="site\.js" defer><\/script>/g, '');
  const cfg = Object.assign({ username: '', password: '', base: '/music', pollInterval: 30000, fallback: { title: 'Demo', artist: 'PD', src: '/assets/music/demo.mp3', cover: '' } }, cfgOverrides || {});
  const files = ['music.config.js', 'router.js', 'strengths.js', 'emotion.js', 'site.js'];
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

  // ---- hub ----
  {
    const { w } = loadSPA();
    await ready(w);
    const doc = w.document;
    check('hub view hidden initially', doc.querySelector('#view-tests').hidden);
    w.__router.show('tests');
    check('hub view visible', !doc.querySelector('#view-tests').hidden);
    check('hub has 3 cards', doc.querySelectorAll('#view-tests .note-card').length === 3);
    check('hub card links', !!doc.querySelector('#view-tests a[href="#/strengths"]') && !!doc.querySelector('#view-tests a[href="#/emotion"]'));
    check('nav links to hub', !!doc.querySelector('nav a[href="#/tests"]'));
    w.close && w.close();
  }

  // ---- emotion flow + report ----
  {
    const { w } = loadSPA();
    await ready(w);
    const doc = w.document;
    w.__router.show('emotion');
    check('emotion view visible', !doc.querySelector('#view-emotion').hidden);
    check('emotion intro visible', !doc.querySelector('#emotion-intro').hidden);
    w.__emotion.start();
    check('emotion test visible after start', !doc.querySelector('#emotion-test').hidden);
    check('24 questions total', w.__emotion.QUESTIONS.length === 24);
    check('5 answer options', doc.querySelectorAll('#emotion-answers .answer-option').length === 5);

    for (let i = 0; i < 24; i++) {
      doc.querySelector('#emotion-answers .answer-option[data-value="3"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
      doc.querySelector('#emotion-next').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    }
    check('results visible after finishing', !doc.querySelector('#emotion-results').hidden);
    check('report shows a type', doc.querySelector('#emotion-summary').textContent.indexOf('依恋类型') !== -1);
    check('2 dimension bars', doc.querySelectorAll('#emotion-dims .dimension').length === 2);
    check('detail has 4 sections', doc.querySelectorAll('#emotion-detail h3').length === 4);
    check('match has 4 graded combos', doc.querySelectorAll('#emotion-match .match-item').length === 4);
    check('match contains 契合度 levels', doc.querySelector('#emotion-match').textContent.indexOf('契合度') !== -1);
    check('actions list present', doc.querySelectorAll('#emotion-actions .action-list li').length >= 5);
    check('disclaimer present', doc.querySelector('#emotion-disclaimer').textContent.length > 20);
    check('report meta has date', doc.querySelector('#emotion-report-meta').textContent.indexOf('测评日期') !== -1);
    w.close && w.close();
  }

  // ---- scoring quadrants ----
  {
    const { w } = loadSPA();
    await ready(w);
    check('classify low/low -> secure', w.__emotion.classify(0, 0) === 'secure');
    check('classify high/low -> anxious', w.__emotion.classify(100, 0) === 'anxious');
    check('classify low/high -> avoidant', w.__emotion.classify(0, 100) === 'avoidant');
    check('classify high/high -> fearful', w.__emotion.classify(100, 100) === 'fearful');

    w.__emotion.setAnswers(Array(24).fill(1));
    let s = w.__emotion.score();
    check('all 1 -> secure + 0/0', s.anxiety === 0 && s.avoidance === 0 && s.type === '安全型');
    w.__emotion.setAnswers(Array(24).fill(5));
    s = w.__emotion.score();
    check('all 5 -> fearful + 100/100', s.anxiety === 100 && s.avoidance === 100 && s.type === '恐惧型');
    w.__emotion.setAnswers(Array(24).fill(0).map((_, i) => (i < 12 ? 5 : 1)));
    s = w.__emotion.score();
    check('high anxiety / low avoidance -> 焦虑型', s.type === '焦虑型');
    w.__emotion.setAnswers(Array(24).fill(0).map((_, i) => (i < 12 ? 1 : 5)));
    s = w.__emotion.score();
    check('low anxiety / high avoidance -> 回避型', s.type === '回避型');

    w.__emotion.setAnswers(Array(24).fill(5));
    w.__emotion.renderReport();
    check('fearful report rendered', w.document.querySelector('#emotion-summary').textContent.indexOf('恐惧型') !== -1);
    w.close && w.close();
  }

  // ---- resume ----
  {
    const fake = JSON.stringify({ answers: Array(24).fill(3), current: 5 });
    const { w } = loadSPA({}, { 'chococake-attachment-v1': fake });
    await ready(w);
    w.__router.show('emotion');
    check('resume: start button text', w.document.querySelector('#emotion-start').textContent.indexOf('继续上次测评') !== -1);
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
