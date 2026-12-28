// The names shown for everything the AI finds and writes. The backend's list is src/aiListing/schemas.js.
export const ROLES = [['front', 'Front view'], ['back', 'Back view'], ['border', 'Border'], ['pallu', 'Pallu'], ['blouse', 'Blouse piece'], ['other', 'Other']]
export const MAX_PHOTOS = 8

export const ATTRIBUTES = [
  ['baseColour', 'Base colour'], ['secondaryColours', 'Other colours'], ['print', 'Print and design'], ['border', 'Border'], ['pallu', 'Pallu'],
  ['style', 'Overall style'], ['occasions', 'Suitable occasions'], ['appeal', 'Customer appeal'], ['fabricLook', 'Look of the fabric'], ['technique', 'Printed, embroidered or woven'], ['decoration', 'Decorative elements'], ['blouse', 'Blouse piece'],
]
export const MAX_NOTES = 1000
// Never filled from a photo, because a photo can't prove them. The AI takes them from your own description only.
export const OWN_ATTRIBUTES = [
  ['fabric', 'Fabric', 'e.g. Art silk'], ['type', 'Saree type', 'e.g. Banarasi, daily wear'], ['work', 'Work', 'e.g. Zari weaving, machine embroidery'], ['facts', 'Other facts', 'e.g. 5.5 m saree with 0.8 m unstitched blouse piece'],
]

export const TITLES = [
  ['best', 'Best overall'], ['seo', 'SEO'], ['premium', 'Premium'], ['traditional', 'Traditional'], ['modern', 'Modern'], ['occasion', 'Occasion'],
  ['colour', 'Colour'], ['design', 'Design'], ['search', 'Search'], ['simple', 'Simple'],
]

// [field, label, kind, note]. kind: line | text | list | keywords
export const FIRST_5 = 'The first 5 go to the Flipkart file, which takes no more. The words of the others are used in the description.'
export const FLIPKART = [
  ['title', 'Product title', 'line', 'To copy only: Flipkart writes the title itself, so its file has no title column.'],
  ['shortDescription', 'Short description', 'text', 'To copy only: not in the file.'],
  ['description', 'Detailed description', 'text'],
  ['keyFeatures', 'Five key features', 'list'],
  ['searchKeywords', 'Search keywords', 'keywords', FIRST_5],
  ['confirm', 'Details to confirm before listing', 'list'],
]
export const MEESHO = [
  ['productName', 'Product name', 'line'],
  ['description', 'Product description', 'text'],
  ['highlights', 'Five highlights', 'list', 'To copy only: not in the file.'],
  ['searchKeywords', 'Search keywords', 'keywords', 'To copy only: not in the file.'],
  ['occasions', 'Suitable occasions', 'list', 'To copy only: not in the file.'],
  ['sellingPoints', 'Selling points for customers', 'list', 'To copy only: not in the file.'],
]
export const KEYWORDS = [
  ['primary', 'Primary', 'keywords', 'The main words for this saree.'], ['secondary', 'Secondary', 'keywords', 'Words that support them.'], ['longTail', 'Long-tail', 'keywords', 'Longer searches from buyers who know what they want.'],
  ['phrases', 'Only this product', 'keywords', 'Its colour with its border, pallu or design.'], ['alternatives', 'Other words for it', 'keywords', 'Other spellings and local words.'],
]
export const TIPS = [
  ['sellingPoints', 'Strongest selling points', 'list'], ['highlight', 'Show these first', 'list'], ['attractive', 'What makes it attractive', 'list'],
  ['questions', 'What customers may ask before buying', 'list'], ['extraPhotos', 'Photos worth adding', 'list'],
]
// [field, label, kind, note, marketplace]
export const COLOUR_TEXT = [
  ['keywords', 'Search keywords', 'keywords', FIRST_5, 'Flipkart'],
  ['flipkartLine', 'End of the Flipkart description', 'text', '', 'Flipkart'],
  ['productName', 'Meesho product name', 'line', '', 'Meesho'],
  ['line', 'End of the Meesho description', 'text', '', 'Meesho'],
]
export const MAX_COLOURS = 12

// The languages whose words go into the keywords, typed in English letters. The words are in the backend's localWords.js.
export const LANGUAGES = [
  ['hi', 'Hindi', 'UP, Bihar, MP, Rajasthan and all Hindi areas'], ['gu', 'Gujarati', 'Gujarat'], ['mr', 'Marathi', 'Maharashtra'], ['bn', 'Bengali', 'West Bengal, Tripura'],
  ['te', 'Telugu', 'Andhra Pradesh, Telangana'], ['ta', 'Tamil', 'Tamil Nadu'], ['kn', 'Kannada', 'Karnataka'], ['or', 'Odia', 'Odisha'],
]
export const languageNames = (ids) => LANGUAGES.filter(([id]) => ids.includes(id)).map(([, label]) => label).join(' and ')

/**
 * The chosen languages in the order for one colour. The first two get a place in the 5 keywords of Flipkart's file: Hindi,
 * which most states understand, and one state's language, another one for each colour. The others follow in the longer list.
 */
export function languagesFor(chosen, colourIndex) {
  const states = LANGUAGES.map(([id]) => id).filter((id) => id !== 'hi' && chosen.includes(id))
  const at = states.length ? colourIndex % states.length : 0
  return [...(chosen.includes('hi') ? ['hi'] : []), ...states.slice(at), ...states.slice(0, at)]
}

/** The marketplaces' length limits from your templates: { Meesho: { name, description }, … }, where they have one. */
export function limitsOf(platforms, used, descriptionColumn) {
  const ok = (n) => (Number.isInteger(n) && n >= 20 && n <= 20000 ? n : undefined)
  return Object.fromEntries(platforms.map((m) => [m, {
    name: ok(used[m]?.columns.find((c) => c.rowField === 'productName')?.maxLength), description: ok(descriptionColumn(used[m])?.maxLength),
  }]))
}
