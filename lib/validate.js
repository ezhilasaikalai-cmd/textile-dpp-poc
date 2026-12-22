// UC1: automated completeness and format check. Like the study's use case, it
// checks presence, format and internal consistency. It cannot tell whether a value is true.
import { FIELDS, BY_ID, LEVELS, minLevel } from './dictionary.js';

export const isEmpty = (x) => x === undefined || x === null || x === '';

const digits = (s, n) => new RegExp(`^\\d{${n}}$`).test(s);
export function gs1CheckDigit(body) {
  const sum = [...body].reverse().reduce((t, d, i) => t + Number(d) * (i % 2 ? 1 : 3), 0);
  return String((10 - (sum % 10)) % 10);
}
const gs1 = (s) => digits(s, 13) && gs1CheckDigit(s.slice(0, 12)) === s[12];
const cas = (s) => {
  if (!/^\d{2,7}-\d{2}-\d$/.test(s)) return false;
  const d = s.replace(/-/g, '');
  const sum = [...d.slice(0, -1)].reverse().reduce((t, x, i) => t + Number(x) * (i + 1), 0);
  return sum % 10 === Number(d.at(-1));
};
const ec = (s) => {
  if (!/^\d{3}-\d{3}-\d$/.test(s)) return false;
  const d = s.replace(/-/g, '');
  return [...d.slice(0, 6)].reduce((t, x, i) => t + Number(x) * (i + 1), 0) % 11 === Number(d[6]);
};
const num = (x) => typeof x === 'number' && Number.isFinite(x);
const web = (s) => { try { return ['http:', 'https:'].includes(new URL(s).protocol); } catch { return false; } };
const isoDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

const FORMATS = {
  string: [(x) => x.length <= 500, 'must be text of at most 500 characters'],
  text: [(x) => x.length <= 4000, 'must be text of at most 4000 characters'],
  gtin: [gs1, 'must be a GTIN-13 with a valid check digit'],
  gln: [gs1, 'must be a 13-digit GLN with a valid check digit'],
  eori: [(x) => /^[A-Z]{2}[A-Za-z0-9]{1,15}$/.test(x), 'must be an EORI: country code plus up to 15 characters'],
  hs: [(x) => digits(x, 6), 'must have 6 digits'],
  taric: [(x) => digits(x, 10), 'must have 10 digits'],
  cas: [cas, 'must be a CAS number with a valid check digit'],
  ec: [ec, 'must be an EC number with a valid check digit'],
  uri: [web, 'must be a web address starting with http or https'],
  contact: [(x) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x) || web(x), 'must be an email or web address'],
  image: [(x) => /^\/images\/[a-z0-9-]+\.(svg|png|jpg|webp)$/.test(x), 'must be an uploaded image'],
  date: [isoDate, 'must be a date such as 2026-03-31'],
};
const NUMERIC = {
  percent: [(x) => x >= 0 && x <= 100, 'must be between 0 and 100'],
  score: [(x) => x >= 0 && x <= 10, 'must be between 0 and 10'],
  decimal: [() => true, 'must be a number'],
  integer: [(x) => Number.isInteger(x) && x >= 0, 'must be a whole number'],
};

export function formatError(def, value) {
  if (def.type === 'boolean') return typeof value === 'boolean' ? null : 'must be yes or no';
  if (def.type === 'enum') return def.options.includes(value) ? null : `must be one of: ${def.options.join(', ')}`;
  if (def.type === 'list') {
    if (!Array.isArray(value)) return 'must be a list';
    if (!value.length) return def.allowNone ? null : 'must have at least one row';
    if (value.length > 200) return 'must have at most 200 rows';
    for (const [i, row] of value.entries()) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return `row ${i + 1}: must be an object`;
      const unknown = Object.keys(row).find((k) => !def.columns.some((c) => c.id === k));
      if (unknown) return `row ${i + 1}: unknown column "${unknown}"`;
      for (const c of def.columns) {
        if (isEmpty(row[c.id])) { if (c.required) return `row ${i + 1}: ${c.name} is missing`; continue; }
        const e = formatError(c, row[c.id]);
        if (e) return `row ${i + 1}: ${c.name} ${e}`;
      }
    }
    return null;
  }
  if (NUMERIC[def.type]) {
    if (!num(value)) return 'must be a number';
    return NUMERIC[def.type][0](value) ? null : NUMERIC[def.type][1];
  }
  const [ok, message] = FORMATS[def.type];
  return typeof value === 'string' && ok(value) ? null : message;
}

const CLAIMS = /\b(eco|sustainab\w*|climate|carbon|co2\w*|organic|recycl\w*|biodegrad\w*|environment\w*|footprint)\b/i;

