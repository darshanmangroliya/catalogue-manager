// Blocked words on the screens: marked while typing (step 4), the report before the file is made (step 5), and the
// list in Settings → Listing words.
import { describe, expect, test } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { builderApi, templatesApi } from '../../src/api/templates.js'
import { sareeCategoriesApi } from '../../src/api/sareeCategories.js'
import { wordRulesApi } from '../../src/api/wordRules.js'
import { compileRules, findIssues, groupIssues, isCritical } from '../../../shared/wordCheck.js'
import { DEFAULT_WORD_RULES } from '../../../shared/defaultWordRules.js'
import { account, apiFailure, renderApp } from './render.jsx'

const template = {
  id: 'tm', marketplace: 'Meesho', name: 'Meesho Sarees', fileName: 'm.xlsx', maxRows: 50, updatedAt: '2026-12-01T00:00:00.000Z',
  columns: [
    { header: 'Product Name', source: 'row', rowField: 'productName', options: [] }, { header: 'SKU ID', source: 'row', rowField: 'sku', options: [] },
    { header: 'Meesho Price', source: 'row', rowField: 'price', options: [] }, { header: 'MRP', source: 'row', rowField: 'mrp', options: [] },
    { header: 'Image 1', source: 'row', rowField: 'image1', options: [] }, { header: 'Product Description', source: 'row', options: [] },
  ],
}
const rules = DEFAULT_WORD_RULES.map((r, i) => ({ category: '', variants: [], alternatives: [], exceptions: [], isActive: true, ...r, id: `r${i}` }))
// What the backend answers: the same rules on the rows it is sent.
const report = async ({ groups }) => groups.map(({ rows }) => {
  const compiled = compileRules(rules, { marketplace: 'Meesho' })
  const issues = groupIssues(rows.flatMap((r, row) => [['Product Name', r.productName, true], ['Product Description', r.extra['Product Description'], false]]
    .flatMap(([field, text, name]) => findIssues(text, compiled).map((x) => ({ ...x, field, name, text, from: 'row', row })))))
  const critical = issues.filter(isCritical).length
  return { marketplace: 'Meesho', critical, warnings: issues.length - critical, issues }
})

async function open(step, { name = 'Best Quality Saree', description = 'A replica saree.', offline = false } = {}) {
  const a = account({ marketplace: 'Meesho', storeName: 'Kanchi Weaves' })
  templatesApi.list.mockResolvedValue([template])
  sareeCategoriesApi.list.mockResolvedValue([{ id: 'cat1', name: 'Silk sarees', active: true, presets: [] }])
  if (offline) wordRulesApi.list.mockRejectedValue(new Error('down'))
  else wordRulesApi.list.mockResolvedValue(rules)
  builderApi.checkWords.mockImplementation(report)
  localStorage.setItem('cm:new-catalogue-draft', JSON.stringify({
    platforms: ['Meesho'], accountIds: [a.id], types: { Meesho: 'new' }, categoryId: 'cat1', templateIds: { Meesho: 'tm' }, step, furthest: 4,
    designs: [{ key: 'd1', productName: name, price: '899', mrp: '2499', extra: { 'Product Description': description }, colours: [{ key: 'c1', sku: 'BLUE 001', images: ['https://res.cloudinary.com/x/a.jpg'], extra: {} }] }],
  }))
  await renderApp('/new-catalogue', { accounts: [a] })
}

describe('while typing', () => {
  test('words are marked with suggestions; one click replaces, taking out clears it', async () => {
    await open(3)
    const box = await screen.findByRole('region', { name: 'Blocked words' })
    expect(box).toHaveTextContent('1 blocked word: the file can’t be made until it is changed, and 1 warning.')
    expect(within(box).getByText('replica', { selector: 'mark' })).toBeInTheDocument()
    const name = within(box).getByRole('listitem', { name: 'Product Name: Best Quality' })
    await userEvent.click(within(name).getByRole('button', { name: /Why/ }))
    expect(name).toHaveTextContent('Classification')
    await userEvent.click(within(name).getAllByRole('button').find((b) => /elegant|attractive|well/i.test(b.textContent)))
    expect(screen.queryByDisplayValue('Best Quality Saree')).not.toBeInTheDocument()
    await userEvent.click(within(within(box).getByRole('listitem', { name: 'Product Description: replica' })).getByRole('button', { name: 'Take it out' }))
    expect(screen.getByDisplayValue('A saree.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Blocked words' })).not.toBeInTheDocument())
  })

  test('if the list can\'t be loaded the app\'s own list is used, and it says so', async () => {
    await open(3, { offline: true })
    const box = await screen.findByRole('region', { name: 'Blocked words' })
    expect(box).toHaveTextContent('replica')
    expect(box).toHaveTextContent('Your blocked words list could not be loaded')
  })
})

