import { z } from './zod.js'

const detail = z.object({
  label: z.string().trim().min(1, 'Give this detail a name').max(80, 'Keep the name under 80 characters'),
  value: z.string().trim().max(2000, 'Keep the value under 2000 characters').default(''),
})

const details = z
  .array(detail)
  .max(100, 'A category can have up to 100 details')
  .default([])
  .refine((list) => new Set(list.map((d) => d.label.toLowerCase())).size === list.length, {
    message: 'Each detail name can be used only once',
  })

export const createSareeCategorySchema = z.object({
  name: z.string().trim().min(1, 'Enter a category name').max(80, 'Keep the name under 80 characters'),
  description: z.string().trim().max(1000, 'Keep the description under 1000 characters').default(''),
  active: z.boolean().default(true),
  details,
})

export const updateSareeCategorySchema = z
  .object({
    name: createSareeCategorySchema.shape.name.optional(),
    description: z.string().trim().max(1000, 'Keep the description under 1000 characters').optional(),
    active: z.boolean().optional(),
    details: details.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' })
