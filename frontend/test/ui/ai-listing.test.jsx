// AI Listing Generator screen, and its hand-over to New Catalogue. The backend (and so the AI) is replaced by test data.
import { beforeEach, describe, expect, test } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { aiListingApi } from '../../src/aiListing/api.js'
import { ALL_SECTIONS, ATTRIBUTES, FLIPKART, KEYWORDS, MEESHO, TIPS, TITLES } from '../../src/aiListing/fields.js'
import { builderApi, photoHostingApi, templatesApi } from '../../src/api/templates.js'
import { draftsApi } from '../../src/api/drafts.js'
import { TEXT, ATTRIBUTES as SERVER_ATTRIBUTES } from '../../../backend/src/aiListing/schemas.js'
import { account, apiFailure, renderApp } from './render.jsx'

const template = {
  id: 'tm', marketplace: 'Meesho', name: 'Meesho Sarees', fileName: 'm.xlsx',
  columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName', options: [] }, { header: 'SKU ID', source: 'row', rowField: 'sku', options: [] },
    ...[1, 2, 3, 4].map((n) => ({ header: `Image ${n}`, source: 'row', rowField: `image${n}`, options: [] })), { header: 'Product Description', source: 'row', options: [] },
  ],
}
const photo = { url: 'https://res.cloudinary.com/demo/a.jpg', role: 'front' }
const attributes = { baseColour: { value: 'Blue', confirmed: true, source: 'photo' }, decoration: { value: 'Gold shine', confirmed: false, source: 'check' } }
const text = (section, fields) => Object.fromEntries(fields.map(([k, , kind]) => [k, kind === 'list' ? [`${section} ${k} 1`, `${section} ${k} 2`] : `${section} ${k} text`]))
const content = { titles: Object.fromEntries(TITLES.map(([k]) => [k, `Title ${k}`])), flipkart: text('F', FLIPKART), meesho: text('M', MEESHO), keywords: text('K', KEYWORDS), tips: text('T', TIPS) }
const listing = (patch = {}) => ({ id: 'l1', photos: [photo], isSaree: true, attributes, content: {}, warnings: [], transfers: [], marketplace: '', accountId: '', ...patch })
const ready = { configured: true, provider: 'Gemini', model: 'gemini-3.5-flash-lite', maxImages: 8, usedToday: 3, backup: '', message: '' }
const shop = () => account({ marketplace: 'Meesho', storeName: 'Trend Weaves' })
const button = (name) => screen.getByRole('button', { name })

beforeEach(() => {
  aiListingApi.status.mockResolvedValue(ready)
  aiListingApi.get.mockResolvedValue(listing({ content }))
  aiListingApi.save.mockImplementation(async (id, d) => listing({ id, ...d, warnings: [], transfers: d.transfer ? [{ ...d.transfer, at: '2026-12-25T06:00:00Z' }] : [] }))
  templatesApi.list.mockResolvedValue([template])
})

test('the page and the backend agree on every field', () => {
  expect(ALL_SECTIONS).toEqual(Object.keys(TEXT))
  for (const [section, fields] of Object.entries({ titles: TITLES, flipkart: FLIPKART, meesho: MEESHO, keywords: KEYWORDS, tips: TIPS })) {
    expect(fields.map((f) => f[0]).sort()).toEqual(Object.keys(TEXT[section]).sort())
  }
  expect(ATTRIBUTES.map((a) => a[0]).sort()).toEqual(Object.keys(SERVER_ATTRIBUTES).sort())
})

