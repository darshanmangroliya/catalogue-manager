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
  const re = new RegExp(`^${key}=.*$`, 'm')
  if (re.test(content)) return content.replace(re, () => line)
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
