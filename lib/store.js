// The "decentralised" passport store of one economic operator, plus a mock of
// the central EU registry. The two are kept apart on purpose: the registry only
// ever receives identifiers, the commodity code and a link, never passport content.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIELDS, BY_ID, LEVELS } from './dictionary.js';
import { formatError, isEmpty, validate } from './validate.js';
import { seed } from './seed.js';

export class DppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const STATUSES = ['active', 'under investigation', 'withdrawn', 'recalled'];
const key = (gtin, lot) => `${gtin}/${lot}`;
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);

export class Store {
  constructor(file) {
    this.file = file && fileURLToPath(file);
    if (file && existsSync(this.file)) this.db = JSON.parse(readFileSync(this.file, 'utf8'));
    else this.reset();
    this.db.images ??= {};
  }
  reset() {
    this.db = { models: {}, batches: {}, items: {}, registry: {}, audit: [], images: {} };
    seed(this);
    this.save();
  }
  save() {
    // Replaced or removed uploads are dropped as soon as no passport uses them.
    const used = new Set([...Object.values(this.db.models), ...Object.values(this.db.batches)].map((r) => r.fields.productImage));
    for (const name of Object.keys(this.db.images ?? {})) if (!used.has(`/images/${name}`)) delete this.db.images[name];
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.db, null, 1));
    renameSync(`${this.file}.tmp`, this.file);
  }
  log(actor, action, target, detail = []) {
    this.db.audit.push({ at: new Date().toISOString(), actor, action, target, detail });
  }

  model(gtin) { const m = own(this.db.models, gtin); if (!m) throw new DppError(404, 'Model not found'); return m; }
  batch(gtin, lot) { const b = own(this.db.batches, key(gtin, lot)); if (!b) throw new DppError(404, 'Batch not found'); return b; }
  batchesOf(gtin) { return Object.values(this.db.batches).filter((b) => b.gtin === gtin); }

  createModel(gtin, productName, actor) {
    const e = formatError({ type: 'gtin' }, gtin);
    if (e) throw new DppError(422, `Model ID ${e}`);
    if (own(this.db.models, gtin)) throw new DppError(409, 'A model with this GTIN already exists');
    const ne = isEmpty(productName) ? 'is required' : formatError({ type: 'string' }, productName);
    if (ne) throw new DppError(422, `Product name ${ne}`);
    this.db.models[gtin] = { gtin, fields: { productName } };
    this.log(actor, 'Model created', gtin);
    this.save();
  }
  // The type is read from the file's first bytes. SVG is refused because it can carry scripts.
  setImage(gtin, bytes, actor) {
    this.model(gtin);
    const hex = bytes.subarray(0, 12).toString('hex');
    const ext = hex.startsWith('89504e470d0a1a0a') ? 'png' : hex.startsWith('ffd8ff') ? 'jpg' : /^52494646.{8}57454250$/.test(hex) ? 'webp' : null;
    if (!ext) throw new DppError(422, 'Use a PNG, JPEG or WebP image');
    const name = `${randomUUID()}.${ext}`;
    this.db.images[name] = bytes.toString('base64');
    this.updateFields(gtin, null, { productImage: `/images/${name}` }, actor);
  }
  image(name) { const x = own(this.db.images, name); return x && Buffer.from(x, 'base64'); }
  createBatch(gtin, lot, actor) {
    this.model(gtin);
    if (typeof lot !== 'string' || !/^[A-Za-z0-9_.-]{1,20}$/.test(lot) || /^\.+$/.test(lot)) throw new DppError(422, 'Lot number must be 1-20 letters, digits, dots, dashes or underscores');
    if (own(this.db.batches, key(gtin, lot))) throw new DppError(409, 'This batch already exists');
    this.db.batches[key(gtin, lot)] = { gtin, lot, fields: {}, status: 'active', events: [], version: 1 };
    this.log(actor, 'Batch created', key(gtin, lot));
    this.save();
  }

  // Incomplete drafts may be saved. Unknown fields and values stored at too coarse a level may not.
  updateFields(gtin, lot, changes, actor) {
    const level = lot ? 'batch' : 'model';
    const record = lot ? this.batch(gtin, lot) : this.model(gtin);
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new DppError(422, 'Expected an object of fields');
    const next = { ...record.fields }, detail = [];
    for (const [id, value] of Object.entries(changes)) {
      const def = own(BY_ID, id);
      if (!def || def.derived) throw new DppError(422, `"${id}" is not an editable data point in the dictionary`);
      const coarsest = def.levelIf ? 'model' : def.level;
      if (LEVELS.indexOf(level) < LEVELS.indexOf(coarsest)) throw new DppError(422, `${def.name} must be stored at ${coarsest} level or finer`);
      if (JSON.stringify(next[id] ?? null) === JSON.stringify(isEmpty(value) ? null : value)) continue;
      detail.push({ field: id, from: next[id] ?? null, to: isEmpty(value) ? null : value });
      if (isEmpty(value)) delete next[id]; else next[id] = value;
    }
    if (!detail.length) return;
    record.fields = next;
    for (const b of lot ? [record] : this.batchesOf(gtin)) b.version++;
    this.log(actor, `${level === 'model' ? 'Model' : 'Batch'} data updated`, lot ? key(gtin, lot) : gtin, detail);
    this.save();
  }

  // Inheritance: an item reads its batch, a batch reads its model. The finest value wins.
  resolve(gtin, lot, serial) {
    const layers = [['model', this.model(gtin).fields]];
    if (lot) layers.push(['batch', this.batch(gtin, lot).fields]);
    const out = {};
    for (const def of FIELDS) for (const [level, fields] of layers)
      if (fields[def.id] !== undefined) out[def.id] = { value: fields[def.id], level };
    out.modelId = { value: gtin, level: 'model' };
    if (lot) out.batchId = { value: `${gtin} + ${lot}`, level: 'batch' };
    if (serial) {
      if (!own(this.db.items, `${key(gtin, lot)}/${serial}`)) throw new DppError(404, 'Item not found');
      out.upi = { value: `${gtin} + ${serial}`, level: 'item' };
    }
    return out;
  }
  validation(gtin, lot) { this.batch(gtin, lot); return validate(this.resolve(gtin, lot)); }

  register(gtin, lot, actor) {
    const report = this.validation(gtin, lot);
    if (!report.complete) throw new DppError(422, `Not registered: ${report.errors} ${report.errors === 1 ? 'error' : 'errors'} to fix first`);
    const r = this.resolve(gtin, lot), b = this.batch(gtin, lot), previous = own(this.db.registry, key(gtin, lot));
    const imported = r.manufacturerInEu.value === false;
    const now = new Date().toISOString();
    // Registering again updates the entry instead of duplicating it (section 9.3.1).
    this.db.registry[key(gtin, lot)] = {
      gtin, lot,
      operatorId: r[imported ? 'importerId' : 'manufacturerId'].value,
      operatorRole: imported ? 'Importer' : 'Manufacturer',
      commodityCode: (r.taricCode ?? r.hsCode).value,
      link: `/01/${gtin}/10/${lot}`,
      version: b.version,
      registeredAt: previous?.registeredAt ?? now, updatedAt: now,
    };
    this.log(actor, previous ? 'Registry entry updated' : 'Registered in EU registry (mock)', key(gtin, lot));
    this.save();
    return this.db.registry[key(gtin, lot)];
  }
  registryEntry(gtin, lot) { return own(this.db.registry, key(gtin, lot)); }
  isPublished(gtin, lot) { return lot ? !!this.registryEntry(gtin, lot) : this.batchesOf(gtin).some((b) => this.registryEntry(gtin, b.lot)); }

  addItem(gtin, lot, serial, actor) {
    this.batch(gtin, lot);
    if (typeof serial !== 'string' || !/^[A-Za-z0-9_-]{1,20}$/.test(serial)) throw new DppError(422, 'Serial number must be 1-20 letters, digits, dashes or underscores');
    const clash = Object.values(this.db.items).some((i) => i.gtin === gtin && i.serial === serial);
    if (clash) throw new DppError(409, 'This serial number is already used for the model');
    this.db.items[`${key(gtin, lot)}/${serial}`] = { gtin, lot, serial };
    this.log(actor, 'Item identifier added', `${key(gtin, lot)}/${serial}`);
    this.save();
  }
  itemsOf(gtin, lot) { return Object.values(this.db.items).filter((i) => i.gtin === gtin && i.lot === lot); }

  addEvent(gtin, lot, { status, note }, actor) {
    const b = this.batch(gtin, lot);
    if (!this.registryEntry(gtin, lot)) throw new DppError(409, 'Only registered passports can be inspected');
    if (!STATUSES.includes(status)) throw new DppError(422, `Status must be one of: ${STATUSES.join(', ')}`);
    if (typeof note !== 'string' || !note.trim() || note.length > 1000) throw new DppError(422, 'Add an inspection note of at most 1000 characters');
    b.status = status;
    b.events.push({ at: new Date().toISOString(), by: actor, status, note: note.trim() });
    this.log(actor, `Inspection recorded: ${status}`, key(gtin, lot));
    this.save();
  }

  // UC2: compare the lines of a shipment manifest with the registry.
  customsCheck(lines) {
    if (!Array.isArray(lines) || !lines.length || lines.length > 500) throw new DppError(422, 'Enter between 1 and 500 manifest lines');
    return lines.map((line) => {
      const { gtin = '', lot = '', commodityCode = '', operatorId = '' } = line ?? {};
      const row = { gtin, lot, commodityCode, operatorId };
      const e = this.registryEntry(gtin, lot);
      if (!e) return { ...row, result: 'hold', reasons: ['Not found in the registry'] };
      const status = this.batch(gtin, lot).status, reasons = [];
      if (!commodityCode) reasons.push('No commodity code on the manifest');
      else if (commodityCode.length < 6 || !(commodityCode.startsWith(e.commodityCode) || e.commodityCode.startsWith(commodityCode))) reasons.push(`Commodity code differs: registry has ${e.commodityCode}`);
      if (!operatorId) reasons.push('No operator ID on the manifest');
      else if (operatorId !== e.operatorId) reasons.push(`Operator differs: registry has ${e.operatorId}`);
      if (status !== 'active') reasons.push(`Passport status is "${status}"`);
      return { ...row, result: reasons.length ? 'hold' : 'match', reasons, link: e.link };
    });
  }
  auditFor(gtin, lot) {
    return this.db.audit.filter((a) => a.target === gtin || a.target === key(gtin, lot) || a.target.startsWith(`${key(gtin, lot)}/`)).slice().reverse();
  }
}
