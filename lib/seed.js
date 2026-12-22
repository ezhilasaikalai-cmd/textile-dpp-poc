// Fictional demo data. All companies, results and scores are invented.
// Identifiers use GS1 prefix 952, which GS1 sets aside for demonstrations.
import { gs1CheckDigit } from './validate.js';
const id = (body) => body + gs1CheckDigit(body);

export const DEMO = {
  tee: id('952100000101'), jeans: id('952100000202'), jacket: id('952100000303'),
  brand: id('952200000001'), teeFactory: id('952200000002'),
  mill: id('952200000011'), jeansFactory: id('952200000012'), importer: id('952200000021'),
};

export function seed(store) {
  const by = 'Demo data';
  const D = DEMO;

  store.createModel(D.tee, 'Everyday Crew T-shirt', by);
  store.updateFields(D.tee, null, {
    productImage: '/images/t-shirt.svg', esprCategory: 'Knitted', pefcrCategory: 'T-shirts', hsCode: '610910',
    fibreComposition: [{ part: 'Main fabric', fibre: 'Cotton', percent: 95 }, { part: 'Main fabric', fibre: 'Elastane', percent: 5 }],
    robustnessScore: 7.2, robustnessRoute: 'self-declaration',
    recyclabilityScore: 6.5, recyclabilityRoute: 'self-declaration', recyclabilityDeclaration: 'DoC-RC-2026-014',
    recycledContent: 20, recycledRoute: 'self-declaration', recycledAmount: 0.032,
    organicContent: 75, organicRoute: 'third-party', euEcolabel: false,
    pcfClass: 'B', footprintRoute: 'self-declaration', pcfAbsolute: 14.8, pcfBenchmark: 82, weight: 0.165,
    footprintParameters: 'Demo values. Spinning and knitting: supplier energy data 2025. Dyeing: PEFCR default dataset. Transport: PEFCR default scenario.',
    footprintDeclaration: 'DoC-PCF-2026-014',
    careInstructions: 'Machine wash at 30 °C with similar colours. Do not bleach. Line dry. Iron at low temperature. Do not dry clean.',
    repairInstructions: 'https://example.com/repair/crew-t-shirt', repairContact: 'repairs@example.com', warrantyMonths: 36,
  }, by);
  store.createBatch(D.tee, 'PT26-0418', by);
  store.updateFields(D.tee, 'PT26-0418', {
    manufacturerInEu: true, manufacturerId: D.brand, manufacturerEori: 'PT952000001', manufacturerName: 'Linha Clara Têxteis (demo)',
    manufacturerAddress: 'Rua do Exemplo 12, 4750-000 Barcelos, Portugal', manufacturerContact: 'compliance@example.com', facilityId: D.teeFactory,
    countryOfOrigin: 'Portugal', manufacturingDate: '2026-04-18',
    visualInspection: 4, spirality: 2.8, dimensionalChange: -3.5, robustnessDeclaration: 'DoC-RB-2026-0418',
    soc: [], recycledOrigin: 'Pre-consumer', weightExclTrims: 0.16, recycledDeclaration: 'DoC-RCY-2026-0418', organicCertificate: 'DEMO-ORG-88120',
  }, by);
  store.addItem(D.tee, 'PT26-0418', 'A000123', by);
  store.register(D.tee, 'PT26-0418', by);

  store.createModel(D.jeans, 'Straight Leg Jeans', by);
  store.updateFields(D.jeans, null, {
    productImage: '/images/jeans.svg', esprCategory: 'High denim product', pefcrCategory: 'Pants and shorts', hsCode: '620342', taricCode: '6203423100',
    fibreComposition: [
      { part: 'Main fabric', fibre: 'Cotton', percent: 79 }, { part: 'Main fabric', fibre: 'Polyester', percent: 19 }, { part: 'Main fabric', fibre: 'Elastane', percent: 2 },
      { part: 'Pocket lining', fibre: 'Polyester', percent: 65 }, { part: 'Pocket lining', fibre: 'Cotton', percent: 35 }],
    components: [{ component: 'Fly button', gtin: id('952100000901'), spec: 'Brass, 17 mm shank button' }, { component: 'Zip', gtin: id('952100000902'), spec: 'Metal, 14 cm, closed end' }],
    robustnessScore: 8.1, robustnessRoute: 'third-party', robustnessCertificate: 'DEMO-LAB-RB-5521',
    recyclabilityScore: 4.3, recyclabilityRoute: 'third-party', recyclabilityCertificate: 'DEMO-LAB-RC-5522',
    recycledContent: 19, recycledRoute: 'third-party',
    pcfClass: 'C', footprintRoute: 'third-party', footprintCertificate: 'DEMO-PCF-9917', weight: 0.68,
    careInstructions: 'Wash inside out at 30 °C. Wash dark colours separately. Do not bleach. Do not tumble dry. Iron at medium temperature.',
    repairContact: 'https://example.com/jeans-repair',
  }, by);
  store.createBatch(D.jeans, 'TR26-1107', by);
  store.updateFields(D.jeans, 'TR26-1107', {
    manufacturerInEu: false, manufacturerId: D.mill, manufacturerName: 'Mavi Örnek Denim (demo)', manufacturerAddress: 'Örnek Cad. 5, 16000 Bursa, Türkiye',
    manufacturerContact: 'export@example.com', facilityId: D.jeansFactory,
    importerId: D.importer, importerEori: 'NL952000021', importerName: 'Noordkade Apparel Import (demo)', importerAddress: 'Voorbeeldkade 21, 3011 AA Rotterdam, Netherlands', importerContact: 'dpp@example.com',
    countryOfOrigin: 'Türkiye', manufacturingDate: '2026-11-07', recycledOrigin: 'Post-consumer', recycledCertificate: 'DEMO-GRS-30471',
    soc: [{ name: 'Octamethylcyclotetrasiloxane (D4)', ec: '209-136-7', cas: '556-67-2', location: 'Silicone softener finish on main fabric', concentration: 0.02, safeUse: 'The identification of the substance is enough to allow safe use.', eol: 'Tell the recycler about the silicone finish before chemical recycling.' }],
    commercialEntries: [{ label: 'Carton code', value: 'NK-TR-1107-A' }],
  }, by);
  store.register(D.jeans, 'TR26-1107', by);

  // A draft with deliberate gaps and errors, to show the completeness check.
  store.createModel(D.jacket, 'City Rain Jacket', by);
  store.updateFields(D.jacket, null, {
    productImage: '/images/rain-jacket.svg', esprCategory: 'Woven', pefcrCategory: 'Jackets and coats', hsCode: '620140',
    fibreComposition: [{ part: 'Shell', fibre: 'Polyester', percent: 97 }],
    robustnessScore: 6, robustnessRoute: 'self-declaration', recyclabilityScore: 5.1, recyclabilityRoute: 'self-declaration',
    recycledContent: 50, recycledRoute: 'self-declaration', recycledAmount: 0.15, warrantyMonths: 24,
  }, by);
  store.createBatch(D.jacket, 'VN26-0902', by);
  store.updateFields(D.jacket, 'VN26-0902', {
    manufacturerInEu: false, manufacturerId: D.mill, manufacturerName: 'Vi Du Garment (demo)', countryOfOrigin: 'Viet Nam', weightExclTrims: 0.42,
  }, by);
}
