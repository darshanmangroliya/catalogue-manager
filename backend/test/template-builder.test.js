// Reading a marketplace template and writing sarees into it. No database needed.
import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTemplate } from '../src/services/templateImport.service.js'
import { buildFile, checkRows, evaluateFormula } from '../src/services/catalogueBuilder.service.js'
import { openWorkbook, readSheet } from '../src/services/xlsx.service.js'
import { meeshoTemplate, meeshoOnceValues, accountValues, categoryValues, saree } from './fixtures/meeshoTemplate.js'
import { flipkartTemplate, flipkartAccountValues, flipkartCategoryValues, flipkartSaree } from './fixtures/flipkartTemplate.js'

const col = (t, header) => t.columns.find((c) => c.header === header)

test('reads a Meesho template: fields, required, dropdowns and where values come from', async () => {
  const t = await parseTemplate(await meeshoTemplate())
  assert.equal(t.marketplace, 'Meesho')
  assert.equal(t.name, 'Sarees Template')
  assert.equal(t.sheetName, 'Sarees-Fill this')
  assert.equal(t.firstDataRow, 5)
  assert.equal(t.lastDataRow, 12)
  assert.equal(col(t, 'ERROR STATUS').source, 'system')
  assert.deepEqual([col(t, 'Product Name').source, col(t, 'Product Name').rowField, col(t, 'Product Name').required], ['row', 'productName', true])
  assert.equal(col(t, 'SKU ID').rowField, 'sku')
  assert.equal(col(t, 'Product ID / Style ID').rowField, 'sku')
  assert.equal(col(t, 'Image 2').required, false)
  assert.equal(col(t, 'Wrong/Defective Returns Price').source, 'row')
  assert.equal(col(t, 'Wrong/Defective Returns Price').rowField, null)
  assert.ok(col(t, 'Wrong/Defective Returns Price').formula)
  assert.equal(col(t, 'Importer Name').source, 'formula')
  assert.deepEqual([col(t, 'GST %').source, col(t, 'GST %').fixedValue], ['fixed', '5'])
  // HSN and net weight depend on the fabric: set per category, with the old value as the default.
  assert.deepEqual([col(t, 'HSN ID').source, col(t, 'HSN ID').fixedValue], ['category', '5407'])
  assert.deepEqual([col(t, 'Net Weight (gms)').source, col(t, 'Net Weight (gms)').fixedValue], ['category', '495'])
  assert.equal(col(t, 'Manufacturer Name').source, 'account')
  assert.equal(col(t, 'Saree Fabric').source, 'category')
  assert.deepEqual(col(t, 'Saree Fabric').options, ['Jacquard', 'Cotton'])
  assert.equal(col(t, 'Color').source, 'row')
  assert.equal(col(t, 'Blouse Color').source, 'row')
  // Transparency, Blouse Length Size and Saree Length Size: asked once, with Meesho's own choices.
  assert.deepEqual([col(t, 'Transparency').source, col(t, 'Transparency').required, col(t, 'Transparency').options], ['fixed', true, ['No', 'Yes']])
  assert.deepEqual([col(t, 'Blouse Length Size').source, col(t, 'Blouse Length Size').options], ['fixed', ['0.8', '1']])
  assert.deepEqual([col(t, 'Saree Length Size').source, col(t, 'Saree Length Size').options], ['fixed', ['5.5', '6.3']])
  assert.deepEqual([col(t, 'Included Components').source, col(t, 'Included Components').fixedValue, col(t, 'Included Components').hidden], ['fixed', 'Saree with Blouse Piece', true])
  assert.ok(!t.columns.some((c) => c.header === 'v2'))
})

test('rejects files that are not templates', async () => {
  await assert.rejects(parseTemplate(Buffer.from('hello')), { code: 'NOT_XLSX' })
})

