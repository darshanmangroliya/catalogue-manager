# Catalogue Manager: User Guide and UI/UX Guidelines

As of 14 December 2026 (main branch). Shared copy: the Claude Doc "Catalogue Manager: User Guide and UI/UX Guidelines".

## About this guide

Catalogue Manager lets one saree seller prepare upload-ready catalogue files for four marketplace accounts (two Meesho, two Flipkart) and stops the same saree from being listed twice. This guide describes the app as it is built on the main branch on 14 December 2026. Anything not built yet is marked **Planned**, so the guide and the screens always agree.

### Feature status

| Label | Meaning |
| --- | --- |
| **Available** | Built and working on the main branch today. |
| **Partly available** | The screen exists, but some parts are preview-only or wait for a later phase. |
| **In review** | Built in an open pull request, not merged yet. Not in the app until it is merged. |
| **Planned** | Not built. Described so you know where it will fit. |

### What the app does today, in one paragraph

You upload each marketplace's own bulk-listing Excel template once, fill in the details that never change (per platform, per seller account and per saree category), and import the listings that already exist in each account. Then, on **New Catalogue**, you type only what changes per saree (SKU, colours, photos, prices, name and description). **Save & download** checks every SKU against the accounts you ticked and every main photo against all your accounts, adds each saree to **Products**, and if everything is clear it gives you the filled template file for each chosen account. You upload that file yourself in the Meesho Supplier Panel or Flipkart Seller Hub (neither marketplace lets an app create new listings), then mark it uploaded and live on **Upload History**. Upload History also reads the QC result file the panel gives back, marks each saree live or refused with the reason, and **Retry** makes a new file with only the fixed refused sarees. A single refused saree can also be **released** from its file on its own.

### Your four accounts

The examples use your real setup. Replace the Meesho store names with the names shown on your Seller Accounts page.

| Marketplace | Account in the app | Used in examples as |
| --- | --- | --- |
| Meesho | Your first Meesho store | Meesho 1 |
| Meesho | Your second Meesho store | Meesho 2 |
| Flipkart | Luxaro | Flipkart 1 (Luxaro) |
| Flipkart | TRENDSPHERE2 | Flipkart 2 (TRENDSPHERE2) |

### Contents

1. Quick start and how the pages connect
2. Dashboard
3. First-time setup: seller accounts, saree categories, platform templates, settings
4. Products
5. Existing Listings
6. Duplicate detection
7. New Catalogue (creating catalogues)
8. Bulk Upload
9. Upload History
10. Complete workflows and practical examples
11. Common mistakes, FAQ and troubleshooting
12. UI/UX design guidelines
13. Gap list: where the app differs from the specification
14. System rules

Related guides already in the project files: *New-Catalogue-step-by-step.pdf* and *How-to-use-New-Catalogue.mp4* (folder new-catalogue-guide), and *Test-saree-colours-step-by-step.pdf* (folder colour-variants-guide).

## 1. Quick start

A new user should set up once (about an hour), then use New Catalogue for every new saree. Follow these steps in order the first time.

### First-time setup (once)

1. Open the app and create your owner login on the first screen. Later you sign in with that email and password.
2. **Seller Accounts**: press **Add account** four times, once for each store (Meesho 1, Meesho 2, Luxaro, TRENDSPHERE2). See chapter 3.1.
3. **Saree Categories**: check that your categories are there (the app starts with Jamdani, Jacquard and 3D). Add any others. See chapter 3.2.
4. **Settings → Photo hosting**: connect your free Cloudinary account so New Catalogue can upload photos. See chapter 3.4.
5. **Platform Templates**: upload the Meesho Sarees template and the Flipkart Sarees template, then fill in the three tabs (Same for every listing, Seller account details, Category details). See chapter 3.3.
6. **Existing Listings**: import the listings export of each account, one account at a time (four imports). See chapter 5.
7. **Dashboard**: check that each account shows its live listing count.

### Every new saree (daily work)

1. **New Catalogue**: pick Meesho and/or Flipkart and their accounts, choose New or Existing for each, choose the saree category, then follow the steps to Review & generate.
2. Type the design once (name, prices, description), then add each colour (SKU, colours, photos).
3. Press **Save & download**. If anything is marked red, fix it and press Save again.
4. Upload the downloaded file in the Meesho Supplier Panel or Flipkart Seller Hub.
5. Later, re-import that account's listings on **Existing Listings** so the new listings show as live.

**Title and description: write in best seller style.** In step 4 of New Catalogue, pick the **Color** and **Blouse Color** of every colour, then press **Write in best seller style**. It is free and uses no AI.
1. Pick a listing that sells well: *NEW MORLO 006*, *New Morlo 001*, or paste another title and press **Add title** (kept for all your computers). Only the order of its parts is used, not its words.
2. Check the saree's details. They come from the form and the saree category. Empty a box if this saree doesn't have it. **Body colour** is for sarees whose **Color** is the border colour: type *Cream* and the title says *(Cream & Green)*.
3. Read the title, the description and the title of each colour, edit them if needed, and press **Approve and insert**. It asks first if the form already has text. Words Meesho refuses are shown there and replaced in the Meesho file, as before.

A regional weave such as Kanjivaram is written as *Kanjivaram-style* unless the fabric is pure silk; change the box if it is the real weave. A good title helps buyers find a saree, but photos, price and reviews matter too.

**Final text for the file.** The purple box at the end of each design in step 4, and again in step 5, shows the title and description each colour gets in the Meesho and Flipkart files, whoever wrote them. Words Meesho refuses are already replaced there. Read it once more before you make the file, above all if you used both Best seller style and Write with AI.

**Extra: let AI write the text.** Use it when you want search keywords or fresh ideas. In step 4 of New Catalogue, add the photos and press **Write with AI**. It turns the photos, and a short description you type (fabric, border and so on), into a name, description and keywords, with different search words for each colour and simple Hindi and regional words. You can write without any AI, with a small AI on your own computer, or with a free Gemini key. At the free limit, the same step can be done without AI or with any other AI by copy and paste. Check and edit them, then **Approve and insert** fills only the text. SKU, prices and all other details stay yours to type. Setup and use: [AI_LISTING.md](AI_LISTING.md).

### How the pages connect

The diagram below shows the order of work. Setup pages feed New Catalogue; Existing Listings feeds the duplicate check; the file goes to the marketplace and comes back as a listings export.

```mermaid
flowchart TD
  SA[Seller Accounts<br/>4 stores, set up once] --> EL[Existing Listings<br/>import each account]
  SC[Saree Categories] --> NC
  PT[Platform Templates<br/>fixed, account, category] -- saved details fill every row --> NC
  EL -- compared --> NC[New Catalogue<br/>checks, then makes files]
  NC -- files --> MP[Meesho / Flipkart panel<br/>you upload each file]
  MP -- listings export, re-imported --> EL
  EL -- counts --> DB[Dashboard]
  MP -. results .-> UH[Upload History]
```

Setup pages (top row) are filled once. New Catalogue compares every saree with Existing Listings, then makes one file per account; after you upload it, the account's listings export comes back in as a re-import. Duplicate Check and Bulk Upload work on catalogues from the older form and are covered in chapters 6 and 8.

## 2. Dashboard

**Status: Available.** The Dashboard shows real numbers from your database for products, products not listed yet, catalogues, accounts, listings and files made on New Catalogue, with the latest upload activity. Only the breakdown of active, paused, blocked and inactive listings is still planned.

Open it from **Overview → Dashboard** in the sidebar. It is the first page after you sign in. Two buttons at the top right take you to **Bulk upload** and **New catalogue**.

### Filters

The **Filter listing numbers** box has two drop-downs: marketplace (Flipkart or Meesho) and seller account. They change the listing cards and the per-account panels. **Reset** clears them. Total Products, Products not listed yet, Total Catalogues and Seller Accounts are never filtered.

### What each card means and where to go next

Every card is clickable and opens the page in the last column.

| Card | What it counts | Opens |
| --- | --- | --- |
| Total Products | Product records on the Products page (from the older catalogue form). | Products |
| Products not listed yet | Products not live (Uploaded) in any seller account. | Products, filtered to **Not live anywhere** |
| Total Catalogues | Catalogues from the older catalogue form, with Ready and Draft counts. Catalogues made on New Catalogue are listed on that page instead. | Products |
| Seller Accounts | All accounts, with how many are switched on. | Seller Accounts |
| Live Listings | Listings with status Uploaded: imported from an account export, added by hand, or confirmed live. | Existing Listings |
| Failed / Rejected | Listings with status Failed or Rejected. | Existing Listings |
| Pending | Listings with status Pending or Processing. Every saree in a file made on New Catalogue starts here until a re-import confirms it. | Existing Listings |
| Marked Duplicate | Listings with status Duplicate. | Duplicate Check |

### Side panels

- **Live listings by account**: one bar per account (pink for Meesho, blue for Flipkart) with its live count. A missing or short bar usually means that account's listings were never imported.
- **Needs attention**: accounts with failed or rejected listings. Click the count to open that account on Existing Listings.
- **Recent upload activity**: how many files are not uploaded, waiting for QC, partly live and live (follows the account or marketplace filter), and the 10 latest events (file made, downloaded, marked uploaded, live sarees updated). **Upload History** opens the full list.

### Numbers from the specification that are not on the Dashboard yet

| Number asked for | Today |
| --- | --- |
| Marketplace-wise listing counts | Use the marketplace filter; there is no separate card. |
| Active, paused, blocked, inactive listings | **Planned.** Imports store all of these as Uploaded (live), because each one still blocks a duplicate. |
| Products not yet listed | The **Products not listed yet** card. |
| Pending, successful and failed uploads | In **Recent upload activity**: files not uploaded, waiting for QC, partly live and live. *Needs fixing* counts files with sarees refused at QC. |
| Recent upload activities | In **Recent upload activity**. |

