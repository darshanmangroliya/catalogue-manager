# Catalogue Manager

A free, local web app to create saree catalogues once and manage them across multiple
Flipkart and Meesho seller accounts, with a duplicate check for each account before every upload.

JavaScript only (no TypeScript). Everything runs on your own Windows computer with free, open-source tools.

## Status

| Phase | What | Status |
|---|---|---|
| 1 | Visual mockup (frontend only, sample data) | Done, in [`mockup/`](mockup) |
| 2 | Project architecture: React frontend, Express backend, local MongoDB, login, seller accounts | Waiting for approval |
| 3–7 | Catalogues and images, duplicate detection, marketplace uploads, dashboard, testing | Not started |

## Run the mockup on Windows

You need Node.js 20.19+ or 22 LTS (free, from https://nodejs.org).

```bat
git clone https://github.com/darshanmangroliya/catalogue-manager.git
cd catalogue-manager\mockup
npm install
npm run dev
```

The browser opens at http://localhost:5173. On the login page, click **Fill demo credentials** and then **Sign in**.
Press `Ctrl + C` in the terminal to stop it.

If you already downloaded the zip, you can run that folder the same way instead (`npm install`, then `npm run dev`).

See [`mockup/README.md`](mockup/README.md) for what each of the 10 pages does and how the code is organised.

## Repository layout

```
mockup/     Phase 1 clickable prototype (React + Vite + Tailwind + React Router + react-select, mock JSON data)
```

The real app's `frontend/` and `backend/` folders will be added in Phase 2.
