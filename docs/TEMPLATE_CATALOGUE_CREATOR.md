# Template-based catalogue creator (design)

Goal: set things up once, then create a new catalogue by choosing platform, seller account and saree
category, typing only SKU, images, MRP and selling price per saree, and downloading a file in the
platform's exact upload format.

## Saved once

| What | Stored in | Example |
| --- | --- | --- |
| Platform template file | `PlatformTemplate` (original .xlsx kept) | Meesho Sarees bulk template |
| Account details | `SellerAccount.listingDefaults` | Brand name, manufacturer/packer address |
| Category details | `SareeCategory.presets[]` (one per template) | Banarasi Silk: fabric, length, blouse, wash care |

Each template column is tagged with where its value comes from: `row`, `account`, `category` or `fixed`.

## Building the file

For each saree row, values are merged in this order (later wins):

0. global defaults, the same on every account and both platforms (GST 5%)
1. template `fixed` values
2. seller account `listingDefaults`
3. saree category preset for that template. HSN, net weight and Flipkart's Sari Purity depend on the fabric, so
   they are category details; when a category leaves one empty, the template's default is used (HSN 5407,
   net weight 495 g / 0.495 kg) and New Catalogue warns before Save
4. the row itself (SKU, images, MRP, selling price, and any other `row` columns)

The rows are written into the stored template file from `firstDataRow`, so sheets, headers and
dropdowns stay exactly as the platform gave them.

## Duplicate check on Save (whole batch)

When the user presses Save, every SKU, and the main (first) photo of every saree, is checked against
ALL seller accounts, not only the one selected, and against the other rows of the same batch.

Only the main photo counts. The other photos may be reused, so one design can be listed several times
(each with its own SKU) using the same photos in another order with a different photo first.
"Same main photo" means the same link, or the same picture: same shot and angle, even saved again,
resized, as PNG, slightly cropped or slightly brighter (perceptual hash at most 12 bits apart out of 64
and every square of a 4 × 4 colour grid within 12 of 255). The same pose in another colour is not the same
photo. Photos uploaded through the app have their look saved on upload (`photofingerprints`); a link typed
in by hand is downloaded once (public https links only) the first time it is checked.

