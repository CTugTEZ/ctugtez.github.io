#!/usr/bin/env python3
"""Generate every page of ctugtez.github.io in English and Turkish.

usage: python3 _build/build.py            (run from anywhere)

Writes:
  index.html, tr/index.html                         main page
  tools/index.html, tr/tools/index.html             list of tools
  tools/<slug>/index.html, tr/tools/<slug>/...      one page per tool

Sources next to this script:
  pubs.json        publications; "topics" must match the FILTERS values below
  tools/*.html     one file per tool: a <!--tool {json} --> header, then the tool's markup.
                   Inside the markup write bilingual text as {{English||Türkçe}}.
Page text is written as T('English', 'Türkçe') in this file.
The _build folder starts with an underscore, so GitHub Pages does not publish it.
"""
import glob, html, json, math, os, random, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(HERE)
SITE = 'https://ctugtez.github.io'
V = '2026122102'                      # bump after changing CSS/JS so browsers refetch
CV = '/assets/files/Cihan_Tugrul_Tezcan_CV_112026.pdf'

pubs = json.load(open(os.path.join(HERE, 'pubs.json')))

FILTERS = [('exoplanets', 'Exoplanets', 'Ötegezegenler'),
           ('binary stars', 'Binary Stars', 'Çift yıldızlar'),
           ('solar system', 'Solar System', 'Güneş Sistemi'),
           ('turbulence & ao', 'Turbulence & AO', 'Türbülans ve uyarlanır optik'),
           ('instrumentation & software', 'Instrumentation & Software', 'Alet ve yazılım')]
_known = {f[0] for f in FILTERS}
for p in pubs:
    assert set(p['topics']) <= _known, (p['title'], p['topics'])


# ---------------------------------------------------------------- tools
def load_tools():
    tools = []
    for path in sorted(glob.glob(os.path.join(HERE, 'tools', '*.html'))):
        src = open(path).read()
        m = re.match(r'\s*<!--tool\s*(\{.*?\})\s*-->\s*', src, re.S)
        assert m, path + ': missing <!--tool {...} --> header'
        meta = json.loads(m.group(1))
        meta['body'] = src[m.end():]
        meta.setdefault('scripts', [])
        meta.setdefault('ionicons', False)
        meta.setdefault('order', 100)
        tools.append(meta)
    return sorted(tools, key=lambda t: (t['order'], t['slug']))


TOOLS = load_tools()


def bilingual(text, tr):
    """{{English||Türkçe}} -> one language"""
    return re.sub(r'\{\{(.*?)\|\|(.*?)\}\}', lambda m: m.group(2 if tr else 1), text, flags=re.S)


# ---------------------------------------------------------------- light curve (hero)
random.seed(7)
W, H, BASE, DEPTH = 1200, 200, 62, 78
T0, HALF, ING = 790, 118, 30


def model(x):
    d = abs(x - T0)
    if d >= HALF:
        return 0.0
    if d > HALF - ING:
        f = (HALF - d) / ING
        return DEPTH * 0.86 * (f * f * (3 - 2 * f))
    r = d / (HALF - ING)
    return DEPTH * (0.86 + 0.14 * math.sqrt(max(0.0, 1 - r * r)))


_pts = []
for k in range(260):
    x = 8 + k * (W - 16) / 259
    _pts.append(f'<circle cx="{x:.1f}" cy="{BASE + model(x) + random.gauss(0, 5.2):.1f}" r="2.1"/>')
_line = ' '.join(f'{"M" if k == 0 else "L"}{x:.1f} {BASE + model(x):.2f}' for k, x in enumerate(range(0, W + 1, 4)))
LIGHTCURVE = f'''<figure class="lightcurve" aria-hidden="true">
        <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" focusable="false">
          <g class="lc-points">{''.join(_pts)}</g>
          <path class="lc-model" d="{_line}"/>
        </svg>
      </figure>'''

esc = html.escape


