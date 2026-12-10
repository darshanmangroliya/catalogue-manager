import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'
import { z } from 'zod'

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const envFile = path.join(backendRoot, '.env')
// backend/.env wins over variables already set in the terminal (for example an old MONGODB_URI in a shell
// profile), so what `npm run setup:shared` saves is what the app uses. Tests keep their own settings.
const shellEnv = { ...process.env }
const loaded = dotenv.config({ path: envFile, quiet: true, override: process.env.NODE_ENV !== 'test' })
const overridden = Object.keys(loaded.parsed || {}).filter(
  (k) => shellEnv[k] !== undefined && shellEnv[k] !== loaded.parsed[k] && process.env.NODE_ENV !== 'test',
)
if (overridden.length) {
  console.warn(`Note: ignoring ${overridden.join(', ')} set in this terminal; using the value(s) in backend/.env.`)
}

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
  // Where photos from the older Create Catalogue form are kept: "disk" (the uploads folder, the default on your
  // own computer) or "cloudinary" (your free Cloudinary account). Online hosts wipe their disk on every restart,
  // so the hosted copy (render.yaml) uses "cloudinary".
  PHOTO_STORAGE: z.enum(['disk', 'cloudinary']).default('disk'),
  // Number of proxies in front of the app. Online hosts like Render put one in front, so the real visitor IP is
  // used for the sign-in limit. Leave at 0 on your own computer.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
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
export const envFilePath = envFile
export const envFileFound = !loaded.error

export const paths = {
  backendRoot,
  frontendDist: path.resolve(backendRoot, '..', 'frontend', 'dist'),
  uploads: path.resolve(backendRoot, env.UPLOADS_DIR),
}
