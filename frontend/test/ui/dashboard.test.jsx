// Dashboard (Phase 6): real numbers from the database, the marketplace and account filters, the per-account panels
// and the recent upload activity.
import { describe, expect, test } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { productsApi } from '../../src/api/products.js'
import { cataloguesApi } from '../../src/api/catalogues.js'
import { draftsApi } from '../../src/api/drafts.js'
import { listingsApi } from '../../src/api/listings.js'
import { builderApi } from '../../src/api/templates.js'
import { account, apiFailure, renderApp } from './render.jsx'
import { noUploads } from './setup.js'

const meesho = account({ marketplace: 'Meesho', storeName: 'Trend Meesho' })
const flipkart = account({ marketplace: 'Flipkart', storeName: 'Trend Flipkart' })
const paused = account({ marketplace: 'Flipkart', storeName: 'Old Flipkart', status: 'inactive' })
const accounts = [meesho, flipkart, paused]

function database() {
  productsApi.list.mockImplementation(async (params) => ({ products: [], total: params?.listed === 'no' ? 5 : 12, page: 1, limit: 1, fabrics: [] }))
  cataloguesApi.list.mockResolvedValue({ catalogues: [], total: 3, page: 1, limit: 1, counts: { All: 3, Ready: 2, Draft: 1 } })
  listingsApi.summary.mockResolvedValue([
    { accountId: meesho.id, status: 'Uploaded', count: 40 },
    { accountId: meesho.id, status: 'Rejected', count: 2 },
    { accountId: meesho.id, status: 'Pending', count: 6 },
    { accountId: flipkart.id, status: 'Uploaded', count: 25 },
    { accountId: flipkart.id, status: 'Processing', count: 1 },
    { accountId: flipkart.id, status: 'Duplicate', count: 3 },
  ])
  // Asked per marketplace: Meesho has every file but one.
  builderApi.uploads.mockImplementation(async ({ marketplace }) => (marketplace === 'Flipkart' ? {
    ...noUploads(),
    counts: { ...noUploads().counts, 'Not uploaded': 1 },
    activity: [{ batchId: 'b2', batchCode: 'NC-0006', marketplace: 'Flipkart', account: flipkart.label, type: 'uploaded', at: '2026-12-12T09:00:00.000Z' }],
  } : {
    ...noUploads(),
    counts: { 'Not uploaded': 0, 'Waiting for QC': 2, 'Needs fixing': 1, 'Partly live': 0, Live: 4 },
    activity: [
      { batchId: 'b1', batchCode: 'NC-0007', marketplace: 'Meesho', account: meesho.label, type: 'qc-result', text: '3 live, 1 refused', at: '2026-12-13T10:00:00.000Z' },
    ],
  }))
}

const card = (label) => within(screen.getByRole('region', { name: 'Your numbers' })).getByRole('link', { name: new RegExp(`^${label}\\s*\\d`) })

async function chooseOption(placeholder, option) {
  const user = userEvent.setup()
  await user.click(screen.getByText(placeholder))
  await user.click(await screen.findByRole('option', { name: option }))
}

