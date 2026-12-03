(() => {
  'use strict';
  const screen = document.getElementById('welcome-screen');
  if (!screen) return;

  const home = !location.hash || location.hash === '#/home';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let seen = false;
  try { seen = sessionStorage.getItem('cc-welcomed') === '1'; } catch (_) { seen = true; }
  const replay = new URLSearchParams(location.search).has('welcome');
  if (!home || reduced || (seen && !replay)) return;

  screen.hidden = false;
  document.body.classList.add('welcome-open');
  const background = [...document.body.children].filter(el => el !== screen && el.tagName !== 'SCRIPT');
  background.forEach(el => { el.inert = true; });
  screen.tabIndex = -1;
  screen.focus({ preventScroll: true });
  let timer = setTimeout(close, 2150);

  function close() {
    if (screen.hidden) return;
    clearTimeout(timer);
    try { sessionStorage.setItem('cc-welcomed', '1'); } catch (_) { /* Keep the page usable. */ }
    screen.classList.add('welcome-exit');
    document.body.classList.remove('welcome-open');
    const finish = () => {
      screen.hidden = true;
      background.forEach(el => { el.inert = false; });
      document.getElementById('hero-title')?.focus({ preventScroll: true });
    };
    setTimeout(finish, 850);
  }

  screen.addEventListener('pointerdown', event => event.stopPropagation());
  screen.addEventListener('touchstart', event => event.stopPropagation(), { passive: true });
  screen.addEventListener('keydown', event => {
    event.stopPropagation();
    if (event.key === 'Escape' || event.key === 'Enter') close();
  });
  window.addEventListener('hashchange', close, { once: true });
})();
