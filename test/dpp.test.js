import test from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../lib/store.js';
import { DEMO } from '../lib/seed.js';
import { FIELDS, BY_ID } from '../lib/dictionary.js';
import { formatError } from '../lib/validate.js';
import { createApp } from '../server.js';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../build-static.js';
import { qrMatrix, rsDivisor, rsRemainder } from '../lib/qr.js';

const TEE = [DEMO.tee, 'PT26-0418'], JEANS = [DEMO.jeans, 'TR26-1107'], DRAFT = ['9521000003033', 'DRAFT-1'];

// An incomplete passport with deliberate errors. It exists only in the tests.
function withDraft(s = new Store()) {
  s.createModel(DRAFT[0], 'Incomplete draft', 'x');
  s.updateFields(DRAFT[0], null, { fibreComposition: [{ part: 'Shell', fibre: 'Polyester', percent: 97 }], recycledContent: 50, recycledRoute: 'self-declaration', recycledAmount: 0.15, warrantyMonths: 24 }, 'x');
  s.createBatch(...DRAFT, 'x');
  s.updateFields(...DRAFT, { manufacturerInEu: false, weightExclTrims: 0.42 }, 'x');
  return s;
}

async function api(t, store = new Store()) {
  const server = createApp(store).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  t.after(() => { server.closeAllConnections(); server.close(); });
  return async (path, { role, method = 'GET', body, accept } = {}) => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, body: Buffer.isBuffer(body) ? body : body && JSON.stringify(body), headers: { ...(role && { Authorization: `Bearer demo-${role}` }), ...(accept && { Accept: accept }) } });
    const text = await res.text();
    return { status: res.status, text, type: res.headers.get('content-type'), json: () => JSON.parse(text) };
  };
}

test('dictionary ids are unique and access levels known', () => {
  assert.equal(new Set(FIELDS.map((f) => f.id)).size, FIELDS.length);
  for (const f of FIELDS) assert.ok(['public', 'legitimate', 'authority', 'dual'].includes(f.access), f.id);
});

test('recommendations match Tables 13 and 14 for the sensitive fields', () => {
  const expected = { manufacturerContact: ['batch', 'authority'], facilityId: ['batch', 'public'], fibreComposition: ['model', 'public'], soc: ['batch', 'public'], weightExclTrims: ['batch', 'dual'], recycledAmount: ['model', 'dual'], recycledCertificate: ['batch', 'authority'], recycledOrigin: ['batch', 'public'], recyclabilityCertificate: ['model', 'authority'], organicAmount: ['model', 'dual'], pcfAbsolute: ['model', 'dual'], footprintParameters: ['model', 'dual'], weight: ['model', 'public'], footprintDeclaration: ['model', 'authority'] };
  for (const [id, [level, access]] of Object.entries(expected)) assert.deepEqual([BY_ID[id].level, BY_ID[id].access], [level, access], id);
  const col = Object.fromEntries(BY_ID.soc.columns.map((c) => [c.id, c.access ?? 'public']));
  assert.deepEqual(col, { name: 'public', ec: 'public', cas: 'public', location: 'legitimate', concentration: 'public', safeUse: 'public', eol: 'legitimate' });
});

test('identifier check digits', () => {
  assert.equal(formatError({ type: 'gtin' }, '4006381333931'), null);
  assert.ok(formatError({ type: 'gtin' }, '4006381333932'));
  assert.equal(formatError({ type: 'cas' }, '7732-18-5'), null);
  assert.ok(formatError({ type: 'cas' }, '7732-18-4'));
  assert.equal(formatError({ type: 'ec' }, '231-791-2'), null);
  assert.ok(formatError({ type: 'ec' }, '231-791-3'));
  assert.ok(formatError({ type: 'uri' }, 'javascript:alert(1)'));
  assert.ok(formatError({ type: 'date' }, '2026-02-31'));
});

test('complete batches register, the draft does not', () => {
  const s = withDraft();
  assert.equal(s.validation(...TEE).errors, 0);
  assert.equal(s.validation(...JEANS).errors, 0);
  const r = s.validation(...DRAFT);
  assert.ok(r.issues.some((i) => i.field === 'fibreComposition' && /97 %/.test(i.message)));
  assert.ok(r.issues.some((i) => i.field === 'recycledContent' && /35\.7 %/.test(i.message)));
  assert.ok(r.issues.some((i) => i.field === 'warrantyMonths'));
  assert.ok(r.issues.some((i) => i.field === 'soc' && /Missing/.test(i.message)));
  assert.ok(r.issues.some((i) => i.field === 'importerName'));
  assert.throws(() => s.register(...DRAFT, 'x'), /Not registered/);
});

