(() => {
  'use strict';
  document.documentElement.classList.add('js');

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = window.matchMedia && window.matchMedia('(pointer: fine)').matches;

  /* ---------------- Scroll reveal ---------------- */
  const REVEAL_SEL = '.hero, .section, .note-card, .link-grid a, .archive-hero, .archive-entry, .project-list a, .post, .guestbook-hero, .assessment-intro, .assessment-test, .assessment-results';

  function markStagger() {
    document.querySelectorAll('.note-grid, .link-grid, .test-cards, .project-list').forEach(grid => {
      Array.from(grid.children).forEach((child, i) => child.style.setProperty('--stagger', (i * 70) + 'ms'));
    });
  }

  let io = null;
  function initReveal() {
    const els = Array.from(document.querySelectorAll(REVEAL_SEL));
    els.forEach(el => el.classList.add('reveal'));
    markStagger();
    if (reduced || !('IntersectionObserver' in window)) {
      els.forEach(el => el.classList.add('in-view'));
      return;
    }
    io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) { en.target.classList.add('in-view'); io.unobserve(en.target); }
      });
    }, { threshold: 0, rootMargin: '0px 0px -6% 0px' });
    els.forEach(el => io.observe(el));
  }

  document.addEventListener('viewchange', () => {
    if (reduced || !io) return;
    const view = document.querySelector('.view:not([hidden])');
    if (!view) return;
    const els = Array.from(view.querySelectorAll('.reveal'));
    els.forEach(el => el.classList.remove('in-view'));
    void view.offsetWidth;
    els.forEach(el => io.observe(el));
  });

  /* ---------------- Card tilt ---------------- */
  function initTilt() {
    if (reduced || !fine) return;
    document.querySelectorAll('.note-card').forEach(card => {
      card.classList.add('tilt');
      card.addEventListener('pointermove', e => {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        card.style.setProperty('--ry', (px * 6).toFixed(2) + 'deg');
        card.style.setProperty('--rx', (-py * 6).toFixed(2) + 'deg');
      });
      card.addEventListener('pointerleave', () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      });
    });
  }

  /* ---------------- Hero fx: particles + typewriter ---------------- */
  function initHero() {
    const hero = document.querySelector('.hero');
    if (!hero) return;

    if (!reduced) {
      const fx = document.createElement('div');
      fx.className = 'hero-fx';
      fx.setAttribute('aria-hidden', 'true');
      const canvas = document.createElement('canvas');
      fx.appendChild(canvas);
      hero.insertBefore(fx, hero.firstChild);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        let W = 0, H = 0, parts = [], raf = 0, running = false;
        function resize() {
          W = hero.clientWidth; H = hero.clientHeight;
          canvas.width = W * dpr; canvas.height = H * dpr;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }
        function seed() {
          const n = Math.min(70, Math.max(24, Math.floor(W / 18)));
          parts = Array.from({ length: n }, () => ({
            x: Math.random() * W,
            y: Math.random() * H,
            r: 0.8 + Math.random() * 1.6,
            vx: (Math.random() - 0.5) * 0.16,
            vy: -0.05 - Math.random() * 0.12,
            a: 0.12 + Math.random() * 0.3,
            ph: Math.random() * Math.PI * 2
          }));
        }
        function tick(t) {
          raf = 0;
          if (!running) return;
          const dark = document.documentElement.getAttribute('data-theme') === 'dark';
          const rgb = dark ? '210,154,104' : '121,81,60';
          ctx.clearRect(0, 0, W, H);
          for (const p of parts) {
            p.x += p.vx; p.y += p.vy;
            if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; }
            if (p.x < -4) p.x = W + 4;
            else if (p.x > W + 4) p.x = -4;
            const tw = p.a * (0.65 + 0.35 * Math.sin(t / 900 + p.ph));
            ctx.fillStyle = 'rgba(' + rgb + ',' + tw.toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
          }
          raf = requestAnimationFrame(tick);
        }
        function start() {
          if (running || !W) return;
          running = true;
          raf = requestAnimationFrame(tick);
        }
        function stop() {
          running = false;
          if (raf) { cancelAnimationFrame(raf); raf = 0; }
        }
        resize();
        seed();
        window.addEventListener('resize', () => { resize(); seed(); }, { passive: true });
        if ('IntersectionObserver' in window) {
          new IntersectionObserver(entries => {
            entries.forEach(en => (en.isIntersecting ? start() : stop()));
          }, { threshold: 0.05 }).observe(hero);
        } else {
          start();
        }
      }
    }

    const h1 = hero.querySelector('h1');
    if (h1 && !reduced) {
      const original = h1.innerHTML;
      const text = h1.textContent.replace(/\s+/g, ' ').trim();
      h1.textContent = '';
      const span = document.createElement('span');
      const caret = document.createElement('span');
      caret.className = 'caret';
      h1.appendChild(span);
      h1.appendChild(caret);
      let i = 0;
      (function type() {
        if (i <= text.length) {
          span.textContent = text.slice(0, i);
          i += 1;
          setTimeout(type, 45);
        } else {
          h1.innerHTML = original;
        }
      })();
    }
  }

  /* ---------------- Question card entrance ---------------- */
  function initQuestionFx() {
    if (reduced || !('MutationObserver' in window)) return;
    const mo = new MutationObserver(muts => {
      muts.forEach(m => {
        const card = m.target.closest ? m.target.closest('.question-card') : null;
        if (!card || card.classList.contains('q-enter')) return;
        card.classList.add('q-enter');
        setTimeout(() => card.classList.remove('q-enter'), 450);
      });
    });
    document.querySelectorAll('.question-card').forEach(c => mo.observe(c, { childList: true, subtree: true, characterData: true }));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { initReveal(); initTilt(); initHero(); initQuestionFx(); });
  } else {
    initReveal();
    initTilt();
    initHero();
    initQuestionFx();
  }
})();