test('lists missing and not-allowed values per saree', async () => {
  const t = await parseTemplate(await meeshoTemplate())
  for (const [h, v] of Object.entries(meeshoOnceValues)) col(t, h).fixedValue = v
  const ok = checkRows(t, { accountValues, categoryValues }, [saree(1)])
  assert.deepEqual(ok, [])
  const bad = checkRows(t, { accountValues: {}, categoryValues }, [saree(1, { Color: 'Purple' }), { ...saree(2), images: [], price: 3000 }])
  const msg = bad.map((p) => `${p.row}:${p.field}`)
  const r = checkRows(t, { accountValues, categoryValues }, [saree(1, { 'Wrong/Defective Returns Price': '900' }), saree(2, { 'Wrong/Defective Returns Price': 'abc' })])
  assert.deepEqual(r.map((p) => `${p.row}:${p.field}`), ['0:Wrong/Defective Returns Price', '1:Wrong/Defective Returns Price'])
  assert.ok(msg.includes('0:Manufacturer Name'))
  assert.ok(msg.includes('0:Color'))
  assert.ok(msg.includes('1:Image 1 (Front)'))
  assert.ok(msg.includes('1:price'))
  assert.ok(!msg.includes('0:Brand Name'), 'optional fields may stay empty')
})

test('works out the template formulas', () => {
  const v = new Map([['F', 809], ['M', 'India']])
  assert.equal(evaluateFormula('IF(F7>28,F7-28,"")', v), 781)
  assert.equal(evaluateFormula('IF(F7>28,F7-28,"")', new Map([['F', 20]])), '')
  assert.equal(evaluateFormula('IF(M7="India","Not Required","")', v), 'Not Required')
  assert.equal(evaluateFormula('SUM(A1:A3)', v), undefined)
  // Meesho's newer template: "Wrong/Defective Return Discount" = 30% of the Meesho price, at most ₹28.
  const discount = 'IF(INT(MIN(F7*30/100,28))=0,"",INT(MIN(F7*30/100,28)))'
  assert.equal(evaluateFormula(discount, new Map([['F', 625]])), 28)
  assert.equal(evaluateFormula(`=${discount}`, new Map([['F', 625]])), 28)
  assert.equal(evaluateFormula(discount, new Map([['F', 50]])), 15)
  assert.equal(evaluateFormula(discount, new Map([['F', 3]])), '')
  assert.equal(evaluateFormula(discount, new Map()), '')
  assert.equal(evaluateFormula('ROUND(F7*1.05,0)', v), 849)
  assert.equal(evaluateFormula('IF(M7<>"India",1,2)', v), 2)
  assert.equal(evaluateFormula('F7+M7', v), undefined) // text can't be added
  assert.equal(evaluateFormula('FOO(F7)', v), undefined)
})

test('writes sarees into the template and keeps everything else', async () => {
  const file = await meeshoTemplate()
  const t = await parseTemplate(file)
  for (const [h, v] of Object.entries(meeshoOnceValues)) col(t, h).fixedValue = v
  const out = await buildFile(t, file, { accountValues, categoryValues }, [saree(1), saree(2, { Color: 'Red', 'Blouse Color': 'Red', 'Wrong/Defective Returns Price': '750' })])

  const wb = await openWorkbook(out)
  assert.deepEqual(wb.sheets.map((s) => s.name), ['Sarees-Fill this', 'Validation Sheet'])
  const { rows } = await readSheet(wb, 'Sarees-Fill this')
  const r5 = rows.get(5)
  const val = (r, c) => r.get(c)?.value
  assert.equal(val(r5, 'D'), 'Royal Peacock Saree 1')
  assert.equal(val(r5, 'F'), '809')
  assert.equal(val(r5, 'G'), '781') // formula answer is stored
  assert.equal(r5.get('G').formula, 'IF(F5>28,F5-28,"")')
  assert.equal(val(r5, 'H'), '1999')
  assert.equal(val(r5, 'I'), '5')
  assert.equal(val(r5, 'J'), '5407')
  assert.equal(val(r5, 'K'), '495')
  assert.equal(val(r5, 'M'), 'India')
  assert.equal(val(r5, 'N'), 'Trend Weaves')
  assert.equal(val(r5, 'T'), 'Not Required')
  assert.equal(val(r5, 'W'), 'Running Blouse')
  assert.equal(val(r5, 'Y'), 'Blue')
  assert.equal(val(r5, 'AA'), 'Saree with Blouse Piece') // hidden field still filled
  assert.equal(val(r5, 'AI'), 'https://res.cloudinary.com/demo/image/upload/catalogue-manager/photo1.jpg')
  assert.equal(val(r5, 'AM'), 'NEW MORLO - BLUE 001')
  assert.equal(val(r5, 'AN'), 'NEW MORLO - BLUE 001')
  assert.equal(val(r5, 'B'), undefined)
  assert.equal(val(rows.get(6), 'AR'), 'Red')
  // A typed returns price replaces the formula for that saree; empty uses the formula (809 - 28 above).
  assert.equal(val(rows.get(6), 'G'), '750')
  assert.equal(rows.get(6).get('G').formula, null)
  // Untouched rows keep their formulas and no values.
  assert.equal(rows.get(7).get('G').formula, 'IF(F7>28,F7-28,"")')
  assert.equal(val(rows.get(7), 'D'), undefined)
  // Header rows and dropdowns are unchanged.
  assert.equal(val(rows.get(2), 'D'), '* Compulsory Field')
  const xml = await wb.zip.file('xl/worksheets/sheet1.xml').async('string')
  assert.match(xml, /<dataValidation type="list" sqref="Y5:Y12">/)
  assert.match(await wb.zip.file('xl/workbook.xml').async('string'), /fullCalcOnLoad="1"/)
})

