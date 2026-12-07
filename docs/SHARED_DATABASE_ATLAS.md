# Share one database between your Windows PC and your Mac (MongoDB Atlas, free)

Normally each computer keeps its own data. After this guide, your Windows PC and your Mac both use **one shared
database in the cloud** (MongoDB Atlas), so a catalogue you add on one computer shows up on the other.

It takes about 30 minutes the first time. The plan:

| Part | Where | What |
|---|---|---|
| A | Web browser (either computer) | Create a free Atlas account and a **free** M0 cluster |
| B | Windows PC (the one that has your data) | Point the app at Atlas and copy your data and photos there |
| C | Windows PC → Mac | Copy the settings file `backend/.env` to the Mac |
| D | Mac | Point the app at the same Atlas database and photos folder |

## Will this stay free?

Yes, if you follow these rules. **Read them before you start.**

1. **Pick the Free cluster (called M0).** Atlas also offers *Flex* and *Dedicated* clusters. Those cost money. Never choose them.
2. **Never add a credit card or any payment method** to Atlas. The free cluster does not need one. With no payment method saved, Atlas has no way to charge you. If a screen asks for card details, you are on a paid option: go back.
3. **Ignore "Upgrade", "Try …" and trial offers** inside Atlas (backups, Search Nodes, more storage and so on). They are paid extras.
4. **Know the free limits.** Hitting them never creates a bill; things just stop or slow down:
   - **512 MB of data.** When it is full, saving new data fails until you delete something. This app's records are small (photos are *not* stored in the database, see below), so thousands of catalogues fit.
   - **30 days without use pauses the cluster.** Atlas emails you 7 days before. Open Atlas and click **Resume** (free); your data is kept.
   - **10 GB of traffic in and 10 GB out per 7 days, and 100 operations per second.** Far more than one shop needs. Over the limit, Atlas only slows down.
   - **No automatic backups** on the free cluster. Your old local database on Windows stays as it is after the copy, which is a snapshot. See [Backups](#backups) for more.
5. **Photos go in your own free cloud drive**, not in Atlas (they would fill the 512 MB quickly). This guide uses **Google Drive** (15 GB free with any Gmail account). OneDrive (5 GB free) or iCloud Drive (5 GB free) also work if you prefer. If the drive gets full it just stops syncing; you are only charged if you choose to buy more space yourself.

Official limits: [Atlas Free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) · [Paused free clusters](https://www.mongodb.com/docs/atlas/pause-terminate-cluster/)

---

## Part A. Create the free Atlas database (browser, about 10 minutes)

1. Go to **https://www.mongodb.com/cloud/atlas/register** and sign up (Google sign-in is fine). Verify your email if asked.
2. If Atlas asks a few "about you" questions, answer anything. They don't affect the price.
3. On **Deploy your cluster** (if you don't see it, click **+ Create** on the Clusters / Database page):
   1. Choose **Free** (it says *M0* and *Free forever*). **Do not choose Flex or Dedicated.**
   2. **Name:** keep `Cluster0`.
   3. **Provider:** AWS. **Region:** *Mumbai (ap-south-1)* if it is in the list (closest to India, faster), otherwise any region in the list.
   4. Untick **Preload sample dataset** if it's there.
   5. Click **Create Deployment**. The price shown should be **Free** / **$0**.
4. A **Connect to Cluster0** window opens. First it creates a **database user** (the app logs in with this; it is not your Atlas login):
   1. **Username:** for example `catalogue`.
   2. Click **Autogenerate Secure Password**, then **Copy**, and paste the password somewhere safe for the next few minutes (Notepad / Notes). You will type it once in Part B.
   3. Click **Create Database User**.
5. Still in that window, choose a connection method: **Drivers**. Driver **Node.js**, any version 6 or newer.
6. Copy the **connection string**. It looks like this (yours has different letters after `cluster0.`):

   ```
   mongodb+srv://catalogue:<db_password>@cluster0.ab1cd.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
   ```

   Keep it with the password. You don't need to replace `<db_password>` yourself: the setup command does it. Click **Done**.
7. **Let your computers in (Network Access).** Atlas blocks every computer until you allow it.
   1. In the left menu click **Network Access** (under *Security*), then **+ Add IP Address**.
   2. Click **Add Current IP Address**, then **Confirm**. Do this on the Windows PC now, and again later on the Mac (Part D), because each internet connection has its own address.
   3. Home internet addresses in India often change every few days. If the app later says it can't reach Atlas, add the new address the same way. If it changes too often to keep up, you can instead click **Allow access from anywhere** (`0.0.0.0/0`). That is safe enough here because the database still needs the long autogenerated password, but keep that password private.

You now have a free cluster, a database user and a connection string.

---

## Part B. Windows PC: switch to Atlas and copy your data (about 10 minutes)

Do this on the computer that **already has your catalogues and seller accounts**. Use **PowerShell**.

### B1. Get the latest code

1. Open **PowerShell** and go to the project folder (change the path if you put it somewhere else):

   ```powershell
   cd $HOME\Documents\catalogue-manager
   ```

2. Download the update and install its libraries:

   ```powershell
   git fetch origin
   git checkout feature/mongodb-atlas-shared-db
   git pull
   npm install
   ```

   After this change is merged, use `git checkout main` and `git pull` instead.

3. Stop the app if it is running (`Ctrl + C` in its window).

### B2. Set up the shared photos folder (Google Drive)

1. Install **Google Drive for desktop** from https://www.google.com/drive/download/ and sign in with your Google account.
2. Open File Explorer. Google Drive appears as a drive, usually **G:**, with a folder **My Drive** inside.
3. In **My Drive**, create a folder named `CatalogueManager`, and inside it a folder named `photos`.
4. Right-click the `CatalogueManager` folder > **Offline access** > **Available offline**. Photos then open instantly instead of downloading each time.
5. The folder's full path is usually `G:\My Drive\CatalogueManager\photos`. To check: open the folder, click the address bar, and copy the path.

### B3. Point the app at Atlas

1. Run:

   ```powershell
   npm run setup:shared
   ```

2. **Database:** type `2` (MongoDB Atlas) and press Enter.
3. **Paste the connection string** from Part A (right-click in PowerShell pastes) and press Enter.
4. **Type the database user's password** from Part A and press Enter. (It is shown as you type. That's normal here.)
5. Wait for **Connected to Atlas, database "catalogue_manager"**. It should also say **It is empty**.
   If it says the connection failed, see [Troubleshooting](#troubleshooting). Nothing is saved until it works.
6. **Product photos:** type `2` (synced folder) and paste the path from B2, for example `G:\My Drive\CatalogueManager\photos`.
7. When it asks **Copy the … photo file(s) … into the new folder now?**, type `yes`. Your existing photos are copied; the old `backend\uploads` folder is kept as a backup.
8. It says **Saved backend/.env** and keeps the old settings as `backend\.env.backup-<date>`.

### B4. Copy your data into Atlas

1. Make sure your local MongoDB is still running (it is, unless you stopped the Windows service).
2. Run:

   ```powershell
   npm run db:copy-to-atlas
   ```

3. It lists what it found (users, accounts, catalogues and so on) and the size. Type `yes` and press Enter.
4. Wait for **Done. Copied … records to Atlas. Your local database was not changed.**

The command only reads your local database and never deletes anything. It refuses to run if Atlas already has data,
so it can't mix or overwrite anything. Run it once only.

### B5. Check it on Windows

1. Start the app:

   ```powershell
   npm run dev
   ```

2. The backend lines should say **MongoDB connected: Atlas (cloud) / database catalogue_manager**.
3. Sign in with your usual email and password. Your catalogues, photos and seller accounts should all be there.
4. Open a seller account that has saved credentials and check they still show as saved. (They will, because the keys in `backend\.env` didn't change.)

Your Windows PC now uses Atlas. From now on the local MongoDB isn't used. You can leave it installed.

---

## Part C. Copy the settings file to the Mac

Both computers **must use the same `backend/.env` secrets**:

- `CREDENTIALS_KEY` decrypts the seller credentials stored in the database. A Mac with a different key **cannot read them**.
- `JWT_SECRET` signs your logins.
- `MONGODB_URI` has the Atlas address and the database password.

So you copy the Windows file to the Mac instead of creating a new one. The file contains passwords and keys:
**never email it, post it, or put it on GitHub.**

1. Plug a USB pen drive into the Windows PC. Find its letter in File Explorer (for example `E:`).
2. In PowerShell, in the project folder, run (change `E:` to your drive letter):

   ```powershell
   Copy-Item backend\.env E:\catalogue-manager.env
   ```

   (The file is named without the leading dot so the Mac shows it.)
3. Eject the USB drive and plug it into the Mac.

No USB drive? Copy it to `G:\My Drive\CatalogueManager\catalogue-manager.env` instead, and **delete it from Google Drive (and from Drive's Bin) as soon as Part D is done.**

---

## Part D. Mac: use the same database and photos (about 10 minutes)

Use the **Terminal** app (press `Cmd + Space`, type *Terminal*, press Enter).

### D1. Get the latest code

If the app is **not on the Mac yet**:

1. Install Node.js **LTS** (22 or newer) from https://nodejs.org (choose the macOS installer, `.pkg`).
2. Install Git: run `xcode-select --install` in Terminal and click **Install**. (If it says it is already installed, that's fine.)
3. Download the project:

   ```bash
   cd ~/Documents
   git clone https://github.com/darshanmangroliya/catalogue-manager.git
   ```

Then, in every case:

```bash
cd ~/Documents/catalogue-manager
git fetch origin
git checkout feature/mongodb-atlas-shared-db
git pull
npm install
```

(After this change is merged: `git checkout main` and `git pull` instead.) Stop the app first if it is running (`Ctrl + C`).

The Mac doesn't need MongoDB installed any more: the database is in Atlas.

### D2. Put the Windows settings file in place

1. If the Mac already has its own settings file, keep it aside as a backup:

   ```bash
   [ -f backend/.env ] && mv backend/.env backend/.env.mac-old
   ```

2. Copy the file from the USB drive (open Finder to see the USB drive's name under *Locations*, and use it instead of `USBNAME`):

   ```bash
   cp /Volumes/USBNAME/catalogue-manager.env backend/.env
   ```

   If you used Google Drive instead, type `cp ` (with a space), drag `catalogue-manager.env` from Finder into the Terminal window, then type ` backend/.env` and press Enter.

> Anything you entered only on the Mac before today stays in the Mac's own local database and will **not** appear in the
> shared data. Only one computer's data can be copied in (Part B).

### D3. Let the Mac into Atlas

In Atlas, open **Network Access** > **+ Add IP Address** > **Add Current IP Address** > **Confirm** (from the Mac's browser).
Skip this if you chose *Allow access from anywhere* in Part A.

### D4. Point the Mac at the shared photos folder

1. Install **Google Drive for desktop** for Mac from https://www.google.com/drive/download/ and sign in with the **same** Google account. Allow it in System Settings if macOS asks.
2. In Finder, Google Drive appears in the sidebar. Open **My Drive** > **CatalogueManager**. Right-click the folder > **Offline access** > **Available offline** (if offered).
3. Run:

   ```bash
   npm run setup:shared
   ```

4. **Database:** type `1` (keep it as it is). The settings file from Windows already points to Atlas.
5. **Product photos:** type `2`, then drag the **photos** folder from Finder into the Terminal window (this types its path) and press Enter.
   The path looks like `/Users/<you>/Library/CloudStorage/GoogleDrive-<your Gmail>/My Drive/CatalogueManager/photos`.
6. If it offers to copy photo files from `backend/uploads`, answer `no` (those are the Mac's old photos).
7. It says **Saved backend/.env**.

### D5. Check it on the Mac

```bash
npm run dev
```

1. The backend lines should say **MongoDB connected: Atlas (cloud) / database catalogue_manager**.
2. The browser opens at http://localhost:3006. **Sign in with the same email and password as on Windows.** (Don't create a new owner account.)
3. Your catalogues, photos and seller accounts from Windows should be there.

If you copied the settings file through Google Drive, **delete `catalogue-manager.env` from Google Drive and its Bin now.**

---

## Everyday use

- Start the app the usual way (`npm run dev`) on either computer. Both read and write the same data.
- A photo added on one computer appears on the other once Google Drive has synced it (usually under a minute). Keep Google Drive running.
- You can use both computers at the same time. Avoid editing the **same** catalogue on both at once: the last save wins.
- The internet must be on to use the app now.
- If you change the Atlas password, change it on both computers (`npm run setup:shared`, option 2, paste the connection string again).

## Backups

The free cluster has no automatic backups. Easy options, all free:

- Keep a copy of `backend/.env` on your USB drive (you already made one in Part C). Without `CREDENTIALS_KEY`, saved seller credentials can't be decrypted.
- Google Drive keeps your photos. Its Bin keeps deleted files for 30 days.
- For the data: open **MongoDB Compass** (installed with MongoDB on Windows), connect with your Atlas connection string, and use **Export Collection** on each collection now and then.

## Going back to a local database

Run `npm run setup:shared` and choose `3` (Local MongoDB on this computer), and choose `3` for photos if you want them in
`backend/uploads` again. Data added to Atlas since the switch stays in Atlas; it is not copied back automatically.

## Troubleshooting

| What you see | What to do |
|---|---|
| `querySrv ECONNREFUSED` or `querySrv ENOTFOUND` | Your router's DNS can't look up the Atlas address. Either set your computer's DNS to `8.8.8.8` and `1.1.1.1` (Windows: Settings > Network & internet > your connection > DNS server assignment > Edit; Mac: System Settings > Network > your connection > Details > DNS), or use the **standard connection string**: in Atlas click **Connect** > **Drivers**, pick Node.js version **2.2.12 or later**, and copy the string that starts with `mongodb://`. Then run `npm run setup:shared` again. |
| `Invalid connection string` / `Password contains unescaped characters` / `not written correctly` | Usually the password has a special character such as `@ : / # %` typed straight into the string. `npm run setup:shared` now fixes this for you; or paste the string with `<db_password>` left in and type the password when asked. Also check you removed the `< >` around the password and copied the whole string. |
| The app still says `Could not connect to MongoDB at mongodb://127.0.0.1:27017/...` after you chose Atlas | Look at the `Settings:` and `Database:` lines when the app starts: they show which `backend/.env` file is used and which database it points to. Make sure you ran `npm run setup:shared` inside the same project folder you start the app from, then run it again and choose `2`. |
| `bad auth` / `Authentication failed` | Wrong database user password. In Atlas > **Database Access** > **Edit** the user > **Edit Password** > Autogenerate and copy. Run `npm run setup:shared` again on **both** computers. |
| `Could not reach MongoDB Atlas` / timeout | 1. Check the internet. 2. Atlas > **Network Access**: add this computer's current IP. 3. Atlas > Clusters: if it says **Paused**, click **Resume**. 4. Office or college Wi-Fi sometimes blocks the database port 27017; try a home network or phone hotspot. |
| Mac shows seller credentials as unreadable, or errors when opening an account | The Mac's `backend/.env` has a different `CREDENTIALS_KEY`. Repeat Part C and D2 so the Mac uses the Windows file. |
| Photos show as broken on one computer | Google Drive hasn't finished syncing, or `UPLOADS_DIR` points to the wrong folder. Check Google Drive is running and signed in to the same account, then run `npm run setup:shared` and pick the photos folder again. |
| `The target database already has data` (copy command) | Atlas already has data, for example because you created an owner account on the Mac first. If that data doesn't matter: in Atlas > **Browse Collections**, delete the `catalogue_manager` database, then run `npm run db:copy-to-atlas` again on Windows. |
| `The local database is empty` (copy command) | Run it on the computer that has your data, with its local MongoDB running. |
| Saving fails with a "space quota" message | The free 512 MB is full. Delete old drafts or test data. Nothing is charged. |
