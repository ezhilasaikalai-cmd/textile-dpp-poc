import { h, api, toast, attempt, tag, when, statusTag, table, picture, url, readOnly, ACCESS } from './ui.js';

const main = document.getElementById('main');
const op = { role: 'operator' };
const dict = await api('/api/dictionary');
const byId = Object.fromEntries(dict.fields.map((f) => [f.id, f]));
let dirty = false;

const field = (label, input, hint) => h('label', { class: 'field' }, h('span', {}, label), input, hint && h('small', {}, hint));

async function passports() {
  const models = await api('/api/overview', op);
  return [
    h('h1', {}, 'Passports'),
    h('p', { class: 'lead' }, 'A passport can be set at batch level, or at item level with a serial number for each garment. An item inherits the data of its batch and model.'),
    h('ul', { class: 'cards' }, models.flatMap((m) => (m.batches.length ? m.batches.flatMap((b) => (b.serials.length ? b.serials.map((serial) => ({ ...b, serial })) : [b])) : [null]).map((b) => h('li', { class: 'card' },
      h('div', { class: 'card-image' }, m.image && picture(m.image, '')),
      h('div', { class: 'card-body' },
        h('p', { class: 'chips' }, b && tag(b.serial ? 'Item passport' : 'Batch passport', 'level'), b && (!b.registeredVersion ? tag('Not registered', 'warn') : b.registeredVersion < b.version ? tag('Changed since registration', 'warn') : b.status === 'active' ? tag('Registered', 'good') : statusTag(b.status))),
        h('h2', {}, m.productName),
        h('p', { class: 'id' }, `GTIN ${m.gtin}`, h('br'), !b ? 'No batch yet' : b.serial ? `Serial ${b.serial}` : `Lot ${b.lot}`, b?.serial && [h('br'), `From lot ${b.lot}`]),
        b && h('div', { class: 'progress' }, h('meter', { min: 0, max: b.needed, value: b.filled, 'aria-label': 'Required data provided' }), h('p', { class: 'fine' }, `${b.filled} of ${b.needed} required data points`, b.errors > 0 && `, ${b.errors} ${b.errors === 1 ? 'error' : 'errors'}`)),
        b?.registeredVersion ? h('a', { class: 'button', href: url(`/01/${m.gtin}/10/${b.lot}${b.serial ? `/21/${b.serial}` : ''}`), 'aria-label': `View passport: ${m.productName}` }, 'View passport') : h('p', { class: 'fine' }, 'The passport opens once it is registered.')))))),
  ];
}

// One input per dictionary type. Each returns { el, read }, and read() gives the value to store.
function control(def, value) {
  const mark = () => { dirty = true; };
  if (def.type === 'enum' || def.type === 'boolean') {
    const options = def.type === 'boolean' ? [['true', 'Yes'], ['false', 'No']] : def.options.map((o) => [o, o]);
    const el = h('select', { onchange: mark }, h('option', { value: '' }, 'Not provided'), options.map(([v, t]) => h('option', { value: v, selected: String(value) === v }, t)));
    return { el, read: () => (el.value === '' ? null : def.type === 'boolean' ? el.value === 'true' : el.value) };
  }
  if (def.type === 'list') {
    let rows = [];
    const body = h('div', { class: 'rows' });
    const none = def.allowNone && h('input', { type: 'checkbox', checked: Array.isArray(value) && !value.length, onchange: () => { mark(); if (none.checked) { rows = []; body.replaceChildren(); } } });
    const add = (data = {}) => {
      const cells = def.columns.map((c) => ({ c, ...control(c, data[c.id]) }));
      const row = { cells };
      const el = h('div', { class: 'listrow' }, cells.map(({ c, el: input }) => field(c.name + (c.required ? '' : ' (optional)'), input)),
        h('button', { type: 'button', class: 'quiet', onclick: () => { mark(); rows = rows.filter((r) => r !== row); el.remove(); } }, 'Remove'));
      rows.push(row); body.append(el);
    };
    (value ?? []).forEach(add);
    const el = h('div', {}, body, h('button', { type: 'button', class: 'quiet', onclick: () => { mark(); if (none) none.checked = false; add(); } }, 'Add row'), none && h('label', { class: 'check' }, none, def.allowNone));
    return { el, read: () => (rows.length ? rows.map((r) => Object.fromEntries(r.cells.map(({ c, read }) => [c.id, read()]).filter(([, x]) => x !== null))) : none?.checked ? [] : null) };
  }
  const numeric = ['decimal', 'percent', 'score', 'integer'].includes(def.type);
  const el = def.type === 'text' ? h('textarea', { rows: 3, oninput: mark }) : h('input', { type: def.type === 'date' ? 'date' : numeric ? 'number' : 'text', step: numeric ? 'any' : null, oninput: mark });
  if (value !== undefined) el.value = value;
  return { el, read: () => (el.value.trim() === '' ? null : numeric ? Number(el.value) : el.value.trim()) };
}

