import { h, api, toast, attempt, tag, when, statusTag, show, picture, tone, bar, url, localPath, readOnly, ACCESS } from './ui.js';

const ROLES = { public: 'Consumer', legitimate: 'Recycler', authority: 'Authority', operator: 'Operator' };
const WHO = { public: 'a consumer', legitimate: 'a recycler or repairer', authority: 'market surveillance or customs', operator: 'the economic operator' };
// What each audience needs first, taken from the study's use cases.
// The read-only site has no operator view, because there is nothing to operate.
if (readOnly) delete ROLES.operator;
const KEY = {
  public: ['fibreComposition', 'robustnessScore', 'recyclabilityScore', 'recycledContent', 'pcfClass', 'pefClass', 'warrantyMonths'],
  legitimate: ['fibreComposition', 'soc', 'recyclabilityScore', 'weight', 'components'],
  authority: ['taricCode', 'hsCode', 'manufacturerName', 'importerName', 'robustnessRoute', 'recycledRoute', 'footprintRoute'],
};
KEY.operator = KEY.authority;

const main = document.getElementById('main'), viewer = document.getElementById('role');
const [, , gtin, , lot, , serial] = localPath().split('/').map(decodeURIComponent);
const dict = await api('/api/dictionary');
const byId = Object.fromEntries(dict.fields.map((f) => [f.id, f]));
let role = sessionStorage.getItem('dpp-role') ?? 'public';
if (!ROLES[role]) role = 'public';
const choices = Object.entries(ROLES).map(([v, t]) => h('button', { type: 'button', value: v, 'aria-pressed': String(v === role), onclick: () => {
  role = v; sessionStorage.setItem('dpp-role', role);
  choices.forEach((c) => c.setAttribute('aria-pressed', String(c.value === role)));
  render();
} }, t));
viewer.append(...choices);

const SHORT = { fibreComposition: 'Main fabric', recycledContent: 'Recycled content', pcfClass: 'Carbon footprint class', pefClass: 'Environmental footprint class', warrantyMonths: 'Durability guarantee', soc: 'Substances of concern', weight: 'Weight', components: 'Spare components', taricCode: 'TARIC code', hsCode: 'HS code', manufacturerName: 'Manufacturer', importerName: 'Importer', robustnessRoute: 'Robustness verified by', recycledRoute: 'Recycled content verified by', footprintRoute: 'Footprint verified by' };
// Sections in the order each audience is likely to need them. The first two start open.
const ORDER = {
  public: ['material', 'manuals', 'chemical', 'robustness', 'recyclability', 'recycled', 'footprint', 'otherlaw', 'operators', 'identification', 'commercial'],
  legitimate: ['material', 'chemical', 'recyclability', 'recycled', 'manuals', 'robustness', 'footprint', 'otherlaw', 'operators', 'identification', 'commercial'],
  authority: dict.sections.map((s) => s.id),
};
ORDER.operator = ORDER.authority;

function fibres(rows) {
  const strip = h('div', { class: 'fibre-strip', 'aria-hidden': 'true' }, rows.map((r) => { const x = h('span'); x.style.flexGrow = r.percent; return x; }));
  return [strip, h('ul', { class: 'fibre-key' }, rows.map((r) => h('li', {}, h('strong', {}, `${r.percent} %`), ` ${r.fibre}`)))];
}

const parts = (rows) => [...new Set(rows.map((r) => r.part))].map((part) => h('div', { class: 'part' }, h('strong', {}, part ?? 'Whole product'), fibres(rows.filter((r) => r.part === part))));

function highlight(id, { value }) {
  const def = byId[id];
  let body, wide = false;
  if (id === 'fibreComposition') { wide = true; body = fibres(value.filter((r) => r.part === value[0].part)); }
  else if (id === 'soc') { wide = true; body = h('p', { class: 'big text' }, value.length ? value.map((s) => s.name).join(', ') : 'None present'); }
  else if (def.type === 'score') body = [h('p', { class: 'big' }, String(value), h('small', {}, ' / 10')), bar(value * 10)];
  else if (def.type === 'percent') body = [h('p', { class: 'big' }, `${value} %`), bar(value)];
  else if (id === 'pcfClass' || id === 'pefClass') body = [h('p', { class: 'big' }, value), h('div', { class: 'scale', 'aria-hidden': 'true' }, def.options.map((o) => h('span', { class: o === value ? 'on' : '' }, o)))];
  else if (id === 'components') body = h('p', { class: 'big text' }, `${value.length} listed`);
  else if (def.control) body = h('p', { class: 'big text' }, value === 'third-party' ? 'Third party' : 'Self-declaration');
  else body = h('p', { class: `big ${typeof value === 'string' ? 'text' : ''}` }, show(def, value));
  return h('li', { class: wide ? 'tile wide' : 'tile' }, h('h3', {}, SHORT[id] ?? def.name), body);
}

