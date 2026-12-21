import api from './client.js'

export const reportsApi = {
  // A seller-panel report (.csv or .xlsx) as rows of text: { rows, sheet, truncated }. Nothing is stored.
  table: (file) => {
    const form = new FormData()
    form.append('file', file)
    return api.post('/reports/table', form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 }).then((r) => r.data)
  },
}
