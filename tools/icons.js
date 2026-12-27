const { chromium } = require('/opt/node-tools/node_modules/playwright'), path = require('path');
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const spade = 'M50 4c20 21 44 34 44 56 0 12-9 20-20 20-8 0-15-4-19-11 1 12 5 20 12 26H33c7-6 11-14 12-26-4 7-11 11-19 11C15 80 6 72 6 60 6 38 30 25 50 4z';
  for (const [n, s, k] of [['icon-512', 512, 1], ['icon-192', 192, 1], ['icon-180', 180, 1], ['icon-mask', 512, 0.8]]) {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<body style="margin:0"><svg width="${s}" height="${s}" viewBox="0 0 100 100" style="display:block"><defs><radialGradient id="g" cx=".5" cy=".32" r=".8"><stop stop-color="#1d6b52"/><stop offset="1" stop-color="#06211a"/></radialGradient><linearGradient id="m" x2=".5" y2="1"><stop stop-color="#f6ead0"/><stop offset=".55" stop-color="#c4a873"/><stop offset="1" stop-color="#e6d5b3"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><g transform="translate(50 50) scale(${k}) translate(-50 -50)"><circle cx="50" cy="50" r="37" fill="none" stroke="url(#m)" stroke-width="1.200"/><path transform="translate(26 25) scale(.48)" d="${spade}" fill="url(#m)"/></g></svg>`);
    await p.screenshot({ path: path.join(__dirname, '../src', n + '.png') });
  }
  await b.close();
})();
