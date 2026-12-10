'use strict';

/**
 * Statistics playground (Tools page).
 * Talks to the home server API (Flask + SciPy behind Tailscale Funnel) and draws with Plotly.
 * Plotly is loaded lazily the first time the Tools tab is opened.
 */
(function () {
  const root = document.querySelector('[data-stats]');
  if (!root) return;

  const API = (root.dataset.statsApi || '').replace(/\/$/, '');
  const PLOTLY_SRC = 'https://cdn.plot.ly/plotly-basic-2.35.2.min.js';
  const PLOTLY_SRI = 'sha384-wQ3lfCxuvLfhHGiSdHF5+e3NZ1zNwEMd8/nII+K7VKChF9llO/OwOcn/aVRkB7az';
  const DEBOUNCE_MS = 300;
  const TIMEOUT_MS = 20000;
  const MIN_N = 5;
  const MAX_N = 100000;
  const MAX_INDEX_POINTS = 4000;

  // Slider ranges are for convenience; the number box accepts the wider server-side range.
  const DISTS = {
    normal: [
      { name: 'mean', label: 'Mean μ', min: -10, max: 10, step: 0.1, value: 0 },
      { name: 'std', label: 'Std. deviation σ', min: 0.1, max: 10, step: 0.1, value: 1, positive: true }
    ],
    uniform: [
      { name: 'low', label: 'Lower bound a', min: -10, max: 10, step: 0.1, value: 0 },
      { name: 'high', label: 'Upper bound b', min: -10, max: 10, step: 0.1, value: 1 }
    ],
    exponential: [
      { name: 'scale', label: 'Scale θ (= 1/λ)', min: 0.1, max: 10, step: 0.1, value: 1, positive: true }
    ],
    lognormal: [
      { name: 'mu', label: 'Log-mean μ', min: -2, max: 3, step: 0.05, value: 0 },
      { name: 'sigma', label: 'Log-std σ', min: 0.05, max: 2, step: 0.05, value: 0.5, positive: true }
    ],
    poisson: [
      { name: 'lam', label: 'Rate λ', min: 0.5, max: 50, step: 0.5, value: 4, positive: true }
    ],
    gamma: [
      { name: 'shape', label: 'Shape k', min: 0.2, max: 20, step: 0.1, value: 2, positive: true },
      { name: 'scale', label: 'Scale θ', min: 0.1, max: 10, step: 0.1, value: 1, positive: true }
    ]
  };
  const SYMBOL = { mean: 'μ', std: 'σ', low: 'a', high: 'b', scale: 'θ', mu: 'μ', sigma: 'σ', lam: 'λ', shape: 'k' };

  const $ = (sel) => root.querySelector(sel);
  const el = {
    dist: $('[data-stats-dist]'),
    params: $('[data-stats-params]'),
    n: $('[data-stats-n]'),
    seed: $('[data-stats-seed]'),
    newSeed: $('[data-stats-newseed]'),
    paste: $('[data-stats-paste]'),
    analyzePaste: $('[data-stats-analyze-paste]'),
    bins: $('[data-stats-bins]'),
    binsAuto: $('[data-stats-bins-auto]'),
    binsOut: $('[data-stats-bins-out]'),
    fit: $('[data-stats-fit]'),
    status: $('[data-stats-status]'),
    results: $('[data-stats-results]'),
    table: $('[data-stats-table]'),
    fits: $('[data-stats-fits]'),
    notes: $('[data-stats-notes]'),
    download: $('[data-stats-download]'),
    plots: {
      hist: $('[data-stats-plot="hist"]'),
      qq: $('[data-stats-plot="qq"]'),
      index: $('[data-stats-plot="index"]')
    }
  };

  let source = 'generate';
  let started = false;
  let plotlyPromise = null;
  let timer = null;
  let busy = false;
  let pending = false;
  let lastData = null;
  let lastName = 'data';
  let pastedData = null;

  /* ------------------------------------------------------------ helpers */

  function fmt(v, digits) {
    if (v === null || v === undefined || !isFinite(v)) return '—';
    if (v === 0) return '0';
    const a = Math.abs(v);
    if (a >= 1e6 || a < 1e-4) return v.toExponential(3);
    return String(Number(v.toPrecision(digits || 5)));
  }

  function fmtP(p) {
    if (p === null || p === undefined) return '—';
    if (p < 1e-4) return '< 0.0001';
    return p.toFixed(4);
  }

  function setStatus(text, kind) {
    el.status.textContent = text || '';
    el.status.className = 'stats-status' + (kind ? ' ' + kind : '');
  }

  function randomSeed() {
    return Math.floor(Math.random() * 1000000);
  }

  function make(tag, attrs, text) {
    const node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach((k) => node.setAttribute(k, attrs[k]));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /* ------------------------------------------------------------ Plotly (lazy) */

  function loadPlotly() {
    if (window.Plotly) return Promise.resolve(window.Plotly);
    if (plotlyPromise) return plotlyPromise;
    plotlyPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = PLOTLY_SRC;
      s.integrity = PLOTLY_SRI;
      s.crossOrigin = 'anonymous';
      s.async = true;
      s.onload = () => resolve(window.Plotly);
      s.onerror = () => { plotlyPromise = null; reject(new Error('plotly')); };
      document.head.appendChild(s);
    });
    return plotlyPromise;
  }

  /* ------------------------------------------------------------ parameter controls */

  function buildParams() {
    el.params.textContent = '';
    DISTS[el.dist.value].forEach((p) => {
      const id = 'stats-p-' + p.name;
      const row = make('div', { class: 'stats-field stats-param' });
      row.appendChild(make('label', { class: 'stats-label', for: id }, p.label));
      const line = make('div', { class: 'stats-inline' });
      const range = make('input', {
        type: 'range', class: 'stats-range', min: p.min, max: p.max, step: p.step,
        value: p.value, 'aria-label': p.label + ' slider'
      });
      const num = make('input', {
        type: 'number', class: 'form-input stats-num', id: id, step: 'any', value: p.value,
        'data-param': p.name
      });
      range.addEventListener('input', () => { num.value = range.value; schedule(); });
      num.addEventListener('input', () => {
        const v = parseFloat(num.value);
        if (isFinite(v)) range.value = Math.min(p.max, Math.max(p.min, v));
        schedule();
      });
      line.appendChild(range);
      line.appendChild(num);
      row.appendChild(line);
      el.params.appendChild(row);
    });
  }

  /* ------------------------------------------------------------ request building */

  function commonOptions() {
    return {
      bins: el.binsAuto.checked ? 'auto' : parseInt(el.bins.value, 10),
      fit: el.fit.value
    };
  }

  function generateSpec() {
    const dist = el.dist.value;
    const params = {};
    for (const p of DISTS[dist]) {
      const input = el.params.querySelector('[data-param="' + p.name + '"]');
      const v = parseFloat(input.value);
      if (!isFinite(v)) throw new Error(p.label + ' must be a number.');
      if (p.positive && v <= 0) throw new Error(p.label + ' must be positive.');
      params[p.name] = v;
    }
    if (dist === 'uniform' && params.high <= params.low) {
      throw new Error('The upper bound b must be greater than the lower bound a.');
    }
    const n = Number(el.n.value);
    if (!Number.isInteger(n) || n < MIN_N || n > MAX_N) {
      throw new Error('N must be a whole number between ' + MIN_N + ' and ' + MAX_N.toLocaleString('en') + '.');
    }
    const seed = Number(el.seed.value);
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
      throw new Error('Seed must be a whole number between 0 and 4294967295.');
    }
    return { distribution: dist, params: params, n: n, seed: seed };
  }

  function parsePasted(text) {
    const tokens = text.split(/[\s,;]+/).filter(Boolean);
    const values = [];
    for (const t of tokens) {
      const v = Number(t);
      if (!isFinite(v)) throw new Error('"' + t.slice(0, 20) + '" is not a number.');
      values.push(v);
    }
    if (values.length < MIN_N) throw new Error('Please paste at least ' + MIN_N + ' numbers.');
    if (values.length > MAX_N) throw new Error('At most ' + MAX_N.toLocaleString('en') + ' numbers are allowed.');
    return values;
  }

  /* ------------------------------------------------------------ server call */

  function schedule(delay) {
    if (!started) return;
    if (source === 'paste' && !pastedData) return;
    clearTimeout(timer);
    timer = setTimeout(run, delay === undefined ? DEBOUNCE_MS : delay);
  }

  async function run() {
    // "latest wins": while a request is running, remember that another one is needed
    if (busy) { pending = true; return; }
    let body;
    let name;
    try {
      if (source === 'generate') {
        const spec = generateSpec();
        body = Object.assign({ generate: spec }, commonOptions());
        name = spec.distribution + '-n' + spec.n + '-seed' + spec.seed;
      } else {
        body = Object.assign({ data: pastedData }, commonOptions());
        name = 'pasted-data';
      }
    } catch (err) {
      setStatus(err.message, 'error');
      return;
    }

    busy = true;
    el.results.classList.add('loading');
    setStatus('Computing on the home server…');
    const abort = new AbortController();
    const t = setTimeout(() => abort.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(API + '/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: abort.signal
      });
      let json = null;
      try { json = await res.json(); } catch (_) { /* not JSON (e.g. proxy error page) */ }
      if (res.ok && json) {
        root.classList.add('has-results');
        lastData = json.data || body.data;
        lastName = name;
        el.download.disabled = false;
        await render(json);
        setStatus('');
      } else if (res.status === 429) {
        // the server states the limit of the endpoint that was hit (e.g. 120 per minute for analyze)
        const wait = res.headers.get('Retry-After');
        setStatus((json && json.error ? json.error.replace(/ Please wait a moment\.$/, '') : 'Too many requests.') +
          ' Please wait' + (wait ? ' about ' + wait + ' s' : ' a moment') + ' and try again.', 'error');
      } else if (res.status === 400 && json && json.error) {
        setStatus(json.error, 'error');
      } else {
        setStatus('The statistics server is currently offline. Please try again later.', 'error');
      }
    } catch (_) {
      setStatus('The statistics server is currently offline. Please try again later.', 'error');
    } finally {
      clearTimeout(t);
      busy = false;
      el.results.classList.remove('loading');
      if (pending) { pending = false; schedule(0); }
    }
  }

  /* ------------------------------------------------------------ rendering */

  const COLORS = {
    bar: 'hsla(45, 54%, 58%, 0.55)',
    barLine: 'hsl(45, 54%, 58%)',
    fit: 'hsl(45, 100%, 72%)',
    point: 'hsl(45, 100%, 72%)',
    ref: 'hsl(0, 0%, 60%)',
    text: 'hsl(0, 0%, 84%)',
    grid: 'hsl(0, 0%, 22%)'
  };

  function layout(title, xTitle, yTitle) {
    const axis = (t) => ({
      title: { text: t, font: { size: 11 } }, gridcolor: COLORS.grid, zerolinecolor: 'hsl(0, 0%, 30%)',
      linecolor: COLORS.grid, color: COLORS.text, automargin: true
    });
    return {
      title: { text: title, font: { size: 13, color: 'hsl(0, 0%, 98%)' }, x: 0.02 },
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      font: { family: 'Poppins, sans-serif', color: COLORS.text, size: 11 },
      margin: { l: 55, r: 15, t: 40, b: 10 },
      xaxis: axis(xTitle),
      yaxis: axis(yTitle),
      legend: { orientation: 'h', x: 0, y: -0.18, yanchor: 'top', xanchor: 'left', bgcolor: 'rgba(0,0,0,0)' },
      bargap: 0.02,
      height: 360
    };
  }

  const PLOT_CONFIG = { displayModeBar: false, responsive: true };

  function bestFit(r) {
    return r.fits.find((f) => f.family === r.best) || null;
  }

  function decimate(data) {
    // keep min and max of each bucket so spikes stay visible
    const n = data.length;
    if (n <= MAX_INDEX_POINTS) return { x: data.map((_, i) => i + 1), y: data, reduced: false };
    const buckets = MAX_INDEX_POINTS / 2;
    const size = n / buckets;
    const xs = [];
    const ys = [];
    for (let b = 0; b < buckets; b++) {
      const start = Math.floor(b * size);
      const end = Math.min(n, Math.floor((b + 1) * size));
      let iMin = start;
      let iMax = start;
      for (let i = start; i < end; i++) {
        if (data[i] < data[iMin]) iMin = i;
        if (data[i] > data[iMax]) iMax = i;
      }
      const pair = iMin < iMax ? [iMin, iMax] : [iMax, iMin];
      for (const i of pair) { xs.push(i + 1); ys.push(data[i]); }
    }
    return { x: xs, y: ys, reduced: true };
  }

  async function render(r) {
    renderTables(r);
    let Plotly;
    try {
      Plotly = await loadPlotly();
    } catch (_) {
      setStatus('Charts could not be loaded (Plotly CDN unreachable); the tables below are still valid.', 'error');
      return;
    }
    const fit = bestFit(r);
    const h = r.histogram;

    // Histogram (density) + fitted PDF/PMF
    const centers = [];
    const widths = [];
    for (let i = 0; i < h.density.length; i++) {
      centers.push((h.edges[i] + h.edges[i + 1]) / 2);
      widths.push(h.edges[i + 1] - h.edges[i]);
    }
    const histTraces = [{
      type: 'bar', x: centers, y: h.density, width: widths, name: 'Data (' + h.bins + ' bins, ' + h.method + ')',
      marker: { color: COLORS.bar, line: { color: COLORS.barLine, width: 0.5 } },
      customdata: h.counts, hovertemplate: 'x ≈ %{x:.4g}<br>density %{y:.4g}<br>count %{customdata}<extra></extra>'
    }];
    if (fit && r.curve) {
      const pmf = r.curve.kind === 'pmf';
      histTraces.push({
        type: 'scatter', mode: pmf ? 'lines+markers' : 'lines', x: r.curve.x, y: r.curve.y,
        name: fit.label + ' fit (' + r.curve.kind.toUpperCase() + ')',
        line: { color: COLORS.fit, width: 2.5, shape: pmf ? 'hvh' : 'linear' }, marker: { size: 4 },
        hovertemplate: 'x %{x:.4g}<br>' + r.curve.kind + ' %{y:.4g}<extra></extra>'
      });
    }
    Plotly.react(el.plots.hist, histTraces, layout('Histogram and fitted distribution', 'Value', 'Density'), PLOT_CONFIG);

    // Q-Q plot against the selected/best fit
    if (fit && r.qq) {
      if (!el.plots.qq.classList.contains('js-plotly-plot')) el.plots.qq.textContent = '';
      const all = r.qq.theoretical.concat(r.qq.sample).filter((v) => v !== null && isFinite(v));
      const lo = Math.min.apply(null, all);
      const hi = Math.max.apply(null, all);
      Plotly.react(el.plots.qq, [
        { type: 'scatter', mode: 'lines', x: [lo, hi], y: [lo, hi], name: 'y = x',
          line: { color: COLORS.ref, dash: 'dash', width: 1 }, hoverinfo: 'skip' },
        { type: 'scatter', mode: 'markers', x: r.qq.theoretical, y: r.qq.sample, name: 'Quantiles',
          marker: { color: COLORS.point, size: 4, opacity: 0.8 },
          hovertemplate: 'theoretical %{x:.4g}<br>sample %{y:.4g}<extra></extra>' }
      ], layout('Q-Q plot vs. ' + fit.label + ' fit', 'Theoretical quantiles', 'Sample quantiles'), PLOT_CONFIG);
    } else {
      Plotly.purge(el.plots.qq);
      el.plots.qq.textContent = 'No distribution could be fitted, so there is no Q-Q plot.';
    }

    // Values by index
    const d = decimate(lastData);
    const many = lastData.length > 500;
    Plotly.react(el.plots.index, [{
      type: 'scatter', mode: many ? 'lines' : 'markers', x: d.x, y: d.y, name: 'Value',
      line: { color: COLORS.barLine, width: 1 }, marker: { color: COLORS.barLine, size: 4 },
      hovertemplate: '#%{x}<br>%{y:.4g}<extra></extra>'
    }], Object.assign(layout('Values by index' + (d.reduced ? ' (downsampled)' : ''),
      'Index', 'Value'), { showlegend: false, height: 320 }), PLOT_CONFIG);
  }

  function renderTables(r) {
    const s = r.stats;
    const rows = [
      ['N', s.n.toLocaleString('en')], ['Mean', fmt(s.mean)], ['Median', fmt(s.median)],
      ['Std. deviation (sample)', fmt(s.std)], ['Variance (sample)', fmt(s.variance)],
      ['Standard error of mean', fmt(s.sem)], ['Min', fmt(s.min)], ['Max', fmt(s.max)],
      ['Q1 (25%)', fmt(s.q1)], ['Q3 (75%)', fmt(s.q3)], ['IQR', fmt(s.iqr)],
      ['5th percentile', fmt(s.p5)], ['95th percentile', fmt(s.p95)],
      ['Skewness', fmt(s.skewness, 4)], ['Excess kurtosis', fmt(s.excess_kurtosis, 4)]
    ];
    el.table.textContent = '';
    rows.forEach(([k, v]) => {
      const item = make('div', { class: 'stats-kv' });
      item.appendChild(make('dt', null, k));
      item.appendChild(make('dd', null, v));
      el.table.appendChild(item);
    });

    // fit table
    el.fits.textContent = '';
    if (r.fits.length) {
      const bestAic = r.fits[0].aic;
      const table = make('table', { class: 'stats-table stats-fit-table' });
      const head = make('tr');
      const COLS = ['Family', 'Parameters (± SE)', 'KS D', 'KS p', 'AIC', 'ΔAIC', 'BIC'];
      COLS.forEach((t) => head.appendChild(make('th', { scope: 'col' }, t)));
      const thead = make('thead');
      thead.appendChild(head);
      table.appendChild(thead);
      const body = make('tbody');
      r.fits.forEach((f) => {
        const tr = make('tr', f.family === r.best ? { class: 'best' } : null);
        tr.appendChild(make('th', { scope: 'row' }, f.label + (f.family === r.best ? ' ★' : '')));
        const params = make('td', { class: 'stats-params-cell', 'data-label': COLS[1] });
        Object.keys(f.params).forEach((k) => {
          params.appendChild(make('div', null,
            (SYMBOL[k] || k) + ' = ' + fmt(f.params[k]) + ' ± ' + fmt(f.se[k], 3)));
        });
        tr.appendChild(params);
        tr.appendChild(make('td', { 'data-label': COLS[2] }, fmt(f.ks.statistic, 4)));
        const pCell = make('td', { 'data-label': COLS[3] });
        const bad = f.ks.pvalue !== null && f.ks.pvalue < 0.05;
        pCell.appendChild(make('span', {
          class: 'stats-badge ' + (bad ? 'bad' : 'good'),
          title: bad ? 'p < 0.05: the fit is rejected at the 5% level' : 'p ≥ 0.05: not rejected at the 5% level'
        }, fmtP(f.ks.pvalue)));
        tr.appendChild(pCell);
        tr.appendChild(make('td', { 'data-label': COLS[4] }, fmt(f.aic, 6)));
        tr.appendChild(make('td', { 'data-label': COLS[5] }, fmt(f.aic - bestAic, 4)));
        tr.appendChild(make('td', { 'data-label': COLS[6] }, fmt(f.bic, 6)));
        body.appendChild(tr);
      });
      table.appendChild(body);
      el.fits.appendChild(table);
    } else {
      el.fits.appendChild(make('p', { class: 'stats-empty' }, 'No distribution could be fitted to this data.'));
    }

    el.notes.textContent = '';
    const notes = (r.notes || []).slice();
    r.skipped.forEach((s) => notes.push(s.label + ' not fitted: ' + s.reason + '.'));
    if (r.fit_mode === 'auto' && r.fits.length) notes.unshift('★ = lowest AIC; the histogram curve and Q-Q plot use this fit.');
    notes.forEach((t) => el.notes.appendChild(make('li', null, t)));
  }

  /* ------------------------------------------------------------ CSV */

  function downloadCsv() {
    if (!lastData) return;
    const lines = ['index,value'];
    for (let i = 0; i < lastData.length; i++) lines.push((i + 1) + ',' + lastData[i]);
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = lastName + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  /* ------------------------------------------------------------ wiring */

  function setSource(next) {
    source = next;
    root.querySelectorAll('[data-stats-source]').forEach((b) => {
      const on = b.dataset.statsSource === next;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    root.querySelectorAll('[data-stats-panel]').forEach((p) => { p.hidden = p.dataset.statsPanel !== next; });
    if (next === 'generate') schedule(0);
    else if (pastedData) schedule(0);
    else setStatus('Paste your numbers and press "Analyze pasted data".');
  }

  root.querySelectorAll('[data-stats-source]').forEach((b) =>
    b.addEventListener('click', () => setSource(b.dataset.statsSource)));
  el.dist.addEventListener('change', () => { buildParams(); schedule(0); });
  el.n.addEventListener('input', () => schedule());
  el.seed.addEventListener('input', () => schedule());
  el.newSeed.addEventListener('click', () => { el.seed.value = randomSeed(); schedule(0); });
  el.fit.addEventListener('change', () => schedule(0));
  el.bins.addEventListener('input', () => { el.binsOut.textContent = el.bins.value; schedule(); });
  el.binsAuto.addEventListener('change', () => {
    el.bins.disabled = el.binsAuto.checked;
    el.binsOut.textContent = el.binsAuto.checked ? 'auto' : el.bins.value;
    schedule(0);
  });
  el.analyzePaste.addEventListener('click', () => {
    try {
      pastedData = parsePasted(el.paste.value);
    } catch (err) {
      setStatus(err.message, 'error');
      return;
    }
    schedule(0);
  });
  el.download.addEventListener('click', downloadCsv);

  function start() {
    if (started) return;
    started = true;
    loadPlotly().catch(() => { /* reported when drawing */ });
    schedule(0);
  }

  el.seed.value = randomSeed();
  buildParams();

  // Start when the Tools tab is opened (or right away if it is already visible).
  document.querySelectorAll('[data-nav-link]').forEach((link) => {
    if (link.textContent.trim().toLowerCase() === 'tools') link.addEventListener('click', start);
  });
  const article = root.closest('[data-page]');
  if (article && article.classList.contains('active')) start();
})();
