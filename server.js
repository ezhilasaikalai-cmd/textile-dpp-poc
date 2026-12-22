import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Store, DppError } from './lib/store.js';
import { BY_ID, publicDictionary } from './lib/dictionary.js';
import { identify, filterFields } from './lib/access.js';
import { qrSvg } from './lib/qr.js';

const STATIC = { '/app.js': 'text/javascript', '/passport.js': 'text/javascript', '/ui.js': 'text/javascript', '/styles.css': 'text/css', '/images/t-shirt.svg': 'image/svg+xml', '/images/jeans.svg': 'image/svg+xml', '/images/rain-jacket.svg': 'image/svg+xml' };
const IMAGE_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const publicDir = new URL('./public/', import.meta.url);

export function buildPassport(store, who, gtin, lot, serial) {
  const official = who.role === 'operator' || who.role === 'authority';
  // Drafts exist only for the operator, so every other role gets a plain 404.
  if (who.role !== 'operator' && !store.isPublished(gtin, lot)) throw new DppError(404, 'No published passport for this identifier');
  const resolved = store.resolve(gtin, lot, serial);
  const { fields, withheld } = filterFields(resolved, BY_ID, who.role);
  const out = { gtin, lot, serial, role: who.role, level: serial ? 'item' : lot ? 'batch' : 'model', fields, withheld };
  if (!lot) return { ...out, batches: store.batchesOf(gtin).filter((b) => who.role === 'operator' || store.isPublished(gtin, b.lot)).map((b) => b.lot) };
  const b = store.batch(gtin, lot);
  return { ...out, status: b.status, version: b.version, registry: store.registryEntry(gtin, lot) ?? null,
    ...(official && { events: b.events, audit: store.auditFor(gtin, lot), items: store.itemsOf(gtin, lot).map((i) => i.serial) }) };
}

export const overview = (store) => Object.values(store.db.models).map((model) => ({
    gtin: model.gtin, productName: model.fields.productName, image: model.fields.productImage, category: model.fields.pefcrCategory,
    batches: store.batchesOf(model.gtin).map((b) => {
      const { errors, warnings, needed, filled } = store.validation(b.gtin, b.lot), reg = store.registryEntry(b.gtin, b.lot);
      return { lot: b.lot, serials: store.itemsOf(b.gtin, b.lot).map((i) => i.serial), status: b.status, version: b.version, registeredVersion: reg?.version ?? null, errors, warnings, needed, filled };
    }),
  }));

// Terms with a clear GS1 Web Vocabulary match use it. The rest use a placeholder
// namespace until the Commission publishes a dictionary (study section 8).
export function toJsonLd(p, base) {
  const path = `/01/${p.gtin}${p.lot ? `/10/${p.lot}` : ''}${p.serial ? `/21/${p.serial}` : ''}`;
  const { modelId, batchId, upi, ...rest } = p.fields;
  return {
    '@context': { dpp: 'https://example.org/textile-dpp#', gs1: 'https://ref.gs1.org/voc/', gtin: 'gs1:gtin', lot: 'gs1:hasBatchLotNumber', serial: 'gs1:hasSerialNumber', '@vocab': 'https://example.org/textile-dpp#' },
    '@id': base + path, '@type': 'dpp:TextileProductPassport',
    gtin: p.gtin, ...(p.lot && { lot: p.lot }), ...(p.serial && { serial: p.serial }), passportLevel: p.level,
    ...(p.status && { status: p.status, version: p.version }),
    ...Object.fromEntries(Object.entries(rest).map(([k, x]) => [k, { value: BY_ID[k].type === 'image' ? base + x.value : x.value, ...(BY_ID[k].unit && { unit: BY_ID[k].unit }), granularity: x.level }])),
    withheld: p.withheld.map(({ id, access }) => ({ dataPoint: id, access })),
  };
}

async function readBody(req, limit, message) {
  let size = 0; const chunks = [];
  for await (const c of req) { size += c.length; if (size <= limit) chunks.push(c); }
  if (size > limit) throw new DppError(413, message);
  return Buffer.concat(chunks);
}
async function readJson(req) {
  const body = await readBody(req, 1e6, 'Request too large');
  try { return JSON.parse(body.toString('utf8')) ?? {}; } catch { throw new DppError(400, 'Invalid JSON'); }
}

