# Flipkart API module

Connects each Flipkart seller account to Flipkart's official Seller API. It is separate from the Excel workflow,
which works the same with or without it. Meesho is not involved.

Built so far: **account connections**, a live **listings** page, **changing prices and stock**, and live **orders** and
**returns** pages.

| Tab | What it does | Changes Flipkart |
| --- | --- | --- |
| Dashboard | Each store's connection and the requests used this hour | No |
| Listings | SKU, FSN, MRP, selling price, stock and status, read live | Only after you review and confirm |
| Orders | Orders to dispatch, shipped and delivered, or cancelled | No |
| Returns | Buyer and courier returns with reason and tracking ID | No |
| Change history | Every price and stock change sent from the app | No |
| Connections | Add, test, replace or remove a store's keys. Allow or stop changes | No |

## Connect a store

Do this once per Flipkart store, signed in to that store's own Seller Dashboard.

1. In the Flipkart Seller Dashboard open **Manage Profile**, then **Developer Access**.
2. Create a new access and copy the **Application ID** and **Application Secret**.
3. In Catalogue Manager open **Flipkart API**, then **Connections**.
4. Enter both under the same store and press **Save and test**.
5. Check that the store shows **Connected** and that **Listings found** fits that store (active and inactive listings).

A connection lasts about 60 days. When the store shows **The connection has expired**, press **Test connection**. The keys
stay the same.

Never send the keys to anyone. Flipkart can deactivate a seller account whose keys are shared.

| Message | What to do |
| --- | --- |
| Flipkart did not accept these keys | Copy both keys again from Developer Access |
| Flipkart accepted the keys but does not let them read listings | Check the application in Developer Access |
| ... has the same Application ID | Each store needs its own application |
| These keys open the store already connected as ... | You were signed in to the other store. Create the keys in this store's dashboard |
| Flipkart gave an answer the app does not understand. Details: ... | Send the whole message to the developer. The details never contain keys or tokens |
| The connection has expired | Press **Test connection** |
| The saved keys can't be read on this computer | `CREDENTIALS_KEY` in `backend/.env` differs from the computer that saved them. Enter the keys again |

## See the listings of a store

Open **Flipkart API**, then **Listings**, and choose the account. The page shows each listing's SKU, FSN, MRP, selling
price, stock (all locations together) and status. **Show** switches between active and inactive listings, and **Refresh**
reads everything again. A dash means Flipkart sent no value.

- The page is read live and nothing is saved, because clause 5.4 of Flipkart's licence limits storing what the API returns.
- If Flipkart sends the product title, it is shown under the SKU. Flipkart's docs list no photo for these calls.
- Flipkart gives up to 500 listings at a time. Search looks through the ones that are loaded; **Load more** gets the next.
- Each page of 20 rows uses two of the hourly requests, only the first time it is shown.

## Change prices and stock

**These changes go live on Flipkart.** Try one listing first and check it in Seller Hub.

1. In **Connections**, switch on **Allow price and stock changes** for the store. It is off at first. It goes off again after a disconnect, a failed test or new keys.
2. In **Listings**, tick up to 20 listings and press **Change price and stock**.
3. Type only the new values and press **Review changes**. The app reads the listings from Flipkart again.
4. Check the store, and the current and new values. A price more than 20% lower or 50% higher gets a warning.
5. Tick the box that names the store and press **Send**.

| Result | Meaning |
| --- | --- |
| Updated | Flipkart shows the new value |
| Accepted, not shown yet | Flipkart accepted it but didn't show it yet. After about 15 minutes, open **Change history** and press **Check again** |
| Skipped | Nothing was sent, for example because the value changed after the review |
| Not changed | Flipkart refused it. The reason is shown |
| Check in Seller Hub | No clear answer came, so the change may or may not have arrived. The app never sends it again by itself |

- **Flipkart can refuse prices.** Where it works out the selling price from the seller's expected settlement price (bank settlement), it answers "You are not allowed to update the listing price". A real store got this on 28 December 2026. Flipkart's API has no call for the settlement price, so change it in Seller Hub. The app remembers the refusal for that store and warns before the next price is typed. The refusal is only about prices.
- Prices are whole rupees. Flipkart takes the MRP and selling price together, so changing one sends both.
- Stock can be changed for listings with one stock location. Others are refused, so stock never goes to the wrong place.
- **Change history** keeps the store, SKU, new values, result and time. It doesn't keep the old values, because of clause 5.4 of the licence. Add them only after Flipkart agrees.

## See orders and returns

Both pages only read. Pack, dispatch and handle returns in Seller Hub as before. They are read live and nothing is saved.

- **Orders** shows the orders to dispatch, with **Today** and **Late** marks, or the shipped and delivered or cancelled orders of the dates you choose. Shipped orders are chosen by order date, cancelled ones by cancellation date.
- **Returns** shows buyer returns, and courier returns (parcels that were not delivered), by the date the return was made.
- The price is shown as Flipkart sends it. Its docs don't say if that is for one piece or for the whole quantity.
- Search looks through the orders that are loaded. **Load more** gets the next ones.
- If a later page fails, the page keeps what was read, says that the list is not complete, and **Try again** goes on from there.
- No buyer's name, address or phone number is asked for, and buyers' comments are dropped.
- Not included: orders Flipkart ships from its own warehouse (FBF), orders on hold for Flipkart's checks, and settlement amounts (that API is paid).

