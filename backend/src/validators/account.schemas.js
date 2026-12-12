import { z } from './zod.js'

export const MARKETPLACES = ['Flipkart', 'Meesho']
export const ACCOUNT_STATUSES = ['active', 'inactive']
// csv_only: uploads use the marketplace's Excel/CSV templates (default; no API needed)
// connected: an official API integration is set up and verified (later phases)
// error: the last check or upload for this account failed
// not_configured: account added but not ready to use yet
export const CONNECTION_STATES = ['csv_only', 'connected', 'error', 'not_configured']

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/
const PINCODE = /^\d{6}$/
const PHONE = /^[+\d][\d\s-]{6,19}$/

const optionalText = (max, re, message) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((v) => v === '' || !re || re.test(v), { message })
    .optional()

const base = {
  storeName: z.string().trim().min(1, 'Store name is required').max(100, 'Store name is too long'),
  sellerId: z
    .string()
    .trim()
    .min(1, 'Seller ID is required')
    .max(60, 'Seller ID is too long')
    .regex(/^[A-Za-z0-9._-]+$/, 'Seller ID can only contain letters, numbers, dot, dash and underscore'),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254)),
  phone: optionalText(20, PHONE, 'Enter a valid phone number'),
  gstin: z
    .string()
    .trim()
    .toUpperCase()
    .refine((v) => v === '' || GSTIN.test(v), { message: 'GSTIN format looks wrong (15 characters)' })
    .optional(),
  pickupPincode: optionalText(6, PINCODE, 'Pincode must be 6 digits'),
  notes: z.string().trim().max(1000, 'Notes are too long (max 1000 characters)').optional(),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  meeshoPhotoListings: z.boolean().optional(),
}

export const createAccountSchema = z.object({
  marketplace: z.enum(MARKETPLACES, { message: 'Choose Flipkart or Meesho' }),
  ...base,
})

// Marketplace can't change after creation; everything else is optional on update.
export const updateAccountSchema = z
  .object({
    storeName: base.storeName.optional(),
    sellerId: base.sellerId.optional(),
    email: base.email.optional(),
    phone: base.phone,
    gstin: base.gstin,
    pickupPincode: base.pickupPincode,
    notes: base.notes,
    status: base.status,
    meeshoPhotoListings: base.meeshoPhotoListings,
  })
  .strict()

export const statusSchema = z.object({ status: z.enum(ACCOUNT_STATUSES) })

export const credentialsSchema = z.object({
  clientId: z.string().trim().min(1, 'Client / Application ID is required').max(200),
  clientSecret: z.string().trim().min(1, 'Client secret is required').max(500),
})

export const listQuerySchema = z.object({
  marketplace: z.enum(MARKETPLACES).optional(),
  status: z.enum(ACCOUNT_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
})
