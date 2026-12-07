// Small helpers for MongoDB connection strings, shared by the server and the setup/copy scripts.
// They work for both a local MongoDB (mongodb://127.0.0.1:27017/...) and MongoDB Atlas (mongodb+srv://...).

export const DEFAULT_DB_NAME = 'catalogue_manager'
export const LOCAL_URI = `mongodb://127.0.0.1:27017/${DEFAULT_DB_NAME}`

// scheme://[credentials@]hosts[/database][?options]
const URI_RE = /^(mongodb(?:\+srv)?:\/\/)([^/?]*)(\/[^?]*)?(\?.*)?$/

export function isValidMongoUri(uri) {
  return typeof uri === 'string' && URI_RE.test(uri.trim())
}

/** The database name written in the connection string, or '' when it has none (Atlas strings usually don't). */
export function databaseNameFromUri(uri) {
  const m = URI_RE.exec(String(uri).trim())
  if (!m || !m[3]) return ''
  return decodeURIComponent(m[3].slice(1))
}

/** Puts /catalogue_manager into a connection string that names no database, so data never lands in "test". */
export function withDefaultDatabase(uri, dbName = DEFAULT_DB_NAME) {
  const trimmed = String(uri).trim()
  const m = URI_RE.exec(trimmed)
  if (!m || databaseNameFromUri(trimmed)) return trimmed
  return `${m[1]}${m[2]}/${dbName}${m[4] || ''}`
}

/** Hides the password, so a connection string can be printed safely. */
export function redactUri(uri) {
  return String(uri).replace(/^(mongodb(?:\+srv)?:\/\/)([^:@/]+):([^@/]*)@/, '$1$2:****@')
}

/** True for a MongoDB on this computer (localhost / 127.0.0.1 / ::1). */
export function isLocalUri(uri) {
  const m = URI_RE.exec(String(uri).trim())
  if (!m) return false
  const hosts = m[2].includes('@') ? m[2].slice(m[2].lastIndexOf('@') + 1) : m[2]
  return hosts.split(',').every((h) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(h))
}

export const isAtlasUri = (uri) => /\.mongodb\.net([:/?,]|$)/i.test(String(uri))

const PASSWORD_PLACEHOLDER = /<db_password>|<password>/i

export const hasPasswordPlaceholder = (uri) => PASSWORD_PLACEHOLDER.test(String(uri))

/**
 * Replaces the <db_password> placeholder that Atlas shows in its connection string with the real password.
 * The password is URL-encoded, so characters like @ : / # % in it don't break the string.
 */
export function fillPassword(uri, password) {
  return String(uri).replace(PASSWORD_PLACEHOLDER, encodeURIComponent(password))
}
