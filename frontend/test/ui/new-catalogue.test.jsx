// New Catalogue as a step-by-step wizard: 1 marketplace & accounts, 2 New or Existing per marketplace, 3 catalogue
// details, 4 sarees & photos, 5 review & generate. A step opens only when every step before it is complete.
import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { builderApi, templatesApi } from '../../src/api/templates.js'
import { sareeCategoriesApi } from '../../src/api/sareeCategories.js'
import { draftsApi } from '../../src/api/drafts.js'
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
const flipkartTemplate = {
  id: 'tf', marketplace: 'Flipkart', name: 'Flipkart Sarees', fileName: 'C_sari_FK_REQ1.xlsx', maxRows: 50,
  columns: [
    { header: 'Seller SKU ID', source: 'row', rowField: 'sku', options: [], maxLength: 64 },
    { header: 'Your selling price (INR)', source: 'row', rowField: 'price', options: [] },
    { header: 'MRP (INR)', source: 'row', rowField: 'mrp', options: [] },
    ...[1, 2, 3, 4, 5, 6].map((n) => ({ header: `Image ${n}`, source: 'row', rowField: `image${n}`, options: [] })),
    { header: 'Fabric', source: 'row', options: ['Art Silk', 'Cotton'], recommended: true },
  ],
}
const silk = { id: 'cat1', name: 'Silk sarees', active: true, presets: [] }
const cotton = { id: 'cat2', name: 'Cotton sarees', active: true, presets: [] }

function setup({ templates = [meeshoTemplate], categories = [silk, cotton], batches = [] } = {}) {
  templatesApi.list.mockResolvedValue(templates)
  sareeCategoriesApi.list.mockResolvedValue(categories)
  builderApi.batches.mockResolvedValue(batches)
}

const continueButton = () => screen.getByRole('button', { name: /^Continue/ })
const savedDraft = () => JSON.parse(localStorage.getItem(DRAFT_KEY))
const stepHeading = (name) => screen.findByRole('heading', { level: 2, name })

// Meesho only, one account (picked for you): New catalogue, Silk sarees, then step 4.
async function toSarees() {
  await user().click(continueButton())
  await user().click(await screen.findByRole('button', { name: 'Meesho: New catalogue' }))
  await user().click(continueButton())
  await user().click(await screen.findByRole('button', { name: 'Silk sarees' }))
  await user().click(continueButton())
  await stepHeading('Sarees & photos')
  return screen.getByRole('article', { name: 'Design 1' })
}

async function fillSaree(design, { name = 'Royal Peacock Silk Saree', price = '899', mrp = '2499', sku = 'PEACOCK - BLUE 001', photo = 'https://res.cloudinary.com/x/peacock.jpg' } = {}) {
  if (name) await user().type(field('Product name', design), name)
  await user().type(field('Selling price (₹)', design), price)
  await user().type(field('MRP (₹)', design), mrp)
  await user().type(field('SKU', design), sku)
  if (photo) {
    await user().click(within(design).getAllByRole('button', { name: /Paste link/ })[0])
    await user().type(screen.getByRole('textbox', { name: /Image links/ }), photo)
    await user().click(screen.getByRole('button', { name: 'Add photo' }))
  }
}