async function edit(gtin, lot) {
  const [p, check] = await Promise.all([api(`/api/passports/${gtin}${lot ? `/${lot}` : ''}`, op), lot ? api(`/api/validation/${gtin}/${lot}`, op) : null]);
  const level = lot ? 'batch' : 'model';
  const issues = Map.groupBy(check?.issues ?? [], (i) => i.field);
  const controls = [];

  const editor = (def) => {
    const entry = p.fields[def.id];
    const own = entry?.level === level;
    const c = control(def, own ? entry.value : undefined);
    controls.push([def.id, c, JSON.stringify(own ? entry.value : null)]);
    const labelled = def.type === 'list' ? 'group' : null;
    const idAttr = `f-${def.id}`;
    if (!labelled) c.el.id = idAttr; else { c.el.setAttribute('role', 'group'); c.el.setAttribute('aria-label', def.name); }
    return h('div', { class: 'edit', id: `row-${def.id}` },
      h('div', { class: 'edit-head' }, h(labelled ? 'strong' : 'label', labelled ? {} : { for: idAttr }, def.name, def.unit ? ` (${def.unit})` : ''),
        h('span', { class: 'meta' }, [{ required: 'Required', conditional: 'Conditional', voluntary: 'Voluntary', control: 'POC switch' }[def.obligation], ACCESS[def.access]].join(' · '))),
      c.el,
      lot && entry && !own && h('small', {}, `Inherited from the model: ${def.type === 'list' ? `${entry.value.length} rows` : String(entry.value)}`),
      def.condition && h('small', {}, `Applies: ${def.condition}`),
      (issues.get(def.id) ?? []).map((i) => h('p', { class: `issue ${i.severity}` }, i.message)));
  };
  const isBatchField = (d) => d.level === 'batch';
  const sections = (filter) => dict.sections.map((s) => [s, dict.fields.filter((d) => d.section === s.id && !d.derived && d.type !== 'image' && filter(d))]).filter(([, l]) => l.length)
    .map(([s, l]) => h('fieldset', {}, h('legend', {}, s.name), l.map(editor)));

  const save = attempt(async () => {
    const body = {};
    for (const [id, c, before] of controls) { const x = c.read(); if (JSON.stringify(x) !== before) body[id] = x; }
    if (!Object.keys(body).length) { dirty = false; return toast('Nothing has changed'); }
    await api(lot ? `/api/batches/${gtin}/${lot}` : `/api/models/${gtin}`, { ...op, method: 'PATCH', body });
    dirty = false; toast('Saved'); await render(false);
  });
  const register = attempt(async () => {
    if (dirty) throw new Error('Save your changes first');
    await api(`/api/batches/${gtin}/${lot}/register`, { ...op, method: 'POST' });
    toast(p.registry ? 'Registry entry updated' : 'Registered in the mock EU registry'); await render(false);
  });
  const addBatch = attempt(async (e) => {
    const newLot = new FormData(e.target).get('lot').trim();
    await api(`/api/models/${gtin}/batches`, { ...op, method: 'POST', body: { lot: newLot } });
    location.hash = `#/edit/${gtin}/${newLot}`;
  });
  const addItem = attempt(async (e) => {
    await api(`/api/batches/${gtin}/${lot}/items`, { ...op, method: 'POST', body: { serial: new FormData(e.target).get('serial').trim() } });
    toast('Item identifier added'); await render(false);
  });
  const name = p.fields.productName?.value ?? gtin;
  const batches = lot ? (await api(`/api/passports/${gtin}`, op)).batches : p.batches;

  const side = h('aside', {});
  if (lot) {
    const stale = p.registry && p.registry.version < p.version;
    side.append(h('section', { class: 'panel' }, h('h2', {}, 'Completeness check'),
      h('p', {}, check.complete ? tag('Complete', 'good') : tag(`${check.errors} ${check.errors === 1 ? 'error' : 'errors'}`, 'bad'), ` ${check.filled} of ${check.needed} required data points`),
      check.issues.length > 0 && h('ul', { class: 'issues' }, check.issues.map((i) => h('li', { class: i.severity }, h('button', { type: 'button', class: 'link', onclick: () => {
        const row = document.getElementById(`row-${i.field}`);
        const box = row?.closest('details'); if (box) box.open = true;
        row?.scrollIntoView({ block: 'center' }); row?.querySelector('input,select,textarea,button')?.focus({ preventScroll: true });
      } }, i.name), ` ${i.message}`))),
      h('p', { class: 'fine' }, 'This checks presence, format and consistency. It does not prove that values are true.'),
      h('button', { type: 'button', onclick: register, disabled: !check.complete || (p.registry && !stale) }, p.registry ? (stale ? 'Update registry entry' : 'Registered') : 'Register passport')));
    const qr = h('img', { alt: `QR code for batch ${lot}`, class: 'qr' });
    api(`/api/qr/${gtin}/${lot}`, op).then((svg) => { qr.src = `data:image/svg+xml,${encodeURIComponent(svg)}`; });
    side.append(h('section', { class: 'panel' }, h('h2', {}, 'Data carrier'), qr, h('p', { class: 'id' }, `/01/${gtin}/10/${lot}`),
      p.registry && h('p', {}, h('a', { href: `/01/${gtin}/10/${lot}` }, 'View passport')),
      h('h3', {}, 'Item identifiers (voluntary)'),
      p.items.length > 0 && h('ul', {}, p.items.map((s) => h('li', {}, p.registry ? h('a', { href: `/01/${gtin}/10/${lot}/21/${s}` }, s) : s))),
      h('form', { class: 'row', onsubmit: addItem }, field('Serial number', h('input', { name: 'serial', required: true, maxlength: '20' })), h('button', { class: 'quiet' }, 'Add'))));
    side.append(h('details', { class: 'panel' }, h('summary', {}, `Change log (${p.audit.length})`), h('ol', { class: 'log' }, p.audit.map((a) => h('li', {}, h('strong', {}, a.action), h('div', { class: 'fine' }, `${when(a.at)} · ${a.actor}`), a.detail.length > 0 && h('div', { class: 'fine' }, a.detail.map((d) => byId[d.field].name).join(', ')))))));
  } else {
    const image = p.fields.productImage?.value;
    const change = (fn, message) => attempt(async (e) => {
      if (dirty) { if (e.target.type === 'file') e.target.value = ''; throw new Error('Save your changes first'); }
      await fn(e); toast(message); await render(false);
    });
    const upload = change((e) => api(`/api/models/${gtin}/image`, { ...op, method: 'PUT', body: e.target.files[0] }), 'Image saved');
    const remove = change(() => api(`/api/models/${gtin}`, { ...op, method: 'PATCH', body: { productImage: null } }), 'Image removed');
    side.append(h('section', { class: 'panel' }, h('h2', {}, 'Product image'),
      image && picture(image, name, 'photo'),
      field(image ? 'Replace image' : 'Add image', h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', onchange: (e) => e.target.files.length && upload(e) }), 'PNG, JPEG or WebP, up to 2 MB. Voluntary and public.'),
      image && h('button', { type: 'button', class: 'quiet', onclick: remove }, 'Remove image')));
    side.append(h('section', { class: 'panel' }, h('h2', {}, 'Add a batch'), h('form', { onsubmit: addBatch }, field('Lot number', h('input', { name: 'lot', required: true, maxlength: '20' }), 'Letters, digits, dots, dashes and underscores.'), h('button', {}, 'Add batch'))));
  }

  return [
    h('p', { class: 'crumb' }, h('a', { href: '#/' }, 'Passports')),
    h('h1', {}, name), h('p', { class: 'id' }, `GTIN ${gtin}${lot ? ` · Lot ${lot}` : ''}`),
    h('nav', { class: 'tabs', 'aria-label': 'Data level' },
      h('a', { href: `#/edit/${gtin}`, 'aria-current': lot ? null : 'page' }, 'Model data'),
      batches.map((b) => h('a', { href: `#/edit/${gtin}/${b}`, 'aria-current': b === lot ? 'page' : null }, `Batch ${b}`))),
    h('div', { class: 'split' }, h('form', { onsubmit: save, novalidate: true },
      h('p', {}, lot ? 'Values here apply to this batch only.' : `Values here are shared by ${batches.length === 1 ? '1 batch' : `${batches.length} batches`} of this model.`),
      sections(lot ? isBatchField : (d) => d.level === 'model' || d.levelText),
      lot && h('details', { class: 'panel override', open: [...issues.keys()].some((k) => byId[k].level === 'model' && p.fields[k]?.level === 'batch') }, h('summary', {}, 'Override model data for this batch'), h('p', {}, 'Optional. The study allows finer data than the minimum level. Leave a field empty to keep the model value.'), sections((d) => d.level === 'model')),
      h('div', { class: 'savebar' }, h('button', {}, lot ? 'Save batch data' : 'Save model data'))), side),
  ];
}

function dictionary() {
  // The substance columns are data points of their own in the study, so they get their own rows.
  const rows = dict.fields.flatMap((f) => [f, ...(f.columns ?? []).filter((c) => c.dataPoint).map((c) => ({ ...f, id: `${f.id}.${c.id}`, name: c.dataPoint, access: c.access ?? f.access, type: c.type, note: c.note, condition: 'For each substance' }))]);
  const pick = { access: '', level: '', obligation: '' };
  const q = h('input', { type: 'search', oninput: () => draw() });
  const sel = (k, label, opts) => field(label, h('select', { onchange: (e) => { pick[k] = e.target.value; draw(); } }, h('option', { value: '' }, 'All'), Object.entries(opts).map(([v, t]) => h('option', { value: v }, t))));
  const out = h('div'), count = h('p', { class: 'fine', 'aria-live': 'polite' });
  const OBL = { required: 'Required', conditional: 'Conditional', voluntary: 'Voluntary', control: 'POC switch' };
  const level = (f) => f.levelText ?? f.level[0].toUpperCase() + f.level.slice(1);
  let shown = rows;
  function draw() {
    const s = q.value.toLowerCase();
    shown = rows.filter((f) => Object.entries(pick).every(([k, v]) => !v || f[k] === v) && (!s || `${f.name} ${f.method} ${f.espr} ${f.note ?? ''}`.toLowerCase().includes(s)));
    count.textContent = `${shown.length} of ${rows.length} entries`;
    out.replaceChildren(table(['Data point', 'Obligation', 'Granularity', 'Access', 'ESPR reference', 'Reference methodology', 'Readiness'], dict.sections.flatMap((sec) => {
      const l = shown.filter((f) => f.section === sec.id);
      return l.length ? [h('tr', { class: 'group' }, h('th', { colspan: '7', scope: 'colgroup' }, sec.name)), ...l.map((f) => h('tr', {},
        h('td', {}, h('strong', {}, f.name), h('div', { class: 'fine' }, f.source), f.note && h('div', { class: 'note' }, f.note)),
        h('td', {}, OBL[f.obligation], f.condition && h('div', { class: 'fine' }, f.condition)), h('td', {}, level(f)), h('td', {}, tag(ACCESS[f.access], f.access)), h('td', {}, f.espr), h('td', {}, f.method), h('td', {}, f.readiness)))] : [];
    })));
  }
  const csv = () => {
    const cell = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`;
    const text = [['Section', 'ID', 'Data point', 'Obligation', 'Condition', 'Granularity', 'Access', 'Type', 'Unit', 'ESPR reference', 'Reference methodology', 'Readiness', 'Source', 'POC note'], ...shown.map((f) => [dict.sections.find((s) => s.id === f.section).name, f.id, f.name, OBL[f.obligation], f.condition, level(f), ACCESS[f.access], f.type, f.unit, f.espr, f.method, f.readiness, f.source, f.note])].map((r) => r.map(cell).join(',')).join('\r\n');
    const a = h('a', { href: URL.createObjectURL(new Blob(['\ufeff', text], { type: 'text/csv' })), download: 'textile-dpp-dictionary.csv' }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  draw();
  return [
    h('h1', {}, 'Data dictionary'),
    h('p', { class: 'lead' }, 'The study\'s data points with its recommended granularity (Table 13) and access rights (Table 14). Notes in red show where the POC had to interpret the study or deviate from it.'),
    h('div', { class: 'row filters' }, field('Search', q), sel('obligation', 'Obligation', OBL), sel('level', 'Granularity', { model: 'Model', batch: 'Batch', item: 'Item' }), sel('access', 'Access', ACCESS), h('button', { type: 'button', class: 'quiet', onclick: csv }, 'Download CSV')),
    count, out];
}

let current = location.hash;
async function render(top = true) {
  const [, view = '', a, b] = location.hash.split('/').map(decodeURIComponent);
  try {
    const page = view === 'edit' && !readOnly ? await edit(a, b) : view === 'dictionary' ? dictionary() : await passports();
    main.replaceChildren(...page.filter(Boolean));
  } catch (e) { main.replaceChildren(h('h1', {}, 'This page could not be loaded'), h('p', {}, e.message), h('a', { href: '#/' }, 'Back to passports')); }
  document.querySelectorAll('.bar nav a').forEach((l) => { const t = l.getAttribute('href').slice(2); (t === view || (t === '' && view === 'edit')) ? l.setAttribute('aria-current', 'page') : l.removeAttribute('aria-current'); });
  if (top) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
}
window.addEventListener('hashchange', () => {
  if (location.hash === current) return;
  if (dirty && !confirm('Leave without saving your changes?')) { history.replaceState(null, '', current || '#/'); return; }
  dirty = false; current = location.hash; render();
});
window.addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
render();
