#!/usr/bin/env python3
"""Build the English (/) and Turkish (/tr/) pages of ctugtez.github.io.

usage: python3 _build/build.py        (run from anywhere; writes index.html and tr/index.html)

Sources next to this script:
  pubs.json         publications (English summary, venue, link, categories "a|b")
  tools_block.html  markup of the Tools demos (statistics playground + addition demo)
Turkish strings live in this file (PUB_TR, T('en', 'tr') calls, STATS_TR, TOPLAMA_EN).
The _build folder starts with an underscore, so GitHub Pages does not publish it.
"""
import json, math, os, random, sys
from collections import OrderedDict

D = os.path.dirname(os.path.abspath(__file__)) + '/'
ROOT = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V = '2026121202'

pubs = json.load(open(D + 'pubs.json'))
tools = open(D + 'tools_block.html').read()
i = tools.index('<section class="stats-playground"')
TOPLAMA, STATS = tools[:i].strip(), tools[i:].strip()

# Turkish one-line summaries, same order as pubs.json
PUB_TR = [
    "16 teleskoptan yetmiş gün boyunca toplanan eşgüdümlü fotometri, yıldızlararası kuyrukluyıldız 3I/ATLAS'ın günberi öncesi parlaklığını ve toz etkinliğini izliyor.",
    "DAG türbülans profil istasyonunu, atmosfer koşullarını kesintisiz ve özerk izleyen tam robotik bir sisteme dönüştürüyor.",
    "4 m DAG teleskobunun uyarlanır optiği için uygun doğal kılavuz yıldızların gökyüzünde ne sıklıkla bulunduğunu sayısal olarak ortaya koyuyor.",
    "Gaia astrometrisinde belirlenen çift asteroit adaylarını, geniş bir uluslararası ağın gözlediği yıldız örtülmeleriyle sınıyor.",
    "20 sıcak Jüpiter'in geçiş zamanlamalarını gelgit modelleriyle birleştiriyor; yörünge dönemi değişimi yalnızca WASP-12 b, TrES-1 b ve WASP-121 b'de bulunuyor.",
    "DAG'da türbülans gözlemlerini gözlemevi kontrol sisteminin bir parçası olarak otomatikleştiren ATLAS yazılımını tanıtıyor.",
    "16 geçiş yapan gezegenin efemerislerini güncelliyor ve XO-2 b'de yörünge küçülmesine işaret eden bulgular sunuyor.",
    "Türkiye'deki beş gözlemevinden yürütülen uzun soluklu geçiş ve tutulma zamanlaması programını, TrES-5 örneği üzerinden özetliyor.",
    "Yörünge küçülmesinin saptanması için en iyi adaylardan biri olan KELT-1 b'de yörünge dönemi değişimlerini araştırıyor.",
    "10 ötegezegenin geçiş zamanlarını türdeş biçimde yeniden ölçerek efemerislerini iyileştiriyor ve gelgit kaynaklı küçülmeyi sınırlıyor.",
    "Atatürk Üniversitesi'ndeki (Erzurum) 50 cm'lik ATA50 teleskobuyla yapılan fotometrik gözlemleri anlatıyor.",
    "Çevresel ve meteorolojik koşulları kaydedip çözümleyen otomatik bir sistem geliştiriyor.",
    "DAG teleskobunun aktif optiği için kullanılabilecek kılavuz yıldızların gökyüzü kapsamını Gaia DR2 ile kestiriyor.",
    "4 m DAG teleskobu için geliştirilen gözlem önerisi aracını tanıtıyor.",
    "Odak düzlemi ve uyarlanır optik aletlerini sınamak için DAG koşullarını taklit eden bir laboratuvar türbülans üreteci tasarlıyor.",
    "DAG'da 2012'den bu yana işletilen meteoroloji ve görüş (seeing) izleme ağını sunuyor.",
    "Meteorolojiyi, görüşü, bulutluluğu ve gökyüzü parlaklığını ölçen otomatik bir istasyonu tasarlayıp kuruyor ve sınıyor.",
    "Bir grup örten çift yıldız için yeni minimum zamanları bildiriyor.",
    "ISON kuyrukluyıldızının komasını görüntüleyen küresel profesyonel–amatör kampanyanın sonuçlarını sunuyor.",
    "Örten çiftlerin yörünge dönemi değişimlerini (O−C) modelleyen Python aracı ANGORA'yı tanıtıyor.",
    "Örten çift yıldızların yeni minimum zamanlarını ve geçiş yapan ötegezegenlerin geçiş ortası zamanlarını bildiriyor.",
    "Örten çift yıldızların yeni minimum zamanlarını ve geçiş yapan ötegezegenlerin geçiş ortası zamanlarını bildiriyor.",
    "Pegasus'taki iki değen çiftin ışık ve dikine hız eğrilerini Wilson–Devinney koduyla çözümlüyor.",
    "Odak dışı fotometrinin, gezegen özelliklerini ölçmek için gereken yüksek duyarlıklı geçiş ışık eğrilerini nasıl sağladığını gösteriyor.",
    "Çevre-çift gezegenleri aramak için düşük kütleli örten çiftleri zamanlayan bir ağ kampanyasını tanıtıyor.",
]
assert len(PUB_TR) == len(pubs)
VENUE_TR = {'arXiv preprint': 'arXiv ön baskısı', 'arXiv preprint (GaiaMoons)': 'arXiv ön baskısı (GaiaMoons)',
            'Project report': 'Proje raporu'}

