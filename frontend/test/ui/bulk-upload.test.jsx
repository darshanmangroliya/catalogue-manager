// Bulk Upload: pick Ready catalogues, the marketplace and the accounts, run the duplicate check, and see what
// may be uploaded (blocked ones are left out).
import { describe, expect, test } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { cataloguesApi } from '../../src/api/catalogues.js'
import { duplicatesApi } from '../../src/api/duplicates.js'
import { account, apiFailure, renderApp } from './render.jsx'

const user = () => userEvent.setup()
const next = () => screen.getByRole('button', { name: /^Next/ })

const fk1 = account({ marketplace: 'Flipkart', storeName: 'Banaras House' })
const fk2 = account({ marketplace: 'Flipkart', storeName: 'Old Flipkart', status: 'inactive' })
const ms1 = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })

const catalogue = (id, code, name) => ({ id, catalogueCode: code, status: 'Ready', product: { name, sku: `${code}-SKU`, price: 1499, colourHex: '#7f1d1d' } })
const cats = [catalogue('c1', 'CAT-0001', 'Maroon Kanjivaram Silk'), catalogue('c2', 'CAT-0002', 'Blue Banarasi Silk')]

const result = (c, acc, action, reasons = []) => ({
  key: `${c.id}-${acc.id}`, catalogueId: c.id, catalogueCode: c.catalogueCode, productName: c.product.name, sku: c.product.sku, catalogueStatus: 'Ready',
  accountId: acc.id, accountLabel: acc.label, marketplace: acc.marketplace, action, canUpload: action !== 'Block', reasons, detail: action === 'Block' ? '' : 'No listing with this SKU or photo', accountListings: 12,
})

describe('Bulk Upload', () => {
  test('without Ready catalogues it points to New Catalogue', async () => {
    await renderApp('/bulk-upload', { accounts: [fk1] })
    expect(await screen.findByText(/No Ready catalogues/)).toBeInTheDocument()
    expect(cataloguesApi.list).toHaveBeenCalledWith({ status: 'Ready', q: undefined, limit: 100 })
    expect(next()).toBeDisabled()
  })

  test('walks through the steps and leaves blocked uploads out', async () => {
    cataloguesApi.list.mockResolvedValue({ catalogues: cats, total: 2, counts: {} })
    duplicatesApi.check.mockResolvedValue({
      id: 'chk1',
      results: [
        result(cats[0], fk1, 'Block', [{ type: 'sku', text: 'SKU CAT-0001-SKU is already live in Banaras House' }]),
        result(cats[1], fk1, 'Allow'),
      ],
    })
    await renderApp('/bulk-upload', { accounts: [fk1, fk2, ms1] })

    // 1. Catalogues
    await user().click(await screen.findByRole('checkbox', { name: /Maroon Kanjivaram Silk/ }))
    await user().click(screen.getByRole('checkbox', { name: /Blue Banarasi Silk/ }))
    expect(screen.getByText('2 selected')).toBeInTheDocument()
    await user().click(next())

    // 2. Marketplace: Flipkart is chosen to start with; the inactive account is not counted.
    expect(screen.getByRole('button', { name: /Flipkart\s*1 active account$/ })).toBeInTheDocument()
    await user().click(next())

    // 3. Accounts: only active Flipkart accounts are offered.
    expect(screen.getByRole('button', { name: /Banaras House/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Old Flipkart/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Kanchi Weaves/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Next: check for duplicates/ })).toBeDisabled()
    await user().click(screen.getByRole('button', { name: 'Select all' }))
    await user().click(screen.getByRole('button', { name: /Next: check for duplicates/ }))

    // 4. Duplicate check
    expect(duplicatesApi.check).toHaveBeenCalledWith(['c1', 'c2'], [fk1.id])
    expect(await screen.findByText('1 upload blocked: already exists in the account')).toBeInTheDocument()
    expect(screen.getByText('SKU CAT-0001-SKU is already live in Banaras House')).toBeInTheDocument()
    expect(screen.getByText(/of 2 can be uploaded/)).toHaveTextContent('1 of 2 can be uploaded')
    await user().click(screen.getByRole('button', { name: /Continue with 1/ }))

    // 5. Upload: files are made on New Catalogue.
    expect(screen.getByText('Allowed to upload').nextSibling).toHaveTextContent('1')
    expect(screen.getByRole('link', { name: /Make the files on New Catalogue/ })).toHaveAttribute('href', '/new-catalogue')
  })

  test('when every upload is blocked, Continue stays off', async () => {
    cataloguesApi.list.mockResolvedValue({ catalogues: cats.slice(0, 1), total: 1, counts: {} })
    duplicatesApi.check.mockResolvedValue({ id: 'chk1', results: [result(cats[0], fk1, 'Block', [{ type: 'photo', text: 'Same main photo as BNR-9' }])] })
    await renderApp('/bulk-upload', { accounts: [fk1] })
    await user().click(await screen.findByRole('checkbox', { name: /Maroon Kanjivaram Silk/ }))
    await user().click(next())
    await user().click(next())
    await user().click(screen.getByRole('button', { name: /Banaras House/ }))
    await user().click(screen.getByRole('button', { name: /Next: check for duplicates/ }))
    expect(await screen.findByText('Same main photo as BNR-9')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Continue with 0/ })).toBeDisabled()
  })

  test('a failed check says why and goes back to the accounts step', async () => {
    cataloguesApi.list.mockResolvedValue({ catalogues: cats.slice(0, 1), total: 1, counts: {} })
    duplicatesApi.check.mockRejectedValue(apiFailure(500, { message: 'The duplicate check could not run.' }))
    await renderApp('/bulk-upload', { accounts: [fk1] })
    await user().click(await screen.findByRole('checkbox', { name: /Maroon Kanjivaram Silk/ }))
    await user().click(next())
    await user().click(next())
    await user().click(screen.getByRole('button', { name: /Banaras House/ }))
    await user().click(screen.getByRole('button', { name: /Next: check for duplicates/ }))
    expect(await screen.findByText('The duplicate check could not run.')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: /Next: check for duplicates/ })).toBeEnabled())
  })

  test('searching asks for matching Ready catalogues', async () => {
    await renderApp('/bulk-upload', { accounts: [fk1] })
    await screen.findByText(/No Ready catalogues/)
    await user().type(screen.getByPlaceholderText('Search Ready catalogues…'), 'silk')
    await waitFor(() => expect(cataloguesApi.list).toHaveBeenLastCalledWith({ status: 'Ready', q: 'silk', limit: 100 }))
    expect(await screen.findByText(/No Ready catalogues match your search/)).toBeInTheDocument()
  })
})