test("Meesho's newer template: the Wrong/Defective Return Discount is typed for every saree, never worked out", async () => {
  const file = await meeshoTemplate({ returnDiscount: true })
  const t = await parseTemplate(file)
  const h = 'Wrong/Defective Return Discount(₹)'
  const g = col(t, h)
  assert.equal(g.source, 'row') // typed per saree
  assert.ok(g.formula)
  for (const [k, v] of Object.entries(meeshoOnceValues)) col(t, k).fixedValue = v
  const sources = { accountValues, categoryValues }
  // Left empty: Save stops and says where to type it.
  const empty = checkRows(t, sources, [{ ...saree(1), price: 625 }])
  assert.ok(empty.some((p) => p.field === h && p.message.startsWith(`Type the ${h}`)), JSON.stringify(empty))
  assert.ok(checkRows(t, sources, [saree(1, { [h]: '900' })]).some((p) => p.field === h && /not be more than the selling price/.test(p.message)))
  assert.ok(!checkRows(t, sources, [{ ...saree(1, { [h]: '22' }), price: 625 }]).some((p) => p.field === h))
  // Typed: the file carries exactly that number, not the template's formula.
  const out = await buildFile(t, file, sources, [{ ...saree(1, { [h]: '22' }), price: 625 }, saree(2, { [h]: '28' })])
  const { rows } = await readSheet(await openWorkbook(out), 'Sarees-Fill this')
  assert.equal(rows.get(5).get('G').value, '22')
  assert.equal(rows.get(5).get('G').formula, null)
  assert.equal(rows.get(6).get('G').value, '28')
})

test('escapes special characters and refuses more rows than the template holds', async () => {
  const file = await meeshoTemplate()
  const t = await parseTemplate(file)
  const out = await buildFile(t, file, { accountValues, categoryValues }, [{ ...saree(1), productName: 'Silk <Saree> & "Blouse"' }])
  const { rows } = await readSheet(await openWorkbook(out), 'Sarees-Fill this')
  assert.equal(rows.get(5).get('D').value, 'Silk <Saree> & "Blouse"')
  await assert.rejects(buildFile(t, file, {}, Array.from({ length: 9 }, (_, i) => saree(i))), /at most 8 sarees/)
})

// ---- Flipkart ----


const flipkartReady = async () => {
  const file = await flipkartTemplate()
  const t = await parseTemplate(file)
  for (const [h, v] of [['Stock', '5'], ['Weight (KG)', '0.6'], ['Sari Length', '5.5 m'], ['Sari Purity', 'Pure'], ['Blouse Piece Type', 'Unstitched']]) col(t, h).fixedValue = v
  return { file, t, sources: { accountValues: flipkartAccountValues, categoryValues: flipkartCategoryValues } }
}

