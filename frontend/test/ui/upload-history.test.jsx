// Upload History (Phase 5): every file made on New Catalogue, marking it uploaded, reading the QC result file,
// fixing refused sarees and retrying them in a new file.
import { describe, expect, test } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { builderApi } from '../../src/api/templates.js'
import { account, apiFailure, renderApp } from './render.jsx'
import { noUploads } from './setup.js'

const flipkart = account({ marketplace: 'Flipkart', storeName: 'Trend Flipkart' })
const meesho = account({ marketplace: 'Meesho', storeName: 'Trend Meesho' })

const row = (sku, patch = {}) => ({ sku, productName: '', price: 899, mrp: 2499, images: ['https://x.test/1.jpg'], extra: { Color: 'Blue' }, live: false, rejected: null, ...patch })

function batch(patch = {}) {
  const acc = patch.marketplace === 'Meesho' ? meesho : flipkart
  return {
    id: 'b1',
    batchCode: 'NC-0001',
    marketplace: acc.marketplace,
    account: { id: acc.id, label: acc.label, storeName: acc.storeName },
    category: { name: 'Silk sarees' },
    uploadStatus: 'Not uploaded',
    rows: [row('DOT - BLUE 001'), row('DOT - RED 001')],
    createdAt: '2026-12-10T08:00:00.000Z',
    uploadedAt: null,
    requestId: '',
    fileName: 'NC-0001.xlsx',
    downloadName: 'C_sari_3c3bf9_1312-1148FK_REQX62E6LXLIV.xlsx',
    events: [{ type: 'made', at: '2026-12-10T08:00:00.000Z' }],
    ...patch,
  }
}

function files(...batches) {
  const counts = { ...noUploads().counts }
  for (const b of batches) counts[b.uploadStatus] += 1
  builderApi.uploads.mockResolvedValue({ ...noUploads(), batches, total: batches.length, counts })
}

const user = () => userEvent.setup()

