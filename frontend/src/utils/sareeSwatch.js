// A dye swatch for a saree colour name, so each colour of a design shows as its own strip of cloth on New Catalogue.
// Names come from the Meesho and Flipkart colour lists ("Maroon", "Navy Blue", "Rani Pink", "Multicolor" …).
// An unknown or empty name gets no swatch (null), and the screen shows a plain, numbered strip instead.

const DYES = {
  beige: '#d9c3a0', black: '#1d1a1f', blue: '#2756a8', 'navy blue': '#1c2a5c', navy: '#1c2a5c', 'sky blue': '#7fb6e0',
  'royal blue': '#2443a6', 'light blue': '#a6c8e8', 'dark blue': '#1a2c6b', 'teal blue': '#16697a', turquoise: '#2bb3b1',
  brown: '#6b4428', 'coffee brown': '#5a3a26', copper: '#b06a3b', coral: '#ef7d63', cream: '#f1e6cc', 'off white': '#f2ede1',
  gold: '#c9a24a', golden: '#c9a24a', green: '#2f7d3b', 'dark green': '#1f4d2b', 'light green': '#9bcf8a', 'olive green': '#6b6b2a',
  olive: '#6b6b2a', 'bottle green': '#1b4a35', 'sea green': '#3a9e7e', 'parrot green': '#6cbf3a', mint: '#a8dcc4', 'mint green': '#a8dcc4',
  'rama green': '#1f8a87', grey: '#8a8790', gray: '#8a8790', 'dark grey': '#55525a', silver: '#bfbfc6', khaki: '#b8a876',
  lavender: '#b9a3d6', lilac: '#c4a5d3', magenta: '#c0247a', mauve: '#a9799a', maroon: '#6e1a26', wine: '#5c1530', burgundy: '#651a2b',
  multicolor: 'multi', multicolour: 'multi', 'multi color': 'multi', mustard: '#d1a020', orange: '#e7701d', peach: '#f3b693',
  pink: '#e889ab', 'rani pink': '#d6206f', 'baby pink': '#f4c2cf', 'dark pink': '#c2306d', 'hot pink': '#e0287d', fuchsia: '#c21e86',
  purple: '#5f2b84', violet: '#6d3fa0', red: '#c0262d', 'dark red': '#8a1520', rust: '#a8461e', 'rust orange': '#b7501f',
  rose: '#d3747f', 'rose gold': '#c9907a', teal: '#18736f', white: '#fbfaf7', yellow: '#efc72a', 'lemon yellow': '#f2e24a',
  'light yellow': '#f6e79a', aqua: '#59c7cf', cyan: '#3fb8cf', indigo: '#33337a', charcoal: '#36343a', tan: '#c49a6c', camel: '#bf8a52',
}

/** The swatch for a colour name: a hex colour, 'multi' for multicolour, or null when the name isn't known. */
export function sareeSwatch(name) {
  const key = String(name ?? '').split('::')[0].split(',')[0].trim().toLowerCase().replace(/\s+/g, ' ')
  if (!key) return null
  if (DYES[key]) return DYES[key]
  // "Maroon & Gold", "Dark Maroon": use the first word that is a known dye, longest names first.
  const known = Object.keys(DYES).sort((a, b) => b.length - a.length).find((k) => new RegExp(`(^|[^a-z])${k}([^a-z]|$)`).test(key))
  return known ? DYES[known] : null
}

/** The colour names in a text, except those of a part or the work ("golden zari border"): "Mauve Cotton Saree" → ["Mauve"]. */
export function coloursNamed(text) {
  const names = Object.keys(DYES).filter((k) => DYES[k] !== 'multi').sort((a, b) => b.length - a.length).join('|')
  const part = '(?:\\s+(?:and|&|coloured|colou?r|contrast|woven|printed))*\\s+(?:zari|border|pallu|blouse|thread|motif|print|work|butta|butti|flower|floral|dot|gold|golden|silver)'
  return [...new Set([...String(text || '').matchAll(new RegExp(`(?<![\\p{L}\\p{N}])(${names})(?![\\p{L}\\p{N}])(?!${part})`, 'giu'))].map((m) => m[1]))]
}

const nameIn = (extra, wanted) => {
  const entry = Object.entries(extra || {}).find(([k, v]) => wanted(k) && !k.startsWith('@') && v)
  return entry ? String(entry[1]).split('::')[0].split(',')[0].trim() : ''
}
const isListColour = (k) => /colou?r/i.test(k) && !/blouse|brand/i.test(k)
export const isBrandColour = (header) => /^brand colou?r$/i.test(String(header || '').trim())

/** The value picked in the marketplace's colour list: "Color", "Saree Color" … (not the blouse's or Brand Color). */
export const listColourName = (extra) => nameIn(extra, isListColour)

/**
 * The saree's real shade, used in names, descriptions and keywords. Flipkart's short Color list has no Rama or Peach, so
 * the shade is what is typed in Brand Color. With Meesho's longer list the shade is in Color itself, and Flipkart's
 * nearest colour is picked beside it ("@Flipkart/Color").
 */
export function sareeColourName(extra) {
  const listed = listColourName(extra)
  const nearestPicked = Object.entries(extra || {}).some(([k, v]) => /^@flipkart\/colou?r$/i.test(k) && v)
  return (nearestPicked && listed) || nameIn(extra, isBrandColour) || listed
}

/** The swatch of a colour's typed values: of its shade, or of the list colour when the shade's name isn't known. */
export const colourSwatch = (extra) => sareeSwatch(sareeColourName(extra)) || sareeSwatch(listColourName(extra))

/** CSS background for a swatch (multicolour is a woven stripe of a few dyes). */
export function swatchBackground(swatch) {
  if (swatch === 'multi') return 'linear-gradient(180deg, #c0262d 0 20%, #efc72a 20% 40%, #2f7d3b 40% 60%, #2756a8 60% 80%, #5f2b84 80%)'
  return swatch || undefined
}

/** Whether text on the swatch should be dark (light dyes like cream, yellow, white). */
export function swatchIsLight(swatch) {
  if (!swatch || swatch === 'multi') return false
  const n = parseInt(swatch.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  return 0.299 * r + 0.587 * g + 0.114 * b > 165
}
