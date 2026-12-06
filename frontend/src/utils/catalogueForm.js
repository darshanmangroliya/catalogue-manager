// Converts between the catalogue form (strings, as typed) and the API shape (numbers / null).

export const FABRICS = ['Silk', 'Cotton', 'Cotton Silk', 'Tussar Silk', 'Georgette', 'Chiffon', 'Organza', 'Linen', 'Crepe', 'Net', 'Art Silk']
export const PATTERNS = ['Woven Zari', 'Brocade', 'Butta', 'Bandhej', 'Floral Print', 'Striped', 'Embroidered', 'Ikat', 'Ombre', 'Hand Painted', 'Checks', 'Peacock Motif', 'Solid']
export const MAX_IMAGES = 8
export const MAX_MB = 10
export const MIN_READY_IMAGES = 3
export const SKU_RE = /^[A-Z0-9][A-Z0-9-]{1,48}[A-Z0-9]$/

// Suggested marketplace fields. You can add any other field; they're stored as-is until the
// Flipkart and Meesho saree templates are mapped in Phase 5.
export const SUGGESTED_ATTRIBUTES = {
  flipkart: ['Brand', 'Occasion', 'Saree Type', 'Ideal For'],
  meesho: ['Net Quantity', 'Occasion', 'Ornamentation', 'Border'],
}

export const emptyForm = {
  name: '', sku: '', category: 'Sarees', fabric: '', colour: '', hex: '#9333ea', pattern: '', length: '5.5',
  blouseType: 'Unstitched', blouseLength: '0.8', blouseNote: '', description: '', price: '', mrp: '', hsn: '', gst: '5',
  weight: '', l: '', w: '', h: '', notes: '',
  attrs: {
    flipkart: SUGGESTED_ATTRIBUTES.flipkart.map((k) => ({ key: k, value: k === 'Brand' ? 'Generic' : '' })),
    meesho: SUGGESTED_ATTRIBUTES.meesho.map((k) => ({ key: k, value: k === 'Net Quantity' ? '1' : '' })),
  },
}

const str = (v) => (v === null || v === undefined ? '' : String(v))
const numOrNull = (v) => (String(v).trim() === '' ? null : Number(v))
const textOrNull = (v) => (String(v).trim() === '' ? null : String(v).trim())

function attrsToRows(obj = {}, suggested) {
  const rows = Object.entries(obj).map(([key, value]) => ({ key, value: str(value) }))
  for (const k of suggested) if (!rows.some((r) => r.key === k)) rows.push({ key: k, value: '' })
  return rows
}

export function formFromCatalogue(c) {
  const p = c.product
  return {
    name: str(p.name), sku: str(p.sku), category: p.category || 'Sarees', fabric: str(p.fabric), colour: str(p.colour),
    hex: p.colourHex || '#9333ea', pattern: str(p.pattern), length: str(p.sareeLength),
    blouseType: p.blouse?.piece || 'Unstitched', blouseLength: str(p.blouse?.length), blouseNote: str(p.blouse?.details),
    description: str(p.description), price: str(p.price), mrp: str(p.mrp), hsn: str(p.hsn), gst: p.gst == null ? '' : String(p.gst),
    weight: str(p.weight), l: str(p.dimensions?.l), w: str(p.dimensions?.w), h: str(p.dimensions?.h), notes: str(c.notes),
    attrs: {
      flipkart: attrsToRows(c.marketplaceAttributes?.flipkart, SUGGESTED_ATTRIBUTES.flipkart),
      meesho: attrsToRows(c.marketplaceAttributes?.meesho, SUGGESTED_ATTRIBUTES.meesho),
    },
  }
}

const rowsToAttrs = (rows) =>
  Object.fromEntries(rows.filter((r) => r.key.trim() && String(r.value).trim()).map((r) => [r.key.trim(), String(r.value).trim()]))