test('the verification route decides which compliance fields are needed', () => {
  const s = new Store();
  s.updateFields(DEMO.jeans, null, { robustnessRoute: 'self-declaration' }, 'x');
  const missing = s.validation(...JEANS).issues.map((i) => i.field);
  for (const id of ['visualInspection', 'spirality', 'dimensionalChange', 'robustnessDeclaration']) assert.ok(missing.includes(id), id);
  assert.ok(!missing.includes('robustnessCertificate'));
});

test('granularity: coarse storage is refused, finer overrides are inherited', () => {
  const s = new Store();
  assert.throws(() => s.updateFields(DEMO.tee, null, { soc: [] }, 'x'), /batch level/);
  assert.throws(() => s.updateFields(DEMO.tee, null, { ecoScore: 'A+' }, 'x'), /not an editable data point/);
  s.updateFields(DEMO.tee, null, { spirality: 1 }, 'x');
  s.updateFields(...TEE, { spirality: null, robustnessScore: 7.9 }, 'x');
  assert.ok(s.validation(...TEE).issues.some((i) => i.field === 'spirality' && /batch level is the minimum/.test(i.message)));
  assert.deepEqual(s.resolve(...TEE).robustnessScore, { value: 7.9, level: 'batch' });
  assert.equal(s.resolve(DEMO.tee).robustnessScore.value, 7.2);
});

test('voluntary entries cannot carry sustainability claims', () => {
  const s = new Store();
  s.updateFields(...TEE, { commercialEntries: [{ label: 'Claim', value: 'Climate positive' }] }, 'x');
  assert.ok(s.validation(...TEE).issues.some((i) => i.field === 'commercialEntries' && i.severity === 'error'));
});

test('restricted values never leave the server for roles that may not see them', async (t) => {
  const call = await api(t);
  const jeans = `/api/passports/${JEANS.join('/')}`, tee = `/api/passports/${TEE.join('/')}`;
  const link = `/01/${JEANS[0]}/10/${JEANS[1]}`;
  for (const r of [await call(jeans), await call(link, { accept: 'application/ld+json' })])
    for (const secret of ['export@example.com', 'Silicone softener', 'before chemical recycling', 'DEMO-GRS', 'NK-TR-1107'])
      assert.ok(!r.text.includes(secret), secret);
  assert.ok((await call(jeans)).text.includes('556-67-2'));
  const legit = (await call(jeans, { role: 'legitimate' })).text;
  assert.ok(legit.includes('Silicone softener') && !legit.includes('export@example.com') && !legit.includes('DEMO-GRS'));
  assert.ok((await call(jeans, { role: 'authority' })).text.includes('export@example.com'));
  const pub = (await call(tee)).json(), leg = (await call(tee, { role: 'legitimate' })).json();
  for (const id of ['pcfAbsolute', 'footprintParameters', 'weightExclTrims', 'recycledAmount']) { assert.ok(!pub.fields[id], id); assert.ok(leg.fields[id], id); assert.ok(pub.withheld.some((w) => w.id === id)); }
  assert.ok(!('audit' in pub) && !('events' in leg));
});

test('drafts are hidden, roles are enforced, bad tokens are rejected', async (t) => {
  const call = await api(t, withDraft());
  const draft = `/api/passports/${DRAFT.join('/')}`;
  assert.equal((await call(draft)).status, 404);
  assert.equal((await call(draft, { role: 'authority' })).status, 404);
  assert.equal((await call(`/api/qr/${DRAFT.join('/')}`)).status, 404);
  assert.equal((await call(draft, { role: 'operator' })).status, 200);
  assert.equal((await call(draft, { role: 'nobody' })).status, 401);
  assert.equal((await call('/api/overview')).status, 403);
  assert.equal((await call(`/api/models/${DEMO.tee}`, { method: 'PATCH', role: 'authority', body: { weight: 1 } })).status, 403);
  assert.equal((await call(`/api/batches/${TEE.join('/')}/events`, { method: 'POST', role: 'operator', body: { status: 'active', note: 'x' } })).status, 403);
  assert.equal((await call('/..%2fserver.js')).status, 404);
  assert.equal((await call('/api/passports/__proto__')).status, 404);
});