// `resolved` is { fieldId: { value, level } } after model > batch > item inheritance.
export function validate(resolved) {
  const v = Object.fromEntries(Object.entries(resolved).map(([k, x]) => [k, x.value]));
  const issues = [];
  const add = (severity, field, message) => issues.push({ severity, field, name: BY_ID[field].name, section: BY_ID[field].section, message });
  const bad = new Set();
  let needed = 0, filled = 0;

  for (const def of FIELDS) {
    const entry = resolved[def.id];
    const required = def.obligation === 'required' || def.obligation === 'control' || (def.obligation === 'conditional' && def.when(v));
    if (required) needed++;
    if (!entry || isEmpty(entry.value)) {
      if (required) add('error', def.id, def.obligation === 'conditional' ? `Missing. Applies to: ${def.condition}.` : 'Missing.');
      continue;
    }
    if (required) filled++;
    const e = def.derived ? null : formatError(def, entry.value);
    if (e) { bad.add(def.id); add('error', def.id, `Value ${e}.`); continue; }
    if (LEVELS.indexOf(entry.level) < LEVELS.indexOf(minLevel(def, v)))
      add('error', def.id, `Stored at ${entry.level} level, but ${minLevel(def, v)} level is the minimum.`);
  }
  const ok = (...ids) => ids.every((id) => !isEmpty(v[id]) && !bad.has(id));

  if (ok('fibreComposition')) {
    const parts = Map.groupBy(v.fibreComposition, (r) => r.part || 'Whole product');
    for (const [part, rows] of parts) {
      const sum = rows.reduce((t, r) => t + r.percent, 0);
      if (Math.abs(sum - 100) > 0.05) add('error', 'fibreComposition', `${part}: fibres add up to ${+sum.toFixed(2)} %, not 100 %.`);
      if (rows.some((r, i) => i && r.percent > rows[i - 1].percent)) add('error', 'fibreComposition', `${part}: list fibres in descending order (TLR Article 9).`);
    }
  }
  if (ok('hsCode', 'taricCode') && !v.taricCode.startsWith(v.hsCode)) add('error', 'taricCode', 'The first 6 digits must match the HS code.');
  if (ok('hsCode', 'esprCategory') && v.pefcrCategory !== 'Textile apparel accessories') {
    const chapter = v.esprCategory === 'Knitted' ? '61' : '62';
    if (!v.hsCode.startsWith(chapter)) add('warning', 'hsCode', `A ${v.esprCategory.toLowerCase()} garment is normally in HS chapter ${chapter}.`);
  }
  for (const [pct, amount, label] of [['recycledContent', 'recycledAmount', 'recycled'], ['organicContent', 'organicAmount', 'organic']]) {
    if (!ok(pct, amount, 'weightExclTrims') || !(v.weightExclTrims > 0)) continue;
    const calc = (v[amount] / v.weightExclTrims) * 100;
    if (Math.abs(calc - v[pct]) > 1) add('error', pct, `Declared ${v[pct]} %, but ${v[amount]} kg of ${v.weightExclTrims} kg is ${calc.toFixed(1)} % ${label}.`);
  }
  for (const id of ['weight', 'weightExclTrims', 'recycledAmount', 'organicAmount', 'pcfAbsolute', 'pefAbsolute'])
    if (ok(id) && !(v[id] > 0)) add('error', id, 'Value must be above 0.');
  if (ok('weight', 'weightExclTrims') && v.weight > 0) {
    if (v.weightExclTrims > v.weight) add('error', 'weightExclTrims', 'Higher than the total product weight.');
    else if (v.weightExclTrims / v.weight < 0.8) add('warning', 'weightExclTrims', 'Below 80 % of total weight. Check that the product meets the 80 % textile fibre scope rule.');
  }
  if (ok('soc')) v.soc.forEach((s, i) => {
    if (!s.ec && !s.cas) add('warning', 'soc', `Row ${i + 1}: no EC or CAS number, so the substance is hard to identify by machine.`);
  });
  if (ok('warrantyMonths') && v.warrantyMonths <= 24) add('error', 'warrantyMonths', 'Only a guarantee longer than the 24-month legal minimum belongs here.');
  if (ok('commercialEntries')) v.commercialEntries.forEach((r, i) => {
    if (CLAIMS.test(`${r.label} ${r.value}`)) add('error', 'commercialEntries', `Row ${i + 1}: looks like a sustainability claim. Use the regulated fields instead.`);
  });

  const errors = issues.filter((x) => x.severity === 'error').length;
  return { complete: errors === 0, errors, warnings: issues.length - errors, needed, filled, issues };
}
