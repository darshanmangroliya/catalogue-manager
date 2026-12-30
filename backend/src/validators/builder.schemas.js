import { z } from './zod.js'
import { SOURCES } from '../services/templateImport.service.js'

const objectId = z.string().regex(/^[0-9a-f]{24}$/i, 'Choose one from the list')
const values = z.record(z.string().max(200), z.string().trim().max(5000, 'Keep each value under 5000 characters'))

export const updateTemplateSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name').max(120).optional(),
  columns: z
    .array(
      z.object({
        header: z.string().min(1),
        source: z.enum(SOURCES).optional(),
        fixedValue: z.string().trim().max(5000).optional(),
        hidden: z.boolean().optional(),
      }),
    )
    .max(500)
    .optional(),
})

export const valuesSchema = z.object({ values })

const money = (label) =>
  z.coerce.number({ message: `Enter the ${label}` }).positive(`${label} must be more than 0`).max(10000000, `${label} is too large`)

export const builderRowSchema = z.object({
  sku: z.string().trim().min(1, 'Enter the SKU').max(100, 'Keep the SKU under 100 characters'),
  // Meesho needs a product name (the template marks it compulsory); Flipkart makes its own title.
  productName: z.string().trim().max(300, 'Keep the name under 300 characters').default(''),
  price: money('Selling price'),
  mrp: money('MRP'),
  images: z.array(z.string().trim().url('Each image must be a web link').max(1000)).max(10).default([]),
  extra: values.default({}),
  // Colours of one saree design share this (the first colour's SKU). Flipkart's Group ID gets it.
  group: z.string().trim().max(100, 'Keep the design code under 100 characters').default(''),
  // How the screen names this saree in messages, e.g. "design 2, colour 3". Not saved.
  where: z.string().trim().max(80).optional(),
})

// SKUs that another account already has, confirmed by the seller to be the same saree.
const sameSareeSchema = z.array(z.string().trim().max(200)).max(500).optional()

export const builderSchema = z.object({
  templateId: objectId,
  accountId: objectId,
  categoryId: objectId,
  rows: z.array(builderRowSchema).min(1, 'Add at least one saree').max(500, 'At most 500 sarees at a time'),
  sameSaree: sameSareeSchema,
})

const skusSchema = z.array(z.string().trim().max(200)).max(500, 'At most 500 SKUs at a time')
export const skuCheckSchema = z.object({ skus: skusSchema, accountIds: z.array(objectId).max(20) })

const accountIdsSchema = z
  .array(objectId)
  .min(1, 'Choose at least one seller account')
  .max(10)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'Each account can be chosen only once' })
const rowsSchema = z.array(builderRowSchema).min(1, 'Add at least one saree').max(500, 'At most 500 sarees at a time')

// Several accounts of one platform, one shared list of sarees (the same SKU goes to every chosen account).
export const builderAllSchema = z.object({
  templateId: objectId,
  categoryId: objectId,
  accountIds: accountIdsSchema,
  rows: rowsSchema,
  sameSaree: sameSareeSchema,
})

// Meesho and Flipkart together: one group per platform, each with its template, accounts and its own rows
// (the same sarees in the same order, with that platform's prices and fields).
export const builderMultiSchema = z
  .object({
    categoryId: objectId,
    groups: z
      .array(
        z.object({
          templateId: objectId,
          accountIds: accountIdsSchema,
          rows: rowsSchema,
        }),
      )
      .min(1, 'Choose at least one seller account')
      .max(2, 'Choose at most one Meesho and one Flipkart template'),
    // Save even though some photo listings' main photos look close to others (warnings).
    acceptWarnings: z.boolean().optional(),
    sameSaree: sameSareeSchema,
  })
  .refine((b) => new Set(b.groups.map((g) => g.templateId)).size === b.groups.length, { message: 'Choose one template per platform', path: ['groups'] })
  .refine((b) => b.groups.every((g) => g.rows.length === b.groups[0].rows.length), { message: 'Every platform needs the same sarees', path: ['groups'] })

export const cloudinarySchema = z.object({
  cloudName: z.string().trim().min(1, 'Enter the Cloud name').max(100).regex(/^[a-z0-9_-]+$/i, 'The Cloud name has only letters, numbers, - and _'),
  apiKey: z.string().trim().min(1, 'Enter the API Key').max(100),
  apiSecret: z.string().trim().min(1, 'Enter the API Secret').max(200),
})

// Flipkart rate card for the bank settlement estimate (rupees and percents).
const rupees = z.coerce.number({ message: 'Enter a number' }).min(0, 'Cannot be below 0').max(100000, 'Too large')
const percent = z.coerce.number({ message: 'Enter a number' }).min(0, 'Cannot be below 0').max(100, 'At most 100')
const zones = z.object({ local: rupees, zonal: rupees, national: rupees })
export const flipkartFeesSchema = z.object({
  commissionPct: percent,
  fixedFee: z
    .array(z.object({ upTo: rupees.nullable(), fee: rupees }))
    .min(1, 'Add at least one price slab')
    .max(20),
  collectionPct: percent,
  shipping: z.object({ first: zones, extra: zones }),
  weightKg: z.coerce.number({ message: 'Enter a number' }).positive('Must be more than 0').max(100),
  gstOnFeesPct: percent,
  productGstPct: percent,
  tcsPct: percent,
  tdsPct: percent,
})

// Words Meesho refuses in the name and description, each with what its file gets instead.
export const meeshoWordsSchema = z.object({
  words: z
    .array(
      z.object({
        word: z.string().trim().min(1, 'Enter the word').max(60, 'Keep it under 60 characters'),
        instead: z.string().trim().max(60, 'Keep it under 60 characters').default(''),
      }),
    )
    .max(200, 'At most 200 words'),
})

// Titles of listings that sell well, added by the seller for "Best seller style" on New Catalogue.
export const bestSellerTitlesSchema = z.object({
  titles: z.array(z.string().trim().min(1, 'Paste the title').max(300, 'Keep it under 300 characters')).max(20, 'At most 20 titles'),
})

// Fixing one saree of a made file after QC refused it (the SKU itself can't change: it names the listing).
export const fixRowSchema = builderRowSchema.pick({ sku: true, productName: true, price: true, mrp: true, images: true, extra: true })
  .refine((r) => r.price <= r.mrp, { message: 'The selling price must not be more than the MRP', path: ['price'] })