test('reads a Flipkart template: mandatory colours, dropdowns, several-value fields and where values come from', async () => {
  const t = await parseTemplate(await flipkartTemplate())
  assert.equal(t.marketplace, 'Flipkart')
  assert.equal(t.sheetName, 'sari')
  assert.equal(t.name, 'Sari Template')
  assert.deepEqual([t.headerRow, t.firstDataRow, t.lastDataRow], [1, 5, 20])
  assert.equal(col(t, 'Flipkart Serial Number').source, 'system') // grey
  assert.equal(col(t, 'Product Data Status').source, 'system') // filled after QC
  assert.deepEqual([col(t, 'Seller SKU ID').rowField, col(t, 'Seller SKU ID').required, col(t, 'Seller SKU ID').maxLength], ['sku', true, 64])
  assert.deepEqual(col(t, 'Seller SKU ID').options, []) // its odd "Individual FSN" list is ignored
  assert.equal(col(t, 'Style Code').rowField, 'sku')
  assert.deepEqual([col(t, 'MRP (INR)').rowField, col(t, 'MRP (INR)').kind], ['mrp', 'integer'])
  assert.equal(col(t, 'Your selling price (INR)').rowField, 'price')
  assert.deepEqual([col(t, 'Listing Status').fixedValue, col(t, 'Listing Status').options], ['Active', ['Active', 'Inactive']])
  assert.equal(col(t, 'Stock').required, true) // purple, made required
  assert.deepEqual([col(t, 'HSN').source, col(t, 'HSN').fixedValue, col(t, 'HSN').kind], ['category', '5407', 'text'])
  assert.deepEqual(col(t, 'Country Of Origin').options, ['India', 'Nepal']) // named range
  assert.equal(col(t, 'Country Of Origin').fixedValue, 'India')
  assert.equal(col(t, 'Brand').source, 'account')
  assert.equal(col(t, 'Manufacturer Details').source, 'account')
  assert.deepEqual([col(t, 'Occasion').source, col(t, 'Occasion').multi, col(t, 'Occasion').options], ['category', true, ['Casual', 'Festive', 'Wedding']])
  assert.equal(col(t, 'Fabric').maxValues, 2)
  assert.deepEqual(col(t, 'Type').options, ['Banarasi', 'Jamdani'])
  assert.deepEqual([col(t, 'Color').source, col(t, 'Color').multi], ['row', true])
  assert.equal(col(t, 'Brand Color').required, false) // filled from Color when left empty
  assert.equal(col(t, 'Main Image URL').rowField, 'image1')
  assert.deepEqual([col(t, 'Other Image URL 1').rowField, col(t, 'Other Image URL 1').required], ['image2', false])
  // Two "Weight" columns: the parcel, and the saree alone (the global 495 g).
  assert.equal(col(t, 'Weight (KG)').fixedValue, '')
  assert.deepEqual([col(t, 'Product Weight (kg)').col, col(t, 'Product Weight (kg)').source, col(t, 'Product Weight (kg)').fixedValue], ['BU', 'category', '0.495'])
  assert.ok(!t.columns.some((c) => c.rowField === 'productName')) // Flipkart writes its own title
  // Pure, Blend or Art depends on the fabric, so it is set per saree category.
  assert.deepEqual([col(t, 'Sari Purity').source, col(t, 'Sari Purity').options], ['category', ['Pure', 'Blend', 'Art']])
  assert.deepEqual([col(t, 'Blouse Piece Type').source, col(t, 'Blouse Piece Type').options], ['fixed', ['Unstitched', 'Stitched', 'Running']])
  // Saree and blouse sizes are asked once, on "Same for every listing", with Flipkart's own choices.
  assert.deepEqual([col(t, 'Sari Length').source, col(t, 'Sari Length').required, col(t, 'Sari Length').options], ['fixed', true, ['5.5 m', '6.3 m', '6.5 m']])
  assert.deepEqual([col(t, 'Blouse Piece Length').source, col(t, 'Blouse Piece Length').required, col(t, 'Blouse Piece Length').options], ['fixed', false, ['0.8 m', '1 m', '1.2 m']])
})

test('an old .xls file gets a clear "save it as .xlsx" message', async () => {
  const xls = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.alloc(100)])
  await assert.rejects(parseTemplate(xls), (err) => err.code === 'NOT_XLSX' && /Save As/.test(err.message))
})