export function createApp(store, baseUrl) {
  const route = async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const base = baseUrl ?? `http://${req.headers.host}`;
    const send = (status, body, type = 'application/json') => {
      res.writeHead(status, {
        'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', Vary: 'Accept, Authorization', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      });
      res.end(type.endsWith('json') ? JSON.stringify(body, null, 2) : body);
    };
    const file = async (name, type) => send(200, await readFile(fileURLToPath(new URL(name, publicDir))), type);
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { throw new DppError(400, 'Invalid address'); }

    if (req.method === 'GET') {
      if (path === '/') return file('index.html', 'text/html');
      if (STATIC[path]) return file(path.slice(1), STATIC[path]);
      const upload = path.match(/^\/images\/([a-f0-9-]{36}\.(png|jpg|webp))$/), bytes = upload && store.image(upload[1]);
      if (bytes) return send(200, bytes, IMAGE_TYPES[upload[2]]);
    }
    const who = identify(req.headers.authorization);
    if (!who) throw new DppError(401, 'Unknown access token');
    const need = (...roles) => { if (!roles.includes(who.role)) throw new DppError(403, 'Your role cannot do this'); };

    // GS1 Digital Link resolver: the address held by the QR code on the garment.
    const link = path.match(/^\/01\/(\d{13})(?:\/10\/([^/]+)(?:\/21\/([^/]+))?)?$/);
    if (link && req.method === 'GET') {
      if (!/application\/(ld\+)?json/.test(req.headers.accept ?? '')) return file('passport.html', 'text/html');
      return send(200, toJsonLd(buildPassport(store, who, link[1], link[2], link[3]), base), 'application/ld+json');
    }

    const at = (method, pattern) => (req.method === method ? path.match(pattern) : null);
    let m;
    if (at('GET', /^\/api\/dictionary$/)) return send(200, publicDictionary());
    if ((m = at('GET', /^\/api\/passports\/(\d{13})(?:\/([^/]+)(?:\/([^/]+))?)?$/))) return send(200, buildPassport(store, who, m[1], m[2], m[3]));
    if ((m = at('GET', /^\/api\/qr\/(\d{13})\/([^/]+)(?:\/([^/]+))?$/))) {
      if (who.role !== 'operator' && !store.isPublished(m[1], m[2])) throw new DppError(404, 'No published passport for this identifier');
      store.resolve(m[1], m[2], m[3]);
      return send(200, qrSvg(`${base}/01/${m[1]}/10/${m[2]}${m[3] ? `/21/${m[3]}` : ''}`), 'image/svg+xml');
    }
    if (at('GET', /^\/api\/overview$/)) {
      need('operator');
      return send(200, overview(store));
    }
    if ((m = at('GET', /^\/api\/validation\/(\d{13})\/([^/]+)$/))) { need('operator', 'authority'); if (who.role === 'authority' && !store.isPublished(m[1], m[2])) throw new DppError(404, 'No published passport for this identifier'); return send(200, store.validation(m[1], m[2])); }
    if (at('GET', /^\/api\/registry$/)) { need('operator', 'authority'); return send(200, Object.values(store.db.registry).map((r) => ({ ...r, status: store.batch(r.gtin, r.lot).status }))); }

    if (at('POST', /^\/api\/models$/)) { need('operator'); const b = await readJson(req); store.createModel(b.gtin, b.productName, who.name); return send(201, { ok: true }); }
    if ((m = at('PATCH', /^\/api\/models\/(\d{13})$/))) { need('operator'); store.updateFields(m[1], null, await readJson(req), who.name); return send(200, { ok: true }); }
    if ((m = at('PUT', /^\/api\/models\/(\d{13})\/image$/))) { need('operator'); store.setImage(m[1], await readBody(req, 2e6, 'The image must be smaller than 2 MB'), who.name); return send(200, { ok: true }); }
    if ((m = at('POST', /^\/api\/models\/(\d{13})\/batches$/))) { need('operator'); store.createBatch(m[1], (await readJson(req)).lot, who.name); return send(201, { ok: true }); }
    if ((m = at('PATCH', /^\/api\/batches\/(\d{13})\/([^/]+)$/))) { need('operator'); store.updateFields(m[1], m[2], await readJson(req), who.name); return send(200, { ok: true }); }
    if ((m = at('POST', /^\/api\/batches\/(\d{13})\/([^/]+)\/register$/))) { need('operator'); return send(200, store.register(m[1], m[2], who.name)); }
    if ((m = at('POST', /^\/api\/batches\/(\d{13})\/([^/]+)\/items$/))) { need('operator'); store.addItem(m[1], m[2], (await readJson(req)).serial, who.name); return send(201, { ok: true }); }
    if ((m = at('POST', /^\/api\/batches\/(\d{13})\/([^/]+)\/events$/))) { need('authority'); store.addEvent(m[1], m[2], await readJson(req), who.name); return send(201, { ok: true }); }
    if (at('POST', /^\/api\/customs-check$/)) { need('authority'); return send(200, store.customsCheck((await readJson(req)).lines)); }
    throw new DppError(404, 'Not found');
  };
  return createServer((req, res) => route(req, res).catch((e) => {
    const known = e instanceof DppError;
    if (!known) console.error(e);
    if (!res.headersSent) res.writeHead(known ? e.status : 500, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: known ? e.message : 'Something went wrong on the server' }));
  }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT ?? 4173), host = process.env.HOST ?? '127.0.0.1';
  createApp(new Store(new URL('./data/db.json', import.meta.url)), process.env.PUBLIC_BASE_URL?.replace(/\/$/, ''))
    .listen(port, host, () => console.log(`Textile DPP POC: http://localhost:${port}`));
}
