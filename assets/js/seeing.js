/* Seeing simulator
   A seeing value (or r0) and a turbulence profile give a C²n(h) profile; it is collapsed into three
   frozen-flow layers, each a von Kármán phase screen (FFT method plus subharmonics) drifting with its
   own wind across the aperture. Each instant the camera image is |FFT(pupil · e^{iφ})|², the exposure
   is the sum of those instants, and an extended target is convolved with it.
   Internally: lengths in metres, angles in radians, phase in radians at the chosen wavelength. */
(function () {
  'use strict';
  const root = document.querySelector('[data-see]');
  if (!root) return;

  const TR = document.documentElement.lang === 'tr';
  const L = (en, tr) => (TR ? tr : en);
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => Array.prototype.slice.call(root.querySelectorAll(s));
  const RAD = 206264.806;
  const L500 = 500e-9, K500 = 2 * Math.PI / L500;
  const LAG = 0.001;                                    // AO / tip-tilt loop delay, s
  const NS = 512;                                       // phase screen size, samples
  const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------ formatting */
  function nf(x, d) {
    return x.toLocaleString(TR ? 'tr-TR' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function num(x) {
    const a = Math.abs(x);
    return nf(x, a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 2 : 3);
  }
  function arcs(rad) {                                  // radians -> 1.23″
    const a = rad * RAD;
    return nf(a, a >= 10 ? 1 : a >= 0.1 ? 2 : 3) + '″';
  }
  function pct(t) { return TR ? '%' + t : t + ' %'; }
  function dur(s) {
    if (s < 1) return nf(s * 1000, s < 0.01 ? 1 : 0) + ' ms';
    return nf(s, s < 10 ? 1 : 0) + ' s';
  }
  const SUP = { '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  function sci(x, d) {                                  // 3.4 × 10⁻¹³
    if (!(x > 0)) return '0';
    const e = Math.floor(Math.log10(x)), m = x / Math.pow(10, e);
    return nf(m, d === undefined ? 1 : d) + ' × 10' + String(e).split('').map(function (c) { return SUP[c]; }).join('');
  }

  /* ------------------------------------------------------------ FFT (radix 2, in place, unnormalised) */
  const PLANS = {};
  function plan(n) {
    if (PLANS[n]) return PLANS[n];
    const bits = Math.round(Math.log2(n)), rev = new Uint32Array(n), c = new Float64Array(n / 2), s = new Float64Array(n / 2);
    for (let i = 0; i < n; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      rev[i] = r;
    }
    for (let k = 0; k < n / 2; k++) { c[k] = Math.cos(2 * Math.PI * k / n); s[k] = Math.sin(2 * Math.PI * k / n); }
    return (PLANS[n] = { rev: rev, c: c, s: s, tr: new Float64Array(n), ti: new Float64Array(n) });
  }
  function fft(re, im, P, inv) {
    const n = re.length, rev = P.rev, cs = P.c, sn = P.s, sg = inv ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j, b = a + half, wr = cs[k], wi = sg * sn[k];
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
  }
  function fft2(re, im, n, inv, rows) {                // rows: only the first rows are non-zero
    const P = plan(n), tr = P.tr, ti = P.ti;
    rows = rows || n;
    for (let r = 0; r < rows; r++) fft(re.subarray(r * n, r * n + n), im.subarray(r * n, r * n + n), P, inv);
    for (let c = 0; c < n; c++) {
      for (let r = 0; r < n; r++) { tr[r] = re[r * n + c]; ti[r] = im[r * n + c]; }
      fft(tr, ti, P, inv);
      for (let r = 0; r < n; r++) { re[r * n + c] = tr[r]; im[r * n + c] = ti[r]; }
    }
  }

  /* ------------------------------------------------------------ random numbers */
  function rng(seed) {
    let a = (seed >>> 0) || 1;
    return function () { a ^= a << 13; a >>>= 0; a ^= a >>> 17; a ^= a << 5; a >>>= 0; return a / 4294967296; };
  }
  function gauss(r) {
    let u = r();
    while (u < 1e-12) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  }

  /* ------------------------------------------------------------ the atmosphere */
  // C²n(h) = ground layer (exponential, scale height HG) + free atmosphere with the Hufnagel–Valley shape,
  // whose jet-stream term grows with the jet wind W. Both parts are scaled so that ∫C²n dh gives r0.
  const HG = 300, HSPLIT = 6000;
  const HGRID = (function () {
    const n = 1500, h = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) h[i] = 30000 * Math.pow(i / n, 2);
    return h;
  })();
  function integ(f, lo, hi) {
    let s = 0;
    for (let i = 1; i < HGRID.length; i++) {
      const a = HGRID[i - 1], b = HGRID[i];
      if (b <= lo || a >= hi) continue;
      s += 0.5 * (f(a) + f(b)) * (b - a);
    }
    return s;
  }
  function freeShape(h, W) {
    return 0.00594 * (W / 27) * (W / 27) * Math.pow(1e-5 * h, 10) * Math.exp(-h / 1000) + 2.7e-16 * Math.exp(-h / 1500);
  }
  function windAt(h, vg, W) { return vg + W * Math.exp(-Math.pow((h - 9000) / 4500, 2)); }

  function atmosphere(S) {
    const J = Math.pow(S.r0, -5 / 3) / (0.423 * K500 * K500);   // ∫C²n dh, m^(1/3)
    const Jg = S.fg * J, Jf = (1 - S.fg) * J;
    const a = Jf / integ(function (h) { return freeShape(h, S.jet); }, 0, 1e9);
    const free = function (h) { return a * freeShape(h, S.jet); };
    const cn2 = function (h) { return Jg / HG * Math.exp(-h / HG) + free(h); };
    const wind = function (h) { return windAt(h, S.vg, S.jet); };
    const m53 = integ(function (h) { return cn2(h) * Math.pow(h, 5 / 3); }, 0, 1e9);
    const v53 = integ(function (h) { return cn2(h) * Math.pow(wind(h), 5 / 3); }, 0, 1e9);
    const cz = Math.cos(S.z), secz = 1 / cz;
    const r0 = S.r0 * Math.pow(S.lam / L500, 1.2) * Math.pow(cz, 0.6);
    const hbar = Math.pow(m53 / J, 0.6), vbar = Math.pow(v53 / J, 0.6);
    const layers = [];
    function band(lo, hi, dir) {
      const Jl = integ(free, lo, hi);
      if (Jl <= 0) return { J: 0, h: (lo + Math.min(hi, 20000)) / 2, v: wind((lo + Math.min(hi, 20000)) / 2), dir: dir };
      return {
        J: Jl, dir: dir,
        h: integ(function (h) { return free(h) * h; }, lo, hi) / Jl,
        v: Math.pow(integ(function (h) { return free(h) * Math.pow(wind(h), 5 / 3); }, lo, hi) / Jl, 0.6)
      };
    }
    layers.push({ J: Jg, h: HG, v: wind(HG), dir: 0.55 });
    layers.push(band(0, HSPLIT, 1.2));
    layers.push(band(HSPLIT, 1e9, 1.85));
    layers.forEach(function (l) {
      l.scale = Math.sqrt(0.423 * K500 * K500 * secz * l.J) * (L500 / S.lam);   // unit screen (r0 = 1 m) -> this layer
      l.vx = l.v * Math.cos(l.dir); l.vy = l.v * Math.sin(l.dir);
      l.frac = l.J / J;
    });
    const epsK = 0.98 * S.lam / r0;
    return {
      J: J, cn2: cn2, wind: wind, r0: r0, secz: secz, hbar: hbar, vbar: vbar, layers: layers,
      theta0: 0.314 * r0 / (hbar * secz), tau0: 0.314 * r0 / vbar,
      epsK: epsK, epsVK: epsK * Math.sqrt(Math.max(0, 1 - 2.183 * Math.pow(r0 / S.L0, 0.356)))
    };
  }

  // von Kármán phase structure function by direct integration of the spectrum:
  // D(r) = 4π ∫ f Φ(f) [1 − J0(2πfr)] df,  Φ(f) = 0.023 r0^(−5/3) (f² + 1/L0²)^(−11/6)
  function J0(x) {
    const ax = Math.abs(x);
    if (ax < 8) {
      const y = x * x;
      return (57568490574.0 + y * (-13362590354.0 + y * (651619640.7 + y * (-11214424.18 + y * (77392.33017 + y * -184.9052456))))) /
             (57568490411.0 + y * (1029532985.0 + y * (9494680.718 + y * (59272.64853 + y * (267.8532712 + y)))));
    }
    const z = 8 / ax, y = z * z, xx = ax - 0.785398164;
    const p1 = 1 + y * (-0.1098628627e-2 + y * (0.2734510407e-4 + y * (-0.2073370639e-5 + y * 0.2093887211e-6)));
    const p2 = -0.1562499995e-1 + y * (0.1430488765e-3 + y * (-0.6911147651e-5 + y * (0.7621095161e-6 - y * 0.934935152e-7)));
    return Math.sqrt(0.636619772 / ax) * (Math.cos(xx) * p1 - z * Math.sin(xx) * p2);
  }
  function structure(r0, L0, rmax) {
    const f0 = 1 / L0, c = 4 * Math.PI * 0.023 * Math.pow(r0, -5 / 3);
    const n = 180, lr0 = Math.log(1e-4), lr1 = Math.log(rmax * 1.05), tab = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const r = Math.exp(lr0 + (lr1 - lr0) * k / (n - 1));
      const lf0 = Math.log(1e-3 * Math.min(f0, 1 / r)), lf1 = Math.log(300 / r), m = 700, dl = (lf1 - lf0) / m;
      let s = 0;
      for (let i = 0; i <= m; i++) {
        const f = Math.exp(lf0 + i * dl), x = 2 * Math.PI * f * r;
        const one = x < 1e-2 ? x * x / 4 - x * x * x * x / 64 : 1 - J0(x);
        s += (i === 0 || i === m ? 0.5 : 1) * f * f * Math.pow(f * f + f0 * f0, -11 / 6) * one;
      }
      tab[k] = c * s * dl;
    }
    return function (r) {
      if (r <= 0) return 0;
      const t = (Math.log(r) - lr0) / (lr1 - lr0) * (n - 1);
      if (t <= 0) return tab[0] * Math.pow(r / 1e-4, 5 / 3);
      if (t >= n - 1) return tab[n - 1];
      const i = Math.floor(t), u = t - i;
      return tab[i] + (tab[i + 1] - tab[i]) * u;
    };
  }

  /* ------------------------------------------------------------ phase screens */
  // Three unit screens (r0 = 1 m at 500 nm) on an NS × NS grid of spacing dxs, plus three levels of
  // subharmonics per layer for the scales larger than the grid (they matter for image motion).
  function makeScreens(dxs, L0, seed) {
    const r = rng(seed), N = NS, df = 1 / (N * dxs), f02 = 1 / (L0 * L0);
    const a = new Float64Array(N * N), b = new Float64Array(N * N), c = new Float64Array(N * N), d = new Float64Array(N * N);
    for (let j = 0; j < N; j++) {
      const fy = (j < N / 2 ? j : j - N) * df;
      for (let i = 0; i < N; i++) {
        const fx = (i < N / 2 ? i : i - N) * df, k = j * N + i;
        const amp = (i || j) ? Math.sqrt(0.023 * Math.pow(fx * fx + fy * fy + f02, -11 / 6)) * df : 0;
        a[k] = gauss(r) * amp; b[k] = gauss(r) * amp; c[k] = gauss(r) * amp; d[k] = gauss(r) * amp;
      }
    }
    fft2(a, b, N, true); fft2(c, d, N, true);
    const sh = [0, 1, 2].map(function () {
      const t = [];
      for (let p = 1; p <= 3; p++) {
        const dp = df / Math.pow(3, p);
        for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
          if (!u && !v) continue;
          const fx = u * dp, fy = v * dp, amp = Math.sqrt(0.023 * Math.pow(fx * fx + fy * fy + f02, -11 / 6)) * dp;
          t.push([fx, fy, gauss(r) * amp, gauss(r) * amp]);
        }
      }
      return t;
    });
    const off = [0, 1, 2].map(function () { return [r() * N * dxs, r() * N * dxs]; });
    return { dxs: dxs, L0: L0, seed: seed, data: [Float32Array.from(a), Float32Array.from(b), Float32Array.from(c)], sh: sh, off: off };
  }

  /* ------------------------------------------------------------ catalogue */
  const SCOPES = [                                      // name, focal length, aperture (mm), obstruction (%), spider vanes
    ['70/700 ' + L('refractor', 'mercekli'), 700, 70, 0, 0],
    ['80/480 ' + L('ED refractor', 'ED mercekli'), 480, 80, 0, 0],
    ['102/1300 Maksutov', 1300, 102, 30, 0],
    ['127/1500 Maksutov', 1500, 127, 30, 0],
    ['150/750 Newton', 750, 150, 25, 1],
    ['200/1200 Dobson', 1200, 200, 22, 1],
    ['203/2032 Schmidt–Cassegrain (8″)', 2032, 203, 34, 0],
    ['280/2800 Schmidt–Cassegrain (11″)', 2800, 280, 34, 0],
    ['356/3910 Schmidt–Cassegrain (14″)', 3910, 356, 32, 0],
    ['406/3250 Ritchey–Chrétien (16″)', 3250, 406, 45, 1],
    ['0.6 m Ritchey–Chrétien f/8', 4800, 600, 40, 1],
    ['1 m Ritchey–Chrétien f/8', 8000, 1000, 30, 1],
    ['2 m Ritchey–Chrétien f/8', 16000, 2000, 30, 1],
    ['4 m Ritchey–Chrétien f/8', 32000, 4000, 30, 1]
  ];
  const CAMERAS = [
    ['ZWO ASI120MM', 3.75], ['ZWO ASI224MC', 3.75], ['ZWO ASI462MC', 2.9], ['ZWO ASI678MC', 2.0],
    ['ZWO ASI533MC Pro', 3.76], ['ZWO ASI294MC Pro', 4.63], ['ZWO ASI2600MC Pro', 3.76],
    ['APS-C 24 MP (Canon)', 3.72], [L('Full frame 24 MP', 'Tam kare 24 MP'), 5.95],
    [L('Scientific CCD, 9 µm', 'Bilimsel CCD, 9 µm'), 9], [L('Scientific CCD, 13.5 µm', 'Bilimsel CCD, 13,5 µm'), 13.5],
    [L('Scientific CCD, 15 µm', 'Bilimsel CCD, 15 µm'), 15]
  ];
  const PRESETS = {
    scope: { list: SCOPES, fields: ['fl', 'ap', 'obs', 'spider'] },
    camera: { list: CAMERAS, fields: ['px'] }
  };
  const TARGET_INFO = {
    star: ['A point source: what you see is the PSF itself.', 'Noktasal bir kaynak: gördüğünüz doğrudan PSF’nin kendisi.'],
    double: ['Two stars; set how far apart they are and how much fainter the companion is.', 'İki yıldız; aralarındaki açıyı ve eşlikçinin ne kadar sönük olduğunu ayarlayın.'],
    jupiter: ['44″ across, with Io beside the planet and its shadow on the cloud tops.', '44″ çapında; yanında Io ve bulut tepelerinde Io’nun gölgesi var.'],
    saturn: ['An 18″ globe; the rings are tilted as they are today. The Cassini division is 0.7″ wide.', '18″ çaplı küre; halkalar bugünkü eğiklikte. Cassini boşluğu 0,7″ genişliğinde.'],
    mars: ['15″ across, as near a favourable opposition.', 'Elverişli bir karşı konuma yakın, 15″ çapında.'],
    moon: ['A field of craters near the terminator, lit from the left, filling the whole frame at your image scale.', 'Sonlandırıcıya yakın, soldan aydınlanan, kraterlerle dolu bir bölge; görüntü ölçeğinizde tüm kareyi doldurur.']
  };

  /* ------------------------------------------------------------ form */
  const el = {
    pupil: $('[data-see-pupil]'), pupilcap: $('[data-see-pupilcap]'), scale: $('[data-see-scale]'), cn2: $('[data-see-cn2]'),
    live: $('[data-see-live]'), livecap: $('[data-see-livecap]'), exp: $('[data-see-exp]'), exptitle: $('[data-see-exptitle]'),
    expcap: $('[data-see-expcap]'), progress: $('[data-see-progress]'), prof: $('[data-see-prof]'), legend: $('[data-see-legend]'),
    warn: $('[data-see-warn]'), math: $('[data-see-math]'), results: $('[data-see-results]'), notes: $('[data-see-notes]'),
    info: $('[data-see-info]')
  };
  const inp = {}, out = {}, row = {};
  $$('[data-see-in]').forEach(function (i) { inp[i.dataset.seeIn] = i; });
  $$('[data-see-out]').forEach(function (o) { out[o.dataset.seeOut] = o; });
  $$('[data-see-row]').forEach(function (r) { row[r.dataset.seeRow] = r; });
  $$('input, select').forEach(function (e) { e.setAttribute('autocomplete', 'off'); });
  let mode = 'single';

  function option(value, text) { const o = document.createElement('option'); o.value = value; o.textContent = text; return o; }
  function getv(f) { return inp[f].type === 'checkbox' ? (inp[f].checked ? 1 : 0) : parseFloat(inp[f].value); }
  Object.keys(PRESETS).forEach(function (k) {
    const P = PRESETS[k], sel = $('[data-see-preset="' + k + '"]');
    P.sel = sel;
    P.list.forEach(function (p, i) { sel.appendChild(option(String(i), p[0])); });
    sel.appendChild(option('custom', L('Custom', 'Özel')));
    sel.addEventListener('change', function () {
      if (sel.value === 'custom') return;
      const p = P.list[+sel.value];
      P.fields.forEach(function (f, j) { if (inp[f].type === 'checkbox') inp[f].checked = !!p[j + 1]; else inp[f].value = p[j + 1]; });
      changed('setup');
    });
  });
  function syncPreset(k) {
    const P = PRESETS[k];
    const i = P.list.findIndex(function (p) { return P.fields.every(function (f, j) { return Math.abs(p[j + 1] - getv(f)) < 1e-6; }); });
    P.sel.value = i < 0 ? 'custom' : String(i);
  }

  const KEY = 'seeing-tool-v1';
  function save() {
    const s = { mode: mode };
    Object.keys(inp).forEach(function (k) { s[k] = inp[k].type === 'checkbox' ? inp[k].checked : inp[k].value; });
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ }
  }
  function restore() {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    if (s) {
      Object.keys(inp).forEach(function (k) {
        if (!(k in s)) return;
        if (inp[k].type === 'checkbox') inp[k].checked = !!s[k]; else inp[k].value = s[k];
      });
      setMode(s.mode === 'lucky' ? 'lucky' : 'single', true);
    }
    Object.keys(PRESETS).forEach(syncPreset);
  }
  function setMode(m, quiet) {
    mode = m;
    $$('[data-see-mode]').forEach(function (b) {
      const on = b.dataset.seeMode === m;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    row.keep.hidden = m !== 'lucky';
    if (!quiet) { changed('run'); if (window.ziyaretIsaret) window.ziyaretIsaret('seeing.mod.' + m); }
  }
  $$('[data-see-mode]').forEach(function (b) { b.addEventListener('click', function () { setMode(b.dataset.seeMode); }); });

  // what each control invalidates: the optics (setup), only the exposure (run), only the camera image (view)
  const KIND = {
    seeing: 'setup', r0: 'setup', alt: 'setup', lam: 'setup', fg: 'setup', vg: 'setup', jet: 'setup', l0: 'setup',
    ap: 'setup', obs: 'setup', spider: 'setup', corr: 'setup', site: 'text',
    exp: 'run', keep: 'run',
    fl: 'view', barlow: 'view', px: 'view', target: 'view', sep: 'view', dm: 'view', stretch: 'view', speed: 'none'
  };
  Object.keys(inp).forEach(function (k) {
    const e = inp[k];
    e.addEventListener(e.tagName === 'SELECT' || e.type === 'checkbox' ? 'change' : 'input', function () {
      if (k === 'seeing') { const v = parseFloat(e.value); if (v > 0) inp.r0.value = nf1(0.98 * L500 / (v / RAD) * 100); }
      if (k === 'r0') { const v = parseFloat(e.value); if (v > 0) inp.seeing.value = nf2(0.98 * L500 / (v / 100) * RAD); }
      if (e.dataset.seeOf) syncPreset(e.dataset.seeOf);
      changed(KIND[k]);
    });
  });
  function nf1(x) { return String(Math.round(x * 10) / 10); }
  function nf2(x) { return String(Math.round(x * 100) / 100); }
  function pos(x, d, lo, hi) { x = parseFloat(x); if (!isFinite(x) || x <= 0) x = d; return Math.min(hi, Math.max(lo, x)); }

  function readS() {
    const seeing = pos(inp.seeing.value, 1.5, 0.2, 6);
    const S = {
      r0: 0.98 * L500 / (seeing / RAD), seeing: seeing,
      z: (90 - +inp.alt.value) * Math.PI / 180, alt: +inp.alt.value,
      lam: pos(inp.lam.value, 551, 300, 3000) * 1e-9,
      fg: +inp.fg.value / 100, vg: +inp.vg.value, jet: +inp.jet.value, L0: +inp.l0.value,
      site: Math.max(0, parseFloat(inp.site.value) || 0),
      D: pos(inp.ap.value, 203, 20, 4200) / 1000, obs: Math.min(0.6, Math.max(0, (parseFloat(inp.obs.value) || 0) / 100)),
      spider: inp.spider.checked,
      fl: pos(inp.fl.value, 2032, 100, 60000) / 1000 * (+inp.barlow.value || 1),
      px: pos(inp.px.value, 2.9, 1, 30) * 1e-6,
      T: Math.pow(10, -3 + 4 * (+inp.exp.value) / 1000),
      keep: +inp.keep.value / 100, lucky: mode === 'lucky',
      corr: inp.corr.value, target: inp.target.value, sep: +inp.sep.value / RAD, dm: +inp.dm.value,
      stretch: inp.stretch.value, speed: +inp.speed.value
    };
    S.pd = S.px / S.fl;                                 // detector pixel, rad
    return S;
  }

  function labels(S) {
    out.alt.textContent = S.alt + '°, ' + L('airmass ', 'hava kütlesi ') + nf(1 / Math.cos(S.z), 2);
    out.fg.textContent = pct(Math.round(S.fg * 100));
    out.vg.textContent = nf(S.vg, 1) + ' m/s';
    out.jet.textContent = S.jet + ' m/s';
    out.l0.textContent = S.L0 + ' m';
    out.exp.textContent = dur(S.T);
    out.keep.textContent = pct(Math.round(S.keep * 100));
    out.sep.textContent = nf(S.sep * RAD, 2) + '″';
    out.dm.textContent = nf(S.dm, 1) + ' mag';
    row.sep.hidden = row.dm.hidden = S.target !== 'double';
    el.info.textContent = L(TARGET_INFO[S.target][0], TARGET_INFO[S.target][1]);
  }

  /* ------------------------------------------------------------ optics state */
  let S = null, A = null, G = null, screens = null, seed = 20261212;

  function setup() {
    S = readS();
    A = atmosphere(S);
    const ratio = S.D / A.r0;
    const Np = 4.5 * ratio <= 64 ? 64 : 4.5 * ratio <= 128 ? 128 : 256, Nf = 2 * Np, dx = S.D / Np;
    let dxs = Math.max(dx, A.r0 / 6);
    dxs = Math.pow(2, Math.floor(Math.log2(dxs) * 4) / 4);   // quantised, so small edits reuse the screens
    if (!screens || screens.dxs !== dxs || screens.L0 !== S.L0 || screens.seed !== seed) screens = makeScreens(dxs, S.L0, seed);

    G = {
      Np: Np, Nf: Nf, dx: dx, sp: S.lam / (Nf * dx), ratio: ratio, capped: 4.5 * ratio > 256,
      A: new Float32Array(Np * Np), xs: new Float64Array(Np), phase: new Float64Array(Np * Np), phase2: new Float64Array(Np * Np),
      re: new Float64Array(Nf * Nf), im: new Float64Array(Nf * Nf), psf: new Float64Array(Nf * Nf),
      iu0: new Int32Array(Np), iu1: new Int32Array(Np), fu: new Float64Array(Np)
    };
    // the aperture, antialiased by 4 × 4 supersampling
    const vane = 0.008 * S.D;
    let sumA = 0, sxx = 0;
    for (let i = 0; i < Np; i++) G.xs[i] = (i - Np / 2 + 0.5) * dx;
    for (let j = 0; j < Np; j++) for (let i = 0; i < Np; i++) {
      let t = 0;
      for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
        const x = (i - Np / 2 + (a + 0.5) / 4) * dx, y = (j - Np / 2 + (b + 0.5) / 4) * dx, r = Math.hypot(x, y);
        if (r > S.D / 2 || r < S.obs * S.D / 2) continue;
        if (S.spider && (Math.abs(x) < vane / 2 || Math.abs(y) < vane / 2)) continue;
        t++;
      }
      const v = t / 16;
      G.A[j * Np + i] = v; sumA += v; sxx += v * G.xs[i] * G.xs[i];
    }
    G.sumA = sumA; G.sxx = sxx;
    // AO: actuator grid and the bilinear weights of every pupil sample
    if (/^\d+$/.test(S.corr)) {
      const Na = +S.corr, p = Np / Na, nn = Na + 1;
      G.ao = { Na: Na, nn: nn, k: new Int32Array(Np), w: new Float64Array(Np), num: new Float64Array(nn * nn), den: new Float64Array(nn * nn), val: new Float64Array(nn * nn) };
      for (let i = 0; i < Np; i++) { const u = (i + 0.5) / p, k = Math.min(Na - 1, Math.floor(u)); G.ao.k[i] = k; G.ao.w[i] = u - k; }
    }
    // the perfect telescope and the theoretical long exposure (telescope OTF × atmospheric OTF)
    G.phase.fill(0);
    psf(G.phase);
    G.diff = Float64Array.from(G.psf);
    G.theory = null;
    if (S.corr === 'none') {
      const D = structure(A.r0, S.L0, 3 * S.D), re = G.re, im = G.im, h = Nf / 2;
      for (let j = 0; j < Nf; j++) for (let i = 0; i < Nf; i++) { re[j * Nf + i] = G.diff[((j + h) % Nf) * Nf + (i + h) % Nf]; im[j * Nf + i] = 0; }
      fft2(re, im, Nf, false);
      for (let j = 0; j < Nf; j++) {
        const v = j < h ? j : j - Nf;
        for (let i = 0; i < Nf; i++) {
          const u = i < h ? i : i - Nf, t = Math.exp(-0.5 * D(Math.hypot(u, v) * dx));
          re[j * Nf + i] *= t; im[j * Nf + i] *= t;
        }
      }
      fft2(re, im, Nf, true);
      const th = new Float64Array(Nf * Nf), n2 = 1 / (Nf * Nf);
      for (let j = 0; j < Nf; j++) for (let i = 0; i < Nf; i++) th[((j + h) % Nf) * Nf + (i + h) % Nf] = re[j * Nf + i] * n2;
      G.theory = th;
      G.mTheory = measure(th);
    }
    G.mDiff = measure(G.diff);
    motion.n = 0; motion.sx = motion.sy = motion.sxx = motion.syy = 0;
  }

  // phase over the pupil at time t (rad), the sum of the drifting layers
  function compose(t, out) {
    const Np = G.Np, N = NS, dxs = screens.dxs, st = G.dx / dxs, iu0 = G.iu0, iu1 = G.iu1, fu = G.fu, xs = G.xs;
    out.fill(0);
    for (let l = 0; l < 3; l++) {
      const lay = A.layers[l], s = lay.scale;
      if (!(s > 0)) continue;
      const d = screens.data[l];
      const X0 = lay.vx * t + screens.off[l][0], Y0 = lay.vy * t + screens.off[l][1];
      const u0 = X0 / dxs, v0 = Y0 / dxs;
      for (let i = 0; i < Np; i++) {
        const u = u0 + (i - Np / 2 + 0.5) * st, f = Math.floor(u), m = ((f % N) + N) % N;
        iu0[i] = m; iu1[i] = (m + 1) % N; fu[i] = u - f;
      }
      // subharmonics: smooth over the aperture, so a quadratic about its centre is plenty
      let gx = 0, gy = 0, hxx = 0, hxy = 0, hyy = 0;
      const w = 2 * Math.PI;
      screens.sh[l].forEach(function (k) {
        const th = w * (k[0] * X0 + k[1] * Y0), c = Math.cos(th), sn = Math.sin(th);
        const pr = k[2] * c - k[3] * sn, pi = k[2] * sn + k[3] * c;
        gx -= pi * w * k[0]; gy -= pi * w * k[1];
        hxx -= pr * w * w * k[0] * k[0]; hxy -= pr * w * w * k[0] * k[1]; hyy -= pr * w * w * k[1] * k[1];
      });
      for (let j = 0; j < Np; j++) {
        const v = v0 + (j - Np / 2 + 0.5) * st, f = Math.floor(v), fv = v - f, m = ((f % N) + N) % N;
        const r0 = m * N, r1 = ((m + 1) % N) * N, y = xs[j], o = j * Np;
        const qy = gy * y + 0.5 * hyy * y * y;
        for (let i = 0; i < Np; i++) {
          const a = d[r0 + iu0[i]], b = d[r0 + iu1[i]], c = d[r1 + iu0[i]], e = d[r1 + iu1[i]], x = xs[i];
          const top = a + (b - a) * fu[i], bot = c + (e - c) * fu[i];
          out[o + i] += s * (top + (bot - top) * fv + gx * x + qy + 0.5 * hxx * x * x + hxy * x * y);
        }
      }
    }
  }

  // what the correction removes, measured LAG seconds earlier
  function correct(t) {
    if (S.corr === 'none') return;
    const Np = G.Np, P = G.phase, Q = G.phase2, Aa = G.A, xs = G.xs;
    compose(t - LAG, Q);
    if (S.corr === 'tt') {
      let sx = 0, sy = 0;
      for (let j = 0; j < Np; j++) for (let i = 0; i < Np; i++) { const k = j * Np + i, a = Aa[k] * Q[k]; sx += a * xs[i]; sy += a * xs[j]; }
      const bx = sx / G.sxx, by = sy / G.sxx;
      for (let j = 0; j < Np; j++) for (let i = 0; i < Np; i++) P[j * Np + i] -= bx * xs[i] + by * xs[j];
      return;
    }
    const ao = G.ao, nn = ao.nn, num = ao.num, den = ao.den, val = ao.val, K = ao.k, W = ao.w;
    num.fill(0); den.fill(0);
    for (let j = 0; j < Np; j++) {
      const kj = K[j], wj = W[j];
      for (let i = 0; i < Np; i++) {
        const a = Aa[j * Np + i];
        if (!a) continue;
        const ki = K[i], wi = W[i], q = Q[j * Np + i], n0 = kj * nn + ki;
        const w00 = (1 - wi) * (1 - wj) * a, w10 = wi * (1 - wj) * a, w01 = (1 - wi) * wj * a, w11 = wi * wj * a;
        num[n0] += w00 * q; den[n0] += w00; num[n0 + 1] += w10 * q; den[n0 + 1] += w10;
        num[n0 + nn] += w01 * q; den[n0 + nn] += w01; num[n0 + nn + 1] += w11 * q; den[n0 + nn + 1] += w11;
      }
    }
    const thr = 0.02 * (Np / ao.Na) * (Np / ao.Na);
    for (let k = 0; k < nn * nn; k++) val[k] = den[k] > thr ? num[k] / den[k] : NaN;
    for (let pass = 0; pass < 3; pass++) {                // actuators outside the pupil follow their neighbours
      for (let k = 0; k < nn * nn; k++) {
        if (!isNaN(val[k])) continue;
        const x = k % nn, y = (k - x) / nn;
        let s = 0, c = 0;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
          const xx = x + d[0], yy = y + d[1];
          if (xx < 0 || yy < 0 || xx >= nn || yy >= nn) return;
          const v = val[yy * nn + xx];
          if (!isNaN(v)) { s += v; c++; }
        });
        if (c) val[k] = s / c;
      }
    }
    for (let k = 0; k < nn * nn; k++) if (isNaN(val[k])) val[k] = 0;
    for (let j = 0; j < Np; j++) {
      const kj = K[j], wj = W[j];
      for (let i = 0; i < Np; i++) {
        const ki = K[i], wi = W[i], n0 = kj * nn + ki;
        P[j * Np + i] -= (1 - wj) * ((1 - wi) * val[n0] + wi * val[n0 + 1]) + wj * ((1 - wi) * val[n0 + nn] + wi * val[n0 + nn + 1]);
      }
    }
  }

  // PSF of a phase map into G.psf, centred at (Nf/2, Nf/2), in units of a perfect telescope's peak
  function psf(phase) {
    const Np = G.Np, Nf = G.Nf, re = G.re, im = G.im, Aa = G.A, h = Nf / 2, msk = Nf - 1;
    re.fill(0); im.fill(0);
    for (let j = 0; j < Np; j++) for (let i = 0; i < Np; i++) {
      const a = Aa[j * Np + i];
      if (a) { const p = phase[j * Np + i]; re[j * Nf + i] = a * Math.cos(p); im[j * Nf + i] = a * Math.sin(p); }
    }
    fft2(re, im, Nf, false, Np);
    const norm = 1 / (G.sumA * G.sumA), o = G.psf;
    let peak = 0, pk = 0;
    for (let j = 0; j < Nf; j++) {
      const js = ((j + h) & msk) * Nf, jr = j * Nf;
      for (let i = 0; i < Nf; i++) {
        const v = (re[jr + i] * re[jr + i] + im[jr + i] * im[jr + i]) * norm, k = js + ((i + h) & msk);
        o[k] = v;
        if (v > peak) { peak = v; pk = k; }
      }
    }
    return { peak: peak, pi: pk % Nf, pj: Math.floor(pk / Nf) };
  }
  function frame(t) {
    compose(t, G.phase);
    correct(t);
    return psf(G.phase);
  }

  function centroid(p) {
    const N = G.Nf;
    let s = 0, sx = 0, sy = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const v = p[j * N + i]; s += v; sx += v * i; sy += v * j; }
    return [sx / s, sy / s, s];
  }

  function halfWidth(rr, prof) {                       // radius where the profile falls to half its central value
    const p0 = prof[0];
    for (let k = 1; k < prof.length; k++) {
      if (prof[k] < p0 / 2) return [rr[k - 1] + (rr[k] - rr[k - 1]) * (prof[k - 1] - p0 / 2) / (prof[k - 1] - prof[k]), p0];
    }
    return [NaN, p0];
  }
  // band-limited (sinc) interpolation of the 32 × 32 samples around the centre onto a 4× finer grid
  function fine(p, scale, cx, cy) {
    const N = G.Nf, M = 32, U = 4, F = M * U, msk = N - 1;
    const x0 = Math.round(cx) - M / 2, y0 = Math.round(cy) - M / 2;
    const re = new Float64Array(M * M), im = new Float64Array(M * M), R = new Float64Array(F * F), I = new Float64Array(F * F);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) re[j * M + i] = p[((y0 + j) & msk) * N + ((x0 + i) & msk)] * scale;
    fft2(re, im, M, false);
    for (let j = 0; j < M; j++) {
      const fj = j < M / 2 ? j : j - M + F;
      for (let i = 0; i < M; i++) { const fi = i < M / 2 ? i : i - M + F; R[fj * F + fi] = re[j * M + i]; I[fj * F + fi] = im[j * M + i]; }
    }
    fft2(R, I, F, true);
    const ccx = (cx - x0) * U, ccy = (cy - y0) * U, nb = F, sum = new Float64Array(nb), cnt = new Float64Array(nb), k2 = 1 / (M * M);
    let peak = 0;
    for (let j = 0; j < F; j++) for (let i = 0; i < F; i++) {
      const v = R[j * F + i] * k2, b = Math.floor(Math.hypot(i - ccx, j - ccy) * 2);
      if (v > peak) peak = v;
      if (b < nb) { sum[b] += v; cnt[b]++; }
    }
    const prof = [], rr = [];
    for (let b = 0; b < nb; b++) if (cnt[b]) { prof.push(sum[b] / cnt[b]); rr.push((b + 0.5) / 2 / U); }
    const h = halfWidth(rr, prof);
    return [h[0], h[1], peak];
  }

  // radial profile, FWHM, 50 % encircled energy and peak of a centred PSF
  function measure(p, scale) {
    const N = G.Nf, c = centroid(p), cx = c[0], cy = c[1], nb = N, sum = new Float64Array(nb), cnt = new Float64Array(nb);
    let peak = 0;
    scale = scale || 1;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = p[j * N + i] * scale, b = Math.floor(Math.hypot(i - cx, j - cy) * 2);
      if (v > peak) peak = v;
      if (b < nb) { sum[b] += v; cnt[b]++; }
    }
    const prof = [], rr = [];
    for (let b = 0; b < nb; b++) if (cnt[b]) { prof.push(sum[b] / cnt[b]); rr.push((b + 0.5) / 2); }
    let f = halfWidth(rr, prof), half = f[1] / 2, fwhm = 2 * f[0] * G.sp;
    if (fwhm < 10 * G.sp) {                            // a sharp core: measure it again on a 4× finer grid
      const q = fine(p, scale, cx, cy);
      if (isFinite(q[0])) { fwhm = 2 * q[0] * G.sp; half = q[1] / 2; peak = Math.max(peak, q[2]); }
    }
    const tot = c[2] * scale;
    let acc = 0, ee = NaN;
    for (let b = 0; b < nb; b++) {
      const prev = acc;
      acc += sum[b];
      if (acc >= tot / 2) { ee = 2 * ((b + (tot / 2 - prev) / (sum[b] || 1)) / 2) * G.sp; break; }
    }
    return { fwhm: fwhm, half: half, ee50: ee, peak: peak, r: rr.map(function (x) { return x * G.sp; }), prof: prof, cx: cx, cy: cy };
  }

  /* ------------------------------------------------------------ exposures */
  let run = null, tLive = 0;
  const motion = { n: 0, sx: 0, sy: 0, sxx: 0, syy: 0 };
  const NMAX = { 128: 600, 256: 240, 512: 70 };

  function startRun() {
    const vmax = Math.max.apply(null, A.layers.map(function (l) { return l.J > 0 ? l.v : 0; })) || 1;
    let n = Math.ceil(S.T * vmax / (Math.min(A.r0, S.D) / 4));
    if (S.lucky) n = Math.max(n, 60);
    n = Math.max(1, Math.min(NMAX[G.Nf], n));
    run = {
      T: S.T, n: n, t0: 5000 + Math.random() * 5000, k: 0, acc: new Float64Array(G.Nf * G.Nf),
      score: new Float64Array(n), pass: 1, sel: null, k2: 0, acc2: null, done: false, started: performance.now()
    };
  }
  function step() {
    const r = run, N = G.Nf, h = N / 2, msk = N - 1;
    if (r.pass === 1) {
      const t = r.t0 + (r.k + 0.5) / r.n * r.T, f = frame(t), p = G.psf, a = r.acc;
      for (let k = 0; k < p.length; k++) a[k] += p[k];
      r.score[r.k] = f.peak;
      r.k++;
      if (r.k >= r.n) {
        if (S.lucky) {
          const idx = Array.from({ length: r.n }, function (_, i) { return i; }).sort(function (a, b) { return r.score[b] - r.score[a]; });
          r.sel = idx.slice(0, Math.max(1, Math.round(S.keep * r.n)));
          r.acc2 = new Float64Array(N * N);
          r.pass = 2;
        } else r.done = true;
      }
      return;
    }
    const i = r.sel[r.k2], t = r.t0 + (i + 0.5) / r.n * r.T, f = frame(t), p = G.psf, a = r.acc2;
    // shift and add: the brightest speckle, located to a fraction of a sample, goes to the centre
    const at = function (i, j) { return p[(j & msk) * N + (i & msk)]; };
    const c0 = at(f.pi, f.pj), sub = function (l, r) { const d = l - 2 * c0 + r; return d < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / d)) : 0; };
    const sx = f.pi - h + sub(at(f.pi - 1, f.pj), at(f.pi + 1, f.pj)), sy = f.pj - h + sub(at(f.pi, f.pj - 1), at(f.pi, f.pj + 1));
    const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
    const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
    for (let j = 0; j < N; j++) {
      const j0 = ((j + iy) & msk) * N, j1 = ((j + iy + 1) & msk) * N, jo = j * N;
      for (let q = 0; q < N; q++) {
        const q0 = (q + ix) & msk, q1 = (q + ix + 1) & msk;
        a[jo + q] += w00 * p[j0 + q0] + w10 * p[j0 + q1] + w01 * p[j1 + q0] + w11 * p[j1 + q1];
      }
    }
    r.k2++;
    if (r.k2 >= r.sel.length) r.done = true;
  }
  function runImage() {                                // mean PSF of the exposure so far
    if (!run) return null;
    if (run.pass === 2 && run.k2 > 0) return { p: run.acc2, scale: 1 / run.k2, stack: true };
    if (run.k > 0) return { p: run.acc, scale: 1 / run.k, stack: false };
    return null;
  }

  /* ------------------------------------------------------------ the camera */
  let O = null;                                        // the target, sampled on the detector
  function bilin(p, N, u, v) {
    const i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return 0;
    const fu = u - i, fv = v - j, k = j * N + i;
    return (p[k] * (1 - fu) + p[k + 1] * fu) * (1 - fv) + (p[k + N] * (1 - fu) + p[k + N + 1] * fu) * fv;
  }
  // a centred PSF resampled onto W × W detector pixels, each the mean of k × k samples, offset by (ox, oy) rad
  function toDetector(p, scale, W, pd, ox, oy, dst, gain) {
    const N = G.Nf, h = N / 2, sp = G.sp, k = Math.max(1, Math.min(6, Math.ceil(pd / sp))), w = gain * scale / (k * k);
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      let s = 0;
      for (let b = 0; b < k; b++) {
        const v = h + ((j - W / 2 + (b + 0.5) / k - 0.5) * pd - oy) / sp;
        for (let a = 0; a < k; a++) s += bilin(p, N, h + ((i - W / 2 + (a + 0.5) / k - 0.5) * pd - ox) / sp, v);
      }
      dst[j * W + i] += s * w;
    }
  }
  function pow2(x, cap) { let n = 32; while (n < x && n < cap) n *= 2; return n; }

  function saturnRingTilt(date) {                      // same as in the field of view tool
    const T = (date.getTime() / 86400000 + 2440587.5 - 2451545) / 36525, D = Math.PI / 180;
    function helio(e) {
      const v = e.map(function (x) { return x[0] + x[1] * T; });
      const a = v[0], ec = v[1], I = v[2] * D, w = (v[4] - v[5]) * D, Om = v[5] * D;
      const M = ((v[3] - v[4]) % 360) * D;
      let E = M;
      for (let i = 0; i < 8; i++) E = E - (E - ec * Math.sin(E) - M) / (1 - ec * Math.cos(E));
      const x = a * (Math.cos(E) - ec), y = a * Math.sqrt(1 - ec * ec) * Math.sin(E);
      const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(Om), sO = Math.sin(Om), cI = Math.cos(I), sI = Math.sin(I);
      return [(cw * cO - sw * sO * cI) * x + (-sw * cO - cw * sO * cI) * y, (cw * sO + sw * cO * cI) * x + (-sw * sO + cw * cO * cI) * y, (sw * sI) * x + (cw * sI) * y];
    }
    const ea = helio([[1.00000261, 0.00000562], [0.01671123, -0.00004392], [-0.00001531, -0.01294668], [100.46457166, 35999.37244981], [102.93768193, 0.32327364], [0, 0]]);
    const sa = helio([[9.53667594, -0.0012506], [0.05386179, -0.00050991], [2.48599187, 0.00193609], [49.95424423, 1222.49362201], [92.59887831, -0.41897216], [113.66242448, -0.28867794]]);
    const eps = 23.43928 * D;
    const gx = ea[0] - sa[0], gy0 = ea[1] - sa[1], gz0 = ea[2] - sa[2];
    const gy = gy0 * Math.cos(eps) - gz0 * Math.sin(eps), gz = gy0 * Math.sin(eps) + gz0 * Math.cos(eps);
    const a0 = (40.589 - 0.036 * T) * D, d0 = (83.537 - 0.004 * T) * D;
    return Math.asin((Math.cos(d0) * Math.cos(a0) * gx + Math.cos(d0) * Math.sin(a0) * gy + Math.sin(d0) * gz) / Math.hypot(gx, gy, gz)) / D;
  }
  const TILT = saturnRingTilt(new Date());

  function glow(c, x, y, r, rgb, a) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 2 * Math.PI); c.fill();
  }
  function ell(c, rx, ry) { c.beginPath(); c.ellipse(0, 0, Math.max(rx, 0.01), Math.max(ry, 0.01), 0, 0, 2 * Math.PI); }
  function limb(c, R, Ry, k) {
    const g = c.createRadialGradient(0, 0, R * 0.5, 0, 0, R);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,' + k + ')');
    c.save(); c.scale(1, Ry / R); c.fillStyle = g; ell(c, R, R); c.fill(); c.restore();
  }

  // draw functions work in arcseconds, x to the right, y down, centred on the target
  function drawJupiter(c) {
    const R = 22, Ry = R * 0.935;
    c.save(); ell(c, R, Ry); c.clip();
    const g = c.createLinearGradient(0, -Ry, 0, Ry);
    [[0, '#9C907C'], [0.12, '#B9AC94'], [0.2, '#CDBFA4'], [0.27, '#D9CBAE'], [0.33, '#B38862'], [0.42, '#9E714D'], [0.46, '#EEE3CC'],
     [0.54, '#F2E9D3'], [0.585, '#A57A57'], [0.66, '#AE8763'], [0.71, '#D8CAAD'], [0.8, '#C2B396'], [0.88, '#B5A78E'], [1, '#9C907C']]
      .forEach(function (x) { g.addColorStop(x[0], x[1]); });
    c.fillStyle = g; c.fillRect(-R, -Ry, 2 * R, 2 * Ry);
    const r = rng(7);
    for (let i = 0; i < 26; i++) {                     // festoons and bright spots along the belt edges
      const x = (r() * 2 - 1) * R, y = (i % 2 ? -0.09 : 0.13) * 2 * Ry * (0.9 + 0.2 * r());
      c.save(); c.translate(x, y); c.rotate((r() - 0.5) * 0.8); c.scale(1, 0.28);
      glow(c, 0, 0, 1.2 + 1.5 * r(), i % 3 ? '92,70,60' : '250,245,232', 0.55); c.restore();
    }
    for (let i = 0; i < 9; i++) {                      // white ovals in the south temperate belt
      c.save(); c.translate((r() * 2 - 1) * R * 0.85, 0.5 * Ry); c.scale(1, 0.6); glow(c, 0, 0, 1.1, '250,246,236', 0.9); c.restore();
    }
    c.save(); c.translate(0.32 * R, 0.37 * Ry); c.scale(1, 0.52);
    glow(c, 0, 0, 3.2, '196,108,70', 1); glow(c, 0, 0, 1.6, '214,128,86', 0.8); c.restore();
    c.fillStyle = '#100C0A'; c.beginPath(); c.arc(-5, -0.05 * Ry, 0.55, 0, 2 * Math.PI); c.fill();   // Io's shadow
    c.restore();
    limb(c, R, Ry, 0.5);
    c.fillStyle = '#EEE2B4'; c.beginPath(); c.arc(-25.4, 0.6, 0.6, 0, 2 * Math.PI); c.fill();          // Io
  }
  function drawSaturn(c) {
    const R = 9, Ry = R * 0.902, sb = Math.sin(Math.max(Math.abs(TILT), 0.3) * Math.PI / 180), nearBelow = TILT >= 0;
    function ring(front) {
      c.save(); c.beginPath();
      if (front === nearBelow) c.rect(-3 * R, 0, 6 * R, 3 * R); else c.rect(-3 * R, -3 * R, 6 * R, 3 * R);
      c.clip();
      [[2.03, 2.27, 'rgba(206,190,155,.9)'], [1.53, 1.95, 'rgba(238,224,190,1)'], [1.24, 1.53, 'rgba(170,158,135,.4)']].forEach(function (rg) {
        c.beginPath();
        c.ellipse(0, 0, rg[1] * R, rg[1] * R * sb, 0, 0, 2 * Math.PI);
        c.ellipse(0, 0, rg[0] * R, rg[0] * R * sb, 0, 0, 2 * Math.PI, true);
        c.fillStyle = rg[2]; c.fill('evenodd');
      });
      c.restore();
    }
    ring(false);
    c.save(); ell(c, R, Ry); c.clip();
    const g = c.createLinearGradient(0, -Ry, 0, Ry);
    [[0, '#8F8670'], [0.2, '#C9B992'], [0.4, '#E9DCB8'], [0.5, '#EADDB6'], [0.56, '#C8B387'], [0.62, '#DCCBA1'], [0.7, '#CDBB92'], [1, '#8F8670']]
      .forEach(function (x) { g.addColorStop(x[0], x[1]); });
    c.fillStyle = g; c.fillRect(-R, -Ry, 2 * R, 2 * Ry);
    c.restore();
    limb(c, R, Ry, 0.45);
    ring(true);
  }
  function drawMars(c) {
    const R = 7.5;
    const g = c.createRadialGradient(-0.2 * R, -0.2 * R, 0, 0, 0, R);
    g.addColorStop(0, '#F0A672'); g.addColorStop(1, '#C0643A');
    c.fillStyle = g; ell(c, R, R); c.fill();
    c.save(); ell(c, R, R); c.clip();
    [[-0.15, 0.1, 0.32, 0.14, 0.4], [0.3, 0.25, 0.25, 0.1, -0.3], [0.05, -0.05, 0.12, 0.3, 0.2], [-0.5, -0.2, 0.18, 0.08, 0],
     [0.55, -0.1, 0.12, 0.06, 0.5], [-0.3, 0.42, 0.3, 0.07, 0.1]].forEach(function (m) {
      c.save(); c.translate(m[0] * R, m[1] * R); c.rotate(m[4]); c.scale(1, m[3] / m[2]);
      glow(c, 0, 0, m[2] * R, '105,52,38', 0.7); c.restore();
    });
    c.save(); c.translate(0, -0.88 * R); c.scale(1, 0.38); glow(c, 0, 0, 0.45 * R, '255,255,255', 1); glow(c, 0, 0, 0.3 * R, '255,255,255', 1); c.restore();
    c.restore();
    limb(c, R, R, 0.35);
  }
  const CRATERS = (function () {                       // a fixed field 600″ across, sizes following N(>r) ∝ r^-2
    const r = rng(42), list = [];
    for (let i = 0; i < 40000; i++) list.push([(r() - 0.5) * 600, (r() - 0.5) * 600, Math.min(40, 0.2 / Math.sqrt(1 - r() * 0.99995)), r()]);
    return list.sort(function (a, b) { return b[2] - a[2]; });
  })();
  function drawMoon(c, half) {
    c.fillStyle = '#8E8A84'; c.fillRect(-half, -half, 2 * half, 2 * half);
    const r = rng(9);
    for (let i = 0; i < 14; i++) glow(c, (r() - 0.5) * 300, (r() - 0.5) * 300, 30 + 60 * r(), r() < 0.5 ? '70,68,66' : '170,166,158', 0.35);
    const rt = rng(11);
    for (let i = 0; i < 700; i++) {                    // fine mottling
      glow(c, (rt() - 0.5) * 2 * half, (rt() - 0.5) * 2 * half, half * (0.01 + 0.04 * rt()), rt() < 0.5 ? '60,58,55' : '205,200,192', 0.3);
    }
    const sh = 0.4;                                    // the Sun is low, on the left: long shadows to the right
    CRATERS.forEach(function (k) {
      const x = k[0], y = k[1], R = k[2];
      if (Math.abs(x) > half + R || Math.abs(y) > half + R || R < half / 400) return;
      c.save(); c.beginPath(); c.arc(x, y, R, 0, 2 * Math.PI); c.clip();
      c.fillStyle = '#161514'; c.fillRect(x - R, y - R, 2 * R, 2 * R);
      c.fillStyle = '#857F78'; c.beginPath(); c.arc(x + sh * R, y, R, 0, 2 * Math.PI); c.fill();
      c.restore();
      c.lineWidth = R * 0.22;
      c.strokeStyle = 'rgba(240,236,228,.95)'; c.beginPath(); c.arc(x, y, R * 0.9, -1.2, 1.2); c.stroke();
      c.strokeStyle = 'rgba(200,196,188,.35)'; c.beginPath(); c.arc(x, y, R * 1.08, Math.PI - 1, Math.PI + 1); c.stroke();
      if (R > 6 && k[3] < 0.5) { c.fillStyle = 'rgba(225,220,212,.85)'; c.beginPath(); c.arc(x + 0.05 * R, y, 0.12 * R, 0, 2 * Math.PI); c.fill(); }
    });
    const g = c.createLinearGradient(half, 0, -half, 0);   // night is to the right, away from the Sun
    g.addColorStop(0, 'rgba(0,0,0,.35)'); g.addColorStop(0.5, 'rgba(0,0,0,.08)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(-half, -half, 2 * half, 2 * half);
  }

  function buildObject() {
    const lamD = S.lam / S.D;
    const core = Math.max(A.epsVK, lamD) * (S.corr === 'none' ? 1 : 0.5);
    let field, ext = true;
    if (S.target === 'star') { field = Math.max(9 * core, 14 * lamD); ext = false; }
    else if (S.target === 'double') { field = Math.max(9 * core, 2.4 * S.sep + 7 * core, 14 * lamD); ext = false; }
    else if (S.target === 'jupiter') field = 56 / RAD;
    else if (S.target === 'saturn') field = 46 / RAD;
    else if (S.target === 'mars') field = 19 / RAD;
    else field = 1e9;
    const W = pow2(field / S.pd, ext ? 512 : 256);
    O = { ext: ext, cropped: ext && S.target !== 'moon' && field / S.pd > W };
    // the circular convolution wraps light round the edges: hide a margin where the frame is filled
    const margin = ext && (S.target === 'moon' || O.cropped) ? Math.min(W / 8, Math.ceil(2.5 * core / S.pd)) : 0;
    O.full = makeObj(W, S.pd, margin);
    O.live = W > 256 ? makeObj(W / 2, S.pd * 2, Math.ceil(margin / 2)) : O.full;   // the live view runs at half resolution
  }
  function makeObj(W, pd, margin) {
    const o = { W: W, pd: pd, margin: margin };
    if (!O.ext) return o;
    const pdA = pd * RAD, cv = document.createElement('canvas'), ss = 2;
    cv.width = cv.height = W * ss;
    const c = cv.getContext('2d');
    c.fillStyle = '#000'; c.fillRect(0, 0, W * ss, W * ss);
    c.translate(W * ss / 2, W * ss / 2);
    c.scale(ss / pdA, ss / pdA);
    if (S.target === 'jupiter') drawJupiter(c);
    else if (S.target === 'saturn') drawSaturn(c);
    else if (S.target === 'mars') drawMars(c);
    else drawMoon(c, W * pdA / 2);
    const d = c.getImageData(0, 0, W * ss, W * ss).data, n = W * W;
    const ch = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      for (let q = 0; q < 3; q++) {
        let t = 0;
        for (let b = 0; b < ss; b++) for (let a = 0; a < ss; a++) t += d[((j * ss + b) * W * ss + i * ss + a) * 4 + q];
        ch[q][j * W + i] = t / (ss * ss * 255);
      }
    }
    o.fa = [ch[0], ch[1]];                              // FFT of R + iG
    o.fb = [ch[2], new Float64Array(n)];                // FFT of B
    fft2(o.fa[0], o.fa[1], W, false);
    fft2(o.fb[0], o.fb[1], W, false);
    return o;
  }

  // image of the target through a PSF (centred, Strehl units) on the pixels of object o
  function camera(p, scale, o) {
    const W = o.W, n = W * W;
    if (!O.ext) {
      const img = new Float64Array(n);
      if (S.target === 'double') {
        const pa = 50 * Math.PI / 180, f = Math.pow(10, -0.4 * S.dm);
        toDetector(p, scale, W, o.pd, -0.5 * S.sep * Math.sin(pa), 0.5 * S.sep * Math.cos(pa), img, 1);
        toDetector(p, scale, W, o.pd, 0.5 * S.sep * Math.sin(pa), -0.5 * S.sep * Math.cos(pa), img, f);
      } else toDetector(p, scale, W, o.pd, 0, 0, img, 1);
      return [img];
    }
    const P = new Float64Array(n), Q = new Float64Array(n), h = W / 2;
    toDetector(p, scale, W, o.pd, 0, 0, P, 1);
    let tot = 0;
    for (let k = 0; k < n; k++) tot += P[k];
    const Pr = new Float64Array(n);                    // unit flux, centre moved to the origin
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) Pr[((j + h) % W) * W + (i + h) % W] = P[j * W + i] / (tot || 1);
    fft2(Pr, Q, W, false);
    const ar = new Float64Array(n), ai = new Float64Array(n), br = new Float64Array(n), bi = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      const pr = Pr[k], pi = Q[k];
      ar[k] = o.fa[0][k] * pr - o.fa[1][k] * pi; ai[k] = o.fa[0][k] * pi + o.fa[1][k] * pr;
      br[k] = o.fb[0][k] * pr - o.fb[1][k] * pi; bi[k] = o.fb[0][k] * pi + o.fb[1][k] * pr;
    }
    fft2(ar, ai, W, true); fft2(br, bi, W, true);
    const sc = 1 / n;
    for (let k = 0; k < n; k++) { ar[k] *= sc; ai[k] *= sc; br[k] *= sc; }
    return [ar, ai, br];
  }

  function stretchMode() { return S.stretch === 'auto' ? (O.ext ? 'lin' : 'sqrt') : S.stretch; }
  function paint(canvas, ch, o) {
    const W = o.W, m = o.margin, V = W - 2 * m, ctx = canvas.getContext('2d');
    if (canvas.width !== V) { canvas.width = V; canvas.height = V; }
    const id = ctx.createImageData(V, V), d = id.data, sm = stretchMode();
    let norm = 1;
    if (!O.ext) { norm = 0; for (let k = 0; k < ch[0].length; k++) if (ch[0][k] > norm) norm = ch[0][k]; norm = norm || 1; }
    const f = sm === 'lin' ? function (x) { return x; } : sm === 'sqrt' ? Math.sqrt : function (x) { return Math.log10(1 + 999 * x) / 3; };
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const k = (j + m) * W + i + m, o4 = (j * V + i) * 4;
      for (let q = 0; q < 3; q++) {
        const v = (ch.length === 1 ? ch[0][k] : ch[q][k]) / norm;
        d[o4 + q] = Math.round(255 * f(Math.min(1, Math.max(0, v))));
      }
      d[o4 + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  }

  /* ------------------------------------------------------------ phase screen view */
  const PG = 128;
  const pupilBuf = document.createElement('canvas');
  pupilBuf.width = pupilBuf.height = PG;
  let pupilSigma = 0;
  const PAPER = [248, 250, 251], BLUE = [47, 111, 168], RED = [179, 38, 30], PLATE = [204, 211, 219];
  function drawPupil(t) {
    const span = 1.7 * S.D, d = span / PG, N = NS, dxs = screens.dxs, vals = new Float64Array(PG * PG), inside = new Uint8Array(PG * PG);
    for (let l = 0; l < 3; l++) {
      const lay = A.layers[l];
      if (!(lay.scale > 0)) continue;
      const D = screens.data[l], X0 = lay.vx * t + screens.off[l][0], Y0 = lay.vy * t + screens.off[l][1];
      for (let j = 0; j < PG; j++) {
        const v = (Y0 + (j - PG / 2 + 0.5) * d) / dxs, fj = Math.floor(v), fv = v - fj, m = ((fj % N) + N) % N, r0 = m * N, r1 = ((m + 1) % N) * N;
        for (let i = 0; i < PG; i++) {
          const u = (X0 + (i - PG / 2 + 0.5) * d) / dxs, fi = Math.floor(u), fu = u - fi, mi = ((fi % N) + N) % N, mi1 = (mi + 1) % N;
          const top = D[r0 + mi] + (D[r0 + mi1] - D[r0 + mi]) * fu, bot = D[r1 + mi] + (D[r1 + mi1] - D[r1 + mi]) * fu;
          vals[j * PG + i] += lay.scale * (top + (bot - top) * fv);
        }
      }
    }
    let s = 0, s2 = 0, n = 0;
    for (let j = 0; j < PG; j++) for (let i = 0; i < PG; i++) {
      const x = (i - PG / 2 + 0.5) * d, y = (j - PG / 2 + 0.5) * d, r = Math.hypot(x, y);
      if (r <= S.D / 2 && r >= S.obs * S.D / 2) { inside[j * PG + i] = 1; s += vals[j * PG + i]; s2 += vals[j * PG + i] * vals[j * PG + i]; n++; }
    }
    const mean = s / n, sig = Math.sqrt(Math.max(1e-12, s2 / n - mean * mean));
    pupilSigma = pupilSigma ? pupilSigma * 0.95 + sig * 0.05 : sig;
    const lim = 2.5 * pupilSigma;
    const c = pupilBuf.getContext('2d'), id = c.createImageData(PG, PG), px = id.data;
    for (let k = 0; k < PG * PG; k++) {
      const t2 = Math.max(-1, Math.min(1, (vals[k] - mean) / lim)), to = t2 < 0 ? BLUE : RED, a = Math.abs(t2);
      for (let q = 0; q < 3; q++) {
        let v = PAPER[q] + (to[q] - PAPER[q]) * a;
        if (!inside[k]) v = v * 0.45 + PLATE[q] * 0.55;
        px[k * 4 + q] = v;
      }
      px[k * 4 + 3] = 255;
    }
    c.putImageData(id, 0, 0);
    const cv = el.pupil, ctx = cv.getContext('2d'), Wc = cv.width;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(pupilBuf, 0, 0, Wc, Wc);
    const R = Wc / 1.7 / 2;
    ctx.strokeStyle = '#17213A'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(Wc / 2, Wc / 2, R, 0, 2 * Math.PI); ctx.stroke();
    if (S.obs > 0) { ctx.beginPath(); ctx.arc(Wc / 2, Wc / 2, R * S.obs, 0, 2 * Math.PI); ctx.stroke(); }
    const opd = lim * S.lam / (2 * Math.PI) * 1e9;
    el.scale.innerHTML = '<span class="see-ramp"></span><span>−' + nf(opd, 0) + ' nm</span><span>0</span><span>+' + nf(opd, 0) + ' nm</span>';
  }

  /* ------------------------------------------------------------ charts (SVG) */
  const NSVG = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, parent) {
    const e = document.createElementNS(NSVG, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(e);
    return e;
  }
  function txt(parent, x, y, s, attrs) {
    const e = svg('text', Object.assign({ x: x, y: y }, attrs || {}), parent);
    e.textContent = s;
    return e;
  }
  function supExp(e) { return '10' + String(e).split('').map(function (c) { return SUP[c]; }).join(''); }

  function drawCn2() {
    const Wv = 320, Hv = 300, ml = 46, mr = 12, mt = 12, mb = 40, pw = Wv - ml - mr, ph = Hv - mt - mb, HMAX = 20000;
    let mx = 0, mn = Infinity;
    for (let i = 0; i <= 200; i++) { const v = A.cn2(HMAX * i / 200); mx = Math.max(mx, v); mn = Math.min(mn, v); }
    const hi = Math.ceil(Math.log10(mx)), lo = Math.max(hi - 6, Math.floor(Math.log10(mn)));
    const X = function (v) { return ml + (Math.log10(Math.max(v, Math.pow(10, lo))) - lo) / (hi - lo) * pw; };
    const Y = function (h) { return mt + ph - Math.sqrt(Math.max(0, h) / HMAX) * ph; };   // square-root axis spreads the lowest kilometres
    el.cn2.innerHTML = '';
    const s = svg('svg', { viewBox: '0 0 ' + Wv + ' ' + Hv, class: 'see-svg', role: 'img', 'aria-label': L('C²n profile', 'C²n profili') }, el.cn2);
    for (let e = lo; e <= hi; e++) {
      svg('line', { x1: X(Math.pow(10, e)), x2: X(Math.pow(10, e)), y1: mt, y2: mt + ph, class: 'see-grid' }, s);
      if ((hi - e) % 2 === 0 || hi - lo <= 4) txt(s, X(Math.pow(10, e)), mt + ph + 15, supExp(e), { class: 'see-tick', 'text-anchor': 'middle' });
    }
    [0, 1000, 2500, 5000, 10000, 15000, 20000].forEach(function (h) {
      svg('line', { x1: ml, x2: ml + pw, y1: Y(h), y2: Y(h), class: 'see-grid' }, s);
      txt(s, ml - 6, Y(h) + 4, nf(h / 1000, h % 1000 ? 1 : 0), { class: 'see-tick', 'text-anchor': 'end' });
    });
    txt(s, ml + pw / 2, Hv - 6, 'C²ₙ (m⁻²ᐟ³)', { class: 'see-axis', 'text-anchor': 'middle' });
    txt(s, 12, mt + ph / 2, L('Altitude above the site (km)', 'Gözlem yerinden yükseklik (km)'), { class: 'see-axis', 'text-anchor': 'middle', transform: 'rotate(-90 12 ' + (mt + ph / 2) + ')' });
    let d = 'M' + ml + ' ' + Y(0), line = '';
    for (let i = 0; i <= 240; i++) {
      const h = HMAX * Math.pow(i / 240, 1.6), x = X(A.cn2(h)), y = Y(h);
      d += ' L' + x.toFixed(1) + ' ' + y.toFixed(1);
      line += (i ? ' L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    d += ' L' + ml + ' ' + Y(HMAX) + ' Z';
    svg('path', { d: d, class: 'see-area' }, s);
    svg('path', { d: line, class: 'see-line-blue' }, s);
    const names = [L('ground', 'yer'), L('middle', 'orta'), L('high', 'yüksek')];
    let lastY = Infinity;
    A.layers.forEach(function (l, i) {
      if (!(l.J > 0)) return;
      const y = Y(Math.min(l.h, HMAX)), ly = Math.min(y - 5, lastY - 14);
      lastY = ly;
      svg('line', { x1: ml, x2: ml + pw, y1: y, y2: y, class: 'see-layer' }, s);
      svg('circle', { cx: X(A.cn2(l.h)), cy: y, r: 4, class: 'see-dot' }, s);
      txt(s, ml + pw - 2, ly, names[i] + ', ' + pct(Math.round(l.frac * 100)) + ', ' + nf(l.v, 0) + ' m/s', { class: 'see-label', 'text-anchor': 'end' });
    });
    const tip = txt(s, ml + 6, mt + 12, '', { class: 'see-label' }), hl = svg('line', { x1: ml, x2: ml + pw, y1: 0, y2: 0, class: 'see-cross', visibility: 'hidden' }, s);
    const hit = svg('rect', { x: ml, y: mt, width: pw, height: ph, fill: 'transparent' }, s);
    function move(ev) {
      const b = s.getBoundingClientRect(), y = (ev.clientY - b.top) / b.height * Hv, h = HMAX * Math.pow(Math.max(0, Math.min(1, (mt + ph - y) / ph)), 2);
      hl.setAttribute('y1', Y(h)); hl.setAttribute('y2', Y(h)); hl.setAttribute('visibility', 'visible');
      tip.textContent = nf(h / 1000, 1) + ' km: ' + sci(A.cn2(h)) + ', ' + nf(A.wind(h), 0) + ' m/s';
    }
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerleave', function () { hl.setAttribute('visibility', 'hidden'); tip.textContent = ''; });
  }

  const SERIES = [
    { key: 'meas', cls: 'see-s-meas', en: 'Your exposure', tr: 'Pozunuz' },
    { key: 'theory', cls: 'see-s-theory', en: 'Theory, long exposure', tr: 'Kuram, uzun poz' },
    { key: 'live', cls: 'see-s-live', en: 'This instant', tr: 'Bu an' },
    { key: 'diff', cls: 'see-s-diff', en: 'Perfect telescope, no atmosphere', tr: 'Atmosfersiz kusursuz teleskop' }
  ];
  el.legend.innerHTML = SERIES.map(function (s) {
    return '<li data-k="' + s.key + '"><svg width="26" height="10" aria-hidden="true"><line x1="1" y1="5" x2="25" y2="5" class="' + s.cls + '"/></svg>' + L(s.en, s.tr) + '</li>';
  }).join('');
  let prof = { svg: null };
  function drawProfile(curves, fwhm) {
    const Wv = Math.round(Math.max(340, Math.min(640, el.prof.clientWidth || 640))), Hv = Math.round(Math.max(230, Wv * 0.44));
    const ml = 50, mr = 14, mt = 12, mb = 38, pw = Wv - ml - mr, ph = Hv - mt - mb;
    const base = Math.max(curves.theory ? curves.theory.fwhm : 0, fwhm || 0, G.mDiff.fwhm);
    const xmax = Math.max(2.2 * base, 3.5 * S.lam / S.D) * RAD;
    const lo = -4;
    const X = function (r) { return ml + r * RAD / xmax * pw; };
    const Y = function (v) { return mt + (0 - Math.max(lo, Math.log10(Math.max(v, 1e-9)))) / (0 - lo) * ph; };
    el.prof.innerHTML = '';
    const s = svg('svg', { viewBox: '0 0 ' + Wv + ' ' + Hv, class: 'see-svg', role: 'img', 'aria-label': L('Radial profile of the PSF', 'PSF’nin radyal profili') }, el.prof);
    for (let e = lo; e <= 0; e++) {
      svg('line', { x1: ml, x2: ml + pw, y1: Y(Math.pow(10, e)), y2: Y(Math.pow(10, e)), class: 'see-grid' }, s);
      txt(s, ml - 6, Y(Math.pow(10, e)) + 4, e === 0 ? '1' : supExp(e), { class: 'see-tick', 'text-anchor': 'end' });
    }
    const stepA = [0.05, 0.1, 0.2, 0.25, 0.5, 1, 2, 5].find(function (v) { return xmax / v <= 7; }) || 10;
    for (let a = 0; a <= xmax + 1e-9; a += stepA) {
      svg('line', { x1: X(a / RAD), x2: X(a / RAD), y1: mt, y2: mt + ph, class: 'see-grid' }, s);
      txt(s, X(a / RAD), mt + ph + 15, nf(a, stepA < 0.1 ? 2 : stepA < 1 ? (stepA === 0.25 ? 2 : 1) : 0) + '″', { class: 'see-tick', 'text-anchor': 'middle' });
    }
    txt(s, ml + pw / 2, Hv - 6, L('Distance from the centre', 'Merkezden uzaklık'), { class: 'see-axis', 'text-anchor': 'middle' });
    SERIES.slice().reverse().forEach(function (se) {
      const c = curves[se.key];
      if (!c) return;
      let d = '';
      for (let k = 0; k < c.r.length; k++) {
        if (c.r[k] * RAD > xmax) break;
        d += (d ? ' L' : 'M') + X(c.r[k]).toFixed(1) + ' ' + Y(c.prof[k]).toFixed(1);
      }
      svg('path', { d: d, class: se.cls }, s);
    });
    $$('.see-legend li').forEach(function (li) { li.hidden = !curves[li.dataset.k]; });
    if (curves.meas && isFinite(fwhm)) {
      const x = X(fwhm / 2), y = Y(curves.meas.half);
      svg('line', { x1: ml, x2: x, y1: y, y2: y, class: 'see-half' }, s);
      svg('circle', { cx: x, cy: y, r: 4, class: 'see-dot-red' }, s);
      txt(s, x + 8, y - 6, 'FWHM ' + arcs(fwhm), { class: 'see-label' });
    }
    const vl = svg('line', { x1: 0, x2: 0, y1: mt, y2: mt + ph, class: 'see-cross', visibility: 'hidden' }, s);
    const tip = txt(s, ml + pw - 4, mt + 14, '', { class: 'see-label', 'text-anchor': 'end' });
    const hit = svg('rect', { x: ml, y: mt, width: pw, height: ph, fill: 'transparent' }, s);
    hit.addEventListener('pointermove', function (ev) {
      const b = s.getBoundingClientRect(), x = (ev.clientX - b.left) / b.width * Wv, r = Math.max(0, (x - ml) / pw * xmax) / RAD;
      vl.setAttribute('x1', X(r)); vl.setAttribute('x2', X(r)); vl.setAttribute('visibility', 'visible');
      const parts = [arcs(r)];
      SERIES.forEach(function (se) {
        const c = curves[se.key];
        if (!c) return;
        let k = 0;
        while (k < c.r.length - 1 && c.r[k] < r) k++;
        parts.push(L(se.en, se.tr) + ' ' + sci(c.prof[k], 1));
      });
      tip.textContent = parts.join('   ');
    });
    hit.addEventListener('pointerleave', function () { vl.setAttribute('visibility', 'hidden'); tip.textContent = ''; });
  }

  /* ------------------------------------------------------------ text: the C²n chain, results, notes */
  function kv(label, value) { return '<div class="stats-kv"><dt>' + label + '</dt><dd>' + value + '</dd></div>'; }
  function dec(t) { return TR ? t.replace(/(\d)\.(\d)/g, '$1,$2') : t; }   // 0.314 -> 0,314

  function writeMath() {
    const lamNm = S.lam * 1e9, X = A.secz;
    const lines = [
      ['r₀ = 0.98 λ / ε', '= ' + nf(0.98, 2) + ' × 500 nm / ' + nf(S.seeing, 2) + '″ = ' + nf(S.r0 * 100, 1) + ' cm', L('at 500 nm, at the zenith', '500 nm’de, başucunda')],
      ['∫ C²ₙ(h) dh = r₀<sup>−5/3</sup> / (0.423 k²)', '= ' + sci(A.J, 2) + ' m<sup>1/3</sup>', L('k = 2π / 500 nm; split as shown in the profile', 'k = 2π / 500 nm; profildeki gibi paylaştırılır')],
      ['r₀(λ, ζ) = [0.423 k² sec ζ ∫ C²ₙ dh]<sup>−3/5</sup>', '= ' + nf(A.r0 * 100, 1) + ' cm', L('at ' + nf(lamNm, 0) + ' nm and airmass ', nf(lamNm, 0) + ' nm’de ve hava kütlesi ') + nf(X, 2) + L('', ' iken')],
      ['ε = 0.98 λ / r₀', '= ' + arcs(A.epsK) + ' (Kolmogorov), ' + arcs(A.epsVK) + ' (L₀ = ' + S.L0 + ' m)', L('FWHM of a long exposure; a finite outer scale makes it smaller', 'uzun pozun FWHM’si; sonlu dış ölçek onu küçültür')],
      ['θ₀ = 0.314 r₀ / (h̄ sec ζ)', '= ' + arcs(A.theta0), 'h̄ = [∫ C²ₙ h<sup>5/3</sup> dh / ∫ C²ₙ dh]<sup>3/5</sup> = ' + nf(A.hbar / 1000, 1) + ' km'],
      ['τ₀ = 0.314 r₀ / v̄', '= ' + dur(A.tau0), 'v̄ = [∫ C²ₙ v<sup>5/3</sup> dh / ∫ C²ₙ dh]<sup>3/5</sup> = ' + nf(A.vbar, 1) + ' m/s']
    ];
    el.math.innerHTML = '<h3 class="see-h">' + L('From seeing to C²ₙ and back', 'Seeing’den C²ₙ’ye ve geri') + '</h3><dl class="see-eq">' +
      lines.map(function (l) { return '<div><dt>' + dec(l[0]) + '</dt><dd>' + l[1] + '<span>' + l[2] + '</span></dd></div>'; }).join('') + '</dl>';
  }

  let lastMeas = null;
  function writeResults(m, frames) {
    const pdA = S.pd * RAD, lamD = S.lam / S.D, ratio = G.ratio;
    const scint = S.T >= 0.05 ? 0.09 * Math.pow(S.D * 100, -2 / 3) * Math.pow(A.secz, 1.75) * Math.exp(-S.site / 8000) / Math.sqrt(2 * S.T) : NaN;
    const tilt = Math.sqrt(0.17) * lamD * Math.pow(ratio, 5 / 6);
    const motionRms = motion.n > 30 ? Math.sqrt(0.5 * ((motion.sxx / motion.n - Math.pow(motion.sx / motion.n, 2)) + (motion.syy / motion.n - Math.pow(motion.sy / motion.n, 2)))) * G.sp : NaN;
    const thF = G.mTheory ? G.mTheory.fwhm : NaN;
    const g1 = [
      kv('r₀ ' + L('at', '') + ' ' + nf(S.lam * 1e9, 0) + ' nm' + L('', '’de'), nf(A.r0 * 100, 1) + ' cm'),
      kv(L('Seeing, Kolmogorov', 'Seeing, Kolmogorov'), arcs(A.epsK)),
      kv(L('Seeing, with L₀', 'Seeing, L₀ ile'), arcs(A.epsVK)),
      kv(L('Isoplanatic angle θ₀', 'İzoplanatik açı θ₀'), arcs(A.theta0)),
      kv(L('Coherence time τ₀', 'Eşevreylilik süresi τ₀'), dur(A.tau0)),
      kv(L('Greenwood frequency', 'Greenwood frekansı'), nf(0.134 / A.tau0, 0) + ' Hz'),
      kv(L('Scintillation in this exposure', 'Bu pozdaki sintilasyon'), isFinite(scint) ? nf(scint * 1086, scint * 1086 < 10 ? 1 : 0) + ' mmag' : '—')
    ];
    const g2 = [
      kv('D / r₀', nf(ratio, 1)),
      kv(L('Diffraction limit 1.22 λ/D', 'Kırınım sınırı 1,22 λ/D'), arcs(1.22 * lamD)),
      kv(L('Speckles at once, about', 'Aynı anda speckle, yaklaşık'), nf(Math.max(1, ratio * ratio), 0)),
      kv(L('Image scale', 'Görüntü ölçeği'), nf(pdA, pdA < 1 ? 3 : 2) + '″/' + L('pixel', 'piksel')),
      kv(L('Focal ratio', 'Odak oranı'), 'f/' + nf(S.fl / S.D, 1)),
      kv(L('Image motion, theory (one axis)', 'Görüntü kayması, kuram (tek eksen)'), arcs(tilt)),
      kv(L('Image motion, measured live', 'Görüntü kayması, canlı ölçülen'), isFinite(motionRms) ? arcs(motionRms) : '…')
    ];
    const g3 = m ? [
      kv('FWHM', arcs(m.fwhm) + ' (' + nf(m.fwhm / S.pd, 1) + ' px)'),
      kv(L('FWHM, theory', 'FWHM, kuram'), isFinite(thF) && !S.lucky ? arcs(thF) : '—'),
      kv(L('50 % of the light within', 'Işığın %50’si şu çapta'), arcs(m.ee50)),
      kv(L('Strehl ratio', 'Strehl oranı'), pct(nf(m.peak * 100, m.peak < 0.01 ? 2 : 1))),
      kv(L('Frames simulated', 'Benzetilen kare'), frames)
    ] : [];
    el.results.innerHTML =
      '<h3 class="see-h">' + L('Atmosphere', 'Atmosfer') + '</h3><dl class="stats-kv-grid">' + g1.join('') + '</dl>' +
      '<h3 class="see-h">' + L('Telescope and camera', 'Teleskop ve kamera') + '</h3><dl class="stats-kv-grid">' + g2.join('') + '</dl>' +
      (m ? '<h3 class="see-h">' + (S.lucky ? L('Your stacked frames', 'Yığdığınız kareler') : L('Your exposure', 'Pozunuz')) + '</h3><dl class="stats-kv-grid">' + g3.join('') + '</dl>' : '');

    const notes = [];
    if (S.T < A.tau0) notes.push(L('The exposure is shorter than τ₀, so the speckle pattern is frozen: each frame is a sharp but broken image, and its FWHM changes from one exposure to the next.', 'Poz τ₀’dan kısa, bu yüzden speckle deseni donmuş durumda: her kare keskin ama parçalı bir görüntü ve FWHM’si pozdan poza değişir.'));
    else if (S.T > 300 * A.tau0) notes.push(L('The exposure is hundreds of τ₀ long, so the speckles and the image motion average into the smooth seeing disk.', 'Poz τ₀’ın yüzlerce katı; speckle’lar ve görüntü kayması ortalanarak düzgün seeing diskine dönüşüyor.'));
    if (ratio < 2) notes.push(L('The aperture is smaller than about two r₀: the star stays close to the Airy pattern and the seeing mostly shows as image motion.', 'Açıklık yaklaşık iki r₀’dan küçük: yıldız Airy desenine yakın kalır, seeing çoğunlukla görüntü kayması olarak görünür.'));
    else if (ratio > 6 && S.corr === 'none') notes.push(L('With D/r₀ = ' + nf(ratio, 0) + ' the resolution is set by the atmosphere, not by the aperture.', 'D/r₀ = ' + nf(ratio, 0) + ' iken çözünürlüğü açıklık değil atmosfer belirler.'));
    const fpx = (m ? m.fwhm : thF) / S.pd;
    if (isFinite(fpx)) {
      if (fpx < 2) notes.push(L('The FWHM covers only ' + nf(fpx, 1) + ' pixels: undersampled. A longer focal length (a Barlow) would record more detail.', 'FWHM yalnızca ' + nf(fpx, 1) + ' piksel: örnekleme yetersiz. Daha uzun bir odak uzunluğu (Barlow) daha çok ayrıntı kaydeder.'));
      else if (fpx > 6) notes.push(L('The FWHM spans ' + nf(fpx, 1) + ' pixels: oversampled. A shorter focal length would give a brighter image without losing detail.', 'FWHM ' + nf(fpx, 1) + ' piksel: gereğinden sık örnekleme. Daha kısa bir odak uzunluğu ayrıntı kaybetmeden daha parlak bir görüntü verir.'));
    }
    if (S.target === 'double') {
      const sepOk = m && S.sep > m.fwhm;
      notes.push(sepOk ? L('The pair is wider than the FWHM, so it is split in this exposure.', 'Çift FWHM’den geniş; bu pozda ayrılıyor.')
        : L('The pair is closer than the FWHM: in a long exposure it blends; short frames or lucky imaging may still split it.', 'Çift FWHM’den yakın: uzun pozda birleşir; kısa kareler ya da şanslı görüntüleme yine de ayırabilir.'));
    }
    if (S.lucky && run && run.sel) notes.push(L('Lucky imaging: the sharpest ' + run.sel.length + ' of ' + run.n + ' instants, each re-centred on its brightest speckle and added.', 'Şanslı görüntüleme: ' + run.n + ' anın en keskin ' + run.sel.length + ' tanesi, her biri en parlak speckle’ına göre ortalanıp toplandı.'));
    if (S.corr !== 'none') notes.push(L('The correction uses the wavefront measured 1 ms earlier, so fast turbulence (short τ₀) leaves a residual.', 'Düzeltme 1 ms önce ölçülen dalga cephesini kullanır; hızlı türbülans (kısa τ₀) bir artık bırakır.'));
    if (O && O.cropped) notes.push(L('The planet is larger than the 512-pixel frame simulated here, so only its centre is shown.', 'Gezegen burada benzetilen 512 piksellik kareden büyük; yalnızca orta kısmı gösteriliyor.'));
    if (O && O.live !== O.full) notes.push(L('The live view is drawn with pixels twice as large to keep it smooth; the exposure uses your real pixels.', 'Canlı görünüm akıcı kalsın diye iki kat büyük piksellerle çiziliyor; poz gerçek piksellerinizi kullanır.'));
    notes.push(L('How it is computed: three frozen-flow von Kármán layers on a ' + G.Np + ' × ' + G.Np + ' pupil grid, light of a single wavelength, one Fourier transform per instant. The exposure uses ' + frames + ' instants spread over its length.',
      'Hesaplama: ' + G.Np + ' × ' + G.Np + ' açıklık ızgarasında üç donmuş akışlı von Kármán katmanı, tek dalga boyunda ışık, her an için bir Fourier dönüşümü. Poz, süresine yayılmış ' + frames + ' an kullanır.'));
    el.notes.innerHTML = notes.map(function (n) { return '<li>' + n + '</li>'; }).join('');
    el.warn.hidden = !G.capped;
    if (G.capped) el.warn.textContent = L('The telescope is very large compared with r₀ (D/r₀ = ' + nf(ratio, 0) + '). The simulated field is narrower than the seeing halo, so the exposure is only approximate.', 'Teleskop r₀’a göre çok büyük (D/r₀ = ' + nf(ratio, 0) + '). Benzetilen alan seeing halesinden dar; poz yalnızca yaklaşık.');
  }

  /* ------------------------------------------------------------ the loop */
  let liveGap = 30, paused = REDUCED, visible = true, raf = 0, lastT = 0, lastLive = 0, lastExpDraw = 0, lastLiveProf = 0, liveCurve = null, expDirty = true;
  let pendingSetup = 0, pendingKind = null;

  function drawExposure(final) {
    const R = runImage();
    if (!R) return;
    paint(el.exp, camera(R.p, R.scale, O.full), O.full);
    const m = measure(R.p, R.scale);
    lastMeas = m;
    const frames = run.pass === 2 ? run.k2 + ' / ' + run.sel.length + L(' kept of ', ', toplam ') + run.n : run.k + ' / ' + run.n;
    drawProfile({ meas: m, theory: S.lucky ? null : G.mTheory, live: liveCurve, diff: G.mDiff }, m.fwhm);
    writeResults(m, frames);
    const doneFrac = run.pass === 2 ? 0.5 + 0.5 * run.k2 / run.sel.length : (S.lucky ? 0.5 : 1) * run.k / run.n;
    el.progress.style.width = (100 * (run.done ? 1 : doneFrac)).toFixed(1) + '%';
    el.exptitle.textContent = S.lucky ? L('Stack of the sharpest frames', 'En keskin karelerin yığını') : L('Your exposure', 'Pozunuz');
    el.expcap.textContent = (S.lucky ? L('best ' + Math.round(S.keep * 100) + ' % of ', 'toplam ') + dur(S.T) + L('', ' içinden en iyi %' + Math.round(S.keep * 100)) : dur(S.T)) +
      ', FWHM ' + arcs(m.fwhm) + (run.done ? '' : L(', exposing…', ', pozlanıyor…'));
    if (final) save();
  }

  function tick(now) {
    raf = 0;
    if (!G) return;
    const dt = Math.min(0.1, (now - (lastT || now)) / 1000);
    lastT = now;
    const t0 = performance.now();
    if (!paused) tLive += dt * S.speed;
    if (now - lastLive > liveGap || !lastLive) {
      lastLive = now;
      frame(tLive);
      const c = centroid(G.psf);
      if (!paused) {
        motion.n++; motion.sx += c[0]; motion.sy += c[1]; motion.sxx += c[0] * c[0]; motion.syy += c[1] * c[1];
      }
      paint(el.live, camera(G.psf, 1, O.live), O.live);
      if (now - lastLiveProf > 400) { lastLiveProf = now; liveCurve = measure(G.psf); expDirty = true; }
      drawPupil(tLive);
      liveGap = Math.max(30, 2.5 * (performance.now() - t0));   // heavy frames: refresh the live view less often
      el.livecap.textContent = 't = ' + nf(tLive, 3) + ' s' + (paused ? L(', paused', ', duraklatıldı') : S.speed < 1 ? L(', ' + Math.round(1 / S.speed) + '× slower', ', ' + Math.round(1 / S.speed) + '× yavaş') : '');
    }
    let did = false;
    while (run && !run.done && (!did || performance.now() - t0 < 14)) { step(); did = true; }
    if (did) expDirty = true;
    if (expDirty && (now - lastExpDraw > 300 || (run && run.done && did))) { lastExpDraw = now; expDirty = false; drawExposure(run && run.done && did); }
    schedule();
  }
  function schedule() {
    if (raf || !visible || document.hidden) return;
    if (paused && run && run.done && !expDirty) return;
    raf = requestAnimationFrame(tick);
  }
  function wake() { lastT = 0; lastLive = 0; schedule(); }

  function changed(kind) {
    if (!kind || kind === 'none') { S = readS(); labels(S); save(); wake(); return; }
    if (kind === 'text') { S = readS(); labels(S); if (lastMeas) writeResults(lastMeas, run ? run.n : 0); save(); return; }
    const order = { view: 1, run: 2, setup: 3 };
    pendingKind = pendingKind && order[pendingKind] > order[kind] ? pendingKind : kind;
    clearTimeout(pendingSetup);
    pendingSetup = setTimeout(apply, pendingKind === 'setup' ? 140 : 40);
    labels(readS());
  }
  function apply() {
    const kind = pendingKind;
    pendingKind = null;
    if (kind === 'setup') {
      setup();
      drawCn2();
      writeMath();
    } else S = readS();                               // the optics are unchanged
    labels(S);
    buildObject();
    if (kind !== 'view' || !run) startRun();
    expDirty = true; lastExpDraw = 0;
    pupilSigma = 0;
    save();
    wake();
  }

  $$('[data-see-act]').forEach(function (b) {
    b.addEventListener('click', function () {
      const a = b.dataset.seeAct;
      if (window.ziyaretOlay) window.ziyaretOlay('seeing.' + a);
      if (a === 'pause') {
        paused = !paused;
        b.setAttribute('aria-pressed', paused ? 'true' : 'false');
        b.classList.toggle('active', paused);
        b.textContent = paused ? L('Play', 'Oynat') : L('Pause', 'Duraklat');
      } else if (a === 'expose') { startRun(); expDirty = true; }
      else if (a === 'air') { seed = (seed * 1103515245 + 12345) >>> 0; pendingKind = 'setup'; apply(); return; }
      wake();
    });
  });
  if (paused) {
    const b = $('[data-see-act="pause"]');
    b.setAttribute('aria-pressed', 'true'); b.classList.add('active'); b.textContent = L('Play', 'Oynat');
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible) wake(); }).observe($('.see-out'));
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
  let resizeT = 0;
  window.addEventListener('resize', function () { clearTimeout(resizeT); resizeT = setTimeout(function () { expDirty = true; lastExpDraw = 0; wake(); }, 200); });

  restore();
  pendingKind = 'setup';
  apply();
})();
