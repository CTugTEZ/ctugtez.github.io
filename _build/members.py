#!/usr/bin/env python3
"""Members area: pages that only invited people can read.

GitHub Pages cannot check passwords, so the pages are encrypted here and decrypted in the
visitor's browser (assets/js/members.js). Nothing readable leaves this machine.

How it works
  - Every group (team, admin, and one personal group u:<user> per person) has a random
    256-bit key. A page is encrypted (AES-256-GCM) once for each group allowed to read it.
  - Every person gets a generated password. PBKDF2-SHA256 (600 000 rounds) turns it into a
    key that seals that person's entry in members/vault.json: their name and the keys of
    their groups. The vault is public, but an entry opens only with the right password.
  - Removing a person (or taking them out of a group) gives the affected groups new keys
    and re-encrypts everything, so their saved keys stop working. Old versions in the git
    history stay readable to people who could read them then.
  - Personal groups (u:<user>) are never rotated: their key encrypts the person's own data on
    the observing server (the journal), which a new key would make unreadable.

The secrets and the plain sources live OUTSIDE the public repo, in the private folder
(default ~/repos/ctugtez-private, or set CTT_PRIVATE):
  members.json     groups, keys and people (no passwords are stored)   -- keep it secret
  pages/*.html     one file per page: <!--page {json}--> header, then the page's markup
                   ({{English||Türkçe}} works as in the tools)
  js/*.js          scripts a page lists in "scripts"; they are encrypted into the page
  cache.json       last ciphertexts, so unchanged pages do not change in git

Each person also gets a random API token for the observing server (API_URL); it travels inside
their vault entry, and the server only gets SHA-256 hashes of the tokens (API_USERS).

usage (run from anywhere; every change rebuilds the site):
  python3 _build/members.py init
  python3 _build/members.py add USER --name "Full Name" [--groups team,admin]
  python3 _build/members.py passwd USER [--rotate]     new password (lost or leaked)
  python3 _build/members.py groups USER team,admin     set a person's groups
  python3 _build/members.py remove USER
  python3 _build/members.py rotate [GROUP ...]          new keys for groups (default: all shared groups)
  python3 _build/members.py list
  python3 _build/members.py publish                     commit and push members/ (site repo)
  python3 _build/members.py apply                       apply password changes people asked for (systemd runs it)

Changing one's own password (signed in, "Change password" in the members bar)
  The browser checks the current password against the person's vault entry, derives the new
  key (PBKDF2, new salt) and encrypts {user, current key, new salt, new key} with RSA-OAEP to
  the public key in vault.json ("pk"). The observing server only stores that ciphertext in
  REQUESTS (it cannot read it) and reports the outcome. "apply" (gozlem-sifre.path watches the
  folder) decrypts it with sifre-anahtar.pem from the private folder, accepts it only if the
  current key matches members.json, then rebuilds and publishes. A changed or replayed request
  fails that check, so a compromised observing server cannot change anyone's password.
"""
import base64, datetime, glob, hashlib, hmac, html, json, mimetypes, os, re, secrets, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
PRIVATE = os.environ.get('CTT_PRIVATE', os.path.expanduser('~/repos/ctugtez-private'))
STATE = os.path.join(PRIVATE, 'members.json')
CACHE = os.path.join(PRIVATE, 'cache.json')
ITER = 600_000
# the observing server (home server, Tailscale Funnel); every person gets a token for it
API_URL = os.environ.get('CTT_API', 'https://ctt-macair.tailba04ff.ts.net/gozlem')
API_USERS = os.environ.get('CTT_API_USERS', os.path.expanduser('~/apps/gozlem/veri/uyeler.json'))
PW_KEY = os.path.join(PRIVATE, 'sifre-anahtar.pem')       # RSA private key for password-change requests
REQUESTS = os.environ.get('CTT_PW_REQUESTS', os.path.expanduser('~/apps/gozlem/veri/sifre'))
ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'      # no 0/o, 1/l/i
GROUP_TITLES = {'team': ['Team', 'Ekip'], 'admin': ['Admin', 'Yönetim']}
esc = html.escape