describe('before the file is made', () => {
  test('the report shows what stops the file, and checks again after an edit', async () => {
    await open(4)
    const box = await screen.findByRole('region', { name: 'Blocked words report' })
    await within(box).findByText(/1 critical word to fix before the file can be made, and 1 warning/)
    expect(within(box).getByText('Action required')).toBeInTheDocument()
    const issue = within(box).getByRole('listitem', { name: 'Product Description: replica' })
    await userEvent.click(within(issue).getByRole('button', { name: 'Edit text' }))
    fireEvent.change(within(issue).getByRole('textbox'), { target: { value: 'A soft saree.' } })
    await userEvent.click(within(issue).getByRole('button', { name: 'Save text' }))
    await within(box).findByText(/Nothing stops the file. 1 warning/)
    expect(within(box).getByText('Ready')).toBeInTheDocument()
    expect(builderApi.checkWords.mock.lastCall[0].groups[0].rows[0].extra['Product Description']).toBe('A soft saree.')
  })

  test('a refused file points to the report; a failed check never reads as passed', async () => {
    await open(4)
    await screen.findByText('Action required')
    builderApi.generateMulti.mockRejectedValue(apiFailure(409, { message: 'The listing text has blocked words.' }, { problems: [{ row: 0, field: 'Product Description', blockedWord: true, message: 'x' }], duplicates: [] }))
    await userEvent.click(screen.getByRole('button', { name: 'Generate upload file' }))
    expect(await screen.findByText(/Change them in the blocked words report below/)).toBeInTheDocument()
    builderApi.checkWords.mockRejectedValue(apiFailure(503, { message: 'The blocked words list could not be loaded.' }))
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }))
    expect(await screen.findByText(/The file can’t be made until the check works/)).toBeInTheDocument()
    expect(screen.getByText('Not checked')).toBeInTheDocument()
    expect(screen.queryByText('Ready')).not.toBeInTheDocument()
  })
})

describe('Settings → Listing words', () => {
  const list = async () => {
    wordRulesApi.list.mockResolvedValue(rules)
    wordRulesApi.exportUrl.mockImplementation((f) => `/api/word-rules/export?format=${f}`)
    await renderApp('/settings?tab=meesho-words')
    return screen.findByRole('region', { name: 'Blocked words' })
  }

  test('search, switch off, and delete after a question', async () => {
    const box = await list()
    await userEvent.type(within(box).getByRole('searchbox'), 'sabyasachi')
    expect(within(box).getAllByRole('row')).toHaveLength(3)
    const rule = rules.find((r) => r.word === 'Sabyasachi' && r.marketplace === 'Flipkart')
    const onOff = () => within(within(box).getByRole('button', { name: 'Edit Sabyasachi (Flipkart)' }).closest('tr')).getByRole('switch')
    wordRulesApi.setActive.mockResolvedValue({ ...rule, isActive: false })
    await userEvent.click(onOff())
    expect(wordRulesApi.setActive).toHaveBeenCalledWith(rule.id, false)
    await waitFor(() => expect(onOff()).toHaveAttribute('aria-checked', 'false'))
    wordRulesApi.remove.mockResolvedValue({ ok: true })
    await userEvent.click(within(box).getByRole('button', { name: 'Delete Sabyasachi (Flipkart)' }))
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(within(box).getAllByRole('row')).toHaveLength(2))
  })

  test('a new word is saved for both marketplaces, and a refused field is explained', async () => {
    const box = await list()
    await userEvent.click(within(box).getByRole('button', { name: 'Add a word' }))
    await userEvent.type(screen.getByLabelText('Word or phrase'), 'kolam')
    await userEvent.type(screen.getByLabelText('Suggestions'), 'Printed')
    wordRulesApi.create.mockRejectedValueOnce(apiFailure(409, { message: 'Already there', fields: { word: 'Already in the list' } }))
    await userEvent.click(screen.getByRole('button', { name: 'Save word' }))
    expect(await screen.findByText('Already in the list')).toBeInTheDocument()
    wordRulesApi.create.mockClear()
    wordRulesApi.create.mockImplementation(async (r) => ({ ...r, id: `new-${r.marketplace}` }))
    await userEvent.click(screen.getByRole('button', { name: 'Save word' }))
    await waitFor(() => expect(wordRulesApi.create).toHaveBeenCalledTimes(2))
    expect(wordRulesApi.create.mock.calls.map(([r]) => [r.word, r.marketplace, r.alternatives])).toEqual([['kolam', 'Meesho', ['Printed']], ['kolam', 'Flipkart', ['Printed']]])
  })

  test('import shows which rows were left out', async () => {
    const box = await list()
    wordRulesApi.importFile.mockResolvedValue({ added: 2, updated: 1, errorCount: 1, errors: [{ line: 5, word: 'x', message: 'Choose Meesho or Flipkart' }] })
    await userEvent.upload(within(box).getByLabelText('Blocked words file'), new File(['a'], 'words.csv', { type: 'text/csv' }))
    expect(await within(box).findByText(/Row 5 \(x\): Choose Meesho or Flipkart/)).toBeInTheDocument()
  })
})
