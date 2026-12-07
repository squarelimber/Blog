(() => {
  'use strict';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dtf = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function fmtDate(iso) {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const p = {};
    dtf.formatToParts(d).forEach(x => { p[x.type] = x.value; });
    return p.year + '.' + p.month + '.' + p.day + ' ' + p.hour + ':' + p.minute;
  }

  function mount(prefix, viewId) {
    const form = document.getElementById(prefix + '-form');
    if (!form) return null;
    const nameEl = document.getElementById(prefix + '-name');
    const msgEl = document.getElementById(prefix + '-message');
    const hpEl = document.getElementById(prefix + '-website');
    const btn = document.getElementById(prefix + '-submit');
    const statusEl = document.getElementById(prefix + '-status');
    const listEl = document.getElementById(prefix + '-list');
    const emptyEl = document.getElementById(prefix + '-empty');
    const totalEl = document.getElementById(prefix + '-total');
    const countEl = document.getElementById(prefix + '-count');

    function render(list) {
      const msgs = Array.isArray(list) ? list : [];
      totalEl.textContent = String(msgs.length);
      listEl.innerHTML = '';
      if (!msgs.length) {
        if (emptyEl) {
          emptyEl.hidden = false;
          listEl.appendChild(emptyEl);
        }
        return;
      }
      if (emptyEl) emptyEl.hidden = true;
      msgs.forEach(m => {
        const card = document.createElement('article');
        card.className = 'guestbook-card';
        const head = document.createElement('p');
        head.className = 'guestbook-card-head';
        const who = document.createElement('strong');
        who.textContent = (m && m.name) || '匿名';
        const when = document.createElement('span');
        when.className = 'guestbook-card-time';
        when.textContent = fmtDate(m && m.created_at);
        head.appendChild(who);
        head.appendChild(when);
        const body = document.createElement('p');
        body.className = 'guestbook-card-body';
        body.textContent = (m && m.message) || '';
        card.appendChild(head);
        card.appendChild(body);
        listEl.appendChild(card);
      });
    }

    const LOAD_ERR_MSG = '留言列表暂时加载不出来，稍后再刷新试试。';
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const r = await fetch('/api/messages', { headers: { Accept: 'application/json' } });
        const j = await r.json();
        if (j && j.ok) {
          if (statusEl.textContent === LOAD_ERR_MSG) statusEl.textContent = '';
          render(j.messages);
        }
      } catch (e) {
        statusEl.textContent = LOAD_ERR_MSG;
      } finally {
        loading = false;
      }
    }

    msgEl.addEventListener('input', () => {
      countEl.textContent = msgEl.value.length + ' / 500';
    });

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const message = msgEl.value.trim();
      if (!message) {
        statusEl.textContent = '先写点什么吧。';
        msgEl.focus();
        return;
      }
      if (message.length > 500) {
        statusEl.textContent = '留言最多 500 字。';
        return;
      }
      btn.disabled = true;
      statusEl.textContent = '';
      try {
        const r = await fetch('/api/messages', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: nameEl.value.trim(), message, website: hpEl.value })
        });
        const j = await r.json().catch(() => null);
        if (r.ok && j && j.ok) {
          form.reset();
          countEl.textContent = '0 / 500';
          statusEl.textContent = '留言已留下，谢谢你。';
          load();
        } else {
          statusEl.textContent = (j && j.message) || '发送失败了，稍后再试。';
        }
      } catch (err) {
        statusEl.textContent = '网络不太顺畅，稍后再试。';
      } finally {
        btn.disabled = false;
      }
    });

    document.addEventListener('viewchange', e => {
      if (e && e.detail && e.detail.name === viewId) load();
    });

    const viewEl = document.getElementById(viewId);
    if (viewEl && !viewEl.hidden) load();

    return load;
  }

  mount('home-guestbook', 'view-home');
  window.__guestbookLoad = mount('guestbook', 'view-guestbook');
})();
