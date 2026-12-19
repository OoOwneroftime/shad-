/* GitHub Store — سلوك الصفحات. يعمل بدون أي مكتبة، ولا يكتب HTML من بيانات خارجية (textContent فقط).
   بدونه تبقى الصفحات مقروءة: القوائم والروابط ومحتوى الصفحات كلها مولَّدة مسبقاً. */
(function () {
  'use strict';

  var doc = document, root = doc.documentElement, body = doc.body;
  var REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
  var DATA = body.getAttribute('data-data') || 'data/';
  var APP_URL = body.getAttribute('data-app-url') || 'app/';
  var SHARDS = parseInt(body.getAttribute('data-shards'), 10) || 64;
  var PAGE = 30;

  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* لا شيء */ } }
  };

  var I18N = {};
  try { I18N = JSON.parse(doc.getElementById('i18n').textContent); } catch (e) { /* نصوص المفاتيح تظهر عند الفشل */ }
  function T(key, args) {
    var s = I18N[key] || key;
    if (args) for (var i = 0; i < args.length; i++) s = s.split('{' + i + '}').join(args[i]);
    return s;
  }

  function el(tag, attrs, kids) {
    var n = doc.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else n.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }

  /* ───── تنسيق (مطابق لما يكتبه المولّد ليتشابه الصفحان) ───── */
  var DEC = I18N['fmt.dec'] || '.', GRP = I18N['fmt.group'] || ',', GMIN = parseInt(I18N['fmt.group_min'], 10) || 1000;
  function tenths(t, trim) { var w = Math.floor(t / 10), f = t % 10; return (trim && f === 0) ? String(w) : w + DEC + f; }
  // التقريب هنا بحساب صحيح (نصف للأعلى) تماماً كما يفعل المولّد في Rust
  function count(n) {
    if (n >= 999950) return tenths(Math.floor((n + 50000) / 100000), true) + 'M';
    if (n >= 1000) return tenths(Math.floor((n + 50) / 100), true) + 'k';
    return String(n);
  }
  function int(n) {
    var s = String(n);
    if (n < GMIN) return s;
    var out = '';
    for (var i = 0; i < s.length; i++) { if (i > 0 && (s.length - i) % 3 === 0) out += GRP; out += s.charAt(i); }
    return out;
  }
  function size(b) {
    var MB = 1048576, GB = 1073741824;
    if (b >= GB) return tenths(Math.floor((b * 20 + GB) / (2 * GB)), false) + ' ' + T('fmt.gb');
    if (b >= 10 * MB) return Math.floor((b * 2 + MB) / (2 * MB)) + ' ' + T('fmt.mb');
    if (b >= MB) return tenths(Math.floor((b * 20 + MB) / (2 * MB)), false) + ' ' + T('fmt.mb');
    return Math.max(1, Math.floor((b * 2 + 1024) / 2048)) + ' ' + T('fmt.kb');
  }
  function cap(s) { return s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s; }
  function iso(day) { return new Date(day * 86400000).toISOString().slice(0, 10); }
  function enc(s) {
    return encodeURIComponent(s).replace(/[!'()*]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); });
  }
  function dlUrl(repo, tag, name, override) {
    if (override && override.indexOf('https://github.com/') === 0) return override;
    return 'https://github.com/' + repo + '/releases/download/' + enc(tag) + '/' + enc(name);
  }
  function fnv(s) {
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
  }

  /* ───── المظهر واللغة ───── */
  var themeBtn = doc.querySelector('[data-theme-toggle]');
  if (themeBtn) themeBtn.addEventListener('click', function () {
    var cur = root.getAttribute('data-theme');
    var dark = cur ? cur === 'dark' : !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    var next = dark ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    store.set('ghs-theme', next);
  });

  var langBox = doc.querySelector('details.lang');
  if (langBox) {
    // نحافظ على ?r= و?q= عند تبديل اللغة، ونتذكر اللغة المختارة
    langBox.querySelectorAll('a[data-lang]').forEach(function (a) {
      if (location.search) a.setAttribute('href', a.getAttribute('href') + location.search);
      a.addEventListener('click', function () { store.set('ghs-lang', a.getAttribute('data-lang')); });
    });
    doc.addEventListener('click', function (e) { if (langBox.open && !langBox.contains(e.target)) langBox.open = false; });
    langBox.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && langBox.open) { langBox.open = false; langBox.querySelector('summary').focus(); }
    });
  }

  /* ───── نسخ البصمة ───── */
  doc.querySelectorAll('[data-copy]').forEach(function (btn) {
    var label = btn.textContent;
    btn.addEventListener('click', function () {
      var target = doc.getElementById(btn.getAttribute('data-copy'));
      if (!target) return;
      var text = target.textContent.trim();
      function done() {
        btn.textContent = btn.getAttribute('data-copied') || label;
        setTimeout(function () { btn.textContent = label; }, 2000);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { selectText(target); });
      } else selectText(target);
    });
  });
  function selectText(node) {
    var r = doc.createRange(); r.selectNodeContents(node);
    var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
  }

  /* ───── صف التطبيق (نفس بنية الصف المولَّد) ───── */
  // عنصر البحث: [repo, desc, stars, downloads, day, tag, assetName, assetSize, cat, flags, assetUrl?]
  function row(it) {
    var repo = it[0];
    if (!REPO_RE.test(repo)) return null;
    var parts = repo.split('/');
    var meta = el('p', { 'class': 'meta' });
    if (it[5]) meta.appendChild(el('span', { 'class': 'tag', dir: 'ltr', text: it[5] }));
    meta.appendChild(el('span', { text: T('row.stars', [count(it[2])]) }));
    if (it[3] > 0) meta.appendChild(el('span', { text: T('row.downloads', [count(it[3])]) }));
    if (it[4] > 0) meta.appendChild(el('span', { text: T('row.updated', [iso(it[4])]) }));
    if (it[9] & 1) meta.appendChild(el('span', { 'class': 'badge', text: T('row.archived') }));
    var sz = size(it[7]);
    var link = el('a', {
      'class': 'btn dl', rel: 'noopener noreferrer', href: dlUrl(repo, it[5], it[6], it[10]),
      'aria-label': T('row.download_aria', [parts[1], sz])
    }, [doc.createTextNode(T('row.download')), el('span', { 'class': 'sz', dir: 'ltr', text: sz })]);
    return el('li', { 'class': 'row' }, [
      el('div', { 'class': 'row-body' }, [
        el('h3', { 'class': 'repo', dir: 'ltr' }, [
          el('a', { href: APP_URL + '?r=' + repo }, [el('span', { 'class': 'owner', text: parts[0] + '/' }), doc.createTextNode(parts[1])])
        ]),
        el('p', { 'class': 'desc', dir: 'auto', text: it[1] }),
        meta
      ]),
      link
    ]);
  }

  /* ───── البحث ───── */
  var partCache = {};
  function loadPart(n) {
    if (!partCache[n]) {
      partCache[n] = fetch(DATA + 'search-' + n + '.json', { credentials: 'omit' }).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (d) {
        if (!d || !Array.isArray(d.items)) throw new Error('bad data');
        return d.items;
      });
      partCache[n].catch(function () { delete partCache[n]; });
    }
    return partCache[n];
  }

  function match(items, terms, cat) {
    var out = [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (cat !== null && it[8] !== cat) continue;
      var repo = String(it[0]).toLowerCase();
      var slash = repo.indexOf('/');
      var owner = repo.slice(0, slash), name = repo.slice(slash + 1);
      var hay = repo + ' ' + String(it[1]).toLowerCase();
      var score = 0, ok = true;
      for (var t = 0; t < terms.length && ok; t++) {
        var w = terms[t];
        if (hay.indexOf(w) < 0) { ok = false; break; }
        if (name === w) score += 60;
        else if (name.indexOf(w) === 0) score += 30;
        else if (name.indexOf(w) >= 0) score += 15;
        else if (owner.indexOf(w) >= 0) score += 5;
        else score += 1;
      }
      if (ok) out.push({ it: it, score: score, i: i });
    }
    out.sort(function (a, b) { return b.score - a.score || a.i - b.i; });
    return out.map(function (x) { return x.it; });
  }

  function initSearch(form) {
    var scope = form.hasAttribute('data-cat') ? parseInt(form.getAttribute('data-cat'), 10) : null;
    var input = form.querySelector('input[name="q"]');
    var sec = form.closest('section') || form.parentNode;
    var status = sec.querySelector('[data-status]');
    var list = sec.querySelector('[data-results]');
    var moreWrap = sec.querySelector('[data-more-wrap]');
    var moreBtn = sec.querySelector('[data-more]');
    var statics = doc.querySelectorAll('[data-static-block]');
    var token = 0, shown = 0, results = [], timer = null;

    function setStatic(visible) { statics.forEach(function (n) { n.hidden = !visible; }); }
    function say(text) { status.textContent = text; status.hidden = !text; }
    function reset() {
      token++; list.hidden = true; list.textContent = ''; moreWrap.hidden = true; say(''); setStatic(true);
    }
    function render() {
      var end = Math.min(results.length, shown + PAGE);
      for (var i = shown; i < end; i++) { var r = row(results[i]); if (r) list.appendChild(r); }
      shown = end;
      moreWrap.hidden = shown >= results.length;
    }
    function show(found) {
      results = found; shown = 0; list.textContent = ''; list.hidden = false; setStatic(false);
      say(found.length ? T('search.count', [int(found.length)]) : T('search.none'));
      render();
    }
    function run() {
      var q = input.value.trim().toLowerCase();
      var terms = q.split(/\s+/).filter(Boolean);
      if (!terms.length) { reset(); return; }
      var my = ++token;
      say(scope !== null ? T('search.in_cat', [form.getAttribute('data-cat-name') || '']) : T('search.loading'));
      loadPart(1).then(function (p1) {
        if (my !== token) return;
        var found = match(p1, terms, scope);
        if (found.length >= 8 && !partCache[2]) { show(found); return; }
        say(T('search.deep'));
        return loadPart(2).then(function (p2) {
          if (my !== token) return;
          show(match(p1.concat(p2), terms, scope));
        });
      }).catch(function () {
        if (my !== token) return;
        say(T('search.error'));
      });
    }
    function sync() {
      var q = input.value.trim();
      if (window.history && history.replaceState) {
        history.replaceState(null, '', q ? '?q=' + encodeURIComponent(q) : location.pathname);
      }
    }
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { run(); sync(); }, 160); });
    form.addEventListener('submit', function (e) { e.preventDefault(); clearTimeout(timer); run(); sync(); });
    moreBtn.addEventListener('click', function () { render(); });
    var initial = new URLSearchParams(location.search).get('q');
    if (initial) { input.value = initial.slice(0, 120); run(); }
  }
  doc.querySelectorAll('[data-search-form]').forEach(initSearch);

  /* ───── صفحة التفاصيل ───── */
  var ABI = [
    ['x86_64', /x86[_-]?64|x64|amd64/i],
    ['x86', /(^|[^a-z0-9])(x86|i[3-6]86)($|[^a-z0-9])/i],
    ['arm64-v8a', /arm64|aarch64/i],
    ['armeabi-v7a', /armeabi|arm32|armv7|v7a/i]
  ];
  function abiOf(name) {
    for (var i = 0; i < ABI.length; i++) if (ABI[i][1].test(name)) return ABI[i][0];
    return T('app.abi_any');
  }

  function initDetail(host) {
    var out = host.querySelector('[data-detail]');
    var repo = new URLSearchParams(location.search).get('r') || '';
    function fail() {
      out.textContent = '';
      out.appendChild(el('p', { 'class': 'note', text: T('app.notfound') }));
      if (REPO_RE.test(repo)) {
        out.appendChild(el('p', { 'class': 'actions' }, [el('a', { 'class': 'btn', rel: 'noopener noreferrer', href: 'https://github.com/' + repo, text: T('app.github') })]));
      }
    }
    if (!REPO_RE.test(repo)) { fail(); return; }
    var shard = ('0' + (fnv(repo.toLowerCase()) % SHARDS)).slice(-2);
    fetch(DATA + 'app/' + shard + '.json', { credentials: 'omit' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      var rec = d && d.items && d.items[repo.toLowerCase()];
      if (!rec) { fail(); return; }
      draw(rec, d.cats || []);
    }).catch(fail);

    function fact(label, value, mono) {
      if (!value) return null;
      return el('div', null, [el('dt', { text: label }), el('dd', mono ? { dir: 'ltr', text: value } : { text: value })]);
    }

    function draw(r, cats) {
      var name = r[0], tag = r[5], assets = r[6], flags = r[8];
      var brand = (doc.title.split('|')[1] || 'GitHub Store').trim();
      doc.title = name + ' | ' + brand;
      out.textContent = '';
      var h1 = host.querySelector('[data-detail-title]');
      if (h1) { h1.setAttribute('dir', 'ltr'); h1.textContent = name; }
      if (r[1]) out.appendChild(el('p', { 'class': 'lead', dir: 'auto', text: r[1] }));
      if (flags & 1) out.appendChild(el('p', { 'class': 'note', text: T('row.archived_long') }));
      var facts = el('dl', { 'class': 'facts' });
      [
        fact(T('app.release'), tag, true),
        fact(T('app.published'), r[4] > 0 ? iso(r[4]) : '', true),
        fact(cap(T('row.stars', ['']).trim()), count(r[2]), true),
        fact(cap(T('row.downloads', ['']).trim()), r[3] > 0 ? count(r[3]) : '', true),
        fact(T('app.license'), r[10], true),
        fact(T('app.language'), r[9], true),
        fact(T('app.topics'), r[11], false)
      ].forEach(function (f) { if (f) facts.appendChild(f); });
      out.appendChild(facts);

      out.appendChild(el('h2', { text: T('app.files') }));
      out.appendChild(el('p', { text: T('app.file_hint') }));
      var ul = el('ul', { 'class': 'files' });
      assets.forEach(function (a) {
        var sz = size(a[1]);
        ul.appendChild(el('li', { 'class': 'file' }, [
          el('div', null, [
            el('p', { 'class': 'fname', dir: 'ltr', text: a[0] }),
            el('p', { 'class': 'meta' }, [el('span', { dir: 'ltr', text: abiOf(a[0]) }), el('span', { dir: 'ltr', text: sz })])
          ]),
          el('a', {
            'class': 'btn', rel: 'noopener noreferrer', href: dlUrl(name, tag, a[0], a[2]),
            'aria-label': T('row.download_aria', [a[0], sz]), text: T('row.download')
          })
        ]));
      });
      out.appendChild(ul);
      out.appendChild(el('p', { 'class': 'note', text: T('app.warn') }));
      out.appendChild(el('p', { 'class': 'actions' }, [
        el('a', { 'class': 'btn ghost', rel: 'noopener noreferrer', href: 'https://github.com/' + name, text: T('app.github') }),
        el('a', { 'class': 'btn ghost', rel: 'noopener noreferrer', href: 'https://github.com/' + name + '/releases', text: T('app.releases') })
      ]));
    }
  }
  var detail = doc.querySelector('[data-app-detail]');
  if (detail) initDetail(detail);
})();