FILTERS = [('exoplanets', 'Exoplanets', 'Ötegezegenler'),
           ('binary stars', 'Binary Stars', 'Çift yıldızlar'),
           ('solar system', 'Solar System', 'Güneş Sistemi'),
           ('turbulence & ao', 'Turbulence & AO', 'Türbülans ve uyarlanır optik'),
           ('instrumentation & software', 'Instrumentation & Software', 'Alet ve yazılım')]

# tools block wording per language
STATS_TR = [
    ('>Statistics playground<', '>İstatistik aracı<'),
    ('''Generate a random sample or paste your own numbers. My home server computes descriptive
            statistics, fits distributions by maximum likelihood (with standard errors, AIC/BIC) and runs a
            Kolmogorov&ndash;Smirnov test. Sliders update the results automatically.''',
     '''Rastgele bir örneklem üretin ya da kendi sayılarınızı yapıştırın. Ev sunucum betimsel istatistikleri
            hesaplar, dağılımları en çok olabilirlik yöntemiyle uyarlar (standart hatalar ve AIC/BIC ile) ve
            Kolmogorov&ndash;Smirnov testi uygular. Kaydırıcılar sonuçları anında günceller.'''),
    ('aria-label="Data source"', 'aria-label="Veri kaynağı"'),
    ('aria-pressed="true">Generate<', 'aria-pressed="true">Üret<'),
    ('>Paste your data<', '>Kendi verini yapıştır<'),
    ('>Distribution<', '>Dağılım<'),
    ('>Uniform<', '>Düzgün<'),
    ('>Exponential<', '>Üstel<'),
    ('>Lognormal<', '>Log-normal<'),
    ('Sample size N (max 100,000)', 'Örneklem büyüklüğü N (en fazla 100.000)'),
    ('for="stats-seed">Seed<', 'for="stats-seed">Tohum<'),
    ('<span>New seed</span>', '<span>Yeni tohum</span>'),
    ('Your numbers (separated by commas, spaces or new lines; 5&ndash;100,000 values)',
     'Sayılarınız (virgül, boşluk ya da yeni satırla ayrılmış; 5&ndash;100.000 değer)'),
    ('<span>Analyze pasted data</span>', '<span>Yapıştırılan veriyi analiz et</span>'),
    ('Histogram bins: <output data-stats-bins-out>auto</output>', 'Histogram aralık sayısı: <output data-stats-bins-out>otomatik</output>'),
    ('aria-label="Number of bins"', 'aria-label="Aralık sayısı"'),
    ('<span>Auto (Freedman&ndash;Diaconis)</span>', '<span>Otomatik (Freedman&ndash;Diaconis)</span>'),
    ('>Fit family<', '>Uyum ailesi<'),
    ('Auto (all families, ranked by AIC)', 'Otomatik (tüm aileler, AIC’ye göre sıralı)'),
    ('>Descriptive statistics<', '>Betimsel istatistikler<'),
    ('>Distribution fit (MLE)<', '>Dağılım uyumu (en çok olabilirlik)<'),
    ('<span>Download data as CSV</span>', '<span>Veriyi CSV olarak indir</span>'),
]
TOPLAMA_EN = [
    ('>Toplama demo<', '>Addition demo<'),
    ('''Bu form, ev sunucumda çalışan küçük bir API'yi çağırır.
            İki sayı girin; toplam sunucuda hesaplanır.''',
     '''This form calls a small API on my home server.
            Enter two numbers and the server adds them.'''),
    ('placeholder="Birinci sayı" aria-label="Birinci sayı"', 'placeholder="First number" aria-label="First number"'),
    ('placeholder="İkinci sayı" aria-label="İkinci sayı"', 'placeholder="Second number" aria-label="Second number"'),
    ('<span>Topla</span>', '<span>Add</span>'),
]


