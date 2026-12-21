// The seller key in a Flipkart template's file name tells which account downloaded it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { flipkartSellerKey } from '../src/services/flipkartTemplateOwner.service.js'

test('reads the seller key from a Flipkart template name', () => {
  assert.equal(flipkartSellerKey('C_sari_3c3bf9d5294d42cd_1312-1212FK_REQQQXXXXXOKO.xlsx'), '3c3bf9d5294d42cd')
  assert.equal(flipkartSellerKey('C_sari_C3496B2F539D4A81_1312-1225FK_REQ69QXQI9FQI.xls'), 'c3496b2f539d4a81')
  assert.equal(flipkartSellerKey('Downloads/C_sari_aaaa1111_1012-1720FK_REQ1 (1).xls'), 'aaaa1111')
})

test('names without a seller key give null', () => {
  assert.equal(flipkartSellerKey('Sarees-10003-MeeshoTemplate.xlsx'), null)
  assert.equal(flipkartSellerKey('NC-3003-Luxaro.xlsx'), null)
  assert.equal(flipkartSellerKey(''), null)
  assert.equal(flipkartSellerKey(null), null)
})