# ---------------------------------------------------------------- starfield behind the turbulence cloud
def starfield(seed=3, n=260, w=1000, h=700):
    """Dark stars on the light 'plate' (like a negative): faint dots, haloed bright stars,
    4-spike and one 6-spike (JWST-like) diffraction patterns, two small galaxies.
    script.js makes them move and flicker as the cloud drifts over them (seeing)."""
    rnd = random.Random(seed)
    out = []

    def spike(x, y, length, width, angle):
        a = math.radians(angle)
        dx, dy = math.cos(a), math.sin(a)
        px, py = -dy * width, dx * width
        return (f'<path d="M{x - dx * length:.1f} {y - dy * length:.1f} L{x + px:.2f} {y + py:.2f} '
                f'L{x + dx * length:.1f} {y + dy * length:.1f} L{x - px:.2f} {y - py:.2f}Z"/>')

    def skip(p=None):
        # use up the random numbers the old CSS twinkle used, so every star keeps its place
        if p is None or rnd.random() < p:
            rnd.random(), rnd.random()

    for _ in range(n):
        x, y = rnd.uniform(0, w), rnd.uniform(0, h)
        u = rnd.random()
        if u < 0.70:                                   # faint
            out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rnd.uniform(.55, .95):.2f}" fill-opacity="{rnd.uniform(.25, .5):.2f}"/>')
        elif u < 0.93:                                 # medium
            skip(.25)
            out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{rnd.uniform(1.0, 1.6):.2f}" fill-opacity="{rnd.uniform(.5, .75):.2f}"/>')
        else:                                          # bright, with halo
            r = rnd.uniform(1.7, 2.3)
            skip(.4)
            out.append(f'<g><circle cx="{x:.1f}" cy="{y:.1f}" r="{r * 4.5:.1f}" fill="url(#halo)"/>'
                       f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r:.2f}" fill-opacity=".85"/></g>')

    # a few bright stars with 4 diffraction spikes (spider vanes of a reflector)
    # (kept in the right part of the layer, where the mask leaves them visible)
    for _ in range(4):
        x, y = rnd.uniform(w * 0.5, w - 40), rnd.uniform(60, h - 60)
        L, rot = rnd.uniform(14, 24), rnd.uniform(-8, 8)
        sp = ''.join(spike(x, y, L, .7, rot + k) for k in (0, 90))
        skip()
        out.append(f'<g><circle cx="{x:.1f}" cy="{y:.1f}" r="12" fill="url(#halo)"/>'
                   f'<g fill-opacity=".55">{sp}</g><circle cx="{x:.1f}" cy="{y:.1f}" r="2.6" fill-opacity=".9"/></g>')

    # one JWST-like star: six long spikes and a short horizontal pair
    x, y = w * 0.72, h * 0.22
    sp = ''.join(spike(x, y, 30, .9, a) for a in (30, 90, 150)) + spike(x, y, 13, .5, 0)
    out.append(f'<g><circle cx="{x:.1f}" cy="{y:.1f}" r="16" fill="url(#halo)"/>'
               f'<g fill-opacity=".5">{sp}</g><circle cx="{x:.1f}" cy="{y:.1f}" r="3" fill-opacity=".95"/></g>')

    # two small, fuzzy galaxies
    for gx, gy, rot in ((w * 0.86, h * 0.68, -28), (w * 0.58, h * 0.80, 40)):
        out.append(f'<g transform="rotate({rot} {gx:.0f} {gy:.0f})" filter="url(#fuzz)">'
                   f'<ellipse cx="{gx:.0f}" cy="{gy:.0f}" rx="9" ry="3.2" fill-opacity=".28"/>'
                   f'<ellipse cx="{gx:.0f}" cy="{gy:.0f}" rx="2.6" ry="1.4" fill-opacity=".55"/></g>')

    return f'''<svg class="stars" viewBox="0 0 {w} {h}" preserveAspectRatio="xMidYMid slice" focusable="false">
          <defs>
            <radialGradient id="halo"><stop offset="0" stop-color="#17213A" stop-opacity=".28"/><stop offset="1" stop-color="#17213A" stop-opacity="0"/></radialGradient>
            <filter id="fuzz" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="1.1"/></filter>
          </defs>
          <g fill="#17213A">{''.join(out)}</g>
        </svg>'''


STARS = starfield()


