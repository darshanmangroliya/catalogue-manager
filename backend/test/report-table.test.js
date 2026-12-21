import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import JSZip from 'jszip'
import { readReportTable } from '../src/services/reportTable.service.js'

// Meesho's returns and orders reports come as CSV or XLSX; both are read into rows of text.
test('reads a CSV report, BOM and quoted cells included', async () => {
  const csv = '\uFEFFSKU,Return Reason,Detailed Return Reason\r\nTS-1,"Colour is different","Shade, not the same"\r\nTS-2,Damaged,\r\n'
  const { rows } = await readReportTable(Buffer.from(csv), 'returns.csv')
  assert.deepEqual(rows, [['SKU', 'Return Reason', 'Detailed Return Reason'], ['TS-1', 'Colour is different', 'Shade, not the same'], ['TS-2', 'Damaged', '']])
})

test('reads the first sheet of an XLSX report, keeping empty cells in place', async () => {
  const zip = new JSZip()
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>')
  zip.file('xl/workbook.xml', '<workbook xmlns:r="r"><sheets><sheet name="Returns" sheetId="1" r:id="rId1"/></sheets></workbook>')
  zip.file('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')
  const c = (ref, v) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`
  zip.file('xl/worksheets/sheet1.xml', `<worksheet><sheetData><row r="1">${c('A1', 'SKU')}${c('B1', 'Qty')}${c('C1', 'Return Reason')}</row><row r="2">${c('A2', 'TS-1')}<c r="B2"><v>2</v></c>${c('C2', 'Size issue')}</row><row r="3">${c('A3', 'TS-2')}${c('C3', 'Damaged')}</row></sheetData></worksheet>`)
  const buffer = await zip.generateAsync({ type: 'nodebuffer' })
  const { rows, sheet } = await readReportTable(buffer, 'returns.xlsx')
  assert.equal(sheet, 'Returns')
  assert.deepEqual(rows, [['SKU', 'Qty', 'Return Reason'], ['TS-1', '2', 'Size issue'], ['TS-2', '', 'Damaged']])
})

test('an old .xls file gets a message saying what to do', async () => {
  const xls = Buffer.from('d0cf11e0a1b11ae1000000', 'hex')
  await assert.rejects(readReportTable(xls, 'returns.xls'), /old Excel 97-2003 format/)
})
