import { test } from 'node:test'
import assert from 'node:assert/strict'
import { changedPart, nothingToFix, openItems, splitSarees, toPlan, wordsLeft } from '../src/utils/qcFix.js'

const ask = { row: 6, kind: 'ask', details: { Description: 'Care: wash' }, asks: [{ header: 'Description', value: 'Care: wash', mustChange: true, avoid: ['Care'] }] }
const answer = (values, more = {}) => ({ values, confirmed: false, skip: false, ...more })

test('an answer counts only when it changes the value and drops the refused word', () => {
  assert.deepEqual(openItems(ask), ['Description'])
  assert.deepEqual(openItems(ask, answer({ Description: 'care: cold wash' })), ['Description'])
  assert.deepEqual(openItems(ask, answer({ Description: 'Cold wash' })), [])
})

test('only whole refused words count', () => {
  assert.deepEqual(openItems(ask, answer({ Description: 'Wash carefully' })), [])
  assert.deepEqual(wordsLeft('Take CARE.', ['Care']), ['Care'])
})

test('a value corrected in the file already can stay, once ticked', () => {
  const s = { row: 9, kind: 'ask', details: { 'Length (CM)': '38' }, asks: [{ header: 'Length (CM)', value: '38', mustChange: true, mayKeep: true }] }
  assert.deepEqual(openItems(s), ['Length (CM)'])
  assert.deepEqual(openItems(s, answer({}, { confirmed: true })), [])
  assert.deepEqual(openItems(ask, answer({}, { confirmed: true })), ['Description'])
})

test('an unknown reason needs a tick or a correction', () => {
  const s = { row: 7, kind: 'confirm', asks: [], confirm: 'Sorted', details: { Stock: '5' } }
  assert.deepEqual(openItems(s), ['confirm'])
  assert.deepEqual(openItems(s, answer({ Stock: '5' })), ['confirm'])
  assert.deepEqual(openItems(s, answer({ Stock: '6' })), [])
  assert.deepEqual(openItems(s, answer({}, { confirmed: true })), [])
})

test('duplicates are never sent, whatever was typed', () => {
  const dup = { row: 5, kind: 'duplicate', asks: [] }
  const ready = { row: 8, kind: 'ready', asks: [] }
  const groups = splitSarees([dup, ask, ready], { 5: answer({ Color: 'Red' }, { confirmed: true }), 8: answer({}) })
  assert.deepEqual([groups.duplicates, groups.waiting, groups.send].map((g) => g.map((s) => s.row)), [[5], [6], [8]])
  assert.deepEqual(splitSarees([ready], { 8: answer({}, { skip: true }) }).skipped, [ready])
  assert.deepEqual(toPlan([ready]), [{ row: 8, values: {}, confirmed: false }])
})

test('a file with nothing to fix says so, and only then', () => {
  const dup = { row: 5, kind: 'duplicate', asks: [] }
  const file = (sarees, waiting = 0) => ({ sarees, counts: { waiting } })
  assert.match(nothingToFix(file([dup, dup])).title, /all 2 refused sarees are already listed/)
  assert.match(nothingToFix(file([dup])).title, /the refused saree is already listed/)
  assert.equal(nothingToFix(file([])).title, 'Nothing to fix')
  assert.equal(nothingToFix(file([], 3)).title, 'Nothing to fix yet')
  assert.equal(nothingToFix(file([dup, ask])), null)
})

test('a long text shows only the part that changes', () => {
  const text = (w) => `${'Soft saree with a border. '.repeat(8)}${w}: cold water wash only. ${'Pair it with jewellery. '.repeat(8)}`
  const { from, to } = changedPart(text('Care'), text('Washing'))
  assert.match(from, /^….*Care: cold.*…$/)
  assert.match(to, /^….*Washing: cold.*…$/)
  assert.ok(to.length < 90)
  assert.deepEqual(changedPart('', '38'), { from: '', to: '38' })
})
