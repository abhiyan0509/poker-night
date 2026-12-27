const { chromium } = require('/opt/node-tools/node_modules/playwright'), path = require('path');
(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  const spade = 'M50 4c20 21 44 34 44 56 0 12-9 20-20 20-8 0-15-4-19-11 1 12 5 20 12 26H33c7-6 11-14 12-26-4 7-11 11-19 11C15 80 6 72 6 60 6 38 30 25 50 4z';
  for (const [n, s, k] of [['icon-512', 512, 1], ['icon-192', 192, 1], ['icon-180', 180, 1], ['icon-mask', 512, 0.8]]) {
    await p.setViewportSize({ width: s, height: s });
    await p.setContent(`<body style="margin:0"><svg width="${s}" height="${s}" viewBox="0 0 100 100" style="display:block"><defs><radialGradient id="g" cy=".35"><stop stop-color="#16805b"/><stop offset="1" stop-color="#0a4434"/></radialGradient></defs><rect width="100" height="100" fill="url(#g)"/><g transform="translate(50 50) scale(${k}) translate(-50 -50)"><g transform="rotate(-13 40 80)"><rect x="17" y="17" width="46" height="65" rx="5" fill="#082f25" opacity=".5" transform="translate(1 2)"/><rect x="17" y="17" width="46" height="65" rx="5" fill="#c4332c"/><rect x="20.500" y="20.500" width="39" height="58" rx="3" fill="none" stroke="#f6d9a8" stroke-width="1.500"/></g><g transform="rotate(9 50 90)"><rect x="33" y="17" width="48" height="67" rx="5" fill="#082f25" opacity=".5" transform="translate(1 2)"/><rect x="33" y="17" width="48" height="67" rx="5" fill="#fffaf0"/><path transform="translate(38 31) scale(.38)" d="${spade}" fill="#1d1a20"/></g></g></svg>`);
    await p.screenshot({ path: path.join(__dirname, '../src', n + '.png') });
  }
  await b.close();
})();
