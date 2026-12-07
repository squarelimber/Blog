(() => {
  'use strict';

  const posts = document.querySelectorAll('.view > .post');

  posts.forEach(post => {
    const headings = [...post.querySelectorAll('section > h2')];
    if (headings.length > 1) {
      const toc = document.createElement('details');
      toc.className = 'post-toc';
      const summary = document.createElement('summary');
      summary.textContent = '文章目录';
      toc.append(summary);
      const list = document.createElement('ol');
      headings.forEach((heading, index) => {
        heading.id ||= `${post.closest('.view').id}-section-${index + 1}`;
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = `#${heading.id}`;
        const idxEl = heading.querySelector('.post-h-idx');
        const rawText = heading.textContent.trim();
        if (idxEl) {
          const idxText = idxEl.textContent.trim();
          const rest = rawText.startsWith(idxText) ? rawText.slice(idxText.length).trim() : rawText;
          link.textContent = rest ? `${idxText} ${rest}` : rawText;
        } else {
          link.textContent = rawText;
        }
        link.addEventListener('click', event => {
          event.preventDefault();
          heading.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
          toc.open = false;
        });
        item.append(link);
        list.append(item);
      });
      toc.append(list);
      post.querySelector('.post-header').after(toc);

      if ('IntersectionObserver' in window) {
        const links = [...list.querySelectorAll('a')];
        const observer = new IntersectionObserver(entries => {
          entries.forEach(entry => {
            if (entry.isIntersecting) {
              links.forEach(link => link.removeAttribute('aria-current'));
              links[headings.indexOf(entry.target)]?.setAttribute('aria-current', 'location');
            }
          });
        }, { rootMargin: '-20% 0px -65% 0px' });
        headings.forEach(heading => observer.observe(heading));
      }
    }

    post.querySelectorAll('pre').forEach(pre => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'code-copy';
      button.textContent = '复制代码';
      button.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(pre.querySelector('code')?.innerText || pre.innerText);
          button.textContent = '已复制';
          setTimeout(() => { button.textContent = '复制代码'; }, 1800);
        } catch (_) {
          button.textContent = '复制失败';
          setTimeout(() => { button.textContent = '复制代码'; }, 1800);
        }
      });
      pre.append(button);
    });
  });
})();
