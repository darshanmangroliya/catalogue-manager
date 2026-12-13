// "Same main photo" for New Catalogue: the same shot (even saved again, resized or slightly cropped) is the same
// photo; another angle, or the same pose in another colour, is not. No database needed.
import './env.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { modelPhoto, testImage } from './helpers.js'
import { colourDistance, fingerprintOf, samePhoto, tonesDistance } from '../src/services/photoMatch.service.js'

test('photo match: the same shot saved again, resized, cropped a little or a bit brighter is the same photo', async () => {
  const original = await testImage({ colour: 'maroon' })
  const fp = await fingerprintOf(original)
  const copies = {
    'saved again': await sharp(original).jpeg({ quality: 60 }).toBuffer(),
    'made smaller': await sharp(original).resize(500).jpeg().toBuffer(),
    'as PNG': await sharp(original).png().toBuffer(),
    'cropped 3%': await sharp(original).extract({ left: 14, top: 18, width: 872, height: 1164 }).jpeg().toBuffer(),
    'cropped 5%': await sharp(original).extract({ left: 22, top: 30, width: 855, height: 1140 }).jpeg().toBuffer(),
    'as WebP': await sharp(original).webp({ quality: 60 }).toBuffer(),
  }
  for (const [what, buf] of Object.entries(copies)) assert.ok(samePhoto(fp, await fingerprintOf(buf)), what)

  // A model photo, the same shot made a bit brighter or cropped (nothing in it is already at full brightness,
  // where brightening can't go any further and changes the colour).
  for (const saree of ['#1c2547', '#18181a', '#b01020']) {
    const shot = await modelPhoto({ saree })
    const print = await fingerprintOf(shot)
    const edits = {
      'a bit brighter': await sharp(shot).linear(1.08, 4).jpeg().toBuffer(),
      '10% brighter': await sharp(shot).modulate({ brightness: 1.1 }).jpeg().toBuffer(),
      'saved again small': await sharp(shot).resize(400).jpeg({ quality: 60 }).toBuffer(),
      'cropped 3%': await sharp(shot).extract({ left: 14, top: 18, width: 872, height: 1164 }).jpeg().toBuffer(),
    }
    for (const [what, buf] of Object.entries(edits)) assert.ok(samePhoto(print, await fingerprintOf(buf)), `${saree} ${what}`)
  }
})

test('photo match: colours of one design on the same model and pose are NOT the same photo, even two dark colours', async () => {
  // Navy blue and black (both dark) used to pass as the same photo. Also a smaller model in the frame.
  const pairs = [
    ['navy blue', '#1c2547', 'black', '#18181a'],
    ['dark navy', '#151a2c', 'black', '#141416'],
    ['bottle green', '#142a1c', 'black', '#151515'],
    ['maroon', '#5a1a1a', 'brown', '#4a2a1a'],
    ['red', '#b01020', 'maroon', '#801018'],
    ['white', '#f6f6f6', 'cream', '#f3ecd8'],
  ]
  for (const scale of [1, 0.5]) {
    for (const [a, ca, b, cb] of pairs) {
      const x = await fingerprintOf(await modelPhoto({ saree: ca, scale }))
      const y = await fingerprintOf(await modelPhoto({ saree: cb, scale }))
      assert.equal(samePhoto(x, y), false, `${a} vs ${b} (scale ${scale})`)
      assert.ok(tonesDistance(x.tones, y.tones) > 1, `${a} vs ${b} (scale ${scale})`)
    }
  }
})

test('photo match: a fingerprint saved before the colour lists existed still works (older check)', async () => {
  const fp = await fingerprintOf(await testImage({ colour: 'maroon' }))
  const old = { phash: fp.phash, colour: fp.colour }
  assert.ok(samePhoto(old, fp))
  assert.equal(samePhoto(old, await fingerprintOf(await testImage({ colour: 'teal' }))), false)
  assert.equal(tonesDistance('', fp.tones), Infinity)
})

test('photo match: another angle, a mirrored photo or the same pose in another colour is NOT the same photo', async () => {
  const fp = await fingerprintOf(await testImage({ colour: 'maroon' }))
  const others = {
    'other angle': await testImage({ colour: 'maroon', shape: 1 }),
    'another shot': await testImage({ colour: 'maroon', shape: 2 }),
    'same pose, pink': await testImage({ colour: 'deeppink' }),
    'same pose, teal': await testImage({ colour: 'teal' }),
    'same pose, darker red': await testImage({ colour: '#5a0000' }),
    mirrored: await sharp(await testImage({ colour: 'maroon' })).flop().jpeg().toBuffer(),
  }
  for (const [what, buf] of Object.entries(others)) assert.equal(samePhoto(fp, await fingerprintOf(buf)), false, what)
  assert.equal(samePhoto(fp, null), false)
})

test('photo match: colour distance ignores an overall brightness change but not one coloured area', () => {
  const grey = Buffer.alloc(48, 100).toString('hex')
  const lighter = Buffer.alloc(48, 120).toString('hex')
  const oneSquare = Buffer.alloc(48, 100)
  oneSquare[30] = 200
  assert.equal(colourDistance(grey, lighter), 0)
  assert.ok(colourDistance(grey, oneSquare.toString('hex')) > 90)
})
