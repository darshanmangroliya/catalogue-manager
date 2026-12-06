// Creates backend/.env from .env.example with fresh random secrets.
// Safe to run again: an existing .env is never overwritten.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const examplePath = path.join(backendRoot, '.env.example')
const envPath = path.join(backendRoot, '.env')

if (fs.existsSync(envPath)) {
  console.log('backend/.env already exists, leaving it unchanged.')
  console.log('Delete it and run `npm run setup` again only if you want new secrets (you would need to re-enter saved credentials).')
  process.exit(0)
}

const content = fs
  .readFileSync(examplePath, 'utf8')
  .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${crypto.randomBytes(48).toString('base64url')}`)
  .replace(/^CREDENTIALS_KEY=.*$/m, `CREDENTIALS_KEY=${crypto.randomBytes(32).toString('hex')}`)

fs.writeFileSync(envPath, content, { encoding: 'utf8', mode: 0o600 })
console.log('Created backend/.env with random JWT_SECRET and CREDENTIALS_KEY.')
console.log('Keep a private backup copy of backend/.env (for example on a USB drive). Do not upload it to GitHub.')
