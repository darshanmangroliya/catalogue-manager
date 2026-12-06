// Builds a simple CSV in the browser and downloads it. In Phase 5 this becomes
// the marketplace-specific Excel template export.
export function downloadCsv(filename, rows) {
  if (!rows.length) return
  const headers = Object.keys(rows[0])
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const csv = [headers.join(','), ...rows.map((r) => headers.map((h) => esc(r[h])).join(','))].join('\r\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export const productToRow = (p, account) => ({
  'Seller SKU': p.sku,
  'Product Title': p.name,
  Category: p.category,
  Fabric: p.fabric,
  Colour: p.colour,
  Pattern: p.pattern,
  'Saree Length (m)': p.length,
  'Blouse Piece': p.blouse,
  Description: p.description,
  'Selling Price': p.price,
  MRP: p.mrp,
  HSN: p.hsn,
  'GST %': p.gst,
  'Weight (g)': p.weight,
  'Package L x W x H (cm)': `${p.dims.l} x ${p.dims.w} x ${p.dims.h}`,
  ...(account ? { 'Seller Account': account.label, Marketplace: account.marketplace } : {}),
})

// A product from the API as a row with the same columns as the bulk-create template,
// so an exported file can be edited in Excel and imported again (with new SKUs).
export const apiProductToRow = (p) => ({
  'Product Code': p.productCode,
  'Product Name': p.name,
  'Internal SKU': p.sku,
  Category: p.category,
  Fabric: p.fabric,
  Colour: p.colour,
  'Colour Code': p.colourHex,
  Pattern: p.pattern,
  'Saree Length (m)': p.sareeLength,
  'Blouse Piece': p.blouse?.piece,
  'Blouse Length (m)': p.blouse?.length,
  'Blouse Details': p.blouse?.details,
  Description: p.description,
  'Selling Price': p.price,
  MRP: p.mrp,
  HSN: p.hsn,
  'GST %': p.gst,
  'Weight (g)': p.weight,
  'Package Length (cm)': p.dimensions?.l,
  'Package Width (cm)': p.dimensions?.w,
  'Package Height (cm)': p.dimensions?.h,
  'Catalogue Status': p.catalogue?.status || p.status,
})