test('checks Flipkart rows: several values, whole-number prices, value limits', async () => {
  const { t, sources } = await flipkartReady()
  assert.deepEqual(checkRows(t, sources, [flipkartSaree(1)]), [])
  const bad = checkRows(t, { ...sources, categoryValues: { ...flipkartCategoryValues, Fabric: 'Jacquard::Cotton::Silk Blend', Occasion: 'Festive::Party' } }, [
    { ...flipkartSaree(2), price: 1299.5, extra: { Color: 'Blue::Bluish' } },
    { ...flipkartSaree(3), sku: 'X'.repeat(65) },
  ])
  const msgs = bad.map((p) => `${p.row}:${p.message}`)
  assert.ok(msgs.some((m) => m.startsWith('0:') && /selling price.*whole number/i.test(m)))
  assert.ok(msgs.some((m) => /“Bluish” is not an allowed Color/.test(m)))
  assert.ok(msgs.some((m) => /“Party” is not an allowed Occasion/.test(m)))
  assert.ok(msgs.some((m) => /Fabric takes at most 2 values/.test(m)))
  assert.ok(msgs.some((m) => m.startsWith('1:') && /Seller SKU ID can be at most 64/.test(m)))
})

test('writes a Flipkart file: text stays text, numbers are numbers, other sheets untouched', async () => {
  const { file, t, sources } = await flipkartReady()
  const out = await buildFile(t, file, sources, [flipkartSaree(1), flipkartSaree(2, { 'Brand Color': 'Royal Blue' })])
  const wb = await openWorkbook(out)
  const { rows } = await readSheet(wb, 'sari')
  const r5 = rows.get(5)
  const v = (r, c) => r.get(c)?.value
  assert.equal(v(r5, 'G'), 'TS-JAQ-001')
  assert.equal(v(r5, 'AU'), 'TS-JAQ-001')
  assert.equal(v(r5, 'L'), '2999')
  assert.equal(v(r5, 'M'), '1299')
  assert.equal(v(r5, 'K'), 'Active')
  assert.equal(v(r5, 'Q'), '5')
  assert.equal(v(r5, 'Z'), '5407')
  assert.equal(v(r5, 'AI'), 'Festive::Wedding')
  assert.equal(v(r5, 'AV'), 'Blue::Gold')
  assert.equal(v(r5, 'AW'), 'Blue::Gold') // Brand Color falls back to Color
  assert.equal(v(rows.get(6), 'AW'), 'Royal Blue')
  assert.equal(v(r5, 'AZ'), 'https://res.cloudinary.com/demo/image/upload/catalogue-manager/fk1b.jpg')
  assert.equal(v(r5, 'BU'), '0.495')
  assert.equal(v(r5, 'AN'), '5.5 m') // Sari Length, same on every listing
  assert.deepEqual([v(r5, 'AP'), v(r5, 'AQ')], ['Pure', 'Unstitched']) // Sari Purity, Blouse Piece Type
  assert.equal(r5.get('A'), undefined) // Flipkart's own column left empty
  const xml = await wb.zip.file('xl/worksheets/sheet3.xml').async('string')
  assert.match(xml, /<c r="Z5"[^>]*t="inlineStr"/) // HSN written as text
  assert.match(xml, /<c r="M5"[^>]*><v>1299<\/v>/) // price as a number
  assert.match(xml, /dataValidation type="list" sqref="K5:K20"/) // dropdowns kept
  const version = await readSheet(wb, 'template_version')
  assert.equal(version.rows.get(1).get('CW').value, 'TEMPTEST')
})

test('Flipkart Express: Procurement SLA is in hours, 1 or 2', async () => {
  const { t, sources } = await flipkartReady()
  t.columns.push(
    { col: 'O', header: 'Procurement type', source: 'fixed', fixedValue: 'express', options: ['instock', 'express'], required: true },
    { col: 'P', header: 'Procurement SLA (DAY)', source: 'fixed', fixedValue: '3', options: [], required: true, kind: 'integer' },
  )
  const msgs = checkRows(t, sources, [flipkartSaree(1)]).map((p) => p.message)
  assert.ok(msgs.some((m) => /Express, Procurement SLA is in hours/.test(m)))
  col(t, 'Procurement SLA (DAY)').fixedValue = '1'
  assert.deepEqual(checkRows(t, sources, [flipkartSaree(1)]), [])
  col(t, 'Procurement type').fixedValue = 'instock'
  col(t, 'Procurement SLA (DAY)').fixedValue = '3'
  assert.deepEqual(checkRows(t, sources, [flipkartSaree(1)]), [])
})

