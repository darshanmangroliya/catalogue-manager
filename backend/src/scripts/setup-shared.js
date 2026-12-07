// Chooses where this computer keeps its data, so two PCs can share it:
//   1. the database: MongoDB Atlas (free cloud cluster) or the local MongoDB on this computer
//   2. the product photos folder: backend/uploads, or a folder that syncs between PCs (Google Drive, OneDrive, iCloud)
// It updates only MONGODB_URI and UPLOADS_DIR in backend/.env, after saving a backup copy of the old file.
//   npm run setup:shared
import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import mongoose from 'mongoose'
import { connectOptions, connectionHelp } from '../config/db.js'
import {
  LOCAL_URI,
  describeUriProblem,
  normalizeUri,
  fillPassword,
  hasPasswordPlaceholder,
  isAtlasUri,
  isLocalUri,
  isValidMongoUri,
  redactUri,
  withDefaultDatabase,
} from '../config/mongoUri.js'
import { cleanFolderPath, setEnvValue } from './lib/envFile.js'

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const envPath = path.join(backendRoot, '.env')

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY })
// The line iterator buffers input, so pasted text (or answers piped in) is never lost between questions.
const lines = rl[Symbol.asyncIterator]()
const ask = async (q) => {
  process.stdout.write(q)
  const { value, done } = await lines.next()
  if (done) throw new Error('Input ended before all questions were answered. Nothing was saved.')
  if (!process.stdin.isTTY) process.stdout.write(`${value}\n`)
  return value.trim()
}
const yes = async (q) => /^(y|yes)$/i.test(await ask(`${q} (yes/no): `))

/** Connects, pings and reports whether the database already holds the app's data. */
async function testConnection(uri) {
  let conn
  try {
    conn = await mongoose.createConnection(uri, connectOptions(uri)).asPromise()
    await conn.db.command({ ping: 1 })
    const users = await conn.db.collection('users').countDocuments()
    const catalogues = await conn.db.collection('catalogues').countDocuments()
    return { ok: true, dbName: conn.db.databaseName, users, catalogues }
  } catch (err) {
    return { ok: false, err }
  } finally {
    await conn?.close().catch(() => {})
  }
}

function countFiles(dir) {
  if (!fs.existsSync(dir)) return 0
  return fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).length
}

async function chooseDatabase(currentUri) {
  console.log('\n--- 1. Database ---')
  console.log(`Now: ${isLocalUri(currentUri) ? 'local MongoDB on this computer' : 'cloud'} (${redactUri(currentUri)})`)
  console.log('  1) Keep it as it is')
  console.log('  2) MongoDB Atlas, the free cloud database (use this to share data between your PCs)')
  console.log('  3) Local MongoDB on this computer')
  const choice = await ask('Choose 1, 2 or 3: ')
  if (choice === '3') return LOCAL_URI
  if (choice !== '2') return null

  console.log('\nIn Atlas: Database (Clusters) > Connect > Drivers. Copy the connection string that starts with mongodb+srv://')
  for (;;) {
    const pasted = await ask('Paste the connection string here (or press Enter to cancel): ')
    if (!pasted) return null
    const { uri: cleaned, changes } = normalizeUri(pasted)
    let uri = cleaned
    for (const c of changes) console.log(`(Fixed: ${c}.)`)
    const problem = describeUriProblem(uri) || (isValidMongoUri(uri) ? '' : 'It is not a valid MongoDB connection string.')
    if (problem) {
      console.log(`That connection string is not written correctly: ${problem}`)
      console.log('Copy it again from Atlas: Database (Clusters) > Connect > Drivers.')
      continue
    }
    if (hasPasswordPlaceholder(uri)) {
      const pw = await ask('Type the password of the Atlas DATABASE USER (not your Atlas login password): ')
      uri = fillPassword(uri, pw)
    }
    uri = withDefaultDatabase(uri)

    console.log('Testing the connection (this can take up to 15 seconds)...')
    const r = await testConnection(uri)
    if (r.ok) {
      console.log(`Connected to Atlas, database "${r.dbName}".`)
      if (r.users || r.catalogues) {
        console.log('It already has your data (an owner account and/or catalogues). This computer will use the same data.')
      } else {
        console.log('It is empty. On the computer that already has your data, run  npm run db:copy-to-atlas  next.')
      }
      if (!isAtlasUri(uri)) console.log('(Note: this does not look like an Atlas address, but the connection works.)')
      return uri
    }
    console.log('\nThe connection failed, so nothing was saved yet.')
    for (const line of connectionHelp(uri, r.err)) console.log(line)
    console.log(`Details: ${redactUri(r.err.message)}`)
    if (!(await yes('Try again?'))) return null
  }
}

