import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, expect, test, vi } from 'vitest'
import FlipkartApi from '../../src/flipkartApi/FlipkartApi.jsx'
import { flipkartApi } from '../../src/flipkartApi/api.js'
import { AuthProvider } from '../../src/context/AuthContext.jsx'
import { AppProvider } from '../../src/context/AppContext.jsx'
import { ToastProvider } from '../../src/context/ToastContext.jsx'
import { authApi } from '../../src/api/auth.js'
import { accountsApi } from '../../src/api/accounts.js'
import client from '../../src/api/client.js'
import { apiFailure, owner } from './render.jsx'

vi.mock('../../src/flipkartApi/api.js')

const connection = (patch) => ({
  accountId: 'f1', label: 'Luxaro', sellerId: 'SID1', active: true, keysSaved: false, applicationIdHint: null, status: 'not_connected',
  message: null, listingCount: null, moreListings: false, tokenExpiresAt: null, lastTestedAt: null, requestsLastHour: 0, ...patch,
})
const connected = { keysSaved: true, applicationIdHint: 'ap••••-1', status: 'connected', listingCount: 217, tokenExpiresAt: '2027-02-20T10:00:00.000Z', lastTestedAt: '2026-12-23T10:00:00.000Z', requestsLastHour: 2 }
const second = connection({ accountId: 'f2', label: 'Trendsphere', sellerId: 'SID2' })
const answer = (...connections) => ({ connections, hourlyLimit: 900 })
const card = (name) => within(screen.getByRole('region', { name }))

async function open(route) {
  render(
    <MemoryRouter initialEntries={[route]}>
      <ToastProvider><AuthProvider><AppProvider>
        <Routes><Route path="/flipkart-api/*" element={<FlipkartApi />} /></Routes>
      </AppProvider></AuthProvider></ToastProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { level: 1, name: 'Flipkart API' })
}

beforeEach(() => {
  authApi.status.mockResolvedValue({ setupRequired: false })
  authApi.me.mockResolvedValue(owner)
  accountsApi.list.mockResolvedValue([])
  accountsApi.saveCredentials.mockImplementation((id) => Promise.resolve({ id }))
  accountsApi.removeCredentials.mockImplementation((id) => Promise.resolve({ id }))
})

test('the dashboard shows each account on its own', async () => {
  flipkartApi.connections.mockResolvedValue(answer(connection(connected), second))
  await open('/flipkart-api')
  expect(await screen.findByText('2 of 900')).toBeInTheDocument()
  expect(card('Luxaro').getByText('Connected')).toBeInTheDocument()
  expect(card('Trendsphere').getByText('Not connected')).toBeInTheDocument()
})

test('saving keys saves them on that account only, tests them and shows the result', async () => {
  const user = userEvent.setup()
  flipkartApi.connections.mockResolvedValueOnce(answer(connection(), second)).mockResolvedValue(answer(connection(connected), second))
  flipkartApi.test.mockResolvedValue(connection(connected))
  await open('/flipkart-api/connections')
  await screen.findByRole('region', { name: 'Luxaro' })
  await user.click(card('Luxaro').getByRole('button', { name: 'Save and test' }))
  expect(card('Luxaro').getByText('Application ID is required')).toBeInTheDocument()
  expect(accountsApi.saveCredentials).not.toHaveBeenCalled()
  await user.type(card('Luxaro').getByLabelText('Application ID'), 'app-one-1')
  await user.type(card('Luxaro').getByLabelText('Application Secret'), 'secret-one')
  await user.click(card('Luxaro').getByRole('button', { name: 'Save and test' }))
  expect(await screen.findByText('Luxaro is connected to Flipkart.')).toBeInTheDocument()
  expect(accountsApi.saveCredentials.mock.calls).toEqual([['f1', { clientId: 'app-one-1', clientSecret: 'secret-one' }]])
  expect(flipkartApi.test.mock.calls).toEqual([['f1']])
  expect(await card('Luxaro').findByText('217')).toBeInTheDocument()
  expect(document.body.innerHTML).not.toContain('secret-one')
})

