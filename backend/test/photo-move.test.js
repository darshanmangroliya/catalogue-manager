import './env.js'
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { isCloudPhoto } from '../src/services/image.service.js'
import { cloudThumbUrl } from '../src/services/imageHosting.service.js'

const CLOUD = 'https://res.cloudinary.com/demo/image/upload/v1/catalogue-manager/abc.jpg'

// Moving old photos needs a database: uses the in-memory MongoDB like the other tests.
let helpers
before(async () => {
  helpers = await import('./helpers.js')
  await helpers.startTestApp()
})
after(async () => helpers.stopTestApp())

test('hosting: photos:move-to-cloud copies disk photos to Cloudinary links and skips moved ones', async () => {
  const mongoose = (await import('mongoose')).default
  const { default: CatalogueImage } = await import('../src/models/CatalogueImage.js')
  const { movePhotosToCloud } = await import('../src/services/photoMove.service.js')
  const base = { catalogue: new mongoose.Types.ObjectId(), product: new mongoose.Types.ObjectId(), phash: '0'.repeat(16) }
  await CatalogueImage.create([
    { ...base, position: 0, fileName: 'catalogues/1/a.jpg', thumbName: 'catalogues/1/a_thumb.webp', sha256: 'a'.repeat(64) },
    { ...base, position: 1, fileName: 'catalogues/1/gone.jpg', thumbName: 'catalogues/1/gone_thumb.webp', sha256: 'b'.repeat(64) },
    { ...base, position: 2, fileName: CLOUD, thumbName: cloudThumbUrl(CLOUD), sha256: 'c'.repeat(64) },
  ])
  const uploaded = []
  const r = await movePhotosToCloud({
    read: async (name) => {
      if (name.includes('gone')) throw new Error('ENOENT')
      return Buffer.from('jpeg')
    },
    upload: async (_buf, sha) => {
      uploaded.push(sha)
      const url = `https://res.cloudinary.com/demo/image/upload/v1/catalogue-manager/${sha.slice(0, 32)}.jpg`
      return { fileName: url, thumbName: cloudThumbUrl(url) }
    },
  })
  assert.equal(r.moved, 1)
  assert.equal(r.skipped, 1)
  assert.deepEqual(r.missing, ['catalogues/1/gone.jpg'])
  assert.deepEqual(uploaded, ['a'.repeat(64)])
  const moved = await CatalogueImage.findOne({ sha256: 'a'.repeat(64) })
  assert.ok(isCloudPhoto(moved.fileName))
  assert.equal(moved.toPublic().url, moved.fileName)
  assert.match(moved.toPublic().thumbUrl, /c_limit,w_400/)
})