# ---------------------------------------------------------------- shared page parts
class Page:
    def __init__(self, lang, path):
        """path: English path, e.g. '/', '/tools/', '/tools/statistics/'"""
        self.lang, self.tr = lang, lang == 'tr'
        self.path = path
        self.url_path = ('/tr' + path) if self.tr else path
        self.home = '/tr/' if self.tr else '/'

    def T(self, en, tr):
        return tr if self.tr else en

    def head(self, title, desc, robots=None):
        T = self.T
        # English pages only: send first-time visitors whose browser prefers Turkish to the Turkish page,
        # and respect the language picked earlier with the switch (?lang=en always stays English).
        redirect = '' if self.tr else '''
  <script>
    (function () {
      if (/[?&]lang=en\\b/.test(location.search)) return;
      var pick = null;
      try { pick = localStorage.getItem('lang'); } catch (e) {}
      var nav = (navigator.languages && navigator.languages[0]) || navigator.language || '';
      if (pick === 'tr' || (!pick && /^tr\\b/i.test(nav))) location.replace('/tr' + location.pathname + location.hash);
    })();
  </script>'''
        return f'''<!DOCTYPE html>
<html lang="{self.lang}">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{esc(title)}</title>{redirect}
  <meta name="description" content="{esc(desc)}">{f'''
  <meta name="robots" content="{robots}">''' if robots else ''}
  <meta name="author" content="Cihan Tuğrul Tezcan">
  <meta name="theme-color" content="#EEF1F4">
  <link rel="canonical" href="{SITE}{self.url_path}">
  <link rel="alternate" hreflang="en" href="{SITE}{self.path}">
  <link rel="alternate" hreflang="tr" href="{SITE}/tr{self.path}">
  <link rel="alternate" hreflang="x-default" href="{SITE}{self.path}">

  <meta property="og:type" content="{'profile' if self.path == '/' else 'website'}">
  <meta property="og:locale" content="{T('en_US', 'tr_TR')}">
  <meta property="og:site_name" content="Cihan Tuğrul Tezcan">
  <meta property="og:title" content="{esc(title)}">
  <meta property="og:description" content="{esc(desc)}">
  <meta property="og:url" content="{SITE}{self.url_path}">
  <meta property="og:image" content="{SITE}/assets/images/ctt_photo.jpg">
  <meta name="twitter:card" content="summary">

  <link rel="icon" href="/assets/images/icon-observational.svg" type="image/svg+xml">

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Condensed:wght@400;500;600&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap" rel="stylesheet">

  <link rel="stylesheet" href="/assets/css/site.css?v={V}">
</head>
'''

    def topbar(self):
        T = self.T
        on_home = self.path == '/'
        sec = (lambda s: '#' + s) if on_home else (lambda s: self.home + '#' + s)
        tools_href = sec('tools')
        en_href = self.path + '?lang=en' if self.tr else self.path
        tr_href = '/tr' + self.path
        cur = ' aria-current="page"'
        return f'''
<body>

  <a class="skip" href="#main">{T('Skip to content', 'İçeriğe geç')}</a>

  <header class="topbar">
    <div class="wrap topbar-inner">
      <a class="topbar-name" href="{'#top' if on_home else self.home}">C. T. Tezcan</a>
      <nav aria-label="{T('Sections', 'Bölümler')}">
        <ul class="nav">
          <li><a href="{sec('research')}">{T('Research', 'Araştırma')}</a></li>
          <li><a href="{sec('publications')}">{T('Publications', 'Yayınlar')}</a></li>
          <li><a href="{sec('experience')}">{T('Experience', 'Deneyim')}</a></li>
          <li><a href="{tools_href}"{'' if on_home else cur if self.path.startswith('/tools/') else ''}>{T('Tools', 'Araçlar')}</a></li>
          <li><a href="{sec('contact')}">{T('Contact', 'İletişim')}</a></li>
        </ul>
      </nav>
      <ul class="lang" aria-label="{T('Language', 'Dil')}">
        <li><a href="{en_href}" hreflang="en" lang="en" data-lang-link{'' if self.tr else cur} title="English">EN</a></li>
        <li><a href="{tr_href}" hreflang="tr" lang="tr" data-lang-link{cur if self.tr else ''} title="Türkçe">TR</a></li>
      </ul>
    </div>
  </header>
'''

    def footer(self, scripts=(), ionicons=False):
        T = self.T
        tags = [f'  <script src="/assets/js/ziyaret.js?v={V}"></script>',
                f'  <script src="/assets/js/script.js?v={V}"></script>']
        tags += [f'  <script src="/assets/js/{s}?v={V}"></script>' for s in scripts]
        if ionicons:
            tags += ['  <script type="module" src="https://unpkg.com/ionicons@5.5.2/dist/ionicons/ionicons.esm.js"></script>',
                     '  <script nomodule src="https://unpkg.com/ionicons@5.5.2/dist/ionicons/ionicons.js"></script>']
        return f'''
  <footer class="footer">
    <div class="wrap footer-inner">
      <p>© 2026 Cihan Tuğrul Tezcan · <a href="{T('https://creativecommons.org/licenses/by-nc/4.0/', 'https://creativecommons.org/licenses/by-nc/4.0/deed.tr')}" rel="license noopener">CC BY-NC 4.0</a></p>
      <p class="footer-links"><a href="{'/tr' if self.tr else ''}/members/">{T('Members', 'Ekip girişi')}</a>
        <a href="/gizlilik/">{T('Privacy &amp; terms', 'Gizlilik ve koşullar')}</a></p>
    </div>
  </footer>

{chr(10).join(tags)}

</body>

</html>
'''

    def write(self, content):
        out = os.path.join(ROOT, self.url_path.lstrip('/'), 'index.html')
        os.makedirs(os.path.dirname(out), exist_ok=True)
        open(out, 'w').write(content)
        print('wrote', os.path.relpath(out, ROOT))


def fold(pg, sid, title, hint, body):
    """A collapsible section: closed by default, opens and closes from its title row."""
    return f'''
    <section class="section" id="{sid}" aria-labelledby="{sid}-h">
      <details class="fold" data-fold>
        <summary class="wrap fold-head">
          <h2 class="fold-title" id="{sid}-h">{title}</h2>
          <span class="fold-hint">{hint}</span>
          <span class="fold-icon" aria-hidden="true"></span>
        </summary>
        <div class="fold-body">
{body}
        </div>
      </details>
    </section>
'''


def tool_list(pg, cls='tool-list'):
    items = []
    for t in TOOLS:
        i = 1 if pg.tr else 0
        items.append(f'''            <li>
              <a class="tool-link" href="{'/tr' if pg.tr else ''}/tools/{t['slug']}/">{esc(t['title'][i])}</a>
              <p>{esc(t['summary'][i])}</p>
            </li>''')
    return f'''          <ul class="{cls}">
{chr(10).join(items)}
          </ul>'''


