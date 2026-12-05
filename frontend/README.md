# SettleDesk Frontend

Customer-facing React application for SettleDesk GST filing services.

## Run locally

Start the backend in a separate terminal first:

```sh
cd backend
npm install
npm run dev
```

Then start the frontend:

```sh
cd frontend
npm install
npm run dev
```

Vite proxies `/api` requests to `http://localhost:4000`. The frontend sends selected files to the backend for final validation and stores submissions there. The backend persists submissions in `backend/data/submissions.json` and uploads in `backend/uploads/`.

Login is still a local demo flow; it does not authenticate users or secure submissions. Do not use real customer data until authentication and production storage are implemented.
