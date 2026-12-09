import './env.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseListingsCsv } from '../src/services/listingImport.service.js'

// A cut-down copy of Flipkart Seller Hub's "active listings" export: real column names, the second row
// that explains each column (with a line break inside a quoted cell), then the listings.
export const flipkartExport = [
  'Product Title,Seller SKU Id,Processing errors (if any),Sub-category,Flipkart Serial Number,Listing ID,Listing Status,Inactive Reason,MRP,Your Selling Price,Fulfillment By,Your Stock Count,Ignore warnings,Listing Archival',
  'Title of your product as on Flipkart.com,Your Identifier for a product,Any errors in uploading the file will come here,Category of the product,Flipkart\'s Identifier of the product,Flipkart\'s Identifier of the Listing,Status of your product,Reason if Flipkart has made your product Inactive,MRP of your product,Selling Price of your product,Fullfillment mode for your product,"Quantity of item you wish to sell\nNote: The maximum stock quantity you can update is 5000 units per location.","If the price or lbhw entered by you is correct, then please select YES",Allows you archive a listing',
  'Woven Banarasi Jacquard Saree (Purple),Royal Keri - Purple,,sari,SARHQFCZMHC3ZSKZ,LSTSARHQFCZMHC3ZSKZNI2HGN,ACTIVE,,999,799,Seller,,NO,NONE',
  '"Woven Banarasi Pure Silk, Silk Blend Saree (Orange)",Emerald-3D-Rust,,sari,SARHQFB7BF5C7UUX,LSTSARHQFB7BF5C7UUXLCY2GD,INACTIVE,,1200,1028,Seller,,NO,NONE',
].join('\r\n')

test('listings import: Flipkart Seller Hub export is read as it is, without its column-help row', () => {
  const { rows } = parseListingsCsv(Buffer.from('﻿' + flipkartExport))
  assert.equal(rows.length, 2)
  assert.deepEqual(
    rows.map((r) => [r.sellerSku, r.listingId, r.marketplaceProductId, r.status]),
    [
      ['Royal Keri - Purple', 'LSTSARHQFCZMHC3ZSKZNI2HGN', 'SARHQFCZMHC3ZSKZ', 'ACTIVE'],
      ['Emerald-3D-Rust', 'LSTSARHQFB7BF5C7UUXLCY2GD', 'SARHQFB7BF5C7UUX', 'INACTIVE'],
    ],
  )
  assert.equal(rows[1].title, 'Woven Banarasi Pure Silk, Silk Blend Saree (Orange)')
})

test('listings import: an ordinary first row is never skipped', () => {
  const { rows } = parseListingsCsv(Buffer.from('SKU,Status\nA-1,Active\nB-1,Active\n'))
  assert.deepEqual(rows.map((r) => r.sellerSku), ['A-1', 'B-1'])
})
