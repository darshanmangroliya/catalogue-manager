import './env.js'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'
import { copyDatabase } from '../src/services/dbCopy.service.js'

let mongo, source, target

before(async () => {
  mongo = await MongoMemoryServer.create()
  source = await mongoose.createConnection(mongo.getUri(), { dbName: 'local_copy' }).asPromise()
  target = await mongoose.createConnection(mongo.getUri(), { dbName: 'atlas_copy' }).asPromise()
})

after(async () => {
  await source?.close()
  await target?.close()
  await mongo?.stop()
})

test('copies every document with its _id, plus indexes and empty collections', async () => {
  const users = source.db.collection('users')
  await users.insertOne({ email: 'owner@example.com', name: 'Owner' })
  await users.createIndex({ email: 1 }, { unique: true })
  const cats = source.db.collection('catalogues')
  await cats.insertMany(Array.from({ length: 1203 }, (_, i) => ({ code: `CAT-${i}`, createdAt: new Date(2026, 0, 1 + (i % 28)) })))
  await source.db.createCollection('counters')

  const copied = await copyDatabase(source.db, target.db)
  assert.deepEqual(copied, { catalogues: 1203, counters: 0, users: 1 })

  const srcUser = await users.findOne()
  const dstUser = await target.db.collection('users').findOne()
  assert.deepEqual(dstUser, srcUser)
  assert.ok(dstUser.createdAt === undefined || dstUser.createdAt instanceof Date)
  const firstCat = await target.db.collection('catalogues').findOne({ code: 'CAT-5' })
  assert.ok(firstCat.createdAt instanceof Date)

  const idx = await target.db.collection('users').indexes()
  assert.ok(idx.some((i) => i.name === 'email_1' && i.unique))
  const names = (await target.db.listCollections().toArray()).map((c) => c.name)
  assert.ok(names.includes('counters'))
})

test('refuses to copy into a database that already has data', async () => {
  await assert.rejects(copyDatabase(source.db, target.db), (err) => err.code === 'TARGET_NOT_EMPTY')
  assert.equal(await target.db.collection('users').countDocuments(), 1)
})