## 3. First-time setup

Set up four things before your first catalogue: seller accounts, saree categories, photo hosting and platform templates. After that, each new catalogue needs only the per-saree details.

### 3.1 Seller Accounts

**Status: Available.** Sidebar: **Marketplaces → Seller Accounts**.

Every account has its own internal ID, its own listing records and its own saved template details, so data from one store is never mixed into another.

**Add an account**

1. Press **Add account**.
2. Choose the marketplace: **Flipkart** or **Meesho**. This cannot be changed later.
3. Type the **Store / display name** exactly as you want to see it everywhere, for example *Luxaro*. The app shows accounts by this name with a Meesho or Flipkart badge.
4. Type the **Flipkart Seller ID** or **Meesho Supplier ID** from your seller panel. It must be unique.
5. Type the **Registered email**. Phone, GSTIN (15 characters), Pickup pincode (6 digits) and Notes are optional.
6. Press **Add account**. A green message confirms it, and a card appears.
7. Repeat for all four stores.

No password or API key is needed: uploads use the marketplace's own Excel files.

**Identify each account**: each card shows the marketplace badge, store name, Seller ID, live listing count, status and last activity. The tabs **All / Flipkart / Meesho** and the search box (name, Seller ID or email) narrow the list.

**Edit an account**: press **Edit** on its card, change the fields and press **Save changes**. The marketplace stays fixed.

**See details**: press **Details** to see contact data, Live / Pending / Failed counts, its 20 latest listings (with a link to open all of them or import a CSV), and the optional encrypted API credentials. **Check connection** reports whether API keys are saved; it does not upload anything.

**Switch an account off or on**: use the toggle on the card. Switching off asks first. An inactive account is hidden from New Catalogue, Bulk Upload and Duplicate Check, and its records and history are kept.

**Delete an account**: press the bin icon. The app looks first at what belongs to the account:

- If catalogues or listings were made for it in this app, it cannot be deleted, because the duplicate check needs them. You are offered **Switch it off instead**.
- Otherwise it asks before deleting the account, together with its imported listings. This cannot be undone.

