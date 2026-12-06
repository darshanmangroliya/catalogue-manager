# Architecture (Phase 2)

## Folder structure

```
catalogue-manager/
├── package.json            Root: npm workspaces + one-command scripts (dev, setup, test, start)
├── docs/
│   ├── WINDOWS_SETUP.md    Install and run on Windows
│   └── ARCHITECTURE.md     This file
├── mockup/                 Phase 1 clickable prototype (kept for reference, not used by the app)
├── backend/                Express + Mongoose API
│   ├── .env.example        Settings template (real .env is created by `npm run setup`, never committed)
│   ├── src/
│   │   ├── server.js       Connects to MongoDB and starts the HTTP server
│   │   ├── app.js          Express app: security headers, JSON, cookies, routes, error handler
│   │   ├── config/         env.js (validated settings), db.js (MongoDB connection)
│   │   ├── models/         Mongoose schemas: User, SellerAccount
│   │   ├── validators/     Zod schemas for every request body / query
│   │   ├── middleware/     auth (JWT check), validate (Zod), errorHandler
│   │   ├── controllers/    Request handlers, one file per resource
│   │   ├── routes/         URL → middleware → controller wiring
│   │   ├── services/       crypto.service.js (AES-256-GCM for credentials)
│   │   ├── utils/          ApiError
│   │   └── scripts/        setup-env, reset-password, seed-demo-accounts
│   └── test/               node:test + supertest + in-memory MongoDB
└── frontend/               React app (Vite, Tailwind, React Router, react-select, Axios)
    └── src/
        ├── api/            Axios client + one module per resource (auth, accounts)
        ├── context/        AuthContext (session), AppContext (data), ToastContext
        ├── layouts/        AdminLayout (sidebar + header)
        ├── pages/          One file per screen
        ├── components/ui/  Shared UI pieces (Select = react-select wrapper, Modal, Badge, …)
        ├── data/           Sample JSON still used by pages that move to the database in Phase 3+
        └── utils/
```

New features follow the same path: **validator → model → controller → route** on the backend, then an **api/** module and page on the frontend.

## How a request flows

```
Browser (localhost:5173) ──/api/...──► Vite dev proxy ──► Express (localhost:4000) ──► MongoDB (127.0.0.1:27017)
```

Because Vite forwards `/api` to Express, the browser sees one origin. That keeps the login cookie simple and secure and avoids CORS issues. `npm start` serves the built React app from Express itself, so production-style use is a single port.

## Authentication

- **Single owner account.** On a fresh install, `GET /api/auth/status` returns `setupRequired: true` and the login page shows "Create your owner account". `POST /api/auth/setup` works only while no user exists.
- **Passwords** are hashed with bcrypt (12 rounds) using `bcryptjs`, a pure-JavaScript bcrypt. It produces standard bcrypt hashes and needs no C++ build tools on Windows.
- **Sessions** are JWTs (HS256, signed with `JWT_SECRET`) stored in an **httpOnly, SameSite=Strict cookie** named `cm_token`. Page JavaScript can't read it and other websites can't send it. Default lifetime 8 hours; "Remember me" makes it 7 days.
- **Revocation:** each user has a `tokenVersion` included in the JWT. Changing or resetting the password increments it, which signs out every other browser.
- **Brute-force protection:** 10 failed sign-in attempts per 15 minutes per IP (`express-rate-limit`).
- **Forgot password:** `npm run reset-password` in a terminal (there is no email service, by design).

## Seller accounts

Each account is its own MongoDB document with a unique `_id`. Later phases link listings to this `_id`, so catalogues from different accounts are never mixed.

| Field | Notes |
|---|---|
| `marketplace` | `Flipkart` or `Meesho`; cannot change after creation |
| `label`, `accountNumber` | Auto-assigned per marketplace: "Flipkart Account 1", "Flipkart Account 2", … |
| `storeName`, `sellerId`, `email`, `phone`, `gstin`, `pickupPincode`, `notes` | Validated by Zod (GSTIN and pincode formats) |
| `status` | `active` / `inactive`. Inactive accounts stay in the database with their history |
| `connection` | `csv_only` (default), `connected`, `error`, `not_configured` |
| `credentialsEncrypted` | AES-256-GCM ciphertext, never returned by the API (`select: false`) |
| `credentialsHint` | Masked ID (e.g. `ab••••yz`) and the date saved, shown in the UI |

The same seller ID can't be added twice on one marketplace (case-insensitive check plus a unique index).

### Credential encryption
- Algorithm: AES-256-GCM with a random 12-byte IV per save. GCM also detects tampering.
- Key: `CREDENTIALS_KEY` in `backend/.env` (32 random bytes, created by `npm run setup`). It is never stored in the database.
- The API accepts credentials (`PUT /api/accounts/:id/credentials`) but never sends them back. Later phases decrypt them on the server only when an official integration actually needs them.
- Credentials are optional. Uploads use the marketplaces' Excel/CSV templates unless official API access is confirmed.

## API reference

All responses are JSON. Errors are always `{ "error": { "message": "...", "fields": { "fieldName": "..." } } }`.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/health` | – | Server and database status |
| GET | `/api/auth/status` | – | `{ setupRequired }` |
| POST | `/api/auth/setup` | – | Create the owner (first run only) |
| POST | `/api/auth/login` | – | `{ email, password, remember }` → sets cookie |
| POST | `/api/auth/logout` | – | Clears cookie |
| GET | `/api/auth/me` | ✓ | Current user |
| PATCH | `/api/auth/me` | ✓ | Update name / email |
| POST | `/api/auth/change-password` | ✓ | `{ currentPassword, newPassword }` |
| GET | `/api/accounts?marketplace=&status=&q=` | ✓ | List / filter / search |
| POST | `/api/accounts` | ✓ | Create |
| GET | `/api/accounts/:id` | ✓ | One account |
| PATCH | `/api/accounts/:id` | ✓ | Edit (not marketplace) |
| PATCH | `/api/accounts/:id/status` | ✓ | `{ status: "active" \| "inactive" }` |
| PUT | `/api/accounts/:id/credentials` | ✓ | Save encrypted `{ clientId, clientSecret }` |
| DELETE | `/api/accounts/:id/credentials` | ✓ | Remove credentials |
| POST | `/api/accounts/:id/check-connection` | ✓ | Reports how the account uploads; records time |

Scripts and tools can also send `Authorization: Bearer <token>` instead of the cookie.

## Libraries and their cost

Every dependency is free and open source (MIT, ISC, BSD or Apache-2.0). None has usage limits, accounts or trials.

| Library | Why |
|---|---|
| express 5 | HTTP server; catches errors from async handlers by itself |
| mongoose 9 | MongoDB models and validation |
| zod 4 | Request validation with clear per-field messages |
| jsonwebtoken | Signs and verifies login tokens |
| bcryptjs | Password hashing (pure JS bcrypt, no native build on Windows) |
| helmet, cors, cookie-parser, express-rate-limit, morgan, dotenv | Security headers, CORS, cookies, sign-in rate limit, request log, `.env` loading |
| axios | Frontend HTTP client |
| concurrently | Runs backend and frontend with one command |
| mongodb-memory-server, supertest | Tests only: a temporary database and HTTP test client |

MongoDB Community Server (free, local) is the only program to install besides Node.js and Git.

## What is still sample data

Products, catalogues, bulk upload, duplicate detection and upload history still use the mockup's in-memory sample data. A yellow banner marks those pages. They move to MongoDB in Phase 3 (catalogues and images) and Phase 4 (duplicate detection).
