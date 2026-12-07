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

0. global defaults, the same on every account and both platforms (GST 5%, HSN 5407, Net weight 495 g)
1. template `fixed` values
2. seller account `listingDefaults`
3. saree category preset for that template
4. the row itself (SKU, images, MRP, selling price, and any other `row` columns)

The rows are written into the stored template file from `firstDataRow`, so sheets, headers and
dropdowns stay exactly as the platform gave them.

## Duplicate check on Save (whole batch)

When the user presses Save, every SKU (and photo) in the batch is checked against ALL seller
accounts, not only the one selected, and against the other rows of the same batch.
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
GST, HSN and Net weight are the same for all accounts and categories on both platforms.

Per-saree row: SKU (also used as Meesho's Style code / Product ID), Product Name, images, MRP, selling price.

## Waiting on

Real Meesho and Flipkart template files (blank + one accepted filled example per category).