test('model address shows model data only, item inherits its batch', async (t) => {
  const call = await api(t);
  const model = (await call(`/api/passports/${DEMO.jeans}`)).json();
  assert.ok(model.fields.fibreComposition && !model.fields.soc && !model.fields.importerName);
  const item = (await call(`/api/passports/${TEE.join('/')}/A000123`)).json();
  assert.equal(item.fields.upi.level, 'item');
  assert.equal(item.fields.manufacturingDate, undefined);
  assert.equal(item.fields.countryOfOrigin.value, 'Portugal');
});

test('demo shows an item-level T-shirt and batch-level jeans', async (t) => {
  const call = await api(t), list = (await call('/api/overview', { role: 'operator' })).json();
  assert.deepEqual(list.map((m) => m.batches[0].serials), [['A000123'], []]);
});

test('registry holds reference data only and customs check compares it', async (t) => {
  const call = await api(t);
  const reg = (await call('/api/registry', { role: 'authority' })).json();
  assert.equal(reg.length, 2);
  assert.deepEqual(Object.keys(reg[0]).sort(), ['commodityCode', 'gtin', 'link', 'lot', 'operatorId', 'operatorRole', 'registeredAt', 'status', 'updatedAt', 'version']);
  const line = { gtin: JEANS[0], lot: JEANS[1], commodityCode: '6203423100', operatorId: DEMO.importer };
  const check = async (lines) => (await call('/api/customs-check', { method: 'POST', role: 'authority', body: { lines } })).json().map((x) => x.result);
  assert.deepEqual(await check([line, { ...line, commodityCode: '6109100010' }, { ...line, operatorId: DEMO.brand }, { ...line, lot: 'NOPE' }, { gtin: line.gtin, lot: line.lot }]), ['match', 'hold', 'hold', 'hold', 'hold']);
  await call(`/api/batches/${JEANS.join('/')}/events`, { method: 'POST', role: 'authority', body: { status: 'recalled', note: 'Test' } });
  assert.deepEqual(await check([line]), ['hold']);
  assert.equal((await call(`/api/passports/${JEANS.join('/')}`)).json().status, 'recalled');
});

test('registering again updates the entry instead of duplicating it', () => {
  const s = new Store(), first = { ...s.registryEntry(...TEE) };
  s.updateFields(...TEE, { spirality: 2.5 }, 'x');
  s.register(...TEE, 'x');
  assert.equal(Object.keys(s.db.registry).length, 2);
  assert.equal(s.registryEntry(...TEE).registeredAt, first.registeredAt);
  assert.equal(s.registryEntry(...TEE).version, first.version + 1);
  assert.deepEqual(s.auditFor(...TEE).find((a) => a.action === 'Batch data updated').detail, [{ field: 'spirality', from: 2.8, to: 2.5 }]);
});

test('product images: demo files, upload, type check, roles and clean-up', async (t) => {
  const store = new Store(), call = await api(t, store);
  for (const g of [DEMO.tee, DEMO.jeans]) assert.equal((await call(store.resolve(g).productImage.value)).type, 'image/svg+xml; charset=utf-8');
  const url = `/api/models/${DEMO.tee}/image`, png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const put = (body, role = 'operator') => call(url, { method: 'PUT', role, body });
  assert.equal((await put(png, 'authority')).status, 403);
  assert.equal((await put(Buffer.from('<svg onload="x"/>'))).status, 422);
  assert.equal((await put(Buffer.concat([png, Buffer.alloc(2e6)]))).status, 413);
  assert.equal((await put(png)).status, 200);
  const first = store.resolve(DEMO.tee).productImage.value;
  assert.equal((await call(first)).type.split(';')[0], 'image/png');
  assert.equal(store.validation(...TEE).errors, 0);
  const ld = (await call(`/01/${TEE[0]}/10/${TEE[1]}`, { accept: 'application/ld+json' })).json();
  assert.match(ld.productImage.value, /^http:.*\/images\/.*png$/);
  await put(png);
  assert.equal((await call(first)).status, 404);
  assert.equal(Object.keys(store.db.images).length, 1);
});

