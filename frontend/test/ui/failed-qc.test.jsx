// Failed QC: result files of any account, the reason for each refused saree, and the Fix button.
import { describe, expect, test, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { qcFixApi } from '../../src/api/qcFix.js'
import { meeshoWordsApi, templatesApi } from '../../src/api/templates.js'
import { account, apiFailure, renderApp } from './render.jsx'

const luxaro = account({ marketplace: 'Flipkart', storeName: 'Luxaro' })
const meesho1 = account({ marketplace: 'Meesho', storeName: 'Meesho One' })
const meesho2 = account({ marketplace: 'Meesho', storeName: 'Meesho Two' })

const duplicate = { row: 5, sku: 'JAMDANI - PEACH 003', kind: 'duplicate', issues: [{ type: 'duplicate', title: 'Already listed on this account as JAMDANI - PEACH 001', text: 'matches an existing product', help: 'Left out.' }], changes: [], asks: [], confirm: null, live: { sku: 'JAMDANI - PEACH 001', fsn: 'SARHU8GKPXSTXSTG', url: 'https://www.flipkart.com/product/p/itme?pid=SARHU8GKPXSTXSTG', now: { price: 899 } }, notes: ['The description says “Border: No Border”.'], price: 799, mrp: 1499, stock: '500', images: ['https://x.test/1.jpg'], details: { Description: 'Border: No Border.' }, madeIn: null }
const missing = (row, sku) => ({ ...duplicate, row, sku, kind: 'ask', issues: [{ type: 'missing', title: 'Length (CM) is missing', text: 'Mandatory', help: '' }], live: null, notes: [], asks: [{ header: 'Length (CM)', value: '', options: [], why: 'Compulsory', mustChange: true }] })
const result = (acc, sarees, patch = {}) => ({ fileName: 'x.xls', marketplace: acc.marketplace, counts: { total: sarees.length, refused: sarees.length, live: 0, waiting: 0 }, account: { id: acc.id, label: acc.label, how: 'the seller code in the file name', sure: true }, template: { id: 't1', name: 'Sari', fileName: 'C_new.xls', problem: null }, columns: [], sarees, ...patch })

const add = async (...names) => {
  await renderApp('/failed-qc', { accounts: [luxaro, meesho1, meesho2] })
  const files = names.map((n) => new File(['x'], n))
  await userEvent.upload(screen.getByLabelText('Failed QC files'), files)
  return files
}

describe('Failed QC', () => {
  test('several files, each with its own account', async () => {
    qcFixApi.analyse.mockImplementation((f) => Promise.resolve(f.name === 'fk.xls' ? result(luxaro, [duplicate]) : result(meesho2, [missing(5, 'M1')])))
    await add('fk.xls', 'ms.xlsx')
    expect(await within(await screen.findByRole('region', { name: 'fk.xls' })).findByText(luxaro.label)).toBeInTheDocument()
    expect(await within(screen.getByRole('region', { name: 'ms.xlsx' })).findByText(meesho2.label)).toBeInTheDocument()
  })

  test('a duplicate shows the live listing to update and nothing to upload', async () => {
    qcFixApi.analyse.mockResolvedValue(result(luxaro, [duplicate], { template: { id: 't1', fileName: 'x', problem: 'Used already.' } }))
    await add('fk.xls')
    expect(await screen.findByText('Already listed on this account as JAMDANI - PEACH 001')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See it on Flipkart' })).toHaveAttribute('href', duplicate.live.url)
    expect(screen.getByText(/₹799 \(the live one was made at ₹899\)/)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Nothing to fix: the refused saree is already listed on this account')
    expect(screen.getByText('Nothing to upload again.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Fix/ })).not.toBeInTheDocument()
    expect(screen.queryByText('Used already.')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/changing the description, photo or SKU doesn't get this saree accepted/)
    await userEvent.click(screen.getByText('Change the description'))
    expect(screen.getByRole('textbox', { name: /Description of/ })).toHaveValue('Border: No Border.')
    expect(screen.queryByRole('button', { name: /^Fix/ })).not.toBeInTheDocument()
  })

  test('one answer for all, then Fix sends only the refused sarees of that account', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    qcFixApi.analyse.mockResolvedValue(result(luxaro, [duplicate, missing(6, 'A 6'), missing(7, 'A 7')]))
    qcFixApi.fix.mockResolvedValue({ file: { name: 'C_new.xls', base64: 'eA==' }, sent: ['A 6', 'A 7'], leftOut: [{ sku: duplicate.sku, duplicate: true }], recorded: [], batch: { batchCode: 'NC-3009' }, settings: [{ header: 'Length (CM)', value: '38', where: 'Platform Templates' }] })
    const [file] = await add('fk.xls')
    const fix = await screen.findByRole('button', { name: 'Fix 0 sarees' })
    expect(screen.queryByText(/Nothing to fix/)).not.toBeInTheDocument()
    expect(fix).toBeDisabled()
    await userEvent.type(screen.getAllByRole('textbox', { name: /Length/ })[0], '38')
    await userEvent.click(screen.getByRole('button', { name: /Use for every saree/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Fix 2 sarees' }))
    expect(qcFixApi.fix).toHaveBeenCalledWith(file, luxaro.id, [6, 7].map((row) => ({ row, values: { 'Length (CM)': '38' }, confirmed: false })), false)
    expect(await screen.findByText(/corrected file is ready with 2 sarees/)).toBeInTheDocument()
    expect(screen.getByText(/NC-3009/)).toBeInTheDocument()
    expect(screen.getByText(/Length \(CM\): 38 \(on Platform Templates\)/)).toBeInTheDocument()
  })

  test('a detail corrected in Excel before adding the file can be sent after a tick', async () => {
    const filled = { ...missing(6, 'A 6'), details: { 'Length (CM)': '38' }, asks: [{ header: 'Length (CM)', value: '38', options: [], why: 'Compulsory', mustChange: true, mayKeep: true }] }
    qcFixApi.analyse.mockResolvedValue(result(luxaro, [filled]))
    await add('fk.xls')
    expect(await screen.findByRole('button', { name: 'Fix 0 sarees' })).toBeDisabled()
    await userEvent.click(screen.getByRole('checkbox', { name: /corrected this in the file already/ }))
    expect(screen.getByRole('button', { name: 'Fix 1 saree' })).toBeEnabled()
  })

  test('Meesho: the full file with the other sarees, or only the corrected one', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    const aqua = { ...missing(10, 'AQUA'), asks: [{ header: 'Product Name', value: 'Cream & Aqua Blue', options: [], why: 'Take out “Aqua”', mustChange: true, avoid: ['Aqua'], mayKeep: true, mayKeepWord: true }] }
    qcFixApi.analyse.mockResolvedValue(result(meesho1, [aqua], { rest: ['A', 'B', 'C'], counts: { total: 4, refused: 1, live: 0, waiting: 3 } }))
    qcFixApi.fix.mockResolvedValue({ file: { name: 'x.xlsx', base64: 'eA==' }, sent: ['A', 'B', 'AQUA', 'C'], leftOut: [], recorded: [], batch: null, settings: [] })
    const [file] = await add('ms.xlsx')
    expect(await screen.findByRole('list', { name: 'Still needed for Fix' })).toHaveTextContent('AQUA: correct Product Name')
    await userEvent.click(screen.getByRole('checkbox', { name: /Keep the word/ }))
    expect(screen.getByRole('button', { name: 'Fix and download all 4' })).toBeEnabled()
    await userEvent.click(screen.getByRole('checkbox', { name: /Keep the word/ }))
    const name = screen.getByRole('textbox', { name: /Product Name/ })
    await userEvent.type(name, 's')
    expect(screen.getByText('Still has “Aqua”.')).toBeInTheDocument()
    await userEvent.clear(name)
    await userEvent.type(name, 'Cream & Teal')
    await userEvent.click(screen.getByRole('radio', { name: /Only the corrected/ }))
    expect(screen.getByRole('button', { name: 'Fix 1 saree' })).toBeEnabled()
    await userEvent.click(screen.getByRole('radio', { name: /Full file/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Fix and download all 4' }))
    expect(qcFixApi.fix).toHaveBeenLastCalledWith(file, meesho1.id, [{ row: 10, values: { 'Product Name': 'Cream & Teal' }, confirmed: false }], true)
    expect(await screen.findByText(/ready with 4 sarees/)).toBeInTheDocument()
    expect(screen.getByText(/Cancel the old upload on Meesho/)).toBeInTheDocument()
  })

  test('a used Flipkart template must be replaced first', async () => {
    const ready = { ...missing(6, 'A 6'), kind: 'ready', asks: [] }
    qcFixApi.analyse.mockResolvedValueOnce(result(luxaro, [ready], { template: { id: 't1', fileName: 'C_old.xls', problem: 'Flipkart takes each template once.' } })).mockResolvedValue(result(luxaro, [ready]))
    templatesApi.uploadAccountFile.mockResolvedValue({ fileName: 'C_new.xls' })
    await add('fk.xls')
    expect(await screen.findByRole('button', { name: 'Fix 1 saree' })).toBeDisabled()
    const fresh = new File(['x'], 'C_new.xls')
    const inputs = document.querySelectorAll('section input[type=file]')
    await userEvent.upload(inputs[inputs.length - 1], fresh)
    expect(templatesApi.uploadAccountFile).toHaveBeenCalledWith('t1', luxaro.id, fresh)
    await waitFor(() => expect(screen.getByRole('button', { name: 'Fix 1 saree' })).toBeEnabled())
  })

  test('an unclear Meesho account is asked for, and a server refusal is shown', async () => {
    qcFixApi.analyse.mockResolvedValueOnce(result(meesho1, [], { account: null, template: null })).mockRejectedValueOnce(apiFailure(400, { message: 'This is a Meesho file.' }))
    await add('ms.xlsx')
    expect(await screen.findByText('Which account is this?')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('combobox', { name: 'Seller account' }))
    await userEvent.click(await screen.findByText(meesho2.label))
    expect(qcFixApi.analyse).toHaveBeenLastCalledWith(expect.anything(), meesho2.id)
    expect(await screen.findByRole('alert')).toHaveTextContent('This is a Meesho file.')
  })

  test('a word Meesho flagged that is not known yet is added to Listing words', async () => {
    qcFixApi.analyse.mockResolvedValueOnce(result(meesho2, [missing(5, 'M1')], { newWords: ['next', 'aqua'] })).mockResolvedValue(result(meesho2, [missing(5, 'M1')], { newWords: [] }))
    meeshoWordsApi.add.mockResolvedValue([])
    await add('ms.xlsx')
    const box = await screen.findByRole('group', { name: 'New words Meesho flagged' })
    await userEvent.type(within(box).getByLabelText('Instead of next'), 'upcoming')
    await userEvent.click(within(box).getAllByRole('button', { name: 'Skip' })[1])
    await userEvent.click(within(box).getByRole('button', { name: 'Add to Listing words' }))
    expect(meeshoWordsApi.add).toHaveBeenCalledWith([{ word: 'next', instead: 'upcoming' }])
    await waitFor(() => expect(screen.queryByRole('group', { name: 'New words Meesho flagged' })).not.toBeInTheDocument())
  })
})
