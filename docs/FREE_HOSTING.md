# Put Catalogue Manager online for free

This guide puts the app on the internet so you can open it from any computer or phone, at an address like
`https://catalogue-manager-abcd.onrender.com`. Everything here is free.

| Part | Free service | What it does |
|---|---|---|
| Website and backend | [Render](https://render.com) free web service | Runs the app. One service serves both the website and the backend. |
| Database | MongoDB Atlas free cluster (you already have it) | Keeps sarees, accounts, templates and listings. |
| Photos | Cloudinary free plan (you already set it up) | Keeps product photos. |

**Good to know about the free plans**

- Render puts the app to sleep after **15 minutes** with nobody using it. The next time you open it, the first page
  takes **about a minute** to load. After that it is fast again.
- Render gives **750 free hours a month**. That is enough to keep this one app running all month.
- Render wipes its own disk every time the app restarts. That is why photos go to Cloudinary and everything else to
  Atlas. Nothing is stored on Render itself.
- The Atlas free cluster holds **512 MB** of data. That is plenty for text data. Photos are on Cloudinary, not in Atlas.
- The copy on your PC keeps working. The PC and the online app use the same Atlas database, so they show the same data.

---

## Part A. Get ready on your PC (about 10 minutes)

Do these in **PowerShell**, inside your `catalogue-manager` folder.

1. Get the latest code:

   ```powershell
   cd $HOME\catalogue-manager
   git checkout main
   git pull
   npm install
   ```

   If your folder is somewhere else, `cd` into that folder instead.

2. Check that your PC already uses **MongoDB Atlas** (not the local database). Run `npm run dev` and look for
   `Database: cloud (Atlas)` in the first lines. Press `Ctrl + C` to stop.
   If it says `local MongoDB`, follow [SHARED_DATABASE_ATLAS.md](SHARED_DATABASE_ATLAS.md) first
   (`npm run setup:shared`, then `npm run db:copy-to-atlas`).

3. Check that **Cloudinary** is set up: open the app, go to **Settings → Photo hosting**. It should say your
   Cloudinary account is connected. If not, add your Cloudinary keys there.

4. Copy older photos to Cloudinary. Sarees made with the older **Create Catalogue** form kept their photos in a folder
   on your PC, which the online app can't see. This command copies them to Cloudinary (it never deletes anything on
   your PC, and is safe to run again):

   ```powershell
   npm run photos:move-to-cloud
   ```

   It ends with `Done. Copied N photo(s).` If you never used the older form, it copies 0 and that is fine.

5. Open your settings file to copy two values from it in Part C:

   ```powershell
   notepad backend\.env
   ```

   Keep Notepad open. You need:
   - the text after `MONGODB_URI=` (starts with `mongodb+srv://`)
   - the text after `CREDENTIALS_KEY=` (64 letters and numbers)

   Never share these two values with anyone. They are your database password and your encryption key.

## Part B. Let Render reach your Atlas database (2 minutes)

Render's address changes all the time, so Atlas has to accept connections from any address. Your database
password still protects it.

