# Poker Night
No-Limit Texas Hold'em against computer players, with a coach. Plain web page, no libraries, works offline.

- `src/engine.js` rules, shuffle, hand ranking. `src/brain.js` computer players and coach (they only receive `Poker.viewFor`).
- `src/review.js` mistake costs, habits, opponent reads, practice questions, tournament rules, checking of saved data.
- `src/lessons.js` the guided lessons and their question makers. Hand replay is `begin`, `note` and `rebuild` in `src/review.js`.
- `src/spots.js` the famous situations. Daily challenge, skill rating and opponents that adapt are in `src/review.js`.
- `src/app.js` screen, saving. `src/art.js` drawings. `src/sw.js` offline copy.
- `node tools/build.js` makes `dist/web` (upload this) and `dist/Poker Night.html` (one file, open by double-click).
- `server/` is the online dealer for tables with friends and the online save of each player's progress (see its README). Cloudflare builds it from `wrangler.jsonc` on every push to main. Its address is in `src/config.js`; empty turns both off. `node --test tests/server.test.mjs` checks it, and the browser tests `friends`, `bots`, `voice` and `online` run when it is started locally.
- `docs/` is the live website (GitHub Pages): after a build, replace it with `dist/web` and keep `.nojekyll`.
- `node --test tests/engine.test.js tests/review.test.js` checks the rules. `node tests/browser.test.js` plays the built game in a browser.

Credits: court card figures by Byron Knoll (public domain). Card and chip sounds from Casino Audio by Kenney (CC0). Fonts: Marcellus, Libre Caslon Text, Figtree (SIL Open Font License).