# ---------------------------------------------------------------- main page
def main_page(lang):
    pg = Page(lang, '/')
    T = pg.T
    tr = pg.tr

    # publications grouped by year
    groups = {}
    for p in pubs:
        groups.setdefault(p['year'], []).append(p)
    pub_html = []
    for year in sorted(groups, reverse=True):
        rows = []
        for p in groups[year]:
            rows.append(f'''              <li class="pub" data-filter-item data-category="{esc('|'.join(p['topics']))}">
                <a class="pub-title" href="{esc(p['href'])}" target="_blank" rel="noopener">{esc(p['title'])}</a>
                <p class="pub-venue">{esc(p['venue_tr'] if tr else p['venue'])}</p>
                <p class="pub-text">{esc(p['summary_tr'] if tr else p['summary'])}</p>
              </li>''')
        pub_html.append(f'''          <div class="year-group" data-year-group>
            <h3 class="gutter year">{year}</h3>
            <ol class="pub-list">
{chr(10).join(rows)}
            </ol>
          </div>''')
    filter_btns = '\n'.join(
        f'              <button type="button" class="chip" data-filter-btn data-value="{esc(v)}" aria-pressed="false">{esc(T(en, t))}</button>'
        for v, en, t in FILTERS)
    years = sorted(groups)
    n = len(pubs)

    research = f'''          <div class="wrap row">
            <div class="body">
              <div class="prose">
{T("""                <p>I lecture at Boğaziçi University and lead the technical and scientific modernisation of Kandilli Observatory,
                  Türkiye’s historic observatory: rebuilding its photometric instruments and laboratory testbeds, and running a
                  dedicated 35 cm automated photometric monitoring station. I am also Vice President of the Turkish Astronomical
                  Society (TAD).</p>
                <p>Over nine years I have worked on atmospheric turbulence profiling, adaptive optics and 1–4 m class telescopes
                  (DAG 4 m, RTT150, T100). At the Eastern Anatolia Observatory (DAG) I designed and operated the turbulence profiling
                  station and took part in the 4 m telescope from factory acceptance to first light. My research centres on precise
                  time-domain photometry of exoplanets, eclipsing binaries and small Solar System bodies, supported by Python data
                  pipelines and statistics.</p>""",
"""                <p>Boğaziçi Üniversitesi’nde ders veriyor ve Türkiye’nin tarihi gözlemevi Kandilli Rasathanesi’nin teknik ve bilimsel
                  modernizasyonunu yürütüyorum: fotometrik aletlerini ve laboratuvar test düzeneklerini yeniden kuruyor, 35 cm’lik
                  otomatik bir fotometrik izleme istasyonunu işletiyorum. Aynı zamanda Türk Astronomi Derneği’nin (TAD) başkan
                  yardımcısıyım.</p>
                <p>Dokuz yılı aşkın süredir atmosferik türbülans profillemesi, uyarlanır optik ve 1–4 m sınıfı teleskoplar
                  (DAG 4 m, RTT150, T100) üzerinde çalışıyorum. Doğu Anadolu Gözlemevi’nde (DAG) türbülans profil istasyonunu tasarlayıp
                  işlettim ve 4 m teleskobun fabrika kabulünden ilk ışığına kadar her aşamasında yer aldım. Araştırmalarım ötegezegenlerin,
                  örten çift yıldızların ve küçük Güneş Sistemi cisimlerinin duyarlı zaman-alanı fotometrisine odaklanıyor; bunu Python
                  veri hatları ve istatistikle destekliyorum.</p>""")}
              </div>

              <dl class="areas">
                <div>
                  <dt>{T('Exoplanets and time-domain astrophysics', 'Ötegezegenler ve zaman-alanı astrofiziği')}</dt>
                  <dd>{T('Precise transit and eclipse times that reveal orbital decay and timing variations in hot Jupiters and eclipsing binaries.',
                         'Sıcak Jüpiterlerde ve örten çiftlerde yörünge küçülmesini ve zamanlama değişimlerini ortaya çıkaran duyarlı geçiş ve tutulma zamanları.')}</dd>
                </div>
                <div>
                  <dt>{T('Atmospheric turbulence and adaptive optics', 'Atmosferik türbülans ve uyarlanır optik')}</dt>
                  <dd>{T('MASS-DIMM and GDIMM profiling to characterise observatory sites and guide adaptive optics design for large telescopes.',
                         'Gözlemevi yerlerini nitelendirmek ve büyük teleskopların uyarlanır optik tasarımına yön vermek için MASS-DIMM ve GDIMM profillemesi.')}</dd>
                </div>
                <div>
                  <dt>{T('Observatory instrumentation', 'Gözlemevi aletleri')}</dt>
                  <dd>{T('Designing, building and commissioning telescope instruments, now focused on the modernisation of Kandilli Observatory.',
                         'Teleskop aletlerinin tasarımı, yapımı ve devreye alınması; bugün Kandilli Rasathanesi’nin modernizasyonuna odaklı.')}</dd>
                </div>
                <div>
                  <dt>{T('Astronomical data science', 'Astronomik veri bilimi')}</dt>
                  <dd>{T('Python pipelines that turn raw images and sensor data into calibrated, publication-ready measurements.',
                         'Ham görüntüleri ve sensör verilerini kalibre edilmiş, yayına hazır ölçümlere dönüştüren Python veri hatları.')}</dd>
                </div>
                <div>
                  <dt>{T('Space surveillance and tracking', 'Uzay gözetimi ve izleme')}</dt>
                  <dd>{T('Optical techniques to detect, track and identify artificial objects in Earth orbit.',
                         'Dünya yörüngesindeki yapay cisimleri saptamak, izlemek ve tanımlamak için optik yöntemler.')}</dd>
                </div>
                <div>
                  <dt>{T('Teaching and community', 'Eğitim ve topluluk')}</dt>
                  <dd>{T('Teaching astronomy at Boğaziçi University and helping coordinate the national research community through TAD.',
                         'Boğaziçi Üniversitesi’nde astronomi dersleri ve TAD aracılığıyla ulusal araştırma topluluğunun eşgüdümüne katkı.')}</dd>
                </div>
              </dl>
            </div>
          </div>

          <div class="wrap row subhead">
            <h3 class="gutter" id="bio-h">{T('Short bio', 'Kısa tanıtım')}</h3>
            <div class="body">
              <p class="section-note">{T('A third-person text for programmes, introductions and press. Feel free to copy it.',
                                         'Programlar, tanıtımlar ve basın için üçüncü ağızdan bir metin. Dilediğiniz gibi kullanabilirsiniz.')}</p>
              <div class="bio">
                <p class="bio-text" id="bio-text">{T(
                  "Cihan Tuğrul Tezcan is an observational astronomer at Kandilli Observatory, Boğaziçi University, Istanbul, "
                  "and Vice President of the Turkish Astronomical Society (TAD). Working in precise time-domain photometry, Dr. Tezcan "
                  "times exoplanet transits and binary-star eclipses to detect slowly changing orbits. Earlier work at the Eastern Anatolia "
                  "Observatory (DAG) included designing and operating its turbulence profiling station and taking part in the commissioning "
                  "of the 4 m DAG telescope. Dr. Tezcan holds a PhD in astronomy and astrophysics from Atatürk University (2024) and leads "
                  "the modernisation of Kandilli Observatory’s instruments.",
                  "Dr. Cihan Tuğrul Tezcan, Boğaziçi Üniversitesi Kandilli Rasathanesi’nde gözlemsel astronom ve Türk Astronomi Derneği (TAD) "
                  "başkan yardımcısıdır. Duyarlı zaman-alanı fotometrisi üzerine çalışan Tezcan, yavaşça değişen yörüngeleri saptamak için "
                  "ötegezegen geçişlerini ve çift yıldız tutulmalarını zamanlamaktadır. Doğu Anadolu Gözlemevi’nde (DAG) türbülans profil "
                  "istasyonunu tasarlayıp işletmiş, 4 m DAG teleskobunun devreye alınmasında görev almıştır. Doktorasını 2024’te Atatürk "
                  "Üniversitesi’nde astronomi ve astrofizik alanında tamamlayan Tezcan, bugün Kandilli Rasathanesi’nin aletlerinin "
                  "modernizasyonunu yürütmektedir.")}</p>
                <button type="button" class="chip copy-btn" data-copy="#bio-text"
                        data-copied="{T('Copied', 'Kopyalandı')}">{T('Copy text', 'Metni kopyala')}</button>
              </div>
            </div>
          </div>'''

    publications = f'''          <div class="wrap row">
            <div class="body">
              <p class="section-note">{T('Newest first. The complete list is on', 'En yeniden eskiye. Tam liste')}
                <a href="https://orcid.org/0000-0003-2253-9499" target="_blank" rel="noopener">ORCID</a>{T('.', '’de.')}</p>
              <div class="filters" role="group" aria-label="{T('Filter publications by topic', 'Yayınları konuya göre süz')}">
                <button type="button" class="chip" data-filter-btn data-value="all" aria-pressed="true">{T('All', 'Tümü')}</button>
{filter_btns}
              </div>
              <p class="pub-count" data-pub-count aria-live="polite">{n} {T('papers', 'yayın')}</p>
            </div>
          </div>
          <div class="wrap pubs">
{chr(10).join(pub_html)}
          </div>'''

    def job(when, org, role, text):
        return f'''            <li class="row">
              <p class="gutter when">{when}</p>
              <div class="body">
                <h3>{org}</h3>
                <p class="what">{role}</p>
                {text}
              </div>
            </li>'''

    now = T('now', 'günümüz')
    experience = f'''          <div class="wrap row">
            <div class="body">
              <p class="section-note"><a href="{CV}" target="_blank">{T('Full CV (PDF, November 2026)', 'Ayrıntılı özgeçmiş (PDF, Kasım 2026, İngilizce)')}</a></p>
            </div>
          </div>

          <ol class="wrap timeline">
{job('2024 – ' + now, T('Boğaziçi University, Kandilli Observatory', 'Boğaziçi Üniversitesi, Kandilli Rasathanesi'),
     T('Senior researcher and lecturer', 'Kıdemli araştırmacı ve öğretim görevlisi'),
     '<p>' + T('Directing the technical and scientific refurbishment of Türkiye’s historic observatory and rebuilding its photometric instruments and laboratory testbeds. Managing a dedicated 35 cm automated photometric monitoring facility and supervising graduate observing workflows.',
               'Türkiye’nin tarihi gözlemevinin teknik ve bilimsel yenilenmesini yönetiyor, fotometrik aletlerini ve laboratuvar test düzeneklerini yeniden kuruyorum. 35 cm’lik otomatik fotometrik izleme tesisini işletiyor ve lisansüstü gözlem çalışmalarını yönlendiriyorum.') + '</p>')}
{job('2024 – ' + now, T('Turkish Astronomical Society (TAD)', 'Türk Astronomi Derneği (TAD)'), T('Vice President', 'Başkan yardımcısı'),
     '<p>' + T('Coordinating national research infrastructure, community telescope allocations, early-career initiatives and international observing network partnerships.',
               'Ulusal araştırma altyapısı, topluluk teleskop zamanı dağıtımı, genç araştırmacı girişimleri ve uluslararası gözlem ağı ortaklıklarının eşgüdümünü yürütüyorum.') + '</p>')}
{job('2017 – 2024', T('Eastern Anatolia Observatory (DAG) and Atatürk University', 'Doğu Anadolu Gözlemevi (DAG) ve Atatürk Üniversitesi'),
     T('Research astronomer', 'Araştırmacı astronom'),
     '<ul class="points">' + ''.join('<li>' + x + '</li>' for x in [
         T('Designed, built and operated the GDIMM / MASS-DIMM turbulence station for the DAG 4 m telescope and wrote its Python seeing-reduction pipelines.',
           'DAG 4 m teleskobu için GDIMM / MASS-DIMM türbülans istasyonunu tasarladım, kurdum ve işlettim; görüş indirgeme yazılımlarını Python ile yazdım.'),
         T('Designed and calibrated a laboratory turbulence generator for adaptive optics testbeds.',
           'Uyarlanır optik test düzenekleri için bir laboratuvar türbülans üreteci tasarlayıp kalibre ettim.'),
         T('Took part in the DAG 4 m telescope from factory acceptance testing to on-site commissioning and first light.',
           'DAG 4 m teleskobunun fabrika kabul testlerinden sahada devreye alınmasına ve ilk ışığına kadar her aşamasında yer aldım.'),
         T('Led multi-band transit and eclipsing binary timing observations on 0.5 m, 1 m and 1.5 m telescopes, and maintained the ATA50 telescope.',
           '0,5 m, 1 m ve 1,5 m teleskoplarla çok bantlı geçiş ve örten çift zamanlama gözlemlerini yönettim; ATA50 teleskobunun bakımını üstlendim.')]) + '</ul>')}
{job('2016 – 2017', 'ASTROMED', T('Technical specialist', 'Teknik uzman'),
     '<p>' + T('Advised observatories on telescopes, mounts and equipment, and designed and installed complete systems.',
               'Gözlemevlerine teleskop, kundak ve ekipman konusunda danışmanlık verdim; eksiksiz sistemler tasarlayıp kurdum.') + '</p>')}
{job('2012 – 2016', T('Ankara University Kreiken Observatory', 'Ankara Üniversitesi Kreiken Rasathanesi'), T('Part-time researcher', 'Yarı zamanlı araştırmacı'),
     '<p>' + T('Observer and analyst on TÜBİTAK astronomy projects 115F033 and MFAG-113F266, and astronomy lecturer for primary school students.',
               '115F033 ve MFAG-113F266 numaralı TÜBİTAK astronomi projelerinde gözlemci ve analist; ilkokul öğrencilerine astronomi eğitmeni.') + '</p>')}
          </ol>

          <div class="wrap row subhead">
            <h3 class="gutter">{T('Education', 'Eğitim')}</h3>
          </div>
          <ol class="wrap timeline">
{job('2017 – 2024', T('Atatürk University', 'Atatürk Üniversitesi'), T('PhD in Astronomy and Astrophysics', 'Astronomi ve Astrofizik, doktora'),
     '<p>' + T('Thesis: <cite>Atmospheric profile of the Eastern Anatolia Observatory (DAG) with atmospheric turbulence and seeing observations</cite>',
               'Tez: <cite>Atmosferik türbülans ve görüş gözlemleriyle Doğu Anadolu Gözlemevi’nin (DAG) atmosferik profili</cite>') + '</p>')}
{job('2013 – 2016', T('Ankara University', 'Ankara Üniversitesi'), T('MSc in Astronomy and Space Sciences', 'Astronomi ve Uzay Bilimleri, yüksek lisans'),
     '<p>' + T('Thesis: <cite>Analysis program for period changes of eclipsing binary stars: ANGORA</cite>',
               'Tez: <cite>Örten çift yıldızların dönem değişimleri için analiz programı: ANGORA</cite>') + '</p>')}
{job('2008 – 2013', T('Ankara University', 'Ankara Üniversitesi'), T('BSc in Astronomy and Space Sciences', 'Astronomi ve Uzay Bilimleri, lisans'), '')}
          </ol>

          <div class="wrap row subhead">
            <h3 class="gutter">{T('Skills', 'Yetkinlikler')}</h3>
            <dl class="body skills">
              <div><dt>{T('Instrumentation', 'Aletler')}</dt><dd>{T('Turbulence stations (MASS-DIMM, GDIMM), adaptive optics testbeds, FITS imaging systems, TFOSC.',
                                                                     'Türbülans istasyonları (MASS-DIMM, GDIMM), uyarlanır optik test düzenekleri, FITS görüntüleme sistemleri, TFOSC.')}</dd></div>
              <div><dt>{T('Facilities', 'Tesisler')}</dt><dd>{T('Dedicated 35 cm automated photometric station; PI or Co-I on RTT150 (1.5 m), T100 (1.0 m) and the AUKR 80 cm spectrograph.',
                                                                '35 cm’lik otomatik fotometrik istasyon; RTT150 (1,5 m), T100 (1,0 m) ve AÜKR 80 cm tayfçekeri projelerinde yürütücü ya da ortak yürütücü.')}</dd></div>
              <div><dt>{T('Computation', 'Yazılım')}</dt><dd>Python (Astropy, NumPy, SciPy, Skyfield, Photutils), C++, SQL/ADQL, Git, LaTeX, PyQt/PySide.</dd></div>
              <div><dt>{T('Languages', 'Diller')}</dt><dd>{T('Turkish (native), English (professional working proficiency, YDS 90/100).',
                                                             'Türkçe (ana dil), İngilizce (profesyonel çalışma düzeyi, YDS 90/100).')}</dd></div>
            </dl>
          </div>

          <div class="wrap row subhead">
            <h3 class="gutter">{T('Worked with', 'İş birlikleri')}</h3>
            <ul class="body partners">
              <li><img src="/assets/images/dag_logo.png" alt="{T('Eastern Anatolia Observatory (DAG)', 'Doğu Anadolu Gözlemevi (DAG)')}" title="{T('Eastern Anatolia Observatory (DAG)', 'Doğu Anadolu Gözlemevi (DAG)')}" loading="lazy"></li>
              <li><img src="/assets/images/tubitak_logo.png" alt="TÜBİTAK" title="TÜBİTAK" loading="lazy"></li>
              <li><img src="/assets/images/aselsan.png" alt="ASELSAN" title="ASELSAN" loading="lazy"></li>
              <li><img src="/assets/images/roketsan.png" alt="ROKETSAN" title="ROKETSAN" loading="lazy"></li>
              <li><img src="/assets/images/aukr.png" alt="{T('Ankara University Kreiken Observatory', 'Ankara Üniversitesi Kreiken Rasathanesi')}" title="{T('Ankara University Kreiken Observatory', 'Ankara Üniversitesi Kreiken Rasathanesi')}" loading="lazy"></li>
              <li><img src="/assets/images/astromed-logo.svg" alt="ASTROMED" title="ASTROMED" loading="lazy"></li>
            </ul>
          </div>'''

    tools = f'''          <div class="wrap row">
            <div class="body">
              <p class="section-note">{T('Interactive tools for observing and for working with data. Each one opens on its own page.',
                                         'Gözlem ve veri çalışmaları için etkileşimli araçlar. Her biri kendi sayfasında açılır.')}</p>
{tool_list(pg)}
            </div>
          </div>'''

    contact = f'''          <div class="wrap row">
            <div class="body contact">
              <div class="contact-details">
                <dl>
                  <div><dt>{T('Email', 'E-posta')}</dt><dd><a href="mailto:cihantugrul.tezcan@bogazici.edu.tr">cihantugrul.tezcan@bogazici.edu.tr</a></dd></div>
                  <div><dt>{T('Phone', 'Telefon')}</dt><dd><a href="tel:+905438612852">+90 543 861 28 52</a></dd></div>
                  <div><dt>{T('Address', 'Adres')}</dt><dd><address>{T('Kandilli Observatory, Boğaziçi University<br>Çengelköy, Üsküdar, Istanbul, Türkiye',
                                                                        'Boğaziçi Üniversitesi Kandilli Rasathanesi<br>Çengelköy, Üsküdar, İstanbul')}</address></dd></div>
                </dl>
                <iframe class="map" src="https://www.google.com/maps?q=Kandilli+Observatory,+%C3%9Csk%C3%BCdar,+Istanbul&amp;output=embed&amp;hl={lang}" title="{T('Map of Kandilli Observatory', 'Kandilli Rasathanesi haritası')}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>
              </div>

              <form class="form contact-form" action="mailto:cihantugrul.tezcan@bogazici.edu.tr" method="post" enctype="text/plain" data-form>
                <p class="form-note">{T('Sending opens your email app with the message ready to go.', 'Gönderdiğinizde e-posta uygulamanız mesaj hazır olarak açılır.')}</p>
                <label class="field"><span>{T('Name', 'Ad soyad')}</span>
                  <input type="text" name="fullname" class="form-input" required autocomplete="name" data-form-input></label>
                <label class="field"><span>{T('Email', 'E-posta')}</span>
                  <input type="email" name="email" class="form-input" required autocomplete="email" data-form-input></label>
                <label class="field"><span>{T('Message', 'Mesaj')}</span>
                  <textarea name="message" class="form-input" rows="6" required data-form-input></textarea></label>
                <button class="form-btn" type="submit" disabled data-form-btn>{T('Write email', 'E-postayı hazırla')}</button>
              </form>
            </div>
          </div>'''

    ntools = len(TOOLS)
    page = pg.head(T('Cihan Tuğrul Tezcan — Observational Astronomer', 'Cihan Tuğrul Tezcan — Gözlemsel Astronom'),
                   T('Observational astronomer at Kandilli Observatory, Boğaziçi University. Exoplanet transit timing, atmospheric turbulence, adaptive optics and observatory instrumentation.',
                     'Boğaziçi Üniversitesi Kandilli Rasathanesi’nde gözlemsel astronom. Ötegezegen geçiş zamanlaması, atmosferik türbülans, uyarlanır optik ve gözlemevi aletleri.'))
    page += pg.topbar()
    page += f'''
  <main id="main">

    <section class="hero" id="top">
      <div class="hero-stage">
      <div class="turbulence" aria-hidden="true">
        {STARS}
        <div class="turbulence-flow"></div>
      </div>
      <div class="wrap hero-grid">
        <div class="hero-text">
          <h1 class="name">Cihan Tuğrul Tezcan</h1>
          <p class="role">{T('Observational astronomer at Kandilli Observatory, Boğaziçi University, Istanbul',
                             'Boğaziçi Üniversitesi Kandilli Rasathanesi’nde gözlemsel astronom, İstanbul')}</p>
          <p class="lede">{T('''I time the transits of exoplanets and the eclipses of binary stars to find orbits that are slowly
            changing, and I build the turbulence monitors, instruments and software that make those measurements possible.''',
            '''Ötegezegenlerin geçişlerini ve çift yıldızların tutulmalarını zamanlayarak yavaşça değişen yörüngelerin izini
            sürüyor; bu ölçümleri mümkün kılan türbülans ölçerleri, aletleri ve yazılımları geliştiriyorum.''')}</p>
          <ul class="hero-links">
            <li><a class="btn" href="{CV}" target="_blank">{T('Download CV (PDF)', 'Özgeçmişi indir (PDF)')}</a></li>
            <li><a href="https://orcid.org/0000-0003-2253-9499" target="_blank" rel="noopener">ORCID</a></li>
            <li><a href="https://github.com/ctugtez" target="_blank" rel="noopener">GitHub</a></li>
            <li><a href="https://www.linkedin.com/in/cihan-tu%C4%9Frul-tezcan" target="_blank" rel="noopener">LinkedIn</a></li>
          </ul>
        </div>
        <img class="portrait" src="/assets/images/ctt_photo.jpg" alt="{T('Portrait of Cihan Tuğrul Tezcan', 'Cihan Tuğrul Tezcan’ın portresi')}" width="220" height="220">
      </div>
      </div>
      {LIGHTCURVE}
    </section>
{fold(pg, 'research', T('Research', 'Araştırma'),
      T('Exoplanet timing, atmospheric turbulence, instrumentation and a short bio', 'Ötegezegen zamanlaması, atmosferik türbülans, aletler ve kısa tanıtım'), research)}
{fold(pg, 'publications', T('Publications', 'Yayınlar'),
      T(f'{n} selected papers, {years[0]}–{years[-1]}', f'{n} seçilmiş yayın, {years[0]}–{years[-1]}'), publications)}
{fold(pg, 'experience', T('Experience', 'Deneyim'),
      T('Positions, education, skills and collaborations', 'Görevler, eğitim, yetkinlikler ve iş birlikleri'), experience)}
{fold(pg, 'tools', T('Tools', 'Araçlar'),
      T(f'{ntools} interactive tool' + ('s' if ntools != 1 else ''), f'{ntools} etkileşimli araç'), tools)}
{fold(pg, 'contact', T('Contact', 'İletişim'),
      T('Email, phone, address and a message form', 'E-posta, telefon, adres ve mesaj formu'), contact)}
  </main>
'''
    page += pg.footer()
    pg.write(page)


