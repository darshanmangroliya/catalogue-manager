// Seller Accounts: add, edit, switch off, delete (with the safety check), search and API credentials.
import { describe, expect, test } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { accountsApi } from '../../src/api/accounts.js'
import { listingsApi } from '../../src/api/listings.js'
import { account, apiFailure, renderApp } from './render.jsx'

const user = () => userEvent.setup()
// An action from an account's menu.
async function more(a, action) {
  await user().click(await screen.findByRole('button', { name: `More actions for ${a.label}` }))
  await user().click(await screen.findByRole('menuitem', { name: action }))
}
// The form's labels sit just above their input.
const field = (label) => screen.getByText(label, { selector: 'label' }).parentElement.querySelector('input, textarea')

describe('Seller Accounts', () => {
  test('with no accounts it offers to add the first one', async () => {
    await renderApp('/accounts')
    expect(await screen.findByText('No seller accounts yet')).toBeInTheDocument()
  })

  test('shows each account with its live listing count, and filters by marketplace and search', async () => {
    const m = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    const f = account({ marketplace: 'Flipkart', storeName: 'Banaras House' })
    listingsApi.summary.mockResolvedValue([{ accountId: m.id, status: 'Uploaded', count: 14 }])
    await renderApp('/accounts', { accounts: [m, f] })
    const card = (await screen.findByRole('heading', { name: 'Kanchi Weaves' })).closest('tr')
    await waitFor(() => expect(card.querySelector('[data-label="Live listings"]')).toHaveTextContent('14'))

    await user().click(screen.getByRole('button', { name: /^Flipkart\s*1$/ }))
    expect(screen.queryByRole('heading', { name: 'Kanchi Weaves' })).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Banaras House' })).toBeInTheDocument()

    await user().click(screen.getByRole('button', { name: /^All\s*2$/ }))
    await user().type(screen.getByPlaceholderText('Search accounts…'), 'kanchi')
    expect(screen.getByRole('heading', { name: 'Kanchi Weaves' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Banaras House' })).not.toBeInTheDocument()
  })

  test('adding an account checks the form, then saves it', async () => {
    const saved = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves', sellerId: 'MS123' })
    accountsApi.create.mockResolvedValue(saved)
    await renderApp('/accounts')
    await user().click((await screen.findAllByRole('button', { name: /Add account/ }))[0])
    expect(screen.getByRole('heading', { name: 'Add seller account' })).toBeInTheDocument()

    await user().click(screen.getByRole('button', { name: 'Meesho' }))
    await user().type(field('Registered email *'), 'bad-email')
    await user().type(field('Pickup pincode'), '12345')
    await user().type(field('GSTIN'), 'NOT-A-GSTIN')
    const dialog = screen.getByRole('heading', { name: 'Add seller account' }).closest('div.relative')
    await user().click(within(dialog).getByRole('button', { name: 'Add account' }))
    expect(screen.getByText('Store name is required')).toBeInTheDocument()
    expect(screen.getByText('Seller ID is required')).toBeInTheDocument()
    expect(screen.getByText('Enter a valid email')).toBeInTheDocument()
    expect(screen.getByText('Pincode must be 6 digits')).toBeInTheDocument()
    expect(screen.getByText('GSTIN format looks wrong (15 characters)')).toBeInTheDocument()
    expect(accountsApi.create).not.toHaveBeenCalled()

    await user().type(field('Store / display name *'), 'Kanchi Weaves')
    await user().type(field('Meesho Supplier ID *'), 'MS123')
    await user().clear(field('Registered email *'))
    await user().type(field('Registered email *'), 'kanchi@example.com')
    await user().clear(field('Pickup pincode'))
    await user().type(field('Pickup pincode'), '395003')
    await user().clear(field('GSTIN'))
    await user().click(screen.getByRole('checkbox', { name: /Photo listings/ }))
    await user().click(within(dialog).getByRole('button', { name: 'Add account' }))

    expect(accountsApi.create).toHaveBeenCalledWith({
      marketplace: 'Meesho', storeName: 'Kanchi Weaves', sellerId: 'MS123', email: 'kanchi@example.com',
      phone: '', gstin: '', pickupPincode: '395003', notes: '', meeshoPhotoListings: true,
    })
    expect(await screen.findByText('Kanchi Weaves (Meesho) added.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Kanchi Weaves' })).toBeInTheDocument()
  })

  test('a seller ID already used shows the backend message on that field', async () => {
    accountsApi.create.mockRejectedValue(apiFailure(409, { message: 'Seller ID already added.', fields: { sellerId: 'This seller ID is already added' } }))
    await renderApp('/accounts')
    await user().click((await screen.findAllByRole('button', { name: /Add account/ }))[0])
    await user().type(field('Store / display name *'), 'Banaras House')
    await user().type(field('Flipkart Seller ID *'), 'FK1')
    await user().type(field('Registered email *'), 'bh@example.com')
    const dialog = screen.getByRole('heading', { name: 'Add seller account' }).closest('div.relative')
    await user().click(within(dialog).getByRole('button', { name: 'Add account' }))
    expect(await screen.findByText('This seller ID is already added')).toBeInTheDocument()
    expect(screen.getByText('Seller ID already added.')).toBeInTheDocument()
  })

  test('editing sends only the fields that can change', async () => {
    const a = account({ marketplace: 'Flipkart', storeName: 'Banaras House' })
    accountsApi.update.mockResolvedValue({ ...a, storeName: 'Banaras House 2', label: 'Banaras House 2 (Flipkart)' })
    await renderApp('/accounts', { accounts: [a] })
    await more(a, 'Edit')
    expect(screen.getByRole('button', { name: 'Meesho' })).toBeDisabled() // the marketplace can't change
    await user().clear(field('Store / display name *'))
    await user().type(field('Store / display name *'), 'Banaras House 2')
    await user().click(screen.getByRole('button', { name: 'Save changes' }))
    expect(accountsApi.update).toHaveBeenCalledWith(a.id, expect.not.objectContaining({ marketplace: expect.anything() }))
    expect(accountsApi.update.mock.calls[0][1].storeName).toBe('Banaras House 2')
    expect(await screen.findByText('Banaras House 2 (Flipkart) updated.')).toBeInTheDocument()
  })

  test('switching an account off asks first', async () => {
    const a = account({ storeName: 'Kanchi Weaves' })
    accountsApi.setStatus.mockResolvedValue({ ...a, status: 'inactive' })
    await renderApp('/accounts', { accounts: [a] })
    await user().click(await screen.findByRole('switch'))
    expect(screen.getByRole('heading', { name: 'Deactivate account?' })).toBeInTheDocument()
    await user().click(screen.getByRole('button', { name: 'Deactivate' }))
    expect(accountsApi.setStatus).toHaveBeenCalledWith(a.id, 'inactive')
    await waitFor(() => expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false'))
  })

  test('an account with catalogues made here cannot be deleted; it is switched off instead', async () => {
    const a = account({ storeName: 'Kanchi Weaves' })
    accountsApi.usage.mockResolvedValue({ madeHere: 3, imported: 10 })
    accountsApi.setStatus.mockResolvedValue({ ...a, status: 'inactive' })
    await renderApp('/accounts', { accounts: [a] })
    await more(a, 'Delete')
    expect(await screen.findByRole('heading', { name: 'This account can’t be deleted' })).toBeInTheDocument()
    await user().click(screen.getByRole('button', { name: 'Switch it off instead' }))
    expect(accountsApi.remove).not.toHaveBeenCalled()
    expect(accountsApi.setStatus).toHaveBeenCalledWith(a.id, 'inactive')
  })

  test('an account with only imported listings is deleted together with them', async () => {
    const a = account({ storeName: 'Kanchi Weaves' })
    accountsApi.usage.mockResolvedValue({ madeHere: 0, imported: 4 })
    accountsApi.remove.mockResolvedValue({ removedListings: 4 })
    await renderApp('/accounts', { accounts: [a] })
    await more(a, 'Delete')
    await user().click(await screen.findByRole('button', { name: 'Delete account and listings' }))
    expect(accountsApi.remove).toHaveBeenCalledWith(a.id, true)
    expect(await screen.findByText(`${a.label} deleted with 4 imported listings.`)).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Kanchi Weaves' })).not.toBeInTheDocument()
  })

  test('details show the account listings, and API keys are saved encrypted', async () => {
    const a = account({ marketplace: 'Flipkart', storeName: 'Banaras House' })
    listingsApi.list.mockResolvedValue({ listings: [{ id: 'l1', sellerSku: 'BNR-001', status: 'Uploaded' }], total: 1 })
    accountsApi.saveCredentials.mockResolvedValue({ ...a, credentials: { configured: true, clientIdHint: '…abcd', updatedAt: '2026-12-13T08:00:00.000Z' } })
    await renderApp('/accounts', { accounts: [a] })
    await user().click(await screen.findByRole('button', { name: /Details/ }))
    expect(await screen.findByText('BNR-001')).toBeInTheDocument()
    expect(listingsApi.list).toHaveBeenCalledWith({ account: a.id, limit: 20 })

    await user().click(screen.getByRole('button', { name: 'Add' }))
    await user().click(screen.getByRole('button', { name: 'Save credentials' }))
    expect(screen.getByText('Application ID is required')).toBeInTheDocument()
    await user().type(field('Application ID'), 'app-id-abcd')
    await user().type(field('Secret'), 'very-secret')
    await user().click(screen.getByRole('button', { name: 'Save credentials' }))
    expect(accountsApi.saveCredentials).toHaveBeenCalledWith(a.id, { clientId: 'app-id-abcd', clientSecret: 'very-secret' })
    expect(await screen.findByText('Credentials saved and encrypted.')).toBeInTheDocument()
    expect(screen.getByText(/Saved, encrypted · ID …abcd/)).toBeInTheDocument()
  })

  test('when accounts cannot be loaded it says why, and Try again loads them', async () => {
    await renderApp('/accounts', { accounts: apiFailure(500, { message: 'Database is not connected.' }) })
    expect(await screen.findByText('Database is not connected.')).toBeInTheDocument()
    accountsApi.list.mockResolvedValue([account({ storeName: 'Kanchi Weaves' })])
    await user().click(screen.getByRole('button', { name: /Try again/ }))
    expect(await screen.findByRole('heading', { name: 'Kanchi Weaves' })).toBeInTheDocument()
  })
})
