// The main colours of a photo, counted from its pixels. Used by "Without AI": it can't tell a border from a wall, so the
// result always starts as "tick if correct".
import sharp from 'sharp'

function nameOf(r, g, b) {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const l = (max + min) / 2
  const d = max - min
  if (l < 0.12) return 'Black'
  if (l > 0.92) return 'White'
  const s = d / (1 - Math.abs(2 * l - 1))
  if (s < 0.14) return l < 0.2 ? 'Black' : l > 0.8 ? 'White' : 'Grey'
  const h = 60 * (max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4)
  if (h < 12 || h >= 345) return l < 0.27 ? 'Maroon' : l > 0.68 ? 'Pink' : 'Red'
  if (h < 45) {
    if (l < 0.33) return 'Brown'
    if (s < 0.55) return 'Beige' // also skin and wooden floors
    return h < 34 ? 'Orange' : 'Golden'
  }
  if (h < 68) return l < 0.3 ? 'Green' : 'Yellow'
  if (h < 165) return 'Green'
  if (h < 192) return 'Teal'
  if (h < 255) return l < 0.24 ? 'Dark Blue' : 'Blue'
  if (h < 292) return 'Purple'
  return l < 0.27 ? 'Maroon' : 'Pink'
}

const BACKGROUND = new Set(['White', 'Grey', 'Beige', 'Black'])
const SIZE = 60

/** { main, others: [] } from image files, most common first. A plain background colour counts only if nothing else is there. */
export async function photoColours(files) {
  const count = {}
  let total = 0
  for (const file of files) {
    const { data, info } = await sharp(file).resize(SIZE, SIZE, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true })
    // The middle of the photo: the saree is there, the wall mostly isn't.
    for (let y = SIZE * 0.15; y < SIZE * 0.95; y++) {
      for (let x = SIZE * 0.2; x < SIZE * 0.8; x++) {
        const i = (Math.floor(y) * SIZE + Math.floor(x)) * info.channels
        const name = nameOf(data[i], data[i + 1], data[i + 2])
        count[name] = (count[name] || 0) + 1
        total++
      }
    }
  }
  const share = Object.entries(count).map(([name, n]) => [name, n / total]).sort((a, b) => b[1] - a[1])
  const vivid = share.filter(([name, n]) => !BACKGROUND.has(name) && n >= 0.08)
  const found = vivid.length ? vivid : share
  return { main: found[0]?.[0] || '', others: vivid.slice(1, 4).map(([name]) => name) }
}
