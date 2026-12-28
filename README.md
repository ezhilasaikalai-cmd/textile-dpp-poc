# Textile DPP proof of concept

A working Digital Product Passport for textile apparel, built on the data points in the JRC *Study on DPP content for textile apparel products under ESPR* (file dated 13 May 2026). The study is a proposal ahead of the delegated act, so nothing here shows legal compliance. All companies, products, scores and certificates are invented.

## Run it

Needs Node.js 22 or newer. There is nothing to install.

```
node server.js      # http://localhost:4173
node --test         # tests
node lib/reset.js   # restore the demo data (restart the server afterwards)
```

To scan the QR codes with a phone, set `HOST=0.0.0.0` and `PUBLIC_BASE_URL=http://<your computer's IP>:4173` before starting. Do this only on a trusted network, because the demo logins are not secure.

## Read-only site

`node build-static.js` writes a read-only copy of the demo to `docs/`, which GitHub Pages serves at https://ezhilasaikalai-cmd.github.io/textile-dpp-poc/. Run it again after changing the app or the demo data. QR codes with the live address are in `docs/qr/`.

It always uses the demo data from `lib/seed.js`, never the local database. It has no editing and no server, so its role views are files prepared in advance: they show what each role would see, but do not protect anything. Use it for fictional data only.

To publish somewhere else, set `SITE_URL` before building.

## Demo script

1. **Passports**: the T-shirt shows an item-level passport with a serial number, and the jeans show a batch-level passport.
2. **Completeness check**: both products show all required data points filled. A passport with missing or wrong data cannot be registered (UC1). The tests cover this with an incomplete draft.
3. **View passport** on the Straight Leg Jeans, then change "View as". The location of the substance of concern appears for a recycler, and certificates appear for an authority (UC3, UC7, UC13).
4. As an authority, record an inspection and set the status to "recalled".
5. **Data dictionary**: filter the data points by access or granularity, and download them as CSV.

## How the study maps to the code

| Study | POC |
|---|---|
| Tables 5-8, 13, 14 | `lib/dictionary.js`. Validation, access, editor and passport are all driven by it |
| Granularity, inheritance (9.1) | Model, batch and optional item. The finest value wins, and values stored too coarsely are refused |
| Access rights (9.2) | `lib/access.js`, enforced on the server. Withheld fields are named, but their values are never sent |
| Verification scenarios (7.4) | A route per topic: third-party or self-declaration. It decides which fields are required |
| Registry and decentralised storage (9.3) | The mock registry stores only identifiers, commodity code, link, version and dates |
| Data carrier, interoperability | QR code with a GS1 Digital Link address. The same address returns JSON-LD to machines |

## Points in the study that need a decision

1. **SoC concentration**: Table 14 says public, but section 10 says detailed concentration ranges should be restricted. **Decided for this POC: keep it public**, as in Table 14.
2. **"Legitimate interest / Authority only"**: Table 14 leaves the choice open for five data points. The POC shows them to both. Change `POLICY` in `lib/access.js` to switch.
3. **Robustness test results**: Table 14 makes them public at batch level, but section 9.2.1 says public data should be at model level except for SoC.
4. **Recycled and organic amounts**: Table 13 says model level, but section 9.1 asks for verification data at batch level.
5. **Data types**: Tables 5-8 give `xsd:integer` for GTIN, weight and percentages. The POC uses strings for identifiers and decimals for quantities.
6. **Country of origin and manufacturing date**: the use cases need them, but Tables 5-8 leave them out. The POC adds them as voluntary fields.
7. **Conformity declarations and footprint benchmark values**: they are in Table 8, but mostly missing from Tables 13 and 14. The POC assumes their level and access.
8. **UC1 in Annex 1**: its action steps repeat the customs steps of UC2. The POC follows the UC1 scenario text.

"Required" in the POC means that the study does not mark the data point as voluntary. It is an interpretation, not a legal status.

## Hidden from the menus

- **Editor**: the Passports tab is view-only. The editor still opens at `/#/edit/<GTIN>` for model data and `/#/edit/<GTIN>/<lot>` for batch data.
- **Customs check (UC2)**: it has no page, but the server still offers it at `POST /api/customs-check`. The mock registry stays in use, because a passport is only public once it is registered.

## Product images

The three demo images are drawn illustrations, not photos. To use your own, open a model in the editor (see below) and choose "Add image" or "Replace image" (PNG, JPEG or WebP, up to 2 MB). The study has no image data point, so the POC treats it as voluntary, public and model-level.

## Not included

- Real authentication, electronic signatures, or a connection to the EU registry
- Scoring methods for robustness, recyclability and footprint. Values are typed in on placeholder scales (0-10, A-E)
- Checking certificates with their issuers, and collecting data from suppliers
- The 24 EU languages, retention and archiving, or linking passports after reuse or remanufacturing
- Approval of edits: changes to a registered passport are visible at once, and the list shows "Changed since registration"
