import mongoose from 'mongoose'
import { databaseNameFromUri, DEFAULT_DB_NAME, isAtlasUri, isLocalUri, normalizeUri, redactUri } from './mongoUri.js'

mongoose.set('strictQuery', true)

/** Connection options: Atlas strings usually name no database, so fall back to catalogue_manager. */
export function connectOptions(uri) {
  return {
    serverSelectionTimeoutMS: isLocalUri(uri) ? 5000 : 15000,
    ...(databaseNameFromUri(uri) ? {} : { dbName: DEFAULT_DB_NAME }),
  }
}

/** Plain-language hints for a failed connection, for the local server or for Atlas. */
export function connectionHelp(uri, err) {
  const msg = String(err?.message || '')
  if (isLocalUri(uri)) {
    return [
      'backend/.env points to the local MongoDB on this computer, and it is not running.',
      '  Using MongoDB Atlas (shared between PCs)? Run  npm run setup:shared  in this folder and choose 2.',
      '  Otherwise start the local MongoDB:',
      '  Windows: press Win + R, type services.msc, find "MongoDB Server" and click Start.',
      '  Mac (Homebrew): run  brew services start mongodb-community',
    ]
  }
  const tips = []
  if (err?.name === 'MongoParseError' || /Invalid connection string|unescaped characters|Invalid scheme|URI must include|URI contained/i.test(msg)) {
    return [
      'The connection string is not written correctly, so MongoDB did not even try to connect.',
      `  Problem: ${redactUri(msg)}`,
      '  Fix: copy it again from Atlas (Connect > Drivers) and run  npm run setup:shared . If your password has',
      '  special characters (@ : / # %), paste the string with <db_password> left in and type the password when asked.',
    ]
  }
  if (/querySrv|ENOTFOUND|EREFUSED|ECONNREFUSED.*_mongodb\._tcp/i.test(msg)) {
    tips.push(
      'Your internet connection could not look up the Atlas address (a DNS problem, common with some home routers).',
      '  Fix: set your DNS to 8.8.8.8 and 1.1.1.1, or use the "standard connection string" (see docs/SHARED_DATABASE_ATLAS.md).',
    )
  }
  if (/auth|bad auth|authentication failed/i.test(msg)) {
    tips.push(
      'Atlas refused the username or password.',
      '  Fix: in Atlas open Database Access, edit the user, set a new password, then run  npm run setup:shared  again.',
    )
  }
  if (!tips.length) {
    tips.push(
      'Could not reach MongoDB Atlas. Check these in order:',
      '  1. This computer is online.',
      "  2. Atlas > Network Access lists this computer's IP address (or 0.0.0.0/0). Home IPs change, so add it again if needed.",
      '  3. The cluster is not paused. Free clusters pause after 30 days without use; open Atlas and click Resume.',
      '  4. The username and password in MONGODB_URI (backend/.env) are right.',
    )
  }
  if (isAtlasUri(uri)) tips.push('Step-by-step help: docs/SHARED_DATABASE_ATLAS.md')
  return tips
}

export async function connectDB(rawUri) {
  // A password typed into backend/.env with a raw @ : / # or % in it is URL-encoded here instead of failing.
  const uri = normalizeUri(rawUri).uri
  try {
    await mongoose.connect(uri, connectOptions(uri))
    const { host, name } = mongoose.connection
    console.log(`MongoDB connected: ${isLocalUri(uri) ? host : 'Atlas (cloud)'} / database ${name}`)
  } catch (err) {
    console.error(`\nCould not connect to MongoDB at ${redactUri(uri)}`)
    for (const line of connectionHelp(uri, err)) console.error(line)
    console.error(`Details: ${redactUri(err.message)}\n`)
    throw err
  }
}

export async function disconnectDB() {
  await mongoose.disconnect()
}
