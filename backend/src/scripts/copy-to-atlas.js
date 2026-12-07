// Copies your existing data from the local MongoDB on this computer into the database in backend/.env
// (your MongoDB Atlas cluster after `npm run setup:shared`). Run it once, on the computer that has the data.
//   npm run db:copy-to-atlas
// It only reads the local database and never deletes anything. It stops if Atlas already has data.
// To copy from a different source, set SOURCE_MONGODB_URI before running it.
import readline from 'node:readline/promises'
import mongoose from 'mongoose'
import env from '../config/env.js'
import { connectOptions, connectionHelp } from '../config/db.js'
import { LOCAL_URI, isLocalUri, normalizeUri, redactUri, withDefaultDatabase } from '../config/mongoUri.js'
import { assertTargetEmpty, copyDatabase, describeDatabase } from '../services/dbCopy.service.js'

const FREE_TIER_BYTES = 512 * 1024 * 1024
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`

const sourceUri = normalizeUri(process.env.SOURCE_MONGODB_URI || LOCAL_URI).uri
const targetUri = normalizeUri(env.MONGODB_URI).uri

async function open(uri, label) {
  try {
    return await mongoose.createConnection(uri, connectOptions(uri)).asPromise()
  } catch (err) {
    console.error(`\nCould not connect to the ${label} database (${redactUri(uri)}).`)
    for (const line of connectionHelp(uri, err)) console.error(line)
    throw new Error(redactUri(err.message))
  }
}

let source
let target
try {
  if (isLocalUri(targetUri)) {
    throw new Error(
      'backend/.env still points to a local MongoDB. Run  npm run setup:shared  first and choose MongoDB Atlas, then run this again.',
    )
  }

  console.log(`\nCopy FROM: ${redactUri(sourceUri)}`)
  console.log(`Copy TO:   ${redactUri(targetUri)}\n`)

  source = await open(sourceUri, 'source (local)')
  target = await open(targetUri, 'target (Atlas)')
  if (withDefaultDatabase(sourceUri) === withDefaultDatabase(targetUri)) {
    throw new Error('The source and the target are the same database. Nothing to copy.')
  }

  const info = await describeDatabase(source.db)
  const total = Object.values(info.counts).reduce((a, b) => a + b, 0)
  if (!total) throw new Error('The local database is empty. Nothing to copy.')

  console.log('Found on this computer:')
  for (const [name, n] of Object.entries(info.counts)) console.log(`  - ${name}: ${n}`)
  console.log(`Size: about ${mb(info.dataSize)} (the free Atlas cluster holds 512 MB).`)
  if (info.dataSize > FREE_TIER_BYTES * 0.9) {
    throw new Error('This is too close to the 512 MB free limit. Nothing was copied, and nothing was charged.')
  }

  await assertTargetEmpty(target.db)

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const ok = (await rl.question('\nType yes to copy this data to Atlas: ')).trim().toLowerCase() === 'yes'
  rl.close()
  if (!ok) {
    console.log('Cancelled. Nothing was copied.')
  } else {
    const copied = await copyDatabase(source.db, target.db, {
      onProgress: (name, n, done) => done && console.log(`  copied ${name}: ${n}`),
    })
    const sum = Object.values(copied).reduce((a, b) => a + b, 0)
    console.log(`\nDone. Copied ${sum} records to Atlas. Your local database was not changed.`)
    console.log('Product photos are files, not database records: copy the backend/uploads folder into your shared')
    console.log('photos folder as described in docs/SHARED_DATABASE_ATLAS.md.')
  }
} catch (err) {
  console.error(`\n${err.message}`)
  process.exitCode = 1
} finally {
  await source?.close().catch(() => {})
  await target?.close().catch(() => {})
}
