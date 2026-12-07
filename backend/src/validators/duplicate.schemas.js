import { z } from './zod.js'
import { LISTING_STATUSES } from './catalogue.schemas.js'
import { MAX_CHECK_ACCOUNTS, MAX_CHECK_CATALOGUES } from '../services/duplicate.service.js'

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid ID')

export const checkSchema = z.object({
  catalogueIds: z
    .array(objectId)
    .min(1, 'Select at least one catalogue')
    .max(MAX_CHECK_CATALOGUES, `Check at most ${MAX_CHECK_CATALOGUES} catalogues at a time`),
  accountIds: z
    .array(objectId)
    .min(1, 'Select at least one seller account')
    .max(MAX_CHECK_ACCOUNTS, `Check at most ${MAX_CHECK_ACCOUNTS} accounts at a time`),
})

export const decisionSchema = z.object({
  catalogueId: objectId,
  accountId: objectId,
  matchKey: z.string().regex(/^(listing|catalogue):[0-9a-f]{24}$/, 'Invalid match'),
  decision: z.enum(['same', 'different'], { message: 'Choose same or different' }),
  note: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(500, 'Note is too long (max 500 characters)').nullable().optional()),
})

// Existing listings you type in or import.
const blankToNull = (v) => (typeof v === 'string' && v.trim() === '' ? null : v)
const optionalText = (label, max) =>
  z.preprocess(blankToNull, z.string().trim().max(max, `${label} is too long (max ${max} characters)`).nullable().optional())

export const listingFields = {
  sellerSku: z.string({ message: 'Seller SKU is required' }).trim().min(1, 'Seller SKU is required').max(100, 'Seller SKU is too long (max 100 characters)'),
  listingId: optionalText('Listing ID', 100),
  marketplaceProductId: optionalText('FSN / product ID', 100),
  title: optionalText('Title', 300),
  status: z.enum(LISTING_STATUSES, { message: `Status must be one of ${LISTING_STATUSES.join(', ')}` }).optional(),
}

export const createListingSchema = z
  .object({ accountId: objectId, catalogueId: z.preprocess(blankToNull, objectId.nullable().optional()), ...listingFields })
  .strict()

export const updateListingSchema = z
  .object({
    sellerSku: listingFields.sellerSku.optional(),
    listingId: listingFields.listingId,
    marketplaceProductId: listingFields.marketplaceProductId,
    title: listingFields.title,
    status: listingFields.status,
  })
  .strict()

export const linkSchema = z.object({ catalogueId: objectId })

export const listingListQuerySchema = z.object({
  account: objectId.optional(),
  catalogue: objectId.optional(),
  q: z.string().trim().max(100).optional(),
  linked: z.enum(['yes', 'no']).optional(),
  source: z.enum(['app', 'imported', 'manual']).optional(),
  status: z.enum(LISTING_STATUSES).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})
