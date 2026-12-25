// Write with AI, inside step 4 of New Catalogue. The backend (and so the AI) is replaced by test data.
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { aiListingApi } from '../../src/aiListing/api.js'
import { ATTRIBUTES, COLOUR_TEXT, FLIPKART, KEYWORDS, LANGUAGES, MAX_COLOURS, MEESHO, TIPS, TITLES } from '../../src/aiListing/fields.js'
import { builderApi, photoHostingApi, templatesApi } from '../../src/api/templates.js'
import { sareeCategoriesApi } from '../../src/api/sareeCategories.js'
import { LOCAL_WORDS } from '../../../backend/src/aiListing/localWords.js'
import { ATTRIBUTES as SERVER_ATTRIBUTES, COLOUR_TEXT as SERVER_COLOUR_TEXT, MAX_COLOURS as SERVER_MAX_COLOURS, TEXT } from '../../../backend/src/aiListing/schemas.js'
import { account, apiFailure, renderApp } from './render.jsx'

const col = (header, patch = {}) => ({ header, source: 'row', options: [], ...patch })
const photoCols = (n) => Array.from({ length: n }, (_, i) => col(`Image ${i + 1}`, { rowField: `image${i + 1}` }))
const templates = {
  Meesho: { id: 'tm', marketplace: 'Meesho', name: 'Meesho Sarees', fileName: 'm.xlsx', maxRows: 50, columns: [col('Product Name', { rowField: 'productName' }), col('SKU ID', { rowField: 'sku' }), ...photoCols(4), col('Color', { options: ['Blue', 'Red'] }), col('Product Description')] },
  Flipkart: { id: 'tf', marketplace: 'Flipkart', name: 'Flipkart Sarees', fileName: 'f.xlsx', maxRows: 50, columns: [col('Seller SKU ID', { rowField: 'sku' }), ...photoCols(6), col('Color', { options: ['Blue', 'Red'] }), col('Description'), col('Key Features', { multi: true })] },
}
const url = 'https://res.cloudinary.com/demo/image/upload/a.jpg'
const photo = { url, role: 'front' }
const attributes = { baseColour: { value: 'Navy', confirmed: true, source: 'photo' }, decoration: { value: 'Gold shine', confirmed: false, source: 'check' } }
const text = (section, fields) => Object.fromEntries(fields.map(([k, , kind]) => [k, kind === 'list' ? [`${section} ${k} 1`, `${section} ${k} 2`] : `${section} ${k} text`]))
const all = { titles: Object.fromEntries(TITLES.map(([k]) => [k, `Title ${k}`])), flipkart: text('F', FLIPKART), meesho: text('M', MEESHO), keywords: text('K', KEYWORDS), tips: text('T', TIPS) }
const { flipkart, ...content } = all // what a Meesho-only design has
const listing = (patch = {}) => ({ id: 'l1', photos: [photo], isSaree: true, analysedNotes: '', attributes, content: {}, warnings: [], transfers: [], ...patch })
const ready = { configured: true, provider: 'Gemini', model: 'gemini-3.5-flash-lite', maxImages: 8, usedToday: 3, backup: '', message: '' }
const button = (name) => screen.getByRole('button', { name })
const kept = () => JSON.parse(localStorage.getItem('cm:new-catalogue-draft')).designs

// New Catalogue at step 4, with one design that has a photo.
async function openForm(platforms = ['Meesho'], design = {}) {
  const accounts = platforms.map((marketplace) => account({ marketplace, storeName: `${marketplace} shop` }))
  templatesApi.list.mockResolvedValue(platforms.map((m) => templates[m]))
  localStorage.setItem('cm:new-catalogue-draft', JSON.stringify({
    platforms, accountIds: accounts.map((a) => a.id), types: Object.fromEntries(platforms.map((m) => [m, 'new'])), categoryId: 'cat1', step: 3, furthest: 3,
    designs: [{ key: 'd1', productName: '', price: '899', mrp: '1999', extra: {}, colours: [{ key: 'c1', sku: 'A 001', images: [url], extra: {} }], ...design }],
  }))
  await renderApp('/new-catalogue', { accounts })
  await screen.findByText(/Up to 50 per file/) // step 4 with the templates loaded
  return accounts
}
const openAi = async (u) => { await u.click(button('Write with AI')); await screen.findByText(/requests used today/) }

