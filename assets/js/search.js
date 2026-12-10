// Site-wide search for /search/. Loads /search.json (written at build time by
// _plugins/search_index.rb) and matches every word of the query against each
// page's title, summary and text. Title matches rank first.
(function () {
  var form = document.getElementById('search-form');
  if (!form) return;
  var input = document.getElementById('search-q');
  var typesBox = document.getElementById('search-types');
  var status = document.getElementById('search-status');
  var list = document.getElementById('search-results');
  var tpl = document.getElementById('search-result');
  var base = form.getAttribute('action').replace(/\/search\/$/, '');

  var TYPES = ['Blog post', 'Publication', 'Press', 'Event', 'Person', 'Page'];
  var PLURAL = { 'Blog post': 'Blog posts', 'Publication': 'Publications', 'Press': 'Press', 'Event': 'Events', 'Person': 'People', 'Page': 'Pages' };
  var COLOR = { 'Blog post': 'bg-[#7d1b6e]', 'Publication': 'bg-[#57068c]', 'Press': 'bg-[#1a1a1a]', 'Event': 'bg-[#a0407f]', 'Person': 'bg-[#651659]', 'Page': 'bg-[#4a4a4a]' };
  var MAX = 100;
  var index = null;

  function norm(s) {
    return (s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  function escapeHtml(s) {
    return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function readParams() {
    var p = new URLSearchParams(location.search);
    return { q: (p.get('q') || '').trim(), type: p.get('type') || '' };
  }
  // A new search adds a history entry, so Back returns to the previous one.
  // Switching the type filter replaces the current entry.
  function writeParams(q, type, push) {
    var p = new URLSearchParams();
    if (q) p.set('q', q);
    if (type) p.set('type', type);
    var qs = p.toString();
    var url = location.pathname + (qs ? '?' + qs : '');
    if (url === location.pathname + location.search) return;
    history[push ? 'pushState' : 'replaceState'](null, '', url);
  }

  function search(q) {
    var words = norm(q).split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    var phrase = norm(q);
    var hits = [];
    index.forEach(function (item) {
      var title = item._t, rest = item._r, score = 0;
      for (var i = 0; i < words.length; i++) {
        var w = words[i];
        if (title.indexOf(w) !== -1) score += 10;
        else if (rest.indexOf(w) !== -1) score += 1;
        else return;
      }
      if (title.indexOf(phrase) !== -1) score += 20;
      else if (rest.indexOf(phrase) !== -1) score += 3;
      hits.push({ item: item, score: score });
    });
    hits.sort(function (a, b) {
      return b.score - a.score || (b.item.date || '').localeCompare(a.item.date || '');
    });
    return hits.map(function (h) { return h.item; });
  }

  // A short excerpt around the first matching word, with matches highlighted
  function snippet(item, q) {
    var words = q.split(/\s+/).filter(Boolean);
    var text = item.snippet || '';
    var source = item.text || '';
    var low = norm(source);
    if (!words.some(function (w) { return norm(text).indexOf(norm(w)) !== -1; })) {
      for (var i = 0; i < words.length; i++) {
        var at = low.indexOf(norm(words[i]));
        if (at !== -1) {
          var start = Math.max(0, at - 90);
          text = (start ? '…' : '') + source.slice(start, start + 220).trim() + '…';
          break;
        }
      }
    }
    return highlight(text, words);
  }

  // Wraps each query word in <mark>, matching the same way search does
  // (ignoring case and accents). Matches are found in the plain text and
  // each piece is escaped on its own, so entities like &amp; stay intact.
  function highlight(text, words) {
    var folded = '', map = [];
    for (var i = 0; i < text.length; i++) {
      var f = norm(text[i]);
      for (var j = 0; j < f.length; j++) { folded += f[j]; map.push(i); }
    }
    map.push(text.length);
    var re = new RegExp(words.map(function (w) { return escapeRe(norm(w)); }).join('|'), 'g');
    var out = '', last = 0, m;
    while ((m = re.exec(folded)) !== null) {
      if (!m[0]) { re.lastIndex++; continue; }
      var start = map[m.index], end = map[m.index + m[0].length];
      if (start < last) continue;
      out += escapeHtml(text.slice(last, start)) + '<mark>' + escapeHtml(text.slice(start, end)) + '</mark>';
      last = end;
    }
    return out + escapeHtml(text.slice(last));
  }

  function formatDate(d) {
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
    var parts = d.split('-');
    return new Date(Date.UTC(+parts[0], +parts[1] - 1, +parts[2])).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  }

  function renderTypes(results, active) {
    var counts = {};
    results.forEach(function (r) { counts[r.type] = (counts[r.type] || 0) + 1; });
    typesBox.querySelectorAll('button').forEach(function (b) { b.remove(); });
    if (!results.length) { typesBox.hidden = true; return; }
    var options = [['', 'All', results.length]].concat(
      TYPES.filter(function (t) { return counts[t]; }).map(function (t) { return [t, PLURAL[t], counts[t]]; }));
    options.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.type = o[0];
      b.textContent = o[1] + ' (' + o[2] + ')';
      b.setAttribute('aria-pressed', String(o[0] === active));
      b.className = 'rounded-full border-2 border-[#7d1b6e] px-4 py-1.5 font-sans text-xs font-bold uppercase tracking-wider cursor-pointer ' +
        (o[0] === active ? 'bg-[#7d1b6e] text-white' : 'bg-white text-[#7d1b6e] hover:bg-[#f3e8f1]');
      typesBox.appendChild(b);
    });
    typesBox.hidden = false;
  }

  function render() {
    var p = readParams();
    input.value = p.q;
    list.innerHTML = '';
    if (!p.q) {
      status.textContent = 'Type a word or phrase to search the whole site.';
      renderTypes([], '');
      return;
    }
    if (!index) { status.textContent = 'Searching…'; return; }
    var results = search(p.q);
    var type = results.some(function (r) { return r.type === p.type; }) ? p.type : '';
    renderTypes(results, type);
    var shown = type ? results.filter(function (r) { return r.type === type; }) : results;

    if (!results.length) {
      status.textContent = 'No results for “' + p.q + '”. Try fewer or different words.';
      return;
    }
    status.textContent = shown.length + (shown.length === 1 ? ' result' : ' results') + ' for “' + p.q + '”' +
      (shown.length > MAX ? ', showing the top ' + MAX : '');

    shown.slice(0, MAX).forEach(function (item) {
      var li = tpl.content.firstElementChild.cloneNode(true);
      var badge = li.querySelector('[data-r=type]');
      badge.textContent = item.type;
      badge.classList.add(COLOR[item.type] || 'bg-[#4a4a4a]');
      li.querySelector('[data-r=meta]').textContent = [item.outlet, formatDate(item.date)].filter(Boolean).join(' · ');
      var a = li.querySelector('[data-r=link]');
      a.textContent = item.title;
      if (item.external) {
        a.href = item.url;
        a.target = '_blank';
        a.rel = 'noopener';
        a.insertAdjacentHTML('beforeend', ' <span aria-hidden="true">↗</span><span class="sr-only"> (opens in a new tab)</span>');
      } else {
        a.href = base + item.url;
      }
      li.querySelector('[data-r=snippet]').innerHTML = snippet(item, p.q);
      list.appendChild(li);
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    writeParams(input.value.trim(), '', true);
    render();
  });
  typesBox.addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    writeParams(readParams().q, b.dataset.type, false);
    render();
    // The buttons are redrawn, so put focus back on the one that was clicked
    var again = typesBox.querySelector('button[data-type="' + b.dataset.type + '"]');
    if (again) again.focus();
  });
  window.addEventListener('popstate', render);

  render();
  fetch(base + '/search.json')
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      index = data.map(function (i) {
        i._t = norm(i.title);
        i._r = norm([i.snippet, i.text, i.outlet].join(' '));
        return i;
      });
      render();
    })
    .catch(function () {
      status.textContent = 'Search could not load. Please try again later.';
    });
})();
