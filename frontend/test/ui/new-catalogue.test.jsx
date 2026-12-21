// New Catalogue: choose the seller accounts and the saree category, type each design once, then Save makes one
// file per account. Nothing is made when a SKU or photo clashes with a listing in any account.
import { describe, expect, test } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { builderApi, templatesApi } from '../../src/api/templates.js'
import { sareeCategoriesApi } from '../../src/api/sareeCategories.js'
import { account, apiFailure, renderApp } from './render.jsx'

const DRAFT_KEY = 'cm:new-catalogue-draft'
const user = () => userEvent.setup()
const field = (label, within_ = document.body) => within(within_).getAllByText(label, { selector: 'label' })[0].parentElement.querySelector('input, textarea')

const meeshoTemplate = {
  id: 'tm', marketplace: 'Meesho', name: 'Meesho Sarees', fileName: 'meesho-sarees.xlsx', maxRows: 50, updatedAt: '2026-12-01T00:00:00.000Z',
  columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName', options: [] },
    { header: 'SKU ID', source: 'row', rowField: 'sku', options: [], maxLength: 40 },
    { header: 'Meesho Price', source: 'row', rowField: 'price', options: [] },
    { header: 'MRP', source: 'row', rowField: 'mrp', options: [] },
    ...[1, 2, 3, 4].map((n) => ({ header: `Image ${n}`, source: 'row', rowField: `image${n}`, options: [] })),
    { header: 'Pattern', source: 'row', options: [] },
  ],
}
const silk = { id: 'cat1', name: 'Silk sarees', active: true, presets: [] }
const cotton = { id: 'cat2', name: 'Cotton sarees', active: true, presets: [] }

function setup({ templates = [meeshoTemplate], categories = [silk, cotton] } = {}) {
  templatesApi.list.mockResolvedValue(templates)
  sareeCategoriesApi.list.mockResolvedValue(categories)
}

const saveButton = () => screen.getByRole('button', { name: /Save & download/ })
const savedDraft = () => JSON.parse(localStorage.getItem(DRAFT_KEY))

