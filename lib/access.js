// Role-based visibility (study Table 14). Always applied on the server, so a
// restricted value never reaches a browser that may not see it.
export const POLICY = {
  // Table 14 marks some fields "Legitimate interest / Authority only" without choosing.
  // true: people with a legitimate interest see them. false: authorities only.
  dualVisibleToLegitimateInterest: true,
};

// Demo credentials. A real system would verify EU Digital Identity wallets,
// eIDAS certificates or tokens issued through the central registry.
export const DEMO_TOKENS = {
  'demo-operator': { role: 'operator', name: 'Economic operator' },
  'demo-legitimate': { role: 'legitimate', name: 'Recycler or repairer' },
  'demo-authority': { role: 'authority', name: 'Market surveillance or customs' },
};
export const PUBLIC = { role: 'public', name: 'Public' };

export function identify(header) {
  if (!header) return PUBLIC;
  const token = header.replace(/^Bearer\s+/i, '');
  return Object.hasOwn(DEMO_TOKENS, token) ? DEMO_TOKENS[token] : null;
}

export function canSee(role, access) {
  if (role === 'operator' || role === 'authority' || access === 'public') return true;
  if (role !== 'legitimate') return false;
  return access === 'legitimate' || (access === 'dual' && POLICY.dualVisibleToLegitimateInterest);
}

export function filterFields(resolved, byId, role) {
  const fields = {}, withheld = [];
  for (const [id, entry] of Object.entries(resolved)) {
    const def = byId[id];
    if (!canSee(role, def.access)) { withheld.push({ id, name: def.name, section: def.section, access: def.access }); continue; }
    const hidden = (def.columns ?? []).filter((c) => c.access && !canSee(role, c.access));
    if (!hidden.length || !entry.value.length) { fields[id] = entry; continue; }
    fields[id] = { ...entry, value: entry.value.map((row) => Object.fromEntries(Object.entries(row).filter(([k]) => !hidden.some((c) => c.id === k)))) };
    for (const c of hidden) withheld.push({ id: `${id}.${c.id}`, name: c.dataPoint ?? c.name, section: def.section, access: c.access });
  }
  return { fields, withheld };
}