test('read-only site: right pages, right data per role, no drafts, no operator data', (t) => {
  const out = mkdtempSync(join(tmpdir(), 'dpp-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  build(out, 'https://example.com/demo', withDraft());
  const read = (p) => readFileSync(join(out, p), 'utf8');
  const jeans = (role) => read(`data/${role}/passports/${JEANS.join('/')}.json`) + read(`data/${role}/jsonld/${JEANS.join('/')}.jsonld`);
  assert.ok(!/Silicone softener|export@example|DEMO-GRS/.test(jeans('public')) && jeans('public').includes('0.02'));
  assert.ok(jeans('legitimate').includes('Silicone softener') && !jeans('legitimate').includes('export@example'));
  assert.ok(jeans('authority').includes('export@example'));
  assert.ok(read(`01/${TEE[0]}/10/${TEE[1]}/21/A000123/index.html`).includes('href="/demo/styles.css"'));
  const files = readdirSync(out, { recursive: true }).map(String);
  assert.ok(!files.some((f) => f.includes(DRAFT[0])));
  assert.deepEqual(files.filter((f) => /operator.*json$/.test(f)).length, 1);
});

// Reads a QR matrix back from the symbol alone: format bits, mask, zigzag, de-interleave.
function decode(m) {
  const n = m.length, v = (n - 17) / 4, bit = (x, y) => (m[y][x] ? 1 : 0);
  let fmt = 0;
  [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]].forEach(([x, y], i) => { fmt |= bit(x, y) << i; });
  fmt = (fmt ^ 0x5412) >> 10;
  assert.equal(fmt >> 3, 0, 'level M');
  const mask = [(r, c) => (r + c) % 2, (r) => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2][fmt & 7];
  const align = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42] }[v];
  const reserved = (r, c) => r === 6 || c === 6 || (r < 9 && (c < 9 || c >= n - 8)) || (r >= n - 8 && c < 9) || (v >= 7 && ((r < 6 && c >= n - 11) || (c < 6 && r >= n - 11))) ||
    align.some((a) => align.some((b) => !((a === 6 && b === 6) || (a === 6 && b === n - 7) || (a === n - 7 && b === 6)) && Math.abs(r - a) <= 2 && Math.abs(c - b) <= 2));
  const bits = [];
  let up = true;
  for (let c = n - 1; c > 0; c -= 2) { if (c === 6) c--; for (let k = 0; k < n; k++) { const r = up ? n - 1 - k : k; for (const cc of [c, c - 1]) if (!reserved(r, cc)) bits.push(bit(cc, r) ^ (mask(r, cc) === 0 ? 1 : 0)); } up = !up; }
  const words = []; for (let i = 0; i + 8 <= bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  // [data codewords per block...], ecc length (ISO/IEC 18004, level M)
  const [sizes, ecc] = { 1: [[16], 10], 2: [[28], 16], 3: [[44], 26], 4: [[32, 32], 18], 5: [[43, 43], 24], 6: [[27, 27, 27, 27], 16], 7: [[31, 31, 31, 31], 18], 8: [[38, 38, 39, 39], 22] }[v];
  const blocks = sizes.map(() => []), checks = sizes.map(() => []);
  let p = 0;
  for (let i = 0; i < Math.max(...sizes); i++) sizes.forEach((s, b) => { if (i < s) blocks[b].push(words[p++]); });
  for (let i = 0; i < ecc; i++) checks.forEach((c) => c.push(words[p++]));
  blocks.forEach((b, i) => assert.deepEqual(rsRemainder(b, rsDivisor(ecc)), checks[i], 'error correction'));
  const s = blocks.flat().map((x) => x.toString(2).padStart(8, '0')).join('');
  assert.equal(s.slice(0, 4), '0100');
  const len = parseInt(s.slice(4, 12), 2);
  return new TextDecoder().decode(Uint8Array.from({ length: len }, (_, i) => parseInt(s.slice(12 + i * 8, 20 + i * 8), 2)));
}
test('QR codes read back to the same address', () => {
  // Published reference: generator polynomial for 10 error correction codewords.
  assert.deepEqual(rsDivisor(10), [216, 194, 159, 111, 199, 94, 95, 113, 157, 193]);
  for (const len of [5, 20, 40, 60, 80, 100, 120, 150]) { const text = 'https://dpp.example.com/01/'.padEnd(len, '9520').slice(0, len); assert.equal(decode(qrMatrix(text)), text); }
  const link = `http://localhost:4173/01/${TEE[0]}/10/${TEE[1]}`;
  assert.equal(decode(qrMatrix(link)), link);
});
