import JSZip from 'jszip'

// A small stand-in for Flipkart's saree listing template (Seller Hub → Add listings in bulk), same layout:
// a "sari" sheet with field names in row 1, value type in row 2, example in row 3, help in row 4, products
// from row 5; header colours mark mandatory fields (blue) and Flipkart-only fields (grey); dropdowns come from
// the sheet's checks (inline lists and named ranges) and from the "Index" sheet.
const GREY = 1
const BLUE = 2
const PURPLE = 3
const GREEN = 4
const FIELDS = [
  // [col, name, colour, row 2 type, row 4 help]
  ['A', 'Flipkart Serial Number', GREY, ' ', 'To be filled by Flipkart'],
  ['B', 'Catalog QC Status', GREY, ' ', 'To be filled by Flipkart'],
  ['C', 'QC Failed Reason (if any)', GREY, 'Fast Validate', 'To be filled by Flipkart'],
  ['E', 'Product Data Status', BLUE, 'Dropdown', 'To be filled later - after QC processing.'],
  ['G', 'Seller SKU ID', BLUE, 'Text - limited to 64 characters (including spaces)', 'Seller SKU ID'],
  ['H', 'Group ID', GREEN, 'Single - Text', 'Same value for the colours of one design'],
  ['K', 'Listing Status', PURPLE, 'Single - Text', 'Inactive listings are not available'],
  ['L', 'MRP (INR)', BLUE, 'Single - Positive_integer', 'MRP'],
  ['M', 'Your selling price (INR)', BLUE, 'Single - Positive_integer', 'Price'],
  ['Q', 'Stock', PURPLE, 'Single - Non_negative_integer', 'Stock'],
  ['Y', 'Weight (KG)', PURPLE, 'Single - Decimal', 'Weight of the final package'],
  ['Z', 'HSN', BLUE, 'Single - Text', 'HSN'],
  ['AB', 'Country Of Origin', BLUE, 'Single - Text', 'Country'],
  ['AC', 'Manufacturer Details', BLUE, 'Single - Long_text', 'Manufacturer'],
  ['AH', 'Brand', BLUE, 'Single - Text\nUsed For: ID, Title, Refiner', 'Brand'],
  ['AI', 'Occasion', BLUE, 'MULTI - TEXT\nClick Here to get Allowed Values', 'Occasion'],
  ['AJ', 'Fabric', BLUE, 'MULTI - TEXT\nonly 2 values allowed\nClick Here to get Allowed Values', 'Fabric'],
  ['AL', 'Type', BLUE, 'SINGLE - TEXT\nClick Here to get Allowed Values', 'Type'],
  ['AN', 'Sari Length', BLUE, 'SINGLE - TEXT\nClick Here to get Allowed Values', 'Length of the saree'],
  ['AO', 'Blouse Piece Length', GREEN, 'SINGLE - TEXT\nClick Here to get Allowed Values', 'Length of the blouse piece'],
  ['AP', 'Sari Purity', BLUE, 'SINGLE - TEXT\nClick Here to get Allowed Values', 'Purity'],
  ['AQ', 'Blouse Piece Type', BLUE, 'SINGLE - TEXT\nClick Here to get Allowed Values', 'Blouse piece type'],
  ['AU', 'Style Code', BLUE, 'Single - Text\nUsed For: ID', 'Style code'],
  ['AV', 'Color', BLUE, 'MULTI - TEXT\nClick Here to get Allowed Values', 'Color'],
  ['AW', 'Brand Color', BLUE, 'Multi - Text', 'Brand colour'],
  ['AY', 'Main Image URL', BLUE, 'URL', 'Front'],
  ['AZ', 'Other Image URL 1', GREEN, 'URL', 'Back'],
  ['BU', 'Weight (kg)', GREEN, 'Single - Decimal', 'Weight of the product only'],
]
const INDEX = { Occasion: ['Casual', 'Festive', 'Wedding'], Fabric: ['Jacquard', 'Silk Blend', 'Cotton'], Color: ['Blue', 'Gold', 'Red'], 'Sari Length': ['5.5 m', '6.3 m', '6.5 m'], 'Blouse Piece Length': ['0.8 m', '1 m', '1.2 m'], 'Sari Purity': ['Pure', 'Blend', 'Art'], 'Blouse Piece Type': ['Unstitched', 'Stitched', 'Running'] }

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const strCell = (ref, v, s) => `<c r="${ref}"${s ? ` s="${s}"` : ''} t="inlineStr"><is><t>${esc(v)}</t></is></c>`
const row = (r, cells) => `<row r="${r}">${cells.join('')}</row>`
const ws = (rows, extra = '', dim = 'A1:BU20') =>
  `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${dim}"/><cols><col min="5" max="5" width="9" hidden="1"/></cols><sheetData>${rows.join('')}</sheetData>${extra}</worksheet>`