export function payloadFromForm(f) {
  const noBlouse = f.blouseType === 'Not included'
  return {
    product: {
      name: f.name.trim(), sku: f.sku.trim().toUpperCase(), category: f.category || 'Sarees',
      fabric: textOrNull(f.fabric), colour: textOrNull(f.colour), colourHex: f.hex || null, pattern: textOrNull(f.pattern),
      sareeLength: numOrNull(f.length),
      blouse: { piece: f.blouseType, length: noBlouse ? null : numOrNull(f.blouseLength), details: noBlouse ? null : textOrNull(f.blouseNote) },
      description: textOrNull(f.description), price: numOrNull(f.price), mrp: numOrNull(f.mrp), hsn: textOrNull(f.hsn),
      gst: f.gst === '' ? null : Number(f.gst), weight: numOrNull(f.weight),
      dimensions: { l: numOrNull(f.l), w: numOrNull(f.w), h: numOrNull(f.h) },
    },
    marketplaceAttributes: { flipkart: rowsToAttrs(f.attrs.flipkart), meesho: rowsToAttrs(f.attrs.meesho) },
    notes: textOrNull(f.notes),
  }
}

// API field names → form field names, for showing server errors next to the right input.
const FIELD_MAP = { sareeLength: 'length', colourHex: 'hex', dimensions: 'dims', weight: 'weight' }
export function formErrorsFromApi(fields = {}) {
  const out = {}
  for (const [k, msg] of Object.entries(fields)) {
    let key = k.replace(/^product\./, '')
    if (key.startsWith('dimensions')) key = 'dims'
    else if (key.startsWith('blouse')) key = 'blouse'
    else key = FIELD_MAP[key] || key
    if (!out[key]) out[key] = msg
  }
  return out
}

// Same rules as the server (backend/src/validators/catalogue.schemas.js), checked first for instant feedback.
export function validateForm(form, imageCount, status) {
  const e = {}
  const blank = (k) => !String(form[k]).trim()
  if (blank('name') || form.name.trim().length < 3) e.name = 'Product name is required (at least 3 characters)'
  if (blank('sku')) e.sku = 'Internal SKU is required'
  else if (!SKU_RE.test(form.sku.trim().toUpperCase())) e.sku = '3 to 50 capital letters, numbers and dashes (no dash at the start or end)'
  if (form.hsn && !/^\d{4,8}$/.test(form.hsn.trim())) e.hsn = 'HSN must be 4 to 8 digits'
  if (form.price && form.mrp && Number(form.price) > Number(form.mrp)) e.price = 'Selling price cannot be more than MRP'
  if (status === 'Ready') {
    if (blank('fabric')) e.fabric = 'Select a fabric'
    if (blank('colour')) e.colour = 'Colour is required'
    if (blank('pattern')) e.pattern = 'Select a pattern'
    if (!(Number(form.length) >= 4 && Number(form.length) <= 9)) e.length = 'Length should be between 4 and 9 m'
    if (form.description.trim().length < 30) e.description = 'Write at least 30 characters'
    if (!(Number(form.price) > 0)) e.price = 'Enter a selling price'
    if (!(Number(form.mrp) > 0)) e.mrp = 'Enter the MRP'
    if (Number(form.price) > Number(form.mrp)) e.price = 'Selling price cannot be more than MRP'
    if (!/^\d{4,8}$/.test(form.hsn.trim())) e.hsn = 'HSN must be 4 to 8 digits'
    if (form.gst === '') e.gst = 'Select a GST rate'
    if (!(Number(form.weight) > 0)) e.weight = 'Enter the packed weight'
    if (!(Number(form.l) > 0 && Number(form.w) > 0 && Number(form.h) > 0)) e.dims = 'Enter all three package dimensions'
    if (imageCount < MIN_READY_IMAGES) e.images = `Add at least ${MIN_READY_IMAGES} images (marketplaces usually ask for 3 or more)`
  }
  return e
}
