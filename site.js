(() => {
  'use strict';
  const cfg = window.MUSIC_CONFIG || {};
  const BASE = cfg.base || '/music';
  const POLL = Math.max(Number(cfg.pollInterval) || 30000, 5000);
  const FALLBACK = cfg.fallback || null;

  /* ---------------- MD5 (Subsonic token auth) ---------------- */
  function md5(bytes) {
    const rotl = (x, c) => (x << c) | (x >>> (32 - c));
    const add = (a, b) => (a + b) & 0xffffffff;
    const n = bytes.length;
    const bitLen = n * 8;
    const paddedLen = (((n + 8) >> 6) + 1) << 6;
    const buf = new ArrayBuffer(paddedLen);
    const data = new Uint8Array(buf);
    data.set(bytes);
    data[n] = 0x80;
    const dv = new DataView(buf);
    dv.setUint32(paddedLen - 8, bitLen >>> 0, true);
    dv.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000) >>> 0, true);
    const K = [0xd76aa478,0xe8c7b756,0x242070db,0xc1bdceee,0xf57c0faf,0x4787c62a,0xa8304613,0xfd469501,0x698098d8,0x8b44f7af,0xffff5bb1,0x895cd7be,0x6b901122,0xfd987193,0xa679438e,0x49b40821,0xf61e2562,0xc040b340,0x265e5a51,0xe9b6c7aa,0xd62f105d,0x02441453,0xd8a1e681,0xe7d3fbc8,0x21e1cde6,0xc33707d6,0xf4d50d87,0x455a14ed,0xa9e3e905,0xfcefa3f8,0x676f02d9,0x8d2a4c8a,0xfffa3942,0x8771f681,0x6d9d6122,0xfde5380c,0xa4beea44,0x4bdecfa9,0xf6bb4b60,0xbebfbc70,0x289b7ec6,0xeaa127fa,0xd4ef3085,0x04881d05,0xd9d4d039,0xe6db99e5,0x1fa27cf8,0xc4ac5665,0xf4292244,0x432aff97,0xab9423a7,0xfc93a039,0x655b59c3,0x8f0ccc92,0xffeff47d,0x85845dd1,0x6fa87e4f,0xfe2ce6e0,0xa3014314,0x4e0811a1,0xf7537e82,0xbd3af235,0x2ad7d2bb,0xeb86d391];
    const S = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (let off = 0; off < paddedLen; off += 64) {
      const M = [];
      for (let j = 0; j < 16; j++) M[j] = dv.getUint32(off + j * 4, true);
      let A = a0, B = b0, C = c0, D = d0;
      for (let j = 0; j < 64; j++) {
        let F, g;
        if (j < 16) { F = (B & C) | (~B & D); g = j; }
        else if (j < 32) { F = (D & B) | (~D & C); g = (5 * j + 1) % 16; }
        else if (j < 48) { F = B ^ C ^ D; g = (3 * j + 5) % 16; }
        else { F = C ^ (B | ~D); g = (7 * j) % 16; }
        F = add(add(F, A), add(K[j], M[g]));
        A = D; D = C; C = B; B = add(B, rotl(F, S[j]));
      }
      a0 = add(a0, A); b0 = add(b0, B); c0 = add(c0, C); d0 = add(d0, D);
    }
    const hex = x => {
      let out = '';
      for (let i = 0; i < 4; i++) out += ((x >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
      return out;
    };
    return hex(a0) + hex(b0) + hex(c0) + hex(d0);
  }
  window.__siteMd5 = s => md5(new TextEncoder().encode(String(s)));

  /* ---------------- Navidrome Subsonic API ---------------- */
  function authParams(extra) {
    const salt = (Math.random().toString(36).slice(2) || 'x') + Date.now().toString(36);
    const p = {
      u: cfg.username || '',
      t: md5(new TextEncoder().encode((cfg.password || '') + salt)),
      s: salt,
      v: '1.16.1',
      c: 'chococake-blog'
    };
    return Object.assign(p, extra || {});
  }
  function api(endpoint, params) {
    const q = new URLSearchParams(authParams(Object.assign({ f: 'json' }, params || {})));
    return fetch(BASE + '/rest/' + endpoint + '?' + q.toString())
      .then(r => r.json())
      .then(j => (j && j['subsonic-response']) || null);
  }
  const streamUrl = id => BASE + '/rest/stream?' + new URLSearchParams(authParams({ id })).toString();
  const coverUrl = id => BASE + '/rest/getCoverArt?' + new URLSearchParams(authParams({ id, size: 300 })).toString();

  function firstEntry(np) {
    if (Array.isArray(np)) return np[0];
    if (np && typeof np === 'object') {
      if (Array.isArray(np.entry)) return np.entry[0];
      if (Array.isArray(np.nowPlayingEntry)) return np.nowPlayingEntry[0];
      if (np.id) return np;
    }
    return undefined;
  }
  function firstSong(res) {
    const list = (res && res.randomSongs && res.randomSongs.song) || (res && res.songs);
    return (Array.isArray(list) && list[0]) || undefined;
  }

  /* ---------------- Side rails ---------------- */
  function setDecrail(label) {
    let decrail = document.querySelector('.site-decrail');
    if (!label) {
      if (decrail) { decrail.remove(); }
      return;
    }
    if (!decrail) {
      decrail = document.createElement('div');
      decrail.className = 'site-decrail';
      decrail.setAttribute('aria-hidden', 'true');
      decrail.innerHTML = '<span></span>';
      document.body.appendChild(decrail);
    }
    decrail.querySelector('span').textContent = label;
  }
  function mountRails() {
    const railLabel = () => (document.body && document.body.dataset && document.body.dataset.rail) || '';
    setDecrail(railLabel());
    document.addEventListener('viewchange', () => setDecrail(railLabel()));
    if (!document.querySelector('.site-rail')) {
      const rail = document.createElement('div');
      rail.className = 'site-rail';
      rail.innerHTML = '<div class="rail-progress"><b></b></div>'
        + '<button type="button" class="rail-top" aria-label="回到顶部">↑</button>'
        + '<div class="rail-links">'
        + '<a href="https://github.com/squarelimber" target="_blank" rel="noreferrer" aria-label="GitHub">GH</a>'
        + '<a href="https://music.chococake.top" target="_blank" rel="noreferrer" aria-label="音乐库">♪</a>'
        + '<a href="#/tests" aria-label="测评">✦</a>'
        + '</div>';
      document.body.appendChild(rail);
      rail.querySelector('.rail-top').addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      document.querySelectorAll('footer a[href="#top"]').forEach(link => {
        link.addEventListener('click', e => {
          e.preventDefault();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
      });
      const bar = rail.querySelector('.rail-progress b');
      const onScroll = () => {
        const h = document.documentElement;
        const max = h.scrollHeight - h.clientHeight;
        const pct = max > 0 ? Math.min(100, Math.max(0, (h.scrollTop / max) * 100)) : 0;
        bar.style.height = pct + '%';
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }
  }

  /* ---------------- Floating player ---------------- */
  function mountPlayer() {
    const wrap = document.createElement('div');
    wrap.className = 'floating-player';
    wrap.id = 'site-player';
    wrap.hidden = true;
    wrap.innerHTML = ''
      + '<button type="button" class="player-disc" id="player-disc" aria-label="播放/暂停"></button>'
      + '<div class="player-meta"><p class="player-title"></p><p class="player-artist"></p></div>'
      + '<div class="player-actions">'
      + '<button type="button" class="player-btn" id="player-play" aria-label="播放/暂停">▶</button>'
      + '<button type="button" class="player-btn" id="player-next" aria-label="下一首">⏭</button>'
      + '<button type="button" class="player-btn" id="player-collapse" aria-label="收起播放器" title="收起播放器">−</button>'
      + '</div>'
      + '<audio id="player-audio" preload="none"></audio>';
    document.body.appendChild(wrap);

    const disc = wrap.querySelector('#player-disc');
    const titleEl = wrap.querySelector('.player-title');
    const artistEl = wrap.querySelector('.player-artist');
    const playBtn = wrap.querySelector('#player-play');
    const nextBtn = wrap.querySelector('#player-next');
    const collapseBtn = wrap.querySelector('#player-collapse');
    const audio = wrap.querySelector('#player-audio');

    function setCollapsed(v) {
      wrap.classList.toggle('is-collapsed', !!v);
      disc.setAttribute('aria-label', v ? '展开播放器' : '播放/暂停');
      disc.setAttribute('title', v ? '展开播放器' : '播放/暂停');
      try { sessionStorage.setItem('cc-player-collapsed', v ? '1' : '0'); } catch (_) {}
    }
    try {
      if (sessionStorage.getItem('cc-player-collapsed') === '1') setCollapsed(true);
    } catch (_) {}
    if (collapseBtn) collapseBtn.addEventListener('click', () => setCollapsed(true));

    let mode = 'off';
    let started = false;
    let net = true;
    let lastId = null;
    let polling = false;

    function isPlaying() { return !!audio.src && !audio.paused && !audio.ended; }

    function render() {
      const playing = isPlaying();
      disc.classList.toggle('spin', playing);
      playBtn.textContent = playing ? '❚❚' : '▶';
      playBtn.setAttribute('aria-label', playing ? '暂停' : '播放');
      syncStatus();
    }
    function syncStatus() {
      const p = document.querySelector('.status p');
      if (!p) return;
      p.textContent = isPlaying() && titleEl.textContent ? '正在播放：' + titleEl.textContent : '正在听歌，也在慢慢搭建我的数字小屋。';
    }
    function setTrack(data, opts) {
      lastId = data.id || null;
      titleEl.textContent = data.title || '—';
      artistEl.textContent = data.artist || '';
      if (data.cover) {
        disc.style.backgroundImage = 'url("' + data.cover + '")';
        disc.classList.add('cover');
      } else {
        disc.style.backgroundImage = '';
        disc.classList.remove('cover');
      }
      audio.src = data.src || data.stream || '';
      audio.dispatchEvent(new CustomEvent('trackchange'));
      if (opts && opts.play) {
        const pr = audio.play();
        if (pr && pr.then) pr.then(render).catch(render);
      }
      render();
    }
    let autoplayArmed = false;
    function onFirstInteraction() {
      disarmAutoplay();
      if (audio.src) {
        const pr = audio.play();
        if (pr && pr.then) pr.then(render).catch(() => {});
      }
    }
    function disarmAutoplay() {
      if (!autoplayArmed) return;
      autoplayArmed = false;
      ['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.removeEventListener(ev, onFirstInteraction));
    }
    function tryAutoplay() {
      if (!audio.src) return;
      const pr = audio.play();
      if (pr && pr.then) {
        pr.then(render).catch(() => {
          if (!autoplayArmed) {
            autoplayArmed = true;
            ['pointerdown', 'keydown', 'touchstart'].forEach(ev => document.addEventListener(ev, onFirstInteraction));
          }
        });
      }
    }
    function playRandom() {
      api('getRandomSongs', { size: 1 })
        .then(res => {
          if (!res || res.status !== 'ok') throw new Error('getRandomSongs failed');
          const song = firstSong(res);
          if (!song) throw new Error('empty library');
          mode = 'manual';
          started = true;
          setTrack({
            id: song.id,
            title: song.title,
            artist: song.artist,
            cover: song.coverArt ? coverUrl(song.coverArt) : '',
            stream: streamUrl(song.id)
          }, { play: true });
        })
        .catch(err => {
          console.warn('[player] playRandom:', err);
          if (FALLBACK) playFallback();
        });
    }
    function playFallback() {
      mode = 'manual';
      started = true;
      setTrack({
        id: null,
        title: FALLBACK.title || 'Demo',
        artist: FALLBACK.artist || '',
        cover: FALLBACK.cover || '',
        src: FALLBACK.src || ''
      }, { play: true });
    }
    function next() {
      if (net) playRandom();
      else if (FALLBACK) playFallback();
    }
    function toggle() {
      started = true;
      disarmAutoplay();
      if (!audio.src) {
        if (net) playRandom();
        else if (FALLBACK) playFallback();
        return;
      }
      if (audio.paused) {
        const pr = audio.play();
        if (pr && pr.then) pr.then(render).catch(render);
      } else {
        audio.pause();
      }
      render();
    }

    disc.addEventListener('click', () => {
      if (wrap.classList.contains('is-collapsed')) { setCollapsed(false); return; }
      toggle();
    });
    playBtn.addEventListener('click', toggle);
    nextBtn.addEventListener('click', next);
    audio.addEventListener('play', render);
    audio.addEventListener('pause', render);
    audio.addEventListener('ended', () => { if (net) playRandom(); else if (FALLBACK) playFallback(); });
    audio.addEventListener('error', () => { console.warn('[player] audio error'); });

    mountVisualizer(wrap, audio);

    function poll() {
      if (polling) return Promise.resolve();
      polling = true;
      return api('getNowPlaying')
        .then(res => {
          polling = false;
          if (!res || res.status !== 'ok') throw new Error('getNowPlaying failed');
          net = true;
          const cur = firstEntry(res.nowPlaying || res.nowPlayingEntry);
          if (started) return;
          if (cur && cur.id && cur.id !== lastId) {
            mode = 'mirror';
            setTrack({
              id: cur.id,
              title: cur.title,
              artist: cur.artist,
              cover: cur.coverArt ? coverUrl(cur.coverArt) : '',
              stream: streamUrl(cur.id)
            });
            wrap.hidden = false;
            tryAutoplay();
          } else if (!cur && !audio.src) {
            titleEl.textContent = '暂无播放';
            artistEl.textContent = '随机来一首';
            mode = 'off';
            wrap.hidden = false;
          }
        })
        .catch(() => {
          polling = false;
          net = false;
          if (isPlaying()) return;
          if (FALLBACK) {
            setTrack({
              id: null,
              title: FALLBACK.title || 'Demo',
              artist: FALLBACK.artist || '',
              cover: FALLBACK.cover || '',
              src: FALLBACK.src || ''
            });
            wrap.hidden = false;
            tryAutoplay();
          } else {
            wrap.hidden = true;
          }
        });
    }
    if (!cfg.username) {
      console.info('[player] Navidrome 未配置（music.config.js），使用 fallback 曲目。');
    }
    window.__sitePoll = poll;
    poll();
    window.setInterval(poll, POLL);
  }

  /* ---------------- Hero vinyl sync ---------------- */
  function mountHeroSync() {
    const disc = document.getElementById('hero-disc');
    const label = document.getElementById('hero-vinyl-label');
    const lines = document.querySelectorAll('.readout-line');
    const titleLine = lines && lines[1] ? lines[1] : null;
    const eq = document.getElementById('hero-eq');
    if (!disc && !titleLine) return;
    function sync() {
      const audio = document.getElementById('player-audio');
      const pTitle = document.querySelector('.player-title');
      const pArtist = document.querySelector('.player-artist');
      const pDisc = document.getElementById('player-disc');
      const playing = !!(audio && audio.src && !audio.paused && !audio.ended);
      if (disc) disc.classList.toggle('paused', !playing);
      if (eq) eq.classList.toggle('live', playing);
      if (titleLine) titleLine.textContent = (pTitle && pTitle.textContent && pTitle.textContent !== '暂无播放')
        ? (pArtist && pArtist.textContent ? pTitle.textContent + ' — ' + pArtist.textContent : pTitle.textContent)
        : '— 等待第一首歌 —';
      if (label) {
        if (pDisc && pDisc.classList.contains('cover') && pDisc.style.backgroundImage) {
          label.style.backgroundImage = pDisc.style.backgroundImage;
          label.classList.add('cover');
        } else {
          label.style.backgroundImage = '';
          label.classList.remove('cover');
        }
      }
    }
    const audio = document.getElementById('player-audio');
    if (audio) {
      audio.addEventListener('play', sync);
      audio.addEventListener('pause', sync);
      audio.addEventListener('ended', sync);
      audio.addEventListener('trackchange', sync);
    }
    document.addEventListener('viewchange', sync);
    sync();
  }

  /* ---------------- Theme ---------------- */
  function mountTheme() {
    const KEY = 'cc-theme';
    const root = document.documentElement;
    const btn = document.getElementById('theme-toggle');
    const meta = document.querySelector('meta[name="theme-color"]');
    function get() { return root.getAttribute('data-theme') === 'light' ? 'light' : 'dark'; }
    function set(t) {
      if (t === 'light') root.setAttribute('data-theme', 'light');
      else root.removeAttribute('data-theme');
      try { localStorage.setItem(KEY, t); } catch (e) {}
      paint();
    }
    function paint() {
      const light = get() === 'light';
      if (btn) {
        btn.textContent = light ? '☀' : '☾';
        btn.setAttribute('aria-label', light ? '切换到暗色主题' : '切换到亮色主题');
      }
      if (meta) meta.setAttribute('content', light ? '#f5f0e8' : '#0b0a09');
    }
    if (btn) btn.addEventListener('click', () => set(get() === 'light' ? 'dark' : 'light'));
    paint();
    window.__siteTheme = { get, set };
  }

  /* ---------------- Audio visualizer ---------------- */
  function mountVisualizer(wrap, audio) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const disc = wrap.querySelector('#player-disc');
    if (!disc) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'player-viz';
    canvas.setAttribute('aria-hidden', 'true');
    wrap.appendChild(canvas);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = 128 * dpr;
    canvas.height = 128 * dpr;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) { canvas.remove(); return; }
    ctx2d.scale(dpr, dpr);
    function place() {
      const wr = wrap.getBoundingClientRect();
      const dr = disc.getBoundingClientRect();
      canvas.style.left = (dr.left - wr.left + dr.width / 2 - 64) + 'px';
      canvas.style.top = (dr.top - wr.top + dr.height / 2 - 64) + 'px';
    }
    place();
    window.addEventListener('resize', place, { passive: true });
    if ('ResizeObserver' in window) new ResizeObserver(place).observe(wrap);
    let actx = null, analyser = null, data = null, raf = 0;
    const BARS = 48;
    function ensure() {
      if (actx) {
        if (actx.state === 'suspended') actx.resume().catch(() => {});
        return;
      }
      try {
        actx = new AC();
        const src = actx.createMediaElementSource(audio);
        analyser = actx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.75;
        src.connect(analyser);
        analyser.connect(actx.destination);
        data = new Uint8Array(analyser.frequencyBinCount);
      } catch (e) {
        console.warn('[viz] AudioContext unavailable:', e);
      }
    }
    function draw() {
      raf = 0;
      if (!analyser || audio.paused || audio.ended) return;
      analyser.getByteFrequencyData(data);
      const cx = 64, cy = 64, r0 = 27;
      ctx2d.clearRect(0, 0, 128, 128);
      const dark = document.documentElement.getAttribute('data-theme') !== 'light';
      const base = dark ? 'rgba(232,161,92,' : 'rgba(150,95,50,';
      for (let i = 0; i < BARS; i++) {
        const v = data[Math.floor(i * data.length / BARS)] / 255;
        const len = 2 + v * 16;
        const a = (i / BARS) * Math.PI * 2 - Math.PI / 2;
        ctx2d.strokeStyle = base + (0.25 + v * 0.65).toFixed(2) + ')';
        ctx2d.lineWidth = 2;
        ctx2d.lineCap = 'round';
        ctx2d.beginPath();
        ctx2d.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx2d.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len));
        ctx2d.stroke();
      }
      if (!audio.paused && !audio.ended) raf = requestAnimationFrame(draw);
    }
    function kick() { ensure(); place(); if (raf) cancelAnimationFrame(raf); raf = requestAnimationFrame(draw); }
    function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }
    audio.addEventListener('play', kick);
    audio.addEventListener('pause', stop);
    audio.addEventListener('ended', stop);
    window.__siteViz = { ensure, draw, stop };
  }

  /* ---------------- Header clock ---------------- */
  function mountClock() {
    const el = document.getElementById('header-clock');
    if (!el) return;
    function tick() {
      const now = new Date();
      const text = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      if (el.textContent !== text) el.textContent = text;
    }
    tick();
    window.setInterval(tick, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { mountTheme(); mountClock(); mountRails(); mountPlayer(); mountHeroSync(); });
  } else {
    mountTheme();
    mountClock();
    mountRails();
    mountPlayer();
    mountHeroSync();
  }
})();
