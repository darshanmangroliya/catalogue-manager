// Reading a marketplace template and writing sarees into it. No database needed.
import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseTemplate } from '../src/services/templateImport.service.js'
import { buildFile, checkRows, evaluateFormula } from '../src/services/catalogueBuilder.service.js'
import { openWorkbook, readSheet } from '../src/services/xlsx.service.js'
import { meeshoTemplate, accountValues, categoryValues, saree } from './fixtures/meeshoTemplate.js'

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
  assert.equal(col(t, 'HSN ID').fixedValue, '5407')
  assert.equal(col(t, 'Net Weight (gms)').fixedValue, '495')
  assert.equal(col(t, 'Manufacturer Name').source, 'account')
  assert.equal(col(t, 'Saree Fabric').source, 'category')
  assert.deepEqual(col(t, 'Saree Fabric').options, ['Jacquard', 'Cotton'])
  assert.equal(col(t, 'Color').source, 'row')
  assert.equal(col(t, 'Blouse Color').source, 'row')
  assert.deepEqual([col(t, 'Included Components').source, col(t, 'Included Components').fixedValue, col(t, 'Included Components').hidden], ['fixed', 'Saree with Blouse Piece', true])
  assert.ok(!t.columns.some((c) => c.header === 'v2'))
})

test('rejects files that are not templates', async () => {
  await assert.rejects(parseTemplate(Buffer.from('hello')), { code: 'NOT_XLSX' })
})

test('lists missing and not-allowed values per saree', async () => {
  const t = await parseTemplate(await meeshoTemplate())
  col(t, 'Inventory').fixedValue = '10'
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
})

test('writes sarees into the template and keeps everything else', async () => {
  const file = await meeshoTemplate()
  const t = await parseTemplate(file)
  col(t, 'Inventory').fixedValue = '10'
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

test('escapes special characters and refuses more rows than the template holds', async () => {
  const file = await meeshoTemplate()
  const t = await parseTemplate(file)
  const out = await buildFile(t, file, { accountValues, categoryValues }, [{ ...saree(1), productName: 'Silk <Saree> & "Blouse"' }])
  const { rows } = await readSheet(await openWorkbook(out), 'Sarees-Fill this')
  assert.equal(rows.get(5).get('D').value, 'Silk <Saree> & "Blouse"')
  await assert.rejects(buildFile(t, file, {}, Array.from({ length: 9 }, (_, i) => saree(i))), /at most 8 sarees/)
})
