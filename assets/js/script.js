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


/* ------------------------------------------------------------ seeing: stars behind the drifting cloud
   The cloud in the hero is a turbulence phase screen sliding right to left (frozen flow).
   Each star looks through the part of the screen that is in front of it right now:
   the screen's slope tilts the wavefront and shifts the star a little (image motion),
   its curvature focuses or spreads the light and makes the star brighter or fainter
   (scintillation). Neighbouring stars see nearly the same patch, so they flicker together.
   The slopes and curvature come from phase-slopes.png, made with the cloud by _build/phase_screen.py. */
(function () {
  const box = document.querySelector('.turbulence');
  if (!box || !window.requestAnimationFrame) return;
  if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const flow = box.querySelector('.turbulence-flow');
  const svg = box.querySelector('svg.stars');
  const layer = svg && svg.querySelector('g[fill]');
  if (!flow || !layer || typeof layer.getBBox !== 'function' || typeof svg.getScreenCTM !== 'function') return;

  const SHIFT = 0.5;       // image motion, CSS px per standard deviation of slope
  const FLICKER = 0.28;    // brightness change per standard deviation of curvature
  const FRAME_MS = 33;     // about 30 updates a second is plenty for this
  const NS = 'http://www.w3.org/2000/svg';

  let M = 0, gx, gy, lap;  // slope / curvature maps, M x M, in standard deviations
  let tile = parseFloat(getComputedStyle(flow).backgroundSize) || 520;
  let stars = [], scale = 1, visible = true, last = 0, running = false;

  // wrap every star so it can be moved without touching its own attributes
  const items = Array.prototype.slice.call(layer.children).map(function (el) {
    const g = document.createElementNS(NS, 'g');
    layer.insertBefore(g, el);
    g.appendChild(el);
    const b = el.getBBox();
    return { g: g, cx: +(b.x + b.width / 2).toFixed(2), cy: +(b.y + b.height / 2).toFixed(2), px: 0, py: 0 };
  });

  function measure() {
    const m = svg.getScreenCTM(), r = box.getBoundingClientRect();
    if (!m) return;
    scale = m.a || 1;
    tile = parseFloat(getComputedStyle(flow).backgroundSize) || tile;
    items.forEach(function (s) {
      s.px = m.a * s.cx + m.e - r.left;
      s.py = m.d * s.cy + m.f - r.top;
    });
    stars = items;
  }

  // where the screen is now: read it straight from the CSS animation, so stars and cloud stay in step
  function offset() {
    const a = flow.getAnimations && flow.getAnimations()[0];
    if (a && a.currentTime != null) {
      const d = a.effect.getComputedTiming().duration;
      return -tile * ((a.currentTime % d) / d);
    }
    return new DOMMatrixReadOnly(getComputedStyle(flow).transform).m41;
  }

  function sample(map, u, v) {  // bilinear, wrapping (the screen tiles seamlessly)
    const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
    const x1 = (x0 + 1) % M, y1 = (y0 + 1) % M, a = y0 * M, b = y1 * M;
    return (map[a + x0] * (1 - fx) + map[a + x1] * fx) * (1 - fy) +
           (map[b + x0] * (1 - fx) + map[b + x1] * fx) * fy;
  }

  function frame(t) {
    running = visible && !document.hidden;
    if (!running) return;
    requestAnimationFrame(frame);
    if (t - last < FRAME_MS) return;
    last = t;
    const tx = offset(), k = M / tile;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      let u = ((s.px - tx) % tile + tile) % tile * k, v = (s.py % tile + tile) % tile * k;
      if (u >= M) u -= M;
      if (v >= M) v -= M;
      const dx = SHIFT * sample(gx, u, v) / scale, dy = SHIFT * sample(gy, u, v) / scale;
      const I = 1 - FLICKER * sample(lap, u, v);
      const grow = 1 + 0.3 * Math.max(0, I - 1);           // brighter: a touch larger
      s.g.setAttribute('opacity', Math.min(1, Math.max(0.2, I)).toFixed(2));
      s.g.setAttribute('transform', 'translate(' + (s.cx + dx).toFixed(2) + ' ' + (s.cy + dy).toFixed(2) +
        ') scale(' + grow.toFixed(3) + ') translate(' + (-s.cx) + ' ' + (-s.cy) + ')');
    }
  }

  function start() {
    if (!running && M && visible && !document.hidden) { running = true; requestAnimationFrame(frame); }
  }

  const img = new Image();
  img.onload = function () {
    M = img.naturalWidth;
    const c = document.createElement('canvas');
    c.width = c.height = M;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const px = ctx.getImageData(0, 0, M, M).data;
    gx = new Float32Array(M * M); gy = new Float32Array(M * M); lap = new Float32Array(M * M);
    for (let i = 0; i < M * M; i++) {   // byte 128 = 0, 1 / 255 = -3 / +3 standard deviations
      gx[i] = (px[4 * i] - 128) / 127 * 3;
      gy[i] = (px[4 * i + 1] - 128) / 127 * 3;
      lap[i] = (px[4 * i + 2] - 128) / 127 * 3;
    }
    measure();
    start();
  };
  img.src = '/assets/images/phase-slopes.png';

  let pending = false;
  window.addEventListener('resize', function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; measure(); });
  });
  document.addEventListener('visibilitychange', start);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { visible = e[0].isIntersecting; start(); }).observe(box);
  }
})();
