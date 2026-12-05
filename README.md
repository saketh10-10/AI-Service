# SettleDesk

SettleDesk is a prototype GST service portal for Indian businesses. Customers can browse GST services, upload supporting documents, and view their submission status.

## Stack

- Frontend: React, TypeScript, Vite, and Tailwind CSS
- Backend: Node.js, Express, and TypeScript
- Document parsing: `xlsx` for CSV/Excel and `pdf-parse` for readable PDFs
- Local persistence: JSON submission records and uploaded files on disk

## Run locally

Install dependencies from the project root:

```powershell
npm --prefix backend install
npm --prefix frontend install
```

Start the backend and frontend together:

```powershell
npx --yes concurrently "npm --prefix backend run dev" "npm --prefix frontend run dev"
```

The backend listens on `http://localhost:4000` by default. Vite serves the frontend and proxies `/api` requests to the backend.

## Build

```powershell
npm --prefix backend run build
npm --prefix frontend run build
```

## Important limitations

This is a development prototype. Login is a local demo flow, not authentication. Submission data and uploaded documents are stored locally under `backend/data/` and `backend/uploads/`; these runtime files are intentionally excluded from Git. Document checks assess structure and required fields, not authenticity or legal correctness. The app does not connect to GSTN or perform actual GST filings.