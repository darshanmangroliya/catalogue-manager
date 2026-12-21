// Meesho Returns: pick the Supplier Panel's returns report and see reasons, worst sarees and what to change.
import { describe, expect, test } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { reportsApi } from '../../src/api/reports.js'
import { renderApp } from './render.jsx'

const rows = [
  ['SKU', 'Product Name', 'Type of Return', 'Return Reason'],
  ['TS-MAROON', 'Maroon Art Silk Saree', 'Customer Return', 'Colour is different'],
  ['TS-MAROON', 'Maroon Art Silk Saree', 'Customer Return', 'Colour is different'],
  ['TS-BLUE', 'Blue Cotton Saree', 'Courier Return (RTO)', 'Customer refused to accept'],
]

describe('Meesho Returns', () => {
  test('reads the returns report and shows the reasons and the sarees to fix', async () => {
    reportsApi.table.mockResolvedValue({ rows, sheet: '', truncated: false })
    await renderApp('/meesho-returns')
    expect(await screen.findByRole('heading', { name: 'Meesho Returns' })).toBeInTheDocument()
    const file = new File(['x'], 'returns.csv', { type: 'text/csv' })
    await userEvent.setup().upload(screen.getByLabelText('Returns report'), file)
    await waitFor(() => expect(reportsApi.table).toHaveBeenCalledWith(file))
    expect(await screen.findByText('Why sarees come back')).toBeInTheDocument()
    expect(screen.getAllByText('Colour different from the photo').length).toBeGreaterThan(0)
    expect(screen.getByText('TS-MAROON')).toBeInTheDocument()
    expect(screen.getByText(/TS-MAROON \(Maroon Art Silk Saree\): 2 customer returns/)).toBeInTheDocument()
  })

  test('a file that is not a returns report says what to download', async () => {
    reportsApi.table.mockResolvedValue({ rows: [['Name', 'Price'], ['x', '1']], sheet: '', truncated: false })
    await renderApp('/meesho-returns')
    await userEvent.setup().upload(await screen.findByLabelText('Returns report'), new File(['x'], 'other.csv'))
    expect(await screen.findByText(/doesn't look like Meesho's returns report/)).toBeInTheDocument()
  })
})
