// Test settings. Imported first by every test so the app reads these instead of backend/.env.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234'
process.env.CREDENTIALS_KEY = 'a'.repeat(64)
// Images written by tests go to a temporary folder, never to backend/uploads.
process.env.UPLOADS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-test-uploads-'))
