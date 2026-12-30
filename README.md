# Catalogue Manager

A free, local web app to create saree catalogues once and manage them across multiple
Flipkart and Meesho seller accounts, with a duplicate check for each account before every upload.

JavaScript only (no TypeScript). Everything runs on your own Windows computer (or Mac) with free, open-source tools.
To use the same data on two computers, you can move the database to the free MongoDB Atlas cluster:
see **[docs/SHARED_DATABASE_ATLAS.md](docs/SHARED_DATABASE_ATLAS.md)**.
**How to use the app, page by page:** see **[docs/USER_GUIDE.md](docs/USER_GUIDE.md)** (user guide, UI/UX guidelines and a list of what is still planned).
To put the app online for free (Render + Atlas + Cloudinary), see **[docs/FREE_HOSTING.md](docs/FREE_HOSTING.md)**.

## Status

| Phase | What | Status |
|---|---|---|
| 1 | Visual mockup (frontend only, sample data) | Done, in [`mockup/`](mockup) |
| 2 | Project architecture: React frontend, Express backend, local MongoDB, login, seller accounts | Done, in [`frontend/`](frontend) and [`backend/`](backend) |
| 3 | Products and catalogues (drafts, duplicate, delete, search, filters, bulk actions, CSV bulk create), images with Sharp | Done |
| 4 | Account-wise duplicate detection, existing-listing import per account, manual verification, upload prevention | Done |
| 5 | Uploads: the Catalogues page tracks every file made (uploaded, waiting for QC, needs fixing, live), reads the marketplace's QC result file and retries refused sarees in a new file. **Failed QC** takes any refused file, of any account, explains each reason and makes the corrected file. Neither marketplace lets an app create listings, so you upload the file on the seller panel | Done |
| 6 | Dashboard: real counts for products, products not listed yet, catalogues, accounts, live, failed, pending and duplicate listings, filters by marketplace and account, live listings per account, accounts that need attention and recent upload activity | Done. Still planned: a breakdown of active, paused, blocked and inactive listings (imports don't record these yet) |
| 7 | Testing: backend API tests against a temporary database, frontend logic tests, and screen tests for Login, Dashboard, New Catalogue, Catalogues, Bulk Upload and Seller Accounts. `npm test` runs them all on Windows and Mac | Done |
| 8 | **Write with AI** (optional) in New Catalogue, step 4: a design's photos and a short description to titles, descriptions and keywords for each marketplace. Uses a free AI key: [docs/AI_LISTING.md](docs/AI_LISTING.md) | Done |

## Run the app on Windows

You need Node.js (LTS, 22 or newer), Git and MongoDB Community Server. All are free.
The full step-by-step guide, including installing MongoDB, is in **[docs/WINDOWS_SETUP.md](docs/WINDOWS_SETUP.md)**.

**Setting up another PC or Mac that should use your live data** (Atlas, Cloudinary, the same login)? Follow
**[docs/NEW_PC_SETUP.md](docs/NEW_PC_SETUP.md)**. It also lists every setting in `backend/.env` and where to find each value.

```bat
git clone https://github.com/darshanmangroliya/catalogue-manager.git
cd catalogue-manager
npm ci
npm run setup
npm run dev
```

To get the latest version later: `git pull`, then `npm ci`. (`npm ci` installs exactly what `package-lock.json`
lists and never changes that file, so the next `git pull` isn't blocked. If a pull says your local changes to
`package-lock.json` would be overwritten, run `git checkout -- package-lock.json` and pull again.)

The browser opens at http://localhost:3006. The first time, create your owner account. Press `Ctrl + C` to stop.

| Command (run in the project folder) | What it does |
|---|---|
| `npm ci` | Installs the libraries exactly as listed in `package-lock.json` (after cloning and after each `git pull`) |
| `npm run dev` | Starts the backend (port 4000) and the website (port 3006) together |
| `npm run setup` | Creates `backend\.env` with random secrets (one time) |
| `npm run setup:shared` | Chooses the database (local or free MongoDB Atlas) and the photos folder, to share data between PCs |
| `npm run db:copy-to-atlas` | Copies your existing local data into Atlas (one time, asks first, never deletes) |
| `npm run photos:move-to-cloud` | Copies photos from the older Create Catalogue form to Cloudinary, so the online copy can show them (never deletes) |
| `npm start` | Builds the website and serves everything from http://localhost:3006 |
| `npm test` | Runs every test: the website first (about a minute), then the backend against a temporary database (the first run downloads a MongoDB test program of several hundred MB, so give it a while). Your real data is never touched |
| `npm run test:frontend` | Runs only the website tests (no database or download needed) |
| `npm run test:backend` | Runs only the backend tests |
| `npm run reset-password` | Sets a new password if you forget it |
| `npm run seed:demo-accounts` | Adds the six sample seller accounts (optional) |
| `npm run clear:demo-data` | Deletes only the sample accounts and sarees added by the seed commands (asks first) |

## Repository layout

```
frontend/   React app (Vite, Tailwind, React Router, react-select, Axios)
backend/    Express API with Mongoose (local MongoDB), JWT login, seller accounts
docs/       Windows setup guide, shared database (Atlas) guide and architecture notes
mockup/     Phase 1 clickable prototype, kept for reference
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the folder structure, API routes, security design and the free-tier notes for every library.

## Run the Phase 1 mockup

The original mockup still runs on its own with sample data: `cd mockup`, `npm install`, `npm run dev`.
