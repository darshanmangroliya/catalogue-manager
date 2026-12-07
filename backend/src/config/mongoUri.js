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
  // Greedy up to the last @ of each connection string, so a password with a raw @ or / is still hidden.
  return String(uri).replace(/(mongodb(?:\+srv)?:\/\/[^:@/\s]+):\S*@/gi, '$1:****@')
}

/** True for a MongoDB on this computer (localhost / 127.0.0.1 / ::1). */
export function isLocalUri(uri) {
  const m = URI_RE.exec(String(uri).trim())
  if (!m) return false
  const hosts = m[2].includes('@') ? m[2].slice(m[2].lastIndexOf('@') + 1) : m[2]
  return hosts.split(',').every((h) => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(h))
}

export const isAtlasUri = (uri) => /\.mongodb\.net([:/?,]|$)/i.test(String(uri))

const ILLEGAL_IN_USERINFO = /[:/?#[\]@]/

function isEncoded(part) {
  try {
    decodeURIComponent(part)
  } catch {
    return false
  }
  return !ILLEGAL_IN_USERINFO.test(part)
}

/**
 * Fixes a pasted connection string whose password (or username) was typed in as is, for example with an @, :, /, #
 * or % in it, which MongoDB rejects as "Invalid connection string". The password is everything between the first
 * ":" after the username and the LAST "@" (host names never contain "@"), and is URL-encoded if it needs it.
 * Also removes the < > that Atlas shows around <db_password> if they were left in.
 * Returns { uri, changes: [plain-language notes] }.
 */
export function normalizeUri(input) {
  let uri = String(input)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim()
  const changes = []
  const m = /^(mongodb(?:\+srv)?:\/\/)(.*)$/i.exec(uri)
  if (!m) return { uri, changes }
  const scheme = m[1].toLowerCase()
  let rest = m[2]
  if (/\s/.test(rest)) {
    rest = rest.replace(/\s+/g, '')
    changes.push('removed spaces or line breaks from the pasted text')
  }
  const at = rest.lastIndexOf('@')
  if (at === -1) return { uri: scheme + rest, changes }
  const userinfo = rest.slice(0, at)
  const after = rest.slice(at + 1)
  const colon = userinfo.indexOf(':')
  let user = colon === -1 ? userinfo : userinfo.slice(0, colon)
  let password = colon === -1 ? null : userinfo.slice(colon + 1)

  if (password !== null && /^<.+>$/.test(password) && !PASSWORD_PLACEHOLDER.test(password)) {
    password = password.slice(1, -1)
    changes.push('removed the < > around the password (Atlas shows them only to mark where it goes)')
  }
  if (!isEncoded(user)) {
    user = encodeURIComponent(user)
    changes.push('encoded special characters in the username')
  }
  if (password !== null && !PASSWORD_PLACEHOLDER.test(password) && !isEncoded(password)) {
    password = encodeURIComponent(password)
    changes.push('encoded special characters in the password (such as @ : / # %)')
  }
  return { uri: `${scheme}${user}${password === null ? '' : `:${password}`}@${after}`, changes }
}

/** A plain-language reason why a connection string is malformed, or '' if it looks fine. */
export function describeUriProblem(uri) {
  const u = String(uri).trim()
  if (!u) return 'It is empty.'
  if (!/^mongodb(\+srv)?:\/\//i.test(u)) return 'It must start with mongodb+srv:// (or mongodb://).'
  const rest = u.replace(/^mongodb(\+srv)?:\/\//i, '')
  const host = rest.slice(rest.lastIndexOf('@') + 1).split(/[/?]/)[0]
  if (!host) return 'The cluster address (like cluster0.abcde.mongodb.net) is missing after the @.'
  if (/^mongodb\+srv:/i.test(u) && host.includes(':')) return 'A mongodb+srv:// address must not have a port number (:27017).'
  if (/^mongodb\+srv:/i.test(u) && host.includes(',')) return 'A mongodb+srv:// address has only one host name.'
  if (/^mongodb\+srv:/i.test(u) && host.split('.').length < 3) return `"${host}" is not a full Atlas address (it should look like cluster0.abcde.mongodb.net).`
  if (!rest.includes('@')) return 'The username and password are missing (they go before the @).'
  return ''
}

const PASSWORD_PLACEHOLDER = /<db_password>|<password>/i

export const hasPasswordPlaceholder = (uri) => PASSWORD_PLACEHOLDER.test(String(uri))

/**
 * Replaces the <db_password> placeholder that Atlas shows in its connection string with the real password.
 * The password is URL-encoded, so characters like @ : / # % in it don't break the string.
 */
export function fillPassword(uri, password) {
  return String(uri).replace(PASSWORD_PLACEHOLDER, encodeURIComponent(password))
}
