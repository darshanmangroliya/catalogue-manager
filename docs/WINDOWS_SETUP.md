# Windows setup guide

> **Already using MongoDB Atlas and Cloudinary, and setting up another computer?** Follow
> [NEW_PC_SETUP.md](NEW_PC_SETUP.md) instead. It covers Windows and Mac and connects the new computer to your live data.

This takes about 20 minutes the first time. Everything here is free, needs no credit card, and runs on your own computer.

## 1. Install the tools (one time)

### Node.js
1. Go to https://nodejs.org and download the **LTS** installer for Windows (version 22 or newer).
2. Run it and keep the default options.
3. Open a new **Command Prompt** and check: `node -v` (should print v22 or higher) and `npm -v`.

### Git
1. Download from https://git-scm.com/download/win and install with the default options.
2. Check in a new Command Prompt: `git --version`.

### MongoDB Community Server (the database)
1. Go to https://www.mongodb.com/try/download/community.
2. Choose: Version = the current one shown (8.x), Platform = **Windows x64**, Package = **msi**. Click Download.
3. Run the installer:
   - Choose **Complete**.
   - On **Service Configuration**, keep **Install MongoD as a Service** ticked and **Run service as Network Service user**. This makes MongoDB start automatically every time Windows starts.
   - Keep **Install MongoDB Compass** ticked if offered. Compass is a free app for looking at your data.
4. Check that it is running: press `Win + R`, type `services.msc`, press Enter, and find **MongoDB Server (MongoDB)**. Status should be **Running**.
5. Optional: open **MongoDB Compass** and connect to `mongodb://127.0.0.1:27017`. After you use the app you will see a database called `catalogue_manager`.

> Free-tier notes: MongoDB Community Server is free and open to use with no limits on data size or time. It only uses your own disk. MongoDB **Atlas** is the separate cloud service; you only need it if you want to share one database between two computers, using its free M0 cluster. See [SHARED_DATABASE_ATLAS.md](SHARED_DATABASE_ATLAS.md).

## 2. Get the code

```bat
cd %USERPROFILE%\Documents
git clone https://github.com/darshanmangroliya/catalogue-manager.git
cd catalogue-manager
```

## 3. Install and configure (one time)

```bat
npm ci
npm run setup
```

- `npm ci` downloads the free open-source libraries for both the backend and the frontend, exactly as listed in
  `package-lock.json`, without changing that file. Run it again after each `git pull`.
- `npm run setup` creates `backend\.env` with two random secrets:
  - `JWT_SECRET` signs your login sessions.
  - `CREDENTIALS_KEY` encrypts seller account credentials.

**Back up `backend\.env`** somewhere private (for example a USB drive or a password manager). If you lose `CREDENTIALS_KEY`, any saved API credentials cannot be decrypted and have to be typed in again. Never upload `.env` to GitHub (it is already in `.gitignore`).

## 4. Run the app

```bat
npm run dev
```

This starts both parts together:
- the backend API on http://localhost:4000/api
- the website on http://localhost:3006 (opens in your browser)

The first time, the website asks you to **create your owner account** (name, email, password of at least 8 characters). After that you sign in with it.

Press `Ctrl + C` in the Command Prompt to stop.

### Optional: add the sample accounts
To try the app with the six sample seller accounts from the mockup:

```bat
npm run seed:demo-accounts
```

You can edit them into your real accounts later, or start with an empty list and add your own.

### Optional: add sample catalogues
To try the Products and Catalogues pages with the 12 sample sarees from the mockup (each gets 3 placeholder images):

```bat
npm run seed:demo-catalogues
```

They are saved as drafts. Delete them later on the Catalogues page (tick them, then **Delete drafts**).

### Where images are stored
Product photos are saved in `backend\uploads\` (resized and compressed, usually 100–400 KB each). Back up this folder together with your database. You can change the folder with `UPLOADS_DIR` in `backend\.env`, or with `npm run setup:shared` (for example to a Google Drive folder shared with another computer).

### Everyday use on one port
`npm start` builds the website and serves everything from http://localhost:3006 (the same address as `npm run dev`; stop one before starting the other). Use this if you don't need live code reloading.

## 5. Forgot your password?

There is no email reset, because nothing leaves your computer. Instead run:

```bat
npm run reset-password
```

It asks for a new password and signs out all open browser sessions.

## 6. Run the tests (optional)

```bat
npm test
```

It runs the website tests first (about a minute), then the backend tests. The backend tests use a temporary in-memory database, not your real one. The first run downloads a test copy of MongoDB (about 100 MB) into the npm cache, so it takes a minute. To run only the website tests, which need no download, use `npm run test:frontend`. The last lines say how many tests passed and failed.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Could not connect to MongoDB` | Open `services.msc`, find **MongoDB Server**, right-click it and choose **Start**. If you use Atlas, see [Troubleshooting in the Atlas guide](SHARED_DATABASE_ATLAS.md#troubleshooting). |
| `The backend settings in backend/.env are missing or invalid` | Run `npm run setup`. |
| Login page says **Cannot reach the backend** | The backend isn't running or crashed. Look at the `[api]` lines in the Command Prompt. |
| `Port 4000 is already in use` | Change `PORT` in `backend\.env`, then set `API_URL=http://localhost:<new port>` before `npm run dev`. |
| `Port 3006 is already in use` | Another program is using the website's port. Close it, or change `port` in `frontend/vite.config.js`. |
| `Too many sign-in attempts` | Wait 15 minutes. This protects against password guessing. |
