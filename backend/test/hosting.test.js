import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { copyImageFiles, isCloudPhoto, photoUrl, removeImageFiles } from '../src/services/image.service.js'
import { cloudThumbUrl } from '../src/services/imageHosting.service.js'

const CLOUD = 'https://res.cloudinary.com/demo/image/upload/v1/catalogue-manager/abc.jpg'

test('hosting: stored photo names become the right browser address', () => {
  assert.equal(isCloudPhoto(CLOUD), true)
  assert.equal(isCloudPhoto('catalogues/1/a.jpg'), false)
  assert.equal(photoUrl(CLOUD), CLOUD)
  assert.equal(photoUrl('catalogues/1/a.jpg'), '/api/uploads/catalogues/1/a.jpg')
  assert.equal(cloudThumbUrl(CLOUD), 'https://res.cloudinary.com/demo/image/upload/c_limit,w_400,q_auto,f_auto/v1/catalogue-manager/abc.jpg')
})

test('hosting: Cloudinary photos are shared on copy and never deleted from disk code', async () => {
  const img = { fileName: CLOUD, thumbName: cloudThumbUrl(CLOUD) }
  assert.deepEqual(await copyImageFiles(img, 'x'), img)
  await removeImageFiles(img) // must not try to delete an https link as a file
})

test('hosting: pages may show https photos (Cloudinary, pasted links)', async () => {
  const { createApp } = await import('../src/app.js')
  const res = await request(createApp()).get('/api/health')
  const csp = res.headers['content-security-policy']
  assert.match(csp, /img-src 'self' data: blob: https:/)
  assert.match(csp, /default-src 'self'/)
})
