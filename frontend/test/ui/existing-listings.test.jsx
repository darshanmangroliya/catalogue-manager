// Existing Listings: import a Meesho sheet (Excel) or a Flipkart file (CSV), and see Meesho's own statuses.
import { describe, expect, test } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { listingsApi } from '../../src/api/listings.js'
import { account, renderApp } from './render.jsx'

const preview = (patch = {}) => ({
  dryRun: true, total: 1, new: 1, updated: 0, unchanged: 0, linked: 0, reconciled: 0, errors: 0, warnings: 0,
  notInFile: { count: 0, sample: [] }, ignoredColumns: [], sheet: 'Inventory', otherSheets: [], otherStore: null,
  rows: [{ row: 2, sellerSku: 'DOT - BLUE 001', listingId: '900001', title: null, action: 'new', status: 'Uploaded', panelStatus: 'Paused', error: null, warning: null, linkedTo: null }],
  ...patch,
})

describe('Existing Listings', () => {
  test('a Meesho Excel sheet is previewed with its status, and the other store is named', async () => {
    const meesho = account({ marketplace: 'Meesho', storeName: 'Luxaro' })
    listingsApi.importCsv.mockResolvedValue(preview({ otherStore: { label: 'Trendsphere', count: 1 }, otherSheets: ['Paused items'], statusFromStock: true, joinedRows: 3 }))
    await renderApp('/listings', { accounts: [meesho] })
    const user = userEvent.setup()
    await user.click((await screen.findAllByRole('button', { name: 'Import file' }))[0])
    await screen.findByText(/^Import existing listings/)
    const dialog = screen
    expect(dialog.getByText('2. Leave the file as it is')).toBeInTheDocument()

    const file = new File(['x'], 'inventory.xlsx')
    await user.upload(dialog.getByLabelText('Listings file'), file)
    await waitFor(() => expect(listingsApi.importCsv).toHaveBeenCalledWith(meesho.id, file, true))
    expect(await dialog.findByText('Paused')).toBeInTheDocument()
    expect(dialog.getByText(/already belongs to Trendsphere/)).toBeInTheDocument()
    expect(dialog.getByText(/doesn't say which listings are paused or blocked/)).toBeInTheDocument()
    expect(dialog.getByText(/3 extra size rows/)).toBeInTheDocument()
    expect(dialog.getByText(/Not read: Paused items/)).toBeInTheDocument()
  })

  test('the list shows the panel status of a Meesho listing', async () => {
    listingsApi.list.mockResolvedValue({ total: 1, page: 1, limit: 50, listings: [{ id: 'l1', sellerSku: 'DOT - PINK 001', listingId: '900001', status: 'Uploaded', panelStatus: 'Blocked', source: 'imported', catalogue: null }] })
    await renderApp('/listings', { accounts: [account({ marketplace: 'Meesho' })] })
    expect(await screen.findByText('Blocked')).toBeInTheDocument()
    expect(screen.queryByText('Uploaded')).not.toBeInTheDocument()
  })

  test('Flipkart still asks for a CSV file', async () => {
    await renderApp('/listings', { accounts: [account({ marketplace: 'Flipkart' })] })
    await userEvent.setup().click((await screen.findAllByRole('button', { name: 'Import file' }))[0])
    await screen.findByText(/^Import existing listings/)
    const dialog = screen
    expect(dialog.getByRole('button', { name: 'Choose CSV file' })).toBeInTheDocument()
    expect(dialog.getByLabelText('Listings file')).toHaveAttribute('accept', '.csv,text/csv')
  })
})