describe('New Catalogue wizard', () => {
  test('without seller accounts it says to add one first, and Continue stays off', async () => {
    setup()
    await renderApp('/new-catalogue')
    expect((await screen.findAllByText(/No active seller accounts/)).length).toBeGreaterThan(0)
    expect(continueButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: /Step 2, Catalogue type: locked/ })).toBeDisabled()
  })

  test('only the picked marketplace\'s accounts are shown; later steps stay locked until each step is complete', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    const fk = account({ marketplace: 'Flipkart', storeName: 'Banaras House' })
    await renderApp('/new-catalogue', { accounts: [ms, fk] })
    expect(await screen.findByText(/Pick Meesho, Flipkart or both/, { selector: 'li' })).toBeInTheDocument()
    expect(continueButton()).toBeDisabled()

    await user().click(screen.getByRole('button', { name: 'Meesho marketplace' }))
    expect(screen.getByRole('button', { name: 'Kanchi Weaves' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Banaras House' })).not.toBeInTheDocument()
    expect(continueButton()).toBeDisabled()
    expect(screen.getByText('Pick at least one Meesho account.', { selector: 'li' })).toBeInTheDocument()

    await user().click(screen.getByRole('button', { name: 'Kanchi Weaves' }))
    expect(continueButton()).toBeEnabled()
    expect(screen.getByRole('button', { name: /Step 3, Catalogue details: locked/ })).toBeDisabled()
    await user().click(continueButton())
    expect(await stepHeading('Catalogue type')).toBeInTheDocument()
    expect(continueButton()).toBeDisabled()
    expect(screen.getByRole('button', { name: /Step 1, Marketplace & accounts: complete/ })).toBeEnabled()
  })

  test('a single active account is picked for you; step 3 asks for the category, then step 4 opens', async () => {
    setup()
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' }), account({ marketplace: 'Flipkart', status: 'inactive' })] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Kanchi Weaves' })).toHaveAttribute('aria-pressed', 'true')
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: 'Meesho: New catalogue' }))
    await user().click(continueButton())
    await stepHeading('Catalogue details')
    expect(screen.getByText('Choose the saree category.', { selector: 'li' })).toBeInTheDocument()
    expect(continueButton()).toBeDisabled()
    await user().click(screen.getByRole('button', { name: 'Silk sarees' }))
    expect(continueButton()).toBeEnabled()
  })

  test('asks for the platform template when there is none yet', async () => {
    setup({ templates: [] })
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: 'Meesho: New catalogue' }))
    await user().click(continueButton())
    const link = await screen.findByRole('link', { name: 'Upload it on Platform Templates' })
    expect(link).toHaveAttribute('href', '/templates')
    expect(link.parentElement).toHaveTextContent('No Meesho template yet.')
    expect(continueButton()).toBeDisabled()
  })

  test('step 4 says what is missing, then review generates one file per account and starts the next catalogue', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    builderApi.generateMulti.mockResolvedValue([{ id: 'nb1', batchCode: 'NC-0010', marketplace: 'Meesho', account: { label: ms.label }, rows: [{}, {}] }])
    await renderApp('/new-catalogue', { accounts: [ms] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    const design = await toSarees()
    expect(continueButton()).toBeDisabled()
    expect(screen.getByText('The design: type the SKU.', { selector: 'li' })).toBeInTheDocument()

    await fillSaree(design)
    await user().click(within(design).getByRole('button', { name: /Add another colour of this design/ }))
    const skus = within(design).getAllByText(/^SKU/, { selector: 'label' }).map((l) => l.parentElement.querySelector('input'))
    await user().type(skus[1], 'PEACOCK - RED 001')
    expect(continueButton()).toBeDisabled()
    expect(screen.getByText(/colour 2: add at least one photo/, { selector: 'li' })).toBeInTheDocument()
    await user().click(within(design).getAllByRole('button', { name: /Paste link/ })[1])
    await user().type(screen.getByRole('textbox', { name: /Image links/ }), 'https://res.cloudinary.com/x/red.jpg')
    await user().click(screen.getByRole('button', { name: 'Add photo' }))
    expect(continueButton()).toBeEnabled()

    await user().click(continueButton())
    await stepHeading('Review & generate')
    expect(screen.getByText('PEACOCK - RED 001')).toBeInTheDocument()
    await user().click(screen.getByRole('button', { name: /Generate upload file/ }))
    expect(builderApi.generateMulti).toHaveBeenCalledTimes(1)
    const body = builderApi.generateMulti.mock.calls[0][0]
    expect(body.categoryId).toBe('cat1')
    expect(body.groups).toHaveLength(1)
    expect(body.groups[0].templateId).toBe('tm')
    expect(body.groups[0].accountIds).toEqual([ms.id])
    expect(body.groups[0].rows.map((r) => [r.sku, r.productName, r.price, r.mrp, r.images.length])).toEqual([
      ['PEACOCK - BLUE 001', 'Royal Peacock Silk Saree', '899', '2499', 1],
      ['PEACOCK - RED 001', 'Royal Peacock Silk Saree', '899', '2499', 1],
    ])

    expect(await screen.findByText(`1 file ready: ${ms.label} (2). Downloading…`)).toBeInTheDocument()
    expect(screen.getByText('NC-0010')).toBeInTheDocument()
    await waitFor(() => expect(savedDraft().designs[0].colours[0].sku).toBe(''))
    await user().click(screen.getByRole('button', { name: /Next catalogue, same accounts/ }))
    expect(await stepHeading('Sarees & photos')).toBeInTheDocument()
    expect(screen.getByText(/1 design, 1 saree/)).toBeInTheDocument()
  })

  test('work in progress is kept in the browser and comes back at the same step after a refresh', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho' })
    const first = await renderApp('/new-catalogue', { accounts: [ms] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    const design = await toSarees()
    await user().type(field('SKU', design), 'COTTON - GREEN 002')
    await waitFor(() => expect(savedDraft()).toMatchObject({ categoryId: 'cat1', accountIds: [ms.id], platforms: ['Meesho'], types: { Meesho: 'new' }, step: 3 }))
    first.unmount()

    await renderApp('/new-catalogue', { accounts: [ms] })
    expect(await stepHeading('Sarees & photos')).toBeInTheDocument()
    expect(field('SKU')).toHaveValue('COTTON - GREEN 002')
  })

  test('an older saved copy from the one-page screen opens as a New catalogue', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho' })
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ accountIds: [ms.id], categoryId: 'cat2', designs: [{ productName: 'Old saree', colours: [{ sku: 'OLD-1', images: [], extra: {} }] }] }))
    await renderApp('/new-catalogue', { accounts: [ms] })
    await waitFor(() => expect(screen.getByRole('button', { name: /Step 3, Catalogue details: (complete|not started)/ })).toBeEnabled())
    await user().click(screen.getByRole('button', { name: /Step 4, Sarees & photos/ }))
    expect(await stepHeading('Sarees & photos')).toBeInTheDocument()
    expect(field('SKU')).toHaveValue('OLD-1')
  })

  test('a SKU already used blocks the file and is shown on that colour', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    builderApi.generateMulti.mockRejectedValue(apiFailure(409, { message: '1 SKU is already used.' }, {
      duplicates: [{ row: 0, message: 'PEACOCK - BLUE 001 is already live on Kanchi Weaves (Meesho).' }],
      problems: [],
    }))
    await renderApp('/new-catalogue', { accounts: [ms] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await fillSaree(await toSarees())
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: /Generate upload file/ }))

    expect(await screen.findByText(/Nothing was made for any account/)).toBeInTheDocument()
    expect(screen.getByText(/1 SKU or main photo clash found/)).toBeInTheDocument()
    await user().click(screen.getByRole('button', { name: /Go to step 4/ }))
    expect(screen.getByText(/PEACOCK - BLUE 001 is already live on Kanchi Weaves/)).toBeInTheDocument()
    expect(screen.getByRole('article', { name: 'Design 1' }).className).toMatch(/border-red-300/)
    expect(builderApi.batchFileUrl).not.toHaveBeenCalled()
  })

  test('a SKU in a ticked account stops step 4 until it is changed', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    builderApi.skuCheck.mockImplementation(async (skus) => skus.filter((s) => s === 'PEACOCK - BLUE 001').map((sku) => ({ sku, accounts: ['Kanchi'], confirm: false, message: `SKU ${sku} already exists in Kanchi.` })))
    await renderApp('/new-catalogue', { accounts: [ms] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    const design = await toSarees()
    await fillSaree(design)
    expect((await within(design).findAllByText(/SKU PEACOCK - BLUE 001 already exists in Kanchi/)).length).toBe(1)
    expect(continueButton()).toBeDisabled()
    expect(within(design).queryByRole('button', { name: 'Yes, same saree' })).not.toBeInTheDocument()
    expect(builderApi.skuCheck).toHaveBeenLastCalledWith(['PEACOCK - BLUE 001'], [ms.id])

    // A new SKU opens the next step.
    await user().clear(field('SKU', design))
    await user().type(field('SKU', design), 'PEACOCK - BLUE 009')
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user().click(continueButton())
    expect(await stepHeading('Review & generate')).toBeInTheDocument()
  })

  test('a SKU only in another account asks if it is the same saree, and then keeps the SKU', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    builderApi.skuCheck.mockImplementation(async (skus) => skus.map((sku) => ({ sku, accounts: ['Luxaro (Flipkart)'], confirm: true, message: `SKU ${sku} already exists in Luxaro (Flipkart).` })))
    builderApi.generateMulti.mockResolvedValue([{ id: 'nb1', batchCode: 'NC-0010', marketplace: 'Meesho', account: { label: ms.label }, rows: [{}] }])
    await renderApp('/new-catalogue', { accounts: [ms] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    const design = await toSarees()
    await fillSaree(design)
    // Pressed before the check has answered: it is asked again, and the review doesn't open.
    await user().click(continueButton())
    const same = await within(design).findByRole('button', { name: 'Yes, same saree' })
    expect(within(design).getByRole('alert')).toHaveTextContent('SKU PEACOCK - BLUE 001 is already in Luxaro (Flipkart). Is this the same saree?')
    expect(continueButton()).toBeDisabled()
    expect(screen.queryByRole('heading', { level: 2, name: 'Review & generate' })).not.toBeInTheDocument()

    await user().click(same)
    await waitFor(() => expect(continueButton()).toBeEnabled())
    // Another SKU has to be confirmed again.
    await user().type(field('SKU', design), '2')
    await waitFor(() => expect(continueButton()).toBeDisabled())
    await user().type(field('SKU', design), '{Backspace}')
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: /Generate upload file/ }))
    expect(builderApi.generateMulti.mock.calls[0][0].sameSaree).toEqual(['PEACOCK - BLUE 001'])
  })

  test('Clear form asks first, then empties every design', async () => {
    setup()
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await toSarees()
    await user().type(screen.getByPlaceholderText('e.g. NEW MORLO - BLUE 004'), 'TO-BE-CLEARED')
    await user().click(screen.getByRole('button', { name: /Add another design/ }))
    expect(screen.getByRole('article', { name: 'Design 2' })).toBeInTheDocument()

    await user().click(screen.getByRole('button', { name: /Clear form/ }))
    const dialog = screen.getByRole('heading', { name: 'Clear the form?' }).closest('div.relative')
    await user().click(within(dialog).getByRole('button', { name: 'Clear form' }))
    expect(screen.queryByRole('article', { name: 'Design 2' })).not.toBeInTheDocument()
    expect(field('SKU')).toHaveValue('')
    expect(screen.getByText('Form cleared.')).toBeInTheDocument()
  })

  test('Meesho and Flipkart both New: one group per marketplace, Flipkart with its own price when asked', async () => {
    setup({ templates: [meeshoTemplate, flipkartTemplate] })
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    const fk = account({ marketplace: 'Flipkart', storeName: 'Banaras House' })
    builderApi.generateMulti.mockResolvedValue([
      { id: 'nb1', batchCode: 'NC-0011', marketplace: 'Meesho', account: { label: ms.label }, rows: [{}] },
      { id: 'nb2', batchCode: 'NC-0012', marketplace: 'Flipkart', account: { label: fk.label }, rows: [{}] },
    ])
    await renderApp('/new-catalogue', { accounts: [ms, fk] })
    await user().click(await screen.findByRole('button', { name: 'Meesho marketplace' }))
    await user().click(screen.getByRole('button', { name: 'Flipkart marketplace' }))
    await user().click(screen.getByRole('button', { name: 'Kanchi Weaves' }))
    await user().click(screen.getByRole('button', { name: 'Banaras House' }))
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: 'Meesho: New catalogue' }))
    await user().click(screen.getByRole('button', { name: 'Flipkart: New catalogue' }))
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: 'Silk sarees' }))
    await user().click(continueButton())

    const design = await screen.findByRole('article', { name: 'Design 1' })
    await user().type(field('Product name', design), 'Peacock Saree')
    const [meeshoPrice, flipkartPrice] = within(design).getAllByText('Selling price (₹)', { selector: 'label' }).map((l) => l.parentElement.querySelector('input'))
    const [meeshoMrp] = within(design).getAllByText('MRP (₹)', { selector: 'label' }).map((l) => l.parentElement.querySelector('input'))
    await user().type(meeshoPrice, '899')
    await user().type(meeshoMrp, '1999')
    expect(flipkartPrice).toBeDisabled()
    expect(flipkartPrice).toHaveValue('899')
    await user().click(within(design).getByRole('checkbox', { name: 'Same as Meesho' }))
    await user().clear(flipkartPrice)
    await user().type(flipkartPrice, '999')
    await user().type(field('SKU', design), 'PEACOCK - BLUE 001')
    await user().click(within(design).getByRole('button', { name: /Paste link/ }))
    await user().type(screen.getByRole('textbox', { name: /Image links/ }), 'https://res.cloudinary.com/x/1.jpg')
    await user().click(screen.getByRole('button', { name: 'Add photo' }))
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: /Generate upload files/ }))

    const { groups } = builderApi.generateMulti.mock.calls[0][0]
    expect(groups.map((g) => [g.templateId, g.accountIds, g.rows[0].sku, g.rows[0].price])).toEqual([
      ['tm', [ms.id], 'PEACOCK - BLUE 001', '899'],
      ['tf', [fk.id], 'PEACOCK - BLUE 001', '999'],
    ])
    expect(builderApi.zipUrl).toHaveBeenCalledWith(['nb1', 'nb2'])
  })

  test('Meesho New and Flipkart Existing together: the sarees go to Meesho only, the Flipkart catalogue is made again', async () => {
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    const fk = account({ marketplace: 'Flipkart', storeName: 'Banaras House' })
    const fk2 = account({ marketplace: 'Flipkart', storeName: 'Saree Mahal' })
    const theirs = {
      id: 'b1', batchCode: 'NC-3001', marketplace: 'Flipkart', account: { id: fk.id, label: fk.label, storeName: fk.storeName }, category: { id: 'cat1', name: 'Silk sarees' },
      template: { id: 'tf', name: 'Flipkart Sarees' }, uploadStatus: 'Partly live', createdAt: '2026-12-10T10:00:00.000Z', uploadedAt: '2026-12-11T10:00:00.000Z',
      rows: [
        { sku: 'OLD-BLUE', productName: '', price: 999, mrp: 2999, images: ['https://x/1.jpg'], extra: { Color: 'Blue', Fabric: 'Art Silk' }, group: 'OLD-BLUE', live: true },
        { sku: 'OLD-RED', productName: '', price: 999, mrp: 2999, images: ['https://x/2.jpg'], extra: { Color: 'Red', Fabric: 'Art Silk' }, group: 'OLD-BLUE', live: false },
      ],
    }
    const otherAccount = { ...theirs, id: 'b2', batchCode: 'NC-3002', account: { id: fk2.id, label: fk2.label, storeName: fk2.storeName } }
    setup({ templates: [meeshoTemplate, flipkartTemplate], batches: [theirs, otherAccount] })
    builderApi.generateMulti.mockResolvedValue([{ id: 'nb1', batchCode: 'NC-3003', marketplace: 'Meesho', account: { label: ms.label }, rows: [{}] }])
    builderApi.remakeBatch.mockResolvedValue({ ...theirs, rows: [theirs.rows[1]] })
    await renderApp('/new-catalogue', { accounts: [ms, fk, fk2] })

    await user().click(await screen.findByRole('button', { name: 'Meesho marketplace' }))
    await user().click(screen.getByRole('button', { name: 'Flipkart marketplace' }))
    await user().click(screen.getByRole('button', { name: 'Kanchi Weaves' }))
    await user().click(screen.getByRole('button', { name: 'Banaras House' }))
    await user().click(screen.getByRole('button', { name: 'Saree Mahal' }))
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: 'Meesho: New catalogue' }))
    await user().click(screen.getByRole('button', { name: 'Flipkart: Existing catalogue' }))
    // An existing catalogue belongs to one account: two Flipkart accounts are ticked, so step 2 isn't complete.
    expect(screen.getByText(/existing Flipkart catalogue belongs to one account/, { selector: 'li' })).toBeInTheDocument()
    expect(continueButton()).toBeDisabled()
    await user().click(screen.getByRole('button', { name: /Change the accounts in step 1/ }))
    await user().click(await screen.findByRole('button', { name: 'Saree Mahal' }))
    await user().click(continueButton())
    await user().click(continueButton())

    await stepHeading('Catalogue details')
    await user().click(screen.getByRole('button', { name: 'Silk sarees' }))
    // Only Banaras House's catalogues are listed.
    expect(screen.queryByRole('radio', { name: /NC-3002/ })).not.toBeInTheDocument()
    expect(continueButton()).toBeDisabled()
    await user().click(screen.getByRole('radio', { name: /NC-3001/ }))
    await user().click(continueButton())

    await stepHeading('Sarees & photos')
    // The existing catalogue: saved details are read-only and audited as an existing Flipkart listing of this account.
    expect(screen.getByText('Audit of the saved details')).toBeInTheDocument()
    expect(screen.getAllByText('Existing catalogue').length).toBeGreaterThan(0)
    expect(screen.getByRole('checkbox', { name: 'OLD-BLUE is live on Banaras House' })).toBeChecked()
    await fillSaree(screen.getByRole('article', { name: 'Design 1' }), { sku: 'NEW-1' })
    await user().click(continueButton())

    await stepHeading('Review & generate')
    expect(screen.getByText(/NC-3001 made again with the current template, without its 1 live saree/)).toBeInTheDocument()
    await user().click(screen.getByRole('button', { name: /Generate & prepare files/ }))
    await waitFor(() => expect(builderApi.remakeBatch).toHaveBeenCalledWith('b1', {}))
    const { groups } = builderApi.generateMulti.mock.calls[0][0]
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ templateId: 'tm', accountIds: [ms.id] })
    expect(await screen.findByText('2 files ready')).toBeInTheDocument()
  })

  test('Save as draft keeps the wizard in the database; the same draft is saved again in place and opens again', async () => {
    setup()
    const ms = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
    draftsApi.create.mockResolvedValue({ id: 'd1', name: 'Peacock Saree' })
    draftsApi.update.mockResolvedValue({ id: 'd1', name: 'Peacock Saree' })
    await renderApp('/new-catalogue', { accounts: [ms] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    const design = await toSarees()
    await user().type(field('Product name', design), 'Peacock Saree')
    await user().click(screen.getByRole('button', { name: /Save as draft/ }))
    expect(draftsApi.create).toHaveBeenCalledTimes(1)
    const sent = draftsApi.create.mock.calls[0][0]
    expect(sent.name).toBe('Peacock Saree')
    expect(sent.summary).toMatchObject({ step: 3, platforms: ['Meesho'], types: { Meesho: 'new' }, accountIds: [ms.id], sarees: 1 })
    expect(sent.state.designs[0].productName).toBe('Peacock Saree')
    expect(await screen.findByText(/Saved as draft “Peacock Saree”/)).toBeInTheDocument()

    await user().type(field('SKU'), 'PEA-1')
    await user().click(screen.getByRole('button', { name: /Save as draft/ }))
    expect(draftsApi.update).toHaveBeenCalledWith('d1', expect.objectContaining({ name: 'Peacock Saree' }))
    expect(draftsApi.create).toHaveBeenCalledTimes(1)

    draftsApi.list.mockResolvedValue([{ id: 'd2', name: 'Kanjivaram', summary: { step: 1, platforms: ['Meesho'], types: { Meesho: 'new' }, accountIds: [ms.id], sarees: 1 }, updatedAt: '2026-12-20T10:00:00.000Z' }])
    draftsApi.get.mockResolvedValue({ id: 'd2', name: 'Kanjivaram', updatedAt: '2026-12-20T10:00:00.000Z', state: { platforms: ['Meesho'], accountIds: [ms.id], types: { Meesho: 'new' }, categoryId: 'cat2', designs: [{ productName: 'Kanjivaram', colours: [{ sku: 'KJ-1', images: [], extra: {} }] }], step: 3 } })
    await user().click(screen.getByRole('button', { name: /^Drafts$/ }))
    await user().click(await screen.findByRole('button', { name: /Open/ }))
    expect(await screen.findByText('Opened “Kanjivaram”.')).toBeInTheDocument()
    expect(field('SKU')).toHaveValue('KJ-1')
  })

  test('Audit a live Flipkart listing reads a saved product page and shows the audit', async () => {
    setup()
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    await user().click(await screen.findByRole('button', { name: /Audit a live listing/ }))
    await user().click(screen.getByRole('menuitem', { name: 'Audit a live Flipkart listing' }))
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
    await user().click(await screen.findByRole('button', { name: /Audit a live listing/ }))
    await user().click(screen.getByRole('menuitem', { name: 'Audit a live Flipkart listing' }))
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
    const fkOnly = { ...flipkartTemplate, columns: flipkartTemplate.columns.filter((c) => !/^Image [2-6]$/.test(c.header)) }
    setup({ templates: [fkOnly] })
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Flipkart', storeName: 'Banaras House' })] })
    await waitFor(() => expect(continueButton()).toBeEnabled())
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: 'Flipkart: New catalogue' }))
    await user().click(continueButton())
    await user().click(await screen.findByRole('button', { name: 'Silk sarees' }))
    await user().click(continueButton())
    const design = await screen.findByRole('article', { name: 'Design 1' })
    expect(within(design).getAllByText('New catalogue').length).toBeGreaterThan(0)
    await user().type(within(design).getAllByText('Selling price (₹)', { selector: 'label' })[0].parentElement.querySelector('input'), '1499')
    await user().click(within(design).getByRole('button', { name: /Compare with competitors/ }))
    expect(await screen.findByText('Compare this saree with competitors')).toBeInTheDocument()
    const rival = `<html><body><h1>Mimosa Kanjivaram Art Silk Saree</h1><div>₹999</div><div>₹2,999</div><div>66% off</div>
      <table><tr><td>Fabric</td><td>Art Silk</td></tr><tr><td>Border Details</td><td>Zari</td></tr></table></body></html>`
    await user().upload(screen.getByLabelText('Saved competitor product pages'), new File([rival], 'mimosa.html', { type: 'text/html' }))
    expect(await screen.findByText('Competitor analysis')).toBeInTheDocument()
    expect(screen.getByText('This saree')).toBeInTheDocument()
    expect(screen.getByText('kanjivaram')).toBeInTheDocument()
  })

  test('Audit a live Flipkart listing refuses a file that is not a web page', async () => {
    setup()
    await renderApp('/new-catalogue', { accounts: [account({ marketplace: 'Meesho' })] })
    await user().click(await screen.findByRole('button', { name: /Audit a live listing/ }))
    await user().click(screen.getByRole('menuitem', { name: 'Audit a live Flipkart listing' }))
    await user().upload(screen.getByLabelText('Saved Flipkart product page'), new File(['just text'], 'notes.html', { type: 'text/html' }))
    expect(await screen.findByText(/notes.html is not a saved web page/)).toBeInTheDocument()
  })
})