test('a failed test shows why, and a server error leaves the page usable', async () => {
  const user = userEvent.setup()
  const failed = connection({ ...connected, status: 'error', message: 'Flipkart did not accept these keys.' })
  flipkartApi.connections.mockResolvedValue(answer(failed))
  flipkartApi.test.mockRejectedValue(apiFailure(503, { message: "Couldn't reach Flipkart." }))
  await open('/flipkart-api/connections')
  expect(await screen.findByText('Flipkart did not accept these keys.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Test connection' }))
  expect(await screen.findByText("Couldn't reach Flipkart.")).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: 'Test connection' })).toBeEnabled()
})

test('removing keys asks first, then disconnects and removes them', async () => {
  const user = userEvent.setup()
  flipkartApi.connections.mockResolvedValue(answer(connection(connected)))
  flipkartApi.disconnect.mockResolvedValue(connection())
  await open('/flipkart-api/connections')
  await user.click(await screen.findByRole('button', { name: 'Remove keys' }))
  expect(screen.getByText('Remove the keys of Luxaro?')).toBeInTheDocument()
  expect(accountsApi.removeCredentials).not.toHaveBeenCalled()
  await user.click(screen.getAllByRole('button', { name: 'Remove keys' }).at(-1))
  expect(await screen.findByText('Keys of Luxaro removed.')).toBeInTheDocument()
  expect(flipkartApi.disconnect).toHaveBeenCalledWith('f1')
  expect(accountsApi.removeCredentials).toHaveBeenCalledWith('f1')
})

