# ctugtez.github.io

Personal website of Cihan Tuğrul Tezcan: https://ctugtez.github.io (English) and https://ctugtez.github.io/tr/ (Turkish).

## Editing

All pages except `gizlilik/` are generated. Do not edit the HTML by hand; edit the sources in `_build/` and run:

```sh
python3 _build/build.py
```

- `_build/build.py`: page templates; English and Turkish text side by side as `T('English', 'Türkçe')`.
- `_build/pubs.json`: publications (title, link, year, venue / venue_tr, summary / summary_tr, topics).
  `topics` must be values listed in `FILTERS` in `build.py`.
- `_build/tools/*.html`: one file per tool (see below).

Output: `index.html`, `tools/`, `tools/<slug>/`, and the same under `tr/`.

After changing CSS or JS, bump `V` in `build.py` so browsers fetch the new files.
The `_build` folder is not published by GitHub Pages (folders starting with `_` are skipped).

## Adding a tool

Create `_build/tools/<slug>.html`:

```html
<!--tool
{
  "slug": "my-tool",
  "order": 20,
  "title": ["English title", "Türkçe başlık"],
  "summary": ["One line for the list.", "Liste için tek satır."],
  "intro": ["Longer intro shown on the tool page (optional).", "Araç sayfasındaki giriş (isteğe bağlı)."],
  "scripts": ["my-tool.js"],
  "ionicons": false
}
-->
<section data-my-tool>
  <label>{{Value||Değer}} <input class="form-input"></label>
</section>
```

Write bilingual text inside the markup as `{{English||Türkçe}}`. Put the script in `assets/js/`; it can read
`document.documentElement.lang` to pick its language. Run the build: the tool gets `/tools/<slug>/` and `/tr/tools/<slug>/`,
and appears in the Tools lists on the main page and on `/tools/`.

Other files: `assets/css/site.css`, `assets/js/` (`script.js` filters/form/language, `statistics.js` for the
statistics tool), `gizlilik/` (privacy policy).

Originally started from the vCard template by codewithsadee (see `LICENSE`); the current design is a custom rewrite.

`LICENSE` (MIT) covers only that original template code. The texts, tools and other original content are
© 2026 Cihan Tuğrul Tezcan and licensed under CC BY-NC 4.0 (see `LICENSE-CONTENT.md` and
https://ctugtez.github.io/gizlilik/#citation).

## Members area

`/members/` holds pages only invited people can read. GitHub Pages cannot check passwords, so
`_build/members.py` encrypts the pages (AES-256-GCM, one key per group) and `assets/js/members.js`
decrypts them in the browser after sign-in (PBKDF2-SHA256 from the password opens the person's
entry in `members/vault.json`). Plain sources, keys and the list of people live outside this repo
in a private folder (`~/repos/ctugtez-private`, or `CTT_PRIVATE`); without it, `build.py` leaves
the members pages untouched.

```sh
python3 _build/members.py add USER --name "Full Name" [--groups team,admin]   # prints the password once
python3 _build/members.py remove USER          # also gives the groups new keys
python3 _build/members.py publish              # commit and push members/
```

Pages are `pages/<slug>.html` in the private folder with a `<!--page {json}-->` header
(`slug`, `order`, `title`, `summary`, optional `groups`, `scripts`). See the top of `members.py`.

