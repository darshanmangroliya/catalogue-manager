// Screens for the user guide's decisions D2 (an account with no listings imported) and D3 (sarees from
// New Catalogue in Products). D4 (Release) is in upload-history.test.jsx.
import { describe, expect, test } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import DuplicateResultsTable, { DuplicateSummary } from '../../src/components/DuplicateResultsTable.jsx'
import { productsApi } from '../../src/api/products.js'
import { account, renderApp } from './render.jsx'

const result = (patch = {}) => ({
  key: `c1:${patch.accountId || 'a1'}`,
  catalogueId: 'c1',
  catalogueCode: 'CAT-2001',
  catalogueStatus: 'Ready',
  productName: 'Banarasi silk saree',
  sku: 'SR-BNR-001',
  accountId: 'a1',
  accountLabel: 'Trendsphere',
  marketplace: 'Meesho',
  accountListings: 12,
  status: 'New Catalogue',
  action: 'Allow',
  reasons: [],
  detail: 'Not found in this account',
  noListings: false,
  ...patch,
})

const show = (rows) => render(<MemoryRouter><DuplicateSummary rows={rows} /><DuplicateResultsTable rows={rows} /></MemoryRouter>)

describe('Duplicate Check: an account with no listings imported', () => {
  test('says "No listings imported yet" with an Import button, never "New"', () => {
    show([result(), result({ key: 'c1:a2', accountId: 'a2', accountLabel: 'Luxaro', accountListings: 0, noListings: true })])
    const line = screen.getByText('Luxaro').closest('li')
    expect(within(line).getByText('No listings imported yet')).toBeInTheDocument()
    expect(within(line).queryByText('New')).not.toBeInTheDocument()
    expect(within(line).getByRole('link', { name: 'Import' })).toHaveAttribute('href', '/listings?account=a2')
    // The account with listings is still plainly New.
    expect(within(screen.getByText('Trendsphere').closest('li')).getByText('New')).toBeInTheDocument()
    // The banner doesn't call it safe without data.
    expect(screen.getByText(/No duplicates found, but one account has no listings imported yet/)).toBeInTheDocument()
    expect(screen.queryByText('No duplicates found')).not.toBeInTheDocument()
    expect(screen.getByText('New in 1 of 2')).toBeInTheDocument()
  })

  test('with listings everywhere the banner stays green', () => {
    show([result()])
    expect(screen.getByText('No duplicates found')).toBeInTheDocument()
    expect(screen.queryByText('No listings imported yet')).not.toBeInTheDocument()
  })
})

describe('Products: sarees saved on New Catalogue', () => {
  test('show with their main photo and where they came from', async () => {
    const meesho = account({ marketplace: 'Meesho', storeName: 'Trend Meesho' })
    productsApi.list.mockResolvedValue({
      products: [{
        id: 'p1', productCode: 'PRD-1001', name: 'Royal Peacock Saree', sku: 'DOT - BLUE 001', colour: 'Blue', colourHex: null,
        price: 809, mrp: 1999, fabric: null, catalogue: null, origin: 'newCatalogue', mainPhoto: 'https://x.test/main.jpg',
        listings: [{ id: 'l1', accountId: meesho.id, status: 'Pending' }],
      }],
      total: 1, page: 1, limit: 25, fabrics: [],
    })
    await renderApp('/products', { accounts: [meesho] })
    expect(await screen.findByText('Royal Peacock Saree')).toBeInTheDocument()
    expect(screen.getByText('From New Catalogue')).toBeInTheDocument()
    const row = screen.getByText('Royal Peacock Saree').closest('tr')
    expect(row.querySelector('img')).toHaveAttribute('src', 'https://x.test/main.jpg')
  })
})
