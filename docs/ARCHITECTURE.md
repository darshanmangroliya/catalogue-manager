# Architecture (Phase 4)

## Folder structure

```
catalogue-manager/
├── package.json            Root: npm workspaces + one-command scripts (dev, setup, test, start)
├── docs/
│   ├── WINDOWS_SETUP.md    Install and run on Windows
│   ├── UI_GUIDE.md         The one look every screen uses (colours, type, components)
│   └── ARCHITECTURE.md     This file
├── shared/                 Plain code used by both the website and the API: the blocked words check (docs/BLOCKED_WORDS.md)
├── mockup/                 Phase 1 clickable prototype (kept for reference, not used by the app)
├── backend/                Express + Mongoose API
│   ├── .env.example        Settings template (real .env is created by `npm run setup`, never committed)
│   ├── src/
│   │   ├── server.js       Connects to MongoDB and starts the HTTP server
│   │   ├── app.js          Express app: security headers, JSON, cookies, routes, error handler
│   │   ├── config/         env.js (validated settings), db.js (MongoDB connection), mongoUri.js (local / Atlas connection strings)
│   │   ├── models/         Mongoose schemas: User, SellerAccount, Product, Catalogue, CatalogueImage, AccountCatalogue, DuplicateCheck, Counter
│   │   ├── validators/     Zod schemas for every request body / query
│   │   ├── middleware/     auth (JWT check), validate (Zod), errorHandler
│   │   ├── controllers/    Request handlers, one file per resource
│   │   ├── routes/         URL → middleware → controller wiring
│   │   ├── services/       crypto (credentials), image (Sharp + pHash + local files), catalogue, bulkCreate (CSV), duplicate (checks), listingImport (CSV)
│   │   ├── utils/          ApiError
│   │   └── scripts/        setup-env, reset-password, seed-demo-accounts, seed-demo-catalogues
│   ├── uploads/            Product images (created on first upload, never committed)
│   └── test/               node:test + supertest + in-memory MongoDB (API, services, middleware)
└── frontend/               React app (Vite, Tailwind, React Router, react-select, Axios)
    └── src/
        ├── api/            Axios client + one module per resource (auth, accounts)
        ├── context/        AuthContext (session), AppContext (data), ToastContext
        ├── layouts/        AdminLayout (menu + top bar)
        ├── pages/          One file per screen
        ├── components/ui/  Shared UI pieces (Select = react-select wrapper, Modal, Badge, …)
        └── utils/
    └── test/               *.test.js: logic tests (node:test); ui/*.test.jsx: screen tests (Vitest + Testing Library)
```

