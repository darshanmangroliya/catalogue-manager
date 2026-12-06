# Catalogue Manager: Phase 1 Mockup

A clickable frontend prototype of the Flipkart & Meesho saree catalogue manager.
React + JavaScript + Tailwind CSS + React Router, with mock JSON data.
There is no backend, no database and no paid service. Changes you make while exploring are kept
in memory and reset when you refresh the page.

## What you need (all free)

| Tool | Cost | Notes |
|---|---|---|
| Node.js 20.19+ or 22 LTS | Free, open source | https://nodejs.org (choose the LTS installer for Windows) |
| npm | Free | Installed with Node.js |
| A browser | Free | Chrome or Edge |

Libraries used (all free, MIT licensed): react, react-dom, react-router-dom, react-select (dropdowns), lucide-react (icons),
vite, @vitejs/plugin-react, tailwindcss, @tailwindcss/vite. No paid service, no account, no API key.

## Install and run on Windows

1. Unzip `catalogue-manager-mockup.zip`, for example to `C:\Projects\catalogue-manager-mockup`.
2. Open **Command Prompt** or **PowerShell** and run:

```bat
cd C:\Projects\catalogue-manager-mockup
node -v
npm install
npm run dev
```

3. The browser opens at http://localhost:5173. If it doesn't, open that address yourself.
4. On the login page, click **Fill demo credentials** and then **Sign in**.
   (Any email and a password of 6+ characters works. The password `wrongpass` shows the error state.)
5. Press `Ctrl + C` in the terminal to stop the server.

Other commands:

```bat
npm run build     :: production build into the dist folder
npm run preview   :: serve the production build at http://localhost:4173
```

If PowerShell says "running scripts is disabled", use Command Prompt instead, or run
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once in PowerShell.

## Pages

| # | Page | URL | What you can try |
|---|---|---|---|
| 1 | Login | `/login` | Field validation, show/hide password, loading button, error toast |
| 2 | Dashboard | `/dashboard` | 7 stat cards (click to drill down), filters by marketplace, account, SKU, status and date, recent activity, live catalogues per account, items needing attention |
| 3 | Seller Accounts | `/accounts` | Flipkart/Meesho tabs, search, add account (validated form), edit, activate/deactivate (with confirmation), details modal with that account's catalogues, "Check connection" |
| 4 | Products | `/products` | Central product records, search, fabric and "listed" filters, bulk select, CSV export, bulk delete with confirmation, details modal showing the listing in every account |
| 5 | Create Catalogue | `/catalogues/new` | Every field you listed, live validation, SKU uniqueness check, price vs MRP check, image upload from your PC (preview, reorder, delete, type/size checks), Flipkart- and Meesho-only attributes, completeness meter, Save draft / Save as Ready / Discard |
| 6 | Catalogue Listing | `/catalogues` | Status tabs (all 8 statuses), search, account filter, per-account chips (FK1, MS2…), account mapping modal, edit, duplicate as draft, delete drafts only, bulk upload / duplicate check from selection |
| 7 | Bulk Upload | `/bulk-upload` | 5-step wizard: catalogues, marketplace, accounts, duplicate check (catalogue × account matrix), upload. Creates a real CSV per account, failed rows show errors, "Confirm uploaded" asks for the listing ID. Nothing is marked successful without confirmation |
| 8 | Duplicate Detection | `/duplicates` | Pick a catalogue and accounts, run the check. CAT-2001 against all 5 active accounts reproduces your example table. Statuses: Already Exists, New Catalogue, Possible Duplicate. Try CAT-2002 or CAT-2009 for a "Review match" side-by-side and manual verification |
| 9 | Upload History | `/history` | Filters, pagination, details modal with response and error, Retry (checks the account first so a retry can't create a duplicate), Confirm with listing ID, CSV export |
| 10 | Settings | `/settings` | Profile and password (validated), marketplace integration status, duplicate rules, image processing, notifications, backup |

## Folder structure

```
src/
  components/ui/   Select (react-select wrapper used for every dropdown), Badge, Modal, ConfirmDialog, Toggle, … (reusable)
  context/         AppContext (mock data store), ToastContext (notifications)
  data/            accounts.json, products.json, catalogues.json, uploadHistory.json
  layouts/         AdminLayout (sidebar + top bar)
  pages/           One file per page
  utils/           duplicateCheck.js (per-account mock logic), csvExport.js, format.js
```

To change sample data, edit the JSON files in `src/data/`. The page reloads automatically.

## Notes

- Marketplace APIs are shown as "not verified". Phase 5 starts by checking whether Flipkart and Meesho
  offer official, free catalogue APIs for your accounts. Until then the free CSV/Excel route is the default.
- Product images are coloured placeholders (works offline). Images you add on the Create page are previewed
  from your PC and are not saved anywhere.
