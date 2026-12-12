import JSZip from 'jszip'

// A small stand-in for Meesho's "Sarees" bulk-upload template, with the same layout:
// a "Sarees-Fill this" sheet (row 2 compulsory/optional, row 3 descriptions, data from row 5, formula columns)
// and a "Validation Sheet" (field names in row 1, dropdown values from row 3).
const FIELDS_V1 = [
  // [col, name, status, options, formula]
  ['B', 'ERROR STATUS', 'Do not fill these 2 columns. To be filled by Meesho only.'],
  ['C', 'ERROR MESSAGE', 'Do not fill these 2 columns. To be filled by Meesho only.'],
  ['D', 'Product Name', '* Compulsory Field'],
  ['E', 'Variation', '* Compulsory Field', ['Free Size']],
  ['F', 'Meesho Price', '* Compulsory Field'],
  ['G', 'Wrong/Defective Returns Price', 'Optional Field', [], 'IF(F5>28,F5-28,"")'],
  ['H', 'MRP', '* Compulsory Field'],
  ['I', 'GST %', '* Compulsory Field', ['18', '5']],
  ['J', 'HSN ID', '* Compulsory Field', ['006117', '5407']],
  ['K', 'Net Weight (gms)', '* Compulsory Field'],
  ['L', 'Inventory', '* Compulsory Field'],
  ['M', 'Country of Origin', '* Compulsory Field', ['India', 'Nepal']],
  ['N', 'Manufacturer Name', '* Compulsory Field'],
  ['T', 'Importer Name', '* Compulsory Field', [], 'IF(M5="India","Not Required","")'],
  ['W', 'Blouse', '* Compulsory Field', ['Running Blouse', 'Separate Blouse Piece']],
  ['Y', 'Color', '* Compulsory Field', ['Blue', 'Red']],
  ['AA', 'Included Components', '* Compulsory Field'],
  ['AD', 'Saree Fabric', '* Compulsory Field', ['Jacquard', 'Cotton']],
  ['AI', 'Image 1 (Front)', '* Compulsory Field'],
  ['AJ', 'Image 2', 'Optional Field'],
  ['AM', 'Product ID / Style ID', 'Optional Field'],
  ['AN', 'SKU ID', 'Optional Field'],
  ['AO', 'Brand Name', 'Optional Field'],
  ['AQ', 'Product Description', 'Optional Field'],
  ['AR', 'Blouse Color', 'Optional Field', ['Blue', 'Red']],
  ['AS', 'Transparency', '* Compulsory Field', ['No', 'Yes']],
  ['AT', 'Blouse Length Size', '* Compulsory Field', ['0.8', '1']],
  ['AU', 'Saree Length Size', '* Compulsory Field', ['5.5', '6.3']],
]

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const strCell = (ref, v) => `<c r="${ref}" t="inlineStr"><is><t>${esc(v)}</t></is></c>`
const row = (r, cells) => `<row r="${r}">${cells.join('')}</row>`
const sheet = (rows, extra = '') =>
  `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:AU${rows.length ? 12 : 1}"/><sheetData>${rows.join('')}</sheetData>${extra}</worksheet>`

// returnDiscount: Meesho's newer file, where the returns price column became a discount.
export async function meeshoTemplate({ returnDiscount = false } = {}) {
  const FIELDS = returnDiscount
    ? FIELDS_V1.map((f) => (f[0] === 'G' ? ['G', 'Wrong/Defective Return Discount(₹)', 'Optional Field', [], 'IF(INT(MIN(F5*30/100,28))=0,"",INT(MIN(F5*30/100,28)))'] : f))
    : FIELDS_V1
  const fill = [
    row(1, [strCell('A1', 'Sarees Template (Women Fashion/Ethnic Wear/Sarees)')]),
    row(2, [strCell('A2', 'Field Names'), ...FIELDS.map(([c, , s]) => strCell(`${c}2`, s))]),
    row(3, [strCell('A3', 'Fields + Description:'), ...FIELDS.map(([c, n]) => strCell(`${c}3`, `\n\n${n}\n\nhelp text\n`))]),
    row(4, [strCell('A4', 'Tutorial Link')]),
  ]
  for (let r = 5; r <= 12; r++) {
    fill.push(row(r, FIELDS.filter((f) => f[4]).map(([c, , , , f]) => `<c r="${c}${r}"><f>${esc(f.replace(/([A-Z])5\b/g, `$1${r}`))}</f></c>`)))
  }
  const maxOpts = Math.max(...FIELDS.map((f) => (f[3] || []).length))
  const valid = [row(1, [strCell('A1', 'Field Type'), ...FIELDS.map(([c, n]) => strCell(`${c}1`, n)), strCell('AV1', 'v2')]), row(2, [strCell('A2', 'Field Names')])]
  for (let i = 0; i < maxOpts; i++) {
    valid.push(row(3 + i, FIELDS.filter((f) => f[3]?.[i]).map(([c, , , o]) => strCell(`${c}${3 + i}`, o[i]))))
  }
  const zip = new JSZip()
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
  zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sarees-Fill this" sheetId="1" r:id="rId1"/><sheet name="Validation Sheet" sheetId="2" r:id="rId2"/></sheets><calcPr/></workbook>')
  zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>')
  zip.file('xl/worksheets/sheet1.xml', sheet(fill, '<dataValidations count="1"><dataValidation type="list" sqref="Y5:Y12"><formula1>\'Validation Sheet\'!$Y$3:$Y$4</formula1></dataValidation></dataValidations>'))
  zip.file('xl/worksheets/sheet2.xml', sheet(valid))
  return zip.generateAsync({ type: 'nodebuffer' })
}

// Values that make a row complete for the fixture template.
export const meeshoOnceValues = { Inventory: '10', Transparency: 'No', 'Blouse Length Size': '0.8', 'Saree Length Size': '5.5' }
export const accountValues = { 'Manufacturer Name': 'Trend Weaves', 'Brand Name': 'Trendsphere' }
export const categoryValues = { Blouse: 'Running Blouse', 'Saree Fabric': 'Jacquard' }
export const saree = (n, extra = {}) => ({
  sku: `NEW MORLO - BLUE ${String(n).padStart(3, '0')}`,
  productName: `Royal Peacock Saree ${n}`,
  price: 809,
  mrp: 1999,
  images: [`https://res.cloudinary.com/demo/image/upload/catalogue-manager/photo${n}.jpg`],
  extra: { Color: 'Blue', ...extra },
})
