// MongoDB maps can't have "." or a leading "$" in their keys, but a template column name might
// ("Pkg. Length"). Keys are escaped on the way in and unescaped on the way out.
export const toMapKey = (k) => String(k).replace(/%/g, '%25').replace(/\./g, '%2E').replace(/\$/g, '%24')
export const fromMapKey = (k) => String(k).replace(/%2E/g, '.').replace(/%24/g, '$').replace(/%25/g, '%')

export const toMap = (obj = {}) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [toMapKey(k), v]))
export const fromMap = (map) => Object.fromEntries([...(map instanceof Map ? map.entries() : Object.entries(map || {}))].map(([k, v]) => [fromMapKey(k), v]))