describe('New Catalogue', () => {
  test('without seller accounts it says to add one first, and Save stays off', async () => {
    setup()
    await renderApp('/new-catalogue')
    expect(await screen.findByText(/No active seller accounts/)).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()
  })

  test('the only active account is ticked for you; Save waits for the category', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    await renderApp('/new-catalogue', { accounts: [ms, account({ marketplace: 'Flipkart', status: 'inactive' })] })
    expect(await screen.findByLabelText('Step 1 done')).toBeInTheDocument()
    expect(screen.getByText('Tick at least one seller account and choose the category above.')).toBeInTheDocument()
    expect(saveButton()).toBeDisabled()

    await user().click(screen.getByRole('button', { name: 'Silk sarees' }))
    expect(screen.getByLabelText('Step 2 done')).toBeInTheDocument()
    expect(saveButton()).toBeEnabled()
    expect(screen.getByText(/you get one file per account: 1 Meesho/)).toBeInTheDocument()
  })

  test('asks for the platform template when there is none yet', async () => {
    setup({ templates: [] })
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    const link = await screen.findByRole('link', { name: 'Upload it on Platform Templates' })
    expect(link).toHaveAttribute('href', '/templates')
    expect(link.parentElement).toHaveTextContent('No Meesho template yet.')
  })

  test('Save sends every saree for each chosen account, downloads the file and starts an empty form', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    builderApi.generateMulti.mockResolvedValue([{ id: 'nb1', batchCode: 'NC-0010', account: { label: ms.label }, rows: [{}, {}] }])
    await renderApp('/new-catalogue', { accounts: [ms] })
    await user().click(await screen.findByRole('button', { name: 'Silk sarees' }))

    const design = screen.getByRole('article', { name: 'Design 1' })
    await user().type(field('Product name', design), 'Royal Peacock Silk Saree')
    await user().type(field('Selling price (₹)', design), '899')
    await user().type(field('MRP (₹)', design), '2499')
    await user().type(field('SKU', design), 'PEACOCK - BLUE 001')
    await user().click(within(design).getByRole('button', { name: /Add another colour of this design/ }))
    const skus = within(design).getAllByText('SKU', { selector: 'label' }).map((l) => l.parentElement.querySelector('input'))
    expect(skus).toHaveLength(2)
    await user().type(skus[1], 'PEACOCK - RED 001')
    expect(screen.getByText(/1 design, 2 sarees/)).toBeInTheDocument()

    await user().click(saveButton())
    expect(builderApi.generateMulti).toHaveBeenCalledTimes(1)
    const body = builderApi.generateMulti.mock.calls[0][0]
    expect(body.categoryId).toBe('cat1')
    expect(body.groups).toHaveLength(1)
    expect(body.groups[0].templateId).toBe('tm')
    expect(body.groups[0].accountIds).toEqual([ms.id])
    expect(body.groups[0].rows.map((r) => [r.sku, r.productName, r.price, r.mrp])).toEqual([
      ['PEACOCK - BLUE 001', 'Royal Peacock Silk Saree', '899', '2499'],
      ['PEACOCK - RED 001', 'Royal Peacock Silk Saree', '899', '2499'],
    ])

    expect(await screen.findByText(`1 file ready: ${ms.label} (2). Downloading…`)).toBeInTheDocument()
    await waitFor(() => expect(savedDraft().designs[0].colours[0].sku).toBe(''))
    expect(screen.getByText(/1 design, 1 saree/)).toBeInTheDocument()
  })

  test('work in progress is kept in the browser and comes back after a refresh', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho' })
    const first = await renderApp('/new-catalogue', { accounts: [ms] })
    await user().click(await screen.findByRole('button', { name: 'Cotton sarees' }))
    await user().type(field('SKU'), 'COTTON - GREEN 002')
    await waitFor(() => expect(savedDraft()).toMatchObject({ categoryId: 'cat2', accountIds: [ms.id] }))
    first.unmount()

    await renderApp('/new-catalogue', { accounts: [ms] })
    await waitFor(() => expect(field('SKU')).toHaveValue('COTTON - GREEN 002'))
    expect(screen.getByLabelText('Step 2 done')).toBeInTheDocument()
  })

  test('a SKU already used blocks Save and is shown on that colour', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    builderApi.generateMulti.mockRejectedValue(apiFailure(409, { message: '1 SKU is already used.' }, {
      duplicates: [{ row: 0, message: 'PEACOCK - BLUE 001 is already live on Kanchi Weaves (Meesho).' }],
      problems: [],
    }))
    await renderApp('/new-catalogue', { accounts: [ms] })
    await user().click(await screen.findByRole('button', { name: 'Silk sarees' }))
    await user().type(field('SKU'), 'PEACOCK - BLUE 001')
    await user().click(saveButton())

    expect(await screen.findByText(/Nothing was made for any account/)).toBeInTheDocument()
    expect(screen.getByText(/1 SKU or main photo clash found/)).toBeInTheDocument()
    expect(screen.getByText(/PEACOCK - BLUE 001 is already live on Kanchi Weaves/)).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Design 1' }).className).toMatch(/border-red-300/)
    expect(builderApi.batchFileUrl).not.toHaveBeenCalled()
  })

  test('a missing price from the form check is shown once on the design', async () => {
    setup()
    builderApi.generateMulti.mockRejectedValue(apiFailure(400, { message: 'Check the marked fields.', fields: { 'groups.0.rows.0.price': 'Price is required', 'groups.0.rows.1.price': 'Price is required' } }))
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    await user().click(await screen.findByRole('button', { name: 'Silk sarees' }))
    const design = screen.getByRole('article', { name: 'Design 1' })
    await user().click(within(design).getByRole('button', { name: /Add another colour of this design/ }))
    await user().click(saveButton())
    expect(await screen.findByText('Check the marked fields.')).toBeInTheDocument()
    expect(within(design).getAllByText(/Price is required/)).toHaveLength(1)
  })

  test('Clear form asks first, then empties every design', async () => {
    setup()
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    await user().type(await screen.findByPlaceholderText('e.g. NEW MORLO - BLUE 004'), 'TO-BE-CLEARED')
    await user().click(screen.getByRole('button', { name: /Add another design/ }))
    expect(screen.getByRole('article', { name: 'Design 2' })).toBeInTheDocument()

    await user().click(screen.getByRole('button', { name: /Clear form/ }))
    const dialog = screen.getByRole('heading', { name: 'Clear the form?' }).closest('div.relative')
    await user().click(within(dialog).getByRole('button', { name: 'Clear form' }))
    expect(screen.queryByRole('article', { name: 'Design 2' })).not.toBeInTheDocument()
    expect(field('SKU')).toHaveValue('')
    expect(screen.getByText('Form cleared.')).toBeInTheDocument()
  })

  test('Meesho and Flipkart together: one group per platform, Flipkart with its own price when asked', async () => {
    const flipkartTemplate = {
      id: 'tf', marketplace: 'Flipkart', name: 'Flipkart Sarees', fileName: 'C_sari_FK_REQ1.xlsx', maxRows: 50,
      columns: [
        { header: 'Seller SKU ID', source: 'row', rowField: 'sku', options: [], maxLength: 64 },
        { header: 'Your selling price (INR)', source: 'row', rowField: 'price', options: [] },
        { header: 'MRP (INR)', source: 'row', rowField: 'mrp', options: [] },
        ...[1, 2, 3, 4, 5, 6].map((n) => ({ header: `Image ${n}`, source: 'row', rowField: `image${n}`, options: [] })),
      ],
    }
    setup({ templates: [meeshoTemplate, flipkartTemplate] })
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    const fk = account({ marketplace: 'Flipkart', storeName: 'Banaras House' })
    builderApi.generateMulti.mockResolvedValue([
      { id: 'nb1', batchCode: 'NC-0011', account: { label: ms.label }, rows: [{}] },
      { id: 'nb2', batchCode: 'NC-0012', account: { label: fk.label }, rows: [{}] },
    ])
    await renderApp('/new-catalogue', { accounts: [ms, fk] })
    await user().click(await screen.findByRole('button', { name: /Kanchi Weaves/ }))
    await user().click(screen.getByRole('button', { name: /Banaras House/ }))
    await user().click(screen.getByRole('button', { name: 'Silk sarees' }))
    expect(screen.getByText(/1 Meesho and 1 Flipkart \(in one zip\)/)).toBeInTheDocument()

    const design = screen.getByRole('article', { name: 'Design 1' })
    const [meeshoPrice, flipkartPrice] = within(design).getAllByText('Selling price (₹)', { selector: 'label' }).map((l) => l.parentElement.querySelector('input'))
    await user().type(meeshoPrice, '899')
    expect(flipkartPrice).toBeDisabled()
    expect(flipkartPrice).toHaveValue('899')
    await user().click(within(design).getByRole('checkbox', { name: 'Same as Meesho' }))
    await user().clear(flipkartPrice)
    await user().type(flipkartPrice, '999')
    await user().type(field('SKU', design), 'PEACOCK - BLUE 001')
    await user().click(saveButton())

    const { groups } = builderApi.generateMulti.mock.calls[0][0]
    expect(groups.map((g) => [g.templateId, g.accountIds, g.rows[0].sku, g.rows[0].price])).toEqual([
      ['tm', [ms.id], 'PEACOCK - BLUE 001', '899'],
      ['tf', [fk.id], 'PEACOCK - BLUE 001', '999'],
    ])
    expect(builderApi.zipUrl).toHaveBeenCalledWith(['nb1', 'nb2'])
  })
  test('Audit a live Flipkart listing reads a saved product page and shows the audit', async () => {
    setup()
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    await user().click(await screen.findByRole('button', { name: /Audit a live Flipkart listing/ }))
    const html = `<html><body><h1>Trendsphere Saree</h1><div>₹749</div><div>₹749</div><div>Be the first to review this product</div>
      <table><tr><td>Fabric</td><td><ul><li>Art Silk</li></ul></td></tr><tr><td>Type</td><td><ul><li>Banarasi</li></ul></td></tr></table></body></html>`
    await user().upload(screen.getByLabelText('Saved Flipkart product page'), new File([html], 'saree.html', { type: 'text/html' }))
    expect(await screen.findByText('1. Executive summary')).toBeInTheDocument()
    expect(screen.getAllByText(/The listing has no ratings yet/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/doesn't have the fabric \(Art Silk\) and the type \(Banarasi\)/).length).toBeGreaterThan(0)
    expect(screen.getByText('art silk saree for women')).toBeInTheDocument()
    expect(screen.getByText('7. What to fix, most important first')).toBeInTheDocument()
  })

  test('Audit a live Flipkart listing compares your page with competitor pages', async () => {
    setup()
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    await user().click(await screen.findByRole('button', { name: /Audit a live Flipkart listing/ }))
    const fkPage = (title, price, specs) => `<html><body><h1>${title}</h1><div>₹${price}</div><div>₹2,999</div><div>50% off</div>
      <table>${specs.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table></body></html>`
    expect(screen.queryByLabelText('Saved competitor product pages')).not.toBeInTheDocument()
    await user().upload(screen.getByLabelText('Saved Flipkart product page'), new File([fkPage('Trendsphere Art Silk Saree', '1,499', [['Fabric', 'Art Silk']])], 'mine.html', { type: 'text/html' }))
    await user().upload(await screen.findByLabelText('Saved competitor product pages'), [
      new File([fkPage('Mimosa Kanjivaram Art Silk Saree', '999', [['Fabric', 'Art Silk'], ['Border Details', 'Zari']])], 'mimosa.html', { type: 'text/html' }),
      new File([fkPage('Sareemall Banarasi Art Silk Saree', '1,099', [['Fabric', 'Art Silk']])], 'sareemall.html', { type: 'text/html' }),
    ])
    expect(await screen.findByText('Competitor analysis')).toBeInTheDocument()
    expect(screen.getByText('mimosa.html')).toBeInTheDocument()
    expect(screen.getByText('Your listing')).toBeInTheDocument()
    expect(screen.getByText(/Details they fill and you don't: Border Details/)).toBeInTheDocument()
    expect(screen.getByText('kanjivaram')).toBeInTheDocument()
    expect(screen.getAllByText(/above the competitors' average/).length).toBeGreaterThan(0)
    await user().click(screen.getByRole('button', { name: 'Remove mimosa.html' }))
    expect(screen.queryByText('kanjivaram')).not.toBeInTheDocument()
  })

  test('a new saree can be compared with competitor pages from its Flipkart listing check', async () => {
    const flipkartTemplate = {
      id: 'tf', marketplace: 'Flipkart', name: 'Flipkart Sarees', fileName: 'C_sari_FK_REQ1.xlsx', maxRows: 50,
      columns: [
        { header: 'Seller SKU ID', source: 'row', rowField: 'sku', options: [], maxLength: 64 },
        { header: 'Your selling price (INR)', source: 'row', rowField: 'price', options: [] },
        { header: 'MRP (INR)', source: 'row', rowField: 'mrp', options: [] },
        { header: 'Image 1', source: 'row', rowField: 'image1', options: [] },
        { header: 'Fabric', source: 'row', options: ['Art Silk', 'Cotton'], recommended: true },
      ],
    }
    setup({ templates: [flipkartTemplate] })
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Flipkart', storeName: 'Banaras House' })] })
    await user().click(await screen.findByRole('button', { name: 'Silk sarees' }))
    const design = screen.getByRole('article', { name: 'Design 1' })
    await user().type(within(design).getAllByText('Selling price (₹)', { selector: 'label' })[0].parentElement.querySelector('input'), '1499')
    await user().click(within(design).getByRole('button', { name: /Compare with competitors/ }))
    const dialog = await screen.findByText('Compare this saree with competitors')
    expect(dialog).toBeInTheDocument()
    const rival = `<html><body><h1>Mimosa Kanjivaram Art Silk Saree</h1><div>₹999</div><div>₹2,999</div><div>66% off</div>
      <table><tr><td>Fabric</td><td>Art Silk</td></tr><tr><td>Border Details</td><td>Zari</td></tr></table></body></html>`
    await user().upload(screen.getByLabelText('Saved competitor product pages'), new File([rival], 'mimosa.html', { type: 'text/html' }))
    expect(await screen.findByText('Competitor analysis')).toBeInTheDocument()
    expect(screen.getByText('This saree')).toBeInTheDocument()
    expect(screen.getByText('kanjivaram')).toBeInTheDocument()
    expect(screen.getAllByText(/above the competitors' average/).length).toBeGreaterThan(0)
  })

  test('Audit a live Flipkart listing refuses a file that is not a web page', async () => {
    setup()
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    await user().click(await screen.findByRole('button', { name: /Audit a live Flipkart listing/ }))
    await user().upload(screen.getByLabelText('Saved Flipkart product page'), new File(['just text'], 'notes.html', { type: 'text/html' }))
    expect(await screen.findByText(/notes.html is not a saved web page/)).toBeInTheDocument()
  })
})
