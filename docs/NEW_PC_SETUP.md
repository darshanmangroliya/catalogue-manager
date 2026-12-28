# Set up Catalogue Manager on a new computer (Windows or Mac)

This is the one guide to follow when you get a new PC or Mac, or when you need the app on a second computer. At the
end, the new computer uses the **same live data** as your other computers and the online copy: the same MongoDB
Atlas database, the same Cloudinary photos, the same Flipkart API connections, Write with AI and the same login.

It takes about **30 minutes**. Nothing here costs money.

> **Keep a copy of this guide in Google Drive.** Put it in a private folder together with a copy of your settings
> file (see [Part 0](#part-0-what-to-keep-in-google-drive-do-this-now-on-your-current-computer)). With those two
> things you can set up any computer, even if your old one is lost.

---

## The big picture (read once)

| Part | Where it lives | What you need on a new computer |
|---|---|---|
| The code | GitHub: `github.com/darshanmangroliya/catalogue-manager` | Download it with Git (Part 2) |
| Your data (sarees, catalogues, accounts, templates, listings, your login) | MongoDB Atlas, a free cloud database | Its connection string, which is inside the settings file |
| Your photos | Cloudinary, a free photo hosting service | Nothing extra. The Cloudinary keys are saved inside the database, locked with your `CREDENTIALS_KEY` |
| Flipkart API connections (each store's Application ID and Secret) | Inside the database, locked with your `CREDENTIALS_KEY` | Nothing extra, as long as the settings file has the same `CREDENTIALS_KEY` |
| Write with AI (optional) | Your free Gemini key is in the settings file. Ollama, if you use it, is a program on one computer | Nothing extra for Gemini or **Without AI**. Ollama only if you want it on this computer (Part 6) |
| The online copy | Render, at an address like `https://catalogue-manager-xxxx.onrender.com` | Nothing. It updates itself from GitHub (Part 8) |
| The settings file | `backend/.env` on each computer. **Never on GitHub** | A copy of it from your private Google Drive folder (Part 3) |

The settings file is the key to everything. If you copy it to the new computer, the app connects to the live
database, Cloudinary, your Flipkart stores and Gemini straight away.

---

## Part 0. What to keep in Google Drive (do this now, on your current computer)

Do this once now, while your current computer still works. Do it again whenever you change a password or key,
for example after adding or replacing your Gemini key.

1. In Google Drive, create a folder called **Catalogue Manager - PRIVATE**. **Do not share it with anyone.**
   Make sure your Google account has 2-Step Verification turned on (myaccount.google.com > Security).
2. Upload this guide (the PDF) into that folder.
3. Make a copy of your settings file with a name that Drive and Windows show normally. Open PowerShell (Windows) or
   Terminal (Mac) in your `catalogue-manager` folder and run:

   **Windows (PowerShell):**

   ```powershell
   Copy-Item backend\.env "$HOME\Desktop\catalogue-manager-env.txt"
   ```

   **Mac (Terminal):**

   ```bash
   cp backend/.env ~/Desktop/catalogue-manager-env.txt
   ```

4. Upload `catalogue-manager-env.txt` from your Desktop into the **Catalogue Manager - PRIVATE** folder, then delete it
   from your Desktop.
5. Optional but helpful: create a Google Doc in the same folder called **Accounts I use** and write down which email
   address you use to sign in to each service. Write the email only, **not the passwords** (keep passwords in a
   password manager, for example Google Password Manager):

   | Service | Website | Sign-in email |
   |---|---|---|
   | GitHub | github.com | |
   | MongoDB Atlas | cloud.mongodb.com | |
   | Cloudinary | cloudinary.com | |
   | Render | render.com | |
   | Google AI Studio (Gemini key) | aistudio.google.com | |
   | Flipkart Seller Dashboard (each store) | seller.flipkart.com | |
   | Catalogue Manager app login | (your app) | |

> **Why this is safe enough:** the settings file holds your database password, your encryption key and your Gemini
> key. A private
> Drive folder protected by 2-Step Verification is a reasonable place for it. Never email it, never put it on GitHub,
> never share the folder, and never paste its contents into a chat.

---

## Part 1. Install the tools (one time per computer)

### On Windows

1. **Git**: go to https://git-scm.com/download/win, download the installer, run it and keep every default option
   (click **Next** until **Install**).
2. **Node.js**: go to https://nodejs.org and download the **LTS** version for Windows (version **22 or newer**). Run
   it and keep the default options. You can leave the "Tools for native modules" box unticked.
3. Open **PowerShell**: press the Windows key, type `PowerShell`, press Enter. Check both tools:

   ```powershell
   git --version
   node -v
   npm -v
   ```

   `node -v` must show **v22.13** or higher (for example `v22.20.0` or `v24.11.0`). If it shows something older,
   install the LTS version again from nodejs.org.

4. If `npm -v` says *running scripts is disabled on this system*, run this once and answer **Y**, then try again:

   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```

### On Mac

1. Open **Terminal**: press `Cmd + Space`, type `Terminal`, press Enter.
2. **Git**: run the line below and click **Install** in the window that appears. If it says the tools are already
   installed, that is fine.

   ```bash
   xcode-select --install
   ```

3. **Node.js**: go to https://nodejs.org, download the **LTS** version for macOS (the `.pkg` installer, version
   **22 or newer**) and install it.
4. Close Terminal, open it again, and check:

   ```bash
   git --version
   node -v
   npm -v
   ```

   `node -v` must show **v22.13** or higher.

You do **not** need to install MongoDB. Your data is in MongoDB Atlas, in the cloud.

---

## Part 2. Download the code

**Windows (PowerShell):**

```powershell
cd $HOME\Documents
git clone https://github.com/darshanmangroliya/catalogue-manager.git
cd catalogue-manager
```

**Mac (Terminal):**

```bash
cd ~/Documents
git clone https://github.com/darshanmangroliya/catalogue-manager.git
cd catalogue-manager
```

The first time, Git may open a browser window to sign in to GitHub. Sign in with your GitHub account.

From now on, every command in this guide is typed **inside the `catalogue-manager` folder**. If you open a new
PowerShell or Terminal window later, first run `cd $HOME\Documents\catalogue-manager` (Windows) or
`cd ~/Documents/catalogue-manager` (Mac).

---

## Part 3. Put your settings file in place

1. Open your **Catalogue Manager - PRIVATE** folder in Google Drive (drive.google.com) and download
   `catalogue-manager-env.txt`. It goes into your **Downloads** folder.
2. Copy it into the project as `backend/.env`:

   **Windows (PowerShell):**

   ```powershell
   Copy-Item "$HOME\Downloads\catalogue-manager-env.txt" backend\.env
   ```

   **Mac (Terminal):**

   ```bash
   cp ~/Downloads/catalogue-manager-env.txt backend/.env
   ```

   If your browser saved it as `catalogue-manager-env (1).txt`, use that name instead.

3. Delete the downloaded copy from your Downloads folder (the one in Google Drive stays as your backup).
4. Open the file to check it:

   **Windows:** `notepad backend\.env`  **Mac:** `open -e backend/.env`

   - `MONGODB_URI=` should start with `mongodb+srv://`. That means it points to Atlas.
   - `CREDENTIALS_KEY=` should be 64 letters and numbers.
   - `GEMINI_API_KEY=` has your Gemini key after the `=` if you use Gemini. Empty is fine: Write with AI then
     offers **Without AI**.
   - If there is a line `UPLOADS_DIR=` with a path from your old computer (for example `G:/My Drive/...` or
     `/Users/...`), change it to `UPLOADS_DIR=uploads`. New photos go to Cloudinary anyway.

   Close the file without changing anything else.

> **Do not run `npm run setup` on the new computer if you have your settings file.** It would only make a new file
> with new keys, and a new `CREDENTIALS_KEY` cannot open the Cloudinary keys and seller passwords saved in the
> database. (If `backend/.env` already exists, `npm run setup` leaves it alone, so it can't do harm by accident.)

**Lost the settings file?** Go to [Part 10](#part-10-lost-the-settings-file-rebuild-it) to rebuild it.

---

## Part 4. Install the libraries

```
npm ci
```

This downloads the free libraries the app uses, exactly as listed in `package-lock.json`. It takes 1 to 3 minutes.
Run it again after every `git pull`. Some yellow `npm warn` lines are normal. Red `npm error` lines are not: see
[Part 11](#part-11-common-problems).

> **Never run `npm install xlsx`** (or `npm audit fix --force`). The app reads Excel files with a safe version of
> SheetJS that is stored inside the code, in `backend/vendor`. npm itself only has an old, unsafe version, and those
> commands would bring it back. `npm ci` is always the right command.

---

## Part 5. Start the app and check it

```
npm run dev
```

1. Wait for these lines (the backend lines start with `[api]`):
   - `Database: cloud (Atlas) mongodb+srv://...:****@...` (the password is hidden)
   - `MongoDB connected: Atlas (cloud) / database catalogue_manager`
2. Your browser opens **http://localhost:3006** by itself. If it does not, open that address yourself.
3. **Sign in with your usual email and password.** It is the same database, so your account is already there. Do not
   create a new owner account. (If the page asks you to create one, the app is not connected to your live database:
   check `MONGODB_URI` in Part 3.)
4. Check that your catalogues and seller accounts show up.
5. Open **Settings > Photo hosting**. It should say your Cloudinary account is connected. If it says the keys can't
   be read, see Part 11.
6. Open **Flipkart API > API Dashboard**, then the **Connections** tab. Each of your stores (for example Trendsphere
   and Luxaro) should show **Connected**. If a store shows **The connection has expired**, press **Test connection**.
   If it says **The saved keys can't be read on this computer**, see Part 11.
7. Optional: open **New Catalogue**, go to step 4, add a photo and press **Write with AI**. With a Gemini key you can
   pick **Gemini, free key (online)**. Without one, pick **Without AI**.

To stop the app, click the PowerShell or Terminal window and press `Ctrl + C`.

**Two addresses, for your information:**

- **http://localhost:3006** is the website. This is the one you open.
- **http://localhost:4000/api** is the backend that the website talks to. You never need to open it.

`npm start` is another way to run the app: it builds the website once and serves everything from
http://localhost:3006. Use either `npm run dev` or `npm start`, not both at the same time.

---

## Part 6. Write with AI on this computer (optional)

Write with AI (New Catalogue, step 4) has three ways of writing. Pick one at the top of its window:

- **Without AI**: needs nothing. Works on every computer.
- **Gemini, free key (online)**: needs `GEMINI_API_KEY` in the settings file. If you copied your settings file in
  Part 3, it is already there. One key works on all your computers and they share one free daily limit.
- **AI on this computer (Ollama)**: an optional free program, set up separately on each computer that should have it.

**To add a Gemini key** (only if your settings file doesn't have one yet):

1. Open https://aistudio.google.com, sign in, open **Get API key** and create a key. Leave billing off, so it can
   never charge you.
2. Open the settings file: Windows `notepad backend\.env`, Mac `open -e backend/.env`.
3. Put the key after `GEMINI_API_KEY=` (no spaces, no quotes) and save.
4. Restart the app (`Ctrl + C`, then `npm run dev`).
5. Save a fresh copy of the settings file to your private Drive folder (Part 0, steps 3 and 4).

**To add Ollama on this computer** (optional, about 2 GB download):

1. Install Ollama from https://ollama.com/download and open it.
2. In PowerShell or Terminal run `ollama pull qwen3-vl:2b`.
3. In Write with AI, pick **AI on this computer (Ollama)**.

More details are in [AI_LISTING.md](AI_LISTING.md).

---

## Part 7. Run the tests (optional)

```
npm test
```

This checks that everything works on this computer. It runs the website tests first (about a minute) and then the
backend tests. The backend tests use a **temporary practice database**, never your live data. The first time, they
download a MongoDB test program (a few hundred MB), so give them a few minutes.

At the end of each part you see how many tests passed and failed. All good means **0 failed** (the website part says `Tests  N passed`, the backend part says `# fail 0`).

To run only the website tests (no download needed): `npm run test:frontend`.

---

## Part 8. Getting updates, and how the online copy updates

**On this computer**, to get the latest version of the app:

```
git checkout main
git pull
npm ci
```

Then start the app again with `npm run dev`.

**The online copy on Render updates by itself.** Every time a change is merged into the `main` branch on GitHub,
Render notices, rebuilds the app and restarts it. This takes about 5 to 10 minutes. You don't need to do anything,
and setting up a new computer does not change the online copy at all.

To watch an update, go to [dashboard.render.com](https://dashboard.render.com), click **catalogue-manager**, then
**Events** or **Logs**. If you ever need to restart it by hand: **Manual Deploy > Deploy latest commit**.

---

## Part 9. Every setting explained

### The settings file `backend/.env` (on each computer)

These are all the settings the app reads. The app checks them when it starts and tells you in plain words if one is
missing or wrong.

| Setting | What it is for | Where to find the value | Must match your other computers? |
|---|---|---|---|
| `MONGODB_URI` | The address and password of your database. Looks like `mongodb+srv://user:password@cluster0.xxxxx.mongodb.net/catalogue_manager?...` | Your saved settings file. Or Atlas: [cloud.mongodb.com](https://cloud.mongodb.com) > **Clusters** > **Connect** > **Drivers**, and the database user password from **Database Access**. Or Render > catalogue-manager > **Environment** | **Yes**, to see the same data |
| `CREDENTIALS_KEY` | A 64-character key that locks your Cloudinary keys and seller account passwords inside the database | Your saved settings file. Or Render > catalogue-manager > **Environment** (it is the same key) | **Yes, always.** A different key cannot open what is saved |
| `JWT_SECRET` | A long random text that signs your logins, so nobody can fake one | Your saved settings file, or make a new one (Part 10) | No. A new one only signs you out once |
| `NODE_ENV` | `development` on your computer. Render sets `production` | Leave as `development` | No |
| `PORT` | The backend's port on your computer | Leave as `4000` | No |
| `JWT_EXPIRES_IN` | How long a normal login lasts | Leave as `8h` | No |
| `JWT_REMEMBER_EXPIRES_IN` | How long a "Remember me" login lasts | Leave as `7d` | No |
| `CLIENT_ORIGIN` | The website address allowed to call the backend | Leave as `http://localhost:3006` | No |
| `UPLOADS_DIR` | A folder for photos from the older Create Catalogue form | Leave as `uploads` | No |
| `MAX_IMAGE_MB` | The largest photo you can upload, in MB | Leave as `10` | No |
| `PHOTO_STORAGE` | Where photos from the older form go: `disk` or `cloudinary` | Leave as `disk` on your computer | No |
| `TRUST_PROXY` | Only for online hosting. Leave `0` on your computer | Leave as `0` | No |
| `GEMINI_API_KEY` | Your free Gemini key for Write with AI. Empty means no Gemini | Your saved settings file, or [aistudio.google.com](https://aistudio.google.com) > **Get API key** | Best the same, so all computers work. Not required |
| `AI_LOCAL_ONLY` | `true` means no online AI is ever called | Leave empty | No |
| `AI_PROVIDER` | Which AI is picked first: `gemini`, `groq` or `ollama` | Leave empty (means `gemini`) | No |
| `AI_BACKUP_PROVIDER` | An AI used only when the main one has reached its limit | Leave empty (means none) | No |
| `GROQ_API_KEY` | A key for Groq, only if you choose it as an AI | Leave empty | No |
| `OLLAMA_URL` | Where Ollama runs on this computer | Leave empty (means `http://127.0.0.1:11434`) | No |
| `GEMINI_MODEL`, `GROQ_MODEL`, `OLLAMA_MODEL` | A different AI model | Leave empty (the app chooses) | No |

Only `MONGODB_URI`, `CREDENTIALS_KEY`, `JWT_SECRET`, `GEMINI_API_KEY` and `GROQ_API_KEY` are secret. The rest can
stay as they are.

### Things that are NOT in the settings file

| What | Where it is kept | Where to find it if you need it |
|---|---|---|
| **Cloudinary keys** (Cloud name, API Key, API Secret) | Saved in the database by **Settings > Photo hosting**, locked with `CREDENTIALS_KEY`. Every computer and the online copy use them automatically | [console.cloudinary.com](https://console.cloudinary.com): the **Cloud name** is on the dashboard; the **API Key** and **API Secret** are under **Settings** (gear icon) > **API Keys**. Click the eye icon to show the secret |
| **Flipkart API keys** (Application ID and Application Secret of each store) | Saved in the database from **Flipkart API > Connections**, locked with `CREDENTIALS_KEY` | Each store's Flipkart Seller Dashboard > **Manage Profile** > **Developer Access**. See [FLIPKART_API.md](FLIPKART_API.md) |
| **Your app login** (email and password) | In the database | If you forget the password, run `npm run reset-password` |
| **Seller account passwords and API keys** | In the database, locked with `CREDENTIALS_KEY` | Your marketplace seller panels |
| **Atlas network access** | Atlas > **Network Access** | It is set to *Allow access from anywhere* (`0.0.0.0/0`) so Render can connect. That also lets any new computer connect, so there is nothing to do |

### Settings on Render (the online copy)

These are set once in Render and are kept there. You see them at [dashboard.render.com](https://dashboard.render.com) >
**catalogue-manager** > **Environment**. Most of them come from the `render.yaml` file in the code.

| Setting | Value | Notes |
|---|---|---|
| `MONGODB_URI` | Your Atlas connection string | Typed in when the app was created. Same database as your computers |
| `CREDENTIALS_KEY` | The same 64-character key as in your settings file | Must be the same everywhere |
| `JWT_SECRET` | Made by Render automatically | Leave it |
| `NODE_VERSION` | `22` | The Node.js version Render uses |
| `NODE_ENV` | `production` | |
| `COOKIE_SECURE` | `true` | The login cookie only travels over https |
| `TRUST_PROXY` | `1` | Render has one proxy in front of the app |
| `PHOTO_STORAGE` | `cloudinary` | Render wipes its disk on every restart, so photos go to Cloudinary |
| `GEMINI_API_KEY` | Your Gemini key, or empty | Optional. Add it in **Environment** if you want Write with AI with Gemini online |
| `RENDER_EXTERNAL_URL` | Set by Render itself | Only used to print the app's address in the logs |

Render builds with `npm ci --include=dev && npm run build` and starts with `npm start -w backend`. It checks
`/api/health` to know the app is up.

### Two settings you will rarely need

- `API_URL`: only if you change `PORT` on your computer. Then start with this so the website finds the backend
  (example for port 4100): Windows `$env:API_URL="http://localhost:4100"; npm run dev`, Mac
  `API_URL=http://localhost:4100 npm run dev`.
- `SOURCE_MONGODB_URI`: only for `npm run db:copy-to-atlas`, which copies an old local database into Atlas. You have
  already done this.

---

## Part 10. Lost the settings file? Rebuild it

You can rebuild it from your accounts. Do this in the project folder.

1. Create a fresh file with new random values:

   ```
   npm run setup
   ```

2. Open it: **Windows** `notepad backend\.env`, **Mac** `open -e backend/.env`.
3. **CREDENTIALS_KEY** (the important one): go to [dashboard.render.com](https://dashboard.render.com) >
   **catalogue-manager** > **Environment**, click the eye icon next to `CREDENTIALS_KEY`, copy it, and paste it after
   `CREDENTIALS_KEY=` in your file, replacing the new random one.
4. **MONGODB_URI**: copy it from the same Render **Environment** page and paste it after `MONGODB_URI=`.
   No Render? Run `npm run setup:shared` instead, choose **2) MongoDB Atlas**, paste the connection string from Atlas
   (**Clusters** > **Connect** > **Drivers**) and type the database user password when asked. It tests the
   connection before saving.
5. **JWT_SECRET**: keep the new random one that `npm run setup` made.
6. **GEMINI_API_KEY** (optional): copy it from Render's **Environment** page if it is there, or create a new key in
   AI Studio (Part 6).
7. Save the file and start the app with `npm run dev` (Part 5).
8. Save a fresh copy to your private Google Drive folder (Part 0, steps 3 and 4).

> **If the `CREDENTIALS_KEY` is lost everywhere** (no copy, no Render): the app still works and all your sarees and
> catalogues are safe, but the saved Cloudinary keys, Flipkart API keys and seller passwords can't be opened. Make a new key with
> `npm run setup` (delete `backend/.env` first), then enter your Cloudinary keys again in **Settings > Photo hosting**,
> enter each store's Flipkart keys again in **Flipkart API > Connections**, type your seller account passwords again, and put the new key on Render (**Environment** > edit
> `CREDENTIALS_KEY` > **Save, rebuild and deploy**).

**Forgot the Atlas database user password?** Atlas > **Database Access** > **Edit** next to the user > **Edit
Password** > **Autogenerate**, copy it. Then update `MONGODB_URI` in the settings file on **every** computer, in your
Drive copy, and on Render (**Environment**). This is not your Atlas sign-in password.

---

## Part 11. Common problems

| What you see | What to do |
|---|---|
| `npm.ps1 cannot be loaded because running scripts is disabled` (Windows) | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, answer **Y**, and try again. |
| `xcrun: error: invalid active developer path` (Mac) | Run `xcode-select --install` and click **Install**. |
| `git` or `node` is "not recognized" / "command not found" | Close PowerShell or Terminal and open a new one after installing. If it still fails, install the tool again. |
| Tests fail with `Cannot find package 'jsdom'`, or `npm ci` warns `EBADENGINE` / `Unsupported engine` | Your Node.js is too old. Install the current **LTS** from nodejs.org (22.13 or newer), close and reopen the window, then delete the old libraries and install again: Windows `Remove-Item -Recurse -Force node_modules`, Mac `rm -rf node_modules`, then `npm ci`. |
| `npm ci` says `package.json and package-lock.json are not in sync` | You have old or changed files. Run `git checkout -- package-lock.json`, then `git pull`, then `npm ci`. |
| `The backend settings in backend/.env are missing or invalid` | The file is missing or a line is wrong. Check Part 3. The message names the line, for example `CREDENTIALS_KEY must be exactly 64 hex characters`. |
| `CREDENTIALS_KEY in backend/.env is still the placeholder` | The file was copied from `.env.example`. Put your real key in (Part 3 or Part 10). |
| `Could not connect to MongoDB`, or `Database: local MongoDB` when you expect Atlas | `MONGODB_URI` is wrong or points to `127.0.0.1`. Copy the right one in (Part 3 or Part 10). In Atlas, check **Network Access** still has `0.0.0.0/0` **Active**. Check the cluster isn't **Paused** (click **Resume**). |
| `bad auth` / `Authentication failed` | The password in `MONGODB_URI` is wrong. See *Forgot the Atlas database user password?* in Part 10. |
| The website asks you to **create an owner account** | The app is connected to an empty database, not your live one. Check `MONGODB_URI`. |
| **Settings > Photo hosting** says the Cloudinary keys can't be read, or seller passwords don't show | `CREDENTIALS_KEY` on this computer is different. Copy the right one from your Drive copy or from Render (Part 10, step 3). |
| **Flipkart API** says **The saved keys can't be read on this computer** | Same cause: a different `CREDENTIALS_KEY`. Copy the right one in (Part 10, step 3). Only if it is truly lost, enter the store's keys again in **Connections** |
| Write with AI says `Add GEMINI_API_KEY to backend/.env, then restart the app.` | `GEMINI_API_KEY` is empty or wrong in the settings file. Add it (Part 6) and restart the app. Or pick **Without AI** |
| Write with AI says the free limit is reached | Gemini's free daily limit is used up (it is shared by all your computers). Use **Do this step without AI** or **Use another AI**, or wait until 12:30 to 1:30 PM India time |
| Excel files stopped opening after you ran `npm install` or `npm audit fix` | Run `git checkout -- package.json backend/package.json package-lock.json`, then `npm ci`. Never run `npm install xlsx` |
| `Port 3006 is already in use` / `Port 4000 is already in use` | The app is already running in another window. Close it with `Ctrl + C`. Or restart the computer. |
| Login page says **Cannot reach the backend** | The backend stopped. Look at the `[api]` lines in the window for the reason. |
| `Too many sign-in attempts` | Wait 15 minutes. This protects your account. |
| Forgot your app password | Run `npm run reset-password` and type a new one. |
| The online app takes a minute to open | Normal on the free plan: it sleeps after 15 minutes without use. Wait and it loads. |

---

## Quick checklist

- [ ] Git and Node.js 22.13 or newer installed (`git --version`, `node -v`)
- [ ] Code downloaded with `git clone`
- [ ] `backend/.env` copied from your private Drive folder (do **not** run `npm run setup`)
- [ ] `npm ci` finished
- [ ] `npm run dev` shows `MongoDB connected: Atlas (cloud)`
- [ ] Signed in at http://localhost:3006 with your usual email and password
- [ ] **Settings > Photo hosting** shows Cloudinary connected
- [ ] **Flipkart API > Connections** shows each store **Connected**
- [ ] Optional: Write with AI works with Gemini or **Without AI**
- [ ] Optional: `npm test` shows 0 failed tests

Other guides in the `docs` folder: [WINDOWS_SETUP.md](WINDOWS_SETUP.md) (first install with a local database),
[SHARED_DATABASE_ATLAS.md](SHARED_DATABASE_ATLAS.md) (moving to Atlas), [FREE_HOSTING.md](FREE_HOSTING.md) (putting
the app on Render), [FLIPKART_API.md](FLIPKART_API.md) (Flipkart stores), [AI_LISTING.md](AI_LISTING.md) (Write with AI).