def swap(block, pairs):
    for a, b in pairs:
        assert a in block, a[:50]
        block = block.replace(a, b)
    return block


# ---------------------------------------------------------------- light curve (same for both)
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


pts = []
for k in range(260):
    x = 8 + k * (W - 16) / 259
    y = BASE + model(x) + random.gauss(0, 5.2)
    pts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="2.1"/>')
line = ' '.join(f'{"M" if k == 0 else "L"}{x:.1f} {BASE + model(x):.2f}'
                for k, x in enumerate(range(0, W + 1, 4)))
LIGHTCURVE = f'''<figure class="lightcurve" aria-hidden="true">
        <svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" focusable="false">
          <g class="lc-points">{''.join(pts)}</g>
          <path class="lc-model" d="{line}"/>
        </svg>
      </figure>'''

esc = lambda t: t.replace('&', '&amp;')


def build(lang):
    tr = lang == 'tr'
    T = (lambda en, t: t) if tr else (lambda en, t: en)
    A = '../' if tr else './'                      # asset prefix
    CV = A + 'assets/files/Cihan_Tugrul_Tezcan_CV_112026.pdf'

    # publications
    groups = OrderedDict()
    for n, p in enumerate(pubs):
        groups.setdefault(p['year'], []).append((n, p))
    pub_html = []
    for year, ps in groups.items():
        rows = []
        for n, p in ps:
            cat = p['cat'].replace('&amp;', '&')
            venue = VENUE_TR.get(p['venue'], p['venue']) if tr else p['venue']
            text = PUB_TR[n] if tr else p['text']
            rows.append(f'''            <li class="pub" data-filter-item data-category="{esc(cat)}">
              <a class="pub-title" href="{p['href']}" target="_blank" rel="noopener">{p['title']}</a>
              <p class="pub-venue">{venue}</p>
              <p class="pub-text">{text}</p>
            </li>''')
        pub_html.append(f'''        <div class="year-group" data-year-group>
          <h3 class="gutter year">{year}</h3>
          <ol class="pub-list">
{chr(10).join(rows)}
          </ol>
        </div>''')
    filter_btns = '\n'.join(
        f'            <button type="button" class="chip" data-filter-btn data-value="{esc(v)}" aria-pressed="false">{esc(T(en, t))}</button>'
        for v, en, t in FILTERS)

    stats = swap(STATS, STATS_TR) if tr else STATS
    toplama = TOPLAMA if tr else swap(TOPLAMA, TOPLAMA_EN)

    title = T('Cihan Tuğrul Tezcan, PhD — Observational Astronomer', 'Dr. Cihan Tuğrul Tezcan — Gözlemsel Astronom')
    desc = T('Observational astronomer at Kandilli Observatory, Boğaziçi University. Exoplanet transit timing, atmospheric turbulence, adaptive optics and observatory instrumentation.',
             'Boğaziçi Üniversitesi Kandilli Rasathanesi’nde gözlemsel astronom. Ötegezegen geçiş zamanlaması, atmosferik türbülans, uyarlanır optik ve gözlemevi aletleri.')
    url = 'https://ctugtez.github.io/' + ('tr/' if tr else '')

    # On the English page only: send first-time visitors whose browser prefers Turkish to /tr/,
    # and respect a language the visitor picked earlier with the switch.
    redirect = '' if tr else '''
  <script>
    (function () {
      var pick = null;
      try { pick = localStorage.getItem('lang'); } catch (e) {}
      var nav = (navigator.languages && navigator.languages[0]) || navigator.language || '';
      if (/[?&]lang=en\\b/.test(location.search)) return;
      if (pick === 'tr' || (!pick && /^tr\\b/i.test(nav))) location.replace('./tr/' + location.hash);
    })();
  </script>'''

    page = f'''<!DOCTYPE html>
<html lang="{lang}">

<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{title}</title>{redirect}
  <meta name="description" content="{desc}">
  <meta name="author" content="Cihan Tuğrul Tezcan">
  <meta name="theme-color" content="#EEF1F4">
  <link rel="canonical" href="{url}">
  <link rel="alternate" hreflang="en" href="https://ctugtez.github.io/">
  <link rel="alternate" hreflang="tr" href="https://ctugtez.github.io/tr/">
  <link rel="alternate" hreflang="x-default" href="https://ctugtez.github.io/">

  <meta property="og:type" content="profile">
  <meta property="og:locale" content="{T('en_US', 'tr_TR')}">
  <meta property="og:site_name" content="Cihan Tuğrul Tezcan">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{desc}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="https://ctugtez.github.io/assets/images/ctt_photo.jpg">
  <meta name="twitter:card" content="summary">

  <link rel="icon" href="{A}assets/images/icon-observational.svg" type="image/svg+xml">

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Condensed:wght@400;500;600&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap" rel="stylesheet">

  <link rel="stylesheet" href="{A}assets/css/site.css?v={V}">
</head>

<body>

  <a class="skip" href="#main">{T('Skip to content', 'İçeriğe geç')}</a>

  <header class="topbar">
    <div class="wrap topbar-inner">
      <a class="topbar-name" href="#top">C. T. Tezcan</a>
      <nav aria-label="{T('Sections', 'Bölümler')}">
        <ul class="nav">
          <li><a href="#research">{T('Research', 'Araştırma')}</a></li>
          <li><a href="#publications">{T('Publications', 'Yayınlar')}</a></li>
          <li><a href="#experience">{T('Experience', 'Deneyim')}</a></li>
          <li><a href="#tools">{T('Tools', 'Araçlar')}</a></li>
          <li><a href="#contact">{T('Contact', 'İletişim')}</a></li>
        </ul>
      </nav>
      <ul class="lang" aria-label="{T('Language', 'Dil')}">
        <li><a href="{'../?lang=en' if tr else './'}" hreflang="en" lang="en" data-lang-link{'' if tr else ' aria-current="page"'} title="English">EN</a></li>
        <li><a href="{'./' if tr else './tr/'}" hreflang="tr" lang="tr" data-lang-link{' aria-current="page"' if tr else ''} title="Türkçe">TR</a></li>
      </ul>
    </div>
  </header>

  <main id="main">

    <section class="hero" id="top">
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
        <img class="portrait" src="{A}assets/images/ctt_photo.jpg" alt="{T('Portrait of Cihan Tuğrul Tezcan', 'Cihan Tuğrul Tezcan’ın portresi')}" width="220" height="220">
      </div>
      {LIGHTCURVE}
    </section>


    <section class="section" id="research" aria-labelledby="research-h">
      <div class="wrap row">
        <h2 class="gutter" id="research-h">{T('Research', 'Araştırma')}</h2>
        <div class="body">
          <div class="prose">
{T("""            <p>I lecture at Boğaziçi University and lead the technical and scientific modernisation of Kandilli Observatory,
              Türkiye’s historic observatory: rebuilding its photometric instruments and laboratory testbeds, and running a
              dedicated 35 cm automated photometric monitoring station. I am also Vice President of the Turkish Astronomical
              Society (TAD).</p>
            <p>Over nine years I have worked on atmospheric turbulence profiling, adaptive optics and 1–4 m class telescopes
              (DAG 4 m, RTT150, T100). At the Eastern Anatolia Observatory (DAG) I designed and operated the turbulence profiling
              station and took part in the 4 m telescope from factory acceptance to first light. My research centres on precise
              time-domain photometry of exoplanets, eclipsing binaries and small Solar System bodies, supported by Python data
              pipelines and statistics.</p>""",
"""            <p>Boğaziçi Üniversitesi’nde ders veriyor ve Türkiye’nin tarihi gözlemevi Kandilli Rasathanesi’nin teknik ve bilimsel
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
    </section>


    <section class="section" id="publications" aria-labelledby="pubs-h">
      <div class="wrap row">
        <h2 class="gutter" id="pubs-h">{T('Publications', 'Yayınlar')}</h2>
        <div class="body">
          <p class="section-note">{T('Selected papers, newest first. The complete list is on', 'Seçilmiş yayınlar, en yeniden eskiye. Tam liste')}
            <a href="https://orcid.org/0000-0003-2253-9499" target="_blank" rel="noopener">ORCID</a>{T('.', '’de.')}</p>
          <div class="filters" role="group" aria-label="{T('Filter publications by topic', 'Yayınları konuya göre süz')}">
            <button type="button" class="chip" data-filter-btn data-value="all" aria-pressed="true">{T('All', 'Tümü')}</button>
{filter_btns}
          </div>
          <p class="pub-count" data-pub-count aria-live="polite">{len(pubs)} {T('papers', 'yayın')}</p>
        </div>
      </div>
      <div class="wrap pubs">
{chr(10).join(pub_html)}
      </div>
    </section>


    <section class="section" id="experience" aria-labelledby="exp-h">
      <div class="wrap row">
        <h2 class="gutter" id="exp-h">{T('Experience', 'Deneyim')}</h2>
        <div class="body">
          <p class="section-note"><a href="{CV}" target="_blank">{T('Full CV (PDF, November 2026)', 'Ayrıntılı özgeçmiş (PDF, Kasım 2026, İngilizce)')}</a></p>
        </div>
      </div>

      <ol class="wrap timeline">
        <li class="row">
          <p class="gutter when">2024 – {T('now', 'günümüz')}</p>
          <div class="body">
            <h3>{T('Boğaziçi University, Kandilli Observatory', 'Boğaziçi Üniversitesi, Kandilli Rasathanesi')}</h3>
            <p class="what">{T('Senior researcher and lecturer', 'Kıdemli araştırmacı ve öğretim görevlisi')}</p>
            <p>{T('''Directing the technical and scientific refurbishment of Türkiye’s historic observatory and rebuilding its photometric
              instruments and laboratory testbeds. Managing a dedicated 35 cm automated photometric monitoring facility and
              supervising graduate observing workflows.''',
              '''Türkiye’nin tarihi gözlemevinin teknik ve bilimsel yenilenmesini yönetiyor, fotometrik aletlerini ve laboratuvar
              test düzeneklerini yeniden kuruyorum. 35 cm’lik otomatik fotometrik izleme tesisini işletiyor ve lisansüstü
              gözlem çalışmalarını yönlendiriyorum.''')}</p>
          </div>
        </li>
        <li class="row">
          <p class="gutter when">2024 – {T('now', 'günümüz')}</p>
          <div class="body">
            <h3>{T('Turkish Astronomical Society (TAD)', 'Türk Astronomi Derneği (TAD)')}</h3>
            <p class="what">{T('Vice President', 'Başkan yardımcısı')}</p>
            <p>{T('''Coordinating national research infrastructure, community telescope allocations, early-career initiatives and
              international observing network partnerships.''',
              '''Ulusal araştırma altyapısı, topluluk teleskop zamanı dağıtımı, genç araştırmacı girişimleri ve uluslararası
              gözlem ağı ortaklıklarının eşgüdümünü yürütüyorum.''')}</p>
          </div>
        </li>
        <li class="row">
          <p class="gutter when">2017 – 2024</p>
          <div class="body">
            <h3>{T('Eastern Anatolia Observatory (DAG) and Atatürk University', 'Doğu Anadolu Gözlemevi (DAG) ve Atatürk Üniversitesi')}</h3>
            <p class="what">{T('Research astronomer', 'Araştırmacı astronom')}</p>
            <ul class="points">
              <li>{T('Designed, built and operated the GDIMM / MASS-DIMM turbulence station for the DAG 4 m telescope and wrote its Python seeing-reduction pipelines.',
                     'DAG 4 m teleskobu için GDIMM / MASS-DIMM türbülans istasyonunu tasarladım, kurdum ve işlettim; görüş indirgeme yazılımlarını Python ile yazdım.')}</li>
              <li>{T('Designed and calibrated a laboratory turbulence generator for adaptive optics testbeds.',
                     'Uyarlanır optik test düzenekleri için bir laboratuvar türbülans üreteci tasarlayıp kalibre ettim.')}</li>
              <li>{T('Took part in the DAG 4 m telescope from factory acceptance testing to on-site commissioning and first light.',
                     'DAG 4 m teleskobunun fabrika kabul testlerinden sahada devreye alınmasına ve ilk ışığına kadar her aşamasında yer aldım.')}</li>
              <li>{T('Led multi-band transit and eclipsing binary timing observations on 0.5 m, 1 m and 1.5 m telescopes, and maintained the ATA50 telescope.',
                     '0,5 m, 1 m ve 1,5 m teleskoplarla çok bantlı geçiş ve örten çift zamanlama gözlemlerini yönettim; ATA50 teleskobunun bakımını üstlendim.')}</li>
            </ul>
          </div>
        </li>
        <li class="row">
          <p class="gutter when">2016 – 2017</p>
          <div class="body">
            <h3>ASTROMED</h3>
            <p class="what">{T('Technical specialist', 'Teknik uzman')}</p>
            <p>{T('Advised observatories on telescopes, mounts and equipment, and designed and installed complete systems.',
                  'Gözlemevlerine teleskop, kundak ve ekipman konusunda danışmanlık verdim; eksiksiz sistemler tasarlayıp kurdum.')}</p>
          </div>
        </li>
        <li class="row">
          <p class="gutter when">2012 – 2016</p>
          <div class="body">
            <h3>{T('Ankara University Kreiken Observatory', 'Ankara Üniversitesi Kreiken Rasathanesi')}</h3>
            <p class="what">{T('Part-time researcher', 'Yarı zamanlı araştırmacı')}</p>
            <p>{T('Observer and analyst on TÜBİTAK astronomy projects 115F033 and MFAG-113F266, and astronomy lecturer for primary school students.',
                  '115F033 ve MFAG-113F266 numaralı TÜBİTAK astronomi projelerinde gözlemci ve analist; ilkokul öğrencilerine astronomi eğitmeni.')}</p>
          </div>
        </li>
      </ol>

      <div class="wrap row subhead">
        <h3 class="gutter">{T('Education', 'Eğitim')}</h3>
      </div>
      <ol class="wrap timeline">
        <li class="row">
          <p class="gutter when">2017 – 2024</p>
          <div class="body">
            <h3>{T('Atatürk University', 'Atatürk Üniversitesi')}</h3>
            <p class="what">{T('PhD in Astronomy and Astrophysics', 'Astronomi ve Astrofizik, doktora')}</p>
            <p>{T('Thesis: <cite>Atmospheric profile of the Eastern Anatolia Observatory (DAG) with atmospheric turbulence and seeing observations</cite>',
                  'Tez: <cite>Atmosferik türbülans ve görüş gözlemleriyle Doğu Anadolu Gözlemevi’nin (DAG) atmosferik profili</cite>')}</p>
          </div>
        </li>
        <li class="row">
          <p class="gutter when">2013 – 2016</p>
          <div class="body">
            <h3>{T('Ankara University', 'Ankara Üniversitesi')}</h3>
            <p class="what">{T('MSc in Astronomy and Space Sciences', 'Astronomi ve Uzay Bilimleri, yüksek lisans')}</p>
            <p>{T('Thesis: <cite>Analysis program for period changes of eclipsing binary stars: ANGORA</cite>',
                  'Tez: <cite>Örten çift yıldızların dönem değişimleri için analiz programı: ANGORA</cite>')}</p>
          </div>
        </li>
        <li class="row">
          <p class="gutter when">2008 – 2013</p>
          <div class="body">
            <h3>{T('Ankara University', 'Ankara Üniversitesi')}</h3>
            <p class="what">{T('BSc in Astronomy and Space Sciences', 'Astronomi ve Uzay Bilimleri, lisans')}</p>
          </div>
        </li>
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
          <li><img src="{A}assets/images/dag_logo.png" alt="{T('Eastern Anatolia Observatory (DAG)', 'Doğu Anadolu Gözlemevi (DAG)')}" title="{T('Eastern Anatolia Observatory (DAG)', 'Doğu Anadolu Gözlemevi (DAG)')}" loading="lazy"></li>
          <li><img src="{A}assets/images/tubitak_logo.png" alt="TÜBİTAK" title="TÜBİTAK" loading="lazy"></li>
          <li><img src="{A}assets/images/aselsan.png" alt="ASELSAN" title="ASELSAN" loading="lazy"></li>
          <li><img src="{A}assets/images/roketsan.png" alt="ROKETSAN" title="ROKETSAN" loading="lazy"></li>
          <li><img src="{A}assets/images/aukr.png" alt="{T('Ankara University Kreiken Observatory', 'Ankara Üniversitesi Kreiken Rasathanesi')}" title="{T('Ankara University Kreiken Observatory', 'Ankara Üniversitesi Kreiken Rasathanesi')}" loading="lazy"></li>
          <li><img src="{A}assets/images/astromed-logo.svg" alt="ASTROMED" title="ASTROMED" loading="lazy"></li>
        </ul>
      </div>
    </section>


    <section class="section" id="tools" aria-labelledby="tools-h">
      <div class="wrap row">
        <h2 class="gutter" id="tools-h">{T('Tools', 'Araçlar')}</h2>
        <div class="body tools">
          <p class="section-note">{T('Small demos that run live on my home server. If the server is offline, they will say so.',
                                     'Ev sunucumda canlı çalışan küçük örnekler. Sunucu kapalıysa bunu belirtirler.')}</p>

          {stats}

          {toplama}
        </div>
      </div>
    </section>


    <section class="section" id="contact" aria-labelledby="contact-h">
      <div class="wrap row">
        <h2 class="gutter" id="contact-h">{T('Contact', 'İletişim')}</h2>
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
      </div>
    </section>

  </main>

  <footer class="footer">
    <div class="wrap footer-inner">
      <p>© 2026 Cihan Tuğrul Tezcan</p>
      <a href="{A}gizlilik/">{T('Privacy', 'Gizlilik')}</a>
    </div>
  </footer>

  <script src="{A}assets/js/script.js?v={V}"></script>
  <script src="{A}assets/js/tools.js?v={V}"></script>
  <script src="{A}assets/js/statistics.js?v={V}"></script>
  <script type="module" src="https://unpkg.com/ionicons@5.5.2/dist/ionicons/ionicons.esm.js"></script>
  <script nomodule src="https://unpkg.com/ionicons@5.5.2/dist/ionicons/ionicons.js"></script>

</body>

</html>
'''
    out = os.path.join(ROOT, 'tr/index.html' if tr else 'index.html')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, 'w').write(page)
    print('wrote', out, len(page))


build('en')
build('tr')