async function choosePhotosFolder(currentDir) {
  const currentAbs = path.resolve(backendRoot, currentDir)
  console.log('\n--- 2. Product photos ---')
  console.log('Photos are files, not database records. To see the same photos on both PCs, keep them in a folder that')
  console.log('Google Drive, OneDrive or iCloud Drive syncs between your PCs.')
  console.log(`Now: ${currentAbs}`)
  console.log('  1) Keep it as it is')
  console.log('  2) Use a synced folder (type or paste its full path)')
  console.log('  3) Use backend/uploads on this computer only')
  const choice = await ask('Choose 1, 2 or 3: ')
  if (choice === '3') return { value: 'uploads', abs: path.join(backendRoot, 'uploads'), from: currentAbs }
  if (choice !== '2') return null

  console.log('\nExamples:  Windows  G:/My Drive/CatalogueManager/photos')
  console.log('           Mac      /Users/you/Library/CloudStorage/GoogleDrive-you@gmail.com/My Drive/CatalogueManager/photos')
  console.log('Tip: on Mac, drag the folder from Finder into this window to type its path.')
  for (;;) {
    const value = cleanFolderPath(await ask('Folder path (or press Enter to cancel): '))
    if (!value) return null
    if (!path.isAbsolute(value)) {
      console.log('Please give the full path, starting with a drive letter (Windows) or / (Mac).')
      continue
    }
    try {
      if (!fs.existsSync(value)) {
        if (!fs.existsSync(path.dirname(value))) throw new Error(`the folder ${path.dirname(value)} does not exist`)
        fs.mkdirSync(value)
        console.log('Created the folder.')
      }
      const probe = path.join(value, `.write-test-${process.pid}`)
      fs.writeFileSync(probe, 'ok')
      fs.rmSync(probe)
      return { value, abs: path.resolve(value), from: currentAbs }
    } catch (err) {
      console.log(`Cannot use that folder: ${err.message}`)
    }
  }
}

try {
  if (!fs.existsSync(envPath)) {
    throw new Error(
      'backend/.env does not exist yet. On your FIRST computer run  npm run setup  first. ' +
        'On your SECOND computer, copy backend/.env from the first computer instead (see docs/SHARED_DATABASE_ATLAS.md).',
    )
  }
  const original = fs.readFileSync(envPath, 'utf8')
  const current = dotenv.parse(original)
  let content = original

  const uri = await chooseDatabase(current.MONGODB_URI || LOCAL_URI)
  if (uri) content = setEnvValue(content, 'MONGODB_URI', uri)

  const photos = await choosePhotosFolder(current.UPLOADS_DIR || 'uploads')
  if (photos) {
    content = setEnvValue(content, 'UPLOADS_DIR', photos.value)
    const existing = countFiles(photos.from)
    if (existing && path.resolve(photos.from) !== photos.abs) {
      if (await yes(`Copy the ${existing} photo file(s) from ${photos.from} into the new folder now?`)) {
        // force: false never overwrites a photo that is already there (names are random, so clashes are not expected).
        fs.cpSync(photos.from, photos.abs, { recursive: true, force: false, errorOnExist: false })
        console.log('Copied. The old folder was left as it is, as a backup.')
      }
    }
  }

  if (content === original) {
    console.log('\nNothing changed. backend/.env was left as it is.')
  } else {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15)
    const backup = path.join(backendRoot, `.env.backup-${stamp}`)
    fs.copyFileSync(envPath, backup)
    fs.writeFileSync(envPath, content, { encoding: 'utf8', mode: 0o600 })
    const saved = dotenv.parse(fs.readFileSync(envPath, 'utf8'))
    console.log(`\nSaved ${envPath}`)
    console.log(`  (the old version is in backend/${path.basename(backup)})`)
    console.log(`  Database: ${redactUri(saved.MONGODB_URI || LOCAL_URI)}`)
    console.log(`  Photos:   ${path.resolve(backendRoot, saved.UPLOADS_DIR || 'uploads')}`)
    console.log('Restart the app (Ctrl + C, then npm run dev) to use the new settings.')
    console.log('Reminder: every PC that shares this data must have the SAME JWT_SECRET and CREDENTIALS_KEY in backend/.env.')
  }
} catch (err) {
  console.error(`\n${err.message}`)
  process.exitCode = 1
} finally {
  rl.close()
}
