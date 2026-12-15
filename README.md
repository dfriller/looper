# Looper

Phrase einspielen, die App erkennt den gemeinten Loop.

- `index.html`: fertige App (GitHub Pages)
- `src/loop.js`: Loop-Erkennung, `src/chords.js`: Akkord-Erkennung (Extra, per Schalter), `src/fx.js`: Sound-Effekte, `src/app.html`: UI-Vorlage
- `tests/`: synthetische Tests (`node tests/test.js`, `node tests/chords.js`)

Build: `python3 build.py` (setzt `src/app.html`, `src/loop.js`, `src/chords.js`, `src/fx.js` zu `index.html` zusammen)
