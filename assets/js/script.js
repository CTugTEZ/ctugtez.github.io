'use strict';

const TR = (document.documentElement.lang || '').startsWith('tr');

/* ------------------------------------------------------------ language switch: remember the visitor's choice */
document.querySelectorAll('[data-lang-link]').forEach(function (a) {
  a.addEventListener('click', function () {
    try { localStorage.setItem('lang', a.getAttribute('hreflang')); } catch (_) { /* storage blocked */ }
    // keep the visitor in the same section
    if (location.hash) a.href = a.getAttribute('href').split('#')[0] + location.hash;
  });
});

/* ------------------------------------------------------------ publication filters */
(function () {
  const buttons = document.querySelectorAll('[data-filter-btn]');
  const items = document.querySelectorAll('[data-filter-item]');
  const groups = document.querySelectorAll('[data-year-group]');
  const count = document.querySelector('[data-pub-count]');
  if (!buttons.length) return;

  function apply(value) {
    let shown = 0;
    items.forEach(function (item) {
      const on = value === 'all' || item.dataset.category.split('|').includes(value);
      item.hidden = !on;
      if (on) shown++;
    });
    groups.forEach(function (g) { g.hidden = !g.querySelector('[data-filter-item]:not([hidden])'); });
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.value === value ? 'true' : 'false'); });
    if (count) {
      const unit = TR ? ' yayın' : ' papers';
      count.textContent = value === 'all'
        ? items.length + unit
        : shown + (TR ? ' / ' : ' of ') + items.length + unit;
    }
  }

  buttons.forEach(function (b) {
    b.addEventListener('click', function () { apply(b.dataset.value); });
  });
})();


/* ------------------------------------------------------------ contact form (mailto) */
(function () {
  const form = document.querySelector('[data-form]');
  if (!form) return;
  const btn = form.querySelector('[data-form-btn]');

  form.querySelectorAll('[data-form-input]').forEach(function (input) {
    input.addEventListener('input', function () { btn.disabled = !form.checkValidity(); });
  });

  // open the visitor's mail app with the message filled in
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!form.checkValidity()) return;
    const to = form.getAttribute('action').replace(/^mailto:/, '');
    const name = form.elements.fullname.value.trim();
    const from = form.elements.email.value.trim();
    const message = form.elements.message.value.trim();
    const subject = (TR ? 'Web sitesinden mesaj: ' : 'Website message from ') + name;
    const body = message + '\n\n— ' + name + ' <' + from + '>';
    window.location.href = 'mailto:' + to +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(body);
  });
})();


/* ------------------------------------------------------------ highlight the current section in the top bar */
(function () {
  const links = document.querySelectorAll('.nav a[href^="#"]');
  if (!links.length || !('IntersectionObserver' in window)) return;
  const byId = {};
  links.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });

  const io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      links.forEach(function (a) { a.removeAttribute('aria-current'); });
      const a = byId[e.target.id];
      if (a) a.setAttribute('aria-current', 'true');
    });
  }, { rootMargin: '-45% 0px -50% 0px' });

  Object.keys(byId).forEach(function (id) {
    const s = document.getElementById(id);
    if (s) io.observe(s);
  });
})();


/* ------------------------------------------------------------ collapsible sections */
(function () {
  const folds = document.querySelectorAll('[data-fold]');
  if (!folds.length) return;

  // open the section a link or the address points to (e.g. a nav click, or /#publications from another page)
  function openFor(hash) {
    if (!hash || hash.length < 2) return;
    let target = null;
    try { target = document.querySelector(hash); } catch (_) { return; }
    const fold = target && (target.matches('[data-fold]') ? target : target.querySelector('[data-fold]') || target.closest('[data-fold]'));
    if (fold && !fold.open) fold.open = true;
  }

  document.addEventListener('click', function (e) {
    const a = e.target.closest('a[href*="#"]');
    if (!a || a.pathname !== location.pathname) return;
    openFor(a.hash);
  });
  window.addEventListener('hashchange', function () { openFor(location.hash); });
  openFor(location.hash);
})();


/* ------------------------------------------------------------ copy buttons (short bio) */
document.querySelectorAll('[data-copy]').forEach(function (btn) {
  const label = btn.textContent;
  btn.addEventListener('click', function () {
    const el = document.querySelector(btn.dataset.copy);
    if (!el) return;
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    const done = function () {
      btn.textContent = btn.dataset.copied;
      setTimeout(function () { btn.textContent = label; }, 2000);
    };
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, select);
    } else {
      select();
    }
    // fallback: select the text so the visitor can copy it by hand
    function select() {
      const r = document.createRange();
      r.selectNodeContents(el);
      const s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }
  });
});