beforeEach(() => {
  aiListingApi.status.mockResolvedValue(ready)
  aiListingApi.get.mockResolvedValue(listing({ content }))
  aiListingApi.save.mockImplementation(async (id, d) => listing({ id, ...d, warnings: [] }))
  sareeCategoriesApi.list.mockResolvedValue([{ id: 'cat1', name: 'Silk sarees', active: true, presets: [] }])
  builderApi.batches.mockResolvedValue([])
  photoHostingApi.get.mockResolvedValue({ configured: true })
})

test('the page and the backend agree on every field', () => {
  for (const [section, fields] of Object.entries({ titles: TITLES, flipkart: FLIPKART, meesho: MEESHO, keywords: KEYWORDS, tips: TIPS })) {
    expect(fields.map((f) => f[0]).sort()).toEqual(Object.keys(TEXT[section]).sort())
  }
  expect(COLOUR_TEXT.map((f) => f[0]).sort()).toEqual(Object.keys(SERVER_COLOUR_TEXT).sort())
  expect(MAX_COLOURS).toBe(SERVER_MAX_COLOURS)
  expect(LANGUAGES).toEqual(Object.entries(LOCAL_WORDS).map(([id, w]) => [id, w.label, w.states]))
  expect(ATTRIBUTES.map((a) => a[0]).sort()).toEqual(Object.keys(SERVER_ATTRIBUTES).sort())
})

