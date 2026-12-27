# Poker Night online
Two things for the game, on Cloudflare's free plan: the dealer for tables with friends (`Table`), and each player's online save (`Save`).

- Cloudflare builds this from `wrangler.jsonc` in the repository's top folder on every push to main. Its address goes in `src/config.js`.
- `src/engine.js`, `hands.js` and `brain.js` are copies of the game's own, written by `node tools/build.js`.
- A save is found by its 16-letter code, which is never stored: only its hash names the object.
- Try it locally: `cd server && npm install`, then from the top folder `server/node_modules/.bin/wrangler dev --port 8787 --var ALLOW:http://localhost:8123`.
