// The read-only site (build-static.js) adds this tag. It holds the folder the site is served from.
const base = document.querySelector('meta[name="dpp-base"]')?.content;
export const readOnly = base !== undefined;
export const url = (path) => (base ?? '') + path;
export const localPath = () => location.pathname.slice((base ?? '').length);

export const ACCESS = { public: 'Public', legitimate: 'Legitimate interest', authority: 'Authority only', dual: 'Legitimate interest / Authority' };

// Builds elements with text nodes, never HTML strings, so passport data cannot inject markup.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

export async function api(path, { role, method = 'GET', body } = {}) {
  if (readOnly) {
    const res = await fetch(url(`/data/${role ?? 'public'}${path.replace('/api', '')}.json`));
    if (!res.ok) throw new Error('No published passport for this identifier');
    return res.json();
  }
  const res = await fetch(path, { method, body: body instanceof Blob ? body : body && JSON.stringify(body), headers: role && role !== 'public' ? { Authorization: `Bearer demo-${role}` } : {} });
  if (res.headers.get('content-type')?.startsWith('image/svg')) return res.text();
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status });
  return data;
}

let timer;
export function toast(message, bad) {
  const t = document.getElementById('toast');
  t.textContent = message; t.className = bad ? 'show bad' : 'show';
  clearTimeout(timer); timer = setTimeout(() => { t.className = ''; }, 5000);
}
export const attempt = (fn) => async (event) => {
  event?.preventDefault?.();
  try { await fn(event); } catch (e) { toast(e.message, true); }
};

export const tag = (text, kind = '') => h('span', { class: `tag ${kind}` }, text);
export const when = (iso) => new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
export const statusTag = (s) => tag(s[0].toUpperCase() + s.slice(1), s === 'active' ? 'good' : 'bad');

export function table(heads, rows) {
  // On phones each row becomes a card, and CSS shows these names beside the values.
  for (const row of rows) [...row.children].forEach((c, i) => { if (c.tagName === 'TD') c.dataset.label = heads[i]; });
  return h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, heads.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows)));
}

// Each product type has its own colour. The rest use the neutral default in styles.css.
export const tone = (category) => ({ 'T-shirts': 'tone-moss', 'Pants and shorts': 'tone-marigold' })[category] ?? '';
export const bar = (percent) => { const fill = h('span'); fill.style.width = `${Math.max(0, Math.min(100, percent))}%`; return h('div', { class: 'bar-track', 'aria-hidden': 'true' }, fill); };

export const picture = (src, alt, cls) => h('img', { src: src.startsWith('/') ? url(src) : src, alt, class: cls });

export function show(def, value) {
  if (def.type === 'boolean') return value ? 'Yes' : 'No';
  if (def.type === 'list') {
    if (!value.length) return def.allowNone;
    return h('div', { class: 'entries' }, value.map((r) => {
      const [first, ...rest] = def.columns.filter((c) => r[c.id] !== undefined && r[c.id] !== '');
      return h('div', { class: 'entry' }, h('strong', {}, String(r[first.id])), h('dl', {}, rest.map((c) => h('div', {}, h('dt', {}, c.name), h('dd', {}, `${r[c.id]}${c.type === 'percent' && !c.name.includes('%') ? ' %' : ''}`)))));
    }));
  }
  if (def.type === 'uri' || def.type === 'contact') {
    if (/^https?:\/\//i.test(value)) return h('a', { href: value, rel: 'noopener noreferrer', target: '_blank' }, value);
    if (/^[^\s@]+@[^\s@]+$/.test(value)) return h('a', { href: `mailto:${value}` }, value);
  }
  if (def.unit === '%') return `${value} %`;
  return def.unit ? `${value} ${def.unit}` : String(value);
}
