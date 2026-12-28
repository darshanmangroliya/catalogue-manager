# Write with AI (New Catalogue, step 4)

Turns a design's photos, and a short description of your own, into 10 title ideas, separate Meesho and Flipkart text, keywords
and selling suggestions. You check and edit everything, then **Approve and insert** fills the form. It never uploads anything.

It is optional, and it never needs a paid service. Pick the way of writing at the top of the window:

| Write with | Photos | Text | Limits |
|---|---|---|---|
| **Without AI** | Finds the main colours only | Fixed rules write everything from the details you confirm. Plainer wording | None. No AI service is used |
| **AI on this computer** (Ollama) | The model looks at the first 2 photos | Fixed rules write the full listing; the model can rewrite one text at a time | None, but slower. Needs a download of about 2 GB |
| **Gemini, free key** | The most detail | The most natural wording | A free daily limit. Photos and text are sent to Google |

The app never moves to another service by itself, unless you name a backup in `backend/.env`. To make sure that no online AI is
ever called, add `AI_LOCAL_ONLY=true` there and restart the app. An online backup never replaces **AI on this computer**.

**Without AI** needs no setup. The other two are set up once on each computer.

## If you use more than one computer

Use **Without AI** or **Gemini**. Neither needs an extra program; Ollama is an extra for a computer that has it.

- `backend/.env` is never on GitHub, so `git pull` does not bring the Gemini key. Add it on each computer (steps below). The same
  key works on all of them and shares one daily limit.
- Copy the key from AI Studio there. Don't send it by chat or email. If a computer is lost or the key was seen by someone,
  delete the key in AI Studio and create a new one.
- The way of writing you pick is remembered on that computer only. Without a key it starts with **Without AI**.

## What is sent, and to whom

| | Without AI | On this computer | Gemini |
|---|---|---|---|
| Photos | To no AI service | To no AI service | To Google, as copies of at most 1024 px |
| Your description, the saree details, and a text you write again | To no AI service | To no AI service | To Google |
| SKU, prices, GST, store names, sign-in details, marketplace API keys | Never | Never | Never |

If you type a price or a phone number into the description yourself, it is sent with it. In all three ways the photos are in
your Cloudinary account, as before. The Gemini key goes to Google only, never to the page in the browser.

## Set up the AI on your computer (Ollama)

Made for a computer with 8 GB of memory. It was not tested on a real Mac, so try one saree first. An Intel Mac is much slower
than one with an Apple chip (Apple menu, **About This Mac**).

1. Install Ollama from https://ollama.com/download (Mac or Windows), and open it.
2. In Terminal (Mac) or PowerShell (Windows), download the model, about 1.9 GB:

   ```
   ollama pull qwen3-vl:2b
   ```

3. Close other heavy apps and browser tabs. Open **Write with AI** and pick **AI on this computer (Ollama)**.

If the computer becomes slow or it gives poor details, use **Without AI** and type a good description. With 16 GB or more, a
larger model describes photos better: `ollama pull qwen3-vl:4b`, then `OLLAMA_MODEL=qwen3-vl:4b` in `backend/.env`.

## Set up Gemini (once, free)

1. Open https://aistudio.google.com and sign in with a Google account.
2. Open **Get API key** and create a key. Leave billing off. The free plan needs no billing account.
   To check, open **Projects** in AI Studio: **Billing Tier** must not say paid. The app can't see this for you.
3. Open the settings file from the project folder. In PowerShell on Windows: `notepad backend\.env`. In Terminal on a Mac:
   `open -e backend/.env`

4. Add this line at the end, with your key after the `=`, and save:

   ```
   GEMINI_API_KEY=your-key-here
   ```

5. Stop the app with `Ctrl+C` and start it again: `npm run dev`.
6. On **New Catalogue**, step 4, add a photo and press **Write with AI**. Pick **Gemini, free key (online)**; the line under it shows the requests used today.

Photos upload to your Cloudinary account, the same as on New Catalogue (Settings → Photo hosting).

**Online copy on Render:** open the service → **Environment**, add `GEMINI_API_KEY`, and save.

Keep the key private. It stays on the backend, is never sent to the browser, and `backend/.env` is never committed.

## Use it

1. On **New Catalogue**, do steps 1 to 3 as usual. In step 4, add the photos to colour 1 of the design. If it has more than one
   colour, pick colour 1's **Color** too.
2. Press **Write with AI**. Say what each photo shows. It uses up to 8 photos; photos added with Paste link from another website
   can't be read.
3. In **Your description of this saree**, type what you know, such as fabric, border, work and blouse piece. It is optional. The
   AI treats it as fact, and follows it where the photo looks different. Fabric, border, work and occasion that the form or the
   saree category already has are filled in too.
4. Press **Analyse photos**, then correct the details. Only **ticked** details are stated in the listing. Yellow ones could not
   be proven from the photo or your description: tick them if they are right.