# ---------------------------------------------------------------- crypto
def b64(b):
    return base64.b64encode(b).decode()


def ub64(s):
    return base64.b64decode(s)


def uid(username):
    """Public id of a vault entry (members.js computes the same)."""
    return hashlib.sha256(('ctt-members:' + username.strip().lower()).encode()).hexdigest()[:24]


def norm_password(pw):
    """Forgiving input: case, spaces and dashes do not matter (members.js does the same)."""
    return re.sub(r'[\s-]', '', pw).lower()


def new_password():
    raw = ''.join(secrets.choice(ALPHABET) for _ in range(16))      # ~79 bits
    return '-'.join(raw[i:i + 4] for i in range(0, 16, 4))


def derive(password, salt, rounds=ITER):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
    return PBKDF2HMAC(hashes.SHA256(), 32, salt, rounds).derive(norm_password(password).encode())


def pw_key():
    """RSA-3072 key pair for password-change requests; made once, kept in the private folder."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import rsa
    if not os.path.exists(PW_KEY):
        k = rsa.generate_private_key(public_exponent=65537, key_size=3072)
        fd = os.open(PW_KEY, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, 'wb') as f:
            f.write(k.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    with open(PW_KEY, 'rb') as f:
        return serialization.load_pem_private_key(f.read(), None)


def pw_public():
    from cryptography.hazmat.primitives import serialization
    return b64(pw_key().public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo))


def seal(key, data, aad):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    iv = os.urandom(12)
    return {'n': b64(iv), 'c': b64(AESGCM(key).encrypt(iv, data, aad.encode()))}


class Sealer:
    """Reuses the previous ciphertext when key, data and context are unchanged."""
    def __init__(self):
        self.old = json.load(open(CACHE)) if os.path.exists(CACHE) else {}
        self.new = {}

    def __call__(self, cid, key, data, aad):
        h = hashlib.sha256(key + b'\0' + aad.encode() + b'\0' + data).hexdigest()
        hit = self.old.get(cid)
        blob = hit['b'] if hit and hit['h'] == h else seal(key, data, aad)
        self.new[cid] = {'h': h, 'b': blob}
        return blob

    def save(self):
        write_private(CACHE, self.new)


# ---------------------------------------------------------------- private state
def write_private(path, obj):
    tmp = path + '.tmp'
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, 'w') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def load_state():
    if not os.path.exists(STATE):
        sys.exit(f'members: {STATE} not found; run "members.py init" first')
    return json.load(open(STATE))


def save_state(st):
    write_private(STATE, st)


def new_group(st, name):
    st['groups'][name] = {'key': b64(os.urandom(32))}


def rotate(st, groups):
    for g in groups:
        if g in st['groups']:
            new_group(st, g)
    st['version'] += 1


def user_groups(st, user):
    return st['users'][user]['groups'] + ['u:' + user]


# ---------------------------------------------------------------- pages
def load_pages():
    pages = []
    for path in sorted(glob.glob(os.path.join(PRIVATE, 'pages', '*.html'))):
        src = open(path).read()
        m = re.match(r'\s*<!--page\s*(\{.*?\})\s*-->\s*', src, re.S)
        assert m, path + ': missing <!--page {...} --> header'
        meta = json.loads(m.group(1))
        meta['body'] = src[m.end():]
        meta.setdefault('groups', ['team'])
        meta.setdefault('scripts', [])
        meta.setdefault('embed', {})
        meta.setdefault('order', 100)
        assert re.fullmatch(r'[a-z0-9-]+', meta['slug']), path + ': slug must be a-z, 0-9, -'
        pages.append(meta)
    return sorted(pages, key=lambda p: (p['order'], p['slug']))


def members_table(st, tr):
    T = (lambda en, t: t) if tr else (lambda en, t: en)
    rows = []
    for u, rec in sorted(st['users'].items()):
        gs = ', '.join(GROUP_TITLES.get(g, [g, g])[1 if tr else 0] for g in rec['groups'])
        rows.append(f'<tr><td>{esc(u)}</td><td>{esc(rec["name"])}</td><td>{esc(gs)}</td><td>{esc(rec["created"])}</td></tr>')
    return (f'<div class="table-wrap"><table class="members-table"><thead><tr><th>{T("User name", "Kullanıcı adı")}</th>'
            f'<th>{T("Name", "Ad")}</th><th>{T("Groups", "Gruplar")}</th><th>{T("Added", "Eklendi")}</th></tr></thead>'
            f'<tbody>{"".join(rows)}</tbody></table></div>')


def export_api_users(st):
    """Token hashes for the observing server (it re-reads the file when it changes)."""
    if not os.path.isdir(os.path.dirname(API_USERS)):
        return
    users = {hashlib.sha256(rec['api'].encode()).hexdigest(): {'u': u, 'name': rec['name'], 'groups': user_groups(st, u)}
             for u, rec in st['users'].items()}
    tmp = API_USERS + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(users, f, ensure_ascii=False, indent=1)
    os.chmod(tmp, 0o640)
    os.replace(tmp, API_USERS)


def build(Page, V, bilingual, root):
    """Called by build.py: writes members/ and tr/members/ (pages + vault)."""
    if not os.path.isdir(PRIVATE):
        print('members: private folder not found, members pages left as they are')
        return
    st = load_state()
    pages = load_pages()
    sealer = Sealer()
    if any('api' not in rec for rec in st['users'].values()):
        for rec in st['users'].values():
            rec.setdefault('api', secrets.token_urlsafe(32))
        save_state(st)
    export_api_users(st)

    # vault: one sealed entry per person
    vault = {'v': st['version'], 'pk': pw_public(), 'users': {}}
    for u, rec in sorted(st['users'].items()):
        payload = {'u': u, 'name': rec['name'], 'v': st['version'], 'api': {'url': API_URL, 'token': rec['api']},
                   'groups': {g: st['groups'][g]['key'] for g in user_groups(st, u)}}
        i = uid(u)
        entry = sealer('vault:' + u, ub64(rec['kek']), json.dumps(payload, ensure_ascii=False).encode(), 'vault:' + i)
        vault['users'][i] = {'s': rec['salt'], 'i': rec['iter'], **entry}
    os.makedirs(os.path.join(root, 'members'), exist_ok=True)
    out = os.path.join(root, 'members', 'vault.json')
    open(out, 'w').write(json.dumps(vault, indent=0, sort_keys=True) + '\n')
    print('wrote', os.path.relpath(out, root))

    def key(g):
        return ub64(st['groups'][g]['key'])

    readers = lambda p: [g for g in p['groups'] if g in st['groups']]

    for lang in ('en', 'tr'):
        tr = lang == 'tr'
        i = 1 if tr else 0
        T = (lambda en, t: t) if tr else (lambda en, t: en)
        base = '/tr/members/' if tr else '/members/'

        # index: per group, the list of pages that group may read
        blobs = []
        for g in st['groups']:
            items = [{'slug': p['slug'], 'order': p['order'], 'title': p['title'][i], 'summary': p['summary'][i]}
                     for p in pages if g in p['groups']]
            if items:
                aad = f'|{lang}|{g}'
                blobs.append({'g': g, **sealer(f'index{aad}', key(g), json.dumps(items, ensure_ascii=False).encode(), aad)})
        shell(Page, V, lang, '/members/', '', blobs)

        for p in pages:
            body = bilingual(p['body'].replace('<!--members-table-->', members_table(st, tr)), tr)
            scripts = embed_files(p) + ''.join(f'\n<script>\n{open(os.path.join(PRIVATE, "js", s)).read()}\n</script>' for s in p['scripts'])
            inner = f'''<div class="wrap row page-head">
  <p class="gutter crumb"><a href="{base}">{T('Members', 'Ekip alanı')}</a></p>
  <div class="body">
    <h1 class="page-title">{esc(p['title'][i])}</h1>
    <p class="page-intro">{esc(p.get('intro', p['summary'])[i])}</p>
  </div>
</div>
<div class="wrap row">
  <div class="body tool-body">
{body}
  </div>
</div>{scripts}'''
            blobs = []
            for g in readers(p):
                aad = f'{p["slug"]}|{lang}|{g}'
                blobs.append({'g': g, **sealer(f'page:{aad}', key(g), inner.encode(), aad)})
            shell(Page, V, lang, f'/members/{p["slug"]}/', p['slug'], blobs)

    sealer.save()


def embed_files(p):
    """Page header "embed": {"name.ext": "~/path"} -> files read at build time, encrypted with the page
    and exposed to its scripts as window.ctEmbed = [{ad, tip, b64}] (in header order)."""
    out = []
    for name, src in p['embed'].items():
        assert re.fullmatch(r'[\w.-]{1,80}', name), f'{p["slug"]}: bad embed name {name!r}'
        path = os.path.expanduser(src)
        if not os.path.isfile(path):
            sys.exit(f'members: page {p["slug"]}: embedded file not found: {src}')
        data = open(path, 'rb').read()
        assert len(data) <= 5 * 1024 * 1024, f'{p["slug"]}: {name} is over 5 MB'
        out.append({'ad': name, 'tip': mimetypes.guess_type(name)[0] or 'application/octet-stream', 'b64': b64(data)})
    if not out:
        return ''
    return '\n<script>\nwindow.ctEmbed = ' + json.dumps(out).replace('</', '<\\/') + ';\n</script>'


def shell(Page, V, lang, path, slug, blobs):
    """The public page: login form, an empty slot and the encrypted content."""
    pg = Page(lang, path)
    T = pg.T
    base = '/tr/members/' if pg.tr else '/members/'
    data = json.dumps({'slug': slug, 'lang': lang, 'blobs': blobs}).replace('</', '<\\/')
    page = pg.head(T('Members — Cihan Tuğrul Tezcan', 'Ekip alanı — Cihan Tuğrul Tezcan'),
                   T('Pages for invited collaborators.', 'Davet edilen çalışma arkadaşları için sayfalar.'),
                   robots='noindex, nofollow')
    page += pg.topbar()
    page += f'''
  <main id="main" class="subpage" data-members>
    <div class="members-bar" data-members-bar hidden>
      <div class="wrap members-bar-inner">
        <a href="{base}">{T('Members', 'Ekip alanı')}</a>
        <span class="members-who"><span data-members-name></span>
          <button type="button" class="link-btn" data-members-pwbtn aria-expanded="false" aria-controls="members-pw">{T('Account', 'Hesap')}</button>
          <button type="button" class="link-btn" data-members-logout>{T('Sign out', 'Çıkış yap')}</button></span>
      </div>
    </div>

    <div class="members-pw" id="members-pw" data-members-pw hidden>
      <div class="wrap row">
        <div class="body">
          <form class="form members-form" data-members-mailform novalidate>
            <h2 class="members-pw-title">{T('E-mail', 'E-posta')}</h2>
            <p class="form-note" data-members-mailnow></p>
            <label class="field"><span>{T('E-mail address', 'E-posta adresi')}</span>
              <input class="form-input" name="adres" type="email" autocomplete="email" spellcheck="false"></label>
            <div class="members-pw-actions">
              <button class="form-btn" type="submit" data-members-mailsend>{T('Send confirmation code', 'Doğrulama kodu gönder')}</button>
              <button type="button" class="link-btn" data-members-maildel hidden>{T('Remove address', 'Adresi kaldır')}</button>
            </div>
            <div class="members-code" data-members-mailcode hidden>
              <label class="field"><span>{T('Code from the e-mail', 'E-postadaki kod')}</span>
                <input class="form-input" name="kod" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></label>
              <button type="button" class="form-btn" data-members-mailok>{T('Confirm', 'Doğrula')}</button>
            </div>
            <p class="members-msg" data-members-mailmsg role="status" hidden></p>
            <p class="form-note">{T('A confirmed address lets you e-mail yourself exported lists and plans, and protects your password: changing it then needs a code sent here, and you are told when it changes. Only you see the address.',
                                     'Doğrulanmış bir adresle dışa aktardığınız liste ve planları kendinize e-postayla gönderebilirsiniz; şifreniz de korunur: değiştirmek için buraya gelen bir kod gerekir ve değiştiğinde haber alırsınız. Adresi yalnızca siz görürsünüz.')}</p>
          </form>

          <form class="form members-form" data-members-pwform novalidate>
            <h2 class="members-pw-title">{T('Change your password', 'Şifrenizi değiştirin')}</h2>
            <input type="text" name="username" autocomplete="username" hidden>
            <label class="field"><span>{T('Current password', 'Mevcut şifre')}</span>
              <input class="form-input" name="current" type="password" autocomplete="current-password" required></label>
            <label class="field"><span>{T('New password', 'Yeni şifre')}</span>
              <input class="form-input" name="new1" type="password" autocomplete="new-password" required></label>
            <label class="field"><span>{T('New password again', 'Yeni şifre (tekrar)')}</span>
              <input class="form-input" name="new2" type="password" autocomplete="new-password" required></label>
            <p class="form-note">{T('At least 12 characters. Capitals, spaces and dashes are ignored, as when you sign in, so use a long password: four or more unrelated words, or a suggested one.',
                                     'En az 12 karakter. Girişte olduğu gibi büyük harf, boşluk ve tire dikkate alınmaz; bu yüzden uzun bir şifre seçin: birbiriyle ilgisiz dört ya da daha fazla sözcük veya önerilen şifre.')}
              <button type="button" class="link-btn" data-members-pwsuggest>{T('Suggest one', 'Şifre öner')}</button></p>
            <p class="members-pw-suggest" data-members-pwshow hidden></p>
            <label class="members-check"><input type="checkbox" name="renew" checked>
              {T('Sign out my other devices from the observing tools', 'Diğer cihazlarımı gözlem araçlarından çıkar')}</label>
            <label class="field" data-members-pwcode hidden><span>{T('Code sent to your e-mail', 'E-postanıza gelen kod')}</span>
              <input class="form-input" name="kod" inputmode="numeric" autocomplete="one-time-code" maxlength="7"></label>
            <p class="members-msg" data-members-pwmsg role="status" hidden></p>
            <div class="members-pw-actions">
              <button class="form-btn" type="submit" data-members-pwsubmit>{T('Change password', 'Şifreyi değiştir')}</button>
              <button type="button" class="link-btn" data-members-pwcancel>{T('Cancel', 'Vazgeç')}</button>
            </div>
            <p class="form-note">{T('Your browser checks the current password, and the new one never leaves it: only a key made from it goes, encrypted, to the site’s builder, which publishes it within a few minutes. Until then the old password still works.',
                                     'Tarayıcınız mevcut şifreyi doğrular; yeni şifre tarayıcıdan çıkmaz: yalnızca ondan türetilen bir anahtar şifrelenerek sitenin derleyicisine gider ve birkaç dakika içinde yayımlanır. O zamana kadar eski şifre de çalışır.')}</p>
          </form>
        </div>
      </div>
    </div>

    <div data-members-login hidden>
      <div class="wrap row page-head">
        <p class="gutter crumb"><a href="{pg.home}">{T('Home', 'Ana sayfa')}</a></p>
        <div class="body">
          <h1 class="page-title">{T('Members', 'Ekip alanı')}</h1>
          <p class="page-intro">{T('This part of the site is open only to invited collaborators. Sign in with the user name and password you were given.',
                                   'Sitenin bu bölümü yalnızca davet edilen çalışma arkadaşlarına açık. Size verilen kullanıcı adı ve şifreyle giriş yapın.')}</p>
        </div>
      </div>
      <div class="wrap row">
        <div class="body">
          <form class="form members-form" data-members-form novalidate>
            <p class="members-msg" data-members-msg role="alert" hidden></p>
            <label class="field"><span>{T('User name', 'Kullanıcı adı')}</span>
              <input class="form-input" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
            <label class="field"><span>{T('Password', 'Şifre')}</span>
              <input class="form-input" name="password" type="password" autocomplete="current-password" required></label>
            <label class="members-check"><input type="checkbox" name="remember">
              {T('Keep me signed in on this device', 'Bu cihazda oturumum açık kalsın')}</label>
            <button class="form-btn" type="submit" data-members-submit
                    data-busy="{T('Signing in…', 'Giriş yapılıyor…')}">{T('Sign in', 'Giriş yap')}</button>
            <p class="form-note">{T('Pages here are encrypted; your browser decrypts them after you sign in. Forgot your password? Ask Dr. Tezcan for a new one.',
                                     'Buradaki sayfalar şifrelidir; tarayıcınız giriş yaptıktan sonra onları çözer. Şifrenizi mi unuttunuz? Dr. Tezcan’dan yenisini isteyin.')}</p>
          </form>
        </div>
      </div>
    </div>

    <div data-members-out aria-live="polite"></div>
    <noscript><div class="wrap row"><div class="body"><p>{T('This page needs JavaScript.', 'Bu sayfa için JavaScript gerekli.')}</p></div></div></noscript>
    <script type="application/json" id="members-data">{data}</script>
  </main>
'''
    page += pg.footer(['members.js'])
    pg.write(page)


# ---------------------------------------------------------------- command line
SAMPLE_START = '''<!--page
{
  "slug": "start",
  "order": 1,
  "title": ["How this area works", "Bu alan nasıl çalışır"],
  "summary": ["What is here, who can see it, and what is coming.", "Burada neler var, kimler görebilir, sırada ne var."]
}
-->
<div class="prose">
  <p>{{Pages in this area are encrypted before they are published. Only people with an account can read them, and each
  person sees only the groups they belong to.||Bu alandaki sayfalar yayımlanmadan önce şifrelenir. Yalnızca hesabı olanlar
  okuyabilir ve herkes yalnızca üyesi olduğu grupların sayfalarını görür.}}</p>
  <p>{{Coming next:||Sırada:}}</p>
  <ul class="points">
    <li>{{Telescopes: a form for the telescopes in the network, shown on a world map.||Teleskoplar: ağdaki teleskoplar için bir form ve dünya haritası.}}</li>
    <li>{{Opportunities: transients, alerts, occultations and other time-critical targets, collected around the clock.||Fırsatlar: geçici kaynaklar, uyarılar, örtüşmeler ve diğer zamana bağlı hedefler, gece gündüz toplanır.}}</li>
    <li>{{Targets: SIMBAD, Gaia and ADS look-ups, ephemerides for the chosen site, exposure times and a night plan.||Hedefler: SIMBAD, Gaia ve ADS sorguları, seçilen yer için efemeris, poz süreleri ve gece planı.}}</li>
  </ul>
</div>
'''

SAMPLE_ADMIN = '''<!--page
{
  "slug": "admin",
  "order": 90,
  "groups": ["admin"],
  "title": ["Members and access", "Üyeler ve erişim"],
  "summary": ["Who has an account and how to manage accounts.", "Kimin hesabı var ve hesaplar nasıl yönetilir."]
}
-->
<!--members-table-->
<div class="prose">
  <p>{{Accounts are managed on the home server with <code>python3 _build/members.py</code> (add, passwd, groups, remove).
  After a change, commit and push the site.||Hesaplar ev sunucusunda <code>python3 _build/members.py</code> ile yönetilir
  (add, passwd, groups, remove). Değişiklikten sonra siteyi commit edip push edin.}}</p>
</div>
'''


def rebuild():
    subprocess.run([sys.executable, os.path.join(HERE, 'build.py')], check=True, stdout=subprocess.DEVNULL)
    print('site rebuilt; run "members.py publish" to put it online')


def set_password(rec, password):
    salt = os.urandom(16)
    rec.update(salt=b64(salt), iter=ITER, kek=b64(derive(password, salt)))


def apply_requests(st):
    """Password changes asked for from the browser (see the module notes). Returns the users changed."""
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import padding
    if not os.path.isdir(REQUESTS):
        return []
    key, done = pw_key(), []
    for path in sorted(glob.glob(os.path.join(REQUESTS, '*.istek.json'))):
        user = os.path.basename(path)[:-len('.istek.json')]
        res = {'durum': 'reddedildi', 'zaman': int(time.time())}
        try:
            with open(path) as f:
                w = json.load(f)
            r = json.loads(key.decrypt(ub64(w['sifreli']), padding.OAEP(padding.MGF1(hashes.SHA256()), hashes.SHA256(), None)))
            if not (r.get('u') == w.get('u') == user and user in st['users']):
                raise ValueError('kullanıcı uyuşmuyor')
            rec = st['users'][user]
            if not hmac.compare_digest(ub64(r['o']), ub64(rec['kek'])):
                res['neden'] = 'mevcut şifre yanlış'
                raise ValueError(res['neden'])
            salt, kek, it = ub64(r['s']), ub64(r['k']), int(r['i'])
            if len(salt) != 16 or len(kek) != 32 or not ITER <= it <= 5_000_000 or kek == ub64(rec['kek']):
                raise ValueError('geçersiz anahtar')
            rec.update(salt=b64(salt), iter=it, kek=b64(kek), pw_changed=datetime.date.today().isoformat())
            if r.get('r'):                 # sign out other devices from the observing server
                rec['api'] = secrets.token_urlsafe(32)
            res = {'durum': 'uygulandi', 'zaman': int(time.time()), 'yenilendi': bool(r.get('r'))}
            done.append(user)
        except Exception as e:             # noqa: BLE001 - every failure is reported to the person, not raised
            res.setdefault('neden', 'istek açılamadı')
            print(f'members: {user}: rejected ({e.__class__.__name__}: {e})')
        tmp = os.path.join(REQUESTS, f'.{user}.sonuc.tmp')
        with open(tmp, 'w') as f:
            json.dump(res, f)
        os.chmod(tmp, 0o600)
        res_path = os.path.join(REQUESTS, f'{user}.sonuc.json')
        if res['durum'] == 'uygulandi':    # reported only once it is published (below)
            res_path += '.bekliyor'
        os.replace(tmp, res_path)
        os.remove(path)
    return done


def show_password(user, password):
    print(f'\n  user name : {user}\n  password  : {password}\n\n  Shown only once. Send it privately.\n')


def need_user(st, user):
    if user not in st['users']:
        sys.exit(f'members: no user "{user}"')


def need_groups(st, groups):
    bad = [g for g in groups if g not in st['groups'] or g.startswith('u:')]
    if bad:
        sys.exit(f'members: unknown group(s): {", ".join(bad)}  (known: {", ".join(g for g in st["groups"] if not g.startswith("u:"))})')


def main(argv):
    import argparse
    ap = argparse.ArgumentParser(description='Manage the members area.', epilog='See the top of this file for details.')
    sub = ap.add_subparsers(dest='cmd', required=True)
    sub.add_parser('init')
    a = sub.add_parser('add'); a.add_argument('user'); a.add_argument('--name', required=True); a.add_argument('--groups', default='team')
    a = sub.add_parser('passwd'); a.add_argument('user'); a.add_argument('--rotate', action='store_true')
    a = sub.add_parser('groups'); a.add_argument('user'); a.add_argument('groups')
    a = sub.add_parser('remove'); a.add_argument('user')
    a = sub.add_parser('rotate'); a.add_argument('group', nargs='*')
    a = sub.add_parser('addgroup'); a.add_argument('group')
    sub.add_parser('list')
    sub.add_parser('publish')
    sub.add_parser('apply')
    args = ap.parse_args(argv)

    if args.cmd == 'init':
        if os.path.exists(STATE):
            sys.exit(f'members: {STATE} already exists')
        os.makedirs(os.path.join(PRIVATE, 'pages'), exist_ok=True)
        os.makedirs(os.path.join(PRIVATE, 'js'), exist_ok=True)
        os.chmod(PRIVATE, 0o700)
        st = {'version': 1, 'groups': {}, 'users': {}}
        for g in GROUP_TITLES:
            new_group(st, g)
        save_state(st)
        for name, text in (('start.html', SAMPLE_START), ('admin.html', SAMPLE_ADMIN)):
            p = os.path.join(PRIVATE, 'pages', name)
            if not os.path.exists(p):
                open(p, 'w').write(text)
        print(f'members: created {PRIVATE}')
        return

    if args.cmd == 'apply':
        st = load_state()
        done = apply_requests(st)
        if done:
            save_state(st)
            subprocess.run(['git', '-C', PRIVATE, 'commit', '-q', '-m', 'Password changed: ' + ', '.join(done), 'members.json'], check=False)
            rebuild()
        waiting = glob.glob(os.path.join(REQUESTS, '*.sonuc.json.bekliyor'))
        if waiting:                        # also retries an earlier run whose publish failed
            main(['publish'])
            for p in waiting:
                os.replace(p, p[:-len('.bekliyor')])
        if done:
            print('members: password changed for', ', '.join(done))
        return

    if args.cmd == 'publish':
        repo = os.path.dirname(HERE)
        git = lambda *a, **k: subprocess.run(['git', '-C', repo, *a], **k)
        git('add', 'members', 'tr/members', check=True)
        if git('diff', '--cached', '--quiet').returncode == 0:
            print('members: nothing to publish')
            return
        git('commit', '-q', '-m', 'Update members area', check=True)
        git('push', '-q', check=True)
        print('published; GitHub Pages updates in about a minute')
        return

    st = load_state()
    if args.cmd == 'list':
        for u, rec in sorted(st['users'].items()):
            print(f'{u:16} {rec["name"]:28} {",".join(rec["groups"]):16} {rec["created"]}')
        print(f'groups: {", ".join(g for g in st["groups"] if not g.startswith("u:"))}   version {st["version"]}')
        return

    if args.cmd == 'add':
        user = args.user.strip().lower()
        if not re.fullmatch(r'[a-z0-9._-]{2,32}', user):
            sys.exit('members: user name: 2-32 characters, a-z 0-9 . _ -')
        if user in st['users']:
            sys.exit(f'members: "{user}" already exists')
        groups = [g.strip() for g in args.groups.split(',') if g.strip()]
        need_groups(st, groups)
        password = new_password()
        rec = {'name': args.name.strip(), 'groups': groups, 'created': datetime.date.today().isoformat(),
               'api': secrets.token_urlsafe(32)}
        set_password(rec, password)
        st['users'][user] = rec
        new_group(st, 'u:' + user)
        save_state(st)
        rebuild()
        show_password(user, password)

    elif args.cmd == 'passwd':
        need_user(st, args.user)
        password = new_password()
        set_password(st['users'][args.user], password)
        if args.rotate:            # the old password may be known to someone else
            # not the personal group: its key encrypts the person's own data (journal); a new key would lock it
            rotate(st, st['users'][args.user]['groups'])
            st['users'][args.user]['api'] = secrets.token_urlsafe(32)
        save_state(st)
        rebuild()
        show_password(args.user, password)

    elif args.cmd == 'groups':
        need_user(st, args.user)
        groups = [g.strip() for g in args.groups.split(',') if g.strip()]
        need_groups(st, groups)
        dropped = set(st['users'][args.user]['groups']) - set(groups)
        st['users'][args.user]['groups'] = groups
        if dropped:
            rotate(st, sorted(dropped))
        save_state(st)
        rebuild()
        print(f'{args.user}: {", ".join(groups)}' + (f'  (new keys for {", ".join(sorted(dropped))})' if dropped else ''))

    elif args.cmd == 'remove':
        need_user(st, args.user)
        groups = st['users'].pop(args.user)['groups']
        st['groups'].pop('u:' + args.user, None)
        rotate(st, groups)
        save_state(st)
        rebuild()
        print(f'removed {args.user}; new keys for {", ".join(groups) or "no groups"}')

    elif args.cmd == 'rotate':
        groups = args.group or [g for g in st['groups'] if not g.startswith('u:')]
        need_groups(st, [g for g in groups if not g.startswith('u:')])
        rotate(st, groups)
        save_state(st)
        rebuild()
        print('new keys for ' + ', '.join(groups))

    elif args.cmd == 'addgroup':
        g = args.group.strip().lower()
        if not re.fullmatch(r'[a-z0-9-]{2,24}', g) or g in st['groups']:
            sys.exit('members: group name must be new and a-z 0-9 -')
        new_group(st, g)
        save_state(st)
        print(f'group "{g}" added; use it in a page\'s "groups" and with "members.py groups USER ..."')


if __name__ == '__main__':
    main(sys.argv[1:])