describe('AI Listing Generator', () => {
  test('from photos to text: upload, analyse, correct, generate', async () => {
    const u = userEvent.setup()
    await renderApp('/ai-listing', { accounts: [shop()] })
    expect(screen.getByRole('link', { name: 'AI Listing Generator' })).toHaveAttribute('href', '/ai-listing')
    expect(button('Analyse photos')).toBeDisabled()
    builderApi.uploadImages.mockResolvedValue([{ url: photo.url }])
    await u.upload(await screen.findByLabelText('Choose photos'), new File(['x'], 'a.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByLabelText('Photo 1 shows')).toHaveValue('front')
    aiListingApi.analyse.mockResolvedValue(listing())
    await u.click(button('Analyse photos'))
    expect(aiListingApi.analyse).toHaveBeenCalledWith({ photos: [photo], notes: '', fresh: false })
    expect(await screen.findByLabelText('Base colour')).toHaveValue('Blue')
    // Not proven by the photo: unticked until you say so. Typing a detail ticks it.
    expect(screen.getByLabelText('Decorative elements is correct')).not.toBeChecked()
    await u.type(screen.getByLabelText('Fabric'), 'Art silk')
    expect(screen.getByLabelText('Fabric is correct')).toBeChecked()
    aiListingApi.generate.mockResolvedValue(listing({ content }))
    await u.click(button('Generate listing'))
    const [id, sent] = aiListingApi.generate.mock.calls[0]
    expect(id).toBe('l1')
    expect(sent.targets).toEqual(ALL_SECTIONS)
    expect(sent.attributes.fabric).toEqual({ value: 'Art silk', confirmed: true, source: 'you' })
    expect(await screen.findByLabelText('Best overall')).toHaveValue('Title best')
    expect(screen.getByLabelText('Product description')).toHaveValue('M description text')
    expect(screen.getByLabelText('Detailed description')).toHaveValue('F description text')
  })

  test('photos can be named, replaced and removed', async () => {
    const u = userEvent.setup()
    localStorage.setItem('cm:ai-listing-photos', JSON.stringify([photo]))
    await renderApp('/ai-listing')
    await u.selectOptions(await screen.findByLabelText('Photo 1 shows'), 'pallu')
    builderApi.uploadImages.mockResolvedValue([{ url: 'https://res.cloudinary.com/demo/b.jpg' }])
    await u.click(button('Replace photo 1'))
    await u.upload(screen.getByLabelText('Choose a replacement photo'), new File(['x'], 'b.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(screen.getByAltText('Pallu')).toHaveAttribute('src', 'https://res.cloudinary.com/demo/b.jpg'))
    await u.click(button('Remove photo 1'))
    expect(screen.queryByLabelText('Photo 1 shows')).not.toBeInTheDocument()
  })

  test('one part is written again without touching your other edits, and a double click sends one request', async () => {
    const u = userEvent.setup()
    await renderApp('/ai-listing?id=l1')
    const name = await screen.findByLabelText('Product name')
    await u.clear(name)
    await u.type(name, 'My own name')
    let finish
    aiListingApi.generate.mockReturnValue(new Promise((r) => { finish = r }))
    const again = button('Regenerate Detailed description')
    fireEvent.click(again)
    fireEvent.click(again)
    expect(aiListingApi.generate).toHaveBeenCalledTimes(1)
    expect(aiListingApi.generate.mock.calls[0][1].targets).toEqual(['flipkart.description'])
    expect(button('Regenerate Meesho listing')).toBeDisabled()
    finish(listing({ content: { ...content, flipkart: { ...content.flipkart, description: 'New words', title: 'must not show' } } }))
    await waitFor(() => expect(screen.getByLabelText('Detailed description')).toHaveValue('New words'))
    expect(screen.getByLabelText('Product name')).toHaveValue('My own name')
    expect(screen.getByLabelText('Product title')).toHaveValue('F title text')
  })

  test('a reached limit is shown and everything typed stays', async () => {
    const u = userEvent.setup()
    await renderApp('/ai-listing?id=l1')
    await screen.findByLabelText('Product name')
    aiListingApi.generate.mockRejectedValue(apiFailure(429, { message: "Gemini: today's free limit is used up." }))
    await u.click(button('Regenerate Meesho listing'))
    expect(await screen.findByRole('alert')).toHaveTextContent('free limit is used up')
    expect(screen.getByLabelText('Product name')).toHaveValue('M productName text')
  })

  test('edits are saved by themselves, and warnings show under their text', async () => {
    const u = userEvent.setup()
    await renderApp('/ai-listing?id=l1')
    aiListingApi.save.mockResolvedValue(listing({ warnings: [{ path: 'meesho.productName', message: 'Says “silk”, which is not in your confirmed details.' }] }))
    await u.type(await screen.findByLabelText('Product name'), ' silk')
    await waitFor(() => expect(aiListingApi.save).toHaveBeenCalled(), { timeout: 2500 })
    expect(aiListingApi.save.mock.calls[0][1].content.meesho.productName).toBe('M productName text silk')
    expect(await screen.findByText(/Says “silk”/)).toBeInTheDocument()
    expect(screen.getByLabelText('Product name')).toHaveValue('M productName text silk')
  })

  test('without a key the page explains it, and New Catalogue still opens', async () => {
    const u = userEvent.setup()
    aiListingApi.status.mockResolvedValue({ configured: false, message: 'Add GEMINI_API_KEY to backend/.env, then restart the app.' })
    photoHostingApi.get.mockResolvedValue({ configured: false })
    await renderApp('/ai-listing', { accounts: [shop()] })
    expect(await screen.findByText('AI is not set up yet')).toBeInTheDocument()
    expect(button('Analyse photos')).toBeDisabled()
    await u.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: 'New Catalogue' }))
    expect(await screen.findByText('Marketplace & seller accounts')).toBeInTheDocument()
  })
})

describe('Your own description', () => {
  const box = () => screen.getByLabelText(/Your description of this saree/)
  test('is kept until analysed, sent with the photos and the text request, and a change asks for a new analysis', async () => {
    const u = userEvent.setup()
    localStorage.setItem('cm:ai-listing-photos', JSON.stringify([photo]))
    localStorage.setItem('cm:ai-listing-notes', 'Art silk')
    await renderApp('/ai-listing', { accounts: [shop()] })
    expect(box()).toHaveValue('Art silk') // typed before a refresh
    await u.type(box(), ', zari border')
    const notes = 'Art silk, zari border'
    expect(localStorage.getItem('cm:ai-listing-notes')).toBe(notes)
    const own = { notes: { value: notes, confirmed: true, source: 'you' }, fabric: { value: 'Art silk', confirmed: true, source: 'notes' } }
    aiListingApi.analyse.mockResolvedValue(listing({ analysedNotes: notes, attributes: { ...attributes, ...own } }))
    await waitFor(() => expect(button('Analyse photos')).toBeEnabled())
    await u.click(button('Analyse photos'))
    expect(aiListingApi.analyse).toHaveBeenCalledWith({ photos: [photo], notes, fresh: false })
    expect(await screen.findByLabelText('Fabric')).toHaveValue('Art silk')
    expect(screen.getByText('From your description')).toBeInTheDocument()
    expect(box()).toHaveValue(notes)
    expect(localStorage.getItem('cm:ai-listing-notes')).toBeNull()
    expect(screen.queryByText(/your description changed/)).toBeNull()
    await u.type(box(), ', 5.5 m')
    expect(screen.getByText(/your description changed/)).toBeInTheDocument()
    aiListingApi.generate.mockResolvedValue(listing({ content }))
    await u.click(button('Generate listing'))
    expect(aiListingApi.generate.mock.calls[0][1].attributes.notes).toEqual({ value: `${notes}, 5.5 m`, confirmed: true, source: 'you' })
  })
})

describe('Use in Catalogue', () => {
  const open = async (u, acc) => {
    await renderApp('/ai-listing?id=l1', { accounts: [acc] })
    await u.click(await screen.findByRole('button', { name: 'Use the Premium title for Meesho' }))
    await u.click(button('Meesho'))
    let made
    draftsApi.create.mockImplementation(async (d) => { made = d; return { id: 'd1', name: d.name } })
    draftsApi.get.mockImplementation(async () => ({ id: 'd1', name: made.name, state: JSON.parse(JSON.stringify(made.state)), updatedAt: '2026-12-25T06:00:00Z' }))
    await u.click(button('Use in Catalogue'))
    return () => made
  }

  test('makes a new draft and opens it on New Catalogue with only the text and photos filled', async () => {
    const u = userEvent.setup()
    const acc = shop()
    const made = await open(u, acc)
    await waitFor(() => expect(JSON.parse(localStorage.getItem('cm:new-catalogue-draft')).draftId).toBe('d1'))
    const w = JSON.parse(localStorage.getItem('cm:new-catalogue-draft'))
    expect(w.accountIds).toEqual([acc.id])
    expect(w.designs[0]).toMatchObject({ productName: 'Title premium', price: '', mrp: '', extra: { 'Product Description': 'M description text' }, colours: [{ sku: '', images: [photo.url], extra: {} }] })
    expect(made().state.categoryId).toBe('')
    expect(draftsApi.update).not.toHaveBeenCalled()
    expect(aiListingApi.save.mock.calls.at(-1)[1].transfer).toEqual({ draftId: 'd1', marketplace: 'Meesho', accountId: acc.id })
    expect(await screen.findByText('Choose the saree category.')).toBeInTheDocument() // opens at the first thing still needed
  })

  test('work already on New Catalogue is kept until you agree to replace it', async () => {
    const u = userEvent.setup()
    // An opened draft with an edit that was never saved: the page can't tell, so it must ask.
    const mine = { platforms: ['Meesho'], accountIds: [], draftId: 'old', draftName: 'Old', designs: [{ productName: 'Half typed saree', colours: [{ sku: 'X1', images: [], extra: {} }], extra: {} }] }
    localStorage.setItem('cm:new-catalogue-draft', JSON.stringify(mine))
    await open(u, shop())
    expect(await screen.findByText('Open this draft?')).toBeInTheDocument()
    expect(JSON.parse(localStorage.getItem('cm:new-catalogue-draft')).designs[0].productName).toBe('Half typed saree')
    await u.click(button('Cancel'))
    expect(JSON.parse(localStorage.getItem('cm:new-catalogue-draft')).designs[0].productName).toBe('Half typed saree')
  })
})