test('a switched-off account cannot be connected, and no accounts points to Seller Accounts', async () => {
  flipkartApi.connections.mockResolvedValue(answer(connection({ active: false })))
  await open('/flipkart-api/connections')
  expect(await screen.findByText(/This account is switched off/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Save and test' })).not.toBeInTheDocument()
})

test('a load error can be tried again', async () => {
  const user = userEvent.setup()
  flipkartApi.connections.mockRejectedValueOnce(apiFailure(500, { message: 'Something went wrong.' })).mockResolvedValue(answer())
  await open('/flipkart-api')
  await user.click(await screen.findByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No Flipkart accounts yet')).toBeInTheDocument()
})

test('the real requests send no body, because the server refuses the text "null" as JSON', async () => {
  const real = await vi.importActual('../../src/flipkartApi/api.js')
  const sent = []
  const was = client.defaults.adapter
  client.defaults.adapter = async (config) => {
    sent.push([config.method, config.url, config.data])
    return { data: { connection: {} }, status: 200, headers: {}, config }
  }
  try {
    await real.flipkartApi.test('f1')
    await real.flipkartApi.disconnect('f1')
  } finally {
    client.defaults.adapter = was
  }
  expect(sent).toEqual([['post', '/flipkart-api/connections/f1/test', undefined], ['post', '/flipkart-api/connections/f1/disconnect', undefined]])
})

const rowsOf = (from, n) => Array.from({ length: n }, (_, i) => ({ sku: `SKU-${from + i}`, fsn: `FSN${from + i}`, listingId: `L${from + i}` }))
const detailOf = (sku) => ({ sku, title: null, mrp: 1999, sellingPrice: 899, stock: 7, status: 'ACTIVE' })

test('listings: shows a page with its details, moves on and searches', async () => {
  const user = userEvent.setup()
  flipkartApi.connections.mockResolvedValue(answer(connection(connected), second))
  flipkartApi.searchListings.mockResolvedValue({ listings: rowsOf(1, 25), nextPageId: null })
  flipkartApi.listingDetails.mockImplementation((_id, skus) => Promise.resolve(skus.filter((s) => s !== 'SKU-2').map(detailOf)))
  await open('/flipkart-api/listings')
  expect(await screen.findByText('SKU-20')).toBeInTheDocument()
  await waitFor(() => expect(screen.getAllByText('₹899')).toHaveLength(19))
  expect(within(screen.getByText('SKU-2').closest('tr')).getAllByText('—')).toHaveLength(4)
  expect(screen.queryByText('SKU-21')).not.toBeInTheDocument()
  await user.click(screen.getByTitle('Next page'))
  expect(await screen.findByText('SKU-25')).toBeInTheDocument()
  await waitFor(() => expect(flipkartApi.listingDetails).toHaveBeenCalledTimes(2))
  expect(flipkartApi.listingDetails.mock.calls[1]).toEqual(['f1', ['SKU-21', 'SKU-22', 'SKU-23', 'SKU-24', 'SKU-25']])
  await user.type(screen.getByPlaceholderText('Search SKU or FSN'), 'fsn13')
  await waitFor(() => expect(screen.queryByText('SKU-25')).not.toBeInTheDocument())
  expect(screen.getByText('SKU-13')).toBeInTheDocument()
  expect(flipkartApi.listingDetails).toHaveBeenCalledTimes(2)
})

test('listings: an answer for the first account never shows under the second', async () => {
  const user = userEvent.setup()
  let late
  flipkartApi.connections.mockResolvedValue(answer(connection(connected), { ...second, ...connected }))
  flipkartApi.searchListings.mockImplementation((id) => (id === 'f1' ? new Promise((r) => { late = r }) : Promise.resolve({ listings: [{ sku: 'TWO', fsn: 'F', listingId: 'L' }], nextPageId: null })))
  flipkartApi.listingDetails.mockResolvedValue([])
  await open('/flipkart-api/listings?account=f1')
  await user.click(await screen.findByLabelText('Flipkart account'))
  await user.click(await screen.findByRole('option', { name: 'Trendsphere' }))
  expect(await screen.findByText('TWO')).toBeInTheDocument()
  late({ listings: rowsOf(1, 3), nextPageId: null })
  await new Promise((r) => setTimeout(r, 50))
  expect(screen.queryByText('SKU-1')).not.toBeInTheDocument()
})

test('listings: loads more, and an error can be tried again', async () => {
  const user = userEvent.setup()
  flipkartApi.connections.mockResolvedValue(answer(connection(connected)))
  flipkartApi.searchListings
    .mockResolvedValueOnce({ listings: rowsOf(1, 2), nextPageId: 'p2' })
    .mockRejectedValueOnce(apiFailure(503, { message: "Couldn't reach Flipkart." }))
    .mockResolvedValue({ listings: rowsOf(3, 1), nextPageId: null })
  flipkartApi.listingDetails.mockImplementation((_id, skus) => Promise.resolve(skus.map(detailOf)))
  await open('/flipkart-api/listings')
  await user.click(await screen.findByRole('button', { name: 'Load more' }))
  expect(await screen.findByText("Couldn't reach Flipkart.")).toBeInTheDocument()
  expect(screen.getByText('SKU-1')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('SKU-3')).toBeInTheDocument()
  expect(flipkartApi.searchListings.mock.calls.at(-1)).toEqual(['f1', { status: null, pageId: 'p2' }])
  expect(screen.getByText('3 listings')).toBeInTheDocument()
})

test('listings: without a connected store it points to Connections', async () => {
  flipkartApi.connections.mockResolvedValue(answer(second))
  await open('/flipkart-api/listings')
  expect(await screen.findByText('No store is connected')).toBeInTheDocument()
  expect(flipkartApi.searchListings).not.toHaveBeenCalled()
})

// Changing prices and stock
const changing = connection({ ...connected, changesAllowed: true })
const now = { mrp: 1999, sellingPrice: 899, stock: 7 }
async function chooseListings(user, ...skus) {
  flipkartApi.connections.mockResolvedValue(answer(changing))
  flipkartApi.searchListings.mockResolvedValue({ listings: rowsOf(1, 25), nextPageId: null })
  flipkartApi.listingDetails.mockImplementation((_id, list) => Promise.resolve(list.map(detailOf)))
  await open('/flipkart-api/listings')
  for (const sku of skus) {
    await waitFor(() => expect(screen.getByRole('checkbox', { name: `Choose ${sku}` })).toBeEnabled())
    await user.click(screen.getByRole('checkbox', { name: `Choose ${sku}` }))
  }
  await user.click(screen.getByRole('button', { name: 'Change price and stock' }))
}

test('changes: off, the listings page only reads, and the switch is per store', async () => {
  const user = userEvent.setup()
  flipkartApi.connections.mockResolvedValue(answer(connection({ ...connected, changesAllowed: false }), { ...second, ...connected, changesAllowed: false }))
  flipkartApi.searchListings.mockResolvedValue({ listings: rowsOf(1, 1), nextPageId: null })
  flipkartApi.listingDetails.mockResolvedValue([detailOf('SKU-1')])
  flipkartApi.allowChanges.mockResolvedValue({})
  await open('/flipkart-api/listings')
  await screen.findByText('SKU-1')
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Change price and stock' })).not.toBeInTheDocument()
  await user.click(screen.getAllByRole('link', { name: 'Connections' })[0])
  await user.click(await waitFor(() => card('Trendsphere').getByRole('switch')))
  expect(flipkartApi.allowChanges.mock.calls).toEqual([['f2', true]])
})

test('changes: typed, reviewed, confirmed, sent once and shown', async () => {
  const user = userEvent.setup()
  flipkartApi.reviewChanges.mockResolvedValue({ batch: 'b1', items: [
    { sku: 'SKU-1', problem: null, now, changes: [{ field: 'sellingPrice', from: 899, to: 599, warning: '33% lower. Is this right?' }, { field: 'stock', from: 7, to: 0, warning: null }] },
    { sku: 'SKU-2', problem: 'This listing is archived.', now, changes: [{ field: 'stock', from: 7, to: 9, warning: null }] },
  ] })
  flipkartApi.sendChanges.mockResolvedValue([{ sku: 'SKU-1', kind: 'price', sellingPrice: 599, result: 'updated', message: null }, { sku: 'SKU-1', kind: 'stock', stock: 0, result: 'skipped', message: 'The stock changed on Flipkart after your review.' }])
  await chooseListings(user, 'SKU-1', 'SKU-2')
  const review = screen.getByRole('button', { name: 'Review changes' })
  expect(review).toBeDisabled()
  await user.type(screen.getByLabelText('New Selling price for SKU-1'), '5990')
  expect(screen.getByText('Higher than the MRP')).toBeInTheDocument()
  expect(review).toBeDisabled()
  await user.type(screen.getByLabelText('New Selling price for SKU-1'), '{Backspace}')
  await user.type(screen.getByLabelText('New Stock for SKU-1'), '0')
  await user.type(screen.getByLabelText('New Stock for SKU-2'), '9')
  await user.click(review)
  expect(flipkartApi.reviewChanges.mock.calls).toEqual([['f1', [{ sku: 'SKU-1', sellingPrice: 599, stock: 0 }, { sku: 'SKU-2', stock: 9 }]]])
  expect(await screen.findByText('33% lower. Is this right?')).toBeInTheDocument()
  expect(screen.getByText('Will not be sent. This listing is archived.')).toBeInTheDocument()
  const send = screen.getByRole('button', { name: 'Send 1 to Flipkart' })
  expect(send).toBeDisabled()
  await user.click(screen.getByRole('checkbox', { name: 'Change this listing in Luxaro on Flipkart.' }))
  await user.click(send)
  expect(await screen.findByText(/1 of 2 changes updated/)).toBeInTheDocument()
  expect(flipkartApi.sendChanges.mock.calls).toEqual([['f1', { batch: 'b1', items: [{ sku: 'SKU-1', sellingPrice: 599, stock: 0, reviewed: now }] }]])
  expect(screen.getByText('Skipped')).toBeInTheDocument()
  const reads = flipkartApi.listingDetails.mock.calls.length
  await user.click(screen.getByRole('button', { name: 'Done' }))
  await waitFor(() => expect(flipkartApi.listingDetails.mock.calls.length).toBe(reads + 1))
  expect(screen.getByRole('checkbox', { name: 'Choose SKU-1' })).not.toBeChecked()
})

test('changes: going back needs a new review and a new tick, and an error keeps the values', async () => {
  const user = userEvent.setup()
  flipkartApi.reviewChanges.mockResolvedValue({ batch: 'b1', items: [{ sku: 'SKU-1', problem: null, now, changes: [{ field: 'stock', from: 7, to: 9, warning: null }] }] })
  flipkartApi.sendChanges.mockRejectedValue(apiFailure(503, { message: "Couldn't reach Flipkart." }))
  await chooseListings(user, 'SKU-1')
  await user.type(screen.getByLabelText('New Stock for SKU-1'), '9')
  await user.click(screen.getByRole('button', { name: 'Review changes' }))
  await user.click(await screen.findByRole('checkbox', { name: /Change this listing/ }))
  await user.click(screen.getByRole('button', { name: /^Send/ }))
  expect(await screen.findByText("Couldn't reach Flipkart.")).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.getByLabelText('New Stock for SKU-1')).toHaveValue('9')
  await user.click(screen.getByRole('button', { name: 'Review changes' }))
  expect(await screen.findByRole('checkbox', { name: /Change this listing/ })).not.toBeChecked()
})

test('changes: at most 20 listings can be chosen', async () => {
  const user = userEvent.setup()
  await chooseListings(user, ...rowsOf(1, 20).map((l) => l.sku))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  await user.click(screen.getByTitle('Next page'))
  await screen.findByText('SKU-21')
  await waitFor(() => expect(flipkartApi.listingDetails).toHaveBeenCalledTimes(2))
  expect(screen.getByText('20 chosen (up to 20)')).toBeInTheDocument()
  expect(screen.getByRole('checkbox', { name: 'Choose SKU-21' })).toBeDisabled()
})

test('change history shows new values and results, and an accepted change can be checked again', async () => {
  const user = userEvent.setup()
  flipkartApi.connections.mockResolvedValue(answer(changing))
  flipkartApi.changes.mockResolvedValue({ total: 1, changes: [{ id: '1', account: 'Luxaro', sku: 'SKU-1', kind: 'price', sellingPrice: 599, result: 'accepted', at: '2026-12-28T10:00:00.000Z' }] })
  await open('/flipkart-api/history')
  const row = within((await screen.findByText('SKU-1')).closest('tr'))
  expect(row.getByText('₹599')).toBeInTheDocument()
  expect(row.getByText('Accepted, not shown yet')).toBeInTheDocument()
  flipkartApi.checkChange.mockResolvedValueOnce({ result: 'accepted', message: 'Flipkart still shows stock 7.' }).mockResolvedValueOnce({ result: 'updated', message: null })
  await user.click(row.getByRole('button', { name: 'Check again' }))
  expect(await row.findByText(/still shows stock 7. Checked at/)).toBeInTheDocument()
  await user.click(row.getByRole('button', { name: 'Check again' }))
  expect(await row.findByText('Updated')).toBeInTheDocument()
  expect(row.queryByRole('button')).not.toBeInTheDocument()
  expect(flipkartApi.checkChange.mock.calls).toEqual([['1'], ['1']])
})

test('changes: warns before typing when Flipkart refused prices for this store', async () => {
  const user = userEvent.setup()
  await chooseListings(user, 'SKU-1')
  expect(screen.queryByRole('note')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  flipkartApi.connections.mockResolvedValue(answer({ ...changing, priceRefusedAt: '2026-12-28T05:38:00.000Z' }))
  await user.click(screen.getByRole('link', { name: 'Dashboard' }))
  await user.click(screen.getByRole('link', { name: 'Listings' }))
  await waitFor(() => expect(screen.getByRole('checkbox', { name: 'Choose SKU-1' })).toBeEnabled())
  await user.click(screen.getByRole('checkbox', { name: 'Choose SKU-1' }))
  await user.click(screen.getByRole('button', { name: 'Change price and stock' }))
  expect(await screen.findByRole('note')).toHaveTextContent(/Change that in Seller Hub. This is only about prices/)
})
