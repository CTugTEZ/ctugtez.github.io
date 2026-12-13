/* Field of view calculator
   Shows a target (Sun, Moon, planets, Messier objects) as it would appear through a telescope
   with an eyepiece or a camera, and works out magnification, true field, image scale and sampling.
   Sky orientation: north up, east left (as on a sky chart). Angles are kept in arcseconds. */
(function () {
  const root = document.querySelector('[data-fov]');
  if (!root) return;

  const TR = document.documentElement.lang === 'tr';
  const L = (en, tr) => (TR ? tr : en);
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => Array.prototype.slice.call(root.querySelectorAll(s));
  const RAD = 206264.806;                      // arcseconds per radian
  const MOON_MEAN = 1865;                      // mean apparent diameter of the Moon, arcsec

  function nf(x, d) {
    return x.toLocaleString(TR ? 'tr-TR' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function num(x) {                            // sensible number of decimals
    const a = Math.abs(x);
    return nf(x, a >= 100 ? 0 : a >= 10 ? 1 : 2);
  }
  function trim(x) {                           // 25 -> "25", 6.3 -> "6.3", 2.25 -> "2.25"
    return nf(x, Math.abs(x - Math.round(x)) < 1e-9 ? 0 : Math.abs(x * 10 - Math.round(x * 10)) < 1e-9 ? 1 : 2);
  }
  function an(n) {                             // "an 80 mm", "a 200 mm"
    const t = String(Math.round(n));
    return /^8|^1[18]$|^1[18]\d{3}$/.test(t) ? 'an ' : 'a ';
  }
  function ang(a) {                            // arcsec -> 1.25° / 12.3′ / 4.5″
    if (a >= 5400) return nf(a / 3600, a >= 36000 ? 1 : 2) + '°';
    if (a >= 90) return nf(a / 60, a >= 600 ? 0 : 1) + '′';
    return nf(a, a >= 10 ? 0 : 1) + '″';
  }

  /* ------------------------------------------------------------ catalogue */

  // Solar System: apparent diameter range in arcsec (min, max, typical).
  // d1: diameter at 1 au and r: distance from the Sun in au, used to work out the phase.
  const SOLAR = [
    { id: 'sun', en: 'Sun', tr: 'Güneş', min: 1888, max: 1952, def: 1920 },
    { id: 'moon', en: 'Moon', tr: 'Ay', min: 1764, max: 2010, def: 1865 },
    { id: 'mercury', en: 'Mercury', tr: 'Merkür', min: 4.5, max: 13, def: 7, d1: 6.74, r: 0.387 },
    { id: 'venus', en: 'Venus', tr: 'Venüs', min: 9.7, max: 66, def: 25, d1: 16.68, r: 0.723 },
    { id: 'mars', en: 'Mars', tr: 'Mars', min: 3.5, max: 25.1, def: 12, d1: 9.36, r: 1.524 },
    { id: 'jupiter', en: 'Jupiter', tr: 'Jüpiter', min: 29.8, max: 50.1, def: 44 },
    { id: 'saturn', en: 'Saturn', tr: 'Satürn', min: 14.5, max: 20.1, def: 18 },
    { id: 'uranus', en: 'Uranus', tr: 'Uranüs', min: 3.3, max: 4.1, def: 3.7 },
    { id: 'neptune', en: 'Neptune', tr: 'Neptün', min: 2.2, max: 2.4, def: 2.3 }
  ];

  const TYPES = {
    OC: ['Open cluster', 'Açık yıldız kümesi'], GC: ['Globular cluster', 'Küresel yıldız kümesi'],
    SG: ['Spiral galaxy', 'Sarmal gökada'], EG: ['Elliptical galaxy', 'Eliptik gökada'],
    LG: ['Lenticular galaxy', 'Mercek biçimli gökada'], IG: ['Irregular galaxy', 'Düzensiz gökada'],
    EN: ['Emission nebula', 'Salma bulutsusu'], RN: ['Reflection nebula', 'Yansıma bulutsusu'],
    PN: ['Planetary nebula', 'Gezegenimsi bulutsu'], SNR: ['Supernova remnant', 'Süpernova kalıntısı'],
    DS: ['Double star', 'Çift yıldız'], SC: ['Star cloud', 'Yıldız bulutu'], AS: ['Asterism', 'Yıldız dizilimi']
  };
  const CONS = {
    And: ['Andromeda', 'Andromeda'], Aqr: ['Aquarius', 'Kova'], Aur: ['Auriga', 'Arabacı'],
    Cnc: ['Cancer', 'Yengeç'], CVn: ['Canes Venatici', 'Av Köpekleri'], CMa: ['Canis Major', 'Büyük Köpek'],
    Cap: ['Capricornus', 'Oğlak'], Cas: ['Cassiopeia', 'Kraliçe'], Cet: ['Cetus', 'Balina'],
    Com: ['Coma Berenices', 'Berenis’in Saçı'], Cyg: ['Cygnus', 'Kuğu'], Dra: ['Draco', 'Ejderha'],
    Gem: ['Gemini', 'İkizler'], Her: ['Hercules', 'Herkül'], Hya: ['Hydra', 'Suyılanı'],
    Leo: ['Leo', 'Aslan'], Lep: ['Lepus', 'Tavşan'], Lyr: ['Lyra', 'Çalgı'], Mon: ['Monoceros', 'Tekboynuz'],
    Oph: ['Ophiuchus', 'Yılancı'], Ori: ['Orion', 'Avcı'], Peg: ['Pegasus', 'Kanatlı At'],
    Per: ['Perseus', 'Kahraman'], Psc: ['Pisces', 'Balıklar'], Pup: ['Puppis', 'Kıç'],
    Sge: ['Sagitta', 'Okçuk'], Sgr: ['Sagittarius', 'Yay'], Sco: ['Scorpius', 'Akrep'],
    Sct: ['Scutum', 'Kalkan'], Ser: ['Serpens', 'Yılan'], Tau: ['Taurus', 'Boğa'],
    Tri: ['Triangulum', 'Üçgen'], UMa: ['Ursa Major', 'Büyük Ayı'], Vir: ['Virgo', 'Başak'],
    Vul: ['Vulpecula', 'Tilkicik']
  };

  // Messier objects: [number, type, constellation, V mag, size major (′), size minor (′), position angle (°), name EN, name TR]
  // Sizes and magnitudes are rounded catalogue values; position angles are only given where they matter.
  const MESSIER = [
    [1, 'SNR', 'Tau', 8.4, 6, 4, 125, 'Crab Nebula', 'Yengeç Bulutsusu'],
    [2, 'GC', 'Aqr', 6.5, 16, 16], [3, 'GC', 'CVn', 6.2, 18, 18], [4, 'GC', 'Sco', 5.6, 36, 36],
    [5, 'GC', 'Ser', 5.6, 23, 23],
    [6, 'OC', 'Sco', 4.2, 25, 25, 0, 'Butterfly Cluster', 'Kelebek Kümesi'],
    [7, 'OC', 'Sco', 3.3, 80, 80, 0, 'Ptolemy Cluster', 'Ptolemaios Kümesi'],
    [8, 'EN', 'Sgr', 6.0, 90, 40, 70, 'Lagoon Nebula', 'Lagün Bulutsusu'],
    [9, 'GC', 'Oph', 7.7, 12, 12], [10, 'GC', 'Oph', 6.6, 20, 20],
    [11, 'OC', 'Sct', 6.3, 14, 14, 0, 'Wild Duck Cluster', 'Yaban Ördeği Kümesi'],
    [12, 'GC', 'Oph', 6.7, 16, 16],
    [13, 'GC', 'Her', 5.8, 20, 20, 0, 'Hercules Cluster', 'Herkül Kümesi'],
    [14, 'GC', 'Oph', 7.6, 11, 11], [15, 'GC', 'Peg', 6.2, 18, 18],
    [16, 'EN', 'Ser', 6.0, 35, 28, 0, 'Eagle Nebula', 'Kartal Bulutsusu'],
    [17, 'EN', 'Sgr', 6.0, 20, 15, 120, 'Omega Nebula', 'Omega Bulutsusu'],
    [18, 'OC', 'Sgr', 7.5, 9, 9], [19, 'GC', 'Oph', 6.8, 17, 17],
    [20, 'EN', 'Sgr', 6.3, 28, 28, 0, 'Trifid Nebula', 'Trifid Bulutsusu'],
    [21, 'OC', 'Sgr', 6.5, 13, 13], [22, 'GC', 'Sgr', 5.1, 32, 32], [23, 'OC', 'Sgr', 6.9, 27, 27],
    [24, 'SC', 'Sgr', 4.6, 90, 40, 30, 'Sagittarius Star Cloud', 'Yay Yıldız Bulutu'],
    [25, 'OC', 'Sgr', 4.6, 32, 32], [26, 'OC', 'Sct', 8.0, 15, 15],
    [27, 'PN', 'Vul', 7.5, 8, 5.7, 125, 'Dumbbell Nebula', 'Halter Bulutsusu'],
    [28, 'GC', 'Sgr', 6.8, 11, 11], [29, 'OC', 'Cyg', 7.1, 7, 7], [30, 'GC', 'Cap', 7.2, 12, 12],
    [31, 'SG', 'And', 3.4, 178, 63, 35, 'Andromeda Galaxy', 'Andromeda Gökadası'],
    [32, 'EG', 'And', 8.1, 8, 6, 170],
    [33, 'SG', 'Tri', 5.7, 73, 45, 23, 'Triangulum Galaxy', 'Üçgen Gökadası'],
    [34, 'OC', 'Per', 5.5, 35, 35], [35, 'OC', 'Gem', 5.3, 28, 28], [36, 'OC', 'Aur', 6.3, 12, 12],
    [37, 'OC', 'Aur', 6.2, 24, 24], [38, 'OC', 'Aur', 7.4, 21, 21], [39, 'OC', 'Cyg', 4.6, 32, 32],
    [40, 'DS', 'UMa', 8.4, 0.9, 0.9, 0, 'Winnecke 4', 'Winnecke 4'],
    [41, 'OC', 'CMa', 4.6, 38, 38],
    [42, 'EN', 'Ori', 4.0, 85, 60, 0, 'Orion Nebula', 'Orion Bulutsusu'],
    [43, 'EN', 'Ori', 9.0, 20, 15, 0, 'De Mairan’s Nebula', 'De Mairan Bulutsusu'],
    [44, 'OC', 'Cnc', 3.7, 95, 95, 0, 'Beehive Cluster', 'Arı Kovanı Kümesi'],
    [45, 'OC', 'Tau', 1.6, 110, 110, 0, 'Pleiades', 'Ülker'],
    [46, 'OC', 'Pup', 6.1, 27, 27], [47, 'OC', 'Pup', 4.4, 30, 30], [48, 'OC', 'Hya', 5.8, 54, 54],
    [49, 'EG', 'Vir', 8.4, 9, 7.5, 155], [50, 'OC', 'Mon', 5.9, 16, 16],
    [51, 'SG', 'CVn', 8.4, 11, 7, 163, 'Whirlpool Galaxy', 'Girdap Gökadası'],
    [52, 'OC', 'Cas', 7.3, 13, 13], [53, 'GC', 'Com', 7.6, 13, 13], [54, 'GC', 'Sgr', 7.6, 12, 12],
    [55, 'GC', 'Sgr', 6.3, 19, 19], [56, 'GC', 'Lyr', 8.3, 8.8, 8.8],
    [57, 'PN', 'Lyr', 8.8, 1.4, 1.0, 60, 'Ring Nebula', 'Halka Bulutsusu'],
    [58, 'SG', 'Vir', 9.7, 5.9, 4.7, 95], [59, 'EG', 'Vir', 9.6, 5.4, 3.7, 165],
    [60, 'EG', 'Vir', 8.8, 7.4, 6, 105], [61, 'SG', 'Vir', 9.7, 6.5, 5.8, 0],
    [62, 'GC', 'Oph', 6.5, 15, 15],
    [63, 'SG', 'CVn', 8.6, 12.6, 7.2, 104, 'Sunflower Galaxy', 'Ayçiçeği Gökadası'],
    [64, 'SG', 'Com', 8.5, 10.7, 5.1, 115, 'Black Eye Galaxy', 'Kara Göz Gökadası'],
    [65, 'SG', 'Leo', 9.3, 8.7, 2.2, 174], [66, 'SG', 'Leo', 8.9, 9.1, 4.2, 173],
    [67, 'OC', 'Cnc', 6.1, 30, 30], [68, 'GC', 'Hya', 7.8, 11, 11], [69, 'GC', 'Sgr', 7.6, 7.1, 7.1],
    [70, 'GC', 'Sgr', 7.9, 7.8, 7.8], [71, 'GC', 'Sge', 8.2, 7.2, 7.2], [72, 'GC', 'Aqr', 9.3, 5.9, 5.9],
    [73, 'AS', 'Aqr', 9.0, 2.8, 2.8],
    [74, 'SG', 'Psc', 9.4, 10.5, 9.5, 0, 'Phantom Galaxy', 'Hayalet Gökada'],
    [75, 'GC', 'Sgr', 8.5, 6.8, 6.8],
    [76, 'PN', 'Per', 10.1, 2.7, 1.8, 40, 'Little Dumbbell Nebula', 'Küçük Halter Bulutsusu'],
    [77, 'SG', 'Cet', 8.9, 7, 6, 70],
    [78, 'RN', 'Ori', 8.3, 8, 6, 0],
    [79, 'GC', 'Lep', 7.7, 9.6, 9.6], [80, 'GC', 'Sco', 7.3, 10, 10],
    [81, 'SG', 'UMa', 6.9, 26.9, 14.1, 157, 'Bode’s Galaxy', 'Bode Gökadası'],
    [82, 'IG', 'UMa', 8.4, 11.2, 4.3, 65, 'Cigar Galaxy', 'Puro Gökadası'],
    [83, 'SG', 'Hya', 7.5, 12.9, 11.5, 45, 'Southern Pinwheel Galaxy', 'Güney Fırıldak Gökadası'],
    [84, 'EG', 'Vir', 9.1, 6.5, 5.6, 135], [85, 'LG', 'Com', 9.1, 7.1, 5.5, 10],
    [86, 'EG', 'Vir', 8.9, 8.9, 5.8, 130],
    [87, 'EG', 'Vir', 8.6, 8.3, 6.6, 0, 'Virgo A', 'Başak A'],
    [88, 'SG', 'Com', 9.6, 6.9, 3.7, 142], [89, 'EG', 'Vir', 9.8, 5.1, 5.1],
    [90, 'SG', 'Vir', 9.5, 9.5, 4.4, 23], [91, 'SG', 'Com', 10.2, 5.4, 4.3, 110],
    [92, 'GC', 'Her', 6.4, 14, 14], [93, 'OC', 'Pup', 6.0, 22, 22],
    [94, 'SG', 'CVn', 8.2, 11.2, 9.1, 105], [95, 'SG', 'Leo', 9.7, 7.4, 5, 50],
    [96, 'SG', 'Leo', 9.2, 7.6, 5.2, 170],
    [97, 'PN', 'UMa', 9.9, 3.4, 3.3, 0, 'Owl Nebula', 'Baykuş Bulutsusu'],
    [98, 'SG', 'Com', 10.1, 9.8, 2.8, 153], [99, 'SG', 'Com', 9.9, 5.4, 4.7, 0],
    [100, 'SG', 'Com', 9.3, 7.4, 6.3, 0],
    [101, 'SG', 'UMa', 7.9, 28.8, 26.9, 0, 'Pinwheel Galaxy', 'Fırıldak Gökadası'],
    [102, 'LG', 'Dra', 9.9, 6.5, 3.1, 128, 'Spindle Galaxy', 'İğ Gökadası'],
    [103, 'OC', 'Cas', 7.4, 6, 6],
    [104, 'SG', 'Vir', 8.0, 8.7, 3.5, 90, 'Sombrero Galaxy', 'Sombrero Gökadası'],
    [105, 'EG', 'Leo', 9.3, 5.4, 4.8, 0], [106, 'SG', 'CVn', 8.4, 18.6, 7.2, 160],
    [107, 'GC', 'Oph', 7.9, 13, 13], [108, 'SG', 'UMa', 10.0, 8.7, 2.2, 79],
    [109, 'SG', 'UMa', 9.8, 7.6, 4.7, 23], [110, 'EG', 'And', 8.5, 21.9, 11, 170]
  ];

  const OBJECTS = {};
  SOLAR.forEach(function (o) { o.kind = 'solar'; OBJECTS[o.id] = o; });
  MESSIER.forEach(function (m) {
    const o = { id: 'm' + m[0], n: m[0], kind: 'dso', type: m[1], con: m[2], mag: m[3],
                maj: m[4] * 60, min: m[5] * 60, pa: m[6] || 0, en: m[7] || '', tr: m[8] || '' };
    OBJECTS[o.id] = o;
  });
  function objName(o) {
    if (o.kind === 'solar') return L(o.en, o.tr);
    const nm = L(o.en, o.tr);
    return 'M' + o.n + (nm ? ' (' + nm + ')' : '');
  }

  /* ------------------------------------------------------------ equipment presets */
  const SCOPES = [
    ['70/700 ' + L('refractor', 'mercekli'), 700, 70],
    ['80/480 ' + L('ED refractor', 'ED mercekli'), 480, 80],
    ['102/1300 Maksutov', 1300, 102],
    ['127/1500 Maksutov', 1500, 127],
    ['130/650 Newton', 650, 130],
    ['150/750 Newton', 750, 150],
    ['200/1200 Dobson', 1200, 200],
    ['203/2032 Schmidt–Cassegrain (8″)', 2032, 203],
    ['254/1200 Dobson (10″)', 1200, 254],
    ['280/2800 Schmidt–Cassegrain (11″)', 2800, 280],
    ['356/3910 Schmidt–Cassegrain (14″)', 3910, 356]
  ];
  const EYEPIECES = [
    ['Plössl 32 mm (52°)', 32, 52], ['Plössl 25 mm (52°)', 25, 52], ['Plössl 15 mm (52°)', 15, 52],
    ['Plössl 10 mm (52°)', 10, 52], ['Plössl 6 mm (52°)', 6, 52],
    [L('Wide angle', 'Geniş açılı') + ' 24 mm (68°)', 24, 68], [L('Wide angle', 'Geniş açılı') + ' 16 mm (68°)', 16, 68],
    [L('Ultra wide', 'Çok geniş açılı') + ' 13 mm (82°)', 13, 82], [L('Ultra wide', 'Çok geniş açılı') + ' 9 mm (100°)', 9, 100],
    [L('Planetary', 'Gezegen') + ' 5 mm (60°)', 5, 60]
  ];
  const CAMERAS = [
    ['ZWO ASI120MC/MM', 1280, 960, 3.75], ['ZWO ASI224MC', 1304, 976, 3.75], ['ZWO ASI462MC', 1936, 1096, 2.9],
    ['ZWO ASI533MC Pro', 3008, 3008, 3.76], ['ZWO ASI294MC Pro', 4144, 2822, 4.63],
    ['ZWO ASI2600MC Pro', 6248, 4176, 3.76], ['ZWO ASI6200MC Pro', 9576, 6388, 3.76],
    ['APS-C 24 MP (Canon)', 6000, 4000, 3.72], ['APS-C 24 MP (Nikon, Sony)', 6000, 4000, 3.92],
    [L('Full frame 24 MP', 'Tam kare 24 MP'), 6000, 4000, 5.95], ['Micro Four Thirds 20 MP', 5184, 3888, 3.34]
  ];
  const PRESETS = {
    scope: { list: SCOPES, fields: ['fl', 'ap'] },
    eyepiece: { list: EYEPIECES, fields: ['efl', 'afov'] },
    camera: { list: CAMERAS, fields: ['pw', 'ph', 'px'] }
  };

  /* ------------------------------------------------------------ form */
  const el = {
    object: $('[data-fov-object]'), info: $('[data-fov-info]'), canvas: $('[data-fov-canvas]'),
    caption: $('[data-fov-caption]'), warn: $('[data-fov-warn]'), results: $('[data-fov-results]'), notes: $('[data-fov-notes]')
  };
  const inp = {};
  $$('[data-fov-in]').forEach(function (i) { inp[i.dataset.fovIn] = i; });
  const out = {};
  $$('[data-fov-out]').forEach(function (o) { out[o.dataset.fovOut] = o; });
  const row = {};
  $$('[data-fov-row]').forEach(function (r) { row[r.dataset.fovRow] = r; });
  let mode = 'eyepiece';
  // the tool keeps its own settings; stop the browser from refilling the form on reload behind its back
  $$('input, select').forEach(function (e) { e.setAttribute('autocomplete', 'off'); });

  function option(value, text) {
    const o = document.createElement('option');
    o.value = value; o.textContent = text;
    return o;
  }
  (function fillObjects() {
    const g1 = document.createElement('optgroup');
    g1.label = L('Solar System', 'Güneş Sistemi');
    SOLAR.forEach(function (o) { g1.appendChild(option(o.id, objName(o))); });
    const g2 = document.createElement('optgroup');
    g2.label = L('Messier catalogue', 'Messier kataloğu');
    MESSIER.forEach(function (m) { g2.appendChild(option('m' + m[0], objName(OBJECTS['m' + m[0]]))); });
    el.object.appendChild(g1); el.object.appendChild(g2);
  })();
  Object.keys(PRESETS).forEach(function (k) {
    const sel = $('[data-fov-preset="' + k + '"]');
    PRESETS[k].sel = sel;
    PRESETS[k].list.forEach(function (p, i) { sel.appendChild(option(String(i), p[0])); });
    sel.appendChild(option('custom', L('Custom (enter below)', 'Özel (aşağıya girin)')));
    sel.addEventListener('change', function () {
      if (sel.value !== 'custom') {
        const p = PRESETS[k].list[+sel.value];
        PRESETS[k].fields.forEach(function (f, j) { inp[f].value = p[j + 1]; });
      }
      update();
    });
  });
  // typing a value by hand switches the preset to "Custom" unless it still matches one
  function syncPreset(k) {
    const P = PRESETS[k];
    const vals = P.fields.map(function (f) { return parseFloat(inp[f].value); });
    const i = P.list.findIndex(function (p) { return P.fields.every(function (f, j) { return Math.abs(p[j + 1] - vals[j]) < 1e-6; }); });
    P.sel.value = i >= 0 ? String(i) : 'custom';
  }

  // the diameter slider runs from the object's smallest to its largest apparent size
  function sizeOf(o) {
    const t = +inp.size.value / 1000;
    return o.min + (o.max - o.min) * t;
  }
  function setSizeSlider(o) {
    inp.size.value = Math.round((o.def - o.min) / (o.max - o.min) * 1000);
  }

  /* ------------------------------------------------------------ state (kept between visits) */
  const KEY = 'fov-tool-v1';
  function save() {
    const s = { mode: mode, object: el.object.value };
    Object.keys(inp).forEach(function (k) { s[k] = inp[k].type === 'checkbox' ? inp[k].checked : inp[k].value; });
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ }
  }
  function restore() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    if (!s) {
      el.object.value = 'jupiter';
      setSizeSlider(OBJECTS.jupiter);
      PRESETS.scope.sel.value = '6';
      PRESETS.eyepiece.sel.value = '1';
      PRESETS.camera.sel.value = '3';
      return;
    }
    if (OBJECTS[s.object]) el.object.value = s.object;
    Object.keys(inp).forEach(function (k) {
      if (!(k in s)) return;
      if (inp[k].type === 'checkbox') inp[k].checked = !!s[k]; else inp[k].value = s[k];
    });
    setMode(s.mode === 'camera' ? 'camera' : 'eyepiece', true);
    Object.keys(PRESETS).forEach(syncPreset);
  }

  function setMode(m, quiet) {
    mode = m;
    $$('[data-fov-mode]').forEach(function (b) {
      const on = b.dataset.fovMode === m;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $$('[data-fov-panel]').forEach(function (p) { p.hidden = p.dataset.fovPanel !== m; });
    if (!quiet) { update(); if (window.ziyaretIsaret) window.ziyaretIsaret('fov.mod.' + m); }
  }
  $$('[data-fov-mode]').forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.fovMode); }); });

  el.object.addEventListener('change', function () {
    if (window.ziyaretIsaret) window.ziyaretIsaret('fov.nesne.' + el.object.value);
    const o = OBJECTS[el.object.value];
    if (o.kind === 'solar') setSizeSlider(o);
    update();
  });
  Object.keys(inp).forEach(function (k) {
    inp[k].addEventListener(inp[k].tagName === 'SELECT' || inp[k].type === 'checkbox' ? 'change' : 'input', function () {
      const of = inp[k].dataset.fovOf;
      if (of) syncPreset(of);
      update();
    });
  });

  /* ------------------------------------------------------------ optics */
  function pos(x, d) { x = parseFloat(x); return isFinite(x) && x > 0 ? x : d; }

  function readSetup() {
    const o = OBJECTS[el.object.value];
    const fl = pos(inp.fl.value, 1200), ap = pos(inp.ap.value, 200);
    const factor = inp.barlow.value === 'custom' ? pos(inp.factor.value, 1) : +inp.barlow.value;
    const F = fl * factor;
    const s = { o: o, fl: fl, ap: ap, factor: factor, F: F, fr: F / ap, mode: mode,
                seeing: +inp.seeing.value, rot: mode === 'camera' ? +inp.rot.value : 0 };
    s.dawes = 116 / ap;                                 // arcsec
    s.airy = 116.9 / ap;                                // FWHM of the Airy disk at 550 nm, arcsec
    // planetary cameras keep only the sharpest video frames (lucky imaging), which beats the seeing by about 3×
    s.lucky = mode === 'camera' && o.kind === 'solar';
    const see = s.lucky ? s.seeing / 3 : s.seeing;
    s.fwhm = Math.sqrt(see * see + s.airy * s.airy);
    s.limit = 2.7 + 5 * Math.log10(ap);                 // visual limiting magnitude, rough
    if (mode === 'eyepiece') {
      s.efl = pos(inp.efl.value, 25); s.afov = pos(inp.afov.value, 52);
      s.stop = parseFloat(inp.stop.value) > 0 ? parseFloat(inp.stop.value) : 0;
      s.mag = F / s.efl;
      s.tfov = s.stop ? 2 * Math.atan(s.stop / (2 * F)) * RAD : s.afov * 3600 / s.mag;
      s.exit = ap / s.mag;
      s.viewW = s.viewH = s.tfov;
    } else {
      s.pw = Math.round(pos(inp.pw.value, 3008)); s.ph = Math.round(pos(inp.ph.value, 3008)); s.px = pos(inp.px.value, 3.76);
      s.sw = s.pw * s.px / 1000; s.sh = s.ph * s.px / 1000;
      s.viewW = 2 * Math.atan(s.sw / (2 * F)) * RAD;
      s.viewH = 2 * Math.atan(s.sh / (2 * F)) * RAD;
      s.diag = 2 * Math.atan(Math.hypot(s.sw, s.sh) / (2 * F)) * RAD;
      s.scale = s.px / F * RAD / 1000;                  // arcsec per pixel
    }
    // the target's own appearance
    if (o.kind === 'solar') {
      s.size = sizeOf(o);
      s.objW = o.id === 'saturn' ? s.size * 2.27 : s.size;
      s.objH = o.id === 'saturn' ? s.objW * Math.max(Math.abs(Math.sin(+inp.tilt.value * Math.PI / 180)), 0.9 / 2.27) : s.size;
      if (o.id === 'moon') {
        const e = +inp.phase.value * Math.PI / 180;
        s.k = (1 - Math.cos(e)) / 2;
        s.litRight = +inp.phase.value <= 180;
      } else if (o.d1) {                                // phase from the distance implied by the size
        const d = o.d1 / s.size;
        const c = Math.max(-1, Math.min(1, (o.r * o.r + d * d - 1) / (2 * o.r * d)));
        s.k = (1 + c) / 2;
        s.litRight = true;
      }
    } else {
      s.objW = o.maj; s.objH = o.min;
    }
    return s;
  }

  function moonPhaseName(e) {
    const k = (1 - Math.cos(e * Math.PI / 180)) / 2;
    if (k < 0.03) return L('new Moon', 'yeni ay');
    if (k > 0.97) return L('full Moon', 'dolunay');
    if (Math.abs(e - 90) < 6) return L('first quarter', 'ilk dördün');
    if (Math.abs(e - 270) < 6) return L('last quarter', 'son dördün');
    const wax = e < 180;
    if (k < 0.5) return wax ? L('waxing crescent', 'büyüyen hilal') : L('waning crescent', 'küçülen hilal');
    return wax ? L('waxing gibbous', 'büyüyen şişkin ay') : L('waning gibbous', 'küçülen şişkin ay');
  }

  // Saturn's ring tilt as seen from Earth on a given date (the Saturnicentric latitude of the Earth).
  // Planet positions from JPL's approximate Keplerian elements (Standish), good to a few arcminutes
  // for 1800–2050; ring pole from the IAU. Positive: we see the north face of the rings.
  function saturnRingTilt(date) {
    const T = (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525, D = Math.PI / 180;
    function helio(el) {                    // [a, e, I, L, perihelion, node] + rates per century
      const v = el.map(function (x) { return x[0] + x[1] * T; });
      const a = v[0], e = v[1], I = v[2] * D, w = (v[4] - v[5]) * D, O = v[5] * D;
      let M = ((v[3] - v[4]) % 360) * D, E = M;
      for (let i = 0; i < 8; i++) E = E - (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
      const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), cI = Math.cos(I), sI = Math.sin(I);
      return [(cw * cO - sw * sO * cI) * x + (-sw * cO - cw * sO * cI) * y,
              (cw * sO + sw * cO * cI) * x + (-sw * sO + cw * cO * cI) * y,
              (sw * sI) * x + (cw * sI) * y];
    }
    const earth = helio([[1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668],
                         [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0, 0]]);
    const sat = helio([[9.53667594, -0.0012506], [0.05386179, -0.00050991], [2.48599187, 0.00193609],
                       [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794]]);
    const eps = 23.43928 * D;
    let gx = earth[0] - sat[0], gy = earth[1] - sat[1], gz = earth[2] - sat[2];      // Saturn -> Earth, ecliptic
    const ey = gy * Math.cos(eps) - gz * Math.sin(eps), ez = gy * Math.sin(eps) + gz * Math.cos(eps);
    gy = ey; gz = ez;                                                                 // now equatorial
    const a0 = (40.589 - 0.036 * T) * D, d0 = (83.537 - 0.004 * T) * D;
    const n = [Math.cos(d0) * Math.cos(a0), Math.cos(d0) * Math.sin(a0), Math.sin(d0)];
    return Math.asin((n[0] * gx + n[1] * gy + n[2] * gz) / Math.hypot(gx, gy, gz)) / D;
  }

  /* ------------------------------------------------------------ drawing helpers */
  function rng(seed) {                                  // small deterministic generator (xorshift)
    let a = (seed * 2654435761) >>> 0 || 1;
    return function () { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
  }
  function gauss(r) { return Math.sqrt(-2 * Math.log(r() + 1e-12)) * Math.cos(2 * Math.PI * r()); }
  function glow(c, x, y, r, rgb, a) {
    if (!(r > 0.05)) return;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill();
  }
  function profile(c, x, y, r, rgb, stops) {          // radial gradient with several (offset, alpha) stops
    if (!(r > 0.05)) return;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    stops.forEach(function (st) { g.addColorStop(st[0], 'rgba(' + rgb + ',' + st[1] + ')'); });
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill();
  }
  // point sources (stars, small moons) are collected and drawn after the blur, as seeing disks:
  // a blur would otherwise spread a one-pixel star until it vanished, while a real star stays visible
  let points = [];
  function point(c, x, y, r, rgb, a) {
    const m = c.getTransform();
    points.push([m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f, r, rgb, a]);
  }
  // a star: size and brightness depend on magnitude, not on the zoom
  function star(c, x, y, m, rgb, dpr) {
    const b = Math.max(0.12, Math.min(1, Math.pow(10, -0.4 * (m - 7))));
    const r = dpr * Math.max(0.55, Math.min(3.2, 0.7 + (9 - m) * 0.32));
    point(c, x, y, r, rgb || '240,244,255', Math.min(1, 0.35 + b));
  }
  function starColor(r) {
    const u = r();
    return u < 0.55 ? '235,240,255' : u < 0.8 ? '205,220,255' : u < 0.93 ? '255,236,205' : '255,205,165';
  }
  // darkens the unlit part of a disk. k: lit fraction, lit on the right if litRight
  function phaseShadow(c, R, Ry, k, litRight, rgba) {
    if (k > 0.995) return;
    const d = litRight ? -1 : 1, e = d * (2 * k - 1), n = 48;
    c.beginPath();
    for (let i = 0; i <= n; i++) {                    // dark limb, top to bottom
      const t = -Math.PI / 2 + Math.PI * i / n;
      c.lineTo(d * R * Math.cos(t), Ry * Math.sin(t));
    }
    for (let i = 0; i <= n; i++) {                    // terminator, bottom to top
      const t = Math.PI / 2 - Math.PI * i / n;
      c.lineTo(e * R * Math.cos(t), Ry * Math.sin(t));
    }
    c.closePath();
    c.fillStyle = rgba;
    c.fill();
  }
  function ellipsePath(c, rx, ry) { c.beginPath(); c.ellipse(0, 0, Math.max(rx, 0.01), Math.max(ry, 0.01), 0, 0, 2 * Math.PI); }

  /* ------------------------------------------------------------ targets
     Every draw function works in a frame centred on the target, x to the west (right), y to the south (down),
     with s device pixels per arcsecond. The renderings are illustrations, not photographs. */

  function drawSun(c, s, st) {
    const R = st.size / 2 * s;
    const g = c.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, '#FFF9EC'); g.addColorStop(0.6, '#FFEFCB'); g.addColorStop(0.88, '#F9D18E');
    g.addColorStop(0.97, '#EFAF63'); g.addColorStop(1, '#E39A4E');
    c.fillStyle = g; ellipsePath(c, R, R); c.fill();
    const r = rng(1919);
    for (let i = 0; i < 4; i++) {                     // sunspot groups in the activity belts
      const lat = (r() < 0.5 ? -1 : 1) * (0.18 + r() * 0.22), lon = r() * 1.6 - 0.8;
      const x = Math.sin(lon) * Math.cos(Math.asin(lat)) * R, y = lat * R;
      const fore = Math.cos(lon);                      // foreshortening towards the limb
      const n = 2 + Math.floor(r() * 4);
      for (let j = 0; j < n; j++) {
        const sx = x + (r() - 0.5) * 0.08 * R, sy = y + (r() - 0.5) * 0.03 * R, sz = (0.006 + r() * 0.014) * R;
        c.save(); c.translate(sx, sy); c.scale(fore, 1);
        glow(c, 0, 0, sz * 2.4, '150,95,45', 0.55);
        c.fillStyle = 'rgba(55,30,20,.9)'; c.beginPath(); c.arc(0, 0, sz, 0, 2 * Math.PI); c.fill();
        c.restore();
      }
    }
  }

  function drawMoon(c, s, st) {
    const R = st.size / 2 * s;
    const g = c.createRadialGradient(-0.2 * R, -0.2 * R, 0, 0, 0, R);
    g.addColorStop(0, '#E4E0D8'); g.addColorStop(1, '#BDB8AF');
    c.fillStyle = g; ellipsePath(c, R, R); c.fill();
    c.save(); ellipsePath(c, R, R); c.clip();
    // maria as seen with the naked eye from the northern hemisphere: [x, y, rx, ry] in lunar radii
    const maria = [[-0.62, -0.08, 0.3, 0.42], [-0.33, -0.42, 0.27, 0.22], [0.17, -0.38, 0.16, 0.15], [0.33, -0.1, 0.2, 0.17],
                   [0.7, -0.28, 0.1, 0.12], [0.56, 0.15, 0.12, 0.17], [0.37, 0.27, 0.09, 0.09], [-0.17, 0.34, 0.17, 0.13],
                   [-0.45, 0.4, 0.09, 0.09], [-0.25, -0.72, 0.14, 0.05], [0.05, -0.75, 0.15, 0.05], [0.32, -0.7, 0.12, 0.05],
                   [-0.1, -0.08, 0.1, 0.12]];
    const r = rng(77);
    maria.forEach(function (m) {                      // each mare is built from overlapping soft patches
      for (let i = 0; i < 16; i++) {
        const x = (m[0] + gauss(r) * m[2] * 0.4) * R, y = (m[1] + gauss(r) * m[3] * 0.4) * R;
        c.save(); c.translate(x, y); c.scale(1, m[3] / m[2]);
        glow(c, 0, 0, m[2] * R * (0.35 + r() * 0.4), '88,90,98', 0.2);
        c.restore();
      }
    });
    // craters: many small, few large; each has a darker floor, a sunlit inner wall and a shadowed one,
    // squeezed towards the limb. They only show once they are a few pixels across.
    const sun = st.litRight ? 0 : Math.PI;            // direction the light comes from
    for (let i = 0; i < 900; i++) {
      const a = r() * 2 * Math.PI, d = Math.sqrt(r()) * 0.985;
      const cr = 0.0025 * Math.pow(20, Math.pow(r(), 3)) * R;
      if (cr < 1.2) continue;
      const x = Math.cos(a) * d * R, y = Math.sin(a) * d * R, sq = Math.sqrt(1 - d * d);
      c.save(); c.translate(x, y); c.rotate(a); c.scale(Math.max(sq, 0.15), 1); c.rotate(-a);
      glow(c, 0, 0, cr * 1.2, '90,90,98', 0.16);
      c.lineWidth = cr * 0.28;
      c.strokeStyle = 'rgba(255,253,246,.17)';        // inner wall facing the Sun (on the far side of the floor)
      c.beginPath(); c.arc(0, 0, cr * 0.86, sun + Math.PI - 1.2, sun + Math.PI + 1.2); c.stroke();
      c.strokeStyle = 'rgba(50,50,58,.2)';           // the wall in shadow
      c.beginPath(); c.arc(0, 0, cr * 0.86, sun - 1.1, sun + 1.1); c.stroke();
      c.restore();
    }
    // Tycho with its rays, Copernicus, Kepler, Aristarchus
    const ty = [-0.12, 0.72];
    c.strokeStyle = 'rgba(245,243,236,.07)'; c.lineWidth = Math.max(1, 0.01 * R);
    for (let i = 0; i < 14; i++) {
      const a = r() * 2 * Math.PI, l = (0.4 + r() * 0.9) * R;
      c.beginPath(); c.moveTo(ty[0] * R, ty[1] * R); c.lineTo(ty[0] * R + Math.cos(a) * l, ty[1] * R + Math.sin(a) * l); c.stroke();
    }
    [[ty, 0.035, 0.9], [[-0.33, -0.1], 0.03, 0.6], [[-0.5, -0.03], 0.018, 0.6], [[-0.72, -0.33], 0.016, 0.95]].forEach(function (k) {
      glow(c, k[0][0] * R, k[0][1] * R, k[1] * R * 2, '255,253,248', k[2]);
    });
    c.restore();
    // limb darkening is weak on the Moon; a faint rim keeps the disk round
    phaseShadow(c, R * 1.002, R * 1.002, st.k, st.litRight, 'rgba(14,16,24,.94)');
  }

  function disk(c, R, Ry, stops, limb) {
    const g = c.createRadialGradient(-0.25 * R, -0.25 * Ry, 0, 0, 0, R * 1.05);
    stops.forEach(function (x) { g.addColorStop(x[0], x[1]); });
    c.fillStyle = g; ellipsePath(c, R, Ry); c.fill();
    if (limb) {
      const h = c.createRadialGradient(0, 0, R * 0.55, 0, 0, R);
      h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,' + limb + ')');
      c.save(); c.scale(1, Ry / R); c.fillStyle = h; ellipsePath(c, R, R); c.fill(); c.restore();
    }
  }

  function drawPlanet(c, s, st, dpr) {
    const id = st.o.id, R = st.size / 2 * s;
    if (R < 0.8 * dpr) {                              // smaller than a pixel: a star-like point
      star(c, 0, 0, 1, id === 'mars' ? '255,200,160' : id === 'neptune' ? '170,200,255' : '255,250,235', dpr);
      if (id !== 'jupiter' && id !== 'saturn') return;
    }
    if (id === 'mercury') {
      disk(c, R, R, [[0, '#CFC6BA'], [1, '#8E857B']], 0.3);
      phaseShadow(c, R * 1.01, R * 1.01, st.k, st.litRight, 'rgba(6,8,14,1)');
    } else if (id === 'venus') {
      disk(c, R, R, [[0, '#FFFBEF'], [1, '#E8DDC0']], 0.25);
      phaseShadow(c, R * 1.01, R * 1.01, st.k, st.litRight, 'rgba(6,8,14,1)');
    } else if (id === 'mars') {
      disk(c, R, R, [[0, '#F2A672'], [1, '#B4552E']], 0.35);
      c.save(); ellipsePath(c, R, R); c.clip();
      [[-0.2, 0.05, 0.35, 0.12], [0.25, 0.2, 0.22, 0.1], [0.05, -0.15, 0.18, 0.08], [-0.45, -0.25, 0.15, 0.07]].forEach(function (m) {
        c.save(); c.translate(m[0] * R, m[1] * R); c.scale(1, m[3] / m[2]);
        glow(c, 0, 0, m[2] * R, '110,55,40', 0.55); c.restore();
      });
      c.save(); c.translate(0, -0.86 * R); c.scale(1, 0.4); glow(c, 0, 0, 0.42 * R, '255,255,255', 0.95); c.restore();
      c.restore();
      phaseShadow(c, R * 1.01, R * 1.01, st.k, st.litRight, 'rgba(6,8,14,1)');
    } else if (id === 'jupiter') {
      const Ry = R * 0.935;
      if (R >= 0.8 * dpr) {
        c.save(); ellipsePath(c, R, Ry); c.clip();
        const g = c.createLinearGradient(0, -Ry, 0, Ry);
        [[0, '#A89B86'], [0.16, '#CDBFA4'], [0.3, '#D9CBAE'], [0.36, '#B38862'], [0.43, '#A97B55'], [0.47, '#EEE3CC'],
         [0.54, '#F0E6D0'], [0.58, '#A57A57'], [0.66, '#B38D68'], [0.72, '#D8CAAD'], [0.85, '#C9BBA0'], [1, '#A89B86']]
          .forEach(function (x) { g.addColorStop(x[0], x[1]); });
        c.fillStyle = g; c.fillRect(-R, -Ry, 2 * R, 2 * Ry);
        c.save(); c.translate(0.32 * R, 0.37 * Ry); c.scale(1, 0.5); glow(c, 0, 0, 0.13 * R, '196,112,72', 0.95); c.restore();
        c.restore();
        disk(c, R, Ry, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']], 0.45);
      }
      // the Galilean moons, here at one example configuration; diameters in km, distances in Jupiter radii
      [[3643, -5.9, 0.15], [3122, 9.4 * 0.78, -0.1], [5268, -15 * 0.62, -0.2], [4821, 26.3 * 0.93, 0.35]].forEach(function (m) {
        point(c, m[1] * R, m[2] * R, Math.max(0.7 * dpr, st.size * m[0] / 142984 / 2 * s), '242,237,226', 1);
      });
    } else if (id === 'saturn') {
      // B > 0: we see the north face and the near side of the rings passes south of (below) the globe
      const tb = +inp.tilt.value, Ry = R * 0.902, sb = Math.sin(Math.max(Math.abs(tb), 0.3) * Math.PI / 180);
      const nearBelow = tb >= 0;
      const ring = function (front) {
        c.save();
        c.beginPath();
        if (front === nearBelow) c.rect(-3 * R, 0, 6 * R, 3 * R); else c.rect(-3 * R, -3 * R, 6 * R, 3 * R);
        c.clip();
        [[2.03, 2.27, 'rgba(206,190,155,.85)'], [1.53, 1.95, 'rgba(236,222,188,.95)'], [1.24, 1.53, 'rgba(170,158,135,.35)']].forEach(function (rg) {
          c.beginPath();
          c.ellipse(0, 0, rg[1] * R, rg[1] * R * sb, 0, 0, 2 * Math.PI);
          c.ellipse(0, 0, rg[0] * R, rg[0] * R * sb, 0, 0, 2 * Math.PI, true);
          c.fillStyle = rg[2]; c.fill('evenodd');
        });
        c.restore();
      };
      if (R >= 0.8 * dpr) {
        ring(false);
        c.save(); ellipsePath(c, R, Ry); c.clip();
        const g = c.createLinearGradient(0, -Ry, 0, Ry);
        [[0, '#9C9278'], [0.25, '#D8C79E'], [0.45, '#E9DCB8'], [0.55, '#E6D6AE'], [0.62, '#CDB98D'], [0.8, '#D9C9A0'], [1, '#9C9278']]
          .forEach(function (x) { g.addColorStop(x[0], x[1]); });
        c.fillStyle = g; c.fillRect(-R, -Ry, 2 * R, 2 * Ry);
        c.restore();
        disk(c, R, Ry, [[0, 'rgba(0,0,0,0)'], [1, 'rgba(0,0,0,0)']], 0.4);
        ring(true);
      }
      // Titan, about 20 Saturn radii out
      point(c, -20.3 * 0.8 * R, (nearBelow ? 2.5 : -2.5) * R * sb, Math.max(0.7 * dpr, st.size * 5150 / 120536 / 2 * s), '243,226,194', 1);
    } else if (id === 'uranus') {
      disk(c, R, R * 0.977, [[0, '#D8F4F2'], [1, '#86C5C9']], 0.3);
    } else if (id === 'neptune') {
      disk(c, R, R * 0.983, [[0, '#9FC0FF'], [1, '#3E64C4']], 0.35);
    }
  }

  function drawGalaxy(c, s, o, r) {
    const a = o.maj / 2 * s, b = o.min / 2 * s, q = Math.max(b / a, 0.08);
    c.save(); c.rotate(-o.pa * Math.PI / 180); c.scale(q, 1);  // major axis along y; a circle of radius a becomes the galaxy
    if (o.type === 'EG') {
      profile(c, 0, 0, a, '255,238,214', [[0, 0.95], [0.06, 0.7], [0.2, 0.32], [0.5, 0.1], [1, 0]]);
    } else if (o.type === 'LG') {
      profile(c, 0, 0, a, '255,236,212', [[0, 0.95], [0.08, 0.6], [0.3, 0.2], [1, 0]]);
      c.save(); c.scale(0.5, 1); profile(c, 0, 0, a, '235,235,240', [[0, 0.3], [1, 0]]); c.restore();
    } else if (o.type === 'IG') {                     // M82: bright, patchy, with red outflows along the minor axis
      profile(c, 0, 0, a, '240,236,228', [[0, 0.9], [0.3, 0.5], [0.7, 0.15], [1, 0]]);
      for (let i = 0; i < 26; i++) {
        glow(c, (r() - 0.5) * a * 0.9, (r() - 0.5) * a * 0.9, a * (0.05 + r() * 0.12), '20,16,18', 0.5);
      }
      c.restore(); c.save(); c.rotate(-o.pa * Math.PI / 180);
      for (let i = 0; i < 40; i++) {
        const side = r() < 0.5 ? -1 : 1, d = (0.1 + r() * 0.5) * a;
        glow(c, side * d, (r() - 0.5) * 0.35 * a, a * 0.08, '255,80,95', 0.12);
      }
    } else {                                          // spiral: bulge, disk and two arms
      const edge = q < 0.32;
      profile(c, 0, 0, a, '215,225,255', [[0, 0.5], [0.25, 0.28], [0.6, 0.1], [1, 0]]);
      if (!edge) {
        for (let arm = 0; arm < 2; arm++) {
          for (let i = 0; i < 160; i++) {
            const t = i / 160, th = arm * Math.PI + t * 3.4 * Math.PI / 2 * 1.6, rr = a * (0.12 + 0.82 * t);
            const x = Math.cos(th) * rr + gauss(r) * a * 0.03, y = Math.sin(th) * rr + gauss(r) * a * 0.03;
            glow(c, x, y, a * (0.04 + 0.05 * r()), r() < 0.2 ? '255,150,170' : '200,215,255', 0.045 * (1 - t * 0.6));
          }
        }
      }
      const bulge = o.n === 104 ? 0.55 : 0.22;
      c.save(); c.scale(1 / q * Math.min(1, q * 2.2), 1);
      profile(c, 0, 0, a * bulge, '255,236,205', [[0, 0.95], [0.2, 0.65], [0.6, 0.2], [1, 0]]);
      c.restore();
      if (edge || o.n === 104 || o.n === 64) {          // dust lane (or M64's dark band)
        c.fillStyle = 'rgba(8,8,12,.6)';
        c.beginPath();
        if (o.n === 64) c.ellipse(-0.12 * a, -0.08 * a, 0.25 * a, 0.12 * a, 0.4, 0, 2 * Math.PI);
        else c.ellipse(0.12 * a, 0, 0.08 * a, a * 0.92, 0, 0, 2 * Math.PI);
        c.fill();
      }
    }
    c.restore();
    // companions that fall in the same field
    if (o.n === 31) {
      [[-3, 22, OBJECTS.m32], [20, -30, OBJECTS.m110]].forEach(function (k) {
        c.save(); c.translate(k[0] * 60 * s, k[1] * 60 * s); drawGalaxy(c, s, k[2], r); c.restore();
      });
    }
    if (o.n === 51) {                                 // NGC 5195, a few arcminutes north
      c.save(); c.translate(0.3 * 60 * s, -4.3 * 60 * s);
      profile(c, 0, 0, 1.4 * 60 * s, '255,236,210', [[0, 0.9], [0.2, 0.5], [1, 0]]);
      c.restore();
    }
  }

  function drawCluster(c, s, o, r, dpr) {
    const R = o.maj / 2 * s;
    if (o.type === 'GC') {
      profile(c, 0, 0, R, '255,240,215', [[0, 0.8], [0.12, 0.55], [0.35, 0.18], [1, 0]]);
      const n = Math.min(1600, 150 + Math.round(R * 3));
      for (let i = 0; i < n; i++) {
        const d = R * Math.pow(r(), 1.9) * 1.05, t = r() * 2 * Math.PI;
        star(c, Math.cos(t) * d, Math.sin(t) * d, 9 + r() * 4, r() < 0.3 ? '255,225,190' : '240,240,255', dpr * 0.8);
      }
      return;
    }
    if (o.n === 45) {                                 // the Pleiades: the named stars, offsets in arcmin
      const P = [[0, 0, 2.9], [-23, 3, 3.6], [35.6, -1, 3.7], [22.6, -16, 3.9], [15.8, 9, 4.2], [31.3, -22, 4.3],
                 [-23.3, -2, 5.1], [36.8, -11, 5.4], [21.7, -27, 5.8]];
      const cx = 13, cy = -8;
      P.forEach(function (p) {
        const x = (p[0] - cx) * 60 * s, y = (p[1] - cy) * 60 * s;
        glow(c, x, y, 9 * 60 * s, '120,160,255', 0.1);   // reflection nebulosity around the bright stars
      });
      P.forEach(function (p) { star(c, (p[0] - cx) * 60 * s, (p[1] - cy) * 60 * s, p[2], '210,225,255', dpr * 1.4); });
      for (let i = 0; i < 90; i++) {
        const d = R * Math.sqrt(r()), t = r() * 2 * Math.PI;
        star(c, Math.cos(t) * d, Math.sin(t) * d, 7 + r() * 4, starColor(r), dpr);
      }
      return;
    }
    const n = Math.round(Math.min(220, 35 + o.maj / 60 * 2.2));
    const bright = o.mag < 5 ? 5 : 7.5;
    for (let i = 0; i < n; i++) {
      const d = R * Math.pow(r(), 0.75), t = r() * 2 * Math.PI;
      star(c, Math.cos(t) * d, Math.sin(t) * d, bright + Math.pow(r(), 0.6) * 5, starColor(r), dpr);
    }
  }

  function nebulaBlobs(c, a, b, r, n, rgbs, alpha) {
    for (let i = 0; i < n; i++) {
      const x = gauss(r) * a * 0.38, y = gauss(r) * b * 0.38;
      glow(c, x, y, Math.min(a, b) * (0.15 + r() * 0.4), rgbs[Math.floor(r() * rgbs.length)], alpha * (0.6 + r() * 0.8));
    }
  }

  function drawNebula(c, s, o, r, dpr) {
    const a = o.maj / 2 * s, b = o.min / 2 * s;
    c.save(); c.rotate(-o.pa * Math.PI / 180 + Math.PI / 2);   // major axis along x here
    const RED = '255,95,120', PINK = '255,150,175', TEAL = '170,255,225', BLUE = '120,165,255';
    if (o.n === 42) {
      c.restore(); c.save();
      nebulaBlobs(c, a, b, r, 160, [RED, PINK, RED], 0.045);
      for (let i = 0; i < 18; i++) {                  // the bright wings sweeping south from the core
        const t = (r() - 0.5) * 2.4 + Math.PI / 2, d = (0.15 + r() * 0.45) * a;
        glow(c, Math.cos(t) * d, Math.sin(t) * d * 0.8 - 0.05 * a, a * (0.08 + r() * 0.12), PINK, 0.12);
      }
      profile(c, 0, 0.05 * b, 0.32 * a, TEAL, [[0, 0.75], [0.4, 0.35], [1, 0]]);
      glow(c, -0.04 * a, -0.17 * b, 0.1 * a, '6,8,14', 0.45);  // the dark "fish mouth"
      [[0, 0], [8, -5], [-6, 6], [10, 9]].forEach(function (t) { star(c, t[0] * s, t[1] * s, 5.5, '230,240,255', dpr); });
      c.save(); c.translate(0.5 * 60 * s, -7.5 * 60 * s);   // M43, just north
      profile(c, 0, 0, 2.6 * 60 * s, PINK, [[0, 0.45], [0.5, 0.2], [1, 0]]);
      star(c, 0, 0, 6.9, '230,240,255', dpr);
      c.restore();
    } else if (o.n === 20) {
      c.restore(); c.save();
      c.save(); c.translate(0, -0.9 * a); profile(c, 0, 0, 0.7 * a, BLUE, [[0, 0.35], [1, 0]]); c.restore();
      profile(c, 0, 0, 0.75 * a, RED, [[0, 0.55], [0.6, 0.3], [1, 0]]);
      [-0.4, 1.7, 3.6].forEach(function (t) {         // three soft dust lanes that taper outwards
        for (let i = 0; i < 60; i++) {
          const d = (0.06 + i / 60 * 0.62) * a, w = a * (0.08 - 0.055 * i / 60), j = (r() - 0.5) * 0.015 * a;
          glow(c, Math.cos(t) * d + j, Math.sin(t) * d + j, w, '6,8,14', 0.16);
        }
      });
      star(c, 0.02 * a, 0, 7, '230,240,255', dpr);
    } else if (o.type === 'RN') {
      c.restore(); c.save();
      profile(c, 0, 0, a, BLUE, [[0, 0.6], [0.4, 0.25], [1, 0]]);
      star(c, -0.05 * a, -0.1 * a, 10, '220,230,255', dpr); star(c, 0.05 * a, 0.12 * a, 10.5, '220,230,255', dpr);
    } else {
      nebulaBlobs(c, a, b, r, 60, [RED, PINK, RED, RED], 0.08);
      if (o.n === 17) { c.save(); c.scale(1, 0.25); profile(c, 0.1 * a, 0, 0.6 * a, PINK, [[0, 0.6], [1, 0]]); c.restore(); }
      for (let i = 0; i < 5; i++) {
        glow(c, gauss(r) * a * 0.4, gauss(r) * b * 0.4, Math.min(a, b) * (0.08 + r() * 0.14), '6,8,14', 0.4);
      }
      c.restore(); c.save();
      if (o.n === 16) {                               // the pillars
        c.fillStyle = 'rgba(6,8,14,.6)';
        [[-0.08, 0.12, 0.05, 0.22], [0.04, 0.16, 0.04, 0.16], [0.14, 0.2, 0.03, 0.1]].forEach(function (p) {
          c.beginPath(); c.ellipse(p[0] * a, p[1] * a, p[2] * a, p[3] * a, 0.2, 0, 2 * Math.PI); c.fill();
        });
      }
      const n = o.n === 8 || o.n === 16 ? 40 : 12;     // embedded young clusters
      for (let i = 0; i < n; i++) {
        star(c, (o.n === 8 ? -0.35 * a : 0) + gauss(r) * a * 0.2, gauss(r) * a * 0.2, 7 + r() * 4, '220,230,255', dpr);
      }
    }
    c.restore();
  }

  function drawPlanetary(c, s, o, r, dpr) {
    const a = o.maj / 2 * s, b = o.min / 2 * s;
    c.save(); c.rotate(-o.pa * Math.PI / 180);
    if (o.n === 57) {
      c.save(); c.scale(b / a, 1);
      profile(c, 0, 0, a * 1.1, '255,110,110', [[0, 0], [0.55, 0.15], [0.78, 0.6], [0.92, 0.45], [1, 0]]);
      profile(c, 0, 0, a * 0.85, '140,255,215', [[0, 0.25], [0.6, 0.35], [0.85, 0.5], [1, 0]]);
      c.restore();
      star(c, 0, 0, 14, '230,240,255', dpr * 0.7);
    } else if (o.n === 97) {
      profile(c, 0, 0, a, '150,255,220', [[0, 0.45], [0.8, 0.35], [1, 0]]);
      glow(c, -0.3 * a, -0.05 * a, 0.25 * a, '6,8,14', 0.6); glow(c, 0.3 * a, 0.05 * a, 0.25 * a, '6,8,14', 0.6);
    } else {                                          // M27 and M76: an apple core / two lobes
      c.save(); c.scale(b / a, 1); profile(c, 0, 0, a, '150,220,255', [[0, 0.3], [0.7, 0.18], [1, 0]]); c.restore();
      [-1, 1].forEach(function (k) {
        c.save(); c.translate(0, k * 0.28 * a); c.scale(1, 0.75);
        profile(c, 0, 0, 0.55 * a, '140,255,210', [[0, 0.6], [0.6, 0.35], [1, 0]]);
        profile(c, 0, 0, 0.62 * a, '255,110,120', [[0.6, 0], [0.9, 0.12], [1, 0]]);
        c.restore();
      });
      if (o.n === 27) star(c, 0, 0, 13.5, '230,240,255', dpr * 0.7);
    }
    c.restore();
  }

  function drawOther(c, s, o, r, dpr) {
    if (o.type === 'SNR') {                           // the Crab: glow with orange filaments
      const a = o.maj / 2 * s, b = o.min / 2 * s;
      c.save(); c.rotate(-o.pa * Math.PI / 180 + Math.PI / 2); c.scale(1, b / a);
      profile(c, 0, 0, a, '200,215,255', [[0, 0.5], [0.6, 0.25], [1, 0]]);
      c.strokeStyle = 'rgba(255,130,80,.35)'; c.lineWidth = Math.max(0.6 * dpr, a * 0.025);
      for (let i = 0; i < 46; i++) {
        let x = gauss(r) * a * 0.35, y = gauss(r) * a * 0.35;
        c.beginPath(); c.moveTo(x, y);
        for (let j = 0; j < 4; j++) { x += (r() - 0.5) * a * 0.3; y += (r() - 0.5) * a * 0.3; c.lineTo(x, y); }
        c.stroke();
      }
      c.restore();
    } else if (o.type === 'DS') {                     // Winnecke 4: 51″ apart
      star(c, -25 * s, 3 * s, 9.6, '255,230,200', dpr); star(c, 25 * s, -3 * s, 10.1, '235,240,255', dpr);
    } else if (o.type === 'AS') {
      [[-40, -50, 10.5], [20, -10, 11], [60, 40, 11.5], [-10, 60, 12]].forEach(function (p) { star(c, p[0] * s, p[1] * s, p[2], '235,240,255', dpr); });
    } else if (o.type === 'SC') {                     // a dense patch of the Milky Way
      const a = o.maj / 2 * s, b = o.min / 2 * s;
      c.save(); c.rotate(-o.pa * Math.PI / 180 + Math.PI / 2);
      c.save(); c.scale(1, b / a); profile(c, 0, 0, a, '240,230,215', [[0, 0.22], [0.7, 0.12], [1, 0]]); c.restore();
      for (let i = 0; i < 1500; i++) {
        star(c, gauss(r) * a * 0.42, gauss(r) * b * 0.42, 9 + r() * 4, starColor(r), dpr * 0.8);
      }
      for (let i = 0; i < 6; i++) glow(c, gauss(r) * a * 0.4, gauss(r) * b * 0.4, b * (0.1 + r() * 0.2), '6,8,14', 0.5);
      c.restore();
    }
  }

  // background stars, fixed on the sky for each target (so they stay put when the setup changes)
  const fieldCache = {};
  function fieldStars(o) {
    if (fieldCache[o.id]) return fieldCache[o.id];
    const r = rng(o.n ? o.n * 97 + 13 : o.id.length * 7919 + o.id.charCodeAt(0));
    const list = [], H = 5 * 3600, N = 9000;          // 10° × 10°, about 90 stars per square degree to magnitude 13
    for (let i = 0; i < N; i++) {
      const m = 13 + Math.log10(r() + 1e-9) / 0.45;
      list.push([(r() * 2 - 1) * H, (r() * 2 - 1) * H, m, starColor(r)]);
    }
    fieldCache[o.id] = list;
    return list;
  }

  /* ------------------------------------------------------------ render */
  let layer = null;
  function render(st) {
    const cv = el.canvas, box = cv.parentNode;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(240, box.clientWidth);
    const aspect = st.mode === 'camera' ? Math.min(1.25, st.viewH / st.viewW) : 1;
    const W = Math.round(cw * dpr), H = Math.round(cw * aspect * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    cv.style.height = Math.round(cw * aspect) + 'px';
    if (!layer) layer = document.createElement('canvas');
    layer.width = W; layer.height = H;
    const c = layer.getContext('2d'), ctx = cv.getContext('2d');
    const eye = st.mode === 'eyepiece';
    const fieldR = eye ? W / 2 * 0.96 : 0;
    const s = eye ? (2 * fieldR) / st.viewW : W / st.viewW;        // device px per arcsec
    const o = st.o;

    c.clearRect(0, 0, W, H);
    points = [];
    c.save();
    c.translate(W / 2, H / 2);
    c.rotate(-st.rot * Math.PI / 180);

    // field stars (none in daylight around the Sun; only the brightest next to the Moon)
    if (o.id !== 'sun') {
      const lim = o.id === 'moon' ? 7.5 : eye ? Math.min(13, st.limit) : 13;
      const reach = Math.hypot(W, H) / 2 / s;
      fieldStars(o).forEach(function (f) {
        if (f[2] > lim || Math.abs(f[0]) > reach || Math.abs(f[1]) > reach) return;
        star(c, f[0] * s, f[1] * s, f[2] + (eye ? 0 : -1), f[3], dpr);
      });
    }
    const r = rng(o.n || 3);
    if (o.kind === 'solar') {
      if (o.id === 'sun') drawSun(c, s, st);
      else if (o.id === 'moon') drawMoon(c, s, st);
      else drawPlanet(c, s, st, dpr);
    } else if (/G$/.test(o.type)) drawGalaxy(c, s, o, r);
    else if (o.type === 'OC' || o.type === 'GC') drawCluster(c, s, o, r, dpr);
    else if (o.type === 'EN' || o.type === 'RN') drawNebula(c, s, o, r, dpr);
    else if (o.type === 'PN') drawPlanetary(c, s, o, r, dpr);
    else drawOther(c, s, o, r, dpr);
    c.restore();

    // compose: sky background, the blurred sky layer, then the instrument
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = o.id === 'sun' ? '#0B0F1A' : '#05070D';
    if (eye) { ctx.beginPath(); ctx.arc(W / 2, H / 2, fieldR, 0, 2 * Math.PI); ctx.clip(); ctx.fillRect(0, 0, W, H); }
    else ctx.fillRect(0, 0, W, H);
    const sigma = st.fwhm / 2.355 * s;                // seeing + diffraction blur, in device pixels
    const f = [];
    if (sigma > 0.35) f.push('blur(' + Math.min(sigma, 60).toFixed(2) + 'px)');
    if (eye && o.kind === 'dso') {
      // faint light is seen with rod cells: little colour, and dimmer at small exit pupils
      const b = Math.max(0.3, Math.min(1, 1 + 0.25 * Math.log2(st.exit * st.exit / 25)));
      f.push('saturate(.22)', 'brightness(' + b.toFixed(2) + ')');
    }
    ctx.filter = f.length ? f.join(' ') : 'none';
    ctx.drawImage(layer, 0, 0);
    // point sources: a core plus the seeing disk, keeping their total light about the same
    ctx.filter = f.filter(function (x) { return x.indexOf('blur') !== 0; }).join(' ') || 'none';
    points.forEach(function (p) {
      if (p[0] < -50 || p[1] < -50 || p[0] > W + 50 || p[1] > H + 50) return;
      const re = Math.hypot(p[2], sigma * 1.3), a = p[4] * Math.max(0.3, Math.min(1, 1.6 * p[2] / re));
      const g = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], re * 2);
      g.addColorStop(0, 'rgba(' + p[3] + ',' + a + ')');
      g.addColorStop(0.3, 'rgba(' + p[3] + ',' + (a * 0.6) + ')');
      g.addColorStop(1, 'rgba(' + p[3] + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p[0], p[1], re * 2, 0, 2 * Math.PI); ctx.fill();
    });
    ctx.filter = 'none';
    ctx.restore();

    const ink = '#17213A';
    const fg = eye ? ink : 'rgba(235,240,250,.9)';
    if (eye) {                                         // field edge
      ctx.strokeStyle = ink; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, fieldR, 0, 2 * Math.PI); ctx.stroke();
    }
    if (inp.moon.checked) {                            // full Moon outline for scale
      ctx.save();
      ctx.setLineDash([6 * dpr, 5 * dpr]);
      ctx.strokeStyle = 'rgba(255,214,120,.8)'; ctx.lineWidth = 1.5 * dpr;
      ctx.beginPath(); ctx.arc(W / 2, H / 2, MOON_MEAN / 2 * s, 0, 2 * Math.PI); ctx.stroke();
      ctx.restore();
    }
    // scale bar
    const nice = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 18000, 36000];
    const want = W * 0.2 / s;
    let len = nice[0];
    nice.forEach(function (n) { if (n <= want) len = n; });
    const px = len * s, x0 = 14 * dpr, y0 = H - 14 * dpr;
    ctx.strokeStyle = fg; ctx.fillStyle = fg; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + px, y0);
    ctx.moveTo(x0, y0 - 4 * dpr); ctx.lineTo(x0, y0 + 0); ctx.moveTo(x0 + px, y0 - 4 * dpr); ctx.lineTo(x0 + px, y0); ctx.stroke();
    ctx.font = 600 + ' ' + Math.round(12 * dpr) + 'px "IBM Plex Sans Condensed", system-ui, sans-serif';
    ctx.textBaseline = 'bottom';
    ctx.fillText(ang(len), x0, y0 - 6 * dpr);
    // compass: north up and east left on the sky; the camera rotates the frame
    const cx = W - 26 * dpr, cy = 30 * dpr, arm = 14 * dpr, t = -st.rot * Math.PI / 180;
    const pt = function (dx, dy) { return [cx + dx * Math.cos(t) - dy * Math.sin(t), cy + dx * Math.sin(t) + dy * Math.cos(t)]; };
    const n = pt(0, -arm), e = pt(-arm, 0), nl = pt(0, -arm - 9 * dpr), el2 = pt(-arm - 8 * dpr, 0);
    ctx.strokeStyle = fg; ctx.lineWidth = 1.5 * dpr;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(n[0], n[1]); ctx.moveTo(cx, cy); ctx.lineTo(e[0], e[1]); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = 600 + ' ' + Math.round(11 * dpr) + 'px "IBM Plex Sans Condensed", system-ui, sans-serif';
    ctx.fillText(L('N', 'K'), nl[0], nl[1]); ctx.fillText(L('E', 'D'), el2[0], el2[1]);
    ctx.textAlign = 'start';
  }

  /* ------------------------------------------------------------ text output */
  function kv(label, value) {
    return '<div class="stats-kv"><dt>' + label + '</dt><dd>' + value + '</dd></div>';
  }

  function update() {
    const o = OBJECTS[el.object.value];
    row.size.hidden = o.kind !== 'solar';
    row.phase.hidden = o.id !== 'moon';
    row.tilt.hidden = o.id !== 'saturn';
    row.factor.hidden = inp.barlow.value !== 'custom';
    const st = readSetup();

    // control read-outs
    if (o.kind === 'solar') out.size.textContent = ang(st.size);
    out.phase.textContent = Math.round(st.k * 100 || 0) + '%, ' + moonPhaseName(+inp.phase.value);
    const tb = +inp.tilt.value;
    out.tilt.textContent = nf(Math.abs(tb), 1) + '°' + (Math.abs(tb) < 0.05 ? L(', edge-on', ', kenardan') :
      tb > 0 ? L(', north face', ', kuzey yüzü') : L(', south face', ', güney yüzü')) +
      (Math.abs(tb - TILT_TODAY) < 0.05 ? L(' (today)', ' (bugün)') : '');
    out.rot.textContent = inp.rot.value + '°';
    out.seeing.textContent = nf(st.seeing, 1) + '″';

    // what the target is
    let info;
    if (o.kind === 'solar') {
      const range = L('Apparent diameter ', 'Görünür çapı ') + ang(o.min) + '–' + ang(o.max) + L(' depending on its distance', ', uzaklığına göre değişir');
      info = range + (st.k != null && o.id !== 'moon' ? L('; at this size it is ', '; bu boyutta ') + Math.round(st.k * 100) + L('% lit.', '% aydınlık.') : '.');
    } else {
      info = L(TYPES[o.type][0], TYPES[o.type][1]) + L(' in ', ', ') + L(CONS[o.con][0], CONS[o.con][1]) +
        L(', magnitude ', ' takımyıldızında, parlaklık ') + nf(o.mag, 1) + L(', size ', ', boyut ') +
        (o.maj === o.min ? ang(o.maj) : ang(o.maj) + ' × ' + ang(o.min)) + '.';
    }
    el.info.textContent = info;

    render(st);

    // caption
    const fr = 'f/' + nf(st.fr, 1);
    const fact = st.factor !== 1 ? (st.factor > 1 ? ' + Barlow ' : L(' + reducer ', ' + odak kısaltıcı ')) + trim(st.factor) + '×' : '';
    let cap;
    if (st.mode === 'eyepiece') {
      cap = L(objName(o) + ' through ' + an(st.ap) + Math.round(st.ap) + ' mm ' + fr + ' telescope' + fact + ' with ' + an(st.efl) + trim(st.efl) + ' mm eyepiece: ' +
              Math.round(st.mag) + '× magnification, ' + ang(st.tfov) + ' true field.',
              objName(o) + ', ' + Math.round(st.ap) + ' mm ' + fr + ' teleskop' + fact + ' ve ' + trim(st.efl) + ' mm göz merceğiyle: ' +
              Math.round(st.mag) + ' kez büyütme, ' + ang(st.tfov) + ' gerçek görüş alanı.');
    } else {
      cap = L(objName(o) + ' with ' + an(st.ap) + Math.round(st.ap) + ' mm ' + fr + ' telescope' + fact + ' and a ' + st.pw + ' × ' + st.ph + ' pixel camera: ' +
              ang(st.viewW) + ' × ' + ang(st.viewH) + ' field, ' + nf(st.scale, 2) + '″ per pixel.',
              objName(o) + ', ' + Math.round(st.ap) + ' mm ' + fr + ' teleskop' + fact + ' ve ' + st.pw + ' × ' + st.ph + ' piksel kamerayla: ' +
              ang(st.viewW) + ' × ' + ang(st.viewH) + ' alan, piksel başına ' + nf(st.scale, 2) + '″.');
    }
    el.caption.textContent = cap;
    el.canvas.setAttribute('aria-label', cap);

    // results
    const R = [];
    R.push(kv(L('Effective focal length', 'Etkin odak uzunluğu'), Math.round(st.F) + ' mm'));
    R.push(kv(L('Focal ratio', 'Odak oranı'), 'f/' + nf(st.fr, 1)));
    if (st.mode === 'eyepiece') {
      R.push(kv(L('Magnification', 'Büyütme'), Math.round(st.mag) + '×'));
      R.push(kv(L('True field of view', 'Gerçek görüş alanı'), ang(st.tfov)));
      R.push(kv(L('Exit pupil', 'Çıkış göz bebeği'), nf(st.exit, 1) + ' mm'));
      R.push(kv(L('Useful magnification', 'Kullanışlı büyütme'), Math.round(st.ap / 7) + '× – ' + Math.round(st.ap * 2) + '×'));
    } else {
      R.push(kv(L('Field of view', 'Görüş alanı'), ang(st.viewW) + ' × ' + ang(st.viewH)));
      R.push(kv(L('Diagonal', 'Köşegen'), ang(st.diag)));
      R.push(kv(L('Image scale', 'Görüntü ölçeği'), nf(st.scale, 2) + '″/' + L('pixel', 'piksel')));
      R.push(kv(L('Sensor size', 'Algılayıcı boyutu'), nf(st.sw, 1) + ' × ' + nf(st.sh, 1) + ' mm'));
      R.push(kv(L('Target on the sensor', 'Hedefin algılayıcıdaki boyutu'), Math.round(st.objW / st.scale) + ' px'));
      R.push(kv(L('Star size (FWHM) in pixels', 'Yıldız boyutu (FWHM), piksel'), nf(st.fwhm / st.scale, 1) + ' px'));
    }
    R.push(kv(L('Resolving power (Dawes)', 'Ayırma gücü (Dawes)'), nf(st.dawes, 2) + '″'));
    R.push(kv(L('Light grasp (vs. the eye)', 'Işık toplama (göze göre)'), Math.round(Math.pow(st.ap / 7, 2)) + '×'));
    R.push(kv(L('Faintest stars, visually', 'Görülebilen en sönük yıldız'), L('mag ', '') + nf(st.limit, 1) + L('', ' kadir')));
    const field = st.mode === 'eyepiece' ? st.tfov : Math.min(st.viewW, st.viewH);
    R.push(kv(L('Target fills', 'Hedefin kapladığı alan'), Math.round(st.objW / field * 100) + L('% of the field', '% (alan genişliğine göre)')));
    if (st.mode === 'eyepiece') {
      const app = st.objW * st.mag;
      R.push(kv(L('Looks as large as', 'Göze görünen boyutu'),
        app >= MOON_MEAN * 0.5 ? nf(app / MOON_MEAN, 1) + L('× the full Moon by eye', ' dolunay (çıplak gözle)') : ang(app) + L(' by eye', ' (çıplak gözle)')));
    }
    el.results.innerHTML = R.join('');

    // advice
    const N = [], W = [];
    if (o.id === 'sun') {
      W.push(L('Never point a telescope, finder or camera at the Sun without a certified solar filter covering the front of the telescope. Eyepiece “sun filters” can crack. The damage to the eye is instant and permanent.',
               'Ön tarafı sertifikalı bir güneş filtresiyle kapatılmamış teleskobu, arayıcıyı ya da kamerayı asla Güneş’e çevirmeyin. Göz merceğine takılan “güneş filtreleri” çatlayabilir. Gözdeki hasar anında ve kalıcı olur.'));
    }
    if (st.objW > field * 1.02) {
      N.push(L('The target is larger than the field. ' + (st.mode === 'eyepiece' ? 'A longer eyepiece, a wider apparent field or a reducer will show all of it.' : 'A reducer, a shorter telescope or a larger sensor will frame all of it; or plan a mosaic.'),
               'Hedef görüş alanından büyük. ' + (st.mode === 'eyepiece' ? 'Daha uzun odaklı ya da daha geniş görünür alanlı bir göz merceği veya odak kısaltıcı hedefin tamamını gösterir.' : 'Odak kısaltıcı, daha kısa odaklı bir teleskop ya da daha büyük bir algılayıcı hedefin tamamını kadraja sığdırır; ya da mozaik planlayın.')));
    } else if (st.objW < field * 0.05 && o.id !== 'sun' && o.id !== 'moon') {
      N.push(L('The target is small in this field. More magnification (a shorter eyepiece or a Barlow) will show more detail.',
               'Hedef bu alanda küçük kalıyor. Daha fazla büyütme (daha kısa odaklı göz merceği ya da Barlow) daha fazla ayrıntı gösterir.'));
    }
    if (st.mode === 'eyepiece') {
      if (st.mag > st.ap * 2) N.push(L('Above about 2× the aperture in millimetres, extra magnification makes the image larger but not sharper.', 'Milimetre cinsinden açıklığın yaklaşık 2 katının üzerindeki büyütme görüntüyü büyütür ama netleştirmez.'));
      if (st.exit > 7) N.push(L('The exit pupil is wider than a dark-adapted eye’s pupil (about 7 mm), so part of the light is lost.', 'Çıkış göz bebeği karanlığa alışmış gözün göz bebeğinden (yaklaşık 7 mm) geniş; ışığın bir kısmı boşa gider.'));
      if (o.kind === 'dso') N.push(L('Faint objects look grey to the eye: colour vision needs more light than nebulae and galaxies give. The view is drawn that way.', 'Sönük cisimler göze gri görünür; renkli görme, bulutsu ve gökadaların verdiğinden fazla ışık ister. Görüntü buna göre çizildi.'));
      if (st.seeing > st.dawes * 1.5 && st.mag > 150) N.push(L('With ' + nf(st.seeing, 1) + '″ seeing the atmosphere, not the telescope, limits the detail; steadier nights allow more magnification.', nf(st.seeing, 1) + '″ seeing’de ayrıntıyı teleskop değil atmosfer sınırlıyor; daha durgun gecelerde daha yüksek büyütme kullanılabilir.'));
    } else {
      const per = st.fwhm / st.scale;
      if (o.kind === 'solar') {
        const lo = 3 * st.px, hi = 5 * st.px;
        N.push(L('The view assumes lucky imaging: stacking the sharpest frames of a video, which brings the effective seeing down to about a third.', 'Görüntü şanslı görüntüleme varsayıyor: bir videonun en net karelerini üst üste eklemek etkin seeing’i yaklaşık üçte birine indirir.'));
        N.push(L('For planetary and lunar video (lucky imaging), a focal ratio of about f/' + num(lo) + '–f/' + num(hi) + ' suits ' + nf(st.px, 2) + ' µm pixels; this setup is f/' + nf(st.fr, 1) + '.',
                 'Gezegen ve Ay videosu (şanslı görüntüleme) için ' + nf(st.px, 2) + ' µm piksellere yaklaşık f/' + num(lo) + '–f/' + num(hi) + ' odak oranı uygundur; bu düzenek f/' + nf(st.fr, 1) + '.'));
      } else if (per < 1.6) {
        N.push(L('Undersampled: a star spans only ' + nf(per, 1) + ' pixels at this seeing, so stars may look square. A Barlow or smaller pixels (or drizzling) help.', 'Düşük örnekleme: bu seeing’de bir yıldız yalnızca ' + nf(per, 1) + ' piksel kaplıyor, yıldızlar köşeli görünebilir. Barlow, daha küçük pikseller ya da drizzle yardımcı olur.'));
      } else if (per > 4) {
        N.push(L('Oversampled: a star spans ' + nf(per, 1) + ' pixels at this seeing. Binning 2×2 or a reducer gives the same detail with less noise.', 'Aşırı örnekleme: bu seeing’de bir yıldız ' + nf(per, 1) + ' piksel kaplıyor. 2×2 birleştirme (binning) ya da odak kısaltıcı aynı ayrıntıyı daha az gürültüyle verir.'));
      } else {
        N.push(L('Well sampled for long exposures: a star spans ' + nf(per, 1) + ' pixels at this seeing (2–4 is ideal).', 'Uzun pozlar için örnekleme uygun: bu seeing’de bir yıldız ' + nf(per, 1) + ' piksel kaplıyor (2–4 idealdir).'));
      }
    }
    N.push(L('North is up and east is left, as on a sky chart. Diagonals and cameras may flip or rotate the real view. Drawings are illustrations, not photographs; sizes are to scale.',
             'Kuzey yukarıda, doğu solda, gök haritalarındaki gibi. Diyagonal aynalar ve kameralar gerçek görüntüyü ters çevirebilir ya da döndürebilir. Çizimler fotoğraf değil, temsilîdir; boyutlar ölçeklidir.'));
    el.warn.hidden = !W.length;
    el.warn.textContent = W.join(' ');
    el.notes.innerHTML = N.map(function (t) { return '<li>' + t + '</li>'; }).join('');
    save();
  }

  restore();
  // Saturn's rings always start at today's tilt (not a saved value), so the view stays current
  const TILT_TODAY = Math.round(saturnRingTilt(new Date()) * 10) / 10;
  inp.tilt.value = TILT_TODAY;
  update();
  let rz = 0;
  window.addEventListener('resize', function () { cancelAnimationFrame(rz); rz = requestAnimationFrame(update); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(update);
})();
