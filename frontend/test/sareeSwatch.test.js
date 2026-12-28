import { test } from 'node:test'
import assert from 'node:assert/strict'
import { colourSwatch, sareeColourName, sareeSwatch, swatchIsLight } from '../src/utils/sareeSwatch.js'

test('colour names from the platform lists get a dye', () => {
  assert.equal(sareeSwatch('Maroon'), '#6e1a26')
  assert.equal(sareeSwatch('navy  blue'), '#1c2a5c')
  assert.equal(sareeSwatch('Rani Pink'), '#d6206f')
  assert.equal(sareeSwatch('Multicolor'), 'multi')
  assert.equal(sareeSwatch('Red, Gold'), '#c0262d')
  assert.equal(sareeSwatch('Dark Maroon & Gold'), '#6e1a26')
})

test('an unknown or empty name gets no swatch', () => {
  assert.equal(sareeSwatch(''), null)
  assert.equal(sareeSwatch(undefined), null)
  assert.equal(sareeSwatch('Sunset'), null)
})

test('the saree colour is read from the colour fields, not the blouse colour', () => {
  assert.equal(sareeColourName({ 'Blouse Color': 'Gold', Color: 'Maroon' }), 'Maroon')
  assert.equal(sareeColourName({ '@Flipkart/Color': 'Red', 'Blouse Color': 'Gold' }), '')
  assert.equal(sareeColourName({}), '')
})

test('light dyes take dark text', () => {
  assert.equal(swatchIsLight(sareeSwatch('Cream')), true)
  assert.equal(swatchIsLight(sareeSwatch('Maroon')), false)
})

test('the real shade: Brand Color on Flipkart, Color itself when Flipkart gets its nearest colour', () => {
  assert.equal(sareeColourName({ Color: 'Green', 'Brand Color': 'Rama' }), 'Rama')
  assert.equal(sareeColourName({ Color: 'Rama', '@Flipkart/Color': 'Green', 'Brand Color': 'Sea Rama' }), 'Rama')
  assert.equal(sareeColourName({ Color: 'Green', 'Brand Color': '' }), 'Green')
  assert.equal(colourSwatch({ Color: 'Green', 'Brand Color': 'Firozi' }), sareeSwatch('Green')) // a shade without a known dye
})
