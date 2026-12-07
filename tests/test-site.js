const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const BLOG = path.join(__dirname, '..');
const vc = new VirtualConsole();
const jsErrors = [];
vc.on('jsdomError', e => jsErrors.push('jsdomError: ' + e.message));
vc.on('error', (...a) => jsErrors.push('console.error: ' + a.join(' ')));

function loadSPA(cfgOverrides) {
  let html = fs.readFileSync(path.join(BLOG, 'index.html'), 'utf8')
    .replace(/<script src="music\.config\.js" defer><\/script>/g, '')
    .replace(/<script src="router\.js" defer><\/script>/g, '')
    .replace(/<script src="strengths\.js" defer><\/script>/g, '')
    .replace(/<script src="guestbook\.js" defer><\/script>/g, '')
    .replace(/<script src="site\.js" defer><\/script>/g, '');
  const cfg = Object.assign({ username: '', password: '', base: '/music', pollInterval: 30000, fallback: { title: 'Demo', artist: 'PD', src: '/assets/music/demo.mp3', cover: '' } }, cfgOverrides || {});
  const files = ['music.config.js', 'router.js', 'strengths.js', 'guestbook.js', 'site.js', 'article.js'];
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
      w.fetch = async (url, opts) => {
        const u = new w.URL(url, 'http://localhost');
        if (u.pathname === '/api/messages') {
          if (opts && opts.method === 'POST') return { ok: true, status: 201, json: async () => ({ ok: true, id: 'mock-1', created_at: new Date().toISOString() }) };
          return { ok: true, status: 200, json: async () => ({ ok: true, messages: [
            { id: 'm2', name: '小圆', message: '第二条留言', created_at: '2026-08-17T10:00:00.000Z' },
            { id: 'm1', name: '匿名', message: '第一条留言 <b>test</b>', created_at: '2026-08-16T09:00:00.000Z' }
          ] }) };
        }
        const ep = u.pathname.split('/rest/')[1];
        if (ep === 'getNowPlaying') return { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok', version: '1.16.1', nowPlaying: [] } }) };
        if (ep === 'getRandomSongs') return { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok', randomSongs: { song: [{ id: 's1', title: 'Test Song', artist: 'Test Artist', coverArt: 'c1' }] } } }) };
        return { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok' } }) };
      };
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

  {
    const { w } = loadSPA({ username: 'u', password: 'p' });
    await ready(w);
    await tick(20);
    const doc = w.document;
    const playerEl = doc.querySelector('#site-player');
    const audioEl = doc.querySelector('#player-audio');

    check('md5("abc")', w.__siteMd5('abc') === '900150983cd24fb0d6963f7d28e17f72');
    check('site-rail injected', !!doc.querySelector('.site-rail'));
    check('player injected', !!doc.querySelector('#site-player'));
    check('header clock rendered', /^\d{2}:\d{2}$/.test(doc.querySelector('#header-clock').textContent));
    check('home: no decrail (rail empty)', !doc.querySelector('.site-decrail'));
    check('home view visible initially', !doc.querySelector('#view-home').hidden);
    check('other views hidden initially', doc.querySelector('#view-projects').hidden && doc.querySelector('#view-strengths').hidden && doc.querySelector('#view-post').hidden);
    check('archive video iframes unloaded on home (no autoplay)', !doc.querySelector('#autochess iframe').hasAttribute('src'));
    check('favicon link present and file exists', !!doc.querySelector('link[rel="icon"][href="favicon.svg"]') && fs.existsSync(path.join(BLOG, 'favicon.svg')));
    check('all archive images have loading=lazy', Array.from(doc.querySelectorAll('#view-projects img')).every(img => img.getAttribute('loading') === 'lazy'));
    check('home guestbook hides empty state when messages exist', !doc.querySelector('#view-home #home-guestbook-empty') && doc.querySelectorAll('#home-guestbook-list .guestbook-card').length === 2);
    check('status has <p>', !!doc.querySelector('.status p'));

    // idle player state
    check('player idle label', doc.querySelector('.player-title').textContent === '暂无播放');
    check('player visible when online', !doc.querySelector('#site-player').hidden);

    // player collapse & expand
    doc.querySelector('#player-collapse').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    check('player collapses on collapse click', doc.querySelector('#site-player').classList.contains('is-collapsed'));
    doc.querySelector('#player-disc').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    check('player expands on disc click when collapsed', !doc.querySelector('#site-player').classList.contains('is-collapsed'));

    // play -> random song
    doc.querySelector('#player-play').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    await tick(30);
    check('play -> random song title', doc.querySelector('.player-title').textContent === 'Test Song');

    // --- router navigation ---
    w.__router.show('projects');
    check('projects view visible', !doc.querySelector('#view-projects').hidden);
    check('home hidden after nav', doc.querySelector('#view-home').hidden);
    check('active nav highlights projects', doc.querySelector('nav a[href="#/projects"]').getAttribute('aria-current') === 'page');
    const biliSrc = doc.querySelector('#autochess iframe').getAttribute('src') || '';
    check('bilibili iframe loads on projects with autoplay=0', biliSrc.indexOf('player.bilibili.com') !== -1 && biliSrc.indexOf('autoplay=0') !== -1);
    check('decrail label ARCHIVE', doc.querySelector('.site-decrail span').textContent === 'ARCHIVE');
    check('title updated', doc.title.indexOf('归档') !== -1);
    check('player element persists across views', doc.querySelector('#site-player') === playerEl);
    check('audio src unchanged across views', doc.querySelector('#player-audio').src === audioEl.src);

    w.__router.show('tech');
    check('post view visible', !doc.querySelector('#view-post').hidden);
    check('decrail label TECH NOTE', doc.querySelector('.site-decrail span').textContent === 'TECH NOTE');

    w.__router.show('asset');
    check('asset view visible', !doc.querySelector('#view-asset').hidden);
    check('asset article title', doc.querySelector('#view-asset h1').textContent.indexOf('资产追踪') !== -1);
    check('asset title updated', doc.title.indexOf('资产追踪') !== -1);
    check('asset decrail label', doc.querySelector('.site-decrail span').textContent === 'PROJECT NOTE');
    check('home note-card links to asset', doc.querySelector('a[href="#/asset"]') !== null);

    w.__router.show('qwen');
    check('qwen view visible', !doc.querySelector('#view-qwen').hidden);
    check('qwen article title', doc.querySelector('#view-qwen h1').textContent.indexOf('Qwen3.8-27B') !== -1);
    check('qwen title updated', doc.title.indexOf('Qwen3.8-27B') !== -1);
    check('qwen decrail label', doc.querySelector('.site-decrail span').textContent === 'TECH NOTE');
    check('home note-card links to qwen', doc.querySelector('a[href="#/qwen"]') !== null);
    // clicking footer back-to-top on sub-view should NOT kick user back to home
    const footerTopEv = new w.MouseEvent('click', { bubbles: true, cancelable: true });
    doc.querySelector('footer a[href="#top"]').dispatchEvent(footerTopEv);
    check('footer back-to-top prevents hash jump on sub-view', footerTopEv.defaultPrevented && !doc.querySelector('#view-qwen').hidden);
    check('article return link targets #notes', doc.querySelector('#view-qwen .post-footer a[href="#notes"]') !== null);
    check('active nav highlights #notes on article', doc.querySelector('nav a[href="#notes"]').getAttribute('aria-current') === 'page');
    check('article TOC inserts space between index and title', /^01\s+\S/.test(doc.querySelector('#view-qwen .post-toc ol li a').textContent));

    w.__router.show('ytdlp');
    check('ytdlp view visible', !doc.querySelector('#view-ytdlp').hidden);
    check('ytdlp article title', doc.querySelector('#view-ytdlp h1').textContent.indexOf('yt-dlp') !== -1);
    check('ytdlp title updated', doc.title.indexOf('yt-dlp') !== -1);
    check('ytdlp decrail label', doc.querySelector('.site-decrail span').textContent === 'TECH NOTE');
    check('ytdlp links to sync project', doc.querySelector('#view-ytdlp a[href="https://github.com/squarelimber/netease-navidrome-sync"]') !== null);
    check('home note-card links to ytdlp', doc.querySelector('a[href="#/ytdlp"]') !== null);

    w.__router.show('guestbook');
    check('guestbook view visible', !doc.querySelector('#view-guestbook').hidden);
    check('guestbook title updated', doc.title.indexOf('留言板') !== -1);
    check('guestbook decrail label', doc.querySelector('.site-decrail span').textContent === 'GUESTBOOK');
    await tick(30);
    check('guestbook: two messages rendered', doc.querySelectorAll('#guestbook-list .guestbook-card').length === 2);
    check('guestbook: total count', doc.querySelector('#guestbook-total').textContent === '2');
    check('guestbook: newest first', doc.querySelector('#guestbook-list .guestbook-card .guestbook-card-body').textContent === '第二条留言');
    check('guestbook: html escaped', doc.querySelector('#view-guestbook b') === null && doc.querySelector('#guestbook-list').textContent.indexOf('<b>test</b>') !== -1);
    check('guestbook: name rendered', doc.querySelector('#guestbook-list .guestbook-card strong').textContent === '小圆');

    doc.querySelector('#guestbook-name').value = 'ChocoCake';
    doc.querySelector('#guestbook-message').value = '测试留言';
    doc.querySelector('#guestbook-form').dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
    await tick(40);
    check('guestbook: submit success status', doc.querySelector('#guestbook-status').textContent.indexOf('留言已留下') !== -1);
    check('guestbook: form reset after submit', doc.querySelector('#guestbook-message').value === '' && doc.querySelector('#guestbook-count').textContent === '0 / 500');

    w.__router.show('home');
    check('home visible after return', !doc.querySelector('#view-home').hidden);
    check('active nav cleared on home', doc.querySelectorAll('nav a[aria-current="page"]').length === 0);
    check('archive video iframe unloaded after leaving projects', !doc.querySelector('#autochess iframe').hasAttribute('src'));
    check('decrail removed on home', !doc.querySelector('.site-decrail'));

    // route-based lazy module loading (score.js is not preloaded in test-site.js)
    w.__router.show('score');
    check('lazy route injects score.js script tag on demand', !!doc.querySelector('script[data-route-module="score"]'));
    check('active nav highlights score', doc.querySelector('nav a[href="#/score"]').getAttribute('aria-current') === 'page');
    w.__router.show('home');

    // hash navigation path
    w.location.hash = '#/projects';
    w.dispatchEvent(new w.Event('hashchange'));
    check('hashchange -> projects visible', !doc.querySelector('#view-projects').hidden);
    check('hashchange -> decrail ARCHIVE', doc.querySelector('.site-decrail span').textContent === 'ARCHIVE');

    w.close && w.close();
  }

  // mirror + offline + fallback scenarios
  {
    const { w } = loadSPA({ username: 'u', password: 'p' });
    await ready(w);
    await tick(20);
    w.fetch = async (url) => {
      const ep = new w.URL(url, 'http://localhost').pathname.split('/rest/')[1];
      if (ep === 'getNowPlaying') return { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok', nowPlaying: [{ id: 'x1', title: 'Live Track', artist: 'Some Artist', coverArt: 'c9' }] } }) };
      return w.fetchOrig(url);
    };
    w.fetchOrig = async (url) => ({ ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok' } }) });
    await w.__sitePoll();
    await tick(20);
    check('mirror: shows now-playing title', w.document.querySelector('.player-title').textContent === 'Live Track');
    check('mirror: stream src has id=x1', w.document.querySelector('#player-audio').src.indexOf('id=x1') !== -1);

    w.close && w.close();
  }
  {
    const { w } = loadSPA({ username: 'u', password: 'p' });
    await ready(w);
    await tick(20);
    w.fetch = async () => { throw new Error('network down'); };
    await w.__sitePoll();
    await tick(20);
    check('offline: falls back to demo', w.document.querySelector('.player-title').textContent === 'Demo');
    check('offline: player visible with fallback', !w.document.querySelector('#site-player').hidden);
    w.close && w.close();
  }
  {
    const { w } = loadSPA({ username: 'u', password: 'p', fallback: null });
    await ready(w);
    await tick(20);
    w.fetch = async () => { throw new Error('network down'); };
    await w.__sitePoll();
    await tick(20);
    check('offline-no-fallback: player stays hidden', !!w.document.querySelector('#site-player').hidden);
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
