(() => {
  'use strict';
  const ROUTES = {
    home: { view: 'view-home', title: 'ChocoCake · 个人角落', desc: 'ChocoCake 的个人角落，记录音乐、技术与日常。', rail: '', nav: '' },
    projects: { view: 'view-projects', title: '归档 · ChocoCake', desc: 'ChocoCake 的旧项目与文章归档。', rail: 'ARCHIVE', nav: '#/projects' },
    tests: { view: 'view-tests', title: '自我测评 · ChocoCake', desc: '优势测评、情感依恋测试、大五人格测试与 40 分钟综合认知与智力测评。', rail: 'ASSESSMENTS', nav: '#/tests' },
    strengths: { view: 'view-strengths', title: '个人优势画像 · ChocoCake', desc: 'ChocoCake 的个人优势画像测评。', rail: 'STRENGTH PROFILE', nav: '#/tests' },
    emotion: { view: 'view-emotion', title: '情感依恋测试 · ChocoCake', desc: '基于成人依恋理论的依恋类型测试。', rail: 'ATTACHMENT TEST', nav: '#/tests' },
    bigfive: { view: 'view-bigfive', title: '大五人格测试 · ChocoCake', desc: '基于 OCEAN 模型的五维性格画像测试。', rail: 'BIG FIVE', nav: '#/tests' },
    iq: { view: 'view-iq', title: '综合认知与智力测评 · ChocoCake', desc: '40 分钟 45 题四维客观认知测评（流体图形矩阵、视觉空间、定量数理、形式演绎），含参考智商区间估算与逐题解析。', rail: 'COGNITIVE IQ', nav: '#/tests' },
    tech: { view: 'view-post', title: '在 Windows 上重置 MySQL root 密码 | ChocoCake', desc: '在 Windows 上使用 --init-file 安全重置 MySQL root 密码。', rail: 'TECH NOTE', nav: '#notes' },
    welcome: { view: 'view-welcome', title: '欢迎来到我的小角落 | ChocoCake', desc: '这个小站的第一条笔记：一间安静、随时可以回来的房间。', rail: 'FIRST NOTE', nav: '#notes' },
    asset: { view: 'view-asset', title: '自建一个本地优先的资产追踪 App | ChocoCake', desc: '本地优先的资产追踪 App：Flutter + Drift，数据只在本地。', rail: 'PROJECT NOTE', nav: '#notes' },
    qwen: { view: 'view-qwen', title: 'Qwen3.8-27B 本地部署与 OpenCode 实战优化 | ChocoCake', desc: '24GB 显存下 llama.cpp、MTP、推理与上下文调优完整记录。', rail: 'TECH NOTE', nav: '#notes' },
    ytdlp: { view: 'view-ytdlp', title: 'yt-dlp 下载 YouTube 403 踩坑全记录 | ChocoCake', desc: 'YouTube 403 排查：根因是缺少登录 Cookie。', rail: 'TECH NOTE', nav: '#notes' },
    score: { view: 'view-score', title: '旋律转谱 · ChocoCake', desc: '录音或上传音频，在浏览器本地生成可移调、可试听、可打印的高音五线谱。', rail: 'SCORE STUDIO', nav: '#/score' },
    guestbook: { view: 'view-guestbook', title: '留言板 · ChocoCake', desc: 'ChocoCake 小站的留言板。', rail: 'GUESTBOOK', nav: '#/guestbook' }
  };

  // Heavy feature scripts are loaded on demand when entering their route (keeps homepage lean).
  const LAZY_MODULES = {
    strengths: { global: '__strengths', src: 'strengths.js?v=20261204-1' },
    emotion: { global: '__emotion', src: 'emotion.js?v=20261204-1' },
    bigfive: { global: '__bigfive', src: 'bigfive.js?v=20261204-1' },
    iq: { global: '__iq', src: 'iq.js?v=20261207-3' },
    score: { global: '__score', src: 'score.js?v=20261204-1' }
  };
  const loadingModules = new Set();

  function ensureModule(name, route) {
    const mod = LAZY_MODULES[name];
    if (!mod || window[mod.global] || loadingModules.has(name)) return;
    loadingModules.add(name);
    const s = document.createElement('script');
    s.src = mod.src;
    s.async = true;
    s.dataset.routeModule = name;
    s.addEventListener('load', () => {
      document.dispatchEvent(new CustomEvent('viewchange', { detail: { name: route.view, route } }));
    }, { once: true });
    s.addEventListener('error', () => { loadingModules.delete(name); }, { once: true });
    document.body.appendChild(s);
  }

  const views = Array.from(document.querySelectorAll('.view'));

  function parseHash() {
    const h = window.location.hash || '';
    if (h.indexOf('#/') === 0) {
      const parts = h.slice(2).split('/').filter(Boolean);
      return { name: ROUTES[parts[0]] ? parts[0] : 'home', anchor: parts[1] || null };
    }
    if (h.indexOf('#') === 0) return { name: 'home', anchor: h.slice(1) || null };
    return { name: 'home', anchor: null };
  }

  function show(name, opts) {
    opts = opts || {};
    const routeName = ROUTES[name] ? name : 'home';
    const route = ROUTES[routeName];
    views.forEach(v => {
      const active = v.id === route.view;
      v.hidden = !active;
      v.querySelectorAll('iframe[data-src]').forEach(frame => {
        if (active) {
          if (frame.getAttribute('src') !== frame.dataset.src) frame.setAttribute('src', frame.dataset.src);
        } else if (frame.hasAttribute('src')) {
          frame.removeAttribute('src');
        }
      });
    });
    document.querySelectorAll('.site-header nav a').forEach(a => {
      if (route.nav && a.getAttribute('href') === route.nav) {
        a.setAttribute('aria-current', 'page');
      } else {
        a.removeAttribute('aria-current');
        if (document.activeElement === a && a.blur) a.blur();
      }
    });
    if (document.body) document.body.dataset.rail = route.rail;
    document.title = route.title;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', route.desc);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', route.title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', route.desc);
    ensureModule(routeName, route);
    document.dispatchEvent(new CustomEvent('viewchange', { detail: { name: route.view, route } }));
    if (opts.anchor) {
      const el = document.getElementById(opts.anchor);
      if (el) {
        window.setTimeout(() => { try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { el.scrollIntoView(); } }, 0);
        return;
      }
    }
    window.scrollTo(0, 0);
  }

  function navigate(name) {
    if (parseHash().name === name) { show(name); return; }
    window.location.hash = '/' + name;
  }

  function syncFromHash() {
    const p = parseHash();
    show(p.name, { anchor: p.anchor });
  }
  window.addEventListener('hashchange', syncFromHash);
  window.addEventListener('popstate', syncFromHash);

  window.__router = { show, navigate, parseHash, ROUTES, LAZY_MODULES };

  const initial = parseHash();
  show(initial.name, { anchor: initial.anchor });
})();