describe('Write with AI', () => {
  test('from the form\'s photos and your description to the filled design; nothing changes before Use', async () => {
    const u = userEvent.setup()
    const [acc] = await openForm()
    expect(screen.queryByRole('link', { name: 'AI Listing Generator' })).toBeNull() // no page of its own
    expect(aiListingApi.status).not.toHaveBeenCalled() // the form asks nothing of the AI by itself
    await openAi(u)
    expect(screen.getByLabelText('Photo 1 shows')).toHaveValue('front')
    await u.type(screen.getByLabelText(/Your description of this saree/), 'Art silk')
    aiListingApi.analyse.mockResolvedValue(listing({ analysedNotes: 'Art silk', attributes: { ...attributes, notes: { value: 'Art silk', confirmed: true, source: 'you' }, fabric: { value: 'Art silk', confirmed: true, source: 'notes' } } }))
    await u.click(button('Analyse photos'))
    expect(aiListingApi.analyse).toHaveBeenCalledWith({ photos: [photo], notes: 'Art silk', fresh: false })
    expect(await screen.findByLabelText('Fabric')).toHaveValue('Art silk')
    expect(screen.getByText('From your description')).toBeInTheDocument()
    // Not proven by the photo: unticked until you say so. Typing a detail ticks it.
    expect(screen.getByLabelText('Decorative elements is correct')).not.toBeChecked()
    await u.type(screen.getByLabelText('Work'), 'Zari')
    expect(screen.getByLabelText('Work is correct')).toBeChecked()
    aiListingApi.generate.mockResolvedValue(listing({ content }))
    expect(button('Use in this design')).toBeDisabled()
    await u.click(button('Generate listing'))
    const [id, sent] = aiListingApi.generate.mock.calls[0]
    expect(id).toBe('l1')
    expect(sent.targets).toEqual(['titles', 'meesho', 'keywords', 'tips']) // Flipkart is not picked, so not asked for
    expect(sent.attributes.work).toEqual({ value: 'Zari', confirmed: true, source: 'you' })
    await u.click(await screen.findByRole('button', { name: 'Use the Premium title for Meesho' }))
    expect(screen.queryByRole('button', { name: 'Use the Premium title for Flipkart' })).toBeNull()
    expect(kept()[0]).toMatchObject({ productName: '', extra: {} })
    await u.click(button('Use in this design'))
    await waitFor(() => expect(kept()[0]).toMatchObject({ productName: 'Title premium', price: '899', mrp: '1999', extra: { 'Product Description': 'M description text' }, ai: { id: 'l1' } }))
    expect(kept()[0].colours).toEqual([{ key: 'c1', sku: 'A 001', images: [url], extra: {} }])
    expect(aiListingApi.save.mock.calls.at(-1)[1].transfers).toEqual([{ marketplace: 'Meesho', accountId: acc.id }])
    expect(screen.queryByRole('button', { name: 'Use in this design' })).toBeNull()
  })

  test('Meesho and Flipkart together: each gets its own description box, and one tick joins them again', async () => {
    const u = userEvent.setup()
    aiListingApi.get.mockResolvedValue(listing({ content: all }))
    await openForm(['Meesho', 'Flipkart'], { ai: { id: 'l1' }, productName: 'Old name' })
    const same = () => screen.getByLabelText('Same description on Meesho and Flipkart')
    expect(same()).toBeChecked()
    await openAi(u)
    expect(await screen.findByText(/Replaces the product name now in this design/)).toBeInTheDocument()
    await u.click(button('Use in this design'))
    await waitFor(() => expect(same()).not.toBeChecked())
    expect(kept()[0].extra).toMatchObject({ 'Product Description': 'M description text', Description: 'F description text', 'Key Features': 'F keyFeatures 1::F keyFeatures 2' })
    expect(screen.getByText('Flipkart description', { selector: 'label' })).toBeInTheDocument()
    await u.click(same())
    await waitFor(() => expect(kept()[0].extra.Description).toBe('M description text'))
    expect(screen.queryByText('Flipkart description', { selector: 'label' })).toBeNull()
  })

  test('the colour picked in the form is the one the text uses', async () => {
    const u = userEvent.setup()
    await openForm(['Meesho'], { ai: { id: 'l1' }, colours: [{ key: 'c1', sku: 'A 001', images: [url], extra: { Color: 'Blue' } }] })
    await openAi(u)
    expect(await screen.findByLabelText('Base colour')).toHaveValue('Blue')
    expect(screen.getByText('Picked in the form')).toBeInTheDocument()
  })

  test('a marketplace added later: only its text is asked for', async () => {
    const u = userEvent.setup()
    await openForm(['Meesho', 'Flipkart'], { ai: { id: 'l1' } })
    await openAi(u)
    expect(await screen.findByText(/Fill the Flipkart description/)).toBeInTheDocument()
    expect(button('Use in this design')).toBeDisabled()
    aiListingApi.generate.mockResolvedValue(listing({ content: all }))
    await u.click(button('Write the missing text'))
    expect(aiListingApi.generate.mock.calls[0][1].targets).toEqual(['flipkart'])
    await waitFor(() => expect(button('Use in this design')).toBeEnabled())
  })

  test('one field is written again; other edits stay; a double click sends one request', async () => {
    const u = userEvent.setup()
    await openForm(['Meesho'], { ai: { id: 'l1' } })
    await openAi(u)
    const name = await screen.findByLabelText('Product name')
    await u.clear(name)
    await u.type(name, 'My own name')
    let finish
    aiListingApi.generate.mockImplementation(() => new Promise((r) => { finish = r }))
    const again = button('Regenerate Product description')
    fireEvent.click(again)
    fireEvent.click(again)
    expect(aiListingApi.generate).toHaveBeenCalledTimes(1)
    expect(aiListingApi.generate.mock.calls[0][1].targets).toEqual(['meesho.description'])
    expect(button('Regenerate Meesho listing')).toBeDisabled()
    finish(listing({ content: { ...content, meesho: { ...content.meesho, description: 'New words', productName: 'must not show' } } }))
    await waitFor(() => expect(screen.getByLabelText('Product description')).toHaveValue('New words'))
    expect(screen.getByLabelText('Product name')).toHaveValue('My own name')
  })

  test('a reached limit is shown and everything typed stays', async () => {
    const u = userEvent.setup()
    await openForm(['Meesho'], { ai: { id: 'l1' } })
    await openAi(u)
    await screen.findByLabelText('Product name')
    aiListingApi.generate.mockRejectedValue(apiFailure(429, { message: "Gemini: today's free limit is used up." }))
    await u.click(button('Regenerate Meesho listing'))
    expect(await screen.findByRole('alert')).toHaveTextContent('free limit is used up')
    expect(screen.getByLabelText('Product name')).toHaveValue('M productName text')
  })

  test('other colours: asked for in the same request, written again one by one, and filled into their own card', async () => {
    const u = userEvent.setup()
    const colours = ['Blue', 'Red', 'Green'].map((Color, i) => ({ key: `c${i}`, sku: `A 00${i}`, images: [url], extra: { Color } }))
    await openForm(['Meesho'], { ai: { id: 'l1' }, colours })
    await openAi(u)
    await screen.findByLabelText('Product name')
    await u.click(screen.getByRole('checkbox', { name: 'Gujarati' }))
    const set = (name) => ({ name, keywords: [`${name} sadi`], productName: `${name} wedding saree`, line: `Yeh ${name} sadi.` })
    aiListingApi.generate.mockResolvedValue(listing({ content: { ...content, colours: [set('Red'), set('Green')] } }))
    await u.click(button('Write the missing text'))
    const sent = aiListingApi.generate.mock.calls[0][1]
    expect(sent.targets).toEqual(['colours'])
    expect(sent.languages).toEqual(['hi', 'mr', 'bn', 'te', 'ta', 'kn', 'or'])
    expect(sent.colours).toEqual([{ name: 'Red', languages: ['hi', 'bn', 'te', 'ta', 'kn', 'or', 'mr'] }, { name: 'Green', languages: ['hi', 'te', 'ta', 'kn', 'or', 'mr', 'bn'] }])
    const red = await screen.findByRole('group', { name: 'Text for Red' })
    expect(within(red).queryByText('Search keywords')).toBeNull() // Meesho's file has no keywords
    const name = within(red).getByLabelText('Meesho product name')
    await u.clear(name)
    await u.type(name, 'Lal sadi')
    aiListingApi.generate.mockResolvedValue(listing({ content: { ...content, colours: [set('Red'), { ...set('Green'), productName: 'Newer green' }] } }))
    await u.click(button('Regenerate Green text'))
    expect(aiListingApi.generate.mock.calls[1][1].colours.map((c) => c.name)).toEqual(['Green'])
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Text for Green' })).getByLabelText('Meesho product name')).toHaveValue('Newer green'))
    expect(name).toHaveValue('Lal sadi')
    await u.click(button('Use in this design'))
    const own = await screen.findByRole('group', { name: 'Own text of Red' })
    expect(within(own).getByLabelText('Product name')).toHaveValue('Lal sadi')
    await u.click(within(own).getByRole('button', { name: /Remove/ }))
    await waitFor(() => expect(kept()[0].colours.map((c) => c.text?.productName)).toEqual([undefined, undefined, 'Newer green']))
  })

  test('at the limit the same step can be done with another AI, by copy and paste', async () => {
    const u = userEvent.setup()
    await openForm(['Meesho'], { ai: { id: 'l1' } })
    await openAi(u)
    await screen.findByLabelText('Product name')
    aiListingApi.generate.mockRejectedValueOnce(apiFailure(429, { message: 'Limit.' }))
    aiListingApi.generatePrompt.mockResolvedValue('THE PROMPT')
    await u.click(button('Regenerate Product description'))
    await u.click(await screen.findByRole('button', { name: 'Do this step with another AI' }))
    expect(await screen.findByLabelText('Prompt for the other AI')).toHaveValue('THE PROMPT')
    expect(aiListingApi.generatePrompt.mock.calls[0][1].targets).toEqual(['meesho.description'])
    const box = screen.getByLabelText(/paste it here/)
    fireEvent.change(box, { target: { value: 'nonsense' } })
    aiListingApi.generate.mockRejectedValueOnce(apiFailure(422, { message: 'That answer could not be read.' }))
    await u.click(button('Read the answer'))
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be read')
    expect(box).toHaveValue('nonsense') // still open, to paste again
    fireEvent.change(box, { target: { value: '{"meesho":{}}' } })
    aiListingApi.generate.mockResolvedValueOnce(listing({ content: { ...content, meesho: { ...content.meesho, description: 'Pasted words' } } }))
    await u.click(button('Read the answer'))
    expect(aiListingApi.generate.mock.calls.at(-1)[1].answer).toBe('{"meesho":{}}')
    await waitFor(() => expect(screen.getByLabelText('Product description')).toHaveValue('Pasted words'))
    expect(screen.queryByLabelText('Prompt for the other AI')).toBeNull()
  })

  test('edits are saved by themselves, and warnings show under their text and beside Use', async () => {
    const u = userEvent.setup()
    await openForm(['Meesho'], { ai: { id: 'l1' } })
    await openAi(u)
    aiListingApi.save.mockResolvedValue(listing({ warnings: [{ path: 'meesho.productName', message: 'Says “silk”, which is not in your confirmed details.' }] }))
    await u.type(await screen.findByLabelText('Product name'), ' silk')
    await waitFor(() => expect(aiListingApi.save).toHaveBeenCalled(), { timeout: 2500 })
    expect(aiListingApi.save.mock.calls[0][1].content.meesho.productName).toBe('M productName text silk')
    expect(await screen.findByText(/Says “silk”/)).toBeInTheDocument()
    expect(screen.getByText(/Check 1 warning on text/)).toBeInTheDocument()
  })

  test('a description typed but not analysed is still there after closing', async () => {
    const u = userEvent.setup()
    await openForm()
    await openAi(u)
    await u.type(screen.getByLabelText(/Your description of this saree/), 'Zari border')
    await u.click(button('Close'))
    await openAi(u)
    expect(screen.getByLabelText(/Your description of this saree/)).toHaveValue('Zari border')
  })

  test('without photos the button adds them; pasted links from other websites are not sent', async () => {
    const u = userEvent.setup()
    await openForm(['Meesho'], { colours: [{ key: 'c1', sku: '', images: [], extra: {} }] })
    expect(screen.queryByRole('button', { name: 'Write with AI' })).toBeNull()
    await waitFor(() => expect(button('Add photos first')).toBeEnabled())
    vi.spyOn(window, 'prompt').mockReturnValueOnce('https://example.com/x.jpg')
    await u.click(within(screen.getByRole('article', { name: 'Design 1' })).getByRole('button', { name: /Paste link/ }))
    await openAi(u)
    expect(screen.getByText(/another website can't be read/)).toBeInTheDocument()
    expect(button('Analyse photos')).toBeDisabled()
  })

  test('without a key the window explains it, and the form still works', async () => {
    const u = userEvent.setup()
    aiListingApi.status.mockResolvedValue({ configured: false, message: 'Add GEMINI_API_KEY to backend/.env, then restart the app.' })
    await openForm()
    await u.click(button('Write with AI'))
    expect(await screen.findByText('AI is not set up yet')).toBeInTheDocument()
    expect(button('Analyse photos')).toBeDisabled()
    await u.click(button('Close'))
    expect(button(/Save as draft/)).toBeEnabled()
  })
})
