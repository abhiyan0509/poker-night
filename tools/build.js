// Makes dist/web (the website) and dist/Poker Night.html (one file that opens by double-click).
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..'), src = path.join(root, 'src'), web = path.join(root, 'dist/web');
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true }); fs.cpSync(src, web, { recursive: true });
for (const f of ['engine.js', 'hands.js', 'brain.js']) fs.copyFileSync(path.join(src, f), path.join(root, 'server/src', f)); // the online dealer plays by the same rules
const files = fs.readdirSync(web, { recursive: true }).map(String).filter(f => fs.statSync(path.join(web, f)).isFile() && f !== 'sw.js' && !f.endsWith('.txt')).sort();
const hash = crypto.createHash('sha256'); files.forEach(f => hash.update(f).update(fs.readFileSync(path.join(web, f)))); hash.update(fs.readFileSync(path.join(src, 'sw.js')));
const sw = fs.readFileSync(path.join(src, 'sw.js'), 'utf8').replace('__HASH__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(['./', ...files.filter(f => f !== 'index.html')]));
fs.writeFileSync(path.join(web, 'sw.js'), sw);
const read = f => fs.readFileSync(path.join(src, f), 'utf8');
const mime = { woff2: 'font/woff2', webp: 'image/webp' };
const css = read('style.css').replace(/url\(((?:fonts|img)\/[^)]+)\)/g, (_, f) => `url(data:${mime[f.split('.').pop()]};base64,${fs.readFileSync(path.join(src, f)).toString('base64')})`);
let html = read('index.html').replace(/<!--web-->[\s\S]*?<!--\/web-->/, () => '').replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`).replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>${read(f)}</script>`);
fs.writeFileSync(path.join(root, 'dist/Poker Night.html'), html);
console.log(files.length, 'files', (fs.statSync(path.join(root, 'dist/Poker Night.html')).size / 1024 | 0) + ' KB single file');
