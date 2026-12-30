// Best seller style on New Catalogue, step 4: pick a title that sells well, check the details, approve, insert.
import { describe, expect, test } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { bestSellerTitlesApi, builderApi, templatesApi } from '../../src/api/templates.js'
import { sareeCategoriesApi } from '../../src/api/sareeCategories.js'
import { account, renderApp } from './render.jsx'

const values = { 'Saree Fabric': 'Soft Silk', 'Print or Pattern Type': 'Peacock', Pattern: 'Zari Woven', 'Border Width': 'Big Border', Blouse: 'Running Blouse', Occasion: 'Party' }
const template = {
  id: 'tm', marketplace: 'Meesho', name: 'Meesho Sarees', fileName: 'm.xlsx', maxRows: 50, updatedAt: '2026-12-01T00:00:00.000Z',
  columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName', options: [] }, { header: 'SKU ID', source: 'row', rowField: 'sku', options: [] },
    { header: 'Meesho Price', source: 'row', rowField: 'price', options: [] }, { header: 'MRP', source: 'row', rowField: 'mrp', options: [] }, { header: 'Image 1', source: 'row', rowField: 'image1', options: [] },
    { header: 'Color', source: 'row', options: [] }, { header: 'Product Description', source: 'row', options: [] },
    ...Object.keys(values).map((header) => ({ header, source: 'category', options: [] })),
  ],
}
const user = () => userEvent.setup()
const savedDesign = () => JSON.parse(localStorage.getItem('cm:new-catalogue-draft')).designs[0]

async function openWindow() {
  templatesApi.list.mockResolvedValue([template])
  sareeCategoriesApi.list.mockResolvedValue([{ id: 'c1', name: 'Silk sarees', active: true, presets: [{ template: 'tm', values }] }])
  builderApi.batches.mockResolvedValue([])
  await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })] })
  const next = () => screen.getByRole('button', { name: /^Continue/ })
  await waitFor(() => expect(next()).toBeEnabled())
  await user().click(next())
  await user().click(await screen.findByRole('button', { name: 'Meesho: New catalogue' }))
  await user().click(next())
  await user().click(await screen.findByRole('button', { name: 'Silk sarees' }))
  await user().click(next())
  await user().click(await screen.findByRole('button', { name: 'Write in best seller style' }))
  return screen.findByLabelText('Title')
}

describe('Best seller style', () => {
  test('writes from the category details, follows corrections, and fills the form only when approved', async () => {
    const title = await openWindow()
    expect(title).toHaveValue('Soft Silk Saree Peacock Zari Woven Big Border with Running Blouse | Party Wear')
    expect(screen.getByText(/no Color picked/)).toBeInTheDocument()
    const design = screen.getByLabelText('Main design')
    await user().clear(design)
    await user().type(design, 'Lotus')
    expect(title).toHaveValue('Soft Silk Saree Lotus Zari Woven Big Border with Running Blouse | Party Wear')
    await user().click(screen.getByRole('button', { name: 'Follow New Morlo 001' }))
    expect(title).toHaveValue('Lotus Soft Silk Saree with Zari Woven Design')
    expect(savedDesign().productName).toBe('')
    await user().click(screen.getByRole('button', { name: /Approve and insert/ }))
    await waitFor(() => expect(savedDesign().productName).toBe('Lotus Soft Silk Saree with Zari Woven Design'))
    expect(savedDesign().extra['Product Description']).toMatch(/lotus zari woven design/)

    // The final text shows what the file gets, whoever wrote it.
    const final = screen.getByRole('region', { name: 'Final text for the file' })
    expect(within(final).getByText('Lotus Soft Silk Saree with Zari Woven Design')).toBeInTheDocument()
    expect(within(final).getByText(/lotus zari woven design/)).toBeInTheDocument()

    // Opens again as it was left, and asks before it replaces text.
    await user().click(screen.getByRole('button', { name: 'Write in best seller style' }))
    expect(await screen.findByLabelText('Main design')).toHaveValue('Lotus')
    await user().click(screen.getByRole('button', { name: 'Follow NEW MORLO 006' }))
    await user().click(screen.getByRole('button', { name: /Approve and insert/ }))
    await user().click(await screen.findByRole('button', { name: 'Replace and insert' }))
    await waitFor(() => expect(savedDesign().productName).toMatch(/^Soft Silk Saree Lotus/))
  })

  test('another title can be added; one that can\'t be read is refused', async () => {
    const title = await openWindow()
    const box = screen.getByLabelText('Add another title that sells well')
    await user().type(box, 'Nice saree')
    await user().click(screen.getByRole('button', { name: 'Add title' }))
    expect(screen.getByRole('alert')).toHaveTextContent('could not be read')
    expect(bestSellerTitlesApi.save).not.toHaveBeenCalled()
    const mine = 'Party Wear Floral Georgette Saree with Lace Border'
    bestSellerTitlesApi.save.mockResolvedValue([mine])
    await user().clear(box)
    await user().type(box, mine)
    await user().click(screen.getByRole('button', { name: 'Add title' }))
    const card = await screen.findByRole('button', { name: `Follow ${mine}` })
    expect(card).toHaveAttribute('aria-pressed', 'true')
    expect(within(card).getByText('Your title')).toBeInTheDocument()
    expect(title).toHaveValue('Party Wear Peacock Soft Silk Saree with Big Border')
  })
})