test('Flipkart Brand is required: nothing is written in its place', async () => {
  const { file, t, sources } = await flipkartReady()
  assert.equal(col(t, 'Brand').required, true)
  const noBrand = { ...sources, accountValues: { ...flipkartAccountValues, Brand: '' } }
  const problems = checkRows(t, noBrand, [flipkartSaree(1)])
  assert.deepEqual(problems.map((p) => [p.field, p.source]), [['Brand', 'account']])
  // Templates saved when Brand was optional still ask for it.
  const old = { ...t, columns: t.columns.map((c) => (c.header === 'Brand' ? { ...c, required: false } : c)) }
  assert.equal(checkRows(old, noBrand, [flipkartSaree(1)]).length, 1)
  const branded = await readSheet(await openWorkbook(await buildFile(t, file, sources, [flipkartSaree(1)])), 'sari')
  assert.equal(branded.rows.get(5).get('AH').value, 'Trendsphere')
})

// ---- Colours of one saree design ----

test('Flipkart: colours of one design share the Group ID, each keeps its own SKU and Style Code', async () => {
  const { file, t, sources } = await flipkartReady()
  assert.deepEqual([col(t, 'Group ID').source, col(t, 'Group ID').hidden, col(t, 'Group ID').options], ['fixed', true, []])
  const blue = { ...flipkartSaree(1), group: 'TS-JAQ-001' }
  const red = { ...flipkartSaree(2, { Color: 'Red' }), group: 'TS-JAQ-001' }
  const other = flipkartSaree(3) // a design with one colour: no Group ID
  assert.deepEqual(checkRows(t, sources, [blue, red, other]), [])
  const { rows } = await readSheet(await openWorkbook(await buildFile(t, file, sources, [blue, red, other])), 'sari')
  const v = (r, c) => rows.get(r).get(c)?.value
  assert.deepEqual([v(5, 'H'), v(6, 'H'), v(7, 'H')], ['TS-JAQ-001', 'TS-JAQ-001', undefined])
  assert.deepEqual([v(5, 'G'), v(6, 'G')], ['TS-JAQ-001', 'TS-JAQ-002'])
  assert.deepEqual([v(5, 'AU'), v(6, 'AU')], ['TS-JAQ-001', 'TS-JAQ-002']) // Style Code changes per colour
  // A template saved before this fix still has a list on Group ID: the design code is allowed anyway.
  col(t, 'Group ID').options = ['Group 1', 'Group 2']
  assert.deepEqual(checkRows(t, sources, [{ ...flipkartSaree(4), sku: 'DOT SQUARE - NAVY BLUE 001', group: 'DOT SQUARE - NAVY BLUE 001' }]), [])
  assert.deepEqual([v(5, 'AV'), v(6, 'AV')], ['Blue::Gold', 'Red'])
})

test('Meesho: colours of one design go in the same file (one catalog), each its own product', async () => {
  const file = await meeshoTemplate()
  const t = await parseTemplate(file)
  for (const [h, v] of Object.entries(meeshoOnceValues)) col(t, h).fixedValue = v
  const sources = { accountValues, categoryValues }
  const blue = { ...saree(1, { 'Blouse Color': 'Blue' }), group: saree(1).sku }
  const red = { ...saree(2, { Color: 'Red', 'Blouse Color': 'Red' }), productName: saree(1).productName, group: saree(1).sku }
  assert.deepEqual(checkRows(t, sources, [blue, red]), [])
  const { rows } = await readSheet(await openWorkbook(await buildFile(t, file, sources, [blue, red])), 'Sarees-Fill this')
  const v = (r, c) => rows.get(r).get(c)?.value
  assert.deepEqual([v(5, 'AM'), v(6, 'AM')], [blue.sku, red.sku]) // Product ID / Style ID: one per colour
  assert.deepEqual([v(5, 'Y'), v(6, 'Y'), v(5, 'AR'), v(6, 'AR')], ['Blue', 'Red', 'Blue', 'Red'])
  assert.equal(v(5, 'D'), v(6, 'D')) // same product name
})

test('a saree row takes an optional design code and screen label', async () => {
  const { builderRowSchema } = await import('../src/validators/builder.schemas.js')
  const plain = builderRowSchema.parse(saree(1))
  assert.equal(plain.group, '')
  const r = builderRowSchema.parse({ ...saree(1), group: ' D-1 ', where: 'design 1, colour 2' })
  assert.deepEqual([r.group, r.where], ['D-1', 'design 1, colour 2'])
})

