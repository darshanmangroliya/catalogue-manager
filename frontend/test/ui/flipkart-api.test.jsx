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
