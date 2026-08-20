// zanynik.com — theme, stats, archive
(function () {
  // ----- theme -----
  const toggle = document.getElementById('themeToggle');
  const saved = localStorage.getItem('theme');
  if (saved === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  if (toggle) {
    toggle.textContent = saved === 'dark' ? '☀️' : '🌙';
    toggle.addEventListener('click', () => {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark';
      document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
      localStorage.setItem('theme', dark ? 'light' : 'dark');
      toggle.textContent = dark ? '🌙' : '☀️';
    });
  }

  // ----- hero stats -----
  const statsEl = document.getElementById('heroStats');
  if (statsEl && !window.TRANSCRIPTS) {
    // homepage doesn't inline the data; load it, then render
    const s = document.createElement('script');
    s.src = 'data/transcripts.js';
    s.onload = renderStats;
    document.head.appendChild(s);
  } else if (statsEl) {
    renderStats();
  }
  function renderStats() {
    if (!window.TRANSCRIPTS) return;
    const total = window.TRANSCRIPTS.length;
    const years = new Set(window.TRANSCRIPTS.map(t => t.year)).size;
    const words = window.TRANSCRIPTS.reduce((a, t) => a + t.words, 0);
    statsEl.innerHTML = `
      <div class="stat"><div class="stat-num">${total}</div><div class="stat-label">Voice memos</div></div>
      <div class="stat"><div class="stat-num">${years}</div><div class="stat-label">Years</div></div>
      <div class="stat"><div class="stat-num">${(words / 1000).toFixed(0)}k</div><div class="stat-label">Words transcribed</div></div>`;
  }
})();

// ----- archive page -----
async function initArchive() {
  const listEl = document.getElementById('memoList');
  if (!listEl) return;

  let data = window.TRANSCRIPTS;
  if (!data) {
    await new Promise(res => {
      const s = document.createElement('script');
      s.src = 'data/transcripts.js';
      s.onload = res; s.onerror = res;
      document.head.appendChild(s);
    });
    data = window.TRANSCRIPTS || [];
  }

  const searchEl = document.getElementById('searchInput');
  const countEl = document.getElementById('resultCount');
  const moreBtn = document.getElementById('loadMore');
  const chips = document.querySelectorAll('.year-chip');
  let year = 'all', query = '', shown = 0;
  const PAGE = 30;

  function filtered() {
    const q = query.toLowerCase();
    return data.filter(t =>
      (year === 'all' || String(t.year) === year) &&
      (!q || t.title.toLowerCase().includes(q) || t.excerpt.toLowerCase().includes(q))
    );
  }

  function render() {
    const items = filtered();
    const slice = items.slice(0, shown + PAGE);
    listEl.innerHTML = slice.map(t => `
      <div class="memo-card" data-id="${t.id}">
        <div class="memo-top">
          <div class="memo-title">${esc(t.title)}</div>
          <div class="memo-date">${fmt(t.date)}${t.duration ? ' · ' + t.duration : ''}</div>
        </div>
        <div class="memo-excerpt">${esc(t.excerpt)}</div>
        <div class="memo-meta"><span>${t.words.toLocaleString()} words</span><span>read transcript →</span></div>
      </div>`).join('');
    shown = slice.length;
    countEl.textContent = `${items.length} memos`;
    moreBtn.style.display = shown < items.length ? 'block' : 'none';
    listEl.querySelectorAll('.memo-card').forEach(c =>
      c.addEventListener('click', () => openMemo(c.dataset.id)));
  }

  moreBtn.addEventListener('click', render);
  searchEl.addEventListener('input', e => { query = e.target.value; shown = 0; render(); });
  chips.forEach(ch => ch.addEventListener('click', () => {
    chips.forEach(c => c.classList.remove('active'));
    ch.classList.add('active');
    year = ch.dataset.year; shown = 0; render();
  }));

  async function openMemo(id) {
    const t = data.find(x => x.id === id);
    const backdrop = document.getElementById('modalBackdrop');
    const titleEl = document.getElementById('modalTitle');
    const dateEl = document.getElementById('modalDate');
    const bodyEl = document.getElementById('modalBody');
    titleEl.textContent = t.title;
    dateEl.textContent = `${fmt(t.date)} · ${t.duration || ''}`;
    bodyEl.textContent = 'Loading transcript…';
    backdrop.classList.add('open');
    document.body.style.overflow = 'hidden';
    try {
      const txt = await (await fetch(t.file)).text();
      bodyEl.textContent = txt.split('\n').slice(2).join('\n').trim();
    } catch {
      bodyEl.textContent = 'Could not load transcript.';
    }
  }

  document.getElementById('modalClose').addEventListener('click', closeModal);
  document.getElementById('modalBackdrop').addEventListener('click', e => {
    if (e.target.id === 'modalBackdrop') closeModal();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  function closeModal() {
    document.getElementById('modalBackdrop').classList.remove('open');
    document.body.style.overflow = '';
  }

  function esc(s) { return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function fmt(d) {
    const dt = new Date(d);
    return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  render();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initArchive);
} else {
  initArchive();
}
