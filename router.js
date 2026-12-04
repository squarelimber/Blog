(() => {
  'use strict';
  const ROUTES = {
    home: { view: 'view-home', title: 'ChocoCake · 个人角落', desc: 'ChocoCake 的个人角落，记录音乐、技术与日常。', rail: '' },
    projects: { view: 'view-projects', title: '归档 · ChocoCake', desc: 'ChocoCake 的旧项目与文章归档。', rail: 'ARCHIVE' },
    tests: { view: 'view-tests', title: '自我测评 · ChocoCake', desc: '优势测评、情感依恋测试与大五人格测试。', rail: 'ASSESSMENTS' },
    strengths: { view: 'view-strengths', title: '个人优势画像 · ChocoCake', desc: 'ChocoCake 的个人优势画像测评。', rail: 'STRENGTH PROFILE' },
    emotion: { view: 'view-emotion', title: '情感依恋测试 · ChocoCake', desc: '基于成人依恋理论的依恋类型测试。', rail: 'ATTACHMENT TEST' },
    bigfive: { view: 'view-bigfive', title: '大五人格测试 · ChocoCake', desc: '基于 OCEAN 模型的五维性格画像测试。', rail: 'BIG FIVE' },
    tech: { view: 'view-post', title: '在 Windows 上重置 MySQL root 密码 | ChocoCake', desc: '在 Windows 上使用 --init-file 安全重置 MySQL root 密码。', rail: 'TECH NOTE' },
    welcome: { view: 'view-welcome', title: '欢迎来到我的小角落 | ChocoCake', desc: '这个小站的第一条笔记：一间安静、随时可以回来的房间。', rail: 'FIRST NOTE' },
    asset: { view: 'view-asset', title: '自建一个本地优先的资产追踪 App | ChocoCake', desc: '本地优先的资产追踪 App：Flutter + Drift，数据只在本地。', rail: 'PROJECT NOTE' },
    qwen: { view: 'view-qwen', title: 'Qwen3.8-27B 本地部署与 OpenCode 实战优化 | ChocoCake', desc: '24GB 显存下 llama.cpp、MTP、推理与上下文调优完整记录。', rail: 'TECH NOTE' },
    ytdlp: { view: 'view-ytdlp', title: 'yt-dlp 下载 YouTube 403 踩坑全记录 | ChocoCake', desc: 'YouTube 403 排查：根因是缺少登录 Cookie。', rail: 'TECH NOTE' },
    score: { view: 'view-score', title: '旋律转谱 · ChocoCake', desc: '录音或上传音频，在浏览器本地生成可移调、可试听、可打印的高音五线谱。', rail: 'SCORE STUDIO' },
    guestbook: { view: 'view-guestbook', title: '留言板 · ChocoCake', desc: 'ChocoCake 小站的留言板。', rail: 'GUESTBOOK' }
  };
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
    const route = ROUTES[name] || ROUTES.home;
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
    if (document.body) document.body.dataset.rail = route.rail;
    document.title = route.title;
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.setAttribute('content', route.desc);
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

  window.addEventListener('hashchange', () => {
    const p = parseHash();
    show(p.name, { anchor: p.anchor });
  });

  window.__router = { show, navigate, parseHash, ROUTES };

  const initial = parseHash();
  show(initial.name, { anchor: initial.anchor });
})();
