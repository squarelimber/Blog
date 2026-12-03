(() => {
  'use strict';

  const media = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => !!(media && media.matches);
  const revealTargets = '.note-card, .link-grid a, .project-list a, .archive-entry, .guestbook-card';

  // Only prepare elements below the viewport. Content is visible by default if JS fails.
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('motion-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -5% 0px', threshold: 0 });

    function prepare(view) {
      if (reduced() || !view) return;
      view.querySelectorAll(revealTargets).forEach(el => {
        if (el.classList.contains('motion-ready') || !el.getClientRects().length) return;
        const rect = el.getBoundingClientRect();
        if (rect.top < window.innerHeight) return;
        el.classList.add('motion-ready');
        observer.observe(el);
      });
    }

    const currentView = () => document.querySelector('.view:not([hidden])');
    prepare(currentView());
    document.addEventListener('viewchange', () => requestAnimationFrame(() => prepare(currentView())));
    if (media && media.addEventListener) media.addEventListener('change', event => {
      if (event.matches) {
        document.querySelectorAll('.motion-ready').forEach(el => {
          el.classList.add('motion-visible');
          observer.unobserve(el);
        });
      } else prepare(currentView());
    });
  }

  // A local light follows the pointer only on devices that can hover.
  const hover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)');
  if (hover && hover.matches) {
    document.querySelectorAll('.note-card').forEach(card => {
      card.addEventListener('pointermove', event => {
        if (reduced()) return;
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--light-x', `${event.clientX - rect.left}px`);
        card.style.setProperty('--light-y', `${event.clientY - rect.top}px`);
      }, { passive: true });
    });
  }
})();
