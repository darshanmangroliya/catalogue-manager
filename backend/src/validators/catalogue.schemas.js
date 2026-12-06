import { z } from './zod.js'

// Statuses from the brief. Phase 3 lets you move a catalogue between Draft and Ready only;
// the upload statuses (Pending, Processing, Uploaded, ...) are set by the upload engine in Phase 5.
export const CATALOGUE_STATUSES = ['Draft', 'Ready', 'Duplicate', 'Pending', 'Processing', 'Uploaded', 'Failed', 'Rejected']
export const EDITABLE_STATUSES = ['Draft', 'Ready']
// One record per seller account. Same list as above minus Draft/Ready, which only describe the central catalogue.
export const LISTING_STATUSES = ['Duplicate', 'Pending', 'Processing', 'Uploaded', 'Failed', 'Rejected']

export const CATEGORIES = ['Sarees']
export const BLOUSE_TYPES = ['Unstitched', 'Stitched', 'Not included']
export const GST_RATES = [0, 5, 12, 18]
export const MIN_READY_IMAGES = 3
export const MAX_IMAGES = 8

export const SKU_RE = /^[A-Z0-9][A-Z0-9-]{1,48}[A-Z0-9]$/
const HSN_RE = /^\d{4,8}$/
const HEX_RE = /^#[0-9a-fA-F]{6}$/

// Empty strings from forms and CSV cells become null, so "not filled in yet" is always null.
const blankToNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v)
const optional = (schema) => z.preprocess(blankToNull, schema.nullable().optional())

const num = (label, { min = 0, max, int = false } = {}) => {
  let s = z.coerce.number({ message: `${label} must be a number` })
  if (int) s = s.int(`${label} must be a whole number`)
  s = s.min(min, `${label} cannot be less than ${min}`)
  if (max !== undefined) s = s.max(max, `${label} cannot be more than ${max}`)
  return optional(s)
}
const text = (label, max) => optional(z.string().trim().max(max, `${label} is too long (max ${max} characters)`))

export const productFields = {
  name: z
    .string({ message: 'Product name is required' })
    .trim()
    .min(3, 'Product name is required (at least 3 characters)')
    .max(150, 'Product name is too long (max 150 characters)'),
  sku: z
    .string({ message: 'Internal SKU is required' })
    .trim()
    .toUpperCase()
    .min(1, 'Internal SKU is required')
    .regex(SKU_RE, 'SKU: 3 to 50 capital letters, numbers and dashes (no dash at the start or end)'),
  category: optional(z.enum(CATEGORIES, { message: 'Category must be Sarees' })),
  fabric: text('Fabric', 60),
  colour: text('Colour', 60),
  colourHex: optional(z.string().regex(HEX_RE, 'Colour code must look like #9333ea')),
  pattern: text('Pattern', 60),
  sareeLength: num('Saree length', { min: 1, max: 12 }),
  blouse: optional(
    z.object({
      piece: optional(z.enum(BLOUSE_TYPES, { message: 'Blouse piece must be Unstitched, Stitched or Not included' })),
      length: num('Blouse length', { min: 0, max: 3 }),
      details: text('Blouse details', 200),
    }),
  ),
  description: text('Description', 5000),
  price: num('Selling price', { min: 1, max: 10_000_000 }),
  mrp: num('MRP', { min: 1, max: 10_000_000 }),
  hsn: optional(z.string().trim().regex(HSN_RE, 'HSN must be 4 to 8 digits')),
  gst: optional(z.coerce.number().refine((v) => GST_RATES.includes(v), 'GST must be 0, 5, 12 or 18')),
  weight: num('Weight (g)', { min: 1, max: 50_000, int: true }),
  dimensions: optional(
    z.object({
      l: num('Length (cm)', { min: 0.1, max: 500 }),
      w: num('Width (cm)', { min: 0.1, max: 500 }),
      h: num('Height (cm)', { min: 0.1, max: 500 }),
    }),
  ),
}

// Marketplace-specific attributes stay flexible until the Flipkart and Meesho saree templates are mapped:
// a flat object of up to 60 fields whose values are short text, numbers or yes/no.
const attrValue = z.union([z.string().trim().max(500, 'Attribute value is too long'), z.number(), z.boolean(), z.null()])
const attrObject = z
  .record(z.string().trim().min(1).max(60, 'Attribute name is too long'), attrValue)
  .refine((o) => Object.keys(o).length <= 60, 'Too many attributes (max 60)')
