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

  // ---------------------------------------------------------------- change password
  // The browser checks the current password, derives the new key and encrypts the request to the
  // site builder's public key (vault.json "pk"); the observing server only relays it. See members.py.
  var pwBox = $('[data-members-pw]'), pwForm = $('[data-members-pwform]'), pwMsg = $('[data-members-pwmsg]');
  var pwBtn = bar.querySelector('[data-members-pwbtn]'), pwSubmit = $('[data-members-pwsubmit]'), pwPoll = null;
  var ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789', pwKod = null;     // pwKod: null (not asked yet) | 'gerekli' | 'yok' 

  function b64(buf) {
    var a = new Uint8Array(buf), t = '';
    for (var i = 0; i < a.length; i++) t += String.fromCharCode(a[i]);
    return btoa(t);
  }
  function norm(pw) { return pw.replace(/[\s-]/g, '').toLowerCase(); }
  function kek(pw, salt, iter) {
    return crypto.subtle.importKey('raw', enc.encode(norm(pw)), 'PBKDF2', false, ['deriveBits']).then(function (k) {
      return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: salt, iterations: iter, hash: 'SHA-256' }, k, 256);
    });
  }
  function pwSay(text, ok) {
    pwMsg.textContent = text || '';
    pwMsg.hidden = !text;
    pwMsg.classList.toggle('members-msg-ok', !!ok);
  }
  function pwToggle(open) {
    pwBox.hidden = !open;
    pwBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) { var s = load(); pwForm.username.value = s ? s.u : ''; mailYukle(); }
    else { pwForm.reset(); pwSay(''); $('[data-members-pwshow]').hidden = true; $('[data-members-pwcode]').hidden = true; pwKod = null; }
  }
  pwBtn.addEventListener('click', function () { pwToggle(pwBox.hidden); });
  $('[data-members-pwcancel]').addEventListener('click', function () { pwToggle(false); });
  $('[data-members-pwsuggest]').addEventListener('click', function () {
    var r = new Uint32Array(20), t = '';
    crypto.getRandomValues(r);
    for (var i = 0; i < 20; i++) t += (i && i % 4 === 0 ? '-' : '') + ALPHABET[r[i] % ALPHABET.length];   // ~99 bits
    pwForm.new1.value = pwForm.new2.value = t;
    var show = $('[data-members-pwshow]');
    show.textContent = T('Suggested: ', 'Önerilen: ') + t + T('  (save it in your password manager before you continue)', '  (devam etmeden önce şifre yöneticinize kaydedin)');
    show.hidden = false;
  });

  function pwBekle(renew, n) {
    clearTimeout(pwPoll);
    if (n > 60) return pwSay(T('The change is still waiting to be published. Check again in a few minutes; until then use your old password.',
                               'Değişiklik hâlâ yayımlanmayı bekliyor. Birkaç dakika sonra yeniden bakın; o zamana kadar eski şifrenizi kullanın.'));
    pwPoll = setTimeout(function () {
      window.ctMembers.api('/api/sifre').then(function (r) {
        if (!r || r.durum === 'beklemede') return pwBekle(renew, n + 1);
        if (r.durum === 'uygulandi') return pwBitti(r.yenilendi);
        pwSubmit.disabled = false;
        pwSay(r.neden === 'mevcut şifre yanlış' ? T('The current password is wrong.', 'Mevcut şifre hatalı.')
                                                : T('The change was refused. Sign out, sign in again and retry.', 'Değişiklik reddedildi. Çıkış yapıp yeniden girin ve tekrar deneyin.'));
      }, function (e) {
        if (e.status === 401 && renew) return pwBitti(true);      // the server key was renewed: the change went through
        pwBekle(renew, n + 1);
      });
    }, 4000);
  }
  function pwBitti(renewed) {
    pwForm.reset();
    pwKod = null;
    $('[data-members-pwcode]').hidden = true;
    $('[data-members-pwshow]').hidden = true;
    pwSubmit.disabled = false;
    pwSay(T('Your password has been changed. The site needs a minute or two to publish it; sign in with the new password from now on.',
            'Şifreniz değişti. Sitenin yayımlaması bir iki dakika sürer; bundan sonra yeni şifrenizle girin.') +
          (renewed ? T(' Other devices have been signed out of the observing tools; this one will ask you to sign in again.',
                       ' Diğer cihazlarınız gözlem araçlarından çıkarıldı; bu cihaz da yeniden giriş isteyecek.') : ''), true);
    if (renewed) setTimeout(function () { clear(); showLogin(T('Your password was changed. Sign in with the new one (it may take a minute or two to work).',
                                                          'Şifreniz değişti. Yenisiyle giriş yapın (çalışması bir iki dakika sürebilir).')); pwToggle(false); }, 6000);
  }

  pwForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var s = load(), cur = pwForm.current.value, n1 = pwForm.new1.value, n2 = pwForm.new2.value;
    if (!s) return signOut();
    if (!cur || !n1) return pwSay(T('Fill in all three fields.', 'Üç alanı da doldurun.'));
    if (norm(n1) !== norm(n2)) return pwSay(T('The two new passwords differ.', 'İki yeni şifre birbirini tutmuyor.'));
    if (norm(n1).length < 12) return pwSay(T('The new password needs at least 12 characters (spaces and dashes not counted).', 'Yeni şifre en az 12 karakter olmalı (boşluk ve tire sayılmaz).'));
    if (new Set(norm(n1)).size < 6) return pwSay(T('The new password is too repetitive.', 'Yeni şifre çok tekrarlı.'));
    if (norm(n1) === norm(cur)) return pwSay(T('The new password is the same as the current one.', 'Yeni şifre mevcut şifreyle aynı.'));
    if (norm(n1).indexOf(s.u.replace(/[^a-z0-9]/g, '')) >= 0) return pwSay(T('Do not put your user name in the password.', 'Kullanıcı adınızı şifreye koymayın.'));
    pwSubmit.disabled = true;
    var kodAlan = $('[data-members-pwcode]');
    if (!pwKod) {
      // a confirmed e-mail address means a code is needed: ask the server to send one first
      pwSay(T('Checking…', 'Denetleniyor…'));
      return window.ctMembers.api('/api/sifre/kod', { method: 'POST', body: { dil: data.lang } }).then(function (r) {
        pwKod = r && r.gerekli ? 'gerekli' : 'yok';
        if (pwKod === 'gerekli') {
          kodAlan.hidden = false;
          pwSubmit.disabled = false;
          pwForm.kod.focus();
          return pwSay(T('A code was sent to ', 'Kod şu adrese gönderildi: ') + r.adres + T('. Enter it and press “Change password” again.', '. Kodu girip “Şifreyi değiştir”e yeniden basın.'), true);
        }
        pwSifreGonder(s, cur, n1, '');
      }, function (e) { pwSubmit.disabled = false; pwSay(e.message); });
    }
    if (pwKod === 'gerekli' && !/^\d{6}$/.test(pwForm.kod.value.replace(/\D/g, ''))) {
      pwSubmit.disabled = false;
      return pwSay(T('Enter the 6-digit code from the e-mail.', 'E-postadaki 6 haneli kodu girin.'));
    }
    pwSifreGonder(s, cur, n1, pwForm.kod.value.replace(/\D/g, ''));
  });

  function pwSifreGonder(s, cur, n1, kod) {
    pwSay(T('Checking…', 'Denetleniyor…'));
    var id, entry, oldKek, renew = pwForm.renew.checked, salt = crypto.getRandomValues(new Uint8Array(16)), ITER = 600000;
    Promise.all([uid(s.u), fetch('/members/vault.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error('vault');
      return r.json();
    })]).then(function (r) {
      id = r[0]; entry = r[1].users[id];
      if (!entry || !r[1].pk) throw new Error('nopk');
      return Promise.all([kek(cur, ub64(entry.s), entry.i), r[1].pk]);
    }).then(function (r) {
      oldKek = r[0];
      return crypto.subtle.importKey('raw', oldKek, 'AES-GCM', false, ['decrypt']).then(function (k) {
        return open(k, entry, 'vault:' + id).then(function () { return r[1]; }, function () { throw new Error('wrong'); });
      });
    }).then(function (pk) {
      pwSay(T('Making the new key… (a few seconds)', 'Yeni anahtar hazırlanıyor… (birkaç saniye)'));
      return Promise.all([kek(n1, salt, ITER),
        crypto.subtle.importKey('spki', ub64(pk), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt'])]);
    }).then(function (r) {
      var body = JSON.stringify({ u: s.u, o: b64(oldKek), s: b64(salt), i: ITER, k: b64(r[0]), r: renew ? 1 : 0 });
      return crypto.subtle.encrypt({ name: 'RSA-OAEP' }, r[1], enc.encode(body));
    }).then(function (ct) {
      return window.ctMembers.api('/api/sifre', { method: 'POST', body: { sifreli: b64(ct), kod: kod, dil: data.lang } });
    }).then(function () {
      pwSay(T('Sent. Waiting for the site to publish it…', 'Gönderildi. Sitenin yayımlaması bekleniyor…'));
      pwBekle(renew, 0);
    }).catch(function (e) {
      pwSubmit.disabled = false;
      pwSay(e.message === 'wrong' ? T('The current password is wrong.', 'Mevcut şifre hatalı.')
          : e.message === 'nopk' ? T('Password changes are not available yet. Ask Dr. Tezcan.', 'Şifre değiştirme henüz kullanılamıyor. Dr. Tezcan’a sorun.')
          : e.message === 'vault' ? T('The members data could not be loaded. Try again.', 'Ekip alanı verisi yüklenemedi. Yeniden deneyin.')
          : e.message);
    });
  }

  // ---------------------------------------------------------------- e-mail address (kept on the observing server)
  var mailForm = $('[data-members-mailform]'), mailMsg = $('[data-members-mailmsg]'), mailDurum = null;
  function mailSay(text, ok) { mailMsg.textContent = text || ''; mailMsg.hidden = !text; mailMsg.classList.toggle('members-msg-ok', !!ok); }
  function mailGoster(d) {
    mailDurum = d;
    var simdi = $('[data-members-mailnow]');
    if (!d.hazir) {
      simdi.textContent = T('Sending e-mail is not set up on the server yet; you can add your address later.', 'Sunucuda e-posta gönderimi henüz ayarlanmadı; adresinizi daha sonra ekleyebilirsiniz.');
      mailForm.adres.disabled = $('[data-members-mailsend]').disabled = true;
    } else {
      mailForm.adres.disabled = $('[data-members-mailsend]').disabled = false;
      simdi.textContent = d.adres ? T('Confirmed address: ', 'Doğrulanmış adres: ') + d.adres : T('No address yet.', 'Henüz adres yok.');
    }
    $('[data-members-maildel]').hidden = !d.adres;
    $('[data-members-mailcode]').hidden = !d.bekleyen;
    if (d.bekleyen && !mailForm.adres.value) mailForm.adres.value = d.bekleyen;
  }
  function mailYukle() {
    mailSay('');
    return window.ctMembers.api('/api/eposta').then(mailGoster, function (e) { mailSay(e.message); });
  }
  mailForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var adres = mailForm.adres.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adres)) return mailSay(T('Enter a valid e-mail address.', 'Geçerli bir e-posta adresi girin.'));
    mailSay(T('Sending…', 'Gönderiliyor…'));
    window.ctMembers.api('/api/eposta', { method: 'POST', body: { adres: adres, dil: data.lang } }).then(function () {
      $('[data-members-mailcode]').hidden = false;
      mailForm.kod.focus();
      mailSay(T('A 6-digit code was sent to ', '6 haneli bir kod gönderildi: ') + adres + T('. It works for 15 minutes; check your spam folder too.', '. 15 dakika geçerli; istenmeyen klasörüne de bakın.'), true);
    }, function (e) { mailSay(e.message); });
  });
  $('[data-members-mailok]').addEventListener('click', function () {
    window.ctMembers.api('/api/eposta/dogrula', { method: 'POST', body: { kod: mailForm.kod.value, dil: data.lang } }).then(function (r) {
      mailForm.kod.value = '';
      mailGoster({ hazir: true, adres: r.adres, bekleyen: null });
      mailSay(T('Address confirmed.', 'Adres doğrulandı.'), true);
    }, function (e) { mailSay(e.message); });
  });
  $('[data-members-maildel]').addEventListener('click', function () {
    if (!confirm(T('Remove your e-mail address?', 'E-posta adresiniz kaldırılsın mı?'))) return;
    window.ctMembers.api('/api/eposta', { method: 'DELETE' }).then(function () {
      mailForm.adres.value = '';
      mailGoster({ hazir: mailDurum ? mailDurum.hazir : true, adres: null, bekleyen: null });
      mailSay(T('Address removed.', 'Adres kaldırıldı.'), true);
    }, function (e) { mailSay(e.message); });
  });
  window.ctMembers.hesap = function () { pwToggle(true); pwBox.scrollIntoView({ behavior: 'smooth', block: 'start' }); };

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
