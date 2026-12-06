import { z } from './zod.js'

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(254))
const newPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters') // bcrypt only uses the first 72 bytes
const name = z.string().trim().min(1, 'Name is required').max(80, 'Name is too long')

export const setupSchema = z.object({ name, email, password: newPassword })

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required').max(200),
  remember: z.boolean().optional().default(false),
})

export const updateProfileSchema = z
  .object({ name: name.optional(), email: email.optional() })
  .refine((v) => v.name !== undefined || v.email !== undefined, { message: 'Nothing to update' })

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword,
  })
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'New password must be different from the current one',
  })
