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

1. template `fixed` values
2. seller account `listingDefaults`
3. saree category preset for that template
4. the row itself (SKU, images, MRP, selling price, and any other `row` columns)

The rows are written into the stored template file from `firstDataRow`, so sheets, headers and
dropdowns stay exactly as the platform gave them. Before download, the strict duplicate check
(same SKU or same photo already used on that account) blocks the file.

## Waiting on

Real Meesho and Flipkart template files (blank + one accepted filled example per category).
