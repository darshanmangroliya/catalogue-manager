import { z } from '../validators/zod.js'

export const searchListingsSchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE']).nullish().default(null),
  pageId: z.string().max(5000).nullish().default(null),
})

// SKUs are sent back exactly as Flipkart gave them, so they are not trimmed.
export const listingDetailsSchema = z.object({
  skus: z.array(z.string().min(1).max(200)).min(1).max(20),
})
