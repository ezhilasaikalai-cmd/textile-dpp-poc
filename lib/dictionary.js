// The JRC study's data points (Tables 5-8) with the granularity (Table 13)
// and access rights (Table 14) it recommends. Everything else in the POC -
// validation, access filtering, the editor and the passport - reads this file.
//
// level       model | batch | item      coarsest level at which a value may be stored
// access      public | legitimate | authority | dual
//             ("dual" = the study's "Legitimate interest / Authority only")
// obligation  required | conditional | voluntary | control
//             ("control" = POC switch that decides which conditional fields apply)
// source      study table, or "POC" when the study has no such data point
// note        where the POC had to interpret, or deviates from, the study

export const LEVELS = ['model', 'batch', 'item'];

export const SECTIONS = [
  ['identification', 'Identification and classification'],
  ['operators', 'Economic operators and facility'],
  ['material', 'Material'],
  ['robustness', 'Robustness'],
  ['chemical', 'Substances of concern'],
  ['recyclability', 'Recyclability'],
  ['recycled', 'Recycled content'],
  ['otherlaw', 'Organic content and EU Ecolabel'],
  ['footprint', 'Product footprint'],
  ['manuals', 'Care, repair and guarantee'],
  ['commercial', 'Voluntary commercial entries'],
].map(([id, name]) => ({ id, name }));

const has = (x) => x !== undefined && x !== null && x !== '';
const self = (k) => (v) => v[k] === 'self-declaration';
const third = (k) => (v) => v[k] === 'third-party';
const ROUTES = ['self-declaration', 'third-party'];
const DECIMAL = 'Study lists xsd:integer. Stored as decimal, because integers cannot hold values such as 0.18 kg or 4.5 %.';
const IDSTR = 'Study lists xsd:integer. Stored as string, because integers drop leading zeros.';
const ASSUMED = 'Not listed in Tables 13 and 14. Level and access are POC assumptions.';
const SCALE = 'The scoring method is still to be set by the delegated act. The 0-10 scale is a placeholder.';

const f = (section, id, name, type, level, access, obligation, source, espr, method, readiness, extra = {}) =>
  ({ id, section, name, type, level, access, obligation, source, espr, method, readiness, ...extra });

const certificate = (section, id, topic, level, route, active = () => true, note) =>
  f(section, id, `${topic}: conformity certification`, 'string', level, 'authority', 'conditional', 'Table 8', 'Annex III(e)',
    'Verification rules to be specified in the delegated act', 'See Table 8',
    { when: (v) => active(v) && third(route)(v), condition: 'Third-party verification route', ...(note && { note }) });
const declaration = (section, id, topic, level, route, active = () => true, note = ASSUMED) =>
  f(section, id, `${topic}: conformity declaration`, 'string', level, 'authority', 'conditional', 'Table 8', 'Annex III(e)',
    'Verification rules to be specified in the delegated act', 'See Table 8',
    { when: (v) => active(v) && self(route)(v), condition: 'Self-declaration route', ...(note && { note }) });
const route = (section, id, topic, when, condition) =>
  f(section, id, `${topic}: verification route`, 'enum', 'model', 'authority', when ? 'conditional' : 'control', 'Section 7.4', 'Annex III(e)',
    'Third-party verification or self-declaration', '-',
    { options: ROUTES, control: true, ...(when && { when, condition }), note: 'POC switch for the two verification scenarios in section 7.4.' });

const operator = (prefix, label, espr, when, condition) => {
  const c = when ? { when, condition } : {};
  const o = when ? 'conditional' : 'required';
  return [
    f('operators', `${prefix}Id`, `${label}: unique operator identifier`, 'gln', 'batch', 'public', prefix === 'other' ? 'voluntary' : o, 'Table 6', espr,
      'Party GLN or equivalent, compliant with prEN18219', 'High', { ...(prefix === 'other' ? {} : c), note: IDSTR }),
    f('operators', `${prefix}Eori`, `${label}: EORI`, 'eori', 'batch', 'public', prefix === 'importer' ? 'conditional' : 'voluntary', 'Table 6', espr,
      'Economic Operators Registration and Identification', 'High', prefix === 'importer' ? c : { condition: 'If available' }),
    f('operators', `${prefix}Name`, `${label}: name`, 'string', 'batch', 'public', o, 'Table 6', espr, 'Free text', 'High', c),
    f('operators', `${prefix}Address`, `${label}: postal address`, 'string', 'batch', 'public', o, 'Table 6', espr, 'Free text, ISO/IEC 6523', 'High', c),
    f('operators', `${prefix}Contact`, `${label}: contact`, 'contact', 'batch', 'authority', o, 'Table 6', espr, 'Email or other electronic means', 'High', c),
  ];
};
const outsideEu = (v) => v.manufacturerInEu === false;
const recycled = (v) => v.recycledContent > 0;
const organic = (v) => v.organicContent > 0;