## How it works

- Code: `backend/src/flipkartApi/` and `frontend/src/flipkartApi/`. Collections: `flipkartconnections` and `flipkartchanges`.
- The keys use the existing encrypted storage on the seller account. The module reads them and never changes the account.
- Only `client.js` calls Flipkart, and only the calls listed in it. A test makes two: get a token, then read one page of listings (`POST /listings/v3/search`, up to 500). Nothing is changed on Flipkart and no listing is saved.
- Don't use `/listings/v3/product/search`. It is in Flipkart's docs, but the live API answered 404 for a real store on 28 December 2026.
- Keys and tokens are encrypted in the database and never sent to the browser or written to the log.
- Each account has its own token. Replacing or removing keys makes the old token unusable in the app.
- Two accounts can't connect with the same Application ID, or to the same store. Stores are compared by one-way marks of their listing IDs, so a store without listings is compared by Application ID only.
- The app stops at 900 requests an hour per account. Flipkart's limit is 1,000.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/flipkart-api/connections` | Every Flipkart account and its connection |
| POST | `/api/flipkart-api/connections/:accountId/test` | Test the saved keys and connect |
| POST | `/api/flipkart-api/connections/:accountId/disconnect` | Forget the token, keep the keys |
| POST | `/api/flipkart-api/accounts/:accountId/listings/search` | One page of listings: SKU, FSN, listing ID |
| POST | `/api/flipkart-api/accounts/:accountId/listings/details` | Price, stock and status of up to 20 SKUs |
| POST | `/api/flipkart-api/accounts/:accountId/orders/search` | Orders: to dispatch, sent or cancelled |
| POST | `/api/flipkart-api/accounts/:accountId/returns/search` | Buyer and courier returns, with their SKUs |
| PUT | `/api/flipkart-api/connections/:accountId/changes` | Allow or stop price and stock changes |
| POST | `/api/flipkart-api/accounts/:accountId/changes/review` | Current and new values. Changes nothing |
| POST | `/api/flipkart-api/accounts/:accountId/changes` | Send reviewed changes. A review can be sent once |
| GET | `/api/flipkart-api/changes` | Change history of every store |
| POST | `/api/flipkart-api/changes/:changeId/check` | Look for the new value on Flipkart again. Sends nothing |

## What it can't do

| Wanted | Why not | Use instead |
| --- | --- | --- |
| Create a new saree | Flipkart's API can only add an offer to a product that is already on Flipkart. It takes no photos, fabric or colour | **New Catalogue** and the Excel file |
| Change the price of a listing with a settlement price | Flipkart refuses it, and its API has no call for the settlement price | Seller Hub |
| Show blocked, paused, pending or failed listings | The calls that work give only active, inactive and archived | Seller Hub. QC results are in **Upload History** |
| Show the category, fabric, colour or photo of a listing | Not in Flipkart's docs for the calls that work | Seller Hub |
| Keep a copy of listings, orders or old prices | Clause 5.4 of the licence limits storing what the API returns. Ask seller-api-queries@flipkart.com first | The pages read live |
| Labels, invoices, dispatch, cancelling orders, approving returns | Left out on purpose: they act on real customers' orders | Seller Hub |
| Settlement and FBF reports | Paid | Seller Hub |
| Order notifications | Flipkart needs a public HTTPS address with a security certificate (VAPT) | Press **Refresh** |

## Cost

Checked on 28 December 2026: clause 11.1 of Flipkart's
[API licence agreement](https://seller.flipkart.com/api-docs/_static/images/APILicAgreement.pdf) says "All Flipkart
Seller APIs are free". Flipkart can introduce fees later, so check it again before adding calls. The
[Reports APIs are paid](https://seller.flipkart.com/api-docs/reports-api-docs/RMAPIOverview.html) and must not be added.

| API | Cost | In the app |
| --- | --- | --- |
| Listing search and details | Free | Yes |
| Update price, update inventory | Free | Yes |
| Shipments (orders) and returns, reading | Free | Yes |
| Update listing, create listing | Free | No |
| Labels, invoices, dispatch, cancel | Free | No |
| Settlement and FBF reports | Paid | No, never |

## Final check

On 28 December 2026 the whole website was tested with a pretend Flipkart and two Flipkart stores:

- All backend, frontend and screen tests passed. The Excel files for both Meesho and both Flipkart accounts had the same contents as before the module was built.
- Every page opened on desktop and phone sizes without errors.
- Each store showed only its own listings, orders and returns, and a change for one store's SKU was refused in the other.
- Using the module changed none of the app's catalogues, products, templates or saved files.
- No key or token was in an answer to the browser, in the log, or readable in the database.

With the real stores, the owner saw connecting, listings, orders, returns and a stock change work.
