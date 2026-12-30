# Blocked words and suggestions

Before a Meesho or Flipkart Excel file is made, the app checks every text buyers will read. A **critical** word stops the file. Other words are warnings. It is free: plain rules in this project, no AI and no outside service.

## Where to find it

| What | Where |
| --- | --- |
| Words marked while you type, with suggestions | **New Catalogue**, step 4, under *Details* of each design |
| The full report before the file is made | **New Catalogue**, step 5, **Blocked words report** |
| The list: add, edit, switch off, delete, import, export | **Settings → Listing words → Blocked words** |
| Words the Meesho file replaces by itself (*navy* to *dark blue*) | Same page, **Words the Meesho file replaces** |

## How it works

1. **Step 4** checks the name, description and other typed text as you type, with the rules of the marketplaces you picked. Click a suggestion to replace the word, **Take it out**, or **Edit text**. **Why?** shows the reason, classification and source.
2. **Step 5** asks the backend to check the text as it will be in each file, including text saved on Platform Templates (such as Key Features). It checks again after every change; **Check again** does it by hand.
3. **Generate** checks once more. With a critical word left, nothing is made for any account.

The same check runs for **Remake**, **Retry** and **Failed QC**, and `buildFile`, which writes every Excel file, refuses critical words itself. If the list can't be read from the database, no file is made and the message says so. Step 4 then uses the app's own list and says that too.

**Checked:** product name, description, key features, search keywords, other details and every other free-text column. **Not checked:** SKUs, codes, links, prices, addresses, account details, and dropdown columns, whose values are the marketplace's own.

## What the settings of a word mean

- **Severity:** only *Critical* stops the file.
- **Classification:** *Officially prohibited* (only with a source and the status Verified), *Restricted* (fine under conditions), *High-risk*, *SEO improvement*.
- **Suggestions:** up to 5. One that is a blocked word itself, or that Meesho refuses, is never shown. With no safe suggestion the app says to take the word out.
- **Other spellings**, **Fine in these phrases** (*wrinkle free* for *free*), **Match** (whole word, or also inside other words), **Saree category**.
- Some fabric words are fine when the saree's own details agree, for example a pure cotton claim on a cotton saree. In an exported file these are the columns *Fine when this field* and *Has one of these values*.
- Phone numbers, emails, links, "WhatsApp us" and "50% off" are always checked and are not in the list.

**Import** adds new words and updates words that are already there. Rows with a mistake are left out and shown. It never deletes.

## Where the starting words come from

Neither marketplace publishes a full list of blocked words. Entries marked *Verified* have a source in the list: Meesho's Learning Hub (copies), the text rules in Flipkart's own saree template (links, offers, promotion), India's 2022 guidelines on misleading advertisements (claims that need proof) and the GI Act (names of protected weaves). Everything else is marked *Not verified*, so treat it as careful advice. A listing can still be refused for a word nobody has seen yet: add it to the list.

## For developers

- `shared/wordCheck.js`: the engine, used by the website and the backend. `shared/defaultWordRules.js`: the starting words.
- `backend/src/services/wordCheck.service.js`: which columns are text, and the report. `wordRules.service.js`: loads the list, fills it once, and moves over the old "never allowed" list (`AppSetting` `blockedWords`, which is left untouched).
- MongoDB collection `wordrules`, unique by marketplace, category and word.
- API (sign-in needed): `GET/POST /api/word-rules`, `PUT/PATCH/DELETE /api/word-rules/:id`, `GET /api/word-rules/export`, `POST /api/word-rules/import`, `POST /api/catalogue-builder/check-words`. The old `/api/settings/blocked-words` is gone.
- Tests: `backend/test/blocked-words.test.js`, `frontend/test/wordCheck.test.js`, `frontend/test/ui/blocked-words.test.jsx`.
