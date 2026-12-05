# SettleDesk

SettleDesk is a development prototype for a GST service portal for Indian businesses. Customers can browse GST services, upload supporting documents, and track submissions. The current implementation focuses on intake and structural document checks; it does not prepare or file GST returns.

## Project status

- The Accounting > Tax & GST catalog is interactive. Other catalog areas are marked as coming soon.
- The frontend and backend run as separate development servers and communicate through `/api`.
- The sign-in and sign-up screens are demo-only. They do not authenticate users or create protected accounts.
- Submission records and original uploads are stored on the backend machine's local filesystem.
- There is no GSTN integration, automated tax computation, AI extraction, payment processing, or Chartered Accountant workflow in the current code.

## Technology and architecture

| Area | Technology | Responsibility |
| --- | --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS | Demo login, service catalog, upload experience, and submission list |
| Backend | Node.js, Express, TypeScript | REST API, server-side request and file validation, and local persistence |
| CSV and Excel parsing | `xlsx` | Read tabular register data and workbook sheets |
| PDF parsing | `pdf-parse` | Extract text from readable PDFs for structural checks |
| Persistence | JSON file and local files | Store submission metadata and original uploaded documents |

### Directory map

```text
backend/
  src/server.ts       Express routes, upload limits, and request handling
  src/verifier.ts     Service rules and server-side document verification
  src/store.ts        Local JSON and upload-file persistence
  data/               Runtime submission records (generated locally)
  uploads/            Runtime uploaded files (generated locally)
frontend/
  src/App.tsx         Application state and main navigation
  src/components/    Login, catalog, upload, and submissions screens
  src/utils/api.ts    Frontend API client
  src/utils/docValidation.ts
                      Browser-side file inspection and service readiness
  vite.config.ts      Vite development server and /api proxy
```

## End-to-end submission flow

1. A user enters the demo flow and chooses a service from the static catalog.
2. The browser inspects selected files, suggests document categories, and checks whether the service's required categories are present.
3. The frontend sends the business details, filing period, notes, file categories, and files to the backend as multipart form data.
4. The backend validates the GSTIN format, request fields, file/category count, and document contents. Backend validation is authoritative; browser checks are only an early user aid.
5. On acceptance, the backend creates a submission with a `received` status, saves its metadata and files locally, and returns it to the frontend.
6. The submissions screen loads matching requests from the API and supports deletion.

The visible service catalog describes intended service deliverables. Accepting a submission only records and structurally checks the supplied documents; it does not create those deliverables or submit a return to the government.

## Services and required documents

The current server-side service rules are defined in `backend/src/verifier.ts`:

| Service | Required categories | Recommended categories |
| --- | --- | --- |
| Monthly GST Return (GSTR-1 + GSTR-3B) | Sales Register, Purchase Invoices | GSTR-2B JSON/Excel |
| GSTR-2B ITC Reconciliation & Filing | Purchase Invoices, GSTR-2B JSON/Excel | None |
| Quarterly QRMP Filing (IFF + GSTR-3B) | Sales Register, Purchase Invoices | None |
| Annual GST Return (GSTR-9) | Sales Register, Purchase Invoices, GSTR-2B JSON/Excel | Bank Statement |

Supported document categories are Sales Register, Purchase Invoices, GSTR-2B JSON/Excel, Bank Statement, and Other.

## Document checks

The browser and server inspect supported CSV, Excel (`.xlsx` and `.xls`), JSON, and PDF files. The server applies service rules and performs the final checks:

- CSV and Excel registers are checked for relevant column headers and complete invoice rows, including invoice number, date, taxable value, and tax amount.
- Bank statement tables are checked for transaction date and numeric amount data.
- GST JSON is checked for a GSTIN, filing period, and invoice data containing taxable and tax amounts.
- Readable PDFs are checked for expected GST and invoice details. Scanned/image-only PDFs are not verified.
- Excel sheets can be classified by sheet name and header content; support/summary sheets are not treated as invoice registers.
- Uploads are limited to 15 files and 15 MB per file.

These are structural plausibility checks only. They do not establish that a document is authentic, that tax figures are legally correct, or that a filing is compliant.

## API

The frontend calls these routes through the Vite `/api` proxy:

| Method and route | Purpose |
| --- | --- |
| `GET /api/health` | Return backend health information |
| `GET /api/submissions?gstin=...&customerName=...` | List submissions; when filters are supplied, a match on either GSTIN or customer name is returned |
| `POST /api/submissions/verify-and-submit` | Validate a multipart submission and save accepted documents |
| `DELETE /api/submissions/:id` | Delete a submission and its stored upload directory |

The submission endpoint expects `businessName`, `customerName`, `gstin`, `filingPeriod`, `customerNotes`, `serviceId`, `fileCategories` (JSON array), and repeated `files` fields. The backend returns validation errors when request details or documents do not meet its checks.

**The API currently has no authentication or authorization.** Submission filters are not access controls; clients must not send real customer data to this prototype.

## Run locally

Requirements: Node.js and npm. From the repository root, install each app's dependencies:

```powershell
npm --prefix backend install
npm --prefix frontend install
```

Start both development servers together:

```powershell
npx --yes concurrently "npm --prefix backend run dev" "npm --prefix frontend run dev"
```

`npx` may download `concurrently` if it is not already cached. The backend listens on `http://localhost:4000` by default. Vite starts the frontend (usually at `http://localhost:5173`) and proxies `/api` requests to the backend. Stop both servers with `Ctrl+C`.

To run either app separately:

```powershell
npm --prefix backend run dev
npm --prefix frontend run dev
```

## Build and lint

Build both apps from the repository root:

```powershell
npm --prefix backend run build
npm --prefix frontend run build
```

Run the frontend linter:

```powershell
npm --prefix frontend run lint
```

The frontend production build may report a bundle-size advisory; this is a warning, not a build failure.

## Local data and Git exclusions

The backend creates these runtime directories as needed:

- `backend/data/submissions.json` stores submission metadata.
- `backend/uploads/<submission-id>/` stores original uploaded documents.

Runtime records, uploads, dependency folders, build output, and local environment files are excluded by the root `.gitignore`. Back up or clear local runtime data deliberately; it is not part of the repository.

## Production gaps

Before using this system with real customer data or in production, it needs, at minimum:

- Real user authentication, authorization, and tenant-level access controls.
- Secure production storage for submission data and uploads, with backup and retention policies.
- Production deployment configuration, monitoring, and operational error handling.
- Independent validation of tax rules and document checks; file structure alone is not proof of correctness.
- Any required GSTN integrations, actual return preparation/submission, payment handling, and human CA review workflows.

## Keeping this README current

This is the project's living technical guide. Update it in the same change whenever setup commands, architecture, API routes, service rules, validation behavior, persistence, or project limitations change. Record new functionality as implemented only after it exists in the code.