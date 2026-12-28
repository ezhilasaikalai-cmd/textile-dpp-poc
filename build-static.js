// Writes a read-only copy of the demo for static hosting such as GitHub Pages.
// Every role's view is prepared here with the same access filter as the server.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { Store } from './lib/store.js';
import { publicDictionary } from './lib/dictionary.js';
import { qrMatrix } from './lib/qr.js';
import { buildPassport, overview, toJsonLd } from './server.js';

const root = dirname(fileURLToPath(import.meta.url));
const ROLES = ['public', 'legitimate', 'authority'];
const SUMMARY = 'Mobile-first Digital Product Passport for textile apparel, based on the JRC study on DPP content under ESPR. Fictional data.';

function qrPng(text, scale = 16) {
  const m = qrMatrix(text), n = (m.length + 8) * scale, rows = Buffer.alloc((n + 1) * n, 255);
  for (let y = 0; y < n; y++) {
    rows[y * (n + 1)] = 0;
    for (let x = 0; x < n; x++) if (m[Math.floor(y / scale) - 4]?.[Math.floor(x / scale) - 4]) rows[y * (n + 1) + 1 + x] = 0;
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(n, 0); head.writeUInt32BE(n, 4); head[8] = 8; // 8-bit greyscale
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

export function build(out, siteUrl, store = new Store()) { // a new store is in memory, so it always holds the demo data
  const site = siteUrl.replace(/\/$/, ''), base = new URL(site).pathname.replace(/\/$/, '');
  const write = (path, data) => { const file = join(out, path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, data); };
  const json = (path, data) => write(path, JSON.stringify(data));
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const page = (source, path, title) => write(path, readFileSync(join(root, 'public', source), 'utf8')
    .replace(/(href|src)="\//g, `$1="${base}/`)
    .replace(/<title>.*<\/title>/, () => `<title>${esc(title)}</title>
  <meta name="dpp-base" content="${base}">
  <meta name="description" content="${SUMMARY}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${SUMMARY}">
  <meta property="og:url" content="${site}/${esc(path.replace(/index\.html$/, ''))}">
  <meta property="og:image" content="${site}/preview.png">
  <meta name="twitter:card" content="summary_large_image">`));

  rmSync(out, { recursive: true, force: true });
  for (const f of ['app.js', 'passport.js', 'ui.js', 'styles.css', 'images']) cpSync(join(root, 'public', f), join(out, f), { recursive: true });
  if (existsSync(join(root, 'preview.png'))) cpSync(join(root, 'preview.png'), join(out, 'preview.png'));
  write('.nojekyll', '');
  page('index.html', 'index.html', 'Textile Digital Product Passport demo');
  json('data/public/dictionary.json', publicDictionary());
  json('data/operator/overview.json', overview(store));

  const publish = (...ids) => {
    const [gtin, lot, serial] = ids, address = `01/${gtin}${lot ? `/10/${lot}` : ''}${serial ? `/21/${serial}` : ''}`;
    for (const role of ROLES) {
      const p = buildPassport(store, { role }, gtin, lot, serial);
      json(`data/${role}/passports/${ids.join('/')}.json`, p);
      write(`data/${role}/jsonld/${ids.join('/')}.jsonld`, JSON.stringify(toJsonLd(p, site), null, 2));
    }
    page('passport.html', `${address}/index.html`, `${store.resolve(gtin).productName.value} | Digital Product Passport`);
    write(`qr/${ids.join('-')}.png`, qrPng(`${site}/${address}/`));
  };
  for (const { gtin, lot } of Object.values(store.db.registry)) {
    publish(gtin);
    publish(gtin, lot);
    for (const { serial } of store.itemsOf(gtin, lot)) publish(gtin, lot, serial);
  }
  write('404.html', `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Page not found</title><link rel="stylesheet" href="${base}/styles.css"></head>
<body><main><h1>Page not found</h1><p>There is no published passport at this address.</p><p><a class="button" href="${base}/">See all passports</a></p></main></body></html>`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const site = process.env.SITE_URL ?? 'https://ezhilasaikalai-cmd.github.io/textile-dpp-poc';
  build(join(root, 'docs'), site);
  console.log(`Read-only site for ${site} written to docs/`);
}
