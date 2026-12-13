// Flipkart listing check on New Catalogue: score, problems by severity, and "Fill empty details".
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { auditDesign, autoFill, suggestDescription, suggestKeywords, suggestOtherDetails, valueReader } from '../src/utils/flipkartAudit.js'
import { flattenDesigns } from '../src/utils/designs.js'
import { platformRows } from '../src/utils/platforms.js'

const template = {
  id: 'fk',
  marketplace: 'Flipkart',
  columns: [
    { header: 'Seller SKU ID', source: 'row', rowField: 'sku' },
    { header: 'Main Image URL', source: 'row', rowField: 'image1' },
    { header: 'Fabric', source: 'category', recommended: true, options: ['Art Silk', 'Cotton'], multi: true },
    { header: 'Type', source: 'category', recommended: true, options: ['Banarasi'] },
    { header: 'Occasion', source: 'category', recommended: true, options: ['Wedding & Festive', 'Party & Festive'], multi: true },
    { header: 'Pattern', source: 'category', recommended: true, options: ['Woven'] },
    { header: 'Border Details', source: 'category', recommended: true, options: ['Zari'] },
    { header: 'Decorative Material', source: 'category', recommended: true, options: ['Zari'] },
    { header: 'Blouse Piece Type', source: 'fixed', fixedValue: 'Unstitched', recommended: true, options: ['Unstitched'] },
    { header: 'Sari Length', source: 'fixed', fixedValue: '5.5m', recommended: true, options: ['5.5m'] },
    { header: 'Color', source: 'row', recommended: true, options: ['Maroon', 'Black'], multi: true },
    { header: 'Description', source: 'row', recommended: true, maxLength: 10000 },
    { header: 'Other Details', source: 'category' },
    { header: 'Search Keywords', source: 'category', recommended: true },
  ],
}
const category = { name: 'Banarasi', presets: [{ template: 'fk', values: { Fabric: 'Art Silk', Type: 'Banarasi', Occasion: 'Wedding & Festive::Party & Festive', Pattern: 'Woven', 'Border Details': 'Zari', 'Decorative Material': 'Zari' } }] }
const photos = ['https://x/1.jpg', 'https://x/2.jpg', 'https://x/3.jpg', 'https://x/4.jpg', 'https://x/5.jpg']
const design = (extra = {}, colours = [{ Color: 'Maroon' }]) => ({ extra, colours: colours.map((c) => ({ sku: `S-${c.Color}`, images: photos, extra: c })) })

test('an empty listing gets Critical and High problems and a low score', () => {
  const a = auditDesign({ template, category, design: { extra: {}, colours: [{ sku: 'A', images: [], extra: {} }] }, price: '749', mrp: '749' })
  const severities = a.issues.map((i) => i.severity)
  assert.equal(severities[0], 'Critical')
  assert.ok(a.issues.some((i) => /no main photo/.test(i.message)))
  assert.ok(a.issues.some((i) => /Description is empty/.test(i.message)))
  assert.ok(a.issues.some((i) => /Search Keywords are empty/.test(i.message)))
  assert.ok(a.issues.some((i) => /Other Details are empty/.test(i.message)))
  assert.ok(a.issues.some((i) => /no discount/.test(i.message)))
  assert.ok(a.score < 60)
  assert.equal(a.grade, 'Poor')
})

test('Fill empty details writes keywords, other details and a description from the details', () => {
  const fill = autoFill({ template, category, design: design() })
  const keywords = fill['Search Keywords'].split('::')
  assert.ok(keywords.length >= 3 && keywords.length <= 5)
  assert.ok(keywords.includes('art silk saree for women'))
  assert.ok(keywords.includes('banarasi saree'))
  assert.ok(keywords.includes('maroon art silk saree'))
  assert.ok(fill['Other Details'].split('::').length >= 3)
  assert.match(fill.Description, /^This maroon art silk Banarasi saree has woven design with zari work\./)
  // Nothing already filled is changed.
  assert.deepEqual(Object.keys(autoFill({ template, category, design: design({ ...fill }) })), [])
})

test('a complete listing scores Good', () => {
  const fill = autoFill({ template, category, design: design() })
  assert.ok(fill.Description.length >= 250, fill.Description)
  const a = auditDesign({ template, category, design: design({ ...fill }), price: '749', mrp: '1299' })
  assert.deepEqual(a.issues.filter((i) => i.severity !== 'Low'), [])
  assert.equal(a.grade, 'Good')
})

test('promotion words, short text and an unreal discount are flagged', () => {
  const a = auditDesign({ template, category, design: design({ Description: 'Free shipping offer on this maroon art silk saree', 'Search Keywords': 'saree', 'Other Details': 'a' }), price: '100', mrp: '1000' })
  const msg = a.issues.map((i) => `${i.severity}: ${i.message}`).join('\n')
  assert.match(msg, /High: Description is short/)
  assert.match(msg, /High: Description has offer or promotion words/)
  assert.match(msg, /Medium: Only 1 search keyword/)
  assert.match(msg, /Medium: Other Details have 1 point/)
  assert.match(msg, /Medium: 90% off/)
})

test('empty specifications are counted', () => {
  const bare = { name: 'Plain', presets: [{ template: 'fk', values: { Fabric: 'Cotton' } }] }
  const a = auditDesign({ template, category: bare, design: design(), price: '500', mrp: '900' })
  assert.ok(a.issues.some((i) => i.severity === 'High' && /^5 details are empty: Type, Occasion, Pattern, Border Details, Decorative Material/.test(i.message)))
})

test('too little known: nothing is suggested', () => {
  const get = valueReader({ template, category: null, design: design({}, [{}]), colour: { extra: {} } })
  assert.equal(suggestKeywords(get), '')
  assert.equal(suggestOtherDetails(get), '')
  assert.equal(suggestDescription(get), '')
})

test('the other colours get their own colour name in the keywords, and empty lines are dropped', () => {
  const d = design({ 'Search Keywords': 'maroon art silk saree::\n::banarasi saree::' }, [{ Color: 'Maroon' }, { Color: 'Black' }])
  const { rows } = flattenDesigns([d])
  assert.equal(rows[1].extra['Search Keywords'].split('::')[0], 'black art silk saree')
  const sent = platformRows([d], 'Flipkart', template)
  assert.equal(sent[0].extra['Search Keywords'], 'maroon art silk saree::banarasi saree')
  assert.equal(sent[1].extra['Search Keywords'], 'black art silk saree::banarasi saree')
})
