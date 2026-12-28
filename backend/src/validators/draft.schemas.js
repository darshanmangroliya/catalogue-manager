import { z } from './zod.js'

export const MAX_DRAFT_BYTES = 512 * 1024
export const MAX_DRAFTS = 50

const PLATFORM = z.enum(['Meesho', 'Flipkart'])
const TYPE = z.enum(['new', 'existing', ''])

// The wizard's state is the browser's own shape (designs, colours …); it is stored as it is, size-limited.
export const draftSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name for the draft').max(120, 'Keep the name under 120 characters'),
  state: z.record(z.string(), z.unknown()).refine((s) => JSON.stringify(s).length <= MAX_DRAFT_BYTES, 'This draft is too large to save. Remove a few designs and try again.'),
  summary: z.object({
    step: z.number().int().min(0).max(10).default(0),
    platforms: z.array(PLATFORM).max(2).default([]),
    types: z.object({ Meesho: TYPE.optional(), Flipkart: TYPE.optional() }).default({}),
    accountIds: z.array(z.string().max(40)).max(20).default([]),
    sarees: z.number().int().min(0).max(10000).default(0),
  }).default({}),
})
