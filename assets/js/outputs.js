// Search, filter and sort for the /outputs/ page.
// Filters are kept in the page address (?q=&type=&year=&author=&topic=a,b&sort=)
// so a filtered view can be bookmarked or shared.
window.addEventListener('DOMContentLoaded', () => {
  const list = document.getElementById('outputs-list');
  if (!list) return;

  const items = Array.from(list.querySelectorAll('.output'));
  const search = document.getElementById('outputs-search');
  const kind = document.getElementById('outputs-kind');
  const author = document.getElementById('outputs-author');
  const year = document.getElementById('outputs-year');
  const sort = document.getElementById('outputs-sort');
  const topics = Array.from(document.querySelectorAll('#outputs-form input[name="topic"]'));
  const count = document.getElementById('outputs-count');
  const empty = document.getElementById('outputs-empty');
  const activeCount = document.getElementById('outputs-active-count');
  const filters = document.getElementById('outputs-filters');
  const pager = document.getElementById('outputs-pager');
  const PER_PAGE = 20;
  let page = 1;

  // Filters are always open on wide screens and collapsible on phones.
  const wide = window.matchMedia('(min-width: 768px)');
  const syncOpen = () => { if (wide.matches) filters.open = true; };
  syncOpen();
  wide.addEventListener('change', syncOpen);

  const words = (value) => (value || '').split(' ').filter(Boolean);
  const hasOption = (select, value) => Array.from(select.options).some((o) => o.value === value);

  function readUrl() {
    const params = new URLSearchParams(window.location.search);
    search.value = params.get('q') || '';
    kind.value = hasOption(kind, params.get('type')) ? params.get('type') : '';
    author.value = hasOption(author, params.get('author')) ? params.get('author') : '';
    year.value = hasOption(year, params.get('year')) ? params.get('year') : '';
    sort.value = params.get('sort') === 'oldest' ? 'oldest' : 'newest';
    const checked = (params.get('topic') || '').split(',');
    topics.forEach((box) => { box.checked = checked.includes(box.value); });
    page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  }

  function writeUrl() {
    const params = new URLSearchParams();
    if (search.value.trim()) params.set('q', search.value.trim());
    if (kind.value) params.set('type', kind.value);
    if (year.value) params.set('year', year.value);
    if (author.value) params.set('author', author.value);
    const checked = topics.filter((b) => b.checked).map((b) => b.value);
    if (checked.length) params.set('topic', checked.join(','));
    if (sort.value === 'oldest') params.set('sort', 'oldest');
    if (page > 1) params.set('page', page);
    const query = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : ''));
  }

  function apply() {
    const terms = words(search.value.toLowerCase());
    const checked = topics.filter((b) => b.checked).map((b) => b.value);
    const ordered = [...items].sort((a, b) => a.dataset.date.localeCompare(b.dataset.date));
    if (sort.value === 'newest') ordered.reverse();
    ordered.forEach((el) => list.appendChild(el));

    const matches = ordered.filter((el) =>
      terms.every((t) => el.dataset.search.includes(t)) &&
      (!kind.value || el.dataset.kind === kind.value) &&
      (!year.value || el.dataset.year === year.value) &&
      (!author.value || words(el.dataset.authors).includes(author.value)) &&
      (!checked.length || words(el.dataset.topics).some((t) => checked.includes(t))));
    const shown = matches.length;
    const pages = Math.max(1, Math.ceil(shown / PER_PAGE));
    page = Math.min(page, pages);
    const onPage = new Set(matches.slice((page - 1) * PER_PAGE, page * PER_PAGE));
    items.forEach((el) => { el.hidden = !onPage.has(el); });
    renderPager(pages);

    count.textContent = shown > PER_PAGE
      ? `${(page - 1) * PER_PAGE + 1}–${Math.min(page * PER_PAGE, shown)} of ${shown}`
      : shown;
    empty.classList.toggle('hidden', shown > 0);
    const active = [search.value.trim(), kind.value, year.value, author.value].filter(Boolean).length + checked.length;
    activeCount.textContent = active ? `(${active})` : '';
    writeUrl();
  }

  // Page links: previous, numbers (with gaps on long runs), next.
  function renderPager(pages) {
    pager.hidden = pages < 2;
    if (pages < 2) { pager.innerHTML = ''; return; }
    const nums = [];
    for (let n = 1; n <= pages; n += 1) {
      if (n === 1 || n === pages || Math.abs(n - page) <= 1) nums.push(n);
      else if (nums[nums.length - 1] !== '…') nums.push('…');
    }
    const btn = (label, target, extra = '') =>
      `<button type="button" data-page="${target}" ${extra} class="min-w-11 h-11 px-3 rounded-full font-sans font-bold text-sm disabled:opacity-30 disabled:cursor-default">${label}</button>`;
    pager.innerHTML =
      btn('<span aria-hidden="true">←</span><span class="sr-only">Previous page</span>', page - 1, page === 1 ? 'disabled' : '') +
      nums.map((n) => (n === '…'
        ? '<span class="px-1 text-[#8a7886]" aria-hidden="true">…</span>'
        : btn(n, n, n === page ? 'aria-current="page"' : `aria-label="Page ${n}"`))).join('') +
      btn('<span aria-hidden="true">→</span><span class="sr-only">Next page</span>', page + 1, page === pages ? 'disabled' : '');
  }

  pager.addEventListener('click', (event) => {
    const b = event.target.closest('button[data-page]');
    if (!b || b.disabled) return;
    page = Number(b.dataset.page);
    apply();
    showResultsTop();
  });

  // Any change to the filters or sort starts again from page 1.
  document.getElementById('outputs-form').addEventListener('input', () => { page = 1; apply(); });
  sort.addEventListener('change', () => { page = 1; apply(); });

  document.querySelectorAll('.outputs-clear').forEach((button) => button.addEventListener('click', () => {
    search.value = '';
    kind.value = '';
    author.value = '';
    year.value = '';
    topics.forEach((b) => { b.checked = false; });
    page = 1;
    apply();
  }));

  // Clicking a topic label on a result filters to just that topic.
  list.addEventListener('click', (event) => {
    const chip = event.target.closest('.output-topic');
    if (!chip) return;
    topics.forEach((b) => { b.checked = b.value === chip.dataset.topic; });
    page = 1;
    apply();
    showResultsTop();
  });

  // After paging or picking a topic, the clicked button is gone: move focus to the results heading.
  function showResultsTop() {
    const heading = document.getElementById('outputs-results-heading');
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  readUrl();
  apply();
});