test('the description is typed per saree; one saved on the category is used when it is left empty', async () => {
  const file = await meeshoTemplate()
  const t = await parseTemplate(file)
  assert.equal(col(t, 'Product Description').source, 'row')
  for (const [h, v] of Object.entries(meeshoOnceValues)) col(t, h).fixedValue = v
  const sources = { accountValues, categoryValues: { ...categoryValues, 'Product Description': 'Old category text' } }
  const navy = saree(1, { 'Product Description': 'Navy Blue saree with pink blouse' })
  const red = saree(2, { 'Product Description': 'Red saree with black blouse' })
  const none = saree(3)
  const { rows } = await readSheet(await openWorkbook(await buildFile(t, file, sources, [navy, red, none])), 'Sarees-Fill this')
  assert.deepEqual([5, 6, 7].map((r) => rows.get(r).get('AQ')?.value), ['Navy Blue saree with pink blouse', 'Red saree with black blouse', 'Old category text'])
})

test('an account\'s own copy of a Flipkart template keeps its own column places and the shared settings', async () => {
  const { effectiveTemplate } = await import('../src/controllers/catalogueBuilder.controller.js')
  const { file, t, sources } = await flipkartReady()
  // The copy has Brand in another column and a setting the shared template doesn't (the copy's own default).
  const layout = { sheetName: t.sheetName, headerRow: t.headerRow, firstDataRow: t.firstDataRow, lastDataRow: t.lastDataRow,
    columns: t.columns.map((c) => (c.header === 'Brand' ? { ...c, col: 'CZ', source: 'category' } : c)) }
  const eff = effectiveTemplate(t, { layout })
  assert.equal(col(eff, 'Brand').col, 'CZ')
  assert.equal(col(eff, 'Brand').source, 'account') // from the shared template
  assert.equal(effectiveTemplate(t, null), t)
  const { rows } = await readSheet(await openWorkbook(await buildFile(eff, file, sources, [flipkartSaree(1)])), 'sari')
  assert.equal(rows.get(5).get('CZ').value, 'Trendsphere')
})

test('HSN, net weight and Sari Purity: the category\'s own value, else the template default', async () => {
  const { valuesFor } = await import('../src/services/catalogueBuilder.service.js')
  const t = await parseTemplate(await meeshoTemplate())
  const row = saree(1)
  const plain = valuesFor(t, { accountValues, categoryValues }, row)
  assert.deepEqual([plain.get('HSN ID'), plain.get('Net Weight (gms)')], ['5407', '495'])
  const cotton = valuesFor(t, { accountValues, categoryValues: { ...categoryValues, 'HSN ID': '006117', 'Net Weight (gms)': '600' } }, row)
  assert.deepEqual([cotton.get('HSN ID'), cotton.get('Net Weight (gms)')], ['006117', '600'])

  const fk = await parseTemplate(await flipkartTemplate())
  col(fk, 'Sari Purity').fixedValue = '' // a fresh upload has no default: each category must say Pure, Blend or Art
  const missing = checkRows(fk, { accountValues: flipkartAccountValues, categoryValues: flipkartCategoryValues }, [flipkartSaree(1)])
  assert.ok(missing.some((p) => p.field === 'Sari Purity' && /fill it in category details/.test(p.message)))
  const art = valuesFor(fk, { accountValues: flipkartAccountValues, categoryValues: { ...flipkartCategoryValues, 'Sari Purity': 'Art' } }, flipkartSaree(1))
  assert.equal(art.get('Sari Purity'), 'Art')
})

test('recommended fields: optional dropdowns and the description, not codes, brand or importer', async () => {
  const { isRecommended } = await import('../src/services/templateImport.service.js')
  const t = await parseTemplate(await meeshoTemplate())
  const rec = (h) => isRecommended('Meesho', col(t, h))
  assert.equal(rec('Product Description'), true)
  assert.equal(rec('Blouse Color'), true) // optional dropdown
  assert.equal(rec('Saree Fabric'), false) // required already
  assert.equal(rec('Brand Name'), false)
  assert.equal(rec('Image 2'), false)
  assert.equal(rec('Wrong/Defective Returns Price'), false)
  assert.equal(rec('ERROR STATUS'), false)
  const fk = await parseTemplate(await flipkartTemplate())
  assert.equal(isRecommended('Flipkart', col(fk, 'Occasion')), !col(fk, 'Occasion').required)
  assert.equal(isRecommended('Flipkart', col(fk, 'Brand Color')), false) // filled from Color
})
