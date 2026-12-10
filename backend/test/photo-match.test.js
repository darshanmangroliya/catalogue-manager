// "Same main photo" for New Catalogue: the same shot (even saved again, resized or slightly cropped) is the same
// photo; another angle, or the same pose in another colour, is not. No database needed.
import './env.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { testImage } from './helpers.js'
import { colourDistance, fingerprintOf, samePhoto } from '../src/services/photoMatch.service.js'

test('photo match: the same shot saved again, resized, cropped a little or a bit brighter is the same photo', async () => {
  const original = await testImage({ colour: 'maroon' })
  const fp = await fingerprintOf(original)
  const copies = {
    'saved again': await sharp(original).jpeg({ quality: 60 }).toBuffer(),
    'made smaller': await sharp(original).resize(500).jpeg().toBuffer(),
    'as PNG': await sharp(original).png().toBuffer(),
    'cropped 3%': await sharp(original).extract({ left: 14, top: 18, width: 872, height: 1164 }).jpeg().toBuffer(),
    'a bit brighter': await sharp(original).linear(1.08, 4).jpeg().toBuffer(),
  }
  for (const [what, buf] of Object.entries(copies)) assert.ok(samePhoto(fp, await fingerprintOf(buf)), what)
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