5. Check the fabric, work and other facts. The AI takes them only from your description, never from a photo. Type any that are missing.
6. Under **Words village buyers search with**, keep the languages you want ticked. Your choice is remembered.
7. With both marketplaces, choose **Both**, **Meesho** or **Flipkart**. Then press **Generate listing**. Edit any text, or press **Regenerate** beside one part to rewrite only that part.
8. Read the yellow warnings: claims you have not confirmed, words Meesho refuses, words used twice in a title,
   promises and offers. Lengths over your template's limit are red and must be shortened first.
9. Press **Approve and insert**. It asks first if the form already has text there. Writing a part again also asks first when you
   changed it.

| What | Meesho | Flipkart |
|---|---|---|
| Name | Product name | Copy only: Flipkart writes its own title |
| Description | Filled | Filled |
| Search keywords, key features | Copy only | Filled, when your template has these columns |
| SKU, MRP, price, GST, colour, fabric, photos and all other details | Not changed | Not changed |

With Meesho and Flipkart together, each gets its own description box. Tick **Same description on Meesho and Flipkart** to use
Meesho's for both; un-tick it to bring Flipkart's back.

Edits in the window are saved by themselves, and the button opens the same text again, also from a saved draft.

## Shades a marketplace doesn't have (Rama, Peach, Aqua Blue, Mint Green)

Meesho's Color list has these four; Flipkart's list of 23 doesn't. Enter the shade for each colour in step 4:

- **Meesho and Flipkart together:** pick the real shade in **Color**, and Flipkart's nearest colour in the yellow box under it.
  **Brand Color** gets the shade by itself; type there only to send another name.
- **Flipkart alone:** pick the nearest colour in **Color**, and type the shade in **Brand Color**.

Names, descriptions and keywords use the real shade. Two shades with the same Flipkart Color go into separate groups.

## Keywords

**Keyword suggestions** has five groups: primary, secondary, long-tail, only this product, and other words for it. Click a keyword
to change it, press × to remove it, or type new ones with commas between them. In a Flipkart list, the arrow moves a keyword to
the first 5, which go into the file. They are suggestions that fit the saree, not market research: the app has no data on how
often buyers search for a word, or on ranking.

## Different words for each colour

Pick the **Color** of every colour in the form first. Then **Each colour** in the window has a set for colours 2 and up, written
in the same request (up to 12 colours):

- **Flipkart:** 30 search keywords of its own (a few are dropped if they claim something you have not confirmed), and its own
  sentences at the end of the description. Flipkart's template says "Please enter a maximum of 5 keywords", so the first 5 go in
  the file. They are long phrases, about 25 to 30 words together. Words of the others are worked into the description as normal
  sentences, because a plain list of keywords there can be rejected. The full list is there to copy.
- **Meesho:** its own product name, and more sentences at the end of the description. Meesho's file has no keyword column, so
  the search words have to be in the name and description.

Colour 1 uses the main text. After **Approve and insert**, each colour's card shows its own text, to edit or remove. If you pick
another Color later, that colour's text is not used until you write it again.

## Words village buyers search with

Many buyers type their own language in English letters: *lal sadi*, *lagnasathi sadi*, *kalyana pudavai*. Every colour gets
phrases in all the ticked languages. In Flipkart's 5 keywords go Hindi and one state's language, a different one for each colour. The words come from the list in
`backend/src/aiListing/localWords.js`; correct one there and restart the app. The list has not been checked by native speakers, so
read the languages you know. Local words for silk, cotton, zari and so on are flagged like the English ones when not confirmed.

## When the free limit is reached: use another AI

The message has two buttons. **Do this step without AI** writes that part by fixed rules at once. **Do this step with another AI**
works with any AI you can chat with, such as the one you used before, and needs no key:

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
| `AI_LOCAL_ONLY` | `true`: no online AI is ever called |
| `AI_PROVIDER` | The one picked at first: `gemini` (default), `groq` or `ollama` |
| `AI_BACKUP_PROVIDER` | Used only when the main one is at its limit or not answering |
| `GEMINI_MODEL`, `GROQ_MODEL`, `OLLAMA_MODEL` | Another model of that provider |
| `GROQ_API_KEY` | Key from https://console.groq.com. Groq looks at the first 2 photos |
| `OLLAMA_URL` | Only if Ollama uses another port than `http://127.0.0.1:11434`. Other computers and Ollama's cloud models are refused |

## For developers

Everything is in `backend/src/aiListing/` and `frontend/src/aiListing/`. A new provider is one file in `providers/` with
`{ id, label, maxImages, missing, model, generate }`, its settings in `config.js`, and one line in `providers/index.js`.
`basicWriter.js` is the writer without AI, and `photoColours.js` counts its colours. `schemas.js` lists every field the AI writes; `textRules.js` holds the checks on claims and words. Data is in two collections
of its own, `ailistings` and `aiusages`.
