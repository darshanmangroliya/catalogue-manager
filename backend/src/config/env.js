import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { z } from 'zod'

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
dotenv.config({ path: path.join(backendRoot, '.env'), quiet: true })

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required').default('mongodb://127.0.0.1:27017/catalogue_manager'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  JWT_REMEMBER_EXPIRES_IN: z.string().default('7d'),
  CREDENTIALS_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'CREDENTIALS_KEY must be exactly 64 hex characters (32 bytes)'),
  CLIENT_ORIGIN: z.string().default('http://localhost:3006'),
  // Where product images are saved. Relative paths are inside the backend folder.
  UPLOADS_DIR: z.string().default('uploads'),
  // Largest photo you can upload, in MB. Images are compressed after upload, so they take far less space on disk.
  MAX_IMAGE_MB: z.coerce.number().positive().max(50).default(10),
})

const parsed = schema.safeParse(process.env)

if (!parsed.success) {
  console.error('\nThe backend settings in backend/.env are missing or invalid:')
  for (const issue of parsed.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`)
  console.error('\nRun `npm run setup` from the project root to create backend/.env with safe random values.\n')
  process.exit(1)
}

const env = parsed.data

if (env.NODE_ENV !== 'test' && /^0+$/.test(env.CREDENTIALS_KEY)) {
  console.error('\nCREDENTIALS_KEY in backend/.env is still the placeholder. Run `npm run setup` to generate a real key.\n')
  process.exit(1)
}

export default env
export const paths = {
  backendRoot,
  frontendDist: path.resolve(backendRoot, '..', 'frontend', 'dist'),
  uploads: path.resolve(backendRoot, env.UPLOADS_DIR),
}