# ---------------------------------------------------------------- tools index + one page per tool
def tools_index(lang):
    pg = Page(lang, '/tools/')
    T = pg.T
    page = pg.head(T('Tools — Cihan Tuğrul Tezcan', 'Araçlar — Cihan Tuğrul Tezcan'),
                   T('Interactive tools by Cihan Tuğrul Tezcan.', 'Cihan Tuğrul Tezcan’ın etkileşimli araçları.'))
    page += pg.topbar()
    page += f'''
  <main id="main" class="subpage">
    <div class="wrap row page-head">
      <p class="gutter crumb"><a href="{pg.home}">{T('Home', 'Ana sayfa')}</a></p>
      <div class="body">
        <h1 class="page-title">{T('Tools', 'Araçlar')}</h1>
        <p class="page-intro">{T('Interactive tools for observing and for working with data. If a tool is temporarily unavailable, it says so.',
                                 'Gözlem ve veri çalışmaları için etkileşimli araçlar. Bir araç geçici olarak kullanılamıyorsa bunu belirtir.')}</p>
      </div>
    </div>
    <div class="wrap row">
      <div class="body">
{tool_list(pg, 'tool-list tool-list-big')}
      </div>
    </div>
  </main>
'''
    page += pg.footer()
    pg.write(page)


def tool_page(lang, t):
    pg = Page(lang, f"/tools/{t['slug']}/")
    T = pg.T
    i = 1 if pg.tr else 0
    page = pg.head(f"{t['title'][i]} — Cihan Tuğrul Tezcan", t['summary'][i])
    page += pg.topbar()
    page += f'''
  <main id="main" class="subpage">
    <div class="wrap row page-head">
      <p class="gutter crumb"><a href="{'/tr' if pg.tr else ''}/tools/">{T('All tools', 'Tüm araçlar')}</a></p>
      <div class="body">
        <h1 class="page-title">{esc(t['title'][i])}</h1>
        <p class="page-intro">{esc(t.get('intro', t['summary'])[i])}</p>
      </div>
    </div>
    <div class="wrap row">
      <div class="body tool-body">
{bilingual(t['body'], pg.tr)}
      </div>
    </div>
  </main>
'''
    page += pg.footer(t['scripts'], t['ionicons'])
    pg.write(page)


for lang in ('en', 'tr'):
    main_page(lang)
    tools_index(lang)
    for t in TOOLS:
        tool_page(lang, t)

# members area (encrypted pages; needs the private folder, see members.py)
sys.path.insert(0, HERE)
import members
members.build(Page, V, bilingual, ROOT)
