// Search, filter, sort and paging for the list pages built from
// _includes/filter-list.html (Blog, Publications, Press and News) and the past-events grid
// (_includes/events-grid.html). Elements that a page leaves out (topics, the phone filter panel) are skipped.
// Filters are kept in the page address (?q=&year=&author=&topic=a,b&sort=&page=)
// so a filtered view can be bookmarked or shared.
(() => {
  const list = document.getElementById('list-items');
  if (!list) return;

  const items = Array.from(list.querySelectorAll('.list-item'));
  const form = document.getElementById('list-form');
  const search = document.getElementById('list-search');
  const sort = document.getElementById('list-sort');
  // Dropdown filters; each one's data-field names the item attribute it matches
  const selects = Array.from(form.querySelectorAll('select.list-select'));
  const topics = Array.from(form.querySelectorAll('input[name="topic"]'));
  const count = document.getElementById('list-count');
  const noun = document.getElementById('list-noun');
  const NOUN = list.dataset.noun || 'result';
  const showButton = document.getElementById('list-show');
  const empty = document.getElementById('list-empty');
  const activeCount = document.getElementById('list-active-count');
  const filters = document.getElementById('list-filters');
  const pager = document.getElementById('list-pager');
  const heading = document.getElementById('list-results-heading');
  const PER_PAGE = Number(list.dataset.perPage) || 20;
  // The past-events grid leaves out events that haven't happened yet (they're under Upcoming)
  const pastOnly = 'pastOnly' in list.dataset;
  let page = 1;

  // Filters are always open on wide screens and collapsible on phones.
  const wide = window.matchMedia('(min-width: 768px)');
  const syncOpen = () => { if (filters && wide.matches) filters.open = true; };
  syncOpen();
  wide.addEventListener('change', syncOpen);

  // The sidebar scrolls with the page. On wide screens it also stays in view, but only while
  // it fits the window: a sidebar taller than the window would need a scrollbar of its own.
  const sidebar = document.getElementById('list-sidebar');
  const pinSidebar = () => {
    if (!sidebar) return;
    const fits = wide.matches && sidebar.offsetHeight + 48 <= window.innerHeight;
    sidebar.style.position = fits ? 'sticky' : '';
  };
  pinSidebar();
  window.addEventListener('resize', pinSidebar);
  wide.addEventListener('change', pinSidebar);

  // Today in the visitor's own time zone, as YYYY-MM-DD (event dates are compared as text)
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  list.querySelectorAll('.list-item').forEach((el) => {
    const label = el.querySelector('.list-upcoming');
    if (label && el.dataset.date >= today) label.classList.remove('hidden');
  });

  const words = (value) => (value || '').split(' ').filter(Boolean);
  const hasOption = (select, value) => Array.from(select.options).some((o) => o.value === value);

  function readUrl() {
    const params = new URLSearchParams(window.location.search);
    search.value = params.get('q') || '';
    selects.forEach((s) => { s.value = hasOption(s, params.get(s.name)) ? params.get(s.name) : ''; });
    sort.value = params.get('sort') === 'oldest' ? 'oldest' : 'newest';
    const checked = (params.get('topic') || '').split(',');
    topics.forEach((box) => { box.checked = checked.includes(box.value); });
    page = Math.max(1, parseInt(params.get('page'), 10) || 1);
  }

  function writeUrl() {
    const params = new URLSearchParams();
    if (search.value.trim()) params.set('q', search.value.trim());
    selects.forEach((s) => { if (s.value) params.set(s.name, s.value); });
    const checked = topics.filter((b) => b.checked).map((b) => b.value);
    if (checked.length) params.set('topic', checked.join(','));
    if (sort.value === 'oldest') params.set('sort', 'oldest');
    if (page > 1) params.set('page', page);
    const query = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash);
  }

  function apply() {
    const terms = words(search.value.toLowerCase());
    const checked = topics.filter((b) => b.checked).map((b) => b.value);
    const ordered = [...items].sort((a, b) => a.dataset.date.localeCompare(b.dataset.date));
    if (sort.value === 'newest') ordered.reverse();
    ordered.forEach((el) => list.appendChild(el));

    const matches = ordered.filter((el) =>
      (!pastOnly || el.dataset.date < today) &&
      terms.every((t) => el.dataset.search.includes(t)) &&
      selects.every((s) => !s.value || words(el.dataset[s.dataset.field]).includes(s.value)) &&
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
    noun.textContent = shown === 1 ? NOUN : `${NOUN}s`;
    if (showButton) showButton.textContent = `Show ${shown} ${shown === 1 ? 'result' : 'results'}`;
    empty.classList.toggle('hidden', shown > 0);
    const active = [search.value.trim(), ...selects.map((s) => s.value)].filter(Boolean).length + checked.length;
    if (activeCount) activeCount.textContent = active ? `(${active})` : '';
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

  // After paging or picking a topic the clicked button is gone: move focus to the results heading.
  function showResultsTop() {
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  pager.addEventListener('click', (event) => {
    const b = event.target.closest('button[data-page]');
    if (!b || b.disabled) return;
    page = Number(b.dataset.page);
    apply();
    showResultsTop();
  });

  // Phones: close the filter panel and jump to the results.
  if (showButton) showButton.addEventListener('click', () => {
    if (filters) filters.open = false;
    showResultsTop();
  });

  // Any change to the filters or sort starts again from page 1.
  // When the sidebar is pinned and the reader has scrolled down the results, bring the top of
  // the new results into view; otherwise the shorter list would leave them looking at a blank area.
  form.addEventListener('input', () => {
    page = 1;
    apply();
    if (sidebar && sidebar.style.position === 'sticky' && heading.getBoundingClientRect().top < 0) {
      heading.scrollIntoView({ block: 'start' });
    }
  });
  sort.addEventListener('change', () => { page = 1; apply(); });

  document.querySelectorAll('.list-clear').forEach((button) => button.addEventListener('click', () => {
    search.value = '';
    selects.forEach((s) => { s.value = ''; });
    topics.forEach((b) => { b.checked = false; });
    page = 1;
    apply();
  }));

  // Clicking a topic label on a result filters to just that topic.
  list.addEventListener('click', (event) => {
    const chip = event.target.closest('.list-topic');
    if (!chip) return;
    topics.forEach((b) => { b.checked = b.value === chip.dataset.topic; });
    page = 1;
    apply();
    showResultsTop();
  });

  readUrl();
  apply();
})();