export const marketplaceAttributesSchema = z
  .object({ flipkart: attrObject.optional(), meesho: attrObject.optional() })
  .strict()

const priceNotAboveMrp = (d, ctx) => {
  if (d.price != null && d.mrp != null && d.price > d.mrp) {
    ctx.addIssue({ code: 'custom', path: ['price'], message: 'Selling price cannot be more than MRP' })
  }
}

// Product on its own (Products page).
export const createProductSchema = z.object(productFields).strict().superRefine(priceNotAboveMrp)
export const updateProductSchema = z
  .object(Object.fromEntries(Object.entries(productFields).map(([k, s]) => [k, s.optional()])))
  .strict()
  .superRefine(priceNotAboveMrp)

// Catalogue = product details + marketplace attributes + status, saved from one form.
export const createCatalogueSchema = z
  .object({
    product: createProductSchema,
    marketplaceAttributes: marketplaceAttributesSchema.optional(),
    notes: text('Notes', 1000),
    status: z.enum(EDITABLE_STATUSES).default('Draft'),
  })
  .strict()

export const updateCatalogueSchema = z
  .object({
    product: updateProductSchema.optional(),
    marketplaceAttributes: marketplaceAttributesSchema.optional(),
    notes: text('Notes', 1000),
    status: z.enum(EDITABLE_STATUSES).optional(),
  })
  .strict()

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID')
const idList = z.array(objectId).min(1, 'Select at least one').max(500, 'Too many selected (max 500)')

export const bulkCatalogueSchema = z.object({
  action: z.enum(['delete', 'mark-ready', 'mark-draft', 'duplicate'], { message: 'Unknown bulk action' }),
  ids: idList,
})
export const bulkProductSchema = z.object({ action: z.enum(['delete']), ids: idList })

export const imageOrderSchema = z.object({ imageIds: z.array(objectId).min(1).max(MAX_IMAGES) })

const page = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(25),
  q: z.string().trim().max(100).optional(),
}

export const productListQuerySchema = z.object({
  ...page,
  fabric: z.string().trim().max(60).optional(),
  listed: z.enum(['yes', 'no']).optional(),
  sort: z.enum(['newest', 'oldest', 'name', 'price-low', 'price-high']).default('newest'),
})

export const catalogueListQuerySchema = z.object({
  ...page,
  status: z.enum(CATALOGUE_STATUSES).optional(),
  account: objectId.optional(),
  fabric: z.string().trim().max(60).optional(),
  sort: z.enum(['updated', 'newest', 'oldest', 'name']).default('updated'),
})

/**
 * What still blocks a catalogue from being "Ready". Returns { fieldPath: message }; empty means ready.
 * Drafts only need a name and SKU; "Ready" means every field a marketplace upload needs is filled in.
 */
export function readinessProblems(product, imageCount) {
  const p = product || {}
  const e = {}
  const blank = (v) => v == null || (typeof v === 'string' && v.trim() === '')
  if (blank(p.fabric)) e.fabric = 'Select a fabric'
  if (blank(p.colour)) e.colour = 'Colour is required'
  if (blank(p.pattern)) e.pattern = 'Select a pattern'
  if (!(p.sareeLength >= 4 && p.sareeLength <= 9)) e.sareeLength = 'Saree length should be between 4 and 9 m'
  if (!p.description || p.description.trim().length < 30) e.description = 'Write at least 30 characters of description'
  if (!(p.price > 0)) e.price = 'Enter a selling price'
  if (!(p.mrp > 0)) e.mrp = 'Enter the MRP'
  if (p.price > 0 && p.mrp > 0 && p.price > p.mrp) e.price = 'Selling price cannot be more than MRP'
  if (blank(p.hsn)) e.hsn = 'HSN code is required'
  if (p.gst == null) e.gst = 'Select a GST rate'
  if (!(p.weight > 0)) e.weight = 'Enter the packed weight'
  const d = p.dimensions || {}
  if (!(d.l > 0 && d.w > 0 && d.h > 0)) e.dimensions = 'Enter all three package dimensions'
  if (imageCount < MIN_READY_IMAGES) e.images = `Add at least ${MIN_READY_IMAGES} images (marketplaces ask for 3 or more)`
  return e
}