**Make a listing for each photo** (button under a saree's photos): adds the same saree again for each
other photo, with that photo first and the rest in their order (1,2,3,4 → 2,1,3,4 · 3,1,2,4 · 4,1,2,3),
and SKUs made from the first one: a number at the end counts on with its zeros (DOT SQUARE - BLACK 001 →
002, 003, 004), any other SKU gets -2, -3 … (a SKU already on the page is skipped). The SKUs
can be changed before Save. Every listing has a different main photo, so they pass the duplicate check.
If anything clashes, the whole batch is blocked: no file is generated for any account. The screen
lists each clashing SKU/photo and the account(s) it is already in; the user fixes those rows and
presses Save again. Only a fully clear batch moves on to file generation.

## Saree categories

- Jamdani
- Jacquard (Banarasi Silk)
- 3D

## What we know about Meesho (from the user's screenshot)

Product Details > Price, Size and Inventory: GST (5), HSN Code (5407), Net Weight in grams (495),
Style code / Product ID (optional, e.g. "NEW MORLO - BLUE 004"), Product Name (required).
GST is the same for all accounts and categories on both platforms. HSN and net weight depend on the fabric, so
they are set per saree category (5407 and 495 g are only the defaults).

Per-saree row: SKU (also used as Meesho's Style code / Product ID), Product Name, images, MRP, selling price.

## How to use it

1. **Settings → Photo hosting**: connect your free Cloudinary account (once).
2. **Platform Templates → Upload template**: upload Meesho's Sarees bulk template (.xlsx), downloaded from
   the Supplier Panel (Catalog Uploads → Bulk Upload → Sarees → download template).
3. On that template fill in, once:
   - **Same for every listing**: GST 5, Country India, Inventory, Transparency,
     Blouse Length Size and Saree Length Size (older uploads move the last three here once on start-up).
   - **Seller account details**: manufacturer/packer name, address, pincode, brand, for each Meesho account.
   - **Category details**: blouse, border, fabric, type, HSN and net weight ... for Jamdani, Jacquard and 3D.
     Fields marked *(recommended)* are optional, but buyers filter by them (Occasion, Pattern, Pallu …).
   - **All fields** shows where every column comes from and lets you switch any of them to "typed for each saree".
4. **New Catalogue**: pick Meesho → account → category, add one block per saree (SKU, product name,
   selling price, MRP, Color, Blouse Color, photos) and press **Save & download**. Above the Save bar, an amber
   box lists recommended details that are still empty and any fabric field using the template default. It
   never blocks Save.

## How the file is made

- The original template file is kept. Only the product rows are written, straight into the sheet's XML,
  so every sheet, dropdown, formula, protection and Meesho's hidden version marker stay as they were.
- Formula columns (Wrong/Defective Returns Price, Importer name/address/pincode) keep their formulas
  and get their calculated answer too, so the file is right even if it isn't opened in Excel first.
- SKU fills both "Product ID / Style ID" and "SKU ID".
- Photos are uploaded to Cloudinary under a name made from the photo's fingerprint, so the same photo
  always gets the same link. What each photo looks like is saved too, so a main photo used again is
  caught even when it was saved again or resized.
- Every saree in a made catalogue is recorded as a Pending listing of that account. Deleting a made
  catalogue (if it was never uploaded) frees its SKUs.

## Flipkart (saree template "sari")

Flipkart Seller Hub hands out the listing template named `.xls`: upload it on Platform Templates as it is.
Sometimes it is an `.xlsx` inside, sometimes a real Excel 97-2003 file. A real `.xls` is turned into an `.xlsx`
on upload (sheets, hidden sheets and columns, named ranges, header colours and dropdowns are kept; macros, fonts,
borders and sheet protection are not), and its name ends in `.xlsx`. Filled files download under the template's
name (Flipkart refuses a renamed file).

How the app reads it:
- The product sheet is the one whose row 1 has "Seller SKU ID". Row 1 = field names, row 2 = value type
  (Text / Positive_integer / Decimal / MULTI), row 3 = example, row 4 = help, products from row 5.
- Header colours: blue = mandatory, purple = conditionally mandatory, grey = filled by Flipkart,
  green/yellow = optional. Grey columns and ones whose help says "To be filled later" are left empty.
- Dropdowns come from the sheet's own checks (inline lists and the hidden `DropDownValuesForColumnNN` ranges)
  and, for the MULTI fields, from the "Index" sheet. MULTI fields take several values joined with `::`
  (e.g. `Festive::Wedding`); the forms let you pick more than one.
- Seller SKU ID and Style Code = SKU. MRP and selling price must be whole numbers. SKU is at most 64 characters.
- Brand Color is filled from Color unless typed separately.
- Up to 8 photos per saree (Main Image URL + Other Image URL 1–7).
- Flipkart makes its own product title, so New Catalogue doesn't ask for a product name.

Defaults (all changeable under Platform Templates → Same for every listing):
Listing Status Active, Fullfilment by Seller, Procurement type instock, Procurement SLA 2 days
(switch Procurement type to express and the SLA becomes hours: 1 or 2; the file gets just the number),
Shipping provider Flipkart, handling fees 0, Country Of Origin India, Tax Code GST_5,
MinOQ 1, Ideal For Women, Pack of 1, Brand Size Free / Regular.
Per category (they depend on the fabric): HSN (default 5407), product Weight (kg) (default 0.495) and Sari Purity
(Pure, Blend or Art). Templates uploaded before this move them to Category details once on start-up, keeping the
old value as the default.
Left for you to fill once: Stock, parcel Length / Breadth / Height (CM) and Weight (KG), Sari Length,
Blouse Piece Length and Blouse Piece Type (picked from Flipkart's own lists). Templates uploaded
before this had these per category; on start-up they move here once, keeping the value if all your categories
had the same one. To have one differ by category again, switch it back under All fields.
Per account: Brand (required: a brand Flipkart approved for that account in Sarees, spelled exactly the same;
any other brand, "Generic" included, fails QC with "You Are Not Approved To Sell In This Vertical/Brand"), Manufacturer Details, Packer Details
(Importer Details only if imported).
Per category: Occasion, Fabric, Pattern, Type, Sari Style
and the optional attributes.

The download is `.xlsx`, and Seller Hub accepts it as is (checked by uploading one, Dec 2026).
