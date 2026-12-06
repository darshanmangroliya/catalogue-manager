import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { processImage, perceptualHash, hammingDistance } from '../src/services/image.service.js'
import { testImage } from './helpers.js'

test('images: resizes, compresses to JPEG, makes a thumbnail and hashes', async () => {
  const big = await testImage({ width: 3000, height: 4000, format: 'png' })
  const out = await processImage(big, 'big.png')
  assert.equal(out.width, 1500)
  assert.equal(out.height, 2000)
  assert.equal((await sharp(out.full).metadata()).format, 'jpeg')
  const thumb = await sharp(out.thumb).metadata()
  assert.equal(thumb.format, 'webp')
  assert.equal(thumb.width, 400)
  assert.match(out.sha256, /^[0-9a-f]{64}$/)
  assert.match(out.phash, /^[0-9a-f]{16}$/)
  assert.ok(out.size < out.originalSize)
})

test('images: small photos are not enlarged and keep their size', async () => {
  const out = await processImage(await testImage({ width: 600, height: 800 }), 'a.jpg')
  assert.equal(out.width, 600)
  assert.equal(out.height, 800)
})

test('images: EXIF rotation is applied before the size check and resize', async () => {
  // 1200 × 800 stored sideways (orientation 6) is really 800 × 1200 portrait.
  const sideways = await sharp(await testImage({ width: 1200, height: 800 })).withMetadata({ orientation: 6 }).jpeg().toBuffer()
  const out = await processImage(sideways, 'phone.jpg')
  assert.equal(out.width, 800)
  assert.equal(out.height, 1200)
  assert.equal((await sharp(out.full).metadata()).orientation, undefined) // metadata removed
})

test('images: rejects non-images, wrong formats and small photos', async () => {
  await assert.rejects(processImage(Buffer.from('not an image'), 'x.jpg'), /not a readable image/)
  const gif = await sharp(await testImage()).gif().toBuffer()
  await assert.rejects(processImage(gif, 'x.gif'), /only JPG, PNG or WEBP/)
  await assert.rejects(processImage(await testImage({ width: 400, height: 900 }), 'small.jpg'), /too small \(400 × 900 px\)/)
})

test('images: perceptual hash matches resized copies and separates different photos', async () => {
  const original = await testImage({ colour: 'maroon', width: 1200, height: 1600 })
  const smaller = await sharp(original).resize(700).jpeg({ quality: 55 }).toBuffer()
  const brighter = await sharp(original).modulate({ brightness: 1.08 }).toBuffer()
  const different = await testImage({ colour: 'white', width: 1200, height: 1600, shape: 1 })

  const [h1, h2, h3, h4] = await Promise.all([original, smaller, brighter, different].map(perceptualHash))
  assert.ok(hammingDistance(h1, h2) <= 6, `resized copy distance ${hammingDistance(h1, h2)}`)
  assert.ok(hammingDistance(h1, h3) <= 6, `brighter copy distance ${hammingDistance(h1, h3)}`)
  assert.ok(hammingDistance(h1, h4) >= 16, `different photo distance ${hammingDistance(h1, h4)}`)
})

test('images: hamming distance counts differing bits', () => {
  assert.equal(hammingDistance('0000000000000000', '0000000000000000'), 0)
  assert.equal(hammingDistance('0000000000000000', 'ffffffffffffffff'), 64)
  assert.equal(hammingDistance('00000000000000ff', '000000000000000f'), 4)
})
