// Test setup: an in-memory MongoDB (mongodb-memory-server) and test secrets, so tests never touch
// your real database. The first run downloads a MongoDB binary (~100 MB) into the npm cache.
import { MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'

process.env.NODE_ENV = 'test'
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234'
process.env.CREDENTIALS_KEY = 'a'.repeat(64)

let mongo

export async function startTestApp() {
  mongo = await MongoMemoryServer.create()
  await mongoose.connect(mongo.getUri())
  const { createApp } = await import('../src/app.js')
  return createApp()
}

export async function stopTestApp() {
  await mongoose.disconnect()
  await mongo?.stop()
}

export async function clearDB() {
  const { collections } = mongoose.connection
  await Promise.all(Object.values(collections).map((c) => c.deleteMany({})))
}

export const owner = { name: 'Store Owner', email: 'owner@example.com', password: 'sup3r-secret' }
