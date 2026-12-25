# Write with AI (New Catalogue, step 4)

Turns a design's photos, and a short description of your own, into 10 title ideas, separate Meesho and Flipkart text, keywords
and selling suggestions. You check and edit everything, then **Use in this design** fills the form. It never uploads anything.

It is optional. Without a key the window says that AI is not set up, and the rest of the app works as before.

## Set it up on Windows (once, free)

1. Open https://aistudio.google.com and sign in with a Google account.
2. Open **Get API key** and create a key. Leave billing off: a project without billing can't be charged.
3. In PowerShell, open the settings file from the project folder:

   ```powershell
   notepad backend\.env
   ```

4. Add this line at the end, with your key after the `=`, and save:

   ```
   GEMINI_API_KEY=your-key-here
   ```

5. Stop the app with `Ctrl+C` and start it again: `npm run dev`.
6. On **New Catalogue**, step 4, add a photo and press **Write with AI**. The line under the photos shows *Gemini* and the requests used today.

Photos upload to your Cloudinary account, the same as on New Catalogue (Settings → Photo hosting).

**Online copy on Render:** open the service → **Environment**, add `GEMINI_API_KEY`, and save.

Keep the key private. It stays on the backend, is never sent to the browser, and `backend/.env` is never committed.

## Use it

1. On **New Catalogue**, do steps 1 to 3 as usual. In step 4, add the photos to colour 1 of the design. If it has more than one
   colour, pick colour 1's **Color** too.
2. Press **Write with AI**. Say what each photo shows. It uses up to 8 photos; photos added with Paste link from another website
   can't be read.
3. In **Your description of this saree**, type what you know, such as fabric, border, work and blouse piece. It is optional. The
   AI treats it as fact, and follows it where the photo looks different.
4. Press **Analyse photos**, then correct the details. Only **ticked** details are stated in the listing. Yellow ones could not
   be proven from the photo or your description: tick them if they are right.
5. Check the fabric, work and other facts. The AI takes them only from your description, never from a photo. Type any that are missing.
6. Under **Words village buyers search with**, keep the languages you want ticked. Your choice is remembered.
7. Press **Generate listing**. Edit any text, or press **Regenerate** beside one part to rewrite only that part.
8. Read the yellow warnings: claims you have not confirmed, words Meesho refuses, promises and offers.
9. Press **Use in this design**. The line beside the button says what it replaces.

| What | Meesho | Flipkart |
|---|---|---|
| Name | Product name | Copy only: Flipkart writes its own title |
| Description | Filled | Filled |
| Search keywords, key features | Copy only | Filled, when your template has these columns |
| SKU, MRP, price, GST, colour, fabric, photos and all other details | Not changed | Not changed |

With Meesho and Flipkart together, each gets its own description box. Tick **Same description on Meesho and Flipkart** to use
Meesho's for both; un-tick it to bring Flipkart's back.

Edits in the window are saved by themselves, and the button opens the same text again, also from a saved draft.

## Different words for each colour

Pick the **Color** of every colour in the form first. Then **Each colour** in the window has a set for colours 2 and up, written
in the same request (up to 12 colours):

- **Flipkart:** 30 search keywords of its own (a few are dropped if they claim something you have not confirmed), and its own
  sentences at the end of the description. Flipkart's template says "Please enter a maximum of 5 keywords", so the first 5 go in
  the file. They are long phrases, about 25 to 30 words together. Words of the others are worked into the description as normal
  sentences, because a plain list of keywords there can be rejected. The full list is there to copy.
- **Meesho:** its own product name, and more sentences at the end of the description. Meesho's file has no keyword column, so
  the search words have to be in the name and description.

Colour 1 uses the main text. After **Use in this design**, each colour's card shows its own text, to edit or remove. If you pick
another Color later, that colour's text is not used until you write it again.

## Words village buyers search with

Many buyers type their own language in English letters: *lal sadi*, *lagnasathi sadi*, *kalyana pudavai*. Every colour gets
phrases in all the ticked languages. In Flipkart's 5 keywords go Hindi and one state's language, a different one for each colour. The words come from the list in
`backend/src/aiListing/localWords.js`; correct one there and restart the app. The list has not been checked by native speakers, so
read the languages you know. Local words for silk, cotton, zari and so on are flagged like the English ones when not confirmed.

## When the free limit is reached: use another AI

Any AI you can chat with works, such as the one you used before. It needs no key:

1. Press **Do this step with another AI** in the message, or **Use another AI** beside the button.
2. **Copy** the prompt and paste it into the other AI. For the photo analysis, attach the same photos there too.
3. Copy its whole answer, paste it in the box, and press **Read the answer**. It gets the same checks as Gemini's.

To switch without copying, set `AI_BACKUP_PROVIDER` (below); that needs a key for the other service. **Fill empty details** in the
listing check never uses AI, so it always works.

## Free limits

Google doesn't publish the free numbers; see yours at https://aistudio.google.com/rate-limit. In December 2026 other sites
reported about 500 requests a day for the default model. A saree takes 2 requests, and each Regenerate takes 1. Analysing the
same photos with the same description again in another design reuses the saved result. The daily count starts again at midnight Pacific time (12:30 or
1:30 PM in India).

On the free plan Google may use what you send to improve its products, and people may review it. Avoid photos with a
recognisable face. Your description is sent too, so leave out prices and private details. Account names, SKUs and prices from
the rest of the app are never sent.

## Change the AI

Set these in `backend/.env`, then restart the app:

| Setting | Meaning |
|---|---|
| `AI_PROVIDER` | `gemini` (default), `groq` or `ollama` |
| `AI_BACKUP_PROVIDER` | Used only when the main one is at its limit or not answering |
| `GEMINI_MODEL`, `GROQ_MODEL`, `OLLAMA_MODEL` | Another model of that provider |
| `GROQ_API_KEY` | Key from https://console.groq.com. Groq looks at the first 2 photos |
| `OLLAMA_URL` | Usually `http://127.0.0.1:11434`. Needs [Ollama](https://ollama.com), `ollama pull qwen3-vl:4b` and a graphics card with 6 GB or more |

## For developers

Everything is in `backend/src/aiListing/` and `frontend/src/aiListing/`. A new provider is one file in `providers/` with
`{ id, label, maxImages, missing, model, generate }`, its settings in `config.js`, and one line in `providers/index.js`.
`schemas.js` lists every field the AI writes; `textRules.js` holds the checks on claims and words. Data is in two collections
of its own, `ailistings` and `aiusages`.
