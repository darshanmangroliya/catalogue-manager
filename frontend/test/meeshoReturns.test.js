// Meesho returns analyser: groups return reasons, finds the worst SKUs and says what to change.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { analyseReturns, findHeader, groupOf, returnsText } from '../src/utils/meeshoReturns.js'

// Shaped like the Supplier Panel's returns download: a title line, then the header, then one row per return.
const returns = [
  ['Returns report 01-Nov-2026 to 30-Nov-2026'],
  ['Sub Order No', 'Product Name', 'SKU', 'Size', 'Qty', 'Type of Return', 'Return Reason', 'Detailed Return Reason', 'Return Status'],
  ['1001_1', 'Maroon Art Silk Saree', 'TS-MAROON', 'Free Size', '1', 'Customer Return', 'Colour is different', 'Colour looks dull compared to the image', 'Delivered'],
  ['1002_1', 'Maroon Art Silk Saree', 'TS-MAROON', 'Free Size', '1', 'Customer Return', 'Colour is different', 'Shade is different', 'Delivered'],
  ['1003_1', 'Maroon Art Silk Saree', 'TS-MAROON', 'Free Size', '1', 'Courier Return (RTO)', 'Customer refused to accept', '', 'Delivered'],
  ['1004_1', 'Green Georgette Saree', 'TS-GREEN', 'Free Size', '1', 'Customer Return', 'Received wrong product', 'Got a pink saree', 'In transit'],
  ['1005_1', 'Green Georgette Saree', 'TS-GREEN', 'Free Size', '1', 'Customer Return', 'Quality not as expected', 'Fabric is thin and transparent', 'Delivered'],
  ['1006_1', 'Blue Cotton Saree', 'TS-BLUE', 'Free Size', '1', 'Courier Return (RTO)', 'Customer not available', '', 'Delivered'],
  ['1007_1', 'Blue Cotton Saree', 'TS-BLUE', 'Free Size', '1', 'Customer Return', 'I don\'t like it', '', 'Delivered'],
]
const orders = [
  ['Reason for Credit Entry', 'Sub Order No', 'Order Date', 'Customer State', 'Product Name', 'SKU', 'Size', 'Quantity'],
  ...Array.from({ length: 10 }, (_, k) => [k < 2 ? 'RETURN' : k < 3 ? 'RTO_COMPLETE' : 'DELIVERED', `${k}`, '', '', 'Maroon Art Silk Saree', 'TS-MAROON', 'Free Size', '1']),
  ...Array.from({ length: 20 }, (_, k) => [k < 2 ? 'RETURN' : k < 4 ? 'CANCELLED' : 'DELIVERED', `g${k}`, '', '', 'Green Georgette Saree', 'TS-GREEN', 'Free Size', '1']),
]

test('finds the header row under a title line', () => {
  const h = findHeader(returns)
  assert.equal(h.row, 1)
  assert.equal(h.at.sku, 2)
  assert.equal(h.at.reason, 6)
  assert.equal(h.at.detail, 7)
  assert.equal(h.at.type, 5)
})

test('groups reasons: customer returns by cause, courier returns apart', () => {
  assert.equal(groupOf('Colour is different').key, 'colour')
  assert.equal(groupOf('Received wrong colour').key, 'wrong')
  assert.equal(groupOf('Product damaged').key, 'damaged')
  assert.equal(groupOf('Blouse piece missing').key, 'missing')
  assert.equal(groupOf('Size issue').key, 'size')
  assert.equal(groupOf('Quality not as expected').key, 'quality')
  assert.equal(groupOf('Customer refused to accept').key, 'refused')
  assert.equal(groupOf('Customer not available', '', 'Courier Return (RTO)').key, 'unreachable')
  assert.equal(groupOf('Something else').key, 'other')
})

test('analyses the returns report: totals, reasons, worst SKUs and actions', () => {
  const a = analyseReturns(returns)
  assert.equal(a.total, 7)
  assert.equal(a.customer, 5)
  assert.equal(a.rto, 2)
  assert.equal(a.groups[0].key, 'colour')
  assert.equal(a.groups[0].count, 2)
  assert.deepEqual(a.groups[0].examples, ['Colour looks dull compared to the image', 'Shade is different'])
  assert.equal(a.skus[0].sku, 'TS-MAROON')
  assert.equal(a.skus[0].returns, 3)
  assert.equal(a.skus[0].top.key, 'colour')
  assert.match(a.skus[0].fix, /daylight/)
  assert.equal(a.skus[0].product, 'Maroon Art Silk Saree')
  // TS-BLUE: the one customer return is "didn't like it", which the listing can't fix, so it stays the main reason.
  assert.equal(a.skus.find((s) => s.sku === 'TS-BLUE').top.key, 'mind')
  assert.match(a.actions[0], /^TS-MAROON .*colour different from the photo/)
  assert.ok(a.actions.some((x) => /biggest fixable reason/.test(x)))
  assert.match(returnsText(a), /7 returns: 5 customer returns, 2 courier returns/)
})

test('with the orders report: return rates per SKU and cancellations', () => {
  const a = analyseReturns(returns, orders)
  assert.equal(a.orders.total, 30)
  assert.equal(a.orders.cancelled, 2)
  const maroon = a.skus.find((s) => s.sku === 'TS-MAROON')
  assert.equal(maroon.orders, 10)
  assert.equal(maroon.returnRate, 20)
  assert.equal(maroon.rtoRate, 10)
  const green = a.skus.find((s) => s.sku === 'TS-GREEN')
  assert.equal(green.returnRate, 11.1) // 2 of 18 shipped
  assert.equal(a.skus[0].sku, 'TS-MAROON')
  assert.equal(a.orders.cancelRate, 6.7)
  assert.ok(a.actions.some((x) => /cancelled/.test(x)))
})

test('a file that is not a returns report says what to download', () => {
  assert.match(analyseReturns([['Name', 'Price'], ['x', '1']]).error, /Supplier Panel, open Returns/)
})
