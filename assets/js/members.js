/* Members area: sign in and decrypt pages in the browser.
   The pages are encrypted by _build/members.py (AES-256-GCM, one key per group).
   Signing in opens the person's entry in /members/vault.json with a key derived from the
   password (PBKDF2-SHA256), which holds the keys of that person's groups.
   Other scripts (private apps) can use window.ctMembers once the page is open. */
(function () {
  'use strict';
  var root = document.querySelector('[data-members]');
  if (!root) return;

  var data = JSON.parse(document.getElementById('members-data').textContent);
  var tr = data.lang === 'tr';
  var base = tr ? '/tr/members/' : '/members/';
  var SKEY = 'ct-members';
  var enc = new TextEncoder(), dec = new TextDecoder();
  var $ = function (s) { return root.querySelector(s); };
  var loginBox = $('[data-members-login]'), out = $('[data-members-out]'), bar = $('[data-members-bar]');
  var form = $('[data-members-form]'), msg = $('[data-members-msg]'), submit = $('[data-members-submit]');

  function T(en, t) { return tr ? t : en; }

  function ub64(s) {
    var b = atob(s), a = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a;
  }

  function hex(buf) {
    return Array.prototype.map.call(new Uint8Array(buf), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
  }

  function uid(user) {
    return crypto.subtle.digest('SHA-256', enc.encode('ctt-members:' + user.trim().toLowerCase()))
      .then(function (h) { return hex(h).slice(0, 24); });
  }

  function open(key, blob, aad) {
    var k = key instanceof CryptoKey ? Promise.resolve(key)
      : crypto.subtle.importKey('raw', ub64(key), 'AES-GCM', false, ['decrypt']);
    return k.then(function (ck) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub64(blob.n), additionalData: enc.encode(aad) }, ck, ub64(blob.c));
    }).then(function (pt) { return dec.decode(pt); });
  }

  // ---------------------------------------------------------------- session
  function load() {
    try {
      var s = sessionStorage.getItem(SKEY) || localStorage.getItem(SKEY);
      return s ? JSON.parse(s) : null;
    } catch (e) { return null; }
  }

  function save(s, remember) {
    try { (remember ? localStorage : sessionStorage).setItem(SKEY, JSON.stringify(s)); } catch (e) {}
  }

  function clear() {
    try { sessionStorage.removeItem(SKEY); localStorage.removeItem(SKEY); } catch (e) {}
  }

  // ---------------------------------------------------------------- views
  function showLogin(note) {
    bar.hidden = true;
    out.innerHTML = '';
    loginBox.hidden = false;
    if (note) { msg.textContent = note; msg.hidden = false; }
  }

  function showBar(s) {
    bar.querySelector('[data-members-name]').textContent = s.name;
    bar.hidden = false;
  }

  function run(container) {
    // scripts inserted with innerHTML do not run; recreate them one by one, in order
    // (an external script must finish loading before the next script runs)
    var list = Array.prototype.slice.call(container.querySelectorAll('script'));
    function next() {
      var old = list.shift();
      if (!old) return Promise.resolve();
      var s = document.createElement('script');
      for (var i = 0; i < old.attributes.length; i++) s.setAttribute(old.attributes[i].name, old.attributes[i].value);
      if (old.src) {
        return new Promise(function (ok) {
          s.onload = s.onerror = ok;
          old.replaceWith(s);
        }).then(next);
      }
      s.textContent = old.textContent;
      old.replaceWith(s);
      return next();
    }
    return next();
  }

  function esc(t) {
    return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  function indexHtml(s, items) {
    var list = items.map(function (p) {
      return '<li><a class="tool-link" href="' + base + p.slug + '/">' + esc(p.title) + '</a><p>' + esc(p.summary) + '</p></li>';
    }).join('');
    return '<div class="wrap row page-head"><p class="gutter crumb"><a href="' + (tr ? '/tr/' : '/') + '">' + T('Home', 'Ana sayfa') + '</a></p>' +
      '<div class="body"><h1 class="page-title">' + T('Members', 'Ekip alanı') + '</h1>' +
      '<p class="page-intro">' + esc(T('Welcome, ', 'Hoş geldin, ') + s.name + '.') + '</p></div></div>' +
      '<div class="wrap row"><div class="body">' +
      (list ? '<ul class="tool-list tool-list-big">' + list + '</ul>'
            : '<p class="section-note">' + T('Nothing here yet.', 'Henüz burada bir şey yok.') + '</p>') +
      '</div></div>';
  }

  function deniedHtml() {
    return '<div class="wrap row page-head"><p class="gutter crumb"><a href="' + base + '">' + T('Members', 'Ekip alanı') + '</a></p>' +
      '<div class="body"><h1 class="page-title">' + T('No access', 'Erişim yok') + '</h1>' +
      '<p class="page-intro">' + T('Your account cannot open this page. If you need it, ask Dr. Tezcan to add you to its group.',
        'Hesabınız bu sayfayı açamıyor. Gerekliyse Dr. Tezcan’dan sizi ilgili gruba eklemesini isteyin.') + '</p></div></div>';
  }

  // decrypt this page with the session's keys; false if the keys are stale
  function render(s) {
    var mine = data.blobs.filter(function (b) { return s.groups[b.g]; });
    var tries = mine.map(function (b) {
      return open(s.groups[b.g], b, data.slug + '|' + data.lang + '|' + b.g).then(function (t) { return t; }, function () { return null; });
    });
    return Promise.all(tries).then(function (res) {
      var ok = res.filter(function (r) { return r !== null; });
      if (mine.length && !ok.length) return false;         // keys changed since sign-in
      loginBox.hidden = true;
      showBar(s);
      if (data.slug === '') {
        var seen = {}, items = [];
        ok.forEach(function (t) {
          JSON.parse(t).forEach(function (p) { if (!seen[p.slug]) { seen[p.slug] = 1; items.push(p); } });
        });
        items.sort(function (a, b) { return a.order - b.order || (a.slug < b.slug ? -1 : 1); });
        out.innerHTML = indexHtml(s, items);
      } else if (ok.length) {
        out.innerHTML = ok[0];
        return run(out).then(function () {
          document.dispatchEvent(new CustomEvent('ct-members-ready', { detail: window.ctMembers }));
          return true;
        });
      } else {
        out.innerHTML = deniedHtml();
      }
      document.dispatchEvent(new CustomEvent('ct-members-ready', { detail: window.ctMembers }));
      return true;
    });
  }

  window.ctMembers = {
    get user() { var s = load(); return s && s.u; },
    get name() { var s = load(); return s && s.name; },
    get groups() { var s = load(); return s ? Object.keys(s.groups) : []; },
    lang: data.lang,
    // an AES-GCM CryptoKey of one of my groups (e.g. 'u:' + user for private data)
    key: function (group, usages) {
      var s = load();
      if (!s || !s.groups[group]) return Promise.reject(new Error('no key for ' + group));
      return crypto.subtle.importKey('raw', ub64(s.groups[group]), 'AES-GCM', false, usages || ['encrypt', 'decrypt']);
    },
    signOut: signOut,
    // call the observing server: ctMembers.api('/api/telescopes', {method: 'POST', body: {...}})
    api: function (path, opt) {
      var s = load();
      opt = opt || {};
      if (!s || !s.api) {
        var e = new Error(T('Please sign out and sign in again.', 'Lütfen çıkış yapıp yeniden giriş yapın.'));
        e.status = 401;
        return Promise.reject(e);
      }
      var headers = { 'Authorization': 'Bearer ' + s.api.token };
      var body = opt.body;
      if (body !== undefined && !(typeof body === 'string')) { body = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
      return fetch(s.api.url + path, { method: opt.method || 'GET', headers: headers, body: body, signal: opt.signal })
        .then(function (r) {
          return r.text().then(function (t) {
            var j = null;
            try { j = t ? JSON.parse(t) : null; } catch (x) {}
            if (!r.ok) {
              var e = new Error((j && j.hata) || T('Server error ', 'Sunucu hatası ') + r.status);
              e.status = r.status;
              throw e;
            }
            return j;
          });
        }, function () {
          var e = new Error(T('The observing server cannot be reached right now.', 'Gözlem sunucusuna şu an ulaşılamıyor.'));
          e.status = 0;
          throw e;
        });
    }
  };

  function signOut() {
    clear();
    location.href = base;
  }

  bar.querySelector('[data-members-logout]').addEventListener('click', signOut);

  // ---------------------------------------------------------------- sign in
  function fail(text) {
    msg.textContent = text;
    msg.hidden = false;
    submit.disabled = false;
    submit.textContent = submit.dataset.label;
  }

  submit.dataset.label = submit.textContent;
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var user = form.username.value.trim().toLowerCase();
    var pw = form.password.value.replace(/[\s-]/g, '').toLowerCase();
    var wrong = T('The user name or password is wrong.', 'Kullanıcı adı ya da şifre hatalı.');
    if (!user || !pw) return fail(T('Enter your user name and password.', 'Kullanıcı adınızı ve şifrenizi girin.'));
    msg.hidden = true;
    submit.disabled = true;
    submit.textContent = submit.dataset.busy;

    var id;
    Promise.all([uid(user), fetch('/members/vault.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('vault ' + r.status);
      return r.json();
    })]).then(function (r) {
      id = r[0];
      var entry = r[1].users[id];
      if (!entry) return null;
      return crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveKey']).then(function (pk) {
        return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: ub64(entry.s), iterations: entry.i, hash: 'SHA-256' },
          pk, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      }).then(function (k) {
        return open(k, entry, 'vault:' + id);
      }).then(function (t) { return JSON.parse(t); }, function () { return null; });
    }).then(function (s) {
      if (!s) return fail(wrong);
      save(s, form.remember.checked);
      form.reset();
      return render(s).then(function (ok) {
        if (!ok) { clear(); fail(T('This page could not be opened. Reload the page and try again.', 'Bu sayfa açılamadı. Sayfayı yenileyip tekrar deneyin.')); }
      });
    }).catch(function () {
      fail(T('Could not reach the site. Check your connection and try again.', 'Siteye ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.'));
    });
  });

  // ---------------------------------------------------------------- start
  if (!window.crypto || !crypto.subtle) {
    showLogin(T('This browser cannot open encrypted pages. Use an up-to-date browser over https.',
                'Bu tarayıcı şifreli sayfaları açamıyor. Güncel bir tarayıcıyla https üzerinden girin.'));
    submit.disabled = true;
    return;
  }
  var s = load();
  if (!s) showLogin();
  else render(s).then(function (ok) {
    if (!ok) { clear(); showLogin(T('Your access has changed. Please sign in again.', 'Erişiminiz değişti. Lütfen yeniden giriş yapın.')); }
  });
})();
