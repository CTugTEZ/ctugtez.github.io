# ctugtez.github.io

Personal website of Cihan Tuğrul Tezcan: https://ctugtez.github.io (English) and https://ctugtez.github.io/tr/ (Turkish).

## Editing

`index.html` and `tr/index.html` are generated. Do not edit them by hand; edit the sources in `_build/` and run:

```sh
python3 _build/build.py
```

- `_build/build.py`: page template; English and Turkish text side by side as `T('English', 'Türkçe')`.
- `_build/pubs.json`: publications (title, link, year, venue, English summary, categories separated by `|`).
  Turkish summaries are in `PUB_TR` in `build.py`, in the same order.
- `_build/tools_block.html`: markup of the Tools demos.

After changing CSS or JS, bump `V` in `build.py` so browsers fetch the new files.
The `_build` folder is not published by GitHub Pages (folders starting with `_` are skipped).

Other files: `assets/css/site.css`, `assets/js/` (`script.js` filters/form/language, `statistics.js` and `tools.js` for the
home-server demos), `gizlilik/` (privacy policy).

Originally started from the vCard template by codewithsadee (see `LICENSE`); the current design is a custom rewrite.