1. Sign in at [cloud.mongodb.com](https://cloud.mongodb.com).
2. In the left menu, click **Network Access** (under Security).
3. Click **Add IP Address**, then **Allow Access from Anywhere** (it fills in `0.0.0.0/0`), then **Confirm**.
4. Wait until the new line shows **Active** (about 1 minute).

## Part C. Create the app on Render (about 15 minutes, mostly waiting)

1. Go to [render.com](https://render.com) and click **Get Started**. Choose **GitHub** and sign in with your GitHub
   account (`darshanmangroliya`). No credit card is needed for the free plan.
2. When GitHub asks which repositories Render may see, choose **Only select repositories**, pick
   **catalogue-manager**, and click **Install** (or **Approve**).
3. In the Render dashboard, click **New +** (top right), then **Blueprint**.
4. Pick the **catalogue-manager** repository and click **Connect**. Leave the branch as **main**.
5. Render reads the settings file (`render.yaml`) and shows one service called **catalogue-manager** on the
   **Free** plan. Give the Blueprint any name, for example `catalogue-manager`.
6. Render asks for two values:
   - **MONGODB_URI**: paste the `mongodb+srv://...` text from Notepad (Part A, step 5).
   - **CREDENTIALS_KEY**: paste the 64-character key from Notepad. It must be **exactly the same** as on your PC,
     otherwise the online app can't read your saved Cloudinary keys and seller account passwords.
7. Click **Apply** (or **Deploy Blueprint**).
8. Click the **catalogue-manager** service, then **Logs**. The first build takes about 5 to 10 minutes. It is done
   when you see `MongoDB connected` and `API running at https://...` and the status at the top says **Live**.
9. Click the link at the top of the page (it looks like `https://catalogue-manager-abcd.onrender.com`).
10. Sign in with your **usual email and password**. It is the same database, so your account and all your data are
    already there.

Save the link as a bookmark. On your phone, open it in Chrome and choose **Add to Home screen**.

## After it is online

- **Updates happen by themselves.** Every time a change is merged into `main` on GitHub, Render rebuilds and
  restarts the app (about 5 minutes).
- **First open is slow.** If the page spins for up to a minute after a break, that is the app waking up. Wait, it
  will load.
- **Your PC copy still works** with `npm run dev`, using the same data.
- **New photos** you add in New Catalogue already go to Cloudinary, so they show everywhere.

## If something goes wrong

| What you see | What to do |
|---|---|
| Render logs say `Could not connect to MongoDB` | Part B was not done or not yet active. Check Atlas → Network Access shows `0.0.0.0/0` as Active, then in Render click **Manual Deploy → Deploy latest commit**. |
| Render logs say `Atlas refused the username or password` | The `MONGODB_URI` was pasted wrong. In Render open the service → **Environment**, edit `MONGODB_URI`, paste it again from `backend\.env`, and **Save, rebuild and deploy**. |
| Render logs say `CREDENTIALS_KEY must be exactly 64 hex characters` | The key was cut short. Edit `CREDENTIALS_KEY` in **Environment** and paste it again. |
| Photo uploads say the Cloudinary keys can't be read, or seller passwords don't show | `CREDENTIALS_KEY` on Render is different from your PC. Paste the one from `backend\.env` again. |
| Older sarees show a broken photo online | Run `npm run photos:move-to-cloud` on the PC that has the photos folder (Part A, step 4). |
| The page shows "Too many sign-in attempts" | Wait 15 minutes. It protects your account from password guessing. |
| Render says the free hours are used up | Rare with one app. The app comes back on the 1st of next month, or you can upgrade the service. |
| The Atlas cluster says **Paused** | Atlas pauses free clusters only after 30 days with no use at all. Open Atlas and click **Resume**. |

## For developers: what the hosted copy changes

The settings live in [`render.yaml`](../render.yaml):

- `npm ci --include=dev && npm run build` builds the React app; `npm start -w backend` starts Express, which serves
  the built website and the API on one address. The browser calls `/api` on the same site, so the `httpOnly`
  login cookie works without CORS or third-party cookies.
- `COOKIE_SECURE=true` sends the login cookie over HTTPS only.
- `TRUST_PROXY=1` trusts Render's proxy, so the sign-in limit sees each visitor's real IP.
- `PHOTO_STORAGE=cloudinary` saves photos from the older catalogue form to Cloudinary instead of the disk.
  `CatalogueImage.fileName` / `thumbName` then hold https links (thumbnails use a Cloudinary `w_400` transformation).
- `JWT_SECRET` is generated by Render. `MONGODB_URI` and `CREDENTIALS_KEY` are entered once when the Blueprint is
  created (`sync: false`).
- Platform templates and generated Excel files were already stored in MongoDB, so they needed no change.
