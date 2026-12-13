/* Cookie-free visit counter (self-hosted). Sends: page path, referrer, language, screen size;
   on leave: seconds on page and tool-usage counts. No cookies, no IP stored. See /gizlilik/.
   Tools report usage with window.ziyaretOlay('name') (count) or window.ziyaretIsaret('name') (flag).
   Visit any page with ?ziyaret=haric to stop counting this browser (?ziyaret=say to undo). */
(function () {
  'use strict';
  var URL = 'https://ctt-macair.tailba04ff.ts.net/ziyaret/e';
  var olaylar = {};
  function temiz(ad) { return String(ad).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(0, 48); }
  window.ziyaretOlay = function (ad) { ad = temiz(ad); olaylar[ad] = (olaylar[ad] || 0) + 1; };
  window.ziyaretIsaret = function (ad) { olaylar[temiz(ad)] = 1; };

  if (navigator.webdriver || !navigator.sendBeacon || location.hostname !== 'ctugtez.github.io') return;
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1' || window.doNotTrack === '1') return;
  var haric = false;
  try {
    var m = /[?&]ziyaret=(haric|say)\b/.exec(location.search);
    if (m) { if (m[1] === 'haric') localStorage.setItem('ziyaret-haric', '1'); else localStorage.removeItem('ziyaret-haric'); }
    haric = localStorage.getItem('ziyaret-haric') === '1';
  } catch (e) {}

  var id = '';
  for (var i = 0; i < 16; i++) id += 'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 36));
  function gonder(v) {
    v.id = id;
    try { navigator.sendBeacon(URL, new Blob([JSON.stringify(v)], { type: 'text/plain' })); } catch (e) {}
  }

  var g = { t: 'g', p: location.pathname, r: document.referrer, l: document.documentElement.lang,
            w: screen.width, h: screen.height };
  if (haric) g.x = 1;
  gonder(g);

  // Time on page counts only while the tab is visible.
  var gorunur = 0, basla = document.visibilityState === 'visible' ? Date.now() : 0;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') {
      if (basla) { gorunur += Date.now() - basla; basla = 0; }
      gonder({ t: 'a', s: Math.round(gorunur / 1000), o: olaylar });
    } else {
      basla = Date.now();
    }
  });
})();