describe('Dashboard', () => {
  test('shows the numbers from the database on its cards', async () => {
    database()
    await renderApp('/dashboard', { accounts })
    await waitFor(() => expect(card('Products')).toHaveTextContent('12'))
    expect(card('Products')).toHaveTextContent('5 not live anywhere')
    await waitFor(() => expect(card('Catalogue files')).toHaveTextContent('8'))
    expect(card('Catalogue files')).toHaveTextContent('7 Meesho, 1 Flipkart')
    expect(card('Saree records')).toHaveTextContent('2 ready, 1 draft')
    expect(card('Seller accounts')).toHaveTextContent('3')
    expect(card('Seller accounts')).toHaveTextContent('2 active')
    expect(card('Live listings')).toHaveTextContent('65')
    expect(card('Failed or rejected')).toHaveTextContent('2')
    expect(card('Pending')).toHaveTextContent('7')
    expect(card('Marked duplicate')).toHaveTextContent('3')
    expect(productsApi.list).toHaveBeenCalledWith({ limit: 1, listed: 'no' })
  })

  test('the marketplace filter changes the listing numbers only, and Reset clears it', async () => {
    database()
    await renderApp('/dashboard', { accounts })
    await waitFor(() => expect(card('Live listings')).toHaveTextContent('65'))

    await chooseOption('All marketplaces', 'Meesho')
    await waitFor(() => expect(card('Live listings')).toHaveTextContent('40'))
    expect(card('Pending')).toHaveTextContent('6')
    expect(card('Marked duplicate')).toHaveTextContent('0')
    expect(card('Products')).toHaveTextContent('12') // never filtered
    expect(builderApi.uploads).toHaveBeenLastCalledWith({ limit: 5, account: '', marketplace: 'Meesho' })
    const panel = screen.getByRole('heading', { name: 'Live listings by account' }).closest('section')
    expect(within(panel).queryByText(flipkart.label)).not.toBeInTheDocument()

    await userEvent.setup().click(screen.getByRole('button', { name: /reset/i }))
    await waitFor(() => expect(card('Live listings')).toHaveTextContent('65'))
  })

  test('the account filter narrows the numbers to one seller account', async () => {
    database()
    await renderApp('/dashboard', { accounts })
    await waitFor(() => expect(card('Live listings')).toHaveTextContent('65'))
    await chooseOption('All seller accounts', flipkart.label)
    await waitFor(() => expect(card('Live listings')).toHaveTextContent('25'))
    expect(card('Failed or rejected')).toHaveTextContent('0')
    expect(builderApi.uploads).toHaveBeenLastCalledWith({ limit: 5, account: flipkart.id, marketplace: '' })
  })

  test('what is waiting comes first, and each line opens the page where it is done', async () => {
    database()
    draftsApi.list.mockResolvedValue([{ id: 'd1' }])
    await renderApp('/dashboard', { accounts })
    const todo = within((await screen.findByRole('heading', { name: 'Waiting for you' })).closest('section'))
    expect(await todo.findByRole('link', { name: /1 file with refused sarees/ })).toHaveAttribute('href', '/catalogues?status=Needs+fixing')
    expect(todo.getByRole('link', { name: /1 file to upload/ })).toHaveAttribute('href', '/catalogues?status=Not+uploaded')
    expect(todo.getByRole('link', { name: /2 files waiting for QC/ })).toHaveAttribute('href', '/catalogues?status=Waiting+for+QC')
    expect(todo.getByRole('link', { name: /2 failed or rejected listings/ })).toHaveAttribute('href', `/listings?account=${meesho.id}`)
    expect(await todo.findByRole('link', { name: /1 unfinished draft/ })).toHaveAttribute('href', '/new-catalogue?drafts=1')
    expect(screen.getByRole('link', { name: '2 refused' })).toHaveAttribute('href', `/listings?account=${meesho.id}`)
  })

  test('shows the recent activity of both marketplaces, the newest first', async () => {
    database()
    await renderApp('/dashboard', { accounts })
    const newest = await screen.findByText(/QC result read: 3 live, 1 refused/)
    const older = screen.getByText(/Marked uploaded/)
    expect(newest.compareDocumentPosition(older) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  test('an empty database shows zeros, no activity and a link to add an account', async () => {
    await renderApp('/dashboard')
    await waitFor(() => expect(card('Products')).toHaveTextContent('0'))
    expect(screen.getByText('No activity yet')).toBeInTheDocument()
    expect(await screen.findByText('Nothing needs attention.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Add one' })).toHaveAttribute('href', '/accounts')
  })

  test('Products not live anywhere opens Products filtered to them', async () => {
    database()
    await renderApp('/dashboard', { accounts })
    await userEvent.setup().click(await screen.findByRole('link', { name: /5 products not live anywhere/ }))
    expect(await screen.findByRole('heading', { name: 'Products' })).toBeInTheDocument()
    await waitFor(() => expect(productsApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ listed: 'no' })))
  })

  test('says so when the numbers cannot be loaded', async () => {
    listingsApi.summary.mockRejectedValue(apiFailure(500, { message: 'Database is not connected.' }))
    await renderApp('/dashboard', { accounts })
    expect(await screen.findByText('Database is not connected.')).toBeInTheDocument()
  })
})
