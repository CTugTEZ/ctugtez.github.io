'use strict';

// Toplama demo: ev sunucusundaki API'yi (Tailscale Funnel) çağırır.
(function () {
  const API = 'https://ctt-macair.tailba04ff.ts.net/api/add';
  const ZAMAN_ASIMI_MS = 8000;

  const TR = (document.documentElement.lang || '').startsWith('tr');
  const CEVRIMDISI = TR ? 'Sunucu şu an çevrimdışı. Lütfen daha sonra tekrar deneyin.'
                        : 'The server is currently offline. Please try again later.';

  const form = document.querySelector('[data-toplama-form]');
  if (!form) return;
  const btn = form.querySelector('[data-toplama-btn]');
  const sonuc = document.querySelector('[data-toplama-sonuc]');

  function goster(metin, tur) {
    sonuc.textContent = metin;
    sonuc.className = 'tools-result' + (tur ? ' ' + tur : '');
  }

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const q = new URLSearchParams({ a: form.a.value.trim(), b: form.b.value.trim() });
    const iptal = new AbortController();
    const zamanlayici = setTimeout(() => iptal.abort(), ZAMAN_ASIMI_MS);
    btn.disabled = true;
    goster(TR ? 'Hesaplanıyor…' : 'Computing…');
    try {
      const r = await fetch(API + '?' + q, { signal: iptal.signal });
      let j = null;
      try { j = await r.json(); } catch (_) { /* JSON değil */ }
      if (r.ok && j) {
        goster(j.a + ' + ' + j.b + ' = ' + j.sonuc, 'ok');
      } else if (r.status === 400 && j && j.hata) {
        goster(j.hata, 'hata');
      } else {
        goster(CEVRIMDISI, 'hata');
      }
    } catch (_) {
      goster(CEVRIMDISI, 'hata');
    } finally {
      clearTimeout(zamanlayici);
      btn.disabled = false;
    }
  });
})();
