import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { isOldExcel, xlsToXlsx } from '../src/services/xlsConvert.service.js'
import { openWorkbook, readSheet } from '../src/services/xlsx.service.js'

const XLSX = createRequire(import.meta.url)('xlsx')

// A small Excel 97-2003 file like Flipkart's: a product sheet and hidden sheets. (SheetJS can't write named
// ranges, colours or dropdowns into .xls; those were checked by hand against a real Flipkart template.)
function oldExcelFile() {
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Seller SKU ID', 'MRP (INR)', 'Brand'], ['Text', 'Positive_integer', 'Text']]), 'sari')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Art Silk'], ['Cotton'], ['Jacquard']]), 'DropDownValuesForColumn27')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['TEMPHTTV4PRD']]), 'template_version')
  wb.Workbook = { Sheets: [{ Hidden: 0 }, { Hidden: 1 }, { Hidden: 1 }] }
  return XLSX.write(wb, { type: 'buffer', bookType: 'biff8' })
}

test('an old-format .xls template becomes an .xlsx with its sheets, hidden sheets, and values', async () => {
  const xls = oldExcelFile()
  assert.equal(isOldExcel(xls), true)
  const out = await xlsToXlsx(xls)
  assert.equal(isOldExcel(out), false)
  const wb = await openWorkbook(out)
  assert.deepEqual(wb.sheets.map((s) => [s.name, s.hidden]), [['sari', false], ['DropDownValuesForColumn27', true], ['template_version', true]])
  const sari = await readSheet(wb, 'sari')
  assert.deepEqual([...sari.rows.get(1).values()].map((c) => c.value), ['Seller SKU ID', 'MRP (INR)', 'Brand'])
  assert.equal((await readSheet(wb, 'template_version')).rows.get(1).get('A').value, 'TEMPHTTV4PRD')
})

test('an .xlsx file is not mistaken for an old-format one', async () => {
  assert.equal(isOldExcel(await xlsToXlsx(oldExcelFile())), false)
  assert.equal(isOldExcel(Buffer.from('PK\u0003\u0004')), false)
})
