# SettleDesk Backend

Express API for the SettleDesk frontend. It verifies GST submission uploads and stores submission records and original files on the local filesystem.

## Run locally

In one terminal:

```sh
npm install
npm run dev
```

The API listens on `http://localhost:4000` by default. Set `PORT` to change it.
Run the frontend Vite development server separately; its `/api` requests proxy to this backend.

## Endpoints

- `GET /api/health` checks backend availability.
- `GET /api/submissions?gstin=...&customerName=...` lists submissions matching either filter.
- `POST /api/submissions/verify-and-submit` accepts multipart form fields and repeated `files` entries; it verifies the GSTIN and required documents before saving.
- `DELETE /api/submissions/:id` removes a submission and its uploaded files.

Submissions are stored in `data/submissions.json`; uploaded files are stored under `uploads/`. This local-file persistence is suitable for development, not concurrent or production deployments.

## Upload validation scope

CSV and Excel GST registers must contain invoice number, date, taxable value, and GST tax amount columns, plus complete invoice rows. Negative values are accepted for identified credit notes, and zero-rated/exempt rows may have no tax amount. Workbook instructions, summaries, totals, and note rows are not treated as invoice records. GST JSON must contain a valid-format GSTIN, filing period, and invoice records with taxable and tax amounts. Readable PDFs must contain a valid-format GSTIN, invoice number, date, taxable value, and tax amount; scanned/image-only PDFs are not verified.

These are structural plausibility checks, not proof that a document is authentic or that its tax calculations are legally correct. They do not query GSTN or replace Chartered Accountant review.