New features follow the same path: **validator → model → controller → route** on the backend, then an **api/** module and page on the frontend.

## How a request flows

```
Browser (localhost:3006) ──/api/...──► Vite dev proxy ──► Express (localhost:4000) ──► MongoDB (127.0.0.1:27017)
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
- Credentials are optional. Uploads use the marketplaces' Excel templates: checked in December 2026, Flipkart's Seller API only changes existing listings (every create call needs an existing Flipkart product ID, with no photos or attributes) and Meesho has no seller API.

## Products, catalogues and images (Phase 3)

**One central product, one catalogue, many account listings.**

| Collection | What it holds | Indexes and rules |
|---|---|---|
| `products` | The saree itself: name, internal SKU, fabric, colour, pattern, length, blouse piece, description, price, MRP, HSN, GST, weight, package size. Readable code `PRD-1001` | `sku` unique (stored in capitals, so case never matters), `productCode` unique, `{fabric, createdAt}`, `createdAt` |
| `catalogues` | The product prepared for upload: status, marketplace attributes, notes, image count, cover image. Code `CAT-2001` | `product` unique (one catalogue per product), `catalogueCode` unique, `{status, updatedAt}` |
| `catalogueimages` | One processed photo: position (0 = main), file paths, size, width/height, `sha256` (exact copy) and `phash` (looks the same) | `{catalogue, sha256}` unique (same photo can't be added twice), `{catalogue, position}`, `phash`, `sha256` |
| `photofingerprints` | What a photo link looks like, for the New Catalogue "same main photo" check: `url`, `phash` (shapes) and `colour` (4 × 4 colour grid). Saved when the app uploads a photo, or once from a typed-in link | `url` unique |
| `accountcatalogues` | One record per catalogue per seller account: seller SKU, marketplace listing ID, listing status, source (app / imported) | `{account, catalogue}` unique, `{account, sellerSkuKey}` unique (case-insensitive), `{account, listingId}` unique when set. The same product can be in many accounts but never twice in one |
| `cataloguedrafts` | New Catalogue wizard saved with *Save as draft*: `name`, `state` (marketplaces, account ids, New/Existing per marketplace, existing catalogue id, category, templates, designs with photo links), `summary` for the list. Added for the wizard; no other collection changed. Account ids are checked again when a draft is opened | `updatedAt` |
| `counters` | Running numbers for the readable codes (atomic, so two saves never get the same number) | |

`accountcatalogues` is written when you import or add existing listings and when you confirm a possible duplicate (Phase 4), and by uploads (Phase 5).

**Statuses.** All eight from the brief exist. In Phase 3 you move a catalogue between **Draft** and **Ready** only; the upload statuses are set by the upload process later.
- A **draft** needs only a product name and SKU. Everything else can be filled in later.
- **Ready** needs fabric, colour, pattern, length (4–9 m), a 30+ character description, price ≤ MRP, HSN, GST, weight, package size and **at least 3 images**. The server checks this; the form checks it first for instant feedback.
- Editing a Ready catalogue so that something required is missing (or deleting images below 3) moves it back to Draft, and the app tells you.

**Rules that protect your data**
- Only drafts can be deleted from the Catalogues page. A product (with its catalogue and images) can be deleted from the Products page while it is Draft or Ready.
- Once a product has any seller account listing, its SKU can't change and it can't be deleted, because the SKU is how the app recognises that listing.
- **Duplicate** copies a catalogue into a new Draft with a new product, a `-COPY` SKU (then `-COPY2`, …), its attributes and its own copies of the image files.
- Bulk actions (Mark Ready, Back to Draft, Duplicate, Delete drafts) handle each catalogue on its own and report the ones that couldn't be changed.
- Your local MongoDB is a single server without transactions, so a catalogue and its product are saved one after the other; if the second step fails the first is undone.

**Marketplace-specific attributes** are stored as a flexible flat object per marketplace (`{ flipkart: { Brand: "Generic" }, meesho: { … } }`, up to 60 fields, short text / number / yes-no values). They get mapped to the official Flipkart and Meesho saree templates in Phase 5.

**Images (Multer + Sharp, all on your computer)**
1. Multer receives up to 8 files per request into memory, max `MAX_IMAGE_MB` (default 10 MB) each, JPG/PNG/WEBP only.
2. Sharp decodes each file to make sure it really is an image, and refuses anything under 500 × 500 px.
3. It rotates the photo upright using its EXIF data and removes metadata (including GPS location).
4. It resizes to fit 2000 × 2000 (never enlarges), flattens transparency onto white and saves a JPEG (quality 85, mozjpeg), plus a 400 px WEBP thumbnail.
5. It records a sha256 of the original file (exact duplicates) and a 64-bit perceptual hash (pHash: DCT of a 32 × 32 greyscale copy). The duplicate check treats a photo as the same only when the sha256 or the pHash is identical.
6. Files go to `backend/uploads/catalogues/<catalogueId>/` with random names and are served at `/api/uploads/...` to signed-in users only. With `PHOTO_STORAGE=cloudinary` (the hosted copy, see [FREE_HOSTING.md](FREE_HOSTING.md)) they go to Cloudinary instead and the database keeps the https link.

A catalogue can have up to 8 images. The first is the main image; you reorder and delete them on the edit page and changes save straight away. On a new catalogue the images wait in the browser and upload when you save.

**Bulk create from CSV.** Download the template from Catalogues → Bulk create, fill it in Excel, save as *CSV UTF-8* and upload. The app checks every row first (same rules as the form, plus SKU clashes with the database and within the file) and shows the result per row. Pressing **Create** saves each valid row as a Draft catalogue and skips the rest. Up to 500 rows / 2 MB per file. Header names are matched loosely (`SKU`, `Internal SKU`, `internal_sku` all work); columns named `Flipkart: <field>` or `Meesho: <field>` become marketplace attributes. `₹1,299`, `5%` and `No` (blouse piece) are understood.

## Duplicate detection (Phase 4)

**Every catalogue is checked against every selected seller account on its own,** using only what already exists in that account: the listings imported from its CSV export (or added by hand) and the catalogues made in this app that are listed there. A listing in Flipkart Account 1 never affects Flipkart Account 2, and Flipkart never affects Meesho. The engine is `backend/src/services/duplicate.service.js`.

The rules are strict and there are only two:

| Rule | Blocks when |
|---|---|
| Same SKU | A listing in the account has the catalogue's internal SKU as its seller SKU (letter case ignored), or a listing there is linked to this catalogue. |
| Same main photo | The catalogue's main (first) photo is identical to the main photo of another catalogue listed in the account: the same file (sha256), or the same picture saved again (identical perceptual hash). The other photos may be reused. |

A match means **Already Exists**: the upload to that account is blocked and the page shows a red warning with the reason. No match means **New Catalogue**. Similar names, similar SKUs (`SR_KNJ_001` vs `SR-KNJ-001`) and similar-looking photos are never duplicates. If two catalogues in the same check share a main photo, the first stays allowed and the others are blocked in each account.

A listing that is **Uploaded, Pending, Processing or Duplicate**, or has a listing ID, counts as existing. A **Failed or Rejected** attempt without a listing ID never went live, so it doesn't block a retry (the same record is reused).

**When it runs.** Automatically in Bulk Upload (step 4, before anything can be uploaded), again right before each upload (`reserveForUpload()`, used by Phase 5), and whenever you click **Check now** on the Duplicate Check page. Each result line warns when an account has no listings recorded yet, because then there is nothing to compare against.

**Where the listings come from.** No marketplace API is needed. On the **Existing Listings** page (sidebar) you either import each account's listing export as CSV, or add listings one by one.
- Required column: `Seller SKU` (also `SKU`, `SKU ID`, `Seller SKU Id`). Optional: `Listing ID` (also Meesho `Catalog ID`), `FSN / Product ID`, `Title`, `Status`, `Internal SKU`. Headers are matched loosely and other columns are ignored. Up to 5,000 rows / 10 MB.
- Status text is mapped: active, inactive, paused, out of stock → Uploaded (the listing exists); pending, QC pending, in review → Pending; rejected, QC failed → Rejected.
- A listing whose seller SKU equals one of your internal SKUs (or whose `Internal SKU` column names one) is **linked** to that catalogue automatically. You can link or unlink others by hand.
- **Reconciliation.** Re-importing updates what changed and never creates a second record for the same seller SKU. A listing this app created that is still Pending, Processing or Failed but appears in the file takes the file's status and listing ID, because the file proves it exists. Listings missing from the file are reported, never deleted.
- **Meesho.** `backend/src/meesho/listingSheet.js` reads the Supplier Panel's Excel sheets as well as CSV (Flipkart stays CSV only). A Catalog ID holds several sarees, so it is saved in `accountcatalogues.catalogId`, which is not unique; `listingId` stays unique per account. The Bulk Stock Update sheet has `STYLE ID` (used as the SKU, which this app also writes there) but no SKU or status, a row under the header that explains the columns, and one row per size, which are joined per Product ID. The panel's own status, or *In stock* / *Out of stock* from the system stock count, is saved in `panelStatus`, and `status` still decides duplicates. The preview warns when the file's Catalog IDs belong to another Meesho account.
- Listings created by uploads (source `app`) can't be edited or deleted on this page.

**Repeated and simultaneous requests.**
- Each "Run duplicate check" click sends an `Idempotency-Key`. Sending the same key again, or twice at the same moment, returns the same saved run (`duplicatechecks`, kept 30 days) instead of a second one.
- Only one import per account runs at a time; unique indexes (account + seller SKU, account + listing ID, account + catalogue) stop duplicates even if two imports race.
- `reserveForUpload()` is what Phase 5's upload step will call: it re-runs the check for the pair and only then atomically creates the Pending listing record. Of several simultaneous or repeated requests for the same catalogue and account, exactly one succeeds; the rest get a 409.

The check is read-only. It never creates listings or uploads anything.

## Upload tracking (Phase 5)

Neither marketplace lets an app create new listings, so the seller uploads each file on the seller panel and the app tracks it. Each `cataloguebatches` record (one file for one account) gains `uploadedAt`, `requestId` (the reference: Flipkart's FK_REQ… code from the template's file name, filled in by the screen), `lastDownloadedAt` and `events` (made, downloaded, uploaded, not-uploaded, remade, live, left-out; the latest 50).

The upload status is never stored, it is worked out from the record, so it can't disagree with it: every saree live (`liveSkus`) → **Live**; any refused at QC (`rejected: [{ skuKey, reason, at }]`) → **Needs fixing**; some live → **Partly live**; `uploadedAt` set → **Waiting for QC**; otherwise **Not uploaded**.

The account's listing records follow: marking a file uploaded moves its not-live sarees from Pending to **Processing** (with `lastUploadedAt`); marking sarees live sets them to Uploaded; unticking puts them back to Processing (or Pending if the file isn't uploaded); undo and Remake put Processing back to Pending, because a remade file is a new file. A download is recorded once per file per 10 minutes.

**QC result files** (`services/qcResult.service.js`): the marketplace returns the template with its own columns filled in. The header row is found in the first 10 rows of any visible sheet by a SKU column (`Seller SKU ID`, `SKU ID`, `Product ID / Style ID`…) plus a result column, matching each header cell's first line (Meesho puts the name and a description in one cell). Flipkart: `Catalog QC Status`, `QC Failed Reason (if any)`, `Product Data Status`, `Disapproval Reason (if any)`, `Flipkart Serial Number`; Meesho: `ERROR STATUS`, `ERROR MESSAGE`. Old `.xls` files are converted first. Values are classified loosely (fail / reject / disapprov / error, or any reason → refused; pass / approv / success / live / no error → live; otherwise no result). **Retry** moves the refused sarees into a new `cataloguebatches` record (same account, category and template, built with the current template), so the old file's upload and QC record stays true for the rest; their listing records go back to Pending. Files made before this have no events; their "made" event is their creation time.

## Write with AI (optional module)

`backend/src/aiListing/` and `frontend/src/aiListing/`; guide: [AI_LISTING.md](AI_LISTING.md). It writes only `ailistings` (photo links, details, generated and edited text, where it was used) and `aiusages` (requests per provider and day). Photos are analysed once; text is written from the confirmed details, so rewriting never sends photos again. The window (`WriteWithAi.jsx`) opens from a design in New Catalogue's step 4; **Approve and insert** only sets that design's name, description, Search Keywords and Key Features in the form, so file generation is not involved. The design keeps `ai: { id }` (its `ailistings` record) and `dSame: false` when Flipkart has its own description; both are saved in drafts and never sent with the sarees. Another colour of the design can have its own keywords, name and last sentence in `colour.text`; `colourText` in `utils/designs.js` puts them into that colour's row.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/ai-listing/status` | The ways to write (`engines`), which are ready, and today's requests (never a key) |
| GET | `/api/ai-listing/:id` | One |
| POST | `/api/ai-listing/analyse` | `{ id?, photos: [{ url, role }], notes?, engine?, fresh?, answer? }`. `answer` is another AI's, pasted: nothing is asked |
| POST | `/api/ai-listing/:id/generate` | `{ attributes, content, targets: ["titles", "flipkart.title", "colours"], languages?, colours?: [{ name, languages }], engine?, fresh?, answer? }` |
| POST | `/api/ai-listing/analyse/prompt`, `/api/ai-listing/:id/generate/prompt` | The same request as text, to paste into another AI |
| PUT | `/api/ai-listing/:id` | Save edits, and the accounts the text was used for |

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
| GET | `/api/products?q=&fabric=&listed=yes\|no&sort=&page=&limit=` | ✓ | Search / filter / page products (with catalogue and listings) |
| POST | `/api/products` | ✓ | Create a product (and its Draft catalogue) |
| GET / PATCH / DELETE | `/api/products/:id` | ✓ | One product / edit / delete (not once listed) |
| POST | `/api/products/bulk` | ✓ | `{ action: "delete", ids }` |
| GET | `/api/catalogues?q=&status=&account=&fabric=&sort=&page=&limit=` | ✓ | Page of catalogues + count per status |
| POST | `/api/catalogues` | ✓ | `{ product, marketplaceAttributes?, notes? }` → Draft |
| GET / PATCH / DELETE | `/api/catalogues/:id` | ✓ | Detail (product, images, listings) / edit incl. `status: Draft\|Ready` / delete draft |
| POST | `/api/catalogues/:id/duplicate` | ✓ | Copy into a new Draft |
| POST | `/api/catalogues/bulk` | ✓ | `{ action: "delete"\|"mark-ready"\|"mark-draft"\|"duplicate", ids }` |
| GET | `/api/catalogues/bulk-create/template` | ✓ | CSV template |
| POST | `/api/catalogues/bulk-create?dryRun=true` | ✓ | multipart `file` (CSV): check rows, or create without `dryRun` |
| GET / POST | `/api/catalogues/:id/images` | ✓ | List / upload (multipart `images`, up to 8) |
| PUT | `/api/catalogues/:id/images/order` | ✓ | `{ imageIds }`, first = main image |
| DELETE | `/api/catalogues/:id/images/:imageId` | ✓ | Delete one image and its files |
| GET | `/api/uploads/...` | ✓ | Image files |
| GET | `/api/catalogue-builder/uploads?account=&marketplace=&status=&q=&page=&limit=` | ✓ | Catalogues page: files made on New Catalogue with `uploadStatus`, count per status, `sareesWaiting` and the 10 latest events |
| POST | `/api/catalogue-builder/batches/:id/uploaded` | ✓ | `{ requestId? }`: you uploaded the file on the seller panel. Its sarees go from Pending to Processing |
| POST | `/api/catalogue-builder/batches/:id/not-uploaded` | ✓ | Undo: back to Not uploaded, Processing to Pending |
| POST | `/api/catalogue-builder/batches/:id/qc-result?dryRun=true` | ✓ | multipart `file`: the seller panel's QC result file. Preview, or save: live → Uploaded (+ FSN), refused → Rejected with reason |
| POST | `/api/catalogue-builder/sku-check` | ✓ | `{ skus, accountIds }` → `{ taken: [{ sku, accounts, confirm, message }] }`: SKUs any account already has. `confirm`: only accounts not in `accountIds`; the generate calls then need the SKU in `sameSaree` |
| PATCH | `/api/catalogue-builder/batches/:id/rows` | ✓ | `{ sku, productName, price, mrp, images, extra }`: fix one saree (not live; SKU fixed; main photo not another saree's) |
| POST | `/api/catalogue-builder/batches/:id/retry` | ✓ | `{ acceptWarnings?, fill? }`: refused sarees into a new file (or the same file made again when all were refused) |
| POST | `/api/qc-fix/analyse` | ✓ | multipart `file`, `accountId?`: any refused result file. Finds its account, the reason for each saree and what can be done. Changes nothing |
| POST | `/api/qc-fix/fix` | ✓ | multipart `file`, `accountId`, `plan` (`{ sarees: [{ row, values, confirmed }], full }`; `full` adds the file's unflagged sarees, Meesho only): the corrected file (base64) on that account's template. Duplicates are refused. Updates Upload History for sarees made here |
| GET / POST | `/api/catalogue-drafts` | ✓ | New Catalogue drafts: list (newest first, without contents) / save a new one `{ name, state, summary }` (up to 50, 512 KB each) |
| GET / PUT / DELETE | `/api/catalogue-drafts/:id` | ✓ | Open (with `state`) / save the same draft again / delete |
| POST | `/api/duplicates/check` | ✓ | `{ catalogueIds, accountIds }`, optional header `Idempotency-Key` → saved run with a result per catalogue × account |
| GET | `/api/duplicates/checks/:id` | ✓ | A saved run (kept 30 days) |
| GET | `/api/listings?account=&catalogue=&q=&linked=yes\|no&source=&status=&page=&limit=` | ✓ | Existing listings |
| POST | `/api/listings` | ✓ | `{ accountId, sellerSku, listingId?, marketplaceProductId?, title?, status?, catalogueId? }` |
| PATCH / DELETE | `/api/listings/:id` | ✓ | Edit / delete an imported or manual listing |
| POST | `/api/listings/:id/link` · `/unlink` | ✓ | `{ catalogueId }` / remove the link |
| GET | `/api/listings/summary` | ✓ | Listing count per account and status |
| GET | `/api/listings/import/template` | ✓ | CSV template |
| POST | `/api/listings/import?dryRun=true` | ✓ | multipart `file` (CSV) + `accountId`: preview, or import without `dryRun` |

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
| multer 2 | Receives uploaded images and CSV files (MIT) |
| sharp | Image checks, rotation, resizing, compression, thumbnails and the perceptual hash. Apache-2.0; installs a prebuilt Windows binary, no build tools needed |
| csv-parse | Reads bulk-create and listing-import CSV files (MIT) |
| vitest, jsdom, @testing-library/react, user-event, jest-dom | Tests only: run each screen in a pretend browser with the backend replaced by test data (MIT) |
| mongodb-memory-server, supertest | Tests only: a temporary database and HTTP test client. Its MongoDB binary (several hundred MB) is downloaded on the first `npm test`, not during `npm install` (`config.mongodbMemoryServer.disablePostinstall` in package.json) |

MongoDB Community Server (free, local) is the only program to install besides Node.js and Git.

### Optional: shared database on MongoDB Atlas (free M0)

`MONGODB_URI` can point to a MongoDB Atlas cluster instead of the local server, so two computers share one database
(guide: [SHARED_DATABASE_ATLAS.md](SHARED_DATABASE_ATLAS.md)). Only the free M0 cluster is used: 512 MB of data, no
payment method needed, paused after 30 days without connections. Atlas connection strings usually name no database,
so `db.js` adds `dbName: catalogue_manager`. Product photos stay files: `UPLOADS_DIR` points to a folder synced by
Google Drive (or OneDrive / iCloud) on each computer, because photos would fill the 512 MB quickly.
Every computer must use the same `CREDENTIALS_KEY` and `JWT_SECRET`, so the second computer copies `backend/.env`
from the first. `npm run setup:shared` updates `MONGODB_URI` / `UPLOADS_DIR` (after testing the connection) and
`npm run db:copy-to-atlas` copies all collections and indexes from the local database, refusing a non-empty target.

## Tests

`npm test` in the project folder runs everything, first the website and then the backend. Both work the same on Windows and Mac, and GitHub runs them on Windows, Mac and Linux for every pull request (`.github/workflows/test.yml`).

| Where | What | How |
|---|---|---|
| `frontend/test/*.test.js` | Logic used by the screens: designs and colours, platform fields, listing checks, Flipkart fees | Node's own test runner (`npm run test:logic -w frontend`) |
| `frontend/test/ui/*.test.jsx` | The main screens as a person uses them: Login (first run, sign in, wrong password, backend offline), Dashboard (cards, filters, panels), New Catalogue wizard (steps lock until complete, New/Existing per marketplace, review and generate, Save as draft, browser copy kept, SKU clash), Catalogues (filters, several at once, upload, QC result, fix, retry, remake, undo, delete), Bulk Upload (all steps, blocked uploads) and Seller Accounts (add, edit, switch off, delete, API keys) | Vitest with jsdom and Testing Library. Every call to the backend is replaced by test data in `test/ui/setup.js`, so no backend or database is needed (`npm run test:screens -w frontend`, or `test:watch` while working) |
| `backend/test/*.test.js` | Every API route, the duplicate engine, template reading and writing, QC result files, images, middleware and scripts | Node's test runner with supertest, against a temporary in-memory MongoDB (`npm test -w backend`) |

A new screen gets a file in `frontend/test/ui/` that starts the whole app with `renderApp('/its-path', { accounts })` from `test/ui/render.jsx` and says what each backend call returns.

## Sample data

The app shows only your own data. The Dashboard numbers come from your database; its recent upload activity comes from the files made on New Catalogue (the Catalogues page).

To try the app with examples, `npm run seed:demo-accounts` adds six sample seller accounts and `npm run seed:demo-catalogues` adds twelve sample sarees with placeholder photos (their data lives in `backend/src/scripts/demo-data/`). `npm run clear:demo-data` lists exactly those records and, after you type `yes`, deletes them with their photos, listing records and duplicate answers. It recognises demo accounts by their made-up seller IDs and demo sarees by their sample SKU plus placeholder photos, so anything you entered yourself stays.

The `mockup/` folder is the Phase 1 prototype, kept for reference; the app never reads it.
