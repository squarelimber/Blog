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
    .replace(/<script src="bigfive\.js" defer><\/script>/g, '')
    .replace(/<script src="site\.js" defer><\/script>/g, '');
  const cfg = Object.assign({ username: '', password: '', base: '/music', pollInterval: 30000, fallback: { title: 'Demo', artist: 'PD', src: '/assets/music/demo.mp3', cover: '' } }, cfgOverrides || {});
  const files = ['music.config.js', 'router.js', 'strengths.js', 'emotion.js', 'bigfive.js', 'site.js'];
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
    w.__router.show('tests');
    check('hub has 4 cards', doc.querySelectorAll('#view-tests .note-card').length === 4);
    check('hub card link to bigfive', !!doc.querySelector('#view-tests a[href="#/bigfive"]'));
    check('nav links to hub', !!doc.querySelector('nav a[href="#/tests"]'));
    w.close && w.close();
  }

  // ---- flow ----
  {
    const { w } = loadSPA();
    await ready(w);
    const doc = w.document;
    w.__router.show('bigfive');
    check('bigfive view visible', !doc.querySelector('#view-bigfive').hidden);
    w.__bigfive.start();
    check('bigfive test visible after start', !doc.querySelector('#bigfive-test').hidden);
    check('50 questions total', w.__bigfive.QUESTIONS.length === 50);
    check('5 answer options', doc.querySelectorAll('#bigfive-answers .answer-option').length === 5);

    for (let i = 0; i < 50; i++) {
      doc.querySelector('#bigfive-answers .answer-option[data-value="3"]').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
      doc.querySelector('#bigfive-next').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    }
    check('results visible after finishing', !doc.querySelector('#bigfive-results').hidden);
    check('5 dimension bars', doc.querySelectorAll('#bigfive-dims .dimension').length === 5);
    check('5 dimension detail blocks', doc.querySelectorAll('#bigfive-detail .match-item').length === 5);
    check('2 combo blocks', doc.querySelectorAll('#bigfive-combos .match-item').length === 2);
    check('work section has bullets', doc.querySelectorAll('#bigfive-work li').length >= 3);
    check('disclaimer present', doc.querySelector('#bigfive-disclaimer').textContent.length > 20);
    check('report meta has date', doc.querySelector('#bigfive-report-meta').textContent.indexOf('测评日期') !== -1);
    w.close && w.close();
  }

  // ---- scoring incl. reverse items ----
  {
    const { w } = loadSPA();
    await ready(w);
    const b = w.__bigfive;
    b.setAnswers(Array(50).fill(3));
    let s = b.scores();
    check('all 3 -> every dim 50', Object.values(s).every(v => v === 50));

    const crafted = b.QUESTIONS.map(q => {
      if (q.dim === 'openness') return q.rev ? 1 : 5;
      return 3;
    });
    b.setAnswers(crafted);
    s = b.scores();
    check('openness positive/rev crafted -> 100', s.openness === 100);
    check('other dims stay 50', s.conscientiousness === 50 && s.extraversion === 50 && s.agreeableness === 50 && s.neuroticism === 50);

    const craftedLow = b.QUESTIONS.map(q => {
      if (q.dim === 'openness') return q.rev ? 5 : 1;
      return 3;
    });
    b.setAnswers(craftedLow);
    s = b.scores();
    check('openness reversed crafting -> 0', s.openness === 0);

    const highN = b.QUESTIONS.map(q => (q.dim === 'neuroticism' ? (q.rev ? 1 : 5) : 3));
    b.setAnswers(highN);
    b.renderReport();
    check('neuroticism high note in portrait', w.document.querySelector('#bigfive-summary').textContent.indexOf('敏感度偏高') !== -1);
    w.close && w.close();
  }

  // ---- resume ----
  {
    const fake = JSON.stringify({ answers: Array(50).fill(3), current: 7 });
    const { w } = loadSPA({}, { 'chococake-bigfive-v1': fake });
    await ready(w);
    w.__router.show('bigfive');
    check('resume: start button text', w.document.querySelector('#bigfive-start').textContent.indexOf('继续上次测评') !== -1);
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