async function render() {
  const asked = role, first = !main.querySelector('.hero');
  let p;
  try { p = await api(`/api/passports/${[gtin, lot, serial].filter(Boolean).join('/')}`, { role }); } catch (e) {
    main.replaceChildren(h('h1', {}, 'Passport not available'), h('p', {}, `${e.message}.`), h('p', {}, 'The passport may not be registered yet, or the address may be wrong.'));
    return;
  }
  if (asked !== role) return; // a newer choice is already loading
  const name = p.fields.productName?.value ?? gtin;
  const colour = tone(p.fields.pefcrCategory?.value);
  if (colour) document.body.classList.add(colour);
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.body).getPropertyValue('--tone').trim();
  document.title = `${name} | Digital Product Passport`;
  const key = KEY[role].filter((id) => p.fields[id]);
  const image = p.fields.productImage?.value;
  const hero = h('section', { class: first ? 'hero enter' : 'hero' },
    image && h('div', { class: 'hero-image' }, picture(image, name)),
    h('div', { class: 'hero-text' },
      h('p', { class: 'chips' }, tag({ item: 'Item passport', batch: 'Batch passport', model: 'Model view' }[p.level], 'level'), p.status && statusTag(p.status), p.status && !p.registry && tag('Not registered', 'warn')),
      h('h1', {}, name),
      h('div', { class: 'swing-tag' }, h('dl', { class: 'ids' }, [['GTIN', gtin], ['Lot', lot], ['Serial', serial]].filter(([, x]) => x).map(([k, x], i, all) => h('div', { class: i === all.length - 1 ? 'key' : '' }, h('dt', {}, k), h('dd', { class: 'id' }, x)))),
        p.registry && h('p', { class: 'fine' }, `Registered ${when(p.registry.registeredAt)}`))));
  const seen = h('p', { class: 'seen' }, `This is what ${WHO[role]} can see.`, p.withheld.length > 0 && ` ${p.withheld.length} data points are restricted.`);
  const highlights = h('ul', { class: 'tiles', 'aria-label': 'Highlights' }, KEY[role].filter((id) => p.fields[id]).map((id) => highlight(id, p.fields[id])));

  const blocks = ORDER[role].map((sid) => dict.sections.find((s) => s.id === sid)).map((s) => {
    const present = dict.fields.filter((f) => f.section === s.id && f.type !== 'image' && p.fields[f.id]);
    const hidden = p.withheld.filter((w) => w.section === s.id);
    if (!present.length && !hidden.length) return null;
    return h('details', { class: 'section' }, h('summary', {}, h('h2', {}, s.name)),
      present.length > 0 && h('dl', { class: 'facts' }, present.map((f) => h('div', {}, h('dt', {}, f.name, h('small', {}, `${p.fields[f.id].level} data`)), h('dd', {}, f.id === 'fibreComposition' ? parts(p.fields[f.id].value) : show(f, p.fields[f.id].value))))),
      hidden.length > 0 && h('div', { class: 'withheld' }, h('h3', {}, 'Restricted'), h('ul', {}, hidden.map((w) => h('li', {}, h('span', {}, w.name), tag(ACCESS[w.access], w.access))))));
  }).filter(Boolean);
  blocks.slice(0, 2).forEach((d) => { d.open = true; });

  const inspect = !readOnly && role === 'authority' && lot && h('section', { class: 'panel' }, h('h2', {}, 'Record an inspection'), h('form', { onsubmit: attempt(async (e) => {
    await api(`/api/batches/${gtin}/${lot}/events`, { role, method: 'POST', body: Object.fromEntries(new FormData(e.target)) });
    toast('Inspection recorded'); await render();
  }) }, h('label', { class: 'field' }, h('span', {}, 'Passport status'), h('select', { name: 'status' }, ['active', 'under investigation', 'withdrawn', 'recalled'].map((s) => h('option', { value: s, selected: s === p.status }, s)))),
    h('label', { class: 'field' }, h('span', {}, 'Inspection note'), h('textarea', { name: 'note', rows: 3, required: true, maxlength: '1000' })), h('button', {}, 'Record inspection')));
  const events = p.events?.length > 0 && h('section', { class: 'panel' }, h('h2', {}, 'Inspections'), h('ol', { class: 'log' }, p.events.slice().reverse().map((e) => h('li', {}, statusTag(e.status), ` ${e.note}`, h('div', { class: 'fine' }, `${when(e.at)} · ${e.by}`)))));
  const json = attempt(async () => {
    const id = [gtin, lot, serial].filter(Boolean);
    const res = await fetch(readOnly ? url(`/data/${role}/jsonld/${id.join('/')}.jsonld`) : location.pathname, { headers: { Accept: 'application/ld+json', ...(role !== 'public' && { Authorization: `Bearer demo-${role}` }) } });
    if (!res.ok) throw new Error('The data could not be downloaded');
    const a = h('a', { href: URL.createObjectURL(await res.blob()), download: `dpp-${[gtin, lot, serial].filter(Boolean).join('-')}.jsonld` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const share = readOnly && h('section', { class: 'panel share' }, h('img', { src: url(`/qr/${[gtin, lot, serial].filter(Boolean).join('-')}.png`), alt: `QR code for the ${name} passport`, class: 'qr' }),
    h('div', {}, h('h2', {}, 'Data carrier'), h('p', {}, 'On the garment, this QR code would be on the label. Scan it to open this passport on a phone.')));
  const notice = readOnly && h('p', { class: 'fine' }, 'This read-only demo has no login. The view switch shows what each role would see. A real passport system would keep restricted values on a server.');
  main.replaceChildren(hero, h('div', { class: 'content' }, ...[seen, highlights,
    !lot && h('p', { class: 'panel' }, 'This is the model view, as an online shop could show it before purchase. Batch data appears once a specific garment is assigned. ', p.batches.map((b) => [h('a', { href: url(`/01/${gtin}/10/${b}`) }, `Batch ${b}`), ' '])),
    h('div', { class: 'sections' }, blocks), events, inspect, share, notice, h('p', {}, h('button', { type: 'button', class: 'quiet', onclick: json }, 'Download as JSON-LD'))].filter(Boolean)));
}
render();
