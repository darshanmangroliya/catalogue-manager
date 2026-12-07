// Reads and updates single values in backend/.env without touching the other lines or comments.

/** Writes a value the way dotenv reads it back unchanged: quoted only when it has spaces, # or quotes. */
export function formatEnvValue(value) {
  const v = String(value)
  if (!/[\s#'"]/.test(v)) return v
  if (!v.includes("'")) return `'${v}'`
  return `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`
}

/** Returns the .env text with KEY set to value: replaces the existing KEY= line, or adds one at the end. */
export function setEnvValue(content, key, value) {
  const line = `${key}=${formatEnvValue(value)}`
  const re = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=.*$`, 'gm')
  if (re.test(content)) {
    // Replace the first KEY= line and drop any repeats: dotenv uses the LAST one, which would hide the new value.
    let first = true
    return content
      .replace(re, () => (first ? ((first = false), line) : '\u0000'))
      .replace(/\u0000\r?\n?/g, '')
  }
  return `${content.replace(/\s*$/, '')}\n${line}\n`
}

/** Cleans a folder path pasted from Explorer ("Copy as path" adds quotes) or Finder, for use in .env. */
export function cleanFolderPath(input) {
  return String(input)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim()
    .replace(/\\ /g, ' ') // a path dragged into the Mac Terminal escapes spaces as "\ "
    .replace(/\\/g, '/') // forward slashes work on Windows too, and avoid escaping problems in .env
    .replace(/(.)\/+$/, '$1')
}