describe('Upload History', () => {
  test('with no files yet it explains where files come from', async () => {
    await renderApp('/history', { accounts: [flipkart] })
    expect(await screen.findByText('No files yet')).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /New catalogue/ }).every((a) => a.getAttribute('href') === '/new-catalogue')).toBe(true)
  })

  test('lists each file with its account, sarees and status counts', async () => {
    files(batch(), batch({ id: 'b2', batchCode: 'NC-0002', marketplace: 'Meesho', uploadStatus: 'Live', uploadedAt: '2026-12-11T08:00:00.000Z', rows: [row('M1', { live: true })] }))
    await renderApp('/history', { accounts: [flipkart, meesho] })
    expect(await screen.findByText(/NC-0001/)).toBeInTheDocument()
    expect(screen.getByText(/2 sarees · made/)).toBeInTheDocument()
    expect(screen.getByText(/1 saree, 1 live/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Not uploaded\s*Made, not on the panel yet/ })).toHaveTextContent('1')
    expect(screen.getByRole('button', { name: /^1\s*Live/ })).toBeInTheDocument()
  })

  test('a status card filters the list, and pressing it again clears the filter', async () => {
    files(batch())
    await renderApp('/history', { accounts: [flipkart] })
    await screen.findByText(/NC-0001/)
    const card = screen.getByRole('button', { name: /Waiting for QC\s*Uploaded, QC not done/ })
    await user().click(card)
    await waitFor(() => expect(builderApi.uploads).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'Waiting for QC', page: 1 })))
    await user().click(card)
    await waitFor(() => expect(builderApi.uploads).toHaveBeenLastCalledWith(expect.objectContaining({ status: '' })))
  })

  test('the search box looks up SKUs and codes', async () => {
    files(batch())
    await renderApp('/history', { accounts: [flipkart] })
    await screen.findByText(/NC-0001/)
    await user().type(screen.getByPlaceholderText('SKU, NC- code or reference'), 'DOT')
    await waitFor(() => expect(builderApi.uploads).toHaveBeenLastCalledWith(expect.objectContaining({ q: 'DOT' })))
  })

  test('Upload: fills the Flipkart reference from the file name and marks the file uploaded', async () => {
    files(batch())
    builderApi.markUploaded.mockResolvedValue(batch({ uploadStatus: 'Waiting for QC', uploadedAt: '2026-12-12T08:00:00.000Z' }))
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: 'Upload' }))

    expect(screen.getByRole('heading', { name: `Upload NC-0001 to ${flipkart.label}` })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open Flipkart Seller Hub/ })).toHaveAttribute('href', 'https://seller.flipkart.com/')
    expect(screen.getByPlaceholderText('e.g. FK_REQ69QXQI9FQI')).toHaveValue('FK_REQX62E6LXLIV')

    await user().click(screen.getByRole('button', { name: 'I uploaded it' }))
    expect(builderApi.markUploaded).toHaveBeenCalledWith('b1', 'FK_REQX62E6LXLIV')
    expect(await screen.findByText('NC-0001 marked as uploaded. Its sarees now wait for QC.')).toBeInTheDocument()
    expect(builderApi.uploads.mock.calls.length).toBeGreaterThan(1) // the list is loaded again
  })

  test('QC result: shows what the file says, and saves it only when asked', async () => {
    files(batch({ uploadStatus: 'Waiting for QC', uploadedAt: '2026-12-12T08:00:00.000Z' }))
    const summary = { marketplace: 'Flipkart', live: [{ sku: 'DOT - BLUE 001', fsn: 'SARH123' }], rejected: [{ sku: 'DOT - RED 001', reason: 'Image has watermark' }], noResult: [], alreadyLive: [], notInFile: [], otherRows: 0 }
    builderApi.qcResult.mockImplementation(async (id, file, dryRun) => (dryRun ? { summary } : { summary, batch: batch({ uploadStatus: 'Needs fixing' }) }))
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: 'QC result' }))
    const dialog = screen.getByRole('heading', { name: 'QC result for NC-0001' }).closest('div.relative')
    expect(within(dialog).getByRole('button', { name: 'Save the result' })).toBeDisabled()

    const file = new File(['x'], 'status-report.xlsx', { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    await user().upload(dialog.querySelector('input[type=file]'), file)
    expect(await within(dialog).findByText('Live: 1')).toBeInTheDocument()
    expect(within(dialog).getByText('DOT - BLUE 001 (SARH123)')).toBeInTheDocument()
    expect(within(dialog).getByText(/Image has watermark/)).toBeInTheDocument()
    expect(builderApi.qcResult).toHaveBeenCalledWith('b1', file, true)

    await user().click(within(dialog).getByRole('button', { name: 'Save the result' }))
    expect(builderApi.qcResult).toHaveBeenLastCalledWith('b1', file, false)
    expect(await screen.findByText('NC-0001: 1 live, 1 refused.')).toBeInTheDocument()
  })

  test('QC result from the wrong file shows the reason and saves nothing', async () => {
    files(batch({ uploadStatus: 'Waiting for QC', uploadedAt: '2026-12-12T08:00:00.000Z' }))
    builderApi.qcResult.mockRejectedValue(apiFailure(400, { message: 'None of the 2 SKUs of NC-0001 are in this file. Is it the result of another file?' }))
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: 'QC result' }))
    const dialog = screen.getByRole('heading', { name: 'QC result for NC-0001' }).closest('div.relative')
    await user().upload(dialog.querySelector('input[type=file]'), new File(['x'], 'other.xlsx'))
    expect(await within(dialog).findByText(/None of the 2 SKUs of NC-0001/)).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Save the result' })).toBeDisabled()
  })

  const refusedBatch = () => batch({
    uploadStatus: 'Needs fixing',
    uploadedAt: '2026-12-12T08:00:00.000Z',
    rows: [row('DOT - BLUE 001', { live: true }), row('DOT - RED 001', { rejected: 'Image has watermark' })],
    events: [{ type: 'made', at: '2026-12-10T08:00:00.000Z' }, { type: 'qc-result', text: '1 live, 1 refused', at: '2026-12-13T08:00:00.000Z' }],
  })

  test('a refused saree shows its reason and can be fixed', async () => {
    files(refusedBatch())
    builderApi.fixRow.mockResolvedValue(refusedBatch())
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: /NC-0001/ }))
    expect(screen.getByText('Image has watermark')).toBeInTheDocument()
    expect(screen.getByText(/QC result read/)).toBeInTheDocument()

    await user().click(screen.getByRole('button', { name: 'Fix' }))
    expect(screen.getByRole('heading', { name: 'Fix DOT - RED 001' })).toBeInTheDocument()
    const photos = screen.getByRole('textbox', { name: /Photo links/ })
    await user().clear(photos)
    await user().type(photos, 'https://x.test/clean.jpg')
    await user().click(screen.getByRole('button', { name: 'Save' }))
    expect(builderApi.fixRow).toHaveBeenCalledWith('b1', expect.objectContaining({ sku: 'DOT - RED 001', images: ['https://x.test/clean.jpg'], price: '899', mrp: '2499' }))
    expect(await screen.findByText('DOT - RED 001 saved. Press Retry to make a new file.')).toBeInTheDocument()
  })

  test('Release takes one refused saree out of the catalogue on its own', async () => {
    files(refusedBatch())
    builderApi.release.mockResolvedValue(batch({ rows: [row('DOT - BLUE 001', { live: true })] }))
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: /NC-0001/ }))
    // Only the refused saree has Release; the live one doesn't.
    expect(screen.getAllByRole('button', { name: 'Release' })).toHaveLength(1)
    await user().click(screen.getByRole('button', { name: 'Release' }))
    expect(screen.getByRole('heading', { name: 'Release DOT - RED 001?' })).toBeInTheDocument()
    expect(screen.getByText(/the other sarees stay as they are/)).toBeInTheDocument()
    const dialog = screen.getByRole('heading', { name: 'Release DOT - RED 001?' }).closest('div.relative')
    await user().click(within(dialog).getByRole('button', { name: 'Release' }))
    expect(builderApi.release).toHaveBeenCalledWith('b1', 'DOT - RED 001')
    expect(await screen.findByText(/DOT - RED 001 released from NC-0001/)).toBeInTheDocument()
  })

  test('Retry makes a new file with only the refused sarees', async () => {
    files(refusedBatch())
    builderApi.retry.mockResolvedValue({ batch: batch({ id: 'b9', batchCode: 'NC-0009', rows: [row('DOT - RED 001')] }) })
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: /Retry 1/ }))
    expect(builderApi.retry).toHaveBeenCalledWith('b1', {})
    expect(await screen.findByText('NC-0009 made with the refused sarees. Upload it and mark it uploaded.')).toBeInTheDocument()
  })

  test('Retry asks first when a photo listing may be refused again, then makes it anyway', async () => {
    files(refusedBatch())
    builderApi.retry
      .mockRejectedValueOnce(apiFailure(409, { code: 'LOOKALIKE', message: 'May be refused' }, { warnings: [{ sku: 'DOT - RED 001', message: 'DOT - RED 001 looks like DOT - RED 002' }] }))
      .mockResolvedValueOnce({ batch: batch({ id: 'b9', batchCode: 'NC-0009' }) })
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: /Retry 1/ }))
    expect(await screen.findByText('DOT - RED 001 looks like DOT - RED 002')).toBeInTheDocument()
    await user().click(screen.getByRole('button', { name: 'Make it anyway' }))
    expect(builderApi.retry).toHaveBeenLastCalledWith('b1', { acceptWarnings: true })
    expect(await screen.findByText(/NC-0009 made with the refused sarees/)).toBeInTheDocument()
  })

  test('Retry asks for a field the newer template needs, typed once for all sarees', async () => {
    files(refusedBatch())
    builderApi.retry
      .mockRejectedValueOnce(apiFailure(409, { message: 'A value is needed' }, { ask: ['Wrong/Defective Return Discount'] }))
      .mockResolvedValueOnce({ batch: batch({ id: 'b9', batchCode: 'NC-0009' }) })
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: /Retry 1/ }))
    const field = await screen.findByRole('textbox', { name: 'Wrong/Defective Return Discount' })
    const go = screen.getAllByRole('button', { name: 'Retry' }).at(-1)
    expect(go).toBeDisabled()
    await user().type(field, '10')
    await user().click(go)
    expect(builderApi.retry).toHaveBeenLastCalledWith('b1', { fill: { 'Wrong/Defective Return Discount': '10' } })
  })

  test('a file marked uploaded by mistake can be set back to not uploaded', async () => {
    files(batch({ uploadStatus: 'Waiting for QC', uploadedAt: '2026-12-12T08:00:00.000Z', requestId: 'FK_REQX62E6LXLIV' }))
    builderApi.markNotUploaded.mockResolvedValue(batch())
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: /NC-0001/ }))
    await user().click(screen.getByRole('button', { name: 'Not uploaded after all' }))
    expect(screen.getByRole('heading', { name: 'Mark as not uploaded?' })).toBeInTheDocument()
    await user().click(screen.getByRole('button', { name: 'Mark not uploaded' }))
    expect(builderApi.markNotUploaded).toHaveBeenCalledWith('b1')
    expect(await screen.findByText('NC-0001 marked as not uploaded.')).toBeInTheDocument()
  })

  test('Live: ticks the sarees that passed QC', async () => {
    files(batch({ uploadStatus: 'Waiting for QC', uploadedAt: '2026-12-12T08:00:00.000Z' }))
    builderApi.markLive.mockResolvedValue(batch({ rows: [row('DOT - BLUE 001', { live: true }), row('DOT - RED 001', { live: true })] }))
    await renderApp('/history', { accounts: [flipkart] })
    await user().click(await screen.findByRole('button', { name: 'Live' }))
    await user().click(screen.getByRole('checkbox', { name: 'All passed QC' }))
    await user().click(screen.getByRole('button', { name: 'Save' }))
    expect(builderApi.markLive).toHaveBeenCalledWith('b1', ['DOT - BLUE 001', 'DOT - RED 001'])
    expect(await screen.findByText('NC-0001: 2 of 2 live.')).toBeInTheDocument()
  })

  test('shows the error when the list cannot be loaded', async () => {
    builderApi.uploads.mockRejectedValue(apiFailure(500, { message: 'Database is not connected.' }))
    await renderApp('/history', { accounts: [flipkart] })
    expect(await screen.findByText('Database is not connected.')).toBeInTheDocument()
  })
})