export const FIELDS = [
  // Table 5
  f('identification', 'upi', 'Unique product ID', 'string', 'item', 'public', 'voluntary', 'Table 5', 'Annex III(b)', 'SGTIN or equivalent, compliant with prEN18219', 'Very low', { derived: true, note: IDSTR }),
  f('identification', 'batchId', 'Batch ID', 'string', 'batch', 'public', 'required', 'Table 5', 'Annex III(b)', 'GTIN + lot number or equivalent, compliant with prEN18219', 'Medium', { derived: true, note: IDSTR }),
  f('identification', 'modelId', 'Model ID', 'string', 'model', 'public', 'required', 'Table 5', 'Annex III(c)', 'GTIN-13 or equivalent, compliant with prEN18219', 'High', { derived: true, note: IDSTR }),
  f('identification', 'productName', 'Product name', 'string', 'model', 'public', 'required', 'POC', '-', 'Free text', '-', { note: 'Mentioned in section 2.1.2.2, but not a data point in Table 5.' }),
  f('identification', 'productImage', 'Product image', 'image', 'model', 'public', 'voluntary', 'POC', '-', 'PNG, JPEG or WebP file', '-', { note: 'Not a data point in the study. Added to help people recognise the garment, for example at resale (section 7 allows voluntary information that promotes resale).' }),
  f('identification', 'esprCategory', 'Product ESPR category', 'enum', 'model', 'public', 'required', 'Table 5', 'Scope of the DA', 'ESPR classification', 'Medium', { options: ['Knitted', 'Woven', 'High denim product'] }),
  f('identification', 'pefcrCategory', 'Product PEFCR category', 'enum', 'model', 'public', 'required', 'Table 5', 'Scope of the DA', 'PEFCR for apparel and footwear', 'Medium', { options: ['T-shirts', 'Shirts and blouses', 'Sweaters and mid-layers', 'Jackets and coats', 'Pants and shorts', 'Dresses, skirts and jumpsuits', 'Leggings, stockings, tights and socks', 'Underwear', 'Swimwear', 'Textile apparel accessories'] }),
  f('identification', 'hsCode', 'Commodity code: HS', 'hs', 'model', 'public', 'required', 'Table 5', 'Annex III(d)', 'WCO Harmonized System, 6 digits', 'Very high', { note: IDSTR }),
  f('identification', 'taricCode', 'Commodity code: TARIC', 'taric', 'model', 'public', 'conditional', 'Table 5', 'Annex III(d)', 'TARIC, 10 digits', 'Very high', { when: outsideEu, condition: 'Imported products', note: 'The study does not say when TARIC applies. The POC asks for it on imports only.' }),
  f('identification', 'countryOfOrigin', 'Country of origin', 'string', 'batch', 'public', 'voluntary', 'POC', '-', 'Place of making-up', '-', { note: 'Needed by UC1-UC4, UC6, UC7 and UC11, but left to the Textile Labelling Regulation revision, so it is absent from Tables 5-8.' }),
  f('identification', 'manufacturingDate', 'Manufacturing date', 'date', 'batch', 'authority', 'voluntary', 'POC', '-', 'ISO 8601 date', '-', { note: 'Needed by UC5 (fast-fashion metrics), but absent from Tables 5-8. Access is a POC assumption.' }),

  // Table 6
  f('operators', 'manufacturerInEu', 'Manufacturer established in the EU', 'boolean', 'batch', 'public', 'control', 'POC', '-', 'Yes or no', '-', { control: true, note: 'POC switch: "No" makes the importer fields required.' }),
  ...operator('manufacturer', 'Manufacturer', 'Annex III(g)'),
  f('operators', 'facilityId', 'Unique facility identifier', 'gln', 'batch', 'public', 'required', 'Table 6', 'Annex III(i)', 'GLN or equivalent, compliant with prEN18219', 'High', { note: IDSTR }),
  ...operator('importer', 'Importer', 'Annex III(j)', outsideEu, 'Manufacturer not established in the EU'),
  ...operator('other', 'Other responsible operator', 'Annex III(k)', (v) => has(v.otherId), 'When another operator is responsible'),

  // Table 7 and Table 8
  f('material', 'fibreComposition', 'Fibre composition', 'list', 'model', 'public', 'required', 'Table 7', 'Annex I(d), Annex III(a)', 'Textile Labelling Regulation (clean dry mass)', 'Very high', { columns: [{ id: 'part', name: 'Part', type: 'string' }, { id: 'fibre', name: 'Fibre', type: 'string', required: true }, { id: 'percent', name: '% by weight', type: 'percent', required: true }] }),
  f('material', 'components', 'Components specification', 'list', 'model', 'public', 'voluntary', 'Table 7', 'Art 7(2)(b), Annex I(b)', 'GTIN-13 or equivalent, compliant with prEN18219', 'Medium', { columns: [{ id: 'component', name: 'Component', type: 'string', required: true }, { id: 'gtin', name: 'GTIN', type: 'gtin' }, { id: 'spec', name: 'Specification', type: 'string' }], note: 'De-prioritised by the study: missing information is not a main barrier to repair.' }),

  f('robustness', 'robustnessScore', 'Robustness score', 'score', 'model', 'public', 'required', 'Table 7', 'Art 7(2)(b), Annex I(a)', 'To be proposed under the delegated act', 'Medium', { unit: '/ 10', note: SCALE }),
  route('robustness', 'robustnessRoute', 'Robustness'),
  ...[['visualInspection', 'Visual inspection', 'ISO 15487', 'grade'], ['spirality', 'Spirality', 'ISO 16322-3', '%'], ['dimensionalChange', 'Dimensional change', 'ISO 3759', '%']].map(([id, name, iso, unit]) =>
    f('robustness', id, name, 'decimal', 'batch', 'public', 'conditional', 'Table 8', 'Art 7(2)(b), Annex I(a), III(e)', `Test results ${iso}`, 'Medium', { unit, when: self('robustnessRoute'), condition: 'Self-declaration route', levelIf: (v) => (third('robustnessRoute')(v) ? 'model' : 'batch'), levelText: 'Batch (self-declaration) / Model (third-party)', note: 'Public in Table 14 at batch level, although section 9.2.1 says public data should be at model level except for SoC.' })),
  { ...certificate('robustness', 'robustnessCertificate', 'Robustness', 'model', 'robustnessRoute') },
  declaration('robustness', 'robustnessDeclaration', 'Robustness', 'batch', 'robustnessRoute'),

  f('chemical', 'soc', 'Substances of concern (SoC)', 'list', 'batch', 'public', 'required', 'Table 7', 'Art 7(5), Annex I(f)', 'IUPAC or other name, EC number, CAS number', 'Low', {
    allowNone: 'No substances of concern present',
    columns: [
      { id: 'name', name: 'Substance', type: 'string', required: true },
      { id: 'ec', name: 'EC number', type: 'ec' },
      { id: 'cas', name: 'CAS number', type: 'cas' },
      { id: 'location', name: 'Location in product', type: 'string', required: true, access: 'legitimate', dataPoint: 'Location of the SoC' },
      { id: 'concentration', name: 'Max. % w/w', type: 'percent', required: true, dataPoint: 'Concentration of SoC', note: 'Public in Table 14, but the conclusions (section 10) say detailed concentration ranges should be restricted. The POC follows Table 14.' },
      { id: 'safeUse', name: 'Safe use', type: 'string', required: true, dataPoint: 'Relevant instructions for the safe use' },
      { id: 'eol', name: 'Disassembly and end of life', type: 'string', required: true, access: 'legitimate', dataPoint: 'Information for disassembly, reuse, recycling and EoL management' },
    ],
    note: 'Report the worst case across all colours in the batch (section 9.1).' }),

  f('recyclability', 'recyclabilityScore', 'Recyclability score', 'score', 'model', 'public', 'required', 'Table 7', 'Annex I(d), III(a)', 'To be proposed under the delegated act', 'Medium', { unit: '/ 10', note: SCALE }),
  route('recyclability', 'recyclabilityRoute', 'Recyclability'),
  certificate('recyclability', 'recyclabilityCertificate', 'Recyclability', 'model', 'recyclabilityRoute'),
  declaration('recyclability', 'recyclabilityDeclaration', 'Recyclability', 'model', 'recyclabilityRoute'),

  f('recycled', 'recycledContent', 'Recycled content', 'percent', 'model', 'public', 'required', 'Table 7', 'Annex I(h)', '% w/w, to be proposed under the delegated act (based on ISO 14021:2016)', 'Medium', { unit: '%', note: DECIMAL }),
  f('recycled', 'recycledOrigin', 'Origin of the recycled content', 'enum', 'batch', 'public', 'conditional', 'Table 7', 'Annex I(h)', 'Post-industrial, pre-consumer or post-consumer waste', 'Low', { options: ['Post-industrial', 'Pre-consumer', 'Post-consumer', 'Mixed'], when: recycled, condition: 'Recycled content above 0 %', note: 'ESPR and ISO 14021 terms differ: "pre-consumer" in ISO is "post-industrial" in ESPR (study footnote 45). Convert values taken from GRS or RCS certificates.' }),
  route('recycled', 'recycledRoute', 'Recycled content', recycled, 'Recycled content above 0 %'),
  f('recycled', 'weightExclTrims', 'Weight excluding trims', 'decimal', 'batch', 'dual', 'conditional', 'Table 8', 'Annex I(h), III(e)', 'kg, EN ISO 80000-1, clean dry mass', 'High', { unit: 'kg', when: (v) => (recycled(v) && self('recycledRoute')(v)) || (organic(v) && self('organicRoute')(v)), condition: 'Self-declared recycled or organic content', note: DECIMAL }),
  f('recycled', 'recycledAmount', 'Amount of recycled material', 'decimal', 'model', 'dual', 'conditional', 'Table 8', 'Annex I(h), III(e)', 'kg, based on ISO 14021:2016', 'Medium', { unit: 'kg', when: (v) => recycled(v) && self('recycledRoute')(v), condition: 'Self-declaration route', note: 'Table 13 says model, while the text of section 9.1 asks for verification data at batch level. The POC follows Table 13 and accepts batch values.' }),
  certificate('recycled', 'recycledCertificate', 'Recycled content', 'batch', 'recycledRoute', recycled),
  declaration('recycled', 'recycledDeclaration', 'Recycled content', 'batch', 'recycledRoute', recycled),

  f('otherlaw', 'organicContent', 'Organic content', 'percent', 'model', 'public', 'voluntary', 'Table 7', 'Annex III(a)', '% w/w, in compliance with Regulation (EU) 2018/848', 'Medium/low', { unit: '%', note: DECIMAL }),
  route('otherlaw', 'organicRoute', 'Organic content', organic, 'Organic content declared'),
  f('otherlaw', 'organicAmount', 'Amount of organic material', 'decimal', 'model', 'dual', 'conditional', 'Table 8', 'Annex III(e)', 'kg, in compliance with Regulation (EU) 2018/848', 'Medium/low', { unit: 'kg', when: (v) => organic(v) && self('organicRoute')(v), condition: 'Self-declaration route', note: 'Same Table 13 versus section 9.1 tension as the amount of recycled material.' }),
  certificate('otherlaw', 'organicCertificate', 'Organic content', 'batch', 'organicRoute', organic),
  declaration('otherlaw', 'organicDeclaration', 'Organic content', 'batch', 'organicRoute', organic),
  f('otherlaw', 'euEcolabel', 'EU Ecolabel', 'boolean', 'model', 'public', 'voluntary', 'Table 7', 'Annex III(a)', 'EU Ecolabel', 'Low'),

  f('footprint', 'pcfClass', 'Product carbon footprint: class of performance', 'enum', 'model', 'public', 'conditional', 'Table 7', 'Annex I(n)', 'To be proposed under the delegated act (PEFCR, climate change)', 'Very low', { options: ['A', 'B', 'C', 'D', 'E'], when: (v) => !has(v.pefClass), condition: 'Carbon or environmental footprint class', note: 'Classes are still to be developed. A-E is a placeholder. The study asks for carbon or environmental footprint, so the POC requires at least one.' }),
  f('footprint', 'pefClass', 'Product environmental footprint: class of performance', 'enum', 'model', 'public', 'conditional', 'Table 7', 'Annex I(n)', 'To be proposed under the delegated act (PEFCR, single score)', 'Very low', { options: ['A', 'B', 'C', 'D', 'E'], when: (v) => !has(v.pcfClass), condition: 'Carbon or environmental footprint class' }),
  route('footprint', 'footprintRoute', 'Footprint'),
  ...[['pcf', 'Product carbon footprint', 'kg CO₂e/kg', 'climate change'], ['pef', 'Product environmental footprint', 'points/kg', 'single score']].flatMap(([p, name, unit, cat]) => {
    const when = (v) => has(v[`${p}Class`]) && self('footprintRoute')(v);
    return [
      f('footprint', `${p}Absolute`, `${name}: absolute value`, 'decimal', 'model', 'dual', 'conditional', 'Table 8', 'Annex I(n), III(e)', `PEFCR, ${cat}`, 'Very low', { unit, when, condition: 'Self-declaration route', note: DECIMAL }),
      f('footprint', `${p}Benchmark`, `${name}: compared to benchmark`, 'decimal', 'model', 'dual', 'conditional', 'Table 8', 'Annex I(n), III(e)', `% of the PEFCR benchmark, ${cat}`, 'Very low', { unit: '%', when, condition: 'Self-declaration route', note: ASSUMED }),
    ];
  }),
  f('footprint', 'footprintParameters', 'Footprint calculation parameters', 'text', 'model', 'dual', 'conditional', 'Table 13', 'Annex III(e)', 'To be specified in the delegated act', '-', { when: self('footprintRoute'), condition: 'Self-declaration route' }),
  f('footprint', 'weight', 'Weight (final product, including trims)', 'decimal', 'model', 'public', 'conditional', 'Table 8', 'Annex III(e)', 'kg, EN ISO 80000-1, aligned with the PEFCR', 'High', { unit: 'kg', when: self('footprintRoute'), condition: 'Self-declaration route', note: DECIMAL }),
  certificate('footprint', 'footprintCertificate', 'Footprint', 'model', 'footprintRoute', undefined, ASSUMED),
  declaration('footprint', 'footprintDeclaration', 'Footprint', 'model', 'footprintRoute', undefined, null),

  f('manuals', 'careInstructions', 'Care instructions', 'text', 'model', 'public', 'required', 'Table 7', 'Annex III(a)(f)', 'Textile Labelling Regulation, ISO 21600:2019', 'High', { note: 'Depends on the revision of the Textile Labelling Regulation.' }),
  f('manuals', 'repairInstructions', 'Repair instructions', 'uri', 'model', 'public', 'voluntary', 'Table 7', 'Art 7(2)(b), Annex I(b)', 'Web page link', 'Low'),
  f('manuals', 'repairContact', 'Repair services offered by the brand', 'contact', 'model', 'public', 'voluntary', 'Table 7', 'Art 7(2)(b), Annex I(b)', 'Free text, ISO/IEC 6523', 'Medium'),
  f('manuals', 'warrantyMonths', 'Commercial guarantee of durability', 'integer', 'model', 'public', 'voluntary', 'Table 7', 'Art 7(2)(b), Annex I(a)', 'ISO 22059:2020, Consumer Rights Directive', 'Medium', { unit: 'months', condition: 'If longer than the 2-year legal minimum' }),

  f('commercial', 'commercialEntries', 'Commercial entries', 'list', 'batch', 'legitimate', 'voluntary', 'Section 7', '-', 'Logistical codes, payment terms, technical specifications', '-', { columns: [{ id: 'label', name: 'Label', type: 'string', required: true }, { id: 'value', name: 'Value', type: 'string', required: true }], note: 'The study bars voluntary sustainability claims here, to prevent greenwashing.' }),
];

export const BY_ID = Object.fromEntries(FIELDS.map((x) => [x.id, x]));
export const minLevel = (field, values) => (field.levelIf ? field.levelIf(values) : field.level);
// Functions disappear in JSON, which leaves exactly the public metadata.
export const publicDictionary = () => ({ sections: SECTIONS, fields: FIELDS });