**Account-specific settings** live on **Platform Templates → Seller account details** (brand, manufacturer and packer details, and for Flipkart the account's own template file). See 3.3.

**Avoid mixing accounts**: always check the store name before you import a file or press Save. Import each account's export into that account only. Upload each downloaded file only in the account named in its row under *Catalogues made here*.

### 3.2 Saree Categories

**Status: Available.** Sidebar: **Catalogue → Saree Categories**.

A category (for example Jamdani, Jacquard or 3D) holds the details that are the same for every saree in it.

1. Press **Add category**, type the name and an optional description.
2. Under **Common details**, add your own notes such as *Fabric: Cotton* (or pick a suggestion). These notes are shown on Platform Templates to remind you what to fill.
3. Save. Use **Edit** to change it, the toggle to hide it from New Catalogue, or the bin to delete it.

The marketplace-specific category values (fabric, pattern, occasion and so on in each platform's own words) are filled on Platform Templates → Category details.

### 3.3 Platform Templates

**Status: Available.** Sidebar: **Catalogue → Platform Templates**.

A platform template is the marketplace's own bulk-listing Excel file. The app keeps the original file and writes your sarees into it, so every sheet, drop-down and hidden marker stays as the marketplace gave it. You fill the fixed details once, and New Catalogue fills them on every row.

**Get the files**

- Meesho: Supplier Panel → Catalog Uploads → Bulk Upload → Sarees → download the Excel template.
- Flipkart: Seller Hub → Listings → Add in bulk → Sarees and your brand → download the template. The .xls file can be uploaded as it is.

**Upload**: press **Upload template** and choose the file. The app reads every column, whether it is required, and its drop-down choices. Uploading a newer file for the same template replaces it and keeps your saved values.

**Fill the tabs.** Each tab is read-only until you press **Edit**; then press **Save** or **Cancel**. An amber number on a tab counts required fields still empty; a green tick means none.

| Tab | What goes here | Examples |
| --- | --- | --- |
| Same for every listing | Values used on every row, whatever the account or category. | GST 5, Country India, Inventory, Flipkart Procurement type and SLA. |
| Seller account details | Values for one account, used for all its categories. Pick the account with the buttons at the top. | Brand, manufacturer and packer name and address. |
| Category details | Values for one category on this platform, shared by all accounts of the platform. | Fabric, pattern, occasion, blouse, type, and the fabric-dependent HSN, net weight and Flipkart Sari Purity. |
| All fields | Every column and where its value comes from. In Edit you can switch a field to *Typed for each saree* or to one of the saved tabs, or show a hidden field again. |  |

Where a value comes from, in the order the file is built (later wins): global defaults → Same for every listing → Seller account details → Category details → what you type per saree.

**Flipkart: per-account template and brand.** Flipkart puts the account's seller ID into the template's file name and only accepts files under that exact name. For each Flipkart account, open **Seller account details**, pick the account, and press **Upload this account's template** with the copy you downloaded while signed in to that account. **Brand** must be a brand Flipkart approved for that account in Sarees, spelled exactly the same. *Generic* fails unless Flipkart approved it for you.

**When a marketplace changes its template**: download the new file and upload it again. Your saved values are kept; check each tab for new required fields (amber numbers).

**Fabric details and recommended fields.** HSN, net weight and Flipkart Sari Purity depend on the fabric, so they are set on **Category details** for each category. A category that leaves one empty uses the template's default (HSN 5407, 495 g), and New Catalogue warns you before Save. Optional fields marked *(recommended)* (Occasion, Pattern, Pallu, description …) are worth filling because buyers filter by them. New Catalogue lists the empty ones above the Save bar, but never blocks Save.

### 3.4 Settings

**Status: Partly available.** Sidebar: **System → Settings**.

| Tab | Status | What it does |
| --- | --- | --- |
| Profile | Available | Change your name, sign-in email and password. |
| Photo hosting | Available | Connect Cloudinary (Cloud name, API Key, API Secret). Needed to upload photos on New Catalogue; without it you can paste image links. The secret is stored encrypted. |
| Duplicate rules | Available (read-only) | Shows the fixed rules: same SKU blocks, same main photo blocks, similar names or other photos are ignored. |
| Integrations | Information only | Uploads use Excel files until an official API is confirmed. |
| Image processing, Notifications, Data & backup | Planned | Preview only; settings here are not saved yet. |

## 4. Products

**Status: Partly available.** The Products page is a read-and-manage list of central product records. Every saree you save on New Catalogue is added here automatically. Adding a product by hand on this page, product cost, procurement type and supplier details are **Planned**.

Sidebar: **Catalogue → Products**. The search box at the top of every page also opens Products with your search.

### Products and listings are different things

- A **product** is your saree, recorded once, with an internal Product code and an SKU.
- A **listing** is that saree in one seller account. One product can have up to four listings, one per account. Listings live on **Existing Listings**.

### Where products come from today

- **New Catalogue (Available).** Every saree you save on New Catalogue becomes a Product, so you never type it twice. The Product takes the saree's SKU, name (the SKU when no name was typed, as on Flipkart), colour, selling price, MRP, main photo and saree category. Its listing in each account you saved it to is linked to it, so the eye icon shows where it is.
- **One Product per SKU.** Saving the same SKU again, for another account or for the other platform, links to the Product that exists; it never makes a second one. A Product made on the older form, or one with the same SKU, is linked and keeps its own details.
- **Older catalogues.** Sarees saved on New Catalogue before this was built get their Products the next time the app starts.
- **The older single-saree form** (removed on 10 December 2026) made the other Product records on this page.

Releasing a saree from a catalogue (chapter 9) keeps its Product, so you can fix it and save it again without typing it.

### What the list shows

| Column | Meaning |
| --- | --- |
| Product | Photo, name, internal Product code and SKU. |
| Fabric / Colour | From the product record. |
| Price | Selling price, MRP and discount. |
| Catalogue | Status (Draft or Ready), catalogue code and photo count for older products; *From New Catalogue* for sarees saved there. |
| Live in accounts | A small tag for each account where it is live. *Not live yet* when none. |
| Created | Date the record was made. |

### Managing products

1. **Search** by name, SKU, Product code or colour.
2. **Filter** by fabric, and by *Live in at least one account* or *Not live anywhere* (products not yet listed).
3. **Sort** by newest, oldest, name or price.
4. Press the **eye** icon to see details: fabric, colour, pattern, length, blouse, prices, HSN and GST, weight, package size, description, and the **listing in each account** (status, or *Not listed*).
5. Tick rows to **Export** them to CSV or **Delete** them.

**Deleting** asks first. It removes the product, its catalogue and its photos from the app. Products already listed in a seller account are kept and reported as not deleted, and nothing on Meesho or Flipkart is ever touched.

### Fields from the specification

| Field | Today |
| --- | --- |
| Internal Product ID | Available (Product code). |
| SKU, name, images, description | Available on records from the older form. |
| Creation date | Available. Last updated date is stored but not shown. |
| Product cost | **Planned** |
| Procurement type (Purchased Stock or Borrowed) | **Planned** |
| Supplier or distributor details | **Planned** |
| Internal notes | **Planned** |
| Product status (active or inactive) | **Planned** |
| Add New Product button, edit, replace images | **Planned** |

### Procurement types (Planned)

When built, each product will record how you got it:

- **Purchased Stock**: bought from a distributor and kept in your own inventory. Record the product cost.
- **Borrowed Products**: taken from a distributor for a time. Record the distributor and the agreed cost or settlement amount.

This matters for profit (what you paid against what Meesho or Flipkart settles) and for knowing which sarees must go back to a distributor.

### When to register a product (Planned workflow)

Register a saree once, then make a listing for each account from it. Example: the Blue Printed Saree SR2001 is one product; it can have a Meesho 2 listing and a Luxaro listing, both pointing to the same product.

## 5. Existing Listings

**Status: Available.** Sidebar: **Marketplaces → Existing Listings**. This page is the record of what is already listed in each seller account. The duplicate check compares every new saree against it, so it must be complete for all four accounts.

- **Products** = your central saree records (chapter 4).
- **Existing Listings** = what is in each marketplace account, one record per seller SKU per account.

### 5.1 Import existing listings

Import each account on its own, because a listing belongs to exactly one account and the duplicate check needs to know which one.

1. Sign in to the seller panel of one account.
   - Meesho: Inventory → **Bulk Stock Update** → download the sheet. Don't change it.
   - Flipkart: Seller Hub → Listings → download the listings file. It can be imported as it is, including its second explanation row.
2. Flipkart: if the file is Excel, save it as **CSV UTF-8** (Excel: File → Save As → CSV UTF-8). Meesho: the Excel file is read as it is. Up to 5,000 rows per file.
3. In the app, open **Existing Listings** and choose the same account in the account drop-down (it shows store name and marketplace).
4. Press **Import file**, then **Choose CSV file** (Flipkart) or **Choose file** (Meesho).
5. The app checks the file without saving anything and shows a preview: each row marked **New**, **Update** or **No change**, rows **linked to your catalogues by SKU**, **uncertain uploads confirmed**, rows **with problems (skipped)**, and columns it did not use.
6. Meesho: an amber note shows when the file's Catalog IDs already belong to your other Meesho store. Stop and check which store you downloaded it from.
   Read the amber note if listings recorded for this account are missing from the file. They are kept; delete them by hand only if they were really removed from the seller panel.
7. Press **Import N listings**. A message reports how many were added, updated, linked and skipped.
8. Fix skipped rows in the file (usually a missing Seller SKU) and import again. Importing the same file twice is safe: known SKUs are updated, never duplicated.
9. Repeat for the other three accounts.

No export file? Press **Download template** in the import window, fill in Seller SKU (required) and optionally Listing ID, FSN or Product ID, Title and Status, and import that.

**Add listing** records a single listing by hand.

### 5.2 What a listing record holds

| Field | Meaning |
| --- | --- |
| Account | The seller account it belongs to (chosen before import). The marketplace follows from the account. |
| Seller SKU | Your SKU in that account. This is what the duplicate check matches. |
| Listing ID | Flipkart Listing ID, or Meesho Catalog ID. Several sarees of one Meesho catalogue share its Catalog ID. |
| SKU on Meesho | The sheet's Style ID, which is the same as the SKU in every file this app makes. |
| FSN / Product ID | Flipkart FSN, or Meesho Product ID. |
| Title | Product title from the file. |
| Status | See 5.3. |
| Source | *Imported*, *Added by you*, or *Uploaded by app* (made on New Catalogue). |
| Your catalogue | The linked catalogue, if any. |

Last import date is shown per account at the top right of the table. Category, listing creation date and other marketplace-specific columns are not stored yet (**Planned**).

### 5.3 Listing statuses

The app keeps six statuses. On import, the marketplace's own words are translated:

| Marketplace status in the file | Stored as | Blocks a new copy? |
| --- | --- | --- |
| Active, live, inactive, paused, blocked, out of stock, or empty | Uploaded (shown as live) | Yes |
| Pending, in progress, processing, in review, QC, draft, submitted | Pending | Yes |
| Rejected, QC failed, failed, error | Rejected | No, unless it has a listing ID |
| (set by hand or by the app) Processing | Processing | Yes |
| (set by hand) Failed | Failed | No, unless it has a listing ID |
| (set by hand) Duplicate | Duplicate | Yes |

Inactive, paused and blocked listings still exist in the account, so they count as live and still block a new copy. For Meesho, the page shows what the file says. The Bulk Stock Update sheet has no status column, so its listings show as *In stock* or *Out of stock* (all sizes together). It doesn't say which are paused or blocked; check those in the Supplier Panel. For Flipkart, showing them separately is **Planned**.

### 5.4 Connect listings to catalogues

- A listing whose Seller SKU equals one of your catalogue SKUs is linked automatically on import.
- For the others, press **Link…** on the row, search your catalogues and press **Link**. Use the unlink icon to undo.
- If you cannot tell which saree a listing is, leave it unlinked. Its SKU still blocks a duplicate.
- Linking to the Product records of chapter 4, and creating a product from a listing, are **Planned**.

### 5.5 Manage listings

1. Choose the account in the drop-down (one account at a time).
2. Search by Seller SKU, listing ID, FSN or title.
3. Filter **Linked to a catalogue** or **Not linked**.
4. Edit or delete imported and hand-added rows with the pencil and bin icons. Rows made by the app are read-only.
5. Keep data fresh: re-import each account after every upload and at least once a week. Old data means the duplicate check can miss a listing.

A marketplace-wide view, status filters and import history are **Planned**.

## 6. Duplicate detection

**Status: Available, with two rules only: same SKU and same main photo.** Name, description, attribute and "similar-looking" matches are deliberately not used, so the app never blocks a saree on a guess.

### 6.1 When the check runs

| Moment | Runs? | Where |
| --- | --- | --- |
| Pressing **Save & download** on New Catalogue | Yes, always, and nothing is made if anything clashes | New Catalogue |
| On demand for catalogues from the older form | Yes, press **Check now** | Duplicate Check |
| Before uploading selected catalogues | Yes, step 4 of the wizard | Bulk Upload |
| After importing existing listings | Indirectly: the next check uses the new data. The import itself links matching SKUs and confirms earlier uploads. | Existing Listings |
| When adding a product by hand with an existing SKU | **Planned** (no Add Product yet). A saree saved on New Catalogue with a SKU that already has a Product is linked to it. | Products |

### 6.2 The two rules

**Same SKU.** SKUs are compared after trimming spaces and ignoring letter case, so *sr2001*, *SR2001* and "SR2001 " (with a trailing space) are the same SKU. A SKU used twice in the same New Catalogue batch is also a clash.

**Same main photo.** Only the first photo of each saree counts. It clashes when it is the same link or the same picture: the same shot and angle, even saved again, resized, saved as PNG, slightly cropped or slightly brighter. The same pose in another colour is not the same photo. Photos 2 to 8 may be reused freely, which is what **Make photo listings** relies on (chapter 7).

| Check type in the specification | Today |
| --- | --- |
| SKU matching, exact, with case and space normalisation | Available |
| Marketplace listing matching (seller SKU, listing records) | Available, through Existing Listings |
| Image matching | Available for the main photo only, as an exact-picture match |
| Product name, description or attribute matching | Not used, by design |
| "Possible duplicate" image similarity with manual confirmation | **Planned** (not built) |

### 6.3 Which accounts are compared

**New Catalogue (SKU and main photo: all accounts).** One saree keeps one SKU on every account, on Meesho and Flipkart. Shortly after you type a SKU in step 4, and again when you press Continue, the app looks for it in all your accounts: imported or hand-added listings, and catalogues made on New Catalogue.

- **New everywhere**: no message. One catalogue can go to all your accounts together.
- **Already in an account you ticked**: Continue stays off. Untick that account in step 1, or use a new SKU.
- **Only in accounts you did not tick**: the app names them and asks *Is this the same saree?* Press **Yes, same saree** to continue with the same SKU. If it is a different saree, type a new SKU.

The app knows only the listings it has, so import each account on Existing Listings first (chapter 5). Also:

- each main photo is checked against **all four accounts**. A main photo already used by **another SKU** blocks wherever it is. The same saree (same SKU) may reuse its own photos in an account it is not listed in yet;
- a saree you made on New Catalogue for Meesho may be made again for Flipkart (or the other way round) with the **same SKU and the same photos**, once you say it is the same saree. That is how one saree goes to both platforms under one SKU.

A Product with the same SKU never blocks: it is the same saree, and the new listings are linked to it (chapter 4).

**Duplicate Check and Bulk Upload (account by account).** Each catalogue is checked against each chosen account on its own: that account's listings and the catalogues listed there. This is the account-wise check from the specification.

Example with SR2001, already live in Meesho 1 and TRENDSPHERE2 (imported):

| Account | Duplicate Check page | New Catalogue Save (that account ticked) |
| --- | --- | --- |
| Meesho 1 | Blocked: already exists | Blocked |
| Meesho 2 | New: allowed | Asks *Is this the same saree?*, then allowed with the same SKU and photos |
| Luxaro | New: allowed | Asks *Is this the same saree?*, then allowed with the same SKU and photos |
| TRENDSPHERE2 | Blocked: already exists | Blocked |

Tick Meesho 1 together with Meesho 2, and the whole Save is blocked, because SR2001 is already in Meesho 1. Tick only the accounts where the saree is new.

### 6.4 Run a check on the Duplicate Check page

1. Open **Marketplaces → Duplicate Check**.
2. In **Catalogues to check**, search by catalogue code, name or SKU and pick one or more.
3. Pick the accounts (all active accounts are chosen at first; **Select all** resets).
4. Press **Check now**.
5. Read the banner: green *No duplicates found*, or red *N uploads blocked: already exist in the account*.
6. Read the card for each catalogue: one line per account, *Blocked* with the reason (SKU tag icon or photo icon), or *New*.
7. If allowed pairs remain, press **Continue to Bulk Upload** to carry them over.

This page only lists catalogues from the older form. For sarees typed on New Catalogue, the SKU check runs while you type in step 4, and everything is checked again when the file is made.

### 6.5 Results and what to do next

| Result in the specification | What the app shows | What to do |
| --- | --- | --- |
| Exact Duplicate | **Blocked** (Duplicate Check) or a red **⛔** line under the saree (New Catalogue) naming the SKU or photo and the account. New Catalogue asks *Is this the same saree?* when only other accounts have the SKU | Do not list it again in that account. If it is a different saree, give it a new SKU or put another photo first. |
| No Duplicate Found | **New** (Duplicate Check) or the file downloads (New Catalogue) | Continue. |
| Existing Listing Data Not Available | Amber **No listings imported yet** with an **Import** button, and an amber banner instead of the green *No duplicates found* | Press **Import**, import that account's listings, then check again. Do not upload before that. |
| Possible Duplicate | Not shown | **Planned** |
| Manual Review Required | Not shown | **Planned** |

### Rules the app follows

- A clash never deletes or changes anything. It only stops the file or the upload.
- An existing listing is never overwritten; the app only reads your listing records.
- Image matching only catches the same picture, so it is never a guess about a similar saree.
- When an account has no listings imported, the app never calls a saree *New* there: it shows **No listings imported yet** with an **Import** button. The upload is not blocked, so import first; the check can only see what you imported. Seller Accounts shows the same words and button for that account.

## 7. New Catalogue (create catalogues)

**Status: Available.** Sidebar: **Catalogue → New Catalogue**. This is the main working page. It turns the sarees you type into the marketplace's own upload file for each chosen account, after a full duplicate and field check.

### 7.1 Step by step

New Catalogue is a five-step wizard. The steps are shown across the top (on a phone: *Step 2 of 5* with a progress bar). A finished step shows a green tick, the current step is green, and a step with a lock can't be opened until every step before it is complete. **Continue** stays off until the step is complete, and the amber box under the step lists what is still missing. **Back** and the step names take you to earlier steps; nothing you typed is lost, and if a change there makes a later step incomplete, that step locks again until it is fixed.

1. **Marketplace & accounts**: pick Meesho, Flipkart or both, then tick their accounts (only the picked marketplace's accounts are shown), for example both Meesho accounts and one Flipkart account. Each ticked account gets its own file with its own details.
2. **Catalogue type**: for each marketplace on its own, choose **New catalogue** (a catalogue that isn't on that marketplace yet) or **Existing catalogue** (one already made in this app for that account). A saree can be New on Meesho and Existing on Flipkart. An existing catalogue belongs to one account, so with Existing keep one account of that marketplace ticked.
3. **Catalogue details**:
   - New: press the **saree category**, for example *Jamdani*, and the **template** if a marketplace has more than one. The **Fresh template** boxes and amber notes from before are here (*No Meesho template yet*, *N required details are not saved yet*, *Add your Cloudinary keys*, Flipkart's *already used* template file).
   - Existing: search and pick the catalogue. Only the catalogues of the ticked account are listed.
4. **Sarees & photos**:
   - New: fill **Design 1** as before: product name, selling price and MRP (with both marketplaces New, a Meesho and a Flipkart price box), the details, then each colour's **SKU**, colour fields and photos (**Add photos** takes JPG, PNG or WEBP up to 10 MB; **Paste link** adds an https link; the first photo is the main photo). **Add another colour of this design**, **Add another design**, **Make photo listings** and **Clear form** work as before. The listing check under each design audits it as a *New catalogue* for the accounts named next to it. If Continue is off, **Mark the missing details on the designs** outlines what is missing in red.
   - Existing: the catalogue's saved details (account, category, template, sarees, prices, photos) are shown read-only, because they are what went to the marketplace. You can tick which sarees are **Live** on the account and press **Save live status**. **Audit of the saved details** runs the same Meesho or Flipkart checks on what the catalogue sent, marked *Existing catalogue* with the account name; **Audit the live listing** opens the Listing Audit of the live page for that account.
5. **Review & generate**: every marketplace with its accounts, catalogue type, category, template or existing catalogue; every saree with SKU, price, MRP, photo count and listing check score; anything still missing with a **Fix in step N** link; and the recommended details. The button at the bottom says what it will do:
   - **Generate upload file(s)** for New: checks every SKU and main photo against all your accounts and makes one file per account (one .xlsx, or a zip). If anything is wrong a red box says *Nothing was made for any account*; **Go to step 4** shows the problems on the designs.
   - **Prepare updated file** for Existing: makes the catalogue's file again with the account's current template, leaving out the live sarees (the same as **Remake**).
   - **Generate & prepare files** when one marketplace is New and the other Existing.
   When the files are made they download and are listed with their catalogue type. **Next catalogue, same accounts** starts a new set of sarees with the same marketplaces, accounts and category.
6. Upload each file in the right account's seller panel (chapter 8.4). Nothing is uploaded to Meesho or Flipkart by the app.

**Save as draft** (bottom bar) saves the whole wizard in the database, so you can finish it later on this or another computer: open it from **Drafts** at the top of the page. Saving again updates the same draft. A draft is removed once its files are made. The page also keeps a copy in this browser as you type, so a refresh brings you back to the same step, and the browser asks before you leave the page with changes that are not saved as a draft. **Start over** empties every step (drafts and files already made are not touched). **Catalogues made here** stays under the wizard with Download, Upload, Remake, Live and Delete.

Your typing is kept in this browser while you work, so a page refresh does not lose it. **Clear form** (red button) removes every design, colour and photo after asking; the accounts and category stay chosen.

### 7.2 What is checked when you press Save

| Check | Example message |
| --- | --- |
| Required field empty, with where to fill it | *Brand is required (fill it in seller account details).* |
| Value not in the marketplace's drop-down | *“Maroon” is not an allowed Color. Pick one from the list.* |
| Too many values in a multi-choice field | *Occasion takes at most 3 values.* |
| Number checks (Flipkart prices must be whole numbers) | *MRP must be a whole number (no decimals), e.g. 1299.* |
| Field too long | *Seller SKU ID can be at most 64 characters.* |
| Selling price above MRP | *Selling price must not be more than MRP.* |
| Returns price above selling price (Meesho) | *Wrong/Defective Returns Price must not be more than the selling price.* |
| Flipkart Express with an SLA that is not 1 or 2 hours | *With Express, Procurement SLA is in hours: use 1 or 2 (hours).* |
| SKU used twice in the batch, or already in a ticked account (chapter 6) | *SKU SR2001 is used twice in this catalogue.* / *SKU SR2001 already exists in Meesho 1. Untick that account in step 1, or use a new SKU.* |
| Main photo already used (chapter 6) | *The main (first) photo of SKU … is the same as the main photo of SKU … in Luxaro. Put a different photo first.* |

One problem anywhere stops the whole batch for every account, on both platforms. This keeps the accounts in step.

### 7.3 Marketplace-specific information

Meesho and Flipkart use different field names and lists for the same saree (for example Meesho *Color* and Flipkart *Color* plus *Brand Color*, which gets the real shade when Flipkart's list doesn't have it, such as Rama; Flipkart needs an approved Brand per account and has no product name column). The design, SKU, photos and shared fields are typed once on New Catalogue; each platform's template, account details and category details stay separate on Platform Templates. To list one saree on both platforms, tick the Meesho and Flipkart accounts together: each platform's file is made exactly as it would be on its own.

**Done for you so files pass QC:**
- *Meesho refused words.* Meesho's QC refuses some words in the product name and description as "Error keywords", for example *navy* (a brand name). The Meesho file gets *dark blue* instead. What you typed, and the Flipkart file, stay as they are. It also changes *maroon* to *deep red*, *an* to *one*, *desi*, *real*, *chocolate* and *honey*, which Meesho flags as brand-like, and *care* to *washing* (Meesho refused “Care: cold water wash only” as the brand *Care*), *next* to *upcoming* (Meesho flagged “your next party”) and *aqua blue* and *aqua* to *rama* (*Aqua Blue* becomes *Rama* in the text; the Color column keeps *Aqua Blue*). A word added to this list by an app update joins your saved list once; if you delete it, it stays deleted. The list is in **Settings → Listing words**. New Catalogue shows each swap under **Listing check** and in step 5 before the file is made. When you add a file Meesho refused on **Failed QC** (or as a **QC result** on Upload History), the app offers to add any new word it names. The file is not made if a listed word would still be in the name or description. Meesho doesn't publish its list, so a new word can still be flagged once.
- *Photo listings go to Flipkart only.* Meesho blocks the same saree listed again with the same photos as a duplicate, and repeated blocks can affect the whole account. So the Meesho file gets only the first listing of each colour of a design; the extra listings made with **Make photo listings** (002, 003 …) go to Flipkart. **Remake** on an older Meesho entry takes them out too.
- *Photo listings on Meesho (optional).* By default Meesho gets only the first listing of each colour. To send all of them (001 with photo 1 first, 002 with photo 2 first, and so on), edit the Meesho account in **Seller Accounts** and tick **Photo listings in this account's Meesho file**. Try one design first and check QC.
- *Fresh template.* When you tick an account, a **Fresh template** box shows under it, with a link to Flipkart Seller Hub or the Meesho Supplier Panel. Download the template there and add or drop it in the box: it replaces that account's template (Meesho: the one template for all Meesho accounts) and keeps your saved details. A Flipkart template already used for a catalogue is marked in red, and Save is blocked until a fresh one is added, because Flipkart refuses a template file twice ("Feed is already present").
- *Photo listings that look alike.* If a listing's main photo looks very close to another listing of the same colour (here, or made before on the same account), Save and Remake stop with a yellow warning, because Flipkart refuses such a listing as "matches an existing product of yours" and then fails its whole colour group. Press **Leave it out**, or **Save anyway** / **Remake anyway**. A saree Flipkart already refused can be taken out of its catalogue with **Live → Leave ticked out of this catalogue**.
- *No contact details.* Phone numbers, emails, web links and "WhatsApp us" are refused in every listing text.
- *Blocked words.* Every listing text is checked before a file is made, with separate rules for Meesho and Flipkart. Copies (*replica*, *first copy*), other brands and designers, and claims such as *100% pure* are critical: nothing is made until you change them. Words such as *best quality* are warnings. Step 4 marks them while you type and offers other words; step 5 shows the full **Blocked words report**. Edit the list in **Settings → Listing words**. Full guide: [BLOCKED_WORDS.md](BLOCKED_WORDS.md).
- *Before you upload.* Open **Before you upload: a 1-minute check** under the Save button for the photo checks only you can do (plain background, no text or watermark, true colour, same photo order).
- *Flipkart Group ID.* Colours of one design share a Group ID, so Flipkart shows them as one product. Flipkart refuses a group with the same colour twice ("Grouping Failed"), so when a design repeats a colour (for example with **Make photo listings**), each colour's 1st listing forms one group, each colour's 2nd listing the next group, and so on.

**Flipkart listing check (from the Flipkart listing audit guide):** when a Flipkart account is ticked, each design gets a **Listing check** box under its price. It works without AI or internet and costs nothing.
- *Score and fix list.* A score out of 100 (*Good* from 85, *Needs work* from 60) and every problem marked **Critical**, **High**, **Medium** or **Low**: no main photo, fewer than 4 photos, empty or short description (under 250 characters), description that doesn't name the colour, fabric or "saree", offer or promotion words (*free*, *offer*, *sale*, *% off* …), empty or too few Search Keywords (Flipkart takes 5), empty Other Details (they show to buyers), empty specifications such as Occasion, Pattern or Border Details, no discount, or a discount over 80%. The check is advice: it never blocks Save.
- *Fill empty details.* Writes Search Keywords (up to 5, e.g. *art silk saree for women*, *banarasi saree*, *maroon art silk saree*, *wedding saree*), 3 to 5 Other Details points and a description from the saree's details (fabric, type, colour, work, border, blouse, occasion, care). Only empty fields are filled. The text names colour 1; every other colour gets its own colour name. Read what it wrote and correct anything that isn't true.
- *Search Keywords and Other Details per design.* These are usually saved once on the category. The listing check shows a box for each (one keyword or point per line); what you type there is used for that design instead of the category's value. Left empty, the category's value is used, as before.
- *What it can't do.* It can't read competitor pages or real search volumes (Flipkart doesn't allow automatic reading), and ratings, reviews and sales don't exist yet for a new listing. Flipkart writes the title itself from your details, so filling every detail matters most.

**Meesho listing check (from the Meesho saree growth playbook):** when a Meesho account is ticked, each design also gets a Meesho **Listing check** box (free, no AI).
- *Product name formula:* Fabric + Work/Print + Style + Saree with Blouse type + Occasion. It flags a name that says another fabric than **Saree Fabric** (*Cotton Saree* for an art silk saree), a too-short or generic name (*saree*, *Best Seller*), a keyword wall, a name over 100 characters, a festival word to remove later, *combo* with Net Quantity *Single*, and a regional weave (Kanjivaram, Paithani, Patola …) on a non-silk saree without *-style*. **Suggested name** shows a name built from your details, with the colour first so each colour of a design gets its own name; **Use this name** puts it in the Product name box.
- *True claims:* *pure silk* when the fabric isn't pure silk, and *handloom* when Loom Type is Powerloom (or empty).
- *Description:* empty, short (under 200 characters), hashtags or keywords only, missing the fabric, colour, blouse, length or washing advice, a blouse that differs from the **Blouse** field (e.g. *unstitched* when Blouse is *Running Blouse*), or the word *care*, which Meesho refuses as a brand. The written description never uses *care* (it writes *Cold water wash only.*). **Fill empty details** writes one from your details, with an honest colour note.
- *Details, photos, price, weight:* empty optional details (Blouse Color, Border Width, Loom Type, Pallu …), fewer than 4 photos, Meesho price not below MRP, and a net weight over 500 g (the next shipping slab).
- *Colour names:* a design with several colours whose name or description calls the first colour something else than **Color** (*Mauve* when Color is *Purple*). The app swaps the first colour's name for each other colour's, so a different word would stay on every colour.
- *What it can't do:* photo quality and colour accuracy, returns, ratings and dispatch speed stay with you and the Supplier Panel.
- *Compare with competitors:* on meesho.com open 2 or 3 similar sarees that sell well, press **Ctrl+S** and save each as **Webpage, HTML only**, then press **Compare with competitors** and pick the files. The app compares price, MRP and discount, rating and reviews, photos and details, lists the words in their product names that yours lacks, and the complaints in their reviews. On Meesho the cheaper of two near-identical sarees usually gets the order, so look at the price row first. The files are read on your computer and not uploaded.

**Audit a live Meesho listing:** the button at the top of New Catalogue. Save the product page of one of your live Meesho sarees (Ctrl+S, **Webpage, HTML only**) and pick it. The audit scores it out of 100 and lists what to fix: the product name (fabric that doesn't match Saree Fabric, missing colour, work or blouse, filler words), empty details, a short description, too few photos, no discount, a low rating or few reviews, out of stock, and **what your buyers complain about** in the reviews on the page, each with the fix. It also suggests a name from the formula. Add 2 or 3 competitor pages for the same comparison as above. Meesho changes its pages often: if something shows *Not found* but is on the page, send the saved file so the reading can be fixed.

**Meesho Returns** (left menu): in the Supplier Panel download the **Returns** report for the last 30 to 90 days, and if you can the **Orders** report for the same dates, then pick them here (CSV or Excel). The app groups every return by reason (colour different, wrong saree sent, damaged, missing blouse, fabric or quality, length, not like the photo, changed mind, and courier returns where the buyer refused or wasn't reachable), lists the sarees with the most returns (or the highest return rate, with the orders report) and says what to change for each. Fewer returns raise your quality score, which helps every catalogue rank. The files are read for the screen only and not saved.

### 7.4 After saving: Catalogues made here

At the bottom of the page, each saved file is listed with its code (for example *NC-3001*), platform, account, category, number of sarees, SKUs and date.

Each account's file is its own entry. **File** downloads it again. **Remake** makes it again from its saved sarees with the account's current template, without typing anything. Use it when Flipkart says *Feed is already present in our system. Please download a new file*: Flipkart takes each downloaded template only once, so download a new template in Seller Hub, upload it for that account on Platform Templates → Seller account details → **Replace this account's template**, then press **Remake** and upload the new file. The bin deletes only that one entry, for a file that was never uploaded, and frees its SKUs.

- **File** downloads it again. For Flipkart, a note shows the exact name to upload it under; Flipkart refuses a renamed file.
- Each saree in it is recorded as a **Pending** listing of that account, so it blocks a duplicate straight away.
- The bin deletes it after asking. Do this only if the file was **not** uploaded (for example the marketplace rejected it); its SKUs become free again.
- After the marketplace accepts the file, re-import that account on Existing Listings. The Pending records then become live (*uncertain uploads confirmed* in the import preview).

### 7.5 Catalogue states

| State in the specification | Today |
| --- | --- |
| Draft | The work in progress kept in this browser (one at a time). Saved server drafts are **Planned**. |
| Ready for Validation, Validated, Ready for Upload | Not separate states. Validation and duplicate check run together on Save; passing means the file is made. |
| Uploaded | Pending until a re-import of the account confirms it; then live (Uploaded). |

### In review (not in the app yet)

- **PR 21, Flipkart bank settlement**: shows what reaches your bank per order for local, zonal and national buyers, and the selling price needed for a target amount. Screen-only; the file is unchanged.
- **PR 23, Fabric details and recommended fields**: amber hints for empty recommended fields; never blocks Save.

## 8. Bulk Upload

**Status: Partly available.** Preparing many sarees together already works on **New Catalogue** (many designs and colours in one Save, one file per account). The **Bulk Upload** page is a wizard for catalogues from the older form: its selection and duplicate check work, and its final Upload step is **Planned** (Phase 5).

### 8.1 Preparing many sarees at once (New Catalogue)

Use New Catalogue for any number of sarees up to the template's row limit, shown as *Up to N per file* above the sarees.

1. Open **New Catalogue**, tick the Meesho and/or Flipkart accounts, choose the category.
2. Add one design per saree design and one colour per colour variant.
3. Press **Save & download**. All rows are validated and duplicate-checked together.
4. Fix every red item and press Save again until the file downloads.

If you have more sarees than one file holds, split them into several Saves, one per category, or one per block of rows.

### 8.2 The Bulk Upload wizard (older catalogues)

Sidebar: **Marketplaces → Bulk Upload**. A progress bar shows five steps.

1. **Catalogues**: tick *Ready* catalogues (search by name or code). Drafts cannot be chosen.
2. **Marketplace**: choose Flipkart, Meesho or both.
3. **Accounts**: tick active accounts (**Select all** is available). Press **Next: check for duplicates**.
4. **Duplicate check**: the account-by-account check of chapter 6 runs. Blocked pairs are shown in red; **Check again** reruns it. Press **Continue with N**.
5. **Upload**: shows how many catalogue × account pairs are allowed, per account. The **Upload (Phase 5)** button is locked: nothing is uploaded or marked uploaded yet.

### 8.3 Validation

| Check in the specification | Today |
| --- | --- |
| Missing SKU | Available (New Catalogue: required field) |
| Duplicate SKU | Available (in the batch and against all accounts) |
| Missing product images | Available when the template marks the image column required |
| Invalid image format | Partly: uploads accept JPEG, PNG and WEBP only; pasted links must be https |
| Missing mandatory attributes | Available, with where to fill each one |
| Invalid prices | Available (number, whole number on Flipkart, selling price not above MRP) |
| Invalid category or wrong template | Prevented: you can only pick categories and templates of the chosen platform |
| Duplicate existing listing | Available |
| Per-product result table (Ready, Duplicate, Fix) | Problems are listed under each saree; a separate result table is **Planned** |

To correct an error: read the red line under the saree, fix that field (or the saved value on Platform Templates, when the message says so), and press Save again. Example from the specification:

| Saree | What New Catalogue shows | Action |
| --- | --- | --- |
| SR1001 | No red lines | Nothing |
| SR1002 | ⛔ SKU SR1002 is already in Meesho 1 | Do not list again, or use a new SKU if it is a different saree |
| SR1003 | Image 1 is required | Add a photo |
| SR1004 | Selling price must not be more than MRP | Fix the price |
| SR1005 | No red lines | Nothing |

No file is made until SR1002, SR1003 and SR1004 are fixed or removed.

### 8.4 The upload file and the seller panel

The app fills the marketplace's own template: it keeps the original file, writes one row per saree into the product sheet, and maps every value from where Platform Templates says it comes from. The download is the file to upload.

**Meesho**

1. Sign in to the Supplier Panel of the account named in the file's row under *Catalogues made here*.
2. Catalog Uploads → Bulk Upload → Sarees → upload the downloaded .xlsx.
3. Wait for Meesho's QC result.

**Flipkart**

1. Sign in to Seller Hub of the account named in the row (Luxaro or TRENDSPHERE2).
2. Listings → Add in bulk → upload the file under the exact name shown (do not rename it).
3. Wait for Flipkart's QC result.

### 8.5 Generating, submitting and confirming are three steps

| Step | Who does it | Today |
| --- | --- | --- |
| Generate the file | The app | Available |
| Submit it to the marketplace | You, in the seller panel | Manual. Direct API upload is **Planned** only if an official API is confirmed for your accounts. |
| Confirm the result | You, by reading the QC result file on Upload History, or re-importing the account's listings | Available |

### 8.6 Partial uploads

When the marketplace accepts some sarees and rejects others:

1. On **Upload History**, read the panel's QC result file for that file (chapter 9). Accepted sarees become live; each refused saree shows *Refused* with the reason.
2. For each refused saree, either press **Fix** and then **Retry** (a new file with only the refused sarees), or press **Release** to take that one saree out of the file on its own (its SKU is freed on that account and it stays in Products).
3. The live sarees are never touched by Fix, Retry or Release. Deleting a catalogue under *Catalogues made here* also keeps the SKUs that are live recorded on the account.

## 9. Upload History

**Status: Available (Phase 5).** Sidebar: **Marketplaces → Upload History**.

**Why you still press Upload on the seller panel.** Flipkart's free Seller API only works on listings that already exist (price, stock, on/off): it can't create a new saree, send photos or saree details. Meesho has no API for ordinary sellers. So the app can't upload a new catalogue for you. It makes the file, and this page tracks it from there.

### What the page shows

Every file made on New Catalogue, one per seller account, newest first. Four boxes at the top count the files in each status; click a box to show only those.

| Status | Meaning |
| --- | --- |
| **Not uploaded** | Made, not on the seller panel yet. |
| **Waiting for QC** | You marked it uploaded; the marketplace hasn't finished QC. Its sarees show as *Processing* on Existing Listings. |
| **Needs fixing** | The QC result file says some sarees were refused. Fix them and press **Retry**. |
| **Partly live** | Some of its sarees passed QC and you ticked them live. |
| **Live** | Every saree in it is live. |

Filter by seller account or status, or search for a SKU, an NC- code or the reference you typed. Click a file to see its sarees (each Live, Waiting for QC or Not uploaded) and its history: made, downloaded, marked uploaded, remade, live sarees updated, sarees left out.

### Upload a file, step by step

1. On the file's row, press **Upload**.
2. Press **Download the file**. A Flipkart file downloads under the exact name Flipkart gave its template. Don't rename it.
3. Press **Open Flipkart Seller Hub** or **Open Meesho Supplier Panel**, sign in to the account named in the box, and upload the file there.
4. **Reference** (optional): for Flipkart it is filled in from the file name (the FK_REQ… code). For Meesho, type anything that helps you find the upload on the panel later.
5. Press **I uploaded it**. The file shows *Waiting for QC*.
6. When QC is done, press **Live** on the row and tick the sarees that passed (or **All passed QC**). The file shows *Partly live* or *Live*. Live sarees stay taken on that account, and Remake leaves them out of the next file.

The same **Upload** button is on New Catalogue, next to each file under *Catalogues made here*.

**Undo.** Opened the wrong file? Click the row, then **Not uploaded after all** (only while none of its sarees is live). **Edit reference** changes the reference.

**Remake.** A remade file is a new file, so it goes back to *Not uploaded*: upload it and mark it again.

### Read the QC result file, step by step

Both marketplaces give back your own file with their result columns filled in: Flipkart's status report has **Catalog QC Status**, **QC Failed Reason**, **Product Data Status** and **Disapproval Reason** (and the **Flipkart Serial Number**, the FSN, once the product exists); Meesho's error file has **ERROR STATUS** and **ERROR MESSAGE**. The app finds these columns by name, so a newer template still reads.

1. On the seller panel, open the upload and download its result file.
2. On Upload History, press **QC result** on the file's row (on a file not marked uploaded yet: click the row, then **I have its QC result**).
3. Choose the result file. The app shows what it found: **Live**, **Refused** (with the reason), **No result yet**, and SKUs not in the file. Nothing is saved yet.
4. Press **Save the result**. Live sarees are ticked live (with the FSN kept on Existing Listings for Flipkart); refused ones show in red with the reason, and the file shows **Needs fixing**. A file with a result counts as uploaded.

Rows are read loosely, because the words differ between files: *failed*, *rejected*, *disapproved*, *error* or any reason means refused; *passed*, *approved*, *success*, *live* or *no error* means live; anything else (empty, *in progress*) is left as it was. Sarees already live stay live. A result file of the other marketplace, or one without any SKU of this file, is refused with a message.

### Fix and retry refused sarees

1. Click the row. Next to each refused saree, read the reason and press **Fix**.
2. Change what QC refused: the product name (Meesho), prices, photo links (one per line, the first is the main photo) or the other per-saree details. The SKU stays. A main photo that is already another saree's main photo is refused. Details that are the same for every saree (brand, fabric, HSN…) are changed on Platform Templates and Saree Categories.
3. Press **Retry**. The refused sarees move into a **new file** (a new NC- code, *Not uploaded*), made with the account's current template. The old file keeps the rest and its record. If every saree of the file was refused, the same file is simply made again.
4. Upload the new file and mark it uploaded, as above.

If Retry says a photo listing may be refused as the same product again, change its main photo with **Fix**, or press **Make it anyway**. If the template now asks for a new field (such as Meesho's Return Discount), type it once for all the sarees.

If the seller panel refuses the retry file because the SKU already exists there, fix that saree on the panel itself instead.

### Failed QC: find the reason and fix it

Sidebar: **Marketplaces → Failed QC**. Use this page for any refused file, of any Flipkart or Meesho account, also one this app didn't make.

1. On the seller panel, download the result file of the upload that failed.
2. On Failed QC, press **Choose files** (or drop the files). You can add files of several accounts together; each gets its own card.
3. Check the account on the card. A Flipkart file says itself which account it belongs to. A Meesho file is matched by the brand and address in it, so change the account if it is wrong.
4. Read the reason under each saree. **Ready to fix** needs nothing from you; **Needs your answer** asks for the detail only you know; **Already listed** can't be sent again. If nothing in the file can be corrected, a green **Nothing to fix** message at the top of the card says why, and there is no Fix button. If you already corrected a detail in the Excel file, tick **I corrected this in the file already**.
5. For Flipkart, add a freshly downloaded template if the card asks for one. Flipkart takes each downloaded template only once.
6. For Meesho, choose what goes in the new file. **Full file** holds the corrected sarees and the others that had no problem: cancel the old upload on Meesho first, or they may be listed twice. **Only the corrected sarees** is for when the others are live or in QC already.
7. Press **Fix**. The corrected file downloads, made for that same account. If the button is grey, the list beside it says what is still needed. Sarees that are already listed always stay out.
8. Upload it on the seller panel, signed in to the account named on the card.

| Reason | What Fix does |
| --- | --- |
| Already listed (matches an existing product of yours) | Leaves the saree out and shows the live SKU and FSN with the new photo, price and stock, so you can update the live listing. A new description, photo or SKU doesn't bring the Fix button back: press **Change the description**, copy the text and paste it into the live listing. It never rewords a saree to get past this check. |
| A compulsory detail is missing (such as parcel size) | Fills it from your saved settings, or asks you. |
| Grouping failed | Puts repeated colours into groups of their own. |
| Not approved for the brand | Uses the brand saved for the account if the file had another one. Otherwise get the approval first, then tick the box. |
| Refused word (Meesho) | Replaces it from Settings → Listing words, or asks you to rewrite the text. A word marked *Warning* may stay if it isn't a brand or a prohibited item: tick the box. |
| Photo, price or a value not accepted | Asks for the right one. |
| No error given ("0 errors found") | Sends the saree again: another saree of its colour group was refused. |
| Anything else | Shows the marketplace's own words. Correct the detail, or sort it out on the panel and tick the box. |

If the sarees were made in this app, Upload History is updated too: refused sarees keep their reason in the old file, and the corrected ones move to a new NC- file. A saree corrected here still has to pass the marketplace's QC.

### Release one refused saree

Use this when one saree failed and you want to take it out of the file on its own, for example to fix it later or list it elsewhere, without redoing the rest.

1. Click the row and find the refused saree (it shows *Refused* and the reason).
2. Press **Release** next to **Fix**, then **Release** again to confirm.
3. The saree leaves this file. The other sarees, and the ones already live, stay exactly as they are. Its SKU is freed on that account, and its Product stays on the Products page.
4. Later, save it again on New Catalogue for that account; the SKU check now allows it.

A live saree cannot be released: it is on the marketplace. The last saree of a file cannot be released either; delete the catalogue on New Catalogue instead. The release shows as *Saree released* in the file's history.

### Not tracked here

- Bulk Upload's older catalogues; make files on New Catalogue.
- Changes to listings that are already live (price, stock): do these on the seller panel.

## 10. Complete workflows and practical examples

### 10.1 One saree across four accounts: SR2001

Blue Printed Saree, SKU SR2001, cost ₹500, purchased stock. It is already live in Meesho 1 and TRENDSPHERE2. The goal is to add it to Meesho 2 and Luxaro.

| Account | Listing exists? | Wanted action | What the app does |
| --- | --- | --- | --- |
| Meesho 1 | Yes | Skip | Blocks SR2001 when Meesho 1 is ticked (correct) |
| Meesho 2 | No | Prepare catalogue | Asks if it is the same saree, then allows SR2001 with the same photos |
| Luxaro | No | Prepare catalogue | Asks if it is the same saree, then allows SR2001 with the same photos |
| TRENDSPHERE2 | Yes | Skip | Blocks SR2001 when TRENDSPHERE2 is ticked (correct) |

Cost and procurement type cannot be recorded yet (**Planned**). Step by step:

1. **Existing Listings**: import all four accounts, so SR2001 shows in Meesho 1 and TRENDSPHERE2.
2. **Duplicate Check** (only if SR2001 is a catalogue from the older form): check it against all four accounts. It shows Blocked in Meesho 1 and TRENDSPHERE2, New in Meesho 2 and Luxaro. This is the account-wise answer.
3. **New Catalogue**: tick **Meesho 2** and **Luxaro** only (not Meesho 1 or TRENDSPHERE2), then pick the category.
4. Type the design (name, ₹ prices, description) and the colour (SKU **SR2001**, colours, the same photos). Press **Yes, same saree** when the app asks, then make the file.
5. Upload the Meesho 2 file in Meesho 2 and the Luxaro file in Luxaro under the exact file name shown.
6. SR2001 is on **Products** once, with its listings in Meesho 2 and Luxaro linked to it.
7. After both marketplaces accept, re-import Meesho 2 and Luxaro on Existing Listings. SR2001 shows as live in all four accounts.

### 10.2 First-time setup

Follow chapter 1. In short: Seller Accounts (4) → Saree Categories → Settings → Photo hosting → Platform Templates (Meesho and Flipkart, three tabs each, plus each Flipkart account's own template file) → Existing Listings (4 imports) → Dashboard check.

### 10.3 When a new saree arrives

1. Search for its SKU in the top search box (Products) and on Existing Listings for each account. If it is there, it is already listed.
2. Open **New Catalogue**, tick the Meesho and/or Flipkart accounts, choose the category.
3. Type the design and each colour, add photos.
4. Press **Save & download**, fix any red items, save again.
5. Upload each file in its seller panel.
6. After acceptance, re-import those accounts on Existing Listings.

Registering it on Products first is **Planned**.

### 10.4 More scenarios

| # | Scenario | What to do today |
| --- | --- | --- |
| 1 | A completely new saree | Chapter 10.3. |
| 2 | A saree that already exists | Step 4 shows ⛔ *SKU … already exists in …* and doesn't continue. Do not list it again there. |
| 3 | Duplicate in one account but not another | The Duplicate Check page shows it per account. New Catalogue asks if it is the same saree; see 10.1. |
| 4 | Importing existing catalogues | Chapter 5.1, one account at a time. |
| 5 | Paused and blocked listings | Import them like any other. They are stored as live and still block a new copy, which is what you want while they exist. |
| 6 | 50 sarees in bulk | New Catalogue: one design per design, one colour per colour, then one Save. Split into more Saves if the template's row limit is lower. |
| 7 | Partial upload failure | Chapter 8.6. |
| 8 | Retrying failed catalogues | Correct and re-upload in the seller panel. In-app retry is **Planned**. |
| 9 | Updating a product | Editing products is **Planned**. Change the listing in the seller panel; edit its record on Existing Listings if the SKU, ID or status changed. |
| 10 | Change a marketplace detail without changing the saree | Change it on Platform Templates (every listing, one account or one category). Only files made after the change use it. |
| 11 | Same design, three colours | One design, press **Add another colour of this design** twice. |
| 12 | List one saree several times in one account | **Make photo listings**: each copy gets another main photo and the next SKU number. |

## 11. Common mistakes, FAQ and troubleshooting

### Common mistakes

| Mistake | What goes wrong | Do this instead |
| --- | --- | --- |
| Importing one account's export into another account | The duplicate check blocks the wrong account and misses the right one | Check the account drop-down before **Import CSV**. Delete wrong rows, then import into the right account. |
| Skipping an account's import | That account looks empty; nothing can be compared | Import all four accounts. Watch for the amber *Nothing recorded for this account yet*. |
| Renaming a Flipkart file | Seller Hub refuses it | Upload it under the name shown under *Catalogues made here*. |
| Using the main Flipkart template for both accounts | The file carries the other account's seller ID | Upload each Flipkart account's own template on Seller account details. |
| Brand not approved for the account | Flipkart QC: *You Are Not Approved To Sell In This Vertical/Brand* | Use the brand Flipkart approved for that account, spelled exactly. |
| Deleting a made catalogue that went live | Its SKUs are freed and could be listed twice | Delete only files that were never uploaded. |
| Reusing the same first photo for a new SKU | Save blocks it | Put a different photo first, or use **Make photo listings**. |
| Never re-importing after uploads | Sarees stay Pending; Dashboard live counts are low | Re-import each account after the marketplace accepts a file. |

### FAQ

**Why can't I add a product on the Products page?** Adding products by hand is Planned. Save new sarees on New Catalogue: each one is added to Products automatically.

**Can the same saree be on Meesho and Flipkart with the same SKU?** Yes. Make it for both together, or later for the other platform: the app then asks if it is the same saree.

**Can the same saree be in both Meesho accounts with the same SKU?** Yes. Tick only the account where it is new, and press **Yes, same saree** when the app asks. See 10.1.

**One saree in a file was refused. Do I have to redo the whole file?** No. Press **Fix** and **Retry** for it, or **Release** it to take it out of the file on its own (chapter 9).

**Why is a paused listing counted as live?** It still exists in the account, so listing it again would be a duplicate.

**Do I need API keys?** No. Files are uploaded by you in the seller panel.

**Where is my half-typed catalogue?** In the same browser on the same computer, kept automatically until Save or **Clear form**.

**Does the app change anything on Meesho or Flipkart?** No. It only makes files and keeps its own records.

### Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| *Add photos* is greyed out | Cloudinary is not connected | Settings → Photo hosting, or use **Paste link**. |
| *No Meesho template yet* | No template uploaded for that platform | Platform Templates → Upload template. |
| *N required details are not saved yet* | Empty required fields on a template tab | Open Platform Templates; fill the tabs with amber numbers. |
| An account is missing on New Catalogue | It is switched off, or belongs to the other platform | Switch it on in Seller Accounts, or choose the other platform. |
| A category is missing on New Catalogue | It is hidden | Turn its toggle on in Saree Categories. |
| Import shows rows *with problems (skipped)* | Missing Seller SKU, or an explanation row | Fix those rows and import again. |
| *A red error appears after choosing the import file* | Not a CSV, or not UTF-8 | Save as CSV UTF-8 and try again. |
| *Nothing was made for any account* | At least one red problem | Fix every red line, press Save again. |
| The page shows an error box | Server not running or lost connection | Reload the page; on your own computer, check that `npm run dev` is still running. |
| Forgot password |  | In the project folder run `npm run reset-password`. |

## 12. UI/UX design guidelines

The app should look and behave like a calm, modern SaaS dashboard for daily business work: clean, minimal, consistent on every page, and simple for a non-technical user. At every moment the user should know where they are, what they are doing, what comes next, and whether the last action worked. The look is **Untitled UI** (free Figma kit): white pages, light grey lines, a purple accent and the Inter font. How to build a screen in it is in [UI_GUIDE.md](UI_GUIDE.md).

### 12.1 Layout and navigation

**Sidebar** (white, 256 px, fixed on desktop): grouped sections with short labels and one Lucide icon each; the current page on a light grey tile with a purple icon. Recommended order, following the daily workflow:

| Group | Pages (icon) |
| --- | --- |
| Overview | Dashboard (LayoutDashboard) |
| Catalogue | New Catalogue (FilePlus2), Products (Package), Existing Listings (ListChecks) |
| Checks and uploads | Duplicate Check (ScanSearch), Bulk Upload (UploadCloud), Upload History (History) |
| Setup | Seller Accounts (Store), Platform Templates (FileSpreadsheet), Saree Categories (Tags), Settings (Settings) |

The sidebar should support a collapsed (icons only) mode on laptops and become a slide-in drawer on mobile.

**Top bar**: page title with breadcrumbs, the product search, notifications, and the account menu (name, Settings, Log out).

**Page header** on every page: title, one-line description, one primary action on the right, secondary actions beside it. Example: *Products · One central record per saree · \[Add product\]*.

### 12.2 Dashboard

Use small summary cards (icon, number, label, one hint line), each clickable to the page where the user acts. Recommended cards: Total Products, Existing Listings, Active Listings, Pending Uploads, Successful Uploads, Failed Uploads. Use a chart only when it answers a question (for example live listings per account as horizontal bars). No decorative charts.

### 12.3 Tables

- Search box and filters above the table; result count and pagination below.
- Sortable column headers where sorting helps; column visibility only on wide tables.
- Row checkboxes for bulk actions; bulk action buttons appear only when rows are selected.
- Status as a badge with text; row actions as icon buttons with a tooltip on the right.
- At most 6 to 8 columns. Extra detail goes in a details drawer or modal.
- Tables scroll horizontally on small screens rather than squeezing text.

### 12.4 Status colours

Always colour plus a word, never colour alone.

| Colour | Meaning | Statuses |
| --- | --- | --- |
| Green | Success, active | Uploaded (Live), Active, New (allowed), Success |
| Red | Failed, blocked | Failed, Rejected, Blocked (Already exists), Exact Duplicate |
| Yellow / amber | Pending, warning | Pending, Possible Duplicate, Manual Review, Data Not Available, Partial Success |
| Blue / purple | Processing, information | Processing, Queued, Ready |
| Grey | Draft, inactive | Draft, Inactive, Cancelled |

### 12.5 Forms

- A visible label on every field, a red asterisk for required, *(optional)* for the rest.
- Placeholders show an example value, never the label.
- Validate inline next to the field, in plain words that say how to fix it (*Pincode must be 6 digits*).
- Group fields under short headings; show only fields that apply to the chosen marketplace and category.
- Save (primary) and Cancel (secondary) at the bottom right; long forms keep Save in a sticky bottom bar.
- Ask before any destructive action, naming exactly what will be lost.
- Read-only by default where values are rarely changed (Edit → Save or Cancel), as on Platform Templates.

### 12.6 Bulk upload

A guided stepper with a visible progress indicator: Select account → Category → Products → Complete details → Validate → Review results → Generate or upload → View history. Results are split into three clear groups: Ready, Duplicate warnings and Failed validation, each with a count.

### 12.7 Duplicate checker

Result labels: Exact Duplicate, Possible Duplicate, No Match Found, Manual Review, Data Not Available. For a match show the photo, SKU, name, marketplace, account, the existing listing's status and the reason in one sentence. Actions: View existing listing, Compare, Mark as reviewed, Cancel new catalogue. No technical words (no hash, no IDs without labels).

### 12.8 Upload history

Table columns: Upload ID, Date, Marketplace, Account, Total, Successful, Failed, Status, View details. Details list each saree with a readable error. Offer **Retry failed items** only when a retry is safe.

### 12.9 Responsive design

Desktop and laptop first. On tablets the sidebar collapses; on mobile it becomes a drawer, forms become one column, tables scroll sideways, and the primary action stays reachable (sticky bottom bar).

### 12.10 Empty, loading, success and error states

| State | Pattern | Example |
| --- | --- | --- |
| Empty | Icon, one sentence, the next action as a button | *No products found. Add your first product to get started.* \[Add product\] |
| Loading | Skeleton rows in tables, a spinner in buttons, a short label | *Loading existing listings…* |
| Success | Message at the top right with a green tick, that names the thing | *SR2001 added to Meesho 2.* |
| Error | Red box or toast in plain words, with a recovery action | *Unable to import this file. Please check the file format and try again.* \[Choose another file\] |

### 12.11 Consistency rules

- Spacing on a 4 px grid; cards 16 to 20 px padding; 24 px between page sections.
- One type scale: page title 30 px semibold (24 px on a phone), section title 16 px semibold, body 14 px, help text 12 px.
- Four button styles only: primary (purple), secondary (white with border), danger (red), ghost (text). One primary button per screen area.
- Same input, select, card, modal, badge and confirmation dialog components everywhere (the app's ui folder).
- Restrained palette: greys, purple accent, status colours from 12.4. Pink tag for Meesho, blue tag for Flipkart. No heavy shadows or decorative animation.

## 13. Gap list: where the app differs from the specification

The guide documents the app as built. This list names every place where the app or its UI differs from the specification, so you can decide what to build next.

### 13.1 Decisions made (14 December 2026)

All four open decisions were settled and built. None is open.

| # | Gap | Decision | Where it is described |
| --- | --- | --- | --- |
| D1 | New Catalogue blocked a SKU found in **any** account. | A SKU in a ticked account is stopped. Since 29 December 2026, a SKU found only in other accounts is stopped too, until you say it is the same saree. The main photo check still covers all accounts, except the same SKU reusing its own photos. | 6.3, 10.1 |
| D2 | An account with no listings imported could still show *New*. | It shows **No listings imported yet** with an **Import** button, and an amber banner. The upload is not blocked. | 6.5, Rules |
| D3 | New Catalogue did not create Products. | Each saved saree becomes a Product (one per SKU, linked if it exists), linked to its listings. Adding by hand stays Planned. | 4 |
| D4 | A made catalogue held all its SKUs; one failed saree could not be taken out alone. | **Release** on Upload History takes one refused saree out of its file, frees its SKU on that account and keeps its Product. | 9 |

### 13.2 Features marked Planned in this guide

| Area | Planned item |
| --- | --- |
| Dashboard | Status breakdown (active, paused, blocked, inactive) |
| Products | Add by hand, edit, replace images, product cost, procurement type, supplier, notes, active or inactive status |
| Existing Listings | Category, listing date and marketplace-specific columns; separate paused, blocked and inactive statuses for Flipkart; marketplace-wide view; status filter; import history; linking to Products; creating a product from a listing |
| Duplicate detection | Possible Duplicate (similar image) with manual confirmation; Manual Review result |
| New Catalogue | Saved drafts on the server; separate Validated and Ready for Upload states |
| Bulk Upload | Upload step for the older catalogues (New Catalogue files are uploaded and tracked on Upload History) |
| Settings | Image processing, notifications, backup and restore |
| In review | PR 21 Flipkart bank settlement; PR 23 fabric details and recommended fields |

### 13.3 UI differences from the guidelines (chapter 12)

| # | Page or area | Today | Guideline |
| --- | --- | --- | --- |
| U1 | Sidebar | Order: New Catalogue, Platform Templates, Products, Saree Categories, then Seller Accounts, Existing Listings, Bulk Upload, Duplicate Check, Upload History | Group daily work first and setup pages last (12.1) |
| U2 | Sidebar | No collapsed mode on desktop | Collapsed icon mode |
| U3 | Top bar | No page title or breadcrumbs; notifications always empty | Title and breadcrumbs; notifications once uploads exist |
| U4 | Products page header | Primary action is *New catalogue* (which now adds Products) | *Add product* once adding by hand is built |
| U5 | Dashboard | 8 cards, mixed catalogue and listing counts | 6 recommended cards (12.2) |
| U6 | Tables | No sortable headers on Existing Listings; no column visibility; Existing Listings has no bulk selection | 12.3 |
| U7 | Status words | *Uploaded* shown for live listings; Duplicate is amber; Rejected rose | Show *Live*; Duplicate red; one red for failures (12.4) |
| U8 | Duplicate results | Labels *Blocked*, *New* and *No listings imported yet*; no photo of the existing listing; no actions beyond Import and Continue | Five labels, side-by-side details, actions (12.7) |
| U9 | New Catalogue errors | Listed after Save, not inline while typing | Inline validation where possible (12.5) |
| U10 | New Catalogue *Clear form* | Large red outlined button next to the list title | Secondary or ghost danger button; keep one primary per area (12.11) |
| U11 | Paste link | Uses the browser's own prompt box | An in-app modal like the other dialogs |
| U12 | Bulk Upload | 5-step wizard built for older catalogues; final step locked | 8-step flow tied to New Catalogue (12.6) |
| U13 | Settings | Preview-only tabs look editable | Mark them *Coming soon* or hide them |
| U14 | Mobile | Drawer exists; New Catalogue sticky bar and wide tables are tight on phones | Test and adjust at 375 px (12.9) |

## 14. System rules

### 14.1 Data management

| # | Rule | Today |
| --- | --- | --- |
| 1 | Every central product has a unique internal Product ID. | Yes (Product code). |
| 2 | SKUs are unique under the SKU policy. | Yes: one SKU per saree; the same SKU may be reused only for the same saree in another account. |
| 3 | One product can have several marketplace listings. | Yes. New Catalogue sarees are Products linked to their listing in each account (D3). |
| 4 | Every listing belongs to one marketplace and one seller account. | Yes. |
| 5 | Marketplace listing IDs are stored apart from internal IDs. | Yes (Listing ID and FSN or Product ID fields). |
| 6 | Existing Listings are kept apart from Products. | Yes. |
| 7 | Duplicate detection uses the right account context. | Yes. SKUs per account everywhere; New Catalogue checks SKUs and main photos across all accounts (D1). |
| 8 | Upload history is preserved. | Made catalogues are kept; full upload history is Planned. |
| 9 | Product updates never overwrite marketplace-specific data. | Yes: template, account and category values live apart from per-saree values. |
| 10 | Deleting a product never silently deletes listing history. | Yes: listed products are not deleted; accounts with app-made listings cannot be deleted. |

### 14.2 Error prevention

| Rule | How the app does it |
| --- | --- |
| Confirm the account before uploading | Accounts are ticked by store name; files and *Catalogues made here* name the account. An explicit confirm step is Planned. |
| Warn when listing data is outdated or missing | Amber note when an account has no listings; last import date on Existing Listings. An age warning is Planned. |
| Validate mandatory fields before making files | Yes, on every Save. |
| Prevent repeated submissions | Made sarees are recorded as Pending and block a second file. |
| Keep successful results | Import never deletes; records missing from a file are kept and reported. |
| Understandable errors | Messages name the field and where to fix it. |
| Confirm destructive actions | Every delete, deactivate and Clear form asks first. |