export async function flipkartTemplate() {
  const sari = [
    row(1, FIELDS.map(([c, n, s]) => strCell(`${c}1`, n, s))),
    row(2, FIELDS.map(([c, , , t]) => strCell(`${c}2`, t))),
    row(3, [strCell('AI3', 'Casual::Wedding')]),
    row(4, FIELDS.map(([c, , , , h]) => strCell(`${c}4`, h))),
  ]
  const validations =
    '<dataValidations count="6">' +
    // Flipkart's real file puts a list on Group ID too; it is not a rule for the codes sellers make up.
    '<dataValidation type="list" sqref="H5:H20"><formula1>"Group 1,Group 2"</formula1></dataValidation>' +
    '<dataValidation type="list" sqref="K5:K20"><formula1>"Active,Inactive"</formula1></dataValidation>' +
    '<dataValidation type="list" sqref="AB5:AB20"><formula1>DropDownValuesForColumn27</formula1></dataValidation>' +
    '<dataValidation type="list" sqref="AL5:AL20"><formula1>DropDownValuesForColumn37</formula1></dataValidation>' +
    '<dataValidation type="textLength" operator="lessThanOrEqual" sqref="G5:G20"><formula1>64</formula1></dataValidation>' +
    '<dataValidation type="list" sqref="G5:G20"><formula1>"Individual FSN"</formula1></dataValidation>' +
    '</dataValidations>'
  const index = [row(1, [strCell('D1', 'Sari')]), row(2, [strCell('A2', 'sari'), strCell('D2', 'Occasion'), strCell('E2', 'Fabric'), strCell('F2', 'Color'), strCell('G2', 'Occasion'), strCell('H2', 'Sari Length'), strCell('I2', 'Blouse Piece Length'), strCell('J2', 'Sari Purity'), strCell('K2', 'Blouse Piece Type')])]
  for (let i = 0; i < 3; i++) index.push(row(3 + i, [strCell(`D${3 + i}`, INDEX.Occasion[i]), strCell(`E${3 + i}`, INDEX.Fabric[i]), strCell(`F${3 + i}`, INDEX.Color[i]), strCell(`G${3 + i}`, 'Other block'), strCell(`H${3 + i}`, INDEX['Sari Length'][i]), strCell(`I${3 + i}`, INDEX['Blouse Piece Length'][i]), strCell(`J${3 + i}`, INDEX['Sari Purity'][i]), strCell(`K${3 + i}`, INDEX['Blouse Piece Type'][i])]))
  const countries = [row(1, [strCell('A1', 'India')]), row(2, [strCell('A2', 'Nepal')])]
  const types = [row(1, [strCell('A1', 'Banarasi')]), row(2, [strCell('A2', 'Jamdani')])]

  const sheets = [['Summary Sheet', ws([row(1, [strCell('A1', 'General guidelines')])])], ['Index', ws(index)], ['sari', ws(sari, validations)],
    ['DropDownValuesForColumn27', ws(countries)], ['DropDownValuesForColumn37', ws(types)], ['template_version', ws([row(1, [strCell('CW1', 'TEMPTEST')])])]]
  const hidden = new Set(['DropDownValuesForColumn27', 'DropDownValuesForColumn37', 'template_version'])
  const zip = new JSZip()
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`)
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
  zip.file('xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map(([n], i) => `<sheet name="${n}" sheetId="${i + 1}"${hidden.has(n) ? ' state="hidden"' : ''} r:id="rId${i + 1}"/>`).join('')}</sheets><definedNames><definedName name="AD" localSheetId="0">'Summary Sheet'!#REF!</definedName><definedName name="DropDownValuesForColumn27">DropDownValuesForColumn27!$A$1:$A$2</definedName><definedName name="DropDownValuesForColumn37">DropDownValuesForColumn37!$A$1:$A$2</definedName></definedNames><calcPr calcId="191029"/></workbook>`)
  zip.file('xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId99" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`)
  // Fill 2 grey, 3 blue, 4 purple, 5 green (indexed palette like Flipkart's file); style n uses fill n+1.
  zip.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fills count="6"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor indexed="22"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor indexed="12"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor indexed="46"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor indexed="17"/></patternFill></fill></fills><cellXfs count="5"><xf fillId="0"/><xf fillId="2"/><xf fillId="3"/><xf fillId="4"/><xf fillId="5"/></cellXfs></styleSheet>')
  sheets.forEach(([, xml], i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, xml))
  return zip.generateAsync({ type: 'nodebuffer' })
}

export const flipkartAccountValues = { Brand: 'Trendsphere', 'Manufacturer Details': 'Trendsphere, Surat 395002' }
export const flipkartCategoryValues = { Occasion: 'Festive::Wedding', Fabric: 'Jacquard', Type: 'Banarasi' }
export const flipkartSaree = (n, extra = {}) => ({
  sku: `TS-JAQ-${String(n).padStart(3, '0')}`,
  price: 1299,
  mrp: 2999,
  images: [`https://res.cloudinary.com/demo/image/upload/catalogue-manager/fk${n}a.jpg`, `https://res.cloudinary.com/demo/image/upload/catalogue-manager/fk${n}b.jpg`],
  extra: { Color: 'Blue::Gold', ...extra },
})
