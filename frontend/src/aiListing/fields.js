// The names shown for everything the AI finds and writes. The backend's list is src/aiListing/schemas.js.
export const ROLES = [['front', 'Front view'], ['back', 'Back view'], ['border', 'Border'], ['pallu', 'Pallu'], ['blouse', 'Blouse piece'], ['other', 'Other']]
export const MAX_PHOTOS = 8

export const ATTRIBUTES = [
  ['baseColour', 'Base colour'], ['secondaryColours', 'Other colours'], ['print', 'Print and design'], ['border', 'Border'], ['pallu', 'Pallu'],
  ['style', 'Overall style'], ['occasions', 'Suitable occasions'], ['appeal', 'Customer appeal'], ['fabricLook', 'Look of the fabric'], ['decoration', 'Decorative elements'], ['blouse', 'Blouse piece'],
]
export const MAX_NOTES = 1000
// Never filled from a photo, because a photo can't prove them. The AI takes them from your own description only.
export const OWN_ATTRIBUTES = [
  ['fabric', 'Fabric', 'e.g. Art silk'], ['work', 'Work', 'e.g. Zari weaving, machine embroidery'], ['facts', 'Other facts', 'e.g. 5.5 m saree with 0.8 m unstitched blouse piece'],
]

export const TITLES = [
  ['best', 'Best overall'], ['seo', 'SEO'], ['premium', 'Premium'], ['traditional', 'Traditional'], ['modern', 'Modern'], ['occasion', 'Occasion'],
  ['colour', 'Colour'], ['design', 'Design'], ['search', 'Search'], ['simple', 'Simple'],
]

// [field, label, kind, note]. kind: line | text | list
export const FLIPKART = [
  ['title', 'Product title', 'line', 'To copy only: Flipkart writes the title itself, so its file has no title column.'],
  ['shortDescription', 'Short description', 'text', 'To copy only: not in the file.'],
  ['description', 'Detailed description', 'text'],
  ['keyFeatures', 'Five key features', 'list'],
  ['searchKeywords', 'Search keywords', 'list', 'The first 5 go to the Flipkart file, if your template has the column.'],
  ['confirm', 'Details to confirm before listing', 'list'],
]
export const MEESHO = [
  ['productName', 'Product name', 'line'],
  ['description', 'Product description', 'text'],
  ['highlights', 'Five highlights', 'list', 'To copy only: not in the file.'],
  ['searchKeywords', 'Search keywords', 'list', 'To copy only: not in the file.'],
  ['occasions', 'Suitable occasions', 'list', 'To copy only: not in the file.'],
  ['sellingPoints', 'Selling points for customers', 'list', 'To copy only: not in the file.'],
]
export const KEYWORDS = [['primary', 'Primary', 'list'], ['secondary', 'Secondary', 'list'], ['longTail', 'Long-tail', 'list']]
export const TIPS = [
  ['sellingPoints', 'Strongest selling points', 'list'], ['highlight', 'Show these first', 'list'], ['attractive', 'What makes it attractive', 'list'],
  ['questions', 'What customers may ask before buying', 'list'], ['extraPhotos', 'Photos worth adding', 'list'],
]
export const ALL_SECTIONS = ['titles', 'flipkart', 'meesho', 'keywords', 'tips']
