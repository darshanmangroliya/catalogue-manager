import { z } from '../validators/zod.js'

export const searchListingsSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']).nullish().default(null),
  pageId: z.string().max(5000).nullish().default(null),
})

// SKUs are sent back exactly as Flipkart gave them, so they are not trimmed.
export const listingDetailsSchema = z.object({
  skus: z.array(z.string().min(1).max(200)).min(1).max(20),
})

export const allowChangesSchema = z.object({ allowed: z.boolean() })

const rupees = z.number().int('Use whole rupees').min(1, 'A price must be 1 or more').max(1000000, 'This price is too high').optional()
const newValues = {
  sku: z.string().min(1).max(200),
  mrp: rupees,
  sellingPrice: rupees,
  stock: z.number().int('Use a whole number').min(0, "Stock can't be below 0").max(100000, 'This stock is too high').optional(),
}
const changeItems = (item) =>
  z
    .array(item.refine((i) => [i.mrp, i.sellingPrice, i.stock].some((v) => v !== undefined), 'Type a new price or stock'))
    .min(1)
    .max(20, 'Change up to 20 listings at a time')
    .refine((items) => new Set(items.map((i) => i.sku)).size === items.length, 'A SKU is in the list twice')

export const reviewChangesSchema = z.object({ items: changeItems(z.object(newValues)) })

// `reviewed` is what Flipkart showed at the review. A listing that no longer has these values is skipped.
const reviewed = z.object({ mrp: z.number().nullable(), sellingPrice: z.number().nullable(), stock: z.number().nullable() })
export const sendChangesSchema = z.object({ batch: z.uuid(), items: changeItems(z.object({ ...newValues, reviewed })) })

export const listChangesSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})
